import type {
  DeviceIdentity,
  GameSettings,
  HardwareCapabilities,
  PerformanceTier,
} from '../../shared/types.ts';

interface NetworkInformationLike {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

function probeGraphics(): {
  webglSupported: boolean;
  webgl2Supported: boolean;
  webgpuSupported: boolean;
  hardwareAccelerated: boolean;
  maxTextureSize: number;
  renderingScore: number;
} {
  let webglSupported = false;
  let webgl2Supported = false;
  let hardwareAccelerated = true;
  let maxTextureSize = 2048;

  try {
    const canvas = document.createElement('canvas');
    const gl2 = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
    const gl = gl2 || (canvas.getContext('webgl') as WebGLRenderingContext | null);

    if (gl) {
      webglSupported = true;
      webgl2Supported = Boolean(gl2);
      const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      if (typeof maxTex === 'number' && maxTex > 0) {
        maxTextureSize = maxTex;
      }
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        const renderer = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '');
        if (/swiftshader|llvmpipe|software|basic render driver|gdi generic/i.test(renderer)) {
          hardwareAccelerated = false;
        }
      }
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } else {
      hardwareAccelerated = false;
    }
  } catch {
    webglSupported = false;
    webgl2Supported = false;
    hardwareAccelerated = false;
  }

  const webgpuSupported = typeof navigator !== 'undefined' && 'gpu' in navigator;

  let renderingScore = 0;
  if (webglSupported) renderingScore += 25;
  if (webgl2Supported) renderingScore += 25;
  if (hardwareAccelerated) renderingScore += 25;
  if (maxTextureSize >= 8192) renderingScore += 15;
  else if (maxTextureSize >= 4096) renderingScore += 10;
  if (webgpuSupported) renderingScore += 10;

  return {
    webglSupported,
    webgl2Supported,
    webgpuSupported,
    hardwareAccelerated,
    maxTextureSize,
    renderingScore,
  };
}

function computePerformanceTier(params: {
  identity: DeviceIdentity;
  webgl2Supported: boolean;
  webgpuSupported: boolean;
  hardwareAccelerated: boolean;
  maxTextureSize: number;
  deviceMemoryGb: number | null;
  cpuCores: number;
  saveData: boolean;
}): PerformanceTier {
  const {
    identity,
    webgl2Supported,
    webgpuSupported,
    hardwareAccelerated,
    maxTextureSize,
    deviceMemoryGb,
    cpuCores,
    saveData,
  } = params;

  if (
    !webgl2Supported ||
    !hardwareAccelerated ||
    saveData ||
    (deviceMemoryGb !== null && deviceMemoryGb <= 2) ||
    cpuCores <= 2
  ) {
    return 'low';
  }

  if (
    (deviceMemoryGb !== null && deviceMemoryGb <= 4) ||
    cpuCores <= 4 ||
    maxTextureSize < 4096
  ) {
    return 'medium';
  }

  if (
    (webgpuSupported || maxTextureSize >= 8192) &&
    cpuCores >= 8 &&
    (deviceMemoryGb === null || deviceMemoryGb >= 8)
  ) {
    // High-end phones can reach 'high'/'ultra' graphics WHILE remaining MOBILE!
    return identity.category === 'OTHER' ? 'high' : 'ultra';
  }

  return 'high';
}

/**
 * Pure Capability Detection Engine.
 * Inspects graphics, input hardware, networking, memory, CPU concurrency, and display metrics
 * completely independently from device identity/route classification.
 */
