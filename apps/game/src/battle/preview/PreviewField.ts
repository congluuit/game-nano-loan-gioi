// Sân xem trước cho màn Xếp trận (hợp đồng ở types.ts).
// Dựng riêng bằng các mảnh của trận chứ không qua BattleView: BattleView luôn dựng sim, tiếng, filter toàn màn, dải chân dung,
// cut-in và nạp sẵn VFX nên một nhánh preview trong đó phải chặn hàng chục chỗ và dễ làm hỏng trận. Ở đây chỉ có ảnh nền chương
// (host.ts battleBg, cùng texture trận), sân sống (stage/Stage.ts), vòng ô và con rối (puppet/rigs.ts createPuppet, cùng
// cỡ HERO_HEIGHT 80% như UnitView). Không sim, không HUD, không intro, không filter, không bloom.
// Vẽ bằng Application Pixi dùng chung của trận (host.ts getApp) như HeroIdle, BattleScreen: gắn canvas vào host khi dựng, gỡ khi
// hủy (chỉ gỡ nếu canvas còn nằm trong host này). Không tạo context WebGL thứ hai: rig, hình nộm (texture trong context trận),
// nền chương đều đã ở GPU của app này, và không bao giờ gọi destroy(true) nên không chạm bể dùng chung (host.ts keepGlobalPools).
// Thứ tự lớp (đếm draw call): ảnh nền, stage.back (hạt, chim) cùng blend thường gộp một batch; stage.veil (sương,
// mây, blend screen) một batch; vòng ô, con rối, bụi, cảnh tiền (blend thường) gộp một batch khi số atlas không quá 16.
// Hào quang phe ta (HeroGlow, PreviewGlowUnit.glow) trong hai lớp chung ngay dưới và ngay trên lớp
// đơn vị như trận: cả sân thêm tối đa hai batch add dù bao nhiêu tướng sáng.
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import type { Application, Ticker } from 'pixi.js';
import { MAX_ON_FIELD } from '@nxt/sim';
import { content as dataContent, gateData } from '@nxt/data';
import { acquireApp, battleBg, tex } from '../host';
import { BOSS_HEIGHT, HERO_HEIGHT, HUNT_BOSS_HEIGHT, LOGICAL_W, hex } from '../layout';
import { battlePrefs } from '../perf';
import type { Quality } from '../perf';
import { createPuppet, ensureRigs, hasArt } from '../puppet/rigs';
import type { Puppet } from '../puppet/Puppet';
import { Stage } from '../stage/Stage';
import { reducedMotion } from '../vfx/Modifiers';
import { HeroGlow } from '../vfx/HeroGlow';
import { GLOW_NONE, hasGlow } from '../vfx/glowLook';
import type { GlowLook } from '../vfx/glowLook';
import { skinArtId } from '../../skins/art';
import { PAL, TEXT } from '../palette';
import type { BattlePreview, HighlightKind, PreviewOptions, PreviewSide, PreviewUnit } from './types';
import { PREVIEW_PICK_R, logicalCellCenter, previewScale } from './geom';

/** Số đo và nhịp đã chốt. Thời gian tính bằng giây thật. */
export const PREVIEW = {
  /** Tướng, boss vẽ 80% như trận (UnitView UNIT_K). */
  unitK: 0.8,
  pop: { dur: 0.25, from: 0.8 },
  slide: 0.2,
  leave: 0.15,
  pulse: { dur: 0.28, k: 0.08 },
  shake: { dur: 0.2, amp: 9, hz: 18, hold: 0.18 },
  enemy: { alpha: 0.6, tint: 0xc9cecb },
  hidden: { alpha: 0.82, tint: 0x0b100f },
  gate: { alpha: 0.45, k: 0.92 },
  /** Ô trống còn chỗ: vòng sương nhấp, chu kỳ 3 giây, alpha từ 0,04 tới 0,16. */
  mist: { period: 3, lo: 0.04, hi: 0.16 },
  /** Vòng nền mọi ô phe ta (như vòng ô đứng của trận, nhạt hơn). */
  base: 0.12,
  hint: { period: 1.6, lo: 0.4, hi: 0.7 },
  /** Cảnh tiền chìm 38% dưới đáy khung 440 px: còn cành hai góc, không che ô hàng sau. */
  fgSink: 0.38,
  dust: 6
} as const;

