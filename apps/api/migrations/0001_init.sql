-- D1 migration đầu. Task api-auth-guest thay bằng bảng của better-auth và bảng thiết bị khách.
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
