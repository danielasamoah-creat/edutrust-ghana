import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  Bookmark,
  Briefcase,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Download,
  ExternalLink,
  FileText,
  Flame,
  Globe,
  GraduationCap,
  Heart,
  Landmark,
  Mail,
  Microscope,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  TrendingUp,
  Trophy,
  Wrench,
  X,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import {
  OPPORTUNITY_FUNDING_TYPES,
  OPPORTUNITY_SUBJECTS,
  SCHOLARSHIP_CATEGORIES,
  type AuthUser,
  type OpportunityDeadlineNotification,
  type OpportunityRecord,
} from '../types';
import {authFetch} from '../utils/authSession';
import {apiFetch, apiUrl} from '../utils/apiConfig';
import {sanitizeExternalUrl} from '../utils/url';
import {AdBanner} from './AdBanner';

interface OpportunitiesModuleProps {
  user?: AuthUser | null;
  onNavigateSection?: (section: string) => void;
  onNotificationsChanged?: () => void;
}

interface OpportunitiesDashboard {
  totalPublished: number;
  categoryCounts: Record<string, number>;
  featured: OpportunityRecord[];
  recent: OpportunityRecord[];
  upcomingDeadlines: OpportunityRecord[];
  popular: OpportunityRecord[];
}

type TrackingStatus = 'Interested' | 'Applied';

const SAVED_OPPORTUNITIES_KEY = 'edutrust_saved_opportunities_v1';
const TRACKING_OPPORTUNITIES_KEY = 'edutrust_opportunity_tracking_v1';
const READ_NOTIFS_KEY = 'edutrust_opp_read_notifs_v1';

const LEVEL_FILTER_OPTIONS = [
  'SHS / Pre-Tertiary',
  'Vocational / TVET',
  'Undergraduate',
  'Undergraduate & Vocational',
  'Undergraduate & Postgraduate',
  'Postgraduate',
  'SHS, TVET & Graduate',
  'Undergraduate & Youth (18–40)',
  'All Levels',
] as const;

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  'Ghanaian Government Scholarships': Landmark,
  'International Scholarships': Globe,
  'University Scholarships': Building2,
  'Undergraduate Scholarships': GraduationCap,
  'Postgraduate Scholarships': Award,
  'TVET and Vocational Scholarships': Wrench,
  'STEM Scholarships': Microscope,
  'Educational Grants and Financial Aid': Sparkles,
  'Internships and Graduate Programmes': Briefcase,
  'Competitions and Educational Awards': Trophy,
};

function readLocalIds(key: string): number[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(parsed.map(Number).filter((item) => Number.isInteger(item) && item > 0))
    );
  } catch {
    return [];
  }
}

function writeLocalIds(key: string, ids: number[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // ignore storage quota errors
  }
}

