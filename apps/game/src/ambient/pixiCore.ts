// Lõi bộ hạt không khí bản Pixi, không đọc store. AmbientPixi.ts (cảnh Nhà) bọc lõi này với hệ số lấy
// từ settings (motionOff, qualityFactor); trận (battle/stage/Stage.ts) dùng thẳng lõi với hệ số từ battlePrefs và cờ giảm
// chuyển động của BattleView, để thư mục battle không kéo store vào các trang thử (VFX Lab, perf, clip).
// Loại hạt: bảy loại của AmbientLayer (leaves, petals, snow, fireflies, embers, rain, mist) giữ nguyên hình và nhịp; thêm
// ba loại chỉ có ở bản Pixi: 'jade' (hạt ngọc mây, đốm ngọc nhạt bay lên chậm, nhấp nháy), 'motes' (hạt sáng, đốm ngà ấm trôi
// lơ lửng), 'paper' (bụi giấy quảng cáo, mảnh giấy chữ nhật nhỏ màu giấy cũ lật xoay khi rơi). Màu giảm bão hòa theo luật art.
import { Container, Graphics, Sprite } from 'pixi.js';
import type { Renderer, Texture } from 'pixi.js';
import type { AmbientKind } from '@nxt/data';

/** Loại hạt bản Pixi: các loại của AmbientLayer và ba loại riêng. */
export type PixiKind = AmbientKind | 'jade' | 'motes' | 'paper';

export interface PixiSpec {
  kind: PixiKind;
  /** Số hạt ở hệ số 1. */
  count: number;
  /** Gió ngang, -1 đến 1 (dương thổi sang phải). */
  wind?: number;
}

export interface AmbientCoreOpts {
  particles: PixiSpec[];
  density?: number;
  /** Hệ số số hạt (chất lượng, giảm chuyển động), đọc lại mỗi lần dựng; 0 là rỗng. */
  factor: () => number;
  /** Cỡ sprite hạt (mặc định 1, theo px của khung). Trận dựng trong hệ logic 720x1280 nên phóng lên. */
  scale?: number;
  /** Trần số hạt sau khi nhân hệ số (trận: 40). */
  max?: number;
}

export interface AmbientCore {
  view: Container;
  resize(w: number, h: number): void;
  update(dt: number): void;
  set(p: PixiSpec[]): void;
  /** Dựng lại theo hệ số hiện tại (chất lượng đổi giữa chừng). */
  refresh(): void;
  count(): number;
  destroy(): void;
}

