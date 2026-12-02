import type { BotDifficulty, GameModeId, MapId } from '../../shared/types.ts';

export interface LanHostConfigInput {
  serverName: string;
  hostNickname: string;
  port: number;
  maxPlayers: number;
  mapId: MapId;
  mode: GameModeId;
  matchDurationSec: number;
  visibility: 'public' | 'private';
  passcode: string;
  allowBots: boolean;
  botCount: number;
  botDifficulty: BotDifficulty;
}
