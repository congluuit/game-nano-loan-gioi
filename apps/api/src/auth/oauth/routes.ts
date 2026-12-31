// Route OAuth gắn dưới /v1/auth (auth/index.ts). Đặc tả dây ở @nxt/core net-account.ts (phần Auth).
// Luồng web:
//  1. Game POST /oauth/start { provider, mode, returnTo } (kèm Bearer nếu có) -> { url }. Server sinh state (32 byte),
//     PKCE verifier, nonce, lưu ở bảng verification 10 phút cùng mode, returnTo, userId của Bearer.
//  2. Game location.assign(url). Người dùng đồng ý ở provider, provider gọi GET (Google, Zalo) hoặc POST form_post (Apple)
//     /oauth/callback/:provider?code&state.
//  3. Server lấy state ra (một lần), đổi code, kiểm id token hoặc gọi Graph API, áp quy tắc link/login (flow.ts), ghi
//     kết quả vào ticket một lần (2 phút) rồi chuyển hướng về returnTo?oauth=<ticket>. Lỗi: returnTo?oauth_error=<code>.
//  4. Game đọc ?oauth, xóa khỏi thanh địa chỉ, POST /oauth/finish { ticket } -> AuthFinishResponse (phiên mới khi đổi người).
// Không token, mã nào nằm trong URL ngoài ticket ngắn hạn; phiên chỉ trao qua finish.
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AuthFinishResponse, AuthProvider, OAuthErrorCode } from '@nxt/core';
import type { AppEnv } from '../../env';
import { createSessionFor, currentSession, destroySession, bearerToken } from '../session';
import type { ValidSession } from '../session';
import { OAuthError, isOAuthError } from './errors';
import { playerSummary, resolveIdentity } from './flow';
import type { Outcome } from './flow';
import { countDevices, deleteLink, findUserLink, listLinkedProviders } from './links';
import { usernameOf } from '../password';
import {
  authorizeUrl,
  enabledProviders,
  exchangeCode,
  isProvider,
  nativeEnabled,
  verifyAppleIdToken,
  verifyGoogleIdToken,
  webEnabled,
} from './providers';
import { peekTicket, pkceChallenge, purgeExpired, randomToken, saveState, saveTicket, takeState, takeTicket } from './store';

export const oauthRoutes = new Hono<AppEnv>();

const fail = (c: Context<AppEnv>, e: OAuthError) => c.json({ error: e.message, code: e.code }, e.status);

async function body(c: Context<AppEnv>): Promise<Record<string, unknown>> {
  try {
    const v: unknown = await c.req.json();
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    // rơi xuống lỗi chung
  }
  throw new OAuthError('bad_request', 'Thân yêu cầu sai');
}

/**
 * Link quay về của vỏ native (apps/game/src/net/account.ts NATIVE_OAUTH_RETURN): scheme riêng nxt, host
 * "open". Trang game native là https://localhost hay capacitor://localhost nên trình duyệt ngoài chỉ quay về app được bằng
 * scheme này (hoặc App Link https của tên miền production, đã nằm trong ALLOWED_ORIGINS).
 */
export const NATIVE_RETURN_SCHEME = 'nxt:';
export const NATIVE_RETURN_HOST = 'open';

/**
 * returnTo phải là http(s) có origin nằm trong ALLOWED_ORIGINS, hoặc nxt://open/<đường> của vỏ native; không thì có thể bị
 * dùng để đưa ticket sang trang lạ.
 */
export function checkReturnTo(allowed: string, returnTo: unknown): string {
  if (typeof returnTo !== 'string' || returnTo.length > 2048) throw new OAuthError('bad_return', 'returnTo không hợp lệ');
  let url: URL;
  try {
    url = new URL(returnTo);
  } catch {
    throw new OAuthError('bad_return', 'returnTo không hợp lệ');
  }
  if (url.protocol === NATIVE_RETURN_SCHEME) {
    if (url.host !== NATIVE_RETURN_HOST || url.username || url.password || url.port) {
      throw new OAuthError('bad_return', 'returnTo không thuộc trang game');
    }
    url.hash = '';
    return url.toString();
  }
  const origins = (allowed ?? '').split(',').map(s => s.trim()).filter(Boolean);
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !origins.includes(url.origin)) {
    throw new OAuthError('bad_return', 'returnTo không thuộc trang game');
  }
  url.hash = '';
  return url.toString();
}

