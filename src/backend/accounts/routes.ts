import { Router } from 'express';
import { REGIONS } from '../../shared/regions.ts';
import type { RegionId } from '../../shared/types.ts';
import {
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
  type AuthRequest,
} from '../auth/middleware.ts';
import { resolveServerVerifiedDevice } from '../deviceServer/deviceVerification.ts';
import {
  isEmailDeliveryConfigured,
  sendAccountNotificationEmail,
  sendEmailVerificationCodeEmail,
  sendPasswordResetCodeEmail,
  sendRegistrationVerificationEmail,
  verifyGmailSmtpConnection,
  type EmailDeliveryStatus,
} from '../email/mailer.ts';
import { rateLimit, sanitizeString } from '../security/rateLimit.ts';
import {
  confirmEmailVerificationCode,
  confirmPasswordResetWithCode,
  createEmailVerificationChallenge,
  createLeidAccount,
  createPasswordResetChallenge,
  findAccountByEmail,
  findAccountByLeidOrUsername,
  findAccountByUsername,
  getAccountByLeid,
  getRecentMatches,
  getStoredAccountById,
  listActiveSessionsForAccount,
  loginWithLeidCredentials,
  renewSessionToken,
  revokeOtherSessions,
  revokeSessionById,
  revokeSessionToken,
  updateAccountProfile,
} from './service.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return 'registered email';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

const VALID_REGIONS = new Set<string>(REGIONS.map((r) => r.id));

export const accountsRouter = Router();

