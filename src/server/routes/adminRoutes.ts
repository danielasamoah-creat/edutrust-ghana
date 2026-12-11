import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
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
  isProtectedSuperAdminEmail,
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
import {
  checkpointDb,
  getSupportAttachmentsDir,
  getUploadsDir,
  recordBookingHistory,
  runDataRetentionCleanup,
} from '../db.ts';
import {
  ADMISSION_EDUCATION_LEVELS,
  GUARDIAN_VERIFICATION_METHODS,
  LEARNING_CATEGORIES,
  OPPORTUNITY_FUNDING_TYPES,
  OPPORTUNITY_TYPES,
  PROSPECTUS_DISTRIBUTION_PERMISSIONS,
  SCHOLARSHIP_CATEGORIES,
} from '../../types.ts';
import {CURRENT_POLICY_VERSION} from '../policiesDefaults.ts';

const ALLOWED_GUARDIAN_METHODS = new Set<string>(GUARDIAN_VERIFICATION_METHODS);
import {buildSupportInfo, DEFAULT_SUPPORT_INFO, parsePoliciesSetting, type PolicyItem} from '../policiesDefaults.ts';
import {getLearningMaterialsDir} from '../learningPdfs.ts';

function isBlockedPrivateIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;
  if (ip.startsWith('::ffff:')) {
    return isBlockedPrivateIp(ip.slice(7));
  }
  const family = net.isIP(ip);
  if (family === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (family === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true;
    if (ip.startsWith('ff')) return true;
    return false;
  }
  return true;
}

async function assertSafePublicHttpUrl(rawUrl: string): Promise<URL> {
  const safe = sanitizeExternalUrl(rawUrl, false, false);
  if (!safe) {
    throw new Error('Only public http:// or https:// URLs are permitted.');
  }
  const parsed = new URL(safe);
  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in verification URLs are not allowed.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    throw new Error('Local or internal hostnames cannot be verified.');
  }
  if (net.isIP(host) !== 0) {
    if (isBlockedPrivateIp(host)) {
      throw new Error('Private, loopback, or link-local IP addresses are blocked.');
    }
    return parsed;
  }
  const resolved = await dns.lookup(host, {all: true});
  if (!resolved || resolved.length === 0) {
    throw new Error('Hostname did not resolve to any public address.');
  }
  for (const entry of resolved) {
    if (isBlockedPrivateIp(entry.address)) {
      throw new Error('URL resolves to a blocked private or internal network address.');
    }
  }
  return parsed;
}

const ADMIN_ROLES: UserRole[] = ['super_admin', 'admin'];
const CATALOG_MANAGE_ROLES: UserRole[] = ['super_admin', 'admin', 'content_manager'];
const STAFF_VIEW_ROLES: UserRole[] = ['super_admin', 'admin', 'content_manager', 'teacher', 'viewer'];
const CANDIDATE_ROLES: UserRole[] = ['super_admin', 'admin', 'teacher'];
const UPLOAD_ROLES: UserRole[] = ['super_admin', 'admin', 'content_manager', 'teacher'];

