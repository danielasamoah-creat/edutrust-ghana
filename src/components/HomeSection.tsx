import React, {useEffect, useState} from 'react';
import {
  ArrowRight,
  Calendar,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  Headset,
  LogIn,
  Megaphone,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Trophy,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  PlatformAnnouncement,
  Programme,
  School,
  StudentProgressSummary,
} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {pushBackInterceptor} from '../utils/nativeBridge';
import {AdBanner} from './AdBanner';
import {PWAInstallButton} from './PWAInstallButton';
import type {SearchNavigateOptions} from './AppShell';

const HERO_STUDENTS_SCHOOL_IMAGE =
  '/src/assets/images/banner_ghana_students_school_1796768791075.jpg';
const HERO_FALLBACK_IMAGE =
  '/src/assets/images/hero_ghana_shs_campus_1794936046686.jpg';

export interface PublicOverviewData {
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
  regions?: string[];
  settings: Record<string, string>;
}

interface HomeSectionProps {
  overview: PublicOverviewData | null;
  schools: School[];
  programmes: Programme[];
  announcements: PlatformAnnouncement[];
  user: AuthUser | null;
  progressSummary: StudentProgressSummary | null;
  progressLoading?: boolean;
  onOpenAuth: () => void;
  onNavigate: (target: string, options?: SearchNavigateOptions) => void;
}

/** Crisp solid white card icons styled to match the approved reference screenshot */
const SchoolCardIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="h-11 w-11 sm:h-12 sm:w-12 text-white" fill="none" aria-hidden="true">
    {/* Small flag on roof */}
    <path d="M24 6V12" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M24 6.5L30 8.5L24 10.8V6.5Z" fill="currentColor" />
    {/* Center gable building */}
    <path d="M15 21L24 12.5L33 21V40H15V21Z" fill="currentColor" />
    {/* Left & right wings */}
    <path d="M7 26L15 22V40H7V26Z" fill="currentColor" />
    <path d="M41 26L33 22V40H41V26Z" fill="currentColor" />
    {/* Clock / crest circle */}
    <circle cx="24" cy="21" r="2.6" fill="#0069EB" />
    {/* Windows & central arched doorway */}
    <path d="M21 40V32.5C21 30.8 22.3 29.5 24 29.5C25.7 29.5 27 30.8 27 32.5V40H21Z" fill="#0069EB" />
    <rect x="10" y="29" width="2.6" height="3.2" rx="0.5" fill="#0069EB" />
    <rect x="10" y="34" width="2.6" height="3.2" rx="0.5" fill="#0069EB" />
    <rect x="35.4" y="29" width="2.6" height="3.2" rx="0.5" fill="#0069EB" />
    <rect x="35.4" y="34" width="2.6" height="3.2" rx="0.5" fill="#0069EB" />
    <rect x="17.5" y="25.5" width="2.2" height="2.6" rx="0.4" fill="#0069EB" />
    <rect x="28.3" y="25.5" width="2.2" height="2.6" rx="0.4" fill="#0069EB" />
    {/* Ground base line */}
    <path d="M5 40.5H43" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

const OpenBookCardIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="h-11 w-11 sm:h-12 sm:w-12 text-white" fill="none" aria-hidden="true">
    {/* Outer lower cover fold */}
    <path
      d="M7 15.5V36C12 34.5 18 35.2 24 38.5C30 35.2 36 34.5 41 36V15.5"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Solid left page */}
    <path
      d="M10 12C15 11 20 12.2 23.2 15V34.2C19.6 31.8 14.8 31 10 32V12Z"
      fill="currentColor"
    />
    {/* Solid right page */}
    <path
      d="M38 12C33 11 28 12.2 24.8 15V34.2C28.4 31.8 33.2 31 38 32V12Z"
      fill="currentColor"
    />
  </svg>
);

const ExamClipboardCardIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="h-11 w-11 sm:h-12 sm:w-12 text-white" fill="none" aria-hidden="true">
    {/* Clip head */}
    <rect x="18" y="7" width="12" height="5.5" rx="2.75" fill="currentColor" />
    <circle cx="24" cy="9.4" r="1.2" fill="#149A2B" />
    {/* Solid clipboard body */}
    <rect x="11.5" y="10.5" width="25" height="30.5" rx="3.8" fill="currentColor" />
    {/* 3 checkmarks + lines */}
    <path d="M16.5 19.5L18.4 21.4L21.8 17.6" stroke="#149A2B" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M25 19.5H31.5" stroke="#149A2B" strokeWidth="2.3" strokeLinecap="round" />
    <path d="M16.5 26.5L18.4 28.4L21.8 24.6" stroke="#149A2B" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M25 26.5H31.5" stroke="#149A2B" strokeWidth="2.3" strokeLinecap="round" />
    <path d="M16.5 33.5L18.4 35.4L21.8 31.6" stroke="#149A2B" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M25 33.5H31.5" stroke="#149A2B" strokeWidth="2.3" strokeLinecap="round" />
  </svg>
);

const SignpostCardIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="h-11 w-11 sm:h-12 sm:w-12 text-white" fill="none" aria-hidden="true">
    {/* Vertical pole */}
    <rect x="22.1" y="8" width="3.8" height="33" rx="1.9" fill="currentColor" />
    {/* Top right-pointing sign */}
    <path d="M13 12.5H33.5L38.5 16.5L33.5 20.5H13C12.2 20.5 11.5 19.8 11.5 19V14C11.5 13.2 12.2 12.5 13 12.5Z" fill="currentColor" />
    {/* Lower left-pointing sign */}
    <path d="M35 23.5H14.5L9.5 27.5L14.5 31.5H35C35.8 31.5 36.5 30.8 36.5 30V25C36.5 24.2 35.8 23.5 35 23.5Z" fill="currentColor" />
  </svg>
);

const ScienceFlaskCardIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="h-11 w-11 sm:h-12 sm:w-12 text-white" fill="none" aria-hidden="true">
    {/* Rim */}
    <path d="M18 9.5H30" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    {/* Flask outline */}
    <path
      d="M20.5 10V19.8L11.8 35.2C10.6 37.3 12.1 40 14.6 40H33.4C35.9 40 37.4 37.3 36.2 35.2L27.5 19.8V10"
      stroke="currentColor"
      strokeWidth="2.9"
      strokeLinejoin="round"
    />
    {/* Liquid inside lower flask */}
    <path
      d="M16.2 29.5C19 27.8 22 30.8 24.8 29.5C27.4 28.2 29.8 28.4 31.8 29.5L34.4 34.4C35.1 35.8 34.1 37.5 32.5 37.5H15.5C13.9 37.5 12.9 35.8 13.6 34.4L16.2 29.5Z"
      fill="currentColor"
    />
    {/* Bubbles */}
    <circle cx="22.5" cy="24.5" r="1.4" fill="currentColor" />
    <circle cx="26.2" cy="22" r="1.1" fill="currentColor" />
  </svg>
);

/** Ascending solid green 3-bar progress chart icon matching approved reference */
const GreenProgressChartIcon: React.FC = () => (
  <svg viewBox="0 0 28 28" className="h-6 w-6 sm:h-7 sm:w-7 shrink-0" fill="none" aria-hidden="true">
    <rect x="3" y="16" width="5.5" height="9" rx="1.6" fill="#169B2B" />
    <rect x="11.2" y="10.5" width="5.5" height="14.5" rx="1.6" fill="#169B2B" />
    <rect x="19.5" y="4.5" width="5.5" height="20.5" rx="1.6" fill="#169B2B" />
  </svg>
);

/** Solid blue megaphone icon matching approved reference */
const BlueMegaphoneIcon: React.FC = () => (
  <svg viewBox="0 0 28 28" className="h-6 w-6 sm:h-7 sm:w-7 shrink-0 text-[#0F52DC]" fill="none" aria-hidden="true">
    <path
      d="M21 5.5L10.5 10.5H5.8C4.8 10.5 4 11.3 4 12.3V15.7C4 16.7 4.8 17.5 5.8 17.5H7.2L8.8 22.4C9.1 23.2 9.9 23.7 10.7 23.5C11.5 23.2 12 22.4 11.8 21.6L10.6 17.5L21 22.5C21.8 22.9 22.8 22.3 22.8 21.4V6.6C22.8 5.7 21.8 5.1 21 5.5Z"
      fill="currentColor"
    />
    <path d="M25.2 10.5L26.5 9.6" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    <path d="M25.5 14H27" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    <path d="M25.2 17.5L26.5 18.4" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
  </svg>
);

interface ServiceCardDef {
  id: string;
  line1: string;
  line2: string;
  target: string;
  gradient: string;
  shadow: string;
  arrowBg: string;
  arrowColor: string;
  icon: React.ReactNode;
}

