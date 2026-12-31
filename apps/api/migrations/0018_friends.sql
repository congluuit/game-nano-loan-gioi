-- Bạn bè và mượn tướng (@nxt/data friends.ts, apps/api/src/friends/**, routes/friends.ts).
-- player_card: thẻ người chơi cho danh sách bạn, tìm, gợi ý, mượn tướng. Hook objects/hooks/friends.ts ghi khi tên, ảnh, khung,
--   lực chiến, ải, bang, tướng trợ giúp, đội phòng thủ đổi; last_seen cập nhật không quá một lần mỗi vài phút. code là mã người chơi
--   8 ký tự in hoa không nhầm lẫn (bỏ 0, O, 1, I), cấp một lần, UNIQUE. name_key là tên bỏ dấu, chữ thường (guild-util guildNameKey)
--   để tìm theo tiền tố. helpers là JSON Array<FriendHelper & { unit: UnitInput }> (chỉ số chụp sẵn để mượn), defense là JSON
--   UnitInput[] (đội phòng thủ đã tính chỉ số, rỗng thì đội chiến dịch) cho Giao Hữu.
-- friends: mỗi cặp bạn hai dòng (player_id, friend_id) và (friend_id, player_id) cùng since, để đếm và đọc theo một chiều.
-- friend_invites: lời mời player_id gửi to_id lúc at; quá friendsData.inviteDays ngày là hết hạn (route dọn dần).
-- friend_blocks: player_id chặn blocked_id. Chặn thì gỡ bạn, lời mời hai chiều; hai bên không tìm, không gợi ý, không mời được nhau.
-- friend_reports: player_id báo cáo target_id (lý do ngắn); một dòng mỗi cặp, báo lại thì ghi đè lý do và giờ.
-- borrow_offers: người lạ đã hiện trong GET /v1/friends/helpers của player_id lúc at; start_battle mượn tướng người lạ chỉ hợp lệ
--   khi có dòng còn hạn (một ngày).
-- Xóa tài khoản (PlayerActor.wipe) và xóa người ảo gỡ mọi dòng của người đó ở cả hai cột (friends/store.ts removeFriendRows).
CREATE TABLE IF NOT EXISTS player_card (
  player_id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  name_key TEXT NOT NULL DEFAULT '',
  avatar TEXT NOT NULL DEFAULT '',
  frame TEXT NOT NULL DEFAULT '',
  power INTEGER NOT NULL DEFAULT 0,
  stage INTEGER NOT NULL DEFAULT 0,
  last_seen INTEGER NOT NULL DEFAULT 0,
  guild TEXT NOT NULL DEFAULT '',
  helpers TEXT NOT NULL DEFAULT '[]',
  defense TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS player_card_name ON player_card (name_key);
CREATE INDEX IF NOT EXISTS player_card_suggest ON player_card (stage, last_seen);
CREATE TABLE IF NOT EXISTS friends (
  player_id TEXT NOT NULL,
  friend_id TEXT NOT NULL,
  since INTEGER NOT NULL,
  PRIMARY KEY (player_id, friend_id)
);
CREATE INDEX IF NOT EXISTS friends_friend ON friends (friend_id);
CREATE TABLE IF NOT EXISTS friend_invites (
  player_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, to_id)
);
CREATE INDEX IF NOT EXISTS friend_invites_to ON friend_invites (to_id, at);
CREATE INDEX IF NOT EXISTS friend_invites_at ON friend_invites (at);
CREATE TABLE IF NOT EXISTS friend_blocks (
  player_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, blocked_id)
);
CREATE INDEX IF NOT EXISTS friend_blocks_blocked ON friend_blocks (blocked_id);
CREATE TABLE IF NOT EXISTS friend_reports (
  player_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, target_id)
);
CREATE INDEX IF NOT EXISTS friend_reports_target ON friend_reports (target_id, at);
CREATE TABLE IF NOT EXISTS borrow_offers (
  player_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, owner_id)
);
CREATE INDEX IF NOT EXISTS borrow_offers_owner ON borrow_offers (owner_id);
