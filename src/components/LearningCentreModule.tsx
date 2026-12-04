import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Award,
  Bookmark,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileDown,
  FileText,
  FlaskConical,
  Globe,
  GraduationCap,
  Languages,
  Lightbulb,
  Microscope,
  PlayCircle,
  RotateCcw,
  Search,
  ShieldCheck,
  Sigma,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Upload,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  LEARNING_CATEGORIES,
  LEARNING_LEVELS,
  LEARNING_SUBJECTS,
  type AuthUser,
  type LearningResource,
} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {apiFetch, apiUrl} from '../utils/apiConfig';
import {
  downloadPublicFile,
  isNativePlatform,
  openExternalUrl,
  pushBackInterceptor,
} from '../utils/nativeBridge';
import {AdBanner} from './AdBanner';

const SAVED_LEARNING_KEY = 'edutrust_saved_learning_v1';
const RECENT_LEARNING_KEY = 'edutrust_recent_learning_v1';

interface LearningCentreModuleProps {
  user?: AuthUser | null;
  onNavigateSection?: (section: string) => void;
}

interface DashboardCollections {
  totalPublished: number;
  categoryCounts: Record<string, number>;
  featured: LearningResource[];
  recent: LearningResource[];
  popular: LearningResource[];
}

type ModalTab = 'main' | 'answer_guide';
type PreviewMode = 'pdf' | 'reader';

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  'Study Notes': BookOpen,
  'Past Questions': FileCheck2,
  'Educational Videos': PlayCircle,
  'Online Learning Resources': Globe,
  'STEM Learning': Microscope,
  'ICT & Digital Skills': Cpu,
  Mathematics: Sigma,
  Science: FlaskConical,
  'English Language': Languages,
  'Study Techniques': Lightbulb,
  'Examination Preparation': Award,
};

