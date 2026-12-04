import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  ExternalLink,
  Filter,
  Globe,
  GraduationCap,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Scale,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  INSTITUTION_CATEGORIES,
  type DirectoryFacets,
  type DirectorySection,
  type InstitutionCategoryRecord,
  type ProspectusRecord,
  type School,
} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {apiFetch, apiUrl} from '../utils/apiConfig';

export interface ComparedSchoolDetail extends Omit<School, 'programmes'> {
  programmes?: Array<{
    id: number;
    name: string;
    slug: string;
    classification?: string;
    entry_requirements?: string;
    cut_off_note?: string;
  }>;
  prospectuses?: ProspectusRecord[];
}

interface SchoolComparisonCentreProps {
  selectedIds: number[];
  onChangeSelectedIds: (nextIds: number[]) => void;
  onOpenSchoolProfile?: (schoolId: number) => void;
  onNavigateSection?: (section: string) => void;
  onBackToDirectory?: () => void;
  categoryStats?: InstitutionCategoryRecord[];
}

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

const PICKER_PAGE_SIZE = 12;

function renderVerificationBadge(status: School['verification_status'], verifiedAt?: string) {
  const tone =
    status === 'Verified'
      ? 'border-emerald-200 bg-emerald-50 text-[#059669]'
      : status === 'Provisional'
        ? 'border-amber-200 bg-amber-50 text-[#B45309]'
        : 'border-slate-200 bg-slate-100 text-[#475569]';
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${tone}`}>
      <ShieldCheck className="h-3 w-3 shrink-0" />
      <span>{status}</span>
      {status === 'Verified' && verifiedAt ? <span>· {verifiedAt}</span> : null}
    </span>
  );
}

function formatNotPublished(val?: string | null, fallback = 'Not published') {
  const trimmed = (val || '').trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

export const SchoolComparisonCentre: React.FC<SchoolComparisonCentreProps> = ({
  selectedIds,
  onChangeSelectedIds,
  onOpenSchoolProfile,
  onNavigateSection,
  onBackToDirectory,
  categoryStats = [],
}) => {
  const [comparedDetails, setComparedDetails] = useState<ComparedSchoolDetail[]>([]);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState('');

  // Picker visibility & slot targeting
  const [showPicker, setShowPicker] = useState(selectedIds.length < 2);
  const [replacingSlotIndex, setReplacingSlotIndex] = useState<number | null>(null);
  const [mobileViewMode, setMobileViewMode] = useState<'cards' | 'table'>('cards');
  const [highlightDiffsOnly, setHighlightDiffsOnly] = useState(false);

  // Picker search & filters (region, category, directory section, GES category)
  const [pickerSearch, setPickerSearch] = useState('');
  const [debouncedPickerSearch, setDebouncedPickerSearch] = useState('');
  const [pickerRegion, setPickerRegion] = useState('All');
  const [pickerInstCategory, setPickerInstCategory] = useState('All');
  const [pickerGesCategory, setPickerGesCategory] = useState('All');
  const [pickerDirectorySection, setPickerDirectorySection] = useState<DirectorySection | 'All'>('All');
  const [pickerPage, setPickerPage] = useState(1);

  const [pickerSchools, setPickerSchools] = useState<School[]>([]);
  const [pickerTotal, setPickerTotal] = useState(0);
  const [pickerTotalPages, setPickerTotalPages] = useState(1);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerFacets, setPickerFacets] = useState<DirectoryFacets>({
    regions: [],
    districtsByRegion: {},
    institutionTypes: [],
    institutionCategories: [],
    categories: [],
  });

  const pickerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedPickerSearch(pickerSearch.trim());
      setPickerPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [pickerSearch]);

  // Fetch full comparison records whenever selectedIds changes
  const fetchComparedSchools = useCallback(async (ids: number[]) => {
    if (ids.length === 0) {
      setComparedDetails([]);
      setCompareError('');
      return;
    }
    setCompareLoading(true);
    setCompareError('');
    try {
      const res = await apiFetch(`/api/public/schools/compare?ids=${ids.join(',')}`);
      if (!res.ok) {
        setCompareError('Unable to load comparison details right now.');
        return;
      }
      const data = await res.json();
      const loaded: ComparedSchoolDetail[] = Array.isArray(data.institutions) ? data.institutions : [];
      setComparedDetails(loaded);
      const validIds = loaded.map((inst) => inst.id);
      if (validIds.length !== ids.length) {
        onChangeSelectedIds(validIds);
      }
    } catch {
      setCompareError('Network error loading comparison details.');
    } finally {
      setCompareLoading(false);
    }
  }, [onChangeSelectedIds]);

  useEffect(() => {
    fetchComparedSchools(selectedIds);
  }, [selectedIds, fetchComparedSchools]);

  // Fetch searchable/filterable institutions for the Comparison Centre picker
  const fetchPickerSchools = useCallback(async () => {
    setPickerLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('directory_section', pickerDirectorySection);
      params.set('page', String(pickerPage));
      params.set('limit', String(PICKER_PAGE_SIZE));
      params.set('sort', 'verified_first');
      if (debouncedPickerSearch) params.set('q', debouncedPickerSearch);
      if (pickerRegion !== 'All') params.set('region', pickerRegion);
      if (pickerInstCategory !== 'All') params.set('institution_category', pickerInstCategory);
      if (pickerGesCategory !== 'All') params.set('category', pickerGesCategory);

      const res = await apiFetch(`/api/public/schools?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setPickerSchools(Array.isArray(d.schools) ? d.schools : []);
        setPickerTotal(typeof d.total === 'number' ? d.total : 0);
        setPickerTotalPages(typeof d.totalPages === 'number' ? d.totalPages : 1);
        if (d.facets) setPickerFacets(d.facets);
      }
    } catch {
      setPickerSchools([]);
    } finally {
      setPickerLoading(false);
    }
  }, [
    pickerDirectorySection,
    pickerPage,
    debouncedPickerSearch,
    pickerRegion,
    pickerInstCategory,
    pickerGesCategory,
  ]);

  useEffect(() => {
    fetchPickerSchools();
  }, [fetchPickerSchools]);

  const orderedRegions = useMemo(() => {
    const avail = new Set(pickerFacets.regions.length > 0 ? pickerFacets.regions : GHANA_REGIONS_ORDER);
    const inOrder = GHANA_REGIONS_ORDER.filter((r) => avail.has(r));
    const extras = Array.from(avail).filter((r) => !GHANA_REGIONS_ORDER.includes(r)).sort();
    return ['All', ...inOrder, ...extras];
  }, [pickerFacets.regions]);

  const categoryOptions = useMemo(() => {
    if (categoryStats.length > 0) {
      return categoryStats.map((c) => ({name: c.name, count: c.institution_count}));
    }
    if (pickerFacets.institutionCategories && pickerFacets.institutionCategories.length > 0) {
      return pickerFacets.institutionCategories.map((name) => ({name, count: undefined}));
    }
    return INSTITUTION_CATEGORIES.map((name) => ({name, count: undefined}));
  }, [categoryStats, pickerFacets.institutionCategories]);

  // Keep slot order strictly synced with selectedIds
  const detailById = useMemo(() => {
    const map = new Map<number, ComparedSchoolDetail>();
    for (const inst of comparedDetails) {
      map.set(inst.id, inst);
    }
    return map;
  }, [comparedDetails]);

  const orderedComparedSchools = useMemo(() => {
    return selectedIds
      .map((id) => detailById.get(id))
      .filter((item): item is ComparedSchoolDetail => Boolean(item));
  }, [selectedIds, detailById]);

  const focusPickerForSlot = (slotIdx: number | null) => {
    setReplacingSlotIndex(slotIdx);
    setShowPicker(true);
    setTimeout(() => {
      pickerRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'});
      searchInputRef.current?.focus();
    }, 60);
  };

  const handleSelectSchoolFromPicker = (school: School) => {
    const existingIndex = selectedIds.indexOf(school.id);

    if (replacingSlotIndex !== null) {
      // Replacing a specific slot
      const next = [...selectedIds];
      if (existingIndex !== -1 && existingIndex !== replacingSlotIndex) {
        // Swap slots if the chosen school is already in another slot
        const previousInTarget = next[replacingSlotIndex];
        next[replacingSlotIndex] = school.id;
        if (previousInTarget !== undefined) {
          next[existingIndex] = previousInTarget;
        }
      } else {
        next[replacingSlotIndex] = school.id;
      }
      onChangeSelectedIds(next.slice(0, 4));
      setReplacingSlotIndex(null);
      return;
    }

    if (existingIndex !== -1) {
      // Already selected -> remove it
      onChangeSelectedIds(selectedIds.filter((id) => id !== school.id));
      return;
    }

    if (selectedIds.length >= 4) {
      return;
    }

    onChangeSelectedIds([...selectedIds, school.id]);
  };

  const handleRemoveSchool = (idToRemove: number) => {
    onChangeSelectedIds(selectedIds.filter((id) => id !== idToRemove));
    if (replacingSlotIndex !== null && selectedIds[replacingSlotIndex] === idToRemove) {
      setReplacingSlotIndex(null);
    }
  };

  const handleClearAll = () => {
    onChangeSelectedIds([]);
    setReplacingSlotIndex(null);
    setShowPicker(true);
  };

  const resetPickerFilters = () => {
    setPickerSearch('');
    setDebouncedPickerSearch('');
    setPickerRegion('All');
    setPickerInstCategory('All');
    setPickerGesCategory('All');
    setPickerDirectorySection('All');
    setPickerPage(1);
  };

  const hasDiff = (getter: (s: ComparedSchoolDetail) => string) => {
    if (orderedComparedSchools.length < 2) return false;
    const values = new Set(orderedComparedSchools.map((s) => getter(s).trim().toLowerCase()));
    return values.size > 1;
  };

  const getProgrammesSummary = (s: ComparedSchoolDetail): string => {
    const list: string[] = [];
    if (s.programmes && s.programmes.length > 0) {
      s.programmes.forEach((p) => list.push(p.name));
    }
    if (s.training_programmes && s.training_programmes.length > 0) {
      s.training_programmes.forEach((tp) => {
        if (!list.includes(tp)) list.push(tp);
      });
    }
    return list.join(', ');
  };

  const slots = [0, 1, 2, 3];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-[#E0E0E1] bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] p-6 text-white shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F2D06B]">
              <Scale className="h-4 w-4 shrink-0" />
              <span>School Comparison Centre · Up to 4 Institutions</span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-white">
              Compare Ghanaian Schools &amp; Institutions Side-by-Side
            </h2>
            <p className="mt-1.5 max-w-3xl text-xs sm:text-sm text-[#E0E0E1] leading-relaxed">
              Select up to four institutions from verified database records to compare regions, locations, categories, available programmes, admission requirements, prospectus information, and official contact &amp; social links.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onBackToDirectory && (
              <button
                type="button"
                onClick={onBackToDirectory}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Directory
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (showPicker && replacingSlotIndex !== null) {
                  setReplacingSlotIndex(null);
                }
                setShowPicker((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-[#0B0B60] hover:bg-[#F2F2F2] transition-colors cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 text-[#2B40B6]" />
              {showPicker ? 'Hide School Finder' : `Add / Replace Schools (${selectedIds.length}/4)`}
            </button>
          </div>
        </div>
      </div>

      {/* 4 Comparison Slots Strip */}
      <section aria-label="Selected comparison slots" className="rounded-xl border border-[#E0E0E1] bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-[#151515]">
              Comparison Slots ({selectedIds.length} of 4 selected)
            </h3>
            <p className="text-xs text-[#5A5A62]">
              {selectedIds.length < 2
                ? 'Select at least 2 institutions (up to 4) for a full side-by-side comparison.'
                : 'Use Replace on any slot to swap an institution or Remove to clear a column.'}
            </p>
          </div>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3 py-1.5 text-xs font-semibold text-[#151515] hover:border-red-300 hover:bg-red-50 hover:text-red-800 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {slots.map((slotIdx) => {
            const schoolId = selectedIds[slotIdx];
            const school = schoolId ? detailById.get(schoolId) : undefined;
            const isReplacingThis = replacingSlotIndex === slotIdx;

            if (!schoolId) {
              return (
                <div
                  key={slotIdx}
                  className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#C7C9D1] bg-[#F8F9FC] p-4 text-center min-h-[140px]"
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#5A5A62]">
                    Slot {slotIdx + 1} · Open
                  </span>
                  <p className="mt-1 text-xs text-[#5A5A62]">Choose an institution to compare</p>
                  <button
                    type="button"
                    onClick={() => focusPickerForSlot(null)}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B0B60] transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add School
                  </button>
                </div>
              );
            }

            const logoUrl = school ? sanitizeExternalUrl(school.logo_url, false, true) : null;

            return (
              <div
                key={`${slotIdx}-${schoolId}`}
                className={`flex flex-col justify-between rounded-xl border p-4 transition-colors min-h-[140px] ${
                  isReplacingThis
                    ? 'border-[#2B40B6] bg-[#2B40B6]/5 ring-2 ring-[#2B40B6]/20'
                    : 'border-[#E0E0E1] bg-white'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-[#2B40B6]">
                      Slot {slotIdx + 1}
                    </span>
                    {school ? renderVerificationBadge(school.verification_status) : null}
                  </div>

                  {school ? (
                    <div className="mt-2 flex items-start gap-2.5">
                      {logoUrl && (
                        <img
                          src={apiUrl(logoUrl)}
                          alt={`${school.name} logo`}
                          className="h-9 w-9 shrink-0 rounded-lg border border-[#E0E0E1] bg-white object-contain p-0.5"
                        />
                      )}
                      <div className="min-w-0">
                        <h4 className="font-display text-sm font-bold text-[#151515] leading-snug line-clamp-2">
                          {school.name}
                        </h4>
                        <p className="mt-0.5 text-[11px] text-[#5A5A62] truncate">
                          {school.town}, {school.region} Region
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium text-[#0B0B60] truncate">
                          {school.institution_category || school.directory_section}
                          {school.category && school.category !== 'Unclassified' ? ` · ${school.category}` : ''}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 text-xs text-[#5A5A62]">Loading institution record...</div>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E0E0E1] pt-2.5">
                  <button
                    type="button"
                    onClick={() => focusPickerForSlot(isReplacingThis ? null : slotIdx)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                      isReplacingThis
                        ? 'border-[#2B40B6] bg-[#2B40B6] text-white'
                        : 'border-[#E0E0E1] bg-[#F2F2F2] text-[#151515] hover:border-[#2B40B6] hover:text-[#2B40B6]'
                    }`}
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                    {isReplacingThis ? 'Replacing...' : 'Replace'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveSchool(schoolId)}
                    aria-label={`Remove ${school?.name || 'institution'} from comparison`}
                    className="inline-flex items-center gap-1 rounded-md border border-[#E0E0E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#5A5A62] hover:border-red-300 hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Search & Filter Institution Picker */}
      {showPicker && (
        <section
          ref={pickerRef}
          id="compare-school-picker"
          aria-label="Search and filter schools to compare"
          className="rounded-xl border border-[#2B40B6]/35 bg-white p-4 sm:p-5 space-y-4 shadow-sm"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E0E0E1] pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-[#2B40B6]" />
                <h3 className="font-display text-base font-bold text-[#151515]">
                  Search &amp; Filter Institutions to Compare
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-[#424248]">
                Filter Ghana’s verified database by region, category, or name and click to add or replace a comparison slot.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setReplacingSlotIndex(null);
                setShowPicker(false);
              }}
              className="rounded-lg border border-[#E0E0E1] px-2.5 py-1.5 text-xs font-medium text-[#424248] hover:bg-[#F2F2F2] cursor-pointer"
            >
              Collapse Finder
            </button>
          </div>

          {replacingSlotIndex !== null && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2B40B6] bg-[#2B40B6]/10 px-3.5 py-2.5 text-xs text-[#0B0B60]">
              <span>
                <strong>Replacing Slot {replacingSlotIndex + 1}:</strong>{' '}
                {detailById.get(selectedIds[replacingSlotIndex])?.name || `Institution #${selectedIds[replacingSlotIndex]}`} — select any school below to swap it in.
              </span>
              <button
                type="button"
                onClick={() => setReplacingSlotIndex(null)}
                className="font-semibold underline hover:text-[#2B40B6] cursor-pointer"
              >
                Cancel Replace
              </button>
            </div>
          )}

          {/* Picker Filter Inputs */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A5A62]" />
              <input
                ref={searchInputRef}
                type="text"
                aria-label="Search schools to compare by name, code, town or district"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search school name, CSSPS code, town or district..."
                className="w-full rounded-lg border border-[#E0E0E1] bg-white py-2.5 pl-9 pr-3 text-sm text-[#151515] placeholder:text-[#5A5A62] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
              />
            </div>

            <select
              aria-label="Filter comparison picker by region"
              value={pickerRegion}
              onChange={(e) => {
                setPickerRegion(e.target.value);
                setPickerPage(1);
              }}
              className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2.5 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
            >
              {orderedRegions.map((r) => (
                <option key={r} value={r}>
                  {r === 'All' ? 'All 16 Regions' : `${r} Region`}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter comparison picker by institution category"
              value={pickerInstCategory}
              onChange={(e) => {
                setPickerInstCategory(e.target.value);
                setPickerPage(1);
              }}
              className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2.5 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">All Institution Categories</option>
              {categoryOptions.map((cat) => (
                <option key={cat.name} value={cat.name}>
                  {cat.name}
                  {typeof cat.count === 'number' ? ` (${cat.count})` : ''}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter comparison picker by GES category"
              value={pickerGesCategory}
              onChange={(e) => {
                setPickerGesCategory(e.target.value);
                setPickerPage(1);
              }}
              className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2.5 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">All GES / School Categories</option>
              <option value="Category A">Category A</option>
              <option value="Category B">Category B</option>
              <option value="Category C">Category C</option>
              <option value="STEM">Dedicated STEM</option>
              <option value="TVET">TVET</option>
              <option value="Special">Special Education</option>
              <option value="Tertiary TVET">Tertiary TVET</option>
              <option value="Unclassified">Private / Unclassified</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['All', 'SHS', 'TVET', 'Technical University', 'STEM', 'Other Institutions'] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => {
                    setPickerDirectorySection(sec);
                    setPickerPage(1);
                  }}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    pickerDirectorySection === sec
                      ? 'border-[#2B40B6] bg-[#2B40B6] text-white'
                      : 'border-[#E0E0E1] bg-[#F2F2F2] text-[#424248] hover:bg-white'
                  }`}
                >
                  {sec === 'All' ? 'All Sections' : sec}
                </button>
              ))}
              {(pickerSearch ||
                pickerRegion !== 'All' ||
                pickerInstCategory !== 'All' ||
                pickerGesCategory !== 'All' ||
                pickerDirectorySection !== 'All') && (
                <button
                  type="button"
                  onClick={resetPickerFilters}
                  className="ml-1 font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>
            <span className="text-[#4B4B52] tabular-nums">
              <strong className="text-[#151515]">{pickerTotal}</strong> matching institutions
            </span>
          </div>

          {/* Picker Results List */}
          {pickerLoading ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="h-24 animate-pulse rounded-lg border border-[#E0E0E1] bg-[#F2F2F2]" />
              ))}
            </div>
          ) : pickerSchools.length === 0 ? (
            <div className="rounded-lg border border-[#E0E0E1] bg-[#F8F9FC] p-6 text-center text-xs text-[#424248]">
              No institutions match your current search or filters.{' '}
              <button type="button" onClick={resetPickerFilters} className="font-semibold text-[#2B40B6] underline cursor-pointer">
                Reset filters
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {pickerSchools.map((school) => {
                  const selectedIdx = selectedIds.indexOf(school.id);
                  const isSelected = selectedIdx !== -1;
                  const isFull = selectedIds.length >= 4 && replacingSlotIndex === null && !isSelected;

                  return (
                    <div
                      key={school.id}
                      className={`flex flex-col justify-between rounded-lg border p-3 transition-colors ${
                        isSelected
                          ? 'border-[#2B40B6] bg-[#2B40B6]/5'
                          : 'border-[#E0E0E1] bg-white hover:border-[#2B40B6]/60'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-display text-sm font-semibold text-[#151515] leading-snug">
                            {school.name}
                          </h4>
                          <span className="shrink-0 font-mono text-[11px] font-semibold text-[#2B40B6]">
                            {school.code}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#5A5A62]">
                          {school.town}, {school.district} · {school.region} Region
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium text-[#0B0B60]">
                          {school.institution_category || school.directory_section}
                          {school.category && school.category !== 'Unclassified' ? ` · ${school.category}` : ''} · {school.boarding_status}
                        </p>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#E0E0E1] pt-2">
                        {onOpenSchoolProfile ? (
                          <button
                            type="button"
                            onClick={() => onOpenSchoolProfile(school.id)}
                            className="text-[11px] font-medium text-[#424248] hover:text-[#2B40B6] hover:underline cursor-pointer"
                          >
                            View Profile
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#5A5A62]">{school.verification_status}</span>
                        )}

                        <button
                          type="button"
                          disabled={isFull}
                          onClick={() => handleSelectSchoolFromPicker(school)}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            replacingSlotIndex !== null
                              ? 'bg-[#0B0B60] text-white hover:bg-[#2B40B6]'
                              : isSelected
                                ? 'border border-[#2B40B6] bg-white text-[#0B0B60] hover:bg-red-50 hover:border-red-300 hover:text-red-700'
                                : 'bg-[#2B40B6] text-white hover:bg-[#0B0B60]'
                          }`}
                        >
                          {replacingSlotIndex !== null ? (
                            <>
                              <ArrowLeftRight className="h-3 w-3" />
                              {selectedIdx === replacingSlotIndex ? 'Keep in Slot' : `Use in Slot ${replacingSlotIndex + 1}`}
                            </>
                          ) : isSelected ? (
                            <>
                              <Check className="h-3 w-3" />
                              Slot {selectedIdx + 1} · Remove
                            </>
                          ) : (
                            <>
                              <Plus className="h-3 w-3" />
                              {isFull ? '4/4 Full' : 'Add to Compare'}
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {pickerTotalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E0E0E1] pt-3 text-xs">
                  <span className="text-[#4B4B52] tabular-nums">
                    Page <strong className="text-[#151515]">{pickerPage}</strong> of{' '}
                    <strong className="text-[#151515]">{pickerTotalPages}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pickerPage <= 1}
                      onClick={() => setPickerPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1 font-medium text-[#151515] hover:bg-[#F2F2F2] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={pickerPage >= pickerTotalPages}
                      onClick={() => setPickerPage((p) => Math.min(pickerTotalPages, p + 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E0E0E1] bg-white px-2.5 py-1 font-medium text-[#151515] hover:bg-[#F2F2F2] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Comparison Matrix / Mobile Cards */}
      {compareError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
          {compareError}
        </div>
      )}

      {selectedIds.length === 0 ? (
        <div className="rounded-xl border border-[#E0E0E1] bg-white p-10 text-center">
          <Scale className="mx-auto h-10 w-10 text-[#2B40B6]" />
          <h3 className="mt-3 font-display text-lg font-bold text-[#151515]">
            No institutions selected for comparison yet
          </h3>
          <p className="mx-auto mt-1.5 max-w-lg text-sm text-[#424248]">
            Use the Search &amp; Filter tool above to add up to 4 Ghanaian schools, technical institutes, STEM campuses, or universities to compare side-by-side.
          </p>
        </div>
      ) : compareLoading ? (
        <div className="rounded-xl border border-[#E0E0E1] bg-white p-12 text-center text-sm text-[#424248]">
          Loading verified institution comparison data...
        </div>
      ) : (
        <section aria-label="Institution comparison table" className="rounded-xl border border-[#E0E0E1] bg-white overflow-hidden shadow-sm">
          {/* Matrix Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E0E0E1] bg-[#F8F9FC] px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <h3 className="font-display text-base font-bold text-[#151515]">
                Comparison Matrix ({orderedComparedSchools.length}/4)
              </h3>
              {orderedComparedSchools.length === 1 && (
                <span className="text-xs text-[#5A5A62]">· Add 1–3 more schools to compare side-by-side</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {orderedComparedSchools.length >= 2 && (
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#151515] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={highlightDiffsOnly}
                    onChange={(e) => setHighlightDiffsOnly(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-[#E0E0E1] text-[#2B40B6] focus:ring-[#2B40B6]"
                  />
                  Highlight differences
                </label>
              )}

              {/* Mobile View Switcher */}
              <div className="inline-flex rounded-lg border border-[#E0E0E1] bg-white p-0.5 md:hidden">
                <button
                  type="button"
                  onClick={() => setMobileViewMode('cards')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    mobileViewMode === 'cards' ? 'bg-[#2B40B6] text-white' : 'text-[#424248]'
                  }`}
                >
                  Stacked View
                </button>
                <button
                  type="button"
                  onClick={() => setMobileViewMode('table')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    mobileViewMode === 'table' ? 'bg-[#2B40B6] text-white' : 'text-[#424248]'
                  }`}
                >
                  Table View
                </button>
              </div>
            </div>
          </div>

          {/* Mobile Stacked Cards Mode (< md when mobileViewMode === 'cards') */}
          {mobileViewMode === 'cards' && (
            <div className="divide-y divide-[#E0E0E1] md:hidden">
              <MobileComparisonSection title="Location & Region" icon={MapPin} schools={orderedComparedSchools}>
                {(s) => (
                  <div className="space-y-1 text-xs text-[#424248]">
                    <div>
                      <strong className="text-[#151515]">Region:</strong> {s.region} Region
                    </div>
                    <div>
                      <strong className="text-[#151515]">Town / District:</strong> {s.town}, {s.district}
                    </div>
                    <div>
                      <strong className="text-[#151515]">Physical Address:</strong> {formatNotPublished(s.physical_address)}
                    </div>
                    <div>
                      <strong className="text-[#151515]">Postal Address:</strong> {formatNotPublished(s.postal_address)}
                    </div>
                    {s.gps_location && (
                      <div>
                        <strong className="text-[#151515]">GPS:</strong>{' '}
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.gps_location)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-[#2B40B6] underline"
                        >
                          {s.gps_location}
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </MobileComparisonSection>

              <MobileComparisonSection title="Category & Student Life" icon={Building2} schools={orderedComparedSchools}>
                {(s) => (
                  <div className="space-y-1 text-xs text-[#424248]">
                    <div>
                      <strong className="text-[#151515]">Category:</strong>{' '}
                      {s.institution_category || s.directory_section}
                    </div>
                    <div>
                      <strong className="text-[#151515]">Classification:</strong> {s.institution_type} ·{' '}
                      {s.category && s.category !== 'Unclassified' ? `${s.category} · ` : ''}
                      {s.school_type}
                    </div>
                    <div>
                      <strong className="text-[#151515]">Boarding &amp; Gender:</strong> {s.boarding_status} ({s.gender_policy})
                    </div>
                    {s.stem_classification && (
                      <div>
                        <strong className="text-[#151515]">STEM Tier:</strong> {s.stem_classification}
                      </div>
                    )}
                    <div>
                      <strong className="text-[#151515]">Accreditation:</strong> {formatNotPublished(s.accreditation_status)}
                    </div>
                  </div>
                )}
              </MobileComparisonSection>

              <MobileComparisonSection title="Available Programmes & Qualifications" icon={GraduationCap} schools={orderedComparedSchools}>
                {(s) => {
                  const progs = getProgrammesSummary(s);
                  return (
                    <div className="space-y-1.5 text-xs text-[#424248]">
                      <div>
                        <strong className="text-[#151515]">Programmes / Trades:</strong>{' '}
                        {progs || 'Not published in directory'}
                      </div>
                      <div>
                        <strong className="text-[#151515]">Qualification Offered:</strong>{' '}
                        {formatNotPublished(s.qualification_offered)}
                      </div>
                      <div>
                        <strong className="text-[#151515]">Facilities:</strong> {formatNotPublished(s.facilities)}
                      </div>
                    </div>
                  );
                }}
              </MobileComparisonSection>

              <MobileComparisonSection title="Admission Requirements & Prospectus" icon={ClipboardList} schools={orderedComparedSchools}>
                {(s) => {
                  const prs = s.prospectuses || [];
                  return (
                    <div className="space-y-2 text-xs text-[#424248]">
                      <div>
                        <strong className="text-[#151515]">Admission Requirements:</strong>{' '}
                        {formatNotPublished(s.admission_requirements)}
                      </div>
                      <div>
                        <strong className="text-[#151515]">Application Process:</strong>{' '}
                        {formatNotPublished(s.application_info)}
                      </div>
                      <div>
                        <strong className="text-[#151515]">Published Fees:</strong>{' '}
                        {formatNotPublished(s.published_fees)}
                      </div>
                      <div>
                        <strong className="text-[#151515]">Prospectus Records:</strong>{' '}
                        {prs.length > 0 ? (
                          <div className="mt-1 space-y-1.5">
                            {prs.map((pr) => {
                              const safePdf = sanitizeExternalUrl(pr.pdf_url, false, true);
                              const safePortal = sanitizeExternalUrl(pr.official_portal_url, false, false);
                              return (
                                <div key={pr.id} className="rounded-lg border border-[#E0E0E1] bg-[#F8F9FC] p-2 space-y-1">
                                  <div className="font-semibold text-[#151515]">
                                    {pr.title} ({pr.academic_year} · {pr.version_label})
                                  </div>
                                  {pr.admission_requirements && (
                                    <div>
                                      <strong className="text-[#151515]">Requirements:</strong> {pr.admission_requirements}
                                    </div>
                                  )}
                                  {pr.application_procedure && (
                                    <div>
                                      <strong className="text-[#151515]">Application:</strong> {pr.application_procedure}
                                    </div>
                                  )}
                                  {pr.application_deadline && (
                                    <div>
                                      <strong className="text-[#151515]">Deadline:</strong> {pr.application_deadline}
                                    </div>
                                  )}
                                  {pr.reporting_date && <div>Reporting: {pr.reporting_date}</div>}
                                  {pr.fees_summary && <div>Fees Summary: {pr.fees_summary}</div>}
                                  <div className="flex flex-wrap items-center gap-3 pt-0.5">
                                    {safePdf && (
                                      <a
                                        href={apiUrl(safePdf)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 font-semibold text-[#2B40B6] underline"
                                      >
                                        <Download className="h-3 w-3" /> Prospectus PDF
                                      </a>
                                    )}
                                    {safePortal && (
                                      <a
                                        href={safePortal}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 font-semibold text-[#0B0B60] underline"
                                      >
                                        <ExternalLink className="h-3 w-3" /> Official Admissions Portal
                                      </a>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <span>
                            No school-specific prospectus published.{' '}
                            {onNavigateSection && (
                              <button
                                type="button"
                                onClick={() => onNavigateSection('prospectus')}
                                className="font-semibold text-[#2B40B6] underline cursor-pointer"
                              >
                                Open Harmonised Prospectus
                              </button>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                }}
              </MobileComparisonSection>

              <MobileComparisonSection title="Contacts, Website & Social Links" icon={Globe} schools={orderedComparedSchools}>
                {(s) => <ContactLinksBlock school={s} />}
              </MobileComparisonSection>
            </div>
          )}

          {/* Desktop / Tablet Side-by-Side Table (also shown on mobile if mobileViewMode === 'table') */}
          <div className={`${mobileViewMode === 'table' ? 'block' : 'hidden md:block'} overflow-x-auto`}>
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#E0E0E1] bg-white align-top">
                  <th
                    scope="col"
                    className="sticky left-0 z-10 w-48 min-w-[180px] border-r border-[#E0E0E1] bg-[#F8F9FC] p-4 text-xs font-bold uppercase tracking-wide text-[#0B0B60]"
                  >
                    Comparison Criteria
                  </th>
                  {orderedComparedSchools.map((s, idx) => {
                    const logoUrl = sanitizeExternalUrl(s.logo_url, false, true);
                    return (
                      <th key={s.id} scope="col" className="min-w-[230px] border-r last:border-r-0 border-[#E0E0E1] p-4 font-normal align-top">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-[#2B40B6]">
                            Slot {idx + 1}
                          </span>
                          <span className="font-mono text-[11px] text-[#5A5A62]">{s.code}</span>
                        </div>
                        <div className="flex items-start gap-2.5">
                          {logoUrl && (
                            <img
                              src={apiUrl(logoUrl)}
                              alt={`${s.name} logo`}
                              className="h-10 w-10 shrink-0 rounded-lg border border-[#E0E0E1] bg-white object-contain p-0.5"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="font-display text-sm font-bold text-[#151515] leading-snug">
                              {s.name}
                            </div>
                            <div className="mt-1">{renderVerificationBadge(s.verification_status, s.verified_at)}</div>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          {onOpenSchoolProfile && (
                            <button
                              type="button"
                              onClick={() => onOpenSchoolProfile(s.id)}
                              className="rounded-md bg-[#2B40B6] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                            >
                              Full Profile
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => focusPickerForSlot(idx)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#E0E0E1] bg-[#F2F2F2] px-2 py-1 text-[11px] font-semibold text-[#151515] hover:border-[#2B40B6] hover:text-[#2B40B6] cursor-pointer"
                          >
                            <ArrowLeftRight className="h-3 w-3" />
                            Replace
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveSchool(s.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#E0E0E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#5A5A62] hover:border-red-300 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                            Remove
                          </button>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-[#E0E0E1]">
                {/* Section 1: Location & Region */}
                <GroupHeaderRow label="Location & Region" colSpan={orderedComparedSchools.length + 1} />
                <ComparisonRow
                  label="Region"
                  highlighted={highlightDiffsOnly && hasDiff((s) => s.region)}
                  schools={orderedComparedSchools}
                  render={(s) => <span className="font-medium text-[#151515]">{s.region} Region</span>}
                />
                <ComparisonRow
                  label="Town & District"
                  highlighted={highlightDiffsOnly && hasDiff((s) => `${s.town}|${s.district}`)}
                  schools={orderedComparedSchools}
                  render={(s) => (
                    <span className="text-[#151515]">
                      {s.town}, {s.district}
                    </span>
                  )}
                />
                <ComparisonRow
                  label="Physical & Postal Address"
                  highlighted={highlightDiffsOnly && hasDiff((s) => `${s.physical_address}|${s.postal_address}`)}
                  schools={orderedComparedSchools}
                  render={(s) => (
                    <div className="space-y-1 text-xs text-[#424248]">
                      <div>
                        <span className="font-medium text-[#151515]">Physical:</span>{' '}
                        {formatNotPublished(s.physical_address)}
                      </div>
                      <div>
                        <span className="font-medium text-[#151515]">Postal:</span>{' '}
                        {formatNotPublished(s.postal_address)}
                      </div>
                    </div>
                  )}
                />
                <ComparisonRow
                  label="GPS Coordinates / Map"
                  highlighted={highlightDiffsOnly && hasDiff((s) => s.gps_location)}
                  schools={orderedComparedSchools}
                  render={(s) =>
                    s.gps_location ? (
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.gps_location)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-xs font-medium text-[#2B40B6] underline"
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        {s.gps_location}
                      </a>
                    ) : (
                      <span className="text-xs text-[#5A5A62]">Not published</span>
                    )
                  }
                />

                {/* Section 2: Category & Classification */}
                <GroupHeaderRow label="Category & Institution Profile" colSpan={orderedComparedSchools.length + 1} />
                <ComparisonRow
                  label="Institution Category"
                  highlighted={highlightDiffsOnly && hasDiff((s) => s.institution_category || s.directory_section)}
                  schools={orderedComparedSchools}
                  render={(s) => (
                    <div className="text-xs">
                      <div className="font-semibold text-[#0B0B60]">{s.institution_category || s.directory_section}</div>
                      <div className="text-[#5A5A62] mt-0.5">Section: {s.directory_section}</div>
                    </div>
                  )}
                />
                <ComparisonRow
                  label="School Category & Ownership"
                  highlighted={highlightDiffsOnly && hasDiff((s) => `${s.category}|${s.institution_type}|${s.school_type}`)}
                  schools={orderedComparedSchools}
                  render={(s) => (
                    <div className="text-xs text-[#151515]">
                      <div>{s.institution_type}</div>
                      <div className="text-[#424248] mt-0.5">
                        {s.category && s.category !== 'Unclassified' ? `${s.category} · ` : ''}
                        {s.school_type}
                      </div>
                    </div>
                  )}
                />
                <ComparisonRow
                  label="Boarding & Gender Policy"
                  highlighted={highlightDiffsOnly && hasDiff((s) => `${s.boarding_status}|${s.gender_policy}`)}
                  schools={orderedComparedSchools}
                  render={(s) => (
                    <span className="text-xs font-medium text-[#151515]">
                      {s.boarding_status} ({s.gender_policy})
                    </span>
                  )}
                />
                <ComparisonRow
                  label="STEM Classification"
                  highlighted={highlightDiffsOnly && hasDiff((s) => `${s.stem_classification}|${s.stem_focus}`)}
                  schools={orderedComparedSchools}
                  render={(s) =>
                    s.stem_classification ? (
                      <div className="text-xs">
                        <div className="font-semibold text-[#2B40B6]">{s.stem_classification}</div>
                        {s.stem_focus && <div className="mt-0.5 text-[#424248]">{s.stem_focus}</div>}
                      </div>
                    ) : (
                      <span className="text-xs text-[#5A5A62]">Not designated STEM-specific</span>
                    )
                  }
                />

                {/* Section 3: Programmes & Campus */}
                <GroupHeaderRow label="Available Programmes & Facilities" colSpan={orderedComparedSchools.length + 1} />
                <ComparisonRow
                  label="Programmes / Trades Offered"
                  highlighted={highlightDiffsOnly && hasDiff((s) => getProgrammesSummary(s))}
                  schools={orderedComparedSchools}
                  render={(s) => {
                    const shsProgs = s.programmes || [];
                    const trainingProgs = s.training_programmes || [];
                    if (shsProgs.length === 0 && trainingProgs.length === 0) {
                      return <span className="text-xs text-[#5A5A62]">Not published in directory</span>;
                    }
                    return (
                      <div className="space-y-1.5 text-xs">
                        {shsProgs.length > 0 && (
                          <ul className="space-y-1">
                            {shsProgs.map((p) => (
                              <li key={p.id} className="rounded border border-[#E0E0E1] bg-[#F8F9FC] px-2 py-1">
                                <span className="font-semibold text-[#151515]">{p.name}</span>
                                {p.cut_off_note && (
                                  <span className="block text-[11px] text-[#5A5A62]">{p.cut_off_note}</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {trainingProgs.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {trainingProgs.map((tp) => (
                              <span
                                key={tp}
                                className="inline-block rounded border border-[#E0E0E1] bg-[#F2F2F2] px-2 py-0.5 text-[11px] font-medium text-[#151515]"
                              >
                                {tp}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
                <ComparisonRow
                  label="Qualification / Certification"
                  highlighted={highlightDiffsOnly && hasDiff((s) => s.qualification_offered)}
                  schools={orderedComparedSchools}
                  render={(s) => (
                    <span className="text-xs text-[#424248]">{formatNotPublished(s.qualification_offered)}</span>
                  )}
                />
                <ComparisonRow
                  label="Facilities & Campus"
                  highlighted={highlightDiffsOnly && hasDiff((s) => s.facilities || '')}
                  schools={orderedComparedSchools}
                  render={(s) => (
                    <span className="text-xs leading-relaxed text-[#424248]">{formatNotPublished(s.facilities)}</span>
                  )}
                />

                {/* Section 4: Admission & Prospectus */}
                <GroupHeaderRow label="Admission Requirements & Prospectus Information" colSpan={orderedComparedSchools.length + 1} />
                <ComparisonRow
                  label="Admission Requirements"
                  highlighted={highlightDiffsOnly && hasDiff((s) => s.admission_requirements || '')}
                  schools={orderedComparedSchools}
                  render={(s) => (
                    <span className="text-xs leading-relaxed text-[#424248]">
                      {formatNotPublished(s.admission_requirements)}
                    </span>
                  )}
                />
                <ComparisonRow
                  label="Application Information"
                  highlighted={highlightDiffsOnly && hasDiff((s) => s.application_info || '')}
                  schools={orderedComparedSchools}
                  render={(s) => (
                    <span className="text-xs leading-relaxed text-[#424248]">
                      {formatNotPublished(s.application_info)}
                    </span>
                  )}
                />
                <ComparisonRow
                  label="Published Fees"
                  highlighted={highlightDiffsOnly && hasDiff((s) => s.published_fees || '')}
                  schools={orderedComparedSchools}
                  render={(s) => (
                    <span className="text-xs leading-relaxed text-[#424248]">
                      {formatNotPublished(s.published_fees)}
                    </span>
                  )}
                />
                <ComparisonRow
                  label="Accreditation Status"
                  highlighted={highlightDiffsOnly && hasDiff((s) => s.accreditation_status || '')}
                  schools={orderedComparedSchools}
                  render={(s) => (
                    <span className="text-xs text-[#424248]">{formatNotPublished(s.accreditation_status)}</span>
                  )}
                />
                <ComparisonRow
                  label="Prospectus Information"
                  highlighted={highlightDiffsOnly && hasDiff((s) => (s.prospectuses || []).map((p) => p.title).join('|'))}
                  schools={orderedComparedSchools}
                  render={(s) => {
                    const prs = s.prospectuses || [];
                    if (prs.length === 0) {
                      return (
                        <div className="space-y-1.5 text-xs text-[#5A5A62]">
                          <p>No school-specific prospectus published in database.</p>
                          {onNavigateSection && (
                            <button
                              type="button"
                              onClick={() => onNavigateSection('prospectus')}
                              className="inline-flex items-center gap-1 font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                            >
                              <BookOpen className="h-3.5 w-3.5" />
                              View National Harmonised Prospectus
                            </button>
                          )}
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-2 text-xs">
                        {prs.map((pr) => {
                          const safePdf = sanitizeExternalUrl(pr.pdf_url, false, true);
                          const safePortal = sanitizeExternalUrl(pr.official_portal_url, false, false);
                          return (
                            <div key={pr.id} className="rounded-lg border border-[#E0E0E1] bg-[#F8F9FC] p-2.5 space-y-1">
                              <div className="font-semibold text-[#151515]">
                                {pr.title}
                              </div>
                              <div className="text-[11px] text-[#5A5A62]">
                                {pr.academic_year} · {pr.version_label}
                              </div>
                              {pr.admission_requirements && (
                                <div className="text-[#424248]">
                                  <strong className="text-[#151515]">Requirements:</strong> {pr.admission_requirements}
                                </div>
                              )}
                              {pr.application_procedure && (
                                <div className="text-[#424248] line-clamp-2">
                                  <strong className="text-[#151515]">Procedure:</strong> {pr.application_procedure}
                                </div>
                              )}
                              {pr.application_deadline && (
                                <div className="text-[#424248]">
                                  <strong className="text-[#151515]">Deadline:</strong> {pr.application_deadline}
                                </div>
                              )}
                              {pr.reporting_date && (
                                <div className="text-[#424248]">
                                  <strong className="text-[#151515]">Reporting:</strong> {pr.reporting_date}
                                </div>
                              )}
                              {pr.fees_summary && (
                                <div className="text-[#424248]">
                                  <strong className="text-[#151515]">Fees:</strong> {pr.fees_summary}
                                </div>
                              )}
                              {pr.uniform_notes && (
                                <div className="text-[#424248] line-clamp-2">
                                  <strong className="text-[#151515]">Uniform:</strong> {pr.uniform_notes}
                                </div>
                              )}
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                {safePdf && (
                                  <a
                                    href={apiUrl(safePdf)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded bg-[#2B40B6] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0B0B60]"
                                  >
                                    <Download className="h-3 w-3" />
                                    Prospectus PDF
                                  </a>
                                )}
                                {safePortal && (
                                  <a
                                    href={safePortal}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded border border-[#2B40B6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2B40B6] hover:bg-[#F2F2F2]"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                    Admissions Portal
                                  </a>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  }}
                />

                {/* Section 5: Contacts, Official Website & Social Links */}
                <GroupHeaderRow label="Contacts, Website & Social Media" colSpan={orderedComparedSchools.length + 1} />
                <ComparisonRow
                  label="Phone, WhatsApp & Email"
                  highlighted={highlightDiffsOnly && hasDiff((s) => `${s.phone}|${s.alt_phone}|${s.whatsapp}|${s.email}`)}
                  schools={orderedComparedSchools}
                  render={(s) => (
                    <div className="space-y-1.5 text-xs text-[#424248]">
                      <div>
                        <span className="font-medium text-[#151515]">Phone:</span>{' '}
                        {s.phone ? (
                          <a href={`tel:${s.phone}`} className="inline-flex items-center gap-1 font-medium text-[#2B40B6] hover:underline">
                            <Phone className="h-3 w-3" /> {s.phone}
                          </a>
                        ) : (
                          'Not published'
                        )}
                        {s.alt_phone ? ` · Alt: ${s.alt_phone}` : ''}
                      </div>
                      {s.whatsapp && (
                        <div>
                          <span className="font-medium text-[#151515]">WhatsApp:</span>{' '}
                          <a
                            href={`https://wa.me/${s.whatsapp.replace(/[^0-9]/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#2B40B6] hover:underline"
                          >
                            <MessageCircle className="h-3 w-3" /> {s.whatsapp}
                          </a>
                        </div>
                      )}
                      <div className="break-all">
                        <span className="font-medium text-[#151515]">Email:</span>{' '}
                        {s.email ? (
                          <a href={`mailto:${s.email}`} className="inline-flex items-center gap-1 font-medium text-[#2B40B6] hover:underline">
                            <Mail className="h-3 w-3 shrink-0" /> {s.email}
                          </a>
                        ) : (
                          'Not published'
                        )}
                      </div>
                    </div>
                  )}
                />
                <ComparisonRow
                  label="Official Website & Social Links"
                  highlighted={
                    highlightDiffsOnly &&
                    hasDiff((s) => `${s.website}|${s.facebook_url}|${s.instagram_url}|${s.youtube_url}|${s.other_url}`)
                  }
                  schools={orderedComparedSchools}
                  render={(s) => <SocialAndWebsiteLinks school={s} />}
                />
                <ComparisonRow
                  label="Official Source of Record"
                  highlighted={highlightDiffsOnly && hasDiff((s) => s.source_of_info)}
                  schools={orderedComparedSchools}
                  render={(s) => (
                    <span className="text-xs text-[#424248] break-words">
                      {formatNotPublished(s.source_of_info, 'Public Educational Directory')}
                    </span>
                  )}
                />
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};

function GroupHeaderRow({label, colSpan}: {label: string; colSpan: number}) {
  return (
    <tr className="bg-[#0B0B60]/5">
      <th
        colSpan={colSpan}
        scope="colgroup"
        className="px-4 py-2 text-left text-xs font-bold uppercase tracking-wider text-[#0B0B60]"
      >
        {label}
      </th>
    </tr>
  );
}

function ComparisonRow({
  label,
  schools,
  highlighted,
  render,
}: {
  label: string;
  schools: ComparedSchoolDetail[];
  highlighted?: boolean;
  render: (s: ComparedSchoolDetail) => React.ReactNode;
}) {
  return (
    <tr className={`align-top ${highlighted ? 'bg-[#2B40B6]/[0.04]' : 'bg-white'}`}>
      <th
        scope="row"
        className={`sticky left-0 z-10 border-r border-[#E0E0E1] px-4 py-3 text-left text-xs font-semibold text-[#151515] ${
          highlighted ? 'bg-[#EEF1FB]' : 'bg-[#F8F9FC]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span>{label}</span>
          {highlighted && (
            <span className="rounded bg-[#2B40B6] px-1.5 py-0.5 text-[10px] font-semibold text-white">Diff</span>
          )}
        </div>
      </th>
      {schools.map((s) => (
        <td key={s.id} className="border-r last:border-r-0 border-[#E0E0E1] px-4 py-3 align-top">
          {render(s)}
        </td>
      ))}
    </tr>
  );
}

function MobileComparisonSection({
  title,
  icon: Icon,
  schools,
  children,
}: {
  title: string;
  icon: React.ComponentType<{className?: string}>;
  schools: ComparedSchoolDetail[];
  children: (s: ComparedSchoolDetail) => React.ReactNode;
}) {
  return (
    <div className="p-4 space-y-3">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0B0B60]">
        <Icon className="h-4 w-4 text-[#2B40B6]" />
        <span>{title}</span>
      </div>
      <div className="space-y-2.5">
        {schools.map((s, idx) => (
          <div key={s.id} className="rounded-lg border border-[#E0E0E1] bg-white p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2 border-b border-[#E0E0E1] pb-1.5">
              <span className="font-display text-xs font-bold text-[#151515]">
                Slot {idx + 1}: {s.name}
              </span>
              <span className="font-mono text-[11px] text-[#2B40B6]">{s.code}</span>
            </div>
            {children(s)}
          </div>
        ))}
      </div>
    </div>
  );
}

function SocialAndWebsiteLinks({school}: {school: ComparedSchoolDetail}) {
  const safeWebsite = sanitizeExternalUrl(school.website);
  const safeFb = sanitizeExternalUrl(school.facebook_url);
  const safeIg = sanitizeExternalUrl(school.instagram_url);
  const safeYt = sanitizeExternalUrl(school.youtube_url);
  const safeOther = sanitizeExternalUrl(school.other_url);

  const socialLinks = [
    {label: 'Facebook', url: safeFb},
    {label: 'Instagram', url: safeIg},
    {label: 'YouTube', url: safeYt},
    {label: 'Official Portal / Other', url: safeOther},
  ].filter((item): item is {label: string; url: string} => Boolean(item.url));

  if (!safeWebsite && socialLinks.length === 0) {
    return <span className="text-xs text-[#5A5A62]">Not published</span>;
  }

  return (
    <div className="space-y-1.5 text-xs">
      {safeWebsite && (
        <div className="break-all">
          <a
            href={safeWebsite}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#2B40B6] underline"
          >
            <Globe className="h-3.5 w-3.5 shrink-0" />
            <span>{school.website}</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
        </div>
      )}
      {socialLinks.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {socialLinks.map((link) => (
            <a
              key={link.label}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-[#E0E0E1] bg-[#F8F9FC] px-2 py-0.5 text-[11px] font-medium text-[#2B40B6] hover:border-[#2B40B6]"
            >
              <span>{link.label}</span>
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

function ContactLinksBlock({school}: {school: ComparedSchoolDetail}) {
  return (
    <div className="space-y-1.5 text-xs text-[#424248]">
      <div>
        <strong className="text-[#151515]">Phone:</strong>{' '}
        {school.phone ? (
          <a href={`tel:${school.phone}`} className="font-medium text-[#2B40B6] underline">
            {school.phone}
          </a>
        ) : (
          'Not published'
        )}
        {school.alt_phone ? ` · Alt: ${school.alt_phone}` : ''}
      </div>
      {school.whatsapp && (
        <div>
          <strong className="text-[#151515]">WhatsApp:</strong>{' '}
          <a
            href={`https://wa.me/${school.whatsapp.replace(/[^0-9]/g, '')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#2B40B6] underline"
          >
            {school.whatsapp}
          </a>
        </div>
      )}
      <div className="break-all">
        <strong className="text-[#151515]">Email:</strong>{' '}
        {school.email ? (
          <a href={`mailto:${school.email}`} className="font-medium text-[#2B40B6] underline">
            {school.email}
          </a>
        ) : (
          'Not published'
        )}
      </div>
      <div>
        <strong className="text-[#151515]">Website &amp; Social:</strong>
        <div className="mt-1">
          <SocialAndWebsiteLinks school={school} />
        </div>
      </div>
    </div>
  );
}
