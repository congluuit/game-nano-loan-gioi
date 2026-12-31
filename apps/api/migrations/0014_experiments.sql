-- Nhóm thử nghiệm A/B đã chia của người chơi (apps/api/src/experiments/assign.ts). Lần đầu người chơi được
-- chia (GET /v1/experiments hoặc lúc cấp gói nạp) thì ghi một hàng mỗi thử nghiệm; lần sau đọc lại hàng này thay vì băm lại,
-- nên admin đổi trọng số chỉ ảnh hưởng người chưa chia. round khác round đang chạy thì chia lại và ghi đè.
CREATE TABLE IF NOT EXISTS experiment_assignments (
  player_id TEXT NOT NULL,
  exp TEXT NOT NULL,
  variant TEXT NOT NULL,
  round INTEGER NOT NULL,
  assigned_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, exp)
);
-- Đếm số người mỗi nhóm cho trang admin.
CREATE INDEX IF NOT EXISTS experiment_assignments_count ON experiment_assignments (exp, round, variant);
