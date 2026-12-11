export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'counsellor'
  | 'content_manager'
  | 'teacher'
  | 'viewer'
  | 'public_user';

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  assigned_school_id: number | null;
  mfa_enabled: boolean;
}

export type DirectorySection =
  | 'SHS'
  | 'TVET'
  | 'STEM'
  | 'Technical University'
  | 'Other Institutions';

export const INSTITUTION_CATEGORIES = [
  'Basic Schools (KG, Primary and JHS)',
  'Senior High Schools (SHS)',
  'Technical and Vocational Education and Training (TVET)',
  'STEM Schools',
  'Public Universities',
  'Private Universities',
  'Technical Universities',
  'Colleges of Education',
  'Nursing and Midwifery Training Institutions',
  'Agricultural Colleges and Institutions',
  'Maritime and Aviation Training Institutions',
  'Hospitality and Tourism Schools',
  'ICT and Technology Training Centres',
  'Media and Communication Schools',
  'Art, Music and Creative Institutions',
  'Sports Academies',
  'Language Schools',
  'Professional Training Institutions',
  'Special Education Institutions',
  'Apprenticeship and Skills Training Centres',
  'Adult and Continuing Education Centres',
  'International Schools',
  'Private Career and Vocational Academies',
] as const;

export type InstitutionCategory = (typeof INSTITUTION_CATEGORIES)[number];

export interface InstitutionCategoryRecord {
  id: number;
  slug: string;
  name: string;
  description: string;
  regulator: string;
  default_section: DirectorySection;
  display_order: number;
  is_active: number;
  institution_count?: number;
  verified_count?: number;
  provisional_count?: number;
  unverified_count?: number;
}

export type SchoolCategory =
  | 'Category A'
  | 'Category B'
  | 'Category C'
  | 'TVET'
  | 'Special'
  | 'STEM'
  | 'Tertiary TVET'
  | 'Unclassified';

export type VerificationStatus =
  | 'Verified'
  | 'Provisional'
  | 'Unverified'
  | 'Pending Review'
  | 'Archived';

export type StemClassification =
  | ''
  | 'Dedicated STEM School'
  | 'SHS with Science & Technology Programme'
  | 'Institution with Specialised STEM Facilities / Initiative';

export interface School {
  id: number;
  code: string;
  name: string;
  region: string;
  district: string;
  town: string;
  category: SchoolCategory;
  school_type: string;
  boarding_status: 'Boarding' | 'Day' | 'Boarding & Day' | 'Non-Residential';
  gender_policy: string;
  directory_section: DirectorySection;
  institution_category?: string;
  institution_type: string;
  stem_classification: StemClassification;
  stem_focus: string;
  training_programmes: string[];
  qualification_offered: string;
  accreditation_status: string;
  source_of_info: string;
  description: string;
  facilities?: string;
  admission_requirements?: string;
  published_fees?: string;
  application_info?: string;
  gallery_images?: string[];
  physical_address: string;
  postal_address: string;
  gps_location: string;
  phone: string;
  alt_phone: string;
  whatsapp: string;
  email: string;
  website: string;
  facebook_url: string;
  instagram_url: string;
  youtube_url: string;
  other_url: string;
  logo_url: string;
  verification_status: VerificationStatus;
  verified_at: string;
  updated_at: string;
  is_archived?: number;
  is_featured?: number;
  is_sponsored?: number;
  programmes?: Array<{id: number; name: string; slug: string}>;
  programme_ids?: number[];
}

export interface DirectoryFacets {
  regions: string[];
  districtsByRegion: Record<string, string[]>;
  institutionTypes: string[];
  institutionCategories?: string[];
  categories: string[];
  trainingProgrammes?: string[];
}

export interface Programme {
  id: number;
  slug: string;
  name: string;
  classification: string;
  description: string;
  objectives: string;
  core_subjects: string[];
  elective_subjects: string[];
  skills: string[];
  careers: string[];
  tertiary_courses: string[];
  further_study: string[];
  industries: string[];
  is_published: number;
}

export interface Subject {
  id: number;
  code: string;
  name: string;
  subject_type: 'Core' | 'Elective' | 'TVET';
  category: string;
  description: string;
}

