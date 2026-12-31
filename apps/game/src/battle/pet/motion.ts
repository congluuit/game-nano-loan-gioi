// Động tác Linh Thú dạng thủ tục (không khóa khung): mỗi động tác là hàm của thời gian ghi vào một bộ kênh tư thế cố định. Thuần số,
// không đụng Pixi, nên test được (nhả chiêu đúng windup, không giật khi đổi động tác).
// Lớp: idle luôn chạy theo đồng hồ riêng (thở, lơ lửng, đầu gật trễ nhịp thân, đuôi đung đưa); động tác một lần (enter, cast, happy)
// là độ lệch cộng lên idle và về 0 ở cuối, nên hết động tác là trùng idle, không cần hòa trộn. Đổi động tác giữa chừng thì chụp
// tư thế đang hiện rồi hòa sang động tác mới trong BLEND giây (smoothstep). win, lose lặp tới khi có lệnh khác.
// Nhịp lấy theo nguyên tắc hoạt hình: lấy đà (co mình, ngả ra sau, run nhẹ cuối đà), ra đòn (vượt quá đích rồi bật lại, kéo giãn),
// dư chấn (dao động tắt dần về idle), squash khi tiếp đất, stretch khi bật lên; đầu và đuôi trễ nhịp thân (follow-through).

export type PetAnim = 'idle' | 'enter' | 'cast' | 'win' | 'lose' | 'happy';
export type PetFace = 'idle' | 'cast' | 'blink';

/** Kênh tư thế. Vị trí tính theo đơn vị của con thú cao 380 (PetView nhân theo chiều cao rig), góc radian. */
export const CH = {
  x: 0, y: 1, rot: 2, sx: 3, sy: 4,
  headRot: 5, headX: 6, headY: 7,
  bodyRot: 8, legF: 9, legB: 10,
  wing: 11, tail: 12, tongue: 13, cloud: 14, alpha: 15,
  /** Cánh gập (0 giang như ảnh gốc, 1 gập sát thân), vụt cánh tới trước (0..1). */
  fold: 16, sweep: 17,
  /** Đồng xu: 0 ngậm ở miệng, 1 gắn ngọn lưỡi; độ cao tung (đơn vị 380, âm là lên); xoay (rad); 1 là vẽ trên đầu. */
  coinTip: 18, coinY: 19, coinRot: 20, coinFront: 21,
  /** Góc ngắm của lưỡi so với lúc nghỉ (rad, âm là ngóc lên). */
  tongueAim: 22
} as const;
export const CH_N = 23;
export type ChName = keyof typeof CH;

/** Hồ sơ theo dáng thú. */
export interface KindProfile {
  /** Biên độ lơ lửng (đơn vị 380), 0 là đứng đất. */
  hover: number;
  /** Có cánh vỗ. */
  flap: boolean;
  /** Hệ số ngả người khi lấy đà, vươn khi ra đòn. */
  lean: number;
  /** Hệ số vươn đầu ra trước khi ra đòn (rùa thò cổ). */
  reach: number;
  /** Động tác riêng: bird (gập, giang, vụt cánh, đuôi quạt), toad (đồng xu và lưỡi), turtle (rụt cổ), còn lại dùng chung. */
  style: 'default' | 'bird' | 'toad' | 'turtle';
}

export const KINDS: Record<string, KindProfile> = {
  quad: { hover: 0, flap: false, lean: 1, reach: 1, style: 'default' },
  bird: { hover: 0, flap: true, lean: 0.7, reach: 1, style: 'bird' },
  toad: { hover: 0, flap: false, lean: 0.6, reach: 0.6, style: 'toad' },
  dog: { hover: 9, flap: false, lean: 1, reach: 1, style: 'default' },
  turtle: { hover: 0, flap: false, lean: 0.5, reach: 2.4, style: 'turtle' }
};

/** Thời gian hòa trộn khi đổi động tác giữa chừng (giây). */
export const BLEND = 0.2;
/** Đồng xu đang bay cao mà bị ngắt thì rơi về miệng chậm hơn (giây). */
export const BLEND_COIN = 0.4;
/** Cast: giây ra đòn sau mốc nhả, giây dư chấn về idle. */
export const CAST_STRIKE = 0.16;
export const CAST_RECOVER = 0.62;
export const ENTER_DUR = 0.75;
/** Cú bật ra đòn bắt đầu trước mốc nhả chừng này (giây), tối đa 30% windup. */
export const CAST_LEAD = 0.08;

