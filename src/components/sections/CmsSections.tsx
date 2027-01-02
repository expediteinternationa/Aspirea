'use client';

import { PageHero } from '@/components/sections/PageHero';
import { Callout } from '@/components/sections/Callout';
import { unwrapList, useCmsSection } from '@/lib/cms-content';

export type HeroContent = {
  eyebrow: string;
  title: string;
  body: string;
  image: string;
};

export type CalloutContent = {
  eyebrow: string;
  title: string;
  body: string;
  actionLabel: string;
  actionHref: string;
};

export type InfoItemContent = {
  icon: string;
  title: string;
  body: string;
};

export function CmsPageHero({
  pageSlug,
  sectionKey = 'hero',
  fallback,
  className,
}: {
  pageSlug: string;
  sectionKey?: string;
  fallback: HeroContent;
  className?: string;
}) {
  const hero = useCmsSection<HeroContent>(pageSlug, sectionKey, fallback);
  return <PageHero eyebrow={hero.eyebrow} title={hero.title} body={hero.body} image={hero.image} className={className} />;
}

export function CmsCallout({
  pageSlug,
  sectionKey = 'callout',
  fallback,
}: {
  pageSlug: string;
  sectionKey?: string;
  fallback: CalloutContent;
}) {
  const callout = useCmsSection<CalloutContent>(pageSlug, sectionKey, fallback);
  return (
    <Callout
      eyebrow={callout.eyebrow}
      title={callout.title}
      body={callout.body}
      actionLabel={callout.actionLabel}
      actionHref={callout.actionHref}
    />
  );
}

export function CmsInfoGrid({
  pageSlug,
  sectionKey,
  fallback,
}: {
  pageSlug: string;
  sectionKey: string;
  fallback: InfoItemContent[];
}) {
  const raw = useCmsSection<unknown>(pageSlug, sectionKey, { items: fallback });
  const items = unwrapList<InfoItemContent>(raw, 'items', fallback);
  return (
    <div className="info-grid">
      {items.map((item) => (
        <article className="info-card" key={item.title}>
          <span className="icon" aria-hidden="true">{item.icon}</span>
          <h3>{item.title}</h3>
          <p>{item.body}</p>
        </article>
      ))}
    </div>
  );
}
