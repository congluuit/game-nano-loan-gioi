// Trang thử hào quang tướng theo mốc nuôi (http://localhost:5361/src/vfx-lab/glow.html, dev
// server). Ba cách xem:
//   - Bày (view=gallery): 8 tướng khác rig (cán dài hai tay UR, cung, tay không, kiếm một tay, Đất Việt, quạt, kích có skin, hình
//     nộm) trên nền chương, cùng bậc vũ khí 0..3, bậc quầng 0..3, bảy sắc, skin; hai lớp chung như trận (dưới, trên lớp con rối).
//   - Dải khung (view=strip): một tướng 8 ô: vũ khí +10, +20, +30; Siêu Việt 1, 3, 5; bảy sắc; lóe vượt mốc (ảnh
//     jpg).
//   - Trận đông (view=battle): BattleView thật 5 đánh 5, mọi tướng sáng theo bậc đang chọn (ảnh phase-61-glow-battle.jpg, đo).
// Đếm draw call: bảng góc trái (khung trước), nút Đếm vẽ lại cùng khung khi bật và ẩn hai lớp hào quang.
// Query: view=gallery|strip|battle, hero=<id> (dải khung), w=0..3, b=0..3, prism=1, skin=1, ch=1..15, q=high|auto|low,
// reduced=1, zoom=1|2 (bày), speed=1|2|3 (trận), glow=0 (trận không hào quang, BattleView đọc thẳng), fit=1 (chỉ sân).
// window.__glowlab: build(), set(patch), burst(), kick() (vệt chạy ngay), attack(), draws(), measure(giây), step(khung, ms),
// stats(), view().
import gsap from 'gsap';
import { Container, Sprite, Text } from 'pixi.js';
import type { Application, Ticker } from 'pixi.js';
import { content, skinsOfHero } from '@nxt/data';
import type { BattleInput, UnitInput } from '@nxt/sim';
import { battleBg, getApp, loadBattleBg, tex } from '../battle/host';
import { BattleView } from '../battle/BattleView';
import { HERO_HEIGHT, LOGICAL_H, LOGICAL_W } from '../battle/layout';
import { setBattlePrefs } from '../battle/perf';
import type { Quality } from '../battle/perf';
import { createPuppet, ensureRigs, glowCacheSize, hasArt } from '../battle/puppet/rigs';
import type { Puppet } from '../battle/puppet/Puppet';
import { preloadStage } from '../battle/stage/Stage';
import { animFor } from '../battle/vfx/library';
import { HeroGlow } from '../battle/vfx/HeroGlow';
import { glowOf } from '../battle/vfx/glowLook';
import type { GlowLook } from '../battle/vfx/glowLook';
import { skinTone } from '../battle/vfx/skinTone';
import { skinArtId } from '../skins/art';

type View = 'gallery' | 'strip' | 'battle';
const q = new URLSearchParams(location.search);
const num = (k: string, lo: number, hi: number, d: number) => { const v = Number(q.get(k)); return Number.isFinite(v) && q.has(k) ? Math.max(lo, Math.min(hi, Math.round(v))) : d; };
const state = {
  view: (['strip', 'battle'].includes(q.get('view') ?? '') ? q.get('view') : 'gallery') as View,
  hero: q.get('hero') && content.heroes[q.get('hero')!] ? q.get('hero')! : 'chu_du',
  w: num('w', 0, 3, 3),
  b: num('b', 0, 3, 3),
  prism: q.get('prism') === '1',
  skin: q.get('skin') === '1',
  ch: String(num('ch', 1, 15, 3)),
  quality: (['high', 'auto', 'low'].includes(q.get('q') ?? '') ? q.get('q') : 'high') as Quality,
  reduced: q.get('reduced') === '1',
  zoom: num('zoom', 1, 2, 1),
  speed: num('speed', 1, 3, 1),
  autoAttack: true,
  seed: 61
};
const fit = q.get('fit') === '1';
if (fit) document.body.classList.add('fit');

const stageEl = document.getElementById('stage')!;
const panel = document.getElementById('panel')!;
const hud = document.getElementById('hud')!;

/** Mốc dữ liệu ứng với bậc: cấp Binh Khí, bậc Siêu Việt. */
const W_LV = [0, 10, 20, 30] as const;
const B_LV = [0, 1, 3, 5] as const;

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
const meter = { last: 0, frames: 0, sum: 0, max: 0, fps: 0, n: 0, t0: performance.now() };
app.ticker.add(() => {
  meter.last = draws; draws = 0;
  meter.frames++; meter.sum += meter.last; meter.max = Math.max(meter.max, meter.last);
  meter.n++;
  const now = performance.now();
  if (now - meter.t0 >= 1000) { meter.fps = Math.round((meter.n * 1000) / (now - meter.t0)); meter.n = 0; meter.t0 = now; }
}, undefined, -100);

