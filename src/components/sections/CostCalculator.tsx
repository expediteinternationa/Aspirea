'use client';

import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { EmailOtpControl, useEmailOtpRequired } from '@/components/forms/EmailOtpControl';
import { PhoneInputControl } from '@/components/forms/PhoneInputControl';
import { createId, getEnquiries, saveEnquiries } from '@/lib/cms';
import { hasConfiguredCmsApi, submitPublicEnquiry } from '@/lib/cms-client';
import { logClientEvent } from '@/lib/logger';
import { parseAndValidateMobile } from '@/lib/phone';

type PackageId = 'essential' | 'premium' | 'luxury';
type ProjectType = 'new' | 'renovation';

type RoomId = 'living' | 'dining' | 'kitchen' | 'master' | 'bedroom2' | 'bedroom3' | 'bathrooms' | 'balcony';
type Room = { id: RoomId; label: string; image: string; base: number; share: number };

const apartmentTypes = ['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Villa'];
const cities = ['Kolkata', 'Ranchi', 'Jamshedpur', 'Angul', 'Suri', 'Other'];

const rooms: Room[] = [
  { id: 'living', label: 'Living Room', image: '/images/stock/interior-living.jpg', base: 5400, share: 20 },
  { id: 'dining', label: 'Dining', image: '/images/project-details/workplace-interior.webp', base: 1400, share: 7 },
  { id: 'kitchen', label: 'Kitchen', image: '/images/services/service-overview.webp', base: 4200, share: 19 },
  { id: 'master', label: 'Master Bedroom', image: '/images/project-details/private-residence.webp', base: 4100, share: 17 },
  { id: 'bedroom2', label: 'Bedroom 2', image: '/images/interior-feature.jpg', base: 3100, share: 12 },
  { id: 'bedroom3', label: 'Bedroom 3', image: '/images/about-interior.jpg', base: 2900, share: 10 },
  { id: 'bathrooms', label: 'Bathrooms (2 Nos.)', image: '/images/stock/corporate-office.jpg', base: 2400, share: 10 },
  { id: 'balcony', label: 'Balcony / Utility', image: '/images/services/renovation.webp', base: 1100, share: 5 },
];

const packages: { id: PackageId; name: string; rate: number; blurb: string; popular?: boolean }[] = [
  { id: 'essential', name: 'Essential', rate: 1850, blurb: 'Functional, durable and cost-efficient.' },
  { id: 'premium', name: 'Premium', rate: 2450, blurb: 'Modern finishes, better materials and greater detailing.', popular: true },
  { id: 'luxury', name: 'Luxury', rate: 3250, blurb: 'High-end materials, custom design and bespoke detailing.' },
];

type Upgrade = { label: string; options: string[]; pct?: number };

const upgrades: Upgrade[] = [
  { label: 'Modular Kitchen', options: ['Basic Finish', 'Acrylic Finish with Quartz Top'], pct: 4 },
  { label: 'Wardrobes', options: ['Laminate', 'Laminate with Soft Close'], pct: 3 },
  { label: 'False Ceiling', options: ['Plain', 'Gypsum with Cove Lighting'], pct: 3 },
  { label: 'Flooring (Rooms)', options: ['Vitrified Tiles', 'Premium Vitrified', 'Engineered Wood'], pct: 4 },
  { label: 'Wall Finish / Paint', options: ['Standard Emulsion', 'Premium Emulsion (Washable)'], pct: 2 },
  { label: 'Lighting', options: ['Standard', 'LED + Decorative Lights'], pct: 3 },
  { label: 'Bathroom Fit-out', options: ['Basic', 'Mid-Premium', 'Premium Jaquar / Equivalent'], pct: 4 },
  { label: 'Additional Works', options: ['None', 'Civil & Electrical Modifications'], pct: 5 },
];

const costPalette = ['#1b4f9c', '#3a7bd5', '#58a95b', '#f0a43a', '#d84d3e', '#8a6fc0', '#9bb0c9'];

