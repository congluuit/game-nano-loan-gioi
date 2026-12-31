// Vệt vũ khí đổi màu theo Binh Khí Bản Mệnh: tướng có Binh Khí từ +20 thì vệt ngả màu phe, +30 đậm hơn,
// dài và rộng hơn chút. Chỉ đổi tint của hai lớp dải (texture trắng tô màu như mọi vệt), không vẽ lại rig, không thêm lớp.
// Cấp đọc từ UnitInput.weapon (heroInput ghi từ +10, sim bỏ qua) nên đúng cho cả hai phe, cả đội
// phòng thủ Đấu trường, Bang chiến, tướng mượn. Nguồn đọc save người chơi cũ (app/components/weapon/glow.ts, BanMenhPanel nạp) đã bỏ:
// chỉ phe ta, và chỉ có sau khi mở tab Bản Mệnh; trận xem lại cũ không có trường thì vệt như thường.
import { content } from '@nxt/data';
import type { UnitInput } from '@nxt/sim';
import type { TrailStyle } from './types';

/** Mốc đổi màu vệt và mốc đậm màu. */
export const WEAPON_GLOW_FROM = 20;
export const WEAPON_GLOW_DEEP = 30;

/** Cấp Binh Khí của một đơn vị trong trận (0 khi không ghi: dưới +10, chưa mở, quái, trận cũ). */
export function unitWeaponLevel(u: Pick<UnitInput, 'weapon'>): number {
  const v = u.weapon;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
}

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.replace('#', ''), 16), pb = parseInt(b.replace('#', ''), 16);
  if (Number.isNaN(pa) || Number.isNaN(pb)) return a;
  const ch = (s: number) => {
    const x = (pa >> s) & 255, y = (pb >> s) & 255;
    return Math.round(x + (y - x) * t);
  };
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

/** Kiểu vệt sau khi tính Binh Khí cấp level của tướng heroId; dưới +20 trả nguyên s. */
export function weaponTrail(s: Required<TrailStyle>, heroId: string, level: number): Required<TrailStyle> {
  if (level < WEAPON_GLOW_FROM || s.alpha <= 0) return s;
  const f = content.heroes[heroId]?.faction;
  const tint = (f && content.factions[f]?.color) || '#ffffff';
  const deep = level >= WEAPON_GLOW_DEEP;
  return {
    ...s,
    color: mix(s.color.startsWith('#') ? s.color : '#ffffff', tint, deep ? 0.85 : 0.55),
    core: deep ? mix('#ffffff', tint, 0.3) : s.core,
    life: s.life * (deep ? 1.3 : 1.12),
    width: s.width * (deep ? 1.12 : 1.05)
  };
}
