import { escapeHtml } from './uiHelpers.js';

/**
 * Interactive SVG Data Visualizations tailored to Midnight Markdown's print/CRT aesthetic.
 * Every datapoint carries `data-tooltip="..."` attributes activated by `attachChartTooltips()`.
 */

export function renderMasteryRing(pct = 0, level = 1, size = 68) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const r = 26;
  const circ = 2 * Math.PI * r;
  const dash = ((clamped / 100) * circ).toFixed(1);
  return `
    <svg class="mm-mastery-ring" width="${size}" height="${size}" viewBox="0 0 64 64" aria-label="Mastery Level ${level}">
      <circle cx="32" cy="32" r="${r}" fill="#090b0f" stroke="rgba(234,228,210,0.22)" stroke-width="5"/>
      <circle cx="32" cy="32" r="${r}" fill="none" stroke="#dc2626" stroke-width="5"
        stroke-dasharray="${dash} ${circ.toFixed(1)}" stroke-linecap="butt"
        transform="rotate(-90 32 32)"/>
      <text x="32" y="37" text-anchor="middle" fill="#eae4d2" font-family="'Archivo Black', sans-serif" font-size="18">${escapeHtml(level)}</text>
    </svg>
  `;
}

/**
 * Bold monochrome Hitman-inspired architectural silhouettes for Puregold Branch #13 floors.
 */
export function renderFloorSilhouette(floorId) {
  const colorMap = {
    main_market: '#eae4d2',
    cold_storage: '#38bdf8',
    stockroom: '#f59e0b',
    deli_bakery: '#4ade80',
    wet_produce: '#2dd4bf',
    checkout_concourse: '#dc2626',
  };
  const stroke = colorMap[floorId] || '#eae4d2';
  const shapes = {
    main_market: `
      <rect x="14" y="34" width="172" height="58" fill="${stroke}" opacity="0.18"/>
      <polygon points="10,36 100,12 190,36" fill="${stroke}"/>
      <rect x="24" y="42" width="18" height="44" fill="#090b0f"/>
      <rect x="52" y="42" width="18" height="44" fill="#090b0f"/>
      <rect x="82" y="42" width="36" height="50" fill="${stroke}"/>
      <rect x="130" y="42" width="18" height="44" fill="#090b0f"/>
      <rect x="158" y="42" width="18" height="44" fill="#090b0f"/>
    `,
    cold_storage: `
      <rect x="16" y="20" width="168" height="72" fill="${stroke}" opacity="0.22"/>
      <polygon points="40,18 60,18 52,58 32,58" fill="${stroke}"/>
      <polygon points="90,18 110,18 102,68 82,68" fill="${stroke}"/>
      <polygon points="140,18 160,18 152,54 132,54" fill="${stroke}"/>
      <rect x="18" y="72" width="164" height="18" fill="${stroke}"/>
    `,
    stockroom: `
      <rect x="16" y="24" width="44" height="68" fill="${stroke}"/>
      <rect x="68" y="34" width="44" height="58" fill="${stroke}" opacity="0.72"/>
      <rect x="120" y="16" width="60" height="76" fill="${stroke}"/>
      <line x1="16" y1="54" x2="180" y2="54" stroke="#090b0f" stroke-width="5"/>
      <line x1="16" y1="74" x2="180" y2="74" stroke="#090b0f" stroke-width="5"/>
    `,
    deli_bakery: `
      <path d="M22 88 L22 46 Q22 22 48 22 L152 22 Q178 22 178 46 L178 88 Z" fill="${stroke}"/>
      <rect x="42" y="44" width="116" height="24" fill="#090b0f"/>
      <rect x="66" y="12" width="68" height="14" fill="${stroke}"/>
    `,
    wet_produce: `
      <polygon points="18,88 38,30 162,30 182,88" fill="${stroke}" opacity="0.28"/>
      <rect x="26" y="54" width="148" height="34" fill="${stroke}"/>
      <circle cx="54" cy="36" r="14" fill="${stroke}"/>
      <circle cx="100" cy="32" r="16" fill="${stroke}"/>
      <circle cx="146" cy="36" r="14" fill="${stroke}"/>
    `,
    checkout_concourse: `
      <rect x="14" y="48" width="172" height="40" fill="${stroke}"/>
      <rect x="24" y="24" width="22" height="26" fill="${stroke}"/>
      <rect x="66" y="24" width="22" height="26" fill="${stroke}"/>
      <rect x="108" y="24" width="22" height="26" fill="${stroke}"/>
      <rect x="150" y="24" width="22" height="26" fill="${stroke}"/>
      <rect x="30" y="58" width="140" height="8" fill="#090b0f"/>
    `,
  };
  return `
    <svg class="mm-floor-silhouette" viewBox="0 0 200 100" aria-hidden="true">
      ${shapes[floorId] || shapes.main_market}
    </svg>
  `;
}

