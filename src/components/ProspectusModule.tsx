import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Backpack,
  BedDouble,
  BookOpen,
  Building2,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  ExternalLink,
  Eye,
  FileCheck2,
  FileDown,
  FileText,
  GraduationCap,
  HelpCircle,
  Lock,
  Mail,
  MapPin,
  Phone,
  Printer,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Shirt,
  Sparkles,
  Square,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  ADMISSION_EDUCATION_LEVELS,
  CHECKLIST_PREPARATION_CATEGORIES,
  type AuthUser,
  type CategorizedChecklistGroup,
  type ChecklistPreparationCategory,
  type ProspectusRecord,
  type School,
} from '../types';
import {authFetch} from '../utils/authSession';
import {apiFetch, apiUrl} from '../utils/apiConfig';
import {
  downloadPublicFile,
  isNativePlatform,
  openExternalUrl,
  pushBackInterceptor,
  saveJsPdfDocument,
  shareContent,
} from '../utils/nativeBridge';
import {sanitizeExternalUrl} from '../utils/url';
import {AdBanner} from './AdBanner';

interface FeaturedInstitutionItem {
  id: number;
  name: string;
  region: string;
  district: string;
  town: string;
  directory_section: string;
  institution_category: string;
  boarding_status: string;
  category: string;
  website: string;
  email: string;
  phone: string;
  physical_address: string;
  logo_url: string;
  admission_requirements: string;
  application_info: string;
  verification_status: string;
  is_featured: number;
  prospectus_count: number;
  education_level: string;
}

interface ProspectusModuleProps {
  schools: School[];
  user?: AuthUser | null;
  onNavigateSection?: (section: string) => void;
}

const CHECKLIST_SCENARIO_PRESETS: Array<{
  id: string;
  label: string;
  subtitle: string;
  educationLevel: string;
  tierMatch: string[];
  defaultMode: 'Boarding' | 'Day';
}> = [
  {
    id: 'shs-admission',
    label: 'SHS Admission',
    subtitle: 'CSSPS placement documents, uniform, boarding & day kit',
    educationLevel: 'Senior High Schools (SHS)',
    tierMatch: ['SHS'],
    defaultMode: 'Boarding',
  },
  {
    id: 'stem-admission',
    label: 'STEM School Admission',
    subtitle: 'STEM academy placement, lab coat, calculators & boarding prep',
    educationLevel: 'STEM Schools',
    tierMatch: ['STEM'],
    defaultMode: 'Boarding',
  },
  {
    id: 'tvet-admission',
    label: 'TVET Admission',
    subtitle: 'CTVET workshop safety PPE, boots, technical kit & docs',
    educationLevel: 'Technical and TVET Institutions',
    tierMatch: ['TVET'],
    defaultMode: 'Boarding',
  },
  {
    id: 'tech-university-admission',
    label: 'Technical University Admission',
    subtitle: 'HND / BTech voucher, faculty lab attire & hostel checklist',
    educationLevel: 'Technical Universities',
    tierMatch: ['Technical University'],
    defaultMode: 'Boarding',
  },
  {
    id: 'university-admission',
    label: 'University Admission',
    subtitle: 'Undergraduate matriculation docs, laptop & hall checklist',
    educationLevel: 'Traditional Universities',
    tierMatch: ['University / Tertiary'],
    defaultMode: 'Boarding',
  },
];

const GUEST_KEY_FORMAT_RE = /^(?:guest|chk)-[A-Za-z0-9_-]{12,72}$/;

function createCryptographicGuestKey(): string {
  const bytes = new Uint8Array(16);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `guest-${hex}`;
}

function getOrCreateChecklistSessionKey(): string {
  const existing = window.localStorage.getItem('shs_guide_checklist_key');
  if (existing && GUEST_KEY_FORMAT_RE.test(existing) && !/^user-/i.test(existing)) {
    return existing;
  }
  const generated = createCryptographicGuestKey();
  window.localStorage.setItem('shs_guide_checklist_key', generated);
  return generated;
}

function mapSchoolToEducationLevel(school: School): string {
  const sec = school.directory_section;
  const cat = (school.institution_category || '').toLowerCase();
  if (sec === 'STEM' || cat.includes('stem')) return 'STEM Schools';
  if (sec === 'TVET' || cat.includes('tvet')) return 'Technical and TVET Institutions';
  if (sec === 'Technical University' || cat.includes('technical univers')) return 'Technical Universities';
  if (cat.includes('public univers') || cat.includes('private univers')) return 'Traditional Universities';
  if (sec === 'Other Institutions') return 'Other Tertiary Institutions';
  return 'Senior High Schools (SHS)';
}

function resolveEducationLevel(p: ProspectusRecord): string {
  if (p.education_level && ADMISSION_EDUCATION_LEVELS.includes(p.education_level as (typeof ADMISSION_EDUCATION_LEVELS)[number])) {
    return p.education_level;
  }
  const tier = p.institution_tier || '';
  if (tier === 'STEM') return 'STEM Schools';
  if (tier === 'TVET') return 'Technical and TVET Institutions';
  if (tier === 'Technical University') return 'Technical Universities';
  if (tier === 'University / Tertiary') return 'Traditional Universities';
  if (tier === 'College of Education' || tier === 'Health & Nursing Training') return 'Other Tertiary Institutions';
  return 'Senior High Schools (SHS)';
}

function inferPreparationCategory(label: string): ChecklistPreparationCategory {
  const lower = label.toLowerCase();
  if (
    /certificate|result|transcript|placement|admission letter|enrolment|form|voucher|testimonial|waec|bece|wassce|declaration|medical/.test(
      lower
    )
  ) {
    return 'Academic documents';
  }
  if (/ghana card|nhis|passport|id card|birth|guarantor|photo/.test(lower)) {
    return 'Personal documents';
  }
  if (
    /uniform|shoe|sandal|slipper|sneaker|sock|pyjama|underwear|shirt|trouser|dress|cloth|attire|outfit|footwear|apron|boot|overcoat|scrub/.test(
      lower
    )
  ) {
    return 'Clothing';
  }
  if (/bed|pillow|blanket|mattress|mosquito|sleeping|duvet|sheet/.test(lower)) {
    return 'Bedding';
  }
  if (
    /soap|sponge|towel|tooth|deodorant|toilet|sanitary|pomade|personal-care|detergent|handwash|sanitiser|bucket|pail/.test(
      lower
    )
  ) {
    return 'Toiletries';
  }
  if (
    /calculator|math|notebook|exercise|book|pen|pencil|bag|laptop|drawing|folder|flash|stationery|ruler|scale|compass|stethoscope|instrument|tool/.test(
      lower
    )
  ) {
    return 'Learning materials';
  }
  return 'Other recommended items';
}

function mapLegacyGroupCategory(cat: string, itemLabel: string): ChecklistPreparationCategory {
  if (CHECKLIST_PREPARATION_CATEGORIES.includes(cat as ChecklistPreparationCategory)) {
    return cat as ChecklistPreparationCategory;
  }
  const c = cat.toLowerCase();
  if (c.includes('clothing') || c.includes('footwear')) return 'Clothing';
  if (c.includes('bedding') || c.includes('dormitory')) return 'Bedding';
  if (c.includes('toiletr') || c.includes('personal care')) return 'Toiletries';
  if (c.includes('stationery') || c.includes('academic')) return 'Learning materials';
  return inferPreparationCategory(itemLabel);
}

