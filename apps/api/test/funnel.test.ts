// Phễu trong workerd thật (funnels): PlayerActor ghi ngày hoạt động và bước tutorial vào D1 (qua waitUntil), route
// admin đọc lại FTUE, giữ chân theo cohort, lọc nhóm thử nghiệm; phễu Analytics Engine trả 503 khi chưa cấu hình.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { FtueFunnel, FunnelIndexResponse, RetentionFunnel } from '@nxt/core';
import { TOKEN, client } from './admin-harness';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DAY_MS = 86_400_000;
const dayAgo = (n: number) => new Date(Date.now() - n * DAY_MS).toISOString().slice(0, 10);

let server: TestHarness;
let api: ReturnType<typeof client>;

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: 'nxt-funnel-test',
        main: './test/funnel-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', ADMIN_DEV_TOKEN: TOKEN, ADMIN_ORIGINS: 'http://localhost:5300', ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '', TRUST_CLIENT_FLAGS: '1' },
        durable_objects: { bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }] },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-funnel-test', database_id: 'nxt-funnel-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-funnel-test-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
  api = client(server);
}, 90_000);

afterAll(async () => { await server?.close(); });

/** Ghi D1 chạy nền sau phản hồi: chờ tới khi điều kiện đúng. */
async function until<T>(read: () => Promise<T>, ok: (v: T) => boolean): Promise<T> {
  let v = await read();
  for (let i = 0; i < 50 && !ok(v); i++) {
    await new Promise(r => setTimeout(r, 100));
    v = await read();
  }
  return v;
}

const step = (player: string, s: string | null, done?: boolean) =>
  api.cmd(player, { kind: 'set_tutorial_step', step: s, ...(done === undefined ? {} : { done }) });

describe('ghi từ PlayerActor', () => {
  it('mở state ghi người chơi và ngày hoạt động một lần', async () => {
    expect((await api.state('f1')).status).toBe(200);
    expect((await api.state('f1')).status).toBe(200);
    const rows = await until(() => api.sql("SELECT * FROM funnel_days WHERE player_id = 'f1'"), r => r.length > 0);
    // Dòng phễu kèm máy chủ của nhân vật (không có dòng roles là alpha).
    expect(rows).toEqual([{ player_id: 'f1', day: dayAgo(0), server_id: 'alpha' }]);
    const p = await api.sql("SELECT created_day, last_day FROM funnel_players WHERE player_id = 'f1'");
    expect(p).toEqual([{ created_day: dayAgo(0), last_day: dayAgo(0) }]);
  });

  it('set_tutorial_step ghi bước lần đầu, done ghi bước done, lặp không thêm dòng', async () => {
    for (const s of ['ad_open', 'pin_demo', 'pin_play']) expect((await step('f1', s)).body.ok).toBe(true);
    expect((await step('f1', 'pin_play')).body.ok).toBe(true);
    expect((await step('f1', 'b_intro')).body.ok).toBe(true);
    expect((await step('f1', null, true)).body.ok).toBe(true);
    expect((await step('f2', 'ad_open')).body.ok).toBe(true);
    expect((await api.state('f3')).status).toBe(200);
    const rows = await until(
      () => api.sql('SELECT player_id, step FROM funnel_ftue ORDER BY player_id, at, step'),
      r => r.length >= 6
    );
    expect(rows.filter(r => r.player_id === 'f1').map(r => r.step).sort()).toEqual(['ad_open', 'b_intro', 'done', 'pin_demo', 'pin_play']);
    expect(rows.filter(r => r.player_id === 'f2').map(r => r.step)).toEqual(['ad_open']);
  });
});

