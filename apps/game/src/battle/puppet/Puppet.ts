// Runtime rối cắt ghép. Tách hai thứ như Spine: cây xương chỉ lo biến đổi (vị trí, góc, co giãn), còn ảnh các mảnh nằm
// phẳng trong một Container theo danh sách thứ tự vẽ (slot). Nhờ vậy bắp tay có thể nằm sau thân trong khi cẳng tay ở trước,
// và animation đổi được thứ tự vẽ giữa chừng (kênh front). Mọi mảnh của một tướng chung một atlas: cả con rối 1 draw call.
// update() không cấp phát: ma trận dựng sẵn, mỗi khung chỉ ghi đè số.
// Chớp trắng khi trúng đòn: mỗi mảnh có thêm một bản sao bóng trắng nằm ngay trên nó (xen kẽ trong thứ tự vẽ, nên mảnh
// sau vẫn che mảnh trước đúng như thường); bình thường ẩn, không tốn gì. Cùng blend thường nên vẫn chung batch con rối.
// Nắm vũ khí: nắm tay là ảnh phẳng, không lật được, nên vũ khí chỉ được lệch cẳng tay trong tầm bẻ cổ tay (WRIST_MAX). Đòn
// đánh khai báo hướng cán (kênh aim của weapon), runtime tự đặt cẳng tay theo góc cầm của chính tướng đó; rig twoHand thì
// tay sau được giải IK lên cán khi animation có grip2. Animation cũ cộng 150 đến 190 độ cho vũ khí làm cán xuyên ngang hoặc
// ló ngược qua nắm tay, lỗi lặp ở mọi tướng mới vì mỗi tướng một độ gập khuỷu lúc nghỉ.
// Kênh spin quay vũ khí trọn vòng quanh nắm tay (cộng sau khi kẹp cổ tay), tay kia tự nhả cán khi đang quay;
// kênh bend đặt góc khuỷu tuyệt đối (đấm thẳng tay ở mọi tướng); bóng mờ đuổi theo (Afterimage) chép tư thế từng mảnh.
// Cung (rig có bow). Dây và mũi tên vẽ bằng Graphics: tay sau giải IK móc giữa dây, kéo, buông thì dây bật về
// và rung tắt dần (tính thẳng từ thời điểm buông trong khóa nock, không giữ trạng thái), đạn bay ra từ mũi tên lúc kéo căng.
import { Container, Graphics, Matrix, Sprite } from 'pixi.js';
import type { ColorSource, Mesh, Texture } from 'pixi.js';
import { ANIMS } from './anims';
import { STAY_BONES } from './types';
import type { AnimDef, AnimName, BoneDef, BoneName, BowDef, Channel, Key, RigDef } from './types';
import { perfFlags } from '../perf';
import { CARRY_T, hermite, motionFlags, paceOf } from './motion';
import { discMesh, smoothstep, Warp } from './warp';
import { BASIC_FLOW, BREAKS, COMBO_OVERLAY, FIGHT_IDLE, FINISHERS, LEAD_FIX, OVERLAYS, RANGED_RISE, RANGED_WEAPON_FLOW, SECOND_FIST, SECOND_WEAPON, SOFT_ANIMS } from './anims/flow';
import type { Overlay, WeaponClass } from './anims/flow';

/** Trường nội bộ của Container Pixi 8 dùng để ghi thẳng ma trận cục bộ (setLocal). */
interface RawContainer { localTransform: Matrix; _onUpdate(): void; _didContainerChangeTick: number; _didLocalTransformChangeId: number }

/**
 * Đặt ma trận cục bộ của một mảnh rối. Xương đã có sẵn ma trận; setFromMatrix phải phân rã ngược ra vị
 * trí, góc, tỉ lệ, nghiêng (hai atan2, hai căn) rồi Pixi dựng lại ma trận từ chúng ở lượt render: khoảng 5% CPU trận Giữ
 * Cổng 18 đơn vị. Ở đây chép ma trận vào localTransform, báo Pixi là đã đổi và đánh dấu ma trận đã dựng để Pixi không dựng
 * lại từ position cũ. Chỉ Puppet đặt biến đổi cho mảnh (position, rotation, scale của mảnh không còn đúng, không đọc chúng).
 * Pixi đổi nội bộ (không còn các trường này) thì quay về setFromMatrix.
 */
function setLocal(c: Container, m: Matrix) {
  const r = c as unknown as RawContainer;
  if (!perfFlags.directBones || typeof r._didContainerChangeTick !== 'number' || typeof r._didLocalTransformChangeId !== 'number') {
    c.setFromMatrix(m);
    return;
  }
  r.localTransform.copyFrom(m);
  r._onUpdate();
  r._didLocalTransformChangeId = r._didContainerChangeTick;
}

interface BoneNode {
  def: BoneDef;
  parent: number;          // chỉ số xương cha trong list, -1 là gốc
  restX: number;
  restY: number;
  restRot: number;
  local: Matrix;
  world: Matrix;
  sprite: Sprite | Mesh | null;   // Mesh khi mảnh có lưới biến dạng (warp)
  flash: Sprite | Mesh | null;    // bóng trắng của mảnh, chỉ hiện khi chớp
  drawIndex: number;       // vị trí trong thứ tự vẽ lúc nghỉ
  front: boolean;
  top: boolean;            // nắm tay sau đang nắm cán: vẽ trên cả vũ khí
  stay: boolean;           // không theo kênh front của xương cha (chỏm vai frontCap luôn nằm dưới thân)
  behind: boolean;         // kênh behind của weapon: vẽ ngay dưới thân (cán gác vai đi sau vai, sau đầu)
  // Biến đổi cục bộ của khung hiện tại (để giải IK tay sau rồi dựng lại ma trận mà không cấp phát).
  x: number; y: number; rot: number; sx: number; sy: number;
  /** Mảnh phủ bám xương này (addOverlay), null là không có. */
  over: BoneOverlay[] | null;
  spring: Spring | null;
  /** Lò xo đung đưa của phần mềm trên mảnh (tóc, lông mũ, vạt áo): không cộng vào rot, chỉ uốn lưới (warp). */
  sway: Spring | null;
  /** Lưới biến dạng của mảnh (warp.ts), null là mảnh vẽ bằng Sprite thường. */
  warp: Warp | null;
  /** Kênh knee của khung hiện tại (độ gập gối thêm, chỉ chân). */
  knee: number;
}

/**
 * Lò xo quán tính của một xương (chuyển động mượt): một điểm nặng ở mút xương (lx, ly trong hệ xương) bị lò xo kéo về
 * đúng chỗ animation đặt nó. Khớp dời hay xương xoay nhanh thì mút đi sau, vọt quá rồi rung tắt dần; góc lệch (off, radian,
 * hệ cục bộ) cộng vào rot của xương, kẹp trong max. Cách làm như physics constraint của Spine 4.2 và jiggle bone của Godot.
 */
interface Spring {
  lx: number; ly: number;
  k: number; c: number;     // độ cứng (2 pi f)^2 và cản 2 zeta (2 pi f)
  max: number;
  qx: number; qy: number; vx: number; vy: number;   // mút đang mô phỏng, hệ con rối
  tx: number; ty: number;   // đích của khung trước (chia bước con cho mịn)
  off: number;
  live: boolean;
  sign: number;             // dấu định thức của khung trước: đổi dấu là người vừa lật, đặt lại
}

/** Mảnh phủ: Sprite cắt từ ảnh mảnh của xương, (ox, oy) là góc trên trái trong ảnh mảnh (pixel từ góc frame). */
interface BoneOverlay { s: Sprite; ox: number; oy: number }

const DEG = Math.PI / 180;
/** Mảnh được đưa lên trên cùng (kênh front) vẫn giữ thứ tự tương đối với nhau. */
const FRONT_Z = 1000;
/** Nắm tay sau đang nắm cán vẽ trên mọi mảnh khác, kể cả vũ khí và tay cầm. */
const TOP_Z = 2000;
/** Cổ tay bẻ tối đa: vũ khí lệch cẳng tay quá mức này thì cán xuyên ngang nắm tay. */
const WRIST_MAX = (motionFlags.warp ? 60 : 40) * DEG;
/**
 * Đòn có aim: cổ tay chỉ bẻ tới mức này, phần còn thiếu do vai xoay bù (cả cánh tay xoay, khuỷu duỗi). Nắm tay là ảnh phẳng
 * không xoay theo cán, nên bẻ cổ tay 40 độ là cán cắt chéo qua nắm tay, trông như cầm hờ. Mỗi tướng một góc cầm nên cùng
 * một đòn cần cổ tay khác nhau (ném: Trương Phi 56, Lữ Bố 94, Chu Du 102 độ); bù bằng vai thì tướng nào cán cũng thẳng trong
 * nắm tay và vẫn chĩa đúng hướng aim.
 */
// Có lưới biến dạng (warp) thì nắm đấm xoay theo cán nên cổ tay bẻ được nhiều hơn mà cán vẫn nằm dọc lỗ nắm: dáng tay theo
// khóa của đòn nhiều hơn, vai ít phải xoay bù.
const WRIST_SOFT = (motionFlags.warp ? 30 : 10) * DEG;
/** Vai bù tối đa chừng này; phần còn thiếu nữa thì cổ tay bẻ tới WRIST_MAX rồi cán không chĩa tới hết aim. */
const SHOULDER_FIX_MAX = 100 * DEG;
/** Khuỷu gập tối đa (âm là gập về trước); 0 là duỗi thẳng, không bao giờ bẻ ngược. */
const BEND_MIN = -150 * DEG;
/** Tay sau nắm cán cách tay cầm chừng này (phần của chiều cao rig), khoảng một nắm rưỡi. */
const GRIP2_SPAN = 0.17;
/** Vai sau được nhích về phía cán tối đa chừng này (phần của chiều cao rig) khi tay sau không với tới. */
const SHOULDER_REACH = 0.06;
/** Các khoảng thử thêm khi tay sau không với tới (cộng vào GRIP2_SPAN). */
const SPAN_TRY = [0, 0.04, -0.04, 0.08, 0.12];
/** Kênh bend: khuỷu gập trong khoảng này (độ). */
const BEND_LO = -160, BEND_HI = 5;
/** Tay kia nhả cán khi vũ khí lệch góc cầm quá mức này (độ) hoặc quay nhanh hơn SPIN_FAST độ trong 0,08 giây. */
const SPIN_HOLD = 25, SPIN_FAST = 8;
/**
 * Dây cung sau khi buông: lệch = lệch lúc buông x e^(-tắt x t) x cos(2 pi x tần số x t), phía bật qua thân cung chỉ còn
 * BOW_OVER (dây căng không vọt qua chỗ cầm). Sau BOW_RING giây thì đứng yên.
 */
const BOW_DECAY = 16, BOW_HZ = 10, BOW_OVER = 0.25, BOW_RING = 0.5;
/**
 * Con rối có idle riêng (setIdle, hinh-con-lai Mùa 2) chuyển animation có trộn trong chừng này giây (giây thật): idle riêng có
 * dáng nghỉ khác tư thế nghỉ của rig (giáo dựa vai), mà đòn đánh bắt đầu và kết thúc ở tư thế nghỉ, nên đổi thẳng thì giật
 * một khung. Con rối idle chung không trộn, giữ y như cũ.
 */
const IDLE_BLEND = 0.12;
/** Trộn khi chuỗi động tác (AnimDef.chain) bị cắt giữa chừng: dài hơn một chút vì tư thế dở có thể đang bay cao, vung rộng. */
const CHAIN_BLEND = 0.16;
/** Mũi tên (phần của chiều cao rig): nét thân, đầu, lông, đoạn ló quá chỗ cầm, chỗ tựa trên nắm tay cầm cung. */
const ARROW_W = 0.016, ARROW_HEAD = 0.036, ARROW_FLETCH = 0.05, ARROW_OVER = 0.075, ARROW_REST = 0.05;

/**
 * Lò xo theo xương: tần số (Hz), tỉ số cản, góc lệch tối đa (độ), chiều dài tính theo chiều cao rig (tay và vũ khí lấy chiều
 * dài thật của mảnh). Tay cầm vũ khí (frontArm, frontFore) không có lò xo: aim phải đúng ở mốc chạm. Vũ khí chỉ lệch nhẹ,
 * cổ tay vốn chỉ bẻ được ít.
 */
const SPRINGS: Partial<Record<BoneName, { f: number; z: number; max: number; len?: number }>> = {
  // Cản cao (z gần 1) là về chỗ một lần rồi đứng, không lắc qua lại. Đầu to nên lắc là thấy ngay: người dùng soát
  // thấy đầu lắc nhiều sau đòn (bản đầu z 0,4, lệch tới 14 độ), nên đầu và thân gần như không vọt; tay buông, vũ khí vọt nhẹ.
  torso: { f: 4.5, z: 0.9, max: 4, len: 0.3 },
  head: { f: 5, z: 0.95, max: 6, len: 0.24 },
  backArm: { f: 3.6, z: 0.6, max: 18 },
  backFore: { f: 4, z: 0.55, max: 22 },
  frontLeg: { f: 4.5, z: 0.8, max: 8, len: 0.2 },
  backLeg: { f: 4.5, z: 0.8, max: 8, len: 0.2 },
  weapon: { f: 6, z: 0.65, max: 8 }
};
/**
 * Xoay người (root sx đi qua số âm). Lật cả hình cho sx về 0 thì người mỏng như tờ giấy ở giữa vòng xoay. Người thật xoay
 * ngang vẫn có bề dày, nên bề ngang thân chỉ co tới TURN_MIN rồi đổi mặt trong một khung; vũ khí là vật dẹt dài thì vẫn co
 * hẳn theo góc xoay (quanh nắm tay, không rời tay). Đã thử cho đầu lật trước thân, chân lật sau rồi bỏ: khớp cổ
 * không nằm giữa ảnh đầu, lật riêng đầu quanh khớp là đầu lệch hẳn khỏi vai, người dùng thấy đầu bay ra khỏi thân.
 */
