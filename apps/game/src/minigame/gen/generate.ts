// Bộ sinh màn rút chốt cho kho màn hằng ngày. Ba họ bố cục dựa trên 5 màn viết tay,
// mỗi họ có tham số ngẫu nhiên theo seed và các ô nội dung (vàng, dung nham, nước, tảng đá, Chốt Rút) chọn bừa.
// Bộ sinh không biết lời giải: run-gen.mjs chạy simulate với mọi thứ tự rút để tìm thứ tự thắng và lọc màn.
//   chong: phòng trên, phễu, bồn có sàn chốt, tướng ở đáy (màn 01, 02, 05)
//   re:    vàng giữa, chốt chéo dẫn vàng sang hố bên, tường chéo đưa vàng về tướng (màn 03)
//   doc:   vàng trái lăn theo dốc qua một trạm (gờ có Chốt Rút với tảng đá treo trên, hoặc hố dung nham với nước treo trên)
import { PinGame } from '../game';
import { allOrders, simulate } from '../simulate';
import type { FillDef, LevelDef, ParticleKind, PinDef } from '../types';

// PRNG có seed (mulberry32)

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rng {
  private next: () => number;
  constructor(seed: number) { this.next = mulberry32(seed); }
  f() { return this.next(); }
  int(a: number, b: number) { return a + Math.floor(this.next() * (b - a + 1)); }
  chance(p: number) { return this.next() < p; }
  pick<T>(arr: readonly T[]): T { return arr[Math.floor(this.next() * arr.length)]!; }
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j]!, arr[i]!];
    }
    return arr;
  }
}

// Dựng màn

const T = 155;
const FLOOR = 770;
const L_HANDLE = 12;
const R_HANDLE = 363;
const ROW = 12 * 0.87;

/** Nội dung một ô chứa. 'goal' là vàng hoặc quân ta tùy màn. */
export type Slot = 'goal' | 'lava' | 'water' | 'boulder' | 'monster' | 'empty';

const PIN_NAME: Record<Slot, string> = {
  goal: 'vang', lava: 'lua', water: 'nuoc', boulder: 'da', monster: 'quai', empty: 'trong'
};

class Builder {
  walls: number[][] = [[30, T, 30, FLOOR, 345, FLOOR, 345, T]];
  pins: PinDef[] = [];
  fills: FillDef[] = [];
  monsters: { x: number; y: number }[] = [];
  boulders: { x: number; y: number }[] = [];
  features = new Set<string>();
  constructor(readonly goalKind: 'gold' | 'troop') {}

  wall(...pts: number[]) { this.walls.push(pts.map(Math.round)); }

  pin(name: string, a: [number, number], b: [number, number]) {
    let id = name, k = 2;
    while (this.pins.some(p => p.id === id)) id = name + k++;
    this.pins.push({ id, a: [Math.round(a[0]), Math.round(a[1])], b: [Math.round(b[0]), Math.round(b[1])] });
    return id;
  }

  /** Rải hạt trong ô [x0, x1] nằm trên đường y = bottom (chốt hoặc sàn), cao tối đa tới top. Trả về số hạt. */
  fill(kind: ParticleKind, x0: number, x1: number, top: number, bottom: number, count: number) {
    const w = x1 - x0 - 12;
    const cols = Math.max(1, Math.floor((w - 6) / 12));
    const maxH = bottom - 5 - (top + 4);
    const rowsFit = Math.max(1, Math.floor(maxH / ROW));
    const rows = Math.min(rowsFit, Math.ceil(count / cols));
    const h = Math.ceil(rows * ROW + 3);
    const n = Math.min(count, cols * rows);
    this.fills.push({ kind, rect: [Math.round(x0 + 6), Math.round(bottom - 5 - h), Math.round(w), h], count: n });
    return n;
  }

  /** Đặt nội dung vào một ô chứa có sàn ở y = bottom. */
  slot(s: Slot, x0: number, x1: number, top: number, bottom: number, rng: Rng, amount: 'big' | 'small' = 'big') {
    const big = amount === 'big';
    if (s === 'goal') { this.fill(this.goalKind, x0, x1, top, bottom, rng.int(big ? 38 : 16, big ? 46 : 24)); this.features.add('goal'); }
    else if (s === 'lava') { this.fill('lava', x0, x1, top, bottom, rng.int(big ? 26 : 14, big ? 36 : 22)); this.features.add('lava'); }
    else if (s === 'water') { this.fill('water', x0, x1, top, bottom, rng.int(big ? 30 : 18, big ? 40 : 26)); this.features.add('water'); }
    else if (s === 'boulder') { this.boulders.push({ x: Math.round((x0 + x1) / 2), y: Math.round(bottom - 6) }); this.features.add('boulder'); }
    else if (s === 'monster') { this.monsters.push({ x: Math.round((x0 + x1) / 2), y: Math.round(bottom - 6) }); this.features.add('monster'); }
  }

