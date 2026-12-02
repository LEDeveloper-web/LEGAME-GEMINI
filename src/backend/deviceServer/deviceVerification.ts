import type { NextFunction, Request, Response } from 'express';
import type { DeviceCategory } from '../../shared/types.ts';

export type ServerConfidence = 'high' | 'ambiguous_apple' | 'uncertain';

export interface ServerDeviceClassification {
  category: DeviceCategory | null;
  expectedRoute: '/mobile/' | '/table/' | '/laptop/' | '/other/' | null;
  confidence: ServerConfidence;
  os: string;
  browserInfo: string;
}

const VALID_DEVICES = new Set<string>(['MOBILE', 'TABLET', 'LAPTOP', 'OTHER']);

export function routeForDeviceCategory(
  category: DeviceCategory
): '/mobile/' | '/table/' | '/laptop/' | '/other/' {
  if (category === 'MOBILE') return '/mobile/';
  if (category === 'TABLET') return '/table/';
  if (category === 'OTHER') return '/other/';
  return '/laptop/';
}

export function parseDeviceRoutePath(pathname: string): DeviceCategory | null {
  const lower = pathname.toLowerCase();
  if (lower === '/mobile' || lower.startsWith('/mobile/')) return 'MOBILE';
  if (lower === '/table' || lower.startsWith('/table/')) return 'TABLET';
  if (lower === '/laptop' || lower.startsWith('/laptop/')) return 'LAPTOP';
  if (lower === '/other' || lower.startsWith('/other/')) return 'OTHER';
  return null;
}

function summarizeBrowser(ua: string, os: string): string {
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Chrome|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';
  else if (/curl/i.test(ua)) browser = 'curl';
  else if (/node|undici/i.test(ua)) browser = 'NodeClient';
  return `${browser} (${os})`.slice(0, 64);
}

/**
 * Classifies an HTTP request using User-Agent and User-Agent Client Hints.
 * Explicitly accounts for browser limitations (e.g. modern iPadOS Safari reporting
 * Macintosh in User-Agent, which is resolved deterministically on the client via maxTouchPoints).
 */
