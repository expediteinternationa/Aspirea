import type { CSSProperties, ReactNode } from 'react';
import { resolveCmsAsset } from '@/lib/cms-asset';
import { sanitizeRichInlineHtml } from '@/lib/sanitize';

type PageHeroProps = {
  eyebrow: string;
  title: ReactNode;
  body: string;
  image: string;
  className?: string;
  children?: ReactNode;
};

export function PageHero({ eyebrow, title, body, image, className, children }: PageHeroProps) {
  const resolved = resolveCmsAsset(image);
  return (
    <section className={`hero hero-inner${className ? ` ${className}` : ''}`} style={{ '--hero-image': `url("${resolved}")` } as CSSProperties}>
      <div className="hero-content">
        <p className="eyebrow eyebrow-light">{eyebrow}</p>
        <h1>{typeof title === 'string' ? <span dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(title) }} /> : title}</h1>
        <p className="hero-copy">{body}</p>
        {children}
      </div>
    </section>
  );
}
