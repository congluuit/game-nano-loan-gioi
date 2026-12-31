// Thử nghiệm A/B trong workerd thật: admin đổi cấu hình qua KV không cần deploy, người đã chia giữ nhóm khi
// đổi trọng số, người mới theo trọng số mới, tăng round chia lại; giá Nạp Đầu do server quyết theo nhóm khi cấp gói (webhook và
// lệnh grant_product), không tin client; tag số liệu exp:<id>=<biến thể> gắn sau tag của EVENT_SCHEMA.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestHarness } from 'wrangler';
import type { AdminExperimentsView, ExperimentsOverride, PlayerState, StateResponse } from '@nxt/core';
import { onlineExperiments, productData } from '@nxt/data';
import { client, startAdminHarnessWith } from './experiment-harness';
import { toDataPoint } from '../src/analytics';

let server: TestHarness;
let api: ReturnType<typeof client>;

beforeAll(async () => {
  server = await startAdminHarnessWith('nxt-experiment-test', './test/experiment-worker.ts');
  api = client(server);
}, 90_000);

afterAll(async () => { await server?.close(); });

const off = { enabled: false, startAt: null, endAt: null, round: 1 };
const tutorial = (control: number, ngan: number, round = 1) => ({ ...off, enabled: true, round, weights: { control, ngan } });
const price = (control: number, cao: number) => ({ ...off, enabled: true, weights: { control, cao } });

async function put(body: ExperimentsOverride): Promise<AdminExperimentsView> {
  const r = await api.admin('PUT', '/experiments', body);
  expect(r.status).toBe(200);
  return r.body as AdminExperimentsView;
}
const variants = async (player: string) => {
  const r = await api.call('GET', '/v1/experiments', undefined, { 'X-Dev-Player': player });
  expect(r.status).toBe(200);
  return r.body.variants as Record<string, string>;
};
const state = async (player: string) => ((await api.call('GET', '/v1/state', undefined, { 'X-Dev-Player': player })).body as StateResponse).state as PlayerState;
let tx = 0;
const grant = (playerId: string, product: string) =>
  api.call('POST', '/test/grant', { playerId, product, txId: `fake:exp-${++tx}`, source: 'fake', amountVnd: 0, at: Date.now() });

describe('cấu hình và chia nhóm', () => {
  it('mặc định (data) chưa bật thử nghiệm nào: mọi người control, không ghi D1', async () => {
    const view = (await api.admin('GET', '/experiments')).body as AdminExperimentsView;
    expect(view.experiments.map(e => e.id)).toEqual(['tutorial', 'first_topup_price']);
    expect(view.experiments.every(e => !e.overridden && e.active === onlineExperiments.experiments[e.id].enabled)).toBe(true);
    if (!view.experiments.some(e => e.active)) {
      expect(await variants('dev_x0')).toEqual({});
      expect(await api.sql("SELECT * FROM experiment_assignments WHERE player_id = 'dev_x0'")).toEqual([]);
    }
  });

  it('thân sai thì 400, không ghi', async () => {
    expect((await api.admin('PUT', '/experiments', { tutorial: { ...off, weights: { la: 1 } } })).status).toBe(400);
    expect((await api.admin('PUT', '/experiments', { tutorial: tutorial(0, 0) })).status).toBe(400);
    expect((await api.admin('PUT', '/experiments', '[')).status).toBe(400);
    expect(((await api.admin('GET', '/experiments')).body as AdminExperimentsView).experiments.some(e => e.overridden)).toBe(false);
  });

  it('đổi trọng số không xáo người đã chia, người mới vào nhóm mới, tăng round chia lại', async () => {
    const v1 = await put({ tutorial: tutorial(100, 0) });
    expect(v1.experiments[0]).toMatchObject({ id: 'tutorial', overridden: true, active: true });
    expect(await variants('dev_a')).toEqual({ tutorial: 'control' });
    expect(await variants('dev_a')).toEqual({ tutorial: 'control' });

    await put({ tutorial: tutorial(0, 100) });
    expect(await variants('dev_a')).toEqual({ tutorial: 'control' });
    expect(await variants('dev_b')).toEqual({ tutorial: 'ngan' });

    const view = (await api.admin('GET', '/experiments')).body as AdminExperimentsView;
    expect(view.experiments[0]!.counts).toEqual({ control: 1, ngan: 1 });
    // Phễu nhận nhóm ở funnel_exps.
    expect(await api.sql("SELECT exp, variant FROM funnel_exps WHERE player_id IN ('dev_a', 'dev_b') ORDER BY player_id"))
      .toEqual([{ exp: 'tutorial', variant: 'control' }, { exp: 'tutorial', variant: 'ngan' }]);

    await put({ tutorial: tutorial(0, 100, 2) });
    expect(await variants('dev_a')).toEqual({ tutorial: 'ngan' });
    const rows = await api.sql("SELECT variant, round FROM experiment_assignments WHERE player_id = 'dev_a'");
    expect(rows).toEqual([{ variant: 'ngan', round: 2 }]);

    // Tắt: mọi người control (không có trong variants), bản đã chia vẫn giữ để bật lại.
    await put({ tutorial: { ...tutorial(0, 100, 2), enabled: false } });
    expect(await variants('dev_a')).toEqual({});
    await put({ tutorial: tutorial(100, 0, 2) });
    expect(await variants('dev_a')).toEqual({ tutorial: 'ngan' });
  });

  it('khoảng ngày: chưa tới startAt hay đã qua endAt thì không chia', async () => {
    const now = Date.now();
    await put({ tutorial: { ...tutorial(0, 100), startAt: now + 3_600_000, endAt: null } });
    expect(await variants('dev_c')).toEqual({});
    await put({ tutorial: { ...tutorial(0, 100), startAt: now - 7_200_000, endAt: now - 3_600_000 } });
    expect(await variants('dev_c')).toEqual({});
    expect(await api.sql("SELECT * FROM experiment_assignments WHERE player_id = 'dev_c'")).toEqual([]);
  });

  it('PUT {} về mặc định data', async () => {
    const v = await put({});
    expect(v.experiments.some(e => e.overridden)).toBe(false);
  });
});