export interface SubjectCombination {
  id: number;
  programme_id: number;
  programme_name: string;
  title: string;
  subjects: string[];
  status: 'Approved' | 'Recommended';
  requirements: string;
  conflicts_note: string;
  careers: string[];
  tertiary: string[];
}

export interface StemTopic {
  id: number;
  slug: string;
  title: string;
  domain: string;
  explanation: string;
  learning_pathways: string[];
  practical_activities: string[];
  project_ideas: string[];
  lab_opportunities: string;
  related_programmes: string[];
  careers: string[];
  tertiary_courses: string[];
}

export interface TvetField {
  id: number;
  slug: string;
  title: string;
  category: string;
  distinction_note: string;
  overview: string;
  practical_skills: string[];
  tools_equipment: string[];
  careers: string[];
  entrepreneurship: string[];
  training_pathways: string[];
  certification_info: string;
}

export const CAREER_CATEGORIES = [
  'Health and Medicine',
  'Engineering and Technology',
  'Business and Finance',
  'Education',
  'Law and Governance',
  'Agriculture',
  'Science and Research',
  'Arts and Communication',
  'Skilled Trades and Technical Careers',
  'Entrepreneurship',
] as const;

export type CareerCategory = (typeof CAREER_CATEGORIES)[number];

export interface CareerPathway {
  id: number;
  slug: string;
  title: string;
  career_category?: string;
  secondary_categories?: string[];
  description: string;
  responsibilities?: string[];
  required_qualifications?: string;
  programmes: string[];
  subjects: string[];
  skills: string[];
  tertiary_courses: string[];
  tvet_pathways?: string[];
  certifications?: string[];
  further_study: string[];
  industries: string[];
  employment_areas: string[];
  entrepreneurship: string[];
  career_progression?: string[];
  is_published?: number;
}

export const PROSPECTUS_TIERS = [
  'SHS',
  'STEM',
  'TVET',
  'Technical University',
  'University / Tertiary',
  'College of Education',
  'Health & Nursing Training',
] as const;

export const ADMISSION_EDUCATION_LEVELS = [
  'Senior High Schools (SHS)',
  'STEM Schools',
  'Technical and TVET Institutions',
  'Technical Universities',
  'Traditional Universities',
  'Other Tertiary Institutions',
] as const;

export type AdmissionEducationLevel = (typeof ADMISSION_EDUCATION_LEVELS)[number];

export const PROSPECTUS_REQUIREMENT_SCOPES = [
  'General Recommended Guidance',
  'Official School Requirement',
] as const;

export const PROSPECTUS_DISTRIBUTION_PERMISSIONS = [
  'Authorised Download',
  'Admin Verified Upload',
  'Official Link Only',
] as const;

export const CHECKLIST_PREPARATION_CATEGORIES = [
  'Academic documents',
  'Personal documents',
  'Clothing',
  'Bedding',
  'Toiletries',
  'Learning materials',
  'Other recommended items',
] as const;

export type ChecklistPreparationCategory = (typeof CHECKLIST_PREPARATION_CATEGORIES)[number];

export const PROSPECTUS_ITEM_CATEGORIES = [
  'Clothing & Footwear',
  'Stationery & Academic',
  'Toiletries & Personal Care',
  'Bedding & Dormitory',
  'Workshop, Clinical & Other Essentials',
] as const;

export interface CategorizedChecklistGroup {
  category: string;
  mode: 'Boarding' | 'Day' | 'Both';
  scope: 'General Recommended' | 'Official Requirement';
  items: string[];
}

