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
  GraduationCap,
  Headset,
  Home,
  Layers,
  LogOut,
  Menu,
  Microscope,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  School as SchoolIcon,
  Search,
  Shield,
  SlidersHorizontal,
  Trophy,
  UserCircle2,
  Users,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import type {AuthUser, DirectorySection, PlatformAnnouncement, Programme, School} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {apiFetch} from '../utils/apiConfig';
import {pushBackInterceptor} from '../utils/nativeBridge';
import {PWAInstallButton} from './PWAInstallButton';

export type MainSection =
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

interface SidebarNavItem {
  id: string;
  target: string;
  label: string;
  icon: LucideIcon;
  match: () => boolean;
}

function formatRoleLabel(role: AuthUser['role']): string {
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

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  // Global search state
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchSchools, setSearchSchools] = useState<School[]>([]);
  const [searchingSchools, setSearchingSchools] = useState(false);

  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const notifContainerRef = useRef<HTMLDivElement | null>(null);
  const profileContainerRef = useRef<HTMLDivElement | null>(null);

  // Close popovers on outside click or Escape
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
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
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen && !mobileSearchOpen && !notificationsOpen && !profileOpen && !searchFocused) {
      return;
    }
    return pushBackInterceptor(() => {
      if (mobileMenuOpen) {
        setMobileMenuOpen(false);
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
        return true;
      }
      if (searchFocused) {
        setSearchFocused(false);
        return true;
      }
      return false;
    });
  }, [mobileMenuOpen, mobileSearchOpen, notificationsOpen, profileOpen, searchFocused]);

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

  const matchingServices = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const services = [
      {label: 'School Directory (All Institutions)', target: 'schools-all', keywords: 'school directory institutions shs tvet'},
      {label: 'Learning Centre (Notes & Past Questions)', target: 'learning-centre', keywords: 'learning notes past questions video revision'},
      {label: 'Scholarships & Opportunities', target: 'opportunities', keywords: 'scholarships grants bursaries internships'},
      {label: 'Career Guidance & Counselling', target: 'counselling', keywords: 'career counselling advisor appointment'},
      {label: 'Student Guidance & Selection Checkers', target: 'tools', keywords: 'bece selection aggregate subject combinations'},
      {label: 'Admission & Prospectus Centre', target: 'prospectus', keywords: 'admission prospectus checklist reporting'},
      {label: 'BECE & WASSCE Support', target: 'results-checker', keywords: 'bece wassce waec results timetable practice'},
      {label: 'Help & Support', target: 'help', keywords: 'help support policy privacy'},
    ];
    return services
      .filter((s) => s.label.toLowerCase().includes(q) || s.keywords.includes(q))
      .slice(0, 3);
  }, [globalQuery]);

  const primarySidebarGroups: Array<{heading: string; items: SidebarNavItem[]}> = [
    {
      heading: 'Main Platform',
      items: [
        {
          id: 'home',
          target: 'home',
          label: 'Home',
          icon: Home,
          match: () => section === 'home',
        },
        {
          id: 'school-directory',
          target: 'schools-shs',
          label: 'School Directory',
          icon: SchoolIcon,
          match: () =>
            section === 'schools' &&
            schoolsViewMode === 'directory' &&
            schoolsSectionTab === 'SHS',
        },
        {
          id: 'learning-centre',
          target: 'learning-centre',
          label: 'Learning Centre',
          icon: BookOpen,
          match: () => section === 'learning-centre',
        },
        {
          id: 'opportunities',
          target: 'opportunities',
          label: 'Scholarships & Opportunities',
          icon: Trophy,
          match: () => section === 'opportunities',
        },
        {
          id: 'explore-institutions',
          target: 'schools-all',
          label: 'Explore Institutions',
          icon: Layers,
          match: () =>
            section === 'schools' &&
            (schoolsViewMode === 'compare' || schoolsSectionTab !== 'SHS'),
        },
      ],
    },
    {
      heading: 'Guidance & Exams',
      items: [
        {
          id: 'counselling',
          target: 'counselling',
          label: 'Career Guidance & Counselling',
          icon: Users,
          match: () => section === 'counselling',
        },
        {
          id: 'student-guidance',
          target: 'guidance',
          label: 'Programmes & Selection Tools',
          icon: Compass,
          match: () => section === 'guidance',
        },
        {
          id: 'prospectus',
          target: 'prospectus',
          label: 'Admission & Prospectus Centre',
          icon: ClipboardList,
          match: () => section === 'prospectus',
        },
        {
          id: 'results-checker',
          target: 'results-checker',
          label: 'BECE & WASSCE Support',
          icon: ClipboardCheck,
          match: () => section === 'results-checker',
        },
      ],
    },
    {
      heading: 'Support & Governance',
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

  const drawerQuickSublinks: Array<{id: string; label: string; icon: LucideIcon}> = [
    {id: 'schools-compare', label: 'School Comparison Centre (Up to 4)', icon: Scale},
    {id: 'schools-tvet', label: 'Pre-Tertiary TVET Directory', icon: Wrench},
    {id: 'schools-tu', label: 'Technical Universities (GTEC)', icon: GraduationCap},
    {id: 'schools-stem', label: 'STEM Schools Directory', icon: Microscope},
    {id: 'schools-other', label: 'Other Training Institutions', icon: Building2},
    {id: 'tools', label: 'BECE Selection & Subject Checkers', icon: SlidersHorizontal},
  ];

  const activeSectionTitle = useMemo(() => {
    switch (section) {
      case 'home':
        return 'Platform Overview';
      case 'schools':
        return schoolsViewMode === 'compare'
          ? 'School Comparison Centre'
          : schoolsSectionTab === 'SHS'
            ? 'School Directory'
            : `Explore Institutions · ${schoolsSectionTab}`;
      case 'learning-centre':
        return 'Learning Centre';
      case 'opportunities':
        return 'Scholarships & Opportunities';
      case 'counselling':
        return 'Career Guidance & Counselling';
      case 'guidance':
        return 'Programmes, STEM, TVET & Selection Tools';
      case 'prospectus':
        return 'Admission & Prospectus Centre';
      case 'results-checker':
        return 'BECE & WASSCE Support';
      case 'help':
        return 'Help, Support & Policies';
      case 'admin':
        return 'Administration Centre';
      default:
        return 'EduTrust Ghana';
    }
  }, [section, schoolsSectionTab, schoolsViewMode]);

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = globalQuery.trim();
    setSearchFocused(false);
    setMobileSearchOpen(false);
    onNavigate('schools-all', {query: trimmed, sectionTab: 'All'});
  };

  const handleNavClick = (target: string, options?: SearchNavigateOptions) => {
    setMobileMenuOpen(false);
    setNotificationsOpen(false);
    setProfileOpen(false);
    setSearchFocused(false);
    onNavigate(target, options);
  };

  const userInitials = useMemo(() => {
    if (!user?.full_name) return 'EG';
    const parts = user.full_name.trim().split(/\s+/).slice(0, 2);
    return parts.map((p) => p[0]?.toUpperCase() || '').join('') || 'EG';
  }, [user]);

  const showSearchDropdown =
    searchFocused &&
    globalQuery.trim().length >= 2 &&
    (searchingSchools ||
      searchSchools.length > 0 ||
      matchingProgrammes.length > 0 ||
      matchingServices.length > 0);

  return (
    <div className="min-h-screen min-h-[100dvh] bg-[#F5F7FB] text-[#0F172A]">
      {/* Persistent Desktop Navigation Sidebar */}
      <aside
        aria-label="Primary Platform Sidebar"
        className={`no-print hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:flex-col bg-gradient-to-b from-[#070B45] via-[#0B0B60] to-[#0E1870] text-white border-r border-white/10 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] transition-[width] duration-200 ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-64'
        }`}
      >
        {/* Sidebar Brand Lockup */}
        <div className="flex h-16 items-center justify-between gap-2 border-b border-white/10 px-4">
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
          >
            <img
              src="/assets/aistudio/WhatsApp_Image_2026-12-02_at_1.20.00_PM_48ae48d9.jpeg"
              alt="EduTrust Ghana"
              className="h-10 w-10 shrink-0 rounded-lg border border-[#D4AF37]/60 bg-white p-0.5 object-contain"
            />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="truncate font-display text-base font-bold tracking-tight text-white">
                  EduTrust Ghana
                </div>
                <div className="truncate text-[11px] font-medium text-[#F2D06B]">
                  Your Trusted Partner in Education
                </div>
              </div>
            )}
          </button>
        </div>

        {/* Ghana-Inspired Subtle Horizon Trim (Deep Blue · Gold · Ghana Green) */}
        <div aria-hidden="true" className="grid h-0.5 w-full grid-cols-3">
          <div className="bg-[#2B40B6]" />
          <div className="bg-[#D4AF37]" />
          <div className="bg-[#15803D]" />
        </div>

        {/* Grouped Navigation Items */}
        <nav aria-label="Sidebar Navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {primarySidebarGroups.map((group) => (
            <div key={group.heading} className="space-y-1">
              {!sidebarCollapsed && (
                <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide text-white/55">
                  {group.heading}
                </div>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = item.match();
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={sidebarCollapsed ? item.label : undefined}
                    onClick={() => handleNavClick(item.target)}
                    aria-current={active ? 'page' : undefined}
                    className={`group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left text-[13px] transition-colors cursor-pointer ${
                      sidebarCollapsed ? 'justify-center' : ''
                    } ${
                      active
                        ? 'bg-[#2B40B6] text-white font-semibold shadow-sm ring-1 ring-[#D4AF37]/50'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white font-medium'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-[#F2D06B]' : 'text-slate-300 group-hover:text-[#F2D06B]'
                      }`}
                    />
                    {!sidebarCollapsed && <span className="min-w-0 truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Sidebar Footer: Slogan, PWA Install & Staff Portal Access */}
        <div className="border-t border-white/10 p-3 space-y-2.5">
          {!sidebarCollapsed && (
            <div className="rounded-lg bg-white/5 px-3 py-2 text-[11px] leading-snug text-slate-200">
              <div className="font-semibold text-[#F2D06B]">Discover. Learn. Choose. Succeed.</div>
              <div className="mt-0.5 text-white/75">Independent Ghana Education Hub</div>
            </div>
          )}

          {!sidebarCollapsed && (
            <div className="flex flex-col gap-2">
              <PWAInstallButton variant="dark" />
              {!user && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
                >
                  <Shield className="h-3.5 w-3.5 text-[#F2D06B]" />
                  <span>Staff &amp; Admin Portal</span>
                </button>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Main Column Container offset by Sidebar Width on Desktop */}
      <div
        className={`flex min-h-screen min-h-[100dvh] flex-col transition-[padding] duration-200 ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-64'
        }`}
      >
        {/* Clean Sticky Top Navigation Bar */}
        <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 pt-[env(safe-area-inset-top,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] backdrop-blur-md">
          <div className="mx-auto flex h-14 lg:h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
            {/* Left Zone: Mobile Drawer Toggle / Brand OR Desktop Sidebar Collapse + Breadcrumb */}
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-[#0B0B60] hover:bg-slate-50 lg:hidden cursor-pointer"
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>

              <button
                type="button"
                aria-label={sidebarCollapsed ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
                onClick={() => setSidebarCollapsed((v) => !v)}
                className="hidden lg:flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-[#2B40B6] hover:text-[#0B0B60] transition-colors cursor-pointer"
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="h-4 w-4" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" />
                )}
              </button>

              {/* Mobile Compact Brand */}
              <button
                type="button"
                onClick={() => handleNavClick('home')}
                className="flex items-center gap-2 text-left lg:hidden cursor-pointer min-w-0"
              >
                <img
                  src="/assets/aistudio/WhatsApp_Image_2026-12-02_at_1.20.00_PM_48ae48d9.jpeg"
                  alt="EduTrust Ghana"
                  className="h-8 w-8 shrink-0 rounded-md border border-[#D4AF37]/60 bg-white p-0.5 object-contain"
                />
                <span className="truncate font-display text-sm font-bold text-[#0B0B60]">
                  EduTrust Ghana
                </span>
              </button>

              {/* Desktop Contextual Page Indicator */}
              <div className="hidden lg:flex items-center gap-2 min-w-0 text-sm">
                <span className="font-medium text-slate-500 whitespace-nowrap">EduTrust Ghana</span>
                <span aria-hidden="true" className="text-slate-300">/</span>
                <span className="truncate font-display font-semibold text-[#0B0B60]">
                  {activeSectionTitle}
                </span>
              </div>
            </div>

            {/* Center Zone: Global Search (Desktop & Tablet) */}
            <div ref={searchContainerRef} className="relative hidden sm:block flex-1 max-w-md">
              <form onSubmit={handleGlobalSearchSubmit} role="search" aria-label="Global platform search">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={globalQuery}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setGlobalQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder="Search schools, regions, programmes, or scholarships..."
                  className="w-full rounded-lg border border-slate-200 bg-[#F5F7FB] py-2 pl-9 pr-20 text-sm text-[#0F172A] placeholder:text-slate-500 focus:border-[#2B40B6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/15"
                />
                {globalQuery.trim() && (
                  <button
                    type="submit"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md bg-[#0B0B60] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#2B40B6] cursor-pointer"
                  >
                    Search
                  </button>
                )}
              </form>

              {/* Instant Global Search Results Popover */}
              {showSearchDropdown && (
                <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                  <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                    {searchingSchools && (
                      <div className="px-4 py-3 text-xs text-slate-500">
                        Searching verified EduTrust directory...
                      </div>
                    )}

                    {searchSchools.length > 0 && (
                      <div className="p-2">
                        <div className="px-2 py-1 text-[11px] font-semibold text-slate-500">
                          Institutions ({searchSchools.length})
                        </div>
                        {searchSchools.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() =>
                              handleNavClick('schools-all', {
                                query: globalQuery.trim(),
                                sectionTab: 'All',
                                schoolId: s.id,
                              })
                            }
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[#F5F7FB] cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-[#0F172A]">{s.name}</div>
                              <div className="truncate text-[11px] text-slate-500">
                                {s.region} · {s.directory_section} · {s.verification_status}
                              </div>
                            </div>
                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#2B40B6]" />
                          </button>
                        ))}
                      </div>
                    )}

                    {matchingProgrammes.length > 0 && (
                      <div className="p-2">
                        <div className="px-2 py-1 text-[11px] font-semibold text-slate-500">
                          SHS Academic Programmes
                        </div>
                        {matchingProgrammes.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleNavClick('programmes')}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[#F5F7FB] cursor-pointer"
                          >
                            <span className="truncate font-medium text-[#0F172A]">{p.name}</span>
                            <span className="text-[11px] text-[#2B40B6] shrink-0">Programme Guide</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {matchingServices.length > 0 && (
                      <div className="p-2">
                        <div className="px-2 py-1 text-[11px] font-semibold text-slate-500">
                          Platform Services
                        </div>
                        {matchingServices.map((sv) => (
                          <button
                            key={sv.target}
                            type="button"
                            onClick={() => handleNavClick(sv.target)}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[#F5F7FB] cursor-pointer"
                          >
                            <span className="truncate font-medium text-[#0F172A]">{sv.label}</span>
                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#2B40B6]" />
                          </button>
                        ))}
                      </div>
                    )}

                    {!searchingSchools &&
                      searchSchools.length === 0 &&
                      matchingProgrammes.length === 0 &&
                      matchingServices.length === 0 && (
                        <div className="px-4 py-3 text-xs text-slate-500">
                          Press Enter to search the full School Directory for “{globalQuery.trim()}”.
                        </div>
                      )}
                  </div>
                  <div className="border-t border-slate-100 bg-[#F5F7FB] px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        handleNavClick('schools-all', {query: globalQuery.trim(), sectionTab: 'All'})
                      }
                      className="text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                    >
                      Search all institutions for “{globalQuery.trim()}” →
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Right Zone: Mobile Search Toggle + Notifications + User Profile */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Mobile Search Trigger */}
              <button
                type="button"
                aria-label="Toggle search bar"
                onClick={() => setMobileSearchOpen((v) => !v)}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 sm:hidden cursor-pointer"
              >
                <Search className="h-4 w-4" />
              </button>

              {/* Notifications Popover */}
              <div ref={notifContainerRef} className="relative">
                <button
                  type="button"
                  aria-label="Platform announcements and notifications"
                  aria-expanded={notificationsOpen}
                  onClick={() => {
                    setNotificationsOpen((v) => !v);
                    setProfileOpen(false);
                  }}
                  className="relative flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:border-[#2B40B6] hover:text-[#0B0B60] transition-colors cursor-pointer"
                >
                  <Bell className="h-4 w-4" />
                  {announcements.length > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-md bg-[#D4AF37] px-1 font-mono text-[10px] font-bold text-[#070B45] tabular-nums">
                      {announcements.length}
                    </span>
                  )}
                </button>

                {notificationsOpen && (
                  <div className="absolute right-0 top-full z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] sm:w-96 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                    <div className="flex items-center justify-between border-b border-slate-100 bg-[#F5F7FB] px-4 py-3">
                      <span className="font-display text-xs font-bold text-[#0F172A]">
                        Educational Announcements ({announcements.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleNavClick('help')}
                        className="text-[11px] font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                      >
                        Support &amp; Notices
                      </button>
                    </div>
                    {announcements.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500">
                        No active platform announcements at this time.
                      </div>
                    ) : (
                      <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                        {announcements.slice(0, 5).map((ann) => {
                          const safeUrl = sanitizeExternalUrl(ann.external_url, false, false);
                          return (
                            <div key={ann.id} className="p-3.5 text-xs space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                                <span className="font-semibold text-[#2B40B6]">{ann.category}</span>
                                <span className="font-mono tabular-nums">
                                  {ann.published_at?.slice(0, 10)}
                                </span>
                              </div>
                              <div className="font-semibold text-[#0F172A]">{ann.title}</div>
                              <p className="text-slate-600 line-clamp-2">{ann.summary}</p>
                              <div className="pt-1">
                                {safeUrl ? (
                                  <a
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-semibold text-[#2B40B6] hover:underline"
                                  >
                                    <span>{ann.action_label || 'Open Notice'}</span>
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                ) : ann.action_target ? (
                                  <button
                                    type="button"
                                    onClick={() => handleNavClick(ann.action_target)}
                                    className="font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                                  >
                                    {ann.action_label || 'View Section'} →
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* User Profile / Account Trigger */}
              <div ref={profileContainerRef} className="relative">
                {user ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen((v) => !v);
                        setNotificationsOpen(false);
                      }}
                      className="flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left hover:border-[#2B40B6] transition-colors cursor-pointer"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#0B0B60] font-display text-xs font-bold text-[#F2D06B]">
                        {userInitials}
                      </span>
                      <span className="hidden md:block min-w-0">
                        <span className="block max-w-[130px] truncate text-xs font-semibold text-[#0F172A]">
                          {user.full_name}
                        </span>
                        <span className="block truncate text-[10px] text-slate-500">
                          {formatRoleLabel(user.role)}
                        </span>
                      </span>
                      <ChevronDown className="hidden sm:block h-3.5 w-3.5 text-slate-400" />
                    </button>

                    {profileOpen && (
                      <div className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                        <div className="border-b border-slate-100 bg-[#F5F7FB] px-4 py-3">
                          <div className="truncate text-xs font-bold text-[#0F172A]">
                            {user.full_name}
                          </div>
                          <div className="truncate text-[11px] text-slate-500">{user.email}</div>
                          <div className="mt-1 text-[11px] font-semibold text-[#15803D]">
                            {formatRoleLabel(user.role)}
                          </div>
                        </div>
                        <div className="p-1.5 space-y-1">
                          {isStaffUser && (
                            <button
                              type="button"
                              onClick={() => handleNavClick('admin')}
                              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-[#0B0B60] hover:bg-[#F5F7FB] cursor-pointer"
                            >
                              <Shield className="h-4 w-4 text-[#2B40B6]" />
                              <span>Administration Centre</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setProfileOpen(false);
                              onLogout();
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <LogOut className="h-4 w-4" />
                            <span>Sign Out</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0B0B60] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <UserCircle2 className="h-4 w-4 shrink-0 text-[#F2D06B]" />
                    <span className="hidden sm:inline">Staff Portal</span>
                    <span className="sm:hidden">Sign In</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Mobile Expandable Search Row */}
          {mobileSearchOpen && (
            <div className="border-t border-slate-200 bg-white px-4 py-2.5 sm:hidden">
              <form onSubmit={handleGlobalSearchSubmit} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={globalQuery}
                    onChange={(e) => setGlobalQuery(e.target.value)}
                    placeholder="Search institutions, regions, or programmes..."
                    autoFocus
                    className="w-full rounded-lg border border-slate-200 bg-[#F5F7FB] py-2.5 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#2B40B6] focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-lg bg-[#0B0B60] px-3.5 text-xs font-semibold text-white cursor-pointer"
                >
                  Go
                </button>
              </form>
            </div>
          )}
        </header>

        {/* Mobile & Tablet Collapsible Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="no-print fixed inset-0 z-50 flex lg:hidden">
            <div
              aria-hidden="true"
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-[#070B45]/60 backdrop-blur-sm"
            />
            <div className="relative z-10 flex max-h-[100dvh] w-full max-w-xs flex-col bg-gradient-to-b from-[#070B45] to-[#0B0B60] pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] text-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/15 px-4 py-3.5">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/assets/aistudio/WhatsApp_Image_2026-12-02_at_1.20.00_PM_48ae48d9.jpeg"
                    alt="EduTrust Ghana"
                    className="h-9 w-9 shrink-0 rounded-lg border border-[#D4AF37]/60 bg-white p-0.5 object-contain"
                  />
                  <div>
                    <div className="font-display text-sm font-bold text-white">EduTrust Ghana</div>
                    <div className="text-[10px] text-[#F2D06B]">Your Trusted Partner in Education</div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/20 text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
                {primarySidebarGroups.map((group) => (
                  <div key={group.heading} className="space-y-1">
                    <div className="px-2.5 pb-1 text-[11px] font-semibold text-white/60">
                      {group.heading}
                    </div>
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = item.match();
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleNavClick(item.target)}
                          className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#2B40B6] font-semibold text-white ring-1 ring-[#D4AF37]/50'
                              : 'text-slate-200 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0 text-[#F2D06B]" />
                          <span className="min-w-0 truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}

                <div className="space-y-1 border-t border-white/10 pt-3">
                  <div className="px-2.5 pb-1 text-[11px] font-semibold text-white/60">
                    Directories &amp; Tools
                  </div>
                  {drawerQuickSublinks.map((sub) => {
                    const Icon = sub.icon;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => handleNavClick(sub.id)}
                        className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 hover:bg-white/10 hover:text-white cursor-pointer"
                      >
                        <Icon className="h-4 w-4 shrink-0 text-emerald-300" />
                        <span className="min-w-0 truncate">{sub.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-white/15 p-3 space-y-2">
                <PWAInstallButton variant="dark" />
                {!user && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenAuth();
                    }}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-3 py-2 text-xs font-bold text-[#070B45] cursor-pointer"
                  >
                    <Shield className="h-4 w-4" />
                    <span>Staff &amp; Admin Sign In</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Primary Viewport Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 overflow-x-clip px-4 py-6 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:px-6 sm:py-8 lg:pb-10">
          {children}
        </main>

        {footerSlot && (
          <div className="mx-auto w-full max-w-7xl px-4 sm:px-6">{footerSlot}</div>
        )}

        {/* Clean Branded Footer */}
        <footer className="no-print mt-auto border-t border-slate-200 bg-[#070B45] pb-[calc(3.75rem+env(safe-area-inset-bottom,0px))] text-slate-200 lg:pb-[env(safe-area-inset-bottom,0px)]">
          <div aria-hidden="true" className="grid h-1 w-full grid-cols-3">
            <div className="bg-[#2B40B6]" />
            <div className="bg-[#D4AF37]" />
            <div className="bg-[#15803D]" />
          </div>

          <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
            <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/assets/aistudio/WhatsApp_Image_2026-12-02_at_1.20.00_PM_48ae48d9.jpeg"
                    alt="EduTrust Ghana"
                    className="h-10 w-10 shrink-0 rounded-lg border border-[#D4AF37]/60 bg-white p-0.5 object-contain"
                  />
                  <div>
                    <div className="font-display text-sm font-bold text-white">EduTrust Ghana</div>
                    <div className="text-xs font-medium text-[#F2D06B]">
                      Your Trusted Partner in Education · Discover. Learn. Choose. Succeed.
                    </div>
                  </div>
                </div>
                <p className="text-xs text-slate-300">
                  General Support Helpline: {supportPhone || '+233544660316'} ·{' '}
                  {supportEmail || 'megaprophetgyan@gmail.com'}
                </p>
                <p className="text-[11px] text-emerald-300">
                  Serving learners, parents, teachers, and institutions across all 16 regions of Ghana.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-x-8 gap-y-2 text-xs sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => handleNavClick('home')}
                  className="text-left text-slate-300 hover:text-white cursor-pointer"
                >
                  Home
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('schools-shs')}
                  className="text-left text-slate-300 hover:text-white cursor-pointer"
                >
                  School Directory
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('learning-centre')}
                  className="text-left text-slate-300 hover:text-white cursor-pointer"
                >
                  Learning Centre
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('opportunities')}
                  className="text-left text-slate-300 hover:text-white cursor-pointer"
                >
                  Scholarships &amp; Opportunities
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('schools-all')}
                  className="text-left text-slate-300 hover:text-white cursor-pointer"
                >
                  Explore Institutions
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('counselling')}
                  className="text-left text-slate-300 hover:text-white cursor-pointer"
                >
                  Career Guidance &amp; Counselling
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('prospectus')}
                  className="text-left text-slate-300 hover:text-white cursor-pointer"
                >
                  Admission &amp; Prospectus
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('results-checker')}
                  className="text-left font-semibold text-[#F2D06B] hover:text-white cursor-pointer"
                >
                  BECE &amp; WASSCE Support
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('help')}
                  className="text-left text-slate-300 hover:text-white cursor-pointer"
                >
                  Help &amp; Support
                </button>
              </div>
            </div>
          </div>
        </footer>
      </div>

      {/* Convenient Mobile Bottom Navigation Bar (5 Ergonomic Thumb Targets, compact 56px height + safe area) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="mobile-bottom-nav no-print fixed bottom-0 left-0 right-0 z-40 grid min-h-[calc(3.5rem+env(safe-area-inset-bottom,0px))] grid-cols-5 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] backdrop-blur-md lg:hidden"
      >
        {[
          {
            id: 'home',
            label: 'Home',
            icon: Home,
            active: section === 'home',
            onClick: () => handleNavClick('home'),
          },
          {
            id: 'directory',
            label: 'Schools',
            icon: SchoolIcon,
            active: section === 'schools',
            onClick: () => handleNavClick('schools-all'),
          },
          {
            id: 'learning',
            label: 'Learning',
            icon: BookOpen,
            active: section === 'learning-centre',
            onClick: () => handleNavClick('learning-centre'),
          },
          {
            id: 'exams',
            label: 'Exams',
            icon: ClipboardCheck,
            active: section === 'results-checker',
            onClick: () => handleNavClick('results-checker'),
          },
          {
            id: 'more',
            label: 'More',
            icon: Menu,
            active: mobileMenuOpen || section === 'opportunities' || section === 'counselling' || section === 'prospectus' || section === 'guidance' || section === 'help' || section === 'admin',
            onClick: () => setMobileMenuOpen((v) => !v),
          },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={tab.onClick}
              aria-current={tab.active ? 'page' : undefined}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                tab.active ? 'text-[#0B0B60]' : 'text-slate-500 hover:text-[#2B40B6]'
              }`}
            >
              <Icon
                className={`h-5 w-5 shrink-0 ${
                  tab.active ? 'text-[#2B40B6]' : 'text-slate-500'
                }`}
              />
              <span className="truncate whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
