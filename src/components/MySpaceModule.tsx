import React, {useEffect, useMemo, useState} from 'react';
import {
  ArrowRight,
  Bell,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Headset,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  Phone,
  School as SchoolIcon,
  Settings,
  Shield,
  Signpost,
  Trash2,
  TrendingUp,
  Trophy,
  User,
} from 'lucide-react';
import type {
  AuthUser,
  OpportunityDeadlineNotification,
  PlatformAnnouncement,
  School,
  StudentCounsellingNotification,
  StudentExamNotification,
  StudentMySpaceData,
} from '../types';
import {authFetch} from '../utils/authSession';
import {parseApiJson} from '../utils/apiConfig';
import {formatRoleLabel, type SearchNavigateOptions} from './AppShell';

const LOCAL_SAVED_SCHOOLS_KEY = 'edutrust_saved_schools_v1';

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

const EDUCATION_LEVELS = [
  'JHS / Basic School',
  'Senior High School (SHS)',
  'TVET / Technical Institute',
  'SHS Graduate / Tertiary Applicant',
  'Technical University / Tertiary',
  'Parent / Guardian',
  'Teacher / Educator',
];

const TARGET_EXAMS = ['BECE', 'WASSCE', 'NOVDEC / Private WASSCE', 'TVET / CTVET', 'Not Applicable'];

type MySpaceTab = 'overview' | 'saved' | 'progress' | 'notifications' | 'settings';

interface MySpaceModuleProps {
  user: AuthUser | null;
  mySpaceData: StudentMySpaceData | null;
  loading: boolean;
  schools: School[];
  announcements: PlatformAnnouncement[];
  oppAlerts: OpportunityDeadlineNotification[];
  counsellingAlerts: StudentCounsellingNotification[];
  examAlerts: StudentExamNotification[];
  supportPhone?: string;
  supportEmail?: string;
  onRefreshMySpace: () => Promise<void>;
  onRefreshAlerts: () => Promise<void>;
  onRefreshUser: () => Promise<void>;
  onOpenAuth: () => void;
  onLogout: () => void;
  onNavigate: (target: string, options?: SearchNavigateOptions) => void;
}

function readLocalSavedSchoolIds(): number[] {
  try {
    const raw = localStorage.getItem(LOCAL_SAVED_SCHOOLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0);
  } catch {
    return [];
  }
}

