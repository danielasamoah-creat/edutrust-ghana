import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {NextFunction, Request, Response} from 'express';
import type Database from 'better-sqlite3';

export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'counsellor'
  | 'content_manager'
  | 'teacher'
  | 'viewer'
  | 'public_user';

export function isAdminRole(role?: string | null): boolean {
  return role === 'super_admin' || role === 'admin';
}

export interface AccraDateTime {
  date: string;
  time: string;
}

export function getAccraNow(referenceDate: Date = new Date()): AccraDateTime {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Accra',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(referenceDate);

  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value || '';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${hour}:${get('minute')}`,
  };
}

export function isAccraDateTimeInPast(
  dateStr: string,
  timeStr: string,
  referenceDate: Date = new Date()
): boolean {
  const now = getAccraNow(referenceDate);
  if (dateStr < now.date) return true;
  if (dateStr === now.date && timeStr <= now.time) return true;
  return false;
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  assigned_school_id: number | null;
  mfa_enabled: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser | null;
    }
  }
}

let cachedSecret: string | null = null;
let cachedSecretSource: 'env' | 'persisted-file' | 'ephemeral' = 'ephemeral';

export function isWeakOrPlaceholderSecret(raw: string | undefined): boolean {
  if (typeof raw !== 'string') return true;
  const trimmed = raw.trim();
  if (trimmed.length < 32) return true;
  if (/^(REPLACE_WITH|changeme|your[-_]|example|default|placeholder|0{8,}|1{8,}|a{8,})/i.test(trimmed)) {
    return true;
  }
  if (new Set(trimmed).size < 10) return true;
  return false;
}

export function isValidPaymentSecret(raw: string | undefined): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length < 16) return false;
  if (/^(REPLACE_WITH|changeme|your[-_]|example|placeholder|<.+>)/i.test(trimmed)) {
    return false;
  }
  return true;
}

export function getSessionSecret(): string {
  if (cachedSecret) return cachedSecret;

  const envSecret = process.env.SESSION_SECRET;
  if (envSecret && !isWeakOrPlaceholderSecret(envSecret)) {
    cachedSecret = envSecret.trim();
    cachedSecretSource = 'env';
    return cachedSecret;
  }

  // Persist an installation-local fallback secret in data/ so server restarts do not invalidate sessions
  const dbPath = process.env.DB_PATH || './data/shs-guide.db';
  const dataDir = path.dirname(path.isAbsolute(dbPath) ? dbPath : path.resolve(process.cwd(), dbPath));
  const secretFile = path.join(dataDir, '.session-secret');

  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, {recursive: true});
    }
    if (fs.existsSync(secretFile)) {
      const stored = fs.readFileSync(secretFile, 'utf8').trim();
      if (!isWeakOrPlaceholderSecret(stored)) {
        cachedSecret = stored;
        cachedSecretSource = 'persisted-file';
        return cachedSecret;
      }
    }
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(secretFile, generated, {mode: 0o600});
    cachedSecret = generated;
    cachedSecretSource = 'persisted-file';
    if (process.env.NODE_ENV === 'production') {
      console.warn('[EduTrust Ghana] SESSION_SECRET env var not set; using persisted installation key in data/.session-secret.');
    }
    return cachedSecret;
  } catch {
    cachedSecret = crypto.randomBytes(48).toString('hex');
    cachedSecretSource = 'ephemeral';
    return cachedSecret;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(token).digest('hex');
}

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Hash both values with SHA-256 first so length differences cannot leak via timing
export function safeCompareConstantTime(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function getBootstrapAdminToken(): string | null {
  const raw = process.env.BOOTSTRAP_ADMIN_TOKEN?.trim();
  if (!raw || isWeakOrPlaceholderSecret(raw)) {
    return null;
  }
  return raw;
}

export class MfaEncryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MfaEncryptionError';
  }
}

const MFA_CIPHER_PREFIX = 'enc:v1:';

function getMfaEncryptionKey(): Buffer {
  const raw = process.env.MFA_ENCRYPTION_KEY?.trim();
  if (!raw || isWeakOrPlaceholderSecret(raw)) {
    throw new MfaEncryptionError(
      'MFA encryption key (MFA_ENCRYPTION_KEY) is not configured or is too weak on this server.'
    );
  }
  const derived = crypto.hkdfSync(
    'sha256',
    Buffer.from(raw, 'utf8'),
    Buffer.from('edutrust-ghana-mfa-v1-salt', 'utf8'),
    Buffer.from('edutrust-ghana-totp-aes-256-gcm', 'utf8'),
    32
  );
  return Buffer.from(derived);
}

export function isMfaEncryptionConfigured(): boolean {
  try {
    getMfaEncryptionKey();
    return true;
  } catch {
    return false;
  }
}

export function encryptMfaSecret(plainSecret: string): string {
  const clean = plainSecret.trim();
  if (!clean || !/^[A-Z2-7]{16,128}$/.test(clean)) {
    throw new MfaEncryptionError('Invalid MFA secret format for encryption.');
  }
  const key = getMfaEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${MFA_CIPHER_PREFIX}${iv.toString('base64url')}:${authTag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptMfaSecret(storedValue: string): {secret: string; wasPlaintext: boolean} {
  if (typeof storedValue !== 'string' || !storedValue.trim()) {
    throw new MfaEncryptionError('Missing stored MFA secret.');
  }
  const trimmed = storedValue.trim();

  // Fail closed unless MFA_ENCRYPTION_KEY is validly configured
  const key = getMfaEncryptionKey();

  if (trimmed.startsWith(MFA_CIPHER_PREFIX)) {
    const rest = trimmed.slice(MFA_CIPHER_PREFIX.length);
    const parts = rest.split(':');
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
      throw new MfaEncryptionError('Malformed encrypted MFA secret.');
    }
    try {
      const iv = Buffer.from(parts[0], 'base64url');
      const authTag = Buffer.from(parts[1], 'base64url');
      const ciphertext = Buffer.from(parts[2], 'base64url');
      if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
        throw new MfaEncryptionError('Invalid encrypted MFA secret envelope.');
      }
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(authTag);
      const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
      if (!/^[A-Z2-7]{16,128}$/.test(plain)) {
        throw new MfaEncryptionError('Decrypted MFA secret failed format validation.');
      }
      return {secret: plain, wasPlaintext: false};
    } catch (err) {
      if (err instanceof MfaEncryptionError) throw err;
      throw new MfaEncryptionError('Unable to decrypt MFA secret.');
    }
  }

  // Legacy plaintext Base32 secret from before encryption migration
  if (/^[A-Z2-7]{16,128}$/.test(trimmed)) {
    return {secret: trimmed, wasPlaintext: true};
  }

  throw new MfaEncryptionError('Unrecognised MFA secret encoding.');
}

export function migratePlaintextMfaSecrets(db: Database.Database): number {
  if (!isMfaEncryptionConfigured()) {
    return 0;
  }
  const rows = db
    .prepare(
      `SELECT id, mfa_secret, mfa_pending_secret
       FROM users
       WHERE (mfa_secret IS NOT NULL AND mfa_secret != '' AND mfa_secret NOT LIKE 'enc:v1:%')
          OR (mfa_pending_secret IS NOT NULL AND mfa_pending_secret != '' AND mfa_pending_secret NOT LIKE 'enc:v1:%')`
    )
    .all() as Array<{id: number; mfa_secret: string | null; mfa_pending_secret: string | null}>;

  if (rows.length === 0) return 0;

  let migrated = 0;
  const updateStmt = db.prepare('UPDATE users SET mfa_secret = ?, mfa_pending_secret = ? WHERE id = ?');
  const tx = db.transaction(() => {
    for (const row of rows) {
      let nextSecret = row.mfa_secret;
      let nextPending = row.mfa_pending_secret;
      let changed = false;
      if (row.mfa_secret && !row.mfa_secret.startsWith(MFA_CIPHER_PREFIX) && /^[A-Z2-7]{16,128}$/.test(row.mfa_secret.trim())) {
        nextSecret = encryptMfaSecret(row.mfa_secret.trim());
        changed = true;
      }
      if (
        row.mfa_pending_secret &&
        !row.mfa_pending_secret.startsWith(MFA_CIPHER_PREFIX) &&
        /^[A-Z2-7]{16,128}$/.test(row.mfa_pending_secret.trim())
      ) {
        nextPending = encryptMfaSecret(row.mfa_pending_secret.trim());
        changed = true;
      }
      if (changed) {
        updateStmt.run(nextSecret, nextPending, row.id);
        migrated++;
      }
    }
  });
  tx();
  return migrated;
}

export function isBlockedWorkspacePath(rawUrlPath: string): {blocked: boolean; malformed?: boolean} {
  const pathOnly = String(rawUrlPath || '').split('?')[0].split('#')[0];
  let decoded = pathOnly;
  for (let pass = 0; pass < 3; pass++) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      return {blocked: true, malformed: true};
    }
  }
  if (decoded.includes('\0') || pathOnly.includes('\0')) {
    return {blocked: true, malformed: true};
  }

  const slashNormalized = decoded.replace(/\\+/g, '/');
  const posixNormalized = path.posix.normalize(slashNormalized.startsWith('/') ? slashNormalized : `/${slashNormalized}`);
  const lower = posixNormalized.toLowerCase();

  const blockedExactOrPrefix = [
    '/data',
    '/backups',
    '/src/server',
    '/.git',
    '/.env',
    '/android',
    '/ios',
    '/server.ts',
    '/server.js',
    '/package.json',
    '/package-lock.json',
    '/bun.lock',
    '/tsconfig.json',
    '/capacitor.config.ts',
    '/vite.config.ts',
  ];

  for (const prefix of blockedExactOrPrefix) {
    if (lower === prefix || lower.startsWith(`${prefix}/`) || (prefix === '/.env' && lower.startsWith('/.env.'))) {
      return {blocked: true};
    }
  }

  const segments = lower.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg === '.env' || seg.startsWith('.env.') || seg === '.git' || seg === '.session-secret') {
      return {blocked: true};
    }
    if (
      seg.endsWith('.db') ||
      seg.endsWith('.db-wal') ||
      seg.endsWith('.db-shm') ||
      seg.endsWith('.sqlite') ||
      seg.endsWith('.sqlite3') ||
      seg.endsWith('.keystore') ||
      seg.endsWith('.jks') ||
      seg.endsWith('.p12') ||
      seg.endsWith('.pem') ||
      seg.endsWith('.key')
    ) {
      return {blocked: true};
    }
  }

  // Also check raw slash-collapsed lowercase in case of double slashes before Vite normalization
  const rawLower = pathOnly.replace(/\\+/g, '/').replace(/\/+/g, '/').toLowerCase();
  if (
    rawLower.includes('/data/') ||
    rawLower === '/data' ||
    rawLower.includes('/backups/') ||
    rawLower === '/backups' ||
    rawLower.includes('/src/server/') ||
    rawLower === '/src/server' ||
    rawLower.includes('/.git') ||
    rawLower.includes('/.env') ||
    rawLower.includes('.session-secret')
  ) {
    return {blocked: true};
  }

  return {blocked: false};
}

export function isRequestHttps(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.get('x-forwarded-proto');
  if (proto && proto.split(',')[0].trim().toLowerCase() === 'https') return true;
  if (req.get('x-forwarded-ssl')?.toLowerCase() === 'on') return true;
  const origin = req.get('origin')?.toLowerCase() || '';
  if (origin.startsWith('https://')) return true;
  const referer = req.get('referer')?.toLowerCase() || '';
  if (referer.startsWith('https://')) return true;
  return false;
}

export function extractBearerToken(req: Request): string | undefined {
  const header = req.get('authorization');
  if (!header) return undefined;
  const match = /^Bearer\s+([A-Za-z0-9._~+/-]+=*)$/i.exec(header.trim());
  return match ? match[1] : undefined;
}

export function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const https = isRequestHttps(req);
  const maxAgeSec = 24 * 60 * 60;
  if (https) {
    res.setHeader(
      'Set-Cookie',
      `shs_session=${encodeURIComponent(rawToken)}; Max-Age=${maxAgeSec}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    res.cookie('shs_session', rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      maxAge: maxAgeSec * 1000,
      path: '/',
    });
  }
}

