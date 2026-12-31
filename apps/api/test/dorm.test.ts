// Thăm nhà bạn phía server: migration 0035, hooks/dorm.ts, routes/dorm.ts chạy thật trong workerd. Xem khu, tưới cùng lúc,
// gửi lại, sticker, chặn, cùng nguồn, người ảo, xếp hạng trong bang, xóa tài khoản, dọn dòng cũ.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { CmdResponse, Command, DormBoardInfo, DormRankRow, DormVisit, PlayerState } from '@nxt/core';
import { dormData, guildData, stickerData } from '@nxt/data';
import { DORM_KEEP_MS, DORM_RANK_SQL } from '../src/dorm/store';

const HALF = dormData.visit.waterMinutes * 60_000;
const free = guildData.stickers[0]!, paid = stickerData.stickers.find(x => !guildData.stickers.includes(x.id))!;
let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-dorm-test',
        main: './test/dorm-worker.ts',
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
        d1_databases: [{ binding: 'DB', database_name: 'nxt-dorm-test', database_id: 'nxt-dorm-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-dorm-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 60_000);

afterAll(async () => { await server?.close(); });

async function call<T>(path: string, body?: unknown, me = ''): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await server.fetch(path, {
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }), headers: { 'content-type': 'application/json', 'X-Player': me }
  });
  const out = (await res.json()) as T & { error?: string };
  if (res.status >= 500) throw new Error(`${path}: ${out.error}`);
  return { status: res.status, body: out };
}
const db = async <T>(sql: string, ...params: unknown[]) => (await call<T[]>('/db', { sql, params })).body as T[];
const state = async (name: string) => (await call<PlayerState>(`/state?name=${name}`)).body as PlayerState;
const cmd = async (name: string, c: Command) => (await call<CmdResponse>(`/cmd?name=${name}`, { cmd: c })).body as CmdResponse;
const patch = (name: string, p: Partial<PlayerState>) => call(`/patch?name=${name}`, { patch: p });
const must = (r: CmdResponse) => { if (!r.ok) throw new Error(r.error); return r.result; };
const why = (r: CmdResponse) => (r.ok ? '' : r.error);
const visit = (me: string, id: string) => call<DormVisit>(`/d/dorm/visit/${id}`, undefined, me);
const seen = async (me: string, id: string) => {
  const r = await visit(me, id);
  if (r.status !== 200 || !r.body.open) throw new Error(`${r.status} ${r.body.error ?? 'chưa mở'}`);
  return r.body;
};
const hearts = async (name: string) => (await state(name)).items['tim'] ?? 0;
const seed = (...ids: string[]) => call('/seed', { players: ids.map(id => ({ id, name: `Bạn ${id}`, cleared: 200 })) });
const friends = async (a: string, b: string) => {
  for (const [p, q] of [[a, b], [b, a]]) await db('INSERT OR IGNORE INTO friends (player_id, friend_id, since) VALUES (?1, ?2, 1)', p, q);
};
const work = async (name: string) => must(await cmd(name, { kind: 'dorm_assign', station: 'vuon', heroes: [Object.keys((await state(name)).heroes)[0]!], hours: 8 }));
const water = (me: string, friend: string) => cmd(me, { kind: 'dorm_water', friend });
const stick = (me: string, friend: string, sticker = free) => cmd(me, { kind: 'dorm_stick', friend, sticker });

describe('xem khu của người khác', () => {
  it('bạn bè xem được, chỉ có phần để vẽ; người lạ, chặn nhau hai chiều, chính mình, id lạ thì 404', async () => {
    await seed('an', 'binh', 'la');
    await friends('an', 'binh');
    await patch('binh', { items: { ...(await state('binh')).items, vang: 987_654 } });
    await work('binh');
    const v = await seen('an', 'binh');
    expect(v).toMatchObject({ id: 'binh', name: 'Bạn binh', friend: true, left: 10, waterWhy: '', stuck: false, board: [] });
    expect(v.card.busy).toEqual(['vuon']);
    expect(v.card.crew.length).toBeLessThanOrEqual(dormData.crew);
    expect(JSON.stringify(v)).not.toMatch(/987654|"(items|end|pct|hours|heroes|code|power)"/);
    for (const id of ['la', 'an', 'khong_co']) expect((await visit('an', id)).status).toBe(404);
    for (const [p, q] of [['an', 'binh'], ['binh', 'an']] as const) {
      await db('INSERT INTO friend_blocks (player_id, blocked_id, at) VALUES (?1, ?2, 1)', p, q);
      expect((await visit('an', 'binh')).status).toBe(404);
      expect((await visit('binh', 'an')).status).toBe(404);
      expect(why(await water('an', 'binh'))).toContain('bạn bè');
      expect(why(await stick('an', 'binh'))).toContain('bạn bè');
      await db('DELETE FROM friend_blocks');
    }
    expect((await state('binh')).dorm!.guests).toBeUndefined();
  });

  it('chủ chưa mở khu thì báo chưa mở; khách chưa mở thì 403', async () => {
    await call('/seed', { players: [{ id: 'moi', name: 'Mới', cleared: 32 }] });
    await friends('an', 'moi');
    expect((await visit('an', 'moi')).body).toMatchObject({ open: false, name: 'Mới' });
    expect((await visit('moi', 'an')).status).toBe(403);
    expect(why(await water('an', 'moi'))).toContain('chưa mở');
  });

  it('bạn là người ảo: xem được khu, tưới thì báo không có ca, không lỗi', async () => {
    await call('/seed', { players: [{ id: 'v_ao1', name: 'Ảo Một', cleared: 200, virtual: true }] });
    await friends('an', 'v_ao1');
    const v = await seen('an', 'v_ao1');
    expect(v.card.crew.length).toBeGreaterThan(0);
    expect(v.waterWhy).toContain('không có ca');
    expect(why(await water('an', 'v_ao1'))).toContain('không có ca');
    must(await stick('an', 'v_ao1'));
  });
});

