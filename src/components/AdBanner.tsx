import React, {useEffect, useRef, useState} from 'react';
import {Building2, ExternalLink} from 'lucide-react';
import type {PublicAd} from '../types';
import {sanitizeExternalUrl} from '../utils/url';

export type AdPlacement =
  | 'Dashboard'
  | 'School Directory'
  | 'Learning Centre'
  | 'Scholarships & Opportunities'
  | 'Career Guidance'
  | 'Admission Prospectus'
  | 'BECE & WASSCE Support'
  | 'Programme Guide'
  | 'STEM'
  | 'TVET'
  | 'Footer';

interface AdBannerProps {
  placement: AdPlacement;
  onNavigateSection?: (section: string) => void;
  className?: string;
}

// Track impressions once per ad/placement per page load so React StrictMode
// remounts or in-tab re-renders do not inflate view counts.
const recordedImpressionsInPageLoad = new Set<string>();

function postAdEvent(adId: number, eventType: 'impression' | 'click', placement: string) {
  fetch(`/api/public/ads/${adId}/event`, {
    method: 'POST',
    keepalive: true,
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({event_type: eventType, placement}),
  }).catch(() => {});
}

interface AdCardProps {
  ad: PublicAd;
  placement: AdPlacement;
  safeDestUrl: string | null;
  compactLayout: boolean;
}

const AdCard: React.FC<AdCardProps> = ({ad, placement, safeDestUrl, compactLayout}) => {
  const [imgError, setImgError] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const lastClickAtRef = useRef<number>(0);
  const safeBannerUrl = sanitizeExternalUrl(ad.banner_url, false, true);
  const hasBanner = Boolean(safeBannerUrl && !imgError);

  useEffect(() => {
    const impressionKey = `${placement}:${ad.id}`;
    if (recordedImpressionsInPageLoad.has(impressionKey)) return;

    const recordOnce = () => {
      if (recordedImpressionsInPageLoad.has(impressionKey)) return;
      recordedImpressionsInPageLoad.add(impressionKey);
      postAdEvent(ad.id, 'impression', placement);
    };

    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      recordOnce();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            recordOnce();
            observer.disconnect();
            break;
          }
        }
      },
      {threshold: 0.25}
    );
    observer.observe(node);

    return () => {
      observer.disconnect();
    };
  }, [ad.id, placement]);

  const handleAdClick = () => {
    const now = Date.now();
    if (now - lastClickAtRef.current >= 500) {
      lastClickAtRef.current = now;
      postAdEvent(ad.id, 'click', placement);
    }
  };

  const cardInner = (
    <div
      className={`flex flex-col gap-4 ${
        compactLayout ? 'sm:flex-row sm:items-center' : 'md:flex-row md:items-center md:justify-between'
      }`}
    >
      <div
        className={`flex min-w-0 flex-1 flex-col gap-3.5 ${
          hasBanner ? 'sm:flex-row sm:items-center' : ''
        }`}
      >
        {hasBanner && safeBannerUrl && (
          <div className="w-full shrink-0 overflow-hidden rounded-lg border border-[#E0E0E1] bg-[#F8F9FC] sm:w-44 md:w-52">
            <img
              src={safeBannerUrl}
              alt={`${ad.advertiser_name} campaign banner`}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className={`h-36 w-full object-cover sm:h-28 ${
                safeDestUrl ? 'transition-transform duration-300 group-hover:scale-[1.02]' : ''
              }`}
            />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A5A62]">
            <span className="inline-flex items-center rounded border border-[#2B40B6]/25 bg-[#2B40B6]/5 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0B0B60]">
              Sponsored Advertisement
            </span>
            <span className="font-medium text-[#424248]">{ad.advertiser_name}</span>
            <span aria-hidden="true">·</span>
            <span>{ad.format}</span>
            {ad.school_name && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-[#0B0B60]">
                  <Building2 className="h-3 w-3 shrink-0 text-[#2B40B6]" />
                  <span>{ad.school_name}</span>
                </span>
              </>
            )}
          </div>

          <h4
            className={`mt-2 font-display text-base font-bold leading-snug text-[#151515] ${
              safeDestUrl ? 'group-hover:text-[#0B0B60]' : ''
            }`}
          >
            {ad.title}
          </h4>
          <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[#424248]">{ad.description}</p>
        </div>
      </div>

      {safeDestUrl && (
        <div className="shrink-0 self-start sm:self-center">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-4 py-2 text-xs font-semibold text-[#2B40B6] transition-colors group-hover:bg-[#2B40B6] group-hover:text-white whitespace-nowrap shrink-0">
            <span>Visit Website</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          </span>
        </div>
      )}
    </div>
  );

  const baseClassName = `rounded-xl border bg-white p-4 sm:p-5 ${
    !hasBanner ? 'border-[#2B40B6]/25' : 'border-slate-200'
  }`;

  return (
    <div ref={cardRef} className="h-full">
      {safeDestUrl ? (
        <a
          href={safeDestUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleAdClick}
          aria-label={`Sponsored Advertisement: ${ad.title} by ${ad.advertiser_name}`}
          className={`group flex h-full flex-col justify-between transition-all hover:border-[#2B40B6] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/40 ${baseClassName}`}
        >
          {cardInner}
        </a>
      ) : (
        <div
          aria-label={`Sponsored Advertisement: ${ad.title} by ${ad.advertiser_name}`}
          className={`flex h-full flex-col justify-between ${baseClassName}`}
        >
          {cardInner}
        </div>
      )}
    </div>
  );
};

export const AdBanner: React.FC<AdBannerProps> = ({placement, className = ''}) => {
  const [ads, setAds] = useState<Array<{ad: PublicAd; safeDestUrl: string | null}>>([]);

  useEffect(() => {
    let active = true;
    fetch(`/api/public/ads?placement=${encodeURIComponent(placement)}`, {cache: 'no-store'})
      .then((r) => (r.ok ? r.json() : {ads: []}))
      .then((data) => {
        if (!active) return;
        const list: PublicAd[] = Array.isArray(data.ads) ? data.ads : [];
        const sanitized = list.map((ad) => ({
          ad,
          safeDestUrl: sanitizeExternalUrl(ad.destination_url, false),
        }));
        setAds(sanitized);
      })
      .catch(() => {
        if (active) setAds([]);
      });
    return () => {
      active = false;
    };
  }, [placement]);

  if (ads.length === 0) return null;

  return (
    <aside
      aria-label={`Sponsored advertisements for ${placement}`}
      className={`no-print grid gap-4 ${ads.length > 1 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'} ${className}`.trim()}
    >
      {ads.map(({ad, safeDestUrl}) => (
        <AdCard
          key={ad.id}
          ad={ad}
          placement={placement}
          safeDestUrl={safeDestUrl}
          compactLayout={ads.length > 1}
        />
      ))}
    </aside>
  );
};
