// Bạn bè và mượn tướng phía server: D1 0018_friends.sql, routes/friends.ts, hook objects/hooks/friends.ts,
// người ảo virtual/friends.ts, chạy thật trong workerd (createTestHarness) với PlayerActor thật.
// Kiểm: thẻ và mã người chơi (hook ghi khi đổi, không ghi lại khi không đổi, last_seen thưa), tìm theo mã và tên, mời, nhận, mời
// chéo thành bạn, từ chối, gỡ, giới hạn 30 hai phía, chặn (gỡ bạn, không tìm thấy, không mời), lời mời hết hạn, gợi ý cùng tầm ải
// online, đội phòng thủ cho Giao Hữu, danh sách tướng mượn (bạn trước, người lạ sau), prepare mượn tướng (bạn, người lạ đã hiện,
// người không còn là bạn trả null), giao Tim gọi đúng người nhận, chủ tướng nhận Tim khi được mượn, xóa tài khoản gỡ hai chiều,
// người ảo mời người thật, tự nhận lời mời, xóa lô sạch dòng bạn bè. Phần cần reducer thật (lệnh friend_* của core) tự bỏ qua khi
// reducer còn trả "chưa làm".
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { freshState } from '@nxt/core';
import type { BorrowedUnit, CmdResponse, Command, PlayerState, ServerExt } from '@nxt/core';
import { content, formations, friendsData, petData } from '@nxt/data';
import type { BorrowOffer, FriendCard, FriendsList } from '@nxt/data';
import { activeFormations } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { CODE_ABC, normCode } from '../src/friends/card';
import { heartCalls } from '../src/objects/hooks/friends';
import { defenseJson, defenseOfRow, petOfRow } from '../src/friends/store';
import type { CardRow } from '../src/friends/store';

let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-friends-test',
        main: './test/friends-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', VIRTUAL_PLAYERS: '1', STRICT_BATTLE: '1' },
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
        d1_databases: [{ binding: 'DB', database_name: 'nxt-friends-test', database_id: 'nxt-friends-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-friends-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 60_000);

afterAll(async () => { await server?.close(); });

// Tiện ích

async function post<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await server.fetch(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });
  const out = (await res.json()) as T & { error?: string };
  if (res.status >= 500) throw new Error(`${path}: ${out.error}`);
  return out;
}

