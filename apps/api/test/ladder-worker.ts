// Worker cho ladder.test.ts: ArenaLadder thật (lớp con chỉnh được giờ), PlayerActor thật kèm mọi hook,
// bảng điểm giả ArenaTestBoard thay SeasonLeaderboard (để ArenaLadder nhập người cũ lúc dựng).
//   POST /board/seed?name=<bảng> [BoardSubmit]    -> ghi dòng bảng điểm cũ (gọi trước lần chạm ladder đầu tiên)
//   POST /ladder/<hàm> [đối số...]                -> gọi RPC của ArenaLadder 'main' (join, view, lock, resolve, board, daily, ...)
//   POST /ladder-clock { offset }                 -> dời giờ của ladder (ms cộng vào Date.now())
//   GET  /state?name=<người>, POST /cmd?name=&trust=1 -> PlayerActor
// /ladder/* và /ladder-clock nhận ?world= (thiếu là Alpha ''): bậc thang ladderName(cụm).
import { DurableObject } from 'cloudflare:workers';
import type { BoardEntry, BoardTeamResponse, CmdRequest } from '@nxt/core';
import type { Env } from '../src/env';
import type { BoardSubmit } from '../src/objects/SeasonLeaderboard';
import { ArenaLadder } from '../src/objects/ArenaLadder';
import { ladderName } from '../src/arena/ladder';

export { PlayerActor } from '../src/objects/PlayerActor';

/** ArenaLadder với giờ dời được (offset nằm trong bộ nhớ của instance). */
export class ArenaLadderTest extends ArenaLadder {
  private offset = 0;

  protected override now(): number {
    return Date.now() + this.offset;
  }

  async setOffset(ms: number): Promise<number> {
    this.offset = ms;
    return this.now();
  }

  async runAlarm(): Promise<void> {
    await this.alarm();
  }
}

export class ArenaTestBoard extends DurableObject<Env> {
  private rows = new Map<string, BoardSubmit>();

  async seed(rows: BoardSubmit[]): Promise<number> {
    for (const r of rows) this.rows.set(r.playerId, r);
    return this.rows.size;
  }

  async submit(e: BoardSubmit): Promise<number | null> {
    this.rows.set(e.playerId, e);
    return null;
  }

  async top(limit: number): Promise<BoardEntry[]> {
    return [...this.rows.values()].sort((a, b) => b.score - a.score || a.at - b.at).slice(0, limit).map((r, i) => ({
      rank: i + 1, playerId: r.playerId, name: r.name, score: r.score, at: r.at,
      ...(r.power !== undefined ? { power: r.power } : {}), ...(r.avatar ? { avatar: r.avatar } : {})
    }));
  }

  async near(): Promise<BoardEntry[]> { return []; }

  async team(playerId: string): Promise<BoardTeamResponse | null> {
    const r = this.rows.get(playerId);
    return r ? { playerId, name: r.name, power: r.power ?? 0, team: r.team ?? [] } : null;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const name = url.searchParams.get('name') ?? 'test';
    if (url.pathname === '/board/seed') {
      const board = env.BOARD.get(env.BOARD.idFromName(name)) as unknown as DurableObjectStub<ArenaTestBoard>;
      return Response.json(await board.seed(await request.json<BoardSubmit[]>()));
    }
    const ladder = env.LADDER.get(env.LADDER.idFromName(ladderName(url.searchParams.get('world') ?? ''))) as unknown as DurableObjectStub<ArenaLadderTest>;
    if (url.pathname === '/ladder-clock') {
      const { offset } = await request.json<{ offset: number }>();
      return Response.json(await ladder.setOffset(offset));
    }
    if (url.pathname.startsWith('/ladder/')) {
      const fn = url.pathname.slice('/ladder/'.length);
      const args = await request.json<unknown[]>();
      const target = ladder as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
      try {
        return Response.json({ ok: true, value: (await target[fn]!(...args)) ?? null });
      } catch (e) {
        return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    const stub = env.PLAYER.get(env.PLAYER.idFromName(name));
    if (url.pathname === '/state') return Response.json(await stub.getState());
    if (url.pathname === '/cmd') {
      const req = await request.json<CmdRequest>();
      return Response.json(await stub.command(req, { trustClient: url.searchParams.get('trust') === '1' }));
    }
    return new Response('không có route', { status: 404 });
  }
};