const TURN_MIN = 0.55;
/** Kênh sx của root có đi qua số âm không. Không nhớ kết quả: dãy khóa ngắn, và Xưởng động tác sửa khóa lúc đang chạy. */
function isTurn(keys: Key[]) {
  for (let i = 0; i < keys.length; i++) if (keys[i]!.v < 0) return true;
  return false;
}
/** Bước mô phỏng lò xo dài nhất (giây); khung dài hơn thì chia nhỏ. Khung dài hơn SPRING_JUMP coi như nhảy cóc, đặt lại. */
const SPRING_STEP = 1 / 120, SPRING_JUMP = 0.25;
/** Vệt nhòe vũ khí: số bản sao, tốc độ góc bắt đầu hiện và hiện đậm nhất (radian mỗi giây), quãng thời gian mỗi bản lùi lại
 *  (giây), góc lùi tối đa mỗi bản (radian), độ đậm từng bản. */
const SMEAR_N = 3, SMEAR_LO = 9, SMEAR_HI = 24, SMEAR_DT = 0.016, SMEAR_MAX = 0.3;
const SMEAR_ALPHA = [0.4, 0.25, 0.13];
/**
 * Gối (lưới biến dạng của chân): chân đưa ra trước thì gối gập gần bằng góc đùi cho ống chân đứng thẳng (bước tới, xuống tấn);
 * chân đưa ra sau thì gập ít hơn, gót hất lên (chạy). Chân ngắn hơn KNEE_MIN chiều cao rig thì không có gối.
 */
const KNEE_FWD = 0.85, KNEE_BACK = 0.55, KNEE_MAX = 100 * DEG, KNEE_MIN = 0.12, KNEE_AT = 0.45, KNEE_BAND = 0.16;
/** Lò xo đung đưa: đỉnh đầu (tóc, lông mũ) và vạt áo dưới hông. Mềm và nảy hơn lò xo xương vì chỉ uốn mép mảnh. */
const SWAY_HEAD = { f: 2.6, z: 0.5, max: 5 }, SWAY_HEM = { f: 2.3, z: 0.3, max: 12 };
/**
 * Miếng che vai (phần của chiều cao rig): rig có bắp tay cầm vũ khí nằm dưới thân lúc nghỉ (giáp vai, mép áo đè lên tay) thì
 * kênh front nhấc cả bắp tay lên trên thân, che mất giáp vai trong lúc ra đòn (người dùng thấy mất miếng áo). Phần thân trong
 * vòng tròn bán kính này quanh khớp vai được vẽ thêm một lần ngay trên bắp tay đang nhấc, nên tay vẫn chui ra từ dưới giáp
 * vai như lúc nghỉ.
 */
const COVER_R = 0.085;
/** Mũi vũ khí thấp nhất ở đòn đánh: dưới gót chân chừng này (phần chiều cao rig, đủ như chém chếch về phía người xem), và góc
 *  nâng tối đa (radian). */
const GROUND = 0.07, GROUND_MAX = 70 * DEG;
/** Biểu cảm mặt: hét từ trước mốc chạm FACE_LEAD giây tới sau FACE_HOLD giây; chớp mắt dài BLINK_LEN, cách nhau BLINK_GAP đến gấp đôi. */
const FACE_LEAD = 0.1, FACE_HOLD = 0.26, BLINK_LEN = 0.13, BLINK_GAP = 2.4;
/** Động tác hiền (ban phước, cầu nguyện, uống, thổi sáo, tạo dáng, ăn, khóc): không hét dù có mốc chạm. */
/**
 * Nhịp đánh thường (anims/flow.ts). COMBO_GAP: hai đòn thường cách nhau quá ngần này giây thì combo bắt đầu lại từ kiểu 1.
 * FIGHT_HOLD: sau đòn gần nhất ngần này giây thì thôi thế thủ, về idle thở đều. LINK_CHANCE, EMOTE_CHANCE: xác suất diễn động
 * tác xen sau một đòn giữa combo và sau đòn kết. FLOW_BLEND: trộn khi vào, ra thế thủ và động tác xen (giây).
 */
const COMBO_GAP = 2.6, FIGHT_HOLD = 3.2, LINK_CHANCE = 0.6, EMOTE_CHANCE = 0.9, FLOW_BLEND = 0.16;
const CALM_ANIMS = new Set<string>(['bless', 'pray', 'drink', 'play', 'pose', 'eat', 'cry', 'summon']);

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
/** Đưa góc về (-pi, pi]. */
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

function ease(e: Key['ease'], u: number) {
  switch (e) {
    case 'linear': return u;
    case 'in': return u * u;
    case 'out': return 1 - (1 - u) * (1 - u);
    case 'step': return u >= 1 ? 1 : 0;
    default: return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  }
}

function sample(keys: Key[], t: number): number {
  if (t <= keys[0]!.t) return keys[0]!.v;
  let c = 0;   // đà còn lại sau mốc chạm gần nhất (motion.ts carryKeys), tắt hẳn trước khóa cuối
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i]!;
    if (t <= b.t) {
      const a = keys[i - 1]!;
      if (a.c !== undefined) c = carryAt(a, t);
      if (c !== 0) c *= clamp((keys[keys.length - 1]!.t - t) / 0.08, 0, 1);
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
      // Đoạn mượt có tiếp tuyến tính sẵn (motion.ts): đi liền qua khóa, không khựng ở từng khóa.
      if (b.m0 !== undefined && motionFlags.smooth) return hermite(a, b, u) + c;
      return a.v + (b.v - a.v) * ease(b.ease, u) + c;
    }
    if (b.c !== undefined) c = carryAt(b, t);
  }
  return keys[keys.length - 1]!.v;
}

/** Đà còn lại của khóa a ở thời điểm t: xung tắt dần, bằng 0 ngay tại khóa. */
function carryAt(a: Key, t: number) {
  const s = t - a.t;
  return s > CARRY_T * 8 ? 0 : a.c! * s * Math.exp(-s / CARRY_T);
}

/** Như sample, nhưng khóa đầu và khóa cuối mang giá trị rest (kênh bend: đi từ tư thế nghỉ của chính tướng rồi về lại). */
function sampleRest(keys: Key[], t: number, rest: number): number {
  const n = keys.length;
  if (n < 2 || t <= keys[0]!.t || t >= keys[n - 1]!.t) return rest;
  for (let i = 1; i < n; i++) {
    const b = keys[i]!;
    if (t <= b.t) {
      const a = keys[i - 1]!;
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
      const av = i === 1 ? rest : a.v, bv = i === n - 1 ? rest : b.v;
      return av + (bv - av) * ease(b.ease, u);
    }
  }
  return rest;
}

/** Thứ tự vẽ của rig cũ (không có danh sách draw): duyệt cây xương, xếp con theo z, ảnh của xương cha có z = 0. */
function treeDrawOrder(rig: RigDef): BoneName[] {
  const children = new Map<BoneName | null, BoneDef[]>();
  for (const b of rig.bones) {
    const list = children.get(b.parent) ?? [];
    list.push(b);
    children.set(b.parent, list);
  }
  const out: BoneName[] = [];
  const visit = (b: BoneDef) => {
    const items: Array<{ z: number; bone: BoneDef | null }> = (children.get(b.name) ?? []).map(c => ({ z: c.z ?? 0, bone: c }));
    if (b.frame) items.push({ z: 0, bone: null });
    items.sort((p, q) => p.z - q.z || (p.bone ? 1 : 0) - (q.bone ? 1 : 0));
    for (const it of items) {
      if (it.bone) visit(it.bone); else out.push(b.name);
    }
  };
  for (const r of children.get(null) ?? []) visit(r);
  return out;
}

/** Thông tin thêm khi dựng rối: mũi vũ khí dò từ ảnh, texture bóng trắng cho chớp trúng đòn. */
export interface PuppetExtras {
  /** Mũi vũ khí trong ảnh mảnh weapon (pixel tính từ góc trên trái frame). Không có thì lấy giữa mép trên. */
  weaponTip?: [number, number];
  /** Texture bóng trắng cùng khung với frame thường. Không có thì chớp bằng tint trắng (hình nộm vốn trắng). */
  flashFrame?: (name: string) => Texture;
  /** Tâm nắm đấm trong ảnh mảnh backFore (pixel tính từ góc trên trái frame), đích của IK khi nắm cán hai tay. */
  backHand?: [number, number];
}

export class Puppet extends Container {
  private list: BoneNode[] = [];
  private weaponIdx = -1;
  private tipX = 0;            // mũi vũ khí trong hệ xương weapon (gốc là chỗ nắm)
  private tipY = -1;
  private butt = 0;            // chiều dài cán dưới nắm tay, đơn vị của kênh slide
  private midSlide = 0;        // quãng trượt (pixel, âm là về phía đuôi) để nắm tay nằm giữa cả cán khi spin (cán dài)
  private flashAlpha = 0;
  private flashTint = false;   // hình nộm: chớp bằng tint vì không có bóng trắng
  private baseTint = 0xffffff;
  private anim: AnimDef = ANIMS.idle;
  private animName: AnimName = 'idle';
  private base: AnimName = 'idle';
  /** Animation thay cho 'idle' (idle riêng theo tướng, setIdle). */
  private idleName: AnimName = 'idle';
  /** Trộn chuyển animation: thời gian còn lại (giây thật) và tư thế lúc bắt đầu trộn (x, y, rot, sx, sy mỗi xương). */
  private blendLeft = 0;
  private blendDur = IDLE_BLEND;
  private snap = new Float32Array(0);
  /** Đòn thường nhiều kiểu (AnimDef.alts): số lần đã chạy theo tên gốc, để lần lượt từng kiểu. */
  private altTurn = new Map<string, number>();
  private time = 0;
  private speed = 1;
  /** Nhịp lấy đà, ra đòn của animation đang chạy (paceOf). */
  private pace = { at: 0, before: 1, after: 1 };
  private tmp = new Matrix();
  readonly rigHeight: number;
  // Chỉ số các xương của hai tay và thân (-1 nếu rig thiếu).
  private torsoIdx = -1;
  private armIdx = -1;
  private foreIdx = -1;
  private backArmIdx = -1;
  private backForeIdx = -1;
  // Góc tư thế nghỉ trong hệ cục bộ (radian): bắp tay (vai tới khuỷu), cẳng tay (khuỷu tới chỗ nắm), cán (chỗ nắm tới mũi).
  private gUpper = Math.PI / 2;
  private gFore = 0;
  private gShaft = -Math.PI / 2;
  private wrist = 0;           // độ bẻ cổ tay của khung hiện tại khi đòn có aim
  // Độ gập khuỷu cần có cho aim, theo dõi liên tục qua các khung (không gói về ±180): góc này đi qua ±180 ở nhiều đòn lấy đà
  // (quét, lướt chém, lấy đà ném), gói lại thì vai, cẳng tay nhảy gần nửa vòng trong một khung. NaN là chưa có khung trước.
  private needPrev = NaN;
  private needLeft = 0;        // phần còn lại sau khi vai bù, cho solveFore của cùng khung
  private needOk = false;
  private slideDist = 0;       // quãng trượt dọc cán của khung hiện tại (pixel nguồn)
  // Tay sau: chiều dài và góc nghỉ của bắp tay, cẳng tay (khuỷu tới tâm nắm đấm).
  private twoHand = false;
  private bUpLen = 0;
  private bUpAng = 0;
  private bForeLen = 0;
  private bForeAng = 0;
  // Cung: định nghĩa, nét vẽ dây và mũi tên, hai đầu dây trong hệ xương weapon, đang giữ dây, mũi tên lúc kéo căng.
  private bow: BowDef | null = null;
  private bowG: Graphics | null = null;
  private bTopX = 0; private bTopY = 0; private bBotX = 0; private bBotY = 0;
  private bowHeld = false;
  private prop: Container | null = null;
  private propOver = false;
  private muzzleX = 0; private muzzleY = 0;
  // Vệt nhòe vũ khí: các bản sao mờ, góc thế giới của vũ khí ở khung trước (NaN là chưa có), tốc độ góc đã làm mượt.
  private smear: Sprite[] = [];
  private smearOn = false;
  private wAng = NaN;
  private wOmega = 0;
  /** Xoay người: hệ số co bề ngang của vũ khí quanh nắm tay ở khung hiện tại (1 là không co). */
  private wSquash = 1;
  /** Góc cổ tay của khung hiện tại (radian, không tính spin): lưới cẳng tay xoay nắm đấm theo góc này. */
  private handRot = 0;
  /** Miếng che vai và bóng chớp trắng của nó (null nếu rig không cần), đang hiện hay không. */
  private cover: Mesh | null = null;
  private coverFlash: Mesh | null = null;
  private coverOn = false;
  /**
   * Biểu cảm mặt (rig có khóa faces, tools/rig/add_faces.py): texture mảnh đầu theo tình huống. base là mặt thường. Chớp mắt:
   * còn bao lâu tới lần chớp kế (giây) và lần chớp đang diễn còn bao lâu.
   */
  private faces: { base: Texture; hit: Texture | null; shout: Texture | null; blink: Texture | null } | null = null;
  private faceNow: Texture | null = null;
  private headIdx = -1;
  private blinkIn = 1 + Math.random() * 3;
  private blinkLeft = 0;
  /**
   * Nhịp đánh thường: đồng hồ của con rối (giây thật), lúc ra đòn thường và đòn đánh gần nhất, animation đang chạy có phải
   * đòn thường không, đó có phải đòn kết combo không, động tác xen vừa diễn (không lặp lại liền hai lần).
   */
  private clock = 0;
  private lastBasic = -99;
  private lastAttack = -99;
  private basicNow = false;
  private finisher = false;
  private lastBreak: AnimName | null = null;
  /** Lớp phủ đang cộng lên animation hiện tại (anims/flow.ts OVERLAYS), hệ số cho phần nhảy (giảm khi động tác gốc đã nhảy). */
  private overlay: Overlay | null = null;
  private overlayY = 1;

