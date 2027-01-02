'use client';

import { usePathname } from 'next/navigation';
import { Footer } from '@/components/layout/Footer';

export function RouteAwareFooter() {
  const pathname = usePathname();
  if (pathname === '/admin' || pathname.startsWith('/admin/') || pathname === '/cmsaspirea' || pathname.startsWith('/cmsaspirea/')) {
    return null;
  }
  return <Footer />;
}
