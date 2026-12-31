// Trong workerd thật (createTestHarness, worker weekly-worker.ts, đồng hồ giả): nạp beta cộng
// điểm Tích Nạp và nhận mốc bằng event_claim, hoàn tiền trừ lại điểm; PUT /v1/admin/live/weekly kiểm thân, ghi live:events, audit, GET /v1/live trả nguyên,
// reset giữ banners và off; đè Banner Tuần của tuần này thì gacha_pull banner tuan trên server ra đúng UR đè (PlayerActor đọc
// live:events qua live-cache rồi setLiveEvents).
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { stateHash } from '@nxt/core';
import type { CmdResponse, Command, LiveConfig, PlayerState, StateResponse } from '@nxt/core';
import { eventsData, gacha } from '@nxt/data';
import { TOKEN } from './admin-harness';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const NAME = 'nxt-weekly-test';
const MIN = 60_000;
/** Thứ Ba 10:00 giờ Việt Nam, tuần 2026-11-16 (tuần đầu của Banner Tuần và lớp cố định). */
const T1 = Date.parse('2026-11-17T10:00:00+07:00');
let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: NAME,
        main: './test/weekly-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: {
          ENV_NAME: 'dev', AUTH_SECRET: 'nxt-weekly-test-secret-0123456789abcdef', ADMIN_DEV_TOKEN: TOKEN, ADMIN_ORIGINS: 'http://localhost:5300',
          ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '', TRUST_CLIENT_FLAGS: '0', STRICT_BATTLE: '0'
        },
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

async function req(method: string, path: string, opts: { player?: string; admin?: boolean; body?: unknown } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (opts.player) headers['x-player'] = opts.player;
  if (opts.admin) headers['X-Admin-Token'] = TOKEN;
  const body = opts.body === undefined ? undefined : typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
  const res = await server.fetch(`http://api.test${path}`, { method, headers, body });
  const text = await res.text();
  let json: any = text;
  try { json = text ? JSON.parse(text) : null; } catch { /* giữ chữ */ }
  return { status: res.status, json };
}

const clock = async (at: number) => expect((await req('PUT', `/test/clock?at=${at}`)).status).toBe(200);
const setFlags = async (flags: Record<string, unknown>) => expect((await req('PUT', '/test/flags', { body: flags })).status).toBe(200);
const state = async (p: string) => ((await req('GET', '/v1/state', { player: p })).json as StateResponse).state;
const weekly = (body: unknown) => req('PUT', '/v1/admin/live/weekly', { admin: true, body });

let cmdN = 0;
async function cmd(p: string, c: Command): Promise<CmdResponse> {
  const s = await state(p);
  return (await req('POST', '/v1/cmd', { player: p, body: { cmdId: `w-${++cmdN}`, cmd: c, baseHash: stateHash(s) } })).json as CmdResponse;
}

/** Ghi đè state trong DO (đã qua 250 ải để mở Sự kiện, Chiêu Mộ, Banner Tuần ở ải 240) rồi đẩy DO ra để lần sau nạp lại. */
async function seed(p: string, edit: (s: PlayerState) => PlayerState): Promise<void> {
  const s = await state(p);
  const next = edit({ ...s, campaign: { ...s.campaign, cleared: Math.max(250, s.campaign.cleared) } });
  const sql = await server.getWorker().getDurableObjectStorage('PLAYER', { name: p });
  await sql.exec('UPDATE player_state SET json = ? WHERE id = 1', JSON.stringify(next));
  await server.getWorker().evictDurableObject('PLAYER', { name: p });
}

describe('Tích Nạp qua nạp beta', () => {
  it('mỗi gói cộng floor(giá / 100) điểm tich_nap, mốc nhận bằng event_claim', async () => {
    await clock(T1);
    await setFlags({ beta: true });
    const p = 'dev_tichnap_1';
    await seed(p, s => s);
    expect((await state(p)).events['tich_nap']?.points ?? 0).toBe(0);

    expect((await req('POST', '/v1/beta/purchase', { player: p, body: { product: 'kc_60' } })).status).toBe(200);
    const s1 = await state(p);
    expect(s1.events['tich_nap']).toMatchObject({ run: 'tich_nap@2026-11-16', points: 250, claimed: [] });

    const m = eventsData.events.find(e => e.id === 'tich_nap')!.points!.milestones;
    const c0 = await cmd(p, { kind: 'event_claim', event: 'tich_nap', index: 0 });
    expect(c0.ok).toBe(true);
    if (c0.ok) expect(c0.result.reward).toEqual(m[0]!.reward);
    const c1 = await cmd(p, { kind: 'event_claim', event: 'tich_nap', index: 1 });
    expect(c1.ok).toBe(false);

    const big = await req('POST', '/v1/beta/purchase', { player: p, body: { product: 'kc_300' } });
    expect(big.status).toBe(200);
    expect((await state(p)).events['tich_nap']).toMatchObject({ points: 250 + 990, claimed: [0] });
    expect((await cmd(p, { kind: 'event_claim', event: 'tich_nap', index: 1 })).ok).toBe(true);
    // Lệnh client tự gửi grant_product (không có TRUST_CLIENT_FLAGS) bị từ chối, không cộng gì.
    expect((await cmd(p, { kind: 'grant_product', product: 'kc_60' })).ok).toBe(false);
    expect((await state(p)).events['tich_nap']!.points).toBe(1240);

    // Hoàn tiền gói kc_300 trong tuần: trừ đúng 990 điểm của lần cấp đó, mốc đã nhận giữ; gọi lại không trừ thêm.
    const tx = encodeURIComponent(big.json.txId as string);
    const rf = await req('POST', `/v1/admin/purchases/${tx}/refund`, { admin: true, body: { reason: 'thử Tích Nạp' } });
    expect(rf.json).toMatchObject({ ok: true });
    expect((await state(p)).events['tich_nap']).toMatchObject({ points: 250, claimed: [0, 1] });
    expect((await req('POST', `/v1/admin/purchases/${tx}/refund`, { admin: true, body: { reason: 'thử Tích Nạp' } })).status).toBe(200);
    expect((await state(p)).events['tich_nap']!.points).toBe(250);
  });
});

