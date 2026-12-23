// Helpers for the admin dashboard's charts (components/AdminComponents/
// DashboardCharts.jsx). The series colours live in styles/tokens.css as
// --dh-series-1..3; each entity keeps its colour on every chart.

// The admin's time zone, so a month starts at their midnight.
export const browserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

// "2026-03" -> "Mar" (or "Mar 2026" with the year).
export const monthLabel = (key, { year = false } = {}) => {
  const [y, m] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { month: 'short', ...(year && { year: 'numeric' }), timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, 1)));
};

// Short axis label: the month, with the year on January and on the first one.
export const axisMonth = (key, index) => {
  const label = monthLabel(key);
  return index === 0 || key.endsWith('-01') ? `${label} '${key.slice(2, 4)}` : label;
};

export const formatCount = (n) => Number(n ?? 0).toLocaleString('en-US');

// $1.2M, $850K, $900.
export const formatMoneyShort = (n) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(n ?? 0);

export const sum = (list) => list.reduce((total, n) => total + n, 0);

// A rounded top for the y axis and three or four whole-number steps under it.
export const niceScale = (max, steps = 4) => {
  if (!(max > 0)) return { top: steps, ticks: Array.from({ length: steps + 1 }, (_, i) => i) };
  const rough = max / steps;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((f) => f * power).find((s) => s >= rough));
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let value = 0; value <= top + step / 2; value += step) ticks.push(Math.round(value * 100) / 100);
  return { top, ticks };
};

// A bar with a rounded top (radius r) and a square bottom on the baseline.
export const roundedTopBar = (x, y, width, height, r = 4) => {
  if (height <= 0) return '';
  const radius = Math.min(r, width / 2, height);
  return [
    `M${x},${y + height}`,
    `V${y + radius}`,
    `Q${x},${y} ${x + radius},${y}`,
    `H${x + width - radius}`,
    `Q${x + width},${y} ${x + width},${y + radius}`,
    `V${y + height}`,
    'Z',
  ].join(' ');
};
