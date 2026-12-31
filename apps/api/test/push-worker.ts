// Worker tối thiểu cho push.test.ts: đăng nhập khách thật, /v1/push/* sau requireSession, và đường chỉ cho test:
//   POST /test/schedule?name=<id>&now=<ms>  { state }      -> { alarm, memo }       schedulePush trên DO dò PushProbe
//   POST /test/alarm?name=<id>&now=<ms>     { state }      -> { alarm, memo, sent }  onPushAlarm với fetch giả (ghi lại)
//   POST /test/broadcast?now=<ms>&perRun=<n>               -> BroadcastReport kèm sent (fetch giả)
//   GET  /test/quota?name=<id>                             -> { day, sent }
// fetch giả trả 201 cho mọi endpoint web push, trừ endpoint kết thúc bằng /gone trả 410.
import { Hono } from 'hono';
import { DurableObject } from 'cloudflare:workers';
import type { PlayerState } from '@nxt/core';
import type { AppEnv, Env } from '../src/env';
import { authRoutes, requireSession } from '../src/auth';
import { pushRoutes } from '../src/routes/push';
import { onPushAlarm, schedulePush } from '../src/objects/player-push';
import { runPushBroadcast } from '../src/push/broadcast';

const sentLog: string[] = [];
const fakeFetch = async (url: string): Promise<Response> => {
  sentLog.push(url);
  return new Response('', { status: url.endsWith('/gone') ? 410 : 201 });
};

export class PushProbe extends DurableObject<Env> {
  private deps(name: string, now: number) {
    return { env: this.env, storage: this.ctx.storage, playerId: name, now, send: { fetch: fakeFetch } };
  }

  async schedule(name: string, now: number, state: PlayerState) {
    await schedulePush(this.deps(name, now), state);
    return { alarm: await this.ctx.storage.getAlarm(), memo: await this.ctx.storage.get('push:memo') };
  }

  async fire(name: string, now: number, state: PlayerState) {
    const before = sentLog.length;
    await onPushAlarm(this.deps(name, now), state);
    return { alarm: await this.ctx.storage.getAlarm(), memo: await this.ctx.storage.get('push:memo'), sent: sentLog.slice(before) };
  }

  /** Quên bộ nhớ đệm lựa chọn (giả lập 10 phút trôi qua). */
  async forgetCfg() {
    await this.ctx.storage.delete('push:cfg');
  }

  override async alarm(): Promise<void> {}
}

type TestEnv = Env & { PROBE: DurableObjectNamespace<PushProbe> };

const app = new Hono<AppEnv>();
app.route('/v1/auth', authRoutes);
app.use('/v1/push/*', requireSession);
app.route('/v1', pushRoutes);

const probe = (env: Env, name: string) => (env as TestEnv).PROBE.get((env as TestEnv).PROBE.idFromName(name));

app.post('/test/schedule', async c => {
  const name = c.req.query('name')!;
  const { state } = await c.req.json<{ state: PlayerState }>();
  if (c.req.query('forget') === '1') await probe(c.env, name).forgetCfg();
  return c.json(await probe(c.env, name).schedule(name, Number(c.req.query('now')), state));
});
app.post('/test/alarm', async c => {
  const name = c.req.query('name')!;
  const { state } = await c.req.json<{ state: PlayerState }>();
  return c.json(await probe(c.env, name).fire(name, Number(c.req.query('now')), state));
});
app.post('/test/broadcast', async c => {
  const before = sentLog.length;
  const perRun = c.req.query('perRun');
  const rep = await runPushBroadcast(c.env, Number(c.req.query('now')), { fetch: fakeFetch, ...(perRun ? { perRun: Number(perRun) } : {}) });
  return c.json({ ...rep, sentUrls: sentLog.slice(before) });
});
app.get('/test/quota', async c => {
  const row = await c.env.DB.prepare('select day, sent from push_prefs where player_id = ?1').bind(c.req.query('name')).first();
  return c.json(row ?? {});
});

export default app;
