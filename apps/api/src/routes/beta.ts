// /v1/beta/*. Hợp đồng route ở @nxt/core net-beta.ts. index.ts đã gắn requireSession, banCheck.
//   POST /v1/beta/purchase { product } -> BetaPurchaseResponse  beta tắt 403 beta_off, gói lạ 400, core từ chối 409 { error }.
//        Cấp thẳng qua grantPurchase (không qua hàng đợi, để trả lời là đã cấp): source 'beta', txId "beta:<uuid>", amountVnd 0
//        nên biên lai không tính doanh thu. Điểm VIP, tổng nạp (mở Nạp Đầu) do core tính theo giá gói nên vẫn đúng như mua thật.
//   POST /v1/beta/ad { placement }     -> AdTokenResponse       beta tắt 403 beta_off, placement sai 400.
//        Ký adToken ngay (nonce mới, hạn onlineAds.tokenSeconds) như thể đã xem xong; lượt trong ngày vẫn do core giới hạn khi
//        lệnh dùng token chạy (objects/ad-proof.ts tiêu token).
// Cờ beta đọc qua readBeta (objects/player-beta.ts, giữ trong isolate BETA_KEEP_MS).
// Beta theo máy chủ của nhân vật (c.var.serverId): bật khi máy chủ có perks.beta (Alpha Test) hoặc cờ chung live:flags,
// cờ riêng KV srv:<id>:flags đè lên (readBeta).
import { Hono } from 'hono';
import type { Context } from 'hono';
import { BETA_SOURCE, BETA_TX_PREFIX, isAdPlacement } from '@nxt/core';
import type { AdTokenResponse, BetaPurchaseResponse } from '@nxt/core';
import { onlineAds } from '@nxt/data';
import type { AppEnv } from '../env';
import { ALPHA_SERVER_ID } from '@nxt/core';
import { ApiError } from './errors';
import { grantPurchase, knownProduct } from '../purchases/grant';
import { adTokenSecret, newNonce, signAdToken } from '../ads/token';
import { readBeta } from '../objects/player-beta';

export const betaRoutes = new Hono<AppEnv>();

async function readJson(c: Context<AppEnv>): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw new ApiError(400, 'Thân yêu cầu không phải JSON');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'Thân yêu cầu phải là object');
  return body as Record<string, unknown>;
}

const betaOff = (c: Context<AppEnv>) => c.json({ error: 'Chế độ Beta chưa bật', code: 'beta_off' }, 403);

/** Beta của máy chủ nhân vật đang chơi bật chưa. */
const betaOn = async (c: Context<AppEnv>) => (await readBeta(c.env, c.var.serverId || ALPHA_SERVER_ID)).enabled;

betaRoutes.post('/beta/purchase', async c => {
  if (!(await betaOn(c))) return betaOff(c);
  const { product } = await readJson(c);
  if (typeof product !== 'string' || !knownProduct(product)) throw new ApiError(400, 'Gói không có');
  const txId = `${BETA_TX_PREFIX}${crypto.randomUUID()}`;
  const r = await grantPurchase(c.env, { playerId: c.var.playerId, product, txId, source: BETA_SOURCE, amountVnd: 0, at: Date.now() });
  if (!r.ok) return c.json({ error: r.error ?? 'Không cấp được gói' }, 409);
  return c.json<BetaPurchaseResponse>({ ok: true, product, txId });
});

betaRoutes.post('/beta/ad', async c => {
  if (!(await betaOn(c))) return betaOff(c);
  const { placement } = await readJson(c);
  if (!isAdPlacement(placement)) throw new ApiError(400, 'placement sai');
  const secret = adTokenSecret(c.env);
  if (!secret) throw new ApiError(503, 'Máy chủ chưa cấu hình khóa quảng cáo');
  const expiresAt = Date.now() + onlineAds.tokenSeconds * 1000;
  const token = await signAdToken(secret, c.var.playerId, newNonce(), placement, expiresAt);
  return c.json<AdTokenResponse>({ token, placement, expiresAt });
});
