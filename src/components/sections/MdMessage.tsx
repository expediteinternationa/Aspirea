'use client';

import type { CSSProperties } from 'react';
import { resolveCmsAsset, useCmsSection } from '@/lib/cms-content';
import { sanitizeRichInlineHtml } from '@/lib/sanitize';
import type { MdMessage as MdMessageType } from '@/types';

const fallback: MdMessageType = {
  eyebrow: 'MD Message',
  title: 'Building with Integrity',
  body: 'At Aspirea, ethics is the foundation of our business. We believe that lasting value is created through honesty, transparency, fairness and respect — for our people, partners, clients and the communities we work in.\n\nOur Code of Conduct and related policies guide our decisions and actions, helping us build a responsible, inclusive and trusted organisation.',
  quoteText: '“We are committed to conducting our business with the highest standards of integrity, compliance and professional ethics.”',
  signature: 'Soumit Kumar Dey',
  role: 'Managing Director & Founder',
  image: '/images/ethics/md-soumit.jpg',
};

export function MdMessage() {
  const data = useCmsSection<MdMessageType>('corporate/ethics', 'md-message', fallback);
  const photo = resolveCmsAsset(data.image || fallback.image);
  const paragraphs = String(data.body ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const quote = data.quoteText?.trim() || fallback.quoteText;
  const role = data.role?.trim() || fallback.role;

  return (
    <section className="page-section ethics-md">
      <div className="md-showcase">
        <div className="md-portrait" style={{ '--photo': `url("${photo}")` } as CSSProperties} role="img" aria-label={data.signature || 'Managing Director'} />

        <div className="md-copy">
          <p className="eyebrow">{data.eyebrow}</p>
          <h2 dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(data.title) }} />
          {paragraphs.map((p, idx) => (
            <p key={idx}>{p}</p>
          ))}
          {data.video && (
            <div className="quote-video" style={{ marginTop: 14 }}>
              <video controls preload="metadata" poster={photo} aria-label="Managing director message">
                <source src={resolveCmsAsset(data.video)} type="video/mp4" />
              </video>
            </div>
          )}
        </div>

        <aside className="md-quote-col">
          <div className="md-quote-mark" aria-hidden="true">“</div>
          <blockquote>{quote}</blockquote>
          <span className="md-quote-rule" aria-hidden="true" />
          <b className="md-sign-name">{data.signature || fallback.signature}</b>
          <span className="md-sign-role">{role}</span>
        </aside>
      </div>
    </section>
  );
}
