'use client';

import Link from 'next/link';
import type { CSSProperties } from 'react';
import { resolveCmsAsset, useCmsSection } from '@/lib/cms-content';
import { sanitizeHref, sanitizeRichInlineHtml } from '@/lib/sanitize';
import type { EthicsCallout as EthicsCalloutType, EthicsHelpline } from '@/types';

const fallbackHelpline: EthicsHelpline = {
  eyebrow: 'Ethics Helpline',
  title: 'Report a Concern',
  body: 'A confidential and secure channel to report ethical concerns, policy violations or misconduct.',
  phoneLabel: 'Ethics Helpline',
  phone: '+91 1800 309 7770',
  email: 'ethics@aspirea.in',
  image: '/images/ethics/ethics-hero.jpg',
};

const fallbackCallout: EthicsCalloutType = {
  eyebrow: 'Build Responsibly',
  title: 'Ethics drives sustainable growth.',
  body: 'Together, we build a transparent, respectful and future-ready organisation.',
  actionLabel: 'Learn more about our ethics',
  actionHref: '/contact',
  image: '/images/ethics/ethics-hero.jpg',
};

export function EthicsCallout() {
  const helpline = useCmsSection<EthicsHelpline>('corporate/ethics', 'helpline', fallbackHelpline);
  const callout = useCmsSection<EthicsCalloutType>('corporate/ethics', 'callout', fallbackCallout);

  const helplinePhoto = resolveCmsAsset(helpline.image || fallbackHelpline.image);
  const calloutPhoto = resolveCmsAsset(callout.image || fallbackCallout.image);
  const telHref = sanitizeHref(`tel:${(helpline.phone || fallbackHelpline.phone).replace(/[^+\d]/g, '')}`, 'tel:+9118003097770');
  const emailSafe = (helpline.email || fallbackHelpline.email).replace(/[\s<>"]/g, '');
  const mailHref = sanitizeHref(`mailto:${emailSafe}`, 'mailto:ethics@aspirea.in');
  const safeCalloutHref = sanitizeHref(callout.actionHref, '/contact');

  return (
    <div className="ethics-bottom-stack">
      <section className="page-section ethics-helpline-wrap">
        <div className="ethics-helpline-banner">
          <div className="ethics-angled-photo" style={{ '--photo': `url("${helplinePhoto}")` } as CSSProperties} aria-hidden="true" />
          <div className="ethics-helpline-title">
            <p className="eyebrow">{helpline.eyebrow}</p>
            <h2>{helpline.title}</h2>
          </div>
          <p className="ethics-helpline-copy">{helpline.body}</p>
          <div className="ethics-helpline-contact">
            <div className="ethics-contact-row">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.4 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7A2 2 0 0 1 22 16.9z" />
              </svg>
              <div>
                <small>{helpline.phoneLabel || 'Ethics Helpline'}</small>
                <a href={telHref}>{helpline.phone}</a>
              </div>
            </div>
            <div className="ethics-contact-row">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m3 7 9 6 9-6" />
              </svg>
              <a href={mailHref}>{helpline.email}</a>
            </div>
          </div>
        </div>
      </section>

      <section className="insight-callout ethics-callout">
        <div className="callout-image" style={{ '--photo': `url("${calloutPhoto}")` } as CSSProperties} aria-hidden="true" />
        <div className="callout-content">
          <p className="eyebrow eyebrow-light">{callout.eyebrow}</p>
          <h2 dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(callout.title) }} />
        </div>
        <p className="callout-copy">{callout.body}</p>
        <Link className="button button-white" href={safeCalloutHref}>
          {callout.actionLabel} <span aria-hidden="true">↗</span>
        </Link>
      </section>
    </div>
  );
}
