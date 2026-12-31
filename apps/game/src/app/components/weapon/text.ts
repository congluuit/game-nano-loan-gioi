// Chữ của tab Bản Mệnh. Tên món, câu hài, mô tả mốc, tên loại vũ khí lấy từ text/weapons.vi.json; tên nhánh, nút
// Thiên Phú từ text/talents.vi.json (ịch bản qua @nxt/data). Câu mô tả hiệu ứng dựng từ dữ liệu khi chữ chưa có.
import { STAT_NAMES, weaponTextOf } from '@nxt/data';
import type { Bonus, PassiveEffect } from '@nxt/sim';
import { passiveText } from '../skillText';

export { talentTextOf, weaponFlavor, weaponMilestoneDesc, weaponName, weaponTypeName } from '@nxt/data';

/** Chữ khung tab (ui trong weapons.vi.json), thiếu khóa thì dùng chữ mặc định. */
export function weaponUi(key: string, fallback: string): string {
  return weaponTextOf().ui[key] ?? fallback;
}

/**
 * Chữ hào quang theo mốc nuôi, giữ ở ui của weapons.vi.json (cả phần Siêu Việt: chưa có file chữ
 * riêng cho Siêu Việt). Dòng sáng vũ khí theo thứ tự mốc (0 là +10), dòng Siêu Việt theo bậc body 1, 2, 3.
 */
export const glowText = {
  weapon: (i: number) => weaponUi(`glowWeapon${i + 1}`, ''),
  weaponUp: () => weaponUi('glowWeaponUp', ''),
  bodyTitle: () => weaponUi('glowBodyTitle', ''),
  body: (lv: 1 | 2 | 3) => weaponUi(`glowBody${lv}`, ''),
  prism: () => weaponUi('glowPrism', ''),
  prismHint: () => weaponUi('glowPrismHint', ''),
  open: () => weaponUi('glowOpen', ''),
  more: () => weaponUi('glowMore', '')
};

/** Phần trăm một chữ số thập phân kiểu Việt (0,05 thành 5%). */
export const pct = (v: number) => `${(Math.round(v * 1000) / 10).toLocaleString('vi-VN')}%`;

export const bonusLine = (b: Bonus) => `${STAT_NAMES[b.stat] ?? b.stat} +${pct(b.value)}`;

/** Câu mô tả một nội tại (bộ mô tả chiêu, thiếu thì câu ngắn theo kiểu). */
export function passiveLines(p: PassiveEffect): string[] {
  const lines = passiveText(p);
  if (lines.length) return lines;
  switch (p.kind) {
    case 'selfStat': return [`Bản thân ${bonusLine(p)}.`];
    case 'allyStat': return [`Cả đội ${bonusLine(p)}.`];
    case 'critDamage': return [`Sát thương chí mạng tăng ${pct(p.value)}.`];
    case 'ccDurationBonus': return [`Khống chế do tướng này gây dài thêm ${pct(p.pct)}.`];
    case 'ccResist': return [`${pct(p.chance)} tỷ lệ kháng khống chế.`];
    case 'damageVsBoss': return [`Gây thêm ${pct(p.value)} sát thương lên boss.`];
    case 'vsControlled': return [`Gây thêm ${pct(p.value)} sát thương lên địch đang bị khống chế.`];
    case 'damageVsHigherAtk': return [`Gây thêm ${pct(p.value)} sát thương lên địch công cao hơn mình.`];
    case 'ignoreDodge': return ['Đòn đánh không bị né.'];
    case 'executeCrit': return [`Chắc chắn chí mạng lên địch dưới ${pct(p.hpPct)} máu.`];
    case 'rageOnAllyDeath': return [`Đồng đội ngã thì nhận ${p.value} nộ.`];
    default: return ['Nội tại mới trong trận.'];
  }
}