function backTo(returnTo: string, key: 'oauth' | 'oauth_error', value: string): string {
  const url = new URL(returnTo);
  url.searchParams.delete('oauth');
  url.searchParams.delete('oauth_error');
  url.searchParams.set(key, value);
  return url.toString();
}

function mode(v: unknown): 'link' | 'login' {
  if (v === 'link' || v === 'login') return v;
  throw new OAuthError('bad_request', 'mode phải là link hoặc login');
}

async function finishResponse(c: Context<AppEnv>, outcome: Outcome, current: ValidSession | null): Promise<AuthFinishResponse> {
  const env = c.env;
  const session = current && current.playerId === outcome.userId ? current : await createSessionFor(env, outcome.userId);
  const out: AuthFinishResponse = {
    token: session.token,
    expiresAt: session.expiresAt,
    playerId: outcome.userId,
    providers: await listLinkedProviders(env.DB, outcome.userId),
    switched: outcome.switched,
  };
  if (outcome.conflictUserId) out.conflict = await playerSummary(env, outcome.conflictUserId);
  return out;
}

function guard(handler: (c: Context<AppEnv>) => Promise<Response>) {
  return async (c: Context<AppEnv>) => {
    try {
      return await handler(c);
    } catch (err) {
      if (isOAuthError(err)) return fail(c, err);
      throw err;
    }
  };
}

oauthRoutes.get('/providers', c => c.json({ providers: enabledProviders(c.env) }));

oauthRoutes.post(
  '/oauth/start',
  guard(async c => {
    const b = await body(c);
    if (!isProvider(b.provider)) throw new OAuthError('bad_request', 'provider lạ');
    const provider = b.provider;
    const m = mode(b.mode);
    const returnTo = checkReturnTo(c.env.ALLOWED_ORIGINS, b.returnTo);
    if (!webEnabled(c.env, provider)) throw new OAuthError('provider_disabled', 'Chưa bật đăng nhập bằng provider này', 403);
    const current = await currentSession(c);
    if (m === 'link' && !current) throw new OAuthError('unauthorized', 'Cần đăng nhập để liên kết', 401);
    const state = randomToken(32);
    const verifier = randomToken(32);
    const nonce = randomToken(16);
    await saveState(c.env.DB, state, { provider, mode: m, returnTo, verifier, nonce, userId: current?.playerId ?? null });
    try {
      c.executionCtx.waitUntil(purgeExpired(c.env.DB).catch(() => undefined));
    } catch {
      // Không có executionCtx (test gọi app.request): bỏ qua dọn dẹp.
    }
    return c.json({ url: authorizeUrl(c.env, provider, { state, challenge: await pkceChallenge(verifier), nonce }) });
  }),
);

async function callbackParams(c: Context<AppEnv>): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (c.req.method === 'POST') {
    try {
      const form = await c.req.parseBody();
      for (const [k, v] of Object.entries(form)) if (typeof v === 'string') out[k] = v;
    } catch {
      // thân hỏng: coi như thiếu tham số
    }
  } else {
    for (const [k, v] of Object.entries(c.req.query())) if (typeof v === 'string') out[k] = v;
  }
  return out;
}

const callback = async (c: Context<AppEnv>) => {
  const provider = c.req.param('provider');
  if (!isProvider(provider)) return fail(c, new OAuthError('bad_request', 'provider lạ', 404));
  const p = await callbackParams(c);
  const rec = await takeState(c.env.DB, p.state ?? '');
  if (!rec || rec.provider !== provider) {
    return fail(c, new OAuthError('bad_state', 'Phiên đăng nhập đã hết hạn, hãy thử lại từ trong game'));
  }
  // Apple form_post là POST chéo trang: trả 303 để trình duyệt chuyển sang GET.
  const status = c.req.method === 'POST' ? 303 : 302;
  const bail = (code: OAuthErrorCode) => c.redirect(backTo(rec.returnTo, 'oauth_error', code), status);
  try {
    if (!webEnabled(c.env, provider)) return bail('provider_disabled');
    if (p.error || !p.code) return bail('denied');
    const identity = await exchangeCode(c.env, provider as AuthProvider, {
      code: p.code.slice(0, 2048),
      verifier: rec.verifier,
      nonce: rec.nonce,
      appleUser: p.user,
    });
    const outcome = await resolveIdentity(c.env, provider, identity, rec.mode, rec.userId);
    const ticket = await saveTicket(c.env.DB, { ...outcome, startedBy: rec.userId });
    return c.redirect(backTo(rec.returnTo, 'oauth', ticket), status);
  } catch (err) {
    if (isOAuthError(err)) return bail(err.code);
    console.error('oauth callback', provider, err);
    return bail('provider_error');
  }
};

