'use client';

import type { CSSProperties } from 'react';
import { resolveCmsAsset, useCmsSection } from '@/lib/cms-content';
import { sanitizeRichInlineHtml } from '@/lib/sanitize';
import type { EthicsHero as EthicsHeroType } from '@/types';

const fallback: EthicsHeroType = {
  eyebrow: 'Ethics at ASPIREA',
  title: 'A Culture of <span>Integrity, Responsibility and Trust.</span>',
  body: 'We are committed to the highest standards of ethical conduct in everything we do.',
  image: '/images/ethics/ethics-hero.jpg',
};

export function EthicsHero() {
  const data = useCmsSection<EthicsHeroType>('corporate/ethics', 'hero', fallback);
  const bg = resolveCmsAsset(data.image || fallback.image);
  return (
    <section className="ethics-hero" style={{ '--hero-image': `url("${bg}")` } as CSSProperties}>
      <div className="hero-content">
        <p className="eyebrow">{data.eyebrow}</p>
        <h1 dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(data.title) }} />
        <p className="hero-copy">{data.body}</p>
      </div>
    </section>
  );
}
