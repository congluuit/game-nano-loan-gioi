// Lớp hình của một màn rút chốt: đọc PinGame mỗi khung và vẽ lại. Tường vẽ một lần, hạt nằm trong ParticleContainer
// (một draw call cho mọi hạt, một cho lớp sáng dung nham), nhân vật là con rối của trận hoặc Graphics.
import { Container, FillGradient, Graphics, Particle, ParticleContainer } from 'pixi.js';
import type { Texture } from 'pixi.js';
import type { Puppet } from '../battle/puppet/Puppet';
import { ART_R, ChotRut, drawAdHand, drawBoulder } from './art';
import type { FrameName } from './art';
import { VIEW_W } from './game';
import type { PinGame, PinState } from './game';
import { KIND, KIND_NAMES, R } from './physics';
import type { Actor } from './physics';

const INK = 0x14101c;
/** Bán kính hiển thị theo loại hạt: chất lỏng vẽ to hơn bán kính va chạm để các hạt dính vào nhau thành khối. */
const SHOW_R = [R + 0.6, R + 1.2, R + 3.2, R + 3.2, R + 0.8, R + 0.4];
const FX_MAX = 160;
const HERO_H = 92;

interface Fx { p: Particle; vx: number; vy: number; life: number; max: number; grow: number; fade: boolean; gravity: number; tx?: number; ty?: number }

export class LevelView extends Container {
  private parts: Particle[] = [];
  private glows: Particle[] = [];
  private partLayer: ParticleContainer;
  private glowLayer: ParticleContainer;
  private fxLayer: ParticleContainer;
  private fxAddLayer: ParticleContainer;
  private fx: Fx[] = [];
  private pinViews: Container[] = [];
  private pinGlow: Graphics[] = [];
  private monsterViews: ChotRut[] = [];
  private boulderViews: Graphics[] = [];
  private heroRoot = new Container();
  readonly hand = drawAdHand();
  private shownKind: Uint8Array;
  private t = 0;
  private heroDeadShown = false;
  hintPin: string | null = null;

  constructor(readonly game: PinGame, private tex: Record<FrameName, Texture>, private puppet: Puppet | null) {
    super();
    this.addChild(this.drawBoard());

    this.glowLayer = new ParticleContainer({ dynamicProperties: { position: true, color: true } });
    this.glowLayer.blendMode = 'add';
    this.partLayer = new ParticleContainer({ dynamicProperties: { position: true, uvs: true, vertex: true, color: true } });
    this.fxLayer = new ParticleContainer({ dynamicProperties: { position: true, vertex: true, color: true, rotation: true, uvs: true } });
    this.fxAddLayer = new ParticleContainer({ dynamicProperties: { position: true, vertex: true, color: true, rotation: true } });
    this.fxAddLayer.blendMode = 'add';

    const w = game.world;
    this.shownKind = new Uint8Array(w.n);
    for (let i = 0; i < w.n; i++) {
      const k = w.kind[i]!;
      const s = SHOW_R[k]! / ART_R / 2;
      const p = new Particle({ texture: tex[KIND_NAMES[k]!], x: w.x[i]!, y: w.y[i]!, anchorX: 0.5, anchorY: 0.5, scaleX: s, scaleY: s });
      this.parts.push(p);
      this.partLayer.addParticle(p);
      this.shownKind[i] = k;
      const gl = new Particle({ texture: tex.glow, x: w.x[i]!, y: w.y[i]!, anchorX: 0.5, anchorY: 0.5, scaleX: 1.6, scaleY: 1.6, tint: 0xff6a1a, alpha: k === KIND.lava ? 0.55 : 0 });
      this.glows.push(gl);
      this.glowLayer.addParticle(gl);
    }

    // Thứ tự lớp: nền, hạt, nhân vật, chốt, tường viền, hiệu ứng. Nhân vật nằm trên hạt để không bị vàng, nước che mất.
    this.addChild(this.glowLayer, this.partLayer);
    this.heroRoot.position.set(game.hero.x, footY(game.hero));
    if (puppet) {
      const s = HERO_H / puppet.rigHeight;
      puppet.scale.set(s * (game.level.hero.x > VIEW_W / 2 ? -1 : 1), s);
      this.heroRoot.addChild(puppet);
    } else this.heroRoot.addChild(drawFallbackHero());
    this.addChild(this.heroRoot);
    for (const m of game.monsters) {
      const v = new ChotRut();
      v.position.set(m.x, footY(m));
      this.monsterViews.push(v);
      this.addChild(v);
    }
    for (const b of game.boulders) {
      const v = drawBoulder(b.r);
      v.position.set(b.x, b.y);
      this.boulderViews.push(v);
      this.addChild(v);
    }
    for (const p of game.pins) {
      const glow = new Graphics();
      const v = drawPin(p);
      v.addChildAt(glow, 0);
      this.pinGlow.push(glow);
      this.pinViews.push(v);
      this.addChild(v);
    }
    this.addChild(this.drawWalls(), this.fxLayer, this.fxAddLayer);
    this.hand.visible = false;
    this.addChild(this.hand);
  }

