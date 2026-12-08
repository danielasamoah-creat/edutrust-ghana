import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowRight,
  Bell,
  BookOpen,
  Building2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Compass,
  ExternalLink,
  FlaskConical,
  GraduationCap,
  Headset,
  Layers,
  LogOut,
  Menu,
  Scale,
  School as SchoolIcon,
  Search,
  Shield,
  Signpost,
  SlidersHorizontal,
  Trophy,
  User,
  UserCircle2,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import type {AuthUser, DirectorySection, PlatformAnnouncement, Programme, School} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {apiFetch} from '../utils/apiConfig';
import {pushBackInterceptor} from '../utils/nativeBridge';
import {PWAInstallButton} from './PWAInstallButton';

export const OFFICIAL_LOGO_SRC =
  '/assets/aistudio/WhatsApp_Image_2026-12-02_at_1.20.00_PM_48ae48d9.jpeg';

export type MainSection =
  | 'home'
  | 'schools'
  | 'results-checker'
  | 'guidance'
  | 'counselling'
  | 'learning-centre'
  | 'opportunities'
  | 'prospectus'
  | 'my-space'
  | 'help'
  | 'admin';

export interface SearchNavigateOptions {
  query?: string;
  region?: string;
  sectionTab?: DirectorySection | 'All';
  schoolId?: number;
}

interface AppShellProps {
  section: MainSection;
  schoolsSectionTab: DirectorySection | 'All';
  schoolsViewMode: 'directory' | 'compare';
  user: AuthUser | null;
  announcements: PlatformAnnouncement[];
  programmes: Programme[];
  supportPhone?: string;
  supportEmail?: string;
  onNavigate: (target: string, options?: SearchNavigateOptions) => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  footerSlot?: React.ReactNode;
  children: React.ReactNode;
}

interface DrawerNavItem {
  id: string;
  target: string;
  label: string;
  icon: LucideIcon;
  match: () => boolean;
}

export function formatRoleLabel(role: AuthUser['role']): string {
  switch (role) {
    case 'super_admin':
      return 'Super Administrator';
    case 'admin':
      return 'Administrator';
    case 'content_manager':
      return 'Content Manager';
    case 'counsellor':
      return 'Counsellor';
    case 'teacher':
      return 'Teacher';
    case 'viewer':
      return 'Staff Viewer';
    default:
      return 'Student Account';
  }
}

/** Solid gold user silhouette icon matching the approved reference Staff Portal button */
const GoldUserIcon: React.FC<{className?: string}> = ({className = 'h-[18px] w-[18px]'}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <circle cx="12" cy="8" r="4.2" fill="#FACC15" />
    <path
      d="M4.2 20.2C4.2 16.5 7.7 13.8 12 13.8C16.3 13.8 19.8 16.5 19.8 20.2C19.8 20.9 19.2 21.4 18.5 21.4H5.5C4.8 21.4 4.2 20.9 4.2 20.2Z"
      fill="#FACC15"
    />
  </svg>
);

/** Filled circular blue compass icon for active Discover destination matching reference */
const DiscoverCompassIcon: React.FC<{active: boolean}> = ({active}) =>
  active ? (
    <svg viewBox="0 0 28 28" className="h-[26px] w-[26px] shrink-0" aria-hidden="true">
      <circle cx="14" cy="14" r="12.5" fill="#0F5EF7" />
      <path d="M18.6 9.4L15.8 15.8L9.4 18.6L12.2 12.2L18.6 9.4Z" fill="#FFFFFF" />
      <circle cx="14" cy="14" r="1.4" fill="#0F5EF7" />
    </svg>
  ) : (
    <Compass className="h-[25px] w-[25px] shrink-0 text-[#0A1662]" strokeWidth={1.9} />
  );

