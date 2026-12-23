import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HiOutlineChartBar, HiOutlineTableCells } from 'react-icons/hi2';
import { api } from '../../config/api';
import {
  browserTimeZone,
  monthLabel,
  axisMonth,
  formatCount,
  formatMoneyShort,
  sum,
  niceScale,
  roundedTopBar,
} from '../../config/charts';

// The dashboard's trend charts: deals per month, activity per month and
// today's listings, for the last 6 or 12 months. Every chart has a table
// view with the same numbers.

const RANGES = [6, 12];

// "1 deal", "3 deals".
const counted = (n, one, many) => `${formatCount(n)} ${n === 1 ? one : many}`;

// Each entity keeps its colour slot (--dh-series-N) on every chart.
const DEAL_SERIES = [
  { key: 'sold', label: 'Sold', slot: 1 },
  { key: 'rented', label: 'Rented', slot: 2 },
];
const ACTIVITY_SERIES = [
  { key: 'requests', label: 'Requests', slot: 1 },
  { key: 'visits', label: 'Site visits', slot: 2 },
  { key: 'enquiries', label: 'Enquiries', slot: 3 },
];

// Plot frame, in pixels.
const PLOT_HEIGHT = 200;
const TOP = 18;
const BOTTOM = 30;
const LEFT = 40;

// The width of an element, kept up to date as it resizes.
const useWidth = () => {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
};

// Which month the pointer or the arrow keys point at.
const useActiveMonth = (count, plotLeft, band) => {
  const [active, setActive] = useState(null);
  const handlers = {
    tabIndex: 0,
    onPointerMove: (event) => {
      const box = event.currentTarget.getBoundingClientRect();
      const index = Math.floor((event.clientX - box.left - plotLeft) / band);
      setActive(index >= 0 && index < count ? index : null);
    },
    onPointerLeave: () => setActive(null),
    onFocus: () => setActive((current) => current ?? count - 1),
    onBlur: () => setActive(null),
    onKeyDown: (event) => {
      const moves = { ArrowLeft: -1, ArrowRight: 1, Home: -count, End: count };
      if (!(event.key in moves)) return;
      event.preventDefault();
      setActive((current) => Math.min(count - 1, Math.max(0, (current ?? count - 1) + moves[event.key])));
    },
  };
  return [active, handlers];
};

const Legend = ({ items }) => (
  <ul className="dh-chart-legend">
    {items.map((item) => (
      <li key={item.key}>
        <span className={`dh-swatch dh-s${item.slot}`} aria-hidden="true" />
        {item.label}
        {item.value !== undefined && <strong>{item.value}</strong>}
      </li>
    ))}
  </ul>
);

// A chart's card: title, a one-line summary, the legend, and a button that
// swaps the chart for a table of the same numbers.
const ChartCard = ({ id, title, summary, legend, table, children }) => {
  const [showTable, setShowTable] = useState(false);
  return (
    <figure className="form-box dh-chart h-100 mb-0" aria-labelledby={`${id}-title`}>
      <div className="dh-chart-head">
        <div>
          <h3 id={`${id}-title`} className="dh-chart-title">{title}</h3>
          {summary && <p className="dh-chart-summary">{summary}</p>}
        </div>
        <button type="button" className="dh-chart-toggle" aria-pressed={showTable} onClick={() => setShowTable((shown) => !shown)}>
          {showTable ? <HiOutlineChartBar aria-hidden="true" /> : <HiOutlineTableCells aria-hidden="true" />}
          {showTable ? 'Chart' : 'Table'}
        </button>
      </div>
      {!showTable && legend}
      {showTable ? <div className="table-responsive dh-chart-table">{table}</div> : children}
    </figure>
  );
};

