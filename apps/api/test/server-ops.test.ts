// Khung việc nền ServerOpsActor (một việc mỗi lúc, lịch sử, runner stub kết thúc failed) và bia
// mộ DO: opsWipe xóa sạch, opsProbe đếm 0, dựng lại instance không ghi lại world_objects, bậc thang không dựng lại ghế bot.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { ServerOpsResponse } from '@nxt/core';

let server: TestHarness;

async function call(method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> {
  const res = await server.fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const text = await res.text();
  let parsed: unknown = text;
  try { parsed = JSON.parse(text); } catch { /* giữ chữ */ }
  return { status: res.status, body: parsed };
}
const sql = async (q: string, params: unknown[] = []) => (await call('POST', '/test/sql', { sql: q, params })).body.results as any[];
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-server-ops-test',
        main: './test/server-ops-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', TRUST_CLIENT_FLAGS: '1', ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '' },
        durable_objects: {
          bindings: [
            { name: 'SERVER_OPS', class_name: 'ServerOpsActor' }, { name: 'BOARD', class_name: 'SeasonLeaderboard' },
            { name: 'LADDER', class_name: 'ArenaLadder' }, { name: 'WORLD_CHAT', class_name: 'WorldChat' },
            { name: 'PLAYER', class_name: 'PlayerActor' }
          ]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['ServerOpsActor', 'SeasonLeaderboard', 'ArenaLadder', 'WorldChat', 'PlayerActor'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-server-ops-test', database_id: 'nxt-server-ops-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-server-ops-test-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 60_000);

afterAll(async () => { await server?.close(); });

describe('ServerOpsActor', () => {
  it('giao việc, việc thứ hai bị 409 khi việc đầu chưa xong, xong thì vào lịch sử', async () => {
    const a = await call('POST', '/test/start', { kind: 'check', serverId: 's9' });
    expect(a.body.ok).toBe(true);
    expect(a.body.job.phase).toBe('start');
    const b = await call('POST', '/test/start', { kind: 'wipe', serverId: 's9' });
    // Việc đầu có thể đã xong (runner stub kết thúc ngay ở lượt alarm đầu); chưa xong thì phải 409.
    if (!b.body.ok) expect(b.body.status).toBe(409);
    let list: ServerOpsResponse = (await call('GET', '/test/ops')).body;
    for (let i = 0; i < 40 && list.current; i++) {
      await wait(100);
      list = (await call('GET', '/test/ops')).body;
    }
    expect(list.current).toBeNull();
    expect(list.recent.length).toBeGreaterThanOrEqual(1);
    expect(list.recent.every(j => j.state === 'failed' && j.finishedAt > 0)).toBe(true);
  });
});

describe('bia mộ DO', () => {
  it('bảng xếp hạng cụm t1: có dữ liệu, xóa sạch thì dò ra 0, dựng lại không ghi lại world_objects', async () => {
    const name = 't1/tower:forever';
    await call('POST', `/test/board?name=${encodeURIComponent(name)}`, { playerId: 'p1', score: 10 });
    const before = (await call('GET', `/test/probe?ns=BOARD&name=${encodeURIComponent(name)}`)).body;
    expect(before.rows + before.keys).toBeGreaterThan(0);
    expect((await sql("SELECT COUNT(*) AS n FROM world_objects WHERE world_id = 't1'"))[0].n).toBe(1);
    await call('POST', `/test/wipe?ns=BOARD&name=${encodeURIComponent(name)}`);
    await sql("DELETE FROM world_objects WHERE world_id = 't1'");
    const after = (await call('GET', `/test/probe?ns=BOARD&name=${encodeURIComponent(name)}`)).body;
    expect(after).toMatchObject({ keys: 0, rows: 0, alarm: false });
    expect(after.wipedAt).toBeGreaterThan(0);
    expect((await sql("SELECT COUNT(*) AS n FROM world_objects WHERE world_id = 't1'"))[0].n).toBe(0);
  });

  it('bậc thang và phòng chat đã xóa không dựng lại ghế bot, dòng meta', async () => {
    for (const [ns, name] of [['LADDER', 't2/main'], ['WORLD_CHAT', 't2/room:1']] as const) {
      const before = (await call('GET', `/test/probe?ns=${ns}&name=${encodeURIComponent(name)}`)).body;
      expect(before.rows, ns).toBeGreaterThan(0);
      await call('POST', `/test/wipe?ns=${ns}&name=${encodeURIComponent(name)}`);
      const after = (await call('GET', `/test/probe?ns=${ns}&name=${encodeURIComponent(name)}`)).body;
      expect(after, ns).toMatchObject({ keys: 0, rows: 0, alarm: false });
    }
  });
});
