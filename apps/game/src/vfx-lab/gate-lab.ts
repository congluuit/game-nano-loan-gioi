// Trang thử hiệu ứng Giữ Cổng (http://localhost:5230/src/vfx-lab/gate.html, chỉ chạy ở dev server).
// Không dùng BattleView (đang sửa): dựng sân 720x1280 tối giản với nền chương, Cổng ba trạng thái
// (public/ui/gate), FxStage thật và GateFx, quái và tướng là hình nộm vẽ bằng Graphics (chỉ để có chỗ đứng, không có mặt).
// Nút từng hiệu ứng, trận giả 10 sóng (quái đi xuống đánh Cổng, sóng 5 và 10 là boss, boss sóng 10 đổi chỗ hai tướng ta),
// 18 quái đánh Cổng cùng lúc để thử giới hạn tần suất.
// Query: ch=1..10 (nền chương), reduced=1 (giảm chuyển động), fit=1 (sân lấp cửa sổ, ẩn bảng), run=1 (chạy trận giả ngay).
// window.__gatefx: play(tên), run(), reset(), step(khung, ms), capture(tên, khung), freeze(bật), stats(), skipTo(giây trận giả).
// Khung trình duyệt ẩn thì rAF dừng: step và capture tự đẩy thời gian và gọi app.render(), nên soát và chụp được khi ẩn.
import { Assets, Container, Graphics, Sprite } from 'pixi.js';
import type { Application, Texture } from 'pixi.js';
import { getApp } from '../battle/host';
import { FxStage } from '../battle/vfx/FxStage';
import type { FxHost } from '../battle/vfx/FxStage';
import { GateFx, GATE_COLOR } from '../battle/vfx/GateFx';
import type { Pt } from '../battle/vfx/GateFx';
import { loadGateDebris } from '../battle/vfx/gateArt';
import { assetUrl } from '../assets/url';

