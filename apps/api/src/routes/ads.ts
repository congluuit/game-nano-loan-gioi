// /v1/ads/*. Hợp đồng route ở @nxt/core net-ads.ts.
// Callback SSV /v1/ads/ssv không qua phiên (index.ts gắn requireSession cho mọi /v1/ads/* trừ /v1/ads/ssv).
// Lượt mỗi ngày của placement do core giữ (idle.ad.perDay, đếm khi lệnh chạy); ở đây chỉ chặn sớm để không phát quảng cáo vô ích,
// và thêm giới hạn riêng của web (không có SSV): webPerDay, minGapSeconds, webMinWatchSeconds (online/ads.json).
import { Hono } from 'hono';
import { dayKey, defaultContent, idlePreview, isAdPlacement } from '@nxt/core';
import type { AdPlacement, AdSessionResponse, AdTokenResponse, GameContent, PlayerState } from '@nxt/core';
import { economy, onlineAds } from '@nxt/data';
import type { AppEnv, Env } from '../env';
import { ApiError, errorJson } from './errors';
import { parseSsvQuery, verifySsvSignature } from '../ads/ssv';
import { verifierKey } from '../ads/keys';
import { NONCE_RE, adTokenSecret, newNonce, signAdToken } from '../ads/token';
import { dayStats, getSession, insertSession, markRewarded, txSeen } from '../ads/store';
import type { AdPlatform, AdSessionRow } from '../ads/store';

export const adsRoutes = new Hono<AppEnv>();

const PLATFORMS: readonly AdPlatform[] = ['android', 'ios', 'web'];
/** Origin của bản cài Capacitor (iOS, Android): không được xin phiên web (web không có SSV nên dễ bỏ qua quảng cáo). */
const NATIVE_ORIGINS: ReadonlySet<string> = new Set(['capacitor://localhost', 'https://localhost', 'http://localhost', 'ionic://localhost']);

/**
 * Platform 'web' chỉ nhận khi Origin là trang web của game: cùng origin với API (production phục vụ game và API
 * chung một tên miền) hoặc có trong ALLOWED_ORIGINS, và không phải origin của bản cài.
 */
export function webOrigin(origin: string | undefined, requestUrl: string, allowed: string): boolean {
  if (!origin || NATIVE_ORIGINS.has(origin)) return false;
  if (origin === new URL(requestUrl).origin) return true;
  return allowed.split(',').map(s => s.trim()).includes(origin);
}
let content: GameContent | null = null;

/** Lượt còn hôm nay của placement theo state (core). Bỏ Quảng Cáo thì 0 (claim_idle tự nhân, không cần xem). */
export function placementLeft(state: PlayerState, placement: AdPlacement, now: number): { left: number; reason?: string } {
  const c = (content ??= defaultContent());
  switch (placement) {
    case 'idle_double': {
      if (state.entitlements.noAds) return { left: 0, reason: 'Đã có Bỏ Quảng Cáo, nhận treo máy tự nhân đôi' };
      const ad = idlePreview(state, now, c).ad;
      if (!ad.unlocked) return { left: 0, reason: 'Quảng cáo nhân đôi chưa mở' };
      return ad.left > 0 ? { left: ad.left } : { left: 0, reason: 'Hết lượt quảng cáo nhân đôi hôm nay' };
    }
  }
}

function actor(env: Env, playerId: string) {
  return env.PLAYER.get(env.PLAYER.idFromName(playerId));
}

async function readJson(c: { req: { json: () => Promise<unknown> } }): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw new ApiError(400, 'Thân yêu cầu không phải JSON');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'Thân yêu cầu phải là object');
  return body as Record<string, unknown>;
}

async function tokenFor(env: Env, row: AdSessionRow): Promise<AdTokenResponse> {
  const secret = adTokenSecret(env);
  if (!secret) throw new ApiError(503, 'Máy chủ chưa cấu hình khóa quảng cáo');
  const expiresAt = (row.rewarded_at ?? 0) + onlineAds.tokenSeconds * 1000;
  return { token: await signAdToken(secret, row.player_id, row.nonce, row.placement, expiresAt), placement: row.placement, expiresAt };
}

async function ownSession(env: Env, playerId: string, nonce: unknown): Promise<AdSessionRow> {
  if (typeof nonce !== 'string' || !NONCE_RE.test(nonce)) throw new ApiError(400, 'nonce sai');
  const row = await getSession(env.DB, nonce);
  if (!row || row.player_id !== playerId) throw new ApiError(404, 'Không có phiên quảng cáo này');
  return row;
}

const gapMs = () => onlineAds.minGapSeconds * 1000;

