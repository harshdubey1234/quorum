/* Draws the demo from data.js, which run.py generates. Nothing here decides anything:
   every vote, score, action and reason was computed by the Python engine. */
{
const Q = window.QUORUM, $ = id => document.getElementById(id);
const width = Q.symbols.length, last = Q.dates.length - 1, cut = Q.unseen_from, capital = Q.config.position.capital;
const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer;
const action = new Uint8Array(bytes(Q.action)), clause = new Uint8Array(bytes(Q.clause));
const score = new Int16Array(bytes(Q.score)), close = new Float32Array(bytes(Q.close));
const votes = Object.fromEntries(Object.entries(Q.votes).map(([k, v]) => [k, new Int8Array(bytes(v))]));
const names = {leadership: 'Leadership', dip: 'Dip', breadth: 'Breadth', calm: 'Calm', take_home: 'Take-home'};
const blocked = new Map(Q.blocked.map(([d, c, why]) => [d * width + c, why]));
const allTrades = [...Q.trades.dev.map(t => ({...t, period: 'dev'})), ...Q.trades.final.map(t => ({...t, period: 'final'}))];
const dayOf = new Map(Q.dates.map((d, i) => [d, i]));

const pct = (v, digits = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toFixed(digits) + '%';
const rupees = v => (v < 0 ? '−' : '') + '₹' + Math.abs(Math.round(v)).toLocaleString('en-IN');
const longDate = d => new Date(d + 'T00:00').toLocaleDateString('en-IN', {day: 'numeric', month: 'long', year: 'numeric'});
const shortDate = d => new Date(d + 'T00:00').toLocaleDateString('en-IN', {day: 'numeric', month: 'short', year: 'numeric'});
const capitalised = s => s[0].toUpperCase() + s.slice(1);
const tint = (v, full) => `color-mix(in srgb, var(${v >= 0 ? '--for' : '--against'}) ${Math.min(55, Math.abs(v) / full * 55).toFixed(0)}%, transparent)`;

let today = dayOf.get('2024-06-04'), chosen = 'BPCL', filter = 'All', which = 'All trades', shown = 25, reveal = false, timer = null, step = -1, ready = false;

/* ---------- small helpers for charts ---------- */
function tip(html, event) {
  const box = $('tip');
  box.innerHTML = html; box.style.visibility = 'visible';
  box.style.left = Math.min(innerWidth - box.offsetWidth - 12, event.clientX + 14) + 'px';
  box.style.top = Math.max(8, event.clientY - box.offsetHeight - 12) + 'px';
}
const untip = () => $('tip').style.visibility = 'hidden';
for (const type of ['pointermove', 'pointerdown']) document.addEventListener(type, e => {
  const mark = e.target.closest?.('[data-tip]');
  mark ? tip(mark.dataset.tip, e) : e.target.closest?.('#equity') || untip();
});
const line = points => 'M' + points.map(p => p.map(n => n.toFixed(1)).join(',')).join('L');
const drawers = [];
function chart(id, draw) {
  drawers.push(() => { const w = $(id).clientWidth; if (w) draw($(id), w); });
}

/* ---------- the equity chart is also the date picker ---------- */
let xOf = null;
chart('equity', (box, w) => {
  const h = Math.max(230, Math.min(330, w * .3)), left = 46, narrow = w < 560, right = narrow ? 66 : 72, gap = narrow ? 18 : 84, top = 26, bottom = 24;
  const span = w - left - right - gap, max = 1.72, min = -.42;
  xOf = i => left + i / last * span + (i >= cut ? gap : 0);
  const y = v => top + (max - v) / (max - min) * (h - top - bottom);
  const path = (series, from, to) => line(series.slice(from, to + 1).map((v, i) => [xOf(from + i), y(v / capital - 1)]));
  const grid = [0, .5, 1, 1.5].map(v => `<line x1="${left}" x2="${w - right}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text class="soft" x="0" y="${y(v) + 5}">${v ? pct(v, 0) : '0%'}</text>`).join('');
  const years = ['2020', '2021', '2022', '2023', '2024', '2025', '2026'].map(yr => `<text class="soft" x="${xOf(Q.dates.findIndex(d => d.startsWith(yr)))}" y="${h - 4}">${narrow ? "'" + yr.slice(2) : yr}</text>`).join('');
  const [ours, index] = [Q.equity[last] / capital - 1, Q.benchmark[last] / capital - 1];
  const [ours0, index0] = [Q.equity[cut - 1] / capital - 1, Q.benchmark[cut - 1] / capital - 1];
  box.innerHTML = `<svg height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Quorum made ${pct(ours0, 0)} against ${pct(index0, 0)} for the Nifty 50 in 2020 to 2024, then ${pct(ours, 0)} against ${pct(index, 0)} on unseen data" style="cursor:crosshair;touch-action:pan-y">
    <rect x="${xOf(cut) - 10}" y="0" width="${xOf(last) - xOf(cut) + 10}" height="${h - bottom}" fill="var(--bg)"/>
    <text x="${xOf(cut) - 4}" y="17" style="font-weight:600">${narrow ? "Unseen" : "Unseen data"}</text>${grid}${years}
    ${[[0, cut - 1], [cut, last]].map(([a, b]) => `<path d="${path(Q.benchmark, a, b)}" fill="none" stroke="var(--nifty)" stroke-width="1.6"/><path d="${path(Q.equity, a, b)}" fill="none" stroke="var(--for)" stroke-width="2.4"/>`).join('')}
    ${narrow ? `<text x="${left + 4}" y="17" style="font-weight:600">Quorum ${pct(ours0, 0)}</text><text x="${left + 4}" y="35">Nifty 50 ${pct(index0, 0)}</text>` : ''}
    ${[[cut - 1, ours0, index0, -8, 6], [last, ours, index, 18, -20]].slice(narrow ? 1 : 0).map(([i, a, b, da, db]) => `<g transform="translate(${xOf(i) + 8},0)"><text y="${y(a) + da}" style="font-weight:600">Quorum</text><text y="${y(a) + da + 17}" style="font-weight:600">${pct(a, 0)}</text><text y="${y(b) + db}">Nifty 50</text><text y="${y(b) + db + 17}">${pct(b, 0)}</text></g>`).join('')}
    <g id="cursor"><line y1="0" y2="${h - bottom}" stroke="var(--ink)" stroke-width="1.5"/><circle r="6" fill="var(--for)" stroke="var(--bg)" stroke-width="2"/></g></svg>`;
  box.yOf = y; moveCursor();
  const svg = box.firstChild;
  const dayAt = e => {
    const x = (e.clientX - svg.getBoundingClientRect().left) * w / svg.getBoundingClientRect().width;
    const i = Math.round((x - left - (x > xOf(cut) - gap / 2 ? gap : 0)) / span * last);
    return Math.max(0, Math.min(last, i));
  };
  svg.onpointermove = e => {
    const i = dayAt(e);
    if (e.buttons) go(i);
    tip(`<b>${shortDate(Q.dates[i])}</b><br>Quorum ${pct(Q.equity[i] / capital - 1)}<br>Nifty 50 ${pct(Q.benchmark[i] / capital - 1)}`, e);
  };
  svg.onpointerdown = e => { stop(); go(dayAt(e)); };
  svg.onpointerleave = untip;
});
function moveCursor() {
  if (!$('cursor') || !xOf) return;
  const [bar, dot] = $('cursor').children, x = xOf(today);
  bar.setAttribute('x1', x); bar.setAttribute('x2', x);
  dot.setAttribute('cx', x); dot.setAttribute('cy', $('equity').yOf(Q.equity[today] / capital - 1));
}

/* ---------- the decision room ---------- */
const mark = v => {
  const size = Math.abs(v) / 100, r = 2.5 + size * 8;
  return `<svg width="22" height="22" aria-hidden="true"><circle cx="11" cy="11" r="${(v >= 0 ? r : Math.max(2, r - 1.2)).toFixed(1)}" class="${v >= 0 ? 'for' : 'against'}"/></svg>`;
};
const heldOn = day => allTrades.filter(t => {
  const from = dayOf.get(t.entry_date), to = t.exit_date ? dayOf.get(t.exit_date) : t.period === 'dev' ? cut : last + 1;
  return from <= day && day < to;
});
const startOf = day => day >= cut ? cut : 0;
function accountOn(day) {
  const start = startOf(day), equity = Q.equity[day];
  let peak = capital, before = capital, status = 'normal';
  for (let i = start; i <= day; i++) {
    peak = Math.max(peak, Q.equity[i]);
    if (Q.dates[i].slice(0, 7) < Q.dates[day].slice(0, 7)) before = Q.equity[i];
  }
  for (const e of Q.risk_events) if (e.date >= Q.dates[start] && e.date <= Q.dates[day]) status = e.status;
  return {equity, drawdown: equity / peak - 1, month: equity / before - 1, status, held: heldOn(day)};
}

const slug = symbol => symbol.replace(/[^A-Z0-9-]/g, '');
function go(day, stock) {
  today = Math.max(0, Math.min(last, day)); reveal = false;
  if (stock) chosen = stock;
  $('slider').value = today; $('slider').setAttribute('aria-valuetext', longDate(Q.dates[today]));
  $('date').textContent = shortDate(Q.dates[today]);
  moveCursor(); drawAccount(); drawBoard();
  if (timer || !ready) return;  // while playing or loading, stay quiet and leave the address alone
  $('say').textContent = `${longDate(Q.dates[today])}. ${$('orders').textContent}`;
  remember();
}
/* The address keeps the evening and the stock, so any decision can be linked to. */
function remember() {
  try { history.replaceState(null, '', `#${Q.dates[today]}-${slug(chosen)}`); } catch { /* some viewers forbid it */ }
}
function openFromAddress() {
  const [, date, stock] = location.hash.match(/^#(\d{4}-\d\d-\d\d)(?:-(.+))?$/) || [];
  if (!dayOf.has(date)) return false;
  go(dayOf.get(date), Q.symbols.find(symbol => slug(symbol) === stock));
  $('room').scrollIntoView();
  return true;
}
/* What happened in the market that day, before the evening's decisions. */
function ordersOn(day) {
  const date = Q.dates[day], list = trades => trades.map(t => t.symbol).join(', ');
  const bought = allTrades.filter(t => t.entry_date === date), sold = allTrades.filter(t => t.exit_date === date);
  const stopped = sold.filter(t => t.exit_reason.startsWith('Stop')), chose = sold.filter(t => !stopped.includes(t));
  return [bought.length && `Bought ${list(bought)}.`, chose.length && `Sold ${list(chose)}.`, stopped.length && `Stopped out of ${list(stopped)}.`].filter(Boolean).join(' ') || 'No trades that day.';
}
function drawAccount() {
  const a = accountOn(today), limits = Q.config.limits, scale = capitalised(a.status.split(': ')[0]);
  $('day').textContent = `The evening of ${longDate(Q.dates[today])}`;
  const breadth = votes.breadth, calm = votes.calm, any = [...Array(width).keys()].find(c => action[today * width + c]);
  const cell = today * width + any;
  $('mood').textContent = any === undefined ? 'There is not enough history yet for all five factors to vote.' :
    `Across the market, ${Math.round((breadth[cell] / 100 + 1) * 50)}% of index stocks are in long uptrends and fear is ${calm[cell] >= 0 ? 'fading' : 'building'}. Orders go in at the next morning's open.`;
  $('orders').textContent = ordersOn(today);
  $('account').innerHTML = [
    ['Account', rupees(a.equity), `${pct(a.equity / capital - 1)} since the ${today >= cut ? 'final test' : 'backtest'} began`],
    ['Below its peak', pct(a.drawdown), `limit ${pct(-limits.max_drawdown, 0)}`],
    ['This month', pct(a.month), `target ${pct(limits.monthly_target)}`],
    ['Invested', Math.round(Q.exposure[today] * 100) + '%', 'the rest is cash'],
    ['Holdings', `${a.held.length} of ${Q.config.position.max_positions}`, `at most ${Q.config.position.max_per_sector} in a sector`],
    ['Risk desk', scale, a.status.includes(': ') ? capitalised(a.status.split(': ')[1]) : 'Each new trade may risk 1%'],
  ].map(([k, v, note]) => `<div><dt>${k}</dt><dd>${v}<small>${note}</small></dd></div>`).join('');
}
function drawBoard() {
  const word = $('search').value.trim().toUpperCase();
  const all = [...Array(width).keys()].filter(c => action[today * width + c]).sort((a, b) => score[today * width + b] - score[today * width + a]);
  const count = name => all.filter(c => Q.actions[action[today * width + c]] === name).length;
  for (const button of $('filter').children) {
    const name = button.dataset.f;
    button.setAttribute('aria-pressed', filter === name);
    button.textContent = `${capitalised(name.toLowerCase())} ${name === 'All' ? all.length : count(name)}`;
  }
  const rows = all.filter(c => (filter === 'All' || Q.actions[action[today * width + c]] === filter) && Q.symbols[c].includes(word));
  if (!all.some(c => Q.symbols[c] === chosen) && all.length) chosen = Q.symbols[all[0]];
  const focused = $('board').contains(document.activeElement);
  const entry = rows.some(c => Q.symbols[c] === chosen) ? chosen : Q.symbols[rows[0]];  // the one row Tab lands on
  $('board').innerHTML = `<div class="row top" aria-hidden="true"><span>Stock</span>${Object.values(names).map(n => `<span>${n}</span>`).join('')}<span class="num">Score</span><span></span></div>` +
    (rows.map(c => {
      const cell = today * width + c, act = Q.actions[action[cell]];
      return `<button class="row" data-s="${Q.symbols[c]}" tabindex="${Q.symbols[c] === entry ? 0 : -1}" aria-pressed="${Q.symbols[c] === chosen}" aria-label="${Q.symbols[c]}: ${capitalised(act.toLowerCase())}, score ${(score[cell] / 1000).toFixed(2)}"><span>${Q.symbols[c]}</span>${Object.keys(names).map(n => mark(votes[n][cell])).join('')}<span class="num">${(score[cell] >= 0 ? '+' : '−') + Math.abs(score[cell] / 1000).toFixed(2)}</span><span class="stamp ${act.split(' ')[0]}">${capitalised(act.toLowerCase())}</span></button>`;
    }).join('') || '<p style="padding:16px 8px">No stocks match. Choose All or clear the search.</p>');
  if (focused) $('board').querySelector('[tabindex="0"]')?.focus({preventScroll: true});
  $('allrows').hidden = rows.length <= 8;
  drawDetail();
}
function advice(act, s, inFavour) {
  const {buy_score: buy, sell_score: sell, quorum} = Q.config.decision;
  if (act === 'STAY OUT') return s >= buy ? `The score is high enough, but only ${inFavour} factors agree and a buy needs ${quorum}.` : `It needs ${(buy - s).toFixed(2)} more score to become a buy.`;
  if (act === 'HOLD') return `It would be sold if the score fell ${(s - sell).toFixed(2)} further, or if the price hit its stop.`;
  if (act === 'BUY') return `It would have stayed out if the score were ${(s - buy).toFixed(2)} lower${inFavour === quorum ? ', or if one more factor had turned against it' : ''}.`;
  return `The sell line is ${sell.toFixed(2)}. Small wobbles above it are ignored, because trading on noise only pays the broker.`;
}
function drawDetail() {
  const c = Q.symbols.indexOf(chosen), cell = today * width + c, act = Q.actions[action[cell]];
  if (!act) { $('detail').innerHTML = '<p>Pick a later evening. The factors need more history before they can vote.</p>'; return; }
  const s = score[cell] / 1000, inFavour = Object.keys(names).filter(n => votes[n][cell] > 0).length;
  const bar = v => `<span class="axis"><i class="${v < 0 ? 'neg' : ''}" style="left:${v < 0 ? 50 + v * 50 : 50}%;width:${Math.abs(v) * 50}%"></i></span>`;
  const signed = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2);
  const holding = heldOn(today).find(t => t.symbol === chosen), why = blocked.get(cell);
  const stopAt = holding && holding.entry_price - holding.planned_risk / holding.shares;
  $('detail').innerHTML = `<div class="title"><span class="big">${chosen}</span><span class="stamp ${act.split(' ')[0]}">${capitalised(act.toLowerCase())}</span></div>
    <p>${inFavour} of 5 in favour. ${capitalised(Q.clauses[clause[cell]])}</p>
    ${why ? `<p class="miss">Not bought: ${why.replace(/^already \d+ holdings in (.+)$/, 'every place for $1 stocks is taken')}.</p>` : ''}
    ${Object.entries(names).map(([n, label]) => `<div class="vote"><span>${label}</span>${bar(votes[n][cell] / 100)}<span class="num">${signed(votes[n][cell] / 100)}</span></div>`).join('')}
    <div class="vote total"><span>Score</span><span class="axis"><i class="${s < 0 ? 'neg' : ''}" style="left:${s < 0 ? 50 + s * 50 : 50}%;width:${Math.abs(s) * 50}%"></i><u style="left:${50 + Q.config.decision.sell_score * 50}%" data-tip="Sell line"></u><u style="left:${50 + Q.config.decision.buy_score * 50}%" data-tip="Buy line"></u></span><span class="num">${signed(s)}</span></div>
    <p>${advice(act, s, inFavour)}</p>
    ${holding ? `<p>Held since ${shortDate(holding.entry_date)}: ${holding.shares.toLocaleString('en-IN')} shares at ${rupees(holding.entry_price)}, now ${pct(close[cell] / holding.entry_price - 1)}. Stop at ${rupees(stopAt)}.</p>` : ''}
    <div class="chart" id="price"></div>
    <div class="controls"><button id="reveal">${reveal ? 'Hide the future' : 'Show what happened next'}</button><button id="tolist">Back to the list</button></div>`;
  drawPrice(c, holding, stopAt);
  $('reveal').onclick = () => { reveal = !reveal; drawDetail(); $('reveal').focus({preventScroll: true}); };
  $('tolist').onclick = () => { $('filter').scrollIntoView(); $('board').querySelector('[tabindex="0"]')?.focus({preventScroll: true}); };
}
function drawPrice(c, holding, stopAt) {
  const box = $('price'), w = box.clientWidth, h = 170, from = Math.max(0, today - 90), to = Math.min(last, today + (reveal ? 60 : 0)), end = Math.min(last, today + 60);
  const points = [];
  for (let i = from; i <= to; i++) if (close[i * width + c]) points.push([i, close[i * width + c]]);
  const values = points.map(p => p[1]).concat(stopAt || []), lo = Math.min(...values), hi = Math.max(...values);
  const x = i => (i - from) / (end - from || 1) * w, y = v => 24 + (hi - v) / (hi - lo || 1) * (h - 40);
  const past = points.filter(p => p[0] <= today), next = points.filter(p => p[0] >= today), now = past.at(-1);
  const after = next.at(-1);
  box.innerHTML = `<svg height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${chosen} closing price"><rect x="${x(today)}" width="${w - x(today)}" height="${h}" fill="var(--pick)"/>
    ${stopAt ? `<line x1="0" x2="${x(today)}" y1="${y(stopAt)}" y2="${y(stopAt)}" stroke="var(--against)" stroke-dasharray="4 4"/><text x="0" y="${y(stopAt) - 5}">Stop</text>` : ''}
    <path d="${line(past.map(p => [x(p[0]), y(p[1])]))}" fill="none" stroke="var(--ink)" stroke-width="2"/>
    ${reveal && next.length > 1 ? `<path d="${line(next.map(p => [x(p[0]), y(p[1])]))}" fill="none" stroke="var(--for)" stroke-width="2.4"/><text x="${w - 4}" y="16" text-anchor="end">${pct(after[1] / now[1] - 1)} in ${after[0] - today} days</text>` : `<text x="${x(today) + 10}" y="16" class="soft">Not known yet</text>`}
    <circle cx="${x(now[0])}" cy="${y(now[1])}" r="5" fill="var(--for)" stroke="var(--bg)" stroke-width="2"/><text x="0" y="14">${rupees(now[1])}</text></svg>`;
}

/* ---------- factors ---------- */
const factorText = {
  leadership: ['Is this stock beating the other 49?', 'Six-month return, ranked. The last week is skipped because very recent jumps tend to reverse.', 'Big investors buy slowly, so strength tends to continue. This is the best-documented effect in stock markets.', 'Prices'],
  dip: ['Is it cheaper than last week?', 'Five-day return against the other stocks, ranked upside down.', 'Large, heavily traded stocks often bounce after a short drop. It stops the system chasing a stock on its best day.', 'Prices'],
  breadth: ['Is the whole market healthy?', 'The share of Nifty 50 stocks above their own 200-day average.', 'An index can rise on five giants while most stocks fall. A wide advance is safer to join than a narrow one.', 'All 50 stocks'],
  calm: ['Is fear fading or building?', 'India VIX against its own 50-day average.', 'VIX is the price of insurance on the market. We watch its direction, because we expect better entries as panic fades than as it builds.', 'Options market'],
  take_home: ['Are buyers keeping their shares?', 'The last 10 days of delivery share against the stock\'s own 60-day habit, ranked.', 'In these stocks about half of all traded shares are flipped before the close. NSE publishes how many were actually taken home. When that share rises above a stock\'s own habit, owners are replacing day traders.', 'NSE delivery files'],
};
const effect = (label, change) => `<div class="effect"><span>${label}</span><span class="axis"><i class="${change < 0 ? 'neg' : ''}" style="left:${change < 0 ? 50 + Math.max(-1, change / .08) * 50 : 50}%;width:${Math.min(1, Math.abs(change) / .08) * 50}%"></i></span><span class="num">${pct(change).replace('%', '')} pts</span></div>`;
$('factorlist').innerHTML = Object.entries(factorText).map(([n, [question, how, reason, source]]) => {
  const change = p => Q.evidence[p].without[n].annual_return - Q.evidence[p].full.annual_return;
  const word = p => Math.abs(change(p)) < .006 ? 'made little difference' : change(p) < 0 ? 'helped' : 'hurt';
  return `<div class="factor"${n === 'take_home' ? ' id="own"' : ''}><div><h3 style="margin:0">${names[n]}</h3><p>${question}</p>${n === 'take_home' ? '<span class="own">Our own factor</span>' : ''}</div>
    <div><p>${reason}</p><p>${how} Source: ${source.toLowerCase().replace('nse', 'NSE')}.</p></div>
    <div><p style="font-size:15px;margin-bottom:8px">Without it, the yearly return changes by</p>${effect('2020–24', change('dev'))}${effect('Unseen', change('final'))}
    <p style="font-size:15px">${word('dev') === word('final') ? `It ${word('dev')} in both periods.` : `It ${word('dev')} in development and ${word('final')} on unseen data.`}</p></div></div>`;
}).join('');

/* ---------- results ---------- */
const [dev, fin] = [Q.summary.dev, Q.summary.final], limits = Q.config.limits;
const verdict = (ok, text) => `<span class="${ok ? 'ok' : 'miss'}">${text}<span class="verdict">${ok ? 'Met' : 'Missed'}</span></span>`;
$('summary').innerHTML = `<thead><tr><th></th><th>Quorum 2020–24</th><th>Nifty 50</th><th>Quorum, unseen 2025–26</th><th>Nifty 50</th></tr></thead><tbody>` + [
  ['Total return', ...[dev, fin].flatMap(p => [pct(p.ours.total_return), pct(p.index.total_return)])],
  ['Return per year', ...[dev, fin].flatMap(p => [pct(p.ours.annual_return), pct(p.index.annual_return)])],
  ['Largest drawdown (limit −20%)', ...[dev, fin].flatMap(p => [verdict(p.ours.max_drawdown > -limits.max_drawdown, pct(p.ours.max_drawdown)), pct(p.index.max_drawdown)])],
  ['Average month (target +1.5%)', ...[dev, fin].flatMap(p => [verdict(p.targets.average_month >= limits.monthly_target, pct(p.targets.average_month, 2)), ''])],
  ['Months on target', ...[dev, fin].flatMap(p => [`${p.targets.months_on_target} of ${p.targets.months}`, ''])],
  ['Worst trade, share of account (limit −1%)', ...[dev, fin].flatMap(p => [verdict(p.targets.worst_trade >= -.01, pct(p.targets.worst_trade, 2)), ''])],
  ['Trades past that limit, all overnight gaps', ...[dev, fin].flatMap(p => [`${p.trades.trades_over_risk_limit} of ${p.trades.trades}`, ''])],
  ['Win rate', ...[dev, fin].flatMap(p => [Math.round(p.trades.win_rate * 100) + '%', ''])],
  ['Average win and loss', ...[dev, fin].flatMap(p => [`${pct(p.trades.average_win)} / ${pct(p.trades.average_loss)}`, ''])],
].map(r => `<tr><th scope="row">${r[0]}</th>${r.slice(1).map(v => `<td>${v}</td>`).join('')}</tr>`).join('') + '</tbody>';

chart('quarters', (box, w) => {
  const rows = [...Object.entries(dev.periods.quarters), ...Object.entries(fin.periods.quarters)], h = 300, left = 44, step = (w - left) / rows.length, y = v => 130 - v * 380;
  box.innerHTML = `<svg height="${h}" viewBox="0 0 ${w} ${h}"><rect x="${left + 20 * step}" width="${8 * step}" height="${h - 24}" fill="var(--pick)"/><text x="${left + 20 * step + 6}" y="16">Unseen</text>
    ${[-.2, 0, .2].map(v => `<line x1="${left}" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text class="soft" x="0" y="${y(v) + 5}">${v ? pct(v, 0) : '0%'}</text>`).join('')}
    ${rows.map(([q, [a, b]], i) => `<g data-tip="<b>${q}</b><br>Quorum ${pct(a)}<br>Nifty 50 ${pct(b)}"><rect x="${left + i * step}" width="${step}" height="${h - 24}" fill="transparent"/><rect x="${left + i * step + step * .12}" width="${step * .5}" y="${Math.min(y(0), y(a))}" height="${Math.abs(y(a) - y(0))}" fill="var(--for)"/><rect x="${left + i * step + step * .66}" width="${step * .2}" y="${Math.min(y(0), y(b))}" height="${Math.abs(y(b) - y(0))}" fill="var(--nifty)"/></g>`).join('')}
    ${[...Array(7).keys()].map(i => `<text class="soft" x="${left + i * 4 * step}" y="${h - 4}">${w < 420 ? "'" + (20 + i) : 2020 + i}</text>`).join('')}</svg>
    <p class="key">Wide bars are Quorum, thin bars are the Nifty 50.</p>`;
});
const months = {...dev.months, ...fin.months};
$('months').innerHTML = ['2020', '2021', '2022', '2023', '2024', '2025', '2026'].map(y => `<div class="months"><span class="year">${y}</span>${[...Array(12).keys()].map(m => {
  const v = months[`${y}-${String(m + 1).padStart(2, '0')}`], name = new Date(+y, m).toLocaleDateString('en-IN', {month: 'long', year: 'numeric'});
  return v === undefined ? '<span></span>' : `<span class="${v >= limits.monthly_target ? 'hit' : ''}" style="background:${tint(v, .1)}" data-tip="${name}: ${pct(v)}">${(v * 100).toFixed(1).replace('-', '−')}</span>`;
}).join('')}</div>`).join('') + `<p class="key">January to December, left to right, in percent. Outlined months reached the target: ${dev.targets.months_on_target} of 60 in development, ${fin.targets.months_on_target} of 24 on unseen data.</p>`;

/* ---------- stress tests ---------- */
$('luck').innerHTML = ['dev', 'final'].map(p => `<div><div id="luck-${p}" class="chart"></div></div>`).join('');
for (const p of ['dev', 'final']) chart(`luck-${p}`, (box, w) => {
  const runs = Q.evidence[p].luck, ours = Q.evidence[p].full.annual_return, bins = {}, h = 210, size = .01, lo = -.16, hi = .24;
  runs.forEach(v => { const b = Math.floor(v / size); bins[b] = (bins[b] || 0) + 1; });
  const top = Math.max(...Object.values(bins)), x = v => (v - lo) / (hi - lo) * w, y = n => h - 26 - n / top * (h - 84), beat = runs.filter(v => v < ours).length / runs.length;
  box.innerHTML = `<p><b>${p === 'dev' ? '2020–24' : 'Unseen 2025–26'}:</b> Quorum beat ${Math.round(beat * 100)}% of the blind versions.</p><svg height="${h}" viewBox="0 0 ${w} ${h}">
    ${Object.entries(bins).map(([b, n]) => `<rect data-tip="${n} blind versions made ${pct(b * size, 0)} to ${pct((+b + 1) * size, 0)} a year" x="${x(b * size) + 1}" width="${x(size) - x(0) - 2}" y="${y(n)}" height="${h - 26 - y(n)}" fill="var(--nifty)"/>`).join('')}
    <line x1="${x(ours)}" x2="${x(ours)}" y1="26" y2="${h - 26}" stroke="var(--for)" stroke-width="3"/><text x="${x(ours)}" y="18" text-anchor="middle" style="font-weight:600">Quorum ${pct(ours)}</text>
    ${[-.1, 0, .1, .2].map(v => `<text class="soft" x="${x(v)}" y="${h - 6}" text-anchor="middle">${v ? pct(v, 0) : '0%'}</text>`).join('')}</svg>`;
});
$('nearby').innerHTML = ['dev', 'final'].map(p => {
  const grid = Q.evidence[p].nearby, sells = [...new Set(grid.map(r => r.sell_score))], buys = [...new Set(grid.map(r => r.buy_score))];
  return `<div><p style="margin-bottom:8px"><b>${p === 'dev' ? '2020–24' : 'Unseen 2025–26'}</b></p><div class="grid5"><span class="side"></span>${sells.map(s => `<span>Sell ${s.toFixed(2).replace('-', '−')}</span>`).join('')}${buys.map(b => `<span class="side">Buy ${b.toFixed(2)}</span>${sells.map(s => {
    const v = grid.find(r => r.buy_score === b && r.sell_score === s).annual_return;
    return `<span class="${b === Q.config.decision.buy_score && s === Q.config.decision.sell_score ? 'ours' : ''}" style="background:${tint(v, .25)}">${pct(v, 0)}</span>`;
  }).join('')}`).join('')}</div></div>`;
}).join('');
$('costs').innerHTML = `<thead><tr><th>Yearly return at</th>${Object.keys(Q.evidence.dev.costs).map(t => `<th>${t === '0' ? 'No costs' : t === '1' ? 'Real costs' : t + '× costs'}</th>`).join('')}</tr></thead><tbody>${['dev', 'final'].map(p => `<tr><th scope="row">${p === 'dev' ? '2020–24' : 'Unseen 2025–26'}</th>${Object.values(Q.evidence[p].costs).map(r => `<td>${pct(r.annual_return)}</td>`).join('')}</tr>`).join('')}</tbody>`;

/* ---------- why it failed ---------- */
const top10 = Q.trades.dev.filter(t => t.exit_date).map(t => t.profit).sort((a, b) => b - a).slice(0, 10).reduce((a, b) => a + b, 0);
$('whytext').textContent = `The system takes many small losses and waits for a few large gains. In 2020–24, ${Math.round(dev.big_winners * 100)}% of trades gained over 20%, and the best ten earned ${rupees(top10)} of the ${rupees(dev.ours.total_return * capital)} total. On unseen data only ${Math.round(fin.big_winners * 100)}% did. The small losses kept coming and nothing paid for them.`;
chart('strip', (box, w) => {
  const h = 250, left = w < 560 ? 0 : 130, lo = -.27, hi = 1.25, x = v => left + 8 + (v - lo) / (hi - lo) * (w - left - 16), lane = {dev: 78, final: 182};
  const dots = ['dev', 'final'].map(p => {
    const used = {};
    return Q.trades[p].filter(t => t.exit_date).sort((a, b) => a.return - b.return).map(t => {
      const slot = Math.round(x(t.return) / 5), n = used[slot] = (used[slot] || 0) + 1, offset = Math.ceil((n - 1) / 2) * (n % 2 ? 1 : -1) * (w < 560 ? 3 : 4);
      return `<circle data-tip="<b>${t.symbol}</b> ${pct(t.return)}<br>${shortDate(t.entry_date)} to ${shortDate(t.exit_date)}" cx="${x(t.return).toFixed(1)}" cy="${lane[p] + offset}" r="4" fill="var(${t.return > 0 ? '--for' : '--against'})" fill-opacity=".72"/>`;
    }).join('');
  }).join('');
  box.innerHTML = `<svg height="${h}" viewBox="0 0 ${w} ${h}"><rect x="${x(.2)}" width="${w - x(.2)}" height="${h - 24}" fill="var(--pick)"/><text x="${x(.2) + 8}" y="18">Gained over 20%</text>
    <line x1="${x(0)}" x2="${x(0)}" y1="0" y2="${h - 24}" stroke="var(--ink)"/>
    ${[['dev', '2020–24', dev], ['final', 'Unseen', fin]].map(([p, label, s]) => `<text x="${left ? 0 : x(.45)}" y="${lane[p] - (left ? 4 : 42)}" style="font-weight:600">${label}</text><text class="soft" x="${left ? 0 : x(.45)}" y="${lane[p] - (left ? -14 : 25)}">${s.trades.trades} trades</text>`).join('')}
    ${dots}${[0, .2, .5, 1].map(v => `<text class="soft" x="${x(v)}" y="${h - 5}" text-anchor="middle">${v ? pct(v, 0) : '0%'}</text>`).join('')}</svg>`;
});
const without = (p, n) => Q.evidence[p].without[n].annual_return;
$('held').innerHTML = [
  `The account never fell past its limit. The worst drawdown was ${pct(fin.ours.max_drawdown)} against a ${pct(-limits.max_drawdown, 0)} limit.`,
  `No trade lost more than ${Math.abs(fin.targets.worst_trade * 100).toFixed(1)}% of the account. The ${fin.trades.trades_over_risk_limit} that passed 1% all opened below their stop.`,
  `Take-home, our own factor, was the most useful one on unseen data. Without it the loss would have been ${pct(without('final', 'take_home'))} a year instead of ${pct(Q.evidence.final.full.annual_return)}.`,
].map(t => `<li>${t}</li>`).join('');
$('learned').innerHTML = [
  'We would not trade this with real money. Good risk rules limit a loss. They do not create an edge.',
  'The warning was visible in development: ten trades made most of the profit. We should have treated that as a red flag, not a feature.',
  'We did not re-tune after seeing the result. The honest next step is to wait for new data, not to reuse this data.',
].map(t => `<li>${t}</li>`).join('');

/* ---------- trades ---------- */
const views = {'All trades': () => true, 'Unseen data': t => t.period === 'final', 'Winners': t => t.profit > 0, 'Losers': t => t.profit <= 0, 'Stopped out': t => t.exit_reason.startsWith('Stop')};
function drawTrades() {
  for (const button of $('tradefilter').children) button.setAttribute('aria-pressed', button.dataset.t === which);
  const rows = allTrades.filter(t => t.exit_date && views[which](t)).sort((a, b) => b.exit_date.localeCompare(a.exit_date));
  $('ledger').innerHTML = rows.slice(0, shown).map(t => `<button class="trade" data-day="${dayOf.get(t.entry_date) - 1}" data-s="${t.symbol}"><b>${t.symbol}</b><span>${shortDate(t.entry_date)} to ${shortDate(t.exit_date)}</span><span class="${t.profit > 0 ? 'ok' : 'miss'}">${pct(t.return)}</span><span>Bought: ${t.entry_reason}</span><span>Sold: ${t.exit_reason}</span></button>`).join('');
  $('more').hidden = shown >= rows.length;
}

/* ---------- controls ---------- */
function stop() { clearInterval(timer); timer = null; $('play').textContent = 'Play'; $('play').setAttribute('aria-label', 'Play through the days'); }
$('slider').max = last;
$('filter').innerHTML = ['All', 'BUY', 'SELL', 'HOLD', 'STAY OUT'].map(name => `<button data-f="${name}"></button>`).join('');
$('tradefilter').innerHTML = Object.keys(views).map(name => `<button data-t="${name}">${name}</button>`).join('');
$('board').classList.add('short');
$('allrows').onclick = () => { $('allrows').textContent = $('board').classList.toggle('short') ? 'Show all stocks' : 'Show fewer'; };
$('slider').oninput = e => { stop(); go(+e.target.value); };
$('prev').onclick = () => { stop(); go(today - 1); };
$('next').onclick = () => { stop(); go(today + 1); };
$('nexttrade').onclick = () => {
  stop();
  const next = allTrades.map(t => dayOf.get(t.entry_date)).filter(day => day > today).sort((a, b) => a - b)[0];
  if (next !== undefined) go(next, allTrades.find(t => t.entry_date === Q.dates[next]).symbol);
};
$('play').onclick = () => {
  if (timer) { stop(); return go(today); }
  $('play').textContent = 'Pause'; $('play').setAttribute('aria-label', 'Pause');
  timer = setInterval(() => today >= last ? stop() : go(today + 1), 220);
};
const jumps = [['Covid crash', '2020-03-23'], ['Vaccine rally', '2020-11-09'], ['Election shock', '2024-06-04'], ['Tariff crash', '2025-04-07'], ['Latest evening', Q.dates[last]]];
$('jumps').innerHTML = jumps.map(([label, d]) => `<button data-j="${dayOf.get(d)}">${label}</button>`).join('');
$('jumps').onclick = e => { const b = e.target.closest('button'); if (b) { stop(); go(+b.dataset.j); $('room').scrollIntoView(); } };
$('filter').onclick = e => { const b = e.target.closest('button'); if (b) { filter = b.dataset.f; drawBoard(); } };
$('search').oninput = drawBoard;
$('board').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  chosen = b.dataset.s; reveal = false;
  for (const row of $('board').querySelectorAll('button')) { row.setAttribute('aria-pressed', row === b); row.tabIndex = row === b ? 0 : -1; }
  drawDetail(); stampIn(); remember();
  $('say').textContent = $('detail').querySelector('p').textContent;
  if (innerWidth <= 980) $('detail').scrollIntoView({block: 'nearest'});
};
/* Up and down move through the stocks, so the list is one Tab stop instead of fifty. */
$('board').onkeydown = e => {
  const rows = [...$('board').querySelectorAll('button')].filter(row => row.offsetParent), at = rows.indexOf(document.activeElement);
  const to = {ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1}[e.key];
  if (at < 0 || to === undefined || !rows[to]) return;
  e.preventDefault(); rows[to].focus(); rows[to].click();
};
function stampIn() {
  $('detail').classList.remove('fresh'); void $('detail').offsetWidth; $('detail').classList.add('fresh');
}
$('tradefilter').onclick = e => { const b = e.target.closest('button'); if (b) { which = b.dataset.t; shown = 25; drawTrades(); } };
$('more').onclick = () => { shown += 25; drawTrades(); };
$('ledger').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  stop(); filter = 'All'; $('search').value = ''; chosen = b.dataset.s; go(Math.max(0, +b.dataset.day)); $('room').scrollIntoView(); stampIn();
};

