// Chuyển động mượt của con rối. Ba phần, đều nằm ở máy nên mọi rig và mọi animation cùng hưởng:
//  - smooth: nội suy spline liên tục qua các khóa (smoothAnims dưới đây tính sẵn tiếp tuyến, Puppet.sample dùng).
//  - spring: lò xo quán tính cho đầu, thân, tay buông, chân, vũ khí (Puppet.springRot).
//  - smear: vệt nhòe của vũ khí khi vung, quay nhanh (Puppet.applySmear).
//  - warp: lưới biến dạng của mảnh (warp.ts): cổ tay xoay theo vũ khí, gối gập, tóc và vạt áo đung đưa. Đọc lúc dựng con rối.
//  - drive: truyền lực và theo đà (luật "body drive" và "follow-through" của NANORig Studio): thân, hông vào đòn
//    trước rồi mới tới tay và vũ khí; qua mốc chạm tay và vũ khí còn đi tiếp theo đà rồi lắng lại (driveKeys, carry dưới đây),
//    mũi vũ khí không cắm xuyên xuống dưới chân (Puppet.guardGround).
//  - cover: miếng che vai, giáp vai không bị bắp tay che khi kênh front nhấc tay lên trên thân (Puppet.initCover).
// Tắt để so với cách cũ bằng URL: ?motion=0 tắt cả ba, ?smooth=0, ?spring=0, ?smear=0 tắt từng phần. Trang soát dạng lưới
// (anims.html mode=grid) tự tắt spring và smear vì mỗi ô nhảy thẳng tới một thời điểm.
import type { AnimDef, BoneName, Channel, Key } from './types';

const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
const on = (name: string) => !q || (q.get('motion') !== '0' && q.get(name) !== '0');

export const motionFlags = { smooth: on('smooth'), spring: on('spring'), smear: on('smear'), warp: on('warp'), cover: on('cover'), faces: on('faces'), flow: on('flow'), hips: on('hips'), drive: on('drive') };

/** Kênh được nội suy spline. front, behind là công tắc; bend đổi khóa đầu cuối theo từng tướng (sampleRest) nên giữ cách cũ. */
const SMOOTH_CHANNELS: readonly Channel[] = ['rot', 'x', 'y', 'sx', 'sy', 'aim', 'slide', 'spin', 'knee'];

const isSmooth = (k: Key) => k.ease === undefined || k.ease === 'inOut';

/** Vận tốc ở cuối một đoạn có ease khai rõ (d là độ dốc trung bình của đoạn). */
function endVel(k: Key, d: number) { return k.ease === 'in' ? 2 * d : k.ease === 'linear' ? d : 0; }
/** Vận tốc ở đầu một đoạn có ease khai rõ. */
function startVel(k: Key, d: number) { return k.ease === 'out' ? 2 * d : k.ease === 'linear' ? d : 0; }

/** Tiếp tuyến chung của hai đoạn mượt kề nhau (PCHIP): đổi chiều hoặc đứng yên thì 0, không thì trung bình điều hòa có trọng số. */
function pchip(d0: number, h0: number, d1: number, h1: number) {
  if (d0 * d1 <= 0) return 0;
  const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
  return (w0 + w1) / (w0 / d0 + w1 / d1);
}

/** Kẹp tiếp tuyến cho đoạn có độ dốc d: cùng chiều với d và không quá 3 lần, nên đường cong không vọt quá hai khóa. */
function limit(m: number, d: number) {
  if (d === 0 || m * d <= 0) return 0;
  return Math.abs(m) > 3 * Math.abs(d) ? 3 * d : m;
}

/**
 * Tính tiếp tuyến cho một dãy khóa, ghi vào m0, m1 của khóa cuối mỗi đoạn mượt (đoạn có ease mặc định inOut). Đoạn khai rõ
 * in, out, linear, step giữ nguyên cách cũ, nhưng đoạn mượt kề nó nhận vận tốc của nó ở khóa chung: sau cú bổ ease 'in' vũ khí
 * còn trôi tiếp rồi mới chậm lại, thay vì đứng khựng rồi chạy lại. Giá trị tại từng khóa không đổi.
 */
