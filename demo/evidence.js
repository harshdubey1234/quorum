'use strict';
/* The tests that tried to prove the system wrong, why it failed, and what was left out. */
const ourReturn = period => Q.evidence[period].full.annual_return;
const forBoth = draw => Object.keys(periods).map(draw).join('');

/* ---------- is it better than luck? ---------- */
function beaten(period) {
  const runs = Q.evidence[period].luck;
  return Math.round(runs.filter(v => v < ourReturn(period)).length / runs.length * 100) + '%';
}
$('luck').innerHTML = forBoth(period => {
  return `<div data-play><p>${periods[period]}: Quotix beat</p>
    <b class="score" data-count>${beaten(period)}</b><p>of the blind versions.</p>
    <div id="luck-${period}" class="chart"></div></div>`;
});
$('luckanswer').textContent = `It beat ${beaten('dev')} of random versions, then ${beaten('final')} on unseen data`;
for (const period of Object.keys(periods)) chart(`luck-${period}`, (box, w) => {
  const ours = ourReturn(period), size = .01, lo = -.16, hi = .24, h = 260, bins = {};
  for (const v of Q.evidence[period].luck) { const b = Math.floor(v / size); bins[b] = (bins[b] || 0) + 1; }
  const most = Math.max(...Object.values(bins));
  const x = v => (v - lo) / (hi - lo) * w, y = n => h - 26 - n / most * (h - 84);
  const bars = Object.entries(bins).map(([b, n]) =>
    rect(x(b * size) + 1, y(n), x(size) - x(0) - 2, h - 26 - y(n),
      `class="up" style="--i:${+b + 16}" fill="var(--nifty)"
       data-tip="${n} blind versions made ${pct(b * size, 0)} to ${pct((+b + 1) * size, 0)} a year"`)).join('');
  const us = `<g class="land"><path d="M${x(ours)} 26V${h - 26}" stroke="var(--c4)" stroke-width="3"/>
    ${label(Math.min(x(ours), w - 56), 18, `Quotix ${pct(ours)}`, 'text-anchor="middle" style="font-weight:600"')}</g>`;
  const ticks = [-.1, 0, .1, .2].map(v => label(x(v), h - 6, tick(v), 'class="soft" text-anchor="middle"')).join('');
  box.innerHTML = svg(w, h, bars + us + ticks);
});

/* ---------- would other settings have done better? ---------- */
const isOurs = run => run.buy_score === decision.buy_score && run.sell_score === decision.sell_score;
const settings = key => [...new Set(Q.evidence.dev.nearby.map(run => run[key]))];
const buys = settings('buy_score'), sells = settings('sell_score');
const settingCell = (period, buy, sell, i) => {
  const run = Q.evidence[period].nearby.find(r => r.buy_score === buy && r.sell_score === sell);
  const style = `--i:${i * 3};background:${tint(run.annual_return, .25)}`;
  return `<span class="${isOurs(run) ? 'ours' : ''}" style="${style}">${pct(run.annual_return, 0)}</span>`;
};
$('nearby').innerHTML = forBoth(period => `<div><p><b>${periods[period]}</b></p><div class="grid5">
  <span class="side"></span>${sells.map(sell => `<span>Sell ${points(sell)}</span>`).join('')}
  ${buys.map((buy, row) => `<span class="side">Buy ${buy.toFixed(2)}</span>` +
    sells.map((sell, i) => settingCell(period, buy, sell, row + i)).join('')).join('')}</div></div>`);
const madeMoney = period => Q.evidence[period].nearby.filter(run => run.annual_return > 0).length;
$('settinganswer').textContent = `${madeMoney('dev')} of ${Q.evidence.dev.nearby.length} settings made money, then ` +
  `${madeMoney('final')} of ${Q.evidence.final.nearby.length} on unseen data`;
