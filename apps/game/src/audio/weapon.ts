// Tiếng Binh Khí Bản Mệnh và Thiên Phú. Tab Binh Khí, Thiên Phú (components/weapon/**) gọi:
//   weaponSfx.unlock()                 thức tỉnh Binh Khí (weapon_unlock thành công): rút kiếm, trống, khánh
//   weaponSfx.forge(level)             rèn xong một cấp, level là cấp MỚI (1 tới 30); chạm mốc +10, +20, +30 thì kêu tiếng mốc thay
//   weaponSfx.forgeMany(from, to)      rèn nhiều cấp một lần (rèn tối đa): vài nhát búa dồn nhanh rồi tiếng mốc cao nhất vượt qua
//   weaponSfx.milestone(level)         riêng tiếng mốc (10, 20, 30; cấp khác thì im), khi giao diện tự canh nhịp hiệu ứng lên mốc
//   weaponSfx.talentPick(tier?)        chọn một nút Thiên Phú, tier là tầng của nút trong nhánh (0 là gốc), tầng càng sâu nốt càng cao
//   weaponSfx.talentReset()            đặt lại Thiên Phú
// Âm sinh bằng code (recipes.ts, nhóm weapon, id wp_*). forgePlan, forgeManyPlan, milestoneOf, pickPlan là phần thuần (test và trang thử dùng).
import { audio } from './engine';
import { playBoss } from './boss';
import type { BossStep } from './boss';
import type { SoundId } from './sounds';

const semis = (n: number) => Math.pow(2, n / 12);

/** Các mốc có tiếng riêng, cao dần và to dần. */
export const WEAPON_MILESTONES = [10, 20, 30] as const;
const MILE_ID: Readonly<Record<number, SoundId>> = { 10: 'wp_mile_10', 20: 'wp_mile_20', 30: 'wp_mile_30' };
/** Cao độ wp_forge theo cấp trong chặng 10 cấp (nửa cung, La thứ ngũ cung: La Đô Rê Mi Sol, lên quãng tám rồi tới). */
export const FORGE_STEPS = [0, 0, 3, 3, 5, 5, 7, 7, 10, 10] as const;
/** Rèn nhiều cấp: tối đa bao nhiêu nhát búa, cách nhau bao lâu (giây). */
export const FORGE_MANY_MAX = 5;
export const FORGE_GAP = 0.11;
/** Chọn nút Thiên Phú: cao độ theo tầng (nửa cung), tầng ngoài bảng thì kẹp ở tầng cuối. */
export const PICK_STEPS = [0, 3, 5, 7, 10, 12] as const;

/** Mốc mà cấp level chạm đúng (10, 20, 30), không phải mốc thì null. */
export function milestoneOf(level: number): 10 | 20 | 30 | null {
  return (WEAPON_MILESTONES as readonly number[]).includes(level) ? (level as 10 | 20 | 30) : null;
}

/** Tốc độ phát wp_forge cho cấp mới level: cao dần trong chặng 10 cấp, mỗi chặng sau cao hơn chặng trước hai nửa cung. */
export function forgeRate(level: number): number {
  const n = Math.max(1, Math.floor(level) || 1);
  const band = Math.min(2, Math.floor((n - 1) / 10));
  return semis(FORGE_STEPS[(n - 1) % 10]! + band * 2);
}

/** Tiếng mốc của cấp level (rỗng nếu không phải mốc). */
export function milestonePlan(level: number, at = 0): BossStep[] {
  const m = milestoneOf(level);
  return m ? [{ id: MILE_ID[m]!, rate: 1, at }] : [];
}

/** Rèn xong một cấp (level là cấp mới): mốc thì tiếng mốc, không thì một nhát búa cao dần theo cấp. */
export function forgePlan(level: number, at = 0): BossStep[] {
  const mile = milestonePlan(level, at);
  return mile.length ? mile : [{ id: 'wp_forge', rate: forgeRate(level), at }];
}

/**
 * Rèn nhiều cấp từ cấp from lên cấp to: tối đa FORGE_MANY_MAX nhát búa (cấp cuối của dãy, cách nhau FORGE_GAP), rồi tiếng
 * mốc cao nhất vừa vượt qua (nếu có) ngay sau nhát cuối. to không lớn hơn from thì im.
 */
export function forgeManyPlan(from: number, to: number, delay = 0): BossStep[] {
  const a = Math.floor(from), b = Math.floor(to);
  if (!(b > a)) return [];
  const levels: number[] = [];
  for (let l = Math.max(a + 1, b - FORGE_MANY_MAX + 1); l <= b; l++) levels.push(l);
  const plan: BossStep[] = levels.map((l, i) => ({ id: 'wp_forge', rate: forgeRate(l), at: delay + i * FORGE_GAP }));
  let top: number | null = null;
  for (const m of WEAPON_MILESTONES) if (m > a && m <= b) top = m;
  if (top !== null) plan.push(...milestonePlan(top, delay + levels.length * FORGE_GAP + 0.04));
  return plan;
}

/** Chọn nút Thiên Phú ở tầng tier (0 là gốc nhánh). */
export function pickPlan(tier = 0, at = 0): BossStep[] {
  const i = Math.max(0, Math.min(PICK_STEPS.length - 1, Math.floor(tier) || 0));
  return [{ id: 'wp_talent_pick', rate: semis(PICK_STEPS[i]!), at }];
}

export const weaponSfx = {
  /** Thức tỉnh Binh Khí. Hạ nhạc 6 dB 2 giây. */
  unlock(): void {
    audio.duckMusic(-6, 2);
    audio.play('wp_unlock');
  },
  /** Rèn xong một cấp (level là cấp mới). Trả hàm hủy. */
  forge(level: number): () => void {
    const m = milestoneOf(level);
    if (m) audio.duckMusic(m === 30 ? -10 : m === 20 ? -8 : -5, m === 30 ? 3.2 : 2);
    return playBoss(forgePlan(level));
  },
  /** Rèn nhiều cấp một lần (rèn tối đa), từ cấp from lên cấp to. Trả hàm hủy các tiếng chưa kêu. */
  forgeMany(from: number, to: number, delay = 0): () => void {
    const plan = forgeManyPlan(from, to, delay);
    const mile = plan.find(s => s.id !== 'wp_forge');
    if (mile) audio.duckMusic(mile.id === 'wp_mile_30' ? -10 : -7, 3);
    return playBoss(plan);
  },
  /** Riêng tiếng mốc (+10, +20, +30); cấp khác thì im. */
  milestone(level: number): () => void {
    const m = milestoneOf(level);
    if (m) audio.duckMusic(m === 30 ? -10 : -6, m === 30 ? 3.2 : 2);
    return playBoss(milestonePlan(level));
  },
  /** Chọn một nút Thiên Phú ở tầng tier. */
  talentPick(tier = 0): () => void { return playBoss(pickPlan(tier)); },
  /** Đặt lại Thiên Phú. */
  talentReset(): void { audio.play('wp_talent_reset'); }
};
