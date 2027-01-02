'use client';

import { useState } from 'react';
import { useCmsSection } from '@/lib/cms-content';
import { defaultSafetyDashboard, normalizeSafetyDashboard } from '@/lib/safety-dashboard';
import { SafetyDashboardView } from '@/components/sections/SafetyDashboardView';

type Inputs = {
  hoursWorked: string;
  recordableIncidents: string;
  lostTimeInjuries: string;
  lostWorkdays: string;
  workersTrained: string;
  workersInScope: string;
  inspectionsCompleted: string;
  inspectionsPlanned: string;
  actionsClosed: string;
  actionsDue: string;
};

const blankInputs: Inputs = {
  hoursWorked: '',
  recordableIncidents: '',
  lostTimeInjuries: '',
  lostWorkdays: '',
  workersTrained: '',
  workersInScope: '',
  inspectionsCompleted: '',
  inspectionsPlanned: '',
  actionsClosed: '',
  actionsDue: '',
};

const num = (value: string) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

const calc = {
  trir: (incidents: number, hours: number) => (hours > 0 ? (incidents * 200_000) / hours : 0),
  ltifr: (injuries: number, hours: number) => (hours > 0 ? (injuries * 1_000_000) / hours : 0),
  severityRate: (days: number, hours: number) => (hours > 0 ? (days * 1_000_000) / hours : 0),
  trainingCoverage: (trained: number, scope: number) => (scope > 0 ? (trained / scope) * 100 : 0),
  inspectionCompletion: (completed: number, planned: number) => (planned > 0 ? (completed / planned) * 100 : 0),
  actionClosure: (closed: number, due: number) => (due > 0 ? (closed / due) * 100 : 0),
};

const format = (value: number, digits = 2) => (value > 0 ? value.toFixed(digits) : '—');
const percent = (value: number) => (value > 0 ? `${value.toFixed(1)}%` : '—');

export function SafetyDashboard() {
  const raw = useCmsSection<unknown>('corporate/safety-performance', 'safety-dashboard', defaultSafetyDashboard);
  const dashboard = normalizeSafetyDashboard(raw);
  const [calcPeriod, setCalcPeriod] = useState(dashboard.defaultPeriod || dashboard.periods[0] || 'FY 2026–27');
  const [inputs, setInputs] = useState<Inputs>(blankInputs);

  const activeCalcPeriod = dashboard.periods.includes(calcPeriod) ? calcPeriod : (dashboard.periods[0] ?? 'FY 2026–27');
  const hours = num(inputs.hoursWorked);
  const results = [
    { label: 'TRIR', value: format(calc.trir(num(inputs.recordableIncidents), hours)), formula: 'Recordable incidents × 200,000 ÷ hours worked' },
    { label: 'LTIFR', value: format(calc.ltifr(num(inputs.lostTimeInjuries), hours)), formula: 'Lost time injuries × 1,000,000 ÷ hours worked' },
    { label: 'Severity Rate', value: format(calc.severityRate(num(inputs.lostWorkdays), hours)), formula: 'Lost workdays × 1,000,000 ÷ hours worked' },
    { label: 'Training Coverage', value: percent(calc.trainingCoverage(num(inputs.workersTrained), num(inputs.workersInScope))), formula: 'Workers trained ÷ workers in scope × 100' },
    { label: 'Inspection Completion', value: percent(calc.inspectionCompletion(num(inputs.inspectionsCompleted), num(inputs.inspectionsPlanned))), formula: 'Inspections completed ÷ inspections planned × 100' },
    { label: 'Action Closure', value: percent(calc.actionClosure(num(inputs.actionsClosed), num(inputs.actionsDue))), formula: 'Actions closed ÷ actions due × 100' },
  ];

  const update = (key: keyof Inputs, value: string) => {
    setInputs((current) => ({ ...current, [key]: value.replace(/[^\d.]/g, '').slice(0, 12) }));
  };

  return (
    <>
      <SafetyDashboardView data={dashboard} />

      <div className="safety-calc">
        <div className="safety-calc-head">
          <p className="eyebrow">Safety metrics calculator</p>
          <h3>Compute the standard safety indicators.</h3>
          <p>Enter verified EHS figures for {activeCalcPeriod}. The formulas follow the standard definitions shown beside the result table.</p>
          <div style={{ marginTop: 10 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 11, fontWeight: 700, color: 'var(--navy)' }}>
              Calculator period
              <select
                value={activeCalcPeriod}
                onChange={(event) => setCalcPeriod(event.target.value)}
                style={{ minHeight: 34, padding: '4px 10px', border: '1px solid var(--line)', borderRadius: 5, background: '#fff', color: 'var(--ink)' }}
              >
                {dashboard.periods.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <div className="safety-calc-grid">
          {([
            ['hoursWorked', 'Total hours worked'],
            ['recordableIncidents', 'Recordable incidents'],
            ['lostTimeInjuries', 'Lost time injuries'],
            ['lostWorkdays', 'Lost workdays'],
            ['workersTrained', 'Workers trained'],
            ['workersInScope', 'Workers in scope'],
            ['inspectionsCompleted', 'Inspections completed'],
            ['inspectionsPlanned', 'Inspections planned'],
            ['actionsClosed', 'Actions closed'],
            ['actionsDue', 'Actions due'],
          ] as [keyof Inputs, string][]).map(([key, label]) => (
            <label key={key}>{label}
              <input inputMode="decimal" value={inputs[key]} onChange={(event) => update(key, event.target.value)} placeholder="0" />
            </label>
          ))}
        </div>
        <div className="data-table safety-formula-table">
          <div className="head"><b>Metric</b><b>Formula</b><b>{activeCalcPeriod} result</b></div>
          {results.map((result) => (
            <div key={result.label}><span>{result.label}</span><span>{result.formula}</span><span>{result.value}</span></div>
          ))}
        </div>
        <div className="notice">Results update instantly from the figures entered above. If a denominator is zero, the indicator shows “—”. Final reporting values require validation against company EHS records.</div>
      </div>
    </>
  );
}
