-- Ads: phiên quảng cáo thưởng. Một hàng mỗi nonce (POST /v1/ads/session), được thưởng khi callback SSV của AdMob
-- tới (native) hoặc game tự báo xong (web, /v1/ads/complete). adToken không lưu ở đây: token ký HMAC, chống dùng lại nằm
-- trong SQLite của PlayerActor (objects/ad-proof.ts, bảng ad_proof_used).
CREATE TABLE IF NOT EXISTS ad_sessions (
  nonce TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  placement TEXT NOT NULL,
  platform TEXT NOT NULL,
  day TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  rewarded_at INTEGER,
  tx_id TEXT UNIQUE,
  ad_unit TEXT
);
CREATE INDEX IF NOT EXISTS ad_sessions_player_day ON ad_sessions (player_id, day);