function buildCategorizedPreparationGroups(
  prospectus: ProspectusRecord | undefined,
  boardingMode: 'Boarding' | 'Day'
): CategorizedChecklistGroup[] {
  if (!prospectus) return [];

  const grouped = new Map<
    ChecklistPreparationCategory,
    {scope: 'General Recommended' | 'Official Requirement'; items: string[]}
  >();
  for (const cat of CHECKLIST_PREPARATION_CATEGORIES) {
    grouped.set(cat, {scope: 'General Recommended', items: []});
  }

  const pushUnique = (
    cat: ChecklistPreparationCategory,
    label: string,
    scope: 'General Recommended' | 'Official Requirement'
  ) => {
    const clean = label.trim();
    if (!clean) return;
    const entry = grouped.get(cat);
    if (!entry) return;
    if (!entry.items.includes(clean)) entry.items.push(clean);
    if (scope === 'Official Requirement') entry.scope = 'Official Requirement';
  };

  // Official documents split between Academic documents & Personal documents
  for (const docItem of prospectus.documents || []) {
    const target = inferPreparationCategory(docItem) === 'Personal documents'
      ? 'Personal documents'
      : 'Academic documents';
    pushUnique(target, docItem, 'Official Requirement');
  }

  for (const acad of prospectus.items?.academicDocuments || []) {
    pushUnique('Academic documents', acad, 'Official Requirement');
  }
  for (const pers of prospectus.items?.personalDocuments || []) {
    pushUnique('Personal documents', pers, 'Official Requirement');
  }

  const structured = prospectus.items?.categorized;
  if (Array.isArray(structured) && structured.length > 0) {
    for (const grp of structured) {
      if (grp.mode !== 'Both' && grp.mode !== boardingMode) continue;
      for (const item of grp.items || []) {
        const mappedCat = mapLegacyGroupCategory(grp.category, item);
        pushUnique(mappedCat, item, grp.scope || 'General Recommended');
      }
    }
  } else {
    const rawList =
      boardingMode === 'Boarding'
        ? prospectus.items?.boarding || []
        : prospectus.items?.day || [];
    for (const item of rawList) {
      pushUnique(inferPreparationCategory(item), item, 'General Recommended');
    }
  }

  const result: CategorizedChecklistGroup[] = [];
  for (const cat of CHECKLIST_PREPARATION_CATEGORIES) {
    const entry = grouped.get(cat);
    if (entry && entry.items.length > 0) {
      result.push({
        category: cat,
        mode: boardingMode,
        scope: entry.scope,
        items: entry.items,
      });
    }
  }
  return result;
}

function getPreparationCategoryIcon(category: string): LucideIcon {
  switch (category) {
    case 'Academic documents':
      return FileCheck2;
    case 'Personal documents':
      return ShieldCheck;
    case 'Clothing':
      return Shirt;
    case 'Bedding':
      return BedDouble;
    case 'Toiletries':
      return Sparkles;
    case 'Learning materials':
      return BookOpen;
    default:
      return Wrench;
  }
}

