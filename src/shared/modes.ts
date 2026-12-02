import type { ModeSpec, GameModeId } from './types.ts';

export const GAME_MODES: ModeSpec[] = [
  {
    id: 'tdm',
    name: 'Team Deathmatch',
    shortName: 'TDM',
    description: 'Alpha vs Bravo squad combat. First team to reach the elimination target or lead at timer end wins.',
    teamBased: true,
    defaultDurationSec: 300,
    defaultScoreLimit: 30,
    supportsBots: true,
    objectiveLabel: 'Eliminate hostile squad',
  },
  {
    id: 'dm',
    name: 'Deathmatch',
    shortName: 'DM',
    description: 'Every operator for themselves. Eliminate all targets and top the combat leaderboard.',
    teamBased: false,
    defaultDurationSec: 240,
    defaultScoreLimit: 25,
    supportsBots: true,
    objectiveLabel: 'Free-for-all eliminations',
  },
  {
    id: 'ctf',
    name: 'Capture the Flag',
    shortName: 'CTF',
    description: 'Infiltrate the enemy base, seize their tactical flag, and return it safely to your own base.',
    teamBased: true,
    defaultDurationSec: 360,
    defaultScoreLimit: 5,
    supportsBots: true,
    objectiveLabel: 'Capture enemy flag',
  },
  {
    id: 'bomb',
    name: 'Bomb Defusal',
    shortName: 'BOMB',
    description: 'Alpha plants the C4 charge at Site A or B. Bravo must eliminate attackers or defuse before detonation.',
    teamBased: true,
    defaultDurationSec: 180,
    defaultScoreLimit: 5,
    supportsBots: true,
    objectiveLabel: 'Plant or defuse C4',
  },
  {
    id: 'arms_race',
    name: 'Arms Race',
    shortName: 'ARMS',
    description: 'Eliminate enemies to advance through every weapon tier. Final kill with the Combat Karambit wins.',
    teamBased: false,
    defaultDurationSec: 300,
    defaultScoreLimit: 10,
    supportsBots: true,
    objectiveLabel: 'Advance weapon ladder',
  },
  {
    id: 'zombie',
    name: 'Zombie Survival',
    shortName: 'ZOMBIE',
    description: 'Hold the perimeter against escalating waves of relentless infected hostiles.',
    teamBased: true,
    defaultDurationSec: 360,
    defaultScoreLimit: 10,
    supportsBots: true,
    objectiveLabel: 'Survive infected waves',
  },
  {
    id: 'training',
    name: 'Training',
    shortName: 'TRAIN',
    description: 'Live-fire proving ground with reactive range targets, recoil testing, and movement drills.',
    teamBased: true,
    defaultDurationSec: 600,
    defaultScoreLimit: 99,
    supportsBots: true,
    objectiveLabel: 'Marksmanship & drills',
  },
  {
    id: 'bot_match',
    name: 'Offline Bot Match',
    shortName: 'SKIRMISH',
    description: 'Configurable solo tactical skirmish against AI bots with full offline statistics.',
    teamBased: true,
    defaultDurationSec: 300,
    defaultScoreLimit: 25,
    supportsBots: true,
    objectiveLabel: 'Tactical AI skirmish',
  },
];

export const MODE_MAP: Record<GameModeId, ModeSpec> = Object.fromEntries(
  GAME_MODES.map((m) => [m.id, m])
) as Record<GameModeId, ModeSpec>;

export function getModeById(id: GameModeId): ModeSpec {
  return MODE_MAP[id] ?? GAME_MODES[0];
}
