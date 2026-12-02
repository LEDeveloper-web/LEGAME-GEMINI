import { Router } from 'express';
import {
  clearSessionCookie,
  optionalAuth,
  requireAuth,
  setSessionCookie,
  type AuthRequest,
} from '../auth/middleware.ts';
import { sanitizeString } from '../security/rateLimit.ts';
import {
  listActiveSessionsForAccount,
  renewSessionToken,
  revokeOtherSessions,
  revokeSessionById,
  updateSessionDeviceInfo,
} from '../accounts/service.ts';
import {
  classifyRequestHeaders,
  parseDeviceRoutePath,
  resolveServerVerifiedDevice,
} from './deviceVerification.ts';

export const sessionsRouter = Router();

sessionsRouter.get('/', requireAuth, async (req: AuthRequest, res) => {
  const sessions = await listActiveSessionsForAccount(req.account!.id, req.sessionId);
  res.json({ leid: req.account!.leid, sessions });
});

sessionsRouter.post('/renew', requireAuth, async (req: AuthRequest, res) => {
  if (req.authToken?.startsWith('leid_')) {
    await renewSessionToken(req.authToken);
    setSessionCookie(res, req.authToken);
  }
  const sessions = await listActiveSessionsForAccount(req.account!.id, req.sessionId);
  res.json({ ok: true, sessions });
});

sessionsRouter.post('/heartbeat', requireAuth, async (req: AuthRequest, res) => {
  if (req.sessionId) {
    const verified = resolveServerVerifiedDevice(req, req.body?.deviceType, req.body?.deviceName);
    await updateSessionDeviceInfo(req.sessionId, req.account!.id, {
      deviceType: verified.deviceType,
      deviceName: verified.deviceName,
    });
  }
  res.json({ ok: true, timestamp: Date.now() });
});

sessionsRouter.post('/revoke-others', requireAuth, async (req: AuthRequest, res) => {
  if (req.sessionId) {
    await revokeOtherSessions(req.account!.id, req.sessionId);
  }
  const sessions = await listActiveSessionsForAccount(req.account!.id, req.sessionId);
  res.json({ ok: true, sessions });
});

sessionsRouter.delete('/:id', requireAuth, async (req: AuthRequest, res) => {
  const sessionId = Number(req.params.id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return res.status(400).json({ error: 'Invalid session ID.' });
  }
  const ok = await revokeSessionById(req.account!.id, sessionId);
  if (!ok) return res.status(404).json({ error: 'Session not found.' });
  if (sessionId === req.sessionId) {
    clearSessionCookie(res);
  }
  const sessions = await listActiveSessionsForAccount(req.account!.id, req.sessionId);
  res.json({ ok: true, revokedCurrent: sessionId === req.sessionId, sessions });
});

export const devicesRouter = Router();

devicesRouter.get('/verify', optionalAuth, (req: AuthRequest, res) => {
  const requestedPath = sanitizeString(req.query.route, 64) || '/';
  const requestedCategory = parseDeviceRoutePath(requestedPath);
  const serverCheck = classifyRequestHeaders(req);
  const routeMatches =
    !serverCheck.category ||
    !requestedCategory ||
    serverCheck.category === requestedCategory ||
    (serverCheck.confidence === 'ambiguous_apple' &&
      (requestedCategory === 'LAPTOP' || requestedCategory === 'TABLET'));

  res.json({
    authenticated: Boolean(req.account),
    leid: req.account?.leid || null,
    sessionId: req.sessionId || null,
    serverDetectedCategory: serverCheck.category,
    serverConfidence: serverCheck.confidence,
    expectedRoute: serverCheck.expectedRoute,
    requestedRoute: requestedPath,
    routeMatches,
    os: serverCheck.os,
    browserInfo: serverCheck.browserInfo,
  });
});

devicesRouter.get('/active', requireAuth, async (req: AuthRequest, res) => {
  const sessions = await listActiveSessionsForAccount(req.account!.id, req.sessionId);
  res.json({ leid: req.account!.leid, devices: sessions });
});

devicesRouter.post('/sync', requireAuth, async (req: AuthRequest, res) => {
  const verified = resolveServerVerifiedDevice(req, req.body?.deviceType, req.body?.deviceName);
  if (req.sessionId) {
    await updateSessionDeviceInfo(req.sessionId, req.account!.id, {
      deviceType: verified.deviceType,
      deviceName: verified.deviceName,
    });
  }
  const sessions = await listActiveSessionsForAccount(req.account!.id, req.sessionId);
  res.json({
    ok: true,
    syncedDevice: {
      deviceType: verified.deviceType,
      deviceName: verified.deviceName,
      serverConfidence: verified.serverConfidence,
      browserInfo: verified.browserInfo,
    },
    devices: sessions,
  });
});

devicesRouter.post('/fcm-token', requireAuth, async (req: AuthRequest, res) => {
  const fcmToken = sanitizeString(req.body?.fcmToken, 256);
  if (!fcmToken) {
    return res.status(400).json({ error: 'fcmToken is required.' });
  }
  if (req.sessionId) {
    await updateSessionDeviceInfo(req.sessionId, req.account!.id, { fcmToken });
  }
  res.json({ ok: true });
});
