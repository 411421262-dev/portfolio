import { CATEGORIES, WORKS } from './works.js';
import { el, frame, isOutside, lights, pageOf } from './shared.js';

const main = document.getElementById('main');
const w = WORKS.find((x) => x.id === new URLSearchParams(location.search).get('id'));

if (!w) {
  main.append(el('section', { class: 'missing' }, el('h1', {}, '找不到這件作品'), el('p', {}, '它可能改了名字。'), el('p', {}, el('a', { class: 'link', href: 'index.html#index' }, '看所有作品'))));
} else {
  const cat = CATEGORIES.find((c) => c.id === w.cat);
  document.title = `${w.title}｜郭畇呈 作品集`;
  document.head.append(el('meta', { name: 'description', content: w.lead }));

  const acts = el('p', { class: 'acts' });
  if (w.play) acts.append(el('a', { class: 'button', href: w.play, target: '_blank', rel: 'noopener' }, w.cat === 'play' ? '開始玩' : '打開試用'));
  if (w.repo) acts.append(el('a', { class: 'link', href: w.repo }, '看 GitHub'));

  main.append(el('section', { class: 'intro' },
    el('div', {}, el('a', { class: 'back', href: `index.html#${cat.id}` }, cat.name), el('h1', {}, w.title)),
    el('div', {}, el('p', { class: 'lead' }, w.lead), acts.childNodes.length ? acts : null)));

  const [first, ...rest] = w.images;
  if (w.video) {
    const v = el('video', { src: w.video, poster: `assets/img/works/${first[0]}.webp`, controls: true, playsinline: true, preload: 'none', width: first[1], height: first[2], 'aria-label': `${w.title} 影片` });
    main.append(el('section', { class: 'display' }, el('span', { class: `frame${w.wood === 'walnut' ? ' walnut' : ''}`, style: `--ratio:${first[1] / first[2]};view-transition-name:picture` }, v)));
  } else if (first) {
    const f = frame(first, { wood: w.wood, eager: true });
    f.style.viewTransitionName = 'picture';
    main.append(el('section', { class: 'display' }, f));
  }

  const facts = el('dl', {});
  const fact = (k, v) => v && facts.append(el('div', {}, el('dt', {}, k), el('dd', {}, v)));
  fact('時間', w.date); fact('分類', cat.name); fact('我做的部分', w.role); fact('一起完成的工具', w.tools);
  if (!w.repo) fact('原始碼', w.play && !isOutside(w.play) ? '可以在試用頁看到' : '沒有公開');

  main.append(el('section', { class: 'detail' }, facts,
    el('div', {}, el('ul', {}, ...w.points.map((p) => el('li', {}, p))), w.note ? el('p', { class: 'note' }, w.note) : null)));

  if (rest.length) main.append(el('section', { class: 'more' }, ...rest.map((i) => el('figure', { class: i[1] > i[2] ? 'wide' : 'tall' }, frame(i, { wood: w.wood }), el('figcaption', {}, i[3])))));

  const same = WORKS.filter((x) => x.cat === w.cat);
  const at = same.indexOf(w);
  const prev = same[(at - 1 + same.length) % same.length];
  const next = same[(at + 1) % same.length];
  main.append(el('nav', { class: 'pager', 'aria-label': '同一類的其他作品' },
    el('a', { href: pageOf(prev) }, el('span', {}, '上一件'), el('strong', {}, prev.title)),
    el('a', { href: pageOf(next) }, el('span', {}, '下一件'), el('strong', {}, next.title))));
  lights([...document.querySelectorAll('.display')]);
}
