// RevenueCat trên Android, iOS. appUserID = playerId server.
// Luồng mua: SDK mua theo mã cửa hàng (online/iap.json), RevenueCat gọi webhook về server, server cấp qua hàng đợi. Game không
// tự cấp: trả grant 'server' kèm txId (transactionIdentifier của cửa hàng), hỏi GET /v1/iap/status mỗi statusPollMs tới
// statusPollMax lần. Đã cấp, hay hết lượt hỏi mà vẫn chờ, đều trả ok (server sẽ cấp, màn Nạp gọi refreshState); server báo failed
// thì trả lỗi kèm txId để người chơi báo hỗ trợ.
// Cần: khóa công khai VITE_REVENUECAT_ANDROID_KEY, VITE_REVENUECAT_IOS_KEY (thiếu thì nativePurchase() trả null, platform/index.ts
// dùng bản giả) và có server (VITE_API_URL). Mỗi lần mua kiểm lại phiên: đổi tài khoản thì logIn lại bằng playerId mới.
import { Capacitor } from '@capacitor/core';
import { PRODUCT_CATEGORY, Purchases } from '@revenuecat/purchases-capacitor';
import type { IapStatusResponse } from '@nxt/core';
import { iapStoreId, onlineIap } from '@nxt/data';
import type { IapStore, OnlineIapData } from '@nxt/data';
import { API_URL, apiEnabled, authHeaders } from '../net/api';
import { currentRole } from '../net/role';
import { currentSession } from '../net/sync';
import type { PurchaseProvider, PurchaseResult } from './types';

/** Phần SDK RevenueCat được dùng (test thay bằng bản giả). */
export interface RcSdk {
  configure(o: { apiKey: string; appUserID?: string | null }): Promise<void>;
  logIn(o: { appUserID: string }): Promise<unknown>;
  getProducts(o: { productIdentifiers: string[]; type?: PRODUCT_CATEGORY }): Promise<{ products: RcProduct[] }>;
  purchaseStoreProduct(o: { product: RcProduct }): Promise<{ productIdentifier: string; transaction: { transactionIdentifier: string } }>;
  restorePurchases(): Promise<unknown>;
}

/** Phần PurchasesStoreProduct được đọc. */
export interface RcProduct {
  identifier: string;
  priceString: string;
}

export interface RcDeps {
  store: IapStore;
  apiKey: string;
  sdk: RcSdk;
  /** Phiên hiện tại (playerId cho logIn, token hỏi status); null là chưa đăng nhập được. */
  session(): Promise<{ playerId: string; token: string } | null>;
  /** GET /v1/iap/status, ném khi lỗi mạng. */
  fetchStatus(token: string, txId: string): Promise<IapStatusResponse>;
  sleep(ms: number): Promise<void>;
  data?: OnlineIapData;
}

const CANCELLED_CODE = '1';
const ALREADY_PURCHASED_CODE = '6';

/** Chữ cho người chơi khi mua lỗi. */
export const PURCHASE_TEXT = {
  notForSale: 'Gói này chưa bán trên cửa hàng.',
  noSession: 'Cần kết nối máy chủ để mua. Kiểm tra mạng rồi thử lại nhé.',
  notReady: 'Cửa hàng chưa sẵn sàng. Thử lại sau ít giây nhé.',
  already: 'Gói này đã mua rồi. Bấm Khôi phục giao dịch nếu chưa nhận.',
  failed: 'Thanh toán xong nhưng chưa cấp được quà. Gửi mã giao dịch cho hỗ trợ nhé:'
} as const;

