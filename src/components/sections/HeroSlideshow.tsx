'use client';

import Link from 'next/link';
import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';
import { defaultSlides, getSlides, openConsultation, subscribeCms } from '@/lib/cms';
import type { SlideImage } from '@/lib/cms';
import { resolveCmsAsset, useCmsSection } from '@/lib/cms-content';
import { sanitizeRichInlineHtml } from '@/lib/sanitize';

const AUTO_ADVANCE_MS = 6000;

const fallbackHomeHero = {
  eyebrow: 'Integrated design & construction',
  title: 'Spaces that inspire.<br /><span>Structures that endure.</span>',
  body: 'Integrated design, interiors, construction and EPC solutions that bring ideas to life — from concept to completion.',
  image: defaultSlides[0].src,
};

export function HeroSlideshow() {
  const [slides, setSlides] = useState<SlideImage[]>(defaultSlides);
  const [active, setActive] = useState(0);
  const cmsHero = useCmsSection('home', 'hero', fallbackHomeHero);

  useEffect(() => {
    function refresh() {
      const next = getSlides();
      setSlides(next.length > 0 ? next : defaultSlides);
      setActive((current) => (current >= next.length ? 0 : current));
    }
    refresh();
    return subscribeCms(refresh);
  }, []);

  const hasCmsCustomImage = Boolean(cmsHero.image && cmsHero.image !== fallbackHomeHero.image);

  useEffect(() => {
    if (hasCmsCustomImage || slides.length < 2) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setActive((current) => (current + 1) % slides.length);
      }
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [hasCmsCustomImage, slides.length]);

  const current = slides[active] ?? defaultSlides[0];
  const heroImage = resolveCmsAsset(hasCmsCustomImage ? cmsHero.image : current.src);

  return (
    <section className="hero" id="home" aria-labelledby="hero-title" style={{ '--hero-image': `url("${heroImage}")` } as CSSProperties}>
      <div className="hero-content">
        <p className="eyebrow eyebrow-light">{cmsHero.eyebrow}</p>
        <h1 id="hero-title" dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(cmsHero.title) }} />
        <p className="hero-copy">{cmsHero.body}</p>
        <div className="hero-actions">
          <Link className="button button-primary" href="/projects">Explore our work <span aria-hidden="true">↗</span></Link>
          <button className="button button-outline start-project-button" type="button" onClick={openConsultation}>Start a project <span aria-hidden="true">↗</span></button>
        </div>
        {!hasCmsCustomImage && (
          <div className="hero-pagination" role="tablist" aria-label="Featured project images">
            {slides.map((slide, index) => (
              <button
                className={index === active ? 'current' : undefined}
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={index === active}
                aria-label={`Show hero image: ${slide.name}`}
                onClick={() => setActive(index)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    setActive((index + 1) % slides.length);
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    setActive((index - 1 + slides.length) % slides.length);
                  }
                }}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
