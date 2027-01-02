'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { MouseEvent } from 'react';
import { navGroups } from '@/data/site';
import { openConsultation } from '@/lib/cms';
import { sanitizeHref } from '@/lib/sanitize';
import { Brand } from '@/components/ui/Brand';

const directLinks = [
  { label: 'Projects', href: '/projects' },
  { label: 'News Room', href: '/news-room' },
  { label: 'Careers', href: '/careers' },
  { label: 'Vendor Partner', href: '/vendor-partner' },
  { label: 'Contact Us', href: '/contact' },
];

const cmsApiBase = (process.env.NEXT_PUBLIC_CMS_API ?? '').replace(/\/$/, '');

const normalizePath = (path: string) => (path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path);

const isRouteActive = (pathname: string, href: string) => {
  if (href.includes('#')) return false;
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
};

export function Header() {
  const pathname = normalizePath(usePathname() ?? '/');
  const [openOn, setOpenOn] = useState<string | null>(null);
  const [navLinks, setNavLinks] = useState(directLinks);
  const isOpen = openOn === pathname;

  useEffect(() => {
    document.querySelectorAll('details.nav-dropdown[open]').forEach((details) => details.removeAttribute('open'));
  }, [pathname]);

  useEffect(() => {
    if (!cmsApiBase) return;
    let active = true;
    fetch(`${cmsApiBase}/api/public/navigation`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('HTTP error'))))
      .then((data: { items?: { label: string; href: string; sortOrder?: number; visible?: boolean | number }[] }) => {
        if (!active || !Array.isArray(data.items) || data.items.length === 0) return;
        const dynamic = data.items
          .filter((item) => Boolean(item.visible) && item.href && item.href !== '/')
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
          .map((item) => ({ label: item.label, href: sanitizeHref(item.href, '') }))
          .filter((item) => Boolean(item.href));
        if (dynamic.length > 0) setNavLinks(dynamic);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleDocumentClick(event: Event) {
      const target = event.target as Node | null;
      if (!target) return;
      document.querySelectorAll<HTMLDetailsElement>('details.nav-dropdown[open]').forEach((details) => {
        if (!details.contains(target)) details.removeAttribute('open');
      });
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        document.querySelectorAll<HTMLDetailsElement>('details.nav-dropdown[open]').forEach((details) => details.removeAttribute('open'));
        setOpenOn(null);
      }
    }

    function handleFocusIn(event: FocusEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      document.querySelectorAll<HTMLDetailsElement>('details.nav-dropdown[open]').forEach((details) => {
        if (!details.contains(target)) details.removeAttribute('open');
      });
    }

    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', handleFocusIn);
    return () => {
      document.removeEventListener('click', handleDocumentClick);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', handleFocusIn);
    };
  }, []);

  function closeNavigation() {
    setOpenOn(null);
  }

  function handleDropdownLinkClick(event: MouseEvent<HTMLAnchorElement>) {
    event.currentTarget.closest('details')?.removeAttribute('open');
    setOpenOn(null);
  }

  return (
    <header className="site-header sticky top-0 z-20 bg-white">
      <Brand />
      <button
        className="menu-toggle"
        type="button"
        aria-expanded={isOpen}
        aria-controls="site-nav"
        aria-label={isOpen ? 'Close navigation' : 'Open navigation'}
        onClick={() => setOpenOn(isOpen ? null : pathname)}
      >
        <span /><span /><span />
      </button>
      <nav className={`site-nav${isOpen ? ' is-open' : ''}`} id="site-nav" aria-label="Main navigation">
        <Link className={`nav-link${isRouteActive(pathname, '/') ? ' active' : ''}`} href="/" onClick={closeNavigation}>Home</Link>
        {navGroups.map((group) => {
          const groupActive = group.items.some((item) => isRouteActive(pathname, item.href));
          return (
            <details className="nav-dropdown" name="primary-nav" key={group.label}>
              <summary className={groupActive ? 'active' : undefined}>
                {group.label}
                <span className="nav-chevron" aria-hidden="true">
                  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
                </span>
              </summary>
              <div className="dropdown-panel">
                {group.items.map((item) => (
                  <Link key={item.href} href={item.href} className={isRouteActive(pathname, item.href) ? 'active' : undefined} onClick={handleDropdownLinkClick}>{item.label}</Link>
                ))}
              </div>
            </details>
          );
        })}
        {navLinks.map((link) => (
          <Link key={link.href} className={`nav-link${isRouteActive(pathname, link.href) ? ' active' : ''}`} href={link.href} onClick={closeNavigation}>{link.label}</Link>
        ))}
        <button className="button button-primary nav-cta" type="button" onClick={() => { closeNavigation(); openConsultation(); }}>Let’s talk <span aria-hidden="true">↗</span></button>
      </nav>
    </header>
  );
}
