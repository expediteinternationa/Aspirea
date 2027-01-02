'use client';

import type { CSSProperties } from 'react';
import { PageHero } from '@/components/sections/PageHero';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { SafetyDashboard } from '@/components/sections/SafetyDashboard';
import { LeadingLaggingIndicators } from '@/components/sections/LeadingLaggingIndicators';
import { Callout } from '@/components/sections/Callout';
import { resolveCmsAsset, unwrapList, useCmsSection } from '@/lib/cms-content';
import { sanitizeHref, sanitizeRichInlineHtml } from '@/lib/sanitize';
import type { SafetyReportItem } from '@/types';

const fallbackHero = {
  eyebrow: 'Aspirea safety performance',
  title: 'We measure prevention.<br />We monitor performance.<br /><span>We protect lives.</span>',
  body: 'Our commitment to safety goes beyond compliance. This dashboard is a transparent framework awaiting verified company EHS records.',
  image: '/images/safety/hero-ppe.jpg',
};

const fallbackTransparency = {
  eyebrow: '04. Transparency & accountability',
  title: 'Zero harm is our aspiration. Safety is our everyday responsibility.',
  body: 'Our safety framework is built on transparent reporting, shared responsibility and a culture where every worker has the authority to stop work that is not safe. Verified company figures will be published here once official EHS records are supplied.',
  image: '/images/safety/transparency.jpg',
};

const fallbackCallout = {
  eyebrow: 'Safety first, always',
  title: 'Let’s build a zero-harm culture together.',
  body: 'Speak to our team about our safety framework, reporting standards and on-site practices.',
  actionLabel: 'Contact us',
  actionHref: '/contact',
};

const tableMetrics: { metric: string; definition: string; formula: string }[] = [
  { metric: 'TRIR', definition: 'Total Recordable Incident Rate', formula: 'Recordable incidents × 200,000 ÷ hours worked' },
  { metric: 'LTIFR', definition: 'Lost Time Injury Frequency Rate', formula: 'Lost time injuries × 1,000,000 ÷ hours worked' },
  { metric: 'Severity Rate', definition: 'Average days lost per lost time injury', formula: 'Lost workdays × 1,000,000 ÷ hours worked' },
  { metric: 'Training Coverage', definition: 'Percentage of workers in scope trained', formula: 'Workers trained ÷ workers in scope × 100' },
  { metric: 'Inspection Completion', definition: 'Percentage of planned inspections completed', formula: 'Inspections completed ÷ inspections planned × 100' },
  { metric: 'Action Closure', definition: 'Percentage of due actions closed', formula: 'Actions closed ÷ actions due × 100' },
];

const fallbackReports: SafetyReportItem[] = [
  {
    title: 'Annual Safety Performance Report',
    body: 'Annual EHS performance and key indicators.',
    image: '/images/safety/report-annual.jpg',
    pdfUrl: '/reports/annual-safety-performance-report.pdf',
  },
  {
    title: 'Construction Safety Report',
    body: 'Site safety performance, incidents and corrective actions across active sites.',
    image: '/images/safety/report-construction.jpg',
    pdfUrl: '/reports/construction-safety-report.pdf',
  },
  {
    title: 'Environmental Safety Report',
    body: 'Environmental compliance, waste management and workplace safety practices.',
    image: '/images/safety/report-environmental.jpg',
    pdfUrl: '/reports/environmental-safety-report.pdf',
  },
];

