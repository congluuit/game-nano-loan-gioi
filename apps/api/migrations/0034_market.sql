-- Bản chép sạp Chợ Phiên, mỗi người một dòng. Đọc, ghi ở src/market/store.ts. Kiện hàng thật nằm ở PlayerActor của
-- chủ sạp; dòng này chỉ để hàng xóm xem. session là phiên giao kiện gần nhất, data là JSON MarketStall, src là bản băm máy và mạng.
CREATE TABLE IF NOT EXISTS market_stalls (
  player_id TEXT PRIMARY KEY,
  server_id TEXT NOT NULL DEFAULT 'alpha',
  world_id TEXT NOT NULL DEFAULT '',
  session TEXT NOT NULL,
  power INTEGER NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL,
  src TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS market_stalls_near ON market_stalls (world_id, session, power);
alter table "push_prefs" add column "market_open" integer not null default 1;
alter table "push_prefs" add column "market_raid" integer not null default 1;
