import type { NextFunction, Request, Response } from 'express';
import type { AccountProfile } from '../../shared/types.ts';
import { verifySessionToken } from '../accounts/service.ts';

export const SESSION_COOKIE_NAME = 'lefps_session';

export interface AuthRequest extends Request {
  account?: AccountProfile;
  authToken?: string;
  sessionId?: number;
}

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eqIdx + 1).trim());
    }
  }
  return null;
}

export function setSessionCookie(res: Response, token: string) {
  const maxAgeSec = 60 * 60 * 24 * 14;
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearSessionCookie(res: Response) {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function isSameOriginMutationAllowed(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'LEFPS-Client') return true;
  const origin = req.headers.origin;
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (!origin || !expectedHost) return false;
  try {
    return new URL(origin).host === expectedHost;
  } catch {
    return false;
  }
}

export async function resolveAuthFromToken(
  token: string
): Promise<{ account: AccountProfile; sessionId?: number } | null> {
  if (!token || !token.startsWith('leid_')) return null;
  return await verifySessionToken(token);
}

// Backwards-compatible wrapper used by WebSocket auth
export async function resolveAuthFromBearer(token: string): Promise<AccountProfile | null> {
  try {
    const resolved = await resolveAuthFromToken(token);
    return resolved ? resolved.account : null;
  } catch {
    return null;
  }
}

function extractRequestToken(req: Request): { token: string | null; viaCookie: boolean } {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return { token: header.slice('Bearer '.length).trim(), viaCookie: false };
  }
  const cookieToken = parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const { token, viaCookie } = extractRequestToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    if (!isSameOriginMutationAllowed(req)) {
      return res.status(403).json({ error: 'Cross-origin cookie mutation blocked' });
    }
  }
  try {
    const resolved = await resolveAuthFromToken(token);
    if (!resolved) {
      return res.status(401).json({ error: 'Invalid or expired session token' });
    }
    req.account = resolved.account;
    req.authToken = token;
    req.sessionId = resolved.sessionId;
    next();
  } catch {
    return res.status(500).json({ error: 'Authentication check failed' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const { token } = extractRequestToken(req);
  if (token) {
    try {
      const resolved = await resolveAuthFromToken(token);
      if (resolved) {
        req.account = resolved.account;
        req.authToken = token;
        req.sessionId = resolved.sessionId;
      }
    } catch {
      // Proceed as unauthenticated when optional auth backend lookup fails
    }
  }
  next();
};
