// Gọi /v1/ads/* của server cho quảng cáo thưởng. Kiểu dây và route ở @nxt/core net-ads.ts.
// Dùng chung cho ads-native.ts (AdMob, SSV) và ads-web.ts (H5 Games Ads, tự báo xong). Không có server (offline, dev không ?api)
// thì adServerOn() là false và provider trả ok cục bộ (store coi như adWatched).
import type { AdPendingResponse, AdPlacement, AdSessionBody, AdSessionResponse, AdTokenResponse } from '@nxt/core';
import { onlineAds } from '@nxt/data';
import { API_URL, ApiError, apiEnabled, authHeaders } from '../net/api';
import { currentSession } from '../net/sync';
import type { AdResult } from './types';

const TIMEOUT_MS = 10000;

export const adServerOn = (): boolean => apiEnabled();

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const s = await currentSession();
  if (!s) throw new ApiError(0, 'Chưa kết nối được máy chủ');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { Accept: 'application/json', ...authHeaders(s, path), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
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
    const err = data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string' ? (data as { error: string }).error : `HTTP ${res.status}`;
    throw new ApiError(res.status, err);
  }
  return { status: res.status, data: data as T };
}

export async function startAdSession(placement: AdPlacement, platform: AdSessionBody['platform']): Promise<AdSessionResponse> {
  const body: AdSessionBody = { placement, platform };
  return (await call<AdSessionResponse>('POST', '/v1/ads/session', body)).data;
}

/** Hỏi token một lần: null khi SSV chưa tới (202). */
export async function fetchAdToken(nonce: string): Promise<AdTokenResponse | null> {
  const r = await call<AdTokenResponse | AdPendingResponse>('GET', `/v1/ads/token?nonce=${encodeURIComponent(nonce)}`);
  return r.status === 202 || 'pending' in r.data ? null : r.data;
}

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** Chờ callback SSV tới server, hỏi lại mỗi tokenPollMs, tối đa tokenWaitMs (online/ads.json). */
export async function waitAdToken(nonce: string, waitMs = onlineAds.tokenWaitMs, pollMs = onlineAds.tokenPollMs): Promise<AdTokenResponse | null> {
  const end = Date.now() + waitMs;
  for (;;) {
    try {
      const t = await fetchAdToken(nonce);
      if (t) return t;
    } catch (e) {
      // 404, 410: phiên không còn, chờ thêm vô ích.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) return null;
    }
    if (Date.now() + pollMs > end) return null;
    await sleep(pollMs);
  }
}

export async function completeWebAd(nonce: string): Promise<AdTokenResponse> {
  return (await call<AdTokenResponse>('POST', '/v1/ads/complete', { nonce })).data;
}

// Phiên chờ SSV (native)
// Xem xong mà SSV chưa tới trong thời gian chờ: giữ nonce lại. Lần bấm sau cùng placement hỏi token của nonce này trước,
// có thì dùng luôn (không bắt xem thêm quảng cáo).

const PENDING_KEY = 'nxt-ad-pending';

interface Pending { nonce: string; placement: AdPlacement; expiresAt: number }

function readPending(): Pending[] {
  try {
    const raw = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? (raw as Pending[]).filter(p => p && typeof p.nonce === 'string' && p.expiresAt > Date.now()) : [];
  } catch {
    return [];
  }
}

function writePending(list: Pending[]): void {
  try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(list.slice(-4))); } catch { /* không có storage */ }
}

export function rememberPending(nonce: string, placement: AdPlacement, expiresAt: number): void {
  writePending([...readPending().filter(p => p.nonce !== nonce), { nonce, placement, expiresAt }]);
}

/** Token của lượt đã xem trước đó nếu SSV đã tới. Lấy được thì bỏ khỏi danh sách chờ. */
export async function claimPending(placement: AdPlacement): Promise<AdTokenResponse | null> {
  const list = readPending();
  for (const p of list.filter(x => x.placement === placement)) {
    try {
      const t = await fetchAdToken(p.nonce);
      if (t) {
        writePending(readPending().filter(x => x.nonce !== p.nonce));
        return t;
      }
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) writePending(readPending().filter(x => x.nonce !== p.nonce));
    }
  }
  return null;
}

/** Lỗi từ server (hết lượt, quá dày, mạng) sang AdResult cho UI. */
export function adError(e: unknown): AdResult {
  if (e instanceof ApiError) {
    if (e.status === 0) return { ok: false, error: 'Không kết nối được máy chủ. Thử lại sau ít giây nhé.' };
    return { ok: false, error: e.message };
  }
  return { ok: false, error: e instanceof Error ? e.message : 'Lỗi quảng cáo' };
}

export const SSV_LATE = 'Máy chủ chưa nhận được xác nhận quảng cáo. Bấm lại sau ít giây để nhận, không phải xem lại.';
