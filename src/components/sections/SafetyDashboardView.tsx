'use client';

import { useState } from 'react';
import type { SafetyDashboardData, SafetyMetricItem } from '@/lib/safety-dashboard';
import { SafetyIcon } from '@/components/sections/SafetyIcons';

export function SafetyDashboardView({
  data,
  compact = false,
}: {
  data: SafetyDashboardData;
  compact?: boolean;
}) {
  const [period, setPeriod] = useState(data.defaultPeriod || data.periods[0] || 'FY 2026–27');
  const [activeGroup, setActiveGroup] = useState<'leading' | 'lagging'>('leading');

  const selectedPeriod = data.periods.includes(period) ? period : (data.periods[0] ?? 'FY 2026–27');

  const valueFor = (item: SafetyMetricItem) => {
    const raw = item.values?.[selectedPeriod];
    return raw && raw.trim() ? raw.trim() : '—';
  };

  return (
    <div className={compact ? 'safety-board safety-board-compact' : 'safety-board'}>
      <div className="safety-board-head">
        <label className="safety-period-control">
          <span>SELECT REPORTING PERIOD</span>
          <select value={selectedPeriod} onChange={(event) => setPeriod(event.target.value)}>
            {data.periods.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        </label>

        <div className="safety-segmented-tabs" role="tablist" aria-label="Safety indicator groups">
          <button
            id="safety-tab-leading"
            type="button"
            role="tab"
            aria-controls="safety-panel-leading"
            aria-selected={activeGroup === 'leading'}
            tabIndex={activeGroup === 'leading' ? 0 : -1}
            className={activeGroup === 'leading' ? 'is-active' : undefined}
            onClick={() => setActiveGroup('leading')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                setActiveGroup('lagging');
                document.getElementById('safety-tab-lagging')?.focus();
              }
            }}
          >
            {data.leadingTabLabel}
          </button>
          <button
            id="safety-tab-lagging"
            type="button"
            role="tab"
            aria-controls="safety-panel-lagging"
            aria-selected={activeGroup === 'lagging'}
            tabIndex={activeGroup === 'lagging' ? 0 : -1}
            className={activeGroup === 'lagging' ? 'is-active' : undefined}
            onClick={() => setActiveGroup('lagging')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                setActiveGroup('leading');
                document.getElementById('safety-tab-leading')?.focus();
              }
            }}
          >
            {data.laggingTabLabel}
          </button>
        </div>
      </div>

      <div className="safety-panels">
        <section
          id="safety-panel-leading"
          role="tabpanel"
          aria-labelledby="safety-tab-leading"
          className={`safety-panel${activeGroup === 'leading' ? ' is-highlighted is-active-panel' : ''}`}
        >
          <header className="safety-panel-head">
            <h3>{data.leadingHeading}</h3>
            <p>{data.leadingSubheading}</p>
          </header>
          <div className="safety-panel-grid">
            {data.leadingMetrics.map((metric, idx) => (
              <article className="safety-metric-card" key={`${metric.title}-${idx}`}>
                <span className="safety-metric-icon">
                  <SafetyIcon name={metric.icon} />
                </span>
                <h4>{metric.title}</h4>
                <strong>{valueFor(metric)}</strong>
                <p>{metric.caption}</p>
              </article>
            ))}
          </div>
        </section>

        <section
          id="safety-panel-lagging"
          role="tabpanel"
          aria-labelledby="safety-tab-lagging"
          className={`safety-panel${activeGroup === 'lagging' ? ' is-highlighted is-active-panel' : ''}`}
        >
          <header className="safety-panel-head">
            <h3>{data.laggingHeading}</h3>
            <p>{data.laggingSubheading}</p>
          </header>
          <div className="safety-panel-grid">
            {data.laggingMetrics.map((metric, idx) => (
              <article className="safety-metric-card" key={`${metric.title}-${idx}`}>
                <span className="safety-metric-icon">
                  <SafetyIcon name={metric.icon} />
                </span>
                <h4>{metric.title}</h4>
                <strong>{valueFor(metric)}</strong>
                <p>{metric.caption}</p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
