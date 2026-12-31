// Hoàn tiền thu hồi quyền lợi và trang Biên lai.
// Phần 1: revokeState thuần (không âm, ghi nợ, từng loại quyền lợi). Phần 2: workerd thật qua createTestHarness, D1 cục bộ
// (0002, 0005, 0008, 0010, 0015), PlayerActor thật, /v1/admin/purchases* (refund-worker.ts).
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAllMigrations } from './d1-migrate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { freshState } from '@nxt/core';
import type { AdminPurchaseAction, AdminPurchaseDetail, AdminPurchaseList, PlayerState, StateResponse } from '@nxt/core';
import { passData, passSeasonAt, productData } from '@nxt/data';
import type { Env, PurchaseMessage } from '../src/env';
import { createDeviceKey, signGuest } from '../src/auth/device';
import { revokeState } from '../src/objects/player-purchase';

const DAY = 86_400_000;
const qty = (r: { item: string; qty: number }[], item: string) => r.find(x => x.item === item)?.qty ?? 0;

describe('revokeState (luật thu hồi)', () => {
  const now = Date.parse('2026-11-04T10:00:00Z');

  it('gói kim cương: trừ phần còn, không âm, phần đã tiêu ghi nợ; trả lượt kỳ, đóng Nạp Đầu chưa nhận', () => {
    const s = freshState(now);
    s.items['kimcuong'] = 100;
    s.items['vip_exp'] = 25;
    s.entitlements.paid = 25_000;
    s.entitlements.firstTopup = 1;
    s.entitlements.purchases['kc_60'] = { period: 'life', n: 1, total: 1 };
    const r = revokeState(s, 'kc_60', [{ item: 'kimcuong', qty: 500 }, { item: 'vip_exp', qty: 25 }], 'life', now - DAY, now);
    expect(r.state.items['kimcuong']).toBe(0);
    expect(r.state.items['vip_exp']).toBe(0);
    expect(qty(r.revoked, 'kimcuong')).toBe(100);
    expect(qty(r.shortfall, 'kimcuong')).toBe(400);
    expect(qty(r.shortfall, 'vip_exp')).toBe(0);
    expect(r.state.entitlements.paid).toBe(0);
    expect(r.state.entitlements.firstTopup).toBe(0);
    expect(r.state.entitlements.purchases['kc_60']).toEqual({ period: 'life', n: 0, total: 1 });
    expect(r.notes.join(' ')).toContain('ghi nợ');
    // Không đổi state đầu vào.
    expect(s.items['kimcuong']).toBe(100);
  });

  it('Nạp Đầu đã nhận mốc thì giữ; kỳ lệch thì không trả lượt; tổng nạp không âm', () => {
    const s = freshState(now);
    s.items['kimcuong'] = 10_000;
    s.entitlements.paid = 10_000;
    s.entitlements.firstTopup = 1;
    s.entitlements.firstTopupClaimed = [0];
    s.entitlements.purchases['goi_ngay'] = { period: '2026-11-04', n: 1, total: 3 };
    const r = revokeState(s, 'goi_ngay', [{ item: 'kimcuong', qty: 150 }], '2026-11-03', now - DAY, now);
    expect(r.state.items['kimcuong']).toBe(9_850);
    expect(r.shortfall).toEqual([]);
    expect(r.state.entitlements.paid).toBe(0);
    expect(r.state.entitlements.firstTopup).toBe(1);
    expect(r.state.entitlements.purchases['goi_ngay']!.n).toBe(1);
  });

  it('Thẻ Tháng lùi đúng một kỳ, không lùi quá hiện tại', () => {
    const days = productData.monthlyCard.days;
    const s = freshState(now);
    s.entitlements.monthlyCardUntil = now + (days + 20) * DAY;
    expect(revokeState(s, 'the_thang', [], 'life', now, now).state.entitlements.monthlyCardUntil).toBe(now + 20 * DAY);
    s.entitlements.monthlyCardUntil = now + 10 * DAY;
    expect(revokeState(s, 'the_thang', [], 'life', now, now).state.entitlements.monthlyCardUntil).toBe(now);
  });

  it('Quỹ Trưởng Thành: tắt, thu quà mốc đã nhận không âm, xóa mốc đã nhận; Bỏ Quảng Cáo tắt', () => {
    const ms = productData.growthFund.milestones;
    const claimed = qty(ms[0]!.reward, 'kimcuong') + qty(ms[1]!.reward, 'kimcuong');
    const s = freshState(now);
    s.items['kimcuong'] = claimed + 7;
    s.entitlements.growthFund = true;
    s.entitlements.fundClaimed = [0, 1];
    const r = revokeState(s, 'quy_truong_thanh', [], 'life', now, now);
    expect(r.state.entitlements.growthFund).toBe(false);
    expect(r.state.entitlements.fundClaimed).toEqual([]);
    expect(r.state.items['kimcuong']).toBe(7);
    s.entitlements.noAds = true;
    expect(revokeState(s, 'bo_quang_cao', [], 'life', now, now).state.entitlements.noAds).toBe(false);
  });

  it('Pass+: đúng mùa thì tắt trả phí và trừ điểm nhảy cấp (không âm); mùa khác không đổi', () => {
    const season = passSeasonAt(now, passData);
    const s = freshState(now);
    s.entitlements.pass = { season, premium: true, exp: 5, free: [], paid: [1, 2] };
    const r = revokeState(s, 'pass_mua_plus', [], `s${season}`, now, now);
    expect(r.state.entitlements.pass.premium).toBe(false);
    expect(r.state.entitlements.pass.exp).toBe(0);
    expect(r.state.entitlements.pass.paid).toEqual([1, 2]);
    const old = revokeState(s, 'pass_mua', [], `s${season - 1}`, now, now);
    expect(old.state.entitlements.pass.premium).toBe(true);
  });
});

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let server: TestHarness;

