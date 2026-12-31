// Hằng số của trận hỗn chiến và vài hàm hình học nhỏ dùng chung giữa các module battle/.
import { colOf, rowOf } from '../formation';
import type { HeroDef } from '../types';

// Nhịp trận
export const TICK = 0.05;                 // giây mỗi bước
export const DEFAULT_MAX_TIME = 90;       // hết giờ: bên phòng thủ thắng
export const DEFAULT_BOSS_TIME = 60;      // chế độ boss: trận cố định 60 giây
export const ROUND_SEC = 4;               // một "hiệp" quy đổi, cho buff tính theo lượt, hồi máu định kỳ, sát thương tăng dần
export const CC_SEC_PER_TURN = 1.6;       // choáng, câm lặng 1 lượt = 1,6 giây
export const ATTACK_INTERVAL = 1.45;      // giây giữa hai đòn thường ở tốc độ 100
export const RECOVER = 0.22;              // đứng thu đòn sau khi chạm, không di chuyển
export const DEFAULT_CAST = { melee: 0.25, ranged: 0.28, ult: 0.5 };
export const PROJECTILE_SPEED = 950;      // px/giây
export const RAMP_SKIP_SEC = 1.1;         // thời gian "ăn cơm" của nội tại rampAtk
export const ULT_GAP = 0.7;               // hai tuyệt kỹ (cả hai phe) cách nhau ít nhất chừng này, để cut-in không dồn cục
export const TC_STAGGER = 0.5;            // UR thứ k (theo ô) cùng phe tung chiêu Siêu Việt lần đầu muộn hơn k × chừng này, để không dồn cùng khung
export const RETARGET = 2.5;              // giây giữa hai lần chọn lại mục tiêu
export const SELF_DEFENSE = 110;          // địch áp sát trong bán kính này thì quay sang đánh nó, bỏ mục tiêu ở xa

// Vị trí
export const ATTACK_RANGE = 430;          // đòn thường đánh xa chỉ chọn địch trong tầm này; không ai trong tầm thì bắn kẻ gần nhất
export const TAUNT_BONUS = 150;           // cận chiến coi tướng đỡ đòn gần hơn thật chừng này px (hút đòn)
export const LEAP_DELAY = 0.6;            // sát thủ nhảy vào hàng sau địch sau chừng này giây
export const LEAP_SPEED = 1300;           // px/giây
export const DASH_SPEED = 1500;           // lướt áp sát để tung tuyệt kỹ cận chiến
export const ULT_DASH_RANGE = 300;        // mục tiêu xa hơn tầm chém nhưng trong tầm này thì lướt tới
export const DASH_COOLDOWN = 1.5;
export const KNOCKBACK = 70;              // tuyệt kỹ cận chiến hất văng mặc định (px), boss chỉ bị một nửa
export const KNOCK_TIME = 0.3;
export const GUARD_RANGE = 320;           // Tam Tài: người đứng trước chỉ đỡ thay khi còn đứng gần người phía sau
export const BOND_RAGE = 15;              // một người trong duyên tung tuyệt kỹ, mỗi người còn lại được chừng này nộ
export const HOLD_RADIUS = 220;           // cận chiến giữ hậu ra tay khi địch tới gần chừng này
export const HOLD_MAX = 10;               // giữ hậu lâu nhất chừng này giây rồi mới lao lên

// Nộ và sát thương
export const START_RAGE = 15;
export const RAGE_PER_ATTACK = 10;
export const RAGE_WHEN_HIT = 3;
export const ULT_RAGE = 100;
export const HP_SCALE = 3.6;              // máu trong trận hỗn chiến (đánh liên tục) nhân thêm để trận dài vừa xem
export const DEF_K = 900;                 // sát thương nhân (1 - def / (def + K)), K = DEF_K tới cấp DEF_K_LEVEL (xem defK ở effects.ts)
/**
 * Cấp bên đánh trên mức này thì K nhân (hệ số cấp / hệ số cấp ở mức này) mũ DEF_K_POW. Thủ lớn theo
 * cấp, sao và đồ, nên với K cố định phần chặn của trận ngang sức leo từ 85% ở cấp 100 lên 96% ở cấp 220, soi gương cuối game hết
 * giờ 100% và Đấu trường (giảm 80% thủ) cuối game hết giờ khoảng một nửa. Từ cấp 140 tới 220 Thủ đội mẫu tăng 2,67 lần khi hệ số
 * cấp tăng 1,53 lần, tức mũ 2,3: K theo cấp giữ phần chặn quanh mức cấp 140 (khoảng 89 đến 90%, Đấu trường khoảng 63%).
 * Cấp 140 trở xuống không đổi gì (bot 30 và 49 ngày, chiến dịch, mọi mẫu đo tới ngày 60).
 */
