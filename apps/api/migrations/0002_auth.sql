-- Bảng của better-auth 1.7 (user, session, account, verification) và bảng guest_device
-- của plugin src/auth/guest-plugin.ts. Sinh bằng getMigrations(authOptions(...)).compileMigrations() của better-auth;
-- test/auth-schema.test.ts kiểm schema này còn khớp cấu hình auth (thêm plugin, thêm cột thì test báo SQL cần thêm).
-- Cột ngày kiểu date: better-auth lưu chuỗi ISO trên D1. user.isGuest: 1 là tài khoản khách theo thiết bị.
-- guest_device.id là deviceId (base64url SHA-256 của khóa công khai P-256), lastTs là ts ký gần nhất (chống phát lại).

create table "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" integer not null, "image" text, "createdAt" date not null, "updatedAt" date not null, "isGuest" integer);

create table "session" ("id" text not null primary key, "expiresAt" date not null, "token" text not null unique, "createdAt" date not null, "updatedAt" date not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);

create table "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" date, "refreshTokenExpiresAt" date, "scope" text, "password" text, "createdAt" date not null, "updatedAt" date not null);

create table "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" date not null, "createdAt" date not null, "updatedAt" date not null);

create table "guest_device" ("id" text not null primary key, "userId" text not null references "user" ("id") on delete cascade, "publicKey" text not null, "lastTs" integer not null, "createdAt" date not null, "lastSeenAt" date not null);

create index "session_userId_idx" on "session" ("userId");

create index "account_userId_idx" on "account" ("userId");

create index "verification_identifier_idx" on "verification" ("identifier");

create index "guest_device_userId_idx" on "guest_device" ("userId");