export const AppShell: React.FC<AppShellProps> = ({
  section,
  schoolsSectionTab,
  schoolsViewMode,
  user,
  announcements,
  programmes,
  supportPhone,
  supportEmail,
  onNavigate,
  onOpenAuth,
  onLogout,
  footerSlot,
  children,
}) => {
  const isStaffUser = Boolean(user && user.role !== 'public_user');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  // Global search state
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchSchools, setSearchSchools] = useState<School[]>([]);
  const [searchingSchools, setSearchingSchools] = useState(false);

  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const mobileSearchContainerRef = useRef<HTMLDivElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);
  const notifContainerRef = useRef<HTMLDivElement | null>(null);
  const profileContainerRef = useRef<HTMLDivElement | null>(null);

  // Lock body scroll when drawer is open
  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);

  // Focus mobile search input when expanded
  useEffect(() => {
    if (mobileSearchOpen) {
      const t = setTimeout(() => mobileSearchInputRef.current?.focus(), 60);
      return () => clearTimeout(t);
    }
  }, [mobileSearchOpen]);

  // Close popovers on outside click or Escape
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const insideDesktopSearch =
        searchContainerRef.current && searchContainerRef.current.contains(target);
      const insideMobileSearch =
        mobileSearchContainerRef.current && mobileSearchContainerRef.current.contains(target);
      if (!insideDesktopSearch && !insideMobileSearch) {
        setSearchFocused(false);
      }
      if (notifContainerRef.current && !notifContainerRef.current.contains(target)) {
        setNotificationsOpen(false);
      }
      if (profileContainerRef.current && !profileContainerRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchFocused(false);
        setNotificationsOpen(false);
        setProfileOpen(false);
        setDrawerOpen(false);
        setMobileSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  // Android hardware back button support for open overlays
  useEffect(() => {
    if (!drawerOpen && !mobileSearchOpen && !notificationsOpen && !profileOpen && !searchFocused) {
      return;
    }
    return pushBackInterceptor(() => {
      if (drawerOpen) {
        setDrawerOpen(false);
        return true;
      }
      if (notificationsOpen) {
        setNotificationsOpen(false);
        return true;
      }
      if (profileOpen) {
        setProfileOpen(false);
        return true;
      }
      if (mobileSearchOpen) {
        setMobileSearchOpen(false);
        setSearchFocused(false);
        return true;
      }
      if (searchFocused) {
        setSearchFocused(false);
        return true;
      }
      return false;
    });
  }, [drawerOpen, mobileSearchOpen, notificationsOpen, profileOpen, searchFocused]);

  // Debounced live query to /api/public/schools for Global Search
  useEffect(() => {
    const trimmed = globalQuery.trim();
    if (trimmed.length < 2) {
      setSearchSchools([]);
      setSearchingSchools(false);
      return;
    }
    let active = true;
    setSearchingSchools(true);
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(
          `/api/public/schools?directory_section=All&limit=5&q=${encodeURIComponent(trimmed)}`
        );
        if (!active) return;
        if (res.ok) {
          const data = await res.json();
          setSearchSchools(Array.isArray(data.schools) ? data.schools : []);
        } else {
          setSearchSchools([]);
        }
      } catch {
        if (active) setSearchSchools([]);
      } finally {
        if (active) setSearchingSchools(false);
      }
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [globalQuery]);

  const matchingProgrammes = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return programmes.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 3);
  }, [globalQuery, programmes]);

  const matchingRegions = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const regions = [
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
    return regions.filter((r) => r.toLowerCase().includes(q)).slice(0, 3);
  }, [globalQuery]);

  const matchingServices = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const services = [
      {label: 'Find Schools (Full Directory)', target: 'schools-all', keywords: 'school directory institutions shs tvet find'},
      {label: 'Learning Centre (Notes & Revision)', target: 'learning-centre', keywords: 'learning notes past questions video revision'},
      {label: 'Exams & Practice (BECE & WASSCE)', target: 'results-checker', keywords: 'bece wassce waec results timetable exam practice'},
      {label: 'Career Guidance & Counselling', target: 'counselling', keywords: 'career counselling advisor appointment guidance'},
      {label: 'STEM & TVET Opportunities', target: 'stem', keywords: 'stem tvet robotics engineering technical vocational'},
      {label: 'Scholarships & Opportunities', target: 'opportunities', keywords: 'scholarships grants bursaries internships'},
      {label: 'Programmes & Selection Checkers', target: 'tools', keywords: 'bece selection aggregate subject combinations programmes'},
      {label: 'Admission & Prospectus Centre', target: 'prospectus', keywords: 'admission prospectus checklist reporting'},
      {label: 'My Space (Profile & Progress)', target: 'my-space', keywords: 'my space profile bookmarks saved progress account'},
      {label: 'Help & Support', target: 'help', keywords: 'help support policy privacy faq'},
    ];
    return services
      .filter((s) => s.label.toLowerCase().includes(q) || s.keywords.includes(q))
      .slice(0, 3);
  }, [globalQuery]);

  const drawerGroups: Array<{heading: string; items: DrawerNavItem[]}> = [
    {
      heading: 'Main Navigation',
      items: [
        {
          id: 'discover',
          target: 'home',
          label: 'Discover',
          icon: Compass,
          match: () => section === 'home',
        },
        {
          id: 'schools-all',
          target: 'schools-all',
          label: 'Find Schools',
          icon: SchoolIcon,
          match: () => section === 'schools' && schoolsViewMode === 'directory' && schoolsSectionTab === 'All',
        },
        {
          id: 'learning-centre',
          target: 'learning-centre',
          label: 'Learning Centre',
          icon: BookOpen,
          match: () => section === 'learning-centre',
        },
        {
          id: 'exams',
          target: 'results-checker',
          label: 'Exams & Practice',
          icon: ClipboardCheck,
          match: () => section === 'results-checker',
        },
        {
          id: 'my-space',
          target: 'my-space',
          label: 'My Space',
          icon: User,
          match: () => section === 'my-space',
        },
      ],
    },
    {
      heading: 'Directories & Institutions',
      items: [
        {
          id: 'schools-shs',
          target: 'schools-shs',
          label: 'Senior High Schools (SHS)',
          icon: Layers,
          match: () => section === 'schools' && schoolsViewMode === 'directory' && schoolsSectionTab === 'SHS',
        },
        {
          id: 'schools-stem',
          target: 'schools-stem',
          label: 'STEM Schools',
          icon: FlaskConical,
          match: () => section === 'schools' && schoolsViewMode === 'directory' && schoolsSectionTab === 'STEM',
        },
        {
          id: 'schools-tvet',
          target: 'schools-tvet',
          label: 'TVET Institutions',
          icon: Wrench,
          match: () => section === 'schools' && schoolsViewMode === 'directory' && schoolsSectionTab === 'TVET',
        },
        {
          id: 'schools-tu',
          target: 'schools-tu',
          label: 'Technical Universities',
          icon: GraduationCap,
          match: () =>
            section === 'schools' &&
            schoolsViewMode === 'directory' &&
            schoolsSectionTab === 'Technical University',
        },
        {
          id: 'schools-other',
          target: 'schools-other',
          label: 'Other Institutions',
          icon: Building2,
          match: () =>
            section === 'schools' &&
            schoolsViewMode === 'directory' &&
            schoolsSectionTab === 'Other Institutions',
        },
        {
          id: 'schools-compare',
          target: 'schools-compare',
          label: 'Compare Schools',
          icon: Scale,
          match: () => section === 'schools' && schoolsViewMode === 'compare',
        },
      ],
    },
    {
      heading: 'Guidance & Opportunities',
      items: [
        {
          id: 'counselling',
          target: 'counselling',
          label: 'Career Guidance & Counselling',
          icon: Signpost,
          match: () => section === 'counselling',
        },
        {
          id: 'guidance',
          target: 'guidance',
          label: 'Programmes & Selection Tools',
          icon: SlidersHorizontal,
          match: () => section === 'guidance',
        },
        {
          id: 'opportunities',
          target: 'opportunities',
          label: 'Scholarships & Opportunities',
          icon: Trophy,
          match: () => section === 'opportunities',
        },
        {
          id: 'prospectus',
          target: 'prospectus',
          label: 'Admission & Prospectus Centre',
          icon: ClipboardList,
          match: () => section === 'prospectus',
        },
      ],
    },
    {
      heading: 'Support & Portal',
      items: [
        {
          id: 'help',
          target: 'help',
          label: 'Help & Support',
          icon: Headset,
          match: () => section === 'help',
        },
        ...(isStaffUser
          ? [
              {
                id: 'admin',
                target: 'admin',
                label: 'Administration Centre',
                icon: Shield,
                match: () => section === 'admin',
              },
            ]
          : []),
      ],
    },
  ];

  const handleNavClick = (target: string, options?: SearchNavigateOptions) => {
    setDrawerOpen(false);
    setNotificationsOpen(false);
    setProfileOpen(false);
    setSearchFocused(false);
    setMobileSearchOpen(false);
    onNavigate(target, options);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = globalQuery.trim();
    setSearchFocused(false);
    setMobileSearchOpen(false);
    if (!trimmed) {
      onNavigate('schools-all');
      return;
    }
    const exactRegion = matchingRegions.find((r) => r.toLowerCase() === trimmed.toLowerCase());
    if (exactRegion) {
      onNavigate('schools-all', {sectionTab: 'All', region: exactRegion});
      return;
    }
    onNavigate('schools-all', {query: trimmed, sectionTab: 'All'});
  };

  const showSearchDropdown = searchFocused && globalQuery.trim().length >= 2;
  const hasSearchResults =
    searchSchools.length > 0 ||
    matchingRegions.length > 0 ||
    matchingProgrammes.length > 0 ||
    matchingServices.length > 0;

  const firstName = user?.full_name?.trim().split(/\s+/)[0] || 'Account';
  const notificationCount = announcements.length;

  const renderSearchDropdown = () => (
    <div
      role="listbox"
      aria-label="Search suggestions"
      className="absolute left-0 right-0 top-[calc(100%+0.4rem)] z-50 max-h-[70vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
    >
      {searchingSchools && !hasSearchResults ? (
        <div className="px-3 py-4 text-xs text-slate-500">
          Searching institutions, regions, and programmes…
        </div>
      ) : !hasSearchResults ? (
        <div className="px-3 py-4 text-xs text-slate-500">
          No instant matches for &ldquo;{globalQuery.trim()}&rdquo;. Press Enter to search the full directory.
        </div>
      ) : (
        <div className="space-y-2">
          {searchSchools.length > 0 && (
            <div>
              <p className="px-3 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Institutions
              </p>
              {searchSchools.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    setGlobalQuery('');
                    handleNavClick('schools-all', {
                      schoolId: sc.id,
                      sectionTab: sc.directory_section || 'All',
                    });
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition-colors hover:bg-slate-50 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{sc.name}</p>
                    <p className="truncate text-[11px] text-slate-500">
                      {sc.region} · {sc.directory_section}
                      {sc.category ? ` · ${sc.category}` : ''}
                    </p>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>
              ))}
            </div>
          )}

          {matchingRegions.length > 0 && (
            <div>
              <p className="px-3 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Regions
              </p>
              {matchingRegions.map((reg) => (
                <button
                  key={reg}
                  type="button"
                  onClick={() => {
                    setGlobalQuery('');
                    handleNavClick('schools-all', {region: reg, sectionTab: 'All'});
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
                >
                  <span className="font-medium">Schools in {reg} Region</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>
              ))}
            </div>
          )}

          {matchingProgrammes.length > 0 && (
            <div>
              <p className="px-3 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Programmes
              </p>
              {matchingProgrammes.map((prog) => (
                <button
                  key={prog.id}
                  type="button"
                  onClick={() => {
                    setGlobalQuery('');
                    handleNavClick('schools-all', {query: prog.name, sectionTab: 'All'});
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
                >
                  <span className="truncate font-medium">{prog.name}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>
              ))}
            </div>
          )}

          {matchingServices.length > 0 && (
            <div>
              <p className="px-3 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Platform Sections
              </p>
              {matchingServices.map((srv) => (
                <button
                  key={srv.target}
                  type="button"
                  onClick={() => {
                    setGlobalQuery('');
                    handleNavClick(srv.target);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs text-[#0F5EF7] transition-colors hover:bg-blue-50/70 cursor-pointer"
                >
                  <span className="truncate font-semibold">{srv.label}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </button>
              ))}
            </div>
          )}

          <div className="border-t border-slate-100 pt-1.5">
            <button
              type="button"
              onClick={() => {
                const q = globalQuery.trim();
                handleNavClick('schools-all', {query: q, sectionTab: 'All'});
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-[#0A1662] hover:bg-slate-100 cursor-pointer"
            >
              <span>Search all institutions for &ldquo;{globalQuery.trim()}&rdquo;</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-[#0F172A] flex flex-col">
      {/* Unified Slide-Over Navigation Drawer (Opened via Top-Left Hamburger on ALL Devices) */}
      {drawerOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Main Navigation Menu"
        >
          <div
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-[#04104F]/55 backdrop-blur-[2px] transition-opacity"
            aria-hidden="true"
          />

          <aside className="relative z-10 flex h-full w-[292px] max-w-[86vw] flex-col bg-gradient-to-b from-[#041366] via-[#071D7A] to-[#05145B] text-white shadow-2xl pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)]">
            {/* Subtle Ghana national accent strip */}
            <div className="flex h-1 w-full shrink-0" aria-hidden="true">
              <div className="flex-1 bg-[#E51A1A]" />
              <div className="flex-1 bg-[#FCD116]" />
              <div className="flex-1 bg-[#00843D]" />
            </div>

            {/* Drawer Header with Official Logo */}
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5">
              <button
                type="button"
                onClick={() => handleNavClick('home')}
                className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-0.5 shadow-sm">
                  <img
                    src={OFFICIAL_LOGO_SRC}
                    alt="EduTrust Ghana official logo"
                    className="h-full w-full object-contain rounded-lg"
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-extrabold tracking-tight text-white">
                    EduTrust <span className="text-[#FFD400]">Ghana</span>
                  </p>
                  <p className="truncate text-[10px] italic text-blue-100/85">
                    Your Trusted Partner in Education.
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-200 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Drawer Groups */}
            <nav aria-label="Full platform navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
              {drawerGroups.map((group) => (
                <div key={group.heading}>
                  <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-blue-200/70">
                    {group.heading}
                  </p>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = item.match();
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleNavClick(item.target)}
                          aria-current={active ? 'page' : undefined}
                          className={`flex w-full min-h-[42px] items-center gap-3 rounded-xl px-3 py-2 text-left text-[13px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0F5EF7] text-white shadow-sm'
                              : 'text-slate-100 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <Icon
                            className={`h-4 w-4 shrink-0 ${active ? 'text-[#FFD400]' : 'text-blue-200'}`}
                          />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>

            {/* Drawer Footer */}
            <div className="shrink-0 space-y-2 border-t border-white/10 px-4 py-3.5">
              <div className="flex justify-center">
                <PWAInstallButton variant="dark" />
              </div>

              {user ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => handleNavClick('my-space')}
                    className="flex w-full items-center gap-2.5 rounded-xl bg-white/10 px-3 py-2 text-left transition-colors hover:bg-white/15 cursor-pointer"
                  >
                    <UserCircle2 className="h-5 w-5 shrink-0 text-[#FFD400]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-white">{user.full_name}</p>
                      <p className="truncate text-[10px] text-blue-100/80">{formatRoleLabel(user.role)}</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onLogout();
                    }}
                    className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-white/15 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenAuth();
                  }}
                  className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#FFD400] px-3 py-2 text-xs font-bold text-[#041366] transition-colors hover:bg-[#ffe042] cursor-pointer"
                >
                  <User className="h-4 w-4 shrink-0" />
                  <span>Staff Portal / Sign In</span>
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* EXACT TOP HEADER ARRANGEMENT FROM APPROVED REFERENCE IMAGE */}
      <header className="no-print sticky top-0 z-40 border-b border-slate-100 bg-white/98 backdrop-blur-md pt-[env(safe-area-inset-top,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]">
        <div className="mx-auto flex h-[66px] sm:h-[74px] max-w-[1280px] items-center justify-between gap-2 px-3 sm:gap-3 sm:px-5 lg:px-6">
          {/* 1. Hamburger -> 2. Vertical Divider -> 3. Official Logo -> Thin Navy Divider -> 4. EduTrust Ghana (Bold Navy) + 5. Italic Tagline */}
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3 md:flex-initial md:shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open main navigation menu"
              aria-expanded={drawerOpen}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#0A1662] transition-colors hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="h-6 w-6" strokeWidth={2.6} />
            </button>

            {/* Vertical divider after hamburger */}
            <span aria-hidden="true" className="h-7 sm:h-8 w-px shrink-0 bg-slate-200" />

            <button
              type="button"
              onClick={() => handleNavClick('home')}
              className="flex min-w-0 items-center gap-2 sm:gap-2.5 text-left cursor-pointer group"
            >
              <img
                src={OFFICIAL_LOGO_SRC}
                alt="EduTrust Ghana official logo"
                className="h-9 w-9 sm:h-11 sm:w-11 shrink-0 object-contain"
              />
              {/* Thin navy vertical divider between logo and brand wordmark (matching reference) */}
              <span
                aria-hidden="true"
                className="hidden h-7 sm:block sm:h-8 w-[1.5px] shrink-0 bg-[#0A1662]/75"
              />
              <div className="min-w-0 leading-[1.12]">
                <span className="block truncate font-display text-[14.5px] sm:text-[17px] lg:text-[21px] font-extrabold tracking-tight text-[#0A1662] group-hover:text-[#0F5EF7] transition-colors">
                  EduTrust Ghana
                </span>
                <span className="block truncate text-[9.5px] sm:text-[10.5px] lg:text-[11.5px] italic font-medium text-[#0A1662]/85">
                  Your Trusted Partner in Education.
                </span>
              </div>
            </button>
          </div>

          {/* 6. Pill Search Bar (Inline on Tablet, Laptop, Desktop) */}
          <div
            ref={searchContainerRef}
            className="relative hidden min-w-0 flex-1 max-w-[410px] lg:max-w-[460px] md:block mx-2 lg:mx-4"
          >
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-[#1A2968]"
                strokeWidth={2}
                aria-hidden="true"
              />
              <input
                type="search"
                value={globalQuery}
                onChange={(e) => {
                  setGlobalQuery(e.target.value);
                  setSearchFocused(true);
                }}
                onFocus={() => setSearchFocused(true)}
                placeholder="Search schools, regions, programmes..."
                aria-label="Search schools, regions, programmes"
                className="h-11 w-full rounded-full border border-[#DCE3EE] bg-[#F2F5FA] pl-11 pr-9 text-[13.5px] text-[#0A1662] placeholder:text-[#23326D]/80 transition-colors focus:border-[#0F5EF7] focus:bg-white focus:outline-none"
              />
              {globalQuery && (
                <button
                  type="button"
                  onClick={() => setGlobalQuery('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </form>
            {showSearchDropdown && renderSearchDropdown()}
          </div>

          {/* Right Group: Mobile Search Toggle + 7. Notification Bell + 8. Navy Staff Portal Button w/ Gold User Icon */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {/* Mobile Search Icon Toggle */}
            <button
              type="button"
              onClick={() => setMobileSearchOpen((v) => !v)}
              aria-label="Toggle search bar"
              aria-expanded={mobileSearchOpen}
              className={`flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full transition-colors md:hidden cursor-pointer ${
                mobileSearchOpen
                  ? 'bg-blue-50 text-[#0F5EF7]'
                  : 'bg-[#F2F5FA] text-[#0A1662] hover:bg-slate-200/70'
              }`}
            >
              {mobileSearchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
            </button>

            {/* 7. Notification Bell with Red Badge (only when real count > 0) */}
            <div ref={notifContainerRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotificationsOpen((v) => !v);
                  setProfileOpen(false);
                }}
                aria-label={
                  notificationCount > 0 ? `Notifications (${notificationCount})` : 'Notifications'
                }
                aria-expanded={notificationsOpen}
                className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                  notificationsOpen
                    ? 'bg-blue-50 text-[#0F5EF7]'
                    : 'text-[#0A1662] hover:bg-slate-100'
                }`}
              >
                <Bell className="h-[22px] w-[22px] sm:h-[24px] sm:w-[24px]" strokeWidth={2} />
                {notificationCount > 0 && (
                  <span className="tabular-nums absolute right-0.5 top-0.5 flex h-[19px] min-w-[19px] items-center justify-center rounded-full bg-[#E51A1A] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
                    {notificationCount > 99 ? '99+' : notificationCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div
                  role="dialog"
                  aria-label="Notifications and Announcements"
                  className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-[min(92vw,22rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <div>
                      <p className="font-display text-sm font-bold text-[#0A1662]">Notifications</p>
                      <p className="text-[11px] text-slate-500">
                        {notificationCount > 0
                          ? `${notificationCount} active notice${notificationCount === 1 ? '' : 's'}`
                          : 'Official alerts & published notices'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      aria-label="Close notifications"
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {announcements.length === 0 ? (
                      <div className="px-4 py-8 text-center">
                        <Bell className="mx-auto mb-2 h-6 w-6 text-slate-300" />
                        <p className="text-xs font-semibold text-slate-700">No active notifications</p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Published announcements and account alerts will appear here automatically.
                        </p>
                      </div>
                    ) : (
                      announcements.slice(0, 8).map((ann) => {
                        const safeExt = ann.external_url
                          ? sanitizeExternalUrl(ann.external_url, false, false)
                          : '';
                        return (
                          <div key={ann.id} className="px-4 py-3 hover:bg-slate-50/70 transition-colors">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[#0F5EF7]">
                              {ann.category || 'Announcement'}
                              {ann.published_at ? ` · ${ann.published_at.slice(0, 10)}` : ''}
                            </p>
                            <p className="mt-0.5 text-xs font-bold text-slate-900">{ann.title}</p>
                            {ann.summary && (
                              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-600">
                                {ann.summary}
                              </p>
                            )}
                            <div className="mt-2 flex flex-wrap items-center gap-3">
                              {ann.action_target && (
                                <button
                                  type="button"
                                  onClick={() => handleNavClick(ann.action_target)}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F5EF7] hover:underline cursor-pointer"
                                >
                                  <span>{ann.action_label || 'Open section'}</span>
                                  <ArrowRight className="h-3 w-3" />
                                </button>
                              )}
                              {safeExt && (
                                <a
                                  href={safeExt}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-[#0A1662] hover:underline"
                                >
                                  <span>Official link</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {user && (
                    <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleNavClick('my-space')}
                        className="flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-[#0A1662] hover:text-[#0F5EF7] cursor-pointer"
                      >
                        <span>Manage alerts in My Space</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 8. Deep Navy Staff Portal Button with Solid Gold User Icon */}
            {!user ? (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex h-10 sm:h-11 shrink-0 items-center gap-1.5 sm:gap-2 whitespace-nowrap rounded-xl bg-[#06156B] px-2.5 sm:px-4 text-[11.5px] sm:text-[13.5px] font-semibold text-white shadow-xs transition-colors hover:bg-[#0C249C] cursor-pointer"
              >
                <GoldUserIcon className="h-[16px] w-[16px] sm:h-[19px] sm:w-[19px] shrink-0" />
                <span>Staff Portal</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-2">
                {isStaffUser && (
                  <button
                    type="button"
                    onClick={() => handleNavClick('admin')}
                    className={`hidden sm:inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-[13.5px] font-semibold text-white transition-colors cursor-pointer ${
                      section === 'admin'
                        ? 'bg-[#0F5EF7]'
                        : 'bg-[#06156B] hover:bg-[#0C249C]'
                    }`}
                  >
                    <GoldUserIcon className="h-[19px] w-[19px] shrink-0" />
                    <span>Staff Portal</span>
                  </button>
                )}

                <div ref={profileContainerRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen((v) => !v);
                      setNotificationsOpen(false);
                    }}
                    aria-label="Account menu"
                    aria-expanded={profileOpen}
                    className="inline-flex h-10 sm:h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-semibold text-[#0A1662] transition-colors hover:border-slate-300 hover:bg-slate-50 cursor-pointer"
                  >
                    <UserCircle2 className="h-4 w-4 shrink-0 text-[#0F5EF7]" />
                    <span className="hidden max-w-[90px] truncate sm:inline">{firstName}</span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  </button>

                  {profileOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl"
                    >
                      <div className="border-b border-slate-100 px-3 py-2.5">
                        <p className="truncate text-xs font-bold text-slate-900">{user.full_name}</p>
                        <p className="truncate text-[11px] text-slate-500">{user.email}</p>
                        <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#0F5EF7]">
                          {formatRoleLabel(user.role)}
                        </p>
                      </div>
                      <div className="py-1">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleNavClick('my-space')}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <User className="h-4 w-4 text-slate-500" />
                          <span>My Space</span>
                        </button>
                        {isStaffUser && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => handleNavClick('admin')}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#0A1662] hover:bg-blue-50/70 cursor-pointer"
                          >
                            <Shield className="h-4 w-4 text-[#0F5EF7]" />
                            <span>Administration Centre</span>
                          </button>
                        )}
                      </div>
                      <div className="border-t border-slate-100 pt-1">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setProfileOpen(false);
                            onLogout();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <LogOut className="h-4 w-4" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Expandable Pill Search Bar on Narrow Mobile Phones */}
        {mobileSearchOpen && (
          <div
            ref={mobileSearchContainerRef}
            className="relative border-t border-slate-100 bg-white px-3 py-2.5 md:hidden"
          >
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#1A2968]"
                aria-hidden="true"
              />
              <input
                ref={mobileSearchInputRef}
                type="search"
                value={globalQuery}
                onChange={(e) => {
                  setGlobalQuery(e.target.value);
                  setSearchFocused(true);
                }}
                onFocus={() => setSearchFocused(true)}
                placeholder="Search schools, regions, programmes..."
                aria-label="Search schools, regions, programmes"
                className="h-10 w-full rounded-full border border-[#DCE3EE] bg-[#F2F5FA] pl-10 pr-8 text-[14px] text-[#0A1662] placeholder:text-[#23326D]/80 focus:border-[#0F5EF7] focus:bg-white focus:outline-none"
              />
              {globalQuery && (
                <button
                  type="button"
                  onClick={() => setGlobalQuery('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </form>
            {showSearchDropdown && <div className="relative">{renderSearchDropdown()}</div>}
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main
        className={`mx-auto w-full max-w-[1280px] flex-1 px-3 sm:px-5 lg:px-6 ${
          section === 'home' ? 'pt-2.5 pb-6 sm:pt-3 sm:pb-8' : 'py-5 sm:py-6'
        }`}
      >
        {children}
      </main>

      {/* Official Footer — Padded cleanly above the fixed 5-item bottom navigation */}
      <footer className="no-print mt-10 bg-[#041366] text-slate-200 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]">
        <div className="flex h-1 w-full" aria-hidden="true">
          <div className="flex-1 bg-[#E51A1A]" />
          <div className="flex-1 bg-[#FCD116]" />
          <div className="flex-1 bg-[#00843D]" />
        </div>
        <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6">
          {footerSlot}
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
            <div className="max-w-md space-y-2.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-0.5">
                  <img
                    src={OFFICIAL_LOGO_SRC}
                    alt="EduTrust Ghana official logo"
                    className="h-full w-full object-contain rounded-lg"
                  />
                </div>
                <div>
                  <p className="font-display text-sm font-extrabold text-white">
                    EduTrust <span className="text-[#FFD400]">Ghana</span>
                  </p>
                  <p className="text-[11px] italic text-blue-100/85">
                    Your Trusted Partner in Education.
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-300">
                Support Helpline: {supportPhone || '+233544660316'} ·{' '}
                {supportEmail || 'megaprophetgyan@gmail.com'}
              </p>
              <p className="text-[11px] text-emerald-300">
                Serving learners, parents, teachers, and institutions across all 16 regions of Ghana.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-x-8 gap-y-2 text-xs sm:grid-cols-3">
              {[
                {label: 'Discover', target: 'home'},
                {label: 'Find Schools', target: 'schools-all'},
                {label: 'Learning Centre', target: 'learning-centre'},
                {label: 'Exams & Practice', target: 'results-checker', highlight: true},
                {label: 'Career Guidance', target: 'counselling'},
                {label: 'STEM & TVET Hub', target: 'stem'},
                {label: 'Scholarships', target: 'opportunities'},
                {label: 'Admission & Prospectus', target: 'prospectus'},
                {label: 'My Space', target: 'my-space'},
                {label: 'Help & Support', target: 'help'},
              ].map((link) => (
                <button
                  key={link.target}
                  type="button"
                  onClick={() => handleNavClick(link.target)}
                  className={`text-left transition-colors hover:text-white cursor-pointer ${
                    link.highlight ? 'font-semibold text-[#FFD400]' : 'text-slate-300'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-6 border-t border-white/10 pt-4 text-[11px] text-slate-400 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <span>
              © {new Date().getFullYear()} EduTrust Ghana. Independent Educational Information Platform.
            </span>
            <span>Discover. Learn. Choose. Succeed.</span>
          </div>
        </div>
      </footer>

      {/* EXACT FIVE-ITEM FIXED BOTTOM NAVIGATION (Blue Active Indicator Line BENEATH Selected Destination) */}
      <nav
        aria-label="Primary Bottom Navigation"
        className="mobile-bottom-nav no-print fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200/90 bg-white pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] shadow-[0_-4px_18px_rgba(10,22,98,0.06)]"
      >
        <div className="mx-auto grid h-[64px] sm:h-[68px] max-w-[1280px] grid-cols-5">
          {[
            {
              id: 'discover',
              label: 'Discover',
              active: section === 'home',
              target: 'home',
              renderIcon: (active: boolean) => <DiscoverCompassIcon active={active} />,
            },
            {
              id: 'schools',
              label: 'Schools',
              active: section === 'schools',
              target: 'schools-all',
              renderIcon: (active: boolean) => (
                <SchoolIcon
                  className={`h-[24px] w-[24px] shrink-0 ${
                    active ? 'text-[#0F5EF7]' : 'text-[#0A1662]'
                  }`}
                  strokeWidth={1.9}
                />
              ),
            },
            {
              id: 'learning',
              label: 'Learning',
              active: section === 'learning-centre',
              target: 'learning-centre',
              renderIcon: (active: boolean) => (
                <BookOpen
                  className={`h-[24px] w-[24px] shrink-0 ${
                    active ? 'text-[#0F5EF7]' : 'text-[#0A1662]'
                  }`}
                  strokeWidth={1.9}
                />
              ),
            },
            {
              id: 'exams',
              label: 'Exams',
              active: section === 'results-checker',
              target: 'results-checker',
              renderIcon: (active: boolean) => (
                <ClipboardCheck
                  className={`h-[24px] w-[24px] shrink-0 ${
                    active ? 'text-[#0F5EF7]' : 'text-[#0A1662]'
                  }`}
                  strokeWidth={1.9}
                />
              ),
            },
            {
              id: 'my-space',
              label: 'My Space',
              active: section === 'my-space',
              target: 'my-space',
              renderIcon: (active: boolean) => (
                <User
                  className={`h-[24px] w-[24px] shrink-0 ${
                    active ? 'text-[#0F5EF7]' : 'text-[#0A1662]'
                  }`}
                  strokeWidth={1.9}
                />
              ),
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleNavClick(tab.target)}
              aria-current={tab.active ? 'page' : undefined}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 px-1 pb-1.5 pt-1 text-[11px] sm:text-[13px] transition-colors cursor-pointer ${
                tab.active
                  ? 'font-bold text-[#0F5EF7]'
                  : 'font-semibold text-[#0A1662] hover:text-[#0F5EF7]'
              }`}
            >
              {tab.renderIcon(tab.active)}
              <span className="truncate whitespace-nowrap leading-none">{tab.label}</span>
              {/* Blue active indicator line BENEATH the selected destination */}
              <span
                aria-hidden="true"
                className={`absolute bottom-0.5 left-1/2 h-[3px] w-14 sm:w-24 -translate-x-1/2 rounded-full transition-opacity ${
                  tab.active ? 'bg-[#0F5EF7] opacity-100' : 'opacity-0'
                }`}
              />
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
};
