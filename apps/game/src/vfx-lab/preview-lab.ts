// Trang thử sân xem trước của màn Xếp trận (http://localhost:5233/src/vfx-lab/preview.html, dev server).
// Dựng createBattlePreview trong khung 390x440 (hay 360x440) như màn Xếp trận: chạm thẻ dưới sân rồi chạm ô để đặt, chạm tướng
// trên sân để cầm rồi chạm ô khác để đổi chỗ, chuột phải hay nút Gỡ để gỡ; highlight từng loại, chế độ Cổng và boss, địch ẩn,
// chất lượng, giảm chuyển động, hủy và dựng lại, đo 10 lần mở đóng (thời gian dựng, texture GPU, heap), đếm draw call.
// Query: ch=1..15, mode=campaign|gate|boss, w=390|360, q=high|auto|low, reduced=1, hidden=1, fit=1 (chỉ sân, để chụp).
// window.__previewlab: build(), field(), place(heroId, cell), move(from, to), remove(cell), measure(n), draws(), step(khung, ms),
// stats().
import type { Application } from 'pixi.js';
import { content, MAX_STAGE, skinsOfHero, stageDef } from '@nxt/data';
import { MAX_ON_FIELD } from '@nxt/sim';
import { getApp } from '../battle/host';
import { setBattlePrefs } from '../battle/perf';
import type { Quality } from '../battle/perf';
import { createBattlePreview } from '../battle/preview';
import type { BattlePreview, HighlightKind, PreviewField, PreviewOptions, PreviewUnit } from '../battle/preview';

const q = new URLSearchParams(location.search);
type Mode = NonNullable<PreviewOptions['mode']>;
const state = {
  ch: Math.max(1, Math.min(15, Number(q.get('ch')) || 1)),
  mode: (['gate', 'boss'].includes(q.get('mode') ?? '') ? q.get('mode') : 'campaign') as Mode,
  w: q.get('w') === '360' ? 360 : 390,
  quality: (['high', 'auto', 'low'].includes(q.get('q') ?? '') ? q.get('q') : 'high') as Quality,
  reduced: q.get('reduced') === '1',
  hidden: q.get('hidden') === '1',
  skin: false
};
if (q.get('fit') === '1') document.body.classList.add('fit');

const hostEl = document.getElementById('host')!;
const labels = document.getElementById('labels')!;
const strip = document.getElementById('strip')!;
const panel = document.getElementById('panel')!;
const hud = document.getElementById('hud')!;

const app: Application = await getApp();

// Đếm draw call
let draws = 0;
{
  const gl = (app.renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
  if (gl) for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) {
    const orig = (gl[name] as (...a: unknown[]) => void).bind(gl);
    (gl as unknown as Record<string, unknown>)[name] = (...a: unknown[]) => { draws++; orig(...a); };
  }
}
const meter = { last: 0, fps: 0, frames: 0, t0: performance.now() };
app.ticker.add(() => {
  meter.last = draws; draws = 0;
  meter.frames++;
  const now = performance.now();
  if (now - meter.t0 >= 1000) { meter.fps = Math.round((meter.frames * 1000) / (now - meter.t0)); meter.frames = 0; meter.t0 = now; }
}, undefined, -100);

// Đội
/** Thẻ dưới sân: tướng có rig, đủ vai. */
const POOL = ['lu_bo', 'tru_bat_gioi', 'thanh_giong', 'chu_du', 'luu_bi', 'quan_vu', 'gia_cat_luong', 'dieu_thuyen', 'vo_tong', 'tao_thao', 'hang_nga', 'duong_tang']
  .filter(id => content.heroes[id]);
const FRONT_ROLES = new Set(['tank', 'warrior']);
let lineup: Array<{ heroId: string; cell: number }> = [{ heroId: 'lu_bo', cell: 1 }, { heroId: 'chu_du', cell: 7 }];
let held: string | null = null;
let picked: number | null = null;
let preview: (BattlePreview & PreviewField) | null = null;