  constructor(rig: RigDef, frame: (name: string) => Texture, extras: PuppetExtras = {}) {
    super();
    this.rigHeight = rig.height;
    // Xếp xương cha trước con để tính ma trận thế giới một lượt.
    const byName = new Map(rig.bones.map(b => [b.name, b]));
    const ordered: BoneDef[] = [];
    const seen = new Set<BoneName>();
    const add = (b: BoneDef) => {
      if (seen.has(b.name)) return;
      if (b.parent) add(byName.get(b.parent)!);
      seen.add(b.name);
      ordered.push(b);
    };
    rig.bones.forEach(add);
    const index = new Map<BoneName, number>();
    for (const def of ordered) {
      index.set(def.name, this.list.length);
      this.list.push({
        def, parent: def.parent ? index.get(def.parent)! : -1,
        restX: def.pos[0], restY: def.pos[1], restRot: (def.rot ?? 0) * DEG,
        local: new Matrix(), world: new Matrix(),
        sprite: def.frame ? new Sprite(frame(def.frame)) : null,
        flash: def.frame && extras.flashFrame ? new Sprite(extras.flashFrame(def.frame)) : null,
        drawIndex: 0, front: false, top: false, stay: STAY_BONES.includes(def.name), behind: false,
        x: def.pos[0], y: def.pos[1], rot: (def.rot ?? 0) * DEG, sx: 1, sy: 1, over: null, spring: null, sway: null, warp: null, knee: 0
      });
    }
    this.flashTint = !extras.flashFrame;
    this.snap = new Float32Array(this.list.length * 5);
    this.weaponIdx = index.get('weapon') ?? -1;
    this.torsoIdx = index.get('torso') ?? -1;
    this.headIdx = index.get('head') ?? -1;
    const headTex = this.list[this.headIdx]?.sprite?.texture;
    if (rig.faces && headTex && motionFlags.faces) {
      // Khung biểu cảm phải cùng cỡ với mảnh đầu (cùng điểm xoay, cùng lưới biến dạng); thiếu khung nào thì bỏ khung đó.
      const get = (n?: string) => {
        const t = n ? frame(n) as Texture | undefined : undefined;
        return t && t.orig.width === headTex.orig.width && t.orig.height === headTex.orig.height ? t : null;
      };
      this.faces = { base: headTex, hit: get(rig.faces.hit), shout: get(rig.faces.shout), blink: get(rig.faces.blink) };
      this.faceNow = headTex;
    }
    this.armIdx = index.get('frontArm') ?? -1;
    this.foreIdx = index.get('frontFore') ?? -1;
    this.backArmIdx = index.get('backArm') ?? -1;
    this.backForeIdx = index.get('backFore') ?? -1;
    const wb = this.list[this.weaponIdx];
    if (wb?.sprite) {
      const t = wb.sprite.texture, [px, py] = wb.def.pivot;
      const tip = extras.weaponTip ?? [t.width / 2, 0];
      this.tipX = tip[0] - px; this.tipY = tip[1] - py;
      this.butt = Math.max(0, t.height - py);
    }
    // Hình học tư thế nghỉ của tay cầm: góc cán so với cẳng tay là góc nắm của art gốc, giữ nguyên khi ra đòn.
    const fore = this.list[this.foreIdx];
    if (fore) this.gUpper = Math.atan2(fore.def.pos[1], fore.def.pos[0]);
    if (wb) {
      this.gFore = Math.atan2(wb.def.pos[1], wb.def.pos[0]);
      this.gShaft = Math.atan2(this.tipY, this.tipX);
    }
    const bf = this.list[this.backForeIdx];
    if (bf) {
      this.bUpLen = Math.hypot(bf.def.pos[0], bf.def.pos[1]);
      this.bUpAng = Math.atan2(bf.def.pos[1], bf.def.pos[0]);
      const t = bf.sprite?.texture;
      const hand = extras.backHand ?? [t ? t.width / 2 : 0, t ? t.height * 0.78 : 40];
      const hx = hand[0] - bf.def.pivot[0], hy = hand[1] - bf.def.pivot[1];
      this.bForeLen = Math.hypot(hx, hy);
      this.bForeAng = Math.atan2(hy, hx);
    }
    this.twoHand = !!rig.twoHand && !!wb?.sprite && this.backArmIdx >= 0 && this.bForeLen > 0;
    // Cán dài (rig twoHand) quay quanh giữa cán; kiếm, quạt, dao quay quanh chuôi như xoay kiếm.
    if (rig.twoHand && wb?.sprite) this.midSlide = -(Math.hypot(this.tipX, this.tipY) - this.butt) / 2;
    this.initWarps();
    const draw = rig.draw ?? treeDrawOrder(rig);
    draw.forEach((name, k) => {
      const bn = this.list[index.get(name)!]!;
      bn.drawIndex = k;
      if (bn.sprite) this.addChild(bn.sprite);
    });
    // Mảnh có ảnh mà không có trong danh sách draw: vẽ trên cùng để dễ thấy lỗi dữ liệu.
    for (const bn of this.list) if (bn.sprite && !bn.sprite.parent) { bn.drawIndex = draw.length; this.addChild(bn.sprite); }
    if (rig.bow && wb?.sprite && this.backForeIdx >= 0 && this.bForeLen > 0) {
      const [px, py] = wb.def.pivot;
      this.bow = rig.bow;
      this.bTopX = rig.bow.top[0] - px; this.bTopY = rig.bow.top[1] - py;
      this.bBotX = rig.bow.bottom[0] - px; this.bBotY = rig.bow.bottom[1] - py;
      this.bowG = new Graphics();
      this.addChild(this.bowG);
    }
    for (const bn of this.list) {
      if (!bn.flash) continue;
      bn.flash.visible = false;
      this.addChild(bn.flash);
    }
    if (wb?.sprite) {
      for (let i = 0; i < SMEAR_N; i++) {
        const s = new Sprite(wb.sprite.texture);
        // Ẩn bằng alpha 0, không bằng visible: đổi visible làm Pixi dựng lại danh sách lệnh vẽ của cả nhóm, mà vệt nhòe
        // bật tắt mỗi nhát vung của mỗi tướng (đo: tụt chừng 30% FPS khi bóp CPU 6 lần).
        s.alpha = 0;
        this.smear.push(s);
        this.addChild(s);
      }
    }
    this.initSprings();
    this.initCover(extras);
    this.setZ();
    this.sortableChildren = false;
    this.sortChildren();
    this.apply();
  }

  get current() { return this.animName; }
  /** Thời điểm trong animation hiện tại (giây, chưa nhân tốc độ) và định nghĩa của nó. */
  get animTime() { return this.time; }
  get animDef() { return this.anim; }
  /** Tốc độ phát hiện tại (trận co giãn đòn đánh cho khớp mốc chạm). */
  get animSpeed() { return this.speed; }
  get hasWeapon() { return this.weaponIdx >= 0 && !!this.list[this.weaponIdx]!.sprite; }

  /**
   * Điểm trên trục vũ khí trong hệ tọa độ của con rối: frac 0 là chỗ nắm tay, 1 là mũi. Dùng cho vệt sáng theo vũ khí.
   * Ghi vào out, không cấp phát.
   */
  weaponPoint(frac: number, out: { x: number; y: number }) {
    const bn = this.list[this.weaponIdx];
    if (!bn) { out.x = 0; out.y = 0; return out; }
    const w = bn.world, lx = this.tipX * frac, ly = this.tipY * frac;
    out.x = w.a * lx + w.c * ly + w.tx;
    out.y = w.b * lx + w.d * ly + w.ty;
    return out;
  }

  /**
   * Chỗ đạn bay ra (hệ con rối): mũi vũ khí, riêng cung là đầu mũi tên lúc dây kéo căng theo hướng cung hiện tại. Ghi vào
   * out, không cấp phát.
   */
  launchPoint(out: { x: number; y: number }) {
    if (!this.bow) {
      // Mũi vũ khí đang chĩa ngược ra sau (động tác ném: tay vung qua đầu, mũi còn ở sau lưng lúc thả): đạn rời từ nắm tay,
      // không phải từ mũi vũ khí ở sau gáy.
      const bn = this.list[this.weaponIdx];
      if (bn && this.tipX * bn.world.a + this.tipY * bn.world.c < -0.15 * Math.hypot(this.tipX, this.tipY)) return this.weaponPoint(0.1, out);
      return this.weaponPoint(1, out);
    }
    out.x = this.muzzleX; out.y = this.muzzleY;
    return out;
  }

  /** Texture ảnh mảnh của một xương (null nếu xương không có ảnh). */
  boneTexture(name: BoneName): Texture | null {
    for (const bn of this.list) if (bn.def.name === name) return bn.sprite?.texture ?? null;
    return null;
  }

  /**
   * Mảnh phủ bám một xương (hinh-con-lai Mùa 2): Sprite texture cho trước (thường cắt từ chính ảnh mảnh đó), góc trên trái
   * đặt ở (ox, oy) pixel trong ảnh mảnh, đi theo ma trận xương mỗi khung, vẽ ngay trên mảnh và dưới bóng chớp trắng của nó.
   * Dùng để tô màu riêng một phần ảnh mảnh (vòng tải trên đầu Bản Cập Nhật 2 đổi màu theo pha) mà không tô cả mảnh. Cùng
   * atlas thì vẫn chung batch con rối. Trả null nếu xương không có ảnh. Lưu ý: đổi alpha, tint, visible của Sprite làm Pixi
   * dựng lại ma trận cục bộ từ position (con rối đặt thẳng localTransform), nên đổi trước update() hoặc gọi syncOverlays().
   */
  addOverlay(name: BoneName, texture: Texture, ox: number, oy: number): Sprite | null {
    const bn = this.list.find(b => b.def.name === name);
    if (!bn?.sprite) return null;
    const s = new Sprite(texture);
    // Mảnh phủ là ảnh cứng bám ma trận xương: mảnh có phủ thì thôi đung đưa, không thì phủ lệch khỏi chỗ nó che.
    if (bn.sway) { bn.sway = null; bn.warp?.set(0); }
    (bn.over ??= []).push({ s, ox, oy });
    this.addChild(s);
    this.setZ();
    this.place(bn);
    return s;
  }

  /** Đặt lại ma trận các mảnh phủ theo tư thế hiện tại (sau khi đổi alpha, tint, visible của chúng giữa hai lần update). */
  syncOverlays() {
    for (const bn of this.list) if (bn.over) this.place(bn);
  }

  /** Độ cao hông lúc nghỉ (pixel nguồn), để hạ con rối xuống ghế ở các dáng ngồi. */
  get hipHeight(): number {
    const ys = this.list.filter(b => b.def.name === 'frontLeg' || b.def.name === 'backLeg').map(b => -b.restY);
    return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;
  }

  /**
   * Cất vũ khí và đưa đồ khác vào tay cầm: prop vẽ ngay dưới nắm tay (over thì đè lên), nơi gọi tự đặt vị trí, góc sau mỗi
   * update theo handPoint. null là trả lại vũ khí. Prop của ai người đó hủy.
   */
  holdProp(prop: Container | null, over = false) {
    if (this.prop && this.prop !== prop) this.removeChild(this.prop);
    this.prop = prop;
    this.propOver = over;
    const w = this.list[this.weaponIdx];
    for (const s of [w?.sprite, this.bowG, ...this.smear]) if (s) s.renderable = !prop;
    if (w?.flash) w.flash.renderable = !prop;
    if (prop) this.addChild(prop);
    this.setZ();
  }

  /** Tâm nắm tay cầm và hướng cẳng tay (radian) trong hệ con rối. */
  handPoint(out: { x: number; y: number; rot: number }): boolean {
    const fore = this.list[this.foreIdx]?.world, hand = this.list[this.weaponIdx]?.world;
    if (!fore || !hand) return false;
    out.x = hand.tx; out.y = hand.ty;
    out.rot = Math.atan2(hand.ty - fore.ty, hand.tx - fore.tx);
    return true;
  }

  /** Ma trận thế giới (trong hệ con rối) của một xương, chỉ đọc. */
  boneMatrix(name: BoneName): Matrix | null {
    for (const bn of this.list) if (bn.def.name === name) return bn.world;
    return null;
  }

  /**
   * Dựng một bóng của con rối cho bóng mờ đuổi theo: mỗi mảnh một Sprite dùng texture bóng trắng (hình nộm vốn trắng thì
   * dùng texture thường), tô màu bằng tint của Container. Gọi lúc dựng pool, không gọi mỗi khung.
   */
  createGhost(): PuppetGhost {
    const g = new PuppetGhost();
    for (const bn of this.list) {
      if (!bn.sprite) continue;
      const s = new Sprite(bn.flash?.texture ?? bn.sprite.texture);
      g.parts.push(s);
      g.addChild(s);
    }
    return g;
  }

  /**
   * Bản sao con rối từ texture khác (hào quang: mảnh mờ, rigs.ts glowParts), chỉ các mảnh mà tex trả texture (null là
   * bỏ mảnh đó). Texture mảnh mờ có lề nên mang defaultAnchor để góc frame gốc vẫn trùng gốc mảnh. Đi với copyGhostPose (không
   * dùng copyPose: bóng này có thể thiếu mảnh). Gọi lúc dựng, không gọi mỗi khung.
   */
  createGhostFrom(tex: (frame: string, bone: BoneName) => Texture | null): PuppetGhost {
    const g = new PuppetGhost();
    for (let i = 0; i < this.list.length; i++) {
      const bn = this.list[i]!;
      if (!bn.sprite || !bn.def.frame) continue;
      const t = tex(bn.def.frame, bn.def.name);
      if (!t) continue;
      const s = new Sprite(t);
      g.parts.push(s);
      g.idx.push(i);
      g.addChild(s);
    }
    return g;
  }

