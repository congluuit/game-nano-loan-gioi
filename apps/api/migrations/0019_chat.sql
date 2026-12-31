-- Chat thế giới và chat riêng (apps/api/src/chat/**, routes/chat.ts, routes/admin-chat.ts).
-- Tin nằm trong Durable Object (WorldChat mỗi phòng, DirectChat mỗi cặp); D1 chỉ giữ phần cần tra chéo:
-- chat_mutes: cấm chat có thời hạn (admin đặt, ghi audit). until là mốc hết cấm (ms); gỡ cấm thì xóa dòng. Vé chat đọc bảng này,
--   socket đang mở nhận cấm qua RPC của WorldChat.
-- chat_reports: báo cáo tin. msg_id là id tin (phòng `<room>.<seq>`, chat riêng `dm.<seq>.<a>~<b>`), json là bản chụp tin lúc báo,
--   target_id là người gửi tin (rỗng với tin Hệ Thống). Một người báo một tin một lần (UNIQUE). handled 1 khi admin xóa tin hay
--   cấm người gửi.
-- dm_threads: chỉ mục hội thoại riêng cho GET /v1/dm, mỗi cặp hai dòng (mỗi chiều một dòng). DirectChat ghi khi có tin (last_at,
--   last_json là tin cuối) và cộng unread cho người nhận khi người nhận không mở hội thoại; người mở hội thoại thì unread về 0.
CREATE TABLE IF NOT EXISTS chat_mutes (
  player_id TEXT PRIMARY KEY,
  until INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS chat_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  reporter_id TEXT NOT NULL,
  msg_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  target_id TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL,
  json TEXT NOT NULL,
  handled INTEGER NOT NULL DEFAULT 0,
  UNIQUE (reporter_id, msg_id)
);
CREATE INDEX IF NOT EXISTS chat_reports_open ON chat_reports (handled, at);
CREATE INDEX IF NOT EXISTS chat_reports_reporter ON chat_reports (reporter_id, at);
CREATE INDEX IF NOT EXISTS chat_reports_msg ON chat_reports (msg_id);
CREATE INDEX IF NOT EXISTS chat_reports_target ON chat_reports (target_id);
CREATE TABLE IF NOT EXISTS dm_threads (
  player_id TEXT NOT NULL,
  other_id TEXT NOT NULL,
  last_at INTEGER NOT NULL,
  last_json TEXT NOT NULL DEFAULT '',
  unread INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (player_id, other_id)
);
CREATE INDEX IF NOT EXISTS dm_threads_recent ON dm_threads (player_id, last_at);
CREATE INDEX IF NOT EXISTS dm_threads_other ON dm_threads (other_id);