describe('PUT /v1/admin/live/weekly', () => {
  it('kiểm thân: thứ Hai, trong 26 tuần, đúng bậc UR, SSR, sự kiện tuần có thật; cần quyền admin', async () => {
    await clock(T1);
    const ok = { ur: 'au_co', ssr: 'na_tra' };
    expect((await req('PUT', '/v1/admin/live/weekly', { body: { banners: { '2026-11-23': ok } } })).status).toBeGreaterThanOrEqual(401);
    expect((await weekly({ banners: { '2026-11-24': ok } })).status).toBe(400); // thứ Ba
    expect((await weekly({ banners: { '2026-11-09': ok } })).status).toBe(400); // tuần đã qua
    expect((await weekly({ banners: { '2027-05-17': ok } })).status).toBe(400); // tuần thứ 27
    expect((await weekly({ banners: { '2027-05-10': ok } })).status).toBe(200); // tuần thứ 26
    expect((await weekly({ banners: { '2026-11-23': { ur: 'ho_tam_nuong', ssr: 'na_tra' } } })).status).toBe(400);
    expect((await weekly({ banners: { '2026-11-23': { ur: 'au_co', ssr: 'dat_ky' } } })).status).toBe(400);
    expect((await weekly({ banners: { '2026-11-23': { ur: 'khong_co', ssr: 'na_tra' } } })).status).toBe(400);
    expect((await weekly({ off: { '2026-11-23': ['khong_co'] } })).status).toBe(400);
    expect((await weekly({ off: { '2026-11-23': ['ra_mat_na_tra'] } })).status).toBe(400); // sự kiện cố định, không phải sự kiện tuần
    expect((await weekly({})).status).toBe(400);
    expect((await weekly('[]')).status).toBe(400);
  });

  it('ghi live:events (giữ phần cũ), audit, GET /v1/live trả nguyên, null bỏ đè, reset giữ banners và off', async () => {
    await clock(T1);
    const r = await weekly({ banners: { '2026-11-23': { ur: 'au_co', ssr: 'na_tra' } }, off: { '2026-11-16': ['tich_tieu'] } });
    expect(r.status).toBe(200);
    const cfg = r.json as LiveConfig;
    expect(cfg.events?.banners).toEqual({ '2026-11-23': { ur: 'au_co', ssr: 'na_tra' }, '2027-05-10': { ur: 'au_co', ssr: 'na_tra' } });
    expect(cfg.events?.off).toEqual({ '2026-11-16': ['tich_tieu'] });
    expect(cfg.events?.week).toBe('2026-11-16');
    expect(cfg.events?.events.some(e => e.id === 'tich_tieu')).toBe(false);
    expect(cfg.events?.events.some(e => e.id === 'tich_nap')).toBe(true);

    const pub = (await req('GET', '/v1/live')).json as LiveConfig;
    expect(pub.events?.banners).toEqual(cfg.events?.banners);
    expect(pub.events?.off).toEqual(cfg.events?.off);

    const audit = (await req('GET', '/v1/admin/audit?action=live_weekly', { admin: true })).json as { rows?: any[] } | any[];
    const rows = Array.isArray(audit) ? audit : (audit.rows ?? (audit as any).audit ?? []);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].actor).toBe('dev');

    const r2 = await weekly({ banners: { '2027-05-10': null }, off: { '2026-11-16': [] } });
    expect((r2.json as LiveConfig).events?.banners).toEqual({ '2026-11-23': { ur: 'au_co', ssr: 'na_tra' } });
    expect((r2.json as LiveConfig).events?.off).toBeUndefined();

    await weekly({ off: { '2026-11-23': ['tich_quay', 'tich_quay'] } });
    const reset = (await req('POST', '/v1/admin/live/events/reset', { admin: true })).json as LiveConfig;
    expect(reset.events?.banners).toEqual({ '2026-11-23': { ur: 'au_co', ssr: 'na_tra' } });
    expect(reset.events?.off).toEqual({ '2026-11-23': ['tich_quay'] });
  });

  it('đè Banner Tuần tuần này: gacha_pull banner tuan trên server ra đúng UR đè', async () => {
    await clock(T1);
    const rot = gacha.weekly!.rotation[0]!;
    const over = gacha.weekly!.rotation.find(x => x.ur !== rot.ur)!;
    expect((await weekly({ banners: { '2026-11-16': { ur: over.ur, ssr: over.ssr } } })).status).toBe(200);
    const p = 'dev_weekly_pull';
    await seed(p, s => ({
      ...s,
      items: { ...s.items, phu_thienthu: 5 },
      gacha: { ...s.gacha, pity: { ...s.gacha.pity, tuan: { ssr: 0, sr: 0, ur: 89 } } }
    }));
    // live-cache của PlayerActor giữ bản cũ 60 giây; qua 10 phút thì đọc lại KV.
    await clock(T1 + 10 * MIN);
    const r = await cmd(p, { kind: 'gacha_pull', banner: 'tuan', count: 1 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.result.gacha?.[0]).toMatchObject({ heroId: over.ur, rarity: 'UR' });
    expect(over.ur).not.toBe(rot.ur);
  });
});
