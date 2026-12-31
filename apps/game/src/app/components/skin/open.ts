// Hẹn mở Phòng Thay Đồ: màn khác (tab Trang phục ở màn Nạp, ô skin ở màn Pass, màn mở skin) gọi openWardrobe(heroId,
// skinId) rồi store.openHero(heroId); màn Tướng chi tiết lúc dựng gọi takeWardrobe(heroId) để mở sẵn lớp phủ ở đúng skin.
let pending: { heroId: string; skinId: string | null } | null = null;

export function openWardrobe(heroId: string, skinId: string | null = null): void {
  pending = { heroId, skinId };
}

/** Lấy hẹn của tướng heroId (một lần), không có thì undefined. skinId null là hàng Hình gốc hay skin đang mặc. */
export function takeWardrobe(heroId: string): { skinId: string | null } | undefined {
  if (!pending || pending.heroId !== heroId) return undefined;
  const p = pending;
  pending = null;
  return { skinId: p.skinId };
}
