import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { services } from '@/data/site';
import { PageHero } from '@/components/sections/PageHero';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { Callout } from '@/components/sections/Callout';

const steps: [string, string, string, string][] = [
  ['01', '⌕', 'Discover & brief', 'We understand your requirements, objectives and budget.'],
  ['02', '✎', 'Design development', 'Concepts, plans, 3D visuals and design solutions take shape.'],
  ['03', '⚙', 'Engineering coordination', 'Technical details, specifications, BOQs and execution plans are prepared.'],
  ['04', '✓', 'Delivery & handover', 'Site operations, quality checks, final inspections and handover.'],
];

const strengths = [
  { icon: '⌖', title: 'Design-led', body: 'Every decision starts with purpose, context, and people.' },
  { icon: '⚙', title: 'Technically sound', body: 'Details, documentation, and coordination are treated with care.' },
  { icon: '▤', title: 'Built to last', body: 'Quality and compliance stay visible from start to finish.' },
];

export function generateStaticParams() {
  return services.map((service) => ({ slug: service.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const service = services.find((item) => item.slug === slug);
  return { title: service ? service.title : 'Products & Services' };
}

export default async function ServiceDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const service = services.find((item) => item.slug === slug);
  if (!service) notFound();

  return (
    <>
      <PageHero
        eyebrow="Products & services"
        title={<>{service.title}<br /><span>made meaningful.</span></>}
        body={service.short}
        image={service.image}
      />
      <section className="page-section">
        <SectionHeading
          eyebrow="Our approach"
          title="Clarity from concept to completion."
          body="One collaborative workflow brings design thinking, technical rigour and structured execution together — so every stakeholder, and every detail, stays aligned."
        />
        {service.slug === 'interior-design' && (
          <div className="download-card" style={{ marginBottom: 30 }}>
            <div>
              <p className="eyebrow">Plan your budget</p>
              <h2>Estimate your interior cost.</h2>
              <p>Choose your rooms, finish package and upgrades to get an indicative estimate in minutes.</p>
            </div>
            <Link className="button button-primary" href="/interior-cost-calculator">Open calculator <span aria-hidden="true">↗</span></Link>
          </div>
        )}
        <div className="process-list">
          {steps.map(([number, icon, title, description], index) => (
            <div className="process-step" key={number}>
              <article>
                <span className="process-number">{number}</span>
                <span className="process-icon" aria-hidden="true">{icon}</span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
              {index < steps.length - 1 && <span className="process-arrow" aria-hidden="true">»</span>}
            </div>
          ))}
        </div>
      </section>
      <section className="tint-band">
        <div className="page-section">
          <SectionHeading eyebrow="Why Aspirea" title="One accountable partner, fewer handoffs." />
          <div className="info-grid">
            {strengths.map((item) => (
              <article className="info-card" key={item.title}>
                <span className="icon" aria-hidden="true">{item.icon}</span>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <Callout
        eyebrow="Start a conversation"
        title={<>Discuss your {service.title} project with us.</>}
        body="Share your brief and our team will help shape the next steps, timelines and budget."
        actionLabel="Discuss your project"
        actionHref="/contact"
      />
    </>
  );
}
