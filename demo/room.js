'use strict';
/* The decision room: choose an evening, see how all fifty stocks were voted on, and open any one of them. */
let today = dayOf.get('2024-06-04'), chosen = 'BPCL', filter = 'All', reveal = false, timer = null, ready = false;
const actionOn = (day, c) => Q.actions[action[day * width + c]], act = c => actionOn(today, c);

/* ---------- the towers: one a stock, sector by sector, each built from its five votes ---------- */
const VOTE_TALL = .6, SCORE_TALL = 3.6;  // how high a full vote and a full score are drawn
let pile = 'Votes', spotlight = -1;      // spotlight is the one factor in full colour, or -1 for all
const piles = {
  Votes: 'One tower per stock, one colour per factor. Up is a vote for, down is a vote against. ' +
    'Choose a tower or a colour.',
  Score: 'The five votes added up. A tower that crosses the red line has enough score to buy.',
};
function ballot(c) {
  const cell = today * width + c;
  const cast = Object.entries(names).map(([n, name]) => `${name} ${points(votes[n][cell] / 100)}`);
  return `<b>${Q.symbols[c]}</b> ${plainAction(act(c))} ${points(score[cell] / 1000)}<br>${Q.sectors[c]}<br>` +
    cast.join('<br>');
}
const chamber = solid && new BoxScene($('chamber'), {
  camera: {target: [0, .1, 0], distance: 34, yaw: -.2, pitch: .2, swing: .9, across: 13.2, high: 3.6},
  onHover: (c, e) => c === null ? untip() : tip(ballot(c), e),
  onPick: c => { pause(); chosen = Q.symbols[c]; reveal = false; drawBoard(); stampIn(); remember(); },
});

/* One stock's tower. Votes stack away from the ground, scores add up to one height. Returns the top. */
function drawTower(c, spot, paint) {
  const cell = today * width + c, s = score[cell] / 1000, scores = pile === 'Score';
  let above = .06, below = -.06;
  Object.keys(names).forEach((n, k) => {
    const v = votes[n][cell] / 100;
    let ends, pale = act(c) === 'STAY OUT' ? .62 : 0;
    if (scores) ends = [s * SCORE_TALL * k / 5, s * SCORE_TALL * (k + 1) / 5];
    else if (v > 0) { ends = [above, above + v * VOTE_TALL]; above = ends[1] + .035; }
    else { ends = [below, below + v * VOTE_TALL]; below = ends[1] - .035; }
    if (spotlight >= 0 && !scores) pale = spotlight === k ? 0 : .88;
    const base = scores ? (s > 0 ? paint.good : paint.bad) : paint.hues[k];
    chamber.set(`${c}:${k}`, {...spot, width: .32, depth: .32, low: Math.min(...ends), high: Math.max(...ends),
      colour: blend(base, paint.paper, pale)});
  });
  return scores ? Math.max(0, s * SCORE_TALL) : above;
}
function drawChamber() {
  if (!chamber) return;
  const paint = {good: colour('--for'), bad: colour('--against'), ink: colour('--ink'), paper: colour('--bg'),
    hues: [1, 2, 3, 4, 5].map(k => colour(`--c${k}`))};
  const members = columns.filter(act).sort((a, b) => Q.sectors[a].localeCompare(Q.sectors[b]) || a - b);
  const held = new Set(heldOn(today).map(t => t.symbol)), spots = {}, scores = pile === 'Score';
  const ground = {x: 0, z: 0, width: members.length * .5 + .6, depth: .03};
  const buyLine = Q.config.decision.buy_score * SCORE_TALL, thin = scores ? .012 : 0;
  chamber.tag('pick', '', null);  // first in line, so the chosen stock's label always shows
  chamber.tag('line', 'Buy line', scores && [13.2, buyLine, 0]);
  chamber.set('ground', {...ground, low: -.012, high: .012, colour: paint.ink});
  chamber.set('buyline', {...ground, low: buyLine - thin, high: buyLine + thin, colour: paint.bad});
  for (const c of columns.filter(c => !act(c)))
    for (const part of ['seat', 0, 1, 2, 3, 4]) chamber.boxes.delete(`${c}:${part}`);
  members.forEach((c, i) => {
    const spot = {x: (i - (members.length - 1) / 2) * .5, z: 0, key: c, pace: 11 - 6 * i / members.length};
    const picked = Q.symbols[c] === chosen, size = picked ? .5 : .4, dark = picked || held.has(Q.symbols[c]);
    chamber.set(`${c}:seat`, {...spot, width: size, depth: size, low: -.04, high: .04,
      colour: dark ? paint.ink : blend(paint.paper, paint.ink, .2)});
    const top = drawTower(c, spot, paint), s = score[today * width + c] / 1000;
    (spots[Q.sectors[c]] ||= []).push(spot.x);
    if (picked) chamber.tag('pick', `<b>${chosen}</b> ${plainAction(act(c))} ${points(s)}`, [spot.x, top + .2, 0]);
  });
  for (const name of new Set(Q.sectors)) {
    const at = spots[name] || [], middle = at.reduce((a, b) => a + b, 0) / at.length;
    chamber.tag(`sector:${name}`, name, at.length > 3 && [middle, -2.85, 0]);
  }
  $('pilekey').textContent = piles[pile];
  for (const button of $('pile').children) button.setAttribute('aria-pressed', button.dataset.p === pile);
  for (const button of $('legend').children) button.setAttribute('aria-pressed', +button.dataset.k === spotlight);
  chamber.wake();
}

