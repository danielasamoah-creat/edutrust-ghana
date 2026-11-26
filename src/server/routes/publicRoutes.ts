import {Router} from 'express';
import type Database from 'better-sqlite3';
import {
  createRateLimiter,
  getAccraNow,
  isAccraDateTimeInPast,
  parseJsonSafe,
  sanitizeExternalUrl,
} from '../security.ts';
import {recordBookingHistory} from '../db.ts';

export function createPublicRouter(db: Database.Database): Router {
  const router = Router();
  const formLimiter = createRateLimiter(15, 15 * 60 * 1000);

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
        .prepare("SELECT COUNT(*) AS cnt FROM opportunities WHERE is_published = 1 AND (deadline = '' OR deadline >= ?)")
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
      verification_status,
      sort,
      page,
      limit,
    } = req.query;

    const conditions: string[] = ["s.is_archived = 0 AND s.verification_status IN ('Verified', 'Provisional', 'Unverified')"];
    const params: unknown[] = [];
    let needsProgrammeJoin = false;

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
      conditions.push('s.stem_classification = ?');
      params.push(stem_classification.trim());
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
        s.verification_status, s.verified_at, s.updated_at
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

  // Side-by-side comparison payload for 2-4 institutions
  router.get('/schools/compare', (req, res) => {
    const rawIds = String(req.query.ids || '')
      .split(',')
      .map((x) => Number(x.trim()))
      .filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, 4);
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
          phone, email, website, logo_url, verification_status, verified_at
         FROM schools WHERE id IN (${placeholders}) AND is_archived = 0 AND verification_status IN ('Verified', 'Provisional', 'Unverified')`
      )
      .all(...rawIds) as Array<Record<string, unknown>>;

    const institutions = rows.map((s) => {
      const id = Number(s.id);
      const programmes = db
        .prepare(
          `SELECT p.id, p.name, p.slug FROM school_programmes sp
           JOIN programmes p ON p.id = sp.programme_id
           WHERE sp.school_id = ? AND p.is_archived = 0 AND p.is_published = 1`
        )
        .all(id);
      const prospectuses = db
        .prepare(
          `SELECT id, academic_year, title, version_label, status, pdf_url, fees_summary
           FROM prospectuses WHERE school_id = ? AND status = 'Published' ORDER BY published_at DESC`
        )
        .all(id);
      return {
        ...s,
        training_programmes: parseJsonSafe<string[]>(s.training_programmes_json as string, []),
        gallery_images: parseJsonSafe<string[]>(s.gallery_images_json as string, []),
        programmes,
        prospectuses,
      };
    });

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
          youtube_url, other_url, logo_url, verification_status, verified_at, updated_at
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
    const prospectuses = db
      .prepare(
        `SELECT id, academic_year, title, version_label, status, reporting_date, orientation_info, uniform_notes, rules_notes, pdf_url, fees_summary, documents_json, items_json, published_at
         FROM prospectuses WHERE school_id = ? ORDER BY published_at DESC`
      )
      .all(id);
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

  router.get('/careers', (_req, res) => {
    const rows = db.prepare('SELECT * FROM career_pathways WHERE is_published = 1 ORDER BY title ASC').all() as Array<
      Record<string, unknown>
    >;
    res.json({
      careers: rows.map((c) => ({
        ...c,
        programmes: parseJsonSafe<string[]>(c.programmes_json as string, []),
        subjects: parseJsonSafe<string[]>(c.subjects_json as string, []),
        skills: parseJsonSafe<string[]>(c.skills_json as string, []),
        tertiary_courses: parseJsonSafe<string[]>(c.tertiary_courses_json as string, []),
        further_study: parseJsonSafe<string[]>(c.further_study_json as string, []),
        industries: parseJsonSafe<string[]>(c.industries_json as string, []),
        employment_areas: parseJsonSafe<string[]>(c.employment_areas_json as string, []),
        entrepreneurship: parseJsonSafe<string[]>(c.entrepreneurship_json as string, []),
      })),
    });
  });

  router.get('/prospectuses', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT p.*, s.name AS school_name
         FROM prospectuses p
         LEFT JOIN schools s ON s.id = p.school_id
         ORDER BY CASE WHEN p.status = 'Published' THEN 0 ELSE 1 END, p.academic_year DESC`
      )
      .all() as Array<Record<string, unknown>>;

    res.json({
      prospectuses: rows.map((r) => ({
        ...r,
        documents: parseJsonSafe<string[]>(r.documents_json as string, []),
        items: parseJsonSafe<Record<string, unknown>>(r.items_json as string, {}),
      })),
    });
  });

  router.get('/checklist/:sessionKey', (req, res) => {
    const key = String(req.params.sessionKey || '').slice(0, 80);
    if (!key) return res.status(400).json({error: 'Session key required.'});
    const row = db.prepare('SELECT * FROM checklist_progress WHERE session_key = ?').get(key) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      return res.json({progress: null});
    }
    return res.json({
      progress: {
        ...row,
        checked_items: parseJsonSafe<string[]>(row.checked_items_json as string, []),
      },
    });
  });

  router.put('/checklist/:sessionKey', (req, res) => {
    const key = String(req.params.sessionKey || '').slice(0, 80);
    if (!key) return res.status(400).json({error: 'Session key required.'});
    const {school_id, boarding_mode, selected_school_use_group, checked_items} = req.body || {};
    const mode = boarding_mode === 'Day' ? 'Day' : 'Boarding';
    const group = ['Group 1', 'Group 2', 'Group 3'].includes(selected_school_use_group)
      ? selected_school_use_group
      : 'Group 1';
    const checkedArr = Array.isArray(checked_items) ? checked_items.map(String) : [];

    db.prepare(
      `INSERT INTO checklist_progress (session_key, school_id, boarding_mode, selected_school_use_group, checked_items_json, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(session_key) DO UPDATE SET
         school_id = excluded.school_id,
         boarding_mode = excluded.boarding_mode,
         selected_school_use_group = excluded.selected_school_use_group,
         checked_items_json = excluded.checked_items_json,
         updated_at = datetime('now')`
    ).run(key, school_id ? Number(school_id) : null, mode, group, JSON.stringify(checkedArr));

    res.json({ok: true});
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
    const placement = typeof req.query.placement === 'string' ? req.query.placement : '';
    const today = new Date().toISOString().slice(0, 10);
    let sql = `
      SELECT id, advertiser_name, title, description, format, category, placement, destination_url, banner_url, school_id
      FROM advertisements
      WHERE approval_status = 'Approved' AND start_date <= ? AND end_date >= ?
    `;
    const params: unknown[] = [today, today];
    if (placement) {
      sql += ' AND placement = ?';
      params.push(placement);
    }
    sql += ' ORDER BY id DESC LIMIT 4';
    const ads = db.prepare(sql).all(...params);
    res.json({ads});
  });

  router.post('/ads/:id/event', formLimiter, (req, res) => {
    const id = Number(req.params.id);
    const {event_type, placement} = req.body || {};
    if (!Number.isInteger(id) || (event_type !== 'impression' && event_type !== 'click')) {
      return res.status(400).json({error: 'Invalid ad event.'});
    }
    const col = event_type === 'impression' ? 'impressions_count' : 'clicks_count';
    db.prepare(`UPDATE advertisements SET ${col} = ${col} + 1 WHERE id = ? AND approval_status = 'Approved'`).run(id);
    db.prepare('INSERT INTO ad_events (advertisement_id, event_type, placement) VALUES (?, ?, ?)').run(
      id,
      event_type,
      String(placement || '').slice(0, 80)
    );
    res.json({ok: true});
  });

  // Help & Support Submission (Private — never published)
  router.post('/support', formLimiter, (req, res) => {
    const {category, sender_name, sender_email, sender_phone, subject, message} = req.body || {};
    const allowedCategories = [
      'Technical Problem',
      'Incorrect Information',
      'Suggestion',
      'School Update Request',
      'General Support',
    ];
    if (!allowedCategories.includes(category)) {
      return res.status(400).json({error: 'Valid support category is required.'});
    }
    if (
      typeof sender_name !== 'string' ||
      sender_name.trim().length < 2 ||
      typeof sender_email !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender_email.trim()) ||
      typeof subject !== 'string' ||
      subject.trim().length < 3 ||
      typeof message !== 'string' ||
      message.trim().length < 10
    ) {
      return res.status(400).json({error: 'Please complete your name, valid email, subject, and message (at least 10 characters).'});
    }

    const ticketCode = `SHSG-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    db.prepare(
      `INSERT INTO support_requests (ticket_code, category, sender_name, sender_email, sender_phone, subject, message)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      ticketCode,
      category,
      sender_name.trim(),
      sender_email.trim(),
      typeof sender_phone === 'string' ? sender_phone.trim() : '',
      subject.trim(),
      message.trim()
    );

    res.status(201).json({
      ok: true,
      ticket_code: ticketCode,
      message: 'Your support request has been securely recorded. Our team will respond via email or phone.',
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
      favoriteSubjects = [],
      interests = [],
      talentsSkills = [],
      preferredActivities = [],
      academicInterests = [],
      workEnvironments = [],
      careerAmbitions = '',
    } = req.body || {};

    const toArr = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).trim()) : []);
    const selSubjects = toArr(favoriteSubjects);
    const selInterests = toArr(interests);
    const selSkills = toArr(talentsSkills);
    const selActivities = toArr(preferredActivities);
    const selAcademic = toArr(academicInterests);
    const selEnvs = toArr(workEnvironments);
    const ambitionText = typeof careerAmbitions === 'string' ? careerAmbitions.trim().toLowerCase() : '';

    if (selSubjects.length === 0 && selInterests.length === 0 && selSkills.length === 0) {
      return res.status(400).json({
        error: 'Please select at least one favourite subject, personal interest, or strength so we can generate tailored career suggestions.',
      });
    }

    const rows = db
      .prepare('SELECT * FROM career_assessment_tracks WHERE is_published = 1 ORDER BY sort_order ASC, id ASC')
      .all() as Array<Record<string, unknown>>;

    const hasSub = (needle: string) =>
      selSubjects.some((s) => s.toLowerCase().includes(needle.toLowerCase())) ||
      selAcademic.some((s) => s.toLowerCase().includes(needle.toLowerCase()));

    const scored = rows.map((r) => {
      const interestTags = parseJsonSafe<string[]>(r.interest_tags_json as string, []);
      const subjectTriggers = parseJsonSafe<string[]>(r.subject_triggers_json as string, []);
      const skillTriggers = parseJsonSafe<string[]>(r.skill_triggers_json as string, []);
      const envTags = parseJsonSafe<string[]>(r.environment_tags_json as string, []);
      const careerExamples = parseJsonSafe<string[]>(r.career_examples_json as string, []);

      let score = 0;
      const matchedReasons: string[] = [];

      const subjMatches = subjectTriggers.filter((t) =>
        [...selSubjects, ...selAcademic].some((s) => s.toLowerCase() === t.toLowerCase() || s.toLowerCase().includes(t.toLowerCase()) || t.toLowerCase().includes(s.toLowerCase()))
      );
      if (subjMatches.length > 0) {
        score += subjMatches.length * 4;
        matchedReasons.push(`Favourite subjects aligned: ${subjMatches.join(', ')}`);
      }

      const intMatches = interestTags.filter((t) =>
        [...selInterests, ...selActivities].some((i) => i.toLowerCase() === t.toLowerCase() || i.toLowerCase().includes(t.toLowerCase()))
      );
      if (intMatches.length > 0) {
        score += intMatches.length * 3;
        matchedReasons.push(`Interests & activities matched: ${intMatches.join(', ')}`);
      }

      const skillMatches = skillTriggers.filter((t) =>
        selSkills.some((sk) => sk.toLowerCase() === t.toLowerCase() || sk.toLowerCase().includes(t.toLowerCase()))
      );
      if (skillMatches.length > 0) {
        score += skillMatches.length * 3;
        matchedReasons.push(`Personal strengths: ${skillMatches.join(', ')}`);
      }

      const envMatches = envTags.filter((t) =>
        selEnvs.some((e) => e.toLowerCase() === t.toLowerCase() || e.toLowerCase().includes(t.toLowerCase()))
      );
      if (envMatches.length > 0) {
        score += envMatches.length * 2;
        matchedReasons.push(`Preferred work environment: ${envMatches.join(', ')}`);
      }

      // Specific Ghanaian subject synergy boosts
      const slug = String(r.slug);
      if (slug === 'engineering-architecture' && hasSub('math') && hasSub('phys')) score += 5;
      if (slug === 'medicine-allied-health' && hasSub('biol') && hasSub('chem')) score += 6;
      if (slug === 'computing-cybersecurity-ict' && (hasSub('comput') || hasSub('ict'))) score += 5;
      if (slug === 'business-finance-entrepreneurship' && (hasSub('busi') || hasSub('econ') || hasSub('account'))) score += 5;
      if (slug === 'agriculture-vet-environment' && hasSub('agri')) score += 5;
      if (slug === 'creative-arts-media-communication' && (hasSub('art') || hasSub('liter') || hasSub('music'))) score += 5;

      if (ambitionText) {
        const titleWords = String(r.title).toLowerCase().split(/\W+/).filter((w) => w.length > 3);
        const exampleMatch = careerExamples.some((c) => ambitionText.includes(c.toLowerCase().split(' ')[0]));
        if (exampleMatch || titleWords.some((w) => ambitionText.includes(w))) {
          score += 4;
          matchedReasons.push('Aligned with your stated career ambition');
        }
      }

      return {
        id: r.id,
        slug,
        title: String(r.title),
        score,
        why_suggested: String(r.why_suggested),
        matchedReasons,
        career_examples: careerExamples,
        shs_programmes: parseJsonSafe<string[]>(r.shs_programmes_json as string, []),
        subject_combinations: parseJsonSafe<string[]>(r.subject_combinations_json as string, []),
        tertiary_qualifications: parseJsonSafe<string[]>(r.tertiary_qualifications_json as string, []),
      };
    });

    scored.sort((a, b) => b.score - a.score);
    const topMatches = scored.filter((m) => m.score > 0).slice(0, 4);
    const recommendations = topMatches.length > 0 ? topMatches : scored.slice(0, 3);

    res.json({
      disclaimer:
        'EDUCATIONAL GUIDANCE ONLY: This assessment highlights suggested career clusters based on your stated interests and subjects. It is not a psychological test and does not guarantee admission or employment. Discuss options with a parent/guardian and a registered guidance counsellor.',
      recommendations,
    });
  });

  // --- EDUCATIONAL LEARNING CENTRE ---
  router.get('/learning-resources', (req, res) => {
    const {category, q, resource_type} = req.query;
    const conds: string[] = ['is_published = 1'];
    const params: unknown[] = [];
    if (typeof category === 'string' && category.trim() && category !== 'All') {
      conds.push('category = ?');
      params.push(category.trim());
    }
    if (typeof resource_type === 'string' && resource_type.trim() && resource_type !== 'All') {
      conds.push('resource_type = ?');
      params.push(resource_type.trim());
    }
    if (typeof q === 'string' && q.trim()) {
      const like = `%${q.trim()}%`;
      conds.push('(title LIKE ? OR subject LIKE ? OR summary LIKE ? OR category LIKE ?)');
      params.push(like, like, like, like);
    }

    const rows = db
      .prepare(`SELECT * FROM learning_resources WHERE ${conds.join(' AND ')} ORDER BY id DESC`)
      .all(...params);
    res.json({resources: rows});
  });

  // --- SCHOLARSHIPS & EDUCATIONAL OPPORTUNITIES ---
  router.get('/opportunities', (req, res) => {
    const {opportunity_type, q, include_expired} = req.query;
    const today = getAccraNow().date;
    const conds: string[] = ['is_published = 1'];
    const params: unknown[] = [];

    if (typeof opportunity_type === 'string' && opportunity_type.trim() && opportunity_type !== 'All') {
      conds.push('opportunity_type = ?');
      params.push(opportunity_type.trim());
    }
    if (typeof q === 'string' && q.trim()) {
      const like = `%${q.trim()}%`;
      conds.push('(title LIKE ? OR provider LIKE ? OR description LIKE ? OR eligibility LIKE ?)');
      params.push(like, like, like, like);
    }
    if (include_expired === 'false') {
      conds.push("(deadline = '' OR deadline >= ?)");
      params.push(today);
    }

    const rows = db
      .prepare(`SELECT * FROM opportunities WHERE ${conds.join(' AND ')} ORDER BY CASE WHEN deadline != '' AND deadline < ? THEN 1 ELSE 0 END ASC, deadline ASC, id DESC`)
      .all(...params, today) as Array<Record<string, unknown>>;

    res.json({
      opportunities: rows.map((r) => ({
        ...r,
        is_expired: Boolean(r.deadline && String(r.deadline) < today),
      })),
    });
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
    const isMinor = Boolean(b.is_minor);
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

    if (!category || !/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) || !/^\d{2}:\d{2}$/.test(appointmentTime) || !mode) {
      return res.status(400).json({error: 'Counselling category, date, time, and Telephone/Online mode are required.'});
    }
    if (isAccraDateTimeInPast(appointmentDate, appointmentTime)) {
      return res.status(400).json({error: 'Appointment date and time cannot be in the past (Ghana local time, Africa/Accra).'});
    }
    if (clientName.length < 2 || contactPhone.length < 7) {
      return res.status(400).json({error: 'Your full name and valid contact telephone number are required.'});
    }
    if (clientRole === 'Student' && isMinor) {
      if (!guardianConsentGiven || guardianName.length < 2 || guardianPhone.length < 7) {
        return res.status(400).json({
          error: 'Students under 18 require parent/guardian consent confirmation plus parent/guardian name and telephone number.',
        });
      }
    }

    const bookingRef = `SHSB-${Date.now().toString(36).toUpperCase().slice(-4)}${Math.floor(10 + Math.random() * 89)}`;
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
              contact_phone, contact_email, topic_summary, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`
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
            topicSummary.slice(0, 800)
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
                b.status, b.reschedule_reason, b.contact_phone, b.contact_email, b.created_at, b.updated_at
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

  return router;
}
