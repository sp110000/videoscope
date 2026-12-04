// Minimal dependency-free SVG line chart for daily series. Missing values break the line (no interpolation).
const NS = 'http://www.w3.org/2000/svg';
const node = (name, attrs = {}) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };

export function lineChart(points, { label, format = v => String(v), width = 640, height = 200 } = {}) {
  const pad = { l: 56, r: 12, t: 12, b: 28 };
  const svg = node('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', class: 'line-chart' });
  const values = points.map(p => p.value).filter(v => v !== null && v !== undefined);
  const title = node('title'); title.textContent = `${label}: ${points.length} días, ${points.length - values.length} sin dato`;
  svg.append(title);
  if (!values.length) return svg;
  const max = Math.max(...values, 0), min = Math.min(...values, 0);
  const span = max - min || 1;
  const x = i => pad.l + (points.length === 1 ? 0 : (i / (points.length - 1)) * (width - pad.l - pad.r));
  const y = v => pad.t + (1 - (v - min) / span) * (height - pad.t - pad.b);
  for (const v of [min, max]) {
    svg.append(node('line', { x1: pad.l, x2: width - pad.r, y1: y(v), y2: y(v), class: 'chart-grid' }));
    const t = node('text', { x: pad.l - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'chart-axis' }); t.textContent = format(v); svg.append(t);
  }
  for (const [i, anchor] of [[0, 'start'], [points.length - 1, 'end']]) {
    const t = node('text', { x: x(i), y: height - 8, 'text-anchor': anchor, class: 'chart-axis' }); t.textContent = points[i].date; svg.append(t);
  }
  let d = '', open = false;
  points.forEach((p, i) => {
    if (p.value === null || p.value === undefined) { open = false; return; }
    d += `${open ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)} `; open = true;
  });
  svg.append(node('path', { d: d.trim(), class: 'chart-line', fill: 'none' }));
  points.forEach((p, i) => {
    if (p.value === null || p.value === undefined) return;
    const c = node('circle', { cx: x(i), cy: y(p.value), r: 2.5, class: 'chart-dot' });
    const tt = node('title'); tt.textContent = `${p.date}: ${format(p.value)}`; c.append(tt); svg.append(c);
  });
  return svg;
}
