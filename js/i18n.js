// Other languages. The game is written in English; this turns what appears on the page into the chosen language as it
// appears, from the list in words.js. Text without a translation stays in English.
export const LANGS = [['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['it', 'Italiano']];
const COL = { es: 1, fr: 2, de: 3, it: 4 }, HAS = /[A-Za-zÀ-ÿ]{2}/, ATTR = ['aria-label', 'title', 'placeholder'];
let lang = 'en', words = null, pats = [], cache = new Map(), mine = new Set(), obs = null, table = null;
const orig = new WeakMap(), origA = new WeakMap(), up = (s) => s === s.toUpperCase() && s !== s.toLowerCase();
export const langNow = () => lang;
function build() {
  words = new Map(); pats = []; cache.clear(); mine.clear(); const c = COL[lang]; if (!c) return;
  for (const l of table.split('\n')) { const f = l.split('|'); if (f.length !== 5) continue; const en = f[0], to = f[c];
    if (/\{\d\}/.test(en)) pats.push([new RegExp('^' + en.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\}/g, '((?:(?!\\. ).)+?)') + '$', 'i'), to, up(en.replace(/\{\d\}/g, '')), en.replace(/\{\d\}/g, '').trim().length]); else { words.set(en, to); const k = en.toLowerCase(); if (!words.has('\n' + k)) words.set('\n' + k, to); } }
  pats.sort((a, b) => b[3] - a[3]); // the most particular first
}
function one(s) { // a phrase in the list, in any capitals
  let r = words.get(s); if (r !== undefined) return r; r = words.get('\n' + s.toLowerCase()); if (r === undefined) return null;
  if (up(s) && s.length > 2) return r.toUpperCase(); if (up(r) && r.length > 2 && !up(s)) r = r[0] + r.slice(1).toLowerCase(); return s[0] !== s[0].toUpperCase() && lang !== 'de' && !up(r) ? r[0].toLowerCase() + r.slice(1) : r;
}
function find(s, deep) {
  let r = one(s); if (r !== null) return r;
  if (s.includes(' · ')) { const p = s.split(' · '), q = p.map((x) => (HAS.test(x) ? find(x, deep) : x)); return q.join(' · '); }
  if (deep < 4) for (const [re, to, caps, n] of pats) { const m = re.exec(s); if (m && (n >= 5 || m.slice(1).every((g) => /^[\d.,:+×/\- ]+$/.test(g)))) { const o = to.replace(/\{(\d)\}/g, (_, k) => { const g = m[+k + 1]; return HAS.test(g) ? find(g, deep + 1) : g; }); return up(s) && !caps ? o.toUpperCase() : o; } }
  for (const sep of ['. ', ': ', ', ']) if (s.includes(sep)) { const p = s.split(sep), q = p.map((x) => (HAS.test(x) ? find(x, deep) : x)); if (q.some((x, k) => x !== p[k])) return q.join(sep); }
  return s;
}
export function tr(s) {
  if (lang === 'en' || !words || !s || !HAS.test(s)) return s; let r = cache.get(s); if (r !== undefined) return r; if (mine.has(s)) return s;
  const t = s.replace(/\s+/g, ' ').trim(), a = /^\s/.test(s) ? ' ' : '', b = /\s$/.test(s) ? ' ' : ''; r = find(t, 0); r = r === t ? s : a + r + b;
  if (cache.size > 4000) { cache.clear(); mine.clear(); } cache.set(s, r); if (r !== s) mine.add(r); return r;
}
function text(n) { const p = n.parentNode; if (!p || /^(SCRIPT|STYLE|TEXTAREA)$/.test(p.nodeName)) return; const d = n.data; if (!HAS.test(d) || (orig.has(n) && orig.get(n)[1] === d)) return; const r = tr(d); if (r !== d) { orig.set(n, [d, r]); n.data = r; } else orig.delete(n); }
function attrs(e) { for (const a of ATTR) { const v = e.getAttribute && e.getAttribute(a); if (!v) continue; const o = origA.get(e) || {}; if (o[a] && o[a][1] === v) continue; const r = tr(v); if (r !== v) { o[a] = [v, r]; origA.set(e, o); e.setAttribute(a, r); } } }
function walk(root) { if (root.nodeType === 3) return text(root); if (root.nodeType !== 1) return; attrs(root); const w = document.createTreeWalker(root, 5); let n; while ((n = w.nextNode())) n.nodeType === 3 ? text(n) : attrs(n); }
function restore(root) { const w = document.createTreeWalker(root, 5); let n; while ((n = w.nextNode())) { if (n.nodeType === 3) { const o = orig.get(n); if (o && o[1] === n.data) n.data = o[0]; orig.delete(n); } else { const o = origA.get(n); if (o) { for (const a in o) if (n.getAttribute(a) === o[a][1]) n.setAttribute(a, o[a][0]); origA.delete(n); } } } }
export async function setLang(to) {
  if (!COL[to]) to = 'en'; if (to === lang) return; if (to !== 'en' && !table) { try { table = (await import('./words.js')).WORDS; } catch (_) { return; } }
  if (obs) obs.disconnect(); restore(document.body); lang = to; document.documentElement.lang = to; if (to === 'en') { obs = null; return; } build(); walk(document.body);
  obs = new MutationObserver((l) => { for (const m of l) { if (m.type === 'characterData') text(m.target); else if (m.type === 'attributes') attrs(m.target); else for (const n of m.addedNodes) walk(n); } });
  obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
}
export const guessLang = () => { const l = String(navigator.language || 'en').slice(0, 2).toLowerCase(); return COL[l] ? l : 'en'; };
