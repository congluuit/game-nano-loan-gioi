// Trang thử sân sống (http://localhost:5233/src/vfx-lab/stage.html, chỉ chạy ở dev server).
// Dựng BattleView trận thật 5 đánh 5 trên nền chương chọn được, xem lớp sân sống (sương, mây, chim, hạt theo chương, cảnh tiền
// mực), chữ Khai Chiến và chữ kết thúc, so draw call khi bật tắt sân sống.
// Query: ch=<1..15 hoặc dg_kho_bac, dg_lo_luyen, dg_lo_ren>, q=high|auto|low, reduced=1, grid=1 (giữ vòng ô đứng), stage=0 (tắt sân
// sống, BattleView đọc thẳng), mode=boss|defense (bố cục camera lùi), fit=1 (sân lấp cửa sổ, ẩn bảng).
// window.__stagelab: build(), stamp(kind), birds(), step(khung, ms), stats(), view().
import gsap from 'gsap';
import type { Application } from 'pixi.js';
import { content } from '@nxt/data';
import type { BattleInput, UnitInput } from '@nxt/sim';
import { getApp, loadBattleBg } from '../battle/host';
import { BattleView } from '../battle/BattleView';
import { setBattlePrefs } from '../battle/perf';
import type { Quality } from '../battle/perf';
import { preloadStage } from '../battle/stage/Stage';
import { themeForBg } from '../battle/stage/theme';
import type { StampKind } from '../battle/stage/Stamp';

const q = new URLSearchParams(location.search);
const CHS = [...Array.from({ length: 15 }, (_, i) => String(i + 1)), 'dg_kho_bac', 'dg_lo_luyen', 'dg_lo_ren'];
const state = {
  ch: CHS.includes(q.get('ch') ?? '') ? q.get('ch')! : '1',
  quality: (['high', 'auto', 'low'].includes(q.get('q') ?? '') ? q.get('q') : 'high') as Quality,
  reduced: q.get('reduced') === '1',
  grid: q.get('grid') === '1',
  mode: (q.get('mode') === 'boss' || q.get('mode') === 'defense' ? q.get('mode') : undefined) as 'boss' | 'defense' | undefined,
  speed: 1,
  seed: 31
};
const fit = q.get('fit') === '1';
if (fit) document.body.classList.add('fit');

const stageEl = document.getElementById('stage')!;
const panel = document.getElementById('panel')!;
const hud = document.getElementById('hud')!;

const app: Application = await getApp();
stageEl.prepend(app.canvas);
app.resizeTo = stageEl;
app.resize();
gsap.ticker.lagSmoothing(0);

// Đếm draw call
let draws = 0;
{
  const gl = (app.renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
  if (gl) for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) {
    const orig = (gl[name] as (...a: unknown[]) => void).bind(gl);
    (gl as unknown as Record<string, unknown>)[name] = (...a: unknown[]) => { draws++; orig(...a); };
  }
}
const meter = { frames: 0, sum: 0, max: 0, last: 0 };
app.ticker.add(() => {
  meter.last = draws; draws = 0;
  meter.frames++; meter.sum += meter.last; meter.max = Math.max(meter.max, meter.last);
}, undefined, -100);

function bgOf(ch: string) { return ch.startsWith('dg_') ? `/bg/${ch}.webp` : `/bg/ch${ch.padStart(2, '0')}.webp`; }

const LEFT: Array<[string, number]> = [['lu_bo', 0], ['tru_bat_gioi', 1], ['thanh_giong', 2], ['chu_du', 6], ['luu_bi', 8]];
const RIGHT: Array<[string, number]> = [['quan_vu', 0], ['vo_tong', 1], ['truong_phi', 2], ['gia_cat_luong', 6], ['tao_thao', 7]];
const team = (list: Array<[string, number]>): UnitInput[] => list.filter(([id]) => content.heroes[id]).map(([heroId, cell]) => ({ heroId, cell, level: 40, star: 4 }));

let view: BattleView | null = null;

