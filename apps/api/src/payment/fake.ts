// Cổng giả "fake" (dev và staging; getGateway không bật ở production). Trang /v1/pay/fake/checkout có nút Trả tiền và
// Hủy; bấm thì routes/payment.ts dựng webhook ký HMAC bằng fakeWebhookRequest rồi chạy đúng đường webhook như cổng thật.
// Webhook giả: POST /v1/pay/webhook/fake, thân JSON FakeWebhookBody, header X-Fake-Signature = hex HMAC-SHA256(khóa, thân thô).
import type { Env } from '../env';
import type { PaymentGateway } from './gateway';
import { WebhookSignatureError, hmacHex, safeEqual } from './sign';

export interface FakeWebhookBody {
  orderId: string;
  txId: string;
  paid: boolean;
  amountVnd: number;
}

export const FAKE_SIG_HEADER = 'X-Fake-Signature';

/**
 * Khóa ký: secret PAY_FAKE_SECRET; chưa đặt thì suy từ AUTH_SECRET, thiếu cả hai thì dùng khóa dev cố định. Chỉ ngoài
 * production (getGateway không bật cổng giả ở production), nơi TRUST_CLIENT_FLAGS vốn đã cho client tự cấp gói.
 */
export function fakeSecret(env: Env): string {
  const s = (env.PAY_FAKE_SECRET ?? '').trim();
  if (s) return s;
  if (env.ENV_NAME === 'production') throw new Error('Thiếu PAY_FAKE_SECRET');
  return `nxt-fake-pay:${env.AUTH_SECRET || 'dev'}`;
}

/** Dựng yêu cầu webhook giả đã ký (trang giả dùng; test dùng để thử chữ ký đúng). */
export async function fakeWebhookRequest(env: Env, url: string, body: FakeWebhookBody): Promise<Request> {
  const raw = JSON.stringify(body);
  const sig = await hmacHex(fakeSecret(env), raw);
  return new Request(url, { method: 'POST', headers: { 'content-type': 'application/json', [FAKE_SIG_HEADER]: sig }, body: raw });
}

export const fakeGateway: PaymentGateway = {
  id: 'fake',

  async checkoutUrl(_env, order, ctx) {
    return `${ctx.apiBase}/v1/pay/fake/checkout?order=${encodeURIComponent(order.orderId)}`;
  },

  async parseWebhook(env, req) {
    const raw = await req.text();
    const sig = req.headers.get(FAKE_SIG_HEADER) ?? '';
    if (!sig || !safeEqual(sig, await hmacHex(fakeSecret(env), raw))) throw new WebhookSignatureError();
    let b: Partial<FakeWebhookBody>;
    try {
      b = JSON.parse(raw) as Partial<FakeWebhookBody>;
    } catch {
      throw new Error('Thân webhook không phải JSON');
    }
    if (typeof b.orderId !== 'string' || typeof b.txId !== 'string' || !b.txId || typeof b.paid !== 'boolean' || typeof b.amountVnd !== 'number') {
      throw new Error('Thân webhook thiếu trường');
    }
    return { orderId: b.orderId, gatewayTxId: b.txId, paid: b.paid, amountVnd: b.amountVnd };
  },

  webhookAck(o) {
    return Response.json({ ok: o.ok, code: o.code, message: o.message }, { status: o.status });
  }
};
