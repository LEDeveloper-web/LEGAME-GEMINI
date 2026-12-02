import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

export function generateSessionToken(): string {
  return `leid_${randomBytes(32).toString('hex')}`;
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function hashEmailLookupKey(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

export function generateVerificationCode(): string {
  return String(randomInt(100000, 1000000));
}

export function generateCodeSalt(): string {
  return randomBytes(16).toString('hex');
}

export function hashVerificationCode(salt: string, code: string): string {
  return createHash('sha256').update(`${salt}:${code.trim()}`).digest('hex');
}

export function verifyVerificationCode(salt: string, code: string, expectedHex: string): boolean {
  const actualBuf = Buffer.from(hashVerificationCode(salt, code), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