export function classifyRequestHeaders(req: Request): ServerDeviceClassification {
  const ua = String(req.headers['user-agent'] || '');
  const chMobile = String(req.headers['sec-ch-ua-mobile'] || '').trim();
  const chPlatform = String(req.headers['sec-ch-ua-platform'] || '').replace(/"/g, '').trim();

  // 1. Smart TV, Gaming Consoles, Set-top boxes, VR Headsets -> OTHER (high confidence)
  if (
    /SmartTV|Smart-TV|Tizen|Web0S|WebOS|BRAVIA|GoogleTV|Roku|HbbTV|AppleTV|PlayStation|Xbox|Nintendo|SteamDeck|Steam Deck|Oculus|Quest|Viera|NetCast|AFTT|AFTB|AFTM|CrKey/i.test(
      ua
    )
  ) {
    const os = /PlayStation|Xbox|Nintendo|SteamDeck|Steam Deck/i.test(ua)
      ? 'Console/Handheld'
      : 'SmartTV';
    return {
      category: 'OTHER',
      expectedRoute: '/other/',
      confidence: 'high',
      os,
      browserInfo: summarizeBrowser(ua, os),
    };
  }

  // 2. Explicit Smartphones -> MOBILE (high confidence)
  const isIphone = /iPhone|iPod/i.test(ua);
  const isWindowsPhone = /Windows Phone|IEMobile/i.test(ua);
  const isAndroid = /Android/i.test(ua) || chPlatform.toLowerCase() === 'android';
  const isAndroidMobile = isAndroid && (/Mobile/i.test(ua) || chMobile === '?1');

  if (isIphone || isWindowsPhone || isAndroidMobile) {
    const os = isIphone ? 'iOS' : isAndroid ? 'Android' : 'MobileOS';
    return {
      category: 'MOBILE',
      expectedRoute: '/mobile/',
      confidence: 'high',
      os,
      browserInfo: summarizeBrowser(ua, os),
    };
  }

  // 3. Explicit Tablets -> TABLET (high confidence)
  const isIpadUa = /iPad/i.test(ua);
  const isAndroidTabletUa =
    isAndroid && !/Mobile/i.test(ua) && chMobile !== '?1' && ua.length > 0;
  const isTabletHint = /Kindle|Silk|KFAPWI|KFOT|KFTT|SM-T|SM-X|Lenovo Tab|Nexus 7|Nexus 9|Nexus 10/i.test(
    ua
  );

  if (isIpadUa || isAndroidTabletUa || isTabletHint) {
    const os = isIpadUa ? 'iPadOS' : isAndroid ? 'Android' : 'TabletOS';
    return {
      category: 'TABLET',
      expectedRoute: '/table/',
      confidence: 'high',
      os,
      browserInfo: summarizeBrowser(ua, os),
    };
  }

  // 4. Desktop Windows / ChromeOS / Linux -> LAPTOP (high confidence)
  if (
    /Windows NT|Win64|WOW64|CrOS|X11|Linux x86_64|Linux aarch64|Ubuntu|Fedora/i.test(ua) ||
    ['Windows', 'Chrome OS', 'Linux'].includes(chPlatform)
  ) {
    const os = /Windows/i.test(ua) || chPlatform === 'Windows'
      ? 'Windows'
      : /CrOS/i.test(ua) || chPlatform === 'Chrome OS'
      ? 'ChromeOS'
      : 'Linux';
    return {
      category: 'LAPTOP',
      expectedRoute: '/laptop/',
      confidence: 'high',
      os,
      browserInfo: summarizeBrowser(ua, os),
    };
  }

  // 5. Macintosh UA (MacBook/iMac OR modern iPadOS Safari in desktop UA mode)
  if (/Macintosh|Mac OS X/i.test(ua) || chPlatform === 'macOS') {
    return {
      category: 'LAPTOP',
      expectedRoute: '/laptop/',
      confidence: 'ambiguous_apple',
      os: 'macOS/iPadOS',
      browserInfo: summarizeBrowser(ua, 'macOS/iPadOS'),
    };
  }

  // 6. Generic/CLI/Bot/Empty UA -> uncertain (let client capability check or fallback decide)
  return {
    category: null,
    expectedRoute: null,
    confidence: 'uncertain',
    os: 'Unknown',
    browserInfo: summarizeBrowser(ua, 'Unknown'),
  };
}

function buildSanitizedQuerySuffix(req: Request): string {
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(req.query)) {
    // Strip any device override attempt via query string
    if (key.toLowerCase() === 'device' || key.toLowerCase() === 'device_type') continue;
    if (typeof val === 'string') {
      params.set(key, val);
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/**
 * Express middleware enforcing strict device identity -> URL alignment for page visits.
 * Prevents wrong device routes from loading when server headers classify the device.
 */
export function deviceRouteEnforcementMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (req.method !== 'GET') return next();

  const p = req.path;
  // Skip APIs, Central Device Server, Vite internals, and static asset files
  if (
    p.startsWith('/api') ||
    p.startsWith('/device_server') ||
    p.startsWith('/ws') ||
    p.startsWith('/@') ||
    p.startsWith('/src/') ||
    p.startsWith('/node_modules/') ||
    /\.[a-z0-9]{1,8}$/i.test(p)
  ) {
    return next();
  }

  res.setHeader('Accept-CH', 'Sec-CH-UA-Mobile, Sec-CH-UA-Platform, Sec-CH-UA-Model');
  res.setHeader('Vary', 'User-Agent, Sec-CH-UA-Mobile, Sec-CH-UA-Platform');

  const routeCat = parseDeviceRoutePath(p);
  const isRoot = p === '/' || p === '';
  if (!isRoot && !routeCat) {
    return next();
  }

  const serverCheck = classifyRequestHeaders(req);
  const suffix = buildSanitizedQuerySuffix(req);

  // Root URL automatic redirect when server can classify
  if (isRoot && serverCheck.expectedRoute) {
    return res.redirect(302, `${serverCheck.expectedRoute}${suffix}`);
  }

  // Normalize missing trailing slash on device routes (e.g. /mobile -> /mobile/)
  if (routeCat) {
    const canonicalForRoute = routeForDeviceCategory(routeCat);
    if (serverCheck.confidence === 'high' && serverCheck.category && routeCat !== serverCheck.category) {
      return res.redirect(302, `${serverCheck.expectedRoute}${suffix}`);
    }
    if (
      serverCheck.confidence === 'ambiguous_apple' &&
      routeCat !== 'LAPTOP' &&
      routeCat !== 'TABLET'
    ) {
      return res.redirect(302, `/laptop/${suffix}`);
    }
    if (p !== canonicalForRoute && p === canonicalForRoute.slice(0, -1)) {
      return res.redirect(302, `${canonicalForRoute}${suffix}`);
    }
  }

  return next();
}

/**
 * Cross-checks client-supplied device category against HTTP headers so a client
 * cannot spoof another device category on session creation/validation.
 */
export function resolveServerVerifiedDevice(
  req: Request,
  clientReportedType: unknown,
  clientReportedName?: unknown
): {
  deviceType: DeviceCategory;
  deviceName: string;
  serverConfidence: ServerConfidence;
  browserInfo: string;
} {
  const rawType = typeof clientReportedType === 'string' ? clientReportedType.trim().toUpperCase() : '';
  const validClientType = VALID_DEVICES.has(rawType) ? (rawType as DeviceCategory) : null;
  const serverCheck = classifyRequestHeaders(req);

  let resolvedType: DeviceCategory = validClientType || 'LAPTOP';

  if (serverCheck.confidence === 'high' && serverCheck.category) {
    resolvedType = serverCheck.category;
  } else if (serverCheck.confidence === 'ambiguous_apple') {
    resolvedType = validClientType === 'TABLET' ? 'TABLET' : 'LAPTOP';
  }

  const cleanedName =
    typeof clientReportedName === 'string' && clientReportedName.trim()
      ? clientReportedName.trim().slice(0, 64)
      : serverCheck.browserInfo;

  return {
    deviceType: resolvedType,
    deviceName: cleanedName,
    serverConfidence: serverCheck.confidence,
    browserInfo: serverCheck.browserInfo,
  };
}
