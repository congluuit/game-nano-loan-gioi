// Giải Cân Não phía server: migration 0029, hooks/duel.ts chạy thật trong workerd: lưu ảnh chụp đội, bốc đối thủ người thật
// cùng số trận thắng, chặn nhau, xóa tài khoản, dọn tuần cũ, bảng tuần.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { battleInputFor, defaultContent, duelFightKey, duelWeekPool, freshState } from '@nxt/core';
import type { CmdResponse, Command, DuelRun, PlayerState } from '@nxt/core';
import { duelBoardScore, duelData } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import { nextDuelWins } from '../src/objects/hooks/duel';

const content = defaultContent();
let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-duel-test',
        main: './test/duel-worker.ts',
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
        d1_databases: [{ binding: 'DB', database_name: 'nxt-duel-test', database_id: 'nxt-duel-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-duel-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 60_000);

afterAll(async () => { await server?.close(); });

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await server.fetch(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  const out = (await res.json()) as T & { error?: string };
  if (res.status >= 500) throw new Error(`${path}: ${out.error}`);
  return out;
}
const db = <T>(sql: string, ...params: unknown[]) => post<T[]>('/db', { sql, params });
const state = async (name: string): Promise<PlayerState> => (await (await server.fetch(`/state?name=${name}`)).json()) as PlayerState;
const cmd = async (name: string, c: Command): Promise<PlayerState> => {
  const r = await post<CmdResponse & { error?: string }>(`/cmd?name=${name}`, { cmd: c });
  if (!r.ok) throw new Error(`${c.kind}: ${r.error}`);
  return state(name);
};
const seed = (...ids: string[]) => post('/seed', { players: ids.map(id => ({ id, name: `Bạn ${id}`, cleared: 120 })) });
const setRun = async (name: string, p: Partial<DuelRun>) => {
  const s = await state(name);
  await post(`/patch?name=${name}`, { patch: { duel: { ...s.duel, run: { ...s.duel!.run!, ...p } } } });
};
const ghost = async (me: string, week: string, wins: number, met: string[] = []) => (await post<{ foe: { name: string; playerId: string } | null }>('/ghost', { me, week, wins, met })).foe;
const enter = async (id: string, practice = false) => { await cmd(id, { kind: 'duel_start', practice }); return cmd(id, { kind: 'duel_pick', index: 0 }); };

/** Đánh trận kế, thắng chắc hay thua chắc. */
async function fight(id: string, win: boolean): Promise<PlayerState> {
  const pool = duelWeekPool((await state(id)).duel!.run!.week, content);
  const ids = pool.slice(0, 5);
  const best = { up: Object.fromEntries(ids.map(h => [h, 4])), slots: ids.map((h, i) => ({ h, c: [1, 0, 2, 7, 6][i]! })), relics: ['thuong_tet', 'bao_hiem'] };
  const worst = { up: { [pool[8]!]: 0 }, slots: [{ h: pool[8]!, c: 1 }], relics: [] };
  const foe = (await state(id)).duel!.run!.foe!;
  await setRun(id, { ...(win ? best : worst), foe: { ...foe, ...(win ? worst : best) } });
  const s = await cmd(id, { kind: 'start_battle', spec: { mode: 'duel', key: duelFightKey((await state(id)).duel!.run!) } });
  const session = s.battle.session!;
  const log = simulateBattle(battleInputFor(s, session, content), content.sim);
  expect(log.winner).toBe(win ? 0 : 1);
  return cmd(id, { kind: 'submit_battle', battleId: session.id, inputs: log.inputs, summary: { winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}) } });
}

