import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { projects } from '@/data/site';
import { PageHero } from '@/components/sections/PageHero';
import { Callout } from '@/components/sections/Callout';

export function generateStaticParams() {
  return projects.map((project) => ({ slug: project.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const project = projects.find((item) => item.slug === slug);
  return { title: project ? project.name : 'Projects' };
}

export default async function ProjectDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = projects.find((item) => item.slug === slug);
  if (!project) notFound();

  return (
    <>
      <PageHero
        eyebrow={`${project.category} · ${project.location}`}
        title={<>{project.name}<br /><span>{project.scope}.</span></>}
        body={project.description}
        image={project.image}
      />
      <section className="page-section split-section">
        <div>
          <p className="eyebrow">Project story</p>
          <h2>Built around people, purpose, and place.</h2>
          <p>This demonstration project page shows the structure used for project storytelling: context, scope, delivery approach, and outcomes. Verified project facts can be added when supplied.</p>
          <Link className="button button-primary" href="/contact">Start a similar project <span aria-hidden="true">↗</span></Link>
        </div>
        <div className="facts">
          <b>Category<span>{project.category}</span></b>
          <b>Location<span>{project.location}</span></b>
          <b>Scope<span>{project.scope}</span></b>
          <b>Status<span>Demonstration profile</span></b>
        </div>
      </section>
      <Callout
        eyebrow="Start a similar project"
        title={<>Have a space like this in mind?</>}
        body="Share your brief and our team will help shape the next steps, timelines and budget."
        actionLabel="Talk to our team"
        actionHref="/contact"
      />
    </>
  );
}
