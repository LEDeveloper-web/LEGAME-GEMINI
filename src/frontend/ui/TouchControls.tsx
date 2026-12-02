import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  Pause,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  Zap,
  Layers,
  Hand,
} from 'lucide-react';
import type { DeviceCategory, GameSettings } from '../../shared/types.ts';
import type { FpsGameEngine } from '../engine/fpsEngine.ts';

interface TouchControlsProps {
  engineRef: React.RefObject<FpsGameEngine | null>;
  settings: GameSettings;
  deviceCategory: DeviceCategory;
  interactPrompt: string | null;
  onPause: () => void;
}

type TouchBtnKey = keyof GameSettings['controls']['touchButtons'];

const DEFAULT_BTN_COORDS: Record<TouchBtnKey, { x: number; y: number }> = {
  shoot: { x: 86, y: 74 },
  aim: { x: 75, y: 66 },
  reload: { x: 88, y: 50 },
  jump: { x: 76, y: 83 },
  crouch: { x: 66, y: 84 },
  sprint: { x: 14, y: 54 },
  swap: { x: 88, y: 36 },
  interact: { x: 50, y: 74 },
};

const PORTRAIT_BTN_COORDS: Record<TouchBtnKey, { x: number; y: number }> = {
  shoot: { x: 82, y: 76 },
  aim: { x: 84, y: 61 },
  reload: { x: 85, y: 47 },
  swap: { x: 69, y: 55 },
  jump: { x: 64, y: 70 },
  crouch: { x: 64, y: 84 },
  sprint: { x: 15, y: 67 },
  interact: { x: 50, y: 63 },
};

const SHORT_LANDSCAPE_BTN_COORDS: Record<TouchBtnKey, { x: number; y: number }> = {
  shoot: { x: 87, y: 72 },
  aim: { x: 75, y: 62 },
  reload: { x: 88, y: 46 },
  swap: { x: 77, y: 38 },
  jump: { x: 77, y: 83 },
  crouch: { x: 66, y: 83 },
  sprint: { x: 11, y: 46 },
  interact: { x: 50, y: 64 },
};

