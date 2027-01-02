import Link from 'next/link';
import type { Metadata } from 'next';
import { pageImages } from '@/data/pageImages';
import { services } from '@/data/site';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { CmsCallout, CmsPageHero } from '@/components/sections/CmsSections';

export const metadata: Metadata = { title: 'Products & Services' };

export default function Services() {
  return (
    <>
      <CmsPageHero
        pageSlug="services"
        fallback={{
          eyebrow: 'Products & services',
          title: 'Comprehensive solutions, <span>under one roof.</span>',
          body: 'From first sketch to final handover, our integrated services bring clarity, craft, and control to complex projects.',
          image: pageImages.servicesOverview,
        }}
      />
      <section className="page-section">
        <SectionHeading
          eyebrow="What we do"
          title="Design with intent. Build with confidence."
          body="Eight integrated services that can be delivered individually or combined under one accountable team."
        />
        <div className="info-grid">
          {services.map((service) => (
            <article className="info-card" key={service.slug}>
              <span className="icon" aria-hidden="true">{service.icon}</span>
              <h3>{service.title}</h3>
              <p>{service.short}</p>
              <Link className="text-link" href={`/services/${service.slug}`}>View service <span aria-hidden="true">↗</span></Link>
            </article>
          ))}
          <article className="info-card">
            <span className="icon" aria-hidden="true">₹</span>
            <h3>Interior Cost Calculator</h3>
            <p>Estimate your interior budget in minutes — choose rooms, packages and upgrades.</p>
            <Link className="text-link" href="/interior-cost-calculator">Open calculator <span aria-hidden="true">↗</span></Link>
          </article>
        </div>
      </section>
      <CmsCallout
        pageSlug="services"
        fallback={{
          eyebrow: 'Have a project in mind?',
          title: 'Let’s create something<br />meaningful together.',
          body: 'Whether you are building new, transforming an existing space or planning infrastructure, our team is ready to collaborate.',
          actionLabel: 'Let’s talk',
          actionHref: '/contact',
        }}
      />
    </>
  );
}