export const ProspectusModule: React.FC<ProspectusModuleProps> = ({
  schools,
  user,
  onNavigateSection,
}) => {
  const [subTab, setSubTab] = useState<'overview' | 'prospectuses' | 'checklist' | 'guidance'>('overview');
  const [prospectuses, setProspectuses] = useState<ProspectusRecord[]>([]);
  const [levelCounts, setLevelCounts] = useState<Record<string, number>>({});
  const [featuredInstitutions, setFeaturedInstitutions] = useState<FeaturedInstitutionItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedProspectusId, setSelectedProspectusId] = useState<number | null>(null);
  const [previewProspectus, setPreviewProspectus] = useState<ProspectusRecord | null>(null);
  const [boardingMode, setBoardingMode] = useState<'Boarding' | 'Day'>('Boarding');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
  const [schoolUseGroup, setSchoolUseGroup] = useState<'Group 1' | 'Group 2' | 'Group 3'>('Group 1');
  const [checkedItems, setCheckedItems] = useState<string[]>([]);
  const [checklistSyncStatus, setChecklistSyncStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [shareNote, setShareNote] = useState('');

  // Search & Filtering
  const [levelFilter, setLevelFilter] = useState<string>('All');
  const [regionFilter, setRegionFilter] = useState('All');
  const [scopeFilter, setScopeFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeItemCategory, setActiveItemCategory] = useState<string>('All');

  const sessionKey = useMemo(() => getOrCreateChecklistSessionKey(), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const checklistRequest = user
      ? authFetch('/api/public/student/checklist')
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => d?.progress || null)
          .catch(() => null)
      : apiFetch(`/api/public/checklist/${encodeURIComponent(sessionKey)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => d?.progress || null)
          .catch(() => null);

    Promise.all([
      apiFetch('/api/public/prospectuses')
        .then((r) => r.json())
        .then((d) => ({
          list: (d.prospectuses || []) as ProspectusRecord[],
          counts: (d.levelCounts || {}) as Record<string, number>,
          featured: (d.featuredInstitutions || []) as FeaturedInstitutionItem[],
        }))
        .catch(() => ({
          list: [] as ProspectusRecord[],
          counts: {} as Record<string, number>,
          featured: [] as FeaturedInstitutionItem[],
        })),
      checklistRequest,
    ])
      .then(async ([prospData, progress]) => {
        if (!active) return;
        setProspectuses(prospData.list);
        setLevelCounts(prospData.counts);
        setFeaturedInstitutions(prospData.featured);

        let effectiveProgress = progress;
        if (user && !effectiveProgress) {
          // Migrate guest progress seamlessly if student just signed in
          try {
            const guestRes = await apiFetch(`/api/public/checklist/${encodeURIComponent(sessionKey)}`);
            if (guestRes.ok) {
              const gd = await guestRes.json();
              if (gd?.progress) effectiveProgress = gd.progress;
            }
          } catch {
            // ignore
          }
        }

        if (!active) return;

        if (effectiveProgress) {
          setBoardingMode(effectiveProgress.boarding_mode === 'Day' ? 'Day' : 'Boarding');
          if (effectiveProgress.school_id) setSelectedSchoolId(String(effectiveProgress.school_id));
          if (['Group 1', 'Group 2', 'Group 3'].includes(effectiveProgress.selected_school_use_group)) {
            setSchoolUseGroup(effectiveProgress.selected_school_use_group);
          }
          if (Array.isArray(effectiveProgress.checked_items)) {
            setCheckedItems(effectiveProgress.checked_items);
          }
          if (
            effectiveProgress.active_prospectus_id &&
            prospData.list.some((p) => p.id === Number(effectiveProgress.active_prospectus_id))
          ) {
            setSelectedProspectusId(Number(effectiveProgress.active_prospectus_id));
            return;
          }
        }
        if (prospData.list.length > 0) {
          const firstPublished =
            prospData.list.find((p) => p.status === 'Published') || prospData.list[0];
          setSelectedProspectusId(firstPublished.id);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sessionKey, user]);

  const availableRegions = useMemo(() => {
    const regSet = new Set<string>();
    for (const s of schools) {
      if (s.region) regSet.add(s.region);
    }
    for (const p of prospectuses) {
      if (p.region && p.region !== 'National (All Regions)') regSet.add(p.region);
    }
    return Array.from(regSet).sort();
  }, [schools, prospectuses]);

  const filteredSchools = useMemo(() => {
    return schools.filter((s) => {
      if (levelFilter !== 'All' && mapSchoolToEducationLevel(s) !== levelFilter) return false;
      if (regionFilter !== 'All' && s.region !== regionFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchSchool =
          s.name.toLowerCase().includes(q) ||
          (s.region || '').toLowerCase().includes(q) ||
          (s.district || '').toLowerCase().includes(q) ||
          (s.institution_category || '').toLowerCase().includes(q);
        if (!matchSchool) return false;
      }
      return true;
    });
  }, [schools, levelFilter, regionFilter, searchQuery]);

  const filteredProspectuses = useMemo(() => {
    return prospectuses.filter((p) => {
      const effectiveLevel = resolveEducationLevel(p);
      if (levelFilter !== 'All' && effectiveLevel !== levelFilter) return false;
      if (scopeFilter !== 'All' && (p.requirement_scope || 'General Recommended Guidance') !== scopeFilter) {
        return false;
      }
      if (regionFilter !== 'All') {
        const effectiveReg = p.school_region || p.region || 'National (All Regions)';
        if (effectiveReg !== regionFilter && effectiveReg !== 'National (All Regions)') return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const haystack = [
          p.title,
          p.school_name || '',
          p.institution_tier || '',
          effectiveLevel,
          p.region || '',
          p.school_region || '',
          p.admission_requirements || '',
          p.minimum_qualifications || '',
          p.required_subjects || '',
          p.application_procedure || '',
          p.contact_info || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [prospectuses, levelFilter, scopeFilter, regionFilter, searchQuery]);

  const activeProspectus = useMemo(() => {
    return (
      prospectuses.find((p) => p.id === selectedProspectusId) ||
      filteredProspectuses[0] ||
      prospectuses[0]
    );
  }, [prospectuses, filteredProspectuses, selectedProspectusId]);

  const selectedSchoolObj = useMemo(
    () => schools.find((s) => String(s.id) === selectedSchoolId),
    [schools, selectedSchoolId]
  );

  const hasSchoolSpecificProspectus = Boolean(
    selectedSchoolObj && activeProspectus && activeProspectus.school_id === selectedSchoolObj.id
  );

  const categorizedGroups = useMemo(
    () => buildCategorizedPreparationGroups(activeProspectus, boardingMode),
    [activeProspectus, boardingMode]
  );

  const visibleCategorizedGroups = useMemo(() => {
    if (activeItemCategory === 'All') return categorizedGroups;
    return categorizedGroups.filter((g) => g.category === activeItemCategory);
  }, [categorizedGroups, activeItemCategory]);

  const schoolUseGroupKeys = useMemo(() => {
    const groups = activeProspectus?.items?.schoolUseGroups;
    if (!groups) return [];
    return Object.keys(groups).filter((k) => Array.isArray(groups[k]) && groups[k].length > 0);
  }, [activeProspectus]);

  const schoolUseItems = useMemo(() => {
    if (!activeProspectus?.items?.schoolUseGroups) return [];
    return activeProspectus.items.schoolUseGroups[schoolUseGroup] || [];
  }, [activeProspectus, schoolUseGroup]);

  const allChecklistIds = useMemo(() => {
    const ids: string[] = [];
    for (const grp of categorizedGroups) {
      const isDoc = grp.category === 'Academic documents' || grp.category === 'Personal documents';
      for (const item of grp.items) {
        ids.push(isDoc ? `doc:${item}` : `personal:${item}`);
      }
    }
    if (schoolUseGroupKeys.length > 0) {
      for (const item of schoolUseItems) {
        ids.push(`group:${schoolUseGroup}:${item}`);
      }
    }
    return ids;
  }, [categorizedGroups, schoolUseGroupKeys.length, schoolUseItems, schoolUseGroup]);

  const completedCount = useMemo(
    () => allChecklistIds.filter((id) => checkedItems.includes(id)).length,
    [allChecklistIds, checkedItems]
  );

  const completionPct =
    allChecklistIds.length > 0 ? Math.round((completedCount / allChecklistIds.length) * 100) : 0;

  const persistProgress = useCallback(
    async (
      nextChecked: string[],
      nextMode: 'Boarding' | 'Day' = boardingMode,
      nextSchoolId: string = selectedSchoolId,
      nextGroup: 'Group 1' | 'Group 2' | 'Group 3' = schoolUseGroup,
      nextProspectusId: number | null = activeProspectus?.id ?? selectedProspectusId
    ) => {
      setChecklistSyncStatus('saving');
      const payload = {
        school_id: nextSchoolId ? Number(nextSchoolId) : null,
        active_prospectus_id: nextProspectusId || null,
        boarding_mode: nextMode,
        selected_school_use_group: nextGroup,
        checked_items: nextChecked,
      };
      try {
        if (user) {
          await authFetch('/api/public/student/checklist', {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(payload),
          });
        } else {
          await apiFetch(`/api/public/checklist/${encodeURIComponent(sessionKey)}`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(payload),
          });
        }
        setChecklistSyncStatus('saved');
        setTimeout(() => setChecklistSyncStatus('idle'), 2000);
      } catch {
        setChecklistSyncStatus('idle');
      }
    },
    [boardingMode, selectedSchoolId, schoolUseGroup, activeProspectus?.id, selectedProspectusId, sessionKey, user]
  );

  useEffect(() => {
    if (!previewProspectus) return;
    return pushBackInterceptor(() => {
      setPreviewProspectus(null);
      return true;
    });
  }, [previewProspectus]);

  const toggleItem = (id: string) => {
    const next = checkedItems.includes(id)
      ? checkedItems.filter((x) => x !== id)
      : [...checkedItems, id];
    setCheckedItems(next);
    persistProgress(next);
  };

  const trackProspectusView = useCallback((id: number) => {
    apiFetch(`/api/public/prospectuses/${id}/track`, {method: 'POST'})
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok) {
          setProspectuses((prev) =>
            prev.map((item) =>
              item.id === id
                ? {...item, view_count: d.view_count, download_count: d.download_count}
                : item
            )
          );
        }
      })
      .catch(() => {});
  }, []);

  const handleSelectSchool = (nextSchoolId: string) => {
    setSelectedSchoolId(nextSchoolId);
    let nextProspId = selectedProspectusId;
    if (nextSchoolId) {
      const targetSchool = schools.find((s) => String(s.id) === nextSchoolId);
      const exactMatch = prospectuses.find(
        (p) => String(p.school_id) === nextSchoolId && p.status === 'Published'
      );
      if (exactMatch) {
        nextProspId = exactMatch.id;
      } else if (targetSchool) {
        const level = mapSchoolToEducationLevel(targetSchool);
        const levelMatch =
          prospectuses.find(
            (p) => !p.school_id && resolveEducationLevel(p) === level && p.status === 'Published'
          ) ||
          prospectuses.find((p) => resolveEducationLevel(p) === level && p.status === 'Published') ||
          prospectuses.find((p) => !p.school_id && p.status === 'Published');
        if (levelMatch) nextProspId = levelMatch.id;
      }
    } else {
      const national =
        prospectuses.find((p) => !p.school_id && p.status === 'Published') || prospectuses[0];
      if (national) nextProspId = national.id;
    }
    if (nextProspId) {
      setSelectedProspectusId(nextProspId);
      trackProspectusView(nextProspId);
    }
    persistProgress(checkedItems, boardingMode, nextSchoolId, schoolUseGroup, nextProspId);
  };

  const handleSelectProspectus = (id: number, openTab?: 'prospectuses' | 'checklist') => {
    setSelectedProspectusId(id);
    const chosen = prospectuses.find((p) => p.id === id);
    const nextSchoolId = chosen?.school_id ? String(chosen.school_id) : '';
    setSelectedSchoolId(nextSchoolId);
    setActiveItemCategory('All');
    trackProspectusView(id);
    persistProgress(checkedItems, boardingMode, nextSchoolId, schoolUseGroup, id);
    if (openTab) setSubTab(openTab);
  };

  const applyChecklistScenario = (preset: (typeof CHECKLIST_SCENARIO_PRESETS)[number]) => {
    const candidate =
      prospectuses.find(
        (p) =>
          p.status === 'Published' &&
          preset.tierMatch.includes(p.institution_tier || '')
      ) ||
      prospectuses.find(
        (p) =>
          p.status === 'Published' &&
          resolveEducationLevel(p) === preset.educationLevel
      ) ||
      activeProspectus;

    setBoardingMode(preset.defaultMode);
    setActiveItemCategory('All');
    if (candidate) {
      setSelectedProspectusId(candidate.id);
      const nextSchoolId = candidate.school_id ? String(candidate.school_id) : '';
      setSelectedSchoolId(nextSchoolId);
      trackProspectusView(candidate.id);
      persistProgress(checkedItems, preset.defaultMode, nextSchoolId, schoolUseGroup, candidate.id);
    } else {
      persistProgress(checkedItems, preset.defaultMode);
    }
  };

  const resetChecklistTicks = () => {
    const keysForCurrent = new Set(allChecklistIds);
    const next = checkedItems.filter((id) => !keysForCurrent.has(id));
    setCheckedItems(next);
    persistProgress(next);
  };

  const canRenderInlinePdf = (p: ProspectusRecord) => {
    if (Number(p.copyright_confirmed ?? 1) !== 1) return false;
    if (p.distribution_permission === 'Official Link Only') return false;
    const raw = (p.pdf_url || '').trim();
    if (raw.startsWith('/uploads/')) return true;
    return !raw && p.requirement_scope !== 'Official School Requirement';
  };

  const downloadChecklistPdf = async () => {
    if (!activeProspectus) return;
    const {jsPDF} = await import('jspdf');
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    let y = 18;

    const ensureSpace = (needed = 12) => {
      if (y + needed > 278) {
        doc.addPage();
        y = 18;
      }
    };

    const writeWrapped = (text: string, x: number, lineHeight = 5, fontSize = 9.5) => {
      doc.setFontSize(fontSize);
      const lines = doc.splitTextToSize(text, pageWidth - x - 14) as string[];
      for (const ln of lines) {
        ensureSpace(lineHeight + 2);
        doc.text(ln, x, y);
        y += lineHeight;
      }
    };

    doc.setFontSize(15);
    doc.setTextColor(11, 11, 96);
    doc.text('EduTrust Ghana — Personalised Admission Preparation Checklist', 14, y);
    y += 7;

    doc.setTextColor(21, 21, 21);
    writeWrapped(
      `Resource: ${activeProspectus.title} (${activeProspectus.academic_year}) · ${resolveEducationLevel(activeProspectus)}`,
      14,
      5,
      10
    );
    writeWrapped(
      `Institution: ${selectedSchoolObj?.name || activeProspectus.school_name || 'General Institutional Guidance'} | Mode: ${
        boardingMode === 'Boarding' ? 'Boarding / Residential' : 'Day / Non-Residential'
      } | Progress: ${completedCount}/${allChecklistIds.length} (${completionPct}%)`,
      14,
      5,
      9.5
    );
    writeWrapped(
      `Scope Notice: General recommended items are preparation guidance. Always verify official documents, uniform rules, and approved fees directly on your admission letter.`,
      14,
      4.8,
      8.5
    );
    y += 3;

    if (
      activeProspectus.admission_requirements ||
      activeProspectus.minimum_qualifications ||
      activeProspectus.required_subjects ||
      activeProspectus.application_deadline
    ) {
      ensureSpace(16);
      doc.setFontSize(11);
      doc.setTextColor(11, 11, 96);
      doc.text('Official Admission Summary', 14, y);
      y += 5.5;
      doc.setTextColor(40, 40, 46);
      if (activeProspectus.admission_requirements) {
        writeWrapped(`Admission Requirements: ${activeProspectus.admission_requirements}`, 14, 4.8, 9);
      }
      if (activeProspectus.minimum_qualifications) {
        writeWrapped(`Minimum Entry Qualifications: ${activeProspectus.minimum_qualifications}`, 14, 4.8, 9);
      }
      if (activeProspectus.required_subjects) {
        writeWrapped(`Required Subjects: ${activeProspectus.required_subjects}`, 14, 4.8, 9);
      }
      if (activeProspectus.application_deadline) {
        writeWrapped(`Application Timeline: ${activeProspectus.application_deadline}`, 14, 4.8, 9);
      }
      if (activeProspectus.official_portal_url) {
        writeWrapped(`Official Portal: ${activeProspectus.official_portal_url}`, 14, 4.8, 9);
      }
      y += 3;
    }

    const addChecklistGroup = (heading: string, rows: Array<{label: string; checked: boolean}>) => {
      if (rows.length === 0) return;
      ensureSpace(14);
      doc.setFontSize(11);
      doc.setTextColor(11, 11, 96);
      doc.text(heading, 14, y);
      y += 5.5;
      doc.setTextColor(21, 21, 21);
      for (const r of rows) {
        writeWrapped(`${r.checked ? '[x]' : '[ ]'} ${r.label}`, 16, 4.8, 9.2);
      }
      y += 3;
    };

    for (const grp of categorizedGroups) {
      const isDoc = grp.category === 'Academic documents' || grp.category === 'Personal documents';
      addChecklistGroup(
        `${grp.category} (${grp.scope})`,
        grp.items.map((i) => ({
          label: i,
          checked: checkedItems.includes(isDoc ? `doc:${i}` : `personal:${i}`),
        }))
      );
    }

    if (schoolUseGroupKeys.length > 0 && schoolUseItems.length > 0) {
      addChecklistGroup(
        `School-Use Items (${schoolUseGroup} — Select One Group Only)`,
        schoolUseItems.map((i) => ({label: i, checked: checkedItems.includes(`group:${schoolUseGroup}:${i}`)}))
      );
    }

    const fileSlug = (selectedSchoolObj?.name || activeProspectus.institution_tier || 'admission')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 40);
    void saveJsPdfDocument(doc, `edutrust-${fileSlug}-${boardingMode.toLowerCase()}-checklist.pdf`);
  };

  const handleShare = async () => {
    const summary = `EduTrust Ghana Admission Checklist (${completionPct}% ready${
      selectedSchoolObj ? ` for ${selectedSchoolObj.name}` : activeProspectus ? ` · ${activeProspectus.title}` : ''
    }) — ${window.location.href}`;
    const result = await shareContent({
      title: 'EduTrust Ghana Admission Checklist',
      text: summary,
      url: window.location.href,
    });
    if (result === 'clipboard') {
      setShareNote('Checklist summary copied to clipboard.');
      setTimeout(() => setShareNote(''), 2500);
    }
  };

  const deadlinesList = useMemo(() => {
    return prospectuses
      .filter((p) => p.status === 'Published' && (p.application_deadline || p.reporting_date))
      .slice(0, 6);
  }, [prospectuses]);

  const safePdfUrl = activeProspectus ? sanitizeExternalUrl(activeProspectus.pdf_url, false, true) : '';
  const safePortalUrl = activeProspectus ? sanitizeExternalUrl(activeProspectus.official_portal_url) : '';
  const safeSelectedSchoolWebsite = selectedSchoolObj ? sanitizeExternalUrl(selectedSchoolObj.website) : '';
  const safeActiveSchoolWebsite = activeProspectus?.school_website
    ? sanitizeExternalUrl(activeProspectus.school_website)
    : '';

  const hasFiltersActive =
    levelFilter !== 'All' || regionFilter !== 'All' || scopeFilter !== 'All' || searchQuery.trim() !== '';

  const filteredFeaturedInstitutions = useMemo(() => {
    if (levelFilter === 'All') return featuredInstitutions;
    return featuredInstitutions.filter((inst) => inst.education_level === levelFilter);
  }, [featuredInstitutions, levelFilter]);

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* HERO BANNER — EduTrust Deep Blue, Crisp White, Golden Yellow & Ghana Green */}
      <section className="relative overflow-hidden rounded-2xl border border-[#0B0B60] bg-gradient-to-br from-[#070B45] via-[#0B0B60] to-[#2B40B6] p-6 sm:p-8 text-white shadow-sm">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold uppercase tracking-wider text-[#F2D06B]">
              <span>EduTrust Ghana Admission &amp; Prospectus Centre</span>
              <span className="text-white/40">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" /> Official Sources &amp; Verified Guidance
              </span>
            </div>

            <h1
              className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight"
              style={{textWrap: 'balance'}}
            >
              Prepare Today. Start Your Educational Journey Tomorrow.
            </h1>

            <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-white/90">
              Access verified admission requirements, official school prospectuses, application timelines, and interactive preparation checklists across Ghana’s SHS, STEM, TVET, Technical Universities, and Tertiary institutions.
            </p>

            <div className="no-print flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => setSubTab('prospectuses')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-sm font-bold text-[#070B45] shadow-sm hover:bg-[#F2D06B] transition-colors cursor-pointer"
              >
                <FileText className="h-4 w-4" />
                <span>Browse Prospectuses &amp; Requirements</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('checklist')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-400/50 bg-[#15803D]/90 px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] transition-colors cursor-pointer"
              >
                <ClipboardList className="h-4 w-4" />
                <span>Preparation Checklist ({completionPct}%)</span>
              </button>
              {onNavigateSection && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('schools-all')}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
                >
                  <Building2 className="h-4 w-4 text-[#F2D06B]" />
                  <span>Explore Schools</span>
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 grid grid-cols-2 gap-3 rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
            <div className="space-y-0.5">
              <div className="font-mono text-2xl font-bold tabular-nums text-[#F2D06B]">
                {prospectuses.length}
              </div>
              <div className="text-xs text-white/85">Admission Guides &amp; Prospectuses</div>
            </div>
            <div className="space-y-0.5">
              <div className="font-mono text-2xl font-bold tabular-nums text-white">6</div>
              <div className="text-xs text-white/85">Educational Levels</div>
            </div>
            <div className="space-y-0.5">
              <div className="font-mono text-2xl font-bold tabular-nums text-emerald-300">
                {featuredInstitutions.length}
              </div>
              <div className="text-xs text-white/85">Featured Institutions</div>
            </div>
            <div className="space-y-0.5">
              <div className="font-mono text-2xl font-bold tabular-nums text-white">
                {completionPct}%
              </div>
              <div className="text-xs text-white/85">Your Checklist Readiness</div>
            </div>
            <div className="col-span-2 border-t border-white/15 pt-2.5 text-[11px] leading-snug text-white/80">
              General preparation items are clearly separated from verified institution rules. Confirm official dates and fees directly on your admission letter.
            </div>
          </div>
        </div>
      </section>

      {/* Primary Section Tabs */}
      <nav
        aria-label="Admission & Prospectus Centre sections"
        className="no-print flex flex-wrap gap-1.5 rounded-xl border border-[#E0E0E1] bg-white p-1.5"
      >
        {(
          [
            ['overview', 'Overview & Featured', GraduationCap],
            ['prospectuses', `Prospectus Library (${filteredProspectuses.length})`, FileText],
            ['checklist', `Preparation Checklist (${completedCount}/${allChecklistIds.length})`, ClipboardList],
            ['guidance', 'Admission Guidance & FAQs', HelpCircle],
          ] as ReadonlyArray<
            readonly ['overview' | 'prospectuses' | 'checklist' | 'guidance', string, LucideIcon]
          >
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

      {/* Global Search, 6 Educational Levels & Region Filter Strip */}
      <section className="no-print rounded-xl border border-[#E0E0E1] bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-[#0B0B60]">
              Filter by Educational Level, Region, or Keyword
            </h2>
            <p className="text-xs text-[#5A5A62]">
              Organised across Ghana’s 6 educational levels from SHS &amp; STEM to TVET and Tertiary universities.
            </p>
          </div>
          {hasFiltersActive && (
            <button
              type="button"
              onClick={() => {
                setLevelFilter('All');
                setRegionFilter('All');
                setScopeFilter('All');
                setSearchQuery('');
              }}
              className="text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
            >
              Reset All Filters
            </button>
          )}
        </div>

        {/* 6 Educational Levels Selector */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setLevelFilter('All')}
            className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
              levelFilter === 'All'
                ? 'border-[#0B0B60] bg-[#0B0B60] text-white'
                : 'border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6]'
            }`}
          >
            All 6 Levels ({prospectuses.filter((p) => p.status === 'Published').length})
          </button>
          {ADMISSION_EDUCATION_LEVELS.map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setLevelFilter(lvl)}
              className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                levelFilter === lvl
                  ? 'border-[#2B40B6] bg-[#2B40B6] text-white'
                  : 'border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6]'
              }`}
            >
              {lvl} ({levelCounts[lvl] ?? 0})
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-6">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#5A5A62]" />
            <input
              type="search"
              aria-label="Search institution, prospectus, qualification, or subject"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search school, qualification (e.g. BECE, WASSCE, CTVET), subject, or portal..."
              className="min-h-[42px] w-full rounded-lg border border-[#E0E0E1] bg-white py-2 pl-9 pr-3 text-xs sm:text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by region"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="min-h-[42px] lg:col-span-3 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs sm:text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
          >
            <option value="All">All Regions ({availableRegions.length})</option>
            {availableRegions.map((reg) => (
              <option key={reg} value={reg}>
                {reg}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by requirement scope"
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value)}
            className="min-h-[42px] lg:col-span-3 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs sm:text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
          >
            <option value="All">All Verification Scopes</option>
            <option value="General Recommended Guidance">General Recommended Guidance</option>
            <option value="Official School Requirement">Official School Requirement</option>
          </select>
        </div>
      </section>

      <AdBanner placement="Admission Prospectus" onNavigateSection={onNavigateSection} />

      {shareNote && (
        <div className="rounded-xl border border-[#2B40B6]/30 bg-[#F5F7FB] p-3 text-xs font-semibold text-[#0B0B60]">
          {shareNote}
        </div>
      )}

      {/* ========================================================================
          TAB 1: OVERVIEW (Deadlines, Quick Guides, Featured Institutions)
         ======================================================================== */}
      {subTab === 'overview' && (
        <div className="space-y-8">
          {/* Quick Educational Level Directory Summary */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {ADMISSION_EDUCATION_LEVELS.map((lvl) => {
              const count = levelCounts[lvl] ?? 0;
              const sample = prospectuses.find(
                (p) => p.status === 'Published' && resolveEducationLevel(p) === lvl
              );
              return (
                <div
                  key={lvl}
                  className="flex flex-col justify-between rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3 hover:border-[#2B40B6] transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#2B40B6]">{lvl}</span>
                      <span className="font-mono font-bold text-[#15803D] tabular-nums">
                        {count} Guide{count === 1 ? '' : 's'}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-[#151515]">
                      {sample?.title || `${lvl} Admission Guidance`}
                    </h3>
                    <p className="text-xs leading-relaxed text-[#424248] line-clamp-3">
                      {sample?.minimum_qualifications ||
                        sample?.admission_requirements ||
                        'Browse official admission steps, required documentation, and preparation checklists for this educational level.'}
                    </p>
                  </div>
                  <div className="flex items-center justify-between border-t border-[#E0E0E1] pt-3 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setLevelFilter(lvl);
                        if (sample) handleSelectProspectus(sample.id, 'prospectuses');
                        else setSubTab('prospectuses');
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-[#2B40B6] hover:text-[#070B45] cursor-pointer"
                    >
                      <span>Open Level Guides</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    {sample && (
                      <button
                        type="button"
                        onClick={() => handleSelectProspectus(sample.id, 'checklist')}
                        className="font-medium text-[#424248] hover:text-[#0B0B60] cursor-pointer"
                      >
                        Checklist
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </section>

          {/* Important Admission Deadlines & Reporting Windows */}
          <section className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                  <CalendarClock className="h-4 w-4 text-[#D4AF37]" /> Important Admission Timelines
                </div>
                <h2 className="mt-0.5 font-display text-lg font-bold text-[#151515]">
                  Published Application Windows &amp; Reporting Guidance
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('prospectuses')}
                className="text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
              >
                View Full Admission Details
              </button>
            </div>

            {loading ? (
              <p className="text-xs text-[#5A5A62]">Loading admission windows...</p>
            ) : deadlinesList.length === 0 ? (
              <p className="text-xs text-[#5A5A62]">
                Check each institution’s official portal for current-cycle admission release dates.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {deadlinesList.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectProspectus(p.id, 'prospectuses')}
                    className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 text-left space-y-2 hover:border-[#2B40B6] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#2B40B6]">
                      <span>{resolveEducationLevel(p)}</span>
                      <span className="font-mono text-[#5A5A62]">{p.academic_year}</span>
                    </div>
                    <div className="font-display text-sm font-bold text-[#151515] line-clamp-2">
                      {p.title}
                    </div>
                    {p.application_deadline && (
                      <div className="text-xs text-[#424248]">
                        <strong className="text-[#0B0B60]">Window:</strong> {p.application_deadline}
                      </div>
                    )}
                    {p.reporting_date && (
                      <div className="text-[11px] text-[#5A5A62]">
                        <strong>Reporting:</strong> {p.reporting_date}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Featured Institutions Across Educational Levels */}
          <section className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#15803D]">
                  <Award className="h-4 w-4 text-[#D4AF37]" /> Verified Featured Institutions
                </div>
                <h2 className="mt-0.5 font-display text-lg font-bold text-[#151515]">
                  Featured Schools, Technical Institutes &amp; Universities ({filteredFeaturedInstitutions.length})
                </h2>
              </div>
              {onNavigateSection && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('schools-all')}
                  className="text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                >
                  Open Full School Directory
                </button>
              )}
            </div>

            {filteredFeaturedInstitutions.length === 0 ? (
              <p className="text-xs text-[#5A5A62]">
                No featured institutions match the selected educational level filter. Reset filters above to view all featured institutions.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredFeaturedInstitutions.map((inst) => {
                  const safeLogo = sanitizeExternalUrl(inst.logo_url, true);
                  const safeSite = sanitizeExternalUrl(inst.website);
                  return (
                    <article
                      key={inst.id}
                      className="flex flex-col justify-between rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-3 hover:border-[#2B40B6] transition-colors"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start gap-3">
                          {safeLogo ? (
                            <img
                              src={safeLogo}
                              alt={`${inst.name} emblem`}
                              className="h-11 w-11 rounded-lg border border-[#E0E0E1] object-cover shrink-0 bg-[#F5F7FB]"
                            />
                          ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#0B0B60] font-display text-sm font-bold text-[#F2D06B]">
                              {inst.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-[#2B40B6] truncate">
                              {inst.education_level}
                            </div>
                            <h3 className="font-display text-sm font-bold text-[#151515] leading-snug">
                              {inst.name}
                            </h3>
                            <div className="mt-0.5 text-[11px] text-[#5A5A62]">
                              {inst.region} · {inst.verification_status}
                            </div>
                          </div>
                        </div>

                        {inst.admission_requirements && (
                          <p className="text-xs text-[#424248] leading-relaxed line-clamp-2">
                            {inst.admission_requirements}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E0E0E1] pt-2.5 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectSchool(String(inst.id));
                            setSubTab('prospectuses');
                          }}
                          className="font-semibold text-[#2B40B6] hover:text-[#070B45] cursor-pointer"
                        >
                          {inst.prospectus_count > 0
                            ? `View Prospectus (${inst.prospectus_count})`
                            : 'View Level Guide'}
                        </button>
                        {safeSite && (
                          <a
                            href={safeSite}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#424248] hover:text-[#2B40B6]"
                          >
                            <ExternalLink className="h-3 w-3" /> Official Portal
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ========================================================================
          TAB 2: PROSPECTUS LIBRARY & OFFICIAL ADMISSION REQUIREMENTS
         ======================================================================== */}
      {subTab === 'prospectuses' && (
        <div className="space-y-6">
          {/* Prospectus Cards Grid */}
          <section className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[#151515]">
                  Published Prospectuses &amp; Admission Guides ({filteredProspectuses.length})
                </h2>
                <p className="text-xs text-[#5A5A62]">
                  Select any guide to inspect entry requirements, download or preview the prospectus PDF, or build a preparation checklist.
                </p>
              </div>
            </div>

            {loading ? (
              <p className="text-xs text-[#5A5A62]">Loading prospectus records...</p>
            ) : filteredProspectuses.length === 0 ? (
              <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-6 text-center text-xs text-[#5A5A62]">
                No prospectuses matched your current filters. Reset filters above to view all available guides.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredProspectuses.map((p) => {
                  const isSelected = activeProspectus?.id === p.id;
                  const inlineReady = canRenderInlinePdf(p);
                  const safeExtPdf = sanitizeExternalUrl(p.pdf_url, false, true);
                  const safePPortal = sanitizeExternalUrl(p.official_portal_url);
                  return (
                    <article
                      key={p.id}
                      className={`flex flex-col justify-between rounded-xl border p-4 space-y-3 transition-colors ${
                        isSelected
                          ? 'border-[#2B40B6] bg-[#F5F7FB]'
                          : 'border-[#E0E0E1] bg-white hover:border-[#2B40B6]'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-semibold">
                          <span className="text-[#2B40B6]">{resolveEducationLevel(p)}</span>
                          <span
                            className={
                              p.status === 'Archived'
                                ? 'text-amber-700'
                                : p.is_featured === 1
                                  ? 'text-[#15803D]'
                                  : 'text-[#5A5A62]'
                            }
                          >
                            {p.status === 'Archived'
                              ? 'Archived'
                              : p.is_featured === 1
                                ? 'Featured'
                                : p.requirement_scope === 'Official School Requirement'
                                  ? 'Official Doc'
                                  : 'National Guide'}
                          </span>
                        </div>

                        <h3 className="font-display text-base font-bold text-[#151515] leading-snug">
                          {p.title}
                        </h3>

                        <div className="text-[11px] text-[#5A5A62]">
                          {p.school_name || 'National Guidance'} · {p.school_region || p.region || 'All Regions'} ·{' '}
                          {p.academic_year}
                          {(p.updated_at || p.published_at) && (
                            <> · {p.updated_at ? `Updated ${String(p.updated_at).slice(0, 10)}` : `Published ${String(p.published_at).slice(0, 10)}`}</>
                          )}
                        </div>

                        {p.minimum_qualifications && (
                          <p className="text-xs text-[#424248] leading-relaxed line-clamp-2">
                            <strong className="text-[#151515]">Entry:</strong> {p.minimum_qualifications}
                          </p>
                        )}
                        {p.application_deadline && (
                          <p className="text-[11px] text-[#0B0B60]">
                            <strong>Timeline:</strong> {p.application_deadline}
                          </p>
                        )}
                      </div>

                      <div className="space-y-2 border-t border-[#E0E0E1] pt-3">
                        <div className="flex items-center justify-between text-[11px] text-[#5A5A62] font-mono tabular-nums">
                          <span>Views: {p.view_count ?? 0}</span>
                          <span>Downloads: {p.download_count ?? 0}</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleSelectProspectus(p.id)}
                            className="flex-1 min-h-[38px] rounded-lg bg-[#0B0B60] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2B40B6] cursor-pointer"
                          >
                            {isSelected ? 'Selected Details Below' : 'Inspect Requirements'}
                          </button>
                          {inlineReady ? (
                            <button
                              type="button"
                              onClick={() => {
                                trackProspectusView(p.id);
                                setPreviewProspectus(p);
                              }}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#2B40B6] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" /> Preview
                            </button>
                          ) : (safeExtPdf || safePPortal) ? (
                            <a
                              href={safeExtPdf || safePPortal || undefined}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => trackProspectusView(p.id)}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#2B40B6] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white"
                            >
                              <ExternalLink className="h-3.5 w-3.5" /> Portal
                            </a>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Active Prospectus Detailed Admission Requirements View */}
          {activeProspectus && (
            <section className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-5">
              {activeProspectus.status === 'Archived' && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    <strong>Archived Academic Cycle ({activeProspectus.academic_year}):</strong> Confirm the latest official school instructions directly before reporting or purchasing items.
                  </span>
                </div>
              )}

              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between border-b border-[#E0E0E1] pb-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-[#2B40B6]">
                      {resolveEducationLevel(activeProspectus)}
                    </span>
                    <span className="text-[#5A5A62]">·</span>
                    <span
                      className={`font-semibold ${
                        activeProspectus.requirement_scope === 'Official School Requirement'
                          ? 'text-[#15803D]'
                          : 'text-[#424248]'
                      }`}
                    >
                      {activeProspectus.requirement_scope || 'General Recommended Guidance'}
                    </span>
                    <span className="text-[#5A5A62]">·</span>
                    <span className="text-[#5A5A62]">
                      {activeProspectus.academic_year} ({activeProspectus.version_label})
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-bold text-[#151515]">
                    {activeProspectus.title}
                  </h2>
                  <p className="text-xs text-[#5A5A62]">
                    {activeProspectus.school_name || 'National Guidance Resource'} ·{' '}
                    {activeProspectus.school_region || activeProspectus.region || 'All 16 Regions'} · Distribution:{' '}
                    {activeProspectus.distribution_permission || 'Authorised Download'}
                    {activeProspectus.published_at && ` · Published: ${String(activeProspectus.published_at).slice(0, 10)}`}
                    {activeProspectus.updated_at && ` · Updated: ${String(activeProspectus.updated_at).slice(0, 10)}`}
                  </p>
                </div>

                <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
                  {canRenderInlinePdf(activeProspectus) && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          trackProspectusView(activeProspectus.id);
                          setPreviewProspectus(activeProspectus);
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0B0B60] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6] cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Preview Prospectus PDF
                      </button>
                      <a
                        href={apiUrl(`/api/public/prospectuses/${activeProspectus.id}/file?disposition=attachment`)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-3.5 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white"
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        Download PDF
                      </a>
                    </>
                  )}
                  {!canRenderInlinePdf(activeProspectus) && safePdfUrl && (
                    <a
                      href={apiUrl(safePdfUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0B0B60] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6]"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      Open Official Prospectus PDF
                    </a>
                  )}
                  {safePortalUrl && (
                    <a
                      href={safePortalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Official Admissions Portal
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setSubTab('checklist')}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#070B45] hover:bg-[#F2D06B] cursor-pointer"
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    Open Checklist
                  </button>
                </div>
              </div>

              {/* 8 Admission Requirements & Verified Details Grid */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs leading-relaxed text-[#424248]">
                {activeProspectus.admission_requirements && (
                  <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 font-semibold text-[#0B0B60]">
                      <ShieldCheck className="h-4 w-4 text-[#2B40B6]" />
                      1. Admission Requirements
                    </div>
                    <p>{activeProspectus.admission_requirements}</p>
                  </div>
                )}

                {activeProspectus.minimum_qualifications && (
                  <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 font-semibold text-[#0B0B60]">
                      <GraduationCap className="h-4 w-4 text-[#2B40B6]" />
                      2. Minimum Entry Qualifications
                    </div>
                    <p>{activeProspectus.minimum_qualifications}</p>
                  </div>
                )}

                {activeProspectus.required_subjects && (
                  <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 font-semibold text-[#0B0B60]">
                      <BookOpen className="h-4 w-4 text-[#2B40B6]" />
                      3. Required Subjects
                    </div>
                    <p>{activeProspectus.required_subjects}</p>
                  </div>
                )}

                {activeProspectus.application_procedure && (
                  <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 font-semibold text-[#0B0B60]">
                      <ClipboardList className="h-4 w-4 text-[#2B40B6]" />
                      4. Application &amp; Enrolment Procedures
                    </div>
                    <p>{activeProspectus.application_procedure}</p>
                  </div>
                )}

                <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 font-semibold text-[#0B0B60]">
                    <CalendarClock className="h-4 w-4 text-[#2B40B6]" />
                    5. Deadlines, Reporting &amp; Orientation
                  </div>
                  {activeProspectus.application_deadline && (
                    <p>
                      <strong className="text-[#151515]">Application Deadline / Window: </strong>
                      {activeProspectus.application_deadline}
                    </p>
                  )}
                  {activeProspectus.reporting_date && (
                    <p>
                      <strong className="text-[#151515]">Reporting Date / Window: </strong>
                      {activeProspectus.reporting_date}
                    </p>
                  )}
                  {activeProspectus.orientation_info && (
                    <p>
                      <strong className="text-[#151515]">Orientation Information: </strong>
                      {activeProspectus.orientation_info}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 font-semibold text-[#0B0B60]">
                    <FileCheck2 className="h-4 w-4 text-[#15803D]" />
                    6. Required Documents &amp; Uniform / Fee Notice
                  </div>
                  {activeProspectus.documents && activeProspectus.documents.length > 0 && (
                    <p>
                      <strong className="text-[#151515]">Key Documents: </strong>
                      {activeProspectus.documents.join(' · ')}
                    </p>
                  )}
                  {activeProspectus.uniform_notes && (
                    <p>
                      <strong className="text-[#151515]">Dress / Uniform Guidance: </strong>
                      {activeProspectus.uniform_notes}
                    </p>
                  )}
                  {activeProspectus.fees_summary && (
                    <p>
                      <strong className="text-[#151515]">Fee Notice: </strong>
                      {activeProspectus.fees_summary}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-1.5 md:col-span-2">
                  <div className="inline-flex items-center gap-1.5 font-semibold text-[#0B0B60]">
                    <Phone className="h-4 w-4 text-[#2B40B6]" />
                    7. Contact Information, Official Portal &amp; Verified Source Attribution
                  </div>
                  {activeProspectus.contact_info && <p>{activeProspectus.contact_info}</p>}
                  <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px] text-[#424248]">
                    {activeProspectus.school_phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3 w-3 text-[#2B40B6]" /> {activeProspectus.school_phone}
                      </span>
                    )}
                    {activeProspectus.school_email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3 w-3 text-[#2B40B6]" /> {activeProspectus.school_email}
                      </span>
                    )}
                    {activeProspectus.school_address && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-[#2B40B6]" /> {activeProspectus.school_address}
                      </span>
                    )}
                    {safeActiveSchoolWebsite && (
                      <a
                        href={safeActiveSchoolWebsite}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#2B40B6] hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" /> Institution Website
                      </a>
                    )}
                    {activeProspectus.source_attribution && (
                      <span>
                        <strong>Source Attribution:</strong> {activeProspectus.source_attribution}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ========================================================================
          TAB 3: INTERACTIVE PREPARATION CHECKLIST (7 CATEGORIES + ACCOUNT SYNC)
         ======================================================================== */}
      {subTab === 'checklist' && (
        <div className="space-y-6">
          {/* Quick Scenario Switcher (5 Core Admission Checklists) */}
          <section className="no-print rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-[#151515]">
                  Personalised Admission &amp; Preparation Checklist
                </h2>
                <p className="text-xs text-[#5A5A62]">
                  {user ? (
                    <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                      <Lock className="h-3 w-3" /> Progress synced automatically to your signed-in student account.
                    </span>
                  ) : (
                    <span>
                      Progress saves automatically to this browser session. Sign in anytime to sync across devices.
                    </span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {checklistSyncStatus === 'saved' && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D]">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Saved
                  </span>
                )}
                <button
                  type="button"
                  onClick={downloadChecklistPdf}
                  disabled={!activeProspectus}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] disabled:opacity-50 cursor-pointer"
                >
                  <FileDown className="h-4 w-4" /> Download Checklist PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-medium text-[#151515] hover:bg-[#F5F7FB] cursor-pointer"
                >
                  <Printer className="h-4 w-4" /> Print
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-medium text-[#151515] hover:bg-[#F5F7FB] cursor-pointer"
                >
                  <Share2 className="h-4 w-4" /> Share
                </button>
              </div>
            </div>

            {/* 5 Preset Scenarios */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {CHECKLIST_SCENARIO_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyChecklistScenario(preset)}
                  className="rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-3 text-left text-xs hover:border-[#2B40B6] transition-colors cursor-pointer"
                >
                  <div className="font-semibold text-[#0B0B60]">{preset.label}</div>
                  <div className="mt-0.5 text-[11px] text-[#5A5A62] line-clamp-2">{preset.subtitle}</div>
                </button>
              ))}
            </div>

            {/* Target School, Residence Mode, Prospectus Selector & Progress */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12 items-end border-t border-[#E0E0E1] pt-4">
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#151515]">Residence Status</label>
                <div className="mt-1.5 inline-flex w-full rounded-lg bg-[#E0E0E1] p-1">
                  {(['Boarding', 'Day'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setBoardingMode(m);
                        persistProgress(checkedItems, m, selectedSchoolId, schoolUseGroup);
                      }}
                      className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        boardingMode === m ? 'bg-[#2B40B6] text-white shadow-sm' : 'text-[#151515] hover:bg-white/60'
                      }`}
                    >
                      {m === 'Boarding' ? 'Boarding / Hostel' : 'Day / Non-Res.'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#151515]">
                  Target Institution ({filteredSchools.length})
                </label>
                <select
                  aria-label="Select target institution"
                  value={selectedSchoolId}
                  onChange={(e) => handleSelectSchool(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="">General / National Tier Guidance</option>
                  {filteredSchools.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name} ({s.region})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#151515]">
                  Prospectus / Guide ({filteredProspectuses.length})
                </label>
                <select
                  aria-label="Select prospectus version"
                  value={activeProspectus?.id ? String(activeProspectus.id) : ''}
                  onChange={(e) => handleSelectProspectus(Number(e.target.value))}
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  {filteredProspectuses.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      [{p.institution_tier || 'SHS'}] {p.title} ({p.academic_year})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <div className="flex items-center justify-between text-xs font-medium text-[#151515]">
                  <span>Checklist Readiness</span>
                  <span className="font-mono font-bold text-[#2B40B6] tabular-nums">
                    {completedCount}/{allChecklistIds.length} ({completionPct}%)
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#E0E0E1]">
                  <div
                    className="h-full bg-gradient-to-r from-[#0B0B60] via-[#2B40B6] to-[#15803D] transition-all duration-200"
                    style={{width: `${completionPct}%`}}
                  />
                </div>
              </div>
            </div>

            {selectedSchoolObj && (
              <div
                className={`rounded-lg border p-3.5 text-xs leading-relaxed ${
                  hasSchoolSpecificProspectus
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                    : 'border-[#2B40B6]/25 bg-[#F5F7FB] text-[#151515]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2B40B6]" />
                    <div>
                      <strong>
                        {selectedSchoolObj.name} ({selectedSchoolObj.region} · {selectedSchoolObj.institution_category}):{' '}
                      </strong>
                      {hasSchoolSpecificProspectus ? (
                        <span>
                          Displaying institution-specific prospectus items for this school.
                        </span>
                      ) : (
                        <span>
                          No school-specific prospectus PDF has been uploaded for {selectedSchoolObj.name} yet. Displaying verified{' '}
                          <strong>{mapSchoolToEducationLevel(selectedSchoolObj)}</strong> preparation guidance—confirm exact institutional requirements directly with the school.
                        </span>
                      )}
                    </div>
                  </div>
                  {safeSelectedSchoolWebsite && (
                    <a
                      href={safeSelectedSchoolWebsite}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-[#2B40B6] bg-white px-2.5 py-1 font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white shrink-0"
                    >
                      <ExternalLink className="h-3 w-3" /> School Website
                    </a>
                  )}
                </div>
              </div>
            )}
          </section>

          {!activeProspectus ? (
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-8 text-center text-sm text-[#5A5A62]">
              No prospectuses match the active filters. Reset filters to load preparation checklists.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left 7 Cols: 7 Categorised Preparation Checklists */}
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-5 lg:col-span-8">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#151515]">
                      {boardingMode === 'Boarding' ? 'Boarding / Residential' : 'Day / Non-Residential'} Checklist ·{' '}
                      {activeProspectus.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#5A5A62]">
                      Organised across the 7 preparation categories. General recommended items are clearly marked vs. official admission requirements.
                    </p>
                  </div>
                  {completedCount > 0 && (
                    <button
                      type="button"
                      onClick={resetChecklistTicks}
                      className="no-print inline-flex items-center gap-1 self-start rounded-lg border border-[#E0E0E1] px-3 py-1.5 text-xs font-medium text-[#424248] hover:bg-[#F5F7FB] cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reset Ticks
                    </button>
                  )}
                </div>

                {/* 7 Category Filter Bar */}
                {categorizedGroups.length > 1 && (
                  <div className="no-print flex flex-wrap gap-1.5 border-b border-[#E0E0E1] pb-3">
                    <button
                      type="button"
                      onClick={() => setActiveItemCategory('All')}
                      className={`rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                        activeItemCategory === 'All'
                          ? 'border-[#0B0B60] bg-[#0B0B60] text-white'
                          : 'border-[#E0E0E1] bg-white text-[#151515] hover:border-[#2B40B6]'
                      }`}
                    >
                      All Categories ({categorizedGroups.length})
                    </button>
                    {categorizedGroups.map((grp) => (
                      <button
                        key={grp.category}
                        type="button"
                        onClick={() => setActiveItemCategory(grp.category)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                          activeItemCategory === grp.category
                            ? 'border-[#2B40B6] bg-[#2B40B6] text-white'
                            : 'border-[#E0E0E1] bg-[#F5F7FB] text-[#151515] hover:border-[#2B40B6]'
                        }`}
                      >
                        {grp.category}
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-6">
                  {visibleCategorizedGroups.map((grp) => {
                    const Icon = getPreparationCategoryIcon(grp.category);
                    const isDocGroup =
                      grp.category === 'Academic documents' || grp.category === 'Personal documents';
                    const doneInGrp = grp.items.filter((i) =>
                      checkedItems.includes(isDocGroup ? `doc:${i}` : `personal:${i}`)
                    ).length;

                    return (
                      <div key={grp.category} className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-2">
                            <Icon className="h-4 w-4 text-[#2B40B6]" />
                            <h4 className="font-display text-sm font-bold text-[#151515]">{grp.category}</h4>
                            <span
                              className={`text-[11px] font-semibold ${
                                grp.scope === 'Official Requirement'
                                  ? 'text-[#15803D]'
                                  : 'text-[#5A5A62]'
                              }`}
                            >
                              · {grp.scope}
                            </span>
                          </div>
                          <span className="font-mono text-xs text-[#5A5A62] tabular-nums">
                            {doneInGrp}/{grp.items.length}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {grp.items.map((item) => {
                            const key = isDocGroup ? `doc:${item}` : `personal:${item}`;
                            const checked = checkedItems.includes(key);
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => toggleItem(key)}
                                className={`flex min-h-[44px] items-start gap-2.5 rounded-lg border p-3 text-left text-xs sm:text-sm transition-colors cursor-pointer ${
                                  checked
                                    ? 'border-[#2B40B6]/40 bg-[#F5F7FB] text-[#151515]'
                                    : 'border-[#E0E0E1] bg-white text-[#424248] hover:bg-[#F5F7FB]'
                                }`}
                              >
                                {checked ? (
                                  <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#2B40B6]" />
                                ) : (
                                  <Square className="mt-0.5 h-4 w-4 shrink-0 text-[#5A5A62]" />
                                )}
                                <span className={checked ? 'line-through text-[#5A5A62]' : ''}>{item}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right 4 Cols: School-Use Group & Rules Notes */}
              <div className="space-y-6 lg:col-span-4">
                {schoolUseGroupKeys.length > 0 && (
                  <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-[#151515]">
                        School-Use Items (Select One Group)
                      </h3>
                      <span className="text-[11px] font-semibold text-[#5A5A62]">General Recommended</span>
                    </div>
                    <p className="text-xs text-[#5A5A62] leading-relaxed">
                      Students only bring their assigned group (Group 1, 2, or 3)—never buy all three unless your official placement letter specifies otherwise.
                    </p>

                    <div className="inline-flex w-full rounded-lg bg-[#E0E0E1] p-1">
                      {(['Group 1', 'Group 2', 'Group 3'] as const).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => {
                            setSchoolUseGroup(g);
                            persistProgress(checkedItems, boardingMode, selectedSchoolId, g);
                          }}
                          className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            schoolUseGroup === g ? 'bg-[#2B40B6] text-white shadow-sm' : 'text-[#151515] hover:bg-white/60'
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-2">
                      {schoolUseItems.map((item) => {
                        const key = `group:${schoolUseGroup}:${item}`;
                        const checked = checkedItems.includes(key);
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => toggleItem(key)}
                            className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-lg border p-3 text-left text-xs transition-colors cursor-pointer ${
                              checked
                                ? 'border-[#2B40B6]/40 bg-[#F5F7FB] text-[#151515]'
                                : 'border-[#E0E0E1] bg-white text-[#424248] hover:bg-[#F5F7FB]'
                            }`}
                          >
                            {checked ? (
                              <CheckSquare className="h-4 w-4 shrink-0 text-[#2B40B6]" />
                            ) : (
                              <Square className="h-4 w-4 shrink-0 text-[#5A5A62]" />
                            )}
                            <span className={checked ? 'line-through text-[#5A5A62]' : ''}>{item}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeProspectus.rules_notes && (
                  <div className="rounded-xl border border-[#2B40B6]/20 bg-[#F5F7FB] p-4 text-xs leading-relaxed text-[#424248]">
                    <div className="inline-flex items-center gap-1.5 font-semibold text-[#0B0B60] mb-1">
                      <Backpack className="h-4 w-4" /> Preparation &amp; Reporting Note
                    </div>
                    <p>{activeProspectus.rules_notes}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================
          TAB 4: ADMISSION GUIDANCE & FAQS
         ======================================================================== */}
      {subTab === 'guidance' && (
        <section className="rounded-xl border border-[#E0E0E1] bg-white p-5 sm:p-6 space-y-5">
          <div>
            <div className="flex items-center gap-2">
              <HelpCircle className="h-5 w-5 shrink-0 text-[#2B40B6]" />
              <h2 className="font-display text-xl font-bold text-[#151515]">
                Admission Guidance &amp; Frequently Asked Questions
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#5A5A62]">
              Essential preparation advice and verification standards for students and parents transitioning across Ghanaian educational levels.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs leading-relaxed text-[#424248]">
            <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-1.5">
              <div className="font-semibold text-[#0B0B60]">1. General Recommended Guidance vs. Official Requirements</div>
              <p>
                General checklists (clothing, toiletries, bedding, and academic stationery) help families budget early. However, exact uniform colours, hall rules, clinical scrubs, and official fees must always be confirmed on your placement or admission letter.
              </p>
            </div>
            <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-1.5">
              <div className="font-semibold text-[#0B0B60]">2. Copyright &amp; Official Portal Verification</div>
              <p>
                EduTrust Ghana respects institutional copyright and never fabricates cut-off points or unverified documents. Only authorised uploads or EduTrust’s own general guidance summaries are downloadable directly; otherwise we link straight to each institution’s official portal.
              </p>
            </div>
            <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-1.5">
              <div className="font-semibold text-[#0B0B60]">3. SHS, STEM &amp; TVET Reporting Documentation</div>
              <p>
                Keep printed copies of your CSSPS Placement Slip, Enrolment Form, BECE Statement of Results, Birth Certificate or Ghana Card, active NHIS card, and passport photographs ready ahead of reporting day.
              </p>
            </div>
            <div className="rounded-xl border border-[#E0E0E1] bg-[#F5F7FB] p-4 space-y-1.5">
              <div className="font-semibold text-[#0B0B60]">4. Tertiary E-Vouchers &amp; Safe Applications</div>
              <p>
                Purchase University, Technical University, College of Education, and Nursing &amp; Midwifery admission e-vouchers solely through authorised banks, Ghana Post, or official USSD shortcodes listed on the institution’s portal.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* INLINE PDF PREVIEW MODAL */}
      {previewProspectus && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:p-6">
          <div className="flex h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#E0E0E1] bg-white shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E0E0E1] bg-[#070B45] px-5 py-3.5 text-white">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#F2D06B]">
                  {resolveEducationLevel(previewProspectus)} · {previewProspectus.academic_year}
                </div>
                <h3 className="font-display text-base font-bold truncate">{previewProspectus.title}</h3>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={apiUrl(`/api/public/prospectuses/${previewProspectus.id}/file?disposition=inline&track=1`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (isNativePlatform()) {
                      e.preventDefault();
                      void openExternalUrl(
                        apiUrl(`/api/public/prospectuses/${previewProspectus.id}/file?disposition=inline&track=1`)
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Open Full PDF
                </a>
                <a
                  href={apiUrl(`/api/public/prospectuses/${previewProspectus.id}/file?disposition=attachment`)}
                  onClick={(e) => {
                    if (isNativePlatform()) {
                      e.preventDefault();
                      void downloadPublicFile(
                        apiUrl(`/api/public/prospectuses/${previewProspectus.id}/file?disposition=attachment`),
                        `${previewProspectus.title || 'prospectus'}.pdf`
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-xs font-bold text-[#070B45] hover:bg-[#F2D06B]"
                >
                  <FileDown className="h-3.5 w-3.5" /> Download PDF
                </a>
                <button
                  type="button"
                  aria-label="Close prospectus preview"
                  onClick={() => setPreviewProspectus(null)}
                  className="rounded-lg border border-white/25 p-1.5 text-white hover:bg-white/15 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe
              title={`Preview of ${previewProspectus.title}`}
              src={apiUrl(`/api/public/prospectuses/${previewProspectus.id}/file?disposition=inline&track=1`)}
              className="flex-1 w-full bg-[#F5F7FB]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
