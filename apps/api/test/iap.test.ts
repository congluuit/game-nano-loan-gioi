// Mua trong ứng dụng (iap) trong workerd thật qua createTestHarness: webhook RevenueCat giả tới state người chơi.
// D1 cục bộ (0002_auth, 0008_purchases), đăng nhập khách thật, PlayerActor thật. Không gắn hàng đợi nên webhook cấp thẳng;
// consumer queue() thử riêng bằng lô giả (/test/queue của iap-worker.ts).
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAllMigrations } from './d1-migrate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { IapProductsResponse, IapStatusResponse, PlayerState, StateResponse } from '@nxt/core';
import { onlineIap, productData } from '@nxt/data';
import type { Env, PurchaseMessage } from '../src/env';
import { createDeviceKey, signGuest } from '../src/auth/device';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'rc-webhook-secret-test';
const DAY = 86_400_000;
let server: TestHarness;

async function db(): Promise<D1Database> {
  return (await server.getWorker<Env>().getEnv()).DB;
}

async function migrate(): Promise<void> {
  const d1 = await db();
  await applyAllMigrations(d1, ROOT);
}

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: 'nxt-iap-test',
        main: './test/iap-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: {
          ENV_NAME: 'staging',
          AUTH_SECRET: 'nxt-iap-test-secret-0123456789abcdef',
          ALLOWED_ORIGINS: '',
          REVENUECAT_PROJECT: 'test',
          REVENUECAT_WEBHOOK_AUTH: SECRET
        },
        d1_databases: [{ binding: 'DB', database_name: 'nxt-iap-test', database_id: 'nxt-iap-test' }],
        durable_objects: { bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }] },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor'] }]
      }
    }]
  });
  await server.listen();
  await migrate();
}, 60_000);

afterAll(async () => { await server?.close(); });

