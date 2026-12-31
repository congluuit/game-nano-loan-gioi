-- Funnels: phễu FTUE và giữ chân (đọc ở GET /v1/admin/funnels/:id, apps/api/src/funnels/**). PlayerActor ghi, nhớ
-- những gì đã ghi trong SQLite riêng (bảng funnel_mark) nên mỗi người chỉ tốn 2 dòng mỗi ngày và 1 dòng mỗi bước tutorial.
-- Ngày luôn là ngày UTC dạng YYYY-MM-DD.

-- Một hàng mỗi người chơi. created_day là ngày của profile.createdAt lúc ghi lần đầu, không đổi về sau (cohort).
CREATE TABLE IF NOT EXISTS funnel_players (
  player_id TEXT PRIMARY KEY,
  created_day TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS funnel_players_created ON funnel_players (created_day);

-- Ngày hoạt động: một hàng mỗi người mỗi ngày có mở game hoặc chạy lệnh.
CREATE TABLE IF NOT EXISTS funnel_days (
  player_id TEXT NOT NULL,
  day TEXT NOT NULL,
  PRIMARY KEY (player_id, day)
) WITHOUT ROWID;

-- Bước tutorial lần đầu tới (step là id bước của set_tutorial_step, 'done' khi xong). at là giờ server (ms).
CREATE TABLE IF NOT EXISTS funnel_ftue (
  player_id TEXT NOT NULL,
  step TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, step)
) WITHOUT ROWID;

-- Nhóm thử nghiệm A/B của người chơi (gọi funnels/store.ts recordVariants khi chia nhóm).
CREATE TABLE IF NOT EXISTS funnel_exps (
  player_id TEXT NOT NULL,
  exp TEXT NOT NULL,
  variant TEXT NOT NULL,
  PRIMARY KEY (player_id, exp)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS funnel_exps_variant ON funnel_exps (exp, variant);
