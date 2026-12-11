import React, {useEffect, useState} from 'react';
import {
  Bell,
  CheckCircle2,
  ExternalLink,
  Globe,
  Headset,
  Mail,
  Megaphone,
  MessageCircle,
  Phone,
  ShieldCheck,
  Smartphone,
  type LucideIcon,
} from 'lucide-react';
import type {PlatformAnnouncement, PolicyItem, SupportInfo} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {apiFetch} from '../utils/apiConfig';

const FAQS = [
  {
    q: 'Is EduTrust Ghana free for Ghanaian students and parents?',
    a: 'Yes. All public school discovery, programme guides, STEM & TVET sections, selection checkers, and admission checklists are 100% free with no paid subscriptions or mandatory student accounts.',
  },
  {
    q: 'Is EduTrust Ghana operated by GES, CSSPS, NaCCA, or CTVET?',
    a: 'No. EduTrust Ghana is an independent educational guidance platform. Official school placement decisions are made exclusively by GES/CSSPS, and curriculum/TVET standards are set by NaCCA and CTVET.',
  },
  {
    q: 'Does the School Selection Checker guarantee admission?',
    a: 'No. Selection checker results are provisional guidance only. Official CSSPS cut-off points and placement thresholds are never guaranteed and vary each academic year.',
  },
  {
    q: 'How do I report incorrect school contact details or programme updates?',
    a: 'Use the Support Request form on this page with category "School Update Request" or "Incorrect Information", or contact us directly via WhatsApp (+233544660316) or email (megaprophetgyan@gmail.com).',
  },
];

const POLICIES: Array<{id: string; title: string; updated: string; body: string[]}> = [
  {
    id: 'privacy',
    title: '1. Privacy Policy',
    updated: '2026-09-01',
    body: [
      'EduTrust Ghana enables students, parents, and educators to browse public educational resources without registering or creating an account.',
      'We minimise personal data collection. When you save an admission checklist, only a random browser session identifier and your checked items are stored. When you submit a support request or advertising enquiry, we collect only the name, email, phone (optional), and message needed to respond.',
      'Authorised teachers and administrators may manage private candidate records strictly for educational guidance. Candidate records are never published, indexed publicly, or shared with advertisers.',
      'Designed with reference to Ghana’s Data Protection Act, 2012 (Act 843). Formal Data Protection Commission (DPC) registration and Ghanaian legal review are recommended prior to commercial public launch.',
    ],
  },
  {
    id: 'terms',
    title: '2. Terms and Conditions',
    updated: '2026-09-01',
    body: [
      'EduTrust Ghana provides educational guidance tools free of charge for personal, family, and authorised school counselling use.',
      'Users must not attempt unauthorised access to staff portals, scrape candidate data, upload malicious files, or misrepresent EduTrust Ghana as an official government portal.',
      'We reserve the right to update educational content, suspend abusive accounts, and moderate submitted enquiries.',
    ],
  },
  {
    id: 'copyright',
    title: '3. Copyright and Intellectual Property Notice',
    updated: '2026-09-01',
    body: [
      'The EduTrust Ghana name, original open-book & shield brand mark, original software source code, database structure, and editorial summaries are protected intellectual property.',
      'Factual school information is presented responsibly for public educational reference. EduTrust Ghana respects third-party copyrights under Ghana’s Copyright Act, 2005 (Act 690) and does not reproduce copyrighted third-party prospectuses without authorisation.',
      'EduTrust Ghana is independent and does not claim ownership, affiliation, or endorsement by WAEC, GES, NaCCA, NaSIA, CTVET, GTEC, or CSSPS.',
    ],
  },
  {
    id: 'advertising',
    title: '4. Advertising Policy',
    updated: '2026-09-01',
    body: [
      'EduTrust Ghana sustains free public access through clearly labelled contextual advertisements and sponsored educational listings ("Sponsored" / "Advertisement").',
      'Every advertisement is manually reviewed and approved by an administrator before publication. We accept suitable educational advertisers including schools, universities, accredited TVET institutes, publishers, bookshops, tutoring services, and educational technology providers.',
      'We do NOT use behavioural ad networks, do NOT profile minors, and NEVER grant advertisers access to student or candidate records.',
    ],
  },
  {
    id: 'acceptable-use',
    title: '5. Acceptable Use Policy',
    updated: '2026-09-01',
    body: [
      'Users and staff must use EduTrust Ghana lawfully and ethically in accordance with Ghana’s Electronic Transactions Act, 2008 (Act 772) and Cybersecurity Act, 2020 (Act 1038).',
      'Automated credential stuffing, SQL injection attempts, uploading malware, or sharing private candidate records outside authorised educational duties is strictly prohibited.',
    ],
  },
  {
    id: 'child-safety',
    title: '6. Student and Child Safety Policy',
    updated: '2026-09-01',
    body: [
      'EduTrust Ghana serves secondary school students and prospective candidates, including minors.',
      'Public browsing requires zero registration. Private candidate records are strictly isolated behind role-based backend authentication (Super Admin, Admin & Teacher only; blocked from Content Managers, Counsellors, Viewers, and Public users).',
      'Under Ghana’s Data Protection Act, 2012 (Act 843), minors under 18 booking guidance or counselling sessions require explicit Parent/Guardian consent and guardian contact details, and private counsellor session notes remain confidential.',
      'All advertisements are pre-screened to ensure age appropriateness, and no personalised behavioural ad tracking is performed on students.',
      'Concerns regarding safeguarding or inappropriate content may be reported immediately via +233544660316 or megaprophetgyan@gmail.com.',
    ],
  },
  {
    id: 'retention',
    title: '7. Data Retention and Deletion Policy',
    updated: '2026-09-01',
    body: [
      'Support tickets and advertising enquiries are retained only as long as necessary to resolve requests and maintain financial audit records.',
      'Expired authentication sessions are purged automatically. Administrators can archive or permanently delete candidate records, and authenticated users may delete their own non-sole-admin accounts directly from account settings.',
      'Data subjects may request access, correction, or deletion of personal information via megaprophetgyan@gmail.com.',
    ],
  },
  {
    id: 'disclaimer',
    title: '8. School Selection and Admission Disclaimer',
    updated: '2026-09-01',
    body: [
      'All eligibility checks, aggregate calculators, subject combinations, and career pathways on EduTrust Ghana are provisional educational guidance only.',
      'Official CSSPS placement rules, school cut-offs, and reporting instructions change annually. EduTrust Ghana does not guarantee admission, placement, or employment.',
      'Students and parents must always verify final requirements with their assigned senior high school, GES, CSSPS, or CTVET.',
    ],
  },
  {
    id: 'complaints',
    title: '9. Contact and Complaints Policy',
    updated: '2026-09-01',
    body: [
      'Questions, corrections, copyright notices, privacy requests, and complaints are handled promptly through our official support channels:',
      'Telephone & WhatsApp: +233544660316 | Email: megaprophetgyan@gmail.com.',
      'We acknowledge support requests with a unique ticket code and aim to review factual school corrections within 3 working days.',
    ],
  },
];

