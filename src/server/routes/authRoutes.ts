import {Router} from 'express';
import type Database from 'better-sqlite3';
import {
  clearSessionCookie,
  createRateLimiter,
  decryptMfaSecret,
  encryptMfaSecret,
  extractBearerToken,
  generateOpaqueToken,
  generateTotpSecret,
  getBootstrapAdminToken,
  hashPassword,
  hashToken,
  isAdminRole,
  isMfaEncryptionConfigured,
  isProtectedSuperAdminEmail,
  logActivity,
  MfaEncryptionError,
  requireAuth,
  safeCompareConstantTime,
  safeCompareStrings,
  setSessionCookie,
  type UserRole,
  verifyPassword,
  verifyTotpCode,
} from '../security.ts';
import {isEmailConfigured, sendPasswordResetEmail, verifySmtpConnection} from '../email.ts';
import {CURRENT_POLICY_VERSION} from '../policiesDefaults.ts';
import {recordBookingHistory} from '../db.ts';

const ALLOWED_EDUCATION_LEVELS = new Set([
  'JHS Student',
  'SHS Student',
  'TVET / Technical Student',
  'University / Tertiary Applicant',
  'Parent / Guardian',
  'General Learner',
]);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidEmail(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed);
}

function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as {code?: unknown; message?: unknown};
  if (record.code === 'SQLITE_CONSTRAINT_UNIQUE' || record.code === 'SQLITE_CONSTRAINT') {
    return true;
  }
  return typeof record.message === 'string' && record.message.includes('UNIQUE constraint failed');
}

function validateNewPassword(password: unknown, email?: string): string | null {
  if (typeof password !== 'string' || password.trim().length < 10) {
    return 'Password must be at least 10 characters.';
  }
  if (password.length > 128) {
    return 'Password must not exceed 128 characters.';
  }
  if (email && password.trim().toLowerCase() === email.trim().toLowerCase()) {
    return 'Password must not match your email address.';
  }
  return null;
}

