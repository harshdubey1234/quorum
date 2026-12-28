'use strict';
/* The factors, the trading rules, the results against our targets, and every trade. */
const {dev, final: fin} = Q.summary, limits = Q.config.limits, both = [dev, fin];

/* ---------- the five factors ---------- */
const factorText = {
  leadership: {ask: 'Is this stock beating the other 49?',
    why: 'Big investors buy slowly, so strength tends to continue. ' +
      'This is one of the best-documented effects in stock markets.',
    how: 'Six-month return, ranked, without the last week, because very recent jumps tend to reverse.'},
  dip: {ask: 'Is it cheaper than last week?',
    why: 'Large, heavily traded stocks often bounce after a short drop. ' +
      'It stops the system chasing a stock on its best day.',
    how: 'Five-day return against the other stocks, ranked upside down.'},
  breadth: {ask: 'Is the whole market healthy?',
    why: 'An index can rise on five giants while most stocks fall. ' +
      'A wide advance is safer to join than a narrow one.',
    how: 'The share of Nifty 50 stocks above their own 200-day average.'},
  calm: {ask: 'Is fear fading or building?',
    why: 'VIX is the price of insurance on the market. We watch its direction, because we expect better entries ' +
      'as panic fades than as it builds.',
    how: 'India VIX against its own 50-day average.'},
  take_home: {ask: 'Are buyers keeping their shares?',
    why: 'In these stocks about half of all traded shares are flipped before the close. NSE publishes how many were ' +
      "actually taken home. When that share rises above a stock's own habit, owners are replacing day traders.",
    how: "NSE delivery data: the last 10 days against the stock's own 60-day habit, ranked."},
};
/* How the yearly return changed when this factor was taken away. */
const changeWithout = (period, n) =>
  Q.evidence[period].without[n].annual_return - Q.evidence[period].full.annual_return;
const helped = v => Math.abs(v) < .006 ? 'made little difference' : v < 0 ? 'helped' : 'hurt';
const effect = (name, v) => `<div class="effect"><span>${name}</span>${axisBar(v / .08)}
  <span class="num">${pct(v).replace('%', '')} pts</span></div>`;
/* One question a row, with its verdict. Opening a row shows the reason and the votes. Ours starts open. */
$('factorlist').innerHTML = Object.entries(factorText).map(([n, {ask, why, how}], k) => {
  const own = n === 'take_home', [before, after] = ['dev', 'final'].map(period => changeWithout(period, n));
  const verdict = helped(before) === helped(after) ? `${helped(before)} both times` :
    `${helped(before)}, then ${helped(after)}`;
  return `<details class="fold factor" ${own ? 'id="own" open' : ''} ${hue(k)}>
    <summary><span class="chip">${names[n]}</span><h3>${ask}</h3>
      <span class="answer">${own ? '<b>Our own factor.</b> ' : ''}${capitalised(verdict)}</span></summary>
    <div class="inside split even" data-play>
      <div><p>${why}</p><p class="key">${how}</p>
        <p class="without">Yearly return without it</p>${effect('2020–24', before)}${effect('Unseen', after)}</div>
      <div id="votes-${n}" class="chart"></div></div></details>`;
}).join('');

