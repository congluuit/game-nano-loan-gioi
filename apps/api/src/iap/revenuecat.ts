// Đọc webhook RevenueCat. Hàm thuần, không đụng D1 hay DO: routes/iap.ts gọi rồi đẩy kết quả vào hàng đợi.
// Tài liệu sự kiện: https://www.revenuecat.com/
//   Thân: { api_version, event: { id, type, app_user_id, original_app_user_id, aliases, product_id, transaction_id,
//          original_transaction_id, purchased_at_ms, event_timestamp_ms, environment, store, price, price_in_purchased_currency,
//          currency, cancel_reason, ... } }
// Quy tắc:
//   - INITIAL_PURCHASE, NON_RENEWING_PURCHASE, RENEWAL: cấp gói (txId "rc:" + transaction_id, thiếu thì "rc:ev:" + id sự kiện).
//     Gói lạ (mã cửa hàng không có trong online/iap.json) vẫn đẩy với product là mã gốc để purchases/grant.ts ghi failed
//     (tiền đã trừ, cần soát tay), không cấp gì.
//   - CANCELLATION có cancel_reason CUSTOMER_SUPPORT (cửa hàng hoàn tiền) và REFUND (phòng bản API sau): ghi hoàn tiền cho đúng
//     giao dịch rồi thu hồi quyền lợi (purchases/refund.ts). CANCELLATION khác (tắt gia hạn, lỗi thanh toán) bỏ qua vì gói đều là mua lẻ.
//   - Còn lại (TEST, EXPIRATION, BILLING_ISSUE, PRODUCT_CHANGE, TRANSFER, UNCANCELLATION, REFUND_REVERSED...): bỏ qua.
//   - playerId: app_user_id, nếu là id ẩn danh ($RCAnonymousID:...) thì lấy original_app_user_id hay aliases không ẩn danh đầu
//     tiên; không có thì bỏ qua (game logIn bằng playerId trước khi bán nên hiếm gặp).
//     playerId là roleId (nhân vật). Game logIn RevenueCat bằng roleId khi vào nhân vật (đổi máy chủ thì logIn lại), nên
//     gói mua vào đúng nhân vật đang chơi; app_user_id đứng trước aliases vì một máy có thể từng logIn nhiều nhân vật.
//     purchases/grant.ts kiểm nhân vật có thật qua roles (playerExists) và ghi server_id của nhân vật.
//   - amountVnd: price_in_purchased_currency khi currency là VND, không thì giá products.json; môi trường SANDBOX ghi 0 để số
//     doanh thu không lẫn tiền thử (quyền lợi vẫn cấp: Apple duyệt app bằng sandbox trên bản production).
import { iapProductOf } from '@nxt/data';
import { defaultContent } from '@nxt/core';
import type { PurchaseMessage } from '../env';

export interface RcEvent {
  id?: string;
  type?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  product_id?: string;
  transaction_id?: string | null;
  original_transaction_id?: string | null;
  purchased_at_ms?: number | null;
  event_timestamp_ms?: number;
  environment?: string;
  store?: string;
  price_in_purchased_currency?: number | null;
  currency?: string | null;
  cancel_reason?: string | null;
}

export type RcDecision =
  | { action: 'grant'; msg: PurchaseMessage; event: string; sandbox: boolean }
  | { action: 'refund'; msg: PurchaseMessage; event: string; sandbox: boolean }
  | { action: 'ignored'; reason: string; event: string };

const GRANT_TYPES: ReadonlySet<string> = new Set(['INITIAL_PURCHASE', 'NON_RENEWING_PURCHASE', 'RENEWAL']);
const ANON_PREFIX = '$RCAnonymousID:';

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** playerId của sự kiện: id không ẩn danh đầu tiên trong app_user_id, original_app_user_id, aliases. */
export function rcPlayerId(e: RcEvent): string {
  const ids = [str(e.app_user_id), str(e.original_app_user_id), ...(Array.isArray(e.aliases) ? e.aliases.map(str) : [])];
  return ids.find(id => id.length > 0 && !id.startsWith(ANON_PREFIX)) ?? '';
}

/** Mã giao dịch hệ thống của sự kiện RevenueCat. */
export function rcTxId(e: RcEvent): string {
  const tx = str(e.transaction_id);
  if (tx) return `rc:${tx}`;
  const id = str(e.id);
  return id ? `rc:ev:${id}` : '';
}

function amountOf(e: RcEvent, product: string, sandbox: boolean): number {
  if (sandbox) return 0;
  const paid = e.price_in_purchased_currency;
  if (str(e.currency).toUpperCase() === 'VND' && typeof paid === 'number' && Number.isFinite(paid) && paid >= 0) return Math.round(paid);
  return defaultContent().products.products.find(p => p.id === product)?.price ?? 0;
}

/** Quyết định cho một thân webhook (đã qua kiểm Authorization). now dùng khi sự kiện không có giờ mua. */
export function decideRevenueCat(body: unknown, now: number): RcDecision {
  const e = (body && typeof body === 'object' ? (body as { event?: unknown }).event : undefined) as RcEvent | undefined;
  if (!e || typeof e !== 'object') return { action: 'ignored', reason: 'thân không có event', event: '' };
  const type = str(e.type).toUpperCase();
  const isRefund = type === 'REFUND' || (type === 'CANCELLATION' && str(e.cancel_reason).toUpperCase() === 'CUSTOMER_SUPPORT');
  if (!GRANT_TYPES.has(type) && !isRefund) return { action: 'ignored', reason: `sự kiện ${type || 'rỗng'} không cần xử lý`, event: type };

  const playerId = rcPlayerId(e);
  if (!playerId) return { action: 'ignored', reason: 'không có app_user_id của người chơi', event: type };
  const storeId = str(e.product_id);
  if (!storeId) return { action: 'ignored', reason: 'không có product_id', event: type };
  const txId = rcTxId(e);
  if (!txId) return { action: 'ignored', reason: 'không có transaction_id', event: type };

  const product = iapProductOf(storeId) ?? storeId;
  const sandbox = str(e.environment).toUpperCase() === 'SANDBOX';
  const at = typeof e.purchased_at_ms === 'number' && Number.isFinite(e.purchased_at_ms) ? e.purchased_at_ms
    : typeof e.event_timestamp_ms === 'number' && Number.isFinite(e.event_timestamp_ms) ? e.event_timestamp_ms : now;
  const msg: PurchaseMessage = { playerId, product, txId, source: 'revenuecat', amountVnd: amountOf(e, product, sandbox), at };
  if (isRefund) return { action: 'refund', msg: { ...msg, refund: true }, event: type, sandbox };
  return { action: 'grant', msg, event: type, sandbox };
}

/**
 * Kiểm header Authorization của webhook: RevenueCat gửi nguyên chuỗi đặt ở dashboard. Nhận cả "<secret>" và "Bearer <secret>".
 * So sánh thời gian hằng.
 */
export function rcAuthOk(header: string | undefined | null, secret: string): boolean {
  if (!secret || typeof header !== 'string') return false;
  const h = header.trim();
  return safeEqual(h, secret) || safeEqual(h, `Bearer ${secret}`);
}

function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
