// Tài khoản khách theo deviceId ký, phiên 30 ngày (better-auth trên D1, plugin bearer và plugin guest-device tự viết).
// Hợp đồng:
//   authRoutes: POST /guest { deviceId, publicKey, ts, sig } -> { token, expiresAt, playerId }
//               POST /refresh (Bearer) -> như trên, cùng token, expiresAt dời thành now + 30 ngày.
//               /providers, /oauth/start, /oauth/callback/:provider, /oauth/finish, /native/:provider, /unlink,
//               /logout (oauth/routes.ts; dây ở @nxt/core net-account.ts).
//   listLinkedProviders(db, playerId): provider đã gắn, cho GET /v1/account (api-account).
//   requireSession: đọc Authorization: Bearer <token>, sai thì 401 { error, code }, đúng thì c.set('userId', ...) và nhân vật theo
//   header X-Role: c.set('playerId' = roleId, 'serverId', 'worldId').
//   Chỉ ENV_NAME "dev": chấp nhận header X-Dev-Player: <id> thay token (playerId thành dev_<id>).
//   playerId là user.id của better-auth, ổn định qua mọi lần đăng nhập của cùng thiết bị và qua liên kết,
//   dùng làm tên Durable Object PlayerActor.
// ĐẶC TẢ PHÍA CLIENT (làm theo)
// Khóa: ECDSA P-256 qua WebCrypto. Lý do chọn thay cho bí mật dùng chung HMAC: khóa riêng sinh với extractable false
// nên mã trang (kể cả XSS) không đọc ra được để mang sang máy khác; server chỉ giữ khóa công khai nên lộ D1 cũng
// không giả được thiết bị; deviceId là băm của khóa công khai nên không ai chiếm trước được deviceId của người khác;
// P-256 có ở mọi WebView (Safari, Android, Workers), Ed25519 thì Safari cũ chưa có.
//  1. Lần đầu: kp = crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']).
//     publicKey = base64url(exportKey('raw', kp.publicKey)) (65 byte, 87 ký tự; khóa công khai luôn xuất được).
//     deviceId = base64url(SHA-256(65 byte raw đó)) (43 ký tự). base64url không đệm '='.
//  2. Lưu: { keyPair, deviceId, publicKey, lastTs } vào IndexedDB (db "nxt-auth", store "device", khóa "current");
//     CryptoKey lưu thẳng được nhờ structured clone. Không có IndexedDB thì sinh extractable true, lưu JWK khóa riêng
//     vào localStorage "nxt-device" (kém an toàn hơn, chỉ làm đường lùi). Không bao giờ gửi khóa riêng đi.
//     Mất khóa (xóa dữ liệu trang) là thành tài khoản khách mới; giữ tài khoản thì liên kết.
//  3. Ký: ts = max(Date.now() + clockOffset, lastTs + 1) (ms, số nguyên), msg = "nxt-guest-v1\n" + deviceId + "\n" + ts
//     (UTF-8), sig = base64url(subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, msg)) (64 byte r||s,
//     dạng WebCrypto trả ra, 86 ký tự). Lưu lastTs = ts.
//  4. POST /v1/auth/guest, JSON { deviceId, publicKey, ts, sig } -> 200 { token, expiresAt (ms), playerId }.
//     401 code "clock_skew" hoặc "replay" kèm serverNow: đặt clockOffset = serverNow - Date.now(), ký lại, thử một lần.
//     401 "bad_signature", 400 "bad_request": lỗi client, không thử lại.
//  5. Lưu phiên { token, expiresAt, playerId } (localStorage "nxt-session"), gửi Authorization: Bearer <token>.
//  6. Còn dưới 7 ngày thì POST /v1/auth/refresh (Bearer) -> { token, expiresAt, playerId }. Bất kỳ route nào trả 401
//     thì đăng nhập khách lại (bước 3, 4): cùng khóa nên ra cùng playerId.
import { Hono } from 'hono';
import type { Context, MiddlewareHandler } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { isAPIError } from 'better-auth/api';
import type { AppEnv } from '../env';
import { getAuth, SESSION_SECONDS } from './auth';
import { bearerToken, cacheGet, cacheSet, forgetSession, lookupSession } from './session';
import { oauthRoutes } from './oauth/routes';
import { passwordRoutes } from './password';
import type { GuestSignInResult } from './guest-plugin';
import { ROLE_HEADER } from '@nxt/core';
import { resolveRole } from '../servers/registry';

export { SESSION_DAYS } from './auth';
export { clearSessionCache } from './session';
export { listLinkedProviders } from './oauth/links';
export { usernameOf } from './password';

