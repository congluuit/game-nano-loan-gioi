// Mô phỏng hạt cho rút chốt, tự viết theo Position Based Dynamics (Müller và cộng sự 2007, chia bước nhỏ như loạt
// "Ten Minute Physics"), không dùng thư viện vật lý. Lý do chọn
// Chỉ có ba thứ: hạt tròn cùng bán kính (vàng, quân ta, dung nham, nước, đá), tường và chốt là đoạn thẳng có độ dày
// (capsule), nhân vật là capsule dựng đứng không xoay. Va chạm hạt với hạt dùng lưới băm dày đặc dựng lại mỗi bước con.
// Không phụ thuộc Pixi nên chạy được không đầu (bài kiểm tra màn) và không cấp phát trong vòng lặp.

import type { ParticleKind } from './types';

export const KIND = { gold: 0, troop: 1, lava: 2, water: 3, rock: 4, slag: 5 } as const;
export const KIND_NAMES: ParticleKind[] = ['gold', 'troop', 'lava', 'water', 'rock', 'slag'];

/** Bán kính hạt (pixel logic). */
export const R = 6;
const D = R * 2;
const SUBSTEPS = 4;
const MAX_SPEED = 1000;
/** Ma sát khi chạm tường theo loại hạt: vàng đọng lại thành đống, chất lỏng trôi tuột. */
const FRICTION = [0.03, 0.04, 0.008, 0.004, 0.12, 0.12];
const INV_MASS = [1, 1, 1, 1, 0.6, 0.6];

export interface Seg {
  ax: number; ay: number; bx: number; by: number;
  /** Nửa bề dày. */
  r: number;
  /** Độ dời của chốt đang bị kéo. */
  ox: number; oy: number;
  on: boolean;
}

export type ActorKind = 'hero' | 'monster' | 'boulder';

export interface Actor {
  kind: ActorKind;
  /** Tâm capsule; đoạn trục chạy từ y - hh tới y + hh, bàn chân ở y + hh + r. */
  x: number; y: number;
  px: number; py: number;
  vx: number; vy: number;
  hh: number; r: number;
  invMass: number;
  alive: boolean;
  /** Còn chiếm chỗ (tướng chết vẫn nằm đó, quái chết thì biến mất). */
  solid: boolean;
  grounded: boolean;
  /** Vận tốc đi bộ mong muốn khi đứng trên nền (quái đi về phía tướng). */
  walk: number;
  eaten: number;
}

export type WorldEvent =
  | { t: 'steam' | 'melt' | 'burn'; x: number; y: number }
  | { t: 'eat'; x: number; y: number; actor: number }
  | { t: 'shatter'; x: number; y: number; actor: number }
  | { t: 'kill'; actor: number; reason: 'lava' | 'eaten' | 'crushed'; by: number };

export class World {
  cap: number;
  n = 0;
  x: Float32Array; y: Float32Array;
  px: Float32Array; py: Float32Array;
  vx: Float32Array; vy: Float32Array;
  kind: Uint8Array;
  alive: Uint8Array;
  private cnx: Float32Array; private cny: Float32Array;
  segs: Seg[] = [];
  actors: Actor[] = [];
  events: WorldEvent[] = [];
  gravity = 1500;

  private cols: number; private rows: number;
  private cellStart: Int32Array;
  private cellEntries: Int32Array;
  private cellOf: Int32Array;

  constructor(readonly width: number, readonly height: number, cap = 600) {
    this.cap = cap;
    const f = () => new Float32Array(cap);
    this.x = f(); this.y = f(); this.px = f(); this.py = f(); this.vx = f(); this.vy = f();
    this.cnx = f(); this.cny = f();
    this.kind = new Uint8Array(cap);
    this.alive = new Uint8Array(cap);
    this.cols = Math.ceil(width / D) + 1;
    this.rows = Math.ceil(height / D) + 1;
    this.cellStart = new Int32Array(this.cols * this.rows + 1);
    this.cellEntries = new Int32Array(cap);
    this.cellOf = new Int32Array(cap);
  }

