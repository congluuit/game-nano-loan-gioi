// SeasonLeaderboard trong workerd thật qua createTestHarness (như player-actor.test.ts): lưu SQLite và nạp lại sau khi đẩy DO
// ra, route /v1/board trả đúng hình, hook của PlayerActor gửi điểm tháp, chốt kỳ gửi thư thưởng một lần, chụp D1 khi chốt.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { stateHash } from '@nxt/core';
import type { BoardEntry, BoardResponse, BoardTeamResponse, CmdResponse, Command, StateResponse } from '@nxt/core';
import { boardRewardOf, onlineBoards, campaignBoardScore } from '@nxt/data';
import type { Env } from '../src/env';
import { boardPeriod, boardPeriodEndsAt, previousBoardPeriod } from '../src/names';
import type { BoardSubmit } from '../src/objects/board-core';

let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-board-test',
        main: './test/board-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev' },
        durable_objects: {
          bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }, { name: 'BOARD', class_name: 'SeasonLeaderboard' }]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'SeasonLeaderboard'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-board-test', database_id: 'nxt-board-test', migrations_dir: 'migrations' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 60_000);

afterAll(async () => { await server?.close(); });

const T0 = Date.now() - 60_000;
const e = (playerId: string, score: number, at = T0, extra: Partial<BoardSubmit> = {}): BoardSubmit => ({ playerId, name: `Tên ${playerId}`, score, at, ...extra });

async function submit(name: string, entry: BoardSubmit): Promise<number | null> {
  const res = await server.fetch(`/rpc/submit?name=${encodeURIComponent(name)}`, { method: 'POST', body: JSON.stringify(entry) });
  return ((await res.json()) as { rank: number | null }).rank;
}

async function rpc<T>(path: string, name: string, q = ''): Promise<T> {
  return (await (await server.fetch(`/rpc/${path}?name=${encodeURIComponent(name)}${q}`)).json()) as T;
}

async function board(path: string, player: string): Promise<{ status: number; body: unknown }> {
  const res = await server.fetch(`/v1/board/${path}`, { headers: { 'X-Dev-Player': player } });
  return { status: res.status, body: await res.json() };
}

async function evict(name: string) {
  await server.getWorker().evictDurableObject('BOARD', { name });
}

async function command(name: string, cmd: Command): Promise<CmdResponse> {
  const st = (await (await server.fetch(`/state?name=${name}`)).json()) as StateResponse;
  const res = await server.fetch(`/cmd?name=${name}&trust=1`, {
    method: 'POST', body: JSON.stringify({ cmdId: `${cmd.kind}-${Math.random()}`, cmd, baseHash: stateHash(st.state) })
  });
  return (await res.json()) as CmdResponse;
}

const ids = (list: BoardEntry[]) => list.map(x => x.playerId);

describe('SeasonLeaderboard (Durable Object)', () => {
  it('xếp hạng, lưu SQLite và nạp lại y nguyên sau khi DO bị đẩy ra; near, team qua RPC', async () => {
    const name = 'arena:901';
    const team = [{ heroId: 'quan_vu', cell: 1, level: 40 }];
    await submit(name, e('a', 1500, T0 + 2, { power: 9000, team }));
    await submit(name, e('b', 1700));
    await submit(name, e('c', 1500, T0 + 1));
    await submit(name, e('d', 1200));
    const before = await rpc<BoardEntry[]>('top', name);
    expect(ids(before)).toEqual(['b', 'c', 'a', 'd']);
    // Đấu trường đặt đúng điểm: giảm được.
    expect(await submit(name, e('b', 1100, T0 + 5))).toBe(4);
    await evict(name);
    const after = await rpc<BoardEntry[]>('top', name);
    expect(ids(after)).toEqual(['c', 'a', 'd', 'b']);
    expect(after[1]).toMatchObject({ rank: 2, playerId: 'a', score: 1500, power: 9000 });
    expect(ids(await rpc<BoardEntry[]>('near', name, '&score=1450&n=2&exclude=a'))).toEqual(['c', 'd']);
    expect(await rpc<BoardTeamResponse>('team', name, '&id=a')).toEqual({ playerId: 'a', name: 'Tên a', power: 9000, team });
    expect(await rpc<BoardTeamResponse | null>('team', name, '&id=d')).toBeNull();
  });

  it('bảng tháp chỉ nâng khi cao hơn, ghi nhớ qua lần dựng lại', async () => {
    const name = 'tower:forever';
    await submit(name, e('t1', 20));
    expect(await submit(name, e('t1', 10))).toBe(1);
    await evict(name);
    expect(await rpc<BoardEntry>('rankOf', name, '&id=t1')).toMatchObject({ score: 20 });
  });
});