const unauthorized = (c: Context<AppEnv>) => c.json({ error: 'Chưa đăng nhập', code: 'unauthorized' }, 401);

export const authRoutes = new Hono<AppEnv>();

authRoutes.post('/guest', async c => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Thân yêu cầu không phải JSON', code: 'bad_request' }, 400);
  }
  try {
    // Endpoint không khai schema (tự kiểm trong parseGuestBody) nên kiểu body của better-call là undefined.
    const signIn = getAuth(c.env).api.guestSignIn as (i: { body: unknown; headers: Headers }) => Promise<GuestSignInResult>;
    const r = await signIn({ body, headers: c.req.raw.headers });
    return c.json({ token: r.token, expiresAt: r.expiresAt, playerId: r.playerId });
  } catch (err) {
    if (isAPIError(err)) {
      const b = (err.body ?? {}) as { message?: string; code?: string; serverNow?: number };
      const out: Record<string, unknown> = { error: b.message || 'Đăng nhập khách thất bại', code: b.code };
      if (b.serverNow !== undefined) out.serverNow = b.serverNow;
      return c.json(out, err.statusCode as ContentfulStatusCode);
    }
    throw err;
  }
});

authRoutes.post('/refresh', async c => {
  const token = bearerToken(c);
  if (!token) return unauthorized(c);
  const s = await lookupSession(c.env, token);
  if (!s) return unauthorized(c);
  const ctx = await getAuth(c.env).$context;
  const now = Date.now();
  const expiresAt = new Date(now + SESSION_SECONDS * 1000);
  await ctx.internalAdapter.updateSession(token, { expiresAt, updatedAt: new Date(now) });
  forgetSession(token);
  return c.json({ token, expiresAt: expiresAt.getTime(), playerId: s.playerId });
});

// OAuth Google, Apple, Zalo, unlink, logout (oauth/routes.ts, đặc tả ở @nxt/core net-account.ts).
authRoutes.route('/', oauthRoutes);
// tên tài khoản và mật khẩu (password.ts).
authRoutes.route('/', passwordRoutes);

/**
 * Tài khoản của request (Bearer, bản dev nhận X-Dev-Player thành dev_<id>); không có hay sai thì null. Route công khai muốn biết
 * người xem (GET /v1/servers hiện máy chủ ẩn cho người đã có nhân vật ở đó) gọi trực tiếp.
 */
export async function sessionUserId(c: Context<AppEnv>): Promise<string | null> {
  const dev = c.env.ENV_NAME === 'dev' ? c.req.header('X-Dev-Player') : undefined;
  if (dev && /^[a-zA-Z0-9_-]{1,64}$/.test(dev)) return `dev_${dev}`;
  const token = bearerToken(c);
  if (!token) return null;
  const now = Date.now();
  const cached = cacheGet(token, now);
  if (cached) return cached;
  const s = await lookupSession(c.env, token);
  if (!s) return null;
  cacheSet(token, s.playerId, s.expiresAt, now);
  return s.playerId;
}

/**
 * Token cho tài khoản (userId), header X-Role chọn nhân vật (servers/registry.ts resolveRole). Gán c.var.userId,
 * c.var.playerId = roleId, c.var.serverId, c.var.worldId. Không gửi X-Role thì nhân vật cũ roleId = userId (client cũ).
 * Nhân vật lạ hay máy chủ không chơi được thì 403 { error, code } (role_invalid, role_blocked).
 */
export const requireSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const userId = await sessionUserId(c);
  if (!userId) return unauthorized(c);
  // Client cũ (không X-Role) chơi qua /v1/state, /v1/cmd: tài khoản chưa có dòng roles thì tạo nhân vật Alpha role_id = userId.
  // Các đường khác (nhất là /v1/roles của client mới) không tạo, để tài khoản mới tự chọn máy chủ.
  const ensureLegacy = c.req.path === '/v1/state' || c.req.path === '/v1/cmd';
  // Đường mức tài khoản không bị chặn khi Alpha bảo trì, đang xóa hay đã đóng (không gửi X-Role).
  const roleOptional = /^\/v1\/(roles|account)(\/|$)/.test(c.req.path);
  const r = await resolveRole(c.env, userId, c.req.header(ROLE_HEADER) || undefined, { ensureLegacy, roleOptional });
  if (!r.ok) return c.json({ error: r.error, code: r.code, status: r.serverStatus }, r.status);
  c.set('userId', userId);
  c.set('playerId', r.role.roleId);
  c.set('serverId', r.role.serverId);
  c.set('worldId', r.role.worldId);
  return next();
};