export function smoothKeys(keys: Key[], loop: boolean) {
  const n = keys.length;
  if (n < 2) return;
  const h = (i: number) => keys[i]!.t - keys[i - 1]!.t;                 // đoạn i nối khóa i-1 với khóa i
  const d = (i: number) => (keys[i]!.v - keys[i - 1]!.v) / h(i);
  const ok = (i: number) => i >= 1 && i < n && h(i) > 1e-6;
  // Animation lặp có khóa đầu và cuối trùng giá trị: đoạn trước đoạn 1 là đoạn cuối, đoạn sau đoạn cuối là đoạn 1.
  const wrap = loop && Math.abs(keys[0]!.v - keys[n - 1]!.v) < 1e-6;
  for (let i = 1; i < n; i++) {
    const b = keys[i]!;
    if (!ok(i) || !isSmooth(b)) continue;
    const di = d(i), hi = h(i);
    const p = i > 1 ? i - 1 : wrap ? n - 1 : 0, nx = i < n - 1 ? i + 1 : wrap ? 1 : 0;
    let m0 = 0, m1 = 0;
    if (ok(p)) m0 = isSmooth(keys[p]!) ? pchip(d(p), h(p), di, hi) : endVel(keys[p]!, d(p));
    if (ok(nx)) m1 = isSmooth(keys[nx]!) ? pchip(di, hi, d(nx), h(nx)) : startVel(keys[nx]!, d(nx));
    b.m0 = limit(m0, di);
    b.m1 = limit(m1, di);
  }
}

/**
 * Truyền lực từ thân ra vũ khí. Đoạn ra đòn viết ease 'in' ở mọi xương: vận tốc cuối đoạn gấp đôi trung bình, nên thân, đầu
 * và vũ khí cùng nhanh nhất ở đúng một khung, người giật một cái (tới 25% chiều cao trong 1/60 giây). Người thật vặn hông, thân
 * trước, tay và vũ khí tới sau cùng. Ở đây đoạn 'in' của thân, đầu, root đổi sang đường cong nhanh nhất ở giữa đoạn và còn
 * DRIVE lần độ dốc ở cuối; tay cầm và vũ khí giữ nguyên 'in'. Giá trị tại khóa không đổi.
 */
const DRIVE: Partial<Record<BoneName, Partial<Record<Channel, number>>>> = {
  root: { x: 1, y: 1.35, rot: 1, sx: 1, sy: 1 }, torso: { rot: 0.9, x: 1, y: 1.2 }, head: { rot: 0.8, x: 1, y: 1 },
  frontLeg: { rot: 1 }, backLeg: { rot: 1 }
};

function driveKeys(keys: Key[], end: number) {
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1]!, b = keys[i]!, h = b.t - a.t;
    if (b.ease !== 'in' || h < 0.03) continue;
    const d = (b.v - a.v) / h;
    b.m0 = 0; b.m1 = end * d;
    // Đoạn mượt kế sau nhận đúng vận tốc này, không phải 2 lần độ dốc của ease 'in' cũ.
    const n = keys[i + 1];
    if (n?.m0 !== undefined) n.m0 = limit(b.m1, (n.v - b.v) / Math.max(1e-6, n.t - b.t));
  }
}

/**
 * Theo đà: qua mốc chạm (hit) và nhát phụ (beats), khóa kế sau thường giữ nguyên giá trị hoặc quay ngược, nên vũ khí đang bay
 * mấy nghìn độ mỗi giây đứng khựng trong một khung. Phần vận tốc bị mất ở khóa đó đi tiếp dưới dạng xung tắt dần
 * c * s * e^(-s / CARRY_T) (s là giây từ khóa): liền vận tốc ở mốc chạm, đi xa nhất sau CARRY_T giây rồi về đúng khóa.
 * Biên độ kẹp theo kênh: đủ thấy đà, không đủ làm sai hướng đòn.
 */
