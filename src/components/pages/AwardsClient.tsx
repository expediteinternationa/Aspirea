'use client';

import Link from 'next/link';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { ClientLogos } from '@/components/sections/ClientLogos';
import { AwardsGrid } from '@/components/sections/AwardsGrid';
import { useCmsSection } from '@/lib/cms-content';
import { sanitizeHref, sanitizeRichInlineHtml } from '@/lib/sanitize';

const featured = [
  { slug: 'metalsa-india', name: 'Metalsa India', location: 'Jamshedpur', image: '/images/project-details/workplace-interior.webp' },
  { slug: 'private-residence', name: 'Private Residence', location: 'Kolkata', image: '/images/project-details/private-residence.webp' },
  { slug: 'tata-steel-plant', name: 'Tata Steel Plant', location: 'Jamshedpur', image: '/images/project-details/industrial-facility.webp' },
  { slug: 'bd-model-school', name: 'BD Model School', location: 'Suri', image: '/images/project-details/learning-environment.webp' },
];

const fallbackHero = {
  eyebrow: 'Clients, Awards & Recognition',
  title: 'Clients. <span>Partners.</span> Recognition.',
  body: 'Proudly serving India’s leading organisations and building a legacy of trust, quality and design excellence.',
  image: '/images/awards/trophy-1.jpg',
};

const fallbackCallout = {
  eyebrow: 'A trusted partner',
  title: 'A trusted partner for your next project.',
  body: 'Start a conversation about your next design and construction project.',
  actionLabel: 'Start a conversation',
  actionHref: '/contact',
};

export function AwardsClient() {
  const hero = useCmsSection('corporate/awards', 'hero', fallbackHero);
  const callout = useCmsSection('corporate/awards', 'callout', fallbackCallout);

  return (
    <>
      <section className="ca-hero">
        <div className="ca-hero-inner">
          <p className="eyebrow">{hero.eyebrow}</p>
          <h1 dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(hero.title) }} />
          <p>{hero.body}</p>
        </div>
      </section>

      <ClientLogos />

      <AwardsGrid />

      <section className="page-section">
        <SectionHeading
          eyebrow="03. Featured Projects"
          title="Projects that define us."
          body="A glance at the spaces and structures we have delivered for our clients."
        />
        <div className="ca-project-grid">
          {featured.map((project) => (
            <Link className="ca-project-card" href={`/projects/${project.slug}`} key={project.slug}>
              <div className="ca-project-image" style={{ backgroundImage: `url("${project.image}")` }} role="img" aria-label={project.name} />
              <div className="ca-project-meta">
                <h3>{project.name}</h3>
                <p>{project.location}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="ca-partner-band">
        <div className="ca-partner-inner">
          <h2 dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(callout.title) }} />
          <Link className="button button-primary" href={sanitizeHref(callout.actionHref, '/contact')}>{callout.actionLabel} <span aria-hidden="true">↗</span></Link>
        </div>
      </section>
    </>
  );
}
