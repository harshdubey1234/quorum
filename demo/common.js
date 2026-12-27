'use strict';
/* Shared by the whole page: the data, how numbers are written, and the helpers every chart uses.
   data.js comes from run.py. Nothing on this page decides anything: every vote, score, action and reason
   was computed by the Python engine. */
const Q = window.QUORUM, $ = id => document.getElementById(id);
const width = Q.symbols.length, last = Q.dates.length - 1, cut = Q.unseen_from, capital = Q.config.position.capital;
const columns = [...Array(width).keys()];
const stillPage = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* The big tables are packed, a row a day and a column a stock. Cell = day * width + column. */
const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer;
const action = new Uint8Array(bytes(Q.action)), clause = new Uint8Array(bytes(Q.clause));
const score = new Int16Array(bytes(Q.score)), closes = new Float32Array(bytes(Q.close));
const votes = Object.fromEntries(Object.entries(Q.votes).map(([name, table]) => [name, new Int8Array(bytes(table))]));

const names = {leadership: 'Leadership', dip: 'Dip', breadth: 'Breadth', calm: 'Calm', take_home: 'Take-home'};
const periods = {dev: '2020–24', final: 'Unseen 2025–26'};
const blocked = new Map(Q.blocked.map(([day, column, why]) => [day * width + column, why]));
const allTrades = Object.keys(periods).flatMap(period => Q.trades[period].map(t => ({...t, period})));
const dayOf = new Map(Q.dates.map((date, i) => [date, i]));

/* ---------- how things are written ---------- */
const sign = v => v > 0 ? '+' : v < 0 ? '−' : '';
const pct = (v, digits = 1) => `${sign(v)}${Math.abs(v * 100).toFixed(digits)}%`;
const tick = v => v ? pct(v, 0) : '0%';
const points = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2);  // a vote or a score
const rupees = v => `${v < 0 ? '−' : ''}₹${Math.abs(Math.round(v)).toLocaleString('en-IN')}`;
const dateText = (date, month) =>
  new Date(date + 'T00:00').toLocaleDateString('en-IN', {day: 'numeric', month, year: 'numeric'});
const longDate = date => dateText(date, 'long'), shortDate = date => dateText(date, 'short');
const capitalised = s => s[0].toUpperCase() + s.slice(1);
const plainAction = act => capitalised(act.toLowerCase());

/* Each factor has one colour, --c1 to --c5 in style.css. Anything that belongs to a factor picks it up as --k. */
const hue = k => `style="--k:var(--c${k + 1})"`;
/* The background of a table cell: stronger for a bigger number, full strength at `full`. */
function tint(v, full) {
  const strength = Math.min(55, Math.abs(v) / full * 55).toFixed(0);
  return `color-mix(in srgb, var(${v >= 0 ? '--for' : '--against'}) ${strength}%, transparent)`;
}

/* ---------- the tooltip ---------- */
function tip(html, event) {
  const box = $('tip');
  box.innerHTML = html;
  box.style.visibility = 'visible';
  box.style.left = Math.min(innerWidth - box.offsetWidth - 12, event.clientX + 14) + 'px';
  box.style.top = Math.max(8, event.clientY - box.offsetHeight - 12) + 'px';
}
const untip = () => $('tip').style.visibility = 'hidden';
for (const type of ['pointermove', 'pointerdown']) document.addEventListener(type, e => {
  const target = e.target.closest?.('[data-tip]');
  if (target) tip(target.dataset.tip, e);
  else if (!e.target.closest?.('#equity, .stage')) untip();
});

/* ---------- charts ---------- */
const drawers = [];  // everything that must be drawn again when the window changes size
function chart(id, draw) {
  drawers.push(() => { const w = $(id).clientWidth; if (w) draw($(id), w); });
}
const line = path => 'M' + path.map(point => point.map(n => n.toFixed(1)).join(',')).join('L');
const label = (x, y, text, more = '') => `<text x="${x}" y="${y}" ${more}>${text}</text>`;
const rect = (x, y, w, h, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${more}/>`;
const svg = (w, h, inside, more = '') => `<svg height="${h}" viewBox="0 0 ${w} ${h}" ${more}>${inside}</svg>`;
/* A bar that grows left or right from the middle. share runs from -1 to 1. */
function axisBar(share, more = '') {
  const v = Math.max(-1, Math.min(1, share));
  const place = `left:${v < 0 ? 50 + v * 50 : 50}%;width:${Math.abs(v) * 50}%`;
  return `<span class="axis"><i class="${v < 0 ? 'neg' : ''}" style="${place}"></i>${more}</span>`;
}

/* ---------- theme colours as numbers, for the 3D scenes ---------- */
const probe = document.createElement('i');
probe.hidden = true;
function colour(name, place = document.body) {
  place.append(probe);
  probe.style.color = `var(${name})`;
  return getComputedStyle(probe).color.match(/[\d.]+/g).slice(0, 3).map(v => v / 255);
}
const blend = (a, b, share) => a.map((v, i) => v + (b[i] - v) * share);
const solid = BoxScene.works();  // false without WebGL, and then the page shows its tables instead
document.documentElement.classList.toggle('flat', !solid);