/** Giây động tác bắt đầu cú bật ra đòn của cast có windup w. */
export function castSnapAt(w: number) {
  return Math.max(0.03, w - Math.min(CAST_LEAD, w * 0.3));
}
export const HAPPY_DUR = 1.5;

const TAU = Math.PI * 2;
const ad = (p: Float32Array, i: number, v: number) => { p[i] = p[i]! + v; };
const mu = (p: Float32Array, i: number, v: number) => { p[i] = p[i]! * v; };
const clamp01 = (u: number) => (u < 0 ? 0 : u > 1 ? 1 : u);
const smooth = (u: number) => u * u * (3 - 2 * u);
const inOutSine = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * u);
const outCubic = (u: number) => 1 - (1 - u) * (1 - u) * (1 - u);
function outBack(u: number, k = 1.9) {
  const v = u - 1;
  return 1 + (k + 1) * v * v * v + k * v * v;
}
/** Dư chấn: 1 ở u = 0, dao động tắt dần, đúng 0 ở u = 1 (đạo hàm cũng gần 0). */
function settle(u: number) {
  const w = 1 - u;
  return Math.exp(-3.2 * u) * Math.cos(2.4 * Math.PI * u) * w * w;
}

/** Ghi tư thế nghỉ (mọi độ lệch 0, tỉ lệ và alpha 1). */
export function restPose(p: Float32Array) {
  p.fill(0);
  p[CH.sx] = 1;
  p[CH.sy] = 1;
  p[CH.alpha] = 1;
}

/** Lớp idle theo đồng hồ t (giây). */
export function idlePose(p: Float32Array, t: number, k: KindProfile) {
  restPose(p);
  const b = Math.sin((TAU * t) / 2.1);
  const b2 = Math.sin((TAU * t) / 2.1 - 0.9);   // đầu trễ nhịp thân
  p[CH.sy] = 1 + 0.028 * b;
  p[CH.sx] = 1 - 0.014 * b;
  p[CH.bodyRot] = 0.012 * Math.sin((TAU * t) / 2.1 - 0.4);
  p[CH.headRot] = 0.04 * b2;
  p[CH.headY] = 1.6 * b2;
  p[CH.tail] = 0.2 * Math.sin((TAU * t) / 2.9) + 0.06 * Math.sin((TAU * t) / 1.1);
  if (k.hover) {
    const h = 0.5 + 0.5 * Math.sin((TAU * t) / 2.6);
    p[CH.y] = -k.hover * (0.6 + h);
    p[CH.cloud] = k.hover * 0.7 * (0.6 + h);   // mây nhấp ít hơn thân
  }
  if (k.style === 'bird') {
    // Chim nghỉ: cánh gập sát thân, lắc người qua lại, đuôi quạt ngoáy như đuôi hổ.
    const w = Math.sin((TAU * t) / 1.5);
    p[CH.fold] = 1;
    p[CH.wing] = 0.04 * Math.sin((TAU * t) / 1.5 - 0.7);
    ad(p, CH.bodyRot, 0.035 * w);
    ad(p, CH.x, 2.5 * w);
    ad(p, CH.headRot, -0.03 * w);
    p[CH.tail] = 0.32 * Math.sin((TAU * t) / 1.25) + 0.08 * Math.sin((TAU * t) / 0.55);
  } else if (k.flap) p[CH.wing] = 0.1 * Math.sin((TAU * t) / 1.3);
  if (k.style === 'toad') p[CH.coinRot] = 0.04 * Math.sin((TAU * t) / 1.7);
}

