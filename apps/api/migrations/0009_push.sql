-- Push: thiết bị nhận thông báo đẩy và lựa chọn của người chơi (apps/api/src/push/store.ts).
-- push_tokens: một dòng mỗi thiết bị. token_key là khóa duy nhất: token FCM, hoặc endpoint của PushSubscription (web push).
--   Thiết bị đổi tài khoản thì dòng chuyển sang người mới. token là chuỗi gửi đi (token FCM, JSON PushSubscription).
--   transport 'fcm' | 'webpush', platform 'android' | 'ios' | 'web', thời gian là mili giây. Token chết (404, 410) thì xóa.
-- push_prefs: một dòng mỗi người đã từng đăng ký thiết bị. Cột 0, 1 theo PushKind. day, sent đếm số tin trong ngày game
--   (online/push.json maxPerDay), dùng chung cho lịch riêng (PlayerActor) và cron toàn server.

create table if not exists "push_tokens" (
  "token_key" text not null primary key,
  "player_id" text not null,
  "transport" text not null,
  "token" text not null,
  "platform" text not null,
  "created_at" integer not null,
  "updated_at" integer not null
);

create index if not exists "push_tokens_player_idx" on "push_tokens" ("player_id", "updated_at");

create table if not exists "push_prefs" (
  "player_id" text not null primary key,
  "idle_full" integer not null default 1,
  "expedition_back" integer not null default 1,
  "boss_new" integer not null default 1,
  "event_start" integer not null default 1,
  "day" text not null default '',
  "sent" integer not null default 0,
  "updated_at" integer not null
);
