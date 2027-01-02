import Link from 'next/link';
import type { ReactNode } from 'react';
import { sanitizeHref, sanitizeRichInlineHtml } from '@/lib/sanitize';

type CalloutProps = {
  eyebrow: string;
  title: ReactNode;
  body: string;
  actionLabel: string;
  actionHref: string;
};

export function Callout({ eyebrow, title, body, actionLabel, actionHref }: CalloutProps) {
  const safeHref = sanitizeHref(actionHref, '/contact');
  const isStartProject = actionLabel.trim().toLowerCase() === 'start a project';
  return (
    <section className="insight-callout">
      <div className="callout-image" aria-hidden="true" />
      <div className="callout-content">
        <p className="eyebrow eyebrow-light">{eyebrow}</p>
        <h2>{typeof title === 'string' ? <span dangerouslySetInnerHTML={{ __html: sanitizeRichInlineHtml(title) }} /> : title}</h2>
      </div>
      <p className="callout-copy">{body}</p>
      <Link className={`button button-white${isStartProject ? ' start-project-button' : ''}`} href={safeHref}>{actionLabel} <span aria-hidden="true">↗</span></Link>
    </section>
  );
}