function readLocalTracking(): Record<number, {status: TrackingStatus; updated_at: string}> {
  try {
    const raw = window.localStorage.getItem(TRACKING_OPPORTUNITIES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const cleaned: Record<number, {status: TrackingStatus; updated_at: string}> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const id = Number(k);
      if (
        Number.isInteger(id) &&
        id > 0 &&
        v &&
        typeof v === 'object' &&
        ((v as {status?: string}).status === 'Interested' || (v as {status?: string}).status === 'Applied')
      ) {
        cleaned[id] = {
          status: (v as {status: TrackingStatus}).status,
          updated_at: String((v as {updated_at?: string}).updated_at || new Date().toISOString()),
        };
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

function writeLocalTracking(data: Record<number, {status: TrackingStatus; updated_at: string}>) {
  try {
    window.localStorage.setItem(TRACKING_OPPORTUNITIES_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

function readLocalStringArray(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeLocalStringArray(key: string, values: string[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // ignore storage quota errors
  }
}

function getHostnameLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Official Portal';
  }
}

function formatReadableDate(dateStr?: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || 'Annual / Rolling Cycle';
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function addDaysIso(baseDate: string, days: number): string {
  const baseMs = Date.parse(`${baseDate}T00:00:00Z`);
  if (Number.isNaN(baseMs)) return '';
  return new Date(baseMs + days * 86_400_000).toISOString().slice(0, 10);
}

export const OpportunitiesModule: React.FC<OpportunitiesModuleProps> = ({
  user = null,
  onNavigateSection,
  onNotificationsChanged,
}) => {
  const [todayDate, setTodayDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [opportunities, setOpportunities] = useState<OpportunityRecord[]>([]);
  const [allActiveCache, setAllActiveCache] = useState<OpportunityRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [counts, setCounts] = useState({
    total: 0,
    open: 0,
    closingSoon: 0,
    openingSoon: 0,
    closed: 0,
  });

  const [dashboard, setDashboard] = useState<OpportunitiesDashboard>({
    totalPublished: 0,
    categoryCounts: {},
    featured: [],
    recent: [],
    upcomingDeadlines: [],
    popular: [],
  });

  const [availableCountries, setAvailableCountries] = useState<string[]>([]);
  const [availableFundingTypes, setAvailableFundingTypes] = useState<string[]>([
    ...OPPORTUNITY_FUNDING_TYPES,
  ]);
  const [availableSubjects, setAvailableSubjects] = useState<string[]>([...OPPORTUNITY_SUBJECTS]);

  // Spotlight & Workspace States
  const [spotlightTab, setSpotlightTab] = useState<'featured' | 'upcoming' | 'recent' | 'popular'>('featured');
  const [workspaceView, setWorkspaceView] = useState<'all' | 'saved' | 'interested' | 'applied' | 'featured'>('all');

  // Search & 7 Multi-Facet Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [countryFilter, setCountryFilter] = useState<string>('All');
  const [levelFilter, setLevelFilter] = useState<string>('All');
  const [subjectFilter, setSubjectFilter] = useState<string>('All');
  const [fundingFilter, setFundingFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Open' | 'Closing Soon' | 'Opening Soon' | 'Closed'>('All');
  const [closingWindow, setClosingWindow] = useState<'all' | '7' | '30' | '90' | 'custom'>('all');
  const [customClosingDate, setCustomClosingDate] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'default' | 'deadline' | 'recent' | 'popular' | 'title_asc'>('default');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Student Saved & Application Tracking State (DB for signed-in users, localStorage fallback for guests)
  const [savedIds, setSavedIds] = useState<number[]>(() =>
    typeof window !== 'undefined' ? readLocalIds(SAVED_OPPORTUNITIES_KEY) : []
  );
  const [trackingMap, setTrackingMap] = useState<Record<number, {status: TrackingStatus; updated_at: string}>>(() =>
    typeof window !== 'undefined' ? readLocalTracking() : {}
  );
  const [serverNotifications, setServerNotifications] = useState<OpportunityDeadlineNotification[]>([]);
  const [localReadNotifKeys, setLocalReadNotifKeys] = useState<string[]>(() =>
    typeof window !== 'undefined' ? readLocalStringArray(READ_NOTIFS_KEY) : []
  );

  // Full Detail Modal
  const [selectedOpp, setSelectedOpp] = useState<OpportunityRecord | null>(null);
  const [actionToast, setActionToast] = useState<string>('');

  const showToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => {
      setActionToast((prev) => (prev === msg ? '' : prev));
    }, 3000);
  };

  // Load authenticated student state when signed in
  const loadStudentState = useCallback(async () => {
    if (!user) return;
    try {
      const res = await authFetch('/api/public/student/opportunities/state');
      if (res.ok) {
        const d = await res.json();
        if (Array.isArray(d.savedIds)) {
          setSavedIds(d.savedIds);
        }
        if (d.tracking && typeof d.tracking === 'object') {
          setTrackingMap(d.tracking);
        }
        if (Array.isArray(d.notifications)) {
          setServerNotifications(d.notifications);
        }
      }
    } catch {
      // keep existing state gracefully
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      loadStudentState();
    } else {
      setSavedIds(readLocalIds(SAVED_OPPORTUNITIES_KEY));
      setTrackingMap(readLocalTracking());
      setServerNotifications([]);
    }
  }, [user, loadStudentState]);

  const effectiveClosingBefore = useMemo(() => {
    if (closingWindow === '7') return addDaysIso(todayDate, 7);
    if (closingWindow === '30') return addDaysIso(todayDate, 30);
    if (closingWindow === '90') return addDaysIso(todayDate, 90);
    if (closingWindow === 'custom' && customClosingDate) return customClosingDate;
    return '';
  }, [closingWindow, customClosingDate, todayDate]);

  const loadOpportunities = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams();
      if (categoryFilter !== 'All') params.set('scholarship_category', categoryFilter);
      if (countryFilter !== 'All') params.set('country_region', countryFilter);
      if (levelFilter !== 'All') params.set('education_level', levelFilter);
      if (subjectFilter !== 'All') params.set('subject_focus', subjectFilter);
      if (fundingFilter !== 'All') params.set('funding_type', fundingFilter);
      if (statusFilter !== 'All') params.set('deadline_status', statusFilter);
      if (effectiveClosingBefore) params.set('closing_before', effectiveClosingBefore);
      if (workspaceView === 'featured') params.set('featured', '1');
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (sortOrder !== 'default') params.set('sort', sortOrder);
      params.set('include_expired', 'true');

      const res = await apiFetch(`/api/public/opportunities?${params.toString()}`);
      if (!res.ok) {
        setErrorMsg('Unable to load opportunities right now. Please try again shortly.');
        return;
      }
      const d = await res.json();
      if (d.today) setTodayDate(d.today);
      setOpportunities(d.opportunities || []);
      if (d.counts) setCounts(d.counts);
      if (d.dashboard) setDashboard(d.dashboard);
      if (d.facets) {
        if (Array.isArray(d.facets.countries) && d.facets.countries.length > 0) {
          setAvailableCountries(d.facets.countries);
        }
        if (Array.isArray(d.facets.subjects) && d.facets.subjects.length > 0) {
          setAvailableSubjects(Array.from(new Set([...OPPORTUNITY_SUBJECTS, ...d.facets.subjects])));
        }
        if (Array.isArray(d.facets.fundingTypes) && d.facets.fundingTypes.length > 0) {
          setAvailableFundingTypes(Array.from(new Set([...OPPORTUNITY_FUNDING_TYPES, ...d.facets.fundingTypes])));
        }
      }
    } catch {
      setErrorMsg('Network issue while loading verified opportunities.');
    } finally {
      setLoading(false);
    }
  }, [
    categoryFilter,
    countryFilter,
    levelFilter,
    subjectFilter,
    fundingFilter,
    statusFilter,
    effectiveClosingBefore,
    workspaceView,
    searchQuery,
    sortOrder,
  ]);

  // Also cache full active list once for guest deadline alerts
  useEffect(() => {
    apiFetch('/api/public/opportunities?include_expired=true')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.opportunities) setAllActiveCache(d.opportunities);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(loadOpportunities, 160);
    return () => clearTimeout(t);
  }, [loadOpportunities]);

  // Toggle Save / Bookmark
  const handleToggleSave = async (opp: OpportunityRecord) => {
    const currentlySaved = savedIds.includes(opp.id);
    if (user) {
      try {
        const res = await authFetch(`/api/public/student/opportunities/${opp.id}/save`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({saved: !currentlySaved}),
        });
        if (res.ok) {
          const d = await res.json();
          setSavedIds(d.savedIds || []);
          if (Array.isArray(d.notifications)) setServerNotifications(d.notifications);
          onNotificationsChanged?.();
          showToast(!currentlySaved ? `Saved "${opp.title}" to your dashboard.` : `Removed "${opp.title}" from Saved.`);
          return;
        }
      } catch {
        // fallback below
      }
    }
    setSavedIds((prev) => {
      const next = currentlySaved ? prev.filter((x) => x !== opp.id) : [...prev, opp.id];
      writeLocalIds(SAVED_OPPORTUNITIES_KEY, next);
      return next;
    });
    showToast(!currentlySaved ? `Saved "${opp.title}" on this browser.` : `Removed "${opp.title}" from Saved.`);
  };

  // Mark Interested or Applied (or clear)
  const handleSetTracking = async (opp: OpportunityRecord, nextStatus: TrackingStatus | null) => {
    const currentStatus = trackingMap[opp.id]?.status || null;
    const resolvedStatus = currentStatus === nextStatus ? null : nextStatus;

    if (user) {
      try {
        const res = await authFetch(`/api/public/student/opportunities/${opp.id}/tracking`, {
          method: 'PUT',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({status: resolvedStatus}),
        });
        if (res.ok) {
          const d = await res.json();
          setTrackingMap(d.tracking || {});
          if (Array.isArray(d.notifications)) setServerNotifications(d.notifications);
          onNotificationsChanged?.();
          showToast(
            resolvedStatus
              ? `Marked "${opp.title}" as ${resolvedStatus}.`
              : `Cleared application tracking for "${opp.title}".`
          );
          return;
        }
      } catch {
        // fallback below
      }
    }
    setTrackingMap((prev) => {
      const next = {...prev};
      if (!resolvedStatus) {
        delete next[opp.id];
      } else {
        next[opp.id] = {status: resolvedStatus, updated_at: new Date().toISOString()};
      }
      writeLocalTracking(next);
      return next;
    });
    showToast(
      resolvedStatus
        ? `Marked "${opp.title}" as ${resolvedStatus}.`
        : `Cleared tracking status for "${opp.title}".`
    );
  };

  // Compute genuine student deadline alerts (Closing Soon saved or Interested items)
  const deadlineNotifications = useMemo<OpportunityDeadlineNotification[]>(() => {
    if (user) {
      return serverNotifications.filter((n) => !n.is_read);
    }
    const sourcePool = allActiveCache.length > 0 ? allActiveCache : opportunities;
    return sourcePool
      .filter((opp) => {
        const isTracked = savedIds.includes(opp.id) || trackingMap[opp.id]?.status === 'Interested';
        if (!isTracked || opp.deadline_status !== 'Closing Soon' || !opp.deadline) return false;
        const key = `opp_deadline_${opp.id}_${opp.deadline}`;
        return !localReadNotifKeys.includes(key);
      })
      .map((opp) => ({
        key: `opp_deadline_${opp.id}_${opp.deadline}`,
        opportunity_id: opp.id,
        title: opp.title,
        provider: opp.provider,
        deadline: opp.deadline,
        deadline_status: 'Closing Soon' as const,
        days_remaining: opp.days_remaining ?? null,
        tracking_status: trackingMap[opp.id]?.status || ('Saved' as const),
        is_read: false,
      }));
  }, [user, serverNotifications, allActiveCache, opportunities, savedIds, trackingMap, localReadNotifKeys]);

  const dismissNotification = async (key: string) => {
    if (user) {
      try {
        await authFetch('/api/public/student/notifications/read', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({key}),
        });
        setServerNotifications((prev) => prev.map((n) => (n.key === key ? {...n, is_read: true} : n)));
        onNotificationsChanged?.();
        return;
      } catch {
        // ignore
      }
    }
    const next = Array.from(new Set([...localReadNotifKeys, key]));
    setLocalReadNotifKeys(next);
    writeLocalStringArray(READ_NOTIFS_KEY, next);
  };

  // Track real view or official application click without interrupting navigation
  const trackOpportunityEvent = (id: number, action: 'view' | 'apply_click') => {
    const payload = JSON.stringify({action});
    const url = apiUrl(`/api/public/opportunities/${id}/track`);
    if (action === 'apply_click' && typeof navigator !== 'undefined' && navigator.sendBeacon) {
      try {
        const blob = new Blob([payload], {type: 'application/json'});
        if (navigator.sendBeacon(url, blob)) return;
      } catch {
        // fallback to fetch keepalive
      }
    }
    fetch(url, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: payload,
      keepalive: true,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        const patch = (list: OpportunityRecord[]) =>
          list.map((item) =>
            item.id === id ? {...item, view_count: d.view_count, click_count: d.click_count} : item
          );
        setOpportunities(patch);
        setSelectedOpp((prev) =>
          prev && prev.id === id ? {...prev, view_count: d.view_count, click_count: d.click_count} : prev
        );
      })
      .catch(() => {});
  };

  const openDetailModal = (opp: OpportunityRecord) => {
    setSelectedOpp(opp);
    trackOpportunityEvent(opp.id, 'view');
  };

  const displayedOpportunities = useMemo(() => {
    return opportunities.filter((opp) => {
      if (workspaceView === 'saved') return savedIds.includes(opp.id);
      if (workspaceView === 'interested') return trackingMap[opp.id]?.status === 'Interested';
      if (workspaceView === 'applied') return trackingMap[opp.id]?.status === 'Applied';
      return true;
    });
  }, [opportunities, workspaceView, savedIds, trackingMap]);

  const interestedCount = useMemo(
    () => Object.values(trackingMap).filter((v) => v.status === 'Interested').length,
    [trackingMap]
  );
  const appliedCount = useMemo(
    () => Object.values(trackingMap).filter((v) => v.status === 'Applied').length,
    [trackingMap]
  );

  const hasFiltersActive =
    categoryFilter !== 'All' ||
    countryFilter !== 'All' ||
    levelFilter !== 'All' ||
    subjectFilter !== 'All' ||
    fundingFilter !== 'All' ||
    statusFilter !== 'All' ||
    closingWindow !== 'all' ||
    sortOrder !== 'default' ||
    workspaceView !== 'all';

  const activeFilterCount = [
    categoryFilter !== 'All',
    countryFilter !== 'All',
    levelFilter !== 'All',
    subjectFilter !== 'All',
    fundingFilter !== 'All',
    statusFilter !== 'All',
    closingWindow !== 'all',
    workspaceView !== 'all',
  ].filter(Boolean).length;

  const clearFilters = () => {
    setCategoryFilter('All');
    setCountryFilter('All');
    setLevelFilter('All');
    setSubjectFilter('All');
    setFundingFilter('All');
    setStatusFilter('All');
    setClosingWindow('all');
    setCustomClosingDate('');
    setSortOrder('default');
    setWorkspaceView('all');
  };

  const resetSearch = () => {
    setSearchQuery('');
  };

  const resetAll = () => {
    clearFilters();
    resetSearch();
  };

  const renderStatusIndicator = (opp: OpportunityRecord) => {
    const status = opp.deadline_status || (opp.is_expired ? 'Closed' : 'Open');
    if (status === 'Closed') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
          <XCircle className="h-3.5 w-3.5 shrink-0" />
          <span>Closed / Expired</span>
        </span>
      );
    }
    if (status === 'Opening Soon') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2B40B6] tabular-nums">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>
            {typeof opp.days_until_open === 'number' ? `Opens in ${opp.days_until_open}d` : 'Opening Soon'}
          </span>
        </span>
      );
    }
    if (status === 'Closing Soon') {
      const days = typeof opp.days_remaining === 'number' ? opp.days_remaining : null;
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 tabular-nums">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>
            {days === 0 ? 'Closes Today' : days !== null ? `Closing Soon · ${days}d left` : 'Closing Soon'}
          </span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>Open</span>
      </span>
    );
  };

  const renderVerificationMarker = (status: OpportunityRecord['verification_status']) => {
    if (status === 'Verified') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D]">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          <span>Verified Source</span>
        </span>
      );
    }
    if (status === 'Provisional') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>Provisional</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
        <span>Unverified</span>
      </span>
    );
  };

  const activeSpotlightItems =
    spotlightTab === 'featured'
      ? dashboard.featured
      : spotlightTab === 'upcoming'
        ? dashboard.upcomingDeadlines
        : spotlightTab === 'recent'
          ? dashboard.recent
          : dashboard.popular;

  return (
    <div className="space-y-8">
      {/* 1. HERO HEADER & PROMINENT SEARCH */}
      <section className="overflow-hidden rounded-2xl border border-[#0B0B60]/20 bg-gradient-to-br from-[#070B45] via-[#0B0B60] to-[#2B40B6] p-6 sm:p-8 text-white">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#F2D06B]">
              <span>EduTrust Ghana Scholarships &amp; Opportunities Centre</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{counts.total} Verified Listings</span>
              <span aria-hidden="true">·</span>
              <span>Free Student Access</span>
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              Opportunities That Can Change Your Future
            </h1>
            <p className="text-sm sm:text-base leading-relaxed text-slate-200 max-w-2xl">
              Discover verified Ghanaian government awards, international scholarships, TVET support, university funding, internships, and competitions compiled directly from official portals.
            </p>
          </div>

          {onNavigateSection && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onNavigateSection('counselling')}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#070B45] hover:bg-[#F2D06B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Compass className="h-4 w-4" />
                <span>Free Application Guidance</span>
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceView((prev) => (prev === 'saved' ? 'all' : 'saved'))}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
              >
                <Bookmark className="h-4 w-4 text-[#F2D06B]" />
                <span>My Saved ({savedIds.length})</span>
              </button>
            </div>
          )}
        </div>

        {/* Prominent Hero Search Bar + Summary Strip */}
        <div className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="relative lg:col-span-8 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                aria-label="Search scholarships, sponsors, countries, or benefits"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by scholarship name, sponsor, country, programme, or benefit..."
                className="h-12 w-full rounded-xl border border-white/20 bg-white pl-10 pr-4 text-sm text-[#0F172A] placeholder:text-slate-500 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={resetSearch}
                className="inline-flex h-12 items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Search</span>
              </button>
            )}
          </div>

          <div className="lg:col-span-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-center">
              <div className="font-mono text-lg font-bold text-white tabular-nums">{counts.open + counts.closingSoon}</div>
              <div className="text-[11px] text-slate-200">Active Windows</div>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-center">
              <div className="font-mono text-lg font-bold text-[#F2D06B] tabular-nums">{counts.closingSoon}</div>
              <div className="text-[11px] text-slate-200">Closing Soon</div>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-center">
              <div className="font-mono text-lg font-bold text-emerald-300 tabular-nums">
                {interestedCount + appliedCount}
              </div>
              <div className="text-[11px] text-slate-200">Tracked by You</div>
            </div>
          </div>
        </div>
      </section>

      {/* Action Toast */}
      {actionToast && (
        <div
          role="status"
          className="rounded-xl border border-[#15803D]/30 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-[#14532D] flex items-center justify-between gap-2"
        >
          <span>{actionToast}</span>
          <button
            type="button"
            onClick={() => setActionToast('')}
            aria-label="Dismiss message"
            className="text-[#14532D] hover:opacity-75 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 2. SCAM & FRAUD PROTECTION WARNING */}
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-300 bg-white text-amber-800">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <div className="space-y-1 text-xs leading-relaxed text-amber-950">
          <h2 className="font-display text-sm font-bold text-amber-950">
            Protect Yourself Against Scholarship Scams &amp; Fraudulent Fees
          </h2>
          <p>
            Legitimate Ghanaian Government, GETFund, GNPC, MTN, Mastercard Foundation, and international partner scholarships listed on EduTrust Ghana are <strong>100% free to apply for</strong>. Never pay mobile money &ldquo;processing fees,&rdquo; middlemen, or unofficial agents, and always verify application instructions directly on the official sponsoring website.
          </p>
        </div>
      </div>

      {/* 3. STUDENT DEADLINE NOTIFICATIONS (SAVED / INTERESTED CLOSING SOON) */}
      {deadlineNotifications.length > 0 && (
        <div className="rounded-xl border border-[#2B40B6]/25 bg-[#F5F7FB] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#2B40B6]" />
              <h2 className="font-display text-sm font-bold text-[#0F172A]">
                Upcoming Deadlines for Your Tracked Opportunities ({deadlineNotifications.length})
              </h2>
            </div>
            <span className="text-[11px] font-medium text-slate-600">
              {user ? 'Synced to your EduTrust account' : 'Saved on this browser'}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {deadlineNotifications.map((alert) => {
              const targetOpp =
                opportunities.find((o) => o.id === alert.opportunity_id) ||
                allActiveCache.find((o) => o.id === alert.opportunity_id);
              return (
                <div
                  key={alert.key}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="font-semibold text-[#0F172A] truncate">{alert.title}</div>
                    <div className="text-[11px] text-amber-800 font-medium tabular-nums">
                      {alert.tracking_status} · Closes {formatReadableDate(alert.deadline)}
                      {typeof alert.days_remaining === 'number'
                        ? alert.days_remaining === 0
                          ? ' (Today)'
                          : ` (${alert.days_remaining}d left)`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {targetOpp && (
                      <button
                        type="button"
                        onClick={() => openDetailModal(targetOpp)}
                        className="rounded-md bg-[#2B40B6] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                      >
                        Open
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => dismissNotification(alert.key)}
                      aria-label={`Dismiss deadline reminder for ${alert.title}`}
                      className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. DASHBOARD SPOTLIGHTS: FEATURED / UPCOMING DEADLINES / RECENTLY ADDED / POPULAR */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F172A]">
              Opportunity Spotlights
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Curated featured programmes, soonest official deadlines, latest additions, and genuine student interest.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Opportunity spotlight sections"
            className="flex flex-wrap items-center gap-1 rounded-xl bg-[#F5F7FB] p-1 border border-slate-200"
          >
            <button
              type="button"
              role="tab"
              aria-selected={spotlightTab === 'featured'}
              onClick={() => setSpotlightTab('featured')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                spotlightTab === 'featured'
                  ? 'bg-[#0B0B60] text-white'
                  : 'text-slate-700 hover:text-[#0B0B60]'
              }`}
            >
              <Star className="h-3.5 w-3.5" />
              <span>Featured ({dashboard.featured.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={spotlightTab === 'upcoming'}
              onClick={() => setSpotlightTab('upcoming')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                spotlightTab === 'upcoming'
                  ? 'bg-[#0B0B60] text-white'
                  : 'text-slate-700 hover:text-[#0B0B60]'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Upcoming Deadlines ({dashboard.upcomingDeadlines.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={spotlightTab === 'recent'}
              onClick={() => setSpotlightTab('recent')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                spotlightTab === 'recent'
                  ? 'bg-[#0B0B60] text-white'
                  : 'text-slate-700 hover:text-[#0B0B60]'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span>Recently Added ({dashboard.recent.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={spotlightTab === 'popular'}
              onClick={() => setSpotlightTab('popular')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                spotlightTab === 'popular'
                  ? 'bg-[#0B0B60] text-white'
                  : 'text-slate-700 hover:text-[#0B0B60]'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              <span>Popular ({dashboard.popular.length})</span>
            </button>
          </div>
        </div>

        {activeSpotlightItems.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-5 text-xs text-slate-600">
            {spotlightTab === 'popular'
              ? 'Popular opportunities appear here automatically as students view full details and visit official scholarship portals—no synthetic usage counts are used.'
              : spotlightTab === 'upcoming'
                ? 'No dated upcoming deadlines are open right now. Active rolling and annual programmes remain listed in the directory below.'
                : 'No featured opportunities match this view yet.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {activeSpotlightItems.map((item) => {
              const totalUsage = Number(item.view_count || 0) + Number(item.click_count || 0);
              return (
                <div
                  key={`${spotlightTab}-${item.id}`}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-[#F5F7FB]/70 p-4 hover:border-[#2B40B6] transition-colors space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-600">
                      <span className="truncate font-semibold text-[#2B40B6]">
                        {item.scholarship_category || item.opportunity_type}
                      </span>
                      {renderStatusIndicator(item)}
                    </div>
                    <h3 className="font-display text-sm font-bold text-[#0F172A] leading-snug line-clamp-2">
                      {item.title}
                    </h3>
                    <div className="text-xs text-slate-600 truncate">
                      {item.provider} · {item.country_region || 'Ghana'}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 pt-3 text-xs">
                    <span className="font-mono text-[11px] text-slate-700 tabular-nums">
                      {spotlightTab === 'popular' && totalUsage > 0
                        ? `${totalUsage} student interactions`
                        : item.deadline
                          ? `Due ${formatReadableDate(item.deadline)}`
                          : 'Rolling Cycle'}
                    </span>
                    <button
                      type="button"
                      onClick={() => openDetailModal(item)}
                      className="font-semibold text-[#2B40B6] hover:text-[#0B0B60] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      View Details →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. TEN OPPORTUNITY CATEGORIES */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F172A]">
              Explore by Scholarship &amp; Opportunity Category
            </h2>
            <p className="text-xs text-slate-600">
              Select any of the 10 verified opportunity pathways to filter programmes immediately.
            </p>
          </div>
          {categoryFilter !== 'All' && (
            <button
              type="button"
              onClick={() => setCategoryFilter('All')}
              className="text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
            >
              Show All Categories
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {SCHOLARSHIP_CATEGORIES.map((category) => {
            const Icon = CATEGORY_ICONS[category] || Award;
            const active = categoryFilter === category;
            const count = dashboard.categoryCounts[category] ?? 0;
            return (
              <button
                key={category}
                type="button"
                aria-pressed={active}
                onClick={() => setCategoryFilter((prev) => (prev === category ? 'All' : category))}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer min-h-[68px] ${
                  active
                    ? 'border-[#0B0B60] bg-[#0B0B60] text-white'
                    : 'border-slate-200 bg-white text-[#0F172A] hover:border-[#2B40B6]'
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    active ? 'bg-white/15 text-[#F2D06B]' : 'bg-[#F5F7FB] text-[#2B40B6]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold leading-snug">{category}</div>
                  <div
                    className={`mt-1 text-[11px] font-mono tabular-nums ${
                      active ? 'text-[#F2D06B]' : 'text-slate-500'
                    }`}
                  >
                    {count} {count === 1 ? 'listing' : 'listings'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <AdBanner placement="Scholarships & Opportunities" onNavigateSection={onNavigateSection} />

      {/* 6. SEARCH, STUDENT TRACKING WORKSPACE & MULTI-FACET FILTER PANEL */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        {/* Student Workspace & Status Quick Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setWorkspaceView('all')}
              className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                workspaceView === 'all'
                  ? 'border-[#0B0B60] bg-[#0B0B60] text-white'
                  : 'border-slate-200 bg-white text-[#0F172A] hover:border-[#2B40B6]'
              }`}
            >
              All Directory ({counts.total})
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceView((prev) => (prev === 'saved' ? 'all' : 'saved'))}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                workspaceView === 'saved'
                  ? 'border-[#2B40B6] bg-[#2B40B6] text-white'
                  : 'border-slate-200 bg-[#F5F7FB] text-[#0B0B60] hover:border-[#2B40B6]'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span>Saved ({savedIds.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceView((prev) => (prev === 'interested' ? 'all' : 'interested'))}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                workspaceView === 'interested'
                  ? 'border-[#D4AF37] bg-[#D4AF37] text-[#070B45]'
                  : 'border-slate-200 bg-[#F5F7FB] text-[#0F172A] hover:border-[#D4AF37]'
              }`}
            >
              <Heart className="h-3.5 w-3.5" />
              <span>Interested ({interestedCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceView((prev) => (prev === 'applied' ? 'all' : 'applied'))}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                workspaceView === 'applied'
                  ? 'border-[#15803D] bg-[#15803D] text-white'
                  : 'border-slate-200 bg-[#F5F7FB] text-[#15803D] hover:border-[#15803D]'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Applied ({appliedCount})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F5F7FB] px-3 py-1.5 text-xs font-semibold text-[#0F172A] lg:hidden cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#2B40B6]" />
              <span>Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}</span>
              {mobileFiltersOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>

            {searchQuery.trim() && (
              <button
                type="button"
                onClick={resetSearch}
                className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#2B40B6] hover:text-[#2B40B6] cursor-pointer whitespace-nowrap"
              >
                Reset Search
              </button>
            )}
            {hasFiltersActive && (
              <button
                type="button"
                onClick={clearFilters}
                className="min-h-[38px] rounded-lg border border-[#2B40B6]/30 bg-[#EEF2FF] px-3 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Clear Filters
              </button>
            )}
          </div>
        </div>

        {/* 7 Multi-Facet Filters (Country, Study Level, Subject/Programme, Category, Funding Type, Status, Closing Date) */}
        <div className={`${mobileFiltersOpen ? 'grid' : 'hidden lg:grid'} grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Country</label>
            <select
              aria-label="Filter by country"
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">All Countries &amp; Regions</option>
              {availableCountries.map((country) => (
                <option key={country} value={country}>
                  {country}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Study Level</label>
            <select
              aria-label="Filter by study level"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">All Study Levels</option>
              {LEVEL_FILTER_OPTIONS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Subject or Programme</label>
            <select
              aria-label="Filter by subject or programme"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">All Subjects &amp; Programmes</option>
              {availableSubjects.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Scholarship Category</label>
            <select
              aria-label="Filter by scholarship category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">All 10 Categories</option>
              {SCHOLARSHIP_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Funding Type</label>
            <select
              aria-label="Filter by funding type"
              value={fundingFilter}
              onChange={(e) => setFundingFilter(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">All Funding Types</option>
              {availableFundingTypes.map((ft) => (
                <option key={ft} value={ft}>
                  {ft}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Application Status</label>
            <select
              aria-label="Filter by application status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'All' | 'Open' | 'Closing Soon' | 'Opening Soon' | 'Closed')
              }
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="All">All Statuses ({counts.total})</option>
              <option value="Open">Open ({counts.open})</option>
              <option value="Closing Soon">Closing Soon ({counts.closingSoon})</option>
              <option value="Opening Soon">Opening Soon ({counts.openingSoon})</option>
              <option value="Closed">Closed / Expired ({counts.closed})</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Closing Date Window</label>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Filter by closing date window"
                value={closingWindow}
                onChange={(e) => setClosingWindow(e.target.value as 'all' | '7' | '30' | '90' | 'custom')}
                className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
              >
                <option value="all">Any Closing Date</option>
                <option value="7">Within 7 Days</option>
                <option value="30">Within 30 Days</option>
                <option value="90">Within 90 Days</option>
                <option value="custom">On or Before Date...</option>
              </select>
              {closingWindow === 'custom' && (
                <input
                  type="date"
                  aria-label="Custom closing date filter"
                  value={customClosingDate}
                  min={todayDate}
                  onChange={(e) => setCustomClosingDate(e.target.value)}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-2 text-xs text-[#0F172A]"
                />
              )}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Sort Order</label>
            <select
              aria-label="Sort opportunities"
              value={sortOrder}
              onChange={(e) =>
                setSortOrder(e.target.value as 'default' | 'deadline' | 'recent' | 'popular' | 'title_asc')
              }
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#0F172A] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="default">Recommended &amp; Active First</option>
              <option value="deadline">Earliest Deadline First</option>
              <option value="recent">Recently Added</option>
              <option value="popular">Most Popular (Real Usage)</option>
              <option value="title_asc">Title (A–Z)</option>
            </select>
          </div>
        </div>
      </section>

      {/* 7. RESULTS COUNT & MAIN DIRECTORY CARDS */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-medium text-slate-600 tabular-nums">
            Showing <strong className="text-[#0F172A]">{displayedOpportunities.length}</strong>{' '}
            {displayedOpportunities.length === 1 ? 'opportunity' : 'opportunities'}
            {categoryFilter !== 'All' ? ` in ${categoryFilter}` : ''}
          </div>
          {(hasFiltersActive || searchQuery.trim()) && (
            <button
              type="button"
              onClick={resetAll}
              className="text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
            >
              Reset Search &amp; Filters
            </button>
          )}
        </div>

        {errorMsg ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-xs text-red-900 flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={loadOpportunities}
              className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading verified scholarships and opportunities...
          </div>
        ) : displayedOpportunities.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[#F5F7FB] text-[#2B40B6]">
              <Trophy className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h3 className="font-display text-lg font-bold text-[#0F172A]">
                {workspaceView !== 'all'
                  ? `No ${workspaceView === 'saved' ? 'Saved' : workspaceView === 'interested' ? 'Interested' : 'Applied'} Opportunities Match Current Filters`
                  : 'No Verified Opportunities Match Your Current Search'}
              </h3>
              <p className="text-xs text-slate-600">
                {workspaceView !== 'all'
                  ? 'Use the Save, Interested, or Applied controls on any scholarship card to manage your personal tracker here.'
                  : 'Try clearing one or more filters or resetting your search terms. EduTrust Ghana only lists real, verified scholarships and educational programmes.'}
              </p>
            </div>
            {(hasFiltersActive || searchQuery.trim()) && (
              <button
                type="button"
                onClick={resetAll}
                className="min-h-[40px] rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer whitespace-nowrap"
              >
                Show All Opportunities
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {displayedOpportunities.map((opp) => {
              const safeLink = sanitizeExternalUrl(opp.official_link);
              const safeDocUrl = sanitizeExternalUrl(opp.supporting_document_url || '', false, true);
              const isSaved = savedIds.includes(opp.id);
              const currentTrack = trackingMap[opp.id]?.status || null;
              const status = opp.deadline_status || (opp.is_expired ? 'Closed' : 'Open');
              const isClosed = status === 'Closed';
              const hostLabel = safeLink ? getHostnameLabel(safeLink) : '';

              return (
                <article
                  key={opp.id}
                  className={`flex flex-col justify-between rounded-2xl border p-5 sm:p-6 space-y-4 transition-colors ${
                    isClosed
                      ? 'border-slate-200 bg-white/80 opacity-90'
                      : 'border-slate-200 bg-white hover:border-[#2B40B6]'
                  }`}
                >
                  <div className="space-y-3.5">
                    {/* Kicker & Status Line (Zero-Pill Clean Metadata) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5 font-medium text-[#2B40B6]">
                        <span>{opp.scholarship_category || opp.opportunity_type}</span>
                        {Number(opp.is_featured || 0) === 1 && !isClosed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-bold text-[#9A7209]">Featured</span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        {renderStatusIndicator(opp)}
                        {renderVerificationMarker(opp.verification_status)}
                      </div>
                    </div>

                    {/* Title & Sponsor */}
                    <div>
                      <h3 className="font-display text-lg sm:text-xl font-bold leading-snug text-[#0F172A]">
                        <button
                          type="button"
                          onClick={() => openDetailModal(opp)}
                          className="text-left hover:text-[#2B40B6] transition-colors cursor-pointer"
                        >
                          {opp.title}
                        </button>
                      </h3>
                      <p className="mt-1 text-xs font-medium text-slate-600">{opp.provider}</p>
                    </div>

                    {/* Clean Unboxed Key Attributes */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
                      <span>{opp.country_region || opp.location_scope || 'Ghana'}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span>{opp.education_level || 'All Levels'}</span>
                      {opp.subject_focus && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span>{opp.subject_focus}</span>
                        </>
                      )}
                      {opp.funding_type && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-semibold text-[#0B0B60]">{opp.funding_type}</span>
                        </>
                      )}
                    </div>

                    {/* Summary */}
                    <p className="text-sm leading-relaxed text-slate-600 line-clamp-3">{opp.description}</p>

                    {/* Structured Key Dates & Benefits Block */}
                    <div className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-4 text-xs leading-relaxed text-slate-700 space-y-2">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <span className="text-[11px] font-semibold text-slate-500 block">Application Deadline</span>
                          <span className={`font-mono font-semibold tabular-nums ${isClosed ? 'text-red-700' : 'text-[#0F172A]'}`}>
                            {opp.deadline ? formatReadableDate(opp.deadline) : 'Annual / Rolling Portal'}
                          </span>
                        </div>
                        {opp.opening_date && (
                          <div>
                            <span className="text-[11px] font-semibold text-slate-500 block">Opening Date</span>
                            <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                              {formatReadableDate(opp.opening_date)}
                            </span>
                          </div>
                        )}
                      </div>
                      {opp.deadline_note && (
                        <p className="text-[11px] text-slate-600">{opp.deadline_note}</p>
                      )}
                      {opp.benefits && (
                        <div className="pt-1 border-t border-slate-200/80">
                          <strong className="text-[#0F172A]">Benefits: </strong>
                          <span className="line-clamp-2">{opp.benefits}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Student Tracking Controls + Official Portal Actions */}
                  <div className="space-y-3 border-t border-slate-100 pt-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleSave(opp)}
                          aria-pressed={isSaved}
                          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                            isSaved
                              ? 'border-[#0B0B60] bg-[#0B0B60] text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-[#2B40B6] hover:text-[#2B40B6]'
                          }`}
                        >
                          <Bookmark className="h-3.5 w-3.5" />
                          <span>{isSaved ? 'Saved' : 'Save'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSetTracking(opp, 'Interested')}
                          aria-pressed={currentTrack === 'Interested'}
                          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                            currentTrack === 'Interested'
                              ? 'border-[#D4AF37] bg-[#D4AF37] text-[#070B45]'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-[#D4AF37]'
                          }`}
                        >
                          <Heart className="h-3.5 w-3.5" />
                          <span>Interested</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSetTracking(opp, 'Applied')}
                          aria-pressed={currentTrack === 'Applied'}
                          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                            currentTrack === 'Applied'
                              ? 'border-[#15803D] bg-[#15803D] text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-[#15803D] hover:text-[#15803D]'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Applied</span>
                        </button>
                      </div>

                      {safeDocUrl && (
                        <a
                          href={apiUrl(safeDocUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-[#2B40B6] hover:underline"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>{opp.supporting_document_name || 'Guide PDF'}</span>
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openDetailModal(opp)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F5F7FB] px-3.5 py-2 text-xs font-semibold text-[#0B0B60] hover:border-[#2B40B6] hover:bg-white transition-colors cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>View Full Details</span>
                      </button>

                      {safeLink && (
                        <a
                          href={safeLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => trackOpportunityEvent(opp.id, 'apply_click')}
                          title={`Official portal: ${hostLabel}`}
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors ${
                            isClosed
                              ? 'bg-slate-600 hover:bg-slate-800'
                              : 'bg-[#2B40B6] hover:bg-[#0B0B60]'
                          }`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>{isClosed ? 'Official Notice (Closed)' : 'Apply on Official Site'}</span>
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 8. OFFICIAL VERIFICATION GUIDANCE FOOTER */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 text-xs leading-relaxed text-slate-600 space-y-2">
        <h2 className="font-display text-sm font-bold text-[#0F172A]">
          Official Scholarship Verification &amp; Student Safety Standards
        </h2>
        <p>
          EduTrust Ghana prioritises official government, university, foundation, and bilateral scholarship websites including Ghana Scholarships Authority (<span className="font-mono">scholarships.gov.gh</span>), GETFund (<span className="font-mono">scholarships.getfund.gov.gh</span>), MTN Ghana Foundation, GNPC Foundation, Mastercard Foundation partner universities, CTVET/YEA/NEIP, Chevening, Commonwealth CSC UK, and Erasmus+.
        </p>
        <p>
          Closed programmes remain clearly marked so students never waste effort on expired intake windows, and Provisional or Unverified flags signal when an institutional cycle is awaiting updated confirmation.
        </p>
      </section>

      {/* FULL OPPORTUNITY DETAIL MODAL */}
      {selectedOpp && (() => {
        const safeLink = sanitizeExternalUrl(selectedOpp.official_link);
        const safeDocUrl = sanitizeExternalUrl(selectedOpp.supporting_document_url || '', false, true);
        const isSaved = savedIds.includes(selectedOpp.id);
        const currentTrack = trackingMap[selectedOpp.id]?.status || null;
        const status = selectedOpp.deadline_status || (selectedOpp.is_expired ? 'Closed' : 'Open');
        const isClosed = status === 'Closed';
        const hostLabel = safeLink ? getHostnameLabel(safeLink) : '';

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="opportunity-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#070B45]/60 p-3 sm:p-5 overflow-y-auto"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedOpp(null);
            }}
          >
            <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
              {/* Modal Top Bar */}
              <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-[#2B40B6]">
                      {selectedOpp.scholarship_category || selectedOpp.opportunity_type}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    {renderStatusIndicator(selectedOpp)}
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    {renderVerificationMarker(selectedOpp.verification_status)}
                  </div>
                  <h2
                    id="opportunity-modal-title"
                    className="font-display text-lg sm:text-xl font-bold text-[#0F172A] leading-snug"
                  >
                    {selectedOpp.title}
                  </h2>
                  <p className="text-xs font-medium text-slate-600">{selectedOpp.provider}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOpp(null)}
                  aria-label="Close scholarship details"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 sm:p-6 space-y-5">
                {isClosed && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900">
                    <strong>Closed / Expired Cycle:</strong> This application deadline has passed. Review requirements below to prepare for the next official announcement window.
                  </div>
                )}

                {selectedOpp.verification_status !== 'Verified' && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                    <strong>Verification Notice ({selectedOpp.verification_status}):</strong> Confirm dates, requirements, and portal links directly with the sponsoring organisation before submitting personal documents.
                  </div>
                )}

                {/* Key Fact Grid */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 rounded-xl border border-slate-200 bg-[#F5F7FB] p-4 text-xs">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 block">Country / Location</span>
                    <span className="font-semibold text-[#0F172A]">
                      {selectedOpp.country_region || 'Ghana'} ({selectedOpp.location_scope || 'Local (Ghana)'})
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 block">Study Level</span>
                    <span className="font-semibold text-[#0F172A]">{selectedOpp.education_level || 'All Levels'}</span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 block">Eligible Programmes</span>
                    <span className="font-semibold text-[#0F172A]">
                      {selectedOpp.subject_focus || 'All Subjects / Open'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 block">Funding Type</span>
                    <span className="font-semibold text-[#0B0B60]">
                      {selectedOpp.funding_type || selectedOpp.opportunity_type}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 block">Application Opening Date</span>
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {selectedOpp.opening_date ? formatReadableDate(selectedOpp.opening_date) : 'Check official portal'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 block">Application Deadline</span>
                    <span className={`font-mono font-semibold tabular-nums ${isClosed ? 'text-red-700' : 'text-[#0F172A]'}`}>
                      {selectedOpp.deadline ? formatReadableDate(selectedOpp.deadline) : 'Annual / Rolling Window'}
                    </span>
                  </div>
                </div>

                {selectedOpp.deadline_note && (
                  <p className="text-xs text-slate-600">
                    <CalendarClock className="inline h-3.5 w-3.5 mr-1.5 text-[#2B40B6]" />
                    <strong>Cycle Note:</strong> {selectedOpp.deadline_note}
                  </p>
                )}

                <div className="space-y-4 text-sm leading-relaxed text-slate-700">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#0F172A] mb-1">Overview</h3>
                    <p>{selectedOpp.description}</p>
                  </div>

                  {selectedOpp.benefits && (
                    <div>
                      <h3 className="font-display text-sm font-bold text-[#0F172A] mb-1">
                        Benefits &amp; Financial Coverage
                      </h3>
                      <p>{selectedOpp.benefits}</p>
                    </div>
                  )}

                  {selectedOpp.eligibility && (
                    <div>
                      <h3 className="font-display text-sm font-bold text-[#0F172A] mb-1">
                        Eligibility Requirements
                      </h3>
                      <p>{selectedOpp.eligibility}</p>
                    </div>
                  )}

                  {selectedOpp.requirements && (
                    <div>
                      <h3 className="font-display text-sm font-bold text-[#0F172A] mb-1">
                        Required Documents
                      </h3>
                      <p>{selectedOpp.requirements}</p>
                    </div>
                  )}

                  {selectedOpp.application_instructions && (
                    <div>
                      <h3 className="font-display text-sm font-bold text-[#0F172A] mb-1">
                        Application Instructions
                      </h3>
                      <p>{selectedOpp.application_instructions}</p>
                    </div>
                  )}

                  {(selectedOpp.contact_info || selectedOpp.source_of_info) && (
                    <div className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-4 text-xs space-y-1.5">
                      {selectedOpp.contact_info && (
                        <div className="flex items-start gap-2">
                          <Mail className="h-3.5 w-3.5 text-[#2B40B6] mt-0.5 shrink-0" />
                          <div>
                            <strong className="text-[#0F172A]">Sponsor Contact Information: </strong>
                            <span>{selectedOpp.contact_info}</span>
                          </div>
                        </div>
                      )}
                      {selectedOpp.source_of_info && (
                        <div className="flex items-start gap-2">
                          <ShieldCheck className="h-3.5 w-3.5 text-[#15803D] mt-0.5 shrink-0" />
                          <div>
                            <strong className="text-[#0F172A]">Verified Official Source: </strong>
                            <span>{selectedOpp.source_of_info}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Modal Actions Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleSave(selectedOpp)}
                      aria-pressed={isSaved}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        isSaved
                          ? 'border-[#0B0B60] bg-[#0B0B60] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-[#2B40B6]'
                      }`}
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      <span>{isSaved ? 'Saved' : 'Save Scholarship'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetTracking(selectedOpp, 'Interested')}
                      aria-pressed={currentTrack === 'Interested'}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        currentTrack === 'Interested'
                          ? 'border-[#D4AF37] bg-[#D4AF37] text-[#070B45]'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-[#D4AF37]'
                      }`}
                    >
                      <Heart className="h-3.5 w-3.5" />
                      <span>Interested</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetTracking(selectedOpp, 'Applied')}
                      aria-pressed={currentTrack === 'Applied'}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        currentTrack === 'Applied'
                          ? 'border-[#15803D] bg-[#15803D] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-[#15803D]'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Applied</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {safeDocUrl && (
                      <a
                        href={apiUrl(safeDocUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-3.5 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#F5F7FB]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{selectedOpp.supporting_document_name || 'Download Supporting Doc'}</span>
                      </a>
                    )}
                    {safeLink && (
                      <a
                        href={safeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => trackOpportunityEvent(selectedOpp.id, 'apply_click')}
                        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors ${
                          isClosed ? 'bg-slate-600 hover:bg-slate-800' : 'bg-[#2B40B6] hover:bg-[#0B0B60]'
                        }`}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>
                          {isClosed ? `Official Portal (${hostLabel})` : `Apply on ${hostLabel}`}
                        </span>
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