  build(family: string, hero: LevelDef['hero']): GenLevel {
    return {
      family,
      features: [...this.features].sort(),
      level: {
        id: '', title: '', hint: '',
        goal: { kind: this.goalKind, count: 0 },
        hero,
        ...(this.monsters.length ? { monsters: this.monsters } : {}),
        ...(this.boulders.length ? { boulders: this.boulders } : {}),
        walls: this.walls,
        pins: this.pins,
        fills: this.fills,
        solution: []
      }
    };
  }
}

export interface GenLevel {
  family: string;
  features: string[];
  level: LevelDef;
}

/** Họ chong: phòng trái, phải (có khi thêm phòng giữa có nắp chốt), phễu xuống bồn có sàn chốt, tướng ở đáy. */
function famChong(rng: Rng, pins: number, gk: 'gold' | 'troop'): GenLevel | null {
  const b = new Builder(gk);
  b.features.add('chong');
  const d1 = rng.int(118, 140), d2 = rng.int(235, 257);
  const yL = rng.int(255, 295), yR = rng.int(255, 295);
  // Số chốt: L, R luôn có; thêm bồn và/hoặc phòng giữa.
  let useBasin = false, useMid = false;
  if (pins === 3) { if (rng.chance(0.7)) useBasin = true; else useMid = true; }
  if (pins === 4) { useBasin = true; useMid = true; }
  if (pins === 2) return null;

  const slots: Slot[] = ['goal', 'lava', 'water', 'boulder'];
  const sL = rng.pick(slots), sR = rng.pick(slots);
  const sM = useMid ? rng.pick<Slot>(['goal', 'lava', 'water']) : 'empty';
  const sB = useBasin ? rng.pick<Slot>(['empty', 'lava', 'water', 'monster', 'goal', 'monster', 'lava']) : 'empty';

  b.wall(d1, T, d1, yL);
  b.wall(d2, T, d2, yR);
  let yM = 0;
  const midLeft = rng.chance(0.5);
  if (useMid) {
    // Chốt phòng giữa băng qua phòng bên cạnh, làm nắp cho đồ trong phòng đó (như chốt vàng ở màn 05).
    yM = (midLeft ? yL : yR) - rng.int(56, 64);
    if (midLeft) b.pin(PIN_NAME[sM], [L_HANDLE, yM], [d2 + 6, yM]);
    else b.pin(PIN_NAME[sM], [R_HANDLE, yM], [d1 - 6, yM]);
    b.slot(sM, d1, d2, T, yM, rng, 'small');
  }
  b.pin(PIN_NAME[sL], [L_HANDLE, yL], [d1 + 6, yL]);
  b.slot(sL, 30, d1, useMid && midLeft ? yM : T, yL, rng, useMid && midLeft ? 'small' : 'big');
  b.pin(PIN_NAME[sR], [R_HANDLE, yR], [d2 - 6, yR]);
  b.slot(sR, d2, 345, useMid && !midLeft ? yM : T, yR, rng, useMid && !midLeft ? 'small' : 'big');

  const yF0 = Math.max(yL, yR) + rng.int(28, 45);
  const fh = rng.int(70, 95);
  const bx1 = rng.int(112, 128), bx2 = 375 - rng.int(112, 128);
  const yB = yF0 + fh + rng.int(50, 85);
  b.wall(30, yF0, bx1, yF0 + fh, bx1, yB);
  b.wall(345, yF0, bx2, yF0 + fh, bx2, yB);
  if (useBasin) {
    const left = rng.chance(0.5);
    b.pin(sB === 'empty' ? 'san' : PIN_NAME[sB], left ? [L_HANDLE, yB + 2] : [R_HANDLE, yB + 2], left ? [bx2 + 6, yB + 2] : [bx1 - 6, yB + 2]);
    if (sB !== 'empty') b.slot(sB, bx1, bx2, yF0 + fh, yB + 2, rng, 'small');
    b.features.add('basin');
  }
  if (!b.features.has('goal')) return null;
  const roomTop = yB + rng.int(45, 70);
  const slanted = rng.chance(0.4);
  const hx = rng.int(85, 290);
  if (slanted) {
    b.walls[0] = hx < 187 ? [30, T, 30, FLOOR, hx + 60, FLOOR, 345, FLOOR - 70, 345, T] : [30, T, 30, FLOOR - 70, hx - 60, FLOOR, 345, FLOOR, 345, T];
  }
  return b.build('chong', { x: hx, y: 765, room: [30, roomTop, 315, FLOOR + 5 - roomTop] });
}