export interface ProspectusRecord {
  id: number;
  school_id: number | null;
  school_name: string | null;
  school_region?: string | null;
  school_category?: string | null;
  school_phone?: string | null;
  school_email?: string | null;
  school_website?: string | null;
  school_address?: string | null;
  school_logo_url?: string | null;
  directory_section?: string | null;
  institution_tier?: string;
  education_level?: string;
  requirement_scope?: string;
  region?: string;
  academic_year: string;
  title: string;
  version_label: string;
  status: 'Published' | 'Archived';
  reporting_date: string;
  orientation_info: string;
  uniform_notes: string;
  rules_notes: string;
  admission_requirements?: string;
  minimum_qualifications?: string;
  required_subjects?: string;
  application_procedure?: string;
  application_deadline?: string;
  official_portal_url?: string;
  contact_info?: string;
  source_attribution?: string;
  pdf_url?: string;
  distribution_permission?: 'Authorised Download' | 'Admin Verified Upload' | 'Official Link Only';
  copyright_confirmed?: number;
  is_featured?: number;
  download_count?: number;
  view_count?: number;
  fees_summary?: string;
  documents: string[];
  items: {
    boarding?: string[];
    day?: string[];
    schoolUseGroups?: Record<string, string[]>;
    categorized?: CategorizedChecklistGroup[];
    academicDocuments?: string[];
    personalDocuments?: string[];
  };
  published_at: string;
  updated_at?: string;
}

export interface PublicAd {
  id: number;
  advertiser_name: string;
  title: string;
  description: string;
  format: string;
  category: string;
  placement: string;
  destination_url: string;
  banner_url: string;
  school_id: number | null;
  school_name?: string | null;
}

export const COUNSELLING_CATEGORIES = [
  'SHS Selection Counselling',
  'Subject Selection Counselling',
  'Career Guidance',
  'University and Tertiary Education Guidance',
  'TVET Career Guidance',
  'Scholarship Guidance',
  'Parent Consultation',
  'Career Development Coaching',
] as const;

export const LEARNING_CATEGORIES = [
  'Study Notes',
  'Past Questions',
  'Educational Videos',
  'Online Learning Resources',
  'STEM Learning',
  'ICT & Digital Skills',
  'Mathematics',
  'Science',
  'English Language',
  'Study Techniques',
  'Examination Preparation',
] as const;

export const OPPORTUNITY_TYPES = [
  'Scholarship',
  'Bursary',
  'Grant',
  'Internship',
  'Apprenticeship',
  'Educational Competition',
  'Educational Programme',
  'Workshop',
  'Career Fair',
  'Educational Event',
  'Study Abroad',
  'Professional Training',
] as const;

export const SCHOLARSHIP_CATEGORIES = [
  'Ghanaian Government Scholarships',
  'International Scholarships',
  'University Scholarships',
  'Undergraduate Scholarships',
  'Postgraduate Scholarships',
  'TVET and Vocational Scholarships',
  'STEM Scholarships',
  'Educational Grants and Financial Aid',
  'Internships and Graduate Programmes',
  'Competitions and Educational Awards',
] as const;

export const OPPORTUNITY_FUNDING_TYPES = [
  'Full Scholarship',
  'Partial Scholarship',
  'Tuition & Stipend',
  'Grant / Financial Aid',
  'Paid Internship / Stipend',
  'Training Support / Materials',
  'Award / Prize',
] as const;

export const OPPORTUNITY_LEVELS = [
  'SHS / Pre-Tertiary',
  'Vocational / TVET',
  'Undergraduate',
  'Undergraduate & Vocational',
  'Undergraduate & Postgraduate',
  'Postgraduate',
  'SHS, TVET & Graduate',
  'Undergraduate & Youth (18–40)',
  'All Levels',
] as const;

export const OPPORTUNITY_LOCATIONS = [
  'Local (Ghana)',
  'International',
  'Local & International',
] as const;

export const OPPORTUNITY_SUBJECTS = [
  'All Subjects / Open',
  'STEM & Engineering',
  'STEM & Vocational Skills',
  'Vocational & Technical Skills',
  'Health & Sciences',
  'Business & Entrepreneurship',
  'Public Policy & Leadership',
  'Career Readiness & Trades',
] as const;

export interface CounsellorAvailability {
  id: number;
  counsellor_id: number;
  available_date: string;
  start_time: string;
  end_time: string;
  mode: 'Telephone' | 'Online' | 'Both';
  is_active: number;
}

