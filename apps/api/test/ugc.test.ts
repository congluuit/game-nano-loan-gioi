// Ra Đề phía server: migration 0031, routes/ugc.ts, hooks/ugc.ts, ugc/weekly.ts chạy thật trong workerd với PlayerActor thật.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { SIM_VERSION, simulateBattle } from '@nxt/sim';
import {
  battleInputFor, battleStats, defaultContent, SIM_OUTDATED_TEXT, UGC_TITLE, ugcHeroes, ugcSnapshot, ugcSolves
} from '@nxt/core';
import type { CmdResponse, Command, PlayerState, Slot, UgcDraft, UgcItem, UgcPage } from '@nxt/core';
import { ugcData } from '@nxt/data';

const DAY = 86_400_000;
const content = defaultContent();
const ALL = ugcHeroes(content, Date.now());
const basket = ALL.slice(0, 8);
const team = (ids: string[]): Slot[] => ids.map((heroId, i) => ({ heroId, cell: [0, 1, 2, 6, 7][i]! }));
const solution = team(basket.slice(0, 5));

/** Các đề khác nhau mà solution thắng, và một đề solution thua. */
const wins: UgcDraft[] = [];
let loses: UgcDraft | null = null;
for (let i = 8; i + 3 <= ALL.length && (wins.length < 12 || !loses); i++) {
  const d = { defense: ALL.slice(i, i + 3).map((heroId, k) => ({ heroId, cell: k })), basket, seed: 1000 + i };
  if (ugcSolves(ugcSnapshot(d, content), solution, content)) wins.push(d); else loses ??= d;
}

let server: TestHarness;
beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-ugc-test',
        main: './test/ugc-worker.ts',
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
        d1_databases: [{ binding: 'DB', database_name: 'nxt-ugc-test', database_id: 'nxt-ugc-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-ugc-kv' }]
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
const seed = (...ids: string[]) => call('/seed', { players: ids.map(id => ({ id, name: `Bạn ${id}`, cleared: 200 })) });
const get = <T>(me: string, path: string) => call<T>(`/u/ugc/${path}`, undefined, { 'X-Player': me });
const send = <T>(me: string, path: string, body: unknown = {}) => call<T>(`/u/ugc/${path}`, body, { 'X-Player': me });
const list = async (me: string, tab: string, page = 0) => (await get<UgcPage>(me, `list?tab=${tab}&page=${page}`)).body;
const row = async (id: string) => (await db<Record<string, number | string>>('SELECT * FROM ugc_puzzles WHERE id = ?1', id))[0];

const publish = (me: string, d: UgcDraft, over: object = {}) =>
  cmd(me, { kind: 'ugc_puzzle_post', title: ['a01', 'b01'], ...d, solution, sim: SIM_VERSION, ...over });
async function posted(me: string, d: UgcDraft): Promise<string> {
  const r = await publish(me, d);
  if (!r.ok) throw new Error(r.error);
  return r.result.meta!['ugcId'] as string;
}
async function fight(me: string, id: string, t: Slot[] = solution): Promise<CmdResponse> {
  const r = await cmd(me, { kind: 'start_battle', spec: { mode: 'ugc', key: id, args: { team: t } } });
  if (!r.ok) return r;
  const s = await state(me);
  const session = s.battle.session!;
  const log = simulateBattle(battleInputFor(s, session, content), content.sim);
  return cmd(me, { kind: 'submit_battle', battleId: session.id, inputs: [], summary: { winner: log.winner, duration: log.duration, ...battleStats(log) } });
}
const befriend = async (a: string, b: string) => {
  for (const [x, y] of [[a, b], [b, a]]) await db('INSERT INTO friends (player_id, friend_id, since) VALUES (?1, ?2, 1)', x, y);
};
/** Đề ghi thẳng D1 với số liệu dựng sẵn, cho bài thử Đề Tuyển. */
async function fake(id: string, owner: string, o: { players?: number; solves?: number; raters?: number; score?: number; at?: number } = {}) {
  await db(`INSERT INTO ugc_puzzles (id, owner_id, title_a, title_b, sim, sig, data, solution, checked, created_at, players, solves, raters, score)
    VALUES (?1, ?2, 'a02', 'b02', ?3, ?1, ?4, ?5, '', ?6, ?7, ?8, ?9, ?10)`,
    id, owner, SIM_VERSION, JSON.stringify(ugcSnapshot(wins[0]!, content)), JSON.stringify(solution), o.at ?? Date.now(),
    o.players ?? 20, o.solves ?? 4, o.raters ?? 6, o.score ?? 4);
}

