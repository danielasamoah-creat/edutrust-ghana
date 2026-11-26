import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

let dbInstance: Database.Database | null = null;

export function getDbPath(): string {
  const configured = process.env.DB_PATH || './data/shs-guide.db';
  return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
}

export function getDb(): Database.Database {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = getDbPath();
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, {recursive: true});
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');
  initSchema(db);
  migrateSchema(db);
  dbInstance = db;
  return db;
}

export function checkpointDb(db: Database.Database): void {
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } catch {
    // ignore transient checkpoint warnings
  }
}

export function closeDb(): void {
  if (dbInstance) {
    checkpointDb(dbInstance);
    dbInstance.close();
    dbInstance = null;
  }
}

export function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('super_admin', 'admin', 'counsellor', 'content_manager', 'teacher', 'viewer', 'public_user')) DEFAULT 'viewer',
      assigned_school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      mfa_secret TEXT,
      reset_token_hash TEXT,
      reset_expires_at TEXT,
      reset_attempts INTEGER NOT NULL DEFAULT 0,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS schools (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      region TEXT NOT NULL,
      district TEXT NOT NULL,
      town TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Unclassified',
      school_type TEXT NOT NULL DEFAULT 'Public',
      boarding_status TEXT NOT NULL CHECK (boarding_status IN ('Boarding', 'Day', 'Boarding & Day', 'Non-Residential')) DEFAULT 'Boarding & Day',
      gender_policy TEXT NOT NULL DEFAULT 'Mixed',
      directory_section TEXT NOT NULL CHECK (directory_section IN ('SHS', 'TVET', 'STEM', 'Technical University', 'Other Institutions')) DEFAULT 'SHS',
      institution_category TEXT NOT NULL DEFAULT 'Senior High Schools (SHS)',
      institution_type TEXT NOT NULL DEFAULT 'Senior High School',
      stem_classification TEXT NOT NULL DEFAULT '',
      stem_focus TEXT NOT NULL DEFAULT '',
      training_programmes_json TEXT NOT NULL DEFAULT '[]',
      qualification_offered TEXT NOT NULL DEFAULT '',
      accreditation_status TEXT NOT NULL DEFAULT '',
      source_of_info TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      facilities TEXT NOT NULL DEFAULT '',
      admission_requirements TEXT NOT NULL DEFAULT '',
      published_fees TEXT NOT NULL DEFAULT '',
      application_info TEXT NOT NULL DEFAULT '',
      gallery_images_json TEXT NOT NULL DEFAULT '[]',
      physical_address TEXT NOT NULL DEFAULT '',
      postal_address TEXT NOT NULL DEFAULT '',
      gps_location TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      alt_phone TEXT NOT NULL DEFAULT '',
      whatsapp TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      facebook_url TEXT NOT NULL DEFAULT '',
      instagram_url TEXT NOT NULL DEFAULT '',
      youtube_url TEXT NOT NULL DEFAULT '',
      other_url TEXT NOT NULL DEFAULT '',
      logo_url TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL CHECK (verification_status IN ('Verified', 'Provisional', 'Unverified', 'Pending Review', 'Archived')) DEFAULT 'Provisional',
      verified_at TEXT NOT NULL DEFAULT (date('now')),
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS programmes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      classification TEXT NOT NULL CHECK (classification IN ('Official SHS Programme', 'Learning Pathway', 'STEM Pathway', 'TVET Pathway')),
      description TEXT NOT NULL,
      objectives TEXT NOT NULL,
      core_subjects_json TEXT NOT NULL DEFAULT '[]',
      elective_subjects_json TEXT NOT NULL DEFAULT '[]',
      skills_json TEXT NOT NULL DEFAULT '[]',
      careers_json TEXT NOT NULL DEFAULT '[]',
      tertiary_courses_json TEXT NOT NULL DEFAULT '[]',
      further_study_json TEXT NOT NULL DEFAULT '[]',
      industries_json TEXT NOT NULL DEFAULT '[]',
      is_published INTEGER NOT NULL DEFAULT 1,
      is_archived INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      subject_type TEXT NOT NULL CHECK (subject_type IN ('Core', 'Elective', 'TVET')),
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS subject_combinations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      programme_id INTEGER NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      subjects_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL CHECK (status IN ('Approved', 'Recommended')) DEFAULT 'Approved',
      requirements TEXT NOT NULL DEFAULT '',
      conflicts_note TEXT NOT NULL DEFAULT '',
      careers_json TEXT NOT NULL DEFAULT '[]',
      tertiary_json TEXT NOT NULL DEFAULT '[]',
      is_published INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS school_programmes (
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      programme_id INTEGER NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
      entry_requirements TEXT NOT NULL DEFAULT '',
      cut_off_note TEXT NOT NULL DEFAULT 'Provisional guidance only; confirm official CSSPS requirements.',
      PRIMARY KEY (school_id, programme_id)
    );

    CREATE TABLE IF NOT EXISTS stem_topics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      domain TEXT NOT NULL,
      explanation TEXT NOT NULL,
      learning_pathways_json TEXT NOT NULL DEFAULT '[]',
      practical_activities_json TEXT NOT NULL DEFAULT '[]',
      project_ideas_json TEXT NOT NULL DEFAULT '[]',
      lab_opportunities TEXT NOT NULL DEFAULT '',
      related_programmes_json TEXT NOT NULL DEFAULT '[]',
      careers_json TEXT NOT NULL DEFAULT '[]',
      tertiary_courses_json TEXT NOT NULL DEFAULT '[]',
      is_published INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tvet_fields (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      distinction_note TEXT NOT NULL,
      overview TEXT NOT NULL,
      practical_skills_json TEXT NOT NULL DEFAULT '[]',
      tools_equipment_json TEXT NOT NULL DEFAULT '[]',
      careers_json TEXT NOT NULL DEFAULT '[]',
      entrepreneurship_json TEXT NOT NULL DEFAULT '[]',
      training_pathways_json TEXT NOT NULL DEFAULT '[]',
      certification_info TEXT NOT NULL DEFAULT '',
      is_published INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS prospectuses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      academic_year TEXT NOT NULL,
      title TEXT NOT NULL,
      version_label TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Published', 'Archived')) DEFAULT 'Published',
      reporting_date TEXT NOT NULL DEFAULT '',
      orientation_info TEXT NOT NULL DEFAULT '',
      uniform_notes TEXT NOT NULL DEFAULT '',
      rules_notes TEXT NOT NULL DEFAULT '',
      pdf_url TEXT NOT NULL DEFAULT '',
      fees_summary TEXT NOT NULL DEFAULT '',
      documents_json TEXT NOT NULL DEFAULT '[]',
      items_json TEXT NOT NULL DEFAULT '{}',
      published_at TEXT NOT NULL DEFAULT (date('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS checklist_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_key TEXT NOT NULL UNIQUE,
      school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      boarding_mode TEXT NOT NULL CHECK (boarding_mode IN ('Boarding', 'Day')) DEFAULT 'Boarding',
      selected_school_use_group TEXT NOT NULL DEFAULT 'Group 1',
      checked_items_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS eligibility_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      programme_id INTEGER REFERENCES programmes(id) ON DELETE CASCADE,
      rule_name TEXT NOT NULL,
      school_category TEXT NOT NULL DEFAULT 'All',
      max_aggregate_guidance INTEGER NOT NULL DEFAULT 24,
      required_core_subjects_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      is_provisional INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS candidates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      candidate_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      gender TEXT NOT NULL DEFAULT '',
      dob TEXT NOT NULL DEFAULT '',
      current_school TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL,
      district TEXT NOT NULL DEFAULT '',
      exam_year INTEGER NOT NULL,
      core_grades_json TEXT NOT NULL DEFAULT '{}',
      elective_grades_json TEXT NOT NULL DEFAULT '{}',
      aggregate_score INTEGER,
      preferred_programme TEXT NOT NULL DEFAULT '',
      preferred_school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      eligibility_status TEXT NOT NULL DEFAULT 'Pending Review',
      admin_notes TEXT NOT NULL DEFAULT '',
      assigned_teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS career_pathways (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      programmes_json TEXT NOT NULL DEFAULT '[]',
      subjects_json TEXT NOT NULL DEFAULT '[]',
      skills_json TEXT NOT NULL DEFAULT '[]',
      tertiary_courses_json TEXT NOT NULL DEFAULT '[]',
      further_study_json TEXT NOT NULL DEFAULT '[]',
      industries_json TEXT NOT NULL DEFAULT '[]',
      employment_areas_json TEXT NOT NULL DEFAULT '[]',
      entrepreneurship_json TEXT NOT NULL DEFAULT '[]',
      is_published INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_code TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL CHECK (category IN ('Technical Problem', 'Incorrect Information', 'Suggestion', 'School Update Request', 'General Support')),
      sender_name TEXT NOT NULL,
      sender_email TEXT NOT NULL,
      sender_phone TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Open', 'In Review', 'Resolved')) DEFAULT 'Open',
      admin_response TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS advertisers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      organization_name TEXT NOT NULL,
      category TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      contact_phone TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      is_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS advertisements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      advertiser_id INTEGER REFERENCES advertisers(id) ON DELETE SET NULL,
      advertiser_name TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      format TEXT NOT NULL CHECK (format IN ('Sponsored School Profile', 'Admission Announcement', 'Open-Day Promotion', 'Educational Banner', 'Sponsored Programme', 'Product Promotion', 'Advertiser Listing')),
      category TEXT NOT NULL,
      placement TEXT NOT NULL CHECK (placement IN ('Dashboard', 'School Directory', 'Programme Guide', 'STEM', 'TVET', 'Admission Prospectus', 'Career Guidance', 'Footer')),
      destination_url TEXT NOT NULL,
      banner_url TEXT NOT NULL DEFAULT '',
      school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      fee_ghs REAL NOT NULL DEFAULT 0,
      approval_status TEXT NOT NULL CHECK (approval_status IN ('Pending', 'Approved', 'Paused', 'Rejected', 'Expired')) DEFAULT 'Pending',
      impressions_count INTEGER NOT NULL DEFAULT 0,
      clicks_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ad_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      advertisement_id INTEGER NOT NULL REFERENCES advertisements(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL CHECK (event_type IN ('impression', 'click')),
      placement TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ad_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      advertisement_id INTEGER NOT NULL REFERENCES advertisements(id) ON DELETE CASCADE,
      provider TEXT NOT NULL CHECK (provider IN ('Manual', 'Paystack', 'Flutterwave', 'Hubtel')),
      reference TEXT NOT NULL UNIQUE,
      amount_ghs REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'GHS',
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Verified', 'Recorded', 'Failed')) DEFAULT 'Recorded',
      notes TEXT NOT NULL DEFAULT '',
      recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      webhook_payload_hash TEXT,
      verified_at TEXT,
      paid_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ad_enquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      organization_name TEXT NOT NULL,
      category TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      contact_phone TEXT NOT NULL DEFAULT '',
      desired_format TEXT NOT NULL,
      desired_placement TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('New', 'Contacted', 'Approved', 'Declined')) DEFAULT 'New',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS uploaded_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      category TEXT NOT NULL,
      school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_email TEXT NOT NULL DEFAULT 'system',
      actor_role TEXT NOT NULL DEFAULT 'system',
      action TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT '',
      target_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS counsellors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,
      title_credentials TEXT NOT NULL DEFAULT '',
      specialties_json TEXT NOT NULL DEFAULT '[]',
      categories_json TEXT NOT NULL DEFAULT '[]',
      bio TEXT NOT NULL DEFAULT '',
      modes_json TEXT NOT NULL DEFAULT '["Telephone","Online"]',
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Approved', 'Suspended')) DEFAULT 'Pending',
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS counsellor_availability (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      counsellor_id INTEGER NOT NULL REFERENCES counsellors(id) ON DELETE CASCADE,
      available_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('Telephone', 'Online', 'Both')) DEFAULT 'Both',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (counsellor_id, available_date, start_time)
    );

    CREATE TABLE IF NOT EXISTS counselling_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_ref TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      counsellor_id INTEGER REFERENCES counsellors(id) ON DELETE SET NULL,
      availability_id INTEGER REFERENCES counsellor_availability(id) ON DELETE SET NULL,
      appointment_date TEXT NOT NULL,
      appointment_time TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('Telephone', 'Online')) DEFAULT 'Telephone',
      client_name TEXT NOT NULL,
      client_role TEXT NOT NULL CHECK (client_role IN ('Student', 'Parent/Guardian')) DEFAULT 'Student',
      is_minor INTEGER NOT NULL DEFAULT 0,
      guardian_consent_given INTEGER NOT NULL DEFAULT 0,
      guardian_name TEXT NOT NULL DEFAULT '',
      guardian_phone TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL,
      contact_email TEXT NOT NULL DEFAULT '',
      topic_summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Confirmed', 'Rescheduled', 'Completed', 'Cancelled', 'Declined')) DEFAULT 'Pending',
      private_notes TEXT NOT NULL DEFAULT '',
      reschedule_reason TEXT NOT NULL DEFAULT '',
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS counselling_booking_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL REFERENCES counselling_bookings(id) ON DELETE CASCADE,
      booking_ref TEXT NOT NULL,
      action TEXT NOT NULL,
      previous_status TEXT NOT NULL DEFAULT '',
      new_status TEXT NOT NULL,
      previous_counsellor_id INTEGER,
      new_counsellor_id INTEGER,
      previous_availability_id INTEGER,
      new_availability_id INTEGER,
      previous_date TEXT NOT NULL DEFAULT '',
      previous_time TEXT NOT NULL DEFAULT '',
      new_date TEXT NOT NULL,
      new_time TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL DEFAULT '',
      actor_type TEXT NOT NULL DEFAULT 'system',
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_label TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS learning_resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      subject TEXT NOT NULL DEFAULT 'General',
      level_tag TEXT NOT NULL DEFAULT 'JHS & SHS',
      summary TEXT NOT NULL,
      content_body TEXT NOT NULL DEFAULT '',
      resource_type TEXT NOT NULL CHECK (resource_type IN ('Article', 'PDF', 'Video Link', 'External Resource')) DEFAULT 'Article',
      file_url TEXT NOT NULL DEFAULT '',
      external_url TEXT NOT NULL DEFAULT '',
      copyright_owner TEXT NOT NULL DEFAULT 'SHS Guide Editorial Team',
      copyright_confirmed INTEGER NOT NULL DEFAULT 0,
      source_attribution TEXT NOT NULL DEFAULT '',
      is_published INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS opportunities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      opportunity_type TEXT NOT NULL,
      provider TEXT NOT NULL,
      description TEXT NOT NULL,
      eligibility TEXT NOT NULL DEFAULT '',
      requirements TEXT NOT NULL DEFAULT '',
      deadline TEXT NOT NULL DEFAULT '',
      application_instructions TEXT NOT NULL DEFAULT '',
      official_link TEXT NOT NULL DEFAULT '',
      source_of_info TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL CHECK (verification_status IN ('Verified', 'Provisional', 'Unverified')) DEFAULT 'Provisional',
      is_published INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS career_assessment_tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      interest_tags_json TEXT NOT NULL DEFAULT '[]',
      subject_triggers_json TEXT NOT NULL DEFAULT '[]',
      skill_triggers_json TEXT NOT NULL DEFAULT '[]',
      environment_tags_json TEXT NOT NULL DEFAULT '[]',
      why_suggested TEXT NOT NULL,
      career_examples_json TEXT NOT NULL DEFAULT '[]',
      shs_programmes_json TEXT NOT NULL DEFAULT '[]',
      subject_combinations_json TEXT NOT NULL DEFAULT '[]',
      tertiary_qualifications_json TEXT NOT NULL DEFAULT '[]',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_published INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_schools_region ON schools(region);
    CREATE INDEX IF NOT EXISTS idx_schools_category ON schools(category);
    CREATE INDEX IF NOT EXISTS idx_schools_archived ON schools(is_archived);
    CREATE INDEX IF NOT EXISTS idx_candidates_region ON candidates(region);
    CREATE INDEX IF NOT EXISTS idx_candidates_year ON candidates(exam_year);
    CREATE INDEX IF NOT EXISTS idx_candidates_archived ON candidates(is_archived);
    CREATE INDEX IF NOT EXISTS idx_ads_placement_status ON advertisements(placement, approval_status);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs(created_at);
    CREATE INDEX IF NOT EXISTS idx_learning_category ON learning_resources(category);
    CREATE INDEX IF NOT EXISTS idx_opportunities_type ON opportunities(opportunity_type);
    CREATE INDEX IF NOT EXISTS idx_opportunities_deadline ON opportunities(deadline);
    CREATE INDEX IF NOT EXISTS idx_bookings_counsellor_status ON counselling_bookings(counsellor_id, status);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_active_booking_slot
      ON counselling_bookings(counsellor_id, appointment_date, appointment_time)
      WHERE counsellor_id IS NOT NULL AND status NOT IN ('Cancelled', 'Declined');
  `);

  const tableRows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{name: string}>;
  const tableSet = new Set(tableRows.map((t) => t.name));
  if (tableSet.has('counselling_booking_history')) {
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_booking_history_booking ON counselling_booking_history(booking_id, id DESC);
      CREATE INDEX IF NOT EXISTS idx_booking_history_ref ON counselling_booking_history(booking_ref);
    `);
  }

  const schoolCols = getColumnNames(db, 'schools');
  if (schoolCols.has('directory_section')) {
    db.exec('CREATE INDEX IF NOT EXISTS idx_schools_section ON schools(directory_section)');
  }
  if (schoolCols.has('verification_status')) {
    db.exec('CREATE INDEX IF NOT EXISTS idx_schools_verification ON schools(verification_status)');
  }
  if (schoolCols.has('institution_category')) {
    db.exec('CREATE INDEX IF NOT EXISTS idx_schools_inst_category ON schools(institution_category)');
  }
}

