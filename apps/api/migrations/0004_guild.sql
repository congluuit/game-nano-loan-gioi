-- Danh bạ bang. Dữ liệu sống của bang (thành viên, đóng góp, yêu cầu xin mảnh, Boss Bang, nhật ký)
-- nằm trong GuildActor; D1 chỉ giữ phần cần truy vấn chéo bang:
-- guilds: một dòng mỗi bang để tìm theo tên, gợi ý bang còn chỗ hợp ải. name_key là tên bỏ dấu, chữ thường, gộp khoảng trắng
--   (guild-util.ts guildNameKey), UNIQUE nên hai bang không trùng tên dù khác hoa thường hay dấu. status pending là đang tạo
--   (đã giữ tên, chưa trừ phí xong), active là đang chạy. GuildActor cập nhật số người, cấp, lực chiến khi đổi.
-- guild_players: mỗi người chơi ở tối đa một bang (khóa chính player_id). GuildActor ghi trước khi nhận người, xóa khi người rời.
-- guild_applications: đơn xin vào bang duyệt tay; danh sách đơn của bang (bang trưởng, phó bang xem) và đơn của tôi (pending).
CREATE TABLE IF NOT EXISTS guilds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  badge TEXT NOT NULL,
  intro TEXT NOT NULL DEFAULT '',
  join_mode TEXT NOT NULL DEFAULT 'open',
  min_stage INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  member_count INTEGER NOT NULL DEFAULT 0,
  max_members INTEGER NOT NULL DEFAULT 0,
  power INTEGER NOT NULL DEFAULT 0,
  leader_id TEXT NOT NULL,
  leader_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS guilds_suggest ON guilds (status, min_stage, member_count);
CREATE TABLE IF NOT EXISTS guild_players (
  player_id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  joined_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS guild_players_guild ON guild_players (guild_id);
CREATE TABLE IF NOT EXISTS guild_applications (
  guild_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  power INTEGER NOT NULL DEFAULT 0,
  stage INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, player_id)
);
CREATE INDEX IF NOT EXISTS guild_applications_player ON guild_applications (player_id);
