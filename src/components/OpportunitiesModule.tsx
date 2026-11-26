import React, {useCallback, useEffect, useState} from 'react';
import {CalendarClock, ExternalLink, Search, Trophy} from 'lucide-react';
import {OPPORTUNITY_TYPES, type OpportunityRecord} from '../types';
import {sanitizeExternalUrl} from '../utils/url';
import {AdBanner} from './AdBanner';

interface OpportunitiesModuleProps {
  onNavigateSection?: (section: string) => void;
}

export const OpportunitiesModule: React.FC<OpportunitiesModuleProps> = ({onNavigateSection}) => {
  const [opportunities, setOpportunities] = useState<OpportunityRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [includeExpired, setIncludeExpired] = useState(true);

  const loadOpportunities = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'All') params.set('opportunity_type', typeFilter);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      params.set('include_expired', includeExpired ? 'true' : 'false');
      const res = await fetch(`/api/public/opportunities?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setOpportunities(d.opportunities || []);
      }
    } catch {
      // keep existing state when offline
    } finally {
      setLoading(false);
    }
  }, [typeFilter, searchQuery, includeExpired]);

  useEffect(() => {
    const t = setTimeout(loadOpportunities, 200);
    return () => clearTimeout(t);
  }, [loadOpportunities]);

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-[#E0E0E1] bg-white p-6 space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2B40B6]">
            Scholarships, Bursaries &amp; Student Opportunities
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#151515]">
            Verified Educational Scholarships, Internships &amp; Events
          </h1>
          <p className="mt-1.5 max-w-3xl text-sm text-[#424248]">
            EduTrust Ghana publishes only verified scholarship, bursary, competition, internship, and workshop notices submitted or confirmed by administrators—never fabricated or speculative schemes. Expired deadlines are flagged automatically.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 items-center">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#5A5A62]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search scholarship title, provider, eligibility..."
              className="w-full rounded-lg border border-[#E0E0E1] bg-white py-2 pl-9 pr-3 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by opportunity type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="md:col-span-4 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none"
          >
            <option value="All">All 10 Opportunity Types</option>
            {OPPORTUNITY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <label className="md:col-span-3 inline-flex items-center gap-2 text-xs font-medium text-[#151515] cursor-pointer">
            <input
              type="checkbox"
              checked={includeExpired}
              onChange={(e) => setIncludeExpired(e.target.checked)}
            />
            Show Expired Deadlines
          </label>
        </div>
      </div>

      <AdBanner placement="Career Guidance" onNavigateSection={onNavigateSection} />

      {loading ? (
        <div className="rounded-xl border border-[#E0E0E1] bg-white p-8 text-center text-sm text-[#5A5A62]">
          Checking published scholarships and opportunities...
        </div>
      ) : opportunities.length === 0 ? (
        <div className="rounded-xl border border-[#E0E0E1] bg-white p-8 space-y-4">
          <div className="flex flex-col sm:flex-row items-center gap-3.5 text-center sm:text-left">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2B40B6]/15 bg-[#2B40B6]/10 text-[#2B40B6]">
              <Trophy className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-lg font-bold text-[#151515]">
                No Active Opportunities Currently Listed
              </h2>
              <p className="mt-1 text-sm text-[#424248]">
                No verified scholarships, bursaries, or events matching your filter have been published by an administrator yet. EduTrust Ghana strictly avoids inventing unverified or fictional scholarships.
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-4 text-xs leading-relaxed text-[#424248] space-y-1.5">
            <strong className="text-[#151515]">Guidance on Official Scholarship Verification in Ghana:</strong>
            <p>
              · Check official announcements directly from the Ghana Scholarships Secretariat, GETFund, GNPC Foundation, or Mastercard Foundation Scholars partner universities.
            </p>
            <p>
              · Never pay third-party application fees or “processing fees” for legitimate educational scholarships without verifying directly with the awarding body.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {opportunities.map((opp) => {
            const safeLink = sanitizeExternalUrl(opp.official_link);
            return (
              <article
                key={opp.id}
                className={`rounded-xl border p-6 space-y-4 ${
                  opp.is_expired
                    ? 'border-[#E0E0E1] bg-white/80 opacity-85'
                    : 'border-[#E0E0E1] bg-white hover:border-[#2B40B6]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#2B40B6]">
                      {opp.opportunity_type} · {opp.provider}
                    </div>
                    <h2 className="mt-1 font-display text-xl font-bold text-[#151515]">{opp.title}</h2>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
                    {opp.is_expired ? (
                      <span className="rounded border border-red-200 bg-red-50 px-2.5 py-1 font-semibold text-red-800">
                        Expired
                      </span>
                    ) : (
                      <span className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                        {opp.verification_status}
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-[#424248]">{opp.description}</p>

                <div className="grid grid-cols-1 gap-2 rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3.5 text-xs text-[#424248]">
                  <div className="inline-flex items-center gap-1.5 font-medium text-[#151515]">
                    <CalendarClock className="h-3.5 w-3.5 text-[#2B40B6]" />
                    <span>
                      Deadline: {opp.deadline ? opp.deadline : 'Rolling / Not officially specified'}
                      {opp.is_expired ? ' (Closed / Expired)' : ''}
                    </span>
                  </div>
                  {opp.eligibility && (
                    <div>
                      <strong className="text-[#151515]">Eligibility: </strong>
                      {opp.eligibility}
                    </div>
                  )}
                  {opp.requirements && (
                    <div>
                      <strong className="text-[#151515]">Requirements: </strong>
                      {opp.requirements}
                    </div>
                  )}
                  {opp.application_instructions && (
                    <div>
                      <strong className="text-[#151515]">How to Apply: </strong>
                      {opp.application_instructions}
                    </div>
                  )}
                  {opp.source_of_info && (
                    <div>
                      <strong className="text-[#151515]">Source: </strong>
                      {opp.source_of_info}
                    </div>
                  )}
                </div>

                {safeLink && (
                  <a
                    href={safeLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B40B6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B0B60]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Official Application / Details
                  </a>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
