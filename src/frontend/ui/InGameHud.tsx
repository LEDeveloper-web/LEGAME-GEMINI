import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Shield,
  Heart,
  Trophy,
  RotateCcw,
  LogOut,
  Play,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { getMapById } from '../../shared/maps.ts';
import { getModeById } from '../../shared/modes.ts';
import type {
  DeviceCategory,
  GameSettings,
  KillFeedEntry,
  LanRoomInfo,
} from '../../shared/types.ts';
import type { FpsGameEngine, HudSnapshot } from '../engine/fpsEngine.ts';
import { TouchControls } from './TouchControls.tsx';

interface InGameHudProps {
  hud: HudSnapshot;
  killFeed: KillFeedEntry[];
  settings: GameSettings;
  paused: boolean;
  showScoreboard: boolean;
  isTouchDevice: boolean;
  deviceCategory: DeviceCategory;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  engineRef: React.RefObject<FpsGameEngine | null>;
  onResume: () => void;
  onPause: () => void;
  onLeaveMatch: () => void;
  onRestartOffline?: () => void;
  onOpenSettings: () => void;
  lanRoom?: LanRoomInfo | null;
  lanIsHost?: boolean;
  lanPingMs?: number;
  onHostReturnLobby?: () => void;
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.max(0, sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const InGameHud: React.FC<InGameHudProps> = ({
  hud,
  killFeed,
  settings,
  paused,
  showScoreboard,
  isTouchDevice,
  deviceCategory,
  isFullscreen,
  onToggleFullscreen,
  engineRef,
  onResume,
  onPause,
  onLeaveMatch,
  onRestartOffline,
  onOpenSettings,
  lanRoom,
  lanIsHost,
  lanPingMs,
  onHostReturnLobby,
}) => {
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    height: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));

