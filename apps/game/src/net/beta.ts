// Chế độ Beta test phía game. Hợp đồng ở @nxt/core net-beta.ts.
//   betaOn: có API và cờ live BETA_FLAG bằng true (net/live.ts liveFlag), hoặc máy chủ của nhân vật đang chơi có
//             đặc quyền Beta (ServerInfo.beta lưu ở 'nxt-role', role.ts). Không có server thì luôn false.
//   betaPurchase(product): POST /v1/beta/purchase -> BetaPurchaseResponse. Server cấp ngay trong lúc gọi (đồng bộ), game chỉ
//                 cần refreshState. Lỗi ném ApiError: 403 code beta_off (Admin vừa tắt), 409 core từ chối (chữ của server), 0 mạng.
//   betaAd(placement): POST /v1/beta/ad -> AdTokenResponse, token gửi kèm lệnh qua opts.adToken như quảng cáo thật.
import { BETA_FLAG } from '@nxt/core';
import type { AdPlacement, AdTokenResponse, BetaAdBody, BetaPurchaseBody, BetaPurchaseResponse } from '@nxt/core';
import { API_URL, ApiError, apiEnabled, authHeaders } from './api';
import { currentRole, noteRoleFailure } from './role';
import { liveFlag } from './live';
import { currentSession } from './sync';

const TIMEOUT_MS = 12000;

export function betaOn(): boolean {
  return apiEnabled() && (liveFlag(BETA_FLAG) === true || currentRole()?.beta === true);
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const s = await currentSession();
  if (!s) throw new ApiError(0, 'Chưa kết nối được máy chủ');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...authHeaders(s, path) },
      body: JSON.stringify(body),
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

export async function betaPurchase(product: string): Promise<BetaPurchaseResponse> {
  const body: BetaPurchaseBody = { product };
  return post<BetaPurchaseResponse>('/v1/beta/purchase', body);
}

export async function betaAd(placement: AdPlacement): Promise<AdTokenResponse> {
  const body: BetaAdBody = { placement };
  return post<AdTokenResponse>('/v1/beta/ad', body);
}