export interface CounsellorPublic {
  id: number;
  display_name: string;
  title_credentials: string;
  specialties: string[];
  categories: string[];
  bio: string;
  modes: string[];
  status: 'Pending' | 'Approved' | 'Suspended';
  approved_at?: string;
  availability?: CounsellorAvailability[];
}

export interface CounsellingBookingHistoryEntry {
  id: number;
  action: string;
  previous_status: string;
  new_status: string;
  previous_date: string;
  previous_time: string;
  new_date: string;
  new_time: string;
  mode: string;
  reason: string;
  actor_type: string;
  created_at: string;
}

export interface CounsellingBooking {
  id: number;
  booking_ref: string;
  category: string;
  counsellor_id: number | null;
  counsellor_name?: string | null;
  availability_id: number | null;
  appointment_date: string;
  appointment_time: string;
  mode: 'Telephone' | 'Online';
  client_name: string;
  client_role: 'Student' | 'Parent/Guardian';
  is_minor: number;
  guardian_consent_given: number;
  guardian_verified?: number;
  guardian_verified_by?: number | null;
  guardian_verified_at?: string;
  guardian_verification_method?: string;
  guardian_verification_notes?: string;
  guardian_name: string;
  guardian_phone: string;
  contact_phone: string;
  contact_email: string;
  topic_summary: string;
  status: 'Pending' | 'Confirmed' | 'Rescheduled' | 'Completed' | 'Cancelled' | 'Declined';
  counsellor_response?: string;
  private_notes?: string;
  safeguarding_flag?: number;
  safeguarding_notes?: string;
  safeguarding_escalated_at?: string;
  reschedule_reason: string;
  created_at: string;
  updated_at: string;
  history?: CounsellingBookingHistoryEntry[];
}

export interface SavedCareerAssessment {
  id: number;
  education_level: string;
  answers: {
    favoriteSubjects: string[];
    interests: string[];
    strengthsAbilities: string[];
    talentsSkills: string[];
    workEnvironments: string[];
    careerAmbitions: string;
  };
  profile_summary: Record<string, unknown>;
  recommendations: Array<{
    slug: string;
    title: string;
    score: number;
    shs_programmes: string[];
    career_examples: string[];
  }>;
  created_at: string;
}

export interface StudentCounsellingNotification {
  key: string;
  booking_id: number;
  booking_ref: string;
  category: string;
  status: string;
  counsellor_name: string;
  appointment_date: string;
  appointment_time: string;
  mode: string;
  counsellor_response: string;
  updated_at: string;
  is_read: boolean;
}

export const LEARNING_LEVELS = [
  'JHS / BECE',
  'SHS / WASSCE',
  'JHS & SHS',
  'TVET & Tertiary',
  'All Students',
] as const;

export const LEARNING_SUBJECTS = [
  'Core Mathematics',
  'Elective Mathematics',
  'English Language',
  'Integrated Science',
  'Biology',
  'Chemistry',
  'Physics',
  'Computing / ICT',
  'Social Studies',
  'Applied STEM',
  'Study & Exam Skills',
] as const;

export interface LearningResource {
  id: number;
  slug: string;
  title: string;
  category: string;
  subject: string;
  level_tag: string;
  education_level?: string;
  exam_type?: string;
  resource_year?: string;
  summary: string;
  content_body: string;
  resource_type: 'Article' | 'PDF' | 'Video Link' | 'External Resource';
  file_url: string;
  answer_guide_url?: string;
  answer_guide_body?: string;
  external_url: string;
  copyright_owner: string;
  copyright_confirmed: number;
  source_attribution: string;
  license_type?: string;
  is_published: number;
  is_featured?: number;
  view_count?: number;
  download_count?: number;
  file_size_bytes?: number;
  answer_guide_size_bytes?: number;
  created_at: string;
  updated_at: string;
}

