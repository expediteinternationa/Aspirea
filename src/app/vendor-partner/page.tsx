import type { Metadata } from 'next';
import Link from 'next/link';
import { pageImages } from '@/data/pageImages';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { CmsCallout, CmsInfoGrid, CmsPageHero } from '@/components/sections/CmsSections';

export const metadata: Metadata = { title: 'Vendor Partner' };

const benefits = [
  { icon: '▤', title: 'Transparent scope', body: 'Clear requirements and a structured onboarding process.' },
  { icon: '⚙', title: 'Quality focused', body: 'Shared standards for workmanship, safety, and documentation.' },
  { icon: '♧', title: 'Long-term thinking', body: 'Relationships built on reliability and mutual growth.' },
];

export default function VendorPartner() {
  return (
    <>
      <CmsPageHero
        pageSlug="vendor-partner"
        fallback={{
          eyebrow: 'Vendor partner',
          title: 'Let’s build <span>better together.</span>',
          body: 'We work with capable partners who share our focus on quality, safety, and dependable delivery.',
          image: pageImages.vendor,
        }}
      />
      <section className="page-section">
        <SectionHeading eyebrow="Partnership benefits" title="A clear way to work together." />
        <CmsInfoGrid pageSlug="vendor-partner" sectionKey="benefits" fallback={benefits} />
      </section>
      <section className="tint-band">
        <div className="page-section">
          <SectionHeading
            eyebrow="Register interest"
            title="Vendor registration is not connected yet."
            body="The registration workflow can be connected to your procurement service once credentials and receiving requirements are supplied."
          />
          <Link className="button button-primary" href="/contact">Contact procurement <span aria-hidden="true">↗</span></Link>
        </div>
      </section>
      <CmsCallout
        pageSlug="vendor-partner"
        fallback={{
          eyebrow: 'Partner with us',
          title: 'Reliable partners, dependable delivery.',
          body: 'If your organisation shares our standards for quality and safety, we would like to hear from you.',
          actionLabel: 'Contact procurement',
          actionHref: '/contact',
        }}
      />
    </>
  );
}