const q = new URLSearchParams(location.search);
const state = {
  ch: Math.max(1, Math.min(10, Number(q.get('ch') ?? 1) || 1)),
  reduced: q.get('reduced') === '1',
  speed: 1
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

interface GateJson { size: [number, number]; display: { width: number; height: number; anchorY: number }; stateThresholds: [number, number]; hpBar: { cx: number; y: number; w: number; h: number } }
const gateMeta = (await (await fetch(assetUrl('/ui/gate/gate.json'))).json()) as GateJson;
const gateTex = (await Promise.all([0, 1, 2].map(i => Assets.load(assetUrl(`/ui/gate/gate_${i}.webp`))))) as Texture[];
await loadGateDebris();

// Đếm draw call
let draws = 0;
{
  const gl = (app.renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
  if (gl) for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) {
    const orig = (gl[name] as (...a: unknown[]) => void).bind(gl);
    (gl as unknown as Record<string, unknown>)[name] = (...a: unknown[]) => { draws++; orig(...a); };
  }
}
const meter = { frames: 0, sum: 0, max: 0, last: 0, partPeak: 0 };
function countFrame() {
  meter.last = draws; draws = 0;
  meter.frames++; meter.sum += meter.last; meter.max = Math.max(meter.max, meter.last);
}

// Sân
const world = new Container();
app.stage.addChild(world);
const bg = new Sprite();
const gateSprite = new Sprite(gateTex[0]);
gateSprite.anchor.set(0.5, 1);
const GATE = { x: 360, y: gateMeta.display.anchorY, w: gateMeta.display.width, h: gateMeta.display.height };
const gateScale = GATE.w / gateMeta.size[0];
gateSprite.position.set(GATE.x, GATE.y);
gateSprite.scale.set(gateScale);
const hpBar = new Graphics();
const units = new Container();

let shakeT = 0, stopT = 0;
const host: FxHost = {
  shake: t => { shakeT = Math.max(shakeT, t); },
  hitStop: ms => { stopT = Math.max(stopT, ms / 1000); },
  slowMo: () => {}, screenFlash: () => {}, shockwave: () => {}, zoomBlur: () => {}, bloomPulse: () => {}
};
const fx = new FxStage(host, units);
let gfx = new GateFx(fx, { gate: GATE }, state.reduced);
world.addChild(bg, fx.ground, gfx.under, gateSprite, hpBar, units, fx.over, gfx.over, fx.glow, fx.top);

async function loadBg() {
  const t = (await Assets.load(assetUrl(`/bg/ch${String(state.ch).padStart(2, '0')}.webp`))) as Texture;
  bg.texture = t; bg.width = 720; bg.height = 1280;
}
await loadBg();

function layout() {
  const w = app.screen.width, h = app.screen.height;
  const s = Math.min(w / 720, h / 1280);
  world.scale.set(s);
  world.position.set((w - 720 * s) / 2, (h - 1280 * s) / 2);
}
layout();
app.renderer.on('resize', layout);

function rebuildGfx() {
  const i = world.getChildIndex(gfx.under), j = world.getChildIndex(gfx.over);
  gfx.clear();
  world.removeChild(gfx.under, gfx.over);
  gfx = new GateFx(fx, { gate: GATE }, state.reduced);
  world.addChildAt(gfx.under, i);
  world.addChildAt(gfx.over, j);
}

// Hình nộm
interface Dummy { g: Graphics; x: number; y: number; foe: boolean; boss: boolean; tx: number; ty: number; atk: number; life: number; dead: number }
const dummies: Dummy[] = [];

function dummy(x: number, y: number, foe: boolean, boss = false): Dummy {
  const g = new Graphics();
  const s = boss ? 1.45 : 1;
  g.ellipse(0, 0, 22 * s, 8 * s).fill({ color: 0x000000, alpha: 0.35 });
  g.roundRect(-16 * s, -50 * s, 32 * s, 48 * s, 12 * s).fill(foe ? 0x3a2c34 : GATE_COLOR.paper).stroke({ color: foe ? (boss ? GATE_COLOR.vermilion : GATE_COLOR.tan) : GATE_COLOR.indigoDeep, width: 4 });
  g.position.set(x, y);
  units.addChild(g);
  const d: Dummy = { g, x, y, foe, boss, tx: x, ty: y, atk: 0.6 + Math.random() * 0.6, life: boss ? 14 : 6 + Math.random() * 3, dead: -1 };
  dummies.push(d);
  return d;
}

/** Tướng ta: hai hàng ngay trên Cổng. */
const HERO_POS: Pt[] = [190, 360, 530].flatMap(x => [{ x, y: 800 }, { x, y: 900 }]);
let heroes: Dummy[] = [];
function placeHeroes() {
  heroes = HERO_POS.map(p => dummy(p.x, p.y, false));
}

function clearDummies() {
  for (const d of dummies) d.g.destroy();
  dummies.length = 0;
  heroes = [];
}

// Trận giả
const WAVES = 10;
const battle = { on: false, t: 0, wave: 0, next: 1, hp: 1, stage: 0 as 0 | 1 | 2, broken: false, swapAt: -1, swapPair: [0, 1] as [number, number], dmg: 1 / 380 };
const SPAWN_X = [190, 360, 530];
const SPAWN_Y = [230, 270, 310];

function spawnPoints(n: number): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) pts.push({ x: SPAWN_X[i % 3]! + (Math.random() - 0.5) * 30, y: SPAWN_Y[Math.floor(i / 3) % 3]! });
  return pts;
}

function startWave(i: number) {
  const boss = i === 5 || i === 10;
  const n = boss ? 3 : 3 + Math.floor(Math.random() * 4);
  const pts = spawnPoints(n);
  gfx.waveSpawn(pts, boss);
  pts.forEach((p, k) => {
    const big = boss && Math.abs(p.x - 360) < 40;
    const d = dummy(p.x, p.y, true, big);
    d.g.alpha = 0;
    d.tx = Math.max(140, Math.min(580, p.x + (Math.random() - 0.5) * 120));
    d.ty = GATE.y - GATE.h * 0.62 + Math.random() * 20;
    d.atk = 0.35 + k * 0.05;
  });
  if (i === 10) { battle.swapAt = battle.t + 2.2; battle.swapPair = [0, 5]; }
}

function setStage(s: 0 | 1 | 2) {
  if (s === battle.stage) return;
  battle.stage = s;
  gateSprite.texture = gateTex[s]!;
  gfx.gateStage(s);
}

