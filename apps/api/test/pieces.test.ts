// Ghép Tranh phía server: migration 0032, hooks/pieces.ts, routes/events.ts chạy thật trong workerd với PlayerActor thật.
// Giờ actor dời tới lễ 30/4/2027 bằng DEV_NOW_OFFSET_MS.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { CmdResponse, Command, EventGameState, PlayerState } from '@nxt/core';
import { dayKey, defaultContent } from '@nxt/core';
import { eventById } from '@nxt/data';
import type { EventPiecesResponse } from '../src/routes/events';

const EV = 'dien_anh_30_4_2027_ghep_tranh';
const OFFSET = Date.parse(eventById(EV)!.start!) + 86_400_000 + 3_600_000 - Date.now();
const nowAt = () => Date.now() + OFFSET;
const day = dayKey(nowAt(), defaultContent().economy.daily);
let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-pieces-test',
        main: './test/pieces-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', DEV_NOW_OFFSET_MS: String(OFFSET) },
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
        d1_databases: [{ binding: 'DB', database_name: 'nxt-pieces-test', database_id: 'nxt-pieces-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-pieces-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
  await post('/seed', { players: ['xin', 'ban', 'bang', 'la'].map(id => ({ id, cleared: 60, name: `Bạn ${id}` })) });
  for (const [a, b] of [['xin', 'ban'], ['ban', 'xin']]) await db('INSERT INTO friends (player_id, friend_id, since) VALUES (?1, ?2, 1)', a, b);
  for (const p of ['xin', 'bang']) await db("INSERT INTO guild_players (player_id, guild_id, joined_at) VALUES (?1, 'g1', 1)", p);
}, 60_000);

afterAll(async () => { await server?.close(); });

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await server.fetch(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  const out = (await res.json()) as T & { error?: string };
  if (res.status >= 400) throw new Error(`${path}: ${out.error}`);
  return out;
}
const db = <T>(sql: string, ...params: unknown[]) => post<T[]>('/db', { sql, params });
const state = async (name: string): Promise<PlayerState> => (await (await server.fetch(`/state?name=${name}`)).json()) as PlayerState;
const cmd = (name: string, c: Command) => post<CmdResponse>(`/cmd?name=${name}`, { cmd: c });
const list = async (name: string) => (await (await server.fetch(`/ev/events/pieces/${EV}`, { headers: { 'X-Player': name } })).json()) as EventPiecesResponse;
const rows = () => db<{ player_id: string; day: string; piece: number; giver_id: string | null; claimed_at: number | null; given_at: number | null; taken_at: number | null }>('SELECT * FROM event_piece_asks ORDER BY player_id');

/** Đặt số mảnh đang có (mọi mảnh n). */
async function have(name: string, n: number, over: Record<number, number> = {}): Promise<void> {
  const s = await state(name);
  const run = `${EV}@${eventById(EV)!.start!.slice(0, 10)}`;
  const p = s.events[EV] ?? { run, points: 0, claimed: [], login: 0, loginDay: '', bought: {} };
  const pieces = { done: [], gaveIds: [], tookIds: [], ...p.game?.pieces, have: Array.from({ length: 36 }, (_, i) => over[i] ?? n) };
  const game: EventGameState = { extra: 0, used: 0, day: '', earned: 0, bought: 0, ...p.game, pieces };
  await post(`/patch?name=${name}`, { patch: { events: { ...s.events, [EV]: { ...p, game } } } });
}
const piece = async (name: string, i: number) => (await state(name)).events[EV]!.game!.pieces!.have[i];
const errorOf = (r: CmdResponse) => (r.ok ? '' : r.error);
const give = (name: string, d = day): Promise<CmdResponse> => cmd(name, { kind: 'piece_give', event: EV, to: 'xin', day: d });

