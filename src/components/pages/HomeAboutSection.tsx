'use client';

import Link from 'next/link';
import { resolveCmsAsset, useCmsSection } from '@/lib/cms-content';
import { sanitizeRichInlineHtml } from '@/lib/sanitize';

type CapabilityItem = { icon?: string; label: string };

type HomeAboutContent = {
  eyebrow: string;
  title: string;
  body: string;
  image: string;
  capabilities?: CapabilityItem[];
};

const defaultCapabilities: CapabilityItem[] = [
  { icon: 'design', label: 'Design-led\nThinking' },
  { icon: 'engineering', label: 'Engineering\nExcellence' },
  { icon: 'execution', label: 'Structured\nExecution' },
  { icon: 'quality', label: 'Quality &\nCompliance' },
  { icon: 'sustainability', label: 'Sustainable\nApproach' },
];

const fallbackHomeAbout: HomeAboutContent = {
  eyebrow: 'About Aspirea',
  title: 'Integrated expertise.<br />End-to-end delivery.',
  body: 'Aspirea is an integrated design and construction company delivering considered spaces and dependable infrastructure. We combine creative design, technical expertise, disciplined execution and project management to deliver spaces that are functional, inspiring and built to last.',
  image: '/images/about-interior.jpg',
  capabilities: defaultCapabilities,
};

function CapabilitySvg({ icon, index }: { icon?: string; index: number }) {
  const key = (icon ?? '').toLowerCase();
  const pick = key || ['design', 'engineering', 'execution', 'quality', 'sustainability'][index] || 'design';

  switch (pick) {
    case 'design':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="16" cy="8" r="2.5" />
          <path d="M16 3.5V5.5M14.3 10.2 8.5 26M17.7 10.2 23.5 26M9.5 19.5c4 2.2 9 2.2 13 0" />
        </svg>
      );
    case 'engineering':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="16" cy="16" r="4" />
          <path d="M16 5v3m0 16v3m7.8-18.8-2.1 2.1M10.3 21.7l-2.1 2.1M27 16h-3M8 16H5m18.8 7.8-2.1-2.1M10.3 10.3 8.2 8.2" />
          <circle cx="16" cy="16" r="8" />
        </svg>
      );
    case 'execution':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M7 27V8h18M7 13h10M11 8V5h4v3M21 8v6" />
          <rect x="17" y="14" width="8" height="13" rx="1" />
          <path d="M4 27h24" />
        </svg>
      );
    case 'quality':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M16 4 6.5 8.2v7.2c0 6 4 10.6 9.5 12.6 5.5-2 9.5-6.6 9.5-12.6V8.2L16 4z" />
          <path d="m11.5 16.2 3 3 6-6" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="#4c9b4a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 25C6 13.5 14 6 25.5 6.5 26 18 18.5 26 7 25.5" />
          <path d="M6 26c5-5 11-11 19-19" />
        </svg>
      );
  }
}

export function HomeAboutSection() {
  const about = useCmsSection<HomeAboutContent>('home', 'about', fallbackHomeAbout);
  const bg = resolveCmsAsset(about.image || fallbackHomeAbout.image);
  const caps = Array.isArray(about.capabilities) && about.capabilities.length > 0 ? about.capabilities : defaultCapabilities;

  return (
    <section className="section about-section" id="about">
      <div
        className="about-image image-frame"
        style={bg ? { backgroundImage: `url("${bg}")` } : undefined}
        role="img"
        aria-label="Aspirea-designed contemporary interior"
      />
      <div className="about-copy">
        <p className="eyebrow">{about.eyebrow}</p>
        <h2 dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(about.title) }} />
        <p>{about.body}</p>
        <div className="capability-list">
          {caps.map((cap, idx) => (
            <span key={`${cap.label}-${idx}`}>
              <i aria-hidden="true">
                <CapabilitySvg icon={cap.icon} index={idx} />
              </i>
              {cap.label.split('\n').map((line, i) => (
                <span className="capability-line" key={i}>
                  {line}
                </span>
              ))}
            </span>
          ))}
        </div>
        <Link className="text-link" href="/corporate/about-us">Know more about us <span aria-hidden="true">↗</span></Link>
      </div>
    </section>
  );
}
