// Sheet Music Trainer. Copyright © 2027 Nature and Arts, LLC.
// Parts of a scanned page to leave out, such as a teacher's accompaniment. A block is { x, y, w, h }, each a
// fraction of the page, so it fits the page at any size. The page itself is never changed.
import { h } from './ui.js?v=0.2.4';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const LEAST = 12;                                             // a smaller drag, in screen pixels, was only a tap

// A quarter turn clockwise, for when the page is turned
export const turned = blocks => (blocks || []).map(({ x, y, w, h }) => ({ x: 1 - y - h, y: x, w: h, h: w }));

// How light the paper is near the four corners of a block: just outside it, or just inside. Ink is darker, so it looks
// among the lightest. A photo is rarely lit evenly, and a hard edge could look like a line to the reader.
function paperAt(g, W, H, { x0, y0, x1, y1 }, inside) {
  const R = Math.max(8, Math.round(Math.max(W, H) / 150)), near = [0, 1, 2, 3].map(() => new Uint32Array(256)), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const see = (ax, ay, bx, by) => { for (let y = Math.max(0, ay); y < Math.min(H, by); y++) for (let x = Math.max(0, ax); x < Math.min(W, bx); x++) near[(y > my) * 2 + (x > mx)][g[y * W + x]]++; };
  const o = inside ? 0 : R, i = inside ? R : 0;
  see(x0 - o, y0 - o, x1 + o, y0 + i); see(x0 - o, y1 - i, x1 + o, y1 + o); see(x0 - o, y0 + i, x0 + i, y1 - i); see(x1 - i, y0 + i, x1 + o, y1 - i);
  const paper = t => { const n = t.reduce((a, v) => a + v, 0); if (!n) return null; let left = n * .25, v = 255; while ((left -= t[v]) > 0) v--; return v; };
  const all = paper(near.reduce((a, t) => a.map((v, i) => v + t[i]))) ?? 255; return near.map(t => paper(t) ?? all);
}
const between = ([a, b, c, d], u, v) => { const l = a + (c - a) * v, r = b + (d - b) * v; return l + (r - l) * u; };

// Paints over what shouldn't be read: the blocks, or with keep, everything but the blocks
export function paintOver(g, W, H, blocks, keep = false) {
  const px = (blocks || []).map(b => ({ x0: clamp(Math.floor(b.x * W), 0, W), x1: clamp(Math.ceil((b.x + b.w) * W), 0, W), y0: clamp(Math.floor(b.y * H), 0, H), y1: clamp(Math.ceil((b.y + b.h) * H), 0, H) })).filter(b => b.x1 > b.x0 && b.y1 > b.y0);
  if (!keep) {
    for (const b of px) { const at = paperAt(g, W, H, b); for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) g[y * W + x] = between(at, (x - b.x0) / (b.x1 - b.x0), (y - b.y0) / (b.y1 - b.y0)); }
    return g;
  }
  if (!px.length) return g;
  for (const b of px) b.at = paperAt(g, W, H, b, true);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let best = null, least = Infinity;                          // the nearest block lends its paper
    for (const b of px) { const dx = Math.max(b.x0 - x, 0, x - b.x1 + 1), dy = Math.max(b.y0 - y, 0, y - b.y1 + 1), d = dx * dx + dy * dy; if (d < least) { least = d; best = b; } }
    if (least) g[y * W + x] = between(best.at, clamp((x - best.x0) / (best.x1 - best.x0), 0, 1), clamp((y - best.y0) / (best.y1 - best.y0), 0, 1));
  }
  return g;
}

// What won't be read, in grey, to lay over a picture of the page
let masks = 0;
// On a page set to keep only its boxes but without any, nothing is kept, once another page has a box to keep.
// With no boxes anywhere, everything is read.
export const skipped = (p, pages) => !!p.keep && !p.blocks.length && pages.some(q => q.keep && q.blocks.length);
export function overlay(p, skip = false) {
  const el = (tag, at, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); e.append(...kids); return e; };
  const rects = fill => (p.blocks || []).map(b => el('rect', { x: b.x * p.w, y: b.y * p.h, width: b.w * p.w, height: b.h * p.h, ...fill })), all = { x: 0, y: 0, width: p.w, height: p.h }, id = 'keep' + ++masks;
  const s = el('svg', { viewBox: `0 0 ${p.w} ${p.h}`, 'aria-hidden': 'true' });
  if (skip) s.append(el('rect', { ...all, class: 'rest' })); else if (!p.keep) s.append(...rects({ class: 'rest' })); else if (p.blocks?.length) s.append(el('mask', { id, maskUnits: 'userSpaceOnUse', ...all }, el('rect', { ...all, fill: '#fff' }), ...rects({ fill: '#000' })), el('rect', { ...all, class: 'rest', mask: `url(#${id})` }));
  return s;
}

