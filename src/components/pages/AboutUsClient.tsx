'use client';

import Image from 'next/image';
import type { CSSProperties } from 'react';
import { PageHero } from '@/components/sections/PageHero';
import { Callout } from '@/components/sections/Callout';
import { resolveCmsAsset, unwrapList, useCmsSection } from '@/lib/cms-content';
import { sanitizeRichInlineHtml } from '@/lib/sanitize';

const fallbackHero = {
  eyebrow: 'About us',
  title: 'Design. Build. <span>Transform.</span>',
  body: 'A design and construction company delivering integrated spaces that are functional, sustainable and built to last.',
  image: '/images/about/about-hero.jpg',
};

const fallbackStory = {
  eyebrow: 'Our story',
  title: 'A decade of building inspired spaces.',
  body: 'Aspirea began with a simple belief — that well-designed, well-executed spaces can transform the way people live, work and grow.\n\nFrom a design studio to an integrated EPC company, our journey has been shaped by a genuine love for design, a commitment to quality and the trust of our clients across sectors.',
  image: '/images/about/journey-2015.jpg',
};

const fallbackJourney: { year: string; label: string; body: string; image: string }[] = [
  { year: '2015', label: 'The Beginning', body: 'Studio Prismatic established, focusing on architecture and interior design.', image: '/images/about/journey-2015.jpg' },
  { year: '2018', label: 'Expanding Capabilities', body: 'Diversified into construction and project execution with a wider service portfolio.', image: '/images/about/journey-2018.jpg' },
  { year: '2021', label: 'EPC Delivery', body: 'Strengthened our end-to-end EPC capabilities to deliver larger and more complex projects.', image: '/images/about/journey-2021.jpg' },
  { year: '2024', label: 'Scaling Impact', body: 'Delivered multi-sector projects across industrial, commercial and institutional segments.', image: '/images/about/journey-2024.jpg' },
  { year: '2026+', label: 'Building Ahead', body: 'Continuing to grow that focus on innovation, sustainability and long-term value creation.', image: '/images/about/journey-2026.jpg' },
];

const fallbackValues: { icon: string; title: string; body: string }[] = [
  { icon: '◆', title: 'Integrity', body: 'We do what’s right, always.' },
  { icon: '★', title: 'Excellence', body: 'We strive for higher standards in design, execution and delivery.' },
  { icon: '♧', title: 'Collaboration', body: 'We build together — with our clients, partners and teams.' },
  { icon: '❊', title: 'Sustainability', body: 'We create responsibly, future-ready spaces.' },
  { icon: '◉', title: 'People First', body: 'We value our people, clients and communities.' },
];

const fallbackMission = {
  title: 'Our Mission',
  body: 'To deliver integrated design and construction solutions that create high-performing, sustainable and inspiring spaces for businesses and communities.',
  image: '/images/about/mission-bg.jpg',
};

const fallbackVision = {
  title: 'Our Vision',
  body: 'To be a trusted, future-ready leader in design and construction, known for quality, innovation and the ability to build spaces that endure.',
  image: '/images/about/vision-bg.jpg',
};

const fallbackLeaders: { name: string; role: string; bio: string; image: string; linkedin?: boolean }[] = [
  {
    name: 'Soumit Kumar Dey',
    role: 'Managing Director & Founder',
    bio: 'An architect and IIM Ranchi alumnus, Soumit brings a unique blend of design sensibility and business leadership. With more than ten years of experience in branding and cutting design and construction ventures, he drives Aspirea’s strategy, growth and Project excellence.',
    image: '/images/about/leader-soumit.jpg',
    linkedin: true,
  },
  {
    name: 'Ananya Bey',
    role: 'Director – Design',
    bio: 'Leads design strategy and creative direction across projects.',
    image: '/images/about/leader-ananya.jpg',
  },
  {
    name: 'Rohit Agarwal',
    role: 'Director – Projects',
    bio: 'Oversees project execution, delivery and operational excellence.',
    image: '/images/about/leader-rohit.jpg',
  },
  {
    name: 'Sandeep Bose',
    role: 'Director – Business & Partnerships',
    bio: 'Drives business development, key accounts and strategic partnerships.',
    image: '/images/about/leader-sandeep.jpg',
  },
];

const fallbackCallout = {
  eyebrow: 'Work with us',
  title: 'Let’s build spaces that create lasting value.',
  body: 'Partner with Aspirea for integrated, reliable and future-ready design and construction solutions.',
  actionLabel: 'Start a conversation',
  actionHref: '/contact',
};