// Tướng
/**
 * Hình nộm: mọi tướng đã có rig, nên dựng con rối theo id không có trong manifest (createPuppet rơi về hình nộm), mượn dữ liệu
 * (tên, phe, màu) của MANNEQUIN_AS.
 */
const MANNEQUIN = '__hinh_nom__';
const MANNEQUIN_AS = 'luu_bi';
const defOf = (id: string) => content.heroes[id === MANNEQUIN ? MANNEQUIN_AS : id];

/** Tám tướng khác rig: cán dài hai tay UR, cung, tay không, kiếm một tay, Đất Việt, quạt, kích có skin, hình nộm. */
function gallery(): Array<{ id: string; note: string }> {
  const list = [
    { id: 'quan_vu', note: 'cán dài hai tay, UR' },
    { id: 'hoa_vinh', note: 'cung' },
    { id: 'vo_tong', note: 'tay không' },
    { id: 'chu_du', note: 'kiếm một tay' },
    { id: 'thanh_giong', note: 'Đất Việt' },
    { id: 'gia_cat_luong', note: 'quạt' },
    { id: 'lu_bo', note: 'kích, có skin' },
    { id: MANNEQUIN, note: 'hình nộm' }
  ];
  return list.filter(h => defOf(h.id));
}

function skinOf(heroId: string) { return state.skin && heroId !== MANNEQUIN ? skinsOfHero(heroId)[0]?.id : undefined; }

function lookFor(heroId: string, w: number, b: number, prism: boolean): GlowLook {
  const def = defOf(heroId)!;
  const skin = skinOf(heroId);
  return glowOf({ heroId: def.id, weapon: W_LV[w] || undefined, transcend: B_LV[b] || undefined, ascended: prism || undefined }, def, skin ? skinTone(skin) : undefined);
}

// Sân thử (bày, dải khung)
interface LabUnit { heroId: string; root: Container; puppet: Puppet; glow: HeroGlow; label: Text; burstEvery: number; bt: number }

class LabScene {
  readonly root = new Container();
  readonly world = new Container();
  readonly under = new Container();
  readonly units = new Container();
  readonly over = new Container();
  readonly list: LabUnit[] = [];
  private attackT = 0;
  private logicW: number;
  private logicH: number;

  constructor(readonly strip: boolean) {
    this.logicW = strip ? 1200 : LOGICAL_W;
    this.logicH = strip ? 330 : LOGICAL_H;
    const bg = new Sprite(battleBg(`/bg/ch${state.ch.padStart(2, '0')}.webp`));
    if (strip) {
      // Dải khung: cắt giữa ảnh nền (phần đất), phủ kín bề ngang 1200.
      const k = 1200 / bg.texture.width;
      bg.scale.set(k);
      bg.y = -bg.texture.height * k * 0.55 + 165;
    }
    this.units.sortableChildren = true;
    this.over.isRenderGroup = true;
    this.world.addChild(bg, this.under, this.units, this.over);
    this.root.addChild(this.world);
    app.stage.addChild(this.root);
    app.ticker.add(this.tick);
    app.renderer.on('resize', this.layout);
    this.layout();
  }

  add(heroId: string, x: number, y: number, h: number, look: GlowLook, text: string, burstEvery = 0) {
    const skin = skinOf(heroId);
    const art = skinArtId(heroId, skin);
    const { puppet } = createPuppet(heroId, art === heroId ? undefined : art);
    const def = defOf(heroId)!;
    if (!hasArt(heroId)) puppet.tint = 0xd8d0c0;
    const k = h / puppet.rigHeight;
    puppet.scale.set(k);
    puppet.play('idle');
    puppet.randomizePhase();
    const root = new Container();
    const shadow = new Sprite(tex().shadow);
    shadow.anchor.set(0.5);
    shadow.scale.set((h / (HERO_HEIGHT * 0.8)) * 0.95 * 0.8);
    root.addChild(shadow, puppet);
    root.position.set(x, y);
    root.zIndex = y;
    this.units.addChild(root);
    const glow = new HeroGlow(puppet, look, { particles: state.quality !== 'low' && !state.reduced, reduced: state.reduced, detached: true });
    this.under.addChild(glow.back);
    this.over.addChild(glow.front);
    const label = new Text({ text: `${heroId === MANNEQUIN ? 'Hình nộm' : def.name}\n${text}`, style: { fontFamily: 'system-ui, sans-serif', fontSize: this.strip ? 17 : 18, fill: 0xf2ead6, align: 'center', stroke: { color: 0x120e10, width: 4 } } });
    label.anchor.set(0.5, 0);
    label.position.set(x, y + 10);
    this.units.addChild(label);
    label.zIndex = 1e5;
    this.list.push({ heroId, root, puppet, glow, label, burstEvery, bt: burstEvery ? 0.3 : 0 });
  }