/* Breadth and Calm give every stock the same vote, so they are drawn as one vote a week through the years. */
function weeklyVotes(n) {
  return Q.dates.flatMap((date, i) => {
    const c = i % 5 ? undefined : columns.find(c => actionOn(i, c));
    return c === undefined ? [] : [[longDate(date), votes[n][i * width + c] / 100]];
  });
}
/* The other factors are drawn as every stock on the chosen evening. Up is for, down is against. */
function drawVotes() {
  for (const n of Object.keys(names)) {
    const box = $(`votes-${n}`), w = box.clientWidth, h = 190, mid = h / 2;
    if (!w) continue;  // its row is closed
    const market = n === 'breadth' || n === 'calm';
    const bars = market ? weeklyVotes(n) :
      columns.filter(act).map(c => [Q.symbols[c], votes[n][today * width + c] / 100]).sort((a, b) => b[1] - a[1]);
    const step = w / bars.length, thick = Math.max(1, step * .7).toFixed(1);
    const drawn = bars.map(([name, v], i) => {
      const tall = Math.max(1, Math.abs(v) * (mid - 4)), up = v >= 0;
      return rect((i * step).toFixed(1), (up ? mid - tall : mid).toFixed(1), thick, tall.toFixed(1),
        `class="${up ? 'up' : 'down'}" style="--i:${(i / bars.length * 30).toFixed(1)}" fill="var(--k)"
         data-tip="<b>${name}</b> ${points(v)}"`);
    });
    box.innerHTML = `<p class="key">${market ? 'One vote for the whole market, every week from 2020 to 2026' :
      `All ${bars.length} stocks on ${shortDate(Q.dates[today])}, strongest vote first`}</p>` +
      svg(w, h, `${drawn.join('')}<path d="M0 ${mid}H${w}" stroke="var(--ink)"/>`,
        `role="img" aria-label="${names[n]}: votes for above the line, votes against below"`);
  }
}
drawers.push(drawVotes);

/* ---------- the trading rules, read from config.toml ---------- */
const {decision, position, costs} = Q.config, share = v => `${+(v * 100).toFixed(2)}%`;
const roundTrip = costs.buy_rate + costs.sell_rate + 2 * costs.slippage;
$('rulelist').innerHTML = [
  ['Buy', `Score ${points(decision.buy_score)} or more`,
    `At least ${decision.quorum} of 5 factors must be in favour. The order fills at the next morning's open.`],
  ['Sell', `Score ${points(decision.sell_score)} or less`,
    'The gap between the two lines stops it trading on noise. Selling means going to cash.'],
  ['Stop-loss', `${position.stop_atr} average daily ranges`,
    'Below the entry price. A fall that size is far more than a normal day, so the idea was probably wrong.'],
  ['Position size', `Risk ${share(position.risk_per_trade)} of the account`,
    `A jumpy stock gets fewer shares. No stock may be more than ${share(position.max_position)} of the account.`],
  ['Spread', `${position.max_positions} stocks, ${position.max_per_sector} per sector`,
    'The best scores go first. A stock without a free place is not bought, however good its score.'],
  ['Profit target', `${share(limits.monthly_target)} a month`,
    'A yardstick, not a stopping point. Pausing once it was reached did not help in testing.'],
  ['Brakes', `${share(limits.half_risk_drawdown)} down, half risk`,
    `Losing ${share(limits.monthly_loss)} in a month stops new buys until the next. ` +
    `At ${share(limits.max_drawdown)} below the peak everything is sold and trading ends.`],
  ['Costs', `${share(roundTrip)} a round trip`,
    'Taxes, exchange charges and slippage are paid on every trade. Brokerage is taken as zero.'],
].map(([name, rule, why], i) =>
  `<li style="--i:${i}"><b>${name}</b><strong>${rule}</strong><p>${why}</p></li>`).join('');
$('whyrules').onclick = () => {
  const open = $('rulelist').classList.toggle('open');
  $('whyrules').setAttribute('aria-expanded', open);
  $('whyrules').textContent = open ? 'Hide the reasons' : 'Why these numbers?';
};

/* ---------- the headline numbers ---------- */
$('verdicts').innerHTML = [['2020–24, the years it was built on', dev], ['2025–26, the years it had never seen', fin]]
  .map(([title, p]) => {
    const ours = p.ours.annual_return, index = p.index.annual_return;
    return `<div><h3>${title}</h3><dl>
      <div><dt>Quotix, a year</dt><dd data-count class="${ours > index ? 'ok' : 'miss'}">${pct(ours)}</dd></div>
      <div><dt>Nifty 50, a year</dt><dd data-count>${pct(index)}</dd></div></dl></div>`;
  }).join('');