/* ---------- the account that evening ---------- */
const heldOn = day => allTrades.filter(t => {
  const from = dayOf.get(t.entry_date);
  const to = t.exit_date ? dayOf.get(t.exit_date) : t.period === 'dev' ? cut : last + 1;
  return from <= day && day < to;
});
function accountOn(day) {
  const start = day >= cut ? cut : 0, equity = Q.equity[day];  // the final test began with a fresh account
  const peak = Math.max(capital, ...Q.equity.slice(start, day + 1));
  const events = Q.risk_events.filter(e => e.date >= Q.dates[start] && e.date <= Q.dates[day]);
  return {equity, drawdown: equity / peak - 1, status: events.at(-1)?.status || 'normal', held: heldOn(day)};
}
/* What happened in the market that day, before the evening's decisions. */
function ordersOn(day) {
  const date = Q.dates[day], sold = allTrades.filter(t => t.exit_date === date);
  const say = (word, trades) => trades.length ? `${word} ${trades.map(t => t.symbol).join(', ')}.` : '';
  const stopped = t => t.exit_reason.startsWith('Stop');
  return [say('Bought', allTrades.filter(t => t.entry_date === date)), say('Sold', sold.filter(t => !stopped(t))),
    say('Stopped out of', sold.filter(stopped))].filter(Boolean).join(' ') || 'No trades that day.';
}
function drawAccount() {
  const a = accountOn(today), {max_drawdown: limit} = Q.config.limits, position = Q.config.position;
  const cell = today * width + columns.find(act), [status, reason] = a.status.split(': ').map(capitalised);
  const uptrends = Math.round((votes.breadth[cell] / 100 + 1) * 50);
  const fear = votes.calm[cell] >= 0 ? 'fading' : 'building';
  $('mood').textContent = Number.isNaN(cell) ? 'There is not enough history yet for all five factors to vote.' :
    `Across the market, ${uptrends}% of index stocks are in long uptrends and fear is ${fear}. ` +
    "Orders go in at the next morning's open.";
  $('orders').textContent = ordersOn(today);
  $('account').innerHTML = [
    ['Account', rupees(a.equity),
      `${pct(a.equity / capital - 1)} since the ${today >= cut ? 'final test' : 'backtest'} began`],
    ['Below its peak', pct(a.drawdown), `limit ${pct(-limit, 0)}`],
    ['Holdings', `${a.held.length} of ${position.max_positions}`, `at most ${position.max_per_sector} in a sector`],
    ['Risk desk', status, reason || 'Each new trade may risk 1%'],
  ].map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value}<small>${note}</small></dd></div>`).join('');
}

/* ---------- every stock that evening ---------- */
/* A vote as a small bar: above the line is for, below is against. */
function voteBar(v, k) {
  const h = Math.max(2, Math.abs(v) / 100 * 19), up = v >= 0;
  return `<svg width="24" height="42" ${hue(k)} aria-hidden="true"><path d="M2 21H22" stroke="var(--line)"/>
    ${rect(6, up ? 21 - h : 21, 12, h, `class="${up ? 'up' : 'down'}"`)}</svg>`;
}
const stamp = act => `<span class="stamp ${act.split(' ')[0]}">${plainAction(act)}</span>`;
function boardRow(c, i, entry) {
  const cell = today * width + c, symbol = Q.symbols[c], s = points(score[cell] / 1000);
  return `<button class="row" style="--i:${i}" data-s="${symbol}" tabindex="${symbol === entry ? 0 : -1}"
    aria-pressed="${symbol === chosen}" aria-label="${symbol}: ${plainAction(act(c))}, score ${s}">
    <span>${symbol}</span>${Object.keys(names).map((n, k) => voteBar(votes[n][cell], k)).join('')}
    <span class="num">${s}</span>${stamp(act(c))}</button>`;
}
const boardHead = `<div class="row top" aria-hidden="true"><span>Stock</span>
  ${Object.values(names).map((name, k) => `<span ${hue(k)}>${name}</span>`).join('')}
  <span class="num">Score</span><span></span></div>`;
function drawBoard() {
  const word = $('search').value.trim().toUpperCase();
  const all = columns.filter(act).sort((a, b) => score[today * width + b] - score[today * width + a]);
  const count = name => name === 'All' ? all.length : all.filter(c => act(c) === name).length;
  for (const button of $('filter').children) {
    button.setAttribute('aria-pressed', filter === button.dataset.f);
    button.textContent = `${plainAction(button.dataset.f)} ${count(button.dataset.f)}`;
  }
  const verdict = count('BUY') ? `buy ${count('BUY')} of ${all.length} stocks` : 'buy nothing';
  $('day').textContent = `On ${longDate(Q.dates[today])}, ` +
    (all.length ? `the vote says ${verdict}` : 'there is no vote yet');
  if (all.length && !all.some(c => Q.symbols[c] === chosen)) chosen = Q.symbols[all[0]];
  const rows = all.filter(c => (filter === 'All' || act(c) === filter) && Q.symbols[c].includes(word));
  const entry = rows.some(c => Q.symbols[c] === chosen) ? chosen : Q.symbols[rows[0]];  // the row Tab lands on
  const focused = $('board').contains(document.activeElement);
  $('board').innerHTML = boardHead + (rows.map((c, i) => boardRow(c, i, entry)).join('') ||
    '<p style="padding:16px 8px">No stocks match. Choose All or clear the search.</p>');
  if (focused) $('board').querySelector('[tabindex="0"]')?.focus({preventScroll: true});
  $('allrows').hidden = rows.length <= 8;
  drawDetail();
}

/* ---------- one stock: its votes, the decision and the price ---------- */
function advice(act, s, inFavour) {
  const {buy_score: buy, sell_score: sell, quorum} = Q.config.decision;
  if (act === 'STAY OUT' && s >= buy)
    return `The score is high enough, but only ${inFavour} factors agree and a buy needs ${quorum}.`;
  if (act === 'STAY OUT') return `It needs ${(buy - s).toFixed(2)} more score to become a buy.`;
  if (act === 'HOLD')
    return `It would be sold if the score fell ${(s - sell).toFixed(2)} further, or if the price hit its stop.`;
  if (act === 'BUY') return `It would have stayed out if the score were ${(s - buy).toFixed(2)} lower` +
    `${inFavour === quorum ? ', or if one more factor had turned against it' : ''}.`;
  return `The sell line is ${sell.toFixed(2)}. Small wobbles above it are ignored, ` +
    'because trading on noise only pays the broker.';
}
function drawDetail() {
  cancelAnimationFrame(growing);
  drawChamber();
  const c = Q.symbols.indexOf(chosen), cell = today * width + c, decision = act(c);
  if (!decision) {
    $('detail').innerHTML = '<p>Pick a later evening. The factors need more history before they can vote.</p>';
    return;
  }
  const s = score[cell] / 1000, inFavour = Object.keys(names).filter(n => votes[n][cell] > 0).length;
  const {buy_score: buy, sell_score: sell} = Q.config.decision;
  const why = blocked.get(cell)?.replace(/^already \d+ holdings in (.+)$/, 'every place for $1 stocks is taken');
  const holding = heldOn(today).find(t => t.symbol === chosen);
  const stopAt = holding && holding.entry_price - holding.planned_risk / holding.shares;
  const row = (name, v, more = '', style = '') =>
    `<div class="vote ${more && 'total'}" ${style}><span>${name}</span>${axisBar(v, more)}
      <span class="num">${points(v)}</span></div>`;
  const lines = [[sell, 'Sell line'], [buy, 'Buy line']]
    .map(([at, name]) => `<u style="left:${50 + at * 50}%" data-tip="${name}"></u>`).join('');
  $('detail').innerHTML = `
    <div class="title"><span class="big">${chosen}</span>${stamp(decision)}</div>
    <p>${inFavour} of 5 in favour. ${capitalised(Q.clauses[clause[cell]])}</p>
    ${why ? `<p class="miss">Not bought: ${why}.</p>` : ''}
    ${Object.entries(names).map(([n, name], k) => row(name, votes[n][cell] / 100, '', hue(k))).join('')}
    ${row('Score', s, lines)}
    <p>${advice(decision, s, inFavour)}</p>
    ${holding ? `<p>Held since ${shortDate(holding.entry_date)}: ${holding.shares.toLocaleString('en-IN')} shares at
      ${rupees(holding.entry_price)}, now ${pct(closes[cell] / holding.entry_price - 1)}.
      Stop at ${rupees(stopAt)}.</p>` : ''}
    <div class="chart" id="price"></div>
    <div class="controls"><button id="reveal">${reveal ? 'Hide the future' : 'Show what happened next'}</button>
      <button id="tolist">Back to the list</button></div>`;
  drawPrice(c, stopAt);
  $('reveal').onclick = () => {
    reveal = !reveal; drawDetail(); $('reveal').focus({preventScroll: true});
    if (reveal) growPrice(days => drawPrice(c, stopAt, days));
  };
  $('tolist').onclick = () => {
    $('filter').scrollIntoView();
    $('board').querySelector('[tabindex="0"]')?.focus({preventScroll: true});
  };
}
function stampIn() {
  $('detail').classList.remove('fresh');
  void $('detail').offsetWidth;  // makes the browser notice, so the animation starts again
  $('detail').classList.add('fresh');
}

/* Let the future arrive day by day instead of all at once. */
let growing = 0;
function growPrice(draw) {
  if (stillPage) return;
  const start = performance.now(), days = Math.min(last - today, 60), length = 400 + days * 35;
  const frame = now => {
    const share = Math.max(0, Math.min(1, (now - start) / length));
    draw(days * share);
    if (share < 1) growing = requestAnimationFrame(frame);
  };
  draw(0); growing = requestAnimationFrame(frame);
}
/* days is how much of the future to show. It may be a fraction, so the tip of the line moves smoothly. */
function drawPrice(c, stopAt, days = reveal ? 60 : 0) {
  const box = $('price'), w = box.clientWidth, h = 170;
  const from = Math.max(0, today - 90), end = Math.min(last, today + 60);
  const edge = Math.min(end, today + days), whole = Math.floor(edge), known = [];
  for (let i = from; i <= whole; i++) if (closes[i * width + c]) known.push([i, closes[i * width + c]]);
  const a = closes[whole * width + c], b = closes[(whole + 1) * width + c];
  if (edge > whole && a && b) known.push([edge, a + (b - a) * (edge - whole)]);
  const values = known.map(p => p[1]).concat(stopAt || []), lo = Math.min(...values), hi = Math.max(...values);
  const x = i => (i - from) / (end - from || 1) * w, y = v => 24 + (hi - v) / (hi - lo || 1) * (h - 40);
  const past = known.filter(p => p[0] <= today), next = known.filter(p => p[0] >= today);
  const now = past.at(-1), after = next.at(-1);
  const path = (list, paint, thick) =>
    `<path d="${line(list.map(p => [x(p[0]), y(p[1])]))}" fill="none" stroke="var(${paint})" stroke-width="${thick}"/>`;
  const dot = ([i, v]) =>
    `<circle cx="${x(i)}" cy="${y(v)}" r="5" fill="var(--for)" stroke="var(--bg)" stroke-width="2"/>`;
  const stop = stopAt ? `<path d="M0 ${y(stopAt)}H${x(today)}" stroke="var(--against)" stroke-dasharray="4 4"/>` +
    label(0, y(stopAt) - 5, 'Stop') : '';
  const change = `${pct(after[1] / now[1] - 1)} in ${Math.floor(after[0] - today)} days`;
  const future = reveal && next.length > 1 ?
    path(next, '--for', 2.4) + label(w - 4, 16, change, 'text-anchor="end"') + dot(after) :
    label(x(today) + 10, 16, 'Not known yet', 'class="soft"');
  box.innerHTML = svg(w, h, rect(x(today), 0, w - x(today), h, 'fill="var(--pick)"') + stop +
    path(past, '--ink', 2) + future + dot(now) + label(0, 14, rupees(now[1])),
    `role="img" aria-label="${chosen} closing price"`);
}

/* ---------- choosing an evening ---------- */
function go(day, stock) {
  today = Math.max(0, Math.min(last, day)); reveal = false;
  if (stock) chosen = stock;
  $('slider').value = today;
  $('slider').setAttribute('aria-valuetext', longDate(Q.dates[today]));
  $('date').textContent = shortDate(Q.dates[today]);
  moveCursor(); drawAccount(); drawBoard();
  if (timer || !ready) return;  // while playing or loading, stay quiet and leave the address alone
  drawVotes();
  $('say').textContent = `${longDate(Q.dates[today])}. ${$('orders').textContent}`;
  remember();
}
/* The address keeps the evening and the stock, so any decision can be linked to. */
const slug = symbol => symbol.replace(/[^A-Z0-9-]/g, '');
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

/* The slider in the dock runs along the account's line: black up to the chosen evening, grey after it. */
chart('spark', (box, w) => {
  const h = box.clientHeight, x = i => i / last * w, y = v => 5 + (1.72 - v) / 2.14 * (h - 10);
  const path = [[0, cut - 1], [cut, last]].map(([a, b]) =>
    line(Q.equity.slice(a, b + 1).map((v, i) => [x(a + i), y(v / capital - 1)]))).join('');
  box.innerHTML = svg(w, h, `<clipPath id="past">${rect(0, 0, x(today), h)}</clipPath>` +
    rect(x(cut), 0, w - x(cut), h, 'fill="var(--well)"') +
    `<path d="${path}" fill="none" stroke="var(--nifty)" stroke-opacity=".6" stroke-width="1.5"/>
     <path d="${path}" fill="none" stroke="var(--for)" stroke-width="2.2" clip-path="url(#past)"/>`);
});

/* ---------- controls ---------- */
const icon = d => `<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
const icons = {play: icon('M6 3.5v13l11-6.5z'), pause: icon('M5 3.5h3.6v13H5zM11.4 3.5H15v13h-3.6z'),
  back: icon('M4 4h2.4v12H4zM17 4v12L7.6 10z'), next: icon('M13.6 4H16v12h-2.4zM3 4v12l9.4-6z')};