export function createAuthRouter(db: Database.Database): Router {
  const router = Router();
  const authLimiter = createRateLimiter(20, 15 * 60 * 1000);
  const resetLimiter = createRateLimiter(10, 15 * 60 * 1000);
  const privacyLimiter = createRateLimiter(10, 15 * 60 * 1000);

  router.get('/me', (req, res) => {
    const adminCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin')").get() as {
        cnt: number;
      }
    ).cnt;
    const bootstrapFlag = db
      .prepare("SELECT value FROM app_settings WHERE key = 'initial_admin_bootstrapped'")
      .get() as {value: string} | undefined;
    const bootstrapAvailable =
      adminCount === 0 && bootstrapFlag?.value !== '1' && Boolean(getBootstrapAdminToken());
    res.json({
      user: req.user || null,
      bootstrapRequired: bootstrapAvailable,
      emailResetAvailable: isEmailConfigured(),
      mfaEncryptionAvailable: isMfaEncryptionConfigured(),
    });
  });

  // Public self-registration — strictly assigns the ordinary 'public_user' role.
  // Never accepts a client-supplied role and never registers the reserved Super Admin email.
  // Enforces Ghana Act 843 privacy notice acknowledgement, age declaration, and guardian consent for minors.
  router.post('/register', authLimiter, (req, res) => {
    const {
      email,
      full_name,
      password,
      education_level,
      region,
      target_exam,
      privacyConsentAccepted,
      ageBracket,
      is_minor,
      guardianConsentGiven,
      guardianName,
      guardianContact,
      guardianRelationship,
    } = req.body || {};
    if (!isValidEmail(email)) {
      return res.status(400).json({error: 'Please enter a valid email address.'});
    }
    if (typeof full_name !== 'string' || full_name.trim().length < 2) {
      return res.status(400).json({error: 'Full name must be at least 2 characters.'});
    }
    if (full_name.trim().length > 120) {
      return res.status(400).json({error: 'Full name must not exceed 120 characters.'});
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = full_name.trim();
    const pwdErr = validateNewPassword(password, cleanEmail);
    if (pwdErr) {
      return res.status(400).json({error: pwdErr});
    }

    if (privacyConsentAccepted !== true) {
      return res.status(400).json({
        error: 'You must review and accept the Privacy Policy and Data Protection Notice to create an account.',
      });
    }

    let resolvedAgeBracket: 'under_18' | '18_plus' | null = null;
    if (ageBracket === 'under_18' || ageBracket === '18_plus') {
      resolvedAgeBracket = ageBracket;
    } else if (typeof is_minor === 'boolean') {
      resolvedAgeBracket = is_minor ? 'under_18' : '18_plus';
    }
    if (!resolvedAgeBracket) {
      return res.status(400).json({
        error: 'Please confirm your age bracket (18 or older, or Under 18 with parent/guardian consent).',
      });
    }

    const isMinorUser = resolvedAgeBracket === 'under_18';
    const cleanGuardianName = typeof guardianName === 'string' ? guardianName.trim().slice(0, 120) : '';
    const cleanGuardianContact = typeof guardianContact === 'string' ? guardianContact.trim().slice(0, 140) : '';
    const cleanGuardianRelationship =
      typeof guardianRelationship === 'string' && guardianRelationship.trim()
        ? guardianRelationship.trim().slice(0, 60)
        : 'Parent/Guardian';

    if (isMinorUser) {
      const contactLooksValid = cleanGuardianContact.includes('@')
        ? isValidEmail(cleanGuardianContact)
        : cleanGuardianContact.replace(/[^0-9]/g, '').length >= 7;
      if (guardianConsentGiven !== true || cleanGuardianName.length < 2 || !contactLooksValid) {
        return res.status(400).json({
          error:
            'Accounts for learners under 18 require Parent/Guardian consent confirmation, guardian full name, and a valid guardian telephone number or email.',
        });
      }
    }

    if (isProtectedSuperAdminEmail(cleanEmail)) {
      const adminCount = (
        db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin')").get() as {cnt: number}
      ).cnt;
      return res.status(403).json({
        error:
          adminCount === 0
            ? 'This email address is reserved for the Super Administrator account.'
            : 'This email address is reserved. Please sign in or use password recovery.',
      });
    }

    const safeEducationLevel =
      typeof education_level === 'string' && ALLOWED_EDUCATION_LEVELS.has(education_level.trim())
        ? education_level.trim()
        : 'SHS Student';
    const safeRegion = typeof region === 'string' ? region.trim().slice(0, 80) : '';
    const safeTargetExam =
      typeof target_exam === 'string' && target_exam.trim().length > 0
        ? target_exam.trim().slice(0, 40)
        : safeEducationLevel === 'JHS Student'
          ? 'BECE'
          : 'WASSCE';

    const passwordHash = hashPassword(password as string);
    const rawToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const nowIso = new Date().toISOString();

    let createdUserId = 0;
    try {
      const tx = db.transaction(() => {
        const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail) as {id: number} | undefined;
        if (existing) {
          throw new Error('EMAIL_EXISTS');
        }

        const info = db
          .prepare(
            `INSERT INTO users (email, full_name, password_hash, role, is_active)
             VALUES (?, ?, ?, 'public_user', 1)`
          )
          .run(cleanEmail, cleanName, passwordHash);

        createdUserId = Number(info.lastInsertRowid);

        db.prepare(
          `INSERT INTO student_profiles (
             user_id, education_level, region, target_exam,
             age_bracket, is_minor, guardian_name, guardian_contact, guardian_relationship,
             guardian_consent_at, privacy_consent_version, privacy_consented_at
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          createdUserId,
          safeEducationLevel,
          safeRegion,
          safeTargetExam,
          resolvedAgeBracket,
          isMinorUser ? 1 : 0,
          isMinorUser ? cleanGuardianName : '',
          isMinorUser ? cleanGuardianContact : '',
          isMinorUser ? cleanGuardianRelationship : '',
          isMinorUser ? nowIso : '',
          CURRENT_POLICY_VERSION,
          nowIso
        );

        db.prepare(
          `INSERT INTO privacy_consents (
             user_id, subject_email, consent_type, policy_version, granted,
             is_minor, guardian_name, guardian_contact, context, ip_address
           ) VALUES (?, ?, 'account_privacy_policy', ?, 1, ?, ?, ?, ?, ?)`
        ).run(
          createdUserId,
          cleanEmail,
          CURRENT_POLICY_VERSION,
          isMinorUser ? 1 : 0,
          isMinorUser ? cleanGuardianName : '',
          isMinorUser ? cleanGuardianContact : '',
          `Account registration (${resolvedAgeBracket})`,
          req.ip || ''
        );

        if (isMinorUser) {
          db.prepare(
            `INSERT INTO privacy_consents (
               user_id, subject_email, consent_type, policy_version, granted,
               is_minor, guardian_name, guardian_contact, context, ip_address
             ) VALUES (?, ?, 'minor_guardian_consent', ?, 1, 1, ?, ?, ?, ?)`
          ).run(
            createdUserId,
            cleanEmail,
            CURRENT_POLICY_VERSION,
            cleanGuardianName,
            cleanGuardianContact,
            `Parent/Guardian (${cleanGuardianRelationship}) confirmed consent at registration`,
            req.ip || ''
          );
        }

        db.prepare(
          `INSERT INTO sessions (token_hash, user_id, expires_at, ip_address, user_agent)
           VALUES (?, ?, ?, ?, ?)`
        ).run(hashToken(rawToken), createdUserId, expiresAt, req.ip || '', req.get('user-agent') || '');

        logActivity(db, {
          actorUserId: createdUserId,
          actorEmail: cleanEmail,
          actorRole: 'public_user',
          action: 'REGISTER',
          targetType: 'user',
          targetId: createdUserId,
          details: `Public user account created (${resolvedAgeBracket}, policy ${CURRENT_POLICY_VERSION}).`,
          ipAddress: req.ip || '',
        });
      });
      tx();
    } catch (err) {
      if ((err instanceof Error && err.message === 'EMAIL_EXISTS') || isUniqueConstraintError(err)) {
        return res
          .status(409)
          .json({error: 'An account with this email address already exists. Please sign in or reset your password.'});
      }
      throw err;
    }

    setSessionCookie(req, res, rawToken);

    return res.status(201).json({
      sessionToken: rawToken,
      user: {
        id: createdUserId,
        email: cleanEmail,
        full_name: cleanName,
        role: 'public_user' as UserRole,
        assigned_school_id: null,
        mfa_enabled: false,
      },
    });
  });

  // Secure first-time super administrator setup:
  // Requires a strong server-configured BOOTSTRAP_ADMIN_TOKEN, uses BEGIN IMMEDIATE SQLite write lock,
  // and permanently disables itself once an administrator exists.
  router.post('/bootstrap-admin', authLimiter, (req, res) => {
    const preAdminCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin')").get() as {cnt: number}
    ).cnt;
    const preLockFlag = db
      .prepare("SELECT value FROM app_settings WHERE key = 'initial_admin_bootstrapped'")
      .get() as {value: string} | undefined;
    if (preAdminCount > 0 || preLockFlag?.value === '1') {
      return res.status(403).json({
        error: 'Administrator account already exists. Initial bootstrap is disabled.',
      });
    }

    const expectedToken = getBootstrapAdminToken();
    if (!expectedToken) {
      return res.status(503).json({
        error:
          'Initial administrator provisioning via HTTP is disabled because BOOTSTRAP_ADMIN_TOKEN is not configured on this server. Configure BOOTSTRAP_ADMIN_TOKEN or run "npm run create-admin" directly on the server.',
      });
    }

    const providedRaw = req.body?.bootstrapToken ?? req.get('x-bootstrap-token') ?? '';
    const providedToken = typeof providedRaw === 'string' ? providedRaw.trim() : '';
    if (!providedToken || !safeCompareConstantTime(providedToken, expectedToken)) {
      logActivity(db, {
        actorEmail: 'anonymous',
        actorRole: 'anonymous',
        action: 'ADMIN_BOOTSTRAP_DENIED',
        targetType: 'auth',
        details: 'Rejected admin bootstrap attempt with missing or invalid bootstrap token.',
        ipAddress: req.ip || '',
      });
      return res.status(403).json({error: 'Invalid or missing bootstrap installation token.'});
    }

    const {email, full_name, password} = req.body || {};
    if (!isValidEmail(email)) {
      return res.status(400).json({error: 'Valid email address is required.'});
    }
    if (typeof full_name !== 'string' || full_name.trim().length < 2) {
      return res.status(400).json({error: 'Full name is required.'});
    }
    if (full_name.trim().length > 120) {
      return res.status(400).json({error: 'Full name must not exceed 120 characters.'});
    }
    const cleanEmail = email.trim().toLowerCase();
    const pwdErr = validateNewPassword(password, cleanEmail);
    if (pwdErr) {
      return res.status(400).json({error: `Administrator ${pwdErr.toLowerCase()}`});
    }

    const passwordHash = hashPassword(password as string);
    const rawToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    let createdUserId = 0;
    try {
      const tx = db.transaction(() => {
        const adminCount = (
          db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin')").get() as {cnt: number}
        ).cnt;
        const lockFlag = db
          .prepare("SELECT value FROM app_settings WHERE key = 'initial_admin_bootstrapped'")
          .get() as {value: string} | undefined;
        if (adminCount > 0 || lockFlag?.value === '1') {
          throw new Error('ADMIN_EXISTS');
        }
        const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail) as {id: number} | undefined;
        if (existing) {
          throw new Error('EMAIL_EXISTS');
        }

        const info = db
          .prepare(
            `INSERT INTO users (email, full_name, password_hash, role, is_active)
             VALUES (?, ?, ?, 'super_admin', 1)`
          )
          .run(cleanEmail, full_name.trim(), passwordHash);

        createdUserId = Number(info.lastInsertRowid);

        db.prepare(
          `INSERT INTO app_settings (key, value, updated_at)
           VALUES ('initial_admin_bootstrapped', '1', datetime('now'))
           ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
        ).run();

        db.prepare(
          `INSERT INTO sessions (token_hash, user_id, expires_at, ip_address, user_agent)
           VALUES (?, ?, ?, ?, ?)`
        ).run(hashToken(rawToken), createdUserId, expiresAt, req.ip || '', req.get('user-agent') || '');

        logActivity(db, {
          actorUserId: createdUserId,
          actorEmail: cleanEmail,
          actorRole: 'super_admin',
          action: 'ADMIN_BOOTSTRAP',
          targetType: 'user',
          targetId: createdUserId,
          details: 'Initial super administrator account configured.',
          ipAddress: req.ip || '',
        });
      }).immediate;
      tx();
    } catch (err) {
      if (err instanceof Error && err.message === 'ADMIN_EXISTS') {
        return res.status(403).json({error: 'Administrator account already exists. Initial bootstrap is disabled.'});
      }
      if ((err instanceof Error && err.message === 'EMAIL_EXISTS') || isUniqueConstraintError(err)) {
        return res.status(409).json({error: 'An account with this email address already exists.'});
      }
      throw err;
    }

    setSessionCookie(req, res, rawToken);

    return res.status(201).json({
      sessionToken: rawToken,
      user: {
        id: createdUserId,
        email: cleanEmail,
        full_name: full_name.trim(),
        role: 'super_admin',
        assigned_school_id: null,
        mfa_enabled: false,
      },
    });
  });

  router.post('/login', authLimiter, (req, res) => {
    const {email, password, mfaCode} = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({error: 'Email and password are required.'});
    }

    const user = db
      .prepare(
        `SELECT id, email, full_name, password_hash, role, assigned_school_id, is_active, mfa_enabled, mfa_secret
         FROM users WHERE email = ?`
      )
      .get(email.trim().toLowerCase()) as
      | {
          id: number;
          email: string;
          full_name: string;
          password_hash: string;
          role: UserRole;
          assigned_school_id: number | null;
          is_active: number;
          mfa_enabled: number;
          mfa_secret: string | null;
        }
      | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({error: 'Invalid email or password.'});
    }
    if (!user.is_active) {
      return res.status(403).json({error: 'This account has been deactivated. Contact an administrator.'});
    }

    if (user.mfa_enabled) {
      if (!user.mfa_secret) {
        return res.status(503).json({
          error: 'Two-factor authentication configuration is incomplete for this account. Contact an administrator.',
        });
      }
      let decryptedSecret: {secret: string; wasPlaintext: boolean};
      try {
        decryptedSecret = decryptMfaSecret(user.mfa_secret);
      } catch (err) {
        if (err instanceof MfaEncryptionError) {
          return res.status(503).json({
            error:
              'Two-factor authentication cannot be verified because server MFA encryption configuration is unavailable or the stored secret could not be decrypted.',
          });
        }
        throw err;
      }

      if (decryptedSecret.wasPlaintext) {
        const encryptedNow = encryptMfaSecret(decryptedSecret.secret);
        db.prepare('UPDATE users SET mfa_secret = ? WHERE id = ?').run(encryptedNow, user.id);
      }

      if (typeof mfaCode !== 'string' || !mfaCode.trim()) {
        return res.status(200).json({mfaRequired: true});
      }
      if (!verifyTotpCode(decryptedSecret.secret, mfaCode)) {
        return res.status(401).json({error: 'Invalid 6-digit MFA verification code.', mfaRequired: true});
      }
    }

    const rawToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO sessions (token_hash, user_id, expires_at, ip_address, user_agent)
         VALUES (?, ?, ?, ?, ?)`
      ).run(hashToken(rawToken), user.id, expiresAt, req.ip || '', req.get('user-agent') || '');
      db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(user.id);
      logActivity(db, {
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'LOGIN',
        targetType: 'session',
        targetId: user.id,
        ipAddress: req.ip || '',
      });
    });
    tx();

    setSessionCookie(req, res, rawToken);

    return res.json({
      sessionToken: rawToken,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        assigned_school_id: user.assigned_school_id,
        mfa_enabled: Boolean(user.mfa_enabled),
      },
    });
  });

  router.post('/logout', (req, res) => {
    const cookieToken = req.cookies?.shs_session as string | undefined;
    const bearerToken = extractBearerToken(req);
    for (const token of new Set([cookieToken, bearerToken].filter((t): t is string => Boolean(t)))) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    }
    if (req.user) {
      logActivity(db, {
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorRole: req.user.role,
        action: 'LOGOUT',
        targetType: 'session',
        targetId: req.user.id,
        ipAddress: req.ip || '',
      });
    }
    clearSessionCookie(req, res);
    res.json({ok: true});
  });

  router.post('/change-password', requireAuth, authLimiter, (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const {currentPassword, newPassword} = req.body || {};
    if (typeof currentPassword !== 'string' || !currentPassword) {
      return res.status(400).json({error: 'Current password is required.'});
    }
    const pwdErr = validateNewPassword(newPassword, req.user.email);
    if (pwdErr) {
      return res.status(400).json({error: pwdErr});
    }
    if (newPassword === currentPassword) {
      return res.status(400).json({error: 'New password must be different from your current password.'});
    }

    const row = db
      .prepare('SELECT id, email, role, password_hash, is_active FROM users WHERE id = ?')
      .get(req.user.id) as
      | {id: number; email: string; role: UserRole; password_hash: string; is_active: number}
      | undefined;

    if (!row || !row.is_active) {
      return res.status(403).json({error: 'Account is not active.'});
    }
    if (!verifyPassword(currentPassword, row.password_hash)) {
      return res.status(401).json({error: 'Current password is incorrect.'});
    }

    const activeTokenHashes = Array.from(
      new Set(
        [req.cookies?.shs_session as string | undefined, extractBearerToken(req)]
          .filter((t): t is string => Boolean(t))
          .map((t) => hashToken(t))
      )
    );

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE users
         SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, reset_attempts = 0, updated_at = datetime('now')
         WHERE id = ?`
      ).run(hashPassword(newPassword as string), row.id);

      if (activeTokenHashes.length === 1) {
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(row.id, activeTokenHashes[0]);
      } else if (activeTokenHashes.length === 2) {
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash NOT IN (?, ?)').run(
          row.id,
          activeTokenHashes[0],
          activeTokenHashes[1]
        );
      }

      logActivity(db, {
        actorUserId: row.id,
        actorEmail: row.email,
        actorRole: row.role,
        action: 'CHANGE_PASSWORD',
        targetType: 'user',
        targetId: row.id,
        ipAddress: req.ip || '',
      });
    });
    tx();

    return res.json({ok: true, message: 'Password updated successfully.'});
  });

  // Password Reset Request: sends via configured SMTP or guides user to safe Admin-Assisted Recovery.
  // NEVER logs plaintext reset tokens to server logs or returns them in public responses.
  router.post('/password-reset-request', resetLimiter, async (req, res) => {
    const {email} = req.body || {};
    if (!isValidEmail(email)) {
      return res.status(400).json({error: 'Valid email address is required.'});
    }
    const cleanEmail = email.trim().toLowerCase();
    const emailEnabled = isEmailConfigured();

    if (!emailEnabled) {
      return res.json({
        ok: true,
        deliveryMode: 'admin-assisted',
        emailSent: false,
        message:
          'Automated email delivery is not configured on this server. To protect account security, reset codes are never written to logs. Contact a system administrator to generate a time-limited reset code, or reach support on +233544660316 / megaprophetgyan@gmail.com. If you already received a code from an administrator, enter it below.',
      });
    }

    const uniformSuccessResponse = {
      ok: true,
      deliveryMode: 'email',
      message:
        'If an active account matches that email address, a single-use password reset code (valid for 30 minutes) has been sent to your inbox.',
    };

    const user = db
      .prepare('SELECT id, email, full_name FROM users WHERE email = ? AND is_active = 1')
      .get(cleanEmail) as {id: number; email: string; full_name: string} | undefined;

    if (!user) {
      const smtpCheck = await verifySmtpConnection();
      if (!smtpCheck.connected) {
        return res.status(502).json({
          ok: false,
          deliveryMode: 'email',
          emailSent: false,
          error:
            'Configured SMTP email service could not be reached. Please contact an administrator for an assisted reset code.',
        });
      }
      return res.json(uniformSuccessResponse);
    }

    const resetToken = generateOpaqueToken().slice(0, 12).toUpperCase();
    const resetHash = hashToken(resetToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    db.prepare(
      'UPDATE users SET reset_token_hash = ?, reset_expires_at = ?, reset_attempts = 0 WHERE id = ?'
    ).run(resetHash, expiresAt, user.id);

    const mailResult = await sendPasswordResetEmail({
      to: user.email,
      fullName: user.full_name,
      resetCode: resetToken,
      expiresMinutes: 30,
    });

    logActivity(db, {
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: 'system',
      action: mailResult.sent ? 'PASSWORD_RESET_EMAIL_SENT' : 'PASSWORD_RESET_EMAIL_FAILED',
      targetType: 'user',
      targetId: user.id,
      details: mailResult.sent
        ? 'Time-limited reset code dispatched via configured SMTP.'
        : 'SMTP dispatch failed; no email delivery claimed.',
      ipAddress: req.ip || '',
    });

    if (!mailResult.sent) {
      db.prepare('UPDATE users SET reset_token_hash = NULL, reset_expires_at = NULL, reset_attempts = 0 WHERE id = ?').run(
        user.id
      );
      return res.status(502).json({
        ok: false,
        deliveryMode: 'email',
        emailSent: false,
        error:
          mailResult.reason ||
          'Email delivery failed via configured SMTP server. Contact an administrator for an assisted reset code.',
      });
    }

    return res.json(uniformSuccessResponse);
  });

  router.post('/password-reset-confirm', resetLimiter, (req, res) => {
    const {email, resetCode, newPassword} = req.body || {};
    if (typeof email !== 'string' || typeof resetCode !== 'string') {
      return res.status(400).json({error: 'Email and reset code are required.'});
    }
    const cleanEmail = email.trim().toLowerCase();
    const pwdErr = validateNewPassword(newPassword, cleanEmail);
    if (pwdErr) {
      return res.status(400).json({error: pwdErr});
    }

    const normalizedResetCode = resetCode.replace(/[\s-]+/g, '').toUpperCase();
    if (!normalizedResetCode) {
      return res.status(400).json({error: 'Reset code is required.'});
    }

    const user = db
      .prepare(
        'SELECT id, email, role, reset_token_hash, reset_expires_at, reset_attempts FROM users WHERE email = ? AND is_active = 1'
      )
      .get(cleanEmail) as
      | {
          id: number;
          email: string;
          role: UserRole;
          reset_token_hash: string | null;
          reset_expires_at: string | null;
          reset_attempts: number;
        }
      | undefined;

    if (!user || !user.reset_token_hash || !user.reset_expires_at) {
      return res.status(400).json({error: 'Invalid or expired reset code.'});
    }

    if (new Date(user.reset_expires_at).getTime() <= Date.now() || user.reset_attempts >= 5) {
      db.prepare('UPDATE users SET reset_token_hash = NULL, reset_expires_at = NULL, reset_attempts = 0 WHERE id = ?').run(
        user.id
      );
      return res.status(400).json({error: 'Reset code has expired or exceeded maximum attempts. Request a new code.'});
    }

    const candidateHash = hashToken(normalizedResetCode);
    if (!safeCompareStrings(candidateHash, user.reset_token_hash)) {
      const nextAttempts = user.reset_attempts + 1;
      if (nextAttempts >= 5) {
        db.prepare(
          'UPDATE users SET reset_token_hash = NULL, reset_expires_at = NULL, reset_attempts = 0 WHERE id = ?'
        ).run(user.id);
      } else {
        db.prepare('UPDATE users SET reset_attempts = ? WHERE id = ?').run(nextAttempts, user.id);
      }
      return res.status(400).json({error: 'Invalid or expired reset code.'});
    }

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE users
         SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, reset_attempts = 0, updated_at = datetime('now')
         WHERE id = ?`
      ).run(hashPassword(newPassword as string), user.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
      logActivity(db, {
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'PASSWORD_RESET_COMPLETE',
        targetType: 'user',
        targetId: user.id,
        ipAddress: req.ip || '',
      });
    });
    tx();

    return res.json({ok: true, message: 'Password updated successfully. Please sign in with your new password.'});
  });

  // MFA Setup (stages encrypted pending secret without clearing active MFA until verified)
  router.post('/mfa/setup', requireAuth, authLimiter, (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const {currentPassword} = req.body || {};
    const suppliedMfaCode = req.body?.currentMfaCode ?? req.body?.mfaCode ?? req.body?.code;

    if (typeof currentPassword !== 'string' || !currentPassword) {
      return res.status(401).json({error: 'Your current password is required to configure two-factor authentication.'});
    }

    const row = db
      .prepare('SELECT id, email, role, password_hash, is_active, mfa_enabled, mfa_secret FROM users WHERE id = ?')
      .get(req.user.id) as
      | {
          id: number;
          email: string;
          role: UserRole;
          password_hash: string;
          is_active: number;
          mfa_enabled: number;
          mfa_secret: string | null;
        }
      | undefined;

    if (!row || !row.is_active) {
      return res.status(403).json({error: 'Account is not active.'});
    }
    if (!verifyPassword(currentPassword, row.password_hash)) {
      return res.status(401).json({error: 'Current password is incorrect.'});
    }

    if (row.mfa_enabled) {
      if (!row.mfa_secret) {
        return res.status(503).json({error: 'Existing MFA configuration could not be verified.'});
      }
      let decryptedActive: {secret: string; wasPlaintext: boolean};
      try {
        decryptedActive = decryptMfaSecret(row.mfa_secret);
      } catch (err) {
        if (err instanceof MfaEncryptionError) {
          return res.status(503).json({
            error:
              'MFA encryption key is not configured or cannot decrypt the active secret. Setup cannot proceed safely.',
          });
        }
        throw err;
      }
      if (typeof suppliedMfaCode !== 'string' || !verifyTotpCode(decryptedActive.secret, suppliedMfaCode)) {
        return res.status(401).json({
          error: 'Enter your current 6-digit authenticator code before generating a replacement MFA secret.',
        });
      }
    }

    const secret = generateTotpSecret();
    let encryptedPending: string;
    try {
      encryptedPending = encryptMfaSecret(secret);
    } catch (err) {
      if (err instanceof MfaEncryptionError) {
        return res.status(503).json({
          error:
            'MFA encryption is not configured on this server (MFA_ENCRYPTION_KEY). Two-factor authentication setup is unavailable.',
        });
      }
      throw err;
    }

    db.prepare("UPDATE users SET mfa_pending_secret = ?, updated_at = datetime('now') WHERE id = ?").run(
      encryptedPending,
      row.id
    );
    logActivity(db, {
      actorUserId: row.id,
      actorEmail: row.email,
      actorRole: row.role,
      action: 'MFA_SETUP_INITIATED',
      targetType: 'user',
      targetId: row.id,
      ipAddress: req.ip || '',
    });

    const otpauthUrl = `otpauth://totp/EduTrust%20Ghana:${encodeURIComponent(row.email)}?secret=${secret}&issuer=EduTrust%20Ghana`;
    return res.json({secret, otpauthUrl});
  });

  router.post('/mfa/enable', requireAuth, authLimiter, (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const {code} = req.body || {};
    const row = db
      .prepare('SELECT id, email, role, is_active, mfa_pending_secret FROM users WHERE id = ?')
      .get(req.user.id) as
      | {id: number; email: string; role: UserRole; is_active: number; mfa_pending_secret: string | null}
      | undefined;

    if (!row || !row.is_active) {
      return res.status(403).json({error: 'Account is not active.'});
    }
    if (!row.mfa_pending_secret) {
      return res.status(400).json({error: 'Start MFA setup first to generate an authenticator secret.'});
    }

    let decryptedPending: {secret: string; wasPlaintext: boolean};
    try {
      decryptedPending = decryptMfaSecret(row.mfa_pending_secret);
    } catch (err) {
      if (err instanceof MfaEncryptionError) {
        return res.status(503).json({
          error:
            'MFA encryption key is unavailable or pending secret could not be decrypted. Please restart MFA setup.',
        });
      }
      throw err;
    }

    if (typeof code !== 'string' || !verifyTotpCode(decryptedPending.secret, code)) {
      return res.status(400).json({error: 'Invalid 6-digit authenticator code.'});
    }

    let finalStoredSecret: string;
    try {
      finalStoredSecret = decryptedPending.wasPlaintext
        ? encryptMfaSecret(decryptedPending.secret)
        : row.mfa_pending_secret;
    } catch (err) {
      if (err instanceof MfaEncryptionError) {
        return res.status(503).json({
          error: 'MFA encryption is not configured on this server (MFA_ENCRYPTION_KEY).',
        });
      }
      throw err;
    }

    const tx = db.transaction(() => {
      db.prepare(
        "UPDATE users SET mfa_secret = ?, mfa_pending_secret = NULL, mfa_enabled = 1, updated_at = datetime('now') WHERE id = ?"
      ).run(finalStoredSecret, row.id);
      logActivity(db, {
        actorUserId: row.id,
        actorEmail: row.email,
        actorRole: row.role,
        action: 'MFA_ENABLED',
        targetType: 'user',
        targetId: row.id,
        ipAddress: req.ip || '',
      });
    });
    tx();

    return res.json({ok: true, mfa_enabled: true});
  });

  router.post('/mfa/disable', requireAuth, authLimiter, (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const currentPassword = req.body?.currentPassword;
    const mfaCode = req.body?.mfaCode ?? req.body?.code;

    if (typeof currentPassword !== 'string' || !currentPassword) {
      return res.status(401).json({error: 'Your current password is required to disable two-factor authentication.'});
    }

    const row = db
      .prepare('SELECT id, email, role, password_hash, is_active, mfa_enabled, mfa_secret FROM users WHERE id = ?')
      .get(req.user.id) as
      | {
          id: number;
          email: string;
          role: UserRole;
          password_hash: string;
          is_active: number;
          mfa_enabled: number;
          mfa_secret: string | null;
        }
      | undefined;

    if (!row || !row.is_active) {
      return res.status(403).json({error: 'Account is not active.'});
    }
    if (!verifyPassword(currentPassword, row.password_hash)) {
      return res.status(401).json({error: 'Current password is incorrect.'});
    }

    if (row.mfa_enabled) {
      if (!row.mfa_secret) {
        return res.status(503).json({error: 'Stored MFA secret is unavailable.'});
      }
      let decrypted: {secret: string; wasPlaintext: boolean};
      try {
        decrypted = decryptMfaSecret(row.mfa_secret);
      } catch (err) {
        if (err instanceof MfaEncryptionError) {
          return res.status(503).json({
            error:
              'Two-factor authentication cannot be disabled because server MFA encryption configuration is unavailable or secret could not be decrypted.',
          });
        }
        throw err;
      }
      if (typeof mfaCode !== 'string' || !verifyTotpCode(decrypted.secret, mfaCode)) {
        return res.status(401).json({error: 'Valid 6-digit authenticator code is required to disable MFA.'});
      }
    }

    const tx = db.transaction(() => {
      db.prepare(
        "UPDATE users SET mfa_enabled = 0, mfa_secret = NULL, mfa_pending_secret = NULL, updated_at = datetime('now') WHERE id = ?"
      ).run(row.id);
      logActivity(db, {
        actorUserId: row.id,
        actorEmail: row.email,
        actorRole: row.role,
        action: 'MFA_DISABLED',
        targetType: 'user',
        targetId: row.id,
        ipAddress: req.ip || '',
      });
    });
    tx();

    return res.json({ok: true, mfa_enabled: false});
  });

  router.delete('/account', requireAuth, authLimiter, (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const currentPassword = req.body?.currentPassword;
    const mfaCode = req.body?.mfaCode ?? req.body?.code;

    if (typeof currentPassword !== 'string' || !currentPassword) {
      return res.status(400).json({error: 'Current password is required to permanently delete your account.'});
    }

    const accountRow = db
      .prepare('SELECT id, email, role, password_hash, is_active, mfa_enabled, mfa_secret FROM users WHERE id = ?')
      .get(req.user.id) as
      | {
          id: number;
          email: string;
          role: UserRole;
          password_hash: string;
          is_active: number;
          mfa_enabled: number;
          mfa_secret: string | null;
        }
      | undefined;

    if (!accountRow || !accountRow.is_active) {
      return res.status(403).json({error: 'Account is not active.'});
    }
    if (!verifyPassword(currentPassword, accountRow.password_hash)) {
      return res.status(401).json({error: 'Current password is incorrect.'});
    }

    if (accountRow.mfa_enabled) {
      if (!accountRow.mfa_secret) {
        return res.status(503).json({error: 'Two-factor authentication state is incomplete on this account.'});
      }
      let decrypted: {secret: string; wasPlaintext: boolean};
      try {
        decrypted = decryptMfaSecret(accountRow.mfa_secret);
      } catch (err) {
        if (err instanceof MfaEncryptionError) {
          return res.status(503).json({
            error:
              'Account deletion cannot verify two-factor authentication because server MFA encryption is unavailable or secret could not be decrypted.',
          });
        }
        throw err;
      }
      if (typeof mfaCode !== 'string' || !verifyTotpCode(decrypted.secret, mfaCode)) {
        return res.status(401).json({
          error: 'Valid 6-digit authenticator code is required to delete an MFA-protected account.',
        });
      }
    }

    try {
      const tx = db.transaction(() => {
        if (accountRow.role === 'super_admin' && isProtectedSuperAdminEmail(accountRow.email)) {
          throw new Error('PROTECTED_SUPER_ADMIN');
        }
        if (accountRow.role === 'super_admin') {
          const otherSuperAdmins = (
            db
              .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'super_admin' AND is_active = 1 AND id != ?")
              .get(accountRow.id) as {cnt: number}
          ).cnt;
          if (otherSuperAdmins === 0) {
            throw new Error('SOLE_ADMIN');
          }
        }
        if (isAdminRole(accountRow.role)) {
          const otherAdmins = (
            db
              .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin') AND is_active = 1 AND id != ?")
              .get(accountRow.id) as {cnt: number}
          ).cnt;
          if (otherAdmins === 0) {
            throw new Error('SOLE_ADMIN');
          }
        }

        // Log audit record without foreign-key attachment so the audit trail survives user deletion
        logActivity(db, {
          actorUserId: null,
          actorEmail: accountRow.email,
          actorRole: accountRow.role,
          action: 'SELF_DELETE_ACCOUNT',
          targetType: 'user',
          targetId: accountRow.id,
          details: 'User confirmed account self-deletion; personal credentials and active sessions purged.',
          ipAddress: req.ip || '',
        });

        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(accountRow.id);
        db.prepare('DELETE FROM checklist_progress WHERE user_id = ?').run(accountRow.id);
        db.prepare('DELETE FROM users WHERE id = ?').run(accountRow.id);
      }).immediate;
      tx();
    } catch (err) {
      if (err instanceof Error && err.message === 'PROTECTED_SUPER_ADMIN') {
        return res
          .status(403)
          .json({error: 'The primary protected Super Administrator account cannot be deleted.'});
      }
      if (err instanceof Error && err.message === 'SOLE_ADMIN') {
        return res
          .status(400)
          .json({error: 'Cannot delete the sole active administrator account. Assign another administrator first.'});
      }
      throw err;
    }

    clearSessionCookie(req, res);
    return res.json({ok: true});
  });

  // View privacy consent ledger & Act 843 subject rights requests for the signed-in user
  router.get('/consents', requireAuth, (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const consents = db
      .prepare(
        `SELECT id, consent_type, policy_version, granted, is_minor, guardian_name, guardian_contact, context, created_at
         FROM privacy_consents
         WHERE user_id = ?
         ORDER BY id DESC
         LIMIT 100`
      )
      .all(req.user.id);

    const privacyRequests = db
      .prepare(
        `SELECT id, request_code, request_type, details, is_minor_subject, status, due_date, resolution_notes, completed_at, created_at, updated_at
         FROM privacy_requests
         WHERE user_id = ?
         ORDER BY id DESC
         LIMIT 50`
      )
      .all(req.user.id);

    const profile = db
      .prepare(
        `SELECT age_bracket, is_minor, guardian_name, guardian_contact, guardian_relationship,
                guardian_consent_at, privacy_consent_version, privacy_consented_at,
                notify_admissions, notify_scholarships, notify_exams, notify_counselling, notify_learning
         FROM student_profiles
         WHERE user_id = ?`
      )
      .get(req.user.id);

    return res.json({
      policyVersion: CURRENT_POLICY_VERSION,
      profile: profile || null,
      consents,
      privacyRequests,
    });
  });

  // Record an audited privacy consent grant or withdrawal for the signed-in user
  router.put('/consents', requireAuth, (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const {consent_type, granted, context} = req.body || {};
    const ALLOWED_TYPES = new Set([
      'privacy_policy_reconsent',
      'minor_guardian_consent',
      'all_optional_notifications',
      'notifications_admissions',
      'notifications_scholarships',
      'notifications_exams',
      'notifications_counselling',
      'notifications_learning',
    ]);
    if (typeof consent_type !== 'string' || !ALLOWED_TYPES.has(consent_type)) {
      return res.status(400).json({error: 'Unsupported consent preference type.'});
    }
    if (typeof granted !== 'boolean') {
      return res.status(400).json({error: 'Boolean granted status is required.'});
    }
    if (consent_type === 'minor_guardian_consent' && granted) {
      return res.status(400).json({
        error:
          'Guardian consent cannot be self-granted here; it must be declared with guardian contact details and verified directly by a counsellor.',
      });
    }

    const flag = granted ? 1 : 0;
    const cleanContext =
      typeof context === 'string' && context.trim()
        ? context.trim().slice(0, 240)
        : granted
          ? `User granted ${consent_type}`
          : consent_type === 'minor_guardian_consent'
            ? 'Parent/Guardian consent withdrawn; active minor counselling sessions paused pending fresh guardian consent'
            : `User withdrew ${consent_type}`;

    let pausedMinorBookings = 0;

    const tx = db.transaction(() => {
      db.prepare('INSERT OR IGNORE INTO student_profiles (user_id) VALUES (?)').run(req.user!.id);

      if (consent_type === 'privacy_policy_reconsent' && granted) {
        db.prepare(
          `UPDATE student_profiles
           SET privacy_consent_version = ?, privacy_consented_at = datetime('now'), updated_at = datetime('now')
           WHERE user_id = ?`
        ).run(CURRENT_POLICY_VERSION, req.user!.id);
      } else if (consent_type === 'minor_guardian_consent' && !granted) {
        db.prepare(
          `UPDATE student_profiles
           SET guardian_consent_at = '', updated_at = datetime('now')
           WHERE user_id = ?`
        ).run(req.user!.id);

        const activeMinorBookings = db
          .prepare(
            `SELECT id, booking_ref, status, counsellor_id, availability_id, appointment_date, appointment_time, mode
             FROM counselling_bookings
             WHERE student_user_id = ? AND is_minor = 1 AND status IN ('Pending', 'Confirmed', 'Rescheduled')`
          )
          .all(req.user!.id) as Array<{
          id: number;
          booking_ref: string;
          status: string;
          counsellor_id: number | null;
          availability_id: number | null;
          appointment_date: string;
          appointment_time: string;
          mode: string;
        }>;

        for (const bk of activeMinorBookings) {
          db.prepare(
            `UPDATE counselling_bookings
             SET status = 'Pending',
                 guardian_consent_given = 0,
                 guardian_verified = 0,
                 guardian_verified_by = NULL,
                 guardian_verified_at = '',
                 guardian_verification_method = '',
                 guardian_verification_notes = '',
                 updated_at = datetime('now')
             WHERE id = ?`
          ).run(bk.id);

          recordBookingHistory(db, {
            bookingId: bk.id,
            bookingRef: bk.booking_ref,
            action: 'GUARDIAN_CONSENT_WITHDRAWN',
            previousStatus: bk.status,
            newStatus: 'Pending',
            previousCounsellorId: bk.counsellor_id,
            newCounsellorId: bk.counsellor_id,
            previousAvailabilityId: bk.availability_id,
            newAvailabilityId: bk.availability_id,
            previousDate: bk.appointment_date,
            previousTime: bk.appointment_time,
            newDate: bk.appointment_date,
            newTime: bk.appointment_time,
            mode: bk.mode,
            reason: cleanContext,
            actorType: 'client',
            actorUserId: req.user!.id,
            actorLabel: req.user!.full_name || req.user!.email,
          });
          pausedMinorBookings += 1;
        }
      } else if (consent_type === 'all_optional_notifications') {
        db.prepare(
          `UPDATE student_profiles
           SET notify_admissions = ?, notify_scholarships = ?, notify_exams = ?,
               notify_counselling = ?, notify_learning = ?, updated_at = datetime('now')
           WHERE user_id = ?`
        ).run(flag, flag, flag, flag, flag, req.user!.id);
      } else if (consent_type === 'notifications_admissions') {
        db.prepare("UPDATE student_profiles SET notify_admissions = ?, updated_at = datetime('now') WHERE user_id = ?").run(
          flag,
          req.user!.id
        );
      } else if (consent_type === 'notifications_scholarships') {
        db.prepare("UPDATE student_profiles SET notify_scholarships = ?, updated_at = datetime('now') WHERE user_id = ?").run(
          flag,
          req.user!.id
        );
      } else if (consent_type === 'notifications_exams') {
        db.prepare("UPDATE student_profiles SET notify_exams = ?, updated_at = datetime('now') WHERE user_id = ?").run(
          flag,
          req.user!.id
        );
      } else if (consent_type === 'notifications_counselling') {
        db.prepare("UPDATE student_profiles SET notify_counselling = ?, updated_at = datetime('now') WHERE user_id = ?").run(
          flag,
          req.user!.id
        );
      } else if (consent_type === 'notifications_learning') {
        db.prepare("UPDATE student_profiles SET notify_learning = ?, updated_at = datetime('now') WHERE user_id = ?").run(
          flag,
          req.user!.id
        );
      }

      const sp = db
        .prepare('SELECT is_minor, guardian_name, guardian_contact FROM student_profiles WHERE user_id = ?')
        .get(req.user!.id) as {is_minor: number; guardian_name: string; guardian_contact: string} | undefined;

      db.prepare(
        `INSERT INTO privacy_consents (
           user_id, subject_email, consent_type, policy_version, granted,
           is_minor, guardian_name, guardian_contact, context, ip_address
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        req.user!.id,
        req.user!.email,
        consent_type,
        CURRENT_POLICY_VERSION,
        flag,
        sp ? Number(sp.is_minor) : 0,
        sp?.guardian_name || '',
        sp?.guardian_contact || '',
        cleanContext,
        req.ip || ''
      );

      logActivity(db, {
        actorUserId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        action: granted ? 'PRIVACY_CONSENT_GRANTED' : 'PRIVACY_CONSENT_WITHDRAWN',
        targetType: 'privacy_consent',
        targetId: consent_type,
        details: pausedMinorBookings > 0 ? `${cleanContext} (paused ${pausedMinorBookings} booking(s))` : cleanContext,
        ipAddress: req.ip || '',
      });
    });
    tx();

    return res.json({ok: true, consent_type, granted, pausedMinorBookings, policyVersion: CURRENT_POLICY_VERSION});
  });

  // Act 843 portable personal data export (sanitized: excludes password_hash, MFA secrets, reset tokens, and private counsellor notes)
  router.get('/export-data', requireAuth, privacyLimiter, (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const uid = req.user.id;

    const account = db
      .prepare(
        `SELECT id, email, full_name, role, assigned_school_id, mfa_enabled, is_active, last_login_at, created_at, updated_at
         FROM users
         WHERE id = ?`
      )
      .get(uid);
    if (!account) return res.status(404).json({error: 'Account not found.'});

    const studentProfile = db.prepare('SELECT * FROM student_profiles WHERE user_id = ?').get(uid) || null;
    const privacyConsents = db
      .prepare(
        `SELECT id, consent_type, policy_version, granted, is_minor, guardian_name, guardian_contact, context, created_at
         FROM privacy_consents
         WHERE user_id = ?
         ORDER BY id DESC`
      )
      .all(uid);
    const privacyRequests = db
      .prepare(
        `SELECT id, request_code, request_type, details, is_minor_subject, guardian_name, guardian_contact,
                status, identity_verified, verification_method, due_date, resolution_notes, completed_at, created_at, updated_at
         FROM privacy_requests
         WHERE user_id = ?
         ORDER BY id DESC`
      )
      .all(uid);
    const savedItems = db
      .prepare('SELECT id, item_type, item_id, created_at FROM student_saved_items WHERE user_id = ? ORDER BY id DESC')
      .all(uid);
    const savedCareers = db
      .prepare('SELECT id, career_id, created_at FROM student_saved_careers WHERE user_id = ? ORDER BY id DESC')
      .all(uid);
    const careerAssessments = db
      .prepare('SELECT id, education_level, answers_json, profile_summary_json, recommendations_json, created_at FROM student_career_assessments WHERE user_id = ? ORDER BY id DESC')
      .all(uid);
    const examProgress = db
      .prepare('SELECT completed_tasks_json, practice_results_json, updated_at FROM student_exam_progress WHERE user_id = ?')
      .get(uid) || null;
    const checklistProgress = db
      .prepare(
        'SELECT id, school_id, active_prospectus_id, boarding_mode, selected_school_use_group, checked_items_json, updated_at FROM checklist_progress WHERE user_id = ?'
      )
      .all(uid);
    const counsellingBookings = db
      .prepare(
        `SELECT id, booking_ref, category, counsellor_id, appointment_date, appointment_time, mode,
                client_name, client_role, is_minor, guardian_consent_given, guardian_name, guardian_phone,
                guardian_verified, guardian_verification_method, guardian_verified_at, contact_phone, contact_email, topic_summary,
                status, counsellor_response, reschedule_reason, created_at, updated_at
         FROM counselling_bookings
         WHERE student_user_id = ?
         ORDER BY id DESC`
      )
      .all(uid);
    const supportRequests = db
      .prepare(
        `SELECT id, ticket_code, category, subject, message, status, priority, admin_response, created_at, updated_at
         FROM support_requests
         WHERE user_id = ?
         ORDER BY id DESC`
      )
      .all(uid);

    logActivity(db, {
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'EXPORT_PERSONAL_DATA',
      targetType: 'user',
      targetId: req.user.id,
      details: 'User exported personal data package (JSON).',
      ipAddress: req.ip || '',
    });

    res.setHeader('Content-Disposition', 'attachment; filename="edutrust-ghana-personal-data.json"');
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      exportedAt: new Date().toISOString(),
      policyVersion: CURRENT_POLICY_VERSION,
      notice:
        'Export generated by EduTrust Ghana technical data-subject export controls. Excludes internal authentication secrets and confidential practitioner safeguarding/session notes.',
      account,
      studentProfile,
      privacyConsents,
      privacyRequests,
      savedItems,
      savedCareers,
      careerAssessments,
      examProgress,
      checklistProgress,
      counsellingBookings,
      supportRequests,
    });
  });

  return router;
}
