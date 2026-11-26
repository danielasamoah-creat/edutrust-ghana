import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertCircle,
  BarChart3,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Globe,
  GraduationCap,
  Layers,
  Mail,
  MapPin,
  MessageCircle,
  Microscope,
  Phone,
  Plus,
  Scale,
  School as SchoolIcon,
  Search,
  ShieldCheck,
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
  type ProspectusRecord,
  type School,
} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {AdBanner} from './AdBanner';

interface SchoolsModuleProps {
  programmes: Programme[];
  user: AuthUser | null;
  initialDirectorySection?: DirectorySection | 'All';
  onNavigateSection?: (section: string) => void;
}

const SECTION_TABS: Array<{
  id: DirectorySection | 'All';
  label: string;
  subtitle: string;
  icon: LucideIcon;
}> = [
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
  {
    id: 'All',
    label: 'All Institutions',
    subtitle: 'Browse every Ghanaian institution across all 23 official educational categories in one unified searchable directory.',
    icon: Layers,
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

export const SchoolsModule: React.FC<SchoolsModuleProps> = ({
  programmes,
  user,
  initialDirectorySection = 'SHS',
  onNavigateSection,
}) => {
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

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState('All');
  const [districtFilter, setDistrictFilter] = useState('All');
  const [institutionCategoryFilter, setInstitutionCategoryFilter] = useState('All');
  const [institutionTypeFilter, setInstitutionTypeFilter] = useState('All');
  const [schoolTypeFilter, setSchoolTypeFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [boardingFilter, setBoardingFilter] = useState('All');
  const [stemClassFilter, setStemClassFilter] = useState('All');
  const [verificationFilter, setVerificationFilter] = useState('All');
  const [programmeFilter, setProgrammeFilter] = useState('All');
  const [programmeQueryInput, setProgrammeQueryInput] = useState('');
  const [debouncedProgrammeQuery, setDebouncedProgrammeQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('default');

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

  const [compareMap, setCompareMap] = useState<Record<number, School>>({});
  const [comparedDetails, setComparedDetails] = useState<Array<School & {prospectuses?: ProspectusRecord[]}>>([]);
  const [compareLoading, setCompareLoading] = useState(false);
  const [showCompare, setShowCompare] = useState(false);

  const [selectedSchool, setSelectedSchool] = useState<{
    school: School;
    programmes: Array<{id: number; name: string; classification: string; entry_requirements: string; cut_off_note: string}>;
    prospectuses: ProspectusRecord[];
  } | null>(null);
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
        fetch('/api/public/institution-categories'),
        fetch('/api/public/directory-coverage'),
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
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('directory_section', directorySection);
      params.set('page', String(page));
      params.set('limit', String(PAGE_SIZE));
      if (debouncedQuery) params.set('q', debouncedQuery);
      if (regionFilter !== 'All') params.set('region', regionFilter);
      if (districtFilter !== 'All') params.set('district', districtFilter);
      if (institutionCategoryFilter !== 'All') params.set('institution_category', institutionCategoryFilter);
      if (institutionTypeFilter !== 'All') params.set('institution_type', institutionTypeFilter);
      if (schoolTypeFilter !== 'All') params.set('school_type', schoolTypeFilter);
      if (categoryFilter !== 'All') params.set('category', categoryFilter);
      if (boardingFilter !== 'All') params.set('boarding_status', boardingFilter);
      if (stemClassFilter !== 'All') params.set('stem_classification', stemClassFilter);
      if (verificationFilter !== 'All') params.set('verification_status', verificationFilter);
      if (programmeFilter !== 'All') params.set('programme_id', programmeFilter);
      if (debouncedProgrammeQuery) params.set('programme_query', debouncedProgrammeQuery);
      if (sortOrder !== 'default') params.set('sort', sortOrder);

      const res = await fetch(`/api/public/schools?${params.toString()}`);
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
    debouncedQuery,
    regionFilter,
    districtFilter,
    institutionCategoryFilter,
    institutionTypeFilter,
    schoolTypeFilter,
    categoryFilter,
    boardingFilter,
    stemClassFilter,
    verificationFilter,
    programmeFilter,
    debouncedProgrammeQuery,
    sortOrder,
  ]);

  useEffect(() => {
    fetchSchools();
  }, [fetchSchools]);

  const switchSectionTab = (next: DirectorySection | 'All') => {
    setDirectorySection(next);
    setPage(1);
    setDistrictFilter('All');
    setInstitutionCategoryFilter('All');
    setInstitutionTypeFilter('All');
    setCategoryFilter('All');
    setStemClassFilter('All');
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
    setVerificationFilter('All');
    setProgrammeFilter('All');
    setSortOrder('default');
    setPage(1);
  };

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

  const compareSchools = useMemo(() => Object.values(compareMap), [compareMap]);

  const toggleCompare = (school: School) => {
    setCompareMap((prev) => {
      if (prev[school.id]) {
        const copy = {...prev};
        delete copy[school.id];
        return copy;
      }
      if (Object.keys(prev).length >= 4) return prev;
      return {...prev, [school.id]: school};
    });
  };

  const openComparisonModal = async () => {
    setShowCompare(true);
    const ids = compareSchools.map((s) => s.id);
    if (ids.length === 0) return;
    setCompareLoading(true);
    try {
      const res = await fetch(`/api/public/schools/compare?ids=${ids.join(',')}`);
      if (res.ok) {
        const data = await res.json();
        setComparedDetails(Array.isArray(data.institutions) ? data.institutions : compareSchools);
      } else {
        setComparedDetails(compareSchools);
      }
    } catch {
      setComparedDetails(compareSchools);
    } finally {
      setCompareLoading(false);
    }
  };

  const openProfile = async (id: number) => {
    setProfileError('');
    try {
      const res = await fetch(`/api/public/schools/${id}`);
      if (res.ok) {
        const data = await res.json();
        setSelectedSchool(data);
      } else {
        setProfileError('Unable to load institution profile right now.');
      }
    } catch {
      setProfileError('Offline or network error loading institution profile.');
    }
  };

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
      const res = await fetch('/api/public/institution-submissions', {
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
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#151515]">
            Explore Ghanaian Educational Institutions
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm sm:text-base text-[#424248]">
            {activeSectionMeta.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCoverageModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6] hover:text-[#2B40B6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BarChart3 className="h-3.5 w-3.5 text-[#2B40B6]" />
            Directory Coverage ({dynamicCategories.length} Categories)
          </button>

          <button
            type="button"
            onClick={() => {
              setSubmitStatus(null);
              setShowSubmitModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6] hover:text-[#2B40B6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-[#2B40B6]" />
            Suggest Institution
          </button>

          {compareSchools.length > 0 && (
            <button
              type="button"
              onClick={openComparisonModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Scale className="h-3.5 w-3.5" />
              Compare ({compareSchools.length}/4)
            </button>
          )}

          {user && user.role !== 'counsellor' && user.role !== 'public_user' && (
            <a
              href="/api/admin/export/schools.csv"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#151515] hover:bg-[#F2F2F2] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-[#2B40B6]" />
              Export CSV
            </a>
          )}
        </div>
      </div>

      {/* Separated Directory Section Switcher */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E0E0E1] bg-white p-1.5">
        {SECTION_TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => switchSectionTab(t.id)}
              className={`inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                directorySection === t.id
                  ? 'bg-[#2B40B6] text-white'
                  : 'text-[#424248] hover:bg-[#F2F2F2] hover:text-[#0B0B60]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {directorySection === 'STEM' && (
        <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 text-xs leading-relaxed text-[#424248]">
          <strong className="text-[#151515]">STEM Directory Classification Standard: </strong>
          EduTrust Ghana separates <strong>Dedicated STEM Schools</strong> (newly established Ministry of Education model STEM campuses) from{' '}
          <strong>Institutions with Specialised STEM Facilities / Initiatives</strong> and{' '}
          <strong>SHSs with Science &amp; Technology Programmes</strong>, so learners never confuse an ordinary science track with a purpose-built STEM academy.
        </div>
      )}

      {directorySection === 'TVET' && (
        <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 text-xs leading-relaxed text-[#424248]">
          <strong className="text-[#151515]">Pre-Tertiary TVET Directory Distinction: </strong>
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
        <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 text-xs leading-relaxed text-[#424248]">
          <strong className="text-[#151515]">Public Technical Universities (GTEC): </strong>
          Ghana’s 10 converted public Technical Universities under the Technical Universities Act (Act 922, as amended) regulated by the Ghana Tertiary Education Commission (GTEC), offering HND, BTech, MTech, and practical engineering/applied degrees.
        </div>
      )}

      {profileError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-900">
          {profileError}
        </div>
      )}

      {/* Search & Multi-Faceted Filter Bar */}
      <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 sm:p-5 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A5A62]" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, code, town, district..."
              className="w-full rounded-lg border border-[#E0E0E1] bg-white py-2.5 pl-9 pr-3 text-sm text-[#151515] placeholder:text-[#5A5A62] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
            />
          </div>

          <select
            aria-label="Filter by region"
            value={regionFilter}
            onChange={(e) => {
              setRegionFilter(e.target.value);
              setDistrictFilter('All');
              setPage(1);
            }}
            className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2.5 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
          >
            {orderedRegions.map((r) => (
              <option key={r} value={r}>
                {r === 'All' ? 'All 16 Regions' : r}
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
            className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2.5 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
          >
            {availableDistricts.map((d) => (
              <option key={d} value={d}>
                {d === 'All' ? 'All Districts' : d}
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
            className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2.5 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
          >
            <option value="All">All Institution Types</option>
            {facets.institutionTypes.map((it) => (
              <option key={it} value={it}>
                {it}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by ownership status"
            value={schoolTypeFilter}
            onChange={(e) => {
              setSchoolTypeFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2.5 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
          >
            <option value="All">Public &amp; Private (All)</option>
            <option value="Public">Public (GES / MoE)</option>
            <option value="Private">Private (NaSIA)</option>
            <option value="Technical / Vocational">Technical / Vocational</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E0E0E1] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {directorySection !== 'TVET' && directorySection !== 'Technical University' && (
              <select
                aria-label="Filter by GES category"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              >
                <option value="All">All Categories</option>
                <option value="Category A">Category A</option>
                <option value="Category B">Category B</option>
                <option value="Category C">Category C</option>
                <option value="STEM">Dedicated STEM</option>
                <option value="Unclassified">Private / Unclassified</option>
              </select>
            )}

            <select
              aria-label="Filter by boarding status"
              value={boardingFilter}
              onChange={(e) => {
                setBoardingFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">Boarding / Day (All)</option>
              <option value="Boarding & Day">Boarding &amp; Day</option>
              <option value="Boarding">Boarding Only</option>
              <option value="Day">Day Only</option>
              <option value="Non-Residential">Non-Residential (Tertiary)</option>
            </select>

            {directorySection === 'STEM' && (
              <select
                aria-label="Filter by STEM classification"
                value={stemClassFilter}
                onChange={(e) => {
                  setStemClassFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              >
                <option value="All">All STEM Classifications</option>
                <option value="Dedicated STEM School">Dedicated STEM School</option>
                <option value="Institution with Specialised STEM Facilities / Initiative">Specialised STEM Facilities</option>
                <option value="SHS with Science & Technology Programme">SHS with Science &amp; Tech Programme</option>
              </select>
            )}

            {directorySection !== 'TVET' && directorySection !== 'Technical University' && (
              <select
                aria-label="Filter by SHS programme"
                value={programmeFilter}
                onChange={(e) => {
                  setProgrammeFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              >
                <option value="All">All SHS Programmes</option>
                {programmes.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label={`Filter by ${dynamicCategories.length} institution categories`}
              value={institutionCategoryFilter}
              onChange={(e) => {
                setInstitutionCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="max-w-xs rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">All {dynamicCategories.length} Institution Categories</option>
              {dynamicCategories.map((cat) => (
                <option key={cat.slug} value={cat.name}>
                  {cat.name}
                  {typeof cat.institution_count === 'number'
                    ? ` (${cat.institution_count})`
                    : ''}
                </option>
              ))}
            </select>

            <input
              type="text"
              aria-label="Filter by programme or course offered"
              value={programmeQueryInput}
              onChange={(e) => setProgrammeQueryInput(e.target.value)}
              placeholder="Programme / course offered (e.g. Nursing, Engineering)..."
              className="w-56 rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] placeholder:text-[#5A5A62] focus:border-[#2B40B6] focus:outline-none"
            />

            <select
              aria-label="Filter by verification status"
              value={verificationFilter}
              onChange={(e) => {
                setVerificationFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">All Verification Status</option>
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
              className="rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="default">Sort: Default Order</option>
              <option value="name_asc">Sort: Name (A–Z)</option>
              <option value="name_desc">Sort: Name (Z–A)</option>
              <option value="region_asc">Sort: Region (A–Z)</option>
              <option value="category_asc">Sort: Category (A–Z)</option>
              <option value="verified_first">Sort: Verified First</option>
            </select>

            {(searchInput ||
              programmeQueryInput ||
              regionFilter !== 'All' ||
              districtFilter !== 'All' ||
              institutionCategoryFilter !== 'All' ||
              institutionTypeFilter !== 'All' ||
              schoolTypeFilter !== 'All' ||
              categoryFilter !== 'All' ||
              boardingFilter !== 'All' ||
              stemClassFilter !== 'All' ||
              verificationFilter !== 'All' ||
              programmeFilter !== 'All' ||
              sortOrder !== 'default') && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-medium text-[#2B40B6] hover:underline cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>

          <div className="text-xs text-[#4B4B52] tabular-nums">
            Showing <strong className="text-[#151515]">{startIndex}–{endIndex}</strong> of{' '}
            <strong className="text-[#151515]">{total}</strong> institutions
          </div>
        </div>
      </div>

      <AdBanner placement="School Directory" onNavigateSection={onNavigateSection} />

      {/* Institution Cards */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-60 animate-pulse rounded-xl border border-[#E0E0E1] bg-white p-5" />
          ))}
        </div>
      ) : schools.length === 0 ? (
        <div className="rounded-xl border border-[#E0E0E1] bg-white p-10 text-center">
          <h3 className="font-display text-lg font-semibold text-[#151515]">No matching institutions found</h3>
          <p className="mt-1 text-sm text-[#424248]">
            Try clearing one of your region, district, category, or verification filters.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="mt-4 rounded-lg bg-[#2B40B6] px-4 py-2 text-sm font-medium text-white hover:bg-[#0B0B60] transition-colors cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {schools.map((school) => {
              const isCompared = Boolean(compareMap[school.id]);
              const isNumericCssps = /^\d{7}$/.test(school.code);
              const logoUrl = sanitizeExternalUrl(school.logo_url, false, true);
              return (
                <article
                  key={school.id}
                  className="flex flex-col justify-between rounded-xl border border-[#E0E0E1] bg-white p-5 transition-colors hover:border-[#2B40B6]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#5A5A62]">
                      <span className="font-mono tabular-nums font-semibold text-[#2B40B6]">
                        {isNumericCssps ? `CSSPS ${school.code}` : school.code}
                      </span>
                      <span
                        className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold ${
                          school.verification_status === 'Verified'
                            ? 'border-emerald-200 bg-emerald-50 text-[#059669]'
                            : school.verification_status === 'Provisional'
                              ? 'border-amber-200 bg-amber-50 text-[#B45309]'
                              : 'border-slate-200 bg-slate-100 text-[#475569]'
                        }`}
                      >
                        {school.verification_status}
                        {school.verification_status === 'Verified' && school.verified_at ? ` · ${school.verified_at}` : ''}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-start gap-3">
                      {logoUrl && (
                        <img
                          src={logoUrl}
                          alt={`${school.name} logo`}
                          className="h-10 w-10 shrink-0 rounded-lg border border-[#E0E0E1] bg-white object-contain p-0.5"
                        />
                      )}
                      <div className="min-w-0">
                        <h3 className="font-display text-lg font-semibold text-[#151515] leading-snug">
                          {school.name}
                        </h3>
                        <p className="mt-1 text-xs text-[#5A5A62]">
                          {school.town}, {school.district} · {school.region} Region
                        </p>
                      </div>
                    </div>

                    {school.institution_category && (
                      <p className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-[#2B40B6]">
                        {school.institution_category}
                      </p>
                    )}

                    <p className="mt-1 text-xs font-medium text-[#0B0B60]">
                      {school.institution_type}
                      {school.category && school.category !== 'Unclassified' ? ` · ${school.category}` : ''}
                      {` · ${school.boarding_status}`}
                    </p>

                    {school.stem_classification && (
                      <p className="mt-1.5 text-xs font-medium text-[#2B40B6]">
                        {school.stem_classification}
                      </p>
                    )}

                    <p className="mt-2.5 text-sm leading-relaxed text-[#424248] line-clamp-3">
                      {school.description}
                    </p>

                    {school.training_programmes && school.training_programmes.length > 0 ? (
                      <p className="mt-3 text-xs text-[#4B4B52]">
                        <span className="font-medium text-[#151515]">
                          {school.directory_section === 'TVET'
                            ? 'Trades / Courses: '
                            : school.directory_section === 'Technical University' ||
                                school.directory_section === 'Other Institutions'
                              ? 'Programmes / Faculties: '
                              : 'Specialised Tracks: '}
                        </span>
                        {school.training_programmes.slice(0, 4).join(' · ')}
                        {school.training_programmes.length > 4 ? ` (+${school.training_programmes.length - 4} more)` : ''}
                      </p>
                    ) : school.programmes && school.programmes.length > 0 ? (
                      <p className="mt-3 text-xs text-[#4B4B52]">
                        <span className="font-medium text-[#151515]">Programmes: </span>
                        {school.programmes.map((p) => p.name).join(' · ')}
                      </p>
                    ) : null}
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-[#E0E0E1] pt-3.5">
                    <button
                      type="button"
                      onClick={() => openProfile(school.id)}
                      className="rounded-lg bg-[#2B40B6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      View Profile
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyContact(school)}
                        title="Copy institution details"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-2.5 py-2 text-xs font-medium text-[#151515] hover:bg-white cursor-pointer"
                      >
                        {copiedId === school.id ? <Check className="h-3.5 w-3.5 text-[#2B40B6]" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedId === school.id ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCompare(school)}
                        className={`rounded-lg border px-2.5 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                          isCompared
                            ? 'border-[#2B40B6] bg-[#2B40B6]/10 text-[#0B0B60]'
                            : 'border-[#E0E0E1] bg-[#F2F2F2] text-[#151515] hover:bg-white'
                        }`}
                      >
                        {isCompared ? 'Selected' : 'Compare'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E0E0E1] bg-white px-4 py-3 text-xs">
              <div className="text-[#4B4B52] tabular-nums">
                Page <strong className="text-[#151515]">{page}</strong> of <strong className="text-[#151515]">{totalPages}</strong> ({total} records)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 font-medium text-[#151515] hover:bg-[#F2F2F2] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 font-medium text-[#151515] hover:bg-[#F2F2F2] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Institution Profile Modal */}
      {selectedSchool && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0B60]/65 p-4"
          onClick={() => setSelectedSchool(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-[#E0E0E1] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] p-6 text-white">
              <div className="flex items-start gap-4">
                {sanitizeExternalUrl(selectedSchool.school.logo_url, false, true) && (
                  <img
                    src={sanitizeExternalUrl(selectedSchool.school.logo_url, false, true)!}
                    alt={`${selectedSchool.school.name} logo`}
                    className="h-14 w-14 shrink-0 rounded-xl bg-white object-contain p-1 shadow-sm"
                  />
                )}
                <div>
                  <p className="text-xs font-mono text-[#E0E0E1] tabular-nums">
                    {/^\d{7}$/.test(selectedSchool.school.code) ? `CSSPS Code ${selectedSchool.school.code}` : `Ref ${selectedSchool.school.code}`} ·{' '}
                    {selectedSchool.school.institution_category || selectedSchool.school.directory_section} · {selectedSchool.school.institution_type} ·{' '}
                    {selectedSchool.school.school_type}
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-bold text-white">
                    {selectedSchool.school.name}
                  </h3>
                  <p className="mt-1 text-sm text-[#F2F2F2]">
                    {selectedSchool.school.town}, {selectedSchool.school.district} · {selectedSchool.school.region} Region ·{' '}
                    {selectedSchool.school.boarding_status} ({selectedSchool.school.gender_policy})
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close institution profile"
                onClick={() => setSelectedSchool(null)}
                className="rounded-lg p-2 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Source & Verification Status Strip */}
              <div className="rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4 flex flex-col gap-1.5 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-semibold text-[#151515]">
                  <ShieldCheck
                    className={`h-4 w-4 ${
                      selectedSchool.school.verification_status === 'Verified'
                        ? 'text-[#059669]'
                        : selectedSchool.school.verification_status === 'Provisional'
                          ? 'text-[#B45309]'
                          : 'text-[#475569]'
                    }`}
                  />
                  <span>
                    Verification Tier: {selectedSchool.school.verification_status}
                    {selectedSchool.school.verified_at ? ` · Last Checked ${selectedSchool.school.verified_at}` : ''}
                  </span>
                  {selectedSchool.school.accreditation_status && (
                    <span className="text-[#2B40B6]">· {selectedSchool.school.accreditation_status}</span>
                  )}
                </div>
                {selectedSchool.school.verification_status === 'Unverified' && (
                  <p className="text-[11px] text-[#475569]">
                    This listing is user-submitted or awaiting official verification against GES, NaSIA, CTVET, GTEC, or an authoritative register.
                  </p>
                )}
                <div className="text-[#424248]">
                  <strong>Source of Record:</strong>{' '}
                  {(() => {
                    const src = selectedSchool.school.source_of_info || 'Public Educational Directory';
                    const urls = src.match(/https?:\/\/[^\s)]+/g);
                    if (!urls || urls.length === 0) return src;
                    return (
                      <span>
                        {src}{' '}
                        <span className="inline-flex flex-wrap gap-2 ml-1">
                          {urls.map((u) => (
                            <a
                              key={u}
                              href={u}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 font-semibold text-[#2B40B6] underline"
                            >
                              Source Link <ExternalLink className="h-3 w-3" />
                            </a>
                          ))}
                        </span>
                      </span>
                    );
                  })()}
                </div>
                {selectedSchool.school.qualification_offered && (
                  <div className="text-[#424248]">
                    <strong>Qualification / Certification Offered:</strong> {selectedSchool.school.qualification_offered}
                  </div>
                )}
              </div>

              <p className="text-sm leading-relaxed text-[#424248]">{selectedSchool.school.description}</p>

              {selectedSchool.school.stem_classification && (
                <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 text-xs space-y-1">
                  <div className="font-semibold text-[#0B0B60]">
                    STEM Classification: {selectedSchool.school.stem_classification}
                  </div>
                  {selectedSchool.school.stem_focus && (
                    <p className="text-[#424248]">Focus Areas: {selectedSchool.school.stem_focus}</p>
                  )}
                </div>
              )}

              {/* Verified Contact & Map Actions */}
              <div className="rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4">
                <h4 className="font-display text-sm font-semibold text-[#151515]">
                  Contacts, Website &amp; Location
                </h4>
                <div className="mt-3 grid grid-cols-1 gap-2 text-sm text-[#151515] sm:grid-cols-2">
                  <div>
                    <span className="text-[#5A5A62]">Physical Address: </span>
                    {selectedSchool.school.physical_address || 'Not publicly available'}
                  </div>
                  <div>
                    <span className="text-[#5A5A62]">Postal Address: </span>
                    {selectedSchool.school.postal_address || 'Not publicly available'}
                  </div>
                  <div>
                    <span className="text-[#5A5A62]">GPS Coordinates / Code: </span>
                    <span className="font-mono tabular-nums">
                      {selectedSchool.school.gps_location || 'Not publicly available'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#5A5A62]">Phone: </span>
                    {selectedSchool.school.phone || 'Not publicly available'}
                    {selectedSchool.school.alt_phone ? ` · Alt: ${selectedSchool.school.alt_phone}` : ''}
                  </div>
                  <div>
                    <span className="text-[#5A5A62]">Email: </span>
                    {selectedSchool.school.email || 'Not publicly available'}
                  </div>
                  <div>
                    <span className="text-[#5A5A62]">Official Website: </span>
                    {sanitizeExternalUrl(selectedSchool.school.website) ? (
                      <a
                        href={sanitizeExternalUrl(selectedSchool.school.website)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-[#2B40B6] underline break-all"
                      >
                        {selectedSchool.school.website}
                      </a>
                    ) : (
                      'Not publicly available'
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {selectedSchool.school.phone && (
                    <a
                      href={`tel:${selectedSchool.school.phone}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3 py-2 text-xs font-medium text-white hover:bg-[#0B0B60] transition-colors"
                    >
                      <Phone className="h-3.5 w-3.5" /> Call
                    </a>
                  )}
                  {selectedSchool.school.whatsapp && (
                    <a
                      href={`https://wa.me/${selectedSchool.school.whatsapp.replace(/[^0-9]/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs font-medium text-[#151515] hover:border-[#2B40B6]"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-[#2B40B6]" /> WhatsApp
                    </a>
                  )}
                  {selectedSchool.school.email && (
                    <a
                      href={`mailto:${selectedSchool.school.email}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs font-medium text-[#151515] hover:border-[#2B40B6]"
                    >
                      <Mail className="h-3.5 w-3.5 text-[#2B40B6]" /> Send Email
                    </a>
                  )}
                  {sanitizeExternalUrl(selectedSchool.school.website) && (
                    <a
                      href={sanitizeExternalUrl(selectedSchool.school.website)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs font-medium text-[#151515] hover:border-[#2B40B6]"
                    >
                      <Globe className="h-3.5 w-3.5 text-[#2B40B6]" /> Official Website
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {selectedSchool.school.gps_location && (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selectedSchool.school.gps_location)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs font-medium text-[#151515] hover:border-[#2B40B6]"
                    >
                      <MapPin className="h-3.5 w-3.5 text-[#2B40B6]" /> Open Map
                    </a>
                  )}
                  {sanitizeExternalUrl(selectedSchool.school.facebook_url) && (
                    <a
                      href={sanitizeExternalUrl(selectedSchool.school.facebook_url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs font-medium text-[#151515] hover:border-[#2B40B6]"
                    >
                      Facebook <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => copyContact(selectedSchool.school)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs font-medium text-[#151515] hover:border-[#2B40B6] cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5 text-[#2B40B6]" /> Copy Details
                  </button>
                </div>
              </div>

              {/* Institution Admission, Facilities, Fees & Gallery */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 text-xs space-y-1">
                  <div className="font-semibold text-[#151515]">Facilities &amp; Campus Environment</div>
                  <p className="text-[#424248]">
                    {selectedSchool.school.facilities || 'Not officially published / Pending verification.'}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 text-xs space-y-1">
                  <div className="font-semibold text-[#151515]">Admission Requirements</div>
                  <p className="text-[#424248]">
                    {selectedSchool.school.admission_requirements || 'Not officially published / Confirm directly with institution or CSSPS/GTEC/CTVET.'}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 text-xs space-y-1">
                  <div className="font-semibold text-[#151515]">Published Fees</div>
                  <p className="text-[#424248]">
                    {selectedSchool.school.published_fees || 'Not officially published / Confirm approved fees directly with the institution.'}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 text-xs space-y-1">
                  <div className="font-semibold text-[#151515]">Application Information</div>
                  <p className="text-[#424248]">
                    {selectedSchool.school.application_info || 'Apply through official GES/CSSPS placement, CTVET portal, or the institution’s official admissions office.'}
                  </p>
                </div>
              </div>

              {selectedSchool.school.gallery_images && selectedSchool.school.gallery_images.length > 0 && (
                <div>
                  <h4 className="font-display text-base font-semibold text-[#151515]">Institution Gallery</h4>
                  <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {selectedSchool.school.gallery_images.map((imgUrl, idx) => (
                      <a
                        key={`${imgUrl}-${idx}`}
                        href={sanitizeExternalUrl(imgUrl, false, true) || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="overflow-hidden rounded-lg border border-[#E0E0E1] bg-[#F2F2F2]"
                      >
                        <img
                          src={sanitizeExternalUrl(imgUrl, false, true) || undefined}
                          alt={`${selectedSchool.school.name} campus view ${idx + 1}`}
                          className="h-32 w-full object-cover"
                        />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Training Programmes (TVET/STEM Trades) */}
              {selectedSchool.school.training_programmes && selectedSchool.school.training_programmes.length > 0 && (
                <div>
                  <h4 className="font-display text-base font-semibold text-[#151515]">
                    {selectedSchool.school.directory_section === 'TVET'
                      ? 'TVET Trades & Accredited Training Areas'
                      : 'Specialised Pathways & Technical Tracks'}
                  </h4>
                  <ul className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs text-[#151515]">
                    {selectedSchool.school.training_programmes.map((tp) => (
                      <li key={tp} className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3 py-2 font-medium">
                        {tp}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* SHS Academic Programmes */}
              {selectedSchool.programmes.length > 0 && (
                <div>
                  <h4 className="font-display text-base font-semibold text-[#151515]">Official SHS Programmes Offered</h4>
                  <div className="mt-3 divide-y divide-[#E0E0E1] rounded-xl border border-[#E0E0E1]">
                    {selectedSchool.programmes.map((p) => (
                      <div key={p.id} className="p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-[#151515]">{p.name}</span>
                          <span className="text-xs text-[#2B40B6] font-medium">{p.classification}</span>
                        </div>
                        <p className="mt-1 text-xs text-[#424248]">{p.entry_requirements}</p>
                        <p className="mt-0.5 text-xs text-[#5A5A62]">{p.cut_off_note}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedSchool.prospectuses && selectedSchool.prospectuses.length > 0 && (
                <div>
                  <h4 className="font-display text-base font-semibold text-[#151515]">School Prospectus Notices &amp; Downloads</h4>
                  <div className="mt-2 space-y-2">
                    {selectedSchool.prospectuses.map((pr) => (
                      <div key={pr.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 text-xs">
                        <div>
                          <div className="font-semibold text-[#151515]">
                            {pr.title} ({pr.academic_year} · {pr.version_label})
                          </div>
                          {pr.reporting_date && (
                            <div className="mt-0.5 text-[#424248]">Reporting: {pr.reporting_date}</div>
                          )}
                          {pr.fees_summary && (
                            <div className="mt-0.5 text-[#424248]">Published Fees: {pr.fees_summary}</div>
                          )}
                        </div>
                        {pr.pdf_url && sanitizeExternalUrl(pr.pdf_url, false, true) && (
                          <a
                            href={sanitizeExternalUrl(pr.pdf_url, false, true) || undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#2B40B6] px-3 py-1.5 font-semibold text-white hover:bg-[#0B0B60]"
                          >
                            <Download className="h-3.5 w-3.5" /> Prospectus PDF
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-xs text-[#5A5A62]">
                Notice: Institutional details, placement codes, fees, and accreditation should always be confirmed directly with the institution, GES/CSSPS, NaSIA, CTVET, or GTEC.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Suggest New Institution Modal (Enters Pending Review Queue) */}
      {showSubmitModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0B60]/65 p-4"
          onClick={() => setShowSubmitModal(false)}
        >
          <form
            onSubmit={handleSubmitInstitution}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E0E0E1] bg-white p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E0E0E1] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#151515]">Suggest Missing Educational Institution</h3>
                <p className="text-xs text-[#5A5A62]">
                  Submissions enter the directory marked <strong className="text-[#151515]">Unverified</strong> until an administrator confirms details against an official regulatory source.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close submission modal"
                onClick={() => setShowSubmitModal(false)}
                className="rounded-lg border border-[#E0E0E1] p-1.5 text-[#5A5A62] hover:bg-[#F2F2F2] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {submitStatus && (
              <div
                className={`rounded-lg border p-3 text-xs ${
                  submitStatus.ok ? 'border-[#2B40B6]/30 bg-[#2B40B6]/10 text-[#0B0B60]' : 'border-red-200 bg-red-50 text-red-900'
                }`}
              >
                {submitStatus.msg}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#151515]">Official Institution Name *</label>
                <input
                  required
                  value={submitForm.name}
                  onChange={(e) => setSubmitForm({...submitForm, name: e.target.value})}
                  placeholder="e.g. Ejisuman Senior High School"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-[#151515]">Directory Section</label>
                <select
                  value={submitForm.directory_section}
                  onChange={(e) =>
                    setSubmitForm({...submitForm, directory_section: e.target.value as DirectorySection})
                  }
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="SHS">SHS Directory</option>
                  <option value="TVET">Pre-Tertiary TVET</option>
                  <option value="Technical University">Technical University (GTEC)</option>
                  <option value="STEM">Dedicated STEM School</option>
                  <option value="Other Institutions">Other Institutions</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#151515]">Institution Category</label>
                <select
                  value={submitForm.institution_category}
                  onChange={(e) => setSubmitForm({...submitForm, institution_category: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  {dynamicCategories.map((cat) => (
                    <option key={cat.slug} value={cat.name}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#151515]">Region *</label>
                <select
                  value={submitForm.region}
                  onChange={(e) => setSubmitForm({...submitForm, region: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  {GHANA_REGIONS_ORDER.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#151515]">District / Municipal *</label>
                <input
                  required
                  value={submitForm.district}
                  onChange={(e) => setSubmitForm({...submitForm, district: e.target.value})}
                  placeholder="e.g. Ejisu Municipal"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-[#151515]">Town / Community *</label>
                <input
                  required
                  value={submitForm.town}
                  onChange={(e) => setSubmitForm({...submitForm, town: e.target.value})}
                  placeholder="e.g. Ejisu"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-[#151515]">Physical / Street Address (Optional)</label>
                <input
                  value={submitForm.physical_address}
                  onChange={(e) => setSubmitForm({...submitForm, physical_address: e.target.value})}
                  placeholder="e.g. Plot 12 Liberation Road"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-[#151515]">CSSPS / Institutional Code (if known)</label>
                <input
                  value={submitForm.code}
                  onChange={(e) => setSubmitForm({...submitForm, code: e.target.value})}
                  placeholder="Optional code"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-[#151515]">Ownership</label>
                <select
                  value={submitForm.school_type}
                  onChange={(e) => setSubmitForm({...submitForm, school_type: e.target.value})}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Public">Public</option>
                  <option value="Private">Private</option>
                  <option value="Technical / Vocational">Technical / Vocational</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#151515]">Admission Requirements (if published)</label>
                <input
                  value={submitForm.admission_requirements}
                  onChange={(e) => setSubmitForm({...submitForm, admission_requirements: e.target.value})}
                  placeholder="Optional official entry notes"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium text-[#151515]">Official Reference / Source URL or GES Document</label>
                <input
                  value={submitForm.source_of_info}
                  onChange={(e) => setSubmitForm({...submitForm, source_of_info: e.target.value})}
                  placeholder="e.g. GES Selection Register / CTVET Portal / Official Website"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] px-3 py-2 text-sm focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E0E0E1] pt-3">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="rounded-lg border border-[#E0E0E1] px-4 py-2 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Submit for Verification'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Side-by-Side Comparison Modal (2 to 4 Institutions) */}
      {showCompare && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0B60]/65 p-4"
          onClick={() => setShowCompare(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-6xl overflow-y-auto rounded-xl border border-[#E0E0E1] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] px-6 py-4 text-white">
              <div>
                <h3 className="font-display text-xl font-bold text-white">Side-by-Side Institution Comparison ({compareSchools.length}/4)</h3>
                <p className="text-xs text-[#E0E0E1]">Comparing up to 4 selected institutions honestly from verified records</p>
              </div>
              <button
                type="button"
                aria-label="Close comparison"
                onClick={() => setShowCompare(false)}
                className="rounded-lg p-2 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6">
              {compareSchools.length < 2 && (
                <div className="mb-4 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 text-xs text-[#424248]">
                  Select at least 2 institutions (up to 4) using the Compare button on cards for a full side-by-side matrix.
                </div>
              )}
              {compareLoading ? (
                <div className="py-10 text-center text-sm text-[#424248]">Loading institution comparison matrix...</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E0E0E1] text-xs uppercase text-[#4B4B52]">
                        <th className="py-2.5 pr-4 min-w-[160px]">Comparison Criteria</th>
                        {(comparedDetails.length > 0 ? comparedDetails : compareSchools).map((s) => (
                          <th key={s.id} className="py-2.5 px-3 font-semibold text-[#151515] min-w-[190px]">
                            <div>{s.name}</div>
                            <div className="font-mono text-[11px] font-normal text-[#2B40B6]">{s.code}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E0E0E1]">
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-[#424248]">Location</td>
                        {(comparedDetails.length > 0 ? comparedDetails : compareSchools).map((s) => (
                          <td key={s.id} className="py-2.5 px-3 text-[#151515]">
                            {s.town}, {s.district}, {s.region}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-[#424248]">Institution Type &amp; Category</td>
                        {(comparedDetails.length > 0 ? comparedDetails : compareSchools).map((s) => (
                          <td key={s.id} className="py-2.5 px-3 text-[#151515]">
                            {s.institution_category || s.directory_section} · {s.institution_type} ({s.school_type})
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-[#424248]">Boarding &amp; Gender</td>
                        {(comparedDetails.length > 0 ? comparedDetails : compareSchools).map((s) => (
                          <td key={s.id} className="py-2.5 px-3 text-[#151515]">
                            {s.boarding_status} ({s.gender_policy})
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-[#424248]">Verification Status</td>
                        {(comparedDetails.length > 0 ? comparedDetails : compareSchools).map((s) => (
                          <td key={s.id} className="py-2.5 px-3 text-[#151515]">
                            {s.verification_status}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-[#424248]">Programmes / Trades</td>
                        {(comparedDetails.length > 0 ? comparedDetails : compareSchools).map((s) => (
                          <td key={s.id} className="py-2.5 px-3 text-xs leading-relaxed text-[#424248]">
                            {s.training_programmes && s.training_programmes.length > 0
                              ? s.training_programmes.join(', ')
                              : (s.programmes || []).map((p) => p.name).join(', ') || 'Not officially published / Pending verification'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-[#424248]">Facilities</td>
                        {(comparedDetails.length > 0 ? comparedDetails : compareSchools).map((s) => (
                          <td key={s.id} className="py-2.5 px-3 text-xs text-[#424248]">
                            {s.facilities || 'Not officially published / Pending verification'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-[#424248]">Admission Requirements</td>
                        {(comparedDetails.length > 0 ? comparedDetails : compareSchools).map((s) => (
                          <td key={s.id} className="py-2.5 px-3 text-xs text-[#424248]">
                            {s.admission_requirements || 'Not officially published / Pending verification'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-[#424248]">Published Fees</td>
                        {(comparedDetails.length > 0 ? comparedDetails : compareSchools).map((s) => (
                          <td key={s.id} className="py-2.5 px-3 text-xs text-[#424248]">
                            {s.published_fees || 'Not officially published / Pending verification'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-[#424248]">Contact Info</td>
                        {(comparedDetails.length > 0 ? comparedDetails : compareSchools).map((s) => (
                          <td key={s.id} className="py-2.5 px-3 text-xs text-[#424248] space-y-0.5">
                            <div>{s.phone || 'Phone N/A'}</div>
                            <div className="break-all">{s.email || 'Email N/A'}</div>
                            <div className="break-all">{s.website || 'Website N/A'}</div>
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-medium text-[#424248]">Prospectuses</td>
                        {(comparedDetails.length > 0 ? comparedDetails : compareSchools).map((s) => {
                          const prs = (s as School & {prospectuses?: ProspectusRecord[]}).prospectuses || [];
                          return (
                            <td key={s.id} className="py-2.5 px-3 text-xs text-[#424248]">
                              {prs.length > 0
                                ? prs.map((p) => `${p.title} (${p.academic_year})`).join('; ')
                                : 'Use National Harmonised Prospectus'}
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCompareMap({});
                    setComparedDetails([]);
                    setShowCompare(false);
                  }}
                  className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-4 py-2 text-xs font-medium text-[#151515] hover:bg-white cursor-pointer"
                >
                  Clear Comparison
                </button>
                <button
                  type="button"
                  onClick={() => setShowCompare(false)}
                  className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B0B60] transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Directory Coverage & Verification Report Modal */}
      {showCoverageModal && coverageData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0B60]/65 p-4"
          onClick={() => setShowCoverageModal(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-xl border border-[#E0E0E1] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] px-6 py-4 text-white">
              <div>
                <h3 className="font-display text-xl font-bold text-white">
                  Ghana Educational Directory Coverage &amp; Verification Audit
                </h3>
                <p className="text-xs text-[#E0E0E1]">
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
                <div className="rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-3.5">
                  <div className="text-[#5A5A62]">Active Listed</div>
                  <div className="mt-1 font-display text-2xl font-bold text-[#151515] tabular-nums">
                    {coverageData.summary.active_total}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
                  <div className="text-[#059669] font-medium">Verified</div>
                  <div className="mt-1 font-display text-2xl font-bold text-[#059669] tabular-nums">
                    {coverageData.summary.verified}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                  <div className="text-[#B45309] font-medium">Provisional</div>
                  <div className="mt-1 font-display text-2xl font-bold text-[#B45309] tabular-nums">
                    {coverageData.summary.provisional}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[#475569] font-medium">Unverified</div>
                  <div className="mt-1 font-display text-2xl font-bold text-[#475569] tabular-nums">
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
                <h4 className="font-display text-base font-semibold text-[#151515] mb-2.5">
                  Coverage Across All {coverageData.byCategory.length} Categories (Click to Filter)
                </h4>
                <div className="overflow-x-auto rounded-lg border border-[#E0E0E1]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E0E0E1] bg-[#F2F2F2] text-[#151515]">
                      <tr>
                        <th className="p-2.5">Category</th>
                        <th className="p-2.5">Regulator</th>
                        <th className="p-2.5 text-right">Total</th>
                        <th className="p-2.5 text-right">Verified</th>
                        <th className="p-2.5 text-right">Provisional</th>
                        <th className="p-2.5 text-right">Unverified</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E0E0E1]">
                      {coverageData.byCategory.map((c) => (
                        <tr key={c.slug} className="hover:bg-[#F2F2F2]/70">
                          <td className="p-2.5 font-medium text-[#151515]">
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
                          <td className="p-2.5 text-[#5A5A62]">{c.regulator}</td>
                          <td className="p-2.5 text-right font-mono font-semibold tabular-nums">
                            {Number(c.total) === 0 ? (
                              <span className="text-amber-700">0</span>
                            ) : (
                              c.total
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono text-[#059669] tabular-nums">{c.verified || 0}</td>
                          <td className="p-2.5 text-right font-mono text-[#B45309] tabular-nums">{c.provisional || 0}</td>
                          <td className="p-2.5 text-right font-mono text-[#475569] tabular-nums">{c.unverified || 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="font-display text-base font-semibold text-[#151515] mb-2.5">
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
                      className="rounded-lg border border-[#E0E0E1] bg-white p-2.5 text-left hover:border-[#2B40B6] cursor-pointer"
                    >
                      <div className="font-semibold text-[#151515]">{r.region}</div>
                      <div className="mt-0.5 text-[11px] text-[#5A5A62] tabular-nums">
                        Total: <strong className="text-[#2B40B6]">{r.total}</strong> · Ver: {r.verified}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 text-[11px] text-[#424248]">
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