function showPlay(running) {
  $('play').innerHTML = running ? icons.pause : icons.play;
  $('play').setAttribute('aria-label', running ? 'Pause' : 'Play through the days');
}
function pause() {
  if (!timer) return;
  clearInterval(timer); timer = null; showPlay(false);
}
$('prev').innerHTML = icons.back; $('next').innerHTML = icons.next; showPlay(false);
$('slider').max = last;
$('slider').oninput = e => { pause(); go(+e.target.value); };
$('prev').onclick = () => { pause(); go(today - 1); };
$('next').onclick = () => { pause(); go(today + 1); };
$('play').onclick = () => {
  if (timer) { pause(); return go(today); }
  showPlay(true);
  timer = setInterval(() => today >= last ? pause() : go(today + 1), 220);
};
$('nexttrade').onclick = () => {
  pause();
  const next = Math.min(...allTrades.map(t => dayOf.get(t.entry_date)).filter(day => day > today));
  if (next <= last) go(next, allTrades.find(t => t.entry_date === Q.dates[next]).symbol);
};

/* A row of buttons: draw one for each choice, and say which was pressed. */
function buttons(id, html, onPress) {
  $(id).innerHTML = html.join('');
  $(id).onclick = e => { const button = e.target.closest('button'); if (button) onPress(button.dataset); };
}
const evenings = [['Covid crash', '2020-03-23'], ['Vaccine rally', '2020-11-09'], ['Election shock', '2024-06-04'],
  ['Tariff crash', '2025-04-07'], ['Latest evening', Q.dates[last]]];
