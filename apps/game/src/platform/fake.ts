// Bản giả: giữ hành vi (thanh toán giả "Bản thử") và quảng cáo giả cho bản dev, offline.
// Bản "không có" (noPurchase, noAds): môi trường không cho bản giả mà chưa có nền tảng thật (production chưa có cổng, AdSense).
import type { AdProvider, PurchaseProvider, PushProvider } from './types';

export const fakePurchase: PurchaseProvider = {
  id: 'fake',
  ready: async () => true,
  buy: async product => ({ ok: true, product, grant: 'local' })
};

export const fakeAds: AdProvider = {
  id: 'fake',
  ready: async () => true,
  showRewarded: async () => ({ ok: true })
};

export const noPurchase: PurchaseProvider = {
  id: 'none',
  ready: async () => false,
  buy: async product => ({ ok: false, product, error: 'Nạp chưa mở' })
};

export const noAds: AdProvider = {
  id: 'none',
  ready: async () => false,
  showRewarded: async () => ({ ok: false, noFill: true })
};

export const noPush: PushProvider = {
  id: 'none',
  supported: () => false,
  enable: async () => false,
  disable: async () => {}
};