// The large view where blocks are drawn. onClose runs when it's put away.
export function editBlocks(pages, at, onClose) {
  let page, sel = null, drag = null, url = null;
  const title = h('b'), hint = h('span', { class: 'muted' }), img = h('img', { alt: '', draggable: false }), layer = h('div', { class: 'blk-layer' }), sheet = h('div', { class: 'blk-page' }, img, layer), stage = h('div', { class: 'blk-stage' }, sheet);
  const go = by => { at += by; show(); };
  const modes = [[false, 'Leave out the boxes'], [true, 'Keep only the boxes']].map(([keep, label]) => h('button', { type: 'button', role: 'radio', onclick: () => setKeep(keep) }, label));
  // Pages you haven't drawn on yet follow along
  const setKeep = keep => { for (const p of pages) if (p === page || !p.blocks.length) p.keep = keep; draw(); };
  const remove = h('button', { class: 'btn', type: 'button', title: 'Remove the selected box (Delete key)', onclick: () => take() }, 'Remove box');
  const prev = h('button', { class: 'btn', type: 'button', title: 'Previous page', 'aria-label': 'Previous page', onclick: () => go(-1) }, '←'), next = h('button', { class: 'btn', type: 'button', title: 'Next page', 'aria-label': 'Next page', onclick: () => go(1) }, '→');
  const done = h('button', { class: 'btn primary', type: 'button', onclick: () => dlg.close() }, 'Done');
  const dlg = h('dialog', { class: 'blk', 'aria-label': 'Choose what’s read on the page' }, h('div', { class: 'blk-bar' }, h('div', { class: 'blk-say' }, title, hint), h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'What the boxes do' }, modes), h('div', { class: 'blk-btns' }, remove, pages.length > 1 && [prev, next], done)), stage);

  function show() {
    page = pages[at]; sel = drag = null; if (url) URL.revokeObjectURL(url); img.src = url = URL.createObjectURL(page.blob);
    title.textContent = pages.length > 1 ? `Page ${at + 1} of ${pages.length}` : 'Choose what’s read'; prev.disabled = !at; next.disabled = at === pages.length - 1; fit(); draw();
  }
  function fit() { const k = Math.min((stage.clientWidth - 28) / page.w, (stage.clientHeight - 28) / page.h); sheet.style.width = page.w * k + 'px'; sheet.style.height = page.h * k + 'px'; }
  function draw() {
    modes.forEach((m, i) => m.setAttribute('aria-checked', !!page.keep === !!i)); layer.classList.toggle('keep', !!page.keep);
    const shade = page.keep ? [overlay(page, skipped(page, pages))] : []; shade[0]?.setAttribute('class', 'blk-shade');
    layer.replaceChildren(...shade, ...page.blocks.map(b => h('div', { class: 'blk-box' + (b === sel ? ' sel' : ''), style: { left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%' } }, b === sel && ['nw', 'ne', 'sw', 'se'].map(c => h('i', { class: c })))));
    remove.disabled = !sel; hint.textContent = sel ? 'Drag the box to move it, or a corner to resize it.' : page.blocks.length ? 'Drag to add another box. Tap a box to change it.' : skipped(page, pages) ? 'Nothing on this page will be read. Drag over any music you want.' : page.keep ? 'Drag over the music you want. Cover whole staves.' : 'Drag over anything the app shouldn’t read. Cover whole staves.';
  }
  const take = () => { if (!sel) return; page.blocks.splice(page.blocks.indexOf(sel), 1); sel = null; draw(); };

  const spot = e => { const r = sheet.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, px: 1 / r.width, py: 1 / r.height }; };
  // A corner of the selected block wins, then the top block under the finger, then the bare page: a new block
  function start(e) {
    if (!e.isPrimary || e.button) return; e.preventDefault(); const p = spot(e), reach = e.pointerType === 'mouse' ? 10 : 22;
    if (sel) {
      const b = sel, cs = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y], i) => ({ i, d: Math.max(Math.abs(p.x - x) / p.px, Math.abs(p.y - y) / p.py) })).sort((a, c) => a.d - c.d)[0];
      // on a small block, leave the middle free for moving it
      const inside = p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h, room = inside ? Math.min(reach, b.w / p.px / 3, b.h / p.py / 3) : reach;
      if (cs.d <= room) drag = { kind: 'size', b, fx: cs.i % 2 ? b.x : b.x + b.w, fy: cs.i > 1 ? b.y : b.y + b.h, was: { ...b } };
    }
    if (!drag) {
      const hit = [...page.blocks].reverse().find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
      if (hit) { sel = hit; drag = { kind: 'move', b: hit, dx: p.x - hit.x, dy: p.y - hit.y, was: { ...hit } }; }
      else { const x = clamp(p.x, 0, 1), y = clamp(p.y, 0, 1), b = { x, y, w: 0, h: 0 }; page.blocks.push(b); sel = b; drag = { kind: 'new', b, fx: x, fy: y }; }
    }
    drag.id = e.pointerId; try { stage.setPointerCapture(e.pointerId); } catch { /* the finger is already up */ } draw();
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return; const p = spot(e), b = drag.b;
    if (drag.kind === 'move') { b.x = clamp(p.x - drag.dx, 0, 1 - b.w); b.y = clamp(p.y - drag.dy, 0, 1 - b.h); }
    else { const x = clamp(p.x, 0, 1), y = clamp(p.y, 0, 1); b.x = Math.min(x, drag.fx); b.y = Math.min(y, drag.fy); b.w = Math.abs(x - drag.fx); b.h = Math.abs(y - drag.fy); }
    draw();
  }
  function end(e) {
    if (!drag || e.pointerId !== drag.id) return; const { b, was } = drag, p = spot(e); drag = null;
    if (b.w / p.px < LEAST || b.h / p.py < LEAST) { if (was) Object.assign(b, was); else take(); }
    draw();
  }
  stage.addEventListener('pointerdown', start); stage.addEventListener('pointermove', move); stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  dlg.addEventListener('keydown', e => { if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); take(); } });
  const sized = new ResizeObserver(() => fit());
  dlg.addEventListener('close', () => { sized.disconnect(); URL.revokeObjectURL(url); dlg.remove(); onClose(); });
  document.body.append(dlg); dlg.showModal(); show(); sized.observe(stage); done.focus({ focusVisible: false });
}