function formatFileSize(bytes?: number): string | null {
  const b = Number(bytes || 0);
  if (!Number.isFinite(b) || b <= 0) return null;
  if (b < 1024) return `${b} B`;
  const kb = b / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatDateAdded(raw?: string): string {
  if (!raw) return 'Date unavailable';
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T') + (raw.endsWith('Z') ? '' : 'Z');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatResourceTypeLabel(type: LearningResource['resource_type']): string {
  switch (type) {
    case 'PDF':
      return 'PDF';
    case 'Video Link':
      return 'Video';
    case 'Article':
      return 'Article';
    case 'External Resource':
      return 'External Link';
    default:
      return type;
  }
}

function getResourceTypeIcon(type: LearningResource['resource_type']): LucideIcon {
  switch (type) {
    case 'PDF':
      return FileText;
    case 'Video Link':
      return PlayCircle;
    case 'Article':
      return BookOpen;
    case 'External Resource':
      return ExternalLink;
    default:
      return FileText;
  }
}

export const LearningCentreModule: React.FC<LearningCentreModuleProps> = ({
  user = null,
  onNavigateSection,
}) => {
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [dashboard, setDashboard] = useState<DashboardCollections>({
    totalPublished: 0,
    categoryCounts: {},
    featured: [],
    recent: [],
    popular: [],
  });
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [subjectFilter, setSubjectFilter] = useState<string>('All');
  const [levelFilter, setLevelFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [examTypeFilter, setExamTypeFilter] = useState<string>('All');
  const [onlyAnswerGuides, setOnlyAnswerGuides] = useState(false);
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [sortOrder, setSortOrder] = useState<'default' | 'recent' | 'popular' | 'title_asc'>('default');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [activeSpotlightTab, setActiveSpotlightTab] = useState<'featured' | 'recent' | 'popular'>('featured');
  const [recommendationFocus, setRecommendationFocus] = useState<string>('');

  const [availableSubjects, setAvailableSubjects] = useState<string[]>([...LEARNING_SUBJECTS]);
  const [availableLevels, setAvailableLevels] = useState<string[]>([...LEARNING_LEVELS]);
  const [availableExamTypes, setAvailableExamTypes] = useState<string[]>([
    'BECE',
    'WASSCE',
    'BECE & WASSCE',
    'STEM / TVET',
  ]);

  const [savedIds, setSavedIds] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem(SAVED_LEARNING_KEY);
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

  const [recentHistoryIds, setRecentHistoryIds] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem(RECENT_LEARNING_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return Array.from(new Set(parsed.map(Number).filter((n) => Number.isInteger(n) && n > 0))).slice(0, 10);
        }
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [allCatalogue, setAllCatalogue] = useState<LearningResource[]>([]);
  const [activeResource, setActiveResource] = useState<LearningResource | null>(null);
  const [modalTab, setModalTab] = useState<ModalTab>('main');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('pdf');
  const [readerTextSize, setReaderTextSize] = useState<'sm' | 'base' | 'lg'>('sm');

  const canManageLearning = Boolean(
    user && (user.role === 'super_admin' || user.role === 'admin' || user.role === 'content_manager')
  );

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_LEARNING_KEY, JSON.stringify(savedIds));
    } catch {
      // ignore storage errors
    }
  }, [savedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_LEARNING_KEY, JSON.stringify(recentHistoryIds));
    } catch {
      // ignore storage errors
    }
  }, [recentHistoryIds]);

  const loadResources = useCallback(async () => {
    if (savedOnly && savedIds.length === 0) {
      setResources([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (savedOnly && savedIds.length > 0) params.set('ids', savedIds.slice(0, 100).join(','));
      if (featuredOnly) params.set('featured', '1');
      if (categoryFilter !== 'All') params.set('category', categoryFilter);
      if (subjectFilter !== 'All') params.set('subject', subjectFilter);
      if (levelFilter !== 'All') params.set('level', levelFilter);
      if (typeFilter !== 'All') params.set('resource_type', typeFilter);
      if (examTypeFilter !== 'All') params.set('exam_type', examTypeFilter);
      if (onlyAnswerGuides) params.set('has_answer_guide', 'true');
      if (sortOrder !== 'default') params.set('sort', sortOrder);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());

      const res = await apiFetch(`/api/public/learning-resources?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        const list: LearningResource[] = Array.isArray(d.resources) ? d.resources : [];
        setResources(list);

        if (
          !savedOnly &&
          !featuredOnly &&
          categoryFilter === 'All' &&
          subjectFilter === 'All' &&
          levelFilter === 'All' &&
          typeFilter === 'All' &&
          examTypeFilter === 'All' &&
          !onlyAnswerGuides &&
          !searchQuery.trim()
        ) {
          setAllCatalogue(list);
        }

        if (d.dashboard) {
          setDashboard({
            totalPublished: Number(d.dashboard.totalPublished || list.length),
            categoryCounts: d.dashboard.categoryCounts || {},
            featured: Array.isArray(d.dashboard.featured) ? d.dashboard.featured : [],
            recent: Array.isArray(d.dashboard.recent) ? d.dashboard.recent : [],
            popular: Array.isArray(d.dashboard.popular) ? d.dashboard.popular : [],
          });
        }
        if (Array.isArray(d.facets?.subjects) && d.facets.subjects.length > 0) {
          setAvailableSubjects(d.facets.subjects);
        }
        if (Array.isArray(d.facets?.levels) && d.facets.levels.length > 0) {
          setAvailableLevels(d.facets.levels);
        }
        if (Array.isArray(d.facets?.examTypes) && d.facets.examTypes.length > 0) {
          setAvailableExamTypes(d.facets.examTypes);
        }
      }
    } catch {
      // keep existing state on transient offline failure
    } finally {
      setLoading(false);
    }
  }, [
    savedOnly,
    savedIds,
    featuredOnly,
    categoryFilter,
    subjectFilter,
    levelFilter,
    typeFilter,
    examTypeFilter,
    onlyAnswerGuides,
    sortOrder,
    searchQuery,
  ]);

  // Ensure allCatalogue is populated once on mount even if deep filters get applied quickly
  useEffect(() => {
    if (allCatalogue.length > 0) return;
    apiFetch('/api/public/learning-resources')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.resources) setAllCatalogue(d.resources);
      })
      .catch(() => {
        // ignore transient error
      });
  }, [allCatalogue.length]);

  useEffect(() => {
    const t = setTimeout(loadResources, 200);
    return () => clearTimeout(t);
  }, [loadResources]);

  useEffect(() => {
    if (!activeResource) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveResource(null);
    };
    window.addEventListener('keydown', onKeyDown);
    const removeBack = pushBackInterceptor(() => {
      setActiveResource(null);
      return true;
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      removeBack();
    };
  }, [activeResource]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (categoryFilter !== 'All') count++;
    if (subjectFilter !== 'All') count++;
    if (levelFilter !== 'All') count++;
    if (typeFilter !== 'All') count++;
    if (examTypeFilter !== 'All') count++;
    if (onlyAnswerGuides) count++;
    if (featuredOnly) count++;
    if (savedOnly) count++;
    if (sortOrder !== 'default') count++;
    return count;
  }, [
    categoryFilter,
    subjectFilter,
    levelFilter,
    typeFilter,
    examTypeFilter,
    onlyAnswerGuides,
    featuredOnly,
    savedOnly,
    sortOrder,
  ]);

  const hasActiveFilters = searchQuery.trim() !== '' || activeFilterCount > 0;

  const resetSearchOnly = () => {
    setSearchQuery('');
  };

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('All');
    setSubjectFilter('All');
    setLevelFilter('All');
    setTypeFilter('All');
    setExamTypeFilter('All');
    setOnlyAnswerGuides(false);
    setFeaturedOnly(false);
    setSavedOnly(false);
    setSortOrder('default');
  };

  const toggleSaveResource = (resourceId: number) => {
    setSavedIds((prev) =>
      prev.includes(resourceId) ? prev.filter((id) => id !== resourceId) : [...prev, resourceId]
    );
  };

  const recordResourceEvent = useCallback((resourceId: number, action: 'preview' | 'external') => {
    setRecentHistoryIds((prev) => [resourceId, ...prev.filter((id) => id !== resourceId)].slice(0, 10));
    apiFetch(`/api/public/learning-resources/${resourceId}/track`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({action}),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((updated) => {
        if (!updated || typeof updated.view_count !== 'number') return;
        const patchUsage = (item: LearningResource) =>
          item.id === resourceId
            ? {...item, view_count: updated.view_count, download_count: updated.download_count}
            : item;
        setResources((prev) => prev.map(patchUsage));
        setAllCatalogue((prev) => prev.map(patchUsage));
        setActiveResource((prev) => (prev && prev.id === resourceId ? patchUsage(prev) : prev));
      })
      .catch(() => {
        // non-blocking event tracking
      });
  }, []);

  const getTabMeta = (resource: LearningResource, tab: ModalTab) => {
    const rawUrl = sanitizeExternalUrl(
      tab === 'answer_guide' ? resource.answer_guide_url : resource.file_url,
      false,
      true
    );
    const text = (tab === 'answer_guide' ? resource.answer_guide_body : resource.content_body) || '';
    const hasText = text.trim().length > 0;
    const canPdf = Boolean(rawUrl || hasText);
    const sizeBytes = tab === 'answer_guide' ? resource.answer_guide_size_bytes : resource.file_size_bytes;
    return {rawUrl, text, hasText, canPdf, sizeBytes};
  };

  const openResourceModal = (
    resource: LearningResource,
    initialTab: ModalTab = 'main',
    preferredMode?: PreviewMode
  ) => {
    const guideMeta = getTabMeta(resource, 'answer_guide');
    const chosenTab: ModalTab =
      initialTab === 'answer_guide' && guideMeta.canPdf ? 'answer_guide' : 'main';
    const targetMeta = getTabMeta(resource, chosenTab);

    let chosenMode: PreviewMode = preferredMode || 'pdf';
    if (preferredMode === 'reader' && !targetMeta.hasText && targetMeta.canPdf) {
      chosenMode = 'pdf';
    } else if (preferredMode === 'pdf' && !targetMeta.canPdf && targetMeta.hasText) {
      chosenMode = 'reader';
    } else if (!preferredMode) {
      if (resource.resource_type === 'PDF' && targetMeta.canPdf) {
        chosenMode = 'pdf';
      } else if (targetMeta.hasText) {
        chosenMode = 'reader';
      } else if (targetMeta.canPdf) {
        chosenMode = 'pdf';
      }
    }

    setActiveResource(resource);
    setModalTab(chosenTab);
    setPreviewMode(chosenMode);
    recordResourceEvent(resource.id, 'preview');
  };

  const switchModalTab = (nextTab: ModalTab) => {
    if (!activeResource) return;
    setModalTab(nextTab);
    const meta = getTabMeta(activeResource, nextTab);
    if (previewMode === 'reader' && !meta.hasText && meta.canPdf) {
      setPreviewMode('pdf');
    } else if (previewMode === 'pdf' && !meta.canPdf && meta.hasText) {
      setPreviewMode('reader');
    }
  };

  const getPdfEndpoint = (
    resource: LearningResource,
    target: ModalTab,
    disposition: 'inline' | 'attachment'
  ) => {
    const rawUrl = sanitizeExternalUrl(
      target === 'answer_guide' ? resource.answer_guide_url : resource.file_url,
      false,
      true
    );
    if (rawUrl && /^https?:\/\//i.test(rawUrl)) {
      return rawUrl;
    }
    return apiUrl(`/api/public/learning-resources/${resource.id}/file?target=${target}&disposition=${disposition}`);
  };

  // Recommended learning materials derived strictly from existing database records & real user signals
  const recommendedData = useMemo(() => {
    if (allCatalogue.length === 0) {
      return {items: [] as Array<{resource: LearningResource; reason: string}>, basis: ''};
    }

    // 1. User picked a study goal focus (BECE / WASSCE / STEM)
    if (recommendationFocus) {
      const matched = allCatalogue
        .filter((r) => {
          const exam = (r.exam_type || '').toUpperCase();
          const lvl = (r.education_level || r.level_tag || '').toUpperCase();
          const cat = (r.category || '').toUpperCase();
          if (recommendationFocus === 'BECE') {
            return exam.includes('BECE') || lvl.includes('BECE') || lvl.includes('JHS');
          }
          if (recommendationFocus === 'WASSCE') {
            return exam.includes('WASSCE') || lvl.includes('WASSCE') || lvl.includes('SHS');
          }
          if (recommendationFocus === 'STEM') {
            return (
              cat.includes('STEM') ||
              cat.includes('ICT') ||
              exam.includes('STEM') ||
              r.subject === 'Applied STEM' ||
              r.subject === 'Computing / ICT'
            );
          }
          return false;
        })
        .slice(0, 3)
        .map((resource) => ({
          resource,
          reason: `Matches your ${recommendationFocus} study focus`,
        }));
      return {items: matched, basis: `Tailored to your selected ${recommendationFocus} study goal`};
    }

    // 2. Saved bookmarks or recently opened resources in this browser
    const seedIds = Array.from(new Set([...savedIds, ...recentHistoryIds]));
    if (seedIds.length > 0) {
      const seedResources = allCatalogue.filter((r) => seedIds.includes(r.id));
      const seedSubjects = new Set(seedResources.map((r) => r.subject).filter(Boolean));
      const seedLevels = new Set(seedResources.map((r) => r.education_level || r.level_tag).filter(Boolean));
      const seedSet = new Set(seedIds);

      const candidates = allCatalogue
        .filter((r) => !seedSet.has(r.id))
        .map((r) => {
          const sameSubject = r.subject && seedSubjects.has(r.subject);
          const sameLevel = (r.education_level || r.level_tag) && seedLevels.has(r.education_level || r.level_tag);
          const score = (sameSubject ? 2 : 0) + (sameLevel ? 1 : 0);
          return {
            resource: r,
            score,
            reason: sameSubject
              ? `Related to ${r.subject}`
              : sameLevel
                ? `Matches ${r.education_level || r.level_tag}`
                : '',
          };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map(({resource, reason}) => ({resource, reason}));

      if (candidates.length > 0) {
        return {
          items: candidates,
          basis: 'Recommended from your saved bookmarks and recent study materials',
        };
      }
    }

    return {items: [] as Array<{resource: LearningResource; reason: string}>, basis: ''};
  }, [allCatalogue, recommendationFocus, savedIds, recentHistoryIds]);

  const modalRelatedResources = useMemo(() => {
    if (!activeResource || allCatalogue.length === 0) return [];
    return allCatalogue
      .filter(
        (r) =>
          r.id !== activeResource.id &&
          ((activeResource.subject && r.subject === activeResource.subject) ||
            (activeResource.exam_type &&
              activeResource.exam_type !== 'General' &&
              r.exam_type === activeResource.exam_type))
      )
      .slice(0, 3);
  }, [activeResource, allCatalogue]);

  const activeHasGuide = Boolean(
    activeResource && getTabMeta(activeResource, 'answer_guide').canPdf
  );
  const activeMeta = activeResource ? getTabMeta(activeResource, modalTab) : null;
  const activeText = activeMeta?.text || '';
  const activeCanPdf = Boolean(activeMeta?.canPdf);
  const activeHasText = Boolean(activeMeta?.hasText);
  const activeFileSizeLabel = formatFileSize(activeMeta?.sizeBytes);

  const spotlightItems =
    activeSpotlightTab === 'featured'
      ? dashboard.featured
      : activeSpotlightTab === 'recent'
        ? dashboard.recent
        : dashboard.popular;

  return (
    <div className="space-y-6 sm:space-y-8 pb-8 lg:pb-2">
      {/* Learning Centre Hero Banner */}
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
                <span>EduTrust Ghana Open Learning Centre · Free Student Library</span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white">
                Learn Today. Succeed Tomorrow.
              </h1>
              <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
                Explore free downloadable PDF study notes, original BECE &amp; WASSCE practice papers with marking schemes, and verified educational videos across all 11 learning categories under Ghana’s Copyright Act, 2005 (Act 690).
              </p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1 text-xs text-slate-200 tabular-nums">
                <span>
                  <strong className="text-[#F2D06B]">{dashboard.totalPublished || resources.length}</strong> Published Materials
                </span>
                <span>
                  <strong className="text-white">11</strong> Learning Categories
                </span>
                <span>
                  <strong className="text-[#86EFAC]">{availableSubjects.length}</strong> Subjects Covered
                </span>
                <span>
                  <strong className="text-white">{savedIds.length}</strong> Saved Bookmarks
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSavedOnly((prev) => !prev);
                }}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  savedOnly
                    ? 'border-[#F2D06B] bg-[#D4AF37] text-[#070B45]'
                    : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <Bookmark className={`h-3.5 w-3.5 ${savedOnly ? 'fill-current' : 'text-[#F2D06B]'}`} />
                <span className="tabular-nums">Saved ({savedIds.length})</span>
              </button>

              {canManageLearning && onNavigateSection && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('admin')}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#070B45] hover:bg-[#F2D06B] transition-colors cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Manage &amp; Upload Resources</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Dashboard Highlights: Featured, Recently Added & Popular (Genuine Data) */}
      {!hasActiveFilters && (
        <section aria-label="Learning Centre highlights" className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Tabbed Spotlight Strip: Featured / Recently Added / Popular */}
          <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveSpotlightTab('featured')}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    activeSpotlightTab === 'featured'
                      ? 'bg-[#0B0B60] text-white'
                      : 'bg-[#F5F7FB] text-slate-700 hover:text-[#0B0B60]'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#D4AF37]" />
                  <span>Featured ({dashboard.featured.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSpotlightTab('recent')}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    activeSpotlightTab === 'recent'
                      ? 'bg-[#0B0B60] text-white'
                      : 'bg-[#F5F7FB] text-slate-700 hover:text-[#0B0B60]'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5 text-[#2B40B6]" />
                  <span>Recently Added ({dashboard.recent.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSpotlightTab('popular')}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    activeSpotlightTab === 'popular'
                      ? 'bg-[#0B0B60] text-white'
                      : 'bg-[#F5F7FB] text-slate-700 hover:text-[#0B0B60]'
                  }`}
                >
                  <TrendingUp className="h-3.5 w-3.5 text-[#15803D]" />
                  <span>Popular ({dashboard.popular.length})</span>
                </button>
              </div>

              <span className="text-[11px] font-medium text-slate-500">
                {activeSpotlightTab === 'featured'
                  ? 'Highlighted by EduTrust Academic Panel'
                  : activeSpotlightTab === 'recent'
                    ? 'Latest published materials by date'
                    : 'Ranked by genuine student views & downloads'}
              </span>
            </div>

            {spotlightItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-[#F5F7FB] p-6 text-center text-xs text-slate-600 space-y-1.5">
                {activeSpotlightTab === 'popular' ? (
                  <>
                    <div className="font-semibold text-[#0F172A]">No recorded usage events yet</div>
                    <p>
                      Popular study resources appear here automatically as students preview, watch, and download materials—zero synthetic statistics are used.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="font-semibold text-[#0F172A]">No featured items flagged yet</div>
                    <p>Administrators can mark featured materials from the Learning Centre Admin Workspace.</p>
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {spotlightItems.slice(0, 4).map((item) => {
                  const TypeIcon = getResourceTypeIcon(item.resource_type);
                  const sizeLabel = formatFileSize(item.file_size_bytes);
                  const safeExt = sanitizeExternalUrl(item.external_url);
                  const usageTotal = Number(item.view_count || 0) + Number(item.download_count || 0);
                  const canOpenModal = Boolean(
                    sanitizeExternalUrl(item.file_url, false, true) || item.content_body?.trim()
                  );

                  return (
                    <div
                      key={`${activeSpotlightTab}-${item.id}`}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-[#F5F7FB] p-3.5 hover:border-[#2B40B6] transition-colors"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="inline-flex items-center gap-1 font-semibold text-[#2B40B6]">
                            <TypeIcon className="h-3.5 w-3.5 shrink-0" />
                            <span>{formatResourceTypeLabel(item.resource_type)}</span>
                            {sizeLabel ? <span className="text-slate-500 font-mono">· {sizeLabel}</span> : null}
                          </span>
                          <span className="text-slate-500 tabular-nums">
                            {activeSpotlightTab === 'popular' && usageTotal > 0
                              ? `${item.view_count || 0} views · ${item.download_count || 0} DL`
                              : formatDateAdded(item.created_at)}
                          </span>
                        </div>
                        <h3 className="font-display text-sm font-bold text-[#0F172A] leading-snug line-clamp-2">
                          {item.title}
                        </h3>
                        <p className="text-xs text-slate-600 line-clamp-2">{item.summary}</p>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80">
                        {canOpenModal ? (
                          <button
                            type="button"
                            onClick={() =>
                              openResourceModal(item, 'main', item.resource_type === 'PDF' ? 'pdf' : 'reader')
                            }
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0B0B60] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#2B40B6] cursor-pointer"
                          >
                            <Eye className="h-3 w-3" />
                            <span>{item.resource_type === 'PDF' ? 'Preview' : 'Read'}</span>
                          </button>
                        ) : null}
                        {safeExt && (
                          <a
                            href={safeExt}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => recordResourceEvent(item.id, 'external')}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0B0B60] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#2B40B6]"
                          >
                            {item.resource_type === 'Video Link' ? (
                              <>
                                <PlayCircle className="h-3 w-3" />
                                <span>Watch Video</span>
                              </>
                            ) : (
                              <>
                                <ExternalLink className="h-3 w-3" />
                                <span>Open Link</span>
                              </>
                            )}
                          </a>
                        )}
                        <span className="ml-auto text-[11px] font-medium text-slate-500 truncate max-w-[130px]">
                          {item.subject || item.category}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recommended Learning Materials (Data-Driven) */}
          <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Compass className="h-4 w-4 text-[#2B40B6]" />
                  <h2 className="font-display text-sm font-bold text-[#0F172A]">
                    Recommended Materials
                  </h2>
                </div>
                {recommendationFocus && (
                  <button
                    type="button"
                    onClick={() => setRecommendationFocus('')}
                    className="text-[11px] font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['BECE', 'WASSCE', 'STEM'] as const).map((goal) => (
                  <button
                    key={goal}
                    type="button"
                    onClick={() => setRecommendationFocus(recommendationFocus === goal ? '' : goal)}
                    className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      recommendationFocus === goal
                        ? 'border-[#D4AF37] bg-[#D4AF37] text-[#070B45]'
                        : 'border-slate-200 bg-[#F5F7FB] text-[#0F172A] hover:border-[#2B40B6]'
                    }`}
                  >
                    {goal === 'STEM' ? 'STEM & TVET' : `${goal} Prep`}
                  </button>
                ))}
              </div>

              {recommendedData.items.length > 0 ? (
                <div className="space-y-2.5">
                  <p className="text-[11px] text-slate-500">{recommendedData.basis}</p>
                  {recommendedData.items.map(({resource, reason}) => {
                    const safeExt = sanitizeExternalUrl(resource.external_url);
                    const hasDoc = Boolean(
                      sanitizeExternalUrl(resource.file_url, false, true) || resource.content_body?.trim()
                    );
                    return (
                      <div
                        key={`rec-${resource.id}`}
                        className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-3 space-y-1"
                      >
                        <div className="text-[11px] font-semibold text-[#15803D]">{reason}</div>
                        <div className="font-display text-xs font-bold text-[#0F172A] line-clamp-2">
                          {resource.title}
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                          <span className="text-slate-500">
                            {formatResourceTypeLabel(resource.resource_type)} · {resource.level_tag}
                          </span>
                          {hasDoc ? (
                            <button
                              type="button"
                              onClick={() =>
                                openResourceModal(
                                  resource,
                                  'main',
                                  resource.resource_type === 'PDF' ? 'pdf' : 'reader'
                                )
                              }
                              className="font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                            >
                              Open →
                            </button>
                          ) : safeExt ? (
                            <a
                              href={safeExt}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => recordResourceEvent(resource.id, 'external')}
                              className="font-semibold text-[#2B40B6] hover:underline"
                            >
                              Visit →
                            </a>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 bg-[#F5F7FB] p-4 text-xs text-slate-600 leading-relaxed">
                  Select a study goal above (<strong>BECE Prep</strong>, <strong>WASSCE Prep</strong>, or{' '}
                  <strong>STEM &amp; TVET</strong>), or bookmark/open any resource below to see tailored recommendations from our verified library.
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* All 11 Retained Learning Categories */}
      <section aria-label="11 Learning Categories" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Explore All 11 Learning Categories
            </h2>
            <p className="text-xs text-slate-600">
              Select a category to filter study notes, practice papers, videos, and online learning materials.
            </p>
          </div>
          {categoryFilter !== 'All' && (
            <button
              type="button"
              onClick={() => setCategoryFilter('All')}
              className="text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
            >
              Show All 11 Categories
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          <button
            type="button"
            onClick={() => setCategoryFilter('All')}
            className={`flex min-h-[54px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
              categoryFilter === 'All'
                ? 'border-[#0B0B60] bg-[#0B0B60] text-white'
                : 'border-slate-200 bg-[#F5F7FB] text-[#0F172A] hover:border-[#2B40B6]'
            }`}
          >
            <span>All Categories</span>
            <span className="font-mono text-[11px] tabular-nums opacity-85">
              {dashboard.totalPublished || resources.length}
            </span>
          </button>

          {LEARNING_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat] || BookOpen;
            const active = categoryFilter === cat;
            const count = dashboard.categoryCounts[cat];
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(active ? 'All' : cat)}
                className={`flex min-h-[54px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'border-[#2B40B6] bg-[#2B40B6] text-white'
                    : 'border-slate-200 bg-white text-[#0F172A] hover:border-[#2B40B6] hover:bg-[#F5F7FB]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#F2D06B]' : 'text-[#2B40B6]'}`} />
                  <span className="leading-tight break-words">{cat}</span>
                </span>
                {typeof count === 'number' && (
                  <span className={`font-mono text-[11px] shrink-0 tabular-nums ${active ? 'text-[#F2D06B]' : 'text-slate-500'}`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Search & Multi-Faceted Filter Bar */}
      <section aria-label="Search and filter learning resources" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search learning resources"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Maths, English, Science, ICT, BECE, WASSCE, videos..."
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#F5F7FB] py-2.5 pl-10 pr-28 text-sm text-[#0F172A] placeholder:text-slate-500 focus:border-[#2B40B6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
            />
            {searchQuery.trim() && (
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
              onClick={() => setFeaturedOnly((prev) => !prev)}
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
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
              {mobileFiltersOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div className={`${mobileFiltersOpen ? 'block' : 'hidden'} lg:block space-y-3 border-t border-slate-100 pt-3`}>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <select
              aria-label="Filter by subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">Subject: All Subjects</option>
              {availableSubjects.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by educational level"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">Level: All Education Levels</option>
              {availableLevels.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by learning category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">Category: All 11 Categories</option>
              {LEARNING_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by resource format"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">Type: All Formats</option>
              <option value="PDF">PDF Documents</option>
              <option value="Video Link">Educational Videos</option>
              <option value="Article">Study Guides &amp; Articles</option>
              <option value="External Resource">External Links</option>
            </select>

            <select
              aria-label="Sort learning resources"
              value={sortOrder}
              onChange={(e) =>
                setSortOrder(e.target.value as 'default' | 'recent' | 'popular' | 'title_asc')
              }
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="default">Sort: Featured &amp; Recommended</option>
              <option value="recent">Sort: Recently Added</option>
              <option value="popular">Sort: Most Popular (Views/Downloads)</option>
              <option value="title_asc">Sort: Title (A–Z)</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by examination focus"
                value={examTypeFilter}
                onChange={(e) => setExamTypeFilter(e.target.value)}
                className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
              >
                <option value="All">Exam Focus: All (BECE / WASSCE / General)</option>
                {availableExamTypes.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>

              <label className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-slate-200 bg-[#F5F7FB] px-3 py-1.5 text-xs font-medium text-[#0F172A] cursor-pointer hover:border-[#2B40B6]">
                <input
                  type="checkbox"
                  checked={onlyAnswerGuides}
                  onChange={(e) => setOnlyAnswerGuides(e.target.checked)}
                  className="accent-[#2B40B6]"
                />
                <span>Includes Answer Guide / Marking Scheme</span>
              </label>
            </div>
          </div>
        </div>

        {/* Summary & Reset Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
          <div className="text-slate-600 tabular-nums">
            Showing <strong className="text-[#0F172A]">{resources.length}</strong>{' '}
            {savedOnly ? 'saved ' : ''}
            {resources.length === 1 ? 'learning resource' : 'learning resources'}
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#2B40B6]/30 bg-[#2B40B6]/5 px-3 py-1 text-xs font-semibold text-[#0B0B60] hover:bg-[#2B40B6] hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Clear Filters</span>
            </button>
          )}
        </div>
      </section>

      <AdBanner placement="Learning Centre" onNavigateSection={onNavigateSection} />

      {/* Resource Library Cards */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white p-5" />
          ))}
        </div>
      ) : resources.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <BookOpen className="mx-auto h-10 w-10 text-[#2B40B6]" />
          <h2 className="font-display text-lg font-bold text-[#0F172A]">
            {savedOnly && savedIds.length === 0
              ? 'No saved study resources yet'
              : 'No Matching Resources Found'}
          </h2>
          <p className="mx-auto max-w-md text-sm text-slate-600">
            {savedOnly && savedIds.length === 0
              ? 'Bookmark any study note, practice paper, or video link to keep quick offline-ready shortcuts here.'
              : 'Try clearing your search or adjusting the category, subject, educational level, or format filters.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B0B60] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{savedOnly ? 'Show All Materials' : 'Reset Filters'}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {resources.map((r) => {
            const mainMeta = getTabMeta(r, 'main');
            const guideMeta = getTabMeta(r, 'answer_guide');
            const safeExt = sanitizeExternalUrl(r.external_url);
            const isSaved = savedIds.includes(r.id);
            const TypeIcon = getResourceTypeIcon(r.resource_type);
            const typeLabel = formatResourceTypeLabel(r.resource_type);
            const mainSizeLabel = formatFileSize(r.file_size_bytes);
            const viewCount = Number(r.view_count || 0);
            const downloadCount = Number(r.download_count || 0);
            const canDownload =
              mainMeta.canPdf && r.resource_type !== 'Video Link' && r.resource_type !== 'External Resource';

            return (
              <article
                key={r.id}
                className={`group flex min-w-0 flex-col justify-between rounded-2xl border bg-white p-5 space-y-4 transition-all hover:border-[#2B40B6] hover:shadow-sm ${
                  Number(r.is_featured) === 1 ? 'border-[#D4AF37]/70' : 'border-slate-200'
                }`}
              >
                <div className="space-y-3 min-w-0">
                  {/* Card Top Meta Row: Category + Resource Type + Bookmark */}
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-[#2B40B6]">{r.category}</span>
                      {Number(r.is_featured) === 1 && (
                        <span className="ml-1.5 font-bold uppercase tracking-wider text-[10px] text-[#B45309]">
                          · Featured
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-[#F5F7FB] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0F172A]">
                        <TypeIcon className="h-3 w-3 text-[#2B40B6]" />
                        <span>{typeLabel}</span>
                      </span>

                      <button
                        type="button"
                        aria-label={isSaved ? `Remove ${r.title} from saved resources` : `Save ${r.title}`}
                        title={isSaved ? 'Saved to bookmarks' : 'Save resource'}
                        onClick={() => toggleSaveResource(r.id)}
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

                  {/* Resource Title */}
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#0F172A] leading-snug break-words group-hover:text-[#2B40B6] transition-colors">
                    {r.title}
                  </h2>

                  {/* Subject, Level & Date Added */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                    {r.subject && <span className="font-semibold text-[#0B0B60]">{r.subject}</span>}
                    {r.subject && (r.level_tag || r.education_level) && <span>·</span>}
                    <span>{r.level_tag || r.education_level}</span>
                    {r.exam_type && r.exam_type !== 'General' && (
                      <>
                        <span>·</span>
                        <span className="font-semibold text-[#15803D]">{r.exam_type}</span>
                      </>
                    )}
                  </div>

                  {/* Description */}
                  <p className="text-xs sm:text-sm leading-relaxed text-slate-600 break-words line-clamp-3">
                    {r.summary}
                  </p>

                  {/* File Size + Date Added + Authentic Usage Row */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3 text-[#2B40B6]" />
                      <span>Added {formatDateAdded(r.created_at)}</span>
                    </span>
                    {mainSizeLabel && (
                      <span className="font-mono font-medium text-[#0F172A]">· Size: {mainSizeLabel}</span>
                    )}
                    {(viewCount > 0 || downloadCount > 0) && (
                      <span className="text-[#15803D] font-medium">
                        · {viewCount > 0 ? `${viewCount} views` : ''}
                        {viewCount > 0 && downloadCount > 0 ? ' / ' : ''}
                        {downloadCount > 0 ? `${downloadCount} downloads` : ''}
                      </span>
                    )}
                  </div>

                  {guideMeta.canPdf && (
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B40B6]/20 bg-[#F5F7FB] px-2.5 py-1 text-[11px] font-semibold text-[#0B0B60]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D] shrink-0" />
                      <span>Includes Step-by-Step Marking Scheme</span>
                    </div>
                  )}
                </div>

                {/* Card Footer: Attribution & Preview / Download / Video Actions */}
                <div className="space-y-3 border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                    <span
                      className="truncate"
                      title={`${r.copyright_owner}${r.license_type ? ` (${r.license_type})` : ''}`}
                    >
                      {r.copyright_owner}
                      {r.license_type ? ` · ${r.license_type}` : ''}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {mainMeta.canPdf && (
                      <button
                        type="button"
                        onClick={() =>
                          openResourceModal(r, 'main', r.resource_type === 'PDF' ? 'pdf' : 'reader')
                        }
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B0B60] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2B40B6] transition-colors cursor-pointer"
                      >
                        {r.resource_type === 'PDF' ? (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            <span>Preview PDF</span>
                          </>
                        ) : (
                          <>
                            <BookOpen className="h-3.5 w-3.5" />
                            <span>Read Guide</span>
                          </>
                        )}
                      </button>
                    )}

                    {canDownload && (
                      <a
                        href={getPdfEndpoint(r, 'main', 'attachment')}
                        download
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F5F7FB] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:border-[#2B40B6] hover:bg-white"
                      >
                        <FileDown className="h-3.5 w-3.5 text-[#2B40B6]" />
                        <span>Download{mainSizeLabel ? ` (${mainSizeLabel})` : ' PDF'}</span>
                      </a>
                    )}

                    {guideMeta.canPdf && (
                      <button
                        type="button"
                        onClick={() =>
                          openResourceModal(r, 'answer_guide', guideMeta.hasText ? 'reader' : 'pdf')
                        }
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#2B40B6]/35 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B0B60] hover:bg-[#F5F7FB] cursor-pointer"
                      >
                        <FileCheck2 className="h-3.5 w-3.5 text-[#2B40B6]" />
                        <span>Answer Guide</span>
                      </button>
                    )}

                    {safeExt && (
                      <a
                        href={safeExt}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => recordResourceEvent(r.id, 'external')}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B0B60] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2B40B6] transition-colors"
                      >
                        {r.resource_type === 'Video Link' ? (
                          <>
                            <PlayCircle className="h-3.5 w-3.5 text-[#F2D06B]" />
                            <span>Watch Video</span>
                          </>
                        ) : (
                          <>
                            <ExternalLink className="h-3.5 w-3.5 text-[#F2D06B]" />
                            <span>Open Resource</span>
                          </>
                        )}
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Copyright & Open Learning Notice */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 text-xs text-slate-600 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="font-semibold text-[#0F172A]">
            Free Student Access &amp; Copyright Compliance (Ghana Copyright Act, 2005 — Act 690)
          </div>
          <p>
            All EduTrust Ghana study notes, practice papers, and marking schemes are 100% free for students. Practice papers are originally authored in WAEC BECE/WASSCE format or published with rightsholder permission and never reproduce unauthorised copyrighted examination papers.
          </p>
        </div>
      </div>

      {/* RESPONSIVE PDF PREVIEW & MOBILE READER MODAL */}
      {activeResource && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="learning-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#070B45]/75 sm:p-4 backdrop-blur-[2px]"
          onClick={() => setActiveResource(null)}
        >
          <div
            className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom,0px)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Ghana Heritage Trim */}
            <div aria-hidden="true" className="grid h-1 w-full shrink-0 grid-cols-3">
              <div className="bg-[#2B40B6]" />
              <div className="bg-[#D4AF37]" />
              <div className="bg-[#15803D]" />
            </div>

            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-[#070B45] via-[#0B0B60] to-[#1D35A8] px-4 py-4 sm:px-6 text-white">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#F2D06B]">
                  <span>{activeResource.category}</span>
                  <span>·</span>
                  <span>{activeResource.subject || 'General'}</span>
                  <span>·</span>
                  <span>{activeResource.level_tag || activeResource.education_level}</span>
                  {activeFileSizeLabel && (
                    <>
                      <span>·</span>
                      <span className="font-mono">{activeFileSizeLabel}</span>
                    </>
                  )}
                </div>
                <h2
                  id="learning-modal-title"
                  className="mt-1 font-display text-base sm:text-xl font-bold text-white leading-snug break-words"
                >
                  {activeResource.title}
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleSaveResource(activeResource.id)}
                  className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    savedIds.includes(activeResource.id)
                      ? 'border-[#D4AF37] bg-[#D4AF37] text-[#070B45]'
                      : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  <Bookmark
                    className={`h-3.5 w-3.5 ${savedIds.includes(activeResource.id) ? 'fill-current' : ''}`}
                  />
                  <span className="hidden sm:inline">
                    {savedIds.includes(activeResource.id) ? 'Saved' : 'Save'}
                  </span>
                </button>

                <button
                  type="button"
                  aria-label="Close resource preview"
                  onClick={() => setActiveResource(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 text-white/90 hover:bg-white/15 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Modal Toolbar: Question Paper vs Answer Guide + PDF Preview vs Mobile Reader + Download */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#F5F7FB] px-4 py-2.5 sm:px-6">
              <div className="flex flex-wrap items-center gap-1.5">
                {activeHasGuide && (
                  <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => switchModalTab('main')}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                        modalTab === 'main'
                          ? 'bg-[#0B0B60] text-white'
                          : 'text-[#0F172A] hover:bg-[#F5F7FB]'
                      }`}
                    >
                      Study Material / Paper
                    </button>
                    <button
                      type="button"
                      onClick={() => switchModalTab('answer_guide')}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                        modalTab === 'answer_guide'
                          ? 'bg-[#2B40B6] text-white'
                          : 'text-[#0F172A] hover:bg-[#F5F7FB]'
                      }`}
                    >
                      Answer Guide &amp; Marking Scheme
                    </button>
                  </div>
                )}

                {activeCanPdf && activeHasText && (
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => setPreviewMode('pdf')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                        previewMode === 'pdf'
                          ? 'bg-[#2B40B6] text-white'
                          : 'text-[#0F172A] hover:bg-[#F5F7FB]'
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5" /> PDF Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('reader')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                        previewMode === 'reader'
                          ? 'bg-[#2B40B6] text-white'
                          : 'text-[#0F172A] hover:bg-[#F5F7FB]'
                      }`}
                    >
                      <BookOpen className="h-3.5 w-3.5" /> Mobile Reader
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {previewMode === 'reader' && activeHasText && (
                  <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600">
                    <span>Text:</span>
                    {(['sm', 'base', 'lg'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setReaderTextSize(sz)}
                        className={`rounded px-1.5 py-0.5 font-semibold cursor-pointer ${
                          readerTextSize === sz
                            ? 'bg-[#2B40B6] text-white'
                            : 'text-slate-600 hover:bg-[#F5F7FB]'
                        }`}
                      >
                        {sz === 'sm' ? 'A-' : sz === 'base' ? 'A' : 'A+'}
                      </button>
                    ))}
                  </div>
                )}

                {activeCanPdf && (
                  <>
                    <a
                      href={getPdfEndpoint(activeResource, modalTab, 'inline')}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        if (isNativePlatform()) {
                          e.preventDefault();
                          void openExternalUrl(getPdfEndpoint(activeResource, modalTab, 'inline'));
                        }
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:border-[#2B40B6]"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-[#2B40B6]" /> Open Full PDF
                    </a>
                    <a
                      href={getPdfEndpoint(activeResource, modalTab, 'attachment')}
                      download
                      onClick={(e) => {
                        if (isNativePlatform()) {
                          e.preventDefault();
                          void downloadPublicFile(
                            getPdfEndpoint(activeResource, modalTab, 'attachment'),
                            `${activeResource.title || 'resource'}.pdf`
                          );
                        }
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B0B60] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2B40B6]"
                    >
                      <Download className="h-3.5 w-3.5 text-[#F2D06B]" /> Download
                      {activeFileSizeLabel ? ` (${activeFileSizeLabel})` : ' PDF'}
                    </a>
                  </>
                )}
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
              {previewMode === 'pdf' && activeCanPdf ? (
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-[#F5F7FB]">
                    <iframe
                      key={`${activeResource.id}-${modalTab}`}
                      title={`${activeResource.title} PDF Preview`}
                      src={getPdfEndpoint(activeResource, modalTab, 'inline')}
                      className="h-[52dvh] sm:h-[60vh] w-full bg-white"
                    />
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {activeHasText
                      ? 'On some mobile browsers, inline PDF frames show only the first page or prompt to open externally. Tap Mobile Reader above for comfortable full-text phone reading, or tap Open Full PDF / Download.'
                      : 'On some mobile browsers, inline PDF frames prompt to open externally. Tap Open Full PDF or Download above to view the complete document.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-3.5 text-sm text-[#0F172A]">
                    {modalTab === 'answer_guide'
                      ? 'Official EduTrust Answer Guide & Marking Scheme — review Method (M), Accuracy (A), and Independent (B) marks after completing your timed attempt.'
                      : activeResource.summary}
                  </div>

                  {activeText ? (
                    <div
                      className={`space-y-2.5 leading-relaxed text-slate-800 whitespace-pre-wrap ${
                        readerTextSize === 'lg'
                          ? 'text-base sm:text-lg'
                          : readerTextSize === 'base'
                            ? 'text-sm sm:text-base'
                            : 'text-sm'
                      }`}
                    >
                      {activeText.split('\n').map((para, i) =>
                        para.trim() ? (
                          <p
                            key={i}
                            className={
                              /^(TOPIC|SECTION|QUESTION|MARKING)/i.test(para.trim())
                                ? 'pt-2 font-display font-bold text-[#0B0B60]'
                                : ''
                            }
                          >
                            {para}
                          </p>
                        ) : (
                          <div key={i} className="h-1" />
                        )
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-600">
                      Use the Open Full PDF or Download buttons above to inspect this document.
                    </p>
                  )}
                </div>
              )}

              {/* Related Study Materials inside Modal (Genuine Catalogue Matches) */}
              {modalRelatedResources.length > 0 && (
                <div className="border-t border-slate-200 pt-4 space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#0B0B60]">
                    Recommended Next Study Materials
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {modalRelatedResources.map((rel) => {
                      const safeExt = sanitizeExternalUrl(rel.external_url);
                      const hasDoc = Boolean(
                        sanitizeExternalUrl(rel.file_url, false, true) || rel.content_body?.trim()
                      );
                      return (
                        <div
                          key={`rel-${rel.id}`}
                          className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-3 flex flex-col justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="text-[11px] font-semibold text-[#2B40B6]">
                              {rel.category} · {formatResourceTypeLabel(rel.resource_type)}
                            </div>
                            <div className="mt-0.5 font-display font-bold text-[#0F172A] line-clamp-2">
                              {rel.title}
                            </div>
                          </div>
                          {hasDoc ? (
                            <button
                              type="button"
                              onClick={() =>
                                openResourceModal(rel, 'main', rel.resource_type === 'PDF' ? 'pdf' : 'reader')
                              }
                              className="self-start font-semibold text-[#0B0B60] hover:underline cursor-pointer"
                            >
                              Open Material →
                            </button>
                          ) : safeExt ? (
                            <a
                              href={safeExt}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => recordResourceEvent(rel.id, 'external')}
                              className="self-start font-semibold text-[#0B0B60] hover:underline"
                            >
                              Visit Resource →
                            </a>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Attribution Footer */}
              <div className="border-t border-slate-200 pt-3 text-xs text-slate-600 space-y-1">
                <div>
                  <strong className="text-[#0F172A]">Rights Holder:</strong> {activeResource.copyright_owner}
                  {activeResource.license_type ? ` (${activeResource.license_type})` : ''}
                </div>
                {activeResource.source_attribution && (
                  <div>
                    <strong className="text-[#0F172A]">Attribution &amp; Source:</strong>{' '}
                    {activeResource.source_attribution}
                  </div>
                )}
                <div>
                  <strong className="text-[#0F172A]">Date Added:</strong>{' '}
                  {formatDateAdded(activeResource.created_at)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