/** Độ lệch của động tác một lần, cộng lên idle (tỉ lệ thì nhân). Trả false khi động tác đã xong. */
function castOffset(p: Float32Array, t: number, w: number, k: KindProfile): boolean {
  // Cú bật bắt đầu sớm hơn mốc nhả CAST_LEAD giây: lúc nhả (VFX bay ra) là lúc thân đang vươn nhanh nhất, miệng đã há.
  const A = castSnapAt(w);
  let charge = 0, strike = 0;
  if (t < A) charge = inOutSine(t / A);
  else if (t < A + CAST_STRIKE) {
    const u = (t - A) / CAST_STRIKE;
    strike = outBack(u, 2.2);
    charge = 1 - smooth(u);
  } else if (t < A + CAST_STRIKE + CAST_RECOVER) {
    strike = settle((t - A - CAST_STRIKE) / CAST_RECOVER);
  } else return false;
  // Run nhẹ ở 25% cuối đà.
  const shiver = t < A && t / A > 0.75 ? Math.sin(t * 75) * ((t / A - 0.75) / 0.25) : 0;
  ad(p, CH.x, (-10 * charge + 15 * strike) * k.lean + shiver * 1.2);
  ad(p, CH.y, 2 * charge - 4 * strike);
  mu(p, CH.sx, 1 + 0.06 * charge - 0.06 * strike);
  mu(p, CH.sy, 1 - 0.09 * charge + 0.09 * strike);
  ad(p, CH.bodyRot, -0.07 * charge + 0.06 * strike);
  ad(p, CH.headRot, -0.16 * charge + 0.14 * strike);
  ad(p, CH.headX, (-4 * charge + 9 * strike) * k.reach);
  ad(p, CH.headY, 2 * charge - 3 * strike);
  ad(p, CH.legF, 0.14 * charge - 0.18 * strike);
  ad(p, CH.legB, -0.07 * charge + 0.1 * strike);
  ad(p, CH.tail, 0.55 * charge - 0.35 * strike);
  ad(p, CH.tongue, strike > 0 ? Math.min(1, strike * 1.15) : 0);
  if (k.style === 'bird') {
    // Lấy đà: giang cánh, ngả cánh ra sau. Ra đòn: vụt hai cánh tới trước ngang người. Dư chấn gập lại.
    ad(p, CH.fold, -clamp01(charge + Math.abs(strike)));
    ad(p, CH.wing, -0.35 * charge);
    ad(p, CH.sweep, strike);
    ad(p, CH.tail, 0.3 * charge);
  } else if (k.flap) ad(p, CH.wing, -0.6 * charge + 0.8 * strike);
  if (k.style === 'toad') {
    // Đồng xu gắn ngọn lưỡi bay ra theo dây lưỡi, lưỡi rút về thì xu về miệng.
    const tip = t < A ? 0 : t < A + CAST_STRIKE ? smooth(clamp01((t - A) / (CAST_STRIKE * 0.5)))
      : 1 - smooth(clamp01(((t - A - CAST_STRIKE) / CAST_RECOVER) * 1.6));
    ad(p, CH.coinTip, tip);
    ad(p, CH.coinFront, tip > 0.02 ? 1 : 0);
    // Dư chấn miệng còn há rộng: xu về tựa môi dưới (thấp hơn chỗ ngậm), ngậm lại thì lên chỗ cũ.
    if (t >= A + CAST_STRIKE) ad(p, CH.coinY, 12 * Math.sin(Math.PI * clamp01((t - A - CAST_STRIKE) / (CAST_RECOVER * 0.75))));
    ad(p, CH.coinRot, tip * 0.6 * Math.sin(t * 30));
  }
  if (k.style === 'turtle') ad(p, CH.headRot, 0.05 * strike);
  return true;
}