export function clearSessionCookie(req: Request, res: Response): void {
  if (isRequestHttps(req)) {
    res.setHeader(
      'Set-Cookie',
      'shs_session=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
    );
  } else {
    res.clearCookie('shs_session', {path: '/'});
  }
}

// Base32 helpers for RFC 6238 TOTP MFA
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(): string {
  const bytes = crypto.randomBytes(20);
  let output = '';
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function hotp(secretKey: Buffer, counter: number): string {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', secretKey).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secret: string, code: string): boolean {
  const cleanCode = code.trim();
  if (!/^\d{6}$/.test(cleanCode)) return false;
  const key = decodeBase32(secret);
  const currentStep = Math.floor(Date.now() / 1000 / 30);
  for (let delta = -1; delta <= 1; delta++) {
    const expected = hotp(key, currentStep + delta);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(cleanCode))) {
      return true;
    }
  }
  return false;
}

export function createAuthMiddleware(db: Database.Database) {
  let lastPrune = 0;
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (now - lastPrune > 10 * 60 * 1000) {
      lastPrune = now;
      try {
        db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date(now).toISOString());
      } catch {
        // ignore background prune failures
      }
    }

    const bearerToken = extractBearerToken(req);
    const cookieToken = req.cookies?.shs_session as string | undefined;
    const candidateTokens = Array.from(
      new Set([bearerToken, cookieToken].filter((t): t is string => Boolean(t && t.trim())))
    );

    if (candidateTokens.length === 0) {
      req.user = null;
      return next();
    }

    const sessionStmt = db.prepare(
      `SELECT s.user_id, s.expires_at, u.email, u.full_name, u.role, u.assigned_school_id, u.is_active, u.mfa_enabled
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    );

    type SessionRow = {
      user_id: number;
      expires_at: string;
      email: string;
      full_name: string;
      role: UserRole;
      assigned_school_id: number | null;
      is_active: number;
      mfa_enabled: number;
    };

    let validRow: SessionRow | undefined;
    let invalidCookieHash: string | null = null;

    for (const candidate of candidateTokens) {
      const tokenHash = hashToken(candidate);
      const row = sessionStmt.get(tokenHash) as SessionRow | undefined;
      if (row && row.is_active && new Date(row.expires_at).getTime() > now) {
        validRow = row;
        break;
      }
      if (row) {
        db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      }
      if (candidate === cookieToken) {
        invalidCookieHash = tokenHash;
      }
    }

    if (!validRow) {
      if (invalidCookieHash || cookieToken) {
        clearSessionCookie(req, res);
      }
      req.user = null;
      return next();
    }

    req.user = {
      id: validRow.user_id,
      email: validRow.email,
      full_name: validRow.full_name,
      role: validRow.role,
      assigned_school_id: validRow.assigned_school_id,
      mfa_enabled: Boolean(validRow.mfa_enabled),
    };
    return next();
  };
}

export const DEFAULT_SUPER_ADMIN_EMAIL = 'ivythompsongyan@gmail.com';

export function getProtectedSuperAdminEmail(): string {
  const configured = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  if (configured && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configured)) {
    return configured;
  }
  return DEFAULT_SUPER_ADMIN_EMAIL;
}

export function isProtectedSuperAdminEmail(email: unknown): boolean {
  if (typeof email !== 'string') return false;
  return email.trim().toLowerCase() === getProtectedSuperAdminEmail();
}

const SECURE_NATIVE_APP_ORIGINS = [
  'capacitor://localhost',
  'ionic://localhost',
  'https://localhost',
] as const;

const DEV_NATIVE_APP_ORIGINS = ['http://localhost'] as const;

export function isNativeAppOriginsEnabled(): boolean {
  const raw = (process.env.ALLOW_NATIVE_APP_ORIGINS || '').trim().toLowerCase();
  if (raw === 'false' || raw === '0') return false;
  return true;
}

export function normalizeOrigin(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '*' || trimmed === 'MY_APP_URL' || /\s/.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (
      protocol !== 'http:' &&
      protocol !== 'https:' &&
      protocol !== 'capacitor:' &&
      protocol !== 'ionic:'
    ) {
      return null;
    }
    if (!parsed.host || parsed.username || parsed.password) {
      return null;
    }
    return `${protocol}//${parsed.host.toLowerCase()}`;
  } catch {
    return null;
  }
}

