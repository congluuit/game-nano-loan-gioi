// Route Tuyển Dụng Nội Bộ. Sau requireSession, banCheck, rateLimitRead (index.ts). Luật ở referral/store.ts.
//   POST /v1/referral/me   { device? }       -> { code }  cấp mã lần đầu, cần đã mở tính năng referral
//   POST /v1/referral/bind { code, device? } -> { ok: true, name }  nhập mã người giới thiệu (một lần, trong bindDays ngày đầu)
// device là dấu ngẫu nhiên của trình duyệt, chỉ dùng để băm. Lỗi là { error }.
// bind ghi D1 trước rồi mới gọi referral_bind của người mới; hook objects/hooks/referral.ts báo người mời. Đứt giữa chừng thì gọi
// lại bind sẽ chạy tiếp từ dòng D1 đã có.
import { isUnlocked, defaultContent, isVirtualId, referralBindLeft, unlockLabel } from '@nxt/core';
import { referralData } from '@nxt/data';
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AppEnv } from '../env';
import { FriendsDb, friendScopeOf } from '../friends/store';
import { ReferralDb, sourceHashes } from '../referral/store';
import { errorJson } from './errors';

export const referralRoutes = new Hono<AppEnv>();

type C = Context<AppEnv>;
const DEVICE_MAX = 64;
const CODE_MAX = 32;

async function body(c: C): Promise<Record<string, unknown>> {
  try {
    const b = await c.req.json<unknown>();
    return b && typeof b === 'object' ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const playerOf = (c: C, id: string) => c.env.PLAYER.get(c.env.PLAYER.idFromName(id));

async function hashesOf(c: C, db: ReferralDb, userId: string, device: unknown): Promise<string[]> {
  const known = await db.knownMarks(userId);
  return sourceHashes(c.env, {
    ips: [c.req.header('CF-Connecting-IP') ?? '', ...known.ips],
    devices: [typeof device === 'string' ? device.slice(0, DEVICE_MAX) : '', ...known.devices]
  });
}

referralRoutes.post('/referral/me', async c => {
  const me = c.var.playerId;
  const state = await playerOf(c, me).peekState();
  const content = defaultContent();
  if (!isUnlocked(referralData.feature, state, content)) return errorJson(c, 403, `Tuyển Dụng Nội Bộ ${unlockLabel(referralData.feature, content).toLowerCase()}`);
  const now = Date.now();
  const db = new ReferralDb(c.env.DB, now);
  const code = await db.codeOf(me, c.var.serverId);
  await db.noteSource(me, c.var.serverId, await hashesOf(c, db, c.var.userId ?? me, (await body(c))['device']));
  return c.json({ code });
});

referralRoutes.post('/referral/bind', async c => {
  const me = c.var.playerId;
  const b = await body(c);
  const now = Date.now();
  const db = new ReferralDb(c.env.DB, now);
  const stub = playerOf(c, me);
  const state = await stub.peekState();
  if (state.referral?.by) return errorJson(c, 409, 'Bạn đã có người giới thiệu rồi');
  const friends = new FriendsDb(c.env.DB, now, undefined, await friendScopeOf(c.env, c.var.serverId, c.var.worldId));

  let row = await db.row(me);
  if (!row) {
    if (referralBindLeft(state, now) <= 0) return errorJson(c, 409, `Mã giới thiệu chỉ nhập được trong ${referralData.bindDays} ngày đầu`);
    const raw = typeof b['code'] === 'string' ? b['code'].slice(0, CODE_MAX) : '';
    const owner = await db.ownerOf(raw);
    const card = owner ? await friends.card(owner) : null;
    if (!owner || !card || !friends.inScope(card) || isVirtualId(owner)) return errorJson(c, 404, 'Không có mã giới thiệu này');
    const userId = c.var.userId ?? me;
    const ownerUser = await db.userOf(owner);
    if (owner === me || ownerUser === userId) return errorJson(c, 400, 'Không nhập được mã của chính mình');
    if (await friends.blockedBetween(me, owner)) return errorJson(c, 404, 'Không có mã giới thiệu này');
    if ((await db.row(owner))?.owner_id === me) return errorJson(c, 409, 'Người này do chính bạn giới thiệu');
    const mine = await hashesOf(c, db, userId, b['device']);
    // Người mời có thể chưa mở màn Tuyển Dụng trong ngày nên so thêm máy và IP phiên của họ.
    const theirs = new Set(await sourceHashes(c.env, await db.knownMarks(ownerUser)));
    const same = mine.some(h => theirs.has(h)) || (await db.sameSource(me, owner, mine)) || (await db.sameUserBound(userId, owner));
    if (!(await db.bind({ playerId: me, ownerId: owner, serverId: c.var.serverId, userId, counted: !same }))) {
      return errorJson(c, 429, 'Hôm nay mã này đã có quá nhiều người nhập, mai thử lại nhé');
    }
    await db.noteSource(me, c.var.serverId, mine);
    row = await db.row(me);
    if (!row) return errorJson(c, 500, 'Chưa ghi được mã, thử lại nhé');
  }

  const owner = await friends.card(row.owner_id);
  await friends.ensure(me, async () => state);
  const made = await friends.makeFriends(me, row.owner_id);
  if (!made.ok) console.warn(`referral kết bạn ${me}: ${made.error}`);
  const res = await stub.system({ kind: 'referral_bind', from: row.owner_id, name: owner?.name ?? '', at: row.at });
  if (!res.ok) return errorJson(c, 409, res.error);
  return c.json({ ok: true, name: owner?.name ?? '' });
});
