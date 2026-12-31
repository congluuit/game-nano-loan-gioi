// Lớp trừu tượng cổng thanh toán web (giữ payment/**). Mỗi cổng (fake, sau này cổng của nhà phát
// hành: ZaloPay, MoMo, VNPay, thẻ cào) cài interface này; routes/payment.ts chọn theo env.PAY_GATEWAY. Luồng chung (tạo đơn,
// kiểm số tiền, hạn, chống trùng, cấp quyền lợi qua purchases/grant.ts) ở payment/orders.ts, cổng chỉ lo phần riêng của nó:
// dựng URL trang trả tiền, kiểm chữ ký webhook, trả lời cổng. Cách nối cổng thật
import type { Env } from '../env';
import { fakeGateway } from './fake';

export interface GatewayOrder {
  orderId: string;
  playerId: string;
  product: string;
  amountVnd: number;
  returnTo: string;
  createdAt: number;
  expiresAt: number;
}

export interface GatewayWebhookResult {
  orderId: string;
  /** Mã giao dịch của cổng (txId lưu là "<gateway>:<gatewayTxId>"). */
  gatewayTxId: string;
  /** false: cổng báo thất bại hoặc người chơi hủy (đơn thành failed, không cấp). */
  paid: boolean;
  amountVnd: number;
}

export interface CheckoutContext {
  /** Gốc URL công khai của API (PUBLIC_API_URL, thiếu thì origin của yêu cầu), để dựng trang của cổng giả và URL webhook. */
  apiBase: string;
}

export interface PaymentGateway {
  /** Khớp tham số :gateway của /v1/pay/webhook/:gateway và tiền tố txId. */
  id: string;
  /** URL trang thanh toán cho đơn (cổng thật: gọi API tạo đơn của cổng rồi trả order_url hay payUrl). */
  checkoutUrl(env: Env, order: GatewayOrder, ctx: CheckoutContext): Promise<string>;
  /** Kiểm chữ ký webhook, đọc kết quả. Sai chữ ký thì ném WebhookSignatureError. */
  parseWebhook(env: Env, req: Request): Promise<GatewayWebhookResult>;
  /**
   * Thân trả lại cho cổng sau khi xử lý webhook (mỗi cổng một kiểu). Cổng giả trả đúng outcome.status; cổng thật thường phải
   * trả 200 với mã riêng (ZaloPay return_code, MoMo 204, VNPay RspCode) và tự gửi lại khi chưa nhận được thành công.
   */
  webhookAck(outcome: WebhookOutcome): Response;
}

/** Kết quả xử lý webhook ở payment/orders.ts. retry: lỗi tạm phía mình, muốn cổng gửi lại. */
export interface WebhookOutcome {
  ok: boolean;
  status: 200 | 400 | 401 | 404 | 409 | 410 | 500;
  code: 'ok' | 'duplicate' | 'failed' | 'bad_signature' | 'bad_body' | 'not_found' | 'amount_mismatch' | 'expired' | 'state' | 'grant_error';
  message: string;
  orderId?: string;
  retry?: boolean;
}

export { WebhookSignatureError } from './sign';

/** Cổng đang bật theo PAY_GATEWAY; rỗng hoặc không biết thì null (route trả 503). Cổng giả không bao giờ bật ở production. */
export function getGateway(env: Env): PaymentGateway | null {
  const id = (env.PAY_GATEWAY ?? '').trim();
  if (id === 'fake') return env.ENV_NAME === 'production' ? null : fakeGateway;
  // Cổng thật của nhà phát hành thêm ở đây, ví dụ: if (id === 'zalopay') return zaloPayGateway;
  return null;
}