function damageGate(at: Pt, amount: number) {
  if (battle.broken) return;
  battle.hp = Math.max(0, battle.hp - amount);
  gfx.gateHit(at, battle.hp);
  const [t1, t2] = gateMeta.stateThresholds;
  setStage(battle.hp < t2 ? 2 : battle.hp < t1 ? 1 : 0);
  if (battle.hp <= 0) { battle.broken = true; gfx.gateBreak(); }
}

function doSwap(i: number, j: number) {
  const a = heroes[i], b = heroes[j];
  if (!a || !b) return;
  const pa = { x: a.x, y: a.y }, pb = { x: b.x, y: b.y };
  gfx.swap({ from: pa, to: pb }, { from: pb, to: pa });
  // Đổi chỗ sau một nhịp ngắn, như sim đặt lại toạ độ.
  later(0.12, () => { a.x = pb.x; a.y = pb.y; b.x = pa.x; b.y = pa.y; });
}

const timers: Array<{ at: number; fn: () => void }> = [];
let clock = 0;
function later(s: number, fn: () => void) { timers.push({ at: clock + s, fn }); }

function updateBattle(dt: number) {
  if (battle.on) {
    battle.t += dt;
    // Sóng 1 ở giây 1, mỗi sóng sau cách 4,5 giây.
    while (battle.next <= WAVES && battle.t >= 1 + (battle.next - 1) * 4.5) { battle.wave = battle.next; startWave(battle.next++); }
    if (battle.swapAt >= 0 && battle.t >= battle.swapAt) { battle.swapAt = -1; doSwap(...battle.swapPair); }
  }
  for (let i = dummies.length - 1; i >= 0; i--) {
    const d = dummies[i]!;
    if (d.dead >= 0) {
      d.dead += dt; d.g.alpha = Math.max(0, 1 - d.dead / 0.4);
      if (d.dead >= 0.4) { d.g.destroy(); dummies.splice(i, 1); }
      continue;
    }
    if (!d.foe) { d.g.position.set(d.x, d.y); continue; }
    d.g.alpha = Math.min(1, d.g.alpha + dt * 3);
    const dx = d.tx - d.x, dy = d.ty - d.y, len = Math.hypot(dx, dy);
    if (len > 4) {
      const v = Math.min(len, 170 * dt);
      d.x += (dx / len) * v; d.y += (dy / len) * v;
    } else if (!battle.broken) {
      d.atk -= dt;
      if (d.atk <= 0) {
        d.atk = 0.75 + Math.random() * 0.3;
        damageGate({ x: d.x, y: GATE.y - GATE.h * 0.55 + Math.random() * 30 }, battle.dmg * (d.boss ? 3 : 1));
      }
      d.life -= dt;
      if (d.life <= 0) d.dead = 0;
    }
    d.g.position.set(d.x, d.y);
  }
}

function drawHp() {
  const b = gateMeta.hpBar;
  const w = GATE.w * b.w, h = Math.max(8, GATE.h * b.h * 1.4);
  const x = GATE.x - w / 2 + gfx.gateLook.x, y = GATE.y - GATE.h + GATE.h * b.y - h;
  hpBar.clear();
  if (gfx.gateLook.alpha <= 0.01) return;
  hpBar.roundRect(x - 2, y - 2, w + 4, h + 4, 5).fill({ color: GATE_COLOR.inkBrown, alpha: 0.9 });
  hpBar.roundRect(x, y, w * battle.hp, h, 4).fill(GATE_COLOR.vermilion);
  hpBar.alpha = gfx.gateLook.alpha;
}

function reset() {
  battle.on = false; battle.t = 0; battle.wave = 0; battle.next = 1; battle.hp = 1; battle.broken = false; battle.swapAt = -1;
  battle.stage = 0; gateSprite.texture = gateTex[0]!;
  timers.length = 0;
  fx.clear(); gfx.clear();
  clearDummies();
  placeHeroes();
  meter.frames = 0; meter.sum = 0; meter.max = 0;
  fx.budget.peak = 0; fx.budget.dropped = 0;
}

function run() {
  reset();
  battle.on = true; battle.dmg = 1 / 380;
}

