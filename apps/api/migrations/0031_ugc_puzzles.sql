-- Ra Đề. Đọc, ghi ở src/ugc/store.ts.
-- ugc_puzzles: data là UgcSnap chụp lúc đăng, solution là lời giải mẫu (chỉ server và admin đọc). checked là dấu nội dung game lúc
-- soát lời giải mẫu lần cuối. Các cột đếm tính lại từ ugc_plays, ugc_rates, ugc_reports, chỉ tính người có counted = 1.
-- state: open, hidden (đủ người báo hay admin ẩn), closed (tác giả gỡ), old (lời giải mẫu không còn thắng).
CREATE TABLE IF NOT EXISTS ugc_puzzles (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  server_id TEXT NOT NULL DEFAULT 'alpha',
  world_id TEXT NOT NULL DEFAULT '',
  title_a TEXT NOT NULL,
  title_b TEXT NOT NULL,
  sim INTEGER NOT NULL,
  sig TEXT NOT NULL,
  data TEXT NOT NULL,
  solution TEXT NOT NULL,
  checked TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  players INTEGER NOT NULL DEFAULT 0,
  solves INTEGER NOT NULL DEFAULT 0,
  raters INTEGER NOT NULL DEFAULT 0,
  fun_sum INTEGER NOT NULL DEFAULT 0,
  hard_sum INTEGER NOT NULL DEFAULT 0,
  score REAL NOT NULL DEFAULT 0,
  reports INTEGER NOT NULL DEFAULT 0,
  -- Báo xấu trước mốc này admin đã xem, không tính lại.
  reviewed_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ugc_puzzles_new ON ugc_puzzles (world_id, state, sim, created_at);
CREATE INDEX IF NOT EXISTS ugc_puzzles_hot ON ugc_puzzles (world_id, state, sim, score);
CREATE INDEX IF NOT EXISTS ugc_puzzles_owner ON ugc_puzzles (owner_id, created_at);
CREATE INDEX IF NOT EXISTS ugc_puzzles_sig ON ugc_puzzles (sig);
-- Mỗi người một dòng mỗi đề. counted 0: cùng tài khoản, máy hay mạng với tác giả hoặc với người đã thử đề trước đó.
CREATE TABLE IF NOT EXISTS ugc_plays (
  puzzle_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  server_id TEXT NOT NULL DEFAULT 'alpha',
  counted INTEGER NOT NULL DEFAULT 1,
  first_at INTEGER NOT NULL,
  solved_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (puzzle_id, player_id)
);
CREATE INDEX IF NOT EXISTS ugc_plays_player ON ugc_plays (player_id);
CREATE TABLE IF NOT EXISTS ugc_rates (
  puzzle_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  server_id TEXT NOT NULL DEFAULT 'alpha',
  fun INTEGER NOT NULL,
  hard INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (puzzle_id, player_id)
);
CREATE INDEX IF NOT EXISTS ugc_rates_player ON ugc_rates (player_id);
CREATE TABLE IF NOT EXISTS ugc_reports (
  puzzle_id TEXT NOT NULL,
  reporter_id TEXT NOT NULL,
  server_id TEXT NOT NULL DEFAULT 'alpha',
  reason TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (puzzle_id, reporter_id)
);
CREATE INDEX IF NOT EXISTS ugc_reports_reporter ON ugc_reports (reporter_id);
-- Bản băm máy và mạng của người thử đề, cron xóa sau 30 ngày.
CREATE TABLE IF NOT EXISTS ugc_sources (
  puzzle_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  hash TEXT NOT NULL,
  server_id TEXT NOT NULL DEFAULT 'alpha',
  at INTEGER NOT NULL,
  PRIMARY KEY (puzzle_id, hash, player_id)
);
CREATE INDEX IF NOT EXISTS ugc_sources_player ON ugc_sources (player_id);
CREATE INDEX IF NOT EXISTS ugc_sources_at ON ugc_sources (at);
-- Đề Tuyển: mỗi đề vào nhiều nhất một lần. state: wait (chờ admin xem), live, out (bị loại). paid 1 là tác giả đã nhận thưởng.
CREATE TABLE IF NOT EXISTS ugc_picks (
  puzzle_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  server_id TEXT NOT NULL DEFAULT 'alpha',
  world_id TEXT NOT NULL DEFAULT '',
  week TEXT NOT NULL,
  rank INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'wait',
  paid INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ugc_picks_week ON ugc_picks (world_id, week, state, rank);