  addParticle(kind: number, x: number, y: number) {
    if (this.n >= this.cap) return -1;
    const i = this.n++;
    this.x[i] = this.px[i] = x; this.y[i] = this.py[i] = y;
    this.vx[i] = 0; this.vy[i] = 0;
    this.kind[i] = kind; this.alive[i] = 1;
    return i;
  }

  addSeg(ax: number, ay: number, bx: number, by: number, r: number): Seg {
    const s: Seg = { ax, ay, bx, by, r, ox: 0, oy: 0, on: true };
    this.segs.push(s);
    return s;
  }

  addActor(kind: ActorKind, footX: number, footY: number): Actor {
    const shape = kind === 'boulder' ? { hh: 0, r: 20, invMass: 0.08 }
      : kind === 'monster' ? { hh: 12, r: 20, invMass: 0.12 }
        : { hh: 18, r: 18, invMass: 0.05 };
    const y = footY - shape.hh - shape.r;
    const a: Actor = { kind, x: footX, y, px: footX, py: y, vx: 0, vy: 0, ...shape, alive: true, solid: true, grounded: false, walk: 0, eaten: 0 };
    this.actors.push(a);
    return a;
  }

  kill(i: number) { this.alive[i] = 0; }

  step(dt: number) {
    const h = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) this.substep(h);
  }

  private substep(h: number) {
    const { x, y, px, py, vx, vy, alive, n, gravity } = this;
    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      vy[i]! += gravity * h;
      const sp = vx[i]! * vx[i]! + vy[i]! * vy[i]!;
      if (sp > MAX_SPEED * MAX_SPEED) { const k = MAX_SPEED / Math.sqrt(sp); vx[i]! *= k; vy[i]! *= k; }
      px[i] = x[i]!; py[i] = y[i]!;
      x[i]! += vx[i]! * h; y[i]! += vy[i]! * h;
      this.cnx[i] = 0; this.cny[i] = 0;
      if (y[i]! > this.height + 60 || x[i]! < -60 || x[i]! > this.width + 60) alive[i] = 0;
    }
    for (const a of this.actors) {
      if (!a.solid) continue;
      a.vy += gravity * h;
      if (a.grounded && a.walk !== 0 && a.alive) a.vx = a.walk;
      a.vy = Math.min(a.vy, MAX_SPEED);
      a.px = a.x; a.py = a.y;
      a.x += a.vx * h; a.y += a.vy * h;
      a.grounded = false;
    }

    this.buildGrid();
    this.solvePairs();
    this.solveSegs();
    this.solveActors();

    const inv = 1 / h;
    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      let nvx = (x[i]! - px[i]!) * inv, nvy = (y[i]! - py[i]!) * inv;
      const cx = this.cnx[i]!, cy = this.cny[i]!;
      const cl = cx * cx + cy * cy;
      if (cl > 1e-6) {
        // Ma sát: hãm thành phần vận tốc dọc theo mặt tiếp xúc.
        const il = 1 / Math.sqrt(cl), nx = cx * il, ny = cy * il;
        const vn = nvx * nx + nvy * ny;
        const tx = nvx - vn * nx, ty = nvy - vn * ny;
        const f = FRICTION[this.kind[i]!]!;
        nvx -= tx * f; nvy -= ty * f;
      }
      vx[i] = nvx; vy[i] = nvy;
    }
    for (const a of this.actors) {
      if (!a.solid) continue;
      a.vx = (a.x - a.px) * inv; a.vy = (a.y - a.py) * inv;
      if (a.grounded && (a.walk === 0 || !a.alive)) a.vx *= 0.7;
    }
  }

  private buildGrid() {
    const { cols, rows, cellStart, cellEntries, cellOf, alive, x, y, n } = this;
    cellStart.fill(0);
    for (let i = 0; i < n; i++) {
      if (!alive[i]) { cellOf[i] = -1; continue; }
      const cx = Math.min(cols - 1, Math.max(0, (x[i]! / D) | 0));
      const cy = Math.min(rows - 1, Math.max(0, (y[i]! / D) | 0));
      const c = cx + cy * cols;
      cellOf[i] = c;
      cellStart[c]!++;
    }
    let start = 0;
    for (let c = 0; c < cols * rows; c++) { start += cellStart[c]!; cellStart[c] = start; }
    cellStart[cols * rows] = start;
    for (let i = 0; i < n; i++) {
      const c = cellOf[i]!;
      if (c < 0) continue;
      cellStart[c]!--;
      cellEntries[cellStart[c]!] = i;
    }
  }

  private solvePairs() {
    const { cols, rows, cellStart, cellEntries, alive, x, y, kind, n } = this;
    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      const cx = Math.min(cols - 1, Math.max(0, (x[i]! / D) | 0));
      const cy = Math.min(rows - 1, Math.max(0, (y[i]! / D) | 0));
      for (let gy = Math.max(0, cy - 1); gy <= Math.min(rows - 1, cy + 1); gy++) {
        for (let gx = Math.max(0, cx - 1); gx <= Math.min(cols - 1, cx + 1); gx++) {
          const c = gx + gy * cols;
          for (let e = cellStart[c]!; e < cellStart[c + 1]!; e++) {
            const j = cellEntries[e]!;
            if (j <= i || !alive[j] || !alive[i]) continue;
            const dx = x[j]! - x[i]!, dy = y[j]! - y[i]!;
            const d2 = dx * dx + dy * dy;
            if (d2 >= D * D || d2 < 1e-8) continue;
            const ki = kind[i]!, kj = kind[j]!;
            if (ki !== kj && (ki === KIND.lava || kj === KIND.lava)) this.react(i, j);
            const d = Math.sqrt(d2);
            const wi = INV_MASS[kind[i]!]!, wj = INV_MASS[kind[j]!]!;
            const corr = (D - d) / (d * (wi + wj));
            x[i]! -= dx * corr * wi; y[i]! -= dy * corr * wi;
            x[j]! += dx * corr * wj; y[j]! += dy * corr * wj;
          }
        }
      }
    }
  }

  /** Hóa học tối giản: dung nham gặp nước thành đá, gặp vàng thì vàng chảy thành xỉ, gặp quân ta thì quân ta cháy. */
  private react(i: number, j: number) {
    const { kind } = this;
    const lava = kind[i] === KIND.lava ? i : j;
    const other = lava === i ? j : i;
    const ko = kind[other]!;
    const mx = (this.x[i]! + this.x[j]!) / 2, my = (this.y[i]! + this.y[j]!) / 2;
    if (ko === KIND.water) {
      kind[lava] = KIND.rock; kind[other] = KIND.rock;
      this.events.push({ t: 'steam', x: mx, y: my });
    } else if (ko === KIND.gold) {
      kind[other] = KIND.slag;
      this.events.push({ t: 'melt', x: mx, y: my });
    } else if (ko === KIND.troop) {
      this.alive[other] = 0;
      this.events.push({ t: 'burn', x: mx, y: my });
    } else if (ko === KIND.rock && this.rand() < 0.05) {
      // Đá mới đông còn hút nhiệt: cả khối dung nham nguội dần thành đá từ chỗ gặp nước, không chỉ một lớp vỏ.
      kind[lava] = KIND.rock;
      if (this.rand() < 0.3) this.events.push({ t: 'steam', x: mx, y: my });
    }
  }

  private seed = 1234567;
  /** LCG nhỏ, đủ cho hiệu ứng nguội lan; có seed để bài kiểm tra màn lặp lại được. */
  private rand() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private solveSegs() {
    const { x, y, alive, n, cnx, cny } = this;
    for (const s of this.segs) {
      if (!s.on) continue;
      const ax = s.ax + s.ox, ay = s.ay + s.oy, bx = s.bx + s.ox, by = s.by + s.oy;
      const rr = s.r + R;
      const minX = Math.min(ax, bx) - rr, maxX = Math.max(ax, bx) + rr;
      const minY = Math.min(ay, by) - rr, maxY = Math.max(ay, by) + rr;
      const ex = bx - ax, ey = by - ay;
      const el = ex * ex + ey * ey;
      for (let i = 0; i < n; i++) {
        if (!alive[i]) continue;
        const pxi = x[i]!, pyi = y[i]!;
        if (pxi < minX || pxi > maxX || pyi < minY || pyi > maxY) continue;
        let t = el > 0 ? ((pxi - ax) * ex + (pyi - ay) * ey) / el : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + ex * t, qy = ay + ey * t;
        let dx = pxi - qx, dy = pyi - qy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2);
        if (d < 1e-5) { dx = 0; dy = -1; } else { dx /= d; dy /= d; }
        x[i] = qx + dx * rr; y[i] = qy + dy * rr;
        cnx[i]! += dx * (rr - d); cny[i]! += dy * (rr - d);
      }
    }
  }

  private solveActors() {
    const acts = this.actors;
    for (let ai = 0; ai < acts.length; ai++) {
      const a = acts[ai]!;
      if (!a.solid) continue;
      // Nhân vật với tường và chốt.
      for (const s of this.segs) {
        if (!s.on) continue;
        segSeg(a.x, a.y - a.hh, a.x, a.y + a.hh, s.ax + s.ox, s.ay + s.oy, s.bx + s.ox, s.by + s.oy);
        const rr = a.r + s.r;
        const dx = cp.p1x - cp.p2x, dy = cp.p1y - cp.p2y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2);
        const nx = d > 1e-5 ? dx / d : 0, ny = d > 1e-5 ? dy / d : -1;
        a.x += nx * (rr - d); a.y += ny * (rr - d);
        if (ny < -0.6) a.grounded = true;
      }
      // Nhân vật với nhau.
      for (let bi = ai + 1; bi < acts.length; bi++) {
        const b = acts[bi]!;
        if (!b.solid) continue;
        segSeg(a.x, a.y - a.hh, a.x, a.y + a.hh, b.x, b.y - b.hh, b.x, b.y + b.hh);
        const rr = a.r + b.r;
        const dx = cp.p1x - cp.p2x, dy = cp.p1y - cp.p2y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr) continue;
        this.touch(ai, bi);
        if (!a.solid || !b.solid) continue;
        const d = Math.sqrt(d2);
        const nx = d > 1e-5 ? dx / d : 0, ny = d > 1e-5 ? dy / d : -1;
        const w = a.invMass + b.invMass, c = (rr - d) / w;
        a.x += nx * c * a.invMass; a.y += ny * c * a.invMass;
        b.x -= nx * c * b.invMass; b.y -= ny * c * b.invMass;
        if (ny < -0.6) a.grounded = true;
        if (ny > 0.6) b.grounded = true;
      }
      // Nhân vật với hạt.
      this.actorParticles(ai, a);
    }
  }

  private actorParticles(ai: number, a: Actor) {
    const { x, y, alive, kind, n, cnx, cny } = this;
    const rr = a.r + R;
    const top = a.y - a.hh - rr, bot = a.y + a.hh + rr, left = a.x - rr, right = a.x + rr;
    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      const pxi = x[i]!, pyi = y[i]!;
      if (pxi < left || pxi > right || pyi < top || pyi > bot) continue;
      const qy = Math.min(a.y + a.hh, Math.max(a.y - a.hh, pyi));
      let dx = pxi - a.x, dy = pyi - qy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      const k = kind[i]!;
      if (a.alive && a.kind !== 'boulder') {
        if (k === KIND.lava) { this.killActor(ai, 'lava', -1); if (!a.solid) return; }
        else if (a.kind === 'monster' && (k === KIND.gold || k === KIND.troop)) {
          alive[i] = 0; a.eaten++;
          this.events.push({ t: 'eat', x: pxi, y: pyi, actor: ai });
          continue;
        }
      }
      const d = Math.sqrt(d2);
      if (d < 1e-5) { dx = 0; dy = -1; } else { dx /= d; dy /= d; }
      const pen = rr - d;
      const wp = INV_MASS[k]!, w = wp + a.invMass;
      x[i]! += dx * pen * wp / w; y[i]! += dy * pen * wp / w;
      a.x -= dx * pen * a.invMass / w; a.y -= dy * pen * a.invMass / w;
      cnx[i]! += dx * pen; cny[i]! += dy * pen;
      // Hạt nằm dưới chân thì nhân vật đang đứng trên đống hạt.
      if (dy > 0.6) a.grounded = true;
    }
  }

  /** Hai nhân vật chạm nhau: quái ăn tướng, tảng đá rơi đè chết ai đứng dưới. */
  private touch(ai: number, bi: number) {
    const a = this.actors[ai]!, b = this.actors[bi]!;
    const pair = (p: Actor, q: Actor, pi: number, qi: number) => {
      if (p.kind === 'monster' && p.alive && q.kind === 'hero' && q.alive) this.killActor(qi, 'eaten', pi);
      if (p.kind === 'boulder' && p.solid && q.kind !== 'boulder' && q.alive && p.y < q.y && p.vy - q.vy > 180) {
        this.killActor(qi, 'crushed', pi);
        // Đá đè xong thì vỡ vụn, không nằm lại chắn đường hạt.
        p.solid = false; p.alive = false;
        this.events.push({ t: 'shatter', x: p.x, y: p.y, actor: pi });
      }
    };
    pair(a, b, ai, bi);
    pair(b, a, bi, ai);
  }

  killActor(i: number, reason: 'lava' | 'eaten' | 'crushed', by: number) {
    const a = this.actors[i]!;
    if (!a.alive) return;
    a.alive = false;
    a.walk = 0;
    if (a.kind === 'monster') a.solid = false;
    this.events.push({ t: 'kill', actor: i, reason, by });
  }

  /** Tốc độ lớn nhất của hạt còn sống, để biết màn đã lắng chưa. */
  maxSpeed() {
    let m = 0;
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      const s = this.vx[i]! * this.vx[i]! + this.vy[i]! * this.vy[i]!;
      if (s > m) m = s;
    }
    for (const a of this.actors) if (a.solid) m = Math.max(m, a.vx * a.vx + a.vy * a.vy);
    return Math.sqrt(m);
  }
}

