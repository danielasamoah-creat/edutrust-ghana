import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Bookmark,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  Globe,
  GraduationCap,
  Layers,
  MapPin,
  Microscope,
  Phone,
  Plus,
  RotateCcw,
  Scale,
  School as SchoolIcon,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  INSTITUTION_CATEGORIES,
  type AuthUser,
  type DirectoryFacets,
  type DirectorySection,
  type InstitutionCategoryRecord,
  type Programme,
  type School,
} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {apiFetch, apiUrl} from '../utils/apiConfig';
import {authDownload} from '../utils/authSession';
import {AdBanner} from './AdBanner';
import {SchoolComparisonCentre} from './SchoolComparisonCentre';
import {SchoolProfileModal, type SchoolProfilePayload} from './SchoolProfileModal';

const COMPARE_STORAGE_KEY = 'edutrust_compare_ids_v1';
const SAVED_STORAGE_KEY = 'edutrust_saved_schools_v1';

interface SchoolsModuleProps {
  programmes: Programme[];
  user: AuthUser | null;
  initialDirectorySection?: DirectorySection | 'All';
  initialViewMode?: 'directory' | 'compare';
  initialSearchQuery?: string;
  initialRegionFilter?: string;
  initialSchoolId?: number | null;
  onClearInitialSchoolId?: () => void;
  onNavigateSection?: (section: string) => void;
}

const SECTION_TABS: Array<{
  id: DirectorySection | 'All';
  label: string;
  subtitle: string;
  icon: LucideIcon;
}> = [
  {
    id: 'All',
    label: 'All Institutions',
    subtitle: 'Browse Ghanaian schools, technical institutes, STEM campuses, and tertiary colleges in one searchable directory.',
    icon: Layers,
  },
  {
    id: 'SHS',
    label: 'SHS Directory',
    subtitle: 'Public Senior High, Senior High Technical (SHTS), and NaSIA-licensed Private SHS across all 16 regions.',
    icon: SchoolIcon,
  },
  {
    id: 'TVET',
    label: 'Pre-Tertiary TVET',
    subtitle: 'CTVET / Ghana TVET Service Technical Institutes, NVTI & Skills Centres (Pre-Tertiary Trades & National Certificates).',
    icon: Wrench,
  },
  {
    id: 'Technical University',
    label: 'Technical Universities',
    subtitle: 'Ghana’s 10 GTEC-accredited public Technical Universities offering HND, BTech, MTech & DTech programmes.',
    icon: GraduationCap,
  },
  {
    id: 'STEM',
    label: 'STEM Directory',
    subtitle: 'Dedicated National STEM Senior High Schools alongside institutions with Specialised STEM initiatives.',
    icon: Microscope,
  },
  {
    id: 'Other Institutions',
    label: 'Other Institutions',
    subtitle: 'Basic, Private, International, Colleges of Education, Nursing, Agricultural, Maritime, Aviation, ICT, Media, Art, Sports, Special Education & Universities.',
    icon: Building2,
  },
];

const GHANA_REGIONS_ORDER = [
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

const PAGE_SIZE = 18;

function getSchoolInitials(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => !['of', 'and', 'the', 'for', 'in'].includes(w.toLowerCase()));
  if (words.length === 0) return 'EG';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
}