export const DEF_K_LEVEL = 140;
export const DEF_K_POW = 2.3;
/**
 * Hăng máu: trận campaign, arena có tướng trên cấp SURGE_LEVEL kéo quá SURGE_START giây thì từ đó cứ
 * SURGE_EVERY giây lên một nấc; nấc n nhân mọi sát thương (1 + SURGE_DMG × n) và mọi hồi máu, khiên 1 / (1 + SURGE_HEAL × n). Trận
 * xong trước SURGE_START, hay không ai trên SURGE_LEVEL, giữ nguyên từng con số (không gọi rng, hệ số đúng bằng 1). Cuối game Thủ
 * chặn khoảng 90% còn hồi, khiên bù gần hết nên trận soi gương hết giờ; hăng máu làm trận dài dứt khoát mà không đụng đường cong
 * cấp, đồ. Ngưỡng cấp như DEF_K_LEVEL: bỏ ngưỡng thì 12 test cân bằng đầu và giữa game đỏ (chiến dịch ngày 3, Tinh Anh, Tháp, câu
 * đố, Linh Thú...) vì trận ở đó đã dò quanh 30 tới 50 giây.
 */
export const SURGE_LEVEL = 140;
export const SURGE_START = 30;
export const SURGE_EVERY = 5;
export const SURGE_DMG = 0.3;
export const SURGE_HEAL = 0.3;
export const CRIT_MULT = 1.6;
export const COUNTER_MULT = 1.15;
export const MAX_DODGE = 0.6;

// Sân đấu (đơn vị pixel logic của màn dọc 720x1280)
export const FIELD = {
  w: 720, h: 1280,
  minX: 70, maxX: 650, minY: 230, maxY: 1110,
  cols: [190, 360, 530] as const,
  /** Hàng 0 là hàng trước. Ta ở dưới, địch ở trên. */
  rows: [[790, 920, 1050], [560, 430, 300]] as const
};

/**
 * Chỗ đứng của Linh Thú theo phe [ta, địch]: sau hàng cuối, ta góc dưới trái, địch góc trên phải (tránh nút x2, Tự động
 * nhãn ải; soát ở trận thật 390x844). Luật chọn mục tiêu
 * của chiêu Linh Thú đo từ điểm này; client vẽ Linh Thú (chân hoặc tâm mây) đúng điểm này.
 */
export const PET_POS: readonly [{ x: number; y: number }, { x: number; y: number }] = [{ x: 125, y: 1170 }, { x: 605, y: 215 }];
export const MELEE_REACH = 86;            // khoảng cách tâm lúc đứng chém (tướng cao 136 px logic)
export const RANGED_REACH = 360;          // đánh xa đứng cách địch gần nhất chừng này
export const BODY_RADIUS = 27;
export const CLEAVE_RADIUS = 150;         // frontRow: chém lan quanh mục tiêu
export const BLAST_RADIUS = 170;          // backRow: nổ quanh địch sâu nhất
export const LINE_WIDTH = 70;             // column: bề ngang đường thẳng
export const LINE_LENGTH = 560;
export const DASH_BEYOND = 70;            // dashThrough: dừng sau địch đứng sâu nhất trên đường lướt chừng này px
export const DASH_THROUGH_SPEED = 1700;   // dashThrough: px/giây (thời gian lướt kẹp 0,15 tới 0,4 giây)

export const MELEE_ROLES: ReadonlySet<string> = new Set(['tank', 'warrior', 'assassin']);
export const MOVE_MULT: Readonly<Record<string, number>> = { assassin: 1.35, tank: 0.9 };

export function startPos(side: 0 | 1, cell: number) {
  return { x: FIELD.cols[colOf(cell)]!, y: FIELD.rows[side][rowOf(cell)]! };
}

export function isMelee(def: HeroDef) {
  return (def.range ?? (MELEE_ROLES.has(def.role) ? 'melee' : 'ranged')) === 'melee';
}

export function clamp(v: number, a: number, b: number) { return v < a ? a : v > b ? b : v; }

/**
 * Khoảng cách: dùng Math.sqrt (chuẩn ECMAScript buộc làm tròn đúng nên V8 và JavaScriptCore ra cùng bit), không dùng Math.hypot
 * (mỗi engine được tự chọn thuật toán, trận trên iOS có thể lệch với server chạy V8).
 */
export function dist(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = a.x - b.x, dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * x mũ p (x > 0, p >= 0) chỉ bằng nhân và Math.sqrt nên ra cùng bit trên mọi engine (Math.pow thì mỗi engine được làm tròn
 * khác nhau). Phần nguyên nhân dồn bình phương; phần lẻ đọc từng bit nhị phân: bit thứ i bật thì nhân x mũ (1 / 2^i), lấy
 * bằng căn bậc hai i lần. Đọc hết 52 bit nên lệch so với Math.pow chỉ cỡ sai số làm tròn (đo ở test sim).
 */
export function powDet(x: number, p: number): number {
  let n = Math.floor(p);
  let f = p - n;
  let r = 1, base = x;
  while (n > 0) {
    if (n & 1) r *= base;
    base *= base;
    n >>= 1;
  }
  let s = x;
  for (let i = 0; i < 52 && f > 0; i++) {
    s = Math.sqrt(s);
    f *= 2;
    if (f >= 1) { r *= s; f -= 1; }
  }
  return r;
}