async function build() {
  view?.destroy();
  view = null;
  setBattlePrefs({ quality: state.quality, skipCutin: false });
  stageEl.toggleAttribute('data-reduced-motion', state.reduced);
  const bg = bgOf(state.ch);
  await Promise.all([loadBattleBg(bg), preloadStage(bg)]);
  const input: BattleInput = { seed: state.seed++, left: { units: team(LEFT) }, right: { units: team(RIGHT) } };
  const v = new BattleView(app, input, content, { bg, grid: state.grid ? 'keep' : 'fade', ...(state.mode ? { mode: state.mode } : {}), onEnd: () => { if (view === v) render(); } });
  view = v;
  v.setSpeed(state.speed);
  meter.frames = 0; meter.sum = 0; meter.max = 0;
  void v.run();
  render();
}

function lab() { return view?.labStage() ?? null; }

function stats() {
  const l = lab();
  return {
    ch: state.ch, theme: themeForBg(bgOf(state.ch)), quality: state.quality, reduced: state.reduced,
    particles: l?.stage?.particles ?? 0, active: l?.stage?.active ?? false,
    draws: { last: meter.last, avg: meter.frames ? +(meter.sum / meter.frames).toFixed(2) : 0, max: meter.max, frames: meter.frames },
    time: view ? +view.battle.time.toFixed(2) : 0
  };
}

function step(frames: number, ms = 1000 / 60) {
  let t = performance.now();
  app.ticker.stop();
  for (let i = 0; i < frames; i++) { t += ms; gsap.ticker.tick(); app.ticker.update(t); }
  app.ticker.start();
}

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

function render() {
  panel.replaceChildren();
  const h1 = document.createElement('h1');
  h1.textContent = 'Sân sống';
  panel.append(h1, note('Trận thật 5 đánh 5. Sương, mây, chim, hạt theo chương ở dưới tướng; cảnh tiền mực neo đáy màn. Thấp hoặc giảm chuyển động: chỉ còn cảnh tiền đứng yên.'));
  panel.append(h2('Nền'), row(...CHS.map(c => btn(c.startsWith('dg_') ? c.slice(3) : `Ch ${c}`, () => { state.ch = c; void build(); }, state.ch === c))));
  panel.append(h2('Chất lượng'), row(
    ...(['high', 'auto', 'low'] as const).map(k => btn(k === 'high' ? 'Cao' : k === 'auto' ? 'Tự động' : 'Thấp', () => { state.quality = k; setBattlePrefs({ quality: k }); render(); }, state.quality === k)),
    btn('Giảm chuyển động', () => { state.reduced = !state.reduced; void build(); }, state.reduced),
    btn('Giữ vòng ô đứng', () => { state.grid = !state.grid; void build(); }, state.grid)
  ));
  panel.append(h2('Bố cục'), row(
    btn('Thường', () => { state.mode = undefined; void build(); }, !state.mode),
    btn('Săn Boss', () => { state.mode = 'boss'; void build(); }, state.mode === 'boss'),
    btn('Giữ Cổng', () => { state.mode = 'defense'; void build(); }, state.mode === 'defense')
  ));
  panel.append(h2('Trận'), row(
    btn('Dựng lại', () => void build()),
    ...[1, 2, 3].map(s => btn(`x${s}`, () => { state.speed = s; view?.setSpeed(s); render(); }, state.speed === s)),
    btn('Bỏ qua', () => view?.skip())
  ));
  panel.append(h2('Chữ dập'), row(
    ...(['start', 'win', 'lose', 'timeout'] as StampKind[]).map(k => btn(k === 'start' ? 'Khai Chiến' : k === 'win' ? 'Chiến Thắng' : k === 'lose' ? 'Thất Bại' : 'Hết Giờ', () => void lab()?.stamp.show(k))),
    btn('Chim bay', () => birds())
  ));
  panel.append(note('Đo: ?stage=0 tắt sân sống trên cùng bản để so draw call (bảng góc trái trên).'));
}

function birds() { lab()?.stage?.labBirds(); }

setInterval(() => { hud.textContent = JSON.stringify(stats(), null, 1).replace(/[{}"]/g, ''); }, 500);

(window as unknown as { __stagelab: unknown }).__stagelab = {
  build, stats, step, birds, view: () => view,
  stamp: (k: StampKind) => lab()?.stamp.show(k)
};

await build();