export const MySpaceModule: React.FC<MySpaceModuleProps> = ({
  user,
  mySpaceData,
  loading,
  schools,
  announcements,
  oppAlerts,
  counsellingAlerts,
  examAlerts,
  supportPhone,
  supportEmail,
  onRefreshMySpace,
  onRefreshAlerts,
  onRefreshUser,
  onOpenAuth,
  onLogout,
  onNavigate,
}) => {
  const isStaffUser = Boolean(user && user.role !== 'public_user');
  const [activeTab, setActiveTab] = useState<MySpaceTab>('overview');
  const [localSavedSchoolIds, setLocalSavedSchoolIds] = useState<number[]>(() =>
    readLocalSavedSchoolIds()
  );

  // Profile form state
  const [fullName, setFullName] = useState('');
  const [educationLevel, setEducationLevel] = useState('');
  const [region, setRegion] = useState('');
  const [targetExam, setTargetExam] = useState('');
  const [currentSchool, setCurrentSchool] = useState('');
  const [phone, setPhone] = useState('');
  const [notifyAdmissions, setNotifyAdmissions] = useState(true);
  const [notifyScholarships, setNotifyScholarships] = useState(true);
  const [notifyExams, setNotifyExams] = useState(true);
  const [notifyCounselling, setNotifyCounselling] = useState(true);
  const [notifyLearning, setNotifyLearning] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{type: 'ok' | 'err'; text: string} | null>(null);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{type: 'ok' | 'err'; text: string} | null>(null);

  // Sync local saved schools on mount
  useEffect(() => {
    setLocalSavedSchoolIds(readLocalSavedSchoolIds());
  }, []);

  // Populate profile form when mySpaceData loads
  useEffect(() => {
    if (!mySpaceData) return;
    setFullName(mySpaceData.account.full_name || user?.full_name || '');
    setEducationLevel(mySpaceData.profile.education_level || '');
    setRegion(mySpaceData.profile.region || '');
    setTargetExam(mySpaceData.profile.target_exam || '');
    setCurrentSchool(mySpaceData.profile.current_school || '');
    setPhone(mySpaceData.profile.phone || '');
    setNotifyAdmissions(mySpaceData.profile.notify_admissions);
    setNotifyScholarships(mySpaceData.profile.notify_scholarships);
    setNotifyExams(mySpaceData.profile.notify_exams);
    setNotifyCounselling(mySpaceData.profile.notify_counselling);
    setNotifyLearning(mySpaceData.profile.notify_learning);
  }, [mySpaceData, user?.full_name]);

  // Combine DB-saved schools + device-local bookmarked schools (from SchoolsModule) without duplicates
  const combinedSavedSchools = useMemo(() => {
    const map = new Map<
      number,
      {
        id: number;
        name: string;
        region: string;
        district: string;
        category: string;
        directory_section: School['directory_section'];
        source: 'account' | 'device' | 'both';
      }
    >();
    for (const s of mySpaceData?.savedSchools || []) {
      map.set(s.id, {
        id: s.id,
        name: s.name,
        region: s.region,
        district: s.district,
        category: s.category,
        directory_section: s.directory_section,
        source: 'account',
      });
    }
    for (const id of localSavedSchoolIds) {
      const existing = map.get(id);
      if (existing) {
        existing.source = 'both';
        continue;
      }
      const match = schools.find((sc) => sc.id === id);
      if (match) {
        map.set(match.id, {
          id: match.id,
          name: match.name,
          region: match.region,
          district: match.district,
          category: match.category,
          directory_section: match.directory_section,
          source: 'device',
        });
      }
    }
    return Array.from(map.values());
  }, [mySpaceData?.savedSchools, localSavedSchoolIds, schools]);

  const removeSavedSchool = async (schoolId: number) => {
    const nextLocal = localSavedSchoolIds.filter((id) => id !== schoolId);
    setLocalSavedSchoolIds(nextLocal);
    try {
      localStorage.setItem(LOCAL_SAVED_SCHOOLS_KEY, JSON.stringify(nextLocal));
    } catch {
      // ignore storage errors
    }
    if (user && mySpaceData?.savedSchools.some((s) => s.id === schoolId)) {
      try {
        await authFetch(`/api/public/student/schools/${schoolId}/save`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({saved: false}),
        });
        await onRefreshMySpace();
      } catch {
        // ignore offline
      }
    }
  };

  const removeSavedLearning = async (resourceId: number) => {
    try {
      await authFetch(`/api/public/student/learning/${resourceId}/save`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({saved: false}),
      });
      await onRefreshMySpace();
    } catch {
      // ignore offline
    }
  };

  const removeSavedOpportunity = async (oppId: number) => {
    try {
      await authFetch(`/api/public/student/opportunities/${oppId}/save`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({saved: false}),
      });
      await onRefreshMySpace();
    } catch {
      // ignore offline
    }
  };

  const removeSavedCareer = async (careerId: number) => {
    try {
      await authFetch(`/api/public/student/careers/${careerId}/save`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({saved: false}),
      });
      await onRefreshMySpace();
    } catch {
      // ignore offline
    }
  };

  const markAlertRead = async (notificationKey: string) => {
    if (!notificationKey) return;
    try {
      const res = await authFetch('/api/public/student/notifications/read', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({key: notificationKey}),
      });
      if (res.ok) {
        await onRefreshAlerts();
      }
    } catch {
      // ignore offline
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    if (fullName.trim().length < 2) {
      setProfileMsg({type: 'err', text: 'Please enter your full name (at least 2 characters).'});
      return;
    }
    setSavingProfile(true);
    try {
      const res = await authFetch('/api/public/student/profile', {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          full_name: fullName.trim(),
          education_level: educationLevel,
          region,
          target_exam: targetExam,
          current_school: currentSchool.trim(),
          phone: phone.trim(),
          notify_admissions: notifyAdmissions,
          notify_scholarships: notifyScholarships,
          notify_exams: notifyExams,
          notify_counselling: notifyCounselling,
          notify_learning: notifyLearning,
        }),
      });
      const parsed = await parseApiJson<{ok?: boolean; error?: string}>(res);
      if (!res.ok || !parsed.ok) {
        setProfileMsg({
          type: 'err',
          text: parsed.data?.error || parsed.nonJsonError || 'Could not update your profile.',
        });
      } else {
        setProfileMsg({type: 'ok', text: 'Profile and notification preferences saved.'});
        await Promise.all([onRefreshMySpace(), onRefreshUser()]);
      }
    } catch {
      setProfileMsg({type: 'err', text: 'Network error while saving profile.'});
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg(null);
    if (!currentPassword || !newPassword) {
      setPasswordMsg({type: 'err', text: 'Enter your current password and a new password.'});
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg({type: 'err', text: 'New password and confirmation do not match.'});
      return;
    }
    setSavingPassword(true);
    try {
      const res = await authFetch('/api/auth/change-password', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({currentPassword, newPassword}),
      });
      const parsed = await parseApiJson<{ok?: boolean; message?: string; error?: string}>(res);
      if (!res.ok || !parsed.ok) {
        setPasswordMsg({
          type: 'err',
          text: parsed.data?.error || parsed.nonJsonError || 'Could not update your password.',
        });
      } else {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setPasswordMsg({
          type: 'ok',
          text: parsed.data?.message || 'Password updated successfully.',
        });
      }
    } catch {
      setPasswordMsg({type: 'err', text: 'Network error while updating password.'});
    } finally {
      setSavingPassword(false);
    }
  };

  const unreadAlertsCount =
    oppAlerts.filter((a) => !a.is_read).length +
    counsellingAlerts.filter((c) => !c.is_read).length +
    examAlerts.filter((e) => !e.is_read).length;

  const totalBookmarksCount =
    combinedSavedSchools.length +
    (mySpaceData?.savedLearningResources.length || 0) +
    (mySpaceData?.savedOpportunities.length || 0) +
    (mySpaceData?.savedCareers.length || 0);

  // SIGNED-OUT VIEW
  if (!user) {
    return (
      <div className="space-y-6">
        <section className="rounded-2xl sm:rounded-3xl bg-gradient-to-br from-[#070B45] via-[#0E2070] to-[#2563EB] p-6 sm:p-8 text-white shadow-md">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#F5C542]">
            My Space
          </p>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
            Your Personal Education Hub
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-blue-100">
            Sign in or create a free EduTrust Ghana account to sync your profile, track real learning
            and examination progress, manage saved schools and bookmarks, receive alerts, and update
            account settings.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl bg-[#F5C542] px-5 py-2.5 text-sm font-bold text-[#070B45] shadow-xs transition-colors hover:bg-[#f7cf61] cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign In / Create Account</span>
            </button>
          </div>
        </section>

        {/* Device-Saved Schools Preview (if visitor bookmarked schools locally) */}
        {combinedSavedSchools.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Bookmark className="h-4 w-4 text-[#2563EB]" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Saved Schools on This Device ({combinedSavedSchools.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('schools-all')}
                className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
              >
                Open Directory
              </button>
            </div>
            <div className="mt-3 divide-y divide-slate-100">
              {combinedSavedSchools.map((sc) => (
                <div key={sc.id} className="flex items-center justify-between gap-3 py-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('schools-all', {
                        schoolId: sc.id,
                        sectionTab: sc.directory_section,
                      })
                    }
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="truncate text-sm font-semibold text-slate-900 hover:text-[#2563EB]">
                      {sc.name}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {sc.region} · {sc.directory_section}
                      {sc.category ? ` · ${sc.category}` : ''}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSavedSchool(sc.id)}
                    aria-label={`Remove ${sc.name} from saved schools`}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Quick Links available without login */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: 'Career Guidance',
              desc: 'Explore career pathways and book counselling.',
              icon: Signpost,
              target: 'counselling',
              accent: 'bg-purple-50 text-[#7C3AED]',
            },
            {
              title: 'Learning Centre',
              desc: 'Browse study guides, notes, and revision materials.',
              icon: BookOpen,
              target: 'learning-centre',
              accent: 'bg-orange-50 text-[#EA580C]',
            },
            {
              title: 'Exams & Practice',
              desc: 'BECE & WASSCE support tools and schedules.',
              icon: ClipboardCheck,
              target: 'results-checker',
              accent: 'bg-emerald-50 text-[#15803D]',
            },
            {
              title: 'Help & Support',
              desc: 'FAQs, policies, and official support helpline.',
              icon: Headset,
              target: 'help',
              accent: 'bg-blue-50 text-[#2563EB]',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.target}
                type="button"
                onClick={() => onNavigate(card.target)}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-xs transition-colors hover:border-[#2563EB]/40 cursor-pointer"
              >
                <div>
                  <div className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${card.accent}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-3 font-display text-sm font-bold text-slate-900 group-hover:text-[#2563EB]">
                    {card.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{card.desc}</p>
                </div>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB]">
                  Open <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            );
          })}
        </section>
      </div>
    );
  }

  const initials = user.full_name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'ET';

  const progress = mySpaceData?.progress;
  const totalExamActivities = progress
    ? progress.examCompletedTasksCount + progress.examPracticeAttemptedCount
    : 0;

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B0B60] to-[#2563EB] font-display text-lg font-extrabold text-white shadow-xs">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
                {formatRoleLabel(user.role)}
              </p>
              <h1 className="truncate font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                {user.full_name}
              </h1>
              <p className="truncate text-xs text-slate-500">{user.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isStaffUser && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0B0B60] px-4 py-2 text-xs font-bold text-white hover:bg-[#2B40B6] cursor-pointer"
              >
                <Shield className="h-4 w-4 text-[#F5C542]" />
                <span>Staff Portal</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <div
          role="tablist"
          aria-label="My Space sections"
          className="mt-5 flex gap-1.5 overflow-x-auto border-t border-slate-100 pt-3.5 pb-0.5"
        >
          {[
            {id: 'overview' as const, label: 'Overview', icon: User},
            {id: 'saved' as const, label: `Saved (${totalBookmarksCount})`, icon: Bookmark},
            {id: 'progress' as const, label: 'Progress', icon: TrendingUp},
            {
              id: 'notifications' as const,
              label:
                unreadAlertsCount > 0 ? `Notifications (${unreadAlertsCount})` : 'Notifications',
              icon: Bell,
            },
            {id: 'settings' as const, label: 'Profile & Settings', icon: Settings},
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#2563EB] text-white shadow-2xs'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {loading && !mySpaceData ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading your personal hub…
        </div>
      ) : (
        <>
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              {/* Summary Metrics */}
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('progress')}
                  className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs hover:border-[#2563EB]/40 cursor-pointer"
                >
                  <p className="text-[11px] font-semibold text-slate-500">Learning Progress</p>
                  <p className="mt-1 tabular-nums font-display text-2xl font-extrabold text-[#0B0B60]">
                    {progress?.learningPercent ?? 0}%
                  </p>
                  <p className="mt-1 tabular-nums text-[11px] text-slate-500">
                    {progress?.viewedResourcesCount ?? 0} of {progress?.totalPublishedResources ?? 0} viewed
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('progress')}
                  className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs hover:border-[#2563EB]/40 cursor-pointer"
                >
                  <p className="text-[11px] font-semibold text-slate-500">Exam Progress</p>
                  <p className="mt-1 tabular-nums font-display text-2xl font-extrabold text-[#15803D]">
                    {totalExamActivities}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Tasks &amp; practice items
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('saved')}
                  className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs hover:border-[#2563EB]/40 cursor-pointer"
                >
                  <p className="text-[11px] font-semibold text-slate-500">Saved &amp; Bookmarks</p>
                  <p className="mt-1 tabular-nums font-display text-2xl font-extrabold text-[#2563EB]">
                    {totalBookmarksCount}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Schools, guides &amp; awards
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('notifications')}
                  className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs hover:border-[#2563EB]/40 cursor-pointer"
                >
                  <p className="text-[11px] font-semibold text-slate-500">Unread Alerts</p>
                  <p className="mt-1 tabular-nums font-display text-2xl font-extrabold text-slate-900">
                    {unreadAlertsCount}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {announcements.length} published notices
                  </p>
                </button>
              </div>

              {/* Career Guidance + Help & Support Panels */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-50 text-[#7C3AED]">
                        <Signpost className="h-[18px] w-[18px]" />
                      </div>
                      <h2 className="font-display text-base font-bold text-slate-900">
                        Career Guidance
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('counselling')}
                      className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                    >
                      Open Module
                    </button>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-slate-50 p-3">
                      <p className="tabular-nums font-display text-lg font-extrabold text-slate-900">
                        {progress?.careerAssessmentsCount ?? 0}
                      </p>
                      <p className="text-[11px] text-slate-500">Saved Assessments</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3">
                      <p className="tabular-nums font-display text-lg font-extrabold text-slate-900">
                        {progress?.counsellingBookingsCount ?? 0}
                      </p>
                      <p className="text-[11px] text-slate-500">Counselling Bookings</p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('careers')}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#7C3AED] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#6D28D9] cursor-pointer"
                    >
                      <span>Explore Careers</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('counselling')}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <span>Book Counselling</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
                        <Headset className="h-[18px] w-[18px]" />
                      </div>
                      <h2 className="font-display text-base font-bold text-slate-900">
                        Help &amp; Support
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('help')}
                      className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                    >
                      Open Help Centre
                    </button>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-600">
                    Need help with school records, exam support, privacy policies, or submitting a
                    support ticket? Reach our EduTrust Ghana team directly.
                  </p>
                  <div className="mt-3 space-y-1.5 text-xs text-slate-700">
                    <p className="flex items-center gap-2">
                      <Phone className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>{supportPhone || '+233544660316'}</span>
                    </p>
                    <p className="flex items-center gap-2">
                      <Mail className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>{supportEmail || 'megaprophetgyan@gmail.com'}</span>
                    </p>
                  </div>
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={() => onNavigate('help')}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B0B60] hover:bg-slate-50 cursor-pointer"
                    >
                      <span>View FAQs &amp; Policies</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SAVED & BOOKMARKS TAB */}
          {activeTab === 'saved' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {/* Saved Schools */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <SchoolIcon className="h-4 w-4 text-[#2563EB]" />
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      Saved Schools ({combinedSavedSchools.length})
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('schools-all')}
                    className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    Browse
                  </button>
                </div>
                {combinedSavedSchools.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No saved schools yet. Bookmark institutions from the School Directory to see them here.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {combinedSavedSchools.map((sc) => (
                      <div key={sc.id} className="flex items-center justify-between gap-2 py-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate('schools-all', {
                              schoolId: sc.id,
                              sectionTab: sc.directory_section,
                            })
                          }
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <p className="truncate text-xs font-bold text-slate-900 hover:text-[#2563EB]">
                            {sc.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {sc.region} · {sc.directory_section}
                            {sc.category ? ` · ${sc.category}` : ''}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSavedSchool(sc.id)}
                          aria-label={`Remove ${sc.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Saved Learning Resources */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-[#EA580C]" />
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      Saved Learning Resources ({mySpaceData?.savedLearningResources.length || 0})
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('learning-centre')}
                    className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    Browse
                  </button>
                </div>
                {!mySpaceData || mySpaceData.savedLearningResources.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No saved learning resources yet. Save notes or past questions in the Learning Centre.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {mySpaceData.savedLearningResources.map((lr) => (
                      <div key={lr.id} className="flex items-center justify-between gap-2 py-2.5">
                        <button
                          type="button"
                          onClick={() => onNavigate('learning-centre')}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <p className="truncate text-xs font-bold text-slate-900 hover:text-[#2563EB]">
                            {lr.title}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {[lr.exam_type, lr.subject, lr.resource_type].filter(Boolean).join(' · ')}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSavedLearning(lr.id)}
                          aria-label={`Remove ${lr.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Saved Scholarships & Opportunities */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-[#C8960C]" />
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      Saved Scholarships ({mySpaceData?.savedOpportunities.length || 0})
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('opportunities')}
                    className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    Browse
                  </button>
                </div>
                {!mySpaceData || mySpaceData.savedOpportunities.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No saved scholarships or opportunities yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {mySpaceData.savedOpportunities.map((op) => (
                      <div key={op.id} className="flex items-center justify-between gap-2 py-2.5">
                        <button
                          type="button"
                          onClick={() => onNavigate('opportunities')}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <p className="truncate text-xs font-bold text-slate-900 hover:text-[#2563EB]">
                            {op.title}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {op.provider}
                            {op.deadline ? ` · Deadline: ${op.deadline}` : ''}
                            {op.tracking_status ? ` · ${op.tracking_status}` : ''}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSavedOpportunity(op.id)}
                          aria-label={`Remove ${op.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Saved Career Pathways */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <Signpost className="h-4 w-4 text-[#7C3AED]" />
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      Saved Career Pathways ({mySpaceData?.savedCareers.length || 0})
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('careers')}
                    className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    Browse
                  </button>
                </div>
                {!mySpaceData || mySpaceData.savedCareers.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No saved career pathways yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {mySpaceData.savedCareers.map((cp) => (
                      <div key={cp.id} className="flex items-center justify-between gap-2 py-2.5">
                        <button
                          type="button"
                          onClick={() => onNavigate('careers')}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <p className="truncate text-xs font-bold text-slate-900 hover:text-[#2563EB]">
                            {cp.title}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">{cp.career_category}</p>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSavedCareer(cp.id)}
                          aria-label={`Remove ${cp.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PROGRESS TAB */}
          {activeTab === 'progress' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-[#EA580C]" />
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Learning Progress
                    </h2>
                  </div>
                  <span className="tabular-nums font-display text-xl font-extrabold text-[#0B0B60]">
                    {progress?.learningPercent ?? 0}%
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={progress?.learningPercent ?? 0}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#16A34A]"
                    style={{width: `${progress?.learningPercent ?? 0}%`}}
                  />
                </div>
                <p className="text-xs text-slate-600 tabular-nums">
                  {progress?.viewedResourcesCount ?? 0} of {progress?.totalPublishedResources ?? 0}{' '}
                  published learning resources viewed · {progress?.savedResourcesCount ?? 0} saved.
                </p>

                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Recently Viewed Resources
                  </p>
                  {!mySpaceData || mySpaceData.recentLearningViews.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No viewed study resources recorded yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {mySpaceData.recentLearningViews.slice(0, 6).map((v) => (
                        <div key={`${v.item_id}-${v.viewed_at}`} className="py-2">
                          <p className="text-xs font-semibold text-slate-900">{v.title}</p>
                          <p className="text-[11px] text-slate-500">
                            {v.subtitle}
                            {v.viewed_at ? ` · ${v.viewed_at.slice(0, 10)}` : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('learning-centre')}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] cursor-pointer"
                >
                  <span>Open Learning Centre</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-[#15803D]" />
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Examination Progress
                  </h2>
                </div>
                <div className="grid grid-cols-3 gap-3 tabular-nums">
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="font-display text-lg font-extrabold text-slate-900">
                      {progress?.examCompletedTasksCount ?? 0}
                    </p>
                    <p className="text-[11px] text-slate-500">Tasks done</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="font-display text-lg font-extrabold text-slate-900">
                      {progress?.examPracticeAttemptedCount ?? 0}
                    </p>
                    <p className="text-[11px] text-slate-500">Questions tried</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="font-display text-lg font-extrabold text-slate-900">
                      {progress?.examPracticeCheckedCount ?? 0}
                    </p>
                    <p className="text-[11px] text-slate-500">Checked</p>
                  </div>
                </div>
                <p className="text-xs text-slate-600">
                  {progress?.examUpdatedAt
                    ? `Last updated on ${progress.examUpdatedAt.slice(0, 10)}.`
                    : 'No BECE or WASSCE practice tasks recorded yet.'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('results-bece')}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#15803D] px-4 py-2 text-xs font-bold text-white hover:bg-[#166534] cursor-pointer"
                  >
                    <span>BECE Support</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('results-wassce')}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <span>WASSCE Support</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* NOTIFICATIONS TAB */}
          {activeTab === 'notifications' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Your Notifications &amp; Notices
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {unreadAlertsCount} unread
                </span>
              </div>

              {oppAlerts.length === 0 &&
              counsellingAlerts.length === 0 &&
              examAlerts.length === 0 &&
              announcements.length === 0 ? (
                <div className="py-10 text-center">
                  <Bell className="mx-auto h-7 w-7 text-slate-300" />
                  <p className="mt-2 text-xs font-semibold text-slate-700">No notifications yet</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Deadline alerts for saved scholarships, counselling updates, and published notices
                    appear here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {counsellingAlerts.map((c) => (
                    <div key={c.key} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#7C3AED]">
                          Counselling · {c.status}
                        </p>
                        <p className="text-xs font-bold text-slate-900">
                          Booking {c.booking_ref} — {c.counsellor_name}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {c.counsellor_response ||
                            `${c.category} on ${c.appointment_date} at ${c.appointment_time} (${c.mode})`}
                        </p>
                      </div>
                      {!c.is_read ? (
                        <button
                          type="button"
                          onClick={() => markAlertRead(c.key)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Check className="h-3 w-3" /> Read
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400 shrink-0">Read</span>
                      )}
                    </div>
                  ))}

                  {oppAlerts.map((o) => (
                    <div key={o.key} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#C8960C]">
                          Scholarship Deadline · {o.deadline}
                        </p>
                        <p className="text-xs font-bold text-slate-900">{o.title}</p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {o.provider} —{' '}
                          {o.days_remaining === 0
                            ? 'Closes today'
                            : o.days_remaining === null
                              ? o.deadline_status
                              : `${o.days_remaining} day${o.days_remaining === 1 ? '' : 's'} remaining`}
                        </p>
                      </div>
                      {!o.is_read ? (
                        <button
                          type="button"
                          onClick={() => markAlertRead(o.key)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Check className="h-3 w-3" /> Read
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400 shrink-0">Read</span>
                      )}
                    </div>
                  ))}

                  {examAlerts.map((ex) => (
                    <div key={ex.key} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#15803D]">
                          Examination Notice
                        </p>
                        <p className="text-xs font-bold text-slate-900">{ex.title}</p>
                        <p className="mt-0.5 text-xs text-slate-600">{ex.message}</p>
                      </div>
                      {!ex.is_read ? (
                        <button
                          type="button"
                          onClick={() => markAlertRead(ex.key)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Check className="h-3 w-3" /> Read
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400 shrink-0">Read</span>
                      )}
                    </div>
                  ))}

                  {announcements.map((ann) => (
                    <div key={ann.id} className="py-3">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#B91C1C]">
                        Platform Announcement · {ann.category}
                      </p>
                      <p className="text-xs font-bold text-slate-900">{ann.title}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{ann.summary}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PROFILE & SETTINGS TAB */}
          {activeTab === 'settings' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <form
                onSubmit={handleSaveProfile}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
              >
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <User className="h-4 w-4 text-[#2563EB]" />
                  <h2 className="font-display text-base font-bold text-slate-900">
                    My Profile &amp; Preferences
                  </h2>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <label className="block sm:col-span-2">
                    <span className="text-xs font-semibold text-slate-700">Full Name</span>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      maxLength={120}
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700">Education Level</span>
                    <select
                      value={educationLevel}
                      onChange={(e) => setEducationLevel(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    >
                      <option value="">Select level…</option>
                      {EDUCATION_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700">Region</span>
                    <select
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    >
                      <option value="">Select region…</option>
                      {GHANA_16_REGIONS.map((reg) => (
                        <option key={reg} value={reg}>
                          {reg}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700">Target Examination</span>
                    <select
                      value={targetExam}
                      onChange={(e) => setTargetExam(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    >
                      <option value="">Select exam…</option>
                      {TARGET_EXAMS.map((ex) => (
                        <option key={ex} value={ex}>
                          {ex}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700">Phone Number</span>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      maxLength={32}
                      placeholder="+233..."
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    />
                  </label>

                  <label className="block sm:col-span-2">
                    <span className="text-xs font-semibold text-slate-700">
                      Current / Recent School
                    </span>
                    <input
                      type="text"
                      value={currentSchool}
                      onChange={(e) => setCurrentSchool(e.target.value)}
                      maxLength={140}
                      placeholder="Optional"
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    />
                  </label>
                </div>

                <div className="border-t border-slate-100 pt-3 space-y-2">
                  <p className="text-xs font-bold text-slate-800">Notification Preferences</p>
                  {[
                    {
                      label: 'Admission & prospectus notices',
                      checked: notifyAdmissions,
                      set: setNotifyAdmissions,
                    },
                    {
                      label: 'Scholarship deadline reminders',
                      checked: notifyScholarships,
                      set: setNotifyScholarships,
                    },
                    {
                      label: 'BECE & WASSCE exam alerts',
                      checked: notifyExams,
                      set: setNotifyExams,
                    },
                    {
                      label: 'Counselling appointment updates',
                      checked: notifyCounselling,
                      set: setNotifyCounselling,
                    },
                    {
                      label: 'Learning Centre resource updates',
                      checked: notifyLearning,
                      set: setNotifyLearning,
                    },
                  ].map((pref) => (
                    <label key={pref.label} className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pref.checked}
                        onChange={(e) => pref.set(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                      />
                      <span>{pref.label}</span>
                    </label>
                  ))}
                </div>

                {profileMsg && (
                  <p
                    className={`rounded-xl px-3 py-2 text-xs font-medium ${
                      profileMsg.type === 'ok'
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {profileMsg.text}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{savingProfile ? 'Saving…' : 'Save Profile'}</span>
                </button>
              </form>

              <div className="space-y-5">
                <form
                  onSubmit={handleChangePassword}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
                >
                  <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                    <KeyRound className="h-4 w-4 text-[#0B0B60]" />
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Change Password
                    </h2>
                  </div>

                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700">Current Password</span>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700">New Password</span>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700">
                      Confirm New Password
                    </span>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    />
                  </label>

                  {passwordMsg && (
                    <p
                      className={`rounded-xl px-3 py-2 text-xs font-medium ${
                        passwordMsg.type === 'ok'
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {passwordMsg.text}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0B0B60] px-5 py-2 text-xs font-bold text-white hover:bg-[#2B40B6] disabled:opacity-60 cursor-pointer"
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>{savingPassword ? 'Updating…' : 'Update Password'}</span>
                  </button>
                </form>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-2.5">
                  <h3 className="font-display text-sm font-bold text-slate-900">Account Security</h3>
                  <p className="text-xs text-slate-600">
                    Two-Factor Authentication (2FA):{' '}
                    <strong className="text-slate-900">
                      {user.mfa_enabled ? 'Enabled' : 'Not enabled'}
                    </strong>
                    {isStaffUser ? ' — Manage 2FA inside Administration Centre.' : '.'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Account email: <span className="font-medium text-slate-700">{user.email}</span>
                  </p>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
