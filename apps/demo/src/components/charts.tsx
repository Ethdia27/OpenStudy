import { addDays, daysBetween, toCalendarDay } from '@openstudy/core';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { longDate, monthStarts, percent, shortDate, signed } from '../format.js';

export interface LineSeries {
  name: string;
  /** A CSS colour, normally one of the chart variables. */
  color: string;
  points: { date: string; value: number }[];
  /** Draw only dots, for individual results behind a line. */
  dotsOnly?: boolean;
}

const HEIGHT = 260;
const MARGIN = { top: 12, bottom: 28, left: 46 };
const TICKS = [0, 25, 50, 75, 100];

/** Follows the width of an element, so text in the chart is never scaled. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Percentages over time, with a crosshair, keyboard access and a table view. */
export function LineChart({
  series,
  title,
  description,
}: {
  series: LineSeries[];
  title: string;
  description?: ReactNode;
}) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<string | null>(null);
  const [showTable, setShowTable] = useState(false);
  const titleId = useId();

  const lines = series
    .filter((item) => item.points.length > 0)
    .map((item) => ({
      ...item,
      points: item.points.map((point) => ({ ...point, date: toCalendarDay(point.date) })),
    }));
  const dates = [
    ...new Set(lines.flatMap((item) => item.points.map((point) => point.date))),
  ].sort();

  const header = (
    <div className="chart-header">
      <div>
        <h2 id={titleId}>{title}</h2>
        {description && <p className="muted">{description}</p>}
      </div>
      {dates.length > 0 && (
        <button className="button quiet" onClick={() => setShowTable(!showTable)}>
          {showTable ? 'Show chart' : 'Show table'}
        </button>
      )}
    </div>
  );
  if (dates.length === 0) {
    return (
      <figure className="chart">
        {header}
        <p className="empty">There are no results to plot yet.</p>
      </figure>
    );
  }

  // A single day still needs a span to be placed on the axis.
  const first = dates.length > 1 ? dates[0]! : addDays(dates[0]!, -7);
  const last = dates.length > 1 ? dates.at(-1)! : addDays(dates[0]!, 7);
  const span = daysBetween(first, last);
  const named = lines.filter((item) => !item.dotsOnly);
  const labels = named.length > 1 && width > 560 ? placeLabels(named) : [];
  const right = labels.length > 0 ? 148 : 16;
  const plotWidth = Math.max(80, width - MARGIN.left - right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (date: string) => MARGIN.left + (daysBetween(first, date) / span) * plotWidth;
  const y = (value: number) => MARGIN.top + (1 - value / 100) * plotHeight;

  /** Each line's value on a day: the latest one known by then. */
  const valuesOn = (date: string) =>
    lines.flatMap((item) => {
      const point = item.dotsOnly
        ? item.points.find((candidate) => candidate.date === date)
        : item.points.findLast((candidate) => candidate.date <= date);
      return point ? [{ name: item.name, color: item.color, value: point.value }] : [];
    });

  const follow = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const target = event.clientX - box.left;
    setActive(
      dates.reduce((best, date) =>
        Math.abs(x(date) - target) < Math.abs(x(best) - target) ? date : best,
      ),
    );
  };
  const step = (event: KeyboardEvent) => {
    const change = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (event.key === 'Escape') setActive(null);
    if (!change) return;
    event.preventDefault();
    const index = active ? dates.indexOf(active) : dates.length - 1 - change;
    setActive(dates[Math.min(dates.length - 1, Math.max(0, index + change))]!);
  };

  const allMonths = monthStarts(first, last);
  const every = Math.ceil(allMonths.length / Math.max(2, Math.floor(plotWidth / 70)));
  const months = allMonths.filter((_, index) => index % every === 0);

  return (
    <figure className="chart" aria-labelledby={titleId}>
      {header}
      {lines.length > 1 && (
        <ul className="legend">
          {lines.map((item) => (
            <li key={item.name}>
              <i
                className={item.dotsOnly ? 'key-dot' : 'key-line'}
                style={{ background: item.color }}
              />
              {item.name}
            </li>
          ))}
        </ul>
      )}
      {showTable ? (
        <div className="table-scroll chart-table" tabIndex={0} role="region" aria-label={title}>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                {lines.map((item) => (
                  <th key={item.name} className="number">
                    {item.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dates.toReversed().map((date) => {
                const values = new Map(valuesOn(date).map((item) => [item.name, item.value]));
                return (
                  <tr key={date}>
                    <td>{longDate(date)}</td>
                    {lines.map((item) => (
                      <td key={item.name} className="number">
                        {percent(values.get(item.name) ?? null)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="plot" ref={ref}>
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`${title}. Use the left and right arrow keys to read values.`}
            tabIndex={0}
            onPointerMove={follow}
            onPointerLeave={() => setActive(null)}
            onKeyDown={step}
            onBlur={() => setActive(null)}
          >
            {TICKS.map((tick) => (
              <g key={tick}>
                <line
                  className={tick === 0 ? 'axis' : 'grid'}
                  x1={MARGIN.left}
                  x2={MARGIN.left + plotWidth}
                  y1={y(tick)}
                  y2={y(tick)}
                />
                <text className="tick" x={MARGIN.left - 8} y={y(tick) + 4} textAnchor="end">
                  {tick}%
                </text>
              </g>
            ))}
            {(months.length > 0 ? months : [dates[0]!]).map((date) => (
              <text key={date} className="tick" x={x(date)} y={HEIGHT - 8} textAnchor="middle">
                {months.length > 0 ? shortDate(date).split(' ')[1] : shortDate(date)}
              </text>
            ))}
            {active && (
              <line
                className="crosshair"
                x1={x(active)}
                x2={x(active)}
                y1={MARGIN.top}
                y2={MARGIN.top + plotHeight}
              />
            )}
            {lines.map((item) =>
              item.dotsOnly ? (
                item.points.map((point, index) => (
                  <circle
                    key={index}
                    className="dot"
                    cx={x(point.date)}
                    cy={y(point.value)}
                    r={4}
                    fill={item.color}
                  />
                ))
              ) : (
                <g key={item.name}>
                  <path
                    className="line"
                    stroke={item.color}
                    d={item.points
                      .map(
                        (point, index) => `${index ? 'L' : 'M'}${x(point.date)},${y(point.value)}`,
                      )
                      .join('')}
                  />
                  <circle
                    className="dot"
                    cx={x(item.points.at(-1)!.date)}
                    cy={y(item.points.at(-1)!.value)}
                    r={4.5}
                    fill={item.color}
                  />
                </g>
              ),
            )}
            {active &&
              valuesOn(active).map((item) => (
                <circle
                  key={item.name}
                  className="dot"
                  cx={x(active)}
                  cy={y(item.value)}
                  r={5}
                  fill={item.color}
                />
              ))}
            {labels.map((label) => (
              <g key={label.name}>
                <path
                  className="leader"
                  d={`M${x(label.date) + 7},${y(label.value)}L${MARGIN.left + plotWidth + 14},${y(label.position)}`}
                />
                <text
                  className="end-label"
                  x={MARGIN.left + plotWidth + 18}
                  y={y(label.position) + 4}
                >
                  {label.name}
                </text>
              </g>
            ))}
          </svg>
          {active && (
            <div
              className="tooltip"
              role="status"
              style={
                x(active) > width / 2 ? { right: width - x(active) + 12 } : { left: x(active) + 12 }
              }
            >
              <div className="muted">{longDate(active)}</div>
              {valuesOn(active).map((item) => (
                <div key={item.name} className="tooltip-row">
                  <i className="key-line" style={{ background: item.color }} />
                  <strong>{percent(item.value)}</strong>
                  <span>{item.name}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

/** Spreads labels at the line ends so that they do not overlap. */
function placeLabels(lines: LineSeries[]) {
  // Naming only some lines would mislead, so with too many the legend does it alone.
  if (lines.length > 6) return [];
  const gap = 8; // percentage points, about 18 pixels
  const labels = lines
    .map((item) => {
      const end = item.points.at(-1)!;
      const name = item.name.length > 20 ? `${item.name.slice(0, 19)}…` : item.name;
      return { name, date: end.date, value: end.value, position: end.value };
    })
    .sort((a, b) => b.value - a.value);
  // Down from the top so that none overlap, then up again if the last fell off the chart.
  for (let i = 1; i < labels.length; i++) {
    labels[i]!.position = Math.min(labels[i]!.position, labels[i - 1]!.position - gap);
  }
  for (let i = labels.length - 1, floor = 0; i >= 0; i--, floor += gap) {
    labels[i]!.position = Math.max(labels[i]!.position, floor);
  }
  return labels;
}

/** A line without axes, to sit beside the figure it describes. */
export function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const low = Math.min(...values);
  const range = Math.max(10, Math.max(...values) - low);
  const at = (value: number, index: number) =>
    `${2 + (index / (values.length - 1)) * 112},${30 - ((value - low) / range) * 26}`;
  const [endX, endY] = at(values.at(-1)!, values.length - 1).split(',');
  return (
    <svg className="sparkline" viewBox="0 0 120 34" aria-hidden="true">
      <polyline points={values.map(at).join(' ')} stroke={color} />
      <circle cx={endX} cy={endY} r={3.5} fill={color} />
    </svg>
  );
}

export interface ChangeRow {
  key: string;
  label: string;
  detail: string;
  link: string;
  change: number;
}

/** Gains and losses either side of zero. */
export function ChangeBars({ rows }: { rows: ChangeRow[] }) {
  const largest = Math.max(5, ...rows.map((row) => Math.abs(row.change)));
  return (
    <ul className="change-bars">
      {rows.map((row) => {
        // A change that rounds to zero is shown as none, matching the number beside it.
        const size = Math.round(row.change) === 0 ? 0 : (Math.abs(row.change) / largest) * 50;
        const rising = row.change >= 0;
        return (
          <li key={row.key} title={`${row.label}: ${signed(row.change)} points`}>
            <a href={row.link}>
              {row.label}
              <span className="muted">{row.detail}</span>
            </a>
            <span className="change-track" aria-hidden="true">
              <i
                className={rising ? 'gain' : 'loss'}
                style={{ width: `${size}%`, left: rising ? '50%' : `${50 - size}%` }}
              />
            </span>
            <span className="number">
              {signed(row.change)}
              <span className="visually-hidden"> points</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