  /**
   * Chép tư thế vào bóng dựng bằng createGhostFrom. Không xếp lại thứ tự vẽ (bóng blend add: thứ tự không đổi kết quả), không
   * cấp phát. Mảnh đang bị kênh behind giấu sau thân vẫn chép như thường.
   */
  copyGhostPose(g: PuppetGhost) {
    const n = g.idx.length;
    for (let k = 0; k < n; k++) {
      const s = this.list[g.idx[k]!]!.sprite;
      if (s) setLocal(g.parts[k]!, s.localTransform);
    }
  }

  /** Chép tư thế và thứ tự vẽ hiện tại vào một bóng dựng bằng createGhost. Không cấp phát. */
  copyPose(g: PuppetGhost) {
    let k = 0;
    for (const bn of this.list) {
      const s = bn.sprite;
      if (!s) continue;
      const d = g.parts[k++];
      if (!d) break;
      setLocal(d, s.localTransform);
      d.zIndex = s.zIndex;
    }
    g.sortChildren();
  }

  /** Độ chớp trắng 0..1 (trúng đòn). 0 là tắt hẳn. */
  setFlash(a: number) {
    if (a === this.flashAlpha) return;
    this.flashAlpha = a;
    if (this.flashTint) {
      // Hình nộm trắng sẵn, tint về trắng là thành bóng trắng.
      super.tint = a > 0.01 ? 0xffffff : this.baseTint;
      return;
    }
    const on = a > 0.01;
    for (const bn of this.list) {
      if (!bn.flash) continue;
      bn.flash.visible = on;
      bn.flash.alpha = a;
    }
    if (on) this.apply();
  }

  override get tint() { return super.tint; }
  override set tint(v: number) {
    this.baseTint = v;
    if (!(this.flashTint && this.flashAlpha > 0.01)) super.tint = v;
  }

  /**
   * Chạy animation. speed nhân tốc độ (dùng để khớp khung chạm đòn với nhịp của sim).
   * Animation không lặp chạy xong thì quay về animation nền (idle hoặc run), trừ die giữ khung cuối.
   */
  /**
   * flow: 0 là chạy thường; 1 đòn thường cận chiến, 2 đòn thường đánh xa (theo nhịp combo, động tác xen của anims/flow.ts);
   * 3 tuyệt kỹ, chiêu Siêu Việt (động tác một nhát của R, SR được cộng lớp phủ lấy đà và diễn động tác kết sau chiêu).
   */
  play(name: AnimName, speed = 1, flow: 0 | 1 | 2 | 3 = 0) {
    name = this.resolve(name);
    const base = ANIMS[name] as AnimDef;
    const basic = flow === 1 || flow === 2;
    const flowOn = basic && motionFlags.flow;
    let over: Overlay | null = null;
    // Ba kiểu riêng của tướng (alts); đòn thường dùng animation lõi thì theo combo chung (BASIC_FLOW), chiêu thì không.
    // Đánh xa cầm vũ khí không dùng combo lõi của cast (cast_flick ra chiêu bằng tay buông): đi theo combo vũ khí bên dưới.
    const rangedWeapon = flow === 2 && this.hasWeapon && !this.bow;
    const alts = base.alts?.length ? base.alts : flowOn && !rangedWeapon ? BASIC_FLOW[name] : undefined;
    let last = false;
    if (alts?.length) {
      // Đòn thường nhiều kiểu: lần lượt tên gốc rồi từng kiểu phụ; trận co giãn theo hit của tên gốc nên đổi sang hit của
      // kiểu được chọn để mốc chạm vẫn trùng lúc sim tính đòn. Nghỉ tay quá COMBO_GAP thì combo bắt đầu lại từ kiểu 1.
      if (flowOn && this.clock - this.lastBasic > COMBO_GAP) this.altTurn.set(name, 0);
      const n = this.altTurn.get(name) ?? 0;
      this.altTurn.set(name, n + 1);
      const pick = n % (alts.length + 1);
      last = pick === alts.length;
      const alt = pick ? alts[pick - 1] as AnimName : null;
      if (alt && ANIMS[alt]) {
        if (base.hit && ANIMS[alt].hit) speed *= ANIMS[alt].hit! / base.hit;
        name = alt;
      }
    } else if (flowOn && base.hit !== undefined) {
      // Tướng chỉ có một động tác đòn thường: cùng nhát đó, bước 2 và bước 3 của combo cộng thêm lớp phủ thân, chân.
      if (this.clock - this.lastBasic > COMBO_GAP) this.altTurn.set(name, 0);
      const n = this.altTurn.get(name) ?? 0;
      this.altTurn.set(name, n + 1);
      const pick = n % 3;
      last = pick === 2;
      // Đòn kết cận chiến là một đòn khác hẳn (FINISHERS theo loại vũ khí, mỗi vòng combo một cái); không có thì lớp phủ.
      let fin: AnimName | null = null;
      // Tay không, bước 2: đấm bằng tay kia (fist_cross) thay cho lặp lại cú đấm của tay trước.
      if (pick === 1 && flow === 1 && this.weaponClass === 'bare' && name !== SECOND_FIST) fin = SECOND_FIST;
      // Đánh xa bằng vũ khí (một tay, cán dài): bước 2 quét vũ khí, bước 3 vẽ vòng rồi phóng, chiêu luôn đi ra từ vũ khí.
      const wc = this.weaponClass;
      if (pick === 1 && flow === 1 && (wc === 'one' || wc === 'two')) {
        const second = SECOND_WEAPON[wc].find(f => f !== name && f !== base.like && ANIMS[f as AnimName]?.hit !== undefined);
        if (second) fin = second as AnimName;
      }
      // Đánh xa tay không: bước 2 búng tay kia, bước 3 dậm chân đẩy cả hai tay.
      if (pick && flow === 2 && wc === 'bare') {
        const h = pick === 1 ? 'cast_flick' : 'cast_push';
        if (h !== name) fin = h;
      }
      if (pick && flow === 2 && (wc === 'one' || wc === 'two')) {
        const w = pick === 1 && RANGED_RISE.has(name) ? 'wcast_rise' : RANGED_WEAPON_FLOW[pick - 1]!;
        if (w !== name && w !== LEAD_FIX[name]) fin = w;
      }
      if (last && flow === 1) {
        const pool = FINISHERS[this.weaponClass].filter(f => f !== name && f !== base.like && ANIMS[f as AnimName]?.hit !== undefined);
        if (pool.length) fin = pool[Math.floor(n / 3) % pool.length] as AnimName;
      }
      if (fin) {
        speed *= ANIMS[fin].hit! / base.hit;
        name = fin;
      } else if (pick) over = OVERLAYS[COMBO_OVERLAY[flow === 2 ? 'ranged' : 'melee'][pick - 1]!];
    } else if (flow === 3 && motionFlags.flow && base.hit !== undefined && !base.chain) {
      over = OVERLAYS.power;
      last = true;
    }
    // Tướng đánh xa cầm vũ khí mà động tác ra chiêu bằng tay buông: thay bằng động tác do vũ khí dẫn.
    const led = flow === 2 && motionFlags.flow && this.hasWeapon ? LEAD_FIX[name] : undefined;
    if (led) {
      const from = ANIMS[name].hit;
      if (from && ANIMS[led].hit) speed *= ANIMS[led].hit! / from;
      name = led;
    }
    this.overlay = over;
    if (over) {
      // Động tác gốc đã tự nhảy (root y lệch quá 14 px) thì phần nhảy của lớp phủ chỉ cộng 30%, không thì nhảy chồng nhảy.
      const ry = base.bones.root?.y;
      let amp = 0;
      if (ry) for (const key of ry) amp = Math.max(amp, Math.abs(key.v));
      this.overlayY = amp > 14 ? 0.3 : 1;
    }
    // Cắt chuỗi động tác hay đòn đánh đang dở (người còn trên không, vũ khí đang vung), hoặc đang ở thế thủ, động tác xen:
    // trộn từ tư thế đó, mọi con rối.
    this.startBlend(this.chainBusy || this.attackBusy || SOFT_ANIMS.has(this.animName));
    this.basicNow = flowOn || (flow === 3 && !!over);
    this.finisher = last;
    if (basic) this.lastBasic = this.clock;
    if (ANIMS[name].hit !== undefined) this.lastAttack = this.clock;
    this.animName = name;
    this.anim = ANIMS[name];
    this.time = 0;
    this.speed = speed;
    this.pace = paceOf(this.anim, speed);
    this.needPrev = NaN;
    this.apply();
  }

  /** Animation nền khi rảnh tay: idle lúc đứng, run lúc di chuyển. Đang ở nền cũ thì đổi ngay. */
  setBase(name: AnimName) {
    if (this.base === name) return;
    const wasBase = this.animName === this.resolve(this.base);
    this.base = name;
    if (wasBase) this.play(name);
    // Đang diễn động tác xen mà sim cho chạy: cắt sang chạy ngay.
    else if (name === 'run' && SOFT_ANIMS.has(this.animName)) this.play(name);
    // Đuôi chuỗi động tác mà sim cho chạy (mục tiêu gục, đổi mục tiêu): cắt sang chạy, không để người trượt theo tư thế dở.
    else if (name === 'run' && this.chainBusy && this.time >= (this.anim.hit ?? 0)) this.play(name);
  }

  /** Đang diễn chuỗi động tác (AnimDef.chain) chưa xong: trúng đòn không cắt ngang (UnitView.hurt). */
  get chainBusy() { return !!this.anim.chain && this.time < this.anim.duration; }

  /** Đòn đánh có mốc chạm đang chạy dở (không lặp): bị cắt thì trộn tư thế. */
  private get attackBusy() { return this.anim.hit !== undefined && !this.anim.loop && this.time < this.anim.duration; }

  /**
   * Idle riêng của tướng (anims.ts idleOf): mọi lần chạy 'idle' (play, setBase, quay về nền) dùng animation này. Gọi lúc dựng
   * (createPuppet); đang ở idle cũ thì đổi ngay. 'idle' là về idle chung. Có idle riêng thì đổi animation có trộn IDLE_BLEND.
   */
  setIdle(name: AnimName) {
    if (name === this.idleName) return;
    const old = this.idleName;
    this.idleName = name;
    if (this.animName === old && this.resolve(this.base) === name) {
      this.animName = name; this.anim = ANIMS[name]; this.time = 0; this.speed = 1; this.needPrev = NaN;
      this.apply();
    }
  }

  /** Tên idle đang dùng ('idle' hoặc idle riêng). */
  get idleAnim() { return this.idleName; }

  private resolve(name: AnimName): AnimName {
    if (name !== 'idle') return name;
    // Đang giao chiến (vừa ra đòn) thì đứng thế thủ theo loại vũ khí thay cho idle thở đều; tướng có idle riêng giữ idle đó.
    if (this.idleName === 'idle' && motionFlags.flow && this.clock - this.lastAttack < FIGHT_HOLD) return FIGHT_IDLE[this.weaponClass];
    return this.idleName;
  }

  /** Loại vũ khí của rig: tay không, cung, cán dài hai tay, một tay. Chọn thế thủ và động tác xen (anims/flow.ts). */
  get weaponClass(): WeaponClass { return !this.hasWeapon ? 'bare' : this.bow ? 'bow' : this.twoHand ? 'two' : 'one'; }

  /**
   * Animation kế tiếp khi một animation không lặp chạy xong: sau đòn thường (đang đứng, tướng dùng idle chung) thì có thể
   * diễn một động tác xen, nhịp nối giữa combo hoặc động tác có tính cách sau đòn kết; không thì về nền.
   */
  private afterAnim(): AnimName {
    const was = this.basicNow;
    this.basicNow = false;
    if (was && this.base === 'idle' && this.idleName === 'idle' && Math.random() < (this.finisher ? EMOTE_CHANCE : LINK_CHANCE)) {
      const pool = BREAKS[this.weaponClass][this.finisher ? 'emote' : 'link'];
      let pick = pool[Math.floor(Math.random() * pool.length)]!;
      if (pick === this.lastBreak && pool.length > 1) pick = pool[(pool.indexOf(pick) + 1) % pool.length]!;
      this.lastBreak = pick;
      return pick;
    }
    return this.resolve(this.base);
  }

  /** Chụp tư thế hiện tại làm điểm đầu trộn (con rối có idle riêng, hoặc force khi cắt chuỗi động tác). Không cấp phát. */
  private startBlend(force = false) {
    if (this.idleName === 'idle' && !force) return;
    const sn = this.snap;
    for (let i = 0; i < this.list.length; i++) {
      const bn = this.list[i]!, o = i * 5;
      sn[o] = bn.x; sn[o + 1] = bn.y; sn[o + 2] = bn.rot; sn[o + 3] = bn.sx; sn[o + 4] = bn.sy;
    }
    this.blendDur = force && this.anim.chain ? CHAIN_BLEND : IDLE_BLEND;
    this.blendLeft = this.blendDur;
  }

