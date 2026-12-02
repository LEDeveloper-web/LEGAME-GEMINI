export const DEFAULT_LAN_PORT = 7777;
export const LAN_DISCOVERY_PORT = 7778;
export const LEFPS_LOCAL_GAME_VERSION = 'LEFPS-1.0';

export type ParsedLocalAddressResult =
  | {
      ok: true;
      ip: string;
      port: number;
      address: string;
      wsUrl: string;
      httpUrl: string;
    }
  | {
      ok: false;
      error: string;
    };

export function isValidIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    if (part.length > 1 && part.startsWith('0')) return false;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return false;
  }
  return true;
}

export function isBlockedMetadataIp(ip: string): boolean {
  return ip === '169.254.169.254';
}

/**
 * Strictly parses local IP-only ("192.168.43.1") or IP:Port ("192.168.43.1:7777", "192.168.1.100:8888")
 * input for Local Multiplayer without requiring domains, URLs, server codes, or cloud addresses.
 */
export function parseLocalAddressInput(
  rawIpOrHostPort: string,
  rawPortOptional?: string
): ParsedLocalAddressResult {
  const trimmed = rawIpOrHostPort.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter the host local IPv4 address (e.g. 192.168.43.1).' };
  }

  if (/^https?:\/\//i.test(trimmed) || /^wss?:\/\//i.test(trimmed) || trimmed.includes('/')) {
    return {
      ok: false,
      error: 'Enter only IP or IP:Port (e.g. 192.168.43.1 or 192.168.43.1:7777), not a URL.',
    };
  }

  let ip = trimmed;
  let portStr = (rawPortOptional || '').trim();

  const colonIdx = trimmed.indexOf(':');
  if (colonIdx !== -1) {
    if (trimmed.indexOf(':', colonIdx + 1) !== -1) {
      return { ok: false, error: 'Invalid address format. Use IPv4 or IPv4:Port.' };
    }
    ip = trimmed.slice(0, colonIdx).trim();
    const inlinePort = trimmed.slice(colonIdx + 1).trim();
    if (!inlinePort) {
      return { ok: false, error: 'Port is missing after ":". Example: 192.168.43.1:7777.' };
    }
    portStr = inlinePort;
  }

  if (!isValidIpv4(ip)) {
    return {
      ok: false,
      error: 'Invalid IPv4 address format. Example: 192.168.43.1 or 192.168.1.100:8888.',
    };
  }

  if (isBlockedMetadataIp(ip)) {
    return { ok: false, error: 'Invalid host IP address.' };
  }

  let port = DEFAULT_LAN_PORT;
  if (portStr !== '') {
    if (!/^\d{1,5}$/.test(portStr)) {
      return { ok: false, error: 'Port must be a number between 1 and 65535.' };
    }
    port = Number(portStr);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return { ok: false, error: 'Port must be between 1 and 65535.' };
    }
  }

  return {
    ok: true,
    ip,
    port,
    address: `${ip}:${port}`,
    wsUrl: `ws://${ip}:${port}/ws`,
    httpUrl: `http://${ip}:${port}`,
  };
}
