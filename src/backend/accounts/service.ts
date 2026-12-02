import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountProfile,
  DeviceCategory,
  DeviceSessionInfo,
  RegionId,
} from '../../shared/types.ts';
import {
  generateCodeSalt,
  generateSessionToken,
  generateVerificationCode,
  hashEmailLookupKey,
  hashPassword,
  hashSessionToken,
  hashVerificationCode,
  verifyPassword,
  verifyVerificationCode,
} from '../auth/password.ts';

const AVATAR_COLORS = ['#F59E0B', '#38BDF8', '#10B981', '#EF4444', '#A78BFA', '#EC4899'];

export interface StoredAccountDoc {
  id: number;
  uid: string;
  leid: string;
  username: string;
  displayName: string;
  email: string;
  passwordHash: string | null;
  verified: boolean;
  avatarColor: string;
  avatarInitials: string;
  region: RegionId;
  level: number;
  xp: number;
  totalMatches: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  favoriteMode: string;
  favoriteWeapon: string;
  createdAt: Date | string;
}

export interface StoredSessionDoc {
  id: number;
  tokenHash: string;
  accountId: number;
  deviceType: string;
  deviceName: string;
  fcmToken: string;
  lastSeenAt: Date | string;
  expiresAt: Date | string;
  createdAt: Date | string;
}

export interface StoredFriendshipDoc {
  id: number;
  requesterId: number;
  addresseeId: number;
  pairKey: string;
  participants: number[];
  status: 'pending' | 'accepted' | 'blocked';
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface StoredServerInviteDoc {
  id: number;
  serverId: string;
  serverName: string;
  mapId: string;
  mode: string;
  requiresPasscode: boolean;
  allowInviteBypass: boolean;
  fromAccountId: number;
  toAccountId: number;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: Date | string;
}

export interface StoredMatchHistoryDoc {
  id: number;
  accountId: number;
  mode: string;
  mapId: string;
  kills: number;
  deaths: number;
  won: boolean;
  xpEarned: number;
  createdAt: Date | string;
}

export interface StoredPasswordResetDoc {
  accountId: number;
  salt: string;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  used: boolean;
  lastSentAt: Date | string;
  expiresAt: Date | string;
  createdAt: Date | string;
}

interface PersistedStoreState {
  counters: {
    nextAccountId: number;
    nextSessionId: number;
    nextFriendshipId: number;
    nextInviteId: number;
    nextMatchId: number;
  };
  accounts: Record<string, StoredAccountDoc>;
  usernames: Record<string, number>;
  emails: Record<string, number>;
  sessions: Record<string, StoredSessionDoc>;
  friendships: Record<string, StoredFriendshipDoc>;
  serverInvites: Record<string, StoredServerInviteDoc>;
  matchHistory: Record<string, StoredMatchHistoryDoc>;
  passwordResets: Record<string, StoredPasswordResetDoc>;
  emailVerifications: Record<string, StoredPasswordResetDoc>;
}

const DATA_DIR = path.resolve(process.cwd(), '.lefps-data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

function createEmptyStore(): PersistedStoreState {
  return {
    counters: {
      nextAccountId: 0,
      nextSessionId: 0,
      nextFriendshipId: 0,
      nextInviteId: 0,
      nextMatchId: 0,
    },
    accounts: {},
    usernames: {},
    emails: {},
    sessions: {},
    friendships: {},
    serverInvites: {},
    matchHistory: {},
    passwordResets: {},
    emailVerifications: {},
  };
}

let cachedStore: PersistedStoreState | null = null;
let writeQueue: Promise<unknown> = Promise.resolve();

function loadStore(): PersistedStoreState {
  if (cachedStore) return cachedStore;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedStoreState>;
      cachedStore = {
        ...createEmptyStore(),
        ...parsed,
        counters: {
          ...createEmptyStore().counters,
          ...(parsed.counters || {}),
        },
      };
      return cachedStore;
    }
  } catch (err) {
    console.warn('Unable to read local LEFPS store, initializing fresh state:', err);
  }
  cachedStore = createEmptyStore();
  return cachedStore;
}

