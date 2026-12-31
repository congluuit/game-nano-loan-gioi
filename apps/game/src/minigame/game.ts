// Luật chơi rút chốt, không phụ thuộc Pixi: dựng thế giới từ dữ liệu màn, trạng thái chốt, đếm vàng, thắng thua.
// Phần hiển thị (view.ts) chỉ đọc trạng thái ở đây và nghe danh sách sự kiện.
import { KIND, R, World } from './physics';
import type { Actor, Seg } from './physics';
import type { LevelDef, LevelResult, LoseReason } from './types';

export const VIEW_W = 375;
export const VIEW_H = 812;
/** Khung hiển thị rộng hơn khung vật lý một chút để tay cầm chốt ở mép không bị cắt. */
export const FRAME_X = -16;
export const FRAME_W = VIEW_W - FRAME_X * 2;

const WALL_R = 5;
const PIN_R = 4;
/** Kéo quá phần này chiều dài chốt rồi thả tay thì chốt tự tuột hẳn ra. */
export const PULL_COMMIT = 0.22;
const AUTO_SPEED = 3.2;
const SPRING_SPEED = 5;
const OUT = 1.08;
const MONSTER_SPEED = 85;

export type PinMode = 'in' | 'drag' | 'auto' | 'spring' | 'out';

export interface PinState {
  id: string;
  index: number;
  seg: Seg;
  ax: number; ay: number; bx: number; by: number;
  /** Hướng rút (từ b về a), vector đơn vị. */
  dx: number; dy: number;
  len: number;
  pull: number;
  mode: PinMode;
}

export type GameEvent =
  | { t: 'collect'; x: number; y: number; kind: number }
  | { t: 'pin'; id: string }
  | { t: 'win' }
  | { t: 'lose'; reason: LoseReason };

export class PinGame {
  readonly world = new World(VIEW_W, VIEW_H, 500);
  readonly pins: PinState[] = [];
  readonly hero: Actor;
  readonly monsters: Actor[] = [];
  readonly boulders: Actor[] = [];
  readonly goalKind: number;
  readonly total: number;
  status: 'play' | 'won' | 'lost' = 'play';
  reason: LoseReason | undefined;
  collected = 0;
  pulled: string[] = [];
  time = 0;
  events: GameEvent[] = [];
  private winTimer = 0;
  private calmTimer = 0;
  private shortTimer = 0;

  constructor(readonly level: LevelDef, readonly levelIndex = 0) {
    const w = this.world;
    for (const line of level.walls) {
      for (let i = 0; i + 3 < line.length; i += 2) w.addSeg(line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!, WALL_R);
    }
    level.pins.forEach((p, index) => {
      const [ax, ay] = p.a, [bx, by] = p.b;
      // Math.sqrt làm tròn đúng chuẩn IEEE ở mọi trình duyệt (Math.hypot thì không), để lời giải ghi sẵn của kho màn khớp trên mọi máy.
      const len = Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
      this.pins.push({
        id: p.id, index, seg: w.addSeg(ax, ay, bx, by, PIN_R), ax, ay, bx, by,
        dx: (ax - bx) / len, dy: (ay - by) / len, len, pull: 0, mode: 'in'
      });
    });
    this.goalKind = level.goal.kind === 'troop' ? KIND.troop : KIND.gold;
    let total = 0;
    for (const f of level.fills) {
      const k = KIND[f.kind];
      const placed = fillRect(w, k, f.rect, f.count);
      if (k === this.goalKind) total += placed;
    }
    this.total = total;
    this.hero = w.addActor('hero', level.hero.x, level.hero.y);
    for (const m of level.monsters ?? []) this.monsters.push(w.addActor('monster', m.x, m.y));
    for (const b of level.boulders ?? []) this.boulders.push(w.addActor('boulder', b.x, b.y));
    this.preSettle();
  }

  /**
   * Cho mọi thứ rơi về chỗ nằm yên trước khi người chơi thấy màn: hạt xếp thành đống tự nhiên, nhân vật đặt hơi lệch
   * trong dữ liệu không bị đẩy văng ra khỏi tường. Xóa vận tốc và sự kiện sau đó.
   */
  private preSettle() {
    const w = this.world;
    for (let i = 0; i < 30; i++) w.step(1 / 60);
    w.vx.fill(0); w.vy.fill(0);
    for (const a of w.actors) { a.vx = 0; a.vy = 0; }
    w.events.length = 0;
  }

  pin(id: string) { return this.pins.find(p => p.id === id); }

  /** Kéo tay: amount là quãng đã kéo theo hướng rút (pixel logic). */
  drag(p: PinState, amount: number) {
    if (p.mode === 'out' || p.mode === 'auto' || this.status !== 'play') return;
    p.mode = 'drag';
    p.pull = Math.max(0, Math.min(OUT, amount / p.len));
  }

  release(p: PinState) {
    if (p.mode !== 'drag') return;
    if (p.pull >= PULL_COMMIT) this.commit(p); else p.mode = 'spring';
  }

