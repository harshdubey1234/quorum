'use strict';
/* Charts draw themselves and numbers count up, once, the first time they are seen. style.css holds the movements:
   .wait is how a part looks before its turn, .play runs it, and then both classes go and the page is ordinary again. */
{
const $ = id => document.getElementById(id), still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Count every number in a piece of text up from zero, keeping its decimals, signs and words. */
function countUp(el) {
  const text = el.textContent, start = performance.now();
  const frame = now => {
    const share = 1 - (1 - Math.max(0, Math.min(1, (now - start) / 1100))) ** 4;
    const grown = n => (n * share).toFixed(n.split('.')[1]?.length || 0);
    el.textContent = share === 1 ? text : text.replace(/\d+(\.\d+)?/g, grown);
    if (share < 1) requestAnimationFrame(frame);
  };
  frame(start);
}

const watcher = new IntersectionObserver(entries => {
  for (const {isIntersecting, target} of entries) {
    if (!isIntersecting) continue;
    watcher.unobserve(target);
    target.classList.replace('wait', 'play');
    target.querySelectorAll('[data-count]').forEach(countUp);
    setTimeout(() => target.classList.remove('play'), 3000);
  }
}, {rootMargin: '0px 0px -15% 0px'});
if (!still) for (const part of document.querySelectorAll('[data-play]')) {
  part.classList.add('wait');
  watcher.observe(part);
}

/* The story of why it failed: the text beside the dots decides which dots are lit. */
const story = $('story');
story.dataset.step = still ? 1 : 0;
new IntersectionObserver(([entry], self) => {
  if (!entry.isIntersecting) return;
  if (story.dataset.step === '0') story.dataset.step = 1;
  self.disconnect();
}, {threshold: .4}).observe($('strip'));
const line = matchMedia('(max-width: 760px)').matches ? 72 : 50;  // on a phone the words come in lower, under the dots
const reader = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) story.dataset.step = entry.target.dataset.step;
}, {rootMargin: `-${line}% 0px -${99 - line}% 0px`});
document.querySelectorAll('.step').forEach(step => reader.observe(step));
}
