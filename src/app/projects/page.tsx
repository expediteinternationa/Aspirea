import type { Metadata } from 'next';
import { pageImages } from '@/data/pageImages';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { ProjectGallery } from '@/components/sections/ProjectGallery';
import { CmsCallout, CmsPageHero } from '@/components/sections/CmsSections';

export const metadata: Metadata = { title: 'Projects' };

export default function Projects() {
  return (
    <>
      <CmsPageHero
        pageSlug="projects"
        fallback={{
          eyebrow: 'Our projects',
          title: 'From vision <span>to reality.</span>',
          body: 'Explore a selection of projects across sectors. Client associations and project records require verification.',
          image: pageImages.projects,
        }}
      />
      <section className="page-section">
        <SectionHeading
          eyebrow="Portfolio"
          title="Spaces designed to perform."
          body="Filter by sector to explore the breadth of our work."
        />
        <ProjectGallery variant="grid" />
      </section>
      <CmsCallout
        pageSlug="projects"
        fallback={{
          eyebrow: 'Have a project in mind?',
          title: 'Let’s create something<br />meaningful together.',
          body: 'Tell us what you are planning and we will help shape a clear, buildable brief.',
          actionLabel: 'Start a project',
          actionHref: '/contact',
        }}
      />
    </>
  );
}