describe('route /v1/board', () => {
  it('trả top, me, updatedAt, endsAt theo kỳ hiện tại; tháp không có endsAt; bảng lạ 404', async () => {
    const now = Date.now();
    const period = boardPeriod('gate', now);
    const name = `gate:${period}`;
    await submit(name, e('g1', 3000, now - 5000, { avatar: 'av1', frame: 'fr1' }));
    await submit(name, e('g2', 2000, now - 4000));
    const r = await board('gate', 'g2');
    expect(r.status).toBe(200);
    const body = r.body as BoardResponse;
    expect(body).toMatchObject({ board: 'gate', period, me: { rank: 2, playerId: 'g2' } });
    expect(body.top[0]).toEqual({ rank: 1, playerId: 'g1', name: 'Tên g1', avatar: 'av1', frame: 'fr1', score: 3000, at: now - 5000 });
    expect(body.endsAt).toBe(boardPeriodEndsAt('gate', period));
    expect(body.updatedAt).toBeGreaterThan(0);
    expect(body.around).toBeUndefined();
    const stranger = (await board('gate', 'khong-co')).body as BoardResponse;
    expect(stranger.me).toBeNull();

    const tower = (await board('tower', 't1')).body as BoardResponse;
    expect(tower.period).toBe('forever');
    expect(tower.endsAt).toBeUndefined();
    expect((await board('khong', 'g1')).status).toBe(404);
    // Kỳ trước của tháp không có.
    expect((await board('tower?prev=1', 'g1')).status).toBe(404);
    expect(((await board('gate?prev=1', 'g1')).body as BoardResponse).period).toBe(previousBoardPeriod('gate', Date.now()));
  });

  it('tôi ngoài top hiển thị thì có around; team trả đội hay 404', async () => {
    const period = boardPeriod('boss', Date.now());
    const name = `boss:${period}`;
    const n = onlineBoards.showTop + 5;
    for (let i = 0; i < n; i++) await submit(name, e(`b${i}`, 100_000 - i, T0, i === n - 2 ? { team: [{ heroId: 'lu_bo', cell: 2, level: 10 }], power: 77 } : {}));
    const me = `b${n - 2}`;
    const body = (await board('boss', me)).body as BoardResponse;
    expect(body.top).toHaveLength(onlineBoards.showTop);
    expect(body.me?.rank).toBe(n - 1);
    // Tôi ở chỉ số n - 2: around người phía trên, tôi, và người phía dưới (chỉ còn một người).
    const from = n - 2 - onlineBoards.around;
    expect(ids(body.around!)).toEqual(Array.from({ length: n - from }, (_, k) => `b${from + k}`));
    expect(body.around!.find(x => x.playerId === me)?.rank).toBe(n - 1);
    const team = await board(`boss/team/${me}`, 'b0');
    expect(team.status).toBe(200);
    expect(team.body).toMatchObject({ playerId: me, power: 77, team: [{ heroId: 'lu_bo', cell: 2, level: 10 }] });
    expect((await board('boss/team/b0', 'b0')).status).toBe(404);
  });
});

describe('hook leaderboard qua PlayerActor', () => {
  it('tầng tháp tăng thì bảng tháp có tên và tầng mới; tầng giảm không đổi bảng', async () => {
    const r = await command('hook-p1', { kind: 'dev_set_tower', tower: 'main', floor: 33 });
    expect(r.ok).toBe(true);
    const st = (await (await server.fetch('/state?name=hook-p1')).json()) as StateResponse;
    const row = await rpc<BoardEntry>('rankOf', 'tower:forever', '&id=hook-p1');
    expect(row).toMatchObject({ playerId: 'hook-p1', name: st.state.profile.name, score: 33 });
    await command('hook-p1', { kind: 'dev_set_tower', tower: 'main', floor: 5 });
    expect(await rpc<BoardEntry>('rankOf', 'tower:forever', '&id=hook-p1')).toMatchObject({ score: 33 });
    const sql = await server.getWorker().getDurableObjectStorage('PLAYER', { name: 'hook-p1' });
    expect(await sql.exec('SELECT board, period, score FROM lb_sent')).toEqual([{ board: 'tower', period: 'forever', score: 33 }]);
  });
});