buttons('jumps', evenings.map(([name, date]) => `<button data-j="${dayOf.get(date)}">${name}</button>`),
  ({j}) => { pause(); go(+j); $('room').scrollIntoView(); });
buttons('filter', ['All', 'BUY', 'SELL', 'HOLD', 'STAY OUT'].map(name => `<button data-f="${name}"></button>`),
  ({f}) => { filter = f; drawBoard(); });
buttons('pile', Object.keys(piles).map(name => `<button data-p="${name}">${name}</button>`),
  ({p}) => { pile = p; drawChamber(); });
buttons('legend', Object.values(names).map((name, k) => `<button data-k="${k}" ${hue(k)}>${name}</button>`),
  ({k}) => { spotlight = spotlight === +k ? -1 : +k; pile = 'Votes'; drawChamber(); });
$('search').oninput = drawBoard;
$('board').classList.add('short');
$('allrows').onclick = () => {
  $('allrows').textContent = $('board').classList.toggle('short') ? 'Show all stocks' : 'Show fewer';
};
$('board').onclick = e => {
  const picked = e.target.closest('button'); if (!picked) return;
  chosen = picked.dataset.s; reveal = false;
  for (const row of $('board').querySelectorAll('button')) {
    row.setAttribute('aria-pressed', row === picked);
    row.tabIndex = row === picked ? 0 : -1;
  }
  drawDetail(); remember();
  if (e.detail) stampIn();  // moving by keyboard is fast and repeated, so nothing animates
  $('say').textContent = $('detail').querySelector('p').textContent;
  if (innerWidth <= 980) $('detail').scrollIntoView({block: 'nearest'});
};
/* Up and down move through the stocks, so the list is one Tab stop instead of fifty. */
$('board').onkeydown = e => {
  const rows = [...$('board').querySelectorAll('button')].filter(row => row.offsetParent);
  const at = rows.indexOf(document.activeElement);
  const to = {ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1}[e.key];
  if (at < 0 || !rows[to]) return;
  e.preventDefault(); rows[to].focus(); rows[to].click();
};