  update(dt: number) {
    this.clock += dt;
    if (this.blendLeft > 0) this.blendLeft = Math.max(0, this.blendLeft - dt);
    this.time = this.advance(this.time, dt);
    const d = this.anim.duration;
    if (this.time >= d) {
      if (this.anim.loop) this.time %= d;
      else if (this.animName === 'die') this.time = d;
      else {
        const next = this.afterAnim();
        this.overlay = null;
        const soft = SOFT_ANIMS.has(next) || SOFT_ANIMS.has(this.animName);
        this.startBlend(soft);
        if (soft) this.blendDur = this.blendLeft = FLOW_BLEND;
        this.animName = next; this.anim = ANIMS[next]; this.time = 0; this.speed = 1; this.needPrev = NaN;
      }
    } else if (this.anim.loop && this.base === 'idle' && this.animName !== this.idleName && SOFT_ANIMS.has(this.animName)
      && this.clock - this.lastAttack >= FIGHT_HOLD) {
      // Hết giao chiến: rời thế thủ về idle thở đều, trộn chậm.
      this.startBlend(true);
      this.blendDur = this.blendLeft = FLOW_BLEND * 2;
      this.animName = this.idleName; this.anim = ANIMS[this.animName]; this.time = 0; this.speed = 1; this.needPrev = NaN;
    }
    if (this.faces) this.updateFace(dt);
    this.apply(dt);
  }

  /**
   * Thời điểm animation sau dt giây thật. Trước mốc chạm chạy theo nhịp lấy đà, ra đòn (pace); sau mốc chạm chuỗi động tác chạy
   * tốc độ thật, đòn thường giữ speed. Một khung có thể vắt qua cả hai mốc.
   */
  private advance(t: number, dt: number) {
    const hit = this.anim.hit, { at, before, after } = this.pace;
    if (hit === undefined || this.anim.loop) return t + dt * this.speed;
    if (t < at) {
      const need = (at - t) / before;
      if (dt <= need) return t + dt * before;
      t = at; dt -= need;
    }
    if (t < hit) {
      const need = (hit - t) / after;
      if (dt <= need) return t + dt * after;
      t = hit; dt -= need;
    }
    return t + dt * (this.anim.chain ? 1 : this.speed);
  }

  /**
   * Đổi nét mặt theo tình huống: trúng đòn, gục thì nhăn mặt; quanh mốc chạm và các nhát phụ của đòn đánh thì hét; còn lại
   * thỉnh thoảng chớp mắt. Chỉ đổi texture của mảnh đầu (cùng cỡ khung nên ma trận, lưới biến dạng không đổi).
   */
  private updateFace(dt: number) {
    const f = this.faces!, a = this.anim, t = this.time;
    let want = f.base;
    if (this.animName === 'hit' || this.animName === 'die') want = f.hit ?? f.base;
    else if (a.hit !== undefined && !a.loop && !CALM_ANIMS.has(a.like ?? this.animName)) {
      let near = t > a.hit - FACE_LEAD && t < a.hit + FACE_HOLD;
      if (!near && a.beats) for (const b of a.beats) if (t > b - FACE_LEAD && t < b + FACE_HOLD * 0.7) { near = true; break; }
      if (near && f.shout) want = f.shout;
    } else if (f.blink) {
      this.blinkIn -= dt;
      if (this.blinkIn <= 0) { this.blinkLeft = BLINK_LEN; this.blinkIn = BLINK_GAP + Math.random() * BLINK_GAP; }
      if (this.blinkLeft > 0) { this.blinkLeft -= dt; want = f.blink; }
    }
    if (want === this.faceNow) return;
    this.faceNow = want;
    const s = this.list[this.headIdx]!.sprite;
    if (s) s.texture = want;
  }

  /**
   * Công cụ soát (Xưởng động tác): đặt thẳng thời điểm của animation đang chạy và dựng tư thế, không mô phỏng lò xo (mọi lò
   * xo đặt lại về tư thế của khóa). Không dùng trong trận.
   */
  seek(t: number) {
    this.time = clamp(t, 0, Math.max(0, this.anim.duration - 1e-4));
    this.blendLeft = 0;
    this.needPrev = NaN;
    this.wAng = NaN; this.wOmega = 0;
    for (const bn of this.list) {
      if (bn.spring) { bn.spring.live = false; bn.spring.off = 0; }
      if (bn.sway) { bn.sway.live = false; bn.sway.off = 0; }
    }
    this.apply(0);
  }

  /** Lệch pha idle để cả đội không thở cùng nhịp. */
  randomizePhase() { this.time = Math.random() * this.anim.duration; this.apply(); }

  private timeFor(name: BoneName) {
    const lag = this.anim.lag?.[name];
    if (!lag) return this.time;
    const t = this.time - lag;
    const d = this.anim.duration;
    return this.anim.loop ? ((t % d) + d) % d : Math.max(0, t);
  }

  private apply(dt = 0) {
    let reorder = false;
    const springs = motionFlags.spring;
    this.needOk = false;
    const wch = this.weaponIdx >= 0 ? this.anim.bones.weapon : undefined;
    const aim = wch?.aim;
    // Đòn đánh có aim: giữ mũi vũ khí khỏi cắm xuống dưới chân, trừ lúc cán đang quay vòng.
    const w2Spin = aim && this.anim.hit !== undefined && !this.bow ? (wch?.spin ? this.spinHold(wch.spin) : 1) : 0;
    let w2 = this.twoHand && this.anim.grip2 ? sample(this.anim.grip2, this.time) : 0;
    if (w2 > 0 && wch?.spin) w2 *= this.spinHold(wch.spin);
    // Lật cả người (root sx âm, giả quay) thì IK tay sau trong hệ thế giới bị phản chiếu: nhả cán khi người đang lật.
    const rsx = this.anim.bones.root?.sx;
    if (w2 > 0 && rsx) w2 *= clamp((sample(rsx, this.timeFor('root')) - 0.4) / 0.4, 0, 1);
    // Tay sau đang nắm cán (hoặc đang giữ dây cung): bắp tay lên trước thân, nắm đấm vẽ trên cùng (đè lên cán, đuôi tên).
    const top = w2 >= 0.5 || (!!this.bow && !!this.anim.nock && sample(this.anim.nock, this.time) >= 0.5);
    // Xoay người có bề dày (TURN_MIN): chỉ khi bật chuyển động mượt và kênh sx của root có đi qua số âm.
    const turn = rsx && motionFlags.smooth && isTurn(rsx) ? rsx : null;
    this.wSquash = 1;
    for (let i = 0; i < this.list.length; i++) {
      const bn = this.list[i]!;
      const ch: Partial<Record<Channel, Key[]>> | undefined = this.anim.bones[bn.def.name];
      let x = bn.restX, y = bn.restY, rot = bn.restRot, sx = 1, sy = 1, front = false;
      bn.knee = 0;
      if (ch) {
        const t = this.timeFor(bn.def.name);
        if (ch.x) x += sample(ch.x, t);
        if (ch.y) y += sample(ch.y, t);
        if (ch.rot) rot += sample(ch.rot, t) * DEG;
        if (ch.sx) sx = sample(ch.sx, t);
        if (ch.sy) sy = sample(ch.sy, t);
        if (ch.front) front = sample(ch.front, t) >= 0.5;
        bn.knee = ch.knee ? sample(ch.knee, t) : 0;
      }
      const ov = this.overlay?.[bn.def.name];
      if (ov) {
        // Lớp phủ: thời gian chuẩn hóa theo mốc chạm (0 đầu, 1 mốc chạm, 2 hết), giá trị cộng thêm.
        const a = this.anim, h = a.hit ?? a.duration * 0.5, tt = this.time;
        const u = tt < h ? tt / Math.max(1e-3, h) : 1 + (tt - h) / Math.max(1e-3, a.duration - h);
        if (ov.x) x += sample(ov.x, u);
        if (ov.y) y += sample(ov.y, u) * this.overlayY;
        if (ov.rot) rot += sample(ov.rot, u) * DEG;
        if (ov.sy) sy += sample(ov.sy, u) * this.overlayY;
        if (ov.knee) bn.knee += sample(ov.knee, u);
      }
      if (turn && bn.parent < 0) {
        const c = clamp(sx, -1, 1), ac = Math.abs(c), w = TURN_MIN + (1 - TURN_MIN) * ac;
        sx = c < 0 ? -w : w;
        this.wSquash = ac / w;
      }
      const behind = i === this.weaponIdx && !!ch?.behind && sample(ch.behind, this.timeFor(bn.def.name)) >= 0.5;
      if (behind !== bn.behind) { bn.behind = behind; reorder = true; }
      if (top && i === this.backArmIdx) front = true;
      if (aim && i === this.armIdx) {
        // Vai bù phần khuỷu không gập ngược được (WRIST_SOFT), tính theo góc bắp tay của khóa.
        bn.rot = rot;
        rot += this.shoulderFix(aim, bn);
      }
      if (aim && i === this.foreIdx) rot = this.solveFore(aim);
      else if (ch?.bend && (i === this.foreIdx || i === this.backForeIdx)) rot = this.bendRot(bn, i === this.foreIdx, ch.bend);
      else if (i === this.weaponIdx) {
        // Có aim: cổ tay đã tính ở cẳng tay. Không có: vẫn kẹp trong tầm cổ tay, animation viết sai cũng không làm cán
        // xuyên qua nắm tay.
        rot = aim ? bn.restRot + this.wrist : clamp(rot, bn.restRot - WRIST_MAX, bn.restRot + WRIST_MAX);
        this.handRot = rot - bn.restRot;
        // spin cộng sau khi kẹp: quay trọn vòng quanh nắm tay. Có slide thì gốc xương trượt theo hướng cán đã quay, nên
        // tâm quay vẫn là nắm tay, nằm giữa cán khi slide 0,5. Nắm tay (frontFore) vốn vẽ trên vũ khí nên đè lên cán.
        let d = ch?.slide ? sample(ch.slide, this.timeFor('weapon')) * this.butt * sy : 0;
        if (ch?.spin) {
          rot += sample(ch.spin, this.timeFor('weapon')) * DEG;
          // Đang quay thì tay trượt dần vào giữa cả cán (kể cả phần trên nắm tay), nên kích, giáo cầm gần đuôi vẫn quay
          // quanh giữa cán như múa gậy; dừng quay thì về theo slide của khóa. Vũ khí một tay (midSlide 0) quay quanh chuôi.
          const act = 1 - this.spinHold(ch.spin);
          if (act > 0) d += (this.midSlide * sy - d) * act;
        }
        this.slideDist = d;
        if (d !== 0) {
          // Trượt dọc trục cán: hướng mũi vũ khí trong hệ xương cha là (sin rot, -cos rot).
          x += Math.sin(rot) * d; y -= Math.cos(rot) * d;
        }
      }
      if (front !== bn.front) { bn.front = front; reorder = true; }
      if (this.blendLeft > 0) {
        // Trộn từ tư thế lúc đổi animation (chỉ con rối có idle riêng): mỗi xương nội suy giá trị cục bộ cuối cùng, góc theo
        // đường ngắn. Cẳng tay có aim tính độc lập với góc bắp tay (solveFore) nên trộn từng xương không làm lệch nhau.
        const u = 1 - this.blendLeft / this.blendDur, f = u * u * (3 - 2 * u), sn = this.snap, o = i * 5;
        x = sn[o]! + (x - sn[o]!) * f;
        y = sn[o + 1]! + (y - sn[o + 1]!) * f;
        rot = sn[o + 2]! + wrap(rot - sn[o + 2]!) * f;
        sx = sn[o + 3]! + (sx - sn[o + 3]!) * f;
        sy = sn[o + 4]! + (sy - sn[o + 4]!) * f;
      }
      bn.x = x; bn.y = y; bn.rot = rot; bn.sx = sx; bn.sy = sy;
      if (bn.spring && springs) {
        const off = this.springRot(bn, bn.spring, dt);
        bn.rot = rot + off;
        if (i === this.weaponIdx) this.handRot += off;
      }
      if (bn.sway) { if (springs) this.springRot(bn, bn.sway, dt); else bn.sway.off = 0; }
      this.place(bn);
    }
    if (motionFlags.drive && w2Spin) this.guardGround(w2Spin);
    if (motionFlags.hips) this.followHips();
    if (w2 > 0.001) this.solveBackHand(w2);
    if (this.smear.length) this.applySmear(dt);
    this.applyWarps();
    if (this.cover) this.applyCover();
    const bf = this.list[this.backForeIdx];
    if (bf && bf.top !== top) { bf.top = top; reorder = true; }
    if (this.bow && this.applyBow()) reorder = true;
    if (reorder) this.setZ();
  }