/** Route bạn bè: trả { status, body }. */
async function api<T>(who: string, method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await server.fetch(`/route${path}`, {
    method, headers: { 'X-Player': who, 'content-type': 'application/json' }, ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const out = (await res.json()) as T & { error?: string };
  if (res.status >= 500) throw new Error(`${path}: ${out.error}`);
  return { status: res.status, body: out };
}

const list = async (who: string) => (await api<FriendsList>(who, 'GET', '/friends')).body;
const request = (who: string, to: string) => api<FriendsList>(who, 'POST', '/friends/request', { to });
const accept = (who: string, from: string) => api<FriendsList>(who, 'POST', '/friends/accept', { from });
const search = async (who: string, q: string) => (await api<FriendCard[]>(who, 'GET', `/friends/search?q=${encodeURIComponent(q)}`)).body;
const suggest = async (who: string) => (await api<FriendCard[]>(who, 'GET', '/friends/suggest')).body;
const helpers = async (who: string) => (await api<BorrowOffer[]>(who, 'GET', '/friends/helpers')).body;
const db = <T>(sql: string, ...params: unknown[]) => post<T[]>('/db', { sql, params });
const state = async (name: string): Promise<PlayerState> => (await (await server.fetch(`/state?name=${name}`)).json()) as PlayerState;
const prepare = (name: string, cmd: Command) => post<Partial<ServerExt> | null>(`/prepare?name=${name}`, { cmd });
const syslog = async (name: string) => (await (await server.fetch(`/syslog?name=${name}`)).json()) as Command[];
const cmd = (name: string, c: Command) => post<CmdResponse>(`/cmd?name=${name}`, { cmd: c });

const HERO = Object.keys(freshState(0).heroes).sort()[0]!;
const HERO2 = Object.keys(freshState(0).heroes).sort()[1]!;
const PET_ID = petData.order[0]!;

interface Seed { id: string; name: string; cleared: number; helpers?: string[]; virtual?: boolean; batch?: string }
const seed = (players: Seed[]) => post('/seed', { players });

const codeOf = async (id: string) => (await db<{ code: string }>('SELECT code FROM player_card WHERE player_id = ?1', id))[0]?.code ?? '';
const friendsOf = async (id: string) => (await db<{ friend_id: string }>('SELECT friend_id FROM friends WHERE player_id = ?1 ORDER BY friend_id', id)).map(r => r.friend_id);

/** Reducer friend_* của core đã có chưa. */
async function reducerReady(): Promise<boolean> {
  const res = await cmd('probe', { kind: 'friend_heart_claim' });
  return res.ok || !/chưa làm/.test(res.error);
}

// Thuần

describe('Cột defense của thẻ', () => {
  const row = (defense: string) => ({ defense } as CardRow);
  const team = [{ heroId: HERO, cell: 0 }] as UnitInput[];
  const pet = { petId: PET_ID, level: 3, star: 1 };
  it('đọc cả mảng cũ và dạng { team, pet }; pet hỏng thì bỏ; JSON hỏng thì rỗng', () => {
    expect(defenseOfRow(row(JSON.stringify(team)))).toEqual(team);
    expect(petOfRow(row(JSON.stringify(team)))).toBeUndefined();
    expect(defenseOfRow(row(JSON.stringify({ team, pet })))).toEqual(team);
    expect(petOfRow(row(JSON.stringify({ team, pet })))).toEqual(pet);
    expect(petOfRow(row(JSON.stringify({ team, pet: { petId: 'la', level: 1, star: 1 } })))).toBeUndefined();
    expect(defenseOfRow(row('{hỏng'))).toEqual([]);
    expect(petOfRow(row('{hỏng'))).toBeUndefined();
    expect(defenseJson({ defense: team })).toBe(JSON.stringify(team));
    expect(defenseJson({ defense: team, pet })).toBe(JSON.stringify({ team, pet }));
  });
});

describe('mã người chơi, heartCalls', () => {
  it('normCode nhận mã gõ thường, có khoảng trắng hay gạch; bỏ ký tự dễ nhầm', () => {
    expect(CODE_ABC).not.toMatch(/[01OI]/);
    expect(normCode('ab cd-ef23')).toBe('ABCDEF23');
    expect(normCode('ABCDEF2O')).toBeNull();
    expect(normCode('ABC')).toBeNull();
  });

  it('heartCalls: gửi Tim báo người nhận (gift), mở trận mượn báo chủ tướng (borrow); bạn giả, chính mình, phiên cũ thì không', () => {
    const s = freshState(1000);
    const after = { ...s, profile: { ...s.profile, name: 'An' } };
    expect(heartCalls({ kind: 'friend_heart_send', to: 'b' }, s, after, 'a', 5)).toEqual([
      { to: 'b', cmd: { kind: 'friend_heart_in', from: 'a', name: 'An', at: 5, heartKind: 'gift' } }
    ]);
    expect(heartCalls({ kind: 'friend_heart_send', to: 'mock:1' }, s, after, 'a', 5)).toEqual([]);
    const borrowed: BorrowedUnit = { ownerId: 'o', heroId: HERO, cell: 1, ownerName: 'O', unit: { heroId: HERO, cell: 1, level: 1 } as UnitInput };
    const sess = { id: 'b1', spec: { mode: 'campaign' as const, stage: 2 }, borrowed, seed: 1, at: 77, expiresAt: 99 };
    const withSess = { ...after, battle: { ...after.battle, session: sess } };
    const start: Command = { kind: 'start_battle', spec: { mode: 'campaign', stage: 2, borrow: { ownerId: 'o', heroId: HERO, cell: 1 } } };
    expect(heartCalls(start, s, withSess, 'a', 5)).toEqual([{ to: 'o', cmd: { kind: 'friend_heart_in', from: 'a', name: 'An', at: 77, heartKind: 'borrow' } }]);
    expect(heartCalls(start, withSess, withSess, 'a', 5)).toEqual([]);
    // Đánh lại lượt mượn đã trừ hôm nay (borrowed.again): không tặng thêm Tim cho chủ tướng.
    expect(heartCalls(start, s, { ...withSess, battle: { ...withSess.battle, session: { ...sess, borrowed: { ...borrowed, again: true } } } }, 'a', 5)).toEqual([]);
    expect(heartCalls(start, s, { ...withSess, battle: { ...withSess.battle, session: { ...sess, borrowed: { ...borrowed, ownerId: 'a' } } } }, 'a', 5)).toEqual([]);
  });
});

// Thẻ, tìm

describe('thẻ người chơi và tìm', () => {
  it('hook ghi thẻ cho người đã mở Bạn bè: mã 8 ký tự, tên bỏ dấu, tướng trợ giúp kèm UnitInput; người chưa mở thì không', async () => {
    await seed([
      { id: 'c1', name: 'Lưu Bị Fan', cleared: 80, helpers: [HERO] },
      { id: 'c2', name: 'Tào Tháo', cleared: 85 },
      { id: 'c3', name: 'Lưu Bang', cleared: 10 }
    ]);
    const rows = await db<{ player_id: string; code: string; name_key: string; helpers: string; stage: number }>(
      "SELECT player_id, code, name_key, helpers, stage FROM player_card WHERE player_id IN ('c1','c2','c3') ORDER BY player_id");
    expect(rows.map(r => r.player_id)).toEqual(['c1', 'c2']);
    expect(rows[0]!.code).toMatch(new RegExp(`^[${CODE_ABC}]{8}$`));
    expect(rows[0]!.code).not.toBe(rows[1]!.code);
    expect(rows[0]!.name_key).toBe('luu bi fan');
    const h = JSON.parse(rows[0]!.helpers) as Array<{ heroId: string; power: number; unit: UnitInput }>;
    expect(h).toHaveLength(1);
    expect(h[0]!.heroId).toBe(HERO);
    expect(h[0]!.power).toBeGreaterThan(0);
    expect(h[0]!.unit.heroId).toBe(HERO);
  });

  it('không đổi thì không ghi lại; đổi tên thì ghi; last_seen chỉ ghi lại sau vài phút', async () => {
    const before = (await db<{ updated_at: number; last_seen: number }>("SELECT updated_at, last_seen FROM player_card WHERE player_id = 'c1'"))[0]!;
    await post('/publish?name=c1', { cmd: { kind: 'daily_reset' } });
    const same = (await db<{ updated_at: number; last_seen: number }>("SELECT updated_at, last_seen FROM player_card WHERE player_id = 'c1'"))[0]!;
    expect(same).toEqual(before);
    const s = await state('c1');
    await post('/publish?name=c1', { cmd: { kind: 'set_profile' }, after: { ...s, profile: { ...s.profile, name: 'Lưu Bị Fan Cứng' } } });
    const row = (await db<{ name: string; updated_at: number }>("SELECT name, updated_at FROM player_card WHERE player_id = 'c1'"))[0]!;
    expect(row.name).toBe('Lưu Bị Fan Cứng');
    await post('/publish?name=c1', { cmd: { kind: 'daily_reset' } });
  });

  it('GET /friends cấp mã cho người chưa có thẻ; tìm theo mã (gõ thường), theo tên tiền tố bỏ dấu; không thấy chính mình', async () => {
    const me = await list('c3');
    expect(me.me.code).toMatch(new RegExp(`^[${CODE_ABC}]{8}$`));
    expect(me.friends).toEqual([]);
    const c2 = await codeOf('c2');
    expect((await search('c3', c2.toLowerCase())).map(c => c.playerId)).toEqual(['c2']);
    const byName = await search('c3', 'luu');
    expect(byName.map(c => c.playerId)).toContain('c1');
    expect(byName.map(c => c.playerId)).not.toContain('c3');
    expect((await search('c3', 'tào th')).map(c => c.playerId)).toEqual(['c2']);
    expect(await search('c3', '')).toEqual([]);
    const card = (await search('c3', 'Lưu Bị'))[0]!;
    expect(card.helpers[0]).toMatchObject({ heroId: HERO });
    expect('unit' in card.helpers[0]!).toBe(false);
  });
});

// Mời, nhận, chặn

describe('lời mời, bạn, chặn', () => {
  it('mời theo mã, nhận lời; mời người đang mời mình thì thành bạn luôn; từ chối, gỡ bạn', async () => {
    await seed(['f1', 'f2', 'f3', 'f4'].map((id, i) => ({ id, name: `Bạn ${id}`, cleared: 60 + i })));
    const r1 = await request('f1', await codeOf('f2'));
    expect(r1.status).toBe(200);
    expect(r1.body.outgoing.map(c => c.playerId)).toEqual(['f2']);
    const l2 = await list('f2');
    expect(l2.incoming.map(c => c.playerId)).toEqual(['f1']);
    const a = await accept('f2', 'f1');
    expect(a.body.friends.map(c => c.playerId)).toEqual(['f1']);
    expect(a.body.friends[0]!.sentToday).toBe(false);
    expect(await friendsOf('f1')).toEqual(['f2']);
    expect((await list('f1')).outgoing).toEqual([]);

    // Mời chéo: f3 mời f4, f4 mời lại f3 thì thành bạn ngay.
    await request('f3', 'f4');
    const cross = await request('f4', 'f3');
    expect(cross.body.friends.map(c => c.playerId)).toEqual(['f3']);
    expect(await db('SELECT * FROM friend_invites WHERE player_id IN (?1, ?2)', 'f3', 'f4')).toEqual([]);

    // Từ chối.
    await request('f1', 'f3');
    const d = await api<FriendsList>('f3', 'POST', '/friends/decline', { from: 'f1' });
    expect(d.body.incoming).toEqual([]);
    expect((await accept('f3', 'f1')).status).toBe(404);

    // Gỡ bạn hai chiều.
    const rm = await api<FriendsList>('f4', 'POST', '/friends/remove', { id: 'f3' });
    expect(rm.body.friends).toEqual([]);
    expect(await friendsOf('f3')).toEqual([]);

    expect((await request('f1', 'f1')).status).toBe(400);
    expect((await request('f1', 'khong-co-ai')).status).toBe(404);
    expect((await api('f1', 'POST', '/friends/request', {})).status).toBe(400);
  });

  it(`tối đa ${friendsData.maxFriends} bạn mỗi bên: mời, nhận khi một bên đầy bị từ chối`, async () => {
    const max = friendsData.maxFriends;
    await seed([{ id: 'm0', name: 'Đầy Bạn', cleared: 70 }, { id: 'mx', name: 'Người Mới', cleared: 70 }, { id: 'my', name: 'Người Mới 2', cleared: 70 }]);
    const ids = Array.from({ length: max }, (_, i) => `mf${i}`);
    for (const id of ids) {
      const i = ids.indexOf(id);
      await db('INSERT INTO player_card (player_id, code, name, name_key, stage, last_seen) VALUES (?1, ?2, ?1, ?1, 70, ?3)', id, `ZY${CODE_ABC[i % 32]}QQQQQ`, Date.now());
    }
    // Đủ max - 1 bạn qua route (mời, nhận), người cuối cũng qua route.
    for (const id of ids.slice(0, max - 1)) {
      await db('INSERT INTO friends (player_id, friend_id, since) VALUES (?1, ?2, 1), (?2, ?1, 1)', 'm0', id);
    }
    await request(ids[max - 1]!, 'm0');
    expect((await accept('m0', ids[max - 1]!)).status).toBe(200);
    expect((await friendsOf('m0')).length).toBe(max);
    // m0 đã đầy: người khác mời m0 bị từ chối, m0 mời người khác bị từ chối.
    const r = await request('mx', 'm0');
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/người này đã đủ/);
    const r2 = await request('m0', 'mx');
    expect(r2.status).toBe(409);
    expect(r2.body.error).toMatch(/Danh sách bạn đã đủ/);
    // Lời mời gửi trước khi đầy: nhận lúc đầy cũng bị từ chối, không thêm dòng.
    await db('INSERT INTO friend_invites (player_id, to_id, at) VALUES (?1, ?2, ?3)', 'my', 'm0', Date.now());
    const acc = await accept('m0', 'my');
    expect(acc.status).toBe(409);
    expect((await friendsOf('m0')).length).toBe(max);
    expect(await friendsOf('my')).toEqual([]);
    // Gỡ một bạn thì nhận được.
    await api('m0', 'POST', '/friends/remove', { id: ids[0]! });
    expect((await accept('m0', 'my')).status).toBe(200);
    expect((await friendsOf('m0')).length).toBe(max);
  });

  it('chặn: gỡ bạn và lời mời, hai bên không tìm thấy, không mời được; bỏ chặn thì mời lại được', async () => {
    await seed([{ id: 'b1', name: 'Kẻ Chặn', cleared: 90 }, { id: 'b2', name: 'Bị Chặn Xui', cleared: 91 }]);
    await request('b1', 'b2');
    await accept('b2', 'b1');
    await request('b2', 'b1');
    const bl = await api<FriendsList>('b1', 'POST', '/friends/block', { id: 'b2' });
    expect(bl.status).toBe(200);
    expect(bl.body.friends).toEqual([]);
    expect(bl.body.blocked.map(c => c.playerId)).toEqual(['b2']);
    expect(await friendsOf('b2')).toEqual([]);
    expect(await search('b2', await codeOf('b1'))).toEqual([]);
    expect(await search('b1', 'bi chan')).toEqual([]);
    const r = await request('b2', 'b1');
    expect(r.status).toBe(404);
    expect((await request('b1', 'b2')).status).toBe(409);
    expect((await api('b1', 'GET', '/friends/team/b2')).status).toBe(404);
    expect((await api('b2', 'GET', '/friends/team/b1')).status).toBe(404);
    const ub = await api<FriendsList>('b1', 'POST', '/friends/unblock', { id: 'b2' });
    expect(ub.body.blocked).toEqual([]);
    expect((await request('b2', 'b1')).status).toBe(200);
    expect((await api('b1', 'POST', '/friends/block', { id: 'b1' })).status).toBe(400);
  });

  it(`lời mời hết hạn sau ${friendsData.inviteDays} ngày: không hiện, không nhận được, bị dọn`, async () => {
    await seed([{ id: 'e1', name: 'Mời Cũ', cleared: 60 }, { id: 'e2', name: 'Quên Trả Lời', cleared: 60 }]);
    const old = Date.now() - friendsData.inviteDays * 86_400_000 - 60_000;
    await db('INSERT INTO friend_invites (player_id, to_id, at) VALUES (?1, ?2, ?3)', 'e1', 'e2', old);
    expect((await list('e2')).incoming).toEqual([]);
    expect((await list('e1')).outgoing).toEqual([]);
    expect((await accept('e2', 'e1')).status).toBe(404);
    // Mời lại sau khi hết hạn: không thành bạn ngay (lời cũ không tính), lời cũ bị dọn.
    const r = await request('e2', 'e1');
    expect(r.body.friends).toEqual([]);
    expect(await db('SELECT * FROM friend_invites WHERE player_id = ?1', 'e1')).toEqual([]);
  });

  it('báo cáo ghi một dòng mỗi cặp', async () => {
    expect((await api('e1', 'POST', '/friends/report', { id: 'e2', reason: 'Tên phản cảm' })).body).toEqual({ ok: true });
    await api('e1', 'POST', '/friends/report', { id: 'e2', reason: 'Spam' });
    expect(await db<{ reason: string }>('SELECT reason FROM friend_reports WHERE player_id = ?1', 'e1')).toEqual([{ reason: 'Spam' }]);
    expect((await api('e1', 'POST', '/friends/report', { id: 'khong-co' })).status).toBe(404);
  });
});

// Gợi ý, đội, mượn

describe('gợi ý, đội phòng thủ, mượn tướng', () => {
  it('gợi ý người cùng tầm ải vừa online; bỏ bạn, người offline lâu, người chưa mở Bạn bè, người có lời mời', async () => {
    const day = 86_400_000;
    await seed([
      { id: 's0', name: 'Tìm Bạn', cleared: 200 },
      { id: 's1', name: 'Gần Ải', cleared: 203 },
      { id: 's2', name: 'Gần Ải Hai', cleared: 198 },
      { id: 's3', name: 'Xa Ải', cleared: 290 },
      { id: 's4', name: 'Offline Lâu', cleared: 200 },
      { id: 's5', name: 'Đã Là Bạn', cleared: 201 },
      { id: 's6', name: 'Đang Mời', cleared: 202 }
    ]);
    await db('UPDATE player_card SET last_seen = ?1 WHERE player_id = ?2', Date.now() - (friendsData.onlineDays + 1) * day, 's4');
    await request('s0', 's5');
    await accept('s5', 's0');
    await request('s6', 's0');
    const got = (await suggest('s0')).map(c => c.playerId);
    expect(got.slice(0, 2)).toEqual(['s2', 's1']);
    expect(got).toContain('s3');
    for (const no of ['s0', 's4', 's5', 's6']) expect(got).not.toContain(no);
    expect(got.length).toBeLessThanOrEqual(friendsData.suggest);
    // Người chưa mở (ải dưới mốc) không được gợi ý cho ai.
    await list('c3');
    expect((await suggest('f1')).map(c => c.playerId)).not.toContain('c3');
  });

  it('GET team/:id trả thẻ và đội phòng thủ đã tính chỉ số', async () => {
    const t = await api<{ card: FriendCard; team: UnitInput[] }>('s0', 'GET', '/friends/team/s1');
    expect(t.status).toBe(200);
    expect(t.body.card.playerId).toBe('s1');
    expect(t.body.team.length).toBeGreaterThan(0);
    expect(t.body.team[0]!.heroId).toBeTruthy();
    expect((await api('s0', 'GET', '/friends/team/khong-co')).status).toBe(404);
  });

  it('GET team/:id trả trận pháp đang sáng của đội phòng thủ (theo ô); không phủ hình nào thì không có formation', async () => {
    const base = (await api<{ team: UnitInput[] }>('s0', 'GET', '/friends/team/s1')).body.team;
    const f = formations[0]!;
    const shape = f.shapes[0]!;
    const ids = Object.keys(content.heroes);
    const lit = shape.map((cell, i) => ({ ...base[0]!, heroId: ids[i]!, cell }));
    expect(activeFormations(lit.map(u => u.cell), formations)[0]!.id).toBe(f.id);
    await db('UPDATE player_card SET defense = ?1 WHERE player_id = ?2', JSON.stringify(lit), 's1');
    const t = await api<{ team: UnitInput[]; formation?: string }>('s0', 'GET', '/friends/team/s1');
    expect(t.status).toBe(200);
    expect(t.body.formation).toBe(f.id);
    expect(t.body.team.map(u => u.cell)).toEqual(shape);
    // Một tướng không phủ kín hình nào.
    const lone = [{ ...base[0]!, cell: 4 }];
    expect(activeFormations([4], formations)).toEqual([]);
    await db('UPDATE player_card SET defense = ?1 WHERE player_id = ?2', JSON.stringify(lone), 's2');
    const none = await api<{ team: UnitInput[]; formation?: string }>('s0', 'GET', '/friends/team/s2');
    expect(none.status).toBe(200);
    expect('formation' in none.body).toBe(false);
  });

  it('Thẻ ghi Linh Thú đang mang, team/:id trả pet; thẻ không Linh Thú giữ cột defense dạng mảng như cũ', async () => {
    const r = await cmd('s1', { kind: 'pet_starter', petId: PET_ID });
    expect(r.ok).toBe(true);
    const pet = { petId: PET_ID, level: petData.starter.level, star: petData.starter.star };
    const t = await api<{ card: FriendCard; team: UnitInput[]; pet?: unknown }>('s0', 'GET', '/friends/team/s1');
    expect(t.status).toBe(200);
    expect(t.body.pet).toEqual(pet);
    expect(t.body.team.length).toBeGreaterThan(0);
    const raw = await db<{ defense: string }>('SELECT defense FROM player_card WHERE player_id = ?1', 's1');
    expect(JSON.parse(raw[0]!.defense)).toMatchObject({ pet });
    const plain = await api<{ team: UnitInput[]; pet?: unknown }>('s0', 'GET', '/friends/team/s2');
    expect('pet' in plain.body).toBe(false);
    expect((await db<{ defense: string }>('SELECT defense FROM player_card WHERE player_id = ?1', 's2'))[0]!.defense.startsWith('[')).toBe(true);
  });

  it('helpers: tướng của bạn trước, người lạ gợi ý sau; prepare mượn: bạn, người lạ đã hiện thì có, người không còn là bạn trả null', async () => {
    await seed([
      { id: 'h0', name: 'Đi Mượn', cleared: 250 },
      { id: 'h1', name: 'Bạn Cho Mượn', cleared: 251, helpers: [HERO, HERO2] },
      { id: 'h2', name: 'Người Lạ Cho Mượn', cleared: 252, helpers: [HERO2] }
    ]);
    await request('h0', 'h1');
    await accept('h1', 'h0');
    const pick = (ownerId: string, heroId = HERO, cell = 4): Command =>
      ({ kind: 'start_battle', spec: { mode: 'campaign', stage: 251, borrow: { ownerId, heroId, cell } } });

    // Người lạ chưa hiện trong helpers thì chưa mượn được.
    expect(await prepare('h0', pick('h2', HERO2))).toEqual({ friends: { borrow: null } });

    const offers = await helpers('h0');
    expect(offers.slice(0, 2).map(o => [o.ownerId, o.helper.heroId, o.friend])).toEqual([['h1', HERO, true], ['h1', HERO2, true]]);
    expect(offers.some(o => o.ownerId === 'h2' && !o.friend && o.unit.heroId === HERO2)).toBe(true);
    const lastFriend = offers.map(o => o.friend).lastIndexOf(true);
    expect(offers.findIndex(o => !o.friend)).toBeGreaterThan(lastFriend);

    const ext = (await prepare('h0', pick('h1'))) as { friends: { borrow: BorrowedUnit } };
    expect(ext.friends.borrow).toMatchObject({ ownerId: 'h1', heroId: HERO, cell: 4, ownerName: 'Bạn Cho Mượn' });
    expect(ext.friends.borrow.unit).toMatchObject({ heroId: HERO, cell: 4 });
    expect(((await prepare('h0', pick('h2', HERO2))) as { friends: { borrow: BorrowedUnit | null } }).friends.borrow?.ownerId).toBe('h2');
    // Tướng không ở ô trợ giúp, chính mình, bạn giả: null.
    expect(await prepare('h0', pick('h2', HERO))).toEqual({ friends: { borrow: null } });
    expect(await prepare('h0', pick('h0'))).toEqual({ friends: { borrow: null } });
    expect(await prepare('h0', pick('mock:1'))).toEqual({ friends: { borrow: null } });
    // Gỡ bạn thì không mượn được nữa.
    await api('h0', 'POST', '/friends/remove', { id: 'h1' });
    expect(await prepare('h0', pick('h1'))).toEqual({ friends: { borrow: null } });
    // Chặn người lạ đã hiện: null.
    await api('h0', 'POST', '/friends/block', { id: 'h2' });
    expect(await prepare('h0', pick('h2', HERO2))).toEqual({ friends: { borrow: null } });
    // Trận không mượn, lệnh khác: hook không điền gì.
    expect(await prepare('h0', { kind: 'start_battle', spec: { mode: 'campaign', stage: 251 } })).toBeNull();
    expect(await prepare('h0', { kind: 'daily_reset' } as Command)).toBeNull();
  });

  it('prepare friend_heart_send điền danh sách bạn hiện tại', async () => {
    const ext = (await prepare('f1', { kind: 'friend_heart_send', to: 'f2' })) as { friends: { friendIds: string[] } };
    expect(ext.friends.friendIds).toEqual(['f2']);
  });
});

// Tim

describe('giao Tim', () => {
  it('publish friend_heart_send gọi PlayerActor.system của đúng người nhận; start_battle có borrowed gọi chủ tướng', async () => {
    await seed([{ id: 't1', name: 'Người Tặng', cleared: 60 }, { id: 't2', name: 'Người Nhận', cleared: 60 }, { id: 't3', name: 'Người Ngoài', cleared: 60 }]);
    await post('/publish?name=t1', { cmd: { kind: 'friend_heart_send', to: 't2' } });
    const got = await syslog('t2');
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ kind: 'friend_heart_in', from: 't1', name: 'Người Tặng', heartKind: 'gift' });
    expect(await syslog('t3')).toEqual([]);
    expect(await syslog('t1')).toEqual([]);

    const s = await state('t1');
    const borrowed: BorrowedUnit = { ownerId: 't3', heroId: HERO, cell: 2, ownerName: 'Người Ngoài', unit: { heroId: HERO, cell: 2, level: 5 } as UnitInput };
    const after = { ...s, battle: { ...s.battle, session: { id: 'bx', spec: { mode: 'campaign' as const, stage: 61 }, borrowed, seed: 1, at: 123, expiresAt: 456 } } };
    await post('/publish?name=t1', { cmd: { kind: 'start_battle', spec: { mode: 'campaign', stage: 61, borrow: { ownerId: 't3', heroId: HERO, cell: 2 } } }, before: s, after });
    expect(await syslog('t3')).toEqual([{ kind: 'friend_heart_in', from: 't1', name: 'Người Tặng', at: 123, heartKind: 'borrow' }]);
  });

  it('đủ đường thật (cần reducer core): bạn gửi Tim qua lệnh, người nhận có Tim trong hộp; người không còn là bạn bị từ chối', async ctx => {
    if (!(await reducerReady())) ctx.skip();
    await seed([{ id: 'r1', name: 'Gửi Thật', cleared: 60 }, { id: 'r2', name: 'Nhận Thật', cleared: 60 }, { id: 'r3', name: 'Lạ Thật', cleared: 60 }]);
    await request('r1', 'r2');
    await accept('r2', 'r1');
    const res = await cmd('r1', { kind: 'friend_heart_send', to: 'r2' });
    expect(res.ok).toBe(true);
    const inbox = (await state('r2')).friends?.inbox ?? [];
    expect(inbox.map(x => [x.from, x.kind])).toEqual([['r1', 'gift']]);
    expect((await list('r1')).friends[0]!.sentToday).toBe(true);
    expect((await cmd('r1', { kind: 'friend_heart_send', to: 'r3' })).ok).toBe(false);
  });
});