export const CARRY_T = 0.045;
const CARRY: Partial<Record<BoneName, Partial<Record<Channel, number>>>> = {
  weapon: { aim: 15, rot: 12 }, frontArm: { rot: 9 }, frontFore: { rot: 8 }, backArm: { rot: 9 }, backFore: { rot: 8 },
  torso: { rot: 3.5 }, head: { rot: 4 }, root: { x: 5 }
};

function carryKeys(keys: Key[], marks: number[], max: number) {
  for (let i = 1; i < keys.length - 1; i++) {
    const a = keys[i - 1]!, b = keys[i]!, n = keys[i + 1]!, h = b.t - a.t;
    if (h < 1e-6 || n.t - b.t < 0.04 || !marks.some(m => Math.abs(m - b.t) < 1e-3)) continue;
    const d = (b.v - a.v) / h, vin = b.m1 ?? endVel(b, d);
    const vout = n.m0 ?? startVel(n, (n.v - b.v) / (n.t - b.t));
    const lost = vin - vout;
    if (lost * vin <= 0 || Math.abs(vin) < 60) continue;
    b.c = Math.sign(lost) * Math.min(Math.abs(lost) * 0.5, max * Math.E / CARRY_T);
  }
}

/** Tính truyền lực và theo đà cho một animation (sau smoothKeys). Đòn không có mốc chạm và animation lặp thì bỏ qua. */
function driveAnim(a: AnimDef) {
  if (a.loop || a.hit === undefined || !motionFlags.drive) return;
  const marks = [a.hit, ...(a.beats ?? [])];
  for (const [bone, ch] of Object.entries(a.bones) as Array<[BoneName, Partial<Record<Channel, Key[]>>]>) {
    for (const [chan, keys] of Object.entries(ch) as Array<[Channel, Key[]]>) {
      if (driven.has(keys)) continue;
      driven.add(keys);
      const end = DRIVE[bone]?.[chan], max = CARRY[bone]?.[chan];
      // root sx đi qua số âm là lật người, root rot là lộn vòng: khóa đã viết theo quỹ đạo, giữ nguyên.
      if (end !== undefined && !(bone === 'root' && chan === 'sx' && keys.some(q => q.v < 0))) driveKeys(keys, end);
      if (max !== undefined) carryKeys(keys, marks, max);
    }
  }
}

/** Đoạn ra đòn ngắn nhất (giây thật), và phần lấy đà được phép dồn lại tối đa để nhường chỗ. */
const STRIKE_MIN = 0.1, PACE_GIVE = 0.45;

const strikeAt = new WeakMap<AnimDef, number>();

/** Mốc bắt đầu ra đòn: khóa ngay trước hit của kênh vung nhiều nhất. */
function strikeStart(a: AnimDef): number {
  let s = strikeAt.get(a);
  if (s !== undefined) return s;
  s = 0;
  let most = 0;
  for (const [bone, chan] of [['weapon', 'aim'], ['frontArm', 'rot'], ['backArm', 'rot'], ['frontLeg', 'rot'], ['backLeg', 'rot'], ['torso', 'rot']] as const) {
    const keys = a.bones[bone]?.[chan];
    if (!keys) continue;
    const i = keys.findIndex(q => Math.abs(q.t - a.hit!) < 1e-3);
    if (i < 1) continue;
    const sweep = Math.abs(keys[i]!.v - keys[i - 1]!.v);
    if (sweep > most) { most = sweep; s = keys[i - 1]!.t; }
  }
  strikeAt.set(a, s);
  return s;
}

/**
 * Nhịp trước mốc chạm. Sim cho đà cast ngắn hơn khóa viết tay, nên nhiều nhát chỉ còn 2, 3 khung để vung: mắt thấy vũ khí nhảy
 * cóc. Lấy đà chạy nhanh hơn, ra đòn chậm lại cho đủ STRIKE_MIN giây; tổng thời gian tới mốc chạm giữ nguyên.
 * Trả mốc chuyển nhịp và hai tốc độ (giây animation trên giây thật).
 */
