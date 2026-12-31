// Quảng cáo thưởng qua server (ads) trong workerd thật qua createTestHarness: D1 cục bộ (0011_ads), PlayerActor thật,
// TRUST_CLIENT_FLAGS tắt. Callback SSV ký bằng khóa thử tự sinh (ads-sign.ts), worker test nạp khóa này thay cho gstatic.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAllMigrations } from './d1-migrate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { stateHash } from '@nxt/core';
import type { AdSessionResponse, AdTokenResponse, CmdResponse, PlayerState, StateResponse } from '@nxt/core';
import type { Env } from '../src/env';
import { signAdToken } from '../src/ads/token';
import { createSigner, ssvQuery } from './ads-sign';
import type { TestSigner } from './ads-sign';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'nxt-ads-test-secret-0123456789abcdef';
const HOUR = 3_600_000;
let server: TestHarness;
let signer: TestSigner;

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
        name: 'nxt-ads-test',
        main: './test/ads-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', AUTH_SECRET: SECRET, TRUST_CLIENT_FLAGS: '0', STRICT_BATTLE: '0', ADMOB_SSV: '1' },
        d1_databases: [{ binding: 'DB', database_name: 'nxt-ads-test', database_id: 'nxt-ads-test' }],
        durable_objects: { bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }] },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor'] }]
      }
    }]
  });
  await server.listen();
  await migrate();
  signer = await createSigner(987654321);
  const r = await server.fetch('http://api.test/test/keys', { method: 'POST', body: JSON.stringify(signer.keysJson) });
  expect(((await r.json()) as { n: number }).n).toBe(1);
}, 60_000);

afterAll(async () => { await server?.close(); });

