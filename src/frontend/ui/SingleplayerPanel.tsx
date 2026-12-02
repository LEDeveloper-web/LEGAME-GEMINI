import React, { useState } from 'react';
import { Play, MapPin, Crosshair } from 'lucide-react';
import { MAPS } from '../../shared/maps.ts';
import { GAME_MODES, getModeById } from '../../shared/modes.ts';
import { getWeaponById } from '../../shared/weapons.ts';
import type { BotDifficulty, GameModeId, MapId } from '../../shared/types.ts';
import type { OfflineMatchConfig } from '../bots/offlineMatchSim.ts';
import type { PlayerLoadout } from '../accounts/sessionStore.ts';

interface SingleplayerPanelProps {
  playerName: string;
  loadout: PlayerLoadout;
  selectedMapId: MapId;
  onSelectMap: (id: MapId) => void;
  onStartOffline: (config: OfflineMatchConfig) => void;
}

export const SingleplayerPanel: React.FC<SingleplayerPanelProps> = ({
  playerName,
  loadout,
  selectedMapId,
  onSelectMap,
  onStartOffline,
}) => {
  const [mode, setMode] = useState<GameModeId>('tdm');
  const [botCount, setBotCount] = useState(6);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('Medium');
  const [durationSec, setDurationSec] = useState(300);

  const modeSpec = getModeById(mode);
  const primaryWep = getWeaponById(loadout.primaryId);
  const secondaryWep = getWeaponById(loadout.secondaryId);
  const meleeWep = getWeaponById(loadout.meleeId);

  const handleLaunch = () => {
    onStartOffline({
      mode,
      mapId: selectedMapId,
      botCount: mode === 'training' ? Math.min(4, botCount) : botCount,
      botDifficulty,
      durationSec,
      scoreLimit: modeSpec.defaultScoreLimit,
      playerName,
      primaryWeaponId: loadout.primaryId,
      secondaryWeaponId: loadout.secondaryId,
      meleeWeaponId: loadout.meleeId,
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Map Selection Grid (Updates Live 3D Background Camera!) */}
      <div className="lg:col-span-7 rounded-xl bg-[#121722] border border-white/10 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display font-bold text-lg text-white">Select Operation Map</h2>
            <p className="text-xs text-slate-400">
              Clicking a map updates the live 3D arena preview behind the menu
            </p>
          </div>
          <span className="text-xs font-mono-num text-amber-400">{MAPS.length} 3D Arenas</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto tactical-scroll pr-1">
          {MAPS.map((m) => {
            const active = m.id === selectedMapId;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMap(m.id)}
                className={`text-left p-3.5 rounded-lg border transition-colors ${
                  active
                    ? 'bg-amber-500/15 border-amber-500 text-white'
                    : 'bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-display font-bold text-sm">{m.name}</span>
                  <MapPin className={`w-3.5 h-3.5 ${active ? 'text-amber-400' : 'text-slate-500'}`} />
                </div>
                <div className="text-[11px] text-amber-400/90 mb-1">
                  {m.theme} · {m.indoor ? 'Indoor' : 'Outdoor'} · {m.sizeHalf * 2}m
                </div>
                <p className="text-[11px] text-slate-400 line-clamp-2">{m.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode & Bot Rules Config */}
      <div className="lg:col-span-5 rounded-xl bg-[#121722] border border-white/10 p-5 flex flex-col justify-between space-y-4">
        <div className="space-y-4">
          <h2 className="font-display font-bold text-lg text-white">Offline Combat Rules</h2>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Game Mode</label>
            <div className="grid grid-cols-2 gap-2">
              {GAME_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMode(m.id);
                    setDurationSec(m.defaultDurationSec);
                  }}
                  className={`px-3 py-2 rounded-lg border text-left text-xs font-semibold transition-colors ${
                    mode === m.id
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-[#0B0E14] text-slate-300 border-white/10 hover:border-white/25'
                  }`}
                >
                  {m.name}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-400 mt-2">{modeSpec.description}</p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">AI Bots</label>
              <input
                type="number"
                min={0}
                max={12}
                value={botCount}
                onChange={(e) => setBotCount(Math.max(0, Math.min(12, Number(e.target.value))))}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Difficulty</label>
              <select
                value={botDifficulty}
                onChange={(e) => setBotDifficulty(e.target.value as BotDifficulty)}
                className="w-full px-2.5 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
              >
                {(['Easy', 'Medium', 'Hard', 'Veteran'] as const).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Duration (s)</label>
              <input
                type="number"
                min={60}
                max={900}
                step={30}
                value={durationSec}
                onChange={(e) => setDurationSec(Math.max(60, Math.min(900, Number(e.target.value))))}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white font-mono-num"
              />
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#0B0E14] border border-white/10 text-xs text-slate-300 space-y-1">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-slate-400">
                <Crosshair className="w-3.5 h-3.5 text-amber-400" />
                Active Loadout
              </span>
              <span className="font-semibold text-white">{primaryWep.name}</span>
            </div>
            <div className="text-[11px] text-slate-400 font-mono-num flex items-center justify-between">
              <span>{secondaryWep.name}</span>
              <span>{meleeWep.name}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLaunch}
          className="w-full py-3 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition-colors"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Deploy Offline Match</span>
        </button>
      </div>
    </div>
  );
};
