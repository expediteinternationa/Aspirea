'use client';

import Image from 'next/image';
import Link from 'next/link';
import { resolveCmsAsset } from '@/lib/cms-content';
import { sanitizeHref, sanitizeRichInlineHtml } from '@/lib/sanitize';
import type { ClientItem } from '@/types';

export const DEFAULT_CLIENTS: ClientItem[] = [
  { name: 'Tata Steel', logoUrl: '/logos/clients/tata-steel.svg', websiteUrl: null },
  { name: 'Metalsa', logoUrl: '/logos/clients/metalsa.svg', websiteUrl: null },
  { name: 'Sika', logoUrl: '/logos/clients/sika.svg', websiteUrl: null },
  { name: 'Jaguar Land Rover', logoUrl: '/logos/clients/jaguar-land-rover.svg', websiteUrl: null },
  { name: 'Aditya Birla Group', logoUrl: '/logos/clients/aditya-birla.svg', websiteUrl: null },
  { name: 'Wipro', logoUrl: '/logos/clients/wipro.svg', websiteUrl: null },
  { name: 'Infosys', logoUrl: '/logos/clients/infosys.svg', websiteUrl: null },
];

type ClientMarqueeStripProps = {
  eyebrow?: string;
  headingHtml?: string;
  clients: ClientItem[];
  className?: string;
};

export function ClientMarqueeStrip({
  eyebrow = 'Our clients',
  headingHtml = 'Trusted by leading <br />organisations.',
  clients,
  className = '',
}: ClientMarqueeStripProps) {
  const list = clients.length > 0 ? clients : DEFAULT_CLIENTS;

  return (
    <div className={`client-strip${className ? ` ${className}` : ''}`}>
      <div className="client-strip-heading">
        <p className="eyebrow">{eyebrow}</p>
        <h2 dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(headingHtml) }} />
      </div>

      <div className="client-marquee-viewport" aria-label="Our Clients">
        <div className="client-marquee-track">
          {[0, 1].map((dup) => (
            <div className="client-marquee-group" key={dup} aria-hidden={dup === 1}>
              {list.map((c, idx) => {
                const logoSrc = resolveCmsAsset(c.logoUrl);
                const safeWebsite = c.websiteUrl ? sanitizeHref(c.websiteUrl, '') : '';
                const content = logoSrc ? (
                  <Image
                    src={logoSrc}
                    alt={dup === 0 ? c.name : ''}
                    width={136}
                    height={48}
                    loading="lazy"
                    decoding="async"
                    unoptimized
                    className="client-marquee-logo"
                  />
                ) : (
                  <span className="client-wordmark">{c.name}</span>
                );

                return (
                  <div className="client-marquee-item" key={`${dup}-${c.name}-${idx}`}>
                    {safeWebsite ? (
                      <Link
                        href={safeWebsite}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={dup === 0 ? c.name : undefined}
                        tabIndex={dup === 1 ? -1 : undefined}
                        style={{ display: 'inline-flex', alignItems: 'center' }}
                      >
                        {content}
                      </Link>
                    ) : (
                      content
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
