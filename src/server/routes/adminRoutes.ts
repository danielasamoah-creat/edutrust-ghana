import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Router} from 'express';
import multer from 'multer';
import type Database from 'better-sqlite3';
import {
  type AuthUser,
  type UserRole,
  csvEscape,
  generateOpaqueToken,
  getAccraNow,
  hashPassword,
  hashToken,
  isAccraDateTimeInPast,
  isAdminRole,
  isValidPaymentSecret,
  logActivity,
  parseCsvRows,
  parseJsonSafe,
  requireAuth,
  requireRole,
  sanitizeExternalUrl,
  validateUploadedFileMagicBytes,
} from '../security.ts';
import {getSmtpStatus, verifySmtpConnection} from '../email.ts';
import {checkpointDb, recordBookingHistory} from '../db.ts';
import {LEARNING_CATEGORIES, OPPORTUNITY_TYPES} from '../../types.ts';

const ADMIN_ROLES: UserRole[] = ['super_admin', 'admin'];
const CATALOG_MANAGE_ROLES: UserRole[] = ['super_admin', 'admin', 'content_manager'];
const STAFF_VIEW_ROLES: UserRole[] = ['super_admin', 'admin', 'content_manager', 'teacher', 'viewer'];
const CANDIDATE_ROLES: UserRole[] = ['super_admin', 'admin', 'teacher'];
const UPLOAD_ROLES: UserRole[] = ['super_admin', 'admin', 'content_manager', 'teacher'];

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, {recursive: true});
}

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/csv',
  'application/vnd.ms-excel',
]);
const ALLOWED_EXT = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.csv']);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
    },
  }),
  limits: {fileSize: 5 * 1024 * 1024, files: 1},
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXT.has(ext) || !ALLOWED_MIME.has(file.mimetype)) {
      return cb(new Error('Unsupported file type. Allowed: PDF, PNG, JPG, WEBP, CSV (max 5MB).'));
    }
    return cb(null, true);
  },
});

function canAccessCandidate(
  user: AuthUser | null | undefined,
  candidate: {preferred_school_id: number | null; assigned_teacher_id: number | null}
): boolean {
  if (!user) return false;
  if (isAdminRole(user.role)) return true;
  if (user.role !== 'teacher') return false;
  if (!user.assigned_school_id) return true;
  return (
    candidate.preferred_school_id === user.assigned_school_id ||
    candidate.assigned_teacher_id === user.id
  );
}

function defaultInstitutionCategoryForSection(section: string): string {
  if (section === 'TVET') return 'Technical and Vocational Education and Training (TVET)';
  if (section === 'Technical University') return 'Technical Universities';
  if (section === 'STEM') return 'STEM Schools';
  if (section === 'Other Institutions') return 'Professional Training Institutions';
  return 'Senior High Schools (SHS)';
}

