// Chợ Phiên phía server: migration 0034, hooks/market.ts, routes/market.ts chạy thật trong workerd. Hai tài khoản giành và đòi
// lại của nhau, tranh một kiện, hàng xóm, chặn, cùng nguồn, trông hộ, xóa tài khoản, dọn sạp cũ.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { battleInputFor, battleStats, defaultContent, marketAutoPicks, marketDefense, marketKey, marketView } from '@nxt/core';
import type { CmdResponse, Command, MarketNeighbor, PlayerState } from '@nxt/core';
import { marketData, marketSplit } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';

const content = defaultContent();
const COIN = marketData.coin;
const DAY = 86_400_000;
let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-market-test',
        main: './test/market-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', VIRTUAL_PLAYERS: '1' },
        durable_objects: {
          bindings: [
            { name: 'PLAYER', class_name: 'PlayerActor' },
            { name: 'GUILD', class_name: 'GuildActor' },
            { name: 'WORLD_BOSS', class_name: 'WorldBoss' },
            { name: 'BOARD', class_name: 'SeasonLeaderboard' },
            { name: 'LADDER', class_name: 'ArenaLadder' }
          ]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'GuildActor', 'WorldBoss', 'SeasonLeaderboard', 'ArenaLadder'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-market-test', database_id: 'nxt-market-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-market-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 60_000);

afterAll(async () => { await server?.close(); });

async function call<T>(path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await server.fetch(path, {
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }), headers: { 'content-type': 'application/json', ...headers }
  });
  const out = (await res.json()) as T & { error?: string };
  if (res.status >= 500) throw new Error(`${path}: ${out.error}`);
  return { status: res.status, body: out };
}
const db = async <T>(sql: string, ...params: unknown[]) => (await call<T[]>('/db', { sql, params })).body as T[];
const state = async (name: string) => (await call<PlayerState>(`/state?name=${name}`)).body as PlayerState;
const cmd = async (name: string, c: Command) => (await call<CmdResponse>(`/cmd?name=${name}`, { cmd: c })).body as CmdResponse;
const patch = (name: string, p: Partial<PlayerState>) => call(`/patch?name=${name}`, { patch: p });
const street = async (me: string) => (await call<{ items: MarketNeighbor[] }>('/m/market/street', undefined, { 'X-Player': me })).body.items;
const coins = async (name: string) => (await state(name)).items[COIN] ?? 0;
const opts = () => ({ now: Date.now(), content });

/** Nhân vật đủ ải, có nhiều tướng ở cấp cho trước. */
async function player(id: string, level = 60): Promise<void> {
  await call('/seed', { players: [{ id, name: `Bạn ${id}`, cleared: 200 }] });
  const s = await state(id);
  const some = Object.values(s.heroes)[0]!;
  const heroes = Object.fromEntries(content.heroOrder.slice(0, 14).map(h => [h, { ...some, level }]));
  const ids = Object.keys(heroes);
  await patch(id, { heroes, formation: ids.slice(0, 5).map((heroId, i) => ({ heroId, cell: [1, 0, 2, 7, 6][i]! })) } as unknown as Partial<PlayerState>);
}
async function open(id: string): Promise<CmdResponse> {
  return cmd(id, { kind: 'market_assign', picks: marketAutoPicks(await state(id), opts()) });
}
/** Đổi kiện của sạp thành bậc 5, còn đủ giờ đi đường, rồi chép lại sang D1. */
async function load(id: string, tier = 5): Promise<{ s: string; i: number }> {
  const m = (await state(id)).market!;
  await patch(id, { market: { ...m, crates: m.crates.map(c => ({ ...c, t: tier, st: 'go' as const, end: Date.now() + 40 * 60_000 })) } });
  await resync(id);
  return { s: m.crates[0]!.s, i: m.crates[0]!.i };
}
async function resync(id: string): Promise<void> {
  must(await cmd(id, { kind: 'market_set_defense', team: marketDefense(await state(id), content) }));
}
async function start(me: string, target: string, at: { s: string; i: number }, debt?: string): Promise<CmdResponse> {
  return cmd(me, { kind: 'start_battle', spec: { mode: 'market', key: marketKey(target, at.s, at.i), args: { team: marketDefense(await state(me), content), ...(debt ? { target: debt } : {}) } } });
}
async function submit(me: string): Promise<CmdResponse> {
  const s = await state(me);
  const session = s.battle.session!;
  const log = simulateBattle(battleInputFor(s, session, content), content.sim);
  return cmd(me, { kind: 'submit_battle', battleId: session.id, inputs: [], summary: { winner: log.winner, duration: log.duration, ...battleStats(log) } });
}
const must = (r: CmdResponse) => { if (!r.ok) throw new Error(r.error); return r.result; };

