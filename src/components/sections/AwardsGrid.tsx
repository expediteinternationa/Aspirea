'use client';

import { resolveCmsAsset, unwrapList, useCmsSection } from '@/lib/cms-content';
import type { AwardItem } from '@/types';

const fallback: AwardItem[] = [
  { image: '/images/awards/trophy-1.jpg', title: 'Best Interior Design Firm — Residential', org: 'Times Property Awards', year: '2024' },
  { image: '/images/awards/trophy-2.jpg', title: 'Excellence in Construction — Commercial', org: 'Economic Times Awards', year: '2023' },
  { image: '/images/awards/trophy-3.jpg', title: 'Emerging EPC Company of the Year', org: 'Indian Infrastructure Awards', year: '2022' },
  { image: '/images/awards/trophy-2.jpg', title: 'Design Innovation — Workspace', org: 'Architecture + Design Awards', year: '2021' },
];

export function AwardsGrid() {
  const raw = useCmsSection<unknown>('corporate/awards', 'awards', { awards: fallback });
  const awards = unwrapList<AwardItem>(raw, 'awards', fallback);
  return (
    <section className="tint-band ethics-awards">
      <div className="page-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">02. Awards &amp; Recognition</p>
            <h2>Recognising excellence.</h2>
          </div>
        </div>
        <div className="ca-awards-grid">
          {awards.map((award) => {
            const imgSrc = resolveCmsAsset(award.image);
            return (
              <article className="ca-award-card" key={award.title}>
                <div className="ca-award-image ca-award-image-full" style={{ backgroundImage: `url("${imgSrc}")` }} role="img" aria-label={award.title} />
                <div className="ca-award-body">
                  <h3>{award.title}</h3>
                  <p>{award.org}</p>
                  <strong>{award.year}</strong>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
