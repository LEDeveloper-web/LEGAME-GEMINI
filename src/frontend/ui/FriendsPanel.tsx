import React, { useCallback, useEffect, useState } from 'react';
import { Search, UserPlus, Check, X, Ban, Send, Trash2, ShieldCheck } from 'lucide-react';
import type {
  AccountProfile,
  FriendEntry,
  MultiplayerServerInfo,
  ServerInviteItem,
} from '../../shared/types.ts';
import { authHeaders } from '../accounts/sessionStore.ts';

interface FriendsPanelProps {
  account: AccountProfile | null;
  activeServer: MultiplayerServerInfo | null;
  invites: ServerInviteItem[];
  onAcceptInvite: (invite: ServerInviteItem) => void;
  onRefreshInvites: () => void;
  onOpenAccount: () => void;
}

interface SearchResult {
  id: number;
  leid: string;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarInitials: string;
  level: number;
  region: string;
  verified: boolean;
  online: boolean;
}

export const FriendsPanel: React.FC<FriendsPanelProps> = ({
  account,
  activeServer,
  invites,
  onAcceptInvite,
  onRefreshInvites,
  onOpenAccount,
}) => {
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [tab, setTab] = useState<'all' | 'online' | 'offline' | 'requests' | 'blocked'>('all');
  const [filterText, setFilterText] = useState('');
  const [searchMode, setSearchMode] = useState<'leid' | 'name'>('leid');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [inspectProfile, setInspectProfile] = useState<AccountProfile | null>(null);

  const loadFriends = useCallback(async () => {
    if (!account) return;
    const res = await fetch('/device_server/api/friends/list', {
      headers: authHeaders(),
      credentials: 'include',
    });
    if (res.ok) {
      const data = await res.json();
      setFriends(data.friends || []);
    }
  }, [account]);

  useEffect(() => {
    void loadFriends();
  }, [loadFriends]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    const res = await fetch(
      `/device_server/api/friends/search?mode=${searchMode}&q=${encodeURIComponent(searchQuery.trim())}`,
      { headers: authHeaders(), credentials: 'include' }
    );
    if (res.ok) {
      const data = await res.json();
      setSearchResults(data.results || []);
    }
  };

  const sendFriendRequest = async (targetLeid: string) => {
    setStatusMsg(null);
    const res = await fetch('/device_server/api/friends/request', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ targetLeid }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error || 'Could not send request');
    } else {
      setStatusMsg(`Friend request sent to ${targetLeid}`);
      void loadFriends();
    }
  };

  const respondFriendship = async (friendshipId: number, action: string) => {
    await fetch('/device_server/api/friends/respond', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ friendshipId, action }),
    });
    void loadFriends();
  };

  const sendServerInvite = async (targetLeid: string) => {
    if (!activeServer) return;
    const res = await fetch('/device_server/api/invitations/send', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ targetLeid, serverId: activeServer.id }),
    });
    if (res.ok) {
      setStatusMsg(`Invited ${targetLeid} to ${activeServer.name}`);
    }
  };

  const respondInvite = async (invite: ServerInviteItem, accept: boolean) => {
    await fetch(`/device_server/api/invitations/${invite.id}/respond`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ action: accept ? 'accept' : 'decline' }),
    });
    onRefreshInvites();
    if (accept) onAcceptInvite(invite);
  };

  const openFriendProfile = async (leid: string) => {
    const res = await fetch(`/device_server/api/accounts/profile/${encodeURIComponent(leid)}`, {
      credentials: 'include',
    });
    if (res.ok) {
      const d = await res.json();
      setInspectProfile(d.account);
    }
  };

  if (!account) {
    return (
      <div className="rounded-xl bg-[#121722] border border-white/10 p-8 text-center max-w-lg mx-auto">
        <h2 className="font-display font-bold text-xl text-white mb-2">LEID Sign-In Required</h2>
        <p className="text-sm text-slate-400 mb-4">
          Sign in or create a LEID account to search operators, manage friends, and send live server invitations.
        </p>
        <button
          type="button"
          onClick={onOpenAccount}
          className="px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm"
        >
          Open LEID Account
        </button>
      </div>
    );
  }

  const filteredFriends = friends.filter((f) => {
    if (tab === 'all' && f.status !== 'accepted') return false;
    if (tab === 'online' && (f.status !== 'accepted' || !f.online)) return false;
    if (tab === 'offline' && (f.status !== 'accepted' || f.online)) return false;
    if (tab === 'requests' && !f.status.startsWith('pending')) return false;
    if (tab === 'blocked' && f.status !== 'blocked') return false;
    if (filterText) {
      const q = filterText.toLowerCase();
      return (
        f.displayName.toLowerCase().includes(q) ||
        f.username.toLowerCase().includes(q) ||
        f.leid.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Search Users */}
      <div className="lg:col-span-5 rounded-xl bg-[#121722] border border-white/10 p-5 space-y-4">
        <h2 className="font-display font-bold text-lg text-white">Find Operators</h2>

        <div className="flex gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/10 w-fit">
          <button
            type="button"
            onClick={() => setSearchMode('leid')}
            className={`px-3 py-1 rounded text-xs font-semibold ${
              searchMode === 'leid' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
            }`}
          >
            Exact LEID Search
          </button>
          <button
            type="button"
            onClick={() => setSearchMode('name')}
            className={`px-3 py-1 rounded text-xs font-semibold ${
              searchMode === 'name' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
            }`}
          >
            Name Search
          </button>
        </div>

        <form onSubmit={handleSearch} className="flex gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={searchMode === 'leid' ? 'LEID-000001' : 'Operator name or username'}
            className="flex-1 px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center gap-1.5"
          >
            <Search className="w-4 h-4" />
            <span>Search</span>
          </button>
        </form>

        {statusMsg && (
          <div className="px-3 py-2 rounded bg-slate-900 border border-amber-500/30 text-xs text-amber-300">
            {statusMsg}
          </div>
        )}

        <div className="space-y-2 max-h-64 overflow-y-auto tactical-scroll">
          {searchResults.map((u) => (
            <div
              key={u.leid}
              className="flex items-center justify-between p-2.5 rounded-lg bg-[#0B0E14] border border-white/10"
            >
              <div className="flex items-center gap-2.5">
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center font-bold text-xs text-slate-950"
                  style={{ backgroundColor: u.avatarColor }}
                >
                  {u.avatarInitials}
                </div>
                <div>
                  <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <span>{u.displayName}</span>
                    {u.verified && <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    {u.leid} · Lv.{u.level} · {u.online ? 'Online' : 'Offline'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => sendFriendRequest(u.leid)}
                className="px-2.5 py-1.5 rounded bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 text-xs font-semibold flex items-center gap-1"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          ))}
        </div>

        {/* Incoming Server Invitations */}
        {invites.length > 0 && (
          <div className="pt-3 border-t border-white/10 space-y-2">
            <h3 className="text-xs font-semibold text-amber-400">Server Invitations</h3>
            {invites.map((inv) => (
              <div
                key={inv.id}
                className="p-3 rounded-lg bg-[#0B0E14] border border-amber-500/35 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-xs font-semibold text-white">{inv.serverName}</div>
                  <div className="text-[11px] text-slate-400">
                    From {inv.fromDisplayName} ({inv.fromLeid})
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => respondInvite(inv, true)}
                    className="px-2.5 py-1 rounded bg-emerald-500 text-slate-950 text-xs font-semibold"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => respondInvite(inv, false)}
                    className="px-2.5 py-1 rounded bg-slate-800 text-slate-300 text-xs"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Right: Friends Roster */}
      <div className="lg:col-span-7 rounded-xl bg-[#121722] border border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/10">
            {(['all', 'online', 'offline', 'requests', 'blocked'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-2.5 py-1 rounded text-xs font-semibold capitalize ${
                  tab === t ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter friends..."
            className="px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
          />
        </div>

        <div className="space-y-2 max-h-96 overflow-y-auto tactical-scroll">
          {filteredFriends.length === 0 && (
            <div className="py-10 text-center text-xs text-slate-500">
              No operators in this view.
            </div>
          )}

          {filteredFriends.map((f) => (
            <div
              key={f.friendshipId}
              className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-[#0B0E14] border border-white/10"
            >
              <button
                type="button"
                onClick={() => openFriendProfile(f.leid)}
                className="flex items-center gap-3 text-left"
              >
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-xs text-slate-950"
                  style={{ backgroundColor: f.avatarColor }}
                >
                  {f.avatarInitials}
                </div>
                <div>
                  <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <span>{f.displayName}</span>
                    {f.verified && <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    {f.leid} · Lv.{f.level} ·{' '}
                    <span className={f.online ? 'text-emerald-400' : 'text-slate-500'}>
                      {f.online ? (f.currentServerName ? `In ${f.currentServerName}` : 'Online') : 'Offline'}
                    </span>
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1.5">
                {f.status === 'accepted' && activeServer && (
                  <button
                    type="button"
                    onClick={() => sendServerInvite(f.leid)}
                    className="px-2.5 py-1.5 rounded bg-amber-500 text-slate-950 text-xs font-semibold flex items-center gap-1"
                  >
                    <Send className="w-3 h-3" />
                    <span>Invite</span>
                  </button>
                )}
                {f.status === 'pending_incoming' && (
                  <>
                    <button
                      type="button"
                      onClick={() => respondFriendship(f.friendshipId, 'accept')}
                      className="p-1.5 rounded bg-emerald-600 text-white"
                      title="Accept"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => respondFriendship(f.friendshipId, 'reject')}
                      className="p-1.5 rounded bg-slate-800 text-slate-300"
                      title="Reject"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                )}
                {f.status === 'pending_outgoing' && (
                  <button
                    type="button"
                    onClick={() => respondFriendship(f.friendshipId, 'cancel')}
                    className="px-2.5 py-1 rounded bg-slate-800 text-xs text-slate-300"
                  >
                    Cancel
                  </button>
                )}
                {f.status === 'accepted' && (
                  <>
                    <button
                      type="button"
                      onClick={() => respondFriendship(f.friendshipId, 'remove')}
                      className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                      title="Remove Friend"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => respondFriendship(f.friendshipId, 'block')}
                      className="p-1.5 rounded bg-red-950/60 hover:bg-red-900/60 text-red-300"
                      title="Block"
                    >
                      <Ban className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                {f.status === 'blocked' && (
                  <button
                    type="button"
                    onClick={() => respondFriendship(f.friendshipId, 'unblock')}
                    className="px-2.5 py-1 rounded bg-slate-800 text-xs text-slate-200"
                  >
                    Unblock
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Friend Profile Modal */}
      {inspectProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-xl bg-[#121722] border border-white/15 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div
                  className="w-11 h-11 rounded-lg flex items-center justify-center font-bold text-slate-950"
                  style={{ backgroundColor: inspectProfile.avatarColor }}
                >
                  {inspectProfile.avatarInitials}
                </div>
                <div>
                  <h4 className="font-display font-bold text-lg text-white">{inspectProfile.displayName}</h4>
                  <div className="text-xs text-amber-400 font-mono-num">
                    {inspectProfile.leid} · {inspectProfile.region}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectProfile(null)}
                className="p-1.5 rounded bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded bg-[#0B0E14]">
                <div className="text-[11px] text-slate-400">Level</div>
                <div className="font-mono-num font-bold text-white">{inspectProfile.level}</div>
              </div>
              <div className="p-2.5 rounded bg-[#0B0E14]">
                <div className="text-[11px] text-slate-400">Kills</div>
                <div className="font-mono-num font-bold text-white">{inspectProfile.kills}</div>
              </div>
              <div className="p-2.5 rounded bg-[#0B0E14]">
                <div className="text-[11px] text-slate-400">Wins</div>
                <div className="font-mono-num font-bold text-white">{inspectProfile.wins}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
