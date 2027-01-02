'use client';

import { resolveCmsAsset, unwrapList, useCmsSection } from '@/lib/cms-content';
import { sanitizeHref } from '@/lib/sanitize';
import type { EthicsPolicy } from '@/types';

type PolicyBlock = {
  eyebrow?: string;
  heading?: string;
  subheading?: string;
  policies?: EthicsPolicy[];
  items?: EthicsPolicy[];
};

const fallbackCorePolicies: EthicsPolicy[] = [
  {
    title: 'Policy on Prevention of Sexual Harassment (POSH)',
    body: 'A safe, respectful and inclusive workplace for all.',
    icon: 'posh',
    pdfUrl: '/reports/ethics/posh-policy.pdf',
  },
  {
    title: 'Anti Bribery & Corruption Policy',
    body: 'Zero tolerance towards bribery and any form of corruption.',
    icon: 'bribery',
    pdfUrl: '/reports/ethics/anti-bribery-policy.pdf',
  },
  {
    title: 'Whistle Blower Policy',
    body: 'A secure and confidential channel to report concerns in good faith.',
    icon: 'whistleblower',
    pdfUrl: '/reports/ethics/whistle-blower-policy.pdf',
  },
];

const fallbackGuidelines: EthicsPolicy[] = [
  {
    title: 'Anti Money Laundering (AML)',
    body: 'Controls and practices to prevent money laundering and related financial risks.',
    icon: 'aml',
    pdfUrl: '/reports/ethics/aml-guidelines.pdf',
  },
  {
    title: 'Gift Policy Guidelines',
    body: 'A clear framework on giving and receiving gifts, hospitality and other benefits.',
    icon: 'gift',
    pdfUrl: '/reports/ethics/gift-policy-guidelines.pdf',
  },
];

