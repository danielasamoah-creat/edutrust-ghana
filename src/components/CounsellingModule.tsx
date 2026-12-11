import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ArrowRight,
  Award,
  Bell,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Compass,
  ExternalLink,
  FileText,
  GitCompare,
  GraduationCap,
  Headset,
  HeartPulse,
  History,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  PlayCircle,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  CAREER_CATEGORIES,
  COUNSELLING_CATEGORIES,
  type AuthUser,
  type CareerAssessmentTrack,
  type CareerPathway,
  type CounsellingBooking,
  type CounsellingBookingHistoryEntry,
  type CounsellorPublic,
  type LearningResource,
  type Programme,
  type SavedCareerAssessment,
  type StudentCounsellingNotification,
} from '../types';
import {AdBanner} from './AdBanner';
import {authFetch} from '../utils/authSession';
import {apiFetch} from '../utils/apiConfig';
import {sanitizeExternalUrl} from '../utils/url';

interface CounsellingModuleProps {
  user?: AuthUser | null;
  programmes?: Programme[];
  onNavigateSection?: (section: string) => void;
  onNotificationsChanged?: () => void;
}

const CAREER_GUIDANCE_TOPICS: Array<{
  title: string;
  audience: string;
  summary: string;
  keyPoints: string[];
}> = [
  {
    title: '1. Career Exploration & Self-Discovery',
    audience: 'JHS 2–3 & SHS 1 Students',
    summary:
      'Start by understanding your strengths, school subjects you genuinely enjoy, practical talents, and the real-world problems you want to help solve across Ghana and beyond.',
    keyPoints: [
      'Separate peer pressure from your personal abilities and curiosity.',
      'Compare office, laboratory, workshop, field, and creative work environments.',
      'Use our Interactive Career Assessment to turn your interests into clear SHS options.',
    ],
  },
  {
    title: '2. Subject-to-Career Mapping',
    audience: 'JHS Candidates & SHS 1 Students',
    summary:
      'Every WASSCE or CTVET subject combination keeps certain university, nursing, teacher training, and technical doors open while closing others.',
    keyPoints: [
      'Medicine, Pharmacy & Allied Health normally require Biology, Chemistry, Physics, and Elective Maths.',
      'Civil, Electrical & Mechanical Engineering require Physics and Elective Mathematics.',
      'Economics, Accounting, Law & Journalism match well with Business or General Arts tracks.',
    ],
  },
  {
    title: '3. University & Tertiary Course Selection',
    audience: 'SHS 2–3 Students & Parents',
    summary:
      'Explore degree, HND, BTech, Diploma, and certificate options across Ghanaian public universities, Technical Universities, Colleges of Education, and accredited Nursing institutions.',
    keyPoints: [
      'Verify official minimum Core + Elective WASSCE credit passes directly on each institution portal.',
      'Keep parallel options: traditional research universities alongside GTEC Technical Universities.',
      'Confirm professional body recognition (GMA, GhIE, ICAG, NMC, NTC) before enrolling.',
    ],
  },
  {
    title: '4. TVET Career Pathways & National Certificates',
    audience: 'Practical Learners & Apprentices',
    summary:
      'Technical and Vocational Education and Training under CTVET offers direct employability and entrepreneurship across Solar PV, Welding, Plumbing, Catering, Fashion, and Automotive trades.',
    keyPoints: [
      'Progress from National Proficiency I/II and Certificate I/II onto HND and BTech degrees.',
      'Ideal for students who thrive on workshops, engineering equipment, and self-employment.',
    ],
  },
  {
    title: '5. Entrepreneurship & Practical Skills Development',
    audience: 'SHS & TVET Students',
    summary:
      'Combine academic or trade training with digital literacy, basic bookkeeping, customer service, and communication skills to build independent enterprises.',
    keyPoints: [
      'Join school ICT clubs, agricultural cooperatives, cadet, or Young Entrepreneurs initiatives.',
      'Document practical school projects and portfolios early.',
    ],
  },
  {
    title: '6. Emerging Digital & Technology Careers',
    audience: 'All Secondary Learners',
    summary:
      'Software engineering, cybersecurity, data analysis, renewable energy instrumentation, digital media, and AgriTech are expanding across Ghana’s formal and remote economies.',
    keyPoints: [
      'Strong Core/Elective Mathematics and ICT problem-solving help enter Computer Science & AI.',
      'Technical drawing and design literacy also transition smoothly into UI/UX and CAD design.',
    ],
  },
  {
    title: '7. Labour Market & High-Growth Sectors in Ghana',
    audience: 'SHS Students & Career Planners',
    summary:
      'Plan realistically around sectors showing sustained demand: healthcare delivery, renewable power & construction, agribusiness processing, logistics/maritime, education, and financial technology.',
    keyPoints: [
      'Avoid choosing courses purely on title prestige without checking skills demand.',
      'Seek mentorship or holiday workplace observation alongside a parent or guardian.',
    ],
  },
  {
    title: '8. Scholarship & Opportunity Readiness',
    audience: 'High-Achieving & Financial-Need Students',
    summary:
      'Many national and international bursaries evaluate consistent termly grades, community leadership, verified financial need, and timely documentation—not only final WASSCE results.',
    keyPoints: [
      'Maintain clean school reports, birth certificate, Ghana Card, and active academic references.',
      'Watch deadlines carefully on our Scholarships & Opportunities page and never pay unverified agents.',
    ],
  },
  {
    title: '9. Effective Study Habits & Exam Preparation',
    audience: 'BECE & WASSCE Candidates',
    summary:
      'Structured active recall, spaced past-question practice, marking-scheme analysis, and regular rest outperform late-night cramming.',
    keyPoints: [
      'Review weak topics every week using WAEC chief examiner reports and Learning Centre guides.',
      'Balance study timetables with sleep and family communication.',
    ],
  },
  {
    title: '10. Transitioning from JHS to SHS & Tertiary Work',
    audience: 'Newly Placed Students & Parents',
    summary:
      'Adjusting to boarding house routines, independent time management, peer resilience, and responsible digital habits sets the foundation for academic confidence.',
    keyPoints: [
      'Prepare early with the SHS Admission Checklist and involve parents in goal-setting.',
      'Seek confidential guidance early if feeling overwhelmed or unsure about a programme change.',
    ],
  },
];

const EDUCATION_STAGES = ['JHS / BECE', 'SHS / WASSCE', 'SHS Graduate / Applicant'] as const;

const SUBJECT_OPTIONS = [
  'English Language',
  'Core Mathematics',
  'Elective Mathematics',
  'Integrated Science',
  'Physics',
  'Chemistry',
  'Biology',
  'Social Studies',
  'Economics',
  'Accounting',
  'Business Management',
  'Literature-in-English',
  'History',
  'Government',
  'Geography',
  'ICT',
  'Computing',
  'Technical Drawing',
  'Applied Electricity',
  'Electronics',
  'General Agriculture',
  'Food & Nutrition',
  'Visual Arts',
  'Music',
];

const INTEREST_OPTIONS = [
  'Engineering & Construction',
  'Medicine & Healthcare',
  'Coding & Digital Tech',
  'Business & Finance',
  'Law, Governance & Writing',
  'Agriculture & Environment',
  'Hands-on Trades & Robotics',
  'Teaching & Community Service',
  'Creative Arts & Media',
];

const STRENGTH_ABILITY_OPTIONS = [
  'Analytical Reasoning',
  'Numerical & Quantitative Aptitude',
  'Spatial & Design Thinking',
  'Empathy & Active Listening',
  'Practical & Mechanical Assembly',
  'Verbal Argument & Advocacy',
  'Scientific Investigation',
  'Entrepreneurial Initiative',
];

const SKILL_OPTIONS = [
  'Problem Solving',
  'Analytical Thinking',
  'Numbers & Data',
  'Hands-on Practical Making',
  'Communication & Persuasion',
  'Leadership & Organising',
  'Precision & Care',
  'Creativity & Design',
];

const ENVIRONMENT_OPTIONS = [
  'Hospital or Clinic',
  'Engineering Site or Workshop',
  'Tech Office or Research Lab',
  'Farm, Forest or Field Station',
  'Classroom or Community Centre',
  'Media Studio or Design Space',
];

const SUPPORT_CATEGORIES = [
  'General Support',
  'Technical Problem',
  'Incorrect Information',
  'School Update Request',
  'Suggestion',
] as const;

const CATEGORY_HINTS: Record<string, string> = {
  'Health and Medicine': 'Doctors, Nurses, Dietitians & Clinical Care',
  'Engineering and Technology': 'Civil, Software & Renewable Energy Engineering',
  'Business and Finance': 'Accounting, Banking, Audit & Economics',
  Education: 'Teachers, Lecturers & Curriculum Leaders',
  'Law and Governance': 'Lawyers, Policy Analysts & Public Service',
  Agriculture: 'Agronomy, Veterinary & Agribusiness',
  'Science and Research': 'Biomedical, Chemistry & Environmental Labs',
  'Arts and Communication': 'Design, Media, UX & Journalism',
  'Skilled Trades and Technical Careers': 'Solar PV, Automotive, Mechatronics & CTVET',
  Entrepreneurship: 'SME Founders, Agri-Tech & Trade Ventures',
};

interface AssessmentRecommendation {
  id: number;
  slug: string;
  title: string;
  score: number;
  why_suggested: string;
  matchedReasons: string[];
  career_examples: string[];
  shs_programmes: string[];
  subject_combinations: string[];
  tertiary_qualifications: string[];
  university_courses?: string[];
  skills_required?: string[];
  qualifications_required?: string[];
  related_pathways?: CareerPathway[];
  progression_stages?: {
    shs: string[];
    tertiary: string[];
    qualifications: string[];
    employment: string[];
  };
}

interface StudentProfileSummary {
  educationLevel: string;
  preferredSubjects: string[];
  identifiedInterests: string[];
  identifiedStrengths: string[];
  identifiedStrengthsAbilities?: string[];
  identifiedSkillsTalents?: string[];
  preferredWorkEnvironments: string[];
  careerAmbitions?: string;
}

