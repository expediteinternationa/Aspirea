'use client';

import { useEffect, useRef, useState } from 'react';
import { cms } from '@/lib/cms-client';
import type { NotificationRow } from '@/lib/cms-client';

export function NotificationBell({
  notifications,
  onReload,
}: {
  notifications: NotificationRow[];
  onReload: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const unread = notifications.filter((n) => !n.isRead).length;

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (wrapRef.current && e.target instanceof Node && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function markOne(id: string) {
    await cms.markNotificationRead(id).catch(() => undefined);
    await onReload();
  }

  async function markAll() {
    await cms.markAllNotificationsRead().catch(() => undefined);
    await onReload();
  }

  return (
    <div style={{ position: 'relative' }} ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="cms-button cms-button-outline"
        style={{ minHeight: 36, padding: '0 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
        aria-label="Notifications"
        aria-expanded={open}
      >
        <span>Notifications</span>
        {unread > 0 && (
          <span style={{ background: '#dc2626', color: '#fff', borderRadius: 99, padding: '1px 7px', fontSize: 10, fontWeight: 800 }}>
            {unread}
          </span>
        )}
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            right: 0,
            top: 44,
            width: 340,
            maxWidth: '90vw',
            maxHeight: 420,
            overflowY: 'auto',
            background: '#fff',
            border: '1px solid #dbe4ef',
            borderRadius: 10,
            boxShadow: '0 18px 40px rgba(15, 23, 42, 0.14)',
            zIndex: 50,
            padding: 14,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <strong style={{ fontSize: 13, color: 'var(--navy)' }}>Notifications ({unread} unread)</strong>
            {unread > 0 && (
              <button type="button" onClick={markAll} style={{ border: 0, background: 'none', color: 'var(--blue)', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                Mark all read
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p style={{ margin: 0, fontSize: 12, color: '#475569' }}>No notifications yet.</p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => !n.isRead && void markOne(n.id)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid #e2e8f0',
                    background: n.isRead ? '#fff' : '#eff6ff',
                    cursor: n.isRead ? 'default' : 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 3 }}>
                    <strong style={{ fontSize: 12, color: 'var(--navy)' }}>{n.title}</strong>
                    {!n.isRead && <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--blue)', flexShrink: 0, marginTop: 4 }} />}
                  </div>
                  <p style={{ margin: '0 0 4px', fontSize: 11.5, color: '#475569' }}>{n.message}</p>
                  <span style={{ fontSize: 10, color: '#475569' }}>{new Date(n.createdAt).toLocaleString()}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