/* A table from rows of cells. The first cell of each row is its heading. */
function fillTable(id, head, rows, pace = 1) {
  $(id).innerHTML = `<thead><tr>${head.map(cell => `<th>${cell}</th>`).join('')}</tr></thead><tbody>` +
    rows.map(([name, ...cells], i) => `<tr style="--i:${i * pace}"><th scope="row">${name}</th>
      ${cells.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('') + '</tbody>';
}
const judged = (ok, text) =>
  `<span class="${ok ? 'ok' : 'miss'}">${text}<span class="verdict">${ok ? 'Met' : 'Missed'}</span></span>`;
const fall = p => judged(p.ours.max_drawdown > -limits.max_drawdown, pct(p.ours.max_drawdown));
const month = p => judged(p.targets.average_month >= limits.monthly_target, pct(p.targets.average_month, 2));
const worst = p => judged(p.targets.worst_trade >= -position.risk_per_trade, pct(p.targets.worst_trade, 2));
fillTable('targets', ['Our own targets', '2020–24', 'Unseen 2025–26'], [
  [`Make ${share(limits.monthly_target)} in an average month`, ...both.map(month)],
  [`Never fall more than ${share(limits.max_drawdown)} from the peak`, ...both.map(fall)],
  [`Lose no more than ${share(position.risk_per_trade)} of the account on a trade`, ...both.map(worst)],
], 3);
const versus = key => both.flatMap(p => [pct(p.ours[key]), pct(p.index[key])]);
const oursOnly = cell => both.flatMap(p => [cell(p), '']);
fillTable('summary', ['', 'Quotix 2020–24', 'Nifty 50', 'Quotix, unseen 2025–26', 'Nifty 50'], [
  ['Total return', ...versus('total_return')],
  ['Return per year', ...versus('annual_return')],
  ['Largest drawdown', ...both.flatMap(p => [fall(p), pct(p.index.max_drawdown)])],
  ['Average month', ...oursOnly(month)],
  ['Months on target', ...oursOnly(p => `${p.targets.months_on_target} of ${p.targets.months}`)],
  ['Worst trade, share of the account', ...oursOnly(worst)],
  ['Trades that lost over 1%, all overnight gaps', ...oursOnly(p =>
    `${p.trades.trades_over_risk_limit} of ${p.trades.trades}`)],
  ['Win rate', ...oursOnly(p => `${Math.round(p.trades.win_rate * 100)}%`)],
  ['Average win and loss', ...oursOnly(p => `${pct(p.trades.average_win)} / ${pct(p.trades.average_loss)}`)],
]);

/* ---------- the account over seven years, which is also a date picker ---------- */
let xOf = null, yOf = null;  // where a day and a return sit on the chart
chart('equity', (box, w) => {
  const narrow = w < 560, h = Math.max(230, Math.min(430, w * .36)), top = 26, bottom = 24, left = 46;
  const right = narrow ? 66 : 72, gap = narrow ? 18 : 84, span = w - left - right - gap, max = 1.72, min = -.42;
  xOf = i => left + i / last * span + (i >= cut ? gap : 0);
  yOf = v => top + (max - v) / (max - min) * (h - top - bottom);
  const path = (series, from, to, paint, thick) => {
    const d = line(series.slice(from, to + 1).map((v, i) => [xOf(from + i), yOf(v / capital - 1)]));
    return `<path d="${d}" class="draw" pathLength="1" fill="none" stroke="var(${paint})" stroke-width="${thick}"/>`;
  };
  const madeBy = i => [Q.equity[i] / capital - 1, Q.benchmark[i] / capital - 1];
  const [ours0, index0] = madeBy(cut - 1), [ours, index] = madeBy(last), bold = 'style="font-weight:600"';
  const grid = [0, .5, 1, 1.5].map(v => `<path d="M${left} ${yOf(v)}H${w - right}" stroke="var(--line)"/>` +
    label(0, yOf(v) + 5, tick(v), 'class="soft"')).join('');
  const years = [2020, 2021, 2022, 2023, 2024, 2025, 2026].map(year => {
    const firstDay = Q.dates.findIndex(date => date.startsWith(year));
    return label(xOf(firstDay), h - 4, narrow ? `'${year - 2000}` : year, 'class="soft"');
  });
  const lines = [[0, cut - 1], [cut, last]].map(([a, b]) =>
    path(Q.benchmark, a, b, '--nifty', 1.6) + path(Q.equity, a, b, '--for', 2.4)).join('');
  const ends = (i, a, b, oursAt, indexAt) => `<g class="late" transform="translate(${xOf(i) + 8},0)">
    ${label(0, yOf(a) + oursAt, 'Quotix', bold)}${label(0, yOf(a) + oursAt + 17, pct(a, 0), bold)}
    ${label(0, yOf(b) + indexAt, 'Nifty 50')}${label(0, yOf(b) + indexAt + 17, pct(b, 0))}</g>`;
  const first = narrow ? label(left + 4, 17, `Quotix ${pct(ours0, 0)}`, bold) +
    label(left + 4, 35, `Nifty 50 ${pct(index0, 0)}`) : ends(cut - 1, ours0, index0, -8, 6);
  box.innerHTML = svg(w, h, label(xOf(cut) - 4, 17, narrow ? 'Unseen' : 'Unseen data', bold) + grid + years.join('') +
    lines + first + ends(last, ours, index, 18, -20) +
    `<g id="cursor"><line y1="0" y2="${h - bottom}" stroke="var(--ink)" stroke-width="1.5"/>
      <circle r="6" fill="var(--for)" stroke="var(--bg)" stroke-width="2"/></g>`,
    `role="img" style="cursor:crosshair;touch-action:pan-y" aria-label="Quotix made ${pct(ours0, 0)} against
      ${pct(index0, 0)} for the Nifty 50 in 2020 to 2024, then ${pct(ours, 0)} against
      ${pct(index, 0)} on unseen data"`);
  moveCursor();
  const picture = box.firstChild;
  const dayAt = e => {
    const frame = picture.getBoundingClientRect(), x = (e.clientX - frame.left) * w / frame.width;
    const i = Math.round((x - left - (x > xOf(cut) - gap / 2 ? gap : 0)) / span * last);
    return Math.max(0, Math.min(last, i));
  };
  picture.onpointermove = e => {
    const i = dayAt(e), [a, b] = madeBy(i);
    if (e.buttons) go(i);
    tip(`<b>${shortDate(Q.dates[i])}</b><br>Quotix ${pct(a)}<br>Nifty 50 ${pct(b)}`, e);
  };
  picture.onpointerdown = e => { pause(); go(dayAt(e)); };
  picture.onclick = () => $('room').scrollIntoView();
  picture.onpointerleave = untip;
});
/* Mark the chosen evening on the chart, and fill the dock's line up to it. */
function moveCursor() {
  $('past')?.firstChild.setAttribute('width', today / last * $('spark').clientWidth);
  if (!$('cursor')) return;
  const [bar, dot] = $('cursor').children, x = xOf(today);
  bar.setAttribute('x1', x); bar.setAttribute('x2', x);
  dot.setAttribute('cx', x); dot.setAttribute('cy', yOf(Q.equity[today] / capital - 1));
}