// Điểm gần nhất giữa hai đoạn thẳng (Ericson, Real-Time Collision Detection 5.1.9). Ghi vào cp để khỏi cấp phát.
const cp = { p1x: 0, p1y: 0, p2x: 0, p2y: 0 };
function segSeg(p1x: number, p1y: number, q1x: number, q1y: number, p2x: number, p2y: number, q2x: number, q2y: number) {
  const d1x = q1x - p1x, d1y = q1y - p1y, d2x = q2x - p2x, d2y = q2y - p2y;
  const rx = p1x - p2x, ry = p1y - p2y;
  const a = d1x * d1x + d1y * d1y, e = d2x * d2x + d2y * d2y, f = d2x * rx + d2y * ry;
  let s: number, t: number;
  if (a <= 1e-8 && e <= 1e-8) { s = 0; t = 0; }
  else if (a <= 1e-8) { s = 0; t = clamp01(f / e); }
  else {
    const c = d1x * rx + d1y * ry;
    if (e <= 1e-8) { t = 0; s = clamp01(-c / a); }
    else {
      const b = d1x * d2x + d1y * d2y, den = a * e - b * b;
      s = den !== 0 ? clamp01((b * f - c * e) / den) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp01(-c / a); }
      else if (t > 1) { t = 1; s = clamp01((b - c) / a); }
    }
  }
  cp.p1x = p1x + d1x * s; cp.p1y = p1y + d1y * s;
  cp.p2x = p2x + d2x * t; cp.p2y = p2y + d2y * t;
}
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
