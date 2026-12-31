// Chữ ngày ra mắt cho các màn Thiên Thư Lục, Chiến dịch, Chiêu Mộ, Nạp.
// Luật lọc ở @nxt/core (isReleased, contentReleaseAt, unreleasedHeroes); màn chỉ đọc mốc và in ngày theo giờ Việt Nam.
import { contentReleaseAt, defaultContent, isReleased } from '@nxt/core';
import type { ReleaseKind } from '@nxt/data';

const VN_MS = 7 * 3_600_000;
const p2 = (n: number) => String(n).padStart(2, '0');

/** Ngày theo giờ Việt Nam: "28/12" (year true: "28/12/2026"). */
export function vnDay(at: number, year = false): string {
  const d = new Date(at + VN_MS);
  return `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}${year ? `/${d.getUTCFullYear()}` : ''}`;
}

/** Giờ theo giờ Việt Nam: "05:00". */
export function vnTime(at: number): string {
  const d = new Date(at + VN_MS);
  return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
}

/** Mốc ra mắt còn ở tương lai lúc now (ms), không thì null (đã ra mắt hoặc không hẹn giờ). */
export function pendingRelease(kind: ReleaseKind, id: string | number, now: number): number | null {
  const gc = defaultContent();
  if (isReleased(gc, kind, id, now)) return null;
  return contentReleaseAt(gc, kind, id);
}

/** Đã ra mắt lúc now chưa (nội dung không hẹn giờ luôn là đã ra mắt). */
export const released = (kind: ReleaseKind, id: string | number, now: number): boolean => isReleased(defaultContent(), kind, id, now);