describe('hook bảng Vượt Ải qua PlayerActor', () => {
  it('thắng ải mới thì bảng campaign có số ải đã qua; người có tiến độ chưa từng gửi thì gửi ở lệnh đầu tiên', async () => {
    const r = await command('hook-c1', { kind: 'dev_set_cleared', stage: 14 });
    expect(r.ok).toBe(true);
    // dev_set_cleared nâng cleared nên gửi ngay.
    expect(await rpc<BoardEntry>('rankOf', 'campaign:forever', '&id=hook-c1')).toMatchObject({ playerId: 'hook-c1', score: campaignBoardScore(14) });
    await command('hook-c1', { kind: 'win_stage', stage: 15 });
    expect(await rpc<BoardEntry>('rankOf', 'campaign:forever', '&id=hook-c1')).toMatchObject({ score: campaignBoardScore(15) });
    // Giả người chơi cũ: xóa sổ đã gửi, lệnh bất kỳ thành công sau đó gửi lại một lần.
    const sql = await server.getWorker().getDurableObjectStorage('PLAYER', { name: 'hook-c1' });
    await sql.exec("DELETE FROM lb_sent WHERE board = 'campaign'");
    await command('hook-c1', { kind: 'win_stage', stage: 1 });
    expect(await sql.exec("SELECT board, period, score FROM lb_sent WHERE board = 'campaign'")).toEqual([{ board: 'campaign', period: 'forever', score: campaignBoardScore(15) }]);
  });
});

describe('chốt kỳ (settleBoard)', () => {
  it('kỳ chưa hết bị từ chối; kỳ đã hết: chốt, gửi thư theo hạng một lần, chụp D1', async () => {
    // Bảng gate ngày không thưởng (Boss thế giới gửi thưởng hạng ngày), thử bằng bảng Giữ Cổng tuần của một tuần đã qua.
    const day = boardPeriod('gate', Date.UTC(2026, 0, 7, 3));
    const name = `gate:${day}`;
    const players = ['s1', 's2', 's3'];
    for (const [i, id] of players.entries()) await submit(name, e(id, 1000 - i * 100, T0 + i));

    const current = boardPeriod('gate', Date.now());
    const early = (await (await server.fetch(`/settle?board=gate&period=${current}`, { method: 'POST' })).json()) as { error?: string };
    expect(early.error).toMatch(/chưa hết/);
    const tower = (await (await server.fetch('/settle?board=tower&period=forever', { method: 'POST' })).json()) as { error?: string };
    expect(tower.error).toBeDefined();

    const rep = await (await server.fetch(`/settle?board=gate&period=${day}`, { method: 'POST' })).json();
    expect(rep).toMatchObject({ board: 'gate', period: day, count: 3, sent: 3, dup: 0, skipped: false });
    for (const [i, id] of players.entries()) {
      const st = ((await (await server.fetch(`/state?name=${id}`)).json()) as StateResponse).state;
      const mails = st.mail.inbox.filter(m => m.source === 'gate');
      expect(mails).toHaveLength(1);
      expect(mails[0]!.reward).toEqual(boardRewardOf('gate', i + 1));
      expect(mails[0]!.title.length).toBeGreaterThan(0);
      expect(mails[0]!.body).toContain(String(i + 1));
      expect(st.mail.delivered).toContain(`srv:board:gate:${day}`);
    }
    // Bảng đã chốt: chỉ đọc.
    expect(await submit(name, e('s9', 5000))).toBeNull();
    expect((await rpc<{ closedAt: number; settledAt: number }>('info', name)).settledAt).toBeGreaterThan(0);
    // Gọi lại: bỏ qua, không thư thứ hai.
    expect(await (await server.fetch(`/settle?board=gate&period=${day}`, { method: 'POST' })).json()).toMatchObject({ skipped: true, sent: 0 });
    const st1 = ((await (await server.fetch('/state?name=s1')).json()) as StateResponse).state;
    expect(st1.mail.inbox.filter(m => m.source === 'gate')).toHaveLength(1);

    // close() đặt alarm ngay: chờ ảnh chụp sang D1.
    const env = await server.getWorker<Env>().getEnv();
    let rows: { rank: number; player_id: string; score: number }[] = [];
    for (let k = 0; k < 50 && rows.length < 3; k++) {
      rows = (await env.DB.prepare('SELECT rank, player_id, score FROM board_snapshots WHERE board = ?1 AND period = ?2 ORDER BY rank').bind('gate', day).all<{ rank: number; player_id: string; score: number }>()).results;
      if (rows.length < 3) await new Promise(r => setTimeout(r, 100));
    }
    expect(rows).toEqual([{ rank: 1, player_id: 's1', score: 1000 }, { rank: 2, player_id: 's2', score: 900 }, { rank: 3, player_id: 's3', score: 800 }]);
    const p = await env.DB.prepare('SELECT count, closed_at FROM board_periods WHERE board = ?1 AND period = ?2').bind('gate', day).first<{ count: number; closed_at: number }>();
    expect(p?.count).toBe(3);
    expect(p?.closed_at).toBeGreaterThan(0);
  });
});