async function req(method: string, path: string, player?: string, body?: unknown, origin?: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (player) headers['x-player'] = player;
  if (origin) headers['origin'] = origin;
  const res = await server.fetch(`http://api.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, json: (text ? JSON.parse(text) : null) as any };
}

/** Người chơi mới đã qua ải 12 (mở quảng cáo nhân đôi), rương treo máy hai giờ. */
async function ready(player: string): Promise<void> {
  const s = ((await req('GET', '/v1/state', player)).json as StateResponse).state;
  await seed(player, { ...s, campaign: { ...s.campaign, cleared: 12 }, idle: { ...s.idle, lastClaimAt: Date.now() - 2 * HOUR } });
}

async function seed(player: string, state: PlayerState): Promise<void> {
  const sql = await server.getWorker().getDurableObjectStorage('PLAYER', { name: player });
  await sql.exec('UPDATE player_state SET json = ? WHERE id = 1', JSON.stringify(state));
  await server.getWorker().evictDurableObject('PLAYER', { name: player });
}

let cmdN = 0;
async function claimAd(player: string, adToken?: string): Promise<CmdResponse> {
  const st = (await req('GET', '/v1/state', player)).json as StateResponse;
  const body = { cmdId: `c-${++cmdN}`, cmd: { kind: 'claim_idle', ad: true }, baseHash: stateHash(st.state), ...(adToken ? { opts: { adToken } } : {}) };
  return (await req('POST', '/v1/cmd', player, body)).json as CmdResponse;
}

/** Phiên web gửi Origin của trang game (cùng origin với API như production), phiên native không gửi. */
async function session(player: string, platform: 'android' | 'web' = 'android', origin = platform === 'web' ? 'http://api.test' : undefined) {
  return req('POST', '/v1/ads/session', player, { placement: 'idle_double', platform }, origin);
}

async function ssv(query: string) {
  return server.fetch(`http://api.test/v1/ads/ssv?${query}`);
}

/** Phiên native đầy đủ: session, SSV đã ký, lấy token. */
async function nativeToken(player: string): Promise<AdTokenResponse> {
  const s = await session(player);
  expect(s.status).toBe(200);
  const nonce = (s.json as AdSessionResponse).nonce;
  expect((await ssv(await signer.sign(ssvQuery({ customData: nonce, userId: player })))).status).toBe(200);
  const t = await req('GET', `/v1/ads/token?nonce=${nonce}`, player);
  expect(t.status).toBe(200);
  return t.json as AdTokenResponse;
}

describe('quảng cáo thưởng qua server', () => {
  it('claim_idle { ad: true } chỉ nhân đôi khi có token hợp lệ, token dùng một lần', async () => {
    const p = 'ad-native-1';
    await ready(p);
    // Không token: TRUST_CLIENT_FLAGS tắt nên core từ chối.
    const none = await claimAd(p);
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.error).toContain('Chưa xem xong quảng cáo');

    const s = await session(p);
    expect(s.status).toBe(200);
    const sess = s.json as AdSessionResponse;
    expect(sess.remaining).toBe(2);
    // Trước khi SSV tới: 202.
    expect((await req('GET', `/v1/ads/token?nonce=${sess.nonce}`, p)).status).toBe(202);
    expect((await ssv(await signer.sign(ssvQuery({ customData: sess.nonce, userId: p, tx: 'tx-native-1' })))).status).toBe(200);
    const tok = (await req('GET', `/v1/ads/token?nonce=${sess.nonce}`, p)).json as AdTokenResponse;
    expect(tok.placement).toBe('idle_double');

    const r = await claimAd(p, tok.token);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.result.meta?.['mult']).toBe(2);

    // Dùng lại cùng token (lệnh mới) bị từ chối, kể cả sau khi DO dựng lại (ready ghi state rồi đẩy DO ra).
    await ready(p);
    const again = await claimAd(p, tok.token);
    expect(again.ok).toBe(false);
  });

  it('chữ ký SSV sai thì 403 và không cấp token; callback lặp transaction_id thì bỏ qua', async () => {
    const p = 'ad-native-2';
    await ready(p);
    const nonce = ((await session(p)).json as AdSessionResponse).nonce;
    const signed = await signer.sign(ssvQuery({ customData: nonce, userId: p, tx: 'tx-native-2' }));
    expect((await ssv(signed.replace(`user_id=${p}`, 'user_id=ke-gian'))).status).toBe(403);
    const fake = await createSigner(signer.keyId);
    expect((await ssv(await fake.sign(ssvQuery({ customData: nonce, userId: p })))).status).toBe(403);
    expect((await ssv('ad_network=1&user_id=x')).status).toBe(400);
    expect((await req('GET', `/v1/ads/token?nonce=${nonce}`, p)).status).toBe(202);
    // Lần bấm "Xác minh URL" trong AdMob: không custom_data, chữ ký đúng thì 200.
    expect((await ssv(await signer.sign(ssvQuery({}))))).toHaveProperty('status', 200);
    // SSV của người khác cho nonce này không ghi.
    expect((await ssv(await signer.sign(ssvQuery({ customData: nonce, userId: 'nguoi-khac' })))).status).toBe(200);
    expect((await req('GET', `/v1/ads/token?nonce=${nonce}`, p)).status).toBe(202);
    expect((await ssv(signed)).status).toBe(200);
    expect((await ssv(signed)).status).toBe(200);
    expect((await req('GET', `/v1/ads/token?nonce=${nonce}`, p)).status).toBe(200);
    // Người khác không xem được phiên này.
    expect((await req('GET', `/v1/ads/token?nonce=${nonce}`, 'nguoi-khac')).status).toBe(404);
  });

  it('token hết hạn, của người khác hoặc sai placement không nhân đôi', async () => {
    const p = 'ad-native-3';
    await ready(p);
    const nonceA = 'AAAAAAAAAAAAAAAAAAAAAA';
    const expired = await signAdToken(SECRET, p, nonceA, 'idle_double', Date.now() - 1000);
    expect((await claimAd(p, expired)).ok).toBe(false);
    await ready('ad-native-3b');
    const mine = await nativeToken('ad-native-3b');
    expect((await claimAd(p, mine.token)).ok).toBe(false);
    const parts = (await signAdToken(SECRET, p, 'BBBBBBBBBBBBBBBBBBBBBB', 'idle_double', Date.now() + 60_000)).split('.');
    expect((await claimAd(p, [parts[0], parts[1], 'quick_free', parts[3], parts[4]].join('.'))).ok).toBe(false);
    // Token hợp lệ vẫn qua sau mấy lần sai.
    const good = await signAdToken(SECRET, p, 'CCCCCCCCCCCCCCCCCCCCCC', 'idle_double', Date.now() + 60_000);
    const r = await claimAd(p, good);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.result.meta?.['mult']).toBe(2);
  });

  it('phiên quảng cáo: chưa mở, cách nhau quá gần, hết lượt core', async () => {
    const fresh = 'ad-fresh';
    expect((await session(fresh)).status).toBe(409);
    const p = 'ad-gap';
    await ready(p);
    await nativeToken(p);
    // Vừa được thưởng: phải chờ minGapSeconds.
    expect((await session(p)).status).toBe(429);
    expect((await req('POST', '/v1/ads/session', p, { placement: 'khong_co', platform: 'android' })).status).toBe(400);
    expect((await req('POST', '/v1/ads/session', p, { placement: 'idle_double', platform: 'pc' })).status).toBe(400);
  });

  it('web: /complete cấp token khi đủ giờ xem, giới hạn webPerDay, phiên native không tự báo được', async () => {
    const p = 'ad-web-1';
    await ready(p);
    // Bản cài (Origin capacitor, https://localhost) hay không có Origin thì không được xin phiên web.
    expect((await session(p, 'web', 'capacitor://localhost')).status).toBe(403);
    expect((await session(p, 'web', 'https://localhost')).status).toBe(403);
    expect((await req('POST', '/v1/ads/session', p, { placement: 'idle_double', platform: 'web' })).status).toBe(403);
    const s = (await session(p, 'web')).json as AdSessionResponse;
    // Báo xong ngay: chưa đủ webMinWatchSeconds.
    expect((await req('POST', '/v1/ads/complete', p, { nonce: s.nonce })).status).toBe(429);
    await (await db()).prepare('UPDATE ad_sessions SET created_at = created_at - 30000 WHERE nonce = ?').bind(s.nonce).run();
    const done = await req('POST', '/v1/ads/complete', p, { nonce: s.nonce });
    expect(done.status).toBe(200);
    const tok = done.json as AdTokenResponse;
    // Gọi lại trả cùng phần thưởng (mạng chập chờn), không cấp thêm lượt.
    const again = await req('POST', '/v1/ads/complete', p, { nonce: s.nonce });
    expect(again.json.token).toBe(tok.token);
    const r = await claimAd(p, tok.token);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.result.meta?.['mult']).toBe(2);
    expect((await claimAd(p, again.json.token)).ok).toBe(false);

    // Hết lượt web hôm nay: chèn sẵn webPerDay lượt đã thưởng từ lâu (không dính minGap).
    const q = 'ad-web-2';
    await ready(q);
    const d1 = await db();
    const day = (await d1.prepare('SELECT day FROM ad_sessions WHERE nonce = ?').bind(s.nonce).first<{ day: string }>())!.day;
    for (let i = 0; i < 5; i++) {
      await d1.prepare('INSERT INTO ad_sessions (nonce, player_id, placement, platform, day, created_at, expires_at, rewarded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(`web2-old-${i}-xxxxxxxxxxxx`, q, 'idle_double', 'web', day, 1, 2, 1).run();
    }
    expect((await session(q, 'web')).status).toBe(409);
    // Native vẫn được (giới hạn web không áp).
    const n = (await session(q)).json as AdSessionResponse;
    expect(n.nonce).toBeTruthy();
    expect((await req('POST', '/v1/ads/complete', q, { nonce: n.nonce })).status).toBe(400);
  });
});
