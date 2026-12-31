// Chọn bản cài mua và quảng cáo theo môi trường. Hàm thuần để test, index.ts gọi với môi trường thật.
// Bản giả (fake.ts: mua cấp tại máy bằng grant_product purchased, quảng cáo giả gửi adWatched) chỉ dùng khi server chịu tin cờ
// của máy hoặc không có server:
//   - bản dev (import.meta.env.DEV), wrangler dev có TRUST_CLIENT_FLAGS "1";
//   - offline, không có API (state chỉ ở localStorage);
//   - bản build có VITE_ALLOW_FAKE_PAY="1" (deploy.mjs đặt theo TRUST_CLIENT_FLAGS của môi trường, staging là "1").
// Còn lại (production: TRUST_CLIENT_FLAGS "0") trả bản "không có" (none.ts): UI khóa nút nạp, ẩn nút x2 quảng cáo.
// Cổng web (/v1/pay) cần server bật PAY_GATEWAY: bản build chỉ dùng khi VITE_PAY_WEB="1" (deploy.mjs đặt khi PAY_GATEWAY khác
// rỗng), bản dev có API thì luôn dùng như trước (wrangler dev có PAY_GATEWAY "fake").
import type { AdProvider, PurchaseProvider } from './types';

export interface PlatformEnv {
  native: boolean;
  /** Bản dev của Vite. */
  dev: boolean;
  /** Có backend (VITE_API_URL hoặc ?api= ở bản dev). */
  api: boolean;
  /** VITE_ALLOW_FAKE_PAY="1" lúc build. */
  allowFake: boolean;
  /** VITE_PAY_WEB="1" lúc build: server có cổng thanh toán web. */
  payWeb: boolean;
}

const flag = (v: unknown): boolean => String(v ?? '').trim() === '1';

export function readEnv(native: boolean, api: boolean): PlatformEnv {
  const env = import.meta.env as Record<string, unknown>;
  return { native, dev: !!import.meta.env.DEV, api, allowFake: flag(env.VITE_ALLOW_FAKE_PAY), payWeb: flag(env.VITE_PAY_WEB) };
}

/** Được dùng bản giả không (server sẽ nhận adWatched, purchased từ máy). */
export const fakeAllowed = (e: PlatformEnv): boolean => e.dev || !e.api || e.allowFake;

/** Được thử cổng web của server không. */
export const webPayAllowed = (e: PlatformEnv): boolean => e.api && (e.dev || e.payWeb);

interface Choice<T> {
  native: () => T | null;
  web: () => T | null;
  fake: T;
  none: T;
}

export function pickPurchase(e: PlatformEnv, c: Choice<PurchaseProvider>): PurchaseProvider {
  const real = e.native ? c.native() : webPayAllowed(e) ? c.web() : null;
  return real ?? (fakeAllowed(e) ? c.fake : c.none);
}

export function pickAds(e: PlatformEnv, c: Choice<AdProvider>): AdProvider {
  const real = e.native ? c.native() : c.web();
  return real ?? (fakeAllowed(e) ? c.fake : c.none);
}
