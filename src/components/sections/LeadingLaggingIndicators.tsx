'use client';

import type { CSSProperties } from 'react';
import { resolveCmsAsset, unwrapList, useCmsSection } from '@/lib/cms-content';
import type { LeadingLaggingItem } from '@/types';

type DimensionsSectionContent = {
  heading?: string;
  subheading?: string;
  items?: LeadingLaggingItem[];
};

const DEFAULT_HEADING = 'Two Dimensions. One Safety Commitment.';
const DEFAULT_SUBHEADING =
  'Our safety approach combines proactive prevention with transparent performance monitoring to drive a safer and healthier workplace.';

const fallbackItems: LeadingLaggingItem[] = [
  {
    icon: 'shield-check',
    title: 'Prevention',
    body: 'Training, inspections, hazard identification and preventive actions.',
    image: '/images/safety/prevention.jpg',
  },
  {
    icon: 'bar-chart',
    title: 'Performance',
    body: 'Incident records, injury frequency, lost workdays and outcomes.',
    image: '/images/safety/performance.jpg',
  },
];

function DimensionIcon({ icon, index, title }: { icon?: string; index: number; title: string }) {
  const key = (icon ?? '').toLowerCase();
  const isPerformance =
    key === 'bar-chart' ||
    key === 'chart' ||
    key === 'lagging' ||
    title.toLowerCase().includes('performance') ||
    title.toLowerCase().includes('lagging') ||
    (key !== 'shield-check' && index === 1);

  if (isPerformance) {
    return (
      <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="4" y="16" width="4.5" height="10" rx="1" />
        <rect x="13.5" y="7" width="4.5" height="19" rx="1" />
        <rect x="23" y="12" width="4.5" height="14" rx="1" />
        <path d="M9 9.5h2M21 6.5h2" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 4 6 8.5v7.3c0 6.1 4.2 10.6 10 12.2 5.8-1.6 10-6.1 10-12.2V8.5L16 4z" />
      <path d="m11.5 16 3.2 3.2 5.8-6.4" />
    </svg>
  );
}

export function LeadingLaggingIndicators() {
  const raw = useCmsSection<DimensionsSectionContent>('corporate/safety-performance', 'leading-lagging', {
    heading: DEFAULT_HEADING,
    subheading: DEFAULT_SUBHEADING,
    items: fallbackItems,
  });

  const heading = (typeof raw === 'object' && raw && !Array.isArray(raw) && raw.heading) || DEFAULT_HEADING;
  const subheading = (typeof raw === 'object' && raw && !Array.isArray(raw) && raw.subheading) || DEFAULT_SUBHEADING;
  const items = unwrapList<LeadingLaggingItem>(raw, 'items', fallbackItems);

  return (
    <section className="page-section safety-dimensions-section">
      <div className="safety-dim-head">
        <h2>
          <span className="safety-dim-num">02.</span> {heading}
        </h2>
        <p className="safety-dim-sub">{subheading}</p>
      </div>

      <div className="safety-dim-grid">
        {items.map((item, idx) => {
          const fallbackImg = fallbackItems[idx]?.image ?? '/images/safety/prevention.jpg';
          const imgUrl = resolveCmsAsset(item.image || fallbackImg);
          return (
            <article className="safety-dim-card" key={`${item.title}-${idx}`}>
              <div
                className="safety-dim-photo"
                style={{ '--photo': `url("${imgUrl}")` } as CSSProperties}
                role="img"
                aria-label={item.title}
              />
              <div className="safety-dim-panel">
                <span className="safety-dim-icon">
                  <DimensionIcon icon={item.icon} index={idx} title={item.title} />
                </span>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