export interface OpportunityRecord {
  id: number;
  slug: string;
  title: string;
  opportunity_type: string;
  scholarship_category?: string;
  funding_type?: string;
  provider: string;
  education_level?: string;
  location_scope?: string;
  country_region?: string;
  subject_focus?: string;
  description: string;
  benefits?: string;
  eligibility: string;
  requirements: string;
  opening_date?: string;
  deadline: string;
  deadline_note?: string;
  deadline_status?: 'Open' | 'Closing Soon' | 'Opening Soon' | 'Closed';
  days_remaining?: number | null;
  days_until_open?: number | null;
  application_instructions: string;
  official_link: string;
  supporting_document_url?: string;
  supporting_document_name?: string;
  contact_info?: string;
  source_of_info: string;
  verification_status: 'Verified' | 'Provisional' | 'Unverified';
  is_published: number;
  is_featured?: number;
  is_archived?: number;
  view_count?: number;
  click_count?: number;
  is_expired?: boolean;
  created_at: string;
  updated_at: string;
}

export interface OpportunityDeadlineNotification {
  key: string;
  opportunity_id: number;
  title: string;
  provider: string;
  deadline: string;
  deadline_status: 'Open' | 'Closing Soon' | 'Opening Soon' | 'Closed';
  days_remaining: number | null;
  tracking_status: 'Saved' | 'Interested' | 'Applied';
  is_read: boolean;
}

export interface CareerAssessmentTrack {
  id: number;
  slug: string;
  title: string;
  interest_tags: string[];
  subject_triggers: string[];
  skill_triggers: string[];
  environment_tags: string[];
  why_suggested: string;
  career_examples: string[];
  shs_programmes: string[];
  subject_combinations: string[];
  tertiary_qualifications: string[];
  is_published: number;
}

export interface ExamSchedulePaper {
  date: string;
  time: string;
  paper_code: string;
  subject: string;
  duration: string;
}

export interface ExamScheduleRecord {
  id: number;
  exam_type: 'BECE' | 'WASSCE';
  candidate_category: 'School' | 'Private';
  sitting_label: string;
  academic_year: string;
  start_date: string;
  end_date: string;
  is_date_verified: number;
  timetable_status: string;
  timetable_pdf_url: string;
  official_source_url: string;
  registration_window: string;
  registration_guidance: string;
  papers: ExamSchedulePaper[];
  issuing_authority?: string;
  published_at?: string;
  source_attribution: string;
  is_published: number;
  updated_at: string;
}

export interface StudentExamNotification {
  key: string;
  kind: 'announcement' | 'schedule';
  title: string;
  message: string;
  issuing_authority: string;
  published_at: string;
  action_target: string;
  external_url: string;
  is_read: boolean;
}

export interface StudentExamSupportState {
  savedResourceIds: number[];
  recentResourceViews: Array<{
    item_id: number;
    title: string;
    subtitle: string;
    viewed_at: string;
  }>;
  completedTasks: string[];
  practiceResults: Record<string, {chosen: number; checked: boolean}>;
  readNotificationKeys: string[];
  examNotifications: StudentExamNotification[];
}

export interface ExamRegionalOffice {
  region: string;
  office_name: string;
  location: string;
  telephone: string;
  digital_address: string;
  postal_address?: string;
  email?: string;
}

export interface ExamPracticeQuestion {
  id: string;
  exam_type: 'BECE' | 'WASSCE';
  subject: string;
  topic: string;
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
}

export interface StudentProfile {
  user_id: number;
  email: string;
  full_name: string;
  role: UserRole;
  education_level: string;
  region: string;
  target_exam: string;
  current_school: string;
  phone: string;
  notify_admissions: boolean;
  notify_scholarships: boolean;
  notify_exams: boolean;
  notify_counselling: boolean;
  notify_learning: boolean;
}

export interface StudentSavedItemSummary {
  saved_type: 'school' | 'opportunity' | 'learning_resource';
  item_id: number;
  saved_at: string;
}

export interface StudentRecentView {
  id: number;
  item_type: 'school' | 'opportunity' | 'learning_resource' | 'prospectus' | 'section';
  item_id: number | null;
  item_key: string;
  title: string;
  subtitle: string;
  section_target: string;
  viewed_at: string;
}

