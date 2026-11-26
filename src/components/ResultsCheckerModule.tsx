import React, {useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Compass,
  ExternalLink,
  FileCheck2,
  GraduationCap,
  HelpCircle,
  Lock,
  School,
  ShieldAlert,
  Trophy,
  Users,
  Wrench,
} from 'lucide-react';
import {AdBanner} from './AdBanner';

interface ResultsCheckerModuleProps {
  initialExamTab?: 'bece' | 'wassce';
  onNavigateSection?: (section: string) => void;
}

const BECE_REQUIRED_DETAILS = [
  {
    label: 'BECE Index Number',
    detail: 'Your 10-digit WAEC Basic Education Certificate Examination candidate index number printed on your admission slip.',
  },
  {
    label: 'Examination Type',
    detail: 'Choose BECE (School) for JHS 3 school candidates or BECE (Private) for November/private candidates.',
  },
  {
    label: 'Examination Year',
    detail: 'Select the exact sitting year (e.g., 2025 or 2026) matching your candidate slip.',
  },
  {
    label: 'Date of Birth (Where Requested)',
    detail: 'Enter your registered date of birth when prompted by the official WAEC portal for candidate verification.',
  },
  {
    label: 'Valid WAEC Result Checker Voucher (Serial & PIN)',
    detail: 'Entered ONLY on WAEC’s official portal—never on third-party sites. Keep your voucher confidential.',
  },
];

const BECE_STEPS = [
  'Purchase a genuine WAEC BECE Result Checker voucher from an authorised bank, post office, or official mobile banking/USSD partner.',
  'Click "Open Official WAEC BECE Portal" below to open https://ghana.waecdirect.org securely in a new browser tab.',
  'Confirm your browser address bar shows https://ghana.waecdirect.org before typing any information.',
  'Enter your 10-digit Index Number, select BECE (School) or BECE (Private), choose your Exam Year, and provide Date of Birth if requested.',
  'Enter your Result Checker Serial Number and PIN on WAEC’s official page, then submit once to view and print your statement of results.',
];

const BECE_FAQS = [
  {
    q: 'Can I check my BECE results directly inside EduTrust Ghana?',
    a: 'No. EduTrust Ghana never asks for your index number, voucher serial, or PIN, and does not access private WAEC databases. Clicking our portal buttons opens WAEC Ghana’s official results website directly in a new tab.',
  },
  {
    q: 'How many times can one WAEC result checker voucher be used?',
    a: 'Official WAEC vouchers typically work for a limited number of checks for the same index number (confirm current usage limits printed on your voucher or WAECDIRECT page). Print or save a PDF of your results immediately so you do not exhaust checks.',
  },
  {
    q: 'What does "Withheld", "Pending", or "Cancelled" mean on WAEC results?',
    a: 'Withheld or pending notices indicate WAEC verification or investigation is ongoing. Do not pay unverified agents claiming to alter results—wait for official school headteacher guidance or contact a WAEC Ghana office directly via https://www.waecgh.org.',
  },
  {
    q: 'Where do I check SHS or TVET school placement after BECE?',
    a: 'Once GES opens placement, check your assigned Senior High or Technical/Vocational institute on the official CSSPS portal at https://www.cssps.gov.gh, then return here to review school details, programmes, and admission checklists.',
  },
];

const WASSCE_REQUIRED_DETAILS = [
  {
    label: 'WASSCE Index Number',
    detail: 'Your official WAEC West African Senior School Certificate Examination index number.',
  },
  {
    label: 'Examination Type',
    detail: 'Choose WASSCE (School) for May/June school candidates or WASSCE (Private) for Nov/Dec private candidates.',
  },
  {
    label: 'Examination Year',
    detail: 'Select the exact sitting year of the WASSCE examination you want to verify.',
  },
  {
    label: 'Date of Birth (Private / Verification)',
    detail: 'Required on WAEC portals especially for WASSCE Private candidates and security verification.',
  },
  {
    label: 'Valid Result Checker Voucher (Serial & PIN)',
    detail: 'Only enter your voucher serial number and PIN on official WAEC portals (ghana.waecdirect.org or eresults.waecgh.org).',
  },
];

const WASSCE_STEPS = [
  'Ensure you have an authorised WAEC Result Checker Serial Number and PIN.',
  'Open the official WAEC results checker (https://ghana.waecdirect.org or https://eresults.waecgh.org) using the verified links below.',
  'Verify the HTTPS padlock and official WAEC domain name in your browser bar.',
  'Select Examination Type (WASSCE School or WASSCE Private), Exam Year, enter your Index Number (plus Date of Birth if prompted), and enter your Serial Number and PIN.',
  'Print multiple clean copies of your WASSCE statement of results for tertiary, scholarship, or TVET applications before closing the page.',
];