export const CounsellingModule: React.FC<CounsellingModuleProps> = ({
  user,
  programmes = [],
  onNavigateSection,
  onNotificationsChanged,
}) => {
  const [subTab, setSubTab] = useState<'overview' | 'assessment' | 'pathways' | 'booking' | 'helpline'>('overview');
  const [selectedTopicIdx, setSelectedTopicIdx] = useState(0);

  // Career Assessment state (exploratory + optional private account persistence)
  const [educationLevel, setEducationLevel] = useState<(typeof EDUCATION_STAGES)[number]>('JHS / BECE');
  const [favSubjects, setFavSubjects] = useState<string[]>(['Core Mathematics', 'Integrated Science']);
  const [selInterests, setSelInterests] = useState<string[]>(['Coding & Digital Tech']);
  const [selStrengthsAbilities, setSelStrengthsAbilities] = useState<string[]>(['Analytical Reasoning']);
  const [selSkills, setSelSkills] = useState<string[]>(['Problem Solving']);
  const [selEnvs, setSelEnvs] = useState<string[]>([]);
  const [ambitions, setAmbitions] = useState('');
  const [saveToAccount, setSaveToAccount] = useState(true);
  const [assessing, setAssessing] = useState(false);
  const [assessError, setAssessError] = useState('');
  const [assessResult, setAssessResult] = useState<{
    disclaimer: string;
    privacyNotice?: string;
    savedAssessmentId?: number | null;
    studentProfileSummary?: StudentProfileSummary;
    recommendations: AssessmentRecommendation[];
  } | null>(null);
  const [expandedRecSlug, setExpandedRecSlug] = useState<string | null>(null);
  const [publishedTracksCount, setPublishedTracksCount] = useState<number | null>(null);

  // Saved Careers & Previous Assessments (private to signed-in student)
  const [savedCareerIds, setSavedCareerIds] = useState<number[]>([]);
  const [savedAssessments, setSavedAssessments] = useState<SavedCareerAssessment[]>([]);
  const [savingCareerNotice, setSavingCareerNotice] = useState('');

  // Career Exploration, 10 Categories, Comparison & Full Career Profile Modal
  const [careerPathways, setCareerPathways] = useState<CareerPathway[]>([]);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [loadingPathways, setLoadingPathways] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [pathwaySearch, setPathwaySearch] = useState('');
  const [pathwayProgrammeFilter, setPathwayProgrammeFilter] = useState('All');
  const [savedOnlyFilter, setSavedOnlyFilter] = useState(false);
  const [compareSlugs, setCompareSlugs] = useState<string[]>([]);
  const [showCompareDrawer, setShowCompareDrawer] = useState(false);
  const [activeCareerProfile, setActiveCareerProfile] = useState<CareerPathway | null>(null);

  // Learning Centre Articles & Educational Videos
  const [guidanceResources, setGuidanceResources] = useState<LearningResource[]>([]);
  const [loadingResources, setLoadingResources] = useState(false);
  const [mediaFilter, setMediaFilter] = useState<'All' | 'Article' | 'Video Link'>('All');
  const [activeArticle, setActiveArticle] = useState<LearningResource | null>(null);

  // Student Private Counselling Appointments & Notifications
  const [myAppointments, setMyAppointments] = useState<CounsellingBooking[]>([]);
  const [myNotifications, setMyNotifications] = useState<StudentCounsellingNotification[]>([]);
  const [loadingMyBookings, setLoadingMyBookings] = useState(false);

  // Approved Counsellors & Booking Request Form
  const [counsellors, setCounsellors] = useState<CounsellorPublic[]>([]);
  const [loadingCounsellors, setLoadingCounsellors] = useState(false);
  const [bookingCategory, setBookingCategory] = useState<string>(COUNSELLING_CATEGORIES[0]);
  const [selectedCounsellorId, setSelectedCounsellorId] = useState<string>('');
  const [selectedAvailabilityId, setSelectedAvailabilityId] = useState<string>('');
  const [appointmentDate, setAppointmentDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    return d.toISOString().slice(0, 10);
  });
  const [appointmentTime, setAppointmentTime] = useState('10:00');
  const [bookingMode, setBookingMode] = useState<'Telephone' | 'Online'>('Telephone');
  const [clientRole, setClientRole] = useState<'Student' | 'Parent/Guardian'>('Student');
  const [clientName, setClientName] = useState(user?.full_name || '');
  const [isMinor, setIsMinor] = useState(true);
  const [accountLockedMinor, setAccountLockedMinor] = useState(false);
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [topicSummary, setTopicSummary] = useState('');
  const [privacyConsentAccepted, setPrivacyConsentAccepted] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [bookingSuccess, setBookingSuccess] = useState<{
    booking_ref: string;
    appointment_date: string;
    appointment_time: string;
    mode: string;
    category: string;
  } | null>(null);

  // Guest Booking Reference Lookup / Cancel / Reschedule
  const [lookupRef, setLookupRef] = useState('');
  const [lookupContact, setLookupContact] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [foundBooking, setFoundBooking] = useState<{
    booking_ref: string;
    category: string;
    counsellor_id: number | null;
    availability_id: number | null;
    counsellor_name: string | null;
    appointment_date: string;
    appointment_time: string;
    mode: string;
    client_name: string;
    client_role: string;
    status: string;
    counsellor_response?: string;
    reschedule_reason: string;
    history?: CounsellingBookingHistoryEntry[];
  } | null>(null);
  const [reschedAvailabilityId, setReschedAvailabilityId] = useState('');
  const [reschedDate, setReschedDate] = useState('');
  const [reschedTime, setReschedTime] = useState('11:00');
  const [reschedReason, setReschedReason] = useState('');
  const [lookupActionMsg, setLookupActionMsg] = useState('');

  // Support Team Message form state
  const [supCategory, setSupCategory] = useState<string>(SUPPORT_CATEGORIES[0]);
  const [supName, setSupName] = useState(user?.full_name || '');
  const [supEmail, setSupEmail] = useState(user?.email || '');
  const [supPhone, setSupPhone] = useState('');
  const [supSubject, setSupSubject] = useState('');
  const [supMessage, setSupMessage] = useState('');
  const [supBusy, setSupBusy] = useState(false);
  const [supResult, setSupResult] = useState<{ok: boolean; msg: string; ticket?: string} | null>(null);

  useEffect(() => {
    if (user) {
      setClientName((prev) => prev || user.full_name || '');
      setContactEmail((prev) => prev || user.email || '');
      setSupName((prev) => prev || user.full_name || '');
      setSupEmail((prev) => prev || user.email || '');
    }
  }, [user]);

  const loadCounsellors = useCallback(async () => {
    setLoadingCounsellors(true);
    try {
      const res = await apiFetch('/api/public/counsellors');
      if (res.ok) {
        const d = await res.json();
        setCounsellors(d.counsellors || []);
      }
    } catch {
      // ignore offline
    } finally {
      setLoadingCounsellors(false);
    }
  }, []);

  const loadStudentCareerState = useCallback(async () => {
    if (!user) {
      setSavedCareerIds([]);
      setSavedAssessments([]);
      return;
    }
    try {
      const res = await authFetch('/api/public/student/careers/state');
      if (res.ok) {
        const d = await res.json();
        setSavedCareerIds(Array.isArray(d.savedIds) ? d.savedIds : []);
        setSavedAssessments(Array.isArray(d.assessments) ? d.assessments : []);
      }
    } catch {
      // ignore offline
    }
  }, [user]);

  const loadStudentCounsellingState = useCallback(async () => {
    if (!user) {
      setMyAppointments([]);
      setMyNotifications([]);
      setAccountLockedMinor(false);
      return;
    }
    setLoadingMyBookings(true);
    try {
      const [res, consentRes] = await Promise.all([
        authFetch('/api/public/student/counselling/state'),
        authFetch('/api/auth/consents'),
      ]);
      if (res.ok) {
        const d = await res.json();
        setMyAppointments(Array.isArray(d.appointments) ? d.appointments : []);
        setMyNotifications(Array.isArray(d.notifications) ? d.notifications : []);
      }
      if (consentRes.ok) {
        const cd = (await consentRes.json()) as {
          profile?: {
            age_bracket?: string;
            is_minor?: number;
            guardian_name?: string;
            guardian_contact?: string;
          } | null;
        };
        const p = cd.profile;
        if (p && (Number(p.is_minor) === 1 || p.age_bracket === 'under_18')) {
          setAccountLockedMinor(true);
          setClientRole('Student');
          setIsMinor(true);
          if (p.guardian_name) setGuardianName((prev) => prev || p.guardian_name || '');
          if (p.guardian_contact && !p.guardian_contact.includes('@')) {
            setGuardianPhone((prev) => prev || p.guardian_contact || '');
          }
        } else {
          setAccountLockedMinor(false);
        }
      }
    } catch {
      // ignore offline
    } finally {
      setLoadingMyBookings(false);
    }
  }, [user]);

  useEffect(() => {
    loadCounsellors();

    apiFetch('/api/public/career-assessment')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: {tracks?: CareerAssessmentTrack[]} | null) => {
        if (d?.tracks) setPublishedTracksCount(d.tracks.length);
      })
      .catch(() => {});

    setLoadingPathways(true);
    apiFetch('/api/public/careers')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: {careers?: CareerPathway[]; categoryCounts?: Record<string, number>} | null) => {
        if (d?.careers) setCareerPathways(d.careers);
        if (d?.categoryCounts) setCategoryCounts(d.categoryCounts);
      })
      .catch(() => {})
      .finally(() => setLoadingPathways(false));

    setLoadingResources(true);
    apiFetch('/api/public/learning-resources')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: {resources?: LearningResource[]} | null) => {
        if (d?.resources) {
          const relevant = d.resources.filter(
            (item) => item.resource_type === 'Video Link' || item.resource_type === 'Article' || item.resource_type === 'PDF'
          );
          setGuidanceResources(relevant);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingResources(false));
  }, [loadCounsellors]);

  useEffect(() => {
    loadStudentCareerState();
    loadStudentCounsellingState();
  }, [loadStudentCareerState, loadStudentCounsellingState]);

  const toggleChip = (
    item: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const resetAssessment = () => {
    setFavSubjects([]);
    setSelInterests([]);
    setSelStrengthsAbilities([]);
    setSelSkills([]);
    setSelEnvs([]);
    setAmbitions('');
    setAssessResult(null);
    setAssessError('');
    setExpandedRecSlug(null);
  };

  const runAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssessing(true);
    setAssessError('');
    try {
      const res = await authFetch('/api/public/career-assessment/evaluate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          educationLevel,
          favoriteSubjects: favSubjects,
          interests: selInterests,
          strengthsAbilities: selStrengthsAbilities,
          talentsSkills: selSkills,
          workEnvironments: selEnvs,
          careerAmbitions: ambitions,
          saveToAccount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAssessError(data.error || 'Could not evaluate career assessment.');
        return;
      }
      setAssessResult(data);
      if (data.recommendations?.[0]?.slug) {
        setExpandedRecSlug(data.recommendations[0].slug);
      }
      if (user && data.savedAssessmentId) {
        loadStudentCareerState();
      }
    } catch {
      setAssessError('Network error evaluating assessment. Please try again.');
    } finally {
      setAssessing(false);
    }
  };

  const loadPastAssessment = async (saved: SavedCareerAssessment) => {
    const level = EDUCATION_STAGES.includes(saved.education_level as (typeof EDUCATION_STAGES)[number])
      ? (saved.education_level as (typeof EDUCATION_STAGES)[number])
      : 'JHS / BECE';
    setEducationLevel(level);
    setFavSubjects(saved.answers.favoriteSubjects || []);
    setSelInterests(saved.answers.interests || []);
    setSelStrengthsAbilities(saved.answers.strengthsAbilities || []);
    setSelSkills(saved.answers.talentsSkills || []);
    setSelEnvs(saved.answers.workEnvironments || []);
    setAmbitions(saved.answers.careerAmbitions || '');
    setAssessing(true);
    setAssessError('');
    try {
      const res = await authFetch('/api/public/career-assessment/evaluate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          educationLevel: level,
          favoriteSubjects: saved.answers.favoriteSubjects || [],
          interests: saved.answers.interests || [],
          strengthsAbilities: saved.answers.strengthsAbilities || [],
          talentsSkills: saved.answers.talentsSkills || [],
          workEnvironments: saved.answers.workEnvironments || [],
          careerAmbitions: saved.answers.careerAmbitions || '',
          saveToAccount: false,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setAssessResult(data);
        if (data.recommendations?.[0]?.slug) {
          setExpandedRecSlug(data.recommendations[0].slug);
        }
      }
    } catch {
      // ignore
    } finally {
      setAssessing(false);
    }
  };

  const deleteSavedAssessment = async (id: number) => {
    try {
      const res = await authFetch(`/api/public/student/career-assessments/${id}`, {method: 'DELETE'});
      if (res.ok) {
        setSavedAssessments((prev) => prev.filter((item) => item.id !== id));
      }
    } catch {
      // ignore
    }
  };

  const toggleSaveCareer = async (careerId: number) => {
    if (!user) {
      setSavingCareerNotice('Sign in to your student account from the top bar to save career profiles permanently.');
      setTimeout(() => setSavingCareerNotice(''), 5000);
      return;
    }
    try {
      const res = await authFetch(`/api/public/student/careers/${careerId}/save`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({}),
      });
      if (res.ok) {
        const d = await res.json();
        setSavedCareerIds(Array.isArray(d.savedIds) ? d.savedIds : []);
      }
    } catch {
      // ignore
    }
  };

  const toggleCompareCareer = (slug: string) => {
    setCompareSlugs((prev) => {
      if (prev.includes(slug)) return prev.filter((s) => s !== slug);
      if (prev.length >= 4) return [...prev.slice(1), slug];
      return [...prev, slug];
    });
  };

  const openBookingForCareer = (careerTitle: string, category = 'Career Guidance') => {
    setBookingCategory(category);
    setTopicSummary(`Career pathway & programme guidance for: ${careerTitle}`);
    setActiveCareerProfile(null);
    setSubTab('booking');
  };

  const pathwayProgrammes = useMemo(() => {
    const progs = new Set<string>();
    careerPathways.forEach((c) => c.programmes.forEach((p) => progs.add(p)));
    return ['All', ...Array.from(progs).sort()];
  }, [careerPathways]);

  const filteredPathways = useMemo(() => {
    const q = pathwaySearch.trim().toLowerCase();
    return careerPathways.filter((c) => {
      if (savedOnlyFilter && !savedCareerIds.includes(c.id)) {
        return false;
      }
      if (selectedCategory !== 'All') {
        const cats = [c.career_category || '', ...(c.secondary_categories || [])];
        if (!cats.includes(selectedCategory)) return false;
      }
      if (pathwayProgrammeFilter !== 'All' && !c.programmes.includes(pathwayProgrammeFilter)) {
        return false;
      }
      if (!q) return true;
      const hay = [
        c.title,
        c.career_category || '',
        c.description,
        c.required_qualifications || '',
        ...(c.responsibilities || []),
        ...c.programmes,
        ...c.subjects,
        ...c.skills,
        ...c.tertiary_courses,
        ...(c.tvet_pathways || []),
        ...(c.certifications || []),
        ...c.further_study,
        ...c.industries,
        ...c.employment_areas,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [careerPathways, selectedCategory, pathwayProgrammeFilter, pathwaySearch, savedOnlyFilter, savedCareerIds]);

  const comparePathways = useMemo(
    () => careerPathways.filter((c) => compareSlugs.includes(c.slug)),
    [careerPathways, compareSlugs]
  );

  const filteredGuidanceMedia = useMemo(() => {
    return guidanceResources.filter((r) => {
      if (mediaFilter !== 'All' && r.resource_type !== mediaFilter) return false;
      return true;
    });
  }, [guidanceResources, mediaFilter]);

  const matchedLearningForProfile = useMemo(() => {
    if (!activeCareerProfile) return [];
    const tokens = [
      ...activeCareerProfile.subjects,
      ...activeCareerProfile.programmes,
      activeCareerProfile.title,
    ]
      .join(' ')
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length >= 4);
    return guidanceResources
      .filter((r) => {
        const hay = `${r.title} ${r.subject} ${r.category} ${r.summary}`.toLowerCase();
        return tokens.some((t) => hay.includes(t));
      })
      .slice(0, 4);
  }, [activeCareerProfile, guidanceResources]);

  const matchedProgrammesForProfile = useMemo(() => {
    if (!activeCareerProfile || programmes.length === 0) return [];
    return programmes.filter((p) =>
      activeCareerProfile.programmes.some(
        (cp) => cp.toLowerCase().includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(cp.toLowerCase())
      )
    );
  }, [activeCareerProfile, programmes]);

  const unreadNotifications = useMemo(
    () => myNotifications.filter((n) => !n.is_read),
    [myNotifications]
  );

  const markCounsellingNotificationsRead = async (keys: string[]) => {
    if (!user || keys.length === 0) return;
    try {
      const res = await authFetch('/api/public/student/notifications/read', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({keys}),
      });
      if (res.ok) {
        setMyNotifications((prev) =>
          prev.map((n) => (keys.includes(n.key) ? {...n, is_read: true} : n))
        );
        onNotificationsChanged?.();
      }
    } catch {
      // ignore
    }
  };

  const pickSlot = (
    counsellorId: number,
    slotId: number,
    date: string,
    startTime: string,
    mode: string
  ) => {
    setSelectedCounsellorId(String(counsellorId));
    setSelectedAvailabilityId(String(slotId));
    setAppointmentDate(date);
    setAppointmentTime(startTime);
    if (mode === 'Online' || mode === 'Telephone') {
      setBookingMode(mode);
    }
  };

  const selectedCounsellorObj = counsellors.find((c) => String(c.id) === selectedCounsellorId) || null;
  const lookupCounsellorObj =
    foundBooking?.counsellor_id
      ? counsellors.find((c) => c.id === foundBooking.counsellor_id) || null
      : null;

  const submitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCounsellorId && !selectedAvailabilityId) {
      setBookingError('Please select one of the published open appointment slots for this counsellor.');
      return;
    }
    if (!privacyConsentAccepted) {
      setBookingError('Please review and accept the EduTrust Ghana Privacy Notice (Act 843) before submitting.');
      return;
    }
    setBookingBusy(true);
    setBookingError('');
    setBookingSuccess(null);
    try {
      const effectiveMinor = accountLockedMinor || isMinor;
      const res = await authFetch('/api/public/bookings', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          category: bookingCategory,
          counsellor_id: selectedCounsellorId ? Number(selectedCounsellorId) : null,
          availability_id: selectedAvailabilityId ? Number(selectedAvailabilityId) : null,
          appointment_date: appointmentDate,
          appointment_time: appointmentTime,
          mode: bookingMode,
          client_name: clientName,
          client_role: accountLockedMinor ? 'Student' : clientRole,
          is_minor: effectiveMinor,
          guardian_consent_given: effectiveMinor ? guardianConsent : true,
          guardian_name: guardianName,
          guardian_phone: guardianPhone,
          contact_phone: contactPhone,
          contact_email: contactEmail,
          topic_summary: topicSummary,
          privacy_consent_accepted: privacyConsentAccepted,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBookingError(data.error || 'Could not record booking.');
        return;
      }
      setBookingSuccess(data);
      setLookupRef(data.booking_ref);
      setLookupContact(contactPhone);
      setSelectedAvailabilityId('');
      setTopicSummary('');
      setPrivacyConsentAccepted(false);
      loadCounsellors();
      if (user) {
        loadStudentCounsellingState();
        onNotificationsChanged?.();
      }
    } catch {
      setBookingError('Network error submitting booking request.');
    } finally {
      setBookingBusy(false);
    }
  };

  const refreshBookingDetails = async (ref: string, verify: string) => {
    const res = await apiFetch('/api/public/bookings/lookup', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({booking_ref: ref, contact_verify: verify}),
    });
    if (res.ok) {
      const d = await res.json();
      setFoundBooking(d.booking);
    }
  };

  const runBookingLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupBusy(true);
    setLookupError('');
    setLookupActionMsg('');
    try {
      const res = await apiFetch('/api/public/bookings/lookup', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({booking_ref: lookupRef, contact_verify: lookupContact}),
      });
      const data = await res.json();
      if (!res.ok) {
        setFoundBooking(null);
        setLookupError(data.error || 'Booking not found.');
        return;
      }
      setFoundBooking(data.booking);
      setReschedAvailabilityId('');
      setReschedDate(data.booking.appointment_date || '');
      setReschedTime(data.booking.appointment_time || '11:00');
      loadCounsellors();
    } catch {
      setLookupError('Network error looking up booking.');
    } finally {
      setLookupBusy(false);
    }
  };

  const updateBookingByRef = async (action: 'cancel' | 'reschedule') => {
    if (!foundBooking) return;
    setLookupError('');
    setLookupActionMsg('');
    if (action === 'reschedule' && foundBooking.counsellor_id && !reschedAvailabilityId) {
      setLookupError('Please select one of your counsellor’s published open slots to reschedule.');
      return;
    }
    try {
      const res = await apiFetch(`/api/public/bookings/${encodeURIComponent(foundBooking.booking_ref)}`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          contact_verify: lookupContact,
          action,
          availability_id: reschedAvailabilityId ? Number(reschedAvailabilityId) : undefined,
          appointment_date: reschedDate,
          appointment_time: reschedTime,
          reschedule_reason: reschedReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLookupError(data.error || 'Could not update booking.');
        return;
      }
      setLookupActionMsg(
        action === 'cancel'
          ? 'Your counselling booking has been cancelled and its time slot has been released.'
          : `Rescheduled to ${data.appointment_date || reschedDate} at ${data.appointment_time || reschedTime} (Ghana Time).`
      );
      setReschedAvailabilityId('');
      await Promise.all([
        refreshBookingDetails(foundBooking.booking_ref, lookupContact),
        loadCounsellors(),
        loadStudentCounsellingState(),
      ]);
    } catch {
      setLookupError('Network error updating booking.');
    }
  };

  const submitSupportMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupBusy(true);
    setSupResult(null);
    try {
      const res = await apiFetch('/api/public/support', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          category: supCategory,
          sender_name: supName,
          sender_email: supEmail,
          sender_phone: supPhone,
          subject: supSubject,
          message: supMessage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSupResult({ok: false, msg: data.error || 'Could not submit support message.'});
        return;
      }
      setSupResult({
        ok: true,
        msg: data.message || 'Your message has been securely sent to our support team.',
        ticket: data.ticket_code,
      });
      setSupSubject('');
      setSupMessage('');
    } catch {
      setSupResult({ok: false, msg: 'Network error sending message. Please call or WhatsApp +233544660316.'});
    } finally {
      setSupBusy(false);
    }
  };

  const activeTopic = CAREER_GUIDANCE_TOPICS[selectedTopicIdx] || CAREER_GUIDANCE_TOPICS[0];

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* HERO BANNER — Established EduTrust Deep Blue, White, Golden Yellow & Subtle Ghana Green */}
      <section className="relative overflow-hidden rounded-2xl border border-[#0B0B60] bg-gradient-to-br from-[#070B45] via-[#0B0B60] to-[#2B40B6] p-6 sm:p-8 text-white shadow-sm">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold uppercase tracking-wider text-[#F2D06B]">
              <span>EduTrust Ghana Career Guidance &amp; Counselling Centre</span>
              <span className="text-white/40">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" /> Confidential Student Protection
              </span>
            </div>

            <h1
              className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight"
              style={{textWrap: 'balance'}}
            >
              Discover Your Potential. Build Your Future.
            </h1>

            <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-white/90">
              Explore 10 Ghanaian career industries, match your subjects and strengths to SHS, TVET, and tertiary pathways, compare career profiles side-by-side, and request confidential one-to-one counselling at zero cost.
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => setSubTab('assessment')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-sm font-bold text-[#070B45] shadow-sm hover:bg-[#F2D06B] transition-colors cursor-pointer"
              >
                <Compass className="h-4 w-4" />
                <span>Take Career Assessment</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('pathways')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
              >
                <Briefcase className="h-4 w-4 text-[#F2D06B]" />
                <span>Explore 10 Career Categories</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('booking')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-400/50 bg-[#15803D]/90 px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] transition-colors cursor-pointer"
              >
                <Calendar className="h-4 w-4" />
                <span>
                  Request Counselling
                  {unreadNotifications.length > 0 ? ` (${unreadNotifications.length})` : ''}
                </span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 grid grid-cols-2 gap-3 rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
            <div className="space-y-0.5">
              <div className="font-mono text-2xl font-bold tabular-nums text-[#F2D06B]">
                {careerPathways.length > 0 ? careerPathways.length : '14'}
              </div>
              <div className="text-xs text-white/85">Verified Career Profiles</div>
            </div>
            <div className="space-y-0.5">
              <div className="font-mono text-2xl font-bold tabular-nums text-white">10</div>
              <div className="text-xs text-white/85">Industry Categories</div>
            </div>
            <div className="space-y-0.5">
              <div className="font-mono text-2xl font-bold tabular-nums text-emerald-300">
                {publishedTracksCount ?? 8}
              </div>
              <div className="text-xs text-white/85">Assessment Clusters</div>
            </div>
            <div className="space-y-0.5">
              <div className="font-mono text-2xl font-bold tabular-nums text-white">
                {counsellors.length}
              </div>
              <div className="text-xs text-white/85">Approved Counsellors</div>
            </div>
            <div className="col-span-2 border-t border-white/15 pt-2.5 text-[11px] leading-snug text-white/80">
              Privacy Guarantee: Student assessment responses and counselling records are strictly confidential and never shared with advertisers.
            </div>
          </div>
        </div>
      </section>

      {/* Primary Section Tabs */}
      <nav
        aria-label="Career Guidance & Counselling sections"
        className="flex flex-wrap gap-1.5 rounded-xl border border-[#E0E0E1] bg-white p-1.5"
      >
        {(
          [
            ['overview', 'Guidance Hub', BookOpen],
            ['assessment', 'Career Assessment', Compass],
            ['pathways', `Career Profiles (${careerPathways.length})`, Briefcase],
            [
              'booking',
              unreadNotifications.length > 0
                ? `Counselling (${unreadNotifications.length} New)`
                : 'Counselling Services',
              Calendar,
            ],
            ['helpline', 'Helpdesk & Safety', Headset],
          ] as ReadonlyArray<readonly ['overview' | 'assessment' | 'pathways' | 'booking' | 'helpline', string, LucideIcon]>
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subTab === id
                ? 'bg-[#2B40B6] text-white shadow-sm'
                : 'text-[#151515] hover:bg-[#F5F7FB] hover:text-[#0B0B60]'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Placement Ad — strictly isolated from student counselling/assessment inputs */}
      <AdBanner placement="Career Guidance" onNavigateSection={onNavigateSection} />

      {savingCareerNotice && (
        <div className="rounded-xl border border-[#D4AF37] bg-[#FFFBEB] p-3.5 text-xs font-medium text-[#070B45]">
          {savingCareerNotice}
        </div>
      )}

      {/* ========================================================================
          TAB 1: OVERVIEW (6 Required Pillars + 10 Categories + Subject Selection + Media)
         ======================================================================== */}
      {subTab === 'overview' && (
        <div className="space-y-8">
          {/* 6 Core Guidance Pillars */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Briefcase,
                title: '1. Career Exploration',
                desc: 'Browse 10 Ghanaian industry categories covering medicine, engineering, business, education, law, agriculture, research, arts, trades, and enterprise.',
                actionLabel: 'Explore Career Categories',
                onClick: () => setSubTab('pathways'),
              },
              {
                icon: Compass,
                title: '2. Career Assessment',
                desc: 'Evaluate your favourite subjects, interests, strengths, practical skills, and work environment preferences for tailored career clusters.',
                actionLabel: 'Start Career Assessment',
                onClick: () => setSubTab('assessment'),
              },
              {
                icon: Sparkles,
                title: '3. Recommended Career Pathways',
                desc: 'Compare career profiles side-by-side, inspect responsibilities and certifications, and save top options to your private list.',
                actionLabel:
                  compareSlugs.length >= 2
                    ? `Compare Selected (${compareSlugs.length})`
                    : 'View Career Profiles',
                onClick: () => {
                  if (compareSlugs.length >= 2) setShowCompareDrawer(true);
                  setSubTab('pathways');
                },
              },
              {
                icon: ClipboardCheck,
                title: '4. Subject Selection Guidance',
                desc: 'Connect your BECE or SHS programme choice (General Science, Business, Arts, Home Economics, Visual Arts, Agriculture, Technical) to WASSCE subjects.',
                actionLabel: 'Open Subject Guide',
                onClick: () =>
                  onNavigateSection
                    ? onNavigateSection('student-guidance-combos')
                    : setSubTab('pathways'),
              },
              {
                icon: GraduationCap,
                title: '5. Educational Pathways',
                desc: 'Compare traditional universities, Technical University HND/BTech tracks, Nursing & Teacher Training Colleges, and CTVET vocational qualifications.',
                actionLabel: 'Explore Institutions',
                onClick: () =>
                  onNavigateSection ? onNavigateSection('schools-all') : setSubTab('pathways'),
              },
              {
                icon: HeartPulse,
                title: '6. Professional Counselling Services',
                desc: 'Book private telephone or online guidance sessions with approved counsellors, check status updates, and receive appointment responses securely.',
                actionLabel: 'Request Counselling',
                onClick: () => setSubTab('booking'),
              },
            ].map((pillar) => (
              <div
                key={pillar.title}
                className="flex flex-col justify-between rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-4 hover:border-[#2B40B6] transition-colors"
              >
                <div className="space-y-2">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#0B0B60]/5 border border-[#2B40B6]/20 text-[#2B40B6]">
                    <pillar.icon className="h-5 w-5" />
                  </div>
                  <h2 className="font-display text-base font-bold text-[#151515]">{pillar.title}</h2>
                  <p className="text-xs leading-relaxed text-[#424248]">{pillar.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={pillar.onClick}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2B40B6] hover:text-[#070B45] cursor-pointer self-start"
                >
                  <span>{pillar.actionLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </section>

          {/* Interactive 10 Career Categories Grid */}
          <section className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-bold text-[#151515]">
                  Explore All 10 Ghanaian Career Categories
                </h2>
                <p className="text-xs text-[#5A5A62]">
                  Select any category to inspect full career profiles, required qualifications, SHS subjects, and university/TVET pathways.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setSubTab('pathways');
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer self-start sm:self-auto"
              >
                <span>Browse All {careerPathways.length} Profiles</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {CAREER_CATEGORIES.map((cat) => {
                const count = categoryCounts[cat] ?? 0;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat);
                      setSubTab('pathways');
                    }}
                    className="group flex flex-col justify-between rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 text-left hover:border-[#2B40B6] hover:bg-white transition-colors cursor-pointer min-h-[96px]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#5A5A62]">
                        <span>Category</span>
                        <span className="font-semibold text-[#15803D]">
                          {count} {count === 1 ? 'profile' : 'profiles'}
                        </span>
                      </div>
                      <div className="mt-1 font-display text-sm font-bold text-[#0B0B60] group-hover:text-[#2B40B6] leading-snug">
                        {cat}
                      </div>
                    </div>
                    <div className="mt-2 text-[11px] text-[#5A5A62] line-clamp-2">
                      {CATEGORY_HINTS[cat] || 'View career options'}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Subject Selection & Educational Pathways Guidance */}
          <section className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-bold text-[#151515]">
                  Subject Selection &amp; Educational Pathway Guidance
                </h2>
                <p className="text-xs text-[#5A5A62]">
                  Understand how SHS programmes and CTVET tracks connect directly to university degrees, Technical University HND/BTechs, and skilled professions.
                </p>
              </div>
              {onNavigateSection && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigateSection('student-guidance-selection')}
                    className="rounded-lg border border-[#2B40B6] bg-white px-3 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                  >
                    BECE Selection Simulator
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateSection('student-guidance-combos')}
                    className="rounded-lg bg-[#0B0B60] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2B40B6] cursor-pointer"
                  >
                    Subject Combinations Tool
                  </button>
                </div>
              )}
            </div>

            {programmes.length > 0 && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
                {programmes.slice(0, 8).map((prog) => (
                  <div
                    key={prog.id}
                    className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-3.5 space-y-1.5"
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#15803D]">
                      {prog.classification}
                    </div>
                    <h3 className="font-display text-sm font-bold text-[#0B0B60]">{prog.name}</h3>
                    <p className="text-[11px] text-[#424248]">
                      <strong>Key Electives:</strong> {prog.elective_subjects.slice(0, 4).join(', ')}
                    </p>
                    <p className="text-[11px] text-[#5A5A62]">
                      <strong>Tertiary:</strong> {prog.tertiary_courses.slice(0, 3).join(', ')}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 border-t border-[#E0E0E1] pt-4 md:grid-cols-3 text-xs">
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-1.5">
                <div className="font-display text-sm font-bold text-[#0B0B60]">
                  Traditional University Track
                </div>
                <p className="text-[#424248] leading-relaxed">
                  Progress from WASSCE Core + Elective credits into 4-year BSc/BA/LLB/BEd or 6-year MBChB/PharmD programmes regulated by GTEC. Always confirm exact subject passes directly with each university portal.
                </p>
              </div>
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-1.5">
                <div className="font-display text-sm font-bold text-[#0B0B60]">
                  Technical University &amp; HND / BTech Track
                </div>
                <p className="text-[#424248] leading-relaxed">
                  Ideal for applied science, engineering, hospitality, accounting, and ICT learners across Ghana’s Technical Universities combining studio practice with Higher National Diplomas and BTech top-ups.
                </p>
              </div>
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-1.5">
                <div className="font-display text-sm font-bold text-[#15803D]">
                  CTVET Vocational &amp; Nursing / Teacher Training
                </div>
                <p className="text-[#424248] leading-relaxed">
                  Earn CTVET National Certificates I &amp; II in high-demand trades, or apply to accredited Nursing &amp; Midwifery Training Colleges and Colleges of Education after WASSCE.
                </p>
              </div>
            </div>
          </section>

          {/* 10 Core Guidance Study Topics */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-4">
              {CAREER_GUIDANCE_TOPICS.map((t, idx) => (
                <button
                  key={t.title}
                  type="button"
                  onClick={() => setSelectedTopicIdx(idx)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                    selectedTopicIdx === idx
                      ? 'border-[#0B0B60] bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] text-white'
                      : 'border-[#E0E0E1] bg-white text-[#151515] hover:border-[#2B40B6]'
                  }`}
                >
                  <div className={`text-[11px] ${selectedTopicIdx === idx ? 'text-[#F2D06B]' : 'text-[#5A5A62]'}`}>
                    {t.audience}
                  </div>
                  <div className="mt-0.5 font-display text-sm font-semibold">{t.title}</div>
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 lg:col-span-8 space-y-5 self-start">
              <div>
                <div className="text-xs font-semibold text-[#2B40B6]">{activeTopic.audience}</div>
                <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold text-[#151515]">{activeTopic.title}</h2>
                <p className="mt-3 text-sm leading-relaxed text-[#424248]">{activeTopic.summary}</p>
              </div>

              <div className="border-t border-[#E0E0E1] pt-4 space-y-2">
                <h3 className="font-display text-sm font-semibold text-[#151515]">Practical Action Steps</h3>
                <ul className="space-y-2 text-sm text-[#424248]">
                  {activeTopic.keyPoints.map((kp) => (
                    <li key={kp} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                      <span>{kp}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap gap-2.5 border-t border-[#E0E0E1] pt-4">
                <button
                  type="button"
                  onClick={() => setSubTab('assessment')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                >
                  <Compass className="h-4 w-4" /> Take Career Assessment
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('pathways')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-4 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#F5F7FB] cursor-pointer"
                >
                  <Briefcase className="h-4 w-4" /> Explore Career Profiles
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('booking')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] px-4 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                >
                  <Calendar className="h-4 w-4 text-[#2B40B6]" /> Request Counselling
                </button>
              </div>
            </div>
          </div>

          {/* Learning Centre Resources & Study Guides */}
          <section className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-bold text-[#151515]">
                  Relevant Learning Centre Articles &amp; Educational Videos
                </h2>
                <p className="text-xs text-[#5A5A62]">
                  Build subject readiness for your target career using free guides and video channels from the EduTrust Learning Centre.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-[#F5F7FB] p-1 border border-[#E0E0E1]">
                  {(['All', 'Video Link', 'Article'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setMediaFilter(fmt)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                        mediaFilter === fmt ? 'bg-[#2B40B6] text-white' : 'text-[#424248] hover:text-[#0B0B60]'
                      }`}
                    >
                      {fmt === 'Video Link' ? 'Videos' : fmt === 'Article' ? 'Articles' : 'All'}
                    </button>
                  ))}
                </div>
                {onNavigateSection && (
                  <button
                    type="button"
                    onClick={() => onNavigateSection('learning-centre')}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                  >
                    <span>Full Learning Centre</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {loadingResources ? (
              <p className="text-xs text-[#5A5A62]">Loading articles and educational videos...</p>
            ) : filteredGuidanceMedia.length === 0 ? (
              <p className="text-xs text-[#5A5A62]">No published resources found for this filter.</p>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredGuidanceMedia.slice(0, 6).map((resItem) => {
                  const isVideo = resItem.resource_type === 'Video Link';
                  const safeExtUrl = sanitizeExternalUrl(resItem.external_url);
                  return (
                    <div
                      key={resItem.id}
                      className="flex flex-col justify-between rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#2B40B6]">
                          <span className="inline-flex items-center gap-1">
                            {isVideo ? <PlayCircle className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                            {resItem.resource_type}
                          </span>
                          <span className="text-[#5A5A62]">{resItem.education_level || resItem.level_tag}</span>
                        </div>
                        <h3 className="font-display text-sm font-bold text-[#151515] leading-snug">
                          {resItem.title}
                        </h3>
                        <p className="text-xs text-[#424248] line-clamp-3 leading-relaxed">{resItem.summary}</p>
                        {resItem.subject && (
                          <div className="text-[11px] font-medium text-[#0B0B60]">Subject: {resItem.subject}</div>
                        )}
                      </div>

                      <div className="border-t border-[#E0E0E1] pt-2.5 flex items-center justify-between gap-2">
                        <span className="truncate text-[10px] text-[#5A5A62]">{resItem.source_attribution}</span>
                        {isVideo && safeExtUrl ? (
                          <a
                            href={safeExtUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B0B60]"
                          >
                            <span>Watch</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setActiveArticle(resItem)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white border border-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                          >
                            <span>Read Guide</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Specialist Counselling Topics */}
          <section className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-[#151515]">
              Specialist Counselling &amp; Guidance Topics
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {COUNSELLING_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setBookingCategory(cat);
                    setSubTab('booking');
                  }}
                  className="group flex flex-col justify-between rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 text-left hover:border-[#2B40B6] hover:bg-white transition-colors cursor-pointer"
                >
                  <div className="font-display text-sm font-semibold text-[#0B0B60]">{cat}</div>
                  <div className="mt-2 inline-flex items-center gap-1 text-xs text-[#2B40B6] font-semibold">
                    <span>Request Appointment</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ========================================================================
          TAB 2: CAREER ASSESSMENT + PREVIOUS ASSESSMENTS REVIEW
         ======================================================================== */}
      {subTab === 'assessment' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={runAssessment}
              className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 lg:col-span-6 space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#151515]">
                    Personal Career &amp; Pathway Assessment
                  </h2>
                  <p className="mt-1 text-xs text-[#5A5A62]">
                    Explore your subjects, interests, strengths, talents, work style, and ambitions
                    {publishedTracksCount !== null ? ` across ${publishedTracksCount} career clusters` : ''}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetAssessment}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] px-3 py-1.5 text-xs font-medium text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Clear Answers
                </button>
              </div>

              <div className="rounded-lg border border-[#15803D]/25 bg-[#15803D]/5 p-3 flex items-start gap-2.5 text-xs text-[#151515]">
                <Lock className="h-4 w-4 shrink-0 mt-0.5 text-[#15803D]" />
                <div className="space-y-1.5">
                  <div>
                    <strong>Strictly Private Assessment:</strong> Your answers are never visible to public visitors, schools, or advertisers.{' '}
                    {user
                      ? 'Because you are signed in, you can optionally keep this result in your private assessment history.'
                      : 'No account needed — guest assessments are evaluated only in memory and not stored on our server.'}
                  </div>
                  {user && (
                    <label className="inline-flex items-center gap-2 font-semibold text-[#0B0B60] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveToAccount}
                        onChange={(e) => setSaveToAccount(e.target.checked)}
                      />
                      <span>Save this assessment privately to my student account history</span>
                    </label>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#151515]">Current Education Stage</div>
                <div className="flex flex-wrap gap-1.5">
                  {EDUCATION_STAGES.map((stage) => (
                    <button
                      key={stage}
                      type="button"
                      onClick={() => setEducationLevel(stage)}
                      className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        educationLevel === stage
                          ? 'border-[#0B0B60] bg-[#0B0B60] text-white'
                          : 'border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6]'
                      }`}
                    >
                      {stage}
                    </button>
                  ))}
                </div>
              </div>

              {(
                [
                  ['1. Favourite School Subjects *', SUBJECT_OPTIONS, favSubjects, setFavSubjects],
                  ['2. Personal Interests *', INTEREST_OPTIONS, selInterests, setSelInterests],
                  [
                    '3. Core Strengths & Abilities *',
                    STRENGTH_ABILITY_OPTIONS,
                    selStrengthsAbilities,
                    setSelStrengthsAbilities,
                  ],
                  ['4. Practical Skills & Talents', SKILL_OPTIONS, selSkills, setSelSkills],
                  ['5. Preferred Working Environments', ENVIRONMENT_OPTIONS, selEnvs, setSelEnvs],
                ] as const
              ).map(([title, options, current, setter]) => (
                <div key={title} className="space-y-2">
                  <div className="text-xs font-semibold text-[#151515]">{title}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {options.map((opt) => {
                      const active = current.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => toggleChip(opt, current, setter)}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border-[#2B40B6] bg-[#2B40B6] text-white'
                              : 'border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6]'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#151515]">
                  6. Career Ambitions &amp; Future Goals (Optional)
                </label>
                <textarea
                  rows={2}
                  value={ambitions}
                  onChange={(e) => setAmbitions(e.target.value)}
                  placeholder="e.g. Build affordable solar power solutions, care for mothers and babies, design software, or start an agribusiness..."
                  className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              {assessError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                  {assessError}
                </div>
              )}

              <button
                type="submit"
                disabled={assessing}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0B0B60] py-2.5 text-sm font-semibold text-white hover:bg-[#2B40B6] disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="h-4 w-4 text-[#F2D06B]" />
                <span>{assessing ? 'Generating Career Suggestions...' : 'Generate Personalised Recommendations'}</span>
              </button>
            </form>

            {/* Right Column: Recommendations + Past Assessments Review */}
            <div className="lg:col-span-6 space-y-5">
              {!assessResult ? (
                <div className="rounded-xl border border-[#E0E0E1] bg-white p-8 text-center space-y-3">
                  <Compass className="mx-auto h-10 w-10 text-[#2B40B6]" />
                  <h3 className="font-display text-lg font-bold text-[#151515]">
                    Personalised Career Recommendations
                  </h3>
                  <p className="text-xs leading-relaxed text-[#5A5A62] max-w-md mx-auto">
                    Complete the 6 assessment sections on the left to view matched career clusters, SHS programme combinations, university &amp; CTVET courses, and direct career profile links.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[#2B40B6]/25 bg-white p-4 text-xs text-[#424248] space-y-2">
                    <div>
                      <strong className="text-[#0B0B60]">Guidance Notice:</strong> {assessResult.disclaimer}
                    </div>
                    {assessResult.privacyNotice && (
                      <div className="flex items-start gap-1.5 text-[11px] font-medium text-[#15803D]">
                        <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{assessResult.privacyNotice}</span>
                      </div>
                    )}
                  </div>

                  {assessResult.studentProfileSummary && (
                    <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-2 text-xs">
                      <div className="font-display text-sm font-bold text-[#0B0B60]">
                        Your Assessment Profile ({assessResult.studentProfileSummary.educationLevel})
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 text-[#424248] sm:grid-cols-2">
                        {assessResult.studentProfileSummary.preferredSubjects.length > 0 && (
                          <div>
                            <strong className="text-[#151515]">Subjects:</strong>{' '}
                            {assessResult.studentProfileSummary.preferredSubjects.join(', ')}
                          </div>
                        )}
                        {assessResult.studentProfileSummary.identifiedInterests.length > 0 && (
                          <div>
                            <strong className="text-[#151515]">Interests:</strong>{' '}
                            {assessResult.studentProfileSummary.identifiedInterests.join(', ')}
                          </div>
                        )}
                        {assessResult.studentProfileSummary.identifiedStrengths.length > 0 && (
                          <div>
                            <strong className="text-[#151515]">Strengths &amp; Skills:</strong>{' '}
                            {assessResult.studentProfileSummary.identifiedStrengths.join(', ')}
                          </div>
                        )}
                        {assessResult.studentProfileSummary.preferredWorkEnvironments.length > 0 && (
                          <div>
                            <strong className="text-[#151515]">Work Style:</strong>{' '}
                            {assessResult.studentProfileSummary.preferredWorkEnvironments.join(', ')}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {assessResult.recommendations.map((rec, idx) => {
                    const isExpanded = expandedRecSlug === rec.slug;
                    return (
                      <div
                        key={rec.slug}
                        className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3 hover:border-[#2B40B6] transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#2B40B6]">
                              Recommendation #{idx + 1} · Fit Score <span className="font-mono tabular-nums">{rec.score}</span>
                            </div>
                            <h3 className="font-display text-lg font-bold text-[#151515]">{rec.title}</h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => openBookingForCareer(rec.title)}
                            className="shrink-0 rounded-lg border border-[#2B40B6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                          >
                            Discuss with Counsellor
                          </button>
                        </div>

                        <p className="text-xs leading-relaxed text-[#424248]">{rec.why_suggested}</p>

                        {rec.matchedReasons.length > 0 && (
                          <div className="rounded-lg bg-[#F5F7FB] p-3 text-xs text-[#0B0B60] space-y-1">
                            {rec.matchedReasons.map((mr) => (
                              <div key={mr}>· {mr}</div>
                            ))}
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                          <div className="rounded-lg border border-[#E0E0E1] p-2.5">
                            <div className="font-semibold text-[#151515]">Recommended SHS Programmes</div>
                            <div className="mt-1 text-[#424248]">{rec.shs_programmes.join(' · ')}</div>
                          </div>
                          <div className="rounded-lg border border-[#E0E0E1] p-2.5">
                            <div className="font-semibold text-[#151515]">Subject Combinations</div>
                            <div className="mt-1 text-[#424248]">{rec.subject_combinations.join(' · ')}</div>
                          </div>
                          <div className="rounded-lg border border-[#E0E0E1] p-2.5 sm:col-span-2">
                            <div className="font-semibold text-[#151515]">University / TVET Courses &amp; Qualifications</div>
                            <div className="mt-1 text-[#424248]">
                              {(rec.university_courses && rec.university_courses.length > 0
                                ? rec.university_courses
                                : rec.tertiary_qualifications
                              ).join(' · ')}
                            </div>
                          </div>
                        </div>

                        {rec.related_pathways && rec.related_pathways.length > 0 && (
                          <div className="space-y-2 border-t border-[#E0E0E1] pt-3">
                            <div className="text-xs font-semibold text-[#151515]">
                              Matching Full Career Profiles (Click to inspect, save, or compare)
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {rec.related_pathways.map((rp) => {
                                const isSaved = savedCareerIds.includes(rp.id);
                                return (
                                  <div
                                    key={rp.slug}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-1 text-xs"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => setActiveCareerProfile(rp)}
                                      className="px-2 py-1 font-semibold text-[#0B0B60] hover:underline cursor-pointer"
                                    >
                                      {rp.title}
                                    </button>
                                    <button
                                      type="button"
                                      title={isSaved ? 'Remove from saved careers' : 'Save career'}
                                      onClick={() => toggleSaveCareer(rp.id)}
                                      className={`rounded px-1.5 py-1 cursor-pointer ${
                                        isSaved ? 'text-[#15803D]' : 'text-[#5A5A62] hover:text-[#2B40B6]'
                                      }`}
                                    >
                                      {isSaved ? (
                                        <BookmarkCheck className="h-3.5 w-3.5" />
                                      ) : (
                                        <Bookmark className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setExpandedRecSlug(isExpanded ? null : rec.slug)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="h-3.5 w-3.5" /> Hide Progression Pathway
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-3.5 w-3.5" /> View Full SHS-to-Career Progression
                              </>
                            )}
                          </button>
                          {onNavigateSection && (
                            <button
                              type="button"
                              onClick={() => onNavigateSection('schools-all')}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
                            >
                              <Building2 className="h-3.5 w-3.5" /> Explore Institutions
                            </button>
                          )}
                        </div>

                        {isExpanded && rec.progression_stages && (
                          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#2B40B6]/20 bg-[#F5F7FB] p-3.5 text-xs">
                            <div>
                              <span className="font-semibold text-[#0B0B60]">Stage 1 (SHS / TVET):</span>{' '}
                              <span className="text-[#424248]">{rec.progression_stages.shs.join(' · ')}</span>
                            </div>
                            <div>
                              <span className="font-semibold text-[#0B0B60]">Stage 2 (Tertiary Courses):</span>{' '}
                              <span className="text-[#424248]">{rec.progression_stages.tertiary.join(' · ')}</span>
                            </div>
                            <div>
                              <span className="font-semibold text-[#0B0B60]">Stage 3 (Licensing &amp; Further Study):</span>{' '}
                              <span className="text-[#424248]">{rec.progression_stages.qualifications.join(' · ')}</span>
                            </div>
                            <div>
                              <span className="font-semibold text-[#0B0B60]">Stage 4 (Employment &amp; Enterprise):</span>{' '}
                              <span className="text-[#424248]">{rec.progression_stages.employment.join(' · ')}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Previous Private Assessments Section */}
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 font-display text-sm font-bold text-[#0B0B60]">
                    <History className="h-4 w-4 text-[#2B40B6]" />
                    <span>Previous Assessments ({savedAssessments.length})</span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#15803D]">
                    <Lock className="h-3 w-3" /> Account-Private Only
                  </span>
                </div>

                {!user ? (
                  <p className="text-xs text-[#5A5A62] leading-relaxed">
                    Sign in as a student from the top bar if you would like to keep previous career assessments privately in your account to compare over time. Guest assessments remain completely private to this browser session.
                  </p>
                ) : savedAssessments.length === 0 ? (
                  <p className="text-xs text-[#5A5A62]">
                    No saved career assessments yet. Submit an assessment with &ldquo;Save this assessment privately&rdquo; checked to review it here anytime.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                    {savedAssessments.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-3 text-xs space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#0B0B60]">
                            {item.education_level} · {item.recommendations?.[0]?.title || 'Career Assessment'}
                          </span>
                          <span className="font-mono text-[11px] text-[#5A5A62]">{item.created_at}</span>
                        </div>
                        <div className="text-[11px] text-[#424248]">
                          Top suggestions: {item.recommendations.map((r) => r.title).slice(0, 3).join(' · ')}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => loadPastAssessment(item)}
                            className="rounded-md border border-[#2B40B6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                          >
                            Load &amp; Review
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSavedAssessment(item.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          TAB 3: CAREER EXPLORATION (10 CATEGORIES, PROFILES, SAVE & SIDE-BY-SIDE COMPARE)
         ======================================================================== */}
      {subTab === 'pathways' && (
        <div className="space-y-5">
          {/* Category Filter Chips (10 Official Career Categories) */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 sm:p-5 space-y-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-[#151515]">
                  Career Exploration &amp; Profiles
                </h2>
                <p className="text-xs text-[#5A5A62]">
                  Filter across all 10 Ghanaian career categories, save careers to review later, or compare up to 4 profiles side-by-side.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {compareSlugs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowCompareDrawer(!showCompareDrawer)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-1.5 text-xs font-bold text-[#070B45] hover:bg-[#F2D06B] cursor-pointer"
                  >
                    <GitCompare className="h-3.5 w-3.5" />
                    <span>
                      {showCompareDrawer ? 'Hide Comparison' : `Compare Careers (${compareSlugs.length})`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSavedOnlyFilter(!savedOnlyFilter)}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    savedOnlyFilter
                      ? 'border-[#15803D] bg-[#15803D] text-white'
                      : 'border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6]'
                  }`}
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  <span>Saved ({savedCareerIds.length})</span>
                </button>
              </div>
            </div>

            {/* Category Buttons */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                  selectedCategory === 'All'
                    ? 'border-[#0B0B60] bg-[#0B0B60] text-white'
                    : 'border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6]'
                }`}
              >
                All Categories ({careerPathways.length})
              </button>
              {CAREER_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                    selectedCategory === cat
                      ? 'border-[#2B40B6] bg-[#2B40B6] text-white'
                      : 'border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6]'
                  }`}
                >
                  {cat} ({categoryCounts[cat] ?? 0})
                </button>
              ))}
            </div>

            {/* Search + Programme Filter */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="relative md:col-span-7">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#5A5A62]" />
                <input
                  value={pathwaySearch}
                  onChange={(e) => setPathwaySearch(e.target.value)}
                  placeholder="Search career title, SHS subject, TVET certificate, certification, or industry..."
                  className="min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white pl-9 pr-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div className="md:col-span-3">
                <select
                  aria-label="Filter career pathways by SHS programme"
                  value={pathwayProgrammeFilter}
                  onChange={(e) => setPathwayProgrammeFilter(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  {pathwayProgrammes.map((p) => (
                    <option key={p} value={p}>
                      {p === 'All' ? 'All SHS / TVET Programmes' : p}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setPathwaySearch('');
                  setPathwayProgrammeFilter('All');
                  setSavedOnlyFilter(false);
                }}
                className="md:col-span-2 min-h-[40px] rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] px-3 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          </div>

          {/* Side-by-Side Comparison Matrix */}
          {showCompareDrawer && comparePathways.length > 0 && (
            <section className="rounded-xl border-2 border-[#D4AF37] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#0B0B60]">
                    Side-by-Side Career Pathway Comparison ({comparePathways.length})
                  </h3>
                  <p className="text-xs text-[#5A5A62]">
                    Compare entry requirements, SHS subjects, university/TVET courses, certifications, and progression routes.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCompareSlugs([]);
                      setShowCompareDrawer(false);
                    }}
                    className="rounded-lg border border-[#E0E0E1] px-3 py-1.5 text-xs font-semibold text-[#424248] hover:bg-[#F5F7FB] cursor-pointer"
                  >
                    Clear Selection
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCompareDrawer(false)}
                    className="rounded-lg bg-[#0B0B60] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    Close Comparison
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E0E0E1] bg-[#F5F7FB]">
                      <th className="p-3 font-semibold text-[#151515] w-44">Career Dimension</th>
                      {comparePathways.map((cp) => (
                        <th key={cp.slug} className="p-3 font-display text-sm font-bold text-[#0B0B60]">
                          {cp.title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E0E0E1]">
                    <tr>
                      <td className="p-3 font-semibold text-[#151515]">Category</td>
                      {comparePathways.map((cp) => (
                        <td key={cp.slug} className="p-3 text-[#2B40B6] font-medium">
                          {cp.career_category || 'General'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-3 font-semibold text-[#151515]">SHS Programmes</td>
                      {comparePathways.map((cp) => (
                        <td key={cp.slug} className="p-3 text-[#424248]">
                          {cp.programmes.join(' · ')}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-3 font-semibold text-[#151515]">Recommended Subjects</td>
                      {comparePathways.map((cp) => (
                        <td key={cp.slug} className="p-3 text-[#424248]">
                          {cp.subjects.join(' · ')}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-3 font-semibold text-[#151515]">Qualifications &amp; Entry</td>
                      {comparePathways.map((cp) => (
                        <td key={cp.slug} className="p-3 text-[#424248] leading-relaxed">
                          {cp.required_qualifications || cp.further_study.join(', ')}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-3 font-semibold text-[#151515]">University &amp; TVET Courses</td>
                      {comparePathways.map((cp) => (
                        <td key={cp.slug} className="p-3 text-[#424248]">
                          {[...cp.tertiary_courses, ...(cp.tvet_pathways || [])].join(' · ')}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-3 font-semibold text-[#151515]">Skills &amp; Certifications</td>
                      {comparePathways.map((cp) => (
                        <td key={cp.slug} className="p-3 text-[#424248]">
                          {[...cp.skills, ...(cp.certifications || [])].join(' · ')}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-3 font-semibold text-[#151515]">Career Progression</td>
                      {comparePathways.map((cp) => (
                        <td key={cp.slug} className="p-3 text-[#424248]">
                          {cp.career_progression && cp.career_progression.length > 0
                            ? cp.career_progression.join(' -> ')
                            : cp.employment_areas.join(' · ')}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {loadingPathways ? (
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-8 text-center text-xs text-[#5A5A62]">
              Loading career profiles...
            </div>
          ) : filteredPathways.length === 0 ? (
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-8 text-center text-xs text-[#5A5A62] space-y-2">
              <p>No career profiles matched your current search or category filters.</p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setPathwaySearch('');
                  setPathwayProgrammeFilter('All');
                  setSavedOnlyFilter(false);
                }}
                className="text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
              >
                Show all career profiles
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredPathways.map((c) => {
                const isSaved = savedCareerIds.includes(c.id);
                const isCompared = compareSlugs.includes(c.slug);
                return (
                  <article
                    key={c.slug}
                    className="flex flex-col justify-between rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-4 hover:border-[#2B40B6] transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[#2B40B6]">
                          {c.career_category || 'Career Pathway'}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleSaveCareer(c.id)}
                          aria-label={isSaved ? `Unsave ${c.title}` : `Save ${c.title}`}
                          className={`inline-flex items-center gap-1 font-semibold cursor-pointer ${
                            isSaved ? 'text-[#15803D]' : 'text-[#5A5A62] hover:text-[#2B40B6]'
                          }`}
                        >
                          {isSaved ? (
                            <>
                              <BookmarkCheck className="h-3.5 w-3.5" /> Saved
                            </>
                          ) : (
                            <>
                              <Bookmark className="h-3.5 w-3.5" /> Save
                            </>
                          )}
                        </button>
                      </div>

                      <h3 className="font-display text-lg font-bold text-[#151515] leading-snug">
                        {c.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-[#424248] line-clamp-3">{c.description}</p>

                      <div className="border-t border-[#E0E0E1] pt-2.5 space-y-1 text-xs">
                        <div>
                          <strong className="text-[#151515]">SHS Programmes:</strong>{' '}
                          <span className="text-[#424248]">{c.programmes.join(' · ')}</span>
                        </div>
                        <div>
                          <strong className="text-[#151515]">Core / Elective Subjects:</strong>{' '}
                          <span className="text-[#424248]">{c.subjects.slice(0, 4).join(', ')}</span>
                        </div>
                        <div>
                          <strong className="text-[#151515]">University / TVET:</strong>{' '}
                          <span className="text-[#424248]">{c.tertiary_courses.slice(0, 2).join(' · ')}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-[#E0E0E1] pt-3">
                      <button
                        type="button"
                        onClick={() => setActiveCareerProfile(c)}
                        className="flex-1 min-h-[40px] rounded-lg bg-[#0B0B60] px-3 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6] cursor-pointer"
                      >
                        View Career Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCompareCareer(c.slug)}
                        className={`min-h-[40px] rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer ${
                          isCompared
                            ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#070B45]'
                            : 'border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6]'
                        }`}
                      >
                        {isCompared ? 'Selected' : 'Compare'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================
          TAB 4: COUNSELLING SERVICES (APPOINTMENTS, NOTIFICATIONS, BOOKING & LOOKUP)
         ======================================================================== */}
      {subTab === 'booking' && (
        <div className="space-y-6">
          {/* Private Student Counselling Appointments & Notifications (Signed-in Users) */}
          {user && (
            <section className="rounded-xl border border-[#2B40B6]/25 bg-white p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                    <Bell className="h-4 w-4" /> My Counselling Appointments &amp; Notifications
                  </div>
                  <h2 className="mt-0.5 font-display text-lg font-bold text-[#151515]">
                    Private Appointment Status &amp; Counsellor Updates ({myAppointments.length})
                  </h2>
                </div>
                {unreadNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => markCounsellingNotificationsRead(unreadNotifications.map((n) => n.key))}
                    className="rounded-lg border border-[#2B40B6] bg-white px-3 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                  >
                    Mark {unreadNotifications.length} Update{unreadNotifications.length === 1 ? '' : 's'} Read
                  </button>
                )}
              </div>

              {unreadNotifications.length > 0 && (
                <div className="space-y-2">
                  {unreadNotifications.map((notif) => (
                    <div
                      key={notif.key}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#D4AF37] bg-[#FFFBEB] p-3.5 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="font-semibold text-[#070B45]">
                          {notif.booking_ref} · Status: {notif.status} · {notif.appointment_date} at {notif.appointment_time} ({notif.mode})
                        </div>
                        <div className="text-[#424248]">
                          {notif.counsellor_response
                            ? `Counsellor response: "${notif.counsellor_response}"`
                            : `Updated by ${notif.counsellor_name}. Check appointment details below.`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => markCounsellingNotificationsRead([notif.key])}
                        className="shrink-0 rounded-lg bg-[#070B45] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2B40B6] cursor-pointer self-start sm:self-center"
                      >
                        Dismiss
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {loadingMyBookings ? (
                <p className="text-xs text-[#5A5A62]">Loading your counselling requests...</p>
              ) : myAppointments.length === 0 ? (
                <p className="text-xs text-[#5A5A62]">
                  You have no appointments linked to your signed-in account yet. Submit a counselling request below and any status updates or counsellor responses will appear privately here.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {myAppointments.map((apt) => (
                    <div key={apt.id} className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#0B0B60]">{apt.booking_ref}</span>
                        <span
                          className={`font-semibold ${
                            apt.status === 'Confirmed' || apt.status === 'Completed'
                              ? 'text-[#15803D]'
                              : apt.status === 'Declined' || apt.status === 'Cancelled'
                                ? 'text-red-700'
                                : 'text-[#2B40B6]'
                          }`}
                        >
                          {apt.status}
                        </span>
                      </div>
                      <div className="text-[#151515] font-semibold">{apt.category}</div>
                      <div className="text-[#424248]">
                        {apt.appointment_date} at {apt.appointment_time} ({apt.mode}) · Counsellor:{' '}
                        {apt.counsellor_name || 'Pending Assignment'}
                      </div>
                      {apt.is_minor === 1 && (
                        <div className="text-[11px] font-medium text-amber-900">
                          Minor Safeguarding:{' '}
                          {apt.guardian_verified === 1
                            ? 'Parent/Guardian Consent Verified'
                            : 'Awaiting Counsellor Guardian Verification'}
                        </div>
                      )}
                      {apt.topic_summary && (
                        <div className="text-[#5A5A62]">
                          <strong>Topic:</strong> {apt.topic_summary}
                        </div>
                      )}
                      {apt.counsellor_response && (
                        <div className="rounded-lg border border-[#15803D]/30 bg-white p-2.5 text-[#151515]">
                          <strong className="text-[#15803D]">Counsellor Update:</strong> {apt.counsellor_response}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setLookupRef(apt.booking_ref);
                          setLookupContact(contactPhone || user.email);
                        }}
                        className="text-[11px] font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                      >
                        Load in Lookup / Reschedule Tool
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Verified Counsellors Directory */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[#151515]">
                  Approved Guidance Counsellors &amp; Open Consultation Slots
                </h2>
                <p className="text-xs text-[#5A5A62]">
                  All listed counsellors are verified and approved by EduTrust Ghana. Times use{' '}
                  <strong>Ghana Local Time (Africa/Accra)</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={loadCounsellors}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] px-3 py-1.5 text-xs font-medium text-[#151515] hover:border-[#2B40B6] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Refresh Availability
              </button>
            </div>

            {loadingCounsellors ? (
              <p className="text-xs text-[#5A5A62]">Loading approved counsellors...</p>
            ) : counsellors.length === 0 ? (
              <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 text-xs text-[#424248]">
                No individual counsellor accounts have published open time slots at this moment. You can still submit an appointment request using <strong>General Queue (Admin Scheduling Review)</strong> below.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {counsellors.map((c) => (
                  <div key={c.id} className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-3">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2B40B6]">
                        <UserCheck className="h-3.5 w-3.5" /> Approved Counsellor
                      </div>
                      <h3 className="mt-1 font-display text-base font-bold text-[#151515]">{c.display_name}</h3>
                      {c.title_credentials && (
                        <div className="text-xs text-[#5A5A62]">{c.title_credentials}</div>
                      )}
                      {c.bio && <p className="mt-2 text-xs text-[#424248] line-clamp-3">{c.bio}</p>}
                    </div>

                    {c.categories.length > 0 && (
                      <div className="text-[11px] text-[#0B0B60] font-medium">
                        Focus: {c.categories.slice(0, 3).join(' · ')}
                      </div>
                    )}

                    <div className="border-t border-[#E0E0E1] pt-2.5 space-y-1.5">
                      <div className="text-[11px] font-semibold text-[#151515]">Open Future Slots</div>
                      {!c.availability || c.availability.length === 0 ? (
                        <p className="text-[11px] text-[#5A5A62]">No open future slots currently published.</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {c.availability.slice(0, 6).map((slot) => {
                            const selected = selectedAvailabilityId === String(slot.id);
                            return (
                              <button
                                key={slot.id}
                                type="button"
                                onClick={() =>
                                  pickSlot(c.id, slot.id, slot.available_date, slot.start_time, slot.mode)
                                }
                                className={`rounded-md border px-2 py-1 font-mono text-[11px] cursor-pointer transition-colors ${
                                  selected
                                    ? 'border-[#0B0B60] bg-[#0B0B60] text-white'
                                    : 'border-[#E0E0E1] bg-white text-[#151515] hover:border-[#2B40B6]'
                                }`}
                              >
                                {slot.available_date} · {slot.start_time}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Appointment Request Form */}
            <form
              onSubmit={submitBooking}
              className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 lg:col-span-7 space-y-4"
            >
              <div>
                <h2 className="font-display text-xl font-bold text-[#151515]">
                  Request Counselling Appointment
                </h2>
                <p className="mt-1 text-xs text-[#5A5A62]">
                  Choose your counselling topic and describe your question or concern. Free of charge and confidential.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#151515]">Counselling Topic *</label>
                  <select
                    value={bookingCategory}
                    onChange={(e) => setBookingCategory(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    {COUNSELLING_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#151515]">Counsellor Assignment</label>
                  <select
                    value={selectedCounsellorId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedCounsellorId(nextId);
                      setSelectedAvailabilityId('');
                      const chosen = counsellors.find((c) => String(c.id) === nextId);
                      const firstSlot = chosen?.availability?.[0];
                      if (firstSlot) {
                        setSelectedAvailabilityId(String(firstSlot.id));
                        setAppointmentDate(firstSlot.available_date);
                        setAppointmentTime(firstSlot.start_time);
                        if (firstSlot.mode === 'Telephone' || firstSlot.mode === 'Online') {
                          setBookingMode(firstSlot.mode);
                        }
                      }
                    }}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="">General Queue (Admin Scheduling Review)</option>
                    {counsellors.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.display_name} ({c.modes.join(' / ')})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedCounsellorObj ? (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#151515]">
                      Published Counsellor Slot (Ghana Time · Africa/Accra) *
                    </label>
                    {!selectedCounsellorObj.availability || selectedCounsellorObj.availability.length === 0 ? (
                      <p className="mt-1 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                        This counsellor currently has no open future slots. Choose another counsellor or switch to General Queue.
                      </p>
                    ) : (
                      <select
                        required
                        value={selectedAvailabilityId}
                        onChange={(e) => {
                          const sid = e.target.value;
                          setSelectedAvailabilityId(sid);
                          const slot = selectedCounsellorObj.availability?.find((s) => String(s.id) === sid);
                          if (slot) {
                            setAppointmentDate(slot.available_date);
                            setAppointmentTime(slot.start_time);
                            if (slot.mode === 'Online' || slot.mode === 'Telephone') {
                              setBookingMode(slot.mode);
                            }
                          }
                        }}
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                      >
                        <option value="">Select an available time slot...</option>
                        {selectedCounsellorObj.availability.map((slot) => (
                          <option key={slot.id} value={String(slot.id)}>
                            {slot.available_date} · {slot.start_time}–{slot.end_time} GMT ({slot.mode})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-[#151515]">Preferred Date *</label>
                      <input
                        required
                        type="date"
                        value={appointmentDate}
                        onChange={(e) => {
                          setAppointmentDate(e.target.value);
                          setSelectedAvailabilityId('');
                        }}
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#151515]">Preferred Time (Ghana Time · HH:MM) *</label>
                      <input
                        required
                        type="time"
                        value={appointmentTime}
                        onChange={(e) => {
                          setAppointmentTime(e.target.value);
                          setSelectedAvailabilityId('');
                        }}
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#151515]">Session Mode *</label>
                  <select
                    value={bookingMode}
                    onChange={(e) => setBookingMode(e.target.value as 'Telephone' | 'Online')}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="Telephone">Telephone Call</option>
                    <option value="Online">Online Session</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#151515]">Requester Role *</label>
                  <select
                    value={accountLockedMinor ? 'Student' : clientRole}
                    disabled={accountLockedMinor}
                    onChange={(e) => setClientRole(e.target.value as 'Student' | 'Parent/Guardian')}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] disabled:bg-slate-100 focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="Student">Student / Candidate</option>
                    {!accountLockedMinor && <option value="Parent/Guardian">Parent / Guardian</option>}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#151515]">Full Name *</label>
                  <input
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="Your full name"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#151515]">Contact Telephone *</label>
                  <input
                    required
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+233..."
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#151515]">Email Address (Optional)</label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="Optional email for lookup verification"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-amber-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accountLockedMinor || isMinor}
                    disabled={accountLockedMinor}
                    onChange={(e) => setIsMinor(e.target.checked)}
                  />
                  <span>
                    Student / Client is under 18 years old (Minor — Ghana Data Protection Act 843 Safeguarding)
                    {accountLockedMinor ? ' · Locked by Account Age Profile' : ''}
                  </span>
                </label>
                {(accountLockedMinor || isMinor) && (
                  <div className="space-y-3 border-t border-amber-200 pt-3">
                    <label className="flex items-start gap-2 text-xs text-amber-950 cursor-pointer">
                      <input
                        required
                        type="checkbox"
                        checked={guardianConsent}
                        onChange={(e) => setGuardianConsent(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        I confirm that a Parent or Legal Guardian has consented to this educational guidance booking and is aware of the session details. Self-entered contact details do not prove legal identity until our counsellor verifies consent directly with the parent/guardian before confirmation. *
                      </span>
                    </label>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <input
                        required
                        placeholder="Parent / Guardian Full Name *"
                        value={guardianName}
                        onChange={(e) => setGuardianName(e.target.value)}
                        className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                      />
                      <input
                        required
                        type="tel"
                        placeholder="Parent / Guardian Phone *"
                        value={guardianPhone}
                        onChange={(e) => setGuardianPhone(e.target.value)}
                        className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#151515]">Short Description of Concern / Question</label>
                <textarea
                  rows={3}
                  value={topicSummary}
                  onChange={(e) => setTopicSummary(e.target.value)}
                  placeholder="Briefly describe what you want guidance on (e.g. choosing SHS subjects, CTVET vs university options, or career clarity)..."
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <label className="flex items-start gap-2 rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-3 text-xs text-[#151515] cursor-pointer">
                <input
                  required
                  type="checkbox"
                  checked={privacyConsentAccepted}
                  onChange={(e) => setPrivacyConsentAccepted(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I acknowledge the EduTrust Ghana Privacy Policy &amp; Data Protection Notice (Act 843) and consent to storing my confidential counselling booking details solely for guidance scheduling. *
                </span>
              </label>

              {bookingError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                  {bookingError}
                </div>
              )}

              {bookingSuccess && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 space-y-1.5 text-xs text-emerald-950">
                  <div className="font-bold">Appointment Request Recorded</div>
                  <div>
                    Save your Booking Reference:{' '}
                    <span className="rounded bg-white px-2 py-0.5 font-mono text-sm font-bold text-[#0B0B60] border border-emerald-300">
                      {bookingSuccess.booking_ref}
                    </span>
                  </div>
                  <div>
                    {bookingSuccess.category} · {bookingSuccess.appointment_date} at {bookingSuccess.appointment_time} ({bookingSuccess.mode})
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={bookingBusy}
                className="min-h-[44px] w-full rounded-xl bg-[#2B40B6] py-2.5 text-sm font-semibold text-white hover:bg-[#0B0B60] disabled:opacity-60 cursor-pointer"
              >
                {bookingBusy ? 'Submitting Request...' : 'Submit Counselling Request'}
              </button>
            </form>

            {/* Booking Reference Lookup / Cancel / Reschedule */}
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 lg:col-span-5 space-y-4 self-start">
              <h2 className="font-display text-lg font-bold text-[#151515]">
                Check Status, Reschedule or Cancel
              </h2>
              <p className="text-xs text-[#5A5A62]">
                Enter your Booking Reference (e.g. <code className="font-mono">SHSB-...</code>) and matching phone number or email. Confidential counsellor private notes are never exposed here.
              </p>

              <form onSubmit={runBookingLookup} className="space-y-3">
                <input
                  required
                  placeholder="Booking Reference (SHSB-...)"
                  value={lookupRef}
                  onChange={(e) => setLookupRef(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 font-mono text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  required
                  placeholder="Matching Phone Number or Email"
                  value={lookupContact}
                  onChange={(e) => setLookupContact(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={lookupBusy}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5" />
                  {lookupBusy ? 'Searching...' : 'Find Appointment'}
                </button>
              </form>

              {lookupError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                  {lookupError}
                </div>
              )}
              {lookupActionMsg && (
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-950">
                  {lookupActionMsg}
                </div>
              )}

              {foundBooking && (
                <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#0B0B60]">{foundBooking.booking_ref}</span>
                    <span className="font-semibold text-[#2B40B6]">{foundBooking.status}</span>
                  </div>
                  <div className="space-y-1 text-[#424248]">
                    <div>
                      <strong className="text-[#151515]">Category:</strong> {foundBooking.category}
                    </div>
                    <div>
                      <strong className="text-[#151515]">Counsellor:</strong>{' '}
                      {foundBooking.counsellor_name || 'Pending Assignment'}
                    </div>
                    <div className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#2B40B6]" />
                      <strong className="text-[#151515]">Schedule:</strong> {foundBooking.appointment_date} at{' '}
                      {foundBooking.appointment_time} ({foundBooking.mode})
                    </div>
                  </div>

                  {foundBooking.counsellor_response && (
                    <div className="rounded-lg border border-[#15803D]/30 bg-white p-2.5 text-[#151515]">
                      <strong className="text-[#15803D]">Counsellor Response:</strong>{' '}
                      {foundBooking.counsellor_response}
                    </div>
                  )}

                  {!['Cancelled', 'Completed', 'Declined'].includes(foundBooking.status) && (
                    <div className="border-t border-[#E0E0E1] pt-3 space-y-2">
                      <div className="font-semibold text-[#151515]">
                        Reschedule or Cancel (Ghana Time · Africa/Accra)
                      </div>
                      {foundBooking.counsellor_id ? (
                        <div>
                          {!lookupCounsellorObj?.availability || lookupCounsellorObj.availability.length === 0 ? (
                            <p className="rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
                              No alternative open slots are currently published for this counsellor. Refresh availability or contact the helpdesk.
                            </p>
                          ) : (
                            <select
                              aria-label="Select open reschedule slot"
                              value={reschedAvailabilityId}
                              onChange={(e) => {
                                const sid = e.target.value;
                                setReschedAvailabilityId(sid);
                                const slot = lookupCounsellorObj.availability?.find((s) => String(s.id) === sid);
                                if (slot) {
                                  setReschedDate(slot.available_date);
                                  setReschedTime(slot.start_time);
                                }
                              }}
                              className="w-full rounded border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515]"
                            >
                              <option value="">Select published counsellor slot...</option>
                              {lookupCounsellorObj.availability.map((slot) => (
                                <option key={slot.id} value={String(slot.id)}>
                                  {slot.available_date} · {slot.start_time}–{slot.end_time} GMT ({slot.mode})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="date"
                            value={reschedDate}
                            onChange={(e) => setReschedDate(e.target.value)}
                            className="rounded border border-[#E0E0E1] bg-white px-2 py-1.5 text-xs"
                          />
                          <input
                            type="time"
                            value={reschedTime}
                            onChange={(e) => setReschedTime(e.target.value)}
                            className="rounded border border-[#E0E0E1] bg-white px-2 py-1.5 text-xs"
                          />
                        </div>
                      )}
                      <input
                        placeholder="Optional reschedule reason"
                        value={reschedReason}
                        onChange={(e) => setReschedReason(e.target.value)}
                        className="w-full rounded border border-[#E0E0E1] bg-white px-2 py-1.5 text-xs"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => updateBookingByRef('reschedule')}
                          className="rounded-lg bg-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                        >
                          Reschedule
                        </button>
                        <button
                          type="button"
                          onClick={() => updateBookingByRef('cancel')}
                          className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          Cancel Booking
                        </button>
                      </div>
                    </div>
                  )}

                  {foundBooking.history && foundBooking.history.length > 0 && (
                    <div className="border-t border-[#E0E0E1] pt-3 space-y-1.5">
                      <div className="font-semibold text-[#151515]">Appointment History</div>
                      <div className="space-y-1 text-[11px] text-[#424248]">
                        {foundBooking.history.map((h) => (
                          <div key={h.id} className="rounded border border-[#E0E0E1] bg-white px-2.5 py-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#0B0B60]">{h.action.replace(/_/g, ' ')}</span>
                              <span className="font-mono text-[10px] text-[#5A5A62]">{h.created_at}</span>
                            </div>
                            <div>
                              {h.previous_date ? `${h.previous_date} ${h.previous_time} -> ` : ''}
                              {h.new_date} {h.new_time} ({h.new_status})
                              {h.reason ? ` · ${h.reason}` : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          TAB 5: SUPPORT TEAM CONTACT FORM, HELPLINE & CHILD PROTECTION
         ======================================================================== */}
      {subTab === 'helpline' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={submitSupportMessage}
              className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 lg:col-span-7 space-y-4"
            >
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                  <Send className="h-4 w-4" /> Message the EduTrust Support Team
                </div>
                <h2 className="mt-1 font-display text-xl font-bold text-[#151515]">
                  Private Student &amp; Parent Support Request
                </h2>
                <p className="mt-1 text-xs text-[#5A5A62]">
                  Send a question about career pathways, school listings, or technical help. Your contact details remain private and are never published.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#151515]">Enquiry Category *</label>
                  <select
                    value={supCategory}
                    onChange={(e) => setSupCategory(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    {SUPPORT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#151515]">Your Name *</label>
                  <input
                    required
                    minLength={2}
                    value={supName}
                    onChange={(e) => setSupName(e.target.value)}
                    placeholder="Full name"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#151515]">Email Address *</label>
                  <input
                    required
                    type="email"
                    value={supEmail}
                    onChange={(e) => setSupEmail(e.target.value)}
                    placeholder="student@example.com"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#151515]">Phone / WhatsApp (Optional)</label>
                  <input
                    type="tel"
                    value={supPhone}
                    onChange={(e) => setSupPhone(e.target.value)}
                    placeholder="+233..."
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#151515]">Subject *</label>
                <input
                  required
                  minLength={3}
                  value={supSubject}
                  onChange={(e) => setSupSubject(e.target.value)}
                  placeholder="Brief summary of your question..."
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#151515]">Message *</label>
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  value={supMessage}
                  onChange={(e) => setSupMessage(e.target.value)}
                  placeholder="Share how our team can help you..."
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              {supResult && (
                <div
                  className={`rounded-xl border p-3.5 text-xs ${
                    supResult.ok
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                      : 'border-red-200 bg-red-50 text-red-900'
                  }`}
                >
                  <div>{supResult.msg}</div>
                  {supResult.ticket && (
                    <div className="mt-1.5 font-semibold">
                      Support Ticket Reference:{' '}
                      <span className="rounded border border-emerald-300 bg-white px-2 py-0.5 font-mono text-[#0B0B60]">
                        {supResult.ticket}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={supBusy}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#2B40B6] py-2.5 text-sm font-semibold text-white hover:bg-[#0B0B60] disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-4 w-4" />
                {supBusy ? 'Sending Message...' : 'Send Support Request'}
              </button>
            </form>

            {/* Direct Channels & Child Safety Separation */}
            <div className="space-y-6 lg:col-span-5">
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                  <Users className="h-4 w-4" /> Channel 1 · Direct Helpline
                </div>
                <h2 className="font-display text-lg font-bold text-[#151515]">
                  EduTrust Ghana General Helpdesk
                </h2>
                <p className="text-xs text-[#424248] leading-relaxed">
                  Reach our platform support team for factual institution corrections, CSSPS directory enquiries, and technical assistance—kept separate from confidential counselling session notes.
                </p>
                <div className="space-y-2.5 text-xs sm:text-sm">
                  <a
                    href="tel:+233544660316"
                    className="flex items-center justify-between rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-3 hover:border-[#2B40B6]"
                  >
                    <span className="font-mono font-semibold text-[#151515]">Telephone: +233544660316</span>
                    <Phone className="h-4 w-4 shrink-0 text-[#2B40B6]" />
                  </a>
                  <a
                    href="https://wa.me/233544660316"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-3 hover:border-[#2B40B6]"
                  >
                    <span className="font-mono font-semibold text-[#151515]">WhatsApp: +233544660316</span>
                    <MessageCircle className="h-4 w-4 shrink-0 text-[#2B40B6]" />
                  </a>
                  <a
                    href="mailto:megaprophetgyan@gmail.com"
                    className="flex items-center justify-between rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-3 hover:border-[#2B40B6]"
                  >
                    <span className="font-medium text-[#151515] truncate pr-2">Email: megaprophetgyan@gmail.com</span>
                    <Mail className="h-4 w-4 shrink-0 text-[#2B40B6]" />
                  </a>
                </div>
              </div>

              <div className="rounded-xl border border-[#0B0B60] bg-gradient-to-br from-[#070B45] to-[#2B40B6] p-5 sm:p-6 text-white space-y-3">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F2D06B]">
                  <ShieldAlert className="h-4 w-4" /> Channel 2 · Confidential Counselling &amp; Child Safety
                </div>
                <h2 className="font-display text-lg font-bold text-white">
                  Privacy &amp; Minor Protection
                </h2>
                <ul className="space-y-2 text-xs leading-relaxed text-white/90">
                  <li>· Strictly isolated from advertising partners and public directory pages.</li>
                  <li>· Confidential session private notes are accessible solely to the assigned approved counsellor.</li>
                  <li>· Under Ghana’s Data Protection Act, 2012 (Act 843), students under 18 require verified parent/guardian consent before counselling sessions are booked.</li>
                  <li>· For urgent medical or psychological emergencies, please contact a nearby hospital or Ghana Health Service emergency helpline immediately.</li>
                </ul>
                <button
                  type="button"
                  onClick={() => setSubTab('booking')}
                  className="min-h-[40px] rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#070B45] hover:bg-[#F2D06B] cursor-pointer"
                >
                  Open Confidential Booking Form
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          FULL CAREER PROFILE MODAL (8 Required Dimensions + SHS/Learning Centre Links)
         ======================================================================== */}
      {activeCareerProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#E0E0E1] bg-white p-5 sm:p-7 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#E0E0E1] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#2B40B6]">
                  <span>{activeCareerProfile.career_category || 'Career Pathway'}</span>
                  {activeCareerProfile.secondary_categories &&
                    activeCareerProfile.secondary_categories.length > 0 && (
                      <>
                        <span className="text-[#5A5A62]">·</span>
                        <span className="text-[#5A5A62]">
                          {activeCareerProfile.secondary_categories.join(' · ')}
                        </span>
                      </>
                    )}
                </div>
                <h2 className="mt-1 font-display text-2xl font-bold text-[#151515]">
                  {activeCareerProfile.title}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close career profile"
                onClick={() => setActiveCareerProfile(null)}
                className="rounded-lg border border-[#E0E0E1] p-2 text-[#5A5A62] hover:bg-[#F5F7FB] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 1. Career Description */}
            <div className="space-y-1.5">
              <h3 className="font-display text-sm font-bold text-[#0B0B60]">1. Career Description</h3>
              <p className="text-sm leading-relaxed text-[#424248]">{activeCareerProfile.description}</p>
            </div>

            {/* 2. Main Responsibilities */}
            {activeCareerProfile.responsibilities && activeCareerProfile.responsibilities.length > 0 && (
              <div className="space-y-1.5">
                <h3 className="font-display text-sm font-bold text-[#0B0B60]">2. Main Responsibilities</h3>
                <ul className="list-disc pl-5 space-y-1 text-sm text-[#424248]">
                  {activeCareerProfile.responsibilities.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* 3. Required Educational Qualifications */}
            <div className="rounded-xl border border-[#2B40B6]/20 bg-[#F5F7FB] p-4 space-y-1.5">
              <h3 className="font-display text-sm font-bold text-[#0B0B60]">
                3. Required Educational Qualifications
              </h3>
              <p className="text-xs leading-relaxed text-[#424248]">
                {activeCareerProfile.required_qualifications || activeCareerProfile.further_study.join(' · ')}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
              {/* 4. Recommended SHS Programmes & Subjects */}
              <div className="rounded-xl border border-[#E0E0E1] p-4 space-y-1.5">
                <h3 className="font-display text-sm font-bold text-[#0B0B60]">
                  4. Recommended SHS Programmes &amp; Subjects
                </h3>
                <p className="text-[#424248]">
                  <strong>Programmes:</strong> {activeCareerProfile.programmes.join(' · ')}
                </p>
                <p className="text-[#424248]">
                  <strong>Subjects:</strong> {activeCareerProfile.subjects.join(' · ')}
                </p>
              </div>

              {/* 5. University or TVET Pathways */}
              <div className="rounded-xl border border-[#E0E0E1] p-4 space-y-1.5">
                <h3 className="font-display text-sm font-bold text-[#0B0B60]">
                  5. Relevant University &amp; TVET Pathways
                </h3>
                <p className="text-[#424248]">
                  <strong>University:</strong> {activeCareerProfile.tertiary_courses.join(' · ')}
                </p>
                {activeCareerProfile.tvet_pathways && activeCareerProfile.tvet_pathways.length > 0 && (
                  <p className="text-[#15803D]">
                    <strong>TVET / Technical:</strong> {activeCareerProfile.tvet_pathways.join(' · ')}
                  </p>
                )}
              </div>

              {/* 6. Skills & Professional Certifications */}
              <div className="rounded-xl border border-[#E0E0E1] p-4 space-y-1.5">
                <h3 className="font-display text-sm font-bold text-[#0B0B60]">
                  6. Skills &amp; Professional Certifications
                </h3>
                <p className="text-[#424248]">
                  <strong>Core Skills:</strong> {activeCareerProfile.skills.join(' · ')}
                </p>
                <p className="text-[#424248]">
                  <strong>Licensing / Certifications:</strong>{' '}
                  {(activeCareerProfile.certifications && activeCareerProfile.certifications.length > 0
                    ? activeCareerProfile.certifications
                    : activeCareerProfile.further_study
                  ).join(' · ')}
                </p>
              </div>

              {/* 7. Employment Opportunities */}
              <div className="rounded-xl border border-[#E0E0E1] p-4 space-y-1.5">
                <h3 className="font-display text-sm font-bold text-[#0B0B60]">
                  7. Employment &amp; Enterprise Opportunities
                </h3>
                <p className="text-[#424248]">
                  <strong>Sectors:</strong> {activeCareerProfile.industries.join(' · ')}
                </p>
                <p className="text-[#424248]">
                  <strong>Roles &amp; Employers:</strong> {activeCareerProfile.employment_areas.join(' · ')}
                </p>
                {activeCareerProfile.entrepreneurship.length > 0 && (
                  <p className="text-[#15803D]">
                    <strong>Entrepreneurship:</strong> {activeCareerProfile.entrepreneurship.join(' · ')}
                  </p>
                )}
              </div>
            </div>

            {/* 8. Possible Career Progression */}
            {activeCareerProfile.career_progression && activeCareerProfile.career_progression.length > 0 && (
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-2">
                <h3 className="font-display text-sm font-bold text-[#0B0B60] inline-flex items-center gap-1.5">
                  <Award className="h-4 w-4 text-[#D4AF37]" />
                  <span>8. Possible Career Progression</span>
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#151515]">
                  {activeCareerProfile.career_progression.map((step, i) => (
                    <React.Fragment key={step}>
                      <span className="rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] px-2.5 py-1 font-medium">
                        {step}
                      </span>
                      {i < activeCareerProfile.career_progression!.length - 1 && (
                        <ArrowRight className="h-3.5 w-3.5 text-[#2B40B6] shrink-0" />
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}

            {/* Recommended Programmes & Learning Centre Resources */}
            {(matchedProgrammesForProfile.length > 0 || matchedLearningForProfile.length > 0) && (
              <div className="grid grid-cols-1 gap-4 border-t border-[#E0E0E1] pt-4 sm:grid-cols-2 text-xs">
                {matchedProgrammesForProfile.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-semibold text-[#0B0B60]">Explore Matching SHS Programmes</div>
                    <div className="space-y-1">
                      {matchedProgrammesForProfile.slice(0, 3).map((mp) => (
                        <div key={mp.id} className="rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-2">
                          <div className="font-semibold text-[#151515]">{mp.name}</div>
                          <div className="text-[11px] text-[#5A5A62]">
                            Electives: {mp.elective_subjects.slice(0, 4).join(', ')}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {matchedLearningForProfile.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-semibold text-[#0B0B60]">Related Learning Centre Resources</div>
                    <div className="space-y-1">
                      {matchedLearningForProfile.map((mr) => (
                        <button
                          key={mr.id}
                          type="button"
                          onClick={() => {
                            if (mr.resource_type === 'Article') {
                              setActiveCareerProfile(null);
                              setActiveArticle(mr);
                            } else if (onNavigateSection) {
                              setActiveCareerProfile(null);
                              onNavigateSection('learning-centre');
                            }
                          }}
                          className="w-full rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-2 text-left hover:border-[#2B40B6] cursor-pointer"
                        >
                          <div className="font-semibold text-[#2B40B6]">{mr.title}</div>
                          <div className="text-[11px] text-[#5A5A62]">
                            {mr.resource_type} · {mr.subject || mr.category}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#E0E0E1] pt-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => toggleSaveCareer(activeCareerProfile.id)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-3.5 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#F5F7FB] cursor-pointer"
                >
                  {savedCareerIds.includes(activeCareerProfile.id) ? (
                    <>
                      <BookmarkCheck className="h-3.5 w-3.5 text-[#15803D]" /> Saved to My Careers
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-3.5 w-3.5" /> Save Career
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => toggleCompareCareer(activeCareerProfile.slug)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] px-3.5 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                >
                  <GitCompare className="h-3.5 w-3.5" />
                  {compareSlugs.includes(activeCareerProfile.slug) ? 'Selected for Compare' : 'Add to Compare'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {onNavigateSection && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCareerProfile(null);
                      onNavigateSection('learning-centre');
                    }}
                    className="min-h-[40px] rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                  >
                    Learning Centre
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openBookingForCareer(activeCareerProfile.title)}
                  className="min-h-[40px] rounded-lg bg-[#0B0B60] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6] cursor-pointer"
                >
                  Request Counselling on This Career
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Article Reader Modal */}
      {activeArticle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#2B40B6]">
                  {activeArticle.category} · {activeArticle.education_level || activeArticle.level_tag}
                </div>
                <h3 className="mt-1 font-display text-xl font-bold text-[#151515]">{activeArticle.title}</h3>
                {activeArticle.subject && (
                  <div className="mt-0.5 text-xs text-[#5A5A62]">Subject: {activeArticle.subject}</div>
                )}
              </div>
              <button
                type="button"
                aria-label="Close article reader"
                onClick={() => setActiveArticle(null)}
                className="rounded-lg border border-[#E0E0E1] p-1.5 text-[#5A5A62] hover:bg-[#F5F7FB] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-lg bg-[#F5F7FB] p-3 text-xs text-[#424248]">
              {activeArticle.summary}
            </div>

            <div className="whitespace-pre-line text-sm leading-relaxed text-[#151515]">
              {activeArticle.content_body || activeArticle.summary}
            </div>

            <div className="border-t border-[#E0E0E1] pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A5A62]">
              <span>Attribution: {activeArticle.source_attribution}</span>
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                className="rounded-lg bg-[#2B40B6] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Close Guide
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
