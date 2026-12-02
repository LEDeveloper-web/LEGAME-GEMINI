import type { RegionId } from './types.ts';

export interface RegionInfo {
  id: RegionId;
  code: string;
  hubCity: string;
  description: string;
}

export const REGIONS: RegionInfo[] = [
  { id: 'Asia', code: 'AS', hubCity: 'Singapore / Tokyo', description: 'East & Southeast Asia tactical relay' },
  { id: 'North America', code: 'NA', hubCity: 'Virginia / Oregon', description: 'North American continental cluster' },
  { id: 'South America', code: 'SA', hubCity: 'Sao Paulo', description: 'South American regional gateway' },
  { id: 'Europe', code: 'EU', hubCity: 'Frankfurt / London', description: 'European low-latency backbone' },
  { id: 'Africa', code: 'AF', hubCity: 'Johannesburg', description: 'African regional node' },
  { id: 'Oceania', code: 'OC', hubCity: 'Sydney', description: 'Australia & Pacific cluster' },
];

export function recommendRegionFromTimezone(): RegionId {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz.startsWith('Asia/')) return 'Asia';
    if (tz.startsWith('Europe/')) return 'Europe';
    if (tz.startsWith('Australia/') || tz.startsWith('Pacific/')) return 'Oceania';
    if (tz.startsWith('Africa/')) return 'Africa';
    if (
      tz.startsWith('America/Sao_Paulo') ||
      tz.startsWith('America/Argentina') ||
      tz.startsWith('America/Santiago') ||
      tz.startsWith('America/Bogota') ||
      tz.startsWith('America/Lima')
    ) {
      return 'South America';
    }
    if (tz.startsWith('America/')) return 'North America';
  } catch {
    // ignore
  }
  return 'North America';
}