describe('tưới cây hộ', () => {
  it('ca của bạn về sớm 30 phút, mình nhận 1 Tim, một ngày một lần; gửi lại sau khi rớt mạng không rút đôi', async () => {
    const [t0, end] = [await hearts('an'), (await state('binh')).dorm!.jobs[0]!.end];
    expect(must(await water('an', 'binh')).meta).toMatchObject({ station: 'vuon', tim: 1 });
    expect((await state('binh')).dorm!.jobs[0]!.end).toBe(end - HALF);
    expect(await hearts('an') - t0).toBe(1);
    expect(why(await water('an', 'binh'))).toContain('rồi');
    expect((await seen('an', 'binh')).waterWhy).toContain('rồi');
    // Chủ khu đã nhận nhưng khách chưa kịp ghi: gửi lại thì khách được ghi, chủ khu không bị rút thêm.
    const s = await state('an');
    await patch('an', { dorm: { ...s.dorm!, visit: { ...s.dorm!.visit!, water: [] } } });
    must(await water('an', 'binh'));
    expect((await state('binh')).dorm!.jobs[0]!.end).toBe(end - HALF);
  });

  it('nhiều người tưới cùng lúc: mỗi lượt đều tính, đủ lượt của khu thì người sau không mất lượt', async () => {
    const guests = Array.from({ length: dormData.visit.waterPerDorm + 2 }, (_, i) => `k${i}`);
    await seed('dong', ...guests);
    for (const g of guests) await friends('dong', g);
    await work('dong');
    const end = (await state('dong')).dorm!.jobs[0]!.end;
    const got = await Promise.all(guests.map(g => water(g, 'dong')));
    expect(got.filter(r => r.ok)).toHaveLength(dormData.visit.waterPerDorm);
    const s = await state('dong');
    expect(s.dorm!.jobs[0]!.end).toBe(end - dormData.visit.waterPerDorm * HALF);
    expect(new Set(s.dorm!.guests!.water).size).toBe(dormData.visit.waterPerDorm);
    for (const [i, r] of got.entries()) {
      expect((await state(guests[i]!)).dorm?.visit?.water ?? []).toEqual(r.ok ? ['dong'] : []);
      if (!r.ok) expect(r.error).toContain('đủ rồi');
    }
  });

  it('hai người tưới cho nhau cùng lúc thì cả hai đều được', async () => {
    await seed('u', 'v');
    await friends('u', 'v');
    await work('u');
    await work('v');
    const ends = await Promise.all(['u', 'v'].map(async n => (await state(n)).dorm!.jobs[0]!.end));
    (await Promise.all([water('u', 'v'), water('v', 'u')])).forEach(must);
    expect(await Promise.all(['u', 'v'].map(async n => (await state(n)).dorm!.jobs[0]!.end))).toEqual(ends.map(e => e - HALF));
  });

  it('bạn không có ca chạy, không phải bạn, cùng tài khoản thì không tốn lượt', async () => {
    await seed('ranh', 'p1', 'p2');
    await friends('an', 'ranh');
    await friends('p1', 'p2');
    for (const id of ['p1', 'p2']) {
      await db('INSERT OR REPLACE INTO roles (role_id, user_id, server_id, world_id, created_at) VALUES (?1, ?2, ?3, ?4, 1)', id, 'mot-nguoi', `s-${id}`, '');
    }
    await work('p2');
    expect(why(await water('an', 'ranh'))).toContain('không có ca');
    expect(why(await water('an', 'dong'))).toContain('bạn bè');
    expect(why(await water('p1', 'p2'))).toContain('cùng máy');
    expect((await state('an')).dorm!.visit!.water).toEqual(['binh']);
    expect((await state('p2')).dorm!.guests).toBeUndefined();
  });

  it('khách không tự gửi được lệnh của chủ khu', async () => {
    expect((await cmd('binh', { kind: 'dorm_watered', by: 'x' })).ok).toBe(false);
    expect((await cmd('binh', { kind: 'dorm_stuck', by: 'x', sticker: free })).ok).toBe(false);
  });
});

