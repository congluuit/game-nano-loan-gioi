// Thanh toán web trong workerd thật qua createTestHarness: D1 cục bộ với 0010_payment, cổng giả "fake",
// hàng đợi PURCHASES giả của payment-worker.ts ghi lại tin cấp (enqueuePurchase thật). Cấp thật qua PlayerActor là việc của
// purchases/grant.ts, test ở đây dừng ở tin đẩy vào hàng đợi.
import { createHmac } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAllMigrations } from './d1-migrate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { PayOrderResponse, PayOrderView } from '@nxt/core';
import { onlinePayment, productData } from '@nxt/data';
import type { Env, PurchaseMessage } from '../src/env';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'nxt-pay-test-secret';
const ORIGIN = 'http://localhost:5190';
const PRODUCT = productData.products[0]!;
let server: TestHarness;

async function migrate(): Promise<void> {
  const d1 = (await server.getWorker<Env>().getEnv()).DB;
  await applyAllMigrations(d1, ROOT);
}

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: 'nxt-payment-test',
        main: './test/payment-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: {
          ENV_NAME: 'dev',
          AUTH_SECRET: 'nxt-payment-test-auth-0123456789abcdef',
          ALLOWED_ORIGINS: ORIGIN,
          PAY_GATEWAY: 'fake',
          PAY_FAKE_SECRET: SECRET,
          PUBLIC_API_URL: 'http://api.test'
        },
        d1_databases: [{ binding: 'DB', database_name: 'nxt-payment-test', database_id: 'nxt-payment-test' }]
      }
    }]
  });
  await server.listen();
  await migrate();
}, 60_000);

afterAll(async () => { await server?.close(); });

async function req(method: string, path: string, opts: { player?: string; body?: unknown; headers?: Record<string, string>; raw?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...opts.headers };
  if (opts.player) headers['X-Dev-Player'] = opts.player;
  const body = opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body));
  const res = await server.fetch(`http://api.test${path}`, { method, headers, body, redirect: 'manual' });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* HTML */ }
  return { status: res.status, json, text, location: res.headers.get('location') };
}

async function order(player: string, product = PRODUCT.id): Promise<PayOrderResponse> {
  const r = await req('POST', '/v1/pay/order', { player, body: { product, returnTo: `${ORIGIN}/?skip=title` } });
  expect(r.status).toBe(200);
  return r.json as PayOrderResponse;
}

function webhook(body: Record<string, unknown>, secret = SECRET) {
  const raw = JSON.stringify(body);
  const sig = createHmac('sha256', secret).update(raw).digest('hex');
  return req('POST', '/v1/pay/webhook/fake', { raw, headers: { 'X-Fake-Signature': sig } });
}

const grants = async () => (await req('GET', '/test/grants')).json as PurchaseMessage[];
const view = async (player: string, id: string) => (await req('GET', `/v1/pay/order/${id}`, { player })).json as PayOrderView;

describe('tạo đơn', () => {
  it('giá lấy từ products.json, hạn theo online/payment.json, checkoutUrl về trang giả', async () => {
    const t0 = Date.now();
    const o = await order('a');
    expect(o.amountVnd).toBe(PRODUCT.price);
    expect(o.expiresAt).toBeGreaterThanOrEqual(t0 + onlinePayment.orderMinutes * 60_000);
    expect(o.checkoutUrl).toBe(`http://api.test/v1/pay/fake/checkout?order=${o.orderId}`);
    expect(await view('a', o.orderId)).toEqual({ orderId: o.orderId, product: PRODUCT.id, status: 'created', amountVnd: PRODUCT.price });
  });

  it('client gửi kèm giá thì bỏ qua, gói lạ 400, returnTo ngoài ALLOWED_ORIGINS 400, thiếu phiên 401', async () => {
    const r = await req('POST', '/v1/pay/order', { player: 'a', body: { product: PRODUCT.id, returnTo: `${ORIGIN}/`, amountVnd: 1 } });
    expect(r.json.amountVnd).toBe(PRODUCT.price);
    expect((await req('POST', '/v1/pay/order', { player: 'a', body: { product: 'khong_co', returnTo: `${ORIGIN}/` } })).status).toBe(400);
    const evil = await req('POST', '/v1/pay/order', { player: 'a', body: { product: PRODUCT.id, returnTo: 'https://evil.example/' } });
    expect(evil.status).toBe(400);
    expect(evil.json.code).toBe('return_to');
    expect((await req('POST', '/v1/pay/order', { player: 'a', body: { product: 'x', returnTo: 'javascript:alert(1)' } })).status).toBe(400);
    expect((await req('POST', '/v1/pay/order', { body: { product: PRODUCT.id, returnTo: `${ORIGIN}/` } })).status).toBe(401);
  });

  it('người khác không xem được đơn', async () => {
    const o = await order('a');
    expect((await req('GET', `/v1/pay/order/${o.orderId}`, { player: 'b' })).status).toBe(404);
  });
});

