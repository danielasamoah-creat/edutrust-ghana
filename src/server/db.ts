import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import {applyCareerPathwayEnrichments} from './careerEnrichments.ts';

let dbInstance: Database.Database | null = null;

export function getDbPath(): string {
  const configured = process.env.DB_PATH || './data/shs-guide.db';
  return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
}

export function getDataDir(): string {
  return path.dirname(getDbPath());
}

export function getUploadsDir(): string {
  const configured = process.env.UPLOADS_DIR?.trim() || './uploads';
  return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
}

export function getSupportAttachmentsDir(): string {
  const configured = process.env.SUPPORT_ATTACHMENTS_DIR?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
  }
  return path.join(getDataDir(), 'support-attachments');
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
      mfa_pending_secret TEXT,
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
      institution_tier TEXT NOT NULL DEFAULT 'SHS',
      education_level TEXT NOT NULL DEFAULT '',
      requirement_scope TEXT NOT NULL DEFAULT 'General Recommended Guidance',
      region TEXT NOT NULL DEFAULT 'National (All Regions)',
      academic_year TEXT NOT NULL,
      title TEXT NOT NULL,
      version_label TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Published', 'Archived')) DEFAULT 'Published',
      reporting_date TEXT NOT NULL DEFAULT '',
      orientation_info TEXT NOT NULL DEFAULT '',
      uniform_notes TEXT NOT NULL DEFAULT '',
      rules_notes TEXT NOT NULL DEFAULT '',
      admission_requirements TEXT NOT NULL DEFAULT '',
      minimum_qualifications TEXT NOT NULL DEFAULT '',
      required_subjects TEXT NOT NULL DEFAULT '',
      application_procedure TEXT NOT NULL DEFAULT '',
      application_deadline TEXT NOT NULL DEFAULT '',
      official_portal_url TEXT NOT NULL DEFAULT '',
      contact_info TEXT NOT NULL DEFAULT '',
      source_attribution TEXT NOT NULL DEFAULT '',
      pdf_url TEXT NOT NULL DEFAULT '',
      distribution_permission TEXT NOT NULL DEFAULT 'Authorised Download',
      copyright_confirmed INTEGER NOT NULL DEFAULT 1,
      is_featured INTEGER NOT NULL DEFAULT 0,
      download_count INTEGER NOT NULL DEFAULT 0,
      view_count INTEGER NOT NULL DEFAULT 0,
      fees_summary TEXT NOT NULL DEFAULT '',
      documents_json TEXT NOT NULL DEFAULT '[]',
      items_json TEXT NOT NULL DEFAULT '{}',
      published_at TEXT NOT NULL DEFAULT (date('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS checklist_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_key TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      active_prospectus_id INTEGER REFERENCES prospectuses(id) ON DELETE SET NULL,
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
      career_category TEXT NOT NULL DEFAULT '',
      secondary_categories_json TEXT NOT NULL DEFAULT '[]',
      description TEXT NOT NULL,
      responsibilities_json TEXT NOT NULL DEFAULT '[]',
      required_qualifications TEXT NOT NULL DEFAULT '',
      programmes_json TEXT NOT NULL DEFAULT '[]',
      subjects_json TEXT NOT NULL DEFAULT '[]',
      skills_json TEXT NOT NULL DEFAULT '[]',
      tertiary_courses_json TEXT NOT NULL DEFAULT '[]',
      tvet_pathways_json TEXT NOT NULL DEFAULT '[]',
      certifications_json TEXT NOT NULL DEFAULT '[]',
      further_study_json TEXT NOT NULL DEFAULT '[]',
      industries_json TEXT NOT NULL DEFAULT '[]',
      employment_areas_json TEXT NOT NULL DEFAULT '[]',
      entrepreneurship_json TEXT NOT NULL DEFAULT '[]',
      career_progression_json TEXT NOT NULL DEFAULT '[]',
      is_published INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_code TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      category TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      sender_email TEXT NOT NULL,
      sender_phone TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      target_reference TEXT NOT NULL DEFAULT '',
      attachment_name TEXT NOT NULL DEFAULT '',
      attachment_stored_name TEXT NOT NULL DEFAULT '',
      attachment_mime TEXT NOT NULL DEFAULT '',
      attachment_size_bytes INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('Open', 'In Review', 'Awaiting User', 'Resolved', 'Closed')) DEFAULT 'Open',
      priority TEXT NOT NULL CHECK (priority IN ('Low', 'Normal', 'High', 'Urgent')) DEFAULT 'Normal',
      assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_to_name TEXT NOT NULL DEFAULT '',
      admin_response TEXT NOT NULL DEFAULT '',
      resolved_at TEXT NOT NULL DEFAULT '',
      closed_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_ticket_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL REFERENCES support_requests(id) ON DELETE CASCADE,
      sender_role TEXT NOT NULL CHECK (sender_role IN ('user', 'staff')),
      sender_name TEXT NOT NULL,
      sender_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_faqs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_published INTEGER NOT NULL DEFAULT 1,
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
      is_test_data INTEGER NOT NULL DEFAULT 0,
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
      is_archived INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT NOT NULL DEFAULT '',
      archived_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      is_test_data INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ad_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      advertisement_id INTEGER NOT NULL REFERENCES advertisements(id) ON DELETE RESTRICT,
      event_type TEXT NOT NULL CHECK (event_type IN ('impression', 'click')),
      placement TEXT NOT NULL DEFAULT '',
      visitor_hash TEXT NOT NULL DEFAULT '',
      is_test_data INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ad_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      advertisement_id INTEGER NOT NULL REFERENCES advertisements(id) ON DELETE RESTRICT,
      provider TEXT NOT NULL CHECK (provider IN ('Manual', 'Paystack', 'Flutterwave', 'Hubtel')),
      reference TEXT NOT NULL UNIQUE,
      amount_ghs REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'GHS',
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Verified', 'Recorded', 'Failed', 'Cancelled', 'Refunded')) DEFAULT 'Recorded',
      notes TEXT NOT NULL DEFAULT '',
      recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      webhook_payload_hash TEXT,
      verified_at TEXT,
      is_test_data INTEGER NOT NULL DEFAULT 0,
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
      guardian_verified INTEGER NOT NULL DEFAULT 0,
      guardian_verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      guardian_verified_at TEXT NOT NULL DEFAULT '',
      safeguarding_flag INTEGER NOT NULL DEFAULT 0,
      safeguarding_notes TEXT NOT NULL DEFAULT '',
      safeguarding_escalated_at TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL,
      contact_email TEXT NOT NULL DEFAULT '',
      topic_summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Confirmed', 'Rescheduled', 'Completed', 'Cancelled', 'Declined')) DEFAULT 'Pending',
      counsellor_response TEXT NOT NULL DEFAULT '',
      private_notes TEXT NOT NULL DEFAULT '',
      reschedule_reason TEXT NOT NULL DEFAULT '',
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      student_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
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
      education_level TEXT NOT NULL DEFAULT 'JHS & SHS',
      exam_type TEXT NOT NULL DEFAULT 'General',
      resource_year TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL,
      content_body TEXT NOT NULL DEFAULT '',
      resource_type TEXT NOT NULL CHECK (resource_type IN ('Article', 'PDF', 'Video Link', 'External Resource')) DEFAULT 'Article',
      file_url TEXT NOT NULL DEFAULT '',
      answer_guide_url TEXT NOT NULL DEFAULT '',
      answer_guide_body TEXT NOT NULL DEFAULT '',
      external_url TEXT NOT NULL DEFAULT '',
      copyright_owner TEXT NOT NULL DEFAULT 'EduTrust Ghana Editorial Team',
      copyright_confirmed INTEGER NOT NULL DEFAULT 0,
      source_attribution TEXT NOT NULL DEFAULT '',
      license_type TEXT NOT NULL DEFAULT 'EduTrust Original Open Resource',
      is_published INTEGER NOT NULL DEFAULT 1,
      is_featured INTEGER NOT NULL DEFAULT 0,
      view_count INTEGER NOT NULL DEFAULT 0,
      download_count INTEGER NOT NULL DEFAULT 0,
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      answer_guide_size_bytes INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS opportunities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      opportunity_type TEXT NOT NULL,
      scholarship_category TEXT NOT NULL DEFAULT '',
      funding_type TEXT NOT NULL DEFAULT '',
      provider TEXT NOT NULL,
      education_level TEXT NOT NULL DEFAULT 'Undergraduate',
      location_scope TEXT NOT NULL DEFAULT 'Local (Ghana)',
      country_region TEXT NOT NULL DEFAULT 'Ghana',
      subject_focus TEXT NOT NULL DEFAULT 'All Subjects / Open',
      description TEXT NOT NULL,
      benefits TEXT NOT NULL DEFAULT '',
      eligibility TEXT NOT NULL DEFAULT '',
      requirements TEXT NOT NULL DEFAULT '',
      opening_date TEXT NOT NULL DEFAULT '',
      deadline TEXT NOT NULL DEFAULT '',
      deadline_note TEXT NOT NULL DEFAULT '',
      application_instructions TEXT NOT NULL DEFAULT '',
      official_link TEXT NOT NULL DEFAULT '',
      supporting_document_url TEXT NOT NULL DEFAULT '',
      supporting_document_name TEXT NOT NULL DEFAULT '',
      contact_info TEXT NOT NULL DEFAULT '',
      source_of_info TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL CHECK (verification_status IN ('Verified', 'Provisional', 'Unverified')) DEFAULT 'Provisional',
      is_published INTEGER NOT NULL DEFAULT 1,
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      view_count INTEGER NOT NULL DEFAULT 0,
      click_count INTEGER NOT NULL DEFAULT 0,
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

    CREATE TABLE IF NOT EXISTS exam_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_type TEXT NOT NULL CHECK (exam_type IN ('BECE', 'WASSCE')),
      candidate_category TEXT NOT NULL CHECK (candidate_category IN ('School', 'Private')),
      sitting_label TEXT NOT NULL,
      academic_year TEXT NOT NULL,
      start_date TEXT NOT NULL DEFAULT '',
      end_date TEXT NOT NULL DEFAULT '',
      is_date_verified INTEGER NOT NULL DEFAULT 0,
      timetable_status TEXT NOT NULL DEFAULT 'Awaiting Official WAEC Release',
      timetable_pdf_url TEXT NOT NULL DEFAULT '',
      official_source_url TEXT NOT NULL DEFAULT 'https://www.waecgh.org',
      registration_window TEXT NOT NULL DEFAULT '',
      registration_guidance TEXT NOT NULL DEFAULT '',
      papers_json TEXT NOT NULL DEFAULT '[]',
      issuing_authority TEXT NOT NULL DEFAULT 'WAEC Ghana',
      published_at TEXT NOT NULL DEFAULT '',
      source_attribution TEXT NOT NULL DEFAULT 'WAEC Ghana (Official Portal)',
      is_published INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_exam_progress (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      completed_tasks_json TEXT NOT NULL DEFAULT '[]',
      practice_results_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      education_level TEXT NOT NULL DEFAULT 'SHS Student',
      region TEXT NOT NULL DEFAULT '',
      target_exam TEXT NOT NULL DEFAULT 'WASSCE',
      current_school TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      age_bracket TEXT NOT NULL DEFAULT 'unspecified',
      is_minor INTEGER NOT NULL DEFAULT 0,
      guardian_name TEXT NOT NULL DEFAULT '',
      guardian_contact TEXT NOT NULL DEFAULT '',
      guardian_relationship TEXT NOT NULL DEFAULT '',
      guardian_consent_at TEXT NOT NULL DEFAULT '',
      privacy_consent_version TEXT NOT NULL DEFAULT '',
      privacy_consented_at TEXT NOT NULL DEFAULT '',
      notify_admissions INTEGER NOT NULL DEFAULT 1,
      notify_scholarships INTEGER NOT NULL DEFAULT 1,
      notify_exams INTEGER NOT NULL DEFAULT 1,
      notify_counselling INTEGER NOT NULL DEFAULT 1,
      notify_learning INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS privacy_consents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      subject_email TEXT NOT NULL DEFAULT '',
      consent_type TEXT NOT NULL,
      policy_version TEXT NOT NULL,
      granted INTEGER NOT NULL DEFAULT 1,
      is_minor INTEGER NOT NULL DEFAULT 0,
      guardian_name TEXT NOT NULL DEFAULT '',
      guardian_contact TEXT NOT NULL DEFAULT '',
      context TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS privacy_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_code TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      requester_name TEXT NOT NULL,
      requester_email TEXT NOT NULL,
      requester_phone TEXT NOT NULL DEFAULT '',
      request_type TEXT NOT NULL CHECK (request_type IN ('Access / Export', 'Rectification', 'Erasure / Deletion', 'Consent Withdrawal', 'Objection / Restriction')),
      details TEXT NOT NULL,
      is_minor_subject INTEGER NOT NULL DEFAULT 0,
      guardian_name TEXT NOT NULL DEFAULT '',
      guardian_contact TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('Received', 'In Review', 'Completed', 'Declined')) DEFAULT 'Received',
      due_date TEXT NOT NULL DEFAULT '',
      handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      resolution_notes TEXT NOT NULL DEFAULT '',
      completed_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_saved_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_type TEXT NOT NULL CHECK (item_type IN ('school', 'opportunity', 'learning_resource')),
      item_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, item_type, item_id)
    );

    CREATE TABLE IF NOT EXISTS student_saved_careers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      career_id INTEGER NOT NULL REFERENCES career_pathways(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, career_id)
    );

    CREATE TABLE IF NOT EXISTS student_career_assessments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      education_level TEXT NOT NULL DEFAULT 'JHS / BECE',
      answers_json TEXT NOT NULL DEFAULT '{}',
      profile_summary_json TEXT NOT NULL DEFAULT '{}',
      recommendations_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_recent_views (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_type TEXT NOT NULL CHECK (item_type IN ('school', 'opportunity', 'learning_resource', 'prospectus', 'section')),
      item_id INTEGER,
      item_key TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      section_target TEXT NOT NULL DEFAULT '',
      viewed_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, item_key)
    );

    CREATE TABLE IF NOT EXISTS platform_announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('Admissions', 'Scholarships', 'Examinations', 'Learning', 'General')) DEFAULT 'General',
      summary TEXT NOT NULL,
      action_label TEXT NOT NULL DEFAULT '',
      action_target TEXT NOT NULL DEFAULT '',
      external_url TEXT NOT NULL DEFAULT '',
      source_attribution TEXT NOT NULL DEFAULT '',
      is_published INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      published_at TEXT NOT NULL DEFAULT (date('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_notification_reads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      notification_key TEXT NOT NULL,
      read_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, notification_key)
    );

    CREATE TABLE IF NOT EXISTS student_opportunity_tracking (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      opportunity_id INTEGER NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('Interested', 'Applied')),
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, opportunity_id)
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
    CREATE INDEX IF NOT EXISTS idx_exam_schedules_type ON exam_schedules(exam_type, is_published);
    CREATE INDEX IF NOT EXISTS idx_student_saved_user ON student_saved_items(user_id, item_type, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_student_recent_user ON student_recent_views(user_id, viewed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_student_notif_reads_user ON student_notification_reads(user_id, notification_key);
    CREATE INDEX IF NOT EXISTS idx_student_opp_tracking_user ON student_opportunity_tracking(user_id, status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_announcements_pub ON platform_announcements(is_published, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_bookings_counsellor_status ON counselling_bookings(counsellor_id, status);
    CREATE INDEX IF NOT EXISTS idx_privacy_consents_user ON privacy_consents(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_privacy_consents_email ON privacy_consents(subject_email);
    CREATE INDEX IF NOT EXISTS idx_privacy_requests_status ON privacy_requests(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_privacy_requests_user ON privacy_requests(user_id);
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

  const bookingCols = getColumnNames(db, 'counselling_bookings');
  if (bookingCols.has('student_user_id')) {
    db.exec('CREATE INDEX IF NOT EXISTS idx_bookings_student_user ON counselling_bookings(student_user_id)');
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
    {
      version: 11,
      name: 'learning_centre_enhancements_v11',
      run: () => {
        const lrCols = getColumnNames(db, 'learning_resources');
        if (!lrCols.has('education_level')) {
          db.exec("ALTER TABLE learning_resources ADD COLUMN education_level TEXT NOT NULL DEFAULT 'JHS & SHS'");
        }
        if (!lrCols.has('exam_type')) {
          db.exec("ALTER TABLE learning_resources ADD COLUMN exam_type TEXT NOT NULL DEFAULT 'General'");
        }
        if (!lrCols.has('answer_guide_url')) {
          db.exec("ALTER TABLE learning_resources ADD COLUMN answer_guide_url TEXT NOT NULL DEFAULT ''");
        }
        if (!lrCols.has('answer_guide_body')) {
          db.exec("ALTER TABLE learning_resources ADD COLUMN answer_guide_body TEXT NOT NULL DEFAULT ''");
        }
        if (!lrCols.has('license_type')) {
          db.exec("ALTER TABLE learning_resources ADD COLUMN license_type TEXT NOT NULL DEFAULT 'EduTrust Original Open Resource'");
        }

        db.exec(`
          CREATE INDEX IF NOT EXISTS idx_learning_subject_level
            ON learning_resources(is_published, category, subject, education_level, resource_type);
        `);

        // Backfill normalized education_level and exam_type on existing seeded items
        db.exec(`
          UPDATE learning_resources
          SET education_level = CASE
            WHEN level_tag LIKE '%TVET%' THEN 'TVET & Tertiary'
            WHEN level_tag LIKE '%BECE%' AND level_tag LIKE '%WASSCE%' THEN 'JHS & SHS'
            WHEN level_tag LIKE '%BECE%' OR (level_tag LIKE '%JHS%' AND level_tag NOT LIKE '%SHS%') THEN 'JHS / BECE'
            WHEN level_tag LIKE '%WASSCE%' OR (level_tag LIKE '%SHS%' AND level_tag NOT LIKE '%JHS%') THEN 'SHS / WASSCE'
            WHEN level_tag LIKE '%All%' THEN 'All Students'
            ELSE 'JHS & SHS'
          END
          WHERE education_level = 'JHS & SHS' OR TRIM(education_level) = '';
        `);
      },
    },
    {
      version: 12,
      name: 'opportunities_centre_enhancements_v12',
      run: () => {
        const oppCols = getColumnNames(db, 'opportunities');
        if (!oppCols.has('education_level')) {
          db.exec("ALTER TABLE opportunities ADD COLUMN education_level TEXT NOT NULL DEFAULT 'Undergraduate'");
        }
        if (!oppCols.has('location_scope')) {
          db.exec("ALTER TABLE opportunities ADD COLUMN location_scope TEXT NOT NULL DEFAULT 'Local (Ghana)'");
        }
        if (!oppCols.has('country_region')) {
          db.exec("ALTER TABLE opportunities ADD COLUMN country_region TEXT NOT NULL DEFAULT 'Ghana'");
        }
        if (!oppCols.has('subject_focus')) {
          db.exec("ALTER TABLE opportunities ADD COLUMN subject_focus TEXT NOT NULL DEFAULT 'All Subjects / Open'");
        }
        if (!oppCols.has('benefits')) {
          db.exec("ALTER TABLE opportunities ADD COLUMN benefits TEXT NOT NULL DEFAULT ''");
        }
        if (!oppCols.has('deadline_note')) {
          db.exec("ALTER TABLE opportunities ADD COLUMN deadline_note TEXT NOT NULL DEFAULT ''");
        }
        db.exec(`
          CREATE INDEX IF NOT EXISTS idx_opportunities_filters
            ON opportunities(is_published, opportunity_type, education_level, location_scope, subject_focus, deadline);
        `);
      },
    },
    {
      version: 13,
      name: 'prospectuses_admission_centre_v13',
      run: () => {
        const prospCols = getColumnNames(db, 'prospectuses');
        if (!prospCols.has('institution_tier')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN institution_tier TEXT NOT NULL DEFAULT 'SHS'");
        }
        if (!prospCols.has('requirement_scope')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN requirement_scope TEXT NOT NULL DEFAULT 'General Recommended Guidance'");
        }
        if (!prospCols.has('region')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN region TEXT NOT NULL DEFAULT 'National (All Regions)'");
        }
        if (!prospCols.has('admission_requirements')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN admission_requirements TEXT NOT NULL DEFAULT ''");
        }
        if (!prospCols.has('application_procedure')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN application_procedure TEXT NOT NULL DEFAULT ''");
        }
        if (!prospCols.has('application_deadline')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN application_deadline TEXT NOT NULL DEFAULT ''");
        }
        if (!prospCols.has('official_portal_url')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN official_portal_url TEXT NOT NULL DEFAULT ''");
        }
        if (!prospCols.has('source_attribution')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN source_attribution TEXT NOT NULL DEFAULT ''");
        }

        const chkCols = getColumnNames(db, 'checklist_progress');
        if (!chkCols.has('active_prospectus_id')) {
          db.exec('ALTER TABLE checklist_progress ADD COLUMN active_prospectus_id INTEGER REFERENCES prospectuses(id) ON DELETE SET NULL');
        }

        db.exec(`
          CREATE INDEX IF NOT EXISTS idx_prospectuses_filters
            ON prospectuses(status, institution_tier, school_id, academic_year);
        `);
      },
    },
    {
      version: 14,
      name: 'exam_support_v14',
      run: () => {
        db.exec(`
          CREATE TABLE IF NOT EXISTS exam_schedules (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_type TEXT NOT NULL CHECK (exam_type IN ('BECE', 'WASSCE')),
            candidate_category TEXT NOT NULL CHECK (candidate_category IN ('School', 'Private')),
            sitting_label TEXT NOT NULL,
            academic_year TEXT NOT NULL,
            start_date TEXT NOT NULL DEFAULT '',
            end_date TEXT NOT NULL DEFAULT '',
            is_date_verified INTEGER NOT NULL DEFAULT 0,
            timetable_status TEXT NOT NULL DEFAULT 'Awaiting Official WAEC Release',
            timetable_pdf_url TEXT NOT NULL DEFAULT '',
            official_source_url TEXT NOT NULL DEFAULT 'https://www.waecgh.org',
            registration_window TEXT NOT NULL DEFAULT '',
            registration_guidance TEXT NOT NULL DEFAULT '',
            papers_json TEXT NOT NULL DEFAULT '[]',
            source_attribution TEXT NOT NULL DEFAULT 'WAEC Ghana (Official Portal)',
            is_published INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          CREATE INDEX IF NOT EXISTS idx_exam_schedules_type ON exam_schedules(exam_type, is_published);
        `);
      },
    },
    {
      version: 15,
      name: 'student_dashboard_notifications_v15',
      run: () => {
        db.exec(`
          CREATE TABLE IF NOT EXISTS student_profiles (
            user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            education_level TEXT NOT NULL DEFAULT 'SHS Student',
            region TEXT NOT NULL DEFAULT '',
            target_exam TEXT NOT NULL DEFAULT 'WASSCE',
            current_school TEXT NOT NULL DEFAULT '',
            phone TEXT NOT NULL DEFAULT '',
            notify_admissions INTEGER NOT NULL DEFAULT 1,
            notify_scholarships INTEGER NOT NULL DEFAULT 1,
            notify_exams INTEGER NOT NULL DEFAULT 1,
            notify_counselling INTEGER NOT NULL DEFAULT 1,
            notify_learning INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE TABLE IF NOT EXISTS student_saved_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            item_type TEXT NOT NULL CHECK (item_type IN ('school', 'opportunity', 'learning_resource')),
            item_id INTEGER NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE (user_id, item_type, item_id)
          );

          CREATE TABLE IF NOT EXISTS student_recent_views (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            item_type TEXT NOT NULL CHECK (item_type IN ('school', 'opportunity', 'learning_resource', 'prospectus', 'section')),
            item_id INTEGER,
            item_key TEXT NOT NULL,
            title TEXT NOT NULL,
            subtitle TEXT NOT NULL DEFAULT '',
            section_target TEXT NOT NULL DEFAULT '',
            viewed_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE (user_id, item_key)
          );

          CREATE TABLE IF NOT EXISTS platform_announcements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            category TEXT NOT NULL CHECK (category IN ('Admissions', 'Scholarships', 'Examinations', 'Learning', 'General')) DEFAULT 'General',
            summary TEXT NOT NULL,
            action_label TEXT NOT NULL DEFAULT '',
            action_target TEXT NOT NULL DEFAULT '',
            external_url TEXT NOT NULL DEFAULT '',
            source_attribution TEXT NOT NULL DEFAULT '',
            is_published INTEGER NOT NULL DEFAULT 1,
            created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
            published_at TEXT NOT NULL DEFAULT (date('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE TABLE IF NOT EXISTS student_notification_reads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            notification_key TEXT NOT NULL,
            read_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE (user_id, notification_key)
          );
        `);

        const bookingCols = getColumnNames(db, 'counselling_bookings');
        if (!bookingCols.has('student_user_id')) {
          db.exec('ALTER TABLE counselling_bookings ADD COLUMN student_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL');
        }

        db.exec(`
          CREATE INDEX IF NOT EXISTS idx_student_saved_user ON student_saved_items(user_id, item_type, created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_student_recent_user ON student_recent_views(user_id, viewed_at DESC);
          CREATE INDEX IF NOT EXISTS idx_student_notif_reads_user ON student_notification_reads(user_id, notification_key);
          CREATE INDEX IF NOT EXISTS idx_announcements_pub ON platform_announcements(is_published, published_at DESC);
          CREATE INDEX IF NOT EXISTS idx_bookings_student_user ON counselling_bookings(student_user_id);
        `);
      },
    },
    {
      version: 16,
      name: 'featured_schools_v16',
      run: () => {
        const schoolCols = getColumnNames(db, 'schools');
        if (!schoolCols.has('is_featured')) {
          db.exec('ALTER TABLE schools ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0');
        }
        db.exec('CREATE INDEX IF NOT EXISTS idx_schools_featured ON schools(is_featured, is_archived)');
      },
    },
    {
      version: 17,
      name: 'multi_ad_placements_v17',
      run: () => {
        db.exec(`
          CREATE TABLE IF NOT EXISTS advertisement_placements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            advertisement_id INTEGER NOT NULL REFERENCES advertisements(id) ON DELETE CASCADE,
            placement TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE (advertisement_id, placement)
          );
          CREATE INDEX IF NOT EXISTS idx_ad_placements_lookup
            ON advertisement_placements(placement, advertisement_id);
          INSERT OR IGNORE INTO advertisement_placements (advertisement_id, placement)
          SELECT id, trim(placement)
          FROM advertisements
          WHERE trim(placement) != '';
        `);
      },
    },
    {
      version: 18,
      name: 'learning_centre_analytics_v18',
      run: () => {
        const lrCols = getColumnNames(db, 'learning_resources');
        if (!lrCols.has('is_featured')) {
          db.exec('ALTER TABLE learning_resources ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0');
        }
        if (!lrCols.has('view_count')) {
          db.exec('ALTER TABLE learning_resources ADD COLUMN view_count INTEGER NOT NULL DEFAULT 0');
        }
        if (!lrCols.has('download_count')) {
          db.exec('ALTER TABLE learning_resources ADD COLUMN download_count INTEGER NOT NULL DEFAULT 0');
        }
        if (!lrCols.has('file_size_bytes')) {
          db.exec('ALTER TABLE learning_resources ADD COLUMN file_size_bytes INTEGER NOT NULL DEFAULT 0');
        }
        if (!lrCols.has('answer_guide_size_bytes')) {
          db.exec('ALTER TABLE learning_resources ADD COLUMN answer_guide_size_bytes INTEGER NOT NULL DEFAULT 0');
        }

        db.exec(`
          CREATE INDEX IF NOT EXISTS idx_learning_featured_usage
            ON learning_resources(is_published, is_featured, view_count DESC, download_count DESC);
        `);

        // Mark flagship published EduTrust resources as featured if none are currently flagged
        const featuredCount = (
          db.prepare('SELECT COUNT(*) AS cnt FROM learning_resources WHERE is_featured = 1').get() as {cnt: number}
        ).cnt;
        if (featuredCount === 0) {
          db.exec(`
            UPDATE learning_resources
            SET is_featured = 1
            WHERE id IN (
              SELECT id FROM learning_resources
              WHERE is_published = 1 AND resource_type = 'PDF'
              ORDER BY id ASC
              LIMIT 3
            );
          `);
        }
      },
    },
    {
      version: 19,
      name: 'opportunities_centre_upgrade_v19',
      run: () => {
        const oppCols = getColumnNames(db, 'opportunities');
        if (!oppCols.has('scholarship_category')) {
          db.exec("ALTER TABLE opportunities ADD COLUMN scholarship_category TEXT NOT NULL DEFAULT ''");
        }
        if (!oppCols.has('funding_type')) {
          db.exec("ALTER TABLE opportunities ADD COLUMN funding_type TEXT NOT NULL DEFAULT ''");
        }
        if (!oppCols.has('opening_date')) {
          db.exec("ALTER TABLE opportunities ADD COLUMN opening_date TEXT NOT NULL DEFAULT ''");
        }
        if (!oppCols.has('supporting_document_url')) {
          db.exec("ALTER TABLE opportunities ADD COLUMN supporting_document_url TEXT NOT NULL DEFAULT ''");
        }
        if (!oppCols.has('supporting_document_name')) {
          db.exec("ALTER TABLE opportunities ADD COLUMN supporting_document_name TEXT NOT NULL DEFAULT ''");
        }
        if (!oppCols.has('contact_info')) {
          db.exec("ALTER TABLE opportunities ADD COLUMN contact_info TEXT NOT NULL DEFAULT ''");
        }
        if (!oppCols.has('is_featured')) {
          db.exec('ALTER TABLE opportunities ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0');
        }
        if (!oppCols.has('is_archived')) {
          db.exec('ALTER TABLE opportunities ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0');
        }
        if (!oppCols.has('view_count')) {
          db.exec('ALTER TABLE opportunities ADD COLUMN view_count INTEGER NOT NULL DEFAULT 0');
        }
        if (!oppCols.has('click_count')) {
          db.exec('ALTER TABLE opportunities ADD COLUMN click_count INTEGER NOT NULL DEFAULT 0');
        }

        db.exec(`
          CREATE TABLE IF NOT EXISTS student_opportunity_tracking (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            opportunity_id INTEGER NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
            status TEXT NOT NULL CHECK (status IN ('Interested', 'Applied')),
            notes TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE (user_id, opportunity_id)
          );
          CREATE INDEX IF NOT EXISTS idx_student_opp_tracking_user
            ON student_opportunity_tracking(user_id, status, updated_at DESC);
          CREATE INDEX IF NOT EXISTS idx_opportunities_upgrade
            ON opportunities(is_published, is_archived, is_featured, deadline, scholarship_category);
        `);

        // Classify existing uncategorised records accurately from their stored attributes
        db.exec(`
          UPDATE opportunities
          SET scholarship_category = CASE
            WHEN TRIM(scholarship_category) != '' THEN scholarship_category
            WHEN opportunity_type IN ('Educational Competition', 'Educational Event') THEN 'Competitions and Educational Awards'
            WHEN opportunity_type IN ('Internship', 'Apprenticeship', 'Career Fair') THEN 'Internships and Graduate Programmes'
            WHEN opportunity_type IN ('Grant', 'Bursary') THEN 'Educational Grants and Financial Aid'
            WHEN education_level LIKE '%TVET%' OR education_level LIKE '%Vocational%' OR title LIKE '%TVET%' THEN 'TVET and Vocational Scholarships'
            WHEN provider LIKE '%Ghana Scholarships%' OR provider LIKE '%GETFund%' THEN 'Ghanaian Government Scholarships'
            WHEN location_scope = 'International' OR opportunity_type = 'Study Abroad' THEN 'International Scholarships'
            WHEN title LIKE '%Mastercard%' OR title LIKE '%University%' THEN 'University Scholarships'
            WHEN subject_focus LIKE '%STEM%' THEN 'STEM Scholarships'
            WHEN education_level LIKE '%Postgraduate%' AND education_level NOT LIKE '%Undergraduate%' THEN 'Postgraduate Scholarships'
            ELSE 'Undergraduate Scholarships'
          END
          WHERE TRIM(scholarship_category) = '';

          UPDATE opportunities
          SET funding_type = CASE
            WHEN TRIM(funding_type) != '' THEN funding_type
            WHEN LOWER(benefits) LIKE '%full %' OR LOWER(benefits) LIKE '%full tuition%' OR LOWER(benefits) LIKE '%full coverage%' THEN 'Full Scholarship'
            WHEN LOWER(benefits) LIKE '%stipend%' AND LOWER(benefits) LIKE '%tuition%' THEN 'Tuition & Stipend'
            WHEN opportunity_type = 'Internship' AND LOWER(benefits) LIKE '%stipend%' THEN 'Paid Internship / Stipend'
            WHEN opportunity_type IN ('Grant', 'Bursary') THEN 'Grant / Financial Aid'
            WHEN opportunity_type = 'Educational Competition' THEN 'Award / Prize'
            WHEN LOWER(benefits) LIKE '%subsidised%' OR LOWER(benefits) LIKE '%tools%' OR LOWER(benefits) LIKE '%training%' THEN 'Training Support / Materials'
            WHEN LOWER(benefits) LIKE '%partial%' OR LOWER(benefits) LIKE '%financial aid%' THEN 'Partial Scholarship'
            ELSE ''
          END
          WHERE TRIM(funding_type) = '';
        `);

        // Flag up to 3 active verified non-expired flagship opportunities if none are flagged yet
        const featuredCount = (
          db.prepare('SELECT COUNT(*) AS cnt FROM opportunities WHERE is_featured = 1').get() as {cnt: number}
        ).cnt;
        if (featuredCount === 0) {
          const today = new Date().toISOString().slice(0, 10);
          db.prepare(
            `UPDATE opportunities
             SET is_featured = 1
             WHERE id IN (
               SELECT id FROM opportunities
               WHERE is_published = 1 AND is_archived = 0 AND verification_status = 'Verified'
                 AND (deadline = '' OR deadline >= ?)
               ORDER BY CASE WHEN deadline != '' THEN 0 ELSE 1 END ASC, deadline ASC, id ASC
               LIMIT 3
             )`
          ).run(today);
        }
      },
    },
    {
      version: 20,
      name: 'career_guidance_counselling_v20',
      run: () => {
        const careerCols = getColumnNames(db, 'career_pathways');
        if (!careerCols.has('career_category')) {
          db.exec("ALTER TABLE career_pathways ADD COLUMN career_category TEXT NOT NULL DEFAULT ''");
        }
        if (!careerCols.has('secondary_categories_json')) {
          db.exec("ALTER TABLE career_pathways ADD COLUMN secondary_categories_json TEXT NOT NULL DEFAULT '[]'");
        }
        if (!careerCols.has('responsibilities_json')) {
          db.exec("ALTER TABLE career_pathways ADD COLUMN responsibilities_json TEXT NOT NULL DEFAULT '[]'");
        }
        if (!careerCols.has('required_qualifications')) {
          db.exec("ALTER TABLE career_pathways ADD COLUMN required_qualifications TEXT NOT NULL DEFAULT ''");
        }
        if (!careerCols.has('tvet_pathways_json')) {
          db.exec("ALTER TABLE career_pathways ADD COLUMN tvet_pathways_json TEXT NOT NULL DEFAULT '[]'");
        }
        if (!careerCols.has('certifications_json')) {
          db.exec("ALTER TABLE career_pathways ADD COLUMN certifications_json TEXT NOT NULL DEFAULT '[]'");
        }
        if (!careerCols.has('career_progression_json')) {
          db.exec("ALTER TABLE career_pathways ADD COLUMN career_progression_json TEXT NOT NULL DEFAULT '[]'");
        }

        const bookingCols = getColumnNames(db, 'counselling_bookings');
        if (!bookingCols.has('counsellor_response')) {
          db.exec("ALTER TABLE counselling_bookings ADD COLUMN counsellor_response TEXT NOT NULL DEFAULT ''");
        }

        db.exec(`
          CREATE TABLE IF NOT EXISTS student_saved_careers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            career_id INTEGER NOT NULL REFERENCES career_pathways(id) ON DELETE CASCADE,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE (user_id, career_id)
          );
          CREATE TABLE IF NOT EXISTS student_career_assessments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            education_level TEXT NOT NULL DEFAULT 'JHS / BECE',
            answers_json TEXT NOT NULL DEFAULT '{}',
            profile_summary_json TEXT NOT NULL DEFAULT '{}',
            recommendations_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          CREATE INDEX IF NOT EXISTS idx_student_saved_careers_user
            ON student_saved_careers(user_id, created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_student_career_assessments_user
            ON student_career_assessments(user_id, created_at DESC);
        `);

        const enrichStmt = db.prepare(`
          UPDATE career_pathways
          SET career_category = CASE WHEN TRIM(career_category) = '' THEN ? ELSE career_category END,
              secondary_categories_json = CASE WHEN secondary_categories_json = '[]' THEN ? ELSE secondary_categories_json END,
              responsibilities_json = CASE WHEN responsibilities_json = '[]' THEN ? ELSE responsibilities_json END,
              required_qualifications = CASE WHEN TRIM(required_qualifications) = '' THEN ? ELSE required_qualifications END,
              tvet_pathways_json = CASE WHEN tvet_pathways_json = '[]' THEN ? ELSE tvet_pathways_json END,
              certifications_json = CASE WHEN certifications_json = '[]' THEN ? ELSE certifications_json END,
              career_progression_json = CASE WHEN career_progression_json = '[]' THEN ? ELSE career_progression_json END
          WHERE slug = ?
        `);

        const enrichments: Array<[string, string[], string[], string, string[], string[], string[], string]> = [
          [
            'Health and Medicine',
            ['Science and Research'],
            [
              'Examine patients, interpret diagnostic tests, and establish treatment plans',
              'Prescribe evidence-based medication and monitor clinical recovery',
              'Educate families and communities on disease prevention and maternal/child health',
              'Collaborate with nurses, pharmacists, and allied health teams in clinics and hospitals',
            ],
            'WASSCE passes in Core subjects and General Science electives (Biology, Chemistry, Physics / Elective Maths). Specific admission cut-offs and interview requirements must be confirmed directly on official Ghanaian medical school and Nursing & Midwifery Council portals.',
            ['Health Care Assistant & Community Health Worker Diplomas (accredited health colleges)'],
            ['Medical & Dental Council of Ghana (MDC) Provisional & Permanent Registration', 'Ghana College of Physicians and Surgeons Fellowships'],
            ['Medical Student (MBChB / BDS)', 'House Officer (Internship)', 'Medical Officer', 'Senior Medical Officer / Resident Specialist', 'Consultant Physician or Medical Director'],
            'medical-doctor',
          ],
          [
            'Engineering and Technology',
            ['Skilled Trades and Technical Careers'],
            [
              'Prepare structural calculations, technical drawings, and engineering bills of quantities',
              'Inspect construction sites, roads, bridges, and water/sanitation works for safety',
              'Coordinate contractors, materials testing, and environmental compliance standards',
            ],
            'WASSCE passes in Core subjects alongside General Science or Technical electives (Physics, Elective Mathematics, Chemistry or Technical Drawing), or CTVET National Certificate/HND progression. Verify exact entry requirements with GTEC-accredited universities and Technical Universities.',
            ['CTVET Civil & Building Construction Certificates', 'HND Civil Engineering (Technical Universities) bridging to BTech'],
            ['Ghana Institution of Engineering (GhIE) Professional Engineer Registration'],
            ['Student / Graduate Engineer', 'Assistant Site Engineer', 'Licensed Professional Civil Engineer (GhIE)', 'Principal Project Engineer', 'Engineering Director or Independent Consultant'],
            'civil-engineer',
          ],
          [
            'Engineering and Technology',
            ['Science and Research', 'Entrepreneurship'],
            [
              'Design, build, and test web applications, mobile tools, and backend APIs',
              'Secure databases, manage cloud infrastructure, and maintain software reliability',
              'Collaborate with product designers and stakeholders to solve institutional or SME challenges',
            ],
            'WASSCE credit passes in Core Mathematics and English plus Elective Mathematics, Computing/ICT, or Science/Technical electives, or Technical University HND/Diploma routes. Always check official university and Technical University admission brochures.',
            ['CTVET Information & Communication Technology Diplomas', 'HND Computer Science / Network Management (Technical Universities)'],
            ['Institute of ICT Professionals Ghana (IIPGH) Membership', 'Recognised Cloud, Cybersecurity & Software Engineering Credentials'],
            ['Junior Software Developer', 'Software Engineer', 'Senior Engineer / Systems Architect', 'Engineering Manager or Tech Venture Founder'],
            'software-engineer',
          ],
          [
            'Business and Finance',
            ['Entrepreneurship'],
            [
              'Prepare accurate financial statements, management accounts, and tax filings',
              'Conduct internal and statutory audits to safeguard institutional accountability',
              'Advise boards and SME founders on budgeting, cash flow, and regulatory compliance',
            ],
            'WASSCE passes in Core English and Mathematics with Business electives (Financial Accounting, Cost Accounting, Economics, Business Management) or General Arts Mathematics/Economics tracks. Confirm official admission details on university or ICAG portals.',
            ['HND Accountancy (Technical Universities)', 'DBS Accounting & Secretarial Certificates'],
            ['Institute of Chartered Accountants, Ghana (ICAG)', 'ACCA / Chartered Institute of Taxation Ghana (CITG)'],
            ['Accounts Assistant / Audit Trainee', 'Chartered Accountant (ICAG / ACCA)', 'Audit Manager / Finance Controller', 'Chief Finance Officer or Practice Partner'],
            'chartered-accountant',
          ],
          [
            'Law and Governance',
            ['Education'],
            [
              'Research Ghanaian statutes, constitutional provisions, and judicial precedents',
              'Draft contracts, legal opinions, and policy briefs for individuals or institutions',
              'Represent clients in court, arbitration, mediation, and public governance bodies',
            ],
            'WASSCE passes in Core subjects and General Arts / Business / Science electives meeting university LLB entry criteria, followed by the Ghana School of Law qualifying entrance and BL programme. Confirm current General Legal Council and university requirements officially.',
            ['Paralegal & Public Administration Diplomas (accredited institutes)'],
            ['General Legal Council / Ghana Bar Association Enrolment (Barrister & Solicitor)'],
            ['LLB Undergraduate / Graduate Student', 'Ghana School of Law Pupil', 'Associate Counsel', 'Senior Advocate / In-House General Counsel', 'Partner, Magistrate, or Judge'],
            'lawyer',
          ],
          [
            'Agriculture',
            ['Science and Research', 'Entrepreneurship'],
            [
              'Assess soil fertility, crop health, pest management, and irrigation practices',
              'Support farmers and cooperatives with climate-resilient planting and storage techniques',
              'Develop cocoa, maize, horticulture, or agro-processing supply chains',
            ],
            'WASSCE passes in Core subjects and Agriculture / General Science electives (General Agriculture, Chemistry, Biology, Animal Husbandry), or Ministry of Food & Agriculture (MoFA) Agricultural College diplomas. Verify exact institutional criteria directly.',
            ['Agricultural College Certificates & Diplomas', 'CTVET Agribusiness & Farm Mechanisation Certificates'],
            ['Ghana Institute of Horticulturists / Agronomy & Agro-Export Quality Certifications'],
            ['Agricultural Extension Trainee / Field Officer', 'Agronomist / Agribusiness Analyst', 'Senior Farm or Supply Chain Manager', 'Agri-Export Enterprise Owner or Research Lead'],
            'agronomist',
          ],
          [
            'Skilled Trades and Technical Careers',
            ['Engineering and Technology', 'Entrepreneurship'],
            [
              'Evaluate household, school, and commercial electricity loads to size solar PV systems',
              'Install panels, inverters, charge controllers, earthing, and battery banks safely',
              'Diagnose electrical faults and perform preventive maintenance on clean energy installations',
            ],
            'SHS Technical/Science tracks or CTVET National Certificate I & II in Electrical Installation / Renewable Energy, progressing to Technical University HND/BTech. Always verify Energy Commission licensing rules.',
            ['CTVET National Proficiency & Certificate I/II (Electrical / Solar PV)', 'Technical University HND Electrical / Renewable Energy'],
            ['Energy Commission of Ghana Certified Solar PV Installer Licence'],
            ['Apprentice / Assistant Solar Installer', 'Certified Solar PV Technician', 'Lead Energy Systems Supervisor', 'Licensed Clean Energy Contractor'],
            'renewable-energy-tech',
          ],
          [
            'Science and Research',
            ['Health and Medicine'],
            [
              'Conduct nutritional assessments and plan therapeutic meals in clinical and school settings',
              'Test food safety, nutrient retention, and quality compliance in laboratories or factories',
              'Lead community nutrition education programmes addressing public health priorities',
            ],
            'WASSCE credit passes in Core subjects alongside Home Economics (Food & Nutrition, Biology, Chemistry) or General Science. Check Allied Health Professions Council and university portals for current requirements.',
            ['HND Hospitality / Food Technology (Technical Universities)'],
            ['Allied Health Professions Council of Ghana (AHPC) Registration', 'Food & Drugs Authority (FDA) Quality Assurance Training'],
            ['Dietetic / Food Lab Intern', 'Registered Dietitian or Food Quality Analyst', 'Senior Clinical Dietitian / QA Manager', 'Public Health Nutrition Lead or Wellness Brand Founder'],
            'dietitian',
          ],
          [
            'Arts and Communication',
            ['Entrepreneurship', 'Engineering and Technology'],
            [
              'Create brand identities, educational graphics, digital interfaces, and print layouts',
              'Collaborate with writers, software engineers, and marketing teams on user experience',
              'Manage typography, colour accessibility, and visual storytelling across print and web',
            ],
            'WASSCE credit passes in Core subjects and Visual Arts electives (GKA, Graphic Design, Picture Making) or General Arts, plus a curated portfolio where requested by universities or design institutes.',
            ['CTVET Graphic Design, Printing & Multimedia Diplomas', 'HND Graphic Design / Industrial Art (Technical Universities)'],
            ['Portfolio-based UI/UX, Publishing & Motion Design Credentials'],
            ['Junior Designer / Studio Intern', 'Brand & Product Designer', 'Senior UI/UX Designer or Art Director', 'Independent Design Agency Founder'],
            'graphic-ui-designer',
          ],
          [
            'Education',
            ['Law and Governance'],
            [
              'Plan interactive lessons aligned with GES / NaCCA curricula and student needs',
              'Assess learning progress, mentor students on study habits, and communicate with parents',
              'Contribute to school co-curricular clubs, curriculum materials, and examination readiness',
            ],
            'WASSCE passes meeting College of Education (BEd) or public university education degree admission rules, followed by National Teaching Council (NTC) licensure and mandatory national service. Verify exact requirements on NTC and GTEC portals.',
            ['TVET Instructor Pedagogy Training (CTVET / AAMUSTED pathways)'],
            ['National Teaching Council (NTC) Ghana Teacher Licensure'],
            ['Student Teacher / Trainee', 'Licensed Classroom Teacher', 'Head of Department / Curriculum Specialist', 'Assistant Headmaster, Principal, or Education Officer'],
            'educator',
          ],
        ];

        for (const row of enrichments) {
          enrichStmt.run(
            row[0],
            JSON.stringify(row[1]),
            JSON.stringify(row[2]),
            row[3],
            JSON.stringify(row[4]),
            JSON.stringify(row[5]),
            JSON.stringify(row[6]),
            row[7]
          );
        }

        const insertCareer = db.prepare(`
          INSERT OR IGNORE INTO career_pathways (
            slug, title, career_category, secondary_categories_json, description,
            responsibilities_json, required_qualifications, programmes_json, subjects_json,
            skills_json, tertiary_courses_json, tvet_pathways_json, certifications_json,
            further_study_json, industries_json, employment_areas_json, entrepreneurship_json,
            career_progression_json, is_published
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `);

        const additionalCareers: Array<Record<string, unknown>> = [
          {
            slug: 'registered-nurse-midwife',
            title: 'Registered Nurse & Midwife',
            career_category: 'Health and Medicine',
            secondary_categories: ['Education'],
            description:
              'Delivers compassionate bedside nursing, maternal and neonatal care, community immunisation, and health education across hospitals and clinics.',
            responsibilities: [
              'Monitor patient vital signs, administer prescribed treatments, and maintain clinical records',
              'Support safe antenatal, childbirth, and postnatal care for mothers and newborns',
              'Lead ward triage, infection prevention, and community public health outreach',
            ],
            required_qualifications:
              'WASSCE credit passes in Core subjects and relevant electives (General Science Biology/Chemistry/Physics, or Home Economics / General Arts tracks accepted by accredited Nursing & Midwifery Training Colleges and universities). Verify official Ministry of Health & NMC portals.',
            programmes: ['General Science', 'Home Economics', 'General Arts'],
            subjects: ['Biology', 'Chemistry', 'Integrated Science', 'English Language', 'Core Mathematics'],
            skills: ['Clinical observation', 'Patient empathy', 'Emergency triage', 'Infection control'],
            tertiary_courses: ['BSc Nursing', 'BSc Midwifery', 'Diploma in Registered General Nursing (NMTC)'],
            tvet_pathways: ['Accredited Nursing & Midwifery Training College Diplomas', 'Health Care Assistant Certificates'],
            certifications: ['Nursing and Midwifery Council of Ghana (NMC) Licensure & PIN Registration'],
            further_study: ['NMC Licensing Examination', 'Post-Basic Critical Care / Perioperative Specialisation', 'MSc Nursing'],
            industries: ['Hospitals & Maternity Clinics', 'Community Health & NGOs'],
            employment_areas: ['Ghana Health Service facilities', 'Teaching & mission hospitals', 'School health units'],
            entrepreneurship: ['Licensed maternity & community home-care consultancy (with NMC accreditation)'],
            career_progression: [
              'Nursing / Midwifery Trainee',
              'Staff Nurse / Midwife (Rotation & Registered)',
              'Senior Nursing Officer',
              'Principal Nursing Officer / Nurse Educator',
              'Director of Nursing Services',
            ],
          },
          {
            slug: 'biomedical-environmental-scientist',
            title: 'Biomedical & Environmental Research Scientist',
            career_category: 'Science and Research',
            secondary_categories: ['Health and Medicine', 'Agriculture'],
            description:
              'Investigates infectious diseases, water quality, environmental toxicology, and laboratory diagnostics to support public health and national policy.',
            responsibilities: [
              'Perform microbiological, biochemical, or environmental laboratory assays and quality controls',
              'Collect and analyse field samples for water safety, soil health, and biodiversity monitoring',
              'Publish evidence-based research reports and advise health or environmental regulators',
            ],
            required_qualifications:
              'WASSCE passes in Core subjects plus General Science electives (Biology, Chemistry, Physics, Elective Mathematics). Confirm official degree cut-offs and Allied Health / EPA registration pathways directly with universities.',
            programmes: ['General Science', 'Agriculture'],
            subjects: ['Biology', 'Chemistry', 'Physics', 'Elective Mathematics'],
            skills: ['Laboratory instrumentation', 'Experimental statistics', 'Biosafety & quality assurance', 'Scientific writing'],
            tertiary_courses: ['BSc Medical Laboratory Science', 'BSc Biochemistry', 'BSc Environmental Science'],
            tvet_pathways: ['Science Laboratory Technician (SLT) Certificates & HND (Technical Universities)'],
            certifications: ['Allied Health Professions Council (Medical Lab Science)', 'Environmental & Lab Quality Standards'],
            further_study: ['MPhil / PhD Biomedical or Environmental Science', 'CSIR / Noguchi Research Fellowships'],
            industries: ['Research Institutes (CSIR / NMIMR)', 'Hospital Laboratories', 'Environmental & Water Agencies'],
            employment_areas: ['Diagnostic laboratories', 'Ghana Water / EPA monitoring labs', 'Universities & NGOs'],
            entrepreneurship: ['Accredited environmental & water testing laboratory consultancy'],
            career_progression: [
              'Laboratory Intern / Research Assistant',
              'Research Scientist / Licensed Medical Lab Scientist',
              'Senior Research Fellow / Lab Manager',
              'Principal Investigator or Director of Research',
            ],
          },
          {
            slug: 'agri-tech-sme-founder',
            title: 'Small Enterprise & Agri-Tech Founder',
            career_category: 'Entrepreneurship',
            secondary_categories: ['Business and Finance', 'Agriculture'],
            description:
              'Identifies local market gaps to launch value-added agribusiness, retail, digital services, or manufacturing enterprises across Ghana.',
            responsibilities: [
              'Validate customer demand, test minimum viable products/services, and price sustainably',
              'Manage bookkeeping, inventory, digital payments, staff operations, and FDA/RGD registration',
              'Build partnerships with suppliers, cooperatives, distributors, and commercial buyers',
            ],
            required_qualifications:
              'Open across all SHS academic and CTVET vocational backgrounds; foundational literacy in Core Mathematics, English, Business/ICT, or a practical trade greatly strengthens venture readiness. Verify business registration rules on Registrar-General’s Department & GEA portals.',
            programmes: ['Business', 'Agriculture', 'Technical & Applied Technology', 'General Arts', 'Home Economics'],
            subjects: ['Core Mathematics', 'English Language', 'Business Management', 'Economics', 'ICT / General Agriculture'],
            skills: ['Customer discovery', 'Cash-flow & pricing', 'Digital marketing', 'Team leadership', 'Negotiation'],
            tertiary_courses: ['BSc Entrepreneurship & Enterprise Development', 'BSc Agribusiness', 'BCom Management'],
            tvet_pathways: ['CTVET Entrepreneurship & Practical Trade Incubation', 'Ghana Enterprises Agency (GEA) SME Support'],
            certifications: ['Registrar-General Business Registration', 'FDA / Ghana Standards Authority Product Certification'],
            further_study: ['Venture Incubation & Accelerator Programmes', 'MBA Enterprise Management'],
            industries: ['Agri-Processing & Logistics', 'E-Commerce & Digital Services', 'Retail & Manufacturing'],
            employment_areas: ['Founder-led SMEs', 'Social enterprises', 'Venture & cooperative management'],
            entrepreneurship: ['Packaged food processing', 'Digital logistics or SME software service', 'Vocational service franchise'],
            career_progression: [
              'School Project / Micro-Venture Creator',
              'Registered Sole Proprietor / Early Founder',
              'Growth-Stage SME Managing Director',
              'Multi-Branch Enterprise Owner or Angel Mentor',
            ],
          },
          {
            slug: 'automotive-mechatronics-technician',
            title: 'Automotive & Mechatronics Technician',
            career_category: 'Skilled Trades and Technical Careers',
            secondary_categories: ['Engineering and Technology', 'Entrepreneurship'],
            description:
              'Diagnoses, repairs, and services modern petrol, diesel, and hybrid vehicle mechanical, electronic, and onboard computer systems.',
            responsibilities: [
              'Run OBD/electronic fault diagnostics on engine control units, braking, and electrical harnesses',
              'Perform precision mechanical servicing, wheel alignment, transmission, and HVAC maintenance',
              'Maintain workshop safety records, spare-part inventories, and transparent client repair estimates',
            ],
            required_qualifications:
              'SHS Technical track or CTVET National Certificate I & II in Automotive Engineering / Mechatronics, progressing to Technical University HND or BTech Automotive Engineering. Confirm accredited CTVET centres directly.',
            programmes: ['Technical & Applied Technology', 'TVET National Certificate Track'],
            subjects: ['Applied Electricity', 'Technical Drawing', 'Physics', 'Core Mathematics'],
            skills: ['Electronic fault diagnostics', 'Mechanical assembly', 'Circuit reading', 'Workshop safety'],
            tertiary_courses: ['HND Automotive Engineering', 'BTech Mechanical / Automotive Engineering (Technical Universities)'],
            tvet_pathways: ['CTVET National Certificate I & II (Auto Mechanics / Auto Electricals)', 'NVTI Trade Testing'],
            certifications: ['CTVET National Trade Certificates', 'Manufacturer Hybrid & Diagnostic System Credentials'],
            further_study: ['CTVET Diploma in Mechatronics', 'BTech Industrial & Automotive Engineering'],
            industries: ['Transport & Fleet Logistics', 'Automobile Dealerships & Garages', 'Mining & Heavy Equipment'],
            employment_areas: ['Authorised service centres', 'Fleet maintenance depots', 'Mining & haulage companies'],
            entrepreneurship: ['Modern diagnostic & auto-mechatronics service workshop'],
            career_progression: [
              'Workshop Apprentice / Trainee Technician',
              'Certified Automotive Technician (CTVET)',
              'Master Diagnostician / Workshop Foreman',
              'Service Centre Manager or Garage Owner',
            ],
          },
        ];

        for (const item of additionalCareers) {
          insertCareer.run(
            item.slug,
            item.title,
            item.career_category,
            JSON.stringify(item.secondary_categories),
            item.description,
            JSON.stringify(item.responsibilities),
            item.required_qualifications,
            JSON.stringify(item.programmes),
            JSON.stringify(item.subjects),
            JSON.stringify(item.skills),
            JSON.stringify(item.tertiary_courses),
            JSON.stringify(item.tvet_pathways),
            JSON.stringify(item.certifications),
            JSON.stringify(item.further_study),
            JSON.stringify(item.industries),
            JSON.stringify(item.employment_areas),
            JSON.stringify(item.entrepreneurship),
            JSON.stringify(item.career_progression)
          );
        }
      },
    },
    {
      version: 21,
      name: 'admission_prospectus_centre_v21',
      run: () => {
        const prospCols = getColumnNames(db, 'prospectuses');
        if (!prospCols.has('education_level')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN education_level TEXT NOT NULL DEFAULT ''");
        }
        if (!prospCols.has('minimum_qualifications')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN minimum_qualifications TEXT NOT NULL DEFAULT ''");
        }
        if (!prospCols.has('required_subjects')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN required_subjects TEXT NOT NULL DEFAULT ''");
        }
        if (!prospCols.has('contact_info')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN contact_info TEXT NOT NULL DEFAULT ''");
        }
        if (!prospCols.has('distribution_permission')) {
          db.exec("ALTER TABLE prospectuses ADD COLUMN distribution_permission TEXT NOT NULL DEFAULT 'Authorised Download'");
        }
        if (!prospCols.has('copyright_confirmed')) {
          db.exec('ALTER TABLE prospectuses ADD COLUMN copyright_confirmed INTEGER NOT NULL DEFAULT 1');
        }
        if (!prospCols.has('is_featured')) {
          db.exec('ALTER TABLE prospectuses ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0');
        }
        if (!prospCols.has('download_count')) {
          db.exec('ALTER TABLE prospectuses ADD COLUMN download_count INTEGER NOT NULL DEFAULT 0');
        }
        if (!prospCols.has('view_count')) {
          db.exec('ALTER TABLE prospectuses ADD COLUMN view_count INTEGER NOT NULL DEFAULT 0');
        }

        const chkCols = getColumnNames(db, 'checklist_progress');
        if (!chkCols.has('user_id')) {
          db.exec('ALTER TABLE checklist_progress ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE CASCADE');
        }

        db.exec(`
          CREATE INDEX IF NOT EXISTS idx_prospectuses_level_status
            ON prospectuses(status, education_level, institution_tier, is_featured);
          CREATE INDEX IF NOT EXISTS idx_checklist_progress_user
            ON checklist_progress(user_id);
        `);

        const tierToLevelMap: Array<[string, string]> = [
          ['SHS', 'Senior High Schools (SHS)'],
          ['STEM', 'STEM Schools'],
          ['TVET', 'Technical and TVET Institutions'],
          ['Technical University', 'Technical Universities'],
          ['University / Tertiary', 'Traditional Universities'],
          ['College of Education', 'Other Tertiary Institutions'],
          ['Health & Nursing Training', 'Other Tertiary Institutions'],
        ];
        const mapStmt = db.prepare(
          "UPDATE prospectuses SET education_level = ? WHERE institution_tier = ? AND trim(education_level) = ''"
        );
        for (const [tier, level] of tierToLevelMap) {
          mapStmt.run(level, tier);
        }

        const enrichById = db.prepare(`
          UPDATE prospectuses
          SET minimum_qualifications = CASE WHEN trim(minimum_qualifications) = '' THEN ? ELSE minimum_qualifications END,
              required_subjects = CASE WHEN trim(required_subjects) = '' THEN ? ELSE required_subjects END,
              contact_info = CASE WHEN trim(contact_info) = '' THEN ? ELSE contact_info END,
              is_featured = CASE WHEN is_featured = 0 THEN ? ELSE is_featured END
          WHERE id = ?
        `);

        const enrichmentRows: Array<{
          id: number;
          minimum_qualifications: string;
          required_subjects: string;
          contact_info: string;
          is_featured: number;
        }> = [
          {
            id: 1,
            minimum_qualifications:
              'BECE completion and official CSSPS placement into an accredited Senior High School or Senior High Technical School. Confirm programme-specific grades directly on CSSPS.',
            required_subjects:
              'Core BECE Subjects (English Language, Mathematics, Integrated Science, Social Studies) plus school/programme-relevant performance.',
            contact_info: 'GES / CSSPS Placement Portal: https://cssps.gov.gh · Assigned SHS Admissions Office',
            is_featured: 1,
          },
          {
            id: 3,
            minimum_qualifications:
              'BECE pass for Second-Cycle Free TVET placement via CSSPS, or CTVET Competency-Based Training (National Proficiency I & II / Certificate I & II) routes for youth and apprentices.',
            required_subjects:
              'BECE English, Mathematics & Basic Design and Technology (BDT) / Science foundations; CBT entry assessed per accredited institute.',
            contact_info: 'Ghana TVET Service (gtvets.gov.gh) & CTVET (ctvet.gov.gh)',
            is_featured: 1,
          },
          {
            id: 4,
            minimum_qualifications:
              'WASSCE (A1–C6 in 3 Core + 3 Electives), SSSCE (A–D in 6 subjects), TVET/NABPTEX Certificate II, or Mature Entrance pathway (25+ years) per ATU Admissions Directorate rules.',
            required_subjects:
              'Core English Language, Core Mathematics, and Integrated Science/Social Studies plus 3 programme-specific electives (Engineering, Science, Business, or Applied Arts).',
            contact_info: 'Accra Technical University Admissions · Tudu, Accra · https://atu.edu.gh',
            is_featured: 1,
          },
          {
            id: 5,
            minimum_qualifications:
              'WASSCE (A1–C6 in 6 subjects: 3 Core + 3 Electives), SSSCE (A–D), or CTVET/NABPTEX Certificate II progression into HND / BTech programmes.',
            required_subjects:
              'Core English Language, Core Mathematics, and Integrated Science/Social Studies plus relevant technical, science, or business electives.',
            contact_info: 'Kumasi Technical University Admissions · https://apply.kstu.edu.gh',
            is_featured: 0,
          },
          {
            id: 6,
            minimum_qualifications:
              'WASSCE credit passes (A1–C6) in 3 Core subjects and 3 Elective subjects with overall aggregate meeting programme requirements on admissions.ug.edu.gh (never exceeding UG/GTEC baselines).',
            required_subjects:
              'Core English, Core Mathematics, Integrated Science/Social Studies plus 3 relevant electives (e.g. Science electives for Health/Engineering; Arts/Business electives for Humanities/Law).',
            contact_info: 'University of Ghana Admissions Office, Legon · https://admissions.ug.edu.gh',
            is_featured: 1,
          },
          {
            id: 7,
            minimum_qualifications:
              'WASSCE credit passes (A1–C6) in 3 Core + 3 Elective subjects (or SSSCE A–D / approved mature/diploma routes). Confirm programme-specific cut-offs directly on apps.knust.edu.gh.',
            required_subjects:
              'Core English Language, Core Mathematics, Integrated Science/Social Studies plus programme electives (Physics/Chem/Elective Maths for Engineering; Bio/Chem for Health Sciences).',
            contact_info: 'KNUST Admissions Office, Kumasi · https://apps.knust.edu.gh/admissions/',
            is_featured: 1,
          },
          {
            id: 8,
            minimum_qualifications:
              'WASSCE (A1–C6) or SSSCE (A–D) in 6 subjects (3 Core + 3 Electives) for B.Ed Early Grade, Primary, or JHS specialisations.',
            required_subjects:
              'Core English Language, Core Mathematics, and Integrated Science or Social Studies plus 3 relevant electives for your chosen B.Ed track.',
            contact_info: 'PRINCOF / Colleges of Education Portal · https://admission.coeportal.edu.gh',
            is_featured: 1,
          },
          {
            id: 9,
            minimum_qualifications:
              'WASSCE (A1–C6) or SSSCE (A–D) in 6 subjects (3 Core + 3 Electives) satisfying Ministry of Health (MoH) & NMC programme criteria.',
            required_subjects:
              'Core English Language, Core Mathematics, and Core Integrated Science plus 3 electives (Biology, Chemistry, Physics, or General Arts/Home Economics per specific nursing/midwifery track).',
            contact_info: 'Ministry of Health Health Training Portal · https://register.healthtraining.gov.gh',
            is_featured: 1,
          },
        ];

        for (const row of enrichmentRows) {
          enrichById.run(
            row.minimum_qualifications,
            row.required_subjects,
            row.contact_info,
            row.is_featured,
            row.id
          );
        }

        // Seed STEM Schools admission & laboratory preparation guide if not yet present
        const stemExists = db
          .prepare("SELECT id FROM prospectuses WHERE institution_tier = 'STEM' AND status = 'Published' LIMIT 1")
          .get();
        if (!stemExists) {
          const stemDocuments = [
            'CSSPS Placement Slip & School Enrolment Form (Official Requirement)',
            'BECE Statement of Results / School Testimonial',
            'Birth Certificate or Ghana Card copy (for verification)',
            'NHIS Card & completed School Medical / Bio-Data Form',
            'Recent colour passport photographs (white or prescribed background)',
          ];
          const stemItems = {
            boarding: [
              'Hard-body suitcase / trunk and padlocks',
              'School uniforms, house attire, and closed shoes (wait for school placement notice)',
              'Bed sheets, pillow, pillowcases, blanket, mosquito net, and standard mattress (if not school-supplied)',
              'Toiletries (soap, sponge, towel, toothpaste, toothbrush, tissue, deodorant, sanitary pads)',
              'Non-programmable scientific calculator, mathematical set, and graph/science notebooks',
              'White laboratory coat and closed-toe shoes for Chemistry/Biology/Engineering practicals (confirm school rules)',
              'Bucket, drinking cup, plate, cutlery, and chop box',
            ],
            day: [
              'Prescribed STEM school uniform and closed shoes',
              'Non-programmable scientific calculator, mathematical set, and drawing/graph instruments',
              'Lab coat (where required for practical laboratory days) and backpack',
              'Reusable water bottle and admission documents folder',
            ],
            categorized: [
              {
                category: 'Academic documents',
                mode: 'Both',
                scope: 'Official Requirement',
                items: [
                  'Printed CSSPS Placement Form & Enrolment Form',
                  'BECE Statement of Results & JHS Testimonial',
                ],
              },
              {
                category: 'Personal documents',
                mode: 'Both',
                scope: 'Official Requirement',
                items: [
                  'Birth Certificate or Ghana Card copy',
                  'Active NHIS Card & completed School Health/Medical Form',
                  'Recent passport photographs',
                ],
              },
              {
                category: 'Clothing',
                mode: 'Both',
                scope: 'General Recommended',
                items: [
                  'Prescribed school uniforms, house wear, socks, and closed shoes (verify school colours on placement letter)',
                  'White laboratory coat for science/engineering labs (where specified by school)',
                ],
              },
              {
                category: 'Bedding',
                mode: 'Boarding',
                scope: 'General Recommended',
                items: [
                  'Two bedsheets, pillow, pillowcases, blanket, and mosquito net',
                  'Standard student mattress (only if your STEM school notice specifies bringing one)',
                ],
              },
              {
                category: 'Toiletries',
                mode: 'Boarding',
                scope: 'General Recommended',
                items: [
                  'Bath soap, sponge, towel, toothbrush, toothpaste, deodorant, toilet rolls, and sanitary pads',
                ],
              },
              {
                category: 'Learning materials',
                mode: 'Both',
                scope: 'General Recommended',
                items: [
                  'Non-programmable scientific calculator & mathematical instrument set',
                  'Graph books, science laboratory notebooks, pens, and technical drawing instruments',
                ],
              },
              {
                category: 'Other recommended items',
                mode: 'Boarding',
                scope: 'General Recommended',
                items: [
                  'Trunk / hard-body suitcase, chop box, and padlocks',
                  'Plastic bucket, plate, cup, cutlery, and torchlight/rechargeable lamp (check boarding rules)',
                ],
              },
            ],
          };

          db.prepare(
            `INSERT INTO prospectuses (
              school_id, institution_tier, education_level, requirement_scope, region,
              academic_year, title, version_label, status, reporting_date,
              orientation_info, uniform_notes, rules_notes,
              admission_requirements, minimum_qualifications, required_subjects,
              application_procedure, application_deadline, official_portal_url, contact_info,
              source_attribution, pdf_url, distribution_permission, copyright_confirmed, is_featured,
              fees_summary, documents_json, items_json, published_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Published', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 'Authorised Download', 1, 1, '', ?, ?, date('now'))`
          ).run(
            null,
            'STEM',
            'STEM Schools',
            'General Recommended Guidance',
            'National (All Regions)',
            '2026/2027',
            'GES National STEM Senior High Schools — Admission & STEM Preparation Guide',
            'v2026.1 (Current)',
            'Follows annual GES / CSSPS Senior High School reporting calendar',
            'Includes science laboratory safety briefing, robotics/AI studio induction, and elective subject registration (Engineering Science, Robotics, Computing, Biomedical Science).',
            'STEM Academies follow GES Free SHS uniform guidance plus school-specific house attire and laboratory coat policies; verify on your placement notice before sewing.',
            'Electronic gadgets, laptops, and robotics kits are strictly subject to individual STEM Academy boarding rules—confirm with school authorities before bringing personal devices.',
            'BECE completion and official CSSPS computerised placement into an accredited Ghana STEM Senior High School / STEM Academy (e.g. Abomosu STEM, Awaso STEM, Bosomtwe Girls STEM, Bosomtwe STEM Academy, Kpasenkpe STEM, Accra STEM Academy).',
            'Official BECE pass and CSSPS placement into Science, Engineering, Robotics, Aviation/Aerospace, Biomedical, or Computing STEM tracks.',
            'Strong BECE performance in Mathematics, Integrated Science, Computing/ICT, and English Language.',
            '1. Select accredited STEM Senior High Schools during BECE CSSPS school selection (or self-placement where vacancies open). 2. Print your CSSPS Placement Slip and Enrolment Form at cssps.gov.gh. 3. Report with verified medical, academic, and personal documents within the GES reporting window.',
            'Follows annual GES / CSSPS Placement & Reporting Calendar',
            'https://cssps.gov.gh',
            'GES STEM Directorate & CSSPS Portal (https://cssps.gov.gh)',
            'Ghana Education Service (GES) STEM Schools Directorate & CSSPS Guidelines',
            JSON.stringify(stemDocuments),
            JSON.stringify(stemItems)
          );
        }
      },
    },
    {
      version: 22,
      name: 'career_pathways_category_backfill_v22',
      run: () => {
        applyCareerPathwayEnrichments(db);
      },
    },
    {
      version: 23,
      name: 'exam_support_metadata_and_student_progress_v23',
      run: () => {
        const lrCols = getColumnNames(db, 'learning_resources');
        if (!lrCols.has('resource_year')) {
          db.exec("ALTER TABLE learning_resources ADD COLUMN resource_year TEXT NOT NULL DEFAULT ''");
        }
        const schedCols = getColumnNames(db, 'exam_schedules');
        if (!schedCols.has('issuing_authority')) {
          db.exec("ALTER TABLE exam_schedules ADD COLUMN issuing_authority TEXT NOT NULL DEFAULT 'WAEC Ghana'");
        }
        if (!schedCols.has('published_at')) {
          db.exec("ALTER TABLE exam_schedules ADD COLUMN published_at TEXT NOT NULL DEFAULT ''");
        }
        db.exec(`
          UPDATE exam_schedules
          SET issuing_authority = 'WAEC Ghana'
          WHERE TRIM(issuing_authority) = '';

          UPDATE exam_schedules
          SET published_at = substr(updated_at, 1, 10)
          WHERE TRIM(published_at) = '' AND TRIM(updated_at) != '';

          CREATE TABLE IF NOT EXISTS student_exam_progress (
            user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            completed_tasks_json TEXT NOT NULL DEFAULT '[]',
            practice_results_json TEXT NOT NULL DEFAULT '{}',
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
        `);
      },
    },
    {
      version: 24,
      name: 'help_support_tickets_faqs_and_policies_v24',
      disableForeignKeys: true,
      run: () => {
        const srCols = getColumnNames(db, 'support_requests');
        if (!srCols.has('attachment_stored_name') || !srCols.has('assigned_to')) {
          db.exec(`
            CREATE TABLE support_requests_new (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              ticket_code TEXT NOT NULL UNIQUE,
              user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
              category TEXT NOT NULL,
              sender_name TEXT NOT NULL,
              sender_email TEXT NOT NULL,
              sender_phone TEXT NOT NULL DEFAULT '',
              subject TEXT NOT NULL,
              message TEXT NOT NULL,
              target_reference TEXT NOT NULL DEFAULT '',
              attachment_name TEXT NOT NULL DEFAULT '',
              attachment_stored_name TEXT NOT NULL DEFAULT '',
              attachment_mime TEXT NOT NULL DEFAULT '',
              attachment_size_bytes INTEGER NOT NULL DEFAULT 0,
              status TEXT NOT NULL CHECK (status IN ('Open', 'In Review', 'Awaiting User', 'Resolved', 'Closed')) DEFAULT 'Open',
              priority TEXT NOT NULL CHECK (priority IN ('Low', 'Normal', 'High', 'Urgent')) DEFAULT 'Normal',
              assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
              assigned_to_name TEXT NOT NULL DEFAULT '',
              admin_response TEXT NOT NULL DEFAULT '',
              resolved_at TEXT NOT NULL DEFAULT '',
              closed_at TEXT NOT NULL DEFAULT '',
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            INSERT INTO support_requests_new (
              id, ticket_code, category, sender_name, sender_email, sender_phone,
              subject, message, status, admin_response, created_at, updated_at
            )
            SELECT
              id, ticket_code, category, sender_name, sender_email, sender_phone,
              subject, message,
              CASE WHEN status IN ('Open', 'In Review', 'Awaiting User', 'Resolved', 'Closed') THEN status ELSE 'Open' END,
              admin_response, created_at, updated_at
            FROM support_requests;

            DROP TABLE support_requests;
            ALTER TABLE support_requests_new RENAME TO support_requests;
          `);
        }

        db.exec(`
          CREATE TABLE IF NOT EXISTS support_ticket_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket_id INTEGER NOT NULL REFERENCES support_requests(id) ON DELETE CASCADE,
            sender_role TEXT NOT NULL CHECK (sender_role IN ('user', 'staff')),
            sender_name TEXT NOT NULL,
            sender_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            body TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE TABLE IF NOT EXISTS support_faqs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            category TEXT NOT NULL,
            question TEXT NOT NULL,
            answer TEXT NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0,
            is_featured INTEGER NOT NULL DEFAULT 0,
            is_published INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
        `);

        // Backfill threaded messages for any pre-existing support_requests without messages
        const existingTickets = db
          .prepare('SELECT id, sender_name, message, admin_response, created_at, updated_at FROM support_requests')
          .all() as Array<{
          id: number;
          sender_name: string;
          message: string;
          admin_response: string;
          created_at: string;
          updated_at: string;
        }>;
        const msgCountStmt = db.prepare('SELECT COUNT(*) AS cnt FROM support_ticket_messages WHERE ticket_id = ?');
        const insertMsgStmt = db.prepare(
          `INSERT INTO support_ticket_messages (ticket_id, sender_role, sender_name, sender_user_id, body, created_at)
           VALUES (?, ?, ?, NULL, ?, ?)`
        );
        for (const t of existingTickets) {
          const existingMsgs = (msgCountStmt.get(t.id) as {cnt: number}).cnt;
          if (existingMsgs === 0) {
            insertMsgStmt.run(t.id, 'user', t.sender_name, t.message, t.created_at);
            if (t.admin_response && t.admin_response.trim()) {
              insertMsgStmt.run(t.id, 'staff', 'EduTrust Support Team', t.admin_response.trim(), t.updated_at || t.created_at);
            }
          }
        }

        // Seed default searchable Help Centre FAQs if empty
        const faqCnt = (db.prepare('SELECT COUNT(*) AS cnt FROM support_faqs').get() as {cnt: number}).cnt;
        if (faqCnt === 0) {
          const seedFaqs: Array<[string, string, string, number, number]> = [
            [
              'Student Support',
              'Is EduTrust Ghana completely free for BECE and WASSCE students?',
              'Yes. All public school discovery across Ghana’s 16 regions, BECE & WASSCE revision materials, learning notes, scholarships, admission prospectuses, and guidance tools are 100% free with no mandatory registration.',
              1,
              1,
            ],
            [
              'Student Support',
              'Does EduTrust Ghana collect WAEC Result Checker PINs, voucher serials, or index numbers?',
              'Never. EduTrust Ghana is strictly an independent guidance hub. Always enter your WAEC index number and Result Checker PIN solely on official WAEC portals (ghana.waecdirect.org or eresults.waecgh.org). Never share voucher PINs in support tickets either.',
              2,
              1,
            ],
            [
              'Parent & Guardian Support',
              'How does Parent/Guardian consent work for under-18 career counselling bookings?',
              'In line with child safeguarding and Ghana’s Data Protection Act, 2012 (Act 843) principles, students under 18 requesting a counsellor appointment must provide guardian consent confirmation and a parent/guardian contact number before booking confirmation.',
              3,
              1,
            ],
            [
              'Parent & Guardian Support',
              'How can parents verify boarding, fees, and CSSPS admission requirements for a school?',
              'Open any school profile in the School Directory or visit the Admission & Prospectus Centre to view boarding/day status, verified contact details, programmes offered, and downloadable preparation checklists. Always confirm final placement instructions on cssps.gov.gh and with the school’s administration.',
              4,
              0,
            ],
            [
              'Teacher & Educator Support',
              'How do school heads or teachers submit corrections to school profiles or add an institution?',
              'Submit a Support Ticket under "School Update Request" (or attach an official school update letter in PDF/image format), or email megaprophetgyan@gmail.com. Authorised teachers assigned to a school can also coordinate with administrators to update prospectuses and candidate guidance.',
              5,
              1,
            ],
            [
              'Teacher & Educator Support',
              'Who can access private candidate management records in EduTrust Ghana?',
              'Private candidate records are restricted strictly to authenticated Super Admins, Administrators, and authorised Teachers. Public visitors, advertisers, students, and unrelated staff roles never have access to private candidate data.',
              6,
              0,
            ],
            [
              'Account & Login Assistance',
              'What should I do if I forget my account password or cannot sign in?',
              'Click "Forgot Password" inside the Sign In modal. Where automated email delivery is unavailable, the platform generates an Administrator-Assisted Recovery request—or contact our support helpline on +233544660316 / megaprophetgyan@gmail.com with your registered email address.',
              7,
              1,
            ],
            [
              'Account & Login Assistance',
              'How do I track my support ticket response after submitting a request?',
              'When you submit a support ticket, you receive a unique reference code (such as SHSG-XXXXXX). Open the Support Tickets tab, enter your ticket reference code and email address in the Ticket Tracker, or sign in to view all your tickets and replies automatically under "My Support Tickets".',
              8,
              0,
            ],
            [
              'Technical Support',
              'Why is a PDF study guide or prospectus not opening on my phone?',
              'Ensure your mobile browser allows inline PDF previews or choose the "Download PDF" button to open the file with your device PDF viewer. If a link fails, submit a "Technical Problem" ticket with the resource title so our team can repair the file promptly.',
              9,
              0,
            ],
            [
              'Technical Support',
              'Can I install EduTrust Ghana on Android or mobile as an offline-ready app?',
              'Yes. EduTrust Ghana supports Progressive Web App (PWA) installation from Chrome, Edge, or Safari ("Add to Home Screen"). Public school directories and guides cache safely without ever caching private accounts, counselling notes, or support conversations.',
              10,
              0,
            ],
            [
              'Educational Guidance',
              'Does the School Selection Checker or Career Assessment guarantee CSSPS or university admission?',
              'No. Selection checkers, BECE/WASSCE aggregate tools, and career assessments provide advisory guidance only. Official cut-off aggregates and placement outcomes are decided exclusively by GES/CSSPS, GTEC, CTVET, and admitting institutions each year.',
              11,
              1,
            ],
            [
              'Educational Guidance',
              'Where can JHS and SHS students check verified BECE and WASSCE timetables?',
              'Visit the BECE & WASSCE Examination Support Centre. Verified examination schedules display their issuing authority (such as WAEC Ghana) and publication date; schedules without confirmed official dates clearly display "Pending Official Release" rather than estimated dates.',
              12,
              0,
            ],
            [
              'General & Policies',
              'Is EduTrust Ghana operated by WAEC, GES, CSSPS, NaCCA, or CTVET?',
              'No. EduTrust Ghana is an independent Ghana educational guidance platform. We provide curated public guidance and direct outbound links to official portals including waecgh.org, ghana.waecdirect.org, and cssps.gov.gh.',
              13,
              1,
            ],
            [
              'General & Policies',
              'How do I report incorrect school data, misleading adverts, or safeguarding concerns?',
              'Use the Transparency & Reporting section or submit a Support Ticket selecting "Incorrect Information", "Report Suspicious Advertisement", or "Complaint / Safeguarding". For urgent safeguarding matters, call or WhatsApp +233544660316 immediately.',
              14,
              1,
            ],
          ];
          const faqStmt = db.prepare(
            `INSERT INTO support_faqs (category, question, answer, sort_order, is_featured, is_published)
             VALUES (?, ?, ?, ?, ?, 1)`
          );
          for (const row of seedFaqs) {
            faqStmt.run(...row);
          }
        }
      },
    },
    {
      version: 25,
      name: 'advertising_integrity_archiving_and_test_classification_v25',
      disableForeignKeys: true,
      run: () => {
        const advCols = getColumnNames(db, 'advertisers');
        if (!advCols.has('is_test_data')) {
          db.exec('ALTER TABLE advertisers ADD COLUMN is_test_data INTEGER NOT NULL DEFAULT 0;');
        }

        const adCols = getColumnNames(db, 'advertisements');
        if (!adCols.has('is_archived')) {
          db.exec('ALTER TABLE advertisements ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0;');
        }
        if (!adCols.has('archived_at')) {
          db.exec("ALTER TABLE advertisements ADD COLUMN archived_at TEXT NOT NULL DEFAULT '';");
        }
        if (!adCols.has('archived_by')) {
          db.exec('ALTER TABLE advertisements ADD COLUMN archived_by INTEGER REFERENCES users(id) ON DELETE SET NULL;');
        }
        if (!adCols.has('is_test_data')) {
          db.exec('ALTER TABLE advertisements ADD COLUMN is_test_data INTEGER NOT NULL DEFAULT 0;');
        }

        // Rebuild ad_events without ON DELETE CASCADE and add visitor_hash + is_test_data
        const eventFks = db.pragma('foreign_key_list(ad_events)') as Array<{on_delete?: string}>;
        const eventCols = getColumnNames(db, 'ad_events');
        if (
          eventFks.some((fk) => String(fk.on_delete || '').toUpperCase() === 'CASCADE') ||
          !eventCols.has('visitor_hash') ||
          !eventCols.has('is_test_data')
        ) {
          const hasVisitorHash = eventCols.has('visitor_hash');
          const hasTestFlag = eventCols.has('is_test_data');
          db.exec(`
            CREATE TABLE ad_events_v25 (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              advertisement_id INTEGER NOT NULL REFERENCES advertisements(id) ON DELETE RESTRICT,
              event_type TEXT NOT NULL CHECK (event_type IN ('impression', 'click')),
              placement TEXT NOT NULL DEFAULT '',
              visitor_hash TEXT NOT NULL DEFAULT '',
              is_test_data INTEGER NOT NULL DEFAULT 0,
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            INSERT INTO ad_events_v25 (
              id, advertisement_id, event_type, placement, visitor_hash, is_test_data, created_at
            )
            SELECT
              id,
              advertisement_id,
              event_type,
              placement,
              ${hasVisitorHash ? 'visitor_hash' : "''"},
              ${hasTestFlag ? 'is_test_data' : '0'},
              created_at
            FROM ad_events;

            DROP TABLE ad_events;
            ALTER TABLE ad_events_v25 RENAME TO ad_events;
          `);
        }

        // Rebuild ad_payments without ON DELETE CASCADE and add is_test_data
        const payFks = db.pragma('foreign_key_list(ad_payments)') as Array<{on_delete?: string}>;
        const payCols = getColumnNames(db, 'ad_payments');
        if (
          payFks.some((fk) => String(fk.on_delete || '').toUpperCase() === 'CASCADE') ||
          !payCols.has('is_test_data')
        ) {
          const hasPayTestFlag = payCols.has('is_test_data');
          db.exec(`
            CREATE TABLE ad_payments_v25 (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              advertisement_id INTEGER NOT NULL REFERENCES advertisements(id) ON DELETE RESTRICT,
              provider TEXT NOT NULL CHECK (provider IN ('Manual', 'Paystack', 'Flutterwave', 'Hubtel')),
              reference TEXT NOT NULL UNIQUE,
              amount_ghs REAL NOT NULL,
              currency TEXT NOT NULL DEFAULT 'GHS',
              status TEXT NOT NULL CHECK (status IN ('Pending', 'Verified', 'Recorded', 'Failed')) DEFAULT 'Recorded',
              notes TEXT NOT NULL DEFAULT '',
              recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
              webhook_payload_hash TEXT,
              verified_at TEXT,
              is_test_data INTEGER NOT NULL DEFAULT 0,
              paid_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            INSERT INTO ad_payments_v25 (
              id, advertisement_id, provider, reference, amount_ghs, currency, status,
              notes, recorded_by, webhook_payload_hash, verified_at, is_test_data, paid_at
            )
            SELECT
              id, advertisement_id, provider, reference, amount_ghs, currency, status,
              notes, recorded_by, webhook_payload_hash, verified_at,
              ${hasPayTestFlag ? 'is_test_data' : '0'},
              paid_at
            FROM ad_payments;

            DROP TABLE ad_payments;
            ALTER TABLE ad_payments_v25 RENAME TO ad_payments;
          `);
        }

        // Ensure advertisement_placements is backfilled for existing campaigns and indexed
        db.exec(`
          INSERT OR IGNORE INTO advertisement_placements (advertisement_id, placement)
          SELECT id, placement
          FROM advertisements
          WHERE TRIM(placement) != '';

          CREATE INDEX IF NOT EXISTS idx_ads_active_archive
            ON advertisements(is_archived, approval_status, is_test_data, start_date, end_date);
          CREATE INDEX IF NOT EXISTS idx_ad_placements_ad
            ON advertisement_placements(advertisement_id, placement);
          CREATE INDEX IF NOT EXISTS idx_ad_events_dedup
            ON ad_events(advertisement_id, event_type, placement, visitor_hash, created_at);
          CREATE INDEX IF NOT EXISTS idx_ad_events_ad_type
            ON ad_events(advertisement_id, event_type, is_test_data);
          CREATE INDEX IF NOT EXISTS idx_ad_events_created
            ON ad_events(created_at);
          CREATE INDEX IF NOT EXISTS idx_ad_payments_ad_status
            ON ad_payments(advertisement_id, status, is_test_data);

          -- Preserve & classify seeded synthetic advertisers, campaigns, payments, and their events as TEST/DEMO
          UPDATE advertisers
          SET is_test_data = 1
          WHERE lower(contact_email) LIKE '%@example-gh.org'
             OR lower(website) LIKE '%shsguide.local%';

          UPDATE advertisements
          SET is_test_data = 1
          WHERE advertiser_id IN (SELECT id FROM advertisers WHERE is_test_data = 1)
             OR title IN (
               'Approved WASSCE Core & Elective Workbook Bundles',
               'Holiday Robotics & Coding Bootcamps for SHS Freshers',
               'Explore CTVET Accredited Engineering & Solar Trades',
               'Back-to-SHS Trunk, Chop Box & Stationery Directory Guide'
             );

          UPDATE ad_payments
          SET is_test_data = 1
          WHERE reference IN ('MAN-SHSG-2026-001', 'MAN-SHSG-2026-002', 'MAN-SHSG-2026-003')
             OR advertisement_id IN (SELECT id FROM advertisements WHERE is_test_data = 1);

          UPDATE ad_events
          SET is_test_data = 1
          WHERE advertisement_id IN (SELECT id FROM advertisements WHERE is_test_data = 1);
        `);
      },
    },
    {
      version: 26,
      name: 'security_remediation_phase1_v26',
      run: () => {
        const userCols = getColumnNames(db, 'users');
        if (!userCols.has('mfa_pending_secret')) {
          db.exec('ALTER TABLE users ADD COLUMN mfa_pending_secret TEXT;');
        }

        // Safely archive synthetic demonstration ads so test campaigns never appear live publicly
        db.exec(`
          UPDATE advertisements
          SET is_archived = 1,
              archived_at = CASE WHEN trim(archived_at) = '' THEN datetime('now') ELSE archived_at END
          WHERE is_test_data = 1 AND is_archived = 0;
        `);

        // Lock initial bootstrap flag on pre-existing installations that already have an admin account
        const adminRow = db
          .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin')")
          .get() as {cnt: number};
        if (adminRow.cnt > 0) {
          db.prepare("INSERT OR IGNORE INTO app_settings (key, value) VALUES ('initial_admin_bootstrapped', '1')").run();
        }
      },
    },
    {
      version: 27,
      name: 'privacy_safeguarding_phase2_v27',
      run: () => {
        const spCols = getColumnNames(db, 'student_profiles');
        if (!spCols.has('age_bracket')) {
          db.exec("ALTER TABLE student_profiles ADD COLUMN age_bracket TEXT NOT NULL DEFAULT 'unspecified';");
        }
        if (!spCols.has('is_minor')) {
          db.exec('ALTER TABLE student_profiles ADD COLUMN is_minor INTEGER NOT NULL DEFAULT 0;');
        }
        if (!spCols.has('guardian_name')) {
          db.exec("ALTER TABLE student_profiles ADD COLUMN guardian_name TEXT NOT NULL DEFAULT '';");
        }
        if (!spCols.has('guardian_contact')) {
          db.exec("ALTER TABLE student_profiles ADD COLUMN guardian_contact TEXT NOT NULL DEFAULT '';");
        }
        if (!spCols.has('guardian_relationship')) {
          db.exec("ALTER TABLE student_profiles ADD COLUMN guardian_relationship TEXT NOT NULL DEFAULT '';");
        }
        if (!spCols.has('guardian_consent_at')) {
          db.exec("ALTER TABLE student_profiles ADD COLUMN guardian_consent_at TEXT NOT NULL DEFAULT '';");
        }
        if (!spCols.has('privacy_consent_version')) {
          db.exec("ALTER TABLE student_profiles ADD COLUMN privacy_consent_version TEXT NOT NULL DEFAULT '';");
        }
        if (!spCols.has('privacy_consented_at')) {
          db.exec("ALTER TABLE student_profiles ADD COLUMN privacy_consented_at TEXT NOT NULL DEFAULT '';");
        }

        const cbCols = getColumnNames(db, 'counselling_bookings');
        if (!cbCols.has('guardian_verified')) {
          db.exec('ALTER TABLE counselling_bookings ADD COLUMN guardian_verified INTEGER NOT NULL DEFAULT 0;');
        }
        if (!cbCols.has('guardian_verified_by')) {
          db.exec('ALTER TABLE counselling_bookings ADD COLUMN guardian_verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL;');
        }
        if (!cbCols.has('guardian_verified_at')) {
          db.exec("ALTER TABLE counselling_bookings ADD COLUMN guardian_verified_at TEXT NOT NULL DEFAULT '';");
        }
        if (!cbCols.has('safeguarding_flag')) {
          db.exec('ALTER TABLE counselling_bookings ADD COLUMN safeguarding_flag INTEGER NOT NULL DEFAULT 0;');
        }
        if (!cbCols.has('safeguarding_notes')) {
          db.exec("ALTER TABLE counselling_bookings ADD COLUMN safeguarding_notes TEXT NOT NULL DEFAULT '';");
        }
        if (!cbCols.has('safeguarding_escalated_at')) {
          db.exec("ALTER TABLE counselling_bookings ADD COLUMN safeguarding_escalated_at TEXT NOT NULL DEFAULT '';");
        }

        db.exec(`
          CREATE TABLE IF NOT EXISTS privacy_consents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            subject_email TEXT NOT NULL DEFAULT '',
            consent_type TEXT NOT NULL,
            policy_version TEXT NOT NULL,
            granted INTEGER NOT NULL DEFAULT 1,
            is_minor INTEGER NOT NULL DEFAULT 0,
            guardian_name TEXT NOT NULL DEFAULT '',
            guardian_contact TEXT NOT NULL DEFAULT '',
            context TEXT NOT NULL DEFAULT '',
            ip_address TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE TABLE IF NOT EXISTS privacy_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            request_code TEXT NOT NULL UNIQUE,
            user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            requester_name TEXT NOT NULL,
            requester_email TEXT NOT NULL,
            requester_phone TEXT NOT NULL DEFAULT '',
            request_type TEXT NOT NULL CHECK (request_type IN ('Access / Export', 'Rectification', 'Erasure / Deletion', 'Consent Withdrawal', 'Objection / Restriction')),
            details TEXT NOT NULL,
            is_minor_subject INTEGER NOT NULL DEFAULT 0,
            guardian_name TEXT NOT NULL DEFAULT '',
            guardian_contact TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL CHECK (status IN ('Received', 'In Review', 'Completed', 'Declined')) DEFAULT 'Received',
            due_date TEXT NOT NULL DEFAULT '',
            handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
            resolution_notes TEXT NOT NULL DEFAULT '',
            completed_at TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE INDEX IF NOT EXISTS idx_privacy_consents_user ON privacy_consents(user_id, created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_privacy_consents_email ON privacy_consents(subject_email);
          CREATE INDEX IF NOT EXISTS idx_privacy_requests_status ON privacy_requests(status, created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_privacy_requests_user ON privacy_requests(user_id);
        `);
      },
    },
    {
      version: 28,
      name: 'phase2_5_safeguarding_privacy_hardening_v28',
      run: () => {
        const cbCols = getColumnNames(db, 'counselling_bookings');
        if (!cbCols.has('guardian_verification_method')) {
          db.exec("ALTER TABLE counselling_bookings ADD COLUMN guardian_verification_method TEXT NOT NULL DEFAULT '';");
        }
        if (!cbCols.has('guardian_verification_notes')) {
          db.exec("ALTER TABLE counselling_bookings ADD COLUMN guardian_verification_notes TEXT NOT NULL DEFAULT '';");
        }
        db.exec(
          "UPDATE counselling_bookings SET guardian_verification_method = 'Legacy Verified Flag' WHERE guardian_verified = 1 AND guardian_verification_method = '';"
        );

        const prCols = getColumnNames(db, 'privacy_requests');
        if (!prCols.has('identity_verified')) {
          db.exec('ALTER TABLE privacy_requests ADD COLUMN identity_verified INTEGER NOT NULL DEFAULT 0;');
        }
        if (!prCols.has('verification_method')) {
          db.exec("ALTER TABLE privacy_requests ADD COLUMN verification_method TEXT NOT NULL DEFAULT '';");
        }
        db.exec(
          "UPDATE privacy_requests SET identity_verified = 1, verification_method = 'Authenticated Session' WHERE user_id IS NOT NULL AND identity_verified = 0;"
        );
      },
    },
    {
      version: 29,
      name: 'payment_webhook_lifecycle_v29',
      disableForeignKeys: true,
      run: () => {
        const payRow = db
          .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ad_payments'")
          .get() as {sql?: string} | undefined;
        const sqlText = String(payRow?.sql || '');
        if (!sqlText.includes("'Refunded'") || !sqlText.includes("'Cancelled'")) {
          db.exec(`
            CREATE TABLE ad_payments_v29 (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              advertisement_id INTEGER NOT NULL REFERENCES advertisements(id) ON DELETE RESTRICT,
              provider TEXT NOT NULL CHECK (provider IN ('Manual', 'Paystack', 'Flutterwave', 'Hubtel')),
              reference TEXT NOT NULL UNIQUE,
              amount_ghs REAL NOT NULL,
              currency TEXT NOT NULL DEFAULT 'GHS',
              status TEXT NOT NULL CHECK (status IN ('Pending', 'Verified', 'Recorded', 'Failed', 'Cancelled', 'Refunded')) DEFAULT 'Recorded',
              notes TEXT NOT NULL DEFAULT '',
              recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
              webhook_payload_hash TEXT,
              verified_at TEXT,
              is_test_data INTEGER NOT NULL DEFAULT 0,
              paid_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            INSERT INTO ad_payments_v29 (
              id, advertisement_id, provider, reference, amount_ghs, currency, status,
              notes, recorded_by, webhook_payload_hash, verified_at, is_test_data, paid_at
            )
            SELECT
              id, advertisement_id, provider, reference, amount_ghs, currency, status,
              notes, recorded_by, webhook_payload_hash, verified_at, is_test_data, paid_at
            FROM ad_payments;

            DROP TABLE ad_payments;
            ALTER TABLE ad_payments_v29 RENAME TO ad_payments;

            CREATE INDEX IF NOT EXISTS idx_ad_payments_ad_status
              ON ad_payments(advertisement_id, status, is_test_data);
          `);
        }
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

export const DEFAULT_RETENTION_POLICY = {
  expiredSessionsDays: 0,
  expiredResetTokensDays: 0,
  guestChecklistDays: 90,
  adEventVisitorHashDays: 90,
  resolvedSupportScrubDays: 365,
} as const;

export interface RetentionCleanupReport {
  dryRun: boolean;
  ranAt: string;
  policy: typeof DEFAULT_RETENTION_POLICY;
  counts: {
    expiredSessions: number;
    expiredResetTokens: number;
    staleGuestChecklists: number;
    scrubbedAdVisitorHashes: number;
    anonymizedClosedSupport: number;
  };
}

export function runDataRetentionCleanup(
  db: Database.Database,
  options: {dryRun?: boolean; startupOnly?: boolean} = {}
): RetentionCleanupReport {
  const dryRun = Boolean(options.dryRun);
  const startupOnly = Boolean(options.startupOnly);

  const expiredSessions = Number(
    (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM sessions WHERE datetime(expires_at) <= datetime('now')")
        .get() as {cnt: number}
    )?.cnt || 0
  );

  const expiredResetTokens = Number(
    (
      db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM users WHERE reset_token_hash IS NOT NULL AND (reset_expires_at IS NULL OR datetime(reset_expires_at) <= datetime('now'))"
        )
        .get() as {cnt: number}
    )?.cnt || 0
  );

  const staleGuestChecklists = startupOnly
    ? 0
    : Number(
        (
          db
            .prepare(
              `SELECT COUNT(*) AS cnt FROM checklist_progress
               WHERE user_id IS NULL AND datetime(updated_at) < datetime('now', '-${DEFAULT_RETENTION_POLICY.guestChecklistDays} days')`
            )
            .get() as {cnt: number}
        )?.cnt || 0
      );

  const scrubbedAdVisitorHashes = startupOnly
    ? 0
    : Number(
        (
          db
            .prepare(
              `SELECT COUNT(*) AS cnt FROM ad_events
               WHERE visitor_hash != '' AND visitor_hash != 'scrubbed'
                 AND datetime(created_at) < datetime('now', '-${DEFAULT_RETENTION_POLICY.adEventVisitorHashDays} days')`
            )
            .get() as {cnt: number}
        )?.cnt || 0
      );

  const anonymizedClosedSupport = startupOnly
    ? 0
    : Number(
        (
          db
            .prepare(
              `SELECT COUNT(*) AS cnt FROM support_requests
               WHERE status IN ('Resolved', 'Closed')
                 AND category NOT IN ('Complaint / Safeguarding', 'Privacy & Data Request')
                 AND sender_name != 'Archived Submitter'
                 AND datetime(updated_at) < datetime('now', '-${DEFAULT_RETENTION_POLICY.resolvedSupportScrubDays} days')`
            )
            .get() as {cnt: number}
        )?.cnt || 0
      );

  if (!dryRun) {
    const tx = db.transaction(() => {
      if (expiredSessions > 0) {
        db.prepare("DELETE FROM sessions WHERE datetime(expires_at) <= datetime('now')").run();
      }
      if (expiredResetTokens > 0) {
        db.prepare(
          "UPDATE users SET reset_token_hash = NULL, reset_expires_at = NULL, reset_attempts = 0 WHERE reset_token_hash IS NOT NULL AND (reset_expires_at IS NULL OR datetime(reset_expires_at) <= datetime('now'))"
        ).run();
      }
      if (!startupOnly) {
        if (staleGuestChecklists > 0) {
          db.prepare(
            `DELETE FROM checklist_progress
             WHERE user_id IS NULL AND datetime(updated_at) < datetime('now', '-${DEFAULT_RETENTION_POLICY.guestChecklistDays} days')`
          ).run();
        }
        if (scrubbedAdVisitorHashes > 0) {
          db.prepare(
            `UPDATE ad_events SET visitor_hash = 'scrubbed'
             WHERE visitor_hash != '' AND visitor_hash != 'scrubbed'
               AND datetime(created_at) < datetime('now', '-${DEFAULT_RETENTION_POLICY.adEventVisitorHashDays} days')`
          ).run();
        }
        if (anonymizedClosedSupport > 0) {
          db.prepare(
            `UPDATE support_requests
             SET sender_phone = '', sender_name = 'Archived Submitter', sender_email = 'archived@redacted.local'
             WHERE status IN ('Resolved', 'Closed')
               AND category NOT IN ('Complaint / Safeguarding', 'Privacy & Data Request')
               AND sender_name != 'Archived Submitter'
               AND datetime(updated_at) < datetime('now', '-${DEFAULT_RETENTION_POLICY.resolvedSupportScrubDays} days')`
          ).run();
        }
      }
    });
    tx();
  }

  return {
    dryRun,
    ranAt: new Date().toISOString(),
    policy: DEFAULT_RETENTION_POLICY,
    counts: {
      expiredSessions,
      expiredResetTokens,
      staleGuestChecklists,
      scrubbedAdVisitorHashes,
      anonymizedClosedSupport,
    },
  };
}