async function req(method: string, path: string, opts: { token?: string; auth?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.auth !== undefined) headers.authorization = opts.auth;
  const res = await server.fetch(`http://api.test${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  return { status: res.status, json: (await res.json()) as any };
}

async function guest(): Promise<{ token: string; playerId: string }> {
  const dev = await createDeviceKey();
  const ts = Date.now();
  const r = await req('POST', '/v1/auth/guest', { body: { deviceId: dev.deviceId, publicKey: dev.publicKey, ts, sig: await signGuest(dev.keyPair.privateKey, dev.deviceId, ts) } });
  expect(r.status).toBe(200);
  return { token: r.json.token, playerId: r.json.playerId };
}

async function state(playerId: string): Promise<PlayerState> {
  return ((await req('GET', `/test/state?name=${encodeURIComponent(playerId)}`)).json as StateResponse).state;
}

const gems = (s: PlayerState) => s.items['kimcuong'] ?? 0;
let txSeq = 0;

/** Thân webhook RevenueCat như tài liệu event-types-and-fields. */
function rcEvent(playerId: string, storeId: string, over: Record<string, unknown> = {}) {
  txSeq++;
  return {
    api_version: '1.0',
    event: {
      id: `ev-${txSeq}-${Math.random().toString(36).slice(2)}`,
      type: 'NON_RENEWING_PURCHASE',
      app_user_id: playerId,
      original_app_user_id: playerId,
      aliases: [playerId],
      product_id: storeId,
      transaction_id: `GPA.${Date.now()}-${txSeq}`,
      purchased_at_ms: Date.now(),
      event_timestamp_ms: Date.now(),
      environment: 'PRODUCTION',
      store: 'PLAY_STORE',
      price: 3.9,
      price_in_purchased_currency: 99000,
      currency: 'VND',
      ...over
    }
  };
}

const hook = (body: unknown, auth = SECRET) => req('POST', '/v1/iap/revenuecat', { auth, body });
const storeOf = (product: string) => onlineIap.products[product]!.android!;
const priceOf = (product: string) => productData.products.find(p => p.id === product)!.price;

describe('webhook RevenueCat tới PlayerActor', () => {
  it('Thẻ Tháng: cấp hạn 30 ngày, kim cương, Nạp Đầu mở; D1 ghi granted', async () => {
    const g = await guest();
    const before = await state(g.playerId);
    expect(before.entitlements.firstTopup).toBe(0);
    const ev = rcEvent(g.playerId, storeOf('the_thang'));
    const r = await hook(ev);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true, action: 'queued' });

    const after = await state(g.playerId);
    expect(after.entitlements.monthlyCardUntil).toBeGreaterThan(Date.now() + 29 * DAY);
    expect(gems(after) - gems(before)).toBe(300);
    expect(after.entitlements.firstTopup).toBe(1);
    expect(after.entitlements.paid).toBe(priceOf('the_thang'));
    expect(after.items['vip_exp'] ?? 0).toBeGreaterThan(0);

    const tx = `rc:${ev.event.transaction_id}`;
    const row = (await req('GET', `/test/purchase?tx=${encodeURIComponent(tx)}`)).json;
    expect(row).toMatchObject({ tx_id: tx, player_id: g.playerId, product: 'the_thang', source: 'revenuecat', amount_vnd: 99000, status: 'granted', refunded_at: null });

    // Game hỏi status bằng mã giao dịch trần của SDK.
    const st = await req('GET', `/v1/iap/status?txId=${encodeURIComponent(ev.event.transaction_id)}`, { token: g.token });
    expect(st.status).toBe(200);
    expect(st.json as IapStatusResponse).toEqual({ txId: tx, status: 'granted', product: 'the_thang' });
  });

  it('gói kim cương nhân đôi lần đầu, lần sau không', async () => {
    const g = await guest();
    const s0 = await state(g.playerId);
    expect((await hook(rcEvent(g.playerId, storeOf('kc_300')))).status).toBe(200);
    const s1 = await state(g.playerId);
    expect(gems(s1) - gems(s0)).toBe(2000);
    expect((await hook(rcEvent(g.playerId, storeOf('kc_300')))).status).toBe(200);
    const s2 = await state(g.playerId);
    expect(gems(s2) - gems(s1)).toBe(1000);
    expect(s2.entitlements.purchases['kc_300']?.total).toBe(2);
  });

  it('gửi lặp cùng sự kiện không cấp hai lần (webhook lặp và tin hàng đợi lặp)', async () => {
    const g = await guest();
    const s0 = await state(g.playerId);
    const ev = rcEvent(g.playerId, storeOf('kc_60'));
    for (let i = 0; i < 3; i++) expect((await hook(ev)).status).toBe(200);
    const s1 = await state(g.playerId);
    expect(gems(s1) - gems(s0)).toBe(500);
    expect(s1.entitlements.purchases['kc_60']?.total).toBe(1);

    // Cùng tin qua hàng đợi: ack, không cấp thêm.
    const msg: PurchaseMessage = { playerId: g.playerId, product: 'kc_60', txId: `rc:${ev.event.transaction_id}`, source: 'revenuecat', amountVnd: 25000, at: Date.now() };
    const q = await req('POST', '/test/queue', { body: [msg, msg] });
    expect(q.json).toEqual({ acked: [msg.txId, msg.txId], retried: [] });
    expect(gems(await state(g.playerId))).toBe(gems(s1));
  });

  it('DO chống trùng txId kể cả khi D1 mất biên lai', async () => {
    const g = await guest();
    const ev = rcEvent(g.playerId, storeOf('kc_60'));
    await hook(ev);
    const s1 = await state(g.playerId);
    const d1 = await db();
    await d1.prepare('DELETE FROM purchases WHERE tx_id = ?1').bind(`rc:${ev.event.transaction_id}`).run();
    const r = await req('POST', '/test/grant', { body: { playerId: g.playerId, product: 'kc_60', txId: `rc:${ev.event.transaction_id}`, source: 'revenuecat', amountVnd: 0, at: Date.now() } });
    expect(r.json).toEqual({ ok: true, duplicate: true });
    expect(gems(await state(g.playerId))).toBe(gems(s1));
  });

  it('sai hoặc thiếu Authorization trả 401, không cấp', async () => {
    const g = await guest();
    const s0 = await state(g.playerId);
    const ev = rcEvent(g.playerId, storeOf('kc_980'));
    expect((await hook(ev, 'sai')).status).toBe(401);
    expect((await hook(ev, '')).status).toBe(401);
    expect((await hook(ev, `Bearer ${SECRET}x`)).status).toBe(401);
    expect(gems(await state(g.playerId))).toBe(gems(s0));
    // "Bearer <secret>" cũng nhận.
    expect((await hook(ev, `Bearer ${SECRET}`)).status).toBe(200);
  });

  it('gói lạ không cấp, D1 ghi failed để soát tay', async () => {
    const g = await guest();
    const s0 = await state(g.playerId);
    const ev = rcEvent(g.playerId, 'nxt_khong_co');
    expect((await hook(ev)).status).toBe(200);
    expect(await state(g.playerId)).toEqual(s0);
    const row = (await req('GET', `/test/purchase?tx=${encodeURIComponent(`rc:${ev.event.transaction_id}`)}`)).json;
    expect(row).toMatchObject({ product: 'nxt_khong_co', status: 'failed' });
    const st = await req('GET', `/v1/iap/status?txId=${encodeURIComponent(ev.event.transaction_id)}`, { token: g.token });
    expect(st.json.status).toBe('failed');
  });

  it('gói hết lượt kỳ này: core từ chối, D1 failed; người chơi không có: failed', async () => {
    const g = await guest();
    await hook(rcEvent(g.playerId, storeOf('goi_ngay')));
    const s1 = await state(g.playerId);
    const ev = rcEvent(g.playerId, storeOf('goi_ngay'));
    expect((await hook(ev)).status).toBe(200);
    expect(gems(await state(g.playerId))).toBe(gems(s1));
    const row = (await req('GET', `/test/purchase?tx=${encodeURIComponent(`rc:${ev.event.transaction_id}`)}`)).json;
    expect(row.status).toBe('failed');
    expect(row.error).toContain('Hết lượt');

    const ghost = rcEvent('khong-co-nguoi-nay', storeOf('kc_60'));
    expect((await hook(ghost)).status).toBe(200);
    const g2 = (await req('GET', `/test/purchase?tx=${encodeURIComponent(`rc:${ghost.event.transaction_id}`)}`)).json;
    expect(g2).toMatchObject({ status: 'failed', error: 'không có người chơi' });
  });

  it('hoàn tiền: ghi refunded_at, thu hồi kim cương; status báo failed; sự kiện khác bỏ qua', async () => {
    const g = await guest();
    const s0 = await state(g.playerId);
    const ev = rcEvent(g.playerId, storeOf('kc_60'));
    await hook(ev);
    expect(gems(await state(g.playerId))).toBeGreaterThan(gems(s0));
    const refund = { event: { ...ev.event, id: 'ev-refund', type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT' } };
    expect((await hook(refund)).json).toEqual({ ok: true, action: 'refund' });
    expect(gems(await state(g.playerId))).toBe(gems(s0));
    const row = (await req('GET', `/test/purchase?tx=${encodeURIComponent(`rc:${ev.event.transaction_id}`)}`)).json;
    expect(row.status).toBe('granted');
    expect(row.refunded_at).toBeGreaterThan(0);
    const st = await req('GET', `/v1/iap/status?txId=${encodeURIComponent(ev.event.transaction_id)}`, { token: g.token });
    expect(st.json).toMatchObject({ status: 'failed', error: 'đã hoàn tiền' });

    const unsub = { event: { ...ev.event, id: 'ev-unsub', type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE' } };
    expect((await hook(unsub)).json.action).toBe('ignored');
    expect((await hook({ event: { type: 'TEST', id: 'x' } })).json.action).toBe('ignored');
    const anon = rcEvent('$RCAnonymousID:abc', storeOf('kc_60'), { original_app_user_id: '$RCAnonymousID:abc', aliases: [] });
    expect((await hook(anon)).json.action).toBe('ignored');
  });

  it('id ẩn danh nhưng alias là playerId thì cấp cho playerId; sandbox ghi 0 đồng', async () => {
    const g = await guest();
    const s0 = await state(g.playerId);
    const ev = rcEvent(g.playerId, storeOf('kc_60'), { app_user_id: '$RCAnonymousID:zz', aliases: ['$RCAnonymousID:zz', g.playerId], environment: 'SANDBOX' });
    await hook(ev);
    expect(gems(await state(g.playerId)) - gems(s0)).toBe(500);
    const row = (await req('GET', `/test/purchase?tx=${encodeURIComponent(`rc:${ev.event.transaction_id}`)}`)).json;
    expect(row).toMatchObject({ player_id: g.playerId, amount_vnd: 0, status: 'granted' });
  });

  it('consumer hàng đợi: cấp, tin rác ack không cấp', async () => {
    const g = await guest();
    const s0 = await state(g.playerId);
    const ok: PurchaseMessage = { playerId: g.playerId, product: 'kc_60', txId: 'web:q-1', source: 'web', amountVnd: 25000, at: Date.now() };
    const junk = { playerId: '', product: 'kc_60', txId: 'web:q-2', source: 'web', amountVnd: 1, at: 1 } as PurchaseMessage;
    const q = await req('POST', '/test/queue', { body: [ok, junk] });
    expect(q.json).toEqual({ acked: ['web:q-1', 'web:q-2'], retried: [] });
    expect(gems(await state(g.playerId)) - gems(s0)).toBe(500);
  });

  it('hàng đợi chết: tin thử hết lượt giữ biên lai pending kèm lỗi, ghi nhật ký admin; cron báo biên lai kẹt một lần', async () => {
    const g = await guest();
    const msg: PurchaseMessage = { playerId: g.playerId, product: 'kc_60', txId: 'rc:dlq-1', source: 'revenuecat', amountVnd: 25000, at: Date.now() };
    const q = await req('POST', '/test/queue?queue=nxt-purchases-dev-dlq&attempts=6', { body: [msg] });
    expect(q.json).toEqual({ acked: ['rc:dlq-1'], retried: [] });
    const row = (await req('GET', `/test/purchase?tx=${encodeURIComponent('rc:dlq-1')}`)).json;
    expect(row).toMatchObject({ player_id: g.playerId, product: 'kc_60', status: 'pending' });
    expect(row.error).toContain('Cấp lại');
    const d1 = await db();
    const audit = (await d1.prepare("SELECT action, target FROM admin_audit WHERE action = 'purchase_dlq'").all()).results;
    expect(audit).toEqual([{ action: 'purchase_dlq', target: 'rc:dlq-1' }]);
    // Tin hoàn tiền vào hàng đợi chết chỉ ghi nhật ký, không tạo biên lai.
    await req('POST', '/test/queue?queue=nxt-purchases-dev-dlq&attempts=6', { body: [{ ...msg, txId: 'rc:dlq-2', refund: true }] });
    expect((await req('GET', `/test/purchase?tx=${encodeURIComponent('rc:dlq-2')}`)).json).toBeNull();

    // Cron soát: pending quá 30 phút thì ghi purchase_stuck, chạy lại không ghi thêm.
    const later = Date.now() + 31 * 60_000;
    expect((await req('POST', `/test/stuck?now=${later}`)).json.n).toBeGreaterThanOrEqual(1);
    expect((await req('POST', `/test/stuck?now=${later}`)).json.n).toBe(0);
    const stuck = (await d1.prepare("SELECT target FROM admin_audit WHERE action = 'purchase_stuck' AND target = 'rc:dlq-1'").all()).results;
    expect(stuck).toHaveLength(1);
  });

  it('status, products cần phiên; status không lộ giao dịch của người khác', async () => {
    expect((await req('GET', '/v1/iap/products')).status).toBe(401);
    expect((await req('GET', '/v1/iap/status?txId=x')).status).toBe(401);
    const a = await guest();
    const b = await guest();
    const ev = rcEvent(a.playerId, storeOf('kc_60'));
    await hook(ev);
    const st = await req('GET', `/v1/iap/status?txId=${encodeURIComponent(ev.event.transaction_id)}`, { token: b.token });
    expect(st.json.status).toBe('pending');
    const p = await req('GET', '/v1/iap/products', { token: a.token });
    expect((p.json as IapProductsResponse).products['the_thang']?.android).toBe('nxt_monthly_card');
  });
});

describe('online/iap.json', () => {
  it('mọi gói products.json có mã cả hai cửa hàng, không trùng mã', () => {
    const seen = new Set<string>();
    for (const p of productData.products) {
      const def = onlineIap.products[p.id];
      expect(def?.android, p.id).toMatch(/^nxt_[a-z0-9_]+$/);
      expect(def?.ios, p.id).toMatch(/^nxt_[a-z0-9_]+$/);
      expect(seen.has(def!.android!), def!.android).toBe(false);
      seen.add(def!.android!);
    }
    expect(Object.keys(onlineIap.products).sort()).toEqual(productData.products.map(p => p.id).sort());
  });
});
