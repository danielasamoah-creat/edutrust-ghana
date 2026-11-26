import React, {useCallback, useEffect, useState} from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  GraduationCap,
  Headset,
  Mail,
  MessageCircle,
  Phone,
  Search,
  ShieldAlert,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import {
  COUNSELLING_CATEGORIES,
  type CareerAssessmentTrack,
  type CounsellingBookingHistoryEntry,
  type CounsellorPublic,
} from '../types';
import {AdBanner} from './AdBanner';

interface CounsellingModuleProps {
  onNavigateSection?: (section: string) => void;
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

const ACTIVITY_OPTIONS = [
  'Science Lab Experiments',
  'Repairing & Assembling Systems',
  'Writing, Research & Debating',
  'Financial Planning & Enterprise',
  'Helping People Directly',
  'Drawing, Media & Design',
];

const ACADEMIC_OPTIONS = [
  'STEM & Quantitative Analysis',
  'Health & Life Sciences',
  'Commerce & Economics',
  'Humanities & Public Policy',
  'TVET & Applied Engineering',
  'Creative & Communication Arts',
];

const ENVIRONMENT_OPTIONS = [
  'Hospital or Clinic',
  'Engineering Site or Workshop',
  'Tech Office or Research Lab',
  'Farm, Forest or Field Station',
  'Classroom or Community Centre',
  'Media Studio or Design Space',
];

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
}

