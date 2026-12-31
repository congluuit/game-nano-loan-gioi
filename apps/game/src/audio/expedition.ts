// Tiếng Đi Công Tác, Cộng Hưởng, Bảo Vật, Siêu Việt. Màn Đi Công Tác (screens/Expedition.tsx),
// màn Cộng Hưởng (screens/Resonance.tsx), tab Bảo Vật và phần Siêu Việt ở Tướng chi tiết, trận (chiêu Siêu Việt) gọi các hàm
// này. Âm sinh bằng code (recipes.ts, nhóm ex_*, rs_*, bv_*, sv_*): tông ấm, nhạc cụ cổ (trống cái, chiêng, mõ, phách, đàn
// tranh, kèn bầu), không còi điện tử. claimPlan, upgradePlan, transcendPlan và các hàm hạ nhạc là phần thuần (test và trang
// thử dùng).
import { audio } from './engine';
import { playBoss } from './boss';
import type { BossStep } from './boss';

const semis = (n: number) => Math.pow(2, n / 12);
const clampInt = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.floor(v) || lo));

/** Một tiếng trong chuỗi: như SfxStep, thêm độ to (phát bằng playBoss). */
export type ExStep = BossStep;

/** Số ô công tác tối đa (3 ô, 5 khi có thẻ tháng); số lượt lớn hơn giữ như 5. */
export const CLAIM_MAX = 5;
/** Từ số lượt này Nhận hết có thêm trống, chiêng nhỏ, chuông. */
export const CLAIM_BIG_FROM = 3;

/**
 * Nhận count lượt về. 1 lượt: túi quà ex_claim. Từ 2 lượt: chồng thêm dòng xu và đàn rải ex_claim_more, cao thêm 2 nửa cung
 * mỗi lượt từ lượt thứ ba; từ CLAIM_BIG_FROM lượt thêm ex_claim_big (trống, chiêng nhỏ, chuông). Dày và to dần theo số lượt.
 */
export function claimPlan(count: number): ExStep[] {
  const n = clampInt(count, 1, CLAIM_MAX);
  const out: ExStep[] = [{ id: 'ex_claim', rate: 1, at: 0, gain: 0.9 + 0.05 * (n - 1) }];
  if (n >= 2) out.push({ id: 'ex_claim_more', rate: semis(2 * (n - 2)), at: 0.12, gain: 0.8 + 0.1 * (n - 2) });
  if (n >= CLAIM_BIG_FROM) out.push({ id: 'ex_claim_big', rate: 1, at: 0.34, gain: 0.85 + 0.1 * (n - CLAIM_BIG_FROM) });
  return out;
}

/** Hạ nhạc khi nhận (dB, giây); 1 lượt thì không hạ. */
export function claimDuck(count: number): [number, number] | null {
  const n = clampInt(count, 1, CLAIM_MAX);
  return n >= CLAIM_BIG_FROM ? [-4, 1.2] : n >= 2 ? [-3, 0.8] : null;
}

/** Cấp tối đa của Bảo Vật (artifactData.maxLevel) và mốc tier giữa (hiệu ứng mới bật). Test soát khớp dữ liệu. */
export const ARTIFACT_MAX = 10;
export const ARTIFACT_TIER_MID = 5;
/** Cao độ tiếng nâng cấp theo cấp mới 1 đến 10 (nửa cung): ngũ cung Rê đi lên gần hai quãng tám. */
const UP_STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];

/**
 * Nâng Bảo Vật lên cấp level. Tiếng chính bv_up cao dần theo UP_STEPS và to dần; mốc ARTIFACT_TIER_MID chồng bv_tier
 * (phách, chiêng nhỏ, đàn rải); cấp ARTIFACT_MAX chồng bv_tier trầm hơn một cung và bv_max (trống đôi, chiêng lớn, kèn bầu).
 * Cấp ngoài khoảng kẹp về 1 hoặc 10.
 */
export function upgradePlan(level: number): ExStep[] {
  const lv = clampInt(level, 1, ARTIFACT_MAX);
  const out: ExStep[] = [{ id: 'bv_up', rate: semis(UP_STEPS[lv - 1]!), at: 0, gain: Math.min(1.15, 0.8 + 0.035 * lv) }];
  if (lv === ARTIFACT_TIER_MID) out.push({ id: 'bv_tier', rate: 1, at: 0.06 });
  if (lv >= ARTIFACT_MAX) {
    out.push({ id: 'bv_tier', rate: semis(-2), at: 0.06, gain: 1.1 });
    out.push({ id: 'bv_max', rate: 1, at: 0.12 });
  }
  return out;
}

/** Hạ nhạc khi nâng Bảo Vật (dB, giây): chỉ ở mốc. */
export function upgradeDuck(level: number): [number, number] | null {
  const lv = clampInt(level, 1, ARTIFACT_MAX);
  return lv >= ARTIFACT_MAX ? [-7, 2.2] : lv === ARTIFACT_TIER_MID ? [-4, 1.2] : null;
}

