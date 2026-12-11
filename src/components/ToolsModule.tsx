import React, {useEffect, useMemo, useState} from 'react';
import {AlertTriangle, CheckCircle2, Compass, FileDown, Printer, SlidersHorizontal} from 'lucide-react';
import type {Programme, School, Subject, SubjectCombination} from '../types';
import {apiFetch} from '../utils/apiConfig';
import {saveJsPdfDocument} from '../utils/nativeBridge';

interface ToolsModuleProps {
  initialToolTab?: 'selection' | 'combinations';
  schools: School[];
  programmes: Programme[];
  subjects: Subject[];
  combinations: SubjectCombination[];
}

export const ToolsModule: React.FC<ToolsModuleProps> = ({
  initialToolTab = 'selection',
  schools,
  programmes,
  subjects,
  combinations,
}) => {
  const [toolTab, setToolTab] = useState<'selection' | 'combinations'>(initialToolTab);

  useEffect(() => {
    setToolTab(initialToolTab);
  }, [initialToolTab]);

  // School Selection Checker state
  const [english, setEnglish] = useState('2');
  const [maths, setMaths] = useState('2');
  const [science, setScience] = useState('2');
  const [social, setSocial] = useState('2');
  const [elective1, setElective1] = useState('2');
  const [elective2, setElective2] = useState('2');
  const [preferredProgId, setPreferredProgId] = useState<string>(programmes[0] ? String(programmes[0].id) : '');
  const [preferredSchoolId, setPreferredSchoolId] = useState<string>('');
  const [preferredRegion, setPreferredRegion] = useState('All');
  const [boardingPref, setBoardingPref] = useState('Boarding');
  const [selectionResult, setSelectionResult] = useState<{
    isProvisionalGuidance: boolean;
    disclaimer: string;
    aggregate: number | null;
    suitability: string;
    missingInfo: string[];
    explanations: string[];
    selectedSchool: School | null;
    selectedProgramme: Programme | null;
    alternatives: School[];
  } | null>(null);
  const [checkingSelection, setCheckingSelection] = useState(false);
  const [toolError, setToolError] = useState('');

  const liveAggregate = useMemo(() => {
    return (
      Number(english) +
      Number(maths) +
      Number(science) +
      Number(social) +
      Number(elective1) +
      Number(elective2)
    );
  }, [english, maths, science, social, elective1, elective2]);

  // Subject Combination Checker state
  const [comboProgId, setComboProgId] = useState<string>(programmes[0] ? String(programmes[0].id) : '');
  const [chosenSubjects, setChosenSubjects] = useState<string[]>(['Physics', 'Chemistry', 'Elective Mathematics']);
  const [comboResult, setComboResult] = useState<{
    chosenCount: number;
    warnings: string[];
    matches: Array<{
      id: number;
      programme_name: string;
      title: string;
      subjects: string[];
      status: 'Approved' | 'Recommended';
      requirements: string;
      conflicts_note: string;
      careers: string[];
      tertiary: string[];
      matchCount: number;
      missingSubjects: string[];
    }>;
  } | null>(null);

  const regions = useMemo(() => ['All', ...Array.from(new Set(schools.map((s) => s.region))).sort()], [schools]);
  const electiveSubjects = useMemo(
    () => subjects.filter((s) => s.subject_type !== 'Core'),
    [subjects]
  );

  const runSelectionCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckingSelection(true);
    setToolError('');
    try {
      const res = await apiFetch('/api/public/selection-check', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          coreGrades: {
            english: Number(english),
            maths: Number(maths),
            science: Number(science),
            social: Number(social),
          },
          electiveBestTwo: [Number(elective1), Number(elective2)],
          preferredProgrammeId: preferredProgId ? Number(preferredProgId) : null,
          preferredSchoolId: preferredSchoolId ? Number(preferredSchoolId) : null,
          preferredRegion,
          boardingPreference: boardingPref,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setSelectionResult(data);
      } else {
        setToolError(data.error || 'Could not run provisional selection check.');
      }
    } catch {
      setToolError('Network error while checking school selection guidance.');
    } finally {
      setCheckingSelection(false);
    }
  };

  const toggleSubject = (name: string) => {
    setChosenSubjects((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : prev.length < 5 ? [...prev, name] : prev
    );
  };

  const runComboCheck = async () => {
    setToolError('');
    try {
      const res = await apiFetch('/api/public/combination-check', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          programmeId: comboProgId ? Number(comboProgId) : null,
          selectedSubjects: chosenSubjects,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setComboResult(data);
      } else {
        setToolError(data.error || 'Could not check subject combination.');
      }
    } catch {
      setToolError('Network error while checking subject combinations.');
    }
  };

  const downloadSelectionPdf = async () => {
    if (!selectionResult) return;
    const {jsPDF} = await import('jspdf');
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('EduTrust Ghana — Provisional School Selection Guidance Report', 14, 20);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleDateString()}`, 14, 28);
    doc.text(`Calculated BECE Aggregate: ${selectionResult.aggregate ?? 'Incomplete'}`, 14, 36);
    doc.text(`Provisional Suitability: ${selectionResult.suitability}`, 14, 43);
    if (selectionResult.selectedSchool) {
      doc.text(`Preferred School: ${selectionResult.selectedSchool.name}`, 14, 50);
    }
    if (selectionResult.selectedProgramme) {
      doc.text(`Preferred Programme: ${selectionResult.selectedProgramme.name}`, 14, 57);
    }
    let y = 68;
    doc.setFontSize(11);
    doc.text('Guidance Notes:', 14, y);
    y += 7;
    doc.setFontSize(10);
    for (const line of [...selectionResult.missingInfo, ...selectionResult.explanations]) {
      const wrapped = doc.splitTextToSize(`- ${line}`, 180);
      doc.text(wrapped, 14, y);
      y += wrapped.length * 5 + 2;
    }
    y += 4;
    doc.setFontSize(9);
    const disc = doc.splitTextToSize(selectionResult.disclaimer, 180);
    doc.text(disc, 14, y);
    void saveJsPdfDocument(doc, 'edutrust-ghana-selection-report.pdf');
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#151515]">
            School Selection & Subject Combination Checkers
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm sm:text-base text-[#424248]">
            Explore provisional BECE selection guidance and verify approved vs recommended SHS subject combinations.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg bg-[#E0E0E1] p-1 sm:inline-flex">
          <button
            type="button"
            onClick={() => setToolTab('selection')}
            className={`inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:px-4 cursor-pointer ${
              toolTab === 'selection' ? 'bg-[#2B40B6] text-white shadow-sm' : 'text-[#151515] hover:bg-white/60 hover:text-[#0B0B60]'
            }`}
          >
            <Compass className="h-3.5 w-3.5 shrink-0" />
            <span>School Selection Checker</span>
          </button>
          <button
            type="button"
            onClick={() => setToolTab('combinations')}
            className={`inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:px-4 cursor-pointer ${
              toolTab === 'combinations' ? 'bg-[#2B40B6] text-white shadow-sm' : 'text-[#151515] hover:bg-white/60 hover:text-[#0B0B60]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
            <span>Subject Combination Checker</span>
          </button>
        </div>
      </div>

      {toolError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900">
          {toolError}
        </div>
      )}

      {/* SCHOOL SELECTION CHECKER */}
      {toolTab === 'selection' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form onSubmit={runSelectionCheck} className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-5 space-y-5">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#151515]">Enter BECE Grades & Preferences</h3>
              <p className="mt-1 text-xs text-[#5A5A62]">Grades use the WAEC BECE 1 (Highest) to 9 scale.</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {[
                ['English Language', english, setEnglish],
                ['Core Mathematics', maths, setMaths],
                ['Integrated Science', science, setScience],
                ['Social Studies', social, setSocial],
                ['Best Elective 1', elective1, setElective1],
                ['Best Elective 2', elective2, setElective2],
              ].map(([label, val, setter]) => (
                <div key={String(label)}>
                  <label className="block text-xs font-medium text-[#151515]">{String(label)}</label>
                  <select
                    value={String(val)}
                    onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] tabular-nums focus:border-[#2B40B6] focus:outline-none"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => (
                      <option key={g} value={String(g)}>
                        Grade {g}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3.5 py-2 text-xs">
              <span className="font-medium text-[#424248]">Live 6-Subject Aggregate Preview</span>
              <span className="font-mono text-base font-bold text-[#2B40B6] tabular-nums">{liveAggregate}</span>
            </div>

            <div className="space-y-3 border-t border-[#E0E0E1] pt-4">
              <div>
                <label className="block text-xs font-medium text-[#151515]">Preferred Programme</label>
                <select
                  value={preferredProgId}
                  onChange={(e) => setPreferredProgId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="">Any Programme</option>
                  {programmes.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#151515]">Preferred School (Optional)</label>
                <select
                  value={preferredSchoolId}
                  onChange={(e) => setPreferredSchoolId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                >
                  <option value="">Select a school to check...</option>
                  {schools.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name} ({s.category})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#151515]">Preferred Region</label>
                  <select
                    value={preferredRegion}
                    onChange={(e) => setPreferredRegion(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    {regions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#151515]">Residency</label>
                  <select
                    value={boardingPref}
                    onChange={(e) => setBoardingPref(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                  >
                    <option value="Boarding">Boarding</option>
                    <option value="Day">Day</option>
                  </select>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={checkingSelection}
              className="w-full rounded-lg bg-[#2B40B6] py-2.5 text-sm font-semibold text-white hover:bg-[#0B0B60] disabled:opacity-60 cursor-pointer"
            >
              {checkingSelection ? 'Checking Guidance...' : 'Check Provisional Suitability'}
            </button>
          </form>

          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-7">
            {!selectionResult ? (
              <div className="flex h-full flex-col justify-center py-8 text-center">
                <h3 className="font-display text-lg font-semibold text-[#151515]">
                  Provisional Guidance Output
                </h3>
                <p className="mx-auto mt-2 max-w-md text-sm text-[#424248]">
                  Enter your BECE Core and Elective grades on the left to calculate your aggregate, verify programme availability, and view alternative Ghanaian senior high schools.
                </p>
                <p className="mx-auto mt-4 max-w-md text-xs text-[#5A5A62]">
                  EduTrust Ghana does not invent official CSSPS cut-off points and never guarantees placement.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E0E0E1] pb-4">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                      Provisional Guidance · Not an Official Admission Decision
                    </span>
                    <h3 className="mt-1 font-display text-xl font-bold text-[#151515]">
                      {selectionResult.suitability}
                    </h3>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-[#5A5A62]">BECE Aggregate (6 Subjects)</div>
                    <div className="font-mono text-2xl font-bold text-[#2B40B6] tabular-nums">
                      {selectionResult.aggregate ?? '—'}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-sm text-[#424248]">
                  {selectionResult.missingInfo.map((m) => (
                    <div key={m} className="flex items-start gap-2 text-amber-800">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{m}</span>
                    </div>
                  ))}
                  {selectionResult.explanations.map((ex) => (
                    <div key={ex} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2B40B6]" />
                      <span>{ex}</span>
                    </div>
                  ))}
                </div>

                {selectionResult.alternatives.length > 0 && (
                  <div className="border-t border-[#E0E0E1] pt-4">
                    <h4 className="font-display text-sm font-semibold text-[#151515]">
                      Suggested Alternative Schools Matching Criteria
                    </h4>
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {selectionResult.alternatives.map((alt) => (
                        <div key={alt.id} className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 text-xs">
                          <div className="font-semibold text-[#151515]">{alt.name}</div>
                          <div className="mt-0.5 text-[#5A5A62]">
                            {alt.region} · {alt.category} · {alt.boarding_status}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                  {selectionResult.disclaimer}
                </div>

                <div className="no-print flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={downloadSelectionPdf}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                  >
                    <FileDown className="h-4 w-4" />
                    Download Guidance PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-4 py-2 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
                  >
                    <Printer className="h-4 w-4" />
                    Print Report
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBJECT COMBINATION CHECKER */}
      {toolTab === 'combinations' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-5 space-y-5">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#151515]">Build & Verify Electives</h3>
              <p className="mt-1 text-xs text-[#5A5A62]">
                All SHS students take the 4 Core subjects. Select 3 to 4 electives to check approved combinations and tertiary fit.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#151515]">Filter by Programme</label>
              <select
                value={comboProgId}
                onChange={(e) => setComboProgId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
              >
                <option value="">All Programmes</option>
                {programmes.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-medium text-[#151515]">
                <span>Select Elective Subjects ({chosenSubjects.length}/5)</span>
                <button
                  type="button"
                  onClick={() => setChosenSubjects([])}
                  className="font-semibold text-[#2B40B6] hover:text-[#0B0B60] hover:underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <div className="mt-2 grid max-h-72 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                {electiveSubjects.map((s) => {
                  const active = chosenSubjects.includes(s.name);
                  return (
                    <button
                      key={s.code}
                      type="button"
                      onClick={() => toggleSubject(s.name)}
                      className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[#2B40B6] bg-[#2B40B6] text-white'
                          : 'border-[#E0E0E1] bg-[#F2F2F2] text-[#151515] hover:border-[#2B40B6]'
                      }`}
                    >
                      {s.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={runComboCheck}
              className="w-full rounded-lg bg-[#2B40B6] py-2.5 text-sm font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
            >
              Check Subject Combination
            </button>
          </div>

          <div className="space-y-4 lg:col-span-7">
            {comboResult && comboResult.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                  Combination Advisories & Potential Conflicts
                </div>
                {comboResult.warnings.map((w) => (
                  <p key={w} className="text-sm text-amber-950">
                    · {w}
                  </p>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#E0E0E1] pb-3">
                <h3 className="font-display text-lg font-semibold text-[#151515]">
                  {comboResult ? 'Matching Official & Recommended Combinations' : 'Approved & Recommended SHS Combinations'}
                </h3>
                <span className="text-xs text-[#5A5A62] tabular-nums">
                  {(comboResult ? comboResult.matches : combinations).length} combinations
                </span>
              </div>

              <div className="divide-y divide-[#E0E0E1]">
                {(comboResult ? comboResult.matches : combinations).map((c) => (
                  <div key={c.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#2B40B6]">
                        {c.programme_name} · {c.status} Combination
                      </span>
                      {'matchCount' in c && (
                        <span className="font-mono text-[#5A5A62] tabular-nums">
                          {c.matchCount}/{c.subjects.length} matched
                        </span>
                      )}
                    </div>
                    <h4 className="mt-1 font-display text-base font-semibold text-[#151515]">{c.title}</h4>
                    <p className="mt-1 text-sm text-[#424248]">
                      <strong className="font-medium text-[#151515]">Electives: </strong>
                      {c.subjects.join(' · ')}
                    </p>
                    <p className="mt-1 text-xs text-[#424248]">{c.requirements}</p>
                    <p className="mt-1 text-xs text-[#5A5A62]">{c.conflicts_note}</p>
                    <p className="mt-1.5 text-xs text-[#424248]">
                      <strong className="font-medium text-[#151515]">Tertiary & Careers: </strong>
                      {c.tertiary.join(', ')} ({c.careers.join(', ')})
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
