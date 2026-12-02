import type { DeviceCategory, DeviceIdentity } from '../../shared/types.ts';

interface UserAgentDataLike {
  mobile?: boolean;
  platform?: string;
  brands?: { brand: string; version: string }[];
  getHighEntropyValues?: (hints: string[]) => Promise<{
    model?: string;
    platform?: string;
    platformVersion?: string;
  }>;
}

export function routeForDevice(category: DeviceCategory): DeviceIdentity['routePrefix'] {
  if (category === 'MOBILE') return '/mobile/';
  if (category === 'TABLET') return '/table/';
  if (category === 'OTHER') return '/other/';
  return '/laptop/';
}

export function parseDeviceRoute(pathname: string): DeviceCategory | null {
  const lower = pathname.toLowerCase();
  if (lower === '/mobile' || lower.startsWith('/mobile/')) return 'MOBILE';
  if (lower === '/table' || lower.startsWith('/table/')) return 'TABLET';
  if (lower === '/laptop' || lower.startsWith('/laptop/')) return 'LAPTOP';
  if (lower === '/other' || lower.startsWith('/other/')) return 'OTHER';
  return null;
}

function summarizeBrowserEngine(ua: string): { engine: string; browserInfo: string } {
  let engine = 'Unknown';
  let name = 'Browser';
  if (/Edg\//i.test(ua)) {
    engine = 'Chromium';
    name = 'Edge';
  } else if (/OPR\/|Opera/i.test(ua)) {
    engine = 'Chromium';
    name = 'Opera';
  } else if (/Firefox|FxiOS/i.test(ua)) {
    engine = 'Firefox';
    name = 'Firefox';
  } else if (/Chrome|CriOS|Chromium/i.test(ua)) {
    engine = 'Chromium';
    name = 'Chrome';
  } else if (/Safari/i.test(ua)) {
    engine = 'WebKit';
    name = 'Safari';
  }
  return { engine, browserInfo: name };
}

export function getClientDeviceName(category: DeviceCategory, osHint?: string): string {
  const os = osHint || 'Unknown';
  if (category === 'MOBILE') {
    if (os === 'Android') return 'Android Smartphone';
    if (os === 'iOS') return 'iPhone Mobile';
    return 'Mobile Smartphone';
  }
  if (category === 'TABLET') {
    if (os === 'iPadOS') return 'iPadOS Tablet';
    if (os === 'Android') return 'Android Tablet';
    return 'Tablet Device';
  }
  if (category === 'OTHER') {
    if (os === 'SmartTV') return 'Smart TV / Display Browser';
    if (os === 'Console') return 'Gaming Handheld / Console';
    return 'Specialized / Unclassified Device';
  }
  if (os === 'Windows') return 'Windows PC / Laptop';
  if (os === 'macOS') return 'macOS Laptop / Desktop';
  if (os === 'ChromeOS') return 'Chromebook';
  if (os === 'Linux') return 'Linux PC / Laptop';
  return 'PC / Laptop';
}

/**
 * Pure Device Identity Detection Engine.
 * Strictly separated from hardware/graphics capability checks and NEVER influenced by URL,
 * query params, browser zoom, orientation, or localStorage overrides.
 */
