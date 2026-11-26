import React, {useEffect, useMemo, useState} from 'react';
import {AlertTriangle, CheckSquare, ClipboardList, ExternalLink, FileDown, HelpCircle, Printer, Share2, Square} from 'lucide-react';
import {jsPDF} from 'jspdf';
import type {ProspectusRecord, School} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {AdBanner} from './AdBanner';

interface ProspectusModuleProps {
  schools: School[];
  onNavigateSection?: (section: string) => void;
}

function getOrCreateChecklistSessionKey(): string {
  const existing = window.localStorage.getItem('shs_guide_checklist_key');
  if (existing) return existing;
  const generated = `chk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  window.localStorage.setItem('shs_guide_checklist_key', generated);
  return generated;
}

export const ProspectusModule: React.FC<ProspectusModuleProps> = ({schools, onNavigateSection}) => {
  const [prospectuses, setProspectuses] = useState<ProspectusRecord[]>([]);
  const [selectedProspectusId, setSelectedProspectusId] = useState<number | null>(null);
  const [boardingMode, setBoardingMode] = useState<'Boarding' | 'Day'>('Boarding');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
  const [schoolUseGroup, setSchoolUseGroup] = useState<'Group 1' | 'Group 2' | 'Group 3'>('Group 1');
  const [checkedItems, setCheckedItems] = useState<string[]>([]);
  const [shareNote, setShareNote] = useState('');

  const sessionKey = useMemo(() => getOrCreateChecklistSessionKey(), []);

  useEffect(() => {
    fetch('/api/public/prospectuses')
      .then((r) => r.json())
      .then((d) => {
        const list: ProspectusRecord[] = d.prospectuses || [];
        setProspectuses(list);
        if (list.length > 0) setSelectedProspectusId(list[0].id);
      })
      .catch(() => {});

    fetch(`/api/public/checklist/${encodeURIComponent(sessionKey)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.progress) {
          setBoardingMode(d.progress.boarding_mode === 'Day' ? 'Day' : 'Boarding');
          if (d.progress.school_id) setSelectedSchoolId(String(d.progress.school_id));
          if (['Group 1', 'Group 2', 'Group 3'].includes(d.progress.selected_school_use_group)) {
            setSchoolUseGroup(d.progress.selected_school_use_group);
          }
          if (Array.isArray(d.progress.checked_items)) {
            setCheckedItems(d.progress.checked_items);
          }
        }
      })
      .catch(() => {});
  }, [sessionKey]);

  const activeProspectus = useMemo(() => {
    return prospectuses.find((p) => p.id === selectedProspectusId) || prospectuses[0];
  }, [prospectuses, selectedProspectusId]);

  const personalItems = useMemo(() => {
    if (!activeProspectus) return [];
    return boardingMode === 'Boarding'
      ? activeProspectus.items.boarding || []
      : activeProspectus.items.day || [];
  }, [activeProspectus, boardingMode]);

  const schoolUseItems = useMemo(() => {
    if (!activeProspectus?.items.schoolUseGroups) return [];
    return activeProspectus.items.schoolUseGroups[schoolUseGroup] || [];
  }, [activeProspectus, schoolUseGroup]);

  const docItems = activeProspectus?.documents || [];

  const allChecklistIds = useMemo(() => {
    return [
      ...personalItems.map((i) => `personal:${i}`),
      ...schoolUseItems.map((i) => `group:${schoolUseGroup}:${i}`),
      ...docItems.map((i) => `doc:${i}`),
    ];
  }, [personalItems, schoolUseItems, schoolUseGroup, docItems]);

  const completedCount = useMemo(
    () => allChecklistIds.filter((id) => checkedItems.includes(id)).length,
    [allChecklistIds, checkedItems]
  );

  const completionPct =
    allChecklistIds.length > 0 ? Math.round((completedCount / allChecklistIds.length) * 100) : 0;

  const persistProgress = (
    nextChecked: string[],
    nextMode: 'Boarding' | 'Day' = boardingMode,
    nextSchoolId: string = selectedSchoolId,
    nextGroup: 'Group 1' | 'Group 2' | 'Group 3' = schoolUseGroup
  ) => {
    fetch(`/api/public/checklist/${encodeURIComponent(sessionKey)}`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        school_id: nextSchoolId ? Number(nextSchoolId) : null,
        boarding_mode: nextMode,
        selected_school_use_group: nextGroup,
        checked_items: nextChecked,
      }),
    }).catch(() => {});
  };

  const toggleItem = (id: string) => {
    const next = checkedItems.includes(id)
      ? checkedItems.filter((x) => x !== id)
      : [...checkedItems, id];
    setCheckedItems(next);
    persistProgress(next);
  };

  const selectedSchoolObj = schools.find((s) => String(s.id) === selectedSchoolId);

  const downloadChecklistPdf = () => {
    if (!activeProspectus) return;
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('EduTrust Ghana — Admission Preparation Checklist', 14, 18);
    doc.setFontSize(10);
    doc.text(`Prospectus: ${activeProspectus.title} (${activeProspectus.academic_year})`, 14, 26);
    doc.text(
      `Student Mode: ${boardingMode} | School: ${selectedSchoolObj?.name || 'General GES Guidance'} | Progress: ${completionPct}%`,
      14,
      32
    );

    let y = 42;
    const addGroup = (heading: string, rows: Array<{label: string; checked: boolean}>) => {
      if (y > 260) {
        doc.addPage();
        y = 20;
      }
      doc.setFontSize(11);
      doc.text(heading, 14, y);
      y += 6;
      doc.setFontSize(9.5);
      for (const r of rows) {
        if (y > 275) {
          doc.addPage();
          y = 20;
        }
        doc.text(`${r.checked ? '[x]' : '[ ]'} ${r.label}`, 16, y);
        y += 5.2;
      }
      y += 4;
    };

    addGroup(
      `${boardingMode} Personal Items`,
      personalItems.map((i) => ({label: i, checked: checkedItems.includes(`personal:${i}`)}))
    );
    addGroup(
      `School-Use Items (${schoolUseGroup} — Choice of One Group)`,
      schoolUseItems.map((i) => ({label: i, checked: checkedItems.includes(`group:${schoolUseGroup}:${i}`)}))
    );
    addGroup(
      'Required Admission Documentation',
      docItems.map((i) => ({label: i, checked: checkedItems.includes(`doc:${i}`)}))
    );

    doc.save(`edutrust-ghana-${boardingMode.toLowerCase()}-checklist.pdf`);
  };

  const handleShare = async () => {
    const summary = `EduTrust Ghana ${boardingMode} Admission Checklist (${completionPct}% ready${
      selectedSchoolObj ? ` for ${selectedSchoolObj.name}` : ''
    }) — ${window.location.href}`;
    try {
      if (navigator.share) {
        await navigator.share({title: 'EduTrust Ghana Admission Checklist', text: summary, url: window.location.href});
      } else {
        await navigator.clipboard.writeText(summary);
        setShareNote('Checklist summary copied to clipboard.');
        setTimeout(() => setShareNote(''), 2500);
      }
    } catch {
      // ignore cancel
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#151515]">
            Admission Resources, Prospectuses &amp; Student Checklist
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm sm:text-base text-[#424248]">
            Prepare confidently using GES National Harmonised Prospectus guidance, published school prospectuses, and admission checklists. Progress saves automatically to your session.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={downloadChecklistPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
          >
            <FileDown className="h-4 w-4" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            Print
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3.5 py-2 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] cursor-pointer"
          >
            <Share2 className="h-4 w-4" />
            Share
          </button>
        </div>
      </div>

      {shareNote && <p className="text-xs font-semibold text-[#2B40B6]">{shareNote}</p>}

      {/* Controls & Progress */}
      <div className="rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-[#151515]">Student Status</label>
            <div className="mt-1.5 inline-flex w-full rounded-lg bg-[#E0E0E1] p-1">
              {(['Boarding', 'Day'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setBoardingMode(m);
                    persistProgress(checkedItems, m, selectedSchoolId, schoolUseGroup);
                  }}
                  className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    boardingMode === m ? 'bg-[#2B40B6] text-white shadow-sm' : 'text-[#151515] hover:bg-white/60'
                  }`}
                >
                  {m} Student
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#151515]">Target School (Optional)</label>
            <select
              value={selectedSchoolId}
              onChange={(e) => {
                const nextSchoolId = e.target.value;
                setSelectedSchoolId(nextSchoolId);
                if (nextSchoolId) {
                  const match = prospectuses.find(
                    (p) => String(p.school_id) === nextSchoolId && p.status === 'Published'
                  );
                  if (match) setSelectedProspectusId(match.id);
                } else {
                  const national = prospectuses.find((p) => !p.school_id && p.status === 'Published') || prospectuses[0];
                  if (national) setSelectedProspectusId(national.id);
                }
                persistProgress(checkedItems, boardingMode, nextSchoolId, schoolUseGroup);
              }}
              className="mt-1.5 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
            >
              <option value="">General GES National Prospectus</option>
              {schools.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#151515]">Prospectus Version</label>
            <select
              value={activeProspectus?.id ? String(activeProspectus.id) : ''}
              onChange={(e) => setSelectedProspectusId(Number(e.target.value))}
              className="mt-1.5 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
            >
              {prospectuses.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.academic_year} · {p.version_label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-medium text-[#151515]">
              <span>Checklist Readiness</span>
              <span className="font-mono font-bold text-[#2B40B6] tabular-nums">
                {completedCount}/{allChecklistIds.length} ({completionPct}%)
              </span>
            </div>
            <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#E0E0E1]">
              <div
                className="h-full bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] transition-all duration-200"
                style={{width: `${completionPct}%`}}
              />
            </div>
          </div>
        </div>

        {activeProspectus?.status === 'Archived' && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Archived Version Selected:</strong> You are viewing an older academic year prospectus ({activeProspectus.academic_year}). Always confirm the latest official school admission instructions before purchasing items.
            </span>
          </div>
        )}

        {activeProspectus && (activeProspectus.pdf_url || activeProspectus.fees_summary) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3.5 text-xs">
            <div className="space-y-1 text-[#424248]">
              {activeProspectus.fees_summary && (
                <div>
                  <strong className="text-[#151515]">Published Fee / Charges Summary: </strong>
                  {activeProspectus.fees_summary}
                </div>
              )}
              <div className="text-[#5A5A62]">
                Always confirm current fee notices directly with your school before making payments.
              </div>
            </div>
            {(() => {
              const safePdf = sanitizeExternalUrl(activeProspectus.pdf_url, false, true);
              return safePdf ? (
                <a
                  href={safePdf}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3.5 py-2 font-semibold text-white hover:bg-[#0B0B60] shrink-0"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Open Official Prospectus Document
                </a>
              ) : null;
            })()}
          </div>
        )}
      </div>

      <AdBanner placement="Admission Prospectus" onNavigateSection={onNavigateSection} />

      {activeProspectus && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Personal Boarding/Day Items */}
          <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 lg:col-span-7">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 shrink-0 text-[#2B40B6]" />
              <h3 className="font-display text-lg font-semibold text-[#151515]">
                {boardingMode} Student Personal Items
              </h3>
            </div>
            <p className="mt-1 text-xs text-[#5A5A62]">
              Published {activeProspectus.published_at} · Academic Year {activeProspectus.academic_year}
            </p>
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {personalItems.map((item) => {
                const key = `personal:${item}`;
                const checked = checkedItems.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleItem(key)}
                    className={`flex items-start gap-2.5 rounded-lg border p-3 text-left text-sm transition-colors cursor-pointer ${
                      checked
                        ? 'border-[#2B40B6]/40 bg-[#2B40B6]/8 text-[#151515]'
                        : 'border-[#E0E0E1] bg-white text-[#424248] hover:bg-[#F2F2F2]'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#2B40B6]" />
                    ) : (
                      <Square className="mt-0.5 h-4 w-4 shrink-0 text-[#5A5A62]" />
                    )}
                    <span className={checked ? 'line-through text-[#5A5A62]' : ''}>{item}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* School-Use Groups + Admission Docs + Reporting Info */}
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-semibold text-[#151515]">
                  School-Use Items (Select One Group)
                </h3>
              </div>
              <p className="mt-1 text-xs text-[#5A5A62]">
                National guidance groups items into Group 1, Group 2, or Group 3. Students are generally only required to bring their assigned/chosen group—do not purchase all three unless your school states otherwise.
              </p>

              <div className="mt-3 inline-flex w-full rounded-lg bg-[#E0E0E1] p-1">
                {(['Group 1', 'Group 2', 'Group 3'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      setSchoolUseGroup(g);
                      persistProgress(checkedItems, boardingMode, selectedSchoolId, g);
                    }}
                    className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      schoolUseGroup === g ? 'bg-[#2B40B6] text-white shadow-sm' : 'text-[#151515] hover:bg-white/60'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>

              <div className="mt-3 space-y-2">
                {schoolUseItems.map((item) => {
                  const key = `group:${schoolUseGroup}:${item}`;
                  const checked = checkedItems.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleItem(key)}
                      className={`flex w-full items-center gap-2.5 rounded-lg border p-3 text-left text-sm transition-colors cursor-pointer ${
                        checked
                          ? 'border-[#2B40B6]/40 bg-[#2B40B6]/8 text-[#151515]'
                          : 'border-[#E0E0E1] bg-white text-[#424248] hover:bg-[#F2F2F2]'
                      }`}
                    >
                      {checked ? (
                        <CheckSquare className="h-4 w-4 shrink-0 text-[#2B40B6]" />
                      ) : (
                        <Square className="h-4 w-4 shrink-0 text-[#5A5A62]" />
                      )}
                      <span className={checked ? 'line-through text-[#5A5A62]' : ''}>{item}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-[#E0E0E1] bg-white p-6">
              <h3 className="font-display text-lg font-semibold text-[#151515]">Admission Documentation</h3>
              <div className="mt-3 space-y-2">
                {docItems.map((docItem) => {
                  const key = `doc:${docItem}`;
                  const checked = checkedItems.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleItem(key)}
                      className={`flex w-full items-start gap-2.5 rounded-lg border p-3 text-left text-sm transition-colors cursor-pointer ${
                        checked
                          ? 'border-[#2B40B6]/40 bg-[#2B40B6]/8 text-[#151515]'
                          : 'border-[#E0E0E1] bg-white text-[#424248] hover:bg-[#F2F2F2]'
                      }`}
                    >
                      {checked ? (
                        <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#2B40B6]" />
                      ) : (
                        <Square className="mt-0.5 h-4 w-4 shrink-0 text-[#5A5A62]" />
                      )}
                      <span className={checked ? 'line-through text-[#5A5A62]' : ''}>{docItem}</span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 border-t border-[#E0E0E1] pt-4 text-xs leading-relaxed text-[#424248] space-y-1.5">
                <p>
                  <strong className="text-[#151515]">Reporting Window: </strong>
                  {activeProspectus.reporting_date}
                </p>
                <p>
                  <strong className="text-[#151515]">Orientation: </strong>
                  {activeProspectus.orientation_info}
                </p>
                <p>
                  <strong className="text-[#151515]">Uniforms & Rules: </strong>
                  {activeProspectus.uniform_notes} {activeProspectus.rules_notes}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admission Guidance & FAQs */}
      <section className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
        <div>
          <div className="flex items-center gap-2">
            <HelpCircle className="h-5 w-5 shrink-0 text-[#2B40B6]" />
            <h3 className="font-display text-lg font-bold text-[#151515]">
              Admission Guidance &amp; Frequently Asked Questions
            </h3>
          </div>
          <p className="mt-1 text-xs text-[#5A5A62]">
            Essential checklists and verification steps for Ghanaian families transitioning from JHS/SHS into senior secondary or tertiary institutions.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs leading-relaxed text-[#424248]">
          <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-4 space-y-1.5">
            <div className="font-semibold text-[#151515]">1. What is the Harmonised SHS Prospectus?</div>
            <p>
              GES provides a national harmonised list separated into Boarding/Day personal items plus School-Use Groups 1–3. Only bring items in your school’s assigned group unless official school admission letters specify otherwise.
            </p>
          </div>
          <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-4 space-y-1.5">
            <div className="font-semibold text-[#151515]">2. Why do some institutions show “Not officially published”?</div>
            <p>
              EduTrust Ghana never guesses tuition fees, boarding levies, or cut-off points. Where an institution has not published verified fee schedules, we state that clearly so families verify directly with the school Bursar or CSSPS portal.
            </p>
          </div>
          <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-4 space-y-1.5">
            <div className="font-semibold text-[#151515]">3. Preparing CSSPS &amp; Self-Placement Documents</div>
            <p>
              Print multiple copies of your CSSPS Placement Slip, Enrolment Form, BECE Statement of Results, Birth Certificate / Ghana Card, and NHIS card ahead of reporting day.
            </p>
          </div>
          <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-4 space-y-1.5">
            <div className="font-semibold text-[#151515]">4. Need Guidance Before Choosing a School or Programme?</div>
            <p>
              Visit our Student Guidance Hub for BECE selection checks or Career Guidance &amp; Counselling to book an educational guidance session with parent/guardian consent.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
