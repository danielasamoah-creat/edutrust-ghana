import React, {Suspense, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {
  AuthUser,
  DirectorySection,
  OpportunityDeadlineNotification,
  PlatformAnnouncement,
  Programme,
  School,
  StudentCounsellingNotification,
  StudentExamNotification,
  StudentMySpaceData,
  Subject,
  SubjectCombination,
} from './types';
import {authFetch, clearSessionToken, restoreNativeSessionToken} from './utils/authSession';
import {apiFetch, parseApiJson} from './utils/apiConfig';
import {
  pushBackInterceptor,
  registerAndroidBackButton,
  setupNativeDeepLinkHandler,
  setupNativeExternalLinkHandler,
  setupNativeLifecycle,
} from './utils/nativeBridge';
import {type StudentGuidanceTab} from './components/StudentGuidanceModule';
import {ErrorBoundary} from './components/ErrorBoundary';
import {OfflineIndicator} from './components/PWAInstallButton';
import {AdBanner} from './components/AdBanner';
import {AppShell, type MainSection, type SearchNavigateOptions} from './components/AppShell';
import {HomeSection, type PublicOverviewData} from './components/HomeSection';

const SchoolsModule = React.lazy(() =>
  import('./components/SchoolsModule').then((m) => ({default: m.SchoolsModule}))
);
const StudentGuidanceModule = React.lazy(() =>
  import('./components/StudentGuidanceModule').then((m) => ({default: m.StudentGuidanceModule}))
);
const ResultsCheckerModule = React.lazy(() =>
  import('./components/ResultsCheckerModule').then((m) => ({default: m.ResultsCheckerModule}))
);
const CounsellingModule = React.lazy(() =>
  import('./components/CounsellingModule').then((m) => ({default: m.CounsellingModule}))
);
const LearningCentreModule = React.lazy(() =>
  import('./components/LearningCentreModule').then((m) => ({default: m.LearningCentreModule}))
);
const OpportunitiesModule = React.lazy(() =>
  import('./components/OpportunitiesModule').then((m) => ({default: m.OpportunitiesModule}))
);
const ProspectusModule = React.lazy(() =>
  import('./components/ProspectusModule').then((m) => ({default: m.ProspectusModule}))
);
const HelpPoliciesModule = React.lazy(() =>
  import('./components/HelpPoliciesModule').then((m) => ({default: m.HelpPoliciesModule}))
);
const AdminWorkspace = React.lazy(() =>
  import('./components/AdminWorkspace').then((m) => ({default: m.AdminWorkspace}))
);
const MySpaceModule = React.lazy(() =>
  import('./components/MySpaceModule').then((m) => ({default: m.MySpaceModule}))
);
const AuthModal = React.lazy(() =>
  import('./components/AuthModal').then((m) => ({default: m.AuthModal}))
);

function SectionLoadingFallback() {
  return (
    <div className="rounded-xl border border-[#E0E0E1] bg-white p-10 text-center">
      <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#0B0B60] border-t-transparent" />
      <p className="mt-3 text-sm font-medium text-[#424248]">Loading section...</p>
    </div>
  );
}

export default function App() {
  const [section, setSection] = useState<MainSection>('home');
  const [schoolsSectionTab, setSchoolsSectionTab] = useState<DirectorySection | 'All'>('SHS');
  const [schoolsViewMode, setSchoolsViewMode] = useState<'directory' | 'compare'>('directory');
  const [schoolsSearchQuery, setSchoolsSearchQuery] = useState('');
  const [schoolsRegionFilter, setSchoolsRegionFilter] = useState('All');
  const [schoolsInitialId, setSchoolsInitialId] = useState<number | null>(null);
  const [guidanceTab, setGuidanceTab] = useState<StudentGuidanceTab>('programmes');
  const [resultsExamTab, setResultsExamTab] = useState<'bece' | 'wassce'>('bece');

  const [user, setUser] = useState<AuthUser | null>(null);
  const [bootstrapRequired, setBootstrapRequired] = useState(false);
  const [emailResetAvailable, setEmailResetAvailable] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [overview, setOverview] = useState<PublicOverviewData | null>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [combinations, setCombinations] = useState<SubjectCombination[]>([]);
  const [announcements, setAnnouncements] = useState<PlatformAnnouncement[]>([]);
  const [studentOppAlerts, setStudentOppAlerts] = useState<OpportunityDeadlineNotification[]>([]);
  const [studentCounsellingAlerts, setStudentCounsellingAlerts] = useState<StudentCounsellingNotification[]>([]);
  const [studentExamAlerts, setStudentExamAlerts] = useState<StudentExamNotification[]>([]);
  const [mySpaceData, setMySpaceData] = useState<StudentMySpaceData | null>(null);
  const [mySpaceLoading, setMySpaceLoading] = useState(false);

  const isStaffUser = Boolean(user && user.role !== 'public_user');

  const loadPublicData = useCallback(async () => {
    try {
      const [ovRes, scRes, prRes, annRes] = await Promise.all([
        apiFetch('/api/public/overview'),
        apiFetch('/api/public/schools'),
        apiFetch('/api/public/programmes'),
        apiFetch('/api/public/announcements'),
      ]);
      if (ovRes.ok) setOverview(await ovRes.json());
      if (scRes.ok) {
        const scData = await scRes.json();
        setSchools(scData.schools || []);
      }
      if (prRes.ok) {
        const prData = await prRes.json();
        setProgrammes(prData.programmes || []);
        setSubjects(prData.subjects || []);
        setCombinations(prData.combinations || []);
      }
      if (annRes.ok) {
        const annData = await annRes.json();
        setAnnouncements(Array.isArray(annData.announcements) ? annData.announcements : []);
      }
    } catch {
      // keep existing cached state when offline
    }
  }, []);

  const loadAuthState = useCallback(async () => {
    try {
      await restoreNativeSessionToken();
      const res = await authFetch('/api/auth/me');
      if (res.ok) {
        const parsed = await parseApiJson<{
          user?: AuthUser | null;
          bootstrapRequired?: boolean;
          emailResetAvailable?: boolean;
        }>(res);
        if (!parsed.ok || !parsed.data) return;
        const data = parsed.data;
        setUser(data.user || null);
        if (!data.user) await clearSessionToken();
        setBootstrapRequired(Boolean(data.bootstrapRequired));
        setEmailResetAvailable(Boolean(data.emailResetAvailable));
      }
    } catch {
      // ignore offline
    }
  }, []);

  const loadStudentAlerts = useCallback(async () => {
    if (!user) {
      setStudentOppAlerts([]);
      setStudentCounsellingAlerts([]);
      setStudentExamAlerts([]);
      return;
    }
    try {
      const [oppRes, counselRes, examRes] = await Promise.all([
        authFetch('/api/public/student/opportunities/state'),
        authFetch('/api/public/student/counselling/state'),
        authFetch('/api/public/student/exam-support/state'),
      ]);
      if (oppRes.ok) {
        const data = await oppRes.json();
        setStudentOppAlerts(Array.isArray(data.notifications) ? data.notifications : []);
      }
      if (counselRes.ok) {
        const cData = await counselRes.json();
        setStudentCounsellingAlerts(Array.isArray(cData.notifications) ? cData.notifications : []);
      }
      if (examRes.ok) {
        const eData = await examRes.json();
        setStudentExamAlerts(Array.isArray(eData.examNotifications) ? eData.examNotifications : []);
      }
    } catch {
      // ignore offline
    }
  }, [user]);

  const loadMySpace = useCallback(async () => {
    if (!user) {
      setMySpaceData(null);
      setMySpaceLoading(false);
      return;
    }
    setMySpaceLoading(true);
    try {
      const res = await authFetch('/api/public/student/myspace');
      if (res.ok) {
        const parsed = await parseApiJson<Record<string, unknown>>(res);
        if (parsed.ok && parsed.data) {
          setMySpaceData(parsed.data as unknown as StudentMySpaceData);
        }
      }
    } catch {
      // keep existing cached state when offline
    } finally {
      setMySpaceLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadPublicData();
    loadAuthState();
  }, [loadPublicData, loadAuthState]);

  useEffect(() => {
    loadStudentAlerts();
    loadMySpace();
  }, [loadStudentAlerts, loadMySpace]);

  useEffect(() => {
    if (user && (section === 'home' || section === 'my-space')) {
      loadMySpace();
    }
  }, [user, section, loadMySpace]);

  const shellAnnouncements = useMemo<PlatformAnnouncement[]>(() => {
    const unreadOppAlerts: PlatformAnnouncement[] = studentOppAlerts
      .filter((a) => !a.is_read)
      .map((a) => ({
        id: -10000 - a.opportunity_id,
        title: `Deadline Alert: ${a.title}`,
        category: 'Scholarships',
        summary: `${a.provider} — ${
          a.days_remaining === 0
            ? 'Closes today'
            : `${a.days_remaining} day${a.days_remaining === 1 ? '' : 's'} remaining`
        } (${a.deadline})`,
        action_label: 'Open Scholarships Centre',
        action_target: 'opportunities',
        external_url: '',
        source_attribution: a.tracking_status
          ? `Your status: ${a.tracking_status}`
          : 'Saved opportunity',
        is_published: 1,
        published_at: a.deadline,
      }));
    const unreadCounselAlerts: PlatformAnnouncement[] = studentCounsellingAlerts
      .filter((c) => !c.is_read)
      .map((c) => ({
        id: -20000 - c.booking_id,
        title: `Counselling Update (${c.booking_ref}): ${c.status}`,
        category: 'General',
        summary: c.counsellor_response
          ? c.counsellor_response
          : `${c.category} on ${c.appointment_date} at ${c.appointment_time} (${c.mode}) — ${c.counsellor_name}`,
        action_label: 'Open Counselling Services',
        action_target: 'counselling',
        external_url: '',
        source_attribution: `Counsellor: ${c.counsellor_name}`,
        is_published: 1,
        published_at: c.updated_at || c.appointment_date,
      }));
    const unreadExamScheduleAlerts: PlatformAnnouncement[] = studentExamAlerts
      .filter((e) => !e.is_read && e.kind === 'schedule')
      .map((e, idx) => ({
        id: -30000 - idx,
        title: `Verified Exam Date: ${e.title}`,
        category: 'Examinations',
        summary: e.message,
        action_label: 'Open Exam Centre',
        action_target: e.action_target || 'results-checker',
        external_url: e.external_url || '',
        source_attribution: e.issuing_authority || 'WAEC Ghana',
        is_published: 1,
        published_at: e.published_at,
      }));
    return [...unreadCounselAlerts, ...unreadOppAlerts, ...unreadExamScheduleAlerts, ...announcements];
  }, [studentOppAlerts, studentCounsellingAlerts, studentExamAlerts, announcements]);

  const clearInitialSchoolId = useCallback(() => {
    setSchoolsInitialId(null);
  }, []);

  const navigateTo = useCallback(
    (rawTarget: string, options?: SearchNavigateOptions) => {
      const cleanTarget = rawTarget.trim().replace(/^#/, '');
      const normalized = cleanTarget.toLowerCase();

      if (options) {
        setSchoolsSearchQuery(options.query ?? '');
        setSchoolsRegionFilter(options.region ?? 'All');
        setSchoolsInitialId(options.schoolId ?? null);
      } else if (
        normalized === 'schools-shs' ||
        normalized === 'schools-tvet' ||
        normalized === 'schools-tu' ||
        normalized === 'schools-stem' ||
        normalized === 'schools-other' ||
        normalized === 'schools-all' ||
        normalized === 'schools' ||
        normalized === 'school-directory' ||
        normalized === 'directory'
      ) {
        setSchoolsSearchQuery('');
        setSchoolsRegionFilter('All');
        setSchoolsInitialId(null);
      }

      if (normalized === 'schools-compare' || normalized === 'compare-schools') {
        setSchoolsSectionTab('All');
        setSchoolsViewMode('compare');
        setSection('schools');
      } else if (normalized === 'schools-shs') {
        setSchoolsViewMode('directory');
        setSchoolsSectionTab(options?.sectionTab ?? 'SHS');
        setSection('schools');
      } else if (normalized === 'schools-tvet') {
        setSchoolsViewMode('directory');
        setSchoolsSectionTab(options?.sectionTab ?? 'TVET');
        setSection('schools');
      } else if (normalized === 'schools-tu') {
        setSchoolsViewMode('directory');
        setSchoolsSectionTab(options?.sectionTab ?? 'Technical University');
        setSection('schools');
      } else if (normalized === 'schools-stem') {
        setSchoolsViewMode('directory');
        setSchoolsSectionTab(options?.sectionTab ?? 'STEM');
        setSection('schools');
      } else if (normalized === 'schools-other') {
        setSchoolsViewMode('directory');
        setSchoolsSectionTab(options?.sectionTab ?? 'Other Institutions');
        setSection('schools');
      } else if (
        normalized === 'schools-all' ||
        normalized === 'school-directory' ||
        normalized === 'directory'
      ) {
        setSchoolsViewMode('directory');
        setSchoolsSectionTab(options?.sectionTab ?? 'All');
        setSection('schools');
      } else if (normalized === 'programmes' || normalized === 'programme-guide') {
        setGuidanceTab('programmes');
        setSection('guidance');
      } else if (normalized === 'stem' || normalized === 'stem-hub' || normalized === 'stem-learning-hub') {
        setGuidanceTab('stem');
        setSection('guidance');
      } else if (normalized === 'tvet') {
        setGuidanceTab('tvet');
        setSection('guidance');
      } else if (normalized === 'careers' || normalized === 'career-guidance') {
        setGuidanceTab('careers');
        setSection('guidance');
      } else if (normalized === 'tools' || normalized === 'student-guidance-selection') {
        setGuidanceTab('selection');
        setSection('guidance');
      } else if (normalized === 'student-guidance-combos') {
        setGuidanceTab('combinations');
        setSection('guidance');
      } else if (normalized === 'results-bece') {
        setResultsExamTab('bece');
        setSection('results-checker');
      } else if (normalized === 'results-wassce') {
        setResultsExamTab('wassce');
        setSection('results-checker');
      } else if (normalized === 'results-checker') {
        setSection('results-checker');
      } else if (normalized === 'guidance') {
        setGuidanceTab('programmes');
        setSection('guidance');
      } else if (normalized === 'dashboard' || normalized === 'overview' || normalized === 'discover') {
        setSection('home');
      } else if (normalized === 'learning') {
        setSection('learning-centre');
      } else if (normalized === 'exams' || normalized === 'exams-practice') {
        setSection('results-checker');
      } else if (
        normalized === 'my-space' ||
        normalized === 'myspace' ||
        normalized === 'profile' ||
        normalized === 'account'
      ) {
        setSection('my-space');
      } else if (normalized === 'admission' || normalized === 'admission-prospectus') {
        setSection('prospectus');
      } else if (normalized === 'support') {
        setSection('help');
      } else {
        const allowed: MainSection[] = [
          'home',
          'schools',
          'results-checker',
          'guidance',
          'counselling',
          'learning-centre',
          'opportunities',
          'prospectus',
          'my-space',
          'help',
          'admin',
        ];
        if (!allowed.includes(normalized as MainSection)) return;
        if (normalized === 'admin' && !isStaffUser) {
          setShowAuthModal(true);
          return;
        }
        if (normalized === 'schools') {
          setSchoolsViewMode('directory');
          setSchoolsSectionTab(options?.sectionTab ?? 'All');
        }
        setSection(normalized as MainSection);
      }

      try {
        window.scrollTo({top: 0, behavior: 'smooth'});
      } catch {
        // Ignore scroll errors in restricted contexts
      }
    },
    [isStaffUser]
  );

  const navHistoryRef = useRef<
    Array<{
      section: MainSection;
      schoolsSectionTab: DirectorySection | 'All';
      schoolsViewMode: 'directory' | 'compare';
      guidanceTab: StudentGuidanceTab;
      resultsExamTab: 'bece' | 'wassce';
    }>
  >([
    {
      section: 'home',
      schoolsSectionTab: 'SHS',
      schoolsViewMode: 'directory',
      guidanceTab: 'programmes',
      resultsExamTab: 'bece',
    },
  ]);

  useEffect(() => {
    const current = {section, schoolsSectionTab, schoolsViewMode, guidanceTab, resultsExamTab};
    const stack = navHistoryRef.current;
    const last = stack[stack.length - 1];
    if (
      !last ||
      last.section !== current.section ||
      last.schoolsSectionTab !== current.schoolsSectionTab ||
      last.schoolsViewMode !== current.schoolsViewMode ||
      last.guidanceTab !== current.guidanceTab ||
      last.resultsExamTab !== current.resultsExamTab
    ) {
      stack.push(current);
      if (stack.length > 30) {
        stack.shift();
      }
    }
  }, [section, schoolsSectionTab, schoolsViewMode, guidanceTab, resultsExamTab]);

  const sectionRef = useRef<MainSection>(section);
  sectionRef.current = section;
  const navigateToRef = useRef(navigateTo);
  navigateToRef.current = navigateTo;

  useEffect(() => {
    const cleanupLifecycle = setupNativeLifecycle();
    const cleanupExternalLinks = setupNativeExternalLinkHandler();
    const cleanupDeepLinks = setupNativeDeepLinkHandler((incomingUrl) => {
      try {
        const parsed = new URL(incomingUrl);
        if (parsed.hash && parsed.hash.length > 1) {
          navigateToRef.current(parsed.hash);
        }
      } catch {
        if (incomingUrl.startsWith('#')) {
          navigateToRef.current(incomingUrl);
        }
      }
    });
    const cleanupBack = registerAndroidBackButton(() => {
      const stack = navHistoryRef.current;
      if (stack.length > 1) {
        stack.pop();
        const prev = stack[stack.length - 1];
        if (prev) {
          setSchoolsSectionTab(prev.schoolsSectionTab);
          setSchoolsViewMode(prev.schoolsViewMode);
          setGuidanceTab(prev.guidanceTab);
          setResultsExamTab(prev.resultsExamTab);
          setSection(prev.section);
          return true;
        }
      }
      if (sectionRef.current !== 'home') {
        setSection('home');
        return true;
      }
      return false;
    });
    return () => {
      cleanupBack();
      cleanupDeepLinks();
      cleanupExternalLinks();
      cleanupLifecycle();
    };
  }, []);

  useEffect(() => {
    if (!showAuthModal) return;
    return pushBackInterceptor(() => {
      setShowAuthModal(false);
      return true;
    });
  }, [showAuthModal]);

  const initialHashAppliedRef = useRef(false);

  useEffect(() => {
    const syncFromHash = () => {
      if (window.location.hash && window.location.hash.length > 1) {
        navigateTo(window.location.hash);
      }
    };
    if (!initialHashAppliedRef.current) {
      initialHashAppliedRef.current = true;
      syncFromHash();
    }
    window.addEventListener('hashchange', syncFromHash);
    return () => {
      window.removeEventListener('hashchange', syncFromHash);
    };
  }, [navigateTo]);

  const handleLogout = async () => {
    try {
      await authFetch('/api/auth/logout', {method: 'POST'});
    } finally {
      await clearSessionToken();
      setUser(null);
      setMySpaceData(null);
      if (section === 'admin') setSection('home');
    }
  };

  return (
    <>
      <AppShell
        section={section}
        schoolsSectionTab={schoolsSectionTab}
        schoolsViewMode={schoolsViewMode}
        user={user}
        announcements={shellAnnouncements}
        programmes={programmes}
        supportPhone={overview?.settings.support_phone}
        supportEmail={overview?.settings.support_email}
        onNavigate={navigateTo}
        onOpenAuth={() => setShowAuthModal(true)}
        onLogout={handleLogout}
        footerSlot={
          section !== 'admin' ? (
            <AdBanner placement="Footer" onNavigateSection={(t) => navigateTo(t)} className="mb-8" />
          ) : null
        }
      >
        <ErrorBoundary>
          <Suspense fallback={<SectionLoadingFallback />}>
          {section === 'home' && (
            <HomeSection
              overview={overview}
              schools={schools}
              programmes={programmes}
              announcements={announcements}
              user={user}
              progressSummary={mySpaceData?.progress ?? null}
              progressLoading={mySpaceLoading}
              onOpenAuth={() => setShowAuthModal(true)}
              onNavigate={navigateTo}
            />
          )}

          {section === 'results-checker' && (
            <ResultsCheckerModule
              user={user}
              initialExamTab={resultsExamTab}
              onNavigateSection={(t) => navigateTo(t)}
              onNotificationsChanged={loadStudentAlerts}
            />
          )}

          {section === 'schools' && (
            <SchoolsModule
              programmes={programmes}
              user={user}
              initialDirectorySection={schoolsSectionTab}
              initialViewMode={schoolsViewMode}
              initialSearchQuery={schoolsSearchQuery}
              initialRegionFilter={schoolsRegionFilter}
              initialSchoolId={schoolsInitialId}
              onClearInitialSchoolId={clearInitialSchoolId}
              onNavigateSection={(t) => navigateTo(t)}
            />
          )}

          {section === 'guidance' && (
            <StudentGuidanceModule
              initialTab={guidanceTab}
              schools={schools}
              programmes={programmes}
              subjects={subjects}
              combinations={combinations}
              onNavigateSection={(t) => navigateTo(t)}
            />
          )}

          {section === 'counselling' && (
            <CounsellingModule
              user={user}
              programmes={programmes}
              onNavigateSection={(t) => navigateTo(t)}
              onNotificationsChanged={loadStudentAlerts}
            />
          )}

          {section === 'learning-centre' && (
            <LearningCentreModule user={user} onNavigateSection={(t) => navigateTo(t)} />
          )}

          {section === 'opportunities' && (
            <OpportunitiesModule
              user={user}
              onNavigateSection={(t) => navigateTo(t)}
              onNotificationsChanged={loadStudentAlerts}
            />
          )}

          {section === 'prospectus' && (
            <ProspectusModule schools={schools} user={user} onNavigateSection={(t) => navigateTo(t)} />
          )}

          {section === 'my-space' && (
            <MySpaceModule
              user={user}
              mySpaceData={mySpaceData}
              loading={mySpaceLoading}
              schools={schools}
              announcements={announcements}
              oppAlerts={studentOppAlerts}
              counsellingAlerts={studentCounsellingAlerts}
              examAlerts={studentExamAlerts}
              supportPhone={overview?.settings.support_phone}
              supportEmail={overview?.settings.support_email}
              onRefreshMySpace={loadMySpace}
              onRefreshAlerts={loadStudentAlerts}
              onRefreshUser={loadAuthState}
              onOpenAuth={() => setShowAuthModal(true)}
              onLogout={handleLogout}
              onNavigate={navigateTo}
            />
          )}

          {section === 'help' && <HelpPoliciesModule />}

          {section === 'admin' && isStaffUser && user && (
            <AdminWorkspace
              user={user}
              programmes={programmes}
              onLogout={handleLogout}
              onRefreshPublicData={loadPublicData}
              onRefreshUser={loadAuthState}
            />
          )}
          </Suspense>
        </ErrorBoundary>
      </AppShell>

      {showAuthModal && (
        <Suspense fallback={null}>
          <AuthModal
            bootstrapRequired={bootstrapRequired}
            emailResetAvailable={emailResetAvailable}
            onClose={() => setShowAuthModal(false)}
            onAuthenticated={(authUser) => {
              setUser(authUser);
              if (authUser.role === 'super_admin' || authUser.role === 'admin') {
                setBootstrapRequired(false);
              }
              setShowAuthModal(false);
              if (authUser.role !== 'public_user') {
                setSection('admin');
              }
            }}
          />
        </Suspense>
      )}

      <OfflineIndicator />
    </>
  );
}
