import os from 'node:os';
import type { LanInterfaceInfo, LanNetworkInterfaceType } from '../../shared/types.ts';

function classifyInterface(name: string, address: string): {
  networkType: LanNetworkInterfaceType;
  priority: number;
} {
  const lower = name.toLowerCase();

  // Deprioritize virtual/container adapters when real LAN interfaces are available
  if (/^(docker|veth|br-|virbr|vmnet|vboxnet|tun|tap|wg|tailscale|zt)/i.test(lower)) {
    return { networkType: 'unknown', priority: 5 };
  }

  // Common Android / Mobile Hotspot interfaces & gateway/tether subnets
  if (
    /^(ap\d*|swlan\d*|wlan1|rndis\d*|usb\d*|ncm\d*)/i.test(lower) ||
    address.startsWith('192.168.43.') ||
    address.startsWith('192.168.49.') ||
    address.startsWith('172.20.10.')
  ) {
    return { networkType: 'hotspot', priority: 100 };
  }

  // Wi-Fi adapters (Linux wlan/wlp, macOS en0, Windows Wi-Fi)
  if (/^(wlan|wlp|wlo|wifi|wi-fi|en0)/i.test(lower) || lower.includes('wi-fi') || lower.includes('wireless')) {
    return { networkType: 'wifi', priority: 90 };
  }

  // Private RFC1918 LAN IPv4 addresses on wired/other adapters
  if (
    address.startsWith('192.168.') ||
    address.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(address)
  ) {
    if (/^(eth|enp|eno|ens|ethernet)/i.test(lower)) {
      return { networkType: 'ethernet', priority: 75 };
    }
    return { networkType: 'wifi', priority: 70 };
  }

  return { networkType: 'unknown', priority: 20 };
}

export function detectLocalNetworkInterfaces(): LanInterfaceInfo[] {
  const ifaces = os.networkInterfaces();
  const candidates: LanInterfaceInfo[] = [];

  for (const [name, entries] of Object.entries(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      // Skip link-local 169.254.x.x unless needed
      if (entry.address.startsWith('169.254.')) continue;
      const { networkType, priority } = classifyInterface(name, entry.address);
      candidates.push({
        name,
        address: entry.address,
        netmask: entry.netmask || '255.255.255.0',
        networkType,
        priority,
      });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority);
  return candidates;
}

export function computeBroadcastAddresses(interfaces: LanInterfaceInfo[]): string[] {
  const targets = new Set<string>(['255.255.255.255', '127.0.0.1']);
  for (const iface of interfaces) {
    const ipParts = iface.address.split('.').map(Number);
    const maskParts = iface.netmask.split('.').map(Number);
    if (ipParts.length === 4 && maskParts.length === 4) {
      const bcast = ipParts.map((oct, idx) => (oct & maskParts[idx]) | (~maskParts[idx] & 0xff));
      targets.add(bcast.join('.'));
    }
  }
  return Array.from(targets);
}