export function SafetyPerformanceClient() {
  const hero = useCmsSection('corporate/safety-performance', 'hero', fallbackHero);
  const transparency = useCmsSection('corporate/safety-performance', 'transparency', fallbackTransparency);
  const reportsRaw = useCmsSection<{ heading?: string; subheading?: string; items?: SafetyReportItem[] }>(
    'corporate/safety-performance',
    'safety-reports',
    {
      heading: '05. Download Our Safety Reports',
      subheading: 'Access our key safety documents to understand our commitment, practices and performance.',
      items: fallbackReports,
    },
  );
  const callout = useCmsSection('corporate/safety-performance', 'callout', fallbackCallout);
  const reports = unwrapList<SafetyReportItem>(reportsRaw, 'items', fallbackReports);
  const reportsHeading = (typeof reportsRaw === 'object' && reportsRaw && !Array.isArray(reportsRaw) && reportsRaw.heading) || '05. Download Our Safety Reports';
  const reportsSubheading =
    (typeof reportsRaw === 'object' && reportsRaw && !Array.isArray(reportsRaw) && reportsRaw.subheading) ||
    'Access our key safety documents to understand our commitment, practices and performance.';

  return (
    <>
      <PageHero
        eyebrow={hero.eyebrow}
        title={hero.title}
        body={hero.body}
        image={hero.image}
      />

      <section className="page-section">
        <SectionHeading
          eyebrow="01. Safety performance dashboard"
          title="Two dimensions. One safety commitment."
          body="Switch between leading and lagging indicators and review each reporting period."
        />
        <div className="safety-dash-layout">
          <aside className="safety-dash-panel" style={{ '--photo': 'url("/images/safety/dashboard-glass.jpg")' } as CSSProperties}>
            <div className="safety-dash-top">
              <span className="safety-dash-brand">ASPIREA | EHS</span>
              <svg className="safety-dash-bars" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="4" y="16" width="4.5" height="9" rx="1" />
                <rect x="12" y="10" width="4.5" height="15" rx="1" />
                <rect x="20" y="5" width="4.5" height="20" rx="1" />
              </svg>
            </div>
            <h3>
              Safety
              <br />
              Performance
              <br />
              Monitor
            </h3>
            <p className="safety-dash-sub">Annual performance reporting</p>
          </aside>
          <div className="safety-dash-main">
            <SafetyDashboard />
          </div>
        </div>
      </section>

      <LeadingLaggingIndicators />

      <section className="page-section">
        <SectionHeading
          eyebrow="03. Measuring what matters"
          title="Safety metric definitions & calculation."
          body="Each metric follows a clear, standard formula so figures can be verified and compared consistently."
        />
        <div className="data-table safety-def-table">
          <div className="head"><b>Metric</b><b>Definition</b><b>Calculation</b></div>
          {tableMetrics.map((item) => (
            <div key={item.metric}><span>{item.metric}</span><span>{item.definition}</span><span>{item.formula}</span></div>
          ))}
        </div>
      </section>

      <section className="tint-band">
        <div className="page-section">
          <div className="safety-split">
            <div className="safety-split-image" style={{ '--photo': `url("${transparency.image || '/images/safety/transparency.jpg'}")` } as CSSProperties} role="img" aria-label={transparency.title} />
            <div>
              <p className="eyebrow">{transparency.eyebrow}</p>
              <h2 dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(transparency.title) }} />
              <p>{transparency.body}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="page-section">
        <SectionHeading eyebrow="Safety Documents" title={reportsHeading} body={reportsSubheading} />
        <div className="info-grid">
          {reports.map((report, idx) => {
            const pdfHref = sanitizeHref(resolveCmsAsset(report.pdfUrl), '');
            const thumb = resolveCmsAsset(report.image || fallbackReports[idx]?.image || '/images/safety/report-annual.jpg');
            return (
              <article className="report-card" key={`${report.title}-${idx}`}>
                <div className="report-image" style={{ '--photo': `url("${thumb}")` } as CSSProperties} role="img" aria-label={report.title} />
                <div className="report-body">
                  <h3>{report.title}</h3>
                  <p>{report.body}</p>
                  {pdfHref ? (
                    <a className="safety-report-download" href={pdfHref} target="_blank" rel="noreferrer" download>
                      <span>Download PDF</span>
                      <span aria-hidden="true">↓</span>
                    </a>
                  ) : (
                    <span className="text-link">PDF coming soon</span>
                  )}
                </div>
              </article>
            );
          })}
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