describe('đăng, giải, chấm', () => {
  let id = '';
  it('tác giả đăng; bạn giải, chấm; đề hiện ở danh sách bạn bè', async () => {
    expect(wins.length).toBeGreaterThanOrEqual(6);
    await seed('tac', 'ban', 'la');
    await befriend('tac', 'ban');
    id = await posted('tac', wins[0]!);
    const page = await list('ban', 'friends');
    expect(page.items.map(i => i.id)).toEqual([id]);
    expect(page.items[0]).toMatchObject({ title: ['a01', 'b01'], owner: { id: 'tac', name: 'Bạn tac' }, own: false, solved: false, players: 0, basket });
    expect((await list('la', 'friends')).items).toEqual([]);
    expect((await list('la', 'new')).items).toHaveLength(1);

    expect((await send('ban', `${id}/rate`, { fun: 5, hard: 3 })).status).toBe(403);
    const before = (await state('ban')).items['kimcuong'] ?? 0;
    const r = await fight('ban', id);
    expect(r.ok && r.result.meta).toMatchObject({ ugcSolved: true, ugcFirst: true });
    expect(((await state('ban')).items['kimcuong'] ?? 0) - before).toBe(10);
    const rated = await send<UgcItem>('ban', `${id}/rate`, { fun: 5, hard: 3 });
    expect(rated.body).toMatchObject({ fun: 5, hard: 3, rated: true, solved: true, players: 1 });
    expect((await send('ban', `${id}/rate`, { fun: 1, hard: 1 })).status).toBe(409);
  });

  it('không lộ lời giải, số lời giải, tỷ lệ giải, seed', async () => {
    const raw = JSON.stringify([await list('la', 'new'), (await get('la', id)).body, (await get('tac', 'mine')).body]);
    expect(raw).not.toMatch(/solution|solves|seed|checked|raters/);
    const s = await cmd('la', { kind: 'start_battle', spec: { mode: 'ugc', key: id, args: { team: solution.slice().reverse() } } });
    expect(s.ok).toBe(true);
    expect(JSON.stringify(s)).not.toMatch(/solution|solves/);
  });

  it('giải lại nhiều lần chỉ tính một lượt, không thêm thưởng', async () => {
    const kc = (await state('ban')).items['kimcuong'];
    await fight('ban', id);
    await fight('ban', id);
    expect((await state('ban')).items['kimcuong']).toBe(kc);
    expect(await row(id)).toMatchObject({ solves: 1, players: 2 });
  });

  it('đề mình: không giải lấy thưởng, không chấm, không báo', async () => {
    const r = await fight('tac', id);
    expect(!r.ok && r.error).toContain('của bạn');
    expect((await send('tac', `${id}/rate`, { fun: 5, hard: 5 })).status).toBe(403);
    expect((await send('tac', `${id}/report`, { reason: 'copy' })).status).toBe(403);
  });

  it('server từ chối lời giải thua, đề trùng, đăng quá một đề một ngày, bản game cũ', async () => {
    const lose = await publish('la', loses!);
    expect(!lose.ok && lose.error).toContain('chưa thắng');
    const dup = await publish('la', wins[0]!);
    expect(!dup.ok && dup.error).toContain('y hệt');
    const old = await publish('la', wins[1]!, { sim: SIM_VERSION - 1 });
    expect(!old.ok && old.error).toBe(SIM_OUTDATED_TEXT);
    const twice = await publish('tac', wins[1]!);
    expect(!twice.ok && twice.error).toContain('mai đăng');
    expect((await db('SELECT id FROM ugc_puzzles')).length).toBe(1);
  });

  it('điểm sai, danh sách sai, trang sai bị từ chối', async () => {
    expect((await send('ban', `${id}/rate`, { fun: 6, hard: 1 })).status).toBe(400);
    expect((await get('ban', 'list?tab=la')).status).toBe(400);
    expect((await get('ban', `list?tab=new&page=${ugcData.maxPage}`)).status).toBe(400);
    expect((await get('ban', 'khong_co')).status).toBe(404);
  });

  it('gỡ đề: không ai giải được nữa, trả lại chỗ', async () => {
    await seed('go', 'giai');
    const p = await posted('go', wins[2]!);
    expect((await send('giai', `${p}/close`)).status).toBe(404);
    expect((await send('go', `${p}/close`)).status).toBe(200);
    const r = await fight('giai', p);
    expect(!r.ok && r.error).toContain('không còn mở');
    expect((await get<{ items: UgcItem[] }>('go', 'mine')).body.items).toEqual([]);
  });

  it('đủ 5 đề mở thì không đăng thêm', async () => {
    await seed('day');
    for (let i = 0; i < ugcData.maxOpen; i++) await fake(`full${i}`, 'day', { players: 0, solves: 0, raters: 0 });
    const r = await publish('day', wins[3]!);
    expect(!r.ok && r.error).toContain('đề mở');
    await db("DELETE FROM ugc_puzzles WHERE owner_id = 'day'");
  });
});