describe('giá Nạp Đầu do server quyết', () => {
  const high = onlineExperiments.experiments.first_topup_price.variants.find(v => v.id === 'cao')!.minPrice!;
  const cheap = productData.products.find(p => p.id === 'kc_60')!.price;

  it('nhóm cao: cấp gói rẻ chưa mở Nạp Đầu, đủ ngưỡng mới mở; nhóm control mở ngay', async () => {
    await put({ first_topup_price: price(0, 100) });
    expect(await variants('dev_p1')).toEqual({ first_topup_price: 'cao' });
    expect((await grant('dev_p1', 'kc_60')).body).toMatchObject({ ok: true });
    let s = await state('dev_p1');
    expect(s.entitlements.paid).toBe(cheap);
    expect(s.entitlements.firstTopup).toBe(0);
    while (s.entitlements.paid < high) {
      expect((await grant('dev_p1', 'kc_60')).body).toMatchObject({ ok: true });
      s = await state('dev_p1');
    }
    expect(s.entitlements.firstTopup).toBe(1);

    await put({ first_topup_price: price(100, 0) });
    expect((await grant('dev_p2', 'kc_60')).body).toMatchObject({ ok: true });
    expect((await state('dev_p2')).entitlements.firstTopup).toBe(1);
    // Người nhóm cao giữ nhóm sau khi admin đổi trọng số.
    expect(await variants('dev_p1')).toEqual({ first_topup_price: 'cao' });
  });

  it('người chưa từng hỏi /v1/experiments vẫn được chia lúc cấp gói (server không chờ client)', async () => {
    await put({ first_topup_price: price(0, 100) });
    expect((await grant('dev_p3', 'kc_60')).body).toMatchObject({ ok: true });
    expect((await state('dev_p3')).entitlements.firstTopup).toBe(0);
    expect(await api.sql("SELECT variant FROM experiment_assignments WHERE player_id = 'dev_p3'")).toEqual([{ variant: 'cao' }]);
  });

  it('lệnh grant_product (TRUST_CLIENT_FLAGS) cũng theo nhóm của server', async () => {
    await put({ first_topup_price: price(0, 100) });
    const r = await api.cmd('dev_p4', { kind: 'grant_product', product: 'kc_60' }, { purchased: true });
    expect(r.status).toBe(200);
    expect(r.body.ok).toBe(true);
    expect((await state('dev_p4')).entitlements.firstTopup).toBe(0);
    await put({});
  });
});

describe('tag số liệu', () => {
  it('exp:<id>=<biến thể> đứng sau đủ tag của EVENT_SCHEMA', () => {
    const p = toDataPoint({ name: 'battle_skip', playerId: 'p', tags: [], values: [1], exp: { tutorial: 'ngan', first_topup_price: 'cao' } }, 'client');
    expect(p.blobs).toEqual(['battle_skip', 'client', '', 'exp:tutorial=ngan', 'exp:first_topup_price=cao', '', '', '', '']);
    const q = toDataPoint({ name: 'purchase', playerId: 'p', tags: ['kc_60', 'gem', '1'], values: [25000], exp: { tutorial: 'control' } }, 'server');
    expect(q.blobs).toEqual(['purchase', 'server', 'kc_60', 'gem', '1', 'exp:tutorial=control', '', '', '']);
    expect(toDataPoint({ name: 'purchase', tags: ['a'] }, 'server').blobs).toEqual(['purchase', 'server', 'a', '', '', '', '', '', '']);
  });
});