export interface StudentAppointment {
  id: number;
  booking_ref: string;
  category: string;
  counsellor_id: number | null;
  counsellor_name: string | null;
  appointment_date: string;
  appointment_time: string;
  mode: 'Telephone' | 'Online';
  client_name: string;
  client_role: 'Student' | 'Parent/Guardian';
  is_minor?: number;
  guardian_consent_given?: number;
  guardian_verified?: number;
  status: 'Pending' | 'Confirmed' | 'Rescheduled' | 'Completed' | 'Cancelled' | 'Declined';
  reschedule_reason: string;
  created_at: string;
  updated_at: string;
}

export interface StudentNotification {
  notification_key: string;
  category: 'Admissions' | 'Scholarships' | 'Examinations' | 'Counselling' | 'Learning' | 'General';
  title: string;
  message: string;
  source_attribution: string;
  action_label: string;
  action_target: string;
  external_url: string;
  published_at: string;
  is_read: boolean;
}

export interface StudentDeadlineItem {
  key: string;
  kind: 'Scholarship / Opportunity' | 'Verified Examination' | 'Admission Guidance';
  title: string;
  deadline: string;
  deadline_status: 'Open' | 'Closing Soon' | 'Closed' | 'Upcoming';
  days_remaining: number | null;
  provider_or_source: string;
  action_target: string;
  external_url: string;
  is_saved?: boolean;
}

export interface PlatformAnnouncement {
  id: number;
  title: string;
  category: 'Admissions' | 'Scholarships' | 'Examinations' | 'Learning' | 'General';
  summary: string;
  action_label: string;
  action_target: string;
  external_url: string;
  source_attribution: string;
  is_published: number;
  published_at: string;
}

export interface PolicyItem {
  id: string;
  title: string;
  category?: string;
  updated: string;
  status?: 'Published' | 'Draft';
  requires_legal_review?: boolean;
  review_note?: string;
  body: string[];
}

export interface SupportInfo {
  support_phone: string;
  support_whatsapp: string;
  support_email: string;
  support_hours: string;
  independence_disclaimer: string;
  exam_guidance_notice: string;
  waec_direct_url?: string;
  waec_eresults_url?: string;
  waec_portal_url?: string;
  cssps_portal_url?: string;
  bece_guidance_note?: string;
  wassce_guidance_note?: string;
}

export const SUPPORT_FAQ_CATEGORIES = [
  'Student Support',
  'Parent & Guardian Support',
  'Teacher & Educator Support',
  'Account & Login Assistance',
  'Technical Support',
  'Educational Guidance',
  'General & Policies',
] as const;

export const SUPPORT_TICKET_CATEGORIES = [
  'General Support',
  'Student Support',
  'Parent & Guardian Support',
  'Teacher & Educator Support',
  'Account & Login Assistance',
  'Technical Problem',
  'Educational Guidance',
  'Incorrect Information',
  'School Update Request',
  'Report Suspicious Advertisement',
  'Complaint / Safeguarding',
  'Privacy & Data Request',
  'Suggestion',
] as const;

export interface SupportFaq {
  id: number;
  category: string;
  question: string;
  answer: string;
  sort_order: number;
  is_featured: number;
  is_published: number;
  updated_at: string;
}

export interface SupportTicketMessage {
  id: number;
  ticket_id: number;
  sender_role: 'user' | 'staff';
  sender_name: string;
  sender_user_id: number | null;
  body: string;
  created_at: string;
}

export interface SupportTicket {
  id: number;
  ticket_code: string;
  user_id?: number | null;
  category: string;
  sender_name: string;
  sender_email: string;
  sender_phone: string;
  subject: string;
  message: string;
  target_reference: string;
  attachment_name: string;
  attachment_mime?: string;
  attachment_size_bytes: number;
  status: 'Open' | 'In Review' | 'Awaiting User' | 'Resolved' | 'Closed';
  priority: 'Low' | 'Normal' | 'High' | 'Urgent';
  assigned_to?: number | null;
  assigned_to_name?: string;
  admin_response: string;
  resolved_at?: string;
  closed_at?: string;
  created_at: string;
  updated_at: string;
  messages?: SupportTicketMessage[];
}