export function getAllowedOrigins(): Set<string> {
  const origins = new Set<string>();
  const isProd = process.env.NODE_ENV === 'production';
  const candidates = [process.env.APP_URL, ...(process.env.CORS_ORIGIN || '').split(',')];
  for (const item of candidates) {
    const normalized = normalizeOrigin(item);
    if (normalized) {
      origins.add(normalized);
    }
  }
  if (isNativeAppOriginsEnabled()) {
    for (const nativeOrigin of SECURE_NATIVE_APP_ORIGINS) {
      origins.add(nativeOrigin);
    }
    const rawNative = (process.env.ALLOW_NATIVE_APP_ORIGINS || '').trim().toLowerCase();
    if (!isProd || rawNative === 'true' || rawNative === '1') {
      for (const devOrigin of DEV_NATIVE_APP_ORIGINS) {
        origins.add(devOrigin);
      }
    }
  }
  return origins;
}

export function getFrameAncestors(): string[] {
  const raw = process.env.FRAME_ANCESTORS?.trim();
  if (!raw) return ["'self'"];
  const entries = raw
    .split(',')
    .map((s) => s.trim())
    .filter((token) => {
      if (!token || token === '*') return false;
      if (token === "'self'" || token === "'none'") return true;
      if (/^https?:\/\/[^\s;'"]+$/i.test(token)) return true;
      return false;
    });
  return entries.length > 0 ? entries : ["'self'"];
}

export function getEnvironmentDiagnostics() {
  getSessionSecret();
  const isProd = process.env.NODE_ENV === 'production';
  const rawPort = isProd ? process.env.APP_PORT || process.env.PORT || 3000 : process.env.APP_PORT || 3000;
  const port = Number(rawPort);
  const allowedOrigins = getAllowedOrigins();
  const frameAncestors = getFrameAncestors();
  const warnings: string[] = [];

  if (process.env.CORS_ORIGIN?.split(',').some((s) => s.trim() === '*')) {
    warnings.push('Wildcard "*" ignored in CORS_ORIGIN; specify exact origins.');
  }
  if (process.env.FRAME_ANCESTORS?.split(',').some((s) => s.trim() === '*')) {
    warnings.push('Wildcard "*" ignored in FRAME_ANCESTORS; defaulted to \'self\'/explicit origins.');
  }
  if (process.env.SESSION_SECRET && isWeakOrPlaceholderSecret(process.env.SESSION_SECRET)) {
    warnings.push('Configured SESSION_SECRET is weak or uses a placeholder; using generated cryptographically random secret instead.');
  } else if (isProd && cachedSecretSource !== 'env') {
    warnings.push('SESSION_SECRET environment variable is recommended in production (currently backed by local data/.session-secret).');
  }
  if (process.env.MFA_ENCRYPTION_KEY && isWeakOrPlaceholderSecret(process.env.MFA_ENCRYPTION_KEY)) {
    warnings.push('Configured MFA_ENCRYPTION_KEY is weak or uses a placeholder; MFA operations will fail closed until a strong >=32-character secret is set.');
  } else if (!process.env.MFA_ENCRYPTION_KEY?.trim()) {
    warnings.push('MFA_ENCRYPTION_KEY is not set; two-factor authentication setup and verification will fail closed until configured.');
  }
  if (process.env.BOOTSTRAP_ADMIN_TOKEN && isWeakOrPlaceholderSecret(process.env.BOOTSTRAP_ADMIN_TOKEN)) {
    warnings.push('Configured BOOTSTRAP_ADMIN_TOKEN is weak or uses a placeholder and will be rejected.');
  }
  if (!isProd && process.env.APP_URL && /^https:\/\//i.test(process.env.APP_URL.trim())) {
    warnings.push('Server is running in development mode while APP_URL uses HTTPS; set NODE_ENV=production for public deployments.');
  }
  if (
    process.env.PAYMENT_WEBHOOK_SECRET &&
    !process.env.HUBTEL_CLIENT_ID?.trim() &&
    !process.env.HUBTEL_CLIENT_SECRET?.trim()
  ) {
    warnings.push('PAYMENT_WEBHOOK_SECRET is set without HUBTEL_CLIENT_ID/HUBTEL_CLIENT_SECRET.');
  }

  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    isProd,
    appPort: Number.isInteger(port) && port > 0 ? port : 3000,
    dbPath: process.env.DB_PATH || './data/shs-guide.db',
    uploadsDir: process.env.UPLOADS_DIR?.trim() || './uploads',
    sessionSecretSource: cachedSecretSource,
    allowedOrigins: Array.from(allowedOrigins),
    nativeAppOriginsEnabled: isNativeAppOriginsEnabled(),
    frameAncestors,
    warnings,
  };
}

export function createCsrfOriginMiddleware() {
  const unsafeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
  return (req: Request, res: Response, next: NextFunction) => {
    if (!unsafeMethods.has(req.method)) return next();
    if (req.path.startsWith('/api/webhooks/')) return next();
    if (!req.path.startsWith('/api/')) return next();

    const origin = req.get('origin');
    const referer = req.get('referer');
    const secFetchSite = req.get('sec-fetch-site')?.toLowerCase();
    const host = (req.get('x-forwarded-host') || req.get('host') || '').toLowerCase();
    const allowedOrigins = getAllowedOrigins();

    const isProd = process.env.NODE_ENV === 'production';

    const checkUrlOrigin = (raw: string): boolean => {
      const normalized = normalizeOrigin(raw);
      if (!normalized) return false;
      try {
        const parsed = new URL(raw);
        const protocol = parsed.protocol.toLowerCase();
        if ((protocol === 'http:' || protocol === 'https:') && host && parsed.host.toLowerCase() === host) {
          return true;
        }
        if (allowedOrigins.has(normalized)) return true;
        if (!isProd && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
          return true;
        }
        return false;
      } catch {
        return false;
      }
    };

    if (secFetchSite === 'cross-site' && (!origin || !checkUrlOrigin(origin))) {
      return res.status(403).json({error: 'Cross-site state-changing request rejected.'});
    }
    if (origin && !checkUrlOrigin(origin)) {
      return res.status(403).json({error: 'Cross-origin state-changing request rejected.'});
    }
    if (!origin && referer && !checkUrlOrigin(referer)) {
      return res.status(403).json({error: 'Cross-origin request rejected.'});
    }

    const hasSessionCookie =
      Boolean(req.cookies?.shs_session) ||
      (typeof req.headers.cookie === 'string' && /(?:^|;\s*)shs_session=/.test(req.headers.cookie));
    const hasBearerToken = Boolean(extractBearerToken(req));
    if (hasSessionCookie && !hasBearerToken) {
      const hasVerifiedOrigin = Boolean(origin && checkUrlOrigin(origin));
      const hasVerifiedReferer = Boolean(!origin && referer && checkUrlOrigin(referer));
      const hasCustomCsrfHeader = Boolean(req.get('x-requested-with')?.trim());
      if (!hasVerifiedOrigin && !hasVerifiedReferer && !hasCustomCsrfHeader) {
        return res.status(403).json({
          error: 'Cookie-authenticated mutations require a verified same-site Origin or X-Requested-With header.',
        });
      }
    }
    return next();
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({error: 'Authentication required.'});
  }
  return next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({error: 'Authentication required.'});
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({error: 'Insufficient permissions for this action.'});
    }
    return next();
  };
}

