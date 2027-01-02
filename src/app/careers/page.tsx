import type { Metadata } from 'next';
import { pageImages } from '@/data/pageImages';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { CareersBoard } from '@/components/sections/CareersBoard';
import { CmsCallout, CmsInfoGrid, CmsPageHero } from '@/components/sections/CmsSections';

export const metadata: Metadata = { title: 'Careers' };

const culture = [
  { icon: '✎', title: 'Learn together', body: 'Work across disciplines and keep developing your craft.' },
  { icon: '✓', title: 'Own the outcome', body: 'Take responsibility for the details that make a difference.' },
  { icon: '↗', title: 'Grow with purpose', body: 'Build a career around work that improves everyday spaces.' },
];

export default function Careers() {
  return (
    <>
      <CmsPageHero
        pageSlug="careers"
        fallback={{
          eyebrow: 'Careers',
          title: 'Build work <span>that matters.</span>',
          body: 'Join a team that brings design thinking, technical rigour, and care to the built environment.',
          image: pageImages.careers,
        }}
      />
      <section className="page-section">
        <SectionHeading eyebrow="Life at Aspirea" title="Curious people. Meaningful work." />
        <CmsInfoGrid pageSlug="careers" sectionKey="culture" fallback={culture} />
      </section>
      <section className="tint-band">
        <div className="page-section" id="openings">
          <SectionHeading
            eyebrow="Open roles"
            title="Current openings."
            body="Choose a role to apply. Applications are reviewed by our hiring team."
          />
          <CareersBoard />
        </div>
      </section>
      <CmsCallout
        pageSlug="careers"
        fallback={{
          eyebrow: 'Build work that matters',
          title: 'Ready to join the team?',
          body: 'Tell us what you do best and we will keep your profile for upcoming roles.',
          actionLabel: 'Share your profile',
          actionHref: '/contact',
        }}
      />
    </>
  );
}
