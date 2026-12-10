const IMG = 'assets/img/works/';

export const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== false) n.setAttribute(k, v === true ? '' : v);
  n.append(...kids.filter((k) => k !== null && k !== undefined));
  return n;
};

/** 一幅裝在木框裡的畫面 */
export function frame([name, w, h, alt], { wood, small, eager, sizes } = {}) {
  const img = el('img', {
    src: `${IMG}${name}${small ? '-s' : ''}.webp`, width: w, height: h, alt, sizes,
    loading: eager ? 'eager' : 'lazy', decoding: 'async',
  });
  return el('span', { class: `frame${wood === 'walnut' ? ' walnut' : ''}`, style: `--ratio:${w / h}` }, img);
}

export const pageOf = (w) => `work.html?id=${w.id}`;
export const isOutside = (url) => /^https?:/.test(url);

/** 層板進到畫面裡時把燈打開 */
export function lights(nodes) {
  if (!('IntersectionObserver' in window)) return nodes.forEach((n) => n.classList.add('lit'));
  const io = new IntersectionObserver((seen) => {
    for (const s of seen) if (s.isIntersecting) { s.target.classList.add('lit'); io.unobserve(s.target); }
  }, { rootMargin: '0px 0px -22% 0px' });
  nodes.forEach((n) => io.observe(n));
}
