// Trang thử Rạp chiếu (http://localhost:5253/src/vfx-lab/cinema.html, chỉ chạy ở dev server).
// Dựng BattleView thật với BattleDirector thật (Theater của director-theater vẽ viền phim từ cinemaArt(), hạt phim, phụ đề);
// trận mặc định là 5 tướng mạnh đánh 5 tướng yếu nên thắng không mất ai, hết trận Theater gọi playFlawless. Nút phát
// "Tuyệt đối điện ảnh" ngay trên lớp riêng (không cần Theater), dừng hình ở từng mốc, đo draw call, đổi nền chương.
// Query: bg=bg/ch01.webp (nền chương, trống là nền code), theater=0 (tắt Rạp), fit=1 (sân lấp cửa sổ, ẩn bảng), art=0 (bỏ
// ảnh, xem bản code dự phòng), light=1 (phủ giấy ngà lên sân để soát trên nền sáng, dùng nút Phát).
// window.__cine: play(), clear(), freeze(giây), unfreeze(), measure(), skip(), build(), advance(giây), stats().
// Khung trình duyệt ẩn thì rAF dừng: freeze và measure tự đẩy đồng hồ và gọi app.render(), nên soát được khi ẩn.
import gsap from 'gsap';
import { Container, Graphics } from 'pixi.js';
import type { Application } from 'pixi.js';
import { content } from '@nxt/data';
import type { BattleInput } from '@nxt/sim';
import { getApp, loadBattleBg } from '../battle/host';
import { BattleView } from '../battle/BattleView';
import { BattleDirector } from '../battle/director';
import { clipFrame } from '../battle/director/types';
import { cinemaArt, cinemaClock, cinemaFxCount, clearCinemaFx, FLAWLESS, FLAWLESS_SECONDS, loadCinemaArt, playFlawless, stepCinemaFx } from '../battle/vfx/cinema';
import { cinemaTextures } from '../battle/vfx/cinema/art';

const q = new URLSearchParams(location.search);
const state = {
  bg: q.get('bg') ?? '',
  theater: q.get('theater') !== '0',
  /** Phủ giấy ngà phẳng lên sân (soát hiệu ứng trên nền sáng; viền phim của Theater bị phủ theo). */
  light: q.get('light') === '1',
  frozen: -1
};
if (q.get('fit') === '1') document.body.classList.add('fit');

const stageEl = document.getElementById('stage')!;
const panel = document.getElementById('panel')!;
const hud = document.getElementById('hud')!;

const app: Application = await getApp();
stageEl.prepend(app.canvas);
app.resizeTo = stageEl;
app.resize();


// Đếm draw call
let draws = 0;
{
  const gl = (app.renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
  if (gl) for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) {
    const orig = (gl[name] as (...a: unknown[]) => void).bind(gl);
    (gl as unknown as Record<string, unknown>)[name] = (...a: unknown[]) => { draws++; orig(...a); };
  }
}
let lastDraws = 0;
app.ticker.add(() => { lastDraws = draws; draws = 0; }, undefined, -100);

// Trận
const top = new Container();
const paper = new Graphics();
function drawPaper() {
  paper.clear();
  if (state.light) paper.rect(0, 0, app.screen.width, app.screen.height).fill({ color: 0xf2e5c6 });
}
let view: BattleView | null = null;
let director: BattleDirector | null = null;
let round = 0;

const STRONG = ['lu_bo', 'quan_vu', 'gia_cat_luong', 'ton_ngo_khong', 'na_tra'];
const WEAK = Object.values(content.heroes).filter(h => h.rarity === 'R').slice(0, 5).map(h => h.id);

function build() {
  clearCinemaFx();
  // Tween dở của trận cũ (kể cả tween chờ vẽ trễ) chạm đối tượng đã hủy: giết hết trước khi dựng lại.
  gsap.ticker.tick();
  for (const t of gsap.globalTimeline.getChildren(true, true, true)) t.kill();
  view?.destroy();
  const cells = [4, 3, 5, 7, 1];
  const input: BattleInput = {
    seed: 31 + round++,
    left: { units: STRONG.map((heroId, i) => ({ heroId, level: 60, cell: cells[i]! })) },
    right: { units: WEAK.map((heroId, i) => ({ heroId, level: 1, cell: cells[i]! })) }
  };
  director = new BattleDirector({ theater: state.theater, caption: { mode: 'campaign' }, seed: input.seed });
  const v = new BattleView(app, input, content, { bg: bgSrc(), director, onEnd: () => { if (view === v) renderPanel(); } });
  view = v;
  app.stage.addChild(paper, top);
  drawPaper();
  v.setSpeed(1);
  void v.run();
  renderPanel();
}

