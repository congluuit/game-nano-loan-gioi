-- Iap: biên lai thanh toán (RevenueCat, cổng web, cấp tay của admin). Thời điểm là ms (Date.now).
-- purchases: một dòng mỗi giao dịch, khóa chính tx_id có tiền tố nguồn (rc:, web:, fake:, admin:). purchases/grant.ts ghi
--   status pending trước khi gọi PlayerActor, granted khi cấp xong (kể cả DO báo trùng), failed khi gói sai, không có người chơi
--   hoặc core từ chối (ví dụ hết lượt mua kỳ này: tiền đã trừ, cần hoàn tay). product là id gói products.json, gói lạ thì là mã
--   cửa hàng gốc. amount_vnd là số tiền thật nếu cửa hàng báo VND, không thì giá products.json.
--   refunded_at khác null là bị hoàn tiền (quyền lợi chưa thu hồi, chỉ ghi và gắn cờ; admin xem cột này).
CREATE TABLE IF NOT EXISTS purchases (
  tx_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  product TEXT NOT NULL,
  source TEXT NOT NULL,
  amount_vnd INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  error TEXT NOT NULL DEFAULT '',
  refunded_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS purchases_player_idx ON purchases (player_id, at);
CREATE INDEX IF NOT EXISTS purchases_status_idx ON purchases (status, updated_at);
