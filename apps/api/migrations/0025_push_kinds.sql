-- Bốn loại thông báo đẩy mới (apps/api/src/push/plan.ts, online/push.json). Cột 0, 1 theo PushKind như
-- 0009_push.sql; mặc định bật như push.json defaults. Dòng cũ nhận giá trị mặc định.
alter table "push_prefs" add column "guildwar_open" integer not null default 1;
alter table "push_prefs" add column "arena_drop" integer not null default 1;
alter table "push_prefs" add column "ticket_full" integer not null default 1;
alter table "push_prefs" add column "guild_boss" integer not null default 1;
