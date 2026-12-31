// Ghép (xóa mức nhân vật của máy chủ đã gộp): gỡ nhân vật đã xóa khỏi một cặp Bang chiến (GuildWarActor.opsForget).
// Bỏ đóng góp, lượt đánh, phiên đánh của nhân vật ids để không có thư thưởng tuần gửi tới họ (thư dựng lại PlayerActor đã xóa). Ô phòng
// thủ (w_cell) giữ nguyên: ảnh chụp đội, cặp đấu không vỡ. Bảng do guildwar/war-core.ts tạo.

/** Trả số dòng xóa. */
export function forgetWarRows(sql: SqlStorage, ids: readonly string[]): number {
  if (!ids.length) return 0;
  const list = JSON.stringify(ids);
  let n = 0;
  for (const t of ['w_contrib', 'w_att', 'w_res']) {
    n += sql.exec(`DELETE FROM ${t} WHERE player_id IN (SELECT value FROM json_each(?))`, list).rowsWritten;
  }
  return n;
}