// Xóa tài khoản, người ảo

describe('xóa tài khoản và người ảo', () => {
  it('wipe gỡ mọi dòng bạn bè của người đó ở cả hai chiều', async () => {
    await seed([{ id: 'w1', name: 'Sắp Xóa', cleared: 60 }, { id: 'w2', name: 'Ở Lại', cleared: 60 }, { id: 'w3', name: 'Ở Lại Hai', cleared: 60 }]);
    await request('w1', 'w2');
    await accept('w2', 'w1');
    await request('w3', 'w1');
    await api('w1', 'POST', '/friends/block', { id: 'w3' });
    await api('w2', 'POST', '/friends/report', { id: 'w1', reason: 'x' });
    await post('/wipe?name=w1', {});
    for (const [t, a, b] of [['friends', 'player_id', 'friend_id'], ['friend_invites', 'player_id', 'to_id'], ['friend_blocks', 'player_id', 'blocked_id'],
      ['friend_reports', 'player_id', 'target_id'], ['borrow_offers', 'player_id', 'owner_id']] as const) {
      expect(await db(`SELECT * FROM ${t} WHERE ${a} = ?1 OR ${b} = ?1`, 'w1')).toEqual([]);
    }
    expect(await db("SELECT * FROM player_card WHERE player_id = 'w1'")).toEqual([]);
    expect((await list('w2')).friends).toEqual([]);
  });

  it('người ảo: có thẻ ngay khi tạo, mời người thật theo mã, tự nhận lời mời của người thật; tick nhận lời còn treo; xóa lô sạch', async () => {
    await seed([
      { id: 'v_fr_1', name: 'Ảo Một', cleared: 120, virtual: true, batch: 'fr' },
      { id: 'v_fr_2', name: 'Ảo Hai', cleared: 120, virtual: true, batch: 'fr' },
      { id: 'v_fr_3', name: 'Ảo Ba', cleared: 120, virtual: true, batch: 'fr' },
      { id: 'real1', name: 'Người Thật', cleared: 120 }
    ]);
    expect((await db("SELECT player_id FROM player_card WHERE player_id LIKE 'v_fr_%' ORDER BY player_id")).length).toBe(3);
    const inv = await post<{ done: number; notes: string[] }>('/virtual/invite', { ids: ['v_fr_1', 'v_fr_2'], to: (await codeOf('real1')).toLowerCase() });
    expect(inv.done).toBe(2);
    const l = await list('real1');
    expect(l.incoming.map(c => c.playerId).sort()).toEqual(['v_fr_1', 'v_fr_2']);
    await accept('real1', 'v_fr_1');
    // Người thật mời người ảo: người ảo nhận ngay.
    const r = await request('real1', 'v_fr_3');
    expect(r.body.friends.map(c => c.playerId).sort()).toEqual(['v_fr_1', 'v_fr_3']);
    // Lời mời người thật gửi người ảo còn treo (ví dụ lúc người ảo tắt) thì tick nhận.
    await db('INSERT INTO friend_invites (player_id, to_id, at) VALUES (?1, ?2, ?3)', 'real1', 'v_fr_2', Date.now());
    await db('DELETE FROM friend_invites WHERE player_id = ?1 AND to_id = ?2', 'v_fr_2', 'real1');
    const t = await post<{ accepted: number }>('/virtual/tick', {});
    expect(t.accepted).toBeGreaterThanOrEqual(1);
    expect(await friendsOf('real1')).toEqual(['v_fr_1', 'v_fr_2', 'v_fr_3']);

    const del = await post<{ deleted: number }>('/virtual/remove', { ids: ['v_fr_1', 'v_fr_2', 'v_fr_3'] });
    expect(del.deleted).toBe(3);
    expect(await friendsOf('real1')).toEqual([]);
    expect(await db("SELECT * FROM player_card WHERE player_id LIKE 'v_fr_%'")).toEqual([]);
    const check = await post<{ friends: string[]; all: string[] }>('/virtual/check', {});
    expect(check.friends).toEqual([]);
    expect(check.all.filter(x => /friend|player_card|borrow/.test(x))).toEqual([]);
  });
});

