import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Bell,
  Bookmark,
  BookOpen,
  Building2,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Compass,
  ExternalLink,
  Eye,
  FileCheck2,
  FileDown,
  FileText,
  GraduationCap,
  HelpCircle,
  History,
  LayoutDashboard,
  Lock,
  MapPin,
  Phone,
  PlayCircle,
  Printer,
  RotateCcw,
  School,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Trophy,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  ExamPracticeQuestion,
  ExamRegionalOffice,
  ExamScheduleRecord,
  LearningResource,
  PlatformAnnouncement,
  StudentExamNotification,
} from '../types';
import {authFetch} from '../utils/authSession';
import {apiFetch, apiUrl} from '../utils/apiConfig';
import {
  downloadPublicFile,
  isNativePlatform,
  openExternalUrl,
  pushBackInterceptor,
  saveJsPdfDocument,
} from '../utils/nativeBridge';
import {sanitizeExternalUrl} from '../utils/url';
import {AdBanner} from './AdBanner';

const SAVED_EXAM_LEARNING_KEY = 'edutrust_saved_learning_v1';
const RECENT_EXAM_LEARNING_KEY = 'edutrust_recent_learning_v1';
const STUDY_TASKS_STORAGE_KEY = 'edutrust_exam_study_tasks';

interface ResultsCheckerModuleProps {
  user?: AuthUser | null;
  initialExamTab?: 'bece' | 'wassce';
  onNavigateSection?: (section: string) => void;
  onNotificationsChanged?: () => void;
}

type ExamSubTab =
  | 'overview'
  | 'revision'
  | 'timetables'
  | 'results'
  | 'rules'
  | 'practice'
  | 'study-plan';

interface StudyWeekItem {
  id: string;
  weekLabel: string;
  focus: string;
  tasks: string[];
}

const BECE_REQUIRED_DETAILS = [
  {
    label: 'BECE Index Number',
    detail:
      'Your 10-digit WAEC Basic Education Certificate Examination candidate index number printed on your admission slip.',
  },
  {
    label: 'Examination Type',
    detail: 'Choose BECE (School) for JHS 3 school candidates or BECE (Private) for private candidates.',
  },
  {
    label: 'Examination Year',
    detail: 'Select the exact sitting year matching your candidate admission notice.',
  },
  {
    label: 'Date of Birth (Where Requested)',
    detail:
      'Enter your registered date of birth when prompted by the official WAEC portal for candidate verification.',
  },
  {
    label: 'Valid WAEC Result Checker Voucher (Serial & PIN)',
    detail: 'Entered ONLY on WAEC’s official portal—never on EduTrust Ghana or any third-party site.',
  },
];

const BECE_STEPS = [
  'Purchase an authorised WAEC BECE Result Checker voucher from an approved bank, post office, or official mobile banking/USSD partner.',
  'Click "Open Official WAEC BECE Portal" below to open https://ghana.waecdirect.org securely in a new browser tab.',
  'Verify that your browser address bar shows https://ghana.waecdirect.org with a valid HTTPS padlock before typing anything.',
  'Enter your 10-digit Index Number, select BECE (School) or BECE (Private), choose your Exam Year, and provide Date of Birth if requested.',
  'Enter your Result Checker Serial Number and PIN directly on WAEC’s official page, then submit once to view and save/print your results.',
];

const BECE_FAQS = [
  {
    q: 'Can I check my BECE results directly inside EduTrust Ghana?',
    a: 'No. EduTrust Ghana never requests or stores your index number, voucher serial, or PIN, and does not access private WAEC databases. Clicking our official portal buttons opens WAEC Ghana’s official results website directly in a new tab.',
  },
  {
    q: 'How many times can one WAEC result checker voucher be used?',
    a: 'Official WAEC vouchers permit a limited number of checks for the same index number (verify current limits printed on your voucher or WAECDIRECT). Print or save a PDF of your statement immediately.',
  },
  {
    q: 'What does "Withheld", "Pending", or "Cancelled" mean on WAEC results?',
    a: 'Withheld or pending notices indicate WAEC verification or investigation is ongoing. Never pay unverified individuals claiming to change results—contact your school headteacher or an official WAEC branch office.',
  },
  {
    q: 'Where do I check SHS or TVET school placement after BECE?',
    a: 'When GES opens placement, check your assigned Senior High or Technical/Vocational institute at https://www.cssps.gov.gh, then return to EduTrust to compare schools and prepare admission checklists.',
  },
];

const WASSCE_REQUIRED_DETAILS = [
  {
    label: 'WASSCE Index Number',
    detail: 'Your official WAEC West African Senior School Certificate Examination index number.',
  },
  {
    label: 'Examination Type',
    detail:
      'Choose WASSCE (School) for school candidates or WASSCE (Private) for private First/Second Series candidates.',
  },
  {
    label: 'Examination Year',
    detail: 'Select the exact sitting year of the WASSCE examination you want to verify.',
  },
  {
    label: 'Date of Birth (Private / Verification)',
    detail: 'Required on WAEC portals especially for WASSCE Private candidates and security verification.',
  },
  {
    label: 'Valid Result Checker Voucher (Serial & PIN)',
    detail:
      'Only enter your voucher serial number and PIN on official WAEC portals (ghana.waecdirect.org or eresults.waecgh.org).',
  },
];

const WASSCE_STEPS = [
  'Obtain an authorised WAEC Result Checker Serial Number and PIN from an approved bank or official sales point.',
  'Open WAEC’s official results portal (https://ghana.waecdirect.org or https://eresults.waecgh.org) using the verified buttons below.',
  'Confirm the HTTPS padlock and exact WAEC domain in your browser bar.',
  'Select WASSCE School or Private, choose Exam Year, enter Index Number (plus Date of Birth if requested), and enter your voucher details.',
  'Print multiple clean copies of your statement of results for university, Technical University, College of Education, nursing, or scholarship applications.',
];

const WASSCE_FAQS = [
  {
    q: 'Which official website checks WASSCE results in Ghana?',
    a: 'WAEC Ghana provides official checking via WAECDIRECT (https://ghana.waecdirect.org) and WAEC Ghana e-Results (https://eresults.waecgh.org). Official advisories and regional branch contacts are published at https://www.waecgh.org.',
  },
  {
    q: 'What happens if the results portal loads slowly on release day?',
    a: 'Nationwide traffic peaks on release day can slow official portals temporarily. Wait a few minutes before retrying without refreshing mid-submission, or inspect official advisories on https://www.waecgh.org.',
  },
  {
    q: 'How are WASSCE grades A1 to C6 used for Ghanaian tertiary admission?',
    a: 'Grades A1–C6 are recognised credit passes for most degree, BTech, HND, Teacher Education, and Health Training admissions. Specific core/elective cut-offs vary by institution and GTEC/institutional rules.',
  },
  {
    q: 'Can D7 or E8 qualify for further study?',
    a: 'Degree programmes generally require A1–C6, while certain Technical University HND, CTVET/diploma bridging routes, or WASSCE Private re-sit sittings offer valid progression pathways. Verify directly with your target institution.',
  },
];

const WASSCE_GRADE_SCALE = [
  {grade: 'A1', remark: 'Excellent', tier: 'Credit Pass'},
  {grade: 'B2', remark: 'Very Good', tier: 'Credit Pass'},
  {grade: 'B3', remark: 'Good', tier: 'Credit Pass'},
  {grade: 'C4', remark: 'Credit', tier: 'Credit Pass'},
  {grade: 'C5', remark: 'Credit', tier: 'Credit Pass'},
  {grade: 'C6', remark: 'Credit', tier: 'Credit Pass'},
  {grade: 'D7', remark: 'Pass', tier: 'Non-Credit Pass'},
  {grade: 'E8', remark: 'Pass', tier: 'Non-Credit Pass'},
  {grade: 'F9', remark: 'Fail', tier: 'Fail'},
];

const ENQUIRY_RESOLUTIONS = [
  {
    title: 'Withheld or Pending Results',
    guidance:
      'Occurs when WAEC is conducting post-examination verification or irregularity checks. For School candidates, enquire through your school Headteacher/Principal so the school follows up with the WAEC Branch Office. Private candidates should contact the nearest WAEC Regional Office with their Admission Notice.',
  },
  {
    title: 'Name, Date of Birth, or Photo Correction',
    guidance:
      'Verify bio-data carefully during WAEC’s school vetting window before exams start. For post-examination amendments, submit a formal request supported by original birth certificate / Ghana Card and school endorsement through WAEC Ghana’s Branch Office.',
  },
  {
    title: 'Statement of Results vs Official Certificate',
    guidance:
      'Online WAECDIRECT / e-Results printouts serve as provisional statements for admission screening. Original stamped certificates are issued later through your school (School candidates) or collected in person with valid national ID at your regional WAEC office (Private candidates).',
  },
  {
    title: 'Lost Index Number or Admission Notice',
    guidance:
      'School candidates should request their verified 10-digit index number from their JHS/SHS Examination Officer or school ledger. Private candidates can recover their slip via their private candidate profile on www.waecgh.org or at a WAEC regional office with payment receipt and ID.',
  },
];

const EXAM_HALL_RULES = {
  mandatory: [
    'Arrive at your examination centre at least 30 minutes before the paper start time printed on WAEC’s official timetable.',
    'Carry your printed Admission Notice / Index Number slip and valid School or National Photo ID to every paper.',
    'Write your correct Index Number and Paper Code neatly on every answer booklet, graph sheet, and OMR objective sheet.',
    'Use HB pencil only for shading objective (Paper 1) scannable sheets and blue/black ink pen for written essays (Paper 2).',
    'Inspect question paper page counts immediately when instructed to begin and raise your hand calmly for an invigilator if a page is missing.',
  ],
  prohibited: [
    'Mobile phones, smartwatches, tablets, smart glasses, or wireless earbuds inside or near the examination room.',
    'Programmable scientific calculators or calculators with algebraic storage/text memory (only silent, non-programmable calculators are allowed where specified).',
    'Foreign materials, crib notes, textbooks, formula sheets, or written notes on hands, rulers, or clothing.',
    'Communicating, passing scripts/rulers, looking onto another candidate’s script, or impersonating another candidate.',
  ],
};

const PREP_TECHNIQUES = [
  {
    subject: 'Core & Elective Mathematics',
    tips: 'Always show intermediate algebraic substitutions and workings—WAEC awards Method (M) marks even if an arithmetic slip affects the final Accuracy (A) answer. Practise drawing graphs with labelled axes and scales.',
  },
  {
    subject: 'English Language',
    tips: 'Read essay prompts twice to match the exact format (formal letter, speech, article, debate). In Summary, express each required point in one clear, complete sentence in your own words without lifting long clauses.',
  },
  {
    subject: 'Integrated & Elective Science',
    tips: 'Master practical apparatus diagrams, SI units, balanced chemical equations, and biological specimen labels. Always quote correct units (J, N, mol/dm³, Ω, V) on numerical answers.',
  },
  {
    subject: 'Computing / ICT & Social Studies',
    tips: 'For Computing/ICT, practise binary conversions, spreadsheet formulas (=SUM, =AVERAGEIF, =IF), and flowchart logic. For Social Studies, define key concepts clearly and support arguments with practical Ghanaian civic examples.',
  },
];