export function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  let ops = 0;
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    ops++;
    if (ops % 200 === 0 || hits.size > 5000) {
      for (const [k, timestamps] of hits.entries()) {
        const fresh = timestamps.filter((ts) => now - ts < windowMs);
        if (fresh.length === 0) hits.delete(k);
        else hits.set(k, fresh);
      }
    }
    const valid = (hits.get(key) || []).filter((ts) => now - ts < windowMs);
    if (valid.length >= maxRequests) {
      return res.status(429).json({error: 'Too many requests. Please try again shortly.'});
    }
    valid.push(now);
    hits.set(key, valid);
    return next();
  };
}

export function validateUploadedFileMagicBytes(
  filePath: string,
  ext: string
): {valid: boolean; reason?: string} {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(4096);
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const slice = buf.subarray(0, bytesRead);

    if (bytesRead === 0) {
      return {valid: false, reason: 'Empty file upload rejected.'};
    }

    if (ext === '.pdf') {
      if (!slice.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
        return {valid: false, reason: 'File signature does not match a valid PDF document.'};
      }
      return {valid: true};
    }

    if (ext === '.png') {
      const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      if (!slice.subarray(0, 8).equals(pngSig)) {
        return {valid: false, reason: 'File signature does not match a valid PNG image.'};
      }
      return {valid: true};
    }

    if (ext === '.jpg' || ext === '.jpeg') {
      if (!(slice[0] === 0xff && slice[1] === 0xd8 && slice[2] === 0xff)) {
        return {valid: false, reason: 'File signature does not match a valid JPEG image.'};
      }
      return {valid: true};
    }

    if (ext === '.webp') {
      if (
        slice.subarray(0, 4).toString('ascii') !== 'RIFF' ||
        slice.subarray(8, 12).toString('ascii') !== 'WEBP'
      ) {
        return {valid: false, reason: 'File signature does not match a valid WEBP image.'};
      }
      return {valid: true};
    }

    if (ext === '.csv') {
      // Reject binary NUL bytes or disguised HTML/script payloads
      if (slice.includes(0x00)) {
        return {valid: false, reason: 'Binary content is not allowed in CSV uploads.'};
      }
      const textSample = slice.toString('utf8').toLowerCase();
      if (/<script|<html|<!doctype|<svg/i.test(textSample)) {
        return {valid: false, reason: 'Executable HTML/SVG content is not allowed in CSV uploads.'};
      }
      return {valid: true};
    }

    return {valid: false, reason: 'Unsupported file extension.'};
  } catch {
    return {valid: false, reason: 'Unable to inspect uploaded file.'};
  }
}