$('fifty').open = !solid;
/* The same 50 numbers as blocks: a plateau in development, a pit on unseen data. */
const land = solid && new BoxScene($('land'), {
  camera: {target: [0, .55, 0], distance: 30, yaw: .22, pitch: .36, swing: 1, across: 7.6, high: 3.5},
  onHover: (text, e) => text === null ? untip() : tip(text, e),
});
function drawLand() {
  if (!land) return;
  const [good, bad, ink, paper] = ['--for', '--against', '--ink', '--bg'].map(name => colour(name, $('stress')));
  const step = 1.08, tall = 14;
  const edges = [[0, -2.8, 5.68, .08], [0, 2.8, 5.68, .08], [-2.8, 0, .08, 5.6], [2.8, 0, .08, 5.6]];
  Object.keys(periods).forEach((period, side) => {
    const middle = side ? 3.6 : -3.6;
    Q.evidence[period].nearby.forEach((run, i) => {
      const v = run.annual_return, ours = isOurs(run), base = v > 0 ? blend(good, paper, .55) : blend(bad, paper, .1);
      land.set(`${period}:${i}`, {
        x: middle + (sells.indexOf(run.sell_score) - 2) * step, z: (buys.indexOf(run.buy_score) - 2) * step,
        width: 1, depth: 1, low: Math.min(0, v * tall), high: Math.max(0, v * tall), pace: 3 + i / 6,
        colour: ours ? ink : base,
        key: `<b>${pct(v)} a year</b>${ours ? ', our setting' : ''}<br>` +
          `Buy at ${run.buy_score.toFixed(2)}, sell at ${points(run.sell_score)}`});
    });
    edges.forEach(([x, z, wide, deep], i) =>
      land.set(`${period}:edge${i}`, {x: middle + x, z, width: wide, depth: deep, low: -.04, high: .04, colour: ink}));
    land.tag(`field:${period}`, periods[period], [middle, -1.75, 2.8]);
  });
  land.wake();
}

/* ---------- did each risk rule earn its place, and what if trading cost more? ---------- */
const riskRules = {full: 'Nothing, the real system', sizing_by_risk: 'Position size set by risk',
  sector_cap: 'At most 2 per sector', half_risk: 'Half risk after a 10% fall', monthly_brake: 'Monthly loss brake'};
const riskRun = (period, rule) => rule === 'full' ? Q.evidence[period].full : Q.evidence[period].without_limit[rule];
fillTable('riskrules',
  ['Switched off', 'Return a year, 2020–24', 'Largest fall', 'Return a year, unseen', 'Largest fall'],
  Object.entries(riskRules).map(([rule, name]) => [name, ...Object.keys(periods).flatMap(period =>
    [pct(riskRun(period, rule).annual_return), pct(riskRun(period, rule).max_drawdown)])]));
/* A rule earned its place if the account fell further without it, in either period. */
const deeper = rule => Object.keys(periods).some(period =>
  riskRun(period, rule).max_drawdown < riskRun(period, 'full').max_drawdown);
const tested = Object.keys(riskRules).filter(rule => rule !== 'full');
$('riskanswer').textContent =
  `${tested.filter(deeper).length} of ${tested.length} softened the worst fall in at least one period`;
const costNames = {0: 'No costs', 1: 'Real costs'};
fillTable('costs', ['Yearly return at', ...Object.keys(Q.evidence.dev.costs).map(t => costNames[t] || `${t}× costs`)],
  Object.keys(periods).map(period =>
    [periods[period], ...Object.values(Q.evidence[period].costs).map(run => pct(run.annual_return))]), 3);

const atCost = times => pct(Q.evidence.dev.costs[times].annual_return);
$('costanswer').textContent = `At double the cost, ${atCost(2)} a year instead of ${atCost(1)} in 2020–24`;

/* ---------- why it failed ---------- */
const finished = period => Q.trades[period].filter(t => t.exit_date), isBig = t => t.return > .2;
const bigOf = period => finished(period).filter(isBig).length;
const bestTen = finished('dev').map(t => t.profit).sort((a, b) => b - a).slice(0, 10).reduce((a, b) => a + b, 0);
$('steps').innerHTML = [
  ['Most trades end small', `Each dot is one of ${finished('dev').length} trades from 2020–24.
    Many small losses, while it waits for a few large gains.`],
  ['A few big winners paid for everything', `Only ${bigOf('dev')} trades gained over 20%.
    The best ten earned ${rupees(bestTen)} of the ${rupees(dev.ours.total_return * capital)} total.`],
  ['Then they stopped coming', `On unseen data, ${bigOf('final')} of ${finished('final').length} trades gained
    over 20%. The small losses carried on.`],
].map(([title, text], i) => `<div class="step" data-step="${i + 1}">
  <div ${i === 2 ? 'id="laststep"' : ''}><h3>${title}</h3><p>${text}</p></div></div>`).join('');