const GST_RATE = 0.18;
const LABOUR_WEEKS_FLAT = 8;

const currency = (value: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value);

export function CostCalculator() {
  const { otpRequired } = useEmailOtpRequired();
  const [apartment, setApartment] = useState('3 BHK');
  const [carpetArea, setCarpetArea] = useState('1200');
  const [city, setCity] = useState('Kolkata');
  const [projectType, setProjectType] = useState<ProjectType>('new');
  const [selectedRooms, setSelectedRooms] = useState<RoomId[]>(rooms.map((room) => room.id));
  const [pkg, setPkg] = useState<PackageId>('premium');
  const [choices, setChoices] = useState<string[]>(upgrades.map((upgrade) => upgrade.options[0]));
  const [quoteCountryCode, setQuoteCountryCode] = useState('+91');
  const [quoteMobile, setQuoteMobile] = useState('');
  const [quoteEmail, setQuoteEmail] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [emailVerificationToken, setEmailVerificationToken] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formError, setFormError] = useState('');

  const activePackage = packages.find((item) => item.id === pkg)!;
  const area = Math.max(0, Number(carpetArea) || 0);
  const selected = useMemo(() => rooms.filter((room) => selectedRooms.includes(room.id)), [selectedRooms]);

  const result = useMemo(() => {
    const areaRate = activePackage.rate * (projectType === 'renovation' ? 0.9 : 1);
    const roomBaseTotal = selected.reduce((sum, room) => sum + room.base, 0);
    const upgradePct = upgrades.reduce((sum, upgrade, index) => {
      const optIdx = upgrade.options.indexOf(choices[index]);
      if (optIdx <= 0) return sum;
      const multiplier = optIdx === 1 ? 1 : 1.5;
      return sum + Math.round((upgrade.pct ?? 0) * multiplier);
    }, 0);
    const subtotal = Math.round((area * areaRate + roomBaseTotal) * (1 + upgradePct / 100));
    const gst = Math.round(subtotal * GST_RATE);
    const total = subtotal + gst;

    // Distribute subtotal cleanly across selected rooms so summary rows and donut percentages sum to subtotal & 100%
    const rows: { id: RoomId; label: string; cost: number }[] = [];
    let allocated = 0;
    for (let idx = 0; idx < selected.length; idx += 1) {
      const room = selected[idx];
      const exactCost = roomBaseTotal > 0 ? (room.base / roomBaseTotal) * subtotal : 0;
      const cost = idx === selected.length - 1 ? Math.max(0, subtotal - allocated) : Math.round(exactCost);
      allocated += cost;
      rows.push({ id: room.id, label: room.label, cost });
    }

    const exactShares = selected.map((room) => (roomBaseTotal > 0 ? (room.base / roomBaseTotal) * 100 : 0));
    const floored = exactShares.map((s) => Math.floor(s));
    let remainder = selected.length > 0 ? 100 - floored.reduce((a, b) => a + b, 0) : 0;
    const order = exactShares
      .map((s, idx) => ({ idx, frac: s - floored[idx] }))
      .sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < order.length && remainder > 0; i += 1) {
      floored[order[i].idx] += 1;
      remainder -= 1;
    }
    const distribution = selected.map((room, idx) => ({
      label: room.label,
      value: floored[idx] ?? 0,
    }));

    const timeline = `${LABOUR_WEEKS_FLAT} – ${LABOUR_WEEKS_FLAT + 2} weeks`;
    return { subtotal, gst, total, rows, distribution, timeline, upgradePct };
  }, [area, activePackage.rate, projectType, selected, choices]);

  function toggleRoom(id: RoomId) {
    setSelectedRooms((current) => (current.includes(id) ? current.filter((room) => room !== id) : [...current, id]));
  }

  function setChoice(index: number, value: string) {
    setChoices((current) => current.map((item, i) => (i === index ? value : item)));
  }

  async function applyForEstimate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = (form.elements.namedItem('name') as HTMLInputElement | null)?.value?.trim() ?? '';
    const trimmedEmail = quoteEmail.trim();
    const location = (form.elements.namedItem('location') as HTMLSelectElement | null)?.value ?? city;
    if (name.length < 2) {
      setFormError('Please add your name so our team can reach you.');
      setFormNote('');
      return;
    }
    const phoneCheck = parseAndValidateMobile(quoteCountryCode, quoteMobile);
    if (!phoneCheck.ok) {
      setFormError(phoneCheck.error);
      setFormNote('');
      return;
    }
    if (!trimmedEmail.includes('@')) {
      setFormError('Please enter a valid email address.');
      setFormNote('');
      return;
    }
    const isEmailVerified = Boolean(emailVerificationToken) && verifiedEmail.trim().toLowerCase() === trimmedEmail.toLowerCase();
    if (otpRequired && !isEmailVerified) {
      setFormError('Please verify your email address with the Email OTP before requesting your quotation.');
      setFormNote('');
      return;
    }
    setFormError('');
    const summaryMsg = `${apartment} · ${area} sq.ft. · ${location} · ${projectType === 'new' ? 'New Apartment' : 'Renovation'} · ${activePackage.name} package · Estimate: ${currency(result.total)} · Timeline: ${result.timeline}`;
    let refText = '';
    if (hasConfiguredCmsApi()) {
      try {
        const res = await submitPublicEnquiry({
          fullName: name,
          email: trimmedEmail,
          phone: phoneCheck.formattedPhone,
          mobileNumber: phoneCheck.mobileNumber,
          countryCode: phoneCheck.countryCode,
          service: 'Interior Cost Calculator',
          message: summaryMsg,
          source: 'COST_CALCULATOR',
          pageUrl: typeof window !== 'undefined' ? window.location.pathname : '/interior-cost-calculator',
          emailVerificationToken: isEmailVerified ? emailVerificationToken : undefined,
          metadata: { apartment, area, location, projectType, package: activePackage.id, total: result.total },
        });
        refText = ` Reference: ${res.referenceCode}.`;
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Could not submit quotation request.');
        return;
      }
    }
    saveEnquiries([
      {
        id: createId('enq'),
        createdAt: new Date().toISOString(),
        fullName: name,
        email: trimmedEmail,
        phone: phoneCheck.formattedPhone,
        company: '',
        service: 'Interior Cost Calculator',
        message: summaryMsg,
      },
      ...getEnquiries(),
    ]);
    setFormNote(`Thank you, ${name}. Your estimate summary (${currency(result.total)} for ${apartment}, ${area} sq.ft.) has been recorded.${refText}`);
    logClientEvent('calculator.estimate_requested', 'Interior cost estimate requested', {
      attributes: { apartment, area, location, projectType, package: activePackage.id, total: result.total },
    });
    form.reset();
    setQuoteCountryCode('+91');
    setQuoteMobile('');
    setQuoteEmail('');
    setVerifiedEmail('');
    setEmailVerificationToken('');
  }

  const downloadSummary = () => {
    const lines = [
      'ASPIREA — Interior Cost Estimate',
      `Apartment: ${apartment} | Carpet area: ${area} sq.ft. | City: ${city}`,
      `Project type: ${projectType === 'new' ? 'New Apartment' : 'Renovation'}`,
      `Package: ${activePackage.name} (${currency(activePackage.rate)} per sq.ft.)`,
      'Rooms: ' + (selected.map((room) => room.label).join(', ') || '—'),
      `Subtotal: ${currency(result.subtotal)}`,
      `GST (18%): ${currency(result.gst)}`,
      `Estimated project cost: ${currency(result.total)}`,
      `Estimated timeline: ${result.timeline}`,
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'aspirea-interior-estimate.txt';
    link.click();
    URL.revokeObjectURL(url);
    logClientEvent('calculator.estimate_downloaded', 'Downloaded interior cost estimate summary', {
      attributes: { apartment, area, package: activePackage.id, total: result.total },
    });
  };

  return (
    <div className="calc-shell">
      <div className="calc-grid">
        <section className="calc-card">
          <h2><span className="calc-step">1</span>Apartment Details</h2>
          <label>Apartment Type
            <select value={apartment} onChange={(event) => setApartment(event.target.value)}>
              {apartmentTypes.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label>Carpet Area (sq.ft.)
            <input inputMode="numeric" value={carpetArea} onChange={(event) => setCarpetArea(event.target.value.replace(/\D/g, '').slice(0, 5))} />
          </label>
          <label>City / Location
            <select value={city} onChange={(event) => setCity(event.target.value)}>
              {cities.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
            <legend className="calc-radio-label">Project Type</legend>
            <div className="calc-radios">
              <label><input type="radio" name="project-type" checked={projectType === 'new'} onChange={() => setProjectType('new')} /> New Apartment</label>
              <label><input type="radio" name="project-type" checked={projectType === 'renovation'} onChange={() => setProjectType('renovation')} /> Renovation</label>
            </div>
          </fieldset>
        </section>

        <section className="calc-card">
          <h2><span className="calc-step">2</span>Select Rooms for Interior Work</h2>
          <p>Choose the spaces you want to include in your estimate.</p>
          <div className="calc-room-grid">
            {rooms.map((room) => (
              <label key={room.id} className={`calc-room${selectedRooms.includes(room.id) ? ' selected' : ''}`}>
                <input type="checkbox" checked={selectedRooms.includes(room.id)} onChange={() => toggleRoom(room.id)} />
                <span className="calc-room-image" style={{ backgroundImage: `url("${room.image}")` } as CSSProperties} aria-hidden="true" />
                <span className="calc-room-name">{room.label}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="calc-card">
          <h2><span className="calc-step">3</span>Choose Your Finish Package</h2>
          <p>Three curated packages to match your style and budget.</p>
          <div className="calc-packages">
            {packages.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`calc-package${pkg === item.id ? ' selected' : ''}`}
                onClick={() => setPkg(item.id)}
                aria-pressed={pkg === item.id}
              >
                {item.popular && <span className="calc-badge">Most Popular</span>}
                <strong>{item.name}</strong>
                <small>{item.blurb}</small>
                <span className="calc-rate">{currency(item.rate)}<em>per sq.ft. (approx.)</em></span>
                <span className="calc-radio-dot" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>

        <section className="calc-card calc-upgrades">
          <h2><span className="calc-step">4</span>Customise &amp; Upgrade (Optional)</h2>
          <p>Personalise key elements for a more accurate estimate.</p>
          <div className="calc-upgrade-list">
            {upgrades.map((upgrade, index) => (
              <label key={upgrade.label}>{upgrade.label}
                <select value={choices[index]} onChange={(event) => setChoice(index, event.target.value)}>
                  {upgrade.options.map((option) => <option key={option}>{option}</option>)}
                </select>
              </label>
            ))}
          </div>
        </section>

        <section className="calc-card" id="calc-summary">
          <h2><span className="calc-step">5</span>Estimated Cost Summary</h2>
          <p>Room-wise interior estimate ({activePackage.name} package{result.upgradePct > 0 ? ` · +${result.upgradePct}% upgrades` : ''}).</p>
          <table className="calc-table">
            <thead><tr><th>Space / Work Scope</th><th>Estimated Cost (₹)</th></tr></thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.id}><td>{row.label}</td><td align="right">{row.cost.toLocaleString('en-IN')}</td></tr>
              ))}
              {selected.length === 0 && (
                <tr><td>Base Interior Finish Scope ({area} sq.ft.)</td><td align="right">{result.subtotal.toLocaleString('en-IN')}</td></tr>
              )}
            </tbody>
          </table>
          <div className="calc-totals">
            <span>Subtotal</span><b>{currency(result.subtotal)}</b>
            <span>GST (18%)</span><b>{currency(result.gst)}</b>
          </div>
          <div className="calc-grand"><span>Estimated Project Cost</span><strong>{currency(result.total)}</strong></div>
          <p className="calc-note">Indicative estimate only. Final scope, quantities and cost are confirmed after a site visit and detailed design.</p>
        </section>

        <aside className="calc-card calc-distribution">
          <h2>Cost Distribution</h2>
          <div className="calc-donut" style={{
            background: (() => {
              const stops: string[] = [];
              let offset = 0;
              result.distribution.forEach((item, index) => {
                const end = Math.min(100, offset + item.value);
                stops.push(`${costPalette[index % costPalette.length]} ${offset}% ${end}%`);
                offset = end;
              });
              if (offset < 100) stops.push(`#e3ecf5 ${offset}% 100%`);
              return `conic-gradient(${stops.join(', ')})`;
            })() as CSSProperties['background'],
          }}>
            <div className="calc-donut-center">
              <strong>{currency(result.total)}</strong>
              <span>Estimated</span>
            </div>
          </div>
          <ul className="calc-legend">
            {result.distribution.map((item, index) => (
              <li key={item.label}><i style={{ background: costPalette[index % costPalette.length] }} />{item.label}<b>{item.value}%</b></li>
            ))}
          </ul>
          <div className="calc-meta-row">
            <div><b>Estimated Timeline</b><span>{result.timeline}</span></div>
            <div><b>Warranty</b><span>Up to 5 Years</span></div>
          </div>
        </aside>
      </div>

      <div className="calc-cta-band" id="calc-quote">
        <div>
          <h2>Get a Detailed Estimate &amp; Consultation</h2>
          <p>Share your details and our design team will get in touch with a customised proposal.</p>
          <form className="calc-request" onSubmit={applyForEstimate} noValidate>
            <input name="name" placeholder="Your Name *" aria-label="Your name" aria-invalid={Boolean(formError) || undefined} />
            <PhoneInputControl
              compact
              countryCode={quoteCountryCode}
              onCountryCodeChange={setQuoteCountryCode}
              phone={quoteMobile}
              onPhoneChange={setQuoteMobile}
              inputName="mobile"
              label="Mobile number *"
              hasError={Boolean(formError)}
            />
            <EmailOtpControl
              compact
              email={quoteEmail}
              onEmailChange={setQuoteEmail}
              verifiedEmail={verifiedEmail}
              verificationToken={emailVerificationToken}
              onVerified={(addr, token) => {
                setVerifiedEmail(addr);
                setEmailVerificationToken(token);
              }}
              onResetVerification={() => {
                setVerifiedEmail('');
                setEmailVerificationToken('');
              }}
              otpRequired={otpRequired}
              label="Email ID *"
              placeholder="Email ID *"
              hasError={Boolean(formError)}
            />
            <select name="location" aria-label="Project location">
              {cities.map((item) => <option key={item}>{item}</option>)}
            </select>
            <button className="button button-primary" type="submit">Request Detailed Quotation <span aria-hidden="true">↗</span></button>
          </form>
          {formError && <div className="form-error" role="alert" style={{ marginTop: 10 }}>{formError}</div>}
          {formNote && <div className="form-success" role="status" style={{ marginTop: 10 }}>{formNote}</div>}
        </div>
        <div className="calc-download">
          <p className="eyebrow">Interior package brochure</p>
          <h2>Download Interior Solutions</h2>
          <p>Get detailed inclusions, material options and sample designs for all three packages.</p>
          <button className="button button-white" type="button" onClick={downloadSummary}>Download Estimate <span aria-hidden="true">↓</span></button>
          <Link className="text-link" href="/contact">Or talk to our team <span aria-hidden="true">↗</span></Link>
        </div>
      </div>

      <div className="calc-mobile-sticky" aria-label="Live interior estimate summary">
        <div>
          <small>{activePackage.name} · {selected.length} rooms</small>
          <strong>{currency(result.total)}</strong>
        </div>
        <div className="calc-mobile-sticky-actions">
          <a className="button button-outline button-small" href="#calc-summary">Breakdown</a>
          <a className="button button-primary button-small" href="#calc-quote">Get Quote</a>
        </div>
      </div>
    </div>
  );
}

export default CostCalculator;