function bgOf(ch: number) { return `/bg/ch${String(ch).padStart(2, '0')}.webp`; }
function enemyUnits(): PreviewUnit[] {
  if (state.mode === 'gate') return [];
  const st = stageDef(Math.min(MAX_STAGE, (state.ch - 1) * 30 + (state.mode === 'boss' ? 30 : 10)));
  const list = st.team.units.map((u, i) => ({ uid: `${u.heroId}#${i}`, heroId: u.heroId, side: 'enemy' as const, cell: u.cell, level: u.level, star: u.star, hidden: state.hidden, boss: state.mode === 'boss' ? i === 0 : !!(u as { boss?: boolean }).boss }));
  return state.mode === 'boss' ? list.slice(0, 1) : list;
}
function skinOf(heroId: string) { return state.skin ? skinsOfHero(heroId)[0]?.id : undefined; }
function units(): PreviewUnit[] {
  return [...lineup.map(l => ({ uid: l.heroId, heroId: l.heroId, side: 'ally' as const, cell: l.cell, skin: skinOf(l.heroId) })), ...enemyUnits()];
}
function sync() {
  preview?.setUnits(units());
  drawLabels();
  renderStrip();
}

function hintCells(heroId: string): number[] {
  const role = content.heroes[heroId]?.role ?? '';
  const row = FRONT_ROLES.has(role) ? 0 : role === 'assassin' ? 1 : 2;
  return [row * 3, row * 3 + 1, row * 3 + 2];
}

/** Nhãn hàng mờ như màn Xếp trận sẽ vẽ (DOM qua cellCenter), để soát vị trí. */
function drawLabels() {
  labels.replaceChildren();
  if (!preview) return;
  const names = ['Trước', 'Giữa', 'Sau'];
  for (let r = 0; r < 3; r++) {
    const c = preview.cellCenter(r * 3, 'ally');
    const s = document.createElement('span');
    s.textContent = names[r]!;
    s.style.left = `${c.x - 58}px`; s.style.top = `${c.y - 8}px`; s.style.opacity = '0.55';
    labels.append(s);
  }
}

// Thao tác
function place(heroId: string, cell: number): boolean {
  if (!preview) return false;
  const here = lineup.find(l => l.cell === cell);
  const mine = lineup.find(l => l.heroId === heroId);
  if (mine) { if (here && here !== mine) here.cell = mine.cell; mine.cell = cell; }
  else if (here) { here.heroId = heroId; }
  else if (lineup.length >= MAX_ON_FIELD) { preview.shake(cell); return false; }
  else lineup.push({ heroId, cell });
  sync();
  return true;
}
function move(from: number, to: number) {
  const a = lineup.find(l => l.cell === from);
  if (!a) return;
  const b = lineup.find(l => l.cell === to);
  if (b) b.cell = from;
  a.cell = to;
  sync();
}
function remove(cell: number) {
  lineup = lineup.filter(l => l.cell !== cell);
  sync();
}

function local(e: PointerEvent | MouseEvent) {
  const r = hostEl.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
hostEl.addEventListener('pointermove', e => {
  if (!preview || (!held && picked === null)) return;
  const { x, y } = local(e);
  const cell = preview.pickCell(x, y);
  preview.highlight('target', cell === null ? [] : [cell]);
});
hostEl.addEventListener('pointerdown', e => {
  if (!preview || e.button !== 0) return;
  const { x, y } = local(e);
  const cell = preview.pickCell(x, y);
  if (cell === null) return;
  if (held) {
    if (place(held, cell)) { held = null; preview.highlight('none', []); }
    renderStrip();
    return;
  }
  if (picked !== null) {
    if (picked !== cell) move(picked, cell);
    picked = null;
    preview.highlight('none', []);
    return;
  }
  const here = lineup.find(l => l.cell === cell);
  if (here) { picked = cell; preview.highlight('pick', [cell]); preview.pulse(here.heroId); }
});
hostEl.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (!preview) return;
  const { x, y } = local(e);
  const cell = preview.pickCell(x, y);
  if (cell !== null && lineup.some(l => l.cell === cell)) remove(cell);
});

// Dựng
function opts(): PreviewOptions {
  return { bg: bgOf(state.ch), content: { sim: content } as PreviewOptions['content'], quality: state.quality, reducedMotion: state.reduced, mode: state.mode };
}
async function build() {
  preview?.destroy();
  preview = null;
  hostEl.style.width = `${state.w}px`;
  setBattlePrefs({ quality: state.quality });
  const p = (await createBattlePreview(hostEl, opts())) as BattlePreview & PreviewField;
  preview = p;
  const t = performance.now();
  p.setUnits(units());
  const setMs = performance.now() - t;
  lastBuild = { buildMs: +p.buildMs.toFixed(1), setUnitsMs: +setMs.toFixed(1) };
  drawLabels();
  render();
}
let lastBuild = { buildMs: 0, setUnitsMs: 0 };

