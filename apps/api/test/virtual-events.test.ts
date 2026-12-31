// Người ảo góp vào sự kiện (Mùa 2 con-lai, virtual/events.ts): lệnh admin event_boss_fight, event_points chạy thật trong workerd
// (createTestHarness) với PlayerActor, SeasonLeaderboard thật và D1 đủ migration. Sự kiện thử dựng trong virtual-events-worker.ts.
// Kiểm: người ảo đánh Boss Sự Kiện như người thật (trừ lượt ngày, cộng điểm, máu chung D1 cộng đúng tổng sát thương, fighters), hết
// lượt thì dừng và ghi chú; không ghi sự kiện thì đánh mọi Boss Sự Kiện đang chạy; cộng điểm sự kiện trừ máu chung theo điểm (như Gỡ
// Quảng Cáo) và lên Đua Top; người thật không nhận lệnh hệ thống virtual_event_points; sự kiện không chạy, thiếu tham số báo rõ.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { AdminVirtualActionBody, AdminVirtualActionResponse, PlayerState } from '@nxt/core';

let server: TestHarness;
let runs: { vboss: string; vpts: string; vboard: string };

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-virtual-events-test',
        main: './test/virtual-events-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', VIRTUAL_PLAYERS: '1' },
        durable_objects: {
          bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }, { name: 'BOARD', class_name: 'SeasonLeaderboard' }]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'SeasonLeaderboard'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-virtual-events-test', database_id: 'nxt-virtual-events-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-virtual-events-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
  runs = (await (await server.fetch('/test/runs')).json()) as typeof runs;
}, 60_000);

afterAll(async () => { await server?.close(); });

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await server.fetch(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  const out = (await res.json()) as T & { error?: string };
  if (res.status >= 500) throw new Error(`${path}: ${out.error}`);
  return out;
}

const state = async (name: string): Promise<PlayerState> => (await (await server.fetch(`/state?name=${name}`)).json()) as PlayerState;
const action = (body: AdminVirtualActionBody) => post<AdminVirtualActionResponse>('/action', body);
const db = <T>(sql: string, ...params: unknown[]) => post<T[]>('/db', { sql, params });
const bossRow = async (event: string, run: string) =>
  (await db<{ hp_max: number; hp_lost: number; fighters: number }>('SELECT hp_max, hp_lost, fighters FROM event_boss WHERE world_id = ?1 AND event_id = ?2 AND run = ?3', '', event, run))[0];

describe('người ảo góp vào sự kiện', () => {
  const ids = ['v_ev_1', 'v_ev_2'];

  beforeAll(async () => {
    await post('/seed', { players: ids.map((id, i) => ({ id, name: `Ảo Sự Kiện ${i + 1}` })), batch: 'ev', cleared: 120 });
    await post('/seed', { players: [{ id: 'real-ev', name: 'Người Thật' }], batch: 'ev', cleared: 120, virtual: false });
  }, 60_000);

  it('event_boss_fight: đánh như người thật, trừ lượt ngày, cộng điểm, máu chung D1 cộng đúng tổng sát thương', async () => {
    const r = await action({ action: 'event_boss_fight', target: { ids }, event: 'vboss', count: 2 });
    expect(r.failed).toEqual([]);
    expect(r.done).toBe(2);
    expect(r.notes.join(' ')).toMatch(/Đã đánh 4 lượt/);
    let dealt = 0;
    for (const id of ids) {
      const p = (await state(id)).events['vboss']!;
      expect(p.run).toBe(runs.vboss);
      expect(p.boss!.fights).toBe(2);
      // Điểm là phần trăm x pointsPerPct (đội mẫu yếu so với boss 50 triệu máu thì có thể 0), đúng bằng phần trăm cao nhất cộng dồn.
      expect(p.points).toBeGreaterThanOrEqual(p.boss!.best);
      const hit = (await db<{ damage: number; fights: number }>('SELECT damage, fights FROM event_boss_hits WHERE event_id = ?1 AND player_id = ?2', 'vboss', id))[0]!;
      expect(hit.fights).toBe(2);
      expect(hit.damage).toBeGreaterThan(0);
      dealt += hit.damage;
    }
    const row = await bossRow('vboss', runs.vboss);
    expect(row).toMatchObject({ hp_max: 50_000_000, hp_lost: dealt, fighters: 2 });
  }, 120_000);

  it('hết lượt ngày thì dừng, ghi chú, không tính lỗi; không ghi sự kiện thì đánh mọi Boss Sự Kiện đang chạy', async () => {
    const r = await action({ action: 'event_boss_fight', target: { ids: [ids[0]!] }, event: 'vboss', count: 5 });
    expect(r.failed).toEqual([]);
    expect(r.notes.join(' ')).toMatch(/vboss hết lượt sau 1 lượt/);
    expect((await state(ids[0]!)).events['vboss']!.boss!.fights).toBe(3);
    // Người thứ hai còn 1 lượt vboss; vpts (máu chung theo điểm) chưa đánh.
    const all = await action({ action: 'event_boss_fight', target: { ids: [ids[1]!] }, count: 1 });
    expect(all.failed).toEqual([]);
    const s = await state(ids[1]!);
    expect(s.events['vboss']!.boss!.fights).toBe(3);
    expect(s.events['vpts']!.boss!.fights).toBe(1);
  }, 120_000);

  it('event_points: cộng điểm vào lượt, máu chung theo điểm trừ đúng phần tăng, lên Đua Top', async () => {
    const before = (await bossRow('vpts', runs.vpts))?.hp_lost ?? 0;
    const pts0 = await Promise.all(ids.map(async id => (await state(id)).events['vpts']?.points ?? 0));
    const r = await action({ action: 'event_points', target: { ids }, event: 'vpts', points: 7 });
    expect(r).toMatchObject({ done: 2, failed: [] });
    for (const [i, id] of ids.entries()) expect((await state(id)).events['vpts']!.points).toBe(pts0[i]! + 7);
    expect((await bossRow('vpts', runs.vpts))!.hp_lost).toBe(Math.min(100, before + 14));

    const b = await action({ action: 'event_points', target: { ids }, event: 'vboard', points: 30 });
    expect(b).toMatchObject({ done: 2, failed: [] });
    const info = (await (await server.fetch(`/test/board?event=vboard&run=${encodeURIComponent(runs.vboard)}`)).json()) as { count: number };
    expect(info.count).toBe(2);
  }, 120_000);

  it('báo rõ: sự kiện không chạy, thiếu tham số, không phải người ảo; người thật không nhận lệnh hệ thống virtual_event_points', async () => {
    const off = await action({ action: 'event_points', target: { ids: [ids[0]!] }, event: 'khong_co', points: 5 });
    expect(off.done).toBe(0);
    expect(off.failed).toEqual([{ id: ids[0]!, error: 'Sự kiện khong_co không đang chạy' }]);
    expect((await action({ action: 'event_points', target: { ids: [ids[0]!] }, event: 'vpts' })).notes).toEqual(['Thiếu event hoặc points']);
    expect((await action({ action: 'event_boss_fight', target: { ids: ['real-ev'] }, event: 'vboss' })).failed).toEqual([{ id: 'real-ev', error: 'Không phải người ảo' }]);
    const sys = await post<{ ok: boolean; error?: string }>('/system', { id: 'real-ev', cmd: { kind: 'virtual_event_points', event: 'vpts', points: 5 } });
    expect(sys).toEqual({ ok: false, error: 'Chỉ người chơi ảo được cộng điểm sự kiện bằng lệnh này' });
  }, 60_000);
});
