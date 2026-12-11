import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {Router, type NextFunction, type Request, type Response} from 'express';
import multer from 'multer';
import type Database from 'better-sqlite3';
import {
  createRateLimiter,
  getAccraNow,
  getSessionSecret,
  isAccraDateTimeInPast,
  logActivity,
  parseJsonSafe,
  requireAuth,
  sanitizeExternalUrl,
  validateUploadedFileMagicBytes,
} from '../security.ts';
import {getSupportAttachmentsDir, getUploadsDir, recordBookingHistory} from '../db.ts';
import {buildLearningResourcePdfBuffer, getLearningMaterialsDir} from '../learningPdfs.ts';
import {
  buildSupportInfo,
  CURRENT_POLICY_VERSION,
  DEFAULT_SUPPORT_INFO,
  parsePoliciesSetting,
} from '../policiesDefaults.ts';
import {
  ADMISSION_EDUCATION_LEVELS,
  CAREER_CATEGORIES,
  SCHOLARSHIP_CATEGORIES,
  SUPPORT_TICKET_CATEGORIES,
} from '../../types.ts';

const getSafeSupportAttachDir = (): string => {
  const dir = getSupportAttachmentsDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, {recursive: true});
  }
  return dir;
};
const SUPPORT_ALLOWED_MIME = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
const SUPPORT_ALLOWED_EXT = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp']);

const supportUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, getSafeSupportAttachDir()),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `sup-${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
    },
  }),
  limits: {fileSize: 5 * 1024 * 1024, files: 1},
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!SUPPORT_ALLOWED_EXT.has(ext) || !SUPPORT_ALLOWED_MIME.has(file.mimetype)) {
      return cb(new Error('Unsupported attachment type. Allowed: PDF, PNG, JPG, WEBP (max 5 MB).'));
    }
    return cb(null, true);
  },
});

function optionalSupportAttachment(req: Request, res: Response, next: NextFunction) {
  if (!req.is('multipart/form-data')) {
    return next();
  }
  return supportUpload.single('attachment')(req, res, (err: unknown) => {
    if (err) {
      const msg = err instanceof Error ? err.message : 'Invalid file attachment.';
      return res.status(400).json({error: msg});
    }
    return next();
  });
}

export function createPublicRouter(db: Database.Database): Router {
  const router = Router();
  const formLimiter = createRateLimiter(15, 15 * 60 * 1000);
  const privacyLimiter = createRateLimiter(10, 15 * 60 * 1000);
  const adEventLimiter = createRateLimiter(300, 15 * 60 * 1000);
  const adImpressionLimiter = createRateLimiter(60, 15 * 60 * 1000);
  const adClickLimiter = createRateLimiter(20, 15 * 60 * 1000);

  router.get('/overview', (_req, res) => {
    const activeFilter = "is_archived = 0 AND verification_status IN ('Verified', 'Provisional', 'Unverified')";
    const schools = (db.prepare(`SELECT COUNT(*) AS cnt FROM schools WHERE ${activeFilter}`).get() as {cnt: number}).cnt;
    const shs = (
      db.prepare(`SELECT COUNT(*) AS cnt FROM schools WHERE ${activeFilter} AND directory_section = 'SHS'`).get() as {
        cnt: number;
      }
    ).cnt;
    const tvetSchools = (
      db.prepare(`SELECT COUNT(*) AS cnt FROM schools WHERE ${activeFilter} AND directory_section = 'TVET'`).get() as {
        cnt: number;
      }
    ).cnt;
    const technicalUniversities = (
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM schools WHERE ${activeFilter} AND directory_section = 'Technical University'`
        )
        .get() as {cnt: number}
    ).cnt;
    const otherInstitutions = (
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM schools WHERE ${activeFilter} AND directory_section = 'Other Institutions'`
        )
        .get() as {cnt: number}
    ).cnt;
    const verifiedCount = (
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0 AND verification_status = 'Verified'`)
        .get() as {cnt: number}
    ).cnt;
    const provisionalCount = (
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0 AND verification_status = 'Provisional'`)
        .get() as {cnt: number}
    ).cnt;
    const unverifiedCount = (
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM schools WHERE is_archived = 0 AND verification_status = 'Unverified'`)
        .get() as {cnt: number}
    ).cnt;
    const dedicatedStem = (
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM schools WHERE ${activeFilter} AND (directory_section = 'STEM' OR stem_classification = 'Dedicated STEM School')`
        )
        .get() as {cnt: number}
    ).cnt;
    const stemSchools = (
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM schools WHERE ${activeFilter} AND (directory_section = 'STEM' OR stem_classification != '')`
        )
        .get() as {cnt: number}
    ).cnt;

    const programmes = (
      db.prepare('SELECT COUNT(*) AS cnt FROM programmes WHERE is_archived = 0 AND is_published = 1').get() as {
        cnt: number;
      }
    ).cnt;
    const stem = (db.prepare('SELECT COUNT(*) AS cnt FROM stem_topics WHERE is_published = 1').get() as {cnt: number}).cnt;
    const tvet = (db.prepare('SELECT COUNT(*) AS cnt FROM tvet_fields WHERE is_published = 1').get() as {cnt: number}).cnt;
    const careers = (
      db.prepare('SELECT COUNT(*) AS cnt FROM career_pathways WHERE is_published = 1').get() as {cnt: number}
    ).cnt;
    const learningResources = (
      db.prepare('SELECT COUNT(*) AS cnt FROM learning_resources WHERE is_published = 1').get() as {cnt: number}
    ).cnt;
    const today = getAccraNow().date;
    const opportunitiesActive = (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM opportunities WHERE is_published = 1 AND is_archived = 0 AND (deadline = '' OR deadline >= ?)")
        .get(today) as {cnt: number}
    ).cnt;
    const approvedCounsellors = (
      db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM counsellors c JOIN users u ON u.id = c.user_id WHERE c.status = 'Approved' AND u.is_active = 1"
        )
        .get() as {cnt: number}
    ).cnt;

    const regions = db
      .prepare(`SELECT DISTINCT region FROM schools WHERE ${activeFilter} ORDER BY region ASC`)
      .all() as {region: string}[];
    const regionStats = db
      .prepare(
        `SELECT region,
          SUM(CASE WHEN directory_section = 'SHS' THEN 1 ELSE 0 END) AS shs,
          SUM(CASE WHEN directory_section = 'TVET' THEN 1 ELSE 0 END) AS tvet,
          SUM(CASE WHEN directory_section = 'Technical University' THEN 1 ELSE 0 END) AS technical_university,
          SUM(CASE WHEN directory_section = 'Other Institutions' THEN 1 ELSE 0 END) AS other_institutions,
          SUM(CASE WHEN directory_section = 'STEM' OR stem_classification = 'Dedicated STEM School' THEN 1 ELSE 0 END) AS stem_dedicated,
          SUM(CASE WHEN verification_status = 'Verified' THEN 1 ELSE 0 END) AS verified,
          SUM(CASE WHEN verification_status = 'Provisional' THEN 1 ELSE 0 END) AS provisional,
          SUM(CASE WHEN verification_status = 'Unverified' THEN 1 ELSE 0 END) AS unverified,
          COUNT(*) AS total
         FROM schools
         WHERE ${activeFilter}
         GROUP BY region
         ORDER BY region ASC`
      )
      .all();

    const institutionCategoryStats = db
      .prepare(
        `SELECT ic.id, ic.slug, ic.name AS institution_category, ic.description, ic.regulator, ic.default_section, ic.display_order,
           COUNT(s.id) AS count,
           SUM(CASE WHEN s.verification_status = 'Verified' THEN 1 ELSE 0 END) AS verified,
           SUM(CASE WHEN s.verification_status = 'Provisional' THEN 1 ELSE 0 END) AS provisional,
           SUM(CASE WHEN s.verification_status = 'Unverified' THEN 1 ELSE 0 END) AS unverified
         FROM institution_categories ic
         LEFT JOIN schools s
           ON s.institution_category = ic.name
          AND s.is_archived = 0
          AND s.verification_status IN ('Verified', 'Provisional', 'Unverified')
         WHERE ic.is_active = 1
         GROUP BY ic.id
         ORDER BY ic.display_order ASC, ic.name ASC`
      )
      .all();

    const featuredSchools = db
      .prepare(
        `SELECT id, code, name, region, district, town, directory_section, institution_category, institution_type,
           category, boarding_status, logo_url, verification_status, verified_at, is_featured
         FROM schools
         WHERE ${activeFilter} AND is_featured = 1
         ORDER BY name ASC
         LIMIT 8`
      )
      .all();

    const settingsRows = db.prepare('SELECT key, value FROM app_settings').all() as {key: string; value: string}[];
    const settings = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));

    res.json({
      counts: {
        schools,
        shs,
        tvetSchools,
        technicalUniversities,
        otherInstitutions,
        dedicatedStem,
        stemSchools,
        verifiedCount,
        provisionalCount,
        unverifiedCount,
        programmes,
        stem,
        tvet,
        careers,
        learningResources,
        opportunitiesActive,
        approvedCounsellors,
        regions: regions.length,
      },
      regions: regions.map((r) => r.region),
      regionStats,
      institutionCategoryStats,
      featuredSchools,
      settings,
    });
  });

  router.get('/institution-categories', (_req, res) => {
    const categories = db
      .prepare(
        `SELECT ic.id, ic.slug, ic.name, ic.description, ic.regulator, ic.default_section, ic.display_order, ic.is_active,
           COUNT(s.id) AS institution_count,
           SUM(CASE WHEN s.verification_status = 'Verified' THEN 1 ELSE 0 END) AS verified_count,
           SUM(CASE WHEN s.verification_status = 'Provisional' THEN 1 ELSE 0 END) AS provisional_count,
           SUM(CASE WHEN s.verification_status = 'Unverified' THEN 1 ELSE 0 END) AS unverified_count
         FROM institution_categories ic
         LEFT JOIN schools s
           ON s.institution_category = ic.name
          AND s.is_archived = 0
          AND s.verification_status IN ('Verified', 'Provisional', 'Unverified')
         WHERE ic.is_active = 1
         GROUP BY ic.id
         ORDER BY ic.display_order ASC, ic.name ASC`
      )
      .all();
    res.json({categories});
  });

  router.get('/directory-coverage', (_req, res) => {
    const GHANA_16 = [
      'Ahafo', 'Ashanti', 'Bono', 'Bono East', 'Central', 'Eastern',
      'Greater Accra', 'North East', 'Northern', 'Oti', 'Savannah',
      'Upper East', 'Upper West', 'Volta', 'Western', 'Western North',
    ];
    const byCategory = db
      .prepare(
        `SELECT ic.name, ic.slug, ic.regulator, ic.default_section, ic.display_order,
           COUNT(s.id) AS total,
           SUM(CASE WHEN s.verification_status = 'Verified' THEN 1 ELSE 0 END) AS verified,
           SUM(CASE WHEN s.verification_status = 'Provisional' THEN 1 ELSE 0 END) AS provisional,
           SUM(CASE WHEN s.verification_status = 'Unverified' THEN 1 ELSE 0 END) AS unverified,
           SUM(CASE WHEN s.id IS NOT NULL AND TRIM(s.website) = '' THEN 1 ELSE 0 END) AS missing_website,
           SUM(CASE WHEN s.id IS NOT NULL AND TRIM(s.phone) = '' THEN 1 ELSE 0 END) AS missing_phone,
           SUM(CASE WHEN s.id IS NOT NULL AND TRIM(s.email) = '' THEN 1 ELSE 0 END) AS missing_email
         FROM institution_categories ic
         LEFT JOIN schools s
           ON s.institution_category = ic.name
          AND s.is_archived = 0
          AND s.verification_status IN ('Verified', 'Provisional', 'Unverified')
         WHERE ic.is_active = 1
         GROUP BY ic.id
         ORDER BY ic.display_order ASC, ic.name ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const rawRegionRows = db
      .prepare(
        `SELECT region,
           COUNT(*) AS total,
           SUM(CASE WHEN verification_status = 'Verified' THEN 1 ELSE 0 END) AS verified,
           SUM(CASE WHEN verification_status = 'Provisional' THEN 1 ELSE 0 END) AS provisional,
           SUM(CASE WHEN verification_status = 'Unverified' THEN 1 ELSE 0 END) AS unverified
         FROM schools
         WHERE is_archived = 0 AND verification_status IN ('Verified', 'Provisional', 'Unverified')
         GROUP BY region`
      )
      .all() as Array<{region: string; total: number; verified: number; provisional: number; unverified: number}>;
    const regionMap = new Map(rawRegionRows.map((r) => [r.region, r]));
    const byRegion = GHANA_16.map((r) => ({
      region: r,
      total: regionMap.get(r)?.total || 0,
      verified: regionMap.get(r)?.verified || 0,
      provisional: regionMap.get(r)?.provisional || 0,
      unverified: regionMap.get(r)?.unverified || 0,
    }));

    const statusCounts = db
      .prepare(
        `SELECT
           COUNT(*) AS active_total,
           SUM(CASE WHEN verification_status = 'Verified' THEN 1 ELSE 0 END) AS verified,
           SUM(CASE WHEN verification_status = 'Provisional' THEN 1 ELSE 0 END) AS provisional,
           SUM(CASE WHEN verification_status = 'Unverified' THEN 1 ELSE 0 END) AS unverified,
           SUM(CASE WHEN TRIM(website) = '' THEN 1 ELSE 0 END) AS missing_website,
           SUM(CASE WHEN TRIM(phone) = '' THEN 1 ELSE 0 END) AS missing_phone,
           SUM(CASE WHEN TRIM(email) = '' THEN 1 ELSE 0 END) AS missing_email,
           SUM(CASE WHEN TRIM(physical_address) = '' THEN 1 ELSE 0 END) AS missing_address
         FROM schools
         WHERE is_archived = 0 AND verification_status IN ('Verified', 'Provisional', 'Unverified')`
      )
      .get();

    res.json({
      summary: statusCounts,
      byCategory,
      byRegion,
      missingCategories: byCategory.filter((c) => Number(c.total) === 0).map((c) => c.name),
      missingRegions: byRegion.filter((r) => r.total === 0).map((r) => r.region),
    });
  });

  router.get('/schools', (req, res) => {
    const {
      q,
      ids,
      directory_section,
      institution_category,
      region,
      district,
      category,
      school_type,
      institution_type,
      boarding_status,
      programme_id,
      programme_query,
      stem_classification,
      tvet_filter,
      verification_status,
      featured,
      sort,
      page,
      limit,
    } = req.query;

    const conditions: string[] = ["s.is_archived = 0 AND s.verification_status IN ('Verified', 'Provisional', 'Unverified')"];
    const params: unknown[] = [];
    let needsProgrammeJoin = false;

    if (typeof ids === 'string' && ids.trim()) {
      const parsedIds = Array.from(
        new Set(
          ids
            .split(',')
            .map((x) => Number(x.trim()))
            .filter((n) => Number.isInteger(n) && n > 0)
        )
      ).slice(0, 100);
      if (parsedIds.length === 0) {
        conditions.push('1 = 0');
      } else {
        conditions.push(`s.id IN (${parsedIds.map(() => '?').join(',')})`);
        params.push(...parsedIds);
      }
    }

    if (featured === '1' || featured === 'true') {
      conditions.push('s.is_featured = 1');
    }

    if (typeof directory_section === 'string' && directory_section.trim() && directory_section !== 'All') {
      const secRaw = directory_section.trim();
      const sec = secRaw.toUpperCase();
      if (sec === 'STEM') {
        conditions.push("(s.directory_section = 'STEM' OR s.stem_classification != '')");
      } else if (sec === 'TECHNICAL UNIVERSITY') {
        conditions.push("s.directory_section = 'Technical University'");
      } else if (sec === 'OTHER INSTITUTIONS') {
        conditions.push("s.directory_section = 'Other Institutions'");
      } else if (sec === 'SHS' || sec === 'TVET') {
        conditions.push('s.directory_section = ?');
        params.push(sec);
      }
    }

    if (typeof institution_category === 'string' && institution_category.trim() && institution_category !== 'All') {
      conditions.push('s.institution_category = ?');
      params.push(institution_category.trim());
    }

    if (typeof stem_classification === 'string' && stem_classification.trim() && stem_classification !== 'All') {
      if (stem_classification.trim() === 'ANY_STEM') {
        conditions.push("(s.directory_section = 'STEM' OR s.stem_classification != '')");
      } else {
        conditions.push('s.stem_classification = ?');
        params.push(stem_classification.trim());
      }
    }

    if (typeof tvet_filter === 'string' && tvet_filter.trim() && tvet_filter !== 'All') {
      const tv = tvet_filter.trim();
      if (tv === 'any_tvet') {
        conditions.push(
          "(s.directory_section IN ('TVET', 'Technical University') OR s.school_type = 'Technical / Vocational' OR (s.training_programmes_json IS NOT NULL AND s.training_programmes_json != '' AND s.training_programmes_json != '[]'))"
        );
      } else if (tv === 'tvet_only') {
        conditions.push("s.directory_section = 'TVET'");
      } else if (tv === 'tu_only') {
        conditions.push("s.directory_section = 'Technical University'");
      }
    }

    if (typeof institution_type === 'string' && institution_type.trim() && institution_type !== 'All') {
      conditions.push('s.institution_type = ?');
      params.push(institution_type.trim());
    }

    if (typeof school_type === 'string' && school_type.trim() && school_type !== 'All') {
      conditions.push('s.school_type = ?');
      params.push(school_type.trim());
    }

    if (
      typeof verification_status === 'string' &&
      (verification_status === 'Verified' ||
        verification_status === 'Provisional' ||
        verification_status === 'Unverified')
    ) {
      conditions.push('s.verification_status = ?');
      params.push(verification_status);
    }

    if (typeof q === 'string' && q.trim()) {
      conditions.push(
        `(s.name LIKE ? OR s.code LIKE ? OR s.town LIKE ? OR s.district LIKE ? OR s.region LIKE ? OR s.physical_address LIKE ? OR s.institution_category LIKE ? OR s.institution_type LIKE ? OR s.qualification_offered LIKE ? OR s.training_programmes_json LIKE ? OR EXISTS (SELECT 1 FROM school_programmes spq JOIN programmes pq ON pq.id = spq.programme_id WHERE spq.school_id = s.id AND pq.name LIKE ?))`
      );
      const like = `%${q.trim()}%`;
      params.push(like, like, like, like, like, like, like, like, like, like, like);
    }

    if (typeof region === 'string' && region.trim() && region !== 'All') {
      conditions.push('s.region = ?');
      params.push(region.trim());
    }

    if (typeof district === 'string' && district.trim() && district !== 'All') {
      conditions.push('s.district = ?');
      params.push(district.trim());
    }

    if (typeof category === 'string' && category.trim() && category !== 'All') {
      conditions.push('s.category = ?');
      params.push(category.trim());
    }

    if (typeof boarding_status === 'string' && boarding_status.trim() && boarding_status !== 'All') {
      conditions.push('s.boarding_status = ?');
      params.push(boarding_status.trim());
    }

    if (typeof programme_id === 'string' && programme_id.trim() && programme_id !== 'All') {
      const parsedProgId = Number(programme_id);
      if (Number.isInteger(parsedProgId) && parsedProgId > 0) {
        needsProgrammeJoin = true;
        conditions.push('sp.programme_id = ?');
        params.push(parsedProgId);
      }
    }

    if (typeof programme_query === 'string' && programme_query.trim() && programme_query !== 'All') {
      const pqLike = `%${programme_query.trim()}%`;
      conditions.push(
        `(s.training_programmes_json LIKE ? OR s.qualification_offered LIKE ? OR s.stem_focus LIKE ? OR EXISTS (SELECT 1 FROM school_programmes sp2 JOIN programmes p2 ON p2.id = sp2.programme_id WHERE sp2.school_id = s.id AND p2.name LIKE ?))`
      );
      params.push(pqLike, pqLike, pqLike, pqLike);
    }

    const fromClause = needsProgrammeJoin
      ? 'FROM schools s LEFT JOIN school_programmes sp ON sp.school_id = s.id'
      : 'FROM schools s';
    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const totalRow = db
      .prepare(`SELECT COUNT(DISTINCT s.id) AS cnt ${fromClause} ${whereClause}`)
      .get(...params) as {cnt: number};
    const total = totalRow.cnt;

    const defaultOrderBy =
      typeof directory_section === 'string' && directory_section.toUpperCase() === 'STEM'
        ? `ORDER BY
            CASE
              WHEN s.stem_classification = 'Dedicated STEM School' THEN 0
              WHEN s.stem_classification = 'Institution with Specialised STEM Facilities / Initiative' THEN 1
              ELSE 2
            END ASC,
            s.region ASC,
            s.name ASC`
        : 'ORDER BY s.region ASC, s.category ASC, s.name ASC';

    let orderBy = defaultOrderBy;
    switch (typeof sort === 'string' ? sort : 'default') {
      case 'name_asc':
        orderBy = 'ORDER BY s.name ASC';
        break;
      case 'name_desc':
        orderBy = 'ORDER BY s.name DESC';
        break;
      case 'region_asc':
        orderBy = 'ORDER BY s.region ASC, s.name ASC';
        break;
      case 'category_asc':
        orderBy = 'ORDER BY s.category ASC, s.name ASC';
        break;
      case 'verified_first':
        orderBy =
          "ORDER BY CASE WHEN s.verification_status = 'Verified' THEN 0 WHEN s.verification_status = 'Provisional' THEN 1 ELSE 2 END ASC, s.name ASC";
        break;
      default:
        orderBy = defaultOrderBy;
        break;
    }

    let sql = `
      SELECT DISTINCT s.id, s.code, s.name, s.region, s.district, s.town, s.category, s.school_type,
        s.boarding_status, s.gender_policy, s.directory_section, s.institution_category, s.institution_type,
        s.stem_classification, s.stem_focus, s.training_programmes_json, s.qualification_offered,
        s.accreditation_status, s.source_of_info, s.description,
        s.facilities, s.admission_requirements, s.published_fees, s.application_info, s.gallery_images_json,
        s.physical_address, s.postal_address, s.gps_location, s.phone, s.alt_phone, s.whatsapp, s.email, s.website,
        s.facebook_url, s.instagram_url, s.youtube_url, s.other_url, s.logo_url,
        s.is_featured, s.verification_status, s.verified_at, s.updated_at
      ${fromClause}
      ${whereClause}
      ${orderBy}
    `;

    const queryParams = [...params];
    const parsedLimit = typeof limit === 'string' ? Number(limit) : 0;
    const parsedPage = typeof page === 'string' ? Math.max(1, Number(page) || 1) : 1;
    let effectiveLimit = 0;
    if (Number.isInteger(parsedLimit) && parsedLimit > 0) {
      effectiveLimit = Math.min(100, parsedLimit);
      const offset = (parsedPage - 1) * effectiveLimit;
      sql += ' LIMIT ? OFFSET ?';
      queryParams.push(effectiveLimit, offset);
    }

    const schools = db.prepare(sql).all(...queryParams) as Array<Record<string, unknown>>;

    const schoolIds = schools.map((s) => Number(s.id));
    const bySchool = new Map<number, Array<{id: number; name: string; slug: string}>>();
    const sponsoredSchoolIds = new Set<number>();
    if (schoolIds.length > 0) {
      const placeholders = schoolIds.map(() => '?').join(',');
      const progLinks = db
        .prepare(
          `SELECT sp.school_id, p.id AS programme_id, p.name AS programme_name, p.slug
           FROM school_programmes sp
           JOIN programmes p ON p.id = sp.programme_id
           WHERE sp.school_id IN (${placeholders}) AND p.is_archived = 0 AND p.is_published = 1`
        )
        .all(...schoolIds) as Array<{school_id: number; programme_id: number; programme_name: string; slug: string}>;

      for (const link of progLinks) {
        const list = bySchool.get(link.school_id) || [];
        list.push({id: link.programme_id, name: link.programme_name, slug: link.slug});
        bySchool.set(link.school_id, list);
      }

      const todayAccra = getAccraNow().date;
      const sponsoredRows = db
        .prepare(
          `SELECT DISTINCT school_id
           FROM advertisements
           WHERE school_id IN (${placeholders})
             AND is_archived = 0
             AND approval_status = 'Approved'
             AND (start_date = '' OR start_date <= ?)
             AND (end_date = '' OR end_date >= ?)`
        )
        .all(...schoolIds, todayAccra, todayAccra) as Array<{school_id: number}>;
      for (const sr of sponsoredRows) {
        sponsoredSchoolIds.add(Number(sr.school_id));
      }
    }

    const facetCond = ["is_archived = 0 AND verification_status IN ('Verified', 'Provisional', 'Unverified')"];
    const facetParams: unknown[] = [];
    if (typeof directory_section === 'string' && directory_section.trim() && directory_section !== 'All') {
      const sec = directory_section.trim().toUpperCase();
      if (sec === 'STEM') {
        facetCond.push("(directory_section = 'STEM' OR stem_classification != '')");
      } else if (sec === 'TECHNICAL UNIVERSITY') {
        facetCond.push("directory_section = 'Technical University'");
      } else if (sec === 'OTHER INSTITUTIONS') {
        facetCond.push("directory_section = 'Other Institutions'");
      } else if (sec === 'SHS' || sec === 'TVET') {
        facetCond.push('directory_section = ?');
        facetParams.push(sec);
      }
    }
    const facetRows = db
      .prepare(
        `SELECT DISTINCT region, district, institution_type, institution_category, category FROM schools WHERE ${facetCond.join(' AND ')} ORDER BY region ASC, district ASC`
      )
      .all(...facetParams) as Array<{
      region: string;
      district: string;
      institution_type: string;
      institution_category: string;
      category: string;
    }>;

    const regionSet = new Set<string>();
    const districtsByRegion: Record<string, Set<string>> = {};
    const instTypeSet = new Set<string>();
    const instCatSet = new Set<string>();
    const catSet = new Set<string>();
    for (const r of facetRows) {
      if (r.region) {
        regionSet.add(r.region);
        if (!districtsByRegion[r.region]) districtsByRegion[r.region] = new Set();
        if (r.district) districtsByRegion[r.region].add(r.district);
      }
      if (r.institution_type) instTypeSet.add(r.institution_type);
      if (r.institution_category) instCatSet.add(r.institution_category);
      if (r.category) catSet.add(r.category);
    }

    res.json({
      schools: schools.map((s) => ({
        ...s,
        is_sponsored: sponsoredSchoolIds.has(Number(s.id)) ? 1 : 0,
        training_programmes: parseJsonSafe<string[]>(s.training_programmes_json as string, []),
        gallery_images: parseJsonSafe<string[]>(s.gallery_images_json as string, []),
        programmes: bySchool.get(Number(s.id)) || [],
      })),
      total,
      page: parsedPage,
      limit: effectiveLimit || total,
      totalPages: effectiveLimit > 0 ? Math.max(1, Math.ceil(total / effectiveLimit)) : 1,
      facets: {
        regions: Array.from(regionSet).sort(),
        districtsByRegion: Object.fromEntries(
          Object.entries(districtsByRegion).map(([k, set]) => [k, Array.from(set).sort()])
        ),
        institutionTypes: Array.from(instTypeSet).sort(),
        institutionCategories: Array.from(instCatSet).sort(),
        categories: Array.from(catSet).sort(),
      },
    });
  });

  // Side-by-side comparison payload for up to 4 institutions
  router.get('/schools/compare', (req, res) => {
    const rawIds = Array.from(
      new Set(
        String(req.query.ids || '')
          .split(',')
          .map((x) => Number(x.trim()))
          .filter((n) => Number.isInteger(n) && n > 0)
      )
    ).slice(0, 4);
    if (rawIds.length === 0) {
      return res.json({institutions: []});
    }
    const placeholders = rawIds.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT id, code, name, region, district, town, category, school_type, boarding_status,
          gender_policy, directory_section, institution_category, institution_type,
          stem_classification, stem_focus, training_programmes_json, qualification_offered,
          accreditation_status, source_of_info, description,
          facilities, admission_requirements, published_fees, application_info, gallery_images_json,
          physical_address, postal_address, gps_location,
          phone, alt_phone, whatsapp, email, website,
          facebook_url, instagram_url, youtube_url, other_url,
          logo_url, is_featured, verification_status, verified_at, updated_at
         FROM schools WHERE id IN (${placeholders}) AND is_archived = 0 AND verification_status IN ('Verified', 'Provisional', 'Unverified')`
      )
      .all(...rawIds) as Array<Record<string, unknown>>;

    const byId = new Map<number, Record<string, unknown>>();
    for (const s of rows) {
      const id = Number(s.id);
      const programmes = db
        .prepare(
          `SELECT p.id, p.name, p.slug, p.classification, sp.entry_requirements, sp.cut_off_note
           FROM school_programmes sp
           JOIN programmes p ON p.id = sp.programme_id
           WHERE sp.school_id = ? AND p.is_archived = 0 AND p.is_published = 1`
        )
        .all(id);
      const prospectusesRows = db
        .prepare(
          `SELECT id, school_id, academic_year, title, version_label, status,
             reporting_date, orientation_info, uniform_notes, rules_notes,
             admission_requirements, application_procedure, application_deadline, official_portal_url, source_attribution,
             pdf_url, fees_summary, documents_json, items_json, published_at
           FROM prospectuses WHERE school_id = ? AND status = 'Published' ORDER BY published_at DESC`
        )
        .all(id) as Array<Record<string, unknown>>;
      const prospectuses = prospectusesRows.map((pr) => ({
        ...pr,
        documents: parseJsonSafe<string[]>(pr.documents_json as string, []),
        items: parseJsonSafe<Record<string, unknown>>(pr.items_json as string, {}),
      }));
      byId.set(id, {
        ...s,
        training_programmes: parseJsonSafe<string[]>(s.training_programmes_json as string, []),
        gallery_images: parseJsonSafe<string[]>(s.gallery_images_json as string, []),
        programmes,
        prospectuses,
      });
    }

    const institutions = rawIds
      .map((id) => byId.get(id))
      .filter((item): item is Record<string, unknown> => Boolean(item));

    return res.json({institutions});
  });

  router.get('/schools/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({error: 'Invalid school ID.'});
    }
    const school = db
      .prepare(
        `SELECT id, code, name, region, district, town, category, school_type, boarding_status,
          gender_policy, directory_section, institution_category, institution_type, stem_classification, stem_focus,
          training_programmes_json, qualification_offered, accreditation_status, source_of_info,
          description, facilities, admission_requirements, published_fees, application_info, gallery_images_json,
          physical_address, postal_address, gps_location,
          phone, alt_phone, whatsapp, email, website, facebook_url, instagram_url,
          youtube_url, other_url, logo_url, is_featured, verification_status, verified_at, updated_at
         FROM schools WHERE id = ? AND is_archived = 0 AND verification_status IN ('Verified', 'Provisional', 'Unverified')`
      )
      .get(id) as Record<string, unknown> | undefined;
    if (!school) {
      return res.status(404).json({error: 'School not found.'});
    }
    const programmes = db
      .prepare(
        `SELECT p.id, p.slug, p.name, p.classification, sp.entry_requirements, sp.cut_off_note
         FROM school_programmes sp
         JOIN programmes p ON p.id = sp.programme_id
         WHERE sp.school_id = ? AND p.is_archived = 0 AND p.is_published = 1`
      )
      .all(id);
    const rawProspectuses = db
      .prepare(
        `SELECT id, academic_year, title, version_label, status, reporting_date, orientation_info, uniform_notes, rules_notes,
           admission_requirements, application_procedure, application_deadline, official_portal_url, source_attribution,
           pdf_url, fees_summary, documents_json, items_json, published_at
         FROM prospectuses WHERE school_id = ? AND status = 'Published' ORDER BY published_at DESC`
      )
      .all(id) as Array<Record<string, unknown>>;
    const prospectuses = rawProspectuses.map((pr) => ({
      ...pr,
      documents: parseJsonSafe<string[]>(pr.documents_json as string, []),
      items: parseJsonSafe<Record<string, unknown>>(pr.items_json as string, {}),
    }));
    return res.json({
      school: {
        ...school,
        training_programmes: parseJsonSafe<string[]>(school.training_programmes_json as string, []),
        gallery_images: parseJsonSafe<string[]>(school.gallery_images_json as string, []),
      },
      programmes,
      prospectuses,
    });
  });

  router.get('/programmes', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM programmes WHERE is_archived = 0 AND is_published = 1 ORDER BY id ASC')
      .all() as Array<Record<string, unknown>>;
    const subjects = db.prepare('SELECT * FROM subjects ORDER BY subject_type ASC, name ASC').all();
    const combinations = db
      .prepare(
        `SELECT sc.*, p.name AS programme_name
         FROM subject_combinations sc
         JOIN programmes p ON p.id = sc.programme_id
         WHERE sc.is_published = 1 AND p.is_archived = 0
         ORDER BY sc.programme_id ASC, sc.status ASC`
      )
      .all() as Array<Record<string, unknown>>;

    res.json({
      programmes: rows.map((p) => ({
        ...p,
        core_subjects: parseJsonSafe<string[]>(p.core_subjects_json as string, []),
        elective_subjects: parseJsonSafe<string[]>(p.elective_subjects_json as string, []),
        skills: parseJsonSafe<string[]>(p.skills_json as string, []),
        careers: parseJsonSafe<string[]>(p.careers_json as string, []),
        tertiary_courses: parseJsonSafe<string[]>(p.tertiary_courses_json as string, []),
        further_study: parseJsonSafe<string[]>(p.further_study_json as string, []),
        industries: parseJsonSafe<string[]>(p.industries_json as string, []),
      })),
      subjects,
      combinations: combinations.map((c) => ({
        ...c,
        subjects: parseJsonSafe<string[]>(c.subjects_json as string, []),
        careers: parseJsonSafe<string[]>(c.careers_json as string, []),
        tertiary: parseJsonSafe<string[]>(c.tertiary_json as string, []),
      })),
    });
  });

  router.get('/stem', (_req, res) => {
    const rows = db.prepare('SELECT * FROM stem_topics WHERE is_published = 1 ORDER BY id ASC').all() as Array<
      Record<string, unknown>
    >;
    res.json({
      topics: rows.map((t) => ({
        ...t,
        learning_pathways: parseJsonSafe<string[]>(t.learning_pathways_json as string, []),
        practical_activities: parseJsonSafe<string[]>(t.practical_activities_json as string, []),
        project_ideas: parseJsonSafe<string[]>(t.project_ideas_json as string, []),
        related_programmes: parseJsonSafe<string[]>(t.related_programmes_json as string, []),
        careers: parseJsonSafe<string[]>(t.careers_json as string, []),
        tertiary_courses: parseJsonSafe<string[]>(t.tertiary_courses_json as string, []),
      })),
    });
  });

  router.get('/tvet', (_req, res) => {
    const rows = db.prepare('SELECT * FROM tvet_fields WHERE is_published = 1 ORDER BY id ASC').all() as Array<
      Record<string, unknown>
    >;
    res.json({
      fields: rows.map((f) => ({
        ...f,
        practical_skills: parseJsonSafe<string[]>(f.practical_skills_json as string, []),
        tools_equipment: parseJsonSafe<string[]>(f.tools_equipment_json as string, []),
        careers: parseJsonSafe<string[]>(f.careers_json as string, []),
        entrepreneurship: parseJsonSafe<string[]>(f.entrepreneurship_json as string, []),
        training_pathways: parseJsonSafe<string[]>(f.training_pathways_json as string, []),
      })),
    });
  });

  router.get('/careers', (req, res) => {
    const rows = db.prepare('SELECT * FROM career_pathways WHERE is_published = 1 ORDER BY title ASC').all() as Array<
      Record<string, unknown>
    >;
    const allCareers = rows.map((c) => ({
      ...c,
      title: String(c.title || ''),
      description: String(c.description || ''),
      career_category: String(c.career_category || ''),
      secondary_categories: parseJsonSafe<string[]>(c.secondary_categories_json as string, []),
      responsibilities: parseJsonSafe<string[]>(c.responsibilities_json as string, []),
      required_qualifications: String(c.required_qualifications || ''),
      programmes: parseJsonSafe<string[]>(c.programmes_json as string, []),
      subjects: parseJsonSafe<string[]>(c.subjects_json as string, []),
      skills: parseJsonSafe<string[]>(c.skills_json as string, []),
      tertiary_courses: parseJsonSafe<string[]>(c.tertiary_courses_json as string, []),
      tvet_pathways: parseJsonSafe<string[]>(c.tvet_pathways_json as string, []),
      certifications: parseJsonSafe<string[]>(c.certifications_json as string, []),
      further_study: parseJsonSafe<string[]>(c.further_study_json as string, []),
      industries: parseJsonSafe<string[]>(c.industries_json as string, []),
      employment_areas: parseJsonSafe<string[]>(c.employment_areas_json as string, []),
      entrepreneurship: parseJsonSafe<string[]>(c.entrepreneurship_json as string, []),
      career_progression: parseJsonSafe<string[]>(c.career_progression_json as string, []),
    }));

    const categoryCounts: Record<string, number> = {};
    for (const cat of CAREER_CATEGORIES) {
      categoryCounts[cat] = allCareers.filter(
        (c) => c.career_category === cat || c.secondary_categories.includes(cat)
      ).length;
    }

    const catFilter = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const progFilter = typeof req.query.programme === 'string' ? req.query.programme.trim() : '';
    const qFilter = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const filtered = allCareers.filter((c) => {
      if (catFilter && catFilter !== 'All') {
        if (c.career_category !== catFilter && !c.secondary_categories.includes(catFilter)) {
          return false;
        }
      }
      if (progFilter && progFilter !== 'All' && !c.programmes.includes(progFilter)) {
        return false;
      }
      if (qFilter) {
        const hay = [
          String(c.title || ''),
          String(c.description || ''),
          c.career_category,
          c.required_qualifications,
          ...c.secondary_categories,
          ...c.responsibilities,
          ...c.programmes,
          ...c.subjects,
          ...c.skills,
          ...c.tertiary_courses,
          ...c.tvet_pathways,
          ...c.certifications,
          ...c.industries,
          ...c.employment_areas,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(qFilter)) return false;
      }
      return true;
    });

    res.json({
      careers: filtered,
      categoryCounts,
    });
  });

  const resolveProspectusEducationLevel = (row: Record<string, unknown>): string => {
    const explicit = String(row.education_level || '').trim();
    if (ADMISSION_EDUCATION_LEVELS.includes(explicit as (typeof ADMISSION_EDUCATION_LEVELS)[number])) {
      return explicit;
    }
    const tier = String(row.institution_tier || '').trim();
    const dirSec = String(row.directory_section || '').trim();
    const cat = String(row.school_category || '').toLowerCase();
    if (tier === 'STEM' || dirSec === 'STEM') return 'STEM Schools';
    if (tier === 'TVET' || dirSec === 'TVET') return 'Technical and TVET Institutions';
    if (tier === 'Technical University' || dirSec === 'Technical University') return 'Technical Universities';
    if (tier === 'University / Tertiary' || cat.includes('universit')) return 'Traditional Universities';
    if (
      tier === 'College of Education' ||
      tier === 'Health & Nursing Training' ||
      dirSec === 'Other Institutions'
    ) {
      return 'Other Tertiary Institutions';
    }
    return 'Senior High Schools (SHS)';
  };

  const resolveSchoolEducationLevel = (school: Record<string, unknown>): string => {
    const dirSec = String(school.directory_section || '').trim();
    const cat = String(school.institution_category || '').toLowerCase();
    if (dirSec === 'STEM' || cat.includes('stem')) return 'STEM Schools';
    if (dirSec === 'TVET' || cat.includes('tvet')) return 'Technical and TVET Institutions';
    if (dirSec === 'Technical University' || cat.includes('technical univers')) return 'Technical Universities';
    if (cat.includes('public univers') || cat.includes('private univers')) return 'Traditional Universities';
    if (dirSec === 'Other Institutions') return 'Other Tertiary Institutions';
    return 'Senior High Schools (SHS)';
  };

  router.get('/prospectuses', (req, res) => {
    const {tier, education_level, region, school_id, scope, q, status, featured} = req.query;
    const conds: string[] = [];
    const params: unknown[] = [];

    if (typeof status === 'string' && ['Published', 'Archived'].includes(status)) {
      conds.push('p.status = ?');
      params.push(status);
    }
    if (typeof tier === 'string' && tier.trim() && tier !== 'All') {
      conds.push('p.institution_tier = ?');
      params.push(tier.trim());
    }
    if (typeof scope === 'string' && scope.trim() && scope !== 'All') {
      conds.push('p.requirement_scope = ?');
      params.push(scope.trim());
    }
    if (featured === '1' || featured === 'true') {
      conds.push('p.is_featured = 1');
    }
    if (typeof school_id === 'string' && school_id.trim() && school_id !== 'All') {
      const sid = Number(school_id);
      if (Number.isInteger(sid)) {
        conds.push('p.school_id = ?');
        params.push(sid);
      }
    }
    if (typeof region === 'string' && region.trim() && region !== 'All') {
      const reg = region.trim();
      conds.push("(COALESCE(NULLIF(s.region, ''), p.region) = ? OR p.region = 'National (All Regions)')");
      params.push(reg);
    }
    if (typeof q === 'string' && q.trim()) {
      const like = `%${q.trim()}%`;
      conds.push(
        `(p.title LIKE ? OR COALESCE(s.name, '') LIKE ? OR p.institution_tier LIKE ? OR p.education_level LIKE ? OR p.region LIKE ? OR COALESCE(s.region, '') LIKE ? OR p.admission_requirements LIKE ? OR p.minimum_qualifications LIKE ? OR p.required_subjects LIKE ? OR p.application_procedure LIKE ? OR p.contact_info LIKE ?)`
      );
      params.push(like, like, like, like, like, like, like, like, like, like, like);
    }

    const whereClause = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';

    const rows = db
      .prepare(
        `SELECT p.*, s.name AS school_name, s.region AS school_region,
                s.institution_category AS school_category, s.directory_section AS directory_section,
                s.phone AS school_phone, s.email AS school_email, s.website AS school_website,
                s.physical_address AS school_address, s.logo_url AS school_logo_url
         FROM prospectuses p
         LEFT JOIN schools s ON s.id = p.school_id
         ${whereClause}
         ORDER BY CASE WHEN p.status = 'Published' THEN 0 ELSE 1 END,
                  p.is_featured DESC,
                  CASE WHEN p.school_id IS NOT NULL THEN 0 ELSE 1 END,
                  p.academic_year DESC,
                  p.id ASC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    let mapped = rows.map((r) => ({
      ...r,
      education_level: resolveProspectusEducationLevel(r),
      documents: parseJsonSafe<string[]>(r.documents_json as string, []),
      items: parseJsonSafe<Record<string, unknown>>(r.items_json as string, {}),
    }));

    if (typeof education_level === 'string' && education_level.trim() && education_level !== 'All') {
      const targetLevel = education_level.trim();
      mapped = mapped.filter((item) => item.education_level === targetLevel);
    }

    // Compute live levelCounts across all published prospectuses
    const allPublishedRows = db
      .prepare(
        `SELECT p.education_level, p.institution_tier, s.directory_section, s.institution_category
         FROM prospectuses p
         LEFT JOIN schools s ON s.id = p.school_id
         WHERE p.status = 'Published'`
      )
      .all() as Array<Record<string, unknown>>;

    const levelCounts: Record<string, number> = {};
    for (const lvl of ADMISSION_EDUCATION_LEVELS) {
      levelCounts[lvl] = 0;
    }
    for (const row of allPublishedRows) {
      const lvl = resolveProspectusEducationLevel(row);
      levelCounts[lvl] = (levelCounts[lvl] || 0) + 1;
    }

    // Featured & flagship institutions from verified directory across educational levels (zero fabricated records)
    const featuredCandidates = db
      .prepare(
        `SELECT s.id, s.name, s.region, s.district, s.town, s.directory_section, s.institution_category,
                s.boarding_status, s.category, s.website, s.email, s.phone, s.physical_address, s.logo_url,
                s.admission_requirements, s.application_info, s.verification_status, s.is_featured,
                (SELECT COUNT(*) FROM prospectuses pr WHERE pr.school_id = s.id AND pr.status = 'Published') AS prospectus_count
         FROM schools s
         WHERE s.is_archived = 0
         ORDER BY s.is_featured DESC,
                  prospectus_count DESC,
                  CASE WHEN trim(s.admission_requirements) != '' THEN 0 ELSE 1 END,
                  CASE WHEN trim(s.website) != '' THEN 0 ELSE 1 END,
                  CASE WHEN s.verification_status = 'Verified' THEN 0 ELSE 1 END,
                  s.id ASC
         LIMIT 60`
      )
      .all() as Array<Record<string, unknown>>;

    // Pick balanced representatives across the 6 levels (up to 12 featured institutions)
    const featuredInstitutions: Array<Record<string, unknown>> = [];
    const seenIds = new Set<number>();
    for (const lvl of ADMISSION_EDUCATION_LEVELS) {
      const matches = featuredCandidates.filter(
        (sc) => !seenIds.has(Number(sc.id)) && resolveSchoolEducationLevel(sc) === lvl
      );
      for (const sc of matches.slice(0, 2)) {
        seenIds.add(Number(sc.id));
        featuredInstitutions.push({
          ...sc,
          education_level: resolveSchoolEducationLevel(sc),
        });
      }
    }
    for (const sc of featuredCandidates) {
      if (featuredInstitutions.length >= 12) break;
      if (!seenIds.has(Number(sc.id))) {
        seenIds.add(Number(sc.id));
        featuredInstitutions.push({
          ...sc,
          education_level: resolveSchoolEducationLevel(sc),
        });
      }
    }

    res.json({
      prospectuses: mapped,
      levelCounts,
      featuredInstitutions,
    });
  });

  router.post('/prospectuses/:id/track', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({error: 'Invalid prospectus ID.'});
    }
    const existing = db.prepare('SELECT id FROM prospectuses WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({error: 'Prospectus not found.'});
    }
    db.prepare('UPDATE prospectuses SET view_count = view_count + 1 WHERE id = ?').run(id);
    const updated = db.prepare('SELECT view_count, download_count FROM prospectuses WHERE id = ?').get(id) as {
      view_count: number;
      download_count: number;
    };
    res.json({ok: true, view_count: updated.view_count, download_count: updated.download_count});
  });

  router.get('/prospectuses/:id/file', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({error: 'Invalid prospectus ID.'});
    }

    const row = db
      .prepare(
        `SELECT p.*, s.name AS school_name, s.region AS school_region, s.directory_section, s.institution_category
         FROM prospectuses p
         LEFT JOIN schools s ON s.id = p.school_id
         WHERE p.id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;

    if (!row) {
      return res.status(404).json({error: 'Prospectus record not found.'});
    }

    const copyrightConfirmed = Number(row.copyright_confirmed ?? 1) === 1;
    const distPerm = String(row.distribution_permission || 'Authorised Download');
    if (!copyrightConfirmed || distPerm === 'Official Link Only') {
      return res.status(403).json({
        error: 'Direct file download is restricted by distribution permissions. Please use the institution’s official portal link.',
      });
    }

    const disposition = req.query.disposition === 'attachment' ? 'attachment' : 'inline';
    const rawUrl = String(row.pdf_url || '').trim();
    const safeSlug = String(row.title || `edutrust-prospectus-${id}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 80);
    const downloadName = `${safeSlug || `edutrust-prospectus-${id}`}.pdf`;

    const setPdfHeaders = (byteSize?: number) => {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Content-Disposition', `${disposition}; filename="${downloadName}"`);
      res.setHeader('Cache-Control', 'public, max-age=1800');
      if (byteSize && byteSize > 0) {
        res.setHeader('Content-Length', String(byteSize));
      }
    };

    const recordUsage = () => {
      if (disposition === 'attachment') {
        db.prepare('UPDATE prospectuses SET download_count = download_count + 1 WHERE id = ?').run(id);
      } else if (req.query.track === '1') {
        db.prepare('UPDATE prospectuses SET view_count = view_count + 1 WHERE id = ?').run(id);
      }
    };

    // 1. Serve verified local PDF uploaded into /uploads/
    if (rawUrl.startsWith('/uploads/')) {
      const uploadsDir = getUploadsDir();
      const fileName = path.basename(rawUrl);
      const resolvedPath = path.resolve(uploadsDir, fileName);

      if (resolvedPath.startsWith(uploadsDir + path.sep) && fs.existsSync(resolvedPath)) {
        const fd = fs.openSync(resolvedPath, 'r');
        const head = Buffer.alloc(5);
        fs.readSync(fd, head, 0, 5, 0);
        fs.closeSync(fd);
        if (head.toString('ascii') === '%PDF-') {
          const stat = fs.statSync(resolvedPath);
          recordUsage();
          setPdfHeaders(stat.size);
          return res.sendFile(resolvedPath);
        }
      }
      return res.status(404).json({error: 'Uploaded prospectus PDF file could not be found on disk.'});
    }

    // 2. For EduTrust General Recommended Guidance entries without an external third-party PDF,
    //    generate a clear, factual EduTrust Summary PDF when requested (never impersonating an official school PDF)
    const allowSummary =
      req.query.summary === '1' ||
      (!rawUrl && String(row.requirement_scope || '') !== 'Official School Requirement');

    if (!rawUrl && allowSummary) {
      const docs = parseJsonSafe<string[]>(row.documents_json as string, []);
      const itemsObj = parseJsonSafe<{
        boarding?: string[];
        day?: string[];
        categorized?: Array<{category?: string; mode?: string; scope?: string; items?: string[]}>;
      }>(row.items_json as string, {});

      const sections: string[] = [
        `STATUS & SCOPE: ${String(row.requirement_scope || 'General Recommended Guidance')} | Academic Year: ${String(row.academic_year || '')} | Version: ${String(row.version_label || '')}`,
        `EDUCATIONAL LEVEL: ${resolveProspectusEducationLevel(row)} | Region: ${String(row.school_region || row.region || 'National (All Regions)')}`,
      ];
      if (row.admission_requirements) {
        sections.push(`ADMISSION REQUIREMENTS:\n${String(row.admission_requirements)}`);
      }
      if (row.minimum_qualifications) {
        sections.push(`MINIMUM ENTRY QUALIFICATIONS:\n${String(row.minimum_qualifications)}`);
      }
      if (row.required_subjects) {
        sections.push(`REQUIRED SUBJECTS:\n${String(row.required_subjects)}`);
      }
      if (row.application_procedure) {
        sections.push(`APPLICATION PROCEDURE:\n${String(row.application_procedure)}`);
      }
      if (row.application_deadline) {
        sections.push(`APPLICATION DEADLINE / TIMELINE:\n${String(row.application_deadline)}`);
      }
      if (row.reporting_date) {
        sections.push(`REPORTING WINDOW:\n${String(row.reporting_date)}`);
      }
      if (row.official_portal_url) {
        sections.push(`OFFICIAL APPLICATION PORTAL:\n${String(row.official_portal_url)}`);
      }
      if (row.contact_info) {
        sections.push(`ADMISSIONS CONTACT INFORMATION:\n${String(row.contact_info)}`);
      }
      if (docs.length > 0) {
        sections.push(`REQUIRED DOCUMENTS:\n${docs.map((d) => `- ${d}`).join('\n')}`);
      }
      if (Array.isArray(itemsObj.categorized) && itemsObj.categorized.length > 0) {
        const catBlocks = itemsObj.categorized
          .map(
            (g) =>
              `${g.category || 'Items'} (${g.mode || 'Both'} - ${g.scope || 'General Recommended'}):\n${(g.items || [])
                .map((it) => `- ${it}`)
                .join('\n')}`
          )
          .join('\n\n');
        sections.push(`PREPARATION CHECKLIST BY CATEGORY:\n${catBlocks}`);
      } else if (Array.isArray(itemsObj.boarding) && itemsObj.boarding.length > 0) {
        sections.push(`BOARDING PREPARATION ITEMS:\n${itemsObj.boarding.map((it) => `- ${it}`).join('\n')}`);
      }
      if (row.uniform_notes) {
        sections.push(`UNIFORM & DRESS GUIDANCE:\n${String(row.uniform_notes)}`);
      }
      if (row.rules_notes) {
        sections.push(`IMPORTANT PREPARATION NOTE:\n${String(row.rules_notes)}`);
      }

      const pdfBuf = buildLearningResourcePdfBuffer({
        title: String(row.title || 'EduTrust Ghana Admission & Prospectus Summary'),
        category: 'Admission & Prospectus Centre',
        subject: resolveProspectusEducationLevel(row),
        level_tag: String(row.academic_year || 'Current Cycle'),
        exam_type: String(row.requirement_scope || 'General Guidance'),
        summary:
          'EduTrust Ghana Educational Guidance Summary. Always confirm final uniform rules, fees, and reporting dates directly on your official institutional admission letter or portal.',
        body: sections.join('\n\n'),
        copyright_owner: 'EduTrust Ghana Academic & Admissions Guidance',
        source_attribution: String(row.source_attribution || 'EduTrust Ghana Verified Admission Guidance'),
        license_type: 'Free Student Reference',
        mode: 'resource',
      });

      recordUsage();
      setPdfHeaders(pdfBuf.length);
      return res.send(pdfBuf);
    }

    return res.status(404).json({
      error: 'No locally hosted PDF document is attached to this entry. Use the official institutional portal link.',
    });
  });

  const GUEST_CHECKLIST_KEY_RE = /^(?:guest|chk)-[A-Za-z0-9_-]{12,72}$/;
  const USER_CHECKLIST_KEY_RE = /^user-(\d+)$/i;

  const sanitizeChecklistProgressRow = (row: Record<string, unknown>) => ({
    id: row.id,
    school_id: row.school_id,
    active_prospectus_id: row.active_prospectus_id,
    boarding_mode: row.boarding_mode,
    selected_school_use_group: row.selected_school_use_group,
    checked_items: parseJsonSafe<string[]>(row.checked_items_json as string, []),
    updated_at: row.updated_at,
  });

  router.get('/checklist/:sessionKey', (req, res) => {
    const key = String(req.params.sessionKey || '').trim();
    if (!key || key.length > 80) {
      return res.status(400).json({error: 'Invalid checklist session key.'});
    }

    if (/^user-/i.test(key)) {
      if (!req.user) {
        return res.status(401).json({error: 'Authentication required to access account checklist progress.'});
      }
      const userMatch = USER_CHECKLIST_KEY_RE.exec(key);
      if (!userMatch) {
        return res.status(400).json({error: 'Invalid user checklist key format.'});
      }
      if (Number(userMatch[1]) !== req.user.id) {
        return res.status(403).json({error: 'You are not permitted to access another user’s checklist progress.'});
      }
      const row = db
        .prepare('SELECT * FROM checklist_progress WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1')
        .get(req.user.id) as Record<string, unknown> | undefined;
      return res.json({progress: row ? sanitizeChecklistProgressRow(row) : null});
    }

    if (!GUEST_CHECKLIST_KEY_RE.test(key)) {
      return res.status(400).json({error: 'Invalid guest checklist key format.'});
    }

    const row = db.prepare('SELECT * FROM checklist_progress WHERE session_key = ?').get(key) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      return res.json({progress: null});
    }
    if (row.user_id !== null && row.user_id !== undefined) {
      if (!req.user) {
        return res.status(401).json({error: 'Authentication required to access this checklist.'});
      }
      if (Number(row.user_id) !== req.user.id) {
        return res.status(403).json({error: 'You are not permitted to access this checklist.'});
      }
    }
    return res.json({progress: sanitizeChecklistProgressRow(row)});
  });

  router.put('/checklist/:sessionKey', (req, res) => {
    const key = String(req.params.sessionKey || '').trim();
    if (!key || key.length > 80) {
      return res.status(400).json({error: 'Invalid checklist session key.'});
    }

    const {school_id, active_prospectus_id, boarding_mode, selected_school_use_group, checked_items} = req.body || {};
    const mode = boarding_mode === 'Day' ? 'Day' : 'Boarding';
    const group = ['Group 1', 'Group 2', 'Group 3'].includes(selected_school_use_group)
      ? selected_school_use_group
      : 'Group 1';
    const checkedArr = Array.isArray(checked_items) ? checked_items.map(String) : [];

    if (/^user-/i.test(key)) {
      if (!req.user) {
        return res.status(401).json({error: 'Authentication required to update account checklist progress.'});
      }
      const userMatch = USER_CHECKLIST_KEY_RE.exec(key);
      if (!userMatch) {
        return res.status(400).json({error: 'Invalid user checklist key format.'});
      }
      if (Number(userMatch[1]) !== req.user.id) {
        return res.status(403).json({error: 'You are not permitted to modify another user’s checklist progress.'});
      }
      const canonicalKey = `user-${req.user.id}`;
      db.prepare(
        `INSERT INTO checklist_progress (session_key, user_id, school_id, active_prospectus_id, boarding_mode, selected_school_use_group, checked_items_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(session_key) DO UPDATE SET
           school_id = excluded.school_id,
           active_prospectus_id = excluded.active_prospectus_id,
           boarding_mode = excluded.boarding_mode,
           selected_school_use_group = excluded.selected_school_use_group,
           checked_items_json = excluded.checked_items_json,
           updated_at = datetime('now')`
      ).run(
        canonicalKey,
        req.user.id,
        school_id ? Number(school_id) : null,
        active_prospectus_id ? Number(active_prospectus_id) : null,
        mode,
        group,
        JSON.stringify(checkedArr)
      );
      return res.json({ok: true, saved_at: new Date().toISOString()});
    }

    if (!GUEST_CHECKLIST_KEY_RE.test(key)) {
      return res.status(400).json({error: 'Invalid guest checklist key format.'});
    }

    const existing = db
      .prepare('SELECT user_id FROM checklist_progress WHERE session_key = ?')
      .get(key) as {user_id: number | null} | undefined;
    if (existing && existing.user_id !== null) {
      if (!req.user) {
        return res.status(401).json({error: 'Authentication required to modify this checklist.'});
      }
      if (Number(existing.user_id) !== req.user.id) {
        return res.status(403).json({error: 'You are not permitted to modify this checklist.'});
      }
    }

    const ownerUid = existing ? existing.user_id : null;
    db.prepare(
      `INSERT INTO checklist_progress (session_key, user_id, school_id, active_prospectus_id, boarding_mode, selected_school_use_group, checked_items_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(session_key) DO UPDATE SET
         school_id = excluded.school_id,
         active_prospectus_id = excluded.active_prospectus_id,
         boarding_mode = excluded.boarding_mode,
         selected_school_use_group = excluded.selected_school_use_group,
         checked_items_json = excluded.checked_items_json,
         updated_at = datetime('now')`
    ).run(
      key,
      ownerUid,
      school_id ? Number(school_id) : null,
      active_prospectus_id ? Number(active_prospectus_id) : null,
      mode,
      group,
      JSON.stringify(checkedArr)
    );

    return res.json({ok: true, saved_at: new Date().toISOString()});
  });

  router.get('/student/checklist', requireAuth, (req, res) => {
    const row = db
      .prepare('SELECT * FROM checklist_progress WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1')
      .get(req.user!.id) as Record<string, unknown> | undefined;
    if (!row) {
      return res.json({progress: null});
    }
    return res.json({
      progress: sanitizeChecklistProgressRow(row),
    });
  });

  router.put('/student/checklist', requireAuth, (req, res) => {
    const userKey = `user-${req.user!.id}`;
    const {school_id, active_prospectus_id, boarding_mode, selected_school_use_group, checked_items} = req.body || {};
    const mode = boarding_mode === 'Day' ? 'Day' : 'Boarding';
    const group = ['Group 1', 'Group 2', 'Group 3'].includes(selected_school_use_group)
      ? selected_school_use_group
      : 'Group 1';
    const checkedArr = Array.isArray(checked_items) ? checked_items.map(String) : [];

    db.prepare(
      `INSERT INTO checklist_progress (session_key, user_id, school_id, active_prospectus_id, boarding_mode, selected_school_use_group, checked_items_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(session_key) DO UPDATE SET
         school_id = excluded.school_id,
         active_prospectus_id = excluded.active_prospectus_id,
         boarding_mode = excluded.boarding_mode,
         selected_school_use_group = excluded.selected_school_use_group,
         checked_items_json = excluded.checked_items_json,
         updated_at = datetime('now')`
    ).run(
      userKey,
      req.user!.id,
      school_id ? Number(school_id) : null,
      active_prospectus_id ? Number(active_prospectus_id) : null,
      mode,
      group,
      JSON.stringify(checkedArr)
    );

    res.json({ok: true, saved_at: new Date().toISOString()});
  });

  // School Selection Guidance Checker (NEVER fabricates official CSSPS cut-off points)
  router.post('/selection-check', (req, res) => {
    const {coreGrades, electiveBestTwo, preferredProgrammeId, preferredSchoolId, preferredRegion, boardingPreference} =
      req.body || {};

    const missingInfo: string[] = [];
    const english = Number(coreGrades?.english);
    const maths = Number(coreGrades?.maths);
    const science = Number(coreGrades?.science);
    const social = Number(coreGrades?.social);

    if (![english, maths, science, social].every((g) => Number.isInteger(g) && g >= 1 && g <= 9)) {
      missingInfo.push('All four BECE Core subject grades (1–9) are needed for aggregate calculation.');
    }
    const e1 = Number(electiveBestTwo?.[0]);
    const e2 = Number(electiveBestTwo?.[1]);
    if (![e1, e2].every((g) => Number.isInteger(g) && g >= 1 && g <= 9)) {
      missingInfo.push('Best two BECE elective/other subject grades (1–9) are needed.');
    }

    const aggregate =
      missingInfo.length === 0 ? english + maths + science + social + e1 + e2 : null;

    const progId = preferredProgrammeId ? Number(preferredProgrammeId) : null;
    const schoolId = preferredSchoolId ? Number(preferredSchoolId) : null;

    const programme = progId
      ? (db.prepare('SELECT id, name, slug FROM programmes WHERE id = ?').get(progId) as
          | {id: number; name: string; slug: string}
          | undefined)
      : undefined;

    const school = schoolId
      ? (db.prepare('SELECT id, name, region, category, boarding_status FROM schools WHERE id = ?').get(schoolId) as
          | {id: number; name: string; region: string; category: string; boarding_status: string}
          | undefined)
      : undefined;

    const rule = progId
      ? (db
          .prepare(
            `SELECT * FROM eligibility_rules
             WHERE is_active = 1 AND programme_id = ?
             ORDER BY CASE WHEN school_category = ? THEN 0 ELSE 1 END LIMIT 1`
          )
          .get(progId, school?.category || 'All') as Record<string, unknown> | undefined)
      : undefined;

    let offersProgramme = true;
    if (school && programme) {
      const link = db
        .prepare('SELECT 1 FROM school_programmes WHERE school_id = ? AND programme_id = ?')
        .get(school.id, programme.id);
      offersProgramme = Boolean(link);
    }

    let suitability = 'Provisional Guidance Pending Input';
    const explanations: string[] = [];

    if (missingInfo.length === 0 && aggregate !== null) {
      const maxGuidance = rule ? Number(rule.max_aggregate_guidance) : 24;
      const coreWeak = [english, maths, science, social].some((g) => g > 6);

      if (!offersProgramme && school && programme) {
        suitability = 'Programme Unavailable at Selected School';
        explanations.push(
          `${school.name} does not currently list ${programme.name} in our verified catalogue. Consider an alternative school offering ${programme.name}.`
        );
      } else if (coreWeak) {
        suitability = 'Needs Caution — Core Subject Grade Review';
        explanations.push(
          'One or more core grades are above 6 (Credit/Pass threshold). Check official WAEC/GES pass requirements carefully.'
        );
      } else if (aggregate <= maxGuidance) {
        suitability = 'Provisional Good Fit (Not Guaranteed)';
        explanations.push(
          `Your calculated BECE aggregate (${aggregate}) falls within the provisional guidance threshold (≤ ${maxGuidance}) for ${programme?.name || 'this track'}${school ? ` (${school.category})` : ''}.`
        );
      } else {
        suitability = 'Competitive Stretch — Consider Balanced Alternatives';
        explanations.push(
          `Your aggregate (${aggregate}) is above the typical provisional guidance benchmark (${maxGuidance}) for ${school?.category || 'this selection'}. Balancing choices across Category A, B, and C schools is advised.`
        );
      }

      if (boardingPreference && school && boardingPreference === 'Boarding' && school.boarding_status === 'Day') {
        explanations.push(`${school.name} is listed as Day-only; boarding may not be available.`);
      }
    }

    // Suggest matching alternative schools
    let altSql = `
      SELECT DISTINCT s.id, s.name, s.region, s.district, s.category, s.boarding_status
      FROM schools s
      LEFT JOIN school_programmes sp ON sp.school_id = s.id
      WHERE s.is_archived = 0
    `;
    const altParams: unknown[] = [];
    if (progId) {
      altSql += ' AND sp.programme_id = ?';
      altParams.push(progId);
    }
    if (typeof preferredRegion === 'string' && preferredRegion && preferredRegion !== 'All') {
      altSql += ' AND s.region = ?';
      altParams.push(preferredRegion);
    }
    if (schoolId) {
      altSql += ' AND s.id != ?';
      altParams.push(schoolId);
    }
    altSql += ' ORDER BY s.category ASC, s.name ASC LIMIT 6';
    const alternatives = db.prepare(altSql).all(...altParams);

    res.json({
      isProvisionalGuidance: true,
      disclaimer:
        'PROVISIONAL GUIDANCE ONLY: Official CSSPS cut-off points and placement decisions are determined exclusively by GES/CSSPS each academic year. EduTrust Ghana never guarantees admission or placement.',
      aggregate,
      suitability,
      missingInfo,
      explanations,
      selectedSchool: school || null,
      selectedProgramme: programme || null,
      ruleUsed: rule
        ? {
            rule_name: rule.rule_name,
            max_aggregate_guidance: rule.max_aggregate_guidance,
            notes: rule.notes,
            is_provisional: Boolean(rule.is_provisional),
          }
        : null,
      alternatives,
    });
  });

  // Subject Combination Checker
  router.post('/combination-check', (req, res) => {
    const {programmeId, selectedSubjects} = req.body || {};
    const progId = programmeId ? Number(programmeId) : null;
    const chosen: string[] = Array.isArray(selectedSubjects) ? selectedSubjects.map(String) : [];

    const combos = db
      .prepare(
        `SELECT sc.*, p.name AS programme_name
         FROM subject_combinations sc
         JOIN programmes p ON p.id = sc.programme_id
         WHERE sc.is_published = 1 ${progId ? 'AND sc.programme_id = ?' : ''}`
      )
      .all(...(progId ? [progId] : [])) as Array<Record<string, unknown>>;

    const parsedCombos = combos.map((c) => {
      const subjects = parseJsonSafe<string[]>(c.subjects_json as string, []);
      const overlap = subjects.filter((s) => chosen.includes(s));
      return {
        id: c.id,
        programme_id: c.programme_id,
        programme_name: c.programme_name,
        title: c.title,
        subjects,
        status: c.status,
        requirements: c.requirements,
        conflicts_note: c.conflicts_note,
        careers: parseJsonSafe<string[]>(c.careers_json as string, []),
        tertiary: parseJsonSafe<string[]>(c.tertiary_json as string, []),
        matchCount: overlap.length,
        missingSubjects: subjects.filter((s) => !chosen.includes(s)),
      };
    });

    parsedCombos.sort((a, b) => b.matchCount - a.matchCount);

    const warnings: string[] = [];
    if (chosen.length > 0 && chosen.length < 3) {
      warnings.push('Most Ghanaian SHS programmes require 3 to 4 elective subjects alongside the 4 Core subjects.');
    }
    if (chosen.includes('Physics') && !chosen.includes('Elective Mathematics')) {
      warnings.push('Selecting Physics without Elective Mathematics may restrict university Engineering admission options.');
    }
    if (chosen.includes('Biology') && !chosen.includes('Chemistry')) {
      warnings.push('Medical and Allied Health tertiary degrees typically require both Biology and Chemistry.');
    }

    res.json({
      chosenCount: chosen.length,
      warnings,
      matches: parsedCombos.slice(0, 6),
    });
  });

  // Contextual Advertising Display & Event Tracking (No behavioural or child profiling)
  router.get('/ads', (req, res) => {
    const placement = typeof req.query.placement === 'string' ? req.query.placement.trim() : '';
    const today = getAccraNow().date;
    let sql = `
      SELECT a.id, a.advertiser_name, a.title, a.description, a.format, a.category,
             a.placement, a.destination_url, a.banner_url, a.school_id, s.name AS school_name
      FROM advertisements a
      LEFT JOIN schools s ON s.id = a.school_id
      LEFT JOIN advertisers adv ON adv.id = a.advertiser_id
      WHERE a.is_archived = 0
        AND COALESCE(a.is_test_data, 0) = 0
        AND (a.advertiser_id IS NULL OR (adv.id IS NOT NULL AND COALESCE(adv.is_test_data, 0) = 0))
        AND a.approval_status = 'Approved'
        AND (a.start_date = '' OR a.start_date <= ?)
        AND (a.end_date = '' OR a.end_date >= ?)
        AND (a.school_id IS NULL OR (s.id IS NOT NULL AND s.is_archived = 0))
    `;
    const params: unknown[] = [today, today];
    if (placement) {
      sql += ` AND (
        EXISTS (
          SELECT 1 FROM advertisement_placements ap
          WHERE ap.advertisement_id = a.id AND ap.placement = ?
        )
        OR (
          NOT EXISTS (SELECT 1 FROM advertisement_placements ap2 WHERE ap2.advertisement_id = a.id)
          AND a.placement = ?
        )
      )`;
      params.push(placement, placement);
    }
    sql += ' ORDER BY a.id DESC LIMIT 4';
    const rawAds = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    const ads = rawAds.map((a) => ({
      ...a,
      placement: placement || String(a.placement || ''),
      destination_url: sanitizeExternalUrl(String(a.destination_url || ''), true) || '',
    }));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ads});
  });

  const BOT_USER_AGENT_RE =
    /bot\b|crawl|spider|slurp|headless|phantom|selenium|playwright|puppeteer|curl\/|wget\/|python-requests|python-urllib|axios\/|node-fetch|undici|go-http-client|scrapy|postman|insomnia|httpclient|java\/|libwww-perl|ahrefs|semrush|mj12bot|bytespider|gptbot|claudebot|bingpreview|facebookexternalhit|whatsapp/i;

  router.post('/ads/:id/event', (req, res) => {
    const id = Number(req.params.id);
    const {event_type, placement} = req.body || {};
    if (!Number.isInteger(id) || id <= 0 || (event_type !== 'impression' && event_type !== 'click')) {
      return res.status(400).json({error: 'Invalid ad event.'});
    }

    const limiter = event_type === 'click' ? adClickLimiter : adImpressionLimiter;
    return limiter(req, res, () => {
      const purposeHeader = `${req.get('sec-purpose') || ''} ${req.get('purpose') || ''} ${req.get('x-purpose') || ''} ${req.get('x-moz') || ''}`;
      if (/prefetch|prerender|preview/i.test(purposeHeader)) {
        return res.json({ok: true, ignored: true, reason: 'prefetch_filtered'});
      }

      const userAgent = (req.get('user-agent') || '').trim();
      if (userAgent.length < 8 || BOT_USER_AGENT_RE.test(userAgent)) {
        return res.json({ok: true, ignored: true, reason: 'bot_filtered'});
      }

      const cleanPlacement = typeof placement === 'string' ? placement.trim().slice(0, 80) : '';
      if (!cleanPlacement) {
        return res.json({ok: true, ignored: true, reason: 'invalid_placement'});
      }

      const existingAd = db
        .prepare(
          `SELECT a.id, a.approval_status, a.is_archived, a.is_test_data, a.placement, a.start_date, a.end_date,
                  a.school_id, s.id AS linked_school_id, s.is_archived AS linked_school_archived,
                  COALESCE(adv.is_test_data, 0) AS advertiser_is_test_data
           FROM advertisements a
           LEFT JOIN schools s ON s.id = a.school_id
           LEFT JOIN advertisers adv ON adv.id = a.advertiser_id
           WHERE a.id = ?`
        )
        .get(id) as
        | {
            id: number;
            approval_status: string;
            is_archived: number;
            is_test_data: number;
            advertiser_is_test_data: number;
            placement: string;
            start_date: string;
            end_date: string;
            school_id: number | null;
            linked_school_id: number | null;
            linked_school_archived: number | null;
          }
        | undefined;
      if (!existingAd) {
        return res.status(404).json({error: 'Advertisement not found.'});
      }

      if (Number(existingAd.is_test_data || 0) === 1 || Number(existingAd.advertiser_is_test_data || 0) === 1) {
        return res.json({ok: true, ignored: true, reason: 'test_campaign'});
      }

      const today = getAccraNow().date;
      const isDateEligible =
        (!existingAd.start_date || existingAd.start_date <= today) &&
        (!existingAd.end_date || existingAd.end_date >= today);
      const isSchoolEligible =
        existingAd.school_id === null ||
        (existingAd.linked_school_id !== null && Number(existingAd.linked_school_archived || 0) === 0);

      if (
        Number(existingAd.is_archived || 0) === 1 ||
        existingAd.approval_status !== 'Approved' ||
        !isDateEligible ||
        !isSchoolEligible
      ) {
        return res.json({ok: true, ignored: true, reason: 'ineligible_campaign'});
      }

      const assignedRows = db
        .prepare('SELECT placement FROM advertisement_placements WHERE advertisement_id = ?')
        .all(id) as Array<{placement: string}>;
      const assignedPlacements =
        assignedRows.length > 0
          ? assignedRows.map((r) => r.placement)
          : existingAd.placement
            ? [existingAd.placement]
            : [];
      if (!assignedPlacements.includes(cleanPlacement)) {
        return res.json({ok: true, ignored: true, reason: 'invalid_placement'});
      }

      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const visitorHash = crypto
        .createHmac('sha256', getSessionSecret())
        .update(`${ip}|${userAgent.slice(0, 200)}`)
        .digest('hex');

      if (event_type === 'impression') {
        const recentImpression = db
          .prepare(
            `SELECT id FROM ad_events
             WHERE advertisement_id = ? AND event_type = 'impression' AND placement = ? AND visitor_hash = ?
               AND created_at >= datetime('now', '-30 minutes')
             LIMIT 1`
          )
          .get(id, cleanPlacement, visitorHash);
        if (recentImpression) {
          return res.json({ok: true, deduplicated: true, reason: 'duplicate_impression'});
        }
      } else {
        const recentClick = db
          .prepare(
            `SELECT id FROM ad_events
             WHERE advertisement_id = ? AND event_type = 'click' AND placement = ? AND visitor_hash = ?
               AND created_at >= datetime('now', '-60 seconds')
             LIMIT 1`
          )
          .get(id, cleanPlacement, visitorHash);
        if (recentClick) {
          return res.json({ok: true, deduplicated: true, reason: 'duplicate_click'});
        }

        const clicks24h = (
          db
            .prepare(
              `SELECT COUNT(*) AS cnt FROM ad_events
               WHERE advertisement_id = ? AND event_type = 'click' AND visitor_hash = ?
                 AND created_at >= datetime('now', '-24 hours')`
            )
            .get(id, visitorHash) as {cnt: number}
        ).cnt;
        if (clicks24h >= 5) {
          return res.json({ok: true, deduplicated: true, reason: 'daily_click_cap'});
        }
      }

      const col = event_type === 'impression' ? 'impressions_count' : 'clicks_count';
      const isTestFlag = Number(existingAd.is_test_data || 0) ? 1 : 0;
      const recordTx = db.transaction(() => {
        db.prepare(`UPDATE advertisements SET ${col} = ${col} + 1 WHERE id = ?`).run(id);
        db.prepare(
          'INSERT INTO ad_events (advertisement_id, event_type, placement, visitor_hash, is_test_data) VALUES (?, ?, ?, ?, ?)'
        ).run(id, event_type, cleanPlacement, visitorHash, isTestFlag);
        return db
          .prepare('SELECT impressions_count, clicks_count FROM advertisements WHERE id = ?')
          .get(id) as {impressions_count: number; clicks_count: number};
      });
      const updated = recordTx();
      return res.json({
        ok: true,
        impressions_count: updated.impressions_count,
        clicks_count: updated.clicks_count,
      });
    });
  });

  const cleanupTempAttachment = (file: Express.Multer.File | undefined) => {
    if (!file?.path) return;
    try {
      if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
    } catch {
      // ignore cleanup error
    }
  };

  const attachTicketMessages = (ticketRows: Array<Record<string, unknown>>) => {
    if (ticketRows.length === 0) return [];
    const ids = ticketRows.map((t) => Number(t.id));
    const msgRows = db
      .prepare(
        `SELECT id, ticket_id, sender_role, sender_name, sender_user_id, body, created_at
         FROM support_ticket_messages
         WHERE ticket_id IN (${ids.map(() => '?').join(',')})
         ORDER BY id ASC`
      )
      .all(...ids) as Array<Record<string, unknown>>;
    const byTicket = new Map<number, Array<Record<string, unknown>>>();
    for (const m of msgRows) {
      const tid = Number(m.ticket_id);
      const list = byTicket.get(tid) || [];
      list.push(m);
      byTicket.set(tid, list);
    }
    return ticketRows.map((t) => {
      const {attachment_stored_name: _hiddenPath, ...safeTicket} = t;
      return {
        ...safeTicket,
        messages: byTicket.get(Number(t.id)) || [],
      };
    });
  };

  // Help & Support Submission (Private — supports optional confidential attachment)
  router.post('/support', formLimiter, optionalSupportAttachment, (req, res) => {
    const b = req.body || {};
    const category = typeof b.category === 'string' ? b.category.trim() : '';
    const sender_name = typeof b.sender_name === 'string' ? b.sender_name : '';
    const sender_email = typeof b.sender_email === 'string' ? b.sender_email : '';
    const sender_phone = typeof b.sender_phone === 'string' ? b.sender_phone : '';
    const subject = typeof b.subject === 'string' ? b.subject : '';
    const message = typeof b.message === 'string' ? b.message : '';
    const target_reference = typeof b.target_reference === 'string' ? b.target_reference.trim().slice(0, 240) : '';
    const priority = ['Low', 'Normal', 'High', 'Urgent'].includes(String(b.priority || 'Normal'))
      ? String(b.priority || 'Normal')
      : 'Normal';

    const allowedCategories = SUPPORT_TICKET_CATEGORIES as readonly string[];
    if (!allowedCategories.includes(category)) {
      cleanupTempAttachment(req.file);
      return res.status(400).json({error: 'Valid support category is required.'});
    }
    if (
      sender_name.trim().length < 2 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender_email.trim()) ||
      subject.trim().length < 3 ||
      message.trim().length < 10
    ) {
      cleanupTempAttachment(req.file);
      return res
        .status(400)
        .json({error: 'Please complete your name, valid email, subject, and message (at least 10 characters).'});
    }

    let attachmentName = '';
    let attachmentStoredName = '';
    let attachmentMime = '';
    let attachmentSizeBytes = 0;

    if (req.file) {
      const ext = path.extname(req.file.originalname).toLowerCase();
      const magic = validateUploadedFileMagicBytes(req.file.path, ext);
      if (!magic.valid) {
        cleanupTempAttachment(req.file);
        return res.status(400).json({error: magic.reason || 'Attached file failed security validation.'});
      }
      attachmentName =
        path.basename(req.file.originalname).replace(/[\r\n\t\0]/g, '').slice(0, 180) || req.file.filename;
      attachmentStoredName = req.file.filename;
      attachmentMime = req.file.mimetype;
      attachmentSizeBytes = req.file.size;
    }

    const ticketCode = `SHSG-${Date.now().toString(36).toUpperCase().slice(-4)}${crypto
      .randomBytes(4)
      .toString('hex')
      .toUpperCase()}`;

    const info = db
      .prepare(
        `INSERT INTO support_requests (
          ticket_code, user_id, category, sender_name, sender_email, sender_phone,
          subject, message, target_reference, attachment_name, attachment_stored_name,
          attachment_mime, attachment_size_bytes, priority
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        ticketCode,
        req.user?.id ?? null,
        category,
        sender_name.trim().slice(0, 140),
        sender_email.trim().slice(0, 180),
        sender_phone.trim().slice(0, 40),
        subject.trim().slice(0, 200),
        message.trim().slice(0, 4000),
        target_reference,
        attachmentName,
        attachmentStoredName,
        attachmentMime,
        attachmentSizeBytes,
        priority
      );

    const ticketId = Number(info.lastInsertRowid);
    db.prepare(
      `INSERT INTO support_ticket_messages (ticket_id, sender_role, sender_name, sender_user_id, body)
       VALUES (?, 'user', ?, ?, ?)`
    ).run(ticketId, sender_name.trim().slice(0, 140), req.user?.id ?? null, message.trim().slice(0, 4000));

    res.status(201).json({
      ok: true,
      ticket_code: ticketCode,
      status: 'Open',
      attachment_name: attachmentName,
      message: 'Your confidential support ticket has been recorded. Keep your reference number to track responses.',
    });
  });

  // Authenticated user's own support tickets (strictly isolated to owner user_id or matching unlinked guest email)
  router.get('/support/my-tickets', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const userEmail = req.user!.email.trim().toLowerCase();
    const rows = db
      .prepare(
        `SELECT id, ticket_code, user_id, category, sender_name, sender_email, sender_phone,
                subject, message, target_reference, attachment_name, attachment_mime, attachment_size_bytes,
                status, priority, assigned_to_name, admin_response, resolved_at, closed_at, created_at, updated_at
         FROM support_requests
         WHERE user_id = ? OR (user_id IS NULL AND lower(trim(sender_email)) = ?)
         ORDER BY id DESC`
      )
      .all(userId, userEmail) as Array<Record<string, unknown>>;

    res.json({tickets: attachTicketMessages(rows)});
  });

  // Private ticket tracking lookup (requires exact ticket_code + matching email, or authenticated owner)
  router.post('/support/track', formLimiter, (req, res) => {
    const code = typeof req.body?.ticket_code === 'string' ? req.body.ticket_code.trim().toUpperCase() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!code || (!email && !req.user)) {
      return res.status(400).json({error: 'Ticket reference code and email address are required.'});
    }

    const row = db
      .prepare(
        `SELECT id, ticket_code, user_id, category, sender_name, sender_email, sender_phone,
                subject, message, target_reference, attachment_name, attachment_mime, attachment_size_bytes,
                status, priority, assigned_to_name, admin_response, resolved_at, closed_at, created_at, updated_at
         FROM support_requests
         WHERE upper(trim(ticket_code)) = ?`
      )
      .get(code) as Record<string, unknown> | undefined;

    const isOwner =
      row &&
      ((req.user && (Number(row.user_id) === req.user.id || String(row.sender_email || '').trim().toLowerCase() === req.user.email.toLowerCase())) ||
        (email && String(row.sender_email || '').trim().toLowerCase() === email));

    if (!row || !isOwner) {
      return res.status(404).json({error: 'No matching support ticket was found for that reference code and email address.'});
    }

    const [enriched] = attachTicketMessages([row]);
    res.json({ticket: enriched});
  });

  // Verified user follow-up reply on an open/active support ticket
  router.post('/support/track/reply', formLimiter, (req, res) => {
    const code = typeof req.body?.ticket_code === 'string' ? req.body.ticket_code.trim().toUpperCase() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    if (!code || (!email && !req.user)) {
      return res.status(400).json({error: 'Ticket reference code and verification email are required.'});
    }
    if (body.length < 2 || body.length > 2000) {
      return res.status(400).json({error: 'Reply message must be between 2 and 2000 characters.'});
    }

    const row = db
      .prepare('SELECT id, user_id, sender_name, sender_email, status FROM support_requests WHERE upper(trim(ticket_code)) = ?')
      .get(code) as {id: number; user_id: number | null; sender_name: string; sender_email: string; status: string} | undefined;

    const isOwner =
      row &&
      ((req.user && (Number(row.user_id) === req.user.id || row.sender_email.trim().toLowerCase() === req.user.email.toLowerCase())) ||
        (email && row.sender_email.trim().toLowerCase() === email));

    if (!row || !isOwner) {
      return res.status(404).json({error: 'No matching support ticket was found.'});
    }
    if (row.status === 'Closed') {
      return res.status(400).json({error: 'This ticket is closed. Please submit a new support request if you need further assistance.'});
    }

    db.prepare(
      `INSERT INTO support_ticket_messages (ticket_id, sender_role, sender_name, sender_user_id, body)
       VALUES (?, 'user', ?, ?, ?)`
    ).run(row.id, req.user?.full_name || row.sender_name, req.user?.id ?? null, body);

    db.prepare(
      `UPDATE support_requests
       SET status = CASE WHEN status IN ('Awaiting User', 'Resolved') THEN 'Open' ELSE status END,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(row.id);

    const updatedRow = db
      .prepare(
        `SELECT id, ticket_code, user_id, category, sender_name, sender_email, sender_phone,
                subject, message, target_reference, attachment_name, attachment_mime, attachment_size_bytes,
                status, priority, assigned_to_name, admin_response, resolved_at, closed_at, created_at, updated_at
         FROM support_requests WHERE id = ?`
      )
      .get(row.id) as Record<string, unknown>;
    const [enriched] = attachTicketMessages([updatedRow]);
    res.json({ok: true, ticket: enriched});
  });

  // Confidential support attachment download (owner or email-verified only, path confined)
  router.get('/support/tickets/:code/attachment', (req, res) => {
    const code = typeof req.params.code === 'string' ? req.params.code.trim().toUpperCase() : '';
    const email = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
    if (!code || (!email && !req.user)) {
      return res.status(403).json({error: 'Authorisation is required to access support attachments.'});
    }

    const row = db
      .prepare(
        'SELECT user_id, sender_email, attachment_name, attachment_stored_name, attachment_mime FROM support_requests WHERE upper(trim(ticket_code)) = ?'
      )
      .get(code) as
      | {
          user_id: number | null;
          sender_email: string;
          attachment_name: string;
          attachment_stored_name: string;
          attachment_mime: string;
        }
      | undefined;

    const isOwner =
      row &&
      ((req.user && (Number(row.user_id) === req.user.id || row.sender_email.trim().toLowerCase() === req.user.email.toLowerCase())) ||
        (email && row.sender_email.trim().toLowerCase() === email));

    if (!row || !isOwner || !row.attachment_stored_name) {
      return res.status(404).json({error: 'Attachment not found.'});
    }

    const supportAttachDir = getSafeSupportAttachDir();
    const safeFile = path.basename(row.attachment_stored_name);
    const resolvedPath = path.resolve(supportAttachDir, safeFile);
    if (!resolvedPath.startsWith(supportAttachDir + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({error: 'Attachment file is unavailable.'});
    }

    const downloadName = path.basename(row.attachment_name || safeFile).replace(/["\r\n]/g, '');
    res.setHeader('Content-Type', row.attachment_mime || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    return res.sendFile(resolvedPath);
  });

  // Searchable Help Centre FAQs (Published only)
  router.get('/faqs', (req, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const conds = ['is_published = 1'];
    const params: unknown[] = [];

    if (category && category !== 'All') {
      conds.push('category = ?');
      params.push(category);
    }
    if (q) {
      const like = `%${q}%`;
      conds.push('(question LIKE ? OR answer LIKE ? OR category LIKE ?)');
      params.push(like, like, like);
    }

    const faqs = db
      .prepare(
        `SELECT id, category, question, answer, sort_order, is_featured, is_published, updated_at
         FROM support_faqs
         WHERE ${conds.join(' AND ')}
         ORDER BY is_featured DESC, sort_order ASC, id ASC`
      )
      .all(...params);

    const catRows = db
      .prepare('SELECT DISTINCT category FROM support_faqs WHERE is_published = 1 ORDER BY category ASC')
      .all() as Array<{category: string}>;

    res.json({
      faqs,
      categories: catRows.map((c) => c.category),
    });
  });

  // Advertise With Us Enquiry Form
  router.post('/ad-enquiry', formLimiter, (req, res) => {
    const {organization_name, category, contact_name, contact_email, contact_phone, desired_format, desired_placement, message} =
      req.body || {};
    if (
      typeof organization_name !== 'string' ||
      organization_name.trim().length < 2 ||
      typeof contact_name !== 'string' ||
      contact_name.trim().length < 2 ||
      typeof contact_email !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact_email.trim()) ||
      typeof message !== 'string' ||
      message.trim().length < 10
    ) {
      return res.status(400).json({error: 'Please provide organization name, contact name, valid email, and campaign details.'});
    }

    db.prepare(
      `INSERT INTO ad_enquiries (organization_name, category, contact_name, contact_email, contact_phone, desired_format, desired_placement, message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      organization_name.trim(),
      String(category || 'Education Organisation'),
      contact_name.trim(),
      contact_email.trim(),
      String(contact_phone || ''),
      String(desired_format || 'Educational Banner'),
      String(desired_placement || 'School Directory'),
      message.trim()
    );

    res.status(201).json({
      ok: true,
      message: 'Advertising enquiry submitted for administrator review. Only safe, age-appropriate educational promotions are approved.',
    });
  });

  // Public Institution Addition / Submission (Always enters Pending Review until verified by Admin)
  router.post('/institution-submissions', formLimiter, (req, res) => {
    const b = req.body || {};
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    const region = typeof b.region === 'string' ? b.region.trim() : '';
    const district = typeof b.district === 'string' ? b.district.trim() : '';
    const town = typeof b.town === 'string' ? b.town.trim() : '';
    if (name.length < 3 || !region || !district || !town) {
      return res.status(400).json({error: 'Institution name, region, district, and town are required.'});
    }

    const dup = db
      .prepare(
        `SELECT id, name, verification_status FROM schools
         WHERE is_archived = 0 AND lower(trim(name)) = lower(?) AND lower(trim(region)) = lower(?)`
      )
      .get(name, region) as {id: number; name: string; verification_status: string} | undefined;
    if (dup) {
      return res.status(409).json({
        error: `"${dup.name}" in ${region} is already recorded (status: ${dup.verification_status}). Use Support / School Update Request to suggest edits.`,
      });
    }

    const dirSection = ['SHS', 'TVET', 'STEM', 'Technical University', 'Other Institutions'].includes(b.directory_section)
      ? b.directory_section
      : 'SHS';
    const instCategory =
      typeof b.institution_category === 'string' && b.institution_category.trim()
        ? b.institution_category.trim().slice(0, 100)
        : dirSection === 'TVET'
          ? 'Technical and Vocational Education and Training (TVET)'
          : dirSection === 'Technical University'
            ? 'Technical Universities'
            : dirSection === 'STEM'
              ? 'STEM Schools'
              : 'Senior High Schools (SHS)';
    const schoolType = ['Public', 'Private', 'Technical / Vocational', 'International', 'Religious / Mission', 'Other'].includes(b.school_type)
      ? b.school_type
      : dirSection === 'TVET'
        ? 'Technical / Vocational'
        : 'Public';
    const boardingStatus = ['Boarding', 'Day', 'Boarding & Day', 'Non-Residential'].includes(b.boarding_status)
      ? b.boarding_status
      : dirSection === 'Technical University'
        ? 'Non-Residential'
        : 'Day';
    const requestedCode =
      typeof b.code === 'string' && b.code.trim()
        ? b.code.trim().slice(0, 32)
        : `SUB-${Date.now().toString(36).toUpperCase().slice(-6)}`;

    const codeExists = db.prepare('SELECT id FROM schools WHERE code = ?').get(requestedCode);
    const finalCode = codeExists ? `${requestedCode}-${Math.floor(Math.random() * 90 + 10)}` : requestedCode;

    const info = db
      .prepare(
        `INSERT INTO schools (
          code, name, region, district, town, category, school_type, boarding_status,
          gender_policy, directory_section, institution_category, institution_type, qualification_offered,
          accreditation_status, source_of_info, description, facilities, admission_requirements, published_fees, application_info,
          physical_address, phone, email, website, verification_status
        ) VALUES (?, ?, ?, ?, ?, 'Unclassified', ?, ?, ?, ?, ?, ?, ?, 'Unverified — Pending Admin Check', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Unverified')`
      )
      .run(
        finalCode,
        name,
        region,
        district,
        town,
        schoolType,
        boardingStatus,
        typeof b.gender_policy === 'string' && b.gender_policy ? b.gender_policy.trim() : 'Mixed',
        dirSection,
        instCategory,
        typeof b.institution_type === 'string' && b.institution_type.trim()
          ? b.institution_type.trim()
          : instCategory,
        typeof b.qualification_offered === 'string' ? b.qualification_offered.trim() : '',
        typeof b.source_of_info === 'string' && b.source_of_info.trim()
          ? `Public Submission: ${b.source_of_info.trim().slice(0, 120)}`
          : 'Public Directory Submission (Unverified — Submitted for Admin Review)',
        typeof b.description === 'string' && b.description.trim()
          ? b.description.trim().slice(0, 600)
          : `${name} in ${town}, ${district} (${region} Region). Submitted for administrator verification.`,
        typeof b.facilities === 'string' ? b.facilities.trim().slice(0, 400) : '',
        typeof b.admission_requirements === 'string' ? b.admission_requirements.trim().slice(0, 400) : '',
        typeof b.published_fees === 'string' ? b.published_fees.trim().slice(0, 200) : '',
        typeof b.application_info === 'string' ? b.application_info.trim().slice(0, 300) : '',
        typeof b.physical_address === 'string' ? b.physical_address.trim().slice(0, 240) : '',
        typeof b.phone === 'string' ? b.phone.trim().slice(0, 40) : '',
        typeof b.email === 'string' ? b.email.trim().slice(0, 120) : '',
        typeof b.website === 'string' ? sanitizeExternalUrl(b.website).slice(0, 180) : ''
      );

    res.status(201).json({
      ok: true,
      id: Number(info.lastInsertRowid),
      verification_status: 'Unverified',
      message: 'Institution submitted as Unverified and queued for Administrator review.',
    });
  });

  // --- INTERACTIVE CAREER ASSESSMENT TOOL ---
  router.get('/career-assessment', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM career_assessment_tracks WHERE is_published = 1 ORDER BY sort_order ASC, id ASC')
      .all() as Array<Record<string, unknown>>;

    res.json({
      tracks: rows.map((r) => ({
        ...r,
        interest_tags: parseJsonSafe<string[]>(r.interest_tags_json as string, []),
        subject_triggers: parseJsonSafe<string[]>(r.subject_triggers_json as string, []),
        skill_triggers: parseJsonSafe<string[]>(r.skill_triggers_json as string, []),
        environment_tags: parseJsonSafe<string[]>(r.environment_tags_json as string, []),
        career_examples: parseJsonSafe<string[]>(r.career_examples_json as string, []),
        shs_programmes: parseJsonSafe<string[]>(r.shs_programmes_json as string, []),
        subject_combinations: parseJsonSafe<string[]>(r.subject_combinations_json as string, []),
        tertiary_qualifications: parseJsonSafe<string[]>(r.tertiary_qualifications_json as string, []),
      })),
    });
  });

  router.post('/career-assessment/evaluate', (req, res) => {
    const {
      educationLevel = 'JHS / BECE',
      favoriteSubjects = [],
      interests = [],
      strengthsAbilities = [],
      talentsSkills = [],
      preferredActivities = [],
      academicInterests = [],
      workEnvironments = [],
      careerAmbitions = '',
      saveToAccount = true,
    } = req.body || {};

    const toArr = (v: unknown) =>
      Array.isArray(v)
        ? Array.from(new Set(v.map((x) => String(x).trim()).filter(Boolean))).slice(0, 30)
        : [];
    const selSubjects = toArr(favoriteSubjects);
    const selInterests = toArr(interests);
    const selStrengthsAbilities = toArr(strengthsAbilities);
    const selTalentsSkills = toArr(talentsSkills);
    const selSkills = Array.from(new Set([...selStrengthsAbilities, ...selTalentsSkills]));
    const selActivities = toArr(preferredActivities);
    const selAcademic = toArr(academicInterests);
    const selEnvs = toArr(workEnvironments);
    const rawAmbitionText =
      typeof careerAmbitions === 'string' ? careerAmbitions.trim().slice(0, 500) : '';
    const ambitionText = rawAmbitionText.toLowerCase();
    const allowedLevels = ['JHS / BECE', 'SHS / WASSCE', 'SHS Graduate / Applicant'];
    const cleanLevel =
      typeof educationLevel === 'string' && allowedLevels.includes(educationLevel.trim())
        ? educationLevel.trim()
        : 'JHS / BECE';

    if (selSubjects.length === 0 && selInterests.length === 0 && selSkills.length === 0) {
      return res.status(400).json({
        error:
          'Please select at least one favourite subject, personal interest, or strength so we can generate tailored career suggestions.',
      });
    }

    const STOP_WORDS = new Set([
      'and',
      'for',
      'with',
      'the',
      'into',
      'from',
      'your',
      'work',
      'general',
      'applied',
      'studies',
      'science',
    ]);

    const DOMAIN_SYNONYMS: Record<string, string[]> = {
      engineering: [
        'engineering',
        'building',
        'construction',
        'architecture',
        'structural',
        'prototyping',
        'spatial',
        'cad',
        'site',
        'physics',
        'technical drawing',
      ],
      health: [
        'medicine',
        'healthcare',
        'health',
        'hospital',
        'clinic',
        'nursing',
        'midwife',
        'pharmacy',
        'medical',
        'biology',
        'chemistry',
        'saving lives',
        'helping people',
        'patient',
        'diagnostic',
        'empathy',
        'care',
        'precision',
        'dietetics',
        'nutrition',
      ],
      computing: [
        'computing',
        'coding',
        'ict',
        'tech',
        'technology',
        'software',
        'cybersecurity',
        'digital',
        'algorithmic',
        'analytical',
        'problem solving',
        'data',
        'innovation',
        'network',
        'systems',
        'stem',
      ],
      business: [
        'business',
        'finance',
        'accounting',
        'economics',
        'commerce',
        'entrepreneurship',
        'enterprise',
        'financial',
        'management',
        'numbers',
        'markets',
        'bank',
        'leadership',
        'organising',
        'negotiation',
        'decision',
      ],
      agriculture: [
        'agriculture',
        'agri',
        'agronomy',
        'veterinary',
        'nature',
        'environment',
        'environmental',
        'farm',
        'forest',
        'forestry',
        'greenhouse',
        'field station',
        'sustainability',
        'food security',
        'animal',
        'crop',
        'soil',
      ],
      creative: [
        'creative',
        'art',
        'arts',
        'visual',
        'media',
        'design',
        'storytelling',
        'music',
        'literature',
        'drawing',
        'journalism',
        'broadcast',
        'film',
        'studio',
        'communication',
      ],
      law: [
        'law',
        'legal',
        'justice',
        'governance',
        'policy',
        'diplomacy',
        'government',
        'history',
        'social studies',
        'humanities',
        'debate',
        'debating',
        'writing',
        'persuasion',
        'advocacy',
        'public service',
        'education',
        'teaching',
        'classroom',
        'mentorship',
        'community',
      ],
      tvet: [
        'tvet',
        'trades',
        'craft',
        'hands-on',
        'robotics',
        'workshop',
        'repair',
        'repairing',
        'assembling',
        'practical making',
        'electricity',
        'electronics',
        'automotive',
        'hospitality',
        'culinary',
        'food',
        'nutrition',
        'vocational',
        'solar',
      ],
    };

    const tokenize = (val: string): string[] =>
      val
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

    const getDomainBuckets = (val: string): string[] => {
      const low = val.toLowerCase();
      return Object.entries(DOMAIN_SYNONYMS)
        .filter(([, terms]) => terms.some((term) => low.includes(term)))
        .map(([bucket]) => bucket);
    };

    const matchStrength = (tag: string, selectedList: string[]): number => {
      const tagLow = tag.toLowerCase();
      const tagTokens = tokenize(tag);
      const tagBuckets = getDomainBuckets(tag);
      let best = 0;

      for (const sel of selectedList) {
        const selLow = sel.toLowerCase();
        if (selLow === tagLow || selLow.includes(tagLow) || tagLow.includes(selLow)) {
          return 2;
        }
        const selTokens = tokenize(sel);
        const tokenOverlap = tagTokens.some((t) =>
          selTokens.some((s) => s === t || (s.length >= 4 && t.startsWith(s.slice(0, 4))) || (t.length >= 4 && s.startsWith(t.slice(0, 4))))
        );
        if (tokenOverlap) {
          best = Math.max(best, 1.5);
          continue;
        }

        if (tagBuckets.length > 0) {
          const selBuckets = getDomainBuckets(sel);
          if (tagBuckets.some((b) => selBuckets.includes(b))) {
            best = Math.max(best, 1);
          }
        }
      }
      return best;
    };

    const rows = db
      .prepare('SELECT * FROM career_assessment_tracks WHERE is_published = 1 ORDER BY sort_order ASC, id ASC')
      .all() as Array<Record<string, unknown>>;

    const pathwayRows = db
      .prepare('SELECT * FROM career_pathways WHERE is_published = 1 ORDER BY id ASC')
      .all() as Array<Record<string, unknown>>;

    const parsedPathways = pathwayRows.map((c) => ({
      id: Number(c.id),
      slug: String(c.slug),
      title: String(c.title),
      career_category: String(c.career_category || ''),
      secondary_categories: parseJsonSafe<string[]>(c.secondary_categories_json as string, []),
      description: String(c.description),
      responsibilities: parseJsonSafe<string[]>(c.responsibilities_json as string, []),
      required_qualifications: String(c.required_qualifications || ''),
      programmes: parseJsonSafe<string[]>(c.programmes_json as string, []),
      subjects: parseJsonSafe<string[]>(c.subjects_json as string, []),
      skills: parseJsonSafe<string[]>(c.skills_json as string, []),
      tertiary_courses: parseJsonSafe<string[]>(c.tertiary_courses_json as string, []),
      tvet_pathways: parseJsonSafe<string[]>(c.tvet_pathways_json as string, []),
      certifications: parseJsonSafe<string[]>(c.certifications_json as string, []),
      further_study: parseJsonSafe<string[]>(c.further_study_json as string, []),
      industries: parseJsonSafe<string[]>(c.industries_json as string, []),
      employment_areas: parseJsonSafe<string[]>(c.employment_areas_json as string, []),
      entrepreneurship: parseJsonSafe<string[]>(c.entrepreneurship_json as string, []),
      career_progression: parseJsonSafe<string[]>(c.career_progression_json as string, []),
    }));

    const TRACK_TO_PATHWAY_SLUGS: Record<string, string[]> = {
      'engineering-architecture': ['civil-engineer', 'renewable-energy-tech', 'automotive-mechatronics-technician'],
      'medicine-allied-health': ['medical-doctor', 'registered-nurse-midwife', 'dietitian', 'biomedical-environmental-scientist'],
      'computing-cybersecurity-ict': ['software-engineer', 'graphic-ui-designer'],
      'business-finance-entrepreneurship': ['chartered-accountant', 'agri-tech-sme-founder'],
      'agriculture-vet-environment': ['agronomist', 'biomedical-environmental-scientist', 'agri-tech-sme-founder'],
      'creative-arts-media-communication': ['graphic-ui-designer', 'educator'],
      'law-governance-education': ['lawyer', 'educator'],
      'tvet-applied-trades-hospitality': ['automotive-mechatronics-technician', 'renewable-energy-tech', 'civil-engineer', 'dietitian'],
    };

    const hasSub = (needle: string) =>
      selSubjects.some((s) => s.toLowerCase().includes(needle.toLowerCase())) ||
      selAcademic.some((s) => s.toLowerCase().includes(needle.toLowerCase()));

    const hasInterest = (needle: string) =>
      selInterests.some((s) => s.toLowerCase().includes(needle.toLowerCase()));

    const dedupe = (items: string[]): string[] =>
      Array.from(new Set(items.map((x) => x.trim()).filter(Boolean)));

    const scored = rows.map((r) => {
      const interestTags = parseJsonSafe<string[]>(r.interest_tags_json as string, []);
      const subjectTriggers = parseJsonSafe<string[]>(r.subject_triggers_json as string, []);
      const skillTriggers = parseJsonSafe<string[]>(r.skill_triggers_json as string, []);
      const envTags = parseJsonSafe<string[]>(r.environment_tags_json as string, []);
      const careerExamples = parseJsonSafe<string[]>(r.career_examples_json as string, []);
      const shsProgrammes = parseJsonSafe<string[]>(r.shs_programmes_json as string, []);
      const subjectCombinations = parseJsonSafe<string[]>(r.subject_combinations_json as string, []);
      const tertiaryQualifications = parseJsonSafe<string[]>(r.tertiary_qualifications_json as string, []);

      let score = 0;
      const matchedReasons: string[] = [];

      const subjMatches: string[] = [];
      for (const t of subjectTriggers) {
        const str = matchStrength(t, [...selSubjects, ...selAcademic]);
        if (str > 0) {
          subjMatches.push(t);
          score += Math.round(str * 2.5);
        }
      }
      if (subjMatches.length > 0) {
        matchedReasons.push(`Aligned subjects & domains: ${subjMatches.join(', ')}`);
      }

      const intMatches: string[] = [];
      for (const t of interestTags) {
        const str = matchStrength(t, [...selInterests, ...selActivities]);
        if (str > 0) {
          intMatches.push(t);
          score += Math.round(str * 2);
        }
      }
      if (intMatches.length > 0) {
        matchedReasons.push(`Matched interests & activities: ${intMatches.join(', ')}`);
      }

      const skillMatches: string[] = [];
      for (const t of skillTriggers) {
        const str = matchStrength(t, selSkills);
        if (str > 0) {
          skillMatches.push(t);
          score += Math.round(str * 2);
        }
      }
      if (skillMatches.length > 0) {
        matchedReasons.push(`Personal strengths matched: ${skillMatches.join(', ')}`);
      }

      const envMatches: string[] = [];
      for (const t of envTags) {
        const str = matchStrength(t, selEnvs);
        if (str > 0) {
          envMatches.push(t);
          score += Math.round(str * 1.5);
        }
      }
      if (envMatches.length > 0) {
        matchedReasons.push(`Work environment fit: ${envMatches.join(', ')}`);
      }

      // Specific Ghanaian subject & interest synergy boosts
      const slug = String(r.slug);
      if (slug === 'engineering-architecture' && ((hasSub('math') && hasSub('phys')) || hasInterest('engineering'))) score += 6;
      if (slug === 'medicine-allied-health' && ((hasSub('biol') && hasSub('chem')) || hasInterest('medicine'))) score += 6;
      if (slug === 'computing-cybersecurity-ict' && (hasSub('comput') || hasSub('ict') || hasInterest('coding'))) score += 6;
      if (slug === 'business-finance-entrepreneurship' && (hasSub('busi') || hasSub('econ') || hasSub('account') || hasInterest('business'))) score += 6;
      if (slug === 'agriculture-vet-environment' && (hasSub('agri') || hasInterest('agriculture'))) score += 6;
      if (slug === 'creative-arts-media-communication' && (hasSub('art') || hasSub('liter') || hasSub('music') || hasInterest('creative'))) score += 6;
      if (slug === 'law-governance-education' && (hasSub('govern') || hasSub('histor') || hasSub('liter') || hasSub('social') || hasInterest('law') || hasInterest('teaching'))) score += 6;
      if (slug === 'tvet-applied-trades-hospitality' && (hasSub('electric') || hasSub('electron') || hasSub('nutrition') || hasSub('tvet') || hasInterest('trades'))) score += 6;

      if (ambitionText) {
        const titleWords = String(r.title)
          .toLowerCase()
          .split(/\W+/)
          .filter((w) => w.length > 3);
        const exampleMatch = careerExamples.some((c) =>
          c
            .toLowerCase()
            .split(/\W+/)
            .filter((w) => w.length > 3)
            .some((w) => ambitionText.includes(w))
        );
        if (exampleMatch || titleWords.some((w) => ambitionText.includes(w))) {
          score += 4;
          matchedReasons.push('Aligned with your stated career ambition');
        }
      }

      const mappedSlugs = TRACK_TO_PATHWAY_SLUGS[slug] || [];
      let relatedPathways = parsedPathways.filter((p) => mappedSlugs.includes(p.slug));
      if (relatedPathways.length === 0) {
        relatedPathways = parsedPathways.filter((p) =>
          p.programmes.some((prog) => shsProgrammes.includes(prog))
        );
      }

      const skillsRequired = dedupe([
        ...skillTriggers,
        ...relatedPathways.flatMap((p) => p.skills),
      ]);
      const qualificationsRequired = dedupe([
        ...tertiaryQualifications,
        ...relatedPathways.flatMap((p) => p.further_study),
      ]);
      const universityCourses = dedupe([
        ...tertiaryQualifications,
        ...relatedPathways.flatMap((p) => p.tertiary_courses),
      ]);
      const employmentOptions = dedupe([
        ...relatedPathways.flatMap((p) => p.employment_areas),
        ...relatedPathways.flatMap((p) => p.entrepreneurship.map((e) => `Entrepreneurship: ${e}`)),
      ]);

      return {
        id: r.id,
        slug,
        title: String(r.title),
        score,
        why_suggested: String(r.why_suggested),
        matchedReasons,
        career_examples: careerExamples,
        shs_programmes: shsProgrammes,
        subject_combinations: subjectCombinations,
        tertiary_qualifications: tertiaryQualifications,
        university_courses: universityCourses,
        skills_required: skillsRequired,
        qualifications_required: qualificationsRequired,
        related_pathways: relatedPathways,
        progression_stages: {
          shs: dedupe([...shsProgrammes, ...subjectCombinations]),
          tertiary: universityCourses,
          qualifications: dedupe(relatedPathways.flatMap((p) => p.further_study)),
          employment: employmentOptions,
        },
      };
    });

    scored.sort((a, b) => b.score - a.score);
    const topMatches = scored.filter((m) => m.score > 0).slice(0, 4);
    const recommendations = topMatches.length > 0 ? topMatches : scored.slice(0, 3);

    const studentProfileSummary = {
      educationLevel: cleanLevel,
      preferredSubjects: selSubjects,
      identifiedInterests: selInterests,
      identifiedStrengths: selSkills,
      identifiedStrengthsAbilities: selStrengthsAbilities,
      identifiedSkillsTalents: selTalentsSkills,
      preferredActivities: selActivities,
      academicDomains: selAcademic,
      preferredWorkEnvironments: selEnvs,
      careerAmbitions: rawAmbitionText,
    };

    let savedAssessmentId: number | null = null;
    if (req.user && saveToAccount !== false) {
      const answersSnapshot = {
        favoriteSubjects: selSubjects,
        interests: selInterests,
        strengthsAbilities: selStrengthsAbilities,
        talentsSkills: selTalentsSkills,
        workEnvironments: selEnvs,
        careerAmbitions: rawAmbitionText,
      };
      const recSnapshot = recommendations.map((r) => ({
        slug: r.slug,
        title: r.title,
        score: r.score,
        shs_programmes: r.shs_programmes,
        career_examples: r.career_examples,
      }));
      const info = db
        .prepare(
          `INSERT INTO student_career_assessments (
             user_id, education_level, answers_json, profile_summary_json, recommendations_json
           ) VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          req.user.id,
          cleanLevel,
          JSON.stringify(answersSnapshot),
          JSON.stringify(studentProfileSummary),
          JSON.stringify(recSnapshot)
        );
      savedAssessmentId = Number(info.lastInsertRowid);
    }

    res.json({
      disclaimer:
        'EDUCATIONAL GUIDANCE ONLY: This assessment highlights suggested career clusters based on your stated interests and subjects. It is not a psychological test and does not guarantee admission or employment. Official admission criteria must be verified directly with each institution and GES/CSSPS.',
      privacyNotice: savedAssessmentId
        ? 'Private & Confidential: This assessment is saved exclusively to your signed-in student account so you can review past sessions privately. It is never shared with advertisers, schools, or other users.'
        : 'Privacy Protected: Your questionnaire selections and career ambitions are evaluated only in real time for your screen and are not saved to our database.',
      savedAssessmentId,
      studentProfileSummary,
      recommendations,
    });
  });

  const learningTrackLimiter = createRateLimiter(300, 15 * 60 * 1000);

  const resolveLocalLearningFileSize = (rawUrl: string): number => {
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

  const enrichLearningResource = (
    row: Record<string, unknown>
  ): Record<string, unknown> & {file_size_bytes: number; answer_guide_size_bytes: number} => {
    const storedMainSize = Number(row.file_size_bytes || 0);
    const storedGuideSize = Number(row.answer_guide_size_bytes || 0);
    const mainSize = storedMainSize > 0 ? storedMainSize : resolveLocalLearningFileSize(String(row.file_url || ''));
    const guideSize = storedGuideSize > 0 ? storedGuideSize : resolveLocalLearningFileSize(String(row.answer_guide_url || ''));
    return {
      ...row,
      file_size_bytes: mainSize,
      answer_guide_size_bytes: guideSize,
    };
  };

  // --- EDUCATIONAL LEARNING CENTRE ---
  router.get('/learning-resources', (req, res) => {
    const {category, subject, level, resource_type, exam_type, year, has_answer_guide, featured, ids, sort, q} = req.query;
    const conds: string[] = ['is_published = 1', 'copyright_confirmed = 1'];
    const params: unknown[] = [];

    if (typeof ids === 'string' && ids.trim()) {
      const parsedIds = Array.from(
        new Set(
          ids
            .split(',')
            .map((x) => Number(x.trim()))
            .filter((n) => Number.isInteger(n) && n > 0)
        )
      ).slice(0, 100);
      if (parsedIds.length === 0) {
        conds.push('1 = 0');
      } else {
        conds.push(`id IN (${parsedIds.map(() => '?').join(',')})`);
        params.push(...parsedIds);
      }
    }
    if (featured === '1' || featured === 'true') {
      conds.push('is_featured = 1');
    }
    if (typeof category === 'string' && category.trim() && category !== 'All') {
      conds.push('category = ?');
      params.push(category.trim());
    }
    if (typeof subject === 'string' && subject.trim() && subject !== 'All') {
      conds.push('subject = ?');
      params.push(subject.trim());
    }
    if (typeof level === 'string' && level.trim() && level !== 'All') {
      const lvl = level.trim();
      conds.push('(education_level = ? OR level_tag LIKE ?)');
      params.push(lvl, `%${lvl}%`);
    }
    if (typeof resource_type === 'string' && resource_type.trim() && resource_type !== 'All') {
      conds.push('resource_type = ?');
      params.push(resource_type.trim());
    }
    if (typeof exam_type === 'string' && exam_type.trim() && exam_type !== 'All') {
      conds.push('exam_type LIKE ?');
      params.push(`%${exam_type.trim()}%`);
    }
    if (typeof year === 'string' && year.trim() && year !== 'All') {
      const cleanYear = year.trim();
      if (cleanYear === 'Curriculum / General') {
        conds.push("TRIM(resource_year) = ''");
      } else {
        conds.push('resource_year = ?');
        params.push(cleanYear);
      }
    }
    if (has_answer_guide === 'true' || has_answer_guide === '1') {
      conds.push("(TRIM(answer_guide_url) != '' OR TRIM(answer_guide_body) != '')");
    }
    if (typeof q === 'string' && q.trim()) {
      const like = `%${q.trim()}%`;
      conds.push(
        '(title LIKE ? OR subject LIKE ? OR summary LIKE ? OR category LIKE ? OR level_tag LIKE ? OR exam_type LIKE ? OR resource_year LIKE ?)'
      );
      params.push(like, like, like, like, like, like, like);
    }

    let orderClause =
      "ORDER BY is_featured DESC, CASE WHEN resource_type = 'PDF' THEN 0 WHEN resource_type = 'Article' THEN 1 ELSE 2 END ASC, id DESC";
    if (sort === 'recent') {
      orderClause = 'ORDER BY datetime(created_at) DESC, id DESC';
    } else if (sort === 'popular') {
      orderClause = 'ORDER BY (view_count + download_count) DESC, download_count DESC, id DESC';
    } else if (sort === 'title_asc') {
      orderClause = 'ORDER BY title COLLATE NOCASE ASC';
    }

    const rows = (
      db
        .prepare(`SELECT * FROM learning_resources WHERE ${conds.join(' AND ')} ${orderClause}`)
        .all(...params) as Array<Record<string, unknown>>
    ).map(enrichLearningResource);

    const allPublishedRows = db
      .prepare('SELECT * FROM learning_resources WHERE is_published = 1 AND copyright_confirmed = 1')
      .all() as Array<Record<string, unknown>>;

    const subjects = Array.from(new Set(allPublishedRows.map((r) => String(r.subject || '')).filter(Boolean))).sort();
    const levels = Array.from(new Set(allPublishedRows.map((r) => String(r.education_level || '')).filter(Boolean))).sort();
    const categories = Array.from(new Set(allPublishedRows.map((r) => String(r.category || '')).filter(Boolean))).sort();
    const formats = Array.from(new Set(allPublishedRows.map((r) => String(r.resource_type || '')).filter(Boolean)));
    const examTypes = Array.from(
      new Set(allPublishedRows.map((r) => String(r.exam_type || '')).filter((v) => Boolean(v) && v !== 'General'))
    ).sort();
    const years = Array.from(
      new Set(allPublishedRows.map((r) => String(r.resource_year || '').trim()).filter(Boolean))
    ).sort((a, b) => b.localeCompare(a));

    const categoryCounts: Record<string, number> = {};
    for (const r of allPublishedRows) {
      const cat = String(r.category || '');
      if (cat) categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
    }

    const featuredRows = allPublishedRows
      .filter((r) => Number(r.is_featured) === 1)
      .sort((a, b) => Number(b.id) - Number(a.id))
      .slice(0, 6)
      .map(enrichLearningResource);

    const recentRows = [...allPublishedRows]
      .sort((a, b) => {
        const dateCmp = String(b.created_at || '').localeCompare(String(a.created_at || ''));
        return dateCmp !== 0 ? dateCmp : Number(b.id) - Number(a.id);
      })
      .slice(0, 6)
      .map(enrichLearningResource);

    const popularRows = allPublishedRows
      .filter((r) => Number(r.view_count || 0) + Number(r.download_count || 0) > 0)
      .sort((a, b) => {
        const usageA = Number(a.view_count || 0) + Number(a.download_count || 0);
        const usageB = Number(b.view_count || 0) + Number(b.download_count || 0);
        if (usageB !== usageA) return usageB - usageA;
        return Number(b.download_count || 0) - Number(a.download_count || 0);
      })
      .slice(0, 6)
      .map(enrichLearningResource);

    res.json({
      resources: rows,
      facets: {subjects, levels, categories, formats, examTypes, years},
      dashboard: {
        totalPublished: allPublishedRows.length,
        categoryCounts,
        featured: featuredRows,
        recent: recentRows,
        popular: popularRows,
      },
    });
  });

  // Record genuine preview / video / external resource open events
  router.post('/learning-resources/:id/track', learningTrackLimiter, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({error: 'Invalid learning resource ID.'});
    }
    const action = req.body?.action === 'external' ? 'external' : 'preview';
    const existing = db
      .prepare('SELECT id FROM learning_resources WHERE id = ? AND is_published = 1 AND copyright_confirmed = 1')
      .get(id) as {id: number} | undefined;
    if (!existing) {
      return res.status(404).json({error: 'Learning resource not found.'});
    }
    db.prepare('UPDATE learning_resources SET view_count = view_count + 1 WHERE id = ?').run(id);
    const updated = db
      .prepare('SELECT view_count, download_count FROM learning_resources WHERE id = ?')
      .get(id) as {view_count: number; download_count: number};
    res.json({ok: true, action, view_count: updated.view_count, download_count: updated.download_count});
  });

  // Serve or generate downloadable/previewable PDFs for published, copyright-confirmed Learning Centre resources
  router.get('/learning-resources/:id/file', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({error: 'Invalid learning resource ID.'});
    }

    const row = db
      .prepare('SELECT * FROM learning_resources WHERE id = ? AND is_published = 1 AND copyright_confirmed = 1')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) {
      return res.status(404).json({error: 'Learning resource not found.'});
    }

    const target = req.query.target === 'answer_guide' ? 'answer_guide' : 'main';
    const disposition = req.query.disposition === 'attachment' ? 'attachment' : 'inline';
    const rawUrl = String(target === 'answer_guide' ? row.answer_guide_url || '' : row.file_url || '').trim();
    const safeSlug = String(row.slug || `edutrust-resource-${id}`)
      .replace(/[^a-zA-Z0-9._-]/g, '-')
      .slice(0, 90);
    const downloadName = target === 'answer_guide' ? `${safeSlug}-marking-scheme.pdf` : `${safeSlug}.pdf`;

    const setPdfHeaders = (byteSize?: number) => {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Content-Disposition', `${disposition}; filename="${downloadName}"`);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      if (byteSize && byteSize > 0) {
        res.setHeader('Content-Length', String(byteSize));
      }
    };

    const recordUsage = (byteSize: number) => {
      if (disposition === 'attachment') {
        db.prepare('UPDATE learning_resources SET download_count = download_count + 1 WHERE id = ?').run(id);
      } else if (req.query.track === '1') {
        db.prepare('UPDATE learning_resources SET view_count = view_count + 1 WHERE id = ?').run(id);
      }
      if (byteSize > 0) {
        if (target === 'answer_guide' && Number(row.answer_guide_size_bytes || 0) === 0) {
          db.prepare('UPDATE learning_resources SET answer_guide_size_bytes = ? WHERE id = ?').run(byteSize, id);
        } else if (target === 'main' && Number(row.file_size_bytes || 0) === 0) {
          db.prepare('UPDATE learning_resources SET file_size_bytes = ? WHERE id = ?').run(byteSize, id);
        }
      }
    };

    // 1. Serve local confined file from /uploads/ or /learning-materials/ when present
    if (rawUrl.startsWith('/uploads/') || rawUrl.startsWith('/learning-materials/')) {
      const isUpload = rawUrl.startsWith('/uploads/');
      const baseDir = isUpload
        ? getUploadsDir()
        : getLearningMaterialsDir();
      const fileName = path.basename(rawUrl);
      const resolvedPath = path.resolve(baseDir, fileName);

      if (resolvedPath.startsWith(baseDir + path.sep) && fs.existsSync(resolvedPath)) {
        const fd = fs.openSync(resolvedPath, 'r');
        const head = Buffer.alloc(5);
        fs.readSync(fd, head, 0, 5, 0);
        fs.closeSync(fd);
        if (head.toString('ascii') === '%PDF-') {
          const stat = fs.statSync(resolvedPath);
          recordUsage(stat.size);
          setPdfHeaders(stat.size);
          return res.sendFile(resolvedPath);
        }
      }
    }

    // 2. Fallback: generate clean PDF on-the-fly from study notes or marking scheme text
    const bodyText = String(target === 'answer_guide' ? row.answer_guide_body || '' : row.content_body || '').trim();
    if (!bodyText) {
      return res.status(404).json({error: 'PDF file is not available for this resource.'});
    }

    const pdfBuf = buildLearningResourcePdfBuffer({
      title: String(row.title || 'EduTrust Study Resource'),
      category: String(row.category || 'Study Notes'),
      subject: String(row.subject || 'General'),
      level_tag: String(row.level_tag || 'JHS & SHS'),
      exam_type: String(row.exam_type || 'General'),
      summary: String(row.summary || ''),
      body: bodyText,
      copyright_owner: String(row.copyright_owner || 'EduTrust Ghana Academic Panel'),
      source_attribution: String(row.source_attribution || 'EduTrust Ghana Open Learning Centre'),
      license_type: String(row.license_type || 'Free for Students'),
      mode: target === 'answer_guide' ? 'answer_guide' : 'resource',
    });

    recordUsage(pdfBuf.length);
    setPdfHeaders(pdfBuf.length);
    return res.send(pdfBuf);
  });

  // --- BECE & WASSCE EXAMINATION SUPPORT CENTRE ---
  const WAEC_REGIONAL_OFFICES = [
    {
      region: 'Greater Accra (National Head Office)',
      office_name: 'WAEC Ghana National Head Office — Accra',
      location: 'Examination Loop, Ridge, Accra (Behind Ridge Hospital)',
      telephone: '+233 302 208201-9',
      digital_address: 'GA-028-4961',
      postal_address: 'P. O. Box GP 917, Accra',
      email: 'info@waecgh.org',
    },
    {
      region: 'Ashanti',
      office_name: 'WAEC Kumasi Branch Office',
      location: 'Near Kumasi Technical Institute (KTI), Kumasi',
      telephone: '0322-034452 / 0322-026064 / 0322-034453',
      digital_address: 'AK-021-2220',
    },
    {
      region: 'Eastern',
      office_name: 'WAEC Koforidua Branch Office',
      location: 'Old Estate Road, Nsukwao, Koforidua',
      telephone: '0342-020075 / 0342-020921 / 0342-020922',
      digital_address: 'EN-004-7100',
    },
    {
      region: 'Central',
      office_name: 'WAEC Cape Coast Branch Office',
      location: 'Mempeasem, Off Jukwa Road, Cape Coast',
      telephone: '0332-032878 / 0332-037086 / 0332-037085',
      digital_address: 'CC-260-5684',
    },
    {
      region: 'Western',
      office_name: 'WAEC Sekondi Branch Office',
      location: 'Adjacent to Sekondi Anglican Cathedral, Sekondi',
      telephone: '0312-046334 / 0312-046041',
      digital_address: 'WS-001-6065',
    },
    {
      region: 'Bono / Bono East / Ahafo',
      office_name: 'WAEC Sunyani Branch Office',
      location: 'Behind Ghana Legion & District Assembly Offices, Sunyani',
      telephone: '0352-024462 / 0352-027016',
      digital_address: 'BS-0022-8262',
    },
    {
      region: 'Volta / Oti',
      office_name: 'WAEC Ho Branch Office',
      location: 'Opposite Roads and Highways Offices, Ho',
      telephone: '0362-026164 / 0362-028254',
      digital_address: 'VH-0004-6862',
    },
    {
      region: 'Northern / Savannah / North East',
      office_name: 'WAEC Tamale Branch Office',
      location: 'Near GNAT Hostel, Tamale',
      telephone: '0372-022854 / 0372-023092',
      digital_address: 'NS-046-2300',
    },
    {
      region: 'Upper East',
      office_name: 'WAEC Bolgatanga Branch Office',
      location: 'SOE Residential Area (Near Catering Rest House), Bolgatanga',
      telephone: '0382-023232 / 0382-024267',
      digital_address: 'Check www.waecgh.org',
    },
    {
      region: 'Upper West',
      office_name: 'WAEC Wa Branch Office',
      location: 'Regional Administration Area, Wa',
      telephone: 'Check www.waecgh.org',
      digital_address: 'Check www.waecgh.org',
    },
  ];

  const EXAM_PRACTICE_QUESTIONS = [
    {
      id: 'bece-math-1',
      exam_type: 'BECE',
      subject: 'Core Mathematics',
      topic: 'Linear Equations & Ratio',
      question: 'Ama shares GHS 180 between Kwame and Efua in the ratio 4 : 5. How much does Efua receive?',
      options: ['GHS 80', 'GHS 90', 'GHS 100', 'GHS 120'],
      correct_index: 2,
      explanation: 'Total parts = 4 + 5 = 9. Efua’s share = (5 / 9) × 180 = 5 × 20 = GHS 100.',
    },
    {
      id: 'bece-math-2',
      exam_type: 'BECE',
      subject: 'Core Mathematics',
      topic: 'Sets & Venn Diagrams',
      question: 'If P = {2, 4, 6, 8, 10} and Q = {4, 8, 12}, what is n(P ∩ Q)?',
      options: ['1', '2', '5', '6'],
      correct_index: 1,
      explanation: 'P ∩ Q contains elements common to both sets: {4, 8}. Therefore n(P ∩ Q) = 2.',
    },
    {
      id: 'bece-eng-1',
      exam_type: 'BECE',
      subject: 'English Language',
      topic: 'Subject-Verb Agreement',
      question: 'Neither the headteacher nor the students _____ absent from morning assembly.',
      options: ['was', 'is', 'were', 'has been'],
      correct_index: 2,
      explanation: 'With "neither ... nor", the verb agrees with the nearer subject ("the students", plural), so "were" is correct.',
    },
    {
      id: 'bece-sci-1',
      exam_type: 'BECE',
      subject: 'Integrated Science',
      topic: 'Matter & Separation Techniques',
      question: 'Which separation technique is best used to obtain pure water from salty water?',
      options: ['Filtration', 'Decantation', 'Simple distillation', 'Winnowing'],
      correct_index: 2,
      explanation: 'Simple distillation evaporates water and condenses the vapour to leave dissolved salt behind, yielding pure liquid water.',
    },
    {
      id: 'bece-ict-1',
      exam_type: 'BECE',
      subject: 'Computing / ICT',
      topic: 'Number Systems',
      question: 'What is the decimal (base 10) equivalent of the binary number 1011₂?',
      options: ['9', '10', '11', '13'],
      correct_index: 2,
      explanation: '1011₂ = (1 × 8) + (0 × 4) + (1 × 2) + (1 × 1) = 8 + 0 + 2 + 1 = 11.',
    },
    {
      id: 'bece-soc-1',
      exam_type: 'BECE',
      subject: 'Social Studies',
      topic: 'Ghanaian Constitution & Governance',
      question: 'Which arm of Ghana’s government is constitutionally responsible for interpreting the 1992 Constitution?',
      options: ['The Executive', 'The Legislature', 'The Judiciary', 'The Council of State'],
      correct_index: 2,
      explanation: 'Under the 1992 Constitution of Ghana, the Judiciary (headed by the Supreme Court) interprets the Constitution and adjudicates disputes.',
    },
    {
      id: 'wassce-math-1',
      exam_type: 'WASSCE',
      subject: 'Core Mathematics',
      topic: 'Indices & Logarithms',
      question: 'Solve for x if 2^(2x − 1) = 32.',
      options: ['x = 2', 'x = 3', 'x = 4', 'x = 5'],
      correct_index: 1,
      explanation: '32 = 2⁵, so 2^(2x − 1) = 2⁵. Equating exponents gives 2x − 1 = 5 → 2x = 6 → x = 3.',
    },
    {
      id: 'wassce-emath-1',
      exam_type: 'WASSCE',
      subject: 'Elective Mathematics',
      topic: 'Differentiation & Gradient',
      question: 'Find the gradient of the curve y = 3x² − 4x + 7 at the point where x = 2.',
      options: ['4', '8', '10', '12'],
      correct_index: 1,
      explanation: 'dy/dx = 6x − 4. Evaluating at x = 2 gives 6(2) − 4 = 12 − 4 = 8.',
    },
    {
      id: 'wassce-eng-1',
      exam_type: 'WASSCE',
      subject: 'English Language',
      topic: 'Summary & Register Precision',
      question: 'In WASSCE English Paper 2 Summary Writing, what earns full content marks without deduction?',
      options: [
        'Copying whole paragraphs verbatim',
        'Writing concise, grammatically complete sentences in your own words',
        'Using informal slang abbreviations',
        'Listing phrases without finite verbs',
      ],
      correct_index: 1,
      explanation: 'WAEC summary rubrics require concise, grammatically complete sentences written in your own words without mindless lifting or incomplete phrases.',
    },
    {
      id: 'wassce-sci-1',
      exam_type: 'WASSCE',
      subject: 'Integrated Science',
      topic: 'Acids, Bases & Salts',
      question: 'Which observation occurs when blue litmus paper is dipped into dilute ethanoic acid?',
      options: [
        'It turns green',
        'It turns red',
        'It remains blue',
        'It bleaches white',
      ],
      correct_index: 1,
      explanation: 'Ethanoic acid is an acid (pH < 7), which turns moist blue litmus paper red.',
    },
    {
      id: 'wassce-ict-1',
      exam_type: 'WASSCE',
      subject: 'Computing / ICT',
      topic: 'Spreadsheets & Logic',
      question: 'Which spreadsheet formula calculates the average of cells B2 through B10 only if values exceed 50?',
      options: [
        '=COUNTIF(B2:B10, ">50")',
        '=AVERAGEIF(B2:B10, ">50")',
        '=SUM(B2:B10)/9',
        '=IF(B2>50, AVERAGE(B2:B10), 0)',
      ],
      correct_index: 1,
      explanation: '=AVERAGEIF(range, criteria) computes the arithmetic mean of cells in B2:B10 satisfying ">50".',
    },
    {
      id: 'wassce-soc-1',
      exam_type: 'WASSCE',
      subject: 'Social Studies',
      topic: 'Sustainable National Development',
      question: 'Which factor best promotes long-term youth self-reliance and reduced graduate unemployment in Ghana?',
      options: [
        'Rote memorisation without practical skills',
        'Linking TVET, entrepreneurship, and STEM competencies to industry needs',
        'Relying solely on public-sector clerical jobs',
        'Avoiding financial literacy training',
      ],
      correct_index: 1,
      explanation: 'Integrating TVET, STEM problem-solving, and entrepreneurship equips graduates to create value and meet real industry demands.',
    },
  ];

  router.get('/exam-support', (req, res) => {
    const examTypeFilter = typeof req.query.exam_type === 'string' ? req.query.exam_type.trim().toUpperCase() : '';

    const scheduleRows =
      examTypeFilter === 'BECE' || examTypeFilter === 'WASSCE'
        ? (db
            .prepare(
              `SELECT * FROM exam_schedules WHERE is_published = 1 AND exam_type = ? ORDER BY candidate_category ASC, id ASC`
            )
            .all(examTypeFilter) as Array<Record<string, unknown>>)
        : (db
            .prepare(`SELECT * FROM exam_schedules WHERE is_published = 1 ORDER BY exam_type ASC, candidate_category ASC, id ASC`)
            .all() as Array<Record<string, unknown>>);

    const schedules = scheduleRows.map((row) => ({
      id: Number(row.id),
      exam_type: row.exam_type,
      candidate_category: row.candidate_category,
      sitting_label: row.sitting_label,
      academic_year: row.academic_year,
      start_date: row.start_date,
      end_date: row.end_date,
      is_date_verified: Number(row.is_date_verified || 0),
      timetable_status: row.timetable_status,
      timetable_pdf_url: row.timetable_pdf_url,
      official_source_url: row.official_source_url,
      registration_window: row.registration_window,
      registration_guidance: row.registration_guidance,
      papers: parseJsonSafe<Array<Record<string, unknown>>>(row.papers_json as string, []),
      issuing_authority: String(row.issuing_authority || '').trim() || 'WAEC Ghana',
      published_at: String(row.published_at || '').trim() || String(row.updated_at || '').slice(0, 10),
      source_attribution: row.source_attribution,
      is_published: Number(row.is_published || 0),
      updated_at: row.updated_at,
    }));

    const resourceCond =
      examTypeFilter === 'BECE'
        ? "(exam_type LIKE '%BECE%' OR category = 'Examination Preparation')"
        : examTypeFilter === 'WASSCE'
        ? "(exam_type LIKE '%WASSCE%' OR category = 'Examination Preparation')"
        : "(exam_type LIKE '%BECE%' OR exam_type LIKE '%WASSCE%' OR category = 'Examination Preparation')";

    const resources = (
      db
        .prepare(
          `SELECT * FROM learning_resources
           WHERE is_published = 1 AND copyright_confirmed = 1 AND ${resourceCond}
           ORDER BY is_featured DESC, CASE WHEN category = 'Past Questions' THEN 0 WHEN resource_type = 'PDF' THEN 1 ELSE 2 END, id ASC`
        )
        .all() as Array<Record<string, unknown>>
    ).map(enrichLearningResource);

    const facets = {
      subjects: Array.from(new Set(resources.map((r) => String(r.subject || '').trim()).filter(Boolean))).sort(),
      levels: Array.from(new Set(resources.map((r) => String(r.education_level || '').trim()).filter(Boolean))).sort(),
      years: Array.from(new Set(resources.map((r) => String(r.resource_year || '').trim()).filter(Boolean))).sort((a, b) =>
        b.localeCompare(a)
      ),
      formats: Array.from(new Set(resources.map((r) => String(r.resource_type || '').trim()).filter(Boolean))),
      examTypes: Array.from(new Set(resources.map((r) => String(r.exam_type || '').trim()).filter(Boolean))).sort(),
    };

    const announcements = db
      .prepare(
        `SELECT id, title, category, summary, action_label, action_target, external_url, source_attribution, is_published, published_at
         FROM platform_announcements
         WHERE is_published = 1
           AND (
             category = 'Examinations'
             OR LOWER(action_target) LIKE 'results%'
             OR UPPER(title) LIKE '%BECE%'
             OR UPPER(title) LIKE '%WASSCE%'
             OR UPPER(title) LIKE '%WAEC%'
           )
         ORDER BY published_at DESC, id DESC
         LIMIT 20`
      )
      .all();

    const practiceQuestions =
      examTypeFilter === 'BECE' || examTypeFilter === 'WASSCE'
        ? EXAM_PRACTICE_QUESTIONS.filter((q) => q.exam_type === examTypeFilter)
        : EXAM_PRACTICE_QUESTIONS;

    const settingsRows = db.prepare('SELECT key, value FROM app_settings').all() as {key: string; value: string}[];
    const settings = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));
    const supportInfo = buildSupportInfo(settings);
    const examSettings = {
      waec_direct_url:
        sanitizeExternalUrl(supportInfo.waec_direct_url, false, false) || DEFAULT_SUPPORT_INFO.waec_direct_url,
      waec_eresults_url:
        sanitizeExternalUrl(supportInfo.waec_eresults_url, false, false) || DEFAULT_SUPPORT_INFO.waec_eresults_url,
      waec_portal_url:
        sanitizeExternalUrl(supportInfo.waec_portal_url, false, false) || DEFAULT_SUPPORT_INFO.waec_portal_url,
      cssps_portal_url:
        sanitizeExternalUrl(supportInfo.cssps_portal_url, false, false) || DEFAULT_SUPPORT_INFO.cssps_portal_url,
      exam_guidance_notice: supportInfo.exam_guidance_notice,
      bece_guidance_note: supportInfo.bece_guidance_note,
      wassce_guidance_note: supportInfo.wassce_guidance_note,
    };

    res.json({
      schedules,
      resources,
      facets,
      announcements,
      regionalOffices: WAEC_REGIONAL_OFFICES,
      practiceQuestions,
      examSettings,
    });
  });

  // --- SCHOLARSHIPS & EDUCATIONAL OPPORTUNITIES ---
  const classifyOpportunityDeadline = (deadlineRaw: unknown, today: string, openingDateRaw?: unknown) => {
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
        days_until_open: null as number | null,
      };
    }

    if (hasValidOpening && openingDate > today) {
      const daysUntilOpen = Math.round(
        (Date.parse(`${openingDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000
      );
      return {
        deadline_status: 'Opening Soon' as const,
        is_expired: false,
        days_remaining: daysRemaining,
        days_until_open: daysUntilOpen,
      };
    }

    if (daysRemaining !== null && daysRemaining <= 30) {
      return {
        deadline_status: 'Closing Soon' as const,
        is_expired: false,
        days_remaining: daysRemaining,
        days_until_open: null as number | null,
      };
    }

    return {
      deadline_status: 'Open' as const,
      is_expired: false,
      days_remaining: daysRemaining,
      days_until_open: null as number | null,
    };
  };

  const matchesScholarshipCategory = (row: Record<string, unknown>, targetCategory: string): boolean => {
    const storedCategory = String(row.scholarship_category || '').trim();
    if (storedCategory === targetCategory) return true;

    const title = String(row.title || '').toLowerCase();
    const provider = String(row.provider || '').toLowerCase();
    const oppType = String(row.opportunity_type || '');
    const level = String(row.education_level || '').toLowerCase();
    const loc = String(row.location_scope || '');
    const subj = String(row.subject_focus || '').toLowerCase();

    switch (targetCategory) {
      case 'Ghanaian Government Scholarships':
        return (
          provider.includes('ghana scholarships') ||
          provider.includes('getfund') ||
          provider.includes('government of ghana')
        );
      case 'International Scholarships':
        return (
          (loc === 'International' || loc === 'Local & International' || oppType === 'Study Abroad') &&
          ['Scholarship', 'Study Abroad', 'Bursary'].includes(oppType)
        );
      case 'University Scholarships':
        return (
          title.includes('university') ||
          title.includes('tertiary') ||
          title.includes('knust') ||
          provider.includes('university') ||
          provider.includes('knust')
        );
      case 'Undergraduate Scholarships':
        return level.includes('undergraduate') && ['Scholarship', 'Bursary'].includes(oppType);
      case 'Postgraduate Scholarships':
        return level.includes('postgraduate') && ['Scholarship', 'Study Abroad', 'Bursary'].includes(oppType);
      case 'TVET and Vocational Scholarships':
        return level.includes('tvet') || level.includes('vocational') || subj.includes('vocational');
      case 'STEM Scholarships':
        return subj.includes('stem') || title.includes('stem') || title.includes('science & maths');
      case 'Educational Grants and Financial Aid':
        return ['Grant', 'Bursary'].includes(oppType);
      case 'Internships and Graduate Programmes':
        return ['Internship', 'Apprenticeship', 'Educational Programme', 'Career Fair', 'Professional Training'].includes(
          oppType
        );
      case 'Competitions and Educational Awards':
        return ['Educational Competition', 'Educational Event'].includes(oppType);
      default:
        return false;
    }
  };

  router.get('/opportunities', (req, res) => {
    const {
      opportunity_type,
      scholarship_category,
      funding_type,
      education_level,
      location_scope,
      country_region,
      subject_focus,
      deadline_status,
      closing_before,
      featured,
      ids,
      sort,
      q,
      include_expired,
    } = req.query;
    const today = getAccraNow().date;
    const conds: string[] = ['is_published = 1', 'is_archived = 0'];
    const params: unknown[] = [];

    if (typeof ids === 'string' && ids.trim()) {
      const parsedIds = Array.from(
        new Set(
          ids
            .split(',')
            .map((x) => Number(x.trim()))
            .filter((n) => Number.isInteger(n) && n > 0)
        )
      ).slice(0, 150);
      if (parsedIds.length === 0) {
        conds.push('1 = 0');
      } else {
        conds.push(`id IN (${parsedIds.map(() => '?').join(',')})`);
        params.push(...parsedIds);
      }
    }

    if (featured === '1' || featured === 'true') {
      conds.push('is_featured = 1');
    }

    if (typeof opportunity_type === 'string' && opportunity_type.trim() && opportunity_type !== 'All') {
      conds.push('opportunity_type = ?');
      params.push(opportunity_type.trim());
    }

    if (typeof funding_type === 'string' && funding_type.trim() && funding_type !== 'All') {
      conds.push('funding_type = ?');
      params.push(funding_type.trim());
    }

    if (typeof education_level === 'string' && education_level.trim() && education_level !== 'All') {
      const lvl = education_level.trim();
      if (lvl === 'SHS / Pre-Tertiary') {
        conds.push("(education_level LIKE '%SHS%' OR education_level LIKE '%Pre-Tertiary%' OR education_level = 'All Levels')");
      } else if (lvl === 'Vocational / TVET') {
        conds.push("(education_level LIKE '%Vocational%' OR education_level LIKE '%TVET%' OR education_level = 'All Levels')");
      } else if (lvl === 'Undergraduate') {
        conds.push("(education_level LIKE '%Undergraduate%' OR education_level = 'All Levels')");
      } else if (lvl === 'Postgraduate') {
        conds.push("(education_level LIKE '%Postgraduate%' OR education_level LIKE '%Graduate%' OR education_level = 'All Levels')");
      } else {
        conds.push("(education_level = ? OR education_level = 'All Levels')");
        params.push(lvl);
      }
    }

    if (typeof location_scope === 'string' && location_scope.trim() && location_scope !== 'All') {
      const loc = location_scope.trim();
      if (loc === 'Local (Ghana)') {
        conds.push("location_scope IN ('Local (Ghana)', 'Local & International')");
      } else if (loc === 'International') {
        conds.push("location_scope IN ('International', 'Local & International')");
      } else {
        conds.push('location_scope = ?');
        params.push(loc);
      }
    }

    if (typeof country_region === 'string' && country_region.trim() && country_region !== 'All') {
      conds.push('country_region = ?');
      params.push(country_region.trim());
    }

    if (typeof subject_focus === 'string' && subject_focus.trim() && subject_focus !== 'All') {
      const subj = subject_focus.trim();
      conds.push('(subject_focus = ? OR subject_focus LIKE ?)');
      params.push(subj, `%${subj}%`);
    }

    if (typeof closing_before === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(closing_before.trim())) {
      conds.push("deadline != '' AND deadline >= ? AND deadline <= ?");
      params.push(today, closing_before.trim());
    }

    if (typeof q === 'string' && q.trim()) {
      const like = `%${q.trim()}%`;
      conds.push(
        '(title LIKE ? OR provider LIKE ? OR description LIKE ? OR benefits LIKE ? OR eligibility LIKE ? OR requirements LIKE ? OR country_region LIKE ? OR subject_focus LIKE ? OR scholarship_category LIKE ? OR funding_type LIKE ?)'
      );
      params.push(like, like, like, like, like, like, like, like, like, like);
    }

    if (include_expired === 'false') {
      conds.push("(deadline = '' OR deadline >= ?)");
      params.push(today);
    }

    let orderClause = `ORDER BY
      CASE
        WHEN deadline != '' AND deadline < ? THEN 2
        WHEN deadline != '' AND deadline >= ? THEN 0
        ELSE 1
      END ASC,
      is_featured DESC,
      CASE WHEN deadline != '' AND deadline >= ? THEN deadline END ASC,
      CASE WHEN deadline != '' AND deadline < ? THEN deadline END DESC,
      id DESC`;
    let orderParams: unknown[] = [today, today, today, today];

    if (sort === 'recent') {
      orderClause = 'ORDER BY datetime(created_at) DESC, id DESC';
      orderParams = [];
    } else if (sort === 'deadline') {
      orderClause = `ORDER BY
        CASE WHEN deadline != '' AND deadline >= ? THEN 0 WHEN deadline = '' THEN 1 ELSE 2 END ASC,
        CASE WHEN deadline != '' AND deadline >= ? THEN deadline END ASC,
        id DESC`;
      orderParams = [today, today];
    } else if (sort === 'popular') {
      orderClause = 'ORDER BY (view_count + click_count) DESC, click_count DESC, is_featured DESC, id DESC';
      orderParams = [];
    } else if (sort === 'title_asc') {
      orderClause = 'ORDER BY title COLLATE NOCASE ASC';
      orderParams = [];
    }

    const rows = db
      .prepare(`SELECT * FROM opportunities WHERE ${conds.join(' AND ')} ${orderClause}`)
      .all(...params, ...orderParams) as Array<Record<string, unknown>>;

    const enriched = rows
      .map((r) => ({
        ...r,
        ...classifyOpportunityDeadline(r.deadline, today, r.opening_date),
      }))
      .filter((r) => {
        if (typeof scholarship_category === 'string' && scholarship_category.trim() && scholarship_category !== 'All') {
          if (!matchesScholarshipCategory(r, scholarship_category.trim())) return false;
        }
        if (typeof deadline_status === 'string' && deadline_status.trim() && deadline_status !== 'All') {
          return r.deadline_status === deadline_status.trim();
        }
        return true;
      });

    const allPublishedRows = db
      .prepare('SELECT * FROM opportunities WHERE is_published = 1 AND is_archived = 0')
      .all() as Array<Record<string, unknown>>;

    let openCount = 0;
    let closingSoonCount = 0;
    let openingSoonCount = 0;
    let closedCount = 0;
    const typeSet = new Set<string>();
    const levelSet = new Set<string>();
    const locSet = new Set<string>();
    const countrySet = new Set<string>();
    const subjSet = new Set<string>();
    const fundingSet = new Set<string>();

    const categoryCounts: Record<string, number> = {};
    for (const cat of SCHOLARSHIP_CATEGORIES) {
      categoryCounts[cat] = 0;
    }

    const enrichedAll = allPublishedRows.map((item) => {
      const cls = classifyOpportunityDeadline(item.deadline, today, item.opening_date);
      if (cls.deadline_status === 'Closing Soon') closingSoonCount += 1;
      else if (cls.deadline_status === 'Opening Soon') openingSoonCount += 1;
      else if (cls.deadline_status === 'Closed') closedCount += 1;
      else openCount += 1;

      if (item.opportunity_type) typeSet.add(String(item.opportunity_type));
      if (item.education_level) levelSet.add(String(item.education_level));
      if (item.location_scope) locSet.add(String(item.location_scope));
      if (item.country_region) countrySet.add(String(item.country_region));
      if (item.subject_focus) subjSet.add(String(item.subject_focus));
      if (item.funding_type) fundingSet.add(String(item.funding_type));

      for (const cat of SCHOLARSHIP_CATEGORIES) {
        if (matchesScholarshipCategory(item, cat)) {
          categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
        }
      }

      return {...item, ...cls};
    });

    const featuredRows = enrichedAll
      .filter((r) => Number((r as Record<string, unknown>).is_featured) === 1 && !r.is_expired)
      .sort((a, b) => Number((b as Record<string, unknown>).id) - Number((a as Record<string, unknown>).id))
      .slice(0, 6);

    const recentRows = [...enrichedAll]
      .filter((r) => !r.is_expired)
      .sort((a, b) => {
        const dc = String((b as Record<string, unknown>).created_at || '').localeCompare(
          String((a as Record<string, unknown>).created_at || '')
        );
        return dc !== 0 ? dc : Number((b as Record<string, unknown>).id) - Number((a as Record<string, unknown>).id);
      })
      .slice(0, 6);

    const upcomingDeadlineRows = enrichedAll
      .filter((r) => !r.is_expired && typeof (r as Record<string, unknown>).deadline === 'string' && String((r as Record<string, unknown>).deadline).trim() !== '')
      .sort((a, b) =>
        String((a as Record<string, unknown>).deadline).localeCompare(String((b as Record<string, unknown>).deadline))
      )
      .slice(0, 6);

    const popularRows = enrichedAll
      .filter(
        (r) =>
          !r.is_expired &&
          Number((r as Record<string, unknown>).view_count || 0) + Number((r as Record<string, unknown>).click_count || 0) > 0
      )
      .sort((a, b) => {
        const usageA =
          Number((a as Record<string, unknown>).view_count || 0) + Number((a as Record<string, unknown>).click_count || 0);
        const usageB =
          Number((b as Record<string, unknown>).view_count || 0) + Number((b as Record<string, unknown>).click_count || 0);
        if (usageB !== usageA) return usageB - usageA;
        return Number((b as Record<string, unknown>).click_count || 0) - Number((a as Record<string, unknown>).click_count || 0);
      })
      .slice(0, 6);

    res.json({
      today,
      opportunities: enriched,
      counts: {
        total: allPublishedRows.length,
        open: openCount,
        closingSoon: closingSoonCount,
        openingSoon: openingSoonCount,
        closed: closedCount,
      },
      facets: {
        types: Array.from(typeSet).sort(),
        categories: [...SCHOLARSHIP_CATEGORIES],
        educationLevels: Array.from(levelSet).sort(),
        locationScopes: Array.from(locSet).sort(),
        countries: Array.from(countrySet).sort(),
        subjects: Array.from(subjSet).sort(),
        fundingTypes: Array.from(fundingSet).sort(),
      },
      dashboard: {
        totalPublished: allPublishedRows.length,
        categoryCounts,
        featured: featuredRows,
        recent: recentRows,
        upcomingDeadlines: upcomingDeadlineRows,
        popular: popularRows,
      },
    });
  });

  // Record genuine opportunity detail views and official application link clicks
  router.post('/opportunities/:id/track', adEventLimiter, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({error: 'Invalid opportunity ID.'});
    }
    const action = req.body?.action === 'apply_click' ? 'apply_click' : 'view';
    const existing = db
      .prepare('SELECT id FROM opportunities WHERE id = ? AND is_published = 1 AND is_archived = 0')
      .get(id) as {id: number} | undefined;
    if (!existing) {
      return res.status(404).json({error: 'Opportunity not found.'});
    }
    if (action === 'apply_click') {
      db.prepare('UPDATE opportunities SET click_count = click_count + 1 WHERE id = ?').run(id);
    } else {
      db.prepare('UPDATE opportunities SET view_count = view_count + 1 WHERE id = ?').run(id);
    }
    const updated = db
      .prepare('SELECT view_count, click_count FROM opportunities WHERE id = ?')
      .get(id) as {view_count: number; click_count: number};
    res.json({ok: true, action, view_count: updated.view_count, click_count: updated.click_count});
  });

  // --- AUTHENTICATED STUDENT OPPORTUNITY SAVING, APPLICATION TRACKING & DEADLINE ALERTS ---
  const buildStudentOpportunityNotifications = (userId: number, today: string) => {
    const trackedRows = db
      .prepare(
        `SELECT o.id, o.title, o.provider, o.deadline, o.opening_date,
                COALESCE(t.status, '') AS tracking_status,
                CASE WHEN s.id IS NOT NULL THEN 1 ELSE 0 END AS is_saved
         FROM opportunities o
         LEFT JOIN student_saved_items s
           ON s.item_type = 'opportunity' AND s.item_id = o.id AND s.user_id = ?
         LEFT JOIN student_opportunity_tracking t
           ON t.opportunity_id = o.id AND t.user_id = ?
         WHERE o.is_published = 1 AND o.is_archived = 0 AND o.deadline != ''
           AND (s.id IS NOT NULL OR t.id IS NOT NULL)
         ORDER BY o.deadline ASC`
      )
      .all(userId, userId) as Array<{
      id: number;
      title: string;
      provider: string;
      deadline: string;
      opening_date: string;
      tracking_status: string;
      is_saved: number;
    }>;

    const readRows = db
      .prepare("SELECT notification_key FROM student_notification_reads WHERE user_id = ? AND notification_key LIKE 'opp_deadline_%'")
      .all(userId) as Array<{notification_key: string}>;
    const readKeys = new Set(readRows.map((r) => r.notification_key));

    const alerts: Array<{
      key: string;
      opportunity_id: number;
      title: string;
      provider: string;
      deadline: string;
      deadline_status: 'Open' | 'Closing Soon' | 'Opening Soon' | 'Closed';
      days_remaining: number | null;
      tracking_status: 'Saved' | 'Interested' | 'Applied';
      is_read: boolean;
    }> = [];

    for (const row of trackedRows) {
      const cls = classifyOpportunityDeadline(row.deadline, today, row.opening_date);
      if (cls.deadline_status === 'Closing Soon') {
        const key = `opp_deadline_${row.id}_${row.deadline}`;
        const trackingLabel =
          row.tracking_status === 'Applied'
            ? 'Applied'
            : row.tracking_status === 'Interested'
              ? 'Interested'
              : 'Saved';
        alerts.push({
          key,
          opportunity_id: row.id,
          title: row.title,
          provider: row.provider,
          deadline: row.deadline,
          deadline_status: cls.deadline_status,
          days_remaining: cls.days_remaining,
          tracking_status: trackingLabel,
          is_read: readKeys.has(key),
        });
      }
    }
    return alerts;
  };

  router.get('/student/opportunities/state', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const today = getAccraNow().date;

    const savedRows = db
      .prepare(
        `SELECT s.item_id
         FROM student_saved_items s
         JOIN opportunities o ON o.id = s.item_id
         WHERE s.user_id = ? AND s.item_type = 'opportunity' AND o.is_published = 1 AND o.is_archived = 0
         ORDER BY s.created_at DESC`
      )
      .all(userId) as Array<{item_id: number}>;

    const trackRows = db
      .prepare(
        `SELECT t.opportunity_id, t.status, t.updated_at
         FROM student_opportunity_tracking t
         JOIN opportunities o ON o.id = t.opportunity_id
         WHERE t.user_id = ? AND o.is_published = 1 AND o.is_archived = 0`
      )
      .all(userId) as Array<{opportunity_id: number; status: 'Interested' | 'Applied'; updated_at: string}>;

    const tracking: Record<number, {status: 'Interested' | 'Applied'; updated_at: string}> = {};
    for (const row of trackRows) {
      tracking[row.opportunity_id] = {status: row.status, updated_at: row.updated_at};
    }

    const notifications = buildStudentOpportunityNotifications(userId, today);
    res.json({
      savedIds: savedRows.map((r) => r.item_id),
      tracking,
      notifications,
    });
  });

  router.post('/student/opportunities/:id/save', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({error: 'Invalid opportunity ID.'});
    }
    const existingOpp = db
      .prepare('SELECT id FROM opportunities WHERE id = ? AND is_published = 1 AND is_archived = 0')
      .get(id);
    if (!existingOpp) {
      return res.status(404).json({error: 'Opportunity not found.'});
    }

    const currentlySaved = db
      .prepare("SELECT id FROM student_saved_items WHERE user_id = ? AND item_type = 'opportunity' AND item_id = ?")
      .get(userId, id);

    const desiredSaved = typeof req.body?.saved === 'boolean' ? req.body.saved : !currentlySaved;
    if (desiredSaved) {
      db.prepare(
        "INSERT OR IGNORE INTO student_saved_items (user_id, item_type, item_id) VALUES (?, 'opportunity', ?)"
      ).run(userId, id);
    } else {
      db.prepare(
        "DELETE FROM student_saved_items WHERE user_id = ? AND item_type = 'opportunity' AND item_id = ?"
      ).run(userId, id);
    }

    const savedRows = db
      .prepare("SELECT item_id FROM student_saved_items WHERE user_id = ? AND item_type = 'opportunity'")
      .all(userId) as Array<{item_id: number}>;

    res.json({
      ok: true,
      saved: desiredSaved,
      savedIds: savedRows.map((r) => r.item_id),
      notifications: buildStudentOpportunityNotifications(userId, getAccraNow().date),
    });
  });

  router.put('/student/opportunities/:id/tracking', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({error: 'Invalid opportunity ID.'});
    }
    const existingOpp = db
      .prepare('SELECT id FROM opportunities WHERE id = ? AND is_published = 1 AND is_archived = 0')
      .get(id);
    if (!existingOpp) {
      return res.status(404).json({error: 'Opportunity not found.'});
    }

    const status = req.body?.status;
    if (status === null || status === '' || status === 'Clear') {
      db.prepare('DELETE FROM student_opportunity_tracking WHERE user_id = ? AND opportunity_id = ?').run(userId, id);
    } else if (status === 'Interested' || status === 'Applied') {
      db.prepare(
        `INSERT INTO student_opportunity_tracking (user_id, opportunity_id, status, updated_at)
         VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(user_id, opportunity_id) DO UPDATE SET status = excluded.status, updated_at = datetime('now')`
      ).run(userId, id, status);
    } else {
      return res.status(400).json({error: 'Status must be Interested, Applied, or null.'});
    }

    const trackRows = db
      .prepare('SELECT opportunity_id, status, updated_at FROM student_opportunity_tracking WHERE user_id = ?')
      .all(userId) as Array<{opportunity_id: number; status: 'Interested' | 'Applied'; updated_at: string}>;

    const tracking: Record<number, {status: 'Interested' | 'Applied'; updated_at: string}> = {};
    for (const row of trackRows) {
      tracking[row.opportunity_id] = {status: row.status, updated_at: row.updated_at};
    }

    res.json({
      ok: true,
      tracking,
      notifications: buildStudentOpportunityNotifications(userId, getAccraNow().date),
    });
  });

  router.post('/student/notifications/read', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const keysRaw = Array.isArray(req.body?.keys)
      ? req.body.keys
      : typeof req.body?.key === 'string'
        ? [req.body.key]
        : [];
    const cleanKeys = keysRaw
      .map((k: unknown) => String(k || '').trim())
      .filter(
        (k: string) =>
          (k.startsWith('opp_deadline_') ||
            k.startsWith('counsel_booking_') ||
            k.startsWith('exam_notice_')) &&
          k.length <= 120
      )
      .slice(0, 100);

    const stmt = db.prepare(
      'INSERT OR IGNORE INTO student_notification_reads (user_id, notification_key) VALUES (?, ?)'
    );
    for (const k of cleanKeys) {
      stmt.run(userId, k);
    }
    res.json({ok: true, readKeys: cleanKeys});
  });

  // --- PRIVATE AUTHENTICATED STUDENT EXAM SUPPORT & REVISION ENDPOINTS ---
  const buildStudentExamNotifications = (userId: number) => {
    const readRows = db
      .prepare("SELECT notification_key FROM student_notification_reads WHERE user_id = ? AND notification_key LIKE 'exam_notice_%'")
      .all(userId) as Array<{notification_key: string}>;
    const readSet = new Set(readRows.map((r) => r.notification_key));

    const examAnnouncements = db
      .prepare(
        `SELECT id, title, category, summary, action_target, external_url, source_attribution, published_at
         FROM platform_announcements
         WHERE is_published = 1
           AND (
             category = 'Examinations'
             OR LOWER(action_target) LIKE 'results%'
             OR UPPER(title) LIKE '%BECE%'
             OR UPPER(title) LIKE '%WASSCE%'
             OR UPPER(title) LIKE '%WAEC%'
           )
         ORDER BY published_at DESC, id DESC
         LIMIT 15`
      )
      .all() as Array<Record<string, unknown>>;

    const verifiedSchedules = db
      .prepare(
        `SELECT id, exam_type, candidate_category, sitting_label, start_date, timetable_status, official_source_url, issuing_authority, published_at, updated_at
         FROM exam_schedules
         WHERE is_published = 1 AND is_date_verified = 1 AND TRIM(start_date) != ''
         ORDER BY start_date ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const items: Array<{
      key: string;
      kind: 'announcement' | 'schedule';
      title: string;
      message: string;
      issuing_authority: string;
      published_at: string;
      action_target: string;
      external_url: string;
      is_read: boolean;
    }> = [];

    for (const sched of verifiedSchedules) {
      const key = `exam_notice_sched_${sched.id}_${sched.start_date}`;
      items.push({
        key,
        kind: 'schedule',
        title: `${sched.exam_type} (${sched.candidate_category}): ${sched.sitting_label}`,
        message: `${sched.timetable_status} — Verified start date: ${sched.start_date}`,
        issuing_authority: String(sched.issuing_authority || 'WAEC Ghana'),
        published_at: String(sched.published_at || '').trim() || String(sched.updated_at || '').slice(0, 10),
        action_target: sched.exam_type === 'WASSCE' ? 'results-wassce' : 'results-bece',
        external_url: sanitizeExternalUrl(String(sched.official_source_url || ''), false, false),
        is_read: readSet.has(key),
      });
    }

    for (const ann of examAnnouncements) {
      const key = `exam_notice_ann_${ann.id}`;
      items.push({
        key,
        kind: 'announcement',
        title: String(ann.title || ''),
        message: String(ann.summary || ''),
        issuing_authority: String(ann.source_attribution || 'EduTrust Ghana Editorial Notice'),
        published_at: String(ann.published_at || '').slice(0, 10),
        action_target: String(ann.action_target || 'results-checker'),
        external_url: sanitizeExternalUrl(String(ann.external_url || ''), false, false),
        is_read: readSet.has(key),
      });
    }

    return {items, readKeys: Array.from(readSet)};
  };

  router.get('/student/exam-support/state', requireAuth, (req, res) => {
    const userId = req.user!.id;

    const savedRows = db
      .prepare(
        `SELECT s.item_id
         FROM student_saved_items s
         JOIN learning_resources lr ON lr.id = s.item_id
         WHERE s.user_id = ? AND s.item_type = 'learning_resource' AND lr.is_published = 1 AND lr.copyright_confirmed = 1
         ORDER BY s.created_at DESC`
      )
      .all(userId) as Array<{item_id: number}>;

    const recentRows = db
      .prepare(
        `SELECT item_id, title, subtitle, viewed_at
         FROM student_recent_views
         WHERE user_id = ? AND item_type = 'learning_resource' AND item_id IS NOT NULL
         ORDER BY viewed_at DESC, id DESC
         LIMIT 12`
      )
      .all(userId) as Array<{item_id: number; title: string; subtitle: string; viewed_at: string}>;

    const progressRow = db
      .prepare('SELECT completed_tasks_json, practice_results_json FROM student_exam_progress WHERE user_id = ?')
      .get(userId) as {completed_tasks_json: string; practice_results_json: string} | undefined;

    const completedTasks = progressRow
      ? parseJsonSafe<string[]>(progressRow.completed_tasks_json, []).filter((x) => typeof x === 'string')
      : [];
    const practiceResults = progressRow
      ? parseJsonSafe<Record<string, {chosen: number; checked: boolean}>>(progressRow.practice_results_json, {})
      : {};

    const notifInfo = buildStudentExamNotifications(userId);

    res.json({
      savedResourceIds: savedRows.map((r) => Number(r.item_id)),
      recentResourceViews: recentRows,
      completedTasks,
      practiceResults,
      readNotificationKeys: notifInfo.readKeys,
      examNotifications: notifInfo.items,
    });
  });

  router.post('/student/learning/:id/save', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({error: 'Invalid learning resource ID.'});
    }
    const existing = db
      .prepare('SELECT id FROM learning_resources WHERE id = ? AND is_published = 1 AND copyright_confirmed = 1')
      .get(id);
    if (!existing) {
      return res.status(404).json({error: 'Learning resource not found.'});
    }

    const currentlySaved = db
      .prepare("SELECT id FROM student_saved_items WHERE user_id = ? AND item_type = 'learning_resource' AND item_id = ?")
      .get(userId, id);

    const desiredSaved = typeof req.body?.saved === 'boolean' ? req.body.saved : !currentlySaved;
    if (desiredSaved) {
      db.prepare(
        "INSERT OR IGNORE INTO student_saved_items (user_id, item_type, item_id) VALUES (?, 'learning_resource', ?)"
      ).run(userId, id);
    } else {
      db.prepare(
        "DELETE FROM student_saved_items WHERE user_id = ? AND item_type = 'learning_resource' AND item_id = ?"
      ).run(userId, id);
    }

    const savedRows = db
      .prepare(
        `SELECT s.item_id
         FROM student_saved_items s
         JOIN learning_resources lr ON lr.id = s.item_id
         WHERE s.user_id = ? AND s.item_type = 'learning_resource' AND lr.is_published = 1 AND lr.copyright_confirmed = 1
         ORDER BY s.created_at DESC`
      )
      .all(userId) as Array<{item_id: number}>;

    res.json({
      ok: true,
      saved: desiredSaved,
      savedIds: savedRows.map((r) => Number(r.item_id)),
    });
  });

  router.post('/student/learning/:id/view', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({error: 'Invalid learning resource ID.'});
    }
    const resource = db
      .prepare(
        'SELECT id, title, subject, exam_type, resource_type FROM learning_resources WHERE id = ? AND is_published = 1 AND copyright_confirmed = 1'
      )
      .get(id) as
      | {id: number; title: string; subject: string; exam_type: string; resource_type: string}
      | undefined;
    if (!resource) {
      return res.status(404).json({error: 'Learning resource not found.'});
    }

    const itemKey = `learning_resource_${id}`;
    const subtitle = [resource.exam_type, resource.subject, resource.resource_type].filter(Boolean).join(' · ');
    db.prepare(
      `INSERT INTO student_recent_views (user_id, item_type, item_id, item_key, title, subtitle, section_target, viewed_at)
       VALUES (?, 'learning_resource', ?, ?, ?, ?, 'results-checker', datetime('now'))
       ON CONFLICT(user_id, item_key) DO UPDATE SET
         title = excluded.title,
         subtitle = excluded.subtitle,
         viewed_at = datetime('now')`
    ).run(userId, id, itemKey, resource.title, subtitle);

    const recentRows = db
      .prepare(
        `SELECT item_id, title, subtitle, viewed_at
         FROM student_recent_views
         WHERE user_id = ? AND item_type = 'learning_resource' AND item_id IS NOT NULL
         ORDER BY viewed_at DESC, id DESC
         LIMIT 12`
      )
      .all(userId);

    res.json({ok: true, recentResourceViews: recentRows});
  });

  router.put('/student/exam-support/progress', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const b = req.body || {};

    const existing = db
      .prepare('SELECT completed_tasks_json, practice_results_json FROM student_exam_progress WHERE user_id = ?')
      .get(userId) as {completed_tasks_json: string; practice_results_json: string} | undefined;

    const currentTasks = existing
      ? parseJsonSafe<string[]>(existing.completed_tasks_json, [])
      : [];
    const currentPractice = existing
      ? parseJsonSafe<Record<string, {chosen: number; checked: boolean}>>(existing.practice_results_json, {})
      : {};

    const nextTasks = Array.isArray(b.completedTasks)
      ? Array.from(
          new Set(
            b.completedTasks
              .map((k: unknown) => String(k || '').trim())
              .filter((k: string) => k.length > 0 && k.length <= 80)
          )
        ).slice(0, 200)
      : currentTasks;

    let nextPractice = currentPractice;
    if (b.practiceResults && typeof b.practiceResults === 'object' && !Array.isArray(b.practiceResults)) {
      const cleaned: Record<string, {chosen: number; checked: boolean}> = {};
      for (const [qid, val] of Object.entries(b.practiceResults as Record<string, unknown>).slice(0, 100)) {
        if (!qid || qid.length > 60 || !val || typeof val !== 'object') continue;
        const v = val as Record<string, unknown>;
        const chosen = Number(v.chosen);
        if (!Number.isInteger(chosen) || chosen < 0 || chosen > 10) continue;
        cleaned[qid] = {chosen, checked: Boolean(v.checked)};
      }
      nextPractice = cleaned;
    }

    db.prepare(
      `INSERT INTO student_exam_progress (user_id, completed_tasks_json, practice_results_json, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         completed_tasks_json = excluded.completed_tasks_json,
         practice_results_json = excluded.practice_results_json,
         updated_at = datetime('now')`
    ).run(userId, JSON.stringify(nextTasks), JSON.stringify(nextPractice));

    res.json({
      ok: true,
      completedTasks: nextTasks,
      practiceResults: nextPractice,
    });
  });

  // --- PRIVATE AUTHENTICATED STUDENT CAREER & COUNSELLING ENDPOINTS ---
  router.get('/student/careers/state', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const savedRows = db
      .prepare('SELECT career_id FROM student_saved_careers WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Array<{career_id: number}>;

    const assessmentRows = db
      .prepare(
        `SELECT id, education_level, answers_json, profile_summary_json, recommendations_json, created_at
         FROM student_career_assessments
         WHERE user_id = ?
         ORDER BY id DESC
         LIMIT 25`
      )
      .all(userId) as Array<Record<string, unknown>>;

    res.json({
      savedIds: savedRows.map((r) => Number(r.career_id)),
      assessments: assessmentRows.map((a) => ({
        id: Number(a.id),
        education_level: String(a.education_level || 'JHS / BECE'),
        answers: parseJsonSafe(a.answers_json as string, {
          favoriteSubjects: [],
          interests: [],
          strengthsAbilities: [],
          talentsSkills: [],
          workEnvironments: [],
          careerAmbitions: '',
        }),
        profile_summary: parseJsonSafe<Record<string, unknown>>(a.profile_summary_json as string, {}),
        recommendations: parseJsonSafe(a.recommendations_json as string, []),
        created_at: String(a.created_at || ''),
      })),
    });
  });

  router.post('/student/careers/:id/save', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const careerId = Number(req.params.id);
    if (!Number.isInteger(careerId) || careerId <= 0) {
      return res.status(400).json({error: 'Invalid career pathway ID.'});
    }
    const exists = db
      .prepare('SELECT id FROM career_pathways WHERE id = ? AND is_published = 1')
      .get(careerId);
    if (!exists) {
      return res.status(404).json({error: 'Career pathway not found.'});
    }

    const currentlySaved = db
      .prepare('SELECT id FROM student_saved_careers WHERE user_id = ? AND career_id = ?')
      .get(userId, careerId);

    const desired = typeof req.body?.saved === 'boolean' ? req.body.saved : !currentlySaved;
    if (desired) {
      db.prepare('INSERT OR IGNORE INTO student_saved_careers (user_id, career_id) VALUES (?, ?)').run(
        userId,
        careerId
      );
    } else {
      db.prepare('DELETE FROM student_saved_careers WHERE user_id = ? AND career_id = ?').run(userId, careerId);
    }

    const savedRows = db
      .prepare('SELECT career_id FROM student_saved_careers WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Array<{career_id: number}>;

    res.json({
      ok: true,
      saved: desired,
      savedIds: savedRows.map((r) => Number(r.career_id)),
    });
  });

  router.delete('/student/career-assessments/:id', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const assessmentId = Number(req.params.id);
    if (!Number.isInteger(assessmentId) || assessmentId <= 0) {
      return res.status(400).json({error: 'Invalid assessment ID.'});
    }
    const info = db
      .prepare('DELETE FROM student_career_assessments WHERE id = ? AND user_id = ?')
      .run(assessmentId, userId);
    if (info.changes === 0) {
      return res.status(404).json({error: 'Saved assessment not found.'});
    }
    res.json({ok: true});
  });

  router.get('/student/counselling/state', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const rows = db
      .prepare(
        `SELECT b.id, b.booking_ref, b.category, b.counsellor_id, c.display_name AS counsellor_name,
                b.availability_id, b.appointment_date, b.appointment_time, b.mode,
                b.client_name, b.client_role, b.is_minor, b.guardian_consent_given, b.guardian_verified,
                b.topic_summary, b.status,
                b.counsellor_response, b.reschedule_reason, b.created_at, b.updated_at
         FROM counselling_bookings b
         LEFT JOIN counsellors c ON c.id = b.counsellor_id
         WHERE b.student_user_id = ?
         ORDER BY b.updated_at DESC, b.id DESC`
      )
      .all(userId) as Array<Record<string, unknown>>;

    const appointments = rows.map((b) => ({
      ...b,
      counsellor_response: String(b.counsellor_response || ''),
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

    const readRows = db
      .prepare(
        "SELECT notification_key FROM student_notification_reads WHERE user_id = ? AND notification_key LIKE 'counsel_booking_%'"
      )
      .all(userId) as Array<{notification_key: string}>;
    const readSet = new Set(readRows.map((r) => r.notification_key));

    const notifications = rows
      .filter((b) => String(b.status) !== 'Pending' || Boolean(String(b.counsellor_response || '').trim()))
      .map((b) => {
        const stamp = String(b.updated_at || '')
          .replace(/[^0-9]/g, '')
          .slice(0, 14);
        const key = `counsel_booking_${b.id}_${String(b.status || '').toLowerCase()}_${stamp}`.slice(0, 120);
        return {
          key,
          booking_id: Number(b.id),
          booking_ref: String(b.booking_ref),
          category: String(b.category),
          status: String(b.status),
          counsellor_name: String(b.counsellor_name || 'EduTrust Guidance Team'),
          appointment_date: String(b.appointment_date),
          appointment_time: String(b.appointment_time),
          mode: String(b.mode),
          counsellor_response: String(b.counsellor_response || ''),
          updated_at: String(b.updated_at || ''),
          is_read: readSet.has(key),
        };
      });

    res.json({appointments, notifications});
  });

  // --- APPROVED COUNSELLORS & AVAILABLE SLOTS (ONLY REAL ADMIN-APPROVED COUNSELLORS) ---
  router.get('/counsellors', (_req, res) => {
    const accraNow = getAccraNow();
    const rows = db
      .prepare(
        `SELECT c.id, c.display_name, c.title_credentials, c.specialties_json, c.categories_json,
                c.bio, c.modes_json, c.status, c.approved_at
         FROM counsellors c
         JOIN users u ON u.id = c.user_id
         WHERE c.status = 'Approved' AND u.is_active = 1
         ORDER BY c.display_name ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const counsellors = rows.map((c) => {
      const cid = Number(c.id);
      const slots = db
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
        .all(cid, accraNow.date, accraNow.date, accraNow.time);

      return {
        ...c,
        specialties: parseJsonSafe<string[]>(c.specialties_json as string, []),
        categories: parseJsonSafe<string[]>(c.categories_json as string, []),
        modes: parseJsonSafe<string[]>(c.modes_json as string, ['Telephone', 'Online']),
        availability: slots,
      };
    });

    res.json({counsellors, timezone: 'Africa/Accra'});
  });

  // --- ONLINE APPOINTMENT BOOKINGS ---
  router.post('/bookings', formLimiter, (req, res) => {
    const b = req.body || {};
    const category = typeof b.category === 'string' ? b.category.trim() : '';
    const appointmentDate = typeof b.appointment_date === 'string' ? b.appointment_date.trim() : '';
    const appointmentTime = typeof b.appointment_time === 'string' ? b.appointment_time.trim() : '';
    const mode = b.mode === 'Online' ? 'Online' : b.mode === 'Telephone' ? 'Telephone' : '';
    const clientName = typeof b.client_name === 'string' ? b.client_name.trim() : '';
    const clientRole = b.client_role === 'Parent/Guardian' ? 'Parent/Guardian' : 'Student';
    const privacyConsentAccepted = b.privacy_consent_accepted === true;

    let profileMinor = false;
    if (req.user?.id) {
      const sp = db
        .prepare('SELECT is_minor, age_bracket FROM student_profiles WHERE user_id = ?')
        .get(req.user.id) as {is_minor: number; age_bracket: string} | undefined;
      if (sp && (Number(sp.is_minor) === 1 || sp.age_bracket === 'under_18')) {
        profileMinor = true;
      }
    }

    // Signed-in under-18 students cannot spoof adult status or masquerade as Parent/Guardian to bypass consent
    if (profileMinor && (clientRole === 'Parent/Guardian' || b.is_minor === false)) {
      return res.status(400).json({
        error: 'Accounts registered under 18 cannot bypass guardian consent requirements.',
      });
    }
    if (!profileMinor && typeof b.is_minor !== 'boolean') {
      return res.status(400).json({
        error: 'Please explicitly confirm whether the counselling client/student is under 18 years old.',
      });
    }

    const isMinor = profileMinor ? true : Boolean(b.is_minor);
    const guardianConsentGiven = Boolean(b.guardian_consent_given);
    const guardianName = typeof b.guardian_name === 'string' ? b.guardian_name.trim() : '';
    const guardianPhone = typeof b.guardian_phone === 'string' ? b.guardian_phone.trim() : '';
    const contactPhone = typeof b.contact_phone === 'string' ? b.contact_phone.trim() : '';
    const contactEmail = typeof b.contact_email === 'string' ? b.contact_email.trim().toLowerCase() : '';
    const topicSummary = typeof b.topic_summary === 'string' ? b.topic_summary.trim() : '';
    const counsellorId = b.counsellor_id ? Number(b.counsellor_id) : null;
    const requestedAvailabilityId = b.availability_id ? Number(b.availability_id) : null;

    if (counsellorId !== null && (!Number.isInteger(counsellorId) || counsellorId <= 0)) {
      return res.status(400).json({error: 'Invalid counsellor selection.'});
    }
    if (requestedAvailabilityId !== null && (!Number.isInteger(requestedAvailabilityId) || requestedAvailabilityId <= 0)) {
      return res.status(400).json({error: 'Invalid availability slot selection.'});
    }

    if (!privacyConsentAccepted) {
      return res.status(400).json({
        error: 'Please acknowledge the Counselling Confidentiality and Privacy Policy notice before booking.',
      });
    }

    if (!category || !/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) || !/^\d{2}:\d{2}$/.test(appointmentTime) || !mode) {
      return res.status(400).json({error: 'Counselling category, date, time, and Telephone/Online mode are required.'});
    }
    if (isAccraDateTimeInPast(appointmentDate, appointmentTime)) {
      return res.status(400).json({error: 'Appointment date and time cannot be in the past (Ghana local time, Africa/Accra).'});
    }
    if (clientName.length < 2 || contactPhone.length < 7) {
      return res.status(400).json({error: 'Your full name and valid contact telephone number are required.'});
    }
    if (isMinor) {
      if (!guardianConsentGiven || guardianName.length < 2 || guardianPhone.length < 7) {
        return res.status(400).json({
          error: 'Bookings for students under 18 require parent/guardian consent confirmation plus parent/guardian name and telephone number.',
        });
      }
    }

    const bookingRef = `SHSB-${Date.now().toString(36).toUpperCase().slice(-4)}${crypto
      .randomBytes(4)
      .toString('hex')
      .toUpperCase()}`;
    let resolvedAvailabilityId: number | null = null;

    try {
      const tx = db.transaction(() => {
        if (counsellorId !== null) {
          const counsellor = db
            .prepare(
              "SELECT c.id, c.status, c.modes_json FROM counsellors c JOIN users u ON u.id = c.user_id WHERE c.id = ? AND c.status = 'Approved' AND u.is_active = 1"
            )
            .get(counsellorId) as {id: number; status: string; modes_json: string} | undefined;
          if (!counsellor) {
            throw new Error('COUNSELLOR_UNAVAILABLE');
          }
          const supportedModes = parseJsonSafe<string[]>(counsellor.modes_json, ['Telephone', 'Online']);
          if (!supportedModes.includes(mode)) {
            throw new Error('COUNSELLOR_MODE_UNSUPPORTED');
          }

          const slot = (
            requestedAvailabilityId !== null
              ? db
                  .prepare(
                    'SELECT id, mode FROM counsellor_availability WHERE id = ? AND counsellor_id = ? AND available_date = ? AND start_time = ? AND is_active = 1'
                  )
                  .get(requestedAvailabilityId, counsellorId, appointmentDate, appointmentTime)
              : db
                  .prepare(
                    'SELECT id, mode FROM counsellor_availability WHERE counsellor_id = ? AND available_date = ? AND start_time = ? AND is_active = 1'
                  )
                  .get(counsellorId, appointmentDate, appointmentTime)
          ) as {id: number; mode: string} | undefined;

          if (!slot) {
            throw new Error('SLOT_INVALID');
          }
          if (slot.mode !== 'Both' && slot.mode !== mode) {
            throw new Error('SLOT_MODE_MISMATCH');
          }
          resolvedAvailabilityId = slot.id;

          const conflict = db
            .prepare(
              `SELECT id FROM counselling_bookings
               WHERE counsellor_id = ? AND appointment_date = ? AND appointment_time = ?
                 AND status NOT IN ('Cancelled', 'Declined')`
            )
            .get(counsellorId, appointmentDate, appointmentTime);
          if (conflict) {
            throw new Error('DOUBLE_BOOKING');
          }
        }

        const info = db
          .prepare(
            `INSERT INTO counselling_bookings (
              booking_ref, category, counsellor_id, availability_id, appointment_date, appointment_time,
              mode, client_name, client_role, is_minor, guardian_consent_given, guardian_name, guardian_phone,
              contact_phone, contact_email, topic_summary, student_user_id, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`
          )
          .run(
            bookingRef,
            category,
            counsellorId,
            resolvedAvailabilityId,
            appointmentDate,
            appointmentTime,
            mode,
            clientName,
            clientRole,
            isMinor ? 1 : 0,
            guardianConsentGiven ? 1 : 0,
            guardianName,
            guardianPhone,
            contactPhone,
            contactEmail,
            topicSummary.slice(0, 800),
            req.user?.id ?? null
          );

        recordBookingHistory(db, {
          bookingId: Number(info.lastInsertRowid),
          bookingRef,
          action: 'BOOKING_CREATED',
          previousStatus: '',
          newStatus: 'Pending',
          previousCounsellorId: null,
          newCounsellorId: counsellorId,
          previousAvailabilityId: null,
          newAvailabilityId: resolvedAvailabilityId,
          previousDate: '',
          previousTime: '',
          newDate: appointmentDate,
          newTime: appointmentTime,
          mode,
          reason: counsellorId ? 'Client booked published counsellor availability slot.' : 'Client submitted general queue request.',
          actorType: 'client',
          actorLabel: clientName,
        });

        db.prepare(
          `INSERT INTO privacy_consents (
             user_id, subject_email, consent_type, policy_version, granted,
             is_minor, guardian_name, guardian_contact, context, ip_address
           ) VALUES (?, ?, 'counselling_booking_privacy', ?, 1, ?, ?, ?, ?, ?)`
        ).run(
          req.user?.id ?? null,
          contactEmail || req.user?.email || '',
          CURRENT_POLICY_VERSION,
          isMinor ? 1 : 0,
          isMinor ? guardianName : '',
          isMinor ? guardianPhone : '',
          `Counselling booking ${bookingRef} (${category})`,
          req.ip || ''
        );

        if (isMinor) {
          db.prepare(
            `INSERT INTO privacy_consents (
               user_id, subject_email, consent_type, policy_version, granted,
               is_minor, guardian_name, guardian_contact, context, ip_address
             ) VALUES (?, ?, 'counselling_minor_guardian_consent', ?, 1, 1, ?, ?, ?, ?)`
          ).run(
            req.user?.id ?? null,
            contactEmail || req.user?.email || '',
            CURRENT_POLICY_VERSION,
            guardianName,
            guardianPhone,
            `Guardian consent recorded for minor booking ${bookingRef} (${clientRole}); awaiting counsellor verification`,
            req.ip || ''
          );
        }
      });
      tx();
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'COUNSELLOR_UNAVAILABLE') {
          return res.status(400).json({error: 'Selected counsellor is not currently active or approved.'});
        }
        if (err.message === 'COUNSELLOR_MODE_UNSUPPORTED') {
          return res.status(400).json({error: 'Selected counsellor does not offer the chosen consultation mode.'});
        }
        if (err.message === 'SLOT_INVALID') {
          return res.status(400).json({
            error: 'Bookings for a selected counsellor must match an active published availability slot for that counsellor.',
          });
        }
        if (err.message === 'SLOT_MODE_MISMATCH') {
          return res.status(400).json({error: 'Selected availability slot does not support the chosen session mode.'});
        }
        if (err.message === 'DOUBLE_BOOKING' || err.message.includes('UNIQUE constraint failed')) {
          return res.status(409).json({
            error: 'That counsellor appointment slot is already booked. Please choose another available date or time.',
          });
        }
      }
      throw err;
    }

    return res.status(201).json({
      ok: true,
      booking_ref: bookingRef,
      status: 'Pending',
      counsellor_id: counsellorId,
      availability_id: resolvedAvailabilityId,
      appointment_date: appointmentDate,
      appointment_time: appointmentTime,
      mode,
      category,
      message: 'Appointment request recorded. Keep your booking reference to check status, reschedule, or cancel.',
    });
  });

  // Lookup booking safely by reference + phone/email match (NEVER leaks private counsellor notes)
  router.post('/bookings/lookup', formLimiter, (req, res) => {
    const {booking_ref, contact_verify} = req.body || {};
    if (typeof booking_ref !== 'string' || typeof contact_verify !== 'string' || !contact_verify.trim()) {
      return res.status(400).json({error: 'Booking reference and matching telephone or email are required.'});
    }
    const cleanRef = booking_ref.trim().toUpperCase();
    const verify = contact_verify.trim().toLowerCase();
    const row = db
      .prepare(
        `SELECT b.id, b.booking_ref, b.category, b.counsellor_id, b.availability_id, c.display_name AS counsellor_name,
                b.appointment_date, b.appointment_time, b.mode, b.client_name, b.client_role,
                b.status, b.counsellor_response, b.reschedule_reason, b.contact_phone, b.contact_email, b.created_at, b.updated_at
         FROM counselling_bookings b
         LEFT JOIN counsellors c ON c.id = b.counsellor_id
         WHERE upper(b.booking_ref) = ?`
      )
      .get(cleanRef) as Record<string, unknown> | undefined;

    if (!row) {
      return res.status(404).json({error: 'Booking not found or verification contact does not match.'});
    }
    const phoneMatch = String(row.contact_phone || '').replace(/\s+/g, '').toLowerCase() === verify.replace(/\s+/g, '');
    const emailMatch = Boolean(row.contact_email && String(row.contact_email).toLowerCase() === verify);
    if (!phoneMatch && !emailMatch) {
      return res.status(404).json({error: 'Booking not found or verification contact does not match.'});
    }

    const history = db
      .prepare(
        `SELECT id, action, previous_status, new_status, previous_date, previous_time,
                new_date, new_time, mode, reason, actor_type, created_at
         FROM counselling_booking_history
         WHERE booking_id = ?
         ORDER BY id DESC`
      )
      .all(row.id);

    const {contact_phone: _p, contact_email: _e, ...safeBooking} = row;
    return res.json({booking: {...safeBooking, history}});
  });

  // Cancel or reschedule booking safely by reference + phone/email verification
  router.patch('/bookings/:bookingRef', formLimiter, (req, res) => {
    const cleanRef = String(req.params.bookingRef || '').trim().toUpperCase();
    const {
      contact_verify,
      action,
      availability_id,
      appointment_date,
      appointment_time,
      mode,
      reschedule_reason,
    } = req.body || {};
    if (!cleanRef || typeof contact_verify !== 'string' || !contact_verify.trim()) {
      return res.status(400).json({error: 'Booking reference and verification contact are required.'});
    }

    const row = db
      .prepare('SELECT * FROM counselling_bookings WHERE upper(booking_ref) = ?')
      .get(cleanRef) as Record<string, unknown> | undefined;
    if (!row) return res.status(404).json({error: 'Booking not found.'});

    const verify = contact_verify.trim().toLowerCase();
    const phoneMatch = String(row.contact_phone || '').replace(/\s+/g, '').toLowerCase() === verify.replace(/\s+/g, '');
    const emailMatch = Boolean(row.contact_email && String(row.contact_email).toLowerCase() === verify);
    if (!phoneMatch && !emailMatch) {
      return res.status(403).json({error: 'Verification telephone or email does not match this booking.'});
    }

    const currentStatus = String(row.status);
    if (['Cancelled', 'Declined', 'Completed'].includes(currentStatus)) {
      return res.status(400).json({
        error: `Bookings marked "${currentStatus}" cannot be modified.`,
      });
    }

    if (action === 'cancel') {
      const tx = db.transaction(() => {
        db.prepare("UPDATE counselling_bookings SET status = 'Cancelled', updated_at = datetime('now') WHERE id = ?").run(
          row.id
        );
        recordBookingHistory(db, {
          bookingId: Number(row.id),
          bookingRef: String(row.booking_ref),
          action: 'BOOKING_CANCELLED',
          previousStatus: currentStatus,
          newStatus: 'Cancelled',
          previousCounsellorId: row.counsellor_id ? Number(row.counsellor_id) : null,
          newCounsellorId: row.counsellor_id ? Number(row.counsellor_id) : null,
          previousAvailabilityId: row.availability_id ? Number(row.availability_id) : null,
          newAvailabilityId: row.availability_id ? Number(row.availability_id) : null,
          previousDate: String(row.appointment_date),
          previousTime: String(row.appointment_time),
          newDate: String(row.appointment_date),
          newTime: String(row.appointment_time),
          mode: String(row.mode),
          reason: typeof reschedule_reason === 'string' && reschedule_reason.trim()
            ? reschedule_reason.trim().slice(0, 300)
            : 'Cancelled by client; slot released.',
          actorType: 'client',
          actorLabel: String(row.client_name),
        });
      });
      tx();
      return res.json({ok: true, status: 'Cancelled'});
    }

    if (action === 'reschedule') {
      const nextMode = mode === 'Online' || mode === 'Telephone' ? mode : String(row.mode);
      const requestedSlotId = availability_id ? Number(availability_id) : null;
      if (requestedSlotId !== null && (!Number.isInteger(requestedSlotId) || requestedSlotId <= 0)) {
        return res.status(400).json({error: 'Invalid availability slot selection.'});
      }

      let nextDate = typeof appointment_date === 'string' ? appointment_date.trim() : '';
      let nextTime = typeof appointment_time === 'string' ? appointment_time.trim() : '';

      // If client supplied availability_id for an assigned counsellor, resolve date/time safely if omitted
      if (requestedSlotId && row.counsellor_id && (!nextDate || !nextTime)) {
        const lookupSlot = db
          .prepare('SELECT available_date, start_time FROM counsellor_availability WHERE id = ? AND counsellor_id = ? AND is_active = 1')
          .get(requestedSlotId, row.counsellor_id) as {available_date: string; start_time: string} | undefined;
        if (lookupSlot) {
          nextDate = nextDate || lookupSlot.available_date;
          nextTime = nextTime || lookupSlot.start_time;
        }
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate) || !/^\d{2}:\d{2}$/.test(nextTime)) {
        return res.status(400).json({error: 'Valid new date (YYYY-MM-DD) and time (HH:MM) are required to reschedule.'});
      }
      if (isAccraDateTimeInPast(nextDate, nextTime)) {
        return res.status(400).json({
          error: 'Rescheduled appointment date and time cannot be in the past (Ghana local time, Africa/Accra).',
        });
      }

      let resolvedSlotId: number | null = null;
      const cleanReason = String(reschedule_reason || 'Requested by client').trim().slice(0, 300);

      try {
        const tx = db.transaction(() => {
          if (row.counsellor_id) {
            const counsellor = db
              .prepare(
                "SELECT c.id, c.modes_json FROM counsellors c JOIN users u ON u.id = c.user_id WHERE c.id = ? AND c.status = 'Approved' AND u.is_active = 1"
              )
              .get(row.counsellor_id) as {id: number; modes_json: string} | undefined;
            if (!counsellor) {
              throw new Error('COUNSELLOR_UNAVAILABLE');
            }
            const supportedModes = parseJsonSafe<string[]>(counsellor.modes_json, ['Telephone', 'Online']);
            if (!supportedModes.includes(nextMode)) {
              throw new Error('COUNSELLOR_MODE_UNSUPPORTED');
            }

            const slot = (
              requestedSlotId !== null
                ? db
                    .prepare(
                      'SELECT id, mode FROM counsellor_availability WHERE id = ? AND counsellor_id = ? AND available_date = ? AND start_time = ? AND is_active = 1'
                    )
                    .get(requestedSlotId, row.counsellor_id, nextDate, nextTime)
                : db
                    .prepare(
                      'SELECT id, mode FROM counsellor_availability WHERE counsellor_id = ? AND available_date = ? AND start_time = ? AND is_active = 1'
                    )
                    .get(row.counsellor_id, nextDate, nextTime)
            ) as {id: number; mode: string} | undefined;

            if (!slot) {
              throw new Error('SLOT_INVALID');
            }
            if (slot.mode !== 'Both' && slot.mode !== nextMode) {
              throw new Error('SLOT_MODE_MISMATCH');
            }
            resolvedSlotId = slot.id;

            const conflict = db
              .prepare(
                `SELECT id FROM counselling_bookings
                 WHERE id != ? AND counsellor_id = ? AND appointment_date = ? AND appointment_time = ?
                   AND status NOT IN ('Cancelled', 'Declined')`
              )
              .get(row.id, row.counsellor_id, nextDate, nextTime);
            if (conflict) throw new Error('DOUBLE_BOOKING');
          }

          db.prepare(
            `UPDATE counselling_bookings SET
              availability_id = ?,
              appointment_date = ?,
              appointment_time = ?,
              mode = ?,
              status = 'Rescheduled',
              reschedule_reason = ?,
              updated_at = datetime('now')
             WHERE id = ?`
          ).run(resolvedSlotId, nextDate, nextTime, nextMode, cleanReason, row.id);

          recordBookingHistory(db, {
            bookingId: Number(row.id),
            bookingRef: String(row.booking_ref),
            action: 'BOOKING_RESCHEDULED',
            previousStatus: currentStatus,
            newStatus: 'Rescheduled',
            previousCounsellorId: row.counsellor_id ? Number(row.counsellor_id) : null,
            newCounsellorId: row.counsellor_id ? Number(row.counsellor_id) : null,
            previousAvailabilityId: row.availability_id ? Number(row.availability_id) : null,
            newAvailabilityId: resolvedSlotId,
            previousDate: String(row.appointment_date),
            previousTime: String(row.appointment_time),
            newDate: nextDate,
            newTime: nextTime,
            mode: nextMode,
            reason: cleanReason,
            actorType: 'client',
            actorLabel: String(row.client_name),
          });
        });
        tx();
      } catch (err) {
        if (err instanceof Error) {
          if (err.message === 'COUNSELLOR_UNAVAILABLE') {
            return res.status(400).json({error: 'Assigned counsellor is not currently active or approved.'});
          }
          if (err.message === 'COUNSELLOR_MODE_UNSUPPORTED') {
            return res.status(400).json({error: 'Assigned counsellor does not support that session mode.'});
          }
          if (err.message === 'SLOT_INVALID') {
            return res.status(400).json({
              error: 'Rescheduled appointments must match an active published availability slot for your assigned counsellor.',
            });
          }
          if (err.message === 'SLOT_MODE_MISMATCH') {
            return res.status(400).json({error: 'Selected availability slot does not support that session mode.'});
          }
          if (err.message === 'DOUBLE_BOOKING' || err.message.includes('UNIQUE constraint failed')) {
            return res.status(409).json({error: 'Selected reschedule slot is already taken. Please pick another time.'});
          }
        }
        throw err;
      }
      return res.json({
        ok: true,
        status: 'Rescheduled',
        availability_id: resolvedSlotId,
        appointment_date: nextDate,
        appointment_time: nextTime,
        mode: nextMode,
      });
    }

    return res.status(400).json({error: 'Unsupported booking action.'});
  });

  // --- PRIVATE AUTHENTICATED STUDENT MY SPACE & PROFILE ENDPOINTS ---
  router.get('/student/myspace', requireAuth, (req, res) => {
    const userId = req.user!.id;

    const accountRow = db
      .prepare('SELECT id, email, full_name, role, mfa_enabled, created_at FROM users WHERE id = ?')
      .get(userId) as
      | {id: number; email: string; full_name: string; role: string; mfa_enabled: number; created_at: string}
      | undefined;

    if (!accountRow) {
      return res.status(404).json({error: 'User account not found.'});
    }

    const profileRow = db
      .prepare(
        `SELECT education_level, region, target_exam, current_school, phone,
                age_bracket, is_minor, guardian_name, guardian_contact, guardian_relationship,
                guardian_consent_at, privacy_consent_version, privacy_consented_at,
                notify_admissions, notify_scholarships, notify_exams, notify_counselling, notify_learning, updated_at
         FROM student_profiles
         WHERE user_id = ?`
      )
      .get(userId) as
      | {
          education_level: string;
          region: string;
          target_exam: string;
          current_school: string;
          phone: string;
          age_bracket: string;
          is_minor: number;
          guardian_name: string;
          guardian_contact: string;
          guardian_relationship: string;
          guardian_consent_at: string;
          privacy_consent_version: string;
          privacy_consented_at: string;
          notify_admissions: number;
          notify_scholarships: number;
          notify_exams: number;
          notify_counselling: number;
          notify_learning: number;
          updated_at: string;
        }
      | undefined;

    const totalPublishedRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM learning_resources WHERE is_published = 1 AND copyright_confirmed = 1')
      .get() as {cnt: number};
    const totalPublishedResources = Number(totalPublishedRow?.cnt || 0);

    const viewedCountRow = db
      .prepare(
        `SELECT COUNT(DISTINCT v.item_id) AS cnt
         FROM student_recent_views v
         JOIN learning_resources lr ON lr.id = v.item_id
         WHERE v.user_id = ? AND v.item_type = 'learning_resource'
           AND lr.is_published = 1 AND lr.copyright_confirmed = 1`
      )
      .get(userId) as {cnt: number};
    const viewedResourcesCount = Number(viewedCountRow?.cnt || 0);
    const learningPercent =
      totalPublishedResources > 0
        ? Math.min(100, Math.round((viewedResourcesCount / totalPublishedResources) * 100))
        : 0;

    const savedSchools = db
      .prepare(
        `SELECT sc.id, sc.name, sc.region, sc.district, sc.category, sc.directory_section, sc.boarding_status, s.created_at AS saved_at
         FROM student_saved_items s
         JOIN schools sc ON sc.id = s.item_id
         WHERE s.user_id = ? AND s.item_type = 'school'
         ORDER BY s.created_at DESC
         LIMIT 50`
      )
      .all(userId);

    const savedLearningResources = db
      .prepare(
        `SELECT lr.id, lr.title, lr.subject, lr.exam_type, lr.resource_type, lr.level_tag, s.created_at AS saved_at
         FROM student_saved_items s
         JOIN learning_resources lr ON lr.id = s.item_id
         WHERE s.user_id = ? AND s.item_type = 'learning_resource'
           AND lr.is_published = 1 AND lr.copyright_confirmed = 1
         ORDER BY s.created_at DESC
         LIMIT 50`
      )
      .all(userId);

    const savedOpportunities = db
      .prepare(
        `SELECT o.id, o.title, o.provider, o.opportunity_type, o.deadline,
                COALESCE(t.status, '') AS tracking_status, s.created_at AS saved_at
         FROM student_saved_items s
         JOIN opportunities o ON o.id = s.item_id
         LEFT JOIN student_opportunity_tracking t ON t.user_id = s.user_id AND t.opportunity_id = o.id
         WHERE s.user_id = ? AND s.item_type = 'opportunity'
           AND o.is_published = 1 AND o.is_archived = 0
         ORDER BY s.created_at DESC
         LIMIT 50`
      )
      .all(userId);

    const savedCareers = db
      .prepare(
        `SELECT cp.id, cp.title, cp.career_category, sc.created_at AS saved_at
         FROM student_saved_careers sc
         JOIN career_pathways cp ON cp.id = sc.career_id
         WHERE sc.user_id = ? AND cp.is_published = 1
         ORDER BY sc.created_at DESC
         LIMIT 50`
      )
      .all(userId);

    const recentLearningViews = db
      .prepare(
        `SELECT v.item_id, v.title, v.subtitle, v.viewed_at
         FROM student_recent_views v
         WHERE v.user_id = ? AND v.item_type = 'learning_resource' AND v.item_id IS NOT NULL
         ORDER BY v.viewed_at DESC, v.id DESC
         LIMIT 12`
      )
      .all(userId);

    const examRow = db
      .prepare('SELECT completed_tasks_json, practice_results_json, updated_at FROM student_exam_progress WHERE user_id = ?')
      .get(userId) as {completed_tasks_json: string; practice_results_json: string; updated_at: string} | undefined;
    const completedTasks = examRow
      ? parseJsonSafe<string[]>(examRow.completed_tasks_json, []).filter((x) => typeof x === 'string')
      : [];
    const practiceResults = examRow
      ? parseJsonSafe<Record<string, {chosen?: number; checked?: boolean}>>(examRow.practice_results_json, {})
      : {};
    const practiceEntries = Object.values(practiceResults || {});
    const examPracticeAttemptedCount = practiceEntries.length;
    const examPracticeCheckedCount = practiceEntries.filter((p) => Boolean(p && p.checked)).length;

    const assessmentCountRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM student_career_assessments WHERE user_id = ?')
      .get(userId) as {cnt: number};
    const recentAssessmentRows = db
      .prepare(
        `SELECT id, education_level, recommendations_json, created_at
         FROM student_career_assessments
         WHERE user_id = ?
         ORDER BY id DESC
         LIMIT 5`
      )
      .all(userId) as Array<{id: number; education_level: string; recommendations_json: string; created_at: string}>;

    const bookingCountRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM counselling_bookings WHERE student_user_id = ?')
      .get(userId) as {cnt: number};
    const recentBookings = db
      .prepare(
        `SELECT b.id, b.booking_ref, b.category, COALESCE(c.display_name, 'Assigned Counsellor') AS counsellor_name,
                b.appointment_date, b.appointment_time, b.mode, b.status, b.updated_at
         FROM counselling_bookings b
         LEFT JOIN counsellors c ON c.id = b.counsellor_id
         WHERE b.student_user_id = ?
         ORDER BY b.updated_at DESC, b.id DESC
         LIMIT 5`
      )
      .all(userId);

    const checklistCountRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM checklist_progress WHERE user_id = ?')
      .get(userId) as {cnt: number};

    res.json({
      account: {
        id: Number(accountRow.id),
        email: String(accountRow.email || ''),
        full_name: String(accountRow.full_name || ''),
        role: accountRow.role,
        mfa_enabled: Boolean(accountRow.mfa_enabled),
        created_at: String(accountRow.created_at || ''),
      },
      profile: {
        education_level: String(profileRow?.education_level || ''),
        region: String(profileRow?.region || ''),
        target_exam: String(profileRow?.target_exam || ''),
        current_school: String(profileRow?.current_school || ''),
        phone: String(profileRow?.phone || ''),
        age_bracket: String(profileRow?.age_bracket || 'unspecified'),
        is_minor: profileRow ? Boolean(profileRow.is_minor) : false,
        guardian_name: String(profileRow?.guardian_name || ''),
        guardian_contact: String(profileRow?.guardian_contact || ''),
        guardian_relationship: String(profileRow?.guardian_relationship || ''),
        guardian_consent_at: String(profileRow?.guardian_consent_at || ''),
        privacy_consent_version: String(profileRow?.privacy_consent_version || ''),
        privacy_consented_at: String(profileRow?.privacy_consented_at || ''),
        notify_admissions: profileRow ? Boolean(profileRow.notify_admissions) : true,
        notify_scholarships: profileRow ? Boolean(profileRow.notify_scholarships) : true,
        notify_exams: profileRow ? Boolean(profileRow.notify_exams) : true,
        notify_counselling: profileRow ? Boolean(profileRow.notify_counselling) : true,
        notify_learning: profileRow ? Boolean(profileRow.notify_learning) : true,
        updated_at: String(profileRow?.updated_at || ''),
      },
      progress: {
        viewedResourcesCount,
        totalPublishedResources,
        learningPercent,
        savedResourcesCount: savedLearningResources.length,
        savedOpportunitiesCount: savedOpportunities.length,
        savedSchoolsCount: savedSchools.length,
        savedCareersCount: savedCareers.length,
        examCompletedTasksCount: completedTasks.length,
        examPracticeAttemptedCount,
        examPracticeCheckedCount,
        examUpdatedAt: String(examRow?.updated_at || ''),
        careerAssessmentsCount: Number(assessmentCountRow?.cnt || 0),
        counsellingBookingsCount: Number(bookingCountRow?.cnt || 0),
        checklistSchoolsCount: Number(checklistCountRow?.cnt || 0),
      },
      savedSchools,
      savedLearningResources,
      savedOpportunities,
      savedCareers,
      recentLearningViews,
      recentBookings,
      recentAssessments: recentAssessmentRows.map((a) => {
        const recs = parseJsonSafe<Array<{title?: string; career_title?: string}>>(a.recommendations_json, []);
        const top = Array.isArray(recs) && recs.length > 0 ? String(recs[0]?.title || recs[0]?.career_title || '') : '';
        return {
          id: Number(a.id),
          education_level: String(a.education_level || 'JHS / BECE'),
          created_at: String(a.created_at || ''),
          top_recommendation: top,
        };
      }),
    });
  });

  router.put('/student/profile', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const b = req.body || {};

    const PROTECTED_AGE_AND_CONSENT_FIELDS = [
      'age_bracket',
      'is_minor',
      'guardian_name',
      'guardian_contact',
      'guardian_relationship',
      'guardian_consent_at',
      'privacy_consent_version',
      'privacy_consented_at',
    ];
    if (PROTECTED_AGE_AND_CONSENT_FIELDS.some((field) => b[field] !== undefined)) {
      return res.status(403).json({
        error:
          'Age classification, guardian records, and consent timestamps cannot be modified directly. Submit a verified Rectification privacy request instead.',
      });
    }

    const cleanStr = (val: unknown, maxLen: number): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';

    if (typeof b.full_name === 'string') {
      const nextName = b.full_name.trim();
      if (nextName.length < 2 || nextName.length > 120) {
        return res.status(400).json({error: 'Full name must be between 2 and 120 characters.'});
      }
      db.prepare("UPDATE users SET full_name = ?, updated_at = datetime('now') WHERE id = ?").run(nextName, userId);
    }

    const existing = db
      .prepare(
        `SELECT education_level, region, target_exam, current_school, phone,
                notify_admissions, notify_scholarships, notify_exams, notify_counselling, notify_learning
         FROM student_profiles
         WHERE user_id = ?`
      )
      .get(userId) as
      | {
          education_level: string;
          region: string;
          target_exam: string;
          current_school: string;
          phone: string;
          notify_admissions: number;
          notify_scholarships: number;
          notify_exams: number;
          notify_counselling: number;
          notify_learning: number;
        }
      | undefined;

    const educationLevel =
      b.education_level !== undefined ? cleanStr(b.education_level, 80) : String(existing?.education_level || '');
    const region = b.region !== undefined ? cleanStr(b.region, 60) : String(existing?.region || '');
    const targetExam =
      b.target_exam !== undefined ? cleanStr(b.target_exam, 60) : String(existing?.target_exam || '');
    const currentSchool =
      b.current_school !== undefined ? cleanStr(b.current_school, 140) : String(existing?.current_school || '');
    const phone = b.phone !== undefined ? cleanStr(b.phone, 32) : String(existing?.phone || '');

    const toFlag = (input: unknown, fallback: number): number =>
      typeof input === 'boolean' ? (input ? 1 : 0) : fallback;

    const notifyAdmissions = toFlag(b.notify_admissions, existing ? Number(existing.notify_admissions) : 1);
    const notifyScholarships = toFlag(b.notify_scholarships, existing ? Number(existing.notify_scholarships) : 1);
    const notifyExams = toFlag(b.notify_exams, existing ? Number(existing.notify_exams) : 1);
    const notifyCounselling = toFlag(b.notify_counselling, existing ? Number(existing.notify_counselling) : 1);
    const notifyLearning = toFlag(b.notify_learning, existing ? Number(existing.notify_learning) : 1);

    db.prepare(
      `INSERT INTO student_profiles (
         user_id, education_level, region, target_exam, current_school, phone,
         notify_admissions, notify_scholarships, notify_exams, notify_counselling, notify_learning, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         education_level = excluded.education_level,
         region = excluded.region,
         target_exam = excluded.target_exam,
         current_school = excluded.current_school,
         phone = excluded.phone,
         notify_admissions = excluded.notify_admissions,
         notify_scholarships = excluded.notify_scholarships,
         notify_exams = excluded.notify_exams,
         notify_counselling = excluded.notify_counselling,
         notify_learning = excluded.notify_learning,
         updated_at = datetime('now')`
    ).run(
      userId,
      educationLevel,
      region,
      targetExam,
      currentSchool,
      phone,
      notifyAdmissions,
      notifyScholarships,
      notifyExams,
      notifyCounselling,
      notifyLearning
    );

    const updatedUser = db.prepare('SELECT full_name FROM users WHERE id = ?').get(userId) as {full_name: string} | undefined;
    const updatedProfile = db
      .prepare('SELECT updated_at FROM student_profiles WHERE user_id = ?')
      .get(userId) as {updated_at: string} | undefined;

    res.json({
      ok: true,
      full_name: String(updatedUser?.full_name || ''),
      profile: {
        education_level: educationLevel,
        region,
        target_exam: targetExam,
        current_school: currentSchool,
        phone,
        notify_admissions: Boolean(notifyAdmissions),
        notify_scholarships: Boolean(notifyScholarships),
        notify_exams: Boolean(notifyExams),
        notify_counselling: Boolean(notifyCounselling),
        notify_learning: Boolean(notifyLearning),
        updated_at: String(updatedProfile?.updated_at || ''),
      },
    });
  });

  router.post('/student/schools/:id/save', requireAuth, (req, res) => {
    const userId = req.user!.id;
    const schoolId = Number(req.params.id);
    if (!Number.isInteger(schoolId) || schoolId <= 0) {
      return res.status(400).json({error: 'Invalid school ID.'});
    }
    const exists = db.prepare('SELECT id FROM schools WHERE id = ?').get(schoolId);
    if (!exists) {
      return res.status(404).json({error: 'Institution not found.'});
    }
    const currentlySaved = db
      .prepare("SELECT id FROM student_saved_items WHERE user_id = ? AND item_type = 'school' AND item_id = ?")
      .get(userId, schoolId);
    const desiredSaved = typeof req.body?.saved === 'boolean' ? req.body.saved : !currentlySaved;
    if (desiredSaved) {
      db.prepare("INSERT OR IGNORE INTO student_saved_items (user_id, item_type, item_id) VALUES (?, 'school', ?)").run(
        userId,
        schoolId
      );
    } else {
      db.prepare("DELETE FROM student_saved_items WHERE user_id = ? AND item_type = 'school' AND item_id = ?").run(
        userId,
        schoolId
      );
    }
    const rows = db
      .prepare("SELECT item_id FROM student_saved_items WHERE user_id = ? AND item_type = 'school' ORDER BY created_at DESC")
      .all(userId) as Array<{item_id: number}>;
    res.json({ok: true, saved: desiredSaved, savedIds: rows.map((r) => Number(r.item_id))});
  });

  // Public published educational announcements
  router.get('/announcements', (_req, res) => {
    const announcements = db
      .prepare(
        `SELECT id, title, category, summary, action_label, action_target, external_url, source_attribution, is_published, published_at
         FROM platform_announcements
         WHERE is_published = 1
         ORDER BY published_at DESC, id DESC
         LIMIT 20`
      )
      .all();
    res.json({announcements});
  });

  // Public website policies & official support channels
  router.get('/policies', (_req, res) => {
    const rows = db.prepare('SELECT key, value FROM app_settings').all() as {key: string; value: string}[];
    const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const policies = parsePoliciesSetting(settings.public_policies_json).filter((p) => p.status !== 'Draft');
    const rawInfo = buildSupportInfo(settings);
    const supportInfo = {
      ...rawInfo,
      waec_direct_url:
        sanitizeExternalUrl(rawInfo.waec_direct_url, false, false) || DEFAULT_SUPPORT_INFO.waec_direct_url,
      waec_eresults_url:
        sanitizeExternalUrl(rawInfo.waec_eresults_url, false, false) || DEFAULT_SUPPORT_INFO.waec_eresults_url,
      waec_portal_url:
        sanitizeExternalUrl(rawInfo.waec_portal_url, false, false) || DEFAULT_SUPPORT_INFO.waec_portal_url,
      cssps_portal_url:
        sanitizeExternalUrl(rawInfo.cssps_portal_url, false, false) || DEFAULT_SUPPORT_INFO.cssps_portal_url,
    };
    res.json({policies, supportInfo});
  });

  // Act 843 Data Subject Rights Request submission (Access, Rectification, Erasure, Consent Withdrawal, Objection)
  router.post('/privacy-requests', privacyLimiter, (req, res) => {
    const b = req.body || {};
    const ALLOWED_TYPES = new Set([
      'Access / Export',
      'Rectification',
      'Erasure / Deletion',
      'Consent Withdrawal',
      'Objection / Restriction',
    ]);
    const requesterName =
      typeof b.requester_name === 'string' && b.requester_name.trim()
        ? b.requester_name.trim().slice(0, 120)
        : req.user?.full_name || '';

    const suppliedEmail =
      typeof b.requester_email === 'string' && b.requester_email.trim()
        ? b.requester_email.trim().toLowerCase().slice(0, 160)
        : '';

    if (req.user && suppliedEmail && suppliedEmail !== req.user.email.trim().toLowerCase()) {
      return res.status(403).json({
        error: 'Signed-in accounts must submit privacy requests under their own registered email address.',
      });
    }

    const requesterEmail = req.user ? req.user.email.trim().toLowerCase() : suppliedEmail;
    const requesterPhone = typeof b.requester_phone === 'string' ? b.requester_phone.trim().slice(0, 40) : '';
    const requestType = typeof b.request_type === 'string' ? b.request_type.trim() : '';
    const details = typeof b.details === 'string' ? b.details.trim().slice(0, 2000) : '';
    const isMinorSubject = Boolean(b.is_minor_subject);
    const guardianName = typeof b.guardian_name === 'string' ? b.guardian_name.trim().slice(0, 120) : '';
    const guardianContact = typeof b.guardian_contact === 'string' ? b.guardian_contact.trim().slice(0, 140) : '';

    if (requesterName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requesterEmail)) {
      return res.status(400).json({error: 'Full name and a valid email address are required.'});
    }
    if (!ALLOWED_TYPES.has(requestType)) {
      return res.status(400).json({error: 'Please select a valid Act 843 privacy request type.'});
    }
    if (details.length < 10) {
      return res.status(400).json({error: 'Please describe your privacy request in at least 10 characters.'});
    }
    if (isMinorSubject && (guardianName.length < 2 || guardianContact.length < 7)) {
      return res.status(400).json({
        error: 'Requests relating to a minor under 18 require Parent/Guardian name and contact details.',
      });
    }

    const existingOpen = db
      .prepare(
        `SELECT request_code FROM privacy_requests
         WHERE lower(trim(requester_email)) = ? AND request_type = ? AND status IN ('Received', 'In Review')
         LIMIT 1`
      )
      .get(requesterEmail, requestType) as {request_code: string} | undefined;
    if (existingOpen) {
      return res.status(409).json({
        error: `An open privacy request (${existingOpen.request_code}) of type "${requestType}" already exists for this email address.`,
      });
    }

    const identityVerified = req.user ? 1 : 0;
    const verificationMethod = req.user ? 'Authenticated Session' : 'Pending Out-of-Band Verification';
    const requestCode = `PRV-${Date.now().toString(36).toUpperCase().slice(-4)}${crypto
      .randomBytes(4)
      .toString('hex')
      .toUpperCase()}`;
    const dueRow = db.prepare("SELECT date('now', '+30 days') AS due_date").get() as {due_date: string};
    const dueDate = dueRow.due_date;

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO privacy_requests (
           request_code, user_id, requester_name, requester_email, requester_phone,
           request_type, details, is_minor_subject, guardian_name, guardian_contact,
           status, identity_verified, verification_method, due_date
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Received', ?, ?, ?)`
      ).run(
        requestCode,
        req.user?.id ?? null,
        requesterName,
        requesterEmail,
        requesterPhone,
        requestType,
        details,
        isMinorSubject ? 1 : 0,
        guardianName,
        guardianContact,
        identityVerified,
        verificationMethod,
        dueDate
      );

      // Only write an authoritative consent ledger entry immediately when requester identity is session-verified;
      // unauthenticated requests must pass out-of-band identity verification before mutating consent records.
      if (requestType === 'Consent Withdrawal' && req.user) {
        db.prepare(
          `INSERT INTO privacy_consents (
             user_id, subject_email, consent_type, policy_version, granted,
             is_minor, guardian_name, guardian_contact, context, ip_address
           ) VALUES (?, ?, 'formal_consent_withdrawal_request', ?, 0, ?, ?, ?, ?, ?)`
        ).run(
          req.user.id,
          requesterEmail,
          CURRENT_POLICY_VERSION,
          isMinorSubject ? 1 : 0,
          guardianName,
          guardianContact,
          `Privacy request ${requestCode}: ${details.slice(0, 160)}`,
          req.ip || ''
        );
      }

      logActivity(db, {
        actorUserId: req.user?.id ?? null,
        actorEmail: requesterEmail,
        actorRole: req.user?.role || 'public_visitor',
        action: 'PRIVACY_REQUEST_SUBMITTED',
        targetType: 'privacy_request',
        targetId: requestCode,
        details: `${requestType} (verified=${identityVerified}; 30-day target due ${dueDate})`,
        ipAddress: req.ip || '',
      });
    });
    tx();

    return res.status(201).json({
      ok: true,
      request_code: requestCode,
      request_type: requestType,
      status: 'Received',
      identity_verified: Boolean(identityVerified),
      verification_method: verificationMethod,
      due_date: dueDate,
      message: req.user
        ? `Your privacy request (${requestCode}) has been logged with a 30-day target response date of ${dueDate}.`
        : `Your privacy request (${requestCode}) has been logged and awaits administrator identity verification (30-day target ${dueDate}).`,
    });
  });

  router.get('/privacy-requests/mine', requireAuth, (req, res) => {
    if (!req.user) return res.status(401).json({error: 'Authentication required.'});
    const requests = db
      .prepare(
        `SELECT id, request_code, request_type, details, is_minor_subject, guardian_name, guardian_contact,
                status, identity_verified, verification_method, due_date, resolution_notes, completed_at, created_at, updated_at
         FROM privacy_requests
         WHERE user_id = ?
         ORDER BY id DESC
         LIMIT 50`
      )
      .all(req.user.id);
    return res.json({requests});
  });

  return router;
}
