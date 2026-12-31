// Sinh sprite tiếng hai skin Mùa 2, tự tổng hợp, không dùng mẫu ngoài. Cách làm như gen-skin-ui.cjs.
//   Chu Du Pháo Hoa Giao Thừa: pháo thăng thiên huýt rồi nổ hoa nhỏ, dàn pháo hoa nổ thành hàng, đếm ngược ba hai một rồi nổ cả trời.
//   Nhị Lang Thần Múa Lân: trống lân "tùng tùng cắc", trống dồn và đầu lân đớp, câu đối cắm xuống sân rồi nổ giấy hoa.
// Chạy: node tools/audio-skin/gen-skin-s2.cjs apps/game/public/audio/skin, rồi chép vị trí in ra vào audio/skinS2.ts.
const fs = require('fs');
const SR = 22050;
const midi = m => 440 * Math.pow(2, (m - 69) / 12);
// Ngẫu nhiên có hạt giống để sinh lại ra đúng file cũ.
let seed = 52;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const buf = d => new Float32Array(Math.ceil(d * SR));

function tone(b, t0, f, dur, g, { type = 'tri', att = 0.005, dec = dur, vib = 0, bend = 0, f1 } = {}) {
  const s0 = Math.floor(t0 * SR), n = Math.floor(dur * SR);
  let ph = 0;
  for (let i = 0; i < n && s0 + i < b.length; i++) {
    const t = i / SR;
    const base = f1 ? f * Math.pow(f1 / f, t / dur) : f * (1 + bend * t / dur);
    const ff = base * (1 + vib * Math.sin(2 * Math.PI * 6 * t));
    ph += 2 * Math.PI * ff / SR;
    let w = type === 'sin' ? Math.sin(ph) : type === 'sq' ? Math.sign(Math.sin(ph)) * 0.5 : (2 / Math.PI) * Math.asin(Math.sin(ph));
    if (type === 'bell') w = Math.sin(ph) + 0.3 * Math.sin(2 * ph) + 0.15 * Math.sin(3.01 * ph);
    const env = Math.min(1, t / att) * Math.exp(-4 * t / dec);
    b[s0 + i] += w * env * g;
  }
}

// Tiếng ồn lọc: lp thấp là trầm, hp bỏ phần trầm. shape 'hit' tắt nhanh, 'swell' phồng giữa.
function noise(b, t0, dur, g, { lp = 0.3, hp = true, shape = 'hit', dec = dur } = {}) {
  const s0 = Math.floor(t0 * SR), n = Math.floor(dur * SR);
  let y = 0, prev = 0;
  for (let i = 0; i < n && s0 + i < b.length; i++) {
    const t = i / SR;
    y += lp * ((rnd() * 2 - 1) - y);
    const v = hp ? y - prev : y;
    prev = y;
    const env = shape === 'swell' ? Math.sin(Math.PI * t / dur) : Math.min(1, t / 0.002) * Math.exp(-5 * t / dec);
    b[s0 + i] += v * env * g;
  }
}

// Lách tách: những tiếng tách ngắn rải ngẫu nhiên (tàn pháo hoa, giấy hoa).
function crackle(b, t0, dur, rate, g, bright = 0.7) {
  const count = Math.floor(dur * rate);
  for (let k = 0; k < count; k++) {
    const t = t0 + rnd() * dur;
    const fade = 1 - (t - t0) / dur;
    noise(b, t, 0.012 + rnd() * 0.02, g * (0.4 + 0.6 * rnd()) * (0.35 + 0.65 * fade), { lp: bright, dec: 0.01 });
  }
}

