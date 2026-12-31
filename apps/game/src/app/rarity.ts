// Bậc hiển thị của tướng. Từ UR là bậc gacha
// thật trong dữ liệu; bậc hiển thị luôn là bậc dữ liệu. SSR đã Siêu Việt giữ nhãn và khung SSR, kèm dấu Siêu Việt và
// số bậc (HeroCard hcard-tc), không còn mượn nhãn UR.
// Mọi màn lấy màu, nhãn và thứ tự bậc ở đây, không khai báo RARITY_COLOR riêng trong màn.
import type { Rarity } from '@nxt/sim';
import { content } from '@nxt/data';

export type RarityTier = Rarity;

export const RARITY_TIERS: readonly RarityTier[] = ['R', 'SR', 'SSR', 'UR'];

/** Màu chính của bậc, khớp token `--color-r`, `--color-sr`, `--color-ssr`, `--color-ur` trong styles.css. */
export const RARITY_COLOR: Record<RarityTier, string> = {
  R: '#5aa392',
  SR: '#9a72c0',
  SSR: '#e5b142',
  // UR bảy sắc: màu đơn dự phòng hồng sen; chỗ vẽ được dải dùng RARITY_RAINBOW hoặc token --grad-ur.
  UR: '#d0609e'
};

/** Bảy sắc của UR (đỏ, cam, vàng, lục, lam, chàm, tím), bão hòa vừa phải; khớp --grad-ur trong styles.css. */
export const RARITY_RAINBOW: readonly string[] = ['#d9605a', '#e09a4c', '#d8c552', '#6fb27a', '#4f9fc0', '#6f78c8', '#a96fbe'];

/** Biến CSS của bậc, dùng trong style inline: `{ '--rc': rarityVar(t) }`. */
export const rarityVar = (t: RarityTier) => `var(--color-${t.toLowerCase()})`;

/** Thứ tự để sắp xếp (UR cao nhất). */
export const rarityRank = (t: RarityTier) => RARITY_TIERS.indexOf(t);

/**
 * Bậc hiển thị của một tướng: bậc dữ liệu, trừ SSR đã Thăng UR (HeroState.ascended) thì là UR.
 * Siêu Việt không đổi bậc.
 */
export function heroTier(def: { rarity: Rarity }, hero?: { transcend?: number; ascended?: boolean } | null): RarityTier {
  return def.rarity === 'SSR' && hero?.ascended ? 'UR' : def.rarity;
}

/**
 * Bậc VFX của khung tướng theo sức mạnh. 0 dưới 5 sao (không VFX); 1 là 5 đến 6
 * sao (sương ngọc trôi); 2 là 7 đến 9 sao hoặc đã thức tỉnh (khí mực cuộn); 3 là 10 sao (lửa kim nhũ và hạt); 4 là Siêu Việt
 * từ bậc 1, tướng UR gacha hoặc SSR đã Thăng UR (dải bảy sắc, hạt, quầng tia). null là tướng chưa sở hữu (khung xám).
 * Trần sao theo bậc (R 5, SR 7, SSR và UR 10) nên R dừng ở bậc 1 (2 nếu thức tỉnh), SR ở bậc 2, SSR lên được 3 rồi 4.
 */
export type FrameTier = 0 | 1 | 2 | 3 | 4;

/** Bậc VFX từ số liệu rời (nơi không có PlayerState, ví dụ đội đối thủ, lộ tướng chiêu mộ). */
export function frameTierFrom(rarity: Rarity, hero: { star?: number; awakened?: boolean; transcend?: number; ascended?: boolean }): FrameTier {
  if (rarity === 'UR' || (hero.transcend ?? 0) >= 1 || hero.ascended) return 4;
  const star = hero.star ?? 0;
  if (star >= 10) return 3;
  if (star >= 7 || hero.awakened) return 2;
  if (star >= 5) return 1;
  return 0;
}

/** Bậc VFX khung của tướng heroId trong save; null khi chưa sở hữu hoặc không có dữ liệu tướng. */
export function frameTierOf(
  state: { heroes: Partial<Record<string, { star: number; awakened: boolean; transcend: number; ascended?: boolean }>> },
  heroId: string,
  defs: Partial<Record<string, { rarity: Rarity }>> = content.heroes
): FrameTier | null {
  const h = state.heroes[heroId];
  const def = defs[heroId];
  if (!h || !def) return null;
  return frameTierFrom(def.rarity, h);
}

/**
 * Bậc VFX của một đơn vị ngoài save (đội đối thủ Đấu trường, bot, bảng xếp hạng, đơn vị phe địch trong trận): tính từ sao,
 * thức tỉnh, Siêu Việt, Thăng UR ghi trên đơn vị; tướng không có dữ liệu (quái) là 0.
 */
export function frameTierOfUnit(u: { heroId: string; star?: number; awakened?: boolean; transcend?: number; ascended?: boolean }): FrameTier {
  const def = content.heroes[u.heroId];
  return def ? frameTierFrom(def.rarity, u) : 0;
}

/** Bậc khung (R, SR, SSR, UR) của một đơn vị ngoài save: bậc dữ liệu, SSR đã Thăng UR là UR; tướng không có dữ liệu là R. */
export function rarityOfUnit(u: { heroId: string; ascended?: boolean }): RarityTier {
  const def = content.heroes[u.heroId];
  return def ? heroTier(def, u) : 'R';
}
