-- Beta: tài khoản đã nhận quà khởi đầu Beta (objects/player-beta.ts betaWelcome ghi INSERT OR IGNORE sau khi cấp).
-- Trang Admin Beta đếm số dòng (AdminBetaView.welcomed). gems là số Kim Cương lúc cấp, at là ms (Date.now()).
CREATE TABLE IF NOT EXISTS beta_welcome (
  player_id TEXT PRIMARY KEY,
  gems INTEGER NOT NULL,
  at INTEGER NOT NULL
);