/** Số texture GPU renderer đang quản lý, số con của app.stage, số hàm trong ticker: phải giữ nguyên qua nhiều lần mở đóng. */
function gpuCounts() {
  const r = app.renderer as unknown as { texture?: { managedTextures?: unknown[] }; renderTarget?: unknown };
  let ticks = 0;
  let node = (app.ticker as unknown as { _head: { next: unknown } })._head.next as { next: unknown } | null;
  while (node) { ticks++; node = node.next as { next: unknown } | null; }
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  // Pixi 8.22 GCManagedHash để lại khóa null khi texture hủy: chỉ đếm texture còn sống.
  return { textures: r.texture?.managedTextures?.filter(Boolean).length ?? -1, stageChildren: app.stage.children.length, tickers: ticks, heapMB: mem ? +(mem.usedJSHeapSize / 1048576).toFixed(1) : -1 };
}

/** Mở đóng n lần (dựng, đặt đội, chạy 30 khung, hủy), trả thời gian dựng và bộ đếm trước, sau. */
async function measure(n = 10) {
  preview?.destroy(); preview = null;
  const gc = (window as unknown as { gc?: () => void }).gc;
  gc?.();
  const before = gpuCounts();
  const times: number[] = [];
  const heaps: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = (await createBattlePreview(hostEl, opts())) as BattlePreview & PreviewField;
    p.setUnits(units());
    step(30);
    times.push(+p.buildMs.toFixed(1));
    p.destroy();
    gc?.();
    heaps.push(gpuCounts().heapMB);
  }
  const after = gpuCounts();
  await build();
  return { times, before, after, heaps };
}

/** Bước tay n khung (khung ẩn không chạy ticker). */
function step(frames: number, ms = 1000 / 60) {
  let t = performance.now();
  app.ticker.stop();
  for (let i = 0; i < frames; i++) { t += ms; app.ticker.update(t); }
  app.ticker.start();
}

/** Đếm draw call của một khung: cả sân, và khi ẩn nền với ba lớp sân sống (chỉ còn vòng ô, con rối, bụi). */
function countDraws() {
  if (!preview) return null;
  const L = preview.labLayers();
  const once = () => { draws = 0; app.renderer.render(app.stage); return draws; };
  const all = once();
  const hide = [L.bg, L.back, L.veil, L.front].filter(Boolean) as Array<{ visible: boolean }>;
  for (const c of hide) c.visible = false;
  const units = once();
  for (const c of hide) c.visible = true;
  const bgOnly = (() => { L.cells.visible = false; L.units.visible = false; const d = once(); L.cells.visible = true; L.units.visible = true; return d; })();
  return { all, unitsAndCells: units, bgAndStage: bgOnly };
}

function stats() {
  return {
    ch: state.ch, mode: state.mode, host: `${hostEl.clientWidth}x${hostEl.clientHeight}`, q: state.quality, reduced: state.reduced,
    fps: meter.fps, draws: meter.last, build: lastBuild, field: preview?.stats() ?? null, lineup: lineup.map(l => `${l.heroId}@${l.cell}`).join(' '),
    gpu: gpuCounts()
  };
}

// Giao diện
function btn(text: string, fn: () => void, on = false) {
  const b = document.createElement('button');
  b.textContent = text;
  if (on) b.classList.add('on');
  b.onclick = fn;
  return b;
}
function row(...kids: Node[]) { const d = document.createElement('div'); d.className = 'row'; d.append(...kids); return d; }
function h2(t: string) { const h = document.createElement('h2'); h.textContent = t; return h; }
function note(t: string) { const p = document.createElement('p'); p.className = 'note'; p.textContent = t; return p; }