function buildStudyPlan(exam: 'BECE' | 'WASSCE', mode: '4-week' | '8-week'): StudyWeekItem[] {
  if (mode === '4-week') {
    return [
      {
        id: `${exam}-4w-1`,
        weekLabel: 'Week 1 — Core Foundations & Weak-Topic Audit',
        focus:
          exam === 'BECE'
            ? 'English Grammar, Sets/Number Bases & Matter'
            : 'Core Maths Algebra, English Essay/Summary & Science Core',
        tasks: [
          'Review syllabus topics and list your 3 weakest areas per subject.',
          'Read EduTrust PDF study notes for Core Mathematics and Integrated Science.',
          'Complete 1 timed objective drill (30 questions) and review every mistake.',
        ],
      },
      {
        id: `${exam}-4w-2`,
        weekLabel: 'Week 2 — Worked Examples & Practical Applications',
        focus:
          exam === 'BECE'
            ? 'Ratio/Mensuration, Comprehension & ICT Basics'
            : 'Elective Subjects, Practical Diagrams & Spreadsheet Logic',
        tasks: [
          'Practise 2 full Paper 2 structured essay sections with step-by-step workings.',
          'Review marking schemes on EduTrust Past Questions to see where Method marks are awarded.',
          'Write and self-mark 1 formal letter or article plus 1 summary passage.',
        ],
      },
      {
        id: `${exam}-4w-3`,
        weekLabel: 'Week 3 — Full Timed Practice Papers',
        focus: 'Exam Stamina, Time Budgeting & Accuracy Under Pressure',
        tasks: [
          'Sit 2 full practice papers under strict exam timing without notes or phone.',
          'Check answers against official-style EduTrust marking guides and rewrite missed questions.',
          'Revise Social Studies constitutional principles and national development essays.',
        ],
      },
      {
        id: `${exam}-4w-4`,
        weekLabel: 'Week 4 — Final Consolidation & Exam Readiness',
        focus: 'Formulas, Definitions, Rules & Rest',
        tasks: [
          'Review a 1-page formula, SI unit, and grammar checklist per subject (no overnight cramming).',
          'Prepare non-programmable calculator, HB pencils, erasers, mathematical set, and Admission Notice.',
          'Confirm exam centre travel route and WAEC examination hall rules 48 hours ahead.',
        ],
      },
    ];
  }

  return [
    {
      id: `${exam}-8w-1`,
      weekLabel: 'Weeks 1–2 — Syllabus Mapping & Core Concept Notes',
      focus: 'Core Maths, English Mechanics & Science Fundamentals',
      tasks: [
        'Download EduTrust subject PDF notes and divide each syllabus into weekly blocks.',
        'Build concise flash summaries for key definitions, algebraic rules, and grammatical structures.',
        'Solve 15–20 topic-based practice exercises per core subject.',
      ],
    },
    {
      id: `${exam}-8w-2`,
      weekLabel: 'Weeks 3–4 — Deep Elective Mastery & Essay Craft',
      focus:
        exam === 'BECE'
          ? 'RME, Career Tech, ICT & Ghanaian Language/French'
          : 'Elective Maths / Science / Arts / Business / TVET Electives',
      tasks: [
        'Practise structured essay writing with clear introductions, numbered points, and Ghanaian examples.',
        'Complete binary conversions, spreadsheet formula tasks, and science diagram labelling.',
        'Review EduTrust Learning Centre videos for visually demanding topics.',
      ],
    },
    {
      id: `${exam}-8w-3`,
      weekLabel: 'Weeks 5–6 — Marking Scheme Alignment & Error Logs',
      focus: 'Past Questions with Official-Style Marking Guides',
      tasks: [
        'Complete 1 past paper per subject using EduTrust Past Questions & Marking Schemes.',
        'Maintain an "Error Log" notebook capturing every repeated mistake in signs, units, or grammar.',
        'Test yourself with EduTrust interactive Practice Exercises across all subjects.',
      ],
    },
    {
      id: `${exam}-8w-4`,
      weekLabel: 'Weeks 7–8 — Mock Timing, Verification & Final Taper',
      focus: 'Full Mock Simulation & Exam Hall Preparedness',
      tasks: [
        'Run timed full-paper simulations matching morning/afternoon exam slots.',
        'Verify your index slip, stationery kit, and non-programmable scientific calculator batteries.',
        'Rest adequately the night before each paper and arrive 30 minutes early.',
      ],
    },
  ];
}

function computeCountdown(startDate: string, nowMs: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null;
  const targetMs = Date.parse(`${startDate}T08:30:00Z`);
  if (Number.isNaN(targetMs)) return null;
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return {expired: true, days: 0, hours: 0, minutes: 0, seconds: 0};
  }
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  const seconds = Math.floor((diff % 60000) / 1000);
  return {expired: false, days, hours, minutes, seconds};
}

