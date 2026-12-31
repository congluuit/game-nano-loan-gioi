-- Dữ liệu D1 theo cụm và theo máy chủ.
-- Dữ liệu cũ thuộc máy chủ Alpha: world_id '' (cụm Alpha), server_id 'alpha'.
--
-- Theo cụm (world_id):
--   guilds: tên bang duy nhất trong cụm thay vì toàn hệ thống. Cột name_key cũ có UNIQUE riêng nên SQLite không gỡ được bằng ALTER:
--     dựng bảng mới, chép, xóa bảng cũ, đổi tên; ràng buộc tên thành chỉ mục UNIQUE(world_id, name_key).
--   guild_players, guild_applications: chép world_id của bang (GuildActor ghi bằng câu con trên guilds) để lọc và xóa theo cụm.
--   board_snapshots, board_periods: khóa chính thêm world_id (bảng cùng kỳ ở hai cụm là hai bảng). Dựng lại như guilds.
--   chat_reports: id tin phòng `<phòng>.<seq>` trùng giữa các cụm nên ghi cụm của tin.
-- Theo nhân vật (server_id, máy chủ của người ở cột player_id; lọc và xóa nhanh khi gộp hay xóa sạch máy chủ):
--   player_card (gợi ý bạn bè, tìm theo tên chỉ trong cụm: lọc server_id thuộc các máy chủ của cụm), friends, friend_invites,
--   friend_blocks, friend_reports, borrow_offers, dm_threads, chat_mutes.

-- Guilds
CREATE TABLE guilds_new (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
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
INSERT INTO guilds_new (id, world_id, name, name_key, badge, intro, join_mode, min_stage, level, member_count, max_members, power,
  leader_id, leader_name, status, created_at, updated_at)
SELECT id, '', name, name_key, badge, intro, join_mode, min_stage, level, member_count, max_members, power,
  leader_id, leader_name, status, created_at, updated_at FROM guilds;
DROP TABLE guilds;
ALTER TABLE guilds_new RENAME TO guilds;
CREATE UNIQUE INDEX IF NOT EXISTS guilds_world_name ON guilds (world_id, name_key);
CREATE INDEX IF NOT EXISTS guilds_suggest ON guilds (world_id, status, min_stage, member_count);

ALTER TABLE guild_players ADD COLUMN world_id TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS guild_players_world ON guild_players (world_id);
ALTER TABLE guild_applications ADD COLUMN world_id TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS guild_applications_world ON guild_applications (world_id);

-- Bảng xếp hạng
CREATE TABLE board_snapshots_new (
  world_id TEXT NOT NULL DEFAULT '',
  board TEXT NOT NULL,
  period TEXT NOT NULL,
  rank INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  name TEXT NOT NULL,
  score REAL NOT NULL,
  power INTEGER,
  at INTEGER NOT NULL,
  taken_at INTEGER NOT NULL,
  PRIMARY KEY (world_id, board, period, rank)
);
INSERT INTO board_snapshots_new (world_id, board, period, rank, player_id, name, score, power, at, taken_at)
SELECT '', board, period, rank, player_id, name, score, power, at, taken_at FROM board_snapshots;
DROP TABLE board_snapshots;
ALTER TABLE board_snapshots_new RENAME TO board_snapshots;
CREATE INDEX IF NOT EXISTS board_snapshots_player ON board_snapshots (player_id, board, period);

CREATE TABLE board_periods_new (
  world_id TEXT NOT NULL DEFAULT '',
  board TEXT NOT NULL,
  period TEXT NOT NULL,
  count INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  closed_at INTEGER,
  taken_at INTEGER NOT NULL,
  PRIMARY KEY (world_id, board, period)
);
INSERT INTO board_periods_new (world_id, board, period, count, updated_at, closed_at, taken_at)
SELECT '', board, period, count, updated_at, closed_at, taken_at FROM board_periods;
DROP TABLE board_periods;
ALTER TABLE board_periods_new RENAME TO board_periods;

-- Chat
ALTER TABLE chat_reports ADD COLUMN world_id TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS chat_reports_world ON chat_reports (world_id, handled, at);
ALTER TABLE chat_mutes ADD COLUMN server_id TEXT NOT NULL DEFAULT 'alpha';
CREATE INDEX IF NOT EXISTS chat_mutes_server ON chat_mutes (server_id);
ALTER TABLE dm_threads ADD COLUMN server_id TEXT NOT NULL DEFAULT 'alpha';
CREATE INDEX IF NOT EXISTS dm_threads_server ON dm_threads (server_id);

-- Bạn bè
ALTER TABLE player_card ADD COLUMN server_id TEXT NOT NULL DEFAULT 'alpha';
CREATE INDEX IF NOT EXISTS player_card_server ON player_card (server_id, stage, last_seen);
ALTER TABLE friends ADD COLUMN server_id TEXT NOT NULL DEFAULT 'alpha';
CREATE INDEX IF NOT EXISTS friends_server ON friends (server_id);
ALTER TABLE friend_invites ADD COLUMN server_id TEXT NOT NULL DEFAULT 'alpha';
CREATE INDEX IF NOT EXISTS friend_invites_server ON friend_invites (server_id);
ALTER TABLE friend_blocks ADD COLUMN server_id TEXT NOT NULL DEFAULT 'alpha';
CREATE INDEX IF NOT EXISTS friend_blocks_server ON friend_blocks (server_id);
ALTER TABLE friend_reports ADD COLUMN server_id TEXT NOT NULL DEFAULT 'alpha';
CREATE INDEX IF NOT EXISTS friend_reports_server ON friend_reports (server_id);
ALTER TABLE borrow_offers ADD COLUMN server_id TEXT NOT NULL DEFAULT 'alpha';
CREATE INDEX IF NOT EXISTS borrow_offers_server ON borrow_offers (server_id);
