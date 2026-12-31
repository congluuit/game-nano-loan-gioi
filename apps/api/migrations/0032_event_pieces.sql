-- Lời xin mảnh của Ghép Tranh. Đọc, ghi ở src/pieces/store.ts. day là ngày game, piece là số 0 tới 35.
-- giver_id, claimed_at: người đang giữ chỗ để tặng; given_at: đã trừ mảnh của người tặng; taken_at: người xin đã nhận.
CREATE TABLE IF NOT EXISTS event_piece_asks (
  player_id TEXT NOT NULL,
  run TEXT NOT NULL,
  day TEXT NOT NULL,
  piece INTEGER NOT NULL,
  asked_at INTEGER NOT NULL,
  giver_id TEXT,
  claimed_at INTEGER,
  given_at INTEGER,
  taken_at INTEGER,
  PRIMARY KEY (player_id, run, day)
);
CREATE INDEX IF NOT EXISTS event_piece_asks_at ON event_piece_asks (asked_at);
CREATE INDEX IF NOT EXISTS event_piece_asks_giver ON event_piece_asks (giver_id);