const SERVICE_CARDS: ServiceCardDef[] = [
  {
    id: 'find-schools',
    line1: 'Find',
    line2: 'Schools',
    target: 'schools-all',
    gradient: 'bg-gradient-to-b from-[#0E8BFF] to-[#005AE6] hover:from-[#067FF2] hover:to-[#004EC9]',
    shadow: 'shadow-[0_6px_16px_-4px_rgba(0,90,230,0.4)]',
    arrowBg: 'bg-white/25 group-hover:bg-white/35',
    arrowColor: 'text-white',
    icon: <SchoolCardIcon />,
  },
  {
    id: 'learning-centre',
    line1: 'Learning',
    line2: 'Centre',
    target: 'learning-centre',
    gradient: 'bg-gradient-to-b from-[#FFA200] to-[#F77000] hover:from-[#F29600] hover:to-[#E06300]',
    shadow: 'shadow-[0_6px_16px_-4px_rgba(247,112,0,0.4)]',
    arrowBg: 'bg-white/30 group-hover:bg-white/40',
    arrowColor: 'text-[#8C3D00]',
    icon: <OpenBookCardIcon />,
  },
  {
    id: 'exams-practice',
    line1: 'Exams &',
    line2: 'Practice',
    target: 'results-checker',
    gradient: 'bg-gradient-to-b from-[#20B838] to-[#0E8C23] hover:from-[#1BA831] hover:to-[#0A7A1D]',
    shadow: 'shadow-[0_6px_16px_-4px_rgba(14,140,35,0.38)]',
    arrowBg: 'bg-white/30 group-hover:bg-white/40',
    arrowColor: 'text-[#084F14]',
    icon: <ExamClipboardCardIcon />,
  },
  {
    id: 'career-guidance',
    line1: 'Career',
    line2: 'Guidance',
    target: 'counselling',
    gradient: 'bg-gradient-to-b from-[#A052FF] to-[#7428E8] hover:from-[#9241F5] hover:to-[#631DD1]',
    shadow: 'shadow-[0_6px_16px_-4px_rgba(116,40,232,0.38)]',
    arrowBg: 'bg-white/30 group-hover:bg-white/40',
    arrowColor: 'text-[#3C1080]',
    icon: <SignpostCardIcon />,
  },
  {
    id: 'stem-tvet',
    line1: 'STEM & TVET',
    line2: 'Opportunities',
    target: 'stem',
    gradient: 'bg-gradient-to-b from-[#00B8CC] to-[#008B9D] hover:from-[#00A8BA] hover:to-[#00798A]',
    shadow: 'shadow-[0_6px_16px_-4px_rgba(0,139,157,0.38)]',
    arrowBg: 'bg-white/30 group-hover:bg-white/40',
    arrowColor: 'text-[#004A54]',
    icon: <ScienceFlaskCardIcon />,
  },
];