  private layout = () => {
    const w = app.screen.width, h = app.screen.height;
    const s = this.strip ? h / this.logicH : Math.max(w / this.logicW, h / this.logicH);
    this.world.scale.set(s);
    this.world.position.set((w - this.logicW * s) / 2, (h - this.logicH * s) / 2);
  };

  private tick = (t: Ticker) => {
    const dt = Math.min(0.1, t.deltaMS / 1000);
    if (state.autoAttack && !state.reduced) {
      this.attackT += dt;
      if (this.attackT >= 2.2) { this.attackT = 0; this.attack(); }
    }
    for (const u of this.list) {
      u.puppet.update(dt);
      if (u.burstEvery) { u.bt -= dt; if (u.bt <= 0) { u.bt = u.burstEvery; u.glow.burst(); } }
      u.glow.place(u.root.x + u.puppet.x, u.root.y + u.puppet.y, u.puppet.scale.x, u.puppet.scale.y, 1);
      u.glow.update(dt);
    }
  };

  attack() {
    for (const u of this.list) {
      const def = defOf(u.heroId);
      if (def) u.puppet.play(animFor(def.basic, def.range !== 'ranged'));
    }
  }

  destroy() {
    app.ticker.remove(this.tick);
    app.renderer.off('resize', this.layout);
    for (const u of this.list) u.glow.destroy();
    app.stage.removeChild(this.root);
    this.root.destroy({ children: true });
  }
}

let scene: LabScene | null = null;
let battle: BattleView | null = null;

async function build() {
  scene?.destroy(); scene = null;
  battle?.destroy(); battle = null;
  document.body.classList.toggle('strip', state.view === 'strip');
  app.resize();
  setBattlePrefs({ quality: state.quality, skipCutin: false });
  stageEl.toggleAttribute('data-reduced-motion', state.reduced);
  const bg = `/bg/ch${state.ch.padStart(2, '0')}.webp`;
  const ids = state.view === 'strip' ? [state.hero] : gallery().map(h => h.id).filter(id => id !== MANNEQUIN);
  const arts = ids.map(id => skinArtId(id, skinOf(id)));
  await Promise.all([loadBattleBg(bg), ensureRigs([...ids, ...arts]), state.view === 'battle' ? preloadStage(bg) : null]);
  meter.frames = 0; meter.sum = 0; meter.max = 0;
  if (state.view === 'battle') buildBattle(bg);
  else if (state.view === 'strip') buildStrip();
  else buildGallery();
  render();
}

function buildGallery() {
  const s = new LabScene(false);
  const list = gallery();
  const z = state.zoom;
  const h = HERO_HEIGHT * 0.8 * z;
  const cols = z === 1 ? [190, 530] : [190, 530];
  const rows = z === 1 ? [340, 580, 820, 1060] : [380, 640, 900, 1160];
  list.forEach((hero, i) => {
    const x = cols[i % 2]!, y = rows[Math.floor(i / 2)]!;
    s.add(hero.id, x, y, h, lookFor(hero.id, state.w, state.b, state.prism), hero.note);
  });
  scene = s;
}

function buildStrip() {
  const s = new LabScene(true);
  const cells: Array<{ w: number; b: number; prism: boolean; text: string; burst?: boolean }> = [
    { w: 1, b: 0, prism: false, text: 'Vũ khí +10' },
    { w: 2, b: 0, prism: false, text: 'Vũ khí +20' },
    { w: 3, b: 0, prism: false, text: 'Vũ khí +30' },
    { w: 0, b: 1, prism: false, text: 'Siêu Việt 1' },
    { w: 0, b: 2, prism: false, text: 'Siêu Việt 3' },
    { w: 0, b: 3, prism: false, text: 'Siêu Việt 5' },
    { w: 0, b: 3, prism: true, text: 'Bảy sắc' },
    { w: 2, b: 1, prism: false, text: 'Lóe vượt mốc', burst: true }
  ];
  cells.forEach((c, i) => {
    // Ô bảy sắc dùng Thăng UR nên tướng SSR cũng ra bảy sắc; tướng UR gốc thì ô Siêu Việt cũng bảy sắc như luật.
    s.add(state.hero, 75 + i * 150, 250, 190, lookFor(state.hero, c.w, c.b, c.prism), c.text, c.burst ? 1.6 : 0);
  });
  scene = s;
}