/** Họ re: vàng ở phòng giữa, chốt chéo dẫn đồ rơi sang hố bên (Chốt Rút, dung nham hoặc hố trống). */
function famRe(rng: Rng, pins: number, gk: 'gold' | 'troop'): GenLevel | null {
  const b = new Builder(gk);
  b.features.add('re');
  const d1 = rng.int(120, 140), d2 = rng.int(235, 250);
  const yM = rng.int(285, 310);
  const extras = pins - 2;
  const extraL = extras >= 1 && (extras === 2 || rng.chance(0.6));
  const extraR = extras === 2 || (extras === 1 && !extraL);

  b.wall(d1, T, d1, yM);
  b.wall(d2, T, d2, yM);
  b.pin('vang', [R_HANDLE, yM], [d1 - 6, yM]);
  b.slot('goal', d1, d2, T, yM, rng);
  const yA = yM - rng.int(18, 30);
  const xE = rng.int(280, 300), yE = yA + rng.int(140, 165);
  b.pin('cheo', [L_HANDLE + 2, yA], [xE, yE]);
  if (extraL) {
    const yL = yA - rng.int(55, 70);
    const s = rng.pick<Slot>(['lava', 'water', 'lava', 'boulder', 'goal']);
    b.pin(PIN_NAME[s], [L_HANDLE, yL], [d1 + 6, yL]);
    b.slot(s, 30, d1, T, yL, rng, 'small');
  }
  if (extraR) {
    const yR = yM - rng.int(55, 70);
    const s = rng.pick<Slot>(['lava', 'water', 'boulder', 'lava']);
    b.pin(PIN_NAME[s], [R_HANDLE, yR], [d2 - 6, yR]);
    b.slot(s, d2, 345, T, yR, rng, 'small');
  }
  // Tường chéo cố định đưa đồ rơi thẳng về phía tướng.
  b.wall(d2 + 10, yE + 40, d2 - 75, yE + 130);
  const dv = d2;
  const pocketTop = rng.int(600, 625);
  b.wall(dv, pocketTop, dv, FLOOR);
  const pocket = rng.pick(['monster', 'monster', 'lava', 'pit'] as const);
  if (pocket === 'monster') { b.monsters.push({ x: rng.int(dv + 35, 312), y: 765 }); b.features.add('monster'); }
  else if (pocket === 'lava') { b.fill('lava', dv, 345, FLOOR - 60, FLOOR, rng.int(14, 20)); b.features.add('lava'); }
  else b.features.add('pit');
  return b.build('re', { x: rng.int(75, 130), y: 765, room: [30, pocketTop - 10, dv - 38, FLOOR + 5 - pocketTop + 10] });
}

