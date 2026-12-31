// Cảnh trận rút gọn (19.4b, việc 6 của 19.5): hai đội con rối đứng hai bên sàn đá trước tòa
// tháp trong sương. Lúc nghỉ thì đứng thở; khi đánh thì diễn nhịp ngắn khoảng 2 giây (mỗi bên một đòn nhẹ: vung, trúng, rung,
// số sát thương nhỏ, rồi bên thắng mừng, bên thua gục). Kết quả không do cảnh này quyết: nơi gọi chạy trận thật không vẽ
// (simulateBattle) rồi đưa kịch bản rút từ BattleLog vào play().
// API (không phụ thuộc React):
//   const stage = await mountClash(host, { bg, still })  // host: phần tử có cỡ (absolute inset 0 là đủ)
//   stage.setTeams(left, right)                    // dựng lại cả hai đội đứng nghỉ tại chỗ
//   await stage.setSide(side, units, enter)        // thay một bên: 'none' tại chỗ, 'walk' chạy vào từ mép của bên đó, 'fade' hiện mờ
//   await stage.runIn()                            // đội trái chạy từ mép trái vào chỗ
//   await stage.play(script)                       // các đòn trong script.strikes rồi chốt script.winner
//   stage.head(side, i)                            // đỉnh đầu tướng thứ i (px trong host) để đặt bóng thoại DOM
//   stage.stats() / stage.bench(n)                 // số đo khung hình (bản dev: window.__nxtClash)
//   stage.destroy()                                // gỡ cảnh, trả canvas và nhịp ticker; mọi lời hứa đang chờ được giải ngay
// Vẽ trên Application Pixi dùng chung của trận (battle/host.ts) như IdleCrew: gắn canvas vào host khi dựng, gỡ khi hủy. Canvas
// không trong suốt nên tự vẽ nền (tranh cảnh tháp public/ui/tower/stage.webp).
// Chi phí: đứng nghỉ thì ticker chung giới hạn IDLE_FPS khung mỗi giây (chỉ có con rối thở), đang diễn thì bỏ giới hạn; still
// (giảm chuyển động) thì dừng ticker, con rối đứng yên, chỉ vẽ lại khi đổi đội hay đổi cỡ. Trả lại maxFPS và ticker khi hủy.
import { Assets, BitmapText, Container, Graphics, Sprite } from 'pixi.js';
import type { Application, Texture, Ticker } from 'pixi.js';
import gsap from 'gsap';
import { content } from '@nxt/data';
import { colOf, rowOf } from '@nxt/sim';
import { FONT_FLOAT, acquireApp, getApp, tex, tickerWanted } from '../host';
import { createPuppet } from '../puppet/rigs';
import type { Puppet } from '../puppet/Puppet';
import { ANIMS } from '../puppet/anims';
import type { AnimName } from '../puppet/anims';
import { animFor, hitTypeFor, projectileFor } from '../vfx/library';
import type { ProjectileKind } from '../vfx/types';
import { BATTLE_UNIT_H, ShotLayer, burst, shoot, shotFrame } from './clashShot';
import { hex } from '../layout';
import { PAL } from '../palette';
import { playHitType, playShot } from '../../audio/battleSfx';
import { assetUrl } from '../../assets/url';
import { preloadHeroes } from '../../assets/preload';

/** Một tướng trên sân: ô theo lưới đội hình 3x3 (hàng 0 là hàng đầu), boss to hơn. */
export interface ClashUnit { heroId: string; cell: number; boss?: boolean }
/** Một đòn: bên ra đòn, chỉ số người ra đòn và người trúng trong mảng đội của từng bên, sát thương thật lấy từ trận. */
export interface ClashStrike { side: 0 | 1; actor: number; target: number; amount: number; crit?: boolean }
export interface ClashScript { strikes: ClashStrike[]; winner: 0 | 1 }

export type ClashEnter = 'none' | 'walk' | 'fade';

export interface ClashStats { fps: number; updateMs: number; frames: number }

export interface ClashHandle {
  setTeams(left: ClashUnit[], right: ClashUnit[]): void;
  setSide(side: 0 | 1, units: ClashUnit[], enter?: ClashEnter): Promise<void>;
  runIn(): Promise<void>;
  play(script: ClashScript): Promise<void>;
  head(side: 0 | 1, i: number): { x: number; y: number } | null;
  stats(): ClashStats;
  bench(n?: number): { avg: number; p95: number; frames: number };
  destroy(): void;
}

