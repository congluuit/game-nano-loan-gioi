// Route tài khoản /v1/account (account/**, objects/player-wipe.ts, cron/account*.ts,
// migrations/0006_account.sql). Hợp đồng AccountResponse, ACCOUNT_DELETE_CONFIRM ở @nxt/core net-account.ts. Sau requireSession.
//   GET  /v1/account                     -> AccountResponse
//   POST /v1/account/delete { confirm }  -> AccountResponse  hẹn xóa sau deleteDays ngày (online/account.json); confirm sai 400
//   POST /v1/account/delete/cancel       -> AccountResponse  hủy hẹn (chưa hẹn thì trả như GET)
// Trong thời gian chờ không chặn đăng nhập hay chơi; xóa thật ở cron/account.ts.
// Route mức tài khoản. Hẹn xóa, provider, tên đăng nhập theo c.var.userId; playerId và imported là của nhân vật đang chơi
// (c.var.playerId). Trả thêm birthYear, legalVersion của tài khoản (bảng user_legal; chưa có dòng thì lấy theo state nhân vật đang
// chơi, nhân vật cũ đã khai trước đây). Xóa tài khoản xóa mọi nhân vật ở mọi máy chủ.

import { Hono } from 'hono';
import { ACCOUNT_DELETE_CONFIRM } from '@nxt/core';
import type { AccountResponse } from '@nxt/core';
import type { Context } from 'hono';
import type { AppEnv, Env } from '../env';
import { cancelDeletion, getDeletion, getProviders, getUser, scheduleDeletion } from '../account/store';
import { getUserLegal } from '../account/roles';
import { usernameOf } from '../auth/password';

export const accountRoutes = new Hono<AppEnv>();

/**
 * GET /v1/account. thêm tuổi đã khai của tài khoản (chờ core-data thêm hai trường tùy chọn vào AccountResponse ở
 * net-account.ts; game cũ bỏ qua trường lạ).
 */
export type AccountInfo = AccountResponse & { birthYear: number; legalVersion: number };

async function roleView(env: Env, playerId: string): Promise<{ imported: boolean; birthYear: number; legalVersion: number }> {
  const state = await env.PLAYER.get(env.PLAYER.idFromName(playerId)).peekState();
  return { imported: (state.account?.importedAt ?? 0) > 0, birthYear: state.legal?.birthYear ?? 0, legalVersion: state.legal?.version ?? 0 };
}

async function legalOf(env: Env, userId: string) {
  try {
    return await getUserLegal(env.DB, userId);
  } catch (e) {
    console.error('account: đọc user_legal lỗi', e);
    return { birthYear: 0, legalVersion: 0, acceptedAt: 0 };
  }
}

/** userId: tài khoản; playerId: nhân vật đang chơi (thiếu là nhân vật cũ roleId = userId). */
export async function accountInfo(env: Env, userId: string, now: number, playerId: string = userId): Promise<AccountInfo> {
  const [user, providers, deletion, role, username, legal] = await Promise.all([
    getUser(env.DB, userId),
    getProviders(env.DB, userId),
    getDeletion(env.DB, userId),
    roleView(env, playerId),
    usernameOf(env.DB, userId),
    legalOf(env, userId)
  ]);
  const own = legal.legalVersion > 0;
  return {
    playerId,
    // Khách là tài khoản chưa gắn provider nào và chưa đặt tên tài khoản (người chơi dev qua X-Dev-Player không có dòng user,
    // cũng tính là khách).
    isGuest: providers.length === 0 && !username,
    providers,
    username,
    createdAt: user?.createdAt ?? 0,
    deleteAt: deletion?.deleteAt ?? null,
    imported: role.imported,
    birthYear: own ? legal.birthYear : role.birthYear,
    legalVersion: own ? legal.legalVersion : role.legalVersion,
    serverNow: now
  };
}

/** Tài khoản của request (worker test cũ chỉ đặt playerId thì coi là nhân vật cũ). */
const userOf = (c: Context<AppEnv>) => c.var.userId || c.var.playerId;

const reply = async (c: Context<AppEnv>) => {
  const now = Date.now();
  return c.json(await accountInfo(c.env, userOf(c), now, c.var.playerId));
};

accountRoutes.get('/account', reply);

accountRoutes.post('/account/delete', async c => {
  let body: unknown = null;
  try {
    body = await c.req.json();
  } catch {
    body = null;
  }
  const confirm = body && typeof body === 'object' ? (body as { confirm?: unknown }).confirm : undefined;
  if (confirm !== ACCOUNT_DELETE_CONFIRM) {
    return c.json({ error: 'Chưa xác nhận xóa tài khoản', code: 'confirm' }, 400);
  }
  const now = Date.now();
  const d = await scheduleDeletion(c.env.DB, userOf(c), now);
  console.log(`account: hẹn xóa lúc ${new Date(d.deleteAt).toISOString()}`);
  return c.json(await accountInfo(c.env, userOf(c), now, c.var.playerId));
});

accountRoutes.post('/account/delete/cancel', async c => {
  await cancelDeletion(c.env.DB, userOf(c));
  return reply(c);
});
