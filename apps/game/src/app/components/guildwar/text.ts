// Chữ và số dùng chung của màn Bang chiến. Chữ ở packages/data/src/text/guildwar.vi.json, đọc qua
// wt('<khóa>') (t('guildwar.<khóa>')).
import type { GuildWarCell } from '@nxt/core';
import type { GuildWarPhase } from '@nxt/data';
import { t, tRaw } from '../../../i18n';

export const wt = (key: string, vars?: Record<string, string | number>) => t(`guildwar.${key}`, vars);

export const phaseName = (p: GuildWarPhase) => wt(`phase.${p}`);

/** "16/11" từ khóa tuần YYYY-MM-DD. */
export function weekLabel(week: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(week);
  return m ? `${Number(m[3])}/${Number(m[2])}` : week;
}

/** Khoảng còn lại tới mốc at: "1 ngày 3 giờ", "3 giờ 12 phút", "12 phút 5 giây". */
export function countdown(at: number, now: number): string {
  const s = Math.max(0, Math.floor((at - now) / 1000));
  if (s < 5) return wt('time.now');
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return wt('time.day', { d, h });
  if (h > 0) return wt('time.hour', { h, m });
  return wt('time.min', { m, s: s % 60 });
}

/** Thứ tự cổng (giá trị gate tăng dần) để đặt tên Tả Môn, Chính Môn, Hữu Môn dù server đánh số từ 0 hay 1. */
export function gateOrder(cells: GuildWarCell[]): number[] {
  return [...new Set(cells.map(c => c.gate))].sort((a, b) => a - b);
}

export function gateName(gate: number, order: number[]): string {
  const names = tRaw<string[]>('guildwar.map.gates') ?? [];
  const i = order.indexOf(gate);
  return names[i] ?? `Cổng ${i + 1}`;
}

/** Số thứ tự ô trong cổng (phần sau dấu gạch của id `<cổng>-<thứ tự>`). */
export const cellNo = (id: string) => id.split('-')[1] ?? id;

/** Nhãn ô: "Chính Môn, ô 3". */
export const cellLabel = (c: GuildWarCell, order: number[]) => wt('cell.title', { gate: gateName(c.gate, order), n: cellNo(c.id) });