  useEffect(() => {
    let timer: number | null = null;
    const syncViewport = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    const onOrient = () => {
      syncViewport();
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(syncViewport, 140);
    };
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', onOrient);
    window.visualViewport?.addEventListener('resize', syncViewport);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', onOrient);
      window.visualViewport?.removeEventListener('resize', syncViewport);
    };
  }, []);

  const isPortrait = viewport.height > viewport.width;
  const isNarrowPortrait = isPortrait && viewport.width < 520;
  const isShortLandscape = !isPortrait && viewport.height <= 480;
  const minimapSize = isNarrowPortrait ? 78 : isShortLandscape ? 88 : 122;

  const modeSpec = getModeById(hud.mode);
  const displayedPing = lanRoom && !lanIsHost ? lanPingMs ?? hud.pingMs : hud.pingMs;

  // Draw live tactical minimap
  useEffect(() => {
    if (!settings.gameplay.showMinimap || !minimapRef.current) return;
    const canvas = minimapRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    const half = size / 2;
    const scale = half / Math.max(10, hud.mapSizeHalf);

    const mapSpec = getMapById(hud.mapId);

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(11, 14, 20, 0.86)';
    ctx.fillRect(0, 0, size, size);

    // Map architectural cover silhouettes
    ctx.fillStyle = 'rgba(148, 163, 184, 0.26)';
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.12)';
    ctx.lineWidth = 0.75;
    for (const c of mapSpec.colliders) {
      const rx = half + c.minX * scale;
      const rz = half + c.minZ * scale;
      const rw = Math.max(2, (c.maxX - c.minX) * scale);
      const rh = Math.max(2, (c.maxZ - c.minZ) * scale);
      ctx.fillRect(rx, rz, rw, rh);
      ctx.strokeRect(rx, rz, rw, rh);
    }

    // Mode objectives (Bomb sites or CTF bases)
    if (hud.mode === 'bomb') {
      const drawSite = (pos: { x: number; z: number }, label: string, color: string) => {
        const sx = half + pos.x * scale;
        const sz = half + pos.z * scale;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(sx, sz, isNarrowPortrait ? 5 : 6.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.font = `bold ${isNarrowPortrait ? 7 : 8}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, sx, sz + 0.5);
      };
      drawSite(hud.bombSiteA, 'A', hud.bombPlanted ? '#EF4444' : '#F59E0B');
      drawSite(hud.bombSiteB, 'B', hud.bombPlanted ? '#EF4444' : '#38BDF8');
    } else if (hud.mode === 'ctf') {
      const drawFlag = (pos: { x: number; z: number }, color: string) => {
        const fx = half + pos.x * scale;
        const fz = half + pos.z * scale;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(fx, fz, isNarrowPortrait ? 4 : 5, 0, Math.PI * 2);
        ctx.stroke();
      };
      drawFlag(mapSpec.flagAlpha, '#38BDF8');
      drawFlag(mapSpec.flagBravo, '#EF4444');
    }

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(1.5, 1.5, size - 3, size - 3);

    // Draw players relative to world center
    const localPlayer = hud.players.find((p) => p.id === hud.localPlayerId);
    for (const p of hud.players) {
      if (!p.alive) continue;
      const mx = half + p.x * scale;
      const mz = half + p.z * scale;
      if (p.id === hud.localPlayerId) continue;

      const isAlly =
        hud.mode !== 'dm' &&
        hud.mode !== 'arms_race' &&
        localPlayer &&
        p.team === localPlayer.team;
      ctx.fillStyle = isAlly ? '#38BDF8' : '#EF4444';
      ctx.beginPath();
      ctx.arc(mx, mz, isNarrowPortrait ? 2.6 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Local player FOV cone + directional arrow
    const lx = half + hud.localX * scale;
    const lz = half + hud.localZ * scale;
    ctx.save();
    ctx.translate(lx, lz);
    ctx.rotate(-hud.localYaw);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, isNarrowPortrait ? 15 : 22, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.moveTo(0, -5.5);
    ctx.lineTo(4, 4.5);
    ctx.lineTo(-4, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [hud, settings.gameplay.showMinimap, minimapSize, isNarrowPortrait]);

  const showTouch =
    settings.controls.touchControlsMode === 'always' ||
    (settings.controls.touchControlsMode === 'auto' &&
      (isTouchDevice || deviceCategory === 'MOBILE' || deviceCategory === 'TABLET'));

  const isSniperScoped = hud.ads && hud.weaponId === 'longbow338';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Damage Vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 110px rgba(239, 68, 68, ${Math.min(0.75, hud.damageFlash * 0.7)})`,
          }}
        />
      )}

      {/* Directional Damage Indicator */}
      {hud.damageFlash > 0.05 && hud.damageDirectionAngle !== null && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-44 h-44 sm:w-56 sm:h-56 pointer-events-none"
          style={{
            transform: `translate(-50%, -50%) rotate(${-hud.damageDirectionAngle}rad)`,
            opacity: Math.min(0.95, hud.damageFlash),
          }}
        >
          <div className="mx-auto w-14 h-2.5 rounded-full bg-gradient-to-b from-red-500 to-red-500/10 shadow-[0_0_12px_rgba(239,68,68,0.85)]" />
        </div>
      )}

      {/* Orientation-Adaptive Sniper Scope Overlay */}
      {isSniperScoped && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none overflow-hidden">
          <div className="w-[min(78vmin,420px)] h-[min(78vmin,420px)] rounded-full border-[50vmax] border-black/95 box-content relative">
            <div className="absolute inset-x-0 top-1/2 h-px bg-black/80" />
            <div className="absolute inset-y-0 left-1/2 w-px bg-black/80" />
            <div className="absolute left-1/2 top-1/2 w-2 h-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" />
          </div>
        </div>
      )}

      {/* Top-Left Minimap + FPS/Ping */}
      <div className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 flex flex-col gap-1">
        {settings.gameplay.showMinimap && (
          <canvas
            ref={minimapRef}
            width={minimapSize}
            height={minimapSize}
            className="rounded-lg border border-white/15"
          />
        )}
        {settings.gameplay.showFpsPing && (
          <div className="px-1.5 sm:px-2 py-0.5 rounded bg-slate-950/80 text-[10px] sm:text-[11px] font-mono-num text-slate-300 flex items-center gap-1.5 w-fit">
            {!isNarrowPortrait && <span className="text-amber-400 font-bold">LEFPS</span>}
            {!isNarrowPortrait && <span aria-hidden="true">·</span>}
            <span>{hud.fps} FPS</span>
            {displayedPing > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{displayedPing}ms</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Top-Center Scoreboard & Match Timer */}
      <div
        className={`absolute top-2.5 sm:top-3 left-1/2 -translate-x-1/2 flex items-center rounded-lg bg-[#0B0E14]/90 border border-white/12 ${
          isNarrowPortrait ? 'gap-2 px-2.5 py-1' : 'gap-3 px-4 py-1.5'
        }`}
      >
        {modeSpec.teamBased ? (
          <>
            <div className="text-right">
              <div className="text-[9px] sm:text-[10px] text-sky-400 font-semibold">ALPHA</div>
              <div className="text-sm sm:text-lg font-display font-bold font-mono-num text-white leading-none">
                {hud.alphaScore}
              </div>
            </div>
            <div className="px-2 sm:px-3 py-0.5 sm:py-1 rounded bg-slate-900 border border-white/10 text-center">
              <div className="text-[9px] sm:text-[10px] text-slate-400">{modeSpec.shortName}</div>
              <div className="text-xs sm:text-sm font-mono-num font-bold text-amber-400">
                {formatClock(hud.timeRemainingSec)}
              </div>
            </div>
            <div className="text-left">
              <div className="text-[9px] sm:text-[10px] text-red-400 font-semibold">BRAVO</div>
              <div className="text-sm sm:text-lg font-display font-bold font-mono-num text-white leading-none">
                {hud.bravoScore}
              </div>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="text-[11px] sm:text-xs font-semibold text-amber-400">
              {modeSpec.shortName}
            </span>
            <span className="text-xs sm:text-sm font-mono-num font-bold text-white">
              {formatClock(hud.timeRemainingSec)}
            </span>
          </div>
        )}
      </div>

      {/* LAN Local Server / Client Connection Status Banner */}
      {lanRoom && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 max-w-[calc(100vw-1rem)] truncate px-2.5 py-0.5 rounded bg-[#0B0E14]/90 border border-emerald-500/40 text-[10px] font-mono-num text-emerald-300 ${
            isNarrowPortrait ? 'top-[52px]' : 'top-[58px]'
          }`}
        >
          {lanIsHost
            ? `HOST · ${lanRoom.localIp}:${lanRoom.port}`
            : `${lanRoom.hostNickname} · ${lanRoom.localIp} · ${displayedPing}ms`}
        </div>
      )}

      {/* Touch Vitals + Weapon/Ammo Strip (Top-center below scoreboard in Portrait; Bottom-center in Landscape) */}
      {showTouch && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-lg bg-[#0B0E14]/90 border border-white/15 flex items-center gap-2.5 sm:gap-3 text-[11px] font-mono-num whitespace-nowrap ${
            isPortrait
              ? lanRoom
                ? 'top-[76px]'
                : isNarrowPortrait
                ? 'top-[54px]'
                : 'top-[62px]'
              : 'bottom-3'
          }`}
        >
          <span className="text-emerald-400 font-bold">HP {hud.hp}</span>
          <span className="text-sky-400 font-bold">ARM {hud.armor}</span>
          <span className="text-slate-600" aria-hidden="true">
            |
          </span>
          <span className="text-amber-400 font-semibold max-w-[78px] truncate">
            {hud.weaponName}
          </span>
          <span className="text-white font-bold">
            {hud.weaponCategory === 'Melee' ? 'MELEE' : `${hud.magAmmo}/${hud.reserveAmmo}`}
          </span>
        </div>
      )}

      {/* Mode Specific Banners */}
      {hud.mode === 'zombie' && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 px-3 py-1 rounded bg-lime-950/90 border border-lime-500/40 text-xs font-semibold text-lime-300 ${
            showTouch && isPortrait ? 'top-[110px]' : 'top-24'
          }`}
        >
          Wave {hud.waveNumber}
        </div>
      )}
      {hud.bombPlanted && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 px-3 py-1 rounded bg-red-950/95 border border-red-500 text-xs font-mono-num font-bold text-red-300 ${
            showTouch && isPortrait ? 'top-[110px]' : 'top-24'
          }`}
        >
          C4 ARMED · {hud.bombFuseSec}s
        </div>
      )}

      {/* Top-Right Kill Feed (always clears Pause button when touch controls are visible) */}
      <div
        className={`absolute flex flex-col items-end gap-1 ${
          showTouch
            ? isNarrowPortrait
              ? 'top-16 right-2.5 max-w-[165px]'
              : 'top-3 right-16 max-w-[230px]'
            : 'top-3 right-3 sm:right-4 max-w-[220px] sm:max-w-xs'
        }`}
      >
        {killFeed.slice(0, isShortLandscape || isNarrowPortrait ? 2 : 4).map((k) => (
          <div
            key={k.id}
            className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded bg-slate-950/85 border border-white/10 text-[10px] sm:text-xs flex items-center gap-1 max-w-full"
          >
            <span
              className={`truncate max-w-[68px] ${
                k.killerTeam === 'alpha' ? 'text-sky-400 font-semibold' : 'text-red-400 font-semibold'
              }`}
            >
              {k.killerName}
            </span>
            <span className="text-slate-400 shrink-0">[{k.weaponName}]</span>
            {k.headshot && <Crosshair className="w-3 h-3 text-amber-400 shrink-0" />}
            <span
              className={`truncate max-w-[68px] ${
                k.victimTeam === 'alpha' ? 'text-sky-400' : 'text-red-400'
              }`}
            >
              {k.victimName}
            </span>
          </div>
        ))}
      </div>

      {/* Dynamic Crosshair & Hitmarker */}
      {!paused && !hud.matchEnded && hud.alive && !isSniperScoped && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          {settings.gameplay.crosshairStyle === 'dot' ? (
            <div
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: settings.gameplay.crosshairColor }}
            />
          ) : (
            <div className="relative w-12 h-12">
              <div
                className="absolute left-1/2 -translate-x-1/2 w-[2px] h-2.5"
                style={{
                  top: `${Math.max(2, 16 - hud.spreadVisual)}px`,
                  backgroundColor: settings.gameplay.crosshairColor,
                }}
              />
              <div
                className="absolute left-1/2 -translate-x-1/2 w-[2px] h-2.5"
                style={{
                  bottom: `${Math.max(2, 16 - hud.spreadVisual)}px`,
                  backgroundColor: settings.gameplay.crosshairColor,
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-[2px] w-2.5"
                style={{
                  left: `${Math.max(2, 16 - hud.spreadVisual)}px`,
                  backgroundColor: settings.gameplay.crosshairColor,
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-[2px] w-2.5"
                style={{
                  right: `${Math.max(2, 16 - hud.spreadVisual)}px`,
                  backgroundColor: settings.gameplay.crosshairColor,
                }}
              />
            </div>
          )}

          {hud.hitmarkerType !== 'none' && (
            <svg
              viewBox="0 0 24 24"
              className={`w-6 h-6 absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${
                hud.hitmarkerType === 'head' ? 'text-amber-400' : 'text-white'
              }`}
              stroke="currentColor"
              strokeWidth="2.4"
            >
              <line x1="4" y1="4" x2="9" y2="9" />
              <line x1="20" y1="4" x2="15" y2="9" />
              <line x1="4" y1="20" x2="9" y2="15" />
              <line x1="20" y1="20" x2="15" y2="15" />
            </svg>
          )}
        </div>
      )}

      {/* Kill / Target Hit Confirmation Banner */}
      {hud.killBanner && !paused && !hud.matchEnded && (
        <div className="absolute left-1/2 top-[38%] -translate-x-1/2 px-3 py-1 rounded bg-[#0B0E14]/90 border border-amber-400/50 text-[11px] sm:text-xs font-display font-bold tracking-wider text-amber-300 pointer-events-none whitespace-nowrap">
          {hud.killBanner}
        </div>
      )}

      {/* Reload / Interact / Click-to-Lock Hints */}
      {hud.reloading && (
        <div className="absolute left-1/2 top-[58%] -translate-x-1/2 w-32">
          <div className="text-[11px] text-center text-amber-300 font-semibold mb-1">RELOADING</div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-amber-400"
              style={{ width: `${Math.min(100, hud.reloadProgress * 100)}%` }}
            />
          </div>
        </div>
      )}

      {hud.interactPrompt && (
        <div className="absolute left-1/2 top-[64%] -translate-x-1/2 px-4 py-1.5 rounded bg-amber-500/95 text-slate-950 font-semibold text-xs whitespace-nowrap">
          {hud.interactPrompt}
        </div>
      )}

      {!showTouch && !hud.pointerLocked && !paused && !hud.matchEnded && (
        <div className="absolute left-1/2 top-[28%] sm:top-[32%] -translate-x-1/2 w-[calc(100vw-2rem)] max-w-md flex flex-wrap items-center justify-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => engineRef.current?.requestPointerLockSafe()}
            className="px-3.5 py-2 rounded-lg bg-slate-950/90 border border-amber-500/50 text-amber-300 text-xs font-semibold"
          >
            Click Arena to Lock Mouse Aim
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            className="px-3 py-2 rounded-lg bg-slate-950/90 border border-white/15 text-slate-200 hover:text-white text-xs font-semibold flex items-center gap-1"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
          </button>
          <button
            type="button"
            onClick={onPause}
            className="px-3 py-2 rounded-lg bg-slate-950/90 border border-white/15 text-slate-200 hover:text-white text-xs font-semibold"
          >
            Pause
          </button>
        </div>
      )}

      {!hud.alive && !hud.matchEnded && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-5 py-3 rounded-lg bg-red-950/90 border border-red-500/60 text-center">
          <div className="text-sm font-display font-bold text-red-200">OPERATOR DOWN</div>
          <div className="text-xs text-red-300">Respawning shortly...</div>
        </div>
      )}

      {/* Desktop / Non-Touch Bottom-Left Health & Armor */}
      {!showTouch && (
        <div className="absolute bottom-3 left-3 sm:bottom-4 sm:left-4 flex items-center gap-3 sm:gap-4 px-3 py-2 sm:px-4 sm:py-2.5 rounded-lg bg-[#0B0E14]/90 border border-white/12">
          <div className="flex items-center gap-2">
            <Heart className="w-4 h-4 text-emerald-400" />
            <div>
              <div className="text-base sm:text-lg font-display font-bold font-mono-num text-white leading-none">
                {hud.hp}
              </div>
              <div className="w-12 sm:w-20 h-1.5 bg-slate-800 rounded-full mt-1 overflow-hidden">
                <div
                  className="h-full bg-emerald-400"
                  style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
                />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-sky-400" />
            <div>
              <div className="text-base sm:text-lg font-display font-bold font-mono-num text-white leading-none">
                {hud.armor}
              </div>
              <div className="w-10 sm:w-16 h-1.5 bg-slate-800 rounded-full mt-1 overflow-hidden">
                <div
                  className="h-full bg-sky-400"
                  style={{ width: `${Math.max(0, Math.min(100, hud.armor))}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Desktop / Non-Touch Bottom-Right Weapon & Ammo */}
      {!showTouch && (
        <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 px-3 py-2 sm:px-4 sm:py-2.5 rounded-lg bg-[#0B0E14]/90 border border-white/12 text-right">
          <div className="text-[11px] sm:text-xs font-semibold text-amber-400">{hud.weaponName}</div>
          <div className="text-lg sm:text-2xl font-display font-bold font-mono-num text-white leading-tight">
            {hud.weaponCategory === 'Melee' ? (
              'MELEE'
            ) : (
              <>
                {hud.magAmmo}{' '}
                <span className="text-xs sm:text-sm text-slate-400">/ {hud.reserveAmmo}</span>
              </>
            )}
          </div>
          <div className="hidden sm:block text-[10px] text-slate-400 mt-0.5">
            [1] Primary · [2] Sidearm · [3] Knife · [R] Reload
          </div>
        </div>
      )}

      {/* Mobile / Tablet Touch Controls */}
      {showTouch && !paused && !hud.matchEnded && (
        <TouchControls
          engineRef={engineRef}
          settings={settings}
          deviceCategory={deviceCategory}
          interactPrompt={hud.interactPrompt}
          onPause={onPause}
        />
      )}

      {/* Tab Scoreboard Modal */}
      {showScoreboard && !paused && !hud.matchEnded && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-3 sm:p-4">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto tactical-scroll rounded-xl bg-[#121722] border border-white/15 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="font-display font-bold text-base sm:text-lg text-white">
                LEFPS · {modeSpec.name} — Scoreboard
              </h3>
              <span className="text-xs text-slate-400">Host: {hud.ownerDisplay}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-2">Operator</th>
                    <th className="py-2">Team</th>
                    <th className="py-2 text-right">Kills</th>
                    <th className="py-2 text-right">Deaths</th>
                    <th className="py-2 text-right">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {[...hud.players]
                    .sort((a, b) => b.score - a.score)
                    .map((p) => (
                      <tr
                        key={p.id}
                        className={`border-b border-white/5 ${
                          p.id === hud.localPlayerId ? 'bg-amber-500/10 text-amber-300' : 'text-slate-200'
                        }`}
                      >
                        <td className="py-2 font-medium">
                          {p.name} {p.isBot ? '(AI)' : ''}
                        </td>
                        <td className="py-2 uppercase">{p.team}</td>
                        <td className="py-2 text-right font-mono-num">{p.kills}</td>
                        <td className="py-2 text-right font-mono-num">{p.deaths}</td>
                        <td className="py-2 text-right font-mono-num">{p.score}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {paused && !hud.matchEnded && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-3 sm:p-4 pointer-events-auto">
          <div className="w-full max-w-sm max-h-[92dvh] overflow-y-auto tactical-scroll rounded-xl bg-[#121722] border border-white/15 p-5 sm:p-6 space-y-3">
            <h3 className="font-display font-bold text-xl text-white">LEFPS · Match Paused</h3>
            <p className="text-xs text-slate-400">
              {modeSpec.name} · Host: {hud.ownerDisplay}
            </p>
            <div className="pt-1 space-y-2">
              <button
                type="button"
                onClick={onResume}
                className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4" />
                <span>Resume Match</span>
              </button>
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="w-full py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm flex items-center justify-center gap-2"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                <span>{isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="w-full py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm"
              >
                Settings
              </button>
              {lanRoom && lanIsHost && onHostReturnLobby && (
                <button
                  type="button"
                  onClick={onHostReturnLobby}
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-200 font-medium text-sm"
                >
                  Return to Local Lobby
                </button>
              )}
              <button
                type="button"
                onClick={onLeaveMatch}
                className="w-full py-2.5 px-4 rounded-lg bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-red-300 font-medium text-sm flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>
                  {lanRoom
                    ? lanIsHost
                      ? 'End Local Server'
                      : 'Disconnect from Host'
                    : 'Leave Match'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* End of Match Overlay */}
      {hud.matchEnded && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-3 sm:p-4 pointer-events-auto">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto tactical-scroll rounded-xl bg-[#121722] border border-amber-500/40 p-5 sm:p-6">
            <div className="flex items-center gap-3 mb-4">
              <Trophy className="w-7 h-7 text-amber-400 shrink-0" />
              <div>
                <div className="text-xs text-amber-400 font-semibold">MATCH COMPLETE</div>
                <h3 className="font-display font-bold text-xl sm:text-2xl text-white">
                  {hud.winnerText || 'Match Finished'}
                </h3>
              </div>
            </div>
            {(() => {
              const localSummary = hud.players.find((p) => p.id === hud.localPlayerId);
              return (
                <div className="grid grid-cols-3 gap-2 mb-4">
                  <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2 text-center">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">K / D</div>
                    <div className="text-sm sm:text-base font-display font-bold font-mono-num text-white">
                      {localSummary?.kills ?? 0} / {localSummary?.deaths ?? 0}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2 text-center">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">Headshots</div>
                    <div className="text-sm sm:text-base font-display font-bold font-mono-num text-amber-400">
                      {hud.headshots}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2 text-center">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">Accuracy</div>
                    <div className="text-sm sm:text-base font-display font-bold font-mono-num text-sky-400">
                      {hud.accuracyPct}%
                    </div>
                  </div>
                </div>
              );
            })()}
            <div className="max-h-48 sm:max-h-56 overflow-y-auto tactical-scroll mb-4 sm:mb-5">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-2">Operator</th>
                    <th className="py-2 text-right">K</th>
                    <th className="py-2 text-right">D</th>
                    <th className="py-2 text-right">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {[...hud.players]
                    .sort((a, b) => b.score - a.score)
                    .map((p) => (
                      <tr key={p.id} className="border-b border-white/5 text-slate-200">
                        <td className="py-1.5 font-medium">{p.name}</td>
                        <td className="py-1.5 text-right font-mono-num">{p.kills}</td>
                        <td className="py-1.5 text-right font-mono-num">{p.deaths}</td>
                        <td className="py-1.5 text-right font-mono-num">{p.score}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
              {onRestartOffline && (
                <button
                  type="button"
                  onClick={onRestartOffline}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Play Again</span>
                </button>
              )}
              {lanRoom && lanIsHost && onHostReturnLobby && (
                <button
                  type="button"
                  onClick={onHostReturnLobby}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm"
                >
                  Return to Lobby
                </button>
              )}
              <button
                type="button"
                onClick={onLeaveMatch}
                className="flex-1 py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm"
              >
                {lanRoom ? (lanIsHost ? 'End Local Server' : 'Disconnect') : 'Return to Menu'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

