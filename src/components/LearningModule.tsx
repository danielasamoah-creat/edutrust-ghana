import React, {useEffect, useState} from 'react';
import {BookOpen, Briefcase, Microscope, Wrench, type LucideIcon} from 'lucide-react';
import type {CareerPathway, Programme, StemTopic, TvetField} from '../types';
import {AdBanner} from './AdBanner';
import {apiFetch} from '../utils/apiConfig';

interface LearningModuleProps {
  initialTab?: 'programmes' | 'stem' | 'tvet' | 'careers';
  programmes: Programme[];
  onNavigateSection?: (section: string) => void;
}

export const LearningModule: React.FC<LearningModuleProps> = ({
  initialTab = 'programmes',
  programmes,
  onNavigateSection,
}) => {
  const [subTab, setSubTab] = useState<'programmes' | 'stem' | 'tvet' | 'careers'>(initialTab);
  const [stemTopics, setStemTopics] = useState<StemTopic[]>([]);
  const [tvetFields, setTvetFields] = useState<TvetField[]>([]);
  const [careers, setCareers] = useState<CareerPathway[]>([]);
  const [selectedProgId, setSelectedProgId] = useState<number | null>(null);
  const [selectedStemSlug, setSelectedStemSlug] = useState<string>('');
  const [selectedTvetSlug, setSelectedTvetSlug] = useState<string>('');
  const [selectedCareerSlug, setSelectedCareerSlug] = useState<string>('');

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    apiFetch('/api/public/stem')
      .then((r) => r.json())
      .then((d) => {
        const list: StemTopic[] = d.topics || [];
        setStemTopics(list);
        if (list.length > 0) setSelectedStemSlug(list[0].slug);
      })
      .catch(() => {});

    apiFetch('/api/public/tvet')
      .then((r) => r.json())
      .then((d) => {
        const list: TvetField[] = d.fields || [];
        setTvetFields(list);
        if (list.length > 0) setSelectedTvetSlug(list[0].slug);
      })
      .catch(() => {});

    apiFetch('/api/public/careers')
      .then((r) => r.json())
      .then((d) => {
        const list: CareerPathway[] = d.careers || [];
        setCareers(list);
        if (list.length > 0) setSelectedCareerSlug(list[0].slug);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (programmes.length > 0 && selectedProgId === null) {
      setSelectedProgId(programmes[0].id);
    }
  }, [programmes, selectedProgId]);

  const activeProg = programmes.find((p) => p.id === selectedProgId) || programmes[0];
  const activeStem = stemTopics.find((t) => t.slug === selectedStemSlug) || stemTopics[0];
  const activeTvet = tvetFields.find((f) => f.slug === selectedTvetSlug) || tvetFields[0];
  const activeCareer = careers.find((c) => c.slug === selectedCareerSlug) || careers[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#151515]">
            Programmes, STEM, TVET & Career Pathways
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm sm:text-base text-[#424248]">
            Understand officially recognised Ghanaian SHS programmes, applied STEM fields, CTVET-regulated vocational trades, and tertiary progression pathways.
          </p>
        </div>

        {/* Segmented Sub-Tab Controls */}
        <div className="inline-flex flex-wrap gap-1 rounded-lg bg-[#E0E0E1] p-1">
          {(
            [
              ['programmes', 'Programme Guide', BookOpen],
              ['stem', 'STEM Education', Microscope],
              ['tvet', 'TVET Education', Wrench],
              ['careers', 'Career Pathways', Briefcase],
            ] as ReadonlyArray<readonly ['programmes' | 'stem' | 'tvet' | 'careers', string, LucideIcon]>
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === id
                  ? 'bg-[#2B40B6] text-white shadow-sm'
                  : 'text-[#151515] hover:bg-white/60 hover:text-[#0B0B60]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* PROGRAMME GUIDE */}
      {subTab === 'programmes' && (
        <div className="space-y-6">
          <AdBanner placement="Programme Guide" onNavigateSection={onNavigateSection} />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-4">
              {programmes.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedProgId(p.id)}
                  className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                    activeProg?.id === p.id
                      ? 'border-[#0B0B60] bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] text-white shadow-sm'
                      : 'border-[#E0E0E1] bg-white text-[#151515] hover:border-[#2B40B6]'
                  }`}
                >
                  <div
                    className={`text-xs ${
                      activeProg?.id === p.id ? 'text-white/80' : 'text-[#5A5A62]'
                    }`}
                  >
                    {p.classification}
                  </div>
                  <div className="mt-1 font-display text-base font-semibold">{p.name}</div>
                </button>
              ))}
            </div>

            {activeProg && (
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-8 space-y-6">
                <div>
                  <div className="text-xs font-semibold text-[#2B40B6]">{activeProg.classification}</div>
                  <h3 className="mt-1 font-display text-2xl font-bold text-[#151515]">{activeProg.name}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#424248]">{activeProg.description}</p>
                  <p className="mt-3 text-sm leading-relaxed text-[#424248]">
                    <strong className="text-[#151515]">Learning Objectives: </strong>
                    {activeProg.objectives}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-6 border-t border-[#E0E0E1] pt-5 sm:grid-cols-2">
                  <div>
                    <h4 className="font-display text-sm font-semibold text-[#151515]">Compulsory Core Subjects</h4>
                    <ul className="mt-2 space-y-1.5 text-sm text-[#424248]">
                      {activeProg.core_subjects.map((s) => (
                        <li key={s}>· {s}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4 className="font-display text-sm font-semibold text-[#151515]">Typical Elective Subjects</h4>
                    <ul className="mt-2 space-y-1.5 text-sm text-[#424248]">
                      {activeProg.elective_subjects.map((s) => (
                        <li key={s}>· {s}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6 border-t border-[#E0E0E1] pt-5 sm:grid-cols-2">
                  <div>
                    <h4 className="font-display text-sm font-semibold text-[#151515]">Skills Developed</h4>
                    <p className="mt-2 text-sm text-[#424248] leading-relaxed">{activeProg.skills.join(' · ')}</p>
                  </div>
                  <div>
                    <h4 className="font-display text-sm font-semibold text-[#151515]">Related Tertiary Courses</h4>
                    <p className="mt-2 text-sm text-[#424248] leading-relaxed">
                      {activeProg.tertiary_courses.join(' · ')}
                    </p>
                  </div>
                  <div>
                    <h4 className="font-display text-sm font-semibold text-[#151515]">Career Opportunities</h4>
                    <p className="mt-2 text-sm text-[#424248] leading-relaxed">{activeProg.careers.join(' · ')}</p>
                  </div>
                  <div>
                    <h4 className="font-display text-sm font-semibold text-[#151515]">Relevant Industries</h4>
                    <p className="mt-2 text-sm text-[#424248] leading-relaxed">{activeProg.industries.join(' · ')}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEM EDUCATION */}
      {subTab === 'stem' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 items-stretch overflow-hidden rounded-xl border border-[#E0E0E1] bg-white lg:grid-cols-12">
            <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-7">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                Science · Technology · Engineering · Mathematics
              </p>
              <h3 className="mt-2 font-display text-2xl font-bold text-[#151515]">
                STEM as a Practical Pathway to Innovation
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[#424248]">
                STEM education connects classroom theory with real community problem-solving—from robotics and renewable solar energy to AgriTech and environmental science. Students across General Science, Technical, Agriculture, and Business all engage with applied STEM skills.
              </p>
              {onNavigateSection && (
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => onNavigateSection('schools-stem')}
                    className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] transition-colors cursor-pointer"
                  >
                    Browse STEM Schools Directory
                  </button>
                </div>
              )}
            </div>
            <div className="min-h-56 bg-[#0B0B60] lg:col-span-5">
              <img
                src="/src/assets/images/stem_robotics_lab_1794936049041.jpg"
                alt="Ghanaian secondary school students collaborating on a microcontroller robotics circuit in a science laboratory"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <AdBanner placement="STEM" onNavigateSection={onNavigateSection} />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:col-span-4 lg:grid-cols-1">
              {stemTopics.map((t) => (
                <button
                  key={t.slug}
                  type="button"
                  onClick={() => setSelectedStemSlug(t.slug)}
                  className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                    activeStem?.slug === t.slug
                      ? 'border-[#0B0B60] bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] text-white shadow-sm'
                      : 'border-[#E0E0E1] bg-white text-[#151515] hover:border-[#2B40B6]'
                  }`}
                >
                  <div className={`text-xs ${activeStem?.slug === t.slug ? 'text-white/80' : 'text-[#5A5A62]'}`}>
                    {t.domain}
                  </div>
                  <div className="mt-0.5 font-display text-sm font-semibold">{t.title}</div>
                </button>
              ))}
            </div>

            {activeStem && (
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-8 space-y-5">
                <div>
                  <span className="text-xs font-semibold text-[#2B40B6]">{activeStem.domain}</span>
                  <h4 className="mt-1 font-display text-2xl font-bold text-[#151515]">{activeStem.title}</h4>
                  <p className="mt-2 text-sm leading-relaxed text-[#424248]">{activeStem.explanation}</p>
                </div>

                <div className="grid grid-cols-1 gap-5 border-t border-[#E0E0E1] pt-5 sm:grid-cols-2">
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Practical Activities</h5>
                    <ul className="mt-2 space-y-1.5 text-sm text-[#424248]">
                      {activeStem.practical_activities.map((a) => (
                        <li key={a}>· {a}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Student Project Ideas</h5>
                    <ul className="mt-2 space-y-1.5 text-sm text-[#424248]">
                      {activeStem.project_ideas.map((p) => (
                        <li key={p}>· {p}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Lab & Workshop Spaces</h5>
                    <p className="mt-2 text-sm text-[#424248]">{activeStem.lab_opportunities}</p>
                  </div>
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Learning Pathway</h5>
                    <p className="mt-2 text-sm text-[#424248]">{activeStem.learning_pathways.join(' · ')}</p>
                  </div>
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Related SHS Programmes</h5>
                    <p className="mt-2 text-sm text-[#424248]">{activeStem.related_programmes.join(' · ')}</p>
                  </div>
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Tertiary & Career Options</h5>
                    <p className="mt-2 text-sm text-[#424248]">
                      {activeStem.tertiary_courses.join(', ')} — {activeStem.careers.join(', ')}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TVET EDUCATION */}
      {subTab === 'tvet' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 items-stretch overflow-hidden rounded-xl border border-[#E0E0E1] bg-white lg:grid-cols-12">
            <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-7">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                Technical & Vocational Education and Training
              </p>
              <h3 className="mt-2 font-display text-2xl font-bold text-[#151515]">
                Hands-On Trades, Entrepreneurship & CTVET Pathways
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[#424248]">
                Important Distinction: Senior High Technical Schools (SHTS) offer WASSCE technical electives under GES, whereas Technical Institutes and Vocational Centres operate under CTVET competency-based training leading to National Proficiency and Certificate I/II qualifications.
              </p>
              {onNavigateSection && (
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => onNavigateSection('schools-tvet')}
                    className="rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] transition-colors cursor-pointer"
                  >
                    Browse Verified TVET Institutions Directory
                  </button>
                </div>
              )}
            </div>
            <div className="min-h-56 bg-[#0B0B60] lg:col-span-5">
              <img
                src="/src/assets/images/tvet_technical_workshop_1794936047645.jpg"
                alt="Ghanaian TVET trainees testing solar photovoltaic panels with electrical safety gear"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <AdBanner placement="TVET" onNavigateSection={onNavigateSection} />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:col-span-4 lg:grid-cols-1">
              {tvetFields.map((f) => (
                <button
                  key={f.slug}
                  type="button"
                  onClick={() => setSelectedTvetSlug(f.slug)}
                  className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                    activeTvet?.slug === f.slug
                      ? 'border-[#0B0B60] bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] text-white shadow-sm'
                      : 'border-[#E0E0E1] bg-white text-[#151515] hover:border-[#2B40B6]'
                  }`}
                >
                  <div className={`text-xs ${activeTvet?.slug === f.slug ? 'text-white/80' : 'text-[#5A5A62]'}`}>
                    {f.category}
                  </div>
                  <div className="mt-0.5 font-display text-sm font-semibold">{f.title}</div>
                </button>
              ))}
            </div>

            {activeTvet && (
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-8 space-y-5">
                <div>
                  <span className="text-xs font-semibold text-[#2B40B6]">{activeTvet.category}</span>
                  <h4 className="mt-1 font-display text-2xl font-bold text-[#151515]">{activeTvet.title}</h4>
                  <p className="mt-2 text-sm leading-relaxed text-[#424248]">{activeTvet.overview}</p>
                </div>

                <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3.5 text-xs leading-relaxed text-[#424248]">
                  <strong className="text-[#151515]">SHS Technical vs CTVET Distinction: </strong>
                  {activeTvet.distinction_note}
                </div>

                <div className="grid grid-cols-1 gap-5 border-t border-[#E0E0E1] pt-5 sm:grid-cols-2">
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Practical Skills Developed</h5>
                    <ul className="mt-2 space-y-1.5 text-sm text-[#424248]">
                      {activeTvet.practical_skills.map((s) => (
                        <li key={s}>· {s}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Tools & Equipment</h5>
                    <ul className="mt-2 space-y-1.5 text-sm text-[#424248]">
                      {activeTvet.tools_equipment.map((t) => (
                        <li key={t}>· {t}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Possible Careers</h5>
                    <p className="mt-2 text-sm text-[#424248]">{activeTvet.careers.join(' · ')}</p>
                  </div>
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Entrepreneurship Opportunities</h5>
                    <p className="mt-2 text-sm text-[#424248]">{activeTvet.entrepreneurship.join(' · ')}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Training & Certification Pathways</h5>
                    <p className="mt-2 text-sm text-[#424248]">{activeTvet.training_pathways.join(' · ')}</p>
                    <p className="mt-1 text-xs text-[#5A5A62]">{activeTvet.certification_info}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CAREER PATHWAYS */}
      {subTab === 'careers' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-4 text-xs text-[#424248]">
            <strong className="text-[#151515]">Career Guidance Notice: </strong>
            Career pathways presented here are educational guidance only and do not guarantee university admission, licensure, or employment.
          </div>

          <AdBanner placement="Career Guidance" onNavigateSection={onNavigateSection} />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-4">
              {careers.map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  onClick={() => setSelectedCareerSlug(c.slug)}
                  className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                    activeCareer?.slug === c.slug
                      ? 'border-[#0B0B60] bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] text-white shadow-sm'
                      : 'border-[#E0E0E1] bg-white text-[#151515] hover:border-[#2B40B6]'
                  }`}
                >
                  <div className="font-display text-sm font-semibold">{c.title}</div>
                  <div className={`mt-1 text-xs ${activeCareer?.slug === c.slug ? 'text-white/80' : 'text-[#5A5A62]'}`}>
                    {c.programmes.join(' · ')}
                  </div>
                </button>
              ))}
            </div>

            {activeCareer && (
              <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-8 space-y-5">
                <div>
                  {activeCareer.career_category && (
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
                      {activeCareer.career_category}
                      {activeCareer.secondary_categories && activeCareer.secondary_categories.length > 0
                        ? ` · ${activeCareer.secondary_categories.join(' · ')}`
                        : ''}
                    </div>
                  )}
                  <h4 className="mt-1 font-display text-2xl font-bold text-[#151515]">{activeCareer.title}</h4>
                  <p className="mt-2 text-sm leading-relaxed text-[#424248]">{activeCareer.description}</p>
                </div>

                {activeCareer.responsibilities && activeCareer.responsibilities.length > 0 && (
                  <div className="border-t border-[#E0E0E1] pt-4">
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Main Responsibilities</h5>
                    <ul className="mt-1.5 list-disc pl-5 space-y-1 text-sm text-[#424248]">
                      {activeCareer.responsibilities.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-5 border-t border-[#E0E0E1] pt-5 sm:grid-cols-2">
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Relevant SHS Programmes</h5>
                    <p className="mt-1.5 text-sm text-[#424248]">{activeCareer.programmes.join(' · ')}</p>
                  </div>
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Relevant Subjects</h5>
                    <p className="mt-1.5 text-sm text-[#424248]">{activeCareer.subjects.join(' · ')}</p>
                  </div>
                  {activeCareer.required_qualifications && (
                    <div className="sm:col-span-2">
                      <h5 className="font-display text-sm font-semibold text-[#151515]">
                        Required Educational Qualifications
                      </h5>
                      <p className="mt-1.5 text-sm text-[#424248]">{activeCareer.required_qualifications}</p>
                    </div>
                  )}
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Required Skills</h5>
                    <p className="mt-1.5 text-sm text-[#424248]">{activeCareer.skills.join(' · ')}</p>
                  </div>
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Tertiary Courses</h5>
                    <p className="mt-1.5 text-sm text-[#424248]">{activeCareer.tertiary_courses.join(' · ')}</p>
                  </div>
                  {activeCareer.tvet_pathways && activeCareer.tvet_pathways.length > 0 && (
                    <div>
                      <h5 className="font-display text-sm font-semibold text-[#151515]">TVET Pathways</h5>
                      <p className="mt-1.5 text-sm text-[#424248]">{activeCareer.tvet_pathways.join(' · ')}</p>
                    </div>
                  )}
                  {activeCareer.certifications && activeCareer.certifications.length > 0 && (
                    <div>
                      <h5 className="font-display text-sm font-semibold text-[#151515]">
                        Professional Certifications
                      </h5>
                      <p className="mt-1.5 text-sm text-[#424248]">{activeCareer.certifications.join(' · ')}</p>
                    </div>
                  )}
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Further Study</h5>
                    <p className="mt-1.5 text-sm text-[#424248]">{activeCareer.further_study.join(' · ')}</p>
                  </div>
                  <div>
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Industries &amp; Employment Areas</h5>
                    <p className="mt-1.5 text-sm text-[#424248]">
                      {activeCareer.industries.join(', ')} ({activeCareer.employment_areas.join(', ')})
                    </p>
                  </div>
                  {activeCareer.career_progression && activeCareer.career_progression.length > 0 && (
                    <div className="sm:col-span-2">
                      <h5 className="font-display text-sm font-semibold text-[#151515]">Possible Career Progression</h5>
                      <p className="mt-1.5 text-sm text-[#424248]">
                        {activeCareer.career_progression.join(' -> ')}
                      </p>
                    </div>
                  )}
                  <div className="sm:col-span-2">
                    <h5 className="font-display text-sm font-semibold text-[#151515]">Entrepreneurship Opportunities</h5>
                    <p className="mt-1.5 text-sm text-[#424248]">{activeCareer.entrepreneurship.join(' · ')}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