  /**
   * Thay Sprite bằng lưới biến dạng cho các mảnh uốn được: cẳng tay cầm vũ khí (cổ tay), hai chân (gối), đầu và thân (đung
   * đưa). Gọi trước khi xếp mảnh vào Container. Mảnh có trim, rotate hoặc quá nhỏ giữ Sprite thường.
   */
  private initWarps() {
    if (!motionFlags.warp) return;
    const H = this.rigHeight;
    const make = (bn: BoneNode, cols: number, rows: number, cx: number, cy: number, weight: (x: number, y: number) => number) => {
      const s = bn.sprite;
      if (!s) return false;
      const t = s.texture;
      if (t.trim || t.rotate || t.orig.width < 8 || t.orig.height < 8) return false;
      const wp = new Warp(t, cols, rows, cx, cy, weight);
      if (!wp.live) { wp.mesh.destroy(); return false; }
      s.destroy();
      bn.sprite = wp.mesh;
      if (bn.flash) {
        const ft = bn.flash.texture;
        bn.flash.destroy();
        bn.flash = wp.twin(ft);
      }
      bn.warp = wp;
      return true;
    };
    const swaySpring = (cfg: { f: number; z: number; max: number }, ly: number): Spring => {
      const w = 2 * Math.PI * cfg.f;
      return { lx: 0, ly, k: w * w, c: 2 * cfg.z * w, max: cfg.max * DEG, qx: 0, qy: 0, vx: 0, vy: 0, tx: 0, ty: 0, off: 0, live: false, sign: 1 };
    };
    // Cổ tay: phần cẳng tay từ giữa tới nắm đấm xoay quanh chỗ nắm (gốc xương weapon) theo góc cổ tay.
    const fore = this.list[this.foreIdx], wb = this.list[this.weaponIdx];
    if (fore && wb?.sprite && wb.parent === this.foreIdx) {
      const [px, py] = fore.def.pivot, gx = wb.def.pos[0], gy = wb.def.pos[1], d = Math.hypot(gx, gy);
      if (d > 6) make(fore, 4, 4, px + gx, py + gy, (x, y) => smoothstep(0.35, 0.8, ((x - px) * gx + (y - py) * gy) / (d * d)));
    }
    for (const bn of this.list) {
      const name = bn.def.name, t = bn.sprite?.texture;
      if (!t) continue;
      const [px, py] = bn.def.pivot, h = t.orig.height;
      if (name === 'frontLeg' || name === 'backLeg') {
        const len = h - py;
        if (len < KNEE_MIN * H) continue;
        const ky = py + KNEE_AT * len;
        make(bn, 3, 6, px, ky, (_x, y) => smoothstep(ky - KNEE_BAND * len, ky + KNEE_BAND * len, y));
      } else if (name === 'head') {
        // Nửa trên của đầu uốn quanh giữa đầu: mặt gần như đứng yên, tóc và lông mũ ở đỉnh đi sau.
        const up = py;
        if (up < 0.1 * H) continue;
        if (make(bn, 6, 6, px, py - 0.5 * up, (_x, y) => smoothstep(py - 0.55 * up, 0, y))) bn.sway = swaySpring(SWAY_HEAD, -0.8 * up);
      } else if (name === 'torso') {
        // Vạt áo dưới hông uốn quanh khớp hông.
        const below = h - py;
        if (below < 0.04 * H) continue;
        if (make(bn, 6, 6, px, py, (_x, y) => smoothstep(py + 0.1 * below, h, y))) bn.sway = swaySpring(SWAY_HEM, below);
      }
    }
  }

  /** Dựng miếng che vai cho rig có bắp tay cầm vũ khí xếp dưới thân lúc nghỉ. Gọi sau khi đã có thứ tự vẽ. */
  private initCover(extras: PuppetExtras) {
    const torso = this.list[this.torsoIdx], arm = this.list[this.armIdx];
    if (!motionFlags.cover || !torso?.sprite || !arm?.sprite || arm.parent !== this.torsoIdx) return;
    if (arm.drawIndex > torso.drawIndex) return;
    const t = torso.sprite.texture;
    if (t.trim || t.rotate) return;
    const cx = torso.def.pivot[0] + arm.def.pos[0], cy = torso.def.pivot[1] + arm.def.pos[1], r = COVER_R * this.rigHeight;
    this.cover = discMesh(t, cx, cy, r);
    this.cover.alpha = 0;   // ẩn bằng alpha như vệt nhòe (đổi visible mỗi đòn đánh là dựng lại lệnh vẽ)
    this.addChild(this.cover);
    if (extras.flashFrame && torso.def.frame) {
      this.coverFlash = discMesh(extras.flashFrame(torso.def.frame), cx, cy, r);
      this.coverFlash.visible = false;
      this.addChild(this.coverFlash);
    }
  }

  /** Miếng che vai theo ma trận của mảnh thân; chỉ hiện khi bắp tay đang được kênh front nhấc lên trên thân. */
  private applyCover() {
    const c = this.cover!, torso = this.list[this.torsoIdx]!, on = this.list[this.armIdx]!.front;
    if (on !== this.coverOn) { this.coverOn = on; c.alpha = on ? 1 : 0; }
    const f = this.coverFlash, fOn = on && this.flashAlpha > 0.01;
    if (f && f.visible !== fOn) f.visible = fOn;
    if (!on) return;
    setLocal(c, torso.sprite!.localTransform);
    if (f && fOn) { f.alpha = this.flashAlpha; setLocal(f, torso.sprite!.localTransform); }
  }

  /**
   * Chân đi theo hông của thân. Chân là con của root, còn thân xoay quanh điểm xoay ở giữa hông, cách khớp háng mỗi bên vài
   * chục px: thân đổ tới 20 độ thì mép hông phía sau nhấc lên cả hai chục px mà chân đứng yên, chân rời khỏi thân (trang Dò
   * thủng mảnh: 43 rig, nặng nhất ở smash, leap_strike, dash_strike). Ở đây khớp háng dời theo đúng phần dịch
   * chuyển do thân xoay và co giãn: ngang thì theo hết, dọc chỉ theo khi hông nhấc lên (gót rời đất như người nhón); hông hạ
   * xuống thì chân giữ nguyên, thân chỉ đè thêm lên chân. Thân dời tịnh tiến (nhịp thở của idle) không kéo chân.
   */
  private followHips() {
    const torso = this.list[this.torsoIdx];
    if (!torso || torso.parent < 0) return;
    const th = torso.rot - torso.restRot;
    if (Math.abs(th) < 0.01 && Math.abs(torso.sx - 1) < 0.01 && Math.abs(torso.sy - 1) < 0.01) return;
    const c = Math.cos(th), s = Math.sin(th);
    for (const bn of this.list) {
      if (bn.parent !== torso.parent || (bn.def.name !== 'frontLeg' && bn.def.name !== 'backLeg')) continue;
      const hx = (bn.restX - torso.restX) * torso.sx, hy = (bn.restY - torso.restY) * torso.sy;
      const dx = c * hx - s * hy - (bn.restX - torso.restX), dy = s * hx + c * hy - (bn.restY - torso.restY);
      bn.x += dx;
      if (dy < 0) bn.y += dy;
      this.place(bn);
    }
  }

  /**
   * Mũi vũ khí không xuyên đất. Khóa aim viết cho mọi tướng, nhưng cán dài ngắn, tay cao thấp mỗi rig một khác: cùng một cú bổ,
   * mũi đao Quan Vũ xuống dưới gót chân cả một phần ba chiều cao. Mũi thấp hơn GROUND thì gập khuỷu nâng cả cẳng tay lẫn vũ khí
   * lên vừa đủ (cổ tay giữ nguyên nên cán vẫn nằm dọc lỗ nắm). Tung độ mũi khi cẳng tay xoay quanh khuỷu thêm góc d là
   * p cos d + q sin d nên giải thẳng được, liên tục theo khung. w pha theo mức vũ khí đang đứng yên trong tay.
   */
  private guardGround(w: number) {
    const fore = this.list[this.foreIdx], wb = this.list[this.weaponIdx];
    if (!fore || !wb?.sprite || fore.parent < 0) return;
    const G = GROUND * this.rigHeight, W = wb.world;
    const root = this.list[0]!.world;
    const tx = W.a * this.tipX + W.c * this.tipY + W.tx, ty = W.b * this.tipX + W.d * this.tipY + W.ty;
    // Người nhún nhảy (root y) thì mặt đất tính theo gót chân lúc đứng: root xuống thấp không nới thêm chỗ cho mũi.
    if (ty <= G) return;
    const F = fore.world, sg = F.a * F.d - F.b * F.c < 0 ? -1 : 1;
    const rx = (tx - F.tx) * sg, ry = ty - F.ty, R = Math.hypot(rx, ry);
    if (R < 1 || Math.abs(root.a) < 0.45) return;
    // Hướng mũi so với khuỷu: asin(ry / R); cần hạ xuống asin((G - khuỷu) / R), xoay ngược về phía trước (âm).
    const now = Math.atan2(ry, rx), top = clamp((G - F.ty) / R, -1, 1);
    const want = rx >= 0 ? Math.asin(top) : Math.PI - Math.asin(top);
    const d = clamp(wrap(want - now), -GROUND_MAX, GROUND_MAX) * w;
    fore.rot += d;
    this.place(fore);
    this.place(wb);
  }

  /** Đặt góc cho mọi lưới biến dạng theo tư thế của khung này (sau khi mọi xương đã dựng). */
  private applyWarps() {
    for (let i = 0; i < this.list.length; i++) {
      const bn = this.list[i]!, wp = bn.warp;
      if (!wp) continue;
      if (i === this.foreIdx) wp.set(this.handRot);
      else if (bn.sway) wp.set(bn.sway.off);
      else if (bn.def.name === 'frontLeg' || bn.def.name === 'backLeg') {
        const th = wrap(bn.rot - bn.restRot);
        wp.set(clamp((th < 0 ? -KNEE_FWD : KNEE_BACK) * th + bn.knee * DEG, 0, KNEE_MAX));
      }
    }
  }

  /** Dựng lò xo cho các xương có trong SPRINGS. Cung không có lò xo vũ khí (dây và mũi tên tính theo thân cung). */
  private initSprings() {
    const H = this.rigHeight;
    for (let i = 0; i < this.list.length; i++) {
      const bn = this.list[i]!, cfg = SPRINGS[bn.def.name];
      if (!cfg) continue;
      let lx = 0, ly = 0;
      if (i === this.weaponIdx) {
        if (!bn.sprite || this.bow) continue;
        lx = this.tipX; ly = this.tipY;
      } else if (i === this.backArmIdx) {
        lx = Math.cos(this.bUpAng) * this.bUpLen; ly = Math.sin(this.bUpAng) * this.bUpLen;
      } else if (i === this.backForeIdx) {
        lx = Math.cos(this.bForeAng) * this.bForeLen; ly = Math.sin(this.bForeAng) * this.bForeLen;
      } else {
        // Thân và đầu: khối nặng ở phía trên khớp; chân: bàn chân ở dưới khớp háng.
        ly = (bn.def.name === 'frontLeg' || bn.def.name === 'backLeg' ? 1 : -1) * (cfg.len ?? 0.2) * H;
      }
      if (Math.hypot(lx, ly) < 4) continue;
      const w = 2 * Math.PI * cfg.f;
      bn.spring = {
        lx, ly, k: w * w, c: 2 * cfg.z * w, max: cfg.max * DEG,
        qx: 0, qy: 0, vx: 0, vy: 0, tx: 0, ty: 0, off: 0, live: false, sign: 1
      };
    }
  }

  /**
   * Bước lò xo của một xương và trả góc lệch cục bộ (radian) cộng vào rot. Gọi sau khi x, y, rot, sx, sy theo khóa đã ghi vào
   * bn và xương cha đã dựng. dt = 0 (play, chớp) thì không mô phỏng, trả góc lệch đang có để tư thế không giật.
   */
  private springRot(bn: BoneNode, sp: Spring, dt: number): number {
    const P = bn.parent >= 0 ? this.list[bn.parent]!.world : null;
    const pa = P ? P.a : 1, pb = P ? P.b : 0, pc = P ? P.c : 0, pd = P ? P.d : 1, ptx = P ? P.tx : 0, pty = P ? P.ty : 0;
    const det = (pa * pd - pb * pc) * bn.sx * bn.sy;
    const sign = det < 0 ? -1 : 1;
    // Khớp và mút xương theo đúng animation, trong hệ con rối.
    const c = Math.cos(bn.rot), s = Math.sin(bn.rot), lx = sp.lx * bn.sx, ly = sp.ly * bn.sy;
    const ex = bn.x + c * lx - s * ly, ey = bn.y + s * lx + c * ly;
    const jx = pa * bn.x + pc * bn.y + ptx, jy = pb * bn.x + pd * bn.y + pty;
    const tx = pa * ex + pc * ey + ptx, ty = pb * ex + pd * ey + pty;
    const L = Math.hypot(tx - jx, ty - jy);
    // Người đang lật (root sx qua 0, định thức nhỏ hoặc vừa đổi dấu), khung nhảy cóc, lần đầu: đặt mút về đúng chỗ.
    if (!sp.live || dt > SPRING_JUMP || Math.abs(det) < 0.45 || sign !== sp.sign || L < 2) {
      sp.qx = tx; sp.qy = ty; sp.vx = 0; sp.vy = 0; sp.tx = tx; sp.ty = ty; sp.off = 0; sp.live = true; sp.sign = sign;
      return 0;
    }
    if (dt <= 0) return sp.off;
    const n = Math.ceil(dt / SPRING_STEP), h = dt / n;
    for (let i = 1; i <= n; i++) {
      const u = i / n, gx = sp.tx + (tx - sp.tx) * u, gy = sp.ty + (ty - sp.ty) * u;
      sp.vx += (sp.k * (gx - sp.qx) - sp.c * sp.vx) * h;
      sp.vy += (sp.k * (gy - sp.qy) - sp.c * sp.vy) * h;
      sp.qx += sp.vx * h; sp.qy += sp.vy * h;
    }
    sp.tx = tx; sp.ty = ty;
    // Mút chỉ xoay quanh khớp: kéo về đúng chiều dài xương, đổi ra góc lệch so với hướng của animation, kẹp trong max.
    const base = Math.atan2(ty - jy, tx - jx);
    let off = wrap(Math.atan2(sp.qy - jy, sp.qx - jx) - base);
    if (off > sp.max || off < -sp.max) {
      off = off > 0 ? sp.max : -sp.max;
      sp.vx *= 0.5; sp.vy *= 0.5;
    }
    sp.qx = jx + Math.cos(base + off) * L; sp.qy = jy + Math.sin(base + off) * L;
    sp.off = off * sign;
    return sp.off;
  }

