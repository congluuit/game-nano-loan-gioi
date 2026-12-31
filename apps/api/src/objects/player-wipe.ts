// Xóa dữ liệu người chơi. PlayerActor.wipe gọi khi tới hạn xóa tài khoản
// cron/account.ts: xóa alarm rồi deleteAll, với DO dùng SQLite là xóa mọi bảng (player_state, player_cmds, bảng của hook)
// và mọi khóa KV. Gọi lại nhiều lần vô hại.
// Sau khi xóa, PlayerActor.wipe bỏ PlayerCore trong bộ nhớ; lần gọi sau (nếu có) dựng lại trên bảng rỗng như người chơi mới.
export async function wipePlayer(storage: DurableObjectStorage): Promise<void> {
  await storage.deleteAlarm();
  await storage.deleteAll();
}