function renderStrip() {
  strip.replaceChildren(...POOL.map(id => {
    const on = lineup.find(l => l.heroId === id);
    const b = btn(`${content.heroes[id]!.name}${on ? `\n(ô ${on.cell})` : ''}`, () => {
      if (on && !held) { preview?.pulse(id); return; }
      held = held === id ? null : id;
      picked = null;
      preview?.highlight('none', []);
      if (held) preview?.highlight('hint', hintCells(held));
      renderStrip();
    }, held === id);
    b.dataset.hero = id;
    if (on) b.classList.add('out');
    return b;
  }));
}

function render() {
  panel.replaceChildren();
  const h1 = document.createElement('h1');
  h1.textContent = 'Sân xem trước Xếp trận';
  panel.append(h1, note('Chạm thẻ dưới sân rồi chạm ô để đặt (đủ 5 thì lắc ô). Chạm tướng trên sân để cầm, chạm ô khác để đổi chỗ. Chuột phải lên tướng để gỡ.'));
  panel.append(h2('Nền chương'), row(...Array.from({ length: 15 }, (_, i) => i + 1).map(c => btn(`Ch ${c}`, () => { state.ch = c; void build(); }, state.ch === c))));
  panel.append(h2('Chế độ'), row(
    ...(['campaign', 'gate', 'boss'] as Mode[]).map(m => btn(m === 'campaign' ? 'Chiến dịch' : m === 'gate' ? 'Giữ Cổng' : 'Săn Boss', () => { state.mode = m; void build(); }, state.mode === m)),
    btn('Địch ẩn', () => { state.hidden = !state.hidden; sync(); render(); }, state.hidden),
    btn('Mặc skin', () => { state.skin = !state.skin; sync(); render(); }, state.skin)
  ));
  panel.append(h2('Khung, chất lượng'), row(
    ...[390, 360].map(w => btn(`${w}x440`, () => { state.w = w; hostEl.style.width = `${w}px`; preview?.resize(); drawLabels(); render(); }, state.w === w)),
    ...(['high', 'auto', 'low'] as const).map(k => btn(k === 'high' ? 'Cao' : k === 'auto' ? 'Tự động' : 'Thấp', () => { state.quality = k; void build(); }, state.quality === k)),
    btn('Giảm chuyển động', () => { state.reduced = !state.reduced; void build(); }, state.reduced)
  ));
  const hl = (k: HighlightKind, cells: number[]) => btn(k, () => preview?.highlight(k, cells));
  panel.append(h2('Tô ô'), row(
    hl('hint', [0, 1, 2]), hl('warn', [6]), hl('target', [4]), hl('pick', [7]), hl('none', []),
    btn('Lắc ô 4', () => preview?.shake(4)),
    btn('Nảy tướng đầu', () => { const f = lineup[0]; if (f) preview?.pulse(f.heroId); })
  ));
  panel.append(h2('Đội'), row(
    btn('Đặt đủ 5', () => { lineup = [{ heroId: 'lu_bo', cell: 0 }, { heroId: 'tru_bat_gioi', cell: 2 }, { heroId: 'quan_vu', cell: 4 }, { heroId: 'chu_du', cell: 6 }, { heroId: 'luu_bi', cell: 8 }]; sync(); }),
    btn('Xóa đội', () => { lineup = []; sync(); }),
    btn('Đổi ô 0 với 8', () => move(0, 8))
  ));
  panel.append(h2('Đo'), row(
    btn('Hủy', () => { preview?.destroy(); preview = null; drawLabels(); }),
    btn('Dựng lại', () => void build()),
    btn('Đếm draw call', () => { out.textContent = JSON.stringify(countDraws()); }),
    btn('Mở đóng 10 lần', () => { out.textContent = 'đang đo'; void measure(10).then(r => { out.textContent = JSON.stringify(r); }); })
  ));
  const out = note('');
  panel.append(out);
}

setInterval(() => { hud.textContent = JSON.stringify(stats(), null, 1).replace(/[{}"]/g, ''); }, 500);

(window as unknown as { __previewlab: unknown }).__previewlab = {
  build, field: () => preview, place, move, remove, measure, draws: countDraws, step, stats,
  hold: (id: string | null) => { held = id; preview?.highlight('none', []); if (id) preview?.highlight('hint', hintCells(id)); renderStrip(); },
  set lineup(v: Array<{ heroId: string; cell: number }>) { lineup = v; sync(); }
};

renderStrip();
await build();
