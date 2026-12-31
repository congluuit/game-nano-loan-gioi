-- Lỗi client gom theo dấu vân tay (apps/api/src/errors/). Một hàng mỗi nhóm, đếm tổng lần và số người;
-- người đã gặp ghi ở client_error_players để đếm không trùng; client_error_samples giữ vài mẫu gần nhất mỗi nhóm (có trần).
-- Cron xóa nhóm không gặp lại quá keepDays và mẫu cũ (online/errors.json).
CREATE TABLE IF NOT EXISTS client_error_groups (
  fingerprint TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  stack TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 0,
  players INTEGER NOT NULL DEFAULT 0,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  first_build TEXT NOT NULL DEFAULT '',
  last_build TEXT NOT NULL DEFAULT '',
  platforms TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  fixed_build TEXT NOT NULL DEFAULT '',
  status_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS client_error_groups_last ON client_error_groups (last_seen);

CREATE TABLE IF NOT EXISTS client_error_players (
  fingerprint TEXT NOT NULL,
  player TEXT NOT NULL,
  PRIMARY KEY (fingerprint, player)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS client_error_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fingerprint TEXT NOT NULL,
  at INTEGER NOT NULL,
  player TEXT NOT NULL,
  build TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT '',
  screen TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  stack TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS client_error_samples_fp ON client_error_samples (fingerprint, id);
CREATE INDEX IF NOT EXISTS client_error_samples_at ON client_error_samples (at);