export const HelpPoliciesModule: React.FC<{initialSubTab?: 'support' | 'advertise' | 'policies' | 'platform'}> = ({
  initialSubTab = 'support',
}) => {
  const [tab, setTab] = useState<'support' | 'advertise' | 'policies' | 'platform'>(initialSubTab);
  const [policies, setPolicies] = useState<PolicyItem[]>(POLICIES);
  const [supportInfo, setSupportInfo] = useState<SupportInfo>({
    support_phone: '+233544660316',
    support_whatsapp: '+233544660316',
    support_email: 'megaprophetgyan@gmail.com',
    support_hours: 'Monday – Friday, 8:00 AM – 5:00 PM GMT (Africa/Accra)',
    independence_disclaimer: '',
    exam_guidance_notice: '',
  });
  const [announcements, setAnnouncements] = useState<PlatformAnnouncement[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([apiFetch('/api/public/policies'), apiFetch('/api/public/announcements')])
      .then(async ([polRes, annRes]) => {
        if (cancelled) return;
        if (polRes.ok) {
          const d = await polRes.json();
          if (Array.isArray(d.policies) && d.policies.length > 0) {
            setPolicies(d.policies);
          }
          if (d.supportInfo) {
            setSupportInfo((prev) => ({...prev, ...d.supportInfo}));
          }
        }
        if (annRes.ok) {
          const ad = await annRes.json();
          if (Array.isArray(ad.announcements)) {
            setAnnouncements(ad.announcements);
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Support form state
  const [supCat, setSupCat] = useState('General Support');
  const [supName, setSupName] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supSubject, setSupSubject] = useState('');
  const [supMessage, setSupMessage] = useState('');
  const [supStatus, setSupStatus] = useState<{ok?: boolean; msg: string} | null>(null);

  // Advertise With Us state
  const [adOrg, setAdOrg] = useState('');
  const [adCat, setAdCat] = useState('SHS / School');
  const [adName, setAdName] = useState('');
  const [adEmail, setAdEmail] = useState('');
  const [adPhone, setAdPhone] = useState('');
  const [adFormat, setAdFormat] = useState('Sponsored School Profile');
  const [adPlacement, setAdPlacement] = useState('School Directory');
  const [adMsg, setAdMsg] = useState('');
  const [adStatus, setAdStatus] = useState<{ok?: boolean; msg: string} | null>(null);

  const submitSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupStatus(null);
    try {
      const res = await apiFetch('/api/public/support', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          category: supCat,
          sender_name: supName,
          sender_email: supEmail,
          sender_phone: supPhone,
          subject: supSubject,
          message: supMessage,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setSupStatus({ok: true, msg: `${data.message} Ticket: ${data.ticket_code}`});
        setSupName('');
        setSupEmail('');
        setSupPhone('');
        setSupSubject('');
        setSupMessage('');
      } else {
        setSupStatus({ok: false, msg: data.error || 'Unable to submit support request.'});
      }
    } catch {
      setSupStatus({ok: false, msg: 'Network error while sending support request. Please try again.'});
    }
  };

  const submitAdEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdStatus(null);
    try {
      const res = await apiFetch('/api/public/ad-enquiry', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          organization_name: adOrg,
          category: adCat,
          contact_name: adName,
          contact_email: adEmail,
          contact_phone: adPhone,
          desired_format: adFormat,
          desired_placement: adPlacement,
          message: adMsg,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setAdStatus({ok: true, msg: data.message});
        setAdOrg('');
        setAdName('');
        setAdEmail('');
        setAdPhone('');
        setAdMsg('');
      } else {
        setAdStatus({ok: false, msg: data.error || 'Unable to submit enquiry.'});
      }
    } catch {
      setAdStatus({ok: false, msg: 'Network error while submitting advertising enquiry.'});
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#151515]">
            Help, Advertising, Policies & Platform Readiness
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm sm:text-base text-[#424248]">
            Reach our guidance support desk, submit an educational advertising enquiry, review our 9 public policies, or inspect brand & multi-platform documentation.
          </p>
        </div>

        <div className="inline-flex flex-wrap gap-1 rounded-lg bg-[#E0E0E1] p-1">
          {(
            [
              ['support', 'Help & Support', Headset],
              ['advertise', 'Advertise With Us', Megaphone],
              ['policies', 'Public Policies (9)', ShieldCheck],
              ['platform', 'Brand & Multi-Platform', Smartphone],
            ] as ReadonlyArray<readonly ['support' | 'advertise' | 'policies' | 'platform', string, LucideIcon]>
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === id ? 'bg-[#2B40B6] text-white shadow-sm' : 'text-[#151515] hover:bg-white/60 hover:text-[#0B0B60]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* HELP & SUPPORT */}
      {tab === 'support' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
              <h3 className="font-display text-lg font-semibold text-[#151515]">Direct General Support Channels</h3>
              <p className="text-sm text-[#424248]">
                Contact the general support helpline for institution record updates, technical issues, or platform feedback. For confidential career counselling, please use the dedicated <strong>Career Guidance &amp; Counselling</strong> booking system.
              </p>

              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3">
                  <div>
                    <div className="text-xs text-[#5A5A62]">Telephone</div>
                    <div className="font-mono font-medium text-[#151515]">{supportInfo.support_phone}</div>
                  </div>
                  <a
                    href={`tel:${supportInfo.support_phone.replace(/\s+/g, '')}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0B0B60]"
                  >
                    <Phone className="h-3.5 w-3.5" /> Call
                  </a>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3">
                  <div>
                    <div className="text-xs text-[#5A5A62]">WhatsApp</div>
                    <div className="font-mono font-medium text-[#151515]">{supportInfo.support_whatsapp}</div>
                  </div>
                  <a
                    href={`https://wa.me/${supportInfo.support_whatsapp.replace(/[^0-9]/g, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0B0B60]"
                  >
                    <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                  </a>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3">
                  <div className="min-w-0 pr-2">
                    <div className="text-xs text-[#5A5A62]">Email</div>
                    <div className="truncate font-medium text-[#151515]">{supportInfo.support_email}</div>
                  </div>
                  <a
                    href={`mailto:${supportInfo.support_email}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0B0B60] shrink-0"
                  >
                    <Mail className="h-3.5 w-3.5" /> Email
                  </a>
                </div>

                {supportInfo.support_hours && (
                  <div className="rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#424248]">
                    <strong className="text-[#151515]">Support Hours:</strong> {supportInfo.support_hours}
                  </div>
                )}
              </div>
            </div>

            {announcements.length > 0 && (
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-3">
                <h3 className="flex items-center gap-2 font-display text-base font-semibold text-[#151515]">
                  <Bell className="h-4 w-4 text-[#2B40B6]" />
                  <span>Published Educational Announcements</span>
                </h3>
                <div className="space-y-2.5">
                  {announcements.slice(0, 5).map((ann) => {
                    const safeUrl = sanitizeExternalUrl(ann.external_url, false, false);
                    return (
                      <div key={ann.id} className="rounded-lg border border-[#E0E0E1] bg-[#F8F9FC] p-3 space-y-1 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#2B40B6]">{ann.category}</span>
                          <span className="text-[11px] text-[#5A5A62]">{ann.published_at?.slice(0, 10)}</span>
                        </div>
                        <div className="font-semibold text-[#151515]">{ann.title}</div>
                        <p className="text-[#424248]">{ann.summary}</p>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#2B40B6] underline"
                          >
                            <span>{ann.action_label || 'Official Source'}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
              <h3 className="font-display text-lg font-semibold text-[#151515]">Frequently Asked Questions</h3>
              <div className="divide-y divide-[#E0E0E1]">
                {FAQS.map((f) => (
                  <div key={f.q} className="py-3 first:pt-0 last:pb-0">
                    <h4 className="text-sm font-semibold text-[#151515]">{f.q}</h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#424248]">{f.a}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <form onSubmit={submitSupport} className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-7 space-y-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#151515]">Submit a Private Support Request</h3>
              <p className="mt-1 text-xs text-[#5A5A62]">
                Report technical issues, incorrect school records, safeguarding concerns, or Act 843 privacy requests. Signed-in users can also download their data JSON directly under <strong>My Space &rarr; Account Settings</strong>.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#151515]">Request Category</label>
                <select
                  value={supCat}
                  onChange={(e) => setSupCat(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="General Support">General Support</option>
                  <option value="Technical Problem">Technical Problem</option>
                  <option value="Incorrect Information">Incorrect Information</option>
                  <option value="School Update Request">School Information Update Request</option>
                  <option value="Privacy & Data Request">Privacy &amp; Data Request (Act 843)</option>
                  <option value="Complaint / Safeguarding">Complaint / Child Safeguarding</option>
                  <option value="Suggestion">Suggestion</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Your Name *</label>
                <input
                  required
                  type="text"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Email Address *</label>
                <input
                  required
                  type="email"
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Phone / WhatsApp (Optional)</label>
                <input
                  type="tel"
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                  placeholder="+233..."
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#151515]">Subject *</label>
              <input
                required
                type="text"
                value={supSubject}
                onChange={(e) => setSupSubject(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#151515]">Message Details *</label>
              <textarea
                required
                rows={4}
                value={supMessage}
                onChange={(e) => setSupMessage(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              />
            </div>

            {supStatus && (
              <div
                className={`rounded-lg border p-3 text-xs ${
                  supStatus.ok ? 'border-[#2B40B6]/30 bg-[#2B40B6]/10 text-[#0B0B60]' : 'border-red-200 bg-red-50 text-red-900'
                }`}
              >
                {supStatus.msg}
              </div>
            )}

            <button
              type="submit"
              className="rounded-lg bg-[#2B40B6] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
            >
              Send Support Request
            </button>
          </form>
        </div>
      )}

      {/* ADVERTISE WITH US */}
      {tab === 'advertise' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-5 space-y-4">
            <h3 className="font-display text-lg font-semibold text-[#151515]">
              Ethical, Contextual Educational Advertising
            </h3>
            <p className="text-sm leading-relaxed text-[#424248]">
              EduTrust Ghana remains 100% free for Ghanaian families through transparent, administrator-approved educational sponsorships.
            </p>
            <ul className="space-y-2 text-xs text-[#424248]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2B40B6]" />
                <span>Eligible partners: SHS schools, universities, CTVET institutes, publishers, bookshops, tutoring & STEM hubs.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2B40B6]" />
                <span>Zero child profiling: contextual page placement only, never using private student data.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2B40B6]" />
                <span>Payment readiness: supports verified manual invoicing and server-side Paystack, Hubtel, or Flutterwave integration when merchant credentials are configured.</span>
              </li>
            </ul>
          </div>

          <form onSubmit={submitAdEnquiry} className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-7 space-y-4">
            <h3 className="font-display text-lg font-semibold text-[#151515]">Advertise With Us Enquiry</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#151515]">Organisation / School Name *</label>
                <input
                  required
                  type="text"
                  value={adOrg}
                  onChange={(e) => setAdOrg(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Advertiser Category</label>
                <select
                  value={adCat}
                  onChange={(e) => setAdCat(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="SHS / School">Senior High School</option>
                  <option value="University">University / Tertiary</option>
                  <option value="TVET Institution">Accredited TVET Institution</option>
                  <option value="Bookshop / Publisher">Publisher / Bookshop</option>
                  <option value="Tutoring / STEM">Tutoring / STEM Provider</option>
                  <option value="Technology Business">Computer / EdTech Business</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Contact Person *</label>
                <input
                  required
                  type="text"
                  value={adName}
                  onChange={(e) => setAdName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Contact Email *</label>
                <input
                  required
                  type="email"
                  value={adEmail}
                  onChange={(e) => setAdEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Desired Format</label>
                <select
                  value={adFormat}
                  onChange={(e) => setAdFormat(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="Sponsored School Profile">Sponsored School Profile</option>
                  <option value="Admission Announcement">Admission Announcement</option>
                  <option value="Open-Day Promotion">School Open-Day Promotion</option>
                  <option value="Educational Banner">Educational Banner</option>
                  <option value="Product Promotion">Educational Product Promotion</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Desired Placement</label>
                <select
                  value={adPlacement}
                  onChange={(e) => setAdPlacement(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="School Directory">School Directory</option>
                  <option value="Programme Guide">Programme Guide</option>
                  <option value="STEM">STEM Section</option>
                  <option value="TVET">TVET Section</option>
                  <option value="Admission Prospectus">Admission Prospectus</option>
                  <option value="Career Guidance">Career Guidance</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#151515]">Phone Number</label>
              <input
                type="tel"
                value={adPhone}
                onChange={(e) => setAdPhone(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#151515]">Campaign Message & Dates *</label>
              <textarea
                required
                rows={3}
                value={adMsg}
                onChange={(e) => setAdMsg(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              />
            </div>
            {adStatus && (
              <div
                className={`rounded-lg border p-3 text-xs ${
                  adStatus.ok ? 'border-[#2B40B6]/30 bg-[#2B40B6]/10 text-[#0B0B60]' : 'border-red-200 bg-red-50 text-red-900'
                }`}
              >
                {adStatus.msg}
              </div>
            )}
            <button
              type="submit"
              className="rounded-lg bg-[#2B40B6] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
            >
              Submit Advertising Enquiry
            </button>
          </form>
        </div>
      )}

      {/* 9 PUBLIC POLICIES */}
      {tab === 'policies' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
            <strong>Legal & Regulatory Review Notice:</strong> These 9 public policy documents accurately reflect the current EduTrust Ghana technical architecture and Ghanaian statutory framework (Data Protection Act 2012 Act 843, Copyright Act 2005 Act 690, Electronic Transactions Act 2008 Act 772, Cybersecurity Act 2020 Act 1038). Formal Ghanaian legal counsel and Data Protection Commission (DPC) registration should be verified prior to commercial public launch.
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {policies.map((pol) => (
              <article key={pol.id} className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[#5A5A62]">
                  <span>Last Reviewed: {pol.updated}</span>
                </div>
                <h3 className="font-display text-base font-bold text-[#151515]">{pol.title}</h3>
                {pol.body.map((para, i) => (
                  <p key={i} className="text-xs leading-relaxed text-[#424248]">
                    {para}
                  </p>
                ))}
              </article>
            ))}
          </div>
        </div>
      )}

      {/* BRAND KIT & MULTI-PLATFORM READINESS */}
      {tab === 'platform' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6">
            <h3 className="font-display text-lg font-semibold text-[#151515]">
              Official EduTrust Ghana Logo Suite
            </h3>
            <p className="mt-1 text-sm text-[#424248]">
              Official EduTrust Ghana navy blue and golden-yellow brand mark and derived app-icon assets prepared at exact aspect ratios for web, PWA, Android, and iOS distribution.
            </p>
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4 text-center">
                <img
                  src="/assets/aistudio/WhatsApp_Image_2026-12-02_at_1.20.00_PM_48ae48d9.jpeg"
                  alt="Official EduTrust Ghana Logo"
                  className="mx-auto h-16 w-16 rounded-xl bg-white p-1 object-contain"
                />
                <div className="mt-3 text-xs font-semibold text-[#151515]">Official Brand Logo</div>
                <a
                  href="/assets/aistudio/WhatsApp_Image_2026-12-02_at_1.20.00_PM_48ae48d9.jpeg"
                  download="EduTrust-Ghana-Official-Logo.jpeg"
                  className="mt-1 inline-block text-xs font-medium text-[#2B40B6] hover:text-[#0B0B60] hover:underline"
                >
                  Download JPEG
                </a>
              </div>
              <div className="rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4 text-center">
                <img
                  src="/pwa-512x512.png"
                  alt="EduTrust Ghana App Icon"
                  className="mx-auto h-16 w-16 rounded-xl bg-white p-1 object-contain"
                />
                <div className="mt-3 text-xs font-semibold text-[#151515]">App Icon (512×512 PNG)</div>
                <a href="/pwa-512x512.png" download className="mt-1 inline-block text-xs font-medium text-[#2B40B6] hover:text-[#0B0B60] hover:underline">
                  Download 512px PNG
                </a>
              </div>
              <div className="rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4 text-center">
                <img
                  src="/pwa-maskable-512x512.png"
                  alt="Maskable Mobile Icon"
                  className="mx-auto h-16 w-16 rounded-xl bg-white p-1 object-contain"
                />
                <div className="mt-3 text-xs font-semibold text-[#151515]">Maskable App Icon</div>
                <a href="/pwa-maskable-512x512.png" download className="mt-1 inline-block text-xs font-medium text-[#2B40B6] hover:text-[#0B0B60] hover:underline">
                  Download Maskable PNG
                </a>
              </div>
              <div className="rounded-xl border border-[#E0E0E1] bg-[#F2F2F2] p-4 text-center">
                <img
                  src="/apple-touch-icon.png"
                  alt="Apple Touch &amp; Favicon Asset"
                  className="mx-auto h-16 w-16 rounded-xl bg-white p-1 object-contain"
                />
                <div className="mt-3 text-xs font-semibold text-[#151515]">Apple Touch &amp; Favicon</div>
                <a href="/apple-touch-icon.png" download className="mt-1 inline-block text-xs font-medium text-[#2B40B6] hover:text-[#0B0B60] hover:underline">
                  Download 180px PNG
                </a>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="flex items-start gap-3.5 rounded-xl border border-[#E0E0E1] bg-white p-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#2B40B6]/15 bg-[#2B40B6]/10 text-[#2B40B6]">
                <Globe className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1.5">
                <h4 className="font-display text-base font-semibold text-[#151515]">1. Website & Installable PWA</h4>
                <p className="text-xs leading-relaxed text-[#424248]">
                  Active now with HTTPS-ready Express API, SQLite persistence, Web App Manifest, 192px/512px/maskable icons, Apple Touch icon, and Workbox caching restricted strictly to public educational endpoints (never caching candidate or account endpoints).
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5 rounded-xl border border-[#E0E0E1] bg-white p-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#2B40B6]/15 bg-[#2B40B6]/10 text-[#2B40B6]">
                <Smartphone className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1.5">
                <h4 className="font-display text-base font-semibold text-[#151515]">2. Android (Google Play AAB)</h4>
                <p className="text-xs leading-relaxed text-[#424248]">
                  Recommended architecture: Capacitor or React Native connecting to the shared EduTrust Ghana REST API. Requires local Android Studio build to generate a signed Android App Bundle (`.aab`), target current Google Play API level, Data Safety disclosure, and Store Review (not yet submitted).
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5 rounded-xl border border-[#E0E0E1] bg-white p-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#2B40B6]/15 bg-[#2B40B6]/10 text-[#2B40B6]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1.5">
                <h4 className="font-display text-base font-semibold text-[#151515]">3. iOS (Apple App Store)</h4>
                <p className="text-xs leading-relaxed text-[#424248]">
                  Recommended architecture: Capacitor iOS or React Native on macOS Xcode with registered Bundle ID, 180px+ icons, Privacy Nutrition Labels, age-rating declaration, TestFlight testing, and in-app account deletion (already implemented in Staff Portal).
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
