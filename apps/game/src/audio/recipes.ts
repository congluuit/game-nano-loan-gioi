// Công thức sinh từng âm bằng code (chạy trong worker lúc nạp). Mỗi âm là vài lớp chồng lên nhau:
// thân (thump rơi tần số), tiếng tách đầu (nhiễu cao rất ngắn), thịt (nhiễu trầm), lớp đặc trưng (kim loại, lửa, gió),
// rồi méo bão hòa cho dày và vang nướng sẵn. Không dùng file âm thanh nào của bên thứ ba.
import {
  ad, ahr, buffer, crackle, drive, drop, filter, finish, glide, midiHz, mixInto, noise, osc, partials, pluck, reverb, SR, swell, thump, whoosh
} from './dsp';
import type { Fn, Rand } from './dsp';
import type { SoundId } from './sounds';

export interface Recipe {
  /** Số biến thể (mỗi biến thể seed và thông số lệch nhẹ), phát luân phiên cho đỡ nhàm. */
  variants?: number;
  make: (r: Rand, v: number) => Float32Array;
}

/** v = 0, 1, 2 cho ra 1 - amt, 1, 1 + amt. */
const jit = (v: number, amt: number) => 1 + (v - 1) * amt;

/** Chuông: sine cộng hai họa âm lệch (2,76 và 5,4 lần) tắt nhanh hơn. */
function bell(b: Float32Array, at: number, f: number, tau: number, gain: number) {
  partials(b, at, [[f, 1, tau], [f * 2.76, 0.28, tau * 0.4], [f * 5.4, 0.1, tau * 0.2]], { gain, attack: 0.002 });
}

/** Kèn đồng: hai saw lệch nhẹ qua lọc thấp mở rồi khép, có rung. */
function brass(b: Float32Array, at: number, m: number, dur: number, gain = 1, open = 4200) {
  const t = buffer(dur + 0.35);
  const f = midiHz(m);
  const env = ahr(0.018, dur, 0.28);
  osc(t, 0, dur + 0.3, f, env, { wave: 'saw', gain: 0.3, vib: { rate: 5.5, depth: 0.005, delay: 0.18 } });
  osc(t, 0, dur + 0.3, f * 1.003, env, { wave: 'saw', gain: 0.22, vib: { rate: 5.1, depth: 0.004, delay: 0.2 } });
  filter(t, { type: 'lp', f: drop(open, open * 0.33, 0.14), q: 1 });
  mixInto(b, t, at, gain);
}

/** Trống cái (taiko, trống chầu): thân trầm, mặt da, tiếng dùi. */
function taiko(b: Float32Array, at: number, r: Rand, gain = 1, f0 = 100) {
  thump(b, at, { f0, f1: f0 * 0.55, sweep: 0.035, decay: 0.38, gain });
  noise(b, at, 0.14, ad(0.001, 0.035), r, { gain: 0.55 * gain, filter: { type: 'bp', f: 300, q: 1.2 } });
  noise(b, at, 0.02, ad(0.0005, 0.004), r, { gain: 0.45 * gain, filter: { type: 'bp', f: 1500, q: 1 } });
}

/** Búa gõ đe: tiếng tách đầu búa, thân đe ngân với họa âm lệch (đe là khối thép, không điều hòa), thịch nhỏ. */
function anvil(b: Float32Array, at: number, f: number, r: Rand, gain = 1) {
  noise(b, at, 0.012, ad(0.0003, 0.003), r, { gain: 0.8 * gain, filter: { type: 'hp', f: 2500 } });
  partials(b, at, [[f, 1, 0.22], [f * 2.32, 0.55, 0.12], [f * 3.87, 0.35, 0.07], [f * 5.6, 0.2, 0.04]], { gain: 0.32 * gain, attack: 0.0008 });
  thump(b, at, { f0: 220, f1: 90, sweep: 0.015, decay: 0.035, gain: 0.45 * gain });
}

/** Đồng xu rơi: tiếng tách rất ngắn và vài họa âm kim loại cao lệch nhau (đồng xu mỏng, ngân ngắn). */
function coin(b: Float32Array, at: number, f: number, r: Rand, gain = 1) {
  noise(b, at, 0.008, ad(0.0002, 0.0018), r, { gain: 0.5 * gain, filter: { type: 'hp', f: 4000 } });
  partials(b, at, [[f, 1, 0.07], [f * 1.51, 0.65, 0.05], [f * 2.33, 0.4, 0.035], [f * 3.07, 0.2, 0.02]], { gain: 0.2 * gain, attack: 0.0005 });
}

/** Mặt quầy gỗ: thịch ngắn, nhiễu dải giữa và hai họa âm gỗ tắt rất nhanh. */
function wood(b: Float32Array, at: number, r: Rand, gain = 1, f = 620) {
  thump(b, at, { f0: 190, f1: 95, sweep: 0.012, decay: 0.03, gain: 0.55 * gain });
  noise(b, at, 0.03, ad(0.0005, 0.007), r, { gain: 0.45 * gain, filter: { type: 'bp', f: 1100, q: 1.3 } });
  partials(b, at, [[f, 1, 0.03], [f * 2.4, 0.4, 0.015]], { gain: 0.3 * gain });
}

/**
 * Tù và (sừng trâu, ốc): hơi thổi vào nên đầu nốt vuốt lên từ thấp hơn 6%, tiếng mờ (lọc thấp khoảng 4 lần tần số gốc,
 * nhô quanh họa âm thứ hai), rung chậm, kèm tiếng hơi phì. Không phải kèn đồng: ít họa âm, tròn và tối hơn.
 */
function tuva(b: Float32Array, at: number, m: number, dur: number, r: Rand, gain = 1) {
  const t = buffer(dur + 0.5);
  const f = midiHz(m);
  const scoop: Fn = x => f * (x < 0.14 ? 0.94 + 0.06 * Math.sin((x / 0.14) * Math.PI / 2) : 1);
  const env = ahr(0.09, dur, 0.32);
  osc(t, 0, dur + 0.45, scoop, env, { wave: 'saw', gain: 0.32, vib: { rate: 4.2, depth: 0.006, delay: 0.25 } });
  osc(t, 0, dur + 0.45, (x: number) => scoop(x) * 0.5, env, { wave: 'tri', gain: 0.3 });
  osc(t, 0, dur + 0.45, (x: number) => scoop(x) * 1.004, env, { wave: 'saw', gain: 0.16 });
  filter(t, { type: 'lp', f: Math.min(2400, f * 4.2), q: 1.1 });
  filter(t, { type: 'peak', f: f * 2, q: 1.4, db: 5 });
  noise(t, 0, dur + 0.3, ahr(0.06, dur * 0.8, 0.25), r, { gain: 0.07, color: 'pink', filter: { type: 'bp', f: f * 3, q: 2 } });
  drive(t, 1.5);
  mixInto(b, t, at, gain);
}

/** Bìa sách gỗ bị nện: thịch thân dày, gỗ, tiếng giấy dồn đập và một chút ầm trầm của cả chồng sách. */
function bookSlam(b: Float32Array, at: number, r: Rand, gain = 1, f = 420) {
  thump(b, at, { f0: 150, f1: 62, sweep: 0.02, decay: 0.06, gain: 0.9 * gain });
  wood(b, at, r, 0.9 * gain, f);
  noise(b, at, 0.05, ad(0.0008, 0.016), r, { gain: 0.5 * gain, color: 'pink', filter: { type: 'bp', f: 1500, q: 0.8 } });
  noise(b, at, 0.16, ad(0.002, 0.045), r, { gain: 0.35 * gain, color: 'brown', filter: { type: 'lp', f: 420 } });
}

/** Giấy bay: nhiều tiếng phất ngắn của tờ giấy (nhiễu hồng dải hẹp, tần số ngẫu nhiên), mật độ theo đường bao. */
function paperFlutter(b: Float32Array, at: number, dur: number, count: number, r: Rand, gain = 1) {
  for (let k = 0; k < count; k++) {
    const t = at + r() * dur;
    const env = 1 - (t - at) / dur * 0.6;
    noise(b, t, 0.05, ahr(0.004, 0.012, 0.02), r, { gain: (0.12 + r() * 0.12) * gain * env, color: 'pink', filter: { type: 'bp', f: 1800 + r() * 3500, q: 1.6 } });
  }
}

const GONG: readonly (readonly [number, number, number])[] = [
  [196, 0.6, 1.0], [311, 0.45, 0.8], [459, 0.35, 0.7], [628, 0.28, 0.55], [854, 0.2, 0.45], [1133, 0.15, 0.35], [1497, 0.1, 0.3]
];

/** Chiêng: dùi bọc vải (thịch mềm) và thân chiêng họa âm lệch. scale nhân tần số GONG, tau nhân thời gian ngân. */
function gong(b: Float32Array, at: number, scale: number, tau: number, gain = 1) {
  thump(b, at, { f0: 130 * scale, f1: 65 * scale, sweep: 0.03, decay: 0.07, gain: 1.2 * gain });
  partials(b, at + 0.004, GONG.map(([f, a, t]) => [f * scale, a, t * tau] as const), { gain, attack: 0.006 });
}

/** Mõ: hai họa âm gỗ rỗng tắt nhanh và tiếng gõ dải hẹp. */
function mo(b: Float32Array, at: number, f: number, r: Rand, gain = 1) {
  partials(b, at, [[f, 1, 0.045], [f * 2.26, 0.3, 0.02]], { gain: 0.6 * gain });
  noise(b, at, 0.02, ad(0.0005, 0.006), r, { gain: 0.3 * gain, filter: { type: 'bp', f, q: 6 } });
}

/** Gỗ kẽo kẹt: saw trầm lượn xuống qua lọc dải và tiếng rắc dày của ma sát gỗ khô. */
function creak(b: Float32Array, at: number, dur: number, f: number, r: Rand, gain = 1) {
  const t = buffer(dur + 0.05);
  const env = ahr(0.02, dur * 0.6, dur * 0.3);
  osc(t, 0, dur, glide(f, f * 0.7, dur), env, { wave: 'saw', gain: 0.18 });
  crackle(t, 0, dur, 90, env, r, { gain: 0.4, f: 1000, q: 2 });
  filter(t, { type: 'bp', f: 750, q: 1.1 });
  mixInto(b, t, at, gain);
}

/**
 * Gầm (thú lớn, yêu quái): saw trầm vuốt lên rồi rơi, cổ họng rung gắt khoảng 28 Hz, qua hai đỉnh formant ("ô", "a"),
 * cộng tiếng hơi. low nhân tần số gốc 92 Hz.
 */
function roarBuf(dur: number, r: Rand, low = 1): Float32Array {
  const t = buffer(dur + 0.4);
  const f0 = 92 * low;
  const contour: Fn = x => f0 * (0.8 + 0.45 * Math.pow(Math.sin(Math.min(1, x / dur) * Math.PI), 0.7));
  const env = ahr(0.08, dur * 0.55, dur * 0.4);
  const rough: Fn = x => env(x) * (0.65 + 0.35 * Math.sin(2 * Math.PI * 28 * x));
  osc(t, 0, dur + 0.3, contour, rough, { wave: 'saw', gain: 0.4 });
  osc(t, 0, dur + 0.3, (x: number) => contour(x) * 1.012, rough, { wave: 'saw', gain: 0.25 });
  osc(t, 0, dur + 0.3, (x: number) => contour(x) * 0.5, rough, { wave: 'tri', gain: 0.3 });
  noise(t, 0, dur + 0.2, rough, r, { gain: 0.25, color: 'pink', filter: { type: 'bp', f: 700, q: 0.9 } });
  filter(t, { type: 'peak', f: 520 * low, q: 1.5, db: 6 });
  filter(t, { type: 'peak', f: 1150 * low, q: 1.8, db: 4 });
  filter(t, { type: 'lp', f: 2600, q: 0.7 });
  drive(t, 2.2);
  return t;
}

/** Giật lag: đoạn [at, at + len] (giây) lặp thêm reps lần, mỗi lần cách một khoảng câm gap; mép đoạn vuốt 3 ms cho khỏi lách tách. */
function stutter(src: Float32Array, at: number, len: number, reps: number, gap: number): Float32Array {
  const a = Math.round(at * SR), n = Math.round(len * SR), g = Math.round(gap * SR), e = Math.round(0.003 * SR);
  const out = new Float32Array(src.length + (n + g) * reps);
  out.set(src.subarray(0, a + n), 0);
  let w = a + n;
  for (let k = 0; k < reps; k++) {
    w += g;
    for (let i = 0; i < n; i++) out[w + i] = src[a + i]! * Math.min(1, i / e, (n - 1 - i) / e);
    w += n;
  }
  out.set(src.subarray(a + n), w);
  return out;
}

/**
 * Kèn bầu (sona, lưỡi gà kép): tiếng mũi, chói vừa. Saw cộng square mỏng, đầu nốt vuốt lên từ thấp hơn 4%, hai đỉnh formant
 * quanh 1,1 và 2,7 kHz, cắt trầm dưới 300 Hz, rung nhanh 5,8 Hz, méo nhẹ. Khác tù và (tròn, tối) và kèn đồng (rộng, sáng).
 */
function kenbau(b: Float32Array, at: number, m: number, dur: number, r: Rand, gain = 1) {
  const t = buffer(dur + 0.3);
  const f = midiHz(m);
  const scoop: Fn = x => f * (x < 0.06 ? 0.96 + 0.04 * Math.sin((x / 0.06) * Math.PI / 2) : 1);
  const env = ahr(0.025, dur, 0.12);
  osc(t, 0, dur + 0.2, scoop, env, { wave: 'saw', gain: 0.3, vib: { rate: 5.8, depth: 0.008, delay: 0.12 } });
  osc(t, 0, dur + 0.2, (x: number) => scoop(x) * 1.002, env, { wave: 'square', gain: 0.1, vib: { rate: 5.6, depth: 0.007, delay: 0.14 } });
  noise(t, 0, dur, ahr(0.02, dur * 0.7, 0.1), r, { gain: 0.04, color: 'pink', filter: { type: 'bp', f: 3000, q: 2 } });
  filter(t, { type: 'hp', f: 300, q: 0.7 });
  filter(t, { type: 'peak', f: 1100, q: 1.6, db: 6 });
  filter(t, { type: 'peak', f: 2700, q: 2, db: 4 });
  filter(t, { type: 'lp', f: 5200, q: 0.7 });
  drive(t, 1.7);
  mixInto(b, t, at, gain);
}

/** Phách (song lang, thanh tre gõ vào nhau): tiếng "chát" khô, hai họa âm gỗ cao tắt rất nhanh. */
function phach(b: Float32Array, at: number, r: Rand, gain = 1, f = 1250) {
  noise(b, at, 0.018, ad(0.0004, 0.004), r, { gain: 0.6 * gain, filter: { type: 'bp', f: f * 1.3, q: 1.4 } });
  partials(b, at, [[f, 1, 0.025], [f * 2.7, 0.35, 0.012]], { gain: 0.4 * gain, attack: 0.0004 });
}

/** Dải giấy trượt vào: tiếng sột soạt rộng dải lướt lên rồi tắt, kết bằng tiếng phất giấy chạm mặt bàn. */
function paperSlide(b: Float32Array, at: number, dur: number, r: Rand, gain = 1) {
  whoosh(b, at, { dur, f0: 900, f1: 3200, q: 0.7, gain: 0.35 * gain, peak: 0.6 }, r);
  noise(b, at, dur, ahr(dur * 0.4, dur * 0.4, dur * 0.2), r, { gain: 0.12 * gain, color: 'pink', filter: { type: 'bp', f: 2600, q: 0.9 } });
  noise(b, at + dur * 0.92, 0.04, ad(0.001, 0.01), r, { gain: 0.3 * gain, color: 'pink', filter: { type: 'bp', f: 1700, q: 1.2 } });
}

// Hàm phụ tiếng Linh Thú
const chime = (b: Float32Array, at: number, f: number, tau: number, gain: number) =>
  partials(b, at, [[f, 1, tau], [f * 2.76, 0.4, tau * 0.5], [f * 5.4, 0.15, tau * 0.25]], { gain, attack: 0.002 });

/** Gầm: răng cưa trầm qua lọc, rung biên độ, nhiễu thở. */
function roar(b: Float32Array, at: number, dur: number, f0: number, f1: number, r: Rand, gain = 1) {
  osc(b, at, dur, glide(f0, f1, dur), t => ahr(0.05, dur * 0.4, dur * 0.4)(t) * (0.75 + 0.25 * Math.sin(t * 2 * Math.PI * 28)),
    { wave: 'saw', gain: 0.35 * gain });
  noise(b, at, dur, ahr(0.04, dur * 0.4, dur * 0.4), r, { gain: 0.25 * gain, color: 'pink', filter: { type: 'bp', f: 600, q: 0.8 } });
}
/** Ộp: sine rơi nhanh, ngân mũi. */
function croak(b: Float32Array, at: number, f: number, dur: number, gain = 1) {
  osc(b, at, dur, glide(f * 1.4, f, dur * 0.6), t => ahr(0.005, dur * 0.3, dur * 0.5)(t) * (0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 45)),
    { wave: 'square', gain: 0.22 * gain });
}
/** Sủa: chớp nhiễu và tông gãy đi xuống. */
function bark(b: Float32Array, at: number, f: number, r: Rand, gain = 1) {
  osc(b, at, 0.16, glide(f * 1.3, f * 0.8, 0.12), ahr(0.004, 0.04, 0.08), { wave: 'saw', gain: 0.3 * gain });
  noise(b, at, 0.1, ad(0.003, 0.04), r, { gain: 0.3 * gain, filter: { type: 'bp', f: 1200, q: 1 } });
}
/** Gõ mai: gỗ rỗng. */
const knock = (b: Float32Array, at: number, f: number, gain = 1) =>
  partials(b, at, [[f, 1, 0.08], [f * 1.6, 0.5, 0.05], [f * 2.9, 0.25, 0.03]], { gain: 0.35 * gain, attack: 0.001 });
const coins = (b: Float32Array, at: number, n: number, span: number, r: Rand, gain = 0.07) => {
  for (let i = 0; i < n; i++) chime(b, at + r() * span, 2600 + r() * 2200, 0.12, gain);
};

// Hàm phụ Mùa 2

/**
 * Một âm tiết giọng người bằng formant: saw theo cao độ f0 cộng tiếng hơi, qua ba lọc dải song song F1, F2 (trượt được theo
 * thời gian) và 2,7 kHz. Dùng cho tiếng rao của Thân Công Báo, tiếng ngáp của Thiên Binh, "hô hô" của Ông Già Tuyết.
 */
function syllable(b: Float32Array, at: number, dur: number, f0: Fn, F1: number | Fn, F2: number | Fn, r: Rand, gain = 1, breath = 0.08) {
  const src = buffer(dur + 0.02);
  const env = ahr(Math.min(0.04, dur * 0.2), dur * 0.75, dur * 0.25);
  osc(src, 0, dur, f0, env, { wave: 'saw', gain: 0.7, vib: { rate: 5.5, depth: 0.012, delay: 0.1 } });
  noise(src, 0, dur, env, r, { gain: breath, color: 'pink' });
  const a = filter(new Float32Array(src), { type: 'bp', f: F1, q: 6 });
  const c = filter(new Float32Array(src), { type: 'bp', f: F2, q: 8 });
  const d = filter(new Float32Array(src), { type: 'bp', f: 2700, q: 8 });
  for (let i = 0; i < src.length; i++) src[i] = a[i]! + c[i]! * 0.55 + d[i]! * 0.2;
  mixInto(b, src, at, gain);
}

/** Chập chõa (hai đĩa đồng đập vào nhau): nhiễu cao sáng tắt vừa, nhiều họa âm kim loại lệch, tiếng chạm dải giữa. */
function chap(b: Float32Array, at: number, r: Rand, gain = 1, tau = 0.22) {
  noise(b, at, tau * 6, ad(0.001, tau), r, { gain: 0.6 * gain, filter: [{ type: 'hp', f: 2800 }, { type: 'peak', f: 6200, q: 1.2, db: 5 }] });
  partials(b, at, [[1730, 0.5, tau * 0.6], [2470, 0.45, tau * 0.7], [3310, 0.4, tau * 0.8], [4420, 0.35, tau], [5870, 0.3, tau * 0.9], [7300, 0.2, tau * 0.7]], { gain: 0.12 * gain, attack: 0.0008 });
  noise(b, at, 0.015, ad(0.0003, 0.004), r, { gain: 0.5 * gain, filter: { type: 'bp', f: 1500, q: 1 } });
}

/** Lục lạc: một cái lắc là vài quả chuông nhỏ kêu lệch nhau vài mili giây, họa âm rất cao, tắt nhanh. */
function jingle(b: Float32Array, at: number, r: Rand, gain = 1) {
  for (let k = 0; k < 4; k++) {
    const t = at + r() * 0.025, f = 3800 + r() * 2600;
    partials(b, t, [[f, 1, 0.05], [f * 1.48, 0.5, 0.03], [f * 2.1, 0.25, 0.02]], { gain: 0.06 * gain, attack: 0.0005 });
  }
  noise(b, at, 0.06, ad(0.001, 0.015), r, { gain: 0.18 * gain, filter: { type: 'hp', f: 5000 } });
}

/** Giọt nước, bọt vỡ: sine vút lên rất ngắn. */
function drops(b: Float32Array, at: number, span: number, n: number, r: Rand, gain = 0.15) {
  for (let k = 0; k < n; k++) {
    const t = at + r() * span, f = 700 + r() * 1300;
    osc(b, t, 0.05, glide(f, f * 1.9, 0.03), ad(0.002, 0.015), { gain: gain * (0.5 + r() * 0.5) });
  }
}

/** Nước quật: thân trầm, ào nhiễu, bụi nước cao, giọt rơi lách tách sau đó. size 0..1. */
function splash(b: Float32Array, at: number, r: Rand, size = 1) {
  thump(b, at, { f0: 140, f1: 55, sweep: 0.03, decay: 0.09 * (0.6 + size), gain: 0.7 * size });
  noise(b, at, 0.5 + 0.4 * size, ad(0.004, 0.12 + 0.12 * size), r, { gain: 0.8 * size, color: 'pink', filter: [{ type: 'lp', f: 2600 }, { type: 'hp', f: 180 }] });
  noise(b, at + 0.01, 0.6, ad(0.01, 0.15 + 0.1 * size), r, { gain: 0.35 * size, filter: { type: 'hp', f: 4200 } });
  drops(b, at + 0.12, 0.5 + 0.4 * size, Math.round(6 + 8 * size), r, 0.18 * size);
}

/** Lật một trang giấy: tiếng phất ngắn dải giữa cao và tiếng giấy chạm. */
function pageFlip(b: Float32Array, at: number, r: Rand, gain = 1) {
  whoosh(b, at, { dur: 0.12, f0: 1400, f1: 4200, q: 0.9, gain: 0.5 * gain, peak: 0.5 }, r);
  noise(b, at + 0.1, 0.03, ad(0.001, 0.008), r, { gain: 0.35 * gain, color: 'pink', filter: { type: 'bp', f: 2200, q: 1.2 } });
}

/** Tiếng bíp máy: square hoặc sine phẳng, vuốt hai đầu cho khỏi lách tách. */
function beep(b: Float32Array, at: number, f: number, dur: number, gain = 1, wave: 'square' | 'sine' = 'square') {
  osc(b, at, dur + 0.01, f, ahr(0.002, dur, 0.008), { wave, gain: 0.25 * gain });
}

/** Hạt bàn tính gỗ chạm nhau: tách rất ngắn dải cao, hai họa âm gỗ nhỏ. */
function clack(b: Float32Array, at: number, f: number, r: Rand, gain = 1) {
  noise(b, at, 0.008, ad(0.0002, 0.0018), r, { gain: 0.6 * gain, filter: { type: 'bp', f: f * 1.6, q: 1.5 } });
  partials(b, at, [[f, 1, 0.012], [f * 2.3, 0.4, 0.007]], { gain: 0.25 * gain, attack: 0.0003 });
}

