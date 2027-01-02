'use client';

import Link from 'next/link';
import { useCmsSection } from '@/lib/cms-content';
import type { BrochureItem } from '@/types';

const fallback: BrochureItem = {
  title: 'Company Brochure',
  pdfUrl: '',
  filename: 'aspirea-brochure.pdf',
};

export function BrochureSection() {
  const data = useCmsSection<BrochureItem>('corporate/ethics', 'brochure', fallback);
  const hasPdf = Boolean(data.pdfUrl);
  return (
    <section className="page-section ethics-brochure">
      <div className="brochure-card">
        <div>
          <p className="eyebrow">Company brochure</p>
          <h2>Download our profile.</h2>
          <p>{hasPdf ? `Official brochure (${data.filename}) available for download.` : 'No brochure has been uploaded yet. Ask an admin to publish the company brochure PDF.'}</p>
        </div>
        {hasPdf ? (
          <Link className="button button-primary" href={data.pdfUrl} target="_blank" rel="noreferrer">
            Download brochure <span aria-hidden="true">↗</span>
          </Link>
        ) : (
          <Link className="button button-primary" href="/contact">
            Request brochure <span aria-hidden="true">↗</span>
          </Link>
        )}
      </div>
    </section>
  );
}
