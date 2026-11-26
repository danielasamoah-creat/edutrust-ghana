import React, {useEffect, useRef, useState} from 'react';
import {ExternalLink} from 'lucide-react';
import type {PublicAd} from '../types';
import {sanitizeExternalUrl} from '../utils/url';

interface AdBannerProps {
  placement:
    | 'Dashboard'
    | 'School Directory'
    | 'Programme Guide'
    | 'STEM'
    | 'TVET'
    | 'Admission Prospectus'
    | 'Career Guidance'
    | 'Footer';
  onNavigateSection?: (section: string) => void;
}

export const AdBanner: React.FC<AdBannerProps> = ({placement, onNavigateSection}) => {
  const [ads, setAds] = useState<PublicAd[]>([]);
  const trackedRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    let active = true;
    fetch(`/api/public/ads?placement=${encodeURIComponent(placement)}`)
      .then((r) => (r.ok ? r.json() : {ads: []}))
      .then((data) => {
        if (!active) return;
        const list: PublicAd[] = Array.isArray(data.ads) ? data.ads : [];
        setAds(list);
        for (const ad of list) {
          if (!trackedRef.current.has(ad.id)) {
            trackedRef.current.add(ad.id);
            fetch(`/api/public/ads/${ad.id}/event`, {
              method: 'POST',
              headers: {'Content-Type': 'application/json'},
              body: JSON.stringify({event_type: 'impression', placement}),
            }).catch(() => {});
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [placement]);

  if (ads.length === 0) return null;

  const ad = ads[0];
  const safeDestUrl = sanitizeExternalUrl(ad.destination_url, true);
  const safeBannerUrl = sanitizeExternalUrl(ad.banner_url, false, true);

  const handleAdClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    fetch(`/api/public/ads/${ad.id}/event`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({event_type: 'click', placement}),
    }).catch(() => {});

    if (safeDestUrl && safeDestUrl.startsWith('#') && onNavigateSection) {
      e.preventDefault();
      onNavigateSection(safeDestUrl.replace('#', ''));
    }
  };

  return (
    <aside
      aria-label="Sponsored educational promotion"
      className="no-print rounded-xl border border-[#E0E0E1] bg-white p-4 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {safeBannerUrl && (
            <img
              src={safeBannerUrl}
              alt={`${ad.advertiser_name} campaign banner`}
              className="h-16 w-24 shrink-0 rounded-lg border border-[#E0E0E1] object-cover bg-[#F2F2F2]"
            />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A5A62]">
              <span className="font-semibold uppercase tracking-wider text-[#2B40B6]">Sponsored</span>
              <span aria-hidden="true">·</span>
              <span>{ad.format}</span>
              <span aria-hidden="true">·</span>
              <span>{ad.advertiser_name}</span>
            </div>
            <h4 className="mt-1 font-display text-base font-semibold text-[#151515]">{ad.title}</h4>
            <p className="mt-1 text-sm text-[#424248] line-clamp-2">{ad.description}</p>
          </div>
        </div>
        {safeDestUrl && (
          <div className="shrink-0">
            <a
              href={safeDestUrl}
              target={safeDestUrl.startsWith('#') ? undefined : '_blank'}
              rel={safeDestUrl.startsWith('#') ? undefined : 'noopener noreferrer'}
              onClick={handleAdClick}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B40B6] bg-white px-4 py-2 text-xs font-semibold text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Learn More
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}
      </div>
    </aside>
  );
};
