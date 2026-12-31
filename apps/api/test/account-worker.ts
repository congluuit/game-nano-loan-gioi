// Worker tối thiểu cho account.test.ts: đăng nhập khách thật (better-auth trên D1), /v1/account sau requireSession,
// PlayerActor thật, và vài đường chỉ cho test:
//   POST /test/cron?now=<ms>&guild=1        -> AccountCronReport   (guild=1: cấp leaveGuild giả, ghi lại vào /test/left)
//   GET  /test/left                         -> { playerId, guildId }[]
//   POST /test/cmd?name=<id> (CmdRequest)   -> CmdResponse (trust)  để tạo state có dữ liệu
//   POST /test/wipe-probe?name=<id>         -> { tables, alarm, keys }  thử wipePlayer trên DO dò riêng
import { Hono } from 'hono';
import { DurableObject } from 'cloudflare:workers';
import type { CmdRequest } from '@nxt/core';
import type { AppEnv, Env } from '../src/env';
import { authRoutes, requireSession } from '../src/auth';
import { accountRoutes } from '../src/routes/account';
import { accountCronDeps, runAccountDeletions } from '../src/cron/account';
import { wipePlayer } from '../src/objects/player-wipe';

export { PlayerActor } from '../src/objects/PlayerActor';

/** DO dò: có bảng riêng, khóa KV và alarm, rồi gọi wipePlayer và báo còn lại gì. */
export class WipeProbe extends DurableObject<Env> {
  async run(): Promise<{ before: string[]; tables: string[]; alarm: number | null; keys: number }> {
    const sql = this.ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS a (x INTEGER)');
    sql.exec('CREATE TABLE IF NOT EXISTS b (y TEXT)');
    sql.exec('INSERT INTO a VALUES (1)');
    await this.ctx.storage.put('k', 1);
    await this.ctx.storage.setAlarm(Date.now() + 3_600_000);
    const before = listTables(sql);
    await wipePlayer(this.ctx.storage);
    return { before, tables: listTables(sql), alarm: await this.ctx.storage.getAlarm(), keys: (await this.ctx.storage.list()).size };
  }

  override async alarm(): Promise<void> {}
}

function listTables(sql: SqlStorage): string[] {
  return sql
    .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT LIKE 'sqlite%' ORDER BY name")
    .toArray()
    .map(r => r.name);
}

type TestEnv = Env & { PROBE: DurableObjectNamespace<WipeProbe> };

const left: { playerId: string; guildId: string }[] = [];
const app = new Hono<AppEnv>();
app.route('/v1/auth', authRoutes);
app.use('/v1/account', requireSession);
app.use('/v1/account/*', requireSession);
app.route('/v1', accountRoutes);

app.post('/test/cron', async c => {
  const now = Number(c.req.query('now'));
  const guild = c.req.query('guild') === '1';
  const deps = accountCronDeps(c.env, guild ? { leaveGuild: async (playerId, guildId) => { left.push({ playerId, guildId }); } } : undefined);
  return c.json(await runAccountDeletions(now, deps));
});
app.get('/test/left', c => c.json(left));
app.post('/test/cmd', async c => {
  const stub = c.env.PLAYER.get(c.env.PLAYER.idFromName(c.req.query('name') ?? ''));
  return c.json(await stub.command(await c.req.json<CmdRequest>(), { trustClient: true }));
});
app.post('/test/wipe-probe', async c => {
  const env = c.env as TestEnv;
  return c.json(await env.PROBE.get(env.PROBE.idFromName(c.req.query('name') ?? 'probe')).run());
});

export default app;