function enterOffset(p: Float32Array, t: number, k: KindProfile): boolean {
  if (t >= ENTER_DUR) return false;
  const u = t / ENTER_DUR;
  const pop = outBack(clamp01(u / 0.55), 1.7);
  const land = u > 0.55 ? Math.sin((Math.PI * (u - 0.55)) / 0.45) * (1 - u) * 2.2 : 0;
  mu(p, CH.sx, Math.max(0, pop) * (1 + 0.14 * land));
  mu(p, CH.sy, Math.max(0, pop) * (1 - 0.14 * land));
  ad(p, CH.y, -70 * (1 - outCubic(clamp01(u / 0.55))));
  mu(p, CH.alpha, clamp01(t / 0.12));
  ad(p, CH.headRot, -0.18 * (1 - u) * Math.cos(u * 9));
  ad(p, CH.tail, 0.5 * (1 - u) * Math.sin(t * 14));
  if (k.style === 'bird') {
    // Xuất hiện giang cánh, vẫy vài cái rồi gập lại.
    ad(p, CH.fold, -(1 - smooth(clamp01((u - 0.55) / 0.45))));
    ad(p, CH.wing, 0.4 * Math.sin(t * 19) * (1 - smooth(clamp01((u - 0.4) / 0.6))));
  }
  if (k.style === 'toad') {
    // Há miệng, xu tụt xuống tựa môi dưới trong khoang miệng, rung lắc chực rớt rồi ngậm lại.
    const env = Math.sin(Math.PI * clamp01((t - 0.12) / 0.5));
    ad(p, CH.coinY, 12 * env);
    ad(p, CH.coinRot, 0.3 * Math.sin(t * 27) * env);
  }
  return true;
}

function happyOffset(p: Float32Array, t: number, k: KindProfile): boolean {
  if (t >= HAPPY_DUR) return false;
  const fade = 1 - smooth(clamp01((t - HAPPY_DUR + 0.35) / 0.35));
  const ph = (TAU * t) / 0.5;
  const hop = Math.max(0, Math.sin(ph)) * (1 - t / HAPPY_DUR * 0.5);
  const sq = Math.max(0, -Math.sin(ph));
  ad(p, CH.y, -16 * hop * fade);
  mu(p, CH.sy, 1 + (0.06 * hop - 0.08 * sq) * fade);
  mu(p, CH.sx, 1 + (-0.04 * hop + 0.06 * sq) * fade);
  ad(p, CH.headRot, 0.13 * Math.sin((TAU * t) / 0.5 + 0.8) * fade);
  ad(p, CH.tail, 0.7 * Math.sin((TAU * t) / 0.3) * fade);
  if (k.style === 'bird') {
    // Vỗ cánh, vẫy đuôi liên tục.
    ad(p, CH.fold, -(0.55 + 0.45 * Math.sin((TAU * t) / 0.3)) * fade);
    ad(p, CH.wing, 0.35 * Math.sin((TAU * t) / 0.3 - 0.6) * fade);
    ad(p, CH.tail, 0.42 * Math.sin((TAU * t) / 0.25) * fade);
  } else if (k.flap) ad(p, CH.wing, 0.45 * Math.sin((TAU * t) / 0.35) * fade);
  if (k.style === 'toad') ad(p, CH.coinRot, 0.3 * Math.sin((TAU * t) / 0.25) * fade);
  return true;
}

function winOffset(p: Float32Array, t: number, k: KindProfile) {
  const ph = (TAU * t) / 0.9;
  const hop = Math.max(0, Math.sin(ph));
  const sq = Math.max(0, -Math.sin(ph));
  const ramp = smooth(clamp01(t / 0.3));
  ad(p, CH.y, -24 * hop * ramp);
  mu(p, CH.sy, 1 + (0.07 * hop - 0.1 * sq) * ramp);
  mu(p, CH.sx, 1 + (-0.05 * hop + 0.07 * sq) * ramp);
  ad(p, CH.headRot, -0.12 * ramp);
  ad(p, CH.tail, (0.4 + 0.5 * Math.sin((TAU * t) / 0.45)) * ramp);
  ad(p, CH.legF, -0.12 * hop * ramp);
  ad(p, CH.legB, 0.1 * hop * ramp);
  if (k.style === 'bird') {
    ad(p, CH.fold, -0.85 * ramp);
    ad(p, CH.wing, 0.55 * Math.sin((TAU * t) / 0.3) * ramp);
  } else if (k.flap) ad(p, CH.wing, (0.3 + 0.5 * Math.sin((TAU * t) / 0.3)) * ramp);
}