export function detectCapabilities(identity: DeviceIdentity): HardwareCapabilities {
  const gfx = probeGraphics();

  const w = window.innerWidth || screen.width || 1280;
  const h = window.innerHeight || screen.height || 720;
  const pixelRatio = Math.min(3, window.devicePixelRatio || 1);
  const orientation: 'portrait' | 'landscape' = h > w ? 'portrait' : 'landscape';

  const anyFine = window.matchMedia('(any-pointer: fine)').matches;
  const hoverCapable =
    window.matchMedia('(hover: hover)').matches || window.matchMedia('(any-hover: hover)').matches;
  const mouseAvailable = anyFine || hoverCapable;
  const keyboardAvailable =
    ['Windows', 'macOS', 'Linux', 'ChromeOS'].includes(identity.os) ||
    mouseAvailable ||
    'keyboard' in navigator;

  const gamepadSupported = typeof navigator.getGamepads === 'function';
  let gamepadConnected = false;
  try {
    if (gamepadSupported) {
      gamepadConnected = Array.from(navigator.getGamepads() || []).some(Boolean);
    }
  } catch {
    gamepadConnected = false;
  }

  const websocketSupported = typeof WebSocket !== 'undefined';
  const webrtcSupported = typeof RTCPeerConnection !== 'undefined';
  const audioSupported =
    typeof AudioContext !== 'undefined' ||
    typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext !== 'undefined';

  const conn = (navigator as { connection?: NetworkInformationLike }).connection;
  const effectiveConnectionType = conn?.effectiveType || null;
  const downlinkMbps = typeof conn?.downlink === 'number' ? conn.downlink : null;
  const rttMs = typeof conn?.rtt === 'number' ? conn.rtt : null;
  const saveData = Boolean(conn?.saveData);
  const online = typeof navigator.onLine === 'boolean' ? navigator.onLine : true;

  const memRaw = (navigator as { deviceMemory?: number }).deviceMemory;
  const deviceMemoryGb = typeof memRaw === 'number' ? memRaw : null;
  const cpuCores = Math.max(1, navigator.hardwareConcurrency || 2);

  const performanceTier = computePerformanceTier({
    identity,
    webgl2Supported: gfx.webgl2Supported,
    webgpuSupported: gfx.webgpuSupported,
    hardwareAccelerated: gfx.hardwareAccelerated,
    maxTextureSize: gfx.maxTextureSize,
    deviceMemoryGb,
    cpuCores,
    saveData,
  });

  return {
    webglSupported: gfx.webglSupported,
    webgl2Supported: gfx.webgl2Supported,
    webgpuSupported: gfx.webgpuSupported,
    hardwareAccelerated: gfx.hardwareAccelerated,
    maxTextureSize: gfx.maxTextureSize,
    renderingScore: gfx.renderingScore,
    touchSupported: identity.touchSupported,
    mouseAvailable,
    keyboardAvailable,
    gamepadSupported,
    gamepadConnected,
    pointerType: identity.pointerType,
    hoverCapable,
    websocketSupported,
    webrtcSupported,
    effectiveConnectionType,
    downlinkMbps,
    rttMs,
    saveData,
    online,
    deviceMemoryGb,
    cpuCores,
    screenWidth: w,
    screenHeight: h,
    pixelRatio,
    orientation,
    audioSupported,
    performanceTier,
  };
}

/**
 * Configures graphics quality, resolution scale, shadows, textures, particle effects,
 * FPS target, audio fallback, and default input controls purely from capabilities & identity.
 * Never alters device identity or URL route.
 */
export function configureGameForCapabilities(
  identity: DeviceIdentity,
  caps: HardwareCapabilities,
  base: GameSettings
): GameSettings {
  const tier = caps.performanceTier;

  let graphics: GameSettings['graphics'];
  if (tier === 'low') {
    graphics = {
      quality: 'Low',
      resolutionScale: 0.75,
      shadows: false,
      textureQuality: 'Low',
      effectsQuality: 'Low',
      fpsLimit: identity.category === 'MOBILE' || identity.category === 'OTHER' ? 30 : 60,
    };
  } else if (tier === 'medium') {
    graphics = {
      quality: 'Medium',
      resolutionScale: identity.category === 'MOBILE' ? 0.85 : 0.9,
      shadows: false,
      textureQuality: 'Medium',
      effectsQuality: 'Medium',
      fpsLimit: 60,
    };
  } else if (tier === 'ultra') {
    graphics = {
      quality: 'Ultra',
      resolutionScale: identity.category === 'MOBILE' ? 1.0 : 1.1,
      shadows: true,
      textureQuality: 'High',
      effectsQuality: 'High',
      fpsLimit: identity.category === 'MOBILE' ? 60 : 0,
    };
  } else {
    graphics = {
      quality: 'High',
      resolutionScale: 1.0,
      shadows: identity.category !== 'OTHER',
      textureQuality: 'High',
      effectsQuality: 'High',
      fpsLimit: identity.category === 'MOBILE' ? 60 : 0,
    };
  }

  const touchControlsMode: GameSettings['controls']['touchControlsMode'] =
    identity.category === 'MOBILE' || identity.category === 'TABLET'
      ? 'auto'
      : identity.category === 'OTHER'
      ? caps.touchSupported
        ? 'always'
        : 'off'
      : 'auto';

  return {
    ...base,
    graphics,
    audio: {
      ...base.audio,
      muted: caps.audioSupported ? base.audio.muted : true,
    },
    controls: {
      ...base.controls,
      touchControlsMode,
    },
  };
}
