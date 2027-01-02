export type SafetyIconKey =
  | 'graduation-cap'
  | 'clipboard-check'
  | 'warning-triangle'
  | 'hard-hat'
  | 'people-group'
  | 'gear'
  | 'first-aid-kit'
  | 'medical-doc'
  | 'calendar-one'
  | 'worker-helmet'
  | 'bandage'
  | 'calendar-x';

export type SafetyMetricItem = {
  icon: SafetyIconKey;
  title: string;
  caption: string;
  values: Record<string, string>;
};

export type SafetyDashboardData = {
  periods: string[];
  defaultPeriod: string;
  leadingTabLabel: string;
  laggingTabLabel: string;
  leadingHeading: string;
  leadingSubheading: string;
  laggingHeading: string;
  laggingSubheading: string;
  leadingMetrics: SafetyMetricItem[];
  laggingMetrics: SafetyMetricItem[];
};

export const SAFETY_ICON_OPTIONS: { value: SafetyIconKey; label: string }[] = [
  { value: 'graduation-cap', label: 'Graduation Cap (Training)' },
  { value: 'clipboard-check', label: 'Clipboard Check (Inspections)' },
  { value: 'warning-triangle', label: 'Warning Triangle (Hazards)' },
  { value: 'hard-hat', label: 'Hard Hat (PPE Compliance)' },
  { value: 'people-group', label: 'People Group (Induction)' },
  { value: 'gear', label: 'Gear (Corrective Actions)' },
  { value: 'first-aid-kit', label: 'First Aid Kit (TRIR)' },
  { value: 'medical-doc', label: 'Medical Document (LTIFR)' },
  { value: 'calendar-one', label: 'Calendar 1 (Severity Rate)' },
  { value: 'worker-helmet', label: 'Worker Helmet (Incidents)' },
  { value: 'bandage', label: 'Bandage (Lost Time Injuries)' },
  { value: 'calendar-x', label: 'Calendar X (Lost Workdays)' },
];

export const defaultSafetyDashboard: SafetyDashboardData = {
  periods: ['FY 2026–27', 'FY 2025–26', 'FY 2024–25'],
  defaultPeriod: 'FY 2026–27',
  leadingTabLabel: '01 Leading Indicators',
  laggingTabLabel: '02 Lagging Indicators',
  leadingHeading: '01 / Leading Indicators',
  leadingSubheading: 'Measuring proactive actions that prevent incidents.',
  laggingHeading: '02 / Lagging Indicators',
  laggingSubheading: 'Measuring safety outcomes and performance.',
  leadingMetrics: [
    { icon: 'graduation-cap', title: 'Safety Training Hours', caption: 'Hours delivered', values: { 'FY 2026–27': '—' } },
    { icon: 'clipboard-check', title: 'Safety Inspections', caption: 'Inspections completed', values: { 'FY 2026–27': '—' } },
    { icon: 'warning-triangle', title: 'Hazards & Near Misses', caption: 'Reports received', values: { 'FY 2026–27': '—' } },
    { icon: 'hard-hat', title: 'PPE Compliance', caption: 'Verified compliance', values: { 'FY 2026–27': '—' } },
    { icon: 'people-group', title: 'Safety Induction', caption: 'Workforce coverage', values: { 'FY 2026–27': '—' } },
    { icon: 'gear', title: 'Corrective Actions', caption: 'Actions closed', values: { 'FY 2026–27': '—' } },
  ],
  laggingMetrics: [
    { icon: 'first-aid-kit', title: 'TRIR', caption: 'Total Recordable Incident Rate', values: { 'FY 2026–27': '—' } },
    { icon: 'medical-doc', title: 'LTIFR', caption: 'Lost Time Injury Frequency Rate', values: { 'FY 2026–27': '—' } },
    { icon: 'calendar-one', title: 'Severity Rate', caption: 'Lost workdays per million hours', values: { 'FY 2026–27': '—' } },
    { icon: 'worker-helmet', title: 'Recordable Incidents', caption: 'Total cases', values: { 'FY 2026–27': '—' } },
    { icon: 'bandage', title: 'Lost Time Injuries', caption: 'Total cases', values: { 'FY 2026–27': '—' } },
    { icon: 'calendar-x', title: 'Lost Workdays', caption: 'Total days', values: { 'FY 2026–27': '—' } },
  ],
};

function normalizeItems(raw: unknown, fallback: SafetyMetricItem[]): SafetyMetricItem[] {
  if (!Array.isArray(raw)) return fallback;
  return raw.map((entry, idx) => {
    const obj = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const fb = fallback[idx] ?? fallback[0];
    const iconRaw = String(obj.icon ?? fb?.icon ?? 'clipboard-check') as SafetyIconKey;
    const validIcon = SAFETY_ICON_OPTIONS.some((o) => o.value === iconRaw) ? iconRaw : (fb?.icon ?? 'clipboard-check');
    const values =
      obj.values && typeof obj.values === 'object' && !Array.isArray(obj.values)
        ? Object.fromEntries(Object.entries(obj.values as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '')]))
        : { ...(fb?.values ?? {}) };
    return {
      icon: validIcon,
      title: String(obj.title ?? fb?.title ?? ''),
      caption: String(obj.caption ?? fb?.caption ?? ''),
      values,
    };
  });
}

export function normalizeSafetyDashboard(raw: unknown): SafetyDashboardData {
  if (!raw || typeof raw !== 'object') return defaultSafetyDashboard;
  const o = raw as Record<string, unknown>;
  const periods =
    Array.isArray(o.periods) && o.periods.length > 0
      ? o.periods.map((p) => String(p).trim()).filter(Boolean)
      : defaultSafetyDashboard.periods;
  const defaultPeriod =
    typeof o.defaultPeriod === 'string' && periods.includes(o.defaultPeriod)
      ? o.defaultPeriod
      : periods[0] ?? defaultSafetyDashboard.defaultPeriod;

  return {
    periods,
    defaultPeriod,
    leadingTabLabel: String(o.leadingTabLabel ?? defaultSafetyDashboard.leadingTabLabel),
    laggingTabLabel: String(o.laggingTabLabel ?? defaultSafetyDashboard.laggingTabLabel),
    leadingHeading: String(o.leadingHeading ?? defaultSafetyDashboard.leadingHeading),
    leadingSubheading: String(o.leadingSubheading ?? defaultSafetyDashboard.leadingSubheading),
    laggingHeading: String(o.laggingHeading ?? defaultSafetyDashboard.laggingHeading),
    laggingSubheading: String(o.laggingSubheading ?? defaultSafetyDashboard.laggingSubheading),
    leadingMetrics: normalizeItems(o.leadingMetrics, defaultSafetyDashboard.leadingMetrics),
    laggingMetrics: normalizeItems(o.laggingMetrics, defaultSafetyDashboard.laggingMetrics),
  };
}
