-- Đơn hàng thanh toán web (payment/**, routes/payment.ts).
-- amount_vnd lấy giá products.json lúc tạo đơn (server, không tin client). status: created, paid, failed, expired.
-- gateway_tx là mã giao dịch của cổng; txId cấp quyền lợi là "<gateway>:<gateway_tx>" (purchases/grant.ts chống trùng).
-- granted_at ghi khi đã đẩy cấp thành công; webhook lặp lại khi đơn paid mà granted_at trống thì đẩy lại (grant tự chống trùng).
-- IF NOT EXISTS để chạy tay bằng `wrangler d1 execute --file` trên bản cục bộ mà không vỡ khi `migrations apply` chạy lại.
CREATE TABLE IF NOT EXISTS pay_orders (
  order_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  product TEXT NOT NULL,
  amount_vnd INTEGER NOT NULL,
  gateway TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'created',
  return_to TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  gateway_tx TEXT,
  paid_at INTEGER,
  granted_at INTEGER,
  grant_error TEXT
);

CREATE INDEX IF NOT EXISTS pay_orders_player ON pay_orders (player_id, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS pay_orders_gateway_tx ON pay_orders (gateway, gateway_tx) WHERE gateway_tx IS NOT NULL;