/* Every trade as a dot, placed by its return. Dots that would touch are stacked. motion.js lights them up. */
chart('strip', (box, w) => {
  const narrow = w < 560, h = narrow ? 330 : Math.max(380, Math.min(540, innerHeight - 260)), r = narrow ? 3.2 : 5;
  const lo = -.27, hi = 1.25, x = v => 8 + (v - lo) / (hi - lo) * (w - 16), spread = r * (narrow ? 1.1 : 1.35);
  const lanes = [['dev', '2020–24', h * .3], ['final', 'unseen', h * .74]].map(([period, name, middle]) => {
    const used = {};
    const dots = finished(period).map((t, i) => {
      const slot = Math.round(x(t.return) / (r * 1.7)), n = used[slot] = (used[slot] || 0) + 1;
      const y = middle + Math.ceil((n - 1) / 2) * (n % 2 ? 1 : -1) * spread;
      return `<circle class="${isBig(t) ? 'big-win' : ''}" style="--i:${i}" cx="${x(t.return).toFixed(1)}"
        cy="${y.toFixed(1)}" r="${r}" fill="var(${t.return > 0 ? '--for' : '--against'})"
        data-tip="<b>${t.symbol}</b> ${pct(t.return)}<br>${shortDate(t.entry_date)} to ${shortDate(t.exit_date)}"/>`;
    });
    return `<g class="${period}">${dots.join('')}${label(w - 10, middle + h * .16,
      `${bigOf(period)} of ${finished(period).length}<tspan> ${name}</tspan>`, 'class="tally" text-anchor="end"')}</g>`;
  });
  const ticks = [0, .2, .5, 1].map(v => label(x(v), h - 5, tick(v), 'class="soft" text-anchor="middle"')).join('');
  box.innerHTML = svg(w, h, rect(x(.2), 0, w - x(.2), h - 24, 'fill="var(--pick)"') +
    label(x(.2) + 10, 22, 'Gained over 20%') + `<path d="M${x(0)} 0V${h - 24}" stroke="var(--ink)"/>` +
    lanes.join('') + ticks,
    `role="img" aria-label="${bigOf('dev')} of ${finished('dev').length} trades gained over 20% in 2020 to 2024,
      and ${bigOf('final')} of ${finished('final').length} on unseen data"`);
});

/* ---------- lessons, and what was left out ---------- */
const fillList = (id, items) =>
  $(id).innerHTML = items.map((item, i) => `<li style="--i:${i * 3}">${item}</li>`).join('');
fillList('held', [
  `The account limit. Its worst fall was ${pct(fin.ours.max_drawdown)}, against a limit of
    ${pct(-limits.max_drawdown, 0)}.`,
  `The stops. No trade lost more than ${Math.abs(fin.targets.worst_trade * 100).toFixed(1)}% of the account, though
    ${fin.trades.trades_over_risk_limit} passed 1% by opening below their stop.`,
  `Our own factor. Without it, unseen data would have cost
    ${pct(Q.evidence.final.without.take_home.annual_return)} a year instead of ${pct(ourReturn('final'))}.`,
]);
fillList('learned', [
  'We would not trade this with real money. Risk rules limit a loss. They do not create an edge.',
  'The warning was there all along: ten trades made most of the early profit.',
  'We did not re-tune afterwards. The honest next step is to wait for new data.',
]);
fillList('omitted', [
  ['Short selling', 'An ordinary Indian cash account cannot stay short overnight.'],
  ['Machine learning', 'Seven years of data is too little to trust it.'],
  ['News sentiment', 'It is hard to prove what was known on the day.'],
  ['Fitted weights', 'Weights tuned to the past are the easiest way to fool yourself.'],
  ['Dividends, taxes on profit and brokerage', 'Dividends are missing on both sides, so the comparison stays fair.'],
  ['Live trading', 'The brief asks for historical data only.'],
].map(([name, why]) => `<b>${name}.</b> ${why}`));
