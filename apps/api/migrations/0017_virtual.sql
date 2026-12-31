-- Người chơi ảo (net-virtual.ts của core). Chỉ dev và staging dùng (VIRTUAL_PLAYERS=1); production có bảng nhưng rỗng.
-- virtual_players: một dòng mỗi người ảo (state thật ở PlayerActor id = id). guild_id rỗng là không ở bang. last_act_at: lần cuối
--   người ảo tự làm gì (chat, đánh), cron tick chọn người lâu chưa làm trước.
-- virtual_guilds: bang do người ảo lập (xóa người ảo thì giải tán bang này, hoặc trao bang chủ cho người thật nếu còn người thật).
CREATE TABLE IF NOT EXISTS virtual_players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  batch TEXT NOT NULL,
  day INTEGER NOT NULL,
  guild_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  last_act_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS virtual_players_batch ON virtual_players (batch);
CREATE INDEX IF NOT EXISTS virtual_players_guild ON virtual_players (guild_id);
CREATE TABLE IF NOT EXISTS virtual_guilds (
  guild_id TEXT PRIMARY KEY,
  batch TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
