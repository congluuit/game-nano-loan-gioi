// Cổng thanh toán web qua server.
// Mua đi bằng chuyển trang:
//   buy(product)  tạo đơn ở /v1/pay/order (returnTo là trang hiện tại bỏ ?pay=), nhớ đơn ở sessionStorage rồi location.assign
//                 tới checkoutUrl. Promise không xong khi trang đã rời đi (UI giữ trạng thái "đang xử lý"); không rời được
//                 trong NAV_FALLBACK_MS thì trả lỗi. Lỗi tạo đơn (mạng, 503 chưa bật cổng) trả { ok: false, error }.
//   Cổng xong thì server chuyển về returnTo?pay=<orderId>.
//   resumeWebPurchase App gọi một lần lúc mở app (sau khi sync có phiên): đọc và xóa ?pay=, hỏi trạng thái đơn theo
//                 online/payment.json, trả PurchaseResult (grant 'server', txId là orderId) hoặc null khi trang không có ?pay=.
//                 paid: refreshState rồi báo mua xong; failed: cancelled; expired hay còn created sau pollMax lần: error.
import { apiEnabled } from '../net/api';
import { clearPending, createPayOrder, readPending, savePending, takePayReturn, urlWithoutPay, waitPayOrder } from '../net/payment';
import type { PurchaseProvider, PurchaseResult } from './types';

const NAV_FALLBACK_MS = 15000;

/** Đổi được trong test (mặc định chuyển trang thật). */
let navigate: (url: string) => void = url => location.assign(url);
export function setPayNavigate(fn: (url: string) => void): void {
  navigate = fn;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

const provider: PurchaseProvider = {
  id: 'web',
  ready: async () => apiEnabled(),
  async buy(product: string): Promise<PurchaseResult> {
    let order;
    try {
      order = await createPayOrder(product, urlWithoutPay(location.href));
    } catch (e) {
      return { ok: false, product, error: errText(e) };
    }
    savePending({ orderId: order.orderId, product, at: Date.now() });
    navigate(order.checkoutUrl);
    await new Promise<void>(r => setTimeout(r, NAV_FALLBACK_MS));
    return { ok: false, product, error: 'Không mở được trang thanh toán', txId: order.orderId };
  }
};

/** null khi không có server (game dùng bản giả). */
export function webPurchase(): PurchaseProvider | null {
  return apiEnabled() ? provider : null;
}

/** Xử lý lúc quay về từ cổng (?pay=). Không có ?pay= thì null. */
export async function resumeWebPurchase(opts: { pollMs?: number; pollMax?: number } = {}): Promise<PurchaseResult | null> {
  const orderId = takePayReturn();
  if (!orderId) return null;
  const pending = readPending();
  clearPending();
  if (!apiEnabled()) return { ok: false, product: pending?.product ?? '', error: 'Không có máy chủ', txId: orderId };
  try {
    const v = await waitPayOrder(orderId, opts);
    const base = { product: v.product, txId: v.orderId, grant: 'server' as const };
    if (v.status === 'paid') return { ok: true, ...base };
    if (v.status === 'failed') return { ok: false, cancelled: true, ...base };
    if (v.status === 'expired') return { ok: false, error: 'Đơn đã hết hạn', ...base };
    return { ok: false, error: 'Cổng chưa báo kết quả, quyền lợi sẽ tự về khi thanh toán xong', ...base };
  } catch (e) {
    return { ok: false, product: pending?.product ?? '', error: errText(e), txId: orderId };
  }
}