accountsRouter.post('/register', rateLimit(15, 60_000), async (req, res) => {
  try {
    const username = sanitizeString(req.body?.username, 20).toLowerCase();
    const displayName = sanitizeString(req.body?.displayName, 24) || username;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const confirmPassword =
      typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';
    const email = sanitizeString(req.body?.email, 120).toLowerCase();
    const rawRegion = sanitizeString(req.body?.region, 32);
    const region: RegionId = VALID_REGIONS.has(rawRegion)
      ? (rawRegion as RegionId)
      : 'North America';
    const { deviceType, deviceName } = resolveServerVerifiedDevice(
      req,
      req.body?.deviceType,
      req.body?.deviceName
    );

    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      return res.status(400).json({
        error: 'Username must be 3-20 characters (letters, numbers, underscores).',
      });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({
        error: 'A valid email address is required.',
      });
    }
    if (password.length < 6 || password.length > 100) {
      return res.status(400).json({
        error: 'Password must be between 6 and 100 characters.',
      });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({
        error: 'Password and Confirm Password do not match.',
      });
    }

    const [existingUser, existingEmail] = await Promise.all([
      findAccountByUsername(username),
      findAccountByEmail(email),
    ]);
    if (existingUser) {
      return res.status(409).json({ error: 'Username is already registered.' });
    }
    if (existingEmail) {
      return res.status(409).json({ error: 'Email is already registered.' });
    }

    const result = await createLeidAccount({
      username,
      displayName,
      password,
      region,
      email,
      deviceType,
      deviceName,
    });

    let emailDelivery: EmailDeliveryStatus;
    try {
      const { code, expiresMinutes } = await createEmailVerificationChallenge(
        result.account.id,
        true
      );
      emailDelivery = await sendRegistrationVerificationEmail({
        to: email,
        username: result.account.username,
        leid: result.account.leid,
        code,
        expiresMinutes,
      });
    } catch (mailErr) {
      emailDelivery = {
        attempted: false,
        sent: false,
        status: 'failed',
        provider: 'gmail_smtp',
        error:
          mailErr instanceof Error
            ? 'Unable to send registration verification email.'
            : 'Email delivery failed.',
        timestamp: new Date().toISOString(),
      };
    }

    setSessionCookie(res, result.token);
    res.status(201).json({ ...result, emailDelivery });
  } catch (error) {
    if (error instanceof Error && error.message === 'USERNAME_TAKEN') {
      return res.status(409).json({ error: 'Username is already registered.' });
    }
    if (error instanceof Error && error.message === 'EMAIL_TAKEN') {
      return res.status(409).json({ error: 'Email is already registered.' });
    }
    if (error instanceof Error && error.message === 'EMAIL_REQUIRED') {
      return res.status(400).json({ error: 'A valid email address is required.' });
    }
    console.error('Register route error:', error);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

accountsRouter.post('/login', rateLimit(20, 60_000), async (req, res) => {
  try {
    const identifier = sanitizeString(req.body?.identifier, 120);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const { deviceType, deviceName } = resolveServerVerifiedDevice(
      req,
      req.body?.deviceType,
      req.body?.deviceName
    );
    if (!identifier || !password) {
      return res.status(400).json({ error: 'LEID or Email and password are required.' });
    }
    const isLeid = /^LEID-\d+$/i.test(identifier);
    const isEmail = EMAIL_RE.test(identifier);
    if (!isLeid && !isEmail) {
      return res.status(400).json({
        error: 'Sign in using your LEID (e.g. LEID-000001) or registered Email address.',
      });
    }

    const result = await loginWithLeidCredentials(identifier, password, { deviceType, deviceName });
    if (!result) {
      return res.status(401).json({ error: 'Invalid LEID/Email or password.' });
    }

    let notificationDelivery: EmailDeliveryStatus | undefined;
    if (result.account.email && EMAIL_RE.test(result.account.email) && isEmailDeliveryConfigured()) {
      notificationDelivery = await sendAccountNotificationEmail({
        to: result.account.email,
        username: result.account.username,
        leid: result.account.leid,
        title: 'New Sign-In Detected',
        message: 'Your LEFPS account was signed in on a device.',
        detailLine: `Device: ${deviceName} (${deviceType})`,
      });
    }

    setSessionCookie(res, result.token);
    res.json({ ...result, notificationDelivery });
  } catch (error) {
    console.error('Login route error:', error);
    res.status(500).json({ error: 'Login failed.' });
  }
});

accountsRouter.post('/forgot-password/request', rateLimit(6, 60_000), async (req, res) => {
  try {
    const identifier = sanitizeString(req.body?.identifier, 32);
    if (!identifier) {
      return res.status(400).json({ error: 'Enter your LEID or Username.' });
    }

    if (!isEmailDeliveryConfigured()) {
      return res.status(503).json({
        error:
          'Gmail SMTP is not configured on the server yet. Set SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, and SMTP_FROM in environment secrets.',
      });
    }

    const account = await findAccountByLeidOrUsername(identifier);
    if (!account || !account.email || !EMAIL_RE.test(account.email)) {
      return res.json({
        ok: true,
        maskedEmail: null,
        expiresInMinutes: 10,
        message:
          'If an account matching that LEID or Username has a registered email, a 6-digit verification code has been sent.',
      });
    }

    const { code, expiresMinutes } = await createPasswordResetChallenge(account);
    const emailDelivery = await sendPasswordResetCodeEmail({
      to: account.email,
      username: account.username,
      leid: account.leid,
      code,
      expiresMinutes,
    });

    if (!emailDelivery.sent) {
      return res.status(emailDelivery.status === 'not_configured' ? 503 : 502).json({
        error:
          emailDelivery.error ||
          'Unable to send password reset verification email via Gmail SMTP.',
        emailDelivery,
      });
    }

    res.json({
      ok: true,
      maskedEmail: maskEmail(account.email),
      expiresInMinutes: expiresMinutes,
      message: `A 6-digit verification code has been sent to ${maskEmail(account.email)}.`,
      emailDelivery,
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('RESET_COOLDOWN:')) {
      const waitSec = error.message.split(':')[1] || '45';
      return res.status(429).json({
        error: `Please wait ${waitSec}s before requesting another verification code.`,
      });
    }
    console.error('Forgot password request error:', error);
    res.status(500).json({
      error: 'Unable to send password reset verification email via Gmail SMTP.',
    });
  }
});

accountsRouter.post('/forgot-password/confirm', rateLimit(8, 60_000), async (req, res) => {
  try {
    const identifier = sanitizeString(req.body?.identifier, 32);
    const code = sanitizeString(req.body?.code, 12);
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword =
      typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (!identifier) {
      return res.status(400).json({ error: 'LEID or Username is required.' });
    }
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Enter the 6-digit email verification code.' });
    }
    if (newPassword.length < 6 || newPassword.length > 100) {
      return res.status(400).json({ error: 'New password must be between 6 and 100 characters.' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'New Password and Confirm Password do not match.' });
    }

    const result = await confirmPasswordResetWithCode({ identifier, code, newPassword });
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }

    let notificationDelivery: EmailDeliveryStatus | undefined;
    if (result.account.email && EMAIL_RE.test(result.account.email) && isEmailDeliveryConfigured()) {
      notificationDelivery = await sendAccountNotificationEmail({
        to: result.account.email,
        username: result.account.username,
        leid: result.account.leid,
        title: 'Password Changed',
        message: 'Your LEFPS account password was successfully reset and active device sessions were signed out.',
      });
    }

    res.json({
      ok: true,
      message: 'Password updated successfully. You can now sign in with your LEID or Email.',
      notificationDelivery,
    });
  } catch (error) {
    console.error('Forgot password confirm error:', error);
    res.status(500).json({ error: 'Failed to verify code and reset password.' });
  }
});

accountsRouter.post('/logout', requireAuth, async (req: AuthRequest, res) => {
  if (req.authToken && req.authToken.startsWith('leid_')) {
    await revokeSessionToken(req.authToken);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

accountsRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const history = await getRecentMatches(req.account!.id);
    const sessionsList = await listActiveSessionsForAccount(req.account!.id, req.sessionId);
    res.json({ account: req.account, history, sessions: sessionsList });
  } catch {
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

accountsRouter.patch('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const displayName = sanitizeString(req.body?.displayName, 24);
    const rawRegion = sanitizeString(req.body?.region, 32);
    const avatarColor = sanitizeString(req.body?.avatarColor, 16);
    const favoriteMode = sanitizeString(req.body?.favoriteMode, 40);
    const favoriteWeapon = sanitizeString(req.body?.favoriteWeapon, 40);

    const updated = await updateAccountProfile(req.account!.id, {
      displayName: displayName || undefined,
      region: VALID_REGIONS.has(rawRegion) ? (rawRegion as RegionId) : undefined,
      avatarColor: /^#[0-9A-Fa-f]{6}$/.test(avatarColor) ? avatarColor : undefined,
      favoriteMode: favoriteMode || undefined,
      favoriteWeapon: favoriteWeapon || undefined,
    });
    res.json({ account: updated });
  } catch {
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

accountsRouter.post(
  '/email-verification/request',
  requireAuth,
  rateLimit(6, 60_000),
  async (req: AuthRequest, res) => {
    try {
      const stored = await getStoredAccountById(req.account!.id);
      if (!stored || !stored.email || !EMAIL_RE.test(stored.email)) {
        return res.status(400).json({ error: 'No registered email found on this account.' });
      }
      if (stored.verified) {
        return res.json({
          ok: true,
          alreadyVerified: true,
          message: 'Your email address is already verified.',
        });
      }
      if (!isEmailDeliveryConfigured()) {
        return res.status(503).json({
          error:
            'Gmail SMTP is not configured on the server yet. Set SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, and SMTP_FROM in environment secrets.',
        });
      }

      const { code, expiresMinutes } = await createEmailVerificationChallenge(stored.id, false);
      const emailDelivery = await sendEmailVerificationCodeEmail({
        to: stored.email,
        username: stored.username,
        leid: stored.leid,
        code,
        expiresMinutes,
      });

      if (!emailDelivery.sent) {
        return res.status(emailDelivery.status === 'not_configured' ? 503 : 502).json({
          error: emailDelivery.error || 'Failed to send verification code email via Gmail SMTP.',
          emailDelivery,
        });
      }

      res.json({
        ok: true,
        maskedEmail: maskEmail(stored.email),
        expiresInMinutes: expiresMinutes,
        message: `Verification code sent to ${maskEmail(stored.email)}.`,
        emailDelivery,
      });
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('VERIFY_COOLDOWN:')) {
        const waitSec = error.message.split(':')[1] || '45';
        return res.status(429).json({
          error: `Please wait ${waitSec}s before requesting another verification code.`,
        });
      }
      console.error('Email verification request error:', error);
      res.status(500).json({ error: 'Failed to send verification email.' });
    }
  }
);

accountsRouter.post(
  '/email-verification/confirm',
  requireAuth,
  rateLimit(8, 60_000),
  async (req: AuthRequest, res) => {
    try {
      const code = sanitizeString(req.body?.code, 12);
      if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: 'Enter the 6-digit email verification code.' });
      }
      const outcome = await confirmEmailVerificationCode({
        accountId: req.account!.id,
        code,
      });
      if (!outcome.ok) {
        return res.status(400).json({ error: outcome.error });
      }

      let notificationDelivery: EmailDeliveryStatus | undefined;
      if (outcome.account.email && EMAIL_RE.test(outcome.account.email) && isEmailDeliveryConfigured()) {
        notificationDelivery = await sendAccountNotificationEmail({
          to: outcome.account.email,
          username: outcome.account.username,
          leid: outcome.account.leid,
          title: 'Email Address Verified',
          message: 'Your LEFPS email address has been verified.',
        });
      }

      res.json({
        ok: true,
        account: outcome.account,
        message: 'Email verified successfully.',
        notificationDelivery,
      });
    } catch (error) {
      console.error('Email verification confirm error:', error);
      res.status(500).json({ error: 'Verification failed.' });
    }
  }
);

accountsRouter.post('/verify', requireAuth, rateLimit(8, 60_000), async (req: AuthRequest, res) => {
  try {
    const code = sanitizeString(req.body?.code, 12);
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Enter your 6-digit email verification code.' });
    }
    const outcome = await confirmEmailVerificationCode({
      accountId: req.account!.id,
      code,
    });
    if (!outcome.ok) {
      return res.status(400).json({ error: outcome.error });
    }

    let notificationDelivery: EmailDeliveryStatus | undefined;
    if (outcome.account.email && EMAIL_RE.test(outcome.account.email) && isEmailDeliveryConfigured()) {
      notificationDelivery = await sendAccountNotificationEmail({
        to: outcome.account.email,
        username: outcome.account.username,
        leid: outcome.account.leid,
        title: 'Email Address Verified',
        message: 'Your LEFPS email address has been verified.',
      });
    }

    res.json({ account: outcome.account, notificationDelivery });
  } catch {
    res.status(500).json({ error: 'Verification failed.' });
  }
});

