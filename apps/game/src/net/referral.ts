// Tuyển Dụng Nội Bộ phía client: giữ mã từ link ?ref=, lấy mã mời của mình, nhập mã. Route ở apps/api routes/referral.ts.
// Mã từ link lưu localStorage ngay lúc nạp module (App import file này) vì đăng nhập hay chọn máy chủ có thể làm mất tham số URL.
// Bản dev có `?mockfriends=1` hay chạy offline: lấy mã báo lỗi mạng như thật, trừ khi mockfriends bật thì dùng mã giả và
// dev_referral để thử giao diện.
import { normReferralCode, referralData } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { useGame } from '../app/store';
import { apiEnabled } from './api';
import { call, mockFriends } from './friends';
import type { FriendsResult } from './friends';
import { NEED_NET, refreshState } from './sync';

const REF_KEY = 'nxt-ref';
const LATER_KEY = 'nxt-ref-later';
const DEVICE_KEY = 'nxt-device-mark';
const MOCK_CODE = 'NX7K2M';

const get = (k: string): string => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const put = (k: string, v: string): void => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* bộ nhớ khóa */ } };

export function captureRefCode(search: string): void {
  const code = normReferralCode(new URLSearchParams(search).get('ref'));
  if (!code || code === get(REF_KEY)) return;
  put(REF_KEY, code);
  put(LATER_KEY, '');
}
if (typeof location !== 'undefined') captureRefCode(location.search);

export const pendingRef = (): string => normReferralCode(get(REF_KEY));
export const clearPendingRef = (): void => { put(REF_KEY, ''); put(LATER_KEY, ''); };
/** Người chơi đã bấm Để sau ở lời nhắc: không nhắc lại, mã vẫn điền sẵn. */
export const refPromptOff = (): boolean => get(LATER_KEY) === '1';
export const hideRefPrompt = (): void => put(LATER_KEY, '1');

/** Dấu ngẫu nhiên của trình duyệt này; server chỉ lưu bản băm, vài ngày thì xóa. */
function deviceMark(): string {
  let m = get(DEVICE_KEY);
  if (!m) {
    m = crypto.getRandomValues(new Uint32Array(4)).join('');
    put(DEVICE_KEY, m);
  }
  return m;
}

/** Có đường nhập mã không: có máy chủ, hoặc bản dev đang giả bạn bè. */
export const referralOnline = (): boolean => apiEnabled() || mockFriends();
export const referralLink = (code: string): string => `${location.origin}/?ref=${code}`;

export function loadMyCode(): Promise<FriendsResult<{ code: string }>> {
  if (mockFriends()) return Promise.resolve({ ok: true, data: { code: MOCK_CODE } });
  if (!apiEnabled()) return Promise.resolve({ ok: false, error: NEED_NET, net: true });
  return call<{ code: string }>('/v1/referral/me', 'POST', { device: deviceMark() });
}

export async function bindReferral(code: string): Promise<FriendsResult<{ reward: Reward }>> {
  const reward = referralData.welcome;
  if (mockFriends()) {
    const r = useGame.getState().dispatch({ kind: 'dev_referral', action: 'bind' });
    if (!r.ok) return { ok: false, error: r.error };
  } else {
    if (!apiEnabled()) return { ok: false, error: NEED_NET, net: true };
    const r = await call<{ name: string }>('/v1/referral/bind', 'POST', { code, device: deviceMark() });
    if (!r.ok) return r;
    await refreshState();
  }
  clearPendingRef();
  return { ok: true, data: { reward } };
}