export function paceOf(a: AnimDef, speed: number): { at: number; before: number; after: number } {
  const flat = { at: 0, before: speed, after: speed };
  if (a.hit === undefined || a.loop || !motionFlags.drive || !(speed > 0)) return flat;
  const s = strikeStart(a);
  if (s <= 0) return flat;
  const lead = s / speed, strike = (a.hit - s) / speed;
  const give = Math.min(STRIKE_MIN - strike, lead * PACE_GIVE);
  if (give <= 0.004) return flat;
  return { at: s, before: s / (lead - give), after: (a.hit - s) / (strike + give) };
}

/** Góc cán của cú đâm so với phương đứng: 90 là nằm ngang, trừ độ nghiêng sẵn của cán trong tay và ngóc nhẹ lên tầm ngực địch. */
const THRUST = 78;

/**
 * Cú đâm nằm ngang. Góc aim cộng thêm góc thân, mà lúc đâm thân chồm tới 12 đến 30 độ, nên khóa aim 88 viết tay thành mũi giáo cắm
 * xuống chân địch. Ở động tác có đẩy cán (slide) lúc đâm, khóa aim quanh 90 được trừ góc thân cùng thời điểm.
 */
export function levelThrusts(anims: Record<string, AnimDef>) {
  for (const a of Object.values(anims)) {
    const aim = a.bones.weapon?.aim, slide = a.bones.weapon?.slide, torso = a.bones.torso?.rot;
    if (a.loop || a.hit === undefined || !aim || !slide || !torso) continue;
    const at = (keys: Key[], t: number) => {
      const i = keys.findIndex(q => q.t >= t);
      if (i <= 0) return keys[i < 0 ? keys.length - 1 : 0]!.v;
      const p = keys[i - 1]!, b = keys[i]!;
      return p.v + (b.v - p.v) * (t - p.t) / Math.max(1e-6, b.t - p.t);
    };
    a.bones.weapon!.aim = aim.map(q => {
      if (q.v < 80 || q.v > 96 || at(slide, q.t) < 0.12) return q;
      return { ...q, v: Math.min(q.v, THRUST - Math.max(0, at(torso, q.t))) };
    });
  }
}

const done = new WeakSet<Key[]>(), driven = new WeakSet<Key[]>();

/** Tính sẵn tiếp tuyến cho mọi kênh mượt của bảng animation (gọi một lần lúc dựng ANIMS). */
export function smoothAnims(anims: Record<string, AnimDef>) {
  for (const a of Object.values(anims)) {
    const lists: Array<Key[] | undefined> = [a.grip2, a.pull];
    for (const ch of Object.values(a.bones)) for (const c of SMOOTH_CHANNELS) lists.push(ch?.[c]);
    for (const keys of lists) {
      if (!keys || done.has(keys)) continue;
      done.add(keys);
      smoothKeys(keys, a.loop);
    }
    driveAnim(a);
  }
}

/**
 * Tính lại tiếp tuyến của một animation sau khi sửa khóa lúc đang chạy (Xưởng động tác): xóa m0, m1 cũ rồi tính lại mọi kênh.
 */
export function resmoothAnim(a: AnimDef) {
  const lists: Array<Key[] | undefined> = [a.grip2, a.pull];
  for (const ch of Object.values(a.bones)) for (const c of SMOOTH_CHANNELS) lists.push(ch?.[c]);
  for (const keys of lists) {
    if (!keys) continue;
    for (const k of keys) { delete k.m0; delete k.m1; delete k.c; }
    driven.delete(keys);
    keys.sort((p, q) => p.t - q.t);
    smoothKeys(keys, a.loop);
  }
  driveAnim(a);
}

/** Giá trị trên đoạn mượt từ khóa a tới khóa b tại u (0..1): Hermite bậc ba với tiếp tuyến đã tính. */
export function hermite(a: Key, b: Key, u: number) {
  const h = b.t - a.t, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a.v + (u3 - 2 * u2 + u) * h * b.m0! + (3 * u2 - 2 * u3) * b.v + (u3 - u2) * h * b.m1!;
}