// Vòng khung
function tick(ms: number) {
  countFrame();
  let dt = (ms / 1000) * state.speed;
  if (stopT > 0) { stopT -= ms / 1000; dt = 0; }
  if (dt > 0) {
    clock += dt;
    for (let i = timers.length - 1; i >= 0; i--) if (clock >= timers[i]!.at) { const t = timers[i]!; timers.splice(i, 1); t.fn(); }
    updateBattle(dt);
    fx.update(dt);
    gfx.update(dt);
  }
  // Áp gateLook lên sprite Cổng như BattleView sẽ làm.
  const L = gfx.gateLook;
  gateSprite.position.set(GATE.x + L.x, GATE.y + L.y);
  gateSprite.scale.set(gateScale * L.sx, gateScale * L.sy);
  gateSprite.alpha = L.alpha;
  drawHp();
  // Rung camera đơn giản.
  layout();
  if (shakeT > 0 && !state.reduced) {
    shakeT = Math.max(0, shakeT - ms / 1000);
    const a = 18 * shakeT * world.scale.x;
    world.x += (Math.random() - 0.5) * a; world.y += (Math.random() - 0.5) * a;
  }
  meter.partPeak = Math.max(meter.partPeak, fx.budget.live);
}

let frozen = false;
app.ticker.add(t => { if (!frozen) tick(t.deltaMS); });

function freeze(on = true) {
  frozen = on;
  if (on) app.ticker.stop(); else app.ticker.start();
}

/** n khung giả ms mili giây rồi vẽ (chạy được khi khung ẩn). */
function step(n = 1, ms = 16) {
  for (let i = 0; i < n; i++) { tick(ms); app.render(); }
}

// Từng hiệu ứng
type FxName = 'spawn' | 'boss' | 'hit' | 'hit18' | 'stage1' | 'stage2' | 'break' | 'swap';
const FX_LABEL: Record<FxName, string> = {
  spawn: 'Sóng thường', boss: 'Sóng boss', hit: 'Trúng đòn', hit18: '18 quái đánh', stage1: 'Nứt (trạng thái 1)', stage2: 'Sắp vỡ (trạng thái 2)', break: 'Cổng vỡ', swap: 'Chốt Rút đổi chỗ'
};

let hammer: Dummy[] = [];
function play(name: FxName) {
  if (name !== 'hit' && name !== 'hit18') { battle.on = false; }
  switch (name) {
    case 'spawn': gfx.waveSpawn(spawnPoints(5), false); break;
    case 'boss': gfx.waveSpawn(spawnPoints(3), true); break;
    case 'hit': damageGate({ x: GATE.x + (Math.random() - 0.5) * 300, y: GATE.y - GATE.h * 0.55 }, 0.01); break;
    case 'hit18': {
      // 18 quái đứng sát Cổng, mỗi con đánh mỗi 0,75 giây: thử giới hạn tần suất.
      for (const d of hammer) d.dead = 0;
      hammer = [];
      for (let i = 0; i < 18; i++) {
        const x = 130 + (i % 9) * 57, y = GATE.y - GATE.h * 0.62 - Math.floor(i / 9) * 46;
        const d = dummy(x, y, true);
        d.tx = x; d.ty = y; d.atk = Math.random() * 0.75; d.life = 6;
        hammer.push(d);
      }
      battle.dmg = 1 / 900;
      break;
    }
    case 'stage1': battle.stage = 0; setStage(1); break;
    case 'stage2': battle.stage = 1; setStage(2); break;
    case 'break': battle.hp = 0; setStage(2); battle.broken = true; gfx.gateBreak(); break;
    case 'swap': doSwap(Math.floor(Math.random() * 3) * 2, Math.floor(Math.random() * 3) * 2 + 1); break;
  }
  renderPanel();
}

/** Dừng hình: chạy hiệu ứng rồi thêm frames khung 16 ms, ticker dừng để ảnh đứng yên cho chụp. */
function capture(name: FxName | 'battle', frames = 12, battleAt = 30) {
  freeze(true);
  reset();
  if (name === 'battle') { battle.on = true; skipTo(battleAt); return stats(); }
  if (name === 'break') { battle.hp = 0.25; setStage(2); step(30); }
  play(name);
  step(frames);
  return stats();
}