/* ---------- guided tour ---------- */
const stops = [
  {day: '2024-06-04', stock: 'BPCL', at: 'detail', title: 'A decision, start to finish',
    text: 'The market dropped on election results day. For BPCL, four factors vote for and one votes against. The score of +0.37 clears the buy line at 0.25, so the system buys at the next open.'},
  {day: '2024-06-04', stock: 'COALINDIA', at: 'detail', title: 'The risk desk can say no',
    text: 'Coal India also scored enough to buy. It was blocked, because two better-scoring energy stocks had taken both places. Risk rules can block a trade but never start one.'},
  {day: '2020-03-23', at: 'account', title: 'The day staying out paid off',
    text: 'At the bottom of the Covid crash the account was fully in cash, 9% below its peak. The Nifty 50 was 38% below its own.'},
  {at: 'own', title: 'The factor we came up with',
    text: 'NSE publishes how many traded shares buyers actually kept. Rising above a stock\'s own habit counts in its favour. It is the only factor that clearly helped in both periods.'},
  {at: 'strip', title: 'Where it failed',
    text: 'The system depends on a few big winners. On unseen data they stopped coming, and it lost 6% while the Nifty gained 8%. We changed nothing after seeing that.'},
];
function showStop(i) {
  document.querySelector('.spot')?.classList.remove('spot');
  step = i; const at = stops[i], open = !!at;
  $('tour').hidden = !open; document.documentElement.classList.toggle('touring', open);
  if (!open) return $('tourstart').focus({preventScroll: true});
  if (at.day) { filter = 'All'; $('search').value = ''; go(dayOf.get(at.day), at.stock); }
  $('tourtitle').textContent = at.title; $('tourtext').textContent = at.text;
  $('tourcount').textContent = `${i + 1} of ${stops.length}`;
  $('tourback').disabled = !i; $('tournext').textContent = i === stops.length - 1 ? 'Finish' : 'Next';
  const target = $(at.at); target.classList.add('spot');
  target.scrollIntoView({block: at.day ? 'start' : 'center'});
  if (at.at === 'detail') stampIn();
  $('tourtitle').focus({preventScroll: true});
}
$('tourstart').onclick = () => { stop(); showStop(0); };
$('tournext').onclick = () => showStop(step + 1);
$('tourback').onclick = () => showStop(step - 1);
$('tourend').onclick = () => showStop(-1);
addEventListener('keydown', e => { if (e.key === 'Escape' && step >= 0) showStop(-1); });

/* ---------- mark the current section in the menu ---------- */
const links = [...document.querySelectorAll('nav a')];
const watcher = new IntersectionObserver(entries => entries.forEach(entry => {
  const link = links.find(a => a.hash === '#' + entry.target.id);
  entry.isIntersecting ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current');
}), {rootMargin: '-30% 0px -69% 0px'});
links.forEach(a => watcher.observe(document.querySelector(a.hash)));
$('foot').textContent = `Historical data only, no real money, not investment advice. NSE daily data, ${longDate(Q.dates[0])} to ${longDate(Q.dates[last])}. Dividends are left out on both sides. The unseen data was opened once, with rules ${Q.seal.rules}${Q.seal.intact ? ', and those rules have not changed since' : ', and the rules have changed since, so it no longer counts as unseen'}.`;

if (!openFromAddress()) go(today);
addEventListener('hashchange', openFromAddress);
drawTrades(); ready = true;
const redraw = () => { drawers.forEach(d => d()); drawDetail(); };
let before = 0;
new ResizeObserver(() => { if (innerWidth !== before) { before = innerWidth; redraw(); } }).observe(document.body);
}
