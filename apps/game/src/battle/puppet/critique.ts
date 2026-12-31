// Chấm động tác của con rối bằng số đo. Luật lấy từ bộ tự chấm của NANORig Studio (packages/core critique.ts và
// weapon-check.ts: lấy đà, theo đà, thân cùng tham gia, khuỷu không khóa, vũ khí không cắt ngang mặt, mũi vũ khí dẫn đòn), viết
// lại cho bộ xương và máy Puppet của game: đo trên chính Puppet (có aim, IK tay sau, vai bù, lớp phủ), theo giây thật của
// trận, nên số đo đúng với thứ người chơi thấy. Không cần renderer, chạy được trong Node (tools/rig/critique.ts, test).
import { Texture, TextureSource } from 'pixi.js';
import { Puppet } from './Puppet';
import { ANIMS } from './anims';
import { paceOf } from './motion';
import type { AnimDef, AnimName, BoneName, RigDef } from './types';

/** Điểm đo từ atlas (tools/rig/rig_points.py) và cỡ từng khung. */
export interface RigPoints { points: { weaponTip?: [number, number]; backHand?: [number, number] }; size: Record<string, [number, number]> }

export type Code =
  | 'khong_lay_da'     // không vung ngược trước khi ra đòn
  | 'dung_khung'       // vũ khí đứng khựng ngay sau chạm, không theo đà
  | 'chi_tay_dong'     // chỉ tay vung, thân và hông đứng yên
  | 'lech_nhip'        // vũ khí nhanh nhất ở xa mốc chạm
  | 'yeu'              // nhát đánh quá chậm, đọc không ra
  | 'mui_quay_lui'     // mốc chạm mà mũi vũ khí chĩa về sau
  | 'co_tay_gay'       // cổ tay bẻ hết cỡ, cán xuyên ngang nắm tay
  | 'che_mat'          // vũ khí cắt ngang mặt lâu
  | 'giat'             // thân, đầu, chân nhảy cóc trong một khung
  | 'dung_im'          // giữa động tác có quãng không gì nhúc nhích
  | 'nhat_phu_yeu';    // nhát phụ khai trong beats mà không thấy nhát nào

export interface Issue { code: Code; sev: 1 | 2 | 3; t: number; v: number }
export interface Report {
  anim: string; score: number; issues: Issue[];
  /** Độ vung ngược (phần chiều cao), góc thân từ lấy đà tới chạm (độ), quãng hông đi, tốc độ mũi ở chạm (chiều cao mỗi giây). */
  stats: { windup: number; lean: number; hips: number; speed: number; peakAt: number; follow: number; face: number };
  /** Dáng ở lúc lấy đà xa nhất, lúc chạm, và hướng mũi đi vào đòn: để so hai động tác giống nhau tới đâu. */
  sign: number[];
}

const COST = { 1: 5, 2: 12, 3: 25 } as const;
const FPS = 60, DEG = 180 / Math.PI;
const MIN_WINDUP = 0.04, MIN_FOLLOW = 0.18, MIN_LEAN = 8, MIN_HIPS = 0.02, MIN_SPEED = 1.6, LATE = 0.07, POP = 0.085;

type P2 = [number, number];
const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const wrap = (d: number) => d - 360 * Math.round(d / 360);

/** Dựng con rối không cần ảnh: texture rỗng đúng cỡ khung, đủ cho mọi phép tính tư thế. */
export function headlessPuppet(rig: RigDef, pts: RigPoints): Puppet {
  const tex = new Map<string, Texture>();
  const frame = (n: string) => {
    let t = tex.get(n);
    if (!t) {
      const [width, height] = pts.size[n] ?? [8, 8];
      t = new Texture({ source: new TextureSource({ width, height }) });
      tex.set(n, t);
    }
    return t;
  };
  return new Puppet({ ...rig, faces: undefined }, frame, pts.points);
}

