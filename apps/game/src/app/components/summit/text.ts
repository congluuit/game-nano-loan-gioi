// Chữ và số dùng chung của màn Giải Đỉnh Cao. Chữ ở packages/data/src/text/summit.vi.json, đọc qua
// smt('<khóa>') (t('summit.<khóa>')).
import type { SummitPhase } from '@nxt/core';
import type { SummitStage } from '@nxt/data';
import { t, tRaw } from '../../../i18n';

export const smt = (key: string, vars?: Record<string, string | number>) => t(`summit.${key}`, vars);
export const smtRaw = <T>(key: string) => tRaw<T>(`summit.${key}`);

export const phaseName = (p: SummitPhase) => smt(`phase.${p}`);
export const stageName = (s: SummitStage) => smt(`stage.${s}`);

/** "16/11" từ khóa tuần YYYY-MM-DD. */
export function weekLabel(week: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(week);
  return m ? `${Number(m[3])}/${Number(m[2])}` : week;
}

/** Khoảng còn lại tới mốc at: "1 ngày 3 giờ", "3 giờ 12 phút", "12 phút 5 giây". */
export function countdown(at: number, now: number): string {
  const s = Math.max(0, Math.floor((at - now) / 1000));
  if (s < 5) return smt('time.now');
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return smt('time.day', { d, h });
  if (h > 0) return smt('time.hour', { h, m });
  return smt('time.min', { m, s: s % 60 });
}

const DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** Giờ Việt Nam của mốc at kiểu "20:00 CN". */
export function clock(at: number): string {
  const d = new Date(at + 7 * 3600000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} ${DOW[d.getUTCDay()]}`;
}
