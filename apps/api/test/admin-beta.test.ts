// Route admin Beta trong workerd thật: GET, PUT /v1/admin/beta ghi cờ live và giữ cờ khác, POST
// /v1/admin/beta/grant cấp Kim Cương bằng system_grant, admin_audit beta_set, beta_grant.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { AdminAuditRow, AdminBetaGrantResponse, AdminBetaView, AdminPlayerDetail, LiveConfig } from '@nxt/core';
import { onlineBeta } from '@nxt/data';
import { TOKEN, client } from './admin-harness';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const NAME = 'nxt-admin-beta-test';

let server: TestHarness;
let api: ReturnType<typeof client>;

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: NAME,
        main: './test/admin-beta-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', ADMIN_DEV_TOKEN: TOKEN, ADMIN_ORIGINS: 'http://localhost:5300', ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '' },
        durable_objects: { bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }] },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor'] }],
        d1_databases: [{ binding: 'DB', database_name: NAME, database_id: NAME, migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: `${NAME}-kv` }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
  api = client(server);
  await api.addUser('u_an', { name: 'An' });
  await api.addUser('u_binh', { name: 'Bình' });
}, 90_000);

afterAll(async () => { await server?.close(); });

const gemsOf = async (id: string) => ((await api.admin('GET', `/players/${id}`)).body as AdminPlayerDetail).state.items['kimcuong'] ?? 0;
const flags = async () => ((await api.call('GET', '/v1/live')).body as LiveConfig).flags;
const audit = async (action: string) => (await api.admin('GET', `/audit?action=${action}`)).body.rows as AdminAuditRow[];

describe('GET /v1/admin/beta', () => {
  it('chưa có cờ: tắt, Kim Cương khởi đầu theo data, đếm biên lai beta', async () => {
    await api.sql(`INSERT INTO purchases (tx_id, player_id, product, source, amount_vnd, at, status, created_at, updated_at)
      VALUES ('beta:1', 'u_an', 'kc_1', 'beta', 0, 1, 'granted', 1, 1), ('rc:1', 'u_an', 'kc_1', 'revenuecat', 1, 1, 'granted', 1, 1)`);
    const r = await api.admin('GET', '/beta');
    expect(r.status).toBe(200);
    const v = r.body as AdminBetaView;
    expect(v).toMatchObject({ enabled: false, startGems: onlineBeta.startGems, purchases: 1 });
    expect(v.welcomed === null || typeof v.welcomed === 'number').toBe(true);
  });

  it('welcomed đếm bảng beta_welcome khi có', async () => {
    await api.sql('CREATE TABLE IF NOT EXISTS beta_welcome (player_id TEXT PRIMARY KEY, gems INTEGER NOT NULL, at INTEGER NOT NULL)');
    const base = ((await api.admin('GET', '/beta')).body as AdminBetaView).welcomed ?? 0;
    await api.sql('INSERT INTO beta_welcome (player_id, gems, at) VALUES (?, ?, ?)', ['u_x', 10000, Date.now()]);
    expect(((await api.admin('GET', '/beta')).body as AdminBetaView).welcomed).toBe(base + 1);
  });
});

describe('PUT /v1/admin/beta', () => {
  it('ghi hai cờ, giữ cờ khác, ghi nhật ký beta_set', async () => {
    await api.call('PUT', '/test/kv?key=live:flags', JSON.stringify({ khac: 'giu', so: 3 }));
    const r = await api.admin('PUT', '/beta', { enabled: true, startGems: 5000 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ enabled: true, startGems: 5000 });
    expect(await flags()).toEqual({ khac: 'giu', so: 3, beta: true, beta_gems: 5000 });
    const off = await api.admin('PUT', '/beta', { enabled: false });
    expect(off.body).toMatchObject({ enabled: false, startGems: 5000 });
    expect(await flags()).toEqual({ khac: 'giu', so: 3, beta: false, beta_gems: 5000 });
    const rows = await audit('beta_set');
    expect(rows[0]).toMatchObject({ actor: 'dev', action: 'beta_set', target: 'beta' });
    expect(JSON.parse(rows[0]!.detail)).toMatchObject({ enabled: false, before: { enabled: true, startGems: 5000 } });
  });

  it('giá trị sai thì 400, cờ không đổi', async () => {
    const before = await flags();
    for (const body of [{}, { enabled: 'yes' }, { enabled: true, startGems: -1 }, { enabled: true, startGems: 1.5 },
      { enabled: true, startGems: onlineBeta.maxGrantGems + 1 }, { enabled: true, startGems: '100' }]) {
      expect((await api.admin('PUT', '/beta', body)).status).toBe(400);
    }
    expect((await api.admin('PUT', '/beta', 'khong phai json')).status).toBe(400);
    expect(await flags()).toEqual(before);
  });
});

describe('POST /v1/admin/beta/grant', () => {
  it('cấp đúng Kim Cương (kể cả khi beta tắt), id lạ vào failed, ghi beta_grant', async () => {
    const an = await gemsOf('u_an');
    const binh = await gemsOf('u_binh');
    const r = await api.admin('POST', '/beta/grant', { playerIds: ['u_an', 'u_binh', 'khong_co', 'u_an'], gems: 777, note: 'thử' });
    expect(r.status).toBe(200);
    const out = r.body as AdminBetaGrantResponse;
    expect(out.granted).toBe(2);
    expect(out.failed).toEqual([{ playerId: 'khong_co', error: 'Không có người chơi này' }]);
    expect(await gemsOf('u_an')).toBe(an + 777);
    expect(await gemsOf('u_binh')).toBe(binh + 777);
    // Lần cấp sau có grantId khác nên vẫn cộng.
    await api.admin('POST', '/beta/grant', { playerIds: ['u_an'], gems: 3 });
    expect(await gemsOf('u_an')).toBe(an + 780);
    const rows = await audit('beta_grant');
    expect(rows[0]).toMatchObject({ action: 'beta_grant', target: 'u_an' });
    const d = JSON.parse(rows[1]!.detail);
    expect(d).toMatchObject({ gems: 777, granted: 2, note: 'thử', playerIds: ['u_an', 'u_binh', 'khong_co'] });
    expect(d.grantId).toMatch(/^beta:admin:/);
  });

  it('thân sai thì 400', async () => {
    const tooMany = Array.from({ length: onlineBeta.maxGrantPlayers + 1 }, (_, i) => `u_${i}`);
    for (const body of [{ playerIds: [], gems: 1 }, { playerIds: 'u_an', gems: 1 }, { playerIds: ['u an'], gems: 1 },
      { playerIds: tooMany, gems: 1 }, { playerIds: ['u_an'], gems: 0 }, { playerIds: ['u_an'], gems: onlineBeta.maxGrantGems + 1 },
      { playerIds: ['u_an'], gems: 2.5 }]) {
      expect((await api.admin('POST', '/beta/grant', body)).status).toBe(400);
    }
  });

  it('không token thì 401', async () => {
    expect((await api.call('GET', '/v1/admin/beta')).status).toBe(401);
    expect((await api.call('POST', '/v1/admin/beta/grant', { playerIds: ['u_an'], gems: 1 })).status).toBe(401);
  });
});
