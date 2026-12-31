// Người ảo ra chợ: mỗi lượt cron 10 phút vài người ngẫu nhiên nhận hàng đã tới và giao hết kiện của phiên, để dãy sạp ở bản
// thử có hàng xóm. Người ảo không đi giành sạp của ai.
import { defaultContent, marketAutoPicks, marketView } from '@nxt/core';
import type { Env } from '../env';
import { eachLimit, virtualCmd } from './social';

const TICK_MARKET = 6;

export async function tickMarket(env: Env, now: number): Promise<number> {
  const rows = (await env.DB.prepare('SELECT id FROM virtual_players ORDER BY RANDOM() LIMIT ?1').bind(TICK_MARKET).all<{ id: string }>()).results;
  const o = { now, content: defaultContent() };
  const done = await eachLimit(rows, 3, async r => {
    const stub = env.PLAYER.get(env.PLAYER.idFromName(r.id));
    let s = await stub.peekState();
    const v = marketView(s, o);
    if (!v.unlocked) return 0;
    if (v.ready) { await virtualCmd(env, r.id, { kind: 'market_collect' }, s); s = await stub.peekState(); }
    const picks = marketAutoPicks(s, o);
    if (!picks.length) return 0;
    const res = await virtualCmd(env, r.id, { kind: 'market_assign', picks }, s);
    return res.ok ? picks.length : 0;
  });
  return done.reduce((a, n) => a + n, 0);
}
