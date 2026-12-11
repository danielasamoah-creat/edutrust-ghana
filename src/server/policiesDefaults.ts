export const CURRENT_POLICY_VERSION = '2026-12-v2';

export interface PolicyItem {
  id: string;
  title: string;
  category?: string;
  updated: string;
  status?: 'Published' | 'Draft';
  requires_legal_review?: boolean;
  review_note?: string;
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
    category: 'Privacy & Data Governance',
    updated: '2026-12-10',
    status: 'Published',
    requires_legal_review: true,
    review_note:
      'Technical controls align with Ghana Data Protection Act, 2012 (Act 843) principles; formal Ghanaian legal review and Data Protection Commission (DPC) registration remain pending prior to commercial launch.',
    body: [
      'EduTrust Ghana enables students, parents, and educators to browse public school directories, learning resources, examination guidance, scholarships, and career pathways without creating an account.',
      'When creating an optional account or booking confidential guidance counselling, users must review this Privacy Notice, declare whether they are 18+ or under 18, and provide verifiable Parent/Guardian contact and consent details where under 18.',
      'Every privacy consent grant, policy version, and consent withdrawal is recorded in a dedicated consent audit ledger. Confidential support tickets, attachments, counselling bookings, and teacher-scoped candidate records remain isolated behind role-based access controls and are never sold or shared with advertisers.',
      'EduTrust Ghana does not claim completed legal certification or Data Protection Commission (DPC) registration merely from these technical safeguards; formal legal review and DPC registration remain required prior to public commercial launch.',
    ],
  },
  {
    id: 'terms',
    title: '2. Terms and Conditions',
    category: 'Platform Usage & Legal Terms',
    updated: '2026-11-01',
    status: 'Published',
    requires_legal_review: true,
    review_note: 'Requires Ghanaian legal counsel review prior to commercial public release.',
    body: [
      'EduTrust Ghana provides free educational discovery, examination support, and guidance tools for students, parents, guardians, teachers, counsellors, and educational institutions across Ghana.',
      'By using the platform, you agree to provide truthful information when submitting support tickets, school update suggestions, counselling bookings, or institution enquiries, and not to misrepresent EduTrust Ghana as an agency of WAEC, GES, NaCCA, NaSIA, CTVET, GTEC, or CSSPS.',
      'Educational information, cut-off guidance, timetables, and scholarship deadlines are compiled for reference and verification; EduTrust Ghana reserves the right to moderate submissions, update records, or suspend accounts that breach platform security or safeguarding rules.',
    ],
  },
  {
    id: 'cookie',
    title: '3. Cookie Policy',
    category: 'Browser Storage & Sessions',
    updated: '2026-12-10',
    status: 'Published',
    requires_legal_review: true,
    review_note: 'Requires legal review to confirm cookie/storage notice compliance prior to public commercial launch.',
    body: [
      'EduTrust Ghana uses strictly necessary HTTP-only session cookies and local browser storage strictly to maintain signed-in security sessions, remember saved learning/comparison bookmarks, and store admission checklist preferences (guest checklists expire automatically after 90 days of inactivity).',
      'We do NOT deploy third-party behavioural advertising cookies, cross-site ad retargeting trackers, or student profiling scripts. Ephemeral aggregate ad analytics visitor hashes are automatically scrubbed after 90 days while retaining anonymous impression totals.',
      'Users may clear browser storage or sign out at any time from the account menu or browser privacy controls. Public service-worker caching applies only to public static assets and never caches private account, counselling, or support ticket endpoints.',
    ],
  },
  {
    id: 'acceptable-use',
    title: '4. Acceptable Use Policy',
    category: 'Security & Conduct',
    updated: '2026-11-01',
    status: 'Published',
    requires_legal_review: true,
    review_note: 'Aligned technically with Act 772 and Act 1038; requires formal Ghanaian legal review before publication.',
    body: [
      'All visitors, students, counsellors, teachers, and administrators must use EduTrust Ghana lawfully and responsibly with reference to Ghana’s Electronic Transactions Act, 2008 (Act 772) and Cybersecurity Act, 2020 (Act 1038).',
      'Users must not attempt unauthorised access, credential stuffing, automated scraping of private records, injection attacks, uploading malicious or forged documents, spamming support channels, or submitting deceptive advertisements.',
      'Confirmed violations may result in immediate account deactivation, IP/session revocation, and preservation of audit logs where required for security investigation.',
    ],
  },
  {
    id: 'copyright',
    title: '5. Copyright and Intellectual Property Policy',
    category: 'Intellectual Property',
    updated: '2026-11-01',
    status: 'Published',
    requires_legal_review: true,
    review_note: 'Aligned technically with Ghana Copyright Act, 2005 (Act 690); requires legal counsel sign-off.',
    body: [
      'The EduTrust Ghana name, original open-book & shield logo suite, original application source code, database schema, and editorial study/career summaries belong to EduTrust Ghana.',
      'With reference to Ghana’s Copyright Act, 2005 (Act 690), third-party past papers, official timetables, and institutional prospectuses are only published where copyright permission or authorised distribution rights are confirmed, or via direct links to the issuing authority’s official portal.',
      'Rights holders who identify an inadvertent copyright concern may submit a takedown or attribution correction request via Support Tickets or megaprophetgyan@gmail.com for prompt review.',
    ],
  },
  {
    id: 'advertising',
    title: '6. Advertising and Sponsored Content Policy',
    category: 'Advertising & Sponsorship',
    updated: '2026-11-01',
    status: 'Published',
    requires_legal_review: true,
    review_note: 'Requires legal and commercial review covering advertiser disclosures and payment verification.',
    body: [
      'Free access for learners and families is supported through clearly labelled contextual educational sponsorships ("Sponsored" / "Advertisement").',
      'Every advertising campaign and advertiser must pass manual administrator review before going live. Only genuine, age-appropriate educational institutions, tertiary providers, TVET centres, bookshops, publishers, and EdTech services are eligible.',
      'EduTrust Ghana never sells user data, never tracks students across third-party websites, and never permits misleading scholarship, results-alteration, or guaranteed-admission claims. Suspicious or misleading adverts can be reported immediately through our Transparency & Reporting form.',
    ],
  },
  {
    id: 'child-safety',
    title: '7. Child and Student Protection Policy',
    category: 'Safeguarding & Minors',
    updated: '2026-12-10',
    status: 'Published',
    requires_legal_review: true,
    review_note: 'Technical safeguarding gates implemented; requires formal child-protection & Ghanaian legal review before commercial launch.',
    body: [
      'EduTrust Ghana serves JHS and SHS learners across Ghana, including minors under 18 years of age.',
      'Account registration requires age-bracket declaration; users under 18 must supply Parent/Guardian name, contact details, and consent confirmation. Signed-in under-18 student profiles are enforced server-side on counselling booking requests and cannot bypass guardian consent requirements.',
      'Counsellors must verify parent/guardian consent before confirming or completing any minor counselling appointment. Private counsellor session notes and safeguarding escalation notes remain isolated from students, parents, advertisers, and unauthorised staff. EduTrust Ghana never requests or stores WAEC Result Checker PINs or exam passwords.',
      'Teacher accounts require explicit Administrator school assignment and are restricted strictly to candidates assigned to their own school. Any safeguarding concern, inappropriate advert, or suspicious contact can be escalated urgently via +233544660316 or "Complaint / Safeguarding" in Help & Policies.',
    ],
  },
  {
    id: 'data-protection',
    title: '8. Data Protection Policy',
    category: 'Privacy & Data Governance',
    updated: '2026-12-10',
    status: 'Published',
    requires_legal_review: true,
    review_note:
      'Designed around Ghana Data Protection Act, 2012 (Act 843) principles; formal DPC registration and legal sign-off remain pending.',
    body: [
      'EduTrust Ghana applies technical safeguards aligned with Act 843 principles: salted scrypt password hashing, encrypted MFA secrets, HTTP-only sessions, CSRF origin protection, parameterised SQLite queries, strict teacher school-level scoping, and magic-byte upload validation.',
      'Automated data retention rules purge expired sessions and expired password-reset tokens immediately at startup, expire inactive guest checklists after 90 days, scrub ad-analytics visitor hashes after 90 days, and redact submitter contact PII on non-safeguarding closed support tickets after 365 days.',
      'Data subjects may export their personal records in portable JSON format from My Space -> Settings, update/withdraw consent preferences, or submit a formal Privacy Request ("Access / Export", "Rectification", "Erasure / Deletion", "Consent Withdrawal", or "Objection / Restriction") tracked on a 30-day statutory target window. Technical implementation does not constitute formal DPC registration or legal sign-off.',
    ],
  },
  {
    id: 'disclaimer',
    title: '9. Educational Guidance & Admission Disclaimer',
    category: 'Academic Guidance Notice',
    updated: '2026-11-01',
    status: 'Published',
    requires_legal_review: true,
    review_note: 'Requires legal review of educational guidance and CSSPS placement disclaimers.',
    body: [
      'Eligibility checks, aggregate estimators, subject combination guides, and career recommendations on EduTrust Ghana are advisory guidance only.',
      'Official BECE/WASSCE rules, CSSPS placement cut-offs, and tertiary entry quotas are set independently by WAEC, GES, CSSPS, GTEC, CTVET, and individual institutions. EduTrust Ghana does not guarantee admission, placement, or scholarship awards.',
    ],
  },
  {
    id: 'complaints',
    title: '10. Transparency, Contact & Complaints Policy',
    category: 'Governance & Reporting',
    updated: '2026-11-01',
    status: 'Published',
    requires_legal_review: false,
    review_note: 'Operational contact & complaints handling summary.',
    body: [
      'Users can report incorrect school records, broken links, suspicious advertisements, privacy concerns, or service complaints through the Support Ticket centre or direct helpline channels.',
      'Official Contact Channels — Telephone & WhatsApp: +233544660316 | Email: megaprophetgyan@gmail.com.',
      'Every submitted ticket receives a unique tracking reference code (e.g. SHSG-XXXXXX) so submitters can privately check status updates and administrator responses without exposing their conversation publicly.',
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
        category: typeof item.category === 'string' && item.category.trim() ? item.category.trim() : 'Platform Policy',
        updated: typeof item.updated === 'string' && item.updated.trim() ? item.updated.trim() : '2026-11-01',
        status: (item.status === 'Draft' ? 'Draft' : 'Published') as PolicyItem['status'],
        requires_legal_review:
          typeof item.requires_legal_review === 'boolean' ? item.requires_legal_review : true,
        review_note: typeof item.review_note === 'string' ? item.review_note.trim() : '',
        body: (item.body as unknown[]).map((p) => String(p || '').trim()).filter(Boolean),
      }))
      .filter((item) => item.title && item.body.length > 0);
    return cleaned.length > 0 ? cleaned : DEFAULT_PUBLIC_POLICIES;
  } catch {
    return DEFAULT_PUBLIC_POLICIES;
  }
}

