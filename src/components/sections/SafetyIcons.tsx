import type { SafetyIconKey } from '@/lib/safety-dashboard';

export function SafetyIcon({ name }: { name: SafetyIconKey }) {
  const common = {
    viewBox: '0 0 28 28',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'safety-metric-svg',
    'aria-hidden': true,
  };

  switch (name) {
    case 'graduation-cap':
      return (
        <svg {...common}>
          <path d="M3 11.5 14 6l11 5.5-11 5.5-11-5.5z" />
          <path d="M7.5 14v5c0 1.8 2.9 3.2 6.5 3.2s6.5-1.4 6.5-3.2v-5" />
          <path d="M24 12v6.5" />
        </svg>
      );
    case 'clipboard-check':
      return (
        <svg {...common}>
          <rect x="6" y="5" width="16" height="19" rx="2.2" />
          <path d="M10.5 5V3.5h7V5" />
          <path d="m9.5 11.5 1.5 1.5 2.5-2.5M15.5 12h3.5M9.5 16.5l1.5 1.5 2.5-2.5M15.5 17h3.5" />
        </svg>
      );
    case 'warning-triangle':
      return (
        <svg {...common}>
          <path d="M12.5 5.2 4.1 20.5A1.6 1.6 0 0 0 5.5 22.8h17a1.6 1.6 0 0 0 1.4-2.3L15.5 5.2a1.7 1.7 0 0 0-3 0z" />
          <path d="M14 11v5" />
          <circle cx="14" cy="19" r=".9" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'hard-hat':
      return (
        <svg {...common}>
          <path d="M5.5 17.5a8.5 8.5 0 0 1 17 0" />
          <path d="M11.5 9.3V7a2.5 2.5 0 0 1 5 0v2.3" />
          <path d="M3.5 17.5h21a1.5 1.5 0 0 1 0 3h-21a1.5 1.5 0 0 1 0-3z" />
        </svg>
      );
    case 'people-group':
      return (
        <svg {...common}>
          <circle cx="14" cy="9" r="3" />
          <path d="M8.5 21.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5" />
          <circle cx="6.8" cy="11" r="2.2" />
          <path d="M3 21.5c0-2.3 1.7-3.9 3.8-3.9" />
          <circle cx="21.2" cy="11" r="2.2" />
          <path d="M25 21.5c0-2.3-1.7-3.9-3.8-3.9" />
        </svg>
      );
    case 'gear':
      return (
        <svg {...common}>
          <circle cx="14" cy="14" r="3.4" />
          <path d="M14 4.5v2.2m0 14.6v2.2m6.7-16.2-1.6 1.6M8.9 19.1l-1.6 1.6M23.5 14h-2.2M6.7 14H4.5m16.2 6.7-1.6-1.6M8.9 8.9 7.3 7.3" />
          <circle cx="14" cy="14" r="7.2" />
        </svg>
      );
    case 'first-aid-kit':
      return (
        <svg {...common}>
          <rect x="4" y="8" width="20" height="15" rx="2.5" />
          <path d="M10 8V5.8A1.8 1.8 0 0 1 11.8 4h4.4A1.8 1.8 0 0 1 18 5.8V8" />
          <path d="M14 12.2v6.6M10.7 15.5h6.6" />
        </svg>
      );
    case 'medical-doc':
      return (
        <svg {...common}>
          <path d="M7 4h9.5L21 8.5V23a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 23V5.5A1.5 1.5 0 0 1 7 4z" />
          <path d="M16 4v5h5" />
          <path d="M13.2 13v5.5M10.5 15.8H16" />
        </svg>
      );
    case 'calendar-one':
      return (
        <svg {...common}>
          <rect x="4.5" y="6.5" width="19" height="17" rx="2.5" />
          <path d="M4.5 11.5h19M9.5 4.2v3.5M18.5 4.2v3.5" />
          <path d="M13 15l1.3-1v5.5M12.3 19.5h3.8" />
        </svg>
      );
    case 'worker-helmet':
      return (
        <svg {...common}>
          <path d="M9 11.5a5 5 0 0 1 10 0" />
          <path d="M7.5 11.5h13" />
          <path d="M10 11.5v2.2a4 4 0 0 0 8 0v-2.2" />
          <path d="M6.5 23.5c0-3.4 3.4-5.5 7.5-5.5s7.5 2.1 7.5 5.5" />
        </svg>
      );
    case 'bandage':
      return (
        <svg {...common}>
          <rect x="5.2" y="10.2" width="17.6" height="7.6" rx="3.8" transform="rotate(-38 14 14)" />
          <path d="m11.5 11.5 5 5M14 14h.01M12.5 15.5h.01M15.5 12.5h.01" />
        </svg>
      );
    case 'calendar-x':
      return (
        <svg {...common}>
          <rect x="4.5" y="6.5" width="19" height="17" rx="2.5" />
          <path d="M4.5 11.5h19M9.5 4.2v3.5M18.5 4.2v3.5" />
          <path d="m11.2 14.8 5.6 5.6M16.8 14.8l-5.6 5.6" />
        </svg>
      );
  }
}
