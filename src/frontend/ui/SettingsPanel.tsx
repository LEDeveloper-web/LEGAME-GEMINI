import React, { useState } from 'react';
import { Monitor, Volume2, Gamepad2, Globe, Sliders, RotateCcw, Activity, Cpu } from 'lucide-react';
import { REGIONS, recommendRegionFromTimezone } from '../../shared/regions.ts';
import type {
  DeviceIdentity,
  GameSettings,
  GraphicsQuality,
  HardwareCapabilities,
  RegionId,
} from '../../shared/types.ts';
import { getDefaultSettings } from '../accounts/sessionStore.ts';
import { configureGameForCapabilities } from '../device/capabilityDetector.ts';

interface SettingsPanelProps {
  settings: GameSettings;
  deviceIdentity: DeviceIdentity;
  capabilities: HardwareCapabilities;
  onChangeSettings: (next: GameSettings) => void;
}

type SettingsTab = 'graphics' | 'audio' | 'controls' | 'network' | 'gameplay';
type TouchButtonKey = keyof GameSettings['controls']['touchButtons'];

const TOUCH_BUTTON_LABELS: { key: TouchButtonKey; label: string; color: string }[] = [
  { key: 'shoot', label: 'FIRE', color: 'bg-amber-500 text-slate-950' },
  { key: 'aim', label: 'ADS', color: 'bg-sky-500 text-slate-950' },
  { key: 'reload', label: 'RELOAD', color: 'bg-slate-700 text-white' },
  { key: 'jump', label: 'JUMP', color: 'bg-emerald-500 text-slate-950' },
  { key: 'crouch', label: 'CROUCH', color: 'bg-slate-700 text-white' },
  { key: 'sprint', label: 'SPRINT', color: 'bg-slate-700 text-white' },
  { key: 'swap', label: 'SWAP', color: 'bg-slate-700 text-white' },
  { key: 'interact', label: 'USE', color: 'bg-amber-400 text-slate-950' },
];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  deviceIdentity,
  capabilities,
  onChangeSettings,
}) => {
  const [tab, setTab] = useState<SettingsTab>('graphics');
  const [selectedTouchBtn, setSelectedTouchBtn] = useState<TouchButtonKey>('shoot');
  const [pingResult, setPingResult] = useState<{ ms: number; region: string } | null>(null);
  const [pingLoading, setPingLoading] = useState(false);

  const updateGraphics = (patch: Partial<GameSettings['graphics']>) => {
    onChangeSettings({ ...settings, graphics: { ...settings.graphics, ...patch } });
  };

  const updateAudio = (patch: Partial<GameSettings['audio']>) => {
    onChangeSettings({ ...settings, audio: { ...settings.audio, ...patch } });
  };

  const updateControls = (patch: Partial<GameSettings['controls']>) => {
    onChangeSettings({ ...settings, controls: { ...settings.controls, ...patch } });
  };

  const updateTouchButton = (key: TouchButtonKey, patch: { x?: number; y?: number; scale?: number }) => {
    onChangeSettings({
      ...settings,
      controls: {
        ...settings.controls,
        touchButtons: {
          ...settings.controls.touchButtons,
          [key]: { ...settings.controls.touchButtons[key], ...patch },
        },
      },
    });
  };

  const updateGameplay = (patch: Partial<GameSettings['gameplay']>) => {
    onChangeSettings({ ...settings, gameplay: { ...settings.gameplay, ...patch } });
  };

  const runPingDiagnostics = async () => {
    setPingLoading(true);
    try {
      const t0 = performance.now();
      const res = await fetch('/device_server/api/servers/regions/ping');
      const ms = Math.max(1, Math.round(performance.now() - t0));
      if (res.ok) {
        setPingResult({ ms, region: settings.network.preferredRegion });
      }
    } catch {
      setPingResult(null);
    } finally {
      setPingLoading(false);
    }
  };

  const tabs: { id: SettingsTab; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'graphics', label: 'Graphics', Icon: Monitor },
    { id: 'audio', label: 'Audio', Icon: Volume2 },
    { id: 'controls', label: 'Controls & Touch', Icon: Gamepad2 },
    { id: 'network', label: 'Network', Icon: Globe },
    { id: 'gameplay', label: 'Gameplay', Icon: Sliders },
  ];

  const activeBtnCfg = settings.controls.touchButtons[selectedTouchBtn];

  return (
    <div className="rounded-xl bg-[#121722] border border-white/10 p-3.5 sm:p-5 space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                tab === id
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-[#0B0E14] text-slate-300 hover:text-white border border-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onChangeSettings(getDefaultSettings())}
          className="shrink-0 whitespace-nowrap px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Defaults</span>
        </button>
      </div>

      {tab === 'graphics' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-lg bg-[#0B0E14] border border-white/10 space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Quality Preset</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['Low', 'Medium', 'High', 'Ultra'] as GraphicsQuality[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() =>
                      updateGraphics({
                        quality: q,
                        shadows: q !== 'Low',
                        resolutionScale: q === 'Low' ? 0.75 : q === 'Medium' ? 0.9 : 1,
                      })
                    }
                    className={`py-2 rounded text-xs font-semibold border ${
                      settings.graphics.quality === q
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-900 text-slate-300 border-white/10'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>Render Resolution Scale</span>
                <span className="font-mono-num text-amber-400">
                  {Math.round(settings.graphics.resolutionScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.65}
                max={1.25}
                step={0.05}
                value={settings.graphics.resolutionScale}
                onChange={(e) => updateGraphics({ resolutionScale: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>

            <label className="flex items-center justify-between text-xs text-slate-200 pt-1">
              <span>Dynamic Sun Shadows</span>
              <input
                type="checkbox"
                checked={settings.graphics.shadows}
                onChange={(e) => updateGraphics({ shadows: e.target.checked })}
                className="accent-amber-500 w-4 h-4"
              />
            </label>

            <button
              type="button"
              onClick={() =>
                onChangeSettings(configureGameForCapabilities(deviceIdentity, capabilities, settings))
              }
              className="w-full py-2 px-3 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-500/35 text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>
                Auto-Configure for Detected Hardware ({capabilities.performanceTier.toUpperCase()} Tier)
              </span>
            </button>
          </div>

          <div className="p-4 rounded-lg bg-[#0B0E14] border border-white/10 space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Texture Detail</label>
              <select
                value={settings.graphics.textureQuality}
                onChange={(e) =>
                  updateGraphics({ textureQuality: e.target.value as GameSettings['graphics']['textureQuality'] })
                }
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Effects & Tracers</label>
              <select
                value={settings.graphics.effectsQuality}
                onChange={(e) =>
                  updateGraphics({ effectsQuality: e.target.value as GameSettings['graphics']['effectsQuality'] })
                }
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">FPS Limit</label>
              <select
                value={settings.graphics.fpsLimit}
                onChange={(e) => updateGraphics({ fpsLimit: Number(e.target.value) as 0 | 30 | 60 | 120 })}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
              >
                <option value={0}>Uncapped (Native VSync)</option>
                <option value={30}>30 FPS (Battery Saver)</option>
                <option value={60}>60 FPS</option>
                <option value={120}>120 FPS</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {tab === 'audio' && (
        <div className="max-w-xl p-4 rounded-lg bg-[#0B0E14] border border-white/10 space-y-4">
          <label className="flex items-center justify-between text-xs text-white font-semibold">
            <span>Mute All Game Audio</span>
            <input
              type="checkbox"
              checked={settings.audio.muted}
              onChange={(e) => updateAudio({ muted: e.target.checked })}
              className="accent-amber-500 w-4 h-4"
            />
          </label>

          {[
            { key: 'masterVolume' as const, label: 'Master Volume' },
            { key: 'sfxVolume' as const, label: 'Weapons, Footsteps & Combat SFX' },
            { key: 'musicVolume' as const, label: 'Tactical Ambience / Drone' },
          ].map((item) => (
            <div key={item.key}>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>{item.label}</span>
                <span className="font-mono-num text-amber-400">
                  {Math.round(settings.audio[item.key] * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.audio[item.key]}
                onChange={(e) => updateAudio({ [item.key]: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>
          ))}
        </div>
      )}

      {tab === 'controls' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 p-4 rounded-lg bg-[#0B0E14] border border-white/10 space-y-4">
            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>Mouse Look Sensitivity</span>
                <span className="font-mono-num text-amber-400">
                  {settings.controls.mouseSensitivity.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.2}
                max={3.0}
                step={0.05}
                value={settings.controls.mouseSensitivity}
                onChange={(e) => updateControls({ mouseSensitivity: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>Android Touch Look Sensitivity</span>
                <span className="font-mono-num text-amber-400">
                  {settings.controls.touchSensitivity.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.3}
                max={3.0}
                step={0.05}
                value={settings.controls.touchSensitivity}
                onChange={(e) => updateControls({ touchSensitivity: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">On-Screen Touch HUD Mode</label>
              <select
                value={settings.controls.touchControlsMode}
                onChange={(e) =>
                  updateControls({
                    touchControlsMode: e.target.value as GameSettings['controls']['touchControlsMode'],
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
              >
                <option value="auto">Auto (Enabled on Android / Touchscreens)</option>
                <option value="always">Always Show (Test Touch HUD on Desktop)</option>
                <option value="off">Off (Mouse & Keyboard Only)</option>
              </select>
            </div>

            <label className="flex items-center justify-between text-xs text-slate-200">
              <span>Invert Y Look Axis</span>
              <input
                type="checkbox"
                checked={settings.controls.invertY}
                onChange={(e) => updateControls({ invertY: e.target.checked })}
                className="accent-amber-500 w-4 h-4"
              />
            </label>
          </div>

          {/* Interactive Mobile Touch Layout Customizer */}
          <div className="lg:col-span-7 p-4 rounded-lg bg-[#0B0E14] border border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-white">Android Touch Button Layout</div>
                <div className="text-[11px] text-slate-400">
                  Select a button below to customize its X/Y placement and scale
                </div>
              </div>
              <select
                value={selectedTouchBtn}
                onChange={(e) => setSelectedTouchBtn(e.target.value as TouchButtonKey)}
                className="px-2.5 py-1.5 rounded bg-slate-900 border border-white/15 text-xs text-white"
              >
                {TOUCH_BUTTON_LABELS.map((b) => (
                  <option key={b.key} value={b.key}>
                    {b.label} Button
                  </option>
                ))}
              </select>
            </div>

            <div className="relative h-44 rounded-lg bg-slate-950 border border-white/15 overflow-hidden">
              <div className="absolute left-3 bottom-3 w-14 h-14 rounded-full border border-dashed border-white/25 flex items-center justify-center text-[9px] text-slate-500">
                JOYSTICK
              </div>
              {TOUCH_BUTTON_LABELS.map((btn) => {
                const cfg = settings.controls.touchButtons[btn.key];
                const isSelected = btn.key === selectedTouchBtn;
                return (
                  <button
                    key={btn.key}
                    type="button"
                    onClick={() => setSelectedTouchBtn(btn.key)}
                    style={{
                      left: `${cfg.x}%`,
                      top: `${cfg.y}%`,
                      transform: `translate(-50%, -50%) scale(${cfg.scale * 0.75})`,
                    }}
                    className={`absolute px-2.5 py-1.5 rounded-full text-[10px] font-bold ${btn.color} ${
                      isSelected ? 'ring-2 ring-white' : 'opacity-80'
                    }`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Pos X</span>
                  <span className="font-mono-num text-white">{activeBtnCfg.x}%</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={94}
                  value={activeBtnCfg.x}
                  onChange={(e) => updateTouchButton(selectedTouchBtn, { x: Number(e.target.value) })}
                  className="w-full accent-amber-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Pos Y</span>
                  <span className="font-mono-num text-white">{activeBtnCfg.y}%</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={92}
                  value={activeBtnCfg.y}
                  onChange={(e) => updateTouchButton(selectedTouchBtn, { y: Number(e.target.value) })}
                  className="w-full accent-amber-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Size</span>
                  <span className="font-mono-num text-white">{activeBtnCfg.scale.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.6}
                  step={0.05}
                  value={activeBtnCfg.scale}
                  onChange={(e) => updateTouchButton(selectedTouchBtn, { scale: Number(e.target.value) })}
                  className="w-full accent-amber-500"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'network' && (
        <div className="max-w-xl p-4 rounded-lg bg-[#0B0E14] border border-white/10 space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Preferred Continent Region</label>
            <select
              value={settings.network.preferredRegion}
              onChange={(e) =>
                onChangeSettings({
                  ...settings,
                  network: { preferredRegion: e.target.value as RegionId },
                })
              }
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
            >
              {REGIONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id} — {r.hubCity}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-400 mt-1">
              Recommended for your timezone:{' '}
              <strong className="text-amber-400">{recommendRegionFromTimezone()}</strong>
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={runPingDiagnostics}
              disabled={pingLoading}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
            >
              <Activity className="w-4 h-4" />
              <span>{pingLoading ? 'Measuring...' : 'Run Live Ping Test'}</span>
            </button>
            {pingResult && (
              <span className="text-xs font-mono-num text-emerald-400">
                Backend RTT: {pingResult.ms} ms ({pingResult.region})
              </span>
            )}
          </div>
          <div className="pt-3 border-t border-white/10 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Cpu className="w-4 h-4 text-amber-400" />
              <span>
                Device Identity ({deviceIdentity.category}) &amp; Hardware Capabilities
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] font-mono-num">
              <div className="p-2 rounded bg-slate-900 border border-white/10 text-slate-300">
                Route: <span className="text-amber-400">{deviceIdentity.routePrefix}</span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-white/10 text-slate-300">
                OS: <span className="text-white">{deviceIdentity.os}</span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-white/10 text-slate-300">
                Engine: <span className="text-white">{deviceIdentity.browserEngine}</span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-white/10 text-slate-300">
                WebGL / 2:{' '}
                <span className={capabilities.webglSupported ? 'text-emerald-400' : 'text-red-400'}>
                  {capabilities.webglSupported ? 'Yes' : 'No'} /{' '}
                  {capabilities.webgl2Supported ? 'Yes' : 'No'}
                </span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-white/10 text-slate-300">
                WebGPU:{' '}
                <span className="text-sky-400">{capabilities.webgpuSupported ? 'Yes' : 'No'}</span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-white/10 text-slate-300">
                GPU Accel:{' '}
                <span className={capabilities.hardwareAccelerated ? 'text-emerald-400' : 'text-amber-400'}>
                  {capabilities.hardwareAccelerated ? 'HW' : 'SW'}
                </span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-white/10 text-slate-300">
                WS / WebRTC:{' '}
                <span className="text-emerald-400">
                  {capabilities.websocketSupported ? 'Yes' : 'No'} /{' '}
                  {capabilities.webrtcSupported ? 'Yes' : 'No'}
                </span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-white/10 text-slate-300">
                CPU / RAM:{' '}
                <span className="text-white">
                  {capabilities.cpuCores}c /{' '}
                  {capabilities.deviceMemoryGb ? `${capabilities.deviceMemoryGb}GB` : 'N/A'}
                </span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-white/10 text-slate-300">
                Inputs:{' '}
                <span className="text-white">
                  {[
                    capabilities.touchSupported ? 'Touch' : '',
                    capabilities.mouseAvailable ? 'Mouse' : '',
                    capabilities.keyboardAvailable ? 'Kbd' : '',
                    capabilities.gamepadSupported ? 'Pad' : '',
                  ]
                    .filter(Boolean)
                    .join('+')}
                </span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-white/10 text-slate-300">
                Tier:{' '}
                <span className="text-amber-400 uppercase">{capabilities.performanceTier}</span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-white/10 text-slate-300 col-span-2">
                Display:{' '}
                <span className="text-white">
                  {capabilities.screenWidth}x{capabilities.screenHeight} ({capabilities.orientation}) ·
                  Score {capabilities.renderingScore}/100
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'gameplay' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-lg bg-[#0B0E14] border border-white/10 space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Crosshair Style</label>
              <select
                value={settings.gameplay.crosshairStyle}
                onChange={(e) =>
                  updateGameplay({
                    crosshairStyle: e.target.value as GameSettings['gameplay']['crosshairStyle'],
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
              >
                <option value="tactical">Dynamic Tactical Cross</option>
                <option value="cross">Precision Cross</option>
                <option value="dot">Center Dot Only</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Crosshair Color</label>
              <div className="flex items-center gap-2">
                {['#10B981', '#F59E0B', '#38BDF8', '#EF4444', '#FFFFFF'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => updateGameplay({ crosshairColor: c })}
                    style={{ backgroundColor: c }}
                    className={`w-7 h-7 rounded-full border-2 ${
                      settings.gameplay.crosshairColor === c ? 'border-white scale-110' : 'border-transparent'
                    }`}
                  />
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Interface Language</label>
              <select
                value={settings.gameplay.language}
                onChange={(e) =>
                  updateGameplay({ language: e.target.value as GameSettings['gameplay']['language'] })
                }
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
              >
                <option value="EN">English (EN)</option>
                <option value="ES">Español (ES)</option>
                <option value="DE">Deutsch (DE)</option>
                <option value="JP">日本語 (JP)</option>
              </select>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-[#0B0E14] border border-white/10 space-y-3">
            {[
              { key: 'showFpsPing' as const, label: 'Show Live FPS & Ping Readout' },
              { key: 'showMinimap' as const, label: 'Show Tactical Minimap' },
              { key: 'toggleAds' as const, label: 'Toggle Aim Down Sights (Instead of Hold)' },
              { key: 'autoSprint' as const, label: 'Auto Sprint When Moving Forward' },
            ].map((opt) => (
              <label key={opt.key} className="flex items-center justify-between text-xs text-slate-200">
                <span>{opt.label}</span>
                <input
                  type="checkbox"
                  checked={settings.gameplay[opt.key]}
                  onChange={(e) => updateGameplay({ [opt.key]: e.target.checked })}
                  className="accent-amber-500 w-4 h-4"
                />
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