function buildBattle(bg: string) {
  const unit = (heroId: string, cell: number): UnitInput => ({
    heroId, cell, level: 60, star: 6,
    ...(W_LV[state.w] ? { weapon: W_LV[state.w] } : {}),
    ...(B_LV[state.b] ? { transcend: B_LV[state.b] } : {}),
    ...(state.prism ? { ascended: true } : {}),
    ...(skinOf(heroId) ? { skin: skinOf(heroId) } : {})
  });
  const team = (list: Array<[string, number]>) => list.filter(([id]) => content.heroes[id]).map(([id, c]) => unit(id, c));
  const input: BattleInput = {
    seed: state.seed++,
    left: { units: team([['quan_vu', 0], ['lu_bo', 1], ['vo_tong', 2], ['hoa_vinh', 6], ['gia_cat_luong', 8]]) },
    right: { units: team([['thanh_giong', 0], ['chu_du', 1], ['truong_phi', 2], ['dieu_thuyen', 6], ['tao_thao', 7]]) }
  };
  const v = new BattleView(app, input, content, { bg, onEnd: () => { if (battle === v) render(); } });
  battle = v;
  v.setSpeed(state.speed);
  void v.run();
}

// Thao tác, đo
function glows(): HeroGlow[] {
  if (scene) return scene.list.map(u => u.glow);
  return battle?.labGlow().glows ?? [];
}
function layers(): Container[] {
  if (scene) return [scene.under, scene.over];
  const l = battle?.labGlow();
  return l ? [l.under, l.over] : [];
}
function burst() { for (const g of glows()) g.burst(); }
function kick() { for (const g of glows()) g.streakNow(); }

/** Vẽ lại cùng khung khi bật và khi ẩn hai lớp hào quang: số draw call thêm của hào quang. */
function countDraws() {
  const ls = layers();
  draws = 0; app.renderer.render(app.stage); const on = draws;
  const vis = ls.map(l => l.visible);
  for (const l of ls) l.visible = false;
  draws = 0; app.renderer.render(app.stage); const off = draws;
  ls.forEach((l, i) => { l.visible = vis[i]!; });
  // Từng lớp riêng: ẩn lớp dưới, ẩn lớp trên.
  const each = ls.map(l => { l.visible = false; draws = 0; app.renderer.render(app.stage); const d = draws; l.visible = true; return on - d; });
  ls.forEach((l, i) => { l.visible = vis[i]!; });
  draws = 0;
  return { on, off, extra: on - off, under: each[0] ?? 0, over: each[1] ?? 0 };
}

/** FPS theo requestAnimationFrame trong sec giây: khung trung bình, p95, tối đa (ms). */
function measure(sec = 5): Promise<{ fps: number; avg: number; p95: number; max: number; frames: number }> {
  return new Promise(resolve => {
    const ds: number[] = [];
    let last = performance.now();
    const end = last + sec * 1000;
    const f = (t: number) => {
      ds.push(t - last); last = t;
      if (t < end) requestAnimationFrame(f);
      else {
        const s = [...ds].sort((a, b) => a - b);
        const avg = ds.reduce((a, b) => a + b, 0) / ds.length;
        resolve({ fps: +(1000 / avg).toFixed(1), avg: +avg.toFixed(2), p95: +s[Math.floor(s.length * 0.95)]!.toFixed(1), max: +s[s.length - 1]!.toFixed(1), frames: ds.length });
      }
    };
    requestAnimationFrame(f);
  });
}

function step(frames: number, ms = 1000 / 60) {
  let t = performance.now();
  app.ticker.stop();
  for (let i = 0; i < frames; i++) { t += ms; gsap.ticker.tick(); app.ticker.update(t); }
  app.ticker.start();
}

