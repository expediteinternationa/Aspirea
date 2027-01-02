'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import { resolveCmsAsset, useCmsSection } from '@/lib/cms-content';
import { sanitizeHref } from '@/lib/sanitize';
import type { CodeOfConduct as CodeOfConductType } from '@/types';

const fallback: CodeOfConductType = {
  eyebrow: 'Code of conduct booklet',
  title: 'Aspirea Code of Conduct',
  body: 'Our commitment to ethical, lawful and responsible business practices.',
  videoTitle: 'Aspirea Code of Conduct',
  videoSubtitle: 'Our Principles in Action',
  videoPoster: '/images/ethics/ethics-hero.jpg',
  videoUrl: '/videos/code-of-conduct.mp4',
  bookletTitle: 'Aspirea Code of Conduct Booklet',
  bookletBody: 'Our commitment to ethical, lawful and responsible business practices.',
  pdfUrl: '/reports/ethics/code-of-conduct-booklet.pdf',
  buttonLabel: 'Download Booklet (PDF)',
};

export function CodeOfConduct() {
  const data = useCmsSection<CodeOfConductType>('corporate/ethics', 'code-of-conduct', fallback);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  const videoSrc = resolveCmsAsset(data.videoUrl || fallback.videoUrl);
  const posterSrc = resolveCmsAsset(data.videoPoster || fallback.videoPoster);
  const pdfSrc = sanitizeHref(resolveCmsAsset(data.pdfUrl || fallback.pdfUrl), '');
  const vTitle = data.videoTitle || data.title || fallback.videoTitle;
  const vSub = data.videoSubtitle || 'Our Principles in Action';
  const bTitle = data.bookletTitle || 'Aspirea Code of Conduct Booklet';
  const bBody = data.bookletBody || data.body || fallback.bookletBody;

  function startVideo() {
    setPlaying(true);
    const el = videoRef.current;
    if (el) void el.play().catch(() => undefined);
  }

  return (
    <section className="page-section ethics-conduct-band">
      <div className="conduct-grid">
        {/* Left: Interactive Code of Conduct Video Card */}
        <div className="conduct-video-card">
          <video
            ref={videoRef}
            controls
            preload="metadata"
            poster={posterSrc}
            src={videoSrc}
            onPlay={() => setPlaying(true)}
            aria-label={vTitle}
            className="conduct-video-el"
          />
          {!playing && (
            <button type="button" onClick={startVideo} className="conduct-video-overlay" aria-label={`Play ${vTitle}`}>
              <div className="conduct-video-meta">
                <strong>{vTitle}</strong>
                <span>{vSub}</span>
              </div>
              <span className="conduct-play-circle" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor" width="24" height="24">
                  <path d="M8 5.5v13l10.5-6.5L8 5.5z" />
                </svg>
              </span>
            </button>
          )}
        </div>

        {/* Right: Code of Conduct Booklet Cover + Download PDF */}
        <div className="conduct-booklet-card">
          <div className="conduct-booklet-mock" aria-hidden="true">
            <div className="conduct-booklet-logo">
              <Image src="/logos/aspirea-logo.png" alt="" width={110} height={22} unoptimized />
            </div>
            <div className="conduct-booklet-cover-title">
              Code of
              <br />
              Conduct
            </div>
            <div className="conduct-booklet-cover-foot" style={{ backgroundImage: `url("${posterSrc}")` }} />
          </div>

          <div className="conduct-booklet-copy">
            <h2>{bTitle}</h2>
            <p>{bBody}</p>
            {pdfSrc ? (
              <a className="button button-primary conduct-pdf-btn" href={pdfSrc} target="_blank" rel="noreferrer" download>
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16" aria-hidden="true">
                  <path d="M10 3v10m0 0-3.5-3.5M10 13l3.5-3.5M4 16h12" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>{data.buttonLabel || 'Download Booklet (PDF)'}</span>
              </a>
            ) : (
              <span className="text-link">Booklet PDF unavailable</span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
