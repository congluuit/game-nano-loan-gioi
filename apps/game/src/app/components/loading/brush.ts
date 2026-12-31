// Hàm thuần cho màn tải (số phần trăm chạy dần, vị trí mặt nạ nét cọ). Tách riêng để test không cần DOM.

/** Số hiển thị đuổi theo số thật: mỗi khung đi một phần quãng còn lại, ít nhất 1 đơn vị để không lơ lửng dưới đích. */
export function stepToward(cur: number, target: number, dtMs: number): number {
  if (cur >= target) return target;
  const k = 1 - Math.pow(0.5, Math.max(0, dtMs) / 110);
  const next = cur + Math.max(1, (target - cur) * k);
  return Math.min(target, next);
}

/** mask-position-x của lớp mặt nạ quét (rộng 200%): 100% là chưa hiện gì, 0% là hiện hết. */
export function revealPos(pct: number): string {
  const p = Math.min(100, Math.max(0, pct));
  return `${100 - p}%`;
}