export function recordBookingHistory(
  db: Database.Database,
  entry: {
    bookingId: number;
    bookingRef: string;
    action: string;
    previousStatus?: string;
    newStatus: string;
    previousCounsellorId?: number | null;
    newCounsellorId?: number | null;
    previousAvailabilityId?: number | null;
    newAvailabilityId?: number | null;
    previousDate?: string;
    previousTime?: string;
    newDate: string;
    newTime: string;
    mode?: string;
    reason?: string;
    actorType: 'client' | 'counsellor' | 'admin' | 'system';
    actorUserId?: number | null;
    actorLabel?: string;
  }
): void {
  db.prepare(
    `INSERT INTO counselling_booking_history (
      booking_id, booking_ref, action, previous_status, new_status,
      previous_counsellor_id, new_counsellor_id,
      previous_availability_id, new_availability_id,
      previous_date, previous_time, new_date, new_time,
      mode, reason, actor_type, actor_user_id, actor_label
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.bookingId,
    entry.bookingRef,
    entry.action,
    entry.previousStatus ?? '',
    entry.newStatus,
    entry.previousCounsellorId ?? null,
    entry.newCounsellorId ?? null,
    entry.previousAvailabilityId ?? null,
    entry.newAvailabilityId ?? null,
    entry.previousDate ?? '',
    entry.previousTime ?? '',
    entry.newDate,
    entry.newTime,
    entry.mode ?? '',
    entry.reason ?? '',
    entry.actorType,
    entry.actorUserId ?? null,
    entry.actorLabel ?? ''
  );
}

function getColumnNames(db: Database.Database, table: string): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{name: string}>;
  return new Set(rows.map((r) => r.name));
}

export function migrateSchema(db: Database.Database): void {
  const migrations: Array<{version: number; name: string; disableForeignKeys?: boolean; run: () => void}> = [
    {
      version: 1,
      name: 'initial_schema_baseline',
      run: () => {
        // Baseline recorded safely for pre-existing databases
      },
    },
    {
      version: 2,
      name: 'security_reset_attempts_and_webhook_audit_columns',
      run: () => {
        const userCols = getColumnNames(db, 'users');
        if (!userCols.has('reset_attempts')) {
          db.exec('ALTER TABLE users ADD COLUMN reset_attempts INTEGER NOT NULL DEFAULT 0');
        }
        const payCols = getColumnNames(db, 'ad_payments');
        if (!payCols.has('webhook_payload_hash')) {
          db.exec('ALTER TABLE ad_payments ADD COLUMN webhook_payload_hash TEXT');
        }
        if (!payCols.has('verified_at')) {
          db.exec('ALTER TABLE ad_payments ADD COLUMN verified_at TEXT');
        }
        db.exec(`
          CREATE INDEX IF NOT EXISTS idx_candidates_archived ON candidates(is_archived);
          CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
        `);
      },
    },
    {
      version: 3,
      name: 'expand_directory_sections_stem_tvet_and_verification_states',
      disableForeignKeys: true,
      run: () => {
        const schoolCols = getColumnNames(db, 'schools');
        if (!schoolCols.has('directory_section')) {
          db.exec(`
            CREATE TABLE schools_new (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              code TEXT NOT NULL UNIQUE,
              name TEXT NOT NULL,
              region TEXT NOT NULL,
              district TEXT NOT NULL,
              town TEXT NOT NULL,
              category TEXT NOT NULL CHECK (category IN ('Category A', 'Category B', 'Category C', 'TVET', 'Special', 'STEM', 'Tertiary TVET', 'Unclassified')) DEFAULT 'Unclassified',
              school_type TEXT NOT NULL CHECK (school_type IN ('Public', 'Private', 'Technical / Vocational')) DEFAULT 'Public',
              boarding_status TEXT NOT NULL CHECK (boarding_status IN ('Boarding', 'Day', 'Boarding & Day', 'Non-Residential')) DEFAULT 'Boarding & Day',
              gender_policy TEXT NOT NULL DEFAULT 'Mixed',
              directory_section TEXT NOT NULL CHECK (directory_section IN ('SHS', 'TVET', 'STEM')) DEFAULT 'SHS',
              institution_type TEXT NOT NULL DEFAULT 'Senior High School',
              stem_classification TEXT NOT NULL DEFAULT '',
              stem_focus TEXT NOT NULL DEFAULT '',
              training_programmes_json TEXT NOT NULL DEFAULT '[]',
              qualification_offered TEXT NOT NULL DEFAULT '',
              accreditation_status TEXT NOT NULL DEFAULT '',
              source_of_info TEXT NOT NULL DEFAULT '',
              description TEXT NOT NULL,
              physical_address TEXT NOT NULL DEFAULT '',
              postal_address TEXT NOT NULL DEFAULT '',
              gps_location TEXT NOT NULL DEFAULT '',
              phone TEXT NOT NULL DEFAULT '',
              alt_phone TEXT NOT NULL DEFAULT '',
              whatsapp TEXT NOT NULL DEFAULT '',
              email TEXT NOT NULL DEFAULT '',
              website TEXT NOT NULL DEFAULT '',
              facebook_url TEXT NOT NULL DEFAULT '',
              instagram_url TEXT NOT NULL DEFAULT '',
              youtube_url TEXT NOT NULL DEFAULT '',
              other_url TEXT NOT NULL DEFAULT '',
              logo_url TEXT NOT NULL DEFAULT '',
              verification_status TEXT NOT NULL CHECK (verification_status IN ('Verified', 'Provisional', 'Pending Review', 'Archived')) DEFAULT 'Provisional',
              verified_at TEXT NOT NULL DEFAULT (date('now')),
              is_archived INTEGER NOT NULL DEFAULT 0,
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            INSERT INTO schools_new (
              id, code, name, region, district, town, category, school_type, boarding_status,
              gender_policy, directory_section, institution_type, stem_classification, stem_focus,
              training_programmes_json, qualification_offered, accreditation_status, source_of_info,
              description, physical_address, postal_address, gps_location, phone, alt_phone,
              whatsapp, email, website, facebook_url, instagram_url, youtube_url, other_url,
              logo_url, verification_status, verified_at, is_archived, created_at, updated_at
            )
            SELECT
              id, code, name, region, district, town, category, school_type, boarding_status,
              gender_policy,
              CASE WHEN category = 'TVET' THEN 'TVET' ELSE 'SHS' END,
              CASE
                WHEN category = 'TVET' THEN 'Technical Institute'
                WHEN name LIKE '%Technical%' THEN 'Senior High Technical School'
                ELSE 'Senior High School'
              END,
              CASE
                WHEN name LIKE '%PRESEC%' OR name LIKE '%Prempeh%' OR name LIKE '%Opoku Ware%'
                  OR name LIKE '%Mfantsipim%' OR name LIKE '%Wesley Girls%' OR name LIKE '%Achimota%'
                  OR name LIKE '%Aburi Girls%' OR name LIKE '%Augustine%' OR name LIKE '%Holy Child%'
                THEN 'SHS with Science & Technology Programme'
                ELSE ''
              END,
              CASE
                WHEN name LIKE '%PRESEC%' OR name LIKE '%Prempeh%' OR name LIKE '%Opoku Ware%'
                THEN 'NSMQ Science, Robotics & Engineering Clubs'
                WHEN category != 'TVET' AND (name LIKE '%Wesley Girls%' OR name LIKE '%Mfantsipim%' OR name LIKE '%Achimota%')
                THEN 'General Science, Computing & STEM Electives'
                ELSE ''
              END,
              '[]',
              CASE WHEN category = 'TVET' THEN 'CTVET National Certificate I & II / WASSCE Technical' ELSE 'WASSCE' END,
              CASE WHEN category = 'TVET' THEN 'CTVET / Ghana TVET Service' ELSE 'GES / CSSPS Recognised' END,
              'Pre-existing SHS Guide Institutional Catalog',
              description, physical_address, postal_address, gps_location, phone, alt_phone,
              whatsapp, email, website, facebook_url, instagram_url, youtube_url, other_url,
              logo_url,
              CASE WHEN is_archived = 1 THEN 'Archived' ELSE verification_status END,
              verified_at, is_archived, created_at, updated_at
            FROM schools;

            DROP TABLE schools;
            ALTER TABLE schools_new RENAME TO schools;
          `);
        }

        db.exec(`
          CREATE INDEX IF NOT EXISTS idx_schools_region ON schools(region);
          CREATE INDEX IF NOT EXISTS idx_schools_category ON schools(category);
          CREATE INDEX IF NOT EXISTS idx_schools_archived ON schools(is_archived);
          CREATE INDEX IF NOT EXISTS idx_schools_section ON schools(directory_section);
          CREATE INDEX IF NOT EXISTS idx_schools_verification ON schools(verification_status);
        `);
      },
    },
    {
      version: 4,
      name: 'separate_technical_universities_from_pre_tertiary_tvet',
      disableForeignKeys: true,
      run: () => {
        db.exec(`
          CREATE TABLE schools_v4 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            region TEXT NOT NULL,
            district TEXT NOT NULL,
            town TEXT NOT NULL,
            category TEXT NOT NULL CHECK (category IN ('Category A', 'Category B', 'Category C', 'TVET', 'Special', 'STEM', 'Tertiary TVET', 'Unclassified')) DEFAULT 'Unclassified',
            school_type TEXT NOT NULL CHECK (school_type IN ('Public', 'Private', 'Technical / Vocational')) DEFAULT 'Public',
            boarding_status TEXT NOT NULL CHECK (boarding_status IN ('Boarding', 'Day', 'Boarding & Day', 'Non-Residential')) DEFAULT 'Boarding & Day',
            gender_policy TEXT NOT NULL DEFAULT 'Mixed',
            directory_section TEXT NOT NULL CHECK (directory_section IN ('SHS', 'TVET', 'STEM', 'Technical University')) DEFAULT 'SHS',
            institution_type TEXT NOT NULL DEFAULT 'Senior High School',
            stem_classification TEXT NOT NULL DEFAULT '',
            stem_focus TEXT NOT NULL DEFAULT '',
            training_programmes_json TEXT NOT NULL DEFAULT '[]',
            qualification_offered TEXT NOT NULL DEFAULT '',
            accreditation_status TEXT NOT NULL DEFAULT '',
            source_of_info TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL,
            physical_address TEXT NOT NULL DEFAULT '',
            postal_address TEXT NOT NULL DEFAULT '',
            gps_location TEXT NOT NULL DEFAULT '',
            phone TEXT NOT NULL DEFAULT '',
            alt_phone TEXT NOT NULL DEFAULT '',
            whatsapp TEXT NOT NULL DEFAULT '',
            email TEXT NOT NULL DEFAULT '',
            website TEXT NOT NULL DEFAULT '',
            facebook_url TEXT NOT NULL DEFAULT '',
            instagram_url TEXT NOT NULL DEFAULT '',
            youtube_url TEXT NOT NULL DEFAULT '',
            other_url TEXT NOT NULL DEFAULT '',
            logo_url TEXT NOT NULL DEFAULT '',
            verification_status TEXT NOT NULL CHECK (verification_status IN ('Verified', 'Provisional', 'Pending Review', 'Archived')) DEFAULT 'Provisional',
            verified_at TEXT NOT NULL DEFAULT (date('now')),
            is_archived INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          INSERT INTO schools_v4
          SELECT
            id, code, name, region, district, town, category, school_type, boarding_status,
            gender_policy,
            CASE
              WHEN category = 'Tertiary TVET' OR institution_type = 'Technical University' THEN 'Technical University'
              ELSE directory_section
            END,
            institution_type, stem_classification, stem_focus,
            training_programmes_json, qualification_offered, accreditation_status, source_of_info,
            description, physical_address, postal_address, gps_location, phone, alt_phone,
            whatsapp, email, website, facebook_url, instagram_url, youtube_url, other_url,
            logo_url, verification_status, verified_at, is_archived, created_at, updated_at
          FROM schools;

          DROP TABLE schools;
          ALTER TABLE schools_v4 RENAME TO schools;

          CREATE INDEX IF NOT EXISTS idx_schools_region ON schools(region);
          CREATE INDEX IF NOT EXISTS idx_schools_category ON schools(category);
          CREATE INDEX IF NOT EXISTS idx_schools_archived ON schools(is_archived);
          CREATE INDEX IF NOT EXISTS idx_schools_section ON schools(directory_section);
          CREATE INDEX IF NOT EXISTS idx_schools_verification ON schools(verification_status);
        `);
      },
    },
    {
      version: 5,
      name: 'reconcile_technical_universities_section',
      run: () => {
        db.exec(`
          UPDATE schools
          SET directory_section = 'Technical University'
          WHERE (category = 'Tertiary TVET' OR institution_type = 'Technical University')
            AND directory_section != 'Technical University';
        `);
      },
    },
    {
      version: 6,
      name: 'comprehensive_platform_expansion_v6',
      disableForeignKeys: true,
      run: () => {
        // 1. Rebuild users with expanded role set
        db.exec(`
          CREATE TABLE users_v6 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL UNIQUE COLLATE NOCASE,
            full_name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('super_admin', 'admin', 'counsellor', 'content_manager', 'teacher', 'viewer', 'public_user')) DEFAULT 'viewer',
            assigned_school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
            is_active INTEGER NOT NULL DEFAULT 1,
            mfa_enabled INTEGER NOT NULL DEFAULT 0,
            mfa_secret TEXT,
            reset_token_hash TEXT,
            reset_expires_at TEXT,
            reset_attempts INTEGER NOT NULL DEFAULT 0,
            last_login_at TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          INSERT INTO users_v6 (
            id, email, full_name, password_hash, role, assigned_school_id,
            is_active, mfa_enabled, mfa_secret, reset_token_hash, reset_expires_at,
            reset_attempts, last_login_at, created_at, updated_at
          )
          SELECT
            id, email, full_name, password_hash, role, assigned_school_id,
            is_active, mfa_enabled, mfa_secret, reset_token_hash, reset_expires_at,
            reset_attempts, last_login_at, created_at, updated_at
          FROM users;

          DROP TABLE users;
          ALTER TABLE users_v6 RENAME TO users;
        `);

        // 2. Rebuild schools with 25-category support, Unverified state, and rich profile fields
        const schoolCols = getColumnNames(db, 'schools');
        if (!schoolCols.has('institution_category')) {
          db.exec(`
            CREATE TABLE schools_v6 (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              code TEXT NOT NULL UNIQUE,
              name TEXT NOT NULL,
              region TEXT NOT NULL,
              district TEXT NOT NULL,
              town TEXT NOT NULL,
              category TEXT NOT NULL DEFAULT 'Unclassified',
              school_type TEXT NOT NULL DEFAULT 'Public',
              boarding_status TEXT NOT NULL CHECK (boarding_status IN ('Boarding', 'Day', 'Boarding & Day', 'Non-Residential')) DEFAULT 'Boarding & Day',
              gender_policy TEXT NOT NULL DEFAULT 'Mixed',
              directory_section TEXT NOT NULL CHECK (directory_section IN ('SHS', 'TVET', 'STEM', 'Technical University', 'Other Institutions')) DEFAULT 'SHS',
              institution_category TEXT NOT NULL DEFAULT 'Senior High Schools (SHS)',
              institution_type TEXT NOT NULL DEFAULT 'Senior High School',
              stem_classification TEXT NOT NULL DEFAULT '',
              stem_focus TEXT NOT NULL DEFAULT '',
              training_programmes_json TEXT NOT NULL DEFAULT '[]',
              qualification_offered TEXT NOT NULL DEFAULT '',
              accreditation_status TEXT NOT NULL DEFAULT '',
              source_of_info TEXT NOT NULL DEFAULT '',
              description TEXT NOT NULL,
              facilities TEXT NOT NULL DEFAULT '',
              admission_requirements TEXT NOT NULL DEFAULT '',
              published_fees TEXT NOT NULL DEFAULT '',
              application_info TEXT NOT NULL DEFAULT '',
              gallery_images_json TEXT NOT NULL DEFAULT '[]',
              physical_address TEXT NOT NULL DEFAULT '',
              postal_address TEXT NOT NULL DEFAULT '',
              gps_location TEXT NOT NULL DEFAULT '',
              phone TEXT NOT NULL DEFAULT '',
              alt_phone TEXT NOT NULL DEFAULT '',
              whatsapp TEXT NOT NULL DEFAULT '',
              email TEXT NOT NULL DEFAULT '',
              website TEXT NOT NULL DEFAULT '',
              facebook_url TEXT NOT NULL DEFAULT '',
              instagram_url TEXT NOT NULL DEFAULT '',
              youtube_url TEXT NOT NULL DEFAULT '',
              other_url TEXT NOT NULL DEFAULT '',
              logo_url TEXT NOT NULL DEFAULT '',
              verification_status TEXT NOT NULL CHECK (verification_status IN ('Verified', 'Provisional', 'Unverified', 'Pending Review', 'Archived')) DEFAULT 'Provisional',
              verified_at TEXT NOT NULL DEFAULT (date('now')),
              is_archived INTEGER NOT NULL DEFAULT 0,
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            INSERT INTO schools_v6 (
              id, code, name, region, district, town, category, school_type, boarding_status,
              gender_policy, directory_section, institution_category, institution_type,
              stem_classification, stem_focus, training_programmes_json, qualification_offered,
              accreditation_status, source_of_info, description,
              facilities, admission_requirements, published_fees, application_info, gallery_images_json,
              physical_address, postal_address, gps_location, phone, alt_phone, whatsapp, email,
              website, facebook_url, instagram_url, youtube_url, other_url, logo_url,
              verification_status, verified_at, is_archived, created_at, updated_at
            )
            SELECT
              id, code, name, region, district, town, category, school_type, boarding_status,
              gender_policy, directory_section,
              CASE
                WHEN directory_section = 'Technical University' THEN 'Technical Universities'
                WHEN directory_section = 'TVET' THEN 'Technical and Vocational Education and Training (TVET)'
                WHEN directory_section = 'STEM' THEN 'STEM Schools'
                WHEN category = 'Special' THEN 'Special Education Institutions'
                WHEN school_type = 'Private' THEN 'Private Schools'
                ELSE 'Senior High Schools (SHS)'
              END,
              institution_type, stem_classification, stem_focus, training_programmes_json, qualification_offered,
              accreditation_status, source_of_info, description,
              '', '', '', '', '[]',
              physical_address, postal_address, gps_location, phone, alt_phone, whatsapp, email,
              website, facebook_url, instagram_url, youtube_url, other_url, logo_url,
              verification_status, verified_at, is_archived, created_at, updated_at
            FROM schools;

            DROP TABLE schools;
            ALTER TABLE schools_v6 RENAME TO schools;

            CREATE INDEX IF NOT EXISTS idx_schools_region ON schools(region);
            CREATE INDEX IF NOT EXISTS idx_schools_category ON schools(category);
            CREATE INDEX IF NOT EXISTS idx_schools_archived ON schools(is_archived);
            CREATE INDEX IF NOT EXISTS idx_schools_section ON schools(directory_section);
            CREATE INDEX IF NOT EXISTS idx_schools_verification ON schools(verification_status);
            CREATE INDEX IF NOT EXISTS idx_schools_inst_category ON schools(institution_category);
          `);
        }

        // 3. Extend prospectuses table cleanly
        const prospCols = getColumnNames(db, 'prospectuses');
        if (!prospCols.has('pdf_url')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN pdf_url TEXT NOT NULL DEFAULT ''");
        }
        if (!prospCols.has('fees_summary')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN fees_summary TEXT NOT NULL DEFAULT ''");
        }

        // 4. Create new expansion tables & indexes idempotently
        db.exec(`
          CREATE TABLE IF NOT EXISTS counsellors (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
            display_name TEXT NOT NULL,
            title_credentials TEXT NOT NULL DEFAULT '',
            specialties_json TEXT NOT NULL DEFAULT '[]',
            categories_json TEXT NOT NULL DEFAULT '[]',
            bio TEXT NOT NULL DEFAULT '',
            modes_json TEXT NOT NULL DEFAULT '["Telephone","Online"]',
            status TEXT NOT NULL CHECK (status IN ('Pending', 'Approved', 'Suspended')) DEFAULT 'Pending',
            approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
            approved_at TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE TABLE IF NOT EXISTS counsellor_availability (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            counsellor_id INTEGER NOT NULL REFERENCES counsellors(id) ON DELETE CASCADE,
            available_date TEXT NOT NULL,
            start_time TEXT NOT NULL,
            end_time TEXT NOT NULL,
            mode TEXT NOT NULL CHECK (mode IN ('Telephone', 'Online', 'Both')) DEFAULT 'Both',
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE (counsellor_id, available_date, start_time)
          );

          CREATE TABLE IF NOT EXISTS counselling_bookings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            booking_ref TEXT NOT NULL UNIQUE,
            category TEXT NOT NULL,
            counsellor_id INTEGER REFERENCES counsellors(id) ON DELETE SET NULL,
            availability_id INTEGER REFERENCES counsellor_availability(id) ON DELETE SET NULL,
            appointment_date TEXT NOT NULL,
            appointment_time TEXT NOT NULL,
            mode TEXT NOT NULL CHECK (mode IN ('Telephone', 'Online')) DEFAULT 'Telephone',
            client_name TEXT NOT NULL,
            client_role TEXT NOT NULL CHECK (client_role IN ('Student', 'Parent/Guardian')) DEFAULT 'Student',
            is_minor INTEGER NOT NULL DEFAULT 0,
            guardian_consent_given INTEGER NOT NULL DEFAULT 0,
            guardian_name TEXT NOT NULL DEFAULT '',
            guardian_phone TEXT NOT NULL DEFAULT '',
            contact_phone TEXT NOT NULL,
            contact_email TEXT NOT NULL DEFAULT '',
            topic_summary TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL CHECK (status IN ('Pending', 'Confirmed', 'Rescheduled', 'Completed', 'Cancelled', 'Declined')) DEFAULT 'Pending',
            private_notes TEXT NOT NULL DEFAULT '',
            reschedule_reason TEXT NOT NULL DEFAULT '',
            updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE TABLE IF NOT EXISTS learning_resources (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slug TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            subject TEXT NOT NULL DEFAULT 'General',
            level_tag TEXT NOT NULL DEFAULT 'JHS & SHS',
            summary TEXT NOT NULL,
            content_body TEXT NOT NULL DEFAULT '',
            resource_type TEXT NOT NULL CHECK (resource_type IN ('Article', 'PDF', 'Video Link', 'External Resource')) DEFAULT 'Article',
            file_url TEXT NOT NULL DEFAULT '',
            external_url TEXT NOT NULL DEFAULT '',
            copyright_owner TEXT NOT NULL DEFAULT 'SHS Guide Editorial Team',
            copyright_confirmed INTEGER NOT NULL DEFAULT 0,
            source_attribution TEXT NOT NULL DEFAULT '',
            is_published INTEGER NOT NULL DEFAULT 1,
            created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE TABLE IF NOT EXISTS opportunities (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slug TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            opportunity_type TEXT NOT NULL,
            provider TEXT NOT NULL,
            description TEXT NOT NULL,
            eligibility TEXT NOT NULL DEFAULT '',
            requirements TEXT NOT NULL DEFAULT '',
            deadline TEXT NOT NULL DEFAULT '',
            application_instructions TEXT NOT NULL DEFAULT '',
            official_link TEXT NOT NULL DEFAULT '',
            source_of_info TEXT NOT NULL DEFAULT '',
            verification_status TEXT NOT NULL CHECK (verification_status IN ('Verified', 'Provisional', 'Unverified')) DEFAULT 'Provisional',
            is_published INTEGER NOT NULL DEFAULT 1,
            created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE TABLE IF NOT EXISTS career_assessment_tracks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slug TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            interest_tags_json TEXT NOT NULL DEFAULT '[]',
            subject_triggers_json TEXT NOT NULL DEFAULT '[]',
            skill_triggers_json TEXT NOT NULL DEFAULT '[]',
            environment_tags_json TEXT NOT NULL DEFAULT '[]',
            why_suggested TEXT NOT NULL,
            career_examples_json TEXT NOT NULL DEFAULT '[]',
            shs_programmes_json TEXT NOT NULL DEFAULT '[]',
            subject_combinations_json TEXT NOT NULL DEFAULT '[]',
            tertiary_qualifications_json TEXT NOT NULL DEFAULT '[]',
            sort_order INTEGER NOT NULL DEFAULT 0,
            is_published INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE INDEX IF NOT EXISTS idx_learning_category ON learning_resources(category);
          CREATE INDEX IF NOT EXISTS idx_opportunities_type ON opportunities(opportunity_type);
          CREATE INDEX IF NOT EXISTS idx_opportunities_deadline ON opportunities(deadline);
          CREATE INDEX IF NOT EXISTS idx_bookings_counsellor_status ON counselling_bookings(counsellor_id, status);
          CREATE UNIQUE INDEX IF NOT EXISTS idx_active_booking_slot
            ON counselling_bookings(counsellor_id, appointment_date, appointment_time)
            WHERE counsellor_id IS NOT NULL AND status NOT IN ('Cancelled', 'Declined');
        `);
      },
    },
    {
      version: 7,
      name: 'counselling_schedule_integrity_and_history',
      run: () => {
        db.exec(`
          CREATE TABLE IF NOT EXISTS counselling_booking_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            booking_id INTEGER NOT NULL REFERENCES counselling_bookings(id) ON DELETE CASCADE,
            booking_ref TEXT NOT NULL,
            action TEXT NOT NULL,
            previous_status TEXT NOT NULL DEFAULT '',
            new_status TEXT NOT NULL,
            previous_counsellor_id INTEGER,
            new_counsellor_id INTEGER,
            previous_availability_id INTEGER,
            new_availability_id INTEGER,
            previous_date TEXT NOT NULL DEFAULT '',
            previous_time TEXT NOT NULL DEFAULT '',
            new_date TEXT NOT NULL,
            new_time TEXT NOT NULL,
            mode TEXT NOT NULL DEFAULT '',
            reason TEXT NOT NULL DEFAULT '',
            actor_type TEXT NOT NULL DEFAULT 'system',
            actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            actor_label TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE INDEX IF NOT EXISTS idx_booking_history_booking ON counselling_booking_history(booking_id, id DESC);
          CREATE INDEX IF NOT EXISTS idx_booking_history_ref ON counselling_booking_history(booking_ref);

          CREATE UNIQUE INDEX IF NOT EXISTS idx_active_booking_slot
            ON counselling_bookings(counsellor_id, appointment_date, appointment_time)
            WHERE counsellor_id IS NOT NULL AND status NOT IN ('Cancelled', 'Declined');

          INSERT INTO counselling_booking_history (
            booking_id, booking_ref, action, previous_status, new_status,
            previous_counsellor_id, new_counsellor_id,
            previous_availability_id, new_availability_id,
            previous_date, previous_time, new_date, new_time,
            mode, reason, actor_type, actor_label, created_at
          )
          SELECT
            cb.id, cb.booking_ref, 'BOOKING_CREATED', '', cb.status,
            NULL, cb.counsellor_id,
            NULL, cb.availability_id,
            '', '', cb.appointment_date, cb.appointment_time,
            cb.mode, cb.reschedule_reason, 'system', 'Migration v7 baseline', cb.created_at
          FROM counselling_bookings cb
          WHERE NOT EXISTS (
            SELECT 1 FROM counselling_booking_history h WHERE h.booking_id = cb.id
          );
        `);
      },
    },
    {
      version: 8,
      name: 'rebrand_to_eduguide_ghana',
      run: () => {
        db.prepare(
          `UPDATE app_settings
           SET value = 'EduGuide Ghana', updated_at = datetime('now')
           WHERE key = 'platform_name' AND (value = 'SHS Guide' OR TRIM(value) = '')`
        ).run();

        db.prepare(
          `UPDATE app_settings
           SET value = 'EduGuide Ghana is an independent educational guidance platform serving learners, parents, and educators across Ghana. It is not owned, operated, or endorsed by WAEC, GES, NaCCA, NaSIA, CTVET, GTEC, or CSSPS.',
               updated_at = datetime('now')
           WHERE key = 'independence_disclaimer' AND value LIKE 'SHS Guide%'`
        ).run();

        const upsertSetting = db.prepare(
          `INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)`
        );
        upsertSetting.run('platform_tagline', 'Your Gateway to Educational Opportunities');
        upsertSetting.run('platform_slogan', 'Discover. Learn. Choose. Succeed.');

        db.prepare(
          `UPDATE learning_resources
           SET copyright_owner = 'EduGuide Ghana Editorial Team', updated_at = datetime('now')
           WHERE copyright_owner = 'SHS Guide Editorial Team'`
        ).run();

        db.prepare(
          `UPDATE learning_resources
           SET source_attribution = 'EduGuide Ghana Original Educational Guide', updated_at = datetime('now')
           WHERE source_attribution = 'SHS Guide Original Educational Guide'`
        ).run();
      },
    },
    {
      version: 9,
      name: 'rebrand_to_edutrust_ghana',
      run: () => {
        db.prepare(
          `UPDATE app_settings
           SET value = 'EduTrust Ghana', updated_at = datetime('now')
           WHERE key = 'platform_name' AND value IN ('SHS Guide', 'EduGuide Ghana', '')`
        ).run();

        db.prepare(
          `INSERT INTO app_settings (key, value, updated_at)
           VALUES ('platform_tagline', 'Your Trusted Partner in Education', datetime('now'))
           ON CONFLICT(key) DO UPDATE SET
             value = CASE
               WHEN TRIM(app_settings.value) = '' OR app_settings.value = 'Your Gateway to Educational Opportunities'
               THEN 'Your Trusted Partner in Education'
               ELSE app_settings.value
             END,
             updated_at = datetime('now')`
        ).run();

        db.prepare(
          `INSERT OR IGNORE INTO app_settings (key, value) VALUES ('platform_slogan', 'Discover. Learn. Choose. Succeed.')`
        ).run();

        db.prepare(
          `UPDATE app_settings
           SET value = 'EduTrust Ghana is an independent educational guidance platform serving learners, parents, and educators across Ghana. It is not owned, operated, or endorsed by WAEC, GES, NaCCA, NaSIA, CTVET, GTEC, or CSSPS.',
               updated_at = datetime('now')
           WHERE key = 'independence_disclaimer' AND (value LIKE 'SHS Guide%' OR value LIKE 'EduGuide Ghana%')`
        ).run();

        db.prepare(
          `UPDATE learning_resources
           SET copyright_owner = 'EduTrust Ghana Editorial Team', updated_at = datetime('now')
           WHERE copyright_owner IN ('SHS Guide Editorial Team', 'EduGuide Ghana Editorial Team')`
        ).run();

        db.prepare(
          `UPDATE learning_resources
           SET source_attribution = 'EduTrust Ghana Original Educational Guide', updated_at = datetime('now')
           WHERE source_attribution IN ('SHS Guide Original Educational Guide', 'EduGuide Ghana Original Educational Guide')`
        ).run();
      },
    },
    {
      version: 10,
      name: 'stage4_directory_categories_and_classification',
      run: () => {
        db.exec(`
          CREATE TABLE IF NOT EXISTS institution_categories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slug TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL UNIQUE,
            description TEXT NOT NULL DEFAULT '',
            regulator TEXT NOT NULL DEFAULT '',
            default_section TEXT NOT NULL CHECK (default_section IN ('SHS', 'TVET', 'STEM', 'Technical University', 'Other Institutions')) DEFAULT 'Other Institutions',
            display_order INTEGER NOT NULL DEFAULT 0,
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          CREATE INDEX IF NOT EXISTS idx_institution_categories_active ON institution_categories(is_active, display_order);
        `);

        const canonicalCategories: Array<[string, string, string, string, string, number]> = [
          ['basic-schools', 'Basic Schools (KG, Primary and JHS)', 'Pre-primary (KG), Primary, and Junior High Schools (BECE level).', 'GES / NaSIA', 'Other Institutions', 1],
          ['senior-high-schools', 'Senior High Schools (SHS)', 'Public SHS, SHTS, and licensed private second-cycle high schools.', 'GES / CSSPS / NaSIA', 'SHS', 2],
          ['tvet-institutes', 'Technical and Vocational Education and Training (TVET)', 'Pre-tertiary technical institutes and vocational training centres.', 'CTVET / Ghana TVET Service', 'TVET', 3],
          ['stem-schools', 'STEM Schools', 'Dedicated National STEM academies and specialist science-technology campuses.', 'MoE / GES', 'STEM', 4],
          ['public-universities', 'Public Universities', 'Public chartered degree-awarding universities in Ghana.', 'GTEC', 'Other Institutions', 5],
          ['private-universities', 'Private Universities', 'Chartered and accredited private universities and university colleges.', 'GTEC', 'Other Institutions', 6],
          ['technical-universities', 'Technical Universities', 'Public technical universities established under the Technical Universities Act.', 'GTEC', 'Technical University', 7],
          ['colleges-of-education', 'Colleges of Education', 'Teacher education colleges offering B.Ed basic and secondary teacher preparation.', 'GTEC / NTC', 'Other Institutions', 8],
          ['nursing-midwifery', 'Nursing and Midwifery Training Institutions', 'Ministry of Health / NMC-recognised nursing, midwifery, and community health colleges.', 'MoH / NMC Ghana', 'Other Institutions', 9],
          ['agricultural-colleges', 'Agricultural Colleges and Institutions', 'Agricultural, veterinary, cocoa, and forestry training colleges.', 'MoFA / GTEC', 'Other Institutions', 10],
          ['maritime-aviation', 'Maritime and Aviation Training Institutions', 'Maritime navigation, marine engineering, and civil aviation training institutions.', 'GMA / GCAA / GTEC', 'Other Institutions', 11],
          ['hospitality-tourism', 'Hospitality and Tourism Schools', 'Culinary arts, hotel management, catering, and tourism institutes.', 'CTVET / GTA', 'Other Institutions', 12],
          ['ict-technology-centres', 'ICT and Technology Training Centres', 'Dedicated software, networking, cybersecurity, and digital skills academies.', 'MoCD / CTVET', 'Other Institutions', 13],
          ['media-communication', 'Media and Communication Schools', 'Journalism, public relations, broadcasting, and communication institutes.', 'GTEC / CTVET', 'Other Institutions', 14],
          ['art-music-creative', 'Art, Music and Creative Institutions', 'Film, theatre, fine arts, music, animation, and industrial design academies.', 'GTEC / CTVET', 'Other Institutions', 15],
          ['sports-academies', 'Sports Academies', 'Residential and day athletics-plus-academics development academies.', 'NaSIA / NSA', 'Other Institutions', 16],
          ['language-schools', 'Language Schools', 'Modern language, bilingual translation, and interpretation institutes.', 'GTEC / Cultural Bodies', 'Other Institutions', 17],
          ['professional-training', 'Professional Training Institutions', 'Statutory legal, accountancy, banking, and civil service institutes.', 'General Legal Council / GTEC', 'Other Institutions', 18],
          ['special-education', 'Special Education Institutions', 'Schools for learners with visual, hearing, or other special educational needs.', 'GES Special Education Division', 'Other Institutions', 19],
          ['apprenticeship-skills', 'Apprenticeship and Skills Training Centres', 'NVTI, informal trade, craft, and competency-based skills centres.', 'CTVET / NVTI', 'TVET', 20],
          ['adult-continuing-education', 'Adult and Continuing Education Centres', 'Distance learning, mature-entry access, and adult literacy centres.', 'GTEC / Non-Formal Education', 'Other Institutions', 21],
          ['international-schools', 'International Schools', 'IB, Cambridge IGCSE/A-Level, and international curriculum campuses.', 'NaSIA / CIS / IB / Cambridge', 'Other Institutions', 22],
          ['private-career-academies', 'Private Career and Vocational Academies', 'Private fashion, beauty, hospitality, and short-cycle vocational academies.', 'CTVET / NaSIA', 'Other Institutions', 23],
        ];

        const catStmt = db.prepare(`
          INSERT OR IGNORE INTO institution_categories
            (slug, name, description, regulator, default_section, display_order, is_active)
          VALUES (?, ?, ?, ?, ?, ?, 1)
        `);
        for (const row of canonicalCategories) {
          catStmt.run(...row);
        }

        // Repair previously defaulted institution_category values on existing institutions
        db.exec(`
          UPDATE schools
          SET institution_category = 'STEM Schools'
          WHERE directory_section = 'STEM' AND institution_category = 'Senior High Schools (SHS)';

          UPDATE schools
          SET institution_category = 'Technical Universities'
          WHERE directory_section = 'Technical University' AND institution_category = 'Senior High Schools (SHS)';

          UPDATE schools
          SET institution_category = 'Apprenticeship and Skills Training Centres'
          WHERE directory_section = 'TVET' AND institution_type = 'Skills Training Centre' AND institution_category = 'Senior High Schools (SHS)';

          UPDATE schools
          SET institution_category = 'Technical and Vocational Education and Training (TVET)'
          WHERE directory_section = 'TVET' AND institution_category = 'Senior High Schools (SHS)';

          UPDATE schools
          SET institution_category = 'International Schools'
          WHERE institution_type LIKE '%International%' AND institution_category = 'Senior High Schools (SHS)';

          UPDATE schools
          SET institution_category = 'Basic Schools (KG, Primary and JHS)'
          WHERE institution_category = 'Basic Schools (KG, Primary & JHS)';

          UPDATE schools
          SET institution_category = 'Agricultural Colleges and Institutions'
          WHERE institution_category = 'Agricultural Colleges';

          UPDATE schools
          SET institution_category = 'ICT and Technology Training Centres'
          WHERE institution_category = 'ICT and Computer Training Centres';

          UPDATE schools
          SET institution_category = 'Adult and Continuing Education Centres'
          WHERE institution_category = 'Adult Education Centres';
        `);
      },
    },
  ];

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{version: number}>;
  const applied = new Set(appliedRows.map((r) => r.version));

  for (const m of migrations) {
    if (applied.has(m.version)) continue;

    if (m.disableForeignKeys) {
      db.pragma('foreign_keys = OFF');
    }
    try {
      const tx = db.transaction(() => {
        m.run();
        db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(m.version, m.name);
      });
      tx();
      if (m.disableForeignKeys) {
        const fkViolations = db.pragma('foreign_key_check') as Array<unknown>;
        if (fkViolations.length > 0) {
          throw new Error(`Foreign key integrity check failed after migration v${m.version}: ${JSON.stringify(fkViolations)}`);
        }
      }
    } finally {
      if (m.disableForeignKeys) {
        db.pragma('foreign_keys = ON');
      }
    }
  }
}