  /** Nền trong khung chơi và lưới mờ. Nền toàn màn nằm ở index.ts. */
  private drawBoard() {
    const g = new Graphics();
    const frame = this.game.level.walls[0]!;
    const grad = new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, colorStops: [{ offset: 0, color: 0x1a1640 }, { offset: 1, color: 0x0f1a33 }], textureSpace: 'local' });
    g.poly(frame).fill(grad);
    for (let x = 45; x < VIEW_W; x += 30) g.moveTo(x, 150).lineTo(x, 775);
    g.stroke({ color: 0x2b3566, width: 1, alpha: 0.35 });
    const [rx, ry, rw, rh] = this.game.level.hero.room;
    // Phòng của tướng có ánh sáng ấm dưới sàn để người chơi biết vàng cần rơi về đâu.
    g.rect(rx + 4, ry + rh - 26, rw - 8, 22).fill({ color: 0xffc83a, alpha: 0.08 });
    return g;
  }

  private drawWalls() {
    const g = new Graphics();
    for (const line of this.game.level.walls) {
      g.poly(line, false).stroke({ color: INK, width: 15, cap: 'round', join: 'round' });
    }
    for (const line of this.game.level.walls) {
      g.poly(line, false).stroke({ color: 0x3a2f78, width: 8, cap: 'round', join: 'round' });
    }
    for (const line of this.game.level.walls) {
      g.poly(line, false).stroke({ color: 0x8b6bff, width: 2, cap: 'round', join: 'round', alpha: 0.9 });
    }
    return g;
  }

  /** Chốt gần điểm chạm nhất trong tầm ngón tay (tay cầm hoặc thân chốt). */
  pinAt(x: number, y: number): PinState | null {
    let best: PinState | null = null, bestD = 30;
    for (const p of this.game.pins) {
      if (p.mode === 'out' || p.mode === 'auto') continue;
      const ox = p.seg.ox, oy = p.seg.oy;
      const dh = Math.hypot(x - (p.ax + ox), y - (p.ay + oy)) - 10;
      const ds = distSeg(x, y, p.ax + ox, p.ay + oy, p.bx + ox, p.by + oy) + 6;
      const d = Math.min(dh, ds);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  handlePos(p: PinState) {
    return { x: p.ax + p.seg.ox, y: p.ay + p.seg.oy };
  }

  heroHead() {
    const h = this.game.hero;
    return { x: h.x, y: footY(h) - HERO_H - 4 };
  }

  update(dt: number) {
    this.t += dt;
    const g = this.game, w = g.world;
    for (let i = 0; i < w.n; i++) {
      const p = this.parts[i]!, gl = this.glows[i]!;
      if (!w.alive[i]) {
        if (p.alpha !== 0) { p.alpha = 0; gl.alpha = 0; }
        continue;
      }
      const k = w.kind[i]!;
      if (k !== this.shownKind[i]) {
        this.shownKind[i] = k;
        p.texture = this.tex[KIND_NAMES[k]!];
        const s = SHOW_R[k]! / ART_R / 2;
        p.scaleX = p.scaleY = s;
        gl.alpha = k === KIND.lava ? 0.55 : 0;
      }
      p.x = w.x[i]!; p.y = w.y[i]!;
      if (k === KIND.lava) { gl.x = p.x; gl.y = p.y; }
    }

    g.pins.forEach((p, i) => {
      const v = this.pinViews[i]!;
      v.position.set(p.ax + p.seg.ox, p.ay + p.seg.oy);
      v.alpha = p.mode === 'out' ? Math.max(0, v.alpha - dt * 4) : 1;
      v.visible = v.alpha > 0;
      const glow = this.pinGlow[i]!;
      const hinted = this.hintPin === p.id && p.mode !== 'out' && p.mode !== 'auto';
      glow.clear();
      if (hinted) {
        const a = 0.35 + 0.3 * Math.sin(this.t * 8);
        glow.moveTo(0, 0).lineTo(p.len, 0).stroke({ color: 0x7cfff2, width: 20, cap: 'round', alpha: a * 0.6 });
        glow.circle(0, 0, 24).fill({ color: 0x7cfff2, alpha: a });
      }
    });

    for (let i = 0; i < g.monsters.length; i++) {
      const m = g.monsters[i]!, v = this.monsterViews[i]!;
      if (!v.visible) continue;
      if (m.alive) {
        v.position.set(m.x, footY(m));
        v.walking = m.walk !== 0 && m.grounded && Math.abs(m.vx) > 10;
        if (m.walk !== 0) v.scale.x = Math.sign(m.walk) * Math.abs(v.scale.x);
        v.update(dt);
      } else {
        // Chết: cháy đen hoặc bẹp rồi mờ dần.
        v.tint = 0x3a2a2a;
        v.alpha -= dt * 1.2;
        if (v.alpha <= 0) v.visible = false;
      }
    }
    for (let i = 0; i < g.boulders.length; i++) {
      const b = g.boulders[i]!, v = this.boulderViews[i]!;
      v.visible = b.solid;
      v.position.set(b.x, b.y);
      v.rotation += (b.vx * dt) / b.r;
    }

    const hero = g.hero;
    this.heroRoot.position.set(hero.x, footY(hero));
    if (this.puppet) this.puppet.update(dt);
    if (!hero.alive && !this.heroDeadShown) {
      this.heroDeadShown = true;
      if (this.puppet) this.puppet.play('die');
      if (g.reason === 'lava') this.heroRoot.tint = 0x5a3326;
      if (g.reason === 'eaten') this.heroRoot.visible = false;
    }

    this.consumeEvents();
    this.updateFx(dt);
  }

  private consumeEvents() {
    const g = this.game, w = g.world;
    for (const e of w.events) {
      if (e.t === 'steam') { this.puff(e.x, e.y, 0xd8e6ff, 2); }
      else if (e.t === 'melt') { this.puff(e.x, e.y, 0x553322, 1); this.spark(e.x, e.y, 0xff9a2e, 2); }
      else if (e.t === 'burn') { this.puff(e.x, e.y, 0x332222, 2); }
      else if (e.t === 'eat') { this.monsterViews[g.monsters.indexOf(w.actors[e.actor]!)]?.bite(); this.spark(e.x, e.y, 0xffc83a, 2); }
      else if (e.t === 'shatter') { for (let k = 0; k < 8; k++) this.chunk(e.x, e.y); }
      else if (e.t === 'kill') {
        const a = w.actors[e.actor]!;
        if (a.kind === 'monster') {
          for (let k = 0; k < 6; k++) this.puff(a.x + (Math.random() - 0.5) * 30, a.y, e.reason === 'lava' ? 0x2a2020 : 0xbfc4d8, 3);
          if (e.reason === 'crushed') { const v = this.monsterViews[g.monsters.indexOf(a)]; if (v) v.scale.y = 0.3; }
        } else if (e.reason === 'eaten') {
          const by = w.actors[e.by];
          const v = by ? this.monsterViews[g.monsters.indexOf(by)] : undefined;
          v?.bite();
        }
      }
    }
    w.events.length = 0;
    for (const e of g.events) {
      if (e.t === 'collect') {
        const head = this.heroHead();
        const f = this.spawn(this.tex[e.kind === KIND.troop ? 'troop' : 'gold'], e.x, e.y, false, 0xffffff, 0.45);
        if (f) { f.tx = head.x; f.ty = head.y + 40; f.life = f.max = 0.35; f.fade = false; }
        if (this.puppet && this.puppet.current === 'idle' && Math.random() < 0.25) this.puppet.play('eat');
      } else if (e.t === 'win') {
        this.puppet?.play('victory');
        const h = this.heroHead();
        for (let k = 0; k < 14; k++) this.spark(h.x, h.y, 0xffe27a, 1);
      }
    }
  }

  // Hiệu ứng: hạt trang trí tái dùng

  private spawn(t: Texture, x: number, y: number, add: boolean, tint: number, scale: number): Fx | null {
    if (this.fx.length >= FX_MAX) return null;
    const p = new Particle({ texture: t, x, y, anchorX: 0.5, anchorY: 0.5, scaleX: scale, scaleY: scale, tint });
    (add ? this.fxAddLayer : this.fxLayer).addParticle(p);
    const f: Fx = { p, vx: 0, vy: 0, life: 0.6, max: 0.6, grow: 0, fade: true, gravity: 0 };
    this.fx.push(f);
    return f;
  }

  private puff(x: number, y: number, tint: number, n: number) {
    for (let k = 0; k < n; k++) {
      const f = this.spawn(this.tex.puff, x, y, false, tint, 0.35);
      if (!f) return;
      f.vx = (Math.random() - 0.5) * 40; f.vy = -40 - Math.random() * 50; f.grow = 0.9; f.life = f.max = 0.7;
    }
  }

  private spark(x: number, y: number, tint: number, n: number) {
    for (let k = 0; k < n; k++) {
      const f = this.spawn(this.tex.spark, x, y, true, tint, 0.3);
      if (!f) return;
      const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 140;
      f.vx = Math.cos(a) * sp; f.vy = Math.sin(a) * sp - 60; f.gravity = 300; f.life = f.max = 0.5;
    }
  }

  private chunk(x: number, y: number) {
    const f = this.spawn(this.tex.chunk, x, y, false, 0xffffff, 0.45);
    if (!f) return;
    f.vx = (Math.random() - 0.5) * 260; f.vy = -120 - Math.random() * 160; f.gravity = 900; f.life = f.max = 0.8;
  }

  private updateFx(dt: number) {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i]!, p = f.p;
      f.life -= dt;
      if (f.life <= 0) {
        const layer = p.texture === this.tex.spark ? this.fxAddLayer : this.fxLayer;
        layer.removeParticle(p);
        this.fx[i] = this.fx[this.fx.length - 1]!;
        this.fx.pop();
        continue;
      }
      const u = 1 - f.life / f.max;
      if (f.tx !== undefined && f.ty !== undefined) {
        // Vàng bay về tướng theo đường cong ngắn.
        p.x += (f.tx - p.x) * Math.min(1, dt * 12);
        p.y += (f.ty - p.y) * Math.min(1, dt * 12) - 60 * dt * (1 - u);
      } else {
        f.vy += f.gravity * dt;
        p.x += f.vx * dt; p.y += f.vy * dt;
      }
      if (f.grow) p.scaleX = p.scaleY = p.scaleX + f.grow * dt;
      p.rotation += dt * 3;
      if (f.fade) p.alpha = 1 - u;
    }
  }

  showHand(x: number, y: number, press: boolean) {
    this.hand.visible = true;
    this.hand.position.set(x, y);
    this.hand.scale.set(press ? 0.9 : 1);
  }
}