  /**
   * Vệt nhòe vũ khí: khi cán xoay nhanh (vung chém, múa thương) vẽ thêm vài bản sao mờ của mảnh vũ khí lùi về phía nó vừa
   * đi qua, quanh nắm tay, đậm dần theo tốc độ. Cùng atlas nên vẫn chung batch. Vũ khí đang giấu sau thân (behind) thì tắt.
   */
  private applySmear(dt: number) {
    const bn = this.list[this.weaponIdx]!, W = bn.world;
    const det = W.a * W.d - W.b * W.c;
    const ang = Math.atan2(W.b, W.a);
    if (dt > 0 && dt <= SPRING_JUMP && !Number.isNaN(this.wAng) && Math.abs(det) > 0.45) {
      this.wOmega += (wrap(ang - this.wAng) / dt - this.wOmega) * 0.6;
    } else if (dt > 0) this.wOmega = 0;
    if (dt > 0) this.wAng = Math.abs(det) > 0.45 ? ang : NaN;
    const sp = Math.abs(this.wOmega);
    const a = motionFlags.smear && !bn.behind ? clamp((sp - SMEAR_LO) / (SMEAR_HI - SMEAR_LO), 0, 1) : 0;
    const show = a > 0.02;
    if (show !== this.smearOn) {
      this.smearOn = show;
      if (!show) for (const s of this.smear) s.alpha = 0;
    }
    if (!show) return;
    const m = this.tmp, px = -bn.def.pivot[0], py = -bn.def.pivot[1], dir = this.wOmega > 0 ? -1 : 1;
    for (let i = 0; i < this.smear.length; i++) {
      const s = this.smear[i]!;
      const th = dir * Math.min(sp * SMEAR_DT, SMEAR_MAX) * (i + 1), co = Math.cos(th), si = Math.sin(th);
      m.a = co * W.a - si * W.b; m.b = si * W.a + co * W.b;
      m.c = co * W.c - si * W.d; m.d = si * W.c + co * W.d;
      m.tx = m.a * px + m.c * py + W.tx;
      m.ty = m.b * px + m.d * py + W.ty;
      // Đổi alpha làm Pixi dựng lại ma trận từ position, nên đặt alpha trước rồi mới ghi ma trận.
      s.alpha = a * SMEAR_ALPHA[i]!;
      setLocal(s, m);
    }
  }

  /**
   * Cung: tay sau móc giữa dây (IK, pha theo nock), kéo lùi vuông góc với dây (pull x bow.draw); vẽ dây hai đoạn tới nắm
   * đấm và mũi tên khi đang giữ, dây thẳng hoặc đang rung khi không giữ. Trả true khi vừa móc hoặc vừa buông (đổi thứ tự vẽ).
   */
  private applyBow(): boolean {
    const bw = this.bow!, g = this.bowG!, H = this.rigHeight;
    const W = this.list[this.weaponIdx]!.world;
    const s = Math.hypot(W.a, W.b) || 1;
    const tx = W.a * this.bTopX + W.c * this.bTopY + W.tx, ty = W.b * this.bTopX + W.d * this.bTopY + W.ty;
    const bx = W.a * this.bBotX + W.c * this.bBotY + W.tx, by = W.b * this.bBotX + W.d * this.bBotY + W.ty;
    const mx = (tx + bx) / 2, my = (ty + by) / 2;
    const sl = Math.hypot(bx - tx, by - ty) || 1;
    const ux = (bx - tx) / sl, uy = (by - ty) / sl;      // dọc dây, từ đầu trên xuống đầu dưới
    // Hướng về phía người bắn: từ chỗ cầm (gốc xương weapon) tới giữa dây, bỏ thành phần dọc dây.
    let nx = mx - W.tx, ny = my - W.ty;
    const along = nx * ux + ny * uy;
    nx -= along * ux; ny -= along * uy;
    const nl = Math.hypot(nx, ny);
    if (nl > 1e-3) { nx /= nl; ny /= nl; } else { nx = -uy; ny = ux; }
    const draw = bw.draw * s;
    const a = this.anim, t = this.time;
    const w = a.nock ? clamp(sample(a.nock, t), 0, 1) : 0;
    const p = a.pull ? clamp(sample(a.pull, t), 0, 1) : 0;
    if (w > 0.001) this.solveDrawHand(mx + nx * p * draw, my + ny * p * draw, w, nx, ny);
    const held = w >= 0.5;
    let vx: number, vy: number;
    if (held) {
      // Dây theo đúng tâm nắm đấm (IK có thể hụt tầm: dây vẫn nằm trong tay).
      const B = this.list[this.backForeIdx]!.world;
      const hx = Math.cos(this.bForeAng) * this.bForeLen, hy = Math.sin(this.bForeAng) * this.bForeLen;
      vx = B.a * hx + B.c * hy + B.tx; vy = B.b * hx + B.d * hy + B.ty;
    } else {
      // Rung sau khi buông: tìm lần buông gần nhất trong khóa nock (khóa >= 0,5 rồi < 0,5).
      let d = 0;
      const ks = a.nock;
      if (ks) {
        for (let i = ks.length - 1; i >= 1; i--) {
          const k0 = ks[i - 1]!, k1 = ks[i]!;
          if (k1.t > t || !(k0.v >= 0.5 && k1.v < 0.5)) continue;
          const rt = t - k1.t;
          if (rt < BOW_RING) {
            const d0 = (a.pull ? clamp(sample(a.pull, k0.t), 0, 1) : 0) * draw;
            d = d0 * Math.exp(-BOW_DECAY * rt) * Math.cos(2 * Math.PI * BOW_HZ * rt);
            if (d < 0) d *= BOW_OVER;
          }
          break;
        }
      }
      vx = mx + nx * d; vy = my + ny * d;
    }
    // Mũi tên tựa trên nắm tay cầm cung (hơi trên tâm cán), chĩa từ dây qua chỗ cầm; dài tính theo lúc kéo căng.
    const rx = W.tx - ux * ARROW_REST * H * s, ry = W.ty - uy * ARROW_REST * H * s;
    const fx = mx + nx * draw, fy = my + ny * draw;
    const len = bw.arrow?.length ? bw.arrow.length * s : Math.hypot(rx - fx, ry - fy) + ARROW_OVER * H * s;
    {
      const dl = Math.hypot(rx - fx, ry - fy) || 1;
      this.muzzleX = fx + ((rx - fx) / dl) * (len + ARROW_HEAD * H * s);
      this.muzzleY = fy + ((ry - fy) / dl) * (len + ARROW_HEAD * H * s);
    }
    const ww = (bw.width ?? 6) * s;
    g.clear();
    g.moveTo(tx, ty).lineTo(vx, vy).lineTo(bx, by).stroke({ width: ww, color: bw.color ?? '#2a2420', cap: 'round', join: 'round' });
    g.moveTo(tx, ty).lineTo(vx, vy).lineTo(bx, by).stroke({ width: ww * 0.4, color: bw.core ?? '#968d80', cap: 'round', join: 'round' });
    if (held && p > 0.02) this.drawArrow(g, vx, vy, rx, ry, len, H * s);
    const changed = held !== this.bowHeld;
    this.bowHeld = held;
    return changed;
  }

  /** Mũi tên từ đuôi (vx, vy) chĩa về (rx, ry), dài len; h là chiều cao rig đã nhân tỉ lệ. Viền mực như mọi mảnh. */
  private drawArrow(g: Graphics, vx: number, vy: number, rx: number, ry: number, len: number, h: number) {
    const ar = this.bow!.arrow;
    const dl = Math.hypot(rx - vx, ry - vy) || 1;
    const dx = (rx - vx) / dl, dy = (ry - vy) / dl, px = -dy, py = dx;
    const ex = vx + dx * len, ey = vy + dy * len;
    const ink = this.bow!.color ?? '#2a2420';
    const sw = ARROW_W * h, hl = ARROW_HEAD * h, hw = hl * 0.42, fl = ARROW_FLETCH * h, fw = sw * 1.05;
    g.moveTo(vx, vy).lineTo(ex, ey).stroke({ width: sw, color: ink, cap: 'round' });
    g.moveTo(vx, vy).lineTo(ex, ey).stroke({ width: sw * 0.45, color: ar?.shaft ?? '#8a6a44', cap: 'round' });
    for (let side = 1; side >= -1; side -= 2) {
      const ox = px * fw * side, oy = py * fw * side;
      g.poly([vx + dx * sw * 0.3, vy + dy * sw * 0.3, vx + dx * fl, vy + dy * fl,
        vx + dx * fl * 0.8 + ox, vy + dy * fl * 0.8 + oy, vx - dx * sw * 0.3 + ox, vy - dy * sw * 0.3 + oy])
        .fill(ar?.fletch ?? '#d9cfb4').stroke({ width: sw * 0.3, color: ink, join: 'round' });
    }
    g.poly([ex + dx * hl, ey + dy * hl, ex + px * hw, ey + py * hw, ex - px * hw, ey - py * hw])
      .fill(ar?.head ?? '#8e9399').stroke({ width: sw * 0.35, color: ink, join: 'round' });
  }

