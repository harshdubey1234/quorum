'use strict';
/* The guided tour, the menu, and starting the page. Loaded after everything it points at. */
const stops = [
  {day: '2024-06-04', stock: 'BPCL', at: 'assembly', title: 'Fifty stocks, five votes each',
    text: 'Each tower is one stock, standing with its sector. Votes in favour stack up and votes against hang below. ' +
      'Drag to look around.'},
  {day: '2024-06-04', stock: 'BPCL', at: 'detail', title: 'A decision, start to finish',
    text: 'The market dropped on election results day. For BPCL, four factors vote for and one votes against. ' +
      'The score of +0.37 clears the buy line at 0.25, so the system buys at the next open.'},
  {day: '2024-06-04', stock: 'COALINDIA', at: 'detail', title: 'The risk desk can say no',
    text: 'Coal India also scored enough to buy. It was blocked, because two better-scoring energy stocks had taken ' +
      'both places. Risk rules can block a trade but never start one.'},
  {day: '2020-03-23', at: 'account', title: 'The day staying out paid off',
    text: 'At the bottom of the Covid crash the account was fully in cash, 9% below its peak. ' +
      'The Nifty 50 was 38% below its own.'},
  {at: 'own', title: 'The factor we came up with',
    text: "NSE publishes how many traded shares buyers actually kept. Rising above a stock's own habit counts in its " +
      'favour. It is the only factor that clearly helped in both periods.'},
  {at: 'laststep', title: 'Where it failed',
    text: 'The system depends on a few big winners. On unseen data they stopped coming, and it lost 6% while the ' +
      'Nifty gained 8%. We changed nothing after seeing that.'},
].filter(stop => solid || stop.at !== 'assembly');
let step = -1;
/* Show one stop. A number outside the list ends the tour. */
function showStop(i) {
  document.querySelector('.spot')?.classList.remove('spot');
  step = i;
  const stop = stops[i], open = !!stop;
  $('tour').hidden = !open;
  document.documentElement.classList.toggle('touring', open);
  if (!open) return $('tourstart').focus({preventScroll: true});
  if (stop.at === 'assembly') { pile = 'Votes'; spotlight = -1; chamber.turnTo(chamber.home.yaw, chamber.home.pitch); }
  if (stop.day) { filter = 'All'; $('search').value = ''; go(dayOf.get(stop.day), stop.stock); }
  $('tourtitle').textContent = stop.title;
  $('tourtext').textContent = stop.text;
  $('tourcount').textContent = `${i + 1} of ${stops.length}`;
  $('tourback').disabled = !i;
  $('tournext').textContent = i === stops.length - 1 ? 'Finish' : 'Next';
  if ('open' in $(stop.at)) $(stop.at).open = true;
  $(stop.at).classList.add('spot');
  $(stop.at).scrollIntoView({block: stop.day ? 'start' : 'center'});
  if (stop.at === 'detail') stampIn();
  $('tourtitle').focus({preventScroll: true});
}
$('tourstart').onclick = () => { pause(); showStop(0); };
$('tournext').onclick = () => showStop(step + 1);
$('tourback').onclick = () => showStop(step - 1);
$('tourend').onclick = () => showStop(-1);
addEventListener('keydown', e => { if (e.key === 'Escape' && step >= 0) showStop(-1); });

/* ---------- mark the current section in the menu ---------- */
const links = [...document.querySelectorAll('nav a')];
const watcher = new IntersectionObserver(entries => entries.forEach(({isIntersecting, target}) => {
  const link = links.find(a => a.hash === '#' + target.id);
  if (!isIntersecting) return link.removeAttribute('aria-current');
  link.setAttribute('aria-current', 'true');
  link.parentElement.scrollLeft = link.offsetLeft - 110;  // keep it in view on a phone
}), {rootMargin: '-30% 0px -69% 0px'});
links.forEach(a => watcher.observe(document.querySelector(a.hash)));

/* ---------- start ---------- */
const {rules, intact} = Q.seal;
$('foot').textContent = `Historical data only, no real money, not investment advice. NSE daily data,
  ${longDate(Q.dates[0])} to ${longDate(Q.dates[last])}. The unseen data was opened once, with rules ${rules}, and
  ${intact ? 'those rules have not changed since' : 'the rules have changed since, so it no longer counts as unseen'}.`;
if (!openFromAddress()) go(today);
addEventListener('hashchange', openFromAddress);
drawTrades();
ready = true;
/* A chart in a closed row has no width to draw in, so it is drawn when the row opens. */
document.addEventListener('toggle', e => {
  if (!e.target.open || !e.target.matches('.fold')) return;
  drawers.forEach(draw => draw());
  drawLand();
}, true);
let drawnAt = 0;  // the window width everything was last drawn for
new ResizeObserver(() => {
  if (innerWidth === drawnAt) return;
  drawnAt = innerWidth;
  drawers.forEach(draw => draw());
  drawDetail(); drawLand();
}).observe(document.body);