const WASSCE_FAQS = [
  {
    q: 'Which official website checks WASSCE results in Ghana?',
    a: 'WAEC Ghana provides official checking via WAECDIRECT (https://ghana.waecdirect.org) and the WAEC Ghana e-Results portal (https://eresults.waecgh.org). Official advisories and regional office contacts are published at https://www.waecgh.org.',
  },
  {
    q: 'What happens if the results portal loads slowly on release day?',
    a: 'During nationwide BECE and WASSCE release windows, heavy traffic can temporarily slow down WAEC portals. Wait a few minutes before retrying (avoid refreshing repeatedly mid-submission), or check WAEC’s main website at https://www.waecgh.org for official service updates.',
  },
  {
    q: 'How are WASSCE grades A1 to C6 used for Ghanaian university or Technical University admission?',
    a: 'For most Ghanaian degree and HND/BTech programmes, Grades A1 to C6 are recognised credit passes, while D7 and E8 are passes and F9 is a fail. Specific core/elective cut-offs and aggregate limits vary strictly by institution, programme, and GTEC/institutional admissions rules.',
  },
  {
    q: 'Can D7 or E8 qualify for further study?',
    a: 'While many degree tracks require A1–C6 in required Core and Elective subjects, certain accredited Technical Universities, CTVET/HND diploma bridging programmes, or private-candidate re-sit pathways offer alternative progression. Always confirm directly with the admissions office of your target institution.',
  },
];

const WASSCE_GRADE_SCALE = [
  {grade: 'A1', remark: 'Excellent', tier: 'Credit Pass'},
  {grade: 'B2', remark: 'Very Good', tier: 'Credit Pass'},
  {grade: 'B3', remark: 'Good', tier: 'Credit Pass'},
  {grade: 'C4', remark: 'Credit', tier: 'Credit Pass'},
  {grade: 'C5', remark: 'Credit', tier: 'Credit Pass'},
  {grade: 'C6', remark: 'Credit', tier: 'Credit Pass'},
  {grade: 'D7', remark: 'Pass', tier: 'Non-Credit Pass'},
  {grade: 'E8', remark: 'Pass', tier: 'Non-Credit Pass'},
  {grade: 'F9', remark: 'Fail', tier: 'Fail'},
];