/** Trang nằm ở /src/vfx-lab/ nên đường dẫn nền phải tuyệt đối. */
function bgSrc() { return state.bg ? '/' + state.bg.replace(/^\//, '') : undefined; }

function frame() { return clipFrame(app.screen.width, app.screen.height); }

function play() {
  clearCinemaFx();
  return playFlawless(top, frame(), { onHit: () => { stats.hits++; } });
}

const stats = { hits: 0, measured: null as null | { base: number; max: number; avg: number; frames: number; sprites: number } };

// Dừng hình, đo

function freezeTicker(on: boolean) {
  cinemaClock.manual = on;
  if (on) app.ticker.stop(); else app.ticker.start();
}

/** Phát lại từ đầu rồi đứng ở giây sec (bước 1/60), vẽ một khung. */
function freeze(sec: number) {
  freezeTicker(true);
  play();
  const dt = 1 / 60;
  for (let t = 0; t + dt <= sec + 1e-6; t += dt) stepCinemaFx(dt);
  app.render();
  state.frozen = sec;
  renderPanel();
}

function unfreeze() {
  freezeTicker(false);
  state.frozen = -1;
  renderPanel();
}

/** Đếm draw call từng khung (bước 1/60) suốt hiệu ứng, trừ khung nền không hiệu ứng. */
function measure() {
  freezeTicker(true);
  clearCinemaFx();
  draws = 0; app.render(); const base = draws;
  play();
  let max = 0, sum = 0, n = 0, sprites = 0;
  const dt = 1 / 60;
  for (let t = 0; t < FLAWLESS_SECONDS + dt && cinemaFxCount(); t += dt) {
    stepCinemaFx(dt);
    sprites = Math.max(sprites, top.children[0] ? countDeep(top) : 0);
    draws = 0; app.render();
    max = Math.max(max, draws - base); sum += draws - base; n++;
  }
  stats.measured = { base, max, avg: Math.round((sum / Math.max(1, n)) * 100) / 100, frames: n, sprites };
  freezeTicker(false);
  renderPanel();
  return stats.measured;
}

function countDeep(c: Container): number {
  let k = 0;
  for (const ch of c.children) k += 1 + countDeep(ch as Container);
  return k;
}

// Bảng

function btn(label: string, on: () => void, active = false) {
  const b = document.createElement('button');
  b.textContent = label;
  if (active) b.className = 'on';
  b.onclick = on;
  return b;
}

function row(...els: HTMLElement[]) {
  const d = document.createElement('div');
  d.className = 'row';
  d.append(...els);
  return d;
}

function h2(t: string) { const e = document.createElement('h2'); e.textContent = t; return e; }
function note(t: string) { const e = document.createElement('div'); e.className = 'note'; e.textContent = t; return e; }

function renderPanel() {
  panel.innerHTML = '';
  const h = document.createElement('h1');
  h.textContent = 'Rạp chiếu: viền phim, Tuyệt đối điện ảnh';
  panel.append(h);
  panel.append(h2('Trận'), row(
    btn('Trận mới (thắng tuyệt đối)', build),
    btn('Bỏ qua tới cuối', () => view?.skip()),
    btn(state.light ? 'Nền giấy sáng: bật' : 'Nền giấy sáng: tắt', () => { state.light = !state.light; drawPaper(); renderPanel(); }, state.light),
    btn(state.theater ? 'Rạp: bật' : 'Rạp: tắt', () => { state.theater = !state.theater; director?.setTheater(state.theater); renderPanel(); }, state.theater)
  ), note('Hết trận thắng không mất ai thì Theater gọi playFlawless (cần Rạp bật).'));
  panel.append(h2('Tuyệt đối điện ảnh'), row(
    btn('Phát', () => { unfreeze(); play(); }),
    btn('Dọn', () => clearCinemaFx()),
    btn('Đo draw call', () => measure())
  ));
  const marks: Array<[string, number]> = [['0,2', 0.2], ['0,4', 0.4], ['0,6', 0.6], ['chạm', FLAWLESS.hitAt], ['1,0', 1.0], ['1,6', 1.6], ['2,1', 2.1]];
  panel.append(row(...marks.map(([l, s]) => btn(l, () => freeze(s), Math.abs(state.frozen - s) < 1e-6)), btn('Chạy tiếp', unfreeze)));
  if (stats.measured) {
    const m = stats.measured;
    panel.append(note(`Thêm draw call: tối đa ${m.max}, trung bình ${m.avg} (${m.frames} khung, nền ${m.base}); đối tượng tối đa ${m.sprites}.`));
  }
  const bgs = ['', ...Array.from({ length: 10 }, (_, i) => `bg/ch${String(i + 1).padStart(2, '0')}.webp`)];
  panel.append(h2('Nền'), row(...bgs.map(b => btn(b ? b.slice(5, 7) : 'code', () => { state.bg = b; void loadBattleBg(bgSrc()).then(build); }, state.bg === b))));
  const t = cinemaTextures();
  panel.append(h2('Art'), note(`Ảnh đã nạp: dải phim ${t.fromArt.strip ? 'có' : 'chưa'}, nét bút ${t.fromArt.stroke ? 'có' : 'chưa'}, dấu son ${t.fromArt.seal ? 'có' : 'chưa'}, giọt mực ${t.fromArt.ink ? 'có' : 'chưa'}. Thiếu thì dùng bản vẽ code.`));
}

function tickHud() {
  const art = cinemaArt();
  hud.textContent = [
    `FPS ${Math.round(app.ticker.FPS)}  draw ${lastDraws}`,
    `màn ${Math.round(app.screen.width)}x${Math.round(app.screen.height)}  khung ${(() => { const f = frame(); return `${Math.round(f.w)}x${Math.round(f.h)}`; })()}`,
    `hiệu ứng ${cinemaFxCount()}  dấu chạm ${stats.hits}`,
    `strip ${art.strip ? 'ảnh' : 'null'}  mép ${art.stripEdge ?? '-'}`
  ].join('\n');
}
app.ticker.add(tickHud);

/**
 * Chạy tay sec giây thật khi khung trình duyệt ẩn (rAF dừng): mỗi 1/60 giây chờ bận đúng giờ rồi tick GSAP (mốc trễ của
 * BattleView, đồng hồ hiệu ứng Rạp) và ticker Pixi (sim, Director, vẽ).
 */
function advance(sec: number) {
  gsap.ticker.lagSmoothing(0);
  const end = performance.now() + sec * 1000;
  let next = performance.now();
  while (next < end) {
    next += 1000 / 60;
    while (performance.now() < next) { /* chờ */ }
    gsap.ticker.tick();
    app.ticker.update(performance.now());
  }
  gsap.ticker.lagSmoothing(500, 33);
  return { ...stats, fx: cinemaFxCount(), caption: director?.caption ?? null };
}

/**
 * Cảnh thật trọn một lần gọi (khung ẩn vẫn chạy): dựng trận, chạy tới khi Theater gọi playFlawless lúc hết trận, chạy tiếp
 * after giây rồi dừng hình để chụp. Nhả lượt giữa các bước để chuỗi await của BattleView.run chạy được.
 */
async function endScene(after: number, rebuild = false) {
  const yieldNow = () => new Promise(r => setTimeout(r, 0));
  unfreeze();
  // Dựng lại trong lúc chạy tay có lúc vấp tween GSAP chờ vẽ trễ của trận cũ: chụp nên mở trang mới rồi gọi endScene(giây).
  if (rebuild) build();
  let t = 0;
  while (!cinemaFxCount() && t < 40) { advance(0.1); t += 0.1; await yieldNow(); }
  if (!cinemaFxCount()) return { ok: false, t };
  for (let s = 0; s < after - 1e-6; s += 0.05) { advance(Math.min(0.05, after - s)); await yieldNow(); }
  freezeTicker(true);
  app.render();
  return { ok: true, t, caption: director?.caption ?? null };
}

(window as unknown as { __cine: unknown }).__cine = {
  play, clear: clearCinemaFx, freeze, unfreeze, measure, build, advance, endScene, skip: () => view?.skip(), stats: () => ({ ...stats, fx: cinemaFxCount(), draws: lastDraws }),
  get view() { return view; }, get director() { return director; }
};

await loadBattleBg(bgSrc());
build();
if (q.get('art') !== '0') loadCinemaArt().then(renderPanel).catch(() => undefined);
