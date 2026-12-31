// Giờ hiển thị và nhập theo giờ Việt Nam (UTC+7), khớp economy.daily của game. Ngày game bắt đầu lúc resetHour (05:00).
import { economy, items, type Reward } from '@nxt/data';

const HOUR = 3_600_000;
const OFFSET = economy.daily.utcOffsetHours * HOUR;

const pad = (n: number) => String(n).padStart(2, '0');

/** dd/mm/yyyy HH:mm giờ VN; 0 hoặc thiếu thì gạch ngang chữ. */
export function fmtTime(ms: number | null | undefined): string {
  if (!ms) return 'không';
  const d = new Date(ms + OFFSET);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Giá trị cho input datetime-local (giờ VN). */
export function toLocalInput(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms + OFFSET);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Đọc input datetime-local (giờ VN) ra ms; rỗng hay hỏng thì NaN. */
export function fromLocalInput(v: string): number {
  if (!v) return NaN;
  return Date.parse(`${v}:00Z`) - OFFSET;
}

/** Ngày game (YYYY-MM-DD) chứa ms, như dayKey của @nxt/core. */
export function gameDay(ms: number): string {
  const d = new Date(ms + OFFSET - economy.daily.resetHour * HOUR);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Mốc ms bắt đầu ngày game day. */
export function gameDayStart(day: string): number {
  return Date.parse(`${day}T00:00:00Z`) - OFFSET + economy.daily.resetHour * HOUR;
}

/** Bao lâu trước, gọn. */
export function ago(ms: number, now = Date.now()): string {
  if (!ms) return 'chưa';
  const s = Math.round((now - ms) / 1000);
  if (s < 60) return 'vừa xong';
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  return `${Math.floor(s / 86400)} ngày trước`;
}

export function itemName(id: string): string {
  return items[id]?.name ?? id;
}

export function fmtNum(n: number): string {
  return n.toLocaleString('vi-VN');
}

/** "Vàng x1.000, Kim Cương x50". */
export function rewardText(r: Reward | null | undefined): string {
  if (!r || r.length === 0) return 'không có';
  return r.map(e => `${itemName(e.item)} x${fmtNum(e.qty)}`).join(', ');
}

/** Ô CSV có dấu phẩy, nháy kép hay xuống dòng thì bọc nháy. */
export function csvCell(v: string | number | boolean): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function downloadText(name: string, text: string, type = 'text/csv;charset=utf-8'): void {
  // BOM để Excel đọc đúng tiếng Việt.
  const blob = new Blob([type.startsWith('text/csv') ? '﻿' + text : text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
