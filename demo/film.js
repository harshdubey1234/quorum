'use strict';
/* The opening film: one evening's vote turns into the account chart. It is not a recording. Every block comes from
   data.js and every frame is worked out from the time alone, so the film can pause, skip and replay. */
{
const Q = window.QUORUM, $ = id => document.getElementById(id), stage = $('film');
const scene = BoxScene.works() && new BoxScene($('screen'), {
  camera: {target: [0, 0, 0], distance: 20, yaw: 0, pitch: .3, swing: .6, across: 9, high: 5},
  onHover: text => { text === null ? delete scene.canvas.dataset.tip : scene.canvas.dataset.tip = text; },
});
const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer;
const pct = (v, digits = 0) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toFixed(digits) + '%';
const rgb = hex => hex.match(/\w\w/g).map(x => parseInt(x, 16) / 255);
const mix = (a, b, share) => a.map((v, i) => v + (b[i] - v) * share);

/* ---------- the data: every vote of one evening ---------- */
const FACTORS = [
  ['leadership', 'Leadership', 'Is it beating the other 49?'],
  ['dip', 'Dip', 'Is it cheaper than last week?'],
  ['breadth', 'Breadth', 'Is the whole market healthy?'],
  ['calm', 'Calm', 'Is fear fading?'],
  ['take_home', 'Take-home', 'Are buyers keeping their shares?'],
];
const theme = getComputedStyle(document.documentElement);
const hues = FACTORS.map((_, k) => theme.getPropertyValue(`--c${k + 1}`).trim()), paints = hues.map(rgb);
const width = Q.symbols.length, day = Q.dates.indexOf('2024-06-04'), action = new Uint8Array(bytes(Q.action));
const votes = FACTORS.map(([key]) => new Int8Array(bytes(Q.votes[key])));
const stocks = Q.symbols.map((name, c) => {
  const cell = day * width + c;
  return {name, act: Q.actions[action[cell]], votes: votes.map(v => v[cell] / 100)};
}).filter(s => s.act);

/* ---------- the data: the account on the last day of every month ---------- */
const capital = Q.config.position.capital, months = [];
Q.dates.forEach((date, i) => {
  if (date.slice(0, 7) === Q.dates[i + 1]?.slice(0, 7)) return;
  months.push({date, ours: Q.equity[i] / capital - 1, index: Q.benchmark[i] / capital - 1, unseen: i >= Q.unseen_from});
});
const first = months.findIndex(m => m.unseen), built = months[first - 1], unseen = months.at(-1);
const monthName = d => new Date(d + 'T00:00').toLocaleDateString('en-IN', {month: 'long', year: 'numeric'});

/* ---------- the script: when each scene starts, in seconds, and the words on screen ---------- */
const VOTE = 3, EACH = .95, PICK = 7.95, FLY = 10.65, CLIMB = 11.95, FALL = 14.85, LIGHTS = 17.15, END = 18.55;
const drop = pct(Math.abs(Q.benchmark[day] / Q.benchmark[day - 1] - 1), 1).slice(1);
const script = [
  [0, `<small>4 June 2024, election results day</small><b>The market falls ${drop}.</b>`],
  [1.6, `<small>That evening</small><b>${stocks.length} stocks face a vote.</b>`],
  ...FACTORS.map(([, name, question], k) => [VOTE + k * EACH,
    `<small>Vote ${k + 1} of 5</small><b style="color:${hues[k]}">${name}</b><span>${question}</span>`]),
  [PICK, `<small>Enough score, and at least three votes for</small>
    <b>Only ${stocks.filter(s => s.act === 'BUY').length} make the cut.</b>`],
  [FLY, '<small>Do that every evening</small><b>for five years.</b>'],
  [CLIMB, '<small>2020 to 2024. Nifty 50: <i></i></small><b class="count"></b>'],
  [FALL, '<small>Then two unseen years. Nifty 50: <i></i></small><b class="count loss"></b>'],
  [LIGHTS, ''],
];

/* ---------- movement ---------- */
/* How far through a move we are, from 0 to 1, and two ways to soften it. */
const part = (t, from, length) => Math.max(0, Math.min(1, (t - from) / length));
const settle = p => 1 - (1 - p) ** 4, glide = p => p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2;
const narrow = () => stage.clientWidth < 700;
/* Where the camera is at each moment. across is how much fits on screen, shift moves the scene right,
   lift moves it down. */
const shots = [
  {t: 0, yaw: 1, pitch: .85, distance: 13, across: 7.4, shift: 3, lift: 2.4},
  {t: VOTE, yaw: .62, pitch: .5, distance: 16, across: 9.2, shift: 2, lift: 1.6},
  {t: PICK, yaw: -.3, pitch: .4, distance: 18, across: 9.8, shift: 2.3, lift: 1.7},
  {t: FLY, yaw: -.62, pitch: .34, distance: 16, across: 8.2, shift: 1.6, lift: 1.7},
  {t: CLIMB, yaw: -.62, pitch: .2, distance: 17, across: 9.4, shift: 0, lift: 2.5},
  {t: FALL, yaw: -.2, pitch: .13, distance: 22, across: 9.8, shift: 0, lift: 2.7},
  {t: END, yaw: -.13, pitch: .13, distance: 30, across: 10.1, shift: 0, lift: 3.05},
];
/* One smooth curve through all the shots, so the camera never stops in between. */
function cameraAt(t) {
  const i = Math.min(shots.length - 2, shots.findLastIndex(s => s.t <= t)), a = shots[i], b = shots[i + 1];
  const long = b.t - a.t, p = (t - a.t) / long, pose = {};
  const slope = (j, k) => !j || j === shots.length - 1 ? 0 :
    (shots[j + 1][k] - shots[j - 1][k]) / (shots[j + 1].t - shots[j - 1].t);
  for (const k in a) {
    pose[k] = a[k] * (1 + 2 * p) * (1 - p) ** 2 + b[k] * p * p * (3 - 2 * p) +
      long * (slope(i, k) * p * (1 - p) ** 2 - slope(i + 1, k) * p * p * (1 - p));
  }
  return pose;
}
function aim(t) {
  const pose = cameraAt(t), high = pose.across / 1.9;
  if (narrow()) {  // a phone is tall, so the scene fills the width and sits under the words
    const chart = glide(part(t, FLY, 1.3)), across = 4.9 + 4.7 * chart;
    const tall = across * stage.clientHeight / stage.clientWidth;
    Object.assign(pose, {across, shift: 0, lift: tall * (.12 + .48 * chart)});
  }
  const {yaw, pitch, distance, across, shift, lift} = pose;
  const target = [-shift * Math.cos(yaw), lift, shift * Math.sin(yaw)];
  for (const place of [scene.camera, scene.goal, scene.home]) {
    Object.assign(place, {yaw, pitch, distance, across, high: narrow() ? 1 : high, target});
  }
}

/* ---------- drawing ---------- */
const NIGHT = rgb('#0a0a10'), DAY = rgb('#ffffff'), LIGHT = rgb('#f3f3f1'), INK = rgb('#0b0b0c');
const SLATE = rgb('#3a3d4d'), DIM = rgb('#20222e'), RED = rgb('#e0201b');
function put(id, x, z, wide, deep, from, to, colour, key = null) {
  const box = [x, z, 0, 0, wide, deep, Math.min(from, to), Math.max(from, to), ...colour];
  scene.boxes.set(id, {now: box, to: box, key, pace: 9});
}
const slot = j => (j - (months.length - 1) / 2) * .2 + (j >= first ? .35 : -.35);  // a month's place in the chart

/* Fifty towers: the slabs land, five votes stack up or hang down, the losers go dark, then all fly into the chart. */
function drawTowers(t) {
  const columns = narrow() ? 5 : 10, rows = Math.ceil(stocks.length / columns);
  stocks.forEach((s, i) => {
    const col = i % columns, row = Math.floor(i / columns), wave = (col + row) / (columns + rows);
    const buy = s.act === 'BUY';
    const landed = settle(part(t, .15 + wave * 1.3, .7)), flown = glide(part(t, FLY + wave * .35, .9));
    const lost = buy ? 0 : settle(part(t, PICK + wave * .5, .8)), won = buy ? settle(part(t, PICK, .5)) : 0;
    const month = Math.round(i * (months.length - 1) / (stocks.length - 1));
    const x = (col - (columns - 1) / 2) * 1.08 * (1 - flown) + slot(month) * flown;
    const z = (row - (rows - 1) / 2) * 1.08 * (1 - flown);
    const base = (1 - landed) * 9 + Math.sin(flown * Math.PI) * (1 + wave * 1.6), size = .74 - .59 * flown;
    if (landed && t < FLY + 1.25) {
      const shade = mix(mix(mix(SLATE, DIM, lost), LIGHT, won), LIGHT, flown);
      put(`slab:${i}`, x, z, size, size, base - .05, base + .05, shade);
    } else scene.boxes.delete(`slab:${i}`);
    let above = base + .07, below = base - .07;
    s.votes.forEach((v, k) => {
      const cast = settle(part(t, VOTE + k * EACH + wave * .4, .5)), folded = glide(part(t, FLY - .35, .5));
      const tall = Math.abs(v) * .95 * cast * (1 - folded) * (1 - lost * .72), side = v > 0 ? 1 : -1;
      if (tall < .01) return scene.boxes.delete(`vote:${i}:${k}`);
      const from = (v > 0 ? above : below) + side * (1 - cast) * 4, thick = .62 * (1 - lost * .2);
      put(`vote:${i}:${k}`, x, z, thick, thick, from, from + side * tall, mix(paints[k], DIM, lost * .88));
      if (v > 0) above += tall + .035; else below -= tall + .035;
    });
    scene.tag(`pick:${i}`, `<b>${s.name}</b>`, buy && t > PICK + .5 && t < FLY - .1 && [x, above + .2, z]);
  });
}

/* One bar a month for the account and a grey mark for the Nifty 50. Returns the month the film has reached. */
function drawChart(t, lit) {
  const thin = narrow(), tall = thin ? 5.2 : 2.75, ink = mix(LIGHT, INK, lit);
  const grey = mix(rgb('#6d6d78'), rgb('#a9a9b0'), lit);
  let reached = null;
  months.forEach((m, j) => {
    const arrived = part(t, FLY + .9 + j / months.length * .3, .3);
    if (!arrived) { scene.boxes.delete(`month:${j}`); scene.boxes.delete(`nifty:${j}`); return; }
    const start = m.unseen ? FALL + .25 + (j - first) / (months.length - first) * 1.2 : CLIMB + j / first * 2.2;
    const grown = settle(part(t, start, .45)), height = Math.max(.035, Math.abs(m.ours) * tall * grown);
    if (t >= start) reached = m;
    const paint = m.ours < 0 ? mix(ink, RED, grown) : ink;
    put(`month:${j}`, slot(j), 0, .135 * arrived, .3, 0, m.ours < 0 ? -height : height, paint,
      `<b>${monthName(m.date)}</b><br>Quorum ${pct(m.ours, 1)}<br>Nifty 50 ${pct(m.index, 1)}`);
    if (grown) put(`nifty:${j}`, slot(j), .19, .2 * grown, .06, m.index * tall - .025, m.index * tall + .025, grey);
    else scene.boxes.delete(`nifty:${j}`);
  });
  const done = t > LIGHTS;
  scene.tag('total:built', `Quorum <b>${pct(built.ours)}</b><br><i>Nifty 50 ${pct(built.index)}, in grey</i>`,
    done && [slot(first - (thin ? 33 : 21)), months[first - 14].ours * tall + (thin ? 1.8 : .6), 0]);
  scene.tag('total:unseen',
    `${thin ? 'Unseen' : 'On unseen data'} <b>${pct(unseen.ours)}</b><br><i>Nifty 50 ${pct(unseen.index)}</i>`,
    done && [slot(months.length - (thin ? 8 : 12)), thin ? 2.2 : .75, 0]);
  months.forEach((m, j) => {
    const year = m.date.slice(0, 4);
    if (j % 12 !== 6) return;
    scene.tag(`year:${year}`, thin ? `'${year.slice(2)}` : year, done && [slot(j - .5), thin ? -2.6 : -1.3, 0]);
  });
  return reached;
}

let time = 0, playing = false, last = 0, line = -1, watched = true;
const finished = () => time >= LIGHTS + .35;
/* The menu is dark, but only over the film. */
const dim = () => document.documentElement.classList.toggle('filming', watched && !finished());
function draw(t) {
  time = Math.max(0, Math.min(END, t));  // the first tick can arrive just before the start
  const lit = glide(part(time, LIGHTS, .9));
  dim(); stage.classList.toggle('done', finished());
  stage.style.backgroundColor = `rgb(${mix(NIGHT, DAY, lit).map(v => Math.round(v * 255))})`;
  const factor = Math.floor((time - VOTE) / EACH), voting = factor >= 0 && factor < 5;
  $('glow').style.background = voting ? hues[factor] : time < VOTE ? '#e0201b' : '#5a6cff';
  $('glow').style.opacity = voting || time < VOTE ? .3 : .16 * (1 - lit);
  $('reel').style.transform = `scaleX(${time / END})`;
  const now = script.findLastIndex(([from]) => from <= time);
  if (now !== line) { line = now; $('words').innerHTML = `<div>${script[now][1]}</div>`; }
  if (!scene) return;
  aim(time); drawTowers(time);
  const month = drawChart(time, lit), count = $('words').querySelector('.count');
  if (month && count) {
    count.textContent = pct(month.ours);
    $('words').querySelector('i').textContent = pct(month.index);
  }
  scene.draw(performance.now());
}

/* ---------- pause, skip, replay ---------- */
function frame(now) {
  if (!playing) return;
  const passed = Math.max(0, Math.min(.05, (now - last) / 1000));  // the first frame can be stamped before the click
  last = now;
  if (watched && !document.hidden) draw(time + passed);
  if (time >= END) hold(); else requestAnimationFrame(frame);
}
function showKeys() {
  const over = time >= END && !playing;
  $('hold').textContent = over ? 'Replay the film' : playing ? 'Pause' : 'Play';
  $('cutto').hidden = over;
}
function play() {
  const running = playing;
  if (time >= END) time = 0;
  playing = true; last = performance.now(); showKeys();
  if (!running) requestAnimationFrame(frame);
}
function hold() { playing = false; showKeys(); }
function skip() { draw(END); hold(); }
$('hold').onclick = () => playing ? hold() : play();
$('cutto').onclick = () => { skip(); $('explore').focus({preventScroll: true}); };
$('explore').onclick = () => $('room').scrollIntoView();
new ResizeObserver(() => { if (!playing) draw(time); }).observe(stage);
/* Scrolled away, the film waits. */
new IntersectionObserver(([entry]) => { watched = entry.isIntersecting; dim(); }, {rootMargin: '-80px 0px 0px'})
  .observe(stage);

/* ---------- the same story in three plain facts ---------- */
const winners = period => Math.round(Q.summary[period].big_winners * 100) + '%';
$('facts').innerHTML = [
  ['It worked', pct(built.ours), `in the five years it was built on. The Nifty 50 made ${pct(built.index)}.`,
    '#results', 'See the results'],
  ['Then it did not', pct(unseen.ours), `in two years it had never seen. The Nifty 50 made ${pct(unseen.index)}.`,
    '#stress', 'See how we tested it'],
  ['The reason', `${winners('dev')} to ${winners('final')}`,
    'is how far the share of trades gaining over 20% fell. The big winners stopped coming.',
    '#why', 'See why it failed'],
].map(([title, number, text, link, more]) => `<div><h2>${title}</h2>
  <b data-count class="${number.startsWith('−') ? 'miss' : ''}">${number}</b>
  <p>${text}</p><a href="${link}">${more}</a></div>`).join('');

/* Go straight to the last frame for a link to an evening, for people who prefer less motion, or without 3D. */
const linked = /^#\d{4}-/.test(location.hash);
if (linked) $('room').scrollIntoView({behavior: 'instant'});  // again, now that the facts above have their height
if (linked || !scene || matchMedia('(prefers-reduced-motion: reduce)').matches) skip();
else { draw(0); document.fonts.ready.then(() => { if (!playing && time < END) play(); }); }  // unless already skipped
}
