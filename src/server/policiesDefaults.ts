export interface PolicyItem {
  id: string;
  title: string;
  updated: string;
  body: string[];
}

export interface SupportInfo {
  support_phone: string;
  support_whatsapp: string;
  support_email: string;
  support_hours: string;
  independence_disclaimer: string;
  exam_guidance_notice: string;
  waec_direct_url: string;
  waec_eresults_url: string;
  waec_portal_url: string;
  cssps_portal_url: string;
  bece_guidance_note: string;
  wassce_guidance_note: string;
}

export const DEFAULT_SUPPORT_INFO: SupportInfo = {
  support_phone: '+233544660316',
  support_whatsapp: '+233544660316',
  support_email: 'megaprophetgyan@gmail.com',
  support_hours: 'Monday – Friday, 8:00 AM – 5:00 PM GMT (Africa/Accra)',
  independence_disclaimer:
    'EduTrust Ghana is an independent educational guidance platform serving learners, parents, and educators across Ghana. It is not owned, operated, or endorsed by WAEC, GES, NaCCA, NaSIA, CTVET, GTEC, or CSSPS.',
  exam_guidance_notice:
    'Always confirm official examination timetables, registration dates, and results exclusively on www.waecgh.org and https://ghana.waecdirect.org. EduTrust Ghana never requests or stores WAEC Result Checker PINs or passwords.',
  waec_direct_url: 'https://ghana.waecdirect.org',
  waec_eresults_url: 'https://eresults.waecgh.org',
  waec_portal_url: 'https://www.waecgh.org',
  cssps_portal_url: 'https://www.cssps.gov.gh',
  bece_guidance_note:
    'For JHS 3 and private BECE candidates: check verified official dates and use only official WAEC & CSSPS portals.',
  wassce_guidance_note:
    'For SHS and private WASSCE candidates: verify grades (A1–F9) solely through WAECDIRECT or WAEC Ghana e-Results.',
};

export function buildSupportInfo(settings: Record<string, string>): SupportInfo {
  return {
    support_phone: settings.support_phone || DEFAULT_SUPPORT_INFO.support_phone,
    support_whatsapp: settings.support_whatsapp || DEFAULT_SUPPORT_INFO.support_whatsapp,
    support_email: settings.support_email || DEFAULT_SUPPORT_INFO.support_email,
    support_hours: settings.support_hours || DEFAULT_SUPPORT_INFO.support_hours,
    independence_disclaimer: settings.independence_disclaimer || DEFAULT_SUPPORT_INFO.independence_disclaimer,
    exam_guidance_notice: settings.exam_guidance_notice || DEFAULT_SUPPORT_INFO.exam_guidance_notice,
    waec_direct_url: settings.waec_direct_url || DEFAULT_SUPPORT_INFO.waec_direct_url,
    waec_eresults_url: settings.waec_eresults_url || DEFAULT_SUPPORT_INFO.waec_eresults_url,
    waec_portal_url: settings.waec_portal_url || DEFAULT_SUPPORT_INFO.waec_portal_url,
    cssps_portal_url: settings.cssps_portal_url || DEFAULT_SUPPORT_INFO.cssps_portal_url,
    bece_guidance_note: settings.bece_guidance_note || DEFAULT_SUPPORT_INFO.bece_guidance_note,
    wassce_guidance_note: settings.wassce_guidance_note || DEFAULT_SUPPORT_INFO.wassce_guidance_note,
  };
}

export const DEFAULT_PUBLIC_POLICIES: PolicyItem[] = [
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

export function parsePoliciesSetting(raw: string | undefined): PolicyItem[] {
  if (!raw || !raw.trim()) return DEFAULT_PUBLIC_POLICIES;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_PUBLIC_POLICIES;
    const cleaned: PolicyItem[] = parsed
      .filter((item) => item && typeof item.title === 'string' && Array.isArray(item.body))
      .map((item, idx) => ({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `policy-${idx + 1}`,
        title: String(item.title).trim(),
        updated: typeof item.updated === 'string' && item.updated.trim() ? item.updated.trim() : '2026-09-01',
        body: (item.body as unknown[]).map((p) => String(p || '').trim()).filter(Boolean),
      }))
      .filter((item) => item.title && item.body.length > 0);
    return cleaned.length > 0 ? cleaned : DEFAULT_PUBLIC_POLICIES;
  } catch {
    return DEFAULT_PUBLIC_POLICIES;
  }
}
