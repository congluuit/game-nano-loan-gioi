// Sheet icon trạng thái: 25 hình nền trong, lưới 5x5 ô 64 px ở
// public/battle/status-icons.webp. Trận nướng hình vào atlas cùng đĩa mực và vòng màu (StatusIcons.ts); bảng chỉ số trận
// dùng thẳng sheet làm ảnh nền CSS (StatusGlyph.tsx). Thứ tự ô trên sheet phải khớp danh sách này.
import type { StatKey } from '@nxt/sim';

export const STATUS_SHEET = 'battle/status-icons.webp';
export const STATUS_SHEET_COLS = 5;
export const STATUS_SHEET_CELL = 64;

export const SHEET_IDS = [
  'stun', 'silence', 'charm', 'taunt', 'burn',
  'mark', 'lifesteal', 'slow', 'reflect', 'poison',
  'immune', 'stealth', 'shield', 'ccImmune', 'reduce',
  'empower', 'arrow_up', 'arrow_down', 'atk', 'def',
  'spd', 'crit', 'dodge', 'hp', 'rageGain'
] as const;
export type SheetId = typeof SHEET_IDS[number];

/** Chỉ số nào cũng có hình trong sheet. */
export const STAT_SHEET_ID: Record<StatKey, SheetId> = {
  atk: 'atk', def: 'def', spd: 'spd', crit: 'crit', dodge: 'dodge', hp: 'hp', rageGain: 'rageGain'
};

export function sheetCell(id: SheetId): { col: number; row: number } {
  const i = SHEET_IDS.indexOf(id);
  return { col: i % STATUS_SHEET_COLS, row: Math.floor(i / STATUS_SHEET_COLS) };
}
