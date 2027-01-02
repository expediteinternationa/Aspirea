'use client';

import { DEFAULT_CLIENTS, ClientMarqueeStrip } from '@/components/sections/ClientMarqueeStrip';
import { unwrapList, useCmsSection } from '@/lib/cms-content';
import type { ClientItem } from '@/types';

type SectorItem = { icon?: string; title: string; body: string };

const fallbackSectors: SectorItem[] = [
  { icon: 'residential', title: 'Residential', body: 'Villas · Bungalows\nHomes · Apartments' },
  { icon: 'corporate', title: 'Corporate', body: 'Offices · Workplaces\nCampus spaces' },
  { icon: 'commercial', title: 'Commercial', body: 'Retail · Hospitality\nMixed-use' },
  { icon: 'industrial', title: 'Industrial', body: 'Plants · Warehouses\nUtilities centres' },
  { icon: 'institutional', title: 'Institutional', body: 'Schools · Colleges\nTraining centres' },
];

function SectorSvg({ icon, title }: { icon?: string; title: string }) {
  const key = (icon ?? title).toLowerCase();
  if (key.includes('residen')) {
    return (
      <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 17 18 6l13 11" />
        <path d="M8.5 14.5V30h19V14.5" />
        <path d="M15 30v-8.5h6V30" />
      </svg>
    );
  }
  if (key.includes('corp')) {
    return (
      <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="7" y="6" width="14" height="24" rx="1" />
        <path d="M21 13h8v17h-8" />
        <path d="M11 11h2M15 11h2M11 16h2M15 16h2M11 21h2M15 21h2M24 18h2M24 23h2" />
      </svg>
    );
  }
  if (key.includes('comm')) {
    return (
      <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 12h24l2 5H4l2-5z" />
        <path d="M7 17v13h22V17" />
        <rect x="12" y="21" width="12" height="9" />
      </svg>
    );
  }
  if (key.includes('indust')) {
    return (
      <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 30V16l8 5v-5l8 5v-5l6 3.5V30H5z" />
        <path d="M26 17V7h3v11M11 24h2M17 24h2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 13 18 6l14 7H4z" />
      <path d="M8 13v13M14.5 13v13M21.5 13v13M28 13v13M5 26h26M4 30h28" />
    </svg>
  );
}

export function HomeSectorsAndClients() {
  const sectorsRaw = useCmsSection<unknown>('home', 'sectors', { items: fallbackSectors });
  const clientsRaw = useCmsSection<unknown>('home', 'clients', { clients: DEFAULT_CLIENTS });

  const sectors = unwrapList<SectorItem>(sectorsRaw, 'items', fallbackSectors);
  const clients = unwrapList<ClientItem>(clientsRaw, 'clients', DEFAULT_CLIENTS);

  return (
    <section className="section sector-client-section">
      <div className="sector-row" id="sectors">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Sectors we serve</p>
            <h2>
              Diverse expertise
              <br />
              across industries.
            </h2>
          </div>
        </div>
        <div className="sector-list">
          {sectors.map((sec, idx) => (
            <div key={`${sec.title}-${idx}`}>
              <span className="sector-svg-wrap" aria-hidden="true">
                <SectorSvg icon={sec.icon} title={sec.title} />
              </span>
              <strong>{sec.title}</strong>
              <small>
                {String(sec.body ?? '')
                  .split('\n')
                  .map((line, i) => (
                    <span className="sector-line" key={i}>
                      {line}
                      {i === 0 ? <br /> : null}
                    </span>
                  ))}
              </small>
            </div>
          ))}
        </div>
      </div>

      <ClientMarqueeStrip clients={clients} />
    </section>
  );
}