export function createRevenueCatProvider(deps: RcDeps): PurchaseProvider {
  const data = deps.data ?? onlineIap;
  let configured: Promise<void> | null = null;
  let loggedAs = '';
  const prices = new Map<string, string>();

  async function configure(): Promise<void> {
    if (!configured) {
      configured = deps.sdk.configure({ apiKey: deps.apiKey }).catch(e => {
        configured = null;
        throw e;
      });
    }
    await configured;
  }

  /** Cấu hình SDK và logIn bằng playerId của phiên hiện tại. Trả phiên, null khi chưa có phiên. */
  async function prepare(): Promise<{ playerId: string; token: string } | null> {
    await configure();
    const s = await deps.session();
    if (!s) return null;
    if (loggedAs !== s.playerId) {
      await deps.sdk.logIn({ appUserID: s.playerId });
      loggedAs = s.playerId;
    }
    return s;
  }

  async function loadPrices(): Promise<void> {
    const ids = Object.keys(data.products).map(p => [p, iapStoreId(p, deps.store, data)] as const).filter((x): x is readonly [string, string] => !!x[1]);
    if (ids.length === 0) return;
    const { products } = await deps.sdk.getProducts({ productIdentifiers: ids.map(x => x[1]), type: PRODUCT_CATEGORY.NON_SUBSCRIPTION });
    for (const [product, storeId] of ids) {
      const found = products.find(p => p.identifier === storeId);
      if (found?.priceString) prices.set(product, found.priceString);
    }
  }

  async function waitGrant(token: string, product: string, txId: string): Promise<PurchaseResult> {
    for (let i = 0; i < data.statusPollMax; i++) {
      await deps.sleep(data.statusPollMs);
      let st: IapStatusResponse;
      try {
        st = await deps.fetchStatus(token, txId);
      } catch {
        continue;
      }
      if (st.status === 'granted') return { ok: true, product, grant: 'server', txId };
      if (st.status === 'failed') return { ok: false, product, grant: 'server', txId, error: `${PURCHASE_TEXT.failed} ${txId}` };
    }
    // Webhook chậm: server vẫn sẽ cấp, màn Nạp refreshState sau.
    return { ok: true, product, grant: 'server', txId };
  }

  return {
    id: 'revenuecat',
    async ready() {
      try {
        const s = await prepare();
        if (!s) return false;
        if (prices.size === 0) await loadPrices().catch(() => undefined);
        return true;
      } catch {
        return false;
      }
    },
    priceLabel(product) {
      return prices.get(product);
    },
    async buy(product) {
      const storeId = iapStoreId(product, deps.store, data);
      if (!storeId) return { ok: false, product, error: PURCHASE_TEXT.notForSale };
      let session: { playerId: string; token: string } | null;
      try {
        session = await prepare();
      } catch {
        return { ok: false, product, error: PURCHASE_TEXT.notReady };
      }
      if (!session) return { ok: false, product, error: PURCHASE_TEXT.noSession };
      let item: RcProduct | undefined;
      try {
        const { products } = await deps.sdk.getProducts({ productIdentifiers: [storeId], type: PRODUCT_CATEGORY.NON_SUBSCRIPTION });
        item = products.find(p => p.identifier === storeId);
      } catch {
        return { ok: false, product, error: PURCHASE_TEXT.notReady };
      }
      if (!item) return { ok: false, product, error: PURCHASE_TEXT.notForSale };
      if (item.priceString) prices.set(product, item.priceString);
      let txId: string;
      try {
        const r = await deps.sdk.purchaseStoreProduct({ product: item });
        txId = r.transaction?.transactionIdentifier ?? '';
      } catch (e) {
        const err = (e ?? {}) as { code?: unknown; userCancelled?: unknown; message?: unknown };
        if (err.userCancelled === true || String(err.code) === CANCELLED_CODE) return { ok: false, product, cancelled: true };
        if (String(err.code) === ALREADY_PURCHASED_CODE) return { ok: false, product, error: PURCHASE_TEXT.already };
        return { ok: false, product, error: typeof err.message === 'string' && err.message ? err.message : PURCHASE_TEXT.notReady };
      }
      if (!txId) return { ok: true, product, grant: 'server' };
      return waitGrant(session.token, product, txId);
    },
    async restore() {
      await prepare();
      await deps.sdk.restorePurchases();
    }
  };
}

function envKey(store: IapStore): string {
  const env = import.meta.env as Record<string, string | undefined>;
  return (store === 'android' ? env.VITE_REVENUECAT_ANDROID_KEY : env.VITE_REVENUECAT_IOS_KEY)?.trim() ?? '';
}

async function fetchStatus(token: string, txId: string): Promise<IapStatusResponse> {
  const res = await fetch(`${API_URL}/v1/iap/status?txId=${encodeURIComponent(txId)}`, {
    headers: { Accept: 'application/json', ...authHeaders({ token }, '/v1/iap/status') }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as IapStatusResponse;
}

let cached: PurchaseProvider | null = null;

/** null là chưa cấu hình (không phải native, thiếu khóa hay không có server): platform/index.ts dùng bản giả. */
export function nativePurchase(): PurchaseProvider | null {
  if (cached) return cached;
  const p = Capacitor.getPlatform();
  if (p !== 'android' && p !== 'ios') return null;
  const apiKey = envKey(p);
  if (!apiKey || !apiEnabled()) return null;
  cached = createRevenueCatProvider({
    store: p,
    apiKey,
    sdk: Purchases as unknown as RcSdk,
    session: async () => {
      const s = await currentSession();
      // App user id của RevenueCat là roleId của nhân vật đang chơi (server cấp gói theo nhân vật).
      return s ? { playerId: currentRole()?.roleId ?? s.playerId, token: s.token } : null;
    },
    fetchStatus,
    sleep: ms => new Promise(r => setTimeout(r, ms))
  });
  return cached;
}
