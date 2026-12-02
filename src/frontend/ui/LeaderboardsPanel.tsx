import React, { useCallback, useEffect, useState } from 'react';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { Search, ShieldCheck, X } from 'lucide-react';
import { REGIONS } from '../../shared/regions.ts';
import type { AccountProfile, RegionId } from '../../shared/types.ts';
import { authHeaders } from '../accounts/sessionStore.ts';
import { OperationType, db, handleFirestoreError } from '../lib/firebase.ts';

interface LeaderboardsPanelProps {
  account: AccountProfile | null;
  preferredRegion: RegionId;
}

interface LeaderboardEntry {
  rank: number;
  id: number;
  leid: string;
  username: string;
  displayName: string;
  verified: boolean;
  avatarColor: string;
  avatarInitials: string;
  region: string;
  level: number;
  xp: number;
  totalMatches: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  winRate: number;
  kd: number;
}

export const LeaderboardsPanel: React.FC<LeaderboardsPanelProps> = ({
  account,
  preferredRegion,
}) => {
  const [category, setCategory] = useState<'global' | 'continent' | 'friends'>('global');
  const [region, setRegion] = useState<RegionId>(account?.region || preferredRegion);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<AccountProfile | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    const params = new URLSearchParams({
      category,
      region,
      search,
      page: String(page),
      limit: '12',
    });
    const res = await fetch(`/device_server/api/leaderboards?${params.toString()}`, {
      headers: authHeaders(),
      credentials: 'include',
    }).catch(() => null);

    if (res && res.ok) {
      const data = await res.json();
      setEntries(data.entries || []);
      setTotal(data.total || 0);
      return;
    }

    const errData = res ? await res.json().catch(() => ({})) : {};
    if (category !== 'friends') {
      try {
        const q = query(
          collection(db, 'leaderboard'),
          where('xp', '>=', 0),
          orderBy('xp', 'desc'),
          limit(100)
        );
        const snap = await getDocs(q);
        let rows = snap.docs.map((d, idx) => {
          const data = d.data();
          const wins = Number(data.wins || 0);
          const kills = Number(data.kills || 0);
          const deaths = Number(data.deaths || 0);
          return {
            rank: idx + 1,
            id: idx + 1,
            leid: String(data.leid || 'LEID-000000'),
            username: String(data.displayName || 'operator').toLowerCase(),
            displayName: String(data.displayName || 'Operator'),
            verified: true,
            avatarColor: String(data.avatarColor || '#F59E0B'),
            avatarInitials: String(data.avatarInitials || 'OP'),
            region: String(data.region || 'North America'),
            level: Number(data.level || 1),
            xp: Number(data.xp || 0),
            totalMatches: wins,
            wins,
            losses: 0,
            kills,
            deaths,
            winRate: wins > 0 ? 100 : 0,
            kd: deaths > 0 ? Math.round((kills / deaths) * 100) / 100 : kills,
          };
        });
        if (category === 'continent') {
          rows = rows.filter((r) => r.region === region);
        }
        if (search.trim()) {
          const s = search.trim().toLowerCase();
          rows = rows.filter(
            (r) => r.displayName.toLowerCase().includes(s) || r.leid.toLowerCase().includes(s)
          );
        }
        const offset = (page - 1) * 12;
        setTotal(rows.length);
        setEntries(rows.slice(offset, offset + 12).map((r, i) => ({ ...r, rank: offset + i + 1 })));
        return;
      } catch (fsErr) {
        try {
          handleFirestoreError(fsErr, OperationType.LIST, 'leaderboard');
        } catch {
          // surface backend error below
        }
      }
    }

    setError(errData.error || 'Unable to load leaderboard.');
    setEntries([]);
  }, [category, region, search, page]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const inspectPlayer = async (leid: string) => {
    const res = await fetch(`/device_server/api/accounts/profile/${encodeURIComponent(leid)}`, {
      credentials: 'include',
    });
    if (res.ok) {
      const d = await res.json();
      setSelectedProfile(d.account);
    }
  };

  return (
    <div className="rounded-xl bg-[#121722] border border-white/10 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/10">
          {([
            { id: 'global', label: 'Global Leaderboard' },
            { id: 'continent', label: 'Continent Leaderboard' },
            { id: 'friends', label: 'Friends Leaderboard' },
          ] as const).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setCategory(c.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded text-xs font-semibold ${
                category === c.id ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {category === 'continent' && (
            <select
              value={region}
              onChange={(e) => {
                setRegion(e.target.value as RegionId);
                setPage(1);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
            >
              {REGIONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id}
                </option>
              ))}
            </select>
          )}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search player or LEID..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-950/60 border border-red-500/40 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="text-slate-400 border-b border-white/10">
            <tr>
              <th className="py-2.5 px-2">Rank</th>
              <th className="py-2.5 px-2">Operator</th>
              <th className="py-2.5 px-2">Region</th>
              <th className="py-2.5 px-2 text-right">Level</th>
              <th className="py-2.5 px-2 text-right">XP</th>
              <th className="py-2.5 px-2 text-right">Kills</th>
              <th className="py-2.5 px-2 text-right">Wins</th>
              <th className="py-2.5 px-2 text-right">Win %</th>
            </tr>
          </thead>
          <tbody>
            {entries.length === 0 && !error && (
              <tr>
                <td colSpan={8} className="py-10 text-center text-slate-500">
                  No verified database records match this filter yet. Complete online matches with a LEID account to rank.
                </td>
              </tr>
            )}
            {entries.map((e) => (
              <tr
                key={e.leid}
                onClick={() => inspectPlayer(e.leid)}
                className="border-b border-white/5 hover:bg-white/5 cursor-pointer"
              >
                <td className="py-2.5 px-2 font-mono-num font-bold text-amber-400">#{e.rank}</td>
                <td className="py-2.5 px-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-6 h-6 rounded flex items-center justify-center text-[10px] font-bold text-slate-950"
                      style={{ backgroundColor: e.avatarColor }}
                    >
                      {e.avatarInitials}
                    </span>
                    <span className="font-semibold text-white">{e.displayName}</span>
                    {e.verified && <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />}
                    <span className="text-[11px] font-mono-num text-slate-500">{e.leid}</span>
                  </div>
                </td>
                <td className="py-2.5 px-2 text-slate-300">{e.region}</td>
                <td className="py-2.5 px-2 text-right font-mono-num text-white">{e.level}</td>
                <td className="py-2.5 px-2 text-right font-mono-num text-amber-300">{e.xp.toLocaleString()}</td>
                <td className="py-2.5 px-2 text-right font-mono-num text-slate-200">{e.kills}</td>
                <td className="py-2.5 px-2 text-right font-mono-num text-slate-200">{e.wins}</td>
                <td className="py-2.5 px-2 text-right font-mono-num text-emerald-400">{e.winRate}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-mono-num">Total Ranked Operators: {total}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1 rounded bg-slate-800 disabled:opacity-40 text-white"
          >
            Prev
          </button>
          <span className="font-mono-num">Page {page}</span>
          <button
            type="button"
            disabled={page * 12 >= total}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1 rounded bg-slate-800 disabled:opacity-40 text-white"
          >
            Next
          </button>
        </div>
      </div>

      {selectedProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-xl bg-[#121722] border border-white/15 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-display font-bold text-lg text-white">{selectedProfile.displayName}</h4>
                <div className="text-xs font-mono-num text-amber-400">
                  {selectedProfile.leid} · {selectedProfile.region}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProfile(null)}
                className="p-1.5 rounded bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded bg-[#0B0E14]">
                Level <strong className="font-mono-num text-white ml-1">{selectedProfile.level}</strong>
              </div>
              <div className="p-2.5 rounded bg-[#0B0E14]">
                XP <strong className="font-mono-num text-amber-400 ml-1">{selectedProfile.xp}</strong>
              </div>
              <div className="p-2.5 rounded bg-[#0B0E14]">
                Kills <strong className="font-mono-num text-white ml-1">{selectedProfile.kills}</strong>
              </div>
              <div className="p-2.5 rounded bg-[#0B0E14]">
                Favorite <strong className="text-white ml-1">{selectedProfile.favoriteWeapon}</strong>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