async function db(): Promise<D1Database> {
  return (await server.getWorker<Env>().getEnv()).DB;
}

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: 'nxt-refund-test',
        main: './test/refund-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'staging', AUTH_SECRET: 'nxt-refund-test-secret-0123456789abcdef', ALLOWED_ORIGINS: '' },
        d1_databases: [{ binding: 'DB', database_name: 'nxt-refund-test', database_id: 'nxt-refund-test' }],
        durable_objects: { bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }] },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor'] }]
      }
    }]
  });
  await server.listen();
  const d1 = await db();
  await applyAllMigrations(d1, ROOT);
}, 60_000);

afterAll(async () => { await server?.close(); });

async function req(method: string, path: string, body?: unknown) {
  const res = await server.fetch(`http://api.test${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: (await res.json()) as any };
}

async function guest(): Promise<string> {
  const dev = await createDeviceKey();
  const ts = Date.now();
  const r = await req('POST', '/v1/auth/guest', { deviceId: dev.deviceId, publicKey: dev.publicKey, ts, sig: await signGuest(dev.keyPair.privateKey, dev.deviceId, ts) });
  expect(r.status).toBe(200);
  return r.json.playerId;
}

async function stateOf(playerId: string): Promise<StateResponse> {
  return (await req('GET', `/test/state?name=${encodeURIComponent(playerId)}`)).json as StateResponse;
}
const gems = (s: PlayerState) => s.items['kimcuong'] ?? 0;
let seq = 0;
const msg = (playerId: string, product: string, over: Partial<PurchaseMessage> = {}): PurchaseMessage => ({
  playerId, product, txId: `rc:T${Date.now()}-${++seq}`, source: 'revenuecat', amountVnd: productData.products.find(p => p.id === product)!.price, at: Date.now(), ...over
});
const grant = (m: PurchaseMessage) => req('POST', '/test/grant', m);
const enc = encodeURIComponent;

describe('hoàn tiền trong workerd', () => {
  it('cửa hàng hoàn Thẻ Tháng: tắt thẻ, thu kim cương và VIP, ghi refunds; gửi lại không thu thêm', async () => {
    const id = await guest();
    const s0 = (await stateOf(id)).state;
    const m = msg(id, 'the_thang');
    expect((await grant(m)).json).toEqual({ ok: true });
    const s1 = await stateOf(id);
    expect(s1.state.entitlements.monthlyCardUntil).toBeGreaterThan(s1.serverNow);
    expect(gems(s1.state)).toBeGreaterThan(gems(s0));

    expect((await grant({ ...m, refund: true })).json).toEqual({ ok: true });
    const s2 = await stateOf(id);
    expect(s2.state.entitlements.monthlyCardUntil).toBeLessThanOrEqual(s2.serverNow);
    expect(gems(s2.state)).toBe(gems(s0));
    expect(s2.state.items['vip_exp'] ?? 0).toBe(s0.items['vip_exp'] ?? 0);
    expect(s2.state.entitlements.paid).toBe(0);
    const rf = (await req('GET', `/test/refund?tx=${enc(m.txId)}`)).json;
    expect(rf).toMatchObject({ outcome: 'revoked', actor: 'store', debt: 0, player_id: id });

    // Gửi lại sự kiện hoàn tiền và hoàn tay: không đổi gì nữa.
    expect((await grant({ ...m, refund: true })).json).toEqual({ ok: true });
    const again = await req('POST', `/v1/admin/purchases/${enc(m.txId)}/refund`, { reason: 'thử lại' });
    expect(again.status).toBe(200);
    expect(again.json.duplicate).toBe(true);
    expect(again.json.row).toMatchObject({ status: 'refunded', canRefund: false, canRegrant: false });
    expect(again.json.row.refund).toMatchObject({ outcome: 'revoked', by: 'store', reason: 'cửa hàng hoàn tiền' });
    expect((await stateOf(id)).state).toEqual(s2.state);
  });

  it('hoàn tiền tới trước khi cấp: ghi not_granted, cấp sau bị từ chối', async () => {
    const id = await guest();
    const s0 = (await stateOf(id)).state;
    const m = msg(id, 'kc_60');
    expect((await grant({ ...m, refund: true })).json).toEqual({ ok: true });
    expect((await req('GET', `/test/refund?tx=${enc(m.txId)}`)).json).toMatchObject({ outcome: 'not_granted' });
    expect((await grant(m)).json.ok).toBe(false);
    expect(gems((await stateOf(id)).state)).toBe(gems(s0));
  });

  it('cấp lại khi cấp lỗi: lỗi lần đầu ghi audit, sau khi hoàn lượt kia thì cấp được đúng một lần', async () => {
    const id = await guest();
    const s0 = (await stateOf(id)).state;
    const a = msg(id, 'goi_ngay');
    const b = msg(id, 'goi_ngay');
    expect((await grant(a)).json).toEqual({ ok: true });
    expect((await grant(b)).json.ok).toBe(false);

    const failed = (await req('GET', `/v1/admin/purchases?status=failed&player=${enc(id)}&days=1`)).json as AdminPurchaseList;
    expect(failed.rows.map(r => r.txId)).toEqual([b.txId]);
    expect(failed.rows[0]).toMatchObject({ source: 'iap', canRegrant: true, canRefund: true });

    // Vẫn hết lượt hôm nay: cấp lại báo lỗi, không cấp.
    const r1 = await req('POST', `/v1/admin/purchases/${enc(b.txId)}/regrant`, { reason: 'khách báo' });
    expect(r1.status).toBe(409);

    // Hoàn tay lượt a: trả lại lượt, giờ cấp lại b được.
    const rf = await req('POST', `/v1/admin/purchases/${enc(a.txId)}/refund`, { reason: 'khách mua nhầm' });
    expect(rf.status).toBe(200);
    expect(rf.json.row.refund).toMatchObject({ outcome: 'revoked', by: 'qa@nanoxeptran.test', reason: 'khách mua nhầm' });
    expect(gems((await stateOf(id)).state)).toBe(gems(s0));

    const r2 = await req('POST', `/v1/admin/purchases/${enc(b.txId)}/regrant`, {});
    expect(r2.status).toBe(200);
    const act = r2.json as AdminPurchaseAction;
    expect(act.regrantTxId).toBe(`admin:re2:${b.txId}`);
    expect(act.row).toMatchObject({ status: 'granted', regrantStatus: 'granted', canRegrant: false });
    const g1 = gems((await stateOf(id)).state);
    expect(g1).toBe(gems(s0) + 150);

    // Bấm lại, hay hai lần cùng lúc: không cấp thêm.
    const dup = await Promise.all([1, 2].map(() => req('POST', `/v1/admin/purchases/${enc(b.txId)}/regrant`, {})));
    for (const d of dup) {
      expect(d.status).toBe(200);
      expect(d.json.duplicate).toBe(true);
    }
    expect(gems((await stateOf(id)).state)).toBe(g1);

    const detail = (await req('GET', `/v1/admin/purchases/${enc(b.txId)}`)).json as AdminPurchaseDetail;
    expect(detail.audit.map(x => x.action)).toEqual(['purchase_regrant', 'purchase_regrant']);
    // Dòng cấp lại không hiện riêng trong danh sách.
    const all = (await req('GET', `/v1/admin/purchases?player=${enc(id)}`)).json as AdminPurchaseList;
    expect(all.rows.map(r => r.txId).sort()).toEqual([a.txId, b.txId].sort());
    expect(all.rows.find(r => r.txId === a.txId)!.status).toBe('refunded');

    // Hoàn tiền biên lai b thu cả lần cấp lại.
    const rb = await req('POST', `/v1/admin/purchases/${enc(b.txId)}/refund`, { reason: 'hoàn nốt' });
    expect(rb.status).toBe(200);
    expect(gems((await stateOf(id)).state)).toBe(gems(s0));
    expect(rb.json.row.refund.outcome).toBe('revoked');
    expect((await req('POST', `/v1/admin/purchases/${enc(b.txId)}/regrant`, {})).status).toBe(409);
  });

  it('đơn web đã trả mà chưa cấp: cấp lại một lần, ghi granted_at', async () => {
    const id = await guest();
    const s0 = (await stateOf(id)).state;
    const d1 = await db();
    const now = Date.now();
    const orderId = `po_test${now}`;
    await d1.prepare(
      `INSERT INTO pay_orders (order_id, player_id, product, amount_vnd, gateway, status, return_to, created_at, expires_at, gateway_tx, paid_at, grant_error)
       VALUES (?1, ?2, 'kc_60', 25000, 'fake', 'paid', 'http://x', ?3, ?4, ?5, ?3, 'DO lỗi tạm')`
    ).bind(orderId, id, now, now + 60_000, `gx${now}`).run();

    const list = (await req('GET', `/v1/admin/purchases?source=web&player=${enc(id)}`)).json as AdminPurchaseList;
    expect(list.rows).toHaveLength(1);
    expect(list.rows[0]).toMatchObject({ txId: `order:${orderId}`, status: 'failed', canRegrant: true, canRefund: false });

    const r = await req('POST', `/v1/admin/purchases/${enc(`order:${orderId}`)}/regrant`, {});
    expect(r.status).toBe(200);
    expect(r.json.row).toMatchObject({ txId: `fake:gx${now}`, status: 'granted', orderId });
    const g1 = gems((await stateOf(id)).state);
    expect(g1).toBeGreaterThan(gems(s0));
    const order = await d1.prepare('SELECT granted_at, grant_error FROM pay_orders WHERE order_id = ?1').bind(orderId).first<{ granted_at: number; grant_error: string | null }>();
    expect(order!.granted_at).toBeGreaterThan(0);
    expect(order!.grant_error).toBeNull();

    const again = await req('POST', `/v1/admin/purchases/${enc(`order:${orderId}`)}/regrant`, {});
    expect(again.json.duplicate).toBe(true);
    expect(gems((await stateOf(id)).state)).toBe(g1);
  });

  it('kiểm tham số', async () => {
    expect((await req('GET', '/v1/admin/purchases?status=xyz')).status).toBe(400);
    expect((await req('GET', '/v1/admin/purchases/rc:khong-co')).status).toBe(404);
    expect((await req('POST', '/v1/admin/purchases/rc:khong-co/refund', {})).status).toBe(400);
  });
});