accountsRouter.get('/email/status', requireAuth, async (_req: AuthRequest, res) => {
  const smtp = await verifyGmailSmtpConnection();
  res.json({
    provider: 'gmail_smtp',
    configured: smtp.configured,
    connected: smtp.connected,
    port: smtp.port,
    encryption: smtp.secure ? 'SSL/TLS' : 'STARTTLS',
    senderName: smtp.senderName,
    error: smtp.error,
  });
});

accountsRouter.post(
  '/notifications/test-email',
  requireAuth,
  rateLimit(5, 60_000),
  async (req: AuthRequest, res) => {
    try {
      const stored = await getStoredAccountById(req.account!.id);
      if (!stored || !stored.email || !EMAIL_RE.test(stored.email)) {
        return res.status(400).json({ error: 'No registered email found on this account.' });
      }
      const emailDelivery = await sendAccountNotificationEmail({
        to: stored.email,
        username: stored.username,
        leid: stored.leid,
        title: 'Security Notification Test',
        message: 'This is an account notification confirming Gmail SMTP delivery is active for your LEID.',
      });
      if (!emailDelivery.sent) {
        return res.status(emailDelivery.status === 'not_configured' ? 503 : 502).json({
          error: emailDelivery.error || 'Gmail SMTP failed to send notification email.',
          emailDelivery,
        });
      }
      res.json({
        ok: true,
        maskedEmail: maskEmail(stored.email),
        emailDelivery,
      });
    } catch {
      res.status(500).json({ error: 'Failed to send notification email.' });
    }
  }
);

