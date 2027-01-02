'use client';

import type { CSSProperties } from 'react';
import { pageImages } from '@/data/pageImages';
import { PageHero } from '@/components/sections/PageHero';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { Callout } from '@/components/sections/Callout';
import { unwrapList, useCmsSection } from '@/lib/cms-content';
import { sanitizeRichInlineHtml } from '@/lib/sanitize';

const fallbackHero = {
  eyebrow: 'Sustainability at ASPIREA',
  title: 'Building a resilient future through <span>responsible operations.</span>',
  body: 'We design, build and operate spaces that are resource-efficient, people-centric and environmentally responsible — creating long-term value for businesses, communities and the planet.',
  image: pageImages.sustainability,
};

const fallbackCommitment = {
  eyebrow: 'Our commitment',
  title: 'To ESG & Sustainability',
  body: 'At Aspirea, sustainability is integral to how we design, build and operate. We are committed to embedding Environmental, Social and Governance (ESG) principles across our projects, processes and partnerships to create healthier spaces, stronger communities and a lower environmental footprint.',
  image: pageImages.sustainabilityDetail,
};

const fallbackESG: { icon: string; title: string; body: string }[] = [
  { icon: '♧', title: 'Environmental', body: 'Resource efficiency, low-carbon and circular practices.' },
  { icon: '♟', title: 'Social', body: 'Safe workplaces, inclusive growth and community value.' },
  { icon: '◈', title: 'Governance', body: 'Ethical, transparent and responsible business conduct.' },
];

const fallbackPillars: { icon: string; title: string; body: string }[] = [
  { icon: '♻', title: 'Waste to Wealth', body: 'Minimising waste, maximising reuse and recycling through circular practices.' },
  { icon: '◌', title: 'Water Management', body: 'Conserving, reusing and efficiently managing water across projects.' },
  { icon: '☼', title: 'Renewable Energy & Innovation', body: 'Adopting clean energy solutions and low-impact building technologies.' },
  { icon: '♧', title: 'Social Impact and People', body: 'Creating safer workplaces and enabling inclusive, long-term growth.' },
];

const fallbackActivities: { icon: string; title: string; image: string }[] = [
  { icon: '♧', title: 'Green & Resource-Efficient Building Design', image: pageImages.interiorDesign },
  { icon: '☼', title: 'On-Site Renewable Energy Integration', image: pageImages.sustainability },
  { icon: '◌', title: 'Rainwater Harvesting & Water Reuse', image: pageImages.sustainabilityDetail },
  { icon: '♟', title: 'Community Greening Initiatives', image: pageImages.careers },
];

const fallbackCallout = {
  eyebrow: 'Towards a sustainable tomorrow',
  title: 'Partner with us for high-performance, sustainable and future-ready spaces.',
  body: 'From low-impact materials to responsible site practices, sustainability is designed into every stage of delivery.',
  actionLabel: 'Build sustainably',
  actionHref: '/contact',
};

export function SustainabilityClient() {
  const hero = useCmsSection('corporate/sustainability', 'hero', fallbackHero);
  const commitment = useCmsSection('corporate/sustainability', 'commitment', fallbackCommitment);
  const esgRaw = useCmsSection<unknown>('corporate/sustainability', 'esg', { items: fallbackESG });
  const pillarsRaw = useCmsSection<unknown>('corporate/sustainability', 'pillars', { items: fallbackPillars });
  const activitiesRaw = useCmsSection<unknown>('corporate/sustainability', 'activities', { items: fallbackActivities });
  const callout = useCmsSection('corporate/sustainability', 'callout', fallbackCallout);

  const esg = unwrapList(esgRaw, 'items', fallbackESG);
  const pillars = unwrapList(pillarsRaw, 'items', fallbackPillars);
  const activities = unwrapList(activitiesRaw, 'items', fallbackActivities);

  return (
    <>
      <PageHero
        eyebrow={hero.eyebrow}
        title={hero.title}
        body={hero.body}
        image={hero.image}
      />
      <section className="page-section split-section">
        <div className="photo-frame" style={{ '--photo': `url("${commitment.image || pageImages.sustainabilityDetail}")` } as CSSProperties} role="img" aria-label={commitment.title} />
        <div>
          <p className="eyebrow">{commitment.eyebrow}</p>
          <h2 dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(commitment.title) }} />
          <p>{commitment.body}</p>
          <div className="esg-trio">
            {esg.map((item) => (
              <div key={item.title}>
                <span className="esg-icon" aria-hidden="true">{item.icon}</span>
                <b>{item.title}</b>
                <p>{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="tint-band">
        <div className="page-section">
          <SectionHeading
            eyebrow="Our key strategic pillars"
            title="Driving sustainable impact across our operations and projects."
            body="A focused and measurable approach to reduce environmental impact, enhance resource efficiency and create positive social value across the built environment."
          />
          <div className="info-grid cols-4">
            {pillars.map((pillar) => (
              <article className="info-card" key={pillar.title}>
                <span className="icon" aria-hidden="true">{pillar.icon}</span>
                <h3>{pillar.title}</h3>
                <p>{pillar.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="page-section">
        <SectionHeading
          eyebrow="Our activities"
          title="Some of our activities at a glance."
          body="Practical initiatives that put sustainability into action across our projects and communities."
        />
        <div className="activity-grid">
          {activities.map((activity) => (
            <article key={activity.title} className="activity-card">
              <div className="activity-image" style={{ backgroundImage: `url("${activity.image}")` } as CSSProperties} role="img" aria-label={activity.title} />
              <div className="activity-caption"><span aria-hidden="true">{activity.icon}</span><p>{activity.title}</p></div>
            </article>
          ))}
        </div>
      </section>
      <Callout
        eyebrow={callout.eyebrow}
        title={callout.title}
        body={callout.body}
        actionLabel={callout.actionLabel}
        actionHref={callout.actionHref}
      />
    </>
  );
}
