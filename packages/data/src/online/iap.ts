// Mua trong ứng dụng native.
// Server map ngược mã cửa hàng trong webhook RevenueCat sang id gói (iapProductOf), game tìm mã cửa hàng để mua (iapStoreId).
import data from './iap.json';

export type IapStore = 'android' | 'ios';
/** consumable mua lặp được; non_consumable mua một lần trọn đời (iOS bắt có nút Khôi phục). */
export type IapKind = 'consumable' | 'non_consumable';

export interface IapProductDef {
  android?: string;
  ios?: string;
  kind?: IapKind;
}

export interface OnlineIapData {
  /** id gói products.json -> mã sản phẩm trên cửa hàng. */
  products: Record<string, IapProductDef>;
  /** Game hỏi /v1/iap/status mỗi bấy nhiêu ms sau khi SDK báo mua xong, tối đa bấy nhiêu lần. */
  statusPollMs: number;
  statusPollMax: number;
}

export const onlineIap = data as unknown as OnlineIapData;

/** Mã sản phẩm của gói trên cửa hàng; gói chưa khai thì undefined. */
export function iapStoreId(product: string, store: IapStore, d: OnlineIapData = onlineIap): string | undefined {
  return Object.prototype.hasOwnProperty.call(d.products, product) ? d.products[product]?.[store] : undefined;
}

/**
 * Id gói products.json của một mã cửa hàng (so cả hai cửa hàng). Gói đăng ký Google Play có dạng "mã:basePlan" thì bỏ phần sau
 * dấu hai chấm. Không khớp thì undefined.
 */
export function iapProductOf(storeId: string, d: OnlineIapData = onlineIap): string | undefined {
  if (!storeId) return undefined;
  const ids = [storeId, storeId.split(':')[0]!];
  for (const id of ids) {
    for (const [product, def] of Object.entries(d.products)) {
      if (def.android === id || def.ios === id) return product;
    }
  }
  return undefined;
}
