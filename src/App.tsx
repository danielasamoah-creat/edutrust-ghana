import React, {useCallback, useEffect, useState} from 'react';
import {
  ArrowRight,
  BookOpen,
  Building2,
  Calendar,
  ClipboardCheck,
  ClipboardList,
  Compass,
  GraduationCap,
  Headset,
  Home,
  Layers,
  Library,
  MapPin,
  Menu,
  Microscope,
  School as SchoolIcon,
  SlidersHorizontal,
  Trophy,
  Users,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import type {AuthUser, DirectorySection, Programme, School, Subject, SubjectCombination} from './types';
import {SchoolsModule} from './components/SchoolsModule';
import {StudentGuidanceModule, type StudentGuidanceTab} from './components/StudentGuidanceModule';
import {ResultsCheckerModule} from './components/ResultsCheckerModule';
import {CounsellingModule} from './components/CounsellingModule';
import {LearningCentreModule} from './components/LearningCentreModule';
import {OpportunitiesModule} from './components/OpportunitiesModule';
import {ProspectusModule} from './components/ProspectusModule';
import {HelpPoliciesModule} from './components/HelpPoliciesModule';
import {AdminWorkspace} from './components/AdminWorkspace';
import {AuthModal} from './components/AuthModal';
import {ErrorBoundary} from './components/ErrorBoundary';
import {OfflineIndicator, PWAInstallButton} from './components/PWAInstallButton';
import {AdBanner} from './components/AdBanner';

type MainSection =
  | 'home'
  | 'schools'
  | 'results-checker'
  | 'guidance'
  | 'counselling'
  | 'learning-centre'
  | 'opportunities'
  | 'prospectus'
  | 'help'
  | 'admin';

export default function App() {
  const [section, setSection] = useState<MainSection>('home');
  const [schoolsSectionTab, setSchoolsSectionTab] = useState<DirectorySection | 'All'>('SHS');
  const [guidanceTab, setGuidanceTab] = useState<StudentGuidanceTab>('programmes');
  const [resultsExamTab, setResultsExamTab] = useState<'bece' | 'wassce'>('bece');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [bootstrapRequired, setBootstrapRequired] = useState(false);
  const [emailResetAvailable, setEmailResetAvailable] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [overview, setOverview] = useState<{
    counts: {
      schools: number;
      shs: number;
      tvetSchools: number;
      technicalUniversities?: number;
      otherInstitutions?: number;
      dedicatedStem: number;
      stemSchools: number;
      verifiedCount?: number;
      provisionalCount?: number;
      unverifiedCount?: number;
      programmes: number;
      stem: number;
      tvet: number;
      careers: number;
      learningResources?: number;
      opportunitiesActive?: number;
      approvedCounsellors?: number;
      regions: number;
    };
    settings: Record<string, string>;
  } | null>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [combinations, setCombinations] = useState<SubjectCombination[]>([]);

  const loadPublicData = useCallback(async () => {
    try {
      const [ovRes, scRes, prRes] = await Promise.all([
        fetch('/api/public/overview'),
        fetch('/api/public/schools'),
        fetch('/api/public/programmes'),
      ]);
      if (ovRes.ok) setOverview(await ovRes.json());
      if (scRes.ok) {
        const scData = await scRes.json();
        setSchools(scData.schools || []);
      }
      if (prRes.ok) {
        const prData = await prRes.json();
        setProgrammes(prData.programmes || []);
        setSubjects(prData.subjects || []);
        setCombinations(prData.combinations || []);
      }
    } catch {
      // keep existing cached state when offline
    }
  }, []);

  const loadAuthState = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        setUser(data.user || null);
        setBootstrapRequired(Boolean(data.bootstrapRequired));
        setEmailResetAvailable(Boolean(data.emailResetAvailable));
      }
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    loadPublicData();
    loadAuthState();
  }, [loadPublicData, loadAuthState]);

  const navigateTo = (target: string) => {
    if (target === 'schools-shs') {
      setSchoolsSectionTab('SHS');
      setSection('schools');
    } else if (target === 'schools-tvet') {
      setSchoolsSectionTab('TVET');
      setSection('schools');
    } else if (target === 'schools-tu') {
      setSchoolsSectionTab('Technical University');
      setSection('schools');
    } else if (target === 'schools-stem') {
      setSchoolsSectionTab('STEM');
      setSection('schools');
    } else if (target === 'schools-other') {
      setSchoolsSectionTab('Other Institutions');
      setSection('schools');
    } else if (target === 'schools-all') {
      setSchoolsSectionTab('All');
      setSection('schools');
    } else if (target === 'programmes') {
      setGuidanceTab('programmes');
      setSection('guidance');
    } else if (target === 'stem') {
      setGuidanceTab('stem');
      setSection('guidance');
    } else if (target === 'tvet') {
      setGuidanceTab('tvet');
      setSection('guidance');
    } else if (target === 'careers') {
      setGuidanceTab('careers');
      setSection('guidance');
    } else if (target === 'tools' || target === 'student-guidance-selection') {
      setGuidanceTab('selection');
      setSection('guidance');
    } else if (target === 'student-guidance-combos') {
      setGuidanceTab('combinations');
      setSection('guidance');
    } else if (target === 'results-bece') {
      setResultsExamTab('bece');
      setSection('results-checker');
    } else if (target === 'results-wassce') {
      setResultsExamTab('wassce');
      setSection('results-checker');
    } else if (target === 'results-checker') {
      setSection('results-checker');
    } else if (target === 'guidance') {
      setGuidanceTab('programmes');
      setSection('guidance');
    } else {
      const allowed: MainSection[] = [
        'home',
        'schools',
        'results-checker',
        'guidance',
        'counselling',
        'learning-centre',
        'opportunities',
        'prospectus',
        'help',
        'admin',
      ];
      if (!allowed.includes(target as MainSection)) return;
      if (target === 'schools') setSchoolsSectionTab('All');
      setSection(target as MainSection);
    }
    setMobileMenuOpen(false);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', {method: 'POST'});
    } finally {
      setUser(null);
      if (section === 'admin') setSection('home');
    }
  };

  const navItems: Array<{id: MainSection; target: string; label: string; icon: LucideIcon}> = [
    {id: 'home', target: 'home', label: 'Home', icon: Home},
    {id: 'schools', target: 'schools-all', label: 'Institutions', icon: SchoolIcon},
    {id: 'results-checker', target: 'results-checker', label: 'Results Checker', icon: ClipboardCheck},
    {id: 'guidance', target: 'guidance', label: 'Guidance', icon: Compass},
    {id: 'counselling', target: 'counselling', label: 'Counselling', icon: Users},
    {id: 'learning-centre', target: 'learning-centre', label: 'Learning', icon: BookOpen},
    {id: 'opportunities', target: 'opportunities', label: 'Opportunities', icon: Trophy},
    {id: 'prospectus', target: 'prospectus', label: 'Admission', icon: ClipboardList},
    {id: 'help', target: 'help', label: 'Support', icon: Headset},
  ];

  const drawerItems: Array<{id: string; label: string; icon: LucideIcon}> = [
    {id: 'home', label: 'Home Overview', icon: Home},
    {id: 'results-checker', label: 'BECE & WASSCE Results Checker', icon: ClipboardCheck},
    {id: 'schools-all', label: 'Explore Institutions (All 23 Categories)', icon: Layers},
    {id: 'schools-shs', label: 'SHS Directory', icon: SchoolIcon},
    {id: 'schools-tvet', label: 'Pre-Tertiary TVET Directory', icon: Wrench},
    {id: 'schools-tu', label: 'Technical Universities (GTEC)', icon: GraduationCap},
    {id: 'schools-stem', label: 'STEM Schools Directory', icon: Microscope},
    {id: 'schools-other', label: 'Other Training Institutions', icon: Building2},
    {id: 'guidance', label: 'Student Guidance (Programmes, STEM, TVET, Careers)', icon: Compass},
    {id: 'tools', label: 'BECE Selection & Subject Checkers', icon: SlidersHorizontal},
    {id: 'counselling', label: 'Career Guidance & Counselling Centre', icon: Users},
    {id: 'learning-centre', label: 'Learning Centre (Notes & Past Questions)', icon: BookOpen},
    {id: 'opportunities', label: 'Scholarships & Opportunities', icon: Trophy},
    {id: 'prospectus', label: 'Admission Resources & Prospectus Checklist', icon: ClipboardList},
    {id: 'help', label: 'Help, Support & 9 Public Policies', icon: Headset},
  ];

  const kpiStats: Array<{
    title: string;
    value: string | number;
    sub: string;
    icon: LucideIcon;
    iconTone: string;
  }> = [
    {
      title: 'Verified & Active Institutions',
      value: overview?.counts.schools ?? schools.length,
      sub: `${overview?.counts.verifiedCount ?? 120} verified · ${overview?.counts.shs ?? 0} SHS · ${overview?.counts.tvetSchools ?? 0} TVET · ${overview?.counts.technicalUniversities ?? 10} TU`,
      icon: SchoolIcon,
      iconTone: 'border-[#2B40B6]/20 bg-[#2B40B6]/10 text-[#2B40B6]',
    },
    {
      title: 'Ghana Regions',
      value: overview?.counts.regions ?? 16,
      sub: 'All 16 administrative regions covered',
      icon: MapPin,
      iconTone: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    },
    {
      title: 'Programmes & Courses',
      value:
        (overview?.counts.programmes ?? programmes.length) +
        (overview?.counts.stem ?? 12) +
        (overview?.counts.tvet ?? 17),
      sub: 'SHS programmes, STEM fields & CTVET trades',
      icon: BookOpen,
      iconTone: 'border-sky-200 bg-sky-50 text-sky-700',
    },
    {
      title: 'Learning Resources',
      value: overview?.counts.learningResources ?? 11,
      sub: 'Free study notes & exam prep categories',
      icon: Library,
      iconTone: 'border-indigo-200 bg-indigo-50 text-indigo-700',
    },
    {
      title: 'Active Scholarships',
      value: overview?.counts.opportunitiesActive ?? 0,
      sub: 'Verified scholarships & bursary calls',
      icon: Trophy,
      iconTone: 'border-amber-200 bg-amber-50 text-amber-700',
    },
  ];

  const featureCards: Array<{
    id: string;
    title: string;
    desc: string;
    icon: LucideIcon;
    iconTone: string;
    accent?: boolean;
  }> = [
    {
      id: 'results-checker',
      title: 'BECE & WASSCE Results Checker',
      desc: 'Official WAEC Ghana portal links for BECE & WASSCE results, step-by-step instructions, grade interpretation, FAQs & next-step guidance.',
      icon: ClipboardCheck,
      iconTone: 'border-[#D4AF37]/60 bg-[#D4AF37]/15 text-[#F2D06B]',
      accent: true,
    },
    {
      id: 'schools-all',
      title: 'Explore Institutions & Compare',
      desc: 'Browse SHS, TVET, STEM, Technical Universities, and 23 Ghanaian institutional categories with 4-school comparison.',
      icon: SchoolIcon,
      iconTone: 'border-[#2B40B6]/20 bg-[#2B40B6]/10 text-[#2B40B6]',
    },
    {
      id: 'guidance',
      title: 'Student Guidance Hub',
      desc: 'Explore 7 SHS programmes, STEM Learning Hub, 17 CTVET trades, Career Pathways, BECE Selection & Subject Checkers.',
      icon: Compass,
      iconTone: 'border-indigo-200 bg-indigo-50 text-indigo-700',
    },
    {
      id: 'counselling',
      title: 'Career Guidance & Counselling',
      desc: 'Take the interactive Career Assessment Tool, read 10 guidance topics, or book confidential guidance with guardian safeguards.',
      icon: Users,
      iconTone: 'border-teal-200 bg-teal-50 text-teal-700',
    },
    {
      id: 'learning-centre',
      title: 'Learning Centre',
      desc: 'Study notes, BECE & WASSCE preparation guides, STEM & digital skills across 11 Ghanaian learning categories.',
      icon: BookOpen,
      iconTone: 'border-sky-200 bg-sky-50 text-sky-700',
    },
    {
      id: 'opportunities',
      title: 'Scholarships & Opportunities',
      desc: 'Verified scholarships, bursaries, apprenticeships, internships, and competitions with transparent deadlines.',
      icon: Trophy,
      iconTone: 'border-amber-200 bg-amber-50 text-amber-700',
    },
    {
      id: 'prospectus',
      title: 'Admission Resources',
      desc: 'Interactive Boarding & Day checklists, official prospectus PDFs, reporting notes, and Parent/Student FAQs.',
      icon: ClipboardList,
      iconTone: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    },
    {
      id: 'schools-stem',
      title: 'STEM & Tech Universities',
      desc: 'Dedicated national STEM schools alongside all 10 GTEC-accredited public Technical Universities.',
      icon: Microscope,
      iconTone: 'border-violet-200 bg-violet-50 text-violet-700',
    },
    {
      id: 'help',
      title: 'Help, Support & Policies',
      desc: 'Submit support enquiries or review our 9 transparent policies including Ghana Data Protection & Child Protection.',
      icon: Headset,
      iconTone: 'border-[#2B40B6]/20 bg-[#2B40B6]/10 text-[#0B0B60]',
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F2F2F2] text-[#151515]">
      {/* 3-Zone Deep Navy Top Navigation */}
      <header className="no-print sticky top-0 z-40 border-b border-white/15 bg-[#0B0B60] text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/icon.svg"
              alt="EduTrust Ghana"
              className="h-8 w-8 rounded-lg border border-[#D4AF37]/45 object-contain"
            />
            <span className="font-display text-lg font-bold tracking-tight text-white">EduTrust Ghana</span>
          </button>

          {/* Zone 2: Public Platform Sections */}
          <nav aria-label="Main Navigation" className="hidden xl:flex items-center gap-1 2xl:gap-2 text-xs font-medium text-[#E0E0E1]">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.target)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-white font-semibold'
                      : 'hover:text-white'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-[#F2D06B]' : 'opacity-90'}`} />
                  <span className={isActive ? 'underline decoration-[#D4AF37] decoration-2 underline-offset-4' : ''}>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action & Responsive Drawer Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => (user ? navigateTo('admin') : setShowAuthModal(true))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-[#2B40B6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#3850D0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Users className="h-3.5 w-3.5 shrink-0" />
              <span>{user ? 'Dashboard' : 'Staff Portal'}</span>
            </button>

            <button
              type="button"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rounded-lg border border-white/25 p-2 text-white hover:bg-white/10 xl:hidden cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Tablet & Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-white/15 bg-[#0B0B60] px-4 py-3 xl:hidden">
            <div className="grid grid-cols-1 gap-1 text-sm font-medium text-[#E0E0E1] sm:grid-cols-2">
              {drawerItems.map((item) => {
                const Icon = item.icon;
                const isActive =
                  section === item.id ||
                  (item.id.startsWith('schools-') && section === 'schools' &&
                    ((item.id === 'schools-all' && schoolsSectionTab === 'All') ||
                      (item.id === 'schools-shs' && schoolsSectionTab === 'SHS') ||
                      (item.id === 'schools-tvet' && schoolsSectionTab === 'TVET') ||
                      (item.id === 'schools-tu' && schoolsSectionTab === 'Technical University') ||
                      (item.id === 'schools-stem' && schoolsSectionTab === 'STEM') ||
                      (item.id === 'schools-other' && schoolsSectionTab === 'Other Institutions')));
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-colors cursor-pointer ${
                      isActive ? 'bg-[#2B40B6] text-white font-semibold' : 'hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0 text-[#F2D06B]" />
                    <span className="min-w-0 truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <ErrorBoundary>
        {/* HOME / PUBLIC OVERVIEW */}
        {section === 'home' && (
          <div className="space-y-10">
            {/* Hero 2-Column Balanced Split */}
            <section className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
              <div className="flex flex-col justify-center rounded-2xl border border-[#E0E0E1] bg-white p-6 sm:p-10 lg:col-span-7">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                  EduTrust Ghana · Your Trusted Partner in Education
                </p>
                <h1 className="mt-3 font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#151515] leading-[1.12]">
                  Discover. Learn. Choose. Succeed.
                </h1>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-[#424248]">
                  Supporting Basic school pupils, BECE candidates, SHS &amp; TVET students, WASSCE graduates, tertiary applicants, parents, teachers, and counsellors across Ghana—explore verified institutions, access official BECE &amp; WASSCE results portals, compare programmes, take career assessments, study free resources, and find scholarships.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigateTo('results-checker')}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37] bg-[#0B0B60] px-5 py-3 text-sm font-semibold text-white hover:bg-[#2B40B6] transition-colors cursor-pointer"
                  >
                    <ClipboardCheck className="h-4 w-4 shrink-0 text-[#F2D06B]" />
                    <span>BECE &amp; WASSCE Results Checker</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('schools-all')}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#2B40B6] px-5 py-3 text-sm font-semibold text-white hover:bg-[#0B0B60] transition-colors cursor-pointer"
                  >
                    <SchoolIcon className="h-4 w-4 shrink-0" />
                    <span>Explore Institutions</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('tools')}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-5 py-3 text-sm font-semibold text-[#151515] hover:border-[#2B40B6]/50 hover:bg-white transition-colors cursor-pointer"
                  >
                    <Compass className="h-4 w-4 shrink-0 text-[#2B40B6]" />
                    <span>Selection &amp; Subject Checkers</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('counselling')}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#2B40B6]/40 bg-white px-5 py-3 text-sm font-semibold text-[#2B40B6] hover:bg-[#2B40B6]/5 transition-colors cursor-pointer"
                  >
                    <Calendar className="h-4 w-4 shrink-0" />
                    <span>Career Assessment &amp; Counselling</span>
                  </button>
                  <PWAInstallButton />
                </div>
              </div>

              <div className="relative min-h-64 overflow-hidden rounded-2xl border border-[#E0E0E1] bg-gradient-to-br from-[#0B0B60] to-[#2B40B6] lg:col-span-5">
                <img
                  src="/src/assets/images/hero_ghana_shs_campus_1794936046686.jpg"
                  alt="Ghanaian senior high school students studying together in a bright school library"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0B60]/45 via-transparent to-[#0B0B60]/10"
                />
              </div>
            </section>

            {/* Claim-to-Proof Real Database KPI Strip */}
            <section aria-label="Platform Statistics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {kpiStats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div
                    key={stat.title}
                    className="flex items-center gap-3.5 rounded-xl border border-[#E0E0E1] bg-white p-4 sm:p-5 last:sm:col-span-2 last:lg:col-span-1"
                  >
                    <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${stat.iconTone}`}>
                      <Icon className="h-5 w-5 shrink-0" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-[#4B4B52]">{stat.title}</div>
                      <div className="mt-0.5 font-mono text-2xl font-bold text-[#2B40B6] tabular-nums leading-tight">
                        {stat.value}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-[#5A5A62]">{stat.sub}</div>
                    </div>
                  </div>
                );
              })}
            </section>

            {/* Core 9 Platform Sections Showcase */}
            <section aria-label="Core Platform Modules" className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {featureCards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => navigateTo(card.id)}
                    className={`group flex flex-col sm:flex-row items-center gap-4 rounded-xl border p-5 text-center sm:text-left transition-colors cursor-pointer ${
                      card.accent
                        ? 'border-[#D4AF37] bg-[#0B0B60] text-white hover:bg-[#2B40B6]'
                        : 'border-[#E0E0E1] bg-white hover:border-[#2B40B6]'
                    }`}
                  >
                    <div
                      className={`flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-xl border ${card.iconTone}`}
                    >
                      <Icon className="h-5 w-5 sm:h-6 sm:w-6 shrink-0" />
                    </div>

                    <div className="flex w-full min-w-0 flex-1 flex-col justify-between self-stretch text-center sm:text-left">
                      <div>
                        <h2
                          className={`font-display text-base font-semibold leading-snug ${
                            card.accent ? 'text-[#F2D06B]' : 'text-[#151515]'
                          }`}
                        >
                          {card.title}
                        </h2>
                        <p
                          className={`mt-1.5 text-xs leading-relaxed ${
                            card.accent ? 'text-[#F2F2F2]' : 'text-[#424248]'
                          }`}
                        >
                          {card.desc}
                        </p>
                      </div>
                      <span
                        className={`mt-4 inline-flex items-center justify-center sm:justify-start gap-1.5 text-xs font-semibold ${
                          card.accent ? 'text-white' : 'text-[#2B40B6]'
                        }`}
                      >
                        <span>Learn More</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </section>

            <AdBanner placement="School Directory" onNavigateSection={navigateTo} />

            {/* Independence & Official Verification Disclaimer Dark Highlight Band */}
            <section className="rounded-xl border border-[#0B0B60] bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] p-5 text-xs leading-relaxed text-[#F2F2F2]">
              <strong className="text-white">Independent Educational Guidance Notice: </strong>
              {overview?.settings.independence_disclaimer ||
                'EduTrust Ghana is an independent educational guidance platform. It is not owned, approved, or endorsed by WAEC, GES, NaCCA, NaSIA, CTVET, GTEC, or CSSPS. Always confirm current official prospectuses, results, fees, cut-off criteria, and placement notices directly with your institution and official authorities.'}
            </section>
          </div>
        )}

        {section === 'results-checker' && (
          <ResultsCheckerModule
            initialExamTab={resultsExamTab}
            onNavigateSection={navigateTo}
          />
        )}

        {section === 'schools' && (
          <SchoolsModule
            programmes={programmes}
            user={user}
            initialDirectorySection={schoolsSectionTab}
            onNavigateSection={navigateTo}
          />
        )}

        {section === 'guidance' && (
          <StudentGuidanceModule
            initialTab={guidanceTab}
            schools={schools}
            programmes={programmes}
            subjects={subjects}
            combinations={combinations}
            onNavigateSection={navigateTo}
          />
        )}

        {section === 'counselling' && <CounsellingModule onNavigateSection={navigateTo} />}

        {section === 'learning-centre' && <LearningCentreModule onNavigateSection={navigateTo} />}

        {section === 'opportunities' && <OpportunitiesModule onNavigateSection={navigateTo} />}

        {section === 'prospectus' && (
          <ProspectusModule schools={schools} onNavigateSection={navigateTo} />
        )}

        {section === 'help' && <HelpPoliciesModule />}

        {section === 'admin' && user && (
          <AdminWorkspace
            user={user}
            programmes={programmes}
            onLogout={handleLogout}
            onRefreshPublicData={loadPublicData}
            onRefreshUser={loadAuthState}
          />
        )}
        </ErrorBoundary>
      </main>

      {/* Deep Navy Footer */}
      <footer className="no-print border-t border-white/15 bg-[#0B0B60] py-8 text-[#F2F2F2]">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <img src="/icon.svg" alt="EduTrust Ghana" className="h-6 w-6 rounded-md border border-[#D4AF37]/45 object-contain" />
              <span className="font-display text-sm font-bold text-white">EduTrust Ghana</span>
              <span className="text-xs text-[#F2D06B]">· Discover. Learn. Choose. Succeed.</span>
            </div>
            <p className="mt-1.5 text-xs text-[#E0E0E1]">
              Your Trusted Partner in Education · General Support Helpline: +233544660316 · megaprophetgyan@gmail.com
            </p>
          </div>

          <div className="flex flex-wrap gap-4 text-xs font-medium text-[#E0E0E1]">
            <button type="button" onClick={() => navigateTo('results-checker')} className="text-[#F2D06B] hover:text-white cursor-pointer">
              Results Checker
            </button>
            <button type="button" onClick={() => navigateTo('schools-all')} className="hover:text-white cursor-pointer">
              Institutions
            </button>
            <button type="button" onClick={() => navigateTo('guidance')} className="hover:text-white cursor-pointer">
              Student Guidance
            </button>
            <button type="button" onClick={() => navigateTo('counselling')} className="hover:text-white cursor-pointer">
              Counselling
            </button>
            <button type="button" onClick={() => navigateTo('learning-centre')} className="hover:text-white cursor-pointer">
              Learning Centre
            </button>
            <button type="button" onClick={() => navigateTo('opportunities')} className="hover:text-white cursor-pointer">
              Opportunities
            </button>
            <button type="button" onClick={() => navigateTo('prospectus')} className="hover:text-white cursor-pointer">
              Admission Resources
            </button>
            <button type="button" onClick={() => navigateTo('help')} className="hover:text-white cursor-pointer">
              Support &amp; 9 Public Policies
            </button>
          </div>
        </div>
      </footer>

      {showAuthModal && (
        <AuthModal
          bootstrapRequired={bootstrapRequired}
          emailResetAvailable={emailResetAvailable}
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={(authUser) => {
            setUser(authUser);
            setBootstrapRequired(false);
            setShowAuthModal(false);
            setSection('admin');
          }}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}

