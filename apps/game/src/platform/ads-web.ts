// Google H5 Games Ads (Ad Placement API) trên web. Tài liệu: developers.google.com/ad-placement.
// Nạp adsbygoogle.js động với data-ad-client = VITE_ADSENSE_CLIENT (ca-pub-...), bản dev thêm data-adbreak-test="on" (quảng cáo thử).
// Xem quảng cáo thưởng bằng adBreak({ type: 'reward' }); xem hết (adViewed) thì báo server POST /v1/ads/complete lấy adToken
// (web không có SSV nên server giới hạn webPerDay, minGapSeconds, webMinWatchSeconds). Không có server thì ok cục bộ.
// Không có VITE_ADSENSE_CLIENT: bản build trả null (index.ts dùng bản giả nếu policy.ts cho, không thì noAds); bản dev có server thì dùng bản giả lập đi đủ đường
// server (phiên, chờ, /complete) để thử nhân đôi thật qua server. Bản dev đè publisher bằng ?h5client=ca-pub-... (nhớ trong phiên).
// Trong lúc quảng cáo chạy phát sự kiện window 'nxt-ad-start', 'nxt-ad-end' để game tắt, bật tiếng.
import type { AdPlacement } from '@nxt/core';
import { onlineAds } from '@nxt/data';
import type { AdProvider, AdResult } from './types';
import { adError, adServerOn, completeWebAd, startAdSession } from './ads-server';
import { ApiError } from '../net/api';

interface PlacementInfo {
  breakType?: string;
  breakName?: string;
  breakFormat?: string;
  breakStatus?: string;
}

interface AdBreakOpts {
  type: 'reward';
  name: string;
  beforeAd?: () => void;
  afterAd?: () => void;
  beforeReward: (showAdFn: () => void) => void;
  adDismissed: () => void;
  adViewed: () => void;
  adBreakDone: (info: PlacementInfo) => void;
}

interface AdsWindow {
  adsbygoogle?: unknown[];
}

const SCRIPT_ID = 'nxt-h5-ads';
/** adBreak không gọi lại trong thời gian này thì coi như không có quảng cáo. */
const BREAK_TIMEOUT_MS = 120_000;
const LOAD_TIMEOUT_MS = 10_000;

/** Publisher id: VITE_ADSENSE_CLIENT, bản dev đè bằng ?h5client= (sessionStorage nxt-h5client). */
export function adsenseClient(): string {
  const env = ((import.meta.env.VITE_ADSENSE_CLIENT as string | undefined) ?? '').trim();
  if (!import.meta.env.DEV || typeof location === 'undefined') return env;
  try {
    const q = new URLSearchParams(location.search).get('h5client');
    if (q !== null) sessionStorage.setItem('nxt-h5client', q);
    return (sessionStorage.getItem('nxt-h5client') ?? env).trim();
  } catch {
    return env;
  }
}

/** Dạng ca-pub-<số>. */
export const validClient = (c: string): boolean => /^ca-pub-\d{10,20}$/.test(c);

let loading: Promise<void> | null = null;

function push(o: object): void {
  const w = window as unknown as AdsWindow;
  (w.adsbygoogle = w.adsbygoogle ?? []).push(o);
}

/** Nạp script một lần. Bị chặn (trình chặn quảng cáo, mất mạng) thì lỗi, lần sau thử lại. */
function ensureScript(client: string): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const w = window as unknown as AdsWindow;
    w.adsbygoogle = w.adsbygoogle ?? [];
    const timer = setTimeout(() => reject(new Error('Quá giờ nạp quảng cáo')), LOAD_TIMEOUT_MS);
    const s = document.createElement('script');
    s.id = SCRIPT_ID;
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
    s.setAttribute('data-ad-client', client);
    s.setAttribute('data-ad-frequency-hint', `${onlineAds.minGapSeconds}s`);
    if (import.meta.env.DEV) s.setAttribute('data-adbreak-test', 'on');
    s.onload = () => {
      clearTimeout(timer);
      // adConfig: nạp sẵn quảng cáo, game có tiếng. onReady báo API đã sẵn sàng.
      let done = false;
      const ready = () => { if (!done) { done = true; resolve(); } };
      push({ preloadAdBreaks: 'on', sound: 'on', onReady: ready });
      setTimeout(ready, 3000);
    };
    s.onerror = () => {
      clearTimeout(timer);
      s.remove();
      reject(new Error('Không nạp được quảng cáo'));
    };
    document.head.appendChild(s);
  }).catch(e => {
    loading = null;
    throw e;
  });
  return loading;
}

