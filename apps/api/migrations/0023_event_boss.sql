-- Máu chung Boss Sự Kiện theo cụm và lượt sự kiện (apps/api/src/events/boss.ts).
-- event_boss: một dòng mỗi (cụm, sự kiện, lượt). hp_max chốt lúc dòng tạo (EventDef.boss.hp nhân theo số người đánh Boss thế giới
-- hôm trước của cụm), hp_lost cộng dồn sát thương các lượt đánh (không vượt hp_max), fighters là số người đã đánh trong lượt.
-- event_boss_hits: sát thương và số lượt của từng người trong lượt (đếm fighters, về sau xem top boss).
CREATE TABLE IF NOT EXISTS event_boss (
  world_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  run TEXT NOT NULL,
  hp_max INTEGER NOT NULL,
  hp_lost INTEGER NOT NULL DEFAULT 0,
  fighters INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (world_id, event_id, run)
);

CREATE TABLE IF NOT EXISTS event_boss_hits (
  world_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  run TEXT NOT NULL,
  player_id TEXT NOT NULL,
  damage INTEGER NOT NULL DEFAULT 0,
  fights INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL,
  PRIMARY KEY (world_id, event_id, run, player_id)
);