function saveStoreAtomic(store: PersistedStoreState): void {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  const tmpPath = `${STORE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

function withStoreLock<T>(fn: (store: PersistedStoreState) => T, persist = true): Promise<T> {
  const run = async (): Promise<T> => {
    const store = loadStore();
    const result = fn(store);
    if (persist) {
      saveStoreAtomic(store);
    }
    return result;
  };
  const next = writeQueue.then(run, run);
  writeQueue = next.catch(() => {});
  return next;
}

function toDate(val: Date | string | undefined | null): Date {
  if (!val) return new Date();
  if (val instanceof Date) return val;
  if (typeof val === 'string') {
    const parsed = new Date(val);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }
  return new Date();
}

function toInitials(name: string): string {
  const cleaned = name.trim().replace(/[^a-zA-Z0-9 ]/g, '');
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase() || 'OP';
}

export function calcLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 250)) + 1);
}

export function toPublicProfile(row: StoredAccountDoc): AccountProfile {
  return {
    id: row.id,
    leid: row.leid,
    username: row.username,
    displayName: row.displayName,
    email: row.email || undefined,
    verified: row.verified,
    avatarColor: row.avatarColor,
    avatarInitials: row.avatarInitials,
    region: (row.region as RegionId) || 'North America',
    level: row.level,
    xp: row.xp,
    totalMatches: row.totalMatches,
    wins: row.wins,
    losses: row.losses,
    kills: row.kills,
    deaths: row.deaths,
    favoriteMode: row.favoriteMode,
    favoriteWeapon: row.favoriteWeapon,
    createdAt: toDate(row.createdAt).toISOString(),
  };
}

function allocateCounterSync(
  store: PersistedStoreState,
  field: keyof PersistedStoreState['counters']
): number {
  const next = Number(store.counters[field] || 0) + 1;
  store.counters[field] = next;
  return next;
}

export async function findAccountByUsername(username: string): Promise<StoredAccountDoc | null> {
  const normalized = username.trim().toLowerCase();
  if (!normalized) return null;
  const store = loadStore();
  const id = store.usernames[normalized];
  if (id && store.accounts[String(id)]) {
    return store.accounts[String(id)];
  }
  for (const acc of Object.values(store.accounts)) {
    if (acc.username === normalized) return acc;
  }
  return null;
}

export async function findAccountByEmail(email: string): Promise<StoredAccountDoc | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const store = loadStore();
  const emailHash = hashEmailLookupKey(normalized);
  const id = store.emails[emailHash];
  if (id && store.accounts[String(id)]) {
    return store.accounts[String(id)];
  }
  for (const acc of Object.values(store.accounts)) {
    if (acc.email.toLowerCase() === normalized) return acc;
  }
  return null;
}

export async function findAccountByLeidOrUsername(
  identifier: string
): Promise<StoredAccountDoc | null> {
  const trimmed = identifier.trim();
  if (!trimmed) return null;
  const isLeid = /^LEID-\d+$/i.test(trimmed);
  const store = loadStore();
  if (isLeid) {
    const target = trimmed.toUpperCase();
    for (const acc of Object.values(store.accounts)) {
      if (acc.leid === target) return acc;
    }
    return null;
  }
  return await findAccountByUsername(trimmed);
}

export async function createLeidAccount(params: {
  username: string;
  displayName: string;
  password: string;
  region: RegionId;
  email: string;
  deviceType?: DeviceCategory;
  deviceName?: string;
}): Promise<{ account: AccountProfile; token: string; sessionId: number }> {
  const normalizedUsername = params.username.trim().toLowerCase();
  const normalizedEmail = params.email.trim().toLowerCase();
  if (!normalizedEmail) {
    throw new Error('EMAIL_REQUIRED');
  }
  const emailHash = hashEmailLookupKey(normalizedEmail);
  const displayName = params.displayName.trim() || params.username.trim();
  const passwordHash = hashPassword(params.password);
  const avatarColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
  const avatarInitials = toInitials(displayName);
  const uid = `leid_local:${normalizedUsername}`;

  const created = await withStoreLock((store) => {
    if (store.usernames[normalizedUsername]) {
      throw new Error('USERNAME_TAKEN');
    }
    if (store.emails[emailHash]) {
      throw new Error('EMAIL_TAKEN');
    }
    for (const acc of Object.values(store.accounts)) {
      if (acc.username === normalizedUsername) throw new Error('USERNAME_TAKEN');
      if (acc.email.toLowerCase() === normalizedEmail) throw new Error('EMAIL_TAKEN');
    }

    const nextId = allocateCounterSync(store, 'nextAccountId');
    const finalLeid = `LEID-${String(nextId).padStart(6, '0')}`;
    const nowIso = new Date().toISOString();

    const docData: StoredAccountDoc = {
      id: nextId,
      uid,
      leid: finalLeid,
      username: normalizedUsername,
      displayName,
      email: normalizedEmail,
      passwordHash,
      verified: false,
      avatarColor,
      avatarInitials,
      region: params.region,
      level: 1,
      xp: 0,
      totalMatches: 0,
      wins: 0,
      losses: 0,
      kills: 0,
      deaths: 0,
      favoriteMode: 'Team Deathmatch',
      favoriteWeapon: 'VX-47 Tactical',
      createdAt: nowIso,
    };

    store.usernames[normalizedUsername] = nextId;
    store.emails[emailHash] = nextId;
    store.accounts[String(nextId)] = docData;
    return docData;
  });

  const issued = await issueSessionForAccount(
    created.id,
    params.deviceType || 'LAPTOP',
    params.deviceName || 'Web Browser'
  );
  return { account: toPublicProfile(created), token: issued.token, sessionId: issued.sessionId };
}

export async function loginWithLeidCredentials(
  identifier: string,
  password: string,
  device?: { deviceType?: DeviceCategory; deviceName?: string }
): Promise<{ account: AccountProfile; token: string; sessionId: number } | null> {
  const trimmed = identifier.trim();
  const isLeid = /^LEID-\d+$/i.test(trimmed);
  const isEmail = !isLeid && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
  if (!isLeid && !isEmail) return null;

  const store = loadStore();
  let row: StoredAccountDoc | null = null;
  if (isLeid) {
    const target = trimmed.toUpperCase();
    row = Object.values(store.accounts).find((a) => a.leid === target) || null;
  } else {
    row = await findAccountByEmail(trimmed);
  }

  if (!row || !row.passwordHash) return null;
  if (!verifyPassword(password, row.passwordHash)) return null;

  const issued = await issueSessionForAccount(
    row.id,
    device?.deviceType || 'LAPTOP',
    device?.deviceName || 'Web Browser'
  );
  return { account: toPublicProfile(row), token: issued.token, sessionId: issued.sessionId };
}

export async function issueSessionForAccount(
  accountId: number,
  deviceType: DeviceCategory = 'LAPTOP',
  deviceName = 'Web Browser'
): Promise<{ token: string; sessionId: number }> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 14);

  const sessionId = await withStoreLock((store) => {
    const id = allocateCounterSync(store, 'nextSessionId');
    const docData: StoredSessionDoc = {
      id,
      tokenHash,
      accountId,
      deviceType,
      deviceName: deviceName.slice(0, 64) || 'Web Browser',
      fcmToken: '',
      lastSeenAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      createdAt: now.toISOString(),
    };
    store.sessions[String(id)] = docData;
    return id;
  });

  return { token, sessionId };
}

export async function verifySessionToken(
  token: string
): Promise<{ account: AccountProfile; sessionId: number } | null> {
  const tokenHash = hashSessionToken(token);
  const nowMs = Date.now();
  const store = loadStore();
  const sessionDoc = Object.values(store.sessions).find((s) => s.tokenHash === tokenHash);
  if (!sessionDoc) return null;
  if (toDate(sessionDoc.expiresAt).getTime() <= nowMs) return null;

  const acc = store.accounts[String(sessionDoc.accountId)];
  if (!acc) return null;

  if (nowMs - toDate(sessionDoc.lastSeenAt).getTime() > 30_000) {
    await withStoreLock((s) => {
      const target = s.sessions[String(sessionDoc.id)];
      if (target) target.lastSeenAt = new Date(nowMs).toISOString();
    });
  }

  return { account: toPublicProfile(acc), sessionId: sessionDoc.id };
}

export async function renewSessionToken(token: string): Promise<boolean> {
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 14);
  return await withStoreLock((store) => {
    const sessionDoc = Object.values(store.sessions).find((s) => s.tokenHash === tokenHash);
    if (!sessionDoc) return false;
    if (toDate(sessionDoc.expiresAt).getTime() <= now.getTime()) return false;
    sessionDoc.expiresAt = expiresAt.toISOString();
    sessionDoc.lastSeenAt = now.toISOString();
    return true;
  });
}

export async function listActiveSessionsForAccount(
  accountId: number,
  currentSessionId?: number
): Promise<DeviceSessionInfo[]> {
  const nowMs = Date.now();
  const store = loadStore();
  const active = Object.values(store.sessions)
    .filter((s) => s.accountId === accountId && toDate(s.expiresAt).getTime() > nowMs)
    .sort((a, b) => toDate(b.lastSeenAt).getTime() - toDate(a.lastSeenAt).getTime());

  return active.map((s) => {
    const lastSeen = toDate(s.lastSeenAt);
    return {
      id: s.id,
      deviceType: (['MOBILE', 'TABLET', 'LAPTOP', 'OTHER'].includes(s.deviceType)
        ? s.deviceType
        : 'LAPTOP') as DeviceCategory,
      deviceName: s.deviceName,
      online: nowMs - lastSeen.getTime() < 120_000 || s.id === currentSessionId,
      isCurrent: s.id === currentSessionId,
      lastSeenAt: lastSeen.toISOString(),
      createdAt: toDate(s.createdAt).toISOString(),
      expiresAt: toDate(s.expiresAt).toISOString(),
    };
  });
}

export async function updateSessionDeviceInfo(
  sessionId: number,
  accountId: number,
  patch: { deviceType?: DeviceCategory; deviceName?: string; fcmToken?: string }
): Promise<void> {
  await withStoreLock((store) => {
    const target = store.sessions[String(sessionId)];
    if (!target || target.accountId !== accountId) return;
    target.lastSeenAt = new Date().toISOString();
    if (patch.deviceType) target.deviceType = patch.deviceType;
    if (patch.deviceName) target.deviceName = patch.deviceName.slice(0, 64);
    if (typeof patch.fcmToken === 'string') target.fcmToken = patch.fcmToken.slice(0, 256);
  });
}

export async function revokeSessionById(accountId: number, sessionId: number): Promise<boolean> {
  return await withStoreLock((store) => {
    const target = store.sessions[String(sessionId)];
    if (!target || target.accountId !== accountId) return false;
    delete store.sessions[String(sessionId)];
    return true;
  });
}

export async function revokeOtherSessions(accountId: number, keepSessionId: number): Promise<void> {
  await withStoreLock((store) => {
    for (const [key, s] of Object.entries(store.sessions)) {
      if (s.accountId === accountId && s.id !== keepSessionId) {
        delete store.sessions[key];
      }
    }
  });
}

export async function revokeSessionToken(token: string): Promise<void> {
  const tokenHash = hashSessionToken(token);
  await withStoreLock((store) => {
    for (const [key, s] of Object.entries(store.sessions)) {
      if (s.tokenHash === tokenHash) {
        delete store.sessions[key];
      }
    }
  });
}

export async function revokeAllSessionsForAccount(accountId: number): Promise<void> {
  await withStoreLock((store) => {
    for (const [key, s] of Object.entries(store.sessions)) {
      if (s.accountId === accountId) {
        delete store.sessions[key];
      }
    }
  });
}

export async function createPasswordResetChallenge(
  account: StoredAccountDoc
): Promise<{ code: string; expiresMinutes: number }> {
  const nowMs = Date.now();
  const expiresMinutes = 10;
  const code = generateVerificationCode();
  const salt = generateCodeSalt();
  const codeHash = hashVerificationCode(salt, code);

  await withStoreLock((store) => {
    const prev = store.passwordResets[String(account.id)];
    if (prev) {
      const elapsedMs = nowMs - toDate(prev.lastSentAt).getTime();
      if (!prev.used && elapsedMs < 45_000) {
        const waitSec = Math.max(1, Math.ceil((45_000 - elapsedMs) / 1000));
        throw new Error(`RESET_COOLDOWN:${waitSec}`);
      }
    }

    const nowIso = new Date(nowMs).toISOString();
    const expiresIso = new Date(nowMs + expiresMinutes * 60_000).toISOString();
    store.passwordResets[String(account.id)] = {
      accountId: account.id,
      salt,
      codeHash,
      attempts: 0,
      maxAttempts: 5,
      used: false,
      lastSentAt: nowIso,
      expiresAt: expiresIso,
      createdAt: nowIso,
    };
  });

  return { code, expiresMinutes };
}

export async function confirmPasswordResetWithCode(params: {
  identifier: string;
  code: string;
  newPassword: string;
}): Promise<{ ok: true; account: StoredAccountDoc } | { ok: false; error: string }> {
  const account = await findAccountByLeidOrUsername(params.identifier);
  if (!account) {
    return { ok: false, error: 'Invalid or expired verification code.' };
  }

  const newPasswordHash = hashPassword(params.newPassword);
  const outcome = await withStoreLock<
    { ok: true; account: StoredAccountDoc } | { ok: false; error: string }
  >((store) => {
    const data = store.passwordResets[String(account.id)];
    const acc = store.accounts[String(account.id)];
    if (!data || !acc) {
      return { ok: false, error: 'No active reset request found. Please request a new code.' };
    }
    if (data.used || data.attempts >= data.maxAttempts) {
      return {
        ok: false,
        error: 'Verification code is no longer valid. Please request a new code.',
      };
    }
    if (toDate(data.expiresAt).getTime() <= Date.now()) {
      data.used = true;
      return { ok: false, error: 'Verification code expired. Please request a new code.' };
    }

    const valid = verifyVerificationCode(data.salt, params.code, data.codeHash);
    if (!valid) {
      data.attempts += 1;
      const exhausted = data.attempts >= data.maxAttempts;
      if (exhausted) data.used = true;
      return {
        ok: false,
        error: exhausted
          ? 'Too many incorrect codes. Please request a new verification code.'
          : 'Invalid verification code.',
      };
    }

    data.used = true;
    acc.passwordHash = newPasswordHash;
    acc.verified = true;
    return { ok: true, account: acc };
  });

  if (outcome.ok) {
    await revokeAllSessionsForAccount(account.id);
  }
  return outcome;
}

export async function getStoredAccountById(id: number): Promise<StoredAccountDoc | null> {
  const store = loadStore();
  return store.accounts[String(id)] || null;
}

export async function createEmailVerificationChallenge(
  accountId: number,
  bypassCooldown = false
): Promise<{ code: string; expiresMinutes: number }> {
  const nowMs = Date.now();
  const expiresMinutes = 15;
  const code = generateVerificationCode();
  const salt = generateCodeSalt();
  const codeHash = hashVerificationCode(salt, code);

  await withStoreLock((store) => {
    if (!bypassCooldown) {
      const prev = store.emailVerifications[String(accountId)];
      if (prev) {
        const elapsedMs = nowMs - toDate(prev.lastSentAt).getTime();
        if (!prev.used && elapsedMs < 45_000) {
          const waitSec = Math.max(1, Math.ceil((45_000 - elapsedMs) / 1000));
          throw new Error(`VERIFY_COOLDOWN:${waitSec}`);
        }
      }
    }

    const nowIso = new Date(nowMs).toISOString();
    const expiresIso = new Date(nowMs + expiresMinutes * 60_000).toISOString();
    store.emailVerifications[String(accountId)] = {
      accountId,
      salt,
      codeHash,
      attempts: 0,
      maxAttempts: 5,
      used: false,
      lastSentAt: nowIso,
      expiresAt: expiresIso,
      createdAt: nowIso,
    };
  });

  return { code, expiresMinutes };
}

export async function confirmEmailVerificationCode(params: {
  accountId: number;
  code: string;
}): Promise<{ ok: true; account: AccountProfile } | { ok: false; error: string }> {
  return await withStoreLock((store) => {
    const accData = store.accounts[String(params.accountId)];
    if (!accData) {
      return { ok: false, error: 'Account not found.' };
    }
    if (accData.verified) {
      return { ok: true, account: toPublicProfile(accData) };
    }
    const data = store.emailVerifications[String(params.accountId)];
    if (!data) {
      return {
        ok: false,
        error: 'No active verification code found. Request a new verification email.',
      };
    }
    if (data.used || data.attempts >= data.maxAttempts) {
      return {
        ok: false,
        error: 'Verification code is no longer valid. Request a new verification email.',
      };
    }
    if (toDate(data.expiresAt).getTime() <= Date.now()) {
      data.used = true;
      return {
        ok: false,
        error: 'Verification code expired. Request a new verification email.',
      };
    }

    const valid = verifyVerificationCode(data.salt, params.code, data.codeHash);
    if (!valid) {
      data.attempts += 1;
      const exhausted = data.attempts >= data.maxAttempts;
      if (exhausted) data.used = true;
      return {
        ok: false,
        error: exhausted
          ? 'Too many incorrect codes. Request a new verification email.'
          : 'Invalid verification code.',
      };
    }

    data.used = true;
    accData.verified = true;
    return { ok: true, account: toPublicProfile(accData) };
  });
}

export async function getAccountById(id: number): Promise<AccountProfile | null> {
  const acc = await getStoredAccountById(id);
  return acc ? toPublicProfile(acc) : null;
}

export async function getAccountByLeid(leid: string): Promise<AccountProfile | null> {
  const target = leid.trim().toUpperCase();
  const store = loadStore();
  const acc = Object.values(store.accounts).find((a) => a.leid === target);
  return acc ? toPublicProfile(acc) : null;
}

export async function getAccountsByIds(ids: number[]): Promise<Map<number, StoredAccountDoc>> {
  const result = new Map<number, StoredAccountDoc>();
  const store = loadStore();
  for (const id of ids) {
    if (Number.isInteger(id) && id > 0 && store.accounts[String(id)]) {
      result.set(id, store.accounts[String(id)]);
    }
  }
  return result;
}

export async function searchAccountsByName(
  query: string,
  excludeAccountId: number,
  limit = 20
): Promise<StoredAccountDoc[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const store = loadStore();
  const out: StoredAccountDoc[] = [];
  for (const acc of Object.values(store.accounts)) {
    if (acc.id === excludeAccountId) continue;
    if (acc.displayName.toLowerCase().includes(q) || acc.username.toLowerCase().includes(q)) {
      out.push(acc);
      if (out.length >= limit) break;
    }
  }
  return out;
}

export async function updateAccountProfile(
  accountId: number,
  patch: {
    displayName?: string;
    region?: RegionId;
    avatarColor?: string;
    favoriteMode?: string;
    favoriteWeapon?: string;
    verified?: boolean;
  }
): Promise<AccountProfile> {
  return await withStoreLock((store) => {
    const acc = store.accounts[String(accountId)];
    if (!acc) throw new Error('Account not found');
    if (patch.displayName) {
      acc.displayName = patch.displayName.trim().slice(0, 24);
      acc.avatarInitials = toInitials(acc.displayName);
    }
    if (patch.region) acc.region = patch.region;
    if (patch.avatarColor) acc.avatarColor = patch.avatarColor;
    if (patch.favoriteMode) acc.favoriteMode = patch.favoriteMode;
    if (patch.favoriteWeapon) acc.favoriteWeapon = patch.favoriteWeapon;
    if (typeof patch.verified === 'boolean') acc.verified = patch.verified;
    return toPublicProfile(acc);
  });
}

export async function recordAuthoritativeMatchResult(params: {
  accountId: number;
  mode: string;
  mapId: string;
  kills: number;
  deaths: number;
  won: boolean;
  xpEarned: number;
}): Promise<void> {
  const safeKills = Math.max(0, Math.min(250, Math.floor(params.kills)));
  const safeDeaths = Math.max(0, Math.min(250, Math.floor(params.deaths)));
  const safeXp = Math.max(0, Math.min(5000, Math.floor(params.xpEarned)));

  await withStoreLock((store) => {
    const current = store.accounts[String(params.accountId)];
    if (!current) return;
    const matchId = allocateCounterSync(store, 'nextMatchId');

    current.xp += safeXp;
    current.level = calcLevelFromXp(current.xp);
    current.totalMatches += 1;
    current.wins += params.won ? 1 : 0;
    current.losses += !params.won ? 1 : 0;
    current.kills += safeKills;
    current.deaths += safeDeaths;

    store.matchHistory[String(matchId)] = {
      id: matchId,
      accountId: params.accountId,
      mode: params.mode,
      mapId: params.mapId,
      kills: safeKills,
      deaths: safeDeaths,
      won: params.won,
      xpEarned: safeXp,
      createdAt: new Date().toISOString(),
    };
  });
}

export async function getRecentMatches(accountId: number) {
  const store = loadStore();
  return Object.values(store.matchHistory)
    .filter((m) => m.accountId === accountId)
    .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime())
    .slice(0, 15)
    .map((m) => ({
      id: m.id,
      accountId: m.accountId,
      mode: m.mode,
      mapId: m.mapId,
      kills: m.kills,
      deaths: m.deaths,
      won: m.won,
      xpEarned: m.xpEarned,
      createdAt: toDate(m.createdAt).toISOString(),
    }));
}

function makePairKey(idA: number, idB: number): string {
  return idA < idB ? `${idA}_${idB}` : `${idB}_${idA}`;
}

export async function listFriendshipsForAccount(
  accountId: number
): Promise<StoredFriendshipDoc[]> {
  const store = loadStore();
  return Object.values(store.friendships).filter((f) => f.participants.includes(accountId));
}

export async function findFriendshipPair(
  idA: number,
  idB: number
): Promise<StoredFriendshipDoc | null> {
  const pairKey = makePairKey(idA, idB);
  const store = loadStore();
  return Object.values(store.friendships).find((f) => f.pairKey === pairKey) || null;
}

export async function createFriendship(params: {
  requesterId: number;
  addresseeId: number;
  status: 'pending' | 'accepted' | 'blocked';
}): Promise<StoredFriendshipDoc> {
  return await withStoreLock((store) => {
    const id = allocateCounterSync(store, 'nextFriendshipId');
    const nowIso = new Date().toISOString();
    const docData: StoredFriendshipDoc = {
      id,
      requesterId: params.requesterId,
      addresseeId: params.addresseeId,
      pairKey: makePairKey(params.requesterId, params.addresseeId),
      participants: [params.requesterId, params.addresseeId],
      status: params.status,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.friendships[String(id)] = docData;
    return docData;
  });
}

export async function getFriendshipById(friendshipId: number): Promise<StoredFriendshipDoc | null> {
  const store = loadStore();
  return store.friendships[String(friendshipId)] || null;
}

export async function updateFriendship(
  friendshipId: number,
  patch: Partial<Pick<StoredFriendshipDoc, 'requesterId' | 'addresseeId' | 'status'>>
): Promise<void> {
  await withStoreLock((store) => {
    const target = store.friendships[String(friendshipId)];
    if (!target) return;
    Object.assign(target, patch);
    target.updatedAt = new Date().toISOString();
  });
}

export async function deleteFriendship(friendshipId: number): Promise<void> {
  await withStoreLock((store) => {
    delete store.friendships[String(friendshipId)];
  });
}

export async function createServerInviteRecord(params: {
  serverId: string;
  serverName: string;
  mapId: string;
  mode: string;
  requiresPasscode: boolean;
  allowInviteBypass: boolean;
  fromAccountId: number;
  toAccountId: number;
}): Promise<{ id: number; createdAtIso: string }> {
  return await withStoreLock((store) => {
    const id = allocateCounterSync(store, 'nextInviteId');
    const createdAtIso = new Date().toISOString();
    store.serverInvites[String(id)] = {
      id,
      serverId: params.serverId,
      serverName: params.serverName,
      mapId: params.mapId,
      mode: params.mode,
      requiresPasscode: params.requiresPasscode,
      allowInviteBypass: params.allowInviteBypass,
      fromAccountId: params.fromAccountId,
      toAccountId: params.toAccountId,
      status: 'pending',
      createdAt: createdAtIso,
    };
    return { id, createdAtIso };
  });
}

export async function listPendingInvitesForAccount(accountId: number) {
  const store = loadStore();
  const pending = Object.values(store.serverInvites)
    .filter((inv) => inv.toAccountId === accountId && inv.status === 'pending')
    .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime())
    .slice(0, 10);

  const senderMap = await getAccountsByIds(pending.map((i) => i.fromAccountId));
  return pending
    .map((inv) => {
      const sender = senderMap.get(inv.fromAccountId);
      if (!sender) return null;
      return {
        invite: inv,
        fromLeid: sender.leid,
        fromDisplayName: sender.displayName,
        createdAtIso: toDate(inv.createdAt).toISOString(),
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));
}

export async function respondToServerInviteRecord(
  inviteId: number,
  accountId: number,
  status: 'accepted' | 'declined'
): Promise<void> {
  await withStoreLock((store) => {
    const target = store.serverInvites[String(inviteId)];
    if (!target || target.toAccountId !== accountId) return;
    target.status = status;
  });
}

export async function listAcceptedFriendIds(accountId: number): Promise<number[]> {
  const rows = await listFriendshipsForAccount(accountId);
  return rows
    .filter((r) => r.status === 'accepted')
    .map((r) => (r.requesterId === accountId ? r.addresseeId : r.requesterId));
}

export async function listLeaderboardAccounts(params: {
  category: string;
  region?: string;
  friendIds?: number[];
  search?: string;
  page: number;
  limit: number;
}) {
  const store = loadStore();
  let rows = Object.values(store.accounts);

  if (params.category === 'continent' && params.region) {
    rows = rows.filter((r) => r.region === params.region);
  }
  if (params.category === 'friends') {
    const friendSet = new Set(params.friendIds || []);
    rows = rows.filter((r) => friendSet.has(r.id));
  }
  if (params.search) {
    const q = params.search.toLowerCase();
    rows = rows.filter(
      (r) =>
        r.displayName.toLowerCase().includes(q) ||
        r.username.toLowerCase().includes(q) ||
        r.leid.toLowerCase().includes(q)
    );
  }

  rows.sort((a, b) => {
    if (b.xp !== a.xp) return b.xp - a.xp;
    if (b.kills !== a.kills) return b.kills - a.kills;
    return b.wins - a.wins;
  });

  const total = rows.length;
  const offset = (params.page - 1) * params.limit;
  const paged = rows.slice(offset, offset + params.limit);

  return { total, offset, rows: paged };
}
