import { Router } from 'express';
import { REGIONS } from '../../shared/regions.ts';
import {
  listAcceptedFriendIds,
  listLeaderboardAccounts,
} from '../accounts/service.ts';
import { optionalAuth, type AuthRequest } from '../auth/middleware.ts';
import { sanitizeString } from '../security/rateLimit.ts';

const VALID_REGIONS = new Set<string>(REGIONS.map((r) => r.id));

export const leaderboardsRouter = Router();

leaderboardsRouter.get('/', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const category = sanitizeString(req.query.category, 16) || 'global';
    const regionParam = sanitizeString(req.query.region, 32);
    const search = sanitizeString(req.query.search, 32);
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(50, Math.max(5, Number.parseInt(String(req.query.limit || '15'), 10) || 15));

    let friendIds: number[] = [];
    if (category === 'friends') {
      if (!req.account) {
        return res.status(401).json({ error: 'Sign in with LEID to view Friends Leaderboard.' });
      }
      friendIds = await listAcceptedFriendIds(req.account.id);
      friendIds.push(req.account.id);
    }

    const { total, offset, rows } = await listLeaderboardAccounts({
      category,
      region: VALID_REGIONS.has(regionParam) ? regionParam : undefined,
      friendIds,
      search,
      page,
      limit,
    });

    const entries = rows.map((r, idx) => {
      const winRate =
        r.totalMatches > 0 ? Math.round((r.wins / r.totalMatches) * 1000) / 10 : 0;
      const kd = r.deaths > 0 ? Math.round((r.kills / r.deaths) * 100) / 100 : r.kills;
      return {
        rank: offset + idx + 1,
        id: r.id,
        leid: r.leid,
        username: r.username,
        displayName: r.displayName,
        verified: r.verified,
        avatarColor: r.avatarColor,
        avatarInitials: r.avatarInitials,
        region: r.region,
        level: r.level,
        xp: r.xp,
        totalMatches: r.totalMatches,
        wins: r.wins,
        losses: r.losses,
        kills: r.kills,
        deaths: r.deaths,
        winRate,
        kd,
      };
    });

    res.json({
      category,
      region: regionParam || null,
      page,
      limit,
      total,
      entries,
    });
  } catch (error) {
    console.error('Leaderboard route error:', error);
    res.status(500).json({ error: 'Failed to load leaderboards.' });
  }
});