accountsRouter.get('/sessions', requireAuth, async (req: AuthRequest, res) => {
  const sessionsList = await listActiveSessionsForAccount(req.account!.id, req.sessionId);
  res.json({ sessions: sessionsList });
});

accountsRouter.post('/sessions/renew', requireAuth, async (req: AuthRequest, res) => {
  if (req.authToken?.startsWith('leid_')) {
    await renewSessionToken(req.authToken);
    setSessionCookie(res, req.authToken);
  }
  const sessionsList = await listActiveSessionsForAccount(req.account!.id, req.sessionId);
  res.json({ ok: true, sessions: sessionsList });
});

accountsRouter.delete('/sessions/:id', requireAuth, async (req: AuthRequest, res) => {
  const sessionId = Number(req.params.id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return res.status(400).json({ error: 'Invalid session ID.' });
  }
  const ok = await revokeSessionById(req.account!.id, sessionId);
  if (!ok) return res.status(404).json({ error: 'Session not found.' });
  if (sessionId === req.sessionId) {
    clearSessionCookie(res);
  }
  const sessionsList = await listActiveSessionsForAccount(req.account!.id, req.sessionId);
  res.json({ ok: true, revokedCurrent: sessionId === req.sessionId, sessions: sessionsList });
});

accountsRouter.post('/sessions/revoke-others', requireAuth, async (req: AuthRequest, res) => {
  if (req.sessionId) {
    await revokeOtherSessions(req.account!.id, req.sessionId);
  }
  const sessionsList = await listActiveSessionsForAccount(req.account!.id, req.sessionId);
  res.json({ ok: true, sessions: sessionsList });
});

accountsRouter.get('/profile/:leid', async (req, res) => {
  try {
    const leid = sanitizeString(req.params.leid, 24);
    if (!/^LEID-\d+$/i.test(leid)) {
      return res.status(400).json({ error: 'Invalid LEID format.' });
    }
    const profile = await getAccountByLeid(leid);
    if (!profile) {
      return res.status(404).json({ error: 'Operator not found.' });
    }
    const history = await getRecentMatches(profile.id);
    const { email: _omit, ...publicOnly } = profile;
    res.json({ account: publicOnly, history });
  } catch {
    res.status(500).json({ error: 'Failed to load operator profile.' });
  }
});
