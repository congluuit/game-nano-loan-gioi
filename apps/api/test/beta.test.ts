// Chế độ Beta test trong workerd thật qua createTestHarness: D1 cục bộ (mọi migration, có 0016_beta),
// KV cục bộ cho cờ live, PlayerActor thật, TRUST_CLIENT_FLAGS tắt. Phiên giả bằng header x-player (beta-worker.ts).
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { BETA_TX_PREFIX, stateHash } from '@nxt/core';
import type { AdTokenResponse, BetaPurchaseResponse, CmdResponse, PlayerState, StateResponse } from '@nxt/core';
import { onlineBeta, productData } from '@nxt/data';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const NAME = 'nxt-beta-test';
const HOUR = 3_600_000;
let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: NAME,
        main: './test/beta-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', AUTH_SECRET: 'nxt-beta-test-secret-0123456789abcdef', TRUST_CLIENT_FLAGS: '0', STRICT_BATTLE: '0' },
        d1_databases: [{ binding: 'DB', database_name: NAME, database_id: NAME, migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: `${NAME}-kv` }],
        durable_objects: { bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }] },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor'] }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 90_000);

afterAll(async () => { await server?.close(); });

async function req(method: string, path: string, player?: string, body?: unknown) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (player) headers['x-player'] = player;
  const res = await server.fetch(`http://api.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, json: (text ? JSON.parse(text) : null) as any };
}

const setFlags = async (flags: Record<string, unknown>) => expect((await req('PUT', '/test/flags', undefined, flags)).status).toBe(200);
const state = async (p: string) => ((await req('GET', '/v1/state', p)).json as StateResponse).state;
const gems = (s: PlayerState) => s.items['kimcuong'] ?? 0;
const buy = (p: string, product: unknown) => req('POST', '/v1/beta/purchase', p, { product });
const priceOf = (product: string) => productData.products.find(x => x.id === product)!.price;

/** Kim Cương của tài khoản mới khi beta tắt (mốc so sánh quà khởi đầu). */
let baseGems = 0;

async function seed(player: string, s: PlayerState): Promise<void> {
  const sql = await server.getWorker().getDurableObjectStorage('PLAYER', { name: player });
  await sql.exec('UPDATE player_state SET json = ? WHERE id = 1', JSON.stringify(s));
  await server.getWorker().evictDurableObject('PLAYER', { name: player });
}

let cmdN = 0;
async function claimAd(player: string, adToken?: string): Promise<CmdResponse> {
  const st = (await req('GET', '/v1/state', player)).json as StateResponse;
  const body = { cmdId: `b-${++cmdN}`, cmd: { kind: 'claim_idle', ad: true }, baseHash: stateHash(st.state), ...(adToken ? { opts: { adToken } } : {}) };
  return (await req('POST', '/v1/cmd', player, body)).json as CmdResponse;
}

describe('beta tắt', () => {
  it('cả hai route trả 403 beta_off, tài khoản mới không có quà khởi đầu', async () => {
    await setFlags({});
    const p = 'dev_off_1';
    const a = await buy(p, 'kc_60');
    expect(a.status).toBe(403);
    expect(a.json.code).toBe('beta_off');
    const b = await req('POST', '/v1/beta/ad', p, { placement: 'idle_double' });
    expect(b.status).toBe(403);
    expect(b.json.code).toBe('beta_off');
    baseGems = gems(await state(p));
    expect((await req('GET', `/test/welcome?id=${p}`)).json).toBeNull();
    // Cờ beta false rõ ràng cũng là tắt.
    await setFlags({ beta: false });
    expect((await buy(p, 'kc_60')).status).toBe(403);
    expect(gems(await state(p))).toBe(baseGems);
  });
});

describe('quà khởi đầu', () => {
  it('beta bật: cấp startGems một lần, ghi D1 beta_welcome; tài khoản đã thấy lúc beta tắt cũng nhận khi bật', async () => {
    await setFlags({ beta: true });
    const p = 'dev_welcome_1';
    expect(gems(await state(p))).toBe(baseGems + onlineBeta.startGems);
    expect(gems(await state(p))).toBe(baseGems + onlineBeta.startGems);
    await server.getWorker().evictDurableObject('PLAYER', { name: p });
    expect(gems(await state(p))).toBe(baseGems + onlineBeta.startGems);
    const row = (await req('GET', `/test/welcome?id=${p}`)).json;
    expect(row).toMatchObject({ player_id: p, gems: onlineBeta.startGems });
    // dev_off_1 mở game lúc beta tắt, giờ bật thì nhận.
    expect(gems(await state('dev_off_1'))).toBe(baseGems + onlineBeta.startGems);
  });

  it('beta_gems đổi số cho tài khoản mới, không cấp thêm cho người đã nhận; tắt beta thì tài khoản mới không nhận', async () => {
    await setFlags({ beta: true, beta_gems: 500 });
    expect(gems(await state('dev_welcome_2'))).toBe(baseGems + 500);
    expect(gems(await state('dev_welcome_1'))).toBe(baseGems + onlineBeta.startGems);
    expect((await req('GET', '/test/welcome?id=dev_welcome_2')).json).toMatchObject({ gems: 500 });
    // Số sai (âm, lẻ) thì về số mặc định.
    await setFlags({ beta: true, beta_gems: -3 });
    expect(gems(await state('dev_welcome_3'))).toBe(baseGems + onlineBeta.startGems);
    await setFlags({ beta: false, beta_gems: 500 });
    expect(gems(await state('dev_welcome_4'))).toBe(baseGems);
    // Bật lại: người tắt lúc nãy giờ nhận, người đã nhận không nhận lần nữa.
    await setFlags({ beta: true, beta_gems: 500 });
    expect(gems(await state('dev_welcome_4'))).toBe(baseGems + 500);
    expect(gems(await state('dev_welcome_2'))).toBe(baseGems + 500);
  });
});

describe('POST /v1/beta/purchase', () => {
  it('gói Kim Cương: cấp ngay (nhân đôi lần đầu), điểm VIP và tổng nạp theo giá gói, Nạp Đầu mở; biên lai source beta, amount 0', async () => {
    await setFlags({ beta: true });
    const p = 'dev_buy_1';
    const before = await state(p);
    expect(before.entitlements.firstTopup).toBe(0);
    const r = await buy(p, 'kc_60');
    expect(r.status).toBe(200);
    const body = r.json as BetaPurchaseResponse;
    expect(body).toMatchObject({ ok: true, product: 'kc_60' });
    expect(body.txId.startsWith(BETA_TX_PREFIX)).toBe(true);
    const after = await state(p);
    const def = productData.products.find(x => x.id === 'kc_60')!;
    const qty = def.grants.find(g => g.item === 'kimcuong')!.qty;
    expect(gems(after) - gems(before)).toBe(qty * 2);
    expect((after.items['vip_exp'] ?? 0) - (before.items['vip_exp'] ?? 0)).toBe(Math.floor(priceOf('kc_60') * productData.vipPerVnd));
    expect(after.entitlements.paid).toBe(priceOf('kc_60'));
    expect(after.entitlements.firstTopup).toBe(1);
    const row = (await req('GET', `/test/purchase?tx=${encodeURIComponent(body.txId)}`)).json;
    expect(row).toMatchObject({ player_id: p, product: 'kc_60', source: 'beta', amount_vnd: 0, status: 'granted' });
    // Lần hai không nhân đôi.
    const mid = gems(after);
    expect((await buy(p, 'kc_60')).status).toBe(200);
    expect(gems(await state(p)) - mid).toBe(qty);
  });

  it('gói lạ, sai kiểu 400; hết lượt kỳ hay đã có quyền lợi 409', async () => {
    await setFlags({ beta: true });
    const p = 'dev_buy_2';
    expect((await buy(p, 'goi_khong_co')).status).toBe(400);
    expect((await buy(p, 42)).status).toBe(400);
    expect((await req('POST', '/v1/beta/purchase', p, [])).status).toBe(400);
    expect((await buy(p, 'goi_ngay')).status).toBe(200);
    const again = await buy(p, 'goi_ngay');
    expect(again.status).toBe(409);
    expect(typeof again.json.error).toBe('string');
    expect((await buy(p, 'bo_quang_cao')).status).toBe(200);
    expect((await state(p)).entitlements.noAds).toBe(true);
    expect((await buy(p, 'bo_quang_cao')).status).toBe(409);
  });
});

describe('POST /v1/beta/ad', () => {
  it('cấp adToken ngay, dùng được cho claim_idle x2 một lần; placement sai 400', async () => {
    await setFlags({ beta: true });
    const p = 'dev_ad_1';
    const s = await state(p);
    await seed(p, { ...s, campaign: { ...s.campaign, cleared: 12 }, idle: { ...s.idle, lastClaimAt: Date.now() - 2 * HOUR } });
    expect((await req('POST', '/v1/beta/ad', p, { placement: 'khong_co' })).status).toBe(400);
    const r = await req('POST', '/v1/beta/ad', p, { placement: 'idle_double' });
    expect(r.status).toBe(200);
    const tok = r.json as AdTokenResponse;
    expect(tok.placement).toBe('idle_double');
    expect(tok.expiresAt).toBeGreaterThan(Date.now());
    const ok = await claimAd(p, tok.token);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.result.meta?.['mult']).toBe(2);
    // Token đã tiêu thì không dùng lại được.
    const s2 = await state(p);
    await seed(p, { ...s2, idle: { ...s2.idle, lastClaimAt: Date.now() - 2 * HOUR } });
    expect((await claimAd(p, tok.token)).ok).toBe(false);
    // Token của người này không dùng được cho người khác.
    const q = 'dev_ad_2';
    const t2 = await state(q);
    await seed(q, { ...t2, campaign: { ...t2.campaign, cleared: 12 }, idle: { ...t2.idle, lastClaimAt: Date.now() - 2 * HOUR } });
    const other = ((await req('POST', '/v1/beta/ad', p, { placement: 'idle_double' })).json as AdTokenResponse).token;
    expect((await claimAd(q, other)).ok).toBe(false);
  });
});