describe('webhook', () => {
  it('sai chữ ký 401, không đổi đơn', async () => {
    const o = await order('c');
    const r = await webhook({ orderId: o.orderId, txId: 'x1', paid: true, amountVnd: o.amountVnd }, 'khoa-sai');
    expect(r.status).toBe(401);
    const noSig = await req('POST', '/v1/pay/webhook/fake', { body: { orderId: o.orderId, txId: 'x1', paid: true, amountVnd: o.amountVnd } });
    expect(noSig.status).toBe(401);
    expect((await view('c', o.orderId)).status).toBe('created');
  });

  it('trả đúng thì cấp một lần, gửi lại không cấp lần hai', async () => {
    const o = await order('d');
    const before = (await grants()).length;
    const body = { orderId: o.orderId, txId: 'tx-d1', paid: true, amountVnd: o.amountVnd };
    const r1 = await webhook(body);
    expect(r1.status).toBe(200);
    expect(r1.json.code).toBe('ok');
    const r2 = await webhook(body);
    expect(r2.status).toBe(200);
    expect(r2.json.code).toBe('duplicate');
    const g = (await grants()).slice(before);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ playerId: 'dev_d', product: PRODUCT.id, txId: 'fake:tx-d1', source: 'fake', amountVnd: PRODUCT.price });
    expect((await view('d', o.orderId)).status).toBe('paid');
    // Giao dịch khác cho đơn đã trả: từ chối, không cấp.
    expect((await webhook({ ...body, txId: 'tx-d2' })).status).toBe(409);
    expect((await grants()).length).toBe(before + 1);
  });

  it('sai số tiền thì từ chối, đơn vẫn chờ', async () => {
    const o = await order('e');
    const before = (await grants()).length;
    const r = await webhook({ orderId: o.orderId, txId: 'tx-e', paid: true, amountVnd: o.amountVnd - 1000 });
    expect(r.status).toBe(400);
    expect(r.json.code).toBe('amount_mismatch');
    expect((await grants()).length).toBe(before);
    expect((await view('e', o.orderId)).status).toBe('created');
  });

  it('hết hạn thì từ chối, đơn thành expired', async () => {
    const o = await order('f');
    await req('POST', `/test/expire?order=${o.orderId}`);
    expect((await view('f', o.orderId)).status).toBe('expired');
    const before = (await grants()).length;
    const r = await webhook({ orderId: o.orderId, txId: 'tx-f', paid: true, amountVnd: o.amountVnd });
    expect(r.status).toBe(410);
    expect((await grants()).length).toBe(before);
  });

  it('đơn không có 404, cổng khác cổng đang bật 404, cùng mã giao dịch cho hai đơn 409', async () => {
    expect((await webhook({ orderId: 'po_khong', txId: 't', paid: true, amountVnd: 1 })).status).toBe(404);
    expect((await req('POST', '/v1/pay/webhook/zalopay', { body: {} })).status).toBe(404);
    const a = await order('g');
    const b = await order('g');
    expect((await webhook({ orderId: a.orderId, txId: 'tx-g', paid: true, amountVnd: a.amountVnd })).status).toBe(200);
    expect((await webhook({ orderId: b.orderId, txId: 'tx-g', paid: true, amountVnd: b.amountVnd })).status).toBe(409);
  });

  it('đẩy cấp lỗi thì 500, cổng gửi lại thì đẩy lại và chỉ cấp một lần', async () => {
    const o = await order('h');
    const before = (await grants()).length;
    const body = { orderId: o.orderId, txId: 'tx-h', paid: true, amountVnd: o.amountVnd };
    await req('POST', '/test/grant-fail?on=1');
    const r1 = await webhook(body);
    await req('POST', '/test/grant-fail?on=0');
    expect(r1.status).toBe(500);
    expect((await view('h', o.orderId)).status).toBe('paid');
    expect((await webhook(body)).json.code).toBe('ok');
    expect((await webhook(body)).json.code).toBe('duplicate');
    expect((await grants()).length).toBe(before + 1);
  });

  it('paid false thì đơn failed, không cấp', async () => {
    const o = await order('i');
    const before = (await grants()).length;
    expect((await webhook({ orderId: o.orderId, txId: 'tx-i', paid: false, amountVnd: o.amountVnd })).status).toBe(200);
    expect((await view('i', o.orderId)).status).toBe('failed');
    expect((await grants()).length).toBe(before);
  });
});

describe('trang giả trọn luồng', () => {
  it('trang có chữ Thanh toán thử, bấm Trả tiền thì cấp rồi 303 về returnTo kèm ?pay=', async () => {
    const o = await order('j');
    const page = await req('GET', `/v1/pay/fake/checkout?order=${o.orderId}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('Thanh toán thử');
    expect(page.text).toContain('Trả tiền');
    expect(page.text).toContain('Hủy');
    const before = (await grants()).length;
    const r = await req('POST', `/v1/pay/fake/submit?order=${o.orderId}&act=pay`);
    expect(r.status).toBe(303);
    expect(r.location).toBe(`${ORIGIN}/?skip=title&pay=${o.orderId}`);
    expect((await view('j', o.orderId)).status).toBe('paid');
    const g = (await grants()).slice(before);
    expect(g).toHaveLength(1);
    expect(g[0]!.txId.startsWith('fake:')).toBe(true);
    // Bấm lại (hai lần) không cấp thêm.
    await req('POST', `/v1/pay/fake/submit?order=${o.orderId}&act=pay`);
    expect((await grants()).length).toBe(before + 1);
  });

  it('bấm Hủy thì đơn failed và vẫn quay về', async () => {
    const o = await order('k');
    const r = await req('POST', `/v1/pay/fake/submit?order=${o.orderId}&act=cancel`);
    expect(r.status).toBe(303);
    expect(r.location).toContain(`pay=${o.orderId}`);
    expect((await view('k', o.orderId)).status).toBe('failed');
  });
});
