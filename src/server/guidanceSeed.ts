import type Database from 'better-sqlite3';

export function seedExpandedGuidance(db: Database.Database): void {
  const tx = db.transaction(() => {
    const trackCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM career_assessment_tracks').get() as {cnt: number}
    ).cnt;

    if (trackCount === 0) {
      const insertTrack = db.prepare(`
        INSERT INTO career_assessment_tracks (
          slug, title, interest_tags_json, subject_triggers_json, skill_triggers_json,
          environment_tags_json, why_suggested, career_examples_json,
          shs_programmes_json, subject_combinations_json, tertiary_qualifications_json,
          sort_order, is_published
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `);

      const tracks = [
        {
          slug: 'engineering-architecture',
          title: 'Engineering, Construction & Architecture',
          interests: ['Building & Engineering', 'Technology & Innovation', 'Problem Solving'],
          subjects: ['Mathematics', 'Physics', 'Technical Drawing', 'Chemistry'],
          skills: ['Numerical & Analytical Reasoning', 'Spatial & Technical Design', 'Hands-on Prototyping'],
          envs: ['Fieldwork & Construction Sites', 'Engineering Labs & Workshops', 'Technical Studios'],
          why: 'Strong alignment with Mathematics, Physics, and structural problem-solving points toward applied engineering, architecture, and infrastructure fields.',
          careers: ['Civil Engineer', 'Electrical & Electronics Engineer', 'Mechanical Engineer', 'Architect', 'Quantity Surveyor'],
          programmes: ['General Science', 'Technical & Applied Technology', 'STEM & Computing Integrated Pathway'],
          combinations: [
            'Physics + Chemistry + Elective Mathematics (+ Technical Drawing / ICT)',
            'Technical Drawing + Applied Electricity + Physics + Elective Mathematics',
          ],
          tertiary: ['BSc Civil / Electrical / Mechanical Engineering', 'BSc Architecture', 'HND / BTech Engineering (Technical Universities)'],
          order: 1,
        },
        {
          slug: 'medicine-allied-health',
          title: 'Medicine, Nursing, Pharmacy & Allied Health',
          interests: ['Healthcare & Saving Lives', 'Science & Investigation', 'Helping People'],
          subjects: ['Biology', 'Chemistry', 'Integrated Science', 'Physics', 'Mathematics'],
          skills: ['Scientific Observation', 'Care & Empathy', 'Precision & Patience'],
          envs: ['Hospitals & Clinics', 'Medical & Diagnostic Laboratories', 'Community Public Health'],
          why: 'Interest in Biology, Chemistry, and human wellbeing aligns with clinical medicine, pharmacy, nursing, midwifery, and public health disciplines.',
          careers: ['Medical Doctor', 'Pharmacist', 'Registered Nurse / Midwife', 'Medical Laboratory Scientist', 'Dietitian'],
          programmes: ['General Science', 'Home Economics'],
          combinations: [
            'Biology + Chemistry + Physics + Elective Mathematics',
            'Food and Nutrition + Biology + Chemistry + General Knowledge in Art',
          ],
          tertiary: ['MBChB Medicine & Surgery', 'Doctor of Pharmacy (PharmD)', 'BSc Nursing / Midwifery Diploma', 'BSc Medical Laboratory Science'],
          order: 2,
        },
        {
          slug: 'computing-cybersecurity-ict',
          title: 'Software Engineering, ICT & Cybersecurity',
          interests: ['Technology & Innovation', 'Computing & Coding', 'Problem Solving'],
          subjects: ['Computing / ICT', 'Mathematics', 'Physics', 'Elective Mathematics'],
          skills: ['Logical & Algorithmic Thinking', 'Digital Literacy', 'Systems Troubleshooting'],
          envs: ['Tech Offices & Remote Workspaces', 'Digital Labs & Innovation Hubs', 'Data & Security Centres'],
          why: 'Combining computing, logical analysis, and digital curiosity opens high-demand Ghanaian and global pathways in software, data, networks, and cybersecurity.',
          careers: ['Software Developer', 'Cybersecurity Analyst', 'Data Scientist', 'Network Administrator', 'IT Systems Architect'],
          programmes: ['STEM & Computing Integrated Pathway', 'General Science', 'Business'],
          combinations: [
            'Computing / ICT + Elective Mathematics + Physics + Chemistry',
            'Elective Mathematics + Economics + Computing / Business Management',
          ],
          tertiary: ['BSc Computer Science', 'BSc Information Technology & Cybersecurity', 'HND / BTech Computer Science (Technical Universities)'],
          order: 3,
        },
        {
          slug: 'business-finance-entrepreneurship',
          title: 'Accounting, Banking, Finance & Entrepreneurship',
          interests: ['Business & Entrepreneurship', 'Finance & Markets', 'Leadership & Management'],
          subjects: ['Business & Accounting', 'Economics', 'Mathematics', 'Social Studies'],
          skills: ['Financial Organisation', 'Strategic Decision-Making', 'Communication & Negotiation'],
          envs: ['Corporate Offices & Banks', 'Own Enterprise / Startup', 'Trade & Supply Chain Operations'],
          why: 'Affinity for numbers, commerce, economics, and leading people supports careers in accountancy, banking, corporate management, and entrepreneurship.',
          careers: ['Chartered Accountant (ICAG / ACCA)', 'Commercial Banker', 'Financial Analyst', 'Supply Chain Manager', 'Business Founder'],
          programmes: ['Business', 'General Arts'],
          combinations: [
            'Financial Accounting + Cost Accounting + Business Management + Economics',
            'Economics + Elective Mathematics + Business Management / Geography',
          ],
          tertiary: ['BCom / BSc Accounting & Finance', 'BSc Business Administration', 'BSc Economics', 'HND Accountancy (Technical Universities)'],
          order: 4,
        },
        {
          slug: 'agriculture-vet-environment',
          title: 'Agriculture, Veterinary Science & Environmental Systems',
          interests: ['Agriculture & Nature', 'Food Security & Sustainability', 'Science & Investigation'],
          subjects: ['Agriculture', 'Biology', 'Chemistry', 'Geography'],
          skills: ['Practical Field Observation', 'Resource Stewardship', 'Applied Biological Science'],
          envs: ['Farms, Greenhouses & Field Stations', 'Environmental & Soil Labs', 'Agribusiness Enterprises'],
          why: 'Passion for living systems, food production, and sustainability maps directly to modern agribusiness, agronomy, veterinary medicine, and forestry.',
          careers: ['Agronomist', 'Veterinary Officer', 'Agribusiness Manager', 'Environmental & Forestry Scientist', 'Aquaculture Specialist'],
          programmes: ['Agriculture', 'General Science'],
          combinations: [
            'General Agriculture + Animal Husbandry + Crop Husbandry + Chemistry',
            'Biology + Chemistry + General Agriculture + Physics',
          ],
          tertiary: ['BSc Agriculture / Agribusiness', 'Doctor of Veterinary Medicine', 'BSc Natural Resources & Forestry', 'Agricultural College Diplomas'],
          order: 5,
        },
        {
          slug: 'creative-arts-media-communication',
          title: 'Graphic Design, Journalism, Film & Creative Arts',
          interests: ['Art, Media & Storytelling', 'Design & Visual Expression', 'Communication & Culture'],
          subjects: ['Visual Arts', 'English Language', 'Literature', 'Music'],
          skills: ['Visual Storytelling', 'Writing & Presenting', 'Creative Direction'],
          envs: ['Design & Media Studios', 'Newsrooms & Broadcast Stations', 'Creative Agencies'],
          why: 'Creative expression paired with strong language or visual design interests leads to journalism, communication design, architecture, film, and digital media.',
          careers: ['Graphic & UI/UX Designer', 'Broadcast Journalist', 'Film & Media Producer', 'Public Relations Specialist', 'Music Educator / Producer'],
          programmes: ['Visual and Performing Arts', 'General Arts'],
          combinations: [
            'General Knowledge in Art (GKA) + Graphic Design + Picture Making / Textiles',
            'Literature-in-English + Government + Economics / French',
          ],
          tertiary: ['BFA Communication Design / Fine Art', 'BA Communication Studies & Journalism', 'Media & Film Institute Diplomas'],
          order: 6,
        },
        {
          slug: 'law-governance-education',
          title: 'Law, Public Policy, Diplomacy & Education',
          interests: ['Law, Justice & Public Service', 'Helping People', 'Debate & Research'],
          subjects: ['Social Studies', 'English Language', 'Government & History', 'Literature'],
          skills: ['Persuasive Writing & Speaking', 'Critical Argumentation', 'Mentorship & Teaching'],
          envs: ['Courts & Legal Chambers', 'Classrooms & Academic Campuses', 'Public Institutions & NGOs'],
          why: 'Strength in humanities, governance, and critical communication connects naturally to legal practice, public policy, diplomacy, and teaching.',
          careers: ['Lawyer & Legal Counsel', 'Public Policy Analyst', 'Diplomat / Foreign Service', 'Teacher & Lecturer', 'Human Resource Specialist'],
          programmes: ['General Arts'],
          combinations: [
            'Literature-in-English + Government + History + Economics',
            'Economics + Geography + CRS / IRS + French',
          ],
          tertiary: ['LLB Bachelor of Laws + Ghana School of Law', 'BA Political Science / Economics', 'BEd / Colleges of Education'],
          order: 7,
        },
        {
          slug: 'tvet-applied-trades-hospitality',
          title: 'Applied Technical Trades, Solar, Automotive & Hospitality',
          interests: ['Hands-On Craft & Trades', 'Building & Engineering', 'Business & Entrepreneurship'],
          subjects: ['Technical Drawing', 'Vocational / Home Economics', 'Mathematics', 'Computing / ICT'],
          skills: ['Workshop Precision', 'Diagnostics & Repair', 'Service & Enterprise Craft'],
          envs: ['Engineering Labs & Workshops', 'Hospitality & Culinary Kitchens', 'Field Service & Self-Employment'],
          why: 'Preference for practical, tangible skill mastery makes CTVET technical institutes and SHTS tracks an immediate launchpad into skilled employment and entrepreneurship.',
          careers: ['Solar PV & Electrical Technician', 'Automotive Mechatronics Specialist', 'Hospitality & Culinary Manager', 'Fashion & Apparel Designer', 'Welding & Metal Fabricator'],
          programmes: ['Technical & Applied Technology', 'Home Economics', 'TVET National Certificate Track'],
          combinations: [
            'CTVET National Certificate I/II Trades (Electrical, Automotive, Welding, Construction, Catering)',
            'Management-in-Living + Food and Nutrition + Clothing & Textiles / GKA',
          ],
          tertiary: ['CTVET National Certificate II / Diploma', 'HND & BTech (Technical Universities)', 'Hospitality / Maritime / Aviation Training Institutes'],
          order: 8,
        },
      ];

      for (const t of tracks) {
        insertTrack.run(
          t.slug,
          t.title,
          JSON.stringify(t.interests),
          JSON.stringify(t.subjects),
          JSON.stringify(t.skills),
          JSON.stringify(t.envs),
          t.why,
          JSON.stringify(t.careers),
          JSON.stringify(t.programmes),
          JSON.stringify(t.combinations),
          JSON.stringify(t.tertiary),
          t.order
        );
      }
    }

    const learningCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM learning_resources').get() as {cnt: number}
    ).cnt;

    if (learningCount === 0) {
      const insertResource = db.prepare(`
        INSERT INTO learning_resources (
          slug, title, category, subject, level_tag, summary, content_body,
          resource_type, copyright_owner, copyright_confirmed, source_attribution, is_published
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Article', 'EduTrust Ghana Editorial Team', 1, 'EduTrust Ghana Original Educational Guide', 1)
      `);

      const resources = [
        {
          slug: 'core-maths-algebra-ratios-guide',
          title: 'Core Mathematics Study Guide: Algebraic Expressions, Ratios & Word Problems',
          category: 'Mathematics',
          subject: 'Core Mathematics',
          level: 'JHS 3 / SHS 1',
          summary: 'Step-by-step framework for solving linear equations, proportions, percentages, and Ghanaian commercial arithmetic word problems.',
          body: 'Mastering Core Mathematics starts with translating English sentences into algebraic equations carefully.\n\nKey Focus Areas:\n1. Simplifying brackets, fractions, and linear inequalities step by step.\n2. Proportions & Ratios: Always align units (pesewas vs cedis, minutes vs hours) before cross-multiplying.\n3. Word Problems: Underline the unknown quantity, define a letter (e.g., x), write the relationship cleanly, and verify your final answer back inside the original statement.\n\nPractice Habit: Solve 5 timed multi-step questions daily without looking at the solution first.',
        },
        {
          slug: 'integrated-science-lab-method-notes',
          title: 'Integrated Science Study Notes: Scientific Method, Matter & Energy Systems',
          category: 'Science',
          subject: 'Integrated Science',
          level: 'JHS 3 / SHS',
          summary: 'Structured summary covering measurement SI units, states of matter, photosynthesis, basic circuits, and laboratory safety rules.',
          body: 'Integrated Science connects Biology, Chemistry, Physics, and Agriculture.\n\nEssential Checklist:\n- Measurements: Always state SI units (metres, kilograms, seconds, amperes, volts) and check significant figures.\n- Energy & Circuits: Distinguish series vs parallel connections and use V = I × R accurately.\n- Living Systems: Trace energy flow from sunlight -> producers -> consumers and connect osmosis/diffusion to real plant examples.\n- Safety: Label reagents, wear eye protection in labs, and handle electrical testers only with dry hands and supervision.',
        },
        {
          slug: 'english-comprehension-summary-mastery',
          title: 'English Language Mastery: Comprehension, Summary Writing & Formal Letters',
          category: 'English Language',
          subject: 'English Language',
          level: 'BECE & WASSCE Prep',
          summary: 'Practical rules for lifting main ideas cleanly in your own words without copying passages verbatim, plus formal letter structure.',
          body: 'Strong English Language scores depend heavily on clarity, structure, and precision.\n\nSummary Writing Rules:\n1. Identify the exact question command (e.g., "In three sentences, state the causes...").\n2. Write complete, concise sentences in your own words—avoid mindless copying of long phrases.\n3. Remove examples, illustrations, and repetition from summary sentences.\n\nFormal Letters (to Principals, Editors, Assemblies):\n- Include sender address + date (right), recipient official title + address (left), clear underlined heading, formal salutation, focused paragraphs, and "Yours faithfully," with signature and full name.',
        },
        {
          slug: 'bece-wassce-past-question-strategy',
          title: 'How to Use Past Questions Effectively (BECE & WASSCE Method)',
          category: 'Past Questions',
          subject: 'General Exam Strategy',
          level: 'JHS & SHS',
          summary: 'An ethical, effective diagnostic workflow for practising official past papers under timed exam conditions and fixing weak topics.',
          body: 'Simply reading past question solutions passively gives false confidence. Use the 4-Stage Diagnostic Method:\n\n1. Timed Attempt: Answer a past paper section strictly within official WAEC time limits using only approved calculators/tables.\n2. Honest Marking: Mark using official marking-scheme principles—pay attention to method marks (M), accuracy marks (A), and diagram labels.\n3. Error Log: Record every missed question by topic (e.g., Mensuration, Subject-Verb Agreement, Mole Concept) rather than just overall score.\n4. Re-Test After 7 Days: Re-solve previously missed topics from scratch.\n\nNote: Always obtain authentic past question booklets from authorised school bookshops or official WAEC resources.',
        },
        {
          slug: 'pomodoro-active-recall-study-techniques',
          title: 'Active Recall, Spaced Repetition & Study Timetable Planning',
          category: 'Study Techniques',
          subject: 'Study Skills',
          level: 'All Students',
          summary: 'Evidence-based study routines helping JHS and SHS students retain dense syllabus topics without late-night cramming.',
          body: 'Re-reading textbooks ten times creates familiarity, not exam mastery.\n\nProven Techniques:\n- Active Recall: Close your notebook after reading one subtopic and write down everything you remember from memory, then check gaps.\n- Focus Blocks (35/5): Study uninterrupted for 35 minutes with phone notifications off, then rest 5 minutes.\n- Weekly Rotation: Pair one quantitative subject (Maths/Physics/Accounting) with one reading/essay subject (Social Studies/History/Literature) each evening.',
        },
        {
          slug: 'ict-digital-safety-productivity-skills',
          title: 'ICT & Digital Skills: Safe Internet Use, File Organisation & Spreadsheets',
          category: 'ICT & Digital Skills',
          subject: 'Computing / ICT',
          level: 'JHS & SHS',
          summary: 'Core digital literacy covering strong passwords, spotting online scams, structured folders, and essential spreadsheet formulas.',
          body: 'Modern Ghanaian careers across every sector rely on digital fluency and cyber safety.\n\nCore Habits:\n- Account Safety: Never reuse passwords across school portals and personal accounts; turn on 2FA wherever supported.\n- Scam Protection: Verify official domain names before entering personal information; do not pay fees to unverified mobile money numbers claiming guaranteed CSSPS placement.\n- Productivity: Learn folder naming, PDF export, and spreadsheet basics (=SUM, =AVERAGE, =IF, clean tables).',
        },
        {
          slug: 'stem-design-thinking-projects',
          title: 'STEM Learning Guide: From School Science Theory to Community Projects',
          category: 'STEM Learning',
          subject: 'Applied STEM',
          level: 'SHS / STEM Clubs',
          summary: 'Structured guide for building practical Ghanaian school STEM projects using low-cost sensors, solar cells, and local materials.',
          body: 'Great STEM projects solve a real local problem measurably.\n\n5-Step Engineering Design Cycle:\n1. Define a specific campus or community problem (e.g., water waste, classroom ventilation, solar phone charging).\n2. Measure baseline data before designing.\n3. Build a safe prototype and document circuit/structural diagrams.\n4. Test with real measurements and record failures honestly.\n5. Refine cost, durability, and user safety.',
        },
        {
          slug: 'exam-hall-readiness-checklist',
          title: 'Examination Preparation Checklist: 30 Days Before BECE or WASSCE',
          category: 'Examination Preparation',
          subject: 'Exam Readiness',
          level: 'BECE & WASSCE Candidates',
          summary: 'Calm, structured 4-week revision, sleep, equipment, and exam-hall time-allocation checklist.',
          body: 'Preparation in the final month should protect both accuracy and calm focus.\n\nFinal 30 Days:\n- Week 1-2: Close remaining weak syllabus objectives identified from timed practice.\n- Week 3: Practise full paper timings (Objective + Theory + Practical alternatives).\n- Week 4: Light summary review, sleep 7-8 hours nightly, prepare clean transparent pouch with approved pens, HB pencils, mathematical set, and approved calculator (no unauthorised notes).\n- Exam Hall: Read instruction rubrics carefully ("Answer FOUR questions including ONE from Section A") before writing.',
        },
        {
          slug: 'effective-note-taking-cornell-method',
          title: 'Study Notes Framework: Cornell & Concept-Mapping Formats',
          category: 'Study Notes',
          subject: 'All Subjects',
          level: 'JHS & SHS',
          summary: 'How to turn messy classroom dictation into organised, high-utility revision notes for all subjects.',
          body: 'Divide each notebook page into three simple zones:\n- Main Zone (right): Key definitions, formulas, dates, and diagrams from class.\n- Cue Column (left): Write self-test questions beside each block after class.\n- Summary Strip (bottom 3 lines): State the core takeaway of the page in one clear paragraph.\n\nWhen revising for tests, cover the right column and answer the left-column questions aloud.',
        },
        {
          slug: 'free-verified-online-learning-directories',
          title: 'Using Verified Educational Portals & Videos Responsibly',
          category: 'Online Learning Resources',
          subject: 'Digital Learning',
          level: 'JHS, SHS & TVET',
          summary: 'How to evaluate online study videos, open textbooks, and educational portals for Ghanaian curriculum alignment.',
          body: 'Not every internet video matches WAEC, GES, NaCCA, or CTVET syllabuses.\n\nBefore trusting an online resource:\n1. Check syllabus match (units, definitions, and grading standards used in Ghana).\n2. Verify the author or educational institution.\n3. Avoid sites asking for unnecessary personal data or payment for public past questions.\n4. Pair videos with active problem-solving on paper—watching alone does not build exam speed.',
        },
        {
          slug: 'curated-stem-video-labs-overview',
          title: 'Educational Video Lab Companion: Visualising Physics, Chemistry & Coding',
          category: 'Educational Videos',
          subject: 'STEM & Sciences',
          level: 'SHS',
          summary: 'Guidance on pairing visual lab demonstrations with textbook derivations and supervised school practicals.',
          body: 'Visual demonstrations help make invisible concepts concrete—such as electromagnetic induction, titration colour endpoints, logic gates, and cell division.\n\nWhenever a video demonstrates an experiment:\n- Write down the apparatus, independent vs dependent variables, and expected sources of error.\n- Discuss with your science teacher before attempting any practical activity in the school lab.',
        },
      ];

      for (const r of resources) {
        insertResource.run(r.slug, r.title, r.category, r.subject, r.level, r.summary, r.body);
      }
    }
  });

  tx();
}
