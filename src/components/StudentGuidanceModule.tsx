import React, {Suspense, useEffect, useState} from 'react';
import {
  BookOpen,
  Briefcase,
  Compass,
  Microscope,
  SlidersHorizontal,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type {Programme, School, Subject, SubjectCombination} from '../types';
import {AdBanner} from './AdBanner';

const LearningModule = React.lazy(() =>
  import('./LearningModule').then((m) => ({default: m.LearningModule}))
);
const ToolsModule = React.lazy(() =>
  import('./ToolsModule').then((m) => ({default: m.ToolsModule}))
);

export type StudentGuidanceTab =
  | 'programmes'
  | 'stem'
  | 'tvet'
  | 'careers'
  | 'selection'
  | 'combinations';

interface StudentGuidanceModuleProps {
  initialTab?: StudentGuidanceTab;
  schools: School[];
  programmes: Programme[];
  subjects: Subject[];
  combinations: SubjectCombination[];
  onNavigateSection?: (section: string) => void;
}

const GUIDANCE_TABS: Array<{id: StudentGuidanceTab; label: string; icon: LucideIcon}> = [
  {id: 'programmes', label: 'Programme Guide', icon: BookOpen},
  {id: 'stem', label: 'STEM Hub', icon: Microscope},
  {id: 'tvet', label: 'TVET Hub', icon: Wrench},
  {id: 'careers', label: 'Career Pathways', icon: Briefcase},
  {id: 'selection', label: 'Selection Checker', icon: Compass},
  {id: 'combinations', label: 'Subject Combos', icon: SlidersHorizontal},
];

export const StudentGuidanceModule: React.FC<StudentGuidanceModuleProps> = ({
  initialTab = 'programmes',
  schools,
  programmes,
  subjects,
  combinations,
  onNavigateSection,
}) => {
  const [activeTab, setActiveTab] = useState<StudentGuidanceTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const isToolTab = activeTab === 'selection' || activeTab === 'combinations';

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
            Student Guidance Hub
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#151515]">
            Programmes, STEM, TVET, Careers &amp; Selection Tools
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#424248]">
            Explore Ghanaian SHS programmes, applied STEM fields, CTVET trades, tertiary career progression, provisional BECE school suitability, and subject combinations.
          </p>
        </div>

        <div className="inline-flex flex-wrap gap-1 rounded-lg bg-[#E0E0E1] p-1 self-start lg:self-auto">
          {GUIDANCE_TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === t.id
                    ? 'bg-[#2B40B6] text-white shadow-sm'
                    : 'text-[#151515] hover:bg-white/70 hover:text-[#0B0B60]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <Suspense
        fallback={
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-8 text-center text-sm text-[#424248]">
            Loading guidance tools...
          </div>
        }
      >
        {!isToolTab ? (
          <LearningModule
            initialTab={activeTab as 'programmes' | 'stem' | 'tvet' | 'careers'}
            programmes={programmes}
            onNavigateSection={onNavigateSection}
          />
        ) : (
          <ToolsModule
            initialToolTab={activeTab as 'selection' | 'combinations'}
            schools={schools}
            programmes={programmes}
            subjects={subjects}
            combinations={combinations}
          />
        )}
      </Suspense>
      {isToolTab && <AdBanner placement="Career Guidance" onNavigateSection={onNavigateSection} />}
    </div>
  );
};
