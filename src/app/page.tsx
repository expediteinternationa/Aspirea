import Link from 'next/link';
import type { ReactNode } from 'react';
import { CmsCallout } from '@/components/sections/CmsSections';
import { HeroSlideshow } from '@/components/sections/HeroSlideshow';
import { HomeAboutSection } from '@/components/pages/HomeAboutSection';
import { HomeSectorsAndClients } from '@/components/pages/HomeSectorsAndClients';
import { ProjectGallery } from '@/components/sections/ProjectGallery';

const homeServices: { icon: string; label: ReactNode; href: string }[] = [
  { icon: '⌂', label: <>Architecture<br />& Planning</>, href: '/services/architecture-planning' },
  { icon: '▧', label: <>Interior<br />Design</>, href: '/services/interior-design' },
  { icon: '⚒', label: <>Construction<br />(Civil & Structural)</>, href: '/services/construction' },
  { icon: '▥', label: <>EPC<br />Solutions</>, href: '/services/epc-solutions' },
  { icon: '▤', label: <>Corporate<br />Interiors</>, href: '/services/corporate-interiors' },
  { icon: '⌂', label: <>Home<br />Construction</>, href: '/services/home-construction' },
  { icon: '⟳', label: <>Renovation &<br />Remodelling</>, href: '/services/renovation-remodelling' },
  { icon: '♧', label: <>Landscaping &<br />External Works</>, href: '/services/landscaping-external-works' },
];

const process: [string, string, string, string][] = [
  ['01', '⌕', 'Discover', 'Understand your requirements, objectives and budget.'],
  ['02', '✎', 'Design', 'Develop concepts, plans, 3D visuals and design solutions.'],
  ['03', '⚙', 'Engineer', 'Prepare technical details, specifications, BOQs and execution plans.'],
  ['04', '♧', 'Execute', 'Manage site operations, resources, quality and timelines.'],
  ['05', '✓', 'Deliver', 'Final inspections, handover and project close.'],
];

export default function Home() {
  return (
    <>
      <HeroSlideshow />

      <section className="highlights" id="highlights" aria-label="Aspirea at a glance">
        <div className="highlight-item"><span className="highlight-icon" aria-hidden="true">▦</span><p><strong>10+</strong><span>Years of experience</span></p></div>
        <div className="highlight-item"><span className="highlight-icon" aria-hidden="true">♧</span><p><strong>100+</strong><span>Projects delivered</span></p></div>
        <div className="highlight-item"><span className="highlight-icon" aria-hidden="true">□</span><p><strong>1.5M+</strong><span>Sq. ft. completed</span></p></div>
        <div className="highlight-item highlight-sectors"><span className="highlight-icon" aria-hidden="true">◇</span><p><strong>Multi-sector expertise</strong><span>Residential · Commercial · Industrial · Institutional</span></p></div>
      </section>

      <HomeAboutSection />

      <section className="section service-feature-grid" id="services" aria-label="Our services">
        <article className="service-feature interior-feature">
          <div>
            <p className="eyebrow">Aspirea interiors</p>
            <h2>Spaces designed<br />to inspire.</h2>
            <p>Distinctive, functional interiors for homes, workplaces and commercial spaces.</p>
            <Link className="button button-primary button-small" href="/services/interior-design">Explore interiors <span aria-hidden="true">↗</span></Link>
          </div>
        </article>
        <article className="service-feature construction-feature">
          <div>
            <p className="eyebrow">Aspirea construction</p>
            <h2>Built with purpose.<br />Engineered to last.</h2>
            <p>Reliable construction and EPC solutions for residential, commercial and industrial projects.</p>
            <Link className="button button-primary button-small" href="/services/construction">Explore construction <span aria-hidden="true">↗</span></Link>
          </div>
        </article>
      </section>

      <section className="section services-section">
        <div className="section-heading">
          <div><p className="eyebrow">Products & services</p><h2>Comprehensive solutions,<br />under one roof.</h2></div>
          <p>A complete suite of design, build and project delivery services for diverse spaces and sectors.</p>
        </div>
        <div className="service-list">
          {homeServices.map((service) => (
            <Link key={service.href} href={service.href}><span aria-hidden="true">{service.icon}</span><strong>{service.label}</strong></Link>
          ))}
        </div>
      </section>

      <section className="section projects-section" id="projects">
        <div className="projects-layout">
          <div className="projects-sidebar">
            <p className="eyebrow">Our projects</p>
            <h2>A portfolio of inspiring spaces and enduring structures.</h2>
            <Link className="text-link" href="/projects">View all projects <span aria-hidden="true">↗</span></Link>
          </div>
          <ProjectGallery />
        </div>
      </section>

      <section className="section approach-section" id="approach">
        <div className="section-heading">
          <div><p className="eyebrow">Our approach</p><h2>From vision to reality.</h2></div>
          <p>One accountable partner at every stage — from the first sketch to the final handover.</p>
        </div>
        <div className="process-list">
          {process.map(([number, icon, title, description], index) => (
            <div className="process-step" key={number}>
              <article><span className="process-number">{number}</span><span className="process-icon" aria-hidden="true">{icon}</span><h3>{title}</h3><p>{description}</p></article>
              {index < process.length - 1 && <span className="process-arrow" aria-hidden="true">»</span>}
            </div>
          ))}
        </div>
      </section>

      <HomeSectorsAndClients />

      <CmsCallout
        pageSlug="home"
        fallback={{
          eyebrow: 'Have a project in mind?',
          title: 'Let’s create something<br />meaningful together.',
          body: 'Whether you’re planning a new home, transforming a workspace or developing infrastructure, our team is ready to collaborate with you.',
          actionLabel: 'Request a consultation',
          actionHref: '/contact',
        }}
      />
    </>
  );
}