describe('chống gian lận', () => {
  it('cùng mạng với tác giả, hay cùng mạng với người đã thử, thì không được tính', async () => {
    await seed('chu', 'phu', 'x1', 'x2');
    const session = (user: string, ip: string) => db(`INSERT INTO "session" ("id", "expiresAt", "token", "createdAt", "updatedAt", "ipAddress", "userId")
      VALUES (?1, ?2, ?1, ?2, ?2, ?3, ?4)`, `s-${user}`, new Date(Date.now() + DAY).toISOString(), ip, user);
    for (const u of ['chu', 'phu', 'x1', 'x2']) {
      await db(`INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES (?1, ?1, ?2, 0, ?3, ?3)`, u, `${u}@test`, new Date().toISOString());
    }
    await session('chu', '1.1.1.1'); await session('phu', '1.1.1.1');
    await session('x1', '2.2.2.2'); await session('x2', '2.2.2.2');
    const id = await posted('chu', wins[4]!);
    for (const u of ['phu', 'x1', 'x2']) {
      expect((await fight(u, id)).ok).toBe(true);
      expect((await send(u, `${id}/rate`, { fun: 5, hard: 5 })).status).toBe(200);
    }
    expect(await db('SELECT player_id, counted FROM ugc_plays WHERE puzzle_id = ?1 ORDER BY player_id', id)).toEqual([
      { player_id: 'phu', counted: 0 }, { player_id: 'x1', counted: 1 }, { player_id: 'x2', counted: 0 }
    ]);
    expect(await row(id)).toMatchObject({ players: 1, solves: 1, raters: 1, fun_sum: 5 });
  });

  it('5 người khác nhau báo thì ẩn; chưa thử đề hay báo lần hai thì từ chối; admin mở lại', async () => {
    const people = ['r1', 'r2', 'r3', 'r4', 'r5'];
    await seed('bi', ...people);
    const id = await posted('bi', wins[5]!);
    expect((await send('r1', `${id}/report`, { reason: 'copy' })).status).toBe(403);
    for (const p of people) {
      expect((await row(id))!['state']).toBe('open');
      await fight(p, id);
      expect((await send(p, `${id}/report`, { reason: 'la' })).status).toBe(400);
      expect((await send(p, `${id}/report`, { reason: 'boring' })).status).toBe(200);
      if (p === 'r1') expect((await send(p, `${id}/report`, { reason: 'copy' })).status).toBe(409);
    }
    expect(await row(id)).toMatchObject({ state: 'hidden', reports: 5 });
    expect((await list('r1', 'new')).items.map(i => i.id)).not.toContain(id);
    expect((await fight('r1', id)).ok).toBe(false);

    type Admin = { hidden: { id: string; reasons: object; solution: Slot[] }[] };
    const a = await call<Admin>('/u/admin/ugc');
    expect(a.body.hidden).toMatchObject([{ id, reasons: { boring: 5 }, solution }]);
    const shown = await call<Admin>(`/u/admin/ugc/${id}`, { action: 'show' });
    expect(shown.body.hidden).toEqual([]);
    await seed('r6');
    await fight('r6', id);
    await send('r6', `${id}/report`, { reason: 'copy' });
    expect(await row(id)).toMatchObject({ state: 'open', reports: 1 });
    expect((await call(`/u/admin/ugc/${id}`, { action: 'show' })).status).toBe(409);
    expect((await call(`/u/admin/ugc/${id}`, { action: 'la' })).status).toBe(400);
    expect((await db('SELECT action FROM admin_audit WHERE target = ?1', id))).toEqual([{ action: 'ugc_show' }]);
  });
});