/** Chỗ quái của Cổng ở mép trên (logic, chân): hai ba con mờ thay hàng địch, đầu không chạm mép khung (PREVIEW_TOP). */
const GATE_SPOTS = [{ x: 240, y: 420 }, { x: 480, y: 410 }, { x: 360, y: 372 }] as const;
/** Boss chế độ boss đứng giữa nửa trên, chân ở y này (đầu cách PREVIEW_TOP chừng 25 logic với HUNT_BOSS_HEIGHT). */
const BOSS_SPOT = { x: 360, y: 528 } as const;

// Texture vòng ô: một canvas, ba ô (vòng mảnh, vòng dày, đĩa sương), vẽ gấp đôi để nét mịn

interface RingTex { thin: Texture; thick: Texture; disc: Texture }
let ringTex: RingTex | null = null;
const RW = 320, RH = 120;
/** Texture giữ suốt trang (một canvas 320x360, dùng lại mỗi lần mở): không hủy khi đóng sân, không tăng bộ nhớ khi mở lại. */
function rings(): RingTex {
  if (ringTex) return ringTex;
  const c = document.createElement('canvas');
  c.width = RW; c.height = RH * 3;
  const g = c.getContext('2d')!;
  const cx = RW / 2, cy = RH / 2, rx = 132, ry = 40;
  const ring = (y0: number, width: number, blur: number) => {
    g.save();
    g.strokeStyle = '#ffffff'; g.lineWidth = width; g.shadowColor = '#ffffff'; g.shadowBlur = blur;
    g.beginPath(); g.ellipse(cx, y0 + cy, rx, ry, 0, 0, Math.PI * 2); g.stroke();
    g.restore();
  };
  ring(0, 4, 8);
  ring(RH, 9, 10);
  g.save();
  g.translate(cx, RH * 2 + cy); g.scale(1, ry / rx);
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  rg.addColorStop(0, 'rgba(255,255,255,0.9)'); rg.addColorStop(0.55, 'rgba(255,255,255,0.45)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill();
  g.restore();
  const src = Texture.from(c).source;
  const cut = (i: number) => new Texture({ source: src, frame: new Rectangle(0, i * RH, RW, RH) });
  ringTex = { thin: cut(0), thick: cut(1), disc: cut(2) };
  return ringTex;
}

// Đơn vị

/**
 * Đơn vị có kèm bậc hào quang. Màn Xếp trận truyền `glow: heroGlowLook(state, heroId, skin)` cho phe ta; địch không
 * sáng ở sân xem trước.
 */
export type PreviewGlowUnit = PreviewUnit & { glow?: GlowLook };

interface Anim { t: number; dur: number }
interface PUnit {
  u: PreviewUnit;
  /** Khóa hình: đổi thì dựng lại con rối (tướng, skin, ẩn, boss, phe, chỗ đứng theo chế độ). */
  look: string;
  root: Container;
  body: Container;
  shadow: Sprite;
  puppet: Puppet | null;
  x: number; y: number;
  from: { x: number; y: number } | null;
  to: { x: number; y: number };
  slide: Anim | null;
  pop: Anim | null;
  leave: Anim | null;
  pulse: Anim | null;
  shake: Anim | null;
  alpha: number;
  /** Cỡ con rối (đã lật theo hướng mặt ở puppet.scale.x). */
  k: number;
  dead: boolean;
  /** Hào quang theo mốc nuôi (phe ta), null là không sáng. */
  glow: HeroGlow | null;
}

interface Dust { s: Sprite; t: number; dx: number; on: boolean }

type RingKind = Exclude<HighlightKind, 'none'>;
const KINDS: readonly RingKind[] = ['hint', 'warn', 'pick', 'target'];

const ease = {
  outBack: (u: number) => { const c = 1.9; return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2; },
  outCubic: (u: number) => 1 - (1 - u) ** 3,
  inOut: (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2)
};

/** Pha màu tướng với trắng (hình nộm tướng chưa có art, như UnitView mixTint). */
function mixTint(c: number, k: number) {
  const m = (v: number) => Math.round(v * k + 255 * (1 - k));
  return (m((c >> 16) & 255) << 16) | (m((c >> 8) & 255) << 8) | m(c & 255);
}

export class PreviewField implements BattlePreview {
  readonly root = new Container();
  private world = new Container();
  private bg: Sprite;
  private cells = new Container();
  private units = new Container();
  /** Lớp chung hào quang: quầng dưới mọi con rối, ánh vũ khí và hạt trên. */
  private glowUnder = new Container();
  private glowOver = new Container();
  private stage: Stage | null;
  private base: Sprite[] = [];
  private mist: Sprite[] = [];
  private hl: Record<RingKind, Sprite[]> = { hint: [], warn: [], pick: [], target: [] };
  private hlCells: Record<RingKind, Set<number>> = { hint: new Set(), warn: new Set(), pick: new Set(), target: new Set() };
  private hlGlow: Sprite[] = [];
  private shakeRing: Sprite;
  private shakeCell: { cell: number; t: number } | null = null;
  private byUid = new Map<string, PUnit>();
  private leaving: PUnit[] = [];
  private dust: Dust[] = [];
  private first = true;
  private t = 0;
  private cam = { scale: 1, ox: 0, oy: 0 };
  private dead = false;
  /** Nhả app chung (host.ts acquireApp) khi hủy. */
  private release: () => void;
  private readonly reduced: boolean;
  private readonly quality: () => Quality;
  /** Đo: thời gian dựng (ms) từ lúc gọi createBattlePreview tới khi sân sẵn sàng. */
  buildMs = 0;

  constructor(private app: Application, private host: HTMLElement, private opts: PreviewOptions) {
    this.reduced = opts.reducedMotion ?? reducedMotion(host);
    const q = opts.quality === 'high' || opts.quality === 'low' || opts.quality === 'auto' ? opts.quality : null;
    this.quality = () => q ?? battlePrefs.quality;
    this.root.eventMode = 'none';
    this.root.label = 'battle-preview';

    this.bg = new Sprite(battleBg(opts.bg));
    this.bg.anchor.set(0.5);
    this.bg.position.set(LOGICAL_W / 2, 640);

    const { x: padX } = this.padFor();
    this.stage = new Stage({
      renderer: app.renderer, bg: opts.bg, mode: 'normal', reduced: this.reduced, quality: this.quality,
      pad: { x: padX, y: 0 }, fgSink: PREVIEW.fgSink
    });
    this.units.sortableChildren = true;
    this.glowOver.isRenderGroup = true;   // hạt pool riêng bật tắt: chỉ dựng lại lớp này
    // Quầng ngay sau sương (screen, đã tách batch), trước vòng ô: chen giữa vòng ô và con rối thì tách đôi batch của chúng.
    this.world.addChild(this.bg, this.stage.back, this.stage.veil, this.glowUnder, this.cells, this.units, this.glowOver);
    this.root.addChild(this.world, this.stage.front);

    const rt = rings();
    for (let cell = 0; cell < 9; cell++) {
      const p = logicalCellCenter(cell, 'ally');
      const mk = (t: Texture, tint: number, alpha: number) => {
        const s = new Sprite(t);
        s.anchor.set(0.5); s.scale.set(0.5); s.position.set(p.x, p.y); s.tint = tint; s.alpha = alpha;
        this.cells.addChild(s);
        return s;
      };
      this.base.push(mk(rt.thin, PAL.cream, PREVIEW.base));
      const m = mk(rt.disc, 0xdfe8e3, 0); m.visible = false; this.mist.push(m);
    }
    // Lớp tô theo loại: đĩa sáng dưới vòng đích, vòng gợi ý, cảnh báo, ô đang cầm, ô đích (đích trên cùng).
    for (let cell = 0; cell < 9; cell++) {
      const p = logicalCellCenter(cell, 'ally');
      const g = new Sprite(rt.disc); g.anchor.set(0.5); g.scale.set(0.55); g.position.set(p.x, p.y); g.tint = TEXT.ngoc; g.visible = false;
      this.cells.addChild(g); this.hlGlow.push(g);
    }
    const look: Record<RingKind, { t: Texture; tint: number; alpha: number; k: number }> = {
      hint: { t: rt.thin, tint: TEXT.ngoc, alpha: 0.55, k: 0.5 },
      warn: { t: rt.thin, tint: TEXT.son, alpha: 0.85, k: 0.5 },
      pick: { t: rt.thick, tint: PAL.ngoc, alpha: 1, k: 0.5 },
      target: { t: rt.thick, tint: 0xd2f5e6, alpha: 0.95, k: 0.58 }
    };
    for (const kind of KINDS) for (let cell = 0; cell < 9; cell++) {
      const p = logicalCellCenter(cell, 'ally'), L = look[kind];
      const s = new Sprite(L.t); s.anchor.set(0.5); s.scale.set(L.k); s.position.set(p.x, p.y); s.tint = L.tint; s.alpha = L.alpha; s.visible = false;
      this.cells.addChild(s); this.hl[kind].push(s);
    }
    this.shakeRing = new Sprite(rt.thick);
    this.shakeRing.anchor.set(0.5); this.shakeRing.scale.set(0.5); this.shakeRing.tint = TEXT.son; this.shakeRing.visible = false;
    this.cells.addChild(this.shakeRing);

    app.stage.addChild(this.root);
    host.appendChild(app.canvas);
    app.canvas.style.display = '';
    app.resizeTo = host;
    app.resize();
    this.layout();
    app.renderer.on('resize', this.layout);
    app.ticker.add(this.tick);
    this.release = acquireApp();
  }

  /** Lề ngang (logic) để sương, hạt phủ kín khung nhìn rộng hơn 720 (host thấp hơn tỉ lệ 720:880). */
  private padFor() {
    const { s, ox } = previewScale(this.host);
    return { x: Math.ceil(Math.max(0, ox / s)) + 24 };
  }

  private layout = () => {
    if (this.dead) return;
    const w = this.app.screen.width, h = this.app.screen.height;
    const { s, ox, oy } = previewScale(this.host);
    this.cam = { scale: s, ox, oy };
    this.world.scale.set(s);
    this.world.position.set(ox, oy);
    // Ảnh nền 720x1280 phủ kín khung nhìn: rộng hơn 720 logic thì phóng quanh tâm (ít khi quá 10%).
    const vw = w / s;
    this.bg.scale.set(Math.max(1, vw / LOGICAL_W + 0.002));
    this.stage?.layout(w, h);
  };

  // Đơn vị

  private spot(u: PreviewUnit, enemies: readonly PreviewUnit[]): { x: number; y: number } {
    const mode = this.opts.mode;
    if (u.side === 'enemy' && mode === 'gate') {
      const i = Math.max(0, enemies.indexOf(u));
      return GATE_SPOTS[i % GATE_SPOTS.length]!;
    }
    if (u.side === 'enemy' && mode === 'boss') return BOSS_SPOT;
    return logicalCellCenter(u.cell, u.side);
  }

  /** Địch được vẽ theo chế độ: Cổng hai ba con đầu, boss một con (cờ boss hay con đầu), còn lại đủ cả. */
  private shownEnemies(list: readonly PreviewUnit[]): PreviewUnit[] {
    const mode = this.opts.mode;
    if (mode === 'gate') {
      // Màn Xếp trận không biết sóng của Cổng (sinh lúc vào trận): không truyền địch thì lấy quái trong bể sóng của gate.json.
      if (!list.length) list = gateData.waves.pool.slice(0, GATE_SPOTS.length).map((heroId, i) => ({ uid: `gate#${i}`, heroId, side: 'enemy' as const, cell: i }));
      const seen = new Set<string>(), out: PreviewUnit[] = [];
      for (const u of list) { if (out.length >= GATE_SPOTS.length) break; if (!seen.has(u.heroId)) { seen.add(u.heroId); out.push(u); } }
      return out;
    }
    if (mode === 'boss') { const b = list.find(u => u.boss) ?? list[0]; return b ? [b] : []; }
    return [...list];
  }

  setUnits(list: readonly PreviewUnit[]) {
    if (this.dead) return;
    const enemies = this.shownEnemies(list.filter(u => u.side === 'enemy'));
    const shown = [...list.filter(u => u.side === 'ally'), ...enemies];
    const keep = new Set<string>();
    const instant = this.first;
    this.first = false;
    for (const u of shown) {
      keep.add(u.uid);
      const to = this.spot(u, enemies);
      const look = `${u.side}|${u.heroId}|${u.skin ?? ''}|${u.hidden ? 1 : 0}|${u.boss ? 1 : 0}|${this.opts.mode ?? ''}`;
      const old = this.byUid.get(u.uid);
      if (old && old.look === look) {
        old.u = u;
        old.glow?.setLook(this.glowLook(u) ?? GLOW_NONE);
        if (!old.glow && old.puppet && this.glowLook(u)) this.addGlow(old);
        if (old.to.x !== to.x || old.to.y !== to.y) this.moveTo(old, to);
        continue;
      }
      if (old) this.remove(old, true);
      this.byUid.set(u.uid, this.add(u, look, to, instant || !!old));
    }
    for (const [uid, pu] of this.byUid) if (!keep.has(uid)) { this.byUid.delete(uid); this.remove(pu, false); }
    this.syncMist();
  }

  private add(u: PreviewUnit, look: string, to: { x: number; y: number }, instant: boolean): PUnit {
    const root = new Container();
    const body = new Container();
    const shadow = new Sprite(tex().shadow);
    shadow.anchor.set(0.5);
    root.addChild(shadow, body);
    root.position.set(to.x, to.y);
    root.zIndex = to.y;
    const enemy = u.side === 'enemy';
    const gate = enemy && this.opts.mode === 'gate';
    const big = enemy && this.opts.mode === 'boss';
    const alpha = u.hidden ? PREVIEW.hidden.alpha : gate ? PREVIEW.gate.alpha : enemy ? PREVIEW.enemy.alpha : 1;
    shadow.scale.set(big ? 2 : (u.boss ? 1.3 : 0.95) * PREVIEW.unitK);
    shadow.alpha = enemy ? 0.6 : 1;
    const pu: PUnit = {
      u, look, root, body, shadow, puppet: null, x: to.x, y: to.y, from: null, to: { ...to },
      slide: null, pop: null, leave: null, pulse: null, shake: null, alpha, k: 1, dead: false, glow: null
    };
    this.units.addChild(root);
    const art = u.skin ? skinArtId(u.heroId, u.skin) : u.heroId;
    const ready = hasArt(u.heroId) && (art === u.heroId || hasArt(art));
    const build = () => {
      if (pu.dead || this.dead) return;
      this.buildPuppet(pu, art, gate, big);
      if (instant || this.reduced) {
        // Lần đồng bộ đầu (mở màn hình) và giảm chuyển động: hiện ngay, không nảy.
        pu.pop = this.reduced && !instant ? { t: 0, dur: PREVIEW.leave } : null;
      } else {
        pu.pop = { t: 0, dur: PREVIEW.pop.dur };
        if (!enemy) this.puff(to.x, to.y);
      }
      this.apply(pu);
    };
    if (ready) build();
    else {
      // Rig chưa nạp: chờ rồi mới dựng, không hiện hình nộm rồi đổi.
      root.visible = false;
      void ensureRigs(art === u.heroId ? [u.heroId] : [u.heroId, art]).then(() => { root.visible = true; build(); });
    }
    return pu;
  }

  private buildPuppet(pu: PUnit, art: string, gate: boolean, big: boolean) {
    const u = pu.u;
    const { puppet, hasArt: real } = createPuppet(u.heroId, art === u.heroId ? undefined : art);
    const def = (this.opts.content?.sim ?? dataContent).heroes[u.heroId];
    const h = big ? HUNT_BOSS_HEIGHT : (u.boss ? BOSS_HEIGHT : HERO_HEIGHT) * PREVIEW.unitK * (gate ? PREVIEW.gate.k : 1);
    const k = h / puppet.rigHeight;
    pu.k = k;
    puppet.scale.set(u.side === 'enemy' ? -k : k, k);
    let tint = real ? 0xffffff : def ? mixTint(hex(def.tint), 0.8) : 0xffffff;
    if (u.hidden) tint = PREVIEW.hidden.tint;
    else if (u.side === 'enemy') tint = mixMul(tint, PREVIEW.enemy.tint);
    puppet.tint = tint;
    puppet.alpha = pu.alpha;
    puppet.play('idle');
    puppet.randomizePhase();
    pu.body.addChild(puppet);
    pu.puppet = puppet;
    if (this.glowLook(u)) this.addGlow(pu);
  }

  /** Bậc hào quang của đơn vị nếu có sáng: chỉ phe ta, không bóng mực. */
  private glowLook(u: PreviewUnit): GlowLook | null {
    const g = (u as PreviewGlowUnit).glow;
    return u.side === 'ally' && !u.hidden && g && hasGlow(g) ? g : null;
  }

  private addGlow(pu: PUnit) {
    const look = this.glowLook(pu.u);
    if (!look || !pu.puppet || pu.glow) return;
    const g = new HeroGlow(pu.puppet, look, { particles: this.quality() !== 'low' && !this.reduced, reduced: this.reduced, detached: true });
    this.glowUnder.addChild(g.back);
    this.glowOver.addChild(g.front);
    pu.glow = g;
  }

  private moveTo(pu: PUnit, to: { x: number; y: number }) {
    pu.to = { ...to };
    if (this.reduced || !pu.puppet) {
      pu.x = to.x; pu.y = to.y; pu.slide = null; pu.from = null;
    } else {
      pu.from = { x: pu.x, y: pu.y };
      pu.slide = { t: 0, dur: PREVIEW.slide };
    }
    // Đứng trên cùng lúc trượt (không chui dưới người đứng hàng dưới), xếp lại theo y khi tới nơi.
    pu.root.zIndex = Math.max(pu.y, to.y) + 0.5;
  }

  private remove(pu: PUnit, instant: boolean) {
    if (pu.dead) return;
    if (instant || !pu.puppet) { this.kill(pu); return; }
    pu.leave = { t: 0, dur: PREVIEW.leave };
    pu.pop = null;
    this.leaving.push(pu);
  }

  private kill(pu: PUnit) {
    pu.dead = true;
    // Con rối, bóng là sprite trên texture atlas dùng chung (rig cache), hủy cây sprite, không hủy texture.
    pu.glow?.destroy();
    pu.glow = null;
    pu.root.destroy({ children: true });
  }

  /** Bụi nhỏ dưới chân khi đặt tướng: vài đốm glow xám ngà tỏa ngang rồi tan. Pool, dựng lần đầu dùng. */
  private puff(x: number, y: number) {
    for (let i = 0; i < PREVIEW.dust; i++) {
      let d = this.dust.find(e => !e.on);
      if (!d) {
        const s = new Sprite(tex().glow);
        s.anchor.set(0.5); s.tint = 0xd8cfb8; s.visible = false;
        this.units.addChild(s);
        d = { s, t: 0, dx: 0, on: false };
        this.dust.push(d);
      }
      const dir = i % 2 ? 1 : -1;
      d.on = true; d.t = 0; d.dx = dir * (26 + (i >> 1) * 16);
      d.s.position.set(x + dir * 6, y + 4 - (i >> 1) * 3);
      d.s.zIndex = y - 1;
      d.s.visible = true;
    }
  }

  private apply(pu: PUnit) {
    let sc = 1, a = 1, bx = 0, by = 0;
    if (pu.pop) {
      const u = Math.min(1, pu.pop.t / pu.pop.dur);
      if (this.reduced) a = u;
      else { sc = PREVIEW.pop.from + (1 - PREVIEW.pop.from) * ease.outBack(u); a = Math.min(1, u * 2.5); by = -10 * Math.sin(Math.PI * u); }
    }
    if (pu.leave) {
      const u = Math.min(1, pu.leave.t / pu.leave.dur);
      a *= 1 - u; sc *= 1 - 0.12 * u; by -= 6 * u;
    }
    if (pu.pulse) {
      const u = Math.min(1, pu.pulse.t / pu.pulse.dur);
      sc *= 1 + PREVIEW.pulse.k * Math.sin(Math.PI * u);
    }
    if (pu.shake) {
      const u = Math.min(1, pu.shake.t / pu.shake.dur);
      bx = PREVIEW.shake.amp * Math.sin(u * PREVIEW.shake.dur * PREVIEW.shake.hz * Math.PI * 2) * (1 - u);
    }
    pu.root.position.set(pu.x, pu.y);
    pu.body.position.set(bx, by);
    pu.body.scale.set(sc);
    pu.body.alpha = a;
    pu.shadow.alpha = (pu.u.side === 'enemy' ? 0.6 : 1) * a;
  }

  private step(pu: PUnit, dt: number) {
    const adv = (a: Anim | null) => { if (!a) return null; a.t += dt; return a.t >= a.dur ? null : a; };
    if (pu.slide && pu.from) {
      pu.slide.t += dt;
      const u = Math.min(1, pu.slide.t / pu.slide.dur), e = ease.inOut(u);
      pu.x = pu.from.x + (pu.to.x - pu.from.x) * e;
      pu.y = pu.from.y + (pu.to.y - pu.from.y) * e - 14 * Math.sin(Math.PI * u);
      if (u >= 1) { pu.slide = null; pu.from = null; pu.x = pu.to.x; pu.y = pu.to.y; pu.root.zIndex = pu.y; }
    }
    pu.pop = adv(pu.pop);
    pu.pulse = adv(pu.pulse);
    pu.shake = adv(pu.shake);
    if (pu.leave) pu.leave.t += dt;
    pu.puppet?.update(dt);
    this.apply(pu);
    const g = pu.glow;
    if (g && pu.puppet) {
      const p = pu.puppet, b = pu.body;
      g.setParticles(this.quality() !== 'low' && !this.reduced);
      g.place(pu.root.x + b.x, pu.root.y + b.y, p.scale.x * b.scale.x, p.scale.y * b.scale.y, b.alpha * pu.root.alpha);
      g.setHidden(!pu.root.visible);
      g.update(dt);
    }
  }

  // Ô

  /** Ô phe ta có người (đang đứng hoặc đang trượt tới). */
  private taken(): Set<number> {
    const s = new Set<number>();
    for (const pu of this.byUid.values()) if (pu.u.side === 'ally') s.add(pu.u.cell);
    return s;
  }

  private syncMist() {
    const taken = this.taken();
    const room = taken.size < (this.opts.maxUnits ?? MAX_ON_FIELD);
    for (let cell = 0; cell < 9; cell++) this.mist[cell]!.visible = room && !taken.has(cell);
  }

  highlight(kind: HighlightKind, cells: readonly number[]) {
    if (this.dead) return;
    if (kind === 'none') { for (const k of KINDS) this.hlCells[k].clear(); }
    else this.hlCells[kind] = new Set(cells.filter(c => c >= 0 && c < 9));
    for (const k of KINDS) for (let c = 0; c < 9; c++) this.hl[k][c]!.visible = this.hlCells[k].has(c);
    for (let c = 0; c < 9; c++) this.hlGlow[c]!.visible = this.hlCells.target.has(c) || this.hlCells.hint.has(c);
  }

  pickCell(x: number, y: number): number | null {
    const { s } = previewScale(this.host);
    const r = PREVIEW_PICK_R * s;
    let best: number | null = null, bd = r * r;
    for (let cell = 0; cell < 9; cell++) {
      const c = this.cellCenter(cell, 'ally');
      const d = (c.x - x) ** 2 + (c.y - y) ** 2;
      if (d < bd) { bd = d; best = cell; }
    }
    return best;
  }

  cellCenter(cell: number, side: PreviewSide) {
    const { s, ox, oy } = previewScale(this.host);
    const p = logicalCellCenter(cell, side);
    return { x: ox + p.x * s, y: oy + p.y * s };
  }

  pulse(uid: string) {
    const pu = this.byUid.get(uid);
    if (!pu || this.dead) return;
    if (this.reduced) { this.flashCell(pu); return; }
    pu.pulse = { t: 0, dur: PREVIEW.pulse.dur };
  }

  /** Giảm chuyển động: thay cú nảy bằng vòng sáng chớp ở chân (ô phe ta). */
  private flashCell(pu: PUnit) {
    if (pu.u.side !== 'ally') return;
    this.shakeCell = { cell: pu.u.cell, t: 0 };
    this.shakeRing.tint = TEXT.ngoc;
  }

  shake(cell: number) {
    if (this.dead || cell < 0 || cell > 8) return;
    this.shakeCell = { cell, t: 0 };
    this.shakeRing.tint = TEXT.son;
    if (this.reduced) return;
    for (const pu of this.byUid.values()) if (pu.u.side === 'ally' && pu.u.cell === cell) pu.shake = { t: 0, dur: PREVIEW.shake.dur };
  }

  resize() {
    if (this.dead) return;
    this.app.resize();
    this.layout();
  }

  // Khung

  private tick = (ticker: Ticker) => {
    if (this.dead) return;
    const dt = Math.min(0.1, ticker.deltaMS / 1000);
    this.t += dt;
    this.stage?.update(dt, this.cam, this.cam);
    for (const pu of this.byUid.values()) this.step(pu, dt);
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const pu = this.leaving[i]!;
      this.step(pu, dt);
      if (pu.leave && pu.leave.t >= pu.leave.dur) { this.leaving.splice(i, 1); this.kill(pu); }
    }
    for (const d of this.dust) {
      if (!d.on) continue;
      d.t += dt;
      const u = d.t / 0.36;
      if (u >= 1) { d.on = false; d.s.visible = false; continue; }
      d.s.x += d.dx * dt / 0.36;
      d.s.scale.set(0.28 + 0.4 * ease.outCubic(u), 0.16 + 0.22 * ease.outCubic(u));
      d.s.alpha = 0.55 * (1 - u);
    }
    // Vòng sương ô trống nhấp 3 giây; gợi ý thở nhanh hơn. Giảm chuyển động: đứng yên ở mức giữa.
    const breathe = (period: number, lo: number, hi: number) =>
      this.reduced ? (lo + hi) / 2 : lo + (hi - lo) * (0.5 - 0.5 * Math.cos((this.t / period) * Math.PI * 2));
    const ma = breathe(PREVIEW.mist.period, PREVIEW.mist.lo, PREVIEW.mist.hi);
    for (const m of this.mist) if (m.visible) m.alpha = ma;
    const ha = breathe(PREVIEW.hint.period, PREVIEW.hint.lo, PREVIEW.hint.hi);
    for (let c = 0; c < 9; c++) {
      const s = this.hl.hint[c]!;
      if (s.visible) s.alpha = ha;
      const g = this.hlGlow[c]!;
      if (g.visible) g.alpha = this.hlCells.target.has(c) ? 0.3 : ha * 0.22;
    }
    const sk = this.shakeCell;
    if (sk) {
      sk.t += dt;
      const S = PREVIEW.shake, total = S.dur + S.hold;
      if (sk.t >= total) { this.shakeCell = null; this.shakeRing.visible = false; }
      else {
        const p = logicalCellCenter(sk.cell, 'ally');
        const u = Math.min(1, sk.t / S.dur);
        const dx = this.reduced ? 0 : S.amp * Math.sin(sk.t * S.hz * Math.PI * 2) * (1 - u);
        this.shakeRing.visible = true;
        this.shakeRing.position.set(p.x + dx, p.y);
        this.shakeRing.alpha = sk.t < S.dur ? 1 : 1 - (sk.t - S.dur) / S.hold;
      }
    }
  };

  /** Đo, trang thử: số đơn vị, số đang tan, số hạt sân sống. */
  stats() {
    return { units: this.byUid.size, leaving: this.leaving.length, particles: this.stage?.particles ?? 0, dust: this.dust.length };
  }

  /** Trang thử: các lớp để đếm draw call khi ẩn từng lớp. */
  labLayers() {
    return { bg: this.bg, back: this.stage?.back ?? null, veil: this.stage?.veil ?? null, front: this.stage?.front ?? null, cells: this.cells, units: this.units, glowUnder: this.glowUnder, glowOver: this.glowOver };
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    this.release();
    this.app.ticker.remove(this.tick);
    this.app.renderer.off('resize', this.layout);
    this.stage?.destroy();
    this.stage = null;
    for (const pu of [...this.byUid.values(), ...this.leaving]) { pu.dead = true; pu.glow?.destroy(); pu.glow = null; }
    this.byUid.clear();
    this.leaving = [];
    this.dust = [];
    // Ảnh nền (cache host.ts), atlas rig, texture vòng ô, bóng, glow đều dùng chung: chỉ hủy cây hiển thị.
    this.root.destroy({ children: true });
    const app = this.app;
    if (app.canvas.parentElement === this.host) app.canvas.remove();
    if (app.resizeTo === this.host) app.resizeTo = window;
  }
}

/** Nhân hai màu (tô xám nhẹ lên tint gốc của con rối). */
function mixMul(a: number, b: number) {
  const ch = (s: number) => Math.round((((a >> s) & 255) * ((b >> s) & 255)) / 255);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