describe('route admin', () => {
  it('cần token admin; id lạ 404; variant sai 400', async () => {
    expect((await api.call('GET', '/v1/admin/funnels/ftue')).status).toBe(401);
    expect((await api.admin('GET', '/funnels/khong_co')).status).toBe(404);
    expect((await api.admin('GET', '/funnels/ftue?variant=x')).status).toBe(400);
    expect((await api.admin('GET', "/funnels/ftue?variant=tutorial%3Db'%20OR%201")).status).toBe(400);
  });

  it('FTUE đếm người mới và người tới mỗi bước theo thứ tự tutorial, bước lạ sau, done cuối', async () => {
    const f = (await until(
      () => api.admin('GET', '/funnels/ftue?days=1'),
      r => (r.body as FtueFunnel).steps?.find(s => s.step === 'done')?.players === 1
    )).body as FtueFunnel;
    expect(f).toMatchObject({ id: 'ftue', days: 1, variant: null, source: 'd1', newPlayers: 3 });
    const by = Object.fromEntries(f.steps.map(s => [s.step, s]));
    // reveal tới idle_claim không ai tới nhưng sau đó còn b_intro, done: coi như bị bỏ qua, không hiện.
    expect(f.steps.map(s => s.step)).toEqual(['ad_open', 'pin_demo', 'pin_play', 'b_intro', 'done']);
    expect(by.ad_open).toMatchObject({ players: 2, pctOfStart: 66.7, dropFromPrev: 33.3 });
    expect(by.pin_demo).toMatchObject({ players: 1, pctOfStart: 33.3, dropFromPrev: 50 });
    expect(by.done).toMatchObject({ players: 1, dropFromPrev: 0 });
    expect(by.ad_open!.avgMinutes).toBeGreaterThanOrEqual(0);
  });

  it('lọc nhóm thử nghiệm qua funnel_exps, danh sách nhóm ở GET /funnels', async () => {
    const w = await api.call('POST', '/test/variants', { playerId: 'f1', variants: { tutorial: 'b', first_topup_price: 'bad value' } });
    expect(w.body).toEqual({ written: 1 });
    await api.call('POST', '/test/variants', { playerId: 'f2', variants: { tutorial: 'control' } });
    await api.call('POST', '/test/variants', { playerId: 'f2', variants: { tutorial: 'control' } });
    const idx = (await api.admin('GET', '/funnels')).body as FunnelIndexResponse;
    expect(idx).toEqual({ ids: ['ftue', 'retention', 'session', 'watch_full'], variants: ['tutorial=b', 'tutorial=control'] });
    const b = (await api.admin('GET', '/funnels/ftue?days=1&variant=exp:tutorial=b')).body as FtueFunnel;
    expect(b.variant).toBe('tutorial=b');
    expect(b.newPlayers).toBe(1);
    expect(b.steps.find(s => s.step === 'pin_play')!.players).toBe(1);
    const c = (await api.admin('GET', '/funnels/ftue?days=1&variant=tutorial%3Dcontrol')).body as FtueFunnel;
    expect(c.newPlayers).toBe(1);
    expect(c.steps.find(s => s.step === 'pin_demo')!.players).toBe(0);
  });

  it('giữ chân D1, D3, D7 theo ngày tạo tài khoản; ngày chưa tới là null; trung bình chỉ tính cohort đã đủ ngày', async () => {
    const add = async (id: string, ago: number, back: number[]) => {
      const created = dayAgo(ago);
      await api.sql('INSERT INTO funnel_players (player_id, created_day, created_at, last_day) VALUES (?, ?, ?, ?)',
        [id, created, Date.parse(`${created}T03:00:00Z`), created]);
      for (const d of [0, ...back]) await api.sql('INSERT INTO funnel_days (player_id, day) VALUES (?, ?)', [id, dayAgo(ago - d)]);
    };
    await add('r1', 8, [1, 3, 7]);
    await add('r2', 8, [1]);
    await add('r3', 8, [7]);
    await add('r4', 8, []);
    await add('r5', 2, [1]);
    await add('r6', 2, []);
    await add('old', 20, [1]);
    const r = (await api.admin('GET', '/funnels/retention?days=14')).body as RetentionFunnel;
    expect(r).toMatchObject({ id: 'retention', source: 'd1', offsets: [1, 3, 7] });
    expect(r.cohorts.map(c => c.day)).toEqual([dayAgo(8), dayAgo(2), dayAgo(0)]);
    expect(r.cohorts[0]).toEqual({ day: dayAgo(8), size: 4, retained: [50, 25, 50] });
    expect(r.cohorts[1]).toEqual({ day: dayAgo(2), size: 2, retained: [50, null, null] });
    expect(r.cohorts[2]).toEqual({ day: dayAgo(0), size: 3, retained: [null, null, null] });
    expect(r.average).toEqual([50, 25, 50]);
    expect(r.averageBase).toEqual([6, 4, 4]);
  });

  it('phễu Analytics Engine trả 503 khi chưa cấu hình SQL API', async () => {
    const s = await api.admin('GET', '/funnels/session');
    expect(s.status).toBe(503);
    expect(String(s.body.error)).toContain('CF_ANALYTICS_TOKEN');
    expect((await api.admin('GET', '/funnels/watch_full?variant=tutorial=b')).status).toBe(503);
  });
});
