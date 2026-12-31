const two = (n: number) => String(n).padStart(2, '0');

/** Thời gian còn lại: "2 ngày 4 giờ", "4 giờ 12 phút", dưới một giờ thì "12:05". */
export function leftText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 3600) return `${Math.floor(s / 60)}:${two(s % 60)}`;
  const h = Math.floor(s / 3600);
  if (h < 24) return `${h} giờ ${Math.floor((s % 3600) / 60)} phút`;
  return `${Math.floor(h / 24)} ngày ${h % 24} giờ`;
}
