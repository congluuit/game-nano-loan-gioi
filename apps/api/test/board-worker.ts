// Worker tối thiểu cho leaderboard.test.ts: SeasonLeaderboard, PlayerActor (hook gửi điểm, nhận thư), route bảng xếp hạng và
// vài lối gọi RPC thẳng cho test. Không kéo better-auth: X-Dev-Player gắn playerId như requireSession bản dev.
//   GET  /v1/board/:board, /v1/board/:board/team/:id         (routes/leaderboard.ts)
//   POST /rpc/submit?name=<board:period> (BoardSubmit)       -> { rank }
//   GET  /rpc/<top|rankOf|around|near|team|info|close>?name= -> kết quả RPC
//   POST /settle?board=&period=&now=                         -> SettleReport hoặc { error }
//   GET  /state?name=, POST /cmd?name=&trust=1               (PlayerActor như actor-worker.ts)
// Route nhận cụm qua header X-World (thiếu là Alpha ''); /settle nhận &world=; name của /rpc là tên DO đầy đủ.
import { Hono } from 'hono';
import type { CmdRequest } from '@nxt/core';
import type { BoardId } from '@nxt/data';
import type { AppEnv } from '../src/env';
import { leaderboardRoutes } from '../src/routes/leaderboard';
import { onError } from '../src/routes/errors';
import { settleBoard } from '../src/objects/board-settle';
import type { BoardSubmit } from '../src/objects/board-core';

export { PlayerActor } from '../src/objects/PlayerActor';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';

const app = new Hono<AppEnv>();
app.onError(onError);

const board = (c: { env: AppEnv['Bindings']; req: { query(k: string): string | undefined } }) =>
  c.env.BOARD.get(c.env.BOARD.idFromName(c.req.query('name') ?? 'tower:forever'));

app.use('/v1/*', async (c, next) => {
  c.set('playerId', c.req.header('X-Dev-Player') ?? '');
  c.set('worldId', c.req.header('X-World') ?? '');
  await next();
});
app.route('/v1', leaderboardRoutes);

app.post('/rpc/submit', async c => c.json({ rank: await board(c).submit(await c.req.json<BoardSubmit>()) }));
app.get('/rpc/top', async c => c.json(await board(c).top(Number(c.req.query('n') ?? 100))));
app.get('/rpc/rankOf', async c => c.json(await board(c).rankOf(c.req.query('id') ?? '')));
app.get('/rpc/around', async c => c.json(await board(c).around(c.req.query('id') ?? '', Number(c.req.query('n') ?? 2))));
app.get('/rpc/near', async c => c.json(await board(c).near(Number(c.req.query('score')), Number(c.req.query('n') ?? 3), (c.req.query('exclude') ?? '').split(',').filter(Boolean))));
app.get('/rpc/team', async c => c.json(await board(c).team(c.req.query('id') ?? '')));
app.get('/rpc/info', async c => c.json(await board(c).info()));
app.get('/rpc/close', async c => c.json(await board(c).close()));

app.post('/settle', async c => {
  try {
    return c.json(await settleBoard(c.env, c.req.query('board') as BoardId, c.req.query('period') ?? '', Number(c.req.query('now') ?? Date.now()),
      c.req.query('world') ?? ''));
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) });
  }
});

const player = (c: { env: AppEnv['Bindings']; req: { query(k: string): string | undefined } }) =>
  c.env.PLAYER.get(c.env.PLAYER.idFromName(c.req.query('name') ?? 'test'));
app.get('/state', async c => c.json(await player(c).getState()));
app.post('/cmd', async c => c.json(await player(c).command(await c.req.json<CmdRequest>(), { trustClient: c.req.query('trust') === '1' })));

export default app;