export function AboutUsClient() {
  const hero = useCmsSection('corporate/about-us', 'hero', fallbackHero);
  const story = useCmsSection('corporate/about-us', 'story', fallbackStory);
  const journeyRaw = useCmsSection<unknown>('corporate/about-us', 'journey', { items: fallbackJourney });
  const valuesRaw = useCmsSection<unknown>('corporate/about-us', 'values', { items: fallbackValues });
  const mission = useCmsSection('corporate/about-us', 'mission', fallbackMission);
  const vision = useCmsSection('corporate/about-us', 'vision', fallbackVision);
  const leadersRaw = useCmsSection<unknown>('corporate/about-us', 'leaders', { items: fallbackLeaders });
  const callout = useCmsSection('corporate/about-us', 'callout', fallbackCallout);

  const journey = unwrapList(journeyRaw, 'items', fallbackJourney);
  const values = unwrapList(valuesRaw, 'items', fallbackValues);
  const leaders = unwrapList(leadersRaw, 'items', fallbackLeaders);
  const storyParagraphs = String(story.body ?? '').split(/\n\s*\n/).filter(Boolean);

  return (
    <>
      <PageHero
        eyebrow={hero.eyebrow}
        title={hero.title}
        body={hero.body}
        image={hero.image}
        className="about-hero"
      />

      <section className="page-section about-story">
        <div className="story-grid">
          <div className="story-copy">
            <p className="eyebrow">{story.eyebrow}</p>
            <h2 dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(story.title) }} />
            {storyParagraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
            {story.image && (
              <Image
                src={resolveCmsAsset(story.image)}
                alt={story.title}
                width={480}
                height={240}
                unoptimized
                style={{ width: '100%', maxWidth: 400, height: 190, objectFit: 'cover', borderRadius: 9, marginTop: 14, display: 'block' }}
              />
            )}
          </div>
          <div className="journey">
            <span className="journey-heading">Our journey</span>
            <div className="journey-track">
              {journey.map((item) => (
                <article className="journey-step" key={`${item.year}-${item.label}`}>
                  <div className="journey-image" style={{ '--photo': `url("${resolveCmsAsset(item.image)}")` } as CSSProperties} role="img" aria-label={item.label} />
                  <b>{item.year}</b>
                  <strong>{item.label}</strong>
                  <p>{item.body}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="page-section about-purpose">
        <div className="purpose-row">
          <article className="purpose-card">
            <div className="purpose-top">
              <span className="purpose-icon" aria-hidden="true">
                <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="22" cy="26" r="13" /><circle cx="22" cy="26" r="6" /><path d="M22 13V8l5 2-5 3z" /><path d="M35 13l3-3" /></svg>
              </span>
              <h2>{mission.title}</h2>
              <p>{mission.body}</p>
            </div>
            <div className="purpose-band" style={{ '--photo': `url("${resolveCmsAsset(mission.image)}")` } as CSSProperties} role="img" aria-label="Sunrise over mountain ridges" />
          </article>
          <article className="purpose-card">
            <div className="purpose-top">
              <span className="purpose-icon" aria-hidden="true">
                <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 24s7-12 20-12 20 12 20 12-7 12-20 12S4 24 4 24z" /><circle cx="24" cy="24" r="6" /></svg>
              </span>
              <h2>{vision.title}</h2>
              <p>{vision.body}</p>
            </div>
            <div className="purpose-band" style={{ '--photo': `url("${resolveCmsAsset(vision.image)}")` } as CSSProperties} role="img" aria-label="Mountain peak" />
          </article>
          <div className="purpose-slash" style={{ '--photo': 'url("/images/about/purpose-slash.jpg")' } as CSSProperties} role="img" aria-label="Modern building facade" />
          <article className="values-card">
            <h2>
              <span className="values-gem" aria-hidden="true">
                <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M9 5h14l5 7-12 15L4 12l5-7z" /><path d="M4 12h24M12 5l-2 7 6 15 6-15-2-7" /></svg>
              </span>
              Our Values
            </h2>
            <ul>
              {values.map((value) => (
                <li key={value.title}>
                  <span className="value-icon" aria-hidden="true">{value.icon}</span>
                  <div>
                    <b>{value.title}</b>
                    <p>{value.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </article>
        </div>
      </section>

      <section className="page-section about-leadership">
        <div className="leadership-head">
          <div>
            <p className="eyebrow">Our leadership</p>
            <h2>Our Key Personas</h2>
          </div>
          <p className="leadership-note">A creative and execution-focused leadership team driving Aspirea’s vision and growth.</p>
        </div>
        <div className="leader-grid">
          {leaders.map((leader) => (
            <article className="leader-card" key={leader.name}>
              <div className="leader-photo" style={{ '--photo': `url("${resolveCmsAsset(leader.image)}")` } as CSSProperties} role="img" aria-label={leader.name} />
              <div className="leader-body">
                <h3>{leader.name}</h3>
                <p className="leader-role">{leader.role}</p>
                <p className="leader-bio">{leader.bio}</p>
                {leader.linkedin && (
                  <a
                    className="leader-link"
                    href="https://in.linkedin.com/company/aspireaindia"
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`${leader.name} on LinkedIn`}
                  >
                    in
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      <Callout
        eyebrow={callout.eyebrow}
        title={callout.title}
        body={callout.body}
        actionLabel={callout.actionLabel}
        actionHref={callout.actionHref}
      />
    </>
  );
}