// Gridlines, y-axis numbers and month labels shared by both monthly charts.
const Axes = ({ months, ticks, y, x, width, right, band }) => {
  const every = band < 38 ? 2 : 1;
  return (
    <g aria-hidden="true">
      {ticks.map((tick) => (
        <g key={tick}>
          <line className={tick === 0 ? 'dh-chart-baseline' : 'dh-chart-grid'} x1={LEFT} x2={width - right} y1={y(tick)} y2={y(tick)} />
          <text className="dh-chart-tick" x={LEFT - 8} y={y(tick)} dy="0.32em" textAnchor="end">{formatCount(tick)}</text>
        </g>
      ))}
      {months.map((key, i) =>
        (months.length - 1 - i) % every === 0 ? (
          <text key={key} className="dh-chart-tick" x={x(i)} y={TOP + PLOT_HEIGHT + 20} textAnchor="middle">{axisMonth(key, i)}</text>
        ) : null
      )}
    </g>
  );
};

const Tooltip = ({ children, style }) => (
  <div className="dh-chart-tooltip" style={style} role="status" aria-live="polite">{children}</div>
);

// Deals per month: sold and rented stacked, sold on the baseline.
const DealsChart = ({ stats }) => {
  const [ref, width] = useWidth();
  const months = stats.months;
  const count = months.length;
  const right = 12;
  const band = Math.max(1, (width - LEFT - right) / count);
  const barWidth = Math.min(24, Math.max(6, band * 0.6));
  const totals = months.map((_, i) => stats.sold[i] + stats.rented[i]);
  const { top, ticks } = niceScale(Math.max(...totals));
  const y = (value) => TOP + PLOT_HEIGHT - (value / top) * PLOT_HEIGHT;
  const x = (i) => LEFT + band * i + band / 2;
  const [active, handlers] = useActiveMonth(count, LEFT, band);
  const peak = totals.indexOf(Math.max(...totals));

  return (
    <div ref={ref} className="dh-chart-plot" {...handlers} role="group" aria-roledescription="chart" aria-label="Deals per month. Use the arrow keys to read each month, or the Table button.">
      {width > 0 && (
        <svg width={width} height={TOP + PLOT_HEIGHT + BOTTOM} aria-hidden="true">
          {active !== null && (
            <rect className="dh-chart-band" x={LEFT + band * active} y={TOP - 8} width={band} height={PLOT_HEIGHT + 8} rx="6" />
          )}
          <Axes months={months} ticks={ticks} y={y} x={x} width={width} right={right} band={band} />
          {months.map((key, i) => {
            const sold = stats.sold[i];
            const rented = stats.rented[i];
            const left = x(i) - barWidth / 2;
            const soldTop = y(sold);
            const soldHeight = TOP + PLOT_HEIGHT - soldTop;
            // A 2px gap of card colour between the two parts.
            const rentedTop = y(sold + rented);
            const rentedHeight = soldTop - rentedTop - (sold > 0 ? 2 : 0);
            return (
              <g key={key}>
                {sold > 0 &&
                  (rented > 0 ? (
                    <rect className="dh-s1" x={left} y={soldTop} width={barWidth} height={soldHeight} />
                  ) : (
                    <path className="dh-s1" d={roundedTopBar(left, soldTop, barWidth, soldHeight)} />
                  ))}
                {rented > 0 && <path className="dh-s2" d={roundedTopBar(left, rentedTop, barWidth, Math.max(1, rentedHeight))} />}
              </g>
            );
          })}
          {totals[peak] > 0 && (
            <text className="dh-chart-label" x={x(peak)} y={y(totals[peak]) - 7} textAnchor="middle">{formatCount(totals[peak])}</text>
          )}
        </svg>
      )}
      {active !== null && (
        <Tooltip
          style={{
            left: Math.min(Math.max(x(active), 90), width - 90),
            bottom: TOP + PLOT_HEIGHT + BOTTOM - y(totals[active]) + 10,
          }}
        >
          <p className="dh-chart-tooltip-month">{monthLabel(months[active], { year: true })}</p>
          <p className="dh-chart-tooltip-lead">{formatCount(totals[active])} {totals[active] === 1 ? 'deal' : 'deals'}</p>
          {DEAL_SERIES.map((series) => (
            <p key={series.key} className="dh-chart-tooltip-row">
              <span className={`dh-swatch dh-s${series.slot}`} aria-hidden="true" />
              <strong>{formatCount(stats[series.key][active])}</strong> {series.label}
            </p>
          ))}
          {stats.salesValue[active] > 0 && (
            <p className="dh-chart-tooltip-row"><strong>{formatMoneyShort(stats.salesValue[active])}</strong> in sales</p>
          )}
        </Tooltip>
      )}
    </div>
  );
};

