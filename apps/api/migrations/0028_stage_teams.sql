-- Đội qua ải, và cờ hiệu, câu chào trên thẻ người chơi. Đọc, ghi ở src/stage-teams.ts.
-- stage_teams: mỗi người một dòng mỗi ải, hook ghi lúc qua ải mới. heroes là tập tướng xếp theo id (khóa gộp), code là Mã Trận.
-- stage_team_top: 3 đội phổ biến của ải, tính tối đa một lần mỗi ngày game.
CREATE TABLE IF NOT EXISTS stage_teams (
  player_id TEXT NOT NULL,
  stage INTEGER NOT NULL,
  world_id TEXT NOT NULL DEFAULT '',
  server_id TEXT NOT NULL DEFAULT 'alpha',
  heroes TEXT NOT NULL,
  code TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, stage)
);
CREATE INDEX IF NOT EXISTS stage_teams_stage ON stage_teams (world_id, stage, at);
CREATE INDEX IF NOT EXISTS stage_teams_at ON stage_teams (at);
CREATE TABLE IF NOT EXISTS stage_team_top (
  world_id TEXT NOT NULL,
  stage INTEGER NOT NULL,
  day TEXT NOT NULL,
  json TEXT NOT NULL,
  PRIMARY KEY (world_id, stage)
);
ALTER TABLE player_card ADD COLUMN flag TEXT NOT NULL DEFAULT '';
ALTER TABLE player_card ADD COLUMN greeting TEXT NOT NULL DEFAULT '';