export interface ClashOpts {
  /** Tranh nền (phủ kín như cover, neo đáy), mặc định tranh cảnh tháp. */
  bg?: string;
  /** Giảm chuyển động: không chạy ticker, con rối đứng yên. */
  still?: boolean;
}

const MELEE_ROLES = new Set(['tank', 'warrior', 'assassin']);
const DEFAULT_BG = assetUrl('/ui/tower/stage.webp');
/** Hàng đầu mỗi phe cách giữa sân (theo bề ngang), khoảng cách giữa các hàng. */
const FRONT = 0.165;
const ROW_GAP = 0.088;
/** Khung mỗi giây lúc đứng nghỉ (chỉ có con rối thở). */
const IDLE_FPS = 30;
/** Tốc độ animation đòn trên sân rút gọn. */
const ATTACK_SPEED = 1.3;

interface Actor {
  puppet: Puppet;
  shadow: Graphics;
  heroId: string;
  side: 0 | 1;
  cell: number;
  boss: boolean;
  /** Chỗ đứng (px). */
  hx: number;
  hy: number;
  /** Hệ số cỡ (có dấu ở trục x theo hướng mặt). */
  s: number;
  melee: boolean;
  anim: AnimName;
  /** Đánh xa: loại đạn, màu chiêu (như đòn thường trong trận) và mảnh v2 của đầu đạn; đánh gần là null. */
  shot: { kind: ProjectileKind; color: number; frame: string | null } | null;
  dead: boolean;
}