const emit = (name: 'nxt-ad-start' | 'nxt-ad-end') => {
  try { window.dispatchEvent(new Event(name)); } catch { /* không có window */ }
};

type BreakOutcome = 'viewed' | 'dismissed' | 'nofill' | 'error';

/** Một lượt adBreak reward. Gọi showAdFn ngay trong beforeReward vì người chơi đã bấm nút xem quảng cáo trước đó. */
function rewardBreak(name: string): Promise<BreakOutcome> {
  return new Promise<BreakOutcome>(resolve => {
    let viewed = false;
    let dismissed = false;
    let finished = false;
    const finish = (o: BreakOutcome) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve(o);
    };
    const timer = setTimeout(() => finish('nofill'), BREAK_TIMEOUT_MS);
    const opts: AdBreakOpts = {
      type: 'reward',
      name,
      beforeAd: () => emit('nxt-ad-start'),
      afterAd: () => emit('nxt-ad-end'),
      beforeReward: show => show(),
      adDismissed: () => { dismissed = true; },
      adViewed: () => { viewed = true; },
      adBreakDone: info => {
        const st = info?.breakStatus ?? '';
        if (viewed || st === 'viewed') finish('viewed');
        else if (dismissed || st === 'dismissed') finish('dismissed');
        else if (st === 'error') finish('error');
        else finish('nofill');
      }
    };
    try {
      push(opts);
    } catch {
      finish('error');
    }
  });
}

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
let busy = false;

/**
 * Báo server đã xem xong: đợi đủ webMinWatchSeconds kể từ lúc nhận phiên (quảng cáo rất ngắn) rồi gọi /complete.
 * Server vẫn báo chưa đủ giờ (đồng hồ, độ trễ) thì chờ thêm một chút và thử lại một lần.
 */
async function finishOnServer(nonce: string, sessionAt: number): Promise<AdResult> {
  const wait = sessionAt + onlineAds.webMinWatchSeconds * 1000 + 500 - Date.now();
  if (wait > 0) await sleep(wait);
  for (let attempt = 0; ; attempt++) {
    try {
      return { ok: true, token: (await completeWebAd(nonce)).token };
    } catch (e) {
      if (attempt === 0 && e instanceof ApiError && e.status === 429) {
        await sleep(1500);
        continue;
      }
      return adError(e);
    }
  }
}

function h5Provider(client: string): AdProvider {
  return {
    id: 'h5',
    ready: async () => {
      try {
        await ensureScript(client);
        return true;
      } catch {
        return false;
      }
    },
    showRewarded: async (placement: AdPlacement): Promise<AdResult> => {
      if (busy) return { ok: false, error: 'Quảng cáo đang chạy' };
      busy = true;
      try {
        try {
          await ensureScript(client);
        } catch {
          return { ok: false, noFill: true, error: 'Trình duyệt đang chặn quảng cáo hoặc mất mạng.' };
        }
        let nonce: string | null = null;
        let sessionAt = 0;
        if (adServerOn()) {
          try {
            nonce = (await startAdSession(placement, 'web')).nonce;
            sessionAt = Date.now();
          } catch (e) {
            return adError(e);
          }
        }
        const out = await rewardBreak(placement);
        if (out === 'dismissed') return { ok: false, cancelled: true };
        if (out === 'nofill') return { ok: false, noFill: true };
        if (out === 'error') return { ok: false, error: 'Quảng cáo gặp lỗi, thử lại sau nhé.' };
        return nonce ? finishOnServer(nonce, sessionAt) : { ok: true };
      } finally {
        busy = false;
      }
    }
  };
}

/** Bản giả lập cho dev có server mà chưa có publisher: không hiện gì, chờ đủ giờ rồi đi đường server như quảng cáo thật. */
const devServerProvider: AdProvider = {
  id: 'h5',
  ready: async () => true,
  showRewarded: async placement => {
    if (busy) return { ok: false, error: 'Quảng cáo đang chạy' };
    busy = true;
    try {
      let nonce: string;
      try {
        nonce = (await startAdSession(placement, 'web')).nonce;
      } catch (e) {
        return adError(e);
      }
      emit('nxt-ad-start');
      const r = await finishOnServer(nonce, Date.now());
      emit('nxt-ad-end');
      return r;
    } finally {
      busy = false;
    }
  }
};

let cached: AdProvider | null | undefined;

export function webAds(): AdProvider | null {
  if (cached !== undefined) return cached;
  if (typeof window === 'undefined') return (cached = null);
  const client = adsenseClient();
  if (validClient(client)) return (cached = h5Provider(client));
  if (import.meta.env.DEV && adServerOn()) return (cached = devServerProvider);
  return (cached = null);
}