export const SchoolsModule: React.FC<SchoolsModuleProps> = ({
  programmes,
  user,
  initialDirectorySection = 'SHS',
  initialViewMode = 'directory',
  initialSearchQuery = '',
  initialRegionFilter = 'All',
  initialSchoolId = null,
  onClearInitialSchoolId,
  onNavigateSection,
}) => {
  const [viewMode, setViewMode] = useState<'directory' | 'compare'>(initialViewMode);
  const [directorySection, setDirectorySection] = useState<DirectorySection | 'All'>(initialDirectorySection);
  const [schools, setSchools] = useState<School[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [facets, setFacets] = useState<DirectoryFacets>({
    regions: [],
    districtsByRegion: {},
    institutionTypes: [],
    categories: [],
  });
  const [loading, setLoading] = useState(true);

  const [searchInput, setSearchInput] = useState(initialSearchQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialSearchQuery.trim());
  const [regionFilter, setRegionFilter] = useState(initialRegionFilter);
  const [districtFilter, setDistrictFilter] = useState('All');
  const [institutionCategoryFilter, setInstitutionCategoryFilter] = useState('All');
  const [institutionTypeFilter, setInstitutionTypeFilter] = useState('All');
  const [schoolTypeFilter, setSchoolTypeFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [boardingFilter, setBoardingFilter] = useState('All');
  const [stemClassFilter, setStemClassFilter] = useState('All');
  const [tvetFilter, setTvetFilter] = useState('All');
  const [verificationFilter, setVerificationFilter] = useState('All');
  const [programmeFilter, setProgrammeFilter] = useState('All');
  const [programmeQueryInput, setProgrammeQueryInput] = useState('');
  const [debouncedProgrammeQuery, setDebouncedProgrammeQuery] = useState('');
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [sortOrder, setSortOrder] = useState('default');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [failedLogos, setFailedLogos] = useState<Record<number, boolean>>({});

  const [categoryStats, setCategoryStats] = useState<InstitutionCategoryRecord[]>([]);
  const [coverageData, setCoverageData] = useState<{
    summary: {
      active_total: number;
      verified: number;
      provisional: number;
      unverified: number;
      missing_website: number;
      missing_phone: number;
      missing_email: number;
      missing_address: number;
    };
    byCategory: Array<{
      name: string;
      slug: string;
      regulator: string;
      default_section: string;
      total: number;
      verified: number;
      provisional: number;
      unverified: number;
      missing_website: number;
      missing_phone: number;
      missing_email: number;
    }>;
    byRegion: Array<{region: string; total: number; verified: number; provisional: number; unverified: number}>;
    missingCategories: string[];
    missingRegions: string[];
  } | null>(null);
  const [showCoverageModal, setShowCoverageModal] = useState(false);

  const [savedIds, setSavedIds] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem(SAVED_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return Array.from(
            new Set(parsed.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))
          );
        }
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [compareIds, setCompareIds] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem(COMPARE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return Array.from(
            new Set(parsed.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))
          ).slice(0, 4);
        }
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [selectedSchool, setSelectedSchool] = useState<SchoolProfilePayload | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [profileError, setProfileError] = useState('');

  // Public institution submission modal state
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitForm, setSubmitForm] = useState({
    name: '',
    directory_section: 'SHS' as DirectorySection,
    institution_category: 'Senior High Schools (SHS)',
    institution_type: 'Senior High School',
    region: 'Greater Accra',
    district: '',
    town: '',
    physical_address: '',
    school_type: 'Public',
    boarding_status: 'Boarding & Day',
    gender_policy: 'Mixed',
    code: '',
    website: '',
    phone: '',
    email: '',
    facilities: '',
    admission_requirements: '',
    published_fees: '',
    application_info: '',
    source_of_info: '',
    description: '',
  });
  const [submitStatus, setSubmitStatus] = useState<{ok: boolean; msg: string} | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setDirectorySection(initialDirectorySection);
    setPage(1);
  }, [initialDirectorySection]);

  useEffect(() => {
    setViewMode(initialViewMode);
  }, [initialViewMode]);

  useEffect(() => {
    setSearchInput(initialSearchQuery);
    setDebouncedQuery(initialSearchQuery.trim());
    setPage(1);
  }, [initialSearchQuery]);

  useEffect(() => {
    setRegionFilter(initialRegionFilter || 'All');
    setDistrictFilter('All');
    setPage(1);
  }, [initialRegionFilter]);

  useEffect(() => {
    try {
      localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(compareIds));
    } catch {
      // ignore storage errors
    }
  }, [compareIds]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedIds));
    } catch {
      // ignore storage errors
    }
  }, [savedIds]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setDebouncedProgrammeQuery(programmeQueryInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput, programmeQueryInput]);

  const fetchCoverageMetadata = useCallback(async () => {
    try {
      const [catRes, covRes] = await Promise.all([
        apiFetch('/api/public/institution-categories'),
        apiFetch('/api/public/directory-coverage'),
      ]);
      if (catRes.ok) {
        const d = await catRes.json();
        if (Array.isArray(d.categories)) setCategoryStats(d.categories);
      }
      if (covRes.ok) {
        setCoverageData(await covRes.json());
      }
    } catch {
      // keep existing metadata on transient failure
    }
  }, []);

  useEffect(() => {
    fetchCoverageMetadata();
  }, [fetchCoverageMetadata]);

  const fetchSchools = useCallback(async () => {
    if (savedOnly && savedIds.length === 0) {
      setSchools([]);
      setTotal(0);
      setTotalPages(1);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('directory_section', directorySection);
      params.set('page', String(page));
      params.set('limit', String(PAGE_SIZE));
      if (savedOnly && savedIds.length > 0) params.set('ids', savedIds.slice(0, 100).join(','));
      if (debouncedQuery) params.set('q', debouncedQuery);
      if (regionFilter !== 'All') params.set('region', regionFilter);
      if (districtFilter !== 'All') params.set('district', districtFilter);
      if (institutionCategoryFilter !== 'All') params.set('institution_category', institutionCategoryFilter);
      if (institutionTypeFilter !== 'All') params.set('institution_type', institutionTypeFilter);
      if (schoolTypeFilter !== 'All') params.set('school_type', schoolTypeFilter);
      if (categoryFilter !== 'All') params.set('category', categoryFilter);
      if (boardingFilter !== 'All') params.set('boarding_status', boardingFilter);
      if (stemClassFilter !== 'All') params.set('stem_classification', stemClassFilter);
      if (tvetFilter !== 'All') params.set('tvet_filter', tvetFilter);
      if (verificationFilter !== 'All') params.set('verification_status', verificationFilter);
      if (programmeFilter !== 'All') params.set('programme_id', programmeFilter);
      if (debouncedProgrammeQuery) params.set('programme_query', debouncedProgrammeQuery);
      if (featuredOnly) params.set('featured', '1');
      if (sortOrder !== 'default') params.set('sort', sortOrder);

      const res = await apiFetch(`/api/public/schools?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setSchools(Array.isArray(d.schools) ? d.schools : []);
        setTotal(typeof d.total === 'number' ? d.total : 0);
        setTotalPages(typeof d.totalPages === 'number' ? d.totalPages : 1);
        if (d.facets) setFacets(d.facets);
      }
    } catch {
      setSchools([]);
    } finally {
      setLoading(false);
    }
  }, [
    directorySection,
    page,
    savedOnly,
    savedIds,
    debouncedQuery,
    regionFilter,
    districtFilter,
    institutionCategoryFilter,
    institutionTypeFilter,
    schoolTypeFilter,
    categoryFilter,
    boardingFilter,
    stemClassFilter,
    tvetFilter,
    verificationFilter,
    programmeFilter,
    debouncedProgrammeQuery,
    featuredOnly,
    sortOrder,
  ]);

  useEffect(() => {
    fetchSchools();
  }, [fetchSchools]);

  const switchSectionTab = (next: DirectorySection | 'All') => {
    setViewMode('directory');
    setDirectorySection(next);
    setPage(1);
    setDistrictFilter('All');
    setInstitutionCategoryFilter('All');
    setInstitutionTypeFilter('All');
    setCategoryFilter('All');
    setStemClassFilter('All');
    setTvetFilter('All');
  };

  const resetSearchOnly = () => {
    setSearchInput('');
    setDebouncedQuery('');
    setPage(1);
  };

  const resetAllFilters = () => {
    setSearchInput('');
    setDebouncedQuery('');
    setProgrammeQueryInput('');
    setDebouncedProgrammeQuery('');
    setRegionFilter('All');
    setDistrictFilter('All');
    setInstitutionCategoryFilter('All');
    setInstitutionTypeFilter('All');
    setSchoolTypeFilter('All');
    setCategoryFilter('All');
    setBoardingFilter('All');
    setStemClassFilter('All');
    setTvetFilter('All');
    setVerificationFilter('All');
    setProgrammeFilter('All');
    setFeaturedOnly(false);
    setSavedOnly(false);
    setSortOrder('default');
    setPage(1);
  };

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (regionFilter !== 'All') count++;
    if (districtFilter !== 'All') count++;
    if (institutionCategoryFilter !== 'All') count++;
    if (institutionTypeFilter !== 'All') count++;
    if (schoolTypeFilter !== 'All') count++;
    if (categoryFilter !== 'All') count++;
    if (boardingFilter !== 'All') count++;
    if (stemClassFilter !== 'All') count++;
    if (tvetFilter !== 'All') count++;
    if (verificationFilter !== 'All') count++;
    if (programmeFilter !== 'All') count++;
    if (programmeQueryInput.trim()) count++;
    if (featuredOnly) count++;
    if (savedOnly) count++;
    if (sortOrder !== 'default') count++;
    return count;
  }, [
    regionFilter,
    districtFilter,
    institutionCategoryFilter,
    institutionTypeFilter,
    schoolTypeFilter,
    categoryFilter,
    boardingFilter,
    stemClassFilter,
    tvetFilter,
    verificationFilter,
    programmeFilter,
    programmeQueryInput,
    featuredOnly,
    savedOnly,
    sortOrder,
  ]);

  const hasAnySearchOrFilter = Boolean(searchInput.trim()) || activeFilterCount > 0;

  const orderedRegions = useMemo(() => {
    const avail = new Set(facets.regions);
    const inOrder = GHANA_REGIONS_ORDER.filter((r) => avail.has(r));
    const extras = facets.regions.filter((r) => !GHANA_REGIONS_ORDER.includes(r)).sort();
    return ['All', ...inOrder, ...extras];
  }, [facets.regions]);

  const availableDistricts = useMemo(() => {
    if (regionFilter === 'All') {
      const all = new Set<string>();
      Object.values(facets.districtsByRegion || {}).forEach((list) => list.forEach((d) => all.add(d)));
      return ['All', ...Array.from(all).sort()];
    }
    return ['All', ...(facets.districtsByRegion?.[regionFilter] || [])];
  }, [facets.districtsByRegion, regionFilter]);

  const toggleSaveSchool = (school: School) => {
    setSavedIds((prev) =>
      prev.includes(school.id) ? prev.filter((id) => id !== school.id) : [...prev, school.id]
    );
  };

  const toggleCompare = (school: School) => {
    setCompareIds((prev) => {
      if (prev.includes(school.id)) {
        return prev.filter((id) => id !== school.id);
      }
      if (prev.length >= 4) return prev;
      return [...prev, school.id];
    });
  };

  const openComparisonCentre = () => {
    setViewMode('compare');
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const openProfile = useCallback(async (id: number) => {
    setProfileError('');
    try {
      const res = await apiFetch(`/api/public/schools/${id}`);
      if (res.ok) {
        const data = await res.json();
        setSelectedSchool(data);
      } else {
        setProfileError('Unable to load institution profile right now.');
      }
    } catch {
      setProfileError('Offline or network error loading institution profile.');
    }
  }, []);

  useEffect(() => {
    if (initialSchoolId && initialSchoolId > 0) {
      openProfile(initialSchoolId);
      onClearInitialSchoolId?.();
    }
  }, [initialSchoolId, openProfile, onClearInitialSchoolId]);

  const copyContact = async (s: School) => {
    const text = [
      s.name,
      `Code / Ref: ${s.code}`,
      `Directory: ${s.directory_section} (${s.institution_type})`,
      `${s.town}, ${s.district}, ${s.region} Region`,
      s.phone ? `Tel: ${s.phone}` : '',
      s.email ? `Email: ${s.email}` : '',
      s.website ? `Website: ${s.website}` : '',
      s.gps_location ? `GPS: ${s.gps_location}` : '',
      `Verification: ${s.verification_status} (${s.source_of_info || 'Public Register'})`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(s.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleSubmitInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitStatus(null);
    try {
      const res = await apiFetch('/api/public/institution-submissions', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(submitForm),
      });
      const d = await res.json();
      if (!res.ok) {
        setSubmitStatus({ok: false, msg: d.error || 'Submission failed.'});
      } else {
        setSubmitStatus({ok: true, msg: d.message || 'Submitted into Administrator Review Queue.'});
        setSubmitForm({
          name: '',
          directory_section: 'SHS',
          institution_category: 'Senior High Schools (SHS)',
          institution_type: 'Senior High School',
          region: 'Greater Accra',
          district: '',
          town: '',
          physical_address: '',
          school_type: 'Public',
          boarding_status: 'Boarding & Day',
          gender_policy: 'Mixed',
          code: '',
          website: '',
          phone: '',
          email: '',
          facilities: '',
          admission_requirements: '',
          published_fees: '',
          application_info: '',
          source_of_info: '',
          description: '',
        });
        fetchSchools();
        fetchCoverageMetadata();
      }
    } catch {
      setSubmitStatus({ok: false, msg: 'Network error submitting institution.'});
    } finally {
      setSubmitting(false);
    }
  };

  const dynamicCategories = useMemo(() => {
    if (categoryStats.length > 0) return categoryStats;
    return INSTITUTION_CATEGORIES.map((name, idx) => ({
      id: idx + 1,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name,
      description: '',
      regulator: '',
      default_section: 'Other Institutions' as DirectorySection,
      display_order: idx + 1,
      is_active: 1,
      institution_count: undefined,
    }));
  }, [categoryStats]);

  const activeSectionMeta = SECTION_TABS.find((t) => t.id === directorySection) || SECTION_TABS[0];
  const startIndex = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endIndex = Math.min(total, page * PAGE_SIZE);

  return (
    <div className="space-y-6 pb-8 lg:pb-2">
      {/* EduTrust Ghana Discovery Centre Hero Banner */}
      <section className="overflow-hidden rounded-2xl border border-[#2B40B6]/20 bg-white shadow-sm">
        <div aria-hidden="true" className="grid h-1 w-full grid-cols-3">
          <div className="bg-[#2B40B6]" />
          <div className="bg-[#D4AF37]" />
          <div className="bg-[#15803D]" />
        </div>

        <div className="bg-gradient-to-br from-[#070B45] via-[#0B0B60] to-[#1D35A8] px-5 py-6 sm:px-7 sm:py-7 text-white">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#F2D06B]">
                <GraduationCap className="h-4 w-4 shrink-0" />
                <span>EduTrust Ghana · School Discovery Centre</span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white">
                Discover the Right School for Your Future
              </h1>
              <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
                {activeSectionMeta.subtitle}
              </p>
              {coverageData?.summary && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1 text-xs text-slate-200 tabular-nums">
                  <span>
                    <strong className="text-[#F2D06B]">{coverageData.summary.active_total}</strong> Active Listings
                  </span>
                  <span>
                    <strong className="text-[#86EFAC]">{coverageData.summary.verified}</strong> Verified Records
                  </span>
                  <span>
                    <strong className="text-white">16</strong> Regions Covered
                  </span>
                  <span>
                    <strong className="text-white">{dynamicCategories.length}</strong> Institution Categories
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCoverageModal(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BarChart3 className="h-3.5 w-3.5 text-[#F2D06B]" />
                <span>Directory Coverage</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSubmitStatus(null);
                  setShowSubmitModal(true);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 text-[#F2D06B]" />
                <span>Suggest Institution</span>
              </button>

              <button
                type="button"
                onClick={() => (viewMode === 'compare' ? setViewMode('directory') : openComparisonCentre())}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'compare'
                    ? 'border border-[#F2D06B] bg-[#D4AF37] text-[#070B45]'
                    : 'bg-[#D4AF37] text-[#070B45] hover:bg-[#F2D06B]'
                }`}
              >
                <Scale className="h-3.5 w-3.5" />
                <span>
                  {viewMode === 'compare'
                    ? 'Back to Directory'
                    : `Compare (${compareIds.length}/4)`}
                </span>
              </button>

              {user && user.role !== 'counsellor' && user.role !== 'public_user' && (
                <button
                  type="button"
                  onClick={() => {
                    void authDownload('/api/admin/export/schools.csv', 'edutrust-ghana-institutions.csv');
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[#F2D06B]" />
                  <span>Export CSV</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Separated Directory Section Switcher + Comparison Centre Tab */}
      <div className="flex overflow-x-auto gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs">
        {SECTION_TABS.map((t) => {
          const Icon = t.icon;
          const active = viewMode === 'directory' && directorySection === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => switchSectionTab(t.id)}
              className={`inline-flex min-h-[40px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#0B0B60] text-white shadow-xs'
                  : 'text-slate-700 hover:bg-[#F5F7FB] hover:text-[#0B0B60]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={openComparisonCentre}
          className={`inline-flex min-h-[40px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            viewMode === 'compare'
              ? 'bg-[#D4AF37] text-[#070B45]'
              : 'border border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#0B0B60] hover:bg-[#D4AF37]/20'
          }`}
        >
          <Scale className="h-3.5 w-3.5 shrink-0" />
          <span>Compare Schools ({compareIds.length}/4)</span>
        </button>
      </div>

      {viewMode === 'compare' ? (
        <SchoolComparisonCentre
          selectedIds={compareIds}
          onChangeSelectedIds={setCompareIds}
          onOpenSchoolProfile={openProfile}
          onNavigateSection={onNavigateSection}
          onBackToDirectory={() => setViewMode('directory')}
          categoryStats={dynamicCategories}
        />
      ) : (
        <>
          {directorySection === 'STEM' && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-700">
              <strong className="text-[#0F172A]">STEM Directory Classification Standard: </strong>
              EduTrust Ghana separates <strong>Dedicated STEM Schools</strong> (Ministry of Education model STEM campuses) from{' '}
              <strong>Institutions with Specialised STEM Facilities / Initiatives</strong> and{' '}
              <strong>SHSs with Science &amp; Technology Programmes</strong>, so learners never confuse an ordinary science track with a purpose-built STEM academy.
            </div>
          )}

          {directorySection === 'TVET' && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-700">
              <strong className="text-[#0F172A]">Pre-Tertiary TVET Directory Distinction: </strong>
              This directory lists pre-tertiary <strong>Technical &amp; Vocational Institutes (CTVET / Ghana TVET Service / NVTI)</strong> offering hands-on National Certificate I &amp; II trades and apprenticeship pathways. For HND and BTech degree programmes, switch to the{' '}
              <button
                type="button"
                onClick={() => switchSectionTab('Technical University')}
                className="font-semibold text-[#2B40B6] underline cursor-pointer"
              >
                Technical Universities
              </button>{' '}
              tab.
            </div>
          )}

          {directorySection === 'Technical University' && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-700">
              <strong className="text-[#0F172A]">Public Technical Universities (GTEC): </strong>
              Ghana’s 10 converted public Technical Universities under the Technical Universities Act (Act 922, as amended) regulated by the Ghana Tertiary Education Commission (GTEC), offering HND, BTech, MTech, and practical engineering/applied degrees.
            </div>
          )}

          {profileError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
              {profileError}
            </div>
          )}

          {/* Search & Multi-Faceted Filter Centre */}
          <section
            aria-label="School search and filters"
            className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4"
          >
            {/* Primary Search Row + Saved Toggle + Reset Actions */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  aria-label="Search schools by name, CSSPS code, town, district, or programme"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search school name, CSSPS code, town, district, or programme..."
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#F5F7FB] py-2.5 pl-10 pr-28 text-sm text-[#0F172A] placeholder:text-slate-500 focus:border-[#2B40B6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={resetSearchOnly}
                    className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-[#2B40B6] hover:text-[#2B40B6] cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                    <span>Reset Search</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSavedOnly((prev) => !prev);
                    setPage(1);
                  }}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    savedOnly
                      ? 'border-[#D4AF37] bg-[#D4AF37] text-[#070B45]'
                      : 'border-slate-200 bg-[#F5F7FB] text-[#0F172A] hover:border-[#2B40B6]'
                  }`}
                >
                  <Bookmark className={`h-3.5 w-3.5 ${savedOnly ? 'fill-current' : 'text-[#2B40B6]'}`} />
                  <span className="tabular-nums">Saved ({savedIds.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFeaturedOnly((prev) => !prev);
                    setPage(1);
                  }}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    featuredOnly
                      ? 'border-[#2B40B6] bg-[#0B0B60] text-white'
                      : 'border-slate-200 bg-[#F5F7FB] text-[#0F172A] hover:border-[#2B40B6]'
                  }`}
                >
                  <Sparkles className={`h-3.5 w-3.5 ${featuredOnly ? 'text-[#F2D06B]' : 'text-[#D4AF37]'}`} />
                  <span>Featured</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen((prev) => !prev)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#2B40B6]/30 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B0B60] hover:bg-[#F5F7FB] lg:hidden cursor-pointer"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#2B40B6]" />
                  <span>
                    Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                  </span>
                  {mobileFiltersOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            {/* Responsive Filter Controls (Always visible on lg+, collapsible on mobile) */}
            <div className={`${mobileFiltersOpen ? 'block' : 'hidden'} lg:block space-y-3 border-t border-slate-100 pt-3.5`}>
              {/* Location & Type Selectors */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                <select
                  aria-label="Filter by region"
                  value={regionFilter}
                  onChange={(e) => {
                    setRegionFilter(e.target.value);
                    setDistrictFilter('All');
                    setPage(1);
                  }}
                  className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
                >
                  {orderedRegions.map((r) => (
                    <option key={r} value={r}>
                      {r === 'All' ? 'Region: All 16 Regions' : `${r} Region`}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by district"
                  value={districtFilter}
                  onChange={(e) => {
                    setDistrictFilter(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
                >
                  {availableDistricts.map((d) => (
                    <option key={d} value={d}>
                      {d === 'All' ? 'District: All Districts' : d}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={`Filter by ${dynamicCategories.length} school categories`}
                  value={institutionCategoryFilter}
                  onChange={(e) => {
                    setInstitutionCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">Category: All {dynamicCategories.length} Categories</option>
                  {dynamicCategories.map((cat) => (
                    <option key={cat.slug} value={cat.name}>
                      {cat.name}
                      {typeof cat.institution_count === 'number' ? ` (${cat.institution_count})` : ''}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by institution type"
                  value={institutionTypeFilter}
                  onChange={(e) => {
                    setInstitutionTypeFilter(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">Institution Type: All</option>
                  {facets.institutionTypes.map((it) => (
                    <option key={it} value={it}>
                      {it}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by boarding or day status"
                  value={boardingFilter}
                  onChange={(e) => {
                    setBoardingFilter(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">Boarding / Day: All</option>
                  <option value="Boarding & Day">Boarding &amp; Day</option>
                  <option value="Boarding">Boarding Only</option>
                  <option value="Day">Day Only</option>
                  <option value="Non-Residential">Non-Residential (Tertiary)</option>
                </select>
              </div>

              {/* Programmes, STEM, TVET, Ownership, GES Category & Verification Filters */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
                {directorySection !== 'TVET' && directorySection !== 'Technical University' && (
                  <select
                    aria-label="Filter by GES school category"
                    value={categoryFilter}
                    onChange={(e) => {
                      setCategoryFilter(e.target.value);
                      setPage(1);
                    }}
                    className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="All">GES Tier: All</option>
                    <option value="Category A">Category A</option>
                    <option value="Category B">Category B</option>
                    <option value="Category C">Category C</option>
                    <option value="STEM">Dedicated STEM</option>
                    <option value="Unclassified">Private / Unclassified</option>
                  </select>
                )}

                <select
                  aria-label="Filter by ownership status"
                  value={schoolTypeFilter}
                  onChange={(e) => {
                    setSchoolTypeFilter(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">Ownership: Public &amp; Private</option>
                  <option value="Public">Public (GES / MoE / GTEC)</option>
                  <option value="Private">Private (NaSIA / Accredited)</option>
                  <option value="Technical / Vocational">Technical / Vocational</option>
                </select>

                {directorySection !== 'TVET' && directorySection !== 'Technical University' && (
                  <select
                    aria-label="Filter by SHS programme"
                    value={programmeFilter}
                    onChange={(e) => {
                      setProgrammeFilter(e.target.value);
                      setPage(1);
                    }}
                    className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="All">SHS Programme: All</option>
                    {programmes.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Filter by STEM availability"
                  value={stemClassFilter}
                  onChange={(e) => {
                    setStemClassFilter(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">STEM Availability: All</option>
                  <option value="ANY_STEM">Any STEM Offering</option>
                  <option value="Dedicated STEM School">Dedicated STEM School</option>
                  <option value="Institution with Specialised STEM Facilities / Initiative">
                    Specialised STEM Facilities
                  </option>
                  <option value="SHS with Science & Technology Programme">
                    SHS with Science &amp; Tech
                  </option>
                </select>

                <select
                  aria-label="Filter by TVET and technical programmes"
                  value={tvetFilter}
                  onChange={(e) => {
                    setTvetFilter(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">TVET / Technical: All</option>
                  <option value="any_tvet">Has TVET / Technical Programmes</option>
                  <option value="tvet_only">Pre-Tertiary TVET Institutes</option>
                  <option value="tu_only">Technical Universities (HND / BTech)</option>
                </select>

                <input
                  type="text"
                  aria-label="Filter by programme or trade offered"
                  value={programmeQueryInput}
                  onChange={(e) => setProgrammeQueryInput(e.target.value)}
                  placeholder="Course / trade (e.g. Robotics, Nursing)..."
                  className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] placeholder:text-slate-500 focus:border-[#2B40B6] focus:outline-none"
                />

                <select
                  aria-label="Filter by verification status"
                  value={verificationFilter}
                  onChange={(e) => {
                    setVerificationFilter(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="All">Verification: All Tiers</option>
                  <option value="Verified">Verified Only</option>
                  <option value="Provisional">Provisional Only</option>
                  <option value="Unverified">Unverified Only</option>
                </select>

                <select
                  aria-label="Sort institutions"
                  value={sortOrder}
                  onChange={(e) => {
                    setSortOrder(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="default">Sort: Recommended</option>
                  <option value="verified_first">Sort: Verified First</option>
                  <option value="name_asc">Sort: Name (A–Z)</option>
                  <option value="name_desc">Sort: Name (Z–A)</option>
                  <option value="region_asc">Sort: Region (A–Z)</option>
                  <option value="category_asc">Sort: Category (A–Z)</option>
                </select>
              </div>
            </div>

            {/* Active Result Summary + Explicit Clear Filters & Reset Search Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
              <div className="text-slate-600 tabular-nums">
                {savedOnly ? (
                  <>
                    Viewing <strong className="text-[#0F172A]">{total}</strong> saved{' '}
                    {total === 1 ? 'school' : 'schools'}
                  </>
                ) : (
                  <>
                    Showing <strong className="text-[#0F172A]">{startIndex}–{endIndex}</strong> of{' '}
                    <strong className="text-[#0F172A]">{total}</strong> institutions
                  </>
                )}
              </div>

              {hasAnySearchOrFilter && (
                <div className="flex flex-wrap items-center gap-2">
                  {searchInput.trim() && (
                    <button
                      type="button"
                      onClick={resetSearchOnly}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-[#F5F7FB] px-2.5 py-1 text-xs font-semibold text-[#0F172A] hover:border-[#2B40B6] hover:text-[#2B40B6] cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                      <span>Reset Search</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#2B40B6]/30 bg-[#2B40B6]/5 px-3 py-1 text-xs font-semibold text-[#0B0B60] hover:bg-[#2B40B6] hover:text-white transition-colors cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Clear Filters</span>
                  </button>
                </div>
              )}
            </div>
          </section>

          <AdBanner
            placement={
              directorySection === 'STEM'
                ? 'STEM'
                : directorySection === 'TVET'
                  ? 'TVET'
                  : 'School Directory'
            }
            onNavigateSection={onNavigateSection}
          />

          {/* Institution Cards Grid */}
          {loading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white p-5" />
              ))}
            </div>
          ) : schools.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
              <Building2 className="mx-auto h-10 w-10 text-[#2B40B6]" />
              <h2 className="mt-3 font-display text-lg font-bold text-[#0F172A]">
                {savedOnly && savedIds.length === 0
                  ? 'No saved schools yet'
                  : 'No matching institutions found'}
              </h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
                {savedOnly && savedIds.length === 0
                  ? 'Tap the bookmark icon on any school listing card or profile to save favourites for quick comparison.'
                  : 'Try adjusting your search keywords or clearing one of your region, category, STEM, or TVET filters.'}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {searchInput.trim() && (
                  <button
                    type="button"
                    onClick={resetSearchOnly}
                    className="min-h-[40px] rounded-xl border border-slate-200 bg-[#F5F7FB] px-4 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#2B40B6] cursor-pointer"
                  >
                    Reset Search
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="min-h-[40px] rounded-xl bg-[#0B0B60] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6] transition-colors cursor-pointer"
                >
                  {savedOnly ? 'Browse All Institutions' : 'Clear Filters'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {schools.map((school) => {
                  const isSaved = savedIds.includes(school.id);
                  const isCompared = compareIds.includes(school.id);
                  const compareFull = compareIds.length >= 4 && !isCompared;
                  const isNumericCssps = /^\d{7}$/.test(school.code);
                  const logoUrl = sanitizeExternalUrl(school.logo_url, false, true);
                  const showLogoImg = Boolean(logoUrl) && !failedLogos[school.id];
                  const safeWebsite = sanitizeExternalUrl(school.website);
                  const programmeSummaryList =
                    school.training_programmes && school.training_programmes.length > 0
                      ? school.training_programmes
                      : school.programmes?.map((p) => p.name) || [];

                  return (
                    <article
                      key={school.id}
                      className={`group flex flex-col justify-between rounded-2xl border bg-white p-5 transition-all hover:border-[#2B40B6] hover:shadow-sm ${
                        Number(school.is_sponsored) === 1
                          ? 'border-[#D4AF37]/70'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="space-y-3">
                        {/* Card Top Meta Row: Code + Verification + Save Bookmark */}
                        <div className="flex items-start justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-mono font-bold text-[#2B40B6] tabular-nums">
                              {isNumericCssps ? `CSSPS ${school.code}` : school.code}
                            </span>
                            {Number(school.is_sponsored) === 1 && (
                              <span className="font-bold uppercase tracking-wider text-[10px] text-[#B45309]">
                                · Sponsored
                              </span>
                            )}
                            {Number(school.is_featured) === 1 && (
                              <span className="font-bold uppercase tracking-wider text-[10px] text-[#0B0B60]">
                                · Featured
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                school.verification_status === 'Verified'
                                  ? 'text-[#15803D]'
                                  : school.verification_status === 'Provisional'
                                    ? 'text-amber-700'
                                    : 'text-amber-900'
                              }`}
                            >
                              {school.verification_status === 'Verified' ? (
                                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                              ) : (
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              )}
                              <span>{school.verification_status}</span>
                            </span>

                            <button
                              type="button"
                              aria-label={isSaved ? `Remove ${school.name} from saved schools` : `Save ${school.name}`}
                              title={isSaved ? 'Saved to favourites' : 'Save school'}
                              onClick={() => toggleSaveSchool(school)}
                              className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                                isSaved
                                  ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#0B0B60]'
                                  : 'border-slate-200 bg-[#F5F7FB] text-slate-500 hover:border-[#2B40B6] hover:text-[#2B40B6]'
                              }`}
                            >
                              <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-[#D4AF37] text-[#0B0B60]' : ''}`} />
                            </button>
                          </div>
                        </div>

                        {/* School Logo / Monogram + Identity */}
                        <div className="flex items-start gap-3">
                          {showLogoImg ? (
                            <img
                              src={apiUrl(logoUrl!)}
                              alt={`${school.name} logo`}
                              referrerPolicy="no-referrer"
                              onError={() => setFailedLogos((prev) => ({...prev, [school.id]: true}))}
                              className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-1"
                            />
                          ) : (
                            <div
                              aria-hidden="true"
                              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#2B40B6]/20 bg-gradient-to-br from-[#070B45] to-[#2B40B6] font-display text-sm font-extrabold text-[#F2D06B]"
                            >
                              {getSchoolInitials(school.name)}
                            </div>
                          )}

                          <div className="min-w-0">
                            <h3 className="font-display text-base sm:text-lg font-bold text-[#0F172A] leading-snug group-hover:text-[#2B40B6] transition-colors">
                              <button
                                type="button"
                                onClick={() => openProfile(school.id)}
                                className="text-left cursor-pointer"
                              >
                                {school.name}
                              </button>
                            </h3>
                            <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
                              <MapPin className="h-3 w-3 shrink-0 text-[#2B40B6]" />
                              <span className="truncate">
                                {school.town}, {school.district} · {school.region} Region
                              </span>
                            </p>
                          </div>
                        </div>

                        {/* Unverified Explicit Caution Banner */}
                        {school.verification_status === 'Unverified' && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                            Unverified listing — confirm codes, fees &amp; admission details with official GES/NaSIA/CTVET authorities.
                          </div>
                        )}

                        {/* Category / Type / Boarding Metadata */}
                        <div className="space-y-0.5 text-xs">
                          <div className="font-semibold uppercase tracking-wide text-[11px] text-[#2B40B6]">
                            {school.institution_category || school.directory_section}
                          </div>
                          <div className="font-medium text-[#0B0B60]">
                            {school.institution_type}
                            {school.category && school.category !== 'Unclassified' ? ` · ${school.category}` : ''}
                            {` · ${school.boarding_status}`}
                          </div>
                          {school.stem_classification && (
                            <div className="flex items-center gap-1 pt-0.5 font-medium text-[#15803D]">
                              <Microscope className="h-3 w-3 shrink-0" />
                              <span>{school.stem_classification}</span>
                            </div>
                          )}
                        </div>

                        {/* Description */}
                        <p className="text-xs sm:text-sm leading-relaxed text-slate-600 line-clamp-2">
                          {school.description}
                        </p>

                        {/* Available Programmes / Trades Preview */}
                        {programmeSummaryList.length > 0 && (
                          <div className="rounded-xl border border-slate-100 bg-[#F5F7FB] px-3 py-2 text-xs text-slate-700">
                            <span className="font-semibold text-[#0F172A]">
                              {school.directory_section === 'TVET'
                                ? 'Trades: '
                                : school.directory_section === 'Technical University' ||
                                    school.directory_section === 'Other Institutions'
                                  ? 'Programmes: '
                                  : 'Programmes: '}
                            </span>
                            {programmeSummaryList.slice(0, 3).join(' · ')}
                            {programmeSummaryList.length > 3
                              ? ` (+${programmeSummaryList.length - 3} more)`
                              : ''}
                          </div>
                        )}

                        {/* Genuine Verified Admission / Contact Signals (only shown where real fields exist) */}
                        {(school.admission_requirements || school.phone || safeWebsite) && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                            {school.phone && (
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <Phone className="h-3 w-3 text-[#2B40B6]" />
                                {school.phone}
                              </span>
                            )}
                            {safeWebsite && (
                              <span className="inline-flex items-center gap-1 text-[#2B40B6] font-medium">
                                <Globe className="h-3 w-3" />
                                Official Website
                              </span>
                            )}
                            {school.admission_requirements && (
                              <span className="text-[#15803D] font-medium">Admission Info Published</span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Card Footer Actions */}
                      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                        <button
                          type="button"
                          onClick={() => openProfile(school.id)}
                          className="min-h-[40px] flex-1 rounded-xl bg-[#0B0B60] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          View School Profile
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => copyContact(school)}
                            title="Copy school contact summary"
                            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-[#F5F7FB] px-2.5 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#2B40B6] hover:bg-white cursor-pointer"
                          >
                            {copiedId === school.id ? (
                              <Check className="h-3.5 w-3.5 text-[#15803D]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 text-slate-600" />
                            )}
                            <span className="hidden sm:inline">
                              {copiedId === school.id ? 'Copied' : 'Copy'}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={compareFull}
                            onClick={() => toggleCompare(school)}
                            title={compareFull ? 'Comparison limit of 4 institutions reached' : undefined}
                            className={`inline-flex min-h-[40px] items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                              isCompared
                                ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#070B45]'
                                : 'border-slate-200 bg-[#F5F7FB] text-[#0F172A] hover:border-[#2B40B6] hover:bg-white'
                            }`}
                          >
                            <Scale className="h-3.5 w-3.5 text-[#2B40B6]" />
                            <span>{isCompared ? 'Selected' : compareFull ? 'Max 4' : 'Compare'}</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs">
                  <div className="text-slate-600 tabular-nums">
                    Page <strong className="text-[#0F172A]">{page}</strong> of{' '}
                    <strong className="text-[#0F172A]">{totalPages}</strong> ({total} records)
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-[#0F172A] hover:bg-[#F5F7FB] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>Previous</span>
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-[#0F172A] hover:bg-[#F5F7FB] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Sticky Quick-Compare Action Dock (clears mobile bottom nav on < lg) */}
              {compareIds.length > 0 && (
                <div className="sticky bottom-16 lg:bottom-3 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D4AF37]/70 bg-[#070B45] px-4 py-3 text-white shadow-xl">
                  <div className="text-xs sm:text-sm">
                    <strong className="text-[#F2D06B] tabular-nums">{compareIds.length} of 4</strong> institutions selected for side-by-side comparison.
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCompareIds([])}
                      className="min-h-[36px] rounded-lg border border-white/25 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 cursor-pointer"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={openComparisonCentre}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-1.5 text-xs font-bold text-[#070B45] hover:bg-[#F2D06B] cursor-pointer"
                    >
                      <Scale className="h-3.5 w-3.5" />
                      <span>Compare Now ({compareIds.length}/4)</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Professional Institution Profile Modal */}
      {selectedSchool && (
        <SchoolProfileModal
          profile={selectedSchool}
          isSaved={savedIds.includes(selectedSchool.school.id)}
          isCompared={compareIds.includes(selectedSchool.school.id)}
          compareCount={compareIds.length}
          compareFull={compareIds.length >= 4 && !compareIds.includes(selectedSchool.school.id)}
          copied={copiedId === selectedSchool.school.id}
          onToggleSave={toggleSaveSchool}
          onToggleCompare={toggleCompare}
          onCopyContact={copyContact}
          onNavigateSection={onNavigateSection}
          onClose={() => setSelectedSchool(null)}
        />
      )}

      {/* Suggest New Institution Modal (Enters Pending Review Queue) */}
      {showSubmitModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="suggest-institution-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#070B45]/70 p-4"
          onClick={() => setShowSubmitModal(false)}
        >
          <form
            onSubmit={handleSubmitInstitution}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 id="suggest-institution-title" className="font-display text-lg font-bold text-[#0F172A]">
                  Suggest Missing Educational Institution
                </h3>
                <p className="text-xs text-slate-600">
                  Submissions enter the directory marked <strong className="text-[#0F172A]">Unverified</strong> until an administrator confirms details against an official regulatory source.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close submission modal"
                onClick={() => setShowSubmitModal(false)}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-[#F5F7FB] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {submitStatus && (
              <div
                className={`rounded-lg border p-3 text-xs ${
                  submitStatus.ok
                    ? 'border-[#2B40B6]/30 bg-[#2B40B6]/10 text-[#0B0B60]'
                    : 'border-red-200 bg-red-50 text-red-900'
                }`}
              >
                {submitStatus.msg}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#0F172A]">Official Institution Name *</label>
                <input
                  required
                  value={submitForm.name}
                  onChange={(e) => setSubmitForm({...submitForm, name: e.target.value})}
                  placeholder="e.g. Ejisuman Senior High School"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-[#0F172A]">Directory Section</label>
                <select
                  value={submitForm.directory_section}
                  onChange={(e) =>
                    setSubmitForm({...submitForm, directory_section: e.target.value as DirectorySection})
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="SHS">SHS Directory</option>
                  <option value="TVET">Pre-Tertiary TVET</option>
                  <option value="Technical University">Technical University (GTEC)</option>
                  <option value="STEM">Dedicated STEM School</option>
                  <option value="Other Institutions">Other Institutions</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#0F172A]">Institution Category</label>
                <select
                  value={submitForm.institution_category}
                  onChange={(e) => setSubmitForm({...submitForm, institution_category: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  {dynamicCategories.map((cat) => (
                    <option key={cat.slug} value={cat.name}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#0F172A]">Region *</label>
                <select
                  value={submitForm.region}
                  onChange={(e) => setSubmitForm({...submitForm, region: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  {GHANA_REGIONS_ORDER.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#0F172A]">District / Municipal *</label>
                <input
                  required
                  value={submitForm.district}
                  onChange={(e) => setSubmitForm({...submitForm, district: e.target.value})}
                  placeholder="e.g. Ejisu Municipal"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-[#0F172A]">Town / Community *</label>
                <input
                  required
                  value={submitForm.town}
                  onChange={(e) => setSubmitForm({...submitForm, town: e.target.value})}
                  placeholder="e.g. Ejisu"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-[#0F172A]">Physical / Street Address (Optional)</label>
                <input
                  value={submitForm.physical_address}
                  onChange={(e) => setSubmitForm({...submitForm, physical_address: e.target.value})}
                  placeholder="e.g. Plot 12 Liberation Road"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-[#0F172A]">CSSPS / Institutional Code (if known)</label>
                <input
                  value={submitForm.code}
                  onChange={(e) => setSubmitForm({...submitForm, code: e.target.value})}
                  placeholder="Optional code"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-[#0F172A]">Ownership</label>
                <select
                  value={submitForm.school_type}
                  onChange={(e) => setSubmitForm({...submitForm, school_type: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Public">Public</option>
                  <option value="Private">Private</option>
                  <option value="Technical / Vocational">Technical / Vocational</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#0F172A]">Admission Requirements (if published)</label>
                <input
                  value={submitForm.admission_requirements}
                  onChange={(e) => setSubmitForm({...submitForm, admission_requirements: e.target.value})}
                  placeholder="Optional official entry notes"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium text-[#0F172A]">Official Reference / Source URL or GES Document</label>
                <input
                  value={submitForm.source_of_info}
                  onChange={(e) => setSubmitForm({...submitForm, source_of_info: e.target.value})}
                  placeholder="e.g. GES Selection Register / CTVET Portal / Official Website"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F5F7FB] cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#0B0B60] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6] cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Submit for Verification'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Directory Coverage & Verification Report Modal */}
      {showCoverageModal && coverageData && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="coverage-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#070B45]/70 p-4"
          onClick={() => setShowCoverageModal(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-gradient-to-r from-[#070B45] via-[#0B0B60] to-[#2B40B6] px-6 py-4 text-white">
              <div>
                <h3 id="coverage-modal-title" className="font-display text-xl font-bold text-white">
                  Ghana Educational Directory Coverage &amp; Verification Audit
                </h3>
                <p className="text-xs text-slate-200">
                  Live database distribution across all {coverageData.byCategory.length} categories, 16 regions, and 3 verification tiers
                </p>
              </div>
              <button
                type="button"
                aria-label="Close directory coverage modal"
                onClick={() => setShowCoverageModal(false)}
                className="rounded-lg p-2 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                <div className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-3.5">
                  <div className="text-slate-600">Active Listed</div>
                  <div className="mt-1 font-display text-2xl font-bold text-[#0F172A] tabular-nums">
                    {coverageData.summary.active_total}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
                  <div className="text-[#15803D] font-medium">Verified</div>
                  <div className="mt-1 font-display text-2xl font-bold text-[#15803D] tabular-nums">
                    {coverageData.summary.verified}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                  <div className="text-amber-700 font-medium">Provisional</div>
                  <div className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">
                    {coverageData.summary.provisional}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-slate-700 font-medium">Unverified</div>
                  <div className="mt-1 font-display text-2xl font-bold text-slate-700 tabular-nums">
                    {coverageData.summary.unverified}
                  </div>
                </div>
              </div>

              {coverageData.missingCategories.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                  <div>
                    <strong>Categories Currently Without Verified Listings ({coverageData.missingCategories.length}):</strong>{' '}
                    {coverageData.missingCategories.join(', ')}. Suggest verified institutions or upload authoritative registers via the Admin Console rather than using placeholder names.
                  </div>
                </div>
              )}

              <div>
                <h4 className="font-display text-base font-semibold text-[#0F172A] mb-2.5">
                  Coverage Across All {coverageData.byCategory.length} Categories (Click to Filter)
                </h4>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-[#F5F7FB] text-[#0F172A]">
                      <tr>
                        <th className="p-2.5">Category</th>
                        <th className="p-2.5">Regulator</th>
                        <th className="p-2.5 text-right">Total</th>
                        <th className="p-2.5 text-right">Verified</th>
                        <th className="p-2.5 text-right">Provisional</th>
                        <th className="p-2.5 text-right">Unverified</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {coverageData.byCategory.map((c) => (
                        <tr key={c.slug} className="hover:bg-[#F5F7FB]">
                          <td className="p-2.5 font-medium text-[#0F172A]">
                            <button
                              type="button"
                              onClick={() => {
                                setDirectorySection('All');
                                setInstitutionCategoryFilter(c.name);
                                setPage(1);
                                setShowCoverageModal(false);
                              }}
                              className="text-left text-[#2B40B6] hover:underline cursor-pointer"
                            >
                              {c.name}
                            </button>
                          </td>
                          <td className="p-2.5 text-slate-600">{c.regulator}</td>
                          <td className="p-2.5 text-right font-mono font-semibold tabular-nums">
                            {Number(c.total) === 0 ? (
                              <span className="text-amber-700">0</span>
                            ) : (
                              c.total
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono text-[#15803D] tabular-nums">{c.verified || 0}</td>
                          <td className="p-2.5 text-right font-mono text-amber-700 tabular-nums">{c.provisional || 0}</td>
                          <td className="p-2.5 text-right font-mono text-slate-600 tabular-nums">{c.unverified || 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="font-display text-base font-semibold text-[#0F172A] mb-2.5">
                  Ghana 16-Region Coverage (Click to Filter)
                </h4>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
                  {coverageData.byRegion.map((r) => (
                    <button
                      key={r.region}
                      type="button"
                      onClick={() => {
                        setRegionFilter(r.region);
                        setDistrictFilter('All');
                        setPage(1);
                        setShowCoverageModal(false);
                      }}
                      className="rounded-xl border border-slate-200 bg-white p-2.5 text-left hover:border-[#2B40B6] cursor-pointer"
                    >
                      <div className="font-semibold text-[#0F172A]">{r.region}</div>
                      <div className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                        Total: <strong className="text-[#2B40B6]">{r.total}</strong> · Ver: {r.verified}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-3 text-[11px] text-slate-600">
                <strong>Contact &amp; Field Completeness Audit:</strong> Out of {coverageData.summary.active_total} active listings,{' '}
                {coverageData.summary.missing_website} lack an official website, {coverageData.summary.missing_phone} lack a verified telephone contact,{' '}
                {coverageData.summary.missing_email} lack an official email, and {coverageData.summary.missing_address} lack a street address. Missing fields remain empty rather than guessed.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