function mix(a: number, b: number, t: number) {
  const ch = (sh: number) => Math.round(((a >> sh) & 255) * (1 - t) + ((b >> sh) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Đòn thường của tướng: animation như trận (animFor) và đánh gần hay xa (như isMelee của sim). */
function attackOf(heroId: string): { anim: AnimName; melee: boolean; shot: Actor['shot'] } {
  const def = content.heroes[heroId];
  if (!def) return { anim: 'slash', melee: true, shot: null };
  const melee = (def.range ?? (MELEE_ROLES.has(def.role) ? 'melee' : 'ranged')) === 'melee';
  const anim = animFor(def.basic, melee);
  if (melee) return { anim, melee, shot: null };
  const spec = projectileFor(def.basic, anim);
  return { anim, melee, shot: { kind: spec.kind, color: hex(def.basic.color), frame: shotFrame(spec.kind, spec.tex) } };
}

export async function mountClash(host: HTMLElement, opts: ClashOpts = {}): Promise<ClashHandle> {
  const [app, bgTex] = await Promise.all([getApp(), Assets.load<Texture>(opts.bg ?? DEFAULT_BG).catch(() => null)]);
  const stage = new Clash(app, host, bgTex, !!opts.still);
  if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __nxtClash: ClashHandle }).__nxtClash = stage;
  return stage;
}

class Clash implements ClashHandle {
  private scene = new Container();
  private bg = new Graphics();
  private bgSprite: Sprite | null = null;
  private floor = new Graphics();
  private grounds: [Graphics, Graphics] = [new Graphics(), new Graphics()];
  private field = new Container();
  private fx = new Container();
  /** Đầu đạn v2 của tướng đánh xa (VfxBatch), nằm dưới lớp chớp, nổ, số. */
  private shots = new ShotLayer();
  private teams: [Actor[], Actor[]] = [[], []];
  private w = 0;
  private h = 0;
  private dead = false;
  /** Lời hứa đang chờ (runIn, play): hủy sân thì giải hết để nơi gọi không treo. */
  private pending = new Set<() => void>();
  private tweens: gsap.core.Timeline[] = [];
  /** maxFPS của ticker chung trước khi cảnh này giới hạn, trả lại khi hủy. */
  private prevMaxFps: number;
  private wasStarted: boolean;
  /** Nhả app chung (host.ts acquireApp) khi hủy. */
  private release: () => void;
  private busy = 0;
  private sideSeq: [number, number] = [0, 0];
  private frameTimes: number[] = [];
  private frames = 0;
  private born = performance.now();

  constructor(private app: Application, private host: HTMLElement, bgTex: Texture | null, private still: boolean) {
    if (bgTex) {
      this.bgSprite = new Sprite(bgTex);
      this.bgSprite.anchor.set(0.5, 1);
    }
    this.scene.addChild(this.bg);
    if (this.bgSprite) this.scene.addChild(this.bgSprite);
    this.scene.addChild(this.floor, this.grounds[0], this.grounds[1], this.field, this.shots.view, this.fx);
    app.stage.addChild(this.scene);
    host.appendChild(app.canvas);
    app.canvas.style.display = '';
    app.resizeTo = host;
    this.prevMaxFps = app.ticker.maxFPS;
    // Ý muốn chạy (không phải ticker.started: ticker chung còn dừng khi chưa ai giữ), để trả lại đúng khi hủy.
    this.wasStarted = tickerWanted(app);
    this.release = acquireApp();
    app.resize();
    this.layout();
    app.renderer.on('resize', this.layout);
    app.ticker.add(this.tick);
    if (still) { app.ticker.stop(); this.redraw(); } else this.pace();
  }

  // Bố cục

  private layout = () => {
    const w = (this.w = this.app.screen.width);
    const h = (this.h = this.app.screen.height);
    this.bg.clear();
    for (let i = 0; i < 10; i++) this.bg.rect(0, (h * i) / 10, w, h / 10 + 1).fill(mix(0x5d7c74, PAL.ink, i / 9));
    if (this.bgSprite) {
      // Tranh cảnh phủ kín, neo đáy để sàn đá luôn nằm dưới chân hai đội; mực mỏng ở mép trên cho chữ nổi.
      const t = this.bgSprite.texture;
      const k = Math.max(w / t.width, h / t.height);
      this.bgSprite.scale.set(k);
      this.bgSprite.position.set(w / 2, h);
      this.floor.clear();
      for (let i = 0; i < 6; i++) this.floor.rect(0, (h * 0.3 * i) / 6, w, h * 0.05 + 1).fill({ color: PAL.ink, alpha: 0.32 * (1 - i / 6) });
      for (let i = 0; i < 4; i++) this.floor.rect(0, h * (0.9 + i * 0.025), w, h * 0.025 + 1).fill({ color: PAL.ink, alpha: 0.12 + i * 0.1 });
    } else {
      // Không có tranh: sàn đá vẽ bằng khối màu.
      const fy = h * 0.62;
      this.floor.clear()
        .rect(0, fy, w, h - fy).fill({ color: PAL.panel, alpha: 0.82 })
        .rect(0, fy, w, 3).fill({ color: PAL.paper3, alpha: 0.35 });
    }
    for (const side of [0, 1] as const) {
      this.teams[side].forEach(a => { this.fit(a); this.place(a); });
      this.drawGround(side);
    }
    this.redraw();
  };

  /** Giảm chuyển động: ticker đã dừng nên vẽ tay sau mỗi lần đổi. */
  private redraw() {
    if (this.still && !this.dead) this.app.render();
  }

  /** Đứng nghỉ thì giới hạn khung, đang diễn (có timeline) thì bỏ giới hạn. */
  private pace() {
    if (this.still || this.dead) return;
    this.app.ticker.maxFPS = this.busy > 0 ? this.prevMaxFps : IDLE_FPS;
  }

  /**
   * Chỗ đứng theo ô: mỗi phe một nửa sân, hàng đầu cách giữa sân FRONT bề ngang (giữa hai phe chừa khoảng trống chừng 20 đến
   * 25% bề ngang sau khi trừ thân con rối), ba hàng lùi dần về mép, ba làn sâu theo cột lệch nhau (so le); bên phải lật gương.
   */
  private home(side: 0 | 1, cell: number): { x: number; y: number } {
    const { w, h } = this;
    const row = rowOf(cell), col = colOf(cell);
    const dir = side === 0 ? -1 : 1;
    const x = w / 2 + dir * (w * FRONT + row * w * ROW_GAP + (col - 1) * w * 0.025);
    const y = h * 0.79 + (col - 1) * h * 0.085;
    return { x, y };
  }

  private sizeOf(boss: boolean) {
    return Math.min(this.h * 0.29, this.w * 0.17) * (boss ? 1.25 : 1);
  }

  /** Bóng mực loang dưới chân cả phe (pha ngọc cho đội mình, son cho quái) để nhìn là biết hai phe. */
  private drawGround(side: 0 | 1) {
    const g = this.grounds[side];
    g.clear();
    const team = this.teams[side];
    if (team.length === 0) return;
    const xs = team.map(a => a.hx);
    const lo = Math.min(...xs), hi = Math.max(...xs);
    const cx = (lo + hi) / 2, cy = this.h * 0.8;
    const rx = (hi - lo) / 2 + this.w * 0.09, ry = this.h * 0.14;
    for (let i = 0; i < 5; i++) {
      const k = 1 - i * 0.13;
      g.ellipse(cx, cy, rx * k, ry * k).fill({ color: PAL.outline, alpha: 0.07 });
    }
    const tint = side === 0 ? PAL.ngoc : PAL.son;
    for (let i = 0; i < 3; i++) {
      const k = 0.92 - i * 0.18;
      g.ellipse(cx, cy, rx * k, ry * k).fill({ color: tint, alpha: 0.07 });
    }
  }

  /** Đặt lại chỗ đứng và cỡ theo khung hiện tại (đổi cỡ màn). */
  private fit(a: Actor) {
    const { x, y } = this.home(a.side, a.cell);
    a.hx = x;
    a.hy = y;
    const k = this.sizeOf(a.boss) / a.puppet.rigHeight;
    a.s = a.side === 0 ? k : -k;
    a.puppet.scale.set(a.s, k);
    a.shadow.scale.set(k * 1.1);
  }

  private place(a: Actor) {
    a.puppet.position.set(a.hx, a.hy);
    a.shadow.position.set(a.hx, a.hy);
  }

  // API

  setTeams(left: ClashUnit[], right: ClashUnit[]) {
    if (this.dead) return;
    for (const tl of this.tweens) tl.kill();
    this.tweens = [];
    this.killAll();
    this.shots.clear();
    this.fx.removeChildren().forEach(c => c.destroy({ children: true }));
    void this.setSide(0, left, 'none');
    void this.setSide(1, right, 'none');
  }

  async setSide(side: 0 | 1, units: ClashUnit[], enter: ClashEnter = 'none'): Promise<void> {
    if (this.dead) return;
    // Rig nạp lười: chờ rig của các tướng này rồi mới dựng; lần gọi sau đè lần gọi trước còn đang chờ.
    const token = ++this.sideSeq[side];
    await preloadHeroes(units.map(u => u.heroId));
    if (this.dead || token !== this.sideSeq[side]) return;
    for (const a of this.teams[side]) {
      gsap.killTweensOf([a.puppet, a.shadow, a.puppet.scale]);
      a.puppet.destroy({ children: true });
      a.shadow.destroy();
    }
    const team = units.map((u, i) => {
      const { puppet, hasArt } = createPuppet(u.heroId);
      const def = content.heroes[u.heroId];
      if (!hasArt && def) puppet.tint = mix(hex(def.tint), 0xffffff, 0.2);
      puppet.play('idle');
      // Lệch pha thở; đứng yên (still) thì cũng lệch để cả đội không cùng một tư thế.
      puppet.update(i * 0.37 + side * 0.2);
      const shadow = new Graphics().ellipse(0, 0, 100, 24).fill({ color: PAL.outline, alpha: 0.45 });
      const atk = attackOf(u.heroId);
      const a: Actor = {
        puppet, shadow, heroId: u.heroId, side, cell: u.cell, boss: !!u.boss, hx: 0, hy: 0, s: 1, melee: atk.melee, anim: atk.anim, shot: atk.shot, dead: false
      };
      this.fit(a);
      this.place(a);
      return a;
    });
    this.teams[side] = team;
    this.drawGround(side);
    // Sắp lớp theo chiều sâu: ai đứng thấp hơn (gần người xem) vẽ sau.
    const all = [...this.teams[0], ...this.teams[1]].sort((p, q) => p.hy - q.hy);
    for (const a of all) this.field.addChild(a.shadow);
    for (const a of all) this.field.addChild(a.puppet);
    if (this.still || enter === 'none' || team.length === 0) { this.redraw(); return; }
    const tl = gsap.timeline();
    if (enter === 'fade') {
      for (const a of team) {
        a.puppet.alpha = 0;
        a.shadow.alpha = 0;
        a.puppet.y = a.hy - 14;
        tl.to(a.puppet, { alpha: 1, y: a.hy, duration: 0.35, ease: 'power2.out' }, 0);
        tl.to(a.shadow, { alpha: 1, duration: 0.35 }, 0);
      }
    } else {
      // Chạy vào từ mép của bên mình, hàng đầu tới trước.
      const dir = side === 0 ? -1 : 1;
      team.forEach((a, i) => {
        const from = a.hx + dir * this.w * 0.62;
        a.puppet.x = from;
        a.shadow.x = from;
        a.puppet.setBase('run');
        tl.to([a.puppet, a.shadow], { x: a.hx, duration: 0.45, ease: 'power1.out', onComplete: () => a.puppet.setBase('idle') }, (i % 3) * 0.05);
      });
    }
    return this.track(tl);
  }

  runIn(): Promise<void> {
    if (this.dead) return Promise.resolve();
    const units = this.teams[0].map(a => ({ heroId: a.heroId, cell: a.cell, boss: a.boss }));
    return this.setSide(0, units, 'walk');
  }

  play(script: ClashScript): Promise<void> {
    if (this.dead || this.still) return Promise.resolve();
    const tl = gsap.timeline();
    let t = 0.05;
    for (const st of script.strikes) {
      const actor = this.teams[st.side][st.actor];
      const target = this.teams[st.side === 0 ? 1 : 0][st.target];
      if (!actor || !target) continue;
      t = this.strike(tl, t, actor, target, st) + 0.04;
    }
    // Chốt: bên thắng mừng, bên thua gục và mờ đi.
    tl.call(() => {
      const win = this.teams[script.winner];
      const lose = this.teams[script.winner === 0 ? 1 : 0];
      win.forEach((a, i) => gsap.delayedCall(i * 0.04, () => { if (!a.dead && !a.puppet.destroyed) a.puppet.play('victory'); }));
      lose.forEach((a, i) => {
        a.dead = true;
        gsap.delayedCall(i * 0.05, () => {
          if (a.puppet.destroyed) return;
          a.puppet.play('die');
          gsap.to([a.puppet, a.shadow], { alpha: 0.25, duration: 0.5, delay: 0.25 });
        });
      });
    }, undefined, t + 0.05);
    tl.to({}, { duration: 0.55 }, t + 0.05);
    return this.track(tl);
  }

  head(side: 0 | 1, i: number) {
    const a = this.teams[side][i];
    if (!a) return null;
    return { x: a.puppet.x, y: a.puppet.y - a.puppet.rigHeight * Math.abs(a.s) * 1.02 };
  }

  stats(): ClashStats {
    const ft = this.frameTimes;
    const secs = (performance.now() - this.born) / 1000;
    return {
      fps: secs > 0 ? Math.round((this.frames / secs) * 10) / 10 : 0,
      updateMs: ft.length ? Math.round((ft.reduce((s, v) => s + v, 0) / ft.length) * 100) / 100 : 0,
      frames: this.frames
    };
  }

  /** Đo đồng bộ n khung (cập nhật con rối, vẽ, chờ GPU xong bằng gl.finish): thời gian mỗi khung tính bằng ms. */
  bench(n = 60) {
    const times: number[] = [];
    const gl = (this.app.renderer as unknown as { gl?: WebGLRenderingContext }).gl;
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      for (const side of this.teams) for (const a of side) a.puppet.update(1 / 60);
      this.app.render();
      gl?.finish();
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const avg = times.reduce((s, v) => s + v, 0) / n;
    return { avg: Math.round(avg * 100) / 100, p95: Math.round(times[Math.floor(n * 0.95)]! * 100) / 100, frames: n };
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    for (const tl of this.tweens) tl.kill();
    for (const r of this.pending) r();
    this.pending.clear();
    const app = this.app;
    app.ticker.maxFPS = this.prevMaxFps;
    if (this.still && this.wasStarted) app.ticker.start();
    this.release();
    app.ticker.remove(this.tick);
    app.renderer.off('resize', this.layout);
    this.killAll();
    gsap.killTweensOf(this.scene);
    app.stage.removeChild(this.scene);
    this.shots.destroy();
    this.scene.destroy({ children: true });
    if (app.canvas.parentElement === this.host) app.canvas.remove();
    if (app.resizeTo === this.host) app.resizeTo = window;
  }

  // Nội bộ

  /** Dừng mọi tween đang chạy trên con rối, bóng, vệt chém, số bay (trước khi hủy chúng). */
  private killAll() {
    for (const side of this.teams) for (const a of side) gsap.killTweensOf([a.puppet, a.shadow, a.puppet.scale]);
    for (const c of this.fx.children) gsap.killTweensOf([c, c.scale]);
  }

  private track(tl: gsap.core.Timeline): Promise<void> {
    this.tweens.push(tl);
    this.busy++;
    this.pace();
    return new Promise(resolve => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        this.pending.delete(done);
        this.tweens = this.tweens.filter(x => x !== tl);
        // Chờ thêm chút cho anim mừng, gục chạy hết rồi mới hạ khung.
        gsap.delayedCall(0.8, () => { this.busy = Math.max(0, this.busy - 1); this.pace(); });
        resolve();
      };
      this.pending.add(done);
      tl.eventCallback('onComplete', done);
      // setTeams giết timeline cũ: không có onComplete nên tự giải theo onInterrupt.
      tl.eventCallback('onInterrupt', done);
    });
  }

  /** Thêm một đòn vào timeline từ mốc t; trả mốc đòn diễn xong. */
  private strike(tl: gsap.core.Timeline, t: number, actor: Actor, target: Actor, st: ClashStrike): number {
    const anim = ANIMS[actor.anim];
    // Đòn diễn nhanh hơn trận thường (ATTACK_SPEED) cho nhịp rút gọn.
    const hitAt = Math.min(0.45, anim.hit ?? 0.3) / ATTACK_SPEED;
    // Đánh gần thì lướt về phía mục tiêu một đoạn rồi lùi về; đánh xa đứng tại chỗ.
    // Hai phe đứng xa nên đòn gần chạy hẳn vào giữa sân, dừng trước mục tiêu một thân người, đánh xong về chỗ.
    const toward = Math.sign(target.hx - actor.hx);
    const reach = actor.melee ? target.hx - actor.hx - toward * this.w * 0.1 : 0;
    const dash = Math.max(0.16, hitAt * 0.75);
    tl.call(() => actor.puppet.play(actor.anim, ATTACK_SPEED), undefined, t);
    if (reach) {
      tl.to([actor.puppet, actor.shadow], { x: actor.hx + reach, duration: dash, ease: 'power2.out' }, t);
      tl.to([actor.puppet, actor.shadow], { x: actor.hx, duration: 0.22, ease: 'power1.inOut' }, t + hitAt + 0.12);
    }
    // Đánh xa: đạn bay từ mũi vũ khí ở khung chạm của động tác, tới nơi mới tính trúng.
    const flight = actor.shot ? Math.min(0.28, Math.max(0.16, Math.abs(target.hx - actor.hx) / (this.w * 1.5))) : 0;
    if (actor.shot) tl.call(() => this.fire(actor, target, flight), undefined, t + hitAt);
    tl.call(() => this.impact(actor, target, st), undefined, t + hitAt + flight);
    return t + hitAt + flight + 0.3;
  }

  /** Ngực mục tiêu (giữa đỉnh đầu và chân), chỗ đạn nhắm và chỗ vệt trúng. */
  private chest(a: Actor) {
    const top = a.puppet.y - a.puppet.rigHeight * Math.abs(a.s) * 1.02;
    return { x: a.puppet.x, y: (top + a.puppet.y) / 2 };
  }

  /** Tỉ lệ cỡ đạn so với trận theo chiều cao con rối của người bắn. */
  private shotScale(a: Actor) {
    return this.sizeOf(a.boss) / BATTLE_UNIT_H;
  }

  private fire(actor: Actor, target: Actor, dur: number) {
    if (this.dead || !actor.shot || actor.puppet.destroyed) return;
    const p = actor.puppet;
    let from: { x: number; y: number };
    if (p.hasWeapon) {
      const o = p.launchPoint({ x: 0, y: 0 });
      from = { x: p.x + p.scale.x * o.x, y: p.y + p.scale.y * o.y };
    } else {
      // Không có vũ khí: bàn tay trước ngực.
      const hgt = p.rigHeight * Math.abs(actor.s);
      from = { x: p.x + Math.sign(actor.s) * hgt * 0.3, y: p.y - hgt * 0.55 };
    }
    const to = () => (target.puppet.destroyed ? { x: target.hx, y: target.hy } : this.chest(target));
    void shoot(this.fx, this.shots, { kind: actor.shot.kind, color: actor.shot.color, frame: actor.shot.frame, k: this.shotScale(actor), from, to, dur });
    playShot(actor.shot.kind, { gain: 0.45, pan: actor.side === 0 ? -0.2 : 0.2 });
  }

  private impact(actor: Actor, target: Actor, st: ClashStrike) {
    // Đội vừa bị thay giữa nhịp (setSide): con rối cũ đã hủy, tween lên nó sẽ ném lỗi trong vòng render của GSAP.
    if (this.dead || target.puppet.destroyed) return;
    const p = target.puppet;
    p.play('hit');
    p.setFlash(1);
    const flash = { v: 1 };
    gsap.to(flash, { v: 0, duration: 0.18, onUpdate: () => { if (!p.destroyed) p.setFlash(flash.v); } });
    // Rung: mục tiêu giật ngang, cả sân rung nhẹ.
    gsap.fromTo(p, { x: target.hx + (actor.side === 0 ? 7 : -7) }, { x: target.hx, duration: 0.25, ease: 'elastic.out(1.2, 0.4)' });
    gsap.fromTo(this.scene, { x: actor.side === 0 ? 3 : -3, y: 2 }, { x: 0, y: 0, duration: 0.2, ease: 'power2.out' });
    const head = this.head(target.side, this.teams[target.side].indexOf(target));
    const cy = head ? (head.y + target.hy) / 2 : target.hy - 40;
    if (actor.shot) {
      // Đánh xa: nổ nhỏ theo màu chiêu ở chỗ đạn chạm.
      burst(this.fx, target.hx, cy, actor.side === 0 ? 0 : Math.PI, actor.shot.color, this.shotScale(actor));
    } else this.slashAt(actor, target, cy);
    // Số sát thương: số thật của đòn, cỡ nhỏ, nổi lên rồi mờ.
    this.number(actor, target, head, st);
    const def = content.heroes[actor.heroId];
    if (def) playHitType(hitTypeFor(def.basic, actor.anim, !actor.melee), { gain: 0.55, pan: actor.side === 0 ? 0.3 : -0.3 });
  }

  /** Vệt chém tại chỗ trúng (đòn gần). */
  private slashAt(actor: Actor, target: Actor, cy: number) {
    const slash = new Sprite(tex().slash);
    slash.anchor.set(0.5);
    slash.tint = actor.side === 0 ? PAL.paper : PAL.son;
    slash.position.set(target.hx, cy);
    slash.rotation = actor.side === 0 ? -0.5 : 0.5 + Math.PI;
    slash.scale.set(0.35);
    slash.blendMode = 'add';
    this.fx.addChild(slash);
    gsap.to(slash.scale, { x: 0.6, y: 0.5, duration: 0.18 });
    gsap.to(slash, { alpha: 0, duration: 0.22, delay: 0.06, onComplete: () => slash.destroy() });
  }

  private number(actor: Actor, target: Actor, head: { x: number; y: number } | null, st: ClashStrike) {
    const num = new BitmapText({ text: String(Math.max(1, Math.round(st.amount))), style: { fontFamily: FONT_FLOAT, fontSize: st.crit ? 30 : 24 } });
    num.anchor.set(0.5, 1);
    num.tint = actor.side === 0 ? PAL.cream : 0xf0a08e;
    num.position.set(target.hx, (head?.y ?? target.hy - 60) + 4);
    num.scale.set(0.5);
    this.fx.addChild(num);
    gsap.to(num.scale, { x: 1, y: 1, duration: 0.16, ease: 'back.out(2)' });
    gsap.to(num, { y: num.y - 26, duration: 0.7, ease: 'power1.out' });
    gsap.to(num, { alpha: 0, duration: 0.25, delay: 0.5, onComplete: () => num.destroy() });
  }

  private tick = (t: Ticker) => {
    const t0 = performance.now();
    const dt = Math.min(0.05, t.deltaMS / 1000);
    for (const side of this.teams) for (const a of side) {
      a.puppet.update(dt);
      a.shadow.x = a.puppet.x;
    }
    this.shots.render();
    this.frames++;
    this.frameTimes.push(performance.now() - t0);
    if (this.frameTimes.length > 240) this.frameTimes.shift();
  };
}