/* ---------- profit by quarter and by month ---------- */
chart('quarters', (box, w) => {
  const rows = both.flatMap(p => Object.entries(p.periods.quarters)), h = 300, left = 44;
  const step = (w - left) / rows.length;
  const y = v => 130 - v * 380, unseen = left + Object.keys(dev.periods.quarters).length * step;
  const bar = (v, i, from, wide, paint) =>
    rect(left + (i + from) * step, Math.min(y(0), y(v)), step * wide, Math.abs(y(v) - y(0)),
      `class="${v >= 0 ? 'up' : 'down'}" style="--i:${i}" fill="var(${paint})"`);
  const grid = [-.2, 0, .2].map(v => `<path d="M${left} ${y(v)}H${w}" stroke="var(--line)"/>` +
    label(0, y(v) + 5, tick(v), 'class="soft"')).join('');
  const quarters = rows.map(([name, [ours, index]], i) =>
    `<g data-tip="<b>${name}</b><br>Quotix ${pct(ours)}<br>Nifty 50 ${pct(index)}">
      ${rect(left + i * step, 0, step, h - 24, 'fill="transparent"')}
      ${bar(ours, i, .12, .5, '--for')}${bar(index, i, .66, .2, '--nifty')}</g>`).join('');
  const years = [20, 21, 22, 23, 24, 25, 26].map((year, i) =>
    label(left + i * 4 * step, h - 4, w < 420 ? `'${year}` : 2000 + year, 'class="soft"')).join('');
  box.innerHTML = svg(w, h, rect(unseen, 0, w - unseen, h - 24, 'fill="var(--pick)"') +
    label(unseen + 6, 16, 'Unseen') + grid + quarters + years) +
    '<p class="key">Wide bars are Quotix, thin bars are the Nifty 50.</p>';
});
const months = {...dev.months, ...fin.months};
function monthCell(year, m, row) {
  const v = months[`${year}-${String(m + 1).padStart(2, '0')}`];
  if (v === undefined) return '<span></span>';
  const name = new Date(year, m).toLocaleDateString('en-IN', {month: 'long', year: 'numeric'});
  return `<span class="${v >= limits.monthly_target ? 'hit' : ''}" style="--i:${row * 4 + m};background:${tint(v, .1)}"
    data-tip="${name}: ${pct(v)}">${(v * 100).toFixed(1).replace('-', '−')}</span>`;
}
$('months').innerHTML = [2020, 2021, 2022, 2023, 2024, 2025, 2026].map((year, row) =>
  `<div class="months"><span class="year">${year}</span>
    ${[...Array(12).keys()].map(m => monthCell(year, m, row)).join('')}</div>`).join('') +
  '<p class="key">January to December, in percent. Outlined months reached the target.</p>';
