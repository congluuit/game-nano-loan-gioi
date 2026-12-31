-- Ảnh chụp đội Giải Cân Não theo tuần và số trận thắng. Đọc, ghi ở src/duel.ts.
-- week là ngày đầu tuần game, team là JSON DuelTeam, r là số ngẫu nhiên để bốc một dòng bất kỳ mà không quét cả bảng.
CREATE TABLE IF NOT EXISTS duel_ghosts (
  week TEXT NOT NULL,
  player_id TEXT NOT NULL,
  wins INTEGER NOT NULL,
  world_id TEXT NOT NULL DEFAULT '',
  server_id TEXT NOT NULL DEFAULT 'alpha',
  team TEXT NOT NULL,
  r REAL NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (week, player_id, wins)
);
CREATE INDEX IF NOT EXISTS duel_ghosts_pick ON duel_ghosts (world_id, week, wins, r);
CREATE INDEX IF NOT EXISTS duel_ghosts_player ON duel_ghosts (player_id);
