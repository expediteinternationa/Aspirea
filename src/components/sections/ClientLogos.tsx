'use client';

import { DEFAULT_CLIENTS, ClientMarqueeStrip } from '@/components/sections/ClientMarqueeStrip';
import { unwrapList, useCmsSection } from '@/lib/cms-content';
import type { ClientItem } from '@/types';

export function ClientLogos() {
  const homeRaw = useCmsSection<unknown>('home', 'clients', { clients: DEFAULT_CLIENTS });
  const awardsRaw = useCmsSection<unknown>('corporate/awards', 'clients', null);

  const homeClients = unwrapList<ClientItem>(homeRaw, 'clients', DEFAULT_CLIENTS);
  const clients = unwrapList<ClientItem>(awardsRaw, 'clients', homeClients);

  return (
    <section className="page-section ethics-clients">
      <ClientMarqueeStrip
        eyebrow="01. Our Clients"
        headingHtml="Trusted by leading <br />organisations."
        clients={clients}
        className="awards-client-strip"
      />
    </section>
  );
}