$('monthanswer').textContent = `${dev.targets.months_on_target} of ${dev.targets.months} months on target, then ` +
  `${fin.targets.months_on_target} of ${fin.targets.months}`;

/* ---------- every trade ---------- */
const views = {'All trades': () => true, 'Unseen data': t => t.period === 'final', Winners: t => t.profit > 0,
  Losers: t => t.profit <= 0, 'Stopped out': t => t.exit_reason.startsWith('Stop')};
let view = 'All trades', shown = 10;
/* One line a trade. Opening it shows why it was bought and sold. */
const tradeRow = t => `<details class="trade"><summary><b>${t.symbol}</b>
    <span>${shortDate(t.entry_date)} to ${shortDate(t.exit_date)}</span>
    <span class="end">${t.exit_reason.startsWith('Stop') ? 'Hit its stop' : 'Voted out'}</span>${axisBar(t.return / .3)}
    <span class="num ${t.profit > 0 ? 'ok' : 'miss'}">${pct(t.return)}</span></summary>
  <p><b>Bought.</b> ${t.entry_reason}</p><p><b>Sold.</b> ${t.exit_reason}</p>
  <button data-day="${dayOf.get(t.entry_date) - 1}" data-s="${t.symbol}">Open that evening</button></details>`;
function drawTrades() {
  for (const button of $('tradefilter').children) button.setAttribute('aria-pressed', button.dataset.t === view);
  const rows = allTrades.filter(t => t.exit_date && views[view](t))
    .sort((a, b) => b.exit_date.localeCompare(a.exit_date));
  /* The bar is full at 30%, so a few big winners do not flatten the rest. */
  $('ledger').innerHTML = rows.slice(0, shown).map(tradeRow).join('');
  $('more').hidden = shown >= rows.length;
}
buttons('tradefilter', Object.keys(views).map(name => `<button data-t="${name}">${name}</button>`),
  ({t}) => { view = t; shown = 10; drawTrades(); });
$('more').onclick = () => { shown += 20; drawTrades(); };
$('ledger').onclick = e => {
  const trade = e.target.closest('button'); if (!trade) return;
  pause(); filter = 'All'; $('search').value = '';
  go(Math.max(0, +trade.dataset.day), trade.dataset.s);
  $('room').scrollIntoView(); stampIn();
};