export function createAdminRouter(db: Database.Database): Router {
  const router = Router();
  router.use(requireAuth);

  // Dashboard Statistics (all real DB counts)
  router.get('/dashboard', requireRole(...STAFF_VIEW_ROLES), (req, res) => {
    const isAdmin = isAdminRole(req.user?.role);
    const isTeacher = req.user?.role === 'teacher';

    const totalSchools = (db.prepare('SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0').get() as {cnt: number}).cnt;
    const shsCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0 AND directory_section = 'SHS'").get() as {
        cnt: number;
      }
    ).cnt;
    const tvetCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0 AND directory_section = 'TVET'").get() as {
        cnt: number;
      }
    ).cnt;
    const technicalUniversitiesCount = (
      db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0 AND directory_section = 'Technical University'"
        )
        .get() as {cnt: number}
    ).cnt;
    const otherInstitutionsCount = (
      db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0 AND directory_section = 'Other Institutions'"
        )
        .get() as {cnt: number}
    ).cnt;
    const stemDedicatedCount = (
      db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0 AND (directory_section = 'STEM' OR stem_classification = 'Dedicated STEM School')"
        )
        .get() as {cnt: number}
    ).cnt;
    const pendingReviewCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0 AND verification_status = 'Pending Review'").get() as {
        cnt: number;
      }
    ).cnt;
    const provisionalCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0 AND verification_status = 'Provisional'").get() as {
        cnt: number;
      }
    ).cnt;
    const unverifiedCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0 AND verification_status = 'Unverified'").get() as {
        cnt: number;
      }
    ).cnt;
    const verifiedCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0 AND verification_status = 'Verified'").get() as {
        cnt: number;
      }
    ).cnt;

    const totalProgrammes = (
      db.prepare('SELECT COUNT(*) AS cnt FROM programmes WHERE is_archived = 0').get() as {cnt: number}
    ).cnt;
    const totalSubjects = (db.prepare('SELECT COUNT(*) AS cnt FROM subjects').get() as {cnt: number}).cnt;
    const totalStem = (db.prepare('SELECT COUNT(*) AS cnt FROM stem_topics').get() as {cnt: number}).cnt;
    const totalTvet = (db.prepare('SELECT COUNT(*) AS cnt FROM tvet_fields').get() as {cnt: number}).cnt;
    const totalCareers = (db.prepare('SELECT COUNT(*) AS cnt FROM career_pathways').get() as {cnt: number}).cnt;
    const totalProspectuses = (db.prepare('SELECT COUNT(*) AS cnt FROM prospectuses').get() as {cnt: number}).cnt;
    const learningResourcesCount = (db.prepare('SELECT COUNT(*) AS cnt FROM learning_resources').get() as {cnt: number}).cnt;
    const today = new Date().toISOString().slice(0, 10);
    const opportunitiesActiveCount = (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM opportunities WHERE is_published = 1 AND (deadline = '' OR deadline >= ?)")
        .get(today) as {cnt: number}
    ).cnt;
    const opportunitiesExpiredCount = (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM opportunities WHERE deadline != '' AND deadline < ?")
        .get(today) as {cnt: number}
    ).cnt;

    let totalCandidates = 0;
    if (isAdmin) {
      totalCandidates = (db.prepare('SELECT COUNT(*) AS cnt FROM candidates WHERE is_archived = 0').get() as {cnt: number}).cnt;
    } else if (isTeacher) {
      if (req.user?.assigned_school_id) {
        totalCandidates = (
          db
            .prepare(
              'SELECT COUNT(*) AS cnt FROM candidates WHERE is_archived = 0 AND (preferred_school_id = ? OR assigned_teacher_id = ?)'
            )
            .get(req.user.assigned_school_id, req.user.id) as {cnt: number}
        ).cnt;
      } else {
        totalCandidates = (db.prepare('SELECT COUNT(*) AS cnt FROM candidates WHERE is_archived = 0').get() as {cnt: number}).cnt;
      }
    }

    const registeredUsers = isAdmin
      ? (db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as {cnt: number}).cnt
      : 0;
    const approvedCounsellorsCount = isAdmin
      ? (db.prepare("SELECT COUNT(*) AS cnt FROM counsellors WHERE status = 'Approved'").get() as {cnt: number}).cnt
      : 0;
    const pendingCounsellorsCount = isAdmin
      ? (db.prepare("SELECT COUNT(*) AS cnt FROM counsellors WHERE status = 'Pending'").get() as {cnt: number}).cnt
      : 0;
    const pendingBookingsCount = isAdmin
      ? (db.prepare("SELECT COUNT(*) AS cnt FROM counselling_bookings WHERE status = 'Pending'").get() as {cnt: number}).cnt
      : 0;
    const totalBookingsCount = isAdmin
      ? (db.prepare('SELECT COUNT(*) AS cnt FROM counselling_bookings').get() as {cnt: number}).cnt
      : 0;

    const activeAds = (
      db.prepare("SELECT COUNT(*) AS cnt FROM advertisements WHERE approval_status = 'Approved'").get() as {cnt: number}
    ).cnt;

    const sponsoredSchools = (
      db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM advertisements WHERE approval_status = 'Approved' AND format IN ('Sponsored School Profile', 'Open-Day Promotion', 'Admission Announcement')"
        )
        .get() as {cnt: number}
    ).cnt;

    const openSupportTickets = isAdmin
      ? (db.prepare("SELECT COUNT(*) AS cnt FROM support_requests WHERE status != 'Resolved'").get() as {cnt: number}).cnt
      : 0;

    const adRevenueGhs = isAdmin
      ? ((
          db
            .prepare("SELECT COALESCE(SUM(amount_ghs), 0) AS total FROM ad_payments WHERE status IN ('Verified', 'Recorded')")
            .get() as {total: number}
        ).total)
      : 0;

    const schoolsByRegion = db
      .prepare(
        'SELECT region, COUNT(*) AS count FROM schools WHERE is_archived = 0 GROUP BY region ORDER BY count DESC'
      )
      .all();

    const schoolsByCategory = db
      .prepare(
        'SELECT category, COUNT(*) AS count FROM schools WHERE is_archived = 0 GROUP BY category ORDER BY category ASC'
      )
      .all();

    const recentActivities = isAdmin
      ? db.prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 20').all()
      : db
          .prepare('SELECT id, actor_role, action, target_type, created_at FROM activity_logs ORDER BY id DESC LIMIT 10')
          .all();

    res.json({
      stats: {
        totalSchools,
        shsCount,
        tvetCount,
        technicalUniversitiesCount,
        otherInstitutionsCount,
        stemDedicatedCount,
        verifiedCount,
        provisionalCount,
        unverifiedCount,
        pendingReviewCount,
        totalCandidates,
        totalProgrammes,
        totalSubjects,
        totalStem,
        totalTvet,
        totalCareers,
        totalProspectuses,
        learningResourcesCount,
        opportunitiesActiveCount,
        opportunitiesExpiredCount,
        approvedCounsellorsCount,
        pendingCounsellorsCount,
        pendingBookingsCount,
        totalBookingsCount,
        registeredUsers,
        activeAds,
        sponsoredSchools,
        openSupportTickets,
        adRevenueGhs,
      },
      charts: {
        schoolsByRegion,
        schoolsByCategory,
      },
      recentActivities,
    });
  });

  // --- SCHOOLS & INSTITUTION DIRECTORIES CRUD, VERIFICATION QUEUE & CSV ---
  const ALLOWED_CATEGORIES = [
    'Category A',
    'Category B',
    'Category C',
    'TVET',
    'Special',
    'STEM',
    'Tertiary TVET',
    'Unclassified',
  ];
  const ALLOWED_TYPES = ['Public', 'Private', 'Technical / Vocational'];
  const ALLOWED_BOARDING = ['Boarding', 'Day', 'Boarding & Day', 'Non-Residential'];
  const ALLOWED_SECTIONS = ['SHS', 'TVET', 'STEM', 'Technical University', 'Other Institutions'];
  const ALLOWED_VERIFICATION = ['Verified', 'Provisional', 'Unverified', 'Pending Review', 'Archived'];

  router.get('/schools', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const schools = db
      .prepare(
        `SELECT * FROM schools
         ORDER BY
           CASE WHEN verification_status = 'Pending Review' THEN 0 WHEN verification_status = 'Unverified' THEN 1 WHEN verification_status = 'Provisional' THEN 2 WHEN is_archived = 0 THEN 3 ELSE 4 END ASC,
           region ASC,
           name ASC`
      )
      .all() as Array<Record<string, unknown>>;
    const links = db.prepare('SELECT school_id, programme_id FROM school_programmes').all() as Array<{
      school_id: number;
      programme_id: number;
    }>;
    const map = new Map<number, number[]>();
    for (const l of links) {
      const arr = map.get(l.school_id) || [];
      arr.push(l.programme_id);
      map.set(l.school_id, arr);
    }
    res.json({
      schools: schools.map((s) => ({
        ...s,
        training_programmes: parseJsonSafe<string[]>(s.training_programmes_json as string, []),
        gallery_images: parseJsonSafe<string[]>(s.gallery_images_json as string, []),
        programme_ids: map.get(Number(s.id)) || [],
      })),
    });
  });

  router.post('/schools', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const body = req.body || {};
    if (!body.code || !body.name || !body.region || !body.district || !body.town) {
      return res.status(400).json({error: 'Institution code, name, region, district, and town are required.'});
    }
    const cleanCode = String(body.code).trim();
    const cleanName = String(body.name).trim();
    const cleanRegion = String(body.region).trim();
    const cleanDistrict = String(body.district).trim();
    const cleanTown = String(body.town).trim();

    const existingCode = db.prepare('SELECT id FROM schools WHERE lower(code) = lower(?)').get(cleanCode);
    if (existingCode) {
      return res.status(409).json({error: `Duplicate code: "${cleanCode}" already exists.`});
    }
    const existingNameRegion = db
      .prepare('SELECT id, code FROM schools WHERE lower(trim(name)) = lower(?) AND lower(trim(region)) = lower(?)')
      .get(cleanName, cleanRegion) as {id: number; code: string} | undefined;
    if (existingNameRegion) {
      return res.status(409).json({
        error: `Duplicate institution: "${cleanName}" in ${cleanRegion} already exists (Code: ${existingNameRegion.code}).`,
      });
    }

    const safeCat = ALLOWED_CATEGORIES.includes(body.category) ? body.category : 'Unclassified';
    const safeType = ALLOWED_TYPES.includes(body.school_type) ? body.school_type : 'Public';
    const safeBoarding = ALLOWED_BOARDING.includes(body.boarding_status) ? body.boarding_status : 'Boarding & Day';
    const safeSection = ALLOWED_SECTIONS.includes(body.directory_section) ? body.directory_section : 'SHS';
    const safeVer = ALLOWED_VERIFICATION.includes(body.verification_status) ? body.verification_status : 'Provisional';
    const safeInstCategory =
      typeof body.institution_category === 'string' && body.institution_category.trim()
        ? body.institution_category.trim()
        : defaultInstitutionCategoryForSection(safeSection);
    const cleanSourceInfo = typeof body.source_of_info === 'string' ? body.source_of_info.trim() : '';
    if (safeVer === 'Verified' && !cleanSourceInfo) {
      return res.status(400).json({
        error: 'Verification source / official evidence (source_of_info) is required before marking an institution as Verified.',
      });
    }
    const safeVerifiedAt =
      typeof body.verified_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.verified_at.trim())
        ? body.verified_at.trim()
        : safeVer === 'Verified' || safeVer === 'Provisional'
          ? getAccraNow().date
          : '';
    const safeLogoUrl = sanitizeExternalUrl(body.logo_url, false, true);
    const trainingProgs = Array.isArray(body.training_programmes)
      ? body.training_programmes.map((x: unknown) => String(x).trim()).filter(Boolean)
      : typeof body.training_programmes === 'string'
        ? body.training_programmes
            .split(/[;,]/)
            .map((x: string) => x.trim())
            .filter(Boolean)
        : [];
    const galleryImages = Array.isArray(body.gallery_images)
      ? body.gallery_images
          .map((u: unknown) => sanitizeExternalUrl(u, false, true))
          .filter(Boolean)
      : [];

    let schoolId = 0;
    const tx = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO schools (
            code, name, region, district, town, category, school_type, boarding_status,
            gender_policy, directory_section, institution_category, institution_type, stem_classification, stem_focus,
            training_programmes_json, qualification_offered, accreditation_status, source_of_info,
            description, facilities, admission_requirements, published_fees, application_info, gallery_images_json,
            physical_address, postal_address, gps_location,
            phone, alt_phone, whatsapp, email, website, facebook_url, instagram_url,
            youtube_url, other_url, logo_url, verification_status, verified_at, is_archived
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          cleanCode,
          cleanName,
          cleanRegion,
          cleanDistrict,
          cleanTown,
          safeCat,
          safeType,
          safeBoarding,
          String(body.gender_policy || 'Mixed').trim(),
          safeSection,
          safeInstCategory,
          String(
            body.institution_type ||
              (safeSection === 'TVET'
                ? 'Technical Institute'
                : safeSection === 'Technical University'
                  ? 'Technical University'
                  : safeSection === 'STEM'
                    ? 'Dedicated STEM School'
                    : safeSection === 'Other Institutions'
                      ? safeInstCategory
                      : 'Senior High School')
          ).trim(),
          String(body.stem_classification || '').trim(),
          String(body.stem_focus || '').trim(),
          JSON.stringify(trainingProgs),
          String(body.qualification_offered || '').trim(),
          String(body.accreditation_status || '').trim(),
          cleanSourceInfo || 'Administrator Entry',
          String(body.description || `${cleanName} in ${cleanTown}, ${cleanRegion}.`).trim(),
          String(body.facilities || '').trim(),
          String(body.admission_requirements || '').trim(),
          String(body.published_fees || '').trim(),
          String(body.application_info || '').trim(),
          JSON.stringify(galleryImages),
          String(body.physical_address || '').trim(),
          String(body.postal_address || '').trim(),
          String(body.gps_location || '').trim(),
          String(body.phone || '').trim(),
          String(body.alt_phone || '').trim(),
          String(body.whatsapp || '').trim(),
          String(body.email || '').trim(),
          sanitizeExternalUrl(body.website),
          sanitizeExternalUrl(body.facebook_url),
          sanitizeExternalUrl(body.instagram_url),
          sanitizeExternalUrl(body.youtube_url),
          sanitizeExternalUrl(body.other_url),
          safeLogoUrl,
          safeVer,
          safeVerifiedAt,
          safeVer === 'Archived' ? 1 : 0
        );

      schoolId = Number(info.lastInsertRowid);
      if (Array.isArray(body.programme_ids)) {
        const linkStmt = db.prepare('INSERT OR IGNORE INTO school_programmes (school_id, programme_id) VALUES (?, ?)');
        for (const pid of body.programme_ids) {
          linkStmt.run(schoolId, Number(pid));
        }
      }

      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'CREATE_SCHOOL',
        targetType: 'school',
        targetId: schoolId,
        details: `${cleanName} (${cleanCode}) [${safeSection} · ${safeInstCategory} · ${safeVer}]`,
        ipAddress: req.ip || '',
      });
    });
    tx();
    checkpointDb(db);

    res.status(201).json({id: schoolId});
  });

  router.put('/schools/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    const body = req.body || {};
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid school ID.'});

    const exists = db.prepare('SELECT * FROM schools WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!exists) return res.status(404).json({error: 'School not found.'});

    const nextName = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : String(exists.name);
    const nextRegion = typeof body.region === 'string' && body.region.trim() ? body.region.trim() : String(exists.region);
    const dup = db
      .prepare('SELECT id, code FROM schools WHERE id != ? AND lower(trim(name)) = lower(?) AND lower(trim(region)) = lower(?)')
      .get(id, nextName, nextRegion) as {id: number; code: string} | undefined;
    if (dup) {
      return res.status(409).json({
        error: `Another record "${nextName}" in ${nextRegion} already exists (Code: ${dup.code}).`,
      });
    }

    const nextVerification =
      typeof body.verification_status === 'string' && ALLOWED_VERIFICATION.includes(body.verification_status)
        ? body.verification_status
        : null;
    const nextIsArchived =
      typeof body.is_archived === 'number'
        ? body.is_archived
        : nextVerification === 'Archived'
          ? 1
          : nextVerification && ['Verified', 'Provisional', 'Unverified', 'Pending Review'].includes(nextVerification)
            ? 0
            : null;

    const trainingJson =
      Array.isArray(body.training_programmes)
        ? JSON.stringify(body.training_programmes.map((x: unknown) => String(x).trim()).filter(Boolean))
        : typeof body.training_programmes === 'string'
          ? JSON.stringify(
              body.training_programmes
                .split(/[;,]/)
                .map((x: string) => x.trim())
                .filter(Boolean)
            )
          : null;

    const galleryJson = Array.isArray(body.gallery_images)
      ? JSON.stringify(
          body.gallery_images
            .map((u: unknown) => sanitizeExternalUrl(u, false, true))
            .filter(Boolean)
        )
      : null;

    const explicitSource = typeof body.source_of_info === 'string' ? body.source_of_info.trim() : String(exists.source_of_info || '').trim();
    if (nextVerification === 'Verified' && !explicitSource) {
      return res.status(400).json({
        error: 'Verification source / official evidence (source_of_info) is required before marking an institution as Verified.',
      });
    }
    const nextLogoUrl = typeof body.logo_url === 'string' ? sanitizeExternalUrl(body.logo_url, false, true) : null;
    const explicitVerifiedAt =
      typeof body.verified_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.verified_at.trim())
        ? body.verified_at.trim()
        : nextVerification === 'Verified' || nextVerification === 'Provisional'
          ? getAccraNow().date
          : nextVerification === 'Unverified' || nextVerification === 'Pending Review'
            ? ''
            : null;

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE schools SET
          name = COALESCE(?, name),
          region = COALESCE(?, region),
          district = COALESCE(?, district),
          town = COALESCE(?, town),
          category = COALESCE(?, category),
          school_type = COALESCE(?, school_type),
          boarding_status = COALESCE(?, boarding_status),
          gender_policy = COALESCE(?, gender_policy),
          directory_section = COALESCE(?, directory_section),
          institution_category = COALESCE(?, institution_category),
          institution_type = COALESCE(?, institution_type),
          stem_classification = COALESCE(?, stem_classification),
          stem_focus = COALESCE(?, stem_focus),
          training_programmes_json = COALESCE(?, training_programmes_json),
          qualification_offered = COALESCE(?, qualification_offered),
          accreditation_status = COALESCE(?, accreditation_status),
          source_of_info = COALESCE(?, source_of_info),
          description = COALESCE(?, description),
          facilities = COALESCE(?, facilities),
          admission_requirements = COALESCE(?, admission_requirements),
          published_fees = COALESCE(?, published_fees),
          application_info = COALESCE(?, application_info),
          gallery_images_json = COALESCE(?, gallery_images_json),
          physical_address = COALESCE(?, physical_address),
          postal_address = COALESCE(?, postal_address),
          gps_location = COALESCE(?, gps_location),
          phone = COALESCE(?, phone),
          alt_phone = COALESCE(?, alt_phone),
          whatsapp = COALESCE(?, whatsapp),
          email = COALESCE(?, email),
          website = COALESCE(?, website),
          facebook_url = COALESCE(?, facebook_url),
          instagram_url = COALESCE(?, instagram_url),
          youtube_url = COALESCE(?, youtube_url),
          other_url = COALESCE(?, other_url),
          logo_url = COALESCE(?, logo_url),
          verification_status = COALESCE(?, verification_status),
          is_archived = COALESCE(?, is_archived),
          verified_at = COALESCE(?, verified_at),
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        typeof body.name === 'string' ? body.name.trim() : null,
        typeof body.region === 'string' ? body.region.trim() : null,
        typeof body.district === 'string' ? body.district.trim() : null,
        typeof body.town === 'string' ? body.town.trim() : null,
        ALLOWED_CATEGORIES.includes(body.category) ? body.category : null,
        ALLOWED_TYPES.includes(body.school_type) ? body.school_type : null,
        ALLOWED_BOARDING.includes(body.boarding_status) ? body.boarding_status : null,
        body.gender_policy ?? null,
        ALLOWED_SECTIONS.includes(body.directory_section) ? body.directory_section : null,
        typeof body.institution_category === 'string' && body.institution_category.trim()
          ? body.institution_category.trim()
          : null,
        body.institution_type ?? null,
        typeof body.stem_classification === 'string' ? body.stem_classification : null,
        typeof body.stem_focus === 'string' ? body.stem_focus : null,
        trainingJson,
        typeof body.qualification_offered === 'string' ? body.qualification_offered : null,
        typeof body.accreditation_status === 'string' ? body.accreditation_status : null,
        typeof body.source_of_info === 'string' ? body.source_of_info : null,
        body.description ?? null,
        typeof body.facilities === 'string' ? body.facilities : null,
        typeof body.admission_requirements === 'string' ? body.admission_requirements : null,
        typeof body.published_fees === 'string' ? body.published_fees : null,
        typeof body.application_info === 'string' ? body.application_info : null,
        galleryJson,
        body.physical_address ?? null,
        body.postal_address ?? null,
        body.gps_location ?? null,
        body.phone ?? null,
        body.alt_phone ?? null,
        body.whatsapp ?? null,
        body.email ?? null,
        typeof body.website === 'string' ? sanitizeExternalUrl(body.website) : null,
        typeof body.facebook_url === 'string' ? sanitizeExternalUrl(body.facebook_url) : null,
        typeof body.instagram_url === 'string' ? sanitizeExternalUrl(body.instagram_url) : null,
        typeof body.youtube_url === 'string' ? sanitizeExternalUrl(body.youtube_url) : null,
        typeof body.other_url === 'string' ? sanitizeExternalUrl(body.other_url) : null,
        nextLogoUrl,
        nextVerification,
        nextIsArchived,
        explicitVerifiedAt,
        id
      );

      if (Array.isArray(body.programme_ids)) {
        db.prepare('DELETE FROM school_programmes WHERE school_id = ?').run(id);
        const linkStmt = db.prepare('INSERT OR IGNORE INTO school_programmes (school_id, programme_id) VALUES (?, ?)');
        for (const pid of body.programme_ids) {
          linkStmt.run(id, Number(pid));
        }
      }

      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'UPDATE_SCHOOL',
        targetType: 'school',
        targetId: id,
        details: `${nextName}${nextVerification ? ` [Status -> ${nextVerification}]` : ''}`,
        ipAddress: req.ip || '',
      });
    });
    tx();
    checkpointDb(db);

    res.json({ok: true});
  });

  // Verification Queue Quick Action
  router.patch('/schools/:id/verification', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid school ID.'});
    const {verification_status, source_of_info, verified_at} = req.body || {};
    if (!ALLOWED_VERIFICATION.includes(verification_status)) {
      return res.status(400).json({
        error: 'Valid verification_status (Verified, Provisional, Unverified, Pending Review, Archived) is required.',
      });
    }
    const existing = db.prepare('SELECT id, name, source_of_info FROM schools WHERE id = ?').get(id) as
      | {id: number; name: string; source_of_info: string}
      | undefined;
    if (!existing) return res.status(404).json({error: 'Institution not found.'});

    const cleanSource = typeof source_of_info === 'string' ? source_of_info.trim() : '';
    const effectiveSource = cleanSource || String(existing.source_of_info || '').trim();
    if (verification_status === 'Verified' && !effectiveSource) {
      return res.status(400).json({
        error: 'Please record a verification source / official reference before marking an institution Verified.',
      });
    }

    const nextVerifiedDate =
      typeof verified_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(verified_at.trim())
        ? verified_at.trim()
        : verification_status === 'Verified' || verification_status === 'Provisional'
          ? getAccraNow().date
          : verification_status === 'Unverified' || verification_status === 'Pending Review'
            ? ''
            : null;

    const isArchived = verification_status === 'Archived' ? 1 : 0;
    db.prepare(
      `UPDATE schools SET
         verification_status = ?,
         is_archived = ?,
         source_of_info = COALESCE(?, source_of_info),
         verified_at = COALESCE(?, verified_at),
         updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      verification_status,
      isArchived,
      cleanSource || null,
      nextVerifiedDate,
      id
    );

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'VERIFY_SCHOOL_STATUS',
      targetType: 'school',
      targetId: id,
      details: `${existing.name} -> ${verification_status}${cleanSource ? ` (${cleanSource})` : ''}`,
      ipAddress: req.ip || '',
    });

    checkpointDb(db);
    res.json({ok: true, verification_status, is_archived: isArchived, verified_at: nextVerifiedDate});
  });

  // Duplicate Scanner (Normalized Name / Region & Code Check)
  router.get('/schools/duplicates', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const rows = db
      .prepare(
        `SELECT id, code, name, region, district, town, directory_section, institution_category, verification_status, source_of_info, website, phone, email
         FROM schools WHERE is_archived = 0 ORDER BY id ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const normalizeLoose = (v: string) =>
      v
        .toLowerCase()
        .replace(/\b(senior high technical school|senior high school|technical institute|college of education|nursing and midwifery training college|shs|shts|nmtc|coe)\b/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const groups = new Map<string, Array<Record<string, unknown>>>();
    for (const row of rows) {
      const normName = normalizeLoose(String(row.name || ''));
      const regionKey = String(row.region || '').trim().toLowerCase();
      if (!normName) continue;
      const key = `${normName}::${regionKey}`;
      const list = groups.get(key) || [];
      list.push(row);
      groups.set(key, list);
    }

    const clusters = Array.from(groups.entries())
      .filter(([, list]) => list.length > 1)
      .map(([key, items]) => ({key, items}));

    res.json({clusters});
  });

  // Safe Duplicate Merge & Archival (With Safeguards)
  router.post('/schools/deduplicate', requireRole(...ADMIN_ROLES), (req, res) => {
    const {primaryId, duplicateIds} = req.body || {};
    const pId = Number(primaryId);
    const dIds = Array.isArray(duplicateIds)
      ? Array.from(new Set(duplicateIds.map((x: unknown) => Number(x)).filter((n) => Number.isInteger(n) && n > 0 && n !== pId)))
      : [];

    if (!Number.isInteger(pId) || pId <= 0 || dIds.length === 0) {
      return res.status(400).json({error: 'primaryId and at least one non-matching duplicateId are required.'});
    }

    const primary = db.prepare('SELECT * FROM schools WHERE id = ? AND is_archived = 0').get(pId) as
      | Record<string, unknown>
      | undefined;
    if (!primary) {
      return res.status(404).json({error: 'Primary institution record not found or is archived.'});
    }

    let mergedCount = 0;
    const tx = db.transaction(() => {
      for (const dupId of dIds) {
        const dup = db.prepare('SELECT * FROM schools WHERE id = ? AND is_archived = 0').get(dupId) as
          | Record<string, unknown>
          | undefined;
        if (!dup) continue;

        // Reassign dependent rows safely
        db.prepare(
          `INSERT OR IGNORE INTO school_programmes (school_id, programme_id, entry_requirements, cut_off_note)
           SELECT ?, programme_id, entry_requirements, cut_off_note FROM school_programmes WHERE school_id = ?`
        ).run(pId, dupId);
        db.prepare('DELETE FROM school_programmes WHERE school_id = ?').run(dupId);

        db.prepare('UPDATE prospectuses SET school_id = ? WHERE school_id = ?').run(pId, dupId);
        db.prepare('UPDATE candidates SET preferred_school_id = ? WHERE preferred_school_id = ?').run(pId, dupId);
        db.prepare('UPDATE users SET assigned_school_id = ? WHERE assigned_school_id = ?').run(pId, dupId);
        db.prepare('UPDATE checklist_progress SET school_id = ? WHERE school_id = ?').run(pId, dupId);
        db.prepare('UPDATE uploaded_documents SET school_id = ? WHERE school_id = ?').run(pId, dupId);

        // Non-destructively copy non-empty fields onto primary only where primary is blank
        db.prepare(
          `UPDATE schools SET
             physical_address = COALESCE(NULLIF(physical_address, ''), ?),
             postal_address = COALESCE(NULLIF(postal_address, ''), ?),
             gps_location = COALESCE(NULLIF(gps_location, ''), ?),
             phone = COALESCE(NULLIF(phone, ''), ?),
             email = COALESCE(NULLIF(email, ''), ?),
             website = COALESCE(NULLIF(website, ''), ?),
             logo_url = COALESCE(NULLIF(logo_url, ''), ?),
             facilities = COALESCE(NULLIF(facilities, ''), ?),
             admission_requirements = COALESCE(NULLIF(admission_requirements, ''), ?),
             updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          String(dup.physical_address || ''),
          String(dup.postal_address || ''),
          String(dup.gps_location || ''),
          String(dup.phone || ''),
          String(dup.email || ''),
          String(dup.website || ''),
          String(dup.logo_url || ''),
          String(dup.facilities || ''),
          String(dup.admission_requirements || ''),
          pId
        );

        db.prepare(
          "UPDATE schools SET is_archived = 1, verification_status = 'Archived', updated_at = datetime('now') WHERE id = ?"
        ).run(dupId);
        mergedCount++;
      }

      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'DEDUPLICATE_SCHOOLS',
        targetType: 'school',
        targetId: pId,
        details: `Merged ${mergedCount} duplicate record(s) [${dIds.join(', ')}] into #${pId} (${String(primary.name)})`,
        ipAddress: req.ip || '',
      });
    });
    tx();
    checkpointDb(db);

    res.json({ok: true, mergedCount, primaryId: pId});
  });

  // Institution Category Management (23 Canonical Categories + Admin Additions)
  router.get('/institution-categories', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const categories = db
      .prepare(
        `SELECT ic.*,
           COUNT(s.id) AS institution_count,
           SUM(CASE WHEN s.verification_status = 'Verified' THEN 1 ELSE 0 END) AS verified_count,
           SUM(CASE WHEN s.verification_status = 'Provisional' THEN 1 ELSE 0 END) AS provisional_count,
           SUM(CASE WHEN s.verification_status = 'Unverified' THEN 1 ELSE 0 END) AS unverified_count
         FROM institution_categories ic
         LEFT JOIN schools s ON s.institution_category = ic.name AND s.is_archived = 0
         GROUP BY ic.id
         ORDER BY ic.display_order ASC, ic.name ASC`
      )
      .all();
    res.json({categories});
  });

  router.post('/institution-categories', requireRole(...ADMIN_ROLES), (req, res) => {
    const b = req.body || {};
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (name.length < 3) return res.status(400).json({error: 'Category name (at least 3 characters) is required.'});
    const slug = (typeof b.slug === 'string' && b.slug.trim() ? b.slug.trim() : name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const defaultSection = ALLOWED_SECTIONS.includes(b.default_section) ? b.default_section : 'Other Institutions';
    const dup = db
      .prepare('SELECT id FROM institution_categories WHERE lower(name) = lower(?) OR slug = ?')
      .get(name, slug);
    if (dup) return res.status(409).json({error: `Category "${name}" already exists.`});

    const maxOrder = (db.prepare('SELECT COALESCE(MAX(display_order), 0) AS m FROM institution_categories').get() as {m: number}).m;
    const info = db
      .prepare(
        `INSERT INTO institution_categories (slug, name, description, regulator, default_section, display_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        slug,
        name,
        typeof b.description === 'string' ? b.description.trim() : '',
        typeof b.regulator === 'string' ? b.regulator.trim() : '',
        defaultSection,
        Number.isInteger(Number(b.display_order)) ? Number(b.display_order) : maxOrder + 1
      );

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'CREATE_INSTITUTION_CATEGORY',
      targetType: 'institution_category',
      targetId: Number(info.lastInsertRowid),
      details: name,
      ipAddress: req.ip || '',
    });
    checkpointDb(db);
    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.put('/institution-categories/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid category ID.'});
    const existing = db.prepare('SELECT * FROM institution_categories WHERE id = ?').get(id) as
      | {id: number; name: string}
      | undefined;
    if (!existing) return res.status(404).json({error: 'Category not found.'});

    const b = req.body || {};
    const nextName = typeof b.name === 'string' && b.name.trim() ? b.name.trim() : existing.name;
    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE institution_categories SET
           name = ?,
           description = COALESCE(?, description),
           regulator = COALESCE(?, regulator),
           default_section = COALESCE(?, default_section),
           display_order = COALESCE(?, display_order),
           is_active = COALESCE(?, is_active),
           updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        nextName,
        typeof b.description === 'string' ? b.description.trim() : null,
        typeof b.regulator === 'string' ? b.regulator.trim() : null,
        ALLOWED_SECTIONS.includes(b.default_section) ? b.default_section : null,
        b.display_order !== undefined && Number.isInteger(Number(b.display_order)) ? Number(b.display_order) : null,
        typeof b.is_active === 'boolean' || b.is_active === 0 || b.is_active === 1 ? (b.is_active ? 1 : 0) : null,
        id
      );

      if (nextName !== existing.name) {
        db.prepare('UPDATE schools SET institution_category = ? WHERE institution_category = ?').run(nextName, existing.name);
      }

      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'UPDATE_INSTITUTION_CATEGORY',
        targetType: 'institution_category',
        targetId: id,
        details: nextName,
        ipAddress: req.ip || '',
      });
    });
    tx();
    checkpointDb(db);
    res.json({ok: true});
  });

  router.delete('/institution-categories/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid category ID.'});
    const cat = db.prepare('SELECT id, name FROM institution_categories WHERE id = ?').get(id) as
      | {id: number; name: string}
      | undefined;
    if (!cat) return res.status(404).json({error: 'Category not found.'});

    const refs = (db.prepare('SELECT COUNT(*) AS cnt FROM schools WHERE institution_category = ?').get(cat.name) as {cnt: number}).cnt;
    if (refs > 0) {
      return res.status(409).json({
        error: `Cannot delete "${cat.name}" because ${refs} institution record(s) still belong to this category. Reassign them or deactivate the category instead.`,
      });
    }

    db.prepare('DELETE FROM institution_categories WHERE id = ?').run(id);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'DELETE_INSTITUTION_CATEGORY',
      targetType: 'institution_category',
      targetId: id,
      details: cat.name,
      ipAddress: req.ip || '',
    });
    checkpointDb(db);
    res.json({ok: true});
  });

  router.delete('/schools/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid school ID.'});
    const permanent = String(req.query.permanent || '') === '1';

    if (permanent) {
      const row = db.prepare('SELECT id, name, is_archived FROM schools WHERE id = ?').get(id) as
        | {id: number; name: string; is_archived: number}
        | undefined;
      if (!row) return res.status(404).json({error: 'School not found.'});
      if (!row.is_archived) {
        return res.status(409).json({error: 'Archive the institution record first before permanent deletion.'});
      }
      const candRefs = (db.prepare('SELECT COUNT(*) AS cnt FROM candidates WHERE preferred_school_id = ?').get(id) as {cnt: number}).cnt;
      const userRefs = (db.prepare('SELECT COUNT(*) AS cnt FROM users WHERE assigned_school_id = ?').get(id) as {cnt: number}).cnt;
      const prospRefs = (db.prepare('SELECT COUNT(*) AS cnt FROM prospectuses WHERE school_id = ?').get(id) as {cnt: number}).cnt;
      if (candRefs > 0 || userRefs > 0 || prospRefs > 0) {
        return res.status(409).json({
          error: 'Cannot permanently delete: record is still referenced by candidates, staff accounts, or prospectuses. Keep it archived.',
        });
      }
      db.prepare('DELETE FROM schools WHERE id = ?').run(id);
      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'PERMANENT_DELETE_SCHOOL',
        targetType: 'school',
        targetId: id,
        details: row.name,
        ipAddress: req.ip || '',
      });
      checkpointDb(db);
      return res.json({ok: true, permanentlyDeleted: true});
    }

    const info = db
      .prepare("UPDATE schools SET is_archived = 1, verification_status = 'Archived', updated_at = datetime('now') WHERE id = ?")
      .run(id);
    if (info.changes === 0) return res.status(404).json({error: 'School not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'ARCHIVE_SCHOOL',
      targetType: 'school',
      targetId: id,
      ipAddress: req.ip || '',
    });
    checkpointDb(db);
    res.json({ok: true});
  });

  router.get('/export/schools.csv', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const rows = db.prepare('SELECT * FROM schools WHERE is_archived = 0 ORDER BY directory_section, region, name').all() as Array<
      Record<string, unknown>
    >;
    const headers = [
      'code',
      'name',
      'directory_section',
      'institution_category',
      'institution_type',
      'region',
      'district',
      'town',
      'category',
      'school_type',
      'boarding_status',
      'gender_policy',
      'stem_classification',
      'stem_focus',
      'training_programmes',
      'qualification_offered',
      'accreditation_status',
      'facilities',
      'admission_requirements',
      'published_fees',
      'application_info',
      'physical_address',
      'postal_address',
      'phone',
      'alt_phone',
      'whatsapp',
      'email',
      'website',
      'gps_location',
      'logo_url',
      'description',
      'source_of_info',
      'verification_status',
      'verified_at',
    ];
    const csv = [
      headers.join(','),
      ...rows.map((r) =>
        headers
          .map((h) => {
            if (h === 'training_programmes') {
              const list = parseJsonSafe<string[]>(r.training_programmes_json as string, []);
              return csvEscape(list.join('; '));
            }
            return csvEscape(r[h]);
          })
          .join(',')
      ),
    ].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="edutrust-ghana-institutions.csv"');
    res.send(csv);
  });

  router.post('/import/schools', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const {csvText} = req.body || {};
    if (typeof csvText !== 'string' || !csvText.trim()) {
      return res.status(400).json({error: 'CSV text is required.'});
    }
    const rows = parseCsvRows(csvText);
    if (rows.length < 2) {
      return res.status(400).json({error: 'CSV must include header row and at least one data row.'});
    }
    if (rows.length > 5001) {
      return res.status(400).json({error: 'CSV import is limited to 5,000 rows per batch.'});
    }
    const header = rows[0].map((h) => h.toLowerCase().trim());
    const idx = (col: string) => header.indexOf(col);
    const errors: string[] = [];
    const skippedDuplicates: string[] = [];
    let imported = 0;
    let updated = 0;

    const findByCode = db.prepare('SELECT id FROM schools WHERE lower(code) = lower(?)');
    const findByNameRegion = db.prepare(
      'SELECT id, code FROM schools WHERE lower(trim(name)) = lower(?) AND lower(trim(region)) = lower(?)'
    );

    const insertStmt = db.prepare(`
      INSERT INTO schools (
        code, name, region, district, town, category, school_type, boarding_status,
        gender_policy, directory_section, institution_category, institution_type, stem_classification, stem_focus,
        training_programmes_json, qualification_offered, accreditation_status, facilities, admission_requirements, published_fees, application_info,
        physical_address, postal_address, source_of_info, description, phone, alt_phone, whatsapp, email, website, gps_location, logo_url,
        verification_status, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const updateStmt = db.prepare(`
      UPDATE schools SET
        name = ?, region = ?, district = ?, town = ?, category = ?, school_type = ?,
        boarding_status = ?, gender_policy = ?, directory_section = ?, institution_category = ?, institution_type = ?,
        stem_classification = COALESCE(NULLIF(?, ''), stem_classification),
        stem_focus = COALESCE(NULLIF(?, ''), stem_focus),
        training_programmes_json = CASE WHEN ? != '[]' THEN ? ELSE training_programmes_json END,
        qualification_offered = COALESCE(NULLIF(?, ''), qualification_offered),
        accreditation_status = COALESCE(NULLIF(?, ''), accreditation_status),
        facilities = COALESCE(NULLIF(?, ''), facilities),
        admission_requirements = COALESCE(NULLIF(?, ''), admission_requirements),
        published_fees = COALESCE(NULLIF(?, ''), published_fees),
        application_info = COALESCE(NULLIF(?, ''), application_info),
        physical_address = COALESCE(NULLIF(?, ''), physical_address),
        postal_address = COALESCE(NULLIF(?, ''), postal_address),
        source_of_info = COALESCE(NULLIF(?, ''), source_of_info),
        description = ?,
        phone = COALESCE(NULLIF(?, ''), phone),
        alt_phone = COALESCE(NULLIF(?, ''), alt_phone),
        whatsapp = COALESCE(NULLIF(?, ''), whatsapp),
        email = COALESCE(NULLIF(?, ''), email),
        website = COALESCE(NULLIF(?, ''), website),
        gps_location = COALESCE(NULLIF(?, ''), gps_location),
        logo_url = COALESCE(NULLIF(?, ''), logo_url),
        updated_at = datetime('now')
      WHERE id = ?
    `);

    const tx = db.transaction(() => {
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        const code = idx('code') >= 0 ? (r[idx('code')] || '').trim() : '';
        const name = idx('name') >= 0 ? (r[idx('name')] || '').trim() : '';
        const region = idx('region') >= 0 ? (r[idx('region')] || '').trim() : '';
        const district = idx('district') >= 0 ? (r[idx('district')] || '').trim() : '';
        const town = idx('town') >= 0 ? (r[idx('town')] || '').trim() : '';
        if (!code || !name || !region || !district || !town) {
          errors.push(`Row ${i + 1}: Missing required code, name, region, district, or town.`);
          continue;
        }
        const rawCat = idx('category') >= 0 ? r[idx('category')].trim() : '';
        const category = ALLOWED_CATEGORIES.includes(rawCat) ? rawCat : 'Unclassified';
        const rawType = idx('school_type') >= 0 ? r[idx('school_type')].trim() : '';
        const schoolType = ALLOWED_TYPES.includes(rawType) ? rawType : 'Public';
        const rawBoard = idx('boarding_status') >= 0 ? r[idx('boarding_status')].trim() : '';
        const boarding = ALLOWED_BOARDING.includes(rawBoard) ? rawBoard : 'Boarding & Day';
        const gender = idx('gender_policy') >= 0 && r[idx('gender_policy')].trim() ? r[idx('gender_policy')].trim() : 'Mixed';
        const rawSection = idx('directory_section') >= 0 ? r[idx('directory_section')].trim().toUpperCase() : '';
        const dirSection =
          rawSection === 'TECHNICAL UNIVERSITY'
            ? 'Technical University'
            : rawSection === 'OTHER INSTITUTIONS'
              ? 'Other Institutions'
              : ALLOWED_SECTIONS.includes(rawSection)
                ? rawSection
                : category === 'Tertiary TVET'
                  ? 'Technical University'
                  : category === 'TVET'
                    ? 'TVET'
                    : 'SHS';
        const instCategory =
          idx('institution_category') >= 0 && r[idx('institution_category')].trim()
            ? r[idx('institution_category')].trim()
            : defaultInstitutionCategoryForSection(dirSection);
        const instType =
          idx('institution_type') >= 0 && r[idx('institution_type')].trim()
            ? r[idx('institution_type')].trim()
            : dirSection === 'TVET'
              ? 'Technical Institute'
              : dirSection === 'Technical University'
                ? 'Technical University'
                : dirSection === 'Other Institutions'
                  ? instCategory
                  : 'Senior High School';
        const stemClass = idx('stem_classification') >= 0 ? r[idx('stem_classification')].trim() : '';
        const stemFocus = idx('stem_focus') >= 0 ? r[idx('stem_focus')].trim() : '';
        const rawProgs = idx('training_programmes') >= 0 ? r[idx('training_programmes')].trim() : '';
        const progsJson = JSON.stringify(
          rawProgs ? rawProgs.split(/[;|]/).map((s) => s.trim()).filter(Boolean) : []
        );
        const qual = idx('qualification_offered') >= 0 ? r[idx('qualification_offered')].trim() : '';
        const accred = idx('accreditation_status') >= 0 ? r[idx('accreditation_status')].trim() : '';
        const facilities = idx('facilities') >= 0 ? r[idx('facilities')].trim() : '';
        const admissionReq = idx('admission_requirements') >= 0 ? r[idx('admission_requirements')].trim() : '';
        const publishedFees = idx('published_fees') >= 0 ? r[idx('published_fees')].trim() : '';
        const applicationInfo = idx('application_info') >= 0 ? r[idx('application_info')].trim() : '';
        const physicalAddress = idx('physical_address') >= 0 ? r[idx('physical_address')].trim() : '';
        const postalAddress = idx('postal_address') >= 0 ? r[idx('postal_address')].trim() : '';
        const rawSourceInfo = idx('source_of_info') >= 0 ? r[idx('source_of_info')].trim() : '';
        const sourceInfo = rawSourceInfo || 'Administrator CSV Import';
        const phone = idx('phone') >= 0 ? r[idx('phone')].trim() : '';
        const altPhone = idx('alt_phone') >= 0 ? r[idx('alt_phone')].trim() : '';
        const whatsapp = idx('whatsapp') >= 0 ? r[idx('whatsapp')].trim() : '';
        const email = idx('email') >= 0 ? r[idx('email')].trim() : '';
        const website = idx('website') >= 0 ? sanitizeExternalUrl(r[idx('website')]) : '';
        const gps = idx('gps_location') >= 0 ? r[idx('gps_location')].trim() : '';
        const logoUrl = idx('logo_url') >= 0 ? sanitizeExternalUrl(r[idx('logo_url')], false, true) : '';
        const rawVer = idx('verification_status') >= 0 ? r[idx('verification_status')].trim() : '';
        // Never auto-verify CSV rows that lack an explicit source_of_info
        const requestedVer =
          ALLOWED_VERIFICATION.includes(rawVer) && rawVer !== 'Archived' ? rawVer : 'Unverified';
        const verificationStatus =
          requestedVer === 'Verified' && !rawSourceInfo ? 'Provisional' : requestedVer;
        const rawVerifiedAt = idx('verified_at') >= 0 ? r[idx('verified_at')].trim() : '';
        const verifiedAt =
          /^\d{4}-\d{2}-\d{2}$/.test(rawVerifiedAt)
            ? rawVerifiedAt
            : verificationStatus === 'Verified' || verificationStatus === 'Provisional'
              ? getAccraNow().date
              : '';
        const desc =
          idx('description') >= 0 && r[idx('description')].trim()
            ? r[idx('description')].trim()
            : `${name} in ${town}, ${region}.`;

        const byCode = findByCode.get(code) as {id: number} | undefined;
        if (byCode) {
          updateStmt.run(
            name,
            region,
            district,
            town,
            category,
            schoolType,
            boarding,
            gender,
            dirSection,
            instCategory,
            instType,
            stemClass,
            stemFocus,
            progsJson,
            progsJson,
            qual,
            accred,
            facilities,
            admissionReq,
            publishedFees,
            applicationInfo,
            physicalAddress,
            postalAddress,
            rawSourceInfo,
            desc,
            phone,
            altPhone,
            whatsapp,
            email,
            website,
            gps,
            logoUrl,
            byCode.id
          );
          updated++;
          continue;
        }

        const byName = findByNameRegion.get(name, region) as {id: number; code: string} | undefined;
        if (byName) {
          skippedDuplicates.push(
            `Row ${i + 1}: Skipped duplicate "${name}" in ${region} (already stored under code ${byName.code}).`
          );
          continue;
        }

        insertStmt.run(
          code,
          name,
          region,
          district,
          town,
          category,
          schoolType,
          boarding,
          gender,
          dirSection,
          instCategory,
          instType,
          stemClass,
          stemFocus,
          progsJson,
          qual,
          accred,
          facilities,
          admissionReq,
          publishedFees,
          applicationInfo,
          physicalAddress,
          postalAddress,
          sourceInfo,
          desc,
          phone,
          altPhone,
          whatsapp,
          email,
          website,
          gps,
          logoUrl,
          verificationStatus,
          verifiedAt
        );
        imported++;
      }

      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'IMPORT_SCHOOLS_CSV',
        targetType: 'school',
        details: `Inserted ${imported}, updated ${updated}, skipped ${skippedDuplicates.length} duplicates, ${errors.length} errors.`,
        ipAddress: req.ip || '',
      });
    });
    tx();
    checkpointDb(db);

    res.json({imported, updated, skippedDuplicates, errors});
  });

  // --- PROGRAMMES, SUBJECTS, COMBINATIONS, ELIGIBILITY RULES, PROSPECTUSES ---
  router.get('/programmes', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const programmes = db.prepare('SELECT * FROM programmes ORDER BY is_archived ASC, id ASC').all();
    const subjects = db.prepare('SELECT * FROM subjects ORDER BY subject_type, name').all();
    const combinations = db
      .prepare(
        `SELECT sc.*, p.name AS programme_name FROM subject_combinations sc JOIN programmes p ON p.id = sc.programme_id ORDER BY sc.id ASC`
      )
      .all();
    const rules = db
      .prepare(
        `SELECT er.*, p.name AS programme_name FROM eligibility_rules er LEFT JOIN programmes p ON p.id = er.programme_id ORDER BY er.id ASC`
      )
      .all();
    const prospectuses = db
      .prepare(
        `SELECT p.id, p.school_id, p.academic_year, p.title, p.version_label, p.status, p.reporting_date, p.pdf_url, p.fees_summary, p.published_at, s.name AS school_name
         FROM prospectuses p LEFT JOIN schools s ON s.id = p.school_id ORDER BY p.id DESC`
      )
      .all();
    res.json({programmes, subjects, combinations, rules, prospectuses});
  });

  router.post('/programmes', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const b = req.body || {};
    if (!b.name || !b.description) {
      return res.status(400).json({error: 'Programme name and description are required.'});
    }
    const cleanName = String(b.name).trim();
    const slug = String(b.slug || cleanName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    const dup = db.prepare('SELECT id FROM programmes WHERE slug = ? OR lower(name) = lower(?)').get(slug, cleanName);
    if (dup) {
      return res.status(409).json({error: `Programme "${cleanName}" already exists.`});
    }

    const info = db
      .prepare(
        `INSERT INTO programmes (
          slug, name, classification, description, objectives,
          core_subjects_json, elective_subjects_json, skills_json,
          careers_json, tertiary_courses_json, further_study_json, industries_json, is_published
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        slug,
        cleanName,
        b.classification || 'Official SHS Programme',
        String(b.description).trim(),
        String(b.objectives || '').trim(),
        JSON.stringify(Array.isArray(b.core_subjects) ? b.core_subjects : ['English Language', 'Core Mathematics', 'Integrated Science', 'Social Studies']),
        JSON.stringify(Array.isArray(b.elective_subjects) ? b.elective_subjects : []),
        JSON.stringify(Array.isArray(b.skills) ? b.skills : []),
        JSON.stringify(Array.isArray(b.careers) ? b.careers : []),
        JSON.stringify(Array.isArray(b.tertiary_courses) ? b.tertiary_courses : []),
        JSON.stringify(Array.isArray(b.further_study) ? b.further_study : []),
        JSON.stringify(Array.isArray(b.industries) ? b.industries : []),
        b.is_published === false ? 0 : 1
      );
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'CREATE_PROGRAMME',
      targetType: 'programme',
      targetId: Number(info.lastInsertRowid),
      details: cleanName,
      ipAddress: req.ip || '',
    });
    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.put('/programmes/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    const b = req.body || {};
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid programme ID.'});
    const info = db
      .prepare(
        `UPDATE programmes SET
          name = COALESCE(?, name),
          classification = COALESCE(?, classification),
          description = COALESCE(?, description),
          objectives = COALESCE(?, objectives),
          elective_subjects_json = COALESCE(?, elective_subjects_json),
          careers_json = COALESCE(?, careers_json),
          tertiary_courses_json = COALESCE(?, tertiary_courses_json),
          is_published = COALESCE(?, is_published),
          is_archived = COALESCE(?, is_archived),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        b.name ?? null,
        b.classification ?? null,
        b.description ?? null,
        b.objectives ?? null,
        Array.isArray(b.elective_subjects) ? JSON.stringify(b.elective_subjects) : null,
        Array.isArray(b.careers) ? JSON.stringify(b.careers) : null,
        Array.isArray(b.tertiary_courses) ? JSON.stringify(b.tertiary_courses) : null,
        typeof b.is_published === 'number' ? b.is_published : null,
        typeof b.is_archived === 'number' ? b.is_archived : null,
        id
      );
    if (info.changes === 0) return res.status(404).json({error: 'Programme not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_PROGRAMME',
      targetType: 'programme',
      targetId: id,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  router.post('/subjects', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const {code, name, subject_type, category, description} = req.body || {};
    if (!code || !name) return res.status(400).json({error: 'Subject code and name required.'});
    const cleanCode = String(code).trim().toUpperCase();
    const cleanName = String(name).trim();
    const dup = db
      .prepare('SELECT id FROM subjects WHERE code = ? OR lower(name) = lower(?)')
      .get(cleanCode, cleanName);
    if (dup) {
      return res.status(409).json({error: `Subject code ${cleanCode} or name "${cleanName}" already exists.`});
    }
    const info = db
      .prepare('INSERT INTO subjects (code, name, subject_type, category, description) VALUES (?, ?, ?, ?, ?)')
      .run(cleanCode, cleanName, subject_type || 'Elective', category || 'General', String(description || ''));
    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.post('/combinations', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const {programme_id, title, subjects, status, requirements, conflicts_note, careers, tertiary} = req.body || {};
    if (!programme_id || !title || !Array.isArray(subjects) || subjects.length === 0) {
      return res.status(400).json({error: 'Programme, title, and subjects array are required.'});
    }
    const info = db
      .prepare(
        `INSERT INTO subject_combinations (programme_id, title, subjects_json, status, requirements, conflicts_note, careers_json, tertiary_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(programme_id),
        String(title).trim(),
        JSON.stringify(subjects),
        status === 'Recommended' ? 'Recommended' : 'Approved',
        String(requirements || ''),
        String(conflicts_note || ''),
        JSON.stringify(Array.isArray(careers) ? careers : []),
        JSON.stringify(Array.isArray(tertiary) ? tertiary : [])
      );
    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.put('/eligibility-rules/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid rule ID.'});
    const {max_aggregate_guidance, notes, is_active} = req.body || {};
    const info = db
      .prepare(
        `UPDATE eligibility_rules SET
          max_aggregate_guidance = COALESCE(?, max_aggregate_guidance),
          notes = COALESCE(?, notes),
          is_active = COALESCE(?, is_active),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        max_aggregate_guidance !== undefined ? Number(max_aggregate_guidance) : null,
        notes ?? null,
        typeof is_active === 'number' ? is_active : null,
        id
      );
    if (info.changes === 0) return res.status(404).json({error: 'Eligibility rule not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_ELIGIBILITY_RULE',
      targetType: 'eligibility_rule',
      targetId: id,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  router.post('/prospectuses', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const b = req.body || {};
    if (!b.academic_year || !b.title || !b.version_label) {
      return res.status(400).json({error: 'Academic year, title, and version label are required.'});
    }
    const defaultDocs = [
      'CSSPS Placement Form / Official Admission Letter',
      'Completed School Admission & Bio-Data Forms',
      'Passport-size photographs',
    ];
    const safePdfUrl = sanitizeExternalUrl(b.pdf_url, false, true);
    const info = db
      .prepare(
        `INSERT INTO prospectuses (
          school_id, academic_year, title, version_label, status, reporting_date,
          orientation_info, uniform_notes, rules_notes, pdf_url, fees_summary, documents_json, items_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        b.school_id ? Number(b.school_id) : null,
        String(b.academic_year).trim(),
        String(b.title).trim(),
        String(b.version_label).trim(),
        b.status === 'Archived' ? 'Archived' : 'Published',
        String(b.reporting_date || ''),
        String(b.orientation_info || ''),
        String(b.uniform_notes || ''),
        String(b.rules_notes || ''),
        safePdfUrl,
        String(b.fees_summary || ''),
        JSON.stringify(Array.isArray(b.documents) && b.documents.length > 0 ? b.documents : defaultDocs),
        JSON.stringify(b.items || {})
      );
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'CREATE_PROSPECTUS',
      targetType: 'prospectus',
      targetId: Number(info.lastInsertRowid),
      details: `${b.title} (${b.academic_year})`,
      ipAddress: req.ip || '',
    });
    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.put('/prospectuses/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid prospectus ID.'});
    const b = req.body || {};
    const info = db
      .prepare(
        `UPDATE prospectuses SET
          pdf_url = COALESCE(?, pdf_url),
          fees_summary = COALESCE(?, fees_summary),
          reporting_date = COALESCE(?, reporting_date),
          orientation_info = COALESCE(?, orientation_info),
          uniform_notes = COALESCE(?, uniform_notes),
          rules_notes = COALESCE(?, rules_notes),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        typeof b.pdf_url === 'string' ? sanitizeExternalUrl(b.pdf_url, false, true) : null,
        typeof b.fees_summary === 'string' ? b.fees_summary.trim() : null,
        typeof b.reporting_date === 'string' ? b.reporting_date.trim() : null,
        typeof b.orientation_info === 'string' ? b.orientation_info.trim() : null,
        typeof b.uniform_notes === 'string' ? b.uniform_notes.trim() : null,
        typeof b.rules_notes === 'string' ? b.rules_notes.trim() : null,
        id
      );
    if (info.changes === 0) return res.status(404).json({error: 'Prospectus not found.'});
    res.json({ok: true});
  });

  router.patch('/prospectuses/:id/status', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid prospectus ID.'});
    const status = req.body?.status === 'Archived' ? 'Archived' : 'Published';
    const info = db.prepare("UPDATE prospectuses SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id);
    if (info.changes === 0) return res.status(404).json({error: 'Prospectus not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_PROSPECTUS_STATUS',
      targetType: 'prospectus',
      targetId: id,
      details: `Status -> ${status}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  // --- EDUCATIONAL CONTENT (STEM TOPICS, TVET FIELDS, CAREER PATHWAYS) ---
  router.get('/content', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const stemTopics = db
      .prepare('SELECT id, slug, title, domain, explanation, is_published, updated_at FROM stem_topics ORDER BY id ASC')
      .all();
    const tvetFields = db
      .prepare('SELECT id, slug, title, category, overview, certification_info, is_published, updated_at FROM tvet_fields ORDER BY id ASC')
      .all();
    const careerPathways = db
      .prepare('SELECT id, slug, title, description, is_published, updated_at FROM career_pathways ORDER BY id ASC')
      .all();
    res.json({stemTopics, tvetFields, careerPathways});
  });

  router.post('/content/:kind', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const kind = String(req.params.kind || '').toLowerCase();
    const b = req.body || {};
    const title = String(b.title || '').trim();
    if (!title) return res.status(400).json({error: 'Title is required.'});
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${Date.now().toString(36).slice(-4)}`;

    if (kind === 'stem') {
      const domain = String(b.domain || 'STEM & Applied Science').trim();
      const explanation = String(b.explanation || '').trim();
      if (!explanation) return res.status(400).json({error: 'Explanation is required for STEM topic.'});
      const info = db
        .prepare('INSERT INTO stem_topics (slug, title, domain, explanation, is_published) VALUES (?, ?, ?, ?, 1)')
        .run(slug, title, domain, explanation);
      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'CREATE_STEM_TOPIC',
        targetType: 'stem_topic',
        targetId: Number(info.lastInsertRowid),
        details: title,
        ipAddress: req.ip || '',
      });
      return res.status(201).json({id: Number(info.lastInsertRowid)});
    }

    if (kind === 'tvet') {
      const category = String(b.category || 'Engineering & Trades').trim();
      const overview = String(b.overview || '').trim();
      if (!overview) return res.status(400).json({error: 'Overview is required for TVET field.'});
      const info = db
        .prepare(
          'INSERT INTO tvet_fields (slug, title, category, distinction_note, overview, certification_info, is_published) VALUES (?, ?, ?, ?, ?, ?, 1)'
        )
        .run(
          slug,
          title,
          category,
          'CTVET / Ghana TVET Service pre-tertiary trade pathway.',
          overview,
          String(b.certification_info || 'National Certificate I & II / CTVET')
        );
      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'CREATE_TVET_FIELD',
        targetType: 'tvet_field',
        targetId: Number(info.lastInsertRowid),
        details: title,
        ipAddress: req.ip || '',
      });
      return res.status(201).json({id: Number(info.lastInsertRowid)});
    }

    if (kind === 'career') {
      const description = String(b.description || '').trim();
      if (!description) return res.status(400).json({error: 'Description is required for career pathway.'});
      const info = db
        .prepare('INSERT INTO career_pathways (slug, title, description, is_published) VALUES (?, ?, ?, 1)')
        .run(slug, title, description);
      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'CREATE_CAREER_PATHWAY',
        targetType: 'career_pathway',
        targetId: Number(info.lastInsertRowid),
        details: title,
        ipAddress: req.ip || '',
      });
      return res.status(201).json({id: Number(info.lastInsertRowid)});
    }

    return res.status(400).json({error: 'Unsupported content type.'});
  });

  router.patch('/content/:kind/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const kind = String(req.params.kind || '').toLowerCase();
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid content ID.'});
    const isPub = req.body?.is_published ? 1 : 0;
    const table =
      kind === 'stem' ? 'stem_topics' : kind === 'tvet' ? 'tvet_fields' : kind === 'career' ? 'career_pathways' : null;
    if (!table) return res.status(400).json({error: 'Unsupported content type.'});

    const info = db.prepare(`UPDATE ${table} SET is_published = ?, updated_at = datetime('now') WHERE id = ?`).run(isPub, id);
    if (info.changes === 0) return res.status(404).json({error: 'Content record not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'TOGGLE_EDUCATIONAL_CONTENT',
      targetType: table,
      targetId: id,
      details: `is_published -> ${isPub}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  // --- CANDIDATES MANAGEMENT (STRICTLY PRIVATE: Super Admin, Admin & Teacher ONLY) ---
  router.get('/candidates', requireRole(...CANDIDATE_ROLES), (req, res) => {
    const {q, region, exam_year} = req.query;
    let sql = `
      SELECT c.*, s.name AS preferred_school_name
      FROM candidates c
      LEFT JOIN schools s ON s.id = c.preferred_school_id
      WHERE c.is_archived = 0
    `;
    const params: unknown[] = [];

    if (req.user?.role === 'teacher' && req.user.assigned_school_id) {
      sql += ' AND (c.preferred_school_id = ? OR c.assigned_teacher_id = ?)';
      params.push(req.user.assigned_school_id, req.user.id);
    }
    if (typeof q === 'string' && q.trim()) {
      sql += ' AND (c.full_name LIKE ? OR c.candidate_code LIKE ? OR c.current_school LIKE ?)';
      const like = `%${q.trim()}%`;
      params.push(like, like, like);
    }
    if (typeof region === 'string' && region && region !== 'All') {
      sql += ' AND c.region = ?';
      params.push(region);
    }
    if (typeof exam_year === 'string' && exam_year && exam_year !== 'All') {
      sql += ' AND c.exam_year = ?';
      params.push(Number(exam_year));
    }
    sql += ' ORDER BY c.id DESC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    res.json({
      candidates: rows.map((c) => ({
        ...c,
        core_grades: parseJsonSafe<Record<string, number>>(c.core_grades_json as string, {}),
        elective_grades: parseJsonSafe<Record<string, number>>(c.elective_grades_json as string, {}),
      })),
    });
  });

  router.get('/candidates/:id', requireRole(...CANDIDATE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid candidate ID.'});

    const row = db
      .prepare(
        `SELECT c.*, s.name AS preferred_school_name
         FROM candidates c
         LEFT JOIN schools s ON s.id = c.preferred_school_id
         WHERE c.id = ? AND c.is_archived = 0`
      )
      .get(id) as
      | (Record<string, unknown> & {preferred_school_id: number | null; assigned_teacher_id: number | null})
      | undefined;

    if (!row) return res.status(404).json({error: 'Candidate record not found.'});
    if (!canAccessCandidate(req.user, row)) {
      return res.status(403).json({error: 'You are not authorised to view this candidate record.'});
    }

    res.json({
      candidate: {
        ...row,
        core_grades: parseJsonSafe<Record<string, number>>(row.core_grades_json as string, {}),
        elective_grades: parseJsonSafe<Record<string, number>>(row.elective_grades_json as string, {}),
      },
    });
  });

  router.post('/candidates', requireRole(...CANDIDATE_ROLES), (req, res) => {
    const b = req.body || {};
    if (!b.candidate_code || !b.full_name || !b.region || !b.exam_year) {
      return res.status(400).json({error: 'Candidate ID, full name, region, and exam year are required.'});
    }
    const cleanCode = String(b.candidate_code).trim();
    const dup = db.prepare('SELECT id FROM candidates WHERE candidate_code = ?').get(cleanCode);
    if (dup) {
      return res.status(409).json({error: `Candidate ID ${cleanCode} already exists.`});
    }
    const preferredSchoolId = b.preferred_school_id ? Number(b.preferred_school_id) : null;
    const aggScore =
      b.aggregate_score !== undefined && b.aggregate_score !== '' && b.aggregate_score !== null
        ? Number(b.aggregate_score)
        : null;
    if (aggScore !== null && (!Number.isInteger(aggScore) || aggScore < 6 || aggScore > 54)) {
      return res.status(400).json({error: 'BECE aggregate score must be between 6 and 54.'});
    }

    const info = db
      .prepare(
        `INSERT INTO candidates (
          candidate_code, full_name, gender, dob, current_school, region, district, exam_year,
          core_grades_json, elective_grades_json, aggregate_score, preferred_programme,
          preferred_school_id, eligibility_status, admin_notes, assigned_teacher_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        cleanCode,
        String(b.full_name).trim(),
        String(b.gender || ''),
        String(b.dob || ''),
        String(b.current_school || ''),
        String(b.region).trim(),
        String(b.district || ''),
        Number(b.exam_year),
        JSON.stringify(b.core_grades && typeof b.core_grades === 'object' ? b.core_grades : {}),
        JSON.stringify(b.elective_grades && typeof b.elective_grades === 'object' ? b.elective_grades : {}),
        aggScore,
        String(b.preferred_programme || ''),
        preferredSchoolId,
        String(b.eligibility_status || 'Pending Review'),
        String(b.admin_notes || ''),
        req.user?.role === 'teacher' ? req.user.id : null
      );

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'CREATE_CANDIDATE',
      targetType: 'candidate',
      targetId: Number(info.lastInsertRowid),
      details: cleanCode,
      ipAddress: req.ip || '',
    });

    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  const handleUpdateCandidate = (req: import('express').Request, res: import('express').Response) => {
    const id = Number(req.params.id);
    const b = req.body || {};
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid candidate ID.'});

    const existing = db
      .prepare('SELECT id, candidate_code, preferred_school_id, assigned_teacher_id FROM candidates WHERE id = ?')
      .get(id) as
      | {id: number; candidate_code: string; preferred_school_id: number | null; assigned_teacher_id: number | null}
      | undefined;

    if (!existing) return res.status(404).json({error: 'Candidate record not found.'});
    if (!canAccessCandidate(req.user, existing)) {
      return res.status(403).json({error: 'You are not authorised to modify this candidate record.'});
    }

    const aggScore =
      b.aggregate_score === undefined
        ? null
        : b.aggregate_score === '' || b.aggregate_score === null
          ? null
          : Number(b.aggregate_score);
    if (aggScore !== null && (!Number.isInteger(aggScore) || aggScore < 6 || aggScore > 54)) {
      return res.status(400).json({error: 'BECE aggregate score must be between 6 and 54.'});
    }

    const preferredSchoolIdProvided = b.preferred_school_id !== undefined;
    const nextPreferredSchoolId = preferredSchoolIdProvided
      ? b.preferred_school_id
        ? Number(b.preferred_school_id)
        : null
      : existing.preferred_school_id;

    db.prepare(
      `UPDATE candidates SET
        full_name = COALESCE(?, full_name),
        gender = COALESCE(?, gender),
        dob = COALESCE(?, dob),
        current_school = COALESCE(?, current_school),
        region = COALESCE(?, region),
        district = COALESCE(?, district),
        exam_year = COALESCE(?, exam_year),
        core_grades_json = COALESCE(?, core_grades_json),
        elective_grades_json = COALESCE(?, elective_grades_json),
        aggregate_score = COALESCE(?, aggregate_score),
        preferred_programme = COALESCE(?, preferred_programme),
        preferred_school_id = ?,
        eligibility_status = COALESCE(?, eligibility_status),
        admin_notes = COALESCE(?, admin_notes),
        is_archived = COALESCE(?, is_archived),
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      b.full_name ?? null,
      b.gender ?? null,
      b.dob ?? null,
      b.current_school ?? null,
      b.region ?? null,
      b.district ?? null,
      b.exam_year !== undefined && b.exam_year !== '' ? Number(b.exam_year) : null,
      b.core_grades && typeof b.core_grades === 'object' ? JSON.stringify(b.core_grades) : null,
      b.elective_grades && typeof b.elective_grades === 'object' ? JSON.stringify(b.elective_grades) : null,
      aggScore,
      b.preferred_programme ?? null,
      nextPreferredSchoolId,
      b.eligibility_status ?? null,
      b.admin_notes ?? null,
      typeof b.is_archived === 'number' ? b.is_archived : null,
      id
    );

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_CANDIDATE',
      targetType: 'candidate',
      targetId: id,
      details: existing.candidate_code,
      ipAddress: req.ip || '',
    });

    res.json({ok: true});
  };

  router.put('/candidates/:id', requireRole(...CANDIDATE_ROLES), handleUpdateCandidate);
  router.patch('/candidates/:id', requireRole(...CANDIDATE_ROLES), handleUpdateCandidate);

  router.delete('/candidates/:id', requireRole(...CANDIDATE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid candidate ID.'});

    const existing = db
      .prepare('SELECT id, candidate_code, preferred_school_id, assigned_teacher_id FROM candidates WHERE id = ?')
      .get(id) as
      | {id: number; candidate_code: string; preferred_school_id: number | null; assigned_teacher_id: number | null}
      | undefined;

    if (!existing) return res.status(404).json({error: 'Candidate record not found.'});
    if (!canAccessCandidate(req.user, existing)) {
      return res.status(403).json({error: 'You are not authorised to archive this candidate record.'});
    }

    db.prepare("UPDATE candidates SET is_archived = 1, updated_at = datetime('now') WHERE id = ?").run(id);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'ARCHIVE_CANDIDATE',
      targetType: 'candidate',
      targetId: id,
      details: existing.candidate_code,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  router.get('/export/candidates.csv', requireRole(...CANDIDATE_ROLES), (req, res) => {
    let sql = 'SELECT * FROM candidates WHERE is_archived = 0';
    const params: unknown[] = [];
    if (req.user?.role === 'teacher' && req.user.assigned_school_id) {
      sql += ' AND (preferred_school_id = ? OR assigned_teacher_id = ?)';
      params.push(req.user.assigned_school_id, req.user.id);
    }
    sql += ' ORDER BY id DESC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    const headers = [
      'candidate_code',
      'full_name',
      'gender',
      'current_school',
      'region',
      'district',
      'exam_year',
      'aggregate_score',
      'preferred_programme',
      'eligibility_status',
    ];
    const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(','))].join('\n');

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'EXPORT_CANDIDATES_CSV',
      targetType: 'candidate',
      details: `Exported ${rows.length} authorised candidate rows.`,
      ipAddress: req.ip || '',
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="edutrust-ghana-candidates.csv"');
    res.send(csv);
  });

  // --- SUPPORT REQUESTS (ADMIN ONLY) ---
  router.get('/support', requireRole(...ADMIN_ROLES), (_req, res) => {
    const tickets = db.prepare('SELECT * FROM support_requests ORDER BY id DESC').all();
    res.json({tickets});
  });

  router.patch('/support/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid ticket ID.'});
    const {status, admin_response} = req.body || {};
    const safeStatus = ['Open', 'In Review', 'Resolved'].includes(status) ? status : null;
    const info = db
      .prepare(
        `UPDATE support_requests SET
          status = COALESCE(?, status),
          admin_response = COALESCE(?, admin_response),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(safeStatus, admin_response ?? null, id);
    if (info.changes === 0) return res.status(404).json({error: 'Support ticket not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_SUPPORT_TICKET',
      targetType: 'support_request',
      targetId: id,
      details: `Status -> ${safeStatus || 'updated'}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  // --- ADVERTISING & PAYMENTS (ADMIN ONLY) ---
  router.get('/ads', requireRole(...ADMIN_ROLES), (_req, res) => {
    const ads = db
      .prepare(
        `SELECT a.*, s.name AS school_name
         FROM advertisements a
         LEFT JOIN schools s ON s.id = a.school_id
         ORDER BY a.id DESC`
      )
      .all();
    const advertisers = db.prepare('SELECT * FROM advertisers ORDER BY id DESC').all();
    const enquiries = db.prepare('SELECT * FROM ad_enquiries ORDER BY id DESC').all();
    const payments = db
      .prepare(
        `SELECT p.*, a.title AS ad_title, a.advertiser_name
         FROM ad_payments p
         JOIN advertisements a ON a.id = p.advertisement_id
         ORDER BY p.id DESC`
      )
      .all();
    res.json({
      ads,
      advertisers,
      enquiries,
      payments,
      gatewayConfig: {
        paystackConfigured: isValidPaymentSecret(process.env.PAYSTACK_SECRET_KEY),
        flutterwaveConfigured: isValidPaymentSecret(process.env.FLUTTERWAVE_SECRET_KEY),
        hubtelConfigured: Boolean(
          process.env.HUBTEL_CLIENT_ID?.trim() &&
            process.env.HUBTEL_CLIENT_SECRET?.trim() &&
            isValidPaymentSecret(process.env.PAYMENT_WEBHOOK_SECRET)
        ),
      },
    });
  });

  router.post('/advertisers', requireRole(...ADMIN_ROLES), (req, res) => {
    const b = req.body || {};
    if (!b.organization_name || !b.contact_name || !b.contact_email) {
      return res.status(400).json({error: 'Organisation name, contact person, and contact email are required.'});
    }
    const safeEmail = String(b.contact_email).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeEmail)) {
      return res.status(400).json({error: 'Valid advertiser contact email is required.'});
    }
    const info = db
      .prepare(
        `INSERT INTO advertisers (organization_name, category, contact_name, contact_email, contact_phone, website, is_verified)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(b.organization_name).trim(),
        String(b.category || 'Educational Institution').trim(),
        String(b.contact_name).trim(),
        safeEmail,
        String(b.contact_phone || '').trim(),
        sanitizeExternalUrl(b.website),
        b.is_verified ? 1 : 0
      );
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'REGISTER_ADVERTISER',
      targetType: 'advertiser',
      targetId: Number(info.lastInsertRowid),
      details: String(b.organization_name).trim(),
      ipAddress: req.ip || '',
    });
    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.patch('/advertisers/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid advertiser ID.'});
    const verified = req.body?.is_verified ? 1 : 0;
    const info = db.prepare('UPDATE advertisers SET is_verified = ? WHERE id = ?').run(verified, id);
    if (info.changes === 0) return res.status(404).json({error: 'Advertiser not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'VERIFY_ADVERTISER',
      targetType: 'advertiser',
      targetId: id,
      details: `is_verified -> ${verified}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  const ALLOWED_AD_FORMATS = [
    'Sponsored School Profile',
    'Admission Announcement',
    'Open-Day Promotion',
    'Educational Banner',
    'Sponsored Programme',
    'Product Promotion',
    'Advertiser Listing',
  ];
  const ALLOWED_AD_PLACEMENTS = [
    'Dashboard',
    'School Directory',
    'Programme Guide',
    'STEM',
    'TVET',
    'Admission Prospectus',
    'Career Guidance',
    'Footer',
  ];
  const ALLOWED_AD_STATUSES = ['Pending', 'Approved', 'Paused', 'Rejected', 'Expired'];

  router.post('/ads', requireRole(...ADMIN_ROLES), (req, res) => {
    const b = req.body || {};
    if (!b.advertiser_name || !b.title || !b.description || !b.destination_url || !b.start_date || !b.end_date) {
      return res.status(400).json({error: 'Advertiser name, title, description, destination URL, and dates are required.'});
    }
    const safeDestUrl = sanitizeExternalUrl(b.destination_url, true);
    if (!safeDestUrl) {
      return res.status(400).json({error: 'Destination URL must be a valid https:// or http:// address (or #section).'});
    }
    if (String(b.start_date) > String(b.end_date)) {
      return res.status(400).json({error: 'Campaign end date must be on or after start date.'});
    }
    const safeFormat = b.format ? String(b.format) : 'Educational Banner';
    if (!ALLOWED_AD_FORMATS.includes(safeFormat)) {
      return res.status(400).json({error: 'Unsupported advertisement format.'});
    }
    const safePlacement = b.placement ? String(b.placement) : 'School Directory';
    if (!ALLOWED_AD_PLACEMENTS.includes(safePlacement)) {
      return res.status(400).json({error: 'Unsupported advertisement placement.'});
    }
    const safeApprovalStatus = b.approval_status ? String(b.approval_status) : 'Pending';
    if (!ALLOWED_AD_STATUSES.includes(safeApprovalStatus)) {
      return res.status(400).json({error: 'Unsupported advertisement approval status.'});
    }
    const advertiserId = b.advertiser_id ? Number(b.advertiser_id) : null;
    const schoolId = b.school_id ? Number(b.school_id) : null;
    const info = db
      .prepare(
        `INSERT INTO advertisements (
          advertiser_id, advertiser_name, title, description, format, category, placement,
          destination_url, banner_url, school_id, start_date, end_date, fee_ghs, approval_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        advertiserId && Number.isInteger(advertiserId) ? advertiserId : null,
        String(b.advertiser_name).trim(),
        String(b.title).trim(),
        String(b.description).trim(),
        safeFormat,
        String(b.category || 'Education'),
        safePlacement,
        safeDestUrl,
        sanitizeExternalUrl(b.banner_url, false, true),
        schoolId && Number.isInteger(schoolId) ? schoolId : null,
        String(b.start_date),
        String(b.end_date),
        Number(b.fee_ghs || 0),
        safeApprovalStatus
      );
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'CREATE_ADVERTISEMENT',
      targetType: 'advertisement',
      targetId: Number(info.lastInsertRowid),
      details: b.title,
      ipAddress: req.ip || '',
    });
    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.patch('/ads/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid advertisement ID.'});
    const b = req.body || {};
    if (b.approval_status !== undefined && !ALLOWED_AD_STATUSES.includes(String(b.approval_status))) {
      return res.status(400).json({error: 'Unsupported advertisement approval status.'});
    }
    if (b.placement !== undefined && !ALLOWED_AD_PLACEMENTS.includes(String(b.placement))) {
      return res.status(400).json({error: 'Unsupported advertisement placement.'});
    }
    const info = db
      .prepare(
        `UPDATE advertisements SET
          approval_status = COALESCE(?, approval_status),
          placement = COALESCE(?, placement),
          fee_ghs = COALESCE(?, fee_ghs),
          start_date = COALESCE(?, start_date),
          end_date = COALESCE(?, end_date),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        b.approval_status ?? null,
        b.placement ?? null,
        b.fee_ghs !== undefined ? Number(b.fee_ghs) : null,
        b.start_date ?? null,
        b.end_date ?? null,
        id
      );
    if (info.changes === 0) return res.status(404).json({error: 'Advertisement not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_ADVERTISEMENT',
      targetType: 'advertisement',
      targetId: id,
      details: `Status: ${b.approval_status || 'updated'}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  router.delete('/ads/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid advertisement ID.'});
    const info = db.prepare('DELETE FROM advertisements WHERE id = ?').run(id);
    if (info.changes === 0) return res.status(404).json({error: 'Advertisement not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'DELETE_ADVERTISEMENT',
      targetType: 'advertisement',
      targetId: id,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  router.patch('/ad-enquiries/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid enquiry ID.'});
    const status = ['New', 'Contacted', 'Approved', 'Declined'].includes(req.body?.status)
      ? req.body.status
      : 'Contacted';
    const info = db.prepare('UPDATE ad_enquiries SET status = ? WHERE id = ?').run(status, id);
    if (info.changes === 0) return res.status(404).json({error: 'Advertising enquiry not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_AD_ENQUIRY',
      targetType: 'ad_enquiry',
      targetId: id,
      details: `Status -> ${status}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  router.post('/payments', requireRole(...ADMIN_ROLES), (req, res) => {
    const {advertisement_id, provider, reference, amount_ghs, notes} = req.body || {};
    if (!advertisement_id || !reference || !amount_ghs) {
      return res.status(400).json({error: 'Advertisement, payment reference, and GHS amount are required.'});
    }
    const amt = Number(amount_ghs);
    if (!Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({error: 'Payment amount must be greater than zero.'});
    }
    const adExists = db.prepare('SELECT id FROM advertisements WHERE id = ?').get(Number(advertisement_id));
    if (!adExists) {
      return res.status(404).json({error: 'Referenced advertisement does not exist.'});
    }
    const cleanRef = String(reference).trim();
    const dupRef = db.prepare('SELECT id FROM ad_payments WHERE reference = ?').get(cleanRef);
    if (dupRef) {
      return res.status(409).json({error: `Payment reference ${cleanRef} already exists.`});
    }

    const safeProvider = ['Manual', 'Paystack', 'Flutterwave', 'Hubtel'].includes(provider) ? provider : 'Manual';
    // Never fabricate external gateway verification: external providers stay 'Pending' until signed webhook arrives
    const status = safeProvider === 'Manual' ? 'Recorded' : 'Pending';
    const info = db
      .prepare(
        `INSERT INTO ad_payments (advertisement_id, provider, reference, amount_ghs, status, notes, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(advertisement_id),
        safeProvider,
        cleanRef,
        amt,
        status,
        String(notes || ''),
        req.user?.id ?? null
      );
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'RECORD_AD_PAYMENT',
      targetType: 'ad_payment',
      targetId: Number(info.lastInsertRowid),
      details: `${safeProvider} GHS ${amt.toFixed(2)} (${cleanRef})`,
      ipAddress: req.ip || '',
    });
    res.status(201).json({id: Number(info.lastInsertRowid), status});
  });

  router.get('/export/ad-revenue.csv', requireRole(...ADMIN_ROLES), (_req, res) => {
    const rows = db
      .prepare(
        `SELECT p.reference, a.advertiser_name, a.title, p.provider, p.amount_ghs, p.currency, p.status, p.paid_at, a.impressions_count, a.clicks_count
         FROM ad_payments p
         JOIN advertisements a ON a.id = p.advertisement_id
         ORDER BY p.paid_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    const headers = [
      'reference',
      'advertiser_name',
      'title',
      'provider',
      'amount_ghs',
      'currency',
      'status',
      'paid_at',
      'impressions_count',
      'clicks_count',
    ];
    const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="edutrust-ghana-ad-revenue.csv"');
    res.send(csv);
  });

  // --- FILE UPLOADS WITH MAGIC BYTE INSPECTION ---
  router.post('/upload', requireRole(...UPLOAD_ROLES), upload.single('file'), (req, res) => {
    if (!req.file) {
      return res.status(400).json({error: 'No valid file uploaded.'});
    }
    const ext = path.extname(req.file.originalname).toLowerCase();
    const magicCheck = validateUploadedFileMagicBytes(req.file.path, ext);
    if (!magicCheck.valid) {
      try {
        fs.unlinkSync(req.file.path);
      } catch {
        // ignore cleanup failure
      }
      return res.status(400).json({error: magicCheck.reason || 'Uploaded file failed security validation.'});
    }

    const rawSchoolId = req.body?.school_id;
    let validSchoolId: number | null = null;
    if (rawSchoolId !== undefined && rawSchoolId !== null && String(rawSchoolId).trim() !== '') {
      const parsedId = Number(rawSchoolId);
      if (!Number.isInteger(parsedId) || parsedId <= 0) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // ignore cleanup failure
        }
        return res.status(400).json({error: 'Invalid institution ID for upload.'});
      }
      const schoolExists = db.prepare('SELECT id FROM schools WHERE id = ?').get(parsedId);
      if (!schoolExists) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // ignore cleanup failure
        }
        return res.status(400).json({error: 'Referenced institution for upload does not exist.'});
      }
      validSchoolId = parsedId;
    }

    const safeOriginalName =
      path.basename(req.file.originalname).replace(/[\r\n\t\0]/g, '').slice(0, 180) || req.file.filename;

    const info = db
      .prepare(
        `INSERT INTO uploaded_documents (original_name, stored_name, mime_type, size_bytes, category, school_id, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        safeOriginalName,
        req.file.filename,
        req.file.mimetype,
        req.file.size,
        String(req.body?.category || 'General Document').slice(0, 80),
        validSchoolId,
        req.user?.id ?? null
      );
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPLOAD_FILE',
      targetType: 'uploaded_document',
      targetId: Number(info.lastInsertRowid),
      details: safeOriginalName,
      ipAddress: req.ip || '',
    });
    res.status(201).json({
      id: Number(info.lastInsertRowid),
      url: `/uploads/${req.file.filename}`,
      original_name: safeOriginalName,
    });
  });

  router.get('/uploads', requireRole(...UPLOAD_ROLES), (_req, res) => {
    const docs = db.prepare('SELECT * FROM uploaded_documents ORDER BY id DESC').all();
    res.json({documents: docs});
  });

  // --- USERS, ROLES, SETTINGS, AUDIT LOGS, BACKUPS (ADMIN ONLY) ---
  const STAFF_ACCOUNT_ROLES: UserRole[] = [
    'super_admin',
    'admin',
    'counsellor',
    'content_manager',
    'teacher',
    'viewer',
  ];

  router.get('/users', requireRole(...ADMIN_ROLES), (_req, res) => {
    const users = db
      .prepare(
        `SELECT u.id, u.email, u.full_name, u.role, u.assigned_school_id, u.is_active, u.mfa_enabled, u.last_login_at, u.created_at, s.name AS assigned_school_name
         FROM users u LEFT JOIN schools s ON s.id = u.assigned_school_id ORDER BY u.id ASC`
      )
      .all();
    res.json({users});
  });

  router.post('/users', requireRole(...ADMIN_ROLES), (req, res) => {
    const {email, full_name, password, role, assigned_school_id, title_credentials, specialties, bio} = req.body || {};
    if (
      typeof email !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof full_name !== 'string' ||
      full_name.trim().length < 2 ||
      typeof password !== 'string' ||
      password.trim().length < 10
    ) {
      return res.status(400).json({error: 'Valid email, full name, and password (min 10 chars) are required.'});
    }
    const cleanEmail = email.trim().toLowerCase();
    if (password.trim().toLowerCase() === cleanEmail) {
      return res.status(400).json({error: 'Password must not match the user email address.'});
    }
    const safeRole: UserRole = STAFF_ACCOUNT_ROLES.includes(role) ? role : 'viewer';
    if (safeRole === 'super_admin' && req.user?.role !== 'super_admin') {
      return res.status(403).json({error: 'Only a Super Administrator can create another Super Administrator account.'});
    }
    let validAssignedSchoolId: number | null = null;
    if (assigned_school_id !== undefined && assigned_school_id !== null && String(assigned_school_id).trim() !== '') {
      const parsedSchoolId = Number(assigned_school_id);
      if (!Number.isInteger(parsedSchoolId) || parsedSchoolId <= 0) {
        return res.status(400).json({error: 'Invalid assigned school ID.'});
      }
      const schoolExists = db.prepare('SELECT id FROM schools WHERE id = ?').get(parsedSchoolId);
      if (!schoolExists) {
        return res.status(400).json({error: 'Assigned institution does not exist.'});
      }
      validAssignedSchoolId = parsedSchoolId;
    }
    const dup = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (dup) return res.status(409).json({error: 'An account with that email already exists.'});

    let newUserId = 0;
    const tx = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO users (email, full_name, password_hash, role, assigned_school_id, is_active)
           VALUES (?, ?, ?, ?, ?, 1)`
        )
        .run(
          cleanEmail,
          full_name.trim(),
          hashPassword(password),
          safeRole,
          validAssignedSchoolId
        );
      newUserId = Number(info.lastInsertRowid);

      if (safeRole === 'counsellor') {
        db.prepare(
          `INSERT INTO counsellors (user_id, display_name, title_credentials, specialties_json, categories_json, bio, modes_json, status)
           VALUES (?, ?, ?, ?, '["Career Guidance","SHS Selection Counselling"]', ?, '["Telephone","Online"]', 'Pending')`
        ).run(
          newUserId,
          full_name.trim(),
          String(title_credentials || '').trim(),
          JSON.stringify(Array.isArray(specialties) ? specialties : []),
          String(bio || '').trim()
        );
      }

      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'CREATE_USER',
        targetType: 'user',
        targetId: newUserId,
        details: `${cleanEmail} (${safeRole})`,
        ipAddress: req.ip || '',
      });
    });
    tx();
    res.status(201).json({id: newUserId});
  });

  router.patch('/users/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid user ID.'});
    const {role, is_active, assigned_school_id, full_name} = req.body || {};
    const target = db.prepare('SELECT id, role, is_active, email, assigned_school_id FROM users WHERE id = ?').get(id) as
      | {id: number; role: string; is_active: number; email: string; assigned_school_id: number | null}
      | undefined;
    if (!target) return res.status(404).json({error: 'User not found.'});

    if (target.role === 'super_admin' && req.user?.role !== 'super_admin') {
      return res
        .status(403)
        .json({error: 'Only a Super Administrator can modify or deactivate a Super Administrator account.'});
    }

    // Protect sole active super_admin/admin
    if (isAdminRole(target.role) && ((role && !isAdminRole(role)) || is_active === 0)) {
      const otherAdmins = (
        db
          .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin') AND is_active = 1 AND id != ?")
          .get(id) as {cnt: number}
      ).cnt;
      if (otherAdmins === 0) {
        return res.status(400).json({error: 'Cannot demote or deactivate the sole active administrator.'});
      }
    }
    if (role === 'super_admin' && req.user?.role !== 'super_admin') {
      return res.status(403).json({error: 'Only a Super Administrator can promote a user to Super Administrator.'});
    }

    const nextAssignedSchoolId =
      assigned_school_id !== undefined
        ? assigned_school_id
          ? Number(assigned_school_id)
          : null
        : target.assigned_school_id;

    db.prepare(
      `UPDATE users SET
        full_name = COALESCE(?, full_name),
        role = COALESCE(?, role),
        is_active = COALESCE(?, is_active),
        assigned_school_id = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      typeof full_name === 'string' && full_name.trim() ? full_name.trim() : null,
      role && STAFF_ACCOUNT_ROLES.includes(role) ? role : null,
      typeof is_active === 'number' ? is_active : null,
      nextAssignedSchoolId,
      id
    );

    if (is_active === 0) {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    }

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_USER',
      targetType: 'user',
      targetId: id,
      details: `Updated ${target.email}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  // Safe Administrator-Assisted Password Reset (code delivered directly to signed-in Admin UI, never console logs)
  router.post('/users/:id/issue-reset', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid user ID.'});
    const target = db.prepare('SELECT id, email, role, is_active FROM users WHERE id = ?').get(id) as
      | {id: number; email: string; role: string; is_active: number}
      | undefined;
    if (!target) return res.status(404).json({error: 'User not found.'});
    if (target.role === 'super_admin' && req.user?.role !== 'super_admin') {
      return res
        .status(403)
        .json({error: 'Only a Super Administrator can issue a reset code for a Super Administrator account.'});
    }
    if (!target.is_active) {
      return res.status(400).json({error: 'Activate the user account before issuing a reset code.'});
    }

    const resetCode = generateOpaqueToken().slice(0, 12).toUpperCase();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    db.prepare('UPDATE users SET reset_token_hash = ?, reset_expires_at = ?, reset_attempts = 0 WHERE id = ?').run(
      hashToken(resetCode),
      expiresAt,
      id
    );
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'ISSUE_USER_RESET_CODE',
      targetType: 'user',
      targetId: id,
      details: `Issued 30-min admin-assisted reset code for ${target.email}`,
      ipAddress: req.ip || '',
    });
    res.json({resetCode, expiresAt, email: target.email});
  });

  router.get('/settings', requireRole(...ADMIN_ROLES), (_req, res) => {
    const rows = db.prepare('SELECT key, value, updated_at FROM app_settings ORDER BY key').all();
    const logs = db.prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 100').all();
    const migrations = db.prepare('SELECT version, name, applied_at FROM schema_migrations ORDER BY version ASC').all();
    res.json({
      settings: rows,
      activityLogs: logs,
      emailStatus: getSmtpStatus(),
      migrations,
    });
  });

  router.post('/email/verify', requireRole(...ADMIN_ROLES), async (req, res) => {
    const testEmail = typeof req.body?.testEmail === 'string' ? req.body.testEmail.trim() : undefined;
    const result = await verifySmtpConnection(testEmail);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'VERIFY_SMTP_CONFIG',
      targetType: 'email',
      details: result.connected ? 'SMTP verified' : `SMTP check failed: ${result.message}`,
      ipAddress: req.ip || '',
    });
    if (!result.configured) {
      return res.status(400).json({ok: false, ...result, error: result.message});
    }
    if (!result.connected) {
      return res.status(502).json({ok: false, ...result, error: result.message});
    }
    return res.json({ok: true, ...result});
  });

  router.put('/settings', requireRole(...ADMIN_ROLES), (req, res) => {
    const updates = req.body?.settings as Record<string, string> | undefined;
    if (!updates || typeof updates !== 'object') {
      return res.status(400).json({error: 'Settings object required.'});
    }
    const stmt = db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    );
    const tx = db.transaction(() => {
      for (const [k, v] of Object.entries(updates)) {
        stmt.run(k, String(v));
      }
      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'UPDATE_SETTINGS',
        targetType: 'app_settings',
        details: Object.keys(updates).join(', '),
        ipAddress: req.ip || '',
      });
    });
    tx();
    res.json({ok: true});
  });

  // --- LEARNING CENTRE RESOURCES (CATALOG MANAGE ROLES) ---
  router.get('/learning-resources', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const resources = db.prepare('SELECT * FROM learning_resources ORDER BY id DESC').all();
    res.json({resources});
  });

  router.post('/learning-resources', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const b = req.body || {};
    const title = String(b.title || '').trim();
    const category = String(b.category || '').trim();
    const summary = String(b.summary || '').trim();
    const copyrightOwner = String(b.copyright_owner || '').trim();
    const copyrightConfirmed = b.copyright_confirmed === true || b.copyright_confirmed === 1;

    if (!title || !category || !summary) {
      return res.status(400).json({error: 'Title, category, and summary are required.'});
    }
    if (!LEARNING_CATEGORIES.includes(category as (typeof LEARNING_CATEGORIES)[number])) {
      return res.status(400).json({error: 'Please select a valid Learning Centre category.'});
    }
    if (!copyrightConfirmed || !copyrightOwner) {
      return res.status(400).json({
        error: 'Copyright holder/owner and explicit copyright permission confirmation are required under Ghana Copyright Act, 2005 (Act 690).',
      });
    }

    const rType = ['Article', 'PDF', 'Video Link', 'External Resource'].includes(b.resource_type)
      ? b.resource_type
      : 'Article';
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${Date.now().toString(36).slice(-4)}`;

    const info = db
      .prepare(
        `INSERT INTO learning_resources (
          slug, title, category, subject, level_tag, summary, content_body,
          resource_type, file_url, external_url, copyright_owner, copyright_confirmed,
          source_attribution, is_published, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
      )
      .run(
        slug,
        title,
        category,
        String(b.subject || '').trim(),
        String(b.level_tag || 'JHS / SHS').trim(),
        summary,
        String(b.content_body || '').trim(),
        rType,
        sanitizeExternalUrl(b.file_url, false, true),
        sanitizeExternalUrl(b.external_url, false, false),
        copyrightOwner,
        String(b.source_attribution || '').trim(),
        b.is_published === false || b.is_published === 0 ? 0 : 1,
        req.user?.id ?? null
      );

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'CREATE_LEARNING_RESOURCE',
      targetType: 'learning_resource',
      targetId: Number(info.lastInsertRowid),
      details: `${title} (${category})`,
      ipAddress: req.ip || '',
    });
    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.put('/learning-resources/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid learning resource ID.'});
    const b = req.body || {};
    if (b.copyright_confirmed === false || b.copyright_confirmed === 0) {
      return res.status(400).json({error: 'Copyright confirmation cannot be revoked on a published resource.'});
    }
    const rType = ['Article', 'PDF', 'Video Link', 'External Resource'].includes(b.resource_type)
      ? b.resource_type
      : null;
    const cat = LEARNING_CATEGORIES.includes(b.category) ? b.category : null;

    const info = db
      .prepare(
        `UPDATE learning_resources SET
          title = COALESCE(?, title),
          category = COALESCE(?, category),
          subject = COALESCE(?, subject),
          level_tag = COALESCE(?, level_tag),
          summary = COALESCE(?, summary),
          content_body = COALESCE(?, content_body),
          resource_type = COALESCE(?, resource_type),
          file_url = COALESCE(?, file_url),
          external_url = COALESCE(?, external_url),
          copyright_owner = COALESCE(?, copyright_owner),
          source_attribution = COALESCE(?, source_attribution),
          is_published = COALESCE(?, is_published),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        typeof b.title === 'string' && b.title.trim() ? b.title.trim() : null,
        cat,
        typeof b.subject === 'string' ? b.subject.trim() : null,
        typeof b.level_tag === 'string' ? b.level_tag.trim() : null,
        typeof b.summary === 'string' && b.summary.trim() ? b.summary.trim() : null,
        typeof b.content_body === 'string' ? b.content_body : null,
        rType,
        typeof b.file_url === 'string' ? sanitizeExternalUrl(b.file_url, false, true) : null,
        typeof b.external_url === 'string' ? sanitizeExternalUrl(b.external_url, false, false) : null,
        typeof b.copyright_owner === 'string' && b.copyright_owner.trim() ? b.copyright_owner.trim() : null,
        typeof b.source_attribution === 'string' ? b.source_attribution.trim() : null,
        typeof b.is_published === 'number' ? b.is_published : null,
        id
      );
    if (info.changes === 0) return res.status(404).json({error: 'Learning resource not found.'});
    res.json({ok: true});
  });

  router.delete('/learning-resources/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid learning resource ID.'});
    const info = db.prepare('DELETE FROM learning_resources WHERE id = ?').run(id);
    if (info.changes === 0) return res.status(404).json({error: 'Learning resource not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'DELETE_LEARNING_RESOURCE',
      targetType: 'learning_resource',
      targetId: id,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  // --- SCHOLARSHIPS & OPPORTUNITIES (CATALOG MANAGE ROLES) ---
  router.get('/opportunities', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const today = getAccraNow().date;
    const rows = db.prepare('SELECT * FROM opportunities ORDER BY id DESC').all() as Array<Record<string, unknown>>;
    res.json({
      opportunities: rows.map((r) => ({
        ...r,
        is_expired: Boolean(typeof r.deadline === 'string' && r.deadline.trim() !== '' && r.deadline.trim() < today),
      })),
    });
  });

  router.post('/opportunities', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const b = req.body || {};
    const title = String(b.title || '').trim();
    const oppType = String(b.opportunity_type || '').trim();
    const provider = String(b.provider || '').trim();
    const description = String(b.description || '').trim();
    if (!title || !oppType || !provider || !description) {
      return res.status(400).json({error: 'Title, opportunity type, provider, and description are required.'});
    }
    if (!OPPORTUNITY_TYPES.includes(oppType as (typeof OPPORTUNITY_TYPES)[number])) {
      return res.status(400).json({error: 'Unsupported opportunity type.'});
    }
    const deadline = typeof b.deadline === 'string' ? b.deadline.trim() : '';
    if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
      return res.status(400).json({error: 'Deadline must be YYYY-MM-DD or left blank if rolling.'});
    }
    const safeLink = sanitizeExternalUrl(b.official_link, false, false);
    const safeVer = ['Verified', 'Provisional', 'Unverified'].includes(b.verification_status)
      ? b.verification_status
      : 'Verified';
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${Date.now().toString(36).slice(-4)}`;

    const info = db
      .prepare(
        `INSERT INTO opportunities (
          slug, title, opportunity_type, provider, description, eligibility, requirements,
          deadline, application_instructions, official_link, source_of_info,
          verification_status, is_published, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        slug,
        title,
        oppType,
        provider,
        description,
        String(b.eligibility || '').trim(),
        String(b.requirements || '').trim(),
        deadline,
        String(b.application_instructions || '').trim(),
        safeLink,
        String(b.source_of_info || '').trim(),
        safeVer,
        b.is_published === false || b.is_published === 0 ? 0 : 1,
        req.user?.id ?? null
      );

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'CREATE_OPPORTUNITY',
      targetType: 'opportunity',
      targetId: Number(info.lastInsertRowid),
      details: `${title} (${oppType})`,
      ipAddress: req.ip || '',
    });
    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.put('/opportunities/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid opportunity ID.'});
    const b = req.body || {};
    const deadline = typeof b.deadline === 'string' ? b.deadline.trim() : null;
    if (deadline && deadline !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
      return res.status(400).json({error: 'Deadline must be YYYY-MM-DD.'});
    }
    const safeVer = ['Verified', 'Provisional', 'Unverified'].includes(b.verification_status)
      ? b.verification_status
      : null;

    const info = db
      .prepare(
        `UPDATE opportunities SET
          title = COALESCE(?, title),
          opportunity_type = COALESCE(?, opportunity_type),
          provider = COALESCE(?, provider),
          description = COALESCE(?, description),
          eligibility = COALESCE(?, eligibility),
          requirements = COALESCE(?, requirements),
          deadline = COALESCE(?, deadline),
          application_instructions = COALESCE(?, application_instructions),
          official_link = COALESCE(?, official_link),
          source_of_info = COALESCE(?, source_of_info),
          verification_status = COALESCE(?, verification_status),
          is_published = COALESCE(?, is_published),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        typeof b.title === 'string' && b.title.trim() ? b.title.trim() : null,
        OPPORTUNITY_TYPES.includes(b.opportunity_type) ? b.opportunity_type : null,
        typeof b.provider === 'string' && b.provider.trim() ? b.provider.trim() : null,
        typeof b.description === 'string' && b.description.trim() ? b.description.trim() : null,
        typeof b.eligibility === 'string' ? b.eligibility.trim() : null,
        typeof b.requirements === 'string' ? b.requirements.trim() : null,
        deadline,
        typeof b.application_instructions === 'string' ? b.application_instructions.trim() : null,
        typeof b.official_link === 'string' ? sanitizeExternalUrl(b.official_link) : null,
        typeof b.source_of_info === 'string' ? b.source_of_info.trim() : null,
        safeVer,
        typeof b.is_published === 'number' ? b.is_published : null,
        id
      );
    if (info.changes === 0) return res.status(404).json({error: 'Opportunity not found.'});
    res.json({ok: true});
  });

  router.delete('/opportunities/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid opportunity ID.'});
    const info = db.prepare('DELETE FROM opportunities WHERE id = ?').run(id);
    if (info.changes === 0) return res.status(404).json({error: 'Opportunity not found.'});
    res.json({ok: true});
  });

  // --- CAREER ASSESSMENT TRACKS (CATALOG MANAGE ROLES) ---
  router.get('/career-assessment', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const rows = db.prepare('SELECT * FROM career_assessment_tracks ORDER BY id ASC').all() as Array<Record<string, unknown>>;
    res.json({
      tracks: rows.map((t) => ({
        ...t,
        interest_tags: parseJsonSafe<string[]>(t.interest_tags_json as string, []),
        subject_triggers: parseJsonSafe<string[]>(t.subject_triggers_json as string, []),
        skill_triggers: parseJsonSafe<string[]>(t.skill_triggers_json as string, []),
        environment_tags: parseJsonSafe<string[]>(t.environment_tags_json as string, []),
        career_examples: parseJsonSafe<string[]>(t.career_examples_json as string, []),
        shs_programmes: parseJsonSafe<string[]>(t.shs_programmes_json as string, []),
        subject_combinations: parseJsonSafe<string[]>(t.subject_combinations_json as string, []),
        tertiary_qualifications: parseJsonSafe<string[]>(t.tertiary_qualifications_json as string, []),
      })),
    });
  });

  router.post('/career-assessment', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const b = req.body || {};
    const title = String(b.title || '').trim();
    const why = String(b.why_suggested || '').trim();
    if (!title || !why) return res.status(400).json({error: 'Track title and guidance explanation are required.'});
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${Date.now().toString(36).slice(-4)}`;
    const toList = (v: unknown) =>
      Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const info = db
      .prepare(
        `INSERT INTO career_assessment_tracks (
          slug, title, interest_tags_json, subject_triggers_json, skill_triggers_json,
          environment_tags_json, why_suggested, career_examples_json, shs_programmes_json,
          subject_combinations_json, tertiary_qualifications_json, is_published
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        slug,
        title,
        JSON.stringify(toList(b.interest_tags)),
        JSON.stringify(toList(b.subject_triggers)),
        JSON.stringify(toList(b.skill_triggers)),
        JSON.stringify(toList(b.environment_tags)),
        why,
        JSON.stringify(toList(b.career_examples)),
        JSON.stringify(toList(b.shs_programmes)),
        JSON.stringify(toList(b.subject_combinations)),
        JSON.stringify(toList(b.tertiary_qualifications)),
        b.is_published === false || b.is_published === 0 ? 0 : 1
      );
    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.put('/career-assessment/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid track ID.'});
    const b = req.body || {};
    const toListJson = (v: unknown) =>
      Array.isArray(v)
        ? JSON.stringify(v.map((x) => String(x).trim()).filter(Boolean))
        : typeof v === 'string'
          ? JSON.stringify(v.split(',').map((s) => s.trim()).filter(Boolean))
          : null;
    const info = db
      .prepare(
        `UPDATE career_assessment_tracks SET
          title = COALESCE(?, title),
          why_suggested = COALESCE(?, why_suggested),
          interest_tags_json = COALESCE(?, interest_tags_json),
          subject_triggers_json = COALESCE(?, subject_triggers_json),
          skill_triggers_json = COALESCE(?, skill_triggers_json),
          environment_tags_json = COALESCE(?, environment_tags_json),
          career_examples_json = COALESCE(?, career_examples_json),
          shs_programmes_json = COALESCE(?, shs_programmes_json),
          subject_combinations_json = COALESCE(?, subject_combinations_json),
          tertiary_qualifications_json = COALESCE(?, tertiary_qualifications_json),
          is_published = COALESCE(?, is_published),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        typeof b.title === 'string' && b.title.trim() ? b.title.trim() : null,
        typeof b.why_suggested === 'string' && b.why_suggested.trim() ? b.why_suggested.trim() : null,
        toListJson(b.interest_tags),
        toListJson(b.subject_triggers),
        toListJson(b.skill_triggers),
        toListJson(b.environment_tags),
        toListJson(b.career_examples),
        toListJson(b.shs_programmes),
        toListJson(b.subject_combinations),
        toListJson(b.tertiary_qualifications),
        typeof b.is_published === 'number' ? b.is_published : null,
        id
      );
    if (info.changes === 0) return res.status(404).json({error: 'Assessment track not found.'});
    res.json({ok: true});
  });

  // --- COUNSELLOR APPROVAL & BOOKING OVERSIGHT (ADMIN ONLY; private_notes NEVER exposed here) ---
  router.get('/counsellors', requireRole(...ADMIN_ROLES), (_req, res) => {
    const accraNow = getAccraNow();
    const rows = db
      .prepare(
        `SELECT c.*, u.email, u.full_name, u.is_active AS user_active,
          (SELECT COUNT(*) FROM counsellor_availability ca WHERE ca.counsellor_id = c.id AND ca.is_active = 1) AS active_slots,
          (SELECT COUNT(*) FROM counselling_bookings cb WHERE cb.counsellor_id = c.id) AS total_bookings
         FROM counsellors c
         JOIN users u ON u.id = c.user_id
         ORDER BY CASE WHEN c.status = 'Pending' THEN 0 WHEN c.status = 'Approved' THEN 1 ELSE 2 END ASC, c.id DESC`
      )
      .all() as Array<Record<string, unknown>>;
    res.json({
      counsellors: rows.map((c) => ({
        ...c,
        specialties: parseJsonSafe<string[]>(c.specialties_json as string, []),
        categories: parseJsonSafe<string[]>(c.categories_json as string, []),
        modes: parseJsonSafe<string[]>(c.modes_json as string, ['Telephone', 'Online']),
        availability: db
          .prepare(
            `SELECT a.* FROM counsellor_availability a
             WHERE a.counsellor_id = ? AND a.is_active = 1
               AND (a.available_date > ? OR (a.available_date = ? AND a.start_time > ?))
               AND NOT EXISTS (
                 SELECT 1 FROM counselling_bookings b
                 WHERE b.counsellor_id = a.counsellor_id
                   AND b.appointment_date = a.available_date
                   AND b.appointment_time = a.start_time
                   AND b.status NOT IN ('Cancelled', 'Declined')
               )
             ORDER BY a.available_date ASC, a.start_time ASC`
          )
          .all(c.id, accraNow.date, accraNow.date, accraNow.time),
      })),
    });
  });

  router.post('/counsellors', requireRole(...ADMIN_ROLES), (req, res) => {
    const b = req.body || {};
    const userId = Number(b.user_id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({error: 'Valid user_id is required.'});
    }
    const targetUser = db.prepare('SELECT id, full_name, role FROM users WHERE id = ?').get(userId) as
      | {id: number; full_name: string; role: string}
      | undefined;
    if (!targetUser) return res.status(404).json({error: 'Referenced user not found.'});

    const dup = db.prepare('SELECT id FROM counsellors WHERE user_id = ?').get(userId);
    if (dup) return res.status(409).json({error: 'A counsellor profile already exists for this user.'});

    const status = ['Pending', 'Approved', 'Suspended'].includes(b.status) ? b.status : 'Pending';
    const info = db
      .prepare(
        `INSERT INTO counsellors (user_id, display_name, title_credentials, specialties_json, categories_json, bio, modes_json, status, approved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'Approved' THEN datetime('now') ELSE '' END)`
      )
      .run(
        userId,
        String(b.display_name || targetUser.full_name).trim(),
        String(b.title_credentials || '').trim(),
        JSON.stringify(Array.isArray(b.specialties) ? b.specialties : []),
        JSON.stringify(Array.isArray(b.categories) ? b.categories : []),
        String(b.bio || '').trim(),
        JSON.stringify(Array.isArray(b.modes) && b.modes.length > 0 ? b.modes : ['Telephone', 'Online']),
        status,
        status
      );
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'CREATE_COUNSELLOR_PROFILE',
      targetType: 'counsellor',
      targetId: Number(info.lastInsertRowid),
      details: `${b.display_name || targetUser.full_name} (${status})`,
      ipAddress: req.ip || '',
    });
    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.patch('/counsellors/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid counsellor ID.'});
    const b = req.body || {};
    const status = ['Pending', 'Approved', 'Suspended'].includes(b.status) ? b.status : null;
    const info = db
      .prepare(
        `UPDATE counsellors SET
          status = COALESCE(?, status),
          approved_at = CASE WHEN ? = 'Approved' THEN datetime('now') ELSE approved_at END,
          display_name = COALESCE(?, display_name),
          title_credentials = COALESCE(?, title_credentials),
          bio = COALESCE(?, bio),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        status,
        status,
        typeof b.display_name === 'string' && b.display_name.trim() ? b.display_name.trim() : null,
        typeof b.title_credentials === 'string' ? b.title_credentials.trim() : null,
        typeof b.bio === 'string' ? b.bio.trim() : null,
        id
      );
    if (info.changes === 0) return res.status(404).json({error: 'Counsellor not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_COUNSELLOR_STATUS',
      targetType: 'counsellor',
      targetId: id,
      details: `Status -> ${status || 'updated'}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  router.get('/bookings', requireRole(...ADMIN_ROLES), (_req, res) => {
    const rows = db
      .prepare(
        `SELECT cb.id, cb.booking_ref, cb.category, cb.counsellor_id, c.display_name AS counsellor_name,
          cb.availability_id, cb.appointment_date, cb.appointment_time, cb.mode,
          cb.client_name, cb.client_role, cb.is_minor, cb.guardian_consent_given,
          cb.guardian_name, cb.guardian_phone, cb.contact_phone, cb.contact_email,
          cb.topic_summary, cb.status, cb.reschedule_reason, cb.created_at, cb.updated_at
         FROM counselling_bookings cb
         LEFT JOIN counsellors c ON c.id = cb.counsellor_id
         ORDER BY cb.appointment_date ASC, cb.appointment_time ASC, cb.id DESC`
      )
      .all() as Array<Record<string, unknown>>;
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
    res.json({bookings});
  });

  router.patch('/bookings/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid booking ID.'});
    const b = req.body || {};

    const existing = db
      .prepare(
        'SELECT id, booking_ref, counsellor_id, availability_id, appointment_date, appointment_time, mode, status FROM counselling_bookings WHERE id = ?'
      )
      .get(id) as
      | {
          id: number;
          booking_ref: string;
          counsellor_id: number | null;
          availability_id: number | null;
          appointment_date: string;
          appointment_time: string;
          mode: string;
          status: string;
        }
      | undefined;
    if (!existing) return res.status(404).json({error: 'Booking not found.'});

    const nextCounsellorId =
      b.counsellor_id !== undefined ? (b.counsellor_id ? Number(b.counsellor_id) : null) : existing.counsellor_id;
    const requestedSlotId =
      b.availability_id !== undefined && b.availability_id !== null && b.availability_id !== ''
        ? Number(b.availability_id)
        : null;
    if (nextCounsellorId !== null && (!Number.isInteger(nextCounsellorId) || nextCounsellorId <= 0)) {
      return res.status(400).json({error: 'Invalid counsellor selection.'});
    }
    if (requestedSlotId !== null && (!Number.isInteger(requestedSlotId) || requestedSlotId <= 0)) {
      return res.status(400).json({error: 'Invalid availability slot selection.'});
    }

    let nextDate =
      typeof b.appointment_date === 'string' && b.appointment_date.trim()
        ? b.appointment_date.trim()
        : existing.appointment_date;
    let nextTime =
      typeof b.appointment_time === 'string' && b.appointment_time.trim()
        ? b.appointment_time.trim()
        : existing.appointment_time;

    if (requestedSlotId !== null && nextCounsellorId) {
      const slotRow = db
        .prepare('SELECT available_date, start_time FROM counsellor_availability WHERE id = ? AND counsellor_id = ? AND is_active = 1')
        .get(requestedSlotId, nextCounsellorId) as {available_date: string; start_time: string} | undefined;
      if (!slotRow) {
        return res.status(400).json({error: 'Selected availability slot is invalid or does not belong to that counsellor.'});
      }
      if (!b.appointment_date) nextDate = slotRow.available_date;
      if (!b.appointment_time) nextTime = slotRow.start_time;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate) || !/^\d{2}:\d{2}$/.test(nextTime)) {
      return res.status(400).json({error: 'Valid appointment date (YYYY-MM-DD) and time (HH:MM) are required.'});
    }

    const nextMode = b.mode === 'Online' || b.mode === 'Telephone' ? b.mode : existing.mode;
    const nextStatus = ['Pending', 'Confirmed', 'Rescheduled', 'Completed', 'Cancelled', 'Declined'].includes(b.status)
      ? b.status
      : existing.status;

    const scheduleChanged =
      nextDate !== existing.appointment_date ||
      nextTime !== existing.appointment_time ||
      nextCounsellorId !== existing.counsellor_id ||
      (requestedSlotId !== null && requestedSlotId !== existing.availability_id);

    if (['Cancelled', 'Declined', 'Completed'].includes(existing.status) && (scheduleChanged || nextStatus !== existing.status)) {
      return res.status(400).json({
        error: `Bookings already marked "${existing.status}" cannot be rescheduled or reopened.`,
      });
    }

    const isActiveTarget = !['Cancelled', 'Declined'].includes(nextStatus);
    if (isActiveTarget && (scheduleChanged || nextStatus === 'Rescheduled')) {
      if (isAccraDateTimeInPast(nextDate, nextTime)) {
        return res.status(400).json({
          error: 'Appointment date and time cannot be in the past (Ghana local time, Africa/Accra).',
        });
      }
    }

    let resolvedAvailabilityId: number | null =
      nextCounsellorId === null
        ? null
        : requestedSlotId !== null
          ? requestedSlotId
          : nextCounsellorId === existing.counsellor_id && !scheduleChanged
            ? existing.availability_id
            : null;

    try {
      const tx = db.transaction(() => {
        if (nextCounsellorId) {
          const c = db
            .prepare(
              "SELECT c.id, c.status, c.modes_json FROM counsellors c JOIN users u ON u.id = c.user_id WHERE c.id = ? AND c.status = 'Approved' AND u.is_active = 1"
            )
            .get(nextCounsellorId) as {id: number; status: string; modes_json: string} | undefined;
          if (!c) {
            throw new Error('UNAPPROVED_COUNSELLOR');
          }
          const supportedModes = parseJsonSafe<string[]>(c.modes_json, ['Telephone', 'Online']);
          if (!supportedModes.includes(nextMode)) {
            throw new Error('COUNSELLOR_MODE_UNSUPPORTED');
          }

          if (isActiveTarget && (scheduleChanged || nextStatus === 'Rescheduled' || resolvedAvailabilityId === null)) {
            const slot = (
              requestedSlotId !== null
                ? db
                    .prepare(
                      'SELECT id, mode FROM counsellor_availability WHERE id = ? AND counsellor_id = ? AND available_date = ? AND start_time = ? AND is_active = 1'
                    )
                    .get(requestedSlotId, nextCounsellorId, nextDate, nextTime)
                : db
                    .prepare(
                      'SELECT id, mode FROM counsellor_availability WHERE counsellor_id = ? AND available_date = ? AND start_time = ? AND is_active = 1'
                    )
                    .get(nextCounsellorId, nextDate, nextTime)
            ) as {id: number; mode: string} | undefined;
            if (!slot) {
              throw new Error('SLOT_INVALID');
            }
            if (slot.mode !== 'Both' && slot.mode !== nextMode) {
              throw new Error('SLOT_MODE_MISMATCH');
            }
            resolvedAvailabilityId = slot.id;
          }

          if (isActiveTarget) {
            const conflict = db
              .prepare(
                `SELECT id FROM counselling_bookings
                 WHERE counsellor_id = ? AND appointment_date = ? AND appointment_time = ?
                   AND status NOT IN ('Cancelled', 'Declined') AND id != ?`
              )
              .get(nextCounsellorId, nextDate, nextTime, id);
            if (conflict) {
              throw new Error('DOUBLE_BOOKING');
            }
          }
        }

        const effectiveStatus =
          scheduleChanged && nextStatus === existing.status && isActiveTarget ? 'Rescheduled' : nextStatus;

        db.prepare(
          `UPDATE counselling_bookings SET
            counsellor_id = ?,
            availability_id = ?,
            appointment_date = ?,
            appointment_time = ?,
            mode = ?,
            status = ?,
            reschedule_reason = COALESCE(?, reschedule_reason),
            updated_by = ?,
            updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          nextCounsellorId,
          resolvedAvailabilityId,
          nextDate,
          nextTime,
          nextMode,
          effectiveStatus,
          typeof b.reschedule_reason === 'string' ? b.reschedule_reason.trim().slice(0, 300) : null,
          req.user?.id ?? null,
          id
        );

        if (scheduleChanged || effectiveStatus !== existing.status || nextMode !== existing.mode) {
          recordBookingHistory(db, {
            bookingId: id,
            bookingRef: existing.booking_ref,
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
                      : 'BOOKING_UPDATED',
            previousStatus: existing.status,
            newStatus: effectiveStatus,
            previousCounsellorId: existing.counsellor_id,
            newCounsellorId: nextCounsellorId,
            previousAvailabilityId: existing.availability_id,
            newAvailabilityId: resolvedAvailabilityId,
            previousDate: existing.appointment_date,
            previousTime: existing.appointment_time,
            newDate: nextDate,
            newTime: nextTime,
            mode: nextMode,
            reason: typeof b.reschedule_reason === 'string' ? b.reschedule_reason.trim().slice(0, 300) : '',
            actorType: 'admin',
            actorUserId: req.user?.id ?? null,
            actorLabel: req.user?.full_name || req.user?.email || 'Administrator',
          });
        }
      });
      tx();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'UNAPPROVED_COUNSELLOR') {
        return res.status(400).json({error: 'Assigned counsellor must be Approved and have an active account.'});
      }
      if (msg === 'COUNSELLOR_MODE_UNSUPPORTED') {
        return res.status(400).json({error: 'Assigned counsellor does not support that consultation mode.'});
      }
      if (msg === 'SLOT_INVALID') {
        return res.status(400).json({
          error: 'Bookings assigned to a counsellor must match an active published availability slot for that counsellor.',
        });
      }
      if (msg === 'SLOT_MODE_MISMATCH') {
        return res.status(400).json({error: 'Selected availability slot does not support that consultation mode.'});
      }
      if (msg === 'DOUBLE_BOOKING' || msg.includes('UNIQUE constraint failed')) {
        return res.status(409).json({error: 'Time slot conflict: counsellor already has an active booking at this date and time.'});
      }
      throw err;
    }

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'ADMIN_UPDATE_BOOKING',
      targetType: 'counselling_booking',
      targetId: id,
      details: `${existing.booking_ref} -> ${nextStatus}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  // --- COMPREHENSIVE PLATFORM REPORTS (ADMIN ONLY) ---
  router.get('/reports', requireRole(...ADMIN_ROLES), (_req, res) => {
    const today = getAccraNow().date;
    const institutionsBySection = db
      .prepare('SELECT directory_section, COUNT(*) AS count FROM schools WHERE is_archived = 0 GROUP BY directory_section ORDER BY count DESC')
      .all();
    const institutionsByInstitutionCategory = db
      .prepare('SELECT institution_category, COUNT(*) AS count FROM schools WHERE is_archived = 0 GROUP BY institution_category ORDER BY count DESC')
      .all();
    const institutionsByVerification = db
      .prepare('SELECT verification_status, COUNT(*) AS count FROM schools WHERE is_archived = 0 GROUP BY verification_status ORDER BY count DESC')
      .all();
    const institutionsByRegion = db
      .prepare('SELECT region, COUNT(*) AS count FROM schools WHERE is_archived = 0 GROUP BY region ORDER BY count DESC')
      .all();
    const learningByCategory = db
      .prepare('SELECT category, COUNT(*) AS total, SUM(CASE WHEN is_published = 1 THEN 1 ELSE 0 END) AS published FROM learning_resources GROUP BY category ORDER BY total DESC')
      .all();
    const opportunitiesByType = db
      .prepare(
        `SELECT opportunity_type,
          COUNT(*) AS total,
          SUM(CASE WHEN is_published = 1 AND (deadline = '' OR deadline >= ?) THEN 1 ELSE 0 END) AS active,
          SUM(CASE WHEN deadline != '' AND deadline < ? THEN 1 ELSE 0 END) AS expired
         FROM opportunities GROUP BY opportunity_type ORDER BY total DESC`
      )
      .all(today, today);
    const bookingsByStatus = db
      .prepare('SELECT status, COUNT(*) AS count FROM counselling_bookings GROUP BY status ORDER BY count DESC')
      .all();
    const bookingsByCategory = db
      .prepare('SELECT category, COUNT(*) AS count FROM counselling_bookings GROUP BY category ORDER BY count DESC')
      .all();
    const counsellorsByStatus = db
      .prepare('SELECT status, COUNT(*) AS count FROM counsellors GROUP BY status ORDER BY count DESC')
      .all();

    res.json({
      generatedAt: new Date().toISOString(),
      institutionsBySection,
      institutionsByInstitutionCategory,
      institutionsByVerification,
      institutionsByRegion,
      learningByCategory,
      opportunitiesByType,
      bookingsByStatus,
      bookingsByCategory,
      counsellorsByStatus,
    });
  });

  router.get('/export/bookings.csv', requireRole(...ADMIN_ROLES), (_req, res) => {
    const rows = db
      .prepare(
        `SELECT cb.booking_ref, cb.category, c.display_name AS counsellor_name, cb.appointment_date, cb.appointment_time,
          cb.mode, cb.client_name, cb.client_role, cb.is_minor, cb.guardian_consent_given, cb.status, cb.created_at
         FROM counselling_bookings cb
         LEFT JOIN counsellors c ON c.id = cb.counsellor_id
         ORDER BY cb.appointment_date DESC, cb.appointment_time DESC`
      )
      .all() as Array<Record<string, unknown>>;
    const headers = [
      'booking_ref',
      'category',
      'counsellor_name',
      'appointment_date',
      'appointment_time',
      'mode',
      'client_name',
      'client_role',
      'is_minor',
      'guardian_consent_given',
      'status',
      'created_at',
    ];
    const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="edutrust-ghana-counselling-bookings.csv"');
    res.send(csv);
  });

  router.get('/backup', requireRole(...ADMIN_ROLES), (req, res) => {
    const snapshot = {
      exportedAt: new Date().toISOString(),
      schemaVersion: '3.0',
      schools: db.prepare('SELECT * FROM schools').all(),
      programmes: db.prepare('SELECT * FROM programmes').all(),
      subjects: db.prepare('SELECT * FROM subjects').all(),
      subject_combinations: db.prepare('SELECT * FROM subject_combinations').all(),
      school_programmes: db.prepare('SELECT * FROM school_programmes').all(),
      stem_topics: db.prepare('SELECT * FROM stem_topics').all(),
      tvet_fields: db.prepare('SELECT * FROM tvet_fields').all(),
      prospectuses: db.prepare('SELECT * FROM prospectuses').all(),
      eligibility_rules: db.prepare('SELECT * FROM eligibility_rules').all(),
      candidates: db.prepare('SELECT * FROM candidates').all(),
      career_pathways: db.prepare('SELECT * FROM career_pathways').all(),
      learning_resources: db.prepare('SELECT * FROM learning_resources').all(),
      opportunities: db.prepare('SELECT * FROM opportunities').all(),
      career_assessment_tracks: db.prepare('SELECT * FROM career_assessment_tracks').all(),
      support_requests: db.prepare('SELECT * FROM support_requests').all(),
      advertisers: db.prepare('SELECT * FROM advertisers').all(),
      advertisements: db.prepare('SELECT * FROM advertisements').all(),
      ad_payments: db.prepare('SELECT * FROM ad_payments').all(),
      app_settings: db.prepare('SELECT * FROM app_settings').all(),
    };
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'DOWNLOAD_JSON_BACKUP',
      targetType: 'database',
      ipAddress: req.ip || '',
    });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="edutrust-ghana-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify(snapshot, null, 2));
  });

  // WAL-consolidated binary SQLite database backup using SQLite Online Backup API
  router.get('/backup/sqlite', requireRole(...ADMIN_ROLES), async (req, res) => {
    const tempFile = path.join(os.tmpdir(), `edutrust-ghana-backup-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.db`);
    try {
      await db.backup(tempFile);
      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'DOWNLOAD_SQLITE_BACKUP',
        targetType: 'database',
        ipAddress: req.ip || '',
      });
      res.download(tempFile, `edutrust-ghana-db-${new Date().toISOString().slice(0, 10)}.db`, () => {
        try {
          if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        } catch {
          // ignore temp cleanup failure
        }
      });
    } catch (err) {
      try {
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
      } catch {
        // ignore
      }
      console.error('[EduTrust Ghana SQLite Backup Error]', err instanceof Error ? err.message : err);
      res.status(500).json({error: 'Unable to generate consolidated SQLite backup.'});
    }
  });

  router.post('/restore', requireRole(...ADMIN_ROLES), (req, res) => {
    const snap = req.body;
    if (!snap || typeof snap !== 'object' || !Array.isArray(snap.schools) || !Array.isArray(snap.programmes)) {
      return res.status(400).json({error: 'Invalid backup snapshot format. Must include schools and programmes arrays.'});
    }

    let settingsCount = 0;
    let schoolsCount = 0;
    let candidatesCount = 0;

    const tx = db.transaction(() => {
      if (Array.isArray(snap.app_settings)) {
        const st = db.prepare(
          `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
        );
        for (const row of snap.app_settings) {
          if (row && row.key && row.value !== undefined) {
            st.run(String(row.key), String(row.value));
            settingsCount++;
          }
        }
      }
      if (Array.isArray(snap.schools)) {
        const st = db.prepare(
          `INSERT INTO schools (
            code, name, region, district, town, category, school_type, boarding_status,
            gender_policy, directory_section, institution_category, institution_type, stem_classification, stem_focus,
            qualification_offered, accreditation_status, source_of_info,
            description, phone, email, website, verification_status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(code) DO UPDATE SET
             name = excluded.name,
             description = excluded.description,
             directory_section = COALESCE(NULLIF(excluded.directory_section, ''), schools.directory_section),
             institution_category = COALESCE(NULLIF(excluded.institution_category, ''), schools.institution_category),
             institution_type = COALESCE(NULLIF(excluded.institution_type, ''), schools.institution_type),
             source_of_info = COALESCE(NULLIF(excluded.source_of_info, ''), schools.source_of_info),
             phone = COALESCE(NULLIF(excluded.phone, ''), schools.phone),
             email = COALESCE(NULLIF(excluded.email, ''), schools.email),
             website = COALESCE(NULLIF(excluded.website, ''), schools.website),
             updated_at = datetime('now')`
        );
        for (const s of snap.schools) {
          if (s && s.code && s.name) {
            const sec = ALLOWED_SECTIONS.includes(s.directory_section) ? s.directory_section : 'SHS';
            st.run(
              String(s.code),
              String(s.name),
              String(s.region || 'Greater Accra'),
              String(s.district || 'Municipal'),
              String(s.town || 'Accra'),
              ALLOWED_CATEGORIES.includes(s.category) ? s.category : 'Unclassified',
              ALLOWED_TYPES.includes(s.school_type) ? s.school_type : 'Public',
              ALLOWED_BOARDING.includes(s.boarding_status) ? s.boarding_status : 'Boarding & Day',
              String(s.gender_policy || 'Mixed'),
              sec,
              typeof s.institution_category === 'string' && s.institution_category.trim()
                ? s.institution_category.trim()
                : defaultInstitutionCategoryForSection(sec),
              String(s.institution_type || 'Senior High School'),
              String(s.stem_classification || ''),
              String(s.stem_focus || ''),
              String(s.qualification_offered || ''),
              String(s.accreditation_status || ''),
              String(s.source_of_info || ''),
              String(s.description || ''),
              String(s.phone || ''),
              String(s.email || ''),
              sanitizeExternalUrl(s.website),
              ALLOWED_VERIFICATION.includes(s.verification_status) ? s.verification_status : 'Provisional'
            );
            schoolsCount++;
          }
        }
      }
      if (Array.isArray(snap.candidates)) {
        const st = db.prepare(
          `INSERT INTO candidates (
            candidate_code, full_name, gender, dob, current_school, region, district, exam_year,
            core_grades_json, elective_grades_json, aggregate_score, preferred_programme,
            eligibility_status, admin_notes, is_archived
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(candidate_code) DO UPDATE SET
             full_name = excluded.full_name,
             aggregate_score = excluded.aggregate_score,
             preferred_programme = excluded.preferred_programme,
             eligibility_status = excluded.eligibility_status,
             admin_notes = excluded.admin_notes,
             updated_at = datetime('now')`
        );
        for (const c of snap.candidates) {
          if (c && c.candidate_code && c.full_name && c.region && c.exam_year) {
            st.run(
              String(c.candidate_code),
              String(c.full_name),
              String(c.gender || ''),
              String(c.dob || ''),
              String(c.current_school || ''),
              String(c.region),
              String(c.district || ''),
              Number(c.exam_year),
              typeof c.core_grades_json === 'string' ? c.core_grades_json : JSON.stringify(c.core_grades || {}),
              typeof c.elective_grades_json === 'string' ? c.elective_grades_json : JSON.stringify(c.elective_grades || {}),
              c.aggregate_score !== undefined && c.aggregate_score !== null ? Number(c.aggregate_score) : null,
              String(c.preferred_programme || ''),
              String(c.eligibility_status || 'Pending Review'),
              String(c.admin_notes || ''),
              typeof c.is_archived === 'number' ? c.is_archived : 0
            );
            candidatesCount++;
          }
        }
      }
    });
    tx();
    checkpointDb(db);

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'RESTORE_BACKUP',
      targetType: 'database',
      details: `Merged ${settingsCount} settings, ${schoolsCount} schools, and ${candidatesCount} candidates safely.`,
      ipAddress: req.ip || '',
    });
    res.json({
      ok: true,
      counts: {settings: settingsCount, schools: schoolsCount, candidates: candidatesCount},
      message: `Backup validated and merged safely (${schoolsCount} schools, ${candidatesCount} candidates, ${settingsCount} settings).`,
    });
  });

  return router;
}
