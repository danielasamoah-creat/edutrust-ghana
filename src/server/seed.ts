import type Database from 'better-sqlite3';
import {applyCareerPathwayEnrichments} from './careerEnrichments.ts';
import {seedExpandedGuidance} from './guidanceSeed.ts';

export function seedIfEmpty(db: Database.Database): void {
  const existingSchools = db.prepare('SELECT COUNT(*) AS cnt FROM schools').get() as {cnt: number};
  if (existingSchools.cnt > 0) {
    return;
  }

  const insertAll = db.transaction(() => {
    // 1. Default Application Settings
    const settingsStmt = db.prepare('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)');
    settingsStmt.run('platform_name', 'EduTrust Ghana');
    settingsStmt.run('platform_tagline', 'Your Trusted Partner in Education');
    settingsStmt.run('platform_slogan', 'Discover. Learn. Choose. Succeed.');
    settingsStmt.run('academic_year', '2025/2026');
    settingsStmt.run('support_phone', '+233544660316');
    settingsStmt.run('support_whatsapp', '+233544660316');
    settingsStmt.run('support_email', 'megaprophetgyan@gmail.com');
    settingsStmt.run(
      'independence_disclaimer',
      'EduTrust Ghana is an independent educational guidance platform serving learners, parents, and educators across Ghana. It is not owned, operated, or endorsed by WAEC, GES, NaCCA, NaSIA, CTVET, GTEC, or CSSPS.'
    );
    settingsStmt.run('last_curriculum_review', '2026-09-01');
    settingsStmt.run('require_ad_approval', 'true');

    // 2. Programmes (preserving & expanding the 6+ official SHS programmes)
    const progStmt = db.prepare(`
      INSERT INTO programmes (
        slug, name, classification, description, objectives,
        core_subjects_json, elective_subjects_json, skills_json,
        careers_json, tertiary_courses_json, further_study_json, industries_json, is_published
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    const programmesSeed = [
      {
        slug: 'general-science',
        name: 'General Science',
        classification: 'Official SHS Programme',
        description:
          'Foundational natural sciences and mathematics programme preparing students for medicine, engineering, pharmacy, computing, and pure scientific research.',
        objectives:
          'Build rigorous analytical reasoning, laboratory experimentation proficiency, and quantitative problem-solving across physical and biological sciences.',
        core: ['English Language', 'Core Mathematics', 'Integrated Science', 'Social Studies'],
        electives: ['Physics', 'Chemistry', 'Biology', 'Elective Mathematics', 'Computing / ICT', 'Geography'],
        skills: ['Scientific inquiry', 'Experimental design', 'Mathematical modelling', 'Laboratory safety', 'Data interpretation'],
        careers: ['Medical Doctor', 'Civil / Electrical Engineer', 'Pharmacist', 'Software Engineer', 'Biochemist'],
        tertiary: ['MBChB Medicine & Surgery', 'BSc Engineering', 'Doctor of Pharmacy (PharmD)', 'BSc Computer Science'],
        further: ['Postgraduate research', 'Professional engineering licensure (GhIE)', 'Medical residency'],
        industries: ['Healthcare & Pharmaceuticals', 'Energy & Power', 'Engineering & Construction', 'Software & Telecoms'],
      },
      {
        slug: 'general-arts',
        name: 'General Arts',
        classification: 'Official SHS Programme',
        description:
          'Humanities, social sciences, governance, economics, and languages programme equipping students for law, public policy, education, journalism, and diplomacy.',
        objectives:
          'Develop critical reading, structured argumentation, historical awareness, socio-economic analysis, and persuasive communication.',
        core: ['English Language', 'Core Mathematics', 'Integrated Science', 'Social Studies'],
        electives: [
          'Economics',
          'Government',
          'History',
          'Geography',
          'Literature-in-English',
          'Christian Religious Studies (CRS)',
          'Islamic Religious Studies (IRS)',
          'French',
          'Ghanaian Languages',
          'Elective Mathematics',
        ],
        skills: ['Policy analysis', 'Legal & critical writing', 'Public speaking', 'Qualitative research', 'Multilingual communication'],
        careers: ['Lawyer', 'Economist', 'Journalist', 'Diplomat', 'Secondary School Educator', 'Human Resource Specialist'],
        tertiary: ['LLB Law', 'BA Economics & Political Science', 'BA Communication Studies', 'BEd Social Sciences'],
        further: ['Ghana School of Law', 'MPhil Public Administration', 'International Relations Fellowships'],
        industries: ['Legal & Judiciary', 'Media & Publishing', 'Public Service & Governance', 'Education & NGOs'],
      },
      {
        slug: 'business',
        name: 'Business',
        classification: 'Official SHS Programme',
        description:
          'Commerce, financial accounting, cost management, and economics programme designed for future accountants, entrepreneurs, bankers, and corporate managers.',
        objectives:
          'Establish strong literacy in financial reporting, business law principles, enterprise management, and quantitative economic decision-making.',
        core: ['English Language', 'Core Mathematics', 'Integrated Science', 'Social Studies'],
        electives: ['Financial Accounting', 'Business Management', 'Economics', 'Cost Accounting', 'Elective Mathematics', 'Clerical Office Duties'],
        skills: ['Financial statement preparation', 'Costing & budgeting', 'Enterprise planning', 'Tax & compliance basics', 'Spreadsheet fluency'],
        careers: ['Chartered Accountant', 'Financial Analyst', 'Banker', 'Supply Chain Manager', 'Business Founder'],
        tertiary: ['BSc Business Administration', 'BCom Accounting & Finance', 'BSc Economics', 'BSc Logistics & Supply Chain'],
        further: ['ICAG / ACCA / CFA Certification', 'MBA Finance', 'Chartered Institute of Marketing (CIMG)'],
        industries: ['Banking & Fintech', 'Audit & Advisory', 'Retail & FMCG', 'Logistics & Trade'],
      },
      {
        slug: 'agriculture',
        name: 'Agriculture',
        classification: 'Official SHS Programme',
        description:
          'Applied agricultural science covering crop production, animal husbandry, agribusiness, soil science, and sustainable food systems tailored to Ghana.',
        objectives:
          'Prepare learners to modernise food production, manage agricultural enterprises, and advance into agronomy, veterinary science, and agricultural engineering.',
        core: ['English Language', 'Core Mathematics', 'Integrated Science', 'Social Studies'],
        electives: ['General Agriculture', 'Animal Husbandry', 'Crop Husbandry & Horticulture', 'Chemistry', 'Physics', 'Forestry', 'Fisheries'],
        skills: ['Soil & crop management', 'Livestock health monitoring', 'Agribusiness record-keeping', 'Irrigation planning', 'Post-harvest preservation'],
        careers: ['Agronomist', 'Veterinary Officer', 'Agribusiness Manager', 'Agricultural Extension Officer', 'Food Scientist'],
        tertiary: ['BSc Agriculture', 'Doctor of Veterinary Medicine', 'BSc Agribusiness Management', 'BSc Agricultural Engineering'],
        further: ['MSc Crop Science', 'Agri-Tech Entrepreneurship Accelerators', 'Fisheries & Aquaculture Research'],
        industries: ['Agribusiness & Cocoa Value Chain', 'Livestock & Aquaculture', 'Food Processing', 'Environmental Conservation'],
      },
      {
        slug: 'technical-applied-technology',
        name: 'Technical & Applied Technology',
        classification: 'Official SHS Programme',
        description:
          'Applied engineering and technical design programme offered in Senior High Technical Schools, bridging theoretical physics/maths with practical workshop fabrication.',
        objectives:
          'Cultivate technical drawing proficiency, workshop craftsmanship, structural understanding, and readiness for engineering and polytechnic-level degrees.',
        core: ['English Language', 'Core Mathematics', 'Integrated Science', 'Social Studies'],
        electives: [
          'Technical Drawing',
          'Building Construction',
          'Woodwork',
          'Metalwork',
          'Applied Electricity',
          'Electronics',
          'Auto Mechanics',
          'Physics',
          'Elective Mathematics',
        ],
        skills: ['Engineering drawing & CAD basics', 'Electrical circuit assembly', 'Structural measurement', 'Workshop safety', 'Tool calibration'],
        careers: ['Mechanical Engineer', 'Architect / Draughtsperson', 'Electrical Technician', 'Quantity Surveyor', 'Renewable Energy Installer'],
        tertiary: ['BSc Architecture', 'BTech Electrical / Mechanical Engineering', 'BSc Construction Technology', 'HND Building Technology'],
        further: ['CTVET National Proficiency Certificates', 'BTech Top-Up Programmes', 'Engineering Apprenticeship'],
        industries: ['Construction & Real Estate', 'Manufacturing & Fabrication', 'Automotive & Transport', 'Power & Solar Energy'],
      },
      {
        slug: 'home-economics',
        name: 'Home Economics',
        classification: 'Official SHS Programme',
        description:
          'Applied science and design programme focused on human nutrition, food science, textiles, fashion design, family resource management, and hospitality.',
        objectives:
          'Equip students with practical mastery in nutrition, apparel production, consumer science, and hospitality enterprise management.',
        core: ['English Language', 'Core Mathematics', 'Integrated Science', 'Social Studies'],
        electives: ['Management-in-Living', 'Food and Nutrition', 'Textiles', 'Clothing and Textiles', 'Biology', 'Chemistry', 'General Knowledge in Art'],
        skills: ['Dietary & nutritional planning', 'Pattern drafting & garment making', 'Hospitality service standards', 'Home & budget management', 'Food hygiene'],
        careers: ['Dietitian / Nutritionist', 'Fashion Designer', 'Hospitality & Hotel Manager', 'Food Quality Officer', 'Interior Designer'],
        tertiary: ['BSc Family & Consumer Sciences', 'BSc Dietetics & Nutrition', 'BSc Hospitality & Tourism Management', 'BTech Fashion Design'],
        further: ['Dietetic Internship & Allied Health Licensing', 'Culinary & Hospitality Diplomas', 'Textile Enterprise Incubation'],
        industries: ['Healthcare & Nutrition', 'Fashion & Apparel', 'Hospitality & Tourism', 'Food & Beverage Production'],
      },
      {
        slug: 'visual-performing-arts',
        name: 'Visual and Performing Arts',
        classification: 'Official SHS Programme',
        description:
          'Creative studio, industrial design, communication graphics, ceramics, sculpture, music, and theatre programme developing Ghana’s creative economy talent.',
        objectives:
          'Foster visual literacy, cultural heritage appreciation, studio craftsmanship, and digital media design capability.',
        core: ['English Language', 'Core Mathematics', 'Integrated Science', 'Social Studies'],
        electives: ['General Knowledge in Art (GKA)', 'Graphic Design', 'Picture Making', 'Sculpture', 'Ceramics', 'Textiles', 'Basketry', 'Leatherwork', 'Music'],
        skills: ['Visual composition', 'Brand & layout design', '3D fabrication & ceramics', 'Colour theory', 'Creative portfolio presentation'],
        careers: ['Graphic & UI Designer', 'Product & Industrial Designer', 'Architect', 'Animator / Multimedia Producer', 'Art Educator'],
        tertiary: ['BFA Communication Design', 'BSc Publishing Studies', 'BA Industrial Art', 'BSc Architecture'],
        further: ['Master of Fine Arts', 'UX/UI Product Design Specialisation', 'Creative Studio Entrepreneurship'],
        industries: ['Advertising & Branding', 'Digital Media & Publishing', 'Architecture & Interior Design', 'Crafts & Cultural Heritage'],
      },
      {
        slug: 'languages-literature',
        name: 'Languages & Communication Pathway',
        classification: 'Learning Pathway',
        description:
          'Focused humanities pathway emphasizing English Literature, French, Ghanaian Languages, and cross-cultural communication within the General Arts track.',
        objectives:
          'Strengthen multilingual fluency, editorial precision, translation competence, and cultural scholarship.',
        core: ['English Language', 'Core Mathematics', 'Integrated Science', 'Social Studies'],
        electives: ['Literature-in-English', 'French', 'Ghanaian Languages (Twi / Ga / Ewe / Dagbani)', 'History', 'Government'],
        skills: ['Bilingual translation', 'Editorial proofreading', 'Public rhetoric', 'Cultural research'],
        careers: ['Translator & Interpreter', 'Broadcast Journalist', 'Foreign Service Officer', 'Publisher & Editor'],
        tertiary: ['BA Linguistics', 'BA French & Translation', 'BA English', 'BA Journalism'],
        further: ['Conference Interpretation Certification', 'MA Applied Linguistics'],
        industries: ['Diplomatic Missions', 'Media & Broadcasting', 'Publishing & EdTech', 'Tourism'],
      },
      {
        slug: 'stem-computing-pathway',
        name: 'STEM & Computing Integrated Pathway',
        classification: 'STEM Pathway',
        description:
          'High-demand STEM specialisation combining Core & Elective Mathematics, Physics, and Computing/ICT for software, robotics, and data-driven careers.',
        objectives:
          'Bridge secondary mathematics and science directly with algorithmic thinking, electronics prototyping, and modern computing.',
        core: ['English Language', 'Core Mathematics', 'Integrated Science', 'Social Studies'],
        electives: ['Elective Mathematics', 'Physics', 'Chemistry', 'Computing / ICT', 'Applied Electricity'],
        skills: ['Algorithmic problem solving', 'Programming logic', 'Circuit prototyping', 'Statistical reasoning'],
        careers: ['Software Developer', 'Robotics Technician', 'Data Analyst', 'Cybersecurity Analyst', 'Telecoms Engineer'],
        tertiary: ['BSc Computer Science', 'BSc Information Technology', 'BSc Computer Engineering', 'BSc Data Science'],
        further: ['Cloud & Cybersecurity Certifications', 'MSc Artificial Intelligence'],
        industries: ['Software & FinTech', 'Telecommunications', 'Renewable Energy Tech', 'Banking & Analytics'],
      },
    ];

    const progIdMap = new Map<string, number>();
    for (const p of programmesSeed) {
      const info = progStmt.run(
        p.slug,
        p.name,
        p.classification,
        p.description,
        p.objectives,
        JSON.stringify(p.core),
        JSON.stringify(p.electives),
        JSON.stringify(p.skills),
        JSON.stringify(p.careers),
        JSON.stringify(p.tertiary),
        JSON.stringify(p.further),
        JSON.stringify(p.industries)
      );
      progIdMap.set(p.slug, Number(info.lastInsertRowid));
    }

    // 3. Subjects
    const subjStmt = db.prepare(
      'INSERT INTO subjects (code, name, subject_type, category, description) VALUES (?, ?, ?, ?, ?)'
    );
    const subjectsSeed = [
      ['CORE-ENG', 'English Language', 'Core', 'Communication', 'Compulsory core language and comprehension subject.'],
      ['CORE-MATH', 'Core Mathematics', 'Core', 'Mathematics', 'Compulsory core quantitative reasoning and algebra.'],
      ['CORE-SCI', 'Integrated Science', 'Core', 'Science', 'Compulsory core physics, chemistry, biology, and agric foundations.'],
      ['CORE-SOC', 'Social Studies', 'Core', 'Humanities', 'Compulsory core citizenship, governance, and socio-economic studies.'],
      ['ELEC-PHY', 'Physics', 'Elective', 'Science', 'Mechanics, waves, electricity, optics, and modern physics.'],
      ['ELEC-CHEM', 'Chemistry', 'Elective', 'Science', 'Atomic structure, bonding, stoichiometry, organic and physical chemistry.'],
      ['ELEC-BIO', 'Biology', 'Elective', 'Science', 'Cell biology, genetics, ecology, and human/plant physiology.'],
      ['ELEC-EMATH', 'Elective Mathematics', 'Elective', 'Mathematics', 'Calculus, vectors, mechanics, trigonometry, and statistics.'],
      ['ELEC-ICT', 'Computing / ICT', 'Elective', 'Technology', 'Programming logic, networking, databases, and computer hardware.'],
      ['ELEC-ECON', 'Economics', 'Elective', 'Arts & Business', 'Microeconomics, macroeconomics, trade, and national income.'],
      ['ELEC-GOV', 'Government', 'Elective', 'Arts', 'Constitutional systems, public administration, and political theory.'],
      ['ELEC-HIST', 'History', 'Elective', 'Arts', 'Ghanaian, West African, and world historical developments.'],
      ['ELEC-GEO', 'Geography', 'Elective', 'Arts & Science', 'Physical geography, climatology, GIS basics, and human geography.'],
      ['ELEC-LIT', 'Literature-in-English', 'Elective', 'Arts', 'African and world prose, drama, and poetry analysis.'],
      ['ELEC-CRS', 'Christian Religious Studies (CRS)', 'Elective', 'Arts', 'Biblical studies, ethics, and moral philosophy.'],
      ['ELEC-FRE', 'French', 'Elective', 'Languages', 'Written and oral French communication and francophone culture.'],
      ['ELEC-ACC', 'Financial Accounting', 'Elective', 'Business', 'Double-entry bookkeeping, partnerships, and company accounts.'],
      ['ELEC-BMGT', 'Business Management', 'Elective', 'Business', 'Organisational management, marketing, and business law.'],
      ['ELEC-COST', 'Cost Accounting', 'Elective', 'Business', 'Costing methods, budgeting, and variance analysis.'],
      ['ELEC-AGRI', 'General Agriculture', 'Elective', 'Agriculture', 'Crop/livestock principles, soil fertility, and farm economics.'],
      ['ELEC-ANIM', 'Animal Husbandry', 'Elective', 'Agriculture', 'Livestock nutrition, breeding, housing, and disease prevention.'],
      ['ELEC-TD', 'Technical Drawing', 'Elective', 'Technical', 'Orthographic projection, isometric drawing, and engineering plans.'],
      ['ELEC-ELEC', 'Applied Electricity', 'Elective', 'Technical', 'AC/DC circuits, domestic wiring, transformers, and electrical safety.'],
      ['ELEC-BLDG', 'Building Construction', 'Elective', 'Technical', 'Masonry, foundations, roofing, and site safety.'],
      ['ELEC-FOOD', 'Food and Nutrition', 'Elective', 'Home Economics', 'Human nutrition, meal planning, and food preservation.'],
      ['ELEC-MIL', 'Management-in-Living', 'Elective', 'Home Economics', 'Family resource management, housing, and consumer education.'],
      ['ELEC-GKA', 'General Knowledge in Art (GKA)', 'Elective', 'Visual Arts', 'Art history, design principles, and creative studio foundations.'],
      ['ELEC-GRAPH', 'Graphic Design', 'Elective', 'Visual Arts', 'Typography, branding, print layout, and visual communication.'],
    ];
    for (const s of subjectsSeed) {
      subjStmt.run(...s);
    }

    // 4. Subject Combinations
    const combStmt = db.prepare(`
      INSERT INTO subject_combinations (
        programme_id, title, subjects_json, status, requirements, conflicts_note, careers_json, tertiary_json, is_published
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    const combinationsSeed = [
      [
        progIdMap.get('general-science'),
        'Biomedical & Health Sciences Track',
        ['Physics', 'Chemistry', 'Biology', 'Elective Mathematics'],
        'Approved',
        'Strong passes in Core Mathematics and Integrated Science required.',
        'Ideal for Medicine, Pharmacy, Nursing, and Dentistry; satisfies all core Ghanaian university health-science entry requirements.',
        ['Medical Doctor', 'Pharmacist', 'Biomedical Scientist', 'Dentist'],
        ['MBChB Medicine', 'Doctor of Pharmacy', 'BSc Medical Laboratory Science'],
      ],
      [
        progIdMap.get('general-science'),
        'Engineering & Computing Track',
        ['Physics', 'Chemistry', 'Elective Mathematics', 'Computing / ICT'],
        'Approved',
        'Elective Mathematics and Physics are mandatory for university engineering faculties.',
        'Omitting Biology limits direct Medical/MBChB entry, while Computing strengthens CS & Engineering readiness.',
        ['Electrical Engineer', 'Software Engineer', 'Civil Engineer', 'Data Scientist'],
        ['BSc Computer Science', 'BSc Electrical Engineering', 'BSc Civil Engineering'],
      ],
      [
        progIdMap.get('general-science'),
        'Earth & Biological Geography Track',
        ['Physics', 'Chemistry', 'Biology', 'Geography'],
        'Recommended',
        'Recommended where Elective Mathematics is substituted for Geography.',
        'Check specific engineering university requirements—most BSc Engineering programmes require Elective Mathematics.',
        ['Environmental Scientist', 'Geologist', 'Public Health Officer'],
        ['BSc Environmental Science', 'BSc Geology', 'BSc Biological Sciences'],
      ],
      [
        progIdMap.get('general-arts'),
        'Law, Governance & Policy Track',
        ['Economics', 'Government', 'History', 'Literature-in-English'],
        'Approved',
        'Strong English Language essay proficiency is essential.',
        'No timetabling conflict; widely accepted for LLB Law and BA Political Science in Ghana.',
        ['Lawyer', 'Policy Analyst', 'Diplomat', 'Journalist'],
        ['LLB Law', 'BA Political Science', 'BA Communication Studies'],
      ],
      [
        progIdMap.get('general-arts'),
        'Quantitative Economics & Geography Track',
        ['Economics', 'Geography', 'Elective Mathematics', 'Government'],
        'Approved',
        'Elective Mathematics strengthens competitiveness for Economics & Planning degrees.',
        'High synergy for KNUST Development Planning and UG Economics.',
        ['Economist', 'Urban & Regional Planner', 'Statistician'],
        ['BA Economics', 'BSc Development Planning', 'BSc Real Estate'],
      ],
      [
        progIdMap.get('business'),
        'Accounting & Finance Core Track',
        ['Financial Accounting', 'Business Management', 'Economics', 'Cost Accounting'],
        'Approved',
        'Strong Core Mathematics score recommended for quantitative accounting.',
        'Standard approved WAEC Business combination.',
        ['Chartered Accountant', 'Auditor', 'Tax Consultant', 'Banker'],
        ['BCom Accounting', 'BSc Business Administration', 'BSc Banking & Finance'],
      ],
      [
        progIdMap.get('business'),
        'Quantitative Finance & Analytics Track',
        ['Financial Accounting', 'Business Management', 'Economics', 'Elective Mathematics'],
        'Recommended',
        'Recommended for students targeting Actuarial Science, Finance, or Quantitative Economics.',
        'Replaces Cost Accounting with Elective Mathematics—confirm availability with your chosen school.',
        ['Actuary', 'Investment Analyst', 'FinTech Product Analyst'],
        ['BSc Actuarial Science', 'BSc Finance', 'BSc Economics'],
      ],
      [
        progIdMap.get('agriculture'),
        'Agronomy & Animal Science Track',
        ['General Agriculture', 'Chemistry', 'Animal Husbandry', 'Physics'],
        'Approved',
        'Chemistry is strongly advised for university Agriculture and Veterinary Medicine.',
        'Check whether school offers Physics alongside Animal Husbandry without timetable overlap.',
        ['Agronomist', 'Veterinary Officer', 'Livestock Specialist'],
        ['BSc Agriculture', 'Doctor of Veterinary Medicine', 'BSc Agribusiness'],
      ],
      [
        progIdMap.get('technical-applied-technology'),
        'Electrical & Electronics Technical Track',
        ['Technical Drawing', 'Applied Electricity', 'Physics', 'Elective Mathematics'],
        'Approved',
        'Available primarily in Senior High Technical Schools (SHTS).',
        'Provides seamless progression to BTech Electrical Engineering and CTVET pathways.',
        ['Electrical Engineer', 'Solar PV Technician', 'Automation Specialist'],
        ['BSc Electrical Engineering', 'BTech Renewable Energy', 'HND Electrical Engineering'],
      ],
      [
        progIdMap.get('technical-applied-technology'),
        'Building & Architectural Design Track',
        ['Technical Drawing', 'Building Construction', 'Physics', 'Elective Mathematics'],
        'Approved',
        'Technical Drawing + Elective Maths essential for Architecture & Quantity Surveying.',
        'Confirm workshop placement capacity at the host SHTS.',
        ['Architect', 'Quantity Surveyor', 'Construction Manager'],
        ['BSc Architecture', 'BSc Quantity Surveying', 'BSc Construction Technology'],
      ],
      [
        progIdMap.get('home-economics'),
        'Food Science & Dietetics Track',
        ['Food and Nutrition', 'Management-in-Living', 'Chemistry', 'Biology'],
        'Approved',
        'Biology and Chemistry are vital for BSc Dietetics & Nutrition admissions.',
        'Combining Food & Nutrition with Chemistry + Biology keeps Allied Health options open.',
        ['Registered Dietitian', 'Food Technologist', 'Hospitality Manager'],
        ['BSc Dietetics', 'BSc Food Science', 'BSc Hospitality Management'],
      ],
      [
        progIdMap.get('visual-performing-arts'),
        'Communication & Digital Design Track',
        ['General Knowledge in Art (GKA)', 'Graphic Design', 'Picture Making', 'Literature-in-English'],
        'Approved',
        'GKA is compulsory across Visual Arts combinations.',
        'Strong portfolio foundation for Communication Design and Publishing.',
        ['Graphic Designer', 'UX/UI Designer', 'Brand Strategist'],
        ['BFA Communication Design', 'BSc Publishing Studies', 'BA Integrated Rural Art'],
      ],
    ];

    for (const c of combinationsSeed) {
      combStmt.run(
        c[0],
        c[1],
        JSON.stringify(c[2]),
        c[3],
        c[4],
        c[5],
        JSON.stringify(c[6]),
        JSON.stringify(c[7])
      );
    }

    // 5. Schools (18 real-world Ghanaian institutions across regions, with factual details & transparent verification status)
    const schoolStmt = db.prepare(`
      INSERT INTO schools (
        code, name, region, district, town, category, school_type, boarding_status,
        gender_policy, description, physical_address, gps_location, phone, email, website,
        verification_status, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const schoolsSeed = [
      ['0010101', 'Achimota School', 'Greater Accra', 'Okaikwei North Municipal', 'Achimota, Accra', 'Category A', 'Public', 'Boarding & Day', 'Mixed', 'Historic co-educational public senior high school in Accra known for strong Science, Arts, Business, Home Economics, Visual Arts, and Agriculture programmes.', 'Aggrey Road, Achimota, Accra', '5.6226, -0.2285', '', '', 'https://achimotaschool.edu.gh', 'Verified', '2026-08-15'],
      ['0010102', 'Presbyterian Boys\' Secondary School (PRESEC Legon)', 'Greater Accra', 'Ayawaso West Municipal', 'Legon, Accra', 'Category A', 'Public', 'Boarding & Day', 'Boys', 'Public boys senior high school located near Legon with strong emphasis on General Science, STEM, General Arts, and Business.', 'Legon, Accra', '5.6545, -0.1753', '', '', 'https://preseclegon.edu.gh', 'Verified', '2026-08-15'],
      ['0010103', 'Accra Academy', 'Greater Accra', 'Ablekuma Central Municipal', 'Bubuashie, Accra', 'Category A', 'Public', 'Boarding & Day', 'Boys', 'Public boys senior high school along the Winneba Road offering General Science, General Arts, Business, Agriculture, and Visual Arts.', 'Kaneshie-Odorkor Highway, Accra', '5.5734, -0.2442', '', '', '', 'Verified', '2026-08-15'],
      ['0050101', 'Prempeh College', 'Ashanti', 'Kumasi Metropolitan', 'Sofoline, Kumasi', 'Category A', 'Public', 'Boarding & Day', 'Boys', 'Leading boys public senior high school in Kumasi with established STEM, robotics, General Science, General Arts, Business, and Visual Arts tracks.', 'Sofoline, Kumasi', '6.6976, -1.6486', '', '', 'https://prempehcollege.edu.gh', 'Verified', '2026-08-15'],
      ['0050102', 'Opoku Ware School', 'Ashanti', 'Kumasi Metropolitan', 'Santasi, Kumasi', 'Category A', 'Public', 'Boarding & Day', 'Boys', 'Public Catholic boys senior high school in Santasi, Kumasi offering General Science, General Arts, Business, Agriculture, and Visual Arts.', 'Santasi, Kumasi', '6.6542, -1.6378', '', '', '', 'Verified', '2026-08-15'],
      ['0050103', 'Yaa Asantewaa Girls\' Senior High School', 'Ashanti', 'Kwadaso Municipal', 'Tanoso, Kumasi', 'Category A', 'Public', 'Boarding & Day', 'Girls', 'Public girls senior high school in Kumasi providing General Science, General Arts, Business, Home Economics, and Visual Arts.', 'Tanoso, Kumasi', '6.6989, -1.6821', '', '', '', 'Verified', '2026-08-15'],
      ['0030101', 'Wesley Girls\' High School', 'Central', 'Cape Coast Metropolitan', 'Cape Coast', 'Category A', 'Public', 'Boarding', 'Girls', 'Historic Methodist public girls boarding school in Cape Coast delivering General Science, General Arts, Business, and Home Economics.', 'Jukwa Road, Cape Coast', '5.1347, -1.2667', '', '', '', 'Verified', '2026-08-15'],
      ['0030102', 'Mfantsipim School', 'Central', 'Cape Coast Metropolitan', 'Cape Coast', 'Category A', 'Public', 'Boarding & Day', 'Boys', 'Public Methodist boys senior high school in Cape Coast offering General Science, General Arts, Business, and Visual Arts.', 'Kotokuraba, Cape Coast', '5.1157, -1.2494', '', '', '', 'Verified', '2026-08-15'],
      ['0030103', 'St. Augustine\'s College', 'Central', 'Cape Coast Metropolitan', 'Cape Coast', 'Category A', 'Public', 'Boarding & Day', 'Boys', 'Public Catholic boys senior high school in Cape Coast offering General Science, General Arts, Business, Agriculture, and Visual Arts.', 'Cape Coast', '5.1088, -1.2673', '', '', '', 'Verified', '2026-08-15'],
      ['0030104', 'Holy Child School', 'Central', 'Cape Coast Metropolitan', 'Cape Coast', 'Category A', 'Public', 'Boarding & Day', 'Girls', 'Public Catholic girls senior high school in Cape Coast offering General Science, General Arts, Business, Home Economics, and Visual Arts.', 'Cape Coast', '5.1066, -1.2621', '', '', '', 'Verified', '2026-08-15'],
      ['0020101', 'Aburi Girls\' Senior High School', 'Eastern', 'Akuapem South', 'Aburi', 'Category A', 'Public', 'Boarding', 'Girls', 'Public Presbyterian girls boarding school on the Akuapem ridge offering General Science, General Arts, Business, Home Economics, and Visual Arts.', 'Aburi, Eastern Region', '5.8484, -0.1749', '', '', '', 'Verified', '2026-08-15'],
      ['0020201', 'Koforidua Senior High Technical School (KSTS)', 'Eastern', 'New Juaben South Municipal', 'Koforidua', 'Category B', 'Public', 'Boarding & Day', 'Mixed', 'Co-educational Senior High Technical School combining Technical & Applied Technology workshops with General Science, Business, and Visual Arts.', 'Koforidua, Eastern Region', '6.0856, -0.2647', '', '', '', 'Verified', '2026-08-15'],
      ['0040101', 'Sekondi College', 'Western', 'Sekondi-Takoradi Metropolitan', 'Sekondi', 'Category B', 'Public', 'Boarding & Day', 'Mixed', 'Co-educational public senior high school serving Western Region with General Science, General Arts, Business, Home Economics, and Visual Arts.', 'Inchaban-Sekondi Road', '4.9502, -1.6941', '', '', '', 'Verified', '2026-08-15'],
      ['0060101', 'Mawuli School', 'Volta', 'Ho Municipal', 'Ho', 'Category A', 'Public', 'Boarding & Day', 'Mixed', 'Co-educational public senior high school in Ho offering General Science, General Arts, Business, Agriculture, Home Economics, and Technical programmes.', 'Ho, Volta Region', '6.6122, 0.4567', '', '', '', 'Verified', '2026-08-15'],
      ['0080101', 'Tamale Senior High School (TAMASCO)', 'Northern', 'Tamale Metropolitan', 'Tamale', 'Category A', 'Public', 'Boarding & Day', 'Mixed', 'Co-educational public senior high school in Tamale offering General Science, General Arts, Business, Agriculture, Home Economics, and Visual Arts.', 'Tamale, Northern Region', '9.4317, -0.8442', '', '', '', 'Verified', '2026-08-15'],
      ['0070101', 'Sunyani Senior High School (SUSEC)', 'Bono', 'Sunyani Municipal', 'Sunyani', 'Category B', 'Public', 'Boarding & Day', 'Mixed', 'Co-educational public senior high school in Sunyani offering General Science, General Arts, Business, Agriculture, Home Economics, and Visual Arts.', 'Sunyani, Bono Region', '7.3388, -2.3177', '', '', '', 'Verified', '2026-08-15'],
      ['0050901', 'Kumasi Technical Institute (KTI)', 'Ashanti', 'Kumasi Metropolitan', 'Amakom, Kumasi', 'TVET', 'Technical / Vocational', 'Boarding & Day', 'Mixed', 'Accredited CTVET-regulated technical institute offering practical competency-based training in Electrical Installation, Automotive, Welding, Construction, and ICT.', 'Amakom, Kumasi', '6.6836, -1.6085', '', '', '', 'Verified', '2026-08-15'],
      ['0040901', 'Takoradi Technical Institute (TTI)', 'Western', 'Effia-Kwesimintsim Municipal', 'Takoradi', 'TVET', 'Technical / Vocational', 'Boarding & Day', 'Mixed', 'Accredited technical and vocational institute serving Western Region with Mechanical, Electrical, Refrigeration, Fashion, Hospitality, and Welding trades.', 'Effiakuma, Takoradi', '4.9187, -1.7712', '', '', '', 'Verified', '2026-08-15'],
    ];

    const schoolIds: {id: number; category: string; code: string}[] = [];
    for (const sc of schoolsSeed) {
      const res = schoolStmt.run(...sc);
      schoolIds.push({id: Number(res.lastInsertRowid), category: sc[5], code: sc[0]});
    }

    // Link Schools <-> Programmes
    const spStmt = db.prepare(
      'INSERT INTO school_programmes (school_id, programme_id, entry_requirements, cut_off_note) VALUES (?, ?, ?, ?)'
    );
    const defaultProgs = ['general-science', 'general-arts', 'business', 'visual-performing-arts'];
    for (const s of schoolIds) {
      if (s.category === 'TVET') {
        spStmt.run(
          s.id,
          progIdMap.get('technical-applied-technology')!,
          'BECE pass with competency orientation; CTVET National Proficiency / Certificate I pathway.',
          'TVET admissions follow CTVET / Free TVET placement guidelines.'
        );
      } else {
        for (const slug of defaultProgs) {
          spStmt.run(
            s.id,
            progIdMap.get(slug)!,
            'BECE passes in English, Mathematics, Integrated Science, Social Studies & relevant electives.',
            'Provisional guidance only; official CSSPS placement thresholds vary yearly.'
          );
        }
        if (s.code === '0020201' || s.code === '0060101') {
          spStmt.run(
            s.id,
            progIdMap.get('technical-applied-technology')!,
            'Strong BECE Mathematics, Integrated Science, and Basic Design & Technology (BDT).',
            'Provisional guidance only; verify workshop capacity with school.'
          );
        }
        if (s.code === '0010101' || s.code === '0030101' || s.code === '0020101' || s.code === '0030104' || s.code === '0050103') {
          spStmt.run(
            s.id,
            progIdMap.get('home-economics')!,
            'BECE passes in Core subjects plus BDT (Home Economics option recommended).',
            'Provisional guidance only.'
          );
        }
        if (s.code === '0010101' || s.code === '0010103' || s.code === '0050102' || s.code === '0080101') {
          spStmt.run(
            s.id,
            progIdMap.get('agriculture')!,
            'BECE passes in Integrated Science, Mathematics, and Core subjects.',
            'Provisional guidance only.'
          );
        }
        if (s.code === '0010102' || s.code === '0050101' || s.code === '0010101') {
          spStmt.run(
            s.id,
            progIdMap.get('stem-computing-pathway')!,
            'Strong quantitative BECE results in Mathematics and Science.',
            'Provisional guidance only; subject to school timetable slot.'
          );
        }
      }
    }

    // 6. Eligibility Rules (Provisional Guidance)
    const ruleStmt = db.prepare(`
      INSERT INTO eligibility_rules (programme_id, rule_name, school_category, max_aggregate_guidance, required_core_subjects_json, notes, is_provisional)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `);
    ruleStmt.run(progIdMap.get('general-science'), 'Category A Science Guidance', 'Category A', 12, JSON.stringify(['Core Mathematics', 'Integrated Science', 'English Language']), 'Provisional historical guidance only. Official CSSPS cut-offs are never fixed ahead of placement.');
    ruleStmt.run(progIdMap.get('general-science'), 'Category B/C Science Guidance', 'Category B', 20, JSON.stringify(['Core Mathematics', 'Integrated Science', 'English Language']), 'Provisional guidance; strong Science & Maths grades improve suitability.');
    ruleStmt.run(progIdMap.get('general-arts'), 'General Arts Broad Guidance', 'All', 24, JSON.stringify(['English Language', 'Social Studies']), 'Provisional guidance across Category A, B, and C schools.');
    ruleStmt.run(progIdMap.get('business'), 'Business Programme Guidance', 'All', 20, JSON.stringify(['Core Mathematics', 'English Language']), 'Provisional guidance; strong Core Maths recommended for Accounting.');
    ruleStmt.run(progIdMap.get('agriculture'), 'Agriculture Programme Guidance', 'All', 26, JSON.stringify(['Integrated Science', 'Core Mathematics']), 'Provisional guidance for Agricultural Science pathways.');
    ruleStmt.run(progIdMap.get('technical-applied-technology'), 'Technical & TVET Guidance', 'All', 28, JSON.stringify(['Core Mathematics', 'Integrated Science']), 'Provisional guidance for SHTS and CTVET technical institutes.');
    ruleStmt.run(progIdMap.get('home-economics'), 'Home Economics Guidance', 'All', 26, JSON.stringify(['English Language', 'Integrated Science']), 'Provisional guidance; Science helps for Nutrition/Dietetics progression.');
    ruleStmt.run(progIdMap.get('visual-performing-arts'), 'Visual Arts Guidance', 'All', 28, JSON.stringify(['English Language', 'Social Studies']), 'Provisional guidance for Creative & Design tracks.');

    // 7. STEM Education (All 12 requested domains)
    const stemStmt = db.prepare(`
      INSERT INTO stem_topics (
        slug, title, domain, explanation, learning_pathways_json, practical_activities_json,
        project_ideas_json, lab_opportunities, related_programmes_json, careers_json, tertiary_courses_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const stemSeed = [
      ['science', 'Natural & Physical Sciences', 'Science', 'Systematic study of matter, energy, living organisms, and chemical reactions explaining how the physical world works.', ['BECE Integrated Science -> SHS General Science -> University BSc/MBChB'], ['Titration & acid-base testing', 'Microscope cell observation', 'Pendulum gravity measurement'], ['Water quality pH test kit for community boreholes', 'Local plant extract indicator experiment'], 'SHS Biology, Chemistry, and Physics Laboratories', ['General Science', 'Agriculture'], ['Medical Doctor', 'Pharmacist', 'Biochemist'], ['MBChB Medicine', 'BSc Biochemistry', 'PharmD']],
      ['technology', 'Applied Digital Technology', 'Technology', 'Using hardware, software systems, and productivity networks to solve everyday Ghanaian community and business challenges.', ['Core ICT -> SHS Computing / Technical -> BSc IT'], ['Spreadsheet data analysis', 'Local area network cabling', 'Web interface prototyping'], ['School timetable web organizer', 'Community market price tracker'], 'SHS Computer Labs & ICT Centres', ['STEM & Computing Integrated Pathway', 'Business'], ['Systems Administrator', 'IT Support Specialist', 'Product Manager'], ['BSc Information Technology', 'BSc Management Information Systems']],
      ['engineering', 'Engineering & Structural Design', 'Engineering', 'Applying physics, mathematics, and material science to design safe roads, bridges, machines, and clean-water infrastructure.', ['SHS General Science or Technical -> University Engineering'], ['Load-bearing truss bridge testing', 'Technical orthographic drafting', 'Gear ratio & torque testing'], ['Model rainwater harvesting filtration tower', 'Cardboard-and-balsa truss load challenge'], 'SHTS Engineering Workshops & Physics Labs', ['General Science', 'Technical & Applied Technology'], ['Civil Engineer', 'Mechanical Engineer', 'Structural Engineer'], ['BSc Civil Engineering', 'BSc Mechanical Engineering', 'BSc Geological Engineering']],
      ['mathematics', 'Pure & Quantitative Mathematics', 'Mathematics', 'The language of patterns, logical proof, probability, and calculus underlying finance, science, and computing.', ['Core & Elective Mathematics -> BSc Mathematics / Actuarial Science'], ['Statistical survey sampling', 'Geometric construction with compass & protractor', 'Financial compound interest modelling'], ['School attendance & exam trend statistical report', 'Optimised campus delivery route map'], 'Mathematics Clubs & National Science & Maths Quiz Prep', ['General Science', 'Business', 'General Arts'], ['Actuary', 'Statistician', 'Quantitative Analyst'], ['BSc Mathematics', 'BSc Actuarial Science', 'BSc Statistics']],
      ['computing', 'Computing & Software Logic', 'Computing', 'Computational thinking, algorithms, structured programming, and software architecture.', ['SHS Computing / Elective ICT -> Computer Science'], ['Flowchart & pseudocode design', 'Building Python/JavaScript problem solvers', 'Database table normalisation'], ['BECE grade calculator script', 'Flashcard study quiz web app'], 'Coding Clubs & Computing Labs', ['STEM & Computing Integrated Pathway', 'General Science'], ['Software Engineer', 'Full-Stack Developer', 'Systems Architect'], ['BSc Computer Science', 'BSc Software Engineering']],
      ['information-technology', 'Information Technology & Networks', 'Information Technology', 'Enterprise computing infrastructure, cybersecurity hygiene, cloud systems, and digital service management.', ['SHS ICT -> BSc Information Technology / Cybersecurity'], ['Configuring Wi-Fi & subnet masks', 'Password hygiene & phishing audit', 'Troubleshooting PC hardware'], ['Campus Wi-Fi coverage mapping survey', 'Safe digital literacy guide for JHS students'], 'ICT Resource Centres & Regional STEM Hubs', ['STEM & Computing Integrated Pathway', 'Technical & Applied Technology'], ['Network Engineer', 'Cybersecurity Analyst', 'Cloud Administrator'], ['BSc Information Technology', 'BSc Cyber Security']],
      ['robotics', 'Robotics & Automation', 'Robotics', 'Combining sensors, microcontrollers, mechanical actuators, and code to build autonomous helpful machines.', ['Elective Maths + Physics + Computing -> Mechatronics / Robotics Clubs'], ['Ultrasonic distance sensor calibration', 'Line-following rover programming', 'Servo motor arm control'], ['Automated classroom light-saving controller', 'Line-following obstacle-avoiding rover'], 'SHS Robotics Clubs & STEM Innovation Centres', ['STEM & Computing Integrated Pathway', 'General Science'], ['Robotics Engineer', 'Mechatronics Specialist', 'Automation Technician'], ['BSc Computer Engineering', 'BSc Aerospace / Mechanical Engineering']],
      ['electronics', 'Electronics & Embedded Systems', 'Electronics', 'Understanding resistors, transistors, diodes, printed circuit boards, and microcontroller interfaces.', ['Applied Electricity / Physics -> Electrical & Electronic Engineering'], ['Breadboard LED & transistor switching', 'Multimeter voltage & continuity testing', 'Soldering basic sensor circuits'], ['Automatic night-light dusk sensor', 'Battery voltage level indicator'], 'Physics & Applied Electricity Workshops', ['Technical & Applied Technology', 'General Science'], ['Electronics Technician', 'Hardware Engineer', 'Broadcast Technician'], ['BSc Electrical & Electronic Engineering', 'BTech Electronics']],
      ['applied-mathematics', 'Applied Mathematics & Data Modelling', 'Applied Mathematics', 'Using differential equations, linear algebra, and statistics to solve real problems in economics, health, and logistics.', ['Elective Mathematics + Economics / Physics -> Data & Operations'], ['Demand & supply curve equilibrium plotting', 'Epidemic spread simulation tables', 'Linear programming resource allocation'], ['Optimising school dining hall food inventory', 'Local transport fare & fuel cost model'], 'Mathematics & Economics Study Groups', ['Business', 'General Science', 'General Arts'], ['Data Analyst', 'Operations Research Analyst', 'Economist'], ['BSc Mathematical Sciences', 'BSc Economics & Mathematics']],
      ['environmental-science', 'Environmental Science & Climate', 'Environmental Science', 'Studying ecosystems, waste management, water sanitation, biodiversity, and climate resilience in Ghana.', ['Integrated Science + Biology / Geography -> Environmental Engineering'], ['Soil erosion runoff testing', 'School waste sorting audit', 'Water turbidity measurement'], ['Plastic waste upcycling audit for school compound', 'Campus tree-canopy cooling measurement'], 'Biology / Geography Field Trips & Eco-Clubs', ['Agriculture', 'General Science'], ['Environmental Scientist', 'Water Resources Engineer', 'Conservation Officer'], ['BSc Environmental Science', 'BSc Natural Resources Management']],
      ['agricultural-technology', 'Agricultural Technology (AgriTech)', 'Agricultural Technology', 'Modernising Ghanaian farming through drip irrigation sensors, improved seeds, drone mapping, and cold-chain storage.', ['SHS Agriculture + Science/ICT -> AgriTech & Engineering'], ['Soil moisture sensor testing', 'Compost temperature monitoring', 'Drip irrigation flow calibration'], ['Low-cost solar-powered drip irrigation prototype', 'Post-harvest grain moisture monitor'], 'School Farms & Agri-Science Labs', ['Agriculture', 'STEM & Computing Integrated Pathway'], ['AgriTech Specialist', 'Agricultural Engineer', 'Precision Agronomist'], ['BSc Agricultural Engineering', 'BSc Agribusiness']],
      ['renewable-energy', 'Renewable & Solar Energy', 'Renewable Energy', 'Harnessing solar photovoltaic panels, biogas digesters, and energy storage to power homes, schools, and rural clinics.', ['Physics / Applied Electricity -> Renewable Energy Engineering'], ['Solar panel angle vs voltage testing', 'Charge controller wiring demonstration', 'Biogas organic waste feed calculation'], ['Portable solar phone/study-lamp charging station', 'Classroom energy consumption audit'], 'Applied Electricity & STEM Energy Labs', ['Technical & Applied Technology', 'General Science'], ['Solar PV Installer', 'Renewable Energy Engineer', 'Energy Auditor'], ['BSc Energy Systems Engineering', 'BTech Renewable Energy']],
    ];

    for (const st of stemSeed) {
      stemStmt.run(
        st[0],
        st[1],
        st[2],
        st[3],
        JSON.stringify(st[4]),
        JSON.stringify(st[5]),
        JSON.stringify(st[6]),
        st[7],
        JSON.stringify(st[8]),
        JSON.stringify(st[9]),
        JSON.stringify(st[10])
      );
    }

    // 8. TVET Education (All 17 requested trades)
    const tvetStmt = db.prepare(`
      INSERT INTO tvet_fields (
        slug, title, category, distinction_note, overview, practical_skills_json,
        tools_equipment_json, careers_json, entrepreneurship_json, training_pathways_json, certification_info
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const tvetDistinction =
      'SHS Technical programmes (SHTS) award WASSCE with technical electives, whereas CTVET-regulated TVET institutions focus on competency-based practical trades leading to National Proficiency and Certificate I/II qualifications.';

    const tvetSeed = [
      ['electrical-installation', 'Electrical Installation', 'Electrical & Energy', tvetDistinction, 'Safe domestic and commercial wiring, distribution boards, earthing, circuit breakers, and electrical fault diagnosis.', ['Conduit bending & cabling', 'Distribution board termination', 'Insulation & continuity testing'], ['Multimeter', 'Insulation tester', 'Insulated pliers & conduit bender'], ['Domestic Electrician', 'Industrial Maintenance Technician', 'Site Electrical Supervisor'], ['Registered electrical contracting service', 'Solar-hybrid home wiring enterprise'], ['CTVET Technical Institute -> National Certificate I & II -> HND/BTech Electrical'], 'CTVET National Proficiency I/II & Certificate I/II (verify Energy Commission licensing rules).'],
      ['electronics', 'Electronics Servicing & Systems', 'Electrical & Energy', tvetDistinction, 'Testing, repairing, and assembling consumer electronics, audio/TV boards, inverters, and embedded control modules.', ['Component soldering & desoldering', 'Fault tracing on PCBs', 'Power supply diagnostics'], ['Soldering station', 'Digital oscilloscope', 'Bench DC power supply'], ['Electronics Repair Technician', 'Inverter & UPS Technician', 'Broadcast Support Tech'], ['Mobile & appliance repair workshop', 'Custom power-backup assembly'], ['TVET Electronics Trade -> Certificate II -> BTech Electronics'], 'CTVET Competency-Based Training (CBT) Electronics qualifications.'],
      ['automotive-technology', 'Automotive Technology & Diagnostics', 'Mechanical & Mobility', tvetDistinction, 'Maintenance, engine overhaul, braking systems, suspension, and modern OBD-II computerised vehicle diagnostics.', ['Engine servicing & timing', 'Brake & suspension inspection', 'OBD-II electronic fault scanning'], ['OBD-II diagnostic scanner', 'Torque wrench & hydraulic jack', 'Compression tester'], ['Auto Mechanic', 'Vehicle Diagnostics Specialist', 'Fleet Maintenance Supervisor'], ['Modern diagnostic auto-service bay', 'Auto spare-parts & servicing centre'], ['TVET Automotive Track -> CTVET Certificate I/II -> BTech Automotive'], 'CTVET Automotive Mechanics National Certificates.'],
      ['welding-fabrication', 'Welding and Fabrication', 'Metalwork & Construction', tvetDistinction, 'Joining structural steel, gates, industrial frames, and pipelines using arc, MIG, TIG, and oxy-acetylene processes.', ['Blueprint reading & metal cutting', 'Shielded metal arc & MIG welding', 'Safety & weld inspection'], ['Arc/MIG welding machine', 'Angle grinder', 'Auto-darkening welding helmet'], ['Structural Welder', 'Metal Fabricator', 'Pipeline Welder'], ['Custom steel gates, trusses & furniture fabrication shop', 'Agricultural implement fabrication'], ['TVET Welding & Fabrication -> CTVET Certificate II -> Marine/Industrial certification'], 'CTVET Welding & Fabrication Certificates; specialised coding tests for industrial sites.'],
      ['plumbing', 'Plumbing and Pipefitting', 'Building Trades', tvetDistinction, 'Installing clean water supply lines, sanitary fixtures, drainage, septic systems, and borehole piping.', ['Pipe threading & PVC/PPR fusion', 'Sanitary ware installation', 'Pressure & leak testing'], ['PPR fusion machine', 'Pipe wrench & cutter', 'Pressure test pump'], ['Licensed Plumber', 'Water Systems Technician', 'Site MEP Assistant'], ['Residential plumbing & borehole piping contractor', 'Bathroom fitting supply & installation'], ['TVET Plumbing -> CTVET National Certificate I/II -> HND Building Services'], 'CTVET Plumbing & Gas Fitting National Qualifications.'],
      ['construction', 'Building Construction & Masonry', 'Building Trades', tvetDistinction, 'Setting out foundations, blockwork, concreting, plastering, tiling, and site supervision under Ghana building codes.', ['Site setting-out & levelling', 'Block laying & concreting', 'Floor & wall tiling'], ['Spirit level & plumb bob', 'Trowel & concrete mixer', 'Measuring tape & laser level'], ['Master Mason', 'Building Foreperson', 'Site Supervisor'], ['Small-scale residential contracting', 'Interlocking pavement block production'], ['TVET Blocklaying & Concreting -> Certificate II -> BSc Construction Technology'], 'CTVET Building Construction Certificates.'],
      ['carpentry', 'Carpentry and Joinery', 'Woodwork & Design', tvetDistinction, 'Roof framing, formwork, bespoke furniture crafting, doors, cabinetry, and timber finishing.', ['Timber selection & jointing', 'Roof truss erection', 'Cabinetry & wood finishing'], ['Circular saw & planer', 'Chisels & clamps', 'Router & sander'], ['Cabinet Maker', 'Roofing Carpenter', 'Furniture Designer'], ['Bespoke home & office furniture workshop', 'Interior wood-fitting business'], ['TVET Carpentry & Joinery -> CTVET Certificate I/II -> Wood Technology'], 'CTVET Carpentry & Joinery National Certificates.'],
      ['fashion-garment', 'Fashion and Garment Making', 'Creative & Apparel', tvetDistinction, 'Pattern drafting, cutting, industrial sewing, Ghanaian Kente/print tailoring, and quality garment finishing.', ['Body measurement & pattern drafting', 'Industrial sewing machine operation', 'Quality finishing & pressing'], ['Industrial straight & overlock machines', 'Pattern squares & shears', 'Steam press'], ['Fashion Designer', 'Pattern Maker', 'Production Supervisor'], ['Ready-to-wear Ghanaian apparel label', 'School uniform & corporate wear tailoring'], ['TVET Fashion Design -> CTVET Certificate II -> BTech Fashion & Textiles'], 'CTVET Garment Making & Fashion Design Certificates.'],
      ['hospitality', 'Hospitality and Catering Services', 'Hospitality & Tourism', tvetDistinction, 'Commercial food production, pastry arts, food safety (HACCP), front-office operations, and guest service.', ['Commercial cooking & pastry', 'Food hygiene & allergen control', 'Hotel housekeeping & reception'], ['Commercial ovens & mixers', 'Food thermometer', 'POS hospitality software'], ['Chef / Pastry Chef', 'Hotel Operations Supervisor', 'Event Caterer'], ['Corporate & event catering enterprise', 'Bakery & packaged snack production'], ['TVET Hospitality & Catering -> CTVET Certificate II -> HND Hospitality'], 'CTVET Hospitality & Catering Operations Qualifications.'],
      ['refrigeration-ac', 'Refrigeration and Air Conditioning (RAC)', 'Electrical & Mechanical', tvetDistinction, 'Installing, servicing, brazing, and recovering refrigerants safely for split ACs, cold rooms, and domestic fridges.', ['Copper pipe flaring & brazing', 'Vacuuming & refrigerant charging', 'Thermostat & compressor testing'], ['Manifold gauge set', 'Vacuum pump & recovery unit', 'Oxy-acetylene brazing kit'], ['HVAC / RAC Technician', 'Cold-Chain Technician', 'Facility Maintenance Tech'], ['AC installation & maintenance service', 'Agri-cold-room servicing contractor'], ['TVET RAC -> CTVET Certificate I/II -> EPA Refrigerant Safety Training'], 'CTVET RAC Certificates & environmental safe-handling compliance.'],
      ['ict-hardware', 'ICT and Computer Hardware', 'Digital Trades', tvetDistinction, 'Assembling, upgrading, troubleshooting, and maintaining desktop PCs, laptops, printers, and operating systems.', ['Motherboard & storage diagnostics', 'OS installation & driver recovery', 'Printer & peripheral maintenance'], ['ESD wrist strap & precision toolkit', 'Multimeter & POST tester', 'Bootable diagnostic drives'], ['IT Hardware Technician', 'Computer Repair Specialist', 'School Lab Technician'], ['PC refurbishment & repair centre', 'Managed IT support for local SMEs'], ['TVET ICT Hardware -> CTVET Certificate -> CompTIA A+ / HND IT'], 'CTVET ICT Support & Hardware Servicing Certificates.'],
      ['networking', 'Computer Networking & Cabling', 'Digital Trades', tvetDistinction, 'Structured Ethernet cabling, fibre termination, router/switch configuration, and wireless access deployment.', ['RJ45 & patch-panel termination', 'IP addressing & VLAN basics', 'Wi-Fi access-point setup'], ['Crimping & punch-down tools', 'Cable tester & OTDR', 'Managed switches & routers'], ['Network Cabling Technician', 'Junior Network Administrator', 'ISP Field Technician'], ['Campus & office Wi-Fi installation business', 'CCTV & structured cabling contractor'], ['TVET Networking -> CTVET / Cisco Networking Academy -> BSc IT'], 'CTVET Computer Networking qualifications; vendor certifications optional.'],
      ['tvet-agritech', 'Agricultural Technology & Mechanisation', 'Agriculture & Machinery', tvetDistinction, 'Operating and servicing tractors, irrigation pumps, rice mills, greenhouse systems, and agro-processing equipment.', ['Small engine & tractor servicing', 'Drip & sprinkler irrigation installation', 'Agro-processing machine operation'], ['Irrigation fittings & pump testers', 'Mechanical service tools', 'Moisture meters'], ['Farm Machinery Technician', 'Irrigation Installer', 'Agro-Processing Operator'], ['Mechanised farm-service hire', 'Irrigation installation consultancy'], ['Farm Institutes / TVET Agric -> CTVET Certificate -> BTech Agric Engineering'], 'CTVET / Ministry of Food & Agriculture accredited institute certificates.'],
      ['mechanical-technology', 'Mechanical Technology & Machining', 'Mechanical & Mobility', tvetDistinction, 'Lathe turning, milling, precision measurement, industrial pump repair, and machinery maintenance.', ['Vernier & micrometer measurement', 'Lathe & milling machine operation', 'Bearing & shaft alignment'], ['Centre lathe & milling machine', 'Micrometers & vernier calipers', 'Dial test indicators'], ['Machinist', 'Plant Maintenance Technician', 'Millwright'], ['Precision spare-parts machining shop', 'Industrial mill maintenance service'], ['TVET Mechanical Engineering Craft -> Certificate II -> BTech Mechanical'], 'CTVET Mechanical Engineering Craft Practice Qualifications.'],
      ['beauty-personal-care', 'Beauty, Cosmetology & Personal Care', 'Service & Wellness', tvetDistinction, 'Professional hair styling, skincare hygiene, barbering, makeup artistry, and salon sanitation standards.', ['Scalp & skin hygiene', 'Professional styling & barbering', 'Salon client consultation'], ['Sterilisation cabinets', 'Clippers, dryers & skincare kits', 'Protective PPE'], ['Licensed Cosmetologist', 'Salon Manager', 'Bridal & Media Stylist'], ['Modern hygiene-certified salon & spa', 'Natural Ghanaian skincare formulation brand'], ['TVET Cosmetology -> CTVET National Proficiency / Certificate I/II'], 'CTVET Cosmetology & Beauty Therapy National Certificates.'],
      ['graphic-design-tvet', 'Graphic Design & Print Production', 'Creative & Digital', tvetDistinction, 'Commercial print layout, vector illustration, large-format signage, packaging design, and digital branding.', ['Typography & layout composition', 'Vector & photo editing', 'Pre-press & print finishing'], ['Design workstation & graphics tablet', 'Colour calibration tools', 'Large-format printer & cutter'], ['Print & Graphic Designer', 'Signage & Branding Technician', 'Social Media Visual Designer'], ['Print & branding studio', 'Product packaging design agency'], ['TVET Graphic Design -> CTVET Certificate -> BFA Communication Design'], 'CTVET Graphic Design & Printing Certificates.'],
      ['renewable-energy-tvet', 'Renewable Energy & Solar PV Installation', 'Electrical & Energy', tvetDistinction, 'Sizing, mounting, wiring, and maintaining off-grid and hybrid solar photovoltaic systems and battery banks.', ['Solar load auditing & battery sizing', 'Roof/ground panel mounting & DC protection', 'Inverter & MPPT commissioning'], ['DC clamp meter', 'MC4 crimping tool', 'Irradiance meter & safety harness'], ['Solar PV Technician', 'Off-Grid Mini-Grid Maintainer', 'Energy Efficiency Auditor'], ['Solar installation & maintenance enterprise', 'Rural solar-kit distribution'], ['TVET Renewable Energy -> CTVET Certificate -> Energy Commission Certification'], 'CTVET Solar PV Qualifications & Energy Commission installer certification pathways.'],
    ];

    for (const tv of tvetSeed) {
      tvetStmt.run(
        tv[0],
        tv[1],
        tv[2],
        tv[3],
        tv[4],
        JSON.stringify(tv[5]),
        JSON.stringify(tv[6]),
        JSON.stringify(tv[7]),
        JSON.stringify(tv[8]),
        JSON.stringify(tv[9]),
        tv[10]
      );
    }

    // 9. Prospectuses (Current 2025/2026 GES National Harmonised + Archived 2024/2025)
    const prospStmt = db.prepare(`
      INSERT INTO prospectuses (
        school_id, academic_year, title, version_label, status, reporting_date,
        orientation_info, uniform_notes, rules_notes, documents_json, items_json, published_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const harmonisedItems = {
      boarding: [
        'Hard-body suitcase or trunk',
        'Chop box',
        'Cup, plate and cutlery',
        'Toiletries (soap, sponge, towel)',
        'Deodorant',
        'Toilet rolls',
        'Toothpaste and toothbrush',
        'Personal-care products',
        'Sanitary pads (where applicable)',
        'Approved sandals',
        'Slippers',
        'Sneakers (where specified by school)',
        'Socks',
        'Pyjamas',
        'Underwear',
        'Uniforms and appropriate clothing',
        'Pillow',
        'Two bedsheets',
        'Two pillowcases',
        'Blanket',
        'Sleeping cloth',
        'Mattress (verify size/provision with school)',
        'Mosquito net',
        'Mathematical set',
        'Scientific calculator',
        'School bag',
        'Bucket with cover',
        'Pail',
        'Bible or Quran (according to preference and school guidance)',
        'Hymn book (where applicable)',
      ],
      day: [
        'Mathematical set',
        'Scientific calculator',
        'Approved sandals',
        'Sneakers (where specified by school)',
        'School bag',
        'Prescribed school uniforms',
        'Exercise books and core learning materials',
      ],
      schoolUseGroups: {
        'Group 1': ['One pair of hard hand gloves', '5 litres of liquid soap', '1 kg of washing powder'],
        'Group 2': ['One small bleach', 'Dustpan', 'Long-handle broom', 'Scrubbing brush'],
        'Group 3': ['Standing mop and bucket', 'Duster', 'Short local broom'],
      },
    };

    const admissionDocs = [
      'CSSPS Placement Form / Official Admission Letter',
      'Completed School Admission & Bio-Data Forms',
      'Passport-size photographs (recent)',
      'Birth Certificate or Ghana Card / National ID copy (where required)',
      'Medical / Health Declaration Form (where requested by school)',
    ];

    prospStmt.run(
      null,
      '2025/2026',
      'GES National Harmonised SHS Admission Prospectus Guidance',
      'v2025.2 (Current)',
      'Published',
      'Confirm exact reporting window on your CSSPS / School Admission Letter',
      'Orientation covers house allocation, subject registration, code of conduct, and library induction.',
      'Uniform colours and ceremonial wear are prescribed individually by each senior high school.',
      'Only ONE School-Use Group (Group 1, Group 2, OR Group 3) is typically assigned or selected unless a school states otherwise—always verify with your placement letter.',
      JSON.stringify(admissionDocs),
      JSON.stringify(harmonisedItems),
      '2026-08-20'
    );

    prospStmt.run(
      null,
      '2024/2025',
      'GES National Harmonised SHS Admission Prospectus Guidance (Archived)',
      'v2024.1 (Archived)',
      'Archived',
      'Archived previous academic cycle',
      'Archived reference only. Always consult the 2025/2026 current version and your school notice.',
      'Archived uniform guidance.',
      'Archived rules.',
      JSON.stringify(admissionDocs),
      JSON.stringify(harmonisedItems),
      '2024-09-01'
    );

    // 10. Career Pathways (10 comprehensive careers)
    const careerStmt = db.prepare(`
      INSERT INTO career_pathways (
        slug, title, description, programmes_json, subjects_json, skills_json,
        tertiary_courses_json, further_study_json, industries_json, employment_areas_json, entrepreneurship_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const careersSeed = [
      ['medical-doctor', 'Medical Doctor & Healthcare Practitioner', 'Diagnoses, treats, and prevents illness across hospitals, clinics, and public health initiatives.', ['General Science'], ['Biology', 'Chemistry', 'Physics', 'Elective Mathematics'], ['Clinical reasoning', 'Empathy & communication', 'Scientific rigour'], ['MBChB Medicine & Surgery', 'BSc Physician Assistantship'], ['Specialist Medical Residency (GCPS)', 'Master of Public Health'], ['Healthcare & Hospitals', 'Medical Research'], ['Teaching Hospitals (Korle Bu, KATH)', 'District Health Directorates', 'NGO Health Missions'], ['Private family clinic', 'Telehealth & diagnostic laboratory']],
      ['civil-engineer', 'Civil & Structural Engineer', 'Designs, constructs, and maintains roads, bridges, buildings, drainage, and water infrastructure.', ['General Science', 'Technical & Applied Technology'], ['Elective Mathematics', 'Physics', 'Chemistry', 'Technical Drawing'], ['Structural calculation', 'CAD drafting', 'Project management'], ['BSc Civil Engineering', 'BSc Geomatic Engineering'], ['MSc Structural Engineering', 'GhIE Professional Licensure'], ['Construction & Infrastructure', 'Water & Sanitation'], ['Consulting engineering firms', 'Highway & urban authorities', 'Real estate developers'], ['Civil contracting firm', 'Materials testing consultancy']],
      ['software-engineer', 'Software Engineer & Systems Developer', 'Builds web platforms, mobile apps, payment integrations, and enterprise software systems.', ['General Science', 'STEM & Computing Integrated Pathway'], ['Elective Mathematics', 'Computing / ICT', 'Physics'], ['Algorithms & logic', 'Full-stack coding', 'Database security'], ['BSc Computer Science', 'BSc Information Technology', 'BSc Computer Engineering'], ['MSc Software Engineering / AI', 'Cloud Security Certifications'], ['FinTech & Banking', 'Telecommunications', 'EdTech & E-Commerce'], ['Banks & mobile money providers', 'Software houses', 'Remote global tech teams'], ['SaaS startup', 'Digital agency & SME software consultancy']],
      ['chartered-accountant', 'Chartered Accountant & Financial Auditor', 'Prepares audited financial statements, manages tax compliance, and advises organisations on financial health.', ['Business'], ['Financial Accounting', 'Cost Accounting', 'Economics', 'Business Management'], ['Financial reporting', 'Spreadsheet modelling', 'Regulatory ethics'], ['BCom Accounting', 'BSc Business Administration (Accounting)'], ['ICAG / ACCA Professional Qualification', 'MBA Finance'], ['Audit & Advisory', 'Banking & Insurance', 'Public Finance'], ['Audit firms', 'Commercial banks', 'Ghana Revenue & public institutions'], ['Independent accounting & tax advisory practice']],
      ['lawyer', 'Legal Practitioner & Policy Advocate', 'Interprets statutes, represents clients in court, drafts contracts, and shapes public policy.', ['General Arts'], ['Literature-in-English', 'Government', 'History', 'Economics'], ['Legal analysis', 'Persuasive writing', 'Oral advocacy'], ['LLB Bachelor of Laws'], ['Ghana School of Law (BL)', 'LLM International Law'], ['Judiciary & Legal Practice', 'Corporate Compliance', 'Diplomacy'], ['Law chambers', 'Corporate legal departments', 'Ministries & NGOs'], ['Private legal consultancy & mediation practice']],
      ['agronomist', 'Agronomist & Agribusiness Specialist', 'Improves crop yield, soil fertility, cocoa/food value chains, and climate-smart agricultural enterprises.', ['Agriculture', 'General Science'], ['General Agriculture', 'Chemistry', 'Animal Husbandry', 'Biology'], ['Crop & soil diagnostics', 'Agri-value chain economics', 'Extension communication'], ['BSc Agriculture', 'BSc Agribusiness Management'], ['MSc Agronomy / Soil Science', 'Agri-Export Quality Certification'], ['Agribusiness & Food Processing', 'Cocoa & Export Trade'], ['Commercial farms', 'Agric research institutes (CSIR)', 'Commodity exporters'], ['Greenhouse vegetable farm', 'Packaged agro-processing enterprise']],
      ['renewable-energy-tech', 'Solar & Renewable Energy Specialist', 'Designs, installs, and maintains solar PV micro-grids, hybrid inverters, and clean energy systems.', ['Technical & Applied Technology', 'General Science'], ['Applied Electricity', 'Physics', 'Technical Drawing', 'Elective Mathematics'], ['DC/AC safety & wiring', 'Energy load sizing', 'Fault troubleshooting'], ['BTech Renewable Energy', 'BSc Energy Systems Engineering'], ['Energy Commission Solar Licensing', 'MSc Sustainable Energy'], ['Power & Clean Energy', 'Telecom Tower Power'], ['Solar EPC companies', 'Rural electrification projects', 'Commercial facilities'], ['Licensed solar installation & maintenance company']],
      ['dietitian', 'Dietitian & Food Scientist', 'Applies human nutrition science to clinical care, school nutrition, and safe packaged food manufacturing.', ['Home Economics', 'General Science'], ['Food and Nutrition', 'Biology', 'Chemistry', 'Management-in-Living'], ['Nutritional assessment', 'Food safety testing', 'Community health education'], ['BSc Dietetics', 'BSc Food Science & Technology'], ['Allied Health Professions Council Registration', 'MPhil Nutrition'], ['Healthcare', 'Food & Beverage Manufacturing'], ['Hospitals', 'FDA & quality labs', 'Food manufacturers'], ['Clinical nutrition consultancy', 'Fortified healthy food brand']],
      ['graphic-ui-designer', 'Graphic, Brand & Product Designer', 'Creates visual identities, digital interfaces, educational media, and packaging for businesses.', ['Visual and Performing Arts'], ['General Knowledge in Art (GKA)', 'Graphic Design', 'Picture Making'], ['Visual hierarchy', 'Typography', 'Digital design software'], ['BFA Communication Design', 'BSc Publishing Studies'], ['UX/UI Research Specialisation', 'Motion Graphics'], ['Media & Advertising', 'Technology & Publishing'], ['Design studios', 'Tech companies', 'Publishing houses'], ['Independent branding & digital design studio']],
      ['educator', 'Secondary Educator & Curriculum Specialist', 'Teaches core or elective subjects, mentors adolescents, and develops instructional resources.', ['General Arts', 'General Science', 'Business', 'Home Economics', 'Visual and Performing Arts'], ['English Language', 'Core Mathematics', 'Relevant Subject Electives'], ['Lesson facilitation', 'Assessment design', 'Student mentorship'], ['BEd (Secondary Education)', 'BA / BSc + PGDE'], ['National Teaching Council (NTC) Licensure', 'MEd Curriculum Studies'], ['Public & Private Education', 'EdTech'], ['GES Senior High Schools', 'Private academies', 'Curriculum publishers'], ['Private tutoring centre', 'Educational content publishing']],
    ];

    for (const cp of careersSeed) {
      careerStmt.run(
        cp[0],
        cp[1],
        cp[2],
        JSON.stringify(cp[3]),
        JSON.stringify(cp[4]),
        JSON.stringify(cp[5]),
        JSON.stringify(cp[6]),
        JSON.stringify(cp[7]),
        JSON.stringify(cp[8]),
        JSON.stringify(cp[9]),
        JSON.stringify(cp[10])
      );
    }

    // 11. Synthetic Sample Candidate Records (STRICTLY PRIVATE — NEVER exposed publicly)
    const candStmt = db.prepare(`
      INSERT INTO candidates (
        candidate_code, full_name, gender, current_school, region, district, exam_year,
        core_grades_json, elective_grades_json, aggregate_score, preferred_programme,
        preferred_school_id, eligibility_status, admin_notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const sampleCandidates = [
      ['SAMPLE-2026-001', 'Kwame Boateng (Sample)', 'Male', 'Accra Model JHS (Sample)', 'Greater Accra', 'Ayawaso West', 2026, '{"English":2,"Mathematics":1,"Integrated Science":2,"Social Studies":2}', '{"Computing":1,"Career Tech":2}', 10, 'General Science', schoolIds[1].id, 'Provisional Strong Match', 'Sample synthetic record for Teacher/Admin testing only.'],
      ['SAMPLE-2026-002', 'Abena Osei (Sample)', 'Female', 'Kumasi Ridge JHS (Sample)', 'Ashanti', 'Kumasi Metropolitan', 2026, '{"English":1,"Mathematics":2,"Integrated Science":2,"Social Studies":1}', '{"RME":1,"French":2}', 9, 'General Arts', schoolIds[5].id, 'Provisional Strong Match', 'Sample synthetic record for Teacher/Admin testing only.'],
      ['SAMPLE-2026-003', 'Kojo Mensah (Sample)', 'Male', 'Cape Coast Central JHS (Sample)', 'Central', 'Cape Coast Metropolitan', 2026, '{"English":3,"Mathematics":2,"Integrated Science":3,"Social Studies":2}', '{"Career Tech":2,"Creative Arts":3}', 15, 'Business', schoolIds[7].id, 'Provisional Eligible', 'Sample synthetic record.'],
      ['SAMPLE-2026-004', 'Esi Tandoh (Sample)', 'Female', 'Sekondi Harbour JHS (Sample)', 'Western', 'Sekondi-Takoradi', 2026, '{"English":3,"Mathematics":3,"Integrated Science":2,"Social Studies":3}', '{"Home Economics":2,"RME":2}', 15, 'Home Economics', schoolIds[12].id, 'Provisional Eligible', 'Sample synthetic record.'],
      ['SAMPLE-2026-005', 'Yakubu Alhassan (Sample)', 'Male', 'Tamale Metro JHS (Sample)', 'Northern', 'Tamale Metropolitan', 2026, '{"English":3,"Mathematics":3,"Integrated Science":3,"Social Studies":3}', '{"Computing":2,"Career Tech":2}', 16, 'Agriculture', schoolIds[14].id, 'Provisional Eligible', 'Sample synthetic record.'],
      ['SAMPLE-2026-006', 'Selorm Agbeli (Sample)', 'Male', 'Ho Bankoe JHS (Sample)', 'Volta', 'Ho Municipal', 2026, '{"English":4,"Mathematics":3,"Integrated Science":3,"Social Studies":3}', '{"Career Tech":2,"Creative Arts":2}', 17, 'Technical & Applied Technology', schoolIds[11].id, 'Provisional Eligible', 'Sample synthetic record.'],
    ];
    for (const cd of sampleCandidates) {
      candStmt.run(...cd);
    }

    // 12. Advertisers, Approved Contextual Ads & Sample Manual Payment (Classified strictly as TEST/DEMO)
    const advStmt = db.prepare(
      'INSERT INTO advertisers (organization_name, category, contact_name, contact_email, contact_phone, website, is_verified, is_test_data) VALUES (?, ?, ?, ?, ?, ?, 1, 1)'
    );
    const adv1 = Number(advStmt.run('Akan Academic Books & Stationers', 'Bookshops & Publishers', 'Kofi Annan-Bediako', 'books@example-gh.org', '+233200000001', 'https://shsguide.local/sponsor-books').lastInsertRowid);
    const adv2 = Number(advStmt.run('Ghana STEM Youth Workshop', 'STEM & Tutoring Providers', 'Ama Owusu-Ansah', 'stem@example-gh.org', '+233200000002', 'https://shsguide.local/sponsor-stem').lastInsertRowid);
    const adv3 = Number(advStmt.run('Accredited Technical Careers Fair', 'TVET Institutions', 'Emmanuel Tetteh', 'tvet@example-gh.org', '+233200000003', 'https://shsguide.local/sponsor-tvet').lastInsertRowid);

    const adStmt = db.prepare(`
      INSERT INTO advertisements (
        advertiser_id, advertiser_name, title, description, format, category, placement,
        destination_url, start_date, end_date, fee_ghs, approval_status, impressions_count, clicks_count, is_archived, is_test_data
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Approved', ?, ?, 1, 1)
    `);
    const ad1Id = Number(adStmt.run(adv1, 'Akan Academic Books & Stationers', 'Approved WASSCE Core & Elective Workbook Bundles', 'Contextual curriculum study guides and scientific calculators for incoming SHS 1 boarding and day students.', 'Product Promotion', 'Bookshops', 'Admission Prospectus', '#prospectus', '2026-01-01', '2027-12-31', 1200, 142, 19).lastInsertRowid);
    const ad2Id = Number(adStmt.run(adv2, 'Ghana STEM Youth Workshop', 'Holiday Robotics & Coding Bootcamps for SHS Freshers', 'Hands-on microcontroller, Python, and physics problem-solving workshops in Accra, Kumasi, and Takoradi.', 'Educational Banner', 'Tutoring & STEM', 'STEM', '#stem', '2026-01-01', '2027-12-31', 1800, 98, 14).lastInsertRowid);
    const ad3Id = Number(adStmt.run(adv3, 'Accredited Technical Careers Fair', 'Explore CTVET Accredited Engineering & Solar Trades', 'Attend regional career open days showcasing Electrical Installation, Solar PV, and ICT Hardware certifications.', 'Open-Day Promotion', 'TVET Institutions', 'TVET', '#tvet', '2026-01-01', '2027-12-31', 1500, 76, 11).lastInsertRowid);
    const ad4Id = Number(adStmt.run(adv1, 'Akan Academic Books & Stationers', 'Back-to-SHS Trunk, Chop Box & Stationery Directory Guide', 'Compare approved boarding supplies and verified stationery stockists before reporting day.', 'Advertiser Listing', 'Bookshops', 'School Directory', '#prospectus', '2026-01-01', '2027-12-31', 900, 115, 12).lastInsertRowid);

    const adPlStmt = db.prepare('INSERT OR IGNORE INTO advertisement_placements (advertisement_id, placement) VALUES (?, ?)');
    adPlStmt.run(ad1Id, 'Admission Prospectus');
    adPlStmt.run(ad2Id, 'STEM');
    adPlStmt.run(ad3Id, 'TVET');
    adPlStmt.run(ad4Id, 'School Directory');

    const payStmt = db.prepare(`
      INSERT INTO ad_payments (advertisement_id, provider, reference, amount_ghs, status, notes, is_test_data)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `);
    payStmt.run(ad1Id, 'Manual', 'MAN-SHSG-2026-001', 1200, 'Recorded', 'Initial annual placement invoice recorded manually by administrator.');
    payStmt.run(ad2Id, 'Manual', 'MAN-SHSG-2026-002', 1800, 'Recorded', 'STEM sectional sponsorship recorded manually.');
    payStmt.run(ad3Id, 'Manual', 'MAN-SHSG-2026-003', 1500, 'Recorded', 'TVET career fair placement recorded manually.');
  });

  insertAll();
  applyCareerPathwayEnrichments(db);
  seedExpandedGuidance(db);
}
