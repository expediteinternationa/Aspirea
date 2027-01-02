'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { cms, setIdleExpiredHandler } from '@/lib/cms-client';
import type { CmsUser } from '@/lib/cms-client';
import { AuthPortal } from '@/components/cms/AuthPortal';

const EnterpriseShell = dynamic(
  () => import('@/components/cms/EnterpriseShell').then((mod) => mod.EnterpriseShell),
  { loading: () => <section className="cms-shell"><p className="cms-empty">Loading CMS console…</p></section> },
);

export default function AdminPage() {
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

  const logout = useCallback(async (reason?: string) => {
    await cms.logout().catch(() => undefined);
    setAuthNotice(reason ?? '');
    setUser(null);
  }, []);

  if (!user) {
    return (
      <AuthPortal
        key={authNotice || 'default'}
        portal="admin"
        initialNotice={authNotice}
        onAuthenticated={(u) => {
          setAuthNotice('');
          setUser(u);
        }}
      />
    );
  }

  if (user.role !== 'ADMIN') {
    return (
      <section className="cms-shell">
        <div className="cms-card cms-login" role="alert">
          <p className="eyebrow" style={{ color: '#991b1b' }}>Unauthorized · Access Blocked</p>
          <h1 style={{ marginTop: 4, fontSize: 22 }}>Main Admin Access Only</h1>
          <p style={{ color: '#475569', fontSize: 13 }}>
            Your account (<strong>{user.email}</strong> · {user.role}) is not permitted to access the Main Admin dashboard at <code>/admin</code>.
          </p>
          <div className="cms-actions">
            <Link href="/cmsaspirea/" className="cms-button" style={{ display: 'inline-flex', alignItems: 'center' }}>
              Open CMS Portal (/cmsaspirea)
            </Link>
            <button type="button" className="cms-button cms-button-outline" onClick={() => void logout()}>
              Sign out
            </button>
          </div>
        </div>
      </section>
    );
  }

  return <EnterpriseShell user={user} onLogout={logout} onRefreshUser={refreshUser} />;
}