function footY(a: Actor) { return a.y + a.hh + a.r; }

function distSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const ex = bx - ax, ey = by - ay, l = ex * ex + ey * ey;
  const t = l > 0 ? Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey) / l)) : 0;
  return Math.hypot(px - ax - ex * t, py - ay - ey * t);
}

/** Chốt vẽ theo trục x cục bộ từ đầu tay cầm (gốc) tới đầu kia; tay cầm là vòng tròn nằm ngoài gốc. */
function drawPin(p: PinState) {
  const c = new Container();
  c.rotation = Math.atan2(p.by - p.ay, p.bx - p.ax);
  const g = new Graphics();
  g.moveTo(10, 0).lineTo(p.len, 0).stroke({ color: INK, width: 13, cap: 'round' });
  g.moveTo(10, 0).lineTo(p.len, 0).stroke({ color: 0xd6dcec, width: 7, cap: 'round' });
  g.moveTo(12, -1.5).lineTo(p.len - 2, -1.5).stroke({ color: 0xffffff, width: 2, cap: 'round' });
  g.circle(0, 0, 12).stroke({ color: INK, width: 12 });
  g.circle(0, 0, 12).stroke({ color: 0xff4fa0, width: 6 });
  g.circle(-5, -6, 2.5).fill(0xffd6ea);
  c.addChild(g);
  return c;
}

function drawFallbackHero() {
  return new Graphics()
    .roundRect(-22, -60, 44, 60, 14).fill(0xd94b3b).stroke({ color: INK, width: 4 })
    .circle(0, -72, 26).fill(0xffd2a6).stroke({ color: INK, width: 4 });
}

