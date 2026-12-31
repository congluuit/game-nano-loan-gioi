// Kiểu dây của quảng cáo thưởng. Game gọi qua apps/game/src/platform/ads-*.ts.
// Luồng native (AdMob rewarded, SSV): game xin phiên quảng cáo, đặt customData = nonce và userId = playerId cho SDK, xem xong thì
// AdMob gọi callback SSV về server; game hỏi lại server lấy adToken rồi gửi lệnh kèm opts.adToken. Luồng web (H5 Games Ads):
// server không có callback, game báo xong bằng POST /v1/ads/complete (giới hạn chặt hơn theo online/ads.json).
// Route:
//   POST /v1/ads/session  AdSessionBody (Bearer)  -> AdSessionResponse   tạo nonce cho một lượt xem (409 hết lượt, 429 quá dày)
//   GET  /v1/ads/ssv?...  (không phiên)           -> 200 rỗng            callback SSV của AdMob, kiểm chữ ký ECDSA của Google
//   GET  /v1/ads/token?nonce= (Bearer)            -> AdTokenResponse     lấy token sau khi SSV tới (202 AdPendingResponse khi chưa tới)
//   POST /v1/ads/complete AdCompleteBody (Bearer) -> AdTokenResponse     web: tự báo xong (không có SSV)
// adToken dùng một lần, có hạn (online/ads.json tokenSeconds), PlayerActor kiểm bằng objects/ad-proof.ts.
import type { AdPlacement } from './ctx';

/** Mọi placement server nhận (khớp AdPlacement của ctx.ts). */
export const AD_PLACEMENTS: readonly AdPlacement[] = ['idle_double'];

export const isAdPlacement = (x: unknown): x is AdPlacement => typeof x === 'string' && (AD_PLACEMENTS as readonly string[]).includes(x);

export interface AdSessionBody {
  placement: AdPlacement;
  platform: 'android' | 'ios' | 'web';
}

export interface AdSessionResponse {
  nonce: string;
  /** Hết hạn lúc (ms server). */
  expiresAt: number;
  /** Còn bấy nhiêu lượt hôm nay ở placement này (đã tính cả giới hạn web). */
  remaining: number;
}

export interface AdCompleteBody {
  nonce: string;
}

export interface AdTokenResponse {
  token: string;
  placement: AdPlacement;
  expiresAt: number;
}

/** GET /v1/ads/token trả 202 khi callback SSV chưa tới. */
export interface AdPendingResponse {
  pending: true;
}
