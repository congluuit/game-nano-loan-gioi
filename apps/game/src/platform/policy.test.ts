// Chọn bản cài mua, quảng cáo theo môi trường: production không có cổng, không có AdSense thì ra 'none'
// thay vì bản giả (server production TRUST_CLIENT_FLAGS "0" từ chối purchased, adWatched).
import { describe, expect, it } from 'vitest';
import { fakeAds, fakePurchase, noAds, noPurchase } from './fake';
import { fakeAllowed, pickAds, pickPurchase, webPayAllowed } from './policy';
import type { PlatformEnv } from './policy';
import type { AdProvider, PurchaseProvider } from './types';

const env = (o: Partial<PlatformEnv>): PlatformEnv => ({ native: false, dev: false, api: true, allowFake: false, payWeb: false, ...o });

const webPay: PurchaseProvider = { id: 'web', ready: async () => true, buy: async product => ({ ok: false, product }) };
const rcPay: PurchaseProvider = { id: 'revenuecat', ready: async () => true, buy: async product => ({ ok: false, product }) };
const h5: AdProvider = { id: 'h5', ready: async () => true, showRewarded: async () => ({ ok: true }) };
const admob: AdProvider = { id: 'admob', ready: async () => true, showRewarded: async () => ({ ok: true }) };

const pay = (e: PlatformEnv, has: { native?: boolean; web?: boolean } = {}) =>
  pickPurchase(e, { native: () => (has.native ? rcPay : null), web: () => (has.web ? webPay : null), fake: fakePurchase, none: noPurchase }).id;
const ads = (e: PlatformEnv, has: { native?: boolean; web?: boolean } = {}) =>
  pickAds(e, { native: () => (has.native ? admob : null), web: () => (has.web ? h5 : null), fake: fakeAds, none: noAds }).id;

describe('platform policy', () => {
  it('production (build, có API, không cờ): không cổng thì none, không AdSense thì none', () => {
    const prod = env({});
    expect(fakeAllowed(prod)).toBe(false);
    // webPurchase() có trả bản cài (vì có API) nhưng server chưa bật cổng: không dùng.
    expect(pay(prod, { web: true })).toBe('none');
    expect(ads(prod)).toBe('none');
    expect(ads(prod, { web: true })).toBe('h5');
  });

  it('production có cổng (VITE_PAY_WEB=1) dùng cổng web', () => {
    expect(webPayAllowed(env({ payWeb: true }))).toBe(true);
    expect(pay(env({ payWeb: true }), { web: true })).toBe('web');
  });

  it('bản dev: offline dùng bản giả, có API dùng cổng web và bản giả lập quảng cáo như cũ', () => {
    expect(pay(env({ dev: true, api: false }))).toBe('fake');
    expect(ads(env({ dev: true, api: false }))).toBe('fake');
    expect(pay(env({ dev: true }), { web: true })).toBe('web');
    expect(ads(env({ dev: true }), { web: true })).toBe('h5');
    // dev có API mà nhánh web không có gì (không xảy ra với ads-web, phòng hờ) vẫn rơi về bản giả.
    expect(ads(env({ dev: true }))).toBe('fake');
  });

  it('bản build offline (không API) vẫn dùng bản giả', () => {
    const off = env({ api: false });
    expect(fakeAllowed(off)).toBe(true);
    expect(webPayAllowed(off)).toBe(false);
    expect(pay(off, { web: true })).toBe('fake');
    expect(ads(off)).toBe('fake');
  });

  it('staging (VITE_ALLOW_FAKE_PAY=1) cho bản giả khi thiếu nền tảng thật', () => {
    const stg = env({ allowFake: true });
    expect(pay(stg, { web: true })).toBe('fake');
    expect(pay(env({ allowFake: true, payWeb: true }), { web: true })).toBe('web');
    expect(ads(stg)).toBe('fake');
  });

  it('native: RevenueCat, AdMob khi có; thiếu cấu hình thì none ở production, bản giả ở dev', () => {
    expect(pay(env({ native: true }), { native: true })).toBe('revenuecat');
    expect(ads(env({ native: true }), { native: true })).toBe('admob');
    expect(pay(env({ native: true }), { web: true })).toBe('none');
    expect(ads(env({ native: true }))).toBe('none');
    expect(pay(env({ native: true, dev: true }))).toBe('fake');
  });

  it('bản none: mua báo lỗi, quảng cáo báo không có, không cấp gì tại máy', async () => {
    expect(await noPurchase.ready()).toBe(false);
    const r = await noPurchase.buy('kc_60');
    expect(r.ok).toBe(false);
    expect(r.grant).toBeUndefined();
    expect(await noAds.showRewarded('idle_double')).toEqual({ ok: false, noFill: true });
  });
});