oauthRoutes.get('/oauth/callback/:provider', callback);
oauthRoutes.post('/oauth/callback/:provider', callback);

oauthRoutes.post(
  '/oauth/finish',
  guard(async c => {
    const b = await body(c);
    const ticket = typeof b.ticket === 'string' ? b.ticket : '';
    const current = await currentSession(c);
    const peeked = await peekTicket(c.env.DB, ticket);
    if (!peeked) throw new OAuthError('bad_ticket', 'Ticket đã dùng hoặc hết hạn');
    // Ticket gắn với phiên lúc start: người khác cầm được ticket cũng không finish được (ticket vẫn còn cho chủ của nó).
    if (peeked.startedBy && current?.playerId !== peeked.startedBy) {
      throw new OAuthError('unauthorized', 'Ticket không thuộc phiên này, hãy đăng nhập lại từ trong game', 401);
    }
    // Conflict chưa quyết: giữ ticket để lần finish sau với switch true đổi sang tài khoản kia.
    if (peeked.conflictUserId && b.switch !== true) {
      return c.json(await finishResponse(c, { userId: peeked.userId, switched: false, conflictUserId: peeked.conflictUserId }, current));
    }
    const rec = await takeTicket(c.env.DB, ticket);
    if (!rec) throw new OAuthError('bad_ticket', 'Ticket đã dùng hoặc hết hạn');
    if (rec.conflictUserId && b.switch === true) {
      return c.json(await finishResponse(c, { userId: rec.conflictUserId, switched: rec.conflictUserId !== current?.playerId }, current));
    }
    return c.json(await finishResponse(c, { userId: rec.userId, switched: rec.switched }, current));
  }),
);

oauthRoutes.post(
  '/native/:provider',
  guard(async c => {
    const provider = c.req.param('provider');
    if (!isProvider(provider)) throw new OAuthError('bad_request', 'provider lạ');
    if (!nativeEnabled(c.env, provider)) throw new OAuthError('provider_disabled', 'Chưa bật đăng nhập native bằng provider này', 403);
    const b = await body(c);
    const m = mode(b.mode);
    if (typeof b.idToken !== 'string' || b.idToken.length < 20 || b.idToken.length > 8192) throw new OAuthError('bad_request', 'idToken sai');
    const nonce = typeof b.nonce === 'string' && b.nonce ? b.nonce.slice(0, 256) : undefined;
    const current = await currentSession(c);
    if (m === 'link' && !current) throw new OAuthError('unauthorized', 'Cần đăng nhập để liên kết', 401);
    const identity =
      provider === 'google'
        ? await verifyGoogleIdToken(c.env, b.idToken, nonce, true)
        : await verifyAppleIdToken(c.env, b.idToken, nonce, true);
    const outcome = await resolveIdentity(c.env, provider, identity, m, current?.playerId ?? null);
    return c.json(await finishResponse(c, outcome, current));
  }),
);

oauthRoutes.post(
  '/unlink',
  guard(async c => {
    const current = await currentSession(c);
    if (!current) throw new OAuthError('unauthorized', 'Chưa đăng nhập', 401);
    const b = await body(c);
    if (!isProvider(b.provider)) throw new OAuthError('bad_request', 'provider lạ');
    const db = c.env.DB;
    if (!(await findUserLink(db, current.playerId, b.provider))) throw new OAuthError('not_linked', 'Chưa liên kết provider này', 404);
    const others = (await listLinkedProviders(db, current.playerId)).filter(l => l.provider !== b.provider).length;
    if (others === 0 && !(await usernameOf(db, current.playerId)) && (await countDevices(db, current.playerId)) === 0) {
      throw new OAuthError('last_login', 'Đây là cách đăng nhập duy nhất còn lại của tài khoản', 409);
    }
    await deleteLink(db, current.playerId, b.provider);
    return c.json({ providers: await listLinkedProviders(db, current.playerId) });
  }),
);

oauthRoutes.post(
  '/logout',
  guard(async c => {
    const token = bearerToken(c);
    if (!token) throw new OAuthError('unauthorized', 'Chưa đăng nhập', 401);
    await destroySession(c.env, token);
    return c.json({ ok: true });
  }),
);