// Hai cụm

describe('hai cụm: tìm, gợi ý, kết bạn chỉ trong cụm', () => {
  async function apiW<T>(who: string, world: string, method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; body: T & { error?: string } }> {
    const res = await server.fetch(`/route${path}`, {
      method, headers: { 'X-Player': who, 'X-World': world, 'content-type': 'application/json' }, ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
    return { status: res.status, body: (await res.json()) as T & { error?: string } };
  }

  it('thẻ s1 chỉ hiện với người s1; mời người cụm khác 404', async () => {
    const now = Date.now();
    const card = (id: string, code: string, server: string) => db(
      `INSERT OR REPLACE INTO player_card (player_id, code, name, name_key, stage, last_seen, updated_at, server_id, helpers)
       VALUES (?1, ?2, 'Cụm Thử', 'cum thu', 100, ?3, ?3, ?4, '[]')`, id, code, now, server);
    await card('wf_alpha', 'WFALPHA2', 'alpha');
    await card('wf_s1', 'WFSSSSS2', 's1');
    await card('wf_s1me', 'WFMEMEE2', 's1');
    const inS1 = (await apiW<FriendCard[]>('wf_s1me', 's1', 'GET', `/friends/search?q=${encodeURIComponent('cum thu')}`)).body.map(c => c.playerId);
    expect(inS1).toContain('wf_s1');
    expect(inS1).not.toContain('wf_alpha');
    const inAlpha = (await search('wf_other', 'cum thu')).map(c => c.playerId);
    expect(inAlpha).toContain('wf_alpha');
    expect(inAlpha).not.toContain('wf_s1');
    // Mã người cụm khác cũng không thấy.
    expect((await apiW<FriendCard[]>('wf_s1me', 's1', 'GET', '/friends/search?q=WFALPHA2')).body).toEqual([]);
    const sug = (await apiW<FriendCard[]>('wf_s1me', 's1', 'GET', '/friends/suggest')).body.map(c => c.playerId);
    expect(sug.every(id => id.startsWith('wf_s1'))).toBe(true);
    expect((await apiW('wf_s1me', 's1', 'POST', '/friends/request', { to: 'wf_alpha' })).status).toBe(404);
    expect((await apiW('wf_s1me', 's1', 'POST', '/friends/request', { to: 'wf_s1' })).status).toBe(200);
    expect(await db('SELECT server_id FROM friend_invites WHERE player_id = ?1 AND to_id = ?2', 'wf_s1me', 'wf_s1')).toEqual([{ server_id: 's1' }]);
  });
});
