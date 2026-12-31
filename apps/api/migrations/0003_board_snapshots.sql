-- Ảnh chụp bảng xếp hạng (SeasonLeaderboard chụp mỗi onlineBoards.snapshotMs khi có thay đổi và ngay lúc chốt kỳ).
-- board_snapshots: một dòng mỗi hạng của (bảng, kỳ); mỗi lần chụp thay trọn ảnh của (bảng, kỳ) đó.
-- board_periods: tóm tắt từng kỳ (số người, lúc đổi gần nhất, lúc chốt, lúc chụp), để công cụ quản trị liệt kê.
CREATE TABLE IF NOT EXISTS board_snapshots (
  board TEXT NOT NULL,
  period TEXT NOT NULL,
  rank INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  name TEXT NOT NULL,
  score REAL NOT NULL,
  power INTEGER,
  at INTEGER NOT NULL,
  taken_at INTEGER NOT NULL,
  PRIMARY KEY (board, period, rank)
);
CREATE INDEX IF NOT EXISTS board_snapshots_player ON board_snapshots (player_id, board, period);
CREATE TABLE IF NOT EXISTS board_periods (
  board TEXT NOT NULL,
  period TEXT NOT NULL,
  count INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  closed_at INTEGER,
  taken_at INTEGER NOT NULL,
  PRIMARY KEY (board, period)
);
