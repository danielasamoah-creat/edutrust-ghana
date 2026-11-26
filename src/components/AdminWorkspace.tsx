import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Archive,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  Database,
  Download,
  Edit3,
  FileDown,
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
  Trash2,
  Upload,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import {jsPDF} from 'jspdf';
import {
  INSTITUTION_CATEGORIES,
  LEARNING_CATEGORIES,
  OPPORTUNITY_TYPES,
  type AuthUser,
  type CareerAssessmentTrack,
  type CounsellingBooking,
  type CounsellorPublic,
  type DirectorySection,
  type InstitutionCategoryRecord,
  type LearningResource,
  type OpportunityRecord,
  type Programme,
  type School,
  type SchoolCategory,
  type StemClassification,
  type VerificationStatus,
} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {CounsellorWorkspace} from './CounsellorWorkspace';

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
  | 'counselling'
  | 'candidates'
  | 'ads'
  | 'support'
  | 'reports'
  | 'settings';

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = (props) => {
  if (props.user.role === 'counsellor') {
    return (
      <CounsellorWorkspace
        user={props.user}
        onLogout={props.onLogout}
        onRefreshUser={props.onRefreshUser}
      />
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
  const canManageCatalog = isAdmin || isContentManager;
  const canAccessCandidates = isAdmin || user.role === 'teacher';

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [notice, setNotice] = useState<{ok: boolean; msg: string} | null>(null);

  // Dashboard state
  const [dash, setDash] = useState<{
    stats: Record<string, number>;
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
  const [adminVerificationFilter, setAdminVerificationFilter] = useState<'All' | VerificationStatus>('All');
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
  const [newProsp, setNewProsp] = useState({
    academic_year: '2026/2027',
    title: '',
    version_label: 'v1.0',
    school_id: '',
    reporting_date: '',
    uniform_notes: '',
    rules_notes: '',
    pdf_url: '',
    fees_summary: '',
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
  const [newResource, setNewResource] = useState({
    title: '',
    category: LEARNING_CATEGORIES[0] as string,
    subject: '',
    level_tag: 'JHS / SHS',
    summary: '',
    content_body: '',
    resource_type: 'Article' as LearningResource['resource_type'],
    file_url: '',
    external_url: '',
    copyright_owner: '',
    copyright_confirmed: false,
    source_attribution: '',
  });
  const [oppsList, setOppsList] = useState<OpportunityRecord[]>([]);
  const [newOpp, setNewOpp] = useState({
    title: '',
    opportunity_type: OPPORTUNITY_TYPES[0] as string,
    provider: '',
    description: '',
    eligibility: '',
    requirements: '',
    deadline: '',
    application_instructions: '',
    official_link: '',
    source_of_info: '',
    verification_status: 'Verified' as 'Verified' | 'Provisional' | 'Unverified',
  });

  // Counselling & Bookings oversight state
  const [counsellorsAdmin, setCounsellorsAdmin] = useState<Array<CounsellorPublic & {email?: string; active_slots?: number; total_bookings?: number}>>([]);
  const [bookingsAdmin, setBookingsAdmin] = useState<CounsellingBooking[]>([]);
  const [bookingDrafts, setBookingDrafts] = useState<Record<number, {counsellor_id: string; availability_id: string; appointment_date: string; appointment_time: string; mode: 'Telephone' | 'Online'; status: string; reschedule_reason: string}>>({});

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
    preferred_school_id: '',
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
    ads: Array<Record<string, unknown>>;
    advertisers?: Array<Record<string, unknown>>;
    enquiries: Array<Record<string, unknown>>;
    payments: Array<Record<string, unknown>>;
    gatewayConfig?: {
      paystackConfigured: boolean;
      flutterwaveConfigured: boolean;
      hubtelConfigured: boolean;
    };
  } | null>(null);
  const [newAdvertiser, setNewAdvertiser] = useState({
    organization_name: '',
    category: 'SHS / School',
    contact_name: '',
    contact_email: '',
    contact_phone: '',
    website: '',
    is_verified: true,
  });
  const [newAd, setNewAd] = useState({
    advertiser_id: '',
    advertiser_name: '',
    title: '',
    description: '',
    format: 'Educational Banner',
    category: 'Bookshops',
    placement: 'School Directory',
    destination_url: 'https://',
    banner_url: '',
    school_id: '',
    start_date: '2026-01-01',
    end_date: '2026-12-31',
    fee_ghs: '500',
    approval_status: 'Approved',
  });
  const [newPay, setNewPay] = useState({
    advertisement_id: '',
    provider: 'Manual',
    reference: '',
    amount_ghs: '',
    notes: '',
  });
  const [confirmDeleteAdId, setConfirmDeleteAdId] = useState<number | null>(null);

  // Support state
  const [tickets, setTickets] = useState<Array<Record<string, unknown>>>([]);
  const [ticketReplies, setTicketReplies] = useState<Record<number, string>>({});
  const [ticketStatuses, setTicketStatuses] = useState<Record<number, string>>({});

  // Users & Settings state
  const [usersList, setUsersList] = useState<Array<Record<string, unknown>>>([]);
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
  const [uploadStatus, setUploadStatus] = useState('');
  const [restoreStatus, setRestoreStatus] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  const flash = useCallback((ok: boolean, msg: string) => {
    setNotice({ok, msg});
    setTimeout(() => setNotice(null), 5000);
  }, []);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/dashboard');
      if (res.ok) setDash(await res.json());
    } catch {
      // silent refresh failure
    }
  }, []);

  const loadSchools = useCallback(async () => {
    try {
      const [sRes, cRes] = await Promise.all([
        fetch('/api/admin/schools'),
        fetch('/api/admin/institution-categories'),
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
      const [res, cRes] = await Promise.all([fetch('/api/admin/programmes'), fetch('/api/admin/content')]);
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
      const res = await fetch(`/api/admin/candidates?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setCandidates(d.candidates || []);
      }
    } catch {
      // ignore
    }
  }, [canAccessCandidates, candSearch, candRegion, candExamYear]);

  const loadAds = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await fetch('/api/admin/ads');
      if (res.ok) setAdData(await res.json());
    } catch {
      // ignore
    }
  }, [isAdmin]);

  const loadSupport = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await fetch('/api/admin/support');
      if (res.ok) {
        const d = await res.json();
        setTickets(d.tickets || []);
      }
    } catch {
      // ignore
    }
  }, [isAdmin]);

  const loadLearningAndOpps = useCallback(async () => {
    if (!canManageCatalog) return;
    try {
      const [lrRes, opRes] = await Promise.all([
        fetch('/api/admin/learning-resources'),
        fetch('/api/admin/opportunities'),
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
      const res = await fetch('/api/admin/career-assessment');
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
      const [cRes, bRes] = await Promise.all([fetch('/api/admin/counsellors'), fetch('/api/admin/bookings')]);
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
      const res = await fetch('/api/admin/reports');
      if (res.ok) setReportsData(await res.json());
    } catch {
      // ignore
    }
  }, [isAdmin]);

  const loadUsersAndSettings = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [uRes, sRes] = await Promise.all([fetch('/api/admin/users'), fetch('/api/admin/settings')]);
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

  useEffect(() => {
    loadDashboard();
    loadSchools();
  }, [loadDashboard, loadSchools]);

  useEffect(() => {
    if (tab === 'curriculum') {
      loadCurriculum();
      loadAssessmentTracks();
    }
    if (tab === 'learning') loadLearningAndOpps();
    if (tab === 'counselling') loadCounsellingAdmin();
    if (tab === 'candidates') {
      loadCandidates();
      loadCurriculum();
    }
    if (tab === 'ads') loadAds();
    if (tab === 'support') loadSupport();
    if (tab === 'reports') loadReportsData();
    if (tab === 'settings') loadUsersAndSettings();
  }, [
    tab,
    loadCurriculum,
    loadAssessmentTracks,
    loadLearningAndOpps,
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
  }, [schools, adminSchoolSearch, adminSectionFilter, adminVerificationFilter]);

  const availableAdminCategories = useMemo(() => {
    if (institutionCategories.length > 0) {
      return institutionCategories.map((c) => c.name);
    }
    return [...INSTITUTION_CATEGORIES];
  }, [institutionCategories]);

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/schools', {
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
      const res = await fetch(`/api/admin/schools/${id}/verification`, {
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
      const res = await fetch(`/api/admin/schools/${editingSchool.id}`, {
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
          physical_address: editingSchool.physical_address,
          gps_location: editingSchool.gps_location,
          phone: editingSchool.phone,
          whatsapp: editingSchool.whatsapp,
          email: editingSchool.email,
          website: editingSchool.website,
          facebook_url: editingSchool.facebook_url,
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

  const handleArchiveSchool = async (id: number, archived = true) => {
    try {
      const res = archived
        ? await fetch(`/api/admin/schools/${id}`, {method: 'DELETE'})
        : await fetch(`/api/admin/schools/${id}/verification`, {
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
      const res = await fetch(`/api/admin/schools/${id}?permanent=1`, {method: 'DELETE'});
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
      const res = await fetch('/api/admin/schools/duplicates');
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
      const res = await fetch('/api/admin/schools/deduplicate', {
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
      const res = await fetch('/api/admin/institution-categories', {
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

  const handleToggleCategoryActive = async (cat: InstitutionCategoryRecord) => {
    try {
      const res = await fetch(`/api/admin/institution-categories/${cat.id}`, {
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
      const res = await fetch(`/api/admin/institution-categories/${cat.id}`, {method: 'DELETE'});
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
      const res = await fetch('/api/admin/import/schools', {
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
      const res = await fetch('/api/admin/candidates', {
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
        preferred_school_id: '',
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
      const res = await fetch(`/api/admin/candidates/${editingCandidate.id}`, {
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
      const res = await fetch(`/api/admin/candidates/${id}`, {method: 'DELETE'});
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

  const exportCandidatePdf = (c: Record<string, unknown>) => {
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
    doc.save(`edutrust-ghana-candidate-${String(c.candidate_code || c.id)}.pdf`);
  };

  const handleRegisterAdvertiser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/advertisers', {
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
      const res = await fetch(`/api/admin/advertisers/${id}`, {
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

  const handleAdBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', 'Advertisement Banner');
    try {
      const res = await fetch('/api/admin/upload', {method: 'POST', body: fd});
      const d = await res.json();
      if (res.ok && d.url) {
        setNewAd((prev) => ({...prev, banner_url: d.url}));
        flash(true, `Ad material uploaded: ${d.original_name}`);
      } else {
        flash(false, d.error || 'Banner image rejected.');
      }
    } catch {
      flash(false, 'Network error uploading banner image.');
    }
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/ads', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(newAd),
      });
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Failed to create advertisement.');
      flash(true, 'Advertisement created.');
      setNewAd({
        advertiser_id: '',
        advertiser_name: '',
        title: '',
        description: '',
        format: 'Educational Banner',
        category: 'Bookshops',
        placement: 'School Directory',
        destination_url: 'https://',
        banner_url: '',
        school_id: '',
        start_date: '2026-01-01',
        end_date: '2026-12-31',
        fee_ghs: '500',
        approval_status: 'Approved',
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
      const res = await fetch(`/api/admin/ads/${id}`, {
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

  const handleDeleteAd = async (id: number) => {
    try {
      const res = await fetch(`/api/admin/ads/${id}`, {method: 'DELETE'});
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not delete advertisement.');
      setConfirmDeleteAdId(null);
      flash(true, 'Advertisement removed.');
      loadAds();
      loadDashboard();
      onRefreshPublicData();
    } catch {
      flash(false, 'Network error removing campaign.');
    }
  };

  const handleEnquiryStatus = async (id: number, status: string) => {
    try {
      const res = await fetch(`/api/admin/ad-enquiries/${id}`, {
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
      const res = await fetch('/api/admin/payments', {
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

  const exportRevenuePdf = () => {
    if (!adData) return;
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('EduTrust Ghana — Advertising Revenue Report', 14, 18);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleDateString()}`, 14, 26);
    let y = 36;
    for (const p of adData.payments) {
      doc.text(
        `${p.reference} | ${p.advertiser_name} | ${p.provider} | GHS ${Number(p.amount_ghs).toFixed(2)} | ${p.status}`,
        14,
        y
      );
      y += 7;
    }
    doc.save('edutrust-ghana-ad-revenue.pdf');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', 'Prospectus / Asset');
    try {
      const res = await fetch('/api/admin/upload', {method: 'POST', body: fd});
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
      const res = await fetch('/api/admin/restore', {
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
      const res = await fetch(`/api/admin/users/${userId}/issue-reset`, {method: 'POST'});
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
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      return flash(false, 'Type DELETE to confirm permanent removal of your account.');
    }
    try {
      const res = await fetch('/api/auth/account', {method: 'DELETE'});
      const d = await res.json();
      if (!res.ok) return flash(false, d.error || 'Could not delete account.');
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
            ['counselling', 'Counselling & Bookings', isAdmin, Calendar],
            ['candidates', 'Candidates (Private)', canAccessCandidates, Users],
            ['ads', 'Ads & Revenue', isAdmin, Megaphone],
            ['support', 'Support Tickets', isAdmin, Headset],
            ['reports', 'Reports', isAdmin, BarChart3],
            ['settings', 'Users, MFA & Backups', isAdmin, Settings],
          ] as ReadonlyArray<readonly [
            'dashboard' | 'schools' | 'curriculum' | 'learning' | 'counselling' | 'candidates' | 'ads' | 'support' | 'reports' | 'settings',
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
                ['Active Opportunities', dash.stats.opportunitiesActiveCount ?? 0, Award, 'text-amber-700'],
                ['Active Ads', dash.stats.activeAds, Megaphone, 'text-[#2B40B6]'],
                ...(canAccessCandidates
                  ? [['Candidates (Private)', dash.stats.totalCandidates, Users, 'text-teal-700']]
                  : []),
                ...(isAdmin
                  ? [
                      ['Approved Counsellors', dash.stats.approvedCounsellorsCount ?? 0, Users, 'text-teal-700'],
                      ['Counselling Bookings', dash.stats.totalBookingsCount ?? 0, Calendar, 'text-[#2B40B6]'],
                      ['Registered Users', dash.stats.registeredUsers, Users, 'text-[#0B0B60]'],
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
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3 py-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {sanitizeExternalUrl(newSchool.logo_url, false, true) ? (
                      <img
                        src={sanitizeExternalUrl(newSchool.logo_url, false, true)!}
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
                          const res = await fetch('/api/admin/upload', {method: 'POST', body: fd});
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
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'edutrust-ghana-institutions-template.csv';
                      a.click();
                      URL.revokeObjectURL(url);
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
                  <a
                    href="/api/admin/export/schools.csv"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2]"
                  >
                    <Download className="h-3.5 w-3.5" /> Export All Institutions CSV
                  </a>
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
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  placeholder="Filter name, code, region, category..."
                  value={adminSchoolSearch}
                  onChange={(e) => setAdminSchoolSearch(e.target.value)}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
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
                        <div className="font-medium text-[#151515]">{s.name}</div>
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
                      const res = await fetch('/api/admin/programmes', {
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
                <h4 className="font-display text-sm font-semibold text-[#151515]">Publish School-Specific Prospectus</h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    placeholder="Academic Year (e.g. 2026/2027)"
                    value={newProsp.academic_year}
                    onChange={(e) => setNewProsp({...newProsp, academic_year: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Version Label (e.g. v1.0)"
                    value={newProsp.version_label}
                    onChange={(e) => setNewProsp({...newProsp, version_label: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Prospectus Title"
                    value={newProsp.title}
                    onChange={(e) => setNewProsp({...newProsp, title: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] sm:col-span-2 focus:border-[#2B40B6] focus:outline-none"
                  />
                  <select
                    value={newProsp.school_id}
                    onChange={(e) => setNewProsp({...newProsp, school_id: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="">National Harmonised Guidance</option>
                    {schools.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <input
                    placeholder="Reporting Date Info"
                    value={newProsp.reporting_date}
                    onChange={(e) => setNewProsp({...newProsp, reporting_date: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                  <input
                    placeholder="Fees Summary (only if officially published)"
                    value={newProsp.fees_summary}
                    onChange={(e) => setNewProsp({...newProsp, fees_summary: e.target.value})}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] sm:col-span-2 focus:border-[#2B40B6] focus:outline-none"
                  />
                  <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                    <input
                      placeholder="Prospectus PDF URL (/uploads/... or https://...)"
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
                          const res = await fetch('/api/admin/upload', {method: 'POST', body: fd});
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
                  placeholder="Uniform & reporting notes (optional)"
                  value={newProsp.uniform_notes}
                  onChange={(e) => setNewProsp({...newProsp, uniform_notes: e.target.value})}
                  className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await fetch('/api/admin/prospectuses', {
                        method: 'POST',
                        headers: {'Content-Type': 'application/json'},
                        body: JSON.stringify(newProsp),
                      });
                      const d = await res.json();
                      if (!res.ok) return flash(false, d.error || 'Could not publish prospectus.');
                      flash(true, 'Prospectus version published.');
                      setNewProsp({
                        academic_year: '2026/2027',
                        title: '',
                        version_label: 'v1.0',
                        school_id: '',
                        reporting_date: '',
                        uniform_notes: '',
                        rules_notes: '',
                        pdf_url: '',
                        fees_summary: '',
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
                              const res = await fetch(`/api/admin/eligibility-rules/${rid}`, {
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
                        const res = await fetch('/api/admin/subjects', {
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

          {/* Prospectuses Versions Management */}
          {currData.prospectuses && currData.prospectuses.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
              <div className="border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
                <h4 className="font-display text-sm font-semibold text-[#151515]">Published & Archived Prospectuses</h4>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                  <tr>
                    <th className="p-3">Academic Year</th>
                    <th className="p-3">Title & Version</th>
                    <th className="p-3">Scope / School</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E0E1]">
                  {currData.prospectuses.map((p) => {
                    const isPublished = String(p.status) === 'Published';
                    return (
                      <tr key={String(p.id)} className="hover:bg-[#F2F2F2]/60">
                        <td className="p-3 font-mono text-[#2B40B6]">{String(p.academic_year)}</td>
                        <td className="p-3 font-medium text-[#151515]">
                          {String(p.title)} <span className="text-[#5A5A62]">({String(p.version_label)})</span>
                        </td>
                        <td className="p-3 text-[#424248]">{String(p.school_name || 'National Harmonised')}</td>
                        <td className="p-3 font-semibold text-[#151515]">{String(p.status)}</td>
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const nextStatus = isPublished ? 'Archived' : 'Published';
                                const res = await fetch(`/api/admin/prospectuses/${p.id}/status`, {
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
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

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
                      const res = await fetch(`/api/admin/content/${newContent.kind}`, {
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
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const res = await fetch(`/api/admin/content/${kind}/${item.id}`, {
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
                              className={`shrink-0 font-semibold hover:underline cursor-pointer ${
                                isPub ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {isPub ? 'Published' : 'Hidden'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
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
                    const res = await fetch('/api/admin/career-assessment', {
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
                          const res = await fetch(`/api/admin/career-assessment/${tr.id}`, {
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
                  const res = await fetch('/api/admin/learning-resources', {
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
                    level_tag: 'JHS / SHS',
                    summary: '',
                    content_body: '',
                    resource_type: 'Article',
                    file_url: '',
                    external_url: '',
                    copyright_owner: '',
                    copyright_confirmed: false,
                    source_attribution: '',
                  });
                  loadLearningAndOpps();
                  loadDashboard();
                  onRefreshPublicData();
                } catch {
                  flash(false, 'Network error saving learning resource.');
                }
              }}
              className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-3"
            >
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-[#2B40B6]" />
                <h3 className="font-display text-lg font-semibold text-[#151515]">Add Learning Centre Resource</h3>
              </div>
              <p className="text-xs text-[#5A5A62]">
                Only publish study notes, past questions, or external educational materials owned or explicitly authorised under Ghana Copyright Act, 2005 (Act 690).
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
                  placeholder="Subject (e.g. Core Mathematics)"
                  value={newResource.subject}
                  onChange={(e) => setNewResource({...newResource, subject: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <input
                  placeholder="Target Level (e.g. JHS 3 / BECE, SHS 1-3)"
                  value={newResource.level_tag}
                  onChange={(e) => setNewResource({...newResource, level_tag: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <input
                  required
                  placeholder="Copyright Owner / Rightsholder *"
                  value={newResource.copyright_owner}
                  onChange={(e) => setNewResource({...newResource, copyright_owner: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <input
                  placeholder="Source / Attribution Note"
                  value={newResource.source_attribution}
                  onChange={(e) => setNewResource({...newResource, source_attribution: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <div className="sm:col-span-2 flex flex-wrap gap-2">
                  <input
                    placeholder="PDF / File URL (/uploads/... or https://...)"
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
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const fd = new FormData();
                        fd.append('file', file);
                        fd.append('category', 'Learning Resource PDF');
                        const res = await fetch('/api/admin/upload', {method: 'POST', body: fd});
                        const d = await res.json();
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
                placeholder="Full Study Article / Revision Notes (optional if PDF or External Link)..."
                value={newResource.content_body}
                onChange={(e) => setNewResource({...newResource, content_body: e.target.value})}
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
                  const res = await fetch('/api/admin/opportunities', {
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
                    provider: '',
                    description: '',
                    eligibility: '',
                    requirements: '',
                    deadline: '',
                    application_instructions: '',
                    official_link: '',
                    source_of_info: '',
                    verification_status: 'Verified',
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
                Only add real, verified scholarships, bursaries, competitions, internships, or educational workshops. Past deadlines auto-flag as Expired.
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
                <input
                  required
                  placeholder="Sponsor / Provider Organisation *"
                  value={newOpp.provider}
                  onChange={(e) => setNewOpp({...newOpp, provider: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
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
                <input
                  placeholder="Official Application Link (https://...)"
                  value={newOpp.official_link}
                  onChange={(e) => setNewOpp({...newOpp, official_link: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
                <input
                  placeholder="Source of Information / Announcement URL"
                  value={newOpp.source_of_info}
                  onChange={(e) => setNewOpp({...newOpp, source_of_info: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] px-3 py-2 text-[#151515]"
                />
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
              <button
                type="submit"
                className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Save Opportunity
              </button>
            </form>
          </div>

          {/* Learning Resources List */}
          <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
            <div className="border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
              <h4 className="font-display text-sm font-semibold text-[#151515]">
                Learning Centre Catalogue ({learningList.length})
              </h4>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                <tr>
                  <th className="p-3">Title &amp; Subject</th>
                  <th className="p-3">Category &amp; Format</th>
                  <th className="p-3">Copyright Holder</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E0E0E1]">
                {learningList.map((lr) => {
                  const isPub = Number(lr.is_published) === 1;
                  return (
                    <tr key={lr.id} className="hover:bg-[#F2F2F2]/60">
                      <td className="p-3">
                        <div className="font-semibold text-[#151515]">{lr.title}</div>
                        <div className="text-[#5A5A62]">{lr.subject || lr.level_tag}</div>
                      </td>
                      <td className="p-3 text-[#424248]">
                        {lr.category} · <span className="font-mono text-[#2B40B6]">{lr.resource_type}</span>
                      </td>
                      <td className="p-3 text-[#424248]">{lr.copyright_owner}</td>
                      <td className="p-3 font-semibold text-[#151515]">{isPub ? 'Published' : 'Unpublished'}</td>
                      <td className="p-3 text-right space-x-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await fetch(`/api/admin/learning-resources/${lr.id}`, {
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
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await fetch(`/api/admin/learning-resources/${lr.id}`, {method: 'DELETE'});
                            if (res.ok) {
                              flash(true, 'Learning resource removed.');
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
          </div>

          {/* Opportunities List */}
          <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
            <div className="border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
              <h4 className="font-display text-sm font-semibold text-[#151515]">
                Scholarships &amp; Opportunities ({oppsList.length})
              </h4>
            </div>
            {oppsList.length === 0 ? (
              <p className="p-5 text-xs text-[#5A5A62]">
                No scholarships or educational opportunities recorded yet. Verified listings added above appear publicly with automatic deadline expiry tracking.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                  <tr>
                    <th className="p-3">Title &amp; Provider</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Deadline &amp; Verification</th>
                    <th className="p-3">Visibility</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E0E1]">
                  {oppsList.map((op) => {
                    const isPub = Number(op.is_published) === 1;
                    return (
                      <tr key={op.id} className="hover:bg-[#F2F2F2]/60">
                        <td className="p-3">
                          <div className="font-semibold text-[#151515]">{op.title}</div>
                          <div className="text-[#5A5A62]">{op.provider}</div>
                        </td>
                        <td className="p-3 text-[#424248]">{op.opportunity_type}</td>
                        <td className="p-3">
                          <span className="font-mono text-[#151515]">{op.deadline || 'Rolling'}</span>
                          {op.is_expired && (
                            <span className="ml-2 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                              Expired
                            </span>
                          )}
                          <div className="text-[11px] text-[#5A5A62]">{op.verification_status}</div>
                        </td>
                        <td className="p-3 font-semibold text-[#151515]">{isPub ? 'Published' : 'Hidden'}</td>
                        <td className="p-3 text-right space-x-2.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await fetch(`/api/admin/opportunities/${op.id}`, {
                                method: 'PUT',
                                headers: {'Content-Type': 'application/json'},
                                body: JSON.stringify({is_published: isPub ? 0 : 1}),
                              });
                              if (res.ok) {
                                flash(true, `${op.title} ${isPub ? 'hidden' : 'published'}.`);
                                loadLearningAndOpps();
                                onRefreshPublicData();
                              }
                            }}
                            className="font-medium text-[#2B40B6] hover:underline cursor-pointer"
                          >
                            {isPub ? 'Hide' : 'Publish'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await fetch(`/api/admin/opportunities/${op.id}`, {method: 'DELETE'});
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
                              const res = await fetch(`/api/admin/counsellors/${c.id}`, {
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
              <a
                href="/api/admin/export/bookings.csv"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2]"
              >
                <Download className="h-3.5 w-3.5" /> Export Bookings CSV
              </a>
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
                  };
                  const approvedOnly = counsellorsAdmin.filter((c) => c.status === 'Approved');
                  const selectedCounsellor = approvedOnly.find((c) => String(c.id) === draft.counsellor_id);
                  const counsellorSlots = selectedCounsellor?.availability || [];
                  return (
                    <div key={bk.id} className="p-4 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-semibold text-[#2B40B6]">{bk.booking_ref}</span> ·{' '}
                          <strong className="text-[#151515]">{bk.client_name}</strong> ({bk.client_role}) ·{' '}
                          <span>{bk.category}</span> · <span>{bk.mode}</span> ·{' '}
                          <span className="font-mono">{bk.appointment_date} {bk.appointment_time} (Accra)</span>
                          {bk.is_minor ? (
                            <span className="ml-2 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                              Minor · Guardian: {bk.guardian_name || 'Verified'}
                            </span>
                          ) : null}
                        </div>
                        <span className="font-semibold text-[#151515]">Current: {bk.status}</span>
                      </div>
                      <p className="text-[#424248]">
                        Topic: {bk.topic_summary || 'General consultation'} · Contact: {bk.contact_phone}
                        {bk.contact_email ? ` (${bk.contact_email})` : ''}
                      </p>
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
                            const res = await fetch(`/api/admin/bookings/${bk.id}`, {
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
          </div>

          <form onSubmit={handleCreateCandidate} className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-[#151515]">Add Candidate Record</h3>
              <a
                href="/api/admin/export/candidates.csv"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2]"
              >
                <Download className="h-3.5 w-3.5" /> Export Authorised CSV
              </a>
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
                value={newCand.preferred_school_id}
                onChange={(e) => setNewCand({...newCand, preferred_school_id: e.target.value})}
                className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              >
                <option value="">Preferred School (Optional)</option>
                {schools.filter((s) => !s.is_archived).map((s) => (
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
      {tab === 'ads' && isAdmin && adData && (
        <div className="space-y-6">
          {adData.gatewayConfig && (
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 text-xs text-[#424248] flex flex-wrap items-center justify-between gap-3">
              <div>
                <strong className="text-[#151515]">Payment Gateway Verification Status:</strong> Manual receipt recording is active. Automated external webhooks verify only when server secret environment keys are configured.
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
                        {String(adv.organization_name)} ({String(adv.category)})
                      </option>
                    ))}
                  </select>
                )}
                <input
                  required
                  placeholder="Advertiser Name"
                  value={newAd.advertiser_name}
                  onChange={(e) => setNewAd({...newAd, advertiser_name: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  required
                  placeholder="Campaign Title"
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
                  <option value="Product Promotion">Educational Product Promotion</option>
                </select>
                <select
                  aria-label="Campaign placement"
                  value={newAd.placement}
                  onChange={(e) => setNewAd({...newAd, placement: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="School Directory">School Directory</option>
                  <option value="Programme Guide">Programme Guide</option>
                  <option value="STEM">STEM</option>
                  <option value="TVET">TVET</option>
                  <option value="Admission Prospectus">Admission Prospectus</option>
                  <option value="Career Guidance">Career Guidance</option>
                </select>
                <select
                  aria-label="Sponsored school promotion link"
                  value={newAd.school_id}
                  onChange={(e) => setNewAd({...newAd, school_id: e.target.value})}
                  className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="">Link to School (Optional — for Sponsored School Promotions)</option>
                  {schools
                    .filter((s) => !s.is_archived)
                    .map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.name} ({s.region})
                      </option>
                    ))}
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
                  placeholder="Fee (GHS)"
                  value={newAd.fee_ghs}
                  onChange={(e) => setNewAd({...newAd, fee_ghs: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] tabular-nums focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  required
                  placeholder="Destination URL (https://...) or #section"
                  value={newAd.destination_url}
                  onChange={(e) => setNewAd({...newAd, destination_url: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <div className="sm:col-span-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-2.5">
                  <label className="block text-[11px] font-medium text-[#151515]">
                    Upload Banner / Material Image (PNG, JPG, WEBP) or Paste URL
                  </label>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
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
                <h3 className="font-display text-lg font-semibold text-[#151515]">Record Payment & Revenue Exports</h3>
                <div className="flex gap-2">
                  <a
                    href="/api/admin/export/ad-revenue.csv"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2]"
                  >
                    <Download className="h-3.5 w-3.5" /> CSV
                  </a>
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
                  value={newPay.advertisement_id}
                  onChange={(e) => setNewPay({...newPay, advertisement_id: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="">Select Campaign...</option>
                  {adData.ads.map((a) => (
                    <option key={String(a.id)} value={String(a.id)}>
                      {String(a.advertiser_name)} — {String(a.title)}
                    </option>
                  ))}
                </select>
                <select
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
                  placeholder="Receipt / Transaction Ref"
                  value={newPay.reference}
                  onChange={(e) => setNewPay({...newPay, reference: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  required
                  type="number"
                  step="0.01"
                  placeholder="Amount (GHS)"
                  value={newPay.amount_ghs}
                  onChange={(e) => setNewPay({...newPay, amount_ghs: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] tabular-nums focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Record Payment
              </button>
            </form>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
            <div className="border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
              <h4 className="font-display text-sm font-semibold text-[#151515]">Active & Submitted Campaigns</h4>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                <tr>
                  <th className="p-3">Advertiser</th>
                  <th className="p-3">Title & Placement</th>
                  <th className="p-3">Impressions / Clicks</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E0E0E1]">
                {adData.ads.map((a) => {
                  const aid = Number(a.id);
                  return (
                    <tr key={String(a.id)} className="hover:bg-[#F2F2F2]/70">
                      <td className="p-3 font-medium text-[#151515]">{String(a.advertiser_name)}</td>
                      <td className="p-3">
                        <div className="font-medium text-[#151515]">{String(a.title)}</div>
                        <div className="text-[#5A5A62]">
                          {String(a.placement)} · GHS {Number(a.fee_ghs).toFixed(2)}
                        </div>
                      </td>
                      <td className="p-3 font-mono tabular-nums text-[#424248]">
                        {String(a.impressions_count)} / {String(a.clicks_count)}
                      </td>
                      <td className="p-3 font-semibold text-[#151515]">{String(a.approval_status)}</td>
                      <td className="p-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleAdStatus(aid, 'Approved')}
                          className="font-medium text-[#2B40B6] hover:text-[#0B0B60] hover:underline cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdStatus(aid, 'Paused')}
                          className="text-amber-700 hover:underline cursor-pointer"
                        >
                          Pause
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdStatus(aid, 'Rejected')}
                          className="text-red-700 hover:underline cursor-pointer"
                        >
                          Reject
                        </button>
                        {confirmDeleteAdId === aid ? (
                          <span className="inline-flex items-center gap-1 ml-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteAd(aid)}
                              className="font-semibold text-red-700 hover:underline cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAdId(null)}
                              className="text-[#5A5A62] hover:underline cursor-pointer"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAdId(aid)}
                            className="inline-flex items-center gap-0.5 text-[#5A5A62] hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Payments Ledger */}
          {adData.payments.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-[#E0E0E1] bg-white">
              <div className="border-b border-[#E0E0E1] bg-[#F2F2F2] px-4 py-3">
                <h4 className="font-display text-sm font-semibold text-[#151515]">Recorded Advertising Payments</h4>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E0E0E1] text-[#5A5A62]">
                  <tr>
                    <th className="p-3">Reference</th>
                    <th className="p-3">Campaign</th>
                    <th className="p-3">Provider</th>
                    <th className="p-3">Amount (GHS)</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Recorded At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E0E1]">
                  {adData.payments.map((p) => (
                    <tr key={String(p.id)} className="hover:bg-[#F2F2F2]/60">
                      <td className="p-3 font-mono text-[#2B40B6]">{String(p.reference)}</td>
                      <td className="p-3 text-[#151515]">
                        {String(p.advertiser_name)} — {String(p.ad_title)}
                      </td>
                      <td className="p-3 text-[#424248]">{String(p.provider)}</td>
                      <td className="p-3 font-mono tabular-nums font-semibold text-[#151515]">
                        {Number(p.amount_ghs).toFixed(2)}
                      </td>
                      <td className="p-3 font-semibold text-[#151515]">{String(p.status)}</td>
                      <td className="p-3 font-mono text-[#5A5A62]">{String(p.paid_at || '').slice(0, 16)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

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
                      return (
                        <tr key={String(adv.id)} className="hover:bg-[#F2F2F2]/60">
                          <td className="p-3 font-medium text-[#151515]">
                            {String(adv.organization_name)}
                            <div className="text-[#5A5A62]">{String(adv.category)}</div>
                          </td>
                          <td className="p-3 text-[#424248]">
                            {String(adv.contact_name)}
                            <div className="text-[#5A5A62]">{String(adv.contact_email)}</div>
                          </td>
                          <td className="p-3 font-semibold text-[#151515]">
                            {verified ? 'Verified' : 'Unverified'}
                          </td>
                          <td className="p-3 text-right">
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
                    <th className="p-3">Organisation & Contact</th>
                    <th className="p-3">Format & Placement</th>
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
                          {String(enq.contact_name)} · {String(enq.contact_email)} {enq.contact_phone ? `· ${String(enq.contact_phone)}` : ''}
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
      )}

      {/* 6. SUPPORT TICKETS */}
      {tab === 'support' && isAdmin && (
        <div className="space-y-4">
          {tickets.length === 0 ? (
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-8 text-center text-sm text-[#424248]">
              No support requests submitted yet.
            </div>
          ) : (
            tickets.map((t) => {
              const tid = Number(t.id);
              const currentStatus = ticketStatuses[tid] ?? String(t.status);
              return (
                <div key={String(t.id)} className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#2B40B6]">
                      {String(t.ticket_code)} · {String(t.category)}
                    </span>
                    <span className="font-semibold text-[#151515]">Status: {String(t.status)}</span>
                  </div>
                  <h4 className="font-display text-base font-semibold text-[#151515]">{String(t.subject)}</h4>
                  <p className="text-sm text-[#424248]">{String(t.message)}</p>
                  <p className="text-xs text-[#5A5A62]">
                    From: {String(t.sender_name)} ({String(t.sender_email)}) {t.sender_phone ? `· ${t.sender_phone}` : ''}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <select
                      value={currentStatus}
                      onChange={(e) => setTicketStatuses({...ticketStatuses, [tid]: e.target.value})}
                      className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                    >
                      <option value="Open">Open</option>
                      <option value="In Review">In Review</option>
                      <option value="Resolved">Resolved</option>
                    </select>
                    <input
                      placeholder="Admin response note..."
                      value={ticketReplies[tid] ?? String(t.admin_response || '')}
                      onChange={(e) => setTicketReplies({...ticketReplies, [tid]: e.target.value})}
                      className="flex-1 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await fetch(`/api/admin/support/${t.id}`, {
                            method: 'PATCH',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify({
                              status: currentStatus,
                              admin_response: ticketReplies[tid] ?? String(t.admin_response || ''),
                            }),
                          });
                          const d = await res.json();
                          if (!res.ok) return flash(false, d.error || 'Failed to update ticket.');
                          flash(true, `Ticket ${String(t.ticket_code)} saved (${currentStatus}).`);
                          loadSupport();
                          loadDashboard();
                        } catch {
                          flash(false, 'Network error updating support ticket.');
                        }
                      }}
                      className="rounded-lg bg-[#2B40B6] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                    >
                      Save Ticket Update
                    </button>
                  </div>
                </div>
              );
            })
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
              <a
                href="/api/admin/export/schools.csv"
                className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 font-medium text-[#151515] hover:bg-[#F2F2F2]"
              >
                <Download className="h-3.5 w-3.5" /> Institutions CSV
              </a>
              <a
                href="/api/admin/export/bookings.csv"
                className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 font-medium text-[#151515] hover:bg-[#F2F2F2]"
              >
                <Download className="h-3.5 w-3.5" /> Bookings CSV
              </a>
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
                    const res = await fetch('/api/admin/users', {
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
                  value={newUser.assigned_school_id}
                  onChange={(e) => setNewUser({...newUser, assigned_school_id: e.target.value})}
                  className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] sm:col-span-2 focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="">Optional: Scope Teacher to Specific School (All if blank)</option>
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

              <div className="divide-y divide-[#E0E0E1] text-xs">
                {usersList.map((u) => (
                  <div key={String(u.id)} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#151515]">{String(u.full_name)}</div>
                      <div className="text-[#5A5A62]">
                        {String(u.email)}
                        {u.assigned_school_name ? ` · ${String(u.assigned_school_name)}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        aria-label="Update user role"
                        value={String(u.role)}
                        onChange={async (e) => {
                          try {
                            const res = await fetch(`/api/admin/users/${u.id}`, {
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
                            const res = await fetch(`/api/admin/users/${u.id}`, {
                              method: 'PATCH',
                              headers: {'Content-Type': 'application/json'},
                              body: JSON.stringify({is_active: u.is_active ? 0 : 1}),
                            });
                            const d = await res.json();
                            if (!res.ok) return flash(false, d.error || 'Action blocked.');
                            flash(true, u.is_active ? 'Account deactivated.' : 'Account activated.');
                            loadUsersAndSettings();
                          } catch {
                            flash(false, 'Network error toggling user status.');
                          }
                        }}
                        className="rounded border border-[#E0E0E1] bg-white px-2.5 py-1 text-xs text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
                      >
                        {u.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </div>
                ))}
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
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await fetch('/api/auth/mfa/setup', {method: 'POST'});
                          if (res.ok) setMfaSetup(await res.json());
                          else flash(false, 'Could not initialize MFA setup.');
                        } catch {
                          flash(false, 'Network error generating MFA secret.');
                        }
                      }}
                      className="rounded-lg border border-[#2B40B6] px-3.5 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                    >
                      Generate Authenticator Secret
                    </button>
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
                                const res = await fetch('/api/auth/mfa/enable', {
                                  method: 'POST',
                                  headers: {'Content-Type': 'application/json'},
                                  body: JSON.stringify({code: mfaConfirmCode}),
                                });
                                if (res.ok) {
                                  flash(true, 'MFA enabled on your administrator account.');
                                  setMfaSetup(null);
                                  setMfaConfirmCode('');
                                  onRefreshUser?.();
                                } else {
                                  flash(false, 'Invalid 6-digit authenticator code.');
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
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await fetch('/api/auth/mfa/disable', {method: 'POST'});
                        if (res.ok) {
                          flash(true, 'MFA disabled.');
                          onRefreshUser?.();
                        } else {
                          flash(false, 'Could not disable MFA.');
                        }
                      } catch {
                        flash(false, 'Network error disabling MFA.');
                      }
                    }}
                    className="rounded-lg border border-red-300 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    Disable MFA
                  </button>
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
                        const res = await fetch('/api/admin/email/verify', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'});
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
                  <a
                    href="/api/admin/backup"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60]"
                  >
                    <Download className="h-4 w-4" /> JSON Backup
                  </a>
                  <a
                    href="/api/admin/backup/sqlite"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-3.5 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white"
                  >
                    <Database className="h-4 w-4" /> Consolidated SQLite (.db)
                  </a>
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
                        const res = await fetch('/api/admin/settings', {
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
                  Sole active administrators cannot self-delete until another active administrator exists. Type <strong className="font-mono">DELETE</strong> below to permanently delete your own account and close your sessions.
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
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
                <label className="block font-medium text-[#151515]">Phone</label>
                <input
                  value={editingSchool.phone || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, phone: e.target.value})}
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
                <label className="block font-medium text-[#151515]">Website</label>
                <input
                  value={editingSchool.website || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, website: e.target.value})}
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
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#151515]">Physical Address</label>
                <input
                  value={editingSchool.physical_address || ''}
                  onChange={(e) => setEditingSchool({...editingSchool, physical_address: e.target.value})}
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
                        src={sanitizeExternalUrl(editingSchool.logo_url, false, true)!}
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
                          const res = await fetch('/api/admin/upload', {method: 'POST', body: fd});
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
                        const res = await fetch('/api/admin/upload', {method: 'POST', body: fd});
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
                  value={editingCandidate.preferred_school_id}
                  onChange={(e) => setEditingCandidate({...editingCandidate, preferred_school_id: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="">Unassigned</option>
                  {schools.filter((s) => !s.is_archived).map((s) => (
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
    </div>
  );
};