interface P {
  s: Sprite;
  kind: PixiKind;
  x: number; y: number; vx: number; vy: number;
  /** Pha lắc, tốc độ lắc, biên độ lắc (px). */
  ph: number; w: number; amp: number;
  spin: number;
  life: number; age: number;
  base: number;
  wind: number;
  /** Cỡ riêng của hạt (nhân với cỡ chung). */
  k: number;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function makeTextures(r: Renderer): Record<PixiKind, Texture[]> {
  const tex = (g: Graphics) => { const t = r.generateTexture(g); g.destroy(); return t; };
  const leaf = (c: number, w: number, h: number) => tex(new Graphics().ellipse(0, 0, w / 2, h / 2).fill(c));
  const dot = (c: number, rad: number, a = 1) => tex(new Graphics().circle(0, 0, rad * 1.8).fill({ color: c, alpha: a * 0.35 }).circle(0, 0, rad).fill({ color: c, alpha: a }));
  const soft = (c: number, rad: number) => tex(new Graphics()
    .circle(0, 0, rad * 2.6).fill({ color: c, alpha: 0.12 })
    .circle(0, 0, rad * 1.6).fill({ color: c, alpha: 0.3 })
    .circle(0, 0, rad).fill({ color: c, alpha: 0.9 }));
  const paper = (c: number, w: number, h: number) => tex(new Graphics().rect(-w / 2, -h / 2, w, h).fill(c).rect(-w / 2 + 1.5, -h / 2 + 2, w - 3, 1.2).fill({ color: 0x5a5248, alpha: 0.35 }));
  return {
    leaves: [leaf(0xc4a05e, 10, 5), leaf(0xb0604a, 10, 5), leaf(0xd2b882, 7, 4)],
    petals: [leaf(0xedc4c6, 8, 6), leaf(0xdfa9b0, 8, 6), leaf(0xf3dcdc, 6, 5)],
    snow: [dot(0xfbfcfd, 2.2, 0.95)],
    fireflies: [dot(0xeef3c4, 2, 0.95)],
    embers: [dot(0xf2c79a, 2, 0.9)],
    rain: [tex(new Graphics().rect(0, 0, 1.5, 18).fill({ color: 0xd6e2ea, alpha: 0.5 }))],
    mist: [tex(new Graphics().ellipse(0, 0, 160, 50).fill({ color: 0xf0f4f1, alpha: 0.35 }))],
    jade: [soft(0xb5d9cb, 2.2), soft(0xd3e8df, 1.8)],
    motes: [soft(0xf1e6c8, 2), soft(0xe8dcc0, 1.5)],
    paper: [paper(0xe9e1cf, 9, 6), paper(0xd9cfb8, 7, 9), paper(0xe3d2c4, 8, 5)]
  };
}

export function createAmbientCore(renderer: Renderer, opts: AmbientCoreOpts): AmbientCore {
  const view = new Container();
  view.eventMode = 'none';
  const T = makeTextures(renderer);
  let specs = opts.particles;
  const scale = opts.scale ?? 1;
  let W = 1, H = 1;
  let ps: P[] = [];

  const spawn = (p: P, wind: number, first: boolean) => {
    const k = p.kind;
    p.age = 0;
    p.k = 1;
    p.x = rnd(-0.1, 1.05) * W - wind * H * 0.3;
    switch (k) {
      case 'leaves': case 'petals':
        p.y = first ? rnd(-0.05, 0.9) * H : rnd(-0.05, 0.6) * H;
        p.life = rnd(9, 15); p.vy = (H * rnd(0.4, 0.65)) / p.life; p.vx = (wind * H * 0.35) / p.life;
        p.amp = 10 * scale; p.w = rnd(2, 2.8); p.spin = rnd(-1.5, 1.5); break;
      case 'snow':
        p.y = first ? rnd(0, 1) * H : -10;
        p.life = rnd(10, 18); p.vy = (H * 1.06) / p.life; p.vx = (wind * H * 0.5) / p.life;
        p.amp = 9 * scale; p.w = rnd(1.4, 2.2); p.spin = 0; p.k = rnd(0.55, 1.25); break;
      case 'rain':
        p.y = first ? rnd(0, 1) * H : -20;
        p.life = rnd(0.65, 0.95); p.vy = (H * 1.1) / p.life; p.vx = wind * p.vy * 0.3;
        p.amp = 0; p.w = 0; p.spin = 0; p.s.rotation = -Math.atan2(p.vx, p.vy); break;
      case 'fireflies':
        p.y = rnd(0.35, 0.92) * H; p.life = rnd(6, 12); p.vx = rnd(-8, 8) * scale; p.vy = rnd(-6, 6) * scale;
        p.amp = 20 * scale; p.w = rnd(0.4, 0.8); p.spin = 0; break;
      case 'embers':
        p.y = rnd(0.55, 1) * H; p.life = rnd(6, 10); p.vy = -(H * rnd(0.3, 0.55)) / p.life; p.vx = wind * 8 * scale;
        p.amp = 12 * scale; p.w = rnd(0.8, 1.4); p.spin = 0; break;
      case 'mist':
        p.y = rnd(0, 1) * H; p.life = rnd(60, 100); p.vx = rnd(-6, 6) * scale; p.vy = 0; p.amp = 0; p.w = 0; p.spin = 0; break;
      case 'jade':
        // Hạt ngọc mây: bay lên rất chậm, lắc rộng, nhấp nháy dịu.
        p.y = first ? rnd(0.2, 1) * H : rnd(0.7, 1.02) * H;
        p.life = rnd(8, 14); p.vy = -(H * rnd(0.12, 0.25)) / p.life; p.vx = wind * 6 * scale;
        p.amp = 16 * scale; p.w = rnd(0.3, 0.6); p.spin = 0; p.k = rnd(0.7, 1.3); break;
      case 'motes':
        // Hạt sáng: trôi lơ lửng gần như đứng, nhấp nháy, đời dài.
        p.y = rnd(0.1, 0.95) * H; p.life = rnd(7, 13); p.vx = rnd(-5, 5) * scale + wind * 6 * scale; p.vy = rnd(-7, -2) * scale;
        p.amp = 12 * scale; p.w = rnd(0.3, 0.7); p.spin = 0; p.k = rnd(0.6, 1.25); break;
      case 'paper':
        // Bụi giấy quảng cáo: rơi chậm hơn lá, lật nhiều, gió ngang rõ.
        p.y = first ? rnd(-0.05, 0.9) * H : rnd(-0.08, 0.4) * H;
        p.life = rnd(10, 16); p.vy = (H * rnd(0.35, 0.55)) / p.life; p.vx = ((wind || 0.25) * H * 0.4) / p.life;
        p.amp = 14 * scale; p.w = rnd(1.2, 2); p.spin = rnd(-3, 3); p.k = rnd(0.8, 1.2); break;
    }
    p.s.scale.set(scale * p.k);
    if (first) p.age = rnd(0, p.life);
    p.base = p.x;
  };

  const build = () => {
    for (const p of ps) p.s.destroy();
    ps = [];
    const f = opts.factor();
    if (f <= 0) return;
    const q = (opts.density ?? 1) * f;
    let left = opts.max ?? Infinity;
    for (const sp of specs) {
      const n = Math.min(left, Math.round(sp.count * q));
      left -= n;
      for (let i = 0; i < n; i++) {
        const tx = T[sp.kind];
        const s = new Sprite(tx[i % tx.length]!);
        s.anchor.set(0.5);
        view.addChild(s);
        const p: P = { s, kind: sp.kind, wind: sp.wind ?? 0, x: 0, y: 0, vx: 0, vy: 0, ph: rnd(0, 6.28), w: 1, amp: 0, spin: 0, life: 1, age: 0, base: 0, k: 1 };
        spawn(p, p.wind, true);
        ps.push(p);
      }
    }
  };

  const update = (dt: number) => {
    for (const p of ps) {
      p.age += dt;
      if (p.age >= p.life) spawn(p, p.wind, false);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.ph += p.w * dt * Math.PI;
      const sway = Math.sin(p.ph) * p.amp;
      const s = p.s;
      const kind = p.kind;
      s.position.set(p.x + sway, kind === 'fireflies' ? p.y + Math.cos(p.ph * 0.7) * 14 * scale : p.y);
      if (p.spin) s.rotation += p.spin * dt;
      const k = p.age / p.life;
      const fade = Math.min(1, k / 0.1, (1 - k) / 0.2);
      s.alpha = kind === 'fireflies' ? 0.1 + 0.8 * Math.max(0, Math.sin(p.ph * 1.7))
        : kind === 'mist' ? 0.6 * fade
        : kind === 'jade' || kind === 'motes' ? fade * (0.35 + 0.5 * (0.5 + 0.5 * Math.sin(p.ph * 2.3)))
        : 0.9 * fade;
      // Giấy lật: co bề ngang theo pha, như mảnh giấy xoay quanh trục dọc.
      if (kind === 'paper') s.scale.x = scale * p.k * (0.25 + 0.75 * Math.abs(Math.cos(p.ph * 1.3)));
    }
  };

  build();
  return {
    view,
    resize(w, h) { W = w || 1; H = h || 1; build(); },
    update,
    set(p) { specs = p; build(); },
    refresh: build,
    count: () => ps.length,
    destroy() {
      view.destroy({ children: true });
      for (const list of Object.values(T)) for (const t of list) t.destroy(true);
    }
  };
}
