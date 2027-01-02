import type { Metadata } from 'next';
import { pageImages } from '@/data/pageImages';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { ContactForm } from '@/components/forms/ContactForm';
import { CmsPageHero } from '@/components/sections/CmsSections';

export const metadata: Metadata = { title: 'Contact Us' };

export default function Contact() {
  return (
    <>
      <CmsPageHero
        pageSlug="contact"
        fallback={{
          eyebrow: 'Contact us',
          title: 'Let’s make <span>something meaningful.</span>',
          body: 'Tell us what you are building, transforming, or planning. We will respond through the connected channel once configured.',
          image: pageImages.contact,
        }}
      />
      <section className="page-section contact-layout">
        <div>
          <SectionHeading eyebrow="Start a conversation" title="Tell us about your project." />
          <ContactForm />
        </div>
        <aside className="contact-aside">
          <h3>Public company location</h3>
          <p>The ASPIREA LinkedIn profile lists a primary location at DH Block, Newtown, Action Area I, New Town, West Bengal 700156, India.</p>
          <a className="button button-outline" href="https://in.linkedin.com/company/aspireaindia" target="_blank" rel="noreferrer">Verify via LinkedIn <span aria-hidden="true">↗</span></a>
          <div className="notice">Email, phone, map, and form-receiving details are not published in an authoritative source available to this project.</div>
          <h3>What can we help with?</h3>
          <p>Architecture · Interiors · Construction · EPC · Renovation · External works</p>
        </aside>
      </section>
    </>
  );
}
