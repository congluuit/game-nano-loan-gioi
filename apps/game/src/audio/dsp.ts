// Bộ xử lý tín hiệu tối giản để sinh âm bằng code. Không đụng DOM nên chạy được trong Web Worker và trong Node.
// Mọi hàm ghi cộng dồn vào một Float32Array mono ở tần số lấy mẫu SR. Thời gian tính bằng giây.
// Ý tưởng lớp âm (thump, whoosh, partials) giống cách sfxr, ZzFX làm, nhưng tự viết lại để âm dày và có lực hơn.

export const SR = 32000;

export type Rand = () => number;
export type Fn = (t: number) => number;
export type Wave = 'sine' | 'tri' | 'saw' | 'square';

/** mulberry32: nhẹ, đủ tốt cho nhiễu âm thanh, cùng seed thì ra cùng âm trên mọi máy. */
export function makeRand(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const samples = (sec: number) => Math.max(1, Math.round(sec * SR));
export const buffer = (sec: number) => new Float32Array(samples(sec));
export const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const dbGain = (db: number) => Math.pow(10, db / 20);
const TAU = Math.PI * 2;

// Đường bao và đường tần số

/** Lên tuyến tính trong a giây rồi tắt dần theo hàm mũ với hằng số thời gian tau. */
export const ad = (a: number, tau: number): Fn => t => (t < a ? t / a : Math.exp(-(t - a) / tau));
/** Lên trong a giây, giữ tới hold, rồi tắt dần tuyến tính trong rel giây. */
export const ahr = (a: number, hold: number, rel: number): Fn => t =>
  t < a ? t / a : t < hold ? 1 : Math.max(0, 1 - (t - hold) / rel);
/** Rơi từ f0 về f1 theo hàm mũ (kiểu trống kick). */
export const drop = (f0: number, f1: number, tau: number): Fn => t => f1 + (f0 - f1) * Math.exp(-t / tau);
/** Trượt theo thang log từ f0 tới f1 trong dur giây. */
export const glide = (f0: number, f1: number, dur: number): Fn => t => f0 * Math.pow(f1 / f0, Math.min(1, t / dur));
/** Vồng lên rồi tắt: đỉnh ở phần peak (0..1) của dur. */
export const swell = (dur: number, peak: number): Fn => t => {
  const p = dur * peak;
  if (t < p) { const u = t / p; return u * u; }
  return Math.max(0, Math.pow(Math.max(0, 1 - (t - p) / (dur - p)), 1.6));
};

// Bộ lọc

export type FilterType = 'lp' | 'hp' | 'bp' | 'peak' | 'hshelf';
export interface FilterSpec { type: FilterType; f: number | Fn; q?: number; db?: number }

/** Biquad theo công thức RBJ. Tần số có thể đổi theo thời gian, hệ số tính lại mỗi 16 mẫu cho rẻ. */
export class Biquad {
  private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  constructor(private type: FilterType, f: number, private q = 0.707, private db = 0) { this.set(f); }
  set(f: number) {
    const w = TAU * Math.min(Math.max(f, 10), SR * 0.49) / SR;
    const cw = Math.cos(w), sw = Math.sin(w);
    const alpha = sw / (2 * this.q);
    let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
    switch (this.type) {
      case 'lp': b1 = 1 - cw; b0 = b2 = b1 / 2; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
      case 'hp': b1 = -(1 + cw); b0 = b2 = (1 + cw) / 2; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
      case 'bp': b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
      case 'peak': {
        const A = Math.pow(10, this.db / 40);
        b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A; break;
      }
      case 'hshelf': {
        const A = Math.pow(10, this.db / 40), s = 2 * Math.sqrt(A) * alpha;
        b0 = A * ((A + 1) + (A - 1) * cw + s); b1 = -2 * A * ((A - 1) + (A + 1) * cw); b2 = A * ((A + 1) + (A - 1) * cw - s);
        a0 = (A + 1) - (A - 1) * cw + s; a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - s; break;
      }
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  run(x: number) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/** Lọc tại chỗ một đoạn [from, from + n) của buf. */
export function filter(buf: Float32Array, spec: FilterSpec, from = 0, n = buf.length - from) {
  const fixed = typeof spec.f === 'number';
  const fn = spec.f as Fn;
  const bq = new Biquad(spec.type, fixed ? (spec.f as number) : fn(0), spec.q ?? 0.707, spec.db ?? 0);
  for (let i = 0; i < n; i++) {
    if (!fixed && (i & 15) === 0) bq.set(fn(i / SR));
    buf[from + i] = bq.run(buf[from + i]!);
  }
  return buf;
}

// Nguồn âm

function polyblep(p: number, dt: number) {
  if (p < dt) { p /= dt; return p + p - p * p - 1; }
  if (p > 1 - dt) { p = (p - 1) / dt; return p * p + p + p + 1; }
  return 0;
}

export interface OscOpts {
  wave?: Wave;
  gain?: number;
  /** Điều chế pha: tần số mod = f * ratio, độ sâu index (radian). Cho tiếng phép thuật, chuông kim loại. */
  fm?: { ratio: number; index: number | Fn };
  /** Rung (vibrato): tần số Hz và độ lệch tương đối, ví dụ 0.006 là 0,6%. */
  vib?: { rate: number; depth: number; delay?: number };
}

/** Bộ dao động có chống răng cưa (polyBLEP) cho saw, square. */
export function osc(out: Float32Array, at: number, dur: number, freq: number | Fn, amp: Fn, o: OscOpts = {}) {
  const i0 = samples(at), n = Math.min(samples(dur), out.length - i0);
  const wave = o.wave ?? 'sine', g = o.gain ?? 1;
  const ff = typeof freq === 'number' ? () => freq : freq;
  let ph = 0, mph = 0, vph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let f = ff(t);
    if (o.vib) {
      const fadeIn = o.vib.delay ? Math.min(1, t / o.vib.delay) : 1;
      vph += o.vib.rate / SR;
      f *= 1 + Math.sin(TAU * vph) * o.vib.depth * fadeIn;
    }
    let p = ph;
    if (o.fm) {
      mph += (f * o.fm.ratio) / SR; mph -= Math.floor(mph);
      const idx = typeof o.fm.index === 'number' ? o.fm.index : o.fm.index(t);
      p += (idx * Math.sin(TAU * mph)) / TAU;
      p -= Math.floor(p);
    }
    const dt = f / SR;
    let s: number;
    switch (wave) {
      case 'sine': s = Math.sin(TAU * p); break;
      case 'tri': s = p < 0.5 ? 4 * p - 1 : 3 - 4 * p; break;
      case 'saw': s = 2 * p - 1 - polyblep(p, dt); break;
      case 'square': s = (p < 0.5 ? 1 : -1) + polyblep(p, dt) - polyblep((p + 0.5) % 1, dt); break;
    }
    out[i0 + i]! += s * amp(t) * g;
    ph += dt; ph -= Math.floor(ph);
  }
  return out;
}

export interface NoiseOpts { gain?: number; filter?: FilterSpec | FilterSpec[]; color?: 'white' | 'pink' | 'brown' }

/** Nhiễu có đường bao và chuỗi bộ lọc. Pink cho tiếng xè dày, brown cho tiếng ầm. */
export function noise(out: Float32Array, at: number, dur: number, amp: Fn, rand: Rand, o: NoiseOpts = {}) {
  const i0 = samples(at), n = Math.min(samples(dur), out.length - i0);
  const tmp = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, br = 0;
  for (let i = 0; i < n; i++) {
    const w = rand() * 2 - 1;
    let s = w;
    if (o.color === 'pink') {
      b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
      s = (b0 + b1 + b2 + w * 0.1848) * 0.25;
    } else if (o.color === 'brown') {
      br = (br + 0.02 * w) / 1.02; s = br * 3.5;
    }
    tmp[i] = s;
  }
  const specs = o.filter ? (Array.isArray(o.filter) ? o.filter : [o.filter]) : [];
  for (const sp of specs) filter(tmp, sp);
  const g = o.gain ?? 1;
  for (let i = 0; i < n; i++) out[i0 + i]! += tmp[i]! * amp(i / SR) * g;
  return out;
}

/** Cú thịch: sine rơi tần số nhanh, lõi của mọi đòn có lực. click thêm một tiếng tách rất ngắn ở đầu. */
export function thump(out: Float32Array, at: number, o: { f0: number; f1: number; sweep: number; decay: number; gain?: number; attack?: number; click?: number }, rand?: Rand) {
  osc(out, at, Math.min(o.decay * 7 + 0.02, out.length / SR - at), drop(o.f0, o.f1, o.sweep), ad(o.attack ?? 0.0015, o.decay), { gain: o.gain ?? 1 });
  if (o.click && rand) noise(out, at, 0.012, ad(0.0003, 0.0025), rand, { gain: o.click, filter: { type: 'hp', f: 2500 } });
  return out;
}

/** Tổng các họa âm tắt dần riêng: lưỡi kiếm ngân, chuông, cồng. list: [tần số, biên độ, tau]. */
export function partials(out: Float32Array, at: number, list: readonly (readonly [number, number, number])[], o: { gain?: number; attack?: number; dur?: number } = {}) {
  const g = o.gain ?? 1;
  for (const [f, a, tau] of list) {
    const dur = Math.min(o.dur ?? tau * 6, out.length / SR - at);
    if (f < SR / 2) osc(out, at, dur, f, ad(o.attack ?? 0.001, tau), { gain: a * g });
  }
  return out;
}

/** Tiếng gió vụt: nhiễu qua lọc dải có tâm trượt từ f0 tới f1, to dần rồi tắt. */
export function whoosh(out: Float32Array, at: number, o: { dur: number; f0: number; f1: number; q?: number; gain?: number; peak?: number }, rand: Rand) {
  return noise(out, at, o.dur, swell(o.dur, o.peak ?? 0.6), rand, {
    gain: o.gain ?? 1, color: 'pink', filter: { type: 'bp', f: glide(o.f0, o.f1, o.dur), q: o.q ?? 1.4 }
  });
}

/** Tiếng lách tách (lửa, sỏi đá): xung ngắn ngẫu nhiên với mật độ rate mỗi giây. */
export function crackle(out: Float32Array, at: number, dur: number, rate: number, amp: Fn, rand: Rand, o: { gain?: number; f?: number; q?: number } = {}) {
  const i0 = samples(at), n = Math.min(samples(dur), out.length - i0);
  const tmp = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (rand() < rate / SR) {
      const a = (0.4 + rand() * 0.6) * (rand() < 0.5 ? -1 : 1), l = 2 + Math.floor(rand() * 14);
      for (let k = 0; k < l && i + k < n; k++) tmp[i + k]! += a * Math.exp(-k / 3) * (rand() * 2 - 1);
    }
  }
  filter(tmp, { type: 'bp', f: o.f ?? 2500, q: o.q ?? 0.8 });
  const g = o.gain ?? 1;
  for (let i = 0; i < n; i++) out[i0 + i]! += tmp[i]! * amp(i / SR) * g;
  return out;
}

/**
 * Dây gảy Karplus-Strong (tiếng đàn tranh, đàn nguyệt). Có allpass phân số để đúng cao độ.
 * bright 0..1: độ sáng lúc gảy. decay gần 1: ngân lâu.
 */
export function pluck(out: Float32Array, at: number, freq: number, dur: number, rand: Rand, o: { bright?: number; decay?: number; gain?: number } = {}) {
  const i0 = samples(at), n = Math.min(samples(dur), out.length - i0);
  const period = SR / freq - 0.5;
  const N = Math.max(2, Math.floor(period));
  const frac = period - N;
  const C = (1 - frac) / (1 + frac);
  const line = new Float32Array(N);
  const bright = o.bright ?? 0.6;
  let lp = 0;
  for (let i = 0; i < N; i++) { lp += (rand() * 2 - 1 - lp) * (0.15 + bright * 0.85); line[i] = lp; }
  let mean = 0; for (let i = 0; i < N; i++) mean += line[i]!; mean /= N;
  for (let i = 0; i < N; i++) line[i]! -= mean;
  const decay = o.decay ?? 0.996, g = o.gain ?? 1;
  let idx = 0, apX = 0, apY = 0;
  for (let i = 0; i < n; i++) {
    const y = line[idx]!;
    const nx = line[(idx + 1) % N]!;
    const avg = 0.5 * (y + nx) * decay;
    const ap = C * avg + apX - C * apY;
    apX = avg; apY = ap;
    line[idx] = ap;
    out[i0 + i]! += y * g;
    idx = (idx + 1) % N;
  }
  return out;
}

// Xử lý sau

/** Méo bão hòa mềm (tanh): cho âm dày, "bẩn", nghe có lực trên loa điện thoại. */
export function drive(buf: Float32Array, k: number) {
  const norm = 1 / Math.tanh(k);
  for (let i = 0; i < buf.length; i++) buf[i] = Math.tanh(buf[i]! * k) * norm;
  return buf;
}

/**
 * Vang kiểu Freeverb mono (6 comb + 4 allpass), nướng thẳng vào âm lúc sinh nên lúc chạy không tốn ConvolverNode.
 * Trả về buffer mới dài thêm tail giây.
 */
export function reverb(dry: Float32Array, o: { mix: number; size?: number; damp?: number; tail?: number; pre?: number }): Float32Array {
  const tail = samples(o.tail ?? 0.6), pre = samples(o.pre ?? 0.008);
  // Vuốt nhỏ 25 ms cuối của âm khô: lớp nào còn kêu lúc hết buffer sẽ không bị cắt thành tiếng tách.
  const fade = Math.min(samples(0.025), dry.length);
  for (let i = 0; i < fade; i++) dry[dry.length - 1 - i]! *= i / fade;
  const out = new Float32Array(dry.length + tail);
  out.set(dry);
  const k = SR / 44100;
  const combs = [1116, 1188, 1277, 1356, 1422, 1491].map(l => ({ buf: new Float32Array(Math.round(l * k)), i: 0, store: 0 }));
  const aps = [556, 441, 341, 225].map(l => ({ buf: new Float32Array(Math.round(l * k)), i: 0 }));
  const fb = 0.7 + 0.28 * (o.size ?? 0.5), damp = o.damp ?? 0.35;
  const wetGain = o.mix * 0.18;
  for (let n = 0; n < out.length; n++) {
    const src = n - pre;
    const x = src >= 0 && src < dry.length ? dry[src]! : 0;
    let acc = 0;
    for (const c of combs) {
      const y = c.buf[c.i]!;
      c.store = y * (1 - damp) + c.store * damp;
      c.buf[c.i] = x + c.store * fb;
      c.i = (c.i + 1) % c.buf.length;
      acc += y;
    }
    for (const a of aps) {
      const b = a.buf[a.i]!;
      const y = -acc + b;
      a.buf[a.i] = acc + b * 0.5;
      a.i = (a.i + 1) % a.buf.length;
      acc = y;
    }
    out[n]! += acc * wetGain;
  }
  return out;
}

export function mixInto(dst: Float32Array, src: Float32Array, at: number, gain = 1) {
  const i0 = samples(at), n = Math.min(src.length, dst.length - i0);
  for (let i = 0; i < n; i++) dst[i0 + i]! += src[i]! * gain;
  return dst;
}

/**
 * Độ to cảm nhận gần đúng: lọc trọng số K (như chuẩn LUFS) rồi lấy RMS lớn nhất trên cửa sổ 100 ms. Trả về dB.
 * Dùng để mọi âm sinh ra có cùng "độ to gốc", còn bảng âm lượng trong sounds.ts lo phần phối.
 */
export function loudness(buf: Float32Array) {
  const k = new Float32Array(buf);
  filter(k, { type: 'hshelf', f: 1681, q: 0.707, db: 4 });
  filter(k, { type: 'hp', f: 38, q: 0.5 });
  const win = samples(0.1), hop = samples(0.025);
  let best = 1e-12;
  for (let s = 0; s + win <= Math.max(win, k.length); s += hop) {
    let sum = 0;
    const end = Math.min(k.length, s + win);
    for (let i = s; i < end; i++) sum += k[i]! * k[i]!;
    best = Math.max(best, sum / win);
  }
  return 10 * Math.log10(best);
}

/**
 * Hoàn thiện một âm: chặn DC, cắt đuôi im lặng, chuẩn độ to về target dB rồi giữ đỉnh dưới 0,97, vuốt cuối cho khỏi lụp bụp.
 */
export function finish(buf: Float32Array, o: { target?: number; fade?: number; trimDb?: number } = {}): Float32Array {
  // Chặn DC bằng high-pass một cực 20 Hz.
  const a = Math.exp(-TAU * 20 / SR);
  let px = 0, py = 0;
  for (let i = 0; i < buf.length; i++) { const x = buf[i]!; const y = x - px + a * py; px = x; py = y; buf[i] = y; }
  let peak = 0;
  for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]!));
  if (peak < 1e-9) return buf;
  // Cắt đuôi dưới ngưỡng so với đỉnh.
  const th = peak * dbGain(o.trimDb ?? -48);
  let end = buf.length;
  while (end > 1 && Math.abs(buf[end - 1]!) < th) end--;
  end = Math.min(buf.length, end + samples(0.01));
  let out = end < buf.length ? buf.slice(0, end) : buf;
  const gain = Math.min(dbGain((o.target ?? -14) - loudness(out)), 0.97 / peak);
  const fade = Math.min(samples(o.fade ?? 0.02), out.length);
  for (let i = 0; i < out.length; i++) {
    const f = i >= out.length - fade ? (out.length - i) / fade : 1;
    out[i] = out[i]! * gain * f;
  }
  return out;
}
