import React, {useEffect, useState} from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookOpen,
  Building2,
  Check,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Microscope,
  Phone,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {ProspectusRecord, School} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {apiUrl} from '../utils/apiConfig';
import {pushBackInterceptor} from '../utils/nativeBridge';

export interface SchoolProfilePayload {
  school: School;
  programmes: Array<{
    id: number;
    name: string;
    classification: string;
    entry_requirements: string;
    cut_off_note: string;
  }>;
  prospectuses: ProspectusRecord[];
}

interface SchoolProfileModalProps {
  profile: SchoolProfilePayload;
  isSaved: boolean;
  isCompared: boolean;
  compareCount: number;
  compareFull: boolean;
  copied: boolean;
  onToggleSave: (school: School) => void;
  onToggleCompare: (school: School) => void;
  onCopyContact: (school: School) => void;
  onNavigateSection?: (section: string) => void;
  onClose: () => void;
}

type ProfileSectionTab = 'all' | 'overview' | 'programmes' | 'admissions' | 'facilities' | 'contacts';

function getSchoolInitials(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => !['of', 'and', 'the', 'for', 'in'].includes(w.toLowerCase()));
  if (words.length === 0) return 'EG';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
}

export const SchoolProfileModal: React.FC<SchoolProfileModalProps> = ({
  profile,
  isSaved,
  isCompared,
  compareCount,
  compareFull,
  copied,
  onToggleSave,
  onToggleCompare,
  onCopyContact,
  onNavigateSection,
  onClose,
}) => {
  const {school, programmes, prospectuses} = profile;
  const [activeTab, setActiveTab] = useState<ProfileSectionTab>('all');
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    return pushBackInterceptor(() => {
      onClose();
      return true;
    });
  }, [onClose]);

  const safeLogoUrl = sanitizeExternalUrl(school.logo_url, false, true);
  const safeWebsiteUrl = sanitizeExternalUrl(school.website);
  const safeFacebookUrl = sanitizeExternalUrl(school.facebook_url);
  const safeInstagramUrl = sanitizeExternalUrl(school.instagram_url);
  const safeYoutubeUrl = sanitizeExternalUrl(school.youtube_url);
  const safeOtherUrl = sanitizeExternalUrl(school.other_url);

  const isNumericCssps = /^\d{7}$/.test(school.code);
  const showOverview = activeTab === 'all' || activeTab === 'overview';
  const showProgrammes = activeTab === 'all' || activeTab === 'programmes';
  const showAdmissions = activeTab === 'all' || activeTab === 'admissions';
  const showFacilities = activeTab === 'all' || activeTab === 'facilities';
  const showContacts = activeTab === 'all' || activeTab === 'contacts';

  const verificationTone =
    school.verification_status === 'Verified'
      ? {
          border: 'border-emerald-200 bg-emerald-50/70',
          text: 'text-[#15803D]',
          label: 'Verified Record',
        }
      : school.verification_status === 'Provisional'
        ? {
            border: 'border-amber-200 bg-amber-50/70',
            text: 'text-amber-800',
            label: 'Provisional Record',
          }
        : {
            border: 'border-amber-300 bg-amber-50',
            text: 'text-amber-900',
            label: 'Unverified Listing',
          };

  const renderSourceWithLinks = (srcText: string) => {
    const src = srcText || 'Public Educational Directory';
    const urls = src.match(/https?:\/\/[^\s)]+/g);
    if (!urls || urls.length === 0) return <span>{src}</span>;
    return (
      <span>
        {src}{' '}
        <span className="ml-1 inline-flex flex-wrap gap-2">
          {urls.map((u) => {
            const safe = sanitizeExternalUrl(u);
            if (!safe) return null;
            return (
              <a
                key={u}
                href={safe}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 font-semibold text-[#2B40B6] underline"
              >
                <span>Source Link</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            );
          })}
        </span>
      </span>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="school-profile-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#070B45]/70 pt-[env(safe-area-inset-top,0px)] sm:p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] sm:max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom,0px)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Ghana 3-Colour Heritage Trim */}
        <div aria-hidden="true" className="grid h-1 w-full shrink-0 grid-cols-3">
          <div className="bg-[#2B40B6]" />
          <div className="bg-[#D4AF37]" />
          <div className="bg-[#15803D]" />
        </div>

        {/* Profile Hero Header */}
        <div className="shrink-0 bg-gradient-to-r from-[#070B45] via-[#0B0B60] to-[#1D35A8] px-5 py-5 sm:px-6 sm:py-6 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3.5 sm:gap-4">
              {safeLogoUrl && !logoFailed ? (
                <img
                  src={apiUrl(safeLogoUrl)}
                  alt={`${school.name} logo`}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-xl border border-[#D4AF37]/50 bg-white object-contain p-1 shadow-sm"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-14 w-14 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/60 bg-white/10 font-display text-lg font-extrabold text-[#F2D06B]"
                >
                  {getSchoolInitials(school.name)}
                </div>
              )}

              <div className="min-w-0">
                <p className="font-mono text-[11px] sm:text-xs text-[#F2D06B] tabular-nums">
                  {isNumericCssps ? `CSSPS ${school.code}` : `Ref ${school.code}`} ·{' '}
                  {school.institution_category || school.directory_section} · {school.school_type}
                </p>
                <h3
                  id="school-profile-title"
                  className="mt-1 font-display text-xl sm:text-2xl font-bold text-white leading-snug"
                >
                  {school.name}
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-slate-200">
                  {[school.town, school.district].filter(Boolean).join(', ')} · {school.region} Region ·{' '}
                  {school.boarding_status} ({school.gender_policy})
                </p>
              </div>
            </div>

            <button
              type="button"
              aria-label="Close institution profile"
              onClick={onClose}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/20 text-white/90 hover:bg-white/15 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Action Buttons & Section Tabs */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleSave(school)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  isSaved
                    ? 'border-[#D4AF37] bg-[#D4AF37] text-[#070B45]'
                    : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} />
                <span>{isSaved ? 'Saved to Favourites' : 'Save School'}</span>
              </button>

              <button
                type="button"
                disabled={compareFull}
                onClick={() => onToggleCompare(school)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  isCompared
                    ? 'border-[#F2D06B] bg-[#2B40B6] text-[#F2D06B]'
                    : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <Scale className="h-3.5 w-3.5" />
                <span>
                  {isCompared
                    ? `In Compare (${compareCount}/4)`
                    : compareFull
                      ? 'Compare Full (4/4)'
                      : `Add to Compare (${compareCount}/4)`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onCopyContact(school)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#F2D06B]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Details Copied' : 'Copy Details'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Organised Profile Section Switcher */}
        <div className="shrink-0 overflow-x-auto border-b border-slate-200 bg-[#F5F7FB] px-4 py-2 sm:px-6">
          <div className="flex items-center gap-1.5 min-w-max">
            {(
              [
                ['all', 'All Sections'],
                ['overview', 'Overview'],
                ['programmes', 'Programmes'],
                ['admissions', 'Admissions & Prospectuses'],
                ['facilities', 'Facilities & Gallery'],
                ['contacts', 'Contacts & Official Links'],
              ] as Array<[ProfileSectionTab, string]>
            ).map(([tabKey, tabLabel]) => {
              const active = activeTab === tabKey;
              return (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setActiveTab(tabKey)}
                  className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#0B0B60] text-white'
                      : 'text-slate-700 hover:bg-white hover:text-[#0B0B60]'
                  }`}
                >
                  {tabLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Profile Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* Verification & Unverified Transparency Strip */}
          <div className={`rounded-xl border p-4 text-xs space-y-1.5 ${verificationTone.border}`}>
            <div className="flex flex-wrap items-center gap-2 font-bold">
              {school.verification_status === 'Verified' ? (
                <ShieldCheck className={`h-4 w-4 shrink-0 ${verificationTone.text}`} />
              ) : (
                <AlertTriangle className={`h-4 w-4 shrink-0 ${verificationTone.text}`} />
              )}
              <span className={verificationTone.text}>
                {verificationTone.label}
                {school.verified_at ? ` · Last Checked ${school.verified_at}` : ''}
              </span>
              {school.accreditation_status && (
                <span className="font-semibold text-[#0B0B60]">· {school.accreditation_status}</span>
              )}
            </div>

            {school.verification_status === 'Unverified' && (
              <p className="text-xs font-medium text-amber-900">
                Unverified Information Notice: This school listing has not yet been confirmed against an official GES, NaSIA, CTVET, or GTEC register. Verify placement codes, fees, and contacts directly with the school before making decisions.
              </p>
            )}
            {school.verification_status === 'Provisional' && (
              <p className="text-xs text-amber-900">
                Provisional Notice: Core directory details are documented, while some institutional fields remain under ongoing confirmation.
              </p>
            )}

            <div className="text-slate-700">
              <strong className="text-[#0F172A]">Source of Record: </strong>
              {renderSourceWithLinks(school.source_of_info)}
            </div>
            {school.qualification_offered && (
              <div className="text-slate-700">
                <strong className="text-[#0F172A]">Qualification / Certification Offered: </strong>
                {school.qualification_offered}
              </div>
            )}
          </div>

          {/* SECTION 1: School Overview */}
          {showOverview && (
            <section className="space-y-3">
              <h4 className="flex items-center gap-2 font-display text-base font-bold text-[#0F172A]">
                <Building2 className="h-4 w-4 text-[#2B40B6]" />
                <span>School Overview</span>
              </h4>
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
                <p className="text-sm leading-relaxed text-slate-700">
                  {school.description || 'No narrative overview is currently published for this institution.'}
                </p>

                <dl className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <dt className="text-slate-500">Directory Category</dt>
                    <dd className="mt-0.5 font-semibold text-[#0F172A]">
                      {school.institution_category || school.directory_section}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Institution Type &amp; Ownership</dt>
                    <dd className="mt-0.5 font-semibold text-[#0F172A]">
                      {school.institution_type} · {school.school_type}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">School Category</dt>
                    <dd className="mt-0.5 font-semibold text-[#0F172A]">
                      {school.category && school.category !== 'Unclassified' ? school.category : 'Not classified under GES A/B/C'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Boarding &amp; Gender Policy</dt>
                    <dd className="mt-0.5 font-semibold text-[#0F172A]">
                      {school.boarding_status} · {school.gender_policy}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Region &amp; District</dt>
                    <dd className="mt-0.5 font-semibold text-[#0F172A]">
                      {school.region} Region · {school.district}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Town / Community</dt>
                    <dd className="mt-0.5 font-semibold text-[#0F172A]">{school.town}</dd>
                  </div>
                </dl>

                {school.stem_classification && (
                  <div className="rounded-lg border border-[#2B40B6]/20 bg-[#F5F7FB] p-3 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-[#0B0B60]">
                      <Microscope className="h-3.5 w-3.5 text-[#2B40B6]" />
                      <span>STEM Classification: {school.stem_classification}</span>
                    </div>
                    {school.stem_focus && (
                      <p className="mt-1 text-slate-700">Focus Areas: {school.stem_focus}</p>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* SECTION 2: Programmes Offered */}
          {showProgrammes && (
            <section className="space-y-3">
              <h4 className="flex items-center gap-2 font-display text-base font-bold text-[#0F172A]">
                <BookOpen className="h-4 w-4 text-[#2B40B6]" />
                <span>Programmes &amp; Technical Tracks Offered</span>
              </h4>

              {programmes.length === 0 && (!school.training_programmes || school.training_programmes.length === 0) ? (
                <div className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-4 text-xs text-slate-600">
                  Specific programme listings have not yet been published for this institution. Please confirm current approved programmes directly with the institution or GES/CTVET/GTEC.
                </div>
              ) : (
                <div className="space-y-4">
                  {school.training_programmes && school.training_programmes.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="mb-2.5 text-xs font-semibold text-[#0B0B60]">
                        {school.directory_section === 'TVET'
                          ? 'TVET Trades & Accredited Training Areas'
                          : 'Specialised Pathways & Technical Programmes'}
                      </div>
                      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs text-[#0F172A]">
                        {school.training_programmes.map((tp) => (
                          <li
                            key={tp}
                            className="rounded-lg border border-slate-200 bg-[#F5F7FB] px-3 py-2 font-medium"
                          >
                            {tp}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {programmes.length > 0 && (
                    <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                      {programmes.map((p) => (
                        <div key={p.id} className="p-3.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[#0F172A]">{p.name}</span>
                            <span className="font-semibold text-[#2B40B6]">{p.classification}</span>
                          </div>
                          {p.entry_requirements && (
                            <p className="mt-1 text-slate-700">{p.entry_requirements}</p>
                          )}
                          {p.cut_off_note && (
                            <p className="mt-0.5 text-slate-500">{p.cut_off_note}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* SECTION 3: Admissions & Available Prospectuses */}
          {showAdmissions && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 font-display text-base font-bold text-[#0F172A]">
                  <ClipboardList className="h-4 w-4 text-[#2B40B6]" />
                  <span>Admissions &amp; Available Prospectuses</span>
                </h4>
                {onNavigateSection && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateSection('prospectus');
                    }}
                    className="text-xs font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                  >
                    Open Admission &amp; Prospectus Centre →
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
                  <div className="font-semibold text-[#0F172A]">Admission Requirements</div>
                  <p className="text-slate-600 leading-relaxed">
                    {school.admission_requirements ||
                      'Not officially published in this record. Confirm directly with the school or CSSPS/CTVET/GTEC.'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
                  <div className="font-semibold text-[#0F172A]">Published Fees</div>
                  <p className="text-slate-600 leading-relaxed">
                    {school.published_fees ||
                      'Not officially published. Confirm approved schedules directly with the institution.'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
                  <div className="font-semibold text-[#0F172A]">Application Procedure</div>
                  <p className="text-slate-600 leading-relaxed">
                    {school.application_info ||
                      'Apply through official GES/CSSPS placement, CTVET portal, or the institution’s official admissions office.'}
                  </p>
                </div>
              </div>

              {prospectuses && prospectuses.length > 0 ? (
                <div className="space-y-2.5">
                  {prospectuses.map((pr) => {
                    const safePdf = pr.pdf_url ? sanitizeExternalUrl(pr.pdf_url, false, true) : null;
                    const safePortal = pr.official_portal_url
                      ? sanitizeExternalUrl(pr.official_portal_url)
                      : null;
                    return (
                      <div
                        key={pr.id}
                        className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-4 text-xs space-y-2"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="font-display text-sm font-bold text-[#0F172A]">
                              {pr.title}
                            </div>
                            <div className="text-[11px] text-slate-600">
                              {pr.academic_year} · {pr.version_label}
                              {pr.reporting_date ? ` · Reporting: ${pr.reporting_date}` : ''}
                              {pr.application_deadline ? ` · Deadline: ${pr.application_deadline}` : ''}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {safePdf && (
                              <a
                                href={apiUrl(safePdf)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-[#0B0B60] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2B40B6]"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>Prospectus PDF</span>
                              </a>
                            )}
                            {safePortal && (
                              <a
                                href={safePortal}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-[#2B40B6] bg-white px-3 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white"
                              >
                                <span>Admissions Portal</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        </div>

                        {pr.fees_summary && (
                          <p className="text-slate-700">
                            <strong>Published Fees Summary:</strong> {pr.fees_summary}
                          </p>
                        )}
                        {pr.uniform_notes && (
                          <p className="text-slate-700">
                            <strong>Uniform &amp; Dress Notes:</strong> {pr.uniform_notes}
                          </p>
                        )}
                        {pr.orientation_info && (
                          <p className="text-slate-700">
                            <strong>Orientation Information:</strong> {pr.orientation_info}
                          </p>
                        )}
                        {pr.documents && pr.documents.length > 0 && (
                          <p className="text-slate-700">
                            <strong>Required Documents:</strong> {pr.documents.join(' · ')}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-4 text-xs text-slate-600">
                  No individual school prospectus PDF is attached yet. Use the Admission &amp; Prospectus Centre for Ghana Boarding &amp; Day guidance checklists.
                </div>
              )}
            </section>
          )}

          {/* SECTION 4: Facilities & Campus Images */}
          {showFacilities && (
            <section className="space-y-3">
              <h4 className="font-display text-base font-bold text-[#0F172A]">
                Facilities &amp; Campus Environment
              </h4>
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs space-y-3">
                <p className="text-sm text-slate-700 leading-relaxed">
                  {school.facilities ||
                    'Facility inventory has not yet been officially published for this listing.'}
                </p>

                {school.gallery_images && school.gallery_images.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 pt-2">
                    {school.gallery_images.map((imgUrl, idx) => {
                      const safeImg = sanitizeExternalUrl(imgUrl, false, true);
                      if (!safeImg) return null;
                      return (
                        <a
                          key={`${safeImg}-${idx}`}
                          href={apiUrl(safeImg)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="overflow-hidden rounded-lg border border-slate-200 bg-[#F5F7FB]"
                        >
                          <img
                            src={apiUrl(safeImg)}
                            alt={`${school.name} campus view ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="h-32 w-full object-cover"
                          />
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* SECTION 5: Contacts & Official Links */}
          {showContacts && (
            <section className="space-y-3">
              <h4 className="font-display text-base font-bold text-[#0F172A]">
                Verified Contacts, Website &amp; Social Media Links
              </h4>
              <div className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-4 space-y-4">
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div>
                    <span className="text-slate-500">Physical Address: </span>
                    <span className="font-medium text-[#0F172A]">
                      {school.physical_address || 'Not publicly available'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Postal Address: </span>
                    <span className="font-medium text-[#0F172A]">
                      {school.postal_address || 'Not publicly available'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">GPS Location / Code: </span>
                    <span className="font-mono font-medium text-[#0F172A] tabular-nums">
                      {school.gps_location || 'Not publicly available'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Telephone: </span>
                    <span className="font-mono font-medium text-[#0F172A] tabular-nums">
                      {school.phone || 'Not publicly available'}
                      {school.alt_phone ? ` · Alt: ${school.alt_phone}` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Official Email: </span>
                    <span className="font-medium text-[#0F172A] break-all">
                      {school.email || 'Not publicly available'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Official Website: </span>
                    {safeWebsiteUrl ? (
                      <a
                        href={safeWebsiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#2B40B6] underline break-all"
                      >
                        {school.website}
                      </a>
                    ) : (
                      <span className="text-slate-600">Not publicly available</span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3">
                  {school.phone && (
                    <a
                      href={`tel:${school.phone}`}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B0B60] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2B40B6] transition-colors"
                    >
                      <Phone className="h-3.5 w-3.5" /> Call
                    </a>
                  )}
                  {school.whatsapp && (
                    <a
                      href={`https://wa.me/${school.whatsapp.replace(/[^0-9]/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#2B40B6]"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-[#15803D]" /> WhatsApp
                    </a>
                  )}
                  {school.email && (
                    <a
                      href={`mailto:${school.email}`}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#2B40B6]"
                    >
                      <Mail className="h-3.5 w-3.5 text-[#2B40B6]" /> Send Email
                    </a>
                  )}
                  {safeWebsiteUrl && (
                    <a
                      href={safeWebsiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#2B40B6]"
                    >
                      <Globe className="h-3.5 w-3.5 text-[#2B40B6]" /> Official Website
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {school.gps_location && (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(school.gps_location)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#2B40B6]"
                    >
                      <MapPin className="h-3.5 w-3.5 text-[#2B40B6]" /> Open Map
                    </a>
                  )}
                  {safeFacebookUrl && (
                    <a
                      href={safeFacebookUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#2B40B6]"
                    >
                      Facebook <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {safeInstagramUrl && (
                    <a
                      href={safeInstagramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#2B40B6]"
                    >
                      Instagram <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {safeYoutubeUrl && (
                    <a
                      href={safeYoutubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#2B40B6]"
                    >
                      YouTube <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {safeOtherUrl && (
                    <a
                      href={safeOtherUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#2B40B6]"
                    >
                      Official Link <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            </section>
          )}

          <p className="text-[11px] leading-relaxed text-slate-500">
            Notice: Institutional details, placement codes, fees, and accreditation should always be confirmed directly with the institution, GES/CSSPS, NaSIA, CTVET, or GTEC.
          </p>
        </div>
      </div>
    </div>
  );
};