describe('ảnh chụp đội', () => {
  it('người đầu tiên gặp đội dựng sẵn, đánh xong thì người sau gặp ảnh chụp của người đó', async () => {
    await seed('an', 'binh');
    const a = await enter('an');
    const week = a.duel!.run!.week;
    expect(a.duel!.run!.foe!.playerId).toBeUndefined();
    const after = await fight('an', true);
    expect(after.duel).toMatchObject({ wins: 1, run: { wins: 1, losses: 0 } });
    const rows = await db<{ player_id: string; wins: number; team: string }>('SELECT player_id, wins, team FROM duel_ghosts');
    expect(rows.map(r => [r.player_id, r.wins])).toEqual([['an', 0]]);
    expect(JSON.parse(rows[0]!.team).slots).toHaveLength(5);

    const b = await enter('binh');
    expect(b.duel!.run!.foe).toMatchObject({ playerId: 'an', name: 'Bạn an' });
    expect(b.duel!.run!.met).toEqual(['an']);
    // Đã gặp rồi, hay là chính mình, thì không bốc lại.
    expect(await ghost('binh', week, 0, ['an'])).toBeNull();
    expect(await ghost('an', week, 0)).toBeNull();
    expect(await ghost('binh', week, 1)).toBeNull();
    // Thắng trận đầu thì trận kế tìm người cùng một trận thắng.
    await fight('an', false);
    expect(await ghost('binh', week, 1)).toMatchObject({ playerId: 'an' });
  });
  it('chặn nhau theo chiều nào cũng không gặp', async () => {
    await seed('chan');
    const week = (await state('an')).duel!.week;
    expect(await ghost('chan', week, 0)).not.toBeNull();
    await db("INSERT INTO friend_blocks (player_id, blocked_id, at) VALUES ('an', 'chan', 1)");
    expect(await ghost('chan', week, 0)).toBeNull();
    await db('DELETE FROM friend_blocks');
    await db("INSERT INTO friend_blocks (player_id, blocked_id, at) VALUES ('chan', 'an', 1)");
    expect(await ghost('chan', week, 0)).toBeNull();
  });
  it('lượt tập không lưu ảnh chụp, không gặp người thật', async () => {
    await seed('tap');
    const s = await enter('tap', true);
    expect(s.duel!.run!.foe!.playerId).toBeUndefined();
    await fight('tap', true);
    expect(await db("SELECT 1 FROM duel_ghosts WHERE player_id = 'tap'")).toEqual([]);
  });
  it('xóa tài khoản thì gỡ ảnh chụp; tuần cũ thì dọn, tuần này còn', async () => {
    await db("INSERT INTO duel_ghosts (week, player_id, wins, team, r, at) VALUES ('2026-01-05', 'cu', 0, '{}', 0.5, 1)");
    expect(await post('/ghost-purge', { now: Date.now() })).toEqual({ n: 1 });
    expect((await db("SELECT 1 FROM duel_ghosts WHERE player_id = 'an'")).length).toBe(2);
    await post('/wipe?name=an', {});
    expect(await db("SELECT 1 FROM duel_ghosts WHERE player_id = 'an'")).toEqual([]);
  });
});

describe('bảng tuần', () => {
  it('chỉ lượt đủ trận thắng mới lên bảng, điểm theo số lượt và số trận thua', async () => {
    await seed('top');
    await enter('top');
    await setRun('top', { wins: duelData.wins - 1, losses: 1 });
    const s = await fight('top', true);
    expect(s.duel).toMatchObject({ run: null, perfect: 1, lost: 1 });
    const board = JSON.stringify(await (await server.fetch('/duel-board')).json());
    expect(board).toContain('"top"');
    expect(board).toContain(String(duelBoardScore(1, 1)));
    expect(board).not.toContain('"binh"');
  });
});

describe('nextDuelWins', () => {
  it('chỉ hỏi đối thủ khi còn trận kế', () => {
    const s = freshState(Date.now());
    const run = { practice: false, phase: 'shop', wins: 2, losses: 2, fight: 5 } as DuelRun;
    const at = (p: Partial<DuelRun>) => ({ ...s, duel: { run: { ...run, ...p } }, battle: { ...s.battle, session: { spec: { mode: 'duel', key: 'x' } } } }) as unknown as PlayerState;
    const submit = (winner: number) => ({ kind: 'submit_battle', summary: { winner } }) as unknown as Command;
    expect(nextDuelWins(submit(0), at({}))).toBe(3);
    expect(nextDuelWins(submit(1), at({}))).toBeNull();
    expect(nextDuelWins(submit(1), at({ losses: 0 }))).toBe(2);
    expect(nextDuelWins(submit(0), at({ wins: 8 }))).toBeNull();
    expect(nextDuelWins(submit(0), at({ practice: true }))).toBeNull();
    expect(nextDuelWins({ kind: 'duel_pick', index: 0 }, at({ phase: 'pick' }))).toBe(0);
    expect(nextDuelWins({ kind: 'duel_buy', index: 0 }, at({}))).toBeNull();
  });
});