describe('xin, tặng, nhận mảnh', () => {
  it('xin một mảnh mỗi ngày; bạn và người cùng bang thấy, người lạ không', async () => {
    for (const p of ['ban', 'bang', 'la']) await have(p, 3);
    await have('xin', 0);
    const r = await cmd('xin', { kind: 'piece_ask', event: EV, piece: 7 });
    expect(errorOf(r)).toBe('');
    expect((await state('xin')).events[EV]!.run).toBe((await list('xin')).run);
    expect(errorOf(await cmd('xin', { kind: 'piece_ask', event: EV, piece: 8 }))).toContain('Hôm nay');
    expect((await list('ban')).asks).toMatchObject([{ to: 'xin', name: 'Bạn xin', piece: 7, day, from: 'friend' }]);
    expect((await list('bang')).asks).toMatchObject([{ to: 'xin', from: 'guild' }]);
    expect((await list('la')).asks).toEqual([]);
    expect((await list('xin')).asks).toEqual([]);
  });

  it('người lạ, tự tặng, lời xin không có đều bị chặn mà không giữ chỗ; bị từ chối ở core thì nhả chỗ', async () => {
    expect(errorOf(await give('la'))).toContain('bạn bè');
    expect(errorOf(await give('xin'))).toContain('tự tặng');
    expect(errorOf(await give('ban', '2020-01-01'))).toContain('không còn');
    await have('ban', 1);
    expect(errorOf(await give('ban'))).toContain('mảnh thừa');
    expect((await rows())[0]).toMatchObject({ giver_id: null, claimed_at: null });
    await have('ban', 3);
  });

  it('hai người tặng cùng lúc: chỉ một người mất mảnh, người xin nhận đúng một mảnh dù bấm nhận nhiều lần', async () => {
    const [a, b] = await Promise.all([give('ban'), give('bang')]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(errorOf(a.ok ? b : a)).toContain('Có người tặng');
    expect(((await piece('ban', 7)) ?? 0) + ((await piece('bang', 7)) ?? 0)).toBe(5);
    expect((await list('xin')).ready).toEqual([7]);
    const both = await Promise.all([1, 2, 3].map(() => cmd('xin', { kind: 'piece_take', event: EV })));
    expect(both.some(r => r.ok)).toBe(true);
    expect(await piece('xin', 7)).toBe(1);
    expect((await rows())[0]!.taken_at).not.toBeNull();
    expect((await list('xin')).ready).toEqual([]);
    expect(errorOf(await cmd('xin', { kind: 'piece_take', event: EV }))).toContain('Chưa có ai');
    expect((await list('ban')).asks).toEqual([]);
  });

  it('đứt giữa chừng: chỗ giữ quá hạn thì xem người giữ đã trừ mảnh chưa', async () => {
    const giver = (await rows())[0]!.giver_id!;
    const other = giver === 'ban' ? 'bang' : 'ban';
    // Đã trừ mảnh mà chưa kịp đánh dấu: người khác không tặng đè, người xin vẫn nhận được.
    await db('UPDATE event_piece_asks SET given_at = NULL, taken_at = NULL, claimed_at = ?1', nowAt() - 11 * 60_000);
    expect(errorOf(await give(other))).toContain('Có người tặng');
    expect((await rows())[0]).toMatchObject({ giver_id: giver });
    expect((await rows())[0]!.given_at).not.toBeNull();
    // Nhận lại lần nữa cũng không thêm mảnh.
    await cmd('xin', { kind: 'piece_take', event: EV });
    expect(await piece('xin', 7)).toBe(1);
    // Giữ chỗ mà chưa trừ mảnh: nhả ra cho người khác tặng.
    await db("UPDATE event_piece_asks SET given_at = NULL, taken_at = NULL, giver_id = 'la', claimed_at = ?1", nowAt() - 11 * 60_000);
    expect((await give(other)).ok).toBe(true);
  });

  it('xóa tài khoản thì lời xin và tên người tặng biến mất', async () => {
    const giver = (await rows())[0]!.giver_id!;
    await post(`/wipe?name=${giver}`, {});
    expect((await rows())[0]).toMatchObject({ giver_id: null });
    expect((await rows())[0]!.given_at).not.toBeNull();
    await post('/wipe?name=xin', {});
    expect(await rows()).toEqual([]);
  });
});