export const CounsellingModule: React.FC<CounsellingModuleProps> = ({onNavigateSection}) => {
  const [subTab, setSubTab] = useState<'guidance' | 'assessment' | 'booking' | 'helpline'>('guidance');
  const [selectedTopicIdx, setSelectedTopicIdx] = useState(0);

  // Career Assessment state
  const [favSubjects, setFavSubjects] = useState<string[]>(['Core Mathematics', 'Integrated Science']);
  const [selInterests, setSelInterests] = useState<string[]>(['Coding & Digital Tech']);
  const [selSkills, setSelSkills] = useState<string[]>(['Problem Solving']);
  const [selActivities, setSelActivities] = useState<string[]>([]);
  const [selAcademic, setSelAcademic] = useState<string[]>([]);
  const [selEnvs, setSelEnvs] = useState<string[]>([]);
  const [ambitions, setAmbitions] = useState('');
  const [assessing, setAssessing] = useState(false);
  const [assessError, setAssessError] = useState('');
  const [assessResult, setAssessResult] = useState<{
    disclaimer: string;
    recommendations: AssessmentRecommendation[];
  } | null>(null);
  const [publishedTracksCount, setPublishedTracksCount] = useState<number | null>(null);

  // Counsellors & Booking state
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
  const [clientName, setClientName] = useState('');
  const [isMinor, setIsMinor] = useState(true);
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [topicSummary, setTopicSummary] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [bookingSuccess, setBookingSuccess] = useState<{
    booking_ref: string;
    appointment_date: string;
    appointment_time: string;
    mode: string;
    category: string;
  } | null>(null);

  // Lookup / Cancel / Reschedule state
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
    reschedule_reason: string;
    history?: CounsellingBookingHistoryEntry[];
  } | null>(null);
  const [reschedAvailabilityId, setReschedAvailabilityId] = useState('');
  const [reschedDate, setReschedDate] = useState('');
  const [reschedTime, setReschedTime] = useState('11:00');
  const [reschedReason, setReschedReason] = useState('');
  const [lookupActionMsg, setLookupActionMsg] = useState('');

  const loadCounsellors = useCallback(async () => {
    setLoadingCounsellors(true);
    try {
      const res = await fetch('/api/public/counsellors');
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

  useEffect(() => {
    loadCounsellors();
    fetch('/api/public/career-assessment')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: {tracks?: CareerAssessmentTrack[]} | null) => {
        if (d?.tracks) setPublishedTracksCount(d.tracks.length);
      })
      .catch(() => {});
  }, [loadCounsellors]);

  const toggleChip = (
    item: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const runAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssessing(true);
    setAssessError('');
    try {
      const res = await fetch('/api/public/career-assessment/evaluate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          favoriteSubjects: favSubjects,
          interests: selInterests,
          talentsSkills: selSkills,
          preferredActivities: selActivities,
          academicInterests: selAcademic,
          workEnvironments: selEnvs,
          careerAmbitions: ambitions,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAssessError(data.error || 'Could not evaluate career assessment.');
        return;
      }
      setAssessResult(data);
    } catch {
      setAssessError('Network error evaluating assessment. Please try again.');
    } finally {
      setAssessing(false);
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
    setBookingBusy(true);
    setBookingError('');
    setBookingSuccess(null);
    try {
      const res = await fetch('/api/public/bookings', {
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
          client_role: clientRole,
          is_minor: clientRole === 'Student' ? isMinor : false,
          guardian_consent_given: clientRole === 'Student' && isMinor ? guardianConsent : true,
          guardian_name: guardianName,
          guardian_phone: guardianPhone,
          contact_phone: contactPhone,
          contact_email: contactEmail,
          topic_summary: topicSummary,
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
      loadCounsellors();
    } catch {
      setBookingError('Network error submitting booking request.');
    } finally {
      setBookingBusy(false);
    }
  };

  const refreshBookingDetails = async (ref: string, verify: string) => {
    const res = await fetch('/api/public/bookings/lookup', {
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
      const res = await fetch('/api/public/bookings/lookup', {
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
      const res = await fetch(`/api/public/bookings/${encodeURIComponent(foundBooking.booking_ref)}`, {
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
      await Promise.all([refreshBookingDetails(foundBooking.booking_ref, lookupContact), loadCounsellors()]);
    } catch {
      setLookupError('Network error updating booking.');
    }
  };

  const activeTopic = CAREER_GUIDANCE_TOPICS[selectedTopicIdx] || CAREER_GUIDANCE_TOPICS[0];

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
            Career Guidance, Assessment &amp; Counselling Centre
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#151515]">
            Student Career Development, Parent Consultation &amp; Helpline
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#424248]">
            Explore 10 Ghanaian career development guides, take the interactive interest &amp; subject assessment, or book confidential guidance with verified staff while keeping general support separate.
          </p>
        </div>

        <div className="inline-flex flex-wrap gap-1 rounded-lg bg-[#E0E0E1] p-1 self-start lg:self-auto">
          {(
            [
              ['guidance', 'Career Topics & Coaching', BookOpen],
              ['assessment', 'Career Assessment Tool', Compass],
              ['booking', 'Book & Lookup Session', Calendar],
              ['helpline', 'Helpline & Parent Guide', Headset],
            ] as ReadonlyArray<readonly ['guidance' | 'assessment' | 'booking' | 'helpline', string, LucideIcon]>
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === id
                  ? 'bg-[#2B40B6] text-white shadow-sm'
                  : 'text-[#151515] hover:bg-white/70 hover:text-[#0B0B60]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <AdBanner placement="Career Guidance" onNavigateSection={onNavigateSection} />

      {/* 1. CAREER GUIDANCE TOPICS, 8 COUNSELLING CATEGORIES & COACHING */}
      {subTab === 'guidance' && (
        <div className="space-y-8">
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
                  <div className={`text-[11px] ${selectedTopicIdx === idx ? 'text-white/80' : 'text-[#5A5A62]'}`}>
                    {t.audience}
                  </div>
                  <div className="mt-0.5 font-display text-sm font-semibold">{t.title}</div>
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-8 space-y-5">
              <div>
                <div className="text-xs font-semibold text-[#2B40B6]">{activeTopic.audience}</div>
                <h2 className="mt-1 font-display text-2xl font-bold text-[#151515]">{activeTopic.title}</h2>
                <p className="mt-3 text-sm leading-relaxed text-[#424248]">{activeTopic.summary}</p>
              </div>

              <div className="border-t border-[#E0E0E1] pt-4 space-y-2">
                <h3 className="font-display text-sm font-semibold text-[#151515]">Practical Action Steps</h3>
                <ul className="space-y-2 text-sm text-[#424248]">
                  {activeTopic.keyPoints.map((kp) => (
                    <li key={kp} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2B40B6]" />
                      <span>{kp}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap gap-2.5 border-t border-[#E0E0E1] pt-4">
                <button
                  type="button"
                  onClick={() => setSubTab('assessment')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                >
                  <Compass className="h-4 w-4" /> Take Career Assessment
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('booking')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-4 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                >
                  <Calendar className="h-4 w-4 text-[#2B40B6]" /> Book Counselling Session
                </button>
                {onNavigateSection && (
                  <button
                    type="button"
                    onClick={() => onNavigateSection('student-guidance-combos')}
                    className="rounded-lg border border-[#E0E0E1] bg-white px-4 py-2 text-xs font-semibold text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
                  >
                    Check SHS Subject Combinations
                  </button>
                )}
              </div>
            </div>
          </div>

          <section className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-[#151515]">
              8 Specialist Guidance &amp; Counselling Categories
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
                  className="group flex flex-col justify-between rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4 text-left hover:border-[#2B40B6] hover:bg-white transition-colors cursor-pointer"
                >
                  <div className="font-display text-sm font-semibold text-[#0B0B60]">{cat}</div>
                  <div className="mt-2 inline-flex items-center gap-1 text-xs text-[#2B40B6] font-semibold">
                    <span>Request Booking</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="flex flex-col sm:flex-row items-center gap-3.5 rounded-xl border border-[#E0E0E1] bg-white p-6 text-center sm:text-left">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2B40B6]/15 bg-[#2B40B6]/10 text-[#2B40B6]">
                <GraduationCap className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <h3 className="font-display text-lg font-bold text-[#151515]">Career Development Coaching</h3>
                <p className="text-sm leading-relaxed text-[#424248]">
                  Targeted one-to-one sessions for SHS 2–3 students and graduates evaluating university degree cut-offs, Technical University BTech tracks, CTVET skill apprenticeships, and scholarship readiness portfolios.
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-3.5 rounded-xl border border-[#E0E0E1] bg-white p-6 text-center sm:text-left">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2B40B6]/15 bg-[#2B40B6]/10 text-[#2B40B6]">
                <Users className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <h3 className="font-display text-lg font-bold text-[#151515]">Parent &amp; Guardian Consultation</h3>
                <p className="text-sm leading-relaxed text-[#424248]">
                  Helps parents understand Category A/B/C school balancing, Boarding vs Day costs, approved subject electives, and how to support a student’s strengths without undue pressure. Under-18 sessions always require verified guardian consent.
                </p>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* 2. INTERACTIVE CAREER ASSESSMENT TOOL */}
      {subTab === 'assessment' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form onSubmit={runAssessment} className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-7 space-y-5">
            <div>
              <h2 className="font-display text-xl font-bold text-[#151515]">
                Interactive Career &amp; SHS Programme Assessment
              </h2>
              <p className="mt-1 text-xs text-[#5A5A62]">
                Select your favourite school subjects, personal interests, strengths, and work preferences
                {publishedTracksCount !== null ? ` (${publishedTracksCount} curated career clusters evaluated)` : ''}.
              </p>
            </div>

            {(
              [
                ['1. Favourite Subjects *', SUBJECT_OPTIONS, favSubjects, setFavSubjects],
                ['2. Personal Interests *', INTEREST_OPTIONS, selInterests, setSelInterests],
                ['3. Talents & Strengths *', SKILL_OPTIONS, selSkills, setSelSkills],
                ['4. Preferred Activities', ACTIVITY_OPTIONS, selActivities, setSelActivities],
                ['5. Academic Domains', ACADEMIC_OPTIONS, selAcademic, setSelAcademic],
                ['6. Preferred Work Environments', ENVIRONMENT_OPTIONS, selEnvs, setSelEnvs],
              ] as const
            ).map(([heading, options, selected, setter]) => (
              <div key={heading} className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-[#151515]">
                  <span>{heading}</span>
                  <span className="font-mono text-[#5A5A62] tabular-nums">{selected.length} selected</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {options.map((opt) => {
                    const active = selected.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => toggleChip(opt, selected, setter as React.Dispatch<React.SetStateAction<string[]>>)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2B40B6] bg-[#2B40B6] text-white'
                            : 'border-[#E0E0E1] bg-[#F2F2F2] text-[#151515] hover:border-[#2B40B6]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            <div>
              <label className="block text-xs font-semibold text-[#151515]">
                7. Career Ambitions or Dreams (Optional)
              </label>
              <textarea
                rows={2}
                value={ambitions}
                onChange={(e) => setAmbitions(e.target.value)}
                placeholder="e.g. I hope to build software for hospitals or become a civil engineer..."
                className="mt-1.5 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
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
              className="w-full rounded-lg bg-[#2B40B6] py-3 text-sm font-semibold text-white hover:bg-[#0B0B60] disabled:opacity-60 cursor-pointer"
            >
              {assessing ? 'Evaluating Pathways...' : 'Generate Tailored Career & Programme Suggestions'}
            </button>
          </form>

          <div className="space-y-4 lg:col-span-5">
            {!assessResult ? (
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-3">
                <ClipboardCheck className="h-8 w-8 text-[#2B40B6]" />
                <h3 className="font-display text-lg font-bold text-[#151515]">Your Recommended Pathways</h3>
                <p className="text-sm text-[#424248]">
                  Complete the preferences on the left and click <strong>Generate Tailored Career &amp; Programme Suggestions</strong> to receive ranked SHS programmes, WASSCE elective combinations, and tertiary study tracks.
                </p>
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                  Non-diagnostic educational guidance only: always consult parents and verified counsellors before final CSSPS choices.
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
                  {assessResult.disclaimer}
                </div>
                {assessResult.recommendations.map((rec, idx) => (
                  <div key={rec.slug} className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#2B40B6]">Match #{idx + 1}</div>
                        <h3 className="font-display text-lg font-bold text-[#151515]">{rec.title}</h3>
                      </div>
                      <span className="rounded-md bg-[#F2F2F2] border border-[#E0E0E1] px-2.5 py-1 font-mono text-xs font-bold text-[#0B0B60] tabular-nums">
                        Score {rec.score}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#424248]">{rec.why_suggested}</p>
                    {rec.matchedReasons.length > 0 && (
                      <div className="rounded-lg bg-[#F2F2F2] p-2.5 text-[11px] text-[#424248] space-y-1">
                        {rec.matchedReasons.map((mr) => (
                          <div key={mr}>· {mr}</div>
                        ))}
                      </div>
                    )}
                    <div className="text-xs space-y-1.5 border-t border-[#E0E0E1] pt-3">
                      <p>
                        <strong className="text-[#151515]">SHS Programmes: </strong>
                        <span className="text-[#424248]">{rec.shs_programmes.join(' · ')}</span>
                      </p>
                      <p>
                        <strong className="text-[#151515]">Subject Combinations: </strong>
                        <span className="text-[#424248]">{rec.subject_combinations.join(' | ')}</span>
                      </p>
                      <p>
                        <strong className="text-[#151515]">Example Careers: </strong>
                        <span className="text-[#424248]">{rec.career_examples.join(', ')}</span>
                      </p>
                      <p>
                        <strong className="text-[#151515]">Tertiary Qualifications: </strong>
                        <span className="text-[#424248]">{rec.tertiary_qualifications.join(', ')}</span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. APPOINTMENT BOOKING, APPROVED COUNSELLORS & REFERENCE LOOKUP */}
      {subTab === 'booking' && (
        <div className="space-y-6">
          {/* Approved Counsellors Panel */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-bold text-[#151515]">
                  Registered &amp; Approved Guidance Counsellors
                </h2>
                <p className="text-xs text-[#5A5A62]">
                  Only real practitioners reviewed and approved by an EduTrust Ghana administrator appear below. We never invent or display fake counsellors.
                </p>
              </div>
              <button
                type="button"
                onClick={loadCounsellors}
                className="rounded-lg border border-[#E0E0E1] px-3 py-1.5 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
              >
                Refresh Availability
              </button>
            </div>

            {loadingCounsellors ? (
              <p className="text-xs text-[#5A5A62]">Checking registered counsellors...</p>
            ) : counsellors.length === 0 ? (
              <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-4 text-xs leading-relaxed text-[#424248]">
                <strong className="text-[#151515]">No Approved External Counsellors Published Yet:</strong> Registered professional counsellors will be listed here once approved by an administrator. You may still submit a general guidance appointment request below for scheduling review, or reach general support via telephone/WhatsApp (<span className="font-mono">+233544660316</span>).
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {counsellors.map((c) => (
                  <div key={c.id} className="rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                          <UserCheck className="h-3.5 w-3.5" /> Verified Approved Counsellor
                        </div>
                        <h3 className="mt-0.5 font-display text-base font-bold text-[#151515]">
                          {c.display_name}
                        </h3>
                        {c.title_credentials && (
                          <div className="text-xs text-[#5A5A62]">{c.title_credentials}</div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCounsellorId(String(c.id));
                          setSelectedAvailabilityId('');
                        }}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                          selectedCounsellorId === String(c.id)
                            ? 'bg-[#2B40B6] text-white'
                            : 'bg-white border border-[#E0E0E1] text-[#151515] hover:border-[#2B40B6]'
                        }`}
                      >
                        Select
                      </button>
                    </div>
                    {c.bio && <p className="text-xs text-[#424248] leading-relaxed">{c.bio}</p>}
                    {c.specialties.length > 0 && (
                      <div className="text-[11px] text-[#5A5A62]">
                        <strong className="text-[#151515]">Focus Areas: </strong>
                        {c.specialties.join(' · ')}
                      </div>
                    )}
                    <div className="border-t border-[#E0E0E1] pt-2.5">
                      <div className="text-[11px] font-semibold text-[#151515] mb-1.5">
                        Open Appointment Slots ({c.availability?.length || 0})
                      </div>
                      {!c.availability || c.availability.length === 0 ? (
                        <p className="text-[11px] text-[#5A5A62]">No open slots published currently.</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {c.availability.slice(0, 6).map((slot) => (
                            <button
                              key={slot.id}
                              type="button"
                              onClick={() =>
                                pickSlot(c.id, slot.id, slot.available_date, slot.start_time, slot.mode)
                              }
                              className={`rounded-md border px-2 py-1 font-mono text-[11px] cursor-pointer ${
                                selectedAvailabilityId === String(slot.id)
                                  ? 'border-[#2B40B6] bg-[#2B40B6] text-white'
                                  : 'border-[#E0E0E1] bg-white text-[#151515] hover:border-[#2B40B6]'
                              }`}
                            >
                              {slot.available_date} {slot.start_time} ({slot.mode})
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Booking Request Form */}
            <form onSubmit={submitBooking} className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-7 space-y-4">
              <h2 className="font-display text-xl font-bold text-[#151515]">
                Book a Telephone or Online Counselling Session
              </h2>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#151515]">Counselling Category *</label>
                  <select
                    value={bookingCategory}
                    onChange={(e) => setBookingCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    {COUNSELLING_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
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
                      const c = counsellors.find((item) => String(item.id) === nextId);
                      const firstSlot = c?.availability?.[0];
                      if (firstSlot) {
                        setSelectedAvailabilityId(String(firstSlot.id));
                        setAppointmentDate(firstSlot.available_date);
                        setAppointmentTime(firstSlot.start_time);
                        if (firstSlot.mode === 'Telephone' || firstSlot.mode === 'Online') {
                          setBookingMode(firstSlot.mode);
                        }
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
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
                        className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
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
                        className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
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
                        className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#151515]">Session Mode *</label>
                  <select
                    value={bookingMode}
                    onChange={(e) => setBookingMode(e.target.value as 'Telephone' | 'Online')}
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="Telephone">Telephone Call</option>
                    <option value="Online">Online Session</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#151515]">Requester Role *</label>
                  <select
                    value={clientRole}
                    onChange={(e) => setClientRole(e.target.value as 'Student' | 'Parent/Guardian')}
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="Student">Student / Candidate</option>
                    <option value="Parent/Guardian">Parent / Guardian</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#151515]">Full Name *</label>
                  <input
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="Your full name"
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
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
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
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
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              {clientRole === 'Student' && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isMinor}
                      onChange={(e) => setIsMinor(e.target.checked)}
                    />
                    Student is under 18 years old (Minor — Ghana Data Protection Act 843 Safeguarding)
                  </label>
                  {isMinor && (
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
                          I confirm that a Parent or Legal Guardian has consented to this educational guidance booking and is aware of the session details. *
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
              )}

              <div>
                <label className="block text-xs font-medium text-[#151515]">Guidance Topic Summary</label>
                <textarea
                  rows={2}
                  value={topicSummary}
                  onChange={(e) => setTopicSummary(e.target.value)}
                  placeholder="Briefly describe what you want guidance on (e.g. choosing between General Science and Technical)..."
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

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
                className="w-full rounded-lg bg-[#2B40B6] py-2.5 text-sm font-semibold text-white hover:bg-[#0B0B60] disabled:opacity-60 cursor-pointer"
              >
                {bookingBusy ? 'Submitting Booking...' : 'Submit Appointment Request'}
              </button>
            </form>

            {/* Booking Reference Lookup / Cancel / Reschedule */}
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-5 space-y-4 self-start">
              <h2 className="font-display text-lg font-bold text-[#151515]">
                Check, Reschedule or Cancel Booking
              </h2>
              <p className="text-xs text-[#5A5A62]">
                Enter your Booking Reference (e.g. <code className="font-mono">SHSB-...</code>) and matching phone number or email. Private session notes are strictly confidential and never shown here.
              </p>

              <form onSubmit={runBookingLookup} className="space-y-3">
                <input
                  required
                  placeholder="Booking Reference (SHSB-...)"
                  value={lookupRef}
                  onChange={(e) => setLookupRef(e.target.value)}
                  className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 font-mono text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <input
                  required
                  placeholder="Matching Phone Number or Email"
                  value={lookupContact}
                  onChange={(e) => setLookupContact(e.target.value)}
                  className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={lookupBusy}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5" />
                  {lookupBusy ? 'Searching...' : 'Find Booking'}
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
                <div className="rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4 space-y-3 text-xs">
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

      {/* 4. HELPLINE SEPARATION & CHILD PROTECTION */}
      {subTab === 'helpline' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
              <Users className="h-4 w-4" /> Channel 1 · General Enquiries &amp; Platform Support
            </div>
            <h2 className="font-display text-xl font-bold text-[#151515]">
              EduTrust Ghana General Helpdesk
            </h2>
            <p className="text-sm text-[#424248] leading-relaxed">
              Use the general support helpline for factual institution corrections, CSSPS directory enquiries, technical feedback, and advertising enquiries—not confidential counselling notes.
            </p>
            <div className="space-y-2.5 text-sm">
              <a
                href="tel:+233544660316"
                className="flex items-center justify-between rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 hover:border-[#2B40B6]"
              >
                <span className="font-mono font-semibold text-[#151515]">Telephone: +233544660316</span>
                <Phone className="h-4 w-4 text-[#2B40B6]" />
              </a>
              <a
                href="https://wa.me/233544660316"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 hover:border-[#2B40B6]"
              >
                <span className="font-mono font-semibold text-[#151515]">WhatsApp: +233544660316</span>
                <MessageCircle className="h-4 w-4 text-[#2B40B6]" />
              </a>
              <a
                href="mailto:megaprophetgyan@gmail.com"
                className="flex items-center justify-between rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 hover:border-[#2B40B6]"
              >
                <span className="font-medium text-[#151515]">Email: megaprophetgyan@gmail.com</span>
                <Mail className="h-4 w-4 text-[#2B40B6]" />
              </a>
            </div>
          </div>

          <div className="rounded-xl border border-[#0B0B60] bg-gradient-to-br from-[#0B0B60] to-[#2B40B6] p-6 text-white space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/80">
              <ShieldAlert className="h-4 w-4" /> Channel 2 · Confidential Counselling &amp; Child Safety
            </div>
            <h2 className="font-display text-xl font-bold text-white">
              Professional Guidance Privacy &amp; Minor Protection
            </h2>
            <ul className="space-y-2.5 text-sm text-[#F2F2F2]">
              <li>· Strictly separated from general administrative support and advertising operations.</li>
              <li>· Approved guidance counsellors maintain confidential session notes isolated from public lookups and non-counselling staff.</li>
              <li>· Under Ghana’s Data Protection Act, 2012 (Act 843), minors under 18 require verified parent/guardian consent before counselling appointments are scheduled.</li>
              <li>· EduTrust Ghana is for educational and career guidance; urgent medical or psychological emergencies should contact a nearby hospital or Ghana Health Service helpline immediately.</li>
            </ul>
            <button
              type="button"
              onClick={() => setSubTab('booking')}
              className="rounded-lg bg-white px-4 py-2 text-xs font-semibold text-[#0B0B60] hover:bg-[#F2F2F2] cursor-pointer"
            >
              Open Confidential Booking Form
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