export function logActivity(
  db: Database.Database,
  params: {
    actorUserId?: number | null;
    actorEmail?: string;
    actorRole?: string;
    action: string;
    targetType?: string;
    targetId?: string | number;
    details?: string;
    ipAddress?: string;
  }
) {
  db.prepare(
    `INSERT INTO activity_logs (actor_user_id, actor_email, actor_role, action, target_type, target_id, details, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.actorUserId ?? null,
    params.actorEmail ?? 'system',
    params.actorRole ?? 'system',
    params.action,
    params.targetType ?? '',
    String(params.targetId ?? ''),
    params.details ?? '',
    params.ipAddress ?? ''
  );
}

export function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function csvEscape(value: unknown): string {
  const str = String(value ?? '');
  const sanitized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(sanitized)) {
    return `"${sanitized.replace(/"/g, '""')}"`;
  }
  return sanitized;
}

export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
        if (ch === '\r') i++;
        row.push(field.trim());
        if (row.some((cell) => cell.length > 0)) {
          rows.push(row);
        }
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }
  return rows;
}

export function sanitizeExternalUrl(
  raw: unknown,
  allowHashFragment = false,
  allowUploadPath = false
): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (allowHashFragment && /^#[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return trimmed;
  }
  if (allowUploadPath && /^\/(?:uploads|learning-materials)\/[a-zA-Z0-9._-]+$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return '';
  } catch {
    return '';
  }
}

