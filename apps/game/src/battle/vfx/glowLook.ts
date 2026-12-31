// Bậc hào quang của một đơn vị theo mốc nuôi. Hàm thuần, trận, sân xem trước và chi tiết tướng
// dùng chung; vẽ ở HeroGlow.ts. (Tên file khác HeroGlow.ts vì ổ Windows không phân biệt hoa thường.)
//   weapon: theo cấp Binh Khí Bản Mệnh (UnitInput.weapon): 1 từ +10, 2 từ +20, 3 ở +30 (weaponData.milestones).
//   body:   theo bậc Siêu Việt (Growth.transcend): 1 ở bậc 1 đến 2, 2 ở bậc 3 đến 4, 3 ở bậc 5.
//   prism:  tướng UR gốc hoặc SSR đã Thăng UR có body từ 1 thì quầng bảy sắc; UR chưa Siêu Việt không có quầng.
//   color:  màu phe trộn GLOW_TO_IVORY về ngà (màu phe trong factions.json quá chói), skin có SkinTone thì đổi qua tone.
import { content, weaponData } from '@nxt/data';
import type { HeroDef, UnitInput } from '@nxt/sim';
import type { SkinTone } from './skinTone';

export type GlowLevel = 0 | 1 | 2 | 3;

export interface GlowLook { weapon: GlowLevel; body: GlowLevel; prism: boolean; color: number }

/** Màu ngà để trộn màu phe về (giảm bão hòa). */
export const GLOW_IVORY = 0xe8e0cc;
/** Tỉ lệ trộn về ngà. */
export const GLOW_TO_IVORY = 0.35;
/** Mốc Siêu Việt mở bậc body 1, 2, 3. */
export const GLOW_BODY_FROM = [1, 3, 5] as const;

export const GLOW_NONE: GlowLook = Object.freeze({ weapon: 0, body: 0, prism: false, color: GLOW_IVORY }) as GlowLook;

const mix = (a: number, b: number, t: number) => {
  const ch = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

function level(v: number | undefined, from: readonly number[]): GlowLevel {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  let n = 0;
  for (const f of from) if (v >= f) n++;
  return Math.min(3, n) as GlowLevel;
}

/** Màu hào quang của tướng: màu phe trộn về ngà, đổi qua tone của skin nếu có. */
export function glowColor(def: Pick<HeroDef, 'faction'>, tone?: SkinTone): number {
  const hex = content.factions[def.faction]?.color || '#ffffff';
  const base = mix(parseInt(hex.slice(1), 16), GLOW_IVORY, GLOW_TO_IVORY);
  return tone ? tone.color(base) : base;
}

/** Bậc sáng của một đơn vị; tone (skin đang mặc) đổi màu. */
export function glowOf(u: Pick<UnitInput, 'heroId' | 'weapon' | 'transcend' | 'ascended'>, def: HeroDef, tone?: SkinTone): GlowLook {
  const weapon = level(u.weapon, weaponData.milestones);
  const body = level(u.transcend, GLOW_BODY_FROM);
  if (!weapon && !body) return GLOW_NONE;
  const prism = body > 0 && (def.rarity === 'UR' || !!u.ascended);
  return { weapon, body, prism, color: glowColor(def, tone) };
}

export function hasGlow(l: GlowLook): boolean {
  return l.weapon > 0 || l.body > 0;
}
