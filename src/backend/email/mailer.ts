import nodemailer from 'nodemailer';

export interface EmailDeliveryStatus {
  attempted: boolean;
  sent: boolean;
  status: 'sent' | 'not_configured' | 'failed';
  provider: 'gmail_smtp';
  messageId?: string;
  accepted?: string[];
  rejected?: string[];
  error?: string;
  timestamp: string;
}

export interface SmtpConnectionCheckResult {
  configured: boolean;
  connected: boolean;
  host: string;
  port: number;
  secure: boolean;
  requireTls: boolean;
  senderName: 'LEGAME';
  error?: string;
}

interface GmailSmtpConfig {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  requireTls: boolean;
  user: string;
  pass: string;
  from: string;
  configError?: string;
}

function extractEmailAddress(raw: string): string {
  const match = raw.match(/<([^>]+)>/);
  return (match ? match[1] : raw).trim();
}

function formatLegameSender(fromRaw: string, userFallback: string): string {
  const email = extractEmailAddress(fromRaw || userFallback);
  return email ? `LEGAME <${email}>` : '';
}

function getGmailSmtpConfig(): GmailSmtpConfig {
  const rawHost = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const host = rawHost || 'smtp.gmail.com';
  const parsedPort = Number(process.env.SMTP_PORT || 587);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 587;
  // Enforce STARTTLS on port 587 (secure must be false for STARTTLS upgrade)
  const secure = port === 465 && process.env.SMTP_SECURE === 'true';
  const requireTls = !secure;
  const user = (process.env.SMTP_USER || '').trim();
  const pass = process.env.SMTP_PASS || '';
  const from = formatLegameSender((process.env.SMTP_FROM || '').trim(), user);

  let configError: string | undefined;
  if (!user || !pass) {
    configError =
      'Gmail SMTP is not configured on the server. Set SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, and SMTP_FROM in environment secrets.';
  } else if (!from) {
    configError = 'SMTP_FROM or SMTP_USER must contain a valid sender email address.';
  }

  return {
    configured: Boolean(host && user && pass && from && !configError),
    host,
    port,
    secure,
    requireTls,
    user,
    pass,
    from,
    configError,
  };
}