  /**
   * Tay sau móc dây cung: IK hai đoạn để tâm nắm đấm tới (tx, ty), khuỷu chọn phía lùi về sau (theo hướng kéo n), như người
   * giương cung khuỷu ngang vai. w pha giữa góc theo khóa (0) và góc IK (1).
   */
  private solveDrawHand(tx: number, ty: number, w: number, nx: number, ny: number) {
    const ba = this.list[this.backArmIdx]!, bf = this.list[this.backForeIdx]!;
    const P = ba.parent >= 0 ? this.list[ba.parent]!.world : null;
    const sx0 = ba.world.tx, sy0 = ba.world.ty;
    const L1 = this.bUpLen, L2 = this.bForeLen;
    const dx = tx - sx0, dy = ty - sy0;
    const dist = clamp(Math.hypot(dx, dy), Math.abs(L1 - L2) + 1, L1 + L2 - 1);
    const base = Math.atan2(dy, dx);
    const A = Math.acos(clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1));
    const e1 = base + A, e2 = base - A;
    const up = Math.cos(e1) * nx + Math.sin(e1) * ny >= Math.cos(e2) * nx + Math.sin(e2) * ny ? e1 : e2;
    const ex = sx0 + Math.cos(up) * L1, ey = sy0 + Math.sin(up) * L1;
    const foreDir = Math.atan2(ty - ey, tx - ex);
    const thP = P ? Math.atan2(P.b, P.a) : 0;
    const r1 = up - this.bUpAng - thP;
    const r2 = foreDir - this.bForeAng - (up - this.bUpAng);
    ba.rot += w * wrap(r1 - ba.rot);
    bf.rot += w * wrap(r2 - bf.rot);
    this.place(ba);
    this.place(bf);
  }

  /** Dựng ma trận cục bộ, thế giới và đặt ảnh của một xương từ biến đổi đã ghi (cha phải dựng trước). */
  private place(bn: BoneNode) {
    bn.local.setTransform(bn.x, bn.y, 0, 0, bn.sx, bn.sy, bn.rot, 0, 0);
    if (bn.parent < 0) bn.world.copyFrom(bn.local);
    else bn.world.copyFrom(this.list[bn.parent]!.world).append(bn.local);
    if (this.wSquash !== 1 && bn === this.list[this.weaponIdx]) {
      // Đang xoay người: vũ khí co bề ngang quanh nắm tay theo góc xoay (thân thì giữ bề dày).
      bn.world.a *= this.wSquash; bn.world.c *= this.wSquash;
    }
    const s = bn.sprite;
    if (s) {
      // Ảnh đặt sao cho điểm xoay (pivot) của mảnh trùng gốc xương: world nhân phép dời (-pivot).
      const w = bn.world, m = this.tmp, px = -bn.def.pivot[0], py = -bn.def.pivot[1];
      m.a = w.a; m.b = w.b; m.c = w.c; m.d = w.d;
      m.tx = w.a * px + w.c * py + w.tx;
      m.ty = w.b * px + w.d * py + w.ty;
      setLocal(s, m);
      if (bn.flash?.visible) setLocal(bn.flash, m);
      if (bn.over) {
        for (const o of bn.over) {
          const qx = o.ox + px, qy = o.oy + py;
          m.tx = w.a * qx + w.c * qy + w.tx;
          m.ty = w.b * qx + w.d * qy + w.ty;
          setLocal(o.s, m);
        }
      }
    }
  }

  /**
   * Cẳng tay cho hướng cán mong muốn: cán phải lệch cẳng tay đúng góc nắm của art gốc, phần còn thiếu dồn vào cổ tay (tối đa
   * WRIST_MAX), khuỷu chỉ gập về trước. Trả góc cục bộ của frontFore; độ bẻ cổ tay ghi vào this.wrist cho xương weapon.
   */
  private solveFore(aim: Key[]): number {
    const arm = this.list[this.armIdx];
    if (this.torsoIdx < 0 || !arm) return 0;
    // Tính trong hệ thân (aim định nghĩa theo thân, bắp tay là con của thân). Bản cũ tính góc thế giới từ ma trận thân: khi
    // root sx đi qua 0 (giả xoay người) ma trận gần suy biến, góc đo được loạn, tay nhảy gần nửa vòng trong một khung.
    const thT = 0;
    const thA = arm.rot;
    const S = this.gShaft + sample(aim, this.timeFor('weapon')) * DEG + thT;   // hướng cán mong muốn
    const U = this.gUpper + thA;                                              // hướng bắp tay
    const grip = this.gShaft - this.gFore;                                    // góc cán so với cẳng tay lúc nghỉ
    // Độ gập cần có: lấy phần còn lại sau khi vai bù (shoulderFix, liên tục qua khung), không thì gói về ±180 như cũ.
    const need = this.needOk ? this.needLeft : wrap(S - grip - U);
    const bend = clamp(need, BEND_MIN, 0);                                    // khuỷu chỉ gập về trước
    this.wrist = clamp(need - bend, -WRIST_MAX, WRIST_MAX);
    return U + bend - this.gFore - thA;
  }

  /**
   * Góc vai cần xoay thêm (radian) để cẳng tay đặt được theo aim mà cổ tay không bẻ quá WRIST_SOFT: khuỷu chỉ gập về trước
   * (0 đến BEND_MIN), nên khi cẳng tay cần duỗi quá thẳng hoặc gập quá mức thì phần dư chuyển sang vai (tối đa
   * SHOULDER_FIX_MAX). Cùng hệ góc với solveFore (bắp tay đã dựng theo khóa); ghi phần còn lại cho solveFore.
   */
  private shoulderFix(aim: Key[], arm: BoneNode): number {
    if (this.torsoIdx < 0 || this.foreIdx < 0) return 0;
    // Hệ thân như solveFore: không đọc góc thế giới (suy biến khi root sx qua 0).
    const S = this.gShaft + sample(aim, this.timeFor('weapon')) * DEG;
    const thA = arm.rot;
    let need = wrap(S - (this.gShaft - this.gFore) - (this.gUpper + thA));     // độ gập khuỷu cần có
    if (!Number.isNaN(this.needPrev)) need += 2 * Math.PI * Math.round((this.needPrev - need) / (2 * Math.PI));
    this.needPrev = need;
    const fix = clamp(need > WRIST_SOFT ? need - WRIST_SOFT : need < BEND_MIN - WRIST_SOFT ? need - (BEND_MIN - WRIST_SOFT) : 0,
      -SHOULDER_FIX_MAX, SHOULDER_FIX_MAX);
    this.needLeft = need - fix;
    this.needOk = true;
    return fix;
  }

  /**
   * Kênh bend: góc khuỷu tuyệt đối (độ, 0 là duỗi thẳng, âm là gập về trước), giống nhau ở mọi tướng dù lúc nghỉ mỗi tướng
   * gập một kiểu. Khóa đầu và cuối là tư thế nghỉ của tướng. Trả góc cục bộ của cẳng tay.
   */
  private bendRot(bn: BoneNode, frontSide: boolean, keys: Key[]): number {
    const up = frontSide ? this.gUpper : this.bUpAng, fo = frontSide ? this.gFore : this.bForeAng;
    const rest = (bn.restRot + fo - up) / DEG;
    const t = this.timeFor(bn.def.name);
    const b = clamp(this.anim.hold ? sample(keys, t) : sampleRest(keys, t, rest), BEND_LO, BEND_HI);
    return b * DEG + up - fo;
  }

  /** Độ nắm của tay kia khi vũ khí có spin: 1 khi cán đúng góc cầm và đứng yên, 0 khi đang quay hoặc lệch xa. */
  private spinHold(spin: Key[]): number {
    const t = this.timeFor('weapon');
    const s = sample(spin, t);
    const off = Math.abs(wrap(s * DEG)) / DEG;
    const v = Math.abs(sample(spin, t + 0.04) - sample(spin, t - 0.04));
    return clamp(1 - off / SPIN_HOLD, 0, 1) * clamp(1 - v / SPIN_FAST, 0, 1);
  }

  /**
   * Nắm cán hai tay: giải IK hai đoạn cho tay sau để tâm nắm đấm nằm trên cán, dưới tay cầm một khoảng (dò vài khoảng để
   * tay với tới), khuỷu chĩa xuống. w pha giữa góc theo khóa (0) và góc IK (1).
   */
  private solveBackHand(w: number) {
    const W = this.list[this.weaponIdx]!.world;
    const ba = this.list[this.backArmIdx]!, bf = this.list[this.backForeIdx]!;
    const P = ba.parent >= 0 ? this.list[ba.parent]!.world : null;
    const len = Math.hypot(this.tipX, this.tipY) || 1;
    const ux = -this.tipX / len, uy = -this.tipY / len;     // hướng về đuôi cán trong hệ xương weapon
    const H = this.rigHeight;
    const room = this.butt - this.slideDist - 0.03 * H;    // phần cán còn lại dưới nắm tay
    // Tay cầm đã trượt sát đuôi cán (nắm gốc tre như cầm chày) thì tay kia nắm phía trên, về phía mũi.
    const below = room >= 0.09 * H;
    let sx0 = ba.world.tx, sy0 = ba.world.ty;               // vai
    const L1 = this.bUpLen, L2 = this.bForeLen, reach = L1 + L2 - 1;
    let bestD = Infinity, tx = 0, ty = 0;
    for (let k = 0; k < SPAN_TRY.length; k++) {
      // Thử 0,17 rồi 0,21; 0,13; 0,25; 0,29 chiều cao: lấy khoảng đầu tiên với tới được, không thì khoảng gần vai nhất.
      const want = H * (GRIP2_SPAN + SPAN_TRY[k]!);
      const d = below ? this.slideDist + clamp(want, 0.09 * H, room) : this.slideDist - want;
      const px = W.a * ux * d + W.c * uy * d + W.tx, py = W.b * ux * d + W.d * uy * d + W.ty;
      const dist = Math.hypot(px - sx0, py - sy0);
      if (dist <= reach) { tx = px; ty = py; bestD = 0; break; }
      if (dist < bestD) { bestD = dist; tx = px; ty = py; }
    }
    if (bestD > 0 && P) {
      // Hụt tầm: vai sau nhích về phía cán (tối đa SHOULDER_REACH chiều cao), như người xoay vai với tay qua thân.
      const shift = Math.min(bestD - reach + 2, SHOULDER_REACH * H) * w;
      const wx = ((tx - sx0) / bestD) * shift, wy = ((ty - sy0) / bestD) * shift;
      const det = P.a * P.d - P.b * P.c || 1;
      ba.x += (P.d * wx - P.c * wy) / det;
      ba.y += (P.a * wy - P.b * wx) / det;
      this.place(ba);
      sx0 = ba.world.tx; sy0 = ba.world.ty;
    }
    const dx = tx - sx0, dy = ty - sy0;
    const dist = clamp(Math.hypot(dx, dy), Math.abs(L1 - L2) + 1, reach);
    const base = Math.atan2(dy, dx);
    const A = Math.acos(clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1));
    // Hai nghiệm khuỷu: chọn khuỷu thấp hơn (y lớn hơn), như tay nắm cán trước bụng.
    const e1 = base + A, e2 = base - A;
    const up = Math.sin(e1) >= Math.sin(e2) ? e1 : e2;
    const ex = sx0 + Math.cos(up) * L1, ey = sy0 + Math.sin(up) * L1;
    const foreDir = Math.atan2(ty - ey, tx - ex);
    const thP = P ? Math.atan2(P.b, P.a) : 0;
    const r1 = up - this.bUpAng - thP;                      // góc cục bộ của bắp tay
    const r2 = foreDir - this.bForeAng - (up - this.bUpAng); // góc cục bộ của cẳng tay (so với bắp tay)
    ba.rot += w * wrap(r1 - ba.rot);
    bf.rot += w * wrap(r2 - bf.rot);
    this.place(ba);
    this.place(bf);
  }

  /** Thứ tự vẽ: mảnh ở 2k, bóng trắng của nó ở 2k+1; nhánh đang ở kênh front cộng thêm FRONT_Z, nắm tay nắm cán TOP_Z. */
  private setZ() {
    const torso = this.list[this.torsoIdx];
    for (const bn of this.list) {
      let z = bn.drawIndex * 2;
      // Kênh behind (weapon): ngay dưới thân; bóng chớp và mảnh phủ chen giữa, vẫn dưới thân.
      const under = bn.behind && !!torso;
      if (under) z = torso!.drawIndex * 2 - 0.6;
      else if (bn.top) z += TOP_Z;
      else if (bn.front) z += FRONT_Z;
      else if (!bn.stay) for (let j = bn.parent; j >= 0; j = this.list[j]!.parent) if (this.list[j]!.front) { z += FRONT_Z; break; }
      if (bn.sprite) bn.sprite.zIndex = z;
      if (bn.flash) bn.flash.zIndex = z + (under ? 0.2 : 1);
      if (bn.over) for (const o of bn.over) o.s.zIndex = z + (under ? 0.1 : 0.5);
      // Vệt nhòe nằm ngay dưới mảnh vũ khí (nắm tay vẫn đè lên cán).
      if (bn === this.list[this.weaponIdx]) for (let i = 0; i < this.smear.length; i++) this.smear[i]!.zIndex = z - 0.3 - i * 0.02;
    }
    // Miếng che vai: ngay trên bắp tay cầm vũ khí (và bóng chớp của nó), dưới cẳng tay và vũ khí đang nhấc.
    const arm = this.list[this.armIdx];
    if (this.cover && arm?.sprite) {
      this.cover.zIndex = arm.sprite.zIndex + 1.2;
      if (this.coverFlash) this.coverFlash.zIndex = arm.sprite.zIndex + 1.3;
    }
    if (this.prop) this.prop.zIndex = (this.list[this.foreIdx]?.sprite?.zIndex ?? 0) + (this.propOver ? 0.7 : -0.7);
    // Dây cung: lúc nghỉ ngay dưới thân cung (nắm tay cầm cung che chỗ dây đi qua); đang giữ thì ngay dưới nắm đấm tay sau,
    // nên dây và mũi tên vẽ trên đầu, thân mà nắm đấm vẫn đè lên đuôi tên.
    if (this.bowG) {
      const ref = this.list[this.bowHeld ? this.backForeIdx : this.weaponIdx]!.sprite;
      this.bowG.zIndex = (ref?.zIndex ?? 0) - 0.5;
    }
    this.sortChildren();
  }
}

/** Bóng của một con rối (createGhost): giữ danh sách mảnh theo thứ tự xương, vì thứ tự con của Container đổi khi xếp z. */
export class PuppetGhost extends Container {
  readonly parts: Sprite[] = [];
  /** createGhostFrom: chỉ số xương của từng mảnh (bóng có thể thiếu mảnh). createGhost không dùng. */
  readonly idx: number[] = [];
}

/** Kiểu bóng mờ đuổi theo (fx afterimage của vfx). Thời gian tính theo thời gian trận. */
export interface AfterimageOpts {
  /** Số bóng sinh ra trong một lần gọi. */
  count: number;
  /** Giây giữa hai bóng. */
  interval: number;
  /** Độ đậm lúc sinh, mờ dần về 0 trong life giây. */
  alpha: number;
  color: ColorSource;
  /** Giây một bóng tồn tại. */
  life: number;
  /** 'add' cho bóng phát sáng trên nền tối; mặc định 'normal' (bóng màu đặc, nửa trong). */
  blend?: 'add' | 'normal';
}

/** Chỗ đặt bóng lúc sinh, trong hệ của layer chứa bóng (thường là layer tướng, xếp theo zIndex). */
export interface GhostPlacement { x: number; y: number; sx: number; sy: number; z: number }

/**
 * Bóng mờ đuổi theo: mỗi interval chép tư thế con rối vào một bóng đứng yên tại chỗ, bóng mờ dần trong life giây. Pool
 * dựng dần tới cap bóng rồi dùng lại, update không cấp phát.
 */
export class Afterimage {
  private pool: PuppetGhost[] = [];
  private age: Float32Array;
  private span: Float32Array;
  private peak: Float32Array;
  private left = 0;
  private timer = 0;
  private interval = 0.05;
  private alpha = 0.5;
  private life = 0.3;
  private color: ColorSource = 0xffffff;
  private blend: 'add' | 'normal' = 'normal';

  constructor(private puppet: Puppet, private layer: Container, private cap = 10) {
    this.age = new Float32Array(cap);
    this.span = new Float32Array(cap);
    this.peak = new Float32Array(cap);
  }

  /** Bắt đầu một loạt bóng; loạt cũ chưa sinh hết thì bị thay. Bóng đầu sinh ngay ở update kế tiếp. */
  start(o: AfterimageOpts) {
    this.left = clamp(Math.round(o.count), 0, this.cap);
    this.interval = Math.max(0.01, o.interval);
    this.alpha = clamp(o.alpha, 0, 1);
    this.life = Math.max(0.02, o.life);
    this.color = o.color;
    this.blend = o.blend ?? 'normal';
    this.timer = 0;
  }

  /** Còn bóng đang hiện hoặc chờ sinh. */
  get active() { return this.left > 0 || this.pool.some(g => g.visible); }

  update(dt: number, at: GhostPlacement) {
    if (this.left > 0) {
      this.timer -= dt;
      while (this.left > 0 && this.timer <= 0) {
        this.spawn(at);
        this.left--;
        this.timer += this.interval;
      }
    }
    for (let i = 0; i < this.pool.length; i++) {
      const g = this.pool[i]!;
      if (!g.visible) continue;
      this.age[i]! += dt;
      const u = this.age[i]! / this.span[i]!;
      if (u >= 1) g.visible = false;
      else g.alpha = this.peak[i]! * (1 - u) * (1 - u * 0.3);
    }
  }

  private spawn(at: GhostPlacement) {
    let i = this.pool.findIndex(g => !g.visible);
    if (i < 0) {
      if (this.pool.length < this.cap) {
        const g = this.puppet.createGhost();
        g.visible = false;
        this.layer.addChild(g);
        this.pool.push(g);
        i = this.pool.length - 1;
      } else {
        // Hết chỗ: dùng lại bóng già nhất.
        i = 0;
        for (let j = 1; j < this.pool.length; j++) if (this.age[j]! > this.age[i]!) i = j;
      }
    }
    const g = this.pool[i]!;
    this.puppet.copyPose(g);
    g.position.set(at.x, at.y);
    g.scale.set(at.sx, at.sy);
    g.zIndex = at.z;
    g.tint = this.color;
    g.blendMode = this.blend;
    g.alpha = this.alpha;
    g.visible = true;
    this.age[i] = 0;
    this.span[i] = this.life;
    this.peak[i] = this.alpha;
  }

  clear() {
    this.left = 0;
    for (const g of this.pool) g.visible = false;
  }

  destroy() {
    for (const g of this.pool) g.destroy({ children: true });
    this.pool.length = 0;
  }
}
