import React, {useCallback, useEffect, useState} from 'react';
import {BookOpen, ExternalLink, FileDown, Search, ShieldCheck, X} from 'lucide-react';
import {LEARNING_CATEGORIES, type LearningResource} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {AdBanner} from './AdBanner';

interface LearningCentreModuleProps {
  onNavigateSection?: (section: string) => void;
}

export const LearningCentreModule: React.FC<LearningCentreModuleProps> = ({onNavigateSection}) => {
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [activeResource, setActiveResource] = useState<LearningResource | null>(null);

  const loadResources = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (categoryFilter !== 'All') params.set('category', categoryFilter);
      if (typeFilter !== 'All') params.set('resource_type', typeFilter);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      const res = await fetch(`/api/public/learning-resources?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setResources(d.resources || []);
      }
    } catch {
      // keep offline cache if available
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, typeFilter, searchQuery]);

  useEffect(() => {
    const t = setTimeout(loadResources, 200);
    return () => clearTimeout(t);
  }, [loadResources]);

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
            EduTrust Ghana Open Learning Centre
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#151515]">
            Study Notes, Past Questions, STEM &amp; Examination Preparation
          </h1>
          <p className="mt-1.5 max-w-3xl text-sm text-[#424248]">
            Original study summaries, exam-readiness checklists, and authorised open educational resources across all 11 learning categories—published with verified copyright attribution under Ghana’s Copyright Act, 2005 (Act 690).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#5A5A62]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search study topic, subject (Maths, Physics, ICT)..."
              className="w-full rounded-lg border border-[#E0E0E1] bg-white py-2 pl-9 pr-3 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by learning category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="md:col-span-4 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
          >
            <option value="All">All 11 Learning Categories</option>
            {LEARNING_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by resource format"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="md:col-span-3 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
          >
            <option value="All">All Formats</option>
            <option value="Article">Study Notes &amp; Articles</option>
            <option value="PDF">Downloadable PDF</option>
            <option value="Video Link">Educational Videos</option>
            <option value="External Resource">External Resources</option>
          </select>
        </div>
      </div>

      <AdBanner placement="Programme Guide" onNavigateSection={onNavigateSection} />

      {loading ? (
        <div className="rounded-xl border border-[#E0E0E1] bg-white p-8 text-center text-sm text-[#5A5A62]">
          Loading Learning Centre materials...
        </div>
      ) : resources.length === 0 ? (
        <div className="rounded-xl border border-[#E0E0E1] bg-white p-8 text-center space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#151515]">No Matching Resources Found</h2>
          <p className="text-sm text-[#424248]">
            Try clearing your search or selecting another Learning Centre category.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {resources.map((r) => {
            const safePdf = sanitizeExternalUrl(r.file_url, false, true);
            const safeExt = sanitizeExternalUrl(r.external_url);
            return (
              <article
                key={r.id}
                className="flex flex-col justify-between rounded-xl border border-[#E0E0E1] bg-white p-5 space-y-4 hover:border-[#2B40B6] transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#2B40B6]">{r.category}</span>
                    <span className="rounded border border-[#E0E0E1] bg-[#F2F2F2] px-2 py-0.5 font-mono text-[11px] text-[#424248]">
                      {r.resource_type}
                    </span>
                  </div>
                  <h2 className="font-display text-lg font-bold text-[#151515] leading-snug">{r.title}</h2>
                  {(r.subject || r.level_tag) && (
                    <div className="text-xs text-[#5A5A62]">
                      {[r.subject, r.level_tag].filter(Boolean).join(' · ')}
                    </div>
                  )}
                  <p className="text-sm leading-relaxed text-[#424248]">{r.summary}</p>
                </div>

                <div className="space-y-3 border-t border-[#E0E0E1] pt-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-[#5A5A62]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                    <span className="truncate" title={r.copyright_owner}>
                      Rights: {r.copyright_owner}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {r.content_body && (
                      <button
                        type="button"
                        onClick={() => setActiveResource(r)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B0B60] cursor-pointer"
                      >
                        <BookOpen className="h-3.5 w-3.5" /> Read Guide
                      </button>
                    )}
                    {safePdf && (
                      <a
                        href={safePdf}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] px-3 py-1.5 text-xs font-semibold text-[#151515] hover:border-[#2B40B6]"
                      >
                        <FileDown className="h-3.5 w-3.5 text-[#2B40B6]" /> Open File
                      </a>
                    )}
                    {safeExt && (
                      <a
                        href={safeExt}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0E0E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#2B40B6] hover:bg-[#F2F2F2]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Visit Link
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* READER MODAL */}
      {activeResource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0B60]/65 p-4"
          onClick={() => setActiveResource(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#E0E0E1] bg-white p-6 shadow-xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E0E0E1] pb-4">
              <div>
                <div className="text-xs font-semibold text-[#2B40B6]">
                  {activeResource.category} · {activeResource.level_tag}
                </div>
                <h2 className="mt-1 font-display text-2xl font-bold text-[#151515]">
                  {activeResource.title}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close resource reader"
                onClick={() => setActiveResource(null)}
                className="rounded-lg border border-[#E0E0E1] p-1.5 text-[#5A5A62] hover:bg-[#F2F2F2] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3.5 text-sm text-[#151515]">
              {activeResource.summary}
            </div>

            <div className="space-y-3 text-sm leading-relaxed text-[#424248]">
              {activeResource.content_body.split('\n').map((para, i) =>
                para.trim() ? <p key={i}>{para}</p> : null
              )}
            </div>

            <div className="border-t border-[#E0E0E1] pt-4 text-xs text-[#5A5A62] space-y-1">
              <div>
                <strong className="text-[#151515]">Copyright Holder:</strong> {activeResource.copyright_owner}
              </div>
              {activeResource.source_attribution && (
                <div>
                  <strong className="text-[#151515]">Attribution &amp; Source:</strong>{' '}
                  {activeResource.source_attribution}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