/** Cóc thắng (lặp TOAD_WIN giây): ngóc lưỡi lên trời, búng đồng xu lên cao xoay tròn, rơi lại vào miệng. */
export const TOAD_WIN = 1.5;
function toadWinOffset(p: Float32Array, t: number) {
  const ramp = smooth(clamp01(t / 0.25));
  const v = t % TOAD_WIN;
  const flick = clamp01(v / 0.2);
  const aim = v < 0.55 ? smooth(clamp01(v / 0.12)) : 1 - smooth(clamp01((v - 0.55) / 0.3));
  ad(p, CH.tongueAim, -1.35 * aim * ramp);
  const tongue = v < 0.2 ? outCubic(flick) : 1 - smooth(clamp01((v - 0.2) / 0.25));
  ad(p, CH.tongue, tongue * ramp);
  const s = clamp01((v - 0.2) / 0.95);
  ad(p, CH.coinTip, (v < 0.2 ? smooth(flick) : 1 - smooth(s)) * ramp);
  ad(p, CH.coinY, -175 * 4 * s * (1 - s) * ramp);
  ad(p, CH.coinRot, TAU * 2 * smooth(s) * ramp);
  ad(p, CH.coinFront, v < 1.15 && ramp > 0.5 ? 1 : 0);
  // Bật người khi búng, nhún khi xu rơi vào miệng.
  const catchK = Math.sin(Math.PI * clamp01((v - 1.12) / 0.3));
  ad(p, CH.y, (-10 * Math.sin(Math.PI * flick) + 4 * catchK) * ramp);
  mu(p, CH.sy, 1 + (0.05 * Math.sin(Math.PI * flick) - 0.07 * catchK) * ramp);
  mu(p, CH.sx, 1 + 0.05 * catchK * ramp);
  ad(p, CH.headRot, -0.14 * aim * ramp);
}

function loseOffset(p: Float32Array, t: number, k: KindProfile) {
  const e = outCubic(clamp01(t / 0.6));
  const sigh = Math.sin((TAU * t) / 3.2);
  mu(p, CH.sy, 1 - 0.1 * e + 0.02 * sigh * e);
  mu(p, CH.sx, 1 + 0.05 * e);
  ad(p, CH.y, 3 * e - (k.hover ? k.hover * 0.6 * e : 0));
  ad(p, CH.headRot, 0.24 * e);
  ad(p, CH.headY, 6 * e);
  ad(p, CH.bodyRot, 0.03 * e);
  ad(p, CH.tail, -0.6 * e);
  // Chim: đuôi quạt chỉ rủ nhẹ (rủ như hổ thì xuyên đất), cánh ép sát.
  if (k.style === 'bird') { ad(p, CH.tail, 0.3 * e); ad(p, CH.wing, 0.06 * e); }
  else if (k.flap) ad(p, CH.wing, 0.45 * e);
  if (k.style === 'toad') { ad(p, CH.coinY, 5 * e); ad(p, CH.coinRot, 0.25 * e); }
  if (k.style === 'turtle') { ad(p, CH.headX, -14 * e); ad(p, CH.headRot, -0.12 * e); }
}

/** Mặt (ảnh đầu) theo động tác, null là để lớp chớp mắt tự quyết. */
function faceOf(anim: PetAnim, t: number, w: number, k: KindProfile): PetFace | null {
  switch (anim) {
    case 'cast': { const a = castSnapAt(w); return t >= a - 0.04 && t < a + CAST_STRIKE + 0.35 ? 'cast' : null; }
    case 'win':
      if (k.style === 'toad') return t % TOAD_WIN < 1.15 ? 'cast' : 'idle';
      return Math.sin((TAU * t) / 0.9) > 0.35 ? 'cast' : 'idle';
    case 'lose': return 'blink';
    case 'happy': return t > 0.1 && t < HAPPY_DUR - 0.3 && Math.sin((TAU * t) / 0.5) > -0.2 ? 'blink' : null;
    case 'enter':
      if (k.style === 'toad') return t > 0.1 && t < 0.62 ? 'cast' : null;
      return t > 0.45 && t < 0.7 ? 'cast' : null;
    default: return null;
  }
}

/**
 * Bộ máy động tác của một con: play, update(dt), đọc pose và face. Không cấp phát mỗi khung.
 * Cast: onRelease gọi đúng một lần ở khung thời gian động tác vượt windup (tính từ lúc play, nhân speed).
 */