function createGmailTransporter(cfg: GmailSmtpConfig) {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    requireTLS: cfg.requireTls,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    tls: {
      minVersion: 'TLSv1.2',
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
}

export function isEmailDeliveryConfigured(): boolean {
  return getGmailSmtpConfig().configured;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function sanitizeSmtpError(err: unknown): string {
  if (!(err instanceof Error)) {
    return 'Gmail SMTP delivery failed.';
  }
  const msg = err.message || 'Gmail SMTP delivery failed.';
  if (/EAUTH|535|Username and Password not accepted|Invalid login/i.test(msg)) {
    return 'Gmail SMTP authentication failed. Verify SMTP_USER and your Gmail App Password in SMTP_PASS.';
  }
  if (/ETIMEDOUT|ECONNREFUSED|EHOSTUNREACH|ENOTFOUND/i.test(msg)) {
    return 'Unable to reach Gmail SMTP server on port 587 (STARTTLS).';
  }
  if (/STARTTLS|TLS|certificate/i.test(msg)) {
    return 'Gmail SMTP STARTTLS handshake failed.';
  }
  return 'Gmail SMTP delivery failed. Please check SMTP configuration.';
}

async function sendGmailMessage(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<EmailDeliveryStatus> {
  const timestamp = new Date().toISOString();
  const cfg = getGmailSmtpConfig();

  if (!cfg.configured) {
    return {
      attempted: false,
      sent: false,
      status: 'not_configured',
      provider: 'gmail_smtp',
      error: cfg.configError,
      timestamp,
    };
  }

  try {
    const transporter = createGmailTransporter(cfg);
    const info = await transporter.sendMail({
      from: cfg.from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });

    const accepted = Array.isArray(info.accepted) ? info.accepted.map(String) : [];
    const rejected = Array.isArray(info.rejected) ? info.rejected.map(String) : [];
    if (rejected.length > 0 && accepted.length === 0) {
      return {
        attempted: true,
        sent: false,
        status: 'failed',
        provider: 'gmail_smtp',
        messageId: info.messageId,
        accepted,
        rejected,
        error: 'Recipient address was rejected by Gmail SMTP.',
        timestamp,
      };
    }

    return {
      attempted: true,
      sent: true,
      status: 'sent',
      provider: 'gmail_smtp',
      messageId: info.messageId,
      accepted,
      rejected,
      timestamp,
    };
  } catch (err) {
    console.error('Gmail SMTP send error:', err);
    return {
      attempted: true,
      sent: false,
      status: 'failed',
      provider: 'gmail_smtp',
      error: sanitizeSmtpError(err),
      timestamp,
    };
  }
}

function buildEmailLayout(params: {
  eyebrow: string;
  heading: string;
  introHtml: string;
  code?: string;
  codeLabel?: string;
  detailsHtml?: string;
  footerText: string;
}): string {
  const codeBlock = params.code
    ? `
      <div style="background:#121722; border:1px solid #F59E0B; border-radius:10px; padding:18px; text-align:center; margin:18px 0;">
        <div style="font-size:11px; text-transform:uppercase; letter-spacing:1.5px; color:#94A3B8; margin-bottom:6px;">${escapeHtml(params.codeLabel || '6-Digit Verification Code')}</div>
        <div style="font-size:32px; font-weight:800; letter-spacing:8px; color:#FBBF24; font-family:monospace;">${escapeHtml(params.code)}</div>
      </div>`
    : '';

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#0B0E14; color:#E2E8F0; padding:28px; border-radius:12px; max-width:540px; margin:0 auto;">
      <div style="border-bottom:1px solid #1E293B; padding-bottom:14px; margin-bottom:18px;">
        <div style="font-size:12px; letter-spacing:2px; color:#F59E0B; font-weight:700;">${escapeHtml(params.eyebrow)}</div>
        <h2 style="margin:6px 0 0; font-size:20px; color:#FFFFFF;">${escapeHtml(params.heading)}</h2>
      </div>
      <div style="font-size:14px; line-height:1.55; color:#CBD5E1;">
        ${params.introHtml}
      </div>
      ${codeBlock}
      ${params.detailsHtml ? `<div style="font-size:13px; color:#94A3B8; margin-top:10px;">${params.detailsHtml}</div>` : ''}
      <p style="margin:18px 0 0; font-size:12px; color:#64748B;">
        ${escapeHtml(params.footerText)}
      </p>
    </div>
  `;
}

export async function verifyGmailSmtpConnection(): Promise<SmtpConnectionCheckResult> {
  const cfg = getGmailSmtpConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      connected: false,
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      requireTls: cfg.requireTls,
      senderName: 'LEGAME',
      error: cfg.configError,
    };
  }

  try {
    const transporter = createGmailTransporter(cfg);
    await transporter.verify();
    return {
      configured: true,
      connected: true,
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      requireTls: cfg.requireTls,
      senderName: 'LEGAME',
    };
  } catch (err) {
    console.error('Gmail SMTP verify error:', err);
    return {
      configured: true,
      connected: false,
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      requireTls: cfg.requireTls,
      senderName: 'LEGAME',
      error: sanitizeSmtpError(err),
    };
  }
}

export async function sendRegistrationVerificationEmail(params: {
  to: string;
  username: string;
  leid: string;
  code: string;
  expiresMinutes: number;
}): Promise<EmailDeliveryStatus> {
  const safeUser = escapeHtml(params.username);
  const safeLeid = escapeHtml(params.leid);
  const subject = `Welcome to LEGAME LEFPS — Verify Your Email (${params.code})`;

  const text = [
    `LEGAME · LEFPS Registration Verification`,
    ``,
    `Welcome, ${params.username}!`,
    `Your unified LEID is: ${params.leid}`,
    `Email Verification Code: ${params.code}`,
    ``,
    `Enter this 6-digit code in your LEFPS Account panel to verify your email address.`,
    `This code expires in ${params.expiresMinutes} minutes.`,
  ].join('\n');

  const html = buildEmailLayout({
    eyebrow: 'LEGAME · LEFPS ACCOUNT',
    heading: 'Welcome & Registration Verification',
    introHtml: `<p style="margin:0 0 10px;">Welcome to LEFPS, <strong>${safeUser}</strong>! Your unified LEID <strong style="color:#F59E0B;">${safeLeid}</strong> has been created.</p><p style="margin:0;">Enter the verification code below in your Account panel to confirm ownership of this email address.</p>`,
    code: params.code,
    codeLabel: 'Registration Verification Code',
    detailsHtml: `This code expires in <strong>${params.expiresMinutes} minutes</strong> and allows up to 5 attempts.`,
    footerText: 'Sent by LEGAME. If you did not create this LEFPS account, please ignore this message.',
  });

  return sendGmailMessage({ to: params.to, subject, text, html });
}

export async function sendEmailVerificationCodeEmail(params: {
  to: string;
  username: string;
  leid: string;
  code: string;
  expiresMinutes: number;
}): Promise<EmailDeliveryStatus> {
  const safeUser = escapeHtml(params.username);
  const safeLeid = escapeHtml(params.leid);
  const subject = `LEGAME Email Verification Code: ${params.code}`;

  const text = [
    `LEGAME · LEFPS Email Verification`,
    ``,
    `Operator: ${params.username} (${params.leid})`,
    `Verification Code: ${params.code}`,
    ``,
    `Enter this 6-digit code in your LEFPS Account panel to verify your email address.`,
    `This code expires in ${params.expiresMinutes} minutes.`,
  ].join('\n');

  const html = buildEmailLayout({
    eyebrow: 'LEGAME · EMAIL VERIFICATION',
    heading: 'Confirm Your Email Address',
    introHtml: `<p style="margin:0;">Use the 6-digit code below to verify the email address linked to operator <strong>${safeUser}</strong> (<span style="color:#F59E0B;">${safeLeid}</span>).</p>`,
    code: params.code,
    codeLabel: 'Email Verification Code',
    detailsHtml: `This code expires in <strong>${params.expiresMinutes} minutes</strong>.`,
    footerText: 'Sent by LEGAME. If you did not request this verification code, you can ignore this email.',
  });

  return sendGmailMessage({ to: params.to, subject, text, html });
}

export async function sendPasswordResetCodeEmail(params: {
  to: string;
  username: string;
  leid: string;
  code: string;
  expiresMinutes: number;
}): Promise<EmailDeliveryStatus> {
  const safeUser = escapeHtml(params.username);
  const safeLeid = escapeHtml(params.leid);
  const subject = `LEGAME Password Reset Code: ${params.code}`;

  const text = [
    `LEGAME · LEFPS Password Reset Verification`,
    ``,
    `Operator: ${params.username} (${params.leid})`,
    `Verification Code: ${params.code}`,
    ``,
    `Enter this 6-digit code in the LEFPS Forgot Password screen to set a new password.`,
    `This code expires in ${params.expiresMinutes} minutes.`,
    ``,
    `If you did not request a password reset, you can safely ignore this email.`,
  ].join('\n');

  const html = buildEmailLayout({
    eyebrow: 'LEGAME · ACCOUNT SECURITY',
    heading: 'Password Reset Verification Code',
    introHtml: `<p style="margin:0;">A password reset was requested for operator <strong>${safeUser}</strong> (<span style="color:#F59E0B;">${safeLeid}</span>).</p>`,
    code: params.code,
    codeLabel: '6-Digit Reset Code',
    detailsHtml: `This code expires in <strong>${params.expiresMinutes} minutes</strong> and allows up to 5 verification attempts.`,
    footerText: 'Sent by LEGAME. If you did not request this reset, no changes have been made to your account.',
  });

  return sendGmailMessage({ to: params.to, subject, text, html });
}

export async function sendAccountNotificationEmail(params: {
  to: string;
  username: string;
  leid: string;
  title: string;
  message: string;
  detailLine?: string;
}): Promise<EmailDeliveryStatus> {
  const safeUser = escapeHtml(params.username);
  const safeLeid = escapeHtml(params.leid);
  const safeMessage = escapeHtml(params.message);
  const safeDetail = params.detailLine ? escapeHtml(params.detailLine) : '';
  const subject = `LEGAME Account Notification — ${params.title}`;

  const text = [
    `LEGAME · LEFPS Account Notification`,
    ``,
    `Operator: ${params.username} (${params.leid})`,
    `Event: ${params.title}`,
    ``,
    params.message,
    params.detailLine ? `\n${params.detailLine}` : '',
    ``,
    `If this activity was not performed by you, reset your password immediately from the LEFPS Account panel.`,
  ]
    .filter(Boolean)
    .join('\n');

  const html = buildEmailLayout({
    eyebrow: 'LEGAME · ACCOUNT NOTIFICATION',
    heading: params.title,
    introHtml: `
      <p style="margin:0 0 10px;">Operator: <strong>${safeUser}</strong> (<span style="color:#F59E0B;">${safeLeid}</span>)</p>
      <p style="margin:0;">${safeMessage}</p>
    `,
    detailsHtml: safeDetail || undefined,
    footerText:
      'Sent by LEGAME. If this activity was not performed by you, reset your password immediately.',
  });

  return sendGmailMessage({ to: params.to, subject, text, html });
}