function formatDateLabel(raw?: string): string {
  if (!raw) return '';
  const clean = raw.trim();
  const parsed = new Date(clean.includes('T') ? clean : `${clean.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return clean.slice(0, 10);
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const HomeSection: React.FC<HomeSectionProps> = ({
  overview,
  schools,
  programmes,
  announcements,
  user,
  progressSummary,
  progressLoading = false,
  onOpenAuth,
  onNavigate,
}) => {
  const [heroImgSrc, setHeroImgSrc] = useState<string>(HERO_STUDENTS_SCHOOL_IMAGE);
  const [heroImgHidden, setHeroImgHidden] = useState(false);

  const [selectedAnnouncement, setSelectedAnnouncement] = useState<PlatformAnnouncement | null>(null);
  const [allAnnouncementsOpen, setAllAnnouncementsOpen] = useState(false);

  // Close modals on Escape or Android Back
  useEffect(() => {
    if (!selectedAnnouncement && !allAnnouncementsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedAnnouncement) setSelectedAnnouncement(null);
        else setAllAnnouncementsOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    const unregisterBack = pushBackInterceptor(() => {
      if (selectedAnnouncement) {
        setSelectedAnnouncement(null);
        return true;
      }
      if (allAnnouncementsOpen) {
        setAllAnnouncementsOpen(false);
        return true;
      }
      return false;
    });
    return () => {
      document.removeEventListener('keydown', onKey);
      unregisterBack();
    };
  }, [selectedAnnouncement, allAnnouncementsOpen]);

  const handleHeroImgError = () => {
    if (heroImgSrc === HERO_STUDENTS_SCHOOL_IMAGE) {
      setHeroImgSrc(HERO_FALLBACK_IMAGE);
    } else {
      setHeroImgHidden(true);
    }
  };

  const totalSchoolsCount = overview?.counts.schools ?? schools.length;
  const totalRegionsCount = overview?.counts.regions ?? 16;
  const totalResourcesCount = overview?.counts.learningResources ?? 0;
  const totalProgrammesCount = overview?.counts.programmes ?? programmes.length;
  const totalOpportunitiesCount = overview?.counts.opportunitiesActive ?? 0;

  const visibleAnnouncements = announcements.slice(0, 3);
  const hasAnyProgress = Boolean(
    progressSummary &&
      (progressSummary.viewedResourcesCount > 0 ||
        progressSummary.examCompletedTasksCount > 0 ||
        progressSummary.examPracticeAttemptedCount > 0)
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 2. EXACT WIDE HORIZONTAL WELCOME BANNER */}
      <section
        aria-label="Welcome to EduTrust Ghana"
        className="relative overflow-hidden rounded-[20px] sm:rounded-[24px] bg-gradient-to-r from-[#02126A] via-[#042388] via-[44%] to-[#0B47C9] text-white shadow-[0_8px_24px_-8px_rgba(4,19,102,0.38)]"
      >
        {/* Subtle curved deep-navy rings behind the left side (matching reference backdrop) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 320"
          preserveAspectRatio="xMinYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-25 select-none"
        >
          <circle cx="110" cy="230" r="220" fill="none" stroke="#1E5BFF" strokeWidth="42" opacity="0.35" />
          <circle cx="150" cy="260" r="320" fill="none" stroke="#0C3FC4" strokeWidth="26" opacity="0.35" />
        </svg>

        {/* Two Smiling Ghanaian Students + Sunlit School Building Photograph (Right-anchored so thumbs-up, notebooks & school building all show clearly) */}
        {!heroImgHidden && (
          <div
            className="pointer-events-none absolute inset-y-0 right-0 hidden sm:block sm:w-[68%] md:w-[64%] lg:w-[60%]"
            aria-hidden="true"
          >
            <img
              src={heroImgSrc}
              alt=""
              onError={handleHeroImgError}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-[100%_30%]"
            />
            {/* Seamless horizontal blend from deep navy-royal blue left panel into sunlit campus */}
            <div className="absolute inset-0 bg-gradient-to-r from-[#042388] via-[#062E9C]/88 via-[30%] to-transparent to-[52%]" />
          </div>
        )}

        {/* Waving Ghana Flag Graphic on the Far Left */}
        <svg
          aria-hidden="true"
          viewBox="0 0 210 280"
          preserveAspectRatio="none"
          className="pointer-events-none absolute left-0 top-0 h-[168px] w-[102px] sm:h-full sm:w-[120px] md:w-[148px] lg:w-[185px] select-none"
        >
          <defs>
            <linearGradient id="ghFlagShade" x1="0" y1="0" x2="1" y2="0.25">
              <stop offset="0%" stopColor="#000000" stopOpacity="0.06" />
              <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#02126A" stopOpacity="0.38" />
            </linearGradient>
          </defs>
          {/* Red top wave */}
          <path
            d="M-6,18 C52,-12 118,-2 152,58 L138,108 C102,60 44,58 -6,96 Z"
            fill="#E51A1A"
          />
          {/* Gold middle wave */}
          <path
            d="M-6,95 C44,57 103,59 139,107 L160,152 C112,110 46,120 -6,178 Z"
            fill="#FCD116"
          />
          {/* Green bottom wave */}
          <path
            d="M-6,177 C46,119 113,109 161,151 L138,196 C92,164 42,188 -6,256 Z"
            fill="#00843D"
          />
          {/* Bold 5-pointed Black Star centered in Gold wave */}
          <polygon
            points="66,78 71.2,92.8 86.9,93.1 74.4,102.6 78.9,117.6 66,108.6 53.1,117.6 57.6,102.6 45.1,93.1 60.8,92.8"
            fill="#080B12"
            transform="rotate(-14 66 98)"
          />
          {/* Subtle fabric wave highlight/shadow */}
          <path
            d="M-6,18 C52,-12 118,-2 152,58 L161,151 L138,196 C92,164 42,188 -6,256 Z"
            fill="url(#ghFlagShade)"
          />
        </svg>

        {/* Banner Copy Layout (kept strictly in the left 58% navy zone so students are never obscured) */}
        <div className="relative z-10 flex flex-col sm:min-h-[192px] md:min-h-[224px] lg:min-h-[256px] sm:flex-row sm:items-center">
          <div className="py-6 pl-[102px] pr-4 sm:w-[60%] sm:py-7 sm:pl-[116px] sm:pr-4 md:w-[59%] md:py-9 md:pl-[142px] lg:w-[58%] lg:pl-[182px] xl:pl-[192px]">
            <h1 className="font-display text-[1.35rem] font-extrabold leading-[1.12] tracking-tight text-white drop-shadow-[0_1px_8px_rgba(2,18,106,0.55)] sm:text-[1.45rem] md:text-[1.8rem] lg:text-[2.2rem] xl:text-[2.45rem] xl:whitespace-nowrap">
              Welcome to <span className="text-[#FFD400]">EduTrust Ghana</span>
            </h1>
            <p className="mt-2 font-display text-[0.95rem] font-bold tracking-tight text-white drop-shadow-[0_1px_6px_rgba(2,18,106,0.5)] sm:mt-2 sm:text-[1.02rem] md:text-[1.22rem] lg:text-[1.5rem] xl:text-[1.68rem]">
              Discover. Learn. Choose. Succeed.
            </p>
            <p className="mt-1.5 text-[0.8rem] font-normal text-blue-50/95 sm:mt-1.5 sm:text-[0.85rem] md:text-[0.96rem] lg:text-[1.08rem]">
              Your trusted partner in education.
            </p>
          </div>

          {/* Mobile Students + School Building Photo Band (<640px) preserving clean text readability */}
          {!heroImgHidden && (
            <div className="relative h-44 w-full overflow-hidden sm:hidden">
              <img
                src={heroImgSrc}
                alt="Two smiling Ghanaian secondary school students in uniform in front of their school building"
                onError={handleHeroImgError}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover object-[76%_16%]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-b from-[#042182] via-transparent to-transparent"
              />
            </div>
          )}
        </div>
      </section>

      {/* 3. EXACT FIVE-COLOUR SERVICE CARD ARRANGEMENT (One row of 5 equal cards on sm+/tablet/desktop, smooth horizontal row on narrow phones) */}
      <section aria-label="Primary Service Cards">
        <div className="no-scrollbar -mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-1.5 sm:mx-0 sm:grid sm:grid-cols-5 sm:gap-3.5 sm:overflow-visible sm:px-0 sm:pb-0 lg:gap-4">
          {SERVICE_CARDS.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => onNavigate(card.target)}
              className={`group relative flex h-[132px] w-[42%] min-w-[144px] shrink-0 snap-start flex-col items-center justify-center rounded-[18px] px-3 pb-3 pt-2 text-center text-white transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.98] sm:h-[140px] sm:w-auto sm:min-w-0 lg:h-[156px] cursor-pointer ${card.gradient} ${card.shadow}`}
            >
              {/* Crisp solid white icon centered near top */}
              <div className="mb-1.5 transition-transform duration-150 group-hover:scale-105">
                {card.icon}
              </div>

              {/* Bold 2-line centered white label */}
              <span className="font-display text-[14px] font-bold leading-[1.18] tracking-tight text-white sm:text-[13.5px] md:text-[15px] lg:text-[16.5px] pr-2 sm:pr-0">
                <span className="block">{card.line1}</span>
                <span className="block">{card.line2}</span>
              </span>

              {/* Small circular right-arrow icon at bottom right */}
              <span
                aria-hidden="true"
                className={`absolute bottom-2.5 right-2.5 flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full transition-colors ${card.arrowBg}`}
              >
                <ArrowRight className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${card.arrowColor}`} strokeWidth={2.5} />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 4. EXACT TWO-PANEL LOWER SECTION (60% Left Announcements / 40% Right Your Progress) */}
      <section
        aria-label="Latest Announcements and Your Progress"
        className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-[3fr_2fr]"
      >
        {/* LEFT PANEL (~60%): Very Light Blue Background — Latest Announcements */}
        <div className="flex flex-col rounded-[18px] border border-[#D7E6FB] bg-[#EFF5FF] px-5 py-4 sm:px-6 sm:py-5 shadow-[0_2px_10px_rgba(10,36,120,0.04)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <BlueMegaphoneIcon />
              <h2 className="truncate font-display text-[17px] sm:text-[20px] font-extrabold tracking-tight text-[#0A1662]">
                Latest Announcements
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setAllAnnouncementsOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[13px] sm:text-[14px] font-bold text-[#0F52E6] transition-colors hover:text-[#0838A8] hover:underline cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="h-4 w-4" strokeWidth={2.4} />
            </button>
          </div>

          <div className="mt-4 flex flex-1 flex-col justify-center">
            {visibleAnnouncements.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#BCD4F6] bg-white/65 px-4 py-4 sm:px-5 sm:py-5">
                <div className="flex flex-wrap items-start gap-3">
                  <span className="inline-flex shrink-0 items-center rounded-full bg-[#FDE047] px-3.5 py-1 text-xs font-bold text-[#111827]">
                    Important
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-sm sm:text-[15px] font-bold text-[#0F172A]">
                      No published announcements at this time
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#2C3E73]">
                      Official educational notices published by EduTrust Ghana administrators will
                      appear here automatically.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate('results-checker')}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#0F52E6] hover:underline cursor-pointer"
                    >
                      <span>View Examination Notices</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-[#D4E3FA]">
                {visibleAnnouncements.map((ann) => (
                  <button
                    key={ann.id}
                    type="button"
                    onClick={() => setSelectedAnnouncement(ann)}
                    className="group flex w-full items-start gap-3.5 py-3 first:pt-1 last:pb-1 text-left transition-colors cursor-pointer"
                  >
                    <span className="mt-0.5 inline-flex shrink-0 items-center rounded-full bg-[#FDE047] px-3.5 py-1 text-xs font-bold text-[#111827] shadow-2xs">
                      Important
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-[14.5px] sm:text-[16px] font-bold leading-snug text-[#0F172A] group-hover:text-[#0F52E6] transition-colors">
                        {ann.title}
                      </p>
                      {ann.published_at && (
                        <p className="mt-1.5 tabular-nums inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium text-[#1E2E68]">
                          <Calendar className="h-3.5 w-3.5 text-[#1E2E68]" />
                          <span>{formatDateLabel(ann.published_at)}</span>
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANEL (~40%): Light Green Background — Your Progress (Real DB Data Only) */}
        <div className="flex flex-col rounded-[18px] border border-[#C3E6C6] bg-[#E4F6E6] px-5 py-4 sm:px-6 sm:py-5 shadow-[0_2px_10px_rgba(16,120,40,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <GreenProgressChartIcon />
              <h2 className="truncate font-display text-[17px] sm:text-[20px] font-extrabold tracking-tight text-[#0F172A]">
                Your Progress
              </h2>
            </div>
            {user && (
              <button
                type="button"
                onClick={() => onNavigate('my-space')}
                className="shrink-0 text-xs font-bold text-[#127A22] hover:underline cursor-pointer"
              >
                My Space
              </button>
            )}
          </div>

          <div className="mt-3.5 flex flex-1 flex-col justify-between">
            {!user ? (
              <div className="space-y-3">
                <p className="text-[13.5px] sm:text-[14px] font-bold text-[#0F172A]">
                  Learning Progress
                </p>
                {/* Empty honest bar track (never shows fabricated progress percentage when signed out) */}
                <div className="h-3.5 w-full overflow-hidden rounded-full bg-[#C7DFCA]" />
                <div className="flex items-center justify-center gap-2 pt-0.5 text-center">
                  <Trophy className="h-5 w-5 shrink-0 text-[#F5B400] fill-[#F5B400]" />
                  <span className="text-[13px] font-bold text-[#0F172A]">
                    Sign in to begin tracking your progress
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#06156B] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#0C249C] cursor-pointer"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span>Sign In</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('learning-centre')}
                    className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-xl bg-[#169B2B] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#117E22] cursor-pointer"
                  >
                    <span>Start Learning</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : progressLoading && !progressSummary ? (
              <div className="space-y-3 py-1 animate-pulse">
                <div className="h-4 w-32 rounded bg-[#C7DFCA]" />
                <div className="h-3.5 w-full rounded-full bg-[#C7DFCA]" />
                <div className="mx-auto h-4 w-28 rounded bg-[#C7DFCA]" />
              </div>
            ) : progressSummary ? (
              <div className="space-y-2.5">
                <p className="text-[13.5px] sm:text-[14px] font-bold text-[#0F172A]">
                  Learning Progress
                </p>

                {/* Horizontal green progress bar + actual percentage on the right */}
                <div className="flex items-center gap-3.5">
                  <div
                    role="progressbar"
                    aria-label="Learning progress percentage"
                    aria-valuenow={progressSummary.learningPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-3.5 flex-1 overflow-hidden rounded-full bg-[#C7DFCA]"
                  >
                    <div
                      className="h-full rounded-full bg-[#169B2B] transition-all duration-300"
                      style={{width: `${progressSummary.learningPercent}%`}}
                    />
                  </div>
                  <span className="tabular-nums shrink-0 font-display text-[18px] sm:text-[21px] font-extrabold text-[#0F172A]">
                    {progressSummary.learningPercent}%
                  </span>
                </div>

                {/* Centered gold trophy icon + motivational message */}
                <div className="flex items-center justify-center gap-2 pt-1">
                  <Trophy className="h-5 w-5 shrink-0 text-[#F5B400] fill-[#F5B400]" />
                  <span className="text-[14px] font-bold text-[#0F172A]">
                    {hasAnyProgress ? 'Keep going!' : 'Begin learning today!'}
                  </span>
                </div>

                <p className="text-center text-[11.5px] font-medium text-[#1E4A25] tabular-nums">
                  {progressSummary.viewedResourcesCount} of {progressSummary.totalPublishedResources}{' '}
                  study resources viewed
                  {progressSummary.examCompletedTasksCount +
                    progressSummary.examPracticeAttemptedCount >
                  0
                    ? ` · ${
                        progressSummary.examCompletedTasksCount +
                        progressSummary.examPracticeAttemptedCount
                      } exam tasks`
                    : ''}
                </p>

                {!hasAnyProgress && (
                  <div className="flex justify-center pt-0.5">
                    <button
                      type="button"
                      onClick={() => onNavigate('learning-centre')}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#169B2B] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#117E22] cursor-pointer"
                    >
                      <span>Open Learning Centre</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-4 text-center text-xs text-[#1E4A25]">
                <p>Progress data is currently unavailable.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('my-space')}
                  className="mt-2 font-bold text-[#127A22] hover:underline cursor-pointer"
                >
                  Open My Space
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* BELOW-THE-FOLD PRESERVED FEATURES (Kept clean & compact so above-the-fold matches reference exactly) */}
      <div className="space-y-4 pt-3">
        <AdBanner placement="Dashboard" onNavigateSection={(t) => onNavigate(t)} />

        <section
          aria-label="More Platform Tools and Directory Overview"
          className="rounded-[18px] border border-slate-200/85 bg-[#F8FAFD] p-5"
        >
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200/70 pb-3.5 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-[15px] font-extrabold text-[#0A1662]">
                Explore More on EduTrust Ghana
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Verified Ghanaian institution directories, selection checkers, scholarships, and
                admission checklists.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 tabular-nums">
              <span>
                <strong className="font-display text-sm font-extrabold text-[#0A1662]">
                  {totalSchoolsCount.toLocaleString()}
                </strong>{' '}
                Institutions
              </span>
              <span>
                <strong className="font-display text-sm font-extrabold text-[#0A1662]">
                  {totalRegionsCount}
                </strong>{' '}
                Regions
              </span>
              {totalProgrammesCount > 0 && (
                <span>
                  <strong className="font-display text-sm font-extrabold text-[#0A1662]">
                    {totalProgrammesCount}
                  </strong>{' '}
                  Programmes
                </span>
              )}
              {totalResourcesCount > 0 && (
                <span>
                  <strong className="font-display text-sm font-extrabold text-[#0A1662]">
                    {totalResourcesCount}
                  </strong>{' '}
                  Study Guides
                </span>
              )}
              {totalOpportunitiesCount > 0 && (
                <span>
                  <strong className="font-display text-sm font-extrabold text-[#0A1662]">
                    {totalOpportunitiesCount}
                  </strong>{' '}
                  Scholarships
                </span>
              )}
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {[
              {
                label: 'Compare Schools',
                desc: 'Side-by-side comparison',
                target: 'schools-compare',
                icon: Scale,
              },
              {
                label: 'Selection Checkers',
                desc: 'BECE & subject combos',
                target: 'tools',
                icon: SlidersHorizontal,
              },
              {
                label: 'Scholarships',
                desc: 'Grants & opportunities',
                target: 'opportunities',
                icon: Trophy,
              },
              {
                label: 'Prospectus Centre',
                desc: 'Admission checklists',
                target: 'prospectus',
                icon: ClipboardList,
              },
              {
                label: 'Help & Support',
                desc: 'FAQs, policies & contact',
                target: 'help',
                icon: Headset,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.target}
                  type="button"
                  onClick={() => onNavigate(item.target)}
                  className="group flex items-center gap-3 rounded-xl border border-slate-200/90 bg-white px-3.5 py-3 text-left transition-colors hover:border-[#0F5EF7]/45 hover:bg-[#EFF5FF]/50 cursor-pointer"
                >
                  <Icon className="h-[18px] w-[18px] shrink-0 text-[#0F52DC]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-[#0A1662] group-hover:text-[#0F5EF7]">
                      {item.label}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">{item.desc}</p>
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-[#0F5EF7]" />
                </button>
              );
            })}
          </div>
        </section>

        <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-3 text-xs text-slate-600 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5 sm:items-center">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#169B2B] sm:mt-0" />
            <p className="leading-relaxed">
              <strong className="font-semibold text-[#0A1662]">Independent Guidance Platform:</strong>{' '}
              Always confirm final admission, placement, and examination instructions with official
              GES, CSSPS, CTVET, and WAEC portals.
            </p>
          </div>
          <div className="shrink-0">
            <PWAInstallButton variant="light" />
          </div>
        </div>
      </div>

      {/* ALL ANNOUNCEMENTS MODAL */}
      {allAnnouncementsOpen && !selectedAnnouncement && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="All Published Announcements"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#04104F]/55 p-4 backdrop-blur-[2px]"
          onClick={() => setAllAnnouncementsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-[#EFF5FF] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <BlueMegaphoneIcon />
                <h3 className="font-display text-base font-extrabold text-[#0A1662]">
                  Latest Announcements ({announcements.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAllAnnouncementsOpen(false)}
                aria-label="Close announcements modal"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-white/80 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {announcements.length === 0 ? (
                <div className="py-10 text-center">
                  <Megaphone className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-3 font-display text-sm font-bold text-slate-800">
                    No published announcements available
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Administrators have not published any platform announcements yet.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {announcements.map((ann) => (
                    <button
                      key={ann.id}
                      type="button"
                      onClick={() => setSelectedAnnouncement(ann)}
                      className="group flex w-full items-start gap-3 py-4 first:pt-0 last:pb-0 text-left cursor-pointer"
                    >
                      <span className="mt-0.5 inline-flex shrink-0 items-center rounded-full bg-[#FDE047] px-3 py-0.5 text-[11px] font-bold text-[#111827]">
                        Important
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-sm font-bold text-slate-900 group-hover:text-[#0F5EF7]">
                          {ann.title}
                        </p>
                        {ann.published_at && (
                          <p className="mt-1 tabular-nums inline-flex items-center gap-1 text-xs text-slate-500">
                            <Calendar className="h-3.5 w-3.5" />
                            <span>{formatDateLabel(ann.published_at)}</span>
                            {ann.category ? <span>· {ann.category}</span> : null}
                          </p>
                        )}
                        {ann.summary && (
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                            {ann.summary}
                          </p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ANNOUNCEMENT DETAIL MODAL */}
      {selectedAnnouncement && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedAnnouncement.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#04104F]/55 p-4 backdrop-blur-[2px]"
          onClick={() => setSelectedAnnouncement(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-[#EFF5FF] px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full bg-[#FDE047] px-3 py-0.5 text-[11px] font-bold text-[#111827]">
                    Important
                  </span>
                  {selectedAnnouncement.category && (
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F52DC]">
                      {selectedAnnouncement.category}
                    </span>
                  )}
                </div>
                <h3 className="mt-2 font-display text-lg font-extrabold text-[#0A1662]">
                  {selectedAnnouncement.title}
                </h3>
                {selectedAnnouncement.published_at && (
                  <p className="mt-1 tabular-nums inline-flex items-center gap-1.5 text-xs text-[#1E2E68]">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>Published {formatDateLabel(selectedAnnouncement.published_at)}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedAnnouncement(null)}
                aria-label="Close announcement details"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-white/80 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {selectedAnnouncement.summary}
              </p>
              {selectedAnnouncement.source_attribution && (
                <p className="border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <strong className="font-semibold text-slate-700">Source:</strong>{' '}
                  {selectedAnnouncement.source_attribution}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
              {selectedAnnouncement.external_url &&
                sanitizeExternalUrl(selectedAnnouncement.external_url, false, false) && (
                  <a
                    href={
                      sanitizeExternalUrl(selectedAnnouncement.external_url, false, false) ||
                      undefined
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <span>Official Source</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              {selectedAnnouncement.action_target && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedAnnouncement.action_target;
                    setSelectedAnnouncement(null);
                    setAllAnnouncementsOpen(false);
                    onNavigate(target);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0F5EF7] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B49C4] cursor-pointer"
                >
                  <span>{selectedAnnouncement.action_label || 'Open Section'}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedAnnouncement(null)}
                className="inline-flex min-h-[38px] items-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
