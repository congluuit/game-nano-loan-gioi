-- Kết quả thu hồi quyền lợi khi hoàn tiền (purchases/refund.ts, objects/player-purchase.ts).
-- refunds: một dòng mỗi biên lai đã hoàn (khóa tx_id như bảng purchases). PlayerActor chống trùng thật (bảng purchase_revoke của DO);
--   dòng D1 là bản sao cho admin xem. outcome: revoked (đã thu hồi), not_granted (chưa từng cấp, chặn cấp về sau).
--   revoked, shortfall là JSON Reward: đã trừ khỏi kho, phần không trừ được vì người chơi đã tiêu (debt = 1 là có nợ).
--   notes là JSON mảng chữ. actor là 'store' khi cửa hàng báo, email admin khi hoàn tay.
CREATE TABLE IF NOT EXISTS refunds (
  tx_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  product TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL,
  outcome TEXT NOT NULL,
  revoked TEXT NOT NULL DEFAULT '[]',
  shortfall TEXT NOT NULL DEFAULT '[]',
  debt INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '[]',
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS refunds_player_idx ON refunds (player_id, at);
CREATE INDEX IF NOT EXISTS refunds_debt_idx ON refunds (debt, at);
-- Lọc biên lai theo thời gian cho trang admin (purchases_player_idx đã có cho lọc theo người chơi).
CREATE INDEX IF NOT EXISTS purchases_at_idx ON purchases (at);
