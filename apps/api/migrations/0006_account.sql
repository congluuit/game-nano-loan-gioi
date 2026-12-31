-- Hẹn xóa tài khoản và nhật ký xóa.
-- account_deletions: một dòng mỗi tài khoản đang chờ xóa. userId là user.id của better-auth (cũng là playerId).
-- requestedAt, deleteAt là mili giây. Hủy thì xóa dòng. Cron (src/cron/account.ts) xóa thật khi deleteAt <= lúc chạy.
-- account_deletion_log: nhật ký tối thiểu sau khi xóa thật, cố ý không giữ userId, tên, email hay gì nối được về người chơi;
-- chỉ còn lúc hẹn, lúc xóa, có phải khách không và các loại provider đã gắn (google, apple, zalo) để đếm số liệu.

create table "account_deletions" ("userId" text not null primary key, "requestedAt" integer not null, "deleteAt" integer not null);

create index "account_deletions_deleteAt_idx" on "account_deletions" ("deleteAt");

create table "account_deletion_log" ("id" integer primary key autoincrement, "requestedAt" integer not null, "deletedAt" integer not null, "wasGuest" integer not null, "providers" text not null);