export const TouchControls: React.FC<TouchControlsProps> = ({
  engineRef,
  settings,
  deviceCategory,
  interactPrompt,
  onPause,
}) => {
  const [knobPos, setKnobPos] = useState({ x: 0, y: 0 });
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 800,
    height: typeof window !== 'undefined' ? window.innerHeight : 600,
  }));

  const stickOrigin = useRef<{ x: number; y: number; id: number } | null>(null);
  const lookTouch = useRef<{ x: number; y: number; id: number } | null>(null);
  const mouseLookRef = useRef<{ x: number; y: number; active: boolean }>({ x: 0, y: 0, active: false });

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
  const isShortLandscape = !isPortrait && viewport.height <= 480;
  const isCompactStick = (isPortrait && viewport.width < 520) || isShortLandscape;
  const stickMaxRadius = deviceCategory === 'TABLET' ? 48 : isCompactStick ? 36 : 44;

  const btns = settings.controls.touchButtons;
  const tabletMul = deviceCategory === 'TABLET' ? 1.2 : isPortrait && viewport.width < 390 ? 0.9 : 1;

  const resolvePos = (key: TouchBtnKey) => {
    const cfg = btns[key];
    const def = DEFAULT_BTN_COORDS[key];
    const isDefaultPos = Math.abs(cfg.x - def.x) < 0.5 && Math.abs(cfg.y - def.y) < 0.5;
    if (isDefaultPos) {
      if (isPortrait) return PORTRAIT_BTN_COORDS[key];
      if (isShortLandscape) return SHORT_LANDSCAPE_BTN_COORDS[key];
    }
    return {
      x: Math.max(8, Math.min(92, cfg.x)),
      y: Math.max(18, Math.min(90, cfg.y)),
    };
  };

  const handleStickStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    const t = e.changedTouches[0];
    if (!t) return;
    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    stickOrigin.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      id: t.identifier,
    };
  };

  const handleStickMove = (e: React.TouchEvent) => {
    e.stopPropagation();
    if (!stickOrigin.current) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === stickOrigin.current.id) {
        const dx = t.clientX - stickOrigin.current.x;
        const dy = t.clientY - stickOrigin.current.y;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(stickMaxRadius, dist);
        const angle = Math.atan2(dy, dx);
        const kx = Math.cos(angle) * clamped;
        const ky = Math.sin(angle) * clamped;
        setKnobPos({ x: kx, y: ky });
        engineRef.current?.setTouchMove(kx / stickMaxRadius, -ky / stickMaxRadius);
      }
    }
  };

  const handleStickEnd = (e: React.TouchEvent) => {
    e.stopPropagation();
    stickOrigin.current = null;
    setKnobPos({ x: 0, y: 0 });
    engineRef.current?.setTouchMove(0, 0);
  };

  const handleLookStart = (e: React.TouchEvent) => {
    const t = e.changedTouches[0];
    if (!t) return;
    lookTouch.current = { x: t.clientX, y: t.clientY, id: t.identifier };
  };

  const handleLookMove = (e: React.TouchEvent) => {
    if (!lookTouch.current) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouch.current.id) {
        const dx = t.clientX - lookTouch.current.x;
        const dy = t.clientY - lookTouch.current.y;
        lookTouch.current.x = t.clientX;
        lookTouch.current.y = t.clientY;
        engineRef.current?.addTouchLook(dx, dy);
      }
    }
  };

  const handleLookEnd = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (lookTouch.current && e.changedTouches[i].identifier === lookTouch.current.id) {
        lookTouch.current = null;
      }
    }
  };

  const shootPos = resolvePos('shoot');
  const aimPos = resolvePos('aim');
  const reloadPos = resolvePos('reload');
  const jumpPos = resolvePos('jump');
  const crouchPos = resolvePos('crouch');
  const sprintPos = resolvePos('sprint');
  const swapPos = resolvePos('swap');
  const interactPos = resolvePos('interact');

  return (
    <div className="fixed inset-0 z-20 pointer-events-none touch-none-zone">
      {/* Right-half look pad (touch + desktop touch-preview drag fallback) */}
      <div
        className="absolute top-0 right-0 w-1/2 h-full pointer-events-auto"
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
        onMouseDown={(e) => {
          if (document.pointerLockElement) return;
          mouseLookRef.current = { x: e.clientX, y: e.clientY, active: true };
        }}
        onMouseMove={(e) => {
          if (!mouseLookRef.current.active || document.pointerLockElement) return;
          const dx = e.clientX - mouseLookRef.current.x;
          const dy = e.clientY - mouseLookRef.current.y;
          mouseLookRef.current.x = e.clientX;
          mouseLookRef.current.y = e.clientY;
          engineRef.current?.addTouchLook(dx, dy);
        }}
        onMouseUp={() => {
          mouseLookRef.current.active = false;
        }}
        onMouseLeave={() => {
          mouseLookRef.current.active = false;
        }}
      />

      {/* Left virtual joystick */}
      <div
        className={`absolute rounded-full border-2 border-white/25 bg-slate-950/45 flex items-center justify-center pointer-events-auto ${
          deviceCategory === 'TABLET'
            ? 'left-6 bottom-8 w-36 h-36'
            : isCompactStick
            ? 'left-3 bottom-4 w-28 h-28'
            : 'left-6 bottom-6 w-32 h-32'
        }`}
        onTouchStart={handleStickStart}
        onTouchMove={handleStickMove}
        onTouchEnd={handleStickEnd}
        onTouchCancel={handleStickEnd}
      >
        <div
          className={`rounded-full bg-amber-500/80 border border-amber-300 shadow-lg ${
            isCompactStick ? 'w-12 h-12' : 'w-14 h-14'
          }`}
          style={{ transform: `translate(${knobPos.x}px, ${knobPos.y}px)` }}
        />
      </div>

      {/* Pause button */}
      <button
        type="button"
        onClick={onPause}
        className="absolute top-3 right-3 sm:top-4 sm:right-4 w-11 h-11 rounded-lg bg-slate-900/85 border border-white/15 text-white flex items-center justify-center pointer-events-auto active:scale-95"
        aria-label="Pause"
      >
        <Pause className="w-5 h-5" />
      </button>

      {/* Customizable orientation-safe action buttons */}
      <button
        type="button"
        onTouchStart={(e) => {
          e.stopPropagation();
          engineRef.current?.setTouchFire(true);
        }}
        onTouchEnd={(e) => {
          e.stopPropagation();
          engineRef.current?.setTouchFire(false);
        }}
        onTouchCancel={() => engineRef.current?.setTouchFire(false)}
        onMouseDown={() => engineRef.current?.setTouchFire(true)}
        onMouseUp={() => engineRef.current?.setTouchFire(false)}
        onMouseLeave={() => engineRef.current?.setTouchFire(false)}
        style={{
          left: `${shootPos.x}%`,
          top: `${shootPos.y}%`,
          transform: `translate(-50%, -50%) scale(${(btns.shoot.scale * tabletMul).toFixed(2)})`,
        }}
        className="absolute w-16 h-16 rounded-full bg-red-600/80 border-2 border-red-300/70 text-white flex items-center justify-center pointer-events-auto active:scale-90"
        aria-label="Shoot"
      >
        <Crosshair className="w-7 h-7" />
      </button>

      <button
        type="button"
        onClick={() => engineRef.current?.toggleTouchAds()}
        style={{
          left: `${aimPos.x}%`,
          top: `${aimPos.y}%`,
          transform: `translate(-50%, -50%) scale(${(btns.aim.scale * tabletMul).toFixed(2)})`,
        }}
        className="absolute w-12 h-12 rounded-full bg-slate-900/75 border border-white/25 text-white flex items-center justify-center pointer-events-auto active:scale-90"
        aria-label="Aim"
      >
        <Eye className="w-5 h-5" />
      </button>

      <button
        type="button"
        onClick={() => engineRef.current?.triggerReload()}
        style={{
          left: `${reloadPos.x}%`,
          top: `${reloadPos.y}%`,
          transform: `translate(-50%, -50%) scale(${(btns.reload.scale * tabletMul).toFixed(2)})`,
        }}
        className="absolute w-12 h-12 rounded-full bg-slate-900/75 border border-white/25 text-white flex items-center justify-center pointer-events-auto active:scale-90"
        aria-label="Reload"
      >
        <RefreshCw className="w-5 h-5" />
      </button>

      <button
        type="button"
        onClick={() => engineRef.current?.triggerJump()}
        style={{
          left: `${jumpPos.x}%`,
          top: `${jumpPos.y}%`,
          transform: `translate(-50%, -50%) scale(${(btns.jump.scale * tabletMul).toFixed(2)})`,
        }}
        className="absolute w-12 h-12 rounded-full bg-slate-900/75 border border-white/25 text-white flex items-center justify-center pointer-events-auto active:scale-90"
        aria-label="Jump"
      >
        <ArrowUp className="w-5 h-5" />
      </button>

      <button
        type="button"
        onClick={() => engineRef.current?.toggleTouchCrouch()}
        style={{
          left: `${crouchPos.x}%`,
          top: `${crouchPos.y}%`,
          transform: `translate(-50%, -50%) scale(${(btns.crouch.scale * tabletMul).toFixed(2)})`,
        }}
        className="absolute w-12 h-12 rounded-full bg-slate-900/75 border border-white/25 text-white flex items-center justify-center pointer-events-auto active:scale-90"
        aria-label="Crouch"
      >
        <ArrowDown className="w-5 h-5" />
      </button>

      <button
        type="button"
        onTouchStart={(e) => {
          e.stopPropagation();
          engineRef.current?.setTouchSprint(true);
        }}
        onTouchEnd={(e) => {
          e.stopPropagation();
          engineRef.current?.setTouchSprint(false);
        }}
        onTouchCancel={() => engineRef.current?.setTouchSprint(false)}
        onMouseDown={() => engineRef.current?.setTouchSprint(true)}
        onMouseUp={() => engineRef.current?.setTouchSprint(false)}
        onMouseLeave={() => engineRef.current?.setTouchSprint(false)}
        style={{
          left: `${sprintPos.x}%`,
          top: `${sprintPos.y}%`,
          transform: `translate(-50%, -50%) scale(${(btns.sprint.scale * tabletMul).toFixed(2)})`,
        }}
        className="absolute w-12 h-12 rounded-full bg-slate-900/75 border border-white/25 text-amber-400 flex items-center justify-center pointer-events-auto active:scale-90"
        aria-label="Sprint"
      >
        <Zap className="w-5 h-5" />
      </button>

      <button
        type="button"
        onClick={() => engineRef.current?.cycleWeaponSlot()}
        style={{
          left: `${swapPos.x}%`,
          top: `${swapPos.y}%`,
          transform: `translate(-50%, -50%) scale(${(btns.swap.scale * tabletMul).toFixed(2)})`,
        }}
        className="absolute w-12 h-12 rounded-full bg-slate-900/75 border border-white/25 text-white flex items-center justify-center pointer-events-auto active:scale-90"
        aria-label="Swap Weapon"
      >
        <Layers className="w-5 h-5" />
      </button>

      {interactPrompt && (
        <button
          type="button"
          onTouchStart={(e) => {
            e.stopPropagation();
            engineRef.current?.setTouchInteract(true);
          }}
          onTouchEnd={(e) => {
            e.stopPropagation();
            engineRef.current?.setTouchInteract(false);
          }}
          onMouseDown={() => engineRef.current?.setTouchInteract(true)}
          onMouseUp={() => engineRef.current?.setTouchInteract(false)}
          style={{
            left: `${interactPos.x}%`,
            top: `${interactPos.y}%`,
            transform: `translate(-50%, -50%) scale(${(btns.interact.scale * tabletMul).toFixed(2)})`,
          }}
          className="absolute px-4 py-3 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs flex items-center gap-1.5 pointer-events-auto"
        >
          <Hand className="w-4 h-4" />
          <span>Interact</span>
        </button>
      )}
    </div>
  );
};