/**
 * Interactive dual- or single-series SVG Line/Area chart with hover tooltips.
 */
export function renderLineAreaChart({
  data = [],
  labelKey = 'label',
  series = [{ key: 'value', name: 'Series', color: '#facc15' }],
  height = 210,
  width = 560,
  valueSuffix = '',
} = {}) {
  if (!data || data.length === 0) {
    return '<div class="mm-chart-empty">No trend points in selected window.</div>';
  }
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  let maxVal = 1;
  for (const row of data) {
    for (const s of series) {
      maxVal = Math.max(maxVal, Number(row[s.key]) || 0);
    }
  }
  maxVal = Math.ceil(maxVal * 1.12);

  const xFor = (i) =>
    data.length === 1 ? padL + plotW / 2 : padL + (i / (data.length - 1)) * plotW;
  const yFor = (val) => padT + plotH - ((Number(val) || 0) / maxVal) * plotH;

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((ratio) => {
      const y = padT + plotH * (1 - ratio);
      const tickVal = Math.round(maxVal * ratio);
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="rgba(234,228,210,0.12)" stroke-dasharray="3 3"/>
        <text x="${padL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="#9e9889" font-family="'IBM Plex Mono', monospace" font-size="9">${tickVal}</text>
      `;
    })
    .join('');

  const xLabels = data
    .map((row, idx) => {
      if (data.length > 8 && idx % 2 === 1 && idx !== data.length - 1) return '';
      return `<text x="${xFor(idx).toFixed(1)}" y="${height - 8}" text-anchor="middle" fill="#9e9889" font-family="'IBM Plex Mono', monospace" font-size="9">${escapeHtml(row[labelKey])}</text>`;
    })
    .join('');

  const paths = series
    .map((s) => {
      const pts = data.map((row, idx) => `${xFor(idx).toFixed(1)},${yFor(row[s.key]).toFixed(1)}`);
      const areaPts = `${xFor(0).toFixed(1)},${(padT + plotH).toFixed(1)} ${pts.join(' ')} ${xFor(data.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)}`;
      const dots = data
        .map((row, idx) => {
          const cx = xFor(idx).toFixed(1);
          const cy = yFor(row[s.key]).toFixed(1);
          const tip = `${row[labelKey]} · ${s.name}: ${row[s.key]}${valueSuffix}`;
          return `<circle cx="${cx}" cy="${cy}" r="4.2" fill="${s.color}" stroke="#09090b" stroke-width="1.5" class="mm-chart-point" tabindex="0" data-tooltip="${escapeHtml(tip)}"/>`;
        })
        .join('');

      return `
        <polygon points="${areaPts}" fill="${s.color}" opacity="0.12"/>
        <polyline points="${pts.join(' ')}" fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linejoin="round"/>
        ${dots}
      `;
    })
    .join('');

  const legend = series
    .map(
      (s) => `<span class="mm-chart-legend-item"><i style="background:${s.color}"></i>${escapeHtml(s.name)}</span>`
    )
    .join('');

  return `
    <div class="mm-chart-wrap">
      <div class="mm-chart-legend">${legend}</div>
      <svg class="mm-svg-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Trend Chart">
        ${gridLines}
        ${xLabels}
        ${paths}
      </svg>
    </div>
  `;
}

/**
 * Interactive horizontal bar comparison SVG chart.
 */
export function renderHorizontalBarChart({
  data = [],
  labelKey = 'label',
  valueKey = 'value',
  color = '#facc15',
  valueSuffix = '',
  width = 480,
} = {}) {
  if (!data || data.length === 0) {
    return '<div class="mm-chart-empty">No comparison metrics available.</div>';
  }
  const rowH = 30;
  const padL = 136;
  const padR = 54;
  const padT = 8;
  const height = padT + data.length * rowH + 8;
  const maxVal = Math.max(1, ...data.map((d) => Number(d[valueKey]) || 0));
  const trackW = width - padL - padR;

  const bars = data
    .map((d, idx) => {
      const y = padT + idx * rowH;
      const val = Number(d[valueKey]) || 0;
      const barW = Math.max(4, (val / maxVal) * trackW);
      const barColor = d.color || color;
      const tip = `${d[labelKey]}: ${val}${valueSuffix}`;
      return `
        <g class="mm-chart-point" tabindex="0" data-tooltip="${escapeHtml(tip)}">
          <text x="${padL - 8}" y="${y + 16}" text-anchor="end" fill="#eae4d2" font-family="'IBM Plex Mono', monospace" font-size="10.5">${escapeHtml(String(d[labelKey]).slice(0, 18))}</text>
          <rect x="${padL}" y="${y + 5}" width="${trackW}" height="15" fill="rgba(255,255,255,0.06)" rx="2"/>
          <rect x="${padL}" y="${y + 5}" width="${barW.toFixed(1)}" height="15" fill="${barColor}" rx="2"/>
          <text x="${(padL + barW + 6).toFixed(1)}" y="${y + 16}" fill="#d6ceb8" font-family="'IBM Plex Mono', monospace" font-size="10">${val}${escapeHtml(valueSuffix)}</text>
        </g>
      `;
    })
    .join('');

  return `
    <div class="mm-chart-wrap">
      <svg class="mm-svg-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Bar Comparison Chart">
        ${bars}
      </svg>
    </div>
  `;
}

/**
 * Interactive segmented Donut chart with center total readout.
 */
export function renderDonutChart({ data = [], centerLabel = 'TOTAL', size = 180 } = {}) {
  const total = data.reduce((s, d) => s + Math.max(0, Number(d.value) || 0), 0);
  if (total <= 0) {
    return '<div class="mm-chart-empty">No breakdown data available.</div>';
  }
  const r = 58;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const arcs = data
    .map((d) => {
      const val = Math.max(0, Number(d.value) || 0);
      const pct = Math.round((val / total) * 100);
      const len = (val / total) * circ;
      const seg = `
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${d.color || '#facc15'}" stroke-width="20"
          stroke-dasharray="${len.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"
          transform="rotate(-90 ${cx} ${cy})" class="mm-chart-point" tabindex="0"
          data-tooltip="${escapeHtml(`${d.label}: ${val.toLocaleString()} (${pct}%)`)}"/>
      `;
      offset += len;
      return seg;
    })
    .join('');

  const legend = data
    .map((d) => {
      const pct = Math.round(((Number(d.value) || 0) / total) * 100);
      return `<div class="mm-donut-row"><i style="background:${d.color || '#facc15'}"></i><span>${escapeHtml(d.label)}</span><strong>${pct}%</strong></div>`;
    })
    .join('');

  return `
    <div class="mm-donut-wrap">
      <svg class="mm-svg-donut" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Distribution Chart">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="20"/>
        ${arcs}
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="#9e9889" font-family="'IBM Plex Mono', monospace" font-size="9">${escapeHtml(centerLabel)}</text>
        <text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="#eae4d2" font-family="'Archivo Black', sans-serif" font-size="16">${total.toLocaleString()}</text>
      </svg>
      <div class="mm-donut-legend">${legend}</div>
    </div>
  `;
}

/**
 * Interactive Balance Scatter Plot (Pick Rate % vs Win Rate %) for Admin Balancing Analytics.
 */
export function renderScatterChart({
  points = [],
  xLabel = 'PICK RATE %',
  yLabel = 'WIN RATE %',
  width = 520,
  height = 240,
} = {}) {
  if (!points || points.length === 0) {
    return '<div class="mm-chart-empty">No balancing datapoints.</div>';
  }
  const padL = 48;
  const padR = 24;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxX = Math.max(35, ...points.map((p) => Number(p.x) || 0)) * 1.1;
  const minY = 40;
  const maxY = 85;
  const xFor = (x) => padL + ((Number(x) || 0) / maxX) * plotW;
  const yFor = (y) => padT + plotH - ((Math.max(minY, Math.min(maxY, Number(y) || 55)) - minY) / (maxY - minY)) * plotH;

  const targetX = xFor(20);
  const targetY = yFor(62);

  const circles = points
    .map((p) => {
      const cx = xFor(p.x).toFixed(1);
      const cy = yFor(p.y).toFixed(1);
      const color = !p.enabled ? '#71717a' : p.y >= 67 ? '#f87171' : p.y <= 58 ? '#38bdf8' : '#a3e635';
      const tip = `${p.label} — Pick ${p.x}% · Win ${p.y}% · Avg DPS ${p.dps}`;
      return `
        <g class="mm-chart-point" data-action="inspect-balance-weapon" data-weapon-id="${escapeHtml(p.id)}" tabindex="0" data-tooltip="${escapeHtml(tip)}">
          <circle cx="${cx}" cy="${cy}" r="8" fill="${color}" fill-opacity="0.88" stroke="#09090b" stroke-width="2"/>
          <text x="${cx}" y="${Number(cy) - 12}" text-anchor="middle" fill="#eae4d2" font-family="'IBM Plex Mono', monospace" font-size="9.5">${escapeHtml(p.label.split(' ')[0])}</text>
        </g>
      `;
    })
    .join('');

  return `
    <div class="mm-chart-wrap">
      <svg class="mm-svg-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Weapon Balance Scatter">
        <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="rgba(255,255,255,0.02)" stroke="rgba(234,228,210,0.16)"/>
        <line x1="${targetX.toFixed(1)}" y1="${padT}" x2="${targetX.toFixed(1)}" y2="${padT + plotH}" stroke="rgba(250,204,21,0.28)" stroke-dasharray="4 4"/>
        <line x1="${padL}" y1="${targetY.toFixed(1)}" x2="${padL + plotW}" y2="${targetY.toFixed(1)}" stroke="rgba(250,204,21,0.28)" stroke-dasharray="4 4"/>
        <text x="${padL + 6}" y="${padT + 14}" fill="#f87171" font-family="'IBM Plex Mono', monospace" font-size="8.5">NICHE OVERPOWERED</text>
        <text x="${padL + plotW - 6}" y="${padT + 14}" text-anchor="end" fill="#dc2626" font-family="'IBM Plex Mono', monospace" font-size="8.5">META DOMINANT (NERF WATCH)</text>
        <text x="${padL + 6}" y="${padT + plotH - 6}" fill="#38bdf8" font-family="'IBM Plex Mono', monospace" font-size="8.5">UNDERPERFORMING</text>
        <text x="${padL + plotW / 2}" y="${height - 8}" text-anchor="middle" fill="#9e9889" font-family="'IBM Plex Mono', monospace" font-size="9">${escapeHtml(xLabel)}</text>
        <text x="14" y="${padT + plotH / 2}" text-anchor="middle" fill="#9e9889" font-family="'IBM Plex Mono', monospace" font-size="9" transform="rotate(-90 14 ${padT + plotH / 2})">${escapeHtml(yLabel)}</text>
        ${circles}
      </svg>
    </div>
  `;
}

/**
 * Attaches interactive floating tooltip listeners to SVG `.mm-chart-point` nodes inside `root`.
 */
export function attachChartTooltips(root) {
  if (!root || typeof document === 'undefined') return () => {};
  let tip = root.querySelector('.mm-chart-tooltip');
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'mm-chart-tooltip';
    tip.hidden = true;
    root.appendChild(tip);
  }

  const show = (target) => {
    const text = target?.getAttribute?.('data-tooltip');
    if (!text) return;
    tip.textContent = text;
    tip.hidden = false;
    const rootRect = root.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const x = targetRect.left - rootRect.left + targetRect.width / 2;
    const y = targetRect.top - rootRect.top - 8;
    tip.style.left = `${Math.max(8, Math.min(rootRect.width - 14, x))}px`;
    tip.style.top = `${Math.max(8, y)}px`;
  };

  const hide = () => {
    tip.hidden = true;
  };

  const onOver = (ev) => {
    const point = ev.target?.closest?.('[data-tooltip]');
    if (point) show(point);
  };
  const onOut = (ev) => {
    if (ev.target?.closest?.('[data-tooltip]')) hide();
  };

  root.addEventListener('mouseover', onOver);
  root.addEventListener('focusin', onOver);
  root.addEventListener('mouseout', onOut);
  root.addEventListener('focusout', onOut);

  return () => {
    root.removeEventListener('mouseover', onOver);
    root.removeEventListener('focusin', onOver);
    root.removeEventListener('mouseout', onOut);
    root.removeEventListener('focusout', onOut);
  };
}