export const ResultsCheckerModule: React.FC<ResultsCheckerModuleProps> = ({
  initialExamTab = 'bece',
  onNavigateSection,
}) => {
  const [activeExam, setActiveExam] = useState<'bece' | 'wassce'>(initialExamTab);

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <div className="rounded-2xl border border-[#E0E0E1] bg-white p-6 sm:p-8 space-y-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
              Official WAEC Access Gateway · Basic, SHS &amp; Tertiary Transition
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#151515]">
              BECE &amp; WASSCE Results Checker
            </h1>
            <p className="mt-2 max-w-3xl text-sm sm:text-base text-[#424248]">
              Check your official WAEC BECE or WASSCE results safely through verified official WAEC Ghana portals, understand your grades, and take your next educational step on EduTrust Ghana.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Select examination results checker"
            className="inline-flex flex-wrap gap-1.5 rounded-xl bg-[#E0E0E1] p-1.5 self-start lg:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeExam === 'bece'}
              onClick={() => setActiveExam('bece')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeExam === 'bece'
                  ? 'bg-[#2B40B6] text-white shadow-sm'
                  : 'text-[#151515] hover:bg-white/80 hover:text-[#0B0B60]'
              }`}
            >
              <ClipboardCheck className="h-3.5 w-3.5 shrink-0" />
              <span>BECE Results Checker</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeExam === 'wassce'}
              onClick={() => setActiveExam('wassce')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeExam === 'wassce'
                  ? 'bg-[#2B40B6] text-white shadow-sm'
                  : 'text-[#151515] hover:bg-white/80 hover:text-[#0B0B60]'
              }`}
            >
              <FileCheck2 className="h-3.5 w-3.5 shrink-0" />
              <span>WASSCE Results Checker</span>
            </button>
          </div>
        </div>

        {/* Strict Security & Zero-PIN Protection Notice */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-xl border border-[#D4AF37]/60 bg-[#0B0B60] p-4 sm:p-5 text-white lg:col-span-7 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F2D06B]">
              <Lock className="h-4 w-4 shrink-0" /> Zero-Data Safety &amp; Pin Protection Promise
            </div>
            <p className="text-xs sm:text-sm leading-relaxed text-[#F2F2F2]">
              EduTrust Ghana <strong>never collects, requests, stores, or transmits</strong> your WAEC index number, scratch card / voucher PIN, serial number, or password. Our buttons open the verified official WAEC websites directly in a new tab where you enter your details safely.
            </p>
          </div>

          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 sm:p-5 text-amber-950 lg:col-span-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-900">
              <ShieldAlert className="h-4 w-4 shrink-0" /> Independence &amp; Official Portal Notice
            </div>
            <p className="text-xs leading-relaxed">
              EduTrust Ghana is an independent guidance platform and is <strong>not owned, operated, or endorsed by WAEC, GES, or CSSPS</strong>. If an official results site is busy during release periods, wait briefly and use the official WAEC fallback website (<span className="font-mono">www.waecgh.org</span>).
            </p>
          </div>
        </div>
      </div>

      {/* Dual Quick Access Cards (Always Visible for Instant Access to Either Service) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div
          className={`flex flex-col justify-between rounded-xl border p-5 transition-colors ${
            activeExam === 'bece'
              ? 'border-[#2B40B6] bg-white shadow-sm'
              : 'border-[#E0E0E1] bg-white hover:border-[#2B40B6]/60'
          }`}
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2B40B6]/20 bg-[#2B40B6]/10 text-[#2B40B6]">
                  <ClipboardCheck className="h-5 w-5 shrink-0" />
                </div>
                <div className="min-w-0">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                    Service 1 · Basic to SHS / TVET Transition
                  </span>
                  <h2 className="mt-0.5 font-display text-xl font-bold text-[#151515]">
                    BECE Results Checker
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveExam('bece')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer ${
                  activeExam === 'bece'
                    ? 'bg-[#0B0B60] text-white'
                    : 'border border-[#E0E0E1] bg-[#F2F2F2] text-[#151515] hover:border-[#2B40B6]'
                }`}
              >
                {activeExam === 'bece' ? 'Viewing Guide' : 'View BECE Guide'}
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#424248]">
              For JHS 3 candidates, private BECE candidates, parents, and basic school teachers checking official WAEC BECE statements of results and preparing for CSSPS SHS/TVET placement.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href="https://ghana.waecdirect.org"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0B0B60]"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              <span>Open Official WAEC BECE Portal</span>
            </a>
            <a
              href="https://www.cssps.gov.gh"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3.5 py-2.5 text-xs font-semibold text-[#151515] hover:border-[#2B40B6]"
            >
              <School className="h-3.5 w-3.5 shrink-0 text-[#2B40B6]" />
              <span>CSSPS School Placement</span>
            </a>
          </div>
        </div>

        <div
          className={`flex flex-col justify-between rounded-xl border p-5 transition-colors ${
            activeExam === 'wassce'
              ? 'border-[#2B40B6] bg-white shadow-sm'
              : 'border-[#E0E0E1] bg-white hover:border-[#2B40B6]/60'
          }`}
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700">
                  <FileCheck2 className="h-5 w-5 shrink-0" />
                </div>
                <div className="min-w-0">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                    Service 2 · SHS to Tertiary &amp; Career Transition
                  </span>
                  <h2 className="mt-0.5 font-display text-xl font-bold text-[#151515]">
                    WASSCE Results Checker
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveExam('wassce')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer ${
                  activeExam === 'wassce'
                    ? 'bg-[#0B0B60] text-white'
                    : 'border border-[#E0E0E1] bg-[#F2F2F2] text-[#151515] hover:border-[#2B40B6]'
                }`}
              >
                {activeExam === 'wassce' ? 'Viewing Guide' : 'View WASSCE Guide'}
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#424248]">
              For SHS graduates and private candidates verifying official WAEC WASSCE grades (A1–F9) for universities, Technical Universities, Colleges of Education, nursing, and scholarships.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href="https://ghana.waecdirect.org"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0B0B60]"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              <span>WAECDIRECT Results Portal</span>
            </a>
            <a
              href="https://eresults.waecgh.org"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3.5 py-2.5 text-xs font-semibold text-[#151515] hover:border-[#2B40B6]"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#2B40B6]" />
              <span>WAEC Ghana e-Results</span>
            </a>
          </div>
        </div>
      </div>

      {/* SERVICE A: BECE DETAILS */}
      {activeExam === 'bece' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Instructions & Official Portals */}
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-7 space-y-5">
              <div>
                <div className="flex items-center gap-2">
                  <BookOpen className="h-5 w-5 shrink-0 text-[#2B40B6]" />
                  <h2 className="font-display text-xl font-bold text-[#151515]">
                    Step-by-Step: How to Check Your BECE Results Safely
                  </h2>
                </div>
                <p className="mt-1 text-xs text-[#5A5A62]">
                  Follow these verified steps on WAEC’s official portal without sharing your voucher details with any third party.
                </p>
              </div>

              <ol className="space-y-3">
                {BECE_STEPS.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-3 text-sm text-[#424248]">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#2B40B6] font-mono text-xs font-bold text-white">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>

              <div className="rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#0B0B60]">
                  Verified Official WAEC &amp; GES Portals (Opens in New Tab)
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <a
                    href="https://ghana.waecdirect.org"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60]"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span>WAECDIRECT Official Results (ghana.waecdirect.org)</span>
                  </a>
                  <a
                    href="https://www.waecgh.org"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-4 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6]"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#2B40B6]" />
                    <span>WAEC Ghana Main Fallback (www.waecgh.org)</span>
                  </a>
                  <a
                    href="https://www.cssps.gov.gh"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37] bg-white px-4 py-2 text-xs font-semibold text-[#0B0B60] hover:bg-[#F2F2F2]"
                  >
                    <School className="h-3.5 w-3.5 shrink-0 text-[#2B40B6]" />
                    <span>Official CSSPS Placement (www.cssps.gov.gh)</span>
                  </a>
                </div>
                <p className="text-[11px] text-[#5A5A62]">
                  Portal busy or slow? During national release peaks, official WAEC servers may temporarily queue traffic. Pause for a few minutes before retrying or consult notices on <span className="font-mono">www.waecgh.org</span>.
                </p>
              </div>
            </div>

            {/* Required Information Checklist */}
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-5 space-y-4">
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-5 w-5 shrink-0 text-[#2B40B6]" />
                <h2 className="font-display text-lg font-bold text-[#151515]">
                  What You Need Before Visiting WAEC
                </h2>
              </div>
              <p className="text-xs text-[#5A5A62]">
                Have these items ready before opening the official WAEC results site (never type your voucher PIN on EduTrust Ghana):
              </p>
              <div className="space-y-2.5">
                {BECE_REQUIRED_DETAILS.map((item) => (
                  <div key={item.label} className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#151515]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#2B40B6] shrink-0" />
                      {item.label}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#424248]">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Next Steps After BECE Results */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                Next Steps After Checking Your BECE Results
              </p>
              <h2 className="mt-1 font-display text-xl font-bold text-[#151515]">
                Explore SHS, TVET, Programmes &amp; Placement Preparation
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-[#424248]">
                In BECE, grades run from <strong>Grade 1 (Highest)</strong> to <strong>Grade 9</strong>, and 6-subject aggregates combine English, Core Maths, Integrated Science, Social Studies, plus your best 2 subjects. Use your provisional grades with these EduTrust Ghana tools:
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  target: 'tools',
                  icon: Compass,
                  tone: 'border-indigo-200 bg-indigo-50 text-indigo-700',
                  title: 'BECE Selection & Aggregate Checker',
                  desc: 'Calculate your 6-subject BECE aggregate and review provisional SHS suitability.',
                },
                {
                  target: 'schools-shs',
                  icon: School,
                  tone: 'border-[#2B40B6]/20 bg-[#2B40B6]/10 text-[#2B40B6]',
                  title: 'Explore SHS Directory',
                  desc: 'Browse Category A, B, and C senior high schools across all 16 Ghanaian regions.',
                },
                {
                  target: 'schools-tvet',
                  icon: Wrench,
                  tone: 'border-amber-200 bg-amber-50 text-amber-700',
                  title: 'Explore TVET Institutions',
                  desc: 'Compare accredited CTVET / Ghana TVET Service institutes offering hands-on trades.',
                },
                {
                  target: 'programmes',
                  icon: BookOpen,
                  tone: 'border-sky-200 bg-sky-50 text-sky-700',
                  title: 'Compare SHS Programmes',
                  desc: 'Review Science, Arts, Business, Agric, Technical, Home Economics & Visual Arts.',
                },
                {
                  target: 'prospectus',
                  icon: ClipboardList,
                  tone: 'border-emerald-200 bg-emerald-50 text-emerald-700',
                  title: 'GES Admission Checklist',
                  desc: 'Download Boarding or Day preparation lists and official reporting checklists.',
                },
                {
                  target: 'counselling',
                  icon: Users,
                  tone: 'border-teal-200 bg-teal-50 text-teal-700',
                  title: 'Career Assessment & Counselling',
                  desc: 'Match interests with future pathways or request parent-approved guidance.',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.target}
                    type="button"
                    onClick={() => onNavigateSection?.(card.target)}
                    className="group flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4 text-center sm:text-left hover:border-[#2B40B6] hover:bg-white transition-colors cursor-pointer"
                  >
                    <div className={`flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl border ${card.tone}`}>
                      <Icon className="h-5 w-5 shrink-0" />
                    </div>
                    <div className="flex w-full min-w-0 flex-1 flex-col justify-between self-stretch">
                      <div>
                        <h3 className="font-display text-sm font-bold text-[#151515]">{card.title}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-[#424248]">{card.desc}</p>
                      </div>
                      <span className="mt-3 inline-flex items-center justify-center sm:justify-start gap-1 text-xs font-semibold text-[#2B40B6]">
                        <span>Open Tool</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* BECE FAQs */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-5 w-5 shrink-0 text-[#2B40B6]" />
              <h2 className="font-display text-lg font-bold text-[#151515]">BECE Results Checking FAQs</h2>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {BECE_FAQS.map((faq) => (
                <div key={faq.q} className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-4 space-y-1.5">
                  <h3 className="text-sm font-semibold text-[#151515]">{faq.q}</h3>
                  <p className="text-xs leading-relaxed text-[#424248]">{faq.a}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SERVICE B: WASSCE DETAILS */}
      {activeExam === 'wassce' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Instructions & Official Portals */}
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-7 space-y-5">
              <div>
                <div className="flex items-center gap-2">
                  <BookOpen className="h-5 w-5 shrink-0 text-[#2B40B6]" />
                  <h2 className="font-display text-xl font-bold text-[#151515]">
                    Step-by-Step: How to Check Your WASSCE Results Safely
                  </h2>
                </div>
                <p className="mt-1 text-xs text-[#5A5A62]">
                  Use only official WAEC Ghana domains to check your School or Private WASSCE results.
                </p>
              </div>

              <ol className="space-y-3">
                {WASSCE_STEPS.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-3 text-sm text-[#424248]">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#2B40B6] font-mono text-xs font-bold text-white">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>

              <div className="rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#0B0B60]">
                  Official WAEC WASSCE Results Portals (Opens in New Tab)
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <a
                    href="https://ghana.waecdirect.org"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60]"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span>WAECDIRECT Ghana (ghana.waecdirect.org)</span>
                  </a>
                  <a
                    href="https://eresults.waecgh.org"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-4 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6]/5"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span>WAEC e-Results Portal (eresults.waecgh.org)</span>
                  </a>
                  <a
                    href="https://www.waecgh.org"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-4 py-2 text-xs font-semibold text-[#151515] hover:border-[#2B40B6]"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#2B40B6]" />
                    <span>WAEC Ghana Corporate Fallback (www.waecgh.org)</span>
                  </a>
                </div>
                <p className="text-[11px] text-[#5A5A62]">
                  Experiencing high-traffic timeouts on results release day? Wait a few minutes before retrying, or check official announcements on <span className="font-mono">www.waecgh.org</span>.
                </p>
              </div>
            </div>

            {/* Required Details */}
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-5 space-y-4">
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-5 w-5 shrink-0 text-[#2B40B6]" />
                <h2 className="font-display text-lg font-bold text-[#151515]">
                  Required Information for WASSCE Checking
                </h2>
              </div>
              <p className="text-xs text-[#5A5A62]">
                Keep these ready before navigating to WAEC’s portal. EduTrust Ghana never asks for voucher PINs or candidate passwords:
              </p>
              <div className="space-y-2.5">
                {WASSCE_REQUIRED_DETAILS.map((item) => (
                  <div key={item.label} className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#151515]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#2B40B6] shrink-0" />
                      {item.label}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#424248]">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* WASSCE Grade Scale Reference */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[#151515]">
                  Understanding WASSCE Grades (A1–F9) &amp; Tertiary Admissions
                </h2>
                <p className="mt-1 text-xs text-[#424248]">
                  Reference guide to WAEC WASSCE grading tiers for universities, Technical Universities, and further training institutions.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E0E0E1] bg-[#F2F2F2] text-[#424248]">
                    <th className="px-3 py-2.5 font-semibold">WAEC Grade</th>
                    <th className="px-3 py-2.5 font-semibold">Standard Interpretation</th>
                    <th className="px-3 py-2.5 font-semibold">Admission Standing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E0E1]">
                  {WASSCE_GRADE_SCALE.map((row) => (
                    <tr key={row.grade}>
                      <td className="px-3 py-2 font-mono font-bold text-[#0B0B60]">{row.grade}</td>
                      <td className="px-3 py-2 text-[#151515]">{row.remark}</td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                            row.tier === 'Credit Pass'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : row.tier === 'Non-Credit Pass'
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-red-50 text-red-800 border border-red-200'
                          }`}
                        >
                          {row.tier}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
              <span>
                <strong>Admissions Disclaimer:</strong> Credit passes (A1–C6) in required Core and Elective subjects are the typical minimum baseline for degree/HND admission, but cut-off aggregates and departmental rules are set independently each year by universities, GTEC, and institutional admissions boards.
              </span>
            </div>
          </div>

          {/* Next Steps After WASSCE Results */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                Next Steps After Checking Your WASSCE Results
              </p>
              <h2 className="mt-1 font-display text-xl font-bold text-[#151515]">
                Plan Your University, Technical University, TVET or Scholarship Pathway
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  target: 'schools-tu',
                  icon: GraduationCap,
                  tone: 'border-[#2B40B6]/20 bg-[#2B40B6]/10 text-[#2B40B6]',
                  title: 'Technical Universities (GTEC)',
                  desc: 'Explore all 10 accredited public Technical Universities offering HND, BTech, and applied engineering degrees.',
                },
                {
                  target: 'schools-all',
                  icon: School,
                  tone: 'border-emerald-200 bg-emerald-50 text-emerald-700',
                  title: 'All Tertiary & Training Institutions',
                  desc: 'Browse universities, colleges of education, nursing/health training, STEM and TVET pathways.',
                },
                {
                  target: 'careers',
                  icon: Compass,
                  tone: 'border-indigo-200 bg-indigo-50 text-indigo-700',
                  title: 'Career Pathways & Subject Fit',
                  desc: 'Connect your WASSCE electives to Ghanaian degree courses, licensure routes, and careers.',
                },
                {
                  target: 'opportunities',
                  icon: Trophy,
                  tone: 'border-amber-200 bg-amber-50 text-amber-700',
                  title: 'Scholarships & Bursaries',
                  desc: 'Review verified educational scholarships, internships, and sponsorship calls.',
                },
                {
                  target: 'learning-centre',
                  icon: BookOpen,
                  tone: 'border-sky-200 bg-sky-50 text-sky-700',
                  title: 'Learning & Exam Prep Resources',
                  desc: 'Study notes and bridging preparation materials if planning a private re-sit or entry exam.',
                },
                {
                  target: 'counselling',
                  icon: Users,
                  tone: 'border-teal-200 bg-teal-50 text-teal-700',
                  title: 'Career Assessment & Counselling',
                  desc: 'Take the interest assessment or book a confidential guidance consultation.',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.target}
                    type="button"
                    onClick={() => onNavigateSection?.(card.target)}
                    className="group flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4 text-center sm:text-left hover:border-[#2B40B6] hover:bg-white transition-colors cursor-pointer"
                  >
                    <div className={`flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl border ${card.tone}`}>
                      <Icon className="h-5 w-5 shrink-0" />
                    </div>
                    <div className="flex w-full min-w-0 flex-1 flex-col justify-between self-stretch">
                      <div>
                        <h3 className="font-display text-sm font-bold text-[#151515]">{card.title}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-[#424248]">{card.desc}</p>
                      </div>
                      <span className="mt-3 inline-flex items-center justify-center sm:justify-start gap-1 text-xs font-semibold text-[#2B40B6]">
                        <span>Explore Pathway</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* WASSCE FAQs */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-5 w-5 shrink-0 text-[#2B40B6]" />
              <h2 className="font-display text-lg font-bold text-[#151515]">WASSCE Results Checking FAQs</h2>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {WASSCE_FAQS.map((faq) => (
                <div key={faq.q} className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-4 space-y-1.5">
                  <h3 className="text-sm font-semibold text-[#151515]">{faq.q}</h3>
                  <p className="text-xs leading-relaxed text-[#424248]">{faq.a}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <AdBanner placement="Career Guidance" onNavigateSection={onNavigateSection} />
    </div>
  );
};
