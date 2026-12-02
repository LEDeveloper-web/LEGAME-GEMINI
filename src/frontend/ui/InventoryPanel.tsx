import React, { useState } from 'react';
import { Check, Crosshair } from 'lucide-react';
import { WEAPONS, getWeaponById } from '../../shared/weapons.ts';
import type { PlayerLoadout } from '../accounts/sessionStore.ts';
import { WeaponPreview3D } from './WeaponPreview3D.tsx';

interface InventoryPanelProps {
  loadout: PlayerLoadout;
  onChangeLoadout: (next: PlayerLoadout) => void;
}

export const InventoryPanel: React.FC<InventoryPanelProps> = ({ loadout, onChangeLoadout }) => {
  const [selectedId, setSelectedId] = useState(loadout.primaryId);
  const [slotFilter, setSlotFilter] = useState<'all' | 1 | 2 | 3>('all');
  const weapon = getWeaponById(selectedId);

  const isEquipped =
    loadout.primaryId === weapon.id ||
    loadout.secondaryId === weapon.id ||
    loadout.meleeId === weapon.id;

  const filteredWeapons = WEAPONS.filter((w) => slotFilter === 'all' || w.slot === slotFilter);

  const equipSelected = () => {
    if (weapon.slot === 1) {
      onChangeLoadout({ ...loadout, primaryId: weapon.id });
    } else if (weapon.slot === 2) {
      onChangeLoadout({ ...loadout, secondaryId: weapon.id });
    } else {
      onChangeLoadout({ ...loadout, meleeId: weapon.id });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 rounded-xl bg-[#121722] border border-white/10 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-lg text-white">Armory Arsenal</h2>
          <span className="text-xs text-slate-400 font-mono-num">{WEAPONS.length} Weapons</span>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/10">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 1, label: 'Primary' },
              { id: 2, label: 'Sidearm' },
              { id: 3, label: 'Melee' },
            ] as const
          ).map((tab) => (
            <button
              key={String(tab.id)}
              type="button"
              onClick={() => setSlotFilter(tab.id)}
              className={`flex-1 py-1.5 px-2 rounded text-[11px] font-semibold transition-colors whitespace-nowrap ${
                slotFilter === tab.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="space-y-2 max-h-[380px] overflow-y-auto tactical-scroll pr-1">
          {filteredWeapons.map((w) => {
            const equipped =
              loadout.primaryId === w.id ||
              loadout.secondaryId === w.id ||
              loadout.meleeId === w.id;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => setSelectedId(w.id)}
                className={`w-full text-left p-3 rounded-lg border flex items-center justify-between transition-colors ${
                  selectedId === w.id
                    ? 'bg-amber-500/15 border-amber-500 text-white'
                    : 'bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                <div>
                  <div className="font-display font-bold text-sm">{w.name}</div>
                  <div className="text-[11px] text-slate-400">
                    {w.category} · Slot {w.slot} · {w.damage} DMG
                  </div>
                </div>
                {equipped && (
                  <span className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1 shrink-0">
                    <Check className="w-3.5 h-3.5" />
                    Equipped
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-7 rounded-xl bg-[#121722] border border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs text-amber-400 font-semibold">{weapon.category}</div>
            <h3 className="font-display font-bold text-2xl text-white">{weapon.name}</h3>
          </div>
          <button
            type="button"
            onClick={equipSelected}
            disabled={isEquipped}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
              isEquipped
                ? 'bg-emerald-600/20 border border-emerald-500/40 text-emerald-300'
                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
            }`}
          >
            <Crosshair className="w-4 h-4" />
            <span>{isEquipped ? `Equipped in Slot ${weapon.slot}` : `Equip to Slot ${weapon.slot}`}</span>
          </button>
        </div>

        <WeaponPreview3D weapon={weapon} />

        <p className="text-xs text-slate-300">{weapon.description}</p>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {[
            { label: 'Damage', value: `${weapon.damage} (x${weapon.headshotMult} Head)` },
            { label: 'Fire Rate', value: `${weapon.fireRateRpm} RPM` },
            { label: 'Magazine', value: weapon.category === 'Melee' ? '∞' : `${weapon.magSize} / ${weapon.reserveAmmo}` },
            { label: 'Reload Time', value: weapon.reloadTimeMs ? `${(weapon.reloadTimeMs / 1000).toFixed(1)}s` : 'Instant' },
            { label: 'Effective Range', value: `${weapon.range} m` },
            { label: 'Mobility', value: `${Math.round(weapon.moveSpeedMult * 100)}%` },
          ].map((stat) => (
            <div key={stat.label} className="p-3 rounded-lg bg-[#0B0E14] border border-white/10">
              <div className="text-[11px] text-slate-400">{stat.label}</div>
              <div className="text-sm font-mono-num font-bold text-white mt-0.5">{stat.value}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
