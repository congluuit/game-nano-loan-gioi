-- Điểm Tiện Nghi của Khu Tập Thể, mỗi người một dòng, để xếp hạng trong bang. Đọc, ghi ở src/dorm/store.ts.
-- Khu thật nằm ở PlayerActor của chủ; xếp hạng đi từ guild_players (chỉ mục guild_id) sang đây theo khóa chính. Không ghi cụm vì
-- bang đã thuộc một cụm, gộp máy chủ không phải sửa bảng này. Chỉ mục updated_at để dọn dòng cũ.
CREATE TABLE IF NOT EXISTS dorm_points (
  player_id TEXT PRIMARY KEY,
  server_id TEXT NOT NULL DEFAULT 'alpha',
  points INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS dorm_points_old ON dorm_points (updated_at);
