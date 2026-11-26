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

export interface CareerPathway {
  id: number;
  slug: string;
  title: string;
  description: string;
  programmes: string[];
  subjects: string[];
  skills: string[];
  tertiary_courses: string[];
  further_study: string[];
  industries: string[];
  employment_areas: string[];
  entrepreneurship: string[];
}

export interface ProspectusRecord {
  id: number;
  school_id: number | null;
  school_name: string | null;
  academic_year: string;
  title: string;
  version_label: string;
  status: 'Published' | 'Archived';
  reporting_date: string;
  orientation_info: string;
  uniform_notes: string;
  rules_notes: string;
  pdf_url?: string;
  fees_summary?: string;
  documents: string[];
  items: {
    boarding?: string[];
    day?: string[];
    schoolUseGroups?: Record<string, string[]>;
  };
  published_at: string;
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
  'Educational Competition',
  'Internship',
  'Apprenticeship',
  'Educational Event',
  'Workshop',
  'Career Fair',
  'Study Abroad',
  'Professional Training',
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
  guardian_name: string;
  guardian_phone: string;
  contact_phone: string;
  contact_email: string;
  topic_summary: string;
  status: 'Pending' | 'Confirmed' | 'Rescheduled' | 'Completed' | 'Cancelled' | 'Declined';
  private_notes?: string;
  reschedule_reason: string;
  created_at: string;
  updated_at: string;
  history?: CounsellingBookingHistoryEntry[];
}

export interface LearningResource {
  id: number;
  slug: string;
  title: string;
  category: string;
  subject: string;
  level_tag: string;
  summary: string;
  content_body: string;
  resource_type: 'Article' | 'PDF' | 'Video Link' | 'External Resource';
  file_url: string;
  external_url: string;
  copyright_owner: string;
  copyright_confirmed: number;
  source_attribution: string;
  is_published: number;
  created_at: string;
  updated_at: string;
}

export interface OpportunityRecord {
  id: number;
  slug: string;
  title: string;
  opportunity_type: string;
  provider: string;
  description: string;
  eligibility: string;
  requirements: string;
  deadline: string;
  application_instructions: string;
  official_link: string;
  source_of_info: string;
  verification_status: 'Verified' | 'Provisional' | 'Unverified';
  is_published: number;
  is_expired?: boolean;
  created_at: string;
  updated_at: string;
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