// Tiếng nện trầm: trống cái, pháo nổ, cọc cắm đất.
const thump = (b, t, f, g, dur = 0.35) => tone(b, t, f, dur, g, { type: 'sin', f1: f * 0.45, dec: dur * 0.6 });
// Trống lân "tùng": thân trống trầm, có da trống rền.
const tung = (b, t, g = 1) => { thump(b, t, 118, 0.9 * g, 0.42); tone(b, t, 236, 0.18, 0.18 * g, { type: 'sin', dec: 0.1 }); noise(b, t, 0.05, 0.4 * g, { lp: 0.5, dec: 0.03 }); };
// "Cắc": gõ tang trống, gỗ khô.
const cac = (b, t, g = 1) => { tone(b, t, 1350, 0.06, 0.35 * g, { type: 'sin', dec: 0.03 }); tone(b, t, 2210, 0.04, 0.18 * g, { type: 'sin', dec: 0.02 }); noise(b, t, 0.03, 0.5 * g, { lp: 0.9, dec: 0.015 }); };
// Chập chõa: ồn sáng tắt chậm cộng vài họa âm kim loại lệch.
const chap = (b, t, g = 1, dur = 0.7) => {
  noise(b, t, dur, 0.55 * g, { lp: 0.95, dec: dur * 0.7 });
  [3150, 4410, 5230].forEach((f, k) => tone(b, t, f, dur, 0.04 * g, { type: 'sin', dec: dur * (0.5 + 0.1 * k) }));
};
// Pháo hoa nổ: "bùm" trầm, chớp ồn, rồi tàn lách tách.
const burst = (b, t, g = 1, tail = 0.6) => {
  thump(b, t, 82, 0.8 * g, 0.5);
  noise(b, t, 0.22, 1.1 * g, { lp: 0.6, dec: 0.12 });
  crackle(b, t + 0.08, tail, 70, 0.55 * g, 0.85);
};
// Pháo thăng thiên: tiếng huýt đi lên.
const whistle = (b, t, dur, g = 1, from = 900, to = 2300) => {
  tone(b, t, from, dur, 0.22 * g, { type: 'sin', f1: to, att: 0.03, dec: dur * 3, vib: 0.01 });
  noise(b, t, dur, 0.25 * g, { lp: 0.4, shape: 'swell' });
};
const bell = (b, t, m, g, d = 0.6) => tone(b, t, midi(m), d, g, { type: 'bell' });

