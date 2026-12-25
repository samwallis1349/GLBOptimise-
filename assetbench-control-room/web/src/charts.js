import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { dateShort } from './format.js';

const live = new Set();
const FONT = '11px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';

export const COLORS = { cur: '#CC8F27', prev: '#77736A', cream: '#E6D3A3' };

/**
 * spec: { x:[ms], series:[{label, values, color, dash, fill}], hourly, fmt, height }
 */
export function mountLine(el, spec) {
  const height = spec.height || 170;
  const data = [spec.x.map((t) => t / 1000), ...spec.series.map((s) => s.values)];
  const fmt = spec.fmt || ((v) => String(v));
  const opts = {
    width: Math.max(200, el.clientWidth),
    height,
    padding: [10, 16, 0, 0],
    cursor: { y: false, points: { size: 7 }, drag: { x: false, y: false, setScale: false } },
    legend: { live: true },
    scales: { x: { time: true }, y: { range: (u, min, max) => [0, max > 0 ? max * 1.12 : 1] } },
    axes: [
      {
        stroke: '#6f6a5f',
        font: FONT,
        grid: { show: false },
        ticks: { stroke: '#2c2a24', size: 4 },
        space: 56,
        values: (u, vals) => vals.map((v) => dateShort(v * 1000, spec.hourly)),
      },
      {
        stroke: '#6f6a5f',
        font: FONT,
        size: 46,
        grid: { stroke: '#24221c', width: 1 },
        ticks: { show: false },
        values: (u, vals) => vals.map((v) => fmt(v)),
      },
    ],
    series: [
      {
        label: spec.hourly ? 'Hour' : 'Day',
        value: (u, v) =>
          v == null
            ? '—'
            : spec.hourly
              ? new Date(v * 1000).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })
              : new Date(v * 1000).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }),
      },
      ...spec.series.map((s) => ({
        label: s.label,
        stroke: s.color || COLORS.cur,
        width: 2,
        dash: s.dash,
        fill: s.fill === false ? undefined : s.fill || (s.dash ? undefined : 'rgba(204,143,39,0.10)'),
        points: { show: spec.x.length <= 2 },
        spanGaps: false,
        value: (u, v) => (v == null ? '—' : fmt(v)),
      })),
    ],
  };
  const u = new uPlot(opts, data, el);
  const ro = new ResizeObserver(() => {
    const w = Math.max(200, el.clientWidth);
    if (Math.abs(w - u.width) > 2) u.setSize({ width: w, height });
  });
  ro.observe(el);
  live.add({ u, ro });
}

export function destroyCharts() {
  for (const c of live) {
    c.ro.disconnect();
    c.u.destroy();
  }
  live.clear();
}
