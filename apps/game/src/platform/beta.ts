// Bản cài mua và quảng cáo của chế độ Beta test. index.ts chọn bản này
// trước mọi bản khác khi betaOn(). Mua: gọi /v1/beta/purchase, server cấp ngay (grant 'server', txId của server) nên màn Nạp chỉ
// cần refreshState rồi chờ purchases[gói].total tăng như luồng cổng web; quảng cáo: gọi /v1/beta/ad lấy adToken ngay, không hiện
// quảng cáo, token đi kèm lệnh qua opts.adToken như AdMob, H5.
// Lỗi: 409 (core từ chối: hết lượt kỳ, đã có quyền lợi) và 4xx khác trả chữ của server; 403 beta_off (Admin vừa tắt) trả câu
// betaText().off; mạng (status 0) trả câu thử lại.
// betaText(): chữ Beta ở khối "beta" của text/monetize.vi.json (nhãn nút giá, câu giới thiệu, dấu "Bản Beta").
import { monetizeTextOf } from '@nxt/data';
import { ApiError } from '../net/api';
import { betaAd, betaPurchase } from '../net/beta';
import type { AdProvider, AdResult, PurchaseProvider, PurchaseResult } from './types';

export interface BetaText {
  /** Dấu nhỏ ở màn Nạp. */
  badge: string;
  /** Câu giới thiệu đầu màn Nạp. */
  intro: string;
  /** Nhãn nút giá. */
  buy: string;
  /** Nút chính popup Nạp Đầu khi chưa nạp. */
  firstTopupGo: string;
  /** Nút Mở nhánh trả phí ở màn Pass. */
  passBuy: string;
  /** Admin vừa tắt Beta (403 beta_off). */
  off: string;
  /** Lỗi mạng. */
  network: string;
}

const FALLBACK: BetaText = {
  badge: 'Bản Beta',
  intro: 'Bản Beta: mọi gói nạp miễn phí, bấm là nhận.',
  buy: 'Nhận (Beta)',
  firstTopupGo: 'Đi nhận (Beta)',
  passBuy: 'Mở miễn phí (Beta)',
  off: 'Bản Beta vừa đóng. Mở lại màn Nạp để xem giá thường.',
  network: 'Không kết nối được máy chủ. Thử lại sau ít giây nhé.'
};

export function betaText(): BetaText {
  const t = (monetizeTextOf() as unknown as { beta?: Partial<BetaText> }).beta;
  return { ...FALLBACK, ...(t ?? {}) };
}

function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return betaText().network;
    if (e.status === 403 && e.code === 'beta_off') return betaText().off;
    return e.message;
  }
  return e instanceof Error ? e.message : String(e);
}

export const betaPurchaseProvider: PurchaseProvider = {
  id: 'beta',
  ready: async () => true,
  async buy(product: string): Promise<PurchaseResult> {
    try {
      const r = await betaPurchase(product);
      return { ok: true, product: r.product || product, grant: 'server', txId: r.txId };
    } catch (e) {
      return { ok: false, product, error: errorText(e) };
    }
  }
};

export const betaAdProvider: AdProvider = {
  id: 'beta',
  ready: async () => true,
  async showRewarded(placement): Promise<AdResult> {
    try {
      const r = await betaAd(placement);
      return { ok: true, token: r.token };
    } catch (e) {
      return { ok: false, error: errorText(e) };
    }
  }
};