interface Frame { t: number; real: number; tip: P2; hand: P2; back: P2; shoulder: P2; elbow: P2; hip: P2; head: P2; torso: number; root: P2; feet: P2[]; wrist: number; sx: number }

const at = (p: Puppet, b: BoneName, x = 0, y = 0): P2 => {
  const m = p.boneMatrix(b);
  return m ? [m.a * x + m.c * y + m.tx, m.b * x + m.d * y + m.ty] : [0, 0];
};

export interface MeasureOpts {
  /** Đà của sim (giây thật từ lúc bắt đầu tới chạm). Bỏ trống thì chạy đúng tốc độ gốc. */
  cast?: number;
  /** Động tác phép, hồi máu, tạo dáng: chỉ chấm giật, đứng im; không đòi vung vũ khí. */
  calm?: boolean;
  /** Đánh xa: mũi vũ khí là chỗ đạn ra, không cần quãng vung dài. */
  ranged?: boolean;
}

/**
 * Chấm animation con rối đang chạy (gọi play trước, kể cả với flow để có lớp phủ và combo). Đi hết animation bằng seek nên
 * không có lò xo: chấm đúng phần khóa, là phần sửa được.
 */
export function critique(p: Puppet, rig: RigDef, pts: RigPoints, o: MeasureOpts = {}): Report {
  const a: AnimDef = p.animDef, name = p.current as string, H = rig.height;
  const hit = a.hit ?? a.duration / 2;
  const cast = o.cast ?? hit, k = cast / hit;
  const pace = paceOf(a, 1 / k), turn = pace.at / pace.before;
  const toReal = (t: number) => (t <= pace.at ? t / pace.before : t <= hit ? turn + (t - pace.at) / pace.after : cast + (t - hit) * (a.chain ? 1 : k));
  const toAnim = (r: number) => (r <= turn ? r * pace.before : r <= cast ? pace.at + (r - turn) * pace.after : hit + (r - cast) / (a.chain ? 1 : k));
  const D = toReal(a.duration);
  const armed = p.hasWeapon;
  const wd = rig.bones.find(b => b.name === 'weapon');
  const tipL: P2 = armed && wd && pts.points.weaponTip ? [pts.points.weaponTip[0] - wd.pivot[0], pts.points.weaponTip[1] - wd.pivot[1]] : [0, 0];
  const fist = (b: 'frontFore' | 'backFore'): P2 => {
    const d = rig.bones.find(x => x.name === b);
    if (!d) return [0, 0];
    if (b === 'backFore' && pts.points.backHand) return [pts.points.backHand[0] - d.pivot[0], pts.points.backHand[1] - d.pivot[1]];
    const s = pts.size[d.frame ?? ''] ?? [40, 60];
    return wd && b === 'frontFore' ? wd.pos : [s[0] / 2 - d.pivot[0], s[1] * 0.78 - d.pivot[1]];
  };
  const fF = fist('frontFore'), fB = fist('backFore');
  const headDef = rig.bones.find(b => b.name === 'head'), hs = pts.size[headDef?.frame ?? ''] ?? [100, 100];
  // Mặt nằm ở phần dưới ảnh đầu (trên là mũ, tóc); lấy tâm cách cổ chừng 38% phần trên cổ.
  const faceUp = -(headDef?.pivot[1] ?? hs[1]) * 0.38, faceR = Math.min(hs[0], hs[1]) * 0.17;

  const grab = (r: number): Frame => {
    const t = Math.min(a.duration, Math.max(0, toAnim(r)));
    p.seek(t);
    const m = p.boneMatrix('torso'), r0 = p.boneMatrix('root')!;
    const hand = at(p, 'frontFore', fF[0], fF[1]);
    const E = at(p, 'frontFore'), tip = armed ? at(p, 'weapon', tipL[0], tipL[1]) : hand;
    const f = Math.atan2(hand[1] - E[1], hand[0] - E[0]), w = Math.atan2(tip[1] - hand[1], tip[0] - hand[0]);
    return {
      t, real: r, tip, hand, back: at(p, 'backFore', fB[0], fB[1]), shoulder: at(p, 'frontArm'), elbow: E, hip: at(p, 'torso'),
      head: at(p, 'head', 0, faceUp), torso: m ? Math.atan2(m.b, m.a) * DEG : 0, root: [r0.tx, r0.ty],
      feet: [at(p, 'frontLeg', 0, 0.2 * H), at(p, 'backLeg', 0, 0.2 * H)], wrist: (w - f) * DEG, sx: r0.a
    };
  };
  const n = Math.max(4, Math.ceil(D * FPS));
  const F: Frame[] = [];
  for (let i = 0; i <= n; i++) F.push(grab(Math.min(D, i / FPS)));
  const rest = F[0]!;
  const issues: Issue[] = [];
  const add = (code: Code, sev: 1 | 2 | 3, t: number, v: number) => issues.push({ code, sev, t: Math.round(t * 1000) / 1000, v: Math.round(v * 1000) / 1000 });
  const ih = Math.min(n - 1, Math.max(1, Math.round(cast * FPS)));

  // Tay nào ra đòn: có vũ khí thì mũi vũ khí; tay không thì nắm đấm đi nhanh hơn quanh mốc chạm. Đòn bằng cả người (húc, đá)
  // thì cả hai nắm đấm chậm: lấy điểm nhanh nhất trong hai chân, đầu.
  const speedOf = (get: (f: Frame) => P2, i: number) => (i <= 0 || i > n ? 0 : dist(get(F[i]!), get(F[i - 1]!)) * FPS / H);
  const cand: Array<(f: Frame) => P2> = armed ? [f => f.tip, f => f.back] : [f => f.hand, f => f.back, f => f.feet[0]!, f => f.feet[1]!, f => f.head];
  const near = (g: (f: Frame) => P2, c: number, w = 5) => {
    let v = 0, j = c;
    for (let i = Math.max(1, c - w); i <= Math.min(n, c + 2); i++) { const s = speedOf(g, i); if (s > v) { v = s; j = i; } }
    return { v, j };
  };
  let main = cand[0]!;
  if (!armed || near(cand[0]!, ih).v < 1) for (const g of cand) if (near(g, ih).v > near(main, ih).v * 1.15) main = g;
  const strike = near(main, ih);

  // Lấy đà: trước nhát, mũi từng lùi ngược hướng đòn bao xa so với chỗ nghỉ hoặc chỗ bắt đầu nhát.
  const measureBlow = (c: number, from: number) => {
    const j = near(main, c).j, q = main(F[j]!), b = main(F[Math.max(0, j - 2)]!), e = main(F[Math.min(n, j + 1)]!);
    let dx = e[0] - b[0], dy = e[1] - b[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    let travel = 0, wi = from;
    for (let i = from; i < j; i++) {
      const v = (q[0] - main(F[i]!)[0]) * dx + (q[1] - main(F[i]!)[1]) * dy;
      if (v > travel) { travel = v; wi = i; }
    }
    const start = (q[0] - main(F[from]!)[0]) * dx + (q[1] - main(F[from]!)[1]) * dy;
    // Cú đâm lấy đà bằng cách rút tay về, mũi vũ khí chỉ hạ xuống ngang: tính cả quãng tay lùi trong nửa sau của đà.
    let near0 = Infinity, back = 0;
    for (let i = j; i >= from; i--) {
      const v = F[i]!.hand[0] * dx + F[i]!.hand[1] * dy;
      near0 = Math.min(near0, v);
      back = Math.max(back, v - near0);
    }
    let lo = Infinity, hi = -Infinity, hx0 = Infinity, hx1 = -Infinity, hy0 = Infinity, hy1 = -Infinity;
    for (let i = wi; i <= Math.min(n, c + 1); i++) {
      const f = F[i]!;
      lo = Math.min(lo, f.torso); hi = Math.max(hi, f.torso);
      hx0 = Math.min(hx0, f.hip[0]); hx1 = Math.max(hx1, f.hip[0]); hy0 = Math.min(hy0, f.hip[1]); hy1 = Math.max(hy1, f.hip[1]);
    }
    return { wi, dx, dy, windup: Math.max(travel - start, back) / H, lean: Math.min(360, hi - lo), hips: Math.hypot(hx1 - hx0, hy1 - hy0) / H };
  };
  const blow = measureBlow(ih, 0);
  let into = 0, after = 0;
  for (let i = 0; i < 3; i++) { into += speedOf(main, strike.j - i); after += speedOf(main, strike.j + 1 + i); }
  const follow = into > 0 ? after / into : 1;

  if (!o.calm && a.hit !== undefined && !a.loop) {
    const min = o.ranged ? MIN_SPEED * 0.5 : MIN_SPEED;
    if (strike.v < min) add('yeu', strike.v < min * 0.5 ? 3 : 2, cast, strike.v);
    else {
      if (blow.windup < MIN_WINDUP) add('khong_lay_da', o.ranged ? 1 : 2, F[strike.j]!.real, blow.windup);
      if (follow < MIN_FOLLOW && !o.ranged && !/thrust|jab|stab|dam/.test(`${name} ${a.like ?? ''}`)) add('dung_khung', 1, F[strike.j]!.real, follow);
      let pk = 0, pi = ih;
      // Khung đầu là lúc hạ vũ khí từ thế đứng vào thế thủ (trong trận còn được trộn tư thế), chưa phải nhát.
      for (let i = Math.max(1, Math.round(ih * 0.35)); i <= Math.min(n, ih + 12); i++) { const s = speedOf(main, i); if (s > pk) { pk = s; pi = i; } }
      const beats = (a.beats ?? []).map(toReal);
      const off = Math.abs(F[pi]!.real - cast);
      if (off > LATE && strike.v < pk * 0.55 && !beats.some(b => Math.abs(b - F[pi]!.real) < LATE + 0.05)) add('lech_nhip', 2, F[pi]!.real, off);
    }
    if (blow.lean < MIN_LEAN && blow.hips < MIN_HIPS) add('chi_tay_dong', 2, cast, blow.lean);
    if (armed) {
      const f = F[ih]!, L = dist(f.tip, f.hand) || 1, fwd = (f.tip[0] - f.hand[0]) / L * Math.sign(f.sx || 1);
      if (fwd < -0.35) add('mui_quay_lui', o.ranged ? 2 : 3, cast, fwd);
      const w = Math.abs(wrap(f.wrist - rest.wrist));
      if (w > 58 && !a.bones.weapon?.spin) add('co_tay_gay', 2, cast, w);
    }
    for (const b of a.beats ?? []) {
      const c = Math.round(toReal(b) * FPS);
      let v = 0;
      for (const g of [main, ...cand, (f: Frame) => f.hip]) v = Math.max(v, near(g, Math.min(n, c), 4).v);
      if (v < 1.1) add('nhat_phu_yeu', 1, b, v);
    }
  }

  // Vũ khí vẽ trên đầu mà cắt ngang mặt.
  let face = 0;
  if (armed) {
    for (const f of F) {
      const vx = f.tip[0] - f.hand[0], vy = f.tip[1] - f.hand[1], L2 = vx * vx + vy * vy || 1;
      const u = Math.min(1, Math.max(0, ((f.head[0] - f.hand[0]) * vx + (f.head[1] - f.hand[1]) * vy) / L2));
      if (Math.hypot(f.hand[0] + vx * u - f.head[0], f.hand[1] + vy * u - f.head[1]) < faceR) face++;
    }
    const idle = (() => { const f = rest, vx = f.tip[0] - f.hand[0], vy = f.tip[1] - f.hand[1], L2 = vx * vx + vy * vy || 1, u = Math.min(1, Math.max(0, ((f.head[0] - f.hand[0]) * vx + (f.head[1] - f.hand[1]) * vy) / L2)); return Math.hypot(f.hand[0] + vx * u - f.head[0], f.hand[1] + vy * u - f.head[1]) < faceR; })();
    if (!idle && face / FPS > 0.2) add('che_mat', face / FPS > 0.4 ? 2 : 1, 0, face / FPS);
  }

  // Giật: hông, đầu, thân nhảy quá xa trong một khung (trừ lúc lật người và lúc lộn, vốn là khóa dày).
  let pop = 0, popT = 0;
  const marks = [cast, ...(a.beats ?? []).map(toReal)];
  const flips = !!a.bones.root?.rot;
  for (let i = 1; i <= n; i++) {
    const f = F[i]!, g = F[i - 1]!;
    if (f.sx * g.sx < 0 || flips) continue;
    // Người rơi xuống đất ở mốc chạm hay nhát phụ thì nhanh là đúng: phần đi xuống ngay trước mốc chỉ tính một nửa.
    const land = marks.some(m => f.real > m - 0.07 && f.real < m + 0.02);
    const go = (x: P2, y: P2) => Math.hypot(x[0] - y[0], (x[1] - y[1]) * (land && x[1] > y[1] ? 0.5 : 1));
    const v = Math.max(go(f.hip, g.hip), go(f.head, g.head)) / H;
    if (v > pop) { pop = v; popT = f.real; }
  }
  if (pop > POP) add('giat', pop > POP * 1.6 ? 3 : 2, popT, pop);

  // Quãng không gì nhúc nhích giữa động tác.
  if (!a.loop) {
    let run = 0, best = 0, end = 0;
    for (let i = 1; i < n; i++) {
      const f = F[i]!, g = F[i - 1]!;
      const v = Math.max(dist(f.tip, g.tip), dist(f.hand, g.hand), dist(f.back, g.back), dist(f.head, g.head), dist(f.hip, g.hip)) * FPS / H;
      run = v < 0.03 ? run + 1 : 0;
      if (run > best) { best = run; end = i; }
    }
    if (best / FPS > 0.16) add('dung_im', best / FPS > 0.3 ? 2 : 1, F[end]!.real, best / FPS);
  }

  const dir = (f: Frame) => {
    const v = (x: P2, y: P2) => { const l = dist(x, y) || 1; return [(y[0] - x[0]) / l, (y[1] - x[1]) / l]; };
    return [...v(f.shoulder, f.hand), ...(armed ? v(f.hand, f.tip) : v(f.hip, f.back)), f.torso / 30, (f.hip[0] - rest.hip[0]) / H * 4, (f.hip[1] - rest.hip[1]) / H * 4, f.sx];
  };
  const score = Math.max(0, 100 - issues.reduce((s, i) => s + COST[i.sev], 0));
  const r2 = (v: number) => Math.round(v * 1000) / 1000;
  return {
    anim: name, score, issues,
    stats: { windup: r2(blow.windup), lean: r2(blow.lean), hips: r2(blow.hips), speed: r2(strike.v), peakAt: r2(F[strike.j]!.real), follow: r2(follow), face: r2(face / FPS) },
    sign: [...dir(F[blow.wi]!), ...dir(F[ih]!), blow.dx, blow.dy].map(r2)
  };
}

/** Hai động tác giống nhau tới đâu: 0 là trùng dáng, trên 1 là khác hẳn. */
export function unlike(a: Report, b: Report): number {
  let s = 0;
  for (let i = 0; i < a.sign.length; i++) s += (a.sign[i]! - b.sign[i]!) ** 2;
  return Math.sqrt(s / a.sign.length) * 1.6;
}

/** Chạy đúng một tên animation (animation có alts tự luân phiên nên gọi lại tới khi trúng). */
export function playExact(p: Puppet, name: AnimName): boolean {
  for (let i = 0; i <= (ANIMS[name].alts?.length ?? 0) + 1; i++) { p.play(name); if (p.current === name) return true; }
  return false;
}