describe('bản game đổi', () => {
  it('đề từ bản sim cũ không hiện, không giải được, không chiếm chỗ', async () => {
    await seed('cu', 'nguoi');
    await fake('simcu', 'cu');
    await db('UPDATE ugc_puzzles SET sim = ?2 WHERE id = ?1', 'simcu', SIM_VERSION - 1);
    expect((await list('nguoi', 'new')).items.map(i => i.id)).not.toContain('simcu');
    expect((await fight('nguoi', 'simcu')).ok).toBe(false);
    expect((await get<{ items: UgcItem[] }>('cu', 'mine')).body.items[0]).toMatchObject({ id: 'simcu', state: 'old' });
  });

  it('số tướng đổi: lời giải mẫu còn thắng thì đề mở tiếp, không thì hết hạn', async () => {
    await fake('con', 'cu');
    await fake('het', 'cu');
    await db('UPDATE ugc_puzzles SET data = ?2 WHERE id = ?1', 'het', JSON.stringify(ugcSnapshot(loses!, content)));
    expect((await fight('nguoi', 'con')).ok).toBe(true);
    expect((await row('con'))!['checked']).not.toBe('');
    expect((await fight('nguoi', 'het')).ok).toBe(false);
    expect((await row('het'))!['state']).toBe('old');
    await db("DELETE FROM ugc_puzzles WHERE owner_id = 'cu'");
  });
});