/** Bậc Siêu Việt tối đa (progression.json transcend.max). Test soát khớp dữ liệu. */
export const TRANSCEND_MAX = 5;
/** Độ dài trống dồn sv_roll tới lúc nện của bậc 1 (giây). Hiệu ứng muốn khớp hình thì nện lúc transcendHitAt(1). */
export const TRANSCEND_ROLL_LEN = 0.78;
/** Cao độ sv_up theo bậc 2 đến 5 (nửa cung). */
const TC_STEPS = [0, 2, 4, 7];

/** Giây tiếng nện chính của Siêu Việt bậc level kể từ lúc gọi up. */
export function transcendHitAt(level: number): number {
  return clampInt(level, 1, TRANSCEND_MAX) === 1 ? TRANSCEND_ROLL_LEN : 0;
}

/**
 * Siêu Việt lên bậc level. Bậc 1 (mở chiêu thứ 4) hoành tráng nhất: trống dồn sv_roll, rồi sv_open (trống, chiêng, kèn bầu
 * bốn nốt, tù và, đàn rải hai quãng tám, chuông) cùng chiêng lớn sv_gong. Bậc 2 đến 5: sv_up cao dần, to dần; bậc 5 (tối đa)
 * thêm sv_gong. Bậc ngoài khoảng kẹp về 1 hoặc 5.
 */
export function transcendPlan(level: number): ExStep[] {
  const lv = clampInt(level, 1, TRANSCEND_MAX);
  if (lv === 1) {
    return [
      { id: 'sv_roll', rate: 1, at: 0 },
      { id: 'sv_open', rate: 1, at: TRANSCEND_ROLL_LEN, gain: 1.15 },
      { id: 'sv_gong', rate: 1, at: TRANSCEND_ROLL_LEN }
    ];
  }
  const out: ExStep[] = [{ id: 'sv_up', rate: semis(TC_STEPS[lv - 2]!), at: 0, gain: Math.min(1.1, 0.85 + 0.06 * (lv - 2)) }];
  if (lv >= TRANSCEND_MAX) out.push({ id: 'sv_gong', rate: semis(2), at: 0, gain: 0.9 });
  return out;
}

/** Hạ nhạc khi Siêu Việt (dB, giây): bậc 1 sâu và lâu nhất. */
export function transcendDuck(level: number): [number, number] {
  const lv = clampInt(level, 1, TRANSCEND_MAX);
  if (lv === 1) return [-10, 3.4];
  return lv >= TRANSCEND_MAX ? [-7, 2.4] : [-5, 1.6];
}

const duck = (d: [number, number] | null) => { if (d) audio.duckMusic(d[0], d[1]); };

export const expeditionSfx = {
  /** Gửi tướng đi công tác (đóng dấu giấy giao việc). Nút nên đặt data-sfx="none". */
  send(): void {
    audio.play('ex_send');
  },
  /** Nhận một lượt về (túi quà); count là số lượt khi Nhận hết, dày hơn theo số lượt (claimPlan). */
  claim(count = 1): void {
    playBoss(claimPlan(count));
    duck(claimDuck(count));
  },
  /** Đổi bảng đơn: lật giấy đôi. Nút nên đặt data-sfx="none". */
  refresh(): void {
    audio.play('ex_refresh');
  },
  /** Chọn, bỏ chọn một tướng ở bảng gửi đi: mõ gõ nhẹ. */
  pick(): void {
    audio.play('ex_pick');
  }
};

export const resonanceSfx = {
  /** Đặt tướng vào ô Cộng Hưởng (cấp vọt lên theo Năm Trụ): gió vuốt lên, đàn tranh rải lên, khánh, chuông. */
  place(): void {
    audio.play('rs_place');
    audio.duckMusic(-3, 0.8);
  },
  /** Gỡ tướng khỏi ô: đàn tranh ba nốt đi xuống. */
  remove(): void {
    audio.play('rs_remove');
  }
};

export const artifactSfx = {
  /** Mở Bảo Vật lần đầu: hộp gỗ mở, trống, chiêng, chuông rải. Hạ nhạc 5 dB 1,6 giây. */
  unlock(): void {
    audio.play('bv_unlock');
    audio.duckMusic(-5, 1.6);
  },
  /** Nâng một cấp; level là cấp mới (cao dần theo cấp, mốc 5 và 10 nổi hơn, upgradePlan). */
  upgrade(level: number): void {
    playBoss(upgradePlan(level));
    duck(upgradeDuck(level));
  }
};

export const transcendSfx = {
  /** Siêu Việt một bậc; level là bậc mới (bậc 1 mở chiêu thứ 4 hoành tráng nhất, transcendPlan). */
  up(level: number): void {
    playBoss(transcendPlan(level));
    const [db, sec] = transcendDuck(level);
    audio.duckMusic(db, sec);
  },
  /**
   * Chiêu Siêu Việt tung trong trận: nét bút quét, phách đôi, khánh nhỏ; ngắn, nhỏ hơn tiếng đòn, khác tuyệt kỹ.
   * ur: Chiêu Thiên Mệnh của tướng UR thật, thêm lớp tm_cast (khánh đồng ba nốt đi xuống, chiêng nhỏ).
   */
  cast(ur = false): void {
    audio.play('sv_cast');
    if (ur) audio.play('tm_cast');
  }
};
