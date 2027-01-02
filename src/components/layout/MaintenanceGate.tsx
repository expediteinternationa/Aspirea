'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useCmsSettings } from '@/lib/cms-content';

export function MaintenanceGate({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const isCmsRoute = pathname.startsWith('/admin') || pathname.startsWith('/cmsaspirea');
  const settings = useCmsSettings();

  if (!isCmsRoute && settings?.maintenanceMode) {
    return (
      <section className="page-section" style={{ minHeight: '55vh', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
        <div className="cms-card" style={{ maxWidth: 560 }}>
          <p className="eyebrow">Scheduled maintenance</p>
          <h1 style={{ fontSize: 'clamp(28px, 3vw, 38px)', marginBottom: 12 }}>We will be right back.</h1>
          <p style={{ margin: 0, color: '#414b60', fontSize: 15 }}>
            {settings.maintenanceMessage || 'We are updating our website.'}
          </p>
        </div>
      </section>
    );
  }

  return <>{children}</>;
}