describe('danh sách và Đề Tuyển', () => {
  const NOW = Date.now();
  it('phân trang 10 đề, Hay nhất xếp theo điểm', async () => {
    for (let i = 0; i < 12; i++) await fake(`pg${String(i).padStart(2, '0')}`, `o${i}`, { score: 1 + i / 10, players: 0, solves: 0, raters: 0, at: NOW + 1000 + i });
    const a = await list('ban', 'new');
    expect(a.items).toHaveLength(10);
    expect(a.more).toBe(true);
    const b = await list('ban', 'new', 1);
    expect(new Set([...a.items, ...b.items].map(i => i.id)).size).toBe(a.items.length + b.items.length);
    const hot = (await list('ban', 'hot')).items.map(i => i.id);
    expect(hot.indexOf('pg11')).toBeLessThan(hot.indexOf('pg10') < 0 ? 99 : hot.indexOf('pg10'));
    await db("DELETE FROM ugc_puzzles WHERE id LIKE 'pg%'");
  });

  it('chọn đúng điều kiện, chờ duyệt rồi công bố, thưởng tác giả đúng một lần', async () => {
    await seed('hay', 'kha', ...Array.from({ length: 9 }, (_, i) => `t${i}`));
    await fake('h1', 'hay', { score: 4.9 });
    await fake('h2', 'hay', { score: 4.8 });
    await fake('h3', 'hay', { score: 4.7 });
    await fake('de', 'kha', { score: 5, solves: 15 });
    await fake('kho', 'kha', { score: 5, solves: 0 });
    await fake('it_nguoi', 'kha', { score: 5, players: ugcData.weekly.minPlayers - 1 });
    await fake('it_cham', 'kha', { score: 5, raters: ugcData.weekly.minRaters - 1 });
    await fake('qua_cu', 'kha', { score: 5, at: NOW - (ugcData.weekly.maxAgeDays + 1) * DAY });
    for (let i = 0; i < 9; i++) await fake(`k${i}`, `t${i}`, { score: 4 - i / 10 });
    expect((await call<{ out: string }>('/weekly', { now: NOW })).body.out).toContain('chọn 10, công bố 0');
    const picks = () => db<{ puzzle_id: string; state: string; paid: number }>('SELECT puzzle_id, state, paid FROM ugc_picks ORDER BY rank');
    expect((await picks()).map(p => p.puzzle_id)).toEqual(['h1', 'h2', 'k0', 'k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7']);
    expect((await list('ban', 'pick')).items).toEqual([]);

    const dropped = await call<{ picks: { id: string; pick: { state: string } }[] }>('/u/admin/ugc/h2', { action: 'drop' });
    expect(dropped.body.picks.filter(p => p.pick.state === 'wait').map(p => p.id)).toContain('h3');
    expect((await call<{ out: string }>('/weekly', { now: NOW + 1000 })).body.out).toBe('chọn 0, công bố 0, trả thưởng 0');

    const out = (await call<{ out: string }>('/weekly', { now: NOW + DAY })).body.out;
    expect(out).toContain('công bố 10, trả thưởng 10');
    const shown = (await list('ban', 'pick')).items;
    expect(shown.map(i => i.id)).toEqual(['h1', 'k0', 'k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'h3']);
    expect(shown.every(i => i.picked)).toBe(true);
    const s = await state('hay');
    expect(s.quests.titles).toContain(UGC_TITLE);
    const mails = s.mail.inbox.filter(m => m.source === 'ugc');
    expect(mails).toHaveLength(2);
    expect(s.quests.titles.filter(t => t === UGC_TITLE)).toHaveLength(1);
    expect(mails[0]!.reward).toEqual(ugcData.weekly.reward);
    expect((await call<{ out: string }>('/weekly', { now: NOW + DAY + 1000 })).body.out).toContain('trả thưởng 0');
    expect((await state('kha')).quests.titles).not.toContain(UGC_TITLE);
  });
});

describe('xóa tài khoản, dọn', () => {
  it('gỡ đề, chấm, báo xấu của người đó và tính lại số ở đề người khác', async () => {
    const [p] = await db<{ id: string }>("SELECT id FROM ugc_puzzles WHERE owner_id = 'tac'");
    expect(await row(p!.id)).toMatchObject({ solves: 1, raters: 1 });
    await call('/wipe?name=ban', {});
    expect(await row(p!.id)).toMatchObject({ solves: 0, raters: 0, fun_sum: 0 });
    await call('/wipe?name=hay', {});
    expect(await db("SELECT id FROM ugc_puzzles WHERE owner_id = 'hay'")).toEqual([]);
    expect(await db("SELECT puzzle_id FROM ugc_picks WHERE owner_id = 'hay'")).toEqual([]);
    for (const t of ['ugc_plays', 'ugc_rates', 'ugc_sources']) expect(await db(`SELECT 1 AS x FROM ${t} WHERE player_id = 'ban'`)).toEqual([]);
  });

  it('cron xóa đề đã gỡ lâu và dòng mồ côi', async () => {
    await call('/purge', { now: Date.now() + 61 * DAY });
    expect(await db("SELECT id FROM ugc_puzzles WHERE state = 'closed'")).toEqual([]);
    expect(await db('SELECT 1 AS x FROM ugc_sources')).toEqual([]);
    expect(await db('SELECT 1 AS x FROM ugc_plays WHERE puzzle_id NOT IN (SELECT id FROM ugc_puzzles)')).toEqual([]);
  });
});