function formatDateLabel(raw?: string): string {
  if (!raw) return 'Date unavailable';
  const clean = raw.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return raw;
  const d = new Date(`${clean}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return clean;
  return d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
}

export const ResultsCheckerModule: React.FC<ResultsCheckerModuleProps> = ({
  user = null,
  initialExamTab = 'bece',
  onNavigateSection,
  onNotificationsChanged,
}) => {
  const [activeExam, setActiveExam] = useState<'bece' | 'wassce'>(initialExamTab);
  const [subTab, setSubTab] = useState<ExamSubTab>('overview');

  const [schedules, setSchedules] = useState<ExamScheduleRecord[]>([]);
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [announcements, setAnnouncements] = useState<PlatformAnnouncement[]>([]);
  const [regionalOffices, setRegionalOffices] = useState<ExamRegionalOffice[]>([]);
  const [practiceQuestions, setPracticeQuestions] = useState<ExamPracticeQuestion[]>([]);
  const [examSettings, setExamSettings] = useState({
    waec_direct_url: 'https://ghana.waecdirect.org',
    waec_eresults_url: 'https://eresults.waecgh.org',
    waec_portal_url: 'https://www.waecgh.org',
    cssps_portal_url: 'https://www.cssps.gov.gh',
    exam_guidance_notice: '',
    bece_guidance_note: '',
    wassce_guidance_note: '',
  });
  const [loadingSupport, setLoadingSupport] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Revision library search & multi-axis filters
  const [revQuery, setRevQuery] = useState('');
  const [revExamScope, setRevExamScope] = useState<'Active' | 'All' | 'BECE' | 'WASSCE'>('Active');
  const [revSubject, setRevSubject] = useState('All');
  const [revLevel, setRevLevel] = useState('All');
  const [revYear, setRevYear] = useState('All');
  const [revFormat, setRevFormat] = useState<'All' | 'PDF' | 'Article' | 'Video Link' | 'External Resource'>('All');
  const [revOnlyMarkingGuide, setRevOnlyMarkingGuide] = useState(false);
  const [revSavedOnly, setRevSavedOnly] = useState(false);

  // Modal state
  const [activeResource, setActiveResource] = useState<LearningResource | null>(null);
  const [modalTab, setModalTab] = useState<'main' | 'answer_guide'>('main');
  const [previewMode, setPreviewMode] = useState<'pdf' | 'reader'>('pdf');

  // Timetables view scope
  const [scheduleScope, setScheduleScope] = useState<'active' | 'all'>('active');

  // Regional WAEC office search
  const [officeQuery, setOfficeQuery] = useState('');

  // Practice exercise state
  const [practiceSubject, setPracticeSubject] = useState('All');
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [checkedQuestions, setCheckedQuestions] = useState<Record<string, boolean>>({});

  // Study plan state
  const [planMode, setPlanMode] = useState<'4-week' | '8-week'>('4-week');
  const [completedTasks, setCompletedTasks] = useState<string[]>(() => {
    try {
      const saved = window.localStorage.getItem(STUDY_TASKS_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  // Saved & Recently Viewed Revision Resources + Notifications
  const [savedIds, setSavedIds] = useState<number[]>(() => {
    try {
      const saved = window.localStorage.getItem(SAVED_EXAM_LEARNING_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return Array.from(new Set(parsed.map(Number).filter((n) => Number.isInteger(n) && n > 0)));
        }
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [recentIds, setRecentIds] = useState<number[]>(() => {
    try {
      const saved = window.localStorage.getItem(RECENT_EXAM_LEARNING_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return Array.from(new Set(parsed.map(Number).filter((n) => Number.isInteger(n) && n > 0))).slice(0, 12);
        }
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [studentExamNotifications, setStudentExamNotifications] = useState<StudentExamNotification[]>([]);
  const [readNotificationKeys, setReadNotificationKeys] = useState<string[]>([]);

  useEffect(() => {
    setActiveExam(initialExamTab);
  }, [initialExamTab]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!activeResource) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveResource(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeResource]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_EXAM_LEARNING_KEY, JSON.stringify(savedIds));
    } catch {
      // ignore quota errors
    }
  }, [savedIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RECENT_EXAM_LEARNING_KEY, JSON.stringify(recentIds));
    } catch {
      // ignore quota errors
    }
  }, [recentIds]);

  const loadExamSupport = useCallback(async () => {
    setLoadingSupport(true);
    try {
      const res = await apiFetch('/api/public/exam-support');
      if (res.ok) {
        const d = await res.json();
        setSchedules(Array.isArray(d.schedules) ? d.schedules : []);
        setResources(Array.isArray(d.resources) ? d.resources : []);
        setAnnouncements(Array.isArray(d.announcements) ? d.announcements : []);
        setRegionalOffices(Array.isArray(d.regionalOffices) ? d.regionalOffices : []);
        setPracticeQuestions(Array.isArray(d.practiceQuestions) ? d.practiceQuestions : []);
        if (d.examSettings) {
          setExamSettings({
            waec_direct_url:
              sanitizeExternalUrl(d.examSettings.waec_direct_url, false, false) || 'https://ghana.waecdirect.org',
            waec_eresults_url:
              sanitizeExternalUrl(d.examSettings.waec_eresults_url, false, false) || 'https://eresults.waecgh.org',
            waec_portal_url:
              sanitizeExternalUrl(d.examSettings.waec_portal_url, false, false) || 'https://www.waecgh.org',
            cssps_portal_url:
              sanitizeExternalUrl(d.examSettings.cssps_portal_url, false, false) || 'https://www.cssps.gov.gh',
            exam_guidance_notice: String(d.examSettings.exam_guidance_notice || '').trim(),
            bece_guidance_note: String(d.examSettings.bece_guidance_note || '').trim(),
            wassce_guidance_note: String(d.examSettings.wassce_guidance_note || '').trim(),
          });
        }
      }
    } catch {
      // ignore offline transient failure
    } finally {
      setLoadingSupport(false);
    }
  }, []);

  const loadStudentExamState = useCallback(async () => {
    if (!user) {
      setStudentExamNotifications([]);
      setReadNotificationKeys([]);
      return;
    }
    try {
      const res = await authFetch('/api/public/student/exam-support/state');
      if (res.ok) {
        const d = await res.json();
        if (Array.isArray(d.savedResourceIds)) {
          setSavedIds((prev) => Array.from(new Set([...d.savedResourceIds, ...prev])));
        }
        if (Array.isArray(d.recentResourceViews) && d.recentResourceViews.length > 0) {
          const serverRecentIds = d.recentResourceViews
            .map((v: {item_id?: number}) => Number(v.item_id))
            .filter((n: number) => Number.isInteger(n) && n > 0);
          setRecentIds((prev) => Array.from(new Set([...serverRecentIds, ...prev])).slice(0, 12));
        }
        if (Array.isArray(d.completedTasks) && d.completedTasks.length > 0) {
          setCompletedTasks((prev) => Array.from(new Set([...d.completedTasks, ...prev])));
        }
        if (d.practiceResults && typeof d.practiceResults === 'object') {
          const restoredAnswers: Record<string, number> = {};
          const restoredChecked: Record<string, boolean> = {};
          for (const [qid, entry] of Object.entries(
            d.practiceResults as Record<string, {chosen: number; checked: boolean}>
          )) {
            if (typeof entry?.chosen === 'number') restoredAnswers[qid] = entry.chosen;
            if (entry?.checked) restoredChecked[qid] = true;
          }
          setSelectedAnswers((prev) => ({...restoredAnswers, ...prev}));
          setCheckedQuestions((prev) => ({...restoredChecked, ...prev}));
        }
        if (Array.isArray(d.readNotificationKeys)) {
          setReadNotificationKeys(d.readNotificationKeys);
        }
        if (Array.isArray(d.examNotifications)) {
          setStudentExamNotifications(d.examNotifications);
        }
      }
    } catch {
      // ignore transient network errors
    }
  }, [user]);

  useEffect(() => {
    loadExamSupport();
  }, [loadExamSupport]);

  useEffect(() => {
    loadStudentExamState();
  }, [loadStudentExamState]);

  const examUpper = activeExam === 'bece' ? 'BECE' : 'WASSCE';

  const activeSchedules = useMemo(
    () => schedules.filter((s) => s.exam_type === examUpper),
    [schedules, examUpper]
  );

  const visibleSchedules = useMemo(
    () => (scheduleScope === 'all' ? schedules : activeSchedules),
    [scheduleScope, schedules, activeSchedules]
  );

  const verifiedScheduleWithDate = useMemo(() => {
    return (
      activeSchedules.find(
        (s) => s.is_date_verified === 1 && /^\d{4}-\d{2}-\d{2}$/.test(s.start_date)
      ) || null
    );
  }, [activeSchedules]);

  const countdown = useMemo(() => {
    if (!verifiedScheduleWithDate) return null;
    return computeCountdown(verifiedScheduleWithDate.start_date, nowMs);
  }, [verifiedScheduleWithDate, nowMs]);

  const resourceMatchesExam = useCallback(
    (r: LearningResource, scope: 'BECE' | 'WASSCE' | 'All') => {
      if (scope === 'All') return true;
      const tag = (r.exam_type || '').toUpperCase();
      const isExamPrep = r.category === 'Examination Preparation';
      if (scope === 'BECE') {
        return tag.includes('BECE') || isExamPrep;
      }
      return tag.includes('WASSCE') || isExamPrep;
    },
    []
  );

  const effectiveExamScope: 'BECE' | 'WASSCE' | 'All' =
    revExamScope === 'Active' ? examUpper : revExamScope;

  const trackScopedResources = useMemo(() => {
    return resources.filter((r) => resourceMatchesExam(r, effectiveExamScope));
  }, [resources, resourceMatchesExam, effectiveExamScope]);

  const revisionSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const r of trackScopedResources) {
      if (r.subject) set.add(r.subject);
    }
    return Array.from(set).sort();
  }, [trackScopedResources]);

  const revisionLevels = useMemo(() => {
    const set = new Set<string>();
    for (const r of trackScopedResources) {
      const lvl = (r.education_level || r.level_tag || '').trim();
      if (lvl) set.add(lvl);
    }
    return Array.from(set).sort();
  }, [trackScopedResources]);

  const revisionYears = useMemo(() => {
    const set = new Set<string>();
    let hasGeneral = false;
    for (const r of trackScopedResources) {
      const y = (r.resource_year || '').trim();
      if (y) set.add(y);
      else hasGeneral = true;
    }
    const sorted = Array.from(set).sort((a, b) => b.localeCompare(a));
    if (hasGeneral) sorted.push('Curriculum / General');
    return sorted;
  }, [trackScopedResources]);

  const examResources = useMemo(() => {
    const q = revQuery.trim().toLowerCase();
    return trackScopedResources.filter((r) => {
      if (revSubject !== 'All' && r.subject !== revSubject) return false;
      if (revLevel !== 'All') {
        const lvl = (r.education_level || r.level_tag || '').trim();
        if (lvl !== revLevel && !(r.level_tag || '').includes(revLevel)) return false;
      }
      if (revYear !== 'All') {
        const y = (r.resource_year || '').trim();
        if (revYear === 'Curriculum / General') {
          if (y !== '') return false;
        } else if (y !== revYear) {
          return false;
        }
      }
      if (revFormat !== 'All' && r.resource_type !== revFormat) return false;
      if (revOnlyMarkingGuide) {
        const hasGuide = Boolean(
          sanitizeExternalUrl(r.answer_guide_url, false, true) || r.answer_guide_body?.trim()
        );
        if (!hasGuide) return false;
      }
      if (revSavedOnly && !savedIds.includes(r.id)) return false;
      if (q) {
        const haystack = [
          r.title,
          r.subject,
          r.category,
          r.summary,
          r.exam_type || '',
          r.education_level || '',
          r.level_tag || '',
          r.resource_year || '',
          r.source_attribution || '',
          r.copyright_owner || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    trackScopedResources,
    revSubject,
    revLevel,
    revYear,
    revFormat,
    revOnlyMarkingGuide,
    revSavedOnly,
    savedIds,
    revQuery,
  ]);

  const activeRevisionFilterCount = useMemo(() => {
    let n = 0;
    if (revExamScope !== 'Active') n++;
    if (revSubject !== 'All') n++;
    if (revLevel !== 'All') n++;
    if (revYear !== 'All') n++;
    if (revFormat !== 'All') n++;
    if (revOnlyMarkingGuide) n++;
    if (revSavedOnly) n++;
    return n;
  }, [revExamScope, revSubject, revLevel, revYear, revFormat, revOnlyMarkingGuide, revSavedOnly]);

  const resetRevisionFilters = () => {
    setRevQuery('');
    setRevExamScope('Active');
    setRevSubject('All');
    setRevLevel('All');
    setRevYear('All');
    setRevFormat('All');
    setRevOnlyMarkingGuide(false);
    setRevSavedOnly(false);
  };

  const recentResources = useMemo(() => {
    const map = new Map(resources.map((r) => [r.id, r]));
    return recentIds.map((id) => map.get(id)).filter((r): r is LearningResource => Boolean(r));
  }, [resources, recentIds]);

  const savedResources = useMemo(() => {
    const map = new Map(resources.map((r) => [r.id, r]));
    return savedIds.map((id) => map.get(id)).filter((r): r is LearningResource => Boolean(r));
  }, [resources, savedIds]);

  const trackAllCount = useMemo(
    () => resources.filter((r) => resourceMatchesExam(r, examUpper)).length,
    [resources, resourceMatchesExam, examUpper]
  );

  const toggleSaveResource = async (resourceId: number) => {
    const nextSaved = !savedIds.includes(resourceId);
    setSavedIds((prev) =>
      nextSaved ? Array.from(new Set([resourceId, ...prev])) : prev.filter((id) => id !== resourceId)
    );
    if (!user) return;
    try {
      const res = await authFetch(`/api/public/student/learning/${resourceId}/save`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({saved: nextSaved}),
      });
      if (res.ok) {
        const d = await res.json();
        if (Array.isArray(d.savedIds)) setSavedIds(d.savedIds);
      }
    } catch {
      // local state preserved
    }
  };

  const recordResourceAccess = useCallback(
    (resourceId: number, action: 'preview' | 'external') => {
      setRecentIds((prev) => [resourceId, ...prev.filter((id) => id !== resourceId)].slice(0, 12));

      apiFetch(`/api/public/learning-resources/${resourceId}/track`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({action}),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((updated) => {
          if (!updated || typeof updated.view_count !== 'number') return;
          setResources((prev) =>
            prev.map((item) =>
              item.id === resourceId
                ? {...item, view_count: updated.view_count, download_count: updated.download_count}
                : item
            )
          );
          setActiveResource((prev) =>
            prev && prev.id === resourceId
              ? {...prev, view_count: updated.view_count, download_count: updated.download_count}
              : prev
          );
        })
        .catch(() => {
          // non-blocking
        });

      if (user) {
        authFetch(`/api/public/student/learning/${resourceId}/view`, {method: 'POST'}).catch(() => {
          // non-blocking
        });
      }
    },
    [user]
  );

  const markExamNotificationsRead = async (keys: string[]) => {
    if (!user || keys.length === 0) return;
    setReadNotificationKeys((prev) => Array.from(new Set([...prev, ...keys])));
    setStudentExamNotifications((prev) =>
      prev.map((n) => (keys.includes(n.key) ? {...n, is_read: true} : n))
    );
    try {
      await authFetch('/api/public/student/notifications/read', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({keys}),
      });
      onNotificationsChanged?.();
    } catch {
      // non-blocking
    }
  };

  const unreadExamCount = useMemo(
    () => studentExamNotifications.filter((n) => !n.is_read && !readNotificationKeys.includes(n.key)).length,
    [studentExamNotifications, readNotificationKeys]
  );

  const filteredOffices = useMemo(() => {
    if (!officeQuery.trim()) return regionalOffices;
    const q = officeQuery.trim().toLowerCase();
    return regionalOffices.filter(
      (o) =>
        o.region.toLowerCase().includes(q) ||
        o.office_name.toLowerCase().includes(q) ||
        o.location.toLowerCase().includes(q)
    );
  }, [regionalOffices, officeQuery]);

  const activePracticePool = useMemo(() => {
    return practiceQuestions.filter(
      (q) =>
        q.exam_type === examUpper &&
        (practiceSubject === 'All' || q.subject === practiceSubject)
    );
  }, [practiceQuestions, examUpper, practiceSubject]);

  const practiceSubjects = useMemo(() => {
    const set = new Set(
      practiceQuestions.filter((q) => q.exam_type === examUpper).map((q) => q.subject)
    );
    return Array.from(set).sort();
  }, [practiceQuestions, examUpper]);

  const practiceScore = useMemo(() => {
    let checkedCount = 0;
    let correctCount = 0;
    for (const q of activePracticePool) {
      if (checkedQuestions[q.id]) {
        checkedCount++;
        if (selectedAnswers[q.id] === q.correct_index) correctCount++;
      }
    }
    return {checkedCount, correctCount};
  }, [activePracticePool, checkedQuestions, selectedAnswers]);

  const syncExamProgress = useCallback(
    (nextTasks: string[], nextAnswers: Record<string, number>, nextChecked: Record<string, boolean>) => {
      if (!user) return;
      const practiceResults: Record<string, {chosen: number; checked: boolean}> = {};
      for (const [qid, chosen] of Object.entries(nextAnswers)) {
        practiceResults[qid] = {chosen, checked: Boolean(nextChecked[qid])};
      }
      authFetch('/api/public/student/exam-support/progress', {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({completedTasks: nextTasks, practiceResults}),
      }).catch(() => {
        // non-blocking
      });
    },
    [user]
  );

  const studyPlan = useMemo(() => buildStudyPlan(examUpper, planMode), [examUpper, planMode]);

  const studyPlanStats = useMemo(() => {
    let total = 0;
    let done = 0;
    for (const block of studyPlan) {
      block.tasks.forEach((_, idx) => {
        total++;
        if (completedTasks.includes(`${block.id}-${idx}`)) done++;
      });
    }
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return {total, done, pct};
  }, [studyPlan, completedTasks]);

  const toggleStudyTask = (taskKey: string) => {
    setCompletedTasks((prev) => {
      const next = prev.includes(taskKey) ? prev.filter((k) => k !== taskKey) : [...prev, taskKey];
      try {
        window.localStorage.setItem(STUDY_TASKS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      syncExamProgress(next, selectedAnswers, checkedQuestions);
      return next;
    });
  };

  const handleCheckPracticeQuestion = (qId: string) => {
    setCheckedQuestions((prev) => {
      const nextChecked = {...prev, [qId]: true};
      syncExamProgress(completedTasks, selectedAnswers, nextChecked);
      return nextChecked;
    });
  };

  const handleResetPractice = () => {
    setSelectedAnswers({});
    setCheckedQuestions({});
    syncExamProgress(completedTasks, {}, {});
  };

  const downloadStudyPlanPdf = async () => {
    const {jsPDF} = await import('jspdf');
    const doc = new jsPDF({unit: 'pt', format: 'a4'});
    const margin = 40;
    const maxWidth = 515;
    let y = 46;

    const addWrapped = (text: string, fontSize = 10, bold = false, gap = 14) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      const lines = doc.splitTextToSize(text, maxWidth) as string[];
      for (const line of lines) {
        if (y > 780) {
          doc.addPage();
          y = 46;
        }
        doc.text(line, margin, y);
        y += gap;
      }
    };

    doc.setTextColor(11, 11, 96);
    addWrapped(`EduTrust Ghana — ${examUpper} ${planMode.toUpperCase()} Revision Study Plan`, 15, true, 20);
    doc.setTextColor(66, 66, 72);
    addWrapped(
      'Independent EduTrust Preparation Guidance (always verify official timetables and sitting dates directly at www.waecgh.org).',
      9,
      false,
      14
    );
    y += 6;

    for (const block of studyPlan) {
      doc.setTextColor(11, 11, 96);
      addWrapped(`${block.weekLabel} (${block.focus})`, 11, true, 16);
      doc.setTextColor(30, 30, 35);
      block.tasks.forEach((task, idx) => {
        const taskKey = `${block.id}-${idx}`;
        const done = completedTasks.includes(taskKey);
        addWrapped(`${done ? '[x]' : '[ ]'} ${task}`, 10, false, 14);
      });
      y += 6;
    }

    void saveJsPdfDocument(doc, `EduTrust-${examUpper}-${planMode}-Study-Plan.pdf`);
  };

  useEffect(() => {
    if (!activeResource) return;
    return pushBackInterceptor(() => {
      setActiveResource(null);
      return true;
    });
  }, [activeResource]);

  const openResourceModal = (
    resource: LearningResource,
    tab: 'main' | 'answer_guide' = 'main'
  ) => {
    const hasGuide = Boolean(
      sanitizeExternalUrl(resource.answer_guide_url, false, true) || resource.answer_guide_body?.trim()
    );
    const chosenTab = tab === 'answer_guide' && hasGuide ? 'answer_guide' : 'main';
    setActiveResource(resource);
    setModalTab(chosenTab);
    setPreviewMode(
      resource.resource_type === 'PDF'
        ? 'pdf'
        : resource.content_body?.trim()
          ? 'reader'
          : 'pdf'
    );
    recordResourceAccess(resource.id, 'preview');
  };

  const subTabs: Array<{id: ExamSubTab; label: string; badge?: string}> = [
    {id: 'overview', label: 'Overview & Hub'},
    {id: 'revision', label: `Revision & Past Questions`, badge: String(trackAllCount)},
    {
      id: 'timetables',
      label: 'Timetables & Notices',
      badge: announcements.length > 0 ? String(announcements.length) : undefined,
    },
    {id: 'results', label: 'Results Checking & Enquiries'},
    {id: 'rules', label: 'Rules & Registration'},
    {id: 'practice', label: 'Practice Exercises'},
    {id: 'study-plan', label: `Study Plan (${studyPlanStats.pct}%)`},
  ];

  const activeHasGuide = Boolean(
    activeResource &&
      (sanitizeExternalUrl(activeResource.answer_guide_url, false, true) ||
        activeResource.answer_guide_body?.trim())
  );

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* HERO BANNER — EduTrust Deep Blue, Crisp White, Golden Yellow & Subtle Ghana Green */}
      <section className="relative overflow-hidden rounded-2xl border border-[#0B0B60] bg-gradient-to-br from-[#070B45] via-[#0B0B60] to-[#2B40B6] p-5 sm:p-8 text-white shadow-sm">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold uppercase tracking-wider text-[#F2D06B]">
              <span>BECE &amp; WASSCE Examination Support Centre</span>
              <span className="text-white/40">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" /> Official WAEC Guidance &amp; Authorised Study Hub
              </span>
            </div>

            <h1
              className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight"
              style={{textWrap: 'balance'}}
            >
              Prepare with Confidence. Achieve Your Best.
            </h1>

            <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-white/90">
              Your complete Ghana candidate support hub for BECE and WASSCE preparation, syllabus-aligned past questions and PDF study notes, verified WAEC timetables, CSSPS and tertiary admission guidance, and safe official results checking.
            </p>

            {/* Primary Actions & Track Switcher */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setSubTab('revision')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-sm font-bold text-[#070B45] shadow-sm hover:bg-[#F2D06B] transition-colors cursor-pointer"
              >
                <BookOpen className="h-4 w-4" />
                <span>Explore {examUpper} Revision Library</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('results')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-400/50 bg-[#15803D]/90 px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] transition-colors cursor-pointer"
              >
                <ExternalLink className="h-4 w-4" />
                <span>Official {examUpper} Results Guide</span>
              </button>

              <div
                role="tablist"
                aria-label="Select examination track"
                className="inline-flex rounded-xl bg-white/15 p-1 backdrop-blur-sm"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeExam === 'bece'}
                  onClick={() => {
                    setActiveExam('bece');
                    setRevSubject('All');
                    setRevLevel('All');
                    setPracticeSubject('All');
                  }}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    activeExam === 'bece'
                      ? 'bg-white text-[#070B45] shadow-sm'
                      : 'text-white/90 hover:bg-white/10'
                  }`}
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  <span>BECE Track</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeExam === 'wassce'}
                  onClick={() => {
                    setActiveExam('wassce');
                    setRevSubject('All');
                    setRevLevel('All');
                    setPracticeSubject('All');
                  }}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    activeExam === 'wassce'
                      ? 'bg-white text-[#070B45] shadow-sm'
                      : 'text-white/90 hover:bg-white/10'
                  }`}
                >
                  <FileCheck2 className="h-3.5 w-3.5" />
                  <span>WASSCE Track</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Summary Panel: Countdown + Genuine Counts */}
          <div className="lg:col-span-4 space-y-3">
            <div className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#F2D06B]">
                  <Clock className="h-4 w-4 shrink-0" />
                  {examUpper} Countdown
                </span>
                <span className="rounded border border-white/25 bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white">
                  {verifiedScheduleWithDate ? 'Verified Official Date' : 'Awaiting WAEC Release'}
                </span>
              </div>

              {verifiedScheduleWithDate && countdown ? (
                countdown.expired ? (
                  <p className="text-xs leading-relaxed text-white/90">
                    Verified sitting window started ({verifiedScheduleWithDate.start_date}). Confirm paper times on WAEC’s official timetable.
                  </p>
                ) : (
                  <div>
                    <div className="grid grid-cols-4 gap-1.5 text-center">
                      {[
                        {v: countdown.days, l: 'Days'},
                        {v: countdown.hours, l: 'Hrs'},
                        {v: countdown.minutes, l: 'Min'},
                        {v: countdown.seconds, l: 'Sec'},
                      ].map((unit) => (
                        <div key={unit.l} className="rounded-lg bg-white/15 py-1.5">
                          <div className="font-mono text-base font-bold text-[#F2D06B] tabular-nums">
                            {String(unit.v).padStart(2, '0')}
                          </div>
                          <div className="text-[10px] text-white/80">{unit.l}</div>
                        </div>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[11px] text-white/85">
                      {verifiedScheduleWithDate.sitting_label} · Starts {verifiedScheduleWithDate.start_date}
                    </p>
                  </div>
                )
              ) : (
                <p className="text-xs leading-relaxed text-white/85">
                  Official {examUpper} countdown activates automatically once WAEC Ghana publishes confirmed sitting dates.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {[
                {label: `${examUpper} Resources`, value: trackAllCount},
                {label: 'Official Schedules', value: activeSchedules.length},
                {label: 'WAEC Offices', value: regionalOffices.length},
                {label: 'Saved Materials', value: savedIds.length},
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
                  <div className="font-display text-xl font-bold text-white tabular-nums">{stat.value}</div>
                  <div className="text-[11px] text-white/80">{stat.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECURITY & INDEPENDENCE STRIP + SUB-TABS */}
      <div className="rounded-2xl border border-[#E0E0E1] bg-white p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="flex items-start gap-3 rounded-xl border border-[#D4AF37]/60 bg-[#0B0B60] p-3.5 text-white">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#F2D06B]" />
            <div className="text-xs leading-relaxed">
              <strong className="text-[#F2D06B]">Strict WAEC PIN &amp; Credential Protection: </strong>
              EduTrust Ghana <strong>never requests, collects, or stores</strong> WAEC voucher PINs, serial numbers, index numbers, or passwords, and never imitates WAEC’s results portal.
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
            <div className="text-xs leading-relaxed">
              <strong>Independent Guidance Notice: </strong>
              {examSettings.exam_guidance_notice ||
                'EduTrust Ghana is an independent educational support platform separate from WAEC, GES, and CSSPS. Official timetables, rules, and portals are attributed directly to their issuing authorities.'}
              {activeExam === 'bece' && examSettings.bece_guidance_note && (
                <span className="block mt-1 font-medium">
                  <strong>BECE Update:</strong> {examSettings.bece_guidance_note}
                </span>
              )}
              {activeExam === 'wassce' && examSettings.wassce_guidance_note && (
                <span className="block mt-1 font-medium">
                  <strong>WASSCE Update:</strong> {examSettings.wassce_guidance_note}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Sub-Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Exam Support Centre Sections"
          className="flex flex-wrap gap-2 border-t border-[#E0E0E1] pt-3"
        >
          {subTabs.map((t) => {
            const Icon =
              t.id === 'overview'
                ? LayoutDashboard
                : t.id === 'revision'
                  ? BookOpen
                  : t.id === 'timetables'
                    ? CalendarClock
                    : t.id === 'results'
                      ? ExternalLink
                      : t.id === 'rules'
                        ? ShieldCheck
                        : t.id === 'practice'
                          ? Sparkles
                          : ClipboardList;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={subTab === t.id}
                onClick={() => setSubTab(t.id)}
                className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  subTab === t.id
                    ? 'bg-[#0B0B60] text-white shadow-sm'
                    : 'border border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6] hover:bg-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{t.label}</span>
                {t.badge && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                      subTab === t.id ? 'bg-white/20 text-white' : 'bg-[#2B40B6]/10 text-[#0B0B60]'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ============================================================
          TAB 0: OVERVIEW & HUB (MAIN DASHBOARD)
         ============================================================ */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          {/* Student Progress, Saved Materials & Unread Examination Notifications */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Study Progress & Quick Access */}
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 lg:col-span-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ClipboardList className="h-5 w-5 text-[#2B40B6]" />
                  <h2 className="font-display text-base font-bold text-[#151515]">
                    Your {examUpper} Preparation Tracker
                  </h2>
                </div>
                <span className="font-mono text-sm font-bold text-[#15803D] tabular-nums">
                  {studyPlanStats.pct}%
                </span>
              </div>

              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E0E0E1]">
                <div
                  className="h-full rounded-full bg-[#15803D] transition-all"
                  style={{width: `${studyPlanStats.pct}%`}}
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-2.5">
                  <div className="font-mono text-base font-bold text-[#0B0B60] tabular-nums">
                    {studyPlanStats.done}/{studyPlanStats.total}
                  </div>
                  <div className="text-[11px] text-[#5A5A62]">Study Tasks</div>
                </div>
                <div className="rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-2.5">
                  <div className="font-mono text-base font-bold text-[#0B0B60] tabular-nums">
                    {savedIds.length}
                  </div>
                  <div className="text-[11px] text-[#5A5A62]">Saved Items</div>
                </div>
                <div className="rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-2.5">
                  <div className="font-mono text-base font-bold text-[#0B0B60] tabular-nums">
                    {recentResources.length}
                  </div>
                  <div className="text-[11px] text-[#5A5A62]">Recent Views</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSubTab('study-plan')}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0B0B60] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6] cursor-pointer"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  <span>Open Study Plan</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('practice')}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-3.5 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6]/5 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Practice Questions</span>
                </button>
              </div>
              {!user && (
                <p className="text-[11px] text-[#5A5A62]">
                  Saved materials and study progress are saved on this device. Sign in to sync across devices and receive official examination alerts.
                </p>
              )}
            </div>

            {/* Official Examination Announcements & Notifications */}
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bell className="h-5 w-5 text-[#2B40B6]" />
                  <h2 className="font-display text-base font-bold text-[#151515]">
                    Official Examination Announcements &amp; Updates
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  {user && unreadExamCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        markExamNotificationsRead(
                          studentExamNotifications
                            .filter((n) => !n.is_read)
                            .map((n) => n.key)
                        )
                      }
                      className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                    >
                      Mark {unreadExamCount} Read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSubTab('timetables')}
                    className="text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                  >
                    Timetables &amp; Notices →
                  </button>
                </div>
              </div>

              {announcements.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E0E0E1] bg-[#F5F7FB] p-4 text-xs text-[#424248]">
                  No official examination announcements published right now. Verified BECE/WASSCE dates and advisories are confirmed directly at{' '}
                  <a
                    href={examSettings.waec_portal_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#2B40B6] underline"
                  >
                    www.waecgh.org
                  </a>
                  .
                </div>
              ) : (
                <div className="space-y-2.5">
                  {announcements.slice(0, 3).map((ann) => {
                    const safeUrl = sanitizeExternalUrl(ann.external_url, false, false);
                    const notifKey = `exam_notice_ann_${ann.id}`;
                    const isRead = !user || readNotificationKeys.includes(notifKey);
                    return (
                      <div
                        key={ann.id}
                        className={`rounded-xl border p-3.5 space-y-1.5 ${
                          !isRead
                            ? 'border-[#D4AF37] bg-amber-50/40'
                            : 'border-[#E0E0E1] bg-[#F5F7FB]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-[#0B0B60]">{ann.title}</h3>
                          <span className="font-mono text-[11px] text-[#5A5A62]">
                            Published {formatDateLabel(ann.published_at)}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-[#424248]">{ann.summary}</p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                          <span className="font-medium text-[#15803D]">
                            Issuing Authority: {ann.source_attribution || 'EduTrust Ghana Editorial Notice'}
                          </span>
                          <div className="flex items-center gap-2">
                            {safeUrl && (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-[#2B40B6] hover:underline"
                              >
                                <span>{ann.action_label || 'Official Source'}</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                            {user && !isRead && (
                              <button
                                type="button"
                                onClick={() => markExamNotificationsRead([notifKey])}
                                className="font-semibold text-[#0B0B60] hover:underline cursor-pointer"
                              >
                                Dismiss
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* BECE Support vs WASSCE Support Pathways */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* BECE SUPPORT CARD */}
            <div
              className={`rounded-2xl border bg-white p-5 sm:p-6 space-y-4 ${
                activeExam === 'bece' ? 'border-[#2B40B6] shadow-sm' : 'border-[#E0E0E1]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0B0B60] text-[#F2D06B]">
                    <ClipboardCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#2B40B6]">
                      JHS 3 &amp; Private Candidates
                    </span>
                    <h2 className="font-display text-xl font-bold text-[#151515]">BECE Support Pathway</h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveExam('bece');
                    setSubTab('revision');
                  }}
                  className="rounded-lg border border-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                >
                  Open BECE Prep
                </button>
              </div>

              <p className="text-xs leading-relaxed text-[#424248]">
                Prepare systematically for BECE subjects, understand WAEC examination rules, select Senior High or TVET schools wisely, and navigate CSSPS placement cleanly.
              </p>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveExam('bece');
                    setSubTab('revision');
                  }}
                  className="flex items-center justify-between rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-3 text-left text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                >
                  <span>BECE Past Questions &amp; Notes</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#2B40B6] shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection?.('tools')}
                  className="flex items-center justify-between rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-3 text-left text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                >
                  <span>BECE School Selection Checker</span>
                  <Compass className="h-3.5 w-3.5 text-[#2B40B6] shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection?.('schools-shs')}
                  className="flex items-center justify-between rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-3 text-left text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                >
                  <span>Explore SHS, STEM &amp; TVET</span>
                  <School className="h-3.5 w-3.5 text-[#2B40B6] shrink-0" />
                </button>
                <a
                  href={examSettings.cssps_portal_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-left text-xs font-semibold text-[#15803D] hover:border-[#15803D]"
                >
                  <span>CSSPS Placement Portal</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              </div>
            </div>

            {/* WASSCE SUPPORT CARD */}
            <div
              className={`rounded-2xl border bg-white p-5 sm:p-6 space-y-4 ${
                activeExam === 'wassce' ? 'border-[#2B40B6] shadow-sm' : 'border-[#E0E0E1]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#15803D] text-white">
                    <GraduationCap className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#15803D]">
                      SHS 3 &amp; Private Candidates
                    </span>
                    <h2 className="font-display text-xl font-bold text-[#151515]">WASSCE Support Pathway</h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveExam('wassce');
                    setSubTab('revision');
                  }}
                  className="rounded-lg border border-[#15803D] px-3 py-1.5 text-xs font-semibold text-[#15803D] hover:bg-[#15803D] hover:text-white cursor-pointer"
                >
                  Open WASSCE Prep
                </button>
              </div>

              <p className="text-xs leading-relaxed text-[#424248]">
                Master WASSCE Core and Elective revision materials, check official results safely, interpret A1–F9 credit tiers, and plan university, Technical University, TVET, or scholarship applications.
              </p>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveExam('wassce');
                    setSubTab('revision');
                  }}
                  className="flex items-center justify-between rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-3 text-left text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                >
                  <span>WASSCE Past Questions &amp; PDFs</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#2B40B6] shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection?.('prospectus')}
                  className="flex items-center justify-between rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-3 text-left text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                >
                  <span>University &amp; Tertiary Admissions</span>
                  <ClipboardList className="h-3.5 w-3.5 text-[#2B40B6] shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection?.('schools-tu')}
                  className="flex items-center justify-between rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-3 text-left text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                >
                  <span>Technical Universities &amp; Colleges</span>
                  <Building2 className="h-3.5 w-3.5 text-[#2B40B6] shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection?.('opportunities')}
                  className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-3 text-left text-xs font-semibold text-[#0B0B60] hover:border-[#D4AF37] cursor-pointer"
                >
                  <span>Scholarships &amp; Bursaries</span>
                  <Trophy className="h-3.5 w-3.5 text-[#B45309] shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Saved & Recently Viewed Quick Access */}
          {(savedResources.length > 0 || recentResources.length > 0) && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {savedResources.length > 0 && (
                <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bookmark className="h-4 w-4 text-[#D4AF37]" />
                      <h3 className="font-display text-base font-bold text-[#151515]">
                        Saved Revision Materials ({savedResources.length})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setRevSavedOnly(true);
                        setRevExamScope('All');
                        setSubTab('revision');
                      }}
                      className="text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                    >
                      View All Saved →
                    </button>
                  </div>
                  <div className="space-y-2">
                    {savedResources.slice(0, 3).map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-3"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-[#151515]">{r.title}</div>
                          <div className="text-[11px] text-[#5A5A62]">
                            {r.exam_type || 'General'} · {r.subject} · {r.resource_type}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openResourceModal(r, 'main')}
                          className="shrink-0 rounded-lg bg-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                        >
                          Open
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {recentResources.length > 0 && (
                <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <History className="h-4 w-4 text-[#2B40B6]" />
                      <h3 className="font-display text-base font-bold text-[#151515]">
                        Recently Viewed Resources ({recentResources.length})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSubTab('revision')}
                      className="text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                    >
                      Browse Library →
                    </button>
                  </div>
                  <div className="space-y-2">
                    {recentResources.slice(0, 3).map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-3"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-[#151515]">{r.title}</div>
                          <div className="text-[11px] text-[#5A5A62]">
                            {r.exam_type || 'General'} · {r.subject} · {r.resource_type}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openResourceModal(r, 'main')}
                          className="shrink-0 rounded-lg border border-[#2B40B6] bg-white px-3 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6]/5 cursor-pointer"
                        >
                          Resume
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Quick Channels Bar */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-[#151515]">
              Official WAEC &amp; GES Direct Links (External Portals)
            </h2>
            <div className="flex flex-wrap gap-2.5">
              <a
                href={examSettings.waec_direct_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>WAECDIRECT Results</span>
              </a>
              <a
                href={examSettings.waec_eresults_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-4 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6]/5"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>WAEC Ghana e-Results</span>
              </a>
              <a
                href={examSettings.waec_portal_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] px-4 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6]"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#2B40B6]" />
                <span>WAEC Official Portal</span>
              </a>
              <a
                href={examSettings.cssps_portal_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-[#15803D] hover:bg-emerald-100"
              >
                <School className="h-3.5 w-3.5" />
                <span>CSSPS School Placement</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 1: SUBJECT REVISION, PAST QUESTIONS & LIBRARY
         ============================================================ */}
      {subTab === 'revision' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                  Authorised &amp; Original Open Learning · NaCCA / WAEC Syllabus Aligned
                </p>
                <h2 className="mt-1 font-display text-xl font-bold text-[#151515]">
                  {effectiveExamScope === 'All' ? 'BECE & WASSCE' : effectiveExamScope} Revision Materials &amp; Past Questions
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[#424248]">
                  Filter by examination type, subject, education level, year, or format. Preview authorised PDFs inline, download study sheets, watch curated educational videos, and bookmark materials.
                </p>
              </div>
              {onNavigateSection && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('learning-centre')}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-3.5 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6]/5 self-start sm:self-auto shrink-0 cursor-pointer"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Full 11-Category Learning Centre</span>
                </button>
              )}
            </div>

            {/* Search & Reset Bar */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#5A5A62]" />
                <input
                  type="text"
                  value={revQuery}
                  onChange={(e) => setRevQuery(e.target.value)}
                  placeholder="Search past questions, study notes, subjects, or topics..."
                  aria-label="Search examination revision materials"
                  className="w-full min-h-[44px] rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] pl-10 pr-24 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:bg-white focus:outline-none"
                />
                {revQuery && (
                  <button
                    type="button"
                    onClick={() => setRevQuery('')}
                    className="absolute right-2.5 top-2 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6]/10 cursor-pointer"
                  >
                    Clear Search
                  </button>
                )}
              </div>
              {(revQuery || activeRevisionFilterCount > 0) && (
                <button
                  type="button"
                  onClick={resetRevisionFilters}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E0E0E1] bg-white px-4 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#2B40B6]" />
                  <span>Reset Filters</span>
                </button>
              )}
            </div>

            {/* 5-Axis Filter Controls */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-3.5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#424248]">
                  Examination Type
                </label>
                <select
                  aria-label="Filter by examination type"
                  value={revExamScope}
                  onChange={(e) => {
                    setRevExamScope(e.target.value as 'Active' | 'All' | 'BECE' | 'WASSCE');
                    setRevSubject('All');
                    setRevLevel('All');
                    setRevYear('All');
                  }}
                  className="w-full min-h-[40px] rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Active">Current Track ({examUpper})</option>
                  <option value="BECE">BECE Only</option>
                  <option value="WASSCE">WASSCE Only</option>
                  <option value="All">All Exam Types</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#424248]">
                  Subject
                </label>
                <select
                  aria-label="Filter by subject"
                  value={revSubject}
                  onChange={(e) => setRevSubject(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">All Subjects ({revisionSubjects.length})</option>
                  {revisionSubjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#424248]">
                  Education Level
                </label>
                <select
                  aria-label="Filter by education level"
                  value={revLevel}
                  onChange={(e) => setRevLevel(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">All Levels ({revisionLevels.length})</option>
                  {revisionLevels.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#424248]">
                  Year / Sitting
                </label>
                <select
                  aria-label="Filter by resource year"
                  value={revYear}
                  onChange={(e) => setRevYear(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">All Years</option>
                  {revisionYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#424248]">
                  Resource Format
                </label>
                <select
                  aria-label="Filter by resource format"
                  value={revFormat}
                  onChange={(e) =>
                    setRevFormat(
                      e.target.value as 'All' | 'PDF' | 'Article' | 'Video Link' | 'External Resource'
                    )
                  }
                  className="w-full min-h-[40px] rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">All Formats</option>
                  <option value="PDF">PDF Documents</option>
                  <option value="Article">Study Guides / Notes</option>
                  <option value="Video Link">Video Links</option>
                  <option value="External Resource">Official External Links</option>
                </select>
              </div>
            </div>

            {/* Quick Checkboxes & Summary Count */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-2 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 font-medium text-[#151515] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={revOnlyMarkingGuide}
                    onChange={(e) => setRevOnlyMarkingGuide(e.target.checked)}
                  />
                  <span>With Marking Scheme Only</span>
                </label>
                <label className="inline-flex items-center gap-2 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 font-medium text-[#151515] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={revSavedOnly}
                    onChange={(e) => setRevSavedOnly(e.target.checked)}
                  />
                  <span>Saved Only ({savedIds.length})</span>
                </label>
              </div>
              <span className="text-xs font-medium text-[#5A5A62] tabular-nums">
                Showing {examResources.length} of {trackScopedResources.length} authorised resources
              </span>
            </div>

            {/* Recently Viewed Strip inside Revision Library */}
            {recentResources.length > 0 && (
              <div className="rounded-xl border border-[#2B40B6]/20 bg-[#F5F7FB] p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B0B60]">
                  <History className="h-3.5 w-3.5 text-[#2B40B6]" />
                  <span>Recently Viewed Materials</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentResources.slice(0, 4).map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => openResourceModal(rec, 'main')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs font-medium text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                    >
                      <span className="max-w-[220px] truncate">{rec.title}</span>
                      <ArrowRight className="h-3 w-3 text-[#2B40B6] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Resources Grid */}
            {loadingSupport ? (
              <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-6 text-center text-xs text-[#424248]">
                Loading verified BECE &amp; WASSCE revision materials...
              </div>
            ) : examResources.length === 0 ? (
              <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-6 text-center space-y-3">
                <p className="text-xs text-[#424248]">
                  No revision materials matched your current filters.
                </p>
                <button
                  type="button"
                  onClick={resetRevisionFilters}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset All Filters</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {examResources.map((r) => {
                  const hasPdf = Boolean(
                    sanitizeExternalUrl(r.file_url, false, true) || r.content_body?.trim()
                  );
                  const hasGuide = Boolean(
                    sanitizeExternalUrl(r.answer_guide_url, false, true) || r.answer_guide_body?.trim()
                  );
                  const safeExt = sanitizeExternalUrl(r.external_url, false, false);
                  const isSaved = savedIds.includes(r.id);

                  return (
                    <article
                      key={r.id}
                      className="flex flex-col justify-between rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-3 hover:border-[#2B40B6]/50 transition-colors"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-[#0B0B60] px-2 py-0.5 text-[10px] font-semibold text-white">
                              {r.subject}
                            </span>
                            <span className="rounded border border-[#E0E0E1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#2B40B6]">
                              {r.category === 'Past Questions' ? `Past Practice · ${r.resource_type}` : r.resource_type}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleSaveResource(r.id)}
                            aria-label={isSaved ? 'Remove from saved materials' : 'Save revision material'}
                            className={`rounded-lg border p-1.5 transition-colors cursor-pointer shrink-0 ${
                              isSaved
                                ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#0B0B60]'
                                : 'border-[#E0E0E1] bg-white text-[#5A5A62] hover:border-[#2B40B6]'
                            }`}
                          >
                            <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} />
                          </button>
                        </div>

                        <h3 className="font-display text-sm font-bold text-[#151515] leading-snug">
                          {r.title}
                        </h3>

                        <p className="text-[11px] font-medium text-[#5A5A62]">
                          {r.exam_type || 'General'} · {r.education_level || r.level_tag}
                          {r.resource_year ? ` · ${r.resource_year}` : ''}
                          {hasGuide ? ' · Includes Marking Scheme' : ''}
                        </p>

                        <p className="text-xs leading-relaxed text-[#424248]">{r.summary}</p>

                        <p className="text-[11px] text-[#5A5A62]">
                          Authorised Source: {r.source_attribution || r.copyright_owner}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E0E0E1]">
                        {hasPdf && (
                          <>
                            <button
                              type="button"
                              onClick={() => openResourceModal(r, 'main')}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>Preview</span>
                            </button>
                            <a
                              href={apiUrl(`/api/public/learning-resources/${r.id}/file?target=main&disposition=attachment`)}
                              onClick={() => recordResourceAccess(r.id, 'preview')}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#151515] hover:border-[#2B40B6]"
                            >
                              <FileDown className="h-3.5 w-3.5 text-[#2B40B6]" />
                              <span>Download PDF</span>
                            </a>
                          </>
                        )}
                        {hasGuide && (
                          <button
                            type="button"
                            onClick={() => openResourceModal(r, 'answer_guide')}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Marking Guide</span>
                          </button>
                        )}
                        {safeExt && (
                          <a
                            href={safeExt}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => recordResourceAccess(r.id, 'external')}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#2B40B6] bg-white px-3 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6]/5"
                          >
                            {r.resource_type === 'Video Link' ? (
                              <PlayCircle className="h-3.5 w-3.5" />
                            ) : (
                              <ExternalLink className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {r.resource_type === 'Video Link' ? 'Watch Video' : 'Open Link'}
                            </span>
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 2: OFFICIAL TIMETABLES, COUNTDOWN & ANNOUNCEMENTS
         ============================================================ */}
      {subTab === 'timetables' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                  Official WAEC Schedule Tracker · Verified Publication Records
                </p>
                <h2 className="mt-1 font-display text-xl font-bold text-[#151515]">
                  {scheduleScope === 'all' ? 'BECE & WASSCE' : examUpper} Examination Timetables &amp; Dates
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[#424248]">
                  Timetables and sitting dates are published strictly after official WAEC Ghana confirmation, clearly showing issuing authority and publication date.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex rounded-lg bg-[#E0E0E1] p-1">
                  <button
                    type="button"
                    onClick={() => setScheduleScope('active')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      scheduleScope === 'active' ? 'bg-[#0B0B60] text-white' : 'text-[#151515]'
                    }`}
                  >
                    {examUpper} Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setScheduleScope('all')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      scheduleScope === 'all' ? 'bg-[#0B0B60] text-white' : 'text-[#151515]'
                    }`}
                  >
                    All Tracks
                  </button>
                </div>
                <a
                  href={examSettings.waec_portal_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>WAEC Official Website</span>
                </a>
              </div>
            </div>

            {loadingSupport ? (
              <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-6 text-xs text-[#424248]">
                Loading official timetable trackers...
              </div>
            ) : visibleSchedules.length === 0 ? (
              <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-6 text-xs text-[#424248]">
                No timetable trackers published yet. Visit{' '}
                <a
                  href={examSettings.waec_portal_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#2B40B6] underline"
                >
                  www.waecgh.org
                </a>{' '}
                for official WAEC updates.
              </div>
            ) : (
              <div className="space-y-4">
                {visibleSchedules.map((sched) => {
                  const safePdf = sanitizeExternalUrl(sched.timetable_pdf_url, false, true);
                  const safeSource =
                    sanitizeExternalUrl(sched.official_source_url, false, false) ||
                    'https://www.waecgh.org';
                  const schedCountdown =
                    sched.is_date_verified === 1 && /^\d{4}-\d{2}-\d{2}$/.test(sched.start_date)
                      ? computeCountdown(sched.start_date, nowMs)
                      : null;
                  const authority = sched.issuing_authority || 'WAEC Ghana';
                  const pubDate = sched.published_at || sched.updated_at?.slice(0, 10) || '';

                  return (
                    <div
                      key={sched.id}
                      className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-5 space-y-4"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-[#0B0B60] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                              {sched.exam_type} · {sched.candidate_category} Candidates
                            </span>
                            <span
                              className={`rounded px-2.5 py-0.5 text-[11px] font-semibold ${
                                sched.is_date_verified === 1
                                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border border-amber-300 bg-amber-50 text-amber-900'
                              }`}
                            >
                              {sched.timetable_status}
                            </span>
                          </div>

                          <h3 className="font-display text-lg font-bold text-[#151515]">
                            {sched.sitting_label} ({sched.academic_year})
                          </h3>

                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#424248]">
                            <span>
                              <strong className="text-[#0B0B60]">Issuing Authority:</strong> {authority}
                            </span>
                            <span>
                              <strong className="text-[#0B0B60]">Published:</strong>{' '}
                              {formatDateLabel(pubDate)}
                            </span>
                          </div>

                          <p className="text-xs text-[#424248]">
                            <strong>Registration Window:</strong>{' '}
                            {sched.registration_window || 'Confirm directly on www.waecgh.org'}
                          </p>

                          {sched.start_date && sched.is_date_verified === 1 && (
                            <p className="text-xs font-semibold text-[#15803D]">
                              Verified Examination Window: {sched.start_date}
                              {sched.end_date ? ` to ${sched.end_date}` : ''}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2 shrink-0">
                          {safePdf && (
                            <a
                              href={apiUrl(safePdf)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0B0B60] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6]"
                            >
                              <FileDown className="h-3.5 w-3.5" />
                              <span>Download Official Timetable PDF</span>
                            </a>
                          )}
                          <a
                            href={safeSource}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6]"
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-[#2B40B6]" />
                            <span>Official WAEC Page</span>
                          </a>
                        </div>
                      </div>

                      {schedCountdown && !schedCountdown.expired && (
                        <div className="rounded-lg border border-[#2B40B6]/20 bg-white p-3 flex flex-wrap items-center justify-between gap-3">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B0B60]">
                            <CalendarClock className="h-4 w-4 text-[#2B40B6]" />
                            Live Countdown to {sched.sitting_label} ({sched.start_date})
                          </span>
                          <span className="font-mono text-sm font-bold text-[#2B40B6] tabular-nums">
                            {schedCountdown.days}d : {String(schedCountdown.hours).padStart(2, '0')}h :{' '}
                            {String(schedCountdown.minutes).padStart(2, '0')}m :{' '}
                            {String(schedCountdown.seconds).padStart(2, '0')}s
                          </span>
                        </div>
                      )}

                      {Array.isArray(sched.papers) && sched.papers.length > 0 ? (
                        <div className="overflow-x-auto rounded-lg border border-[#E0E0E1] bg-white">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="border-b border-[#E0E0E1] bg-[#0B0B60] text-white">
                                <th className="px-3 py-2.5 font-semibold">Date</th>
                                <th className="px-3 py-2.5 font-semibold">Time</th>
                                <th className="px-3 py-2.5 font-semibold">Paper Code</th>
                                <th className="px-3 py-2.5 font-semibold">Subject &amp; Paper</th>
                                <th className="px-3 py-2.5 font-semibold">Duration</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E0E0E1]">
                              {sched.papers.map((paper, pIdx) => (
                                <tr key={`${sched.id}-p-${pIdx}`} className="hover:bg-[#F5F7FB]">
                                  <td className="px-3 py-2 font-mono text-[#151515] whitespace-nowrap">
                                    {paper.date || 'TBA'}
                                  </td>
                                  <td className="px-3 py-2 text-[#424248] whitespace-nowrap">
                                    {paper.time || 'TBA'}
                                  </td>
                                  <td className="px-3 py-2 font-mono font-semibold text-[#2B40B6] whitespace-nowrap">
                                    {paper.paper_code || '—'}
                                  </td>
                                  <td className="px-3 py-2 font-medium text-[#151515]">{paper.subject}</td>
                                  <td className="px-3 py-2 text-[#424248] whitespace-nowrap">
                                    {paper.duration || '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-dashed border-[#E0E0E1] bg-white p-3.5 text-xs text-[#424248]">
                          Paper-by-paper timetable rows appear here strictly once WAEC Ghana releases the final {sched.academic_year} international timetable on{' '}
                          <span className="font-mono">www.waecgh.org</span>. Beware of unverified social-media timetables.
                        </div>
                      )}

                      <p className="text-[11px] text-[#5A5A62]">
                        Source Attribution: {sched.source_attribution}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Official Examination Announcements Section */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-[#2B40B6]" />
              <h2 className="font-display text-lg font-bold text-[#151515]">
                Official Examination Announcements &amp; Registration Notices ({announcements.length})
              </h2>
            </div>

            {announcements.length === 0 ? (
              <p className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 text-xs text-[#424248]">
                No examination announcements posted yet. Authorised administrators publish official registration reminders, sitting notices, and WAEC updates here with source attribution and date.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {announcements.map((ann) => {
                  const safeUrl = sanitizeExternalUrl(ann.external_url, false, false);
                  return (
                    <div
                      key={ann.id}
                      className="flex flex-col justify-between rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-2.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold uppercase tracking-wider text-[#2B40B6]">
                            {ann.category}
                          </span>
                          <span className="font-mono text-[#5A5A62]">
                            Published: {formatDateLabel(ann.published_at)}
                          </span>
                        </div>
                        <h3 className="font-display text-sm font-bold text-[#151515]">{ann.title}</h3>
                        <p className="text-xs leading-relaxed text-[#424248]">{ann.summary}</p>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E0E0E1] pt-2 text-[11px]">
                        <span className="font-medium text-[#15803D]">
                          Authority: {ann.source_attribution || 'EduTrust Ghana Editorial Notice'}
                        </span>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#2B40B6] hover:underline"
                          >
                            <span>{ann.action_label || 'View Official Notice'}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 3: OFFICIAL RESULTS CHECKING & ENQUIRIES
         ============================================================ */}
      {subTab === 'results' && (
        <div className="space-y-6">
          {/* Dual Quick Access Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div
              className={`flex flex-col justify-between rounded-xl border p-5 transition-colors ${
                activeExam === 'bece'
                  ? 'border-[#2B40B6] bg-white shadow-sm'
                  : 'border-[#E0E0E1] bg-white hover:border-[#2B40B6]/60'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2B40B6]/20 bg-[#2B40B6]/10 text-[#2B40B6]">
                      <ClipboardCheck className="h-5 w-5 shrink-0" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                        Official WAEC Channel · BECE
                      </span>
                      <h2 className="mt-0.5 font-display text-xl font-bold text-[#151515]">
                        BECE Results Checking
                      </h2>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveExam('bece')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer ${
                      activeExam === 'bece'
                        ? 'bg-[#0B0B60] text-white'
                        : 'border border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6]'
                    }`}
                  >
                    {activeExam === 'bece' ? 'Selected' : 'Select BECE'}
                  </button>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-[#424248]">
                  For JHS 3 and private BECE candidates checking official WAEC BECE statements of results and preparing for CSSPS SHS/TVET placement.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={examSettings.waec_direct_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60]"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  <span>Open Official WAEC BECE Portal</span>
                </a>
                <a
                  href={examSettings.cssps_portal_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-[#15803D] hover:bg-emerald-100"
                >
                  <School className="h-3.5 w-3.5 shrink-0" />
                  <span>CSSPS School Placement</span>
                </a>
              </div>
            </div>

            <div
              className={`flex flex-col justify-between rounded-xl border p-5 transition-colors ${
                activeExam === 'wassce'
                  ? 'border-[#2B40B6] bg-white shadow-sm'
                  : 'border-[#E0E0E1] bg-white hover:border-[#2B40B6]/60'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-[#15803D]">
                      <FileCheck2 className="h-5 w-5 shrink-0" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold uppercase tracking-wider text-[#15803D]">
                        Official WAEC Channel · WASSCE
                      </span>
                      <h2 className="mt-0.5 font-display text-xl font-bold text-[#151515]">
                        WASSCE Results Checking
                      </h2>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveExam('wassce')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer ${
                      activeExam === 'wassce'
                        ? 'bg-[#0B0B60] text-white'
                        : 'border border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6]'
                    }`}
                  >
                    {activeExam === 'wassce' ? 'Selected' : 'Select WASSCE'}
                  </button>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-[#424248]">
                  For SHS graduates and private candidates verifying official WAEC WASSCE grades (A1–F9) for universities, Technical Universities, Colleges of Education, nursing, and scholarships.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={examSettings.waec_direct_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60]"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  <span>WAECDIRECT Results Portal</span>
                </a>
                <a
                  href={examSettings.waec_eresults_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] px-3.5 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6]"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#2B40B6]" />
                  <span>WAEC Ghana e-Results</span>
                </a>
              </div>
            </div>
          </div>

          {/* Step-by-step & Required Details */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 lg:col-span-7 space-y-5">
              <div>
                <div className="flex items-center gap-2">
                  <BookOpen className="h-5 w-5 shrink-0 text-[#2B40B6]" />
                  <h2 className="font-display text-xl font-bold text-[#151515]">
                    How to Check Your {examUpper} Results Safely
                  </h2>
                </div>
                <p className="mt-1 text-xs text-[#5A5A62]">
                  Follow these verified steps on WAEC’s official portal without sharing your voucher PIN with anyone.
                </p>
              </div>

              <ol className="space-y-3">
                {(activeExam === 'bece' ? BECE_STEPS : WASSCE_STEPS).map((step, idx) => (
                  <li key={idx} className="flex items-start gap-3 text-sm text-[#424248]">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0B0B60] font-mono text-xs font-bold text-[#F2D06B]">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>

              <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#0B0B60]">
                  Official WAEC &amp; GES Channels (Opens in New Tab)
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={examSettings.waec_direct_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60]"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span>WAECDIRECT Portal</span>
                  </a>
                  <a
                    href={examSettings.waec_eresults_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-4 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6]/5"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span>WAEC e-Results</span>
                  </a>
                  <a
                    href={examSettings.waec_portal_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-4 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6]"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#2B40B6]" />
                    <span>WAEC Ghana Portal</span>
                  </a>
                  {activeExam === 'bece' && (
                    <a
                      href={examSettings.cssps_portal_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D4AF37] bg-white px-4 py-2 text-xs font-semibold text-[#0B0B60] hover:bg-[#F5F7FB]"
                    >
                      <School className="h-3.5 w-3.5 shrink-0 text-[#2B40B6]" />
                      <span>CSSPS Placement Portal</span>
                    </a>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 lg:col-span-5 space-y-4">
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-5 w-5 shrink-0 text-[#2B40B6]" />
                <h2 className="font-display text-lg font-bold text-[#151515]">
                  What You Need Before Visiting WAEC
                </h2>
              </div>
              <p className="text-xs text-[#5A5A62]">
                Have these details ready before opening WAEC’s portal (never enter PINs on EduTrust Ghana):
              </p>
              <div className="space-y-2.5">
                {(activeExam === 'bece' ? BECE_REQUIRED_DETAILS : WASSCE_REQUIRED_DETAILS).map((item) => (
                  <div key={item.label} className="rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#151515]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D] shrink-0" />
                      {item.label}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#424248]">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* WASSCE Grade Scale */}
          {activeExam === 'wassce' && (
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#151515]">
                  Understanding WASSCE Grades (A1–F9) &amp; Tertiary Admissions
                </h2>
                <p className="mt-1 text-xs text-[#424248]">
                  Reference guide to WAEC WASSCE grading tiers for universities, Technical Universities, and further training institutions.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E0E0E1] bg-[#0B0B60] text-white">
                      <th className="px-3 py-2.5 font-semibold">WAEC Grade</th>
                      <th className="px-3 py-2.5 font-semibold">Standard Interpretation</th>
                      <th className="px-3 py-2.5 font-semibold">Admission Standing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E0E0E1]">
                    {WASSCE_GRADE_SCALE.map((row) => (
                      <tr key={row.grade}>
                        <td className="px-3 py-2 font-mono font-bold text-[#0B0B60]">{row.grade}</td>
                        <td className="px-3 py-2 text-[#151515]">{row.remark}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                              row.tier === 'Credit Pass'
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : row.tier === 'Non-Credit Pass'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-red-50 text-red-800 border border-red-200'
                            }`}
                          >
                            {row.tier}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                <span>
                  <strong>Admissions Disclaimer:</strong> Credit passes (A1–C6) in required Core and Elective subjects are the typical baseline for degree/HND admission, while specific cut-off aggregates are set independently by universities, GTEC, and institutional admissions boards.
                </span>
              </div>
            </div>
          )}

          {/* Resolving Enquiries & WAEC Regional Offices */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                  Verified WAEC Support &amp; Troubleshooting Guidance
                </p>
                <h2 className="mt-1 font-display text-xl font-bold text-[#151515]">
                  Resolving Examination Enquiries &amp; WAEC Regional Offices
                </h2>
              </div>
              <a
                href={examSettings.waec_portal_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-3.5 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6]/5 self-start sm:self-auto"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>WAEC Ghana Official Website</span>
              </a>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {ENQUIRY_RESOLUTIONS.map((item) => (
                <div key={item.title} className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-1.5">
                  <h3 className="text-sm font-bold text-[#0B0B60]">{item.title}</h3>
                  <p className="text-xs leading-relaxed text-[#424248]">{item.guidance}</p>
                </div>
              ))}
            </div>

            <div className="border-t border-[#E0E0E1] pt-4 space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-[#151515]">
                    WAEC Ghana National Head Office &amp; Regional Branch Directory
                  </h3>
                  <p className="text-xs text-[#5A5A62]">
                    Contact an official WAEC office for withheld results, certificate collection, or verified bio-data amendments.
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-3 h-3.5 w-3.5 text-[#5A5A62]" />
                  <input
                    type="text"
                    value={officeQuery}
                    onChange={(e) => setOfficeQuery(e.target.value)}
                    placeholder="Filter by region or city..."
                    aria-label="Filter WAEC branch offices by region or city"
                    className="w-full min-h-[40px] rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] pl-8 pr-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredOffices.map((office) => (
                  <div
                    key={office.office_name}
                    className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-1.5"
                  >
                    <span className="inline-block rounded bg-[#2B40B6]/10 px-2 py-0.5 text-[10px] font-semibold text-[#2B40B6]">
                      {office.region}
                    </span>
                    <h4 className="font-display text-sm font-bold text-[#151515]">{office.office_name}</h4>
                    <p className="flex items-start gap-1.5 text-xs text-[#424248]">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2B40B6]" />
                      <span>{office.location}</span>
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-[#424248]">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-[#2B40B6]" />
                      <span>{office.telephone}</span>
                    </p>
                    <p className="text-[11px] font-mono text-[#5A5A62]">
                      GhanaPost GPS: {office.digital_address}
                      {office.email ? ` · ${office.email}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Next Steps Cards */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                Next Steps on EduTrust Ghana
              </p>
              <h2 className="mt-1 font-display text-xl font-bold text-[#151515]">
                {activeExam === 'bece'
                  ? 'Explore SHS, TVET, Programmes & Placement Preparation'
                  : 'Plan Your University, Technical University, TVET or Scholarship Pathway'}
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(activeExam === 'bece'
                ? [
                    {
                      target: 'tools',
                      icon: Compass,
                      tone: 'border-indigo-200 bg-indigo-50 text-indigo-700',
                      title: 'BECE Selection & Aggregate Checker',
                      desc: 'Calculate your 6-subject BECE aggregate and review provisional SHS suitability.',
                    },
                    {
                      target: 'schools-shs',
                      icon: School,
                      tone: 'border-[#2B40B6]/20 bg-[#2B40B6]/10 text-[#2B40B6]',
                      title: 'Explore SHS Directory',
                      desc: 'Browse Category A, B, and C senior high schools across all 16 regions.',
                    },
                    {
                      target: 'schools-tvet',
                      icon: Wrench,
                      tone: 'border-amber-200 bg-amber-50 text-amber-700',
                      title: 'Explore TVET Institutions',
                      desc: 'Compare accredited CTVET / Ghana TVET Service institutes offering practical trades.',
                    },
                    {
                      target: 'programmes',
                      icon: BookOpen,
                      tone: 'border-sky-200 bg-sky-50 text-sky-700',
                      title: 'Compare SHS Programmes',
                      desc: 'Review Science, Arts, Business, Agric, Technical, Home Economics & Visual Arts.',
                    },
                    {
                      target: 'prospectus',
                      icon: ClipboardList,
                      tone: 'border-emerald-200 bg-emerald-50 text-emerald-700',
                      title: 'Admission Prospectus Checklist',
                      desc: 'Tick off Boarding or Day items and download your personalised PDF checklist.',
                    },
                    {
                      target: 'counselling',
                      icon: Users,
                      tone: 'border-teal-200 bg-teal-50 text-teal-700',
                      title: 'Career Assessment & Counselling',
                      desc: 'Match interests with future careers or book a confidential guidance session.',
                    },
                  ]
                : [
                    {
                      target: 'schools-tu',
                      icon: GraduationCap,
                      tone: 'border-[#2B40B6]/20 bg-[#2B40B6]/10 text-[#2B40B6]',
                      title: 'Technical Universities (GTEC)',
                      desc: 'Explore all 10 accredited public Technical Universities offering HND, BTech & MTech.',
                    },
                    {
                      target: 'schools-all',
                      icon: Building2,
                      tone: 'border-emerald-200 bg-emerald-50 text-emerald-700',
                      title: 'All Tertiary & Training Institutions',
                      desc: 'Browse universities, colleges of education, nursing/health training, STEM & TVET.',
                    },
                    {
                      target: 'prospectus',
                      icon: ClipboardList,
                      tone: 'border-sky-200 bg-sky-50 text-sky-700',
                      title: 'Tertiary Admission Guides & Checklists',
                      desc: 'Review UG, KNUST, ATU, KsTU, CoE & MoH admission guides and packing lists.',
                    },
                    {
                      target: 'opportunities',
                      icon: Trophy,
                      tone: 'border-amber-200 bg-amber-50 text-amber-700',
                      title: 'Scholarships & Bursaries',
                      desc: 'Review verified Ghanaian and international scholarships with clear deadlines.',
                    },
                    {
                      target: 'learning-centre',
                      icon: BookOpen,
                      tone: 'border-indigo-200 bg-indigo-50 text-indigo-700',
                      title: 'Learning & Exam Prep Resources',
                      desc: 'Access study notes and bridging materials across 11 Ghanaian learning categories.',
                    },
                    {
                      target: 'counselling',
                      icon: Users,
                      tone: 'border-teal-200 bg-teal-50 text-teal-700',
                      title: 'Career Assessment & Counselling',
                      desc: 'Take the interest assessment or book a confidential guidance consultation.',
                    },
                  ]
              ).map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.target}
                    type="button"
                    onClick={() => onNavigateSection?.(card.target)}
                    className="group flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 text-center sm:text-left hover:border-[#2B40B6] hover:bg-white transition-colors cursor-pointer"
                  >
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${card.tone}`}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                    </div>
                    <div className="flex w-full min-w-0 flex-1 flex-col justify-between self-stretch">
                      <div>
                        <h3 className="font-display text-sm font-bold text-[#151515]">{card.title}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-[#424248]">{card.desc}</p>
                      </div>
                      <span className="mt-3 inline-flex items-center justify-center sm:justify-start gap-1 text-xs font-semibold text-[#2B40B6]">
                        <span>Open Section</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* FAQs */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-5 w-5 shrink-0 text-[#2B40B6]" />
              <h2 className="font-display text-lg font-bold text-[#151515]">
                {examUpper} Results Checking FAQs
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {(activeExam === 'bece' ? BECE_FAQS : WASSCE_FAQS).map((faq) => (
                <div key={faq.q} className="rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-1.5">
                  <h3 className="text-sm font-semibold text-[#151515]">{faq.q}</h3>
                  <p className="text-xs leading-relaxed text-[#424248]">{faq.a}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 4: RULES, REGISTRATION & INSTRUCTIONS
         ============================================================ */}
      {subTab === 'rules' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
            <div>
              <span className="inline-flex items-center gap-1 rounded bg-[#0B0B60] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                Official WAEC Registration Guidance
              </span>
              <h2 className="mt-2 font-display text-xl font-bold text-[#151515]">
                {examUpper} School &amp; Private Candidate Registration Guide
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {activeSchedules.map((sched) => (
                <div key={sched.id} className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-2">
                  <span className="inline-block rounded bg-[#2B40B6]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#2B40B6]">
                    {sched.candidate_category} Candidates
                  </span>
                  <h3 className="font-display text-base font-bold text-[#151515]">{sched.sitting_label}</h3>
                  <p className="text-xs leading-relaxed text-[#424248]">
                    {sched.registration_guidance || sched.registration_window}
                  </p>
                  <p className="text-[11px] font-medium text-[#0B0B60]">
                    Window: {sched.registration_window}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#15803D] shrink-0" />
                <h2 className="font-display text-lg font-bold text-[#151515]">
                  Mandatory Candidate Instructions &amp; Approved Materials
                </h2>
              </div>
              <ul className="space-y-2.5">
                {EXAM_HALL_RULES.mandatory.map((rule, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-3 text-xs leading-relaxed text-[#151515]"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Ban className="h-5 w-5 text-red-700 shrink-0" />
                <h2 className="font-display text-lg font-bold text-[#151515]">
                  Strictly Prohibited Items &amp; Malpractice Consequences
                </h2>
              </div>
              <ul className="space-y-2.5">
                {EXAM_HALL_RULES.prohibited.map((rule, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/70 p-3 text-xs leading-relaxed text-red-950"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <strong>WAEC Integrity Notice:</strong> Any candidate caught with prohibited gadgets, crib notes, or engaging in collusion faces cancellation of subject or entire results, withholding during investigation, and possible bans from future WAEC examinations.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 5: INTERACTIVE PRACTICE EXERCISES
         ============================================================ */}
      {subTab === 'practice' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <span className="inline-flex items-center gap-1 rounded bg-[#2B40B6]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#2B40B6]">
                  EduTrust Original Practice Exercise · Free Self-Assessment
                </span>
                <h2 className="mt-2 font-display text-xl font-bold text-[#151515]">
                  {examUpper} Interactive Subject Practice Exercises
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[#424248]">
                  Test your readiness with NaCCA/WAEC-aligned practice questions and immediate step-by-step worked explanations.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] px-3 py-2 font-mono text-xs font-bold text-[#0B0B60] tabular-nums">
                  Score: {practiceScore.correctCount} / {practiceScore.checkedCount} checked
                </span>
                <button
                  type="button"
                  onClick={handleResetPractice}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Answers</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setPracticeSubject('All')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  practiceSubject === 'All'
                    ? 'bg-[#0B0B60] text-white'
                    : 'border border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6]'
                }`}
              >
                All Subjects
              </button>
              {practiceSubjects.map((subj) => (
                <button
                  key={subj}
                  type="button"
                  onClick={() => setPracticeSubject(subj)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    practiceSubject === subj
                      ? 'bg-[#0B0B60] text-white'
                      : 'border border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6]'
                  }`}
                >
                  {subj}
                </button>
              ))}
            </div>

            <div className="space-y-4">
              {activePracticePool.map((q, qIdx) => {
                const chosen = selectedAnswers[q.id];
                const isChecked = Boolean(checkedQuestions[q.id]);
                const isCorrect = isChecked && chosen === q.correct_index;

                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#2B40B6] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                          Q{qIdx + 1}
                        </span>
                        <span className="text-xs font-semibold text-[#0B0B60]">{q.subject}</span>
                        <span className="text-xs text-[#5A5A62]">· {q.topic}</span>
                      </div>
                      {isChecked && (
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                            isCorrect
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-red-50 text-red-800 border border-red-200'
                          }`}
                        >
                          {isCorrect ? 'Correct' : 'Review Explanation'}
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-semibold text-[#151515]">{q.question}</p>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {q.options.map((opt, optIdx) => {
                        const selected = chosen === optIdx;
                        let style =
                          'border-[#E0E0E1] bg-white text-[#151515] hover:border-[#2B40B6]';
                        if (isChecked) {
                          if (optIdx === q.correct_index) {
                            style = 'border-emerald-400 bg-emerald-50 text-emerald-950 font-semibold';
                          } else if (selected && optIdx !== q.correct_index) {
                            style = 'border-red-300 bg-red-50 text-red-900';
                          }
                        } else if (selected) {
                          style = 'border-[#2B40B6] bg-[#2B40B6]/10 text-[#0B0B60] font-semibold';
                        }

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() =>
                              setSelectedAnswers((prev) => ({...prev, [q.id]: optIdx}))
                            }
                            className={`min-h-[42px] rounded-lg border px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer ${style}`}
                          >
                            <span className="mr-2 font-mono font-bold">
                              {String.fromCharCode(65 + optIdx)}.
                            </span>
                            {opt}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={chosen === undefined}
                        onClick={() => handleCheckPracticeQuestion(q.id)}
                        className="min-h-[38px] rounded-lg bg-[#0B0B60] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#2B40B6] disabled:opacity-45 cursor-pointer"
                      >
                        Check Answer
                      </button>
                    </div>

                    {isChecked && (
                      <div className="rounded-lg border border-[#2B40B6]/20 bg-white p-3 text-xs leading-relaxed text-[#424248]">
                        <strong className="text-[#0B0B60]">Worked Explanation: </strong>
                        {q.explanation}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 6: STUDY PLAN & PROGRESS
         ============================================================ */}
      {subTab === 'study-plan' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <span className="inline-flex items-center gap-1 rounded bg-[#2B40B6]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#2B40B6]">
                  EduTrust Preparation Guidance · Tracked Progress ({studyPlanStats.pct}%)
                </span>
                <h2 className="mt-2 font-display text-xl font-bold text-[#151515]">
                  {examUpper} Structured Revision Study Plan
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[#424248]">
                  Choose a 4-week intensive or 8-week balanced schedule, tick off weekly milestones, and download or print your study plan.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-[#E0E0E1] p-1">
                  {(['4-week', '8-week'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPlanMode(m)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        planMode === m ? 'bg-[#2B40B6] text-white' : 'text-[#151515]'
                      }`}
                    >
                      {m === '4-week' ? '4-Week Sprint' : '8-Week Balanced'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={downloadStudyPlanPdf}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B0B60] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6] cursor-pointer"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>Download PDF Plan</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5 text-[#2B40B6]" />
                  <span>Print</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#0B0B60]">
                <span>Overall Plan Completion</span>
                <span className="font-mono tabular-nums">
                  {studyPlanStats.done} / {studyPlanStats.total} tasks ({studyPlanStats.pct}%)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E0E0E1]">
                <div
                  className="h-full rounded-full bg-[#15803D] transition-all"
                  style={{width: `${studyPlanStats.pct}%`}}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {studyPlan.map((block) => (
                <div key={block.id} className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#0B0B60]">{block.weekLabel}</h3>
                    <p className="text-xs font-medium text-[#2B40B6]">Focus: {block.focus}</p>
                  </div>
                  <div className="space-y-2">
                    {block.tasks.map((task, idx) => {
                      const taskKey = `${block.id}-${idx}`;
                      const checked = completedTasks.includes(taskKey);
                      return (
                        <button
                          key={taskKey}
                          type="button"
                          onClick={() => toggleStudyTask(taskKey)}
                          className={`flex w-full min-h-[42px] items-start gap-2.5 rounded-lg border p-2.5 text-left text-xs transition-colors cursor-pointer ${
                            checked
                              ? 'border-emerald-300 bg-emerald-50/70 text-[#151515]'
                              : 'border-[#E0E0E1] bg-white text-[#424248] hover:border-[#2B40B6]'
                          }`}
                        >
                          {checked ? (
                            <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                          ) : (
                            <Square className="mt-0.5 h-4 w-4 shrink-0 text-[#5A5A62]" />
                          )}
                          <span className={checked ? 'line-through text-[#5A5A62]' : ''}>{task}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-[#2B40B6] shrink-0" />
              <h2 className="font-display text-lg font-bold text-[#151515]">
                Subject-Based Examination Technique &amp; Chief Examiner Insights
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {PREP_TECHNIQUES.map((item) => (
                <div key={item.subject} className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-1.5">
                  <h3 className="font-display text-sm font-bold text-[#151515]">{item.subject}</h3>
                  <p className="text-xs leading-relaxed text-[#424248]">{item.tips}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* INLINE PDF PREVIEW & MARKING SCHEME MODAL */}
      {activeResource && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeResource.title}
          onClick={() => setActiveResource(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#E0E0E1] bg-white shadow-2xl"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E0E0E1] bg-[#0B0B60] px-5 py-4 text-white">
              <div className="min-w-0 flex-1">
                <span className="inline-block rounded bg-[#2B40B6] px-2 py-0.5 text-[10px] font-semibold">
                  {activeResource.subject} · {activeResource.exam_type || 'General'}
                  {activeResource.resource_year ? ` · ${activeResource.resource_year}` : ''}
                </span>
                <h3 className="mt-1 font-display text-base sm:text-lg font-bold leading-snug">
                  {activeResource.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveResource(null)}
                aria-label="Close preview"
                className="rounded-lg bg-white/10 p-2 text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E0E0E1] bg-[#F5F7FB] px-5 py-2.5">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewMode('pdf')}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    previewMode === 'pdf'
                      ? 'bg-[#2B40B6] text-white'
                      : 'bg-white text-[#151515] border border-[#E0E0E1]'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>PDF Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('reader')}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    previewMode === 'reader'
                      ? 'bg-[#2B40B6] text-white'
                      : 'bg-white text-[#151515] border border-[#E0E0E1]'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Text Reader</span>
                </button>
                {activeHasGuide && (
                  <button
                    type="button"
                    onClick={() => setModalTab(modalTab === 'main' ? 'answer_guide' : 'main')}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      modalTab === 'answer_guide'
                        ? 'bg-[#15803D] text-white'
                        : 'border border-emerald-300 bg-emerald-50 text-emerald-900'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {modalTab === 'answer_guide' ? 'Viewing Marking Scheme' : 'Switch to Marking Scheme'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => toggleSaveResource(activeResource.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    savedIds.includes(activeResource.id)
                      ? 'bg-[#D4AF37] text-[#070B45]'
                      : 'border border-[#E0E0E1] bg-white text-[#151515]'
                  }`}
                >
                  <Bookmark className={`h-3.5 w-3.5 ${savedIds.includes(activeResource.id) ? 'fill-current' : ''}`} />
                  <span>{savedIds.includes(activeResource.id) ? 'Saved' : 'Save Material'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={apiUrl(`/api/public/learning-resources/${activeResource.id}/file?target=${modalTab}&disposition=inline`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (isNativePlatform()) {
                      e.preventDefault();
                      void openExternalUrl(
                        apiUrl(`/api/public/learning-resources/${activeResource.id}/file?target=${modalTab}&disposition=inline`)
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#151515] hover:border-[#2B40B6]"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-[#2B40B6]" />
                  <span>Open Full PDF</span>
                </a>
                <a
                  href={apiUrl(`/api/public/learning-resources/${activeResource.id}/file?target=${modalTab}&disposition=attachment`)}
                  onClick={(e) => {
                    if (isNativePlatform()) {
                      e.preventDefault();
                      void downloadPublicFile(
                        apiUrl(`/api/public/learning-resources/${activeResource.id}/file?target=${modalTab}&disposition=attachment`),
                        `${activeResource.title || 'exam-resource'}.pdf`
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B0B60] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#2B40B6]"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>Download {modalTab === 'answer_guide' ? 'Marking Scheme' : 'PDF'}</span>
                </a>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#F5F7FB] p-4">
              {previewMode === 'pdf' ? (
                <iframe
                  title={`${activeResource.title} preview`}
                  src={apiUrl(`/api/public/learning-resources/${activeResource.id}/file?target=${modalTab}&disposition=inline`)}
                  className="h-[62vh] w-full rounded-xl border border-[#E0E0E1] bg-white"
                />
              ) : (
                <div className="mx-auto max-w-3xl rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-7 whitespace-pre-wrap text-sm leading-relaxed text-[#151515]">
                  {(modalTab === 'answer_guide'
                    ? activeResource.answer_guide_body
                    : activeResource.content_body) || activeResource.summary}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <AdBanner placement="BECE & WASSCE Support" onNavigateSection={onNavigateSection} />
    </div>
  );
};