export interface StudentProfile {
  education_level: string;
  region: string;
  target_exam: string;
  current_school: string;
  phone: string;
  notify_admissions: boolean;
  notify_scholarships: boolean;
  notify_exams: boolean;
  notify_counselling: boolean;
  notify_learning: boolean;
  age_bracket?: string;
  is_minor?: number;
  guardian_name?: string;
  guardian_contact?: string;
  guardian_relationship?: string;
  guardian_consent_at?: string;
  privacy_consent_version?: string;
  privacy_consented_at?: string;
  updated_at: string;
}

export interface PrivacyConsentRecord {
  id: number;
  user_id?: number | null;
  subject_email?: string;
  consent_type: string;
  policy_version: string;
  granted: number;
  is_minor: number;
  guardian_name: string;
  guardian_contact: string;
  context: string;
  created_at: string;
}

export interface PrivacyRequestRecord {
  id: number;
  request_code: string;
  user_id?: number | null;
  requester_name?: string;
  requester_email?: string;
  request_type:
    | 'Access / Export'
    | 'Rectification'
    | 'Erasure / Deletion'
    | 'Consent Withdrawal'
    | 'Objection / Restriction';
  details: string;
  is_minor_subject: number;
  guardian_name?: string;
  guardian_contact?: string;
  status: 'Received' | 'In Review' | 'Completed' | 'Declined';
  identity_verified?: number;
  verification_method?: string;
  due_date: string;
  resolution_notes: string;
  handled_by_name?: string | null;
  completed_at: string;
  created_at: string;
  updated_at: string;
}

export const GUARDIAN_VERIFICATION_METHODS = [
  'Guardian Telephone Callback',
  'Parent/Guardian Present on Call',
  'Signed Guardian Form Verified',
  'Guardian Email Confirmation',
] as const;

export interface RetentionCleanupReport {
  dryRun: boolean;
  ranAt: string;
  policy: {
    guestChecklistRetentionDays: number;
    adEventVisitorHashRetentionDays: number;
    closedSupportPiiRetentionDays: number;
    auditAndPaymentRetentionDays: number;
  };
  counts: {
    expiredSessionsPurged: number;
    expiredResetTokensCleared: number;
    guestChecklistsPurged: number;
    adEventVisitorHashesScrubbed: number;
    closedSupportPiiAnonymized: number;
  };
}

export interface StudentProgressSummary {
  viewedResourcesCount: number;
  totalPublishedResources: number;
  learningPercent: number;
  savedResourcesCount: number;
  savedOpportunitiesCount: number;
  savedSchoolsCount: number;
  savedCareersCount: number;
  examCompletedTasksCount: number;
  examPracticeAttemptedCount: number;
  examPracticeCheckedCount: number;
  examUpdatedAt: string;
  careerAssessmentsCount: number;
  counsellingBookingsCount: number;
  checklistSchoolsCount: number;
}

export interface StudentMySpaceData {
  account: {
    id: number;
    email: string;
    full_name: string;
    role: UserRole;
    mfa_enabled: boolean;
    created_at: string;
  };
  profile: StudentProfile;
  progress: StudentProgressSummary;
  savedSchools: Array<{
    id: number;
    name: string;
    region: string;
    district: string;
    category: string;
    directory_section: DirectorySection;
    boarding_status: string;
    saved_at: string;
  }>;
  savedLearningResources: Array<{
    id: number;
    title: string;
    subject: string;
    exam_type: string;
    resource_type: string;
    level_tag: string;
    saved_at: string;
  }>;
  savedOpportunities: Array<{
    id: number;
    title: string;
    provider: string;
    opportunity_type: string;
    deadline: string;
    tracking_status: string;
    saved_at: string;
  }>;
  savedCareers: Array<{
    id: number;
    title: string;
    career_category: string;
    saved_at: string;
  }>;
  recentLearningViews: Array<{
    item_id: number;
    title: string;
    subtitle: string;
    viewed_at: string;
  }>;
  recentBookings: Array<{
    id: number;
    booking_ref: string;
    category: string;
    counsellor_name: string;
    appointment_date: string;
    appointment_time: string;
    mode: string;
    status: string;
    updated_at: string;
  }>;
  recentAssessments: Array<{
    id: number;
    education_level: string;
    created_at: string;
    top_recommendation: string;
  }>;
}