function skipTo(t: number) {
  let guard = 0;
  while (battle.t < t && guard++ < 20000) step(1, 16);
}

function stats() {
  return {
    fx: fx.stats(), gate: gfx.stats(), draws: meter.last, drawAvg: meter.frames ? +(meter.sum / meter.frames).toFixed(2) : 0, drawMax: meter.max,
    partPeak: meter.partPeak, budgetPeak: fx.budget.peak, dropped: fx.budget.dropped, wave: battle.wave, t: +battle.t.toFixed(2), hp: +battle.hp.toFixed(3), broken: battle.broken
  };
}

// Bảng điều khiển
function h(tag: string, attrs: Record<string, string> = {}, ...kids: Array<Node | string>) {
  const el = document.createElement(tag);
  for (const [k, val] of Object.entries(attrs)) el.setAttribute(k, val);
  for (const c of kids) el.append(c);
  return el;
}

function button(text: string, on: boolean, act: () => void) {
  const b = h('button', on ? { class: 'on' } : {}, text);
  b.addEventListener('click', act);
  return b;
}

function renderPanel() {
  panel.innerHTML = '';
  panel.append(
    h('h1', {}, 'Hiệu ứng Giữ Cổng'),
    h('h2', {}, 'Từng hiệu ứng'),
    h('div', { class: 'row' }, ...(Object.keys(FX_LABEL) as FxName[]).map(k => button(FX_LABEL[k], false, () => play(k)))),
    h('h2', {}, 'Cổng'),
    h('div', { class: 'row' },
      ...[0, 1, 2].map(s => button(`Trạng thái ${s}`, battle.stage === s, () => { battle.stage = s as 0 | 1 | 2; gateSprite.texture = gateTex[s]!; battle.broken = false; gfx.gateStage(0); renderPanel(); })),
      button('Dựng lại', false, () => { reset(); renderPanel(); })),
    h('h2', {}, 'Trận giả 10 sóng'),
    h('div', { class: 'row' },
      button('Chạy trận', battle.on, () => { battle.dmg = 1 / 380; run(); renderPanel(); }),
      ...[1, 2, 3].map(s => button(`x${s}`, state.speed === s, () => { state.speed = s; renderPanel(); }))),
    h('h2', {}, 'Nền và chuyển động'),
    h('div', { class: 'row' }, ...Array.from({ length: 10 }, (_, i) => button(`Ch ${i + 1}`, state.ch === i + 1, () => { state.ch = i + 1; void loadBg(); renderPanel(); }))),
    h('div', { class: 'row' }, button('Giảm chuyển động', state.reduced, () => { state.reduced = !state.reduced; rebuildGfx(); renderPanel(); })),
    h('p', { class: 'note' }, 'Sóng: vòng mực xoáy như trang sách lật mở ở điểm sinh, trang giấy bay ra; sóng boss có cổng lớn, vòng son, rung nhẹ. Trúng đòn: chớp ngà nhỏ, mẩu giấy văng, tối đa một lần mỗi 0,09 giây. Đổi trạng thái: rơi mảnh từ debris.webp, bụi giấy. Vỡ: mảnh sách văng tung, trang bay, bụi, dừng hình 90 ms. Đổi chỗ: hai vệt mực cong cắt chéo, xoáy nhỏ ở chỗ mới.')
  );
}

if (!fit) {
  setInterval(() => {
    const s = stats();
    hud.textContent = `sóng ${s.wave}/10  t ${s.t}  máu ${(s.hp * 100).toFixed(0)}%\nhạt ${s.fx.particles} (đỉnh ${s.budgetPeak}, bỏ ${s.dropped})  sprite ${s.fx.sprites}\ncổng ${s.gate.portals}  mảnh ${s.gate.flyers}  vệt ${s.gate.swaps}\ndraw ${s.draws} (tb ${s.drawAvg}, max ${s.drawMax})`;
  }, 250);
}

reset();
renderPanel();
if (q.get('run') === '1') run();

Object.assign(window, { __gatefx: { app, fx, get gfx() { return gfx; }, state, battle, play, run, reset, step, capture, freeze, stats, skipTo } });
