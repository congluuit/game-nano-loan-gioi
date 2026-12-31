// Chọn bản cài theo nền tảng.
import { Capacitor } from '@capacitor/core';
import type { AdProvider, PlatformId, PurchaseProvider, PushProvider } from './types';
import { fakeAds, fakePurchase, noAds, noPurchase, noPush } from './fake';
import { apiEnabled } from '../net/api';
import { pickAds, pickPurchase, readEnv } from './policy';
import { nativePurchase } from './purchase-native';
import { webPurchase } from './purchase-web';
import { nativeAds } from './ads-native';
import { webAds } from './ads-web';
import { nativePush } from './push-native';
import { webPush } from './push-web';
import { betaAdProvider, betaPurchaseProvider } from './beta';
import { betaOn } from '../net/beta';

export type { AdProvider, AdResult, PlatformId, PurchaseProvider, PurchaseResult, PushProvider } from './types';

export function platformId(): PlatformId {
  const p = Capacitor.getPlatform();
  return p === 'android' || p === 'ios' ? p : 'web';
}

export const isNative = (): boolean => platformId() !== 'web';

/** Mua: native dùng RevenueCat, web dùng cổng server nếu server có cổng; không có thì bản giả khi được phép, còn lại noPurchase
 *  (luật ở policy.ts: production không nhận cờ purchased của máy nên không được dùng bản giả). */
export function purchaseProvider(): PurchaseProvider {
  if (betaOn()) return betaPurchaseProvider; // Beta test, nạp một bấm
  return pickPurchase(readEnv(isNative(), apiEnabled()), { native: nativePurchase, web: webPurchase, fake: fakePurchase, none: noPurchase });
}

/** Quảng cáo: AdMob, H5 Games Ads; không có thì bản giả khi được phép, còn lại noAds (UI ẩn nút xem). */
export function adProvider(): AdProvider {
  if (betaOn()) return betaAdProvider; // Beta test, quảng cáo thưởng một bấm
  return pickAds(readEnv(isNative(), apiEnabled()), { native: nativeAds, web: webAds, fake: fakeAds, none: noAds });
}

export function pushProvider(): PushProvider {
  if (isNative()) return nativePush() ?? noPush;
  return webPush() ?? noPush;
}