export function detectDeviceIdentity(): DeviceIdentity {
  const ua = navigator.userAgent || '';
  const uaData = (navigator as { userAgentData?: UserAgentDataLike }).userAgentData;
  const platformHint = String(uaData?.platform || navigator.platform || '').trim();
  const { engine, browserInfo } = summarizeBrowserEngine(ua);

  // Physical screen dimensions (zoom-invariant and orientation-invariant via min/max)
  const sw = screen.width || window.innerWidth || 1280;
  const sh = screen.height || window.innerHeight || 720;
  const physicalScreenMin = Math.min(sw, sh);
  const physicalScreenMax = Math.max(sw, sh);

  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const primaryFine = window.matchMedia('(pointer: fine)').matches;
  const anyFine = window.matchMedia('(any-pointer: fine)').matches;
  const hoverCapable =
    window.matchMedia('(hover: hover)').matches || window.matchMedia('(any-hover: hover)').matches;
  const touchSupported =
    coarsePointer || 'ontouchstart' in window || navigator.maxTouchPoints > 0;

  const pointerType: 'coarse' | 'fine' | 'none' = primaryFine
    ? 'fine'
    : coarsePointer
    ? 'coarse'
    : anyFine
    ? 'fine'
    : 'none';

  // Multi-signal OS & device-class indicators
  const isSmartTvOrHandheld =
    /SmartTV|Smart-TV|Tizen|Web0S|WebOS|BRAVIA|GoogleTV|Roku|HbbTV|AppleTV|PlayStation|Xbox|Nintendo|SteamDeck|Steam Deck|Oculus|Quest|Viera|NetCast|AFTT|AFTB|AFTM|CrKey/i.test(
      ua
    );

  // macOS laptops have maxTouchPoints <= 1 (typically 0); iPadOS in Safari desktop mode has maxTouchPoints > 1
  const isIpad =
    /iPad/i.test(ua) ||
    ((/Macintosh/i.test(ua) || /MacIntel/i.test(platformHint)) && navigator.maxTouchPoints > 1);
  const isIphone = /iPhone|iPod/i.test(ua);
  const isWindowsPhone = /Windows Phone|IEMobile/i.test(ua);
  const isAndroid = /Android/i.test(ua) || platformHint.toLowerCase() === 'android';
  const isAndroidMobile = isAndroid && (/Mobile/i.test(ua) || uaData?.mobile === true);
  const isAndroidTablet =
    (isAndroid && !/Mobile/i.test(ua) && uaData?.mobile !== true) ||
    /Kindle|Silk|KFAPWI|KFOT|KFTT|SM-T|SM-X|Lenovo Tab|Nexus 7|Nexus 9|Nexus 10/i.test(ua);

  let os = 'Unknown';
  if (isSmartTvOrHandheld) {
    os = /PlayStation|Xbox|Nintendo|SteamDeck|Steam Deck/i.test(ua) ? 'Console' : 'SmartTV';
  } else if (isIpad) {
    os = 'iPadOS';
  } else if (isIphone) {
    os = 'iOS';
  } else if (isAndroid) {
    os = 'Android';
  } else if (isWindowsPhone) {
    os = 'Windows Phone';
  } else if (/Windows/i.test(ua) || /Win/i.test(platformHint)) {
    os = 'Windows';
  } else if (/Macintosh|Mac OS X/i.test(ua) || /Mac/i.test(platformHint)) {
    os = 'macOS';
  } else if (/CrOS/i.test(ua) || /Chrome OS/i.test(platformHint)) {
    os = 'ChromeOS';
  } else if (/Linux/i.test(ua) || /Linux/i.test(platformHint)) {
    os = 'Linux';
  }

  const isDesktopOs = ['Windows', 'macOS', 'Linux', 'ChromeOS'].includes(os);

  // Strict multi-signal classification (external keyboard/mouse or zoom never overrides smartphone/tablet/desktop identity)
  let category: DeviceCategory;
  let classificationReason: string;

  if (isSmartTvOrHandheld || physicalScreenMax < 280) {
    category = 'OTHER';
    classificationReason = 'Smart TV / Console / Embedded display signature';
  } else if (isIphone || isWindowsPhone || isAndroidMobile) {
    category = 'MOBILE';
    classificationReason = `${os} smartphone indicators`;
  } else if (isIpad || isAndroidTablet) {
    category = 'TABLET';
    classificationReason = `${os} tablet indicators`;
  } else if (isDesktopOs) {
    // Windows/macOS/Linux/ChromeOS stays LAPTOP even with a touchscreen or zoomed viewport
    category = 'LAPTOP';
    classificationReason = `${os} PC/Laptop platform`;
  } else if (touchSupported && !isDesktopOs) {
    if (physicalScreenMin >= 600 && physicalScreenMax >= 800) {
      category = 'TABLET';
      classificationReason = 'Touch-primary tablet form factor';
    } else {
      category = 'MOBILE';
      classificationReason = 'Touch-primary mobile form factor';
    }
  } else if (pointerType === 'fine' && hoverCapable) {
    category = 'LAPTOP';
    classificationReason = 'Fine pointer + hover desktop profile';
  } else {
    category = 'OTHER';
    classificationReason = 'Unclassified or non-standard input device';
  }

  return {
    category,
    routePrefix: routeForDevice(category),
    deviceLabel: getClientDeviceName(category, os),
    os,
    browserEngine: engine,
    browserInfo: `${browserInfo} (${os})`,
    platform: platformHint || os,
    touchSupported,
    pointerType,
    physicalScreenMin,
    physicalScreenMax,
    isSmartTvOrHandheld,
    classificationReason,
  };
}

/**
 * Queries User-Agent Client Hints high-entropy values when exposed by Chromium
 * to further refine tablet/mobile identification on initial session load.
 */
export async function detectHighEntropyDeviceIdentity(): Promise<DeviceIdentity> {
  const base = detectDeviceIdentity();
  const uaData = (navigator as { userAgentData?: UserAgentDataLike }).userAgentData;
  if (!uaData?.getHighEntropyValues) return base;

  try {
    const hints = await uaData.getHighEntropyValues(['model', 'platform']);
    const model = String(hints.model || '');
    const plat = String(hints.platform || '');
    if (
      base.category === 'MOBILE' &&
      /iPad|SM-T|SM-X|Tab|Pixel Tablet/i.test(model) &&
      uaData.mobile === false
    ) {
      return {
        ...base,
        category: 'TABLET',
        routePrefix: '/table/',
        deviceLabel: getClientDeviceName('TABLET', plat || base.os),
        classificationReason: 'Client Hints tablet model signature',
      };
    }
  } catch {
    // Permission or unsupported hint: keep base multi-signal identity
  }
  return base;
}

/**
 * Enforces that the browser URL matches the actual detected device identity.
 * NEVER uses URL parameters or the current URL path to override device identity.
 * Strips bypass parameters like ?device= and prevents redirect loops.
 */
export function enforceStrictDeviceRoute(identity: DeviceIdentity): {
  redirected: boolean;
  canonicalRoute: DeviceIdentity['routePrefix'];
} {
  const targetPath = identity.routePrefix;
  const params = new URLSearchParams(window.location.search);
  const hadOverrideParam = params.has('device') || params.has('device_type');
  params.delete('device');
  params.delete('device_type');
  const cleanSearch = params.toString() ? `?${params.toString()}` : '';
  const targetUrl = `${targetPath}${cleanSearch}${window.location.hash}`;

  const currentPath = window.location.pathname;
  if (currentPath !== targetPath || hadOverrideParam) {
    window.history.replaceState(null, '', targetUrl);
    return { redirected: currentPath !== targetPath, canonicalRoute: targetPath };
  }

  return { redirected: false, canonicalRoute: targetPath };
}
