-- Liên kết Google, Apple, Zalo ở bảng account của better-auth (src/auth/oauth/links.ts).
-- providerEmail, providerName: email và tên ở provider để hiện ở màn Tài khoản. better-auth không khai hai cột này (chỉ
-- links.ts đọc ghi bằng SQL) nên test chỉ áp 0002 vẫn chạy và test/auth-schema.test.ts không cần biết.
-- Một tài khoản provider gắn tối đa một người chơi; mỗi người chơi gắn tối đa một tài khoản mỗi provider.
-- State OAuth và ticket một lần nằm ở bảng verification sẵn có (identifier nxt-oauth-state:*, nxt-oauth-ticket:*).

alter table "account" add column "providerEmail" text;

alter table "account" add column "providerName" text;

create unique index "account_provider_account_uidx" on "account" ("providerId", "accountId");

create unique index "account_user_provider_uidx" on "account" ("userId", "providerId");
