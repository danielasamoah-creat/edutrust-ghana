import {Router} from 'express';
import type Database from 'better-sqlite3';
import {
  getAccraNow,
  isAccraDateTimeInPast,
  isAdminRole,
  logActivity,
  parseJsonSafe,
  requireAuth,
  requireRole,
} from '../security.ts';
import {recordBookingHistory} from '../db.ts';
import {GUARDIAN_VERIFICATION_METHODS} from '../../types.ts';

const ALLOWED_GUARDIAN_METHODS = new Set<string>(GUARDIAN_VERIFICATION_METHODS);

export function createCounsellorRouter(db: Database.Database): Router {
  const router = Router();
  router.use(requireAuth);
  router.use(requireRole('counsellor', 'admin', 'super_admin'));

  const getCounsellorForUser = (userId: number) => {
    return db
      .prepare('SELECT * FROM counsellors WHERE user_id = ?')
      .get(userId) as Record<string, unknown> | undefined;
  };

  router.get('/profile', (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const profile = getCounsellorForUser(req.user.id);
    if (!profile) {
      return res.json({
        profile: null,
        message: 'No counsellor profile is registered yet. Complete your profile or contact an administrator to approve your counsellor account.',
      });
    }
    return res.json({
      profile: {
        ...profile,
        specialties: parseJsonSafe<string[]>(profile.specialties_json as string, []),
        categories: parseJsonSafe<string[]>(profile.categories_json as string, []),
        modes: parseJsonSafe<string[]>(profile.modes_json as string, ['Telephone', 'Online']),
      },
    });
  });

  router.put('/profile', (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const {display_name, title_credentials, specialties, categories, bio, modes} = req.body || {};
    const name = typeof display_name === 'string' && display_name.trim() ? display_name.trim() : req.user.full_name;
    const creds = typeof title_credentials === 'string' ? title_credentials.trim().slice(0, 140) : '';
    const cleanSpecs = Array.isArray(specialties) ? specialties.map(String).filter(Boolean) : [];
    const cleanCats = Array.isArray(categories) ? categories.map(String).filter(Boolean) : [];
    const cleanBio = typeof bio === 'string' ? bio.trim().slice(0, 1200) : '';
    const cleanModes = Array.isArray(modes)
      ? modes.filter((m) => m === 'Telephone' || m === 'Online')
      : ['Telephone', 'Online'];

    const existing = getCounsellorForUser(req.user.id);
    if (existing) {
      db.prepare(
        `UPDATE counsellors SET
          display_name = ?,
          title_credentials = ?,
          specialties_json = ?,
          categories_json = ?,
          bio = ?,
          modes_json = ?,
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        name,
        creds,
        JSON.stringify(cleanSpecs),
        JSON.stringify(cleanCats),
        cleanBio,
        JSON.stringify(cleanModes.length > 0 ? cleanModes : ['Telephone', 'Online']),
        existing.id
      );
    } else {
      const initialStatus = isAdminRole(req.user.role) ? 'Approved' : 'Pending';
      db.prepare(
        `INSERT INTO counsellors (
          user_id, display_name, title_credentials, specialties_json, categories_json, bio, modes_json, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        req.user.id,
        name,
        creds,
        JSON.stringify(cleanSpecs),
        JSON.stringify(cleanCats),
        cleanBio,
        JSON.stringify(cleanModes.length > 0 ? cleanModes : ['Telephone', 'Online']),
        initialStatus
      );
    }

    logActivity(db, {
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'UPDATE_COUNSELLOR_PROFILE',
      targetType: 'counsellor',
      targetId: req.user.id,
      ipAddress: req.ip || '',
    });

    const updated = getCounsellorForUser(req.user.id)!;
    return res.json({
      ok: true,
      profile: {
        ...updated,
        specialties: parseJsonSafe<string[]>(updated.specialties_json as string, []),
        categories: parseJsonSafe<string[]>(updated.categories_json as string, []),
        modes: parseJsonSafe<string[]>(updated.modes_json as string, ['Telephone', 'Online']),
      },
    });
  });

  router.get('/availability', (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const profile = getCounsellorForUser(req.user.id);
    if (!profile) return res.json({slots: []});
    const slots = db
      .prepare('SELECT * FROM counsellor_availability WHERE counsellor_id = ? ORDER BY available_date ASC, start_time ASC')
      .all(profile.id);
    return res.json({slots});
  });

  router.post('/availability', (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const profile = getCounsellorForUser(req.user.id);
    if (!profile) {
      return res.status(400).json({error: 'Save your counsellor profile first before publishing availability slots.'});
    }
    const {available_date, start_time, end_time, mode} = req.body || {};
    if (
      typeof available_date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(available_date) ||
      typeof start_time !== 'string' ||
      !/^\d{2}:\d{2}$/.test(start_time) ||
      typeof end_time !== 'string' ||
      !/^\d{2}:\d{2}$/.test(end_time)
    ) {
      return res.status(400).json({error: 'Valid date (YYYY-MM-DD), start time (HH:MM), and end time (HH:MM) are required.'});
    }
    if (start_time >= end_time) {
      return res.status(400).json({error: 'End time must be after start time.'});
    }
    if (isAccraDateTimeInPast(available_date, start_time)) {
      return res.status(400).json({
        error: 'Availability slot date and start time must be in the future (Ghana local time, Africa/Accra).',
      });
    }
    const safeMode = ['Telephone', 'Online', 'Both'].includes(mode) ? mode : 'Both';
    const existing = db
      .prepare('SELECT id FROM counsellor_availability WHERE counsellor_id = ? AND available_date = ? AND start_time = ?')
      .get(profile.id, available_date, start_time);
    if (existing) {
      return res.status(409).json({error: 'An availability slot already exists at that date and start time.'});
    }

    const info = db
      .prepare(
        `INSERT INTO counsellor_availability (counsellor_id, available_date, start_time, end_time, mode, is_active)
         VALUES (?, ?, ?, ?, ?, 1)`
      )
      .run(profile.id, available_date, start_time, end_time, safeMode);

    return res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.delete('/availability/:id', (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const slotId = Number(req.params.id);
    if (!Number.isInteger(slotId)) return res.status(400).json({error: 'Invalid slot ID.'});
    const profile = getCounsellorForUser(req.user.id);
    if (!profile) return res.status(404).json({error: 'Counsellor profile not found.'});

    const activeBooking = db
      .prepare(
        "SELECT id FROM counselling_bookings WHERE availability_id = ? AND status NOT IN ('Cancelled', 'Declined')"
      )
      .get(slotId);
    if (activeBooking) {
      return res.status(409).json({
        error: 'Cannot remove an availability slot linked to an active booking. Decline or reschedule the booking first.',
      });
    }

    const info = db
      .prepare('DELETE FROM counsellor_availability WHERE id = ? AND counsellor_id = ?')
      .run(slotId, profile.id);
    if (info.changes === 0) return res.status(404).json({error: 'Availability slot not found.'});
    return res.json({ok: true});
  });

  router.get('/bookings', (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const profile = getCounsellorForUser(req.user.id);
    if (!profile) return res.json({bookings: [], profileStatus: 'Missing'});
    const rows = db
      .prepare(
        `SELECT * FROM counselling_bookings
         WHERE counsellor_id = ?
         ORDER BY appointment_date DESC, appointment_time ASC, id DESC`
      )
      .all(profile.id) as Array<Record<string, unknown>>;

    const bookings = rows.map((b) => ({
      ...b,
      history: db
        .prepare(
          `SELECT id, action, previous_status, new_status, previous_date, previous_time,
                  new_date, new_time, mode, reason, actor_type, created_at
           FROM counselling_booking_history
           WHERE booking_id = ?
           ORDER BY id DESC`
        )
        .all(b.id),
    }));
    return res.json({bookings, profileStatus: String(profile.status || 'Pending'), accraNow: getAccraNow()});
  });

  router.patch('/bookings/:id', (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid booking ID.'});
    const profile = getCounsellorForUser(req.user.id);
    if (!profile) return res.status(403).json({error: 'Counsellor profile required.'});
    if (profile.status !== 'Approved') {
      return res.status(403).json({error: 'Your counsellor account must be Approved by an administrator before managing bookings.'});
    }

    const booking = db
      .prepare('SELECT * FROM counselling_bookings WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!booking) return res.status(404).json({error: 'Booking not found.'});
    if (Number(booking.counsellor_id) !== Number(profile.id)) {
      return res.status(403).json({error: 'Access denied: booking belongs to another counsellor.'});
    }

    const {
      status,
      availability_id,
      appointment_date,
      appointment_time,
      mode,
      private_notes,
      counsellor_response,
      reschedule_reason,
      guardian_verified,
      guardian_verification_method,
      guardian_verification_notes,
      safeguarding_flag,
      safeguarding_notes,
    } = req.body || {};
    const allowedStatuses = ['Pending', 'Confirmed', 'Rescheduled', 'Completed', 'Cancelled', 'Declined'];
    const currentStatus = String(booking.status);
    const nextStatus = typeof status === 'string' && allowedStatuses.includes(status) ? status : currentStatus;
    const requestedSlotId = availability_id !== undefined && availability_id !== null && availability_id !== ''
      ? Number(availability_id)
      : null;
    if (requestedSlotId !== null && (!Number.isInteger(requestedSlotId) || requestedSlotId <= 0)) {
      return res.status(400).json({error: 'Invalid availability slot selection.'});
    }

    let nextDate =
      typeof appointment_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(appointment_date)
        ? appointment_date
        : String(booking.appointment_date);
    let nextTime =
      typeof appointment_time === 'string' && /^\d{2}:\d{2}$/.test(appointment_time)
        ? appointment_time
        : String(booking.appointment_time);

    if (requestedSlotId !== null) {
      const slotRow = db
        .prepare('SELECT available_date, start_time FROM counsellor_availability WHERE id = ? AND counsellor_id = ? AND is_active = 1')
        .get(requestedSlotId, profile.id) as {available_date: string; start_time: string} | undefined;
      if (!slotRow) {
        return res.status(400).json({error: 'Selected availability slot does not belong to you or is inactive.'});
      }
      if (!appointment_date) nextDate = slotRow.available_date;
      if (!appointment_time) nextTime = slotRow.start_time;
    }

    const nextMode = mode === 'Telephone' || mode === 'Online' ? mode : String(booking.mode);
    const scheduleChanged =
      nextDate !== String(booking.appointment_date) ||
      nextTime !== String(booking.appointment_time) ||
      (requestedSlotId !== null && requestedSlotId !== Number(booking.availability_id || 0));

    if (['Cancelled', 'Declined', 'Completed'].includes(currentStatus)) {
      if (scheduleChanged || nextStatus !== currentStatus) {
        return res.status(400).json({
          error: `Bookings already marked "${currentStatus}" cannot change status or schedule. You may only update private session or safeguarding notes.`,
        });
      }
    }

    if ((scheduleChanged || nextStatus === 'Rescheduled') && !['Cancelled', 'Declined'].includes(nextStatus)) {
      if (isAccraDateTimeInPast(nextDate, nextTime)) {
        return res.status(400).json({
          error: 'Rescheduled appointment date and time cannot be in the past (Ghana local time, Africa/Accra).',
        });
      }
    }

    const effectivePreviewStatus = scheduleChanged && nextStatus === currentStatus ? 'Rescheduled' : nextStatus;
    const prevGuardianVerified = Number(booking.guardian_verified || 0);
    const nextGuardianVerified =
      typeof guardian_verified === 'boolean' ? (guardian_verified ? 1 : 0) : prevGuardianVerified;
    const prevVerificationMethod = String(booking.guardian_verification_method || '');
    const suppliedMethod =
      typeof guardian_verification_method === 'string' ? guardian_verification_method.trim() : '';
    const nextVerificationMethod =
      nextGuardianVerified === 1
        ? suppliedMethod || (prevGuardianVerified === 1 ? prevVerificationMethod : '')
        : '';
    const nextVerificationNotes =
      nextGuardianVerified === 1
        ? typeof guardian_verification_notes === 'string'
          ? guardian_verification_notes.trim().slice(0, 500)
          : String(booking.guardian_verification_notes || '')
        : '';

    if (
      nextGuardianVerified === 1 &&
      (prevGuardianVerified === 0 || suppliedMethod !== '' || !nextVerificationMethod) &&
      !ALLOWED_GUARDIAN_METHODS.has(nextVerificationMethod) &&
      !(prevGuardianVerified === 1 && nextVerificationMethod === 'Legacy Verified Flag' && suppliedMethod === '')
    ) {
      return res.status(400).json({
        error: `Select a valid Parent/Guardian verification method (${GUARDIAN_VERIFICATION_METHODS.join(', ')}) before verifying guardian consent.`,
      });
    }

    const prevSafeguardingFlag = Number(booking.safeguarding_flag || 0);
    const nextSafeguardingFlag =
      typeof safeguarding_flag === 'boolean' ? (safeguarding_flag ? 1 : 0) : prevSafeguardingFlag;
    const cleanSafeguardingNotes =
      typeof safeguarding_notes === 'string' ? safeguarding_notes.trim().slice(0, 2000) : null;

    // Safeguarding Gate: minor counselling bookings cannot move to Confirmed or Completed until guardian consent is verified
    if (
      Number(booking.is_minor || 0) === 1 &&
      (effectivePreviewStatus === 'Confirmed' || effectivePreviewStatus === 'Completed')
    ) {
      if (Number(booking.guardian_consent_given || 0) !== 1 || nextGuardianVerified !== 1) {
        return res.status(400).json({
          error:
            'Minor counselling sessions require Parent/Guardian consent verification ("Parent/Guardian Consent Verified") before confirming or completing the appointment.',
        });
      }
    }

    let resolvedAvailabilityId: number | null = booking.availability_id ? Number(booking.availability_id) : null;

    try {
      const tx = db.transaction(() => {
        if ((scheduleChanged || nextStatus === 'Rescheduled') && !['Cancelled', 'Declined'].includes(nextStatus)) {
          const slot = (
            requestedSlotId !== null
              ? db
                  .prepare(
                    'SELECT id, mode FROM counsellor_availability WHERE id = ? AND counsellor_id = ? AND available_date = ? AND start_time = ? AND is_active = 1'
                  )
                  .get(requestedSlotId, profile.id, nextDate, nextTime)
              : db
                  .prepare(
                    'SELECT id, mode FROM counsellor_availability WHERE counsellor_id = ? AND available_date = ? AND start_time = ? AND is_active = 1'
                  )
                  .get(profile.id, nextDate, nextTime)
          ) as {id: number; mode: string} | undefined;
          if (!slot) {
            throw new Error('SLOT_INVALID');
          }
          if (slot.mode !== 'Both' && slot.mode !== nextMode) {
            throw new Error('SLOT_MODE_MISMATCH');
          }
          resolvedAvailabilityId = slot.id;
        }

        if (!['Cancelled', 'Declined'].includes(nextStatus)) {
          const conflict = db
            .prepare(
              `SELECT id FROM counselling_bookings
               WHERE id != ? AND counsellor_id = ? AND appointment_date = ? AND appointment_time = ?
                 AND status NOT IN ('Cancelled', 'Declined')`
            )
            .get(id, booking.counsellor_id, nextDate, nextTime);
          if (conflict) {
            throw new Error('SLOT_CONFLICT');
          }
        }

        const effectiveStatus = scheduleChanged && nextStatus === currentStatus ? 'Rescheduled' : nextStatus;
        const cleanResponse =
          typeof counsellor_response === 'string' ? counsellor_response.trim().slice(0, 1000) : null;
        const responseChanged =
          cleanResponse !== null && cleanResponse !== String(booking.counsellor_response || '');

        const guardianVerifiedByVal =
          nextGuardianVerified === 1
            ? prevGuardianVerified === 1 && booking.guardian_verified_by
              ? Number(booking.guardian_verified_by)
              : req.user!.id
            : null;
        const guardianVerifiedAtVal =
          nextGuardianVerified === 1
            ? prevGuardianVerified === 1 && booking.guardian_verified_at
              ? String(booking.guardian_verified_at)
              : new Date().toISOString()
            : '';
        const safeguardingEscalatedAtVal =
          nextSafeguardingFlag === 1
            ? prevSafeguardingFlag === 1 && booking.safeguarding_escalated_at
              ? String(booking.safeguarding_escalated_at)
              : new Date().toISOString()
            : '';

        db.prepare(
          `UPDATE counselling_bookings SET
            availability_id = ?,
            status = ?,
            appointment_date = ?,
            appointment_time = ?,
            mode = ?,
            private_notes = COALESCE(?, private_notes),
            counsellor_response = COALESCE(?, counsellor_response),
            reschedule_reason = COALESCE(?, reschedule_reason),
            guardian_verified = ?,
            guardian_verified_by = ?,
            guardian_verified_at = ?,
            guardian_verification_method = ?,
            guardian_verification_notes = ?,
            safeguarding_flag = ?,
            safeguarding_notes = COALESCE(?, safeguarding_notes),
            safeguarding_escalated_at = ?,
            updated_by = ?,
            updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          resolvedAvailabilityId,
          effectiveStatus,
          nextDate,
          nextTime,
          nextMode,
          typeof private_notes === 'string' ? private_notes : null,
          cleanResponse,
          typeof reschedule_reason === 'string' ? reschedule_reason : null,
          nextGuardianVerified,
          guardianVerifiedByVal,
          guardianVerifiedAtVal,
          nextVerificationMethod,
          nextVerificationNotes,
          nextSafeguardingFlag,
          cleanSafeguardingNotes,
          safeguardingEscalatedAtVal,
          req.user!.id,
          id
        );

        if (scheduleChanged || effectiveStatus !== currentStatus || nextMode !== String(booking.mode) || responseChanged) {
          recordBookingHistory(db, {
            bookingId: id,
            bookingRef: String(booking.booking_ref),
            action: scheduleChanged
              ? 'BOOKING_RESCHEDULED'
              : effectiveStatus === 'Cancelled'
                ? 'BOOKING_CANCELLED'
                : effectiveStatus === 'Declined'
                  ? 'BOOKING_DECLINED'
                  : effectiveStatus === 'Confirmed'
                    ? 'BOOKING_CONFIRMED'
                    : effectiveStatus === 'Completed'
                      ? 'BOOKING_COMPLETED'
                      : responseChanged && effectiveStatus === currentStatus
                        ? 'COUNSELLOR_RESPONSE_SENT'
                        : 'BOOKING_UPDATED',
            previousStatus: currentStatus,
            newStatus: effectiveStatus,
            previousCounsellorId: Number(booking.counsellor_id),
            newCounsellorId: Number(booking.counsellor_id),
            previousAvailabilityId: booking.availability_id ? Number(booking.availability_id) : null,
            newAvailabilityId: resolvedAvailabilityId,
            previousDate: String(booking.appointment_date),
            previousTime: String(booking.appointment_time),
            newDate: nextDate,
            newTime: nextTime,
            mode: nextMode,
            reason:
              typeof reschedule_reason === 'string' && reschedule_reason.trim()
                ? reschedule_reason.trim().slice(0, 300)
                : responseChanged
                  ? 'Student-facing guidance response updated'
                  : '',
            actorType: 'counsellor',
            actorUserId: req.user!.id,
            actorLabel: String(profile.display_name || req.user!.full_name),
          });
        }

        if (nextGuardianVerified !== prevGuardianVerified || nextVerificationMethod !== prevVerificationMethod) {
          recordBookingHistory(db, {
            bookingId: id,
            bookingRef: String(booking.booking_ref),
            action: nextGuardianVerified === 1 ? 'GUARDIAN_VERIFIED' : 'GUARDIAN_VERIFICATION_CLEARED',
            previousStatus: currentStatus,
            newStatus: effectiveStatus,
            previousCounsellorId: Number(booking.counsellor_id),
            newCounsellorId: Number(booking.counsellor_id),
            previousAvailabilityId: resolvedAvailabilityId,
            newAvailabilityId: resolvedAvailabilityId,
            previousDate: nextDate,
            previousTime: nextTime,
            newDate: nextDate,
            newTime: nextTime,
            mode: nextMode,
            reason:
              nextGuardianVerified === 1
                ? `Counsellor verified parent/guardian consent via ${nextVerificationMethod}${nextVerificationNotes ? ` — ${nextVerificationNotes}` : ''}`
                : 'Guardian consent verification cleared',
            actorType: 'counsellor',
            actorUserId: req.user!.id,
            actorLabel: String(profile.display_name || req.user!.full_name),
          });
        }

        if (nextSafeguardingFlag !== prevSafeguardingFlag) {
          recordBookingHistory(db, {
            bookingId: id,
            bookingRef: String(booking.booking_ref),
            action: 'SAFEGUARDING_FLAG_UPDATED',
            previousStatus: currentStatus,
            newStatus: effectiveStatus,
            previousCounsellorId: Number(booking.counsellor_id),
            newCounsellorId: Number(booking.counsellor_id),
            previousAvailabilityId: resolvedAvailabilityId,
            newAvailabilityId: resolvedAvailabilityId,
            previousDate: nextDate,
            previousTime: nextTime,
            newDate: nextDate,
            newTime: nextTime,
            mode: nextMode,
            reason:
              nextSafeguardingFlag === 1
                ? 'Booking flagged for confidential safeguarding attention'
                : 'Safeguarding flag cleared',
            actorType: 'counsellor',
            actorUserId: req.user!.id,
            actorLabel: String(profile.display_name || req.user!.full_name),
          });
        }

        logActivity(db, {
          actorUserId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          action: 'COUNSELLOR_UPDATE_BOOKING',
          targetType: 'counselling_booking',
          targetId: id,
          details: `${String(booking.booking_ref)} -> ${effectiveStatus}${nextGuardianVerified ? ' [guardian-verified]' : ''}${nextSafeguardingFlag ? ' [safeguarding-flag]' : ''}`,
          ipAddress: req.ip || '',
        });
      });
      tx();
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'SLOT_INVALID') {
          return res.status(400).json({
            error: 'Rescheduled appointments must match one of your active published availability slots.',
          });
        }
        if (err.message === 'SLOT_MODE_MISMATCH') {
          return res.status(400).json({error: 'Selected slot does not support the chosen consultation mode.'});
        }
        if (err.message === 'SLOT_CONFLICT' || err.message.includes('UNIQUE constraint failed')) {
          return res.status(409).json({
            error: 'Another active booking already exists for your account at the requested date and time.',
          });
        }
      }
      throw err;
    }

    return res.json({
      ok: true,
      status: scheduleChanged && nextStatus === currentStatus ? 'Rescheduled' : nextStatus,
      guardian_verified: nextGuardianVerified,
      safeguarding_flag: nextSafeguardingFlag,
    });
  });

  return router;
}