describe('hai tài khoản giành và đòi lại', () => {
  it('a giành kiện của b, b mất phần, vào Sổ Nợ; b đòi lại không tốn lượt, một lần', async () => {
    await player('a', 90);
    await player('b', 30);
    must(await open('a'));
    must(await open('b'));
    const crate = await load('b');
    const seen = await street('a');
    expect(seen.map(n => n.id)).toContain('b');
    expect(JSON.stringify(seen)).not.toMatch(/"(gear|stats|atk)"/);

    const [a0, b0] = [await coins('a'), await coins('b')];
    must(await start('a', 'b', crate));
    expect(must(await submit('a')).meta).toMatchObject({ marketWon: true, marketTaken: true });
    expect(await coins('a') - a0).toBe(marketSplit(5).taken);
    expect(await coins('b') - b0).toBe(marketSplit(5).kept);
    const v = marketView(await state('b'), opts());
    expect(v.slots[crate.i]!.status).toBe('lost');
    expect(v.debts).toMatchObject([{ by: 'a', name: 'Bạn a' }]);
    expect(v.shield).toBeGreaterThan(Date.now() + 119 * 60_000);
    const again = await start('a', 'b', { s: crate.s, i: crate.i === 0 ? 1 : 0 });
    expect(again.ok).toBe(false);

    // b lên cấp rồi đi đòi.
    const s = await state('b');
    await patch('b', { heroes: Object.fromEntries(Object.entries(s.heroes).map(([k, h]) => [k, { ...h, level: 200 }])) });
    const mine = await load('a');
    const debt = v.debts[0]!.id;
    const b1 = await coins('b');
    must(await start('b', 'a', mine, debt));
    expect(must(await submit('b')).meta).toMatchObject({ marketTaken: true });
    expect(await coins('b') - b1).toBe(marketSplit(5).taken);
    const after = marketView(await state('b'), opts());
    expect(after.raidsLeft).toBe(marketData.raid.perDay);
    expect(after.debts).toMatchObject([{ used: true, paid: true }]);
    expect(marketView(await state('a'), opts()).debts).toEqual([]);
    expect((await start('b', 'a', mine, debt)).ok).toBe(false);
  });

  it('khai thắng một trận thua thì chủ sạp không mất gì', async () => {
    await player('yeu', 1);
    await player('manh', 200);
    must(await open('manh'));
    const crate = await load('manh');
    must(await start('yeu', 'manh', crate));
    const session = (await state('yeu')).battle.session!;
    await cmd('yeu', { kind: 'submit_battle', battleId: session.id, inputs: [], summary: { winner: 0, duration: 10 } } as Command);
    expect(await coins('yeu')).toBe(0);
    expect((await state('manh')).market!.lost).toBe(0);
    expect((await state('manh')).market!.crates.every(c => c.st === 'go')).toBe(true);
  });
});

describe('tranh một kiện', () => {
  it('hai người cùng thắng cùng lúc thì chỉ một người lấy được, người kia được trả lượt', async () => {
    for (const id of ['x', 'y']) await player(id, 200);
    await player('chu', 5);
    must(await open('chu'));
    const crate = await load('chu');
    for (const id of ['x', 'y']) must(await start(id, 'chu', crate));
    const got = (await Promise.all(['x', 'y'].map(submit))).map(must);
    expect(got.filter(r => r.meta!['marketTaken']).length).toBe(1);
    expect(got.every(r => r.meta!['marketWon'])).toBe(true);
    expect([await coins('x'), await coins('y')].sort((p, q) => p - q)).toEqual([0, marketSplit(5).taken]);
    expect((await state('chu')).market!).toMatchObject({ lost: 1 });
    const left = await Promise.all(['x', 'y'].map(async id => marketView(await state(id), opts()).raidsLeft));
    expect(left.sort()).toEqual([marketData.raid.perDay - 1, marketData.raid.perDay]);
  });

  it('kiện vừa tới nơi: hoặc chủ nhận đủ, hoặc người giành lấy, tổng không vượt một kiện', async () => {
    await player('z', 200);
    await player('chu2', 5);
    must(await open('chu2'));
    const crate = await load('chu2');
    must(await start('z', 'chu2', crate));
    const m = (await state('chu2')).market!;
    await patch('chu2', { market: { ...m, crates: m.crates.filter(c => c.i === crate.i).map(c => ({ ...c, end: Date.now() + 5 })) } });
    await Promise.all([submit('z'), cmd('chu2', { kind: 'market_collect' })]);
    await cmd('chu2', { kind: 'market_collect' });
    const full = marketData.tiers[4]!.coins;
    const [z, chu] = [await coins('z'), await coins('chu2')];
    expect(z + chu).toBe(full);
    expect([0, marketSplit(5).taken]).toContain(z);
  });
});