adsRoutes.post('/ads/session', async c => {
  const body = await readJson(c);
  const { placement, platform } = body;
  if (!isAdPlacement(placement)) throw new ApiError(400, 'placement sai');
  if (typeof platform !== 'string' || !(PLATFORMS as readonly string[]).includes(platform)) throw new ApiError(400, 'platform sai');
  if (platform === 'web' && !webOrigin(c.req.header('Origin'), c.req.url, c.env.ALLOWED_ORIGINS ?? '')) {
    throw new ApiError(403, 'Quảng cáo kiểu web chỉ dùng trên trình duyệt');
  }
  const playerId = c.var.playerId;
  const now = Date.now();
  const day = dayKey(now, economy.daily);
  const state = await actor(c.env, playerId).peekState();
  const core = placementLeft(state, placement, now);
  if (core.left <= 0) throw new ApiError(409, core.reason ?? 'Hết lượt quảng cáo hôm nay');
  const stats = await dayStats(c.env.DB, playerId, day);
  if (stats.sessions >= onlineAds.sessionsPerDay) throw new ApiError(429, 'Hôm nay xin quảng cáo nhiều quá, mai thử lại nhé');
  if (now - stats.lastRewardedAt < gapMs()) throw new ApiError(429, 'Vừa xem xong một quảng cáo, chờ ít giây nhé');
  let remaining = core.left;
  if (platform === 'web') {
    const webLeft = onlineAds.webPerDay - stats.webRewarded;
    if (webLeft <= 0) throw new ApiError(409, 'Hết lượt quảng cáo trên web hôm nay');
    remaining = Math.min(remaining, webLeft);
  }
  const nonce = newNonce();
  const expiresAt = now + onlineAds.sessionSeconds * 1000;
  await insertSession(c.env.DB, { nonce, player_id: playerId, placement, platform: platform as AdPlatform, day, created_at: now, expires_at: expiresAt });
  const res: AdSessionResponse = { nonce, expiresAt, remaining };
  return c.json(res);
});

adsRoutes.get('/ads/token', async c => {
  const row = await ownSession(c.env, c.var.playerId, c.req.query('nonce'));
  if (row.rewarded_at === null) {
    if (row.expires_at <= Date.now()) throw new ApiError(410, 'Phiên quảng cáo đã hết hạn');
    return c.json({ pending: true }, 202);
  }
  const res = await tokenFor(c.env, row);
  if (res.expiresAt <= Date.now()) throw new ApiError(410, 'Phần thưởng quảng cáo đã hết hạn');
  return c.json(res);
});

adsRoutes.post('/ads/complete', async c => {
  const body = await readJson(c);
  const playerId = c.var.playerId;
  const row = await ownSession(c.env, playerId, body.nonce);
  if (row.platform !== 'web') throw new ApiError(400, 'Phiên này không phải web');
  const now = Date.now();
  if (row.rewarded_at !== null) {
    const again = await tokenFor(c.env, row);
    if (again.expiresAt <= now) throw new ApiError(410, 'Phần thưởng quảng cáo đã hết hạn');
    return c.json(again);
  }
  if (row.expires_at <= now) throw new ApiError(410, 'Phiên quảng cáo đã hết hạn');
  if (now - row.created_at < onlineAds.webMinWatchSeconds * 1000) throw new ApiError(429, 'Quảng cáo chưa xem xong');
  const stats = await dayStats(c.env.DB, playerId, row.day);
  if (stats.webRewarded >= onlineAds.webPerDay) throw new ApiError(409, 'Hết lượt quảng cáo trên web hôm nay');
  if (now - stats.lastRewardedAt < gapMs()) throw new ApiError(429, 'Vừa xem xong một quảng cáo, chờ ít giây nhé');
  if (!(await markRewarded(c.env.DB, row.nonce, playerId, now, null, null))) throw new ApiError(409, 'Phiên quảng cáo không còn dùng được');
  return c.json(await tokenFor(c.env, { ...row, rewarded_at: now }));
});

// Callback SSV của AdMob. Trả 200 cho mọi callback có chữ ký đúng (kể cả nonce lạ, gửi lặp) để Google không gửi lại mãi;
// chữ ký sai 403, sai dạng 400. Lần bấm "Xác minh URL" trong bảng AdMob không có custom_data: chữ ký đúng là 200.
adsRoutes.get('/ads/ssv', async c => {
  if (c.env.ADMOB_SSV !== '1') return errorJson(c, 404, 'SSV đang tắt');
  const parsed = parseSsvQuery(new URL(c.req.url).search);
  if (!parsed) return errorJson(c, 400, 'Callback SSV sai dạng');
  const key = await verifierKey(parsed.params.keyId);
  if (!key) return errorJson(c, 403, 'key_id lạ');
  if (!(await verifySsvSignature(parsed, key))) return errorJson(c, 403, 'Chữ ký SSV sai');
  const { customData, userId, transactionId, adUnit } = parsed.params;
  if (!customData) return c.body(null, 200);
  if (!NONCE_RE.test(customData) || !userId) {
    console.warn('ads ssv: custom_data hoặc user_id sai dạng');
    return c.body(null, 200);
  }
  if (transactionId && (await txSeen(c.env.DB, transactionId))) return c.body(null, 200);
  const ok = await markRewarded(c.env.DB, customData, userId, Date.now(), transactionId || null, adUnit || null);
  if (!ok) console.warn(`ads ssv: không ghi được nonce ${customData.slice(0, 6)} (lạ, hết hạn, sai người hoặc đã thưởng)`);
  return c.body(null, 200);
});
