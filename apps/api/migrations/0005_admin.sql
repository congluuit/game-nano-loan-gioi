-- Nhật ký admin, khóa tài khoản, mã quà, job thư hàng loạt. Thời điểm là ms (Date.now).
-- admin_audit: mọi thao tác ghi của /v1/admin/* (admin/audit.ts giữ onlineAdmin.auditKeep dòng mới nhất).
-- player_bans: có dòng là bị khóa (middleware/ban.ts đọc, cache ngắn trong isolate).
-- giftcodes: mã đã chuẩn hóa (normalizeCode của @nxt/data), reward là JSON Reward; max_uses 0 là không giới hạn tổng lượt.
-- giftcode_redeems: mỗi tài khoản một lần mỗi mã; used của giftcodes đếm lại từ bảng này sau mỗi lượt dùng.
-- admin_mail_jobs: thư hàng loạt (admin/mail-jobs.ts); target là 'all' hoặc JSON mảng id, cursor là id cuối (all) hoặc chỉ số
-- (danh sách); lease_until giữ cho một tiến trình chạy một lô mỗi lúc.

CREATE TABLE IF NOT EXISTS admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS admin_audit_action_idx ON admin_audit (action, id);

CREATE TABLE IF NOT EXISTS player_bans (
  player_id TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  at INTEGER NOT NULL,
  banned_by TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS giftcodes (
  code TEXT PRIMARY KEY,
  reward TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  max_uses INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0,
  starts_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS giftcodes_created_idx ON giftcodes (created_at);

CREATE TABLE IF NOT EXISTS giftcode_redeems (
  code TEXT NOT NULL,
  player_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (code, player_id)
);

CREATE TABLE IF NOT EXISTS admin_mail_jobs (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  mail TEXT NOT NULL,
  target TEXT NOT NULL,
  total INTEGER NOT NULL,
  cursor TEXT NOT NULL DEFAULT '',
  sent INTEGER NOT NULL DEFAULT 0,
  dup INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  errors TEXT NOT NULL DEFAULT '[]',
  done INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS admin_mail_jobs_done_idx ON admin_mail_jobs (done, at);