describe('hàng xóm, trông hộ, dọn dẹp', () => {
  it('chưa mở khóa thì không xem được dãy sạp', async () => {
    await call('/seed', { players: [{ id: 'moi', name: 'Mới', cleared: 20 }] });
    expect((await call('/m/market/street', undefined, { 'X-Player': 'moi' })).status).toBe(403);
  });

  it('tối đa 8 người lạ gần lực chiến, bỏ người chặn hai chiều và cùng nguồn; bạn bè đứng trước', async () => {
    await player('nha', 60);
    must(await open('nha'));
    for (let i = 0; i < 12; i++) await player(`h${i}`, 55 + i);
    await Promise.all(Array.from({ length: 12 }, (_, i) => open(`h${i}`)));
    await db('INSERT INTO friend_blocks (player_id, blocked_id, at) VALUES (?1, ?2, 1)', 'nha', 'h0');
    await db('INSERT INTO friend_blocks (player_id, blocked_id, at) VALUES (?1, ?2, 1)', 'h1', 'nha');
    for (const [p, q] of [['nha', 'h2'], ['h2', 'nha']]) await db('INSERT INTO friends (player_id, friend_id, since) VALUES (?1, ?2, 1)', p, q);
    const list = await street('nha');
    expect(list[0]).toMatchObject({ id: 'h2', friend: true });
    expect(list.filter(n => !n.friend)).toHaveLength(marketData.neighbors);
    for (const id of ['h0', 'h1', 'nha']) expect(list.map(n => n.id)).not.toContain(id);
    expect(await street('nha')).toEqual(list);
  });

  it('hai nhân vật cùng tài khoản không thấy và không giành được sạp của nhau', async () => {
    for (const id of ['p1', 'p2']) {
      await player(id, 60);
      await db('INSERT OR REPLACE INTO roles (role_id, user_id, server_id, world_id, created_at) VALUES (?1, ?2, ?3, ?4, 1)', id, 'mot-nguoi', `s-${id}`, '');
      must(await open(id));
    }
    expect((await street('p1')).map(n => n.id)).not.toContain('p2');
    const r = await start('p1', 'p2', await load('p2'));
    expect(r.ok ? '' : r.error).toContain('cùng máy');
  });

  it('chặn nhau thì không mở được trận giành', async () => {
    const crate = await load('h0');
    const r = await start('nha', 'h0', crate);
    expect(r.ok ? '' : r.error).toContain('Không tìm thấy sạp');
  });

  it('trông hộ bạn bè: sạp được che 30 phút, người trông nhận 1 Tim, mỗi phiên một lần', async () => {
    const heart = marketData.guard.reward[0]!;
    const h0 = (await state('nha')).items[heart.item] ?? 0;
    expect((await cmd('nha', { kind: 'market_guard', friend: 'h5' })).ok).toBe(false);
    must(await cmd('nha', { kind: 'market_guard', friend: 'h2' }));
    expect(((await state('nha')).items[heart.item] ?? 0) - h0).toBe(heart.qty);
    expect(marketView(await state('h2'), opts()).watch).toMatchObject({ name: 'Bạn nha' });
    const crate = await load('h2');
    const r = await start('h4', 'h2', crate);
    expect(r.ok ? '' : r.error).toContain('để yên');
    expect((await cmd('nha', { kind: 'market_guard', friend: 'h2' })).ok).toBe(false);
  });

  it('xóa tài khoản gỡ dòng; người lâu không ra chợ bị dọn', async () => {
    await call('/wipe?name=h4', {});
    expect(await db("SELECT player_id FROM market_stalls WHERE player_id = 'h4'")).toEqual([]);
    expect((await call<{ n: number }>('/market-purge', { now: Date.now() })).body.n).toBe(0);
    expect((await call<{ n: number }>('/market-purge', { now: Date.now() + 5 * DAY })).body.n).toBeGreaterThan(5);
    expect(await db('SELECT player_id FROM market_stalls')).toEqual([]);
  });

  it('truy vấn hàng xóm đi theo chỉ mục', async () => {
    const plan = await db<{ detail: string }>(`EXPLAIN QUERY PLAN SELECT player_id FROM market_stalls m
      WHERE m.world_id = '' AND m.session = '2026-12-25.1' AND m.power >= 10 ORDER BY m.power LIMIT 16`);
    expect(plan.map(p => p.detail).join(' ')).toContain('market_stalls_near');
    expect(plan.map(p => p.detail).join(' ')).not.toContain('TEMP B-TREE');
  });
});