/** Họ doc: vàng trái lăn theo dốc qua trạm (gờ Chốt Rút với tảng đá, hoặc hố dung nham với nước), rơi xuống tướng. */
function famDoc(rng: Rng, pins: number, gk: 'gold' | 'troop'): GenLevel | null {
  const b = new Builder(gk);
  b.features.add('doc');
  const station = rng.pick(['go', 'ho'] as const);
  const dG = rng.int(118, 136), yG = rng.int(245, 272);
  b.wall(dG, T, dG, yG);
  b.pin('vang', [L_HANDLE, yG], [dG + 6, yG]);
  b.slot('goal', 30, dG, T, yG, rng);
  const yS0 = yG + rng.int(35, 50);
  const h1 = rng.int(175, 192), h2 = h1 + rng.int(62, 74);
  const yH = rng.int(250, 285);
  b.wall(h1, T, h1, yH);
  b.wall(h2, T, h2, yH);
  b.pin(station === 'go' ? 'da' : 'nuoc', [R_HANDLE, yH], [h1 - 6, yH]);
  let yS1: number;
  if (station === 'go') {
    yS1 = yH + rng.int(115, 150);
    const ledgeEnd = h2 + rng.int(16, 28);
    b.wall(30, yS0, h1 - 15, yS1, ledgeEnd, yS1);
    b.slot('boulder', h1, h2, T, yH, rng);
    b.monsters.push({ x: Math.round((h1 + h2) / 2), y: yS1 - 6 });
    b.features.add('monster');
  } else {
    yS1 = yH + rng.int(110, 140);
    const depth = rng.int(38, 48);
    b.wall(30, yS0, h1 - 5, yS1, h1 - 5, yS1 + depth, h2 + 5, yS1 + depth, h2 + 5, yS1 + rng.int(8, 16));
    b.slot('water', h1, h2, T, yH, rng);
    b.fill('lava', h1 - 5, h2 + 5, yS1 + 4, yS1 + depth, rng.int(12, 18));
    b.features.add('lava');
  }
  let roomTop = yS1 + rng.int(70, 90);
  const extras = pins - 2;
  const slotsR: Slot[] = ['lava', 'water', 'goal', 'lava'];
  const slotsL: Slot[] = ['lava', 'water', 'goal', 'lava'];
  let useR = extras === 2 || (extras === 1 && rng.chance(0.5));
  let useL = extras === 2 || (extras === 1 && !useR);
  if (useR) {
    // Phòng phải trên cùng: đồ rơi xuống nằm trên chốt trạm, rút chốt trạm là đổ luôn xuống phía tướng.
    const yR = yH - rng.int(55, 66);
    const s = rng.pick(slotsR);
    b.wall(h2, T, h2, yR);
    b.pin(PIN_NAME[s], [R_HANDLE, yR], [h2 - 6, yR]);
    b.slot(s, h2, 345, T, yR, rng, 'small');
  }
  if (useL) {
    // Phòng trái dưới dốc: đổ thẳng xuống sàn phía tướng.
    const dX = rng.int(100, 118);
    const slopeAt = yS0 + ((dX - 30) / (h1 - 15 - 30)) * (yS1 - yS0);
    const top = slopeAt + 12;
    const yX = Math.round(top + rng.int(58, 75));
    if (yX - yG < 50) return null;
    const s = rng.pick(slotsL);
    b.wall(dX, slopeAt, dX, yX);
    b.pin(PIN_NAME[s], [L_HANDLE, yX], [dX + 6, yX]);
    b.slot(s, 30, dX, top, yX, rng, 'small');
    roomTop = Math.max(roomTop, yX + 35);
  }
  if (roomTop > 690) return null;
  return b.build('doc', { x: rng.int(255, 300), y: 765, room: [30, roomTop, 315, FLOOR + 5 - roomTop] });
}

/** Lật trái phải: x thành 375 - x. */
export function mirror(lv: LevelDef): LevelDef {
  const mx = (x: number) => 375 - x;
  return {
    ...lv,
    hero: { x: mx(lv.hero.x), y: lv.hero.y, room: [375 - lv.hero.room[0] - lv.hero.room[2], lv.hero.room[1], lv.hero.room[2], lv.hero.room[3]] },
    ...(lv.monsters ? { monsters: lv.monsters.map(m => ({ x: mx(m.x), y: m.y })) } : {}),
    ...(lv.boulders ? { boulders: lv.boulders.map(m => ({ x: mx(m.x), y: m.y })) } : {}),
    walls: lv.walls.map(w => w.map((v, i) => (i % 2 ? v : mx(v)))),
    pins: lv.pins.map(p => ({ id: p.id, a: [mx(p.a[0]), p.a[1]], b: [mx(p.b[0]), p.b[1]] })),
    fills: lv.fills.map(f => ({ ...f, rect: [375 - f.rect[0] - f.rect[2], f.rect[1], f.rect[2], f.rect[3]] }))
  };
}

