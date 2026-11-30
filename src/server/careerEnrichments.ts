import type Database from 'better-sqlite3';

export function applyCareerPathwayEnrichments(db: Database.Database): void {
  const enrichStmt = db.prepare(`
    UPDATE career_pathways
    SET career_category = CASE WHEN TRIM(career_category) = '' THEN ? ELSE career_category END,
        secondary_categories_json = CASE WHEN secondary_categories_json = '[]' THEN ? ELSE secondary_categories_json END,
        responsibilities_json = CASE WHEN responsibilities_json = '[]' THEN ? ELSE responsibilities_json END,
        required_qualifications = CASE WHEN TRIM(required_qualifications) = '' THEN ? ELSE required_qualifications END,
        tvet_pathways_json = CASE WHEN tvet_pathways_json = '[]' THEN ? ELSE tvet_pathways_json END,
        certifications_json = CASE WHEN certifications_json = '[]' THEN ? ELSE certifications_json END,
        career_progression_json = CASE WHEN career_progression_json = '[]' THEN ? ELSE career_progression_json END
    WHERE slug = ?
  `);

  const enrichments: Array<[string, string[], string[], string, string[], string[], string[], string]> = [
    [
      'Health and Medicine',
      ['Science and Research'],
      [
        'Examine patients, interpret diagnostic tests, and establish treatment plans',
        'Prescribe evidence-based medication and monitor clinical recovery',
        'Educate families and communities on disease prevention and maternal/child health',
        'Collaborate with nurses, pharmacists, and allied health teams in clinics and hospitals',
      ],
      'WASSCE passes in Core subjects and General Science electives (Biology, Chemistry, Physics / Elective Maths). Specific admission cut-offs and interview requirements must be confirmed directly on official Ghanaian medical school and Nursing & Midwifery Council portals.',
      ['Health Care Assistant & Community Health Worker Diplomas (accredited health colleges)'],
      ['Medical & Dental Council of Ghana (MDC) Provisional & Permanent Registration', 'Ghana College of Physicians and Surgeons Fellowships'],
      ['Medical Student (MBChB / BDS)', 'House Officer (Internship)', 'Medical Officer', 'Senior Medical Officer / Resident Specialist', 'Consultant Physician or Medical Director'],
      'medical-doctor',
    ],
    [
      'Engineering and Technology',
      ['Skilled Trades and Technical Careers'],
      [
        'Prepare structural calculations, technical drawings, and engineering bills of quantities',
        'Inspect construction sites, roads, bridges, and water/sanitation works for safety',
        'Coordinate contractors, materials testing, and environmental compliance standards',
      ],
      'WASSCE passes in Core subjects alongside General Science or Technical electives (Physics, Elective Mathematics, Chemistry or Technical Drawing), or CTVET National Certificate/HND progression. Verify exact entry requirements with GTEC-accredited universities and Technical Universities.',
      ['CTVET Civil & Building Construction Certificates', 'HND Civil Engineering (Technical Universities) bridging to BTech'],
      ['Ghana Institution of Engineering (GhIE) Professional Engineer Registration'],
      ['Student / Graduate Engineer', 'Assistant Site Engineer', 'Licensed Professional Civil Engineer (GhIE)', 'Principal Project Engineer', 'Engineering Director or Independent Consultant'],
      'civil-engineer',
    ],
    [
      'Engineering and Technology',
      ['Science and Research', 'Entrepreneurship'],
      [
        'Design, build, and test web applications, mobile tools, and backend APIs',
        'Secure databases, manage cloud infrastructure, and maintain software reliability',
        'Collaborate with product designers and stakeholders to solve institutional or SME challenges',
      ],
      'WASSCE credit passes in Core Mathematics and English plus Elective Mathematics, Computing/ICT, or Science/Technical electives, or Technical University HND/Diploma routes. Always check official university and Technical University admission brochures.',
      ['CTVET Information & Communication Technology Diplomas', 'HND Computer Science / Network Management (Technical Universities)'],
      ['Institute of ICT Professionals Ghana (IIPGH) Membership', 'Recognised Cloud, Cybersecurity & Software Engineering Credentials'],
      ['Junior Software Developer', 'Software Engineer', 'Senior Engineer / Systems Architect', 'Engineering Manager or Tech Venture Founder'],
      'software-engineer',
    ],
    [
      'Business and Finance',
      ['Entrepreneurship'],
      [
        'Prepare accurate financial statements, management accounts, and tax filings',
        'Conduct internal and statutory audits to safeguard institutional accountability',
        'Advise boards and SME founders on budgeting, cash flow, and regulatory compliance',
      ],
      'WASSCE passes in Core English and Mathematics with Business electives (Financial Accounting, Cost Accounting, Economics, Business Management) or General Arts Mathematics/Economics tracks. Confirm official admission details on university or ICAG portals.',
      ['HND Accountancy (Technical Universities)', 'DBS Accounting & Secretarial Certificates'],
      ['Institute of Chartered Accountants, Ghana (ICAG)', 'ACCA / Chartered Institute of Taxation Ghana (CITG)'],
      ['Accounts Assistant / Audit Trainee', 'Chartered Accountant (ICAG / ACCA)', 'Audit Manager / Finance Controller', 'Chief Finance Officer or Practice Partner'],
      'chartered-accountant',
    ],
    [
      'Law and Governance',
      ['Education'],
      [
        'Research Ghanaian statutes, constitutional provisions, and judicial precedents',
        'Draft contracts, legal opinions, and policy briefs for individuals or institutions',
        'Represent clients in court, arbitration, mediation, and public governance bodies',
      ],
      'WASSCE passes in Core subjects and General Arts / Business / Science electives meeting university LLB entry criteria, followed by the Ghana School of Law qualifying entrance and BL programme. Confirm current General Legal Council and university requirements officially.',
      ['Paralegal & Public Administration Diplomas (accredited institutes)'],
      ['General Legal Council / Ghana Bar Association Enrolment (Barrister & Solicitor)'],
      ['LLB Undergraduate / Graduate Student', 'Ghana School of Law Pupil', 'Associate Counsel', 'Senior Advocate / In-House General Counsel', 'Partner, Magistrate, or Judge'],
      'lawyer',
    ],
    [
      'Agriculture',
      ['Science and Research', 'Entrepreneurship'],
      [
        'Assess soil fertility, crop health, pest management, and irrigation practices',
        'Support farmers and cooperatives with climate-resilient planting and storage techniques',
        'Develop cocoa, maize, horticulture, or agro-processing supply chains',
      ],
      'WASSCE passes in Core subjects and Agriculture / General Science electives (General Agriculture, Chemistry, Biology, Animal Husbandry), or Ministry of Food & Agriculture (MoFA) Agricultural College diplomas. Verify exact institutional criteria directly.',
      ['Agricultural College Certificates & Diplomas', 'CTVET Agribusiness & Farm Mechanisation Certificates'],
      ['Ghana Institute of Horticulturists / Agronomy & Agro-Export Quality Certifications'],
      ['Agricultural Extension Trainee / Field Officer', 'Agronomist / Agribusiness Analyst', 'Senior Farm or Supply Chain Manager', 'Agri-Export Enterprise Owner or Research Lead'],
      'agronomist',
    ],
    [
      'Skilled Trades and Technical Careers',
      ['Engineering and Technology', 'Entrepreneurship'],
      [
        'Evaluate household, school, and commercial electricity loads to size solar PV systems',
        'Install panels, inverters, charge controllers, earthing, and battery banks safely',
        'Diagnose electrical faults and perform preventive maintenance on clean energy installations',
      ],
      'SHS Technical/Science tracks or CTVET National Certificate I & II in Electrical Installation / Renewable Energy, progressing to Technical University HND/BTech. Always verify Energy Commission licensing rules.',
      ['CTVET National Proficiency & Certificate I/II (Electrical / Solar PV)', 'Technical University HND Electrical / Renewable Energy'],
      ['Energy Commission of Ghana Certified Solar PV Installer Licence'],
      ['Apprentice / Assistant Solar Installer', 'Certified Solar PV Technician', 'Lead Energy Systems Supervisor', 'Licensed Clean Energy Contractor'],
      'renewable-energy-tech',
    ],
    [
      'Science and Research',
      ['Health and Medicine'],
      [
        'Conduct nutritional assessments and plan therapeutic meals in clinical and school settings',
        'Test food safety, nutrient retention, and quality compliance in laboratories or factories',
        'Lead community nutrition education programmes addressing public health priorities',
      ],
      'WASSCE credit passes in Core subjects alongside Home Economics (Food & Nutrition, Biology, Chemistry) or General Science. Check Allied Health Professions Council and university portals for current requirements.',
      ['HND Hospitality / Food Technology (Technical Universities)'],
      ['Allied Health Professions Council of Ghana (AHPC) Registration', 'Food & Drugs Authority (FDA) Quality Assurance Training'],
      ['Dietetic / Food Lab Intern', 'Registered Dietitian or Food Quality Analyst', 'Senior Clinical Dietitian / QA Manager', 'Public Health Nutrition Lead or Wellness Brand Founder'],
      'dietitian',
    ],
    [
      'Arts and Communication',
      ['Entrepreneurship', 'Engineering and Technology'],
      [
        'Create brand identities, educational graphics, digital interfaces, and print layouts',
        'Collaborate with writers, software engineers, and marketing teams on user experience',
        'Manage typography, colour accessibility, and visual storytelling across print and web',
      ],
      'WASSCE credit passes in Core subjects and Visual Arts electives (GKA, Graphic Design, Picture Making) or General Arts, plus a curated portfolio where requested by universities or design institutes.',
      ['CTVET Graphic Design, Printing & Multimedia Diplomas', 'HND Graphic Design / Industrial Art (Technical Universities)'],
      ['Portfolio-based UI/UX, Publishing & Motion Design Credentials'],
      ['Junior Designer / Studio Intern', 'Brand & Product Designer', 'Senior UI/UX Designer or Art Director', 'Independent Design Agency Founder'],
      'graphic-ui-designer',
    ],
    [
      'Education',
      ['Law and Governance'],
      [
        'Plan interactive lessons aligned with GES / NaCCA curricula and student needs',
        'Assess learning progress, mentor students on study habits, and communicate with parents',
        'Contribute to school co-curricular clubs, curriculum materials, and examination readiness',
      ],
      'WASSCE passes meeting College of Education (BEd) or public university education degree admission rules, followed by National Teaching Council (NTC) licensure and mandatory national service. Verify exact requirements on NTC and GTEC portals.',
      ['TVET Instructor Pedagogy Training (CTVET / AAMUSTED pathways)'],
      ['National Teaching Council (NTC) Ghana Teacher Licensure'],
      ['Student Teacher / Trainee', 'Licensed Classroom Teacher', 'Head of Department / Curriculum Specialist', 'Assistant Headmaster, Principal, or Education Officer'],
      'educator',
    ],
  ];

  for (const row of enrichments) {
    enrichStmt.run(
      row[0],
      JSON.stringify(row[1]),
      JSON.stringify(row[2]),
      row[3],
      JSON.stringify(row[4]),
      JSON.stringify(row[5]),
      JSON.stringify(row[6]),
      row[7]
    );
  }
}