export class PetMotion {
  readonly pose = new Float32Array(CH_N);
  private cur = new Float32Array(CH_N);
  private from = new Float32Array(CH_N);
  anim: PetAnim = 'idle';
  /** Thời gian của động tác hiện tại (giây động tác). */
  t = 0;
  /** Đồng hồ lớp idle (không bao giờ đặt lại, để đổi động tác không làm nhịp thở nhảy). */
  idleT = 0;
  windup = 0.6;
  speed = 1;
  face: PetFace = 'idle';
  private blendT = BLEND_COIN;
  private released = true;
  private onRelease: (() => void) | null = null;
  private blinkIn = 2.5;
  private blinkT = 0;
  private rand: () => number;

  constructor(readonly kind: KindProfile, rand: () => number = Math.random) {
    this.rand = rand;
    this.blinkIn = 1.5 + 2.5 * rand();
    idlePose(this.pose, 0, kind);
  }

  play(anim: PetAnim, opts: { windup?: number; speed?: number; onRelease?: () => void } = {}) {
    // Chụp tư thế đang hiện để hòa sang động tác mới; idle sau một động tác đã xong thì không cần (độ lệch đã về 0).
    // enter thì không hòa: con thú phải hiện ra từ không.
    this.from.set(this.pose);
    this.blendT = anim === 'enter' ? BLEND_COIN : 0;
    this.anim = anim;
    this.t = 0;
    this.speed = opts.speed ?? 1;
    this.windup = Math.max(0, opts.windup ?? 0.6);
    this.onRelease = opts.onRelease ?? null;
    this.released = anim !== 'cast';
    if (anim === 'cast' && this.windup <= 0) this.fireRelease();
  }

  /** Giây động tác còn tới lúc nhả chiêu (null khi không đang lấy đà). */
  releaseIn(): number | null {
    return this.anim === 'cast' && !this.released ? Math.max(0, this.windup - this.t) / this.speed : null;
  }

  private fireRelease() {
    this.released = true;
    const f = this.onRelease;
    this.onRelease = null;
    f?.();
  }

  update(dt: number) {
    const dta = dt * this.speed;
    this.idleT += dt;
    const prevT = this.t;
    this.t += dta;
    if (!this.released && prevT < this.windup && this.t >= this.windup) this.fireRelease();

    const c = this.cur;
    idlePose(c, this.idleT, this.kind);
    let alive = true;
    switch (this.anim) {
      case 'cast': alive = castOffset(c, this.t, this.windup, this.kind); break;
      case 'enter': alive = enterOffset(c, this.t, this.kind); break;
      case 'happy': alive = happyOffset(c, this.t, this.kind); break;
      case 'win': if (this.kind.style === 'toad') toadWinOffset(c, this.t); else winOffset(c, this.t, this.kind); break;
      case 'lose': loseOffset(c, this.t, this.kind); break;
      default: break;
    }
    let face = faceOf(this.anim, this.t, this.windup, this.kind);
    if (!alive) {
      // Động tác một lần đã xong: độ lệch đã về 0 nên idle trùng khít, đổi thẳng không cần hòa.
      if (!this.released) this.fireRelease();
      this.anim = 'idle';
      this.t = 0;
      face = null;
    }

    if (this.blendT < BLEND_COIN) {
      this.blendT += dt;
      const b = smooth(clamp01(this.blendT / BLEND));
      const bc = smooth(clamp01(this.blendT / BLEND_COIN));
      for (let i = 0; i < CH_N; i++) {
        const k = i === CH.coinY || i === CH.coinTip || i === CH.coinRot ? bc : b;
        this.pose[i] = this.from[i]! + (c[i]! - this.from[i]!) * k;
      }
    } else this.pose.set(c);

    // Chớp mắt khi mặt rảnh.
    if (this.blinkT > 0) this.blinkT -= dt;
    else {
      this.blinkIn -= dt;
      if (this.blinkIn <= 0) {
        this.blinkT = 0.13;
        this.blinkIn = 2.2 + 2.8 * this.rand();
      }
    }
    this.face = face ?? (this.blinkT > 0 ? 'blink' : 'idle');
  }
}
