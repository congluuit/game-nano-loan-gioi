// Giờ yên lặng theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè). quietHours [từ, tới) như online/push.json.
const VN_OFFSET_MS = 7 * 3_600_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** Giờ Việt Nam (số lẻ, ví dụ 21,5 là 21:30) của thời điểm t. */
export function vnHour(t: number): number {
  return (((t + VN_OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS / HOUR_MS;
}

export function inQuiet(t: number, q: readonly [number, number]): boolean {
  const [from, to] = q;
  if (from === to) return false;
  const h = vnHour(t);
  return from < to ? h >= from && h < to : h >= from || h < to;
}

/** Thời điểm sớm nhất từ t không nằm trong giờ yên lặng (t nếu t đã ngoài giờ yên lặng). */
export function quietEnd(t: number, q: readonly [number, number]): number {
  if (!inQuiet(t, q)) return t;
  const [, to] = q;
  const dayStart = t - ((((t + VN_OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS);
  const today = dayStart + to * HOUR_MS;
  return today > t ? today : today + DAY_MS;
}