  /** Rút hẳn chốt (chạm nhanh, hoặc bàn tay quảng cáo). */
  pullOut(p: PinState) {
    if (p.mode === 'out' || p.mode === 'auto' || this.status !== 'play') return;
    this.commit(p);
  }

  private commit(p: PinState) {
    p.mode = 'auto';
    this.pulled.push(p.id);
    this.events.push({ t: 'pin', id: p.id });
  }

  update(dt: number) {
    this.time += dt;
    for (const p of this.pins) {
      if (p.mode === 'auto') {
        p.pull += AUTO_SPEED * dt;
        if (p.pull >= OUT) { p.pull = OUT; p.mode = 'out'; p.seg.on = false; }
      } else if (p.mode === 'spring') {
        p.pull -= SPRING_SPEED * dt;
        if (p.pull <= 0) { p.pull = 0; p.mode = 'in'; }
      }
      p.seg.ox = p.dx * p.pull * p.len;
      p.seg.oy = p.dy * p.pull * p.len;
    }

    const hero = this.hero;
    for (const m of this.monsters) {
      // Quái đi về phía tướng khi đứng cùng tầng; có tường chắn thì cứ đứng ép mặt vào tường.
      const dx = hero.x - m.x;
      const sameFloor = Math.abs(hero.y + hero.hh + hero.r - (m.y + m.hh + m.r)) < 50;
      m.walk = m.alive && hero.alive && sameFloor && Math.abs(dx) > 4 ? Math.sign(dx) * MONSTER_SPEED : 0;
    }

    const w = this.world;
    w.step(dt);

    for (const e of w.events) {
      if (e.t === 'kill' && w.actors[e.actor] === hero) this.lose(e.reason);
    }

    // Hạt cần cứu lọt vào phòng tướng thì tính là tới nơi.
    const [rx, ry, rw, rh] = this.level.hero.room;
    let remaining = 0;
    for (let i = 0; i < w.n; i++) {
      if (!w.alive[i] || w.kind[i] !== this.goalKind) continue;
      const x = w.x[i]!, y = w.y[i]!;
      if (hero.alive && x > rx && x < rx + rw && y > ry && y < ry + rh) {
        w.kill(i);
        this.collected++;
        this.events.push({ t: 'collect', x, y, kind: this.goalKind });
      } else remaining++;
    }

    if (this.status !== 'play') return;
    if (this.collected >= this.level.goal.count) {
      this.winTimer += dt;
      if (this.winTimer > 0.9) this.finish(true);
      return;
    }
    // Vàng còn lại cộng đã nhận không đủ chỉ tiêu: chờ một nhịp cho người chơi kịp thấy rồi mới báo thua.
    if (this.collected + remaining < this.level.goal.count) {
      this.shortTimer += dt;
      if (this.shortTimer > 1.2) this.lose('not_enough');
      return;
    }
    // Hết chốt để rút mà mọi thứ đã nằm yên.
    const pinsLeft = this.pins.some(p => p.mode !== 'out');
    if (!pinsLeft && w.maxSpeed() < 30) {
      this.calmTimer += dt;
      if (this.calmTimer > 1.5) this.lose('stuck');
    } else this.calmTimer = 0;
  }

  private lose(reason: LoseReason) {
    if (this.status !== 'play') return;
    this.reason = reason;
    this.finish(false);
  }

  private finish(won: boolean) {
    this.status = won ? 'won' : 'lost';
    this.events.push(won ? { t: 'win' } : { t: 'lose', reason: this.reason! });
  }

  result(): LevelResult {
    const won = this.status === 'won';
    const ratio = this.collected / Math.max(1, this.total);
    const stars = !won ? 0 : ratio >= 0.9 ? 3 : this.collected >= (this.level.goal.count + this.total) / 2 ? 2 : 1;
    return {
      levelId: this.level.id, levelIndex: this.levelIndex, won, reason: this.reason,
      collected: this.collected, goal: this.level.goal.count, stars, pinsPulled: [...this.pulled]
    };
  }
}

/** Rải hạt thành lưới so le trong vùng, lấp từ dưới lên. Trả về số hạt đã đặt. */
function fillRect(w: World, kind: number, rect: [number, number, number, number], count?: number) {
  const [x0, y0, rw, rh] = rect;
  const step = R * 2;
  const cols = Math.max(1, Math.floor((rw - R) / step));
  const rows = Math.max(1, Math.floor(rh / (step * 0.87)));
  const max = count ?? cols * rows;
  let placed = 0;
  for (let r = 0; r < rows && placed < max; r++) {
    const y = y0 + rh - R - r * step * 0.87;
    const off = r % 2 ? R : 0;
    for (let c = 0; c < cols && placed < max; c++) {
      const x = x0 + R + off + c * step;
      if (x > x0 + rw - R) continue;
      w.addParticle(kind, x, y);
      placed++;
    }
  }
  return placed;
}