const S = {};
// Chu Du đòn thường: quả pháo bay vòng cung (huýt) rồi nổ hoa nhỏ.
{ const b = buf(0.95); whistle(b, 0, 0.34, 0.9); burst(b, 0.36, 0.55, 0.45); bell(b, 0.38, 88, 0.08, 0.3); S.cdph_basic = b; }
// Chu Du tuyệt kỹ: dàn pháo hoa nổ thành hàng trên đầu địch, mỗi quả một tiếng huýt ngắn, nổ dồn, tàn rơi.
{
  const b = buf(2.3);
  [0, 0.22, 0.44, 0.66, 0.88].forEach((t, k) => {
    whistle(b, t, 0.2, 0.55, 1100 + k * 90, 2400 + k * 120);
    burst(b, t + 0.22, 0.75 + 0.05 * k, 0.9);
    bell(b, t + 0.24, [81, 84, 86, 88, 91][k], 0.07, 0.4);
  });
  crackle(b, 1.2, 1.0, 50, 0.4, 0.9);
  S.cdph_ult = b;
}
// Chu Du Siêu Việt: đồng hồ đếm ngược ba, hai, một (tích tắc và chuông đi xuống), rồi nổ cả bầu trời.
{
  const b = buf(3.4);
  [0, 0.5, 1.0].forEach((t, k) => {
    cac(b, t, 0.7);
    bell(b, t + 0.02, [79, 76, 72][k], 0.32, 0.45);
  });
  whistle(b, 1.25, 0.28, 0.7, 700, 2600);
  thump(b, 1.55, 60, 1.1, 0.9);
  burst(b, 1.55, 1.2, 1.6);
  burst(b, 1.75, 0.8, 1.2);
  burst(b, 1.95, 0.7, 1.1);
  [72, 76, 79, 84, 88].forEach((m, k) => bell(b, 1.6 + k * 0.07, m, 0.12, 1.2));
  S.cdph_tc = b;
}
// Nhị Lang Thần đòn thường: Hao Thiên Khuyển đội đầu lân lao tới, trống "tùng tùng cắc", chập chõa nhỏ.
{ const b = buf(0.75); tung(b, 0, 0.9); tung(b, 0.15, 0.75); cac(b, 0.3, 0.9); chap(b, 0.3, 0.45, 0.4); S.nltml_basic = b; }
// Nhị Lang Thần tuyệt kỹ: trống dồn, đầu lân khổng lồ há miệng đớp ("cạp" gỗ hai hàm), chập chõa đáp.
{
  const b = buf(2.4);
  const roll = [0, 0.14, 0.28, 0.38, 0.48, 0.56, 0.64, 0.72, 0.8, 0.88];
  roll.forEach((t, k) => tung(b, t, 0.55 + 0.04 * k));
  [0.28, 0.56, 0.88].forEach(t => cac(b, t, 0.8));
  chap(b, 0.56, 0.55, 0.5);
  // Đớp: hàm gỗ đập vào nhau, thân trống nện, chập chõa lớn.
  tone(b, 1.08, 640, 0.07, 0.5, { type: 'tri', f1: 380, dec: 0.04 });
  noise(b, 1.08, 0.08, 0.9, { lp: 0.7, dec: 0.04 });
  thump(b, 1.1, 96, 1.0, 0.5);
  tung(b, 1.1, 1.0);
  chap(b, 1.1, 1.0, 1.1);
  S.nltml_ult = b;
}
// Nhị Lang Thần Siêu Việt: hai câu đối đỏ rơi cắm hai bên sân ("phập"), trống chầu, giấy hoa nổ lách tách.
{
  const b = buf(2.7);
  [0.15, 0.5].forEach(t => { noise(b, t - 0.12, 0.12, 0.35, { lp: 0.3, shape: 'swell' }); thump(b, t, 140, 0.8, 0.25); tone(b, t, 420, 0.08, 0.3, { type: 'tri', dec: 0.05 }); });
  tung(b, 0.85, 1.0); tung(b, 1.0, 0.8); cac(b, 1.12, 0.9);
  chap(b, 1.12, 1.0, 1.2);
  noise(b, 1.15, 0.25, 0.9, { lp: 0.6, dec: 0.15 });
  crackle(b, 1.2, 1.35, 90, 0.4, 0.95);
  // Giấy hoa phất: ồn mềm phồng xẹp.
  noise(b, 1.2, 1.3, 0.3, { lp: 0.25, shape: 'swell' });
  [74, 79, 81, 86].forEach((m, k) => bell(b, 1.2 + k * 0.08, m, 0.08, 0.8));
  S.nltml_tc = b;
}

const order = ['cdph_basic', 'cdph_ult', 'cdph_tc', 'nltml_basic', 'nltml_ult', 'nltml_tc'];
const gap = Math.floor(0.1 * SR);
let total = 0;
const at = {};
for (const k of order) { at[k] = +(total / SR).toFixed(3); total += S[k].length + gap; }
const out = new Float32Array(total);
let p = 0, peak = 0;
// Chuẩn hóa từng âm về cùng đỉnh, mức to nhỏ đặt bằng db trong skinS2.ts.
for (const k of order) {
  let pk = 0;
  for (const v of S[k]) pk = Math.max(pk, Math.abs(v));
  const g = 0.85 / (pk || 1);
  for (let i = 0; i < S[k].length; i++) out[p + i] = S[k][i] * g;
  p += S[k].length + gap;
}
for (const v of out) peak = Math.max(peak, Math.abs(v));
const norm = peak > 0.95 ? 0.95 / peak : 1;
const data = Buffer.alloc(44 + total * 2);
data.write('RIFF', 0); data.writeUInt32LE(36 + total * 2, 4); data.write('WAVE', 8); data.write('fmt ', 12);
data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(SR, 24); data.writeUInt32LE(SR * 2, 28);
data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(total * 2, 40);
for (let i = 0; i < total; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, out[i] * norm)) * 32767), 44 + i * 2);
fs.mkdirSync(process.argv[2], { recursive: true });
fs.writeFileSync(process.argv[2] + '/skin-s2.wav', data);
console.log(JSON.stringify(Object.fromEntries(order.map(k => [k, { at: at[k], dur: +(S[k].length / SR).toFixed(3) }]))));
