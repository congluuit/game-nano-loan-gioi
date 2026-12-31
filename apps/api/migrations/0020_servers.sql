-- Nhiều máy chủ.
-- servers: sổ máy chủ, D1 là nguồn thật, bản chụp ở KV `servers` (servers/registry.ts, đệm 30 giây).
--   world_id: cụm xã hội của máy chủ. Alpha dùng cụm rỗng '' để tên DO cũ không tiền tố vẫn là của Alpha (names.ts worldName).
--   status: soon, open, full, maintenance, hidden, merged, closed, wiping (ServerStatus ở @nxt/core net-servers.ts).
--   role_count cộng bằng một câu UPDATE có điều kiện role_count < capacity nên hai người tạo cùng lúc không vượt trần.
--   perks_json: ServerPerks (beta theo máy chủ, quà khởi đầu); '{}' là không đặc quyền.
-- roles: nhân vật, role_id là playerId và tên PlayerActor. Nhân vật cũ giữ role_id = user.id (máy chủ alpha).
--   world_id chép từ servers.world_id lúc tạo (gộp máy chủ cập nhật lại) để tên duy nhất trong cụm bằng một chỉ mục UNIQUE.
--   name_key: tên chữ thường đã cắt khoảng trắng (nameKey ở @nxt/core); rỗng là chưa đặt tên.
-- world_objects: mọi DO thế giới đã tạo (Cloudflare không liệt kê được instance), xóa sạch một cụm là duyệt bảng này.
-- user_legal: tuổi và điều khoản ở mức tài khoản. Bảng riêng, không thêm cột vào `user` của better-auth
--   (test/auth-schema.test.ts so schema user với cấu hình auth).
-- admin_audit.server_id: rỗng là việc chung.

CREATE TABLE IF NOT EXISTS servers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  world_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  capacity INTEGER NOT NULL DEFAULT 5000,
  role_count INTEGER NOT NULL DEFAULT 0,
  open_at INTEGER NOT NULL DEFAULT 0,
  recommended INTEGER NOT NULL DEFAULT 0,
  perks_json TEXT NOT NULL DEFAULT '{}',
  merged_into TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS roles (
  role_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  server_id TEXT NOT NULL,
  world_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  name_key TEXT NOT NULL DEFAULT '',
  stage INTEGER NOT NULL DEFAULT 0,
  power INTEGER NOT NULL DEFAULT 0,
  tutorial_done INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0,
  last_seen_at INTEGER NOT NULL DEFAULT 0,
  UNIQUE (user_id, server_id)
);
CREATE INDEX IF NOT EXISTS roles_server ON roles (server_id, last_seen_at);
CREATE UNIQUE INDEX IF NOT EXISTS roles_world_name ON roles (world_id, name_key) WHERE name_key <> '';

CREATE TABLE IF NOT EXISTS world_objects (
  world_id TEXT NOT NULL,
  ns TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ns, name)
);
CREATE INDEX IF NOT EXISTS world_objects_world ON world_objects (world_id);

CREATE TABLE IF NOT EXISTS user_legal (
  user_id TEXT PRIMARY KEY,
  birth_year INTEGER NOT NULL DEFAULT 0,
  legal_version INTEGER NOT NULL DEFAULT 0,
  accepted_at INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE admin_audit ADD COLUMN server_id TEXT NOT NULL DEFAULT '';

-- Máy chủ Alpha Test (packages/data/src/online/servers.json alpha). Đặc quyền
INSERT OR IGNORE INTO servers (id, name, world_id, status, capacity, role_count, open_at, recommended, perks_json, created_at, updated_at)
VALUES ('alpha', 'Alpha Test', '', 'open', 1000, 0, 0, 1,
  '{"beta":true,"welcome":[{"item":"kimcuong","qty":10000},{"item":"vang","qty":1000000},{"item":"phu_thienthu","qty":100},{"item":"phu_thuong","qty":100}]}',
  0, 0);

-- Dữ liệu hiện có thành máy chủ Alpha: mỗi tài khoản cũ một nhân vật role_id = user.id. Tên lấy từ thẻ bạn bè nếu có
-- (tên trùng trong cụm thì để rỗng, người chơi đặt lại ở lần đổi tên sau). Người chơi ảo (v_) không có dòng user, virtual/** tạo riêng.
INSERT OR IGNORE INTO roles (role_id, user_id, server_id, world_id, name, name_key, stage, power, tutorial_done, created_at, last_seen_at)
SELECT u.id, u.id, 'alpha', '', '', '', 0, 0, 0, 0, 0 FROM "user" u;
UPDATE roles SET
  name = COALESCE((SELECT c.name FROM player_card c WHERE c.player_id = roles.role_id), ''),
  stage = COALESCE((SELECT c.stage FROM player_card c WHERE c.player_id = roles.role_id), 0),
  power = COALESCE((SELECT c.power FROM player_card c WHERE c.player_id = roles.role_id), 0),
  last_seen_at = COALESCE((SELECT c.last_seen FROM player_card c WHERE c.player_id = roles.role_id), 0)
WHERE server_id = 'alpha';
UPDATE roles SET name_key = lower(trim(name))
WHERE server_id = 'alpha' AND name <> '' AND role_id = (
  SELECT MIN(r2.role_id) FROM roles r2 WHERE r2.world_id = '' AND lower(trim(r2.name)) = lower(trim(roles.name))
);
UPDATE servers SET role_count = (SELECT COUNT(*) FROM roles WHERE server_id = 'alpha') WHERE id = 'alpha';
