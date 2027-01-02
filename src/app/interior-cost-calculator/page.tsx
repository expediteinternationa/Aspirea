import type { Metadata } from 'next';
import { CostCalculator } from '@/components/sections/CostCalculator';

export const metadata: Metadata = { title: 'Interior Cost Calculator' };

const features = [
  { icon: '▦', title: 'Room-wise Estimation', body: 'Select the rooms and spaces you want to design and get a realistic per-room contribution.' },
  { icon: '◈', title: 'Material & Finish Selection', body: 'Compare Essential, Premium and Luxury packages and see how finishes affect your budget.' },
  { icon: '◔', title: 'Detailed Cost Breakdown', body: 'View subtotal, GST and an estimate distribution across rooms at a glance.' },
  { icon: '▤', title: 'Download PDF Estimate', body: 'Save a summary of your estimate and share it with our design team for a proposal.' },
];

const steps = [
  { n: '1', label: 'Apartment Details', state: 'done' as const },
  { n: '2', label: 'Select Rooms', state: 'active' as const },
  { n: '3', label: 'Choose Package', state: 'active' as const },
  { n: '4', label: 'Customise & Upgrade', state: 'todo' as const },
  { n: '5', label: 'Cost Summary', state: 'todo' as const },
  { n: '6', label: 'Your Details', state: 'todo' as const },
];

export default function CalculatorPage() {
  return (
    <>
      <section className="calc-hero">
        <div className="calc-hero-inner">
          <div className="calc-hero-copy">
            <p className="eyebrow">Aspirea Interiors</p>
            <h1>Interior Cost <span>Calculator</span></h1>
            <p>Plan your dream interiors with a realistic cost estimate. Choose your apartment, rooms and finishes — see your budget take shape instantly.</p>
            <div className="calc-hero-features">
              {features.map((feature) => (
                <article className="calc-hero-feature" key={feature.title}>
                  <span className="calc-hero-icon" aria-hidden="true">{feature.icon}</span>
                  <div>
                    <h2>{feature.title}</h2>
                    <p>{feature.body}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
          <div className="calc-hero-image" role="img" aria-label="Contemporary living room interior" />
        </div>
      </section>

      <div className="calc-steps" aria-label="Calculator steps">
        <ol>
          {steps.map((step) => (
            <li key={step.n} className={`calc-stepbar-item is-${step.state}`}>
              <b aria-hidden="true">{step.state === 'done' ? '✓' : step.n}</b>
              <span>{step.label}</span>
            </li>
          ))}
        </ol>
      </div>

      <section className="page-section">
        <CostCalculator />
      </section>
    </>
  );
}