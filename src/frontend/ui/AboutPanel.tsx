import React from 'react';
import { Keyboard, Smartphone, Wifi, Shield, Swords, Server } from 'lucide-react';
import { GAME_MODES } from '../../shared/modes.ts';

export const AboutPanel: React.FC = () => {
  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-[#121722] border border-amber-500/30 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold tracking-widest text-amber-400 uppercase">
            Developed by LEGAME
          </div>
          <h2 className="font-display font-bold text-2xl text-white">LEFPS — Tactical 3D Web Shooter</h2>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl">
            Multi-device browser FPS featuring automatic device routing (/mobile/, /table/, /laptop/, /other/), unified cross-device LEID accounts, Firebase Firestore integration (LEGAME-OFFICIAL-LEFPS), authoritative WebSocket multiplayer, and offline LAN / Bot modes.
          </p>
        </div>
        <div className="px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/10 text-xs font-mono-num text-slate-300">
          Central Backend: <span className="text-amber-400">/device_server/</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Desktop Controls */}
        <div className="rounded-xl bg-[#121722] border border-white/10 p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-400">
            <Keyboard className="w-5 h-5" />
            <h3 className="font-display font-bold text-base text-white">Laptop / Desktop Controls (/laptop/)</h3>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[
              ['W / A / S / D', 'Move Operator'],
              ['Mouse', 'Look / Aim (Pointer Lock)'],
              ['Left Click', 'Fire / Melee Strike'],
              ['Right Click', 'Aim Down Sights / Scope'],
              ['R', 'Reload Magazine'],
              ['Space', 'Jump'],
              ['Shift', 'Sprint'],
              ['C', 'Crouch'],
              ['1 / 2 / 3', 'Primary / Sidearm / Knife'],
              ['E', 'Plant / Defuse C4 Bomb'],
              ['Tab (Hold)', 'Match Scoreboard'],
              ['Esc', 'Pause & Release Mouse'],
            ].map(([key, action]) => (
              <div
                key={key}
                className="flex items-center justify-between p-2 rounded bg-[#0B0E14] border border-white/10"
              >
                <span className="font-mono-num font-bold text-amber-400">{key}</span>
                <span className="text-slate-300">{action}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Mobile / Tablet & Local LAN Guide */}
        <div className="rounded-xl bg-[#121722] border border-white/10 p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-emerald-400">
              <Smartphone className="w-5 h-5" />
              <h3 className="font-display font-bold text-base text-white">
                Mobile (/mobile/) &amp; Tablet (/table/) Support
              </h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              LEFPS inspects viewport dimensions, pointer precision, hover capability, and touch support to route phones to /mobile/ (compact cards &amp; battery-friendly defaults) and tablets to /table/ (larger touch controls &amp; split-column menus).
            </p>
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10">
            <div className="flex items-center gap-2 text-sky-400">
              <Wifi className="w-5 h-5" />
              <h3 className="font-display font-bold text-base text-white">Wi-Fi LAN &amp; Mobile Hotspot</h3>
            </div>
            <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside">
              <li>Connect both Android and Desktop devices to the same Wi-Fi router or Mobile Hotspot.</li>
              <li>On the host, open <strong>Local LAN</strong> and click <strong>Create Local Server</strong>.</li>
              <li>Share the displayed local IPv4 address and port (e.g. <span className="font-mono-num text-amber-400">192.168.43.x:3000</span>).</li>
              <li>On joining devices, enter the Host IP &amp; Port in <strong>Direct IP / Hotspot Join</strong> and click <strong>Scan IP</strong>.</li>
            </ol>
          </div>
        </div>
      </div>

      {/* Modes Overview */}
      <div className="rounded-xl bg-[#121722] border border-white/10 p-5 space-y-3">
        <div className="flex items-center gap-2 text-amber-400">
          <Swords className="w-5 h-5" />
          <h3 className="font-display font-bold text-base text-white">8 Tactical Game Modes</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {GAME_MODES.map((m) => (
            <div key={m.id} className="p-3 rounded-lg bg-[#0B0E14] border border-white/10">
              <div className="font-display font-bold text-sm text-white">{m.name}</div>
              <div className="text-[11px] text-amber-400 mb-1">{m.objectiveLabel}</div>
              <p className="text-[11px] text-slate-400">{m.description}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Fair Play, Central Device Server & Firebase */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl bg-[#121722] border border-white/10 p-5 flex items-start gap-3">
          <Shield className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-300 space-y-1">
            <div className="font-semibold text-white">Server-Authoritative Fair Play &amp; Unified LEID</div>
            <p>
              Online matches run server-authoritative hit validation, movement clamping, and encrypted private passcodes. One unified LEID account works seamlessly across Mobile, Tablet, Laptop, and Other devices.
            </p>
          </div>
        </div>
        <div className="rounded-xl bg-[#121722] border border-white/10 p-5 flex items-start gap-3">
          <Server className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-300 space-y-1">
            <div className="font-semibold text-white">Central Device Server &amp; Firebase Integration</div>
            <p>
              All device interfaces share the central LEFPS backend at /device_server/ with Firebase Firestore (LEGAME-OFFICIAL-LEFPS) and LEID accounts, while offline bot matches and LAN rooms run locally even without internet.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
