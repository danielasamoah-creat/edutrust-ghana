import React, {Suspense, useCallback, useEffect, useMemo, useState} from 'react';
import {
  Archive,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Database,
  Download,
  Edit3,
  ExternalLink,
  FileDown,
  Globe,
  Headset,
  KeyRound,
  Layers,
  LayoutDashboard,
  Library,
  LogOut,
  Mail,
  Megaphone,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Shield,
  Star,
  Trash2,
  Upload,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  ADMISSION_EDUCATION_LEVELS,
  GUARDIAN_VERIFICATION_METHODS,
  INSTITUTION_CATEGORIES,
  LEARNING_CATEGORIES,
  LEARNING_LEVELS,
  LEARNING_SUBJECTS,
  OPPORTUNITY_FUNDING_TYPES,
  OPPORTUNITY_LEVELS,
  OPPORTUNITY_LOCATIONS,
  OPPORTUNITY_SUBJECTS,
  OPPORTUNITY_TYPES,
  SCHOLARSHIP_CATEGORIES,
  PROSPECTUS_DISTRIBUTION_PERMISSIONS,
  PROSPECTUS_REQUIREMENT_SCOPES,
  PROSPECTUS_TIERS,
  type AuthUser,
  type CareerAssessmentTrack,
  type CounsellingBooking,
  type CounsellorPublic,
  type DirectorySection,
  type ExamScheduleRecord,
  type InstitutionCategoryRecord,
  type LearningResource,
  type OpportunityRecord,
  type PlatformAnnouncement,
  type PolicyItem,
  type PrivacyConsentRecord,
  type PrivacyRequestRecord,
  type Programme,
  type ProspectusRecord,
  type RetentionCleanupReport,
  SUPPORT_FAQ_CATEGORIES,
  SUPPORT_TICKET_CATEGORIES,
  type School,
  type SchoolCategory,
  type StemClassification,
  type SupportFaq,
  type SupportInfo,
  type SupportTicket,
  type VerificationStatus,
} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {apiUrl} from '../utils/apiConfig';
import {authDownload, authFetch, setSessionToken} from '../utils/authSession';
import {saveJsPdfDocument, saveOrShareBlob} from '../utils/nativeBridge';

const CounsellorWorkspace = React.lazy(() =>
  import('./CounsellorWorkspace').then((m) => ({default: m.CounsellorWorkspace}))
);

const AD_PLACEMENT_OPTIONS: Array<{value: string; label: string; hint: string}> = [
  {value: 'Dashboard', label: 'Homepage', hint: 'Main EduTrust homepage overview'},
  {value: 'Learning Centre', label: 'Learning Centre', hint: 'Study notes, past questions & videos'},
  {value: 'Scholarships & Opportunities', label: 'Scholarships & Opportunities', hint: 'Scholarships, grants & bursaries'},
  {value: 'School Directory', label: 'Explore Institutions', hint: 'SHS, TVET, STEM & tertiary directory'},
  {value: 'Career Guidance', label: 'Career Guidance & Counselling', hint: 'Guidance, counselling & selection tools'},
  {value: 'Admission Prospectus', label: 'Admission & Prospectus Centre', hint: 'Admission checklists & prospectuses'},
  {value: 'BECE & WASSCE Support', label: 'BECE & WASSCE Support', hint: 'Results checker & exam support'},
  {value: 'Programme Guide', label: 'Programme Guide', hint: 'SHS academic programmes overview'},
  {value: 'STEM', label: 'STEM Learning Hub', hint: 'STEM education & robotics hub'},
  {value: 'TVET', label: 'TVET Learning Hub', hint: 'CTVET trades & technical pathways'},
  {value: 'Footer', label: 'Site Footer', hint: 'Sitewide footer banner'},
];

const AD_PLACEMENT_LABEL_MAP = new Map(AD_PLACEMENT_OPTIONS.map((o) => [o.value, o.label]));

function formatPlacementLabel(value: string): string {
  return AD_PLACEMENT_LABEL_MAP.get(value) || value;
}

function extractAdPlacements(record: Record<string, unknown>): string[] {
  const rawList: string[] = [];
  if (Array.isArray(record.placements)) {
    for (const item of record.placements) {
      const cleaned = String(item || '').trim();
      if (cleaned) rawList.push(cleaned);
    }
  }
  if (rawList.length === 0 && typeof record.placement === 'string' && record.placement.trim()) {
    rawList.push(record.placement.trim());
  }
  return Array.from(new Set(rawList));
}

interface PlacementMultiSelectProps {
  selected: string[];
  onChange: (next: string[]) => void;
  idPrefix: string;
}

const PlacementMultiSelect: React.FC<PlacementMultiSelectProps> = ({selected, onChange, idPrefix}) => {
  const uniqueSelected = Array.from(new Set(selected));
  const allValues = AD_PLACEMENT_OPTIONS.map((o) => o.value);
  const allSelected = allValues.every((v) => uniqueSelected.includes(v));

  const togglePlacement = (value: string) => {
    if (uniqueSelected.includes(value)) {
      onChange(uniqueSelected.filter((item) => item !== value));
    } else {
      onChange(Array.from(new Set([...uniqueSelected, value])));
    }
  };

  return (
    <div className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-[#F8F9FC] p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="block text-xs font-semibold text-[#151515]">
            Target Website Placements *
          </span>
          <span className="text-[11px] text-[#5A5A62]">
            Choose one or more EduTrust sections ({uniqueSelected.length} of {allValues.length} selected)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChange(allValues)}
            disabled={allSelected}
            className="min-h-[32px] rounded-md border border-[#2B40B6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            Select All
          </button>
          <button
            type="button"
            onClick={() => onChange([])}
            disabled={uniqueSelected.length === 0}
            className="min-h-[32px] rounded-md border border-[#E0E0E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#424248] hover:border-red-300 hover:text-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            Clear All
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {AD_PLACEMENT_OPTIONS.map((opt) => {
          const checked = uniqueSelected.includes(opt.value);
          const inputId = `${idPrefix}-${opt.value.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
          return (
            <label
              key={opt.value}
              htmlFor={inputId}
              className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                checked
                  ? 'border-[#2B40B6] bg-white text-[#0B0B60]'
                  : 'border-[#E0E0E1] bg-white/80 text-[#151515] hover:border-[#2B40B6]/50'
              }`}
            >
              <input
                id={inputId}
                type="checkbox"
                checked={checked}
                onChange={() => togglePlacement(opt.value)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#2B40B6] cursor-pointer"
              />
              <span className="min-w-0 leading-snug">
                <span className="block font-semibold">{opt.label}</span>
                <span className="block text-[10px] text-[#5A5A62]">{opt.hint}</span>
              </span>
            </label>
          );
        })}
      </div>

      <div className="rounded-md border border-[#E0E0E1] bg-white px-2.5 py-2 text-[11px]">
        {uniqueSelected.length === 0 ? (
          <span className="font-medium text-amber-700">
            No placements selected. Select at least one placement or click Select All before saving.
          </span>
        ) : (
          <span className="text-[#424248]">
            <strong className="text-[#0B0B60]">Selected Placements ({uniqueSelected.length}): </strong>
            {uniqueSelected.map((p) => formatPlacementLabel(p)).join(' · ')}
          </span>
        )}
      </div>
    </div>
  );
};

const GHANA_16_REGIONS = [
  'Greater Accra',
  'Ashanti',
  'Central',
  'Eastern',
  'Western',
  'Western North',
  'Volta',
  'Oti',
  'Northern',
  'Savannah',
  'North East',
  'Upper East',
  'Upper West',
  'Bono',
  'Bono East',
  'Ahafo',
];

interface AdminWorkspaceProps {
  user: AuthUser;
  programmes?: Programme[];
  onLogout: () => void;
  onRefreshPublicData: () => void;
  onRefreshUser?: () => void;
}

type AdminTab =
  | 'dashboard'
  | 'schools'
  | 'curriculum'
  | 'learning'
  | 'announcements'
  | 'counselling'
  | 'candidates'
  | 'ads'
  | 'support'
  | 'reports'
  | 'settings';

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = (props) => {
  if (props.user.role === 'public_user') {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900 space-y-3">
        <div className="font-display text-base font-bold">Staff &amp; Administrator Access Restricted</div>
        <p>
          Student accounts cannot access the EduTrust Ghana Administration Workspace. Please sign out and use public learning, comparison, and scholarship tools.
        </p>
        <button
          type="button"
          onClick={props.onLogout}
          className="rounded-lg bg-[#0B0B60] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6] cursor-pointer"
        >
          Sign Out
        </button>
      </div>
    );
  }
  if (props.user.role === 'counsellor') {
    return (
      <Suspense
        fallback={
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-8 text-center text-sm text-[#424248]">
            Loading Counsellor Workspace...
          </div>
        }
      >
        <CounsellorWorkspace
          user={props.user}
          onLogout={props.onLogout}
          onRefreshUser={props.onRefreshUser}
        />
      </Suspense>
    );
  }
  return <AdminStaffConsole {...props} />;
};

const AdminStaffConsole: React.FC<AdminWorkspaceProps> = ({
  user,
  programmes = [],
  onLogout,
  onRefreshPublicData,
  onRefreshUser,
}) => {
  const isAdmin = user.role === 'super_admin' || user.role === 'admin';
  const isContentManager = user.role === 'content_manager';
  const isTeacher = user.role === 'teacher';
  const teacherAssignedSchoolId = isTeacher && user.assigned_school_id ? Number(user.assigned_school_id) : null;
  const teacherUnassigned = isTeacher && !teacherAssignedSchoolId;
  const canManageCatalog = isAdmin || isContentManager;
  const canAccessCandidates = isAdmin || isTeacher;

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [notice, setNotice] = useState<{ok: boolean; msg: string} | null>(null);

  // Dashboard state
  const [dash, setDash] = useState<{
    stats: Record<string, number>;
    teacherScope?: {assignedSchoolId: number | null; unassignedBlocked: boolean; schoolName?: string | null};
    topAds?: Array<Record<string, unknown>>;
    charts: {
      schoolsByRegion: Array<{region: string; count: number}>;
      schoolsByCategory: Array<{category: string; count: number}>;
    };
    recentActivities: Array<Record<string, unknown>>;
  } | null>(null);

  // Schools & Verification Queue admin state
  const [schools, setSchools] = useState<School[]>([]);
  const [adminSchoolSearch, setAdminSchoolSearch] = useState('');
  const [adminSectionFilter, setAdminSectionFilter] = useState<'All' | DirectorySection>('All');
  const [adminRegionFilter, setAdminRegionFilter] = useState('All');
  const [adminVerificationFilter, setAdminVerificationFilter] = useState<'All' | VerificationStatus>('All');
  const [adminFeaturedOnly, setAdminFeaturedOnly] = useState(false);
  const [showRegionsOverview, setShowRegionsOverview] = useState(false);
  const [newSchool, setNewSchool] = useState({
    code: '',
    name: '',
    region: 'Greater Accra',
    district: '',
    town: '',
    directory_section: 'SHS' as DirectorySection,
    institution_category: 'Senior High Schools (SHS)' as string,
    institution_type: 'Senior High School',
    category: 'Unclassified' as SchoolCategory,
    school_type: 'Public',
    boarding_status: 'Boarding & Day' as School['boarding_status'],
    gender_policy: 'Mixed',
    stem_classification: '' as StemClassification,
    stem_focus: '',
    qualification_offered: '',
    accreditation_status: '',
    source_of_info: '',
    verification_status: 'Verified' as VerificationStatus,
    is_featured: false,
    phone: '',
    email: '',
    website: '',
    physical_address: '',
    logo_url: '',
    description: '',
    facilities: '',
    admission_requirements: '',
    published_fees: '',
    application_info: '',
    gallery_images: [] as string[],
    programme_ids: [] as number[],
  });
  const [editingSchool, setEditingSchool] = useState<(School & {training_programmes_text?: string}) | null>(null);
  const [csvImportText, setCsvImportText] = useState('');
  const [csvReport, setCsvReport] = useState<string>('');
  const [csvSkippedList, setCsvSkippedList] = useState<string[]>([]);
  const [institutionCategories, setInstitutionCategories] = useState<InstitutionCategoryRecord[]>([]);
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [editingCategory, setEditingCategory] = useState<InstitutionCategoryRecord | null>(null);
  const [newCategoryForm, setNewCategoryForm] = useState({
    name: '',
    regulator: '',
    default_section: 'Other Institutions' as DirectorySection,
    description: '',
  });
  const [duplicateClusters, setDuplicateClusters] = useState<
    Array<{
      key: string;
      items: Array<{
        id: number;
        code: string;
        name: string;
        region: string;
        district: string;
        town: string;
        directory_section: string;
        institution_category: string;
        verification_status: string;
        source_of_info: string;
      }>;
    }>
  >([]);
  const [primaryDupSelection, setPrimaryDupSelection] = useState<Record<string, number>>({});
  const [showDuplicateScanner, setShowDuplicateScanner] = useState(false);
  const [scanningDuplicates, setScanningDuplicates] = useState(false);
  const [verifySourceModal, setVerifySourceModal] = useState<{
    id: number;
    name: string;
    source_of_info: string;
    verified_at: string;
  } | null>(null);
  const [confirmPermDeleteSchoolId, setConfirmPermDeleteSchoolId] = useState<number | null>(null);

  // Curriculum & Prospectus state
  const [currData, setCurrData] = useState<{
    programmes: Array<Record<string, unknown>>;
    subjects: Array<Record<string, unknown>>;
    combinations: Array<Record<string, unknown>>;
    rules: Array<Record<string, unknown>>;
    prospectuses?: Array<Record<string, unknown>>;
  } | null>(null);
  const [newProg, setNewProg] = useState({
    name: '',
    classification: 'Official SHS Programme',
    description: '',
    objectives: '',
  });
  const [newSubj, setNewSubj] = useState({
    code: '',
    name: '',
    subject_type: 'Elective',
    category: 'General',
  });
  const [examSchedules, setExamSchedules] = useState<ExamScheduleRecord[]>([]);
  const [editingExamSched, setEditingExamSched] = useState<{
    id: number;
    exam_type: 'BECE' | 'WASSCE';
    candidate_category: 'School' | 'Private';
    sitting_label: string;
    academic_year: string;
    start_date: string;
    end_date: string;
    is_date_verified: boolean;
    timetable_status: string;
    timetable_pdf_url: string;
    official_source_url: string;
    registration_window: string;
    registration_guidance: string;
    issuing_authority: string;
    published_at: string;
    source_attribution: string;
    papers_text: string;
  } | null>(null);
  const [prospAdminSearch, setProspAdminSearch] = useState('');
  const [prospAdminLevelFilter, setProspAdminLevelFilter] = useState('All');
  const [editingProsp, setEditingProsp] = useState<{
    id: number;
    school_id: string;
    institution_tier: string;
    education_level: string;
    requirement_scope: string;
    region: string;
    academic_year: string;
    title: string;
    version_label: string;
    status: 'Published' | 'Archived';
    reporting_date: string;
    orientation_info: string;
    uniform_notes: string;
    rules_notes: string;
    admission_requirements: string;
    minimum_qualifications: string;
    required_subjects: string;
    application_procedure: string;
    application_deadline: string;
    official_portal_url: string;
    contact_info: string;
    source_attribution: string;
    pdf_url: string;
    distribution_permission: 'Authorised Download' | 'Admin Verified Upload' | 'Official Link Only';
    copyright_confirmed: boolean;
    is_featured: boolean;
    fees_summary: string;
    documents_text: string;
    boarding_items_text: string;
    day_items_text: string;
    items: Record<string, unknown>;
  } | null>(null);
  const [newProsp, setNewProsp] = useState({
    academic_year: '2026/2027',
    title: '',
    version_label: 'v1.0',
    school_id: '',
    institution_tier: PROSPECTUS_TIERS[0] as string,
    education_level: ADMISSION_EDUCATION_LEVELS[0] as string,
    requirement_scope: PROSPECTUS_REQUIREMENT_SCOPES[0] as string,
    region: 'National (All Regions)',
    reporting_date: '',
    orientation_info: '',
    uniform_notes: '',
    rules_notes: '',
    admission_requirements: '',
    minimum_qualifications: '',
    required_subjects: '',
    application_procedure: '',
    application_deadline: '',
    official_portal_url: '',
    contact_info: '',
    source_attribution: '',
    pdf_url: '',
    distribution_permission: PROSPECTUS_DISTRIBUTION_PERMISSIONS[0] as
      | 'Authorised Download'
      | 'Admin Verified Upload'
      | 'Official Link Only',
    copyright_confirmed: true,
    is_featured: false,
    fees_summary: '',
    documents_text: '',
    boarding_items_text: '',
    day_items_text: '',
  });
  const [contentData, setContentData] = useState<{
    stemTopics: Array<Record<string, unknown>>;
    tvetFields: Array<Record<string, unknown>>;
    careerPathways: Array<Record<string, unknown>>;
  } | null>(null);
  const [newContent, setNewContent] = useState({
    kind: 'stem' as 'stem' | 'tvet' | 'career',
    title: '',
    subtitle: '',
    body: '',
  });
  const [editingContent, setEditingContent] = useState<{
    kind: 'stem' | 'tvet' | 'career';
    id: number;
    title: string;
    subtitle: string;
    body: string;
    certification_info: string;
    is_published: number;
  } | null>(null);
  const [ruleDrafts, setRuleDrafts] = useState<Record<number, string>>({});

  // Career Assessment Tracks state
  const [assessmentTracks, setAssessmentTracks] = useState<CareerAssessmentTrack[]>([]);
  const [newTrack, setNewTrack] = useState({
    title: '',
    why_suggested: '',
    interest_tags: '',
    subject_triggers: '',
    skill_triggers: '',
    environment_tags: '',
    career_examples: '',
    shs_programmes: '',
    subject_combinations: '',
    tertiary_qualifications: '',
  });

  // Learning Resources & Opportunities state
  const [learningList, setLearningList] = useState<LearningResource[]>([]);
  const [learningSearch, setLearningSearch] = useState('');
  const [learningCategoryFilter, setLearningCategoryFilter] = useState('All');
  const [confirmDeleteLearningId, setConfirmDeleteLearningId] = useState<number | null>(null);
  const [editingResource, setEditingResource] = useState<{
    id: number;
    title: string;
    category: string;
    subject: string;
    level_tag: string;
    education_level: string;
    exam_type: string;
    resource_year: string;
    summary: string;
    content_body: string;
    resource_type: LearningResource['resource_type'];
    file_url: string;
    answer_guide_url: string;
    answer_guide_body: string;
    external_url: string;
    copyright_owner: string;
    source_attribution: string;
    license_type: string;
    is_published: number;
    is_featured: number;
  } | null>(null);
  const [newResource, setNewResource] = useState({
    title: '',
    category: LEARNING_CATEGORIES[0] as string,
    subject: '',
    level_tag: 'JHS & SHS',
    education_level: 'JHS & SHS',
    exam_type: 'General',
    resource_year: '',
    summary: '',
    content_body: '',
    resource_type: 'Article' as LearningResource['resource_type'],
    file_url: '',
    answer_guide_url: '',
    answer_guide_body: '',
    external_url: '',
    copyright_owner: '',
    copyright_confirmed: false,
    source_attribution: '',
    license_type: 'EduTrust Original Open Resource',
    is_featured: false,
  });
  const [oppsList, setOppsList] = useState<OpportunityRecord[]>([]);
  const [editingOpp, setEditingOpp] = useState<OpportunityRecord | null>(null);
  const [newOpp, setNewOpp] = useState({
    title: '',
    opportunity_type: OPPORTUNITY_TYPES[0] as string,
    scholarship_category: SCHOLARSHIP_CATEGORIES[0] as string,
    funding_type: OPPORTUNITY_FUNDING_TYPES[0] as string,
    provider: '',
    education_level: OPPORTUNITY_LEVELS[2] as string,
    location_scope: OPPORTUNITY_LOCATIONS[0] as string,
    country_region: 'Ghana',
    subject_focus: OPPORTUNITY_SUBJECTS[0] as string,
    description: '',
    benefits: '',
    eligibility: '',
    requirements: '',
    opening_date: '',
    deadline: '',
    deadline_note: '',
    application_instructions: '',
    official_link: '',
    supporting_document_url: '',
    supporting_document_name: '',
    contact_info: '',
    source_of_info: '',
    verification_status: 'Verified' as 'Verified' | 'Provisional' | 'Unverified',
    is_published: true,
    is_featured: false,
  });

  // Counselling & Bookings oversight state
  const [counsellorsAdmin, setCounsellorsAdmin] = useState<Array<CounsellorPublic & {email?: string; active_slots?: number; total_bookings?: number}>>([]);
  const [bookingsAdmin, setBookingsAdmin] = useState<CounsellingBooking[]>([]);
  const [bookingDrafts, setBookingDrafts] = useState<Record<number, {counsellor_id: string; availability_id: string; appointment_date: string; appointment_time: string; mode: 'Telephone' | 'Online'; status: string; reschedule_reason: string; counsellor_response: string; guardian_verified: boolean; guardian_verification_method: string; guardian_verification_notes: string}>>({});

  // Reports state
  const [reportsData, setReportsData] = useState<{
    generatedAt: string;
    institutionsBySection: Array<{directory_section: string; count: number}>;
    institutionsByInstitutionCategory: Array<{institution_category: string; count: number}>;
    institutionsByVerification: Array<{verification_status: string; count: number}>;
    institutionsByRegion: Array<{region: string; count: number}>;
    learningByCategory: Array<{category: string; total: number; published: number}>;
    opportunitiesByType: Array<{opportunity_type: string; total: number; active: number; expired: number}>;
    bookingsByStatus: Array<{status: string; count: number}>;
    bookingsByCategory: Array<{category: string; count: number}>;
    counsellorsByStatus: Array<{status: string; count: number}>;
  } | null>(null);

  // Candidates state
  const [candidates, setCandidates] = useState<Array<Record<string, unknown>>>([]);
  const [candRestrictionError, setCandRestrictionError] = useState('');
  const [candSearch, setCandSearch] = useState('');
  const [candRegion, setCandRegion] = useState('All');
  const [candExamYear, setCandExamYear] = useState('All');
  const [newCand, setNewCand] = useState({
    candidate_code: '',
    full_name: '',
    gender: 'Female',
    current_school: '',
    region: 'Greater Accra',
    district: '',
    exam_year: '2026',
    aggregate_score: '',
    preferred_programme: 'General Science',
    preferred_school_id: user.role === 'teacher' && user.assigned_school_id ? String(user.assigned_school_id) : '',
  });
  const [editingCandidate, setEditingCandidate] = useState<{
    id: number;
    candidate_code: string;
    full_name: string;
    gender: string;
    dob: string;
    current_school: string;
    region: string;
    district: string;
    exam_year: string;
    aggregate_score: string;
    preferred_programme: string;
    preferred_school_id: string;
    eligibility_status: string;
    admin_notes: string;
    english: string;
    maths: string;
    science: string;
    social: string;
    elective1: string;
    elective2: string;
    elective3: string;
    elective4: string;
  } | null>(null);
  const [confirmArchiveCandId, setConfirmArchiveCandId] = useState<number | null>(null);

  // Ads state
  const [adData, setAdData] = useState<{
    today?: string;
    ads: Array<Record<string, unknown>>;
    advertisers?: Array<Record<string, unknown>>;
    enquiries: Array<Record<string, unknown>>;
    payments: Array<Record<string, unknown>>;
    summary?: {
      totalAds: number;
      archivedCount?: number;
      activeCount: number;
      scheduledCount: number;
      pendingCount: number;
      pausedCount: number;
      expiredCount: number;
      rejectedCount: number;
      sponsoredSchoolsCount: number;
      totalImpressions: number;
      totalClicks: number;
      ctrPercent: number;
      recordedRevenueGhs: number;
      recordedPaymentsCount: number;
      pendingPaymentsGhs: number;
    };
    testSummary?: {
      testAdsCount: number;
      testArchivedCount: number;
      testTrackedImpressions: number;
      testTrackedClicks: number;
      testSeededImpressions: number;
      testSeededClicks: number;
      testPaymentsCount: number;
      testPaymentsGhs: number;
    };
    placementBreakdown?: Array<{
      placement: string;
      campaigns: number;
      active: number;
      impressions: number;
      clicks: number;
      ctrPercent: number;
    }>;
    gatewayConfig?: {
      paystackConfigured: boolean;
      flutterwaveConfigured: boolean;
      hubtelConfigured: boolean;
    };
  } | null>(null);
  const [adsLoading, setAdsLoading] = useState(false);
  const [adsError, setAdsError] = useState<string | null>(null);
  const [adStatusFilter, setAdStatusFilter] = useState<
    'All' | 'Active' | 'Pending' | 'Paused' | 'Expired' | 'Rejected' | 'Sponsored' | 'Archived'
  >('All');
  const [adPlacementFilter, setAdPlacementFilter] = useState('All');
  const [adSearch, setAdSearch] = useState('');
  const [newAdvertiser, setNewAdvertiser] = useState({
    organization_name: '',
    category: 'SHS / School',
    contact_name: '',
    contact_email: '',
    contact_phone: '',
    website: '',
    is_verified: true,
  });
  const [editingAdvertiser, setEditingAdvertiser] = useState<{
    id: number;
    organization_name: string;
    category: string;
    contact_name: string;
    contact_email: string;
    contact_phone: string;
    website: string;
    is_verified: boolean;
  } | null>(null);
  const [newAd, setNewAd] = useState({
    advertiser_id: '',
    advertiser_name: '',
    title: '',
    description: '',
    format: 'Educational Banner',
    category: 'Bookshops',
    placements: ['School Directory'] as string[],
    destination_url: 'https://',
    banner_url: '',
    school_id: '',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: `${new Date().getFullYear() + 1}-12-31`,
    fee_ghs: '500',
    approval_status: 'Approved',
    is_test_data: false,
  });
  const [newPay, setNewPay] = useState({
    advertisement_id: '',
    provider: 'Manual',
    reference: '',
    amount_ghs: '',
    notes: '',
  });
  const [confirmArchiveAdId, setConfirmArchiveAdId] = useState<number | null>(null);
  const [editingAd, setEditingAd] = useState<{
    id: number;
    advertiser_id: string;
    advertiser_name: string;
    title: string;
    description: string;
    format: string;
    category: string;
    placements: string[];
    destination_url: string;
    banner_url: string;
    school_id: string;
    start_date: string;
    end_date: string;
    fee_ghs: string;
    approval_status: string;
    is_test_data: boolean;
  } | null>(null);
  const [verifyingOppId, setVerifyingOppId] = useState<number | null>(null);
  const [verifyOppResult, setVerifyOppResult] = useState<{
    id: number;
    reachable: boolean;
    message: string;
  } | null>(null);

  // Educational Announcements & Policies Management state
  const [announcements, setAnnouncements] = useState<PlatformAnnouncement[]>([]);
  const [newAnnouncement, setNewAnnouncement] = useState({
    title: '',
    category: 'Admissions' as PlatformAnnouncement['category'],
    summary: '',
    action_label: '',
    action_target: '',
    external_url: '',
    source_attribution: 'EduTrust Ghana Editorial Notice',
    published_at: new Date().toISOString().slice(0, 10),
    is_published: 1,
  });
  const [editingAnnouncement, setEditingAnnouncement] = useState<PlatformAnnouncement | null>(null);
  const [policies, setPolicies] = useState<PolicyItem[]>([]);
  const [selectedPolicyId, setSelectedPolicyId] = useState('privacy');
  const [policyBodyDraft, setPolicyBodyDraft] = useState('');
  const [supportInfoDraft, setSupportInfoDraft] = useState<SupportInfo>({
    support_phone: '+233544660316',
    support_whatsapp: '+233544660316',
    support_email: 'megaprophetgyan@gmail.com',
    support_hours: 'Monday – Friday, 8:00 AM – 5:00 PM GMT (Africa/Accra)',
    independence_disclaimer: '',
    exam_guidance_notice: '',
    waec_direct_url: 'https://ghana.waecdirect.org',
    waec_eresults_url: 'https://eresults.waecgh.org',
    waec_portal_url: 'https://www.waecgh.org',
    cssps_portal_url: 'https://www.cssps.gov.gh',
    bece_guidance_note: '',
    wassce_guidance_note: '',
  });
  const [savingExamSettings, setSavingExamSettings] = useState(false);
  const [savingPolicies, setSavingPolicies] = useState(false);

  // Support, Complaints, Privacy Governance & FAQs state
  const [supportSubTab, setSupportSubTab] = useState<'tickets' | 'faqs' | 'privacy'>('tickets');
  const [privacyRequestsAdmin, setPrivacyRequestsAdmin] = useState<PrivacyRequestRecord[]>([]);
  const [privacyConsentsAdmin, setPrivacyConsentsAdmin] = useState<PrivacyConsentRecord[]>([]);
  const [privacySummary, setPrivacySummary] = useState<{
    openRequestsCount: number;
    totalRequestsCount: number;
    grantedConsentsCount: number;
    withdrawnConsentsCount: number;
    registeredMinorsCount: number;
    safeguardingFlaggedCount: number;
  } | null>(null);
  const [retentionReport, setRetentionReport] = useState<RetentionCleanupReport | null>(null);
  const [prStatusDrafts, setPrStatusDrafts] = useState<Record<number, string>>({});
  const [prNotesDrafts, setPrNotesDrafts] = useState<Record<number, string>>({});
  const [prVerifiedDrafts, setPrVerifiedDrafts] = useState<Record<number, boolean>>({});
  const [runningRetention, setRunningRetention] = useState(false);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [staffAssignees, setStaffAssignees] = useState<Array<{id: number; full_name: string; email: string; role: string}>>([]);
  const [ticketFilterView, setTicketFilterView] = useState<'all' | 'complaints'>('all');
  const [ticketFilterStatus, setTicketFilterStatus] = useState('All');
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketReplies, setTicketReplies] = useState<Record<number, string>>({});
  const [ticketStatuses, setTicketStatuses] = useState<Record<number, string>>({});
  const [ticketAssignees, setTicketAssignees] = useState<Record<number, string>>({});
  const [ticketPriorities, setTicketPriorities] = useState<Record<number, string>>({});
  const [faqsList, setFaqsList] = useState<SupportFaq[]>([]);
  const [newFaq, setNewFaq] = useState({
    category: 'Student Support',
    question: '',
    answer: '',
    sort_order: 15,
    is_featured: false,
    is_published: true,
  });
  const [editingFaq, setEditingFaq] = useState<SupportFaq | null>(null);

  // Users & Settings state
  const [usersList, setUsersList] = useState<Array<Record<string, unknown>>>([]);
  const [userFilterRole, setUserFilterRole] = useState<'All' | 'Staff' | 'Students'>('All');
  const [userSearch, setUserSearch] = useState('');
  const [newUser, setNewUser] = useState({
    email: '',
    full_name: '',
    password: '',
    role: 'teacher',
    assigned_school_id: '',
  });
  const [resetIssuedBanner, setResetIssuedBanner] = useState<{
    email: string;
    resetCode: string;
    expiresAt: string;
  } | null>(null);
  const [settingsList, setSettingsList] = useState<Array<{key: string; value: string}>>([]);
  const [settingsMap, setSettingsMap] = useState<Record<string, string>>({});
  const [activityLogs, setActivityLogs] = useState<Array<Record<string, unknown>>>([]);
  const [emailStatus, setEmailStatus] = useState<{configured: boolean; host: string | null; port: number} | null>(null);
  const [smtpVerifyResult, setSmtpVerifyResult] = useState<{ok: boolean; message: string} | null>(null);
  const [smtpVerifying, setSmtpVerifying] = useState(false);
  const [migrations, setMigrations] = useState<Array<{version: number; name: string; applied_at: string}>>([]);
  const [mfaSetup, setMfaSetup] = useState<{secret: string; otpauthUrl: string} | null>(null);
  const [mfaConfirmCode, setMfaConfirmCode] = useState('');
  const [mfaCurrentPassword, setMfaCurrentPassword] = useState('');
  const [mfaDisablePassword, setMfaDisablePassword] = useState('');
  const [mfaDisableCode, setMfaDisableCode] = useState('');
  const [uploadStatus, setUploadStatus] = useState('');
  const [restoreStatus, setRestoreStatus] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteMfaCode, setDeleteMfaCode] = useState('');

  const flash = useCallback((ok: boolean, msg: string) => {
    setNotice({ok, msg});
    setTimeout(() => setNotice(null), 5000);
  }, []);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await authFetch('/api/admin/dashboard');
      if (res.ok) setDash(await res.json());
    } catch {
      // silent refresh failure
    }
  }, []);

  const loadSchools = useCallback(async () => {
    try {
      const [sRes, cRes] = await Promise.all([
        authFetch('/api/admin/schools'),
        authFetch('/api/admin/institution-categories'),
      ]);
      if (sRes.ok) {
        const d = await sRes.json();
        setSchools(d.schools || []);
      }
      if (cRes.ok) {
        const cd = await cRes.json();
        setInstitutionCategories(cd.categories || []);
      }
    } catch {
      // ignore
    }
  }, []);

  const loadCurriculum = useCallback(async () => {
    try {
      const [res, cRes, exRes, exSetRes] = await Promise.all([
        authFetch('/api/admin/programmes'),
        authFetch('/api/admin/content'),
        authFetch('/api/admin/exam-schedules'),
        authFetch('/api/admin/exam-settings'),
      ]);
      if (res.ok) {
        const d = await res.json();
        setCurrData(d);
        if (Array.isArray(d.rules)) {
          setRuleDrafts(
            Object.fromEntries(d.rules.map((r: Record<string, unknown>) => [Number(r.id), String(r.max_aggregate_guidance ?? '')]))
          );
        }
      }
      if (cRes.ok) {
        setContentData(await cRes.json());
      }
      if (exRes.ok) {
        const exd = await exRes.json();
        setExamSchedules(exd.schedules || []);
      }
      if (exSetRes.ok) {
        const sd = await exSetRes.json();
        if (sd.examSettings) {
          setSupportInfoDraft((prev) => ({...prev, ...sd.examSettings}));
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const loadCandidates = useCallback(async () => {
    if (!canAccessCandidates) return;
    try {
      const params = new URLSearchParams();
      if (candSearch.trim()) params.set('q', candSearch.trim());
      if (candRegion !== 'All') params.set('region', candRegion);
      if (candExamYear !== 'All') params.set('exam_year', candExamYear);
      const res = await authFetch(`/api/admin/candidates?${params.toString()}`);
      const d = await res.json();
      if (res.ok) {
        setCandRestrictionError('');
        setCandidates(d.candidates || []);
      } else {
        setCandidates([]);
        setCandRestrictionError(d.error || 'Access to candidate records is restricted.');
      }
    } catch {
      // ignore
    }
  }, [canAccessCandidates, candSearch, candRegion, candExamYear]);

  const loadAds = useCallback(async () => {
    if (!isAdmin) return;
    setAdsLoading(true);
    setAdsError(null);
    try {
      const res = await authFetch('/api/admin/ads');
      const rawText = await res.text();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        parsed = {};
      }
      if (!res.ok) {
        setAdsError(
          res.status === 401
            ? 'Your administrator session was not recognized by the server (HTTP 401). Click "Sign In Again" to refresh your session.'
            : typeof parsed.error === 'string' && parsed.error
              ? parsed.error
              : `Unable to load Ads & Revenue (HTTP ${res.status}).`
        );
        return;
      }
      setAdData({
        today: typeof parsed.today === 'string' ? parsed.today : undefined,
        ads: Array.isArray(parsed.ads) ? (parsed.ads as Array<Record<string, unknown>>) : [],
        advertisers: Array.isArray(parsed.advertisers) ? (parsed.advertisers as Array<Record<string, unknown>>) : [],
        enquiries: Array.isArray(parsed.enquiries) ? (parsed.enquiries as Array<Record<string, unknown>>) : [],
        payments: Array.isArray(parsed.payments) ? (parsed.payments as Array<Record<string, unknown>>) : [],
        summary: parsed.summary as NonNullable<typeof adData>['summary'],
        testSummary: parsed.testSummary as NonNullable<typeof adData>['testSummary'],
        placementBreakdown: Array.isArray(parsed.placementBreakdown)
          ? (parsed.placementBreakdown as NonNullable<typeof adData>['placementBreakdown'])
          : [],
        gatewayConfig: parsed.gatewayConfig as NonNullable<typeof adData>['gatewayConfig'],
      });
    } catch {
      setAdsError('Network error while loading Ads & Revenue data. Please check your connection and retry.');
    } finally {
      setAdsLoading(false);
    }
  }, [isAdmin]);

  const loadSupport = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [supRes, faqRes, privRes] = await Promise.all([
        authFetch('/api/admin/support'),
        authFetch('/api/admin/faqs'),
        authFetch('/api/admin/privacy'),
      ]);
      if (supRes.ok) {
        const d = await supRes.json();
        setTickets(d.tickets || []);
        setStaffAssignees(d.staffAssignees || []);
      }
      if (faqRes.ok) {
        const fd = await faqRes.json();
        setFaqsList(fd.faqs || []);
      }
      if (privRes.ok) {
        const pd = (await privRes.json()) as {
          privacyRequests?: PrivacyRequestRecord[];
          privacyConsents?: PrivacyConsentRecord[];
          summary?: typeof privacySummary;
          retentionPreview?: RetentionCleanupReport;
        };
        const reqs = pd.privacyRequests || [];
        setPrivacyRequestsAdmin(reqs);
        setPrivacyConsentsAdmin(pd.privacyConsents || []);
        setPrivacySummary(pd.summary || null);
        if (pd.retentionPreview) setRetentionReport(pd.retentionPreview);
        setPrStatusDrafts(Object.fromEntries(reqs.map((r) => [r.id, r.status])));
        setPrNotesDrafts(Object.fromEntries(reqs.map((r) => [r.id, r.resolution_notes || ''])));
        setPrVerifiedDrafts(Object.fromEntries(reqs.map((r) => [r.id, Number(r.identity_verified) === 1])));
      }
    } catch {
      // ignore
    }
  }, [isAdmin]);

  const loadLearningAndOpps = useCallback(async () => {
    if (!canManageCatalog) return;
    try {
      const [lrRes, opRes] = await Promise.all([
        authFetch('/api/admin/learning-resources'),
        authFetch('/api/admin/opportunities'),
      ]);
      if (lrRes.ok) {
        const d = await lrRes.json();
        setLearningList(d.resources || []);
      }
      if (opRes.ok) {
        const d = await opRes.json();
        setOppsList(d.opportunities || []);
      }
    } catch {
      // ignore
    }
  }, [canManageCatalog]);

  const loadAssessmentTracks = useCallback(async () => {
    if (!canManageCatalog) return;
    try {
      const res = await authFetch('/api/admin/career-assessment');
      if (res.ok) {
        const d = await res.json();
        setAssessmentTracks(d.tracks || []);
      }
    } catch {
      // ignore
    }
  }, [canManageCatalog]);

  const loadCounsellingAdmin = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [cRes, bRes] = await Promise.all([authFetch('/api/admin/counsellors'), authFetch('/api/admin/bookings')]);
      if (cRes.ok) {
        const d = await cRes.json();
        setCounsellorsAdmin(d.counsellors || []);
      }
      if (bRes.ok) {
        const d = await bRes.json();
        const list = (d.bookings || []) as CounsellingBooking[];
        setBookingsAdmin(list);
        setBookingDrafts(
          Object.fromEntries(
            list.map((b) => [
              b.id,
              {
                counsellor_id: b.counsellor_id ? String(b.counsellor_id) : '',
                availability_id: b.availability_id ? String(b.availability_id) : '',
                appointment_date: b.appointment_date || '',
                appointment_time: b.appointment_time || '',
                mode: b.mode === 'Online' ? 'Online' : 'Telephone',
                status: b.status || 'Pending',
                reschedule_reason: b.reschedule_reason || '',
                counsellor_response: b.counsellor_response || '',
                guardian_verified: Number(b.guardian_verified) === 1,
                guardian_verification_method: b.guardian_verification_method || '',
                guardian_verification_notes: b.guardian_verification_notes || '',
              },
            ])
          )
        );
      }
    } catch {
      // ignore
    }
  }, [isAdmin]);

  const loadReportsData = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await authFetch('/api/admin/reports');
      if (res.ok) setReportsData(await res.json());
    } catch {
      // ignore
    }
  }, [isAdmin]);

  const loadUsersAndSettings = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [uRes, sRes] = await Promise.all([authFetch('/api/admin/users'), authFetch('/api/admin/settings')]);
      if (uRes.ok) {
        const ud = await uRes.json();
        setUsersList(ud.users || []);
      }
      if (sRes.ok) {
        const sd = await sRes.json();
        const rows = (sd.settings || []) as Array<{key: string; value: string}>;
        setSettingsList(rows);
        setSettingsMap(Object.fromEntries(rows.map((r) => [r.key, r.value])));
        setActivityLogs(sd.activityLogs || []);
        setEmailStatus(sd.emailStatus || null);
        setMigrations(sd.migrations || []);
      }
    } catch {
      // ignore
    }
  }, [isAdmin]);

  const loadAnnouncementsAndPolicies = useCallback(async () => {
    if (!canManageCatalog) return;
    try {
      const [annRes, polRes] = await Promise.all([
        authFetch('/api/admin/announcements'),
        authFetch('/api/admin/policies'),
      ]);
      if (annRes.ok) {
        const ad = await annRes.json();
        setAnnouncements(ad.announcements || []);
      }
      if (polRes.ok) {
        const pd = await polRes.json();
        const polList: PolicyItem[] = Array.isArray(pd.policies) ? pd.policies : [];
        setPolicies(polList);
        if (polList.length > 0) {
          const active = polList.find((p) => p.id === selectedPolicyId) || polList[0];
          setSelectedPolicyId(active.id);
          setPolicyBodyDraft(active.body.join('\n\n'));
        }
        if (pd.supportInfo) {
          setSupportInfoDraft(pd.supportInfo);
        }
      }
    } catch {
      // ignore
    }
  }, [canManageCatalog, selectedPolicyId]);

  useEffect(() => {
    loadDashboard();
    loadSchools();
    if (isAdmin) loadAds();
  }, [loadDashboard, loadSchools, isAdmin, loadAds]);

  useEffect(() => {
    if (tab === 'curriculum') {
      loadCurriculum();
      loadAssessmentTracks();
    }
    if (tab === 'learning') loadLearningAndOpps();
    if (tab === 'announcements') loadAnnouncementsAndPolicies();
    if (tab === 'counselling') loadCounsellingAdmin();
    if (tab === 'candidates') {
      loadCandidates();
      loadCurriculum();
    }
    if (tab === 'ads') {
      loadAds();
    } else {
      setEditingAd(null);
      setEditingAdvertiser(null);
      setConfirmArchiveAdId(null);
    }
    if (tab === 'support') loadSupport();
    if (tab === 'reports') loadReportsData();
    if (tab === 'settings') loadUsersAndSettings();
  }, [
    tab,
    loadCurriculum,
    loadAssessmentTracks,
    loadLearningAndOpps,
    loadAnnouncementsAndPolicies,
    loadCounsellingAdmin,
    loadCandidates,
    loadAds,
    loadSupport,
    loadReportsData,
    loadUsersAndSettings,
  ]);

  const regionOptions = useMemo(() => {
    const base = new Set(GHANA_16_REGIONS);
    for (const s of schools) {
      if (s.region) base.add(s.region);
    }
    return ['All', ...Array.from(base).sort()];
  }, [schools]);

  const adminVerificationCounts = useMemo(() => {
    let pending = 0;
    let provisional = 0;
    let unverified = 0;
    let verified = 0;
    let archived = 0;
    for (const s of schools) {
      if (s.is_archived || s.verification_status === 'Archived') archived++;
      else if (s.verification_status === 'Pending Review') pending++;
      else if (s.verification_status === 'Provisional') provisional++;
      else if (s.verification_status === 'Unverified') unverified++;
      else if (s.verification_status === 'Verified') verified++;
    }
    return {pending, provisional, unverified, verified, archived};
  }, [schools]);

  const filteredAdminSchools = useMemo(() => {
    const q = adminSchoolSearch.trim().toLowerCase();
    return schools.filter((s) => {
      if (adminFeaturedOnly && Number(s.is_featured) !== 1) {
        return false;
      }
      if (adminRegionFilter !== 'All' && s.region !== adminRegionFilter) {
        return false;
      }
      if (adminSectionFilter !== 'All' && s.directory_section !== adminSectionFilter) {
        if (!(adminSectionFilter === 'STEM' && Boolean(s.stem_classification))) {
          return false;
        }
      }
      if (adminVerificationFilter !== 'All') {
        if (adminVerificationFilter === 'Archived') {
          if (!s.is_archived && s.verification_status !== 'Archived') return false;
        } else if (s.verification_status !== adminVerificationFilter || s.is_archived) {
          return false;
        }
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.region.toLowerCase().includes(q) ||
        s.district.toLowerCase().includes(q) ||
        s.town.toLowerCase().includes(q) ||
        (s.institution_category || '').toLowerCase().includes(q)
      );
    });
  }, [schools, adminSchoolSearch, adminSectionFilter, adminRegionFilter, adminVerificationFilter, adminFeaturedOnly]);

  const availableAdminCategories = useMemo(() => {
    if (institutionCategories.length > 0) {
      return institutionCategories.map((c) => c.name);
    }
    return [...INSTITUTION_CATEGORIES];
  }, [institutionCategories]);

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/schools', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(newSchool),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Failed to add institution.');
      flash(true, `Institution "${newSchool.name}" saved (${newSchool.verification_status}).`);
      setNewSchool({
        code: '',
        name: '',
        region: 'Greater Accra',
        district: '',
        town: '',
        directory_section: 'SHS',
        institution_category: 'Senior High Schools (SHS)',
        institution_type: 'Senior High School',
        category: 'Unclassified',
        school_type: 'Public',
        boarding_status: 'Boarding & Day',
        gender_policy: 'Mixed',
        stem_classification: '',
        stem_focus: '',
        qualification_offered: '',
        accreditation_status: '',
        source_of_info: '',
        verification_status: 'Verified',
        is_featured: false,
        phone: '',
        email: '',
        website: '',
        physical_address: '',
        logo_url: '',
        description: '',
        facilities: '',
        admission_requirements: '',
        published_fees: '',
        application_info: '',
        gallery_images: [],
        programme_ids: [],
      });
      loadSchools();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error while saving institution.');
    }
  };

  const handleQuickVerifyStatus = async (
    id: number,
    status: VerificationStatus,
    name: string,
    existingSource?: string,
    explicitDate?: string
  ) => {
    if (status === 'Verified' && !String(existingSource || '').trim()) {
      setVerifySourceModal({
        id,
        name,
        source_of_info: '',
        verified_at: new Date().toISOString().slice(0, 10),
      });
      return;
    }
    try {
      const res = await authFetch(`/api/admin/schools/${id}/verification`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          verification_status: status,
          source_of_info: existingSource,
          verified_at: explicitDate,
        }),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not update verification status.');
      flash(true, `${name} marked "${status}".`);
      setVerifySourceModal(null);
      loadSchools();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error while updating verification status.');
    }
  };

  const handleSaveSchoolEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSchool) return;
    try {
      const res = await authFetch(`/api/admin/schools/${editingSchool.id}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          name: editingSchool.name,
          region: editingSchool.region,
          district: editingSchool.district,
          town: editingSchool.town,
          directory_section: editingSchool.directory_section,
          institution_category: editingSchool.institution_category,
          institution_type: editingSchool.institution_type,
          category: editingSchool.category,
          school_type: editingSchool.school_type,
          boarding_status: editingSchool.boarding_status,
          gender_policy: editingSchool.gender_policy,
          stem_classification: editingSchool.stem_classification,
          stem_focus: editingSchool.stem_focus,
          training_programmes: editingSchool.training_programmes_text ?? editingSchool.training_programmes,
          qualification_offered: editingSchool.qualification_offered,
          accreditation_status: editingSchool.accreditation_status,
          source_of_info: editingSchool.source_of_info,
          verification_status: editingSchool.verification_status,
          verified_at: editingSchool.verified_at,
          is_featured: Number(editingSchool.is_featured || 0) === 1,
          physical_address: editingSchool.physical_address,
          postal_address: editingSchool.postal_address || '',
          gps_location: editingSchool.gps_location,
          phone: editingSchool.phone,
          alt_phone: editingSchool.alt_phone || '',
          whatsapp: editingSchool.whatsapp,
          email: editingSchool.email,
          website: editingSchool.website,
          facebook_url: editingSchool.facebook_url,
          instagram_url: editingSchool.instagram_url || '',
          youtube_url: editingSchool.youtube_url || '',
          other_url: editingSchool.other_url || '',
          logo_url: editingSchool.logo_url || '',
          description: editingSchool.description,
          facilities: editingSchool.facilities || '',
          admission_requirements: editingSchool.admission_requirements || '',
          published_fees: editingSchool.published_fees || '',
          application_info: editingSchool.application_info || '',
          gallery_images: editingSchool.gallery_images || [],
          programme_ids: editingSchool.programme_ids || [],
        }),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Failed to update institution.');
      flash(true, `Updated institution record: ${editingSchool.name}`);
      setEditingSchool(null);
      loadSchools();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error while updating institution.');
    }
  };

  const handleToggleFeaturedSchool = async (school: School) => {
    const nextFeatured = Number(school.is_featured) !== 1;
    try {
      const res = await authFetch(`/api/admin/schools/${school.id}/featured`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({is_featured: nextFeatured}),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not update featured status.');
      flash(true, `${school.name} ${nextFeatured ? 'featured on public highlights' : 'removed from featured highlights'}.`);
      loadSchools();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error toggling featured institution.');
    }
  };

  const handleArchiveSchool = async (id: number, archived = true) => {
    try {
      const res = archived
        ? await authFetch(`/api/admin/schools/${id}`, {method: 'DELETE'})
        : await authFetch(`/api/admin/schools/${id}/verification`, {
            method: 'PATCH',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({verification_status: 'Provisional'}),
          });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Failed to update institution archive state.');
      flash(true, archived ? 'Institution archived.' : 'Institution restored as Provisional for review.');
      loadSchools();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error while updating institution.');
    }
  };

  const handlePermanentDeleteSchool = async (id: number) => {
    try {
      const res = await authFetch(`/api/admin/schools/${id}?permanent=1`, {method: 'DELETE'});
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Cannot permanently delete institution.');
      flash(true, 'Archived institution permanently removed.');
      setConfirmPermDeleteSchoolId(null);
      loadSchools();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error permanently deleting institution.');
    }
  };

  const handleScanDuplicates = async () => {
    setScanningDuplicates(true);
    setShowDuplicateScanner(true);
    try {
      const res = await authFetch('/api/admin/schools/duplicates');
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Failed scanning duplicates.');
      const clusters = Array.isArray(d.clusters) ? d.clusters : [];
      setDuplicateClusters(clusters);
      const defaults: Record<string, number> = {};
      for (const cl of clusters) {
        if (cl.items && cl.items.length > 0) {
          const verifiedItem = cl.items.find((it: {verification_status: string}) => it.verification_status === 'Verified');
          defaults[cl.key] = verifiedItem ? verifiedItem.id : cl.items[0].id;
        }
      }
      setPrimaryDupSelection(defaults);
    } catch {
      flash(false, 'Network error scanning for duplicate records.');
    } finally {
      setScanningDuplicates(false);
    }
  };

  const handleMergeDuplicateCluster = async (key: string, items: Array<{id: number}>) => {
    const primaryId = primaryDupSelection[key];
    if (!primaryId) return;
    const duplicateIds = items.map((i) => i.id).filter((id) => id !== primaryId);
    if (duplicateIds.length === 0) return;
    try {
      const res = await authFetch('/api/admin/schools/deduplicate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({primaryId, duplicateIds}),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Duplicate merge failed.');
      flash(true, `Merged ${d.mergedCount} duplicate record(s) into primary #${primaryId}.`);
      handleScanDuplicates();
      loadSchools();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error merging duplicate records.');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/institution-categories', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(newCategoryForm),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Failed to add category.');
      flash(true, `Category "${newCategoryForm.name}" created.`);
      setNewCategoryForm({name: '', regulator: '', default_section: 'Other Institutions', description: ''});
      loadSchools();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error creating category.');
    }
  };

  const handleUpdateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory) return;
    try {
      const res = await authFetch(`/api/admin/institution-categories/${editingCategory.id}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          name: editingCategory.name,
          regulator: editingCategory.regulator,
          default_section: editingCategory.default_section,
          description: editingCategory.description,
          is_active: editingCategory.is_active,
        }),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not update category.');
      flash(true, `Category "${editingCategory.name}" updated across institutions.`);
      setEditingCategory(null);
      loadSchools();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error updating category.');
    }
  };

  const handleToggleCategoryActive = async (cat: InstitutionCategoryRecord) => {
    try {
      const res = await authFetch(`/api/admin/institution-categories/${cat.id}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({is_active: cat.is_active ? 0 : 1}),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not update category.');
      flash(true, `${cat.name} ${cat.is_active ? 'hidden from public filter' : 'activated'}.`);
      loadSchools();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error updating category.');
    }
  };

  const handleDeleteCategory = async (cat: InstitutionCategoryRecord) => {
    try {
      const res = await authFetch(`/api/admin/institution-categories/${cat.id}`, {method: 'DELETE'});
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not delete category.');
      flash(true, `Category "${cat.name}" deleted.`);
      loadSchools();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error deleting category.');
    }
  };

  const handleImportSchoolsCsv = async () => {
    try {
      const res = await authFetch('/api/admin/import/schools', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({csvText: csvImportText}),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'CSV import failed.');
      const dupList: string[] = Array.isArray(d.skippedDuplicates) ? d.skippedDuplicates : [];
      const errList: string[] = Array.isArray(d.errors) ? d.errors : [];
      setCsvSkippedList([...dupList, ...errList]);
      setCsvReport(
        `Inserted: ${d.imported ?? 0} · Updated: ${d.updated ?? 0} · Skipped Duplicates: ${dupList.length} · Errors: ${errList.length}.`
      );
      flash(true, `CSV processed (${d.imported ?? 0} inserted, ${d.updated ?? 0} updated).`);
      loadSchools();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error during CSV import.');
    }
  };

  const handleCreateCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/candidates', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(newCand),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not save candidate.');
      flash(true, 'Candidate record saved privately.');
      setNewCand({
        candidate_code: '',
        full_name: '',
        gender: 'Female',
        current_school: '',
        region: 'Greater Accra',
        district: '',
        exam_year: '2026',
        aggregate_score: '',
        preferred_programme: 'General Science',
        preferred_school_id: teacherAssignedSchoolId ? String(teacherAssignedSchoolId) : '',
      });
      loadCandidates();
      loadDashboard();
    } catch {
      flash(false, 'Network error while saving candidate.');
    }
  };

  const openCandidateModal = (c: Record<string, unknown>) => {
    const cg = (c.core_grades || {}) as Record<string, number>;
    const eg = (c.elective_grades || {}) as Record<string, number>;
    setEditingCandidate({
      id: Number(c.id),
      candidate_code: String(c.candidate_code || ''),
      full_name: String(c.full_name || ''),
      gender: String(c.gender || 'Female'),
      dob: String(c.dob || ''),
      current_school: String(c.current_school || ''),
      region: String(c.region || 'Greater Accra'),
      district: String(c.district || ''),
      exam_year: String(c.exam_year || '2026'),
      aggregate_score: c.aggregate_score !== null && c.aggregate_score !== undefined ? String(c.aggregate_score) : '',
      preferred_programme: String(c.preferred_programme || 'General Science'),
      preferred_school_id: c.preferred_school_id ? String(c.preferred_school_id) : '',
      eligibility_status: String(c.eligibility_status || 'Pending Review'),
      admin_notes: String(c.admin_notes || ''),
      english: cg.english !== undefined ? String(cg.english) : '2',
      maths: cg.maths !== undefined ? String(cg.maths) : '2',
      science: cg.science !== undefined ? String(cg.science) : '2',
      social: cg.social !== undefined ? String(cg.social) : '2',
      elective1: eg.elective1 !== undefined ? String(eg.elective1) : '2',
      elective2: eg.elective2 !== undefined ? String(eg.elective2) : '2',
      elective3: eg.elective3 !== undefined ? String(eg.elective3) : '3',
      elective4: eg.elective4 !== undefined ? String(eg.elective4) : '3',
    });
  };

  const recalculateCandidateAggregate = () => {
    if (!editingCandidate) return;
    const coreSum =
      Number(editingCandidate.english || 0) +
      Number(editingCandidate.maths || 0) +
      Number(editingCandidate.science || 0) +
      Number(editingCandidate.social || 0);
    const electives = [
      Number(editingCandidate.elective1 || 9),
      Number(editingCandidate.elective2 || 9),
      Number(editingCandidate.elective3 || 9),
      Number(editingCandidate.elective4 || 9),
    ].sort((a, b) => a - b);
    const total = coreSum + (electives[0] || 0) + (electives[1] || 0);
    if (total >= 6 && total <= 54) {
      setEditingCandidate({...editingCandidate, aggregate_score: String(total)});
    }
  };

  const handleSaveCandidateEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCandidate) return;
    try {
      const res = await authFetch(`/api/admin/candidates/${editingCandidate.id}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          full_name: editingCandidate.full_name,
          gender: editingCandidate.gender,
          dob: editingCandidate.dob,
          current_school: editingCandidate.current_school,
          region: editingCandidate.region,
          district: editingCandidate.district,
          exam_year: Number(editingCandidate.exam_year),
          aggregate_score: editingCandidate.aggregate_score ? Number(editingCandidate.aggregate_score) : null,
          preferred_programme: editingCandidate.preferred_programme,
          preferred_school_id: editingCandidate.preferred_school_id ? Number(editingCandidate.preferred_school_id) : null,
          eligibility_status: editingCandidate.eligibility_status,
          admin_notes: editingCandidate.admin_notes,
          core_grades: {
            english: Number(editingCandidate.english),
            maths: Number(editingCandidate.maths),
            science: Number(editingCandidate.science),
            social: Number(editingCandidate.social),
          },
          elective_grades: {
            elective1: Number(editingCandidate.elective1),
            elective2: Number(editingCandidate.elective2),
            elective3: Number(editingCandidate.elective3),
            elective4: Number(editingCandidate.elective4),
          },
        }),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not update candidate.');
      flash(true, `Saved changes for ${editingCandidate.full_name}.`);
      setEditingCandidate(null);
      loadCandidates();
      loadDashboard();
    } catch {
      flash(false, 'Network error while updating candidate.');
    }
  };

  const handleArchiveCandidate = async (id: number) => {
    try {
      const res = await authFetch(`/api/admin/candidates/${id}`, {method: 'DELETE'});
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not archive candidate.');
      setConfirmArchiveCandId(null);
      flash(true, 'Candidate archived.');
      loadCandidates();
      loadDashboard();
    } catch {
      flash(false, 'Network error while archiving candidate.');
    }
  };

  const exportCandidatePdf = async (c: Record<string, unknown>) => {
    const {jsPDF} = await import('jspdf');
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.text('EduTrust Ghana — Candidate Placement Guidance Summary', 14, 18);
    doc.setFontSize(9);
    doc.text(`Confidential Staff Document · Generated ${new Date().toLocaleDateString()}`, 14, 25);
    doc.setFontSize(11);
    const lines = [
      `Candidate ID: ${String(c.candidate_code || '')}`,
      `Full Name: ${String(c.full_name || '')}`,
      `Gender: ${String(c.gender || 'N/A')} | Exam Year: ${String(c.exam_year || '')}`,
      `Current JHS: ${String(c.current_school || 'N/A')}`,
      `Region / District: ${String(c.region || '')} ${c.district ? `/ ${c.district}` : ''}`,
      `BECE 6-Subject Aggregate: ${String(c.aggregate_score ?? 'Pending')}`,
      `Preferred Programme: ${String(c.preferred_programme || 'Undecided')}`,
      `Preferred School: ${String(c.preferred_school_name || 'Unassigned')}`,
      `Provisional Status: ${String(c.eligibility_status || 'Pending Review')}`,
    ];
    let y = 38;
    for (const line of lines) {
      doc.text(line, 14, y);
      y += 7;
    }
    if (c.admin_notes) {
      y += 4;
      const wrapped = doc.splitTextToSize(`Staff Notes: ${String(c.admin_notes)}`, 180);
      doc.text(wrapped, 14, y);
      y += wrapped.length * 6;
    }
    y += 8;
    doc.setFontSize(9);
    const disc = doc.splitTextToSize(
      'Disclaimer: This summary reflects provisional academic guidance prepared for staff and parent consultation. Final placement depends solely on official GES / CSSPS decisions.',
      180
    );
    doc.text(disc, 14, y);
    void saveJsPdfDocument(doc, `edutrust-ghana-candidate-${String(c.candidate_code || c.id)}.pdf`);
  };

  const handleRegisterAdvertiser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/advertisers', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(newAdvertiser),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Failed to register advertiser.');
      flash(true, 'Advertiser registered.');
      setNewAdvertiser({
        organization_name: '',
        category: 'SHS / School',
        contact_name: '',
        contact_email: '',
        contact_phone: '',
        website: '',
        is_verified: true,
      });
      loadAds();
    } catch {
      flash(false, 'Network error registering advertiser.');
    }
  };

  const handleToggleAdvertiser = async (id: number, currentVerified: boolean) => {
    try {
      const res = await authFetch(`/api/admin/advertisers/${id}`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({is_verified: !currentVerified}),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not update advertiser verification.');
      flash(true, `Advertiser marked ${!currentVerified ? 'Verified' : 'Unverified'}.`);
      loadAds();
    } catch {
      flash(false, 'Network error updating advertiser.');
    }
  };

  const openCampaignEditModal = (campaignRow: Record<string, unknown>) => {
    const campaignId = Number(campaignRow.id);
    if (!Number.isInteger(campaignId) || campaignId <= 0) return;
    setEditingAdvertiser(null);
    setConfirmArchiveAdId(null);
    setEditingAd({
      id: campaignId,
      advertiser_id: campaignRow.advertiser_id ? String(campaignRow.advertiser_id) : '',
      advertiser_name: String(campaignRow.advertiser_name || ''),
      title: String(campaignRow.title || ''),
      description: String(campaignRow.description || ''),
      format: String(campaignRow.format || 'Educational Banner'),
      category: String(campaignRow.category || 'Education'),
      placements: extractAdPlacements(campaignRow),
      destination_url: String(campaignRow.destination_url || 'https://'),
      banner_url: String(campaignRow.banner_url || ''),
      school_id: campaignRow.school_id ? String(campaignRow.school_id) : '',
      start_date: String(campaignRow.start_date || new Date().toISOString().slice(0, 10)),
      end_date: String(campaignRow.end_date || `${new Date().getFullYear() + 1}-12-31`),
      fee_ghs: String(campaignRow.fee_ghs ?? '0'),
      approval_status: String(campaignRow.approval_status || 'Pending'),
      is_test_data: Number(campaignRow.is_test_data || 0) === 1,
    });
  };

  const openAdvertiserEditModal = (advRow: Record<string, unknown>) => {
    const advId = Number(advRow.id);
    if (!Number.isInteger(advId) || advId <= 0) return;
    setEditingAd(null);
    setConfirmArchiveAdId(null);
    setEditingAdvertiser({
      id: advId,
      organization_name: String(advRow.organization_name || ''),
      category: String(advRow.category || 'SHS / School'),
      contact_name: String(advRow.contact_name || ''),
      contact_email: String(advRow.contact_email || ''),
      contact_phone: String(advRow.contact_phone || ''),
      website: String(advRow.website || ''),
      is_verified: Number(advRow.is_verified) === 1,
    });
  };

  const handleSaveAdvertiserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdvertiser) return;
    try {
      const res = await authFetch(`/api/admin/advertisers/${editingAdvertiser.id}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(editingAdvertiser),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not update advertiser details.');
      flash(true, `Updated advertiser "${editingAdvertiser.organization_name}".`);
      setEditingAdvertiser(null);
      loadAds();
    } catch {
      flash(false, 'Network error saving advertiser details.');
    }
  };

  const handleAdBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', 'Advertisement Banner');
    try {
      const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
      const d = await res.json();
      if (res.ok && d.url) {
        setNewAd((prev) => ({...prev, banner_url: d.url}));
        flash(true, `Ad material uploaded: ${d.original_name}`);
      } else {
        flash(false, d.error || 'Banner image rejected.');
      }
    } catch {
      flash(false, 'Network error uploading banner image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    const dedupedPlacements = Array.from(new Set(newAd.placements));
    if (dedupedPlacements.length === 0) {
      return flash(false, 'Please select at least one website placement for this campaign.');
    }
    const safeDest = sanitizeExternalUrl(newAd.destination_url, true);
    if (!safeDest) {
      return flash(
        false,
        'Destination URL must be a valid https://, http://, or internal #section link (e.g. #prospectus, #stem, #tvet).'
      );
    }
    try {
      const res = await authFetch('/api/admin/ads', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          ...newAd,
          destination_url: safeDest,
          placement: dedupedPlacements[0],
          placements: dedupedPlacements,
        }),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Failed to create advertisement.');
      flash(true, `Advertisement created across ${dedupedPlacements.length} placement(s).`);
      setNewAd({
        advertiser_id: '',
        advertiser_name: '',
        title: '',
        description: '',
        format: 'Educational Banner',
        category: 'Bookshops',
        placements: ['School Directory'],
        destination_url: 'https://',
        banner_url: '',
        school_id: '',
        start_date: new Date().toISOString().slice(0, 10),
        end_date: `${new Date().getFullYear() + 1}-12-31`,
        fee_ghs: '500',
        approval_status: 'Approved',
        is_test_data: false,
      });
      loadAds();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error while creating campaign.');
    }
  };

  const handleAdStatus = async (id: number, status: string) => {
    try {
      const res = await authFetch(`/api/admin/ads/${id}`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({approval_status: status}),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Failed to update advertisement status.');
      flash(true, `Advertisement marked ${status}.`);
      loadAds();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error updating campaign.');
    }
  };

  const handleEditAdBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingAd) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', 'Advertisement Banner');
    try {
      const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
      const d = await res.json();
      if (res.ok && d.url) {
        setEditingAd((prev) => (prev ? {...prev, banner_url: d.url} : null));
        flash(true, `Ad material uploaded: ${d.original_name}`);
      } else {
        flash(false, d.error || 'Banner image rejected.');
      }
    } catch {
      flash(false, 'Network error uploading banner image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveAdEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAd) return;
    const dedupedPlacements = Array.from(new Set(editingAd.placements));
    if (dedupedPlacements.length === 0) {
      return flash(false, 'Please select at least one website placement before saving.');
    }
    const safeDest = sanitizeExternalUrl(editingAd.destination_url, true);
    if (!safeDest) {
      return flash(
        false,
        'Destination URL must be a valid https://, http://, or internal #section link (e.g. #prospectus, #stem, #tvet).'
      );
    }
    try {
      const res = await authFetch(`/api/admin/ads/${editingAd.id}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          advertiser_id: editingAd.advertiser_id || null,
          advertiser_name: editingAd.advertiser_name,
          title: editingAd.title,
          description: editingAd.description,
          format: editingAd.format,
          category: editingAd.category,
          placement: dedupedPlacements[0],
          placements: dedupedPlacements,
          destination_url: safeDest,
          banner_url: editingAd.banner_url,
          school_id: editingAd.school_id || null,
          start_date: editingAd.start_date,
          end_date: editingAd.end_date,
          fee_ghs: editingAd.fee_ghs,
          approval_status: editingAd.approval_status,
          is_test_data: editingAd.is_test_data,
        }),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Failed to update advertisement.');
      flash(true, `Updated campaign "${editingAd.title}" (${dedupedPlacements.length} placement(s)).`);
      setEditingAd(null);
      loadAds();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error updating campaign.');
    }
  };

  const handleArchiveAd = async (id: number) => {
    try {
      const res = await authFetch(`/api/admin/ads/${id}/archive`, {method: 'POST'});
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not archive advertisement.');
      setConfirmArchiveAdId(null);
      flash(true, 'Advertisement archived. Payment records and event history are preserved permanently.');
      loadAds();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error archiving campaign.');
    }
  };

  const handleRestoreAd = async (id: number) => {
    try {
      const res = await authFetch(`/api/admin/ads/${id}/restore`, {method: 'POST'});
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not restore advertisement.');
      flash(true, 'Advertisement restored from archive.');
      loadAds();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error restoring campaign.');
    }
  };

  const handleMarkOpportunityExpired = async (op: OpportunityRecord) => {
    try {
      const res = await authFetch(`/api/admin/opportunities/${op.id}/mark-expired`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({}),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not mark opportunity expired.');
      flash(true, `${op.title} marked Closed / Expired (deadline set to ${d.deadline}).`);
      loadLearningAndOpps();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error marking opportunity expired.');
    }
  };

  const handleVerifyOpportunityLink = async (opId: number, overrideLink?: string) => {
    setVerifyingOppId(opId);
    setVerifyOppResult(null);
    try {
      const res = await authFetch(`/api/admin/opportunities/${opId}/verify-link`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({official_link: overrideLink}),
      });
      const d = await res.json();
      if (!res.ok) {
        setVerifyOppResult({id: opId, reachable: false, message: d.error || 'Verification check rejected.'});
        return flash(false, d.error || 'Verification check rejected.');
      }
      setVerifyOppResult({id: opId, reachable: Boolean(d.reachable), message: d.message});
      flash(Boolean(d.reachable), d.message);
      if (d.verification_status && editingOpp && editingOpp.id === opId) {
        setEditingOpp({...editingOpp, verification_status: d.verification_status});
      }
      loadLearningAndOpps();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error checking official application link.');
    } finally {
      setVerifyingOppId(null);
    }
  };

  const handleEnquiryStatus = async (id: number, status: string) => {
    try {
      const res = await authFetch(`/api/admin/ad-enquiries/${id}`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({status}),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not update enquiry.');
      flash(true, `Enquiry updated to ${status}.`);
      loadAds();
    } catch {
      flash(false, 'Network error updating enquiry.');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/payments', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(newPay),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Failed to record payment.');
      flash(true, `Payment recorded (${d.status}).`);
      setNewPay({advertisement_id: '', provider: 'Manual', reference: '', amount_ghs: '', notes: ''});
      loadAds();
      loadDashboard();
    } catch {
      flash(false, 'Network error recording payment.');
    }
  };

  const exportRevenuePdf = async () => {
    if (!adData) return;
    const {jsPDF} = await import('jspdf');
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('EduTrust Ghana — Genuine Advertising Performance & Revenue Report', 14, 18);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleDateString()} (Test/Demo data excluded from genuine KPIs)`, 14, 26);

    const summary = adData.summary;
    let y = 34;
    if (summary) {
      doc.text(
        `Genuine Campaigns: ${summary.totalAds} (Active: ${summary.activeCount}, Pending: ${summary.pendingCount}, Paused: ${summary.pausedCount}, Expired: ${summary.expiredCount}, Archived: ${summary.archivedCount ?? 0})`,
        14,
        y
      );
      y += 6;
      doc.text(
        `Recorded Events: ${summary.totalImpressions} Impressions | ${summary.totalClicks} Clicks | CTR: ${summary.ctrPercent}% | Genuine Revenue: GHS ${Number(summary.recordedRevenueGhs).toFixed(2)}`,
        14,
        y
      );
      y += 10;
    }

    const genuinePayments = adData.payments.filter((p) => Number(p.is_test_data || 0) === 0);
    const demoPaymentsCount = adData.payments.length - genuinePayments.length;

    doc.setFontSize(11);
    doc.text('Genuine Billing & Payment Transactions', 14, y);
    y += 7;
    doc.setFontSize(9);
    if (genuinePayments.length === 0) {
      doc.text('No genuine payment or billing records exist yet (Total Genuine Revenue: GHS 0.00).', 14, y);
      y += 7;
    } else {
      for (const p of genuinePayments) {
        if (y > 275) {
          doc.addPage();
          y = 18;
        }
        const archTag = Number(p.campaign_archived || 0) === 1 ? ' [Archived Campaign]' : '';
        doc.text(
          `${p.reference} | ${p.advertiser_name}${archTag} | ${p.provider} | GHS ${Number(p.amount_ghs).toFixed(2)} | ${p.status}`,
          14,
          y
        );
        y += 6;
      }
    }
    if (demoPaymentsCount > 0) {
      y += 4;
      doc.text(
        `Note: ${demoPaymentsCount} preserved TEST/DEMO payment record(s) are excluded from genuine revenue totals.`,
        14,
        y
      );
    }
    void saveJsPdfDocument(doc, 'edutrust-ghana-ad-revenue.pdf');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', 'Prospectus / Asset');
    try {
      const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
      const d = await res.json();
      if (res.ok) {
        setUploadStatus(`Uploaded safely: ${d.original_name} (${d.url})`);
      } else {
        setUploadStatus(d.error || 'Upload rejected.');
      }
    } catch {
      setUploadStatus('Network error during file upload.');
    }
  };

  const handleRestoreSnapshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreStatus('Validating and merging snapshot...');
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await authFetch('/api/admin/restore', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(json),
      });
      const d = await res.json();
      if (!res.ok) {
        setRestoreStatus(d.error || 'Snapshot restore failed.');
        flash(false, d.error || 'Snapshot restore failed.');
        return;
      }
      setRestoreStatus(d.message || 'Snapshot merged safely.');
      flash(true, d.message || 'Backup restored.');
      loadDashboard();
      loadSchools();
      loadUsersAndSettings();
      onRefreshPublicData();
    } catch {
      setRestoreStatus('Invalid JSON backup file selected.');
      flash(false, 'Could not parse backup JSON file.');
    }
  };

  const handleIssueResetCode = async (userId: number) => {
    try {
      const res = await authFetch(`/api/admin/users/${userId}/issue-reset`, {method: 'POST'});
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not generate reset code.');
      setResetIssuedBanner({email: d.email, resetCode: d.resetCode, expiresAt: d.expiresAt});
      flash(true, `Generated 30-minute reset code for ${d.email}.`);
    } catch {
      flash(false, 'Network error generating reset code.');
    }
  };

  const handleDeleteOwnAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePassword) {
      return flash(false, 'Enter your current password to confirm account deletion.');
    }
    if (user.mfa_enabled && deleteMfaCode.trim().length < 6) {
      return flash(false, 'Enter your 6-digit MFA code to confirm account deletion.');
    }
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      return flash(false, 'Type DELETE to confirm permanent removal of your account.');
    }
    try {
      const res = await authFetch('/api/auth/account', {
        method: 'DELETE',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          currentPassword: deletePassword,
          mfaCode: user.mfa_enabled ? deleteMfaCode.trim() : undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not delete account.');
      setSessionToken(null);
      onLogout();
    } catch {
      flash(false, 'Network error deleting account.');
    }
  };

  const maxRegionCount = Math.max(1, ...(dash?.charts.schoolsByRegion.map((r) => r.count) || [1]));

  return (
    <div className="space-y-6">
      {/* Staff Workspace Header */}
      <div className="flex flex-col gap-4 rounded-xl bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] p-5 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <img
            src="/assets/aistudio/WhatsApp_Image_2026-12-02_at_1.20.00_PM_48ae48d9.jpeg"
            alt="EduTrust Ghana"
            className="h-12 w-12 shrink-0 rounded-xl border border-[#D4AF37]/70 bg-white p-0.5 object-contain shadow-sm"
          />
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-white/85">
              <Shield className="h-4 w-4" />
              <span>Authenticated Role: {user.role.toUpperCase()}</span>
              <span aria-hidden="true">·</span>
              <span>{user.email}</span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-white">
              EduTrust Ghana Administration & Staff Workspace
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer self-start sm:self-auto"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E0E0E1] bg-white p-1.5">
        {(
          [
            ['dashboard', 'Dashboard', true, LayoutDashboard],
            ['schools', 'Institutions & CSV', true, Building2],
            ['curriculum', 'Prospectus, Programmes & Assessment', canManageCatalog, BookOpen],
            ['learning', 'Learning & Opportunities', canManageCatalog, Library],
            ['announcements', 'Announcements & Policies', canManageCatalog, Bell],
            ['counselling', 'Counselling & Bookings', isAdmin, Calendar],
            ['candidates', 'Candidates (Private)', canAccessCandidates, Users],
            ['ads', 'Ads & Revenue', isAdmin, Megaphone],
            ['support', 'Support Tickets', isAdmin, Headset],
            ['reports', 'Reports', isAdmin, BarChart3],
            ['settings', 'Users, MFA & Backups', isAdmin, Settings],
          ] as ReadonlyArray<readonly [
            AdminTab,
            string,
            boolean,
            LucideIcon,
          ]>
        )
          .filter(([, , visible]) => visible)
          .map(([id, label, , Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === id ? 'bg-[#2B40B6] text-white shadow-sm' : 'text-[#424248] hover:bg-[#F2F2F2] hover:text-[#0B0B60]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
      </div>

      {notice && (
        <div
          className={`rounded-xl border p-3.5 text-sm ${
            notice.ok ? 'border-[#2B40B6]/30 bg-[#2B40B6]/10 text-[#0B0B60]' : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {notice.msg}
        </div>
      )}

      {/* 1. DASHBOARD */}
      {tab === 'dashboard' && dash && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {(
              [
                ['Total Institutions', dash.stats.totalSchools, Building2, 'text-[#2B40B6]'],
                ['SHS Directory', dash.stats.shsCount ?? 0, BookOpen, 'text-[#2B40B6]'],
                ['Pre-Tertiary TVET', dash.stats.tvetCount ?? 0, Award, 'text-amber-700'],
                ['Technical Universities', dash.stats.technicalUniversitiesCount ?? 0, Award, 'text-indigo-700'],
                ['Other Institutions', dash.stats.otherInstitutionsCount ?? 0, Building2, 'text-sky-700'],
                ['Dedicated STEM', dash.stats.stemDedicatedCount ?? 0, Award, 'text-violet-700'],
                ['Verified Records', dash.stats.verifiedCount ?? 0, Shield, 'text-emerald-700'],
                ['Provisional Review', dash.stats.provisionalCount ?? 0, Shield, 'text-amber-700'],
                ['Unverified Records', dash.stats.unverifiedCount ?? 0, Shield, 'text-[#5A5A62]'],
                ['Pending Submissions', dash.stats.pendingReviewCount ?? 0, Upload, 'text-amber-700'],
                ['Programmes', dash.stats.totalProgrammes, BookOpen, 'text-sky-700'],
                ['Learning Resources', dash.stats.learningResourcesCount ?? 0, Library, 'text-indigo-700'],
                ['Opportunities (Active / Total)', `${dash.stats.opportunitiesActiveCount ?? 0} / ${dash.stats.totalOpportunitiesCount ?? dash.stats.opportunitiesActiveCount ?? 0}`, Award, 'text-amber-700'],
                ['Announcements (Published)', `${dash.stats.announcementsPublishedCount ?? 0} / ${dash.stats.announcementsTotalCount ?? 0}`, Bell, 'text-[#2B40B6]'],
                ['Active Ads', dash.stats.activeAds, Megaphone, 'text-[#2B40B6]'],
                ['Ad Impressions', dash.stats.totalAdImpressions ?? 0, BarChart3, 'text-[#0B0B60]'],
                ['Ad Clicks & CTR', `${dash.stats.totalAdClicks ?? 0} (${dash.stats.adCtrPercent ?? 0}%)`, ExternalLink, 'text-emerald-700'],
                ...(canAccessCandidates
                  ? [['Candidates (Private)', dash.stats.totalCandidates, Users, 'text-teal-700']]
                  : []),
                ...(isAdmin
                  ? [
                      ['Registered Students', dash.stats.registeredStudents ?? 0, Users, 'text-[#2B40B6]'],
                      ['All Accounts (Staff + Students)', dash.stats.registeredUsers, Users, 'text-[#0B0B60]'],
                      ['Approved Counsellors', dash.stats.approvedCounsellorsCount ?? 0, Users, 'text-teal-700'],
                      ['Counselling Bookings', dash.stats.totalBookingsCount ?? 0, Calendar, 'text-[#2B40B6]'],
                      ['Open Tickets', dash.stats.openSupportTickets, Headset, 'text-amber-700'],
                      ['Recorded Ad Rev (GHS)', Number(dash.stats.adRevenueGhs).toFixed(2), BarChart3, 'text-emerald-700'],
                    ]
                  : []),
              ] as Array<[string, string | number, LucideIcon, string]>
            ).map(([label, val, Icon, tone]) => (
              <div key={String(label)} className="rounded-xl border border-[#E0E0E1] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#5A5A62]">{label}</span>
                  <Icon className={`h-4 w-4 shrink-0 ${tone}`} />
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-[#2B40B6] tabular-nums">{val}</div>
              </div>
            ))}
          </div>

          {(dash.stats.pendingReviewCount ?? 0) > 0 && canManageCatalog && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
              <div>
                <strong>Public Verification Queue:</strong> {dash.stats.pendingReviewCount} submitted institution(s) await administrator review before public listing.
              </div>
              <button
                type="button"
                onClick={() => {
                  setTab('schools');
                  setAdminVerificationFilter('Pending Review');
                }}
                className="rounded-lg bg-[#2B40B6] px-3.5 py-2 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Open Verification Queue
              </button>
            </div>
          )}

          {/* Website Activity & Engagement Statistics */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-[#151515]">
                  Website Activity &amp; Engagement Statistics
                </h3>
                <p className="text-[11px] text-[#5A5A62]">
                  Live database activity, 7-day &amp; 30-day administrative actions, and aggregate public tool usage.
                </p>
              </div>
              <span className="rounded bg-[#F2F2F2] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#0B0B60]">
                7d / 30d Live Telemetry
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
              <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3">
                <div className="text-[11px] text-[#5A5A62]">Admin Actions (7d)</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#0B0B60] tabular-nums">
                  {dash.stats.activityLast7Days ?? 0}
                </div>
              </div>
              <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3">
                <div className="text-[11px] text-[#5A5A62]">Admin Actions (30d)</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#0B0B60] tabular-nums">
                  {dash.stats.activityLast30Days ?? 0}
                </div>
              </div>
              <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3">
                <div className="text-[11px] text-[#5A5A62]">Ad Impressions (7d)</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#2B40B6] tabular-nums">
                  {dash.stats.adImpressionsLast7Days ?? 0}
                </div>
              </div>
              <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3">
                <div className="text-[11px] text-[#5A5A62]">Ad Clicks (7d)</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#2B40B6] tabular-nums">
                  {dash.stats.adClicksLast7Days ?? 0}
                </div>
              </div>
              <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3">
                <div className="text-[11px] text-[#5A5A62]">Checklist Sessions</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#151515] tabular-nums">
                  {dash.stats.checklistSessionsCount ?? 0}
                </div>
              </div>
              <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3">
                <div className="text-[11px] text-[#5A5A62]">Featured Institutions</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#059669] tabular-nums">
                  {dash.stats.featuredSchoolsCount ?? 0}
                </div>
              </div>
            </div>
          </div>

          {isAdmin && Array.isArray(dash.topAds) && (
            <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E0E0E1] bg-[#F2F2F2] px-5 py-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#151515]">
                    Genuine Advertisement Performance Overview ({dash.stats.totalAdsCount ?? dash.topAds.length} active-ledger campaigns)
                  </h3>
                  <p className="text-[11px] text-[#5A5A62]">
                    Verified impressions, clicks, and CTR from recorded events (Test/Demo data excluded).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('ads')}
                  className="rounded-lg border border-[#2B40B6] bg-white px-3 py-1 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                >
                  Open Ads Manager
                </button>
              </div>
              {dash.topAds.length === 0 ? (
                <p className="p-4 text-xs text-[#5A5A62]">
                  No genuine advertisement campaigns created yet. Seeded Test/Demo campaigns can be viewed in Ads &amp; Revenue.
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                    <tr>
                      <th className="p-3">Campaign &amp; Advertiser</th>
                      <th className="p-3">Placement</th>
                      <th className="p-3">Window</th>
                      <th className="p-3 text-right">Impressions</th>
                      <th className="p-3 text-right">Clicks</th>
                      <th className="p-3 text-right">CTR</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E0E0E1]">
                    {dash.topAds.map((ad) => {
                      const imp = Number(ad.recorded_impressions ?? ad.impressions_count ?? 0);
                      const clk = Number(ad.recorded_clicks ?? ad.clicks_count ?? 0);
                      const ctr = imp > 0 ? ((clk / imp) * 100).toFixed(2) : '0.00';
                      const isArchived = Number(ad.is_archived || 0) === 1;
                      return (
                        <tr key={String(ad.id)} className="hover:bg-[#F2F2F2]/60">
                          <td className="p-3">
                            <div className="font-semibold text-[#151515]">
                              {String(ad.title)}
                              {isArchived && (
                                <span className="ml-2 rounded border border-[#E0E0E1] bg-[#F2F2F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#5A5A62]">
                                  Archived
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#5A5A62]">{String(ad.advertiser_name)} · {String(ad.format)}</div>
                          </td>
                          <td className="p-3 text-[#424248]">
                            {extractAdPlacements(ad).map(formatPlacementLabel).join(', ')}
                          </td>
                          <td className="p-3 font-mono text-[11px] text-[#5A5A62]">
                            {String(ad.start_date)} → {String(ad.end_date)}
                          </td>
                          <td className="p-3 text-right font-mono tabular-nums text-[#151515]">{imp}</td>
                          <td className="p-3 text-right font-mono tabular-nums text-[#151515]">{clk}</td>
                          <td className="p-3 text-right font-mono tabular-nums font-semibold text-[#2B40B6]">{ctr}%</td>
                          <td className="p-3 font-semibold text-[#151515]">
                            {isArchived ? 'Archived' : String(ad.approval_status)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6">
              <h3 className="font-display text-base font-semibold text-[#151515]">Institutions by Region (Live Database)</h3>
              <div className="mt-4 space-y-2.5">
                {dash.charts.schoolsByRegion.map((r) => (
                  <div key={r.region} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#424248]">{r.region}</span>
                      <span className="font-mono font-semibold text-[#151515] tabular-nums">{r.count}</span>
                    </div>
                    <div className="h-2 w-full rounded bg-[#E0E0E1]">
                      <div
                        className="h-full rounded bg-[#2B40B6]"
                        style={{width: `${(r.count / maxRegionCount) * 100}%`}}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6">
              <h3 className="font-display text-base font-semibold text-[#151515]">Recent System Activity</h3>
              <div className="mt-4 divide-y divide-[#E0E0E1] text-xs">
                {dash.recentActivities.slice(0, 8).map((a, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <span className="font-semibold text-[#151515]">{String(a.action)}</span>
                      <span className="text-[#5A5A62]"> · {String(a.actor_email || a.actor_role)}</span>
                    </div>
                    <span className="font-mono text-[#5A5A62] shrink-0 tabular-nums">
                      {String(a.created_at).slice(0, 16)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. SCHOOLS, DIRECTORIES, VERIFICATION QUEUE & CSV */}
      {tab === 'schools' && (
        <div className="space-y-6">
          {canManageCatalog && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <form onSubmit={handleCreateSchool} className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-7 space-y-4">
                <h3 className="font-display text-lg font-semibold text-[#151515]">Add New Institution Record</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    required
                    placeholder="CSSPS / Ref Code (e.g. 0010205)"
                    value={newSchool.code}
                    onChange={(e) => setNewSchool({...newSchool, code: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    required
                    placeholder="Institution Full Name"
                    value={newSchool.name}
                    onChange={(e) => setNewSchool({...newSchool, name: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <select
                    aria-label="Directory section"
                    value={newSchool.directory_section}
                    onChange={(e) => {
                      const sec = e.target.value as DirectorySection;
                      setNewSchool({
                        ...newSchool,
                        directory_section: sec,
                        institution_category:
                          sec === 'TVET'
                            ? 'Technical and Vocational Education and Training (TVET)'
                            : sec === 'Technical University'
                              ? 'Technical Universities'
                              : sec === 'STEM'
                                ? 'STEM Schools'
                                : sec === 'Other Institutions'
                                  ? 'Professional Training Institutions'
                                  : 'Senior High Schools (SHS)',
                        institution_type:
                          sec === 'TVET'
                            ? 'Technical Institute'
                            : sec === 'Technical University'
                              ? 'Technical University'
                              : sec === 'STEM'
                                ? 'Dedicated STEM School'
                                : sec === 'Other Institutions'
                                  ? 'Training Institution'
                                  : 'Senior High School',
                      });
                    }}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="SHS">Directory: SHS</option>
                    <option value="TVET">Directory: Pre-Tertiary TVET</option>
                    <option value="Technical University">Directory: Technical University</option>
                    <option value="STEM">Directory: STEM</option>
                    <option value="Other Institutions">Directory: Other Institutions</option>
                  </select>
                  <select
                    aria-label="Institution category"
                    value={newSchool.institution_category}
                    onChange={(e) => setNewSchool({...newSchool, institution_category: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    {availableAdminCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="Institution Type (e.g. Senior High School, Nursing College)"
                    value={newSchool.institution_type}
                    onChange={(e) => setNewSchool({...newSchool, institution_type: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <select
                    aria-label="Region"
                    value={newSchool.region}
                    onChange={(e) => setNewSchool({...newSchool, region: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    {GHANA_16_REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r} Region
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="District / Municipal / Metro"
                    value={newSchool.district}
                    onChange={(e) => setNewSchool({...newSchool, district: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    required
                    placeholder="Town / Locality"
                    value={newSchool.town}
                    onChange={(e) => setNewSchool({...newSchool, town: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <select
                    aria-label="GES category"
                    value={newSchool.category}
                    onChange={(e) => setNewSchool({...newSchool, category: e.target.value as SchoolCategory})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="Unclassified">Unclassified</option>
                    <option value="Category A">Category A</option>
                    <option value="Category B">Category B</option>
                    <option value="Category C">Category C</option>
                    <option value="STEM">STEM</option>
                    <option value="TVET">TVET</option>
                    <option value="Tertiary TVET">Tertiary TVET</option>
                    <option value="Special">Special</option>
                  </select>
                  <select
                    aria-label="Ownership"
                    value={newSchool.school_type}
                    onChange={(e) => setNewSchool({...newSchool, school_type: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="Public">Public</option>
                    <option value="Private">Private</option>
                    <option value="Technical / Vocational">Technical / Vocational</option>
                  </select>
                  <select
                    aria-label="Boarding status"
                    value={newSchool.boarding_status}
                    onChange={(e) => setNewSchool({...newSchool, boarding_status: e.target.value as School['boarding_status']})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="Boarding & Day">Boarding & Day</option>
                    <option value="Boarding">Boarding Only</option>
                    <option value="Day">Day Only</option>
                    <option value="Non-Residential">Non-Residential</option>
                  </select>
                  <select
                    aria-label="STEM classification"
                    value={newSchool.stem_classification}
                    onChange={(e) => setNewSchool({...newSchool, stem_classification: e.target.value as StemClassification})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="">STEM Tag: None</option>
                    <option value="Dedicated STEM School">Dedicated STEM School</option>
                    <option value="Institution with Specialised STEM Facilities / Initiative">
                      Institution with Specialised STEM Facilities / Initiative
                    </option>
                    <option value="SHS with Science & Technology Programme">
                      SHS with Science &amp; Technology Programme
                    </option>
                  </select>
                  <select
                    aria-label="Verification status"
                    value={newSchool.verification_status}
                    onChange={(e) => setNewSchool({...newSchool, verification_status: e.target.value as VerificationStatus})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="Verified">Verification: Verified</option>
                    <option value="Provisional">Verification: Provisional</option>
                    <option value="Unverified">Verification: Unverified</option>
                    <option value="Pending Review">Verification: Pending Review</option>
                  </select>
                  <input
                    placeholder="Official Website (only if confirmed)"
                    value={newSchool.website}
                    onChange={(e) => setNewSchool({...newSchool, website: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Source / Authority Reference (e.g. GES Register)"
                    value={newSchool.source_of_info}
                    onChange={(e) => setNewSchool({...newSchool, source_of_info: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Facilities (only verified facts, optional)"
                    value={newSchool.facilities}
                    onChange={(e) => setNewSchool({...newSchool, facilities: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Admission Requirements (optional)"
                    value={newSchool.admission_requirements}
                    onChange={(e) => setNewSchool({...newSchool, admission_requirements: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Published Fees Summary (only if officially published)"
                    value={newSchool.published_fees}
                    onChange={(e) => setNewSchool({...newSchool, published_fees: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Application Process / Portal Info (optional)"
                    value={newSchool.application_info}
                    onChange={(e) => setNewSchool({...newSchool, application_info: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Physical / Street Address (optional)"
                    value={newSchool.physical_address}
                    onChange={(e) => setNewSchool({...newSchool, physical_address: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                </div>
                <label className="inline-flex items-center gap-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3 py-2 text-xs font-medium text-[#151515] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newSchool.is_featured}
                    onChange={(e) => setNewSchool({...newSchool, is_featured: e.target.checked})}
                  />
                  <span>Feature institution on EduTrust directory &amp; homepage highlights</span>
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3 py-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {sanitizeExternalUrl(newSchool.logo_url, false, true) ? (
                      <img
                        src={apiUrl(sanitizeExternalUrl(newSchool.logo_url, false, true)!)}
                        alt="New institution logo preview"
                        className="h-8 w-8 rounded border border-[#E0E0E1] bg-white object-contain"
                      />
                    ) : null}
                    <span className="text-[#424248] truncate">
                      {newSchool.logo_url ? `Logo: ${newSchool.logo_url}` : 'Optional Institution Logo (PNG, JPG, WEBP)'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {newSchool.logo_url && (
                      <button
                        type="button"
                        onClick={() => setNewSchool((p) => ({...p, logo_url: ''}))}
                        className="text-red-700 hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                    <label className="inline-flex items-center gap-1 rounded-lg border border-[#2B40B6] bg-white px-2.5 py-1 font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer">
                      <Upload className="h-3.5 w-3.5" /> Upload Logo
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp"
                        className="sr-only"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const fd = new FormData();
                          fd.append('file', file);
                          fd.append('category', 'Institution Logo');
                          const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
                          const d = await res.json();
                          if (res.ok && d.url) {
                            setNewSchool((prev) => ({...prev, logo_url: d.url}));
                            flash(true, `Logo uploaded: ${d.original_name}`);
                          } else {
                            flash(false, d.error || 'Logo upload failed.');
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
                {programmes.length > 0 && newSchool.directory_section !== 'TVET' && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#151515]">Link SHS Programmes (Optional)</div>
                    <div className="flex flex-wrap gap-2">
                      {programmes.map((p) => {
                        const checked = newSchool.programme_ids.includes(p.id);
                        return (
                          <label
                            key={p.id}
                            className="inline-flex items-center gap-1.5 rounded border border-[#E0E0E1] bg-[#F2F2F2] px-2 py-1 text-[11px] text-[#151515] cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setNewSchool((prev) => ({
                                  ...prev,
                                  programme_ids: checked
                                    ? prev.programme_ids.filter((x) => x !== p.id)
                                    : [...prev.programme_ids, p.id],
                                }))
                              }
                            />
                            {p.name}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
                <textarea
                  rows={2}
                  placeholder="Factual description (do not guess unconfirmed contact, fee, or category details)..."
                  value={newSchool.description}
                  onChange={(e) => setNewSchool({...newSchool, description: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                >
                  <Plus className="h-4 w-4" /> Save Institution
                </button>
              </form>

              <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-5 space-y-3">
                <h3 className="font-display text-lg font-semibold text-[#151515]">CSV Bulk Import &amp; Export</h3>
                <p className="text-xs text-[#5A5A62] leading-relaxed">
                  Supported columns: <code className="font-mono">code,name,region,district,town,directory_section,institution_category,institution_type,training_programmes,verification_status,source_of_info,website,phone,email,physical_address</code>. Imported rows without an official source remain <strong className="text-[#151515]">Unverified</strong> or <strong className="text-[#151515]">Provisional</strong>.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3 py-1.5 text-xs font-medium text-[#151515] hover:bg-white cursor-pointer">
                    <Upload className="h-3.5 w-3.5 text-[#2B40B6]" /> Load .CSV File
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const text = await file.text();
                        setCsvImportText(text);
                        flash(true, `Loaded CSV file "${file.name}" into importer.`);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const template = [
                        'code,name,directory_section,institution_category,institution_type,region,district,town,school_type,boarding_status,training_programmes,verification_status,source_of_info,website,phone,email,physical_address',
                        'INST-SAMPLE-01,Example Training College,Other Institutions,Nursing and Midwifery Training Institutions,Nursing and Midwifery Training College,Bono,Sunyani Municipal,Sunyani,Public,Boarding & Day,"Registered General Nursing; Midwifery",Provisional,Ministry of Health Register,,,,',
                      ].join('\n');
                      const blob = new Blob([template], {type: 'text/csv;charset=utf-8;'});
                      void saveOrShareBlob(blob, 'edutrust-ghana-institutions-template.csv', 'text/csv;charset=utf-8;');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
                  >
                    <FileDown className="h-3.5 w-3.5 text-[#2B40B6]" /> Download Template
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={csvImportText}
                  onChange={(e) => setCsvImportText(e.target.value)}
                  placeholder="code,name,region,district,town,directory_section,institution_category,institution_type,verification_status,source_of_info&#10;CSSPS-SAV-01,Example SHTS,Savannah,West Gonja,Damongo,SHS,Senior High Schools (SHS),Senior High Technical School,Provisional,GES Register"
                  className="w-full rounded-lg border border-[#E0E0E1] bg-white p-2.5 font-mono text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleImportSchoolsCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" /> Import CSV
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const dl = await authDownload('/api/admin/export/schools.csv', 'edutrust-ghana-institutions.csv');
                      if (!dl.ok) flash(false, dl.error || 'Could not export CSV.');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> Export All Institutions CSV
                  </button>
                </div>
                {csvReport && <p className="text-xs font-medium text-[#0B0B60]">{csvReport}</p>}
                {csvSkippedList.length > 0 && (
                  <div className="max-h-28 overflow-y-auto rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-950 space-y-0.5">
                    {csvSkippedList.map((line, i) => (
                      <div key={i}>{line}</div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Stage 4 Admin Tools: Duplicate Scanner & 23-Category Management */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[#151515]">
                  Directory Governance: Categories ({institutionCategories.length}) &amp; Duplicate Audit
                </h3>
                <p className="text-xs text-[#5A5A62]">
                  Manage official educational categories, inspect coverage gaps, and merge duplicate institutions safely without breaking linked data.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowRegionsOverview((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3 py-1.5 text-xs font-semibold text-[#151515] hover:bg-white cursor-pointer"
                >
                  <Globe className="h-3.5 w-3.5 text-[#2B40B6]" />
                  {showRegionsOverview ? 'Hide 16 Regions' : '16 Ghana Regions Coverage'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCategoryManager((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3 py-1.5 text-xs font-semibold text-[#151515] hover:bg-white cursor-pointer"
                >
                  <Layers className="h-3.5 w-3.5 text-[#2B40B6]" />
                  {showCategoryManager ? 'Hide Category Manager' : `Manage Categories (${institutionCategories.length})`}
                </button>
                <button
                  type="button"
                  onClick={handleScanDuplicates}
                  disabled={scanningDuplicates}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer disabled:opacity-60"
                >
                  <Search className="h-3.5 w-3.5" />
                  {scanningDuplicates ? 'Scanning...' : 'Scan for Duplicates'}
                </button>
              </div>
            </div>

            {showRegionsOverview && (
              <div className="border-t border-[#E0E0E1] pt-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <strong className="text-[#151515]">Active Institutions Across All 16 Administrative Regions of Ghana</strong>
                  {adminRegionFilter !== 'All' && (
                    <button
                      type="button"
                      onClick={() => setAdminRegionFilter('All')}
                      className="text-[#2B40B6] font-semibold hover:underline cursor-pointer"
                    >
                      Reset Region Filter ({adminRegionFilter})
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
                  {GHANA_16_REGIONS.map((reg) => {
                    const cnt = schools.filter((s) => !s.is_archived && s.region === reg).length;
                    const active = adminRegionFilter === reg;
                    return (
                      <button
                        key={reg}
                        type="button"
                        onClick={() => setAdminRegionFilter(active ? 'All' : reg)}
                        className={`rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2B40B6] bg-[#2B40B6] text-white'
                            : 'border-[#E0E0E1] bg-[#F8F9FC] text-[#151515] hover:border-[#2B40B6]'
                        }`}
                      >
                        <div className="truncate font-semibold">{reg}</div>
                        <div className={`font-mono text-[11px] tabular-nums ${active ? 'text-white/90' : 'text-[#5A5A62]'}`}>
                          {cnt} active
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {showCategoryManager && (
              <div className="border-t border-[#E0E0E1] pt-4 space-y-4">
                {isAdmin && (
                  <form onSubmit={handleCreateCategory} className="grid grid-cols-1 gap-2 sm:grid-cols-5 text-xs">
                    <input
                      required
                      placeholder="New Category Name"
                      value={newCategoryForm.name}
                      onChange={(e) => setNewCategoryForm({...newCategoryForm, name: e.target.value})}
                      className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 focus:border-[#2B40B6] focus:outline-none"
                    />
                    <input
                      placeholder="Regulator (e.g. GTEC / CTVET)"
                      value={newCategoryForm.regulator}
                      onChange={(e) => setNewCategoryForm({...newCategoryForm, regulator: e.target.value})}
                      className="rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 focus:border-[#2B40B6] focus:outline-none"
                    />
                    <select
                      aria-label="Default directory section"
                      value={newCategoryForm.default_section}
                      onChange={(e) =>
                        setNewCategoryForm({...newCategoryForm, default_section: e.target.value as DirectorySection})
                      }
                      className="rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 focus:border-[#2B40B6] focus:outline-none"
                    >
                      <option value="SHS">SHS</option>
                      <option value="TVET">TVET</option>
                      <option value="Technical University">Technical University</option>
                      <option value="STEM">STEM</option>
                      <option value="Other Institutions">Other Institutions</option>
                    </select>
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#2B40B6] px-3 py-1.5 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Category
                    </button>
                  </form>
                )}

                {isAdmin && editingCategory && (
                  <form
                    onSubmit={handleUpdateCategory}
                    className="rounded-lg border border-[#2B40B6]/40 bg-[#F8F9FC] p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <strong className="text-[#0B0B60]">Editing Category: {editingCategory.name}</strong>
                      <button
                        type="button"
                        onClick={() => setEditingCategory(null)}
                        className="text-[#5A5A62] hover:text-[#151515] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                      <input
                        required
                        value={editingCategory.name}
                        onChange={(e) => setEditingCategory({...editingCategory, name: e.target.value})}
                        placeholder="Category Name"
                        className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5"
                      />
                      <input
                        value={editingCategory.regulator || ''}
                        onChange={(e) => setEditingCategory({...editingCategory, regulator: e.target.value})}
                        placeholder="Regulator"
                        className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5"
                      />
                      <select
                        value={editingCategory.default_section || 'Other Institutions'}
                        onChange={(e) =>
                          setEditingCategory({...editingCategory, default_section: e.target.value as DirectorySection})
                        }
                        className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5"
                      >
                        <option value="SHS">SHS</option>
                        <option value="TVET">TVET</option>
                        <option value="Technical University">Technical University</option>
                        <option value="STEM">STEM</option>
                        <option value="Other Institutions">Other Institutions</option>
                      </select>
                      <button
                        type="submit"
                        className="rounded-lg bg-[#2B40B6] px-3 py-1.5 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                      >
                        Save Category
                      </button>
                    </div>
                  </form>
                )}

                <div className="overflow-x-auto rounded-lg border border-[#E0E0E1]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E0E0E1] bg-[#F2F2F2] text-[#151515]">
                      <tr>
                        <th className="p-2.5">Category</th>
                        <th className="p-2.5">Regulator</th>
                        <th className="p-2.5 text-right">Listed</th>
                        <th className="p-2.5 text-right">Verified</th>
                        <th className="p-2.5 text-right">Provisional</th>
                        <th className="p-2.5 text-right">Unverified</th>
                        {isAdmin && <th className="p-2.5 text-right">Manage</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E0E0E1]">
                      {institutionCategories.map((cat) => (
                        <tr key={cat.id} className={!cat.is_active ? 'opacity-60 bg-slate-50' : ''}>
                          <td className="p-2.5 font-medium text-[#151515]">{cat.name}</td>
                          <td className="p-2.5 text-[#5A5A62]">{cat.regulator || '—'}</td>
                          <td className="p-2.5 text-right font-mono font-semibold tabular-nums">
                            {Number(cat.institution_count || 0) === 0 ? (
                              <span className="text-amber-700">0 (Gap)</span>
                            ) : (
                              cat.institution_count
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono text-[#059669] tabular-nums">{cat.verified_count || 0}</td>
                          <td className="p-2.5 text-right font-mono text-[#B45309] tabular-nums">{cat.provisional_count || 0}</td>
                          <td className="p-2.5 text-right font-mono text-[#475569] tabular-nums">{cat.unverified_count || 0}</td>
                          {isAdmin && (
                            <td className="p-2.5 text-right space-x-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setEditingCategory(cat)}
                                className="text-[#0B0B60] hover:underline cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleCategoryActive(cat)}
                                className="text-[#2B40B6] hover:underline cursor-pointer"
                              >
                                {cat.is_active ? 'Hide' : 'Activate'}
                              </button>
                              {Number(cat.institution_count || 0) === 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCategory(cat)}
                                  className="text-red-700 hover:underline cursor-pointer"
                                >
                                  Delete
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {showDuplicateScanner && (
              <div className="border-t border-[#E0E0E1] pt-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <strong className="text-[#151515]">
                    Potential Duplicate Clusters Found: {duplicateClusters.length}
                  </strong>
                  <button
                    type="button"
                    onClick={() => setShowDuplicateScanner(false)}
                    className="text-[#5A5A62] hover:text-[#151515] cursor-pointer"
                  >
                    Close Scanner
                  </button>
                </div>
                {duplicateClusters.length === 0 ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                    No active potential duplicate institution records detected in the database.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {duplicateClusters.map((cl) => (
                      <div key={cl.key} className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#151515]">
                            Cluster: {cl.key} ({cl.items.length} records)
                          </span>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleMergeDuplicateCluster(cl.key, cl.items)}
                              className="rounded-lg bg-[#2B40B6] px-3 py-1 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                            >
                              Merge into Selected Primary
                            </button>
                          )}
                        </div>
                        <div className="space-y-1">
                          {cl.items.map((item) => (
                            <label
                              key={item.id}
                              className="flex flex-wrap items-center gap-2 rounded border border-[#E0E0E1] bg-white px-2.5 py-1.5 cursor-pointer"
                            >
                              <input
                                type="radio"
                                name={`dup-${cl.key}`}
                                checked={primaryDupSelection[cl.key] === item.id}
                                onChange={() => setPrimaryDupSelection((prev) => ({...prev, [cl.key]: item.id}))}
                              />
                              <span className="font-mono text-[#2B40B6]">{item.code}</span>
                              <span className="font-semibold text-[#151515]">{item.name}</span>
                              <span className="text-[#5A5A62]">
                                ({item.town}, {item.region} · {item.verification_status})
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Directory Verification Queue & Filter Bar */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[#151515]">Directory &amp; Verification Queue:</span>
                <button
                  type="button"
                  onClick={() => setAdminVerificationFilter('All')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    adminVerificationFilter === 'All' ? 'bg-[#2B40B6] text-white' : 'bg-[#F2F2F2] text-[#151515]'
                  }`}
                >
                  All ({schools.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAdminVerificationFilter('Pending Review')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    adminVerificationFilter === 'Pending Review'
                      ? 'bg-amber-600 text-white'
                      : 'bg-amber-50 text-amber-900 border border-amber-200'
                  }`}
                >
                  Pending Review ({adminVerificationCounts.pending})
                </button>
                <button
                  type="button"
                  onClick={() => setAdminVerificationFilter('Provisional')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    adminVerificationFilter === 'Provisional'
                      ? 'bg-[#2B40B6] text-white'
                      : 'bg-[#F2F2F2] text-[#151515]'
                  }`}
                >
                  Provisional ({adminVerificationCounts.provisional})
                </button>
                <button
                  type="button"
                  onClick={() => setAdminVerificationFilter('Unverified')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    adminVerificationFilter === 'Unverified'
                      ? 'bg-[#2B40B6] text-white'
                      : 'bg-[#F2F2F2] text-[#151515]'
                  }`}
                >
                  Unverified ({adminVerificationCounts.unverified})
                </button>
                <button
                  type="button"
                  onClick={() => setAdminVerificationFilter('Verified')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    adminVerificationFilter === 'Verified' ? 'bg-[#059669] text-white' : 'bg-[#F2F2F2] text-[#151515]'
                  }`}
                >
                  Verified ({adminVerificationCounts.verified})
                </button>
                <button
                  type="button"
                  onClick={() => setAdminVerificationFilter('Archived')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    adminVerificationFilter === 'Archived' ? 'bg-[#151515] text-white' : 'bg-[#F2F2F2] text-[#151515]'
                  }`}
                >
                  Archived ({adminVerificationCounts.archived})
                </button>
                <button
                  type="button"
                  onClick={() => setAdminFeaturedOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    adminFeaturedOnly ? 'bg-[#D4AF37] text-[#151515]' : 'bg-[#F2F2F2] text-[#151515]'
                  }`}
                >
                  <Star className="h-3 w-3" /> Featured Only
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  placeholder="Filter name, code, region, category..."
                  value={adminSchoolSearch}
                  onChange={(e) => setAdminSchoolSearch(e.target.value)}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <select
                  aria-label="Filter by region"
                  value={adminRegionFilter}
                  onChange={(e) => setAdminRegionFilter(e.target.value)}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  {regionOptions.map((r) => (
                    <option key={r} value={r}>
                      {r === 'All' ? 'All 16 Regions' : r}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by directory section"
                  value={adminSectionFilter}
                  onChange={(e) => setAdminSectionFilter(e.target.value as 'All' | DirectorySection)}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">All Sections</option>
                  <option value="SHS">SHS Directory</option>
                  <option value="TVET">Pre-Tertiary TVET</option>
                  <option value="Technical University">Technical Universities</option>
                  <option value="STEM">STEM Directory</option>
                  <option value="Other Institutions">Other Institutions</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[#E0E0E1]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E0E0E1] bg-[#F2F2F2] text-[#151515]">
                  <tr>
                    <th className="p-3">Code / Ref</th>
                    <th className="p-3">Institution &amp; Location</th>
                    <th className="p-3">Section &amp; Category</th>
                    <th className="p-3">Verification &amp; Source</th>
                    {canManageCatalog && <th className="p-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E0E1]">
                  {filteredAdminSchools.map((s) => (
                    <tr
                      key={s.id}
                      className={`hover:bg-[#F2F2F2]/70 ${
                        s.verification_status === 'Pending Review' ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      <td className="p-3 font-mono tabular-nums text-[#2B40B6] whitespace-nowrap">{s.code}</td>
                      <td className="p-3">
                        <div className="flex flex-wrap items-center gap-1.5 font-medium text-[#151515]">
                          <span>{s.name}</span>
                          {Number(s.is_featured) === 1 && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                              <Star className="h-2.5 w-2.5" /> Featured
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#5A5A62]">
                          {s.town}, {s.district} · {s.region}
                        </div>
                      </td>
                      <td className="p-3 text-[#424248]">
                        <div className="font-semibold text-[#0B0B60]">
                          {s.directory_section} · {s.institution_type}
                        </div>
                        <div className="text-[11px] text-[#5A5A62]">
                          {s.institution_category || s.category} · {s.boarding_status}
                          {s.stem_classification ? ` · ${s.stem_classification}` : ''}
                        </div>
                      </td>
                      <td className="p-3">
                        <div
                          className={`font-semibold ${
                            s.is_archived || s.verification_status === 'Archived'
                              ? 'text-red-700'
                              : s.verification_status === 'Verified'
                                ? 'text-[#059669]'
                                : 'text-amber-700'
                          }`}
                        >
                          {s.is_archived ? 'Archived' : s.verification_status}
                          {s.verified_at ? (
                            <span className="ml-1 font-mono text-[10px] font-normal text-[#5A5A62]">
                              ({s.verified_at})
                            </span>
                          ) : null}
                        </div>
                        {s.source_of_info && (
                          <div className="max-w-xs truncate text-[11px] text-[#5A5A62]" title={s.source_of_info}>
                            {s.source_of_info}
                          </div>
                        )}
                      </td>
                      {canManageCatalog && (
                        <td className="p-3 text-right space-x-2.5 whitespace-nowrap">
                          {(s.verification_status === 'Pending Review' ||
                            s.verification_status === 'Provisional' ||
                            s.verification_status === 'Unverified') &&
                            !s.is_archived && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleQuickVerifyStatus(s.id, 'Verified', s.name, s.source_of_info)
                                }
                                className="font-semibold text-[#059669] hover:underline cursor-pointer"
                              >
                                Approve Verified
                              </button>
                            )}
                          {s.verification_status === 'Pending Review' && !s.is_archived && (
                            <button
                              type="button"
                              onClick={() => handleQuickVerifyStatus(s.id, 'Provisional', s.name)}
                              className="font-medium text-[#2B40B6] hover:underline cursor-pointer"
                            >
                              Mark Provisional
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setEditingSchool({
                                ...s,
                                training_programmes_text: Array.isArray(s.training_programmes)
                                  ? s.training_programmes.join(', ')
                                  : '',
                              })
                            }
                            className="inline-flex items-center gap-1 font-medium text-[#2B40B6] hover:text-[#0B0B60] hover:underline cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Edit
                          </button>
                          {!s.is_archived && (
                            <button
                              type="button"
                              onClick={() => handleToggleFeaturedSchool(s)}
                              className={`inline-flex items-center gap-1 font-medium hover:underline cursor-pointer ${
                                Number(s.is_featured) === 1 ? 'text-amber-700' : 'text-[#5A5A62] hover:text-[#0B0B60]'
                              }`}
                            >
                              <Star className="h-3.5 w-3.5" />{' '}
                              {Number(s.is_featured) === 1 ? 'Unfeature' : 'Feature'}
                            </button>
                          )}
                          {isAdmin &&
                            (!s.is_archived ? (
                              <button
                                type="button"
                                onClick={() => handleArchiveSchool(s.id, true)}
                                className="inline-flex items-center gap-1 text-red-700 hover:underline cursor-pointer"
                              >
                                <Archive className="h-3.5 w-3.5" />{' '}
                                {s.verification_status === 'Pending Review' ? 'Reject / Archive' : 'Archive'}
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleArchiveSchool(s.id, false)}
                                  className="inline-flex items-center gap-1 text-emerald-700 hover:underline cursor-pointer"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" /> Restore
                                </button>
                                {confirmPermDeleteSchoolId === s.id ? (
                                  <span className="inline-flex items-center gap-1.5 ml-1">
                                    <button
                                      type="button"
                                      onClick={() => handlePermanentDeleteSchool(s.id)}
                                      className="font-semibold text-red-700 hover:underline cursor-pointer"
                                    >
                                      Confirm Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmPermDeleteSchoolId(null)}
                                      className="text-[#5A5A62] hover:underline cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmPermDeleteSchoolId(s.id)}
                                    className="inline-flex items-center gap-1 text-red-700 hover:underline cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" /> Delete
                                  </button>
                                )}
                              </>
                            ))}
                        </td>
                      )}
                    </tr>
                  ))}
                  {filteredAdminSchools.length === 0 && (
                    <tr>
                      <td colSpan={canManageCatalog ? 5 : 4} className="p-6 text-center text-[#5A5A62]">
                        No institution records match the selected verification or search filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3. CURRICULUM, PROSPECTUSES & CAREER ASSESSMENT TRACKS */}
      {tab === 'curriculum' && canManageCatalog && currData && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
              <h3 className="font-display text-lg font-semibold text-[#151515]">Add Programme to Proposed Prospectus</h3>
              <div className="space-y-3">
                <input
                  placeholder="Programme Name"
                  value={newProg.name}
                  onChange={(e) => setNewProg({...newProg, name: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <select
                  value={newProg.classification}
                  onChange={(e) => setNewProg({...newProg, classification: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Official SHS Programme">Official SHS Programme</option>
                  <option value="Learning Pathway">Learning Pathway</option>
                  <option value="STEM Pathway">STEM Pathway</option>
                  <option value="TVET Pathway">TVET Pathway</option>
                </select>
                <textarea
                  rows={2}
                  placeholder="Programme description..."
                  value={newProg.description}
                  onChange={(e) => setNewProg({...newProg, description: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await authFetch('/api/admin/programmes', {
                        method: 'POST',
                        headers: {'Content-Type': 'application/json'},
                        body: JSON.stringify(newProg),
                      });
                      const d = await res.json();
                      if (!res.ok) return flash(false, d.error || 'Could not save programme.');
                      flash(true, 'Programme added.');
                      setNewProg({name: '', classification: 'Official SHS Programme', description: '', objectives: ''});
                      loadCurriculum();
                      loadDashboard();
                      onRefreshPublicData();
                    } catch {
                      flash(false, 'Network error adding programme.');
                    }
                  }}
                  className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                >
                  Save Programme
                </button>
              </div>

              <div className="border-t border-[#E0E0E1] pt-4 space-y-2">
                <h4 className="font-display text-sm font-semibold text-[#151515]">
                  Upload &amp; Publish Institution Prospectus / Admission Document
                </h4>
                <p className="text-[11px] text-[#5A5A62]">
                  Attach official prospectuses or admission guides for SHS, TVET, Technical Universities, and Tertiary Institutions.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    placeholder="Academic Year (e.g. 2026/2027) *"
                    value={newProsp.academic_year}
                    onChange={(e) => setNewProsp({...newProsp, academic_year: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Version Label (e.g. v1.0) *"
                    value={newProsp.version_label}
                    onChange={(e) => setNewProsp({...newProsp, version_label: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Prospectus / Admission Resource Title *"
                    value={newProsp.title}
                    onChange={(e) => setNewProsp({...newProsp, title: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] sm:col-span-2 focus:border-[#2B40B6] focus:outline-none"
                  />
                  <select
                    aria-label="Target school for prospectus"
                    value={newProsp.school_id}
                    onChange={(e) => {
                      const sid = e.target.value;
                      const matched = schools.find((s) => String(s.id) === sid);
                      setNewProsp({
                        ...newProsp,
                        school_id: sid,
                        region: matched ? matched.region : newProsp.region,
                      });
                    }}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="">National / Tier-Wide Guidance</option>
                    {schools.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.name} ({s.region})
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Educational level"
                    value={newProsp.education_level}
                    onChange={(e) => setNewProsp({...newProsp, education_level: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    {ADMISSION_EDUCATION_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Institution category tier"
                    value={newProsp.institution_tier}
                    onChange={(e) => setNewProsp({...newProsp, institution_tier: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    {PROSPECTUS_TIERS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Requirement scope"
                    value={newProsp.requirement_scope}
                    onChange={(e) => setNewProsp({...newProsp, requirement_scope: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    {PROSPECTUS_REQUIREMENT_SCOPES.map((sc) => (
                      <option key={sc} value={sc}>
                        {sc}
                      </option>
                    ))}
                  </select>
                  <input
                    placeholder="Region (e.g. Greater Accra or National (All Regions))"
                    value={newProsp.region}
                    onChange={(e) => setNewProsp({...newProsp, region: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Reporting Date / Window"
                    value={newProsp.reporting_date}
                    onChange={(e) => setNewProsp({...newProsp, reporting_date: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Application Deadline Info"
                    value={newProsp.application_deadline}
                    onChange={(e) => setNewProsp({...newProsp, application_deadline: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Official Admission Portal URL (https://...)"
                    value={newProsp.official_portal_url}
                    onChange={(e) => setNewProsp({...newProsp, official_portal_url: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Admissions Contact Info (phone, email, office)"
                    value={newProsp.contact_info}
                    onChange={(e) => setNewProsp({...newProsp, contact_info: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Official Source Attribution"
                    value={newProsp.source_attribution}
                    onChange={(e) => setNewProsp({...newProsp, source_attribution: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <select
                    aria-label="Document distribution permission"
                    value={newProsp.distribution_permission}
                    onChange={(e) =>
                      setNewProsp({
                        ...newProsp,
                        distribution_permission: e.target.value as
                          | 'Authorised Download'
                          | 'Admin Verified Upload'
                          | 'Official Link Only',
                      })
                    }
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    {PROSPECTUS_DISTRIBUTION_PERMISSIONS.map((perm) => (
                      <option key={perm} value={perm}>
                        Permission: {perm}
                      </option>
                    ))}
                  </select>
                  <input
                    placeholder="Fees Summary (only if officially published)"
                    value={newProsp.fees_summary}
                    onChange={(e) => setNewProsp({...newProsp, fees_summary: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] sm:col-span-2 focus:border-[#2B40B6] focus:outline-none"
                  />
                  <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                    <input
                      placeholder="Prospectus / Admission PDF URL (/uploads/... or https://...)"
                      value={newProsp.pdf_url}
                      onChange={(e) => setNewProsp({...newProsp, pdf_url: e.target.value})}
                      className="flex-1 min-w-[200px] rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                    />
                    <label className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-2.5 py-2 text-xs font-medium text-[#151515] hover:bg-[#E0E0E1] cursor-pointer">
                      <Upload className="h-3.5 w-3.5" /> Upload PDF
                      <input
                        type="file"
                        accept=".pdf"
                        className="sr-only"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const fd = new FormData();
                          fd.append('file', file);
                          fd.append('category', 'Prospectus PDF');
                          if (newProsp.school_id) fd.append('school_id', newProsp.school_id);
                          const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
                          const d = await res.json();
                          if (res.ok && d.url) {
                            setNewProsp((prev) => ({...prev, pdf_url: d.url}));
                            flash(true, `Prospectus PDF uploaded: ${d.original_name}`);
                          } else {
                            flash(false, d.error || 'PDF upload failed.');
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
                <textarea
                  rows={2}
                  placeholder="Official Admission Requirements (general entry criteria & notes)"
                  value={newProsp.admission_requirements}
                  onChange={(e) => setNewProsp({...newProsp, admission_requirements: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <textarea
                    rows={2}
                    placeholder="Minimum Entry Qualifications (e.g., WASSCE A1–C6 / BECE pass)"
                    value={newProsp.minimum_qualifications}
                    onChange={(e) => setNewProsp({...newProsp, minimum_qualifications: e.target.value})}
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    placeholder="Required Subjects (Core & Electives)"
                    value={newProsp.required_subjects}
                    onChange={(e) => setNewProsp({...newProsp, required_subjects: e.target.value})}
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                </div>
                <textarea
                  rows={2}
                  placeholder="Application & Enrolment Procedure"
                  value={newProsp.application_procedure}
                  onChange={(e) => setNewProsp({...newProsp, application_procedure: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <textarea
                  rows={2}
                  placeholder="Required Admission Documents (one per line)"
                  value={newProsp.documents_text}
                  onChange={(e) => setNewProsp({...newProsp, documents_text: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <textarea
                    rows={2}
                    placeholder="Boarding / Hostel Items (one per line, optional)"
                    value={newProsp.boarding_items_text}
                    onChange={(e) => setNewProsp({...newProsp, boarding_items_text: e.target.value})}
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    placeholder="Day / Non-Residential Items (one per line, optional)"
                    value={newProsp.day_items_text}
                    onChange={(e) => setNewProsp({...newProsp, day_items_text: e.target.value})}
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                </div>
                <textarea
                  rows={2}
                  placeholder="Uniform & reporting notes (optional)"
                  value={newProsp.uniform_notes}
                  onChange={(e) => setNewProsp({...newProsp, uniform_notes: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-4 text-xs text-[#424248]">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newProsp.copyright_confirmed}
                      onChange={(e) => setNewProsp({...newProsp, copyright_confirmed: e.target.checked})}
                      className="rounded border-[#E0E0E1]"
                    />
                    <span>Copyright &amp; distribution permission verified (Ghana Act 690)</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newProsp.is_featured}
                      onChange={(e) => setNewProsp({...newProsp, is_featured: e.target.checked})}
                      className="rounded border-[#E0E0E1]"
                    />
                    <span>Highlight as Featured Admission Guide</span>
                  </label>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const boardingArr = newProsp.boarding_items_text
                        .split(/\r?\n/)
                        .map((s) => s.trim())
                        .filter(Boolean);
                      const dayArr = newProsp.day_items_text
                        .split(/\r?\n/)
                        .map((s) => s.trim())
                        .filter(Boolean);
                      const payload = {
                        ...newProsp,
                        items: {
                          ...(boardingArr.length > 0 ? {boarding: boardingArr} : {}),
                          ...(dayArr.length > 0 ? {day: dayArr} : {}),
                        },
                      };
                      const res = await authFetch('/api/admin/prospectuses', {
                        method: 'POST',
                        headers: {'Content-Type': 'application/json'},
                        body: JSON.stringify(payload),
                      });
                      const d = await res.json();
                      if (!res.ok) return flash(false, d.error || 'Could not publish prospectus.');
                      flash(true, 'Prospectus & admission guide published.');
                      setNewProsp({
                        academic_year: '2026/2027',
                        title: '',
                        version_label: 'v1.0',
                        school_id: '',
                        institution_tier: PROSPECTUS_TIERS[0],
                        education_level: ADMISSION_EDUCATION_LEVELS[0],
                        requirement_scope: PROSPECTUS_REQUIREMENT_SCOPES[0],
                        region: 'National (All Regions)',
                        reporting_date: '',
                        orientation_info: '',
                        uniform_notes: '',
                        rules_notes: '',
                        admission_requirements: '',
                        minimum_qualifications: '',
                        required_subjects: '',
                        application_procedure: '',
                        application_deadline: '',
                        official_portal_url: '',
                        contact_info: '',
                        source_attribution: '',
                        pdf_url: '',
                        distribution_permission: PROSPECTUS_DISTRIBUTION_PERMISSIONS[0],
                        copyright_confirmed: true,
                        is_featured: false,
                        fees_summary: '',
                        documents_text: '',
                        boarding_items_text: '',
                        day_items_text: '',
                      });
                      loadCurriculum();
                      loadDashboard();
                      onRefreshPublicData();
                    } catch {
                      flash(false, 'Network error publishing prospectus.');
                    }
                  }}
                  className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                >
                  Publish Prospectus
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
              <h3 className="font-display text-lg font-semibold text-[#151515]">Eligibility Guidance Rules & Subjects</h3>
              <div className="space-y-2">
                {currData.rules.map((r) => {
                  const rid = Number(r.id);
                  return (
                    <div key={String(r.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-[#151515]">{String(r.rule_name)}</div>
                        <div className="text-[#5A5A62]">{String(r.notes)}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[#5A5A62]">Max Agg:</span>
                        <input
                          type="number"
                          min={6}
                          max={54}
                          value={ruleDrafts[rid] ?? String(r.max_aggregate_guidance)}
                          onChange={(e) => setRuleDrafts({...ruleDrafts, [rid]: e.target.value})}
                          className="w-16 rounded border border-[#E0E0E1] bg-white px-2 py-1 font-mono text-xs text-[#2B40B6] tabular-nums focus:border-[#2B40B6] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await authFetch(`/api/admin/eligibility-rules/${rid}`, {
                                method: 'PUT',
                                headers: {'Content-Type': 'application/json'},
                                body: JSON.stringify({max_aggregate_guidance: Number(ruleDrafts[rid])}),
                              });
                              const d = await res.json();
                              if (!res.ok) return flash(false, d.error || 'Could not update rule.');
                              flash(true, `Updated rule ${String(r.rule_name)}.`);
                              loadCurriculum();
                            } catch {
                              flash(false, 'Network error updating rule.');
                            }
                          }}
                          className="rounded border border-[#2B40B6] bg-white px-2 py-1 font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-[#E0E0E1] pt-4">
                <h4 className="font-display text-sm font-semibold text-[#151515]">Add Subject</h4>
                <div className="mt-2 flex flex-wrap gap-2">
                  <input
                    placeholder="Code (e.g. ELEC-BIO)"
                    value={newSubj.code}
                    onChange={(e) => setNewSubj({...newSubj, code: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Subject Name"
                    value={newSubj.name}
                    onChange={(e) => setNewSubj({...newSubj, name: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <select
                    value={newSubj.subject_type}
                    onChange={(e) => setNewSubj({...newSubj, subject_type: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="Elective">Elective</option>
                    <option value="Core">Core</option>
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await authFetch('/api/admin/subjects', {
                          method: 'POST',
                          headers: {'Content-Type': 'application/json'},
                          body: JSON.stringify(newSubj),
                        });
                        const d = await res.json();
                        if (!res.ok) return flash(false, d.error || 'Could not add subject.');
                        flash(true, 'Subject created.');
                        setNewSubj({code: '', name: '', subject_type: 'Elective', category: 'General'});
                        loadCurriculum();
                        loadDashboard();
                        onRefreshPublicData();
                      } catch {
                        flash(false, 'Network error creating subject.');
                      }
                    }}
                    className="rounded-lg bg-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                  >
                    Add Subject
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Edit Prospectus Modal */}
          {editingProsp && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const docsArr = editingProsp.documents_text
                      .split(/\r?\n/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    const boardingArr = editingProsp.boarding_items_text
                      .split(/\r?\n/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    const dayArr = editingProsp.day_items_text
                      .split(/\r?\n/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    const restItems = {...(editingProsp.items || {})};
                    delete (restItems as Record<string, unknown>).categorized;
                    const res = await authFetch(`/api/admin/prospectuses/${editingProsp.id}`, {
                      method: 'PUT',
                      headers: {'Content-Type': 'application/json'},
                      body: JSON.stringify({
                        school_id: editingProsp.school_id ? Number(editingProsp.school_id) : null,
                        institution_tier: editingProsp.institution_tier,
                        education_level: editingProsp.education_level,
                        requirement_scope: editingProsp.requirement_scope,
                        region: editingProsp.region,
                        academic_year: editingProsp.academic_year,
                        title: editingProsp.title,
                        version_label: editingProsp.version_label,
                        status: editingProsp.status,
                        reporting_date: editingProsp.reporting_date,
                        orientation_info: editingProsp.orientation_info,
                        uniform_notes: editingProsp.uniform_notes,
                        rules_notes: editingProsp.rules_notes,
                        admission_requirements: editingProsp.admission_requirements,
                        minimum_qualifications: editingProsp.minimum_qualifications,
                        required_subjects: editingProsp.required_subjects,
                        application_procedure: editingProsp.application_procedure,
                        application_deadline: editingProsp.application_deadline,
                        official_portal_url: editingProsp.official_portal_url,
                        contact_info: editingProsp.contact_info,
                        source_attribution: editingProsp.source_attribution,
                        pdf_url: editingProsp.pdf_url,
                        distribution_permission: editingProsp.distribution_permission,
                        copyright_confirmed: editingProsp.copyright_confirmed,
                        is_featured: editingProsp.is_featured,
                        fees_summary: editingProsp.fees_summary,
                        documents: docsArr,
                        items: {
                          ...restItems,
                          boarding: boardingArr,
                          day: dayArr,
                        },
                      }),
                    });
                    const d = await res.json();
                    if (!res.ok) return flash(false, d.error || 'Could not update prospectus.');
                    flash(true, `Updated "${editingProsp.title}".`);
                    setEditingProsp(null);
                    loadCurriculum();
                    loadDashboard();
                    onRefreshPublicData();
                  } catch {
                    flash(false, 'Network error updating prospectus.');
                  }
                }}
                className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-3 shadow-xl"
              >
                <div className="flex items-center justify-between border-b border-[#E0E0E1] pb-3">
                  <div>
                    <h4 className="font-display text-base font-bold text-[#151515]">
                      Edit Prospectus &amp; Admission Resource
                    </h4>
                    <p className="text-[11px] text-[#5A5A62]">
                      Update admission requirements, official document PDFs, deadlines, permissions, and checklists.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingProsp(null)}
                    aria-label="Close modal"
                    className="rounded-lg p-1.5 text-[#5A5A62] hover:bg-[#F2F2F2] hover:text-[#151515] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                  <input
                    required
                    placeholder="Title *"
                    value={editingProsp.title}
                    onChange={(e) => setEditingProsp({...editingProsp, title: e.target.value})}
                    className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <input
                    required
                    placeholder="Academic Year *"
                    value={editingProsp.academic_year}
                    onChange={(e) => setEditingProsp({...editingProsp, academic_year: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <input
                    required
                    placeholder="Version Label *"
                    value={editingProsp.version_label}
                    onChange={(e) => setEditingProsp({...editingProsp, version_label: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <select
                    aria-label="Edit target school"
                    value={editingProsp.school_id}
                    onChange={(e) => setEditingProsp({...editingProsp, school_id: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    <option value="">National / Tier-Wide Guidance</option>
                    {schools.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.name} ({s.region})
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Edit educational level"
                    value={editingProsp.education_level}
                    onChange={(e) => setEditingProsp({...editingProsp, education_level: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    {ADMISSION_EDUCATION_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Edit institution tier"
                    value={editingProsp.institution_tier}
                    onChange={(e) => setEditingProsp({...editingProsp, institution_tier: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    {PROSPECTUS_TIERS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Edit requirement scope"
                    value={editingProsp.requirement_scope}
                    onChange={(e) => setEditingProsp({...editingProsp, requirement_scope: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    {PROSPECTUS_REQUIREMENT_SCOPES.map((sc) => (
                      <option key={sc} value={sc}>
                        {sc}
                      </option>
                    ))}
                  </select>
                  <input
                    placeholder="Region"
                    value={editingProsp.region}
                    onChange={(e) => setEditingProsp({...editingProsp, region: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <select
                    aria-label="Edit distribution permission"
                    value={editingProsp.distribution_permission}
                    onChange={(e) =>
                      setEditingProsp({
                        ...editingProsp,
                        distribution_permission: e.target.value as
                          | 'Authorised Download'
                          | 'Admin Verified Upload'
                          | 'Official Link Only',
                      })
                    }
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    {PROSPECTUS_DISTRIBUTION_PERMISSIONS.map((perm) => (
                      <option key={perm} value={perm}>
                        Permission: {perm}
                      </option>
                    ))}
                  </select>
                  <input
                    placeholder="Official Portal URL (https://...)"
                    value={editingProsp.official_portal_url}
                    onChange={(e) => setEditingProsp({...editingProsp, official_portal_url: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <input
                    placeholder="Admissions Contact Info"
                    value={editingProsp.contact_info}
                    onChange={(e) => setEditingProsp({...editingProsp, contact_info: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <input
                    placeholder="Verified Source Attribution"
                    value={editingProsp.source_attribution}
                    onChange={(e) => setEditingProsp({...editingProsp, source_attribution: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <input
                    placeholder="Application Deadline Info"
                    value={editingProsp.application_deadline}
                    onChange={(e) => setEditingProsp({...editingProsp, application_deadline: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <input
                    placeholder="Reporting Date Window"
                    value={editingProsp.reporting_date}
                    onChange={(e) => setEditingProsp({...editingProsp, reporting_date: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515] sm:col-span-2"
                  />
                  <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                    <input
                      placeholder="Official Prospectus PDF URL (/uploads/... or https://...)"
                      value={editingProsp.pdf_url}
                      onChange={(e) => setEditingProsp({...editingProsp, pdf_url: e.target.value})}
                      className="flex-1 min-w-[180px] rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                    />
                    <label className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-2.5 py-2 font-medium text-[#151515] hover:bg-[#E0E0E1] cursor-pointer">
                      <Upload className="h-3.5 w-3.5" /> Upload PDF
                      <input
                        type="file"
                        accept=".pdf"
                        className="sr-only"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const fd = new FormData();
                          fd.append('file', file);
                          fd.append('category', 'Prospectus PDF');
                          if (editingProsp.school_id) fd.append('school_id', editingProsp.school_id);
                          const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
                          const d = await res.json();
                          if (res.ok && d.url) {
                            setEditingProsp((prev) => (prev ? {...prev, pdf_url: d.url} : prev));
                            flash(true, `Uploaded Prospectus PDF: ${d.original_name}`);
                          } else {
                            flash(false, d.error || 'PDF upload failed.');
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>

                <textarea
                  rows={2}
                  placeholder="Official Admission Requirements"
                  value={editingProsp.admission_requirements}
                  onChange={(e) => setEditingProsp({...editingProsp, admission_requirements: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <textarea
                    rows={2}
                    placeholder="Minimum Entry Qualifications"
                    value={editingProsp.minimum_qualifications}
                    onChange={(e) => setEditingProsp({...editingProsp, minimum_qualifications: e.target.value})}
                    className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                  />
                  <textarea
                    rows={2}
                    placeholder="Required Subjects"
                    value={editingProsp.required_subjects}
                    onChange={(e) => setEditingProsp({...editingProsp, required_subjects: e.target.value})}
                    className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                  />
                </div>
                <textarea
                  rows={2}
                  placeholder="Application Procedure"
                  value={editingProsp.application_procedure}
                  onChange={(e) => setEditingProsp({...editingProsp, application_procedure: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />
                <textarea
                  rows={3}
                  placeholder="Required Admission Documents (one per line)"
                  value={editingProsp.documents_text}
                  onChange={(e) => setEditingProsp({...editingProsp, documents_text: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />
                <input
                  placeholder="Fees Summary (verified only)"
                  value={editingProsp.fees_summary}
                  onChange={(e) => setEditingProsp({...editingProsp, fees_summary: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />
                <textarea
                  rows={2}
                  placeholder="Uniform / Dress & Preparation Rules Notes"
                  value={editingProsp.uniform_notes}
                  onChange={(e) => setEditingProsp({...editingProsp, uniform_notes: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#151515]">
                      Boarding / Hostel Checklist Items (one per line)
                    </label>
                    <textarea
                      rows={4}
                      placeholder="Trunk or travelling bag&#10;Mattress (standard size)&#10;Bed sheets and pillowcases"
                      value={editingProsp.boarding_items_text}
                      onChange={(e) => setEditingProsp({...editingProsp, boarding_items_text: e.target.value})}
                      className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#151515]">
                      Day / Non-Residential Checklist Items (one per line)
                    </label>
                    <textarea
                      rows={4}
                      placeholder="School uniform & shoes&#10;Exercise books & stationery kit&#10;Water bottle"
                      value={editingProsp.day_items_text}
                      onChange={(e) => setEditingProsp({...editingProsp, day_items_text: e.target.value})}
                      className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-[#424248]">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingProsp.copyright_confirmed}
                      onChange={(e) => setEditingProsp({...editingProsp, copyright_confirmed: e.target.checked})}
                      className="rounded border-[#E0E0E1]"
                    />
                    <span>Copyright &amp; distribution permission verified</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingProsp.is_featured}
                      onChange={(e) => setEditingProsp({...editingProsp, is_featured: e.target.checked})}
                      className="rounded border-[#E0E0E1]"
                    />
                    <span>Featured in Admission Centre</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E0E0E1] pt-3">
                  <button
                    type="button"
                    onClick={() => setEditingProsp(null)}
                    className="rounded-lg border border-[#E0E0E1] px-3.5 py-2 text-xs font-semibold text-[#424248] hover:bg-[#F2F2F2] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                  >
                    Save Prospectus Changes
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Prospectuses Versions Management */}
          {currData.prospectuses && currData.prospectuses.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
                <h4 className="font-display text-sm font-semibold text-[#151515]">
                  Published &amp; Archived Prospectuses ({currData.prospectuses.length})
                </h4>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="search"
                    placeholder="Filter prospectuses..."
                    value={prospAdminSearch}
                    onChange={(e) => setProspAdminSearch(e.target.value)}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <select
                    aria-label="Filter admin prospectuses by level"
                    value={prospAdminLevelFilter}
                    onChange={(e) => setProspAdminLevelFilter(e.target.value)}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="All">All Levels</option>
                    {ADMISSION_EDUCATION_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                  <tr>
                    <th className="p-3">Year &amp; Level</th>
                    <th className="p-3">Title &amp; Version</th>
                    <th className="p-3">Institution / Region</th>
                    <th className="p-3">Document &amp; Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E0E1]">
                  {currData.prospectuses
                    .filter((raw) => {
                      const p = raw as unknown as ProspectusRecord;
                      if (
                        prospAdminLevelFilter !== 'All' &&
                        (p.education_level || '') !== prospAdminLevelFilter
                      ) {
                        return false;
                      }
                      if (prospAdminSearch.trim()) {
                        const q = prospAdminSearch.trim().toLowerCase();
                        return `${p.title} ${p.school_name || ''} ${p.institution_tier || ''} ${p.region || ''}`
                          .toLowerCase()
                          .includes(q);
                      }
                      return true;
                    })
                    .map((raw) => {
                    const p = raw as unknown as ProspectusRecord;
                    const isPublished = p.status === 'Published';
                    const safePdf = sanitizeExternalUrl(p.pdf_url, false, true);
                    return (
                      <tr key={p.id} className="hover:bg-[#F2F2F2]/60">
                        <td className="p-3">
                          <div className="font-mono text-[#2B40B6] tabular-nums">{p.academic_year}</div>
                          <div className="text-[11px] text-[#5A5A62]">
                            {p.education_level || p.institution_tier || 'SHS'}
                          </div>
                        </td>
                        <td className="p-3 font-medium text-[#151515]">
                          <div>
                            {p.title} <span className="text-[#5A5A62]">({p.version_label})</span>
                          </div>
                          <div className="text-[11px] text-[#5A5A62]">
                            {p.requirement_scope || 'General Recommended Guidance'}
                            {p.is_featured ? ' · Featured' : ''}
                          </div>
                        </td>
                        <td className="p-3 text-[#424248]">
                          <div>{p.school_name || 'National / Tier Guidance'}</div>
                          <div className="text-[11px] text-[#5A5A62]">{p.school_region || p.region || 'National (All Regions)'}</div>
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-[#151515]">{p.status}</div>
                          {safePdf ? (
                            <a
                              href={apiUrl(safePdf.startsWith('/uploads/') ? `/api/public/prospectuses/${p.id}/file?disposition=inline` : safePdf)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] text-[#2B40B6] hover:underline"
                            >
                              PDF Attached ({p.distribution_permission || 'Authorised Download'})
                            </a>
                          ) : (
                            <span className="text-[11px] text-[#5A5A62]">No PDF uploaded</span>
                          )}
                        </td>
                        <td className="p-3 text-right space-x-2.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              const rawItems = (p.items as Record<string, unknown>) || {};
                              let boardingList = Array.isArray(rawItems.boarding)
                                ? rawItems.boarding.map((x) => String(x))
                                : [];
                              let dayList = Array.isArray(rawItems.day)
                                ? rawItems.day.map((x) => String(x))
                                : [];
                              if (
                                boardingList.length === 0 &&
                                dayList.length === 0 &&
                                Array.isArray((rawItems as {categorized?: Array<{mode?: string; items?: unknown[]}>}).categorized)
                              ) {
                                const cats = (rawItems as {categorized: Array<{mode?: string; items?: unknown[]}>}).categorized;
                                boardingList = cats
                                  .filter((g) => g.mode === 'Boarding' || g.mode === 'Both')
                                  .flatMap((g) => (Array.isArray(g.items) ? g.items.map((i) => String(i)) : []));
                                dayList = cats
                                  .filter((g) => g.mode === 'Day' || g.mode === 'Both')
                                  .flatMap((g) => (Array.isArray(g.items) ? g.items.map((i) => String(i)) : []));
                              }
                              setEditingProsp({
                                id: p.id,
                                school_id: p.school_id ? String(p.school_id) : '',
                                institution_tier: p.institution_tier || 'SHS',
                                education_level: p.education_level || ADMISSION_EDUCATION_LEVELS[0],
                                requirement_scope: p.requirement_scope || 'General Recommended Guidance',
                                region: p.region || 'National (All Regions)',
                                academic_year: p.academic_year,
                                title: p.title,
                                version_label: p.version_label,
                                status: p.status,
                                reporting_date: p.reporting_date || '',
                                orientation_info: p.orientation_info || '',
                                uniform_notes: p.uniform_notes || '',
                                rules_notes: p.rules_notes || '',
                                admission_requirements: p.admission_requirements || '',
                                minimum_qualifications: p.minimum_qualifications || '',
                                required_subjects: p.required_subjects || '',
                                application_procedure: p.application_procedure || '',
                                application_deadline: p.application_deadline || '',
                                official_portal_url: p.official_portal_url || '',
                                contact_info: p.contact_info || '',
                                source_attribution: p.source_attribution || '',
                                pdf_url: p.pdf_url || '',
                                distribution_permission: p.distribution_permission || 'Authorised Download',
                                copyright_confirmed: p.copyright_confirmed !== 0,
                                is_featured: Boolean(p.is_featured),
                                fees_summary: p.fees_summary || '',
                                documents_text: Array.isArray(p.documents) ? p.documents.join('\n') : '',
                                boarding_items_text: boardingList.join('\n'),
                                day_items_text: dayList.join('\n'),
                                items: rawItems,
                              });
                            }}
                            className="inline-flex items-center gap-1 font-medium text-[#0B0B60] hover:underline cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const nextStatus = isPublished ? 'Archived' : 'Published';
                                const res = await authFetch(`/api/admin/prospectuses/${p.id}/status`, {
                                  method: 'PATCH',
                                  headers: {'Content-Type': 'application/json'},
                                  body: JSON.stringify({status: nextStatus}),
                                });
                                const d = await res.json();
                                if (!res.ok) return flash(false, d.error || 'Failed to toggle prospectus status.');
                                flash(true, `Prospectus marked ${nextStatus}.`);
                                loadCurriculum();
                                onRefreshPublicData();
                              } catch {
                                flash(false, 'Network error updating prospectus.');
                              }
                            }}
                            className="font-medium text-[#2B40B6] hover:text-[#0B0B60] hover:underline cursor-pointer"
                          >
                            {isPublished ? 'Archive' : 'Publish'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await authFetch(`/api/admin/prospectuses/${p.id}`, {method: 'DELETE'});
                                if (!res.ok) return flash(false, 'Failed to delete prospectus.');
                                flash(true, 'Prospectus deleted.');
                                loadCurriculum();
                                loadDashboard();
                                onRefreshPublicData();
                              } catch {
                                flash(false, 'Network error deleting prospectus.');
                              }
                            }}
                            className="text-red-700 hover:underline cursor-pointer"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* BECE & WASSCE Official Timetables & Verified Sitting Dates */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-base font-semibold text-[#151515]">
                  BECE &amp; WASSCE Exam Timetables &amp; Verified Countdown Dates ({examSchedules.length})
                </h4>
                <p className="mt-0.5 text-xs text-[#5A5A62]">
                  Publish official WAEC dates, timetable PDFs, and paper schedules once confirmed on www.waecgh.org. Verified start dates automatically activate the candidate countdown.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[#E0E0E1]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E0E0E1] bg-[#F2F2F2] text-[#5A5A62]">
                  <tr>
                    <th className="p-3">Exam &amp; Track</th>
                    <th className="p-3">Sitting &amp; Year</th>
                    <th className="p-3">Status &amp; Verified Dates</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E0E1]">
                  {examSchedules.map((es) => (
                    <tr key={es.id} className="hover:bg-[#F2F2F2]/60">
                      <td className="p-3 font-semibold text-[#0B0B60]">
                        {es.exam_type} · {es.candidate_category}
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-[#151515]">{es.sitting_label}</div>
                        <div className="text-[11px] text-[#5A5A62]">{es.academic_year}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-[#151515]">{es.timetable_status}</div>
                        <div className="text-[11px] text-[#5A5A62]">
                          {es.is_date_verified === 1 && es.start_date
                            ? `Verified: ${es.start_date}${es.end_date ? ` → ${es.end_date}` : ''} (${es.papers?.length || 0} papers)`
                            : 'Awaiting verified WAEC date'}
                          {es.issuing_authority ? ` · Authority: ${es.issuing_authority}` : ''}
                          {es.published_at ? ` · Published: ${es.published_at}` : ''}
                        </div>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingExamSched({
                              id: es.id,
                              exam_type: es.exam_type,
                              candidate_category: es.candidate_category,
                              sitting_label: es.sitting_label,
                              academic_year: es.academic_year,
                              start_date: es.start_date || '',
                              end_date: es.end_date || '',
                              is_date_verified: es.is_date_verified === 1,
                              timetable_status: es.timetable_status || 'Awaiting Official WAEC Release',
                              timetable_pdf_url: es.timetable_pdf_url || '',
                              official_source_url: es.official_source_url || 'https://www.waecgh.org',
                              registration_window: es.registration_window || '',
                              registration_guidance: es.registration_guidance || '',
                              issuing_authority: es.issuing_authority || 'WAEC Ghana',
                              published_at: es.published_at || es.updated_at?.slice(0, 10) || '',
                              source_attribution: es.source_attribution || 'WAEC Ghana (Official Portal)',
                              papers_text: (es.papers || [])
                                .map(
                                  (p) =>
                                    `${p.date || ''} | ${p.time || ''} | ${p.paper_code || ''} | ${p.subject || ''} | ${p.duration || ''}`
                                )
                                .join('\n'),
                            })
                          }
                          className="font-medium text-[#2B40B6] hover:underline cursor-pointer"
                        >
                          Edit Schedule
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {editingExamSched && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const parsedPapers = editingExamSched.papers_text
                      .split(/\r?\n/)
                      .map((line) => line.trim())
                      .filter(Boolean)
                      .map((line) => {
                        const [date = '', time = '', paper_code = '', subject = '', duration = ''] = line
                          .split('|')
                          .map((part) => part.trim());
                        return {date, time, paper_code, subject, duration};
                      })
                      .filter((p) => p.subject);

                    const res = await authFetch(`/api/admin/exam-schedules/${editingExamSched.id}`, {
                      method: 'PUT',
                      headers: {'Content-Type': 'application/json'},
                      body: JSON.stringify({
                        sitting_label: editingExamSched.sitting_label,
                        academic_year: editingExamSched.academic_year,
                        start_date: editingExamSched.start_date,
                        end_date: editingExamSched.end_date,
                        is_date_verified: editingExamSched.is_date_verified,
                        timetable_status: editingExamSched.timetable_status,
                        timetable_pdf_url: editingExamSched.timetable_pdf_url,
                        official_source_url: editingExamSched.official_source_url,
                        registration_window: editingExamSched.registration_window,
                        registration_guidance: editingExamSched.registration_guidance,
                        issuing_authority: editingExamSched.issuing_authority,
                        published_at: editingExamSched.published_at,
                        source_attribution: editingExamSched.source_attribution,
                        papers: parsedPapers,
                      }),
                    });
                    const d = await res.json();
                    if (!res.ok) return flash(false, d.error || 'Could not update exam schedule.');
                    flash(true, `Updated ${editingExamSched.sitting_label}.`);
                    setEditingExamSched(null);
                    loadCurriculum();
                    onRefreshPublicData();
                  } catch {
                    flash(false, 'Network error updating exam schedule.');
                  }
                }}
                className="rounded-xl border border-[#2B40B6]/30 bg-[#F2F2F2] p-4 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <h5 className="font-display text-sm font-bold text-[#0B0B60]">
                    Edit {editingExamSched.exam_type} ({editingExamSched.candidate_category}) Schedule
                  </h5>
                  <button
                    type="button"
                    onClick={() => setEditingExamSched(null)}
                    className="rounded px-2 py-1 text-[#5A5A62] hover:bg-white cursor-pointer"
                  >
                    Close
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    required
                    placeholder="Sitting Label"
                    value={editingExamSched.sitting_label}
                    onChange={(e) =>
                      setEditingExamSched({...editingExamSched, sitting_label: e.target.value})
                    }
                    className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                  <input
                    required
                    placeholder="Academic Year"
                    value={editingExamSched.academic_year}
                    onChange={(e) =>
                      setEditingExamSched({...editingExamSched, academic_year: e.target.value})
                    }
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                  <input
                    type="date"
                    aria-label="Verified start date"
                    value={editingExamSched.start_date}
                    onChange={(e) =>
                      setEditingExamSched({...editingExamSched, start_date: e.target.value})
                    }
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                  <input
                    type="date"
                    aria-label="Verified end date"
                    value={editingExamSched.end_date}
                    onChange={(e) =>
                      setEditingExamSched({...editingExamSched, end_date: e.target.value})
                    }
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                  <label className="flex items-center gap-2 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingExamSched.is_date_verified}
                      onChange={(e) =>
                        setEditingExamSched({
                          ...editingExamSched,
                          is_date_verified: e.target.checked,
                        })
                      }
                    />
                    <span>Official WAEC Date Verified (Show Countdown)</span>
                  </label>
                  <input
                    placeholder="Timetable Status (e.g., Official WAEC Timetable Published)"
                    value={editingExamSched.timetable_status}
                    onChange={(e) =>
                      setEditingExamSched({...editingExamSched, timetable_status: e.target.value})
                    }
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                  <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                    <input
                      placeholder="Timetable PDF URL (/uploads/... or https://...)"
                      value={editingExamSched.timetable_pdf_url}
                      onChange={(e) =>
                        setEditingExamSched({...editingExamSched, timetable_pdf_url: e.target.value})
                      }
                      className="flex-1 min-w-[160px] rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                    />
                    <label className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-2 font-medium text-[#151515] hover:bg-[#E0E0E1] cursor-pointer">
                      <Upload className="h-3.5 w-3.5" /> Upload PDF
                      <input
                        type="file"
                        accept=".pdf"
                        className="sr-only"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const fd = new FormData();
                          fd.append('file', file);
                          fd.append('category', 'Exam Timetable PDF');
                          const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
                          const d = await res.json();
                          if (res.ok && d.url) {
                            setEditingExamSched((prev) => (prev ? {...prev, timetable_pdf_url: d.url} : prev));
                            flash(true, `Uploaded Exam Timetable PDF: ${d.original_name}`);
                          } else {
                            flash(false, d.error || 'Timetable PDF upload failed.');
                          }
                        }}
                      />
                    </label>
                  </div>
                  <input
                    placeholder="Official WAEC Portal URL"
                    value={editingExamSched.official_source_url}
                    onChange={(e) =>
                      setEditingExamSched({...editingExamSched, official_source_url: e.target.value})
                    }
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                  <input
                    placeholder="Registration Window Note"
                    value={editingExamSched.registration_window}
                    onChange={(e) =>
                      setEditingExamSched({...editingExamSched, registration_window: e.target.value})
                    }
                    className="sm:col-span-3 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                  <input
                    placeholder="Issuing Authority (e.g. WAEC Ghana)"
                    value={editingExamSched.issuing_authority}
                    onChange={(e) =>
                      setEditingExamSched({...editingExamSched, issuing_authority: e.target.value})
                    }
                    className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                  <input
                    type="date"
                    aria-label="Publication date"
                    value={editingExamSched.published_at}
                    onChange={(e) =>
                      setEditingExamSched({...editingExamSched, published_at: e.target.value})
                    }
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                  <textarea
                    rows={3}
                    placeholder="Timetable Papers (one per line: YYYY-MM-DD | Time | Paper Code | Subject | Duration)"
                    value={editingExamSched.papers_text}
                    onChange={(e) =>
                      setEditingExamSched({...editingExamSched, papers_text: e.target.value})
                    }
                    className="sm:col-span-3 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 font-mono text-[11px] text-[#151515]"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingExamSched(null)}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 font-semibold text-[#151515] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#2B40B6] px-4 py-1.5 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                  >
                    Save Exam Schedule
                  </button>
                </div>
              </form>
            )}

            {/* BECE & WASSCE Official Links & Guidance Management */}
            <div className="rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h5 className="font-display text-sm font-bold text-[#0B0B60]">
                    BECE &amp; WASSCE Official Portal Links &amp; Guidance Notes
                  </h5>
                  <p className="text-[11px] text-[#5A5A62]">
                    Manage official WAEC/CSSPS URLs and candidate notices displayed in the BECE &amp; WASSCE Exam Support Centre. EduTrust never requests or stores WAEC PINs.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingExamSettings}
                  onClick={async () => {
                    setSavingExamSettings(true);
                    try {
                      const res = await authFetch('/api/admin/exam-settings', {
                        method: 'PUT',
                        headers: {'Content-Type': 'application/json'},
                        body: JSON.stringify({
                          waec_direct_url: supportInfoDraft.waec_direct_url,
                          waec_eresults_url: supportInfoDraft.waec_eresults_url,
                          waec_portal_url: supportInfoDraft.waec_portal_url,
                          cssps_portal_url: supportInfoDraft.cssps_portal_url,
                          exam_guidance_notice: supportInfoDraft.exam_guidance_notice,
                          bece_guidance_note: supportInfoDraft.bece_guidance_note,
                          wassce_guidance_note: supportInfoDraft.wassce_guidance_note,
                        }),
                      });
                      const d = await res.json();
                      if (!res.ok) return flash(false, d.error || 'Could not update exam guidance settings.');
                      if (d.examSettings) {
                        setSupportInfoDraft((prev) => ({...prev, ...d.examSettings}));
                      }
                      flash(true, 'BECE & WASSCE guidance notes and official WAEC/CSSPS links updated.');
                      onRefreshPublicData();
                    } catch {
                      flash(false, 'Network error updating exam guidance settings.');
                    } finally {
                      setSavingExamSettings(false);
                    }
                  }}
                  className="rounded-lg bg-[#2B40B6] px-4 py-2 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer disabled:opacity-50"
                >
                  Save Exam Guidance &amp; Links
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-[#151515]">WAECDIRECT Results URL</label>
                  <input
                    value={supportInfoDraft.waec_direct_url || ''}
                    onChange={(e) => setSupportInfoDraft({...supportInfoDraft, waec_direct_url: e.target.value})}
                    placeholder="https://ghana.waecdirect.org"
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#151515]">WAEC Ghana e-Results URL</label>
                  <input
                    value={supportInfoDraft.waec_eresults_url || ''}
                    onChange={(e) => setSupportInfoDraft({...supportInfoDraft, waec_eresults_url: e.target.value})}
                    placeholder="https://eresults.waecgh.org"
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#151515]">WAEC Ghana Official Portal URL</label>
                  <input
                    value={supportInfoDraft.waec_portal_url || ''}
                    onChange={(e) => setSupportInfoDraft({...supportInfoDraft, waec_portal_url: e.target.value})}
                    placeholder="https://www.waecgh.org"
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#151515]">CSSPS Placement Portal URL</label>
                  <input
                    value={supportInfoDraft.cssps_portal_url || ''}
                    onChange={(e) => setSupportInfoDraft({...supportInfoDraft, cssps_portal_url: e.target.value})}
                    placeholder="https://www.cssps.gov.gh"
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-medium text-[#151515]">General WAEC Independence &amp; PIN Safety Notice</label>
                  <textarea
                    rows={2}
                    value={supportInfoDraft.exam_guidance_notice || ''}
                    onChange={(e) => setSupportInfoDraft({...supportInfoDraft, exam_guidance_notice: e.target.value})}
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#151515]">BECE Candidate Guidance Update</label>
                  <textarea
                    rows={2}
                    value={supportInfoDraft.bece_guidance_note || ''}
                    onChange={(e) => setSupportInfoDraft({...supportInfoDraft, bece_guidance_note: e.target.value})}
                    placeholder="Optional BECE preparation / CSSPS notice..."
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#151515]">WASSCE Candidate Guidance Update</label>
                  <textarea
                    rows={2}
                    value={supportInfoDraft.wassce_guidance_note || ''}
                    onChange={(e) => setSupportInfoDraft({...supportInfoDraft, wassce_guidance_note: e.target.value})}
                    placeholder="Optional WASSCE tertiary readiness / private sitting notice..."
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Educational Content Management (STEM Topics, TVET Fields & Career Pathways) */}
          {contentData && (
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-5">
              <div>
                <h4 className="font-display text-base font-semibold text-[#151515]">
                  Educational Content Management (STEM Topics, TVET Fields &amp; Career Pathways)
                </h4>
                <p className="mt-0.5 text-xs text-[#5A5A62]">
                  Add or toggle public visibility of STEM Learning Hub topics, pre-tertiary TVET trade fields, and career guidance pathways.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-4 sm:grid-cols-4">
                <select
                  aria-label="Educational content section"
                  value={newContent.kind}
                  onChange={(e) => setNewContent({...newContent, kind: e.target.value as 'stem' | 'tvet' | 'career'})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="stem">STEM Learning Topic</option>
                  <option value="tvet">TVET Trade Field</option>
                  <option value="career">Career Pathway</option>
                </select>
                <input
                  placeholder="Title *"
                  value={newContent.title}
                  onChange={(e) => setNewContent({...newContent, title: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                {newContent.kind !== 'career' && (
                  <input
                    placeholder={newContent.kind === 'stem' ? 'Domain (e.g. Robotics & AI)' : 'Category (e.g. Engineering)'}
                    value={newContent.subtitle}
                    onChange={(e) => setNewContent({...newContent, subtitle: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                )}
                <input
                  placeholder="Explanation / Overview *"
                  value={newContent.body}
                  onChange={(e) => setNewContent({...newContent, body: e.target.value})}
                  className={`rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none ${
                    newContent.kind === 'career' ? 'sm:col-span-2' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newContent.title.trim() || !newContent.body.trim()) {
                      return flash(false, 'Title and explanation/overview are required.');
                    }
                    const payload =
                      newContent.kind === 'stem'
                        ? {title: newContent.title, domain: newContent.subtitle || 'STEM & Applied Science', explanation: newContent.body}
                        : newContent.kind === 'tvet'
                          ? {title: newContent.title, category: newContent.subtitle || 'Engineering & Trades', overview: newContent.body}
                          : {title: newContent.title, description: newContent.body};
                    try {
                      const res = await authFetch(`/api/admin/content/${newContent.kind}`, {
                        method: 'POST',
                        headers: {'Content-Type': 'application/json'},
                        body: JSON.stringify(payload),
                      });
                      const d = await res.json();
                      if (!res.ok) return flash(false, d.error || 'Could not add educational content.');
                      flash(true, 'Educational content added.');
                      setNewContent({kind: newContent.kind, title: '', subtitle: '', body: ''});
                      loadCurriculum();
                      onRefreshPublicData();
                    } catch {
                      flash(false, 'Network error creating educational content.');
                    }
                  }}
                  className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer sm:col-span-4 sm:justify-self-start"
                >
                  Publish Educational Entry
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 text-xs">
                {(
                  [
                    ['stem', 'STEM Topics', contentData.stemTopics],
                    ['tvet', 'TVET Fields', contentData.tvetFields],
                    ['career', 'Career Pathways', contentData.careerPathways],
                  ] as const
                ).map(([kind, label, list]) => (
                  <div key={kind} className="rounded-lg border border-[#E0E0E1] p-3 space-y-2">
                    <div className="font-semibold text-[#0B0B60]">
                      {label} ({list.length})
                    </div>
                    <div className="max-h-52 overflow-y-auto divide-y divide-[#E0E0E1]">
                      {list.map((item) => {
                        const isPub = Number(item.is_published) === 1;
                        return (
                          <div key={String(item.id)} className="flex items-center justify-between gap-2 py-2">
                            <span className="truncate font-medium text-[#151515]">{String(item.title)}</span>
                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingContent({
                                    kind,
                                    id: Number(item.id),
                                    title: String(item.title || ''),
                                    subtitle:
                                      kind === 'stem'
                                        ? String(item.domain || '')
                                        : kind === 'tvet'
                                          ? String(item.category || '')
                                          : '',
                                    body:
                                      kind === 'stem'
                                        ? String(item.explanation || '')
                                        : kind === 'tvet'
                                          ? String(item.overview || '')
                                          : String(item.description || ''),
                                    certification_info: String(item.certification_info || ''),
                                    is_published: isPub ? 1 : 0,
                                  })
                                }
                                className="font-medium text-[#2B40B6] hover:underline cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    const res = await authFetch(`/api/admin/content/${kind}/${item.id}`, {
                                      method: 'PATCH',
                                      headers: {'Content-Type': 'application/json'},
                                      body: JSON.stringify({is_published: !isPub}),
                                    });
                                    if (!res.ok) return flash(false, 'Unable to update visibility.');
                                    flash(true, `${String(item.title)} ${!isPub ? 'published' : 'hidden'}.`);
                                    loadCurriculum();
                                    onRefreshPublicData();
                                  } catch {
                                    flash(false, 'Network error updating content.');
                                  }
                                }}
                                className={`font-semibold hover:underline cursor-pointer ${
                                  isPub ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {isPub ? 'Published' : 'Hidden'}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    const res = await authFetch(`/api/admin/content/${kind}/${item.id}`, {
                                      method: 'DELETE',
                                    });
                                    const d = await res.json();
                                    if (!res.ok) return flash(false, d.error || 'Could not remove entry.');
                                    flash(true, `Removed "${String(item.title)}".`);
                                    loadCurriculum();
                                    onRefreshPublicData();
                                  } catch {
                                    flash(false, 'Network error removing content.');
                                  }
                                }}
                                aria-label={`Delete ${String(item.title)}`}
                                className="text-red-700 hover:underline cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {editingContent && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const payload =
                      editingContent.kind === 'stem'
                        ? {
                            title: editingContent.title,
                            domain: editingContent.subtitle || 'STEM & Applied Science',
                            explanation: editingContent.body,
                            is_published: editingContent.is_published === 1,
                          }
                        : editingContent.kind === 'tvet'
                          ? {
                              title: editingContent.title,
                              category: editingContent.subtitle || 'Engineering & Trades',
                              overview: editingContent.body,
                              certification_info: editingContent.certification_info,
                              is_published: editingContent.is_published === 1,
                            }
                          : {
                              title: editingContent.title,
                              description: editingContent.body,
                              is_published: editingContent.is_published === 1,
                            };
                    try {
                      const res = await authFetch(`/api/admin/content/${editingContent.kind}/${editingContent.id}`, {
                        method: 'PUT',
                        headers: {'Content-Type': 'application/json'},
                        body: JSON.stringify(payload),
                      });
                      const d = await res.json();
                      if (!res.ok) return flash(false, d.error || 'Could not update educational entry.');
                      flash(true, `Updated "${editingContent.title}".`);
                      setEditingContent(null);
                      loadCurriculum();
                      onRefreshPublicData();
                    } catch {
                      flash(false, 'Network error updating educational entry.');
                    }
                  }}
                  className="rounded-xl border border-[#2B40B6]/40 bg-[#F2F2F2] p-4 space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <h5 className="font-display text-sm font-bold text-[#0B0B60]">
                      Edit Educational Entry ({editingContent.kind.toUpperCase()})
                    </h5>
                    <button
                      type="button"
                      onClick={() => setEditingContent(null)}
                      className="rounded px-2 py-1 text-[#5A5A62] hover:bg-white cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      required
                      value={editingContent.title}
                      onChange={(e) => setEditingContent({...editingContent, title: e.target.value})}
                      placeholder="Title *"
                      className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                    />
                    {editingContent.kind !== 'career' && (
                      <input
                        value={editingContent.subtitle}
                        onChange={(e) => setEditingContent({...editingContent, subtitle: e.target.value})}
                        placeholder={editingContent.kind === 'stem' ? 'Domain' : 'Category'}
                        className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                      />
                    )}
                    {editingContent.kind === 'tvet' && (
                      <input
                        value={editingContent.certification_info}
                        onChange={(e) =>
                          setEditingContent({...editingContent, certification_info: e.target.value})
                        }
                        placeholder="CTVET Certification Info"
                        className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                      />
                    )}
                  </div>
                  <textarea
                    required
                    rows={3}
                    value={editingContent.body}
                    onChange={(e) => setEditingContent({...editingContent, body: e.target.value})}
                    placeholder="Explanation / Overview *"
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 font-medium text-[#151515] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingContent.is_published === 1}
                        onChange={(e) =>
                          setEditingContent({...editingContent, is_published: e.target.checked ? 1 : 0})
                        }
                      />
                      <span>Published Publicly</span>
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingContent(null)}
                        className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 font-semibold text-[#151515] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded-lg bg-[#2B40B6] px-4 py-1.5 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                      >
                        Save Entry Changes
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Career Assessment Tracks Configuration */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
            <div>
              <h4 className="font-display text-base font-semibold text-[#151515]">
                Career Assessment Tracks ({assessmentTracks.length})
              </h4>
              <p className="mt-0.5 text-xs text-[#5A5A62]">
                Configure career clusters, subject triggers, SHS programmes, and tertiary qualifications evaluated by the interactive Career Assessment Tool.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-4 sm:grid-cols-2 text-xs">
              <input
                placeholder="Track Title * (e.g. Data Science & Quantitative Economics)"
                value={newTrack.title}
                onChange={(e) => setNewTrack({...newTrack, title: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
              />
              <input
                placeholder="Interest Tags (comma-separated)"
                value={newTrack.interest_tags}
                onChange={(e) => setNewTrack({...newTrack, interest_tags: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
              />
              <input
                placeholder="Favourite Subject Triggers (comma-separated)"
                value={newTrack.subject_triggers}
                onChange={(e) => setNewTrack({...newTrack, subject_triggers: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
              />
              <input
                placeholder="Recommended SHS Programmes (comma-separated)"
                value={newTrack.shs_programmes}
                onChange={(e) => setNewTrack({...newTrack, shs_programmes: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
              />
              <input
                placeholder="Career Examples (comma-separated)"
                value={newTrack.career_examples}
                onChange={(e) => setNewTrack({...newTrack, career_examples: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
              />
              <input
                placeholder="Tertiary Qualifications (comma-separated)"
                value={newTrack.tertiary_qualifications}
                onChange={(e) => setNewTrack({...newTrack, tertiary_qualifications: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
              />
              <textarea
                rows={2}
                placeholder="Why Suggested / Guidance Explanation *"
                value={newTrack.why_suggested}
                onChange={(e) => setNewTrack({...newTrack, why_suggested: e.target.value})}
                className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-[#151515]"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await authFetch('/api/admin/career-assessment', {
                      method: 'POST',
                      headers: {'Content-Type': 'application/json'},
                      body: JSON.stringify(newTrack),
                    });
                    const d = await res.json();
                    if (!res.ok) return flash(false, d.error || 'Could not add career assessment track.');
                    flash(true, 'Career assessment track saved.');
                    setNewTrack({
                      title: '',
                      why_suggested: '',
                      interest_tags: '',
                      subject_triggers: '',
                      skill_triggers: '',
                      environment_tags: '',
                      career_examples: '',
                      shs_programmes: '',
                      subject_combinations: '',
                      tertiary_qualifications: '',
                    });
                    loadAssessmentTracks();
                  } catch {
                    flash(false, 'Network error saving assessment track.');
                  }
                }}
                className="sm:col-span-2 justify-self-start rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Add Career Assessment Track
              </button>
            </div>

            {assessmentTracks.length > 0 && (
              <div className="divide-y divide-[#E0E0E1] rounded-lg border border-[#E0E0E1] text-xs">
                {assessmentTracks.map((tr) => {
                  const isPub = Number(tr.is_published) === 1;
                  return (
                    <div key={tr.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-[#151515]">{tr.title}</div>
                        <div className="text-[#5A5A62] truncate">
                          SHS: {tr.shs_programmes.join(', ') || 'General'} · Careers: {tr.career_examples.slice(0, 3).join(', ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await authFetch(`/api/admin/career-assessment/${tr.id}`, {
                            method: 'PUT',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify({is_published: isPub ? 0 : 1}),
                          });
                          if (res.ok) {
                            flash(true, `${tr.title} ${isPub ? 'hidden' : 'published'}.`);
                            loadAssessmentTracks();
                          }
                        }}
                        className={`font-semibold hover:underline cursor-pointer ${
                          isPub ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {isPub ? 'Published' : 'Hidden'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3B. LEARNING CENTRE & OPPORTUNITIES (ADMIN & CONTENT MANAGER) */}
      {tab === 'learning' && canManageCatalog && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Learning Centre Resource Form */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await authFetch('/api/admin/learning-resources', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify(newResource),
                  });
                  const d = await res.json();
                  if (!res.ok) return flash(false, d.error || 'Could not save learning resource.');
                  flash(true, `Learning resource "${newResource.title}" published.`);
                  setNewResource({
                    title: '',
                    category: LEARNING_CATEGORIES[0],
                    subject: '',
                    level_tag: 'JHS & SHS',
                    education_level: 'JHS & SHS',
                    exam_type: 'General',
                    resource_year: '',
                    summary: '',
                    content_body: '',
                    resource_type: 'Article',
                    file_url: '',
                    answer_guide_url: '',
                    answer_guide_body: '',
                    external_url: '',
                    copyright_owner: '',
                    copyright_confirmed: false,
                    source_attribution: '',
                    license_type: 'EduTrust Original Open Resource',
                    is_featured: false,
                  });
                  loadLearningAndOpps();
                  loadDashboard();
                  onRefreshPublicData();
                } catch {
                  flash(false, 'Network error saving learning resource.');
                }
              }}
              className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-3"
            >
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-[#2B40B6]" />
                <h3 className="font-display text-lg font-semibold text-[#151515]">Upload / Add Learning Centre Resource</h3>
              </div>
              <p className="text-xs text-[#5A5A62]">
                Only publish original, openly licensed, or explicitly authorised study notes, practice papers, marking schemes, or external educational materials under Ghana Copyright Act, 2005 (Act 690).
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                <input
                  required
                  placeholder="Resource Title *"
                  value={newResource.title}
                  onChange={(e) => setNewResource({...newResource, title: e.target.value})}
                  className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <select
                  aria-label="Learning resource category"
                  value={newResource.category}
                  onChange={(e) => setNewResource({...newResource, category: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  {LEARNING_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Resource format"
                  value={newResource.resource_type}
                  onChange={(e) =>
                    setNewResource({...newResource, resource_type: e.target.value as LearningResource['resource_type']})
                  }
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  <option value="Article">Article / Study Note</option>
                  <option value="PDF">PDF Document</option>
                  <option value="Video Link">Educational Video Link</option>
                  <option value="External Resource">Official External Link</option>
                </select>
                <input
                  list="edutrust-learning-subjects"
                  placeholder="Subject (e.g. Core Mathematics, English Language)"
                  value={newResource.subject}
                  onChange={(e) => setNewResource({...newResource, subject: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <datalist id="edutrust-learning-subjects">
                  {LEARNING_SUBJECTS.map((subj) => (
                    <option key={subj} value={subj} />
                  ))}
                </datalist>
                <select
                  aria-label="Educational level filter tag"
                  value={newResource.education_level}
                  onChange={(e) =>
                    setNewResource({...newResource, education_level: e.target.value, level_tag: e.target.value})
                  }
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  {LEARNING_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
                <input
                  placeholder="Display Level Tag (e.g. JHS 3 / BECE, SHS 1-3)"
                  value={newResource.level_tag}
                  onChange={(e) => setNewResource({...newResource, level_tag: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <select
                  aria-label="Exam focus"
                  value={newResource.exam_type}
                  onChange={(e) => setNewResource({...newResource, exam_type: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  <option value="General">General Study</option>
                  <option value="BECE">BECE</option>
                  <option value="WASSCE">WASSCE</option>
                  <option value="BECE & WASSCE">BECE &amp; WASSCE</option>
                  <option value="STEM / TVET">STEM / TVET</option>
                </select>
                <input
                  placeholder="Exam / Resource Year (e.g. 2026 or Current Syllabus)"
                  value={newResource.resource_year}
                  onChange={(e) => setNewResource({...newResource, resource_year: e.target.value})}
                  className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <input
                  required
                  placeholder="Copyright Owner / Rightsholder *"
                  value={newResource.copyright_owner}
                  onChange={(e) => setNewResource({...newResource, copyright_owner: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <input
                  placeholder="License Type (e.g. CC BY-NC-SA 4.0)"
                  value={newResource.license_type}
                  onChange={(e) => setNewResource({...newResource, license_type: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <input
                  placeholder="Source / Attribution Note"
                  value={newResource.source_attribution}
                  onChange={(e) => setNewResource({...newResource, source_attribution: e.target.value})}
                  className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <div className="sm:col-span-2 flex flex-wrap gap-2">
                  <input
                    placeholder="Main PDF / File URL (/uploads/... or /learning-materials/...)"
                    value={newResource.file_url}
                    onChange={(e) => setNewResource({...newResource, file_url: e.target.value})}
                    className="flex-1 min-w-[180px] rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <label className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-2.5 py-2 font-medium text-[#151515] hover:bg-[#E0E0E1] cursor-pointer">
                    <Upload className="h-3.5 w-3.5" /> Upload PDF
                    <input
                      type="file"
                      accept=".pdf"
                      className="sr-only"
                      onChange={async (e) => {
                        const inputEl = e.target;
                        const file = inputEl.files?.[0];
                        if (!file) return;
                        const fd = new FormData();
                        fd.append('file', file);
                        fd.append('category', 'Learning Resource PDF');
                        const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
                        const d = await res.json();
                        inputEl.value = '';
                        if (res.ok && d.url) {
                          setNewResource((prev) => ({...prev, file_url: d.url, resource_type: 'PDF'}));
                          flash(true, `Uploaded PDF: ${d.original_name}`);
                        } else {
                          flash(false, d.error || 'PDF upload rejected.');
                        }
                      }}
                    />
                  </label>
                </div>
                <div className="sm:col-span-2 flex flex-wrap gap-2">
                  <input
                    placeholder="Answer Guide / Marking Scheme PDF URL (optional)"
                    value={newResource.answer_guide_url}
                    onChange={(e) => setNewResource({...newResource, answer_guide_url: e.target.value})}
                    className="flex-1 min-w-[180px] rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <label className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-2.5 py-2 font-medium text-[#151515] hover:bg-[#E0E0E1] cursor-pointer">
                    <Upload className="h-3.5 w-3.5" /> Upload Answer PDF
                    <input
                      type="file"
                      accept=".pdf"
                      className="sr-only"
                      onChange={async (e) => {
                        const inputEl = e.target;
                        const file = inputEl.files?.[0];
                        if (!file) return;
                        const fd = new FormData();
                        fd.append('file', file);
                        fd.append('category', 'Learning Answer Guide PDF');
                        const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
                        const d = await res.json();
                        inputEl.value = '';
                        if (res.ok && d.url) {
                          setNewResource((prev) => ({...prev, answer_guide_url: d.url}));
                          flash(true, `Uploaded Answer Guide PDF: ${d.original_name}`);
                        } else {
                          flash(false, d.error || 'Answer guide PDF upload rejected.');
                        }
                      }}
                    />
                  </label>
                </div>
                <input
                  placeholder="External Educational / Video URL (https://...)"
                  value={newResource.external_url}
                  onChange={(e) => setNewResource({...newResource, external_url: e.target.value})}
                  className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
              </div>
              <textarea
                required
                rows={2}
                placeholder="Summary / Learning Objectives *"
                value={newResource.summary}
                onChange={(e) => setNewResource({...newResource, summary: e.target.value})}
                className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
              />
              <textarea
                rows={3}
                placeholder="Full Study Notes / Practice Questions Text (also powers mobile reader view & auto-PDF)..."
                value={newResource.content_body}
                onChange={(e) => setNewResource({...newResource, content_body: e.target.value})}
                className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
              />
              <textarea
                rows={2}
                placeholder="Answer Guide / Marking Scheme Text (optional)..."
                value={newResource.answer_guide_body}
                onChange={(e) => setNewResource({...newResource, answer_guide_body: e.target.value})}
                className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
              />
              <label className="flex items-start gap-2 rounded-lg border border-[#2B40B6]/25 bg-[#F2F2F2] p-3 text-xs text-[#151515] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newResource.copyright_confirmed}
                  onChange={(e) => setNewResource({...newResource, copyright_confirmed: e.target.checked})}
                  className="mt-0.5"
                />
                <span>
                  <strong>Copyright Confirmation (Act 690):</strong> I confirm EduTrust Ghana owns this content or holds explicit rightsholder permission / open educational license to publish or link it.
                </span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-[#151515] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newResource.is_featured}
                  onChange={(e) => setNewResource({...newResource, is_featured: e.target.checked})}
                />
                <span>Feature on Learning Centre Homepage Dashboard</span>
              </label>
              <button
                type="submit"
                className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Save Learning Resource
              </button>
            </form>

            {/* Scholarships & Opportunities Form */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await authFetch('/api/admin/opportunities', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify(newOpp),
                  });
                  const d = await res.json();
                  if (!res.ok) return flash(false, d.error || 'Could not save opportunity.');
                  flash(true, `Opportunity "${newOpp.title}" saved.`);
                  setNewOpp({
                    title: '',
                    opportunity_type: OPPORTUNITY_TYPES[0],
                    scholarship_category: SCHOLARSHIP_CATEGORIES[0],
                    funding_type: OPPORTUNITY_FUNDING_TYPES[0],
                    provider: '',
                    education_level: OPPORTUNITY_LEVELS[2],
                    location_scope: OPPORTUNITY_LOCATIONS[0],
                    country_region: 'Ghana',
                    subject_focus: OPPORTUNITY_SUBJECTS[0],
                    description: '',
                    benefits: '',
                    eligibility: '',
                    requirements: '',
                    opening_date: '',
                    deadline: '',
                    deadline_note: '',
                    application_instructions: '',
                    official_link: '',
                    supporting_document_url: '',
                    supporting_document_name: '',
                    contact_info: '',
                    source_of_info: '',
                    verification_status: 'Verified',
                    is_published: true,
                    is_featured: false,
                  });
                  loadLearningAndOpps();
                  loadDashboard();
                  onRefreshPublicData();
                } catch {
                  flash(false, 'Network error saving opportunity.');
                }
              }}
              className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-[#2B40B6]" />
                <h3 className="font-display text-lg font-semibold text-[#151515]">Add Scholarship or Opportunity</h3>
              </div>
              <p className="text-xs text-[#5A5A62]">
                Only add real, verified scholarships, grants, internships, competitions, or educational programmes from official sources. Opening &amp; closing dates auto-classify into Open, Opening Soon, Closing Soon, or Closed.
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                <input
                  required
                  placeholder="Opportunity Title *"
                  value={newOpp.title}
                  onChange={(e) => setNewOpp({...newOpp, title: e.target.value})}
                  className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <select
                  aria-label="Scholarship category"
                  value={newOpp.scholarship_category}
                  onChange={(e) => setNewOpp({...newOpp, scholarship_category: e.target.value})}
                  className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  {SCHOLARSHIP_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Opportunity type"
                  value={newOpp.opportunity_type}
                  onChange={(e) => setNewOpp({...newOpp, opportunity_type: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  {OPPORTUNITY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Funding type"
                  value={newOpp.funding_type}
                  onChange={(e) => setNewOpp({...newOpp, funding_type: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  {OPPORTUNITY_FUNDING_TYPES.map((ft) => (
                    <option key={ft} value={ft}>
                      {ft}
                    </option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Sponsor / Provider Organisation *"
                  value={newOpp.provider}
                  onChange={(e) => setNewOpp({...newOpp, provider: e.target.value})}
                  className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <select
                  aria-label="Education level"
                  value={newOpp.education_level}
                  onChange={(e) => setNewOpp({...newOpp, education_level: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  {OPPORTUNITY_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Location scope"
                  value={newOpp.location_scope}
                  onChange={(e) => setNewOpp({...newOpp, location_scope: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  {OPPORTUNITY_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
                <input
                  placeholder="Country / Region (e.g., Ghana, United Kingdom)"
                  value={newOpp.country_region}
                  onChange={(e) => setNewOpp({...newOpp, country_region: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <select
                  aria-label="Subject focus"
                  value={newOpp.subject_focus}
                  onChange={(e) => setNewOpp({...newOpp, subject_focus: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  {OPPORTUNITY_SUBJECTS.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
                <div>
                  <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">
                    Application Opening Date (optional)
                  </label>
                  <input
                    type="date"
                    value={newOpp.opening_date}
                    onChange={(e) => setNewOpp({...newOpp, opening_date: e.target.value})}
                    className="w-full rounded-lg border border-[#E0E0E1] px-3 py-1.5 text-[#151515]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">
                    Application Deadline (blank = Rolling)
                  </label>
                  <input
                    type="date"
                    value={newOpp.deadline}
                    onChange={(e) => setNewOpp({...newOpp, deadline: e.target.value})}
                    className="w-full rounded-lg border border-[#E0E0E1] px-3 py-1.5 text-[#151515]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">
                    Verification Status
                  </label>
                  <select
                    value={newOpp.verification_status}
                    onChange={(e) =>
                      setNewOpp({...newOpp, verification_status: e.target.value as 'Verified' | 'Provisional' | 'Unverified'})
                    }
                    className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    <option value="Verified">Verified</option>
                    <option value="Provisional">Provisional</option>
                    <option value="Unverified">Unverified</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">
                    Sponsor Contact Info (optional)
                  </label>
                  <input
                    placeholder="Official email, phone or helpdesk"
                    value={newOpp.contact_info}
                    onChange={(e) => setNewOpp({...newOpp, contact_info: e.target.value})}
                    className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                </div>
                <input
                  placeholder="Deadline Note (e.g., 2026/27 cycle window)"
                  value={newOpp.deadline_note}
                  onChange={(e) => setNewOpp({...newOpp, deadline_note: e.target.value})}
                  className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <input
                  placeholder="Official Application Link (https://...)"
                  value={newOpp.official_link}
                  onChange={(e) => setNewOpp({...newOpp, official_link: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <input
                  placeholder="Verified Source Name / Portal"
                  value={newOpp.source_of_info}
                  onChange={(e) => setNewOpp({...newOpp, source_of_info: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <div className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[#151515]">Supporting Document / Guidelines PDF (optional)</span>
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload PDF/Doc</span>
                      <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.webp"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const fd = new FormData();
                          fd.append('file', file);
                          fd.append('category', 'Scholarship Supporting Document');
                          try {
                            const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
                            const d = await res.json();
                            if (!res.ok) return flash(false, d.error || 'Document upload failed.');
                            setNewOpp((prev) => ({
                              ...prev,
                              supporting_document_url: d.url,
                              supporting_document_name: prev.supporting_document_name || d.original_name || file.name,
                            }));
                            flash(true, `Uploaded document: ${d.original_name || file.name}`);
                          } catch {
                            flash(false, 'Network error uploading supporting document.');
                          }
                        }}
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      placeholder="Supporting Document URL (/uploads/... or https://...)"
                      value={newOpp.supporting_document_url}
                      onChange={(e) => setNewOpp({...newOpp, supporting_document_url: e.target.value})}
                      className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-[#151515]"
                    />
                    <input
                      placeholder="Document Label (e.g., Official Application Brochure)"
                      value={newOpp.supporting_document_name}
                      onChange={(e) => setNewOpp({...newOpp, supporting_document_name: e.target.value})}
                      className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-[#151515]"
                    />
                  </div>
                </div>
              </div>
              <textarea
                required
                rows={2}
                placeholder="Description *"
                value={newOpp.description}
                onChange={(e) => setNewOpp({...newOpp, description: e.target.value})}
                className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
              />
              <input
                placeholder="Benefits & Coverage (tuition, stipend, airfare, kit...)"
                value={newOpp.benefits}
                onChange={(e) => setNewOpp({...newOpp, benefits: e.target.value})}
                className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
              />
              <input
                placeholder="Eligibility Criteria"
                value={newOpp.eligibility}
                onChange={(e) => setNewOpp({...newOpp, eligibility: e.target.value})}
                className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
              />
              <input
                placeholder="Required Documents"
                value={newOpp.requirements}
                onChange={(e) => setNewOpp({...newOpp, requirements: e.target.value})}
                className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
              />
              <textarea
                rows={2}
                placeholder="How to Apply Instructions"
                value={newOpp.application_instructions}
                onChange={(e) => setNewOpp({...newOpp, application_instructions: e.target.value})}
                className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
              />
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#151515]">
                <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newOpp.is_published}
                    onChange={(e) => setNewOpp({...newOpp, is_published: e.target.checked})}
                  />
                  <span>Publish immediately</span>
                </label>
                <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newOpp.is_featured}
                    onChange={(e) => setNewOpp({...newOpp, is_featured: e.target.checked})}
                  />
                  <span>Feature on Opportunities Dashboard</span>
                </label>
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Save Opportunity
              </button>
            </form>
          </div>

          {/* Learning Resources List with Filter, Edit & Delete */}
          {(() => {
            const filteredLearning = learningList.filter((lr) => {
              if (learningCategoryFilter !== 'All' && lr.category !== learningCategoryFilter) return false;
              if (learningSearch.trim()) {
                const q = learningSearch.trim().toLowerCase();
                return (
                  lr.title.toLowerCase().includes(q) ||
                  (lr.subject || '').toLowerCase().includes(q) ||
                  lr.category.toLowerCase().includes(q) ||
                  (lr.level_tag || '').toLowerCase().includes(q)
                );
              }
              return true;
            });

            return (
              <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
                <div className="flex flex-col gap-3 border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <h4 className="font-display text-sm font-semibold text-[#151515]">
                    Learning Centre Catalogue ({filteredLearning.length} of {learningList.length})
                  </h4>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <input
                      type="search"
                      value={learningSearch}
                      onChange={(e) => setLearningSearch(e.target.value)}
                      placeholder="Filter catalogue..."
                      className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-[#151515]"
                    />
                    <select
                      aria-label="Filter admin learning list by category"
                      value={learningCategoryFilter}
                      onChange={(e) => setLearningCategoryFilter(e.target.value)}
                      className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-[#151515]"
                    >
                      <option value="All">All 11 Categories</option>
                      {LEARNING_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                    <tr>
                      <th className="p-3">Title &amp; Subject</th>
                      <th className="p-3">Category, Level &amp; Format</th>
                      <th className="p-3">Copyright Holder</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E0E0E1]">
                    {filteredLearning.map((lr) => {
                      const isPub = Number(lr.is_published) === 1;
                      const isConfirmingDel = confirmDeleteLearningId === lr.id;
                      return (
                        <tr key={lr.id} className="hover:bg-[#F2F2F2]/60">
                          <td className="p-3">
                            <div className="font-semibold text-[#151515]">{lr.title}</div>
                            <div className="text-[#5A5A62]">
                              {[lr.subject, lr.level_tag, lr.exam_type && lr.exam_type !== 'General' ? lr.exam_type : '']
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          </td>
                          <td className="p-3 text-[#424248]">
                            <div>{lr.category}</div>
                            <div className="font-mono text-[#2B40B6]">
                              {lr.resource_type}
                              {(lr.answer_guide_url || lr.answer_guide_body) ? ' + Marking Scheme' : ''}
                            </div>
                          </td>
                          <td className="p-3 text-[#424248]">
                            <div>{lr.copyright_owner}</div>
                            <div className="text-[11px] text-[#5A5A62] tabular-nums">
                              {Number(lr.view_count || 0)} views · {Number(lr.download_count || 0)} downloads
                            </div>
                          </td>
                          <td className="p-3 font-semibold text-[#151515]">
                            <div>{isPub ? 'Published' : 'Unpublished'}</div>
                            {Number(lr.is_featured) === 1 && (
                              <span className="text-[11px] font-bold text-[#B45309]">Featured</span>
                            )}
                          </td>
                          <td className="p-3 text-right space-x-2 whitespace-nowrap">
                            {isPub && (lr.file_url || lr.content_body) && (lr.resource_type === 'PDF' || lr.resource_type === 'Article') && (
                              <a
                                href={apiUrl(`/api/public/learning-resources/${lr.id}/file?target=main&disposition=inline`)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-[#2B40B6] hover:underline"
                              >
                                <FileDown className="h-3 w-3" /> PDF
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setEditingResource({
                                  id: lr.id,
                                  title: lr.title,
                                  category: lr.category,
                                  subject: lr.subject || '',
                                  level_tag: lr.level_tag || 'JHS & SHS',
                                  education_level: lr.education_level || 'JHS & SHS',
                                  exam_type: lr.exam_type || 'General',
                                  resource_year: lr.resource_year || '',
                                  summary: lr.summary,
                                  content_body: lr.content_body || '',
                                  resource_type: lr.resource_type,
                                  file_url: lr.file_url || '',
                                  answer_guide_url: lr.answer_guide_url || '',
                                  answer_guide_body: lr.answer_guide_body || '',
                                  external_url: lr.external_url || '',
                                  copyright_owner: lr.copyright_owner,
                                  source_attribution: lr.source_attribution || '',
                                  license_type: lr.license_type || 'EduTrust Original Open Resource',
                                  is_published: Number(lr.is_published) === 1 ? 1 : 0,
                                  is_featured: Number(lr.is_featured) === 1 ? 1 : 0,
                                })
                              }
                              className="inline-flex items-center gap-1 font-medium text-[#0B0B60] hover:underline cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await authFetch(`/api/admin/learning-resources/${lr.id}`, {
                                  method: 'PUT',
                                  headers: {'Content-Type': 'application/json'},
                                  body: JSON.stringify({is_published: isPub ? 0 : 1}),
                                });
                                if (res.ok) {
                                  flash(true, `${lr.title} ${isPub ? 'unpublished' : 'published'}.`);
                                  loadLearningAndOpps();
                                  onRefreshPublicData();
                                }
                              }}
                              className="font-medium text-[#2B40B6] hover:underline cursor-pointer"
                            >
                              {isPub ? 'Unpublish' : 'Publish'}
                            </button>
                            {isConfirmingDel ? (
                              <span className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await authFetch(`/api/admin/learning-resources/${lr.id}`, {method: 'DELETE'});
                                    if (res.ok) {
                                      flash(true, 'Learning resource removed.');
                                      setConfirmDeleteLearningId(null);
                                      loadLearningAndOpps();
                                      loadDashboard();
                                      onRefreshPublicData();
                                    }
                                  }}
                                  className="font-semibold text-red-700 hover:underline cursor-pointer"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteLearningId(null)}
                                  className="text-[#5A5A62] hover:underline cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteLearningId(lr.id)}
                                className="text-red-700 hover:underline cursor-pointer"
                              >
                                Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })()}

          {/* Edit Learning Resource Modal */}
          {editingResource && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0B60]/65 p-3 sm:p-4"
              onClick={() => setEditingResource(null)}
            >
              <form
                onClick={(e) => e.stopPropagation()}
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const res = await authFetch(`/api/admin/learning-resources/${editingResource.id}`, {
                      method: 'PUT',
                      headers: {'Content-Type': 'application/json'},
                      body: JSON.stringify(editingResource),
                    });
                    const d = await res.json();
                    if (!res.ok) return flash(false, d.error || 'Could not update learning resource.');
                    flash(true, `Updated "${editingResource.title}".`);
                    setEditingResource(null);
                    loadLearningAndOpps();
                    onRefreshPublicData();
                  } catch {
                    flash(false, 'Network error updating learning resource.');
                  }
                }}
                className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#E0E0E1] bg-white p-5 sm:p-6 shadow-xl space-y-4"
              >
                <div className="flex items-center justify-between border-b border-[#E0E0E1] pb-3">
                  <h3 className="font-display text-lg font-bold text-[#151515]">
                    Edit Learning Resource
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingResource(null)}
                    className="rounded-lg border border-[#E0E0E1] p-1.5 text-[#5A5A62] hover:bg-[#F2F2F2] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                  <input
                    required
                    placeholder="Resource Title *"
                    value={editingResource.title}
                    onChange={(e) => setEditingResource({...editingResource, title: e.target.value})}
                    className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <select
                    value={editingResource.category}
                    onChange={(e) => setEditingResource({...editingResource, category: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    {LEARNING_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={editingResource.resource_type}
                    onChange={(e) =>
                      setEditingResource({
                        ...editingResource,
                        resource_type: e.target.value as LearningResource['resource_type'],
                      })
                    }
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    <option value="Article">Article / Study Note</option>
                    <option value="PDF">PDF Document</option>
                    <option value="Video Link">Educational Video Link</option>
                    <option value="External Resource">Official External Link</option>
                  </select>
                  <input
                    list="edutrust-learning-subjects"
                    placeholder="Subject"
                    value={editingResource.subject}
                    onChange={(e) => setEditingResource({...editingResource, subject: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <select
                    value={editingResource.education_level}
                    onChange={(e) =>
                      setEditingResource({...editingResource, education_level: e.target.value})
                    }
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    {LEARNING_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                  <input
                    placeholder="Display Level Tag"
                    value={editingResource.level_tag}
                    onChange={(e) => setEditingResource({...editingResource, level_tag: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <select
                    value={editingResource.exam_type}
                    onChange={(e) => setEditingResource({...editingResource, exam_type: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    <option value="General">General Study</option>
                    <option value="BECE">BECE</option>
                    <option value="WASSCE">WASSCE</option>
                    <option value="BECE & WASSCE">BECE &amp; WASSCE</option>
                    <option value="STEM / TVET">STEM / TVET</option>
                  </select>
                  <input
                    placeholder="Exam / Resource Year (e.g. 2026)"
                    value={editingResource.resource_year}
                    onChange={(e) => setEditingResource({...editingResource, resource_year: e.target.value})}
                    className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <input
                    required
                    placeholder="Copyright Owner *"
                    value={editingResource.copyright_owner}
                    onChange={(e) => setEditingResource({...editingResource, copyright_owner: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <input
                    placeholder="License Type"
                    value={editingResource.license_type}
                    onChange={(e) => setEditingResource({...editingResource, license_type: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <input
                    placeholder="Source / Attribution"
                    value={editingResource.source_attribution}
                    onChange={(e) => setEditingResource({...editingResource, source_attribution: e.target.value})}
                    className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <div className="sm:col-span-2 flex flex-wrap gap-2">
                    <input
                      placeholder="Main PDF URL (/uploads/... or /learning-materials/...)"
                      value={editingResource.file_url}
                      onChange={(e) => setEditingResource({...editingResource, file_url: e.target.value})}
                      className="flex-1 min-w-[180px] rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                    />
                    {editingResource.file_url && (
                      <button
                        type="button"
                        onClick={() => setEditingResource({...editingResource, file_url: ''})}
                        className="rounded-lg border border-[#E0E0E1] px-2.5 py-2 text-[#5A5A62] hover:bg-[#F2F2F2] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                    <label className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-2.5 py-2 font-medium text-[#151515] hover:bg-[#E0E0E1] cursor-pointer">
                      <Upload className="h-3.5 w-3.5" /> Replace PDF
                      <input
                        type="file"
                        accept=".pdf"
                        className="sr-only"
                        onChange={async (e) => {
                          const inputEl = e.target;
                          const file = inputEl.files?.[0];
                          if (!file) return;
                          const fd = new FormData();
                          fd.append('file', file);
                          fd.append('category', 'Learning Resource PDF');
                          const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
                          const d = await res.json();
                          inputEl.value = '';
                          if (res.ok && d.url) {
                            setEditingResource((prev) => (prev ? {...prev, file_url: d.url} : prev));
                            flash(true, `Uploaded PDF: ${d.original_name}`);
                          } else {
                            flash(false, d.error || 'PDF upload rejected.');
                          }
                        }}
                      />
                    </label>
                  </div>
                  <div className="sm:col-span-2 flex flex-wrap gap-2">
                    <input
                      placeholder="Answer Guide / Marking Scheme PDF URL"
                      value={editingResource.answer_guide_url}
                      onChange={(e) => setEditingResource({...editingResource, answer_guide_url: e.target.value})}
                      className="flex-1 min-w-[180px] rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                    />
                    {editingResource.answer_guide_url && (
                      <button
                        type="button"
                        onClick={() => setEditingResource({...editingResource, answer_guide_url: ''})}
                        className="rounded-lg border border-[#E0E0E1] px-2.5 py-2 text-[#5A5A62] hover:bg-[#F2F2F2] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                    <label className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-2.5 py-2 font-medium text-[#151515] hover:bg-[#E0E0E1] cursor-pointer">
                      <Upload className="h-3.5 w-3.5" /> Upload Answer PDF
                      <input
                        type="file"
                        accept=".pdf"
                        className="sr-only"
                        onChange={async (e) => {
                          const inputEl = e.target;
                          const file = inputEl.files?.[0];
                          if (!file) return;
                          const fd = new FormData();
                          fd.append('file', file);
                          fd.append('category', 'Learning Answer Guide PDF');
                          const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
                          const d = await res.json();
                          inputEl.value = '';
                          if (res.ok && d.url) {
                            setEditingResource((prev) => (prev ? {...prev, answer_guide_url: d.url} : prev));
                            flash(true, `Uploaded Answer Guide PDF: ${d.original_name}`);
                          } else {
                            flash(false, d.error || 'Answer guide PDF upload rejected.');
                          }
                        }}
                      />
                    </label>
                  </div>
                  <input
                    placeholder="External Educational / Video URL (https://...)"
                    value={editingResource.external_url}
                    onChange={(e) => setEditingResource({...editingResource, external_url: e.target.value})}
                    className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                </div>

                <textarea
                  required
                  rows={2}
                  placeholder="Summary *"
                  value={editingResource.summary}
                  onChange={(e) => setEditingResource({...editingResource, summary: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />
                <textarea
                  rows={4}
                  placeholder="Study Material / Practice Questions Text..."
                  value={editingResource.content_body}
                  onChange={(e) => setEditingResource({...editingResource, content_body: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />
                <textarea
                  rows={3}
                  placeholder="Answer Guide / Marking Scheme Text..."
                  value={editingResource.answer_guide_body}
                  onChange={(e) => setEditingResource({...editingResource, answer_guide_body: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E0E0E1] pt-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#151515] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingResource.is_published === 1}
                        onChange={(e) =>
                          setEditingResource({...editingResource, is_published: e.target.checked ? 1 : 0})
                        }
                      />
                      <span>Published publicly in Learning Centre</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#151515] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingResource.is_featured === 1}
                        onChange={(e) =>
                          setEditingResource({...editingResource, is_featured: e.target.checked ? 1 : 0})
                        }
                      />
                      <span>Featured on Dashboard</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingResource(null)}
                      className="rounded-lg border border-[#E0E0E1] px-3.5 py-2 text-xs font-semibold text-[#424248] hover:bg-[#F2F2F2] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                    >
                      Save Changes
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}

          {/* Edit Opportunity Modal */}
          {editingOpp && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const res = await authFetch(`/api/admin/opportunities/${editingOpp.id}`, {
                      method: 'PUT',
                      headers: {'Content-Type': 'application/json'},
                      body: JSON.stringify({
                        title: editingOpp.title,
                        opportunity_type: editingOpp.opportunity_type,
                        scholarship_category: editingOpp.scholarship_category || '',
                        funding_type: editingOpp.funding_type || '',
                        provider: editingOpp.provider,
                        education_level: editingOpp.education_level || 'All Levels',
                        location_scope: editingOpp.location_scope || 'Local (Ghana)',
                        country_region: editingOpp.country_region || '',
                        subject_focus: editingOpp.subject_focus || 'All Subjects / Open',
                        description: editingOpp.description,
                        benefits: editingOpp.benefits || '',
                        eligibility: editingOpp.eligibility || '',
                        requirements: editingOpp.requirements || '',
                        opening_date: editingOpp.opening_date || '',
                        deadline: editingOpp.deadline || '',
                        deadline_note: editingOpp.deadline_note || '',
                        application_instructions: editingOpp.application_instructions || '',
                        official_link: editingOpp.official_link || '',
                        supporting_document_url: editingOpp.supporting_document_url || '',
                        supporting_document_name: editingOpp.supporting_document_name || '',
                        contact_info: editingOpp.contact_info || '',
                        source_of_info: editingOpp.source_of_info || '',
                        verification_status: editingOpp.verification_status,
                        is_published: editingOpp.is_published,
                        is_featured: editingOpp.is_featured ?? 0,
                        is_archived: editingOpp.is_archived ?? 0,
                      }),
                    });
                    const d = await res.json();
                    if (!res.ok) return flash(false, d.error || 'Could not update opportunity.');
                    flash(true, `Updated opportunity "${editingOpp.title}".`);
                    setEditingOpp(null);
                    loadLearningAndOpps();
                    loadDashboard();
                    onRefreshPublicData();
                  } catch {
                    flash(false, 'Network error updating opportunity.');
                  }
                }}
                className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4 shadow-xl"
              >
                <div className="flex items-center justify-between border-b border-[#E0E0E1] pb-3">
                  <div>
                    <h4 className="font-display text-base font-bold text-[#151515]">Edit Scholarship / Opportunity</h4>
                    <p className="text-[11px] text-[#5A5A62]">Update verified details, categories, dates, supporting documents, and visibility.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingOpp(null)}
                    aria-label="Close modal"
                    className="rounded-lg p-1.5 text-[#5A5A62] hover:bg-[#F2F2F2] hover:text-[#151515] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                  <input
                    required
                    placeholder="Opportunity Title *"
                    value={editingOpp.title}
                    onChange={(e) => setEditingOpp({...editingOpp, title: e.target.value})}
                    className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <select
                    aria-label="Edit scholarship category"
                    value={editingOpp.scholarship_category || ''}
                    onChange={(e) => setEditingOpp({...editingOpp, scholarship_category: e.target.value})}
                    className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    <option value="">Select Scholarship Category (Optional)</option>
                    {SCHOLARSHIP_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Edit opportunity type"
                    value={editingOpp.opportunity_type}
                    onChange={(e) => setEditingOpp({...editingOpp, opportunity_type: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    {OPPORTUNITY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Edit funding type"
                    value={editingOpp.funding_type || ''}
                    onChange={(e) => setEditingOpp({...editingOpp, funding_type: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    <option value="">Funding Type (Optional)</option>
                    {OPPORTUNITY_FUNDING_TYPES.map((ft) => (
                      <option key={ft} value={ft}>
                        {ft}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="Sponsor / Provider *"
                    value={editingOpp.provider}
                    onChange={(e) => setEditingOpp({...editingOpp, provider: e.target.value})}
                    className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <select
                    aria-label="Edit education level"
                    value={editingOpp.education_level || 'All Levels'}
                    onChange={(e) => setEditingOpp({...editingOpp, education_level: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    {OPPORTUNITY_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Edit location scope"
                    value={editingOpp.location_scope || 'Local (Ghana)'}
                    onChange={(e) => setEditingOpp({...editingOpp, location_scope: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    {OPPORTUNITY_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                  <input
                    placeholder="Country / Region"
                    value={editingOpp.country_region || ''}
                    onChange={(e) => setEditingOpp({...editingOpp, country_region: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <select
                    aria-label="Edit subject focus"
                    value={editingOpp.subject_focus || 'All Subjects / Open'}
                    onChange={(e) => setEditingOpp({...editingOpp, subject_focus: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    {OPPORTUNITY_SUBJECTS.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">
                      Application Opening Date (optional)
                    </label>
                    <input
                      type="date"
                      value={editingOpp.opening_date || ''}
                      onChange={(e) => setEditingOpp({...editingOpp, opening_date: e.target.value})}
                      className="w-full rounded-lg border border-[#E0E0E1] px-3 py-1.5 text-[#151515]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">
                      Application Deadline (blank = Rolling)
                    </label>
                    <input
                      type="date"
                      value={editingOpp.deadline || ''}
                      onChange={(e) => setEditingOpp({...editingOpp, deadline: e.target.value})}
                      className="w-full rounded-lg border border-[#E0E0E1] px-3 py-1.5 text-[#151515]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">
                      Verification Status
                    </label>
                    <select
                      value={editingOpp.verification_status}
                      onChange={(e) =>
                        setEditingOpp({
                          ...editingOpp,
                          verification_status: e.target.value as 'Verified' | 'Provisional' | 'Unverified',
                        })
                      }
                      className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                    >
                      <option value="Verified">Verified</option>
                      <option value="Provisional">Provisional</option>
                      <option value="Unverified">Unverified</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">
                      Sponsor Contact Info (optional)
                    </label>
                    <input
                      placeholder="Email, phone, or support desk"
                      value={editingOpp.contact_info || ''}
                      onChange={(e) => setEditingOpp({...editingOpp, contact_info: e.target.value})}
                      className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                    />
                  </div>
                  <input
                    placeholder="Deadline Note"
                    value={editingOpp.deadline_note || ''}
                    onChange={(e) => setEditingOpp({...editingOpp, deadline_note: e.target.value})}
                    className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    <input
                      placeholder="Official Application Link (https://...)"
                      value={editingOpp.official_link || ''}
                      onChange={(e) => setEditingOpp({...editingOpp, official_link: e.target.value})}
                      className="flex-1 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                    />
                    <button
                      type="button"
                      disabled={verifyingOppId === editingOpp.id}
                      onClick={() => handleVerifyOpportunityLink(editingOpp.id, editingOpp.official_link)}
                      className="rounded-lg border border-[#2B40B6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer disabled:opacity-50"
                    >
                      {verifyingOppId === editingOpp.id ? 'Checking...' : 'Verify Link'}
                    </button>
                  </div>
                  <input
                    placeholder="Verified Source Name"
                    value={editingOpp.source_of_info || ''}
                    onChange={(e) => setEditingOpp({...editingOpp, source_of_info: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <div className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-[#151515]">Supporting Document / Guidelines PDF</span>
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer">
                        <Upload className="h-3.5 w-3.5" />
                        <span>Upload File</span>
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.webp"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const fd = new FormData();
                            fd.append('file', file);
                            fd.append('category', 'Scholarship Supporting Document');
                            try {
                              const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
                              const d = await res.json();
                              if (!res.ok) return flash(false, d.error || 'Document upload failed.');
                              setEditingOpp((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      supporting_document_url: d.url,
                                      supporting_document_name: prev.supporting_document_name || d.original_name || file.name,
                                    }
                                  : prev
                              );
                              flash(true, `Uploaded document: ${d.original_name || file.name}`);
                            } catch {
                              flash(false, 'Network error uploading supporting document.');
                            }
                          }}
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        placeholder="Supporting Document URL (/uploads/... or https://...)"
                        value={editingOpp.supporting_document_url || ''}
                        onChange={(e) => setEditingOpp({...editingOpp, supporting_document_url: e.target.value})}
                        className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-[#151515]"
                      />
                      <input
                        placeholder="Document Label"
                        value={editingOpp.supporting_document_name || ''}
                        onChange={(e) => setEditingOpp({...editingOpp, supporting_document_name: e.target.value})}
                        className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-[#151515]"
                      />
                    </div>
                  </div>
                </div>

                <textarea
                  required
                  rows={2}
                  placeholder="Description *"
                  value={editingOpp.description}
                  onChange={(e) => setEditingOpp({...editingOpp, description: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />
                <input
                  placeholder="Benefits & Coverage"
                  value={editingOpp.benefits || ''}
                  onChange={(e) => setEditingOpp({...editingOpp, benefits: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />
                <input
                  placeholder="Eligibility Criteria"
                  value={editingOpp.eligibility || ''}
                  onChange={(e) => setEditingOpp({...editingOpp, eligibility: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />
                <input
                  placeholder="Required Documents"
                  value={editingOpp.requirements || ''}
                  onChange={(e) => setEditingOpp({...editingOpp, requirements: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />
                <textarea
                  rows={2}
                  placeholder="How to Apply Instructions"
                  value={editingOpp.application_instructions || ''}
                  onChange={(e) => setEditingOpp({...editingOpp, application_instructions: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E0E0E1] pt-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#151515] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Number(editingOpp.is_published) === 1}
                        onChange={(e) => setEditingOpp({...editingOpp, is_published: e.target.checked ? 1 : 0})}
                      />
                      <span>Published</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#151515] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Number(editingOpp.is_featured || 0) === 1}
                        onChange={(e) => setEditingOpp({...editingOpp, is_featured: e.target.checked ? 1 : 0})}
                      />
                      <span>Featured</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#151515] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Number(editingOpp.is_archived || 0) === 1}
                        onChange={(e) => setEditingOpp({...editingOpp, is_archived: e.target.checked ? 1 : 0})}
                      />
                      <span>Archived</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingOpp(null)}
                      className="rounded-lg border border-[#E0E0E1] px-3.5 py-2 text-xs font-semibold text-[#424248] hover:bg-[#F2F2F2] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                    >
                      Save Changes
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}

          {verifyOppResult && (
            <div
              className={`rounded-xl border p-3 text-xs ${
                verifyOppResult.reachable
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
              }`}
            >
              <strong>Official Link Check (#{verifyOppResult.id}):</strong> {verifyOppResult.message}
            </div>
          )}

          {/* Opportunities List */}
          <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
              <h4 className="font-display text-sm font-semibold text-[#151515]">
                Scholarships &amp; Opportunities ({oppsList.length})
              </h4>
              {oppsList.some(
                (op) => Number(op.is_archived || 0) === 0 && (op.is_expired || op.deadline_status === 'Closed')
              ) && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await authFetch('/api/admin/opportunities/archive-expired', {
                        method: 'POST',
                      });
                      const d = await res.json();
                      if (!res.ok) return flash(false, d.error || 'Could not archive expired opportunities.');
                      flash(true, `Archived ${d.archivedCount ?? 0} expired opportunity listing(s).`);
                      loadLearningAndOpps();
                      loadDashboard();
                      onRefreshPublicData();
                    } catch {
                      flash(false, 'Network error archiving expired opportunities.');
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
                >
                  <Archive className="h-3.5 w-3.5" />
                  <span>
                    Archive All Expired (
                    {
                      oppsList.filter(
                        (op) => Number(op.is_archived || 0) === 0 && (op.is_expired || op.deadline_status === 'Closed')
                      ).length
                    }
                    )
                  </span>
                </button>
              )}
            </div>
            {oppsList.length === 0 ? (
              <p className="p-5 text-xs text-[#5A5A62]">
                No scholarships or educational opportunities recorded yet. Verified listings added above appear publicly with automatic deadline tracking.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                  <tr>
                    <th className="p-3">Title &amp; Provider</th>
                    <th className="p-3">Category &amp; Level</th>
                    <th className="p-3">Country &amp; Funding</th>
                    <th className="p-3">Dates &amp; Status</th>
                    <th className="p-3">Visibility</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E0E1]">
                  {oppsList.map((op) => {
                    const isPub = Number(op.is_published) === 1;
                    const isFeat = Number(op.is_featured || 0) === 1;
                    const isArch = Number(op.is_archived || 0) === 1;
                    const status = op.deadline_status || (op.is_expired ? 'Closed' : 'Open');
                    return (
                      <tr key={op.id} className={`hover:bg-[#F2F2F2]/60 ${isArch ? 'opacity-65 bg-[#F8FAFC]' : ''}`}>
                        <td className="p-3">
                          <div className="font-semibold text-[#151515]">
                            {op.title}
                            {isFeat && (
                              <span className="ml-2 text-[10px] font-bold uppercase tracking-wide text-[#9A7209]">
                                ★ Featured
                              </span>
                            )}
                          </div>
                          <div className="text-[#5A5A62]">{op.provider}</div>
                          {op.supporting_document_url && (
                            <div className="text-[10px] text-[#2B40B6] mt-0.5">
                              Doc: {op.supporting_document_name || 'Attached PDF'}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-[#424248]">
                          <div className="font-medium text-[#151515]">{op.scholarship_category || op.opportunity_type}</div>
                          <div className="text-[11px] text-[#5A5A62]">{op.education_level || 'All Levels'}</div>
                        </td>
                        <td className="p-3 text-[#424248]">
                          <div>
                            {op.country_region || 'Ghana'} · {op.location_scope || 'Local (Ghana)'}
                          </div>
                          <div className="text-[11px] text-[#5A5A62]">
                            {op.funding_type || op.subject_focus || 'All Subjects / Open'}
                          </div>
                        </td>
                        <td className="p-3">
                          {op.opening_date && (
                            <div className="text-[10px] text-[#5A5A62] font-mono tabular-nums">Opens {op.opening_date}</div>
                          )}
                          <span className="font-mono text-[#151515] tabular-nums">{op.deadline || 'Rolling'}</span>
                          <span
                            className={`ml-2 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                              status === 'Closed'
                                ? 'border-red-200 bg-red-50 text-red-700'
                                : status === 'Closing Soon'
                                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                                  : status === 'Opening Soon'
                                    ? 'border-[#2B40B6]/30 bg-[#EEF2FF] text-[#2B40B6]'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {status}
                          </span>
                          <div className="text-[11px] text-[#5A5A62]">
                            {op.verification_status}
                            {(Number(op.view_count || 0) > 0 || Number(op.click_count || 0) > 0) && (
                              <span className="ml-1.5 font-mono tabular-nums">
                                · {Number(op.view_count || 0)}v / {Number(op.click_count || 0)}c
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 font-semibold text-[#151515]">
                          {isArch ? 'Archived' : isPub ? 'Published' : 'Unpublished'}
                        </td>
                        <td className="p-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setEditingOpp(op)}
                            className="inline-flex items-center gap-1 font-medium text-[#0B0B60] hover:underline cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Edit
                          </button>
                          {op.official_link && (
                            <button
                              type="button"
                              disabled={verifyingOppId === op.id}
                              onClick={() => handleVerifyOpportunityLink(op.id)}
                              className="font-medium text-emerald-700 hover:underline cursor-pointer disabled:opacity-50"
                            >
                              {verifyingOppId === op.id ? 'Checking...' : 'Verify Link'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await authFetch(`/api/admin/opportunities/${op.id}`, {
                                method: 'PUT',
                                headers: {'Content-Type': 'application/json'},
                                body: JSON.stringify({is_featured: isFeat ? 0 : 1}),
                              });
                              if (res.ok) {
                                flash(true, `${op.title} ${isFeat ? 'removed from Featured' : 'marked Featured'}.`);
                                loadLearningAndOpps();
                                onRefreshPublicData();
                              }
                            }}
                            className="font-medium text-[#9A7209] hover:underline cursor-pointer"
                          >
                            {isFeat ? 'Unfeature' : 'Feature'}
                          </button>
                          {status !== 'Closed' && (
                            <button
                              type="button"
                              onClick={() => handleMarkOpportunityExpired(op)}
                              className="font-medium text-amber-700 hover:underline cursor-pointer"
                            >
                              Mark Expired
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await authFetch(`/api/admin/opportunities/${op.id}`, {
                                method: 'PUT',
                                headers: {'Content-Type': 'application/json'},
                                body: JSON.stringify({is_published: isPub ? 0 : 1}),
                              });
                              if (res.ok) {
                                flash(true, `${op.title} ${isPub ? 'unpublished' : 'published'}.`);
                                loadLearningAndOpps();
                                onRefreshPublicData();
                              }
                            }}
                            className="font-medium text-[#2B40B6] hover:underline cursor-pointer"
                          >
                            {isPub ? 'Unpublish' : 'Publish'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await authFetch(`/api/admin/opportunities/${op.id}`, {
                                method: 'PUT',
                                headers: {'Content-Type': 'application/json'},
                                body: JSON.stringify({is_archived: isArch ? 0 : 1}),
                              });
                              if (res.ok) {
                                flash(true, `${op.title} ${isArch ? 'restored' : 'archived'}.`);
                                loadLearningAndOpps();
                                onRefreshPublicData();
                              }
                            }}
                            className="font-medium text-[#424248] hover:underline cursor-pointer"
                          >
                            {isArch ? 'Restore' : 'Archive'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await authFetch(`/api/admin/opportunities/${op.id}`, {method: 'DELETE'});
                              if (res.ok) {
                                flash(true, 'Opportunity deleted.');
                                loadLearningAndOpps();
                                onRefreshPublicData();
                              }
                            }}
                            className="text-red-700 hover:underline cursor-pointer"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* 3C. COUNSELLOR APPROVAL & BOOKINGS OVERSIGHT (ADMIN ONLY) */}
      {tab === 'counselling' && isAdmin && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#2B40B6]/25 bg-[#2B40B6]/5 p-4 text-xs text-[#0B0B60]">
            <strong>Counselling Confidentiality Notice:</strong> Administrators can approve/suspend qualified counsellors and assign or reschedule bookings, while confidential session <span className="font-mono">private_notes</span> remain strictly isolated inside each counsellor&apos;s workspace. To onboard a new counsellor, create a staff account with role <span className="font-mono">counsellor</span> under Users, MFA &amp; Backups and approve their profile below.
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
            <div className="border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#2B40B6]" />
                <h3 className="font-display text-sm font-semibold text-[#151515]">
                  Counsellor Profiles &amp; Approval Queue ({counsellorsAdmin.length})
                </h3>
              </div>
            </div>
            {counsellorsAdmin.length === 0 ? (
              <p className="p-5 text-xs text-[#5A5A62]">
                No counsellor accounts created yet. Create a user with role <code className="font-mono">counsellor</code> in Users, MFA &amp; Backups to register a counsellor for approval.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                  <tr>
                    <th className="p-3">Counsellor</th>
                    <th className="p-3">Specialties &amp; Categories</th>
                    <th className="p-3">Slots / Bookings</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Approval Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E0E1]">
                  {counsellorsAdmin.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F2F2F2]/60">
                      <td className="p-3">
                        <div className="font-semibold text-[#151515]">{c.display_name}</div>
                        <div className="text-[#5A5A62]">
                          {c.title_credentials || 'Counsellor'} · {c.email}
                        </div>
                      </td>
                      <td className="p-3 text-[#424248]">
                        {c.categories.join(', ') || 'General'}
                      </td>
                      <td className="p-3 font-mono tabular-nums text-[#424248]">
                        {c.active_slots ?? 0} slots / {c.total_bookings ?? 0} bookings
                      </td>
                      <td className="p-3 font-semibold text-[#151515]">{c.status}</td>
                      <td className="p-3 text-right space-x-2 whitespace-nowrap">
                        {(['Approved', 'Pending', 'Suspended'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={c.status === st}
                            onClick={async () => {
                              const res = await authFetch(`/api/admin/counsellors/${c.id}`, {
                                method: 'PATCH',
                                headers: {'Content-Type': 'application/json'},
                                body: JSON.stringify({status: st}),
                              });
                              const d = await res.json();
                              if (!res.ok) return flash(false, d.error || 'Could not update counsellor status.');
                              flash(true, `${c.display_name} marked ${st}.`);
                              loadCounsellingAdmin();
                              loadDashboard();
                              onRefreshPublicData();
                            }}
                            className={`font-semibold hover:underline cursor-pointer disabled:opacity-40 ${
                              st === 'Approved' ? 'text-emerald-700' : st === 'Suspended' ? 'text-red-700' : 'text-[#2B40B6]'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
              <h3 className="font-display text-sm font-semibold text-[#151515]">
                Counselling Bookings Oversight ({bookingsAdmin.length})
              </h3>
              <button
                type="button"
                onClick={async () => {
                  const dl = await authDownload('/api/admin/export/bookings.csv', 'edutrust-ghana-bookings.csv');
                  if (!dl.ok) flash(false, dl.error || 'Could not export CSV.');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Export Bookings CSV
              </button>
            </div>
            {bookingsAdmin.length === 0 ? (
              <p className="p-5 text-xs text-[#5A5A62]">No counselling bookings submitted yet.</p>
            ) : (
              <div className="divide-y divide-[#E0E0E1]">
                {bookingsAdmin.map((bk) => {
                  const draft = bookingDrafts[bk.id] || {
                    counsellor_id: bk.counsellor_id ? String(bk.counsellor_id) : '',
                    availability_id: bk.availability_id ? String(bk.availability_id) : '',
                    appointment_date: bk.appointment_date,
                    appointment_time: bk.appointment_time,
                    mode: bk.mode === 'Online' ? 'Online' : 'Telephone',
                    status: bk.status,
                    reschedule_reason: bk.reschedule_reason || '',
                    counsellor_response: bk.counsellor_response || '',
                    guardian_verified: Number(bk.guardian_verified) === 1,
                    guardian_verification_method: bk.guardian_verification_method || '',
                    guardian_verification_notes: bk.guardian_verification_notes || '',
                  };
                  const approvedOnly = counsellorsAdmin.filter((c) => c.status === 'Approved');
                  const selectedCounsellor = approvedOnly.find((c) => String(c.id) === draft.counsellor_id);
                  const counsellorSlots = selectedCounsellor?.availability || [];
                  const studentPhoneDigits = String(bk.contact_phone || '').replace(/\D+/g, '');
                  const guardianPhoneDigits = String(bk.guardian_phone || '').replace(/\D+/g, '');
                  const samePhoneAlert = Boolean(studentPhoneDigits) && studentPhoneDigits === guardianPhoneDigits;
                  return (
                    <div key={bk.id} className="p-4 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-semibold text-[#2B40B6]">{bk.booking_ref}</span> ·{' '}
                          <strong className="text-[#151515]">{bk.client_name}</strong> ({bk.client_role}) ·{' '}
                          <span>{bk.category}</span> · <span>{bk.mode}</span> ·{' '}
                          <span className="font-mono">{bk.appointment_date} {bk.appointment_time} (Accra)</span>
                          {bk.is_minor ? (
                            <span
                              className={`ml-2 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                draft.guardian_verified
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                  : 'border-amber-300 bg-amber-50 text-amber-900'
                              }`}
                            >
                              Minor · Guardian: {bk.guardian_name || 'Provided'} ({bk.guardian_phone || 'No phone'}) ·{' '}
                              {draft.guardian_verified
                                ? `Verified${draft.guardian_verification_method ? ` (${draft.guardian_verification_method})` : ''}`
                                : 'Pending Verification'}
                            </span>
                          ) : null}
                          {Number(bk.safeguarding_flag) === 1 && (
                            <span className="ml-2 rounded border border-red-300 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-800">
                              Safeguarding Flagged
                            </span>
                          )}
                        </div>
                        <span className="font-semibold text-[#151515]">Current: {bk.status}</span>
                      </div>
                      <p className="text-[#424248]">
                        Topic: {bk.topic_summary || 'General consultation'} · Contact: {bk.contact_phone}
                        {bk.contact_email ? ` (${bk.contact_email})` : ''}
                      </p>
                      {bk.is_minor ? (
                        <div className="rounded border border-amber-200 bg-amber-50/70 p-2.5 space-y-2 text-[11px] text-amber-950">
                          {samePhoneAlert && (
                            <div className="rounded border border-red-300 bg-red-50 px-2 py-1 font-semibold text-red-900">
                              Warning: Student phone matches Guardian phone. Independently confirm adult consent before verifying.
                            </div>
                          )}
                          <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={draft.guardian_verified}
                              onChange={(e) =>
                                setBookingDrafts({
                                  ...bookingDrafts,
                                  [bk.id]: {...draft, guardian_verified: e.target.checked},
                                })
                              }
                            />
                            <span>
                              Parent/Guardian Consent Verified (required before Confirming or Completing minor sessions)
                            </span>
                          </label>
                          {draft.guardian_verified && (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <select
                                aria-label={`Guardian verification method for ${bk.booking_ref}`}
                                value={draft.guardian_verification_method}
                                onChange={(e) =>
                                  setBookingDrafts({
                                    ...bookingDrafts,
                                    [bk.id]: {...draft, guardian_verification_method: e.target.value},
                                  })
                                }
                                className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs text-[#151515]"
                              >
                                <option value="">Select verification method (required)...</option>
                                {GUARDIAN_VERIFICATION_METHODS.map((m) => (
                                  <option key={m} value={m}>
                                    {m}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={draft.guardian_verification_notes}
                                onChange={(e) =>
                                  setBookingDrafts({
                                    ...bookingDrafts,
                                    [bk.id]: {...draft, guardian_verification_notes: e.target.value},
                                  })
                                }
                                placeholder="Verification notes / evidence reference..."
                                className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs text-[#151515]"
                              />
                            </div>
                          )}
                        </div>
                      ) : null}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-6">
                        <select
                          aria-label="Assign approved counsellor"
                          value={draft.counsellor_id}
                          onChange={(e) => {
                            const cid = e.target.value;
                            const nextCouns = approvedOnly.find((c) => String(c.id) === cid);
                            const firstSlot = nextCouns?.availability?.[0];
                            setBookingDrafts({
                              ...bookingDrafts,
                              [bk.id]: {
                                ...draft,
                                counsellor_id: cid,
                                availability_id: firstSlot ? String(firstSlot.id) : '',
                                appointment_date: firstSlot ? firstSlot.available_date : draft.appointment_date,
                                appointment_time: firstSlot ? firstSlot.start_time : draft.appointment_time,
                              },
                            });
                          }}
                          className="rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-[#151515]"
                        >
                          <option value="">Unassigned Counsellor</option>
                          {approvedOnly.map((c) => (
                            <option key={c.id} value={String(c.id)}>
                              {c.display_name}
                            </option>
                          ))}
                        </select>
                        {draft.counsellor_id ? (
                          <select
                            aria-label="Select published counsellor slot"
                            value={draft.availability_id}
                            onChange={(e) => {
                              const sid = e.target.value;
                              const picked = counsellorSlots.find((s) => String(s.id) === sid);
                              setBookingDrafts({
                                ...bookingDrafts,
                                [bk.id]: {
                                  ...draft,
                                  availability_id: sid,
                                  appointment_date: picked ? picked.available_date : draft.appointment_date,
                                  appointment_time: picked ? picked.start_time : draft.appointment_time,
                                },
                              });
                            }}
                            className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-[#151515]"
                          >
                            <option value="">
                              {counsellorSlots.length === 0
                                ? `Keep current (${bk.appointment_date} ${bk.appointment_time})`
                                : 'Choose published Accra slot...'}
                            </option>
                            {counsellorSlots.map((s) => (
                              <option key={s.id} value={String(s.id)}>
                                {s.available_date} · {s.start_time}–{s.end_time} ({s.mode})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <>
                            <input
                              type="date"
                              value={draft.appointment_date}
                              onChange={(e) =>
                                setBookingDrafts({...bookingDrafts, [bk.id]: {...draft, appointment_date: e.target.value}})
                              }
                              className="rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-[#151515]"
                            />
                            <input
                              type="time"
                              value={draft.appointment_time}
                              onChange={(e) =>
                                setBookingDrafts({...bookingDrafts, [bk.id]: {...draft, appointment_time: e.target.value}})
                              }
                              className="rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-[#151515]"
                            />
                          </>
                        )}
                        <input
                          type="text"
                          value={draft.reschedule_reason}
                          onChange={(e) =>
                            setBookingDrafts({...bookingDrafts, [bk.id]: {...draft, reschedule_reason: e.target.value}})
                          }
                          placeholder="Reason / note (optional)"
                          className="rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-[#151515]"
                        />
                        <select
                          aria-label="Booking status"
                          value={draft.status}
                          onChange={(e) =>
                            setBookingDrafts({...bookingDrafts, [bk.id]: {...draft, status: e.target.value}})
                          }
                          className="rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-[#151515]"
                        >
                          {['Pending', 'Confirmed', 'Rescheduled', 'Completed', 'Cancelled', 'Declined'].map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await authFetch(`/api/admin/bookings/${bk.id}`, {
                              method: 'PATCH',
                              headers: {'Content-Type': 'application/json'},
                              body: JSON.stringify({
                                counsellor_id: draft.counsellor_id ? Number(draft.counsellor_id) : null,
                                availability_id: draft.availability_id ? Number(draft.availability_id) : undefined,
                                appointment_date: draft.appointment_date,
                                appointment_time: draft.appointment_time,
                                mode: draft.mode,
                                status: draft.status,
                                reschedule_reason: draft.reschedule_reason,
                                counsellor_response: draft.counsellor_response,
                                guardian_verified: draft.guardian_verified,
                                guardian_verification_method: draft.guardian_verification_method,
                                guardian_verification_notes: draft.guardian_verification_notes,
                              }),
                            });
                            const d = await res.json();
                            if (!res.ok) return flash(false, d.error || 'Could not update booking.');
                            flash(true, `Updated booking ${bk.booking_ref}.`);
                            loadCounsellingAdmin();
                          }}
                          className="rounded-lg bg-[#2B40B6] px-3 py-1.5 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                        >
                          Save Update
                        </button>
                      </div>
                      <input
                        type="text"
                        value={draft.counsellor_response}
                        onChange={(e) =>
                          setBookingDrafts({...bookingDrafts, [bk.id]: {...draft, counsellor_response: e.target.value}})
                        }
                        placeholder="Student-facing response / appointment update (visible in student notifications & lookup)..."
                        className="w-full rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-[#151515]"
                      />
                      {bk.history && bk.history.length > 0 && (
                        <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2]/60 p-2 text-[11px] text-[#424248] space-y-1">
                          <div className="font-semibold text-[#151515]">Audit History</div>
                          {bk.history.map((h) => (
                            <div key={h.id} className="flex flex-wrap justify-between gap-2">
                              <span>
                                <strong>{h.action}</strong> ({h.actor_type}): {h.new_date} {h.new_time} · {h.new_status}
                                {h.reason ? ` — ${h.reason}` : ''}
                              </span>
                              <span className="font-mono text-[#5A5A62]">{h.created_at}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. CANDIDATES (PRIVATE: ADMIN & TEACHER ONLY) */}
      {tab === 'candidates' && canAccessCandidates && (
        <div className="space-y-6">
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
            <strong>Confidential Candidate Records:</strong> Protected by role-based access control. Never exposed on public pages or to advertisers.
            {isTeacher && teacherAssignedSchoolId && (
              <span className="block mt-1 font-semibold text-[#0B0B60]">
                Teacher School Restriction Active: Your access is strictly scoped to{' '}
                {schools.find((s) => s.id === teacherAssignedSchoolId)?.name || `School #${teacherAssignedSchoolId}`}.
              </span>
            )}
          </div>

          {(teacherUnassigned || candRestrictionError) && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900 space-y-1">
              <div className="font-bold">Teacher School Assignment Required</div>
              <p>
                {candRestrictionError ||
                  'Your teacher account does not have an assigned school yet. Ask an EduTrust Ghana Administrator to assign your school before viewing, creating, or exporting candidate records.'}
              </p>
            </div>
          )}

          {!teacherUnassigned && (
          <form onSubmit={handleCreateCandidate} className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-[#151515]">Add Candidate Record</h3>
              <button
                type="button"
                onClick={async () => {
                  const dl = await authDownload('/api/admin/export/candidates.csv', 'edutrust-ghana-candidates.csv');
                  if (!dl.ok) flash(false, dl.error || 'Could not export CSV.');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Export Authorised CSV
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <input
                required
                placeholder="Candidate ID (e.g. BECE-2026-010)"
                value={newCand.candidate_code}
                onChange={(e) => setNewCand({...newCand, candidate_code: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              />
              <input
                required
                placeholder="Full Name"
                value={newCand.full_name}
                onChange={(e) => setNewCand({...newCand, full_name: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              />
              <select
                value={newCand.gender}
                onChange={(e) => setNewCand({...newCand, gender: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
              </select>
              <input
                placeholder="Current JHS"
                value={newCand.current_school}
                onChange={(e) => setNewCand({...newCand, current_school: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              />
              <input
                required
                placeholder="Region"
                value={newCand.region}
                onChange={(e) => setNewCand({...newCand, region: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              />
              <input
                placeholder="Exam Year (e.g. 2026)"
                value={newCand.exam_year}
                onChange={(e) => setNewCand({...newCand, exam_year: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] tabular-nums focus:border-[#2B40B6] focus:outline-none"
              />
              <input
                type="number"
                min={6}
                max={54}
                placeholder="Aggregate (6-54)"
                value={newCand.aggregate_score}
                onChange={(e) => setNewCand({...newCand, aggregate_score: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] tabular-nums focus:border-[#2B40B6] focus:outline-none"
              />
              <select
                value={teacherAssignedSchoolId ? String(teacherAssignedSchoolId) : newCand.preferred_school_id}
                disabled={Boolean(teacherAssignedSchoolId)}
                onChange={(e) => setNewCand({...newCand, preferred_school_id: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] disabled:bg-slate-100 focus:border-[#2B40B6] focus:outline-none"
              >
                {!teacherAssignedSchoolId && <option value="">Preferred School (Optional)</option>}
                {schools
                  .filter((s) => !s.is_archived && (!teacherAssignedSchoolId || s.id === teacherAssignedSchoolId))
                  .map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </div>
            <button
              type="submit"
              className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
            >
              Save Candidate
            </button>
          </form>
          )}

          <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap flex-1 items-center gap-2">
                <input
                  placeholder="Search candidates by name, code, or JHS..."
                  value={candSearch}
                  onChange={(e) => setCandSearch(e.target.value)}
                  className="w-full max-w-xs rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <select
                  value={candRegion}
                  onChange={(e) => setCandRegion(e.target.value)}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  {regionOptions.map((r) => (
                    <option key={r} value={r}>
                      {r === 'All' ? 'All Regions' : r}
                    </option>
                  ))}
                </select>
                <select
                  value={candExamYear}
                  onChange={(e) => setCandExamYear(e.target.value)}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">All Years</option>
                  <option value="2026">2026</option>
                  <option value="2025">2025</option>
                  <option value="2024">2024</option>
                </select>
              </div>
              <button
                type="button"
                onClick={loadCandidates}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
              >
                Search / Refresh
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E0E0E1] bg-[#F2F2F2] text-[#151515]">
                  <tr>
                    <th className="py-2 pr-3 pl-2">Candidate ID</th>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Region</th>
                    <th className="py-2 pr-3">Exam Year</th>
                    <th className="py-2 pr-3">Aggregate</th>
                    <th className="py-2 pr-3">Preferred Programme</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E0E1]">
                  {candidates.map((c) => {
                    const cid = Number(c.id);
                    return (
                      <tr key={String(c.id)} className="hover:bg-[#F2F2F2]/70">
                        <td className="py-2.5 pr-3 pl-2 font-mono text-[#2B40B6]">{String(c.candidate_code)}</td>
                        <td className="py-2.5 pr-3 font-medium text-[#151515]">{String(c.full_name)}</td>
                        <td className="py-2.5 pr-3 text-[#424248]">{String(c.region)}</td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-[#424248]">{String(c.exam_year)}</td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-[#151515]">{String(c.aggregate_score ?? '—')}</td>
                        <td className="py-2.5 pr-3 text-[#424248]">{String(c.preferred_programme)}</td>
                        <td className="py-2.5 pr-3 text-[#424248]">{String(c.eligibility_status)}</td>
                        <td className="py-2.5 pr-2 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openCandidateModal(c)}
                            className="font-medium text-[#2B40B6] hover:text-[#0B0B60] hover:underline cursor-pointer"
                          >
                            View / Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => exportCandidatePdf(c)}
                            className="text-[#424248] hover:text-[#151515] hover:underline cursor-pointer"
                          >
                            PDF
                          </button>
                          {confirmArchiveCandId === cid ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleArchiveCandidate(cid)}
                                className="font-semibold text-red-700 hover:underline cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmArchiveCandId(null)}
                                className="text-[#5A5A62] hover:underline cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmArchiveCandId(cid)}
                              className="text-red-700 hover:underline cursor-pointer"
                            >
                              Archive
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 5. ADVERTISING & REVENUE */}
      {tab === 'ads' && !isAdmin && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
          Administrator privileges are required to view and manage Ads &amp; Revenue.
        </div>
      )}

      {tab === 'ads' && isAdmin && adsLoading && !adData && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl border border-[#E0E0E1] bg-white p-4" />
            ))}
          </div>
          <div className="h-64 animate-pulse rounded-xl border border-[#E0E0E1] bg-white p-6" />
        </div>
      )}

      {tab === 'ads' && isAdmin && adsError && !adData && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 space-y-3 text-sm text-red-900">
          <div className="font-display text-base font-semibold">Unable to Load Ads &amp; Revenue</div>
          <p className="text-xs text-red-800">{adsError}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadAds}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry Loading Ads &amp; Revenue
            </button>
            {adsError.toLowerCase().includes('401') && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-900 hover:bg-red-100 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign In Again
              </button>
            )}
          </div>
        </div>
      )}

      {tab === 'ads' && isAdmin && adData && (() => {
        const todayStr = adData.today || new Date().toISOString().slice(0, 10);
        const computedSummary = adData.summary || (() => {
          let totalAds = 0;
          let archivedCount = 0;
          let activeCount = 0;
          let scheduledCount = 0;
          let pendingCount = 0;
          let pausedCount = 0;
          let expiredCount = 0;
          let rejectedCount = 0;
          let sponsoredSchoolsCount = 0;
          let totalImpressions = 0;
          let totalClicks = 0;
          for (const a of adData.ads) {
            const isTest = Number(a.is_test_data || 0) === 1;
            const isArchived = Number(a.is_archived || 0) === 1;
            if (isTest) continue;
            totalImpressions += Number(a.recorded_impressions ?? 0);
            totalClicks += Number(a.recorded_clicks ?? 0);
            if (isArchived) {
              archivedCount += 1;
              continue;
            }
            totalAds += 1;
            const st = String(a.approval_status || 'Pending');
            const sd = String(a.start_date || '');
            const ed = String(a.end_date || '');
            if (a.school_id != null || String(a.format || '') === 'Sponsored School Profile') {
              sponsoredSchoolsCount += 1;
            }
            if (st === 'Pending') pendingCount += 1;
            else if (st === 'Paused') pausedCount += 1;
            else if (st === 'Rejected') rejectedCount += 1;
            else if (st === 'Expired' || (ed && ed < todayStr)) expiredCount += 1;
            else if (st === 'Approved' && sd && sd > todayStr) scheduledCount += 1;
            else if (st === 'Approved') activeCount += 1;
          }
          let recordedRevenueGhs = 0;
          let recordedPaymentsCount = 0;
          let pendingPaymentsGhs = 0;
          for (const p of adData.payments) {
            if (Number(p.is_test_data || 0) === 1) continue;
            const pst = String(p.status || '');
            const amt = Number(p.amount_ghs || 0);
            if (pst === 'Verified' || pst === 'Recorded') {
              recordedRevenueGhs += amt;
              recordedPaymentsCount += 1;
            } else if (pst === 'Pending') {
              pendingPaymentsGhs += amt;
            }
          }
          return {
            totalAds,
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
          };
        })();

        const filteredAds = adData.ads.filter((a) => {
          const isArchived = Number(a.is_archived || 0) === 1;
          const st = String(a.approval_status || 'Pending');
          const sd = String(a.start_date || '');
          const ed = String(a.end_date || '');
          const isDateExpired = st === 'Expired' || (Boolean(ed) && ed < todayStr);
          const isCurrentlyLive = !isArchived && st === 'Approved' && (!sd || sd <= todayStr) && (!ed || ed >= todayStr);

          if (adStatusFilter === 'Archived') {
            if (!isArchived) return false;
          } else {
            if (isArchived) return false;
            if (adStatusFilter === 'Active' && !isCurrentlyLive) return false;
            if (adStatusFilter === 'Pending' && st !== 'Pending') return false;
            if (adStatusFilter === 'Paused' && st !== 'Paused') return false;
            if (adStatusFilter === 'Expired' && !isDateExpired) return false;
            if (adStatusFilter === 'Rejected' && st !== 'Rejected') return false;
            if (
              adStatusFilter === 'Sponsored' &&
              a.school_id == null &&
              String(a.format || '') !== 'Sponsored School Profile'
            ) {
              return false;
            }
          }
          if (
            adPlacementFilter !== 'All' &&
            !extractAdPlacements(a).includes(adPlacementFilter)
          ) {
            return false;
          }
          const q = adSearch.trim().toLowerCase();
          if (q) {
            const hay = `${String(a.title || '')} ${String(a.advertiser_name || '')} ${String(a.school_name || '')} ${String(a.format || '')}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        const placementOptions = Array.from(
          new Set([
            ...AD_PLACEMENT_OPTIONS.map((o) => o.value),
            ...adData.ads.flatMap((a) => extractAdPlacements(a)),
          ])
        );

        const totalArchivedVisible = adData.ads.filter((a) => Number(a.is_archived || 0) === 1).length;

        return (
        <div className="space-y-6">
          {adsError && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
              <span>{adsError}</span>
              <button
                type="button"
                onClick={loadAds}
                className="font-semibold text-[#2B40B6] hover:underline cursor-pointer"
              >
                Retry Refresh
              </button>
            </div>
          )}

          {/* Genuine KPI Summary Strip (Strictly Real Database Events & Payments; Test/Demo Excluded) */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-4">
              <div className="text-xs text-[#5A5A62]">Genuine Campaigns</div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#0B0B60] tabular-nums">
                {computedSummary.totalAds}
              </div>
              <div className="mt-0.5 text-[11px] text-[#5A5A62] tabular-nums">
                {computedSummary.archivedCount ?? 0} archived · {computedSummary.sponsoredSchoolsCount} school link(s)
              </div>
            </div>
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-4">
              <div className="text-xs text-[#5A5A62]">Active Campaigns</div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                {computedSummary.activeCount}
              </div>
              <div className="mt-0.5 text-[11px] text-[#5A5A62] tabular-nums">
                {computedSummary.scheduledCount} scheduled upcoming
              </div>
            </div>
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-4">
              <div className="text-xs text-[#5A5A62]">Pending / Paused</div>
              <div className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
                {computedSummary.pendingCount} / {computedSummary.pausedCount}
              </div>
              <div className="mt-0.5 text-[11px] text-[#5A5A62] tabular-nums">
                {computedSummary.pendingCount} pending · {computedSummary.pausedCount} paused
              </div>
            </div>
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-4">
              <div className="text-xs text-[#5A5A62]">Expired / Rejected</div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#424248] tabular-nums">
                {computedSummary.expiredCount} / {computedSummary.rejectedCount}
              </div>
              <div className="mt-0.5 text-[11px] text-[#5A5A62]">Genuine status or window</div>
            </div>
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-4">
              <div className="text-xs text-[#5A5A62]">Recorded Events</div>
              <div className="mt-1 font-mono text-xl font-bold text-[#2B40B6] tabular-nums">
                {computedSummary.totalImpressions.toLocaleString()} / {computedSummary.totalClicks.toLocaleString()}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-[#5A5A62] tabular-nums">
                Genuine CTR: {computedSummary.ctrPercent.toFixed(2)}%
              </div>
            </div>
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-4">
              <div className="text-xs text-[#5A5A62]">Genuine Revenue</div>
              <div className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">
                GHS {Number(computedSummary.recordedRevenueGhs).toFixed(2)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#5A5A62] tabular-nums">
                {computedSummary.recordedPaymentsCount} genuine receipt(s)
              </div>
            </div>
          </div>

          {adData.testSummary && (adData.testSummary.testAdsCount > 0 || adData.testSummary.testPaymentsCount > 0) && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3">
              <div>
                <strong className="font-semibold">Test / Demo Data Preserved &amp; Separated:</strong>{' '}
                {adData.testSummary.testAdsCount} seeded demo campaign(s) ({adData.testSummary.testSeededImpressions} synthetic impressions / {adData.testSummary.testSeededClicks} synthetic clicks; {adData.testSummary.testTrackedImpressions} / {adData.testSummary.testTrackedClicks} tracked) and {adData.testSummary.testPaymentsCount} demo payment(s) (GHS {Number(adData.testSummary.testPaymentsGhs).toFixed(2)}) are preserved for reference, clearly badged as <span className="font-semibold">TEST / DEMO</span>, and excluded from genuine KPIs, CTR, and Revenue.
              </div>
            </div>
          )}

          {adData.gatewayConfig && (
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 text-xs text-[#424248] flex flex-wrap items-center justify-between gap-3">
              <div>
                <strong className="text-[#151515]">Sponsored Content &amp; Billing Policy:</strong> All placements render with an explicit{' '}
                <span className="font-semibold text-[#2B40B6]">Sponsored</span> disclosure. Revenue totals and event metrics exclude <span className="font-semibold">TEST / DEMO</span> data and preserve full audit history across archived campaigns.
              </div>
              <div className="flex flex-wrap gap-3 font-mono text-[11px]">
                <span className={adData.gatewayConfig.paystackConfigured ? 'text-emerald-700 font-semibold' : 'text-[#5A5A62]'}>
                  Paystack: {adData.gatewayConfig.paystackConfigured ? 'Active' : 'Pending Key'}
                </span>
                <span className={adData.gatewayConfig.flutterwaveConfigured ? 'text-emerald-700 font-semibold' : 'text-[#5A5A62]'}>
                  Flutterwave: {adData.gatewayConfig.flutterwaveConfigured ? 'Active' : 'Pending Key'}
                </span>
                <span className={adData.gatewayConfig.hubtelConfigured ? 'text-emerald-700 font-semibold' : 'text-[#5A5A62]'}>
                  Hubtel: {adData.gatewayConfig.hubtelConfigured ? 'Active' : 'Pending Key'}
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form onSubmit={handleCreateAd} className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-6 space-y-3">
              <h3 className="font-display text-lg font-semibold text-[#151515]">Create Educational Advertisement</h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {adData.advertisers && adData.advertisers.length > 0 && (
                  <select
                    aria-label="Select registered advertiser"
                    value={newAd.advertiser_id}
                    onChange={(e) => {
                      const adv = adData.advertisers?.find((x) => String(x.id) === e.target.value);
                      setNewAd({
                        ...newAd,
                        advertiser_id: e.target.value,
                        advertiser_name: adv ? String(adv.organization_name) : newAd.advertiser_name,
                      });
                    }}
                    className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="">Registered Advertiser (Optional — or type below)...</option>
                    {adData.advertisers.map((adv) => (
                      <option key={String(adv.id)} value={String(adv.id)}>
                        {String(adv.organization_name)} ({String(adv.category)}){Number(adv.is_test_data || 0) === 1 ? ' [TEST/DEMO]' : ''}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  required
                  placeholder="Advertiser Name *"
                  value={newAd.advertiser_name}
                  onChange={(e) => setNewAd({...newAd, advertiser_name: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  required
                  placeholder="Campaign Title *"
                  value={newAd.title}
                  onChange={(e) => setNewAd({...newAd, title: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <select
                  aria-label="Campaign format"
                  value={newAd.format}
                  onChange={(e) => setNewAd({...newAd, format: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Educational Banner">Educational Banner</option>
                  <option value="Sponsored School Profile">Sponsored School Profile</option>
                  <option value="Admission Announcement">Admission Announcement</option>
                  <option value="Open-Day Promotion">Open-Day Promotion</option>
                  <option value="Sponsored Programme">Sponsored Programme</option>
                  <option value="Product Promotion">Educational Product Promotion</option>
                  <option value="Advertiser Listing">Advertiser Listing</option>
                </select>
                <PlacementMultiSelect
                  idPrefix="create-ad-placement"
                  selected={newAd.placements}
                  onChange={(placements) => setNewAd({...newAd, placements})}
                />
                <select
                  aria-label="Sponsored school promotion link"
                  value={newAd.school_id}
                  onChange={(e) => setNewAd({...newAd, school_id: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="">Link Sponsored Institution (Optional)...</option>
                  {schools
                    .filter((s) => !s.is_archived)
                    .map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.name} ({s.region})
                      </option>
                    ))}
                </select>
                <select
                  aria-label="Initial campaign status"
                  value={newAd.approval_status}
                  onChange={(e) => setNewAd({...newAd, approval_status: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Approved">Status: Approved (Active if in dates)</option>
                  <option value="Pending">Status: Pending Review</option>
                  <option value="Paused">Status: Paused</option>
                </select>
                <div>
                  <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">Start Date *</label>
                  <input
                    required
                    type="date"
                    value={newAd.start_date}
                    onChange={(e) => setNewAd({...newAd, start_date: e.target.value})}
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">End Date *</label>
                  <input
                    required
                    type="date"
                    value={newAd.end_date}
                    onChange={(e) => setNewAd({...newAd, end_date: e.target.value})}
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Agreed Campaign Fee (GHS)"
                  value={newAd.fee_ghs}
                  onChange={(e) => setNewAd({...newAd, fee_ghs: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] tabular-nums focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  required
                  type="text"
                  placeholder="Destination URL (https://..., http://..., or #prospectus)"
                  value={newAd.destination_url}
                  onChange={(e) => setNewAd({...newAd, destination_url: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <label className="sm:col-span-2 flex items-center gap-2 rounded-lg border border-[#E0E0E1] bg-[#F8F9FC] px-3 py-2 text-xs text-[#424248] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newAd.is_test_data}
                    onChange={(e) => setNewAd({...newAd, is_test_data: e.target.checked})}
                    className="h-4 w-4 accent-[#2B40B6] cursor-pointer"
                  />
                  <span>Classify as <strong>Test / Demo</strong> campaign (exclude from genuine KPIs, CTR &amp; Revenue)</span>
                </label>
                <div className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-2.5 space-y-2">
                  <label className="block text-[11px] font-medium text-[#151515]">
                    Upload Banner / Material Image (PNG, JPG, WEBP) or Paste URL
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp"
                      onChange={handleAdBannerUpload}
                      className="text-[11px] text-[#424248]"
                    />
                    <input
                      placeholder="Banner URL (/uploads/... or https://...)"
                      value={newAd.banner_url}
                      onChange={(e) => setNewAd({...newAd, banner_url: e.target.value})}
                      className="flex-1 min-w-[180px] rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                    />
                  </div>
                  {sanitizeExternalUrl(newAd.banner_url, false, true) && (
                    <div className="flex items-center gap-3 pt-1">
                      <img
                        src={apiUrl(sanitizeExternalUrl(newAd.banner_url, false, true) || '') || undefined}
                        alt="Banner preview"
                        referrerPolicy="no-referrer"
                        className="h-12 w-20 rounded border border-[#E0E0E1] bg-white object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setNewAd({...newAd, banner_url: ''})}
                        className="text-[11px] font-medium text-red-700 hover:underline cursor-pointer"
                      >
                        Remove Banner
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <textarea
                required
                rows={2}
                placeholder="Safe, age-appropriate educational description..."
                value={newAd.description}
                onChange={(e) => setNewAd({...newAd, description: e.target.value})}
                className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Create Campaign
              </button>
            </form>

            <form onSubmit={handleRecordPayment} className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#151515]">Record Payment &amp; Revenue Exports</h3>
                  <p className="text-[11px] text-[#5A5A62]">
                    Record actual received campaign payments or export genuine performance &amp; billing reports.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const dl = await authDownload('/api/admin/export/ad-revenue.csv', 'edutrust-ghana-ad-revenue.csv');
                      if (!dl.ok) flash(false, dl.error || 'Could not export CSV.');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> CSV
                  </button>
                  <button
                    type="button"
                    onClick={exportRevenuePdf}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
                  >
                    <FileDown className="h-3.5 w-3.5" /> PDF
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <select
                  required
                  aria-label="Campaign for payment"
                  value={newPay.advertisement_id}
                  onChange={(e) => setNewPay({...newPay, advertisement_id: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="">Select Campaign...</option>
                  {adData.ads.map((a) => (
                    <option key={String(a.id)} value={String(a.id)}>
                      {String(a.advertiser_name)} — {String(a.title)}
                      {Number(a.is_test_data || 0) === 1 ? ' [TEST/DEMO]' : ''}
                      {Number(a.is_archived || 0) === 1 ? ' [Archived]' : ''}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Payment provider"
                  value={newPay.provider}
                  onChange={(e) => setNewPay({...newPay, provider: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Manual">Manual Receipt (Authorised)</option>
                  <option value="Paystack">Paystack (Pending Webhook)</option>
                  <option value="Hubtel">Hubtel (Pending Webhook)</option>
                  <option value="Flutterwave">Flutterwave (Pending Webhook)</option>
                </select>
                <input
                  required
                  placeholder="Receipt / Transaction Ref *"
                  value={newPay.reference}
                  onChange={(e) => setNewPay({...newPay, reference: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="Amount (GHS) *"
                  value={newPay.amount_ghs}
                  onChange={(e) => setNewPay({...newPay, amount_ghs: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] tabular-nums focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  placeholder="Billing / invoice notes (optional)"
                  value={newPay.notes}
                  onChange={(e) => setNewPay({...newPay, notes: e.target.value})}
                  className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Record Payment
              </button>
              <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="text-[#424248]">
                  Genuine Recorded Revenue ({computedSummary.recordedPaymentsCount} receipt{computedSummary.recordedPaymentsCount === 1 ? '' : 's'}):
                </span>
                <span className="font-mono font-bold text-emerald-700 tabular-nums">
                  GHS {Number(computedSummary.recordedRevenueGhs).toFixed(2)}
                </span>
              </div>
              {computedSummary.pendingPaymentsGhs > 0 && (
                <div className="text-[11px] text-[#5A5A62] tabular-nums">
                  Unconfirmed Genuine Gateway Intents (Pending Webhook): GHS {Number(computedSummary.pendingPaymentsGhs).toFixed(2)}
                </div>
              )}
            </form>
          </div>

          {/* Campaigns Management & Filter Bar */}
          <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
            <div className="border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-display text-sm font-semibold text-[#151515]">
                    Advertisements &amp; Sponsored Institution Campaigns ({filteredAds.length} shown · {totalArchivedVisible} archived)
                  </h4>
                  <p className="text-[11px] text-[#5A5A62]">
                    Archive or restore campaigns safely without erasing payment records or event history. Counts reflect genuine recorded events.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadAds}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Refresh
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white p-1">
                  {(['All', 'Active', 'Pending', 'Paused', 'Expired', 'Rejected', 'Sponsored', 'Archived'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setAdStatusFilter(st)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                        adStatusFilter === st
                          ? 'bg-[#2B40B6] text-white'
                          : 'text-[#424248] hover:bg-[#F2F2F2]'
                      }`}
                    >
                      {st === 'Sponsored'
                        ? 'Sponsored Schools'
                        : st === 'Archived'
                          ? `Archived (${totalArchivedVisible})`
                          : st}
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Filter by placement"
                  value={adPlacementFilter}
                  onChange={(e) => setAdPlacementFilter(e.target.value)}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">All Placements</option>
                  {placementOptions.map((pl) => (
                    <option key={pl} value={pl}>
                      {formatPlacementLabel(pl)}
                    </option>
                  ))}
                </select>
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#5A5A62]" />
                  <input
                    type="search"
                    placeholder="Search advertiser, campaign title, or school..."
                    value={adSearch}
                    onChange={(e) => setAdSearch(e.target.value)}
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white pl-8 pr-3 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {filteredAds.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5A5A62]">
                {adData.ads.length === 0
                  ? 'No advertisements created yet. Use the form above to publish your first sponsored campaign.'
                  : adStatusFilter === 'Archived'
                    ? 'No archived advertisement campaigns.'
                    : 'No campaigns match the current status, placement, or search filters.'}
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                  <tr>
                    <th className="p-3">Banner &amp; Advertiser</th>
                    <th className="p-3">Campaign, Placement &amp; Dates</th>
                    <th className="p-3 text-right">Recorded Imp / Clicks / CTR</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Moderation, Edit &amp; Archive</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E0E1]">
                  {filteredAds.map((a) => {
                    const aid = Number(a.id);
                    const isTest = Number(a.is_test_data || 0) === 1;
                    const isArchived = Number(a.is_archived || 0) === 1;
                    const imp = Number(a.recorded_impressions ?? 0);
                    const clk = Number(a.recorded_clicks ?? 0);
                    const ctr = imp > 0 ? ((clk / imp) * 100).toFixed(2) : '0.00';
                    const legacyImp = Number(a.impressions_count || 0);
                    const legacyClk = Number(a.clicks_count || 0);
                    const bannerUrl = sanitizeExternalUrl(String(a.banner_url || ''), false, true);
                    const approvalStatus = String(a.approval_status || 'Pending');
                    const sd = String(a.start_date || '');
                    const ed = String(a.end_date || '');
                    const windowNote =
                      !isArchived && approvalStatus === 'Approved' && sd && sd > todayStr
                        ? 'Scheduled'
                        : !isArchived && approvalStatus === 'Approved' && ed && ed < todayStr
                          ? 'Window Ended'
                          : !isArchived && approvalStatus === 'Approved'
                            ? 'Live Now'
                            : null;
                    return (
                      <tr key={String(a.id)} className={isArchived ? 'bg-[#F8F9FC]/70 hover:bg-[#F2F2F2]' : 'hover:bg-[#F2F2F2]/70'}>
                        <td className="p-3">
                          <div className="flex items-start gap-2.5">
                            {bannerUrl && (
                              <img
                                src={apiUrl(bannerUrl)}
                                alt={`${String(a.title)} banner`}
                                referrerPolicy="no-referrer"
                                className="h-10 w-16 shrink-0 rounded border border-[#E0E0E1] bg-[#F2F2F2] object-cover"
                              />
                            )}
                            <div>
                              <div className="font-medium text-[#151515] flex flex-wrap items-center gap-1.5">
                                <span>{String(a.advertiser_name)}</span>
                                {isTest && (
                                  <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-900">
                                    TEST / DEMO
                                  </span>
                                )}
                                {isArchived && (
                                  <span className="rounded border border-[#E0E0E1] bg-[#F2F2F2] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#5A5A62]">
                                    Archived
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#5A5A62]">
                                {String(a.format)} · <span className="font-semibold text-[#2B40B6]">Sponsored</span>
                              </div>
                              {Boolean(a.school_name) && (
                                <div className="text-[11px] font-medium text-[#0B0B60]">
                                  School: {String(a.school_name)}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-medium text-[#151515]">{String(a.title)}</div>
                          <div className="text-[#5A5A62]">
                            {extractAdPlacements(a).map(formatPlacementLabel).join(', ')} · Fee GHS{' '}
                            {Number(a.fee_ghs || 0).toFixed(2)}
                          </div>
                          <div className="font-mono text-[11px] text-[#5A5A62] tabular-nums">
                            {sd} → {ed}
                            {windowNote ? ` (${windowNote})` : ''}
                          </div>
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums text-[#424248]">
                          <div>
                            {imp.toLocaleString()} / {clk.toLocaleString()}{' '}
                            <span className="font-semibold text-[#2B40B6]">({ctr}%)</span>
                          </div>
                          {isTest && (legacyImp > imp || legacyClk > clk) && (
                            <div className="text-[10px] text-amber-800">
                              Seeded demo counters: {legacyImp} / {legacyClk} (excluded)
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <span
                            className={`font-semibold ${
                              isArchived
                                ? 'text-[#5A5A62]'
                                : approvalStatus === 'Approved' && windowNote === 'Live Now'
                                  ? 'text-emerald-700'
                                  : approvalStatus === 'Paused' || approvalStatus === 'Pending'
                                    ? 'text-amber-700'
                                    : approvalStatus === 'Rejected'
                                      ? 'text-red-700'
                                      : 'text-[#5A5A62]'
                            }`}
                          >
                            {isArchived ? `Archived (${approvalStatus})` : approvalStatus}
                          </span>
                        </td>
                        <td className="p-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            aria-label={`Edit campaign ${String(a.title)}`}
                            data-testid={`edit-campaign-${aid}`}
                            onClick={() => openCampaignEditModal(a)}
                            className="inline-flex items-center gap-0.5 font-medium text-[#0B0B60] hover:underline cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Edit Campaign
                          </button>
                          {!isArchived && approvalStatus !== 'Approved' && (
                            <button
                              type="button"
                              onClick={() => handleAdStatus(aid, 'Approved')}
                              className="font-medium text-[#2B40B6] hover:text-[#0B0B60] hover:underline cursor-pointer"
                            >
                              Activate
                            </button>
                          )}
                          {!isArchived && approvalStatus !== 'Paused' && (
                            <button
                              type="button"
                              onClick={() => handleAdStatus(aid, 'Paused')}
                              className="text-amber-700 hover:underline cursor-pointer"
                            >
                              Pause
                            </button>
                          )}
                          {!isArchived && approvalStatus !== 'Expired' && (
                            <button
                              type="button"
                              onClick={() => handleAdStatus(aid, 'Expired')}
                              className="text-[#5A5A62] hover:underline cursor-pointer"
                            >
                              Expire
                            </button>
                          )}
                          {!isArchived && approvalStatus !== 'Rejected' && (
                            <button
                              type="button"
                              onClick={() => handleAdStatus(aid, 'Rejected')}
                              className="text-red-700 hover:underline cursor-pointer"
                            >
                              Reject
                            </button>
                          )}
                          {isArchived ? (
                            <button
                              type="button"
                              onClick={() => handleRestoreAd(aid)}
                              className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Restore
                            </button>
                          ) : confirmArchiveAdId === aid ? (
                            <span className="inline-flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                onClick={() => handleArchiveAd(aid)}
                                className="font-semibold text-amber-800 hover:underline cursor-pointer"
                              >
                                Confirm Archive
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmArchiveAdId(null)}
                                className="text-[#5A5A62] hover:underline cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Archive advertisement ${String(a.title)}`}
                              onClick={() => setConfirmArchiveAdId(aid)}
                              className="inline-flex items-center gap-1 text-[#5A5A62] hover:text-amber-800 cursor-pointer"
                            >
                              <Archive className="h-3.5 w-3.5" /> Archive
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Campaign Performance Report by Placement */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white lg:col-span-6">
              <div className="border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
                <h4 className="font-display text-sm font-semibold text-[#151515]">
                  Campaign Performance Report by Placement
                </h4>
                <p className="text-[11px] text-[#5A5A62]">
                  Aggregated strictly from genuine recorded impression and click events (Test/Demo excluded).
                </p>
              </div>
              {!adData.placementBreakdown || adData.placementBreakdown.length === 0 ? (
                <p className="p-4 text-xs text-[#5A5A62]">No genuine placement performance events recorded yet.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                    <tr>
                      <th className="p-3">Placement</th>
                      <th className="p-3 text-right">Campaigns (Live)</th>
                      <th className="p-3 text-right">Impressions</th>
                      <th className="p-3 text-right">Clicks</th>
                      <th className="p-3 text-right">CTR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E0E0E1]">
                    {adData.placementBreakdown.map((row) => (
                      <tr key={row.placement} className="hover:bg-[#F2F2F2]/60">
                        <td className="p-3 font-medium text-[#151515]">
                          {formatPlacementLabel(row.placement)}
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums text-[#424248]">
                          {row.campaigns} ({row.active})
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums text-[#151515]">
                          {row.impressions.toLocaleString()}
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums text-[#151515]">
                          {row.clicks.toLocaleString()}
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums font-semibold text-[#2B40B6]">
                          {Number(row.ctrPercent).toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Sponsored Institution Listings Summary */}
            <div className="rounded-xl border border-[#E0E0E1] bg-white lg:col-span-6 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
                <div>
                  <h4 className="font-display text-sm font-semibold text-[#151515]">
                    Sponsored Institution Listings ({computedSummary.sponsoredSchoolsCount})
                  </h4>
                  <p className="text-[11px] text-[#5A5A62]">
                    Non-archived institutions linked to sponsored campaigns carry an explicit Sponsored label in the directory.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTab('schools');
                    setAdminFeaturedOnly(true);
                  }}
                  className="rounded-lg border border-[#2B40B6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                >
                  Featured Schools
                </button>
              </div>
              <div className="p-4 space-y-2 text-xs flex-1">
                {adData.ads.filter(
                  (a) =>
                    Number(a.is_archived || 0) === 0 &&
                    (a.school_id != null || String(a.format || '') === 'Sponsored School Profile')
                ).length === 0 ? (
                  <p className="text-[#5A5A62]">
                    No active sponsored institution campaigns linked yet. Select a school in the Create Campaign or Edit Campaign form to sponsor an institution profile.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E0E0E1]">
                    {adData.ads
                      .filter(
                        (a) =>
                          Number(a.is_archived || 0) === 0 &&
                          (a.school_id != null || String(a.format || '') === 'Sponsored School Profile')
                      )
                      .slice(0, 6)
                      .map((sa) => {
                        const said = Number(sa.id);
                        const saStatus = String(sa.approval_status || 'Pending');
                        return (
                          <div key={String(sa.id)} className="flex flex-wrap items-center justify-between gap-2 py-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-[#151515] truncate">
                                {sa.school_name ? String(sa.school_name) : String(sa.title)}
                              </div>
                              <div className="text-[11px] text-[#5A5A62] truncate">
                                Sponsored · {String(sa.advertiser_name)} · {String(sa.start_date)} → {String(sa.end_date)}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-semibold text-[#2B40B6]">{saStatus}</span>
                              <button
                                type="button"
                                aria-label={`Edit sponsored campaign ${String(sa.title)}`}
                                onClick={() => openCampaignEditModal(sa)}
                                className="font-medium text-[#0B0B60] hover:underline cursor-pointer"
                              >
                                Edit Campaign
                              </button>
                              {saStatus !== 'Approved' ? (
                                <button
                                  type="button"
                                  onClick={() => handleAdStatus(said, 'Approved')}
                                  className="font-medium text-[#2B40B6] hover:underline cursor-pointer"
                                >
                                  Activate
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleAdStatus(said, 'Paused')}
                                  className="font-medium text-amber-700 hover:underline cursor-pointer"
                                >
                                  Pause
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Recorded Billing & Revenue Ledger (Preserved permanently across archive/restore; Test/Demo badged & excluded from Genuine Total) */}
          <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
              <div>
                <h4 className="font-display text-sm font-semibold text-[#151515]">
                  Recorded Advertising Payments &amp; Billing Ledger ({adData.payments.length})
                </h4>
                <p className="text-[11px] text-[#5A5A62]">
                  All payment records are preserved permanently (including archived campaigns). Genuine total excludes TEST / DEMO rows.
                </p>
              </div>
              <div className="font-mono text-xs font-bold text-emerald-700 tabular-nums">
                Genuine Verified / Recorded Total: GHS {Number(computedSummary.recordedRevenueGhs).toFixed(2)}
              </div>
            </div>
            {adData.payments.length === 0 ? (
              <p className="p-4 text-xs text-[#5A5A62]">
                No recorded payment or campaign billing records exist yet. Total Genuine Revenue: GHS 0.00.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                  <tr>
                    <th className="p-3">Reference</th>
                    <th className="p-3">Campaign &amp; Classification</th>
                    <th className="p-3">Provider</th>
                    <th className="p-3 text-right">Amount (GHS)</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Recorded At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E0E1]">
                  {adData.payments.map((p) => {
                    const isTestPay = Number(p.is_test_data || 0) === 1;
                    const isCampaignArchived = Number(p.campaign_archived || 0) === 1;
                    return (
                      <tr key={String(p.id)} className={isTestPay ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-[#F2F2F2]/60'}>
                        <td className="p-3 font-mono text-[#2B40B6]">{String(p.reference)}</td>
                        <td className="p-3 text-[#151515]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{String(p.advertiser_name)} — {String(p.ad_title)}</span>
                            {isTestPay ? (
                              <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-900">
                                TEST / DEMO
                              </span>
                            ) : (
                              <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                Genuine
                              </span>
                            )}
                            {isCampaignArchived && (
                              <span className="rounded border border-[#E0E0E1] bg-[#F2F2F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#5A5A62]">
                                Archived Campaign
                              </span>
                            )}
                          </div>
                          {Boolean(p.notes) && <div className="text-[11px] text-[#5A5A62]">{String(p.notes)}</div>}
                        </td>
                        <td className="p-3 text-[#424248]">{String(p.provider)}</td>
                        <td className="p-3 text-right font-mono tabular-nums font-semibold text-[#151515]">
                          {Number(p.amount_ghs).toFixed(2)}
                        </td>
                        <td className="p-3 font-semibold text-[#151515]">{String(p.status)}</td>
                        <td className="p-3 font-mono text-[#5A5A62] tabular-nums">{String(p.paid_at || '').slice(0, 16)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Registered Advertisers Directory & Quick Registration */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form onSubmit={handleRegisterAdvertiser} className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-5 space-y-3">
              <h4 className="font-display text-base font-semibold text-[#151515]">Register Advertiser</h4>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  required
                  placeholder="Organisation Name *"
                  value={newAdvertiser.organization_name}
                  onChange={(e) => setNewAdvertiser({...newAdvertiser, organization_name: e.target.value})}
                  className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <select
                  aria-label="Advertiser category"
                  value={newAdvertiser.category}
                  onChange={(e) => setNewAdvertiser({...newAdvertiser, category: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="SHS / School">SHS / School</option>
                  <option value="University">University / Tertiary</option>
                  <option value="TVET Institution">Accredited TVET</option>
                  <option value="Bookshop / Publisher">Publisher / Bookshop</option>
                  <option value="Tutoring / STEM">Tutoring / STEM</option>
                  <option value="EdTech">Educational Technology</option>
                </select>
                <input
                  required
                  placeholder="Contact Person *"
                  value={newAdvertiser.contact_name}
                  onChange={(e) => setNewAdvertiser({...newAdvertiser, contact_name: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  required
                  type="email"
                  placeholder="Contact Email *"
                  value={newAdvertiser.contact_email}
                  onChange={(e) => setNewAdvertiser({...newAdvertiser, contact_email: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  placeholder="Phone / WhatsApp"
                  value={newAdvertiser.contact_phone}
                  onChange={(e) => setNewAdvertiser({...newAdvertiser, contact_phone: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  placeholder="Website (https://...)"
                  value={newAdvertiser.website}
                  onChange={(e) => setNewAdvertiser({...newAdvertiser, website: e.target.value})}
                  className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Save Advertiser
              </button>
            </form>

            <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white lg:col-span-7">
              <div className="border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
                <h4 className="font-display text-sm font-semibold text-[#151515]">
                  Registered Advertisers ({adData.advertisers?.length || 0})
                </h4>
              </div>
              {!adData.advertisers || adData.advertisers.length === 0 ? (
                <p className="p-4 text-xs text-[#5A5A62]">No registered advertisers yet.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                    <tr>
                      <th className="p-3">Organisation</th>
                      <th className="p-3">Contact</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E0E0E1]">
                    {adData.advertisers.map((adv) => {
                      const verified = Number(adv.is_verified) === 1;
                      const isTestAdv = Number(adv.is_test_data || 0) === 1;
                      return (
                        <tr key={String(adv.id)} className={isTestAdv ? 'bg-amber-50/30 hover:bg-amber-50/60' : 'hover:bg-[#F2F2F2]/60'}>
                          <td className="p-3 font-medium text-[#151515]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{String(adv.organization_name)}</span>
                              {isTestAdv && (
                                <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-900">
                                  TEST / DEMO
                                </span>
                              )}
                            </div>
                            <div className="text-[#5A5A62]">{String(adv.category)}</div>
                          </td>
                          <td className="p-3 text-[#424248]">
                            {String(adv.contact_name)}
                            <div className="text-[#5A5A62]">
                              {String(adv.contact_email)}
                              {adv.contact_phone ? ` · ${String(adv.contact_phone)}` : ''}
                            </div>
                          </td>
                          <td className="p-3 font-semibold text-[#151515]">
                            {verified ? 'Verified' : 'Unverified'}
                          </td>
                          <td className="p-3 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              aria-label={`Edit advertiser ${String(adv.organization_name)}`}
                              data-testid={`edit-advertiser-${Number(adv.id)}`}
                              onClick={() => openAdvertiserEditModal(adv)}
                              className="inline-flex items-center gap-0.5 font-medium text-[#0B0B60] hover:underline cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" /> Edit Advertiser
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleAdvertiser(Number(adv.id), verified)}
                              className="font-medium text-[#2B40B6] hover:underline cursor-pointer"
                            >
                              {verified ? 'Unverify' : 'Verify'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Advertising Enquiries Moderation */}
          <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
            <div className="border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
              <h4 className="font-display text-sm font-semibold text-[#151515]">
                Submitted Advertising Enquiries ({adData.enquiries.length})
              </h4>
            </div>
            {adData.enquiries.length === 0 ? (
              <p className="p-4 text-xs text-[#5A5A62]">No advertising enquiries submitted yet.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                  <tr>
                    <th className="p-3">Organisation &amp; Contact</th>
                    <th className="p-3">Format &amp; Placement</th>
                    <th className="p-3">Message</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Moderation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E0E1]">
                  {adData.enquiries.map((enq) => (
                    <tr key={String(enq.id)} className="hover:bg-[#F2F2F2]/60">
                      <td className="p-3">
                        <div className="font-semibold text-[#151515]">{String(enq.organization_name)}</div>
                        <div className="text-[#5A5A62]">
                          {String(enq.contact_name)} · {String(enq.contact_email)}{' '}
                          {enq.contact_phone ? `· ${String(enq.contact_phone)}` : ''}
                        </div>
                      </td>
                      <td className="p-3 text-[#424248]">
                        {String(enq.desired_format)} · {String(enq.desired_placement)}
                        {enq.category ? ` (${String(enq.category)})` : ''}
                      </td>
                      <td className="p-3 text-[#424248] max-w-xs">{String(enq.message)}</td>
                      <td className="p-3 font-semibold text-[#151515]">{String(enq.status)}</td>
                      <td className="p-3 text-right space-x-2 whitespace-nowrap">
                        {(['Contacted', 'Approved', 'Declined'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleEnquiryStatus(Number(enq.id), st)}
                            className="font-medium text-[#2B40B6] hover:underline cursor-pointer"
                          >
                            {st}
                          </button>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        );
      })()}

      {/* 6. SUPPORT TICKETS, COMPLAINTS & HELP CENTRE FAQS */}
      {tab === 'support' && isAdmin && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E0E0E1] bg-white p-4">
            <div className="inline-flex flex-wrap gap-1 rounded-lg bg-[#F2F2F2] p-1">
              <button
                type="button"
                onClick={() => setSupportSubTab('tickets')}
                className={`rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                  supportSubTab === 'tickets' ? 'bg-[#2B40B6] text-white' : 'text-[#151515] hover:bg-white'
                }`}
              >
                Tickets &amp; Complaints ({tickets.length})
              </button>
              <button
                type="button"
                onClick={() => setSupportSubTab('faqs')}
                className={`rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                  supportSubTab === 'faqs' ? 'bg-[#2B40B6] text-white' : 'text-[#151515] hover:bg-white'
                }`}
              >
                Help Centre FAQs ({faqsList.length})
              </button>
              <button
                type="button"
                onClick={() => setSupportSubTab('privacy')}
                className={`rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                  supportSubTab === 'privacy' ? 'bg-[#2B40B6] text-white' : 'text-[#151515] hover:bg-white'
                }`}
              >
                Privacy &amp; Retention ({privacySummary?.openRequestsCount ?? privacyRequestsAdmin.length})
              </button>
            </div>

            {supportSubTab === 'tickets' && (
              <button
                type="button"
                onClick={() => void authDownload('/api/admin/support/export.csv', 'edutrust-support-records.csv')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6] hover:text-[#2B40B6] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Support CSV</span>
              </button>
            )}
          </div>

          {supportSubTab === 'tickets' && (() => {
            const complaintCategories = new Set([
              'Incorrect Information',
              'Report Suspicious Advertisement',
              'Complaint / Safeguarding',
              'School Update Request',
              'Privacy & Data Request',
            ]);
            const filteredTickets = tickets.filter((t) => {
              if (ticketFilterView === 'complaints' && !complaintCategories.has(t.category)) return false;
              if (ticketFilterStatus !== 'All' && t.status !== ticketFilterStatus) return false;
              if (ticketSearch.trim()) {
                const q = ticketSearch.trim().toLowerCase();
                const hay = [
                  t.ticket_code,
                  t.category,
                  t.subject,
                  t.sender_name,
                  t.sender_email,
                  t.target_reference,
                  t.assigned_to_name || '',
                ]
                  .join(' ')
                  .toLowerCase();
                if (!hay.includes(q)) return false;
              }
              return true;
            });

            return (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#E0E0E1] bg-white p-4">
                  <div className="inline-flex rounded-lg bg-[#F2F2F2] p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setTicketFilterView('all')}
                      className={`rounded-md px-3 py-1.5 font-semibold cursor-pointer ${
                        ticketFilterView === 'all' ? 'bg-white text-[#0B0B60] shadow-xs' : 'text-[#424248]'
                      }`}
                    >
                      All Requests ({tickets.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTicketFilterView('complaints')}
                      className={`rounded-md px-3 py-1.5 font-semibold cursor-pointer ${
                        ticketFilterView === 'complaints' ? 'bg-white text-[#0B0B60] shadow-xs' : 'text-[#424248]'
                      }`}
                    >
                      Complaints &amp; Reports ({tickets.filter((t) => complaintCategories.has(t.category)).length})
                    </button>
                  </div>

                  <select
                    aria-label="Filter tickets by status"
                    value={ticketFilterStatus}
                    onChange={(e) => setTicketFilterStatus(e.target.value)}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515]"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Open">Open</option>
                    <option value="In Review">In Review</option>
                    <option value="Awaiting User">Awaiting User</option>
                    <option value="Resolved">Resolved</option>
                    <option value="Closed">Closed</option>
                  </select>

                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#5A5A62]" />
                    <input
                      type="text"
                      value={ticketSearch}
                      onChange={(e) => setTicketSearch(e.target.value)}
                      placeholder="Search code, sender, subject, school/ad reference..."
                      className="w-full rounded-lg border border-[#E0E0E1] bg-white pl-8 pr-3 py-2 text-xs text-[#151515]"
                    />
                  </div>
                </div>

                {filteredTickets.length === 0 ? (
                  <div className="rounded-xl border border-[#E0E0E1] bg-white p-8 text-center text-sm text-[#424248]">
                    No matching support tickets or complaints found.
                  </div>
                ) : (
                  filteredTickets.map((t) => {
                    const tid = t.id;
                    const currentStatus = ticketStatuses[tid] ?? t.status;
                    const currentPriority = ticketPriorities[tid] ?? t.priority ?? 'Normal';
                    const currentAssignee =
                      ticketAssignees[tid] ?? (t.assigned_to ? String(t.assigned_to) : '');
                    const replyDraft = ticketReplies[tid] ?? '';

                    return (
                      <div key={tid} className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold text-[#2B40B6]">{t.ticket_code}</span>
                            <span className="text-[#5A5A62]">· {t.category}</span>
                            <span className="text-[#5A5A62]">· Priority: {t.priority || 'Normal'}</span>
                            {t.assigned_to_name && (
                              <span className="text-[#15803D] font-medium">· Assigned: {t.assigned_to_name}</span>
                            )}
                          </div>
                          <span className="font-semibold text-[#151515] tabular-nums">
                            {t.status} · {t.updated_at?.slice(0, 16).replace('T', ' ')}
                          </span>
                        </div>

                        <div>
                          <h4 className="font-display text-base font-semibold text-[#151515]">{t.subject}</h4>
                          {t.target_reference && (
                            <p className="mt-0.5 text-xs font-medium text-[#2B40B6]">
                              Reported Reference: {t.target_reference}
                            </p>
                          )}
                          <p className="mt-1.5 text-sm leading-relaxed text-[#424248]">{t.message}</p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A5A62]">
                          <span>
                            From: <strong className="text-[#151515]">{t.sender_name}</strong> ({t.sender_email})
                            {t.sender_phone ? ` · ${t.sender_phone}` : ''}
                          </span>
                          {t.attachment_name && (
                            <button
                              type="button"
                              onClick={() =>
                                void authDownload(`/api/admin/support/${tid}/attachment`, t.attachment_name)
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-[#2B40B6]/30 bg-[#2B40B6]/5 px-2.5 py-1 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6]/10 cursor-pointer"
                            >
                              <FileDown className="h-3.5 w-3.5" />
                              <span>{t.attachment_name}</span>
                            </button>
                          )}
                        </div>

                        {Array.isArray(t.messages) && t.messages.length > 0 && (
                          <div className="rounded-lg border border-[#E0E0E1] bg-[#F8F9FC] p-3 space-y-2">
                            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5A5A62]">
                              Confidential Conversation Log ({t.messages.length})
                            </div>
                            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                              {t.messages.map((m) => (
                                <div
                                  key={m.id}
                                  className={`rounded-lg px-3 py-2 text-xs ${
                                    m.sender_role === 'staff'
                                      ? 'border border-[#2B40B6]/20 bg-white text-[#151515]'
                                      : 'border border-[#E0E0E1] bg-[#F2F2F2] text-[#424248]'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2 font-semibold">
                                    <span>
                                      {m.sender_name}{' '}
                                      <span className="font-normal text-[#5A5A62]">
                                        ({m.sender_role === 'staff' ? 'Support Staff' : 'Submitter'})
                                      </span>
                                    </span>
                                    <span className="font-normal text-[11px] text-[#5A5A62] tabular-nums">
                                      {m.created_at?.slice(0, 16).replace('T', ' ')}
                                    </span>
                                  </div>
                                  <p className="mt-1 leading-relaxed">{m.body}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-2.5 pt-2 sm:grid-cols-3">
                          <select
                            aria-label="Ticket status"
                            value={currentStatus}
                            onChange={(e) => setTicketStatuses({...ticketStatuses, [tid]: e.target.value})}
                            className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-2 text-xs text-[#151515]"
                          >
                            <option value="Open">Open</option>
                            <option value="In Review">In Review</option>
                            <option value="Awaiting User">Awaiting User</option>
                            <option value="Resolved">Resolved</option>
                            <option value="Closed">Closed</option>
                          </select>
                          <select
                            aria-label="Ticket priority"
                            value={currentPriority}
                            onChange={(e) => setTicketPriorities({...ticketPriorities, [tid]: e.target.value})}
                            className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-2 text-xs text-[#151515]"
                          >
                            <option value="Low">Priority: Low</option>
                            <option value="Normal">Priority: Normal</option>
                            <option value="High">Priority: High</option>
                            <option value="Urgent">Priority: Urgent</option>
                          </select>
                          <select
                            aria-label="Assign support ticket"
                            value={currentAssignee}
                            onChange={(e) => setTicketAssignees({...ticketAssignees, [tid]: e.target.value})}
                            className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-2 text-xs text-[#151515]"
                          >
                            <option value="">Unassigned</option>
                            {staffAssignees.map((st) => (
                              <option key={st.id} value={String(st.id)}>
                                Assign: {st.full_name} ({st.role})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <input
                            placeholder="Write official response to add to thread..."
                            value={replyDraft}
                            onChange={(e) => setTicketReplies({...ticketReplies, [tid]: e.target.value})}
                            className="flex-1 min-w-[220px] rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await authFetch(`/api/admin/support/${tid}`, {
                                  method: 'PATCH',
                                  headers: {'Content-Type': 'application/json'},
                                  body: JSON.stringify({
                                    status: currentStatus,
                                    priority: currentPriority,
                                    assigned_to: currentAssignee ? Number(currentAssignee) : null,
                                    reply_message: replyDraft.trim() || undefined,
                                  }),
                                });
                                const d = await res.json();
                                if (!res.ok) return flash(false, d.error || 'Failed to update ticket.');
                                flash(true, `Ticket ${t.ticket_code} updated (${currentStatus}).`);
                                setTicketReplies((prev) => ({...prev, [tid]: ''}));
                                loadSupport();
                                loadDashboard();
                              } catch {
                                flash(false, 'Network error updating support ticket.');
                              }
                            }}
                            className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                          >
                            Save &amp; Send Update
                          </button>
                          {t.status !== 'Closed' && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const res = await authFetch(`/api/admin/support/${tid}`, {
                                    method: 'PATCH',
                                    headers: {'Content-Type': 'application/json'},
                                    body: JSON.stringify({
                                      status: 'Closed',
                                      reply_message: replyDraft.trim() || undefined,
                                    }),
                                  });
                                  const d = await res.json();
                                  if (!res.ok) return flash(false, d.error || 'Could not close ticket.');
                                  flash(true, `Ticket ${t.ticket_code} closed.`);
                                  setTicketReplies((prev) => ({...prev, [tid]: ''}));
                                  loadSupport();
                                  loadDashboard();
                                } catch {
                                  flash(false, 'Network error closing ticket.');
                                }
                              }}
                              className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3.5 py-2 text-xs font-semibold text-[#151515] hover:bg-[#E0E0E1] cursor-pointer"
                            >
                              Close Ticket
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })()}

          {supportSubTab === 'faqs' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const isEdit = Boolean(editingFaq);
                    const url = isEdit ? `/api/admin/faqs/${editingFaq!.id}` : '/api/admin/faqs';
                    const payload = editingFaq || newFaq;
                    const res = await authFetch(url, {
                      method: isEdit ? 'PUT' : 'POST',
                      headers: {'Content-Type': 'application/json'},
                      body: JSON.stringify(payload),
                    });
                    const d = await res.json();
                    if (!res.ok) return flash(false, d.error || 'Could not save FAQ.');
                    flash(true, isEdit ? 'FAQ updated.' : 'New FAQ added to Help Centre.');
                    setEditingFaq(null);
                    setNewFaq({
                      category: 'Student Support',
                      question: '',
                      answer: '',
                      sort_order: faqsList.length + 1,
                      is_featured: false,
                      is_published: true,
                    });
                    loadSupport();
                  } catch {
                    flash(false, 'Network error saving FAQ.');
                  }
                }}
                className="rounded-xl border border-[#E0E0E1] bg-white p-5 lg:col-span-5 space-y-3 text-xs h-fit"
              >
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-base font-semibold text-[#151515]">
                    {editingFaq ? `Edit FAQ #${editingFaq.id}` : 'Add Help Centre FAQ'}
                  </h4>
                  {editingFaq && (
                    <button
                      type="button"
                      onClick={() => setEditingFaq(null)}
                      className="text-xs font-medium text-[#5A5A62] hover:text-[#151515] cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
                <div>
                  <label className="block font-medium text-[#151515]">Category</label>
                  <select
                    value={editingFaq ? editingFaq.category : newFaq.category}
                    onChange={(e) =>
                      editingFaq
                        ? setEditingFaq({...editingFaq, category: e.target.value})
                        : setNewFaq({...newFaq, category: e.target.value})
                    }
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    {SUPPORT_FAQ_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#151515]">Question *</label>
                  <input
                    required
                    value={editingFaq ? editingFaq.question : newFaq.question}
                    onChange={(e) =>
                      editingFaq
                        ? setEditingFaq({...editingFaq, question: e.target.value})
                        : setNewFaq({...newFaq, question: e.target.value})
                    }
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#151515]">Answer *</label>
                  <textarea
                    required
                    rows={5}
                    value={editingFaq ? editingFaq.answer : newFaq.answer}
                    onChange={(e) =>
                      editingFaq
                        ? setEditingFaq({...editingFaq, answer: e.target.value})
                        : setNewFaq({...newFaq, answer: e.target.value})
                    }
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 leading-relaxed text-[#151515]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 items-center">
                  <div>
                    <label className="block font-medium text-[#151515]">Order</label>
                    <input
                      type="number"
                      value={editingFaq ? editingFaq.sort_order : newFaq.sort_order}
                      onChange={(e) =>
                        editingFaq
                          ? setEditingFaq({...editingFaq, sort_order: Number(e.target.value) || 0})
                          : setNewFaq({...newFaq, sort_order: Number(e.target.value) || 0})
                      }
                      className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-[#151515]"
                    />
                  </div>
                  <label className="flex items-center gap-1.5 pt-4 text-[#151515]">
                    <input
                      type="checkbox"
                      checked={editingFaq ? Boolean(editingFaq.is_featured) : newFaq.is_featured}
                      onChange={(e) =>
                        editingFaq
                          ? setEditingFaq({...editingFaq, is_featured: e.target.checked ? 1 : 0})
                          : setNewFaq({...newFaq, is_featured: e.target.checked})
                      }
                    />
                    <span>Featured</span>
                  </label>
                  <label className="flex items-center gap-1.5 pt-4 text-[#151515]">
                    <input
                      type="checkbox"
                      checked={editingFaq ? Boolean(editingFaq.is_published) : newFaq.is_published}
                      onChange={(e) =>
                        editingFaq
                          ? setEditingFaq({...editingFaq, is_published: e.target.checked ? 1 : 0})
                          : setNewFaq({...newFaq, is_published: e.target.checked})
                      }
                    />
                    <span>Published</span>
                  </label>
                </div>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-[#2B40B6] py-2 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                >
                  {editingFaq ? 'Save FAQ Changes' : 'Publish FAQ'}
                </button>
              </form>

              <div className="lg:col-span-7 space-y-3">
                {faqsList.map((f) => (
                  <div key={f.id} className="rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-[#2B40B6]">
                        #{f.sort_order} · {f.category}
                        {f.is_featured ? ' · Featured' : ''}
                        {!f.is_published ? ' · Draft/Hidden' : ''}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingFaq(f)}
                          className="inline-flex items-center gap-1 font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await authFetch(`/api/admin/faqs/${f.id}`, {method: 'DELETE'});
                              if (res.ok) {
                                flash(true, 'FAQ deleted.');
                                loadSupport();
                              }
                            } catch {
                              flash(false, 'Could not delete FAQ.');
                            }
                          }}
                          className="inline-flex items-center gap-1 font-semibold text-red-700 hover:underline cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      </div>
                    </div>
                    <div className="font-semibold text-sm text-[#151515]">{f.question}</div>
                    <p className="text-[#424248] leading-relaxed">{f.answer}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {supportSubTab === 'privacy' && (
            <div className="space-y-6 text-xs">
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
                <strong>Ghana Data Protection Act, 2012 (Act 843) Governance:</strong> This workspace manages data subject requests (30-day target), consent ledger oversight, and automated data retention cleanup. Technical safeguards do <strong>not</strong> constitute completed legal compliance or Data Protection Commission (DPC) registration — formal legal counsel review and DPC filing remain separate institutional steps.
              </div>

              {privacySummary && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    ['Open Privacy Requests', privacySummary.openRequestsCount],
                    ['Total Requests', privacySummary.totalRequestsCount],
                    ['Consents Granted', privacySummary.grantedConsentsCount],
                    ['Consents Withdrawn', privacySummary.withdrawnConsentsCount],
                    ['Registered Minors (<18)', privacySummary.registeredMinorsCount],
                    ['Safeguarding Flagged', privacySummary.safeguardingFlaggedCount],
                  ].map(([label, val]) => (
                    <div key={String(label)} className="rounded-xl border border-[#E0E0E1] bg-white p-3.5">
                      <div className="text-[11px] text-[#5A5A62]">{label}</div>
                      <div className="mt-1 font-mono text-xl font-bold text-[#0B0B60] tabular-nums">{val}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Data Retention Controls */}
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-display text-base font-semibold text-[#151515]">
                      Scheduled &amp; Manual Data Retention Cleanup
                    </h4>
                    <p className="text-[#5A5A62]">
                      Purges expired auth sessions &amp; reset tokens, removes guest checklists (&gt;90d), scrubs ad visitor hashes (&gt;90d), and anonymizes closed non-safeguarding support contact details (&gt;365d). Preserves aggregate metrics, audit logs, and safeguarding records.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={runningRetention}
                      onClick={async () => {
                        setRunningRetention(true);
                        try {
                          const res = await authFetch('/api/admin/privacy/retention/run', {
                            method: 'POST',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify({dryRun: true}),
                          });
                          const d = (await res.json()) as RetentionCleanupReport & {error?: string};
                          if (!res.ok) return flash(false, d.error || 'Could not preview retention cleanup.');
                          setRetentionReport(d);
                          flash(true, 'Dry-run retention preview refreshed.');
                        } catch {
                          flash(false, 'Network error running dry-run retention preview.');
                        } finally {
                          setRunningRetention(false);
                        }
                      }}
                      className="rounded-lg border border-[#2B40B6] bg-white px-3.5 py-2 font-semibold text-[#2B40B6] hover:bg-[#2B40B6]/5 disabled:opacity-50 cursor-pointer"
                    >
                      Preview (Dry-Run)
                    </button>
                    <button
                      type="button"
                      disabled={runningRetention}
                      onClick={async () => {
                        setRunningRetention(true);
                        try {
                          const res = await authFetch('/api/admin/privacy/retention/run', {
                            method: 'POST',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify({dryRun: false}),
                          });
                          const d = (await res.json()) as RetentionCleanupReport & {error?: string};
                          if (!res.ok) return flash(false, d.error || 'Retention cleanup failed.');
                          setRetentionReport(d);
                          flash(true, 'Data retention cleanup executed and logged.');
                        } catch {
                          flash(false, 'Network error executing retention cleanup.');
                        } finally {
                          setRunningRetention(false);
                        }
                      }}
                      className="rounded-lg bg-[#0B0B60] px-3.5 py-2 font-semibold text-white hover:bg-[#2B40B6] disabled:opacity-50 cursor-pointer"
                    >
                      Execute Retention Cleanup
                    </button>
                  </div>
                </div>

                {retentionReport && (
                  <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-[#E0E0E1] bg-[#F8F9FC] p-3 sm:grid-cols-5">
                    <div>
                      <span className="block text-[11px] text-[#5A5A62]">Mode</span>
                      <strong className="text-[#0B0B60]">
                        {retentionReport.dryRun ? 'Dry-Run Preview' : 'Executed'}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[#5A5A62]">Expired Sessions</span>
                      <strong className="font-mono text-[#151515]">
                        {retentionReport.counts.expiredSessionsPurged}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[#5A5A62]">Guest Checklists (&gt;90d)</span>
                      <strong className="font-mono text-[#151515]">
                        {retentionReport.counts.guestChecklistsPurged}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[#5A5A62]">Ad Hashes Scrubbed (&gt;90d)</span>
                      <strong className="font-mono text-[#151515]">
                        {retentionReport.counts.adEventVisitorHashesScrubbed}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[#5A5A62]">Closed Support PII Redacted</span>
                      <strong className="font-mono text-[#151515]">
                        {retentionReport.counts.closedSupportPiiAnonymized}
                      </strong>
                    </div>
                  </div>
                )}
              </div>

              {/* Act 843 Subject Rights Requests */}
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3">
                <h4 className="font-display text-base font-semibold text-[#151515]">
                  Act 843 Privacy &amp; Subject Rights Requests ({privacyRequestsAdmin.length})
                </h4>
                {privacyRequestsAdmin.length === 0 ? (
                  <p className="text-[#5A5A62]">No formal data subject privacy requests submitted yet.</p>
                ) : (
                  <div className="divide-y divide-[#E0E0E1]">
                    {privacyRequestsAdmin.map((pr) => (
                      <div key={pr.id} className="py-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-bold text-[#0B0B60]">{pr.request_code}</span> ·{' '}
                            <strong className="text-[#151515]">{pr.request_type}</strong> ·{' '}
                            <span>
                              {pr.requester_name} ({pr.requester_email})
                            </span>
                            {pr.is_minor_subject === 1 && (
                              <span className="ml-2 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950">
                                Minor Subject{pr.guardian_name ? ` · Guardian: ${pr.guardian_name}` : ''}
                              </span>
                            )}
                            <span
                              className={`ml-2 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                Number(pr.identity_verified) === 1
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                  : 'border-red-300 bg-red-50 text-red-900'
                              }`}
                            >
                              {Number(pr.identity_verified) === 1
                                ? `Verified (${pr.verification_method || 'Authenticated'})`
                                : 'Unverified Requester'}
                            </span>
                          </div>
                          <span className="font-mono text-[#5A5A62]">
                            Due: {pr.due_date} · Status: <strong>{pr.status}</strong>
                          </span>
                        </div>
                        <p className="text-[#424248]">{pr.details}</p>
                        {Number(pr.identity_verified) !== 1 && (
                          <label className="inline-flex items-center gap-2 rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-950 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={prVerifiedDrafts[pr.id] ?? false}
                              onChange={(e) =>
                                setPrVerifiedDrafts({...prVerifiedDrafts, [pr.id]: e.target.checked})
                              }
                            />
                            <span>
                              Identity verified out-of-band (required with verification note below before marking Completed)
                            </span>
                          </label>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Status for ${pr.request_code}`}
                            value={prStatusDrafts[pr.id] ?? pr.status}
                            onChange={(e) => setPrStatusDrafts({...prStatusDrafts, [pr.id]: e.target.value})}
                            className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5"
                          >
                            <option value="Received">Received</option>
                            <option value="In Review">In Review</option>
                            <option value="Completed">Completed</option>
                            <option value="Declined">Declined</option>
                          </select>
                          <input
                            value={prNotesDrafts[pr.id] ?? ''}
                            onChange={(e) => setPrNotesDrafts({...prNotesDrafts, [pr.id]: e.target.value})}
                            placeholder="Resolution notes / out-of-band verification details..."
                            className="flex-1 min-w-[200px] rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await authFetch(`/api/admin/privacy/requests/${pr.id}`, {
                                  method: 'PATCH',
                                  headers: {'Content-Type': 'application/json'},
                                  body: JSON.stringify({
                                    status: prStatusDrafts[pr.id] ?? pr.status,
                                    resolution_notes: prNotesDrafts[pr.id] ?? '',
                                    identity_verified: prVerifiedDrafts[pr.id] ?? (Number(pr.identity_verified) === 1),
                                  }),
                                });
                                const d = await res.json();
                                if (!res.ok) return flash(false, d.error || 'Could not update privacy request.');
                                flash(true, `Updated privacy request ${pr.request_code}.`);
                                loadSupport();
                              } catch {
                                flash(false, 'Network error updating privacy request.');
                              }
                            }}
                            className="rounded-lg bg-[#2B40B6] px-3 py-1.5 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Consent Ledger */}
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-2">
                <h4 className="font-display text-base font-semibold text-[#151515]">
                  Immutable Consent Ledger (Latest {privacyConsentsAdmin.length})
                </h4>
                {privacyConsentsAdmin.length === 0 ? (
                  <p className="text-[#5A5A62]">No consent records logged yet.</p>
                ) : (
                  <div className="max-h-60 overflow-y-auto divide-y divide-[#E0E0E1]">
                    {privacyConsentsAdmin.map((c) => (
                      <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div>
                          <strong className="text-[#151515]">{c.consent_type}</strong> ·{' '}
                          <span className={c.granted ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                            {c.granted ? 'Granted' : 'Withdrawn'}
                          </span>{' '}
                          · {c.subject_email || `User #${c.user_id || 'Guest'}`} · {c.policy_version}
                          {c.is_minor === 1 && c.guardian_name ? ` · Guardian: ${c.guardian_name}` : ''}
                        </div>
                        <span className="font-mono text-[#5A5A62]">{c.created_at?.slice(0, 16).replace('T', ' ')}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 6B. PLATFORM REPORTS (ADMIN ONLY) */}
      {tab === 'reports' && isAdmin && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E0E0E1] bg-white p-5">
            <div className="flex items-center gap-2.5">
              <BarChart3 className="h-5 w-5 text-[#2B40B6]" />
              <div>
                <h3 className="font-display text-lg font-semibold text-[#151515]">Platform Analytics &amp; Live Reports</h3>
                <p className="text-xs text-[#5A5A62]">
                  {reportsData ? `Generated ${new Date(reportsData.generatedAt).toLocaleString()}` : 'Loading report metrics...'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                onClick={loadReportsData}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
              >
                Refresh Report
              </button>
              <button
                type="button"
                onClick={async () => {
                  const dl = await authDownload('/api/admin/export/schools.csv', 'edutrust-ghana-institutions.csv');
                  if (!dl.ok) flash(false, dl.error || 'Could not export CSV.');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Institutions CSV
              </button>
              <button
                type="button"
                onClick={async () => {
                  const dl = await authDownload('/api/admin/export/bookings.csv', 'edutrust-ghana-bookings.csv');
                  if (!dl.ok) flash(false, dl.error || 'Could not export CSV.');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Bookings CSV
              </button>
            </div>
          </div>

          {reportsData && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 text-xs">
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-2">
                <h4 className="font-display text-sm font-semibold text-[#151515]">Institutions by Directory Section</h4>
                <div className="divide-y divide-[#E0E0E1]">
                  {reportsData.institutionsBySection.map((r) => (
                    <div key={r.directory_section} className="flex justify-between py-2">
                      <span className="text-[#424248]">{r.directory_section}</span>
                      <span className="font-mono font-semibold text-[#2B40B6] tabular-nums">{r.count}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-2">
                <h4 className="font-display text-sm font-semibold text-[#151515]">Verification Status Breakdown</h4>
                <div className="divide-y divide-[#E0E0E1]">
                  {reportsData.institutionsByVerification.map((r) => (
                    <div key={r.verification_status} className="flex justify-between py-2">
                      <span className="text-[#424248]">{r.verification_status}</span>
                      <span className="font-mono font-semibold text-[#2B40B6] tabular-nums">{r.count}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-2">
                <h4 className="font-display text-sm font-semibold text-[#151515]">Institutions by Classification Category</h4>
                <div className="max-h-60 overflow-y-auto divide-y divide-[#E0E0E1]">
                  {reportsData.institutionsByInstitutionCategory.map((r) => (
                    <div key={r.institution_category || 'Uncategorised'} className="flex justify-between py-2">
                      <span className="text-[#424248]">{r.institution_category || 'Uncategorised'}</span>
                      <span className="font-mono font-semibold text-[#2B40B6] tabular-nums">{r.count}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-2">
                <h4 className="font-display text-sm font-semibold text-[#151515]">Learning Resources by Category</h4>
                <div className="max-h-60 overflow-y-auto divide-y divide-[#E0E0E1]">
                  {reportsData.learningByCategory.map((r) => (
                    <div key={r.category} className="flex justify-between py-2">
                      <span className="text-[#424248]">{r.category}</span>
                      <span className="font-mono font-semibold text-[#2B40B6] tabular-nums">
                        {r.published} published / {r.total} total
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-2">
                <h4 className="font-display text-sm font-semibold text-[#151515]">Opportunities &amp; Scholarships by Type</h4>
                {reportsData.opportunitiesByType.length === 0 ? (
                  <p className="text-[#5A5A62]">No opportunities published yet.</p>
                ) : (
                  <div className="divide-y divide-[#E0E0E1]">
                    {reportsData.opportunitiesByType.map((r) => (
                      <div key={r.opportunity_type} className="flex justify-between py-2">
                        <span className="text-[#424248]">{r.opportunity_type}</span>
                        <span className="font-mono font-semibold text-[#2B40B6] tabular-nums">
                          {r.active} active · {r.expired} expired · {r.total} total
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-2">
                <h4 className="font-display text-sm font-semibold text-[#151515]">Counselling Bookings Summary</h4>
                {reportsData.bookingsByStatus.length === 0 ? (
                  <p className="text-[#5A5A62]">No counselling bookings logged yet.</p>
                ) : (
                  <div className="divide-y divide-[#E0E0E1]">
                    {reportsData.bookingsByStatus.map((r) => (
                      <div key={r.status} className="flex justify-between py-2">
                        <span className="text-[#424248]">{r.status}</span>
                        <span className="font-mono font-semibold text-[#2B40B6] tabular-nums">{r.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 7. USERS, MFA, UPLOADS, SETTINGS & BACKUPS */}
      {tab === 'settings' && isAdmin && (
        <div className="space-y-6">
          {resetIssuedBanner && (
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#2B40B6] bg-[#2B40B6]/10 p-4 text-xs text-[#0B0B60]">
              <div className="space-y-1">
                <div className="font-semibold">
                  Administrator-Assisted Password Reset Code Issued for {resetIssuedBanner.email}
                </div>
                <p>
                  Share this one-time code securely with the staff member (never stored in server logs). Expires:{' '}
                  {new Date(resetIssuedBanner.expiresAt).toLocaleString()}
                </p>
                <div className="inline-block rounded border border-[#2B40B6]/40 bg-white px-3 py-1 font-mono text-sm font-bold tracking-wider text-[#0B0B60]">
                  {resetIssuedBanner.resetCode}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetIssuedBanner(null)}
                className="rounded border border-[#2B40B6]/30 bg-white px-2.5 py-1 text-xs font-medium text-[#0B0B60] hover:bg-[#F2F2F2] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* User & Role Management */}
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
              <h3 className="font-display text-lg font-semibold text-[#151515]">User & Role Management</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const res = await authFetch('/api/admin/users', {
                      method: 'POST',
                      headers: {'Content-Type': 'application/json'},
                      body: JSON.stringify({
                        ...newUser,
                        assigned_school_id: newUser.assigned_school_id ? Number(newUser.assigned_school_id) : null,
                      }),
                    });
                    const d = await res.json();
                    if (!res.ok) return flash(false, d.error || 'Could not create user.');
                    flash(true, 'Staff account created.');
                    setNewUser({email: '', full_name: '', password: '', role: 'teacher', assigned_school_id: ''});
                    loadUsersAndSettings();
                    loadDashboard();
                  } catch {
                    flash(false, 'Network error creating staff account.');
                  }
                }}
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
              >
                <input
                  required
                  placeholder="Full Name"
                  value={newUser.full_name}
                  onChange={(e) => setNewUser({...newUser, full_name: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  required
                  type="email"
                  placeholder="Email"
                  value={newUser.email}
                  onChange={(e) => setNewUser({...newUser, email: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  required
                  minLength={10}
                  type="password"
                  placeholder="Password (min 10 chars)"
                  value={newUser.password}
                  onChange={(e) => setNewUser({...newUser, password: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <select
                  aria-label="New user role"
                  value={newUser.role}
                  onChange={(e) => setNewUser({...newUser, role: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="teacher">Teacher (Candidate & Guidance)</option>
                  <option value="content_manager">Content Manager (Catalog & Learning)</option>
                  <option value="counsellor">Counsellor (Counselling Portal)</option>
                  <option value="viewer">Viewer (Read-Only)</option>
                  <option value="admin">Administrator</option>
                  {user.role === 'super_admin' && <option value="super_admin">Super Administrator</option>}
                </select>
                <select
                  aria-label="Assign school for teacher account"
                  value={newUser.assigned_school_id}
                  onChange={(e) => setNewUser({...newUser, assigned_school_id: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] sm:col-span-2 focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="">Assign School (Required for Teacher candidate access)</option>
                  {schools.filter((s) => !s.is_archived).map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="rounded-lg bg-[#2B40B6] py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] sm:col-span-2 cursor-pointer"
                >
                  Create User Account
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E0E0E1] pt-3 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  {(['All', 'Staff', 'Students'] as const).map((grp) => (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => setUserFilterRole(grp)}
                      className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                        userFilterRole === grp ? 'bg-[#2B40B6] text-white' : 'bg-[#F2F2F2] text-[#151515]'
                      }`}
                    >
                      {grp === 'All'
                        ? `All Accounts (${usersList.length})`
                        : grp === 'Staff'
                          ? `Staff (${usersList.filter((x) => x.role !== 'public_user').length})`
                          : `Students (${usersList.filter((x) => x.role === 'public_user').length})`}
                    </button>
                  ))}
                </div>
                <input
                  placeholder="Search user name or email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div className="divide-y divide-[#E0E0E1] text-xs">
                {usersList
                  .filter((u) => {
                    if (userFilterRole === 'Staff' && u.role === 'public_user') return false;
                    if (userFilterRole === 'Students' && u.role !== 'public_user') return false;
                    const q = userSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      String(u.full_name || '').toLowerCase().includes(q) ||
                      String(u.email || '').toLowerCase().includes(q)
                    );
                  })
                  .map((u) => {
                    const isStudentAccount = String(u.role) === 'public_user';
                    const isTeacherUser = String(u.role) === 'teacher';
                    return (
                      <div key={String(u.id)} className="flex flex-wrap items-center justify-between gap-2 py-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-[#151515]">
                            {String(u.full_name)}
                            {!u.is_active && (
                              <span className="ml-2 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                                Suspended
                              </span>
                            )}
                            {isTeacherUser && !u.assigned_school_id && (
                              <span className="ml-2 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                                No School Assigned (Candidate Access Blocked)
                              </span>
                            )}
                          </div>
                          <div className="text-[#5A5A62]">
                            {String(u.email)}
                            {u.assigned_school_name ? ` · ${String(u.assigned_school_name)}` : ''}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isStudentAccount ? (
                            <span className="rounded border border-[#2B40B6]/30 bg-[#2B40B6]/10 px-2 py-1 text-[11px] font-semibold text-[#0B0B60]">
                              Student Account (public_user)
                            </span>
                          ) : (
                            <>
                              <select
                                aria-label="Update user role"
                                value={String(u.role)}
                                onChange={async (e) => {
                                  try {
                                    const res = await authFetch(`/api/admin/users/${u.id}`, {
                                      method: 'PATCH',
                                      headers: {'Content-Type': 'application/json'},
                                      body: JSON.stringify({role: e.target.value}),
                                    });
                                    const d = await res.json();
                                    if (!res.ok) return flash(false, d.error || 'Could not update role.');
                                    flash(true, `Updated role for ${String(u.email)}.`);
                                    loadUsersAndSettings();
                                  } catch {
                                    flash(false, 'Network error updating role.');
                                  }
                                }}
                                className="rounded border border-[#E0E0E1] bg-white px-2 py-1 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                              >
                                {user.role === 'super_admin' && <option value="super_admin">super_admin</option>}
                                <option value="admin">admin</option>
                                <option value="content_manager">content_manager</option>
                                <option value="counsellor">counsellor</option>
                                <option value="teacher">teacher</option>
                                <option value="viewer">viewer</option>
                              </select>
                              {isTeacherUser && (
                                <select
                                  aria-label={`Assign school for ${String(u.email)}`}
                                  value={u.assigned_school_id ? String(u.assigned_school_id) : ''}
                                  onChange={async (e) => {
                                    try {
                                      const res = await authFetch(`/api/admin/users/${u.id}`, {
                                        method: 'PATCH',
                                        headers: {'Content-Type': 'application/json'},
                                        body: JSON.stringify({
                                          assigned_school_id: e.target.value ? Number(e.target.value) : null,
                                        }),
                                      });
                                      const d = await res.json();
                                      if (!res.ok) return flash(false, d.error || 'Could not assign school.');
                                      flash(true, `Updated assigned school for ${String(u.email)}.`);
                                      loadUsersAndSettings();
                                    } catch {
                                      flash(false, 'Network error assigning school.');
                                    }
                                  }}
                                  className="max-w-[180px] rounded border border-[#E0E0E1] bg-white px-2 py-1 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                                >
                                  <option value="">No School Assigned</option>
                                  {schools.filter((s) => !s.is_archived).map((s) => (
                                    <option key={s.id} value={String(s.id)}>
                                      {s.name}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleIssueResetCode(Number(u.id))}
                            className="inline-flex items-center gap-1 rounded border border-[#E0E0E1] bg-white px-2 py-1 text-xs text-[#2B40B6] hover:bg-[#F2F2F2] cursor-pointer"
                            title="Issue safe 30-minute recovery code"
                          >
                            <KeyRound className="h-3 w-3" /> Reset Code
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await authFetch(`/api/admin/users/${u.id}`, {
                                  method: 'PATCH',
                                  headers: {'Content-Type': 'application/json'},
                                  body: JSON.stringify({is_active: u.is_active ? 0 : 1}),
                                });
                                const d = await res.json();
                                if (!res.ok) return flash(false, d.error || 'Action blocked.');
                                flash(true, u.is_active ? 'Account suspended / deactivated.' : 'Account reactivated.');
                                loadUsersAndSettings();
                              } catch {
                                flash(false, 'Network error toggling user status.');
                              }
                            }}
                            className="rounded border border-[#E0E0E1] bg-white px-2.5 py-1 text-xs text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
                          >
                            {u.is_active ? 'Suspend' : 'Reactivate'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* MFA, System Health, File Uploads, Settings & Backups */}
            <div className="space-y-6">
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-3">
                <h3 className="font-display text-lg font-semibold text-[#151515]">Administrator MFA (TOTP 2FA)</h3>
                <p className="text-xs text-[#424248]">
                  Status: <strong className="text-[#151515]">{user.mfa_enabled ? 'Enabled' : 'Not Enabled'}</strong>
                </p>
                {!user.mfa_enabled ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="password"
                        autoComplete="current-password"
                        placeholder="Current password to authorise MFA setup"
                        value={mfaCurrentPassword}
                        onChange={(e) => setMfaCurrentPassword(e.target.value)}
                        className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!mfaCurrentPassword) {
                            flash(false, 'Enter your current password before generating an authenticator secret.');
                            return;
                          }
                          try {
                            const res = await authFetch('/api/auth/mfa/setup', {
                              method: 'POST',
                              headers: {'Content-Type': 'application/json'},
                              body: JSON.stringify({currentPassword: mfaCurrentPassword}),
                            });
                            const d = await res.json();
                            if (res.ok) {
                              setMfaSetup(d);
                              setMfaCurrentPassword('');
                            } else {
                              flash(false, d.error || 'Could not initialize MFA setup.');
                            }
                          } catch {
                            flash(false, 'Network error generating MFA secret.');
                          }
                        }}
                        className="rounded-lg border border-[#2B40B6] px-3.5 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                      >
                        Generate Authenticator Secret
                      </button>
                    </div>
                    {mfaSetup && (
                      <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 text-xs space-y-2">
                        <p className="text-[#151515]">
                          Secret Key: <code className="font-mono font-bold text-[#0B0B60]">{mfaSetup.secret}</code>
                        </p>
                        <div className="flex gap-2">
                          <input
                            placeholder="6-digit code"
                            value={mfaConfirmCode}
                            onChange={(e) => setMfaConfirmCode(e.target.value)}
                            className="rounded border border-[#E0E0E1] bg-white px-2.5 py-1.5 font-mono text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await authFetch('/api/auth/mfa/enable', {
                                  method: 'POST',
                                  headers: {'Content-Type': 'application/json'},
                                  body: JSON.stringify({code: mfaConfirmCode}),
                                });
                                const d = await res.json();
                                if (res.ok) {
                                  flash(true, 'MFA enabled on your administrator account.');
                                  setMfaSetup(null);
                                  setMfaConfirmCode('');
                                  onRefreshUser?.();
                                } else {
                                  flash(false, d.error || 'Invalid 6-digit authenticator code.');
                                }
                              } catch {
                                flash(false, 'Network error enabling MFA.');
                              }
                            }}
                            className="rounded bg-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                          >
                            Verify & Enable
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      autoComplete="current-password"
                      placeholder="Current password"
                      value={mfaDisablePassword}
                      onChange={(e) => setMfaDisablePassword(e.target.value)}
                      className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="6-digit MFA code"
                      value={mfaDisableCode}
                      onChange={(e) => setMfaDisableCode(e.target.value)}
                      className="w-36 rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 font-mono text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!mfaDisablePassword || mfaDisableCode.trim().length < 6) {
                          flash(false, 'Enter your password and 6-digit MFA code to disable MFA.');
                          return;
                        }
                        try {
                          const res = await authFetch('/api/auth/mfa/disable', {
                            method: 'POST',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify({
                              currentPassword: mfaDisablePassword,
                              mfaCode: mfaDisableCode.trim(),
                            }),
                          });
                          const d = await res.json();
                          if (res.ok) {
                            flash(true, 'MFA disabled.');
                            setMfaDisablePassword('');
                            setMfaDisableCode('');
                            onRefreshUser?.();
                          } else {
                            flash(false, d.error || 'Could not disable MFA.');
                          }
                        } catch {
                          flash(false, 'Network error disabling MFA.');
                        }
                      }}
                      className="rounded-lg border border-red-300 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      Disable MFA
                    </button>
                  </div>
                )}
              </div>

              {/* Email & Migrations Status */}
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-[#151515]">Email Recovery & Schema Status</h3>
                  <button
                    type="button"
                    disabled={smtpVerifying}
                    onClick={async () => {
                      setSmtpVerifying(true);
                      setSmtpVerifyResult(null);
                      try {
                        const res = await authFetch('/api/admin/email/verify', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'});
                        const d = await res.json();
                        setSmtpVerifyResult({ok: res.ok && Boolean(d.ok), message: d.message || d.error || 'SMTP verification completed.'});
                      } catch {
                        setSmtpVerifyResult({ok: false, message: 'Network error verifying SMTP connection.'});
                      } finally {
                        setSmtpVerifying(false);
                      }
                    }}
                    className="rounded-lg border border-[#2B40B6] bg-white px-3 py-1 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white disabled:opacity-50 cursor-pointer"
                  >
                    {smtpVerifying ? 'Checking SMTP...' : 'Verify SMTP Connection'}
                  </button>
                </div>
                <div className="flex items-start gap-2 text-[#424248]">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#2B40B6]" />
                  <div>
                    <strong className="text-[#151515]">SMTP Delivery:</strong>{' '}
                    {emailStatus?.configured
                      ? `Configured (${emailStatus.host}:${emailStatus.port})`
                      : 'Unconfigured — Password recovery operates safely in Administrator-Assisted Mode.'}
                  </div>
                </div>
                {smtpVerifyResult && (
                  <div
                    className={`rounded-lg border p-2.5 text-xs ${
                      smtpVerifyResult.ok
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                        : 'border-amber-300 bg-amber-50 text-amber-950'
                    }`}
                  >
                    {smtpVerifyResult.message}
                  </div>
                )}
                <div className="flex items-start gap-2 text-[#424248]">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#2B40B6]" />
                  <div>
                    <strong className="text-[#151515]">Applied Migrations:</strong>{' '}
                    {migrations.length > 0 ? migrations.map((m) => `v${m.version} (${m.name})`).join(', ') : 'Baseline active'}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-3">
                <h3 className="font-display text-lg font-semibold text-[#151515]">Validated Uploads & Database Backup</h3>
                <div>
                  <label className="block text-xs font-medium text-[#151515]">
                    Upload Prospectus PDF or Banner Image (max 5MB)
                  </label>
                  <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.csv" onChange={handleFileUpload} className="mt-1 text-xs text-[#424248]" />
                  {uploadStatus && <p className="mt-1 text-xs font-medium text-[#2B40B6]">{uploadStatus}</p>}
                </div>

                <div className="flex flex-wrap gap-2 border-t border-[#E0E0E1] pt-3">
                  <button
                    type="button"
                    onClick={async () => {
                      const dl = await authDownload('/api/admin/backup', 'edutrust-ghana-backup.json');
                      if (!dl.ok) flash(false, dl.error || 'Could not download JSON backup.');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                  >
                    <Download className="h-4 w-4" /> JSON Backup
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const dl = await authDownload('/api/admin/backup/sqlite', 'edutrust-ghana.db');
                      if (!dl.ok) flash(false, dl.error || 'Could not download SQLite backup.');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-3.5 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                  >
                    <Database className="h-4 w-4" /> Consolidated SQLite (.db)
                  </button>
                </div>

                <div className="border-t border-[#E0E0E1] pt-3">
                  <label className="block text-xs font-medium text-[#151515]">
                    Restore / Merge JSON Snapshot (Non-Destructive Upsert)
                  </label>
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleRestoreSnapshot}
                    className="mt-1 text-xs text-[#424248]"
                  />
                  {restoreStatus && <p className="mt-1 text-xs font-medium text-[#0B0B60]">{restoreStatus}</p>}
                </div>

                <div className="border-t border-[#E0E0E1] pt-3 space-y-2">
                  <h4 className="font-display text-sm font-semibold text-[#151515]">Application Settings</h4>
                  {settingsList.map((st) => (
                    <div key={st.key} className="flex items-center gap-2 text-xs">
                      <span className="w-40 font-mono text-[#5A5A62] shrink-0">{st.key}</span>
                      <input
                        value={settingsMap[st.key] ?? st.value}
                        onChange={(e) => setSettingsMap({...settingsMap, [st.key]: e.target.value})}
                        className="flex-1 rounded border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await authFetch('/api/admin/settings', {
                          method: 'PUT',
                          headers: {'Content-Type': 'application/json'},
                          body: JSON.stringify({settings: settingsMap}),
                        });
                        if (res.ok) {
                          flash(true, 'Application settings saved.');
                          onRefreshPublicData();
                        } else {
                          flash(false, 'Could not save settings.');
                        }
                      } catch {
                        flash(false, 'Network error saving settings.');
                      }
                    }}
                    className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                  >
                    Save Settings
                  </button>
                </div>
              </div>

              {/* Self-Service Account Removal */}
              <form onSubmit={handleDeleteOwnAccount} className="rounded-xl border border-red-200 bg-white p-5 space-y-2.5">
                <h4 className="font-display text-sm font-semibold text-red-900">Delete My Staff Account</h4>
                <p className="text-xs text-[#424248]">
                  Sole active administrators and protected Super Administrators cannot self-delete. Enter your password{user.mfa_enabled ? ', 6-digit MFA code,' : ''} and type <strong className="font-mono">DELETE</strong> below to permanently delete your own account and close your sessions.
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    required
                    type="password"
                    autoComplete="current-password"
                    placeholder="Current password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-red-600 focus:outline-none"
                  />
                  {user.mfa_enabled && (
                    <input
                      required
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="6-digit MFA code"
                      value={deleteMfaCode}
                      onChange={(e) => setDeleteMfaCode(e.target.value)}
                      className="w-36 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 font-mono text-xs text-[#151515] focus:border-red-600 focus:outline-none"
                    />
                  )}
                  <input
                    required
                    placeholder="Type DELETE to confirm"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-red-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
                  >
                    Delete Account
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Audit Logs */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6">
            <h3 className="font-display text-base font-semibold text-[#151515]">Audit & Activity Logs</h3>
            <div className="mt-3 max-h-60 overflow-y-auto divide-y divide-[#E0E0E1] text-xs">
              {activityLogs.map((l) => (
                <div key={String(l.id)} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <span className="font-semibold text-[#151515]">{String(l.action)}</span>
                    <span className="text-[#5A5A62]">
                      {' '}
                      by {String(l.actor_email)} ({String(l.actor_role)})
                    </span>
                    {l.details ? <span className="text-[#424248]"> — {String(l.details)}</span> : null}
                  </div>
                  <span className="font-mono text-[#5A5A62] tabular-nums">{String(l.created_at)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* EDIT INSTITUTION MODAL */}
      {editingSchool && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setEditingSchool(null)}
        >
          <form
            onSubmit={handleSaveSchoolEdit}
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#E0E0E1] bg-white p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E0E0E1] pb-3">
              <div>
                <span className="font-mono text-xs text-[#2B40B6]">Institution Code / Ref: {editingSchool.code}</span>
                <h3 className="font-display text-lg font-bold text-[#151515]">Edit Institution Profile &amp; Verification</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingSchool(null)}
                className="rounded-lg border border-[#E0E0E1] p-1.5 text-[#5A5A62] hover:bg-[#F2F2F2] cursor-pointer"
                aria-label="Close institution editor"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#151515]">Institution Full Name</label>
                <input
                  required
                  value={editingSchool.name}
                  onChange={(e) => setEditingSchool({...editingSchool, name: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Directory Section</label>
                <select
                  value={editingSchool.directory_section}
                  onChange={(e) =>
                    setEditingSchool({...editingSchool, directory_section: e.target.value as DirectorySection})
                  }
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="SHS">SHS Directory</option>
                  <option value="TVET">Pre-Tertiary TVET Directory</option>
                  <option value="Technical University">Technical University Directory</option>
                  <option value="STEM">STEM Directory</option>
                  <option value="Other Institutions">Other Institutions Directory</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Institution Classification Category</label>
                <select
                  value={editingSchool.institution_category || availableAdminCategories[1] || INSTITUTION_CATEGORIES[1]}
                  onChange={(e) => setEditingSchool({...editingSchool, institution_category: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  {availableAdminCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Institution Type</label>
                <input
                  value={editingSchool.institution_type || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, institution_type: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Region</label>
                <select
                  value={editingSchool.region}
                  onChange={(e) => setEditingSchool({...editingSchool, region: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  {GHANA_16_REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                  {!GHANA_16_REGIONS.includes(editingSchool.region) && (
                    <option value={editingSchool.region}>{editingSchool.region}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#151515]">District</label>
                <input
                  required
                  value={editingSchool.district}
                  onChange={(e) => setEditingSchool({...editingSchool, district: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Town</label>
                <input
                  required
                  value={editingSchool.town}
                  onChange={(e) => setEditingSchool({...editingSchool, town: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Category</label>
                <select
                  value={editingSchool.category}
                  onChange={(e) => setEditingSchool({...editingSchool, category: e.target.value as SchoolCategory})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Category A">Category A</option>
                  <option value="Category B">Category B</option>
                  <option value="Category C">Category C</option>
                  <option value="STEM">STEM</option>
                  <option value="TVET">TVET</option>
                  <option value="Tertiary TVET">Tertiary TVET</option>
                  <option value="Special">Special</option>
                  <option value="Unclassified">Unclassified</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Ownership / School Type</label>
                <select
                  value={editingSchool.school_type}
                  onChange={(e) => setEditingSchool({...editingSchool, school_type: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Public">Public</option>
                  <option value="Private">Private</option>
                  <option value="Technical / Vocational">Technical / Vocational</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Boarding Status</label>
                <select
                  value={editingSchool.boarding_status}
                  onChange={(e) => setEditingSchool({...editingSchool, boarding_status: e.target.value as School['boarding_status']})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Boarding & Day">Boarding & Day</option>
                  <option value="Boarding">Boarding</option>
                  <option value="Day">Day</option>
                  <option value="Non-Residential">Non-Residential</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Gender Policy</label>
                <select
                  value={editingSchool.gender_policy}
                  onChange={(e) => setEditingSchool({...editingSchool, gender_policy: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Mixed">Mixed</option>
                  <option value="Boys">Boys</option>
                  <option value="Girls">Girls</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Verification Status</label>
                <select
                  value={editingSchool.verification_status}
                  onChange={(e) =>
                    setEditingSchool({...editingSchool, verification_status: e.target.value as VerificationStatus})
                  }
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Verified">Verified</option>
                  <option value="Provisional">Provisional</option>
                  <option value="Unverified">Unverified</option>
                  <option value="Pending Review">Pending Review</option>
                  <option value="Archived">Archived</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#151515]">STEM Classification</label>
                <select
                  value={editingSchool.stem_classification || ''}
                  onChange={(e) =>
                    setEditingSchool({...editingSchool, stem_classification: e.target.value as StemClassification})
                  }
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="">None</option>
                  <option value="Dedicated STEM School">Dedicated STEM School</option>
                  <option value="Institution with Specialised STEM Facilities / Initiative">
                    Institution with Specialised STEM Facilities / Initiative
                  </option>
                  <option value="SHS with Science & Technology Programme">
                    SHS with Science &amp; Technology Programme
                  </option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#151515]">STEM Focus Areas</label>
                <input
                  value={editingSchool.stem_focus || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, stem_focus: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Qualification Offered</label>
                <input
                  value={editingSchool.qualification_offered || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, qualification_offered: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Accreditation / Regulatory Body</label>
                <input
                  value={editingSchool.accreditation_status || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, accreditation_status: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#151515]">TVET Trades / Specialised Courses (comma-separated)</label>
                <input
                  value={editingSchool.training_programmes_text ?? ''}
                  onChange={(e) => setEditingSchool({...editingSchool, training_programmes_text: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Source of Information / Evidence (Required for Verified)</label>
                <input
                  value={editingSchool.source_of_info || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, source_of_info: e.target.value})}
                  placeholder="e.g. GTEC Register, GES Selection List, Official Website"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Last Verified / Checked Date (YYYY-MM-DD)</label>
                <input
                  type="date"
                  value={editingSchool.verified_at || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, verified_at: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Primary Phone</label>
                <input
                  value={editingSchool.phone || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, phone: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Alternate Phone</label>
                <input
                  value={editingSchool.alt_phone || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, alt_phone: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">WhatsApp Number</label>
                <input
                  value={editingSchool.whatsapp || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, whatsapp: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Email</label>
                <input
                  value={editingSchool.email || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, email: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Official Website</label>
                <input
                  value={editingSchool.website || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, website: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Facebook URL</label>
                <input
                  value={editingSchool.facebook_url || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, facebook_url: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Instagram URL</label>
                <input
                  value={editingSchool.instagram_url || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, instagram_url: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">YouTube URL</label>
                <input
                  value={editingSchool.youtube_url || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, youtube_url: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Other Official Portal URL</label>
                <input
                  value={editingSchool.other_url || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, other_url: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">GhanaPost GPS (only if verified)</label>
                <input
                  value={editingSchool.gps_location || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, gps_location: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Physical Address</label>
                <input
                  value={editingSchool.physical_address || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, physical_address: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Postal Address</label>
                <input
                  value={editingSchool.postal_address || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, postal_address: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Facilities (Verified Only)</label>
                <input
                  value={editingSchool.facilities || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, facilities: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Admission Requirements</label>
                <input
                  value={editingSchool.admission_requirements || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, admission_requirements: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Published Fees Summary</label>
                <input
                  value={editingSchool.published_fees || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, published_fees: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Application Process / Portal Info</label>
                <input
                  value={editingSchool.application_info || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, application_info: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {sanitizeExternalUrl(editingSchool.logo_url, false, true) && (
                      <img
                        src={apiUrl(sanitizeExternalUrl(editingSchool.logo_url, false, true)!)}
                        alt={`${editingSchool.name} logo`}
                        className="h-9 w-9 rounded border border-[#E0E0E1] bg-white object-contain p-0.5"
                      />
                    )}
                    <div>
                      <div className="font-medium text-[#151515]">Institution Official Logo (PNG, JPG, WEBP)</div>
                      <div className="font-mono text-[10px] text-[#5A5A62]">{editingSchool.logo_url || 'No logo uploaded'}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {editingSchool.logo_url && (
                      <button
                        type="button"
                        onClick={() => setEditingSchool((prev) => (prev ? {...prev, logo_url: ''} : null))}
                        className="text-red-700 hover:underline cursor-pointer"
                      >
                        Remove Logo
                      </button>
                    )}
                    <label className="inline-flex items-center gap-1 rounded-lg border border-[#2B40B6] bg-white px-2.5 py-1 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer">
                      <Upload className="h-3.5 w-3.5" /> Upload Logo
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp"
                        className="sr-only"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const fd = new FormData();
                          fd.append('file', file);
                          fd.append('category', 'Institution Logo');
                          fd.append('school_id', String(editingSchool.id));
                          const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
                          const d = await res.json();
                          if (res.ok && d.url) {
                            setEditingSchool((prev) => (prev ? {...prev, logo_url: d.url} : null));
                            flash(true, `Logo uploaded: ${d.original_name}`);
                          } else {
                            flash(false, d.error || 'Logo upload failed.');
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>
              <div className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-[#151515]">Institution Gallery Photos (PNG, JPG, WEBP)</span>
                  <label className="inline-flex items-center gap-1 rounded-lg border border-[#2B40B6] bg-white px-2.5 py-1 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer">
                    <Upload className="h-3.5 w-3.5" /> Add Photo
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const fd = new FormData();
                        fd.append('file', file);
                        fd.append('category', 'Institution Photo');
                        fd.append('school_id', String(editingSchool.id));
                        const res = await authFetch('/api/admin/upload', {method: 'POST', body: fd});
                        const d = await res.json();
                        if (res.ok && d.url) {
                          setEditingSchool((prev) =>
                            prev ? {...prev, gallery_images: [...(prev.gallery_images || []), d.url]} : null
                          );
                          flash(true, `Photo uploaded: ${d.original_name}`);
                        } else {
                          flash(false, d.error || 'Image upload failed.');
                        }
                      }}
                    />
                  </label>
                </div>
                {editingSchool.gallery_images && editingSchool.gallery_images.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {editingSchool.gallery_images.map((url, idx) => (
                      <div key={`${url}-${idx}`} className="flex items-center gap-1.5 rounded border border-[#E0E0E1] bg-white px-2 py-1">
                        <span className="max-w-[160px] truncate font-mono text-[11px] text-[#424248]">{url}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingSchool((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    gallery_images: (prev.gallery_images || []).filter((_, i) => i !== idx),
                                  }
                                : null
                            )
                          }
                          className="text-red-700 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {programmes.length > 0 && (
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block font-medium text-[#151515]">Linked SHS Programmes</label>
                  <div className="flex flex-wrap gap-2">
                    {programmes.map((p) => {
                      const ids = editingSchool.programme_ids || [];
                      const checked = ids.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className="inline-flex items-center gap-1.5 rounded border border-[#E0E0E1] bg-[#F2F2F2] px-2.5 py-1 text-[11px] text-[#151515] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setEditingSchool({
                                ...editingSchool,
                                programme_ids: checked ? ids.filter((x) => x !== p.id) : [...ids, p.id],
                              })
                            }
                          />
                          {p.name}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3 py-2 text-xs font-medium text-[#151515] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Number(editingSchool.is_featured || 0) === 1}
                    onChange={(e) =>
                      setEditingSchool({...editingSchool, is_featured: e.target.checked ? 1 : 0})
                    }
                  />
                  <span>Feature institution on public EduTrust directory highlights</span>
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#151515]">Description</label>
                <textarea
                  rows={3}
                  value={editingSchool.description || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, description: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E0E0E1] pt-3">
              <button
                type="button"
                onClick={() => setEditingSchool(null)}
                className="rounded-lg border border-[#E0E0E1] px-4 py-2 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Save Institution Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* VERIFICATION SOURCE MODAL (When quick-approving Verified without source) */}
      {verifySourceModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setVerifySourceModal(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleQuickVerifyStatus(
                verifySourceModal.id,
                'Verified',
                verifySourceModal.name,
                verifySourceModal.source_of_info,
                verifySourceModal.verified_at
              );
            }}
            className="w-full max-w-md rounded-2xl border border-[#E0E0E1] bg-white p-6 shadow-xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#E0E0E1] pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#151515]">Record Verification Evidence</h3>
                <p className="text-[#5A5A62]">{verifySourceModal.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setVerifySourceModal(null)}
                className="rounded-lg border border-[#E0E0E1] p-1 text-[#5A5A62] hover:bg-[#F2F2F2] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block font-medium text-[#151515]">Authoritative Verification Source *</label>
              <input
                required
                value={verifySourceModal.source_of_info}
                onChange={(e) => setVerifySourceModal({...verifySourceModal, source_of_info: e.target.value})}
                placeholder="e.g. GTEC Accredited Register / GES CSSPS List"
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-[#151515]">Verification Date (YYYY-MM-DD)</label>
              <input
                type="date"
                required
                value={verifySourceModal.verified_at}
                onChange={(e) => setVerifySourceModal({...verifySourceModal, verified_at: e.target.value})}
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E0E0E1] pt-3">
              <button
                type="button"
                onClick={() => setVerifySourceModal(null)}
                className="rounded-lg border border-[#E0E0E1] px-3.5 py-2 font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#059669] px-4 py-2 font-semibold text-white hover:bg-emerald-700 cursor-pointer"
              >
                Confirm Verified
              </button>
            </div>
          </form>
        </div>
      )}

      {/* VIEW / EDIT CANDIDATE MODAL */}
      {editingCandidate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setEditingCandidate(null)}
        >
          <form
            onSubmit={handleSaveCandidateEdit}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E0E0E1] bg-white p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E0E0E1] pb-3">
              <div>
                <span className="font-mono text-xs text-[#2B40B6]">
                  Candidate ID: {editingCandidate.candidate_code}
                </span>
                <h3 className="font-display text-lg font-bold text-[#151515]">Candidate Record & BECE Grades</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingCandidate(null)}
                className="rounded-lg border border-[#E0E0E1] p-1.5 text-[#5A5A62] hover:bg-[#F2F2F2] cursor-pointer"
                aria-label="Close candidate editor"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="block font-medium text-[#151515]">Full Name</label>
                <input
                  required
                  value={editingCandidate.full_name}
                  onChange={(e) => setEditingCandidate({...editingCandidate, full_name: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Current JHS</label>
                <input
                  value={editingCandidate.current_school}
                  onChange={(e) => setEditingCandidate({...editingCandidate, current_school: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Region</label>
                <input
                  required
                  value={editingCandidate.region}
                  onChange={(e) => setEditingCandidate({...editingCandidate, region: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Exam Year</label>
                <input
                  required
                  type="number"
                  value={editingCandidate.exam_year}
                  onChange={(e) => setEditingCandidate({...editingCandidate, exam_year: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Preferred Programme</label>
                <input
                  value={editingCandidate.preferred_programme}
                  onChange={(e) => setEditingCandidate({...editingCandidate, preferred_programme: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Preferred School</label>
                <select
                  value={teacherAssignedSchoolId ? String(teacherAssignedSchoolId) : editingCandidate.preferred_school_id}
                  disabled={Boolean(teacherAssignedSchoolId)}
                  onChange={(e) => setEditingCandidate({...editingCandidate, preferred_school_id: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm disabled:bg-slate-100 focus:border-[#2B40B6] focus:outline-none"
                >
                  {!teacherAssignedSchoolId && <option value="">Unassigned</option>}
                  {schools
                    .filter((s) => !s.is_archived && (!teacherAssignedSchoolId || s.id === teacherAssignedSchoolId))
                    .map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#151515]">Provisional Eligibility Status</label>
                <select
                  value={editingCandidate.eligibility_status}
                  onChange={(e) => setEditingCandidate({...editingCandidate, eligibility_status: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Eligible">Eligible</option>
                  <option value="Pending Review">Pending Review</option>
                  <option value="Needs Review">Needs Review</option>
                  <option value="Waitlisted">Waitlisted</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#151515]">BECE 6-Subject Aggregate (6-54)</label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="number"
                    min={6}
                    max={54}
                    value={editingCandidate.aggregate_score}
                    onChange={(e) => setEditingCandidate({...editingCandidate, aggregate_score: e.target.value})}
                    className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm font-mono tabular-nums focus:border-[#2B40B6] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={recalculateCandidateAggregate}
                    className="shrink-0 rounded-lg border border-[#2B40B6] px-2.5 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                  >
                    Auto-Calc
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 space-y-2 text-xs">
              <div className="font-semibold text-[#151515]">Core & Best Elective Grades (1–9)</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    ['English', 'english'],
                    ['Maths', 'maths'],
                    ['Science', 'science'],
                    ['Social', 'social'],
                    ['Elective 1', 'elective1'],
                    ['Elective 2', 'elective2'],
                    ['Elective 3', 'elective3'],
                    ['Elective 4', 'elective4'],
                  ] as const
                ).map(([label, field]) => (
                  <label key={field} className="block">
                    <span className="text-[#5A5A62]">{label}</span>
                    <input
                      type="number"
                      min={1}
                      max={9}
                      value={editingCandidate[field]}
                      onChange={(e) => setEditingCandidate({...editingCandidate, [field]: e.target.value})}
                      className="mt-0.5 w-full rounded border border-[#E0E0E1] bg-white px-2 py-1 font-mono text-xs tabular-nums focus:border-[#2B40B6] focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-medium text-[#151515]">Staff Consultation Notes</label>
              <textarea
                rows={2}
                value={editingCandidate.admin_notes}
                onChange={(e) => setEditingCandidate({...editingCandidate, admin_notes: e.target.value})}
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E0E0E1] pt-3">
              <button
                type="button"
                onClick={() => setEditingCandidate(null)}
                className="rounded-lg border border-[#E0E0E1] px-4 py-2 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Save Candidate Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ANNOUNCEMENTS & PUBLIC POLICIES CONTENT TAB */}
      {tab === 'announcements' && canManageCatalog && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E0E0E1] bg-white p-5">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#151515]">
                Content Management: Announcements, Policies &amp; Official Guides
              </h3>
              <p className="text-xs text-[#5A5A62]">
                Publish verified educational notices, edit public support channels and policies, or manage admission prospectuses and BECE/WASSCE schedules.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('curriculum')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-3.5 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Manage Prospectuses &amp; Exam Timetables
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Create Announcement */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await authFetch('/api/admin/announcements', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify(newAnnouncement),
                  });
                  const d = await res.json();
                  if (!res.ok) return flash(false, d.error || 'Could not publish announcement.');
                  flash(true, `Published announcement: ${newAnnouncement.title}`);
                  setNewAnnouncement({
                    title: '',
                    category: 'Admissions',
                    summary: '',
                    action_label: '',
                    action_target: '',
                    external_url: '',
                    source_attribution: 'EduTrust Ghana Editorial Notice',
                    published_at: new Date().toISOString().slice(0, 10),
                    is_published: 1,
                  });
                  loadAnnouncementsAndPolicies();
                  loadDashboard();
                  onRefreshPublicData();
                } catch {
                  flash(false, 'Network error publishing announcement.');
                }
              }}
              className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-5 space-y-3"
            >
              <h4 className="font-display text-base font-semibold text-[#151515]">
                Post Educational Announcement
              </h4>
              <input
                required
                placeholder="Announcement Title *"
                value={newAnnouncement.title}
                onChange={(e) => setNewAnnouncement({...newAnnouncement, title: e.target.value})}
                className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
              />
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                <select
                  aria-label="Announcement category"
                  value={newAnnouncement.category}
                  onChange={(e) =>
                    setNewAnnouncement({
                      ...newAnnouncement,
                      category: e.target.value as PlatformAnnouncement['category'],
                    })
                  }
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  <option value="Admissions">Admissions</option>
                  <option value="Scholarships">Scholarships</option>
                  <option value="Examinations">Examinations</option>
                  <option value="Learning">Learning</option>
                  <option value="General">General</option>
                </select>
                <input
                  placeholder="Source Attribution (e.g. GES / WAEC)"
                  value={newAnnouncement.source_attribution}
                  onChange={(e) => setNewAnnouncement({...newAnnouncement, source_attribution: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <input
                  placeholder="Button Label (e.g. Open Guide)"
                  value={newAnnouncement.action_label}
                  onChange={(e) => setNewAnnouncement({...newAnnouncement, action_label: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <select
                  aria-label="Optional section target"
                  value={newAnnouncement.action_target}
                  onChange={(e) => setNewAnnouncement({...newAnnouncement, action_target: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  <option value="">Internal Target Section (Optional)</option>
                  <option value="results-checker">Results &amp; Exam Centre</option>
                  <option value="prospectus">Admission Resources</option>
                  <option value="opportunities">Scholarships &amp; Opportunities</option>
                  <option value="learning-centre">Learning Centre</option>
                  <option value="schools-compare">School Comparison Centre</option>
                  <option value="help">Support &amp; Policies</option>
                </select>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  placeholder="Official External URL (Optional https://...)"
                  value={newAnnouncement.external_url}
                  onChange={(e) => setNewAnnouncement({...newAnnouncement, external_url: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />
                <input
                  type="date"
                  aria-label="Announcement publication date"
                  value={newAnnouncement.published_at}
                  onChange={(e) => setNewAnnouncement({...newAnnouncement, published_at: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
                />
              </div>
              <textarea
                required
                rows={3}
                placeholder="Concise announcement details *"
                value={newAnnouncement.summary}
                onChange={(e) => setNewAnnouncement({...newAnnouncement, summary: e.target.value})}
                className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-xs text-[#151515]"
              />
              <label className="inline-flex items-center gap-2 text-xs text-[#151515] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newAnnouncement.is_published === 1}
                  onChange={(e) => setNewAnnouncement({...newAnnouncement, is_published: e.target.checked ? 1 : 0})}
                />
                <span>Publish immediately on homepage &amp; support centre</span>
              </label>
              <button
                type="submit"
                className="w-full rounded-lg bg-[#2B40B6] py-2.5 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Save Announcement
              </button>
            </form>

            {/* Announcements List */}
            <div className="rounded-xl border border-[#E0E0E1] bg-white lg:col-span-7 overflow-hidden">
              <div className="border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
                <h4 className="font-display text-sm font-semibold text-[#151515]">
                  Educational Announcements ({announcements.length})
                </h4>
              </div>
              {announcements.length === 0 ? (
                <p className="p-5 text-xs text-[#5A5A62]">
                  No educational announcements posted yet. Notices published here appear cleanly on the homepage and Support Centre.
                </p>
              ) : (
                <div className="divide-y divide-[#E0E0E1]">
                  {announcements.map((ann) => (
                    <div key={ann.id} className="p-4 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-[#2B40B6]">{ann.category}</span>
                          <span className="mx-1.5 text-[#5A5A62]">·</span>
                          <strong className="text-[#151515]">{ann.title}</strong>
                        </div>
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                            ann.is_published
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-slate-100 text-[#475569]'
                          }`}
                        >
                          {ann.is_published ? 'Published' : 'Hidden'}
                        </span>
                      </div>
                      <p className="text-[#424248]">{ann.summary}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-[#5A5A62]">
                          Source: {ann.source_attribution} · {ann.published_at?.slice(0, 10)}
                        </span>
                        <div className="space-x-2.5">
                          <button
                            type="button"
                            onClick={() => setEditingAnnouncement(ann)}
                            className="font-medium text-[#0B0B60] hover:underline cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await authFetch(`/api/admin/announcements/${ann.id}`, {
                                method: 'PUT',
                                headers: {'Content-Type': 'application/json'},
                                body: JSON.stringify({is_published: ann.is_published ? 0 : 1}),
                              });
                              if (res.ok) {
                                flash(true, ann.is_published ? 'Announcement hidden.' : 'Announcement published.');
                                loadAnnouncementsAndPolicies();
                                loadDashboard();
                                onRefreshPublicData();
                              }
                            }}
                            className="font-medium text-[#2B40B6] hover:underline cursor-pointer"
                          >
                            {ann.is_published ? 'Unpublish' : 'Publish'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await authFetch(`/api/admin/announcements/${ann.id}`, {method: 'DELETE'});
                              if (res.ok) {
                                flash(true, 'Announcement deleted.');
                                loadAnnouncementsAndPolicies();
                                loadDashboard();
                                onRefreshPublicData();
                              }
                            }}
                            className="text-red-700 hover:underline cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {editingAnnouncement && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const res = await authFetch(`/api/admin/announcements/${editingAnnouncement.id}`, {
                      method: 'PUT',
                      headers: {'Content-Type': 'application/json'},
                      body: JSON.stringify(editingAnnouncement),
                    });
                    const d = await res.json();
                    if (!res.ok) return flash(false, d.error || 'Could not update announcement.');
                    flash(true, `Updated announcement: ${editingAnnouncement.title}`);
                    setEditingAnnouncement(null);
                    loadAnnouncementsAndPolicies();
                    onRefreshPublicData();
                  } catch {
                    flash(false, 'Network error updating announcement.');
                  }
                }}
                className="w-full max-w-lg rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-3 shadow-xl text-xs"
              >
                <div className="flex items-center justify-between border-b border-[#E0E0E1] pb-2">
                  <h4 className="font-display text-base font-bold text-[#151515]">Edit Educational Announcement</h4>
                  <button type="button" onClick={() => setEditingAnnouncement(null)} className="text-[#5A5A62] cursor-pointer">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <input
                  required
                  value={editingAnnouncement.title}
                  onChange={(e) => setEditingAnnouncement({...editingAnnouncement, title: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={editingAnnouncement.category}
                    onChange={(e) =>
                      setEditingAnnouncement({
                        ...editingAnnouncement,
                        category: e.target.value as PlatformAnnouncement['category'],
                      })
                    }
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    <option value="Admissions">Admissions</option>
                    <option value="Scholarships">Scholarships</option>
                    <option value="Examinations">Examinations</option>
                    <option value="Learning">Learning</option>
                    <option value="General">General</option>
                  </select>
                  <input
                    placeholder="Source Attribution"
                    value={editingAnnouncement.source_attribution}
                    onChange={(e) =>
                      setEditingAnnouncement({...editingAnnouncement, source_attribution: e.target.value})
                    }
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    placeholder="External URL"
                    value={editingAnnouncement.external_url || ''}
                    onChange={(e) => setEditingAnnouncement({...editingAnnouncement, external_url: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                  <input
                    type="date"
                    aria-label="Publication date"
                    value={(editingAnnouncement.published_at || '').slice(0, 10)}
                    onChange={(e) => setEditingAnnouncement({...editingAnnouncement, published_at: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  />
                </div>
                <textarea
                  required
                  rows={3}
                  value={editingAnnouncement.summary}
                  onChange={(e) => setEditingAnnouncement({...editingAnnouncement, summary: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingAnnouncement(null)}
                    className="rounded-lg border border-[#E0E0E1] px-3.5 py-2 font-semibold text-[#424248] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#2B40B6] px-4 py-2 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Policies & Official Support Contacts (Admin Roles Only) */}
          {isAdmin && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-5 space-y-3 text-xs">
                <h4 className="font-display text-base font-semibold text-[#151515]">
                  Official Support Contacts &amp; Disclaimers
                </h4>
                <div>
                  <label className="block font-medium text-[#151515]">Support Telephone</label>
                  <input
                    value={supportInfoDraft.support_phone}
                    onChange={(e) => setSupportInfoDraft({...supportInfoDraft, support_phone: e.target.value})}
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#151515]">WhatsApp Helpline</label>
                  <input
                    value={supportInfoDraft.support_whatsapp}
                    onChange={(e) => setSupportInfoDraft({...supportInfoDraft, support_whatsapp: e.target.value})}
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#151515]">Support Email</label>
                  <input
                    type="email"
                    value={supportInfoDraft.support_email}
                    onChange={(e) => setSupportInfoDraft({...supportInfoDraft, support_email: e.target.value})}
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#151515]">Support Operating Hours</label>
                  <input
                    value={supportInfoDraft.support_hours}
                    onChange={(e) => setSupportInfoDraft({...supportInfoDraft, support_hours: e.target.value})}
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#151515]">Homepage Independence Disclaimer</label>
                  <textarea
                    rows={3}
                    value={supportInfoDraft.independence_disclaimer}
                    onChange={(e) =>
                      setSupportInfoDraft({...supportInfoDraft, independence_disclaimer: e.target.value})
                    }
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingPolicies}
                  onClick={async () => {
                    setSavingPolicies(true);
                    try {
                      const res = await authFetch('/api/admin/policies', {
                        method: 'PUT',
                        headers: {'Content-Type': 'application/json'},
                        body: JSON.stringify({supportInfo: supportInfoDraft}),
                      });
                      const d = await res.json();
                      if (!res.ok) return flash(false, d.error || 'Could not update support contacts.');
                      flash(true, 'Official support contact channels and disclaimer updated.');
                      onRefreshPublicData();
                    } catch {
                      flash(false, 'Network error saving support settings.');
                    } finally {
                      setSavingPolicies(false);
                    }
                  }}
                  className="w-full rounded-lg bg-[#2B40B6] py-2 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer disabled:opacity-50"
                >
                  Save Support Contact Info
                </button>
              </div>

              <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-7 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-base font-semibold text-[#151515]">
                    Website Public Policies Editor ({policies.length} Policies)
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      const newId = `policy-${Date.now().toString(36)}`;
                      const created: PolicyItem = {
                        id: newId,
                        title: `${policies.length + 1}. New Policy Document`,
                        category: 'Platform Policy',
                        updated: new Date().toISOString().slice(0, 10),
                        status: 'Draft',
                        requires_legal_review: true,
                        review_note: 'Pending legal review prior to public release.',
                        body: ['Enter policy details here.'],
                      };
                      setPolicies((prev) => [...prev, created]);
                      setSelectedPolicyId(newId);
                      setPolicyBodyDraft(created.body.join('\n\n'));
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#F8F9FC] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Policy Document
                  </button>
                </div>

                {policies.length > 0 && (() => {
                  const activePolicy = policies.find((p) => p.id === selectedPolicyId) || policies[0];
                  return (
                    <>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <select
                          aria-label="Select website policy"
                          value={activePolicy.id}
                          onChange={(e) => {
                            const next = policies.find((p) => p.id === e.target.value);
                            setSelectedPolicyId(e.target.value);
                            if (next) setPolicyBodyDraft(next.body.join('\n\n'));
                          }}
                          className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                        >
                          {policies.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title} {p.status === 'Draft' ? '(Draft)' : ''}
                            </option>
                          ))}
                        </select>
                        <input
                          type="date"
                          aria-label="Last reviewed date"
                          value={activePolicy.updated || '2026-11-01'}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setPolicies((prev) =>
                              prev.map((p) => (p.id === activePolicy.id ? {...p, updated: nextVal} : p))
                            );
                          }}
                          className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <input
                          aria-label="Policy title"
                          value={activePolicy.title || ''}
                          onChange={(e) => {
                            const nextTitle = e.target.value;
                            setPolicies((prev) =>
                              prev.map((p) => (p.id === activePolicy.id ? {...p, title: nextTitle} : p))
                            );
                          }}
                          className="sm:col-span-2 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 font-semibold text-[#151515]"
                        />
                        <select
                          aria-label="Policy publication status"
                          value={activePolicy.status === 'Draft' ? 'Draft' : 'Published'}
                          onChange={(e) => {
                            const nextStatus = e.target.value === 'Draft' ? 'Draft' : 'Published';
                            setPolicies((prev) =>
                              prev.map((p) => (p.id === activePolicy.id ? {...p, status: nextStatus} : p))
                            );
                          }}
                          className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                        >
                          <option value="Published">Status: Published</option>
                          <option value="Draft">Status: Draft (Admin Only)</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 items-center">
                        <label className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-amber-950 font-medium">
                          <input
                            type="checkbox"
                            checked={activePolicy.requires_legal_review !== false}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setPolicies((prev) =>
                                prev.map((p) =>
                                  p.id === activePolicy.id ? {...p, requires_legal_review: checked} : p
                                )
                              );
                            }}
                          />
                          <span>Flag: Requires legal review before commercial launch</span>
                        </label>
                        <input
                          placeholder="Legal / governance review note..."
                          value={activePolicy.review_note || ''}
                          onChange={(e) => {
                            const nextNote = e.target.value;
                            setPolicies((prev) =>
                              prev.map((p) => (p.id === activePolicy.id ? {...p, review_note: nextNote} : p))
                            );
                          }}
                          className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                        />
                      </div>

                      <textarea
                        rows={8}
                        value={policyBodyDraft}
                        onChange={(e) => setPolicyBodyDraft(e.target.value)}
                        placeholder="Separate paragraphs with a blank line..."
                        className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 leading-relaxed text-[#151515]"
                      />
                      <button
                        type="button"
                        disabled={savingPolicies}
                        onClick={async () => {
                          const paras = policyBodyDraft
                            .split(/\n{2,}/)
                            .map((s) => s.trim())
                            .filter(Boolean);
                          if (paras.length === 0) {
                            return flash(false, 'Policy text must contain at least one paragraph.');
                          }
                          const updatedList = policies.map((p) =>
                            p.id === activePolicy.id ? {...p, body: paras} : p
                          );
                          setPolicies(updatedList);
                          setSavingPolicies(true);
                          try {
                            const res = await authFetch('/api/admin/policies', {
                              method: 'PUT',
                              headers: {'Content-Type': 'application/json'},
                              body: JSON.stringify({policies: updatedList}),
                            });
                            const d = await res.json();
                            if (!res.ok) return flash(false, d.error || 'Could not save policies.');
                            flash(true, 'Website policy updated successfully.');
                          } catch {
                            flash(false, 'Network error saving website policy.');
                          } finally {
                            setSavingPolicies(false);
                          }
                        }}
                        className="rounded-lg bg-[#2B40B6] px-4 py-2 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer disabled:opacity-50"
                      >
                        Save Policy Updates
                      </button>
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {/* Featured Institutions Quick Manager */}
          {canManageCatalog && (
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-base font-semibold text-[#151515]">
                    Featured Institutions Quick Manager (
                    {schools.filter((s) => !s.is_archived && Number(s.is_featured) === 1).length})
                  </h4>
                  <p className="text-[11px] text-[#5A5A62]">
                    Highlight verified Ghanaian institutions across the public homepage and directory Featured Only filter.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTab('schools');
                    setAdminFeaturedOnly(false);
                  }}
                  className="rounded-lg border border-[#2B40B6] bg-white px-3 py-1.5 font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                >
                  Select Institutions in Directory Tab
                </button>
              </div>
              {schools.filter((s) => !s.is_archived && Number(s.is_featured) === 1).length === 0 ? (
                <p className="text-[#5A5A62]">
                  No institutions are currently featured. Use the Feature toggle button in the Institutions tab to feature schools.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {schools
                    .filter((s) => !s.is_archived && Number(s.is_featured) === 1)
                    .map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#151515]">{s.name}</div>
                          <div className="text-[11px] text-[#5A5A62]">
                            {s.directory_section} · {s.region}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleFeaturedSchool(s)}
                          className="shrink-0 font-semibold text-amber-800 hover:underline cursor-pointer"
                        >
                          Unfeature
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* EDIT ADVERTISEMENT CAMPAIGN MODAL */}
      {editingAd && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Advertisement Campaign"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleSaveAdEdit}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-3 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-[#E0E0E1] pb-3">
              <div>
                <h4 className="font-display text-base font-bold text-[#151515]">Edit Advertisement Campaign</h4>
                <p className="text-[11px] text-[#5A5A62]">
                  Campaign #{editingAd.id} · All campaigns remain strictly labelled Sponsored and never use private student records.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close campaign edit form"
                onClick={() => setEditingAd(null)}
                className="rounded-lg p-1.5 text-[#5A5A62] hover:bg-[#F2F2F2] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {adData?.advertisers && adData.advertisers.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">
                    Linked Registered Advertiser (Optional)
                  </label>
                  <select
                    aria-label="Edit registered advertiser"
                    value={editingAd.advertiser_id}
                    onChange={(e) => {
                      const adv = adData.advertisers?.find((x) => String(x.id) === e.target.value);
                      setEditingAd({
                        ...editingAd,
                        advertiser_id: e.target.value,
                        advertiser_name: adv ? String(adv.organization_name) : editingAd.advertiser_name,
                      });
                    }}
                    className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                  >
                    <option value="">Registered Advertiser (Optional — or type name below)...</option>
                    {adData.advertisers.map((adv) => (
                      <option key={String(adv.id)} value={String(adv.id)}>
                        {String(adv.organization_name)} ({String(adv.category)}){Number(adv.is_test_data || 0) === 1 ? ' [TEST/DEMO]' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">Advertiser Name *</label>
                <input
                  required
                  placeholder="Advertiser Name *"
                  value={editingAd.advertiser_name}
                  onChange={(e) => setEditingAd({...editingAd, advertiser_name: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">Campaign Title *</label>
                <input
                  required
                  placeholder="Campaign Title *"
                  value={editingAd.title}
                  onChange={(e) => setEditingAd({...editingAd, title: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">Campaign Type / Format *</label>
                <select
                  aria-label="Edit campaign format"
                  value={editingAd.format}
                  onChange={(e) => setEditingAd({...editingAd, format: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  <option value="Educational Banner">Educational Banner</option>
                  <option value="Sponsored School Profile">Sponsored School Profile</option>
                  <option value="Admission Announcement">Admission Announcement</option>
                  <option value="Open-Day Promotion">Open-Day Promotion</option>
                  <option value="Sponsored Programme">Sponsored Programme</option>
                  <option value="Product Promotion">Educational Product Promotion</option>
                  <option value="Advertiser Listing">Advertiser Listing</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">Campaign Category</label>
                <input
                  placeholder="Category (e.g. Education, Bookshops, Tutoring & STEM)"
                  value={editingAd.category}
                  onChange={(e) => setEditingAd({...editingAd, category: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
              </div>
              <PlacementMultiSelect
                idPrefix="edit-ad-placement"
                selected={editingAd.placements}
                onChange={(placements) => setEditingAd({...editingAd, placements})}
              />
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">
                  Linked Sponsored Institution (Optional)
                </label>
                <select
                  aria-label="Edit sponsored institution"
                  value={editingAd.school_id}
                  onChange={(e) => setEditingAd({...editingAd, school_id: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  <option value="">Link Sponsored Institution (Optional)...</option>
                  {schools
                    .filter((s) => !s.is_archived)
                    .map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.name} ({s.region})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">Approval Status</label>
                <select
                  aria-label="Edit approval status"
                  value={editingAd.approval_status}
                  onChange={(e) => setEditingAd({...editingAd, approval_status: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                >
                  <option value="Approved">Approved</option>
                  <option value="Pending">Pending</option>
                  <option value="Paused">Paused</option>
                  <option value="Expired">Expired</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">Budget / Fee (GHS)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Fee (GHS)"
                  value={editingAd.fee_ghs}
                  onChange={(e) => setEditingAd({...editingAd, fee_ghs: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 font-mono text-[#151515]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">Start Date *</label>
                <input
                  required
                  type="date"
                  value={editingAd.start_date}
                  onChange={(e) => setEditingAd({...editingAd, start_date: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-1.5 text-[#151515]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">End Date *</label>
                <input
                  required
                  type="date"
                  value={editingAd.end_date}
                  onChange={(e) => setEditingAd({...editingAd, end_date: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-1.5 text-[#151515]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">
                  Destination URL (https://..., http://..., or #section) *
                </label>
                <input
                  required
                  type="text"
                  placeholder="Destination URL (https://..., http://..., or #prospectus)"
                  value={editingAd.destination_url}
                  onChange={(e) => setEditingAd({...editingAd, destination_url: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
              </div>
              <label className="sm:col-span-2 flex items-center gap-2 rounded-lg border border-[#E0E0E1] bg-[#F8F9FC] px-3 py-2 text-[#424248] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingAd.is_test_data}
                  onChange={(e) => setEditingAd({...editingAd, is_test_data: e.target.checked})}
                  className="h-4 w-4 accent-[#2B40B6] cursor-pointer"
                />
                <span>Classify as <strong>Test / Demo</strong> campaign (exclude from genuine KPIs, CTR &amp; Revenue)</span>
              </label>
              <div className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-2.5 space-y-2">
                <label className="block text-[11px] font-medium text-[#151515]">
                  Campaign Banner / Creative (PNG, JPG, WEBP or URL)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp"
                    onChange={handleEditAdBannerUpload}
                    className="text-[11px]"
                  />
                  <input
                    placeholder="Banner URL"
                    value={editingAd.banner_url}
                    onChange={(e) => setEditingAd({...editingAd, banner_url: e.target.value})}
                    className="flex-1 min-w-[180px] rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1 text-[#151515]"
                  />
                </div>
                {sanitizeExternalUrl(editingAd.banner_url, false, true) && (
                  <div className="flex items-center gap-3">
                    <img
                      src={apiUrl(sanitizeExternalUrl(editingAd.banner_url, false, true) || '') || undefined}
                      alt="Campaign banner preview"
                      referrerPolicy="no-referrer"
                      className="h-12 w-20 rounded border border-[#E0E0E1] bg-white object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setEditingAd({...editingAd, banner_url: ''})}
                      className="text-[11px] font-medium text-red-700 hover:underline cursor-pointer"
                    >
                      Remove Banner
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#5A5A62] mb-0.5">Campaign Description *</label>
              <textarea
                required
                rows={3}
                value={editingAd.description}
                onChange={(e) => setEditingAd({...editingAd, description: e.target.value})}
                className="w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E0E0E1] pt-3">
              <button
                type="button"
                onClick={() => setEditingAd(null)}
                className="rounded-lg border border-[#E0E0E1] px-4 py-2 font-semibold text-[#424248] hover:bg-[#F2F2F2] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#2B40B6] px-4 py-2 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Save Campaign Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT ADVERTISER MODAL */}
      {editingAdvertiser && !editingAd && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Advertiser Details"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleSaveAdvertiserEdit}
            className="w-full max-w-lg rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-3 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-[#E0E0E1] pb-3">
              <h4 className="font-display text-base font-bold text-[#151515]">Edit Advertiser Details</h4>
              <button
                type="button"
                onClick={() => setEditingAdvertiser(null)}
                className="rounded-lg p-1.5 text-[#5A5A62] hover:bg-[#F2F2F2] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                required
                placeholder="Organisation Name *"
                value={editingAdvertiser.organization_name}
                onChange={(e) => setEditingAdvertiser({...editingAdvertiser, organization_name: e.target.value})}
                className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
              />
              <select
                aria-label="Edit advertiser category"
                value={editingAdvertiser.category}
                onChange={(e) => setEditingAdvertiser({...editingAdvertiser, category: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
              >
                <option value="SHS / School">SHS / School</option>
                <option value="University">University / Tertiary</option>
                <option value="TVET Institution">Accredited TVET</option>
                <option value="Bookshop / Publisher">Publisher / Bookshop</option>
                <option value="Bookshops & Publishers">Bookshops &amp; Publishers</option>
                <option value="Tutoring / STEM">Tutoring / STEM</option>
                <option value="STEM & Tutoring Providers">STEM &amp; Tutoring Providers</option>
                <option value="TVET Institutions">TVET Institutions</option>
                <option value="EdTech">Educational Technology</option>
              </select>
              <input
                required
                placeholder="Contact Person *"
                value={editingAdvertiser.contact_name}
                onChange={(e) => setEditingAdvertiser({...editingAdvertiser, contact_name: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
              />
              <input
                required
                type="email"
                placeholder="Contact Email *"
                value={editingAdvertiser.contact_email}
                onChange={(e) => setEditingAdvertiser({...editingAdvertiser, contact_email: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
              />
              <input
                placeholder="Phone / WhatsApp"
                value={editingAdvertiser.contact_phone}
                onChange={(e) => setEditingAdvertiser({...editingAdvertiser, contact_phone: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
              />
              <input
                placeholder="Website (https://...)"
                value={editingAdvertiser.website}
                onChange={(e) => setEditingAdvertiser({...editingAdvertiser, website: e.target.value})}
                className="sm:col-span-2 rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
              />
              <label className="sm:col-span-2 flex items-center gap-2 text-[#151515]">
                <input
                  type="checkbox"
                  checked={editingAdvertiser.is_verified}
                  onChange={(e) => setEditingAdvertiser({...editingAdvertiser, is_verified: e.target.checked})}
                />
                <span>Verified Advertiser Account</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E0E0E1] pt-3">
              <button
                type="button"
                onClick={() => setEditingAdvertiser(null)}
                className="rounded-lg border border-[#E0E0E1] px-4 py-2 font-semibold text-[#424248] hover:bg-[#F2F2F2] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#2B40B6] px-4 py-2 font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Save Advertiser Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
