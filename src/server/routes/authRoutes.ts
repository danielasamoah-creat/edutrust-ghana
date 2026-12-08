import {Router} from 'express';
import type Database from 'better-sqlite3';
import {
  clearSessionCookie,
  createRateLimiter,
  extractBearerToken,
  generateOpaqueToken,
  generateTotpSecret,
  hashPassword,
  hashToken,
  isAdminRole,
  isProtectedSuperAdminEmail,
  logActivity,
  requireAuth,
  safeCompareStrings,
  setSessionCookie,
  type UserRole,
  verifyPassword,
  verifyTotpCode,
} from '../security.ts';
import {isEmailConfigured, sendPasswordResetEmail, verifySmtpConnection} from '../email.ts';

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

  router.get('/me', (req, res) => {
    const adminCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin') AND is_active = 1").get() as {
        cnt: number;
      }
    ).cnt;
    res.json({
      user: req.user || null,
      bootstrapRequired: adminCount === 0,
      emailResetAvailable: isEmailConfigured(),
    });
  });

  // Public self-registration — strictly assigns the ordinary 'public_user' role.
  // Never accepts a client-supplied role and never registers the reserved Super Admin email.
  router.post('/register', authLimiter, (req, res) => {
    const {email, full_name, password, education_level, region, target_exam} = req.body || {};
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

    if (isProtectedSuperAdminEmail(cleanEmail)) {
      const adminCount = (
        db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin')").get() as {cnt: number}
      ).cnt;
      return res.status(403).json({
        error:
          adminCount === 0
            ? 'This email address is reserved for the Super Administrator account. Use First-Time Admin Setup to configure it.'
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
          `INSERT INTO student_profiles (user_id, education_level, region, target_exam)
           VALUES (?, ?, ?, ?)`
        ).run(createdUserId, safeEducationLevel, safeRegion, safeTargetExam);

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
          details: 'Public user account created.',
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

  // Secure first-time super administrator setup (atomically locks once any admin exists)
  router.post('/bootstrap-admin', authLimiter, (req, res) => {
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
        if (adminCount > 0) {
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
      });
      tx();
    } catch (err) {
      if (err instanceof Error && err.message === 'ADMIN_EXISTS') {
        return res.status(403).json({error: 'Administrator account already exists. Please sign in.'});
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

    if (user.mfa_enabled && user.mfa_secret) {
      if (typeof mfaCode !== 'string' || !mfaCode.trim()) {
        return res.status(200).json({mfaRequired: true});
      }
      if (!verifyTotpCode(user.mfa_secret, mfaCode)) {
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

  // MFA Setup for Staff
  router.post('/mfa/setup', requireAuth, (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const secret = generateTotpSecret();
    db.prepare('UPDATE users SET mfa_secret = ?, mfa_enabled = 0 WHERE id = ?').run(secret, req.user.id);
    const otpauthUrl = `otpauth://totp/EduTrust%20Ghana:${encodeURIComponent(req.user.email)}?secret=${secret}&issuer=EduTrust%20Ghana`;
    res.json({secret, otpauthUrl});
  });

  router.post('/mfa/enable', requireAuth, authLimiter, (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const {code} = req.body || {};
    const row = db.prepare('SELECT mfa_secret FROM users WHERE id = ?').get(req.user.id) as
      | {mfa_secret: string | null}
      | undefined;
    if (!row?.mfa_secret || typeof code !== 'string' || !verifyTotpCode(row.mfa_secret, code)) {
      return res.status(400).json({error: 'Invalid 6-digit authenticator code.'});
    }
    db.prepare("UPDATE users SET mfa_enabled = 1, updated_at = datetime('now') WHERE id = ?").run(req.user.id);
    logActivity(db, {
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'MFA_ENABLED',
      targetType: 'user',
      targetId: req.user.id,
      ipAddress: req.ip || '',
    });
    res.json({ok: true, mfa_enabled: true});
  });

  router.post('/mfa/disable', requireAuth, (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    db.prepare("UPDATE users SET mfa_enabled = 0, mfa_secret = NULL, updated_at = datetime('now') WHERE id = ?").run(
      req.user.id
    );
    logActivity(db, {
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'MFA_DISABLED',
      targetType: 'user',
      targetId: req.user.id,
      ipAddress: req.ip || '',
    });
    res.json({ok: true, mfa_enabled: false});
  });

  router.delete('/account', requireAuth, (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const currentUser = req.user;

    try {
      const tx = db.transaction(() => {
        if (currentUser.role === 'super_admin' && isProtectedSuperAdminEmail(currentUser.email)) {
          throw new Error('PROTECTED_SUPER_ADMIN');
        }
        if (currentUser.role === 'super_admin') {
          const otherSuperAdmins = (
            db
              .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'super_admin' AND is_active = 1 AND id != ?")
              .get(currentUser.id) as {cnt: number}
          ).cnt;
          if (otherSuperAdmins === 0) {
            throw new Error('SOLE_ADMIN');
          }
        }
        if (isAdminRole(currentUser.role)) {
          const otherAdmins = (
            db
              .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin') AND is_active = 1 AND id != ?")
              .get(currentUser.id) as {cnt: number}
          ).cnt;
          if (otherAdmins === 0) {
            throw new Error('SOLE_ADMIN');
          }
        }
        logActivity(db, {
          actorUserId: null,
          actorEmail: currentUser.email,
          actorRole: currentUser.role,
          action: 'SELF_DELETE_ACCOUNT',
          targetType: 'user',
          targetId: currentUser.id,
          ipAddress: req.ip || '',
        });
        db.prepare('DELETE FROM users WHERE id = ?').run(currentUser.id);
      });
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
    res.json({ok: true});
  });

  return router;
}
