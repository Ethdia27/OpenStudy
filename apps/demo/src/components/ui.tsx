import type { Confidence, TopicAttention, Trend } from '@openstudy/core';
import type { ReactNode } from 'react';

const ICONS = {
  overview: 'M4 13h6V4H4zM14 20h6V4h-6zM4 20h6v-3H4z',
  subjects: 'M5 4h10l4 4v12H5zM9 12h6M9 16h6',
  topics: 'M4 18l5-6 4 3 7-9',
  history: 'M12 7v5l3 2M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4',
  priorities: 'M5 6h14M5 12h9M5 18h5',
  planner: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  import: 'M12 4v11M8 11l4 4 4-4M4 20h16',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  up: 'M6 17L17 7M9 7h8v8',
  down: 'M6 7l11 10M17 9v8H9',
  flat: 'M4 12h15M14 7l5 5-5 5',
  unknown: 'M6 12h.01M12 12h.01M18 12h.01',
  warning: 'M12 4l9 16H3zM12 10v4M12 17h.01',
  watch: 'M12 8v5M12 16h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
  check: 'M5 12l5 5 9-10',
  close: 'M6 6l12 12M18 6L6 18',
  menu: 'M4 7h16M4 12h16M4 17h16',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
  moon: 'M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10',
};
export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

const TRENDS: Record<Trend['direction'], { icon: IconName; label: string }> = {
  improving: { icon: 'up', label: 'Improving' },
  declining: { icon: 'down', label: 'Declining' },
  stable: { icon: 'flat', label: 'Stable' },
  insufficient_data: { icon: 'unknown', label: 'Too little data' },
};

export function TrendLabel({ trend }: { trend: Trend }) {
  const { icon, label } = TRENDS[trend.direction];
  return (
    <span className={`label trend-${trend.direction}`} title={trend.explanation}>
      <Icon name={icon} />
      {label}
    </span>
  );
}

const STATUSES: Record<TopicAttention['status'], { icon: IconName; label: string }> = {
  needs_attention: { icon: 'warning', label: 'Needs attention' },
  watch: { icon: 'watch', label: 'Watch' },
  on_track: { icon: 'check', label: 'On track' },
  not_enough_evidence: { icon: 'unknown', label: 'Not enough evidence' },
};

export function StatusLabel({ status }: { status: TopicAttention['status'] }) {
  const { icon, label } = STATUSES[status];
  return (
    <span className={`label status-${status}`}>
      <Icon name={icon} />
      {label}
    </span>
  );
}

const CONFIDENCE = {
  none: { bars: 0, label: 'No data' },
  low: { bars: 1, label: 'Low' },
  medium: { bars: 2, label: 'Medium' },
  high: { bars: 3, label: 'High' },
};

export function ConfidenceLabel({ confidence }: { confidence: Confidence }) {
  const { bars, label } = CONFIDENCE[confidence.level];
  return (
    <span className="label" title={confidence.explanation}>
      <span className="confidence-bars" aria-hidden="true">
        {[1, 2, 3].map((bar) => (
          <i key={bar} className={bar <= bars ? 'on' : ''} />
        ))}
      </span>
      {label}
    </span>
  );
}

export function PageHeader({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {children && <p className="muted">{children}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}

export function Card({
  title,
  link,
  children,
  className = '',
}: {
  title?: string;
  link?: { href: string; label: string };
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {title && (
        <div className="card-header">
          <h2>{title}</h2>
          {link && <a href={link.href}>{link.label}</a>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
