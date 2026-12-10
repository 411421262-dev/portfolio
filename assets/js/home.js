import { CATEGORIES, WORKS } from './works.js';
import { el, frame, lights, pageOf } from './shared.js';

const walls = document.getElementById('walls');
const jump = document.querySelector('.jump');

for (const cat of CATEGORIES) {
  const all = WORKS.filter((w) => w.cat === cat.id);
  const shown = all.filter((w) => w.span && w.images.length);
  jump.append(el('a', { href: `#${cat.id}` }, cat.name));
  if (!shown.length) continue;

  const row = el('ul', { class: 'row', tabindex: '0', 'aria-label': `${cat.name}的作品` });
  for (const w of shown) {
    const [, iw, ih] = w.images[0];
    row.append(el('li', { style: `--span:${w.span}`, class: iw > ih ? 'wide' : 'tall' },
      el('a', { href: pageOf(w), 'data-id': w.id },
        el('span', { class: 'stand' }, frame(w.images[0], { wood: w.wood, small: true })),
        el('span', { class: 'label' },
          el('strong', {}, w.title, w.play ? el('em', {}, '試用') : w.video ? el('em', {}, '影片') : null),
          el('span', {}, w.line)))));
  }
  walls.append(el('section', { class: 'wall', id: cat.id },
    el('div', { class: 'wall-head' }, el('h2', {}, cat.name), el('p', {}, cat.text)),
    el('div', { class: 'shelves' }, row)));
}

// 索引：全部作品，新的在前
const catName = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.name]));
const list = document.querySelector('.list');
document.querySelector('.count').textContent = `全部 ${WORKS.length} 件，新的在前。`;
for (const w of [...WORKS].sort((a, b) => b.date.localeCompare(a.date))) {
  list.append(el('li', {}, el('a', { href: pageOf(w) },
    el('strong', {}, w.title), el('span', { class: 'l-line' }, w.line),
    el('span', { class: 'l-cat' }, catName[w.cat]), el('time', { datetime: w.date.replace('.', '-') }, w.date))));
}

// 開燈
const hero = document.querySelector('.hero');
const on = hero.querySelector('.light img');
const turnOn = () => setTimeout(() => hero.classList.add('lit'), 350);
if (on.complete) turnOn(); else { on.addEventListener('load', turnOn, { once: true }); on.addEventListener('error', turnOn, { once: true }); }
lights([...document.querySelectorAll('.shelves')]);

// 點進作品時，畫面從架子上移到作品頁
walls.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-id]');
  if (a) a.querySelector('.frame').style.viewTransitionName = 'picture';
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) document.querySelectorAll('.frame').forEach((f) => { f.style.viewTransitionName = ''; });
});

// 內容由程式產生，所以帶著 #分類 進來時要再捲一次
if (location.hash.length > 1) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
