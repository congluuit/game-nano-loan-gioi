// Gọi /v1/pay/*. Hợp đồng ở @nxt/core net-payment.ts.
// Luồng: createPayOrder (server định giá theo products.json) -> mở checkoutUrl (chuyển trang) -> cổng xong thì server chuyển
// về returnTo kèm ?pay=<orderId> -> takePayReturn đọc và xóa tham số -> waitPayOrder hỏi trạng thái mỗi pollMs, tối đa pollMax
// lần (online/payment.json) tới khi hết "created". Quyền lợi do server cấp qua webhook; game chỉ cần refreshState.
import type { PayOrderBody, PayOrderResponse, PayOrderView } from '@nxt/core';
import { onlinePayment } from '@nxt/data';
import { API_URL, ApiError, authHeaders } from './api';
import { noteRoleFailure } from './role';
import type { Session } from './api';
import { currentSession } from './sync';
import { roleScopedKey } from './role';

export type { PayOrderResponse, PayOrderView };

const TIMEOUT_MS = 12000;
/** sessionStorage: đơn đang chờ (để biết gói nào khi quay về, và bỏ ?pay= lạ không phải của máy này). Khóa theo nhân vật (payKey). */
export const PAY_PENDING_KEY = 'nxt-pay-pending';

/** Khóa đơn chờ của nhân vật đang chơi. */
function payKey(st: Storage | null): string {
  return roleScopedKey(PAY_PENDING_KEY, st);
}

export interface PendingPay { orderId: string; product: string; at: number }

async function call<T>(path: string, s: Session, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...authHeaders(s, path) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: body !== undefined ? 'POST' : 'GET',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctl.signal
    });
  } catch (e) {
    throw new ApiError(0, e instanceof Error ? e.message : 'Lỗi mạng');
  } finally {
    clearTimeout(timer);
  }
  let data: unknown = null;
  try { data = await res.json(); } catch { /* thân rỗng */ }
  if (!res.ok) {
    noteRoleFailure(res.status, data);
    const d = (data && typeof data === 'object' ? data : {}) as { error?: unknown; code?: unknown };
    throw new ApiError(res.status, typeof d.error === 'string' ? d.error : `HTTP ${res.status}`, typeof d.code === 'string' ? d.code : undefined);
  }
  if (data === null) throw new ApiError(res.status || 502, 'Server trả thân rỗng');
  return data as T;
}

async function session(): Promise<Session> {
  const s = await currentSession();
  if (!s) throw new ApiError(0, 'Chưa kết nối được máy chủ');
  return s;
}

export async function createPayOrder(product: string, returnTo: string): Promise<PayOrderResponse> {
  const body: PayOrderBody = { product, returnTo };
  return call<PayOrderResponse>('/v1/pay/order', await session(), body);
}

export async function getPayOrder(orderId: string): Promise<PayOrderView> {
  return call<PayOrderView>(`/v1/pay/order/${encodeURIComponent(orderId)}`, await session());
}

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** Hỏi tới khi đơn hết "created" hoặc hết lượt (trả view cuối, có thể vẫn created: webhook của cổng thật tới chậm). */
export async function waitPayOrder(orderId: string, opts: { pollMs?: number; pollMax?: number } = {}): Promise<PayOrderView> {
  const pollMs = opts.pollMs ?? onlinePayment.pollMs;
  const pollMax = Math.max(1, opts.pollMax ?? onlinePayment.pollMax);
  let last: PayOrderView | null = null;
  let lastErr: unknown = null;
  for (let i = 0; i < pollMax; i++) {
    try {
      last = await getPayOrder(orderId);
      if (last.status !== 'created') return last;
    } catch (e) {
      lastErr = e;
      if (e instanceof ApiError && e.status === 404) throw e;
    }
    if (i < pollMax - 1) await wait(pollMs);
  }
  if (last) return last;
  throw lastErr instanceof Error ? lastErr : new ApiError(0, 'Không hỏi được trạng thái đơn');
}

function ss(): Storage | null {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; }
}

export function savePending(p: PendingPay): void {
  try { const st = ss(); st?.setItem(payKey(st), JSON.stringify(p)); } catch { /* bộ nhớ khóa */ }
}

export function readPending(): PendingPay | null {
  try {
    const st = ss();
    const raw = st?.getItem(payKey(st));
    const p = raw ? (JSON.parse(raw) as Partial<PendingPay>) : null;
    return p && typeof p.orderId === 'string' && typeof p.product === 'string' ? { orderId: p.orderId, product: p.product, at: Number(p.at) || 0 } : null;
  } catch {
    return null;
  }
}

export function clearPending(): void {
  try { const st = ss(); st?.removeItem(payKey(st)); } catch { /* bộ nhớ khóa */ }
}

/** URL trang hiện tại bỏ tham số pay (dùng làm returnTo, và để xóa khỏi thanh địa chỉ khi quay về). */
export function urlWithoutPay(href: string): string {
  const u = new URL(href);
  u.searchParams.delete('pay');
  return u.toString();
}

/** Đọc ?pay=<orderId> của trang hiện tại rồi xóa khỏi thanh địa chỉ (replaceState). Không có thì null. */
export function takePayReturn(): string | null {
  if (typeof location === 'undefined') return null;
  const id = new URL(location.href).searchParams.get('pay');
  if (!id) return null;
  try { history.replaceState(history.state, '', urlWithoutPay(location.href)); } catch { /* bỏ qua */ }
  return id;
}