// Hai cụm

describe('hai cụm không lẫn bảng xếp hạng', () => {
  it('cùng bảng cùng kỳ ở cụm Alpha và s1 là hai bảng; route theo cụm người gọi; chốt và chụp D1 theo cụm; sổ world_objects', async () => {
    await submit('tower:forever', e('w_alpha', 77));
    await submit('s1/tower:forever', e('w_s1', 55));
    const s1 = (await rpc<BoardEntry[]>('top', 's1/tower:forever')).map(x => x.playerId);
    expect(s1).toEqual(['w_s1']);
    expect(ids(await rpc<BoardEntry[]>('top', 'tower:forever'))).not.toContain('w_s1');

    const res = await server.fetch('/v1/board/tower', { headers: { 'X-Dev-Player': 'w_s1', 'X-World': 's1' } });
    const b = (await res.json()) as BoardResponse;
    expect(ids(b.top)).toEqual(['w_s1']);
    expect(b.me?.playerId).toBe('w_s1');
    const ra = (await (await server.fetch('/v1/board/tower', { headers: { 'X-Dev-Player': 'w_alpha' } })).json()) as BoardResponse;
    expect(ids(ra.top)).toContain('w_alpha');
    expect(ids(ra.top)).not.toContain('w_s1');

    // Chốt kỳ gate cũ ở cụm s1: chỉ người của s1, ảnh chụp D1 ghi world_id s1, không đụng kỳ cùng số của Alpha.
    const week = boardPeriod('gate', Date.UTC(2026, 0, 21, 3));
    await submit(`gate:${week}`, e('g_alpha', 900));
    await submit(`s1/gate:${week}`, e('g_s1a', 800));
    await submit(`s1/gate:${week}`, e('g_s1b', 700));
    const rep = await (await server.fetch(`/settle?board=gate&period=${week}&world=s1`, { method: 'POST' })).json();
    expect(rep).toMatchObject({ worldId: 's1', board: 'gate', period: week, count: 2, sent: 2, skipped: false });
    expect((await rpc<{ settledAt: number }>('info', `gate:${week}`)).settledAt).toBe(0);
    const env = await server.getWorker<Env>().getEnv();
    let rows: { world_id: string; player_id: string }[] = [];
    for (let k = 0; k < 50 && rows.length < 2; k++) {
      rows = (await env.DB.prepare('SELECT world_id, player_id FROM board_snapshots WHERE board = ?1 AND period = ?2 ORDER BY world_id, rank')
        .bind('gate', week).all<{ world_id: string; player_id: string }>()).results;
      if (rows.length < 2) await new Promise(r => setTimeout(r, 100));
    }
    expect(rows).toEqual([{ world_id: 's1', player_id: 'g_s1a' }, { world_id: 's1', player_id: 'g_s1b' }]);
    const per = await env.DB.prepare('SELECT world_id, count FROM board_periods WHERE board = ?1 AND period = ?2').bind('gate', week).all();
    expect(per.results).toEqual([{ world_id: 's1', count: 2 }]);

    const objs = (await env.DB.prepare("SELECT world_id, name FROM world_objects WHERE ns = 'BOARD' AND name LIKE ?1 ORDER BY name")
      .bind(`%gate:${week}`).all<{ world_id: string; name: string }>()).results;
    expect(objs).toEqual([{ world_id: '', name: `gate:${week}` }, { world_id: 's1', name: `s1/gate:${week}` }]);
  });
});