function stats() {
  return {
    view: state.view, w: state.w, b: state.b, prism: state.prism, skin: state.skin, ch: state.ch, q: state.quality, reduced: state.reduced,
    glows: glows().length, rigsBaked: glowCacheSize(), fps: meter.fps,
    draws: { last: meter.last, avg: meter.frames ? +(meter.sum / meter.frames).toFixed(2) : 0, max: meter.max },
    time: battle ? +battle.battle.time.toFixed(2) : 0,
    particles: battle ? battle.fx.stats().particles : 0
  };
}

function set(patch: Partial<typeof state>) { Object.assign(state, patch); return build(); }

// Bảng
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
let countOut = '';

function render() {
  panel.replaceChildren();
  const h1 = document.createElement('h1');
  h1.textContent = 'Hào quang tướng';
  panel.append(h1, note('Vũ khí sáng theo Binh Khí (+10, +20, +30), quầng toàn thân theo Siêu Việt (1, 3, 5), UR hoặc đã Thăng UR thì quầng bảy sắc. Tướng tay không và hình nộm bỏ qua bậc vũ khí.'));
  panel.append(h2('Cách xem'), row(
    btn('Bày 8 tướng', () => void set({ view: 'gallery' }), state.view === 'gallery'),
    btn('Dải khung', () => void set({ view: 'strip' }), state.view === 'strip'),
    btn('Trận đông', () => void set({ view: 'battle' }), state.view === 'battle')
  ));
  if (state.view === 'strip') {
    panel.append(h2('Tướng của dải'), row(...gallery().filter(h => h.id !== MANNEQUIN).map(h => btn(content.heroes[h.id]!.name, () => void set({ hero: h.id }), state.hero === h.id))));
  }
  if (state.view !== 'strip') {
    panel.append(h2('Bậc vũ khí'), row(...[0, 1, 2, 3].map(i => btn(i ? `+${W_LV[i]}` : 'Không', () => void set({ w: i }), state.w === i))));
    panel.append(h2('Bậc quầng'), row(...[0, 1, 2, 3].map(i => btn(i ? `Siêu Việt ${B_LV[i]}` : 'Không', () => void set({ b: i }), state.b === i))));
  }
  panel.append(h2('Kiểu'), row(
    btn('Bảy sắc (Thăng UR)', () => void set({ prism: !state.prism }), state.prism),
    btn('Mặc skin', () => void set({ skin: !state.skin }), state.skin),
    ...(state.view === 'gallery' ? [btn('Phóng x2', () => void set({ zoom: state.zoom === 1 ? 2 : 1 }), state.zoom === 2)] : [])
  ));
  panel.append(h2('Nền'), row(...['1', '3', '5', '9', '12', '13', '15'].map(c => btn(`Ch ${c}${c === '3' ? ' sáng' : c === '13' ? ' tối' : ''}`, () => void set({ ch: c }), state.ch === c))));
  panel.append(h2('Chất lượng'), row(
    ...(['high', 'auto', 'low'] as const).map(k => btn(k === 'high' ? 'Cao' : k === 'auto' ? 'Tự động' : 'Thấp', () => void set({ quality: k }), state.quality === k)),
    btn('Giảm chuyển động', () => void set({ reduced: !state.reduced }), state.reduced)
  ));
  panel.append(h2('Thao tác'), row(
    btn('Lóe', burst),
    btn('Vệt chạy ngay', kick),
    btn('Đánh', () => scene?.attack()),
    btn('Tự đánh', () => { state.autoAttack = !state.autoAttack; render(); }, state.autoAttack),
    btn('Dựng lại', () => void build())
  ));
  if (state.view === 'battle') {
    panel.append(h2('Trận'), row(...[1, 2, 3].map(s => btn(`x${s}`, () => { state.speed = s; battle?.setSpeed(s); render(); }, state.speed === s)), btn('Bỏ qua', () => battle?.skip())));
  }
  const out = note(countOut || 'Đếm: vẽ lại cùng khung khi bật và khi ẩn hai lớp hào quang.');
  panel.append(h2('Đo'), row(btn('Đếm draw call', () => { const r = countDraws(); countOut = `Bật ${r.on}, ẩn hào quang ${r.off}, thêm ${r.extra}`; render(); })), out);
  panel.append(note('So FPS: ?view=battle&speed=3 với và không ?glow=0, hãm CPU 4 lần.'));
}

setInterval(() => { hud.textContent = JSON.stringify(stats(), null, 1).replace(/[{}"]/g, ''); }, 500);

(window as unknown as { __glowlab: unknown }).__glowlab = {
  build, set, burst, kick, attack: () => scene?.attack(), draws: countDraws, measure, step, stats,
  view: () => battle ?? scene, state
};

await build();