export const RECIPES: Record<SoundId, Recipe> = {
  // Đòn trúng
  hit_slash: {
    variants: 3,
    make(r, v) {
      const j = jit(v, 0.05), b = buffer(0.3);
      noise(b, 0, 0.09, ad(0.002, 0.03), r, { gain: 1, filter: { type: 'bp', f: glide(7500 * j, 2000 * j, 0.07), q: 1.8 } });
      thump(b, 0, { f0: 160 * j, f1: 58, sweep: 0.022, decay: 0.075, gain: 0.85, click: 0.6 }, r);
      noise(b, 0.002, 0.12, ad(0.002, 0.035), r, { gain: 0.45, filter: { type: 'lp', f: 1800 } });
      partials(b, 0.004, [[2390 * j, 0.5, 0.11], [3170 * j, 0.35, 0.08], [4460 * j, 0.25, 0.06], [6020 * j, 0.15, 0.045]], { gain: 0.16 });
      drive(b, 1.8);
      return finish(reverb(b, { mix: 0.12, size: 0.35, tail: 0.2 }));
    }
  },
  hit_pierce: {
    variants: 3,
    make(r, v) {
      const j = jit(v, 0.05), b = buffer(0.25);
      noise(b, 0, 0.02, ad(0.0005, 0.006), r, { gain: 0.9, filter: { type: 'hp', f: 3500 } });
      noise(b, 0.003, 0.09, ad(0.002, 0.03), r, { gain: 0.8, filter: { type: 'bp', f: glide(3200 * j, 1300 * j, 0.06), q: 2.5 } });
      thump(b, 0, { f0: 175 * j, f1: 70, sweep: 0.02, decay: 0.065, gain: 0.8 });
      noise(b, 0.004, 0.1, ad(0.003, 0.03), r, { gain: 0.35, filter: { type: 'lp', f: 1400 } });
      drive(b, 1.6);
      return finish(reverb(b, { mix: 0.1, size: 0.3, tail: 0.15 }));
    }
  },
  hit_blunt: {
    variants: 3,
    make(r, v) {
      const j = jit(v, 0.06), b = buffer(0.4);
      thump(b, 0, { f0: 195 * j, f1: 47, sweep: 0.03, decay: 0.1, gain: 1, click: 0.7 }, r);
      noise(b, 0, 0.1, ad(0.001, 0.026), r, { gain: 0.85, filter: { type: 'bp', f: 1150 * j, q: 0.9 } });
      noise(b, 0.002, 0.2, ad(0.002, 0.055), r, { gain: 0.35, filter: { type: 'lp', f: 3200 } });
      drive(b, 2.4);
      return finish(reverb(b, { mix: 0.1, size: 0.3, tail: 0.18 }));
    }
  },
  hit_heavy: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.06), b = buffer(0.85);
      thump(b, 0, { f0: 170 * j, f1: 36, sweep: 0.045, decay: 0.22, gain: 1, click: 0.9 }, r);
      noise(b, 0, 0.15, ad(0.001, 0.04), r, { gain: 0.9, filter: { type: 'bp', f: 850 * j, q: 0.8 } });
      noise(b, 0.004, 0.6, ad(0.004, 0.16), r, { gain: 0.45, color: 'brown', filter: { type: 'lp', f: 2200 } });
      crackle(b, 0.01, 0.35, 260, ad(0.001, 0.12), r, { gain: 0.35, f: 2200 });
      drive(b, 3);
      return finish(reverb(b, { mix: 0.22, size: 0.55, tail: 0.35 }));
    }
  },
  hit_wood: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.06), b = buffer(0.55);
      partials(b, 0, [[540 * j, 1, 0.05], [1190 * j, 0.6, 0.03], [1960 * j, 0.4, 0.02], [3100 * j, 0.2, 0.012]], { gain: 0.6 });
      noise(b, 0, 0.03, ad(0.0005, 0.006), r, { gain: 0.7, filter: { type: 'bp', f: 2000, q: 1 } });
      thump(b, 0, { f0: 150 * j, f1: 45, sweep: 0.035, decay: 0.14, gain: 0.9 });
      drive(b, 2);
      return finish(reverb(b, { mix: 0.15, size: 0.4, tail: 0.25 }));
    }
  },
  hit_magic: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.08), b = buffer(0.35);
      osc(b, 0, 0.3, drop(1500 * j, 260 * j, 0.05), ad(0.002, 0.08), { fm: { ratio: 1.41, index: t => 3 * Math.exp(-t / 0.06) }, gain: 0.6 });
      osc(b, 0, 0.25, drop(2400 * j, 900, 0.04), ad(0.001, 0.05), { wave: 'square', gain: 0.12 });
      noise(b, 0, 0.12, ad(0.001, 0.035), r, { gain: 0.35, filter: { type: 'hp', f: 4500 } });
      thump(b, 0, { f0: 150, f1: 60, sweep: 0.02, decay: 0.06, gain: 0.55 });
      drive(b, 1.4);
      return finish(reverb(b, { mix: 0.28, size: 0.5, tail: 0.3 }));
    }
  },
  hit_dark: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.07), b = buffer(0.5);
      osc(b, 0, 0.4, drop(150 * j, 52 * j, 0.08), ad(0.003, 0.13), { wave: 'saw', gain: 0.55 });
      filter(b, { type: 'lp', f: drop(2400, 500, 0.08), q: 2 });
      thump(b, 0, { f0: 120, f1: 38, sweep: 0.04, decay: 0.12, gain: 0.9 });
      noise(b, 0, 0.2, ad(0.002, 0.06), r, { gain: 0.5, filter: { type: 'bp', f: 650, q: 1.2 } });
      osc(b, 0.01, 0.35, glide(900 * j, 300, 0.3), ad(0.01, 0.1), { fm: { ratio: 0.5, index: 4 }, gain: 0.2 });
      drive(b, 2.8);
      return finish(reverb(b, { mix: 0.3, size: 0.6, tail: 0.3 }));
    }
  },
  hit_fire: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.07), b = buffer(0.7);
      noise(b, 0, 0.6, ad(0.003, 0.14), r, { gain: 1, color: 'pink', filter: { type: 'lp', f: drop(6000 * j, 350, 0.12), q: 0.9 } });
      thump(b, 0, { f0: 115 * j, f1: 34, sweep: 0.05, decay: 0.17, gain: 0.95, click: 0.5 }, r);
      crackle(b, 0.02, 0.55, 220, ad(0.01, 0.2), r, { gain: 0.45, f: 2800 });
      drive(b, 2);
      return finish(reverb(b, { mix: 0.22, size: 0.5, tail: 0.25 }));
    }
  },
  hit_rock: {
    variants: 3,
    make(r, v) {
      const j = jit(v, 0.07), b = buffer(0.35);
      thump(b, 0, { f0: 140 * j, f1: 50, sweep: 0.03, decay: 0.09, gain: 1, click: 0.6 }, r);
      noise(b, 0, 0.08, ad(0.001, 0.022), r, { gain: 0.7, filter: { type: 'bp', f: 1700 * j, q: 1.2 } });
      crackle(b, 0.005, 0.22, 700, ad(0.002, 0.06), r, { gain: 0.6, f: 3000, q: 1 });
      drive(b, 2);
      return finish(reverb(b, { mix: 0.1, size: 0.3, tail: 0.15 }));
    }
  },
  talk: {
    // Đường Tăng niệm: sáu âm tiết "bla bla" bằng formant (hai lọc dải theo nguyên âm a, o, i, ơ, e, u).
    variants: 2,
    make(r, v) {
      const dur = 0.72, syl = 6, b = buffer(dur);
      const vowels = [[730, 1090], [570, 840], [300, 2300], [520, 1190], [660, 1700], [440, 1020]] as const;
      for (let k = 0; k < syl; k++) {
        const sl = (dur / syl) * 0.92;
        const f0 = 205 * (1 + 0.12 * Math.sin((k + v * 3) * 1.7));
        const src = buffer(sl);
        osc(src, 0, sl, glide(f0 * 1.06, f0 * 0.94, sl), ahr(0.012, sl * 0.7, sl * 0.3), { wave: 'saw', gain: 0.7, vib: { rate: 7, depth: 0.01 } });
        const [F1, F2] = vowels[(k + v) % vowels.length]!;
        const a = filter(new Float32Array(src), { type: 'bp', f: F1, q: 5 });
        const c = filter(new Float32Array(src), { type: 'bp', f: F2, q: 6 });
        for (let i = 0; i < src.length; i++) src[i] = a[i]! + c[i]! * 0.6;
        mixInto(b, src, (k * dur) / syl);
      }
      thump(b, 0, { f0: 130, f1: 55, sweep: 0.03, decay: 0.08, gain: 0.5, click: 0.4 }, r);
      drive(b, 1.6);
      return finish(reverb(b, { mix: 0.15, size: 0.35, tail: 0.25 }));
    }
  },
  wind_gust: {
    make(r) {
      const b = buffer(1.0);
      const center: Fn = t => 700 + 900 * Math.sin(t * 5) ** 2 + 1200 * t;
      noise(b, 0, 1.0, swell(1.0, 0.35), r, { gain: 1, color: 'pink', filter: { type: 'bp', f: center, q: 1.2 } });
      whoosh(b, 0.05, { dur: 0.5, f0: 800, f1: 4000, q: 2, gain: 0.5, peak: 0.5 }, r);
      thump(b, 0, { f0: 110, f1: 45, sweep: 0.04, decay: 0.1, gain: 0.35 });
      return finish(reverb(b, { mix: 0.25, size: 0.5, tail: 0.4 }));
    }
  },

  // Vung, bắn, niệm
  swing: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.1), b = buffer(0.18);
      whoosh(b, 0, { dur: 0.17, f0: 900 * j, f1: 3800 * j, q: 1.6, gain: 1, peak: 0.7 }, r);
      return finish(b, { fade: 0.01 });
    }
  },
  swing_heavy: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.1), b = buffer(0.3);
      whoosh(b, 0, { dur: 0.28, f0: 380 * j, f1: 1600 * j, q: 1.2, gain: 1, peak: 0.75 }, r);
      noise(b, 0, 0.28, swell(0.28, 0.75), r, { gain: 0.4, color: 'brown', filter: { type: 'lp', f: 500 } });
      return finish(b, { fade: 0.01 });
    }
  },
  throw: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.1), b = buffer(0.18);
      whoosh(b, 0, { dur: 0.15, f0: 1400 * j, f1: 3200 * j, q: 1.6, gain: 1, peak: 0.4 }, r);
      osc(b, 0, 0.1, glide(500, 900, 0.08), ad(0.004, 0.03), { gain: 0.25 });
      return finish(b, { fade: 0.01 });
    }
  },
  cast_magic: {
    make(r) {
      const b = buffer(0.3);
      osc(b, 0, 0.26, glide(500, 1600, 0.22), swell(0.26, 0.7), { fm: { ratio: 2.01, index: 1.5 }, gain: 0.5 });
      noise(b, 0, 0.26, swell(0.26, 0.7), r, { gain: 0.25, filter: { type: 'hp', f: 6000 } });
      return finish(reverb(b, { mix: 0.3, size: 0.4, tail: 0.25 }));
    }
  },
  cast_fire: {
    make(r) {
      const b = buffer(0.4);
      noise(b, 0, 0.36, swell(0.36, 0.6), r, { gain: 1, color: 'pink', filter: { type: 'lp', f: glide(800, 3500, 0.3) } });
      crackle(b, 0, 0.36, 160, swell(0.36, 0.6), r, { gain: 0.4, f: 3000 });
      osc(b, 0, 0.36, glide(70, 110, 0.3), swell(0.36, 0.6), { gain: 0.35 });
      return finish(b, { fade: 0.02 });
    }
  },

  dash: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.08), b = buffer(0.32);
      whoosh(b, 0, { dur: 0.3, f0: 600 * j, f1: 2600 * j, q: 1.1, gain: 1, peak: 0.45 }, r);
      noise(b, 0, 0.3, swell(0.3, 0.45), r, { gain: 0.5, color: 'brown', filter: { type: 'lp', f: 400 } });
      return finish(b, { fade: 0.02 });
    }
  },

  // Đòn lớn
  land: {
    // Bị hất văng rồi rơi xuống đất: thịch trầm, bụi, sỏi.
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.08), b = buffer(0.45);
      thump(b, 0, { f0: 120 * j, f1: 45, sweep: 0.03, decay: 0.08, gain: 1 });
      noise(b, 0, 0.3, ad(0.004, 0.07), r, { gain: 0.6, color: 'pink', filter: { type: 'lp', f: 1500 } });
      crackle(b, 0.01, 0.2, 300, ad(0.002, 0.06), r, { gain: 0.3, f: 2000 });
      drive(b, 1.8);
      return finish(b);
    }
  },
  crit: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.04), b = buffer(0.7);
      noise(b, 0, 0.03, ad(0.0003, 0.008), r, { gain: 1.2, filter: { type: 'hp', f: 2000 } });
      thump(b, 0, { f0: 110 * j, f1: 32, sweep: 0.04, decay: 0.2, gain: 1 });
      partials(b, 0.006, [[3520 * j, 0.6, 0.22], [5280 * j, 0.4, 0.16], [7040 * j, 0.25, 0.1], [2637 * j, 0.3, 0.25]], { gain: 0.3 });
      noise(b, 0, 0.18, ad(0.001, 0.05), r, { gain: 0.6, filter: { type: 'bp', f: 900, q: 0.7 } });
      drive(b, 2.6);
      return finish(reverb(b, { mix: 0.25, size: 0.5, tail: 0.35 }));
    }
  },
  dodge: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.08), b = buffer(0.24);
      whoosh(b, 0, { dur: 0.16, f0: 2200 * j, f1: 6500 * j, q: 1.8, gain: 1, peak: 0.35 }, r);
      osc(b, 0.01, 0.12, glide(900 * j, 2200 * j, 0.1), ad(0.005, 0.03), { gain: 0.15 });
      return finish(b, { fade: 0.01 });
    }
  },
  ko: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.05), b = buffer(1.0);
      thump(b, 0, { f0: 170 * j, f1: 30, sweep: 0.06, decay: 0.3, gain: 1, click: 1 }, r);
      noise(b, 0, 0.3, ad(0.001, 0.07), r, { gain: 0.8, filter: { type: 'bp', f: 700 * j, q: 0.7 } });
      crackle(b, 0.005, 0.3, 500, ad(0.001, 0.1), r, { gain: 0.4, f: 2500 });
      // Tiếng rơi kiểu hoạt hình, để nhỏ cho có chất hài mà không lấn đòn.
      osc(b, 0.09, 0.55, glide(1500 * j, 260, 0.5), ahr(0.02, 0.35, 0.18), { wave: 'tri', gain: 0.1, vib: { rate: 9, depth: 0.01 } });
      drive(b, 2.8);
      return finish(reverb(b, { mix: 0.22, size: 0.5, tail: 0.35 }));
    }
  },
  finisher: {
    make(r) {
      const b = buffer(2.0);
      noise(b, 0, 0.03, ad(0.0003, 0.01), r, { gain: 1.2, filter: { type: 'hp', f: 1500 } });
      thump(b, 0, { f0: 95, f1: 26, sweep: 0.12, decay: 0.55, gain: 1 });
      noise(b, 0, 1.4, ad(0.004, 0.32), r, { gain: 0.8, color: 'pink', filter: { type: 'lp', f: drop(7000, 220, 0.25) } });
      crackle(b, 0.02, 0.8, 300, ad(0.01, 0.3), r, { gain: 0.35, f: 2400 });
      partials(b, 0.01, [[1870, 0.5, 0.9], [2830, 0.35, 0.7], [4110, 0.2, 0.5], [622, 0.4, 1.1]], { gain: 0.07 });
      drive(b, 2.4);
      return finish(reverb(b, { mix: 0.38, size: 0.85, tail: 1.2, pre: 0.02 }));
    }
  },

  // Hỗ trợ, trạng thái
  heal: {
    make(r) {
      const b = buffer(0.6);
      [84, 88, 91, 96].forEach((m, k) => bell(b, k * 0.055, midiHz(m), 0.3, 0.45 - k * 0.05));
      noise(b, 0, 0.5, swell(0.5, 0.2), r, { gain: 0.05, filter: { type: 'hp', f: 6000 } });
      return finish(reverb(b, { mix: 0.45, size: 0.6, tail: 0.5 }));
    }
  },
  heal_big: {
    make(r) {
      const b = buffer(1.5);
      [72, 76, 79, 84, 88, 91].forEach((m, k) => bell(b, k * 0.06, midiHz(m), 0.4, 0.4 - k * 0.03));
      const pad = buffer(1.4);
      for (const m of [60, 64, 67]) osc(pad, 0, 1.4, midiHz(m), ahr(0.15, 0.6, 0.6), { wave: 'tri', gain: 0.18, vib: { rate: 4.5, depth: 0.004 } });
      mixInto(b, pad, 0);
      whoosh(b, 0, { dur: 0.6, f0: 1500, f1: 8000, q: 1.2, gain: 0.25, peak: 0.6 }, r);
      return finish(reverb(b, { mix: 0.5, size: 0.7, tail: 1.0 }));
    }
  },
  regen: {
    make() {
      const b = buffer(0.5);
      bell(b, 0, midiHz(91), 0.2, 0.5);
      bell(b, 0.04, midiHz(100), 0.12, 0.25);
      return finish(reverb(b, { mix: 0.4, size: 0.5, tail: 0.4 }));
    }
  },
  buff: {
    make(r) {
      const b = buffer(0.7);
      const arp = buffer(0.7);
      [69, 73, 76, 81].forEach((m, k) => osc(arp, k * 0.045, 0.3, midiHz(m), ad(0.003, 0.09), { wave: 'square', gain: 0.25 }));
      filter(arp, { type: 'lp', f: 3000 });
      mixInto(b, arp, 0);
      whoosh(b, 0, { dur: 0.35, f0: 600, f1: 3000, q: 1.4, gain: 0.5, peak: 0.8 }, r);
      return finish(reverb(b, { mix: 0.25, size: 0.4, tail: 0.3 }));
    }
  },
  shield: {
    make(r) {
      const b = buffer(1.0);
      osc(b, 0, 0.12, glide(220, 440, 0.08), ad(0.002, 0.05), { gain: 0.5 });
      partials(b, 0.03, [[440, 1, 0.5], [1108, 0.5, 0.35], [1980, 0.35, 0.25], [2960, 0.2, 0.18]], { gain: 0.35 });
      noise(b, 0, 0.4, swell(0.4, 0.2), r, { gain: 0.08, filter: { type: 'hp', f: 5000 } });
      return finish(reverb(b, { mix: 0.3, size: 0.5, tail: 0.5 }));
    }
  },
  stun: {
    make(r) {
      const b = buffer(0.65);
      partials(b, 0, [[700, 1, 0.04], [1500, 0.5, 0.025]], { gain: 0.6 });
      noise(b, 0, 0.02, ad(0.0005, 0.004), r, { gain: 0.4, filter: { type: 'bp', f: 1200, q: 1 } });
      osc(b, 0.06, 0.5, glide(1600, 1000, 0.45), ahr(0.02, 0.35, 0.15), { gain: 0.25, vib: { rate: 14, depth: 0.15 } });
      return finish(reverb(b, { mix: 0.2, size: 0.4, tail: 0.25 }));
    }
  },
  silence: {
    make(r) {
      const b = buffer(0.55);
      noise(b, 0, 0.5, ahr(0.04, 0.3, 0.15), r, { gain: 1, filter: [{ type: 'bp', f: 4200, q: 2.5 }] });
      noise(b, 0, 0.5, ahr(0.04, 0.3, 0.15), r, { gain: 0.5, filter: [{ type: 'bp', f: 6500, q: 3 }] });
      thump(b, 0, { f0: 120, f1: 60, sweep: 0.02, decay: 0.05, gain: 0.3 });
      return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.2 }));
    }
  },
  resist: {
    make(r) {
      const b = buffer(0.4);
      partials(b, 0, [[1240, 1, 0.12], [2710, 0.6, 0.09], [3980, 0.4, 0.06], [5600, 0.2, 0.04]], { gain: 0.45 });
      noise(b, 0, 0.02, ad(0.0003, 0.004), r, { gain: 0.6, filter: { type: 'hp', f: 3000 } });
      return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.25 }));
    }
  },
  formation: {
    // Trận pháp hoặc duyên kích hoạt: đàn tranh vuốt lên theo ngũ cung Rê trưởng, mõ, cồng nhỏ.
    make(r) {
      const b = buffer(1.4);
      [62, 64, 66, 69, 71, 74, 76, 78, 81].forEach((m, k) => pluck(b, k * 0.03, midiHz(m), 1.0, r, { bright: 0.7, decay: 0.994, gain: 0.5 }));
      partials(b, 0, [[880, 0.6, 0.045], [1990, 0.2, 0.02]], { gain: 0.5 });
      partials(b, 0.27, GONG.map(([f, a, t]) => [f * 1.5, a, t * 0.8] as const), { gain: 0.12, attack: 0.004 });
      return finish(reverb(b, { mix: 0.3, size: 0.5, tail: 0.5 }));
    }
  },
  eat: {
    // Nhai cơm "măm măm" rồi "ừm" một tiếng.
    make(r) {
      const b = buffer(0.6);
      for (let k = 0; k < 3; k++) {
        const at = k * 0.13;
        noise(b, at, 0.08, ad(0.002, 0.03), r, { gain: 0.8, filter: { type: 'bp', f: 800 + k * 90, q: 2.5 } });
        thump(b, at, { f0: 220, f1: 120, sweep: 0.02, decay: 0.03, gain: 0.5 });
      }
      const hum = buffer(0.3);
      osc(hum, 0, 0.28, glide(150, 175, 0.2), ahr(0.04, 0.18, 0.08), { wave: 'saw', gain: 0.4, vib: { rate: 6, depth: 0.02 } });
      filter(hum, { type: 'lp', f: 600, q: 1.5 });
      mixInto(b, hum, 0.36);
      return finish(b);
    }
  },

  // Tuyệt kỹ
  ult_charge: {
    make(r) {
      const d = 0.55, b = buffer(d + 0.03);
      const rise: Fn = t => Math.pow(Math.min(1, t / d), 2.2);
      noise(b, 0, d, rise, r, { gain: 0.8, color: 'pink', filter: { type: 'bp', f: glide(400, 5000, d), q: 1.5 } });
      const saw = buffer(d);
      osc(saw, 0, d, glide(180, 900, d), t => rise(t) * (0.6 + 0.4 * Math.sin(t * Math.PI * 2 * 22)), { wave: 'saw', gain: 0.3 });
      filter(saw, { type: 'lp', f: glide(800, 5000, d) });
      mixInto(b, saw, 0);
      osc(b, 0, d, glide(90, 180, d), rise, { gain: 0.4 });
      return finish(b, { fade: 0.008 });
    }
  },
  ult_impact: {
    variants: 1,
    make(r, v) {
      const j = jit(v, 0.05), b = buffer(1.3);
      noise(b, 0, 0.03, ad(0.0003, 0.01), r, { gain: 1.2, filter: { type: 'hp', f: 1800 } });
      thump(b, 0, { f0: 130 * j, f1: 29, sweep: 0.07, decay: 0.4, gain: 1 });
      noise(b, 0, 0.9, ad(0.003, 0.2), r, { gain: 0.85, color: 'pink', filter: { type: 'lp', f: drop(5500 * j, 260, 0.16) } });
      crackle(b, 0.01, 0.6, 320, ad(0.005, 0.2), r, { gain: 0.4, f: 2600 });
      drive(b, 3);
      return finish(reverb(b, { mix: 0.32, size: 0.7, tail: 0.6 }));
    }
  },
  cutin_full: {
    // Vụt gió, trống cái, cồng, kèn đồng hợp âm Rê thứ: tiếng "ĐÙNG" lúc băng tên chiêu đập vào màn.
    make(r) {
      const b = buffer(2.0), T = 0.16;
      whoosh(b, 0, { dur: 0.2, f0: 500, f1: 5200, q: 1.3, gain: 0.9, peak: 0.75 }, r);
      taiko(b, T, r, 1, 105);
      partials(b, T, GONG, { gain: 0.3, attack: 0.004 });
      noise(b, T, 1.0, ad(0.002, 0.3), r, { gain: 0.18, filter: { type: 'hp', f: 3500 } });
      const br = buffer(1.2);
      for (const m of [50, 57, 62, 65]) brass(br, 0, m, 0.45, 0.6, 3200);
      mixInto(b, br, T, 0.9);
      drive(b, 1.6);
      return finish(reverb(b, { mix: 0.3, size: 0.7, tail: 0.8 }));
    }
  },
  cutin_ur: {
    // Cut-in tuyệt kỹ UR (dải son): vụt gió dày hơn, trống cái đôi (nhịp lấy đà và nhịp đập), chiêng trầm 0,8 lần GONG, kèn đồng
    // Rê thứ quãng thấp hơn cutin_full một quãng tám ở bè trầm, khánh đá rải cuối. Dài hơn cutin_full một chút, không chói.
    make(r) {
      const b = buffer(2.3), T = 0.18;
      whoosh(b, 0, { dur: 0.24, f0: 380, f1: 4600, q: 1.1, gain: 0.95, peak: 0.72 }, r);
      taiko(b, T - 0.1, r, 0.55, 95);
      taiko(b, T, r, 1, 88);
      gong(b, T, 0.8, 1.3, 0.38);
      noise(b, T, 0.9, ad(0.002, 0.28), r, { gain: 0.14, filter: { type: 'hp', f: 3800 } });
      const br = buffer(1.4);
      for (const m of [38, 50, 57, 62, 65]) brass(br, 0, m, 0.6, 0.55, 2800);
      mixInto(b, br, T, 0.85);
      [81, 86, 88].forEach((m, k) => bell(b, T + 0.28 + k * 0.07, midiHz(m), 0.4, 0.09));
      drive(b, 1.5);
      return finish(reverb(b, { mix: 0.32, size: 0.75, tail: 0.9 }));
    }
  },
  cutin_banner: {
    make(r) {
      const b = buffer(0.6);
      whoosh(b, 0, { dur: 0.16, f0: 700, f1: 4500, q: 1.3, gain: 0.9, peak: 0.75 }, r);
      taiko(b, 0.12, r, 0.8, 120);
      noise(b, 0.12, 0.35, ad(0.002, 0.1), r, { gain: 0.15, filter: { type: 'hp', f: 4000 } });
      return finish(reverb(b, { mix: 0.2, size: 0.5, tail: 0.4 }));
    }
  },

  // Kết quả
  win: {
    // Kèn hiệu Rê trưởng ngũ cung: A4 D5 E5 F#5 rồi A5 ngân dài, trống cái và cồng chốt.
    make(r) {
      const b = buffer(3.0);
      brass(b, 0, 69, 0.1); brass(b, 0.13, 74, 0.1); brass(b, 0.26, 76, 0.1); brass(b, 0.39, 78, 0.36);
      brass(b, 0.82, 81, 1.3, 1.1); brass(b, 0.82, 74, 1.3, 0.55); brass(b, 0.82, 78, 1.3, 0.55);
      osc(b, 0.82, 1.6, midiHz(38), ad(0.01, 0.6), { gain: 0.35 });
      taiko(b, 0, r, 0.6); taiko(b, 0.39, r, 0.7); taiko(b, 0.82, r, 1);
      partials(b, 0.82, GONG, { gain: 0.18, attack: 0.004 });
      [86, 90, 93, 98].forEach((m, k) => bell(b, 1.0 + k * 0.07, midiHz(m), 0.35, 0.12));
      return finish(reverb(b, { mix: 0.3, size: 0.7, tail: 1.0 }));
    }
  },
  lose: {
    // Kèn trombone buồn "uây uây uây uâyyy": bốn nốt đi xuống, nốt cuối rung và mở đóng như có chụp tiếng.
    make() {
      const b = buffer(3.0);
      const notes: [number, number, number][] = [[0, 55, 0.42], [0.48, 54, 0.42], [0.96, 53, 0.42], [1.44, 52, 1.3]];
      for (const [at, m, d] of notes) {
        const last = d > 1;
        const f = midiHz(m);
        const t = buffer(d + 0.2);
        const freq: Fn = x => f * (1 + 0.03 * Math.exp(-x / 0.05)) * (last ? 1 - 0.04 * Math.min(1, x / d) : 1);
        osc(t, 0, d + 0.15, freq, ahr(0.03, d - 0.05, 0.12), { wave: 'saw', gain: 0.5, vib: last ? { rate: 6, depth: 0.018, delay: 0.25 } : undefined });
        const wah: Fn = last
          ? x => 380 + 1000 * (0.5 + 0.5 * Math.sin(Math.PI * 2 * 2.6 * x - Math.PI / 2)) * Math.min(1, x / 0.15)
          : x => 380 + 1200 * Math.pow(Math.sin(Math.PI * Math.min(1, x / d)), 1.5);
        filter(t, { type: 'lp', f: wah, q: 3 });
        mixInto(b, t, at);
      }
      return finish(reverb(b, { mix: 0.2, size: 0.5, tail: 0.6 }));
    }
  },

  // Giao diện
  ui_click: {
    make(r) {
      const b = buffer(0.07);
      osc(b, 0, 0.06, glide(1800, 900, 0.02), ad(0.001, 0.018), { gain: 0.8 });
      noise(b, 0, 0.01, ad(0.0003, 0.002), r, { gain: 0.3, filter: { type: 'hp', f: 3000 } });
      return finish(b, { fade: 0.005 });
    }
  },
  ui_confirm: {
    make() {
      const b = buffer(0.28);
      osc(b, 0, 0.1, midiHz(83), ad(0.002, 0.035), { wave: 'tri', gain: 0.6 });
      osc(b, 0.055, 0.2, midiHz(90), ad(0.002, 0.07), { wave: 'tri', gain: 0.6 });
      osc(b, 0.055, 0.2, midiHz(102), ad(0.002, 0.04), { gain: 0.12 });
      return finish(b, { fade: 0.01 });
    }
  },
  ui_back: {
    make() {
      const b = buffer(0.2);
      osc(b, 0, 0.08, midiHz(86), ad(0.002, 0.03), { wave: 'tri', gain: 0.6 });
      osc(b, 0.05, 0.14, midiHz(81), ad(0.002, 0.05), { wave: 'tri', gain: 0.6 });
      return finish(b, { fade: 0.01 });
    }
  },
  ui_reward: {
    make() {
      const b = buffer(0.7);
      const coin = buffer(0.5);
      osc(coin, 0, 0.08, midiHz(83), ad(0.001, 0.05), { wave: 'square', gain: 0.35 });
      osc(coin, 0.07, 0.4, midiHz(88), ad(0.001, 0.2), { wave: 'square', gain: 0.35 });
      filter(coin, { type: 'lp', f: 6000 });
      mixInto(b, coin, 0);
      [95, 100, 103].forEach((m, k) => bell(b, 0.12 + k * 0.05, midiHz(m), 0.15, 0.15));
      return finish(reverb(b, { mix: 0.2, size: 0.4, tail: 0.3 }));
    }
  },

  // Kiểu trúng đòn mới
  hit_ice: {
    // Băng vỡ: tiếng tách cao, họa âm thủy tinh lệch, mảnh vụn lách tách.
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.06), b = buffer(0.5);
      noise(b, 0, 0.02, ad(0.0003, 0.005), r, { gain: 1, filter: { type: 'hp', f: 4000 } });
      partials(b, 0.002, [[2830 * j, 0.6, 0.12], [3410 * j, 0.35, 0.1], [4170 * j, 0.5, 0.09], [5590 * j, 0.4, 0.07], [7230 * j, 0.3, 0.05]], { gain: 0.25 });
      crackle(b, 0.004, 0.25, 900, ad(0.002, 0.07), r, { gain: 0.7, f: 6000, q: 1.2 });
      thump(b, 0, { f0: 180 * j, f1: 70, sweep: 0.02, decay: 0.06, gain: 0.6 });
      drive(b, 1.5);
      return finish(reverb(b, { mix: 0.25, size: 0.45, tail: 0.3 }));
    }
  },
  hit_shock: {
    // Sét giật: tiếng nổ tách, rè điện (saw rung 31 Hz cộng lách tách dày), tia rơi tần số.
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.08), b = buffer(0.45);
      noise(b, 0, 0.015, ad(0.0003, 0.004), r, { gain: 1.1, filter: { type: 'hp', f: 3000 } });
      const buzz = buffer(0.32);
      osc(buzz, 0, 0.3, t => 115 * j * (1 + 0.3 * Math.sin(t * Math.PI * 2 * 31)), ad(0.002, 0.09), { wave: 'saw', gain: 0.5 });
      crackle(buzz, 0, 0.3, 600, ad(0.001, 0.1), r, { gain: 0.9, f: 3500, q: 0.7 });
      filter(buzz, { type: 'hp', f: 300 });
      mixInto(b, buzz, 0.003);
      osc(b, 0, 0.25, drop(2600 * j, 500, 0.04), ad(0.001, 0.05), { wave: 'square', gain: 0.12 });
      thump(b, 0, { f0: 150, f1: 60, sweep: 0.02, decay: 0.05, gain: 0.5 });
      drive(b, 2.6);
      return finish(reverb(b, { mix: 0.15, size: 0.35, tail: 0.2 }));
    }
  },
  hit_poison: {
    // Độc: tiếng bẹp nhão rồi bong bóng sủi (sine vuốt lên ở thời điểm ngẫu nhiên).
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.08), b = buffer(0.6);
      noise(b, 0, 0.12, ad(0.002, 0.035), r, { gain: 0.9, color: 'pink', filter: { type: 'lp', f: drop(2200 * j, 400, 0.05), q: 2 } });
      thump(b, 0, { f0: 130 * j, f1: 55, sweep: 0.03, decay: 0.07, gain: 0.7 });
      for (let k = 0; k < 6; k++) {
        const at = 0.04 + r() * 0.35, f = (380 + r() * 500) * j;
        osc(b, at, 0.06, glide(f, f * 2.2, 0.05), ad(0.002, 0.018), { gain: 0.25 });
      }
      drive(b, 1.8);
      return finish(reverb(b, { mix: 0.2, size: 0.4, tail: 0.25 }));
    }
  },
  hit_water: {
    // Nước bắn: ào nhiễu rơi tần số, bụi nước cao, tiếng "bộp" giọt nước.
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.07), b = buffer(0.5);
      noise(b, 0, 0.3, ad(0.002, 0.08), r, { gain: 1, color: 'pink', filter: { type: 'bp', f: drop(3500 * j, 900, 0.06), q: 0.9 } });
      noise(b, 0.01, 0.35, ad(0.01, 0.1), r, { gain: 0.45, filter: { type: 'hp', f: 5000 } });
      osc(b, 0, 0.12, glide(300 * j, 900 * j, 0.08), ad(0.003, 0.03), { gain: 0.35 });
      crackle(b, 0.05, 0.3, 120, ad(0.01, 0.1), r, { gain: 0.4, f: 4500, q: 2 });
      thump(b, 0, { f0: 140, f1: 60, sweep: 0.02, decay: 0.06, gain: 0.6 });
      drive(b, 1.4);
      return finish(reverb(b, { mix: 0.2, size: 0.4, tail: 0.25 }));
    }
  },
  hit_wind: {
    // Gió chém (đòn thường): vệt gió sắc rơi tần số, đuôi gió ngắn. Tuyệt kỹ gió vẫn dùng wind_gust dài.
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.08), b = buffer(0.4);
      noise(b, 0, 0.12, ad(0.002, 0.04), r, { gain: 1, filter: { type: 'bp', f: glide(6000 * j, 1500 * j, 0.1), q: 2.2 } });
      whoosh(b, 0.01, { dur: 0.25, f0: 2500 * j, f1: 700 * j, q: 1.5, gain: 0.6, peak: 0.2 }, r);
      thump(b, 0, { f0: 150 * j, f1: 60, sweep: 0.02, decay: 0.05, gain: 0.55 });
      drive(b, 1.5);
      return finish(reverb(b, { mix: 0.2, size: 0.4, tail: 0.25 }));
    }
  },
  hit_holy: {
    // Ánh sáng thánh: thịch nhẹ, chuông sáng ba nốt, lấp lánh cao, vang dài.
    variants: 1,
    make(r, v) {
      const j = jit(v, 0.04), b = buffer(0.6);
      thump(b, 0, { f0: 160, f1: 70, sweep: 0.02, decay: 0.06, gain: 0.6, click: 0.3 }, r);
      [88, 95, 100].forEach((m, k) => bell(b, k * 0.015, midiHz(m) * j, 0.25, 0.35));
      osc(b, 0, 0.4, midiHz(76) * j, ahr(0.005, 0.05, 0.25), { wave: 'tri', gain: 0.25 });
      noise(b, 0, 0.35, ad(0.003, 0.12), r, { gain: 0.15, filter: { type: 'hp', f: 7000 } });
      return finish(reverb(b, { mix: 0.4, size: 0.55, tail: 0.4 }));
    }
  },

  // Tiếng bắn đạn
  shot_orb: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.08), b = buffer(0.25);
      osc(b, 0, 0.2, glide(400 * j, 1400 * j, 0.15), ad(0.004, 0.07), { fm: { ratio: 1.5, index: 2 }, gain: 0.5 });
      whoosh(b, 0, { dur: 0.2, f0: 1500, f1: 5000, q: 1.2, gain: 0.5, peak: 0.3 }, r);
      return finish(b, { fade: 0.01 });
    }
  },
  shot_bow: {
    // Dây cung bật (Karplus-Strong trầm tắt nhanh), tiếng tách, mũi tên vút đi.
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.06), b = buffer(0.35);
      pluck(b, 0, 110 * j, 0.25, r, { bright: 0.9, decay: 0.95, gain: 0.8 });
      noise(b, 0, 0.01, ad(0.0003, 0.002), r, { gain: 0.5, filter: { type: 'bp', f: 2500, q: 1 } });
      whoosh(b, 0.02, { dur: 0.2, f0: 2000, f1: 4500, q: 1.6, gain: 0.6, peak: 0.25 }, r);
      filter(b, { type: 'hp', f: 80 });
      return finish(b, { fade: 0.01 });
    }
  },
  shot_dart: {
    // Phi tiêu vút: gió cao hẹp, thêm tiếng huýt rơi cao độ như đi xa dần.
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.08), b = buffer(0.22);
      whoosh(b, 0, { dur: 0.2, f0: 3000 * j, f1: 7000 * j, q: 2.5, gain: 1, peak: 0.3 }, r);
      osc(b, 0, 0.18, glide(2600 * j, 1700 * j, 0.18), ahr(0.01, 0.06, 0.1), { gain: 0.12 });
      return finish(b, { fade: 0.01 });
    }
  },
  shot_talisman: {
    // Bùa phất: giấy phần phật (nhiễu nhấp nháy 28 lần mỗi giây), chuông nhỏ.
    variants: 1,
    make(r, v) {
      const j = jit(v, 0.05), b = buffer(0.4);
      const env = swell(0.25, 0.3);
      noise(b, 0, 0.25, t => env(t) * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 28)), r, { gain: 0.9, filter: { type: 'bp', f: 2200 * j, q: 1.2 } });
      bell(b, 0.02, midiHz(93) * j, 0.12, 0.2);
      return finish(reverb(b, { mix: 0.2, size: 0.35, tail: 0.2 }));
    }
  },
  shot_note: {
    // Nốt nhạc bay: hai tiếng đàn tranh gảy nhanh, mỗi biến thể một cặp nốt ngũ cung.
    variants: 2,
    make(r, v) {
      const b = buffer(0.6);
      const pair = ([[76, 83], [79, 86]] as const)[v]!;
      pluck(b, 0, midiHz(pair[0]), 0.5, r, { bright: 0.7, decay: 0.994, gain: 0.6 });
      pluck(b, 0.07, midiHz(pair[1]), 0.5, r, { bright: 0.7, decay: 0.994, gain: 0.5 });
      return finish(reverb(b, { mix: 0.25, size: 0.4, tail: 0.25 }));
    }
  },
  shot_bolt: {
    variants: 1,
    make(r, v) {
      const j = jit(v, 0.08), b = buffer(0.35);
      noise(b, 0, 0.02, ad(0.0003, 0.006), r, { gain: 1.2, filter: { type: 'hp', f: 2500 } });
      crackle(b, 0, 0.2, 1500, ad(0.001, 0.06), r, { gain: 1, f: 4000, q: 0.6 });
      osc(b, 0, 0.15, drop(3000 * j, 300, 0.03), ad(0.001, 0.04), { wave: 'saw', gain: 0.25 });
      thump(b, 0, { f0: 140, f1: 60, sweep: 0.02, decay: 0.05, gain: 0.4 });
      drive(b, 2);
      return finish(reverb(b, { mix: 0.15, size: 0.35, tail: 0.2 }));
    }
  },
  shot_water: {
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.08), b = buffer(0.3);
      noise(b, 0, 0.22, ad(0.01, 0.06), r, { gain: 1, color: 'pink', filter: { type: 'bp', f: glide(800 * j, 2500 * j, 0.15), q: 1.2 } });
      osc(b, 0, 0.1, glide(250 * j, 700 * j, 0.08), ad(0.003, 0.03), { gain: 0.35 });
      return finish(b, { fade: 0.01 });
    }
  },
  shot_wave: {
    // Sóng âm, sóng nước tỏa: tam giác rung nhanh và nhiễu nhấp nháy cùng nhịp 14 Hz, tâm lọc mở dần.
    make(r) {
      const b = buffer(0.45), env = swell(0.4, 0.3);
      osc(b, 0, 0.4, glide(180, 320, 0.4), env, { wave: 'tri', gain: 0.5, vib: { rate: 14, depth: 0.06 } });
      noise(b, 0, 0.4, t => env(t) * (0.6 + 0.4 * Math.sin(t * Math.PI * 2 * 14)), r, { gain: 0.4, color: 'pink', filter: { type: 'bp', f: glide(600, 2400, 0.4), q: 1.5 } });
      return finish(b, { fade: 0.02 });
    }
  },
  shot_blade: {
    // Kiếm khí: vụt gió cộng tiếng lưỡi kiếm ngân.
    variants: 1,
    make(r, v) {
      const j = jit(v, 0.06), b = buffer(0.4);
      whoosh(b, 0, { dur: 0.22, f0: 1500 * j, f1: 6000 * j, q: 1.8, gain: 0.9, peak: 0.35 }, r);
      partials(b, 0.01, [[2390 * j, 0.3, 0.16], [3170 * j, 0.5, 0.14], [4460 * j, 0.35, 0.1], [6020 * j, 0.2, 0.07]], { gain: 0.12, attack: 0.02 });
      return finish(reverb(b, { mix: 0.15, size: 0.35, tail: 0.2 }));
    }
  },
  shot_skull: {
    // Đầu lâu: tiếng rên ma (saw qua lọc dải hẹp trượt xuống), gió lạnh.
    make(r) {
      const b = buffer(0.5), t = buffer(0.45);
      osc(t, 0, 0.45, glide(260, 170, 0.45), swell(0.45, 0.3), { wave: 'saw', gain: 0.5, vib: { rate: 6, depth: 0.03 } });
      filter(t, { type: 'bp', f: glide(900, 500, 0.45), q: 4 });
      mixInto(b, t, 0);
      whoosh(b, 0, { dur: 0.4, f0: 500, f1: 1500, q: 1.2, gain: 0.4, peak: 0.3 }, r);
      return finish(reverb(b, { mix: 0.35, size: 0.5, tail: 0.3 }));
    }
  },
  shot_star: {
    make(r) {
      const b = buffer(0.4);
      [91, 95, 98, 103].forEach((m, k) => bell(b, k * 0.03, midiHz(m), 0.08, 0.25));
      noise(b, 0, 0.2, ad(0.005, 0.06), r, { gain: 0.2, filter: { type: 'hp', f: 7000 } });
      return finish(reverb(b, { mix: 0.3, size: 0.4, tail: 0.25 }));
    }
  },
  shot_coin: {
    // Búng đồng xu: tách kim loại rồi "tinh".
    variants: 1,
    make(r, v) {
      const j = jit(v, 0.05), b = buffer(0.4);
      noise(b, 0, 0.008, ad(0.0003, 0.002), r, { gain: 0.6, filter: { type: 'hp', f: 4000 } });
      partials(b, 0.002, [[2093 * j, 0.6, 0.15], [3150 * j, 0.2, 0.1], [5420 * j, 0.35, 0.08]], { gain: 0.4 });
      whoosh(b, 0.01, { dur: 0.15, f0: 2500, f1: 5000, q: 1.5, gain: 0.3, peak: 0.3 }, r);
      return finish(b, { fade: 0.02 });
    }
  },

  // Trạng thái, triệu hồi, pha boss, sóng quái
  st_debuff: {
    // Dính trạng thái xấu: "uầy" đi xuống, rung.
    make() {
      const b = buffer(0.4), t = buffer(0.38);
      osc(t, 0, 0.35, glide(620, 240, 0.32), ahr(0.01, 0.2, 0.12), { wave: 'square', gain: 0.4, vib: { rate: 9, depth: 0.03 } });
      filter(t, { type: 'lp', f: 1800 });
      mixInto(b, t, 0);
      return finish(b, { fade: 0.02 });
    }
  },
  st_charm: {
    // Mê hoặc: tiếng huýt trượt lên hai lần "u u", lấp lánh.
    make() {
      const b = buffer(0.8);
      osc(b, 0, 0.22, glide(600, 900, 0.18), ahr(0.02, 0.12, 0.08), { wave: 'tri', gain: 0.5, vib: { rate: 7, depth: 0.02 } });
      osc(b, 0.22, 0.32, glide(800, 1200, 0.25), ahr(0.02, 0.2, 0.1), { wave: 'tri', gain: 0.5, vib: { rate: 7, depth: 0.025 } });
      [93, 97].forEach((m, k) => bell(b, 0.25 + k * 0.05, midiHz(m), 0.12, 0.12));
      return finish(reverb(b, { mix: 0.3, size: 0.4, tail: 0.3 }));
    }
  },
  st_taunt: {
    // Khiêu khích: kèn "bép bép" kiểu trêu.
    make() {
      const b = buffer(0.6);
      brass(b, 0, 62, 0.07, 1, 2200);
      brass(b, 0.14, 62, 0.12, 1, 2200);
      return finish(b, { fade: 0.02 });
    }
  },
  st_stealth: {
    // Ẩn thân: vụt gió trượt xuống, tan dần.
    make(r) {
      const b = buffer(0.6);
      whoosh(b, 0, { dur: 0.45, f0: 4000, f1: 600, q: 1.4, gain: 0.8, peak: 0.2 }, r);
      noise(b, 0, 0.5, ad(0.01, 0.15), r, { gain: 0.2, filter: { type: 'hp', f: 6500 } });
      return finish(reverb(b, { mix: 0.3, size: 0.4, tail: 0.25 }));
    }
  },
  st_dispel: {
    // Xóa trạng thái: chuông thủy tinh rơi xuống.
    make(r) {
      const b = buffer(0.6);
      [100, 96, 91, 88].forEach((m, k) => bell(b, k * 0.04, midiHz(m), 0.12, 0.3));
      noise(b, 0, 0.25, ad(0.003, 0.08), r, { gain: 0.15, filter: { type: 'hp', f: 6000 } });
      return finish(reverb(b, { mix: 0.3, size: 0.4, tail: 0.25 }));
    }
  },
  st_drain: {
    // Mất nộ: tiếng hút đi xuống.
    make(r) {
      const b = buffer(0.45), t = buffer(0.4);
      osc(t, 0, 0.38, glide(800, 150, 0.35), swell(0.38, 0.75), { wave: 'saw', gain: 0.4 });
      filter(t, { type: 'lp', f: 1500 });
      mixInto(b, t, 0);
      whoosh(b, 0, { dur: 0.38, f0: 3000, f1: 700, q: 1.2, gain: 0.4, peak: 0.75 }, r);
      return finish(b, { fade: 0.02 });
    }
  },
  dot: {
    // Cháy, độc rỉ máu: xèo nhỏ, rất ngắn.
    variants: 2,
    make(r, v) {
      const b = buffer(0.18);
      noise(b, 0, 0.15, ad(0.003, 0.04), r, { gain: 0.6, filter: { type: 'bp', f: 3200 * jit(v, 0.15), q: 1 } });
      crackle(b, 0, 0.15, 400, ad(0.002, 0.05), r, { gain: 0.5, f: 3000 });
      return finish(b, { fade: 0.01 });
    }
  },
  spawn: {
    // Bùm khói: thịch, nhiễu hồng nở, chuông lấp lánh.
    make(r) {
      const b = buffer(0.6);
      thump(b, 0, { f0: 140, f1: 55, sweep: 0.03, decay: 0.08, gain: 0.8 });
      noise(b, 0, 0.35, ad(0.005, 0.09), r, { gain: 0.9, color: 'pink', filter: { type: 'lp', f: drop(4500, 600, 0.08) } });
      [86, 91].forEach((m, k) => bell(b, 0.05 + k * 0.04, midiHz(m), 0.1, 0.15));
      drive(b, 1.4);
      return finish(reverb(b, { mix: 0.25, size: 0.4, tail: 0.25 }));
    }
  },
  boss_phase: {
    // Boss sang pha: trống cái đôi, cồng, kèn trầm hợp âm Rê thứ dâng lên, gầm (nhiễu trầm).
    make(r) {
      const b = buffer(2.2);
      taiko(b, 0, r, 0.8, 90);
      taiko(b, 0.18, r, 1, 80);
      partials(b, 0.18, GONG.map(([f, a, t]) => [f * 0.75, a, t * 1.4] as const), { gain: 0.3, attack: 0.004 });
      const br = buffer(1.6);
      for (const m of [38, 45, 50, 53]) brass(br, 0, m, 0.9, 0.55, 1800);
      mixInto(b, br, 0.18, 0.9);
      noise(b, 0.18, 1.0, ahr(0.15, 0.4, 0.4), r, { gain: 0.35, color: 'brown', filter: { type: 'lp', f: 500, q: 1.5 } });
      drive(b, 1.6);
      return finish(reverb(b, { mix: 0.3, size: 0.7, tail: 0.8 }));
    }
  },
  wave_start: {
    // Sóng quái: ba tiếng trống cái dồn rồi tù và trầm.
    make(r) {
      const b = buffer(1.8);
      taiko(b, 0, r, 0.7, 110); taiko(b, 0.14, r, 0.8, 105); taiko(b, 0.28, r, 1, 95);
      const horn = buffer(1.2);
      brass(horn, 0, 45, 0.7, 1, 1400);
      brass(horn, 0, 52, 0.7, 0.6, 1400);
      mixInto(b, horn, 0.3, 0.9);
      drive(b, 1.4);
      return finish(reverb(b, { mix: 0.3, size: 0.65, tail: 0.6 }));
    }
  },

  // Màn Chiêu Mộ
  g_pull1: {
    // Quay 1 lượt: đồng xu rơi vào hòm, chuông xác nhận, trống nhỏ.
    make(r) {
      const b = buffer(0.8);
      partials(b, 0, [[2093, 0.6, 0.12], [3150, 0.2, 0.08], [5420, 0.35, 0.06]], { gain: 0.35 });
      partials(b, 0.07, [[2349, 0.6, 0.18], [3530, 0.2, 0.1], [6080, 0.3, 0.07]], { gain: 0.3 });
      taiko(b, 0.12, r, 0.5, 130);
      [86, 90, 93].forEach((m, k) => bell(b, 0.14 + k * 0.05, midiHz(m), 0.2, 0.2));
      return finish(reverb(b, { mix: 0.25, size: 0.45, tail: 0.35 }));
    }
  },
  g_pull10: {
    // Quay 10 lượt: mưa đồng xu, trống cái dồn, kèn dâng.
    make(r) {
      const b = buffer(1.5);
      for (let k = 0; k < 10; k++) {
        const at = k * 0.035 + r() * 0.015, f = 1900 + r() * 700;
        partials(b, at, [[f, 0.6, 0.1], [f * 1.5, 0.2, 0.07], [f * 2.6, 0.3, 0.05]], { gain: 0.18 });
      }
      for (let k = 0; k < 4; k++) taiko(b, 0.1 + k * 0.09, r, 0.45 + k * 0.15, 120 - k * 6);
      const br = buffer(1.0);
      for (const m of [62, 66, 69]) brass(br, 0, m, 0.35, 0.5, 3800);
      mixInto(b, br, 0.42, 0.8);
      [86, 90, 93, 98].forEach((m, k) => bell(b, 0.45 + k * 0.05, midiHz(m), 0.25, 0.15));
      return finish(reverb(b, { mix: 0.3, size: 0.55, tail: 0.5 }));
    }
  },
  g_fly: {
    // Thẻ bay vào chỗ: vụt ngắn và tiếng gảy Rê 4. gachaSfx.fly(i) đổi tốc độ phát để nâng cao độ theo thứ tự thẻ.
    make(r) {
      const b = buffer(0.45);
      whoosh(b, 0, { dur: 0.16, f0: 1500, f1: 4500, q: 1.5, gain: 0.7, peak: 0.6 }, r);
      pluck(b, 0.09, midiHz(62), 0.35, r, { bright: 0.65, decay: 0.993, gain: 0.55 });
      noise(b, 0.09, 0.02, ad(0.0005, 0.004), r, { gain: 0.35, filter: { type: 'bp', f: 2600, q: 1 } });
      return finish(b, { fade: 0.03 });
    }
  },
  g_flip_r: {
    // Lật thẻ R: tiếng giấy bật, mõ nhỏ.
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.05), b = buffer(0.3);
      noise(b, 0, 0.05, ad(0.001, 0.012), r, { gain: 1, filter: { type: 'bp', f: 2400 * j, q: 1.4 } });
      whoosh(b, 0, { dur: 0.08, f0: 1200, f1: 3500, q: 1.3, gain: 0.4, peak: 0.5 }, r);
      partials(b, 0.03, [[880 * j, 1, 0.04], [1990 * j, 0.35, 0.02]], { gain: 0.5 });
      return finish(reverb(b, { mix: 0.12, size: 0.3, tail: 0.15 }));
    }
  },
  g_flip_sr: {
    // Lật thẻ SR: giấy bật, vụt, chuông rải La thứ ngân, lấp lánh tím.
    make(r) {
      const b = buffer(1.0);
      noise(b, 0, 0.05, ad(0.001, 0.012), r, { gain: 1, filter: { type: 'bp', f: 2400, q: 1.4 } });
      whoosh(b, 0, { dur: 0.2, f0: 800, f1: 5000, q: 1.3, gain: 0.6, peak: 0.4 }, r);
      [81, 84, 88, 93].forEach((m, k) => bell(b, 0.05 + k * 0.06, midiHz(m), 0.35, 0.3));
      osc(b, 0.05, 0.6, midiHz(57), ahr(0.02, 0.2, 0.3), { wave: 'tri', gain: 0.25 });
      noise(b, 0.05, 0.6, ad(0.01, 0.2), r, { gain: 0.12, filter: { type: 'hp', f: 7000 } });
      return finish(reverb(b, { mix: 0.35, size: 0.55, tail: 0.5 }));
    }
  },
  g_flip_ssr: {
    // Lật thẻ SSR: giấy bật, chuông vàng rải nhanh Rê trưởng, lấp lánh. Kêu cùng lúc với g_ssr nên để mỏng, không có thân trầm.
    make(r) {
      const b = buffer(0.7);
      noise(b, 0, 0.05, ad(0.001, 0.012), r, { gain: 1, filter: { type: 'bp', f: 2400, q: 1.4 } });
      [86, 90, 93, 98].forEach((m, k) => bell(b, 0.01 + k * 0.03, midiHz(m), 0.25, 0.3));
      noise(b, 0, 0.5, ad(0.005, 0.15), r, { gain: 0.2, filter: { type: 'hp', f: 7500 } });
      return finish(reverb(b, { mix: 0.3, size: 0.5, tail: 0.4 }));
    }
  },
  g_flip_ur: {
    // Lật thẻ UR: khác SSR ở dải trầm và chất đồng. Lửa bùng "phựt" (nhiễu trầm mở lọc), chiêng đồng
    // thấp ngân, khánh đá hai nốt, chuông rải ngũ cung Rê đi xuống (SSR đi lên, sáng). Kêu chồng với g_ssr nên thân trầm
    // nằm dưới tiếng trống của g_ssr (chiêng 0,62 lần, dưới 200 Hz), phần cao thưa.
    make(r) {
      const b = buffer(1.6);
      noise(b, 0, 0.05, ad(0.001, 0.014), r, { gain: 0.9, filter: { type: 'bp', f: 1900, q: 1.2 } });
      noise(b, 0, 0.42, ahr(0.04, 0.06, 0.3), r, { gain: 0.55, color: 'brown', filter: { type: 'lp', f: glide(300, 2400, 0.25) } });
      crackle(b, 0.02, 0.5, 90, ad(0.01, 0.25), r, { gain: 0.25, f: 2200 });
      gong(b, 0.06, 0.62, 1.4, 0.42);
      bell(b, 0.08, midiHz(69), 0.55, 0.16);
      bell(b, 0.14, midiHz(76), 0.5, 0.13);
      [93, 90, 88, 86, 81].forEach((m, k) => bell(b, 0.2 + k * 0.05, midiHz(m), 0.3, 0.13));
      return finish(reverb(b, { mix: 0.34, size: 0.65, tail: 0.7, pre: 0.015 }));
    }
  },
  g_ssr_charge: {
    // Lấy đà trước khi lật SSR: gồng dâng 0,4 giây (nhiễu mở lọc, saw rung, chuông dồn), dừng ở đỉnh để lật và nổ.
    make(r) {
      const d = 0.4, b = buffer(d + 0.05);
      const rise: Fn = t => Math.pow(Math.min(1, t / d), 1.8);
      noise(b, 0, d, rise, r, { gain: 0.8, color: 'pink', filter: { type: 'bp', f: glide(400, 6000, d), q: 1.4 } });
      const saw = buffer(d);
      osc(saw, 0, d, glide(220, 880, d), t => rise(t) * (0.6 + 0.4 * Math.sin(t * Math.PI * 2 * 18)), { wave: 'saw', gain: 0.3 });
      filter(saw, { type: 'lp', f: glide(900, 5000, d) });
      mixInto(b, saw, 0);
      [74, 78, 81, 86, 90, 93].forEach((m, k) => bell(b, 0.05 + k * 0.055, midiHz(m), 0.08, 0.1 + k * 0.03));
      return finish(b, { fade: 0.01 });
    }
  },
  g_ssr: {
    // SSR nổ: chập xõe (crash), trống cái, cồng, kèn Rê trưởng, mưa chuông vàng.
    make(r) {
      const b = buffer(2.4);
      noise(b, 0, 0.03, ad(0.0003, 0.01), r, { gain: 1.2, filter: { type: 'hp', f: 1500 } });
      thump(b, 0, { f0: 110, f1: 30, sweep: 0.06, decay: 0.35, gain: 1 });
      taiko(b, 0, r, 1, 95);
      noise(b, 0, 1.6, ad(0.002, 0.45), r, { gain: 0.35, filter: [{ type: 'hp', f: 3500 }, { type: 'peak', f: 7000, q: 1, db: 4 }] });
      partials(b, 0.01, GONG, { gain: 0.3, attack: 0.004 });
      const br = buffer(1.6);
      for (const m of [50, 62, 66, 69, 74]) brass(br, 0, m, 0.8, 0.5, 4200);
      mixInto(b, br, 0.02, 0.9);
      [86, 90, 93, 98, 102, 105].forEach((m, k) => bell(b, 0.15 + k * 0.06, midiHz(m), 0.3, 0.15));
      drive(b, 1.6);
      return finish(reverb(b, { mix: 0.35, size: 0.8, tail: 1.0, pre: 0.02 }));
    }
  },
  g_done: {
    // Đóng màn: vụt trượt xuống, mõ, thịch nhẹ.
    make(r) {
      const b = buffer(0.4);
      whoosh(b, 0, { dur: 0.2, f0: 3500, f1: 700, q: 1.3, gain: 0.7, peak: 0.3 }, r);
      partials(b, 0.12, [[660, 1, 0.04], [1490, 0.35, 0.02]], { gain: 0.5 });
      thump(b, 0.12, { f0: 130, f1: 60, sweep: 0.02, decay: 0.05, gain: 0.4 });
      return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.15 }));
    }
  },

  // Màn Kho trang bị
  eq_equip: {
    // Mặc món: tiếng giáp kim loại khớp vào, thịch da, khóa cài tách.
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.04), b = buffer(0.45);
      noise(b, 0, 0.02, ad(0.0005, 0.004), r, { gain: 0.6, filter: { type: 'bp', f: 3500, q: 1.2 } });
      thump(b, 0, { f0: 190 * j, f1: 75, sweep: 0.02, decay: 0.06, gain: 0.7 });
      noise(b, 0.002, 0.1, ad(0.002, 0.03), r, { gain: 0.45, filter: { type: 'lp', f: 1500 } });
      partials(b, 0.004, [[1180 * j, 0.6, 0.09], [1870 * j, 0.45, 0.07], [2650 * j, 0.3, 0.05], [3920 * j, 0.2, 0.035]], { gain: 0.22 });
      partials(b, 0.07, [[2350 * j, 0.6, 0.03], [4100 * j, 0.3, 0.02]], { gain: 0.25 });
      drive(b, 1.4);
      return finish(reverb(b, { mix: 0.14, size: 0.3, tail: 0.18 }));
    }
  },
  eq_unequip: {
    // Tháo món: vụt trượt xuống, tiếng kim loại nhẹ và trầm hơn lúc mặc, thịch nhỏ.
    make(r) {
      const b = buffer(0.4);
      whoosh(b, 0, { dur: 0.14, f0: 3200, f1: 900, q: 1.3, gain: 0.6, peak: 0.3 }, r);
      partials(b, 0.08, [[880, 0.6, 0.07], [1390, 0.4, 0.05], [2010, 0.25, 0.035]], { gain: 0.25 });
      thump(b, 0.08, { f0: 150, f1: 65, sweep: 0.02, decay: 0.05, gain: 0.45 });
      return finish(reverb(b, { mix: 0.12, size: 0.3, tail: 0.15 }));
    }
  },
  eq_enhance: {
    // Cường hóa một cấp: búa gõ đe (tiếng tách, đe ngân lệch họa âm), tia lửa lách tách, chuông quãng năm.
    // Gốc Rê 5; equipSfx.enhance(level) đổi tốc độ phát để nâng cao độ theo ngũ cung khi giữ nút. Ngắn để 8 lần mỗi giây không nhòe.
    make(r) {
      const b = buffer(0.42);
      anvil(b, 0, midiHz(74), r, 1);
      crackle(b, 0.01, 0.12, 220, ad(0.002, 0.04), r, { gain: 0.25, f: 5000 });
      bell(b, 0.02, midiHz(81), 0.12, 0.18);
      return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.18 }));
    }
  },
  eq_enhance_big: {
    // Mốc +5, +10, +15: búa nặng xuống đe, trống cái, kèn Rê trưởng ngắn, chuông rải đi lên, lấp lánh.
    make(r) {
      const b = buffer(1.4);
      noise(b, 0, 0.025, ad(0.0003, 0.008), r, { gain: 1, filter: { type: 'hp', f: 1800 } });
      anvil(b, 0, midiHz(62), r, 1.2);
      taiko(b, 0, r, 0.8, 105);
      crackle(b, 0.01, 0.3, 300, ad(0.003, 0.1), r, { gain: 0.3, f: 5500 });
      const br = buffer(0.8);
      for (const m of [62, 66, 69, 74]) brass(br, 0, m, 0.28, 0.45, 4200);
      mixInto(b, br, 0.03, 0.8);
      [74, 78, 81, 86, 90].forEach((m, k) => bell(b, 0.08 + k * 0.045, midiHz(m), 0.3, 0.16));
      noise(b, 0.05, 0.8, ad(0.01, 0.22), r, { gain: 0.16, filter: { type: 'hp', f: 7000 } });
      drive(b, 1.4);
      return finish(reverb(b, { mix: 0.3, size: 0.55, tail: 0.55 }));
    }
  },
  eq_merge: {
    // Hợp nhất: ba tiếng kim loại dồn lên, vụt hút vào giữa, thịch và hợp âm chuông.
    make(r) {
      const b = buffer(1.0);
      [0, 0.08, 0.15].forEach((at, k) => partials(b, at, [[1300 + k * 260, 0.6, 0.06], [2100 + k * 380, 0.35, 0.04], [3500 + k * 500, 0.2, 0.03]], { gain: 0.22 }));
      whoosh(b, 0.1, { dur: 0.2, f0: 700, f1: 5000, q: 1.4, gain: 0.55, peak: 0.85 }, r);
      thump(b, 0.3, { f0: 170, f1: 60, sweep: 0.03, decay: 0.09, gain: 0.85 });
      noise(b, 0.3, 0.02, ad(0.0005, 0.005), r, { gain: 0.5, filter: { type: 'bp', f: 3000, q: 1 } });
      [74, 78, 81, 86].forEach(m => bell(b, 0.31, midiHz(m), 0.35, 0.14));
      noise(b, 0.31, 0.5, ad(0.01, 0.15), r, { gain: 0.12, filter: { type: 'hp', f: 7000 } });
      drive(b, 1.3);
      return finish(reverb(b, { mix: 0.28, size: 0.5, tail: 0.45 }));
    }
  },
  eq_dismantle: {
    // Phân rã: kim loại nứt vỡ (nhiều tiếng tách lệch giờ), mảnh vụn lách tách, bụi xì nhỏ dần, thịch trầm.
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.06), b = buffer(0.7);
      thump(b, 0, { f0: 130 * j, f1: 50, sweep: 0.03, decay: 0.08, gain: 0.7 });
      for (let k = 0; k < 6; k++) {
        const at = k * 0.018 + r() * 0.012;
        noise(b, at, 0.03, ad(0.0005, 0.008), r, { gain: 0.6 - k * 0.06, filter: { type: 'bp', f: (2000 + r() * 3000) * j, q: 1.5 } });
      }
      partials(b, 0.01, [[1650 * j, 0.5, 0.05], [2730 * j, 0.35, 0.035], [4180 * j, 0.2, 0.025]], { gain: 0.2 });
      crackle(b, 0.03, 0.35, 260, ad(0.005, 0.1), r, { gain: 0.35, f: 3800 });
      noise(b, 0.04, 0.55, ad(0.01, 0.16), r, { gain: 0.3, color: 'pink', filter: { type: 'bp', f: drop(5000, 1500, 0.2), q: 0.7 } });
      drive(b, 1.3);
      return finish(reverb(b, { mix: 0.15, size: 0.35, tail: 0.2 }));
    }
  },
  eq_forge: {
    // Rèn món phẩm thấp: hai búa gõ đe, nhúng nước xèo xèo, mõ báo xong.
    make(r) {
      const b = buffer(0.95);
      anvil(b, 0, midiHz(71), r, 0.8);
      anvil(b, 0.16, midiHz(74), r, 1);
      noise(b, 0.3, 0.5, ahr(0.01, 0.12, 0.2), r, { gain: 0.28, filter: [{ type: 'hp', f: 3500 }, { type: 'peak', f: 6500, q: 1, db: 3 }] });
      crackle(b, 0.3, 0.4, 180, ad(0.01, 0.12), r, { gain: 0.2, f: 4500 });
      partials(b, 0.55, [[880, 1, 0.05], [1990, 0.35, 0.025]], { gain: 0.4 });
      return finish(reverb(b, { mix: 0.18, size: 0.35, tail: 0.25 }));
    }
  },
  eq_forge_high: {
    // Rèn ra Sử Thi: búa gõ, vụt dâng, chuông rải La thứ ngân, lấp lánh tím (họ hàng với g_flip_sr).
    make(r) {
      const b = buffer(1.3);
      anvil(b, 0, midiHz(74), r, 1);
      whoosh(b, 0.08, { dur: 0.25, f0: 800, f1: 5500, q: 1.3, gain: 0.55, peak: 0.6 }, r);
      [81, 84, 88, 93, 96].forEach((m, k) => bell(b, 0.18 + k * 0.06, midiHz(m), 0.4, 0.26));
      osc(b, 0.18, 0.8, midiHz(57), ahr(0.02, 0.3, 0.35), { wave: 'tri', gain: 0.25 });
      noise(b, 0.18, 0.8, ad(0.01, 0.25), r, { gain: 0.14, filter: { type: 'hp', f: 7000 } });
      return finish(reverb(b, { mix: 0.35, size: 0.55, tail: 0.6 }));
    }
  },
  eq_forge_legend: {
    // Rèn ra Truyền Thuyết: búa nặng, trống cái, cồng, kèn Rê trưởng, mưa chuông vàng. Nhỏ hơn g_ssr một bậc.
    make(r) {
      const b = buffer(2.0);
      anvil(b, 0, midiHz(62), r, 1.2);
      thump(b, 0, { f0: 110, f1: 32, sweep: 0.06, decay: 0.3, gain: 0.9 });
      taiko(b, 0, r, 0.9, 98);
      partials(b, 0.01, GONG, { gain: 0.24, attack: 0.004 });
      const br = buffer(1.3);
      for (const m of [50, 62, 66, 69, 74]) brass(br, 0, m, 0.6, 0.45, 4200);
      mixInto(b, br, 0.03, 0.85);
      [86, 90, 93, 98, 102].forEach((m, k) => bell(b, 0.15 + k * 0.06, midiHz(m), 0.3, 0.15));
      noise(b, 0, 1.2, ad(0.002, 0.35), r, { gain: 0.25, filter: [{ type: 'hp', f: 3500 }, { type: 'peak', f: 7000, q: 1, db: 4 }] });
      drive(b, 1.5);
      return finish(reverb(b, { mix: 0.33, size: 0.75, tail: 0.85, pre: 0.02 }));
    }
  },

  // Cửa hàng
  shop_buy: {
    // Mua một món: ba đồng xu rơi xuống quầy gỗ, chuông két tiền "ting ting" quãng bốn.
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.05), b = buffer(0.55);
      wood(b, 0, r, 0.8);
      [0, 0.045, 0.08].forEach((at, k) => coin(b, at + r() * 0.01, (2600 + r() * 700) * j, r, 1 - k * 0.2));
      bell(b, 0.11, midiHz(88), 0.16, 0.22);
      bell(b, 0.16, midiHz(93), 0.22, 0.24);
      return finish(reverb(b, { mix: 0.14, size: 0.3, tail: 0.2 }));
    }
  },
  shop_buy_many: {
    // Mua nhiều lượt: túi tiền đổ ào lên quầy (cả chục đồng xu lệch giờ, dày dần rồi thưa), thịch túi, chuông két tiền ba nốt.
    make(r) {
      const b = buffer(0.95);
      wood(b, 0.02, r, 1, 520);
      thump(b, 0.03, { f0: 140, f1: 60, sweep: 0.02, decay: 0.06, gain: 0.6 });
      noise(b, 0.02, 0.35, ad(0.01, 0.12), r, { gain: 0.25, color: 'pink', filter: { type: 'bp', f: 3500, q: 0.8 } });
      for (let k = 0; k < 16; k++) {
        const at = 0.02 + Math.pow(k / 16, 1.4) * 0.38 + r() * 0.015;
        coin(b, at, 2300 + r() * 1400, r, 0.9 - k * 0.035);
      }
      bell(b, 0.3, midiHz(86), 0.18, 0.2);
      bell(b, 0.35, midiHz(90), 0.18, 0.2);
      bell(b, 0.4, midiHz(93), 0.28, 0.24);
      return finish(reverb(b, { mix: 0.16, size: 0.35, tail: 0.25 }));
    }
  },
  shop_shine: {
    // Món hiếm (bậc 3, 4): chuông rải nhanh Rê trưởng đi lên, lấp lánh. shopSfx.buy nâng cao độ ở bậc 4.
    make(r) {
      const b = buffer(0.8);
      [81, 86, 90, 93].forEach((m, k) => bell(b, k * 0.035, midiHz(m), 0.25, 0.2));
      noise(b, 0.02, 0.5, ad(0.005, 0.15), r, { gain: 0.14, filter: { type: 'hp', f: 7000 } });
      return finish(reverb(b, { mix: 0.3, size: 0.45, tail: 0.35 }));
    }
  },
  shop_shine_gold: {
    // Món bậc 5: mưa chuông vàng, hợp âm kèn Rê trưởng ngắn, lấp lánh dày. Nhỏ hơn rèn Truyền Thuyết.
    make(r) {
      const b = buffer(1.4);
      const br = buffer(0.9);
      for (const m of [62, 66, 69, 74]) brass(br, 0, m, 0.3, 0.4, 3800);
      mixInto(b, br, 0.04, 0.7);
      [86, 90, 93, 98, 102, 105].forEach((m, k) => bell(b, k * 0.045, midiHz(m), 0.3, 0.17));
      noise(b, 0, 0.9, ad(0.005, 0.25), r, { gain: 0.18, filter: [{ type: 'hp', f: 5000 }, { type: 'peak', f: 8000, q: 1, db: 4 }] });
      return finish(reverb(b, { mix: 0.32, size: 0.6, tail: 0.6 }));
    }
  },
  shop_deny: {
    // Thiếu tiền, hết lượt: túi rỗng lắc (một đồng xu lẻ loi), rồi hai tiếng "bủm bủm" vuông đi xuống, nốt sau trượt xuống như thở dài.
    make(r) {
      const b = buffer(0.55);
      noise(b, 0, 0.06, ad(0.003, 0.02), r, { gain: 0.35, color: 'pink', filter: { type: 'bp', f: 900, q: 0.9 } });
      coin(b, 0.02, 2900, r, 0.55);
      const t = buffer(0.5);
      osc(t, 0.07, 0.1, midiHz(62), ahr(0.004, 0.06, 0.03), { wave: 'square', gain: 0.32 });
      osc(t, 0.2, 0.28, glide(midiHz(57), midiHz(52), 0.25), ahr(0.004, 0.15, 0.1), { wave: 'square', gain: 0.32, vib: { rate: 9, depth: 0.012, delay: 0.05 } });
      filter(t, { type: 'lp', f: 1800, q: 0.9 });
      mixInto(b, t, 0);
      return finish(reverb(b, { mix: 0.1, size: 0.25, tail: 0.12 }));
    }
  },
  shop_refresh: {
    // Làm mới hàng: vụt, lật biển gỗ "cạch", hàng xáo lại (tràng giấy lật nhanh), chuông nhỏ báo hàng mới.
    make(r) {
      const b = buffer(0.75);
      whoosh(b, 0, { dur: 0.14, f0: 900, f1: 3800, q: 1.3, gain: 0.55, peak: 0.7 }, r);
      wood(b, 0.12, r, 1, 700);
      for (let k = 0; k < 9; k++) {
        const at = 0.17 + k * 0.024 + r() * 0.006;
        noise(b, at, 0.014, ad(0.0006, 0.004), r, { gain: 0.55 - k * 0.03, filter: { type: 'bp', f: 2600 + r() * 1200, q: 1.5 } });
      }
      bell(b, 0.42, midiHz(86), 0.18, 0.2);
      return finish(reverb(b, { mix: 0.13, size: 0.3, tail: 0.18 }));
    }
  },
  shop_tab: {
    // Đổi tab: lật mép giấy và tiếng tích gỗ nhỏ.
    variants: 2,
    make(r, v) {
      const j = jit(v, 0.06), b = buffer(0.16);
      noise(b, 0, 0.03, ad(0.0008, 0.008), r, { gain: 0.8, filter: { type: 'bp', f: 2800 * j, q: 1.4 } });
      partials(b, 0.004, [[1250 * j, 1, 0.022], [2900 * j, 0.3, 0.012]], { gain: 0.35 });
      return finish(b, { fade: 0.02 });
    }
  },

  // Phó bản
  dg_sweep: {
    // Một lượt càn quét: vụt rất ngắn, tiếng tách trúng, đồng xu nảy. Ngắn (0,16 giây) để 14 lượt mỗi giây vẫn tách bạch;
    // dungeonSfx.sweep(count) đổi tốc độ phát theo ngũ cung để nghe như thang đi lên.
    make(r) {
      const b = buffer(0.16);
      whoosh(b, 0, { dur: 0.05, f0: 2000, f1: 6000, q: 1.2, gain: 0.45, peak: 0.7 }, r);
      thump(b, 0.035, { f0: 210, f1: 95, sweep: 0.012, decay: 0.025, gain: 0.5, click: 0.4 }, r);
      coin(b, 0.045, midiHz(86), r, 0.75);
      return finish(b, { fade: 0.03 });
    }
  },
  dg_sweep_end: {
    // Càn quét xong: vài đồng xu dồn vào túi, chuông rải Rê trưởng đi lên, lấp lánh.
    make(r) {
      const b = buffer(0.9);
      thump(b, 0, { f0: 150, f1: 70, sweep: 0.02, decay: 0.05, gain: 0.5 });
      for (let k = 0; k < 5; k++) coin(b, k * 0.03 + r() * 0.01, 2400 + r() * 1000, r, 0.8 - k * 0.1);
      [74, 78, 81, 86].forEach((m, k) => bell(b, 0.08 + k * 0.05, midiHz(m), 0.3, 0.2));
      noise(b, 0.1, 0.5, ad(0.01, 0.15), r, { gain: 0.12, filter: { type: 'hp', f: 7000 } });
      return finish(reverb(b, { mix: 0.25, size: 0.45, tail: 0.35 }));
    }
  },
  dg_ticket: {
    // Mua vé: xé cuống vé (giấy rách lách tách, dải lọc trượt lên), rồi bấm lỗ vé "cạch" kim loại.
    make(r) {
      const b = buffer(0.45);
      crackle(b, 0, 0.15, 420, ahr(0.004, 0.1, 0.035), r, { gain: 0.6, f: 2600 });
      noise(b, 0, 0.15, ahr(0.004, 0.1, 0.035), r, { gain: 0.45, filter: { type: 'bp', f: glide(1400, 4200, 0.14), q: 1.1 } });
      thump(b, 0.2, { f0: 170, f1: 75, sweep: 0.015, decay: 0.04, gain: 0.6, click: 0.6 }, r);
      partials(b, 0.2, [[1900, 1, 0.035], [3150, 0.5, 0.022], [4700, 0.25, 0.014]], { gain: 0.22 });
      return finish(reverb(b, { mix: 0.12, size: 0.3, tail: 0.15 }));
    }
  },
  dg_enter: {
    // Vào phó bản: gió hút dâng lên, cửa đá đóng sầm (trống cái, thịch sâu, ầm đá), cồng nhỏ và kèn quãng năm trầm.
    make(r) {
      const b = buffer(1.7);
      whoosh(b, 0, { dur: 0.36, f0: 300, f1: 3200, q: 1.2, gain: 0.7, peak: 0.85 }, r);
      const at = 0.34;
      thump(b, at, { f0: 120, f1: 34, sweep: 0.05, decay: 0.28, gain: 1 });
      taiko(b, at, r, 0.85, 92);
      noise(b, at, 0.6, ad(0.005, 0.18), r, { gain: 0.45, color: 'brown', filter: { type: 'lp', f: 260 } });
      crackle(b, at, 0.3, 160, ad(0.005, 0.09), r, { gain: 0.25, f: 1800 });
      partials(b, at + 0.01, GONG, { gain: 0.16, attack: 0.004 });
      const br = buffer(1.0);
      for (const m of [50, 57, 62]) brass(br, 0, m, 0.42, 0.45, 2600);
      mixInto(b, br, at + 0.02, 0.75);
      drive(b, 1.4);
      return finish(reverb(b, { mix: 0.3, size: 0.7, tail: 0.7, pre: 0.02 }));
    }
  },

  // Tinh Anh
  el_star: {
    // Sao đạt: chíu nhỏ đi lên rồi chuông sao "ting" Rê 6 và lấp lánh. eliteSfx.star(n) nâng cao độ theo sao (Rê, Fa thăng, La).
    make(r) {
      const b = buffer(0.6);
      osc(b, 0, 0.07, glide(midiHz(74), midiHz(86), 0.06), ahr(0.004, 0.04, 0.02), { wave: 'tri', gain: 0.18 });
      thump(b, 0.05, { f0: 260, f1: 140, sweep: 0.01, decay: 0.025, gain: 0.3 });
      bell(b, 0.05, midiHz(86), 0.22, 0.3);
      partials(b, 0.05, [[midiHz(98), 0.4, 0.08], [midiHz(105), 0.2, 0.05]], { gain: 0.12 });
      noise(b, 0.05, 0.35, ad(0.004, 0.09), r, { gain: 0.14, filter: { type: 'hp', f: 7000 } });
      return finish(reverb(b, { mix: 0.22, size: 0.4, tail: 0.3 }));
    }
  },
  el_star_full: {
    // Đủ 3 sao: chuỗi chuông rải thật nhanh từ cao xuống thấp rồi lên lại, lấp lánh dài. Kêu chồng sau sao thứ ba.
    make(r) {
      const b = buffer(1.0);
      [98, 93, 90, 86, 90, 93, 98, 102].forEach((m, k) => bell(b, k * 0.03, midiHz(m), 0.2, 0.14));
      noise(b, 0, 0.8, ad(0.01, 0.25), r, { gain: 0.14, filter: [{ type: 'hp', f: 6000 }, { type: 'peak', f: 9000, q: 1, db: 4 }] });
      return finish(reverb(b, { mix: 0.32, size: 0.5, tail: 0.45 }));
    }
  },
  el_star_off: {
    // Sao không đạt: "tụp" mềm như ngọn nến tắt, hơi thổi xám và nốt tam giác trượt xuống nhẹ. Không buồn, không gắt.
    make(r) {
      const b = buffer(0.32);
      noise(b, 0, 0.12, ahr(0.01, 0.02, 0.05), r, { gain: 0.35, color: 'pink', filter: { type: 'bp', f: glide(1600, 600, 0.1), q: 1 } });
      osc(b, 0.01, 0.2, glide(midiHz(69), midiHz(64), 0.15), ahr(0.004, 0.05, 0.08), { wave: 'tri', gain: 0.22 });
      thump(b, 0.01, { f0: 180, f1: 110, sweep: 0.015, decay: 0.03, gain: 0.25 });
      filter(b, { type: 'lp', f: 2400, q: 0.7 });
      return finish(b, { fade: 0.04 });
    }
  },
  el_chest: {
    // Rương sao: chốt khóa bật "cạch", nắp gỗ kẽo kẹt mở, thịch, xu bung ra, chuông rải Rê trưởng đi lên, lấp lánh.
    make(r) {
      const b = buffer(1.3);
      anvil(b, 0, midiHz(79), r, 0.5);
      const cr = buffer(0.3);
      osc(cr, 0, 0.26, glide(150, 260, 0.24), ahr(0.02, 0.18, 0.05), { wave: 'saw', gain: 0.14 });
      crackle(cr, 0, 0.26, 90, ahr(0.02, 0.18, 0.05), r, { gain: 0.3, f: 1200, q: 2 });
      filter(cr, { type: 'bp', f: 900, q: 1.2 });
      mixInto(b, cr, 0.05);
      wood(b, 0.3, r, 0.9, 540);
      thump(b, 0.3, { f0: 150, f1: 70, sweep: 0.02, decay: 0.06, gain: 0.55 });
      for (let k = 0; k < 7; k++) coin(b, 0.33 + k * 0.025 + r() * 0.01, 2400 + r() * 1200, r, 0.8 - k * 0.07);
      [74, 78, 81, 86, 90].forEach((m, k) => bell(b, 0.36 + k * 0.045, midiHz(m), 0.3, 0.18));
      noise(b, 0.34, 0.7, ad(0.01, 0.22), r, { gain: 0.16, filter: { type: 'hp', f: 6500 } });
      return finish(reverb(b, { mix: 0.26, size: 0.5, tail: 0.45 }));
    }
  },
  el_sweep: {
    // Một lượt càn quét Tinh Anh: kiếm chém vụt rất ngắn, lưỡi kiếm ngân "keng" nhỏ. Ngắn 0,16 giây như dg_sweep;
    // eliteSfx.sweep(count) đổi tốc độ phát theo ngũ cung để nghe như thang đi lên.
    make(r) {
      const b = buffer(0.16);
      whoosh(b, 0, { dur: 0.045, f0: 2600, f1: 7000, q: 1.4, gain: 0.5, peak: 0.75 }, r);
      noise(b, 0.035, 0.012, ad(0.0003, 0.003), r, { gain: 0.5, filter: { type: 'hp', f: 3000 } });
      partials(b, 0.036, [[midiHz(86), 1, 0.05], [midiHz(86) * 2.41, 0.5, 0.03], [midiHz(86) * 3.9, 0.25, 0.02]], { gain: 0.24, attack: 0.0006 });
      thump(b, 0.035, { f0: 230, f1: 110, sweep: 0.01, decay: 0.02, gain: 0.35 });
      return finish(b, { fade: 0.03 });
    }
  },
  el_sweep_end: {
    // Càn quét Tinh Anh xong: tra kiếm vào vỏ "xoẹt cạch", mảnh tướng rơi vào túi, chuông rải Sol trưởng đi lên.
    make(r) {
      const b = buffer(0.95);
      whoosh(b, 0, { dur: 0.1, f0: 4500, f1: 1800, q: 1.6, gain: 0.4, peak: 0.8 }, r);
      anvil(b, 0.1, midiHz(76), r, 0.45);
      for (let k = 0; k < 4; k++) coin(b, 0.14 + k * 0.035 + r() * 0.01, 2200 + r() * 900, r, 0.7 - k * 0.1);
      [79, 83, 86, 91].forEach((m, k) => bell(b, 0.18 + k * 0.05, midiHz(m), 0.3, 0.19));
      noise(b, 0.2, 0.5, ad(0.01, 0.15), r, { gain: 0.11, filter: { type: 'hp', f: 7000 } });
      return finish(reverb(b, { mix: 0.25, size: 0.45, tail: 0.35 }));
    }
  },
  el_rule: {
    // Bảng luật hiện lên: cuộn giấy mở "soạt", trống cái gõ nhẹ, hai nốt sine mềm đi xuống quãng ba thứ (La 5, Fa thăng 5).
    // Cảnh báo kiểu "chú ý nhé", không còi, không sóng vuông.
    make(r) {
      const b = buffer(0.9);
      noise(b, 0, 0.14, ahr(0.02, 0.06, 0.05), r, { gain: 0.3, color: 'pink', filter: { type: 'bp', f: glide(900, 2600, 0.12), q: 0.9 } });
      taiko(b, 0.08, r, 0.45, 110);
      for (const [at, m] of [[0.1, 81], [0.3, 78]] as const) {
        const env = ahr(0.012, 0.1, 0.18);
        osc(b, at, 0.4, midiHz(m), env, { gain: 0.26, vib: { rate: 6, depth: 0.004, delay: 0.08 } });
        osc(b, at, 0.4, midiHz(m) * 2, env, { gain: 0.05 });
        osc(b, at, 0.4, midiHz(m - 12), env, { wave: 'tri', gain: 0.1 });
      }
      filter(b, { type: 'lp', f: 4200, q: 0.7 });
      return finish(reverb(b, { mix: 0.2, size: 0.45, tail: 0.35 }));
    }
  },
  el_enter: {
    // Vào trận Tinh Anh: rút kiếm (vụt cao, lưỡi kiếm ngân trượt lên), hai tiếng trống cái dồn, kèn Rê thứ trầm, cồng nhỏ.
    // Nặng hơn vào phó bản thường một chút.
    make(r) {
      const b = buffer(1.8);
      whoosh(b, 0, { dur: 0.22, f0: 1800, f1: 7500, q: 1.5, gain: 0.55, peak: 0.85 }, r);
      osc(b, 0.04, 0.5, glide(midiHz(84), midiHz(88), 0.2), ad(0.005, 0.18), { gain: 0.1, fm: { ratio: 2.41, index: 1.2 } });
      for (const at of [0.26, 0.42]) {
        taiko(b, at, r, at < 0.3 ? 0.75 : 0.95, 96);
        thump(b, at, { f0: 115, f1: 36, sweep: 0.05, decay: 0.2, gain: 0.7 });
      }
      partials(b, 0.43, GONG, { gain: 0.14, attack: 0.004 });
      const br = buffer(1.0);
      for (const m of [50, 53, 57, 62]) brass(br, 0, m, 0.45, 0.42, 2600);
      mixInto(b, br, 0.44, 0.75);
      drive(b, 1.4);
      return finish(reverb(b, { mix: 0.3, size: 0.7, tail: 0.7, pre: 0.02 }));
    }
  },

  // Tháp Thiên Thư và Thử Thách Trận Pháp
  tw_floor: {
    // Lên tầng: vụt đi lên (bậc thang sáng nhô lên), thịch nhẹ khi bậc đứng, đàn tranh và chuông rải ba nốt Rê ngũ cung đi lên,
    // trang sách lật. towerSfx.floor(tầng) nâng cao độ một nửa cung mỗi tầng, về gốc sau tầng mốc.
    make(r) {
      const b = buffer(1.1);
      whoosh(b, 0, { dur: 0.24, f0: 500, f1: 3200, q: 1.3, gain: 0.5, peak: 0.8 }, r);
      thump(b, 0.22, { f0: 170, f1: 80, sweep: 0.015, decay: 0.05, gain: 0.55, click: 0.3 }, r);
      [74, 78, 81].forEach((m, k) => {
        pluck(b, 0.22 + k * 0.07, midiHz(m), 0.7, r, { bright: 0.6, decay: 0.994, gain: 0.5 });
        bell(b, 0.22 + k * 0.07, midiHz(m + 12), 0.2, 0.1);
      });
      for (let k = 0; k < 5; k++) {
        noise(b, 0.3 + k * 0.03 + r() * 0.01, 0.014, ad(0.0006, 0.004), r, { gain: 0.3 - k * 0.04, filter: { type: 'bp', f: 2400 + r() * 1400, q: 1.5 } });
      }
      return finish(reverb(b, { mix: 0.22, size: 0.45, tail: 0.35 }));
    }
  },
  tw_chest_land: {
    // Tầng mốc, rương rơi: gió rơi xuống 0,3 giây, rương gỗ nện sàn đá ở 0,3 giây (thịch sâu, gỗ, đá), rồi rung lạch cạch
    // (gỗ gõ nhỏ và xu xóc bên trong). towerSfx hẹn sao cho cú nện trùng lúc rương chạm đất của TowerFx (0,5 giây).
    make(r) {
      const b = buffer(1.0);
      whoosh(b, 0, { dur: 0.3, f0: 3200, f1: 500, q: 1.2, gain: 0.45, peak: 0.85 }, r);
      const at = 0.3;
      thump(b, at, { f0: 130, f1: 42, sweep: 0.04, decay: 0.16, gain: 0.95 });
      wood(b, at, r, 1.1, 480);
      noise(b, at, 0.3, ad(0.004, 0.08), r, { gain: 0.35, color: 'brown', filter: { type: 'lp', f: 300 } });
      for (let k = 0; k < 7; k++) {
        const t = at + 0.08 + k * 0.045 + r() * 0.01;
        wood(b, t, r, 0.35 - k * 0.03, 700 + r() * 200);
        if (k % 2 === 0) coin(b, t + 0.01, 2600 + r() * 900, r, 0.45);
      }
      return finish(reverb(b, { mix: 0.18, size: 0.45, tail: 0.3 }));
    }
  },
  tw_chest_open: {
    // Tầng mốc, rương mở: nắp bật "bụp", chớp sáng (nhiễu cao bung), mưa chuông Rê trưởng, hợp âm kèn ngắn, cồng nhỏ, lấp lánh dài.
    make(r) {
      const b = buffer(2.0);
      thump(b, 0, { f0: 200, f1: 70, sweep: 0.02, decay: 0.08, gain: 0.7, click: 0.5 }, r);
      noise(b, 0, 0.5, ad(0.003, 0.12), r, { gain: 0.35, filter: [{ type: 'hp', f: 3000 }, { type: 'peak', f: 7000, q: 1, db: 4 }] });
      partials(b, 0.01, GONG, { gain: 0.1, attack: 0.004 });
      const br = buffer(1.0);
      for (const m of [62, 66, 69, 74]) brass(br, 0, m, 0.4, 0.4, 3800);
      mixInto(b, br, 0.03, 0.7);
      [86, 90, 93, 98, 102, 105].forEach((m, k) => bell(b, 0.05 + k * 0.05, midiHz(m), 0.32, 0.17));
      for (let k = 0; k < 8; k++) coin(b, 0.05 + k * 0.03 + r() * 0.01, 2500 + r() * 1300, r, 0.6 - k * 0.05);
      noise(b, 0.1, 1.3, ad(0.01, 0.4), r, { gain: 0.15, filter: [{ type: 'hp', f: 6000 }, { type: 'peak', f: 9000, q: 1, db: 4 }] });
      return finish(reverb(b, { mix: 0.32, size: 0.65, tail: 0.65 }));
    }
  },
  pz_submit: {
    // Nộp cách xếp: hai quân cờ gỗ đặt xuống sa bàn "cạch cạch", vụt ngắn đi lên, chuông nhỏ.
    make(r) {
      const b = buffer(0.5);
      wood(b, 0, r, 0.8, 760);
      wood(b, 0.07, r, 0.9, 680);
      whoosh(b, 0.1, { dur: 0.16, f0: 800, f1: 3600, q: 1.3, gain: 0.4, peak: 0.8 }, r);
      bell(b, 0.24, midiHz(86), 0.16, 0.18);
      return finish(reverb(b, { mix: 0.14, size: 0.3, tail: 0.2 }));
    }
  },
  pz_solved: {
    // Giải được: con dấu "Đã giải" nện xuống giấy (thịch, giấy đập), rồi chuông rải Rê trưởng lên tới quãng tám, lấp lánh.
    make(r) {
      const b = buffer(1.2);
      thump(b, 0, { f0: 160, f1: 55, sweep: 0.025, decay: 0.08, gain: 0.85 });
      noise(b, 0, 0.06, ad(0.001, 0.018), r, { gain: 0.6, color: 'pink', filter: { type: 'bp', f: 1300, q: 0.9 } });
      wood(b, 0, r, 0.7, 520);
      [74, 78, 81, 86].forEach((m, k) => bell(b, 0.14 + k * 0.06, midiHz(m), 0.3, 0.2));
      pluck(b, 0.32, midiHz(62), 0.8, r, { bright: 0.6, decay: 0.995, gain: 0.35 });
      noise(b, 0.2, 0.7, ad(0.01, 0.22), r, { gain: 0.13, filter: { type: 'hp', f: 7000 } });
      return finish(reverb(b, { mix: 0.26, size: 0.5, tail: 0.4 }));
    }
  },
  pz_fail: {
    // Chưa giải được: hai tiếng mõ đi xuống "cốc cốc" và một nốt tam giác trầm hơi lượn, nghe như "hừm, thử lại". Nhỏ, không buồn.
    make(r) {
      const b = buffer(0.6);
      for (const [at, f] of [[0, 940], [0.13, 700]] as const) {
        partials(b, at, [[f, 1, 0.045], [f * 2.26, 0.3, 0.02]], { gain: 0.5 });
        noise(b, at, 0.02, ad(0.0005, 0.006), r, { gain: 0.25, filter: { type: 'bp', f, q: 6 } });
      }
      osc(b, 0.22, 0.32, glide(midiHz(57), midiHz(55), 0.25), ahr(0.02, 0.12, 0.14), { wave: 'tri', gain: 0.22, vib: { rate: 5, depth: 0.01, delay: 0.08 } });
      filter(b, { type: 'lp', f: 3000, q: 0.7 });
      return finish(reverb(b, { mix: 0.14, size: 0.3, tail: 0.2 }));
    }
  },

  // Giữ Cổng Thiên Thư
  gt_horn: {
    // Còi sóng: trống cái gõ một tiếng rồi một hồi tù và trầm Rê 3, có tiếng quãng tám dưới mờ. gateSfx.horn(sóng) nâng
    // cao độ dần theo sóng (hornPlan).
    make(r) {
      const b = buffer(2.0);
      taiko(b, 0, r, 0.7, 96);
      tuva(b, 0.06, 50, 0.95, r, 1);
      tuva(b, 0.08, 38, 0.9, r, 0.35);
      return finish(reverb(b, { mix: 0.32, size: 0.75, tail: 0.75, pre: 0.02 }));
    }
  },
  gt_horn_boss: {
    // Sóng boss: trống cái dồn nhanh dần chín tiếng, nện lớn, rồi tù và hai lần: hồi đầu La 2 ngắn, hồi sau dài hơn, có
    // quãng tám trên. Tiếng thứ hai bắt đầu ở BOSS_HORN2_AT (gate.ts), chiêng sóng cuối đánh trùng lúc đó.
    make(r) {
      const b = buffer(3.6);
      const roll = [0, 0.2, 0.36, 0.48, 0.58, 0.66, 0.73, 0.79, 0.85];
      roll.forEach((at, k) => taiko(b, at, r, 0.45 + k * 0.05, 104 - k));
      taiko(b, 0.92, r, 1.1, 82);
      thump(b, 0.92, { f0: 110, f1: 34, sweep: 0.05, decay: 0.25, gain: 0.8 });
      tuva(b, 0.94, 45, 0.55, r, 1);
      tuva(b, 0.95, 33, 0.5, r, 0.3);
      taiko(b, 1.75, r, 0.9, 86);
      tuva(b, 1.75, 45, 1.05, r, 1);
      tuva(b, 1.77, 57, 1.0, r, 0.3);
      noise(b, 1.75, 1.2, ahr(0.2, 0.5, 0.4), r, { gain: 0.18, color: 'brown', filter: { type: 'lp', f: 380, q: 1.2 } });
      return finish(reverb(b, { mix: 0.34, size: 0.8, tail: 0.85, pre: 0.02 }));
    }
  },
  gt_gong: {
    // Chiêng lớn: dùi bọc vải (thịch mềm), thân chiêng trầm ngân dài với họa âm lệch, hai họa âm sát nhau đập nhẹ ("ong ong").
    make(r) {
      const b = buffer(3.4);
      thump(b, 0, { f0: 120, f1: 60, sweep: 0.03, decay: 0.08, gain: 0.6 });
      noise(b, 0, 0.08, ad(0.002, 0.02), r, { gain: 0.25, color: 'pink', filter: { type: 'bp', f: 600, q: 1 } });
      partials(b, 0.004, GONG.map(([f, a, t]) => [f * 0.62, a, t * 2.6] as const), { gain: 0.42, attack: 0.006 });
      partials(b, 0.004, [[122, 0.5, 2.2], [123.6, 0.5, 2.2]], { gain: 0.3, attack: 0.01 });
      drive(b, 1.2);
      return finish(reverb(b, { mix: 0.3, size: 0.8, tail: 0.9 }));
    }
  },
  gt_hit: {
    // Cổng trúng đòn: bìa sách gỗ bị nện "bộp", giấy dồn đập. Ngắn, trầm, không chói; gateSfx giới hạn tần suất và luân
    // phiên cao độ khi cả đàn quái đánh.
    variants: 3,
    make(r, v) {
      const b = buffer(0.26);
      bookSlam(b, 0, r, 1, 400 * jit(v, 0.08));
      drive(b, 1.3);
      filter(b, { type: 'lp', f: 5000, q: 0.7 });
      return finish(reverb(b, { mix: 0.1, size: 0.25, tail: 0.08 }), { fade: 0.04 });
    }
  },
  gt_crack: {
    // Cổng nứt thêm: gỗ kêu kẽo kẹt trầm rồi răng rắc, vài mảnh dăm nhỏ rơi.
    make(r) {
      const b = buffer(0.75);
      const cr = buffer(0.4);
      osc(cr, 0, 0.35, glide(130, 85, 0.3), ahr(0.02, 0.2, 0.1), { wave: 'saw', gain: 0.16 });
      crackle(cr, 0, 0.35, 70, ahr(0.02, 0.2, 0.1), r, { gain: 0.35, f: 900, q: 2 });
      filter(cr, { type: 'bp', f: 700, q: 1.1 });
      mixInto(b, cr, 0);
      crackle(b, 0.18, 0.22, 380, ad(0.003, 0.07), r, { gain: 0.6, f: 2400, q: 1.2 });
      thump(b, 0.18, { f0: 160, f1: 80, sweep: 0.015, decay: 0.04, gain: 0.5 });
      for (let k = 0; k < 3; k++) wood(b, 0.3 + k * 0.07 + r() * 0.02, r, 0.25 - k * 0.05, 900 + r() * 400);
      return finish(reverb(b, { mix: 0.16, size: 0.35, tail: 0.2 }));
    }
  },
  gt_broken: {
    // Cổng vỡ: nện lớn, gỗ gãy (răng rắc dày rồi tiếng "rắc" giòn), sách đổ ào xuống thưa dần, giấy bay phất phơ, gió nhẹ.
    make(r) {
      const b = buffer(3.0);
      taiko(b, 0, r, 1, 78);
      thump(b, 0, { f0: 120, f1: 30, sweep: 0.06, decay: 0.3, gain: 1 });
      crackle(b, 0, 0.4, 520, ad(0.004, 0.12), r, { gain: 0.8, f: 2200, q: 1 });
      noise(b, 0.12, 0.05, ad(0.0005, 0.012), r, { gain: 0.7, filter: { type: 'hp', f: 2500 } });
      wood(b, 0.12, r, 1.2, 760);
      noise(b, 0.05, 0.8, ad(0.01, 0.25), r, { gain: 0.4, color: 'brown', filter: { type: 'lp', f: 300 } });
      let t = 0.32;
      for (let k = 0; k < 11; k++) {
        bookSlam(b, t, r, 0.85 - k * 0.06, 340 + r() * 220);
        t += 0.06 + k * 0.012 + r() * 0.03;
      }
      whoosh(b, 0.35, { dur: 1.6, f0: 600, f1: 2400, q: 0.8, gain: 0.25, peak: 0.3 }, r);
      paperFlutter(b, 0.4, 2.2, 70, r, 1);
      return finish(reverb(b, { mix: 0.3, size: 0.7, tail: 0.7 }));
    }
  },
  gt_clear: {
    // Dọn xong một sóng: một tiếng mõ và một nốt đàn tranh La 5 có chuông mỏng phủ, thở ra nhẹ nhõm.
    make(r) {
      const b = buffer(0.9);
      partials(b, 0, [[880, 1, 0.05], [880 * 2.26, 0.3, 0.02]], { gain: 0.35 });
      noise(b, 0, 0.02, ad(0.0005, 0.006), r, { gain: 0.2, filter: { type: 'bp', f: 880, q: 6 } });
      pluck(b, 0.05, midiHz(81), 0.8, r, { bright: 0.5, decay: 0.995, gain: 0.45 });
      bell(b, 0.05, midiHz(93), 0.25, 0.08);
      return finish(reverb(b, { mix: 0.24, size: 0.45, tail: 0.35 }));
    }
  },
  gt_enter: {
    // Vào trận Giữ Cổng: trang sách lật nhanh, bìa sách đóng "bộp", hai tiếng trống cái và hồi tù và ngắn Rê 3.
    make(r) {
      const b = buffer(1.9);
      for (let k = 0; k < 8; k++) {
        noise(b, k * 0.025 + r() * 0.008, 0.03, ad(0.001, 0.008), r, { gain: 0.28 - k * 0.02, color: 'pink', filter: { type: 'bp', f: 2200 + r() * 1800, q: 1.4 } });
      }
      bookSlam(b, 0.22, r, 1, 380);
      taiko(b, 0.34, r, 0.75, 98);
      taiko(b, 0.5, r, 0.95, 90);
      tuva(b, 0.52, 50, 0.5, r, 0.85);
      return finish(reverb(b, { mix: 0.3, size: 0.7, tail: 0.6, pre: 0.02 }));
    }
  },
  gt_pick: {
    // Chọn độ khó: mõ gõ một tiếng và nốt đàn tranh trầm ngắn. gateSfx.pick hạ cao độ theo độ khó.
    make(r) {
      const b = buffer(0.4);
      partials(b, 0, [[760, 1, 0.04], [760 * 2.26, 0.3, 0.018]], { gain: 0.45 });
      noise(b, 0, 0.02, ad(0.0005, 0.005), r, { gain: 0.22, filter: { type: 'bp', f: 760, q: 6 } });
      pluck(b, 0.01, midiHz(62), 0.35, r, { bright: 0.45, decay: 0.993, gain: 0.35 });
      return finish(reverb(b, { mix: 0.14, size: 0.3, tail: 0.15 }), { fade: 0.05 });
    }
  },
  gt_record: {
    // Kỷ lục mới: trống cái, chiêng nhỏ, chuông rải Rê trưởng lên quãng tám và đàn tranh, lấp lánh.
    make(r) {
      const b = buffer(1.8);
      taiko(b, 0, r, 0.8, 100);
      partials(b, 0.01, GONG.map(([f, a, t]) => [f * 1.3, a, t * 1.2] as const), { gain: 0.2, attack: 0.004 });
      [74, 78, 81, 86, 90].forEach((m, k) => bell(b, 0.12 + k * 0.06, midiHz(m), 0.32, 0.18));
      [62, 69, 74].forEach((m, k) => pluck(b, 0.12 + k * 0.06, midiHz(m), 0.8, r, { bright: 0.6, decay: 0.995, gain: 0.3 }));
      noise(b, 0.2, 0.9, ad(0.01, 0.3), r, { gain: 0.13, filter: { type: 'hp', f: 6500 } });
      return finish(reverb(b, { mix: 0.3, size: 0.6, tail: 0.55 }));
    }
  },

  // Săn Boss
  bs_enter: {
    // Bấm Đánh ở màn Săn Boss: trống cái ba tiếng "tùng tùng tùng" mạnh dần, chiêng nhỏ đánh cùng tiếng thứ ba, hồi tù và
    // ngắn La 2 như hiệu lệnh xuất quân.
    make(r) {
      const b = buffer(1.9);
      [0, 0.17, 0.34].forEach((at, k) => taiko(b, at, r, 0.6 + k * 0.2, 100 - k * 6));
      gong(b, 0.34, 1.25, 0.8, 0.22);
      tuva(b, 0.38, 45, 0.55, r, 0.85);
      tuva(b, 0.4, 33, 0.5, r, 0.25);
      return finish(reverb(b, { mix: 0.3, size: 0.7, tail: 0.6, pre: 0.02 }));
    }
  },
  bs_appear: {
    // Boss xuất hiện: trống cái dồn nhanh dần tám tiếng, nện lớn và chiêng lớn trầm cùng lúc (APPEAR_VOICE_AT trong
    // boss.ts, tiếng riêng của từng boss vào đúng lúc này), đất rung ầm ầm phía dưới.
    make(r) {
      const b = buffer(3.2);
      [0, 0.22, 0.4, 0.53, 0.63, 0.7, 0.76, 0.81].forEach((at, k) => taiko(b, at, r, 0.4 + k * 0.06, 106 - k * 2));
      taiko(b, 0.86, r, 1.2, 78);
      thump(b, 0.86, { f0: 120, f1: 30, sweep: 0.06, decay: 0.3, gain: 0.9 });
      gong(b, 0.87, 0.55, 2.4, 0.4);
      noise(b, 0.86, 1.6, ahr(0.05, 0.5, 0.8), r, { gain: 0.25, color: 'brown', filter: { type: 'lp', f: 300, q: 1 } });
      return finish(reverb(b, { mix: 0.32, size: 0.85, tail: 0.9, pre: 0.02 }));
    }
  },
  bs_roar: {
    // Tiếng gầm của boss, chọn biến thể theo boss (BOSS_VOICE trong boss.ts): 0 gầm hổ tròn (Hổ Cảnh Dương Cương),
    // 1 gầm bị giật lag (một đoạn lặp ba lần, có khoảng hụt, Yêu Quái Giật Lag), 2 gầm khàn trầm kèm tiếng phì của trăn
    // (Chằn Tinh). Không phải còi: saw trầm qua formant "ô a", cổ họng rung gắt.
    variants: 3,
    make(r, v) {
      const b = buffer(2.2);
      if (v === 1) mixInto(b, stutter(roarBuf(0.95, r, 1.05), 0.3, 0.075, 3, 0.035), 0);
      else if (v === 2) {
        mixInto(b, roarBuf(1.25, r, 0.8), 0);
        noise(b, 0.9, 0.8, ahr(0.08, 0.35, 0.3), r, { gain: 0.16, filter: [{ type: 'hp', f: 2600 }, { type: 'lp', f: 7000 }] });
      } else mixInto(b, roarBuf(1.15, r, 1), 0);
      return finish(reverb(b, { mix: 0.26, size: 0.7, tail: 0.6, pre: 0.015 }), { fade: 0.08 });
    }
  },
  bs_cry: {
    // Đại Bàng Tinh: hai cú đập cánh trầm, rồi tiếng chim lớn kêu rít vuốt xuống, khàn (rung gắt 55 Hz), lọc cho ấm.
    make(r) {
      const b = buffer(1.9);
      for (const at of [0, 0.22]) {
        whoosh(b, at, { dur: 0.22, f0: 260, f1: 900, q: 0.7, gain: 0.5, peak: 0.4 }, r);
        thump(b, at + 0.13, { f0: 95, f1: 50, sweep: 0.02, decay: 0.05, gain: 0.35 });
      }
      const t = buffer(1.3);
      const f: Fn = x => (x < 0.1 ? 950 + 650 * (x / 0.1) : 1600 * Math.pow(0.55, Math.min(1, (x - 0.1) / 0.8)));
      const env = ahr(0.03, 0.5, 0.4);
      const rough: Fn = x => env(x) * (0.7 + 0.3 * Math.sin(2 * Math.PI * 55 * x));
      osc(t, 0, 1.2, f, rough, { wave: 'saw', gain: 0.2, vib: { rate: 9, depth: 0.012 } });
      osc(t, 0, 1.2, f, rough, { wave: 'tri', gain: 0.25 });
      noise(t, 0, 1.0, rough, r, { gain: 0.12, color: 'pink', filter: { type: 'bp', f: 2200, q: 1.5 } });
      filter(t, { type: 'lp', f: 3600, q: 0.7 });
      drive(t, 1.6);
      mixInto(b, t, 0.42, 0.9);
      return finish(reverb(b, { mix: 0.3, size: 0.75, tail: 0.6, pre: 0.02 }));
    }
  },
  bs_creak: {
    // Tiếng gỗ của boss máy móc, chọn biến thể theo boss: 0 Xe Kéo Ngược (bánh xe gỗ lăn lùi kẽo kẹt ba vòng, xóc thịch,
    // phanh gỗ "két"), 1 Chốt Rút (chốt gỗ rút ra "cạch cạch", ghế gỗ bị kéo lê rít một hồi, đặt xuống "cộp").
    variants: 2,
    make(r, v) {
      const b = buffer(1.9);
      if (v === 0) {
        for (let k = 0; k < 3; k++) {
          const at = k * 0.36;
          creak(b, at, 0.3, 150 - k * 12, r, 0.8);
          thump(b, at + 0.29, { f0: 140, f1: 70, sweep: 0.015, decay: 0.05, gain: 0.6 });
          wood(b, at + 0.29, r, 0.4, 480);
        }
        creak(b, 1.1, 0.42, 230, r, 1);
        taiko(b, 1.5, r, 0.6, 90);
      } else {
        for (const [at, f] of [[0, 720], [0.11, 860]] as const) {
          wood(b, at, r, 0.9, f);
          crackle(b, at, 0.05, 400, ad(0.002, 0.015), r, { gain: 0.4, f: 2600, q: 1.3 });
        }
        creak(b, 0.3, 0.7, 260, r, 1);
        creak(b, 0.45, 0.5, 190, r, 0.5);
        wood(b, 1.05, r, 1, 400);
        thump(b, 1.05, { f0: 150, f1: 70, sweep: 0.02, decay: 0.06, gain: 0.7 });
      }
      return finish(reverb(b, { mix: 0.22, size: 0.5, tail: 0.4 }));
    }
  },
  bs_count: {
    // Thằng Đếm Người: mõ đếm bốn tiếng đi lên ngũ cung "một, hai, ba, bốn", rồi trống cái và phách "chát" như chốt sổ.
    make(r) {
      const b = buffer(1.4);
      [0, 2, 4, 7].forEach((s, k) => mo(b, k * 0.16, 820 * Math.pow(2, s / 12), r, 0.5 + k * 0.08));
      taiko(b, 0.66, r, 0.9, 96);
      for (const at of [0.66, 0.672]) noise(b, at, 0.015, ad(0.0005, 0.004), r, { gain: 0.6, filter: { type: 'bp', f: 1500, q: 1.2 } });
      wood(b, 0.66, r, 0.7, 980);
      return finish(reverb(b, { mix: 0.24, size: 0.55, tail: 0.4 }));
    }
  },
  bs_phase: {
    // Boss sang pha: chiêng đánh mạnh, hai tiếng trống cái nặng, ầm trầm. bossSfx.phase hạ cao độ theo pha cho nặng dần.
    make(r) {
      const b = buffer(2.4);
      taiko(b, 0, r, 1, 86);
      thump(b, 0, { f0: 110, f1: 36, sweep: 0.05, decay: 0.22, gain: 0.7 });
      gong(b, 0.01, 0.7, 1.9, 0.36);
      taiko(b, 0.28, r, 0.9, 80);
      noise(b, 0.02, 1.0, ahr(0.04, 0.3, 0.5), r, { gain: 0.18, color: 'brown', filter: { type: 'lp', f: 320 } });
      return finish(reverb(b, { mix: 0.3, size: 0.75, tail: 0.75, pre: 0.02 }));
    }
  },
  bs_rage: {
    // Pha cuối, boss nổi điên: trống cái dồn rất nhanh mười hai tiếng mạnh dần, nện và chiêng lớn hai lần, tù và trầm gắt
    // Rê 2 cộng quãng năm (méo hơn còi sóng), đất rung kéo dài. RAGE_VOICE_AT (boss.ts) là lúc tiếng riêng của boss chen vào.
    make(r) {
      const b = buffer(3.6);
      for (let k = 0; k < 12; k++) taiko(b, k * 0.05 + k * k * 0.0004, r, 0.4 + k * 0.05, 104 - k);
      taiko(b, 0.66, r, 1.3, 74);
      thump(b, 0.66, { f0: 130, f1: 28, sweep: 0.07, decay: 0.35, gain: 1 });
      gong(b, 0.67, 0.5, 2.2, 0.38);
      gong(b, 1.2, 0.56, 1.8, 0.3);
      taiko(b, 1.2, r, 1, 80);
      const horn = buffer(2.2);
      tuva(horn, 0, 38, 1.3, r, 1);
      tuva(horn, 0.02, 45, 1.25, r, 0.45);
      drive(horn, 2.2);
      mixInto(b, horn, 0.7, 0.85);
      noise(b, 0.66, 2.4, ahr(0.1, 1.0, 1.0), r, { gain: 0.3, color: 'brown', filter: { type: 'lp', f: 280, q: 1.1 } });
      return finish(reverb(b, { mix: 0.34, size: 0.85, tail: 0.9, pre: 0.02 }));
    }
  },
  bs_slam: {
    // Đòn lớn của boss chạm đội ta: trống cái nện rất trầm, đất rung, chiêng nứt ngắn, đá vụn. bossSfx giới hạn tần suất.
    variants: 3,
    make(r, v) {
      const b = buffer(1.1);
      const k = jit(v, 0.06);
      taiko(b, 0, r, 1.1, 72 * k);
      thump(b, 0, { f0: 120 * k, f1: 32, sweep: 0.05, decay: 0.22, gain: 0.9 });
      noise(b, 0.01, 0.7, ad(0.01, 0.22), r, { gain: 0.45, color: 'brown', filter: { type: 'lp', f: 260 } });
      partials(b, 0.005, GONG.slice(0, 5).map(([f, a, t]) => [f * 1.05 * k, a, t * 0.25] as const), { gain: 0.16, attack: 0.002 });
      crackle(b, 0.03, 0.25, 160, ad(0.003, 0.08), r, { gain: 0.3, f: 1800, q: 1 });
      drive(b, 1.5);
      return finish(reverb(b, { mix: 0.2, size: 0.5, tail: 0.35 }), { fade: 0.05 });
    }
  },
  bs_milestone: {
    // Vượt mốc phần trăm: chiêng nhỏ (khánh) và nốt đàn tranh La 4 có chuông mỏng phủ. bossSfx.milestone nâng cao độ theo
    // mốc (ngũ cung đi lên).
    make(r) {
      const b = buffer(1.3);
      gong(b, 0, 1.7, 0.6, 0.2);
      pluck(b, 0.01, midiHz(69), 1.0, r, { bright: 0.55, decay: 0.995, gain: 0.45 });
      bell(b, 0.02, midiHz(81), 0.3, 0.1);
      return finish(reverb(b, { mix: 0.26, size: 0.5, tail: 0.4 }));
    }
  },
  bs_tick: {
    // Một tiếng mõ đếm giờ. bossSfx.countdown gõ dồn hơn và cao dần khi gần hết 60 giây.
    make(r) {
      const b = buffer(0.22);
      mo(b, 0, 1040, r, 0.8);
      return finish(reverb(b, { mix: 0.08, size: 0.2, tail: 0.06 }), { fade: 0.03 });
    }
  },
  bs_timeup: {
    // Hết 60 giây mà boss còn đứng: chiêng lớn một tiếng, hai tiếng trống chậm, tù và La 2 dài hạ hơi. Thu quân, không buồn.
    make(r) {
      const b = buffer(3.0);
      taiko(b, 0, r, 0.9, 90);
      gong(b, 0.005, 0.62, 2.2, 0.36);
      taiko(b, 0.5, r, 0.7, 84);
      tuva(b, 0.5, 45, 1.1, r, 0.8);
      tuva(b, 0.52, 40, 1.0, r, 0.3);
      return finish(reverb(b, { mix: 0.32, size: 0.8, tail: 0.85, pre: 0.02 }));
    }
  },
  bs_kill: {
    // Boss gục: nện lớn, thân boss đổ sập ầm (rắc, đất rung dài), chiêng lớn, ba tiếng trống thắng trận, tù và đi lên Rê 3
    // tới La 3, đàn tranh rải Rê ngũ cung và chuông.
    make(r) {
      const b = buffer(3.8);
      taiko(b, 0, r, 1.3, 70);
      thump(b, 0, { f0: 130, f1: 26, sweep: 0.08, decay: 0.4, gain: 1 });
      crackle(b, 0.02, 0.35, 420, ad(0.004, 0.1), r, { gain: 0.6, f: 2000, q: 1 });
      noise(b, 0.05, 1.4, ahr(0.04, 0.4, 0.8), r, { gain: 0.4, color: 'brown', filter: { type: 'lp', f: 300 } });
      gong(b, 0.35, 0.55, 2.6, 0.38);
      [1.0, 1.18, 1.36].forEach((at, k) => taiko(b, at, r, 0.7 + k * 0.12, 98 - k * 4));
      tuva(b, 1.38, 50, 0.4, r, 0.8);
      tuva(b, 1.8, 57, 0.9, r, 0.9);
      [62, 64, 66, 69, 71, 74].forEach((m, k) => pluck(b, 1.8 + k * 0.07, midiHz(m), 1.0, r, { bright: 0.6, decay: 0.995, gain: 0.28 }));
      [81, 86].forEach((m, k) => bell(b, 2.0 + k * 0.12, midiHz(m), 0.35, 0.1));
      return finish(reverb(b, { mix: 0.32, size: 0.8, tail: 0.85, pre: 0.02 }));
    }
  },
  bs_record: {
    // Kỷ lục mới ở màn kết quả: phách gõ đôi, trống cái, chiêng nhỏ, chuông rải La ngũ cung lên quãng tám, đàn tranh.
    make(r) {
      const b = buffer(1.9);
      for (const at of [0, 0.09]) wood(b, at, r, 0.7, 1100);
      taiko(b, 0.18, r, 0.85, 98);
      gong(b, 0.19, 1.35, 1.1, 0.18);
      [69, 71, 73, 76, 78, 81].forEach((m, k) => bell(b, 0.28 + k * 0.055, midiHz(m), 0.3, 0.16));
      [57, 64, 69].forEach((m, k) => pluck(b, 0.28 + k * 0.06, midiHz(m), 0.8, r, { bright: 0.6, decay: 0.995, gain: 0.3 }));
      noise(b, 0.35, 0.8, ad(0.01, 0.28), r, { gain: 0.1, filter: { type: 'hp', f: 6500 } });
      return finish(reverb(b, { mix: 0.3, size: 0.6, tail: 0.55 }));
    }
  },

  // Đấu trường
  ar_enter: {
    // Bấm Khiêu chiến: phách gõ đôi "chát chát", hai tiếng trống cái, kèn bầu hất hai nốt Rê 5 lên La 5 như lời thách đấu.
    make(r) {
      const b = buffer(1.2);
      phach(b, 0, r, 0.9);
      phach(b, 0.08, r, 1, 1350);
      taiko(b, 0.12, r, 0.7, 104);
      taiko(b, 0.27, r, 0.9, 96);
      kenbau(b, 0.13, 74, 0.1, r, 0.55);
      kenbau(b, 0.27, 81, 0.32, r, 0.7);
      return finish(reverb(b, { mix: 0.24, size: 0.55, tail: 0.4, pre: 0.015 }));
    }
  },
  ar_versus: {
    // Màn VS (chừng 1,5 giây): dải giấy bên ta trượt vào kèm trống, dải giấy đối thủ trượt vào kèm trống trầm hơn, rồi dấu
    // son VS đóng xuống ở VERSUS_STAMP_AT (arena.ts, 0,85 giây): nện trống cái, mộc gỗ "cộp", phách đôi, chiêng vừa, kèn bầu
    // hai nốt quãng năm ngắn gắt. Đuôi vang ngắn để trận vào là im.
    make(r) {
      const b = buffer(2.3);
      paperSlide(b, 0, 0.32, r, 1);
      taiko(b, 0.3, r, 0.55, 108);
      paperSlide(b, 0.36, 0.32, r, 1);
      taiko(b, 0.66, r, 0.6, 94);
      taiko(b, 0.85, r, 1.2, 80);
      thump(b, 0.85, { f0: 120, f1: 36, sweep: 0.05, decay: 0.2, gain: 0.8 });
      wood(b, 0.85, r, 1, 520);
      phach(b, 0.85, r, 0.8);
      phach(b, 0.93, r, 0.6, 1400);
      gong(b, 0.86, 0.8, 1.2, 0.26);
      kenbau(b, 0.9, 69, 0.42, r, 0.55);
      kenbau(b, 0.9, 76, 0.4, r, 0.35);
      noise(b, 0.85, 0.6, ad(0.01, 0.2), r, { gain: 0.18, color: 'brown', filter: { type: 'lp', f: 320 } });
      return finish(reverb(b, { mix: 0.26, size: 0.6, tail: 0.45, pre: 0.015 }));
    }
  },
  ar_refresh: {
    // Làm mới ba đối thủ: tờ giấy lật "phạch", mấy tiếng giấy phất, một tiếng mõ nhỏ đặt xuống.
    make(r) {
      const b = buffer(0.6);
      whoosh(b, 0, { dur: 0.18, f0: 1200, f1: 3800, q: 0.8, gain: 0.35, peak: 0.5 }, r);
      paperFlutter(b, 0.03, 0.22, 12, r, 1.2);
      noise(b, 0.17, 0.04, ad(0.001, 0.012), r, { gain: 0.35, color: 'pink', filter: { type: 'bp', f: 1600, q: 1.1 } });
      mo(b, 0.3, 900, r, 0.4);
      return finish(reverb(b, { mix: 0.14, size: 0.3, tail: 0.15 }), { fade: 0.05 });
    }
  },
  ar_pt_up: {
    // Điểm cộng: đàn tranh rải Rê ngũ cung năm nốt đi lên, chuông mỏng ở nốt cuối. arenaSfx.points nâng cao độ và độ to theo delta.
    make(r) {
      const b = buffer(1.1);
      [62, 64, 66, 69, 71].forEach((m, k) => pluck(b, k * 0.05, midiHz(m), 0.8, r, { bright: 0.6, decay: 0.995, gain: 0.32 + k * 0.03 }));
      bell(b, 0.22, midiHz(83), 0.28, 0.1);
      return finish(reverb(b, { mix: 0.22, size: 0.45, tail: 0.35 }));
    }
  },
  ar_pt_big: {
    // Lớp thêm khi điểm cộng lớn (thắng đối thủ khó): chiêng nhỏ (khánh), chuông rải Rê trưởng, lấp lánh nhẹ.
    make(r) {
      const b = buffer(1.3);
      gong(b, 0, 1.8, 0.6, 0.18);
      [74, 78, 81, 86].forEach((m, k) => bell(b, 0.04 + k * 0.06, midiHz(m), 0.3, 0.14));
      noise(b, 0.08, 0.7, ad(0.01, 0.22), r, { gain: 0.08, filter: { type: 'hp', f: 6500 } });
      return finish(reverb(b, { mix: 0.28, size: 0.55, tail: 0.45 }));
    }
  },
  ar_pt_down: {
    // Điểm trừ (hoặc không đổi): đàn tranh rải La ngũ cung đi xuống, tối và chậm hơn, một tiếng trống cái nhỏ trầm ở cuối.
    // arenaSfx.points hạ cao độ theo độ lớn điểm trừ. Buồn vừa phải, không như kèn thua.
    make(r) {
      const b = buffer(1.1);
      [69, 66, 64, 62, 57].forEach((m, k) => pluck(b, k * 0.07, midiHz(m), 0.8, r, { bright: 0.4, decay: 0.993, gain: 0.34 - k * 0.02 }));
      taiko(b, 0.3, r, 0.4, 84);
      return finish(reverb(b, { mix: 0.22, size: 0.45, tail: 0.35 }));
    }
  },
  ar_rank_roll: {
    // Lên hạng từ Vàng trở lên: trống cái dồn bảy tiếng nhanh dần mạnh dần trước tiếng chính (RANK_ROLL_LEN trong arena.ts).
    make(r) {
      const b = buffer(0.9);
      [0, 0.15, 0.27, 0.36, 0.43, 0.48, 0.52].forEach((at, k) => taiko(b, at, r, 0.4 + k * 0.07, 106 - k * 2));
      return finish(reverb(b, { mix: 0.24, size: 0.6, tail: 0.4, pre: 0.015 }));
    }
  },
  ar_rank: {
    // Lên hạng: nện trống cái, phách đôi, kèn bầu ba nốt Rê La Rê lên quãng tám có bè quãng bốn dưới ở nốt cuối, đàn tranh rải
    // Rê ngũ cung, chuông. arenaSfx.rankUp nâng cao độ theo hạng và chồng thêm trống dồn, chiêng lớn ở hạng cao.
    make(r) {
      const b = buffer(2.6);
      taiko(b, 0, r, 1.1, 88);
      thump(b, 0, { f0: 120, f1: 40, sweep: 0.05, decay: 0.2, gain: 0.7 });
      phach(b, 0, r, 0.8);
      phach(b, 0.1, r, 0.7, 1400);
      kenbau(b, 0.06, 62, 0.12, r, 0.55);
      kenbau(b, 0.2, 69, 0.12, r, 0.6);
      kenbau(b, 0.34, 74, 0.7, r, 0.7);
      kenbau(b, 0.34, 69, 0.66, r, 0.3);
      taiko(b, 0.34, r, 0.8, 96);
      [62, 66, 69, 74, 78].forEach((m, k) => pluck(b, 0.4 + k * 0.06, midiHz(m), 1.0, r, { bright: 0.6, decay: 0.995, gain: 0.26 }));
      [86, 90].forEach((m, k) => bell(b, 0.7 + k * 0.1, midiHz(m), 0.32, 0.09));
      return finish(reverb(b, { mix: 0.3, size: 0.7, tail: 0.65, pre: 0.02 }));
    }
  },
  ar_rank_gong: {
    // Lên hạng Kim Cương, Thiên Thư: chiêng lớn đánh cùng tiếng nện, ngân dài "ong ong", đất rung nhẹ.
    make(r) {
      const b = buffer(3.0);
      gong(b, 0, 0.62, 2.4, 0.42);
      partials(b, 0.004, [[122, 0.5, 2.0], [123.6, 0.5, 2.0]], { gain: 0.26, attack: 0.01 });
      noise(b, 0, 1.2, ahr(0.04, 0.3, 0.7), r, { gain: 0.16, color: 'brown', filter: { type: 'lp', f: 300 } });
      return finish(reverb(b, { mix: 0.3, size: 0.8, tail: 0.85 }));
    }
  },
  ar_season: {
    // Mở thư thưởng mùa: bóc dấu sáp "tách", giấy mở ra sột soạt, rồi phách, chiêng nhỏ, đàn tranh rải Rê ngũ cung và chuông.
    make(r) {
      const b = buffer(2.0);
      crackle(b, 0, 0.05, 500, ad(0.001, 0.015), r, { gain: 0.5, f: 2600, q: 1.3 });
      wood(b, 0.01, r, 0.4, 1100);
      paperSlide(b, 0.1, 0.3, r, 0.9);
      paperFlutter(b, 0.12, 0.3, 8, r, 0.8);
      phach(b, 0.45, r, 0.7);
      gong(b, 0.46, 1.4, 0.9, 0.16);
      [62, 66, 69, 74].forEach((m, k) => pluck(b, 0.48 + k * 0.07, midiHz(m), 1.0, r, { bright: 0.6, decay: 0.995, gain: 0.3 }));
      [81, 86].forEach((m, k) => bell(b, 0.7 + k * 0.1, midiHz(m), 0.32, 0.12));
      noise(b, 0.6, 0.8, ad(0.01, 0.28), r, { gain: 0.08, filter: { type: 'hp', f: 6500 } });
      return finish(reverb(b, { mix: 0.28, size: 0.6, tail: 0.5 }));
    }
  },

  // Đi Công Tác
  ex_send: {
    // Gửi đi công tác: tờ giấy giao việc trượt ra bàn, dấu mộc đóng "cộp" (thịch gỗ dày, mộc gỗ), phách chốt, trống cái nhỏ,
    // kèn bầu hất một nốt ngắn như lời "đi đi".
    make(r) {
      const b = buffer(1.1);
      paperSlide(b, 0, 0.18, r, 0.8);
      thump(b, 0.2, { f0: 140, f1: 55, sweep: 0.02, decay: 0.07, gain: 0.85 });
      wood(b, 0.2, r, 1, 480);
      noise(b, 0.2, 0.05, ad(0.0008, 0.014), r, { gain: 0.35, color: 'pink', filter: { type: 'bp', f: 1400, q: 0.9 } });
      phach(b, 0.3, r, 0.7, 1300);
      taiko(b, 0.32, r, 0.55, 104);
      kenbau(b, 0.34, 74, 0.2, r, 0.45);
      return finish(reverb(b, { mix: 0.2, size: 0.45, tail: 0.3, pre: 0.01 }));
    }
  },
  ex_claim: {
    // Nhận một lượt về: túi vải đặt xuống "bịch", dây túi sột soạt, mấy đồng xu lăn ra, đàn tranh hai nốt Rê La đi lên.
    variants: 2,
    make(r, v) {
      const b = buffer(1.0);
      thump(b, 0, { f0: 110, f1: 60, sweep: 0.02, decay: 0.05, gain: 0.8 });
      noise(b, 0, 0.09, ad(0.002, 0.03), r, { gain: 0.45, color: 'brown', filter: { type: 'lp', f: 700 } });
      noise(b, 0.02, 0.12, ahr(0.01, 0.04, 0.05), r, { gain: 0.14, color: 'pink', filter: { type: 'bp', f: 2600, q: 1.2 } });
      [0.07, 0.12, 0.16, 0.22].forEach((at, k) => coin(b, at + r() * 0.015, 2200 * jit(v, 0.04) * (1 + k * 0.07), r, 0.7));
      pluck(b, 0.12, midiHz(62), 0.7, r, { bright: 0.6, decay: 0.994, gain: 0.3 });
      pluck(b, 0.2, midiHz(69), 0.8, r, { bright: 0.6, decay: 0.995, gain: 0.32 });
      return finish(reverb(b, { mix: 0.18, size: 0.4, tail: 0.3 }));
    }
  },
  ex_claim_more: {
    // Lớp thêm khi Nhận hết nhiều lượt: xu đổ thành dòng dày hơn, đàn tranh rải Rê ngũ cung lên. expeditionSfx.claim nâng
    // cao độ theo số lượt.
    make(r) {
      const b = buffer(1.1);
      for (let k = 0; k < 10; k++) coin(b, k * 0.035 + r() * 0.012, 2000 + r() * 1400, r, 0.55 + 0.03 * k);
      [62, 64, 66, 69, 71].forEach((m, k) => pluck(b, 0.05 + k * 0.05, midiHz(m), 0.8, r, { bright: 0.6, decay: 0.995, gain: 0.26 }));
      return finish(reverb(b, { mix: 0.2, size: 0.45, tail: 0.35 }));
    }
  },
  ex_claim_big: {
    // Nhận hết từ 3 lượt: trống cái, chiêng nhỏ, chuông rải Rê trưởng, như mở cả gánh hàng về chợ.
    make(r) {
      const b = buffer(1.6);
      taiko(b, 0, r, 0.75, 96);
      gong(b, 0.01, 1.5, 0.9, 0.18);
      [74, 78, 81, 86].forEach((m, k) => bell(b, 0.05 + k * 0.06, midiHz(m), 0.3, 0.12));
      noise(b, 0.1, 0.6, ad(0.01, 0.2), r, { gain: 0.07, filter: { type: 'hp', f: 6500 } });
      return finish(reverb(b, { mix: 0.26, size: 0.55, tail: 0.45 }));
    }
  },
  ex_refresh: {
    // Đổi bảng đơn: hai tờ giấy lật nối nhau "phạch phạch", giấy phất, mõ nhỏ đặt xuống. Khác ar_refresh (một tờ) ở tiếng lật đôi.
    make(r) {
      const b = buffer(0.7);
      whoosh(b, 0, { dur: 0.14, f0: 1100, f1: 3400, q: 0.8, gain: 0.3, peak: 0.5 }, r);
      whoosh(b, 0.12, { dur: 0.14, f0: 1300, f1: 3900, q: 0.8, gain: 0.3, peak: 0.5 }, r);
      paperFlutter(b, 0.02, 0.28, 14, r, 1.1);
      noise(b, 0.25, 0.04, ad(0.001, 0.012), r, { gain: 0.32, color: 'pink', filter: { type: 'bp', f: 1600, q: 1.1 } });
      mo(b, 0.36, 960, r, 0.35);
      return finish(reverb(b, { mix: 0.14, size: 0.3, tail: 0.15 }), { fade: 0.05 });
    }
  },
  ex_pick: {
    // Chọn, bỏ chọn tướng: một tiếng mõ nhỏ gõ nhẹ, ba biến thể lệch cao độ cho đỡ nhàm khi chọn liền tay.
    variants: 3,
    make(r, v) {
      const b = buffer(0.25);
      mo(b, 0, 1050 * jit(v, 0.06), r, 0.8);
      return finish(b, { fade: 0.02 });
    }
  },

  // Cộng Hưởng Thiên Thư
  rs_place: {
    // Đặt tướng vào ô Cộng Hưởng: cấp vọt lên theo Năm Trụ. Gió vuốt lên, đàn tranh rải Rê ngũ cung tám nốt qua hơn một
    // quãng tám (nhanh dần), khánh nhỏ và chuông ở nốt cuối, lấp lánh nhẹ.
    make(r) {
      const b = buffer(1.6);
      whoosh(b, 0, { dur: 0.42, f0: 400, f1: 2600, q: 0.7, gain: 0.22, peak: 0.85 }, r);
      let at = 0;
      [57, 62, 64, 66, 69, 71, 74, 78].forEach((m, k) => { pluck(b, at, midiHz(m), 0.9, r, { bright: 0.55 + k * 0.02, decay: 0.995, gain: 0.24 + k * 0.012 }); at += 0.06 - k * 0.004; });
      gong(b, 0.4, 2.0, 0.5, 0.12);
      [81, 86].forEach((m, k) => bell(b, 0.42 + k * 0.08, midiHz(m), 0.3, 0.11));
      noise(b, 0.42, 0.6, ad(0.01, 0.2), r, { gain: 0.06, filter: { type: 'hp', f: 6500 } });
      return finish(reverb(b, { mix: 0.26, size: 0.55, tail: 0.45 }));
    }
  },
  rs_remove: {
    // Gỡ tướng khỏi ô: đàn tranh ba nốt La Mi Rê đi xuống, tắt nhanh, tiếng gỗ nhỏ nhấc ra.
    make(r) {
      const b = buffer(0.8);
      wood(b, 0, r, 0.45, 800);
      [69, 64, 62].forEach((m, k) => pluck(b, 0.03 + k * 0.06, midiHz(m), 0.5, r, { bright: 0.45, decay: 0.992, gain: 0.3 - k * 0.03 }));
      return finish(reverb(b, { mix: 0.16, size: 0.35, tail: 0.22 }));
    }
  },

  // Bảo Vật
  bv_unlock: {
    // Mở Bảo Vật lần đầu: nắp hộp gỗ kẽo kẹt mở, phách, trống cái, chiêng vừa, chuông rải La ngũ cung lên quãng tám, đàn tranh.
    make(r) {
      const b = buffer(2.3);
      creak(b, 0, 0.32, 260, r, 0.5);
      wood(b, 0.33, r, 0.6, 700);
      phach(b, 0.38, r, 0.8);
      taiko(b, 0.4, r, 0.9, 94);
      gong(b, 0.41, 1.1, 1.3, 0.24);
      [69, 71, 73, 76, 78, 81].forEach((m, k) => bell(b, 0.48 + k * 0.06, midiHz(m), 0.32, 0.13));
      [57, 64, 69, 73].forEach((m, k) => pluck(b, 0.46 + k * 0.07, midiHz(m), 1.0, r, { bright: 0.6, decay: 0.995, gain: 0.28 }));
      noise(b, 0.5, 0.9, ad(0.01, 0.3), r, { gain: 0.08, filter: { type: 'hp', f: 6500 } });
      return finish(reverb(b, { mix: 0.3, size: 0.65, tail: 0.6, pre: 0.015 }));
    }
  },
  bv_up: {
    // Nâng một cấp Bảo Vật: mõ gõ, khánh (chuông đồng nhỏ) và một nốt đàn tranh gốc Rê 5. artifactSfx.upgrade nâng cao độ theo cấp.
    make(r) {
      const b = buffer(0.9);
      mo(b, 0, 900, r, 0.5);
      bell(b, 0.01, midiHz(86), 0.22, 0.12);
      pluck(b, 0.01, midiHz(74), 0.8, r, { bright: 0.6, decay: 0.995, gain: 0.34 });
      pluck(b, 0.01, midiHz(62), 0.8, r, { bright: 0.5, decay: 0.994, gain: 0.18 });
      return finish(reverb(b, { mix: 0.2, size: 0.4, tail: 0.3 }));
    }
  },
  bv_tier: {
    // Mốc cấp 5 của Bảo Vật (hiệu ứng mới bật): phách đôi, chiêng nhỏ, đàn tranh rải Rê ngũ cung năm nốt, chuông.
    make(r) {
      const b = buffer(1.6);
      phach(b, 0, r, 0.7);
      phach(b, 0.08, r, 0.6, 1400);
      gong(b, 0.02, 1.3, 1.0, 0.2);
      [62, 66, 69, 74, 78].forEach((m, k) => pluck(b, 0.08 + k * 0.055, midiHz(m), 1.0, r, { bright: 0.6, decay: 0.995, gain: 0.27 }));
      [86, 90].forEach((m, k) => bell(b, 0.34 + k * 0.09, midiHz(m), 0.3, 0.1));
      return finish(reverb(b, { mix: 0.28, size: 0.6, tail: 0.5 }));
    }
  },
  bv_max: {
    // Bảo Vật cấp tối đa (10): trống cái nện đôi, chiêng lớn ngân, kèn bầu hai nốt Rê La, thêm lên trên bv_tier.
    make(r) {
      const b = buffer(2.6);
      taiko(b, 0, r, 1.0, 90);
      taiko(b, 0.16, r, 1.1, 84);
      thump(b, 0.16, { f0: 120, f1: 40, sweep: 0.05, decay: 0.2, gain: 0.6 });
      gong(b, 0.17, 0.7, 2.0, 0.34);
      kenbau(b, 0.2, 62, 0.14, r, 0.5);
      kenbau(b, 0.36, 69, 0.6, r, 0.6);
      noise(b, 0.17, 1.0, ahr(0.03, 0.25, 0.6), r, { gain: 0.12, color: 'brown', filter: { type: 'lp', f: 300 } });
      return finish(reverb(b, { mix: 0.3, size: 0.75, tail: 0.75, pre: 0.02 }));
    }
  },

  // Siêu Việt
  sv_roll: {
    // Siêu Việt bậc 1 (mở chiêu thứ 4): trống cái dồn chín tiếng nhanh dần mạnh dần, chiêng nhỏ rung nhẹ bên dưới, dẫn vào sv_open.
    make(r) {
      const b = buffer(1.1);
      [0, 0.16, 0.3, 0.42, 0.52, 0.6, 0.66, 0.71, 0.75].forEach((at, k) => taiko(b, at, r, 0.35 + k * 0.07, 108 - k * 2));
      noise(b, 0.2, 0.6, ahr(0.4, 0.1, 0.1), r, { gain: 0.08, color: 'brown', filter: { type: 'lp', f: 260 } });
      return finish(reverb(b, { mix: 0.24, size: 0.6, tail: 0.4, pre: 0.015 }));
    }
  },
  sv_open: {
    // Siêu Việt bậc 1: âm hoành tráng nhất. Nện trống cái và thịch trầm, chiêng lớn, phách đôi, kèn bầu bốn nốt
    // Rê La Rê Mi đi lên có bè quãng bốn ở nốt cuối, tù và trầm đỡ dưới, đàn tranh rải hai quãng tám, chuông lấp lánh.
    make(r) {
      const b = buffer(3.6);
      taiko(b, 0, r, 1.2, 84);
      thump(b, 0, { f0: 120, f1: 36, sweep: 0.05, decay: 0.24, gain: 0.85 });
      gong(b, 0.005, 0.62, 2.4, 0.38);
      phach(b, 0, r, 0.8);
      phach(b, 0.1, r, 0.7, 1400);
      kenbau(b, 0.08, 62, 0.13, r, 0.55);
      kenbau(b, 0.23, 69, 0.13, r, 0.6);
      kenbau(b, 0.38, 74, 0.13, r, 0.65);
      kenbau(b, 0.53, 76, 0.9, r, 0.72);
      kenbau(b, 0.53, 71, 0.86, r, 0.3);
      tuva(b, 0.5, 50, 1.0, r, 0.45);
      taiko(b, 0.53, r, 0.9, 92);
      [50, 57, 62, 64, 66, 69, 74, 76, 78, 81].forEach((m, k) => pluck(b, 0.6 + k * 0.05, midiHz(m), 1.1, r, { bright: 0.6, decay: 0.995, gain: 0.24 }));
      [86, 88, 90, 93].forEach((m, k) => bell(b, 1.0 + k * 0.09, midiHz(m), 0.34, 0.09));
      noise(b, 0.9, 1.0, ad(0.01, 0.32), r, { gain: 0.08, filter: { type: 'hp', f: 6500 } });
      return finish(reverb(b, { mix: 0.32, size: 0.8, tail: 0.85, pre: 0.02 }));
    }
  },
  sv_up: {
    // Siêu Việt bậc 2 tới 5: nện trống cái, chiêng vừa, kèn bầu Rê lên La, đàn tranh rải ngũ cung. transcendSfx.up nâng cao độ
    // theo bậc; bậc 5 thêm chiêng lớn sv_gong.
    make(r) {
      const b = buffer(2.2);
      taiko(b, 0, r, 1.0, 90);
      thump(b, 0, { f0: 120, f1: 42, sweep: 0.05, decay: 0.18, gain: 0.6 });
      gong(b, 0.005, 0.9, 1.4, 0.26);
      phach(b, 0, r, 0.7);
      kenbau(b, 0.06, 62, 0.14, r, 0.5);
      kenbau(b, 0.22, 69, 0.6, r, 0.62);
      [62, 66, 69, 74, 78].forEach((m, k) => pluck(b, 0.28 + k * 0.06, midiHz(m), 1.0, r, { bright: 0.6, decay: 0.995, gain: 0.26 }));
      [86].forEach(m => bell(b, 0.6, midiHz(m), 0.3, 0.09));
      return finish(reverb(b, { mix: 0.3, size: 0.7, tail: 0.65, pre: 0.02 }));
    }
  },
  sv_gong: {
    // Chiêng lớn ngân dài và đất rung nhẹ, đánh cùng tiếng nện của Siêu Việt bậc 1 và bậc 5.
    make(r) {
      const b = buffer(3.0);
      gong(b, 0, 0.56, 2.6, 0.42);
      partials(b, 0.004, [[110, 0.5, 2.2], [111.4, 0.5, 2.2]], { gain: 0.26, attack: 0.01 });
      noise(b, 0, 1.2, ahr(0.04, 0.3, 0.7), r, { gain: 0.15, color: 'brown', filter: { type: 'lp', f: 300 } });
      return finish(reverb(b, { mix: 0.3, size: 0.8, tail: 0.85 }));
    }
  },
  sv_cast: {
    // Chiêu Siêu Việt tung trong trận: ngắn, khô, khác tuyệt kỹ (không gồng, không cut-in). Nét bút lông quét "vụt" theo dải
    // mực tên chiêu, phách đôi, khánh nhỏ hai nốt quãng năm. Nằm dải cao để không lấn tiếng đòn trúng (dải trầm, giữa).
    variants: 2,
    make(r, v) {
      const b = buffer(0.7);
      whoosh(b, 0, { dur: 0.16, f0: 1600, f1: 5200, q: 0.9, gain: 0.3, peak: 0.45 }, r);
      noise(b, 0.02, 0.12, ahr(0.01, 0.05, 0.05), r, { gain: 0.1, color: 'pink', filter: { type: 'bp', f: 3600, q: 1.4 } });
      phach(b, 0.12, r, 0.75, 1350 * jit(v, 0.04));
      phach(b, 0.18, r, 0.6, 1500 * jit(v, 0.04));
      bell(b, 0.13, midiHz(81) * jit(v, 0.03), 0.2, 0.12);
      bell(b, 0.19, midiHz(88) * jit(v, 0.03), 0.22, 0.1);
      filter(b, { type: 'hp', f: 350, q: 0.7 });
      return finish(reverb(b, { mix: 0.16, size: 0.35, tail: 0.2 }), { fade: 0.04 });
    }
  },

  tm_cast: {
    // Chiêu Thiên Mệnh của UR tung trong trận: kêu cùng sv_cast, thêm lớp riêng. Nét quệt son trầm hơn,
    // khánh đồng ba nốt quãng năm đi xuống (Rê 6, La 5, Rê 5), chiêng nhỏ rất nhẹ. Vẫn ngắn, nhỏ hơn đòn trúng, không trống.
    variants: 2,
    make(r, v) {
      const b = buffer(0.9);
      whoosh(b, 0, { dur: 0.2, f0: 700, f1: 3200, q: 0.8, gain: 0.25, peak: 0.5 }, r);
      bell(b, 0.1, midiHz(86) * jit(v, 0.02), 0.25, 0.12);
      bell(b, 0.17, midiHz(81) * jit(v, 0.02), 0.3, 0.12);
      bell(b, 0.24, midiHz(74) * jit(v, 0.02), 0.35, 0.12);
      gong(b, 0.12, 1.5, 0.5, 0.12);
      filter(b, { type: 'hp', f: 300, q: 0.7 });
      return finish(reverb(b, { mix: 0.2, size: 0.45, tail: 0.3 }), { fade: 0.04 });
    }
  },

  // Rạp chiếu, xuất clip
  cn_enter: {
    // Vào Rạp: rèm nhung kéo ra (vải dày sột soạt dải giữa, khoen rèm lăn trên thanh), rèm dừng "phịch" mềm, máy chiếu
    // cơ quay lên (răng cưa phim lách cách nhanh dần, mô tơ ù trầm nhỏ), đàn tranh hai nốt Rê La mở màn.
    make(r) {
      const b = buffer(1.9);
      whoosh(b, 0, { dur: 0.7, f0: 280, f1: 1300, q: 0.5, gain: 0.26, peak: 0.55 }, r);
      noise(b, 0, 0.75, ahr(0.2, 0.3, 0.25), r, { gain: 0.3, color: 'pink', filter: { type: 'bp', f: 750, q: 0.55 } });
      [0.04, 0.12, 0.21, 0.31, 0.42, 0.54].forEach((at, k) => coin(b, at + r() * 0.01, 1500 + k * 90 + r() * 200, r, 0.16));
      thump(b, 0.72, { f0: 95, f1: 52, sweep: 0.03, decay: 0.07, gain: 0.35 });
      noise(b, 0.72, 0.06, ad(0.003, 0.03), r, { gain: 0.2, color: 'brown', filter: { type: 'lp', f: 600 } });
      // Máy chiếu: tiếng tách răng cưa từ 7 lên chừng 16 lần mỗi giây, mô tơ ù dưới 260 Hz, cùng tắt dần ở cuối.
      let at = 0.55;
      for (let k = 0; at < 1.6; k++) {
        const g = 0.32 * Math.min(1, (at - 0.5) / 0.3) * Math.min(1, (1.65 - at) / 0.35);
        noise(b, at, 0.014, ad(0.0005, 0.004), r, { gain: g, filter: { type: 'bp', f: 2300 + (k % 2) * 300, q: 2 } });
        at += Math.max(0.062, 0.14 - k * 0.012);
      }
      noise(b, 0.55, 1.15, ahr(0.3, 0.45, 0.35), r, { gain: 0.1, color: 'brown', filter: { type: 'lp', f: 260 } });
      pluck(b, 0.82, midiHz(62), 0.9, r, { bright: 0.55, decay: 0.995, gain: 0.26 });
      pluck(b, 0.98, midiHz(69), 0.9, r, { bright: 0.55, decay: 0.995, gain: 0.28 });
      return finish(reverb(b, { mix: 0.22, size: 0.5, tail: 0.4 }));
    }
  },
  cn_exit: {
    // Thoát Rạp: máy chiếu chậm dần rồi dừng, rèm khép lại (vải lướt xuống), chạm "phịch" mềm, đàn tranh La Rê đi xuống.
    make(r) {
      const b = buffer(1.4);
      let at = 0;
      for (let k = 0; k < 7; k++) {
        noise(b, at, 0.014, ad(0.0005, 0.004), r, { gain: 0.28 - k * 0.03, filter: { type: 'bp', f: 2300 + (k % 2) * 300, q: 2 } });
        at += 0.065 + k * 0.02;
      }
      noise(b, 0, 0.5, ahr(0.02, 0.15, 0.3), r, { gain: 0.08, color: 'brown', filter: { type: 'lp', f: 240 } });
      whoosh(b, 0.12, { dur: 0.5, f0: 1300, f1: 300, q: 0.5, gain: 0.24, peak: 0.45 }, r);
      noise(b, 0.12, 0.5, ahr(0.15, 0.2, 0.15), r, { gain: 0.26, color: 'pink', filter: { type: 'bp', f: 700, q: 0.55 } });
      thump(b, 0.6, { f0: 90, f1: 50, sweep: 0.03, decay: 0.06, gain: 0.32 });
      pluck(b, 0.62, midiHz(69), 0.6, r, { bright: 0.45, decay: 0.993, gain: 0.24 });
      pluck(b, 0.76, midiHz(62), 0.6, r, { bright: 0.45, decay: 0.993, gain: 0.24 });
      return finish(reverb(b, { mix: 0.18, size: 0.42, tail: 0.28 }));
    }
  },
  cn_rec: {
    // Bắt đầu quay: cửa sập máy quay phim cơ "lách cách" hai tiếng (tách cao rồi trầm hơn, có họa âm kim loại nhỏ),
    // ba răng cưa phim kéo qua. Rất ngắn để kêu xong trước khi máy ghi bắt đầu.
    make(r) {
      const b = buffer(0.24);
      noise(b, 0, 0.012, ad(0.0005, 0.005), r, { gain: 0.6, filter: { type: 'bp', f: 3000, q: 1.5 } });
      partials(b, 0, [[1850, 0.35, 0.02], [3400, 0.2, 0.012]], { gain: 0.5 });
      wood(b, 0.004, r, 0.3, 1400);
      noise(b, 0.085, 0.012, ad(0.0005, 0.006), r, { gain: 0.55, filter: { type: 'bp', f: 2100, q: 1.4 } });
      partials(b, 0.085, [[1400, 0.35, 0.022], [2700, 0.2, 0.012]], { gain: 0.45 });
      wood(b, 0.088, r, 0.3, 1000);
      [0.14, 0.17, 0.2].forEach((at, k) => noise(b, at, 0.012, ad(0.0005, 0.004), r, { gain: 0.24 - k * 0.04, filter: { type: 'bp', f: 2500, q: 2 } }));
      return finish(reverb(b, { mix: 0.1, size: 0.25, tail: 0.05 }), { fade: 0.02 });
    }
  },
  cn_rec_done: {
    // Quay xong: cuộn phim chạy chậm dần ba tiếng, cần gạt "cạch", mõ hai nốt đi lên và khánh nhỏ như dán nhãn xong cuộn phim.
    make(r) {
      const b = buffer(1.0);
      [0, 0.07, 0.16].forEach((at, k) => noise(b, at, 0.014, ad(0.0005, 0.004), r, { gain: 0.26 - k * 0.05, filter: { type: 'bp', f: 2400, q: 2 } }));
      thump(b, 0.25, { f0: 160, f1: 70, sweep: 0.015, decay: 0.04, gain: 0.45 });
      wood(b, 0.25, r, 0.6, 760);
      mo(b, 0.34, 980, r, 0.45);
      mo(b, 0.46, 1310, r, 0.5);
      bell(b, 0.47, midiHz(81), 0.26, 0.1);
      return finish(reverb(b, { mix: 0.18, size: 0.38, tail: 0.25 }));
    }
  },
  cn_caption: {
    // Caption cuối trận hiện: nét cọ lông quét qua giấy (lướt dải giữa, hạt lông cọ sạn nhẹ), mõ gõ nhẹ khi nét dừng.
    variants: 2,
    make(r, v) {
      const b = buffer(0.7);
      whoosh(b, 0, { dur: 0.24, f0: 900 * jit(v, 0.05), f1: 2600 * jit(v, 0.05), q: 0.7, gain: 0.22, peak: 0.35 }, r);
      noise(b, 0, 0.24, ahr(0.03, 0.12, 0.08), r, { gain: 0.1, color: 'pink', filter: { type: 'bp', f: 1700, q: 0.9 } });
      crackle(b, 0, 0.22, 160, ahr(0.02, 0.12, 0.08), r, { gain: 0.1, f: 4000, q: 0.8 });
      mo(b, 0.22, 1100 * jit(v, 0.04), r, 0.42);
      return finish(reverb(b, { mix: 0.16, size: 0.35, tail: 0.2 }), { fade: 0.04 });
    }
  },
  cn_flawless: {
    // "Tuyệt đối điện ảnh", lớp mở: nét bút lông quệt qua giấy (khớp nét mực lót chữ), rồi đàn tranh rải Rê ngũ cung bảy nốt
    // đi lên thong thả trên nốt Rê trầm theo bốn chữ bật ra. Sang mà không ồn: không trống, không kèn.
    make(r) {
      const b = buffer(1.6);
      whoosh(b, 0, { dur: 0.26, f0: 800, f1: 2400, q: 0.7, gain: 0.22, peak: 0.4 }, r);
      noise(b, 0, 0.26, ahr(0.03, 0.14, 0.09), r, { gain: 0.1, color: 'pink', filter: { type: 'bp', f: 1600, q: 0.9 } });
      crackle(b, 0, 0.24, 150, ahr(0.02, 0.13, 0.09), r, { gain: 0.09, f: 4000, q: 0.8 });
      pluck(b, 0.16, midiHz(50), 1.4, r, { bright: 0.5, decay: 0.996, gain: 0.2 });
      [62, 64, 66, 69, 71, 74, 78].forEach((m, k) => pluck(b, 0.18 + k * 0.075, midiHz(m), 1.0, r, { bright: 0.55 + k * 0.015, decay: 0.995, gain: 0.2 + k * 0.01 }));
      return finish(reverb(b, { mix: 0.28, size: 0.6, tail: 0.4 }));
    }
  },
  cn_stamp: {
    // "Tuyệt đối điện ảnh", lớp chạm: dấu son ấn xuống giấy ở 0,05 giây (giấy lún sột trước, thịch gỗ dày "cộp", mộc gỗ),
    // chiêng nhỏ ngân vừa, khánh hai nốt và lấp lánh rất nhẹ sau đó.
    make(r) {
      const b = buffer(1.8);
      noise(b, 0, 0.05, ahr(0.02, 0.01, 0.02), r, { gain: 0.14, color: 'pink', filter: { type: 'bp', f: 2000, q: 1 } });
      thump(b, 0.05, { f0: 135, f1: 50, sweep: 0.02, decay: 0.08, gain: 0.85 });
      wood(b, 0.05, r, 0.9, 460);
      noise(b, 0.05, 0.05, ad(0.0008, 0.015), r, { gain: 0.3, color: 'pink', filter: { type: 'bp', f: 1300, q: 0.9 } });
      gong(b, 0.07, 1.35, 1.1, 0.18);
      [81, 86].forEach((m, k) => bell(b, 0.3 + k * 0.12, midiHz(m), 0.34, 0.09));
      noise(b, 0.3, 0.7, ad(0.02, 0.24), r, { gain: 0.05, filter: { type: 'hp', f: 6500 } });
      return finish(reverb(b, { mix: 0.24, size: 0.55, tail: 0.45, pre: 0.01 }));
    }
  },
  cn_shared: {
    // Chia sẻ hoặc lưu xong: cuộn giấy trượt gửi đi, phách gõ, đàn tranh Rê La Rê đi lên, khánh nhỏ.
    make(r) {
      const b = buffer(1.1);
      paperSlide(b, 0, 0.16, r, 0.6);
      phach(b, 0.18, r, 0.6);
      [62, 69, 74].forEach((m, k) => pluck(b, 0.2 + k * 0.07, midiHz(m), 0.8, r, { bright: 0.58, decay: 0.995, gain: 0.27 }));
      bell(b, 0.36, midiHz(86), 0.26, 0.09);
      return finish(reverb(b, { mix: 0.2, size: 0.42, tail: 0.32 }));
    }
  },

  // Sự kiện, Pass Mùa, nạp
  ev_claim: {
    // Nhận mốc sự kiện hay ô đăng nhập: mõ gõ hai tiếng đi lên, chuông nhỏ ngân ngắn ngay sau như treo lên một chiếc thẻ.
    variants: 2,
    make(r, v) {
      const b = buffer(0.75);
      mo(b, 0, 980 * jit(v, 0.04), r, 0.5);
      mo(b, 0.08, 1310 * jit(v, 0.04), r, 0.55);
      bell(b, 0.11, midiHz(81) * jit(v, 0.02), 0.28, 0.12);
      bell(b, 0.2, midiHz(86) * jit(v, 0.02), 0.24, 0.08);
      filter(b, { type: 'hp', f: 250, q: 0.7 });
      return finish(reverb(b, { mix: 0.18, size: 0.38, tail: 0.25 }));
    }
  },
  ev_buy: {
    // Đổi ở cửa hàng sự kiện: ba bốn đồng xu rơi lên mặt quầy gỗ, lăn tắt dần, không chuông.
    variants: 3,
    make(r, v) {
      const b = buffer(0.5);
      wood(b, 0, r, 0.45, 640 * jit(v, 0.05));
      [0.01, 0.06, 0.1, 0.17].forEach((at, k) => coin(b, at + r() * 0.012, (2500 + k * 230 + r() * 300) * jit(v, 0.04), r, 0.55 - k * 0.09));
      [0.24, 0.3, 0.34].forEach((at, k) => coin(b, at + r() * 0.01, 3100 + r() * 400, r, 0.18 - k * 0.04));
      filter(b, { type: 'lp', f: 7500, q: 0.7 });
      return finish(reverb(b, { mix: 0.12, size: 0.3, tail: 0.15 }), { fade: 0.04 });
    }
  },
  ev_pass: {
    // Nhận một ô pass: phách gõ, đàn tranh một nốt La và tiếng giấy lật nhỏ như xé một cuống vé.
    variants: 2,
    make(r, v) {
      const b = buffer(0.7);
      noise(b, 0, 0.05, ahr(0.01, 0.015, 0.025), r, { gain: 0.14, color: 'pink', filter: { type: 'bp', f: 2600, q: 1 } });
      phach(b, 0.03, r, 0.6, 1300 * jit(v, 0.04));
      pluck(b, 0.05, midiHz(69) * jit(v, 0.01), 0.6, r, { bright: 0.55, decay: 0.994, gain: 0.3 });
      return finish(reverb(b, { mix: 0.16, size: 0.34, tail: 0.2 }), { fade: 0.04 });
    }
  },
  ev_pass_more: {
    // Nhận nhiều ô cùng lúc, lớp chồng: dòng xu leng keng và đàn tranh rải ba nốt Rê Mi La (passClaimPlan nâng cao độ theo số ô).
    make(r) {
      const b = buffer(0.8);
      [0, 0.05, 0.09, 0.14, 0.2].forEach((at, k) => coin(b, at + r() * 0.01, 2600 + k * 180 + r() * 200, r, 0.32 - k * 0.04));
      [62, 64, 69].forEach((m, k) => pluck(b, 0.04 + k * 0.07, midiHz(m), 0.7, r, { bright: 0.55, decay: 0.994, gain: 0.24 }));
      return finish(reverb(b, { mix: 0.18, size: 0.38, tail: 0.25 }));
    }
  },
  ev_pass_level: {
    // Lên cấp pass: phách đôi, đàn tranh Rê La Rê đi lên trên nốt Rê trầm, chiêng nhỏ chạm khẽ ở nốt cuối, khánh.
    make(r) {
      const b = buffer(1.3);
      phach(b, 0, r, 0.6, 1250);
      phach(b, 0.08, r, 0.65, 1400);
      pluck(b, 0.1, midiHz(50), 1.1, r, { bright: 0.45, decay: 0.996, gain: 0.18 });
      [62, 69, 74].forEach((m, k) => pluck(b, 0.12 + k * 0.08, midiHz(m), 0.9, r, { bright: 0.55 + k * 0.02, decay: 0.995, gain: 0.26 }));
      gong(b, 0.28, 1.5, 0.7, 0.1);
      bell(b, 0.32, midiHz(86), 0.3, 0.08);
      return finish(reverb(b, { mix: 0.22, size: 0.48, tail: 0.35 }));
    }
  },
  ev_topup: {
    // Mua gói xong: mõ gõ một tiếng, chiêng nhỏ dùi bọc vải ngân ấm vừa phải, đàn tranh Rê La khẽ. Không trống, không kèn.
    make(r) {
      const b = buffer(1.5);
      mo(b, 0, 900, r, 0.4);
      gong(b, 0.06, 1.25, 0.9, 0.22);
      pluck(b, 0.2, midiHz(62), 0.9, r, { bright: 0.45, decay: 0.995, gain: 0.2 });
      pluck(b, 0.3, midiHz(69), 0.9, r, { bright: 0.45, decay: 0.995, gain: 0.2 });
      filter(b, { type: 'lp', f: 6000, q: 0.7 });
      return finish(reverb(b, { mix: 0.22, size: 0.5, tail: 0.4 }));
    }
  },
  ev_vip: {
    // Lên VIP: phách, đàn tranh rải Rê ngũ cung năm nốt đi lên, mõ nhẹ ở cuối. vipPlan nâng cao độ theo cấp.
    make(r) {
      const b = buffer(1.2);
      phach(b, 0, r, 0.55, 1250);
      [62, 64, 66, 69, 74].forEach((m, k) => pluck(b, 0.05 + k * 0.065, midiHz(m), 0.9, r, { bright: 0.5 + k * 0.02, decay: 0.995, gain: 0.22 + k * 0.01 }));
      mo(b, 0.4, 1100, r, 0.35);
      return finish(reverb(b, { mix: 0.22, size: 0.45, tail: 0.32 }));
    }
  },
  ev_vip_big: {
    // VIP cấp cao, lớp chồng: trống cái nhỏ một tiếng mềm, chiêng nhỏ ngân, khánh hai nốt.
    make(r) {
      const b = buffer(1.5);
      taiko(b, 0, r, 0.45, 96);
      gong(b, 0.02, 1.3, 1.1, 0.2);
      [81, 86].forEach((m, k) => bell(b, 0.22 + k * 0.12, midiHz(m), 0.32, 0.08));
      filter(b, { type: 'lp', f: 6500, q: 0.7 });
      return finish(reverb(b, { mix: 0.24, size: 0.55, tail: 0.45 }));
    }
  },
  ev_daily: {
    // Nhận kim cương ngày: hai đồng xu mỏng, khánh hai nốt cao vừa, lấp lánh rất nhẹ (không chói, lọc bớt dải trên).
    variants: 2,
    make(r, v) {
      const b = buffer(0.8);
      coin(b, 0, 2900 * jit(v, 0.04), r, 0.4);
      coin(b, 0.05, 3300 * jit(v, 0.04), r, 0.3);
      bell(b, 0.06, midiHz(79) * jit(v, 0.02), 0.26, 0.11);
      bell(b, 0.15, midiHz(84) * jit(v, 0.02), 0.24, 0.08);
      noise(b, 0.08, 0.4, ad(0.02, 0.14), r, { gain: 0.035, filter: { type: 'bp', f: 5200, q: 1.2 } });
      filter(b, { type: 'lp', f: 8000, q: 0.7 });
      return finish(reverb(b, { mix: 0.18, size: 0.38, tail: 0.25 }));
    }
  },

  // Màn Nhà Sơn Thủy, màn chào, Bảng thông báo
  hm_pin: {
    // Chạm ghim công trình: dấu triện gỗ gõ nhẹ lên giấy và một nốt đàn tranh Rê (pinPlan đổi cao độ theo công trình).
    variants: 2,
    make(r, v) {
      const b = buffer(0.8);
      wood(b, 0, r, 0.4, 720 * jit(v, 0.05));
      noise(b, 0, 0.03, ad(0.001, 0.008), r, { gain: 0.12, color: 'pink', filter: { type: 'bp', f: 2200, q: 1 } });
      pluck(b, 0.015, midiHz(74) * jit(v, 0.005), 0.7, r, { bright: 0.52, decay: 0.994, gain: 0.3 });
      return finish(reverb(b, { mix: 0.2, size: 0.42, tail: 0.3 }), { fade: 0.05 });
    }
  },
  hm_locked: {
    // Chạm công trình còn phủ sương: mõ trầm đục một tiếng, làn gió sương thoảng qua. Không chói, không kêu "lỗi".
    make(r) {
      const b = buffer(0.75);
      mo(b, 0, 470, r, 0.5);
      whoosh(b, 0.02, { dur: 0.55, f0: 500, f1: 1200, q: 0.6, gain: 0.16, peak: 0.4 }, r);
      filter(b, { type: 'lp', f: 4500, q: 0.7 });
      return finish(reverb(b, { mix: 0.22, size: 0.45, tail: 0.3 }), { fade: 0.06 });
    }
  },
  hm_unlock_pop: {
    // Popup mở khóa hiện: cuộn giấy mở ra, phách gõ, khánh hai nốt đi lên.
    make(r) {
      const b = buffer(1.1);
      paperSlide(b, 0, 0.2, r, 0.5);
      phach(b, 0.2, r, 0.55, 1300);
      bell(b, 0.24, midiHz(81), 0.34, 0.1);
      bell(b, 0.36, midiHz(86), 0.3, 0.08);
      return finish(reverb(b, { mix: 0.22, size: 0.45, tail: 0.32 }));
    }
  },
  hm_mist: {
    // Sương phong ấn tan: làn gió dài thổi dạt sương, chuông gió rải đi lên, đàn tranh Rê La Rê, chiêng nhỏ chạm rất khẽ.
    make(r) {
      const b = buffer(2.6);
      whoosh(b, 0, { dur: 1.5, f0: 380, f1: 2200, q: 0.5, gain: 0.32, peak: 0.35 }, r);
      noise(b, 0.1, 1.4, swell(1.4, 0.4), r, { gain: 0.07, color: 'pink', filter: [{ type: 'hp', f: 1800 }, { type: 'lp', f: 6000 }] });
      [86, 88, 90, 93, 95, 98].forEach((m, k) => bell(b, 0.32 + k * 0.09 + r() * 0.02, midiHz(m), 0.55, 0.07 - k * 0.006));
      [62, 69, 74].forEach((m, k) => pluck(b, 0.72 + k * 0.1, midiHz(m), 1.2, r, { bright: 0.5, decay: 0.996, gain: 0.24 }));
      gong(b, 0.72, 1.6, 0.8, 0.06);
      filter(b, { type: 'lp', f: 7500, q: 0.7 });
      return finish(reverb(b, { mix: 0.3, size: 0.65, tail: 0.6, pre: 0.015 }));
    }
  },
  nt_open: {
    // Mở Bảng thông báo: trục ngọc chạm nhẹ, cuộn lụa trải ra, khánh nhỏ một nốt khi cuộn mở hết.
    make(r) {
      const b = buffer(0.9);
      partials(b, 0, [[1650, 1, 0.05], [3900, 0.3, 0.02]], { gain: 0.12 });
      wood(b, 0, r, 0.3, 520);
      paperSlide(b, 0.03, 0.34, r, 0.55);
      bell(b, 0.38, midiHz(81), 0.3, 0.08);
      return finish(reverb(b, { mix: 0.18, size: 0.4, tail: 0.28 }), { fade: 0.05 });
    }
  },
  nt_close: {
    // Đóng Bảng thông báo: cuộn lụa cuộn lại nhanh, trục ngọc chạm khung.
    make(r) {
      const b = buffer(0.5);
      whoosh(b, 0, { dur: 0.2, f0: 2800, f1: 900, q: 0.7, gain: 0.3, peak: 0.4 }, r);
      wood(b, 0.2, r, 0.35, 560);
      partials(b, 0.2, [[1500, 1, 0.04], [3500, 0.3, 0.02]], { gain: 0.1 });
      return finish(reverb(b, { mix: 0.14, size: 0.32, tail: 0.18 }), { fade: 0.04 });
    }
  },
  nt_tab: {
    // Lật tab Cập nhật, Thông báo, Thư: tờ giấy dó lật, phách nhỏ.
    variants: 2,
    make(r, v) {
      const b = buffer(0.3);
      noise(b, 0, 0.09, ahr(0.015, 0.02, 0.05), r, { gain: 0.22, color: 'pink', filter: { type: 'bp', f: 2600 * jit(v, 0.08), q: 0.9 } });
      phach(b, 0.06, r, 0.35, 1400 * jit(v, 0.05));
      return finish(reverb(b, { mix: 0.1, size: 0.28, tail: 0.12 }), { fade: 0.03 });
    }
  },
  tt_tap: {
    // Chạm để bắt đầu: chuông gió hai nốt, khánh một nốt ngân, gió núi thoảng.
    make(r) {
      const b = buffer(1.5);
      whoosh(b, 0, { dur: 0.7, f0: 600, f1: 1600, q: 0.5, gain: 0.12, peak: 0.4 }, r);
      bell(b, 0.02, midiHz(79), 0.5, 0.11);
      bell(b, 0.12, midiHz(90), 0.5, 0.06);
      bell(b, 0.2, midiHz(93), 0.45, 0.05);
      return finish(reverb(b, { mix: 0.3, size: 0.6, tail: 0.5 }));
    }
  },
  tt_start: {
    // Nút Vào game: gió lướt lên như vén mây, chiêng nhỏ dùi bọc vải, đàn tranh rải Rê La Rê Fa thăng, khánh.
    make(r) {
      const b = buffer(2.3);
      whoosh(b, 0, { dur: 0.8, f0: 420, f1: 2600, q: 0.5, gain: 0.3, peak: 0.7 }, r);
      gong(b, 0.5, 1.2, 1.0, 0.16);
      [62, 69, 74, 78].forEach((m, k) => pluck(b, 0.52 + k * 0.08, midiHz(m), 1.2, r, { bright: 0.52 + k * 0.02, decay: 0.996, gain: 0.24 }));
      bell(b, 0.86, midiHz(86), 0.45, 0.08);
      filter(b, { type: 'lp', f: 7000, q: 0.7 });
      return finish(reverb(b, { mix: 0.28, size: 0.6, tail: 0.55, pre: 0.015 }));
    }
  },

  // Rút Chốt (audio/pinpull.ts)
  pp_pin: {
    // Thanh gỗ kéo rít qua khe, rồi bật ra "cốc".
    variants: 3,
    make(r, v) {
      const b = buffer(0.45);
      whoosh(b, 0, { dur: 0.13, f0: 900, f1: 2600 * jit(v, 0.08), q: 1.6, gain: 0.34, peak: 0.8 }, r);
      crackle(b, 0, 0.12, 60, () => 0.5, r, { gain: 0.3, f: 1800, q: 1.2 });
      wood(b, 0.12, r, 1, 560 * jit(v, 0.06));
      return finish(reverb(b, { mix: 0.12, size: 0.3, tail: 0.18 }));
    }
  },
  pp_coin: {
    variants: 4,
    make(r, v) {
      const b = buffer(0.2);
      coin(b, 0, 2500 * jit(v, 0.1), r);
      return finish(b);
    }
  },
  pp_hiss: {
    variants: 2,
    make(r, v) {
      const b = buffer(0.6);
      noise(b, 0, 0.5, ad(0.02, 0.16), r, { gain: 0.7, filter: { type: 'hp', f: 2600 * jit(v, 0.1) } });
      noise(b, 0, 0.3, ad(0.01, 0.07), r, { gain: 0.35, color: 'pink', filter: { type: 'bp', f: 900, q: 0.8 } });
      return finish(b);
    }
  },
  pp_squash: {
    variants: 2,
    make(r, v) {
      const b = buffer(0.35);
      thump(b, 0, { f0: 210 * jit(v, 0.08), f1: 70, sweep: 0.03, decay: 0.09, gain: 0.9 });
      noise(b, 0, 0.12, ad(0.002, 0.035), r, { gain: 0.5, color: 'pink', filter: { type: 'bp', f: 700, q: 0.9 } });
      return finish(b);
    }
  },

  // Mê Cung (audio/maze.ts)
  mz_open: {
    // Mở ô trên bản đồ: nét cọ quét giấy (nhiễu hồng dải giữa vuốt lên), bước chân trên đá (gỗ trầm), một nốt đàn tranh.
    // mazeSfx.open(kind) đổi cao độ theo loại ô (Rê ngũ cung), ô trận thấp và chắc hơn.
    variants: 3,
    make(r, v) {
      const b = buffer(0.9);
      whoosh(b, 0, { dur: 0.22 * jit(v, 0.1), f0: 700, f1: 2200, q: 0.8, gain: 0.32, peak: 0.6 }, r);
      noise(b, 0, 0.2, ad(0.02, 0.09), r, { gain: 0.22, color: 'pink', filter: { type: 'bp', f: 1500 * jit(v, 0.08), q: 0.9 } });
      wood(b, 0.17, r, 0.55, 420 * jit(v, 0.05));
      pluck(b, 0.19, midiHz(69), 0.6, r, { bright: 0.55, decay: 0.994, gain: 0.32 });
      return finish(reverb(b, { mix: 0.2, size: 0.4, tail: 0.3 }));
    }
  },
  mz_card: {
    // Thẻ di vật lật: giấy dày phất "phạch", gió ngắn, gõ nhỏ khi thẻ ngửa. Ba thẻ lật nối nhau thì mazeSfx nâng cao độ.
    variants: 3,
    make(r, v) {
      const b = buffer(0.5);
      whoosh(b, 0, { dur: 0.14, f0: 1200, f1: 4200 * jit(v, 0.08), q: 1, gain: 0.35, peak: 0.55 }, r);
      noise(b, 0.11, 0.05, ad(0.001, 0.014), r, { gain: 0.55, color: 'pink', filter: { type: 'bp', f: 1900 * jit(v, 0.1), q: 1.1 } });
      wood(b, 0.13, r, 0.35, 900);
      return finish(reverb(b, { mix: 0.14, size: 0.3, tail: 0.2 }));
    }
  },
  mz_relic: {
    // Nhận di vật: dấu son nện xuống (thịch, giấy), khánh, chuông rải Rê ngũ cung đi lên, đàn tranh. Độ hiếm cao thì cao hơn.
    make(r) {
      const b = buffer(1.4);
      thump(b, 0, { f0: 170, f1: 60, sweep: 0.02, decay: 0.07, gain: 0.75 });
      noise(b, 0, 0.05, ad(0.001, 0.015), r, { gain: 0.5, color: 'pink', filter: { type: 'bp', f: 1200, q: 0.9 } });
      [74, 76, 81, 86].forEach((m, k) => bell(b, 0.1 + k * 0.07, midiHz(m), 0.35, 0.16));
      [62, 69, 74].forEach((m, k) => pluck(b, 0.12 + k * 0.06, midiHz(m), 1.0, r, { bright: 0.55, decay: 0.995, gain: 0.26 }));
      noise(b, 0.2, 0.6, ad(0.01, 0.2), r, { gain: 0.08, filter: { type: 'hp', f: 7000 } });
      return finish(reverb(b, { mix: 0.27, size: 0.55, tail: 0.45 }));
    }
  },
  mz_relic_rare: {
    // Di vật hiếm (bậc 3) thêm chiêng nhỏ dùi bọc vải và gió vén lên phía sau tiếng nhận.
    make(r) {
      const b = buffer(2.0);
      whoosh(b, 0, { dur: 0.5, f0: 400, f1: 2400, q: 0.6, gain: 0.25, peak: 0.75 }, r);
      gong(b, 0.36, 1.1, 0.9, 0.14);
      bell(b, 0.5, midiHz(93), 0.6, 0.07);
      return finish(reverb(b, { mix: 0.3, size: 0.65, tail: 0.6 }));
    }
  },
  mz_spring: {
    // Suối hồi: nước róc rách (bọt nổ lách tách lọc dải), giọt nước nhỏ có cao độ trượt lên, chuông gió và nốt ngân dịu.
    make(r) {
      const b = buffer(2.0);
      noise(b, 0, 1.4, ahr(0.15, 0.7, 0.5), r, { gain: 0.14, color: 'pink', filter: [{ type: 'bp', f: 900, q: 0.7 }, { type: 'lp', f: 3000 }] });
      crackle(b, 0, 1.3, 26, ahr(0.1, 0.8, 0.35), r, { gain: 0.25, f: 1800, q: 3 });
      for (let k = 0; k < 7; k++) {
        const at = 0.05 + k * 0.17 + r() * 0.06;
        const f = 900 + r() * 900;
        osc(b, at, 0.06, glide(f, f * 1.7, 0.05), ad(0.002, 0.03), { wave: 'sine', gain: 0.18 });
      }
      [81, 86, 90].forEach((m, k) => bell(b, 0.3 + k * 0.22, midiHz(m), 0.6, 0.08));
      osc(b, 0.2, 1.6, midiHz(62), ahr(0.4, 0.6, 0.6), { wave: 'sine', gain: 0.12 });
      return finish(reverb(b, { mix: 0.32, size: 0.6, tail: 0.6 }));
    }
  },
  mz_chest: {
    // Rương Mê Cung: chốt gỗ "cạch", nắp kẹt mở, xu xóc rơi ra, chuông nhỏ rải. Nhẹ hơn rương Tháp (không kèn, không cồng).
    make(r) {
      const b = buffer(1.3);
      wood(b, 0, r, 0.9, 640);
      osc(b, 0.08, 0.22, glide(260, 420, 0.2), ahr(0.02, 0.12, 0.08), { wave: 'saw', gain: 0.05 });
      noise(b, 0.08, 0.22, ahr(0.02, 0.12, 0.08), r, { gain: 0.12, filter: { type: 'bp', f: 1400, q: 4 } });
      thump(b, 0.3, { f0: 180, f1: 80, sweep: 0.015, decay: 0.05, gain: 0.5 });
      for (let k = 0; k < 9; k++) coin(b, 0.34 + k * 0.035 + r() * 0.012, 2400 + r() * 1400, r, 0.6 - k * 0.04);
      [78, 81, 86].forEach((m, k) => bell(b, 0.4 + k * 0.08, midiHz(m), 0.3, 0.12));
      return finish(reverb(b, { mix: 0.22, size: 0.45, tail: 0.35 }));
    }
  },

  // Bang chiến (audio/guildwar.ts)
  gw_drum: {
    // Trống ra trận: trống cái dồn nhanh dần bảy tiếng, nện lớn kèm phách đôi, rồi một hồi tù và Mi 3 có quãng tám dưới mờ.
    make(r) {
      const b = buffer(2.4);
      [0, 0.2, 0.36, 0.49, 0.59, 0.67, 0.74].forEach((at, k) => taiko(b, at, r, 0.45 + k * 0.06, 104 - k * 2));
      taiko(b, 0.86, r, 1.15, 84);
      thump(b, 0.86, { f0: 120, f1: 40, sweep: 0.04, decay: 0.18, gain: 0.6 });
      phach(b, 0.86, r, 0.8);
      phach(b, 0.94, r, 0.6, 1400);
      tuva(b, 0.92, 52, 1.0, r, 0.9);
      tuva(b, 0.94, 40, 0.95, r, 0.3);
      return finish(reverb(b, { mix: 0.3, size: 0.72, tail: 0.6, pre: 0.02 }));
    }
  },
  gw_star: {
    // Lấy một sao: dấu son nện xuống ô (thịch, mộc gỗ), chuông sao Mi 6 và lấp lánh ngắn. guildWarSfx.stars(n) gõ n lần,
    // mỗi sao cao hơn sao trước (starsPlan).
    make(r) {
      const b = buffer(0.8);
      thump(b, 0, { f0: 190, f1: 80, sweep: 0.015, decay: 0.05, gain: 0.55 });
      wood(b, 0, r, 0.5, 560);
      bell(b, 0.03, midiHz(88), 0.3, 0.3);
      partials(b, 0.03, [[midiHz(100), 0.35, 0.08], [midiHz(107), 0.18, 0.05]], { gain: 0.1 });
      noise(b, 0.03, 0.35, ad(0.004, 0.09), r, { gain: 0.1, filter: { type: 'hp', f: 7000 } });
      return finish(reverb(b, { mix: 0.24, size: 0.45, tail: 0.35 }));
    }
  },
  gw_star_full: {
    // Đủ 3 sao: chiêng vừa, kèn bầu hất Mi 5 lên Si 5, chuông rải Mi ngũ cung đi lên. Kêu chồng sau sao thứ ba.
    make(r) {
      const b = buffer(1.8);
      gong(b, 0, 0.9, 1.0, 0.2);
      kenbau(b, 0.04, 76, 0.12, r, 0.5);
      kenbau(b, 0.18, 83, 0.42, r, 0.6);
      [88, 91, 93, 95, 100].forEach((m, k) => bell(b, 0.12 + k * 0.05, midiHz(m), 0.3, 0.11));
      noise(b, 0.1, 0.7, ad(0.01, 0.22), r, { gain: 0.1, filter: { type: 'hp', f: 6500 } });
      return finish(reverb(b, { mix: 0.3, size: 0.6, tail: 0.55, pre: 0.015 }));
    }
  },
  gw_win: {
    // Thắng tuần: trống cái nện ba tiếng, tù và hai hồi, kèn bầu thổi Mi Sol La Si rồi Mi 6 ngân, chiêng lớn chốt, chuông rải.
    make(r) {
      const b = buffer(3.6);
      taiko(b, 0, r, 0.8, 96); taiko(b, 0.3, r, 0.9, 96); taiko(b, 0.6, r, 1.1, 86);
      tuva(b, 0.02, 52, 0.5, r, 0.6);
      tuva(b, 0.62, 52, 0.8, r, 0.7);
      kenbau(b, 0.62, 76, 0.12, r, 0.55);
      kenbau(b, 0.76, 79, 0.12, r, 0.55);
      kenbau(b, 0.9, 81, 0.12, r, 0.6);
      kenbau(b, 1.04, 83, 0.2, r, 0.6);
      kenbau(b, 1.3, 88, 1.1, r, 0.75);
      taiko(b, 1.3, r, 1.2, 80);
      gong(b, 1.3, 0.75, 1.4, 0.28);
      [88, 91, 95, 100].forEach((m, k) => bell(b, 1.5 + k * 0.08, midiHz(m), 0.4, 0.1));
      return finish(reverb(b, { mix: 0.3, size: 0.72, tail: 0.9, pre: 0.02 }));
    }
  },
  gw_lose: {
    // Thua tuần: trống cái chậm thưa dần, tù và trầm thổi ba nốt đi xuống, nốt cuối hụt hơi xì xuống; mõ gõ lạc nhịp cho hài.
    make(r) {
      const b = buffer(3.4);
      taiko(b, 0, r, 0.7, 90); taiko(b, 0.5, r, 0.55, 86); taiko(b, 1.15, r, 0.4, 82);
      tuva(b, 0.05, 47, 0.38, r, 0.7);
      tuva(b, 0.5, 45, 0.38, r, 0.7);
      const t = buffer(2.0);
      tuva(t, 0, 43, 1.1, r, 0.8);
      const fall = buffer(2.0);
      // Nốt cuối trượt xuống: chép lại bằng cách lấy mẫu chậm dần (cao độ tụt chừng hai cung về cuối).
      let pos = 0;
      for (let i = 0; i < fall.length && pos < t.length - 1; i++) {
        const k = Math.floor(pos), fr = pos - k;
        fall[i] = t[k]! * (1 - fr) + t[k + 1]! * fr;
        pos += 1 - 0.2 * Math.min(1, i / fall.length);
      }
      mixInto(b, fall, 1.0, 1);
      noise(b, 2.0, 0.5, ahr(0.05, 0.15, 0.3), r, { gain: 0.12, color: 'pink', filter: { type: 'bp', f: 700, q: 1 } });
      mo(b, 2.55, 980, r, 0.6);
      mo(b, 2.78, 760, r, 0.5);
      return finish(reverb(b, { mix: 0.26, size: 0.6, tail: 0.6 }));
    }
  },

  // Giải Đỉnh Cao (audio/summit.ts), Rê trưởng ngũ cung (Rê Mi Fa# La Si)
  sm_fanfare: {
    // Kèn mở chung kết: trống chầu dồn lên, phách đôi, kèn bầu thổi lệnh Rê Rê La, Fa# rồi Rê 6 ngân, tù và đỡ trầm, chiêng lớn chốt.
    make(r) {
      const b = buffer(3.4);
      [0, 0.16, 0.3, 0.42, 0.52, 0.6, 0.67, 0.73, 0.78].forEach((at, k) => taiko(b, at, r, 0.35 + k * 0.06, 100 - k));
      taiko(b, 0.9, r, 1.1, 82);
      phach(b, 0.9, r, 0.8);
      phach(b, 0.98, r, 0.6, 1400);
      tuva(b, 0.92, 50, 1.6, r, 0.55);
      kenbau(b, 0.92, 74, 0.16, r, 0.55);
      kenbau(b, 1.1, 74, 0.1, r, 0.5);
      kenbau(b, 1.22, 81, 0.3, r, 0.6);
      kenbau(b, 1.56, 78, 0.12, r, 0.5);
      kenbau(b, 1.7, 86, 1.0, r, 0.72);
      taiko(b, 1.7, r, 1.2, 78);
      gong(b, 1.7, 0.72, 1.5, 0.3);
      [86, 90, 93, 98].forEach((m, k) => bell(b, 1.9 + k * 0.09, midiHz(m), 0.4, 0.09));
      return finish(reverb(b, { mix: 0.32, size: 0.75, tail: 0.9, pre: 0.02 }));
    }
  },
  sm_stage: {
    // Lên vòng mới: dấu son nện, khánh ngân một nốt. summitSfx.stage(stage) phát cao dần theo vòng (stagePlan).
    make(r) {
      const b = buffer(1.2);
      thump(b, 0, { f0: 180, f1: 75, sweep: 0.015, decay: 0.06, gain: 0.55 });
      wood(b, 0, r, 0.45, 560);
      bell(b, 0.03, midiHz(74), 0.7, 0.32);
      bell(b, 0.03, midiHz(86), 0.35, 0.12);
      return finish(reverb(b, { mix: 0.28, size: 0.55, tail: 0.5 }));
    }
  },
  sm_bet: {
    // Đặt dự đoán: ba xu đồng rơi lách cách vào ống tre, một tiếng mõ nhỏ xác nhận.
    make(r) {
      const b = buffer(0.7);
      coin(b, 0, 2600 + r() * 400, r, 0.7);
      coin(b, 0.05 + r() * 0.01, 3100 + r() * 400, r, 0.55);
      coin(b, 0.1 + r() * 0.015, 2400 + r() * 400, r, 0.45);
      mo(b, 0.16, 720, r, 0.7);
      thump(b, 0.16, { f0: 160, f1: 90, sweep: 0.012, decay: 0.04, gain: 0.3 });
      return finish(reverb(b, { mix: 0.18, size: 0.35, tail: 0.25 }));
    }
  },
  sm_predict_win: {
    // Đoán trúng: xu rơi rào rào, chuông rải Rê ngũ cung đi lên, kèn bầu hất một nốt vui.
    make(r) {
      const b = buffer(1.6);
      for (let k = 0; k < 10; k++) coin(b, k * 0.035 + r() * 0.012, 2300 + r() * 1500, r, 0.65 - k * 0.04);
      [74, 76, 78, 81, 83, 86].forEach((m, k) => bell(b, 0.12 + k * 0.06, midiHz(m + 12), 0.32, 0.1));
      kenbau(b, 0.46, 81, 0.12, r, 0.35);
      kenbau(b, 0.58, 86, 0.36, r, 0.42);
      return finish(reverb(b, { mix: 0.26, size: 0.5, tail: 0.45 }));
    }
  },
  sm_predict_lose: {
    // Đoán trật: mõ gõ hai tiếng lạc nhịp, kèn bầu thổi hai nốt đi xuống, nốt cuối xìu hơi cho hài, vài xu lăn mất.
    make(r) {
      const b = buffer(1.8);
      mo(b, 0, 900, r, 0.7);
      mo(b, 0.21, 700, r, 0.6);
      kenbau(b, 0.3, 74, 0.16, r, 0.42);
      const t = buffer(1.2);
      kenbau(t, 0, 71, 0.6, r, 0.45);
      const fall = buffer(1.2);
      // Nốt cuối trượt xuống: lấy mẫu chậm dần như gw_lose.
      let pos = 0;
      for (let i = 0; i < fall.length && pos < t.length - 1; i++) {
        const k = Math.floor(pos), fr = pos - k;
        fall[i] = t[k]! * (1 - fr) + t[k + 1]! * fr;
        pos += 1 - 0.25 * Math.min(1, i / (fall.length * 0.6));
      }
      mixInto(b, fall, 0.5, 1);
      [0, 0.09, 0.16, 0.21, 0.25].forEach((at, k) => coin(b, 1.25 + at, 2000 - k * 150, r, 0.35 - k * 0.05));
      return finish(reverb(b, { mix: 0.22, size: 0.5, tail: 0.4 }));
    }
  },
  sm_champion: {
    // Vô địch tuần: trống chầu ba tiếng, tù và đỡ trầm, kèn bầu thổi Rê Mi Fa# La rồi Rê 6 ngân dài, chiêng lớn chốt,
    // chuông rải, xu rơi như mưa quà.
    make(r) {
      const b = buffer(4.2);
      taiko(b, 0, r, 0.8, 94); taiko(b, 0.28, r, 0.9, 94); taiko(b, 0.56, r, 1.1, 84);
      tuva(b, 0.02, 50, 0.5, r, 0.55);
      tuva(b, 0.58, 50, 1.6, r, 0.6);
      kenbau(b, 0.58, 74, 0.12, r, 0.55);
      kenbau(b, 0.72, 76, 0.12, r, 0.55);
      kenbau(b, 0.86, 78, 0.12, r, 0.6);
      kenbau(b, 1.0, 81, 0.22, r, 0.6);
      kenbau(b, 1.28, 86, 1.3, r, 0.75);
      taiko(b, 1.28, r, 1.25, 78);
      gong(b, 1.28, 0.7, 1.6, 0.3);
      [86, 88, 90, 93, 95, 98].forEach((m, k) => bell(b, 1.5 + k * 0.08, midiHz(m), 0.45, 0.09));
      for (let k = 0; k < 12; k++) coin(b, 1.9 + k * 0.07 + r() * 0.03, 2300 + r() * 1600, r, 0.45 - k * 0.025);
      return finish(reverb(b, { mix: 0.32, size: 0.78, tail: 1.0, pre: 0.02 }));
    }
  },

  // Binh Khí Bản Mệnh và Thiên Phú (audio/weapon.ts), La thứ ngũ cung (La Đô Rê Mi Sol)
  wp_forge: {
    // Rèn một cấp: búa gõ đe hai họa âm (tách, ngân lệch), tia lửa lách tách, khánh nhỏ La 5. weaponSfx.forge(level) đổi tốc độ
    // phát theo forgeStep để cao dần trong mỗi chặng 10 cấp; ngắn để rèn liên tiếp không nhòe.
    variants: 3,
    make(r, v) {
      const j = jit(v, 0.03), b = buffer(0.5);
      anvil(b, 0, midiHz(69) * j, r, 1);
      thump(b, 0, { f0: 140, f1: 70, sweep: 0.012, decay: 0.05, gain: 0.35 });
      crackle(b, 0.012, 0.16, 260, ad(0.002, 0.05), r, { gain: 0.28, f: 5200 });
      bell(b, 0.02, midiHz(81) * j, 0.14, 0.14);
      return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.2 }));
    }
  },
  wp_unlock: {
    // Thức tỉnh Binh Khí: kiếm rút khỏi vỏ (lưỡi trượt sắt dải cao lướt lên), trống chầu một tiếng, khánh ngân La, chuông rải
    // ngũ cung đi lên, búa gõ đe chốt.
    make(r) {
      const b = buffer(2.2);
      whoosh(b, 0, { dur: 0.42, f0: 2200, f1: 7200, q: 2.2, gain: 0.45, peak: 0.75 }, r);
      partials(b, 0.05, [[3520, 0.5, 0.25], [5270, 0.3, 0.18], [7040, 0.2, 0.12]], { gain: 0.12, attack: 0.25 });
      taiko(b, 0.42, r, 0.9, 90);
      anvil(b, 0.42, midiHz(69), r, 0.8);
      bell(b, 0.45, midiHz(69), 1.1, 0.32);
      bell(b, 0.45, midiHz(81), 0.6, 0.12);
      [69, 72, 74, 76, 79, 81].forEach((m, k) => bell(b, 0.6 + k * 0.07, midiHz(m + 12), 0.35, 0.08));
      return finish(reverb(b, { mix: 0.28, size: 0.6, tail: 0.6 }));
    }
  },
  wp_mile_10: {
    // Lên +10: búa nặng hai nhát xuống đe, nhúng nước xèo, chuông quãng năm La Mi ngân.
    make(r) {
      const b = buffer(1.5);
      anvil(b, 0, midiHz(64), r, 1);
      anvil(b, 0.18, midiHz(69), r, 1.15);
      taiko(b, 0.18, r, 0.6, 96);
      noise(b, 0.32, 0.45, ahr(0.01, 0.1, 0.25), r, { gain: 0.22, filter: [{ type: 'hp', f: 3500 }, { type: 'peak', f: 6500, q: 1, db: 3 }] });
      bell(b, 0.36, midiHz(81), 0.8, 0.26);
      bell(b, 0.42, midiHz(88), 0.6, 0.16);
      return finish(reverb(b, { mix: 0.24, size: 0.5, tail: 0.45 }));
    }
  },
  wp_mile_20: {
    // Lên +20 (vệt vũ khí đổi màu): ba nhát búa dồn, nhúng nước xèo dài, kiếm ngân dải cao, kèn bầu hất La Đô Mi, chuông rải.
    make(r) {
      const b = buffer(2.2);
      anvil(b, 0, midiHz(64), r, 0.9);
      anvil(b, 0.14, midiHz(67), r, 1);
      anvil(b, 0.28, midiHz(72), r, 1.2);
      taiko(b, 0.28, r, 0.8, 92);
      noise(b, 0.42, 0.7, ahr(0.01, 0.2, 0.4), r, { gain: 0.25, filter: [{ type: 'hp', f: 3200 }, { type: 'peak', f: 6000, q: 1, db: 3 }] });
      partials(b, 0.5, [[1760, 1, 1.1], [1760 * 2.01, 0.4, 0.7], [1760 * 3.02, 0.2, 0.4]], { gain: 0.16, attack: 0.03 });
      kenbau(b, 0.55, 81, 0.1, r, 0.4);
      kenbau(b, 0.67, 84, 0.1, r, 0.42);
      kenbau(b, 0.79, 88, 0.45, r, 0.5);
      [81, 84, 86, 88, 91].forEach((m, k) => bell(b, 0.85 + k * 0.07, midiHz(m + 12), 0.35, 0.08));
      return finish(reverb(b, { mix: 0.28, size: 0.6, tail: 0.6 }));
    }
  },
  wp_mile_30: {
    // Lên +30 (đỉnh): trống chầu dồn, búa nặng, tù và đỡ trầm, kèn bầu thổi La Đô Rê Mi rồi La 6 ngân, chiêng lớn, kiếm ngân dài.
    make(r) {
      const b = buffer(3.4);
      [0, 0.14, 0.26, 0.36].forEach((at, k) => taiko(b, at, r, 0.45 + k * 0.12, 98 - k * 2));
      anvil(b, 0.46, midiHz(69), r, 1.3);
      taiko(b, 0.46, r, 1.1, 82);
      tuva(b, 0.48, 45, 1.4, r, 0.5);
      kenbau(b, 0.5, 81, 0.12, r, 0.5);
      kenbau(b, 0.64, 84, 0.12, r, 0.5);
      kenbau(b, 0.78, 86, 0.12, r, 0.55);
      kenbau(b, 0.92, 88, 0.2, r, 0.58);
      kenbau(b, 1.16, 93, 1.0, r, 0.7);
      gong(b, 1.16, 0.75, 1.5, 0.3);
      partials(b, 1.16, [[1760, 1, 1.6], [1760 * 2.01, 0.4, 1.0], [1760 * 3.02, 0.2, 0.6]], { gain: 0.14, attack: 0.04 });
      [81, 84, 86, 88, 91, 93].forEach((m, k) => bell(b, 1.35 + k * 0.08, midiHz(m + 12), 0.45, 0.08));
      return finish(reverb(b, { mix: 0.32, size: 0.75, tail: 0.9, pre: 0.02 }));
    }
  },
  wp_talent_pick: {
    // Chọn nút Thiên Phú: dấu son nện xuống giấy, khánh ngân một nốt. weaponSfx.talentPick(tier) cao dần theo tầng của nút (pickPlan).
    make(r) {
      const b = buffer(0.9);
      thump(b, 0, { f0: 170, f1: 80, sweep: 0.014, decay: 0.05, gain: 0.5 });
      noise(b, 0, 0.04, ad(0.0006, 0.012), r, { gain: 0.35, color: 'pink', filter: { type: 'bp', f: 1500, q: 1 } });
      bell(b, 0.02, midiHz(76), 0.55, 0.3);
      bell(b, 0.02, midiHz(88), 0.25, 0.1);
      return finish(reverb(b, { mix: 0.24, size: 0.45, tail: 0.35 }));
    }
  },
  wp_talent_reset: {
    // Đặt lại: gió cuốn ngược (vụt đi xuống), mấy con dấu rơi lách cách xuống bàn đi xuống, mõ chốt. Hài, không buồn.
    make(r) {
      const b = buffer(1.4);
      whoosh(b, 0, { dur: 0.45, f0: 3600, f1: 700, q: 0.8, gain: 0.4, peak: 0.4 }, r);
      [0.38, 0.5, 0.6, 0.68, 0.74].forEach((at, k) => wood(b, at, r, 0.7 - k * 0.1, 900 - k * 90));
      mo(b, 0.95, 760, r, 0.6);
      bell(b, 0.97, midiHz(69), 0.4, 0.14);
      return finish(reverb(b, { mix: 0.2, size: 0.4, tail: 0.3 }));
    }
  },

  // Linh Thú (audio/pet.ts), id pt_*
  pt_ho_in: { make(r) { const b = buffer(0.9); roar(b, 0, 0.55, 140, 110, r, 0.8); thump(b, 0.02, { f0: 120, f1: 50, sweep: 0.02, decay: 0.08, gain: 0.4 }); return finish(reverb(b, { mix: 0.15, size: 0.35, tail: 0.25 })); } },
  pt_ho_cast: { make(r) { const b = buffer(0.9); roar(b, 0, 0.7, 80, 130, r, 0.7); return finish(reverb(b, { mix: 0.12, size: 0.3, tail: 0.2 })); } },
  pt_ho_hit: { make(r) {
    const b = buffer(1.4); roar(b, 0, 0.9, 170, 95, r, 1.1);
    thump(b, 0, { f0: 110, f1: 40, sweep: 0.03, decay: 0.15, gain: 0.6 });
    noise(b, 0.05, 0.6, ad(0.01, 0.2), r, { gain: 0.12, color: 'brown' });
    return finish(reverb(b, { mix: 0.22, size: 0.5, tail: 0.4 }));
  } },
  pt_dieu_in: { make(r) {
    const b = buffer(0.9);
    osc(b, 0, 0.4, glide(2400, 1700, 0.4), ahr(0.01, 0.15, 0.2), { wave: 'tri', gain: 0.16 });
    [0.1, 0.3].forEach(at => whoosh(b, at, { dur: 0.18, f0: 400, f1: 1200, gain: 0.3 }, r));
    return finish(reverb(b, { mix: 0.2, size: 0.45, tail: 0.3 }));
  } },
  pt_dieu_cast: { make(r) { const b = buffer(0.9); whoosh(b, 0, { dur: 0.7, f0: 300, f1: 2500, q: 1.2, gain: 0.5, peak: 0.8 }, r); return finish(reverb(b, { mix: 0.18, size: 0.4, tail: 0.25 })); } },
  pt_dieu_hit: { make(r) {
    const b = buffer(1.3);
    osc(b, 0, 0.5, glide(2800, 1500, 0.5), ahr(0.005, 0.2, 0.25), { wave: 'tri', gain: 0.18 });
    whoosh(b, 0.05, { dur: 0.9, f0: 1800, f1: 250, q: 0.9, gain: 0.55, peak: 0.25 }, r);
    return finish(reverb(b, { mix: 0.22, size: 0.5, tail: 0.35 }));
  } },
  pt_coc_in: { make() { const b = buffer(0.6); croak(b, 0, 180, 0.14); croak(b, 0.2, 160, 0.18); return finish(reverb(b, { mix: 0.1, size: 0.3, tail: 0.15 })); } },
  pt_coc_cast: { make() { const b = buffer(0.9); croak(b, 0, 140, 0.55, 1.1); return finish(reverb(b, { mix: 0.1, size: 0.3, tail: 0.2 })); } },
  pt_coc_hit: { variants: 2, make(r) {
    const b = buffer(1.4); croak(b, 0, 200, 0.12); coins(b, 0.08, 18, 0.8, r);
    return finish(reverb(b, { mix: 0.2, size: 0.4, tail: 0.3 }));
  } },
  pt_cho_in: { make(r) { const b = buffer(0.6); bark(b, 0, 420, r); bark(b, 0.18, 460, r); return finish(reverb(b, { mix: 0.15, size: 0.35, tail: 0.2 })); } },
  pt_cho_cast: { make() {
    const b = buffer(1.1);
    osc(b, 0, 0.9, glide(380, 640, 0.6), ahr(0.08, 0.4, 0.35), { wave: 'tri', gain: 0.22, vib: { rate: 5, depth: 0.02 } });
    return finish(reverb(b, { mix: 0.3, size: 0.6, tail: 0.4 }));
  } },
  pt_cho_hit: { make(r) {
    const b = buffer(1); bark(b, 0, 380, r, 1.2);
    thump(b, 0.2, { f0: 260, f1: 90, sweep: 0.01, decay: 0.04, gain: 0.5 });
    noise(b, 0.2, 0.05, ad(0.001, 0.015), r, { gain: 0.4, filter: { type: 'hp', f: 2500 } });
    return finish(reverb(b, { mix: 0.22, size: 0.5, tail: 0.3 }));
  } },
  pt_rua_in: { make() { const b = buffer(0.6); knock(b, 0, 420); knock(b, 0.14, 380); return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.2 })); } },
  pt_rua_cast: { make() { const b = buffer(1.2); chime(b, 0, midiHz(45), 0.8, 0.25); knock(b, 0, 300); return finish(reverb(b, { mix: 0.25, size: 0.5, tail: 0.4 })); } },
  pt_rua_hit: { make(r) {
    const b = buffer(1.6); knock(b, 0, 340, 1.2);
    partials(b, 0.03, [[midiHz(57), 1, 1], [midiHz(64), 0.6, 0.9], [midiHz(69), 0.4, 0.8]], { gain: 0.14, attack: 0.08 });
    whoosh(b, 0, { dur: 0.4, f0: 600, f1: 1600, gain: 0.15 }, r);
    return finish(reverb(b, { mix: 0.3, size: 0.6, tail: 0.5 }));
  } },
  pt_ui_feed: { variants: 2, make(r) {
    const b = buffer(0.5);
    [0, 0.09, 0.18].forEach(at => crackle(b, at, 0.06, 300, ad(0.002, 0.03), r, { gain: 0.3, f: 2000 }));
    osc(b, 0.3, 0.1, glide(300, 180, 0.08), ad(0.005, 0.04), { wave: 'sine', gain: 0.3 });
    return finish(b);
  } },
  pt_ui_level: { make() { const b = buffer(0.7); [72, 76, 79].forEach((m, k) => chime(b, k * 0.06, midiHz(m + 12), 0.25, 0.12)); return finish(reverb(b, { mix: 0.2, size: 0.4, tail: 0.25 })); } },
  pt_ui_star: { make() {
    const b = buffer(1.6); thump(b, 0, { f0: 120, f1: 55, sweep: 0.02, decay: 0.1, gain: 0.5 });
    chime(b, 0.02, midiHz(69), 0.9, 0.25);
    [72, 74, 76, 79, 81].forEach((m, k) => chime(b, 0.15 + k * 0.07, midiHz(m + 12), 0.35, 0.09));
    return finish(reverb(b, { mix: 0.28, size: 0.6, tail: 0.5 }));
  } },
  pt_ui_hatch: { variants: 2, make(r) { const b = buffer(0.4); crackle(b, 0, 0.08, 400, ad(0.001, 0.03), r, { gain: 0.45, f: 3500 }); knock(b, 0, 900, 0.5); return finish(b); } },
  pt_ui_hatch_open: { make(r) {
    const b = buffer(1.5); crackle(b, 0, 0.12, 500, ad(0.001, 0.05), r, { gain: 0.5, f: 3200 });
    whoosh(b, 0.05, { dur: 0.3, f0: 500, f1: 2400, gain: 0.25 }, r);
    [76, 79, 81, 84, 88].forEach((m, k) => chime(b, 0.15 + k * 0.06, midiHz(m + 12), 0.3, 0.09));
    return finish(reverb(b, { mix: 0.25, size: 0.55, tail: 0.45 }));
  } },
  pt_ui_collect: { make(r) { const b = buffer(0.9); coins(b, 0, 8, 0.3, r, 0.1); thump(b, 0.32, { f0: 200, f1: 100, sweep: 0.01, decay: 0.05, gain: 0.3 }); return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.2 })); } },

  // Mùa 2, chiêu riêng 5 tướng và 6 quái (audio/season2.ts SKILL_SOUND, PHASE_SOUND), id s2_*
  s2_hng_lantern: {
    // Đèn lồng trăng cán dài đung đưa: giấy đèn và dải lụa phất khẽ, hai nốt chuông mảnh như thủy tinh (Rê 6, La 6), hơi lạnh.
    variants: 2,
    make(r, v) {
      const b = buffer(0.75);
      whoosh(b, 0, { dur: 0.22, f0: 900, f1: 2600, q: 0.8, gain: 0.25, peak: 0.6 }, r);
      noise(b, 0.04, 0.12, ad(0.004, 0.03), r, { gain: 0.12, color: 'pink', filter: { type: 'bp', f: 3000, q: 2 } });
      const notes = v ? [93, 86] : [86, 93];
      chime(b, 0.12, midiHz(notes[0]!), 0.16, 0.16);
      chime(b, 0.2, midiHz(notes[1]!), 0.2, 0.12);
      osc(b, 0.1, 0.45, midiHz(98), ahr(0.08, 0.12, 0.25), { gain: 0.03, vib: { rate: 7, depth: 0.01 } });
      return finish(reverb(b, { mix: 0.3, size: 0.5, tail: 0.35 }));
    }
  },
  s2_hng_moon: {
    // Trăng Rằm: nền ngân hợp âm Rê trưởng thêm 9 dâng chậm, gió mây vén, chuông trăng rải đi xuống ngũ cung Rê, khánh ấm cuối.
    make(r) {
      const b = buffer(2.4);
      for (const m of [62, 66, 69, 76]) for (const c of [-6, 6]) osc(b, 0, 2.2, midiHz(m) * Math.pow(2, c / 1200), ahr(0.5, 1.4, 0.7), { gain: 0.08, vib: { rate: 0.6, depth: 0.002 } });
      whoosh(b, 0, { dur: 0.9, f0: 500, f1: 3000, q: 0.7, gain: 0.25, peak: 0.75 }, r);
      [93, 90, 88, 86, 81, 78].forEach((m, k) => chime(b, 0.55 + k * 0.11, midiHz(m), 0.6, 0.11 - k * 0.008));
      bell(b, 1.15, midiHz(74), 0.8, 0.22);
      filter(b, { type: 'lp', f: 7500, q: 0.7 });
      return finish(reverb(b, { mix: 0.38, size: 0.75, tail: 0.9 }));
    }
  },
  s2_hng_pestle: {
    // Thỏ Ngọc giã thuốc: chày gỗ nện cối đá bốn nhịp (nhịp cuối mạnh), cối ngân đục họa âm lệch, hai chuông hồi máu nhỏ.
    make(r) {
      const b = buffer(1.3);
      [0, 0.21, 0.42, 0.66].forEach((at, k) => {
        const g = k === 3 ? 1.1 : 0.75;
        thump(b, at, { f0: 210, f1: 95, sweep: 0.012, decay: 0.045, gain: 0.8 * g, click: 0.3 }, r);
        wood(b, at, r, 0.6 * g, 480);
        partials(b, at + 0.002, [[620, 1, 0.05], [1390, 0.5, 0.03], [2210, 0.3, 0.02]], { gain: 0.18 * g });
      });
      chime(b, 0.72, midiHz(88), 0.4, 0.1);
      chime(b, 0.8, midiHz(93), 0.45, 0.08);
      return finish(reverb(b, { mix: 0.2, size: 0.4, tail: 0.35 }));
    }
  },
  s2_tcb_whisk: {
    // Phất trần quất: vụt gió, lông đuôi ngựa rắc mảnh ở đỉnh vụt, một âm tối thoảng (tà đạo) rơi xuống.
    variants: 2,
    make(r, v) {
      const b = buffer(0.6);
      const up = v ? 1.15 : 1;
      whoosh(b, 0, { dur: 0.24, f0: 700 * up, f1: 3800 * up, q: 0.7, gain: 0.7, peak: 0.55 }, r);
      crackle(b, 0.08, 0.16, 900, swell(0.16, 0.4), r, { gain: 0.35, f: 5200, q: 0.9 });
      osc(b, 0.05, 0.35, glide(240, 160, 0.3), ahr(0.03, 0.12, 0.2), { wave: 'tri', gain: 0.18, fm: { ratio: 1.5, index: 1.2 } });
      return finish(reverb(b, { mix: 0.18, size: 0.35, tail: 0.25 }));
    }
  },
  s2_tcb_pitch: {
    // "Đạo hữu ơi!": tiếng rao năm âm tiết bằng formant, giọng kéo cao rồi luyến xuống như rao hàng, qua loa phóng thanh
    // (cắt hai đầu dải, nhô 1,8 kHz, méo), loa rít khẽ lúc bật, gõ phách mời ở cuối. Hai biến thể khác cao độ giọng.
    variants: 2,
    make(r, v) {
      const b = buffer(1.9);
      const base = v ? 196 : 175;
      const S: [number, number, number, number, number, number, number, number][] = [
        [0.0, 0.16, 1.0, 1.12, 530, 1840, 530, 1840],
        [0.18, 0.5, 1.5, 1.33, 500, 1300, 300, 2300],
        [0.74, 0.18, 1.12, 1.12, 700, 1100, 450, 900],
        [0.94, 0.2, 1.0, 1.06, 320, 1500, 320, 1500],
        [1.16, 0.55, 1.26, 0.84, 500, 1300, 300, 2300]
      ];
      for (const [at, dur, p0, p1, a1, a2, e1, e2] of S) syllable(b, at, dur, glide(base * p0, base * p1, dur), glide(a1, e1, dur), glide(a2, e2, dur), r, 1);
      filter(b, { type: 'hp', f: 420, q: 0.8 });
      filter(b, { type: 'lp', f: 3600, q: 0.9 });
      filter(b, { type: 'peak', f: 1800, q: 1.4, db: 7 });
      drive(b, 2.4);
      osc(b, 0, 0.12, 2900, ahr(0.01, 0.05, 0.06), { gain: 0.03 });
      phach(b, 1.74, r, 0.5);
      return finish(reverb(b, { mix: 0.22, size: 0.55, tail: 0.4 }));
    }
  },
  s2_tcb_rank: {
    // Lên Hạng Kim Cương: chuông rải sáu nốt đi lên, kim cương lóe (họa âm rất cao), vụt dâng, giọng mê hoặc FM trầm, xu rơi.
    make(r) {
      const b = buffer(1.3);
      [74, 78, 81, 86, 90, 93].forEach((m, k) => chime(b, k * 0.07, midiHz(m), 0.3, 0.09 + k * 0.01));
      partials(b, 0.45, [[5200, 1, 0.25], [6900, 0.6, 0.18], [8300, 0.4, 0.12]], { gain: 0.06 });
      whoosh(b, 0, { dur: 0.5, f0: 800, f1: 5000, q: 1.2, gain: 0.25, peak: 0.85 }, r);
      osc(b, 0.42, 0.6, glide(330, 220, 0.6), ahr(0.04, 0.3, 0.25), { gain: 0.12, fm: { ratio: 2.01, index: 2 } });
      coins(b, 0.5, 5, 0.25, r, 0.06);
      return finish(reverb(b, { mix: 0.3, size: 0.6, tail: 0.5 }));
    }
  },
  s2_tbk_tap: {
    // Thái Bạch phất trần nhẹ rồi lấy cán gõ mặt bàn gỗ hai cái "cốc cốc" (giục ký hợp đồng).
    variants: 2,
    make(r, v) {
      const b = buffer(0.55);
      whoosh(b, 0, { dur: 0.16, f0: 900, f1: 3400, q: 0.8, gain: 0.35, peak: 0.6 }, r);
      crackle(b, 0.05, 0.1, 600, swell(0.1, 0.4), r, { gain: 0.18, f: 5000 });
      wood(b, 0.14, r, 0.9, v ? 560 : 500);
      wood(b, 0.27, r, 0.7, v ? 600 : 540);
      return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.2 }));
    }
  },
  s2_tbk_letter: {
    // Thư Mời Nhận Việc: cuộn thư tung ra, bay vèo qua sân, giấy phất liên tục, "ting" có thư hai nốt đi lên.
    make(r) {
      const b = buffer(1.2);
      whoosh(b, 0, { dur: 0.75, f0: 600, f1: 2800, q: 1, gain: 0.55, peak: 0.45 }, r);
      paperFlutter(b, 0.05, 0.7, 26, r, 1);
      paperSlide(b, 0, 0.18, r, 0.6);
      bell(b, 0.78, midiHz(81), 0.3, 0.14);
      bell(b, 0.9, midiHz(86), 0.4, 0.12);
      return finish(reverb(b, { mix: 0.22, size: 0.45, tail: 0.35 }));
    }
  },
  s2_tbk_stamp: {
    // Thư tới tay đồng minh: giấy chạm, mộc đóng "cộp", chuông nhỏ.
    make(r) {
      const b = buffer(0.6);
      noise(b, 0, 0.05, ad(0.001, 0.015), r, { gain: 0.4, color: 'pink', filter: { type: 'bp', f: 2400, q: 1 } });
      thump(b, 0.05, { f0: 180, f1: 80, sweep: 0.012, decay: 0.05, gain: 0.8, click: 0.3 }, r);
      wood(b, 0.05, r, 0.6, 380);
      bell(b, 0.12, midiHz(86), 0.25, 0.08);
      return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.2 }));
    }
  },
  s2_otao_pot: {
    // Đũa cả gỗ gõ vành nồi đồng: tách gỗ, thân nồi ngân họa âm lệch (1; 1,58; 2,27; 3,1; 4,05), thịch nhỏ. Ba biến thể lệch cao độ.
    variants: 3,
    make(r, v) {
      const b = buffer(0.8);
      const f = 410 * jit(v, 0.06);
      noise(b, 0, 0.01, ad(0.0003, 0.002), r, { gain: 0.6, filter: { type: 'bp', f: 2600, q: 1.2 } });
      wood(b, 0, r, 0.4, 900);
      partials(b, 0.001, [[f, 1, 0.3], [f * 1.58, 0.7, 0.2], [f * 2.27, 0.55, 0.14], [f * 3.1, 0.35, 0.09], [f * 4.05, 0.2, 0.06]], { gain: 0.3 });
      thump(b, 0, { f0: 160, f1: 90, sweep: 0.01, decay: 0.04, gain: 0.35 });
      return finish(reverb(b, { mix: 0.14, size: 0.3, tail: 0.25 }));
    }
  },
  s2_otao_rise: {
    // Cá chép cuộn nước lấy đà: nước xoáy dâng (lọc dải trượt lên, gợn theo nhịp quẫy), bọt nổi, ba cú quẫy đuôi to dần.
    make(r) {
      const b = buffer(1.1);
      const sw = swell(0.9, 0.8);
      noise(b, 0, 0.9, t => sw(t) * (0.7 + 0.3 * Math.sin(2 * Math.PI * 7 * t)), r, { gain: 0.8, color: 'pink', filter: { type: 'bp', f: glide(400, 1800, 0.9), q: 1.1 } });
      for (let k = 0; k < 10; k++) {
        const t = 0.1 + k * 0.07 + r() * 0.03, f = 500 + k * 90 + r() * 200;
        osc(b, t, 0.06, glide(f, f * 2.2, 0.04), ad(0.003, 0.018), { gain: 0.12 });
      }
      [0.25, 0.5, 0.72].forEach((t, k) => whoosh(b, t, { dur: 0.14, f0: 600, f1: 2200, q: 1, gain: 0.3 + k * 0.1, peak: 0.5 }, r));
      return finish(reverb(b, { mix: 0.2, size: 0.45, tail: 0.3 }));
    }
  },
  s2_otao_splash: {
    // Cá chép quật hàng trước: đuôi tát nước đanh, ào nước lớn, bụi nước, giọt rơi lách tách, nền trầm.
    make(r) {
      const b = buffer(1.6);
      noise(b, 0, 0.03, ad(0.0005, 0.008), r, { gain: 0.9, filter: { type: 'bp', f: 1600, q: 0.8 } });
      splash(b, 0, r, 1);
      thump(b, 0, { f0: 90, f1: 38, sweep: 0.04, decay: 0.16, gain: 0.6 });
      noise(b, 0.05, 0.9, ad(0.05, 0.3), r, { gain: 0.25, color: 'brown', filter: { type: 'lp', f: 600 } });
      drive(b, 1.4);
      return finish(reverb(b, { mix: 0.25, size: 0.55, tail: 0.5 }));
    }
  },
  s2_otao_ledger: {
    // Báo Cáo Cuối Năm: lật sổ vèo vèo sáu trang, gập sổ, đóng mộc, khánh Rê.
    make(r) {
      const b = buffer(1.3);
      for (let k = 0; k < 6; k++) pageFlip(b, k * 0.085 + r() * 0.015, r, 0.7 + k * 0.05);
      bookSlam(b, 0.62, r, 0.7, 380);
      thump(b, 0.82, { f0: 170, f1: 80, sweep: 0.012, decay: 0.05, gain: 0.6, click: 0.3 }, r);
      bell(b, 0.88, midiHz(74), 0.5, 0.12);
      return finish(reverb(b, { mix: 0.18, size: 0.4, tail: 0.3 }));
    }
  },
  s2_dhdn_abacus: {
    // Bàn tính gỗ lách cách: bảy cụm một tới ba hạt gạt chạm thanh, cao độ hạt lệch nhau, cụm cuối gạt mạnh "cạch".
    variants: 2,
    make(r) {
      const b = buffer(0.6);
      let t = 0;
      for (let k = 0; k < 7; k++) {
        const n = 1 + Math.floor(r() * 3);
        for (let i = 0; i < n; i++) clack(b, t + i * 0.012, 1700 + r() * 900, r, 0.8 - k * 0.04);
        t += 0.045 + r() * 0.03;
      }
      for (let i = 0; i < 4; i++) clack(b, t + 0.03 + i * 0.006, 1500 + r() * 600, r, 1);
      wood(b, t + 0.03, r, 0.4, 700);
      return finish(reverb(b, { mix: 0.12, size: 0.25, tail: 0.15 }));
    }
  },
  s2_dhdn_knock: {
    // Gõ cửa đòi nợ: ba tiếng đốt tay lên ván cửa gỗ, ván rung trầm.
    variants: 2,
    make(r, v) {
      const b = buffer(0.6);
      const f = v ? 205 : 185;
      [0, 0.12, 0.24].forEach((t, k) => {
        thump(b, t, { f0: f * 1.6, f1: f, sweep: 0.008, decay: 0.05, gain: 0.8 - k * 0.05 });
        noise(b, t, 0.04, ad(0.0005, 0.01), r, { gain: 0.45, filter: { type: 'bp', f: 700, q: 1.3 } });
        partials(b, t, [[f * 2.1, 0.5, 0.06], [f * 3.4, 0.3, 0.04]], { gain: 0.25 });
      });
      return finish(reverb(b, { mix: 0.18, size: 0.35, tail: 0.25 }));
    }
  },
  s2_tbtc_yawn: {
    // Thiên Binh Tăng Ca ngáp: "a" há dần (formant mở), cao độ rơi, nhiều hơi; khép "ưm", chép miệng.
    variants: 2,
    make(r, v) {
      const b = buffer(1.8);
      const p = v ? 1.1 : 1;
      syllable(b, 0, 1.15, t => 150 * p * (1.25 - 0.45 * Math.min(1, t / 1.15)), glide(320, 820, 0.5), glide(900, 1250, 0.5), r, 1, 0.25);
      syllable(b, 1.05, 0.4, glide(120 * p, 100 * p, 0.4), glide(500, 280, 0.3), glide(1100, 900, 0.3), r, 0.6, 0.2);
      noise(b, 1.5, 0.02, ad(0.0005, 0.005), r, { gain: 0.25, filter: { type: 'bp', f: 1800, q: 2 } });
      filter(b, { type: 'lp', f: 4000 });
      return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.25 }));
    }
  },
  s2_ttcc_beep: {
    // Quẹt vân tay: ngón tay chạm mặt kính, bíp Đô 7 (bản 2 bíp đôi "đã ghi nhận").
    variants: 2,
    make(r, v) {
      const b = buffer(0.35);
      noise(b, 0, 0.012, ad(0.0005, 0.003), r, { gain: 0.3, filter: { type: 'bp', f: 3000, q: 1.5 } });
      beep(b, 0.03, 2093, 0.08, 1);
      if (v) beep(b, 0.14, 2637, 0.07, 0.9);
      filter(b, { type: 'lp', f: 6000 });
      return finish(b, { fade: 0.01 });
    }
  },
  s2_ttcc_late: {
    // Chấm Đi Muộn: còi lỗi ba tiếng đi xuống kèm ù rè, máy in phiếu phạt rè rè.
    make(r) {
      const b = buffer(0.9);
      ([[988, 0], [784, 0.16], [587, 0.32]] as const).forEach(([f, t]) => beep(b, t, f, 0.12, 1));
      osc(b, 0.32, 0.3, 147, ahr(0.005, 0.22, 0.05), { wave: 'saw', gain: 0.12 });
      noise(b, 0.55, 0.25, ahr(0.01, 0.2, 0.04), r, { gain: 0.2, filter: { type: 'bp', f: 1500, q: 3 } });
      filter(b, { type: 'lp', f: 5000 });
      return finish(reverb(b, { mix: 0.08, size: 0.2, tail: 0.15 }));
    }
  },
  s2_tbcn_pop: {
    // Thông Báo Cập Nhật lao vào: hộp thoại bật "bụp" như bong bóng, lò xo rung, một nốt chuông.
    variants: 2,
    make(r, v) {
      const b = buffer(0.5);
      osc(b, 0, 0.07, glide(280, 950, 0.05), ad(0.003, 0.03), { gain: 0.6 });
      thump(b, 0, { f0: 260, f1: 140, sweep: 0.01, decay: 0.03, gain: 0.4 });
      osc(b, 0.04, 0.25, t => 330 * (1 + 0.08 * Math.sin(2 * Math.PI * 18 * t) * Math.exp(-t / 0.08)), ad(0.004, 0.07), { wave: 'tri', gain: 0.2 });
      bell(b, 0.07, midiHz(v ? 88 : 86), 0.2, 0.12);
      noise(b, 0, 0.01, ad(0.0003, 0.002), r, { gain: 0.2, filter: { type: 'hp', f: 3000 } });
      return finish(reverb(b, { mix: 0.12, size: 0.25, tail: 0.15 }));
    }
  },
  s2_nien_roar: {
    // Niên Thú gầm đầu năm: gầm trầm vang (cổ họng rung, formant ô a), đất thịch, hơi phả, chập chõa xa.
    make(r) {
      const b = buffer(2.0);
      mixInto(b, roarBuf(1.3, r, 0.82), 0.02, 1);
      thump(b, 0, { f0: 100, f1: 38, sweep: 0.05, decay: 0.2, gain: 0.7 });
      noise(b, 0.9, 0.8, ad(0.05, 0.25), r, { gain: 0.25, color: 'pink', filter: { type: 'bp', f: 900, q: 0.7 } });
      chap(b, 0.05, r, 0.35, 0.3);
      return finish(reverb(b, { mix: 0.3, size: 0.65, tail: 0.6 }));
    }
  },
  s2_nien_drum: {
    // Trống lân "tùng tùng cắc, tùng cắc tùng tùng, xèng": trống cái, phách và chập chõa đáp, nhịp chót trống và chập cùng lúc.
    make(r) {
      const b = buffer(2.0);
      const T: [number, 'T' | 'c' | 'C'][] = [[0, 'T'], [0.16, 'T'], [0.32, 'c'], [0.48, 'T'], [0.64, 'c'], [0.8, 'T'], [0.96, 'T'], [1.12, 'C']];
      for (const [t, k] of T) {
        if (k === 'T') taiko(b, t, r, 0.85, 110);
        else if (k === 'c') { phach(b, t, r, 0.9, 1400); chap(b, t, r, 0.45, 0.12); }
        else { taiko(b, t, r, 1.15, 95); chap(b, t, r, 0.8, 0.3); }
      }
      drive(b, 1.3);
      return finish(reverb(b, { mix: 0.22, size: 0.5, tail: 0.45 }));
    }
  },
  s2_ogtn_bells: {
    // Chuông giả: lục lạc lắc theo nhịp, ba nốt chuông lệch tông (thấp hơn 40 tới 70 cent, nốt sau lệch hơn).
    variants: 2,
    make(r, v) {
      const b = buffer(1.0);
      for (let k = 0; k < 6; k++) jingle(b, k * 0.09 + (k % 2) * 0.015, r, 0.9 - k * 0.06);
      const mel = v ? [79, 76, 72] : [76, 79, 74];
      mel.forEach((m, k) => bell(b, 0.05 + k * 0.17, midiHz(m - 0.4 - k * 0.15), 0.35, 0.12));
      return finish(reverb(b, { mix: 0.18, size: 0.4, tail: 0.3 }));
    }
  },
  s2_ogtn_hoho: {
    // "Hô hô hô" giọng trầm hàng nhái, mỗi tiếng lạc một kiểu (gốc, phô xuống, phô lên), lục lạc lắc kèm, chuông lệch.
    make(r) {
      const b = buffer(1.6);
      ([[0, 1.0], [0.26, 0.93], [0.52, 1.07]] as const).forEach(([t, p]) => {
        noise(b, t, 0.05, ad(0.005, 0.02), r, { gain: 0.15, color: 'pink', filter: { type: 'bp', f: 1200, q: 0.8 } });
        syllable(b, t + 0.02, 0.22, glide(118 * p, 102 * p, 0.22), 470, 820, r, 1, 0.3);
      });
      for (let k = 0; k < 5; k++) jingle(b, 0.05 + k * 0.17, r, 0.5);
      bell(b, 0.85, midiHz(71.6), 0.4, 0.1);
      return finish(reverb(b, { mix: 0.2, size: 0.45, tail: 0.35 }));
    }
  },
  s2_bcn2_dl: {
    // Vá Nóng: ổ đĩa rè rè, tám nhịp tiến độ bíp cao dần, nhịp cuối "tạch".
    make(r) {
      const b = buffer(0.75);
      osc(b, 0, 0.6, 190, ahr(0.02, 0.5, 0.08), { wave: 'saw', gain: 0.06 });
      crackle(b, 0, 0.6, 140, ahr(0.01, 0.5, 0.08), r, { gain: 0.25, f: 2200, q: 1.5 });
      for (let k = 0; k < 8; k++) beep(b, 0.04 + k * 0.065, 700 * Math.pow(2, k / 8), 0.025, 0.5, 'sine');
      noise(b, 0.6, 0.02, ad(0.0005, 0.004), r, { gain: 0.4, filter: { type: 'bp', f: 3000, q: 1 } });
      return finish(b, { fade: 0.01 });
    }
  },
  s2_bcn2_notify: {
    // Chuông thông báo "ting tong" (Si 5 xuống Sol thăng 5), bong bóng bật, khánh mỏng ngân.
    make() {
      const b = buffer(1.1);
      osc(b, 0, 0.06, glide(300, 900, 0.05), ad(0.003, 0.025), { gain: 0.35 });
      bell(b, 0.03, midiHz(83), 0.45, 0.3);
      bell(b, 0.2, midiHz(80), 0.6, 0.3);
      partials(b, 0.2, [[midiHz(92), 1, 0.2]], { gain: 0.04 });
      return finish(reverb(b, { mix: 0.25, size: 0.45, tail: 0.4 }));
    }
  },
  s2_bcn2_p0: {
    // Pha 0 "Đang Tải 99%": ù trầm dâng, quạt máy quay lên, thanh tải bíp đi lên rồi kẹt (ba bíp cùng nốt), chiêng cổng trời xa.
    make(r) {
      const b = buffer(2.3);
      osc(b, 0, 1.6, glide(55, 110, 1.2), ahr(0.3, 1.2, 0.3), { wave: 'saw', gain: 0.18 });
      filter(b, { type: 'lp', f: glide(200, 1400, 1.2), q: 2 });
      whoosh(b, 0, { dur: 1.2, f0: 300, f1: 2400, q: 1.5, gain: 0.25, peak: 0.9 }, r);
      [0, 2, 4, 7, 9, 12].forEach((s, k) => beep(b, 0.3 + k * 0.12, 880 * Math.pow(2, s / 12), 0.05, 0.6, 'sine'));
      [0, 0.22, 0.44].forEach(t => beep(b, 1.1 + t, 1976, 0.06, 0.7));
      gong(b, 1.0, 1.1, 0.6, 0.35);
      return finish(reverb(b, { mix: 0.28, size: 0.6, tail: 0.5 }));
    }
  },
  s2_bcn2_p1: {
    // Pha 1 "Cân Bằng Lại": ba bíp cài bản vá, "uỳnh" giảm sức mạnh (saw trượt xuống, lọc khép), trống nặng, cán cân sắt nghiêng "cạch cạch".
    make(r) {
      const b = buffer(2.2);
      [0, 0.08, 0.16].forEach((t, k) => beep(b, t, 1318 * Math.pow(2, (k * 4) / 12), 0.05, 0.6, 'sine'));
      const w = buffer(1.3);
      osc(w, 0, 1.2, glide(700, 110, 1.0), ahr(0.02, 0.9, 0.3), { wave: 'saw', gain: 0.35 });
      filter(w, { type: 'lp', f: glide(3200, 300, 1.0), q: 4 });
      mixInto(b, w, 0.3, 1);
      taiko(b, 0.3, r, 0.8, 90);
      anvil(b, 0.95, 380, r, 0.6);
      anvil(b, 1.05, 300, r, 0.45);
      gong(b, 0.3, 0.8, 0.8, 0.3);
      drive(b, 1.3);
      return finish(reverb(b, { mix: 0.28, size: 0.6, tail: 0.6 }));
    }
  },
  s2_bcn2_p2: {
    // Pha 2 "Sự Kiện Giới Hạn": trống dồn, kèn đồng ba nốt Rê trưởng đi lên, chập chõa, mưa xu, đồng hồ đếm giờ tích tắc gấp.
    make(r) {
      const b = buffer(2.4);
      taiko(b, 0, r, 0.7, 110); taiko(b, 0.1, r, 0.8, 105); taiko(b, 0.2, r, 1, 95);
      const br = buffer(1.5);
      ([[62, 0, 0.14], [66, 0.15, 0.14], [69, 0.3, 0.7]] as const).forEach(([m, t, d]) => { brass(br, t, m, d, 0.6, 3200); brass(br, t, m + 12, d, 0.25, 3200); });
      mixInto(b, br, 0.2, 0.9);
      chap(b, 0.2, r, 0.4, 0.25);
      coins(b, 0.55, 14, 0.7, r, 0.07);
      for (let k = 0; k < 10; k++) wood(b, 1.0 + k * 0.1, r, 0.35, k % 2 ? 1500 : 1250);
      return finish(reverb(b, { mix: 0.25, size: 0.55, tail: 0.5 }));
    }
  },
  s2_bcn2_p3: {
    // Pha 3 "Hoàn Tác": vồng lên rồi cắt như âm phát ngược, băng tua líu ríu đi xuống, nện trầm, chiêng, hai bíp lỗi.
    make(r) {
      const b = buffer(2.2);
      noise(b, 0, 0.7, t => Math.pow(Math.min(1, t / 0.7), 3), r, { gain: 0.7, color: 'pink', filter: { type: 'bp', f: glide(500, 3000, 0.7), q: 1.2 } });
      osc(b, 0, 0.7, glide(180, 900, 0.7), t => Math.pow(Math.min(1, t / 0.7), 2.5), { wave: 'saw', gain: 0.12 });
      for (let k = 0; k < 6; k++) osc(b, 0.72 + k * 0.07, 0.08, glide(2600 - k * 250, 900 - k * 80, 0.07), ad(0.004, 0.03), { wave: 'tri', gain: 0.18 });
      thump(b, 0.7, { f0: 120, f1: 40, sweep: 0.04, decay: 0.2, gain: 0.9 });
      gong(b, 0.7, 0.7, 0.7, 0.3);
      beep(b, 1.2, 466, 0.12, 0.9);
      beep(b, 1.36, 466, 0.2, 0.9);
      return finish(reverb(b, { mix: 0.25, size: 0.6, tail: 0.5 }));
    }
  },

  // Lễ Ông Táo và stunt Gỡ Quảng Cáo (audio/season2.ts ongTaoSfx, adStuntSfx)
  s2_ot_open: {
    // Mở lễ: nước sông chảy, giọt nước, cá chép quẫy hai cái, khánh hai nốt, đàn tranh rải Rê La Rê Fa thăng.
    make(r) {
      const b = buffer(2.2);
      const env = ahr(0.3, 1.1, 0.4);
      noise(b, 0, 1.6, t => env(t) * (0.75 + 0.25 * Math.sin(2 * Math.PI * 3.1 * t)), r, { gain: 0.35, color: 'pink', filter: [{ type: 'bp', f: 900, q: 0.6 }, { type: 'lp', f: 2600 }] });
      drops(b, 0.1, 1.2, 9, r, 0.08);
      splash(b, 0.25, r, 0.35);
      splash(b, 0.55, r, 0.25);
      bell(b, 0.7, midiHz(74), 0.7, 0.18);
      bell(b, 0.88, midiHz(81), 0.8, 0.16);
      [62, 69, 74, 78].forEach((m, k) => pluck(b, 1.0 + k * 0.1, midiHz(m), 1.1, r, { bright: 0.55, decay: 0.996, gain: 0.35 }));
      filter(b, { type: 'lp', f: 7500 });
      return finish(reverb(b, { mix: 0.3, size: 0.6, tail: 0.6 }));
    }
  },
  s2_ot_coin: {
    // Nhận Xu Cá Chép: ba đồng xu rơi, giọt nước nhỏ, chuông.
    variants: 2,
    make(r, v) {
      const b = buffer(0.7);
      coin(b, 0, 2400 * jit(v, 0.05), r, 1);
      coin(b, 0.07, 3000 * jit(v, 0.05), r, 0.8);
      coin(b, 0.13, 2700, r, 0.6);
      drops(b, 0.15, 0.2, 3, r, 0.15);
      bell(b, 0.12, midiHz(v ? 88 : 86), 0.25, 0.08);
      return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.2 }));
    }
  },
  s2_ot_page: {
    // Đủ một trang báo cáo: lật hai trang, đóng mộc, khánh hai nốt.
    make(r) {
      const b = buffer(1.2);
      pageFlip(b, 0, r, 1);
      pageFlip(b, 0.1, r, 0.8);
      thump(b, 0.3, { f0: 170, f1: 80, sweep: 0.012, decay: 0.05, gain: 0.7, click: 0.3 }, r);
      wood(b, 0.3, r, 0.5, 400);
      bell(b, 0.4, midiHz(81), 0.6, 0.18);
      bell(b, 0.52, midiHz(86), 0.7, 0.14);
      return finish(reverb(b, { mix: 0.22, size: 0.45, tail: 0.4 }));
    }
  },
  s2_ot_send: {
    // Tiễn Táo về trời: cá chép vọt khỏi mặt nước, gió đưa lên cao, trống mềm, chiêng nhỏ, chuông rải đi lên, đàn tranh rải.
    make(r) {
      const b = buffer(3.0);
      splash(b, 0, r, 0.8);
      whoosh(b, 0.15, { dur: 1.4, f0: 400, f1: 4200, q: 1.1, gain: 0.5, peak: 0.6 }, r);
      taiko(b, 0.5, r, 0.6, 100);
      gong(b, 0.5, 1.2, 0.7, 0.4);
      [74, 78, 81, 86, 90, 93, 98].forEach((m, k) => chime(b, 0.65 + k * 0.1, midiHz(m), 0.6, 0.1));
      [62, 69, 74, 78, 81].forEach((m, k) => pluck(b, 0.7 + k * 0.12, midiHz(m), 1.4, r, { bright: 0.55, decay: 0.997, gain: 0.35 }));
      filter(b, { type: 'lp', f: 7500 });
      return finish(reverb(b, { mix: 0.32, size: 0.7, tail: 0.8 }));
    }
  },
  s2_ad_popup: {
    // Hộp thoại Thông Báo Cập Nhật nhảy ra: vụt ngắn đi lên, "bụp", lò xo rung, chuông thông báo ba nốt kiểu quảng cáo.
    make(r) {
      const b = buffer(0.9);
      whoosh(b, 0, { dur: 0.12, f0: 800, f1: 3200, q: 1, gain: 0.35, peak: 0.7 }, r);
      osc(b, 0.1, 0.07, glide(260, 900, 0.05), ad(0.003, 0.03), { gain: 0.6 });
      osc(b, 0.12, 0.35, t => 220 * (1 + 0.1 * Math.sin(2 * Math.PI * 14 * t) * Math.exp(-t / 0.12)), ad(0.004, 0.1), { wave: 'tri', gain: 0.25 });
      [84, 88, 91].forEach((m, k) => bell(b, 0.16 + k * 0.08, midiHz(m), 0.25, 0.1));
      return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.25 }));
    }
  },
  s2_ad_later: {
    // Bấm "Để sau": tách nút, hộp thoại thu lại (vụt đi xuống, "pụp"), một viên kim cương rơi "ting".
    make(r) {
      const b = buffer(0.7);
      noise(b, 0, 0.01, ad(0.0003, 0.002), r, { gain: 0.5, filter: { type: 'bp', f: 3000, q: 1.2 } });
      whoosh(b, 0.02, { dur: 0.14, f0: 3000, f1: 700, q: 1, gain: 0.3, peak: 0.4 }, r);
      osc(b, 0.15, 0.06, glide(800, 250, 0.05), ad(0.002, 0.025), { gain: 0.45 });
      partials(b, 0.24, [[3520, 1, 0.12], [5280, 0.5, 0.08], [7040, 0.25, 0.05]], { gain: 0.1 });
      bell(b, 0.24, midiHz(93), 0.3, 0.1);
      return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.2 }));
    }
  },
  s2_ad_tear: {
    // Gỡ một biển quảng cáo: ván gỗ kẽo kẹt bị bẩy, hai đinh bật "tinh", ván rắc, gió rơi, đập đất "bộp", bụi.
    variants: 2,
    make(r, v) {
      const b = buffer(1.3);
      creak(b, 0, 0.35, v ? 260 : 220, r, 0.8);
      partials(b, 0.33, [[2900, 1, 0.06], [4350, 0.5, 0.04]], { gain: 0.12 });
      partials(b, 0.42, [[3300, 1, 0.05], [4950, 0.5, 0.03]], { gain: 0.1 });
      crackle(b, 0.4, 0.12, 400, ad(0.005, 0.04), r, { gain: 0.5, f: 1800, q: 0.9 });
      whoosh(b, 0.45, { dur: 0.25, f0: 1800, f1: 600, q: 0.8, gain: 0.3, peak: 0.5 }, r);
      thump(b, 0.68, { f0: 140, f1: 60, sweep: 0.02, decay: 0.07, gain: 0.9, click: 0.2 }, r);
      wood(b, 0.68, r, 0.8, 300);
      noise(b, 0.7, 0.4, ad(0.01, 0.12), r, { gain: 0.15, color: 'pink', filter: { type: 'lp', f: 1500 } });
      return finish(reverb(b, { mix: 0.15, size: 0.35, tail: 0.25 }));
    }
  },
  s2_ad_clear: {
    // Cả máy chủ gỡ xong: bốn biển đổ dồn, trống chầu đôi, chiêng, kèn bầu Rê La Rê, chuông rải đi lên. App về bình thường.
    make(r) {
      const b = buffer(3.0);
      [0, 0.12, 0.22, 0.3].forEach((t, k) => { thump(b, t, { f0: 150 - k * 10, f1: 60, sweep: 0.02, decay: 0.06, gain: 0.7 }); wood(b, t, r, 0.6, 320 + k * 30); });
      crackle(b, 0, 0.4, 300, ad(0.01, 0.15), r, { gain: 0.35, f: 1600 });
      taiko(b, 0.6, r, 0.9, 100);
      taiko(b, 0.75, r, 1, 90);
      gong(b, 0.75, 1, 1, 0.45);
      kenbau(b, 0.8, 74, 0.2, r, 0.35);
      kenbau(b, 1.02, 81, 0.2, r, 0.35);
      kenbau(b, 1.24, 86, 0.55, r, 0.4);
      [74, 78, 81, 86, 90, 93].forEach((m, k) => chime(b, 1.3 + k * 0.09, midiHz(m), 0.6, 0.08));
      return finish(reverb(b, { mix: 0.28, size: 0.65, tail: 0.7 }));
    }
  },

  // Nhạc cụ
  inst_kick: {
    make(r) {
      const b = buffer(0.5);
      thump(b, 0, { f0: 150, f1: 46, sweep: 0.032, decay: 0.22, gain: 1, click: 0.5 }, r);
      drive(b, 1.4);
      return finish(b);
    }
  },
  inst_taiko: {
    make(r) {
      const b = buffer(0.9);
      taiko(b, 0, r, 1, 92);
      drive(b, 1.3);
      return finish(reverb(b, { mix: 0.15, size: 0.5, tail: 0.4 }));
    }
  },
  inst_snare: {
    make(r) {
      const b = buffer(0.35);
      osc(b, 0, 0.2, glide(200, 180, 0.05), ad(0.001, 0.05), { gain: 0.5 });
      noise(b, 0, 0.3, ad(0.001, 0.09), r, { gain: 0.9, filter: { type: 'bp', f: 2600, q: 0.6 } });
      noise(b, 0, 0.2, ad(0.001, 0.04), r, { gain: 0.3, filter: { type: 'hp', f: 6000 } });
      return finish(reverb(b, { mix: 0.15, size: 0.3, tail: 0.2 }));
    }
  },
  inst_clap: {
    make(r) {
      const b = buffer(0.4);
      for (const at of [0, 0.011, 0.022]) noise(b, at, 0.012, ad(0.0005, 0.004), r, { gain: 0.9, filter: { type: 'bp', f: 1400, q: 1.1 } });
      noise(b, 0.03, 0.3, ad(0.001, 0.07), r, { gain: 0.7, filter: { type: 'bp', f: 1300, q: 0.9 } });
      return finish(reverb(b, { mix: 0.2, size: 0.4, tail: 0.25 }));
    }
  },
  inst_hat: {
    make(r) {
      const b = buffer(0.08);
      noise(b, 0, 0.08, ad(0.0005, 0.018), r, { gain: 1, filter: [{ type: 'hp', f: 7500 }, { type: 'peak', f: 10000, q: 1, db: 4 }] });
      return finish(b, { fade: 0.005 });
    }
  },
  inst_ohat: {
    make(r) {
      const b = buffer(0.4);
      noise(b, 0, 0.4, ad(0.001, 0.12), r, { gain: 1, filter: [{ type: 'hp', f: 7000 }, { type: 'peak', f: 9500, q: 1, db: 4 }] });
      return finish(b);
    }
  },
  inst_wood: {
    make(r) {
      const b = buffer(0.25);
      partials(b, 0, [[880, 1, 0.045], [1990, 0.35, 0.02]], { gain: 0.8 });
      noise(b, 0, 0.03, ad(0.0005, 0.01), r, { gain: 0.5, filter: { type: 'bp', f: 900, q: 8 } });
      return finish(b, { fade: 0.01 });
    }
  },
  inst_bass: {
    // 808 gốc Rê 2 (D2). Méo nhẹ để có họa âm, loa điện thoại không phát được tần số gốc 73 Hz.
    make() {
      const b = buffer(1.4);
      const f = midiHz(38);
      osc(b, 0, 1.4, x => f * (1 + 0.25 * Math.exp(-x / 0.03)), ad(0.004, 0.55), { gain: 1 });
      osc(b, 0, 1.4, f * 2, ad(0.004, 0.3), { gain: 0.15 });
      drive(b, 2);
      return finish(b, { fade: 0.05 });
    }
  },
  inst_pluck_lo: {
    make(r) {
      const b = buffer(1.8);
      pluck(b, 0, midiHz(57), 1.8, r, { bright: 0.65, decay: 0.9965 });
      noise(b, 0, 0.01, ad(0.0005, 0.002), r, { gain: 0.3, filter: { type: 'bp', f: 3000, q: 1 } });
      filter(b, { type: 'peak', f: 320, q: 1.2, db: 3 });
      return finish(b, { fade: 0.1 });
    }
  },
  inst_pluck_hi: {
    make(r) {
      const b = buffer(1.4);
      pluck(b, 0, midiHz(69), 1.4, r, { bright: 0.6, decay: 0.995 });
      noise(b, 0, 0.01, ad(0.0005, 0.002), r, { gain: 0.25, filter: { type: 'bp', f: 4000, q: 1 } });
      return finish(b, { fade: 0.1 });
    }
  },
  inst_flute: {
    // Sáo gốc Mi 5 (E5, xem FLUTE_BASE trong music.ts): sine cộng họa âm 2, 3, tiếng hơi và rung vào sau.
    make(r) {
      const d = 2.4, b = buffer(d);
      const f = midiHz(76), env = ahr(0.07, 2.0, 0.35);
      const vib = { rate: 5.2, depth: 0.007, delay: 0.25 };
      osc(b, 0, d, f, env, { gain: 0.8, vib });
      osc(b, 0, d, f * 2, env, { gain: 0.16, vib });
      osc(b, 0, d, f * 3, env, { gain: 0.05, vib });
      noise(b, 0, d, env, r, { gain: 0.05, filter: { type: 'bp', f: f * 2, q: 1.5 } });
      noise(b, 0, 0.06, ad(0.005, 0.02), r, { gain: 0.15, filter: { type: 'bp', f: f * 3, q: 2 } });
      return finish(b, { fade: 0.05 });
    }
  },
  inst_pad: {
    // Nền đệm gốc La 3 (A3): ba saw lệch vài cent qua lọc thấp, lên chậm.
    make() {
      const b = buffer(3.0);
      const f = midiHz(57), env = ahr(0.35, 2.3, 0.6);
      for (const c of [-8, 0, 8]) osc(b, 0, 3.0, f * Math.pow(2, c / 1200), env, { wave: 'saw', gain: 0.3 });
      filter(b, { type: 'lp', f: 1100, q: 0.8 });
      return finish(b, { fade: 0.1 });
    }
  },
  inst_gong: {
    make(r) {
      const b = buffer(2.5);
      partials(b, 0, GONG.map(([f, a, t]) => [f * 0.8, a, t * 1.8] as const), { attack: 0.01 });
      noise(b, 0, 1.5, ad(0.005, 0.4), r, { gain: 0.06, filter: { type: 'hp', f: 3000 } });
      return finish(b, { fade: 0.2 });
    }
  },
  inst_chime: {
    // Chuông gió gốc Rê 6 (D6, khớp BASE trong music.ts): ống kim loại mảnh, hai họa âm gốc lệch nhau tạo tiếng vê, ngân dài.
    make(r) {
      const b = buffer(2.6);
      const f = midiHz(86);
      partials(b, 0, [[f, 1, 0.9], [f * 1.004, 0.5, 0.75], [f * 2.76, 0.2, 0.3], [f * 5.4, 0.07, 0.12]], { gain: 0.6, attack: 0.001 });
      noise(b, 0, 0.006, ad(0.0002, 0.0015), r, { gain: 0.2, filter: { type: 'hp', f: 5000 } });
      return finish(b, { fade: 0.2 });
    }
  },
  inst_drone: {
    // Nền ngân gốc Rê 3 (D3): hai sine lệch vài cent, họa âm 2 rung rất chậm, lên xuống như hơi thở. Không saw, không lọc quét.
    make() {
      const d = 7, b = buffer(d);
      const f = midiHz(50), env = ahr(0.9, 5.2, 0.9);
      for (const c of [-5, 5]) osc(b, 0, d, f * Math.pow(2, c / 1200), env, { gain: 0.4 });
      osc(b, 0, d, f * 2, env, { gain: 0.16, vib: { rate: 0.3, depth: 0.002 } });
      osc(b, 0, d, f * 3, env, { gain: 0.04 });
      filter(b, { type: 'lp', f: 900, q: 0.6 });
      return finish(b, { fade: 0.3 });
    }
  },
  inst_sao: {
    // Sáo trúc gốc Rê 5 (D5): vào chậm có luyến lên từ dưới, nhiều tiếng hơi hơn inst_flute, rung vào muộn.
    make(r) {
      const d = 3.6, b = buffer(d);
      const f = midiHz(74), env = ahr(0.12, 3.0, 0.45);
      const bend = (t: number) => f * (1 - 0.03 * Math.exp(-t / 0.06));
      const vib = { rate: 4.8, depth: 0.009, delay: 0.5 };
      osc(b, 0, d, bend, env, { gain: 0.75, vib });
      osc(b, 0, d, t => bend(t) * 2, env, { gain: 0.12, vib });
      osc(b, 0, d, t => bend(t) * 3, env, { gain: 0.035, vib });
      noise(b, 0, d, env, r, { gain: 0.09, color: 'pink', filter: { type: 'bp', f: f * 2, q: 1.2 } });
      noise(b, 0, 0.1, ad(0.01, 0.03), r, { gain: 0.14, filter: { type: 'bp', f: f * 3, q: 1.5 } });
      return finish(b, { fade: 0.06 });
    }
  },
  inst_wind: {
    // Gió núi lặp suốt bài màn Nhà, màn chào (thay tiếng rè đĩa than): nhiễu hồng dải trầm, to nhỏ theo chu kỳ khớp độ dài để lặp không lộ mối.
    make(r) {
      const d = 6, b = buffer(d);
      const amp = (t: number) => 0.55 + 0.3 * Math.sin((2 * Math.PI * t) / d) + 0.15 * Math.sin((6 * Math.PI * t) / d + 1);
      noise(b, 0, d, amp, r, { gain: 1, color: 'pink', filter: [{ type: 'bp', f: 520, q: 0.5 }, { type: 'lp', f: 1600, q: 0.7 }] });
      return finish(b, { fade: 0.002, trimDb: -120 });
    }
  },
  inst_chap: {
    // Chập chõa cho nhạc trận Mùa 2 "Tất Niên Lăng Tiêu": tiếng "xèng" sáng của hai đĩa đồng, ngân vừa.
    make(r) {
      const b = buffer(0.9);
      chap(b, 0, r, 1, 0.2);
      return finish(b, { fade: 0.05 });
    }
  },
  inst_kenbau: {
    // Kèn bầu gốc Rê 5 (D5, khớp BASE trong music.ts), ngân 2 giây để nốt giữ dài vẫn đủ mẫu sau khi đổi cao độ.
    make(r) {
      const b = buffer(2.4);
      kenbau(b, 0, 74, 2.0, r, 1);
      return finish(b, { fade: 0.08 });
    }
  },
  inst_crackle: {
    // Tiếng rè đĩa than lặp lại cho nhạc lo-fi.
    make(r) {
      const b = buffer(1.5);
      crackle(b, 0, 1.5, 28, () => 1, r, { gain: 1, f: 3500, q: 0.6 });
      noise(b, 0, 1.5, () => 1, r, { gain: 0.012, filter: { type: 'hp', f: 3000 } });
      return finish(b, { fade: 0.002, trimDb: -120 });
    }
  }
};