// Requests, site visits and enquiries per month, one line each.
const ActivityChart = ({ stats }) => {
  const [ref, width] = useWidth();
  const months = stats.months;
  const count = months.length;
  // Names at the line ends when there is room; the legend has them anyway.
  const endLabels = width >= 460;
  const right = endLabels ? 86 : 14;
  const band = Math.max(1, (width - LEFT - right) / count);
  const { top, ticks } = niceScale(Math.max(...ACTIVITY_SERIES.flatMap((series) => stats[series.key])));
  const y = (value) => TOP + PLOT_HEIGHT - (value / top) * PLOT_HEIGHT;
  const x = (i) => LEFT + band * i + band / 2;
  const [active, handlers] = useActiveMonth(count, LEFT, band);

  // End labels, nudged apart so they never overlap.
  const ends = ACTIVITY_SERIES.map((series) => ({ ...series, y: y(stats[series.key][count - 1]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i += 1) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 14);
  const overflow = ends.at(-1).y - (TOP + PLOT_HEIGHT);
  if (overflow > 0) ends.forEach((end) => (end.y -= overflow));

  const tooltipOnLeft = active !== null && active > count / 2;
  return (
    <div ref={ref} className="dh-chart-plot" {...handlers} role="group" aria-roledescription="chart" aria-label="Activity per month. Use the arrow keys to read each month, or the Table button.">
      {width > 0 && (
        <svg width={width} height={TOP + PLOT_HEIGHT + BOTTOM} aria-hidden="true">
          <Axes months={months} ticks={ticks} y={y} x={x} width={width} right={right} band={band} />
          {active !== null && <line className="dh-chart-crosshair" x1={x(active)} x2={x(active)} y1={TOP - 6} y2={TOP + PLOT_HEIGHT} />}
          {ACTIVITY_SERIES.map((series) => (
            <polyline
              key={series.key}
              className={`dh-chart-line dh-stroke-s${series.slot}`}
              points={stats[series.key].map((value, i) => `${x(i)},${y(value)}`).join(' ')}
            />
          ))}
          {ACTIVITY_SERIES.map((series) => {
            const i = active ?? count - 1;
            return <circle key={series.key} className={`dh-chart-marker dh-s${series.slot}`} cx={x(i)} cy={y(stats[series.key][i])} r="4" />;
          })}
          {endLabels &&
            ends.map((end) => (
              <text key={end.key} className="dh-chart-end" x={x(count - 1) + 10} y={end.y} dy="0.32em">{end.label}</text>
            ))}
        </svg>
      )}
      {active !== null && (
        <Tooltip style={tooltipOnLeft ? { right: width - x(active) + 12, top: 0, transform: 'none' } : { left: x(active) + 12, top: 0, transform: 'none' }}>
          <p className="dh-chart-tooltip-month">{monthLabel(months[active], { year: true })}</p>
          {ACTIVITY_SERIES.map((series) => (
            <p key={series.key} className="dh-chart-tooltip-row">
              <span className={`dh-swatch dh-s${series.slot}`} aria-hidden="true" />
              <strong>{formatCount(stats[series.key][active])}</strong> {series.label}
            </p>
          ))}
          <p className="dh-chart-tooltip-row"><strong>{formatCount(stats.users[active])}</strong> new {stats.users[active] === 1 ? 'user' : 'users'}</p>
        </Tooltip>
      )}
    </div>
  );
};

// Today's listings as one bar split into available, sold and rented.
const LISTING_PARTS = [
  { key: 'available', label: 'Available', slot: 3 },
  { key: 'sold', label: 'Sold', slot: 1 },
  { key: 'rented', label: 'Rented', slot: 2 },
];

const percent = (value, total) => (total ? Math.round((value / total) * 100) : 0);

const ListingsBar = ({ listings }) => {
  const [ref, width] = useWidth();
  const [active, setActive] = useState(null);
  const total = sum(LISTING_PARTS.map((part) => listings[part.key]));
  const parts = LISTING_PARTS.filter((part) => listings[part.key] > 0);
  const room = width - 2 * Math.max(0, parts.length - 1);
  let start = 0;
  const placed = parts.map((part) => {
    const size = (room * listings[part.key]) / total;
    const placedPart = { ...part, value: listings[part.key], left: start, size };
    start += size + 2;
    return placedPart;
  });
  const shown = placed.find((part) => part.key === active);

  return (
    <div ref={ref} className="dh-chart-plot dh-segbar-wrap">
      {total === 0 ? (
        <p className="dh-chart-empty">No listings yet.</p>
      ) : (
        <div className="dh-segbar" role="img" aria-label={placed.map((p) => `${p.label} ${p.value}`).join(', ')}>
          {placed.map((part) => {
            // The value, with its name when both fit inside the part.
            const full = `${part.label} ${formatCount(part.value)}`;
            const short = formatCount(part.value);
            const text = part.size >= full.length * 7.5 + 20 ? full : part.size >= short.length * 8 + 16 ? short : '';
            return (
              <div
                key={part.key}
                className={`dh-seg dh-seg-s${part.slot}`}
                style={{ flexGrow: part.value }}
                onPointerEnter={() => setActive(part.key)}
                onPointerLeave={() => setActive(null)}
              >
                {text && <span>{text}</span>}
              </div>
            );
          })}
        </div>
      )}
      {shown && (
        <Tooltip style={{ left: Math.min(Math.max(shown.left + shown.size / 2, 90), width - 90), top: 0, transform: 'translate(-50%, calc(-100% - 8px))' }}>
          <p className="dh-chart-tooltip-lead">{formatCount(shown.value)} {shown.label.toLowerCase()}</p>
          <p className="dh-chart-tooltip-row">{percent(shown.value, total)}% of {formatCount(total)} listings</p>
        </Tooltip>
      )}
      <Legend
        items={LISTING_PARTS.map((part) => ({
          ...part,
          value: `${formatCount(listings[part.key])} · ${percent(listings[part.key], total)}%`,
        }))}
      />
    </div>
  );
};

const MonthTable = ({ caption, months, columns }) => (
  <table className="table table-sm align-middle mb-0">
    <caption className="visually-hidden">{caption}</caption>
    <thead>
      <tr>
        <th scope="col">Month</th>
        {columns.map((column) => <th key={column.label} scope="col" className="text-end">{column.label}</th>)}
      </tr>
    </thead>
    <tbody>
      {months.map((key, i) => (
        <tr key={key}>
          <th scope="row" className="fw-normal">{monthLabel(key, { year: true })}</th>
          {columns.map((column) => <td key={column.label} className="text-end dh-num">{column.format(column.values[i])}</td>)}
        </tr>
      ))}
    </tbody>
  </table>
);

const DashboardCharts = () => {
  const timeZone = useMemo(browserTimeZone, []);
  const [months, setMonths] = useState(12);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    api.get(`/api/admin-stats?months=${months}&tz=${encodeURIComponent(timeZone)}`).then((response) => {
      if (!current) return;
      if (response?.data?.code == 200) {
        setStats(response.data.data);
        setError('');
      } else {
        setError(response?.data?.message || 'Could not load the charts.');
      }
      setLoading(false);
    });
    return () => {
      current = false;
    };
  }, [months, timeZone]);

  const chooseRange = (value) => {
    if (value === months) return;
    setLoading(true);
    setMonths(value);
  };

  const dealTotal = stats ? sum(stats.sold) + sum(stats.rented) : 0;
  // From the loaded numbers, so the text never runs ahead of the charts.
  const period = `the last ${stats?.months.length ?? months} months`;

  return (
    <section className="dh-charts" aria-labelledby="dh-trends-title">
      <div className="dh-charts-head">
        <div>
          <h2 id="dh-trends-title" className="dh-charts-title">Trends</h2>
          <p className="dh-chart-note">Months follow your time zone ({timeZone}).</p>
        </div>
        <div className="dh-range" role="group" aria-label="Time range">
          {RANGES.map((value) => (
            <button key={value} type="button" aria-pressed={months === value} onClick={() => chooseRange(value)}>
              Last {value} months
            </button>
          ))}
        </div>
      </div>

      {error && <p className="text-danger">{error}</p>}
      {!stats && !error && <p className="dh-chart-note">Loading charts…</p>}
      {stats && (
        <div className={`row g-4 dh-charts-grid ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
          <div className="col-xl-6">
            <ChartCard
              id="dh-chart-deals"
              title="Deals per month"
              summary={`${counted(dealTotal, 'deal', 'deals')} in ${period} · ${formatMoneyShort(sum(stats.salesValue))} in sales`}
              legend={<Legend items={DEAL_SERIES} />}
              table={
                <MonthTable
                  caption="Deals per month"
                  months={stats.months}
                  columns={[
                    { label: 'Sold', values: stats.sold, format: formatCount },
                    { label: 'Rented', values: stats.rented, format: formatCount },
                    { label: 'Total', values: stats.months.map((_, i) => stats.sold[i] + stats.rented[i]), format: formatCount },
                    { label: 'Sales value', values: stats.salesValue, format: (n) => (n ? `$${n.toLocaleString('en-US')}` : '–') },
                  ]}
                />
              }
            >
              <DealsChart stats={stats} />
            </ChartCard>
          </div>
          <div className="col-xl-6">
            <ChartCard
              id="dh-chart-activity"
              title="Activity per month"
              summary={[
                counted(sum(stats.requests), 'request', 'requests'),
                counted(sum(stats.visits), 'site visit', 'site visits'),
                counted(sum(stats.enquiries), 'enquiry', 'enquiries'),
                counted(sum(stats.users), 'new user', 'new users'),
              ].join(' · ')}
              legend={<Legend items={ACTIVITY_SERIES} />}
              table={
                <MonthTable
                  caption="Activity per month"
                  months={stats.months}
                  columns={[
                    ...ACTIVITY_SERIES.map((series) => ({ label: series.label, values: stats[series.key], format: formatCount })),
                    { label: 'New users', values: stats.users, format: formatCount },
                  ]}
                />
              }
            >
              <ActivityChart stats={stats} />
            </ChartCard>
          </div>
          <div className="col-12">
            <ChartCard
              id="dh-chart-listings"
              title="Listings today"
              summary={`${formatCount(sum(LISTING_PARTS.map((part) => stats.listings[part.key])))} properties on the site`}
              table={
                <table className="table table-sm align-middle mb-0">
                  <caption className="visually-hidden">Listings today</caption>
                  <thead>
                    <tr><th scope="col">Status</th><th scope="col" className="text-end">Listings</th><th scope="col" className="text-end">Share</th></tr>
                  </thead>
                  <tbody>
                    {LISTING_PARTS.map((part) => (
                      <tr key={part.key}>
                        <th scope="row" className="fw-normal">{part.label}</th>
                        <td className="text-end dh-num">{formatCount(stats.listings[part.key])}</td>
                        <td className="text-end dh-num">{percent(stats.listings[part.key], sum(LISTING_PARTS.map((p) => stats.listings[p.key])))}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              }
            >
              <ListingsBar listings={stats.listings} />
            </ChartCard>
          </div>
        </div>
      )}
    </section>
  );
};

export default DashboardCharts;