/** Kiểm hình học: tay cầm cùng phía cách nhau từ 50 px, tổng hạt dưới 150, mọi điểm trong khung chơi. */
export function checkGeometry(lv: LevelDef): string | null {
  const total = lv.fills.reduce((s, f) => s + (f.count ?? 0), 0);
  if (total >= 150) return `nhiều hạt (${total})`;
  for (let i = 0; i < lv.pins.length; i++) {
    for (let j = i + 1; j < lv.pins.length; j++) {
      const a = lv.pins[i]!.a, c = lv.pins[j]!.a;
      if (Math.hypot(a[0] - c[0], a[1] - c[1]) < 50) return `tay cầm ${lv.pins[i]!.id} và ${lv.pins[j]!.id} gần nhau`;
    }
  }
  for (const p of lv.pins) if (p.a[0] > 20 && p.a[0] < 355) return `tay cầm ${p.id} không ở mép`;
  for (const w of lv.walls) for (let i = 0; i < w.length; i += 2) {
    if (w[i]! < 30 || w[i]! > 345 || w[i + 1]! < 150 || w[i + 1]! > 775) return 'tường ra ngoài khung';
  }
  return null;
}

/** Sinh một màn ứng viên có đúng số chốt. Trả null nếu tham số rơi vào chỗ không hợp lệ. */
export function generate(seed: number, pinCount: 2 | 3 | 4): GenLevel | null {
  const rng = new Rng(seed);
  const gk = rng.chance(0.25) ? 'troop' : 'gold';
  const fams = pinCount === 2 ? [famRe, famDoc] : [famChong, famRe, famDoc, famChong];
  const g = rng.pick(fams)(rng, pinCount, gk);
  if (!g || g.level.pins.length !== pinCount) return null;
  // Xáo thứ tự chốt trong dữ liệu để thứ tự khai báo không trùng lời giải.
  rng.shuffle(g.level.pins);
  if (rng.chance(0.5)) { g.level = mirror(g.level); g.features.push('mirror'); }
  if (checkGeometry(g.level)) return null;
  return g;
}

/**
 * Đo số hạt cần cứu tối đa mà một thứ tự rút đưa được tới tướng, bỏ qua chỉ tiêu: dùng để đặt chỉ tiêu cho màn.
 * Bám theo simulate (chờ lắng sau mỗi lần rút) nhưng không dừng khi thiếu vàng hay hết chốt, chỉ dừng khi tướng chết.
 */
export function measure(level: LevelDef, order: string[], settleSeconds = 6): { collected: number; total: number; dead: boolean } {
  const lv: LevelDef = { ...level, goal: { ...level.goal, count: 100000 } };
  const g = new PinGame(lv);
  const DT = 1 / 60;
  const step = () => {
    g.update(DT);
    g.events.length = 0;
    g.world.events.length = 0;
    if (g.status === 'lost' && (g.reason === 'not_enough' || g.reason === 'stuck')) { g.status = 'play'; g.reason = undefined; }
  };
  const settle = (limit: number) => {
    let calm = 0;
    for (let t = 0; t < limit && g.status === 'play'; t += DT) {
      step();
      calm = g.world.maxSpeed() < 30 ? calm + DT : 0;
      if (calm > 0.4 && g.pins.every(p => p.mode === 'in' || p.mode === 'out')) return;
    }
  };
  settle(1);
  for (const id of order) {
    g.pullOut(g.pin(id)!);
    settle(settleSeconds);
  }
  settle(30);
  return { collected: g.collected, total: g.total, dead: g.status === 'lost' };
}

export interface Evaluated {
  ok: boolean;
  why?: string;
  level: LevelDef;
  family: string;
  features: string[];
  wins: string[][];
  orders: number;
  /** Thứ tự thắng ngắn nhất, làm lời giải và gợi ý. */
  solution?: string[];
  /** Có thứ tự nào chạy hai lần ra khác nhau không (vật lý không tất định). */
  nondeterministic?: string[];
}

const key = (o: string[]) => o.join('>');

/**
 * Chạy simulate cho mọi thứ tự, dùng lại kết quả khi màn đã kết thúc trước lần rút tiếp theo: nếu thứ tự O chỉ kịp
 * rút k chốt thì mọi thứ tự chung k chốt đầu với O đều cho cùng kết quả.
 */
export function runAll(level: LevelDef, orders: string[][], settleSeconds: number) {
  const ended = new Map<string, { won: boolean; collected: number }>();
  const out = new Map<string, { won: boolean; collected: number }>();
  for (const o of orders) {
    let hit: { won: boolean; collected: number } | undefined;
    for (let k = 0; k < o.length && !hit; k++) hit = ended.get(key(o.slice(0, k)));
    if (hit) { out.set(key(o), hit); continue; }
    const r = simulate(level, o, 30, settleSeconds);
    const res = { won: r.won, collected: r.collected };
    out.set(key(o), res);
    if (r.pinsPulled.length < o.length) ended.set(key(o.slice(0, r.pinsPulled.length)), res);
  }
  return out;
}