describe('bảng tin', () => {
  it('chỉ dán sticker mình có; chủ khu thấy tên, khách khác chỉ thấy sticker; chủ gỡ được', async () => {
    await friends('la', 'binh');
    expect(why(await stick('an', 'binh', paid.id))).toContain('chưa có sticker');
    must(await stick('an', 'binh'));
    expect(why(await stick('an', 'binh'))).toContain('rồi');
    const mine = (await call<DormBoardInfo>('/d/dorm/board', undefined, 'binh')).body;
    expect(mine).toMatchObject({ notes: [{ id: 'an', name: 'Bạn an', s: free }], watered: ['Bạn an'] });
    const other = await seen('la', 'binh');
    expect(other.board).toEqual([{ s: free, at: mine.notes[0]!.at }]);
    expect((await seen('an', 'binh')).board[0]).toMatchObject({ mine: true });
    expect(JSON.stringify(other)).not.toContain('Bạn an');
    // Chặn sau khi dán thì sticker không hiện nữa.
    await db('INSERT INTO friend_blocks (player_id, blocked_id, at) VALUES (?1, ?2, 1)', 'binh', 'an');
    expect((await call<DormBoardInfo>('/d/dorm/board', undefined, 'binh')).body).toEqual({ notes: [], watered: [] });
    await db('DELETE FROM friend_blocks');
    must(await cmd('binh', { kind: 'dorm_unstick', by: 'an', at: mine.notes[0]!.at }));
    expect((await state('binh')).dorm!.board).toEqual([]);
    expect((await stick('an', 'binh')).ok).toBe(false);
  });
});

describe('xếp hạng Tiện Nghi trong bang', () => {
  const sofa = dormData.decor.items.filter(x => x.zone === 'san').slice(0, 2);
  const put = async (name: string, n: number) => {
    const s = await state(name);
    await patch(name, { items: { ...s.items, ...Object.fromEntries(sofa.map(x => [x.item, 1])) } });
    for (let i = 0; i < n; i++) must(await cmd(name, { kind: 'dorm_place', slot: `s${i + 1}`, item: sofa[i]!.item }));
  };
  const rank = async (me: string) => (await call<{ items: DormRankRow[] | null }>('/d/dorm/rank', undefined, me)).body.items;

  it('điểm do server chép khi đồ bày đổi, xếp theo điểm, đủ người trong bang; ngoài bang thì null', async () => {
    await seed('g1', 'g2', 'g3', 'g4');
    for (const id of ['g1', 'g2', 'g3', 'g4']) await db('INSERT INTO guild_players (player_id, guild_id, joined_at) VALUES (?1, ?2, 1)', id, id === 'g4' ? 'khac' : 'bang');
    await put('g1', 1);
    await put('g2', 2);
    await put('g4', 2);
    expect((await rank('g3'))!.map(r => [r.id, r.points])).toEqual([['g2', sofa[0]!.points + sofa[1]!.points], ['g1', sofa[0]!.points], ['g3', 0]]);
    must(await cmd('g2', { kind: 'dorm_place', slot: 's1', item: '' }));
    must(await cmd('g2', { kind: 'dorm_place', slot: 's2', item: '' }));
    expect((await rank('g3'))![0]!.id).toBe('g1');
    expect((await rank('g3'))!.filter(r => r.mine).map(r => r.id)).toEqual(['g3']);
    expect(await rank('an')).toBeNull();
  });

  it('cùng bang thì xem được khu, không tưới, không dán được; khác bang thì 404', async () => {
    expect(await seen('g3', 'g1')).toMatchObject({ friend: false, name: 'Bạn g1' });
    expect(why(await water('g3', 'g1'))).toContain('bạn bè');
    expect(why(await stick('g3', 'g1'))).toContain('bạn bè');
    expect((await visit('g3', 'g4')).status).toBe(404);
  });

  it('điểm không đổi thì không ghi lại D1', async () => {
    await db("UPDATE dorm_points SET points = 1 WHERE player_id = 'g1'");
    await work('g1');
    expect(await db("SELECT points FROM dorm_points WHERE player_id = 'g1'")).toEqual([{ points: 1 }]);
  });

  it('truy vấn đi theo chỉ mục, không quét bảng', async () => {
    const plan = (await db<{ detail: string }>(`EXPLAIN QUERY PLAN ${DORM_RANK_SQL}`, 'g1', 'bang')).map(p => p.detail);
    expect(plan.join(' | ')).toContain('guild_players_guild');
    expect(plan.filter(x => /^SCAN (?!CONSTANT)/.test(x))).toEqual([]);
  });

  it('xóa tài khoản gỡ điểm và sticker không còn hiện; người lâu không chơi bị dọn', async () => {
    await friends('g1', 'g2');
    must(await stick('g2', 'g1'));
    await call('/wipe?name=g2', {});
    expect(await db("SELECT player_id FROM dorm_points WHERE player_id = 'g2'")).toEqual([]);
    expect((await call<DormBoardInfo>('/d/dorm/board', undefined, 'g1')).body.notes).toEqual([]);
    expect((await call<{ n: number }>('/dorm-purge', { now: Date.now() })).body.n).toBe(0);
    expect((await call<{ n: number }>('/dorm-purge', { now: Date.now() + DORM_KEEP_MS + 60_000 })).body.n).toBe(2);
  });
});
