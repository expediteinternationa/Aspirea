'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { CONSULTATION_EVENT } from '@/lib/cms';

const ContactForm = dynamic(() => import('@/components/forms/ContactForm').then((mod) => mod.ContactForm), {
  loading: () => <p style={{ color: '#414b60', fontSize: 13 }}>Loading enquiry form...</p>,
});

export function ConsultationDialog() {
  const [isOpen, setIsOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    function open() {
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setIsOpen(true);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusables = [...dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )];
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    window.addEventListener(CONSULTATION_EVENT, open);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener(CONSULTATION_EVENT, open);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = isOpen ? 'hidden' : '';
    if (isOpen) {
      const id = window.setTimeout(() => closeBtnRef.current?.focus(), 0);
      return () => {
        window.clearTimeout(id);
        document.body.style.overflow = '';
      };
    }
    if (openerRef.current && openerRef.current.isConnected) {
      openerRef.current.focus();
      openerRef.current = null;
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="consultation-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) setIsOpen(false);
      }}
    >
      <div className="modal-card" ref={dialogRef}>
        <button ref={closeBtnRef} className="modal-close" type="button" aria-label="Close consultation form" onClick={() => setIsOpen(false)}>×</button>
        <p className="eyebrow">Let’s talk</p>
        <h2 id="consultation-title">Request a consultation</h2>
        <p>Tell us what you are planning. Verify your email address with the OTP, share your mobile number, and our team will follow up shortly.</p>
        <ContactForm source="CONSULTATION_MODAL" />
      </div>
    </div>
  );
}
