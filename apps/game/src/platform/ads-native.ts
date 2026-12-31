// AdMob rewarded trên native, SSV về server. Plugin @capacitor-community/admob (MIT), nạp động
// để bản web không kéo theo. Luồng: xin phiên ở server (nonce), nạp quảng cáo với serverSideVerificationOptions customData = nonce,
// userId = playerId, xem xong thì AdMob gọi callback SSV về /v1/ads/ssv; game hỏi /v1/ads/token tới khi có (chờ ngắn).
// Không có server thì ok cục bộ (store coi như adWatched). Id đơn vị quảng cáo: VITE_ADMOB_REWARDED_ANDROID, VITE_ADMOB_REWARDED_IOS;
// chưa có thì dùng id thử của Google (quảng cáo thử, không tính tiền).
import { Capacitor } from '@capacitor/core';
import type { AdPlacement } from '@nxt/core';
import type { AdProvider, AdResult } from './types';
import { SSV_LATE, adError, adServerOn, claimPending, rememberPending, startAdSession, waitAdToken } from './ads-server';
import { currentSession } from '../net/sync';

/** Id thử công khai của Google cho rewarded (developers.google.com/admob/android/test-ads, ios/test-ads). */
export const TEST_REWARDED = { android: 'ca-app-pub-3940256099942544/5224354917', ios: 'ca-app-pub-3940256099942544/1712485313' } as const;

type Os = 'android' | 'ios';

export function rewardedUnit(os: Os): { adId: string; testing: boolean } {
  const env = (os === 'android' ? import.meta.env.VITE_ADMOB_REWARDED_ANDROID : import.meta.env.VITE_ADMOB_REWARDED_IOS) as string | undefined;
  const id = (env ?? '').trim();
  return id ? { adId: id, testing: false } : { adId: TEST_REWARDED[os], testing: true };
}

type AdMobModule = typeof import('@capacitor-community/admob');
let mod: Promise<AdMobModule> | null = null;
let busy = false;

/** Nạp plugin và khởi tạo một lần (kèm hỏi đồng ý UMP khi luật nơi người chơi cần; lỗi đồng ý không chặn quảng cáo). */
function admob(): Promise<AdMobModule> {
  mod ??= (async () => {
    const m = await import('@capacitor-community/admob');
    await m.AdMob.initialize({ initializeForTesting: import.meta.env.DEV });
    try {
      const info = await m.AdMob.requestConsentInfo();
      if (info.isConsentFormAvailable && info.status === m.AdmobConsentStatus.REQUIRED) await m.AdMob.showConsentForm();
    } catch { /* không có form đồng ý hoặc lỗi mạng: SDK tự phục vụ quảng cáo không cá nhân hóa */ }
    return m;
  })().catch(e => {
    mod = null;
    throw e;
  });
  return mod;
}

/** Mã lỗi nạp của Google Mobile Ads: 3 là NO_FILL (Android, iOS dùng chung số). */
const NO_FILL = 3;

/** Nạp rồi phát một quảng cáo. rewarded: đã nhận thưởng (sự kiện Rewarded hoặc showRewardVideoAd trả về). */
async function play(m: AdMobModule, os: Os, ssv?: { userId: string; customData: string }): Promise<{ rewarded: boolean } | AdResult> {
  const { AdMob, RewardAdPluginEvents } = m;
  const unit = rewardedUnit(os);
  try {
    await AdMob.prepareRewardVideoAd({ adId: unit.adId, isTesting: unit.testing, ...(ssv ? { ssv } : {}) });
  } catch (e) {
    const code = (e as { code?: unknown })?.code;
    if (code === NO_FILL || /no fill|no ad/i.test(String((e as { message?: unknown })?.message ?? ''))) return { ok: false, noFill: true };
    return { ok: false, noFill: true, error: 'Chưa tải được quảng cáo, thử lại sau nhé.' };
  }
  let rewarded = false;
  const handle = await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => { rewarded = true; });
  try {
    const item = await AdMob.showRewardVideoAd();
    if (item && typeof item.amount === 'number' && item.amount > 0) rewarded = true;
  } catch {
    if (!rewarded) return { ok: false, error: 'Không phát được quảng cáo, thử lại sau nhé.' };
  } finally {
    await handle.remove();
  }
  return { rewarded };
}

async function showRewarded(placement: AdPlacement): Promise<AdResult> {
  if (busy) return { ok: false, error: 'Quảng cáo đang chạy' };
  busy = true;
  try {
    const os = Capacitor.getPlatform() === 'ios' ? 'ios' : 'android';
    let m: AdMobModule;
    try {
      m = await admob();
    } catch {
      return { ok: false, noFill: true, error: 'Máy này chưa chạy được quảng cáo.' };
    }
    if (!adServerOn()) {
      const r = await play(m, os);
      if ('ok' in r) return r;
      return r.rewarded ? { ok: true } : { ok: false, cancelled: true };
    }
    // Lượt trước đã xem mà SSV tới muộn: nhận luôn.
    const late = await claimPending(placement);
    if (late) return { ok: true, token: late.token };
    const session = await currentSession();
    if (!session) return adError(new Error('Không kết nối được máy chủ. Thử lại sau ít giây nhé.'));
    let nonce: string;
    let expiresAt: number;
    try {
      ({ nonce, expiresAt } = await startAdSession(placement, os));
    } catch (e) {
      return adError(e);
    }
    const r = await play(m, os, { userId: session.playerId, customData: nonce });
    if ('ok' in r) return r;
    if (!r.rewarded) return { ok: false, cancelled: true };
    const t = await waitAdToken(nonce);
    if (t) return { ok: true, token: t.token };
    rememberPending(nonce, placement, expiresAt);
    return { ok: false, error: SSV_LATE };
  } finally {
    busy = false;
  }
}

const provider: AdProvider = {
  id: 'admob',
  ready: async () => {
    try {
      await admob();
      return true;
    } catch {
      return false;
    }
  },
  showRewarded
};

export function nativeAds(): AdProvider | null {
  return Capacitor.isNativePlatform() ? provider : null;
}
