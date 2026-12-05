() => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = (el) => { let e = el; while (e) { const cs = getComputedStyle(e); const c = parse(cs.backgroundColor); if (cs.backgroundImage && cs.backgroundImage !== 'none' && !cs.backgroundImage.includes('gradient')) return null; if (c && c.a > 0.5) return c; e = e.parentElement; } return parse(getComputedStyle(document.body).backgroundColor); };
  const out = []; const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const t = n.textContent.trim(); if (!t) continue;
    const el = n.parentElement; if (!el || seen.has(el)) continue; seen.add(el);
    const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
    if (el.closest('.cl-rootBox, .cl-internal, [class*="cl-"]')) continue;
    const fg = parse(cs.color); const bg = bgOf(el); if (!fg || !bg) continue;
    const cr = ratio(fg, bg);
    if (cr < 3) out.push({ text: t.slice(0, 40), cr: cr.toFixed(2), fg: cs.color, bg: `rgb(${bg.r},${bg.g},${bg.b})`, tid: (el.closest('[data-testid]') || {}).dataset?.testid || '', cls: (el.className && el.className.baseVal === undefined ? el.className : '').toString().slice(0, 80) });
  }
  // svg icons
  document.querySelectorAll('svg.lucide').forEach((s) => {
    const r = s.getBoundingClientRect(); if (!r.width) return;
    const fg = parse(getComputedStyle(s).color); const bg = bgOf(s.parentElement); if (!fg || !bg) return;
    const cr = ratio(fg, bg); if (cr < 2.2) out.push({ text: '[icon ' + (s.getAttribute('class') || '').split(' ')[1] + ']', cr: cr.toFixed(2), fg: getComputedStyle(s).color, bg: `rgb(${bg.r},${bg.g},${bg.b})`, tid: (s.closest('[data-testid]') || {}).dataset?.testid || '' });
  });
  return out;
}
