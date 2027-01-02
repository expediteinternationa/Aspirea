import type { Metadata } from 'next';
import { pageImages } from '@/data/pageImages';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { CmsCallout, CmsInfoGrid, CmsPageHero } from '@/components/sections/CmsSections';

export const metadata: Metadata = { title: 'CSR Activities' };

const focusAreas = [
  { icon: '♧', title: 'Community spaces', body: 'Supporting the places where people learn, gather and grow.' },
  { icon: '☼', title: 'Skills and opportunity', body: 'Sharing practical knowledge with the next generation of makers.' },
  { icon: '◌', title: 'Environment first', body: 'Choosing responsible materials and practices on every site.' },
];

export default function Csr() {
  return (
    <>
      <CmsPageHero
        pageSlug="corporate/csr"
        fallback={{
          eyebrow: 'CSR activities',
          title: 'Building beyond <span>the project.</span>',
          body: 'We believe responsible building extends beyond the site — to the people and communities around it.',
          image: pageImages.sustainability,
        }}
      />
      <section className="page-section">
        <SectionHeading
          eyebrow="Focus areas"
          title="Where our people contribute."
          body="Verified activity reports and outcomes will be published here once official details are supplied."
        />
        <CmsInfoGrid pageSlug="corporate/csr" sectionKey="focus" fallback={focusAreas} />
      </section>
      <section className="tint-band">
        <div className="page-section">
          <SectionHeading eyebrow="CSR initiatives" title="Activity records pending." />
          <div className="notice">No verified CSR activity records have been supplied yet. This page will list initiatives, locations and outcomes once confirmed.</div>
        </div>
      </section>
      <CmsCallout
        pageSlug="corporate/csr"
        fallback={{
          eyebrow: 'Partner with us',
          title: 'Let’s build something that lasts.',
          body: 'If your organisation shares our approach to responsible development, we would like to hear from you.',
          actionLabel: 'Contact us',
          actionHref: '/contact',
        }}
      />
    </>
  );
}