function PolicyIcon({ icon, title }: { icon?: string; title: string }) {
  const key = (icon ?? '').toLowerCase();
  const t = title.toLowerCase();

  if (key === 'posh' || t.includes('posh') || t.includes('sexual harassment')) {
    return (
      <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 4 8 9v10.5c0 7.6 5.1 13.2 12 15.5 6.9-2.3 12-7.9 12-15.5V9L20 4z" />
        <circle cx="20" cy="17" r="4.2" />
        <path d="M20 21.2v5.8M17.5 24.5h5" />
      </svg>
    );
  }
  if (key === 'bribery' || t.includes('bribery') || t.includes('corruption')) {
    return (
      <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m7 17 6-5 6 4 6-4 8 6" />
        <path d="m5 21 7 7c1.4 1.4 3.6 1.4 5 0l2-2" />
        <path d="m14 23 5 5c1.2 1.2 3.1 1.2 4.3 0l8.7-7.5" />
        <path d="M18 15.5 22 19l-2 2-4-3.5" />
      </svg>
    );
  }
  if (key === 'whistleblower' || t.includes('whistle')) {
    return (
      <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M16 14h15a3 3 0 0 1 0 6h-5.5a8.5 8.5 0 1 1-9.5-6z" />
        <circle cx="15" cy="24.5" r="3" />
        <path d="M18 8v3M23 9.5 21.5 12M13 9.5 14.5 12" />
      </svg>
    );
  }
  if (key === 'aml' || t.includes('money laundering') || t.includes('aml')) {
    return (
      <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <ellipse cx="14" cy="12" rx="7" ry="3" />
        <path d="M7 12v14c0 1.7 3.1 3 7 3s7-1.3 7-3V12" />
        <path d="M7 17c0 1.7 3.1 3 7 3s7-1.3 7-3M7 22c0 1.7 3.1 3 7 3s7-1.3 7-3" />
        <ellipse cx="26" cy="21" rx="7" ry="3" />
        <path d="M19 21v9c0 1.7 3.1 3 7 3s7-1.3 7-3v-9" />
        <path d="M19 25.5c0 1.7 3.1 3 7 3s7-1.3 7-3" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="7" y="16" width="26" height="17" rx="2" />
      <path d="M6 16h28v-5H6v5zM20 11v22" />
      <path d="M20 11c-2.5-3.5-7-3.5-7 0h7zm0 0c2.5-3.5 7-3.5 7 0h-7z" />
    </svg>
  );
}

function PolicyCards({
  policies,
  cols,
  fallbackList,
}: {
  policies: EthicsPolicy[];
  cols: 2 | 3;
  fallbackList: EthicsPolicy[];
}) {
  return (
    <div className={`ethics-cards-grid cols-${cols}`}>
      {policies.map((policy, idx) => {
        const href = sanitizeHref(
          resolveCmsAsset(policy.pdfUrl || fallbackList[idx]?.pdfUrl || '/reports/ethics/code-of-conduct-booklet.pdf'),
          '/reports/ethics/code-of-conduct-booklet.pdf',
        );
        return (
          <article className="ethics-policy-tile" key={`${policy.title}-${idx}`}>
            <span className="ethics-policy-svg">
              <PolicyIcon icon={policy.icon} title={policy.title} />
            </span>
            <div className="ethics-policy-text">
              <h3>{policy.title}</h3>
              <p>{policy.body}</p>
            </div>
            <a
              className="ethics-arrow-btn"
              href={href}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open ${policy.title}`}
              title={`Open ${policy.title} (PDF)`}
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="14" height="14" aria-hidden="true">
                <path d="m6 3.5 4.5 4.5L6 12.5" />
              </svg>
            </a>
          </article>
        );
      })}
    </div>
  );
}

export function PolicyGrid() {
  const coreRaw = useCmsSection<PolicyBlock>('corporate/ethics', 'core-policies', {
    eyebrow: 'Our policy',
    heading: 'Our Core Policies',
    subheading: 'Key policies that define our commitment to a safe, fair, transparent and corruption-free workplace.',
    policies: fallbackCorePolicies,
  });
  const guideRaw = useCmsSection<PolicyBlock | null>('corporate/ethics', 'operational-guidelines', null);

  const allCore = unwrapList<EthicsPolicy>(coreRaw, 'policies', fallbackCorePolicies);
  const hasExplicitGuide = Boolean(guideRaw && Array.isArray(guideRaw.policies) && guideRaw.policies.length > 0);
  const coreList = hasExplicitGuide ? allCore : allCore.slice(0, 3);
  const guideList = unwrapList<EthicsPolicy>(
    guideRaw,
    'policies',
    allCore.length > 3 ? allCore.slice(3) : fallbackGuidelines,
  );

  const coreEyebrow = coreRaw?.eyebrow || 'Our policy';
  const coreHeading = coreRaw?.heading || 'Our Core Policies';
  const coreSubheading =
    coreRaw?.subheading || 'Key policies that define our commitment to a safe, fair, transparent and corruption-free workplace.';

  const guideEyebrow = guideRaw?.eyebrow || 'Our guidelines';
  const guideHeading = guideRaw?.heading || 'Operational Guidelines';
  const guideSubheading =
    guideRaw?.subheading || 'Practical guidelines that support compliance, transparency and ethical decision-making across our operations.';

  return (
    <section className="page-section ethics-policies-wrap">
      <div className="ethics-policies-block">
        <div className="ethics-row-head">
          <div>
            <p className="eyebrow">{coreEyebrow}</p>
            <h2>{coreHeading}</h2>
          </div>
          <p className="ethics-row-sub">{coreSubheading}</p>
        </div>
        <PolicyCards policies={coreList} cols={3} fallbackList={fallbackCorePolicies} />
      </div>

      <div className="ethics-policies-block">
        <div className="ethics-row-head">
          <div>
            <p className="eyebrow">{guideEyebrow}</p>
            <h2>{guideHeading}</h2>
          </div>
          <p className="ethics-row-sub">{guideSubheading}</p>
        </div>
        <PolicyCards policies={guideList} cols={2} fallbackList={fallbackGuidelines} />
      </div>
    </section>
  );
}
