import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ArrowRight,
  Bell,
  BookOpen,
  Building2,
  ClipboardCheck,
  ClipboardList,
  Compass,
  ExternalLink,
  GraduationCap,
  Headset,
  Layers,
  Library,
  MapPin,
  Microscope,
  RotateCcw,
  Scale,
  School as SchoolIcon,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trophy,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type {DirectorySection, PlatformAnnouncement, Programme, School} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {apiFetch} from '../utils/apiConfig';
import {AdBanner} from './AdBanner';
import {PWAInstallButton} from './PWAInstallButton';
import type {SearchNavigateOptions} from './AppShell';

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

const PREVIEW_CATEGORIES: Array<{id: DirectorySection | 'All'; label: string; icon: LucideIcon}> = [
  {id: 'All', label: 'All Institutions', icon: Layers},
  {id: 'SHS', label: 'SHS', icon: SchoolIcon},
  {id: 'TVET', label: 'TVET', icon: Wrench},
  {id: 'STEM', label: 'STEM', icon: Microscope},
  {id: 'Technical University', label: 'Technical Universities', icon: GraduationCap},
  {id: 'Other Institutions', label: 'Other Institutions', icon: Building2},
];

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
  onNavigate: (target: string, options?: SearchNavigateOptions) => void;
}

export const HomeSection: React.FC<HomeSectionProps> = ({
  overview,
  schools,
  programmes,
  announcements,
  onNavigate,
}) => {
  const [heroImgError, setHeroImgError] = useState(false);

  // Interactive Homepage School Search & Directory Preview state (live from /api/public/schools)
  const [previewQuery, setPreviewQuery] = useState('');
  const [debouncedPreviewQuery, setDebouncedPreviewQuery] = useState('');
  const [previewCategory, setPreviewCategory] = useState<DirectorySection | 'All'>('All');
  const [previewRegion, setPreviewRegion] = useState('All');
  const [previewBoarding, setPreviewBoarding] = useState('All');
  const [previewSchools, setPreviewSchools] = useState<School[]>([]);
  const [previewTotal, setPreviewTotal] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(true);
  const [previewError, setPreviewError] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedPreviewQuery(previewQuery.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [previewQuery]);

  const fetchPreviewSchools = useCallback(async () => {
    setPreviewLoading(true);
    setPreviewError(false);
    try {
      const params = new URLSearchParams();
      params.set('directory_section', previewCategory);
      params.set('limit', '6');
      params.set('page', '1');
      if (debouncedPreviewQuery) params.set('q', debouncedPreviewQuery);
      if (previewRegion !== 'All') params.set('region', previewRegion);
      if (previewBoarding !== 'All') params.set('boarding_status', previewBoarding);

      const res = await apiFetch(`/api/public/schools?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setPreviewSchools(Array.isArray(data.schools) ? data.schools : []);
        setPreviewTotal(typeof data.total === 'number' ? data.total : 0);
      } else {
        setPreviewError(true);
      }
    } catch {
      setPreviewError(true);
    } finally {
      setPreviewLoading(false);
    }
  }, [previewCategory, debouncedPreviewQuery, previewRegion, previewBoarding]);

  useEffect(() => {
    fetchPreviewSchools();
  }, [fetchPreviewSchools]);

  const handleExploreNow = () => {
    searchSectionRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'});
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 350);
  };

  const resetPreviewFilters = () => {
    setPreviewQuery('');
    setDebouncedPreviewQuery('');
    setPreviewCategory('All');
    setPreviewRegion('All');
    setPreviewBoarding('All');
  };

  const availableRegions =
    overview?.regions && overview.regions.length > 0 ? overview.regions : GHANA_16_REGIONS;

  const summaryCards: Array<{
    title: string;
    value: string | number;
    sub: string;
    icon: LucideIcon;
    toneClass: string;
    target: string;
  }> = [
    {
      title: 'Verified & Active Institutions',
      value: overview?.counts.schools ?? schools.length,
      sub: `${overview?.counts.verifiedCount ?? 0} verified · ${overview?.counts.shs ?? 0} SHS · ${overview?.counts.tvetSchools ?? 0} TVET · ${overview?.counts.technicalUniversities ?? 0} TU`,
      icon: SchoolIcon,
      toneClass: 'border-[#2B40B6]/20 bg-[#2B40B6]/10 text-[#0B0B60]',
      target: 'schools-all',
    },
    {
      title: 'Ghana Regions Covered',
      value: overview?.counts.regions ?? 16,
      sub: 'All 16 administrative regions nationwide',
      icon: MapPin,
      toneClass: 'border-emerald-200 bg-emerald-50 text-[#15803D]',
      target: 'schools-all',
    },
    {
      title: 'Programmes & Courses',
      value:
        (overview?.counts.programmes ?? programmes.length) +
        (overview?.counts.stem ?? 0) +
        (overview?.counts.tvet ?? 0),
      sub: 'SHS programmes, STEM tracks & CTVET trades',
      icon: BookOpen,
      toneClass: 'border-sky-200 bg-sky-50 text-sky-800',
      target: 'guidance',
    },
    {
      title: 'Learning Resources',
      value: overview?.counts.learningResources ?? 0,
      sub: 'Published study notes, past papers & guides',
      icon: Library,
      toneClass: 'border-indigo-200 bg-indigo-50 text-indigo-800',
      target: 'learning-centre',
    },
    {
      title: 'Active Scholarships',
      value: overview?.counts.opportunitiesActive ?? 0,
      sub: 'Open bursaries, grants & student awards',
      icon: Trophy,
      toneClass: 'border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#8A6700]',
      target: 'opportunities',
    },
  ];

  const quickServices: Array<{
    id: string;
    title: string;
    desc: string;
    icon: LucideIcon;
    iconTone: string;
    featured?: boolean;
  }> = [
    {
      id: 'results-checker',
      title: 'BECE & WASSCE Support',
      desc: 'Official WAEC Ghana results portal links, exam timetables, practice quizzes, and grade interpretation.',
      icon: ClipboardCheck,
      iconTone: 'border-[#D4AF37]/60 bg-[#D4AF37]/20 text-[#F2D06B]',
      featured: true,
    },
    {
      id: 'schools-shs',
      title: 'School Directory',
      desc: 'Search Senior High, TVET, STEM, and tertiary institutions by region, district, category, and boarding status.',
      icon: SchoolIcon,
      iconTone: 'border-[#2B40B6]/20 bg-[#2B40B6]/10 text-[#0B0B60]',
    },
    {
      id: 'learning-centre',
      title: 'Learning Centre',
      desc: 'Free study notes, past questions, STEM guides, and curated educational video lessons.',
      icon: BookOpen,
      iconTone: 'border-sky-200 bg-sky-50 text-sky-800',
    },
    {
      id: 'opportunities',
      title: 'Scholarships & Opportunities',
      desc: 'Verified local and international scholarships, bursaries, internships, and competitions.',
      icon: Trophy,
      iconTone: 'border-amber-200 bg-amber-50 text-amber-800',
    },
    {
      id: 'schools-compare',
      title: 'Compare Institutions',
      desc: 'Compare up to 4 institutions side-by-side across programmes, facilities, location, and verification status.',
      icon: Scale,
      iconTone: 'border-indigo-200 bg-indigo-50 text-indigo-800',
    },
    {
      id: 'counselling',
      title: 'Career Guidance & Counselling',
      desc: 'Take the interactive Career Assessment Tool and book confidential sessions with approved counsellors.',
      icon: Users,
      iconTone: 'border-emerald-200 bg-emerald-50 text-[#15803D]',
    },
    {
      id: 'tools',
      title: 'BECE Selection & Subject Checkers',
      desc: 'Check school suitability, explore approved SHS subject combinations, and review STEM & TVET pathways.',
      icon: SlidersHorizontal,
      iconTone: 'border-violet-200 bg-violet-50 text-violet-800',
    },
    {
      id: 'prospectus',
      title: 'Admission & Prospectus Centre',
      desc: 'Interactive Boarding & Day checklists, official reporting notes, and Parent/Student FAQs.',
      icon: ClipboardList,
      iconTone: 'border-emerald-200 bg-emerald-50 text-[#15803D]',
    },
    {
      id: 'help',
      title: 'Help & Support',
      desc: 'Submit enquiries to the EduTrust team or read our 9 public child and data protection policies.',
      icon: Headset,
      iconTone: 'border-slate-200 bg-slate-100 text-[#0B0B60]',
    },
  ];

  return (
    <div className="space-y-8">
      {/* 1. Attractive Hero Banner */}
      <section className="overflow-hidden rounded-2xl border border-[#0B0B60]/15 bg-gradient-to-br from-[#070B45] via-[#0B0B60] to-[#1D35A8] text-white shadow-sm">
        <div aria-hidden="true" className="grid h-1 w-full grid-cols-3">
          <div className="bg-[#2B40B6]" />
          <div className="bg-[#D4AF37]" />
          <div className="bg-[#15803D]" />
        </div>

        <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
          <div className="flex flex-col justify-center p-6 sm:p-10 lg:col-span-7">
            <p className="text-xs font-semibold tracking-wide text-[#F2D06B]">
              EduTrust Ghana · Your Trusted Partner in Education
            </p>
            <h1 className="mt-2.5 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-[2.75rem] leading-[1.12]">
              Your Future, Our Priority
            </h1>
            <p className="mt-2 font-display text-base font-semibold text-emerald-300">
              Discover. Learn. Choose. Succeed.
            </p>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-200 sm:text-base">
              Verified school directories across all 16 regions of Ghana, official BECE &amp; WASSCE support, free study materials, career guidance, and active scholarships—built for students, parents, teachers, and education leaders.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleExploreNow}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#D4AF37] px-6 py-2.5 text-sm font-bold text-[#070B45] hover:bg-[#F2D06B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Explore Now</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('results-checker')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ClipboardCheck className="h-4 w-4 shrink-0 text-[#F2D06B]" />
                <span>BECE &amp; WASSCE Support</span>
              </button>

              <PWAInstallButton variant="dark" />
            </div>
          </div>

          <div className="relative min-h-60 overflow-hidden bg-gradient-to-br from-[#0B0B60] to-[#2B40B6] lg:col-span-5">
            {!heroImgError ? (
              <img
                src="/src/assets/images/hero_ghana_shs_campus_1794936046686.jpg"
                alt="Ghanaian students studying together in a bright school library"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center p-8 text-center">
                <img
                  src="/assets/aistudio/WhatsApp_Image_2026-12-02_at_1.20.00_PM_48ae48d9.jpeg"
                  alt="EduTrust Ghana"
                  className="h-24 w-24 rounded-2xl border border-[#D4AF37]/70 bg-white p-1.5 object-contain shadow-md"
                />
                <div className="mt-3 font-display text-lg font-bold text-white">EduTrust Ghana</div>
                <div className="mt-1 text-xs text-slate-200">
                  Discover. Learn. Choose. Succeed.
                </div>
              </div>
            )}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070B45]/80 via-[#070B45]/20 to-transparent"
            />
            <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-2 text-xs text-white">
              <span className="font-semibold">
                {overview?.counts.schools ?? schools.length} Active Institutions · {overview?.counts.regions ?? 16} Regions
              </span>
              <span className="font-medium text-[#F2D06B]">Trusted Guidance</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Dashboard Summary Cards (Genuine Live Application Data) */}
      <section aria-label="Platform Summary Statistics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={() => onNavigate(card.target)}
              className="group flex items-start gap-3.5 rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-[#2B40B6] last:sm:col-span-2 last:lg:col-span-1 cursor-pointer"
            >
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${card.toneClass}`}
              >
                <Icon className="h-5 w-5 shrink-0" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-slate-600">{card.title}</div>
                <div className="mt-0.5 font-mono text-2xl font-bold text-[#0B0B60] tabular-nums leading-tight group-hover:text-[#2B40B6]">
                  {card.value}
                </div>
                <div className="mt-1 text-[11px] leading-snug text-slate-500">{card.sub}</div>
              </div>
            </button>
          );
        })}
      </section>

      {/* 3. Prominent School & Institution Search Area + Live School Directory Preview */}
      <section
        id="home-school-search"
        ref={searchSectionRef}
        aria-label="School Search and Directory Preview"
        className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A]">
              Find Schools &amp; Training Institutions
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Search verified Senior High Schools, TVET institutes, STEM academies, Technical Universities, and specialised colleges across Ghana.
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              onNavigate('schools-all', {
                query: debouncedPreviewQuery,
                region: previewRegion,
                sectionTab: previewCategory,
              })
            }
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0B0B60] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            <span>Open Full Directory</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          </button>
        </div>

        {/* Interactive Category Tabs */}
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-[#F5F7FB] p-1.5 border border-slate-200">
          {PREVIEW_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = previewCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setPreviewCategory(cat.id)}
                className={`inline-flex min-h-[38px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0B0B60] text-white shadow-sm'
                    : 'text-slate-700 hover:bg-white hover:text-[#0B0B60]'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#F2D06B]' : 'text-[#2B40B6]'}`} />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Search Input + Region & Boarding Filters */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-6">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchInputRef}
              type="search"
              value={previewQuery}
              onChange={(e) => setPreviewQuery(e.target.value)}
              placeholder="Search by school name, code, town, district, or programme..."
              aria-label="Search schools and institutions"
              className="w-full min-h-[44px] rounded-lg border border-slate-200 bg-[#F5F7FB] py-2.5 pl-10 pr-4 text-sm text-[#0F172A] placeholder:text-slate-500 focus:border-[#2B40B6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
            />
          </div>

          <div className="lg:col-span-3">
            <select
              aria-label="Filter institutions by region"
              value={previewRegion}
              onChange={(e) => setPreviewRegion(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">All 16 Regions</option>
              {availableRegions.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <select
              aria-label="Filter institutions by boarding status"
              value={previewBoarding}
              onChange={(e) => setPreviewBoarding(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">All Boarding / Day Options</option>
              <option value="Boarding & Day">Boarding &amp; Day</option>
              <option value="Boarding">Boarding Only</option>
              <option value="Day">Day Only</option>
              <option value="Non-Residential">Non-Residential (Tertiary)</option>
            </select>
          </div>
        </div>

        {/* Live Filtered Institution Preview Cards */}
        {previewLoading ? (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({length: 6}).map((_, idx) => (
              <div
                key={idx}
                className="h-32 animate-pulse rounded-xl border border-slate-200 bg-[#F5F7FB] p-4"
              />
            ))}
          </div>
        ) : previewError ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-[#F5F7FB] p-6 text-center">
            <p className="text-sm text-slate-700">
              Unable to refresh the directory preview right now.
            </p>
            <button
              type="button"
              onClick={fetchPreviewSchools}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : previewSchools.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-[#F5F7FB] p-8 text-center">
            <p className="text-sm font-medium text-[#0F172A]">
              No institutions matched your current search or filter selection.
            </p>
            <button
              type="button"
              onClick={resetPreviewFilters}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-4 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Search Filters</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
            {previewSchools.map((s) => {
              const verificationTone =
                s.verification_status === 'Verified'
                  ? 'text-[#15803D]'
                  : s.verification_status === 'Provisional'
                    ? 'text-amber-700'
                    : 'text-slate-500';
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    onNavigate('schools-all', {
                      query: debouncedPreviewQuery,
                      region: previewRegion,
                      sectionTab: previewCategory,
                      schoolId: s.id,
                    })
                  }
                  className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-[#F5F7FB]/50 p-4 text-left transition-colors hover:border-[#2B40B6] hover:bg-white cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-[#2B40B6] truncate">
                        {s.directory_section}
                      </span>
                      <span className={`inline-flex items-center gap-1 font-semibold shrink-0 ${verificationTone}`}>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>{s.verification_status}</span>
                      </span>
                    </div>

                    <h3 className="mt-1.5 font-display text-sm font-bold text-[#0F172A] group-hover:text-[#0B0B60] line-clamp-2">
                      {s.name}
                    </h3>

                    <p className="mt-1 text-xs text-slate-600 line-clamp-1">
                      {[s.town, s.district, s.region].filter(Boolean).join(' · ')}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 text-[11px] text-slate-600">
                    <span className="truncate">
                      {[s.institution_type || s.category, s.boarding_status].filter(Boolean).join(' · ')}
                    </span>
                    <span className="font-semibold text-[#2B40B6] shrink-0 group-hover:underline">
                      View Profile →
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <span className="tabular-nums">
            Showing <strong className="text-[#0F172A]">{previewSchools.length}</strong> of{' '}
            <strong className="text-[#0F172A]">{previewTotal}</strong> matching institutions
          </span>
          <div className="flex flex-wrap items-center gap-3">
            {(previewQuery || previewCategory !== 'All' || previewRegion !== 'All' || previewBoarding !== 'All') && (
              <button
                type="button"
                onClick={resetPreviewFilters}
                className="font-semibold text-slate-600 hover:text-[#0B0B60] cursor-pointer"
              >
                Clear Filters
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onNavigate('schools-all', {
                  query: debouncedPreviewQuery,
                  region: previewRegion,
                  sectionTab: previewCategory,
                })
              }
              className="font-semibold text-[#2B40B6] hover:underline cursor-pointer"
            >
              Browse All {previewTotal} Institutions →
            </button>
          </div>
        </div>
      </section>

      {/* 4. Quick Links to Important Education Services */}
      <section aria-label="Quick Links to Education Services" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-[#0F172A]">
              Essential Education Services
            </h2>
            <p className="text-sm text-slate-600">
              Direct access to school directories, exam support, learning notes, scholarships, and career counselling.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {quickServices.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`group flex flex-col justify-between rounded-xl border p-5 text-left transition-colors cursor-pointer ${
                  item.featured
                    ? 'border-[#D4AF37] bg-[#0B0B60] text-white hover:bg-[#1D35A8]'
                    : 'border-slate-200 bg-white hover:border-[#2B40B6]'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${item.iconTone}`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3
                      className={`font-display text-base font-bold leading-snug ${
                        item.featured ? 'text-[#F2D06B]' : 'text-[#0F172A]'
                      }`}
                    >
                      {item.title}
                    </h3>
                    <p
                      className={`mt-1.5 text-xs leading-relaxed ${
                        item.featured ? 'text-slate-100' : 'text-slate-600'
                      }`}
                    >
                      {item.desc}
                    </p>
                  </div>
                </div>
                <div
                  className={`mt-4 inline-flex items-center gap-1.5 text-xs font-semibold ${
                    item.featured ? 'text-white' : 'text-[#2B40B6]'
                  }`}
                >
                  <span>Open Service</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. Professional Advertisement Section Integrated with Ads & Revenue System */}
      <AdBanner placement="Dashboard" onNavigateSection={(t) => onNavigate(t)} />

      {/* 6. Latest Educational Announcements (Genuine Database Records) */}
      {announcements.length > 0 && (
        <section
          aria-label="Latest Educational Announcements"
          className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0F172A]">
              <Bell className="h-4 w-4 text-[#2B40B6]" />
              <span>Latest Educational Announcements</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('help')}
              className="text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
            >
              Support &amp; Notices
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
            {announcements.slice(0, 3).map((ann) => {
              const safeUrl = sanitizeExternalUrl(ann.external_url, false, false);
              return (
                <article
                  key={ann.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-[#F5F7FB]/70 p-4 text-xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="font-semibold text-[#15803D]">{ann.category}</span>
                      <span className="font-mono tabular-nums">{ann.published_at?.slice(0, 10)}</span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-[#0F172A]">{ann.title}</h3>
                    <p className="text-slate-600 line-clamp-2">{ann.summary}</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
                    <span className="truncate text-[11px] text-slate-500">
                      {ann.source_attribution}
                    </span>
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#2B40B6] hover:underline shrink-0"
                      >
                        <span>{ann.action_label || 'Open Link'}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : ann.action_target ? (
                      <button
                        type="button"
                        onClick={() => onNavigate(ann.action_target)}
                        className="font-semibold text-[#2B40B6] hover:underline shrink-0 cursor-pointer"
                      >
                        {ann.action_label || 'View Section'}
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 7. Independence & Official Verification Notice */}
      <section className="rounded-xl border border-[#0B0B60]/20 bg-[#0B0B60] p-5 text-xs leading-relaxed text-slate-100">
        <strong className="text-[#F2D06B]">Independent Educational Guidance Notice: </strong>
        {overview?.settings.independence_disclaimer ||
          'EduTrust Ghana is an independent educational guidance platform. It is not owned, approved, or endorsed by WAEC, GES, NaCCA, NaSIA, CTVET, GTEC, or CSSPS. Always confirm current official prospectuses, results, fees, cut-off criteria, and placement notices directly with your institution and official authorities.'}
      </section>
    </div>
  );
};
