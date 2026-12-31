-- Tuyển Dụng Nội Bộ (routes/referral.ts, objects/hooks/referral.ts).
-- referral_codes: mã mời 6 ký tự, mỗi nhân vật một mã, cấp lần đầu mở màn Tuyển Dụng.
CREATE TABLE IF NOT EXISTS referral_codes (
  player_id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  server_id TEXT NOT NULL DEFAULT 'alpha',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS referral_codes_server ON referral_codes (server_id);
-- referrals: nguồn đúng về ai mời ai. player_id là người được mời, owner_id là người mời. counted 0 là không tính thưởng.
CREATE TABLE IF NOT EXISTS referrals (
  player_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  server_id TEXT NOT NULL DEFAULT 'alpha',
  user_id TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  counted INTEGER NOT NULL DEFAULT 1,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS referrals_owner ON referrals (owner_id, day);
CREATE INDEX IF NOT EXISTS referrals_server ON referrals (server_id);
-- referral_source: bản băm có muối của IP và máy, chỉ để so trong 24 giờ; cron xóa sau hashKeepDays ngày (referral.json).
CREATE TABLE IF NOT EXISTS referral_source (
  player_id TEXT NOT NULL,
  hash TEXT NOT NULL,
  server_id TEXT NOT NULL DEFAULT 'alpha',
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, hash)
);
CREATE INDEX IF NOT EXISTS referral_source_hash ON referral_source (hash, at);
CREATE INDEX IF NOT EXISTS referral_source_at ON referral_source (at);
