'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { cms, setIdleExpiredHandler } from '@/lib/cms-client';
import type { CmsUser } from '@/lib/cms-client';
import { AuthPortal } from '@/components/cms/AuthPortal';

const EnterpriseShell = dynamic(
  () => import('@/components/cms/EnterpriseShell').then((mod) => mod.EnterpriseShell),
  { loading: () => <section className="cms-shell"><p className="cms-empty">Loading CMS workspace…</p></section> },
);

/**
 * Unified Sub-Admin and Employee CMS portal at /cmsaspirea.
 * Redirects Main Admin accounts to /admin.
 */
export default function CmsAspireaPage() {
  const [user, setUser] = useState<CmsUser | null>(null);
  const [authNotice, setAuthNotice] = useState('');

  const refreshUser = useCallback(async () => {
    try {
      const res = await cms.me();
      setUser(res.user);
      setAuthNotice('');
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    setIdleExpiredHandler((message) => {
      if (!active) return;
      setAuthNotice(message);
      setUser(null);
    });
    cms
      .me()
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch(() => {
        if (active) setUser(null);
      });
    return () => {
      active = false;
      setIdleExpiredHandler(null);
    };
  }, []);

  useEffect(() => {
    if (user?.role === 'ADMIN' && typeof window !== 'undefined') {
      window.location.replace('/admin/');
    }
  }, [user]);

  const logout = useCallback(async (reason?: string) => {
    await cms.logout().catch(() => undefined);
    setAuthNotice(reason ?? '');
    setUser(null);
  }, []);

  if (!user) {
    return (
      <AuthPortal
        key={authNotice || 'default'}
        portal="cmsaspirea"
        initialNotice={authNotice}
        onAuthenticated={(u) => {
          setAuthNotice('');
          setUser(u);
        }}
      />
    );
  }

  if (user.role === 'ADMIN') {
    return (
      <section className="cms-shell">
        <div className="cms-card cms-login">
          <div className="cms-notice">
            Signed in as Main Admin. Redirecting to <Link className="text-link" href="/admin/">/admin/</Link>…
          </div>
        </div>
      </section>
    );
  }

  return <EnterpriseShell user={user} onLogout={logout} onRefreshUser={refreshUser} />;
}