export interface EvalOptions {
  /** Tỉ lệ thứ tự thắng tối đa trên mọi thứ tự. */
  maxWinRatio: number;
  /** Thời gian lắng ngắn để thử người chơi rút nhanh. */
  fastSettle: number;
  /** Thời gian lắng rất ngắn: chỉ kiểm không có thứ tự nào thắng ngoài danh sách. */
  rushSettle: number;
  /** Chỉ tiêu bằng phần này của số hạt nhiều nhất mà một thứ tự cứu được. */
  goalRatio: number;
}

export function evaluate(g: GenLevel, opt: EvalOptions): Evaluated {
  const level = g.level;
  const ids = level.pins.map(p => p.id);
  const orders = allOrders(ids);
  const base = { level, family: g.family, features: g.features, wins: [] as string[][], orders: orders.length };
  const fail = (why: string): Evaluated => ({ ok: false, why, ...base });

  // Đặt chỉ tiêu theo thứ tự cứu được nhiều nhất.
  let best = 0, total = 0;
  for (const o of orders) {
    const m = measure(level, o);
    total = m.total;
    if (!m.dead) best = Math.max(best, m.collected);
  }
  if (best < 15 || best < total * 0.55) return fail(`cứu được ít (${best}/${total})`);
  level.goal = { kind: level.goal.kind, count: Math.max(12, Math.floor(best * opt.goalRatio)) };

  const slow = runAll(level, orders, 6);
  const wins = orders.filter(o => slow.get(key(o))!.won);
  base.wins = wins;
  if (!wins.length) return fail('không có thứ tự thắng');
  if (wins.length / orders.length > opt.maxWinRatio) return fail(`dễ quá (${wins.length}/${orders.length})`);
  const solution = [...wins].sort((a, b) => a.length - b.length)[0]!;
  if (solution.length < Math.min(ids.length - 1, 3) || solution.length < 2) return fail(`lời giải ngắn quá (${key(solution)})`);
  // Rút bừa kiểu ngây thơ: từ trên xuống dưới theo tay cầm, hoặc theo thứ tự id. Màn từ 3 chốt phải thua.
  const topDown = [...level.pins].sort((a, b) => a.a[1] - b.a[1] || a.a[0] - b.a[0]).map(p => p.id);
  if (ids.length >= 3 && [topDown, [...ids].sort()].some(o => slow.get(key(o))!.won)) return fail('rút ngây thơ cũng thắng');
  // Thứ tự khai báo trong dữ liệu cũng không được là thứ tự thắng: đổi chỗ chốt nếu cần.
  if (slow.get(key(ids))!.won) {
    const lose = orders.find(o => o.length === ids.length && !slow.get(key(o))!.won);
    if (!lose) return fail('mọi thứ tự đủ chốt đều thắng');
    level.pins = lose.map(id => level.pins.find(p => p.id === id)!);
  }

  // Người chơi rút nhanh: tập thắng phải y hệt.
  const fast = runAll(level, orders, opt.fastSettle);
  const diff = orders.filter(o => fast.get(key(o))!.won !== slow.get(key(o))!.won);
  if (diff.length) return fail(`rút nhanh đổi kết quả (${diff.map(key).slice(0, 3).join(', ')})`);
  // Rút rất nhanh (gần như liền tay): có thể thua oan, nhưng không được thắng bằng thứ tự ngoài danh sách.
  const rush = runAll(level, orders, opt.rushSettle);
  const extra = orders.filter(o => rush.get(key(o))!.won && !slow.get(key(o))!.won);
  if (extra.length) return fail(`rút liền tay thắng ngoài danh sách (${extra.map(key).slice(0, 3).join(', ')})`);

  // Tất định: chạy lại thứ tự thắng và vài thứ tự thua, so cả thắng thua lẫn số hạt.
  const again = [...wins, ...orders.filter((_, i) => i % 5 === 0)];
  const nondet: string[] = [];
  for (const o of again) {
    const r = simulate(level, o);
    const s = slow.get(key(o))!;
    if (r.won !== s.won || r.collected !== s.collected) nondet.push(key(o));
  }
  if (nondet.length) return { ...base, ok: false, why: 'không tất định', nondeterministic: nondet };
  level.solution = solution;
  return { ...base, ok: true, solution };
}