const getSafeUploadDir = (): string => {
  const dir = getUploadsDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, {recursive: true});
  }
  return dir;
};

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
    destination: (_req, _file, cb) => cb(null, getSafeUploadDir()),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
    },
  }),
  limits: {fileSize: 15 * 1024 * 1024, files: 1},
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXT.has(ext) || !ALLOWED_MIME.has(file.mimetype)) {
      return cb(new Error('Unsupported file type. Allowed: PDF, PNG, JPG, WEBP, CSV (max 15MB).'));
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
  if (!user.assigned_school_id) return false;
  return candidate.preferred_school_id === user.assigned_school_id;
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
        .prepare("SELECT COUNT(*) AS cnt FROM opportunities WHERE is_published = 1 AND is_archived = 0 AND (deadline = '' OR deadline >= ?)")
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
            .prepare('SELECT COUNT(*) AS cnt FROM candidates WHERE is_archived = 0 AND preferred_school_id = ?')
            .get(req.user.assigned_school_id) as {cnt: number}
        ).cnt;
      } else {
        totalCandidates = 0;
      }
    }

    const registeredUsers = isAdmin
      ? (db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as {cnt: number}).cnt
      : 0;
    const registeredStudents = isAdmin
      ? (db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'public_user'").get() as {cnt: number}).cnt
      : 0;
    const staffUsersCount = isAdmin
      ? (db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role != 'public_user'").get() as {cnt: number}).cnt
      : 0;
    const totalOpportunitiesCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM opportunities').get() as {cnt: number}
    ).cnt;
    const announcementsPublishedCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM platform_announcements WHERE is_published = 1').get() as {cnt: number}
    ).cnt;
    const announcementsTotalCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM platform_announcements').get() as {cnt: number}
    ).cnt;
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

    const accraToday = getAccraNow().date;
    const activeAds = (
      db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM advertisements WHERE is_archived = 0 AND is_test_data = 0 AND approval_status = 'Approved' AND (start_date = '' OR start_date <= ?) AND (end_date = '' OR end_date >= ?)"
        )
        .get(accraToday, accraToday) as {cnt: number}
    ).cnt;

    const sponsoredSchools = (
      db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM advertisements WHERE is_archived = 0 AND is_test_data = 0 AND approval_status = 'Approved' AND (start_date = '' OR start_date <= ?) AND (end_date = '' OR end_date >= ?) AND (school_id IS NOT NULL OR format IN ('Sponsored School Profile', 'Open-Day Promotion', 'Admission Announcement'))"
        )
        .get(accraToday, accraToday) as {cnt: number}
    ).cnt;

    const totalGenuineAdsCount = (
      db
        .prepare('SELECT COUNT(*) AS cnt FROM advertisements WHERE is_archived = 0 AND is_test_data = 0')
        .get() as {cnt: number}
    ).cnt;
    const genuineEventTotals = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN event_type = 'impression' THEN 1 ELSE 0 END), 0) AS total_impressions,
           COALESCE(SUM(CASE WHEN event_type = 'click' THEN 1 ELSE 0 END), 0) AS total_clicks
         FROM ad_events
         WHERE is_test_data = 0`
      )
      .get() as {total_impressions: number; total_clicks: number};
    const adTotals = {
      total_ads: totalGenuineAdsCount,
      total_impressions: genuineEventTotals.total_impressions,
      total_clicks: genuineEventTotals.total_clicks,
    };
    const adCtrPercent =
      adTotals.total_impressions > 0
        ? Number(((adTotals.total_clicks / adTotals.total_impressions) * 100).toFixed(2))
        : 0;
    const rawTopAds = isAdmin
      ? (db
          .prepare(
            `SELECT a.id, a.advertiser_name, a.title, a.placement, a.format, a.approval_status,
                    a.is_archived, a.is_test_data, a.start_date, a.end_date, a.fee_ghs,
                    COALESCE(ev.impressions, 0) AS impressions_count,
                    COALESCE(ev.clicks, 0) AS clicks_count,
                    COALESCE(ev.impressions, 0) AS recorded_impressions,
                    COALESCE(ev.clicks, 0) AS recorded_clicks
             FROM advertisements a
             LEFT JOIN (
               SELECT advertisement_id,
                      SUM(CASE WHEN event_type = 'impression' THEN 1 ELSE 0 END) AS impressions,
                      SUM(CASE WHEN event_type = 'click' THEN 1 ELSE 0 END) AS clicks
               FROM ad_events
               WHERE is_test_data = 0
               GROUP BY advertisement_id
             ) ev ON ev.advertisement_id = a.id
             WHERE a.is_test_data = 0
             ORDER BY recorded_impressions DESC, recorded_clicks DESC, a.is_archived ASC, a.id DESC
             LIMIT 6`
          )
          .all() as Array<Record<string, unknown>>)
      : [];
    const topAdPlacementsMap = new Map<number, string[]>();
    if (rawTopAds.length > 0) {
      const topIds = rawTopAds.map((a) => Number(a.id)).filter((id) => Number.isInteger(id));
      if (topIds.length > 0) {
        const placeholders = topIds.map(() => '?').join(', ');
        const rows = db
          .prepare(`SELECT advertisement_id, placement FROM advertisement_placements WHERE advertisement_id IN (${placeholders}) ORDER BY id ASC`)
          .all(...topIds) as Array<{advertisement_id: number; placement: string}>;
        for (const r of rows) {
          const list = topAdPlacementsMap.get(r.advertisement_id) || [];
          if (!list.includes(r.placement)) list.push(r.placement);
          topAdPlacementsMap.set(r.advertisement_id, list);
        }
      }
    }
    const topAds = rawTopAds.map((a) => {
      const saved = topAdPlacementsMap.get(Number(a.id));
      const legacy = String(a.placement || '').trim();
      const placements = saved && saved.length > 0 ? saved : legacy ? [legacy] : [];
      return {
        ...a,
        placement: placements[0] || legacy,
        placements,
      };
    });

    const openSupportTickets = isAdmin
      ? (
          db
            .prepare("SELECT COUNT(*) AS cnt FROM support_requests WHERE status NOT IN ('Resolved', 'Closed')")
            .get() as {cnt: number}
        ).cnt
      : 0;

    const adRevenueGhs = isAdmin
      ? ((
          db
            .prepare("SELECT COALESCE(SUM(amount_ghs), 0) AS total FROM ad_payments WHERE is_test_data = 0 AND status IN ('Verified', 'Recorded')")
            .get() as {total: number}
        ).total)
      : 0;

    const featuredSchoolsCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0 AND is_featured = 1').get() as {
        cnt: number;
      }
    ).cnt;
    const activityLast7Days = (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM activity_logs WHERE created_at >= datetime('now', '-7 days')")
        .get() as {cnt: number}
    ).cnt;
    const activityLast30Days = (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM activity_logs WHERE created_at >= datetime('now', '-30 days')")
        .get() as {cnt: number}
    ).cnt;
    const adEventsLast7Days = (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM ad_events WHERE is_test_data = 0 AND created_at >= datetime('now', '-7 days')")
        .get() as {cnt: number}
    ).cnt;
    const adImpressionsLast7Days = (
      db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM ad_events WHERE is_test_data = 0 AND event_type = 'impression' AND created_at >= datetime('now', '-7 days')"
        )
        .get() as {cnt: number}
    ).cnt;
    const adClicksLast7Days = (
      db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM ad_events WHERE is_test_data = 0 AND event_type = 'click' AND created_at >= datetime('now', '-7 days')"
        )
        .get() as {cnt: number}
    ).cnt;
    const checklistSessionsCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM checklist_progress').get() as {cnt: number}
    ).cnt;
    const supportTotalCount = isAdmin
      ? (db.prepare('SELECT COUNT(*) AS cnt FROM support_requests').get() as {cnt: number}).cnt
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
        featuredSchoolsCount,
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
        totalOpportunitiesCount,
        announcementsPublishedCount,
        announcementsTotalCount,
        approvedCounsellorsCount,
        pendingCounsellorsCount,
        pendingBookingsCount,
        totalBookingsCount,
        registeredUsers,
        registeredStudents,
        staffUsersCount,
        totalAdsCount: adTotals.total_ads,
        totalAdImpressions: adTotals.total_impressions,
        totalAdClicks: adTotals.total_clicks,
        adCtrPercent,
        activeAds,
        sponsoredSchools,
        openSupportTickets,
        supportTotalCount,
        adRevenueGhs,
        activityLast7Days,
        activityLast30Days,
        adEventsLast7Days,
        adImpressionsLast7Days,
        adClicksLast7Days,
        checklistSessionsCount,
      },
      topAds,
      charts: {
        schoolsByRegion,
        schoolsByCategory,
      },
      recentActivities,
      teacherScope: isTeacher
        ? {
            assigned_school_id: req.user?.assigned_school_id ?? null,
            candidate_access_enabled: Boolean(req.user?.assigned_school_id),
          }
        : null,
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
            youtube_url, other_url, logo_url, is_featured, verification_status, verified_at, is_archived
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
          body.is_featured === true || body.is_featured === 1 ? 1 : 0,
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
          is_featured = COALESCE(?, is_featured),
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
        typeof body.is_featured === 'boolean' || body.is_featured === 0 || body.is_featured === 1
          ? body.is_featured
            ? 1
            : 0
          : null,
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
    const prospectusesRows = db
      .prepare(
        `SELECT p.*, s.name AS school_name, s.region AS school_region, s.institution_category AS school_category,
                s.phone AS school_phone, s.email AS school_email, s.website AS school_website
         FROM prospectuses p LEFT JOIN schools s ON s.id = p.school_id ORDER BY p.id DESC`
      )
      .all() as Array<Record<string, unknown>>;
    const prospectuses = prospectusesRows.map((r) => ({
      ...r,
      documents: parseJsonSafe<string[]>(r.documents_json as string, []),
      items: parseJsonSafe<Record<string, unknown>>(r.items_json as string, {}),
    }));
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

  const deriveAdminEducationLevel = (rawLevel: unknown, rawTier: unknown): string => {
    const lvl = typeof rawLevel === 'string' ? rawLevel.trim() : '';
    if (ADMISSION_EDUCATION_LEVELS.includes(lvl as (typeof ADMISSION_EDUCATION_LEVELS)[number])) {
      return lvl;
    }
    const tier = typeof rawTier === 'string' ? rawTier.trim() : '';
    if (tier === 'STEM') return 'STEM Schools';
    if (tier === 'TVET') return 'Technical and TVET Institutions';
    if (tier === 'Technical University') return 'Technical Universities';
    if (tier === 'University / Tertiary') return 'Traditional Universities';
    if (tier === 'College of Education' || tier === 'Health & Nursing Training') {
      return 'Other Tertiary Institutions';
    }
    return 'Senior High Schools (SHS)';
  };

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
    const rawPdfUrl = typeof b.pdf_url === 'string' ? b.pdf_url.trim() : '';
    const safePdfUrl = rawPdfUrl ? sanitizeExternalUrl(rawPdfUrl, false, true) : '';
    if (rawPdfUrl && !safePdfUrl) {
      return res.status(400).json({error: 'Prospectus PDF URL must be an uploaded /uploads/... path or a valid https:// / http:// link.'});
    }
    const rawPortalUrl = typeof b.official_portal_url === 'string' ? b.official_portal_url.trim() : '';
    const safePortalUrl = rawPortalUrl ? sanitizeExternalUrl(rawPortalUrl, false, false) : '';
    if (rawPortalUrl && !safePortalUrl) {
      return res.status(400).json({error: 'Official admission portal URL must be a valid https:// or http:// link.'});
    }

    const docsArr = Array.isArray(b.documents)
      ? b.documents.map((d: unknown) => String(d).trim()).filter(Boolean)
      : typeof b.documents_text === 'string'
      ? b.documents_text
          .split(/\r?\n/)
          .map((d: string) => d.trim())
          .filter(Boolean)
      : [];

    const tierStr = String(b.institution_tier || 'SHS').trim();
    const eduLevelStr = deriveAdminEducationLevel(b.education_level, tierStr);
    const distPerm = PROSPECTUS_DISTRIBUTION_PERMISSIONS.includes(b.distribution_permission)
      ? b.distribution_permission
      : 'Authorised Download';
    const copyrightConfirmed = b.copyright_confirmed === false || b.copyright_confirmed === 0 ? 0 : 1;
    const isFeatured = b.is_featured === true || b.is_featured === 1 ? 1 : 0;

    const info = db
      .prepare(
        `INSERT INTO prospectuses (
          school_id, institution_tier, education_level, requirement_scope, region,
          academic_year, title, version_label, status, reporting_date,
          orientation_info, uniform_notes, rules_notes,
          admission_requirements, minimum_qualifications, required_subjects,
          application_procedure, application_deadline,
          official_portal_url, contact_info, source_attribution,
          pdf_url, distribution_permission, copyright_confirmed, is_featured,
          fees_summary, documents_json, items_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        b.school_id ? Number(b.school_id) : null,
        tierStr,
        eduLevelStr,
        b.requirement_scope === 'Official School Requirement'
          ? 'Official School Requirement'
          : 'General Recommended Guidance',
        String(b.region || 'National (All Regions)').trim(),
        String(b.academic_year).trim(),
        String(b.title).trim(),
        String(b.version_label).trim(),
        b.status === 'Archived' ? 'Archived' : 'Published',
        String(b.reporting_date || '').trim(),
        String(b.orientation_info || '').trim(),
        String(b.uniform_notes || '').trim(),
        String(b.rules_notes || '').trim(),
        String(b.admission_requirements || '').trim(),
        String(b.minimum_qualifications || '').trim(),
        String(b.required_subjects || '').trim(),
        String(b.application_procedure || '').trim(),
        String(b.application_deadline || '').trim(),
        safePortalUrl,
        String(b.contact_info || '').trim(),
        String(b.source_attribution || '').trim(),
        safePdfUrl,
        distPerm,
        copyrightConfirmed,
        isFeatured,
        String(b.fees_summary || '').trim(),
        JSON.stringify(docsArr.length > 0 ? docsArr : defaultDocs),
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

    let safePdfUrlUpdate: string | null = null;
    if (typeof b.pdf_url === 'string') {
      const trimmed = b.pdf_url.trim();
      if (trimmed === '') safePdfUrlUpdate = '';
      else {
        const sanitized = sanitizeExternalUrl(trimmed, false, true);
        if (!sanitized) {
          return res.status(400).json({error: 'Prospectus PDF URL must be an uploaded /uploads/... path or a valid https:// / http:// link.'});
        }
        safePdfUrlUpdate = sanitized;
      }
    }

    let safePortalUrlUpdate: string | null = null;
    if (typeof b.official_portal_url === 'string') {
      const trimmed = b.official_portal_url.trim();
      if (trimmed === '') safePortalUrlUpdate = '';
      else {
        const sanitized = sanitizeExternalUrl(trimmed, false, false);
        if (!sanitized) {
          return res.status(400).json({error: 'Official admission portal URL must be a valid https:// or http:// link.'});
        }
        safePortalUrlUpdate = sanitized;
      }
    }

    let docsJsonUpdate: string | null = null;
    if (Array.isArray(b.documents)) {
      docsJsonUpdate = JSON.stringify(b.documents.map((d: unknown) => String(d).trim()).filter(Boolean));
    }

    let itemsJsonUpdate: string | null = null;
    if (b.items && typeof b.items === 'object') {
      itemsJsonUpdate = JSON.stringify(b.items);
    }

    const schoolIdUpdate =
      b.school_id === null || b.school_id === ''
        ? null
        : b.school_id !== undefined && Number.isInteger(Number(b.school_id))
        ? Number(b.school_id)
        : undefined;

    const eduLevelUpdate =
      typeof b.education_level === 'string' &&
      ADMISSION_EDUCATION_LEVELS.includes(b.education_level.trim() as (typeof ADMISSION_EDUCATION_LEVELS)[number])
        ? b.education_level.trim()
        : typeof b.institution_tier === 'string' && b.institution_tier.trim()
        ? deriveAdminEducationLevel('', b.institution_tier.trim())
        : null;

    const distPermUpdate = PROSPECTUS_DISTRIBUTION_PERMISSIONS.includes(b.distribution_permission)
      ? b.distribution_permission
      : null;

    const copyrightUpdate =
      b.copyright_confirmed === undefined ? null : b.copyright_confirmed === false || b.copyright_confirmed === 0 ? 0 : 1;

    const featuredUpdate =
      b.is_featured === undefined ? null : b.is_featured === true || b.is_featured === 1 ? 1 : 0;

    const info = db
      .prepare(
        `UPDATE prospectuses SET
          school_id = CASE WHEN ? = 1 THEN ? ELSE school_id END,
          institution_tier = COALESCE(?, institution_tier),
          education_level = COALESCE(?, education_level),
          requirement_scope = COALESCE(?, requirement_scope),
          region = COALESCE(?, region),
          academic_year = COALESCE(?, academic_year),
          title = COALESCE(?, title),
          version_label = COALESCE(?, version_label),
          status = COALESCE(?, status),
          pdf_url = COALESCE(?, pdf_url),
          distribution_permission = COALESCE(?, distribution_permission),
          copyright_confirmed = COALESCE(?, copyright_confirmed),
          is_featured = COALESCE(?, is_featured),
          fees_summary = COALESCE(?, fees_summary),
          reporting_date = COALESCE(?, reporting_date),
          orientation_info = COALESCE(?, orientation_info),
          uniform_notes = COALESCE(?, uniform_notes),
          rules_notes = COALESCE(?, rules_notes),
          admission_requirements = COALESCE(?, admission_requirements),
          minimum_qualifications = COALESCE(?, minimum_qualifications),
          required_subjects = COALESCE(?, required_subjects),
          application_procedure = COALESCE(?, application_procedure),
          application_deadline = COALESCE(?, application_deadline),
          official_portal_url = COALESCE(?, official_portal_url),
          contact_info = COALESCE(?, contact_info),
          source_attribution = COALESCE(?, source_attribution),
          documents_json = COALESCE(?, documents_json),
          items_json = COALESCE(?, items_json),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        schoolIdUpdate !== undefined ? 1 : 0,
        schoolIdUpdate ?? null,
        typeof b.institution_tier === 'string' && b.institution_tier.trim() ? b.institution_tier.trim() : null,
        eduLevelUpdate,
        b.requirement_scope === 'Official School Requirement' || b.requirement_scope === 'General Recommended Guidance'
          ? b.requirement_scope
          : null,
        typeof b.region === 'string' && b.region.trim() ? b.region.trim() : null,
        typeof b.academic_year === 'string' && b.academic_year.trim() ? b.academic_year.trim() : null,
        typeof b.title === 'string' && b.title.trim() ? b.title.trim() : null,
        typeof b.version_label === 'string' && b.version_label.trim() ? b.version_label.trim() : null,
        b.status === 'Archived' || b.status === 'Published' ? b.status : null,
        safePdfUrlUpdate,
        distPermUpdate,
        copyrightUpdate,
        featuredUpdate,
        typeof b.fees_summary === 'string' ? b.fees_summary.trim() : null,
        typeof b.reporting_date === 'string' ? b.reporting_date.trim() : null,
        typeof b.orientation_info === 'string' ? b.orientation_info.trim() : null,
        typeof b.uniform_notes === 'string' ? b.uniform_notes.trim() : null,
        typeof b.rules_notes === 'string' ? b.rules_notes.trim() : null,
        typeof b.admission_requirements === 'string' ? b.admission_requirements.trim() : null,
        typeof b.minimum_qualifications === 'string' ? b.minimum_qualifications.trim() : null,
        typeof b.required_subjects === 'string' ? b.required_subjects.trim() : null,
        typeof b.application_procedure === 'string' ? b.application_procedure.trim() : null,
        typeof b.application_deadline === 'string' ? b.application_deadline.trim() : null,
        safePortalUrlUpdate,
        typeof b.contact_info === 'string' ? b.contact_info.trim() : null,
        typeof b.source_attribution === 'string' ? b.source_attribution.trim() : null,
        docsJsonUpdate,
        itemsJsonUpdate,
        id
      );
    if (info.changes === 0) return res.status(404).json({error: 'Prospectus not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_PROSPECTUS',
      targetType: 'prospectus',
      targetId: id,
      details: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : `Updated prospectus #${id}`,
      ipAddress: req.ip || '',
    });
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

  router.delete('/prospectuses/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid prospectus ID.'});
    const info = db.prepare('DELETE FROM prospectuses WHERE id = ?').run(id);
    if (info.changes === 0) return res.status(404).json({error: 'Prospectus not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'DELETE_PROSPECTUS',
      targetType: 'prospectus',
      targetId: id,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  // --- BECE & WASSCE EXAM SCHEDULES & TIMETABLES ---
  router.get('/exam-schedules', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM exam_schedules ORDER BY exam_type ASC, candidate_category ASC, id DESC')
      .all() as Array<Record<string, unknown>>;
    res.json({
      schedules: rows.map((r) => ({
        ...r,
        papers: parseJsonSafe<Array<Record<string, unknown>>>(r.papers_json as string, []),
      })),
    });
  });

  router.post('/exam-schedules', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const b = req.body || {};
    const examType = b.exam_type === 'WASSCE' ? 'WASSCE' : b.exam_type === 'BECE' ? 'BECE' : '';
    const candidateCategory = b.candidate_category === 'Private' ? 'Private' : b.candidate_category === 'School' ? 'School' : '';
    const sittingLabel = String(b.sitting_label || '').trim();
    const academicYear = String(b.academic_year || '').trim();
    if (!examType || !candidateCategory || !sittingLabel || !academicYear) {
      return res.status(400).json({error: 'Exam type (BECE/WASSCE), candidate category (School/Private), sitting label, and academic year are required.'});
    }

    const startDate = String(b.start_date || '').trim();
    const endDate = String(b.end_date || '').trim();
    if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      return res.status(400).json({error: 'Start date must use YYYY-MM-DD format.'});
    }
    if (endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return res.status(400).json({error: 'End date must use YYYY-MM-DD format.'});
    }

    const rawPdfUrl = typeof b.timetable_pdf_url === 'string' ? b.timetable_pdf_url.trim() : '';
    const safePdfUrl = rawPdfUrl ? sanitizeExternalUrl(rawPdfUrl, false, true) : '';
    if (rawPdfUrl && !safePdfUrl) {
      return res.status(400).json({error: 'Timetable PDF URL must be an uploaded /uploads/... path or a valid https:// / http:// link.'});
    }

    const rawSourceUrl = typeof b.official_source_url === 'string' ? b.official_source_url.trim() : 'https://www.waecgh.org';
    const safeSourceUrl = rawSourceUrl ? sanitizeExternalUrl(rawSourceUrl, false, false) : 'https://www.waecgh.org';
    if (rawSourceUrl && !safeSourceUrl) {
      return res.status(400).json({error: 'Official WAEC source URL must be a valid https:// or http:// link.'});
    }

    const papers = Array.isArray(b.papers)
      ? b.papers
          .filter((p: unknown) => p && typeof p === 'object')
          .map((p: Record<string, unknown>) => ({
            date: String(p.date || '').trim(),
            time: String(p.time || '').trim(),
            paper_code: String(p.paper_code || '').trim(),
            subject: String(p.subject || '').trim(),
            duration: String(p.duration || '').trim(),
          }))
          .filter((p: {subject: string}) => p.subject)
      : [];

    const isDateVerified = Boolean(b.is_date_verified && startDate) ? 1 : 0;
    const publishedAtRaw = typeof b.published_at === 'string' ? b.published_at.trim() : '';
    if (publishedAtRaw && !/^\d{4}-\d{2}-\d{2}$/.test(publishedAtRaw)) {
      return res.status(400).json({error: 'Publication date must use YYYY-MM-DD format.'});
    }
    const publishedAt = publishedAtRaw || new Date().toISOString().slice(0, 10);
    const issuingAuthority =
      typeof b.issuing_authority === 'string' && b.issuing_authority.trim()
        ? b.issuing_authority.trim().slice(0, 160)
        : 'WAEC Ghana';

    const info = db
      .prepare(
        `INSERT INTO exam_schedules (
          exam_type, candidate_category, sitting_label, academic_year,
          start_date, end_date, is_date_verified, timetable_status,
          timetable_pdf_url, official_source_url, registration_window,
          registration_guidance, papers_json, issuing_authority, published_at, source_attribution, is_published
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        examType,
        candidateCategory,
        sittingLabel,
        academicYear,
        startDate,
        endDate,
        isDateVerified,
        String(b.timetable_status || (isDateVerified ? 'Official WAEC Timetable Published' : 'Awaiting Official WAEC Release')).trim(),
        safePdfUrl,
        safeSourceUrl,
        String(b.registration_window || '').trim(),
        String(b.registration_guidance || '').trim(),
        JSON.stringify(papers),
        issuingAuthority,
        publishedAt,
        String(b.source_attribution || 'WAEC Ghana (Official Portal)').trim(),
        b.is_published === 0 || b.is_published === false ? 0 : 1
      );

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'CREATE_EXAM_SCHEDULE',
      targetType: 'exam_schedule',
      targetId: Number(info.lastInsertRowid),
      details: `${examType} (${candidateCategory}) — ${sittingLabel}`,
      ipAddress: req.ip || '',
    });

    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.put('/exam-schedules/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid exam schedule ID.'});
    const b = req.body || {};

    const existing = db.prepare('SELECT * FROM exam_schedules WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) return res.status(404).json({error: 'Exam schedule not found.'});

    const startDate = typeof b.start_date === 'string' ? b.start_date.trim() : String(existing.start_date || '');
    const endDate = typeof b.end_date === 'string' ? b.end_date.trim() : String(existing.end_date || '');
    if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      return res.status(400).json({error: 'Start date must use YYYY-MM-DD format.'});
    }
    if (endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return res.status(400).json({error: 'End date must use YYYY-MM-DD format.'});
    }

    let safePdfUrl = String(existing.timetable_pdf_url || '');
    if (typeof b.timetable_pdf_url === 'string') {
      const trimmed = b.timetable_pdf_url.trim();
      if (trimmed === '') safePdfUrl = '';
      else {
        const sanitized = sanitizeExternalUrl(trimmed, false, true);
        if (!sanitized) {
          return res.status(400).json({error: 'Timetable PDF URL must be an uploaded /uploads/... path or a valid https:// / http:// link.'});
        }
        safePdfUrl = sanitized;
      }
    }

    let safeSourceUrl = String(existing.official_source_url || 'https://www.waecgh.org');
    if (typeof b.official_source_url === 'string') {
      const trimmed = b.official_source_url.trim();
      if (trimmed === '') safeSourceUrl = 'https://www.waecgh.org';
      else {
        const sanitized = sanitizeExternalUrl(trimmed, false, false);
        if (!sanitized) {
          return res.status(400).json({error: 'Official WAEC source URL must be a valid https:// or http:// link.'});
        }
        safeSourceUrl = sanitized;
      }
    }

    const papersJson = Array.isArray(b.papers)
      ? JSON.stringify(
          b.papers
            .filter((p: unknown) => p && typeof p === 'object')
            .map((p: Record<string, unknown>) => ({
              date: String(p.date || '').trim(),
              time: String(p.time || '').trim(),
              paper_code: String(p.paper_code || '').trim(),
              subject: String(p.subject || '').trim(),
              duration: String(p.duration || '').trim(),
            }))
            .filter((p: {subject: string}) => p.subject)
        )
      : String(existing.papers_json || '[]');

    const examType = b.exam_type === 'WASSCE' || b.exam_type === 'BECE' ? b.exam_type : existing.exam_type;
    const candidateCategory =
      b.candidate_category === 'Private' || b.candidate_category === 'School'
        ? b.candidate_category
        : existing.candidate_category;
    const isDateVerified =
      b.is_date_verified !== undefined
        ? Boolean(b.is_date_verified && startDate)
          ? 1
          : 0
        : startDate
        ? Number(existing.is_date_verified || 0)
        : 0;

    const publishedAtRaw = typeof b.published_at === 'string' ? b.published_at.trim() : '';
    if (publishedAtRaw && !/^\d{4}-\d{2}-\d{2}$/.test(publishedAtRaw)) {
      return res.status(400).json({error: 'Publication date must use YYYY-MM-DD format.'});
    }
    const nextPublishedAt =
      publishedAtRaw ||
      String(existing.published_at || '').trim() ||
      new Date().toISOString().slice(0, 10);
    const nextIssuingAuthority =
      typeof b.issuing_authority === 'string' && b.issuing_authority.trim()
        ? b.issuing_authority.trim().slice(0, 160)
        : String(existing.issuing_authority || '').trim() || 'WAEC Ghana';

    db.prepare(
      `UPDATE exam_schedules SET
        exam_type = ?,
        candidate_category = ?,
        sitting_label = ?,
        academic_year = ?,
        start_date = ?,
        end_date = ?,
        is_date_verified = ?,
        timetable_status = ?,
        timetable_pdf_url = ?,
        official_source_url = ?,
        registration_window = ?,
        registration_guidance = ?,
        papers_json = ?,
        issuing_authority = ?,
        published_at = ?,
        source_attribution = ?,
        is_published = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      examType,
      candidateCategory,
      typeof b.sitting_label === 'string' && b.sitting_label.trim() ? b.sitting_label.trim() : existing.sitting_label,
      typeof b.academic_year === 'string' && b.academic_year.trim() ? b.academic_year.trim() : existing.academic_year,
      startDate,
      endDate,
      isDateVerified,
      typeof b.timetable_status === 'string' && b.timetable_status.trim()
        ? b.timetable_status.trim()
        : existing.timetable_status,
      safePdfUrl,
      safeSourceUrl,
      typeof b.registration_window === 'string' ? b.registration_window.trim() : existing.registration_window,
      typeof b.registration_guidance === 'string' ? b.registration_guidance.trim() : existing.registration_guidance,
      papersJson,
      nextIssuingAuthority,
      nextPublishedAt,
      typeof b.source_attribution === 'string' && b.source_attribution.trim()
        ? b.source_attribution.trim()
        : existing.source_attribution,
      b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published,
      id
    );

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_EXAM_SCHEDULE',
      targetType: 'exam_schedule',
      targetId: id,
      details: `${examType} (${candidateCategory}) updated`,
      ipAddress: req.ip || '',
    });

    res.json({ok: true});
  });

  router.delete('/exam-schedules/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid exam schedule ID.'});
    const info = db.prepare('DELETE FROM exam_schedules WHERE id = ?').run(id);
    if (info.changes === 0) return res.status(404).json({error: 'Exam schedule not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'DELETE_EXAM_SCHEDULE',
      targetType: 'exam_schedule',
      targetId: id,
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
      const careerCategory = typeof b.career_category === 'string' ? b.career_category.trim() : '';
      const requiredQualifications =
        typeof b.required_qualifications === 'string' ? b.required_qualifications.trim() : '';
      const info = db
        .prepare(
          'INSERT INTO career_pathways (slug, title, career_category, description, required_qualifications, is_published) VALUES (?, ?, ?, ?, ?, 1)'
        )
        .run(slug, title, careerCategory, description, requiredQualifications);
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

  router.patch('/schools/:id/featured', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid school ID.'});
    const existing = db.prepare('SELECT id, name, is_archived FROM schools WHERE id = ?').get(id) as
      | {id: number; name: string; is_archived: number}
      | undefined;
    if (!existing) return res.status(404).json({error: 'Institution not found.'});
    const nextFeatured = req.body?.is_featured ? 1 : 0;
    if (nextFeatured === 1 && existing.is_archived === 1) {
      return res.status(400).json({error: 'Archived institutions cannot be featured.'});
    }
    db.prepare("UPDATE schools SET is_featured = ?, updated_at = datetime('now') WHERE id = ?").run(nextFeatured, id);
    checkpointDb(db);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'TOGGLE_FEATURED_SCHOOL',
      targetType: 'school',
      targetId: id,
      details: `${existing.name}: is_featured -> ${nextFeatured}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true, is_featured: nextFeatured});
  });

  router.put('/content/:kind/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const kind = String(req.params.kind || '').toLowerCase();
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid content ID.'});
    const b = req.body || {};
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    if (!title) return res.status(400).json({error: 'Title is required.'});
    const isPub = b.is_published === 0 || b.is_published === false ? 0 : 1;

    switch (kind) {
      case 'stem': {
        const domain = typeof b.domain === 'string' && b.domain.trim() ? b.domain.trim() : 'STEM & Applied Science';
        const explanation = typeof b.explanation === 'string' ? b.explanation.trim() : '';
        if (!explanation) return res.status(400).json({error: 'Explanation is required for STEM topic.'});
        const info = db
          .prepare(
            "UPDATE stem_topics SET title = ?, domain = ?, explanation = ?, is_published = ?, updated_at = datetime('now') WHERE id = ?"
          )
          .run(title, domain, explanation, isPub, id);
        if (info.changes === 0) return res.status(404).json({error: 'STEM topic not found.'});
        logActivity(db, {
          actorUserId: req.user?.id,
          actorEmail: req.user?.email,
          actorRole: req.user?.role,
          action: 'UPDATE_STEM_TOPIC',
          targetType: 'stem_topics',
          targetId: id,
          details: title,
          ipAddress: req.ip || '',
        });
        checkpointDb(db);
        return res.json({ok: true});
      }
      case 'tvet': {
        const category = typeof b.category === 'string' && b.category.trim() ? b.category.trim() : 'Engineering & Trades';
        const overview = typeof b.overview === 'string' ? b.overview.trim() : '';
        if (!overview) return res.status(400).json({error: 'Overview is required for TVET field.'});
        const certInfo =
          typeof b.certification_info === 'string' && b.certification_info.trim()
            ? b.certification_info.trim()
            : 'National Certificate I & II / CTVET';
        const info = db
          .prepare(
            "UPDATE tvet_fields SET title = ?, category = ?, overview = ?, certification_info = ?, is_published = ?, updated_at = datetime('now') WHERE id = ?"
          )
          .run(title, category, overview, certInfo, isPub, id);
        if (info.changes === 0) return res.status(404).json({error: 'TVET field not found.'});
        logActivity(db, {
          actorUserId: req.user?.id,
          actorEmail: req.user?.email,
          actorRole: req.user?.role,
          action: 'UPDATE_TVET_FIELD',
          targetType: 'tvet_fields',
          targetId: id,
          details: title,
          ipAddress: req.ip || '',
        });
        checkpointDb(db);
        return res.json({ok: true});
      }
      case 'career': {
        const description = typeof b.description === 'string' ? b.description.trim() : '';
        if (!description) return res.status(400).json({error: 'Description is required for career pathway.'});
        const careerCategory = typeof b.career_category === 'string' ? b.career_category.trim() : null;
        const requiredQualifications =
          typeof b.required_qualifications === 'string' ? b.required_qualifications.trim() : null;
        const info = db
          .prepare(
            `UPDATE career_pathways SET
               title = ?,
               career_category = COALESCE(?, career_category),
               description = ?,
               required_qualifications = COALESCE(?, required_qualifications),
               is_published = ?,
               updated_at = datetime('now')
             WHERE id = ?`
          )
          .run(title, careerCategory, description, requiredQualifications, isPub, id);
        if (info.changes === 0) return res.status(404).json({error: 'Career pathway not found.'});
        logActivity(db, {
          actorUserId: req.user?.id,
          actorEmail: req.user?.email,
          actorRole: req.user?.role,
          action: 'UPDATE_CAREER_PATHWAY',
          targetType: 'career_pathways',
          targetId: id,
          details: title,
          ipAddress: req.ip || '',
        });
        checkpointDb(db);
        return res.json({ok: true});
      }
      default:
        return res.status(400).json({error: 'Unsupported content type.'});
    }
  });

  router.delete('/content/:kind/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const kind = String(req.params.kind || '').toLowerCase();
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid content ID.'});

    let info: {changes: number};
    let targetType = '';
    switch (kind) {
      case 'stem':
        targetType = 'stem_topics';
        info = db.prepare('DELETE FROM stem_topics WHERE id = ?').run(id);
        break;
      case 'tvet':
        targetType = 'tvet_fields';
        info = db.prepare('DELETE FROM tvet_fields WHERE id = ?').run(id);
        break;
      case 'career':
        targetType = 'career_pathways';
        info = db.prepare('DELETE FROM career_pathways WHERE id = ?').run(id);
        break;
      default:
        return res.status(400).json({error: 'Unsupported content type.'});
    }
    if (info.changes === 0) return res.status(404).json({error: 'Content record not found.'});
    checkpointDb(db);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'DELETE_EDUCATIONAL_CONTENT',
      targetType,
      targetId: id,
      ipAddress: req.ip || '',
    });
    return res.json({ok: true});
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

    if (req.user?.role === 'teacher') {
      if (!req.user.assigned_school_id) {
        return res.status(403).json({
          error:
            'Your teacher account has not been assigned to a school by an Administrator yet. Candidate access is blocked until a school assignment is configured.',
        });
      }
      sql += ' AND c.preferred_school_id = ?';
      params.push(req.user.assigned_school_id);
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
    let preferredSchoolId = b.preferred_school_id ? Number(b.preferred_school_id) : null;
    if (req.user?.role === 'teacher') {
      if (!req.user.assigned_school_id) {
        return res.status(403).json({
          error:
            'Your teacher account has not been assigned to a school by an Administrator yet. Adding candidates is blocked until a school assignment is configured.',
        });
      }
      if (preferredSchoolId !== null && preferredSchoolId !== req.user.assigned_school_id) {
        return res.status(403).json({
          error: 'Teachers may only add candidates assigned to their own school.',
        });
      }
      preferredSchoolId = req.user.assigned_school_id;
    }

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
    let nextPreferredSchoolId = preferredSchoolIdProvided
      ? b.preferred_school_id
        ? Number(b.preferred_school_id)
        : null
      : existing.preferred_school_id;
    if (req.user?.role === 'teacher') {
      if (!req.user.assigned_school_id) {
        return res.status(403).json({error: 'Teacher school assignment is required to modify candidate records.'});
      }
      if (preferredSchoolIdProvided && Number(b.preferred_school_id || 0) !== req.user.assigned_school_id) {
        return res.status(403).json({error: 'Teachers cannot reassign candidates to another school.'});
      }
      nextPreferredSchoolId = req.user.assigned_school_id;
    }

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
    if (req.user?.role === 'teacher') {
      if (!req.user.assigned_school_id) {
        return res.status(403).json({
          error:
            'Your teacher account has not been assigned to a school by an Administrator yet. Candidate export is blocked until a school assignment is configured.',
        });
      }
      sql += ' AND preferred_school_id = ?';
      params.push(req.user.assigned_school_id);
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

  // --- SUPPORT REQUESTS, COMPLAINTS & HELP CENTRE FAQS (ADMIN ONLY) ---
  const SUPPORT_ATTACH_DIR = getSupportAttachmentsDir();
  const COMPLAINT_CATEGORIES = new Set([
    'Incorrect Information',
    'Report Suspicious Advertisement',
    'Complaint / Safeguarding',
    'School Update Request',
    'Privacy & Data Request',
  ]);

  router.get('/support', requireRole(...ADMIN_ROLES), (req, res) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const categoryFilter = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const complaintsOnly = req.query.complaintsOnly === '1' || req.query.complaintsOnly === 'true';

    const conds: string[] = ['1 = 1'];
    const params: unknown[] = [];
    if (statusFilter && statusFilter !== 'All') {
      conds.push('status = ?');
      params.push(statusFilter);
    }
    if (categoryFilter && categoryFilter !== 'All') {
      conds.push('category = ?');
      params.push(categoryFilter);
    }
    if (complaintsOnly) {
      const list = Array.from(COMPLAINT_CATEGORIES);
      conds.push(`category IN (${list.map(() => '?').join(',')})`);
      params.push(...list);
    }

    const rawTickets = db
      .prepare(
        `SELECT id, ticket_code, user_id, category, sender_name, sender_email, sender_phone,
                subject, message, target_reference, attachment_name, attachment_mime, attachment_size_bytes,
                status, priority, assigned_to, assigned_to_name, admin_response,
                resolved_at, closed_at, created_at, updated_at
         FROM support_requests
         WHERE ${conds.join(' AND ')}
         ORDER BY CASE status WHEN 'Open' THEN 0 WHEN 'In Review' THEN 1 WHEN 'Awaiting User' THEN 2 WHEN 'Resolved' THEN 3 ELSE 4 END, id DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const ticketIds = rawTickets.map((t) => Number(t.id));
    const messagesByTicket = new Map<number, Array<Record<string, unknown>>>();
    if (ticketIds.length > 0) {
      const msgs = db
        .prepare(
          `SELECT id, ticket_id, sender_role, sender_name, sender_user_id, body, created_at
           FROM support_ticket_messages
           WHERE ticket_id IN (${ticketIds.map(() => '?').join(',')})
           ORDER BY id ASC`
        )
        .all(...ticketIds) as Array<Record<string, unknown>>;
      for (const m of msgs) {
        const tid = Number(m.ticket_id);
        const list = messagesByTicket.get(tid) || [];
        list.push(m);
        messagesByTicket.set(tid, list);
      }
    }

    const tickets = rawTickets.map((t) => ({
      ...t,
      messages: messagesByTicket.get(Number(t.id)) || [],
    }));

    const staffAssignees = db
      .prepare(
        `SELECT id, full_name, email, role
         FROM users
         WHERE is_active = 1 AND role IN ('super_admin', 'admin', 'teacher', 'content_manager', 'counsellor')
         ORDER BY full_name ASC`
      )
      .all();

    res.json({tickets, staffAssignees});
  });

  router.patch('/support/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({error: 'Invalid ticket ID.'});
    const existing = db.prepare('SELECT id, ticket_code, status, admin_response FROM support_requests WHERE id = ?').get(id) as
      | {id: number; ticket_code: string; status: string; admin_response: string}
      | undefined;
    if (!existing) return res.status(404).json({error: 'Support ticket not found.'});

    const b = req.body || {};
    const safeStatus = ['Open', 'In Review', 'Awaiting User', 'Resolved', 'Closed'].includes(String(b.status))
      ? String(b.status)
      : null;
    const safePriority = ['Low', 'Normal', 'High', 'Urgent'].includes(String(b.priority))
      ? String(b.priority)
      : null;

    let assignedToClause: number | null | undefined = undefined;
    let assignedToNameClause: string | undefined = undefined;
    if (b.assigned_to !== undefined) {
      if (b.assigned_to === null || b.assigned_to === '' || Number(b.assigned_to) === 0) {
        assignedToClause = null;
        assignedToNameClause = '';
      } else {
        const staffId = Number(b.assigned_to);
        const staffUser = db
          .prepare('SELECT id, full_name FROM users WHERE id = ? AND is_active = 1')
          .get(staffId) as {id: number; full_name: string} | undefined;
        if (!staffUser) {
          return res.status(400).json({error: 'Selected assignee account does not exist or is inactive.'});
        }
        assignedToClause = staffUser.id;
        assignedToNameClause = staffUser.full_name;
      }
    }

    const rawResponse = typeof b.admin_response === 'string' ? b.admin_response.trim() : null;
    const explicitReply = typeof b.reply_message === 'string' ? b.reply_message.trim() : '';

    const resolvedAtUpdate =
      safeStatus === 'Resolved' ? "datetime('now')" : 'resolved_at';
    const closedAtUpdate =
      safeStatus === 'Closed' ? "datetime('now')" : safeStatus ? "''" : 'closed_at';

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE support_requests SET
          status = COALESCE(?, status),
          priority = COALESCE(?, priority),
          assigned_to = CASE WHEN ? THEN ? ELSE assigned_to END,
          assigned_to_name = CASE WHEN ? THEN ? ELSE assigned_to_name END,
          admin_response = COALESCE(?, admin_response),
          resolved_at = ${resolvedAtUpdate},
          closed_at = ${closedAtUpdate},
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        safeStatus,
        safePriority,
        assignedToClause !== undefined ? 1 : 0,
        assignedToClause ?? null,
        assignedToNameClause !== undefined ? 1 : 0,
        assignedToNameClause ?? '',
        explicitReply ? explicitReply : rawResponse,
        id
      );

      const textToAppend = explicitReply || (rawResponse && rawResponse !== (existing.admin_response || '').trim() ? rawResponse : '');
      if (textToAppend) {
        db.prepare(
          `INSERT INTO support_ticket_messages (ticket_id, sender_role, sender_name, sender_user_id, body)
           VALUES (?, 'staff', ?, ?, ?)`
        ).run(id, req.user?.full_name || 'Support Administrator', req.user?.id ?? null, textToAppend.slice(0, 4000));
      }
    });
    tx();

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_SUPPORT_TICKET',
      targetType: 'support_request',
      targetId: id,
      details: `${existing.ticket_code}: Status=${safeStatus || existing.status}${assignedToNameClause !== undefined ? ` Assignee=${assignedToNameClause || 'Unassigned'}` : ''}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  router.post('/support/:id/reply', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({error: 'Invalid ticket ID.'});
    const existing = db.prepare('SELECT id, ticket_code, status FROM support_requests WHERE id = ?').get(id) as
      | {id: number; ticket_code: string; status: string}
      | undefined;
    if (!existing) return res.status(404).json({error: 'Support ticket not found.'});

    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    if (body.length < 2 || body.length > 4000) {
      return res.status(400).json({error: 'Reply text must be between 2 and 4000 characters.'});
    }
    const nextStatus = ['Open', 'In Review', 'Awaiting User', 'Resolved', 'Closed'].includes(String(req.body?.status))
      ? String(req.body.status)
      : existing.status === 'Open'
      ? 'In Review'
      : existing.status;

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO support_ticket_messages (ticket_id, sender_role, sender_name, sender_user_id, body)
         VALUES (?, 'staff', ?, ?, ?)`
      ).run(id, req.user?.full_name || 'Support Administrator', req.user?.id ?? null, body);

      db.prepare(
        `UPDATE support_requests
         SET status = ?,
             admin_response = ?,
             resolved_at = CASE WHEN ? = 'Resolved' THEN datetime('now') ELSE resolved_at END,
             closed_at = CASE WHEN ? = 'Closed' THEN datetime('now') ELSE '' END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextStatus, body, nextStatus, nextStatus, id);
    });
    tx();

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'REPLY_SUPPORT_TICKET',
      targetType: 'support_request',
      targetId: id,
      details: `Staff response added to ${existing.ticket_code} (${nextStatus})`,
      ipAddress: req.ip || '',
    });
    res.status(201).json({ok: true});
  });

  router.get('/support/:id/attachment', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({error: 'Invalid ticket ID.'});
    const row = db
      .prepare('SELECT attachment_name, attachment_stored_name, attachment_mime FROM support_requests WHERE id = ?')
      .get(id) as
      | {attachment_name: string; attachment_stored_name: string; attachment_mime: string}
      | undefined;
    if (!row || !row.attachment_stored_name) {
      return res.status(404).json({error: 'No attachment found for this ticket.'});
    }
    const safeFile = path.basename(row.attachment_stored_name);
    const resolvedPath = path.resolve(SUPPORT_ATTACH_DIR, safeFile);
    if (!resolvedPath.startsWith(SUPPORT_ATTACH_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({error: 'Attachment file is missing from storage.'});
    }
    const downloadName = path.basename(row.attachment_name || safeFile).replace(/["\r\n]/g, '');
    res.setHeader('Content-Type', row.attachment_mime || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    return res.sendFile(resolvedPath);
  });

  router.get('/support/export.csv', requireRole(...ADMIN_ROLES), (_req, res) => {
    const rows = db
      .prepare(
        `SELECT ticket_code, category, priority, status, sender_name, sender_email, sender_phone,
                subject, target_reference, assigned_to_name, attachment_name, admin_response, created_at, updated_at
         FROM support_requests
         ORDER BY id DESC`
      )
      .all() as Array<Record<string, unknown>>;
    const headers = [
      'Ticket Code',
      'Category',
      'Priority',
      'Status',
      'Sender Name',
      'Sender Email',
      'Sender Phone',
      'Subject',
      'Target Reference',
      'Assigned To',
      'Attachment',
      'Latest Staff Response',
      'Created At',
      'Updated At',
    ];
    const lines = [headers.join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.ticket_code,
          r.category,
          r.priority,
          r.status,
          r.sender_name,
          r.sender_email,
          r.sender_phone,
          r.subject,
          r.target_reference,
          r.assigned_to_name,
          r.attachment_name,
          r.admin_response,
          r.created_at,
          r.updated_at,
        ]
          .map((v) => csvEscape(v))
          .join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="edutrust-support-records.csv"');
    res.send(lines.join('\n'));
  });

  // --- HELP CENTRE FAQS MANAGEMENT (ADMIN ONLY) ---
  router.get('/faqs', requireRole(...ADMIN_ROLES), (_req, res) => {
    const faqs = db
      .prepare('SELECT * FROM support_faqs ORDER BY sort_order ASC, id ASC')
      .all();
    res.json({faqs});
  });

  router.post('/faqs', requireRole(...ADMIN_ROLES), (req, res) => {
    const b = req.body || {};
    const category = typeof b.category === 'string' && b.category.trim() ? b.category.trim().slice(0, 80) : 'General & Policies';
    const question = typeof b.question === 'string' ? b.question.trim() : '';
    const answer = typeof b.answer === 'string' ? b.answer.trim() : '';
    const sortOrder = Number.isFinite(Number(b.sort_order)) ? Number(b.sort_order) : 0;
    const isFeatured = b.is_featured ? 1 : 0;
    const isPublished = b.is_published === 0 || b.is_published === false ? 0 : 1;

    if (question.length < 5 || answer.length < 10) {
      return res.status(400).json({error: 'FAQ question and detailed answer are required.'});
    }

    const info = db
      .prepare(
        `INSERT INTO support_faqs (category, question, answer, sort_order, is_featured, is_published)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(category, question.slice(0, 400), answer.slice(0, 4000), sortOrder, isFeatured, isPublished);

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'CREATE_FAQ',
      targetType: 'support_faq',
      targetId: Number(info.lastInsertRowid),
      details: question.slice(0, 120),
      ipAddress: req.ip || '',
    });
    res.status(201).json({ok: true, id: Number(info.lastInsertRowid)});
  });

  router.put('/faqs/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({error: 'Invalid FAQ ID.'});
    const b = req.body || {};
    const category = typeof b.category === 'string' && b.category.trim() ? b.category.trim().slice(0, 80) : 'General & Policies';
    const question = typeof b.question === 'string' ? b.question.trim() : '';
    const answer = typeof b.answer === 'string' ? b.answer.trim() : '';
    const sortOrder = Number.isFinite(Number(b.sort_order)) ? Number(b.sort_order) : 0;
    const isFeatured = b.is_featured ? 1 : 0;
    const isPublished = b.is_published === 0 || b.is_published === false ? 0 : 1;

    if (question.length < 5 || answer.length < 10) {
      return res.status(400).json({error: 'FAQ question and detailed answer are required.'});
    }

    const info = db
      .prepare(
        `UPDATE support_faqs
         SET category = ?, question = ?, answer = ?, sort_order = ?, is_featured = ?, is_published = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(category, question.slice(0, 400), answer.slice(0, 4000), sortOrder, isFeatured, isPublished, id);
    if (info.changes === 0) return res.status(404).json({error: 'FAQ not found.'});

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_FAQ',
      targetType: 'support_faq',
      targetId: id,
      details: question.slice(0, 120),
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  router.delete('/faqs/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({error: 'Invalid FAQ ID.'});
    const info = db.prepare('DELETE FROM support_faqs WHERE id = ?').run(id);
    if (info.changes === 0) return res.status(404).json({error: 'FAQ not found.'});

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'DELETE_FAQ',
      targetType: 'support_faq',
      targetId: id,
      details: `Deleted FAQ #${id}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  // --- ADVERTISING & PAYMENTS (ADMIN ONLY) ---
  router.get('/ads', requireRole(...ADMIN_ROLES), (_req, res) => {
    const today = getAccraNow().date;
    const rawAds = db
      .prepare(
        `SELECT a.*, s.name AS school_name, s.region AS school_region, adv.is_verified AS advertiser_verified
         FROM advertisements a
         LEFT JOIN schools s ON s.id = a.school_id
         LEFT JOIN advertisers adv ON adv.id = a.advertiser_id
         ORDER BY a.is_archived ASC, a.is_test_data ASC, a.id DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const placementRows = db
      .prepare('SELECT advertisement_id, placement FROM advertisement_placements ORDER BY id ASC')
      .all() as Array<{advertisement_id: number; placement: string}>;
    const placementsByAd = new Map<number, string[]>();
    for (const pr of placementRows) {
      const list = placementsByAd.get(pr.advertisement_id) || [];
      if (!list.includes(pr.placement)) list.push(pr.placement);
      placementsByAd.set(pr.advertisement_id, list);
    }

    const adEventCountsRows = db
      .prepare(
        `SELECT advertisement_id, event_type, is_test_data, COUNT(*) AS cnt
         FROM ad_events
         GROUP BY advertisement_id, event_type, is_test_data`
      )
      .all() as Array<{advertisement_id: number; event_type: string; is_test_data: number; cnt: number}>;

    const trackedTotalsByAd = new Map<number, {imp: number; clk: number; genuineImp: number; genuineClk: number}>();
    for (const row of adEventCountsRows) {
      const cur = trackedTotalsByAd.get(row.advertisement_id) || {imp: 0, clk: 0, genuineImp: 0, genuineClk: 0};
      if (row.event_type === 'impression') {
        cur.imp += row.cnt;
        if (Number(row.is_test_data || 0) === 0) cur.genuineImp += row.cnt;
      } else if (row.event_type === 'click') {
        cur.clk += row.cnt;
        if (Number(row.is_test_data || 0) === 0) cur.genuineClk += row.cnt;
      }
      trackedTotalsByAd.set(row.advertisement_id, cur);
    }

    const ads: Array<Record<string, unknown>> = rawAds.map((a) => {
      const adId = Number(a.id);
      const isArchived = Number(a.is_archived || 0) === 1;
      const isTestData = Number(a.is_test_data || 0) === 1;
      const approvalStatus = String(a.approval_status || 'Pending');
      const startDate = String(a.start_date || '');
      const endDate = String(a.end_date || '');
      const isDateExpired = approvalStatus === 'Expired' || (Boolean(endDate) && endDate < today);
      const isScheduled = !isArchived && approvalStatus === 'Approved' && Boolean(startDate) && startDate > today;
      const isCurrentlyLive =
        !isArchived &&
        approvalStatus === 'Approved' &&
        (!startDate || startDate <= today) &&
        (!endDate || endDate >= today);
      const savedPlacements = placementsByAd.get(adId);
      const legacyPlacement = String(a.placement || '').trim();
      const placements =
        savedPlacements && savedPlacements.length > 0
          ? savedPlacements
          : legacyPlacement
            ? [legacyPlacement]
            : [];
      const tracked = trackedTotalsByAd.get(adId) || {imp: 0, clk: 0, genuineImp: 0, genuineClk: 0};
      return {
        ...a,
        is_archived: isArchived ? 1 : 0,
        is_test_data: isTestData ? 1 : 0,
        placement: placements[0] || legacyPlacement,
        placements,
        recorded_impressions: isTestData ? tracked.imp : tracked.genuineImp,
        recorded_clicks: isTestData ? tracked.clk : tracked.genuineClk,
        is_currently_live: isCurrentlyLive,
        is_scheduled: isScheduled,
        is_date_expired: isDateExpired,
      };
    });

    const advertisers = db.prepare('SELECT * FROM advertisers ORDER BY is_test_data ASC, id DESC').all();
    const enquiries = db.prepare('SELECT * FROM ad_enquiries ORDER BY id DESC').all();
    const payments = db
      .prepare(
        `SELECT p.*,
                COALESCE(a.title, 'Campaign #' || p.advertisement_id) AS ad_title,
                COALESCE(a.advertiser_name, 'Unknown Advertiser') AS advertiser_name,
                COALESCE(a.is_archived, 0) AS campaign_archived,
                CASE WHEN p.is_test_data = 1 OR COALESCE(a.is_test_data, 0) = 1 THEN 1 ELSE 0 END AS is_test_data
         FROM ad_payments p
         LEFT JOIN advertisements a ON a.id = p.advertisement_id
         ORDER BY p.id DESC`
      )
      .all() as Array<Record<string, unknown>>;

    let genuineTotalAds = 0;
    let archivedCount = 0;
    let activeCount = 0;
    let scheduledCount = 0;
    let pendingCount = 0;
    let pausedCount = 0;
    let expiredCount = 0;
    let rejectedCount = 0;
    let sponsoredSchoolsCount = 0;

    let testAdsCount = 0;
    let testArchivedCount = 0;
    let testTrackedImpressions = 0;
    let testTrackedClicks = 0;
    let testSeededImpressions = 0;
    let testSeededClicks = 0;

    const genuineEventRowsByPlacement = db
      .prepare(
        `SELECT placement, event_type, COUNT(*) AS cnt
         FROM ad_events
         WHERE is_test_data = 0 AND trim(placement) != ''
         GROUP BY placement, event_type`
      )
      .all() as Array<{placement: string; event_type: string; cnt: number}>;

    const byPlacement = new Map<
      string,
      {placement: string; campaigns: number; active: number; impressions: number; clicks: number}
    >();

    for (const ev of genuineEventRowsByPlacement) {
      const entry = byPlacement.get(ev.placement) || {
        placement: ev.placement,
        campaigns: 0,
        active: 0,
        impressions: 0,
        clicks: 0,
      };
      if (ev.event_type === 'impression') entry.impressions += ev.cnt;
      else if (ev.event_type === 'click') entry.clicks += ev.cnt;
      byPlacement.set(ev.placement, entry);
    }

    for (const a of ads) {
      const isTest = Number(a.is_test_data || 0) === 1;
      const isArchived = Number(a.is_archived || 0) === 1;
      if (isTest) {
        testAdsCount += 1;
        if (isArchived) testArchivedCount += 1;
        testTrackedImpressions += Number(a.recorded_impressions || 0);
        testTrackedClicks += Number(a.recorded_clicks || 0);
        testSeededImpressions += Number(a.impressions_count || 0);
        testSeededClicks += Number(a.clicks_count || 0);
        continue;
      }

      if (isArchived) {
        archivedCount += 1;
        continue;
      }

      genuineTotalAds += 1;
      const status = String(a.approval_status || 'Pending');

      if (a.school_id !== null && a.school_id !== undefined) {
        sponsoredSchoolsCount += 1;
      } else if (String(a.format || '') === 'Sponsored School Profile') {
        sponsoredSchoolsCount += 1;
      }

      if (status === 'Pending') pendingCount += 1;
      else if (status === 'Paused') pausedCount += 1;
      else if (status === 'Rejected') rejectedCount += 1;
      else if (status === 'Expired' || a.is_date_expired) expiredCount += 1;
      else if (a.is_scheduled) scheduledCount += 1;
      else if (a.is_currently_live) activeCount += 1;

      const adPlacements = Array.isArray(a.placements) && a.placements.length > 0
        ? (a.placements as string[])
        : [String(a.placement || 'Unassigned')];

      for (const pl of adPlacements) {
        const entry = byPlacement.get(pl) || {placement: pl, campaigns: 0, active: 0, impressions: 0, clicks: 0};
        entry.campaigns += 1;
        if (a.is_currently_live) entry.active += 1;
        byPlacement.set(pl, entry);
      }
    }

    const genuineAggregateEvents = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN event_type = 'impression' THEN 1 ELSE 0 END), 0) AS imp,
           COALESCE(SUM(CASE WHEN event_type = 'click' THEN 1 ELSE 0 END), 0) AS clk
         FROM ad_events
         WHERE is_test_data = 0`
      )
      .get() as {imp: number; clk: number};

    const totalImpressions = Number(genuineAggregateEvents.imp || 0);
    const totalClicks = Number(genuineAggregateEvents.clk || 0);

    let recordedRevenueGhs = 0;
    let recordedPaymentsCount = 0;
    let pendingPaymentsGhs = 0;
    let testPaymentsCount = 0;
    let testPaymentsGhs = 0;
    for (const p of payments) {
      const st = String(p.status || '');
      const amt = Number(p.amount_ghs || 0);
      if (Number(p.is_test_data || 0) === 1) {
        if (st === 'Verified' || st === 'Recorded') {
          testPaymentsCount += 1;
          testPaymentsGhs += amt;
        }
        continue;
      }
      if (st === 'Verified' || st === 'Recorded') {
        recordedRevenueGhs += amt;
        recordedPaymentsCount += 1;
      } else if (st === 'Pending') {
        pendingPaymentsGhs += amt;
      }
    }

    const placementBreakdown = Array.from(byPlacement.values())
      .map((item) => ({
        ...item,
        ctrPercent: item.impressions > 0 ? Number(((item.clicks / item.impressions) * 100).toFixed(2)) : 0,
      }))
      .sort((a, b) => b.impressions - a.impressions || b.campaigns - a.campaigns);

    res.json({
      today,
      ads,
      advertisers,
      enquiries,
      payments,
      summary: {
        totalAds: genuineTotalAds,
        archivedCount,
        activeCount,
        scheduledCount,
        pendingCount,
        pausedCount,
        expiredCount,
        rejectedCount,
        sponsoredSchoolsCount,
        totalImpressions,
        totalClicks,
        ctrPercent: totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0,
        recordedRevenueGhs: Number(recordedRevenueGhs.toFixed(2)),
        recordedPaymentsCount,
        pendingPaymentsGhs: Number(pendingPaymentsGhs.toFixed(2)),
      },
      testSummary: {
        testAdsCount,
        testArchivedCount,
        testTrackedImpressions,
        testTrackedClicks,
        testSeededImpressions,
        testSeededClicks,
        testPaymentsCount,
        testPaymentsGhs: Number(testPaymentsGhs.toFixed(2)),
      },
      placementBreakdown,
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

  const handleUpdateAdvertiser = (req: Parameters<Router['patch']>[1] extends (req: infer R, ...args: never[]) => unknown ? R : never, res: Parameters<Router['patch']>[1] extends (req: never, res: infer S, ...args: never[]) => unknown ? S : never) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid advertiser ID.'});
    const existing = db.prepare('SELECT * FROM advertisers WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return res.status(404).json({error: 'Advertiser not found.'});

    const b = req.body || {};
    let safeEmail: string | null = null;
    if (b.contact_email !== undefined) {
      const candidate = String(b.contact_email).trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)) {
        return res.status(400).json({error: 'Valid advertiser contact email is required.'});
      }
      safeEmail = candidate;
    }

    const nextOrg =
      typeof b.organization_name === 'string' && b.organization_name.trim() ? b.organization_name.trim() : null;
    const nextCat = typeof b.category === 'string' && b.category.trim() ? b.category.trim() : null;
    const nextContact =
      typeof b.contact_name === 'string' && b.contact_name.trim() ? b.contact_name.trim() : null;
    const nextPhone =
      b.contact_phone !== undefined ? String(b.contact_phone || '').trim() : null;
    const nextWebsite =
      b.website !== undefined ? sanitizeExternalUrl(b.website) : null;
    const nextVerified =
      b.is_verified === undefined ? null : b.is_verified ? 1 : 0;

    db.prepare(
      `UPDATE advertisers SET
        organization_name = COALESCE(?, organization_name),
        category = COALESCE(?, category),
        contact_name = COALESCE(?, contact_name),
        contact_email = COALESCE(?, contact_email),
        contact_phone = COALESCE(?, contact_phone),
        website = COALESCE(?, website),
        is_verified = COALESCE(?, is_verified)
       WHERE id = ?`
    ).run(nextOrg, nextCat, nextContact, safeEmail, nextPhone, nextWebsite, nextVerified, id);

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: b.organization_name !== undefined ? 'UPDATE_ADVERTISER' : 'VERIFY_ADVERTISER',
      targetType: 'advertiser',
      targetId: id,
      details: `${nextOrg || String(existing.organization_name)} (verified=${nextVerified ?? existing.is_verified})`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  };

  router.patch('/advertisers/:id', requireRole(...ADMIN_ROLES), handleUpdateAdvertiser);
  router.put('/advertisers/:id', requireRole(...ADMIN_ROLES), handleUpdateAdvertiser);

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
    'Learning Centre',
    'Scholarships & Opportunities',
    'Career Guidance',
    'Admission Prospectus',
    'BECE & WASSCE Support',
    'Programme Guide',
    'STEM',
    'TVET',
    'Footer',
  ];
  const LEGACY_AD_PLACEMENT_MAP: Record<string, string> = {
    Dashboard: 'Dashboard',
    'School Directory': 'School Directory',
    'Learning Centre': 'Programme Guide',
    'Scholarships & Opportunities': 'Career Guidance',
    'Career Guidance': 'Career Guidance',
    'Admission Prospectus': 'Admission Prospectus',
    'BECE & WASSCE Support': 'Career Guidance',
    'Programme Guide': 'Programme Guide',
    STEM: 'STEM',
    TVET: 'TVET',
    Footer: 'Footer',
  };
  const normalizeRequestedPlacements = (
    rawPlacements: unknown,
    rawLegacyPlacement: unknown
  ): {valid: boolean; placements: string[]; error?: string} => {
    const rawList: string[] = [];
    if (Array.isArray(rawPlacements)) {
      for (const item of rawPlacements) {
        const cleaned = String(item || '').trim();
        if (cleaned) rawList.push(cleaned);
      }
    } else if (typeof rawLegacyPlacement === 'string' && rawLegacyPlacement.trim()) {
      rawList.push(rawLegacyPlacement.trim());
    }
    const deduped = Array.from(new Set(rawList));
    if (deduped.length === 0) {
      return {valid: false, placements: [], error: 'Please select at least one advertisement placement.'};
    }
    const invalid = deduped.find((p) => !ALLOWED_AD_PLACEMENTS.includes(p));
    if (invalid) {
      return {valid: false, placements: [], error: `Unsupported advertisement placement: ${invalid}.`};
    }
    return {valid: true, placements: deduped};
  };
  const ALLOWED_AD_STATUSES = ['Pending', 'Approved', 'Paused', 'Rejected', 'Expired'];

  router.post('/ads', requireRole(...ADMIN_ROLES), (req, res) => {
    const b = req.body || {};
    if (!b.advertiser_name || !b.title || !b.description || !b.destination_url || !b.start_date || !b.end_date) {
      return res.status(400).json({error: 'Advertiser name, title, description, destination URL, and dates are required.'});
    }
    const safeDestUrl = sanitizeExternalUrl(b.destination_url, true);
    if (!safeDestUrl) {
      return res.status(400).json({
        error: 'Destination URL must be a valid https://, http://, or internal #section link (e.g. #prospectus, #stem, #tvet).',
      });
    }
    if (String(b.start_date) > String(b.end_date)) {
      return res.status(400).json({error: 'Campaign end date must be on or after start date.'});
    }
    const safeFormat = b.format ? String(b.format) : 'Educational Banner';
    if (!ALLOWED_AD_FORMATS.includes(safeFormat)) {
      return res.status(400).json({error: 'Unsupported advertisement format.'});
    }
    const placementInput =
      b.placements !== undefined || b.placement !== undefined
        ? normalizeRequestedPlacements(b.placements, b.placement)
        : {valid: true, placements: ['School Directory']};
    if (!placementInput.valid) {
      return res.status(400).json({error: placementInput.error || 'Unsupported advertisement placement.'});
    }
    const selectedPlacements = placementInput.placements;
    const legacyPrimaryPlacement = LEGACY_AD_PLACEMENT_MAP[selectedPlacements[0]] || 'School Directory';

    const safeApprovalStatus = b.approval_status ? String(b.approval_status) : 'Pending';
    if (!ALLOWED_AD_STATUSES.includes(safeApprovalStatus)) {
      return res.status(400).json({error: 'Unsupported advertisement approval status.'});
    }
    const advertiserId = b.advertiser_id ? Number(b.advertiser_id) : null;
    if (advertiserId !== null) {
      if (!Number.isInteger(advertiserId) || advertiserId <= 0) {
        return res.status(400).json({error: 'Invalid advertiser ID selected.'});
      }
      const advRow = db.prepare('SELECT id FROM advertisers WHERE id = ?').get(advertiserId);
      if (!advRow) {
        return res.status(404).json({error: 'Selected advertiser record was not found.'});
      }
    }
    const schoolId = b.school_id ? Number(b.school_id) : null;
    if (schoolId !== null) {
      if (!Number.isInteger(schoolId) || schoolId <= 0) {
        return res.status(400).json({error: 'Invalid sponsored institution ID selected.'});
      }
      const schoolRow = db.prepare('SELECT id FROM schools WHERE id = ? AND is_archived = 0').get(schoolId);
      if (!schoolRow) {
        return res.status(404).json({error: 'Selected institution was not found.'});
      }
    }
    const parsedFee = Number(b.fee_ghs ?? 0);
    if (!Number.isFinite(parsedFee) || parsedFee < 0) {
      return res.status(400).json({error: 'Campaign fee must be zero or a positive number.'});
    }
    const isTestData = b.is_test_data === true || b.is_test_data === 1 || b.is_test_data === '1' ? 1 : 0;
    const createAdTx = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO advertisements (
            advertiser_id, advertiser_name, title, description, format, category, placement,
            destination_url, banner_url, school_id, start_date, end_date, fee_ghs, approval_status, is_test_data
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          advertiserId,
          String(b.advertiser_name).trim(),
          String(b.title).trim(),
          String(b.description).trim(),
          safeFormat,
          String(b.category || 'Education'),
          legacyPrimaryPlacement,
          safeDestUrl,
          sanitizeExternalUrl(b.banner_url, false, true) || '',
          schoolId,
          String(b.start_date),
          String(b.end_date),
          parsedFee,
          safeApprovalStatus,
          isTestData
        );
      const newAdId = Number(info.lastInsertRowid);
      const insertPlStmt = db.prepare(
        'INSERT OR IGNORE INTO advertisement_placements (advertisement_id, placement) VALUES (?, ?)'
      );
      for (const pl of selectedPlacements) {
        insertPlStmt.run(newAdId, pl);
      }
      return newAdId;
    });
    const newAdId = createAdTx();
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'CREATE_ADVERTISEMENT',
      targetType: 'advertisement',
      targetId: newAdId,
      details: `${b.title} [${selectedPlacements.join(', ')}]${isTestData ? ' [TEST/DEMO]' : ''}`,
      ipAddress: req.ip || '',
    });
    res.status(201).json({id: newAdId, placements: selectedPlacements, is_test_data: isTestData});
  });

  const handleUpdateAd = (req: Parameters<Router['patch']>[1] extends (req: infer R, ...args: never[]) => unknown ? R : never, res: Parameters<Router['patch']>[1] extends (req: never, res: infer S, ...args: never[]) => unknown ? S : never) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid advertisement ID.'});
    const existing = db.prepare('SELECT * FROM advertisements WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return res.status(404).json({error: 'Advertisement not found.'});

    const b = req.body || {};
    if (b.approval_status !== undefined && !ALLOWED_AD_STATUSES.includes(String(b.approval_status))) {
      return res.status(400).json({error: 'Unsupported advertisement approval status.'});
    }
    let nextPlacements: string[] | null = null;
    let nextLegacyPlacement: string | null = null;
    if (b.placements !== undefined || b.placement !== undefined) {
      const parsed = normalizeRequestedPlacements(b.placements, b.placement);
      if (!parsed.valid) {
        return res.status(400).json({error: parsed.error || 'Unsupported advertisement placement.'});
      }
      nextPlacements = parsed.placements;
      nextLegacyPlacement = LEGACY_AD_PLACEMENT_MAP[nextPlacements[0]] || 'School Directory';
    }
    if (b.format !== undefined && !ALLOWED_AD_FORMATS.includes(String(b.format))) {
      return res.status(400).json({error: 'Unsupported advertisement format.'});
    }

    let safeDestUrl: string | null = null;
    if (b.destination_url !== undefined) {
      const sanitized = sanitizeExternalUrl(String(b.destination_url), true);
      if (!sanitized) {
        return res.status(400).json({
          error: 'Destination URL must be a valid https://, http://, or internal #section link (e.g. #prospectus, #stem, #tvet).',
        });
      }
      safeDestUrl = sanitized;
    }

    let safeBannerUrl: string | null = null;
    if (b.banner_url !== undefined) {
      const trimmedBanner = String(b.banner_url || '').trim();
      safeBannerUrl = trimmedBanner === '' ? '' : sanitizeExternalUrl(trimmedBanner, false, true);
    }

    const nextStart = typeof b.start_date === 'string' && b.start_date.trim() ? b.start_date.trim() : String(existing.start_date || '');
    const nextEnd = typeof b.end_date === 'string' && b.end_date.trim() ? b.end_date.trim() : String(existing.end_date || '');
    if (nextStart && nextEnd && nextStart > nextEnd) {
      return res.status(400).json({error: 'Campaign end date must be on or after start date.'});
    }

    let nextSchoolId = existing.school_id as number | null;
    if (b.school_id !== undefined) {
      if (b.school_id === null || b.school_id === '') {
        nextSchoolId = null;
      } else {
        const parsedSchool = Number(b.school_id);
        if (!Number.isInteger(parsedSchool) || parsedSchool <= 0) {
          return res.status(400).json({error: 'Invalid sponsored institution ID selected.'});
        }
        const schoolExists = db.prepare('SELECT id FROM schools WHERE id = ?').get(parsedSchool);
        if (!schoolExists) {
          return res.status(404).json({error: 'Selected institution was not found.'});
        }
        nextSchoolId = parsedSchool;
      }
    }

    let nextAdvertiserId = existing.advertiser_id as number | null;
    if (b.advertiser_id !== undefined) {
      if (b.advertiser_id === null || b.advertiser_id === '') {
        nextAdvertiserId = null;
      } else {
        const parsedAdv = Number(b.advertiser_id);
        if (!Number.isInteger(parsedAdv) || parsedAdv <= 0) {
          return res.status(400).json({error: 'Invalid advertiser ID selected.'});
        }
        const advExists = db.prepare('SELECT id FROM advertisers WHERE id = ?').get(parsedAdv);
        if (!advExists) {
          return res.status(404).json({error: 'Selected advertiser was not found.'});
        }
        nextAdvertiserId = parsedAdv;
      }
    }

    if (b.fee_ghs !== undefined && b.fee_ghs !== '') {
      const parsedFee = Number(b.fee_ghs);
      if (!Number.isFinite(parsedFee) || parsedFee < 0) {
        return res.status(400).json({error: 'Campaign fee must be zero or a positive number.'});
      }
    }

    const nextIsTestData: number | null =
      b.is_test_data === undefined ? null : b.is_test_data === true || b.is_test_data === 1 || b.is_test_data === '1' ? 1 : 0;

    const updateAdTx = db.transaction(() => {
      db.prepare(
        `UPDATE advertisements SET
          advertiser_id = ?,
          advertiser_name = COALESCE(?, advertiser_name),
          title = COALESCE(?, title),
          description = COALESCE(?, description),
          format = COALESCE(?, format),
          category = COALESCE(?, category),
          placement = COALESCE(?, placement),
          destination_url = COALESCE(?, destination_url),
          banner_url = COALESCE(?, banner_url),
          school_id = ?,
          start_date = COALESCE(?, start_date),
          end_date = COALESCE(?, end_date),
          fee_ghs = COALESCE(?, fee_ghs),
          approval_status = COALESCE(?, approval_status),
          is_test_data = COALESCE(?, is_test_data),
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        nextAdvertiserId,
        typeof b.advertiser_name === 'string' && b.advertiser_name.trim() ? b.advertiser_name.trim() : null,
        typeof b.title === 'string' && b.title.trim() ? b.title.trim() : null,
        typeof b.description === 'string' && b.description.trim() ? b.description.trim() : null,
        b.format ? String(b.format) : null,
        typeof b.category === 'string' && b.category.trim() ? b.category.trim() : null,
        nextLegacyPlacement,
        safeDestUrl,
        safeBannerUrl,
        nextSchoolId,
        typeof b.start_date === 'string' && b.start_date.trim() ? b.start_date.trim() : null,
        typeof b.end_date === 'string' && b.end_date.trim() ? b.end_date.trim() : null,
        b.fee_ghs !== undefined && b.fee_ghs !== '' ? Number(b.fee_ghs) : null,
        b.approval_status ? String(b.approval_status) : null,
        nextIsTestData,
        id
      );

      if (nextIsTestData !== null) {
        db.prepare('UPDATE ad_events SET is_test_data = ? WHERE advertisement_id = ?').run(nextIsTestData, id);
        db.prepare('UPDATE ad_payments SET is_test_data = ? WHERE advertisement_id = ?').run(nextIsTestData, id);
      }

      if (nextPlacements !== null) {
        db.prepare('DELETE FROM advertisement_placements WHERE advertisement_id = ?').run(id);
        const insertPlStmt = db.prepare(
          'INSERT OR IGNORE INTO advertisement_placements (advertisement_id, placement) VALUES (?, ?)'
        );
        for (const pl of nextPlacements) {
          insertPlStmt.run(id, pl);
        }
      }
    });
    updateAdTx();
    checkpointDb(db);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_ADVERTISEMENT',
      targetType: 'advertisement',
      targetId: id,
      details: `${typeof b.title === 'string' && b.title.trim() ? b.title.trim() : String(existing.title)} [${b.approval_status || String(existing.approval_status)}]`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  };

  router.patch('/ads/:id', requireRole(...ADMIN_ROLES), handleUpdateAd);
  router.put('/ads/:id', requireRole(...ADMIN_ROLES), handleUpdateAd);

  // Permanent deletion is disabled so advertising payment records and event history are preserved permanently.
  router.delete('/ads/:id', requireRole(...ADMIN_ROLES), (_req, res) => {
    return res.status(405).json({
      error: 'Permanent campaign deletion is disabled to preserve payment records and event history. Archive the campaign instead.',
    });
  });

  router.post('/ads/:id/archive', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({error: 'Invalid advertisement ID.'});
    const existing = db.prepare('SELECT id, title, is_archived FROM advertisements WHERE id = ?').get(id) as
      | {id: number; title: string; is_archived: number}
      | undefined;
    if (!existing) return res.status(404).json({error: 'Advertisement not found.'});
    if (Number(existing.is_archived || 0) === 1) {
      return res.json({ok: true, alreadyArchived: true});
    }
    db.prepare(
      "UPDATE advertisements SET is_archived = 1, archived_at = datetime('now'), archived_by = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(req.user?.id ?? null, id);
    checkpointDb(db);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'ARCHIVE_ADVERTISEMENT',
      targetType: 'advertisement',
      targetId: id,
      details: `Archived campaign: ${existing.title} (payments & event history preserved)`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true, is_archived: 1});
  });

  router.post('/ads/:id/restore', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({error: 'Invalid advertisement ID.'});
    const existing = db.prepare('SELECT id, title, is_archived FROM advertisements WHERE id = ?').get(id) as
      | {id: number; title: string; is_archived: number}
      | undefined;
    if (!existing) return res.status(404).json({error: 'Advertisement not found.'});
    if (Number(existing.is_archived || 0) === 0) {
      return res.json({ok: true, alreadyActive: true});
    }
    db.prepare(
      "UPDATE advertisements SET is_archived = 0, archived_at = '', archived_by = NULL, updated_at = datetime('now') WHERE id = ?"
    ).run(id);
    checkpointDb(db);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'RESTORE_ADVERTISEMENT',
      targetType: 'advertisement',
      targetId: id,
      details: `Restored campaign: ${existing.title}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true, is_archived: 0});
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
    const adExists = db
      .prepare('SELECT id, is_test_data FROM advertisements WHERE id = ?')
      .get(Number(advertisement_id)) as {id: number; is_test_data: number} | undefined;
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
    const providerUsingTestKey =
      (safeProvider === 'Paystack' && String(process.env.PAYSTACK_SECRET_KEY || '').trim().startsWith('sk_test_')) ||
      (safeProvider === 'Flutterwave' && String(process.env.FLUTTERWAVE_SECRET_KEY || '').trim().startsWith('FLWSECK_TEST'));
    const isTestFlag =
      Number(adExists.is_test_data || 0) === 1 || Boolean(req.body?.is_test_data) || providerUsingTestKey ? 1 : 0;
    const info = db
      .prepare(
        `INSERT INTO ad_payments (advertisement_id, provider, reference, amount_ghs, status, notes, recorded_by, is_test_data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(advertisement_id),
        safeProvider,
        cleanRef,
        amt,
        status,
        String(notes || ''),
        req.user?.id ?? null,
        isTestFlag
      );
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'RECORD_AD_PAYMENT',
      targetType: 'ad_payment',
      targetId: Number(info.lastInsertRowid),
      details: `${safeProvider} GHS ${amt.toFixed(2)} (${cleanRef})${isTestFlag ? ' [TEST/DEMO]' : ''}`,
      ipAddress: req.ip || '',
    });
    res.status(201).json({id: Number(info.lastInsertRowid), status, is_test_data: isTestFlag});
  });

  router.get('/export/ad-revenue.csv', requireRole(...ADMIN_ROLES), (req, res) => {
    const includeTest = req.query.include_test === '1' || req.query.include_test === 'true';
    const rows = db
      .prepare(
        `SELECT p.reference,
                CASE WHEN p.is_test_data = 1 OR COALESCE(a.is_test_data, 0) = 1 THEN 'TEST/DEMO' ELSE 'Genuine' END AS classification,
                COALESCE(a.advertiser_name, 'Unknown Advertiser') AS advertiser_name,
                COALESCE(a.title, 'Campaign #' || p.advertisement_id) AS title,
                CASE WHEN COALESCE(a.is_archived, 0) = 1 THEN 'Yes' ELSE 'No' END AS campaign_archived,
                p.provider, p.amount_ghs, p.currency, p.status, p.paid_at,
                COALESCE(ev.impressions, 0) AS recorded_impressions,
                COALESCE(ev.clicks, 0) AS recorded_clicks
         FROM ad_payments p
         LEFT JOIN advertisements a ON a.id = p.advertisement_id
         LEFT JOIN (
           SELECT advertisement_id,
                  SUM(CASE WHEN event_type = 'impression' AND is_test_data = 0 THEN 1 ELSE 0 END) AS impressions,
                  SUM(CASE WHEN event_type = 'click' AND is_test_data = 0 THEN 1 ELSE 0 END) AS clicks
           FROM ad_events
           GROUP BY advertisement_id
         ) ev ON ev.advertisement_id = p.advertisement_id
         ${includeTest ? '' : 'WHERE p.is_test_data = 0 AND COALESCE(a.is_test_data, 0) = 0'}
         ORDER BY p.paid_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    const headers = [
      'reference',
      'classification',
      'advertiser_name',
      'title',
      'campaign_archived',
      'provider',
      'amount_ghs',
      'currency',
      'status',
      'paid_at',
      'recorded_impressions',
      'recorded_clicks',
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

    if (req.user?.role === 'teacher') {
      if (!req.user.assigned_school_id) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // ignore cleanup failure
        }
        return res.status(403).json({
          error: 'Teacher accounts must be assigned to a school before uploading documents.',
        });
      }
      if (validSchoolId !== null && validSchoolId !== req.user.assigned_school_id) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // ignore cleanup failure
        }
        return res.status(403).json({
          error: 'Teachers may only upload documents for their own assigned school.',
        });
      }
      validSchoolId = req.user.assigned_school_id;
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
      size_bytes: req.file.size,
    });
  });

  router.get('/uploads', requireRole(...UPLOAD_ROLES), (req, res) => {
    if (req.user?.role === 'teacher') {
      if (!req.user.assigned_school_id) {
        return res.status(403).json({
          error: 'Teacher accounts require an assigned school before accessing school documents.',
        });
      }
      const docs = db
        .prepare('SELECT * FROM uploaded_documents WHERE school_id = ? ORDER BY id DESC')
        .all(req.user.assigned_school_id);
      return res.json({documents: docs});
    }
    const docs = db.prepare('SELECT * FROM uploaded_documents ORDER BY id DESC').all();
    res.json({documents: docs});
  });

  router.get('/uploads/:id/file', requireRole(...UPLOAD_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({error: 'Invalid document ID.'});
    }
    const doc = db
      .prepare('SELECT id, original_name, stored_name, mime_type, school_id FROM uploaded_documents WHERE id = ?')
      .get(id) as
      | {id: number; original_name: string; stored_name: string; mime_type: string; school_id: number | null}
      | undefined;
    if (!doc) {
      return res.status(404).json({error: 'Uploaded document not found.'});
    }
    if (req.user?.role === 'teacher') {
      if (!req.user.assigned_school_id || doc.school_id !== req.user.assigned_school_id) {
        return res.status(403).json({
          error: 'Teachers may only download uploaded documents assigned to their own school.',
        });
      }
    }
    const uploadsDir = path.resolve(getUploadsDir());
    const safeFile = path.basename(doc.stored_name || '');
    const resolvedPath = path.resolve(uploadsDir, safeFile);
    if (!safeFile || !resolvedPath.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({error: 'Uploaded file is missing from storage.'});
    }
    const downloadName = path.basename(doc.original_name || safeFile).replace(/["\r\n]/g, '');
    res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    return res.sendFile(resolvedPath);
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
    if (isProtectedSuperAdminEmail(cleanEmail) && safeRole !== 'super_admin') {
      return res.status(403).json({error: 'This email address is reserved for the Super Administrator role.'});
    }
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

    const nextIsActive =
      typeof is_active === 'boolean'
        ? is_active
          ? 1
          : 0
        : typeof is_active === 'number'
          ? is_active
            ? 1
            : 0
          : null;

    // Protect primary configured Super Administrator email
    if (target.role === 'super_admin' && isProtectedSuperAdminEmail(target.email)) {
      if (role && role !== 'super_admin') {
        return res.status(403).json({error: 'The primary Super Administrator account cannot be demoted.'});
      }
      if (nextIsActive === 0) {
        return res.status(403).json({error: 'The primary Super Administrator account cannot be deactivated.'});
      }
    }

    // Protect sole active super_admin
    if (target.role === 'super_admin' && ((role && role !== 'super_admin') || nextIsActive === 0)) {
      const otherSuperAdmins = (
        db
          .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'super_admin' AND is_active = 1 AND id != ?")
          .get(id) as {cnt: number}
      ).cnt;
      if (otherSuperAdmins === 0) {
        return res.status(400).json({error: 'Cannot demote or deactivate the sole active Super Administrator.'});
      }
    }

    // Protect sole active super_admin/admin
    if (isAdminRole(target.role) && ((role && !isAdminRole(role)) || nextIsActive === 0)) {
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

    let nextAssignedSchoolId: number | null = target.assigned_school_id;
    if (assigned_school_id !== undefined) {
      if (assigned_school_id === null || String(assigned_school_id).trim() === '') {
        nextAssignedSchoolId = null;
      } else {
        const parsedSchoolId = Number(assigned_school_id);
        if (!Number.isInteger(parsedSchoolId) || parsedSchoolId <= 0) {
          return res.status(400).json({error: 'Invalid assigned school ID.'});
        }
        const schoolExists = db.prepare('SELECT id FROM schools WHERE id = ?').get(parsedSchoolId);
        if (!schoolExists) {
          return res.status(400).json({error: 'Assigned institution does not exist.'});
        }
        nextAssignedSchoolId = parsedSchoolId;
      }
    }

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
      nextIsActive,
      nextAssignedSchoolId,
      id
    );

    if (nextIsActive === 0) {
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
  const computeLocalFileSize = (rawUrl: string): number => {
    const cleaned = String(rawUrl || '').trim();
    if (!cleaned.startsWith('/uploads/') && !cleaned.startsWith('/learning-materials/')) return 0;
    const baseDir = cleaned.startsWith('/uploads/')
      ? getUploadsDir()
      : getLearningMaterialsDir();
    const resolved = path.resolve(baseDir, path.basename(cleaned));
    if (!resolved.startsWith(baseDir + path.sep)) return 0;
    try {
      const stat = fs.statSync(resolved);
      return stat.isFile() ? stat.size : 0;
    } catch {
      return 0;
    }
  };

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

    const rawFileUrl = typeof b.file_url === 'string' ? b.file_url.trim() : '';
    const fileUrl = sanitizeExternalUrl(rawFileUrl, false, true);
    if (rawFileUrl && !fileUrl) {
      return res.status(400).json({
        error: 'Main PDF URL must be an uploaded /uploads/... path, /learning-materials/... path, or valid http(s) URL.',
      });
    }

    const rawGuideUrl = typeof b.answer_guide_url === 'string' ? b.answer_guide_url.trim() : '';
    const guideUrl = sanitizeExternalUrl(rawGuideUrl, false, true);
    if (rawGuideUrl && !guideUrl) {
      return res.status(400).json({
        error: 'Answer guide PDF URL must be an uploaded /uploads/... path, /learning-materials/... path, or valid http(s) URL.',
      });
    }

    const rawExternalUrl = typeof b.external_url === 'string' ? b.external_url.trim() : '';
    const externalUrl = sanitizeExternalUrl(rawExternalUrl, false, false);
    if (rawExternalUrl && !externalUrl) {
      return res.status(400).json({
        error: 'External educational or video URL must be a valid http:// or https:// web address.',
      });
    }

    const contentBody = String(b.content_body || '').trim();
    if ((rType === 'Video Link' || rType === 'External Resource') && !externalUrl) {
      return res.status(400).json({
        error: `A valid https:// URL is required for ${rType} resources.`,
      });
    }
    if (rType === 'PDF' && !fileUrl && !contentBody) {
      return res.status(400).json({
        error: 'Please upload a PDF file, provide a PDF URL, or enter study notes text to generate a PDF.',
      });
    }

    const mainSize = computeLocalFileSize(fileUrl);
    const guideSize = computeLocalFileSize(guideUrl);
    const isFeatured = b.is_featured === true || b.is_featured === 1 ? 1 : 0;
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${Date.now().toString(36).slice(-4)}`;

    const resourceYear = typeof b.resource_year === 'string' ? b.resource_year.trim().slice(0, 40) : '';

    const info = db
      .prepare(
        `INSERT INTO learning_resources (
          slug, title, category, subject, level_tag, education_level, exam_type, resource_year,
          summary, content_body, resource_type, file_url, answer_guide_url, answer_guide_body,
          external_url, copyright_owner, copyright_confirmed, source_attribution, license_type,
          is_published, is_featured, file_size_bytes, answer_guide_size_bytes, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        slug,
        title,
        category,
        String(b.subject || '').trim(),
        String(b.level_tag || b.education_level || 'JHS & SHS').trim(),
        String(b.education_level || 'JHS & SHS').trim(),
        String(b.exam_type || 'General').trim(),
        resourceYear,
        summary,
        contentBody,
        rType,
        fileUrl,
        guideUrl,
        String(b.answer_guide_body || '').trim(),
        externalUrl,
        copyrightOwner,
        String(b.source_attribution || '').trim(),
        String(b.license_type || 'EduTrust Original Open Resource').trim(),
        b.is_published === false || b.is_published === 0 ? 0 : 1,
        isFeatured,
        mainSize,
        guideSize,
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

    let sanitizedFileUrl: string | null = null;
    let updatedMainSize: number | null = null;
    if (typeof b.file_url === 'string') {
      const trimmed = b.file_url.trim();
      sanitizedFileUrl = sanitizeExternalUrl(trimmed, false, true);
      if (trimmed && !sanitizedFileUrl) {
        return res.status(400).json({
          error: 'Main PDF URL must be an uploaded /uploads/... path, /learning-materials/... path, or valid http(s) URL.',
        });
      }
      updatedMainSize = sanitizedFileUrl ? computeLocalFileSize(sanitizedFileUrl) : 0;
    }

    let sanitizedGuideUrl: string | null = null;
    let updatedGuideSize: number | null = null;
    if (typeof b.answer_guide_url === 'string') {
      const trimmed = b.answer_guide_url.trim();
      sanitizedGuideUrl = sanitizeExternalUrl(trimmed, false, true);
      if (trimmed && !sanitizedGuideUrl) {
        return res.status(400).json({
          error: 'Answer guide PDF URL must be an uploaded /uploads/... path, /learning-materials/... path, or valid http(s) URL.',
        });
      }
      updatedGuideSize = sanitizedGuideUrl ? computeLocalFileSize(sanitizedGuideUrl) : 0;
    }

    let sanitizedExternalUrl: string | null = null;
    if (typeof b.external_url === 'string') {
      const trimmed = b.external_url.trim();
      sanitizedExternalUrl = sanitizeExternalUrl(trimmed, false, false);
      if (trimmed && !sanitizedExternalUrl) {
        return res.status(400).json({
          error: 'External educational or video URL must be a valid http:// or https:// web address.',
        });
      }
    }

    const normalizedPublished =
      typeof b.is_published === 'number'
        ? b.is_published ? 1 : 0
        : typeof b.is_published === 'boolean'
          ? b.is_published ? 1 : 0
          : null;

    const normalizedFeatured =
      typeof b.is_featured === 'number'
        ? b.is_featured ? 1 : 0
        : typeof b.is_featured === 'boolean'
          ? b.is_featured ? 1 : 0
          : null;

    const info = db
      .prepare(
        `UPDATE learning_resources SET
          title = COALESCE(?, title),
          category = COALESCE(?, category),
          subject = COALESCE(?, subject),
          level_tag = COALESCE(?, level_tag),
          education_level = COALESCE(?, education_level),
          exam_type = COALESCE(?, exam_type),
          resource_year = COALESCE(?, resource_year),
          summary = COALESCE(?, summary),
          content_body = COALESCE(?, content_body),
          resource_type = COALESCE(?, resource_type),
          file_url = COALESCE(?, file_url),
          file_size_bytes = COALESCE(?, file_size_bytes),
          answer_guide_url = COALESCE(?, answer_guide_url),
          answer_guide_size_bytes = COALESCE(?, answer_guide_size_bytes),
          answer_guide_body = COALESCE(?, answer_guide_body),
          external_url = COALESCE(?, external_url),
          copyright_owner = COALESCE(?, copyright_owner),
          source_attribution = COALESCE(?, source_attribution),
          license_type = COALESCE(?, license_type),
          is_published = COALESCE(?, is_published),
          is_featured = COALESCE(?, is_featured),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        typeof b.title === 'string' && b.title.trim() ? b.title.trim() : null,
        cat,
        typeof b.subject === 'string' ? b.subject.trim() : null,
        typeof b.level_tag === 'string' ? b.level_tag.trim() : null,
        typeof b.education_level === 'string' && b.education_level.trim() ? b.education_level.trim() : null,
        typeof b.exam_type === 'string' && b.exam_type.trim() ? b.exam_type.trim() : null,
        typeof b.resource_year === 'string' ? b.resource_year.trim().slice(0, 40) : null,
        typeof b.summary === 'string' && b.summary.trim() ? b.summary.trim() : null,
        typeof b.content_body === 'string' ? b.content_body : null,
        rType,
        sanitizedFileUrl,
        updatedMainSize,
        sanitizedGuideUrl,
        updatedGuideSize,
        typeof b.answer_guide_body === 'string' ? b.answer_guide_body : null,
        sanitizedExternalUrl,
        typeof b.copyright_owner === 'string' && b.copyright_owner.trim() ? b.copyright_owner.trim() : null,
        typeof b.source_attribution === 'string' ? b.source_attribution.trim() : null,
        typeof b.license_type === 'string' ? b.license_type.trim() : null,
        normalizedPublished,
        normalizedFeatured,
        id
      );
    if (info.changes === 0) return res.status(404).json({error: 'Learning resource not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_LEARNING_RESOURCE',
      targetType: 'learning_resource',
      targetId: id,
      details: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : 'Updated resource metadata/status',
      ipAddress: req.ip || '',
    });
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
  const classifyAdminOpportunityDeadline = (deadlineRaw: unknown, today: string, openingDateRaw?: unknown) => {
    const deadline = typeof deadlineRaw === 'string' ? deadlineRaw.trim() : '';
    const openingDate = typeof openingDateRaw === 'string' ? openingDateRaw.trim() : '';
    const hasValidDeadline = Boolean(deadline && /^\d{4}-\d{2}-\d{2}$/.test(deadline));
    const hasValidOpening = Boolean(openingDate && /^\d{4}-\d{2}-\d{2}$/.test(openingDate));

    const daysRemaining = hasValidDeadline
      ? Math.round((Date.parse(`${deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000)
      : null;

    if (daysRemaining !== null && daysRemaining < 0) {
      return {
        deadline_status: 'Closed' as const,
        is_expired: true,
        days_remaining: daysRemaining,
      };
    }
    if (hasValidOpening && openingDate > today) {
      return {
        deadline_status: 'Opening Soon' as const,
        is_expired: false,
        days_remaining: daysRemaining,
      };
    }
    if (daysRemaining !== null && daysRemaining <= 30) {
      return {
        deadline_status: 'Closing Soon' as const,
        is_expired: false,
        days_remaining: daysRemaining,
      };
    }
    return {
      deadline_status: 'Open' as const,
      is_expired: false,
      days_remaining: daysRemaining,
    };
  };

  router.get('/opportunities', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const today = getAccraNow().date;
    const rows = db.prepare('SELECT * FROM opportunities ORDER BY is_archived ASC, id DESC').all() as Array<
      Record<string, unknown>
    >;
    res.json({
      opportunities: rows.map((r) => ({
        ...r,
        ...classifyAdminOpportunityDeadline(r.deadline, today, r.opening_date),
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
    const scholarshipCategory =
      typeof b.scholarship_category === 'string' &&
      SCHOLARSHIP_CATEGORIES.includes(b.scholarship_category.trim() as (typeof SCHOLARSHIP_CATEGORIES)[number])
        ? b.scholarship_category.trim()
        : '';
    const fundingType =
      typeof b.funding_type === 'string' &&
      OPPORTUNITY_FUNDING_TYPES.includes(b.funding_type.trim() as (typeof OPPORTUNITY_FUNDING_TYPES)[number])
        ? b.funding_type.trim()
        : '';

    const openingDate = typeof b.opening_date === 'string' ? b.opening_date.trim() : '';
    if (openingDate && !/^\d{4}-\d{2}-\d{2}$/.test(openingDate)) {
      return res.status(400).json({error: 'Opening date must be YYYY-MM-DD or left blank.'});
    }
    const deadline = typeof b.deadline === 'string' ? b.deadline.trim() : '';
    if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
      return res.status(400).json({error: 'Deadline must be YYYY-MM-DD or left blank if rolling.'});
    }
    if (openingDate && deadline && openingDate > deadline) {
      return res.status(400).json({error: 'Application opening date cannot be after the closing deadline.'});
    }

    const rawLink = typeof b.official_link === 'string' ? b.official_link.trim() : '';
    const safeLink = rawLink ? sanitizeExternalUrl(rawLink, false, false) : '';
    if (rawLink && !safeLink) {
      return res.status(400).json({error: 'Official application link must be a valid https:// or http:// URL.'});
    }
    const rawDocUrl = typeof b.supporting_document_url === 'string' ? b.supporting_document_url.trim() : '';
    const safeDocUrl = rawDocUrl ? sanitizeExternalUrl(rawDocUrl, false, true) : '';
    if (rawDocUrl && !safeDocUrl) {
      return res.status(400).json({
        error: 'Supporting document must be an uploaded /uploads/... file or a valid https:// / http:// link.',
      });
    }

    const safeVer = ['Verified', 'Provisional', 'Unverified'].includes(b.verification_status)
      ? b.verification_status
      : 'Verified';
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${Date.now().toString(36).slice(-4)}`;

    const educationLevel = String(b.education_level || '').trim() || 'All Levels';
    const locationScope = String(b.location_scope || '').trim() || 'Local (Ghana)';
    const countryRegion = String(b.country_region || '').trim() || 'Ghana';
    const subjectFocus = String(b.subject_focus || '').trim() || 'All Subjects / Open';
    const benefits = String(b.benefits || '').trim();
    const deadlineNote = String(b.deadline_note || '').trim();
    const supportingDocName = String(b.supporting_document_name || '').trim().slice(0, 140);
    const contactInfo = String(b.contact_info || '').trim().slice(0, 300);
    const isFeatured = b.is_featured === true || b.is_featured === 1 ? 1 : 0;
    const isPublished = b.is_published === false || b.is_published === 0 ? 0 : 1;

    const info = db
      .prepare(
        `INSERT INTO opportunities (
          slug, title, opportunity_type, scholarship_category, funding_type, provider,
          education_level, location_scope, country_region, subject_focus, description,
          benefits, eligibility, requirements, opening_date, deadline, deadline_note,
          application_instructions, official_link, supporting_document_url, supporting_document_name,
          contact_info, source_of_info, verification_status, is_published, is_featured, is_archived, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        slug,
        title,
        oppType,
        scholarshipCategory,
        fundingType,
        provider,
        educationLevel,
        locationScope,
        countryRegion,
        subjectFocus,
        description,
        benefits,
        String(b.eligibility || '').trim(),
        String(b.requirements || '').trim(),
        openingDate,
        deadline,
        deadlineNote,
        String(b.application_instructions || '').trim(),
        safeLink,
        safeDocUrl,
        supportingDocName,
        contactInfo,
        String(b.source_of_info || '').trim(),
        safeVer,
        isPublished,
        isFeatured,
        req.user?.id ?? null
      );

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'CREATE_OPPORTUNITY',
      targetType: 'opportunity',
      targetId: Number(info.lastInsertRowid),
      details: `${title} (${scholarshipCategory || oppType})`,
      ipAddress: req.ip || '',
    });
    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.put('/opportunities/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid opportunity ID.'});
    const existing = db
      .prepare('SELECT id, opening_date, deadline FROM opportunities WHERE id = ?')
      .get(id) as {id: number; opening_date: string; deadline: string} | undefined;
    if (!existing) return res.status(404).json({error: 'Opportunity not found.'});

    const b = req.body || {};
    const openingDate = typeof b.opening_date === 'string' ? b.opening_date.trim() : null;
    if (openingDate && openingDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(openingDate)) {
      return res.status(400).json({error: 'Opening date must be YYYY-MM-DD or left blank.'});
    }
    const deadline = typeof b.deadline === 'string' ? b.deadline.trim() : null;
    if (deadline && deadline !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
      return res.status(400).json({error: 'Deadline must be YYYY-MM-DD or left blank if rolling.'});
    }
    const effectiveOpening = openingDate !== null ? openingDate : existing.opening_date;
    const effectiveDeadline = deadline !== null ? deadline : existing.deadline;
    if (effectiveOpening && effectiveDeadline && effectiveOpening > effectiveDeadline) {
      return res.status(400).json({error: 'Application opening date cannot be after the closing deadline.'});
    }

    let safeLinkUpdate: string | null = null;
    if (typeof b.official_link === 'string') {
      const trimmedLink = b.official_link.trim();
      if (trimmedLink === '') {
        safeLinkUpdate = '';
      } else {
        const sanitized = sanitizeExternalUrl(trimmedLink, false, false);
        if (!sanitized) {
          return res.status(400).json({error: 'Official application link must be a valid https:// or http:// URL.'});
        }
        safeLinkUpdate = sanitized;
      }
    }

    let safeDocUpdate: string | null = null;
    if (typeof b.supporting_document_url === 'string') {
      const trimmedDoc = b.supporting_document_url.trim();
      if (trimmedDoc === '') {
        safeDocUpdate = '';
      } else {
        const sanitizedDoc = sanitizeExternalUrl(trimmedDoc, false, true);
        if (!sanitizedDoc) {
          return res.status(400).json({
            error: 'Supporting document must be an uploaded /uploads/... file or a valid https:// / http:// link.',
          });
        }
        safeDocUpdate = sanitizedDoc;
      }
    }

    let categoryUpdate: string | null = null;
    if (typeof b.scholarship_category === 'string') {
      const trimmedCat = b.scholarship_category.trim();
      if (trimmedCat === '') {
        categoryUpdate = '';
      } else if (SCHOLARSHIP_CATEGORIES.includes(trimmedCat as (typeof SCHOLARSHIP_CATEGORIES)[number])) {
        categoryUpdate = trimmedCat;
      } else {
        return res.status(400).json({error: 'Unsupported scholarship category.'});
      }
    }

    let fundingUpdate: string | null = null;
    if (typeof b.funding_type === 'string') {
      const trimmedFund = b.funding_type.trim();
      if (trimmedFund === '') {
        fundingUpdate = '';
      } else if (OPPORTUNITY_FUNDING_TYPES.includes(trimmedFund as (typeof OPPORTUNITY_FUNDING_TYPES)[number])) {
        fundingUpdate = trimmedFund;
      } else {
        return res.status(400).json({error: 'Unsupported funding type.'});
      }
    }

    const safeVer = ['Verified', 'Provisional', 'Unverified'].includes(b.verification_status)
      ? b.verification_status
      : null;
    const isFeaturedUpdate =
      typeof b.is_featured === 'boolean'
        ? b.is_featured
          ? 1
          : 0
        : typeof b.is_featured === 'number'
          ? b.is_featured
            ? 1
            : 0
          : null;
    const isArchivedUpdate =
      typeof b.is_archived === 'boolean'
        ? b.is_archived
          ? 1
          : 0
        : typeof b.is_archived === 'number'
          ? b.is_archived
            ? 1
            : 0
          : null;

    const info = db
      .prepare(
        `UPDATE opportunities SET
          title = COALESCE(?, title),
          opportunity_type = COALESCE(?, opportunity_type),
          scholarship_category = COALESCE(?, scholarship_category),
          funding_type = COALESCE(?, funding_type),
          provider = COALESCE(?, provider),
          education_level = COALESCE(?, education_level),
          location_scope = COALESCE(?, location_scope),
          country_region = COALESCE(?, country_region),
          subject_focus = COALESCE(?, subject_focus),
          description = COALESCE(?, description),
          benefits = COALESCE(?, benefits),
          eligibility = COALESCE(?, eligibility),
          requirements = COALESCE(?, requirements),
          opening_date = COALESCE(?, opening_date),
          deadline = COALESCE(?, deadline),
          deadline_note = COALESCE(?, deadline_note),
          application_instructions = COALESCE(?, application_instructions),
          official_link = COALESCE(?, official_link),
          supporting_document_url = COALESCE(?, supporting_document_url),
          supporting_document_name = COALESCE(?, supporting_document_name),
          contact_info = COALESCE(?, contact_info),
          source_of_info = COALESCE(?, source_of_info),
          verification_status = COALESCE(?, verification_status),
          is_published = COALESCE(?, is_published),
          is_featured = COALESCE(?, is_featured),
          is_archived = COALESCE(?, is_archived),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        typeof b.title === 'string' && b.title.trim() ? b.title.trim() : null,
        OPPORTUNITY_TYPES.includes(b.opportunity_type) ? b.opportunity_type : null,
        categoryUpdate,
        fundingUpdate,
        typeof b.provider === 'string' && b.provider.trim() ? b.provider.trim() : null,
        typeof b.education_level === 'string' && b.education_level.trim() ? b.education_level.trim() : null,
        typeof b.location_scope === 'string' && b.location_scope.trim() ? b.location_scope.trim() : null,
        typeof b.country_region === 'string' ? b.country_region.trim() : null,
        typeof b.subject_focus === 'string' && b.subject_focus.trim() ? b.subject_focus.trim() : null,
        typeof b.description === 'string' && b.description.trim() ? b.description.trim() : null,
        typeof b.benefits === 'string' ? b.benefits.trim() : null,
        typeof b.eligibility === 'string' ? b.eligibility.trim() : null,
        typeof b.requirements === 'string' ? b.requirements.trim() : null,
        openingDate,
        deadline,
        typeof b.deadline_note === 'string' ? b.deadline_note.trim() : null,
        typeof b.application_instructions === 'string' ? b.application_instructions.trim() : null,
        safeLinkUpdate,
        safeDocUpdate,
        typeof b.supporting_document_name === 'string' ? b.supporting_document_name.trim().slice(0, 140) : null,
        typeof b.contact_info === 'string' ? b.contact_info.trim().slice(0, 300) : null,
        typeof b.source_of_info === 'string' ? b.source_of_info.trim() : null,
        safeVer,
        typeof b.is_published === 'number' ? b.is_published : null,
        isFeaturedUpdate,
        isArchivedUpdate,
        id
      );
    if (info.changes === 0) return res.status(404).json({error: 'Opportunity not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_OPPORTUNITY',
      targetType: 'opportunity',
      targetId: id,
      details: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : `Updated opportunity #${id}`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  router.delete('/opportunities/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid opportunity ID.'});
    const info = db.prepare('DELETE FROM opportunities WHERE id = ?').run(id);
    if (info.changes === 0) return res.status(404).json({error: 'Opportunity not found.'});
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'DELETE_OPPORTUNITY',
      targetType: 'opportunity',
      targetId: id,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  // Mark an opportunity as expired (Closed) using yesterday's Africa/Accra date
  router.post('/opportunities/:id/mark-expired', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid opportunity ID.'});
    const existing = db.prepare('SELECT id, title, deadline_note FROM opportunities WHERE id = ?').get(id) as
      | {id: number; title: string; deadline_note: string}
      | undefined;
    if (!existing) return res.status(404).json({error: 'Opportunity not found.'});

    const todayAccra = getAccraNow().date;
    const yesterdayDate = new Date(new Date(`${todayAccra}T00:00:00Z`).getTime() - 86_400_000)
      .toISOString()
      .slice(0, 10);
    const customNote =
      typeof req.body?.deadline_note === 'string' && req.body.deadline_note.trim()
        ? req.body.deadline_note.trim()
        : existing.deadline_note || 'Closed / Expired by administrator';

    db.prepare(
      `UPDATE opportunities
       SET deadline = ?, deadline_note = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(yesterdayDate, customNote, id);
    checkpointDb(db);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'MARK_OPPORTUNITY_EXPIRED',
      targetType: 'opportunity',
      targetId: id,
      details: `${existing.title} -> Closed (${yesterdayDate})`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true, deadline: yesterdayDate, deadline_status: 'Closed', deadline_note: customNote});
  });

  // Bulk archive (hide from public active listings) all expired opportunities whose deadline has passed
  router.post('/opportunities/archive-expired', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const todayAccra = getAccraNow().date;
    const info = db
      .prepare(
        `UPDATE opportunities
         SET is_archived = 1, updated_at = datetime('now')
         WHERE is_archived = 0 AND deadline != '' AND deadline < ?`
      )
      .run(todayAccra);
    checkpointDb(db);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'ARCHIVE_EXPIRED_OPPORTUNITIES',
      targetType: 'opportunity',
      details: `Archived ${info.changes} expired opportunity record(s) before ${todayAccra}.`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true, archivedCount: info.changes});
  });

  // Verify official application URL safely (with strict SSRF IP/DNS protection)
  router.post('/opportunities/:id/verify-link', requireRole(...CATALOG_MANAGE_ROLES), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid opportunity ID.'});
    const opp = db
      .prepare('SELECT id, title, official_link, verification_status FROM opportunities WHERE id = ?')
      .get(id) as {id: number; title: string; official_link: string; verification_status: string} | undefined;
    if (!opp) return res.status(404).json({error: 'Opportunity not found.'});

    const targetInput =
      typeof req.body?.official_link === 'string' && req.body.official_link.trim()
        ? req.body.official_link.trim()
        : opp.official_link;
    if (!targetInput) {
      return res.status(400).json({error: 'No official application link is recorded for this opportunity.'});
    }

    let safeParsedUrl: URL;
    try {
      safeParsedUrl = await assertSafePublicHttpUrl(targetInput);
    } catch (err) {
      return res.status(400).json({error: err instanceof Error ? err.message : 'Unsafe or invalid official link.'});
    }

    let reachable = false;
    let statusCode = 0;
    let redirectLocation = '';
    let probeMessage = '';

    const probeUrl = async (method: 'HEAD' | 'GET') => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const resp = await fetch(safeParsedUrl.toString(), {
          method,
          redirect: 'manual',
          signal: controller.signal,
          headers: {'User-Agent': 'EduTrustGhanaLinkCheck/1.0'},
        });
        statusCode = resp.status;
        const rawLoc = resp.headers.get('location') || '';
        if (rawLoc) {
          redirectLocation = sanitizeExternalUrl(rawLoc, false, false) || '';
        }
        try {
          await resp.body?.cancel();
        } catch {
          // ignore body cancel
        }
        return resp.status;
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      const headStatus = await probeUrl('HEAD');
      if (headStatus === 405 || headStatus === 403 || headStatus === 501) {
        await probeUrl('GET');
      }
      reachable = statusCode >= 200 && statusCode < 400;
      probeMessage = reachable
        ? `Official link responded with HTTP ${statusCode}${redirectLocation ? ` (redirects to ${redirectLocation})` : ''}.`
        : `Official server returned HTTP ${statusCode}.`;
    } catch (err) {
      reachable = false;
      probeMessage =
        err instanceof Error && err.name === 'AbortError'
          ? 'Connection timed out after 5 seconds.'
          : 'Could not reach the official URL from the server.';
    }

    let nextVerificationStatus = opp.verification_status;
    if (reachable && req.body?.mark_verified !== false) {
      nextVerificationStatus = 'Verified';
      db.prepare("UPDATE opportunities SET verification_status = 'Verified', updated_at = datetime('now') WHERE id = ?").run(id);
      checkpointDb(db);
    }

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'VERIFY_OPPORTUNITY_LINK',
      targetType: 'opportunity',
      targetId: id,
      details: `${opp.title}: ${reachable ? 'Reachable' : 'Unreachable'} (HTTP ${statusCode || 0})`,
      ipAddress: req.ip || '',
    });

    res.json({
      ok: true,
      reachable,
      statusCode,
      redirectLocation,
      verification_status: nextVerificationStatus,
      message: probeMessage,
    });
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
          cb.guardian_name, cb.guardian_phone, cb.guardian_verified, cb.guardian_verification_method, cb.guardian_verified_at,
          cb.safeguarding_flag, cb.safeguarding_escalated_at,
          cb.contact_phone, cb.contact_email,
          cb.topic_summary, cb.status, cb.counsellor_response, cb.reschedule_reason, cb.created_at, cb.updated_at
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
        `SELECT id, booking_ref, counsellor_id, availability_id, appointment_date, appointment_time,
                mode, status, counsellor_response, is_minor, guardian_consent_given,
                guardian_verified, guardian_verified_by, guardian_verified_at,
                guardian_verification_method, guardian_verification_notes
         FROM counselling_bookings WHERE id = ?`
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
          counsellor_response: string;
          is_minor: number;
          guardian_consent_given: number;
          guardian_verified: number;
          guardian_verified_by: number | null;
          guardian_verified_at: string;
          guardian_verification_method: string;
          guardian_verification_notes: string;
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
        const prevGuardianVerified = Number(existing.guardian_verified || 0);
        const nextGuardianVerified =
          typeof b.guardian_verified === 'boolean' ? (b.guardian_verified ? 1 : 0) : prevGuardianVerified;
        const prevVerificationMethod = String(existing.guardian_verification_method || '');
        const suppliedMethod =
          typeof b.guardian_verification_method === 'string' ? b.guardian_verification_method.trim() : '';
        const nextVerificationMethod =
          nextGuardianVerified === 1
            ? suppliedMethod || (prevGuardianVerified === 1 ? prevVerificationMethod : '')
            : '';
        const nextVerificationNotes =
          nextGuardianVerified === 1
            ? typeof b.guardian_verification_notes === 'string'
              ? b.guardian_verification_notes.trim().slice(0, 500)
              : String(existing.guardian_verification_notes || '')
            : '';

        if (
          nextGuardianVerified === 1 &&
          (prevGuardianVerified === 0 || suppliedMethod !== '' || !nextVerificationMethod) &&
          !ALLOWED_GUARDIAN_METHODS.has(nextVerificationMethod) &&
          !(prevGuardianVerified === 1 && nextVerificationMethod === 'Legacy Verified Flag' && suppliedMethod === '')
        ) {
          throw new Error('GUARDIAN_METHOD_REQUIRED');
        }
        if (
          Number(existing.is_minor || 0) === 1 &&
          (effectiveStatus === 'Confirmed' || effectiveStatus === 'Completed') &&
          (Number(existing.guardian_consent_given || 0) !== 1 || nextGuardianVerified !== 1)
        ) {
          throw new Error('MINOR_GUARDIAN_UNVERIFIED');
        }
        const guardianVerifiedByVal =
          nextGuardianVerified === 1
            ? prevGuardianVerified === 1 && existing.guardian_verified_by
              ? existing.guardian_verified_by
              : (req.user?.id ?? null)
            : null;
        const guardianVerifiedAtVal =
          nextGuardianVerified === 1
            ? prevGuardianVerified === 1 && existing.guardian_verified_at
              ? existing.guardian_verified_at
              : new Date().toISOString()
            : '';

        const cleanResponse =
          typeof b.counsellor_response === 'string' ? b.counsellor_response.trim().slice(0, 1000) : null;
        const responseChanged =
          cleanResponse !== null && cleanResponse !== String(existing.counsellor_response || '');

        db.prepare(
          `UPDATE counselling_bookings SET
            counsellor_id = ?,
            availability_id = ?,
            appointment_date = ?,
            appointment_time = ?,
            mode = ?,
            status = ?,
            guardian_verified = ?,
            guardian_verified_by = ?,
            guardian_verified_at = ?,
            guardian_verification_method = ?,
            guardian_verification_notes = ?,
            counsellor_response = COALESCE(?, counsellor_response),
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
          nextGuardianVerified,
          guardianVerifiedByVal,
          guardianVerifiedAtVal,
          nextVerificationMethod,
          nextVerificationNotes,
          cleanResponse,
          typeof b.reschedule_reason === 'string' ? b.reschedule_reason.trim().slice(0, 300) : null,
          req.user?.id ?? null,
          id
        );

        if (scheduleChanged || effectiveStatus !== existing.status || nextMode !== existing.mode || responseChanged) {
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
                      : responseChanged && effectiveStatus === existing.status
                        ? 'COUNSELLOR_RESPONSE_SENT'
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
            reason:
              typeof b.reschedule_reason === 'string' && b.reschedule_reason.trim()
                ? b.reschedule_reason.trim().slice(0, 300)
                : responseChanged
                  ? 'Student-facing guidance update saved'
                  : '',
            actorType: 'admin',
            actorUserId: req.user?.id ?? null,
            actorLabel: req.user?.full_name || req.user?.email || 'Administrator',
          });
        }

        if (nextGuardianVerified !== prevGuardianVerified || nextVerificationMethod !== prevVerificationMethod) {
          recordBookingHistory(db, {
            bookingId: id,
            bookingRef: existing.booking_ref,
            action: nextGuardianVerified === 1 ? 'GUARDIAN_VERIFIED' : 'GUARDIAN_VERIFICATION_CLEARED',
            previousStatus: existing.status,
            newStatus: effectiveStatus,
            previousCounsellorId: existing.counsellor_id,
            newCounsellorId: nextCounsellorId,
            previousAvailabilityId: resolvedAvailabilityId,
            newAvailabilityId: resolvedAvailabilityId,
            previousDate: nextDate,
            previousTime: nextTime,
            newDate: nextDate,
            newTime: nextTime,
            mode: nextMode,
            reason:
              nextGuardianVerified === 1
                ? `Admin verified parent/guardian consent via ${nextVerificationMethod}${nextVerificationNotes ? ` — ${nextVerificationNotes}` : ''}`
                : 'Guardian consent verification cleared',
            actorType: 'admin',
            actorUserId: req.user?.id ?? null,
            actorLabel: req.user?.full_name || req.user?.email || 'Administrator',
          });
        }
      });
      tx();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'GUARDIAN_METHOD_REQUIRED') {
        return res.status(400).json({
          error: `Select a valid Parent/Guardian verification method (${GUARDIAN_VERIFICATION_METHODS.join(', ')}) before verifying guardian consent.`,
        });
      }
      if (msg === 'MINOR_GUARDIAN_UNVERIFIED') {
        return res.status(400).json({
          error:
            'Minor counselling sessions require Parent/Guardian consent verification before confirming or completing the appointment.',
        });
      }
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
      advertisement_placements: db.prepare('SELECT * FROM advertisement_placements').all(),
      ad_events: db.prepare('SELECT * FROM ad_events').all(),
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

  // --- EDUCATIONAL ANNOUNCEMENTS MANAGEMENT ---
  const ANNOUNCEMENT_CATEGORIES = ['Admissions', 'Scholarships', 'Examinations', 'Learning', 'General'] as const;

  router.get('/announcements', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const announcements = db
      .prepare(
        `SELECT id, title, category, summary, action_label, action_target, external_url, source_attribution, is_published, created_by, published_at, updated_at
         FROM platform_announcements
         ORDER BY published_at DESC, id DESC`
      )
      .all();
    res.json({announcements});
  });

  router.post('/announcements', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const b = req.body || {};
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    const summary = typeof b.summary === 'string' ? b.summary.trim() : '';
    if (!title || !summary) {
      return res.status(400).json({error: 'Announcement title and summary are required.'});
    }
    const category = ANNOUNCEMENT_CATEGORIES.includes(b.category) ? b.category : 'General';
    const externalUrl =
      typeof b.external_url === 'string' && b.external_url.trim()
        ? sanitizeExternalUrl(b.external_url.trim(), true, false)
        : '';
    if (typeof b.external_url === 'string' && b.external_url.trim() && !externalUrl) {
      return res.status(400).json({error: 'External link must be a valid https:// or http:// URL.'});
    }
    const isPublished = b.is_published === 0 || b.is_published === false ? 0 : 1;
    const publishedAtRaw = typeof b.published_at === 'string' ? b.published_at.trim() : '';
    if (publishedAtRaw && !/^\d{4}-\d{2}-\d{2}$/.test(publishedAtRaw)) {
      return res.status(400).json({error: 'Publication date must use YYYY-MM-DD format.'});
    }
    const publishedAt = publishedAtRaw || new Date().toISOString().slice(0, 10);
    const info = db
      .prepare(
        `INSERT INTO platform_announcements (
          title, category, summary, action_label, action_target, external_url, source_attribution, is_published, published_at, created_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        title,
        category,
        summary,
        typeof b.action_label === 'string' ? b.action_label.trim() : '',
        typeof b.action_target === 'string' ? b.action_target.trim() : '',
        externalUrl,
        typeof b.source_attribution === 'string' && b.source_attribution.trim()
          ? b.source_attribution.trim()
          : 'EduTrust Ghana Editorial Notice',
        isPublished,
        publishedAt,
        req.user?.id ?? null
      );
    checkpointDb(db);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'CREATE_ANNOUNCEMENT',
      targetType: 'announcement',
      targetId: Number(info.lastInsertRowid),
      details: `${title} (${category})`,
      ipAddress: req.ip || '',
    });
    res.status(201).json({id: Number(info.lastInsertRowid)});
  });

  router.put('/announcements/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid announcement ID.'});
    const existing = db.prepare('SELECT * FROM platform_announcements WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return res.status(404).json({error: 'Announcement not found.'});

    const b = req.body || {};
    let nextExternalUrl = String(existing.external_url || '');
    if (b.external_url !== undefined) {
      const trimmed = String(b.external_url || '').trim();
      if (!trimmed) {
        nextExternalUrl = '';
      } else {
        const sanitized = sanitizeExternalUrl(trimmed, true, false);
        if (!sanitized) {
          return res.status(400).json({error: 'External link must be a valid https:// or http:// URL.'});
        }
        nextExternalUrl = sanitized;
      }
    }

    const nextCategory =
      b.category !== undefined
        ? ANNOUNCEMENT_CATEGORIES.includes(b.category)
          ? b.category
          : String(existing.category)
        : String(existing.category);
    const nextPublished =
      b.is_published === undefined ? Number(existing.is_published) : b.is_published === 0 || b.is_published === false ? 0 : 1;
    const publishedAtRaw = typeof b.published_at === 'string' ? b.published_at.trim() : '';
    if (publishedAtRaw && !/^\d{4}-\d{2}-\d{2}$/.test(publishedAtRaw)) {
      return res.status(400).json({error: 'Publication date must use YYYY-MM-DD format.'});
    }
    const nextPublishedAt = publishedAtRaw || String(existing.published_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10);

    db.prepare(
      `UPDATE platform_announcements SET
        title = COALESCE(?, title),
        category = ?,
        summary = COALESCE(?, summary),
        action_label = COALESCE(?, action_label),
        action_target = COALESCE(?, action_target),
        external_url = ?,
        source_attribution = COALESCE(?, source_attribution),
        published_at = ?,
        is_published = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      typeof b.title === 'string' && b.title.trim() ? b.title.trim() : null,
      nextCategory,
      typeof b.summary === 'string' && b.summary.trim() ? b.summary.trim() : null,
      typeof b.action_label === 'string' ? b.action_label.trim() : null,
      typeof b.action_target === 'string' ? b.action_target.trim() : null,
      nextExternalUrl,
      typeof b.source_attribution === 'string' ? b.source_attribution.trim() : null,
      nextPublishedAt,
      nextPublished,
      id
    );
    checkpointDb(db);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_ANNOUNCEMENT',
      targetType: 'announcement',
      targetId: id,
      details: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : String(existing.title),
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  router.delete('/announcements/:id', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({error: 'Invalid announcement ID.'});
    const info = db.prepare('DELETE FROM platform_announcements WHERE id = ?').run(id);
    if (info.changes === 0) return res.status(404).json({error: 'Announcement not found.'});
    checkpointDb(db);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'DELETE_ANNOUNCEMENT',
      targetType: 'announcement',
      targetId: id,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  // --- EXAM GUIDANCE & OFFICIAL WAEC/CSSPS URLS ---
  const EXAM_SETTING_TEXT_KEYS = [
    'exam_guidance_notice',
    'bece_guidance_note',
    'wassce_guidance_note',
  ] as const;
  const EXAM_SETTING_URL_KEYS = [
    'waec_direct_url',
    'waec_eresults_url',
    'waec_portal_url',
    'cssps_portal_url',
  ] as const;

  router.get('/exam-settings', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const rows = db.prepare('SELECT key, value FROM app_settings').all() as {key: string; value: string}[];
    const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const full = buildSupportInfo(settings);
    res.json({
      examSettings: {
        exam_guidance_notice: full.exam_guidance_notice,
        bece_guidance_note: full.bece_guidance_note,
        wassce_guidance_note: full.wassce_guidance_note,
        waec_direct_url:
          sanitizeExternalUrl(full.waec_direct_url, false, false) || DEFAULT_SUPPORT_INFO.waec_direct_url,
        waec_eresults_url:
          sanitizeExternalUrl(full.waec_eresults_url, false, false) || DEFAULT_SUPPORT_INFO.waec_eresults_url,
        waec_portal_url:
          sanitizeExternalUrl(full.waec_portal_url, false, false) || DEFAULT_SUPPORT_INFO.waec_portal_url,
        cssps_portal_url:
          sanitizeExternalUrl(full.cssps_portal_url, false, false) || DEFAULT_SUPPORT_INFO.cssps_portal_url,
      },
    });
  });

  router.put('/exam-settings', requireRole(...CATALOG_MANAGE_ROLES), (req, res) => {
    const b = (req.body || {}) as Record<string, unknown>;
    const upsert = db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    );

    const validatedUrls: Record<string, string> = {};
    for (const urlKey of EXAM_SETTING_URL_KEYS) {
      if (b[urlKey] !== undefined) {
        const raw = typeof b[urlKey] === 'string' ? b[urlKey].trim() : '';
        if (!raw) {
          return res.status(400).json({error: `${urlKey} cannot be empty.`});
        }
        const safe = sanitizeExternalUrl(raw, false, false);
        if (!safe) {
          return res.status(400).json({error: `${urlKey} must be a valid https:// or http:// official URL.`});
        }
        validatedUrls[urlKey] = safe;
      }
    }

    const tx = db.transaction(() => {
      for (const key of EXAM_SETTING_TEXT_KEYS) {
        if (typeof b[key] === 'string' && b[key].trim()) {
          upsert.run(key, b[key].trim().slice(0, 1000));
        }
      }
      for (const [key, safeUrl] of Object.entries(validatedUrls)) {
        upsert.run(key, safeUrl);
      }
    });
    tx();
    checkpointDb(db);

    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_EXAM_GUIDANCE_SETTINGS',
      targetType: 'settings',
      details: 'Updated BECE/WASSCE guidance notes and official WAEC/CSSPS URLs.',
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  // --- WEBSITE POLICIES & OFFICIAL SUPPORT CONTACT MANAGEMENT ---
  router.get('/policies', requireRole(...STAFF_VIEW_ROLES), (_req, res) => {
    const rows = db.prepare('SELECT key, value FROM app_settings').all() as {key: string; value: string}[];
    const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const policies = parsePoliciesSetting(settings.public_policies_json);
    const supportInfo = buildSupportInfo(settings);
    res.json({policies, supportInfo});
  });

  router.put('/policies', requireRole(...ADMIN_ROLES), (req, res) => {
    const b = req.body || {};
    const upsert = db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    );

    const urlKeys = new Set<string>(EXAM_SETTING_URL_KEYS);
    let updatedPoliciesCount = 0;
    const tx = db.transaction(() => {
      if (Array.isArray(b.policies)) {
        const cleanedPolicies: PolicyItem[] = [];
        for (let idx = 0; idx < b.policies.length; idx++) {
          const raw = b.policies[idx];
          if (!raw || typeof raw.title !== 'string' || !raw.title.trim()) continue;
          const bodyList = Array.isArray(raw.body)
            ? raw.body.map((p: unknown) => String(p || '').trim()).filter(Boolean)
            : [];
          if (bodyList.length === 0) continue;
          cleanedPolicies.push({
            id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `policy-${idx + 1}`,
            title: raw.title.trim(),
            category:
              typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim().slice(0, 80) : 'Platform Policy',
            updated:
              typeof raw.updated === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.updated.trim())
                ? raw.updated.trim()
                : getAccraNow().date,
            status: raw.status === 'Draft' ? 'Draft' : 'Published',
            requires_legal_review: typeof raw.requires_legal_review === 'boolean' ? raw.requires_legal_review : true,
            review_note: typeof raw.review_note === 'string' ? raw.review_note.trim().slice(0, 500) : '',
            body: bodyList,
          });
        }
        if (cleanedPolicies.length === 0) {
          throw new Error('INVALID_POLICIES');
        }
        upsert.run('public_policies_json', JSON.stringify(cleanedPolicies));
        updatedPoliciesCount = cleanedPolicies.length;
      }

      if (b.supportInfo && typeof b.supportInfo === 'object') {
        const s = b.supportInfo as Record<string, unknown>;
        const allowedKeys = Object.keys(DEFAULT_SUPPORT_INFO) as Array<keyof typeof DEFAULT_SUPPORT_INFO>;
        for (const k of allowedKeys) {
          if (typeof s[k] === 'string' && s[k].trim()) {
            const rawVal = s[k].trim();
            if (urlKeys.has(k)) {
              const safeUrl = sanitizeExternalUrl(rawVal, false, false);
              if (!safeUrl) throw new Error(`INVALID_URL:${k}`);
              upsert.run(k, safeUrl);
            } else {
              upsert.run(k, rawVal.slice(0, 1200));
            }
          }
        }
      }
    });

    try {
      tx();
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_POLICIES') {
        return res.status(400).json({error: 'Policies list must contain at least one valid policy with paragraphs.'});
      }
      if (err instanceof Error && err.message.startsWith('INVALID_URL:')) {
        const keyName = err.message.slice('INVALID_URL:'.length);
        return res.status(400).json({error: `${keyName} must be a valid https:// or http:// official URL.`});
      }
      throw err;
    }

    checkpointDb(db);
    logActivity(db, {
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'UPDATE_POLICIES_AND_SUPPORT',
      targetType: 'settings',
      details: `Updated${updatedPoliciesCount ? ` ${updatedPoliciesCount} website policies` : ''}${b.supportInfo ? ' and official support contact settings' : ''}.`,
      ipAddress: req.ip || '',
    });
    res.json({ok: true});
  });

  // --- ACT 843 PRIVACY GOVERNANCE, CONSENT LEDGER & DATA RETENTION (ADMIN ONLY) ---
  router.get('/privacy', requireRole(...ADMIN_ROLES), (_req, res) => {
    const privacyRequests = db
      .prepare(
        `SELECT pr.*, u.full_name AS handled_by_name
         FROM privacy_requests pr
         LEFT JOIN users u ON u.id = pr.handled_by
         ORDER BY CASE WHEN pr.status IN ('Received', 'In Review') THEN 0 ELSE 1 END, pr.due_date ASC, pr.id DESC
         LIMIT 150`
      )
      .all();

    const privacyConsents = db
      .prepare(
        `SELECT id, user_id, subject_email, consent_type, policy_version, granted, is_minor,
                guardian_name, guardian_contact, context, created_at
         FROM privacy_consents
         ORDER BY id DESC
         LIMIT 120`
      )
      .all();

    const summary = db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM privacy_requests WHERE status IN ('Received', 'In Review')) AS openRequestsCount,
           (SELECT COUNT(*) FROM privacy_requests) AS totalRequestsCount,
           (SELECT COUNT(*) FROM privacy_consents WHERE granted = 1) AS grantedConsentsCount,
           (SELECT COUNT(*) FROM privacy_consents WHERE granted = 0) AS withdrawnConsentsCount,
           (SELECT COUNT(*) FROM student_profiles WHERE is_minor = 1) AS registeredMinorsCount,
           (SELECT COUNT(*) FROM counselling_bookings WHERE safeguarding_flag = 1) AS safeguardingFlaggedCount`
      )
      .get();

    const retentionPreview = runDataRetentionCleanup(db, {dryRun: true});

    res.json({
      privacyRequests,
      privacyConsents,
      summary,
      retentionPreview,
    });
  });

  router.patch('/privacy/requests/:id', requireRole(...ADMIN_ROLES), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({error: 'Invalid privacy request ID.'});
    }
    const existing = db
      .prepare(
        `SELECT id, request_code, user_id, requester_email, request_type, is_minor_subject,
                guardian_name, guardian_contact, status, identity_verified, verification_method, resolution_notes
         FROM privacy_requests WHERE id = ?`
      )
      .get(id) as
      | {
          id: number;
          request_code: string;
          user_id: number | null;
          requester_email: string;
          request_type: string;
          is_minor_subject: number;
          guardian_name: string;
          guardian_contact: string;
          status: string;
          identity_verified: number;
          verification_method: string;
          resolution_notes: string;
        }
      | undefined;
    if (!existing) {
      return res.status(404).json({error: 'Privacy request not found.'});
    }

    const ALLOWED_STATUSES = ['Received', 'In Review', 'Completed', 'Declined'];
    const nextStatus =
      typeof req.body?.status === 'string' && ALLOWED_STATUSES.includes(req.body.status)
        ? req.body.status
        : existing.status;
    const resolutionNotes =
      typeof req.body?.resolution_notes === 'string'
        ? req.body.resolution_notes.trim().slice(0, 1500)
        : null;
    const effectiveNotes = resolutionNotes ?? existing.resolution_notes;

    const prevVerified = Number(existing.identity_verified || 0);
    const nextIdentityVerified =
      typeof req.body?.identity_verified === 'boolean'
        ? req.body.identity_verified
          ? 1
          : 0
        : prevVerified;

    if (nextStatus === 'Completed' && nextIdentityVerified !== 1) {
      return res.status(400).json({
        error:
          'Unauthenticated privacy requests require explicit administrator identity verification (identity_verified: true) before marking Completed.',
      });
    }
    if (prevVerified === 0 && nextIdentityVerified === 1 && effectiveNotes.trim().length < 10) {
      return res.status(400).json({
        error:
          'Provide at least 10 characters in resolution_notes documenting how the data subject identity was verified out-of-band.',
      });
    }

    const nextVerificationMethod =
      nextIdentityVerified === 1
        ? prevVerified === 1
          ? existing.verification_method || 'Authenticated Session'
          : 'Admin Out-of-Band Verification'
        : 'Pending Out-of-Band Verification';

    const isTerminal = nextStatus === 'Completed' || nextStatus === 'Declined';

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE privacy_requests
         SET status = ?,
             identity_verified = ?,
             verification_method = ?,
             resolution_notes = COALESCE(?, resolution_notes),
             handled_by = ?,
             completed_at = CASE WHEN ? THEN CASE WHEN completed_at = '' THEN datetime('now') ELSE completed_at END ELSE '' END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        nextStatus,
        nextIdentityVerified,
        nextVerificationMethod,
        resolutionNotes,
        req.user?.id ?? null,
        isTerminal ? 1 : 0,
        id
      );

      if (prevVerified === 0 && nextIdentityVerified === 1) {
        logActivity(db, {
          actorUserId: req.user?.id,
          actorEmail: req.user?.email,
          actorRole: req.user?.role,
          action: 'PRIVACY_REQUEST_IDENTITY_VERIFIED',
          targetType: 'privacy_request',
          targetId: existing.request_code,
          details: `Verified via ${nextVerificationMethod}: ${effectiveNotes.slice(0, 180)}`,
          ipAddress: req.ip || '',
        });

        if (existing.request_type === 'Consent Withdrawal') {
          db.prepare(
            `INSERT INTO privacy_consents (
               user_id, subject_email, consent_type, policy_version, granted,
               is_minor, guardian_name, guardian_contact, context, ip_address
             ) VALUES (?, ?, 'formal_consent_withdrawal_request', ?, 0, ?, ?, ?, ?, ?)`
          ).run(
            existing.user_id,
            existing.requester_email,
            CURRENT_POLICY_VERSION,
            existing.is_minor_subject,
            existing.guardian_name,
            existing.guardian_contact,
            `Verified privacy request ${existing.request_code}: ${effectiveNotes.slice(0, 160)}`,
            req.ip || ''
          );
        }
      }

      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'UPDATE_PRIVACY_REQUEST',
        targetType: 'privacy_request',
        targetId: existing.request_code,
        details: `${existing.status} -> ${nextStatus} (verified=${nextIdentityVerified})`,
        ipAddress: req.ip || '',
      });
    });
    tx();

    return res.json({
      ok: true,
      status: nextStatus,
      identity_verified: Boolean(nextIdentityVerified),
      verification_method: nextVerificationMethod,
    });
  });

  router.post('/privacy/retention/run', requireRole(...ADMIN_ROLES), (req, res) => {
    const dryRun = Boolean(req.body?.dryRun);
    const report = runDataRetentionCleanup(db, {dryRun});
    if (!dryRun) {
      checkpointDb(db);
      logActivity(db, {
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        actorRole: req.user?.role,
        action: 'RUN_DATA_RETENTION_CLEANUP',
        targetType: 'retention_policy',
        details: JSON.stringify(report.counts),
        ipAddress: req.ip || '',
      });
    }
    return res.json(report);
  });

  return router;
}
