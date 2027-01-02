'use client';

import { useState } from 'react';
import {
  normalizeSafetyDashboard,
  SAFETY_ICON_OPTIONS,
  type SafetyDashboardData,
  type SafetyIconKey,
  type SafetyMetricItem,
} from '@/lib/safety-dashboard';
import { SafetyIcon } from '@/components/sections/SafetyIcons';

type Props = {
  value: Record<string, unknown>;
  onChange: (next: SafetyDashboardData) => void;
};

export function SafetyDashboardEditor({ value, onChange }: Props) {
  const data = normalizeSafetyDashboard(value);
  const [periodsText, setPeriodsText] = useState(data.periods.join(', '));
  const [editPeriod, setEditPeriod] = useState(data.defaultPeriod || data.periods[0] || 'FY 2026–27');

  const activePeriod = data.periods.includes(editPeriod) ? editPeriod : (data.periods[0] ?? 'FY 2026–27');

  const update = (patch: Partial<SafetyDashboardData>) => {
    onChange({ ...data, ...patch });
  };

  const handlePeriodsChange = (raw: string) => {
    setPeriodsText(raw);
    const parsed = raw.split(',').map((s) => s.trim()).filter(Boolean);
    if (parsed.length > 0) {
      update({
        periods: parsed,
        defaultPeriod: parsed.includes(data.defaultPeriod) ? data.defaultPeriod : parsed[0],
      });
    }
  };

  const updateMetricList = (
    listKey: 'leadingMetrics' | 'laggingMetrics',
    index: number,
    updater: (item: SafetyMetricItem) => SafetyMetricItem,
  ) => {
    const items = [...data[listKey]];
    items[index] = updater(items[index]);
    update({ [listKey]: items });
  };

  const addMetric = (listKey: 'leadingMetrics' | 'laggingMetrics') => {
    const fallbackIcon: SafetyIconKey = listKey === 'leadingMetrics' ? 'clipboard-check' : 'first-aid-kit';
    const nextItem: SafetyMetricItem = {
      icon: fallbackIcon,
      title: 'New Indicator',
      caption: 'Description',
      values: { [activePeriod]: '—' },
    };
    update({ [listKey]: [...data[listKey], nextItem] });
  };

  const removeMetric = (listKey: 'leadingMetrics' | 'laggingMetrics', index: number) => {
    const items = [...data[listKey]];
    items.splice(index, 1);
    update({ [listKey]: items });
  };

  const renderMetricGroup = (label: string, listKey: 'leadingMetrics' | 'laggingMetrics') => (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--navy)' }}>{label}</span>
        <button type="button" onClick={() => addMetric(listKey)} className="cms-button" style={{ fontSize: '10px', padding: '0 10px', minHeight: 28 }}>
          + Add indicator
        </button>
      </div>
      <div style={{ border: '1px solid #dfe8f1', borderRadius: 7, padding: 10, background: '#f7fafd' }}>
        {data[listKey].map((item, i) => (
          <div key={i} style={{ marginBottom: 10, paddingBottom: 10, borderBottom: '1px solid #e6edf4' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '11px', fontWeight: 700, color: 'var(--navy)' }}>
                <span style={{ color: 'var(--blue)', display: 'inline-flex', width: 18, height: 18 }}><SafetyIcon name={item.icon} /></span>
                Card {i + 1}
              </span>
              <button type="button" onClick={() => removeMetric(listKey, i)} className="cms-button cms-button-outline" style={{ fontSize: '10px', padding: '0 8px', minHeight: 26, color: '#8a1c1c' }}>
                Remove
              </button>
            </div>
            <label className="cms-field" style={{ marginBottom: 8 }}>
              Icon
              <select
                value={item.icon}
                onChange={(e) => updateMetricList(listKey, i, (cur) => ({ ...cur, icon: e.target.value as SafetyIconKey }))}
              >
                {SAFETY_ICON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
            <label className="cms-field" style={{ marginBottom: 8 }}>
              Title
              <input
                type="text"
                value={item.title}
                onChange={(e) => updateMetricList(listKey, i, (cur) => ({ ...cur, title: e.target.value }))}
              />
            </label>
            <label className="cms-field" style={{ marginBottom: 8 }}>
              Value ({activePeriod})
              <input
                type="text"
                value={item.values?.[activePeriod] ?? ''}
                placeholder="—"
                onChange={(e) =>
                  updateMetricList(listKey, i, (cur) => ({
                    ...cur,
                    values: { ...(cur.values ?? {}), [activePeriod]: e.target.value },
                  }))
                }
              />
            </label>
            <label className="cms-field" style={{ marginBottom: 4 }}>
              Caption
              <input
                type="text"
                value={item.caption}
                onChange={(e) => updateMetricList(listKey, i, (cur) => ({ ...cur, caption: e.target.value }))}
              />
            </label>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <label className="cms-field" style={{ marginBottom: 8 }}>
        Reporting periods (comma-separated)
        <input
          type="text"
          value={periodsText}
          onChange={(e) => handlePeriodsChange(e.target.value)}
          placeholder="FY 2026–27, FY 2025–26, FY 2024–25"
        />
      </label>

      <div className="cms-grid-2-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 8 }}>
        <label className="cms-field" style={{ marginBottom: 0 }}>
          Default period
          <select value={data.defaultPeriod} onChange={(e) => update({ defaultPeriod: e.target.value })}>
            {data.periods.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </label>
        <label className="cms-field" style={{ marginBottom: 0 }}>
          Edit values for period
          <select value={activePeriod} onChange={(e) => setEditPeriod(e.target.value)}>
            {data.periods.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </label>
      </div>

      <label className="cms-field" style={{ marginBottom: 8 }}>
        Leading tab label
        <input type="text" value={data.leadingTabLabel} onChange={(e) => update({ leadingTabLabel: e.target.value })} />
      </label>
      <label className="cms-field" style={{ marginBottom: 8 }}>
        Leading panel heading
        <input type="text" value={data.leadingHeading} onChange={(e) => update({ leadingHeading: e.target.value })} />
      </label>
      <label className="cms-field" style={{ marginBottom: 8 }}>
        Leading panel subheading
        <input type="text" value={data.leadingSubheading} onChange={(e) => update({ leadingSubheading: e.target.value })} />
      </label>

      {renderMetricGroup('01 / Leading Indicator Cards', 'leadingMetrics')}

      <label className="cms-field" style={{ marginBottom: 8 }}>
        Lagging tab label
        <input type="text" value={data.laggingTabLabel} onChange={(e) => update({ laggingTabLabel: e.target.value })} />
      </label>
      <label className="cms-field" style={{ marginBottom: 8 }}>
        Lagging panel heading
        <input type="text" value={data.laggingHeading} onChange={(e) => update({ laggingHeading: e.target.value })} />
      </label>
      <label className="cms-field" style={{ marginBottom: 8 }}>
        Lagging panel subheading
        <input type="text" value={data.laggingSubheading} onChange={(e) => update({ laggingSubheading: e.target.value })} />
      </label>

      {renderMetricGroup('02 / Lagging Indicator Cards', 'laggingMetrics')}
    </>
  );
}
