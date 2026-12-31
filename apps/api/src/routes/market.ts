// Route Chợ Phiên. Sau requireSession, banCheck, rateLimitRead (index.ts). Giao kiện, giành, trông hộ đi qua lệnh (hooks/market.ts).
//   GET /v1/market/street -> { items: MarketNeighbor[] }  hàng xóm gần lực chiến, bạn bè, người đang nợ
import { defaultContent, marketStall, marketView } from '@nxt/core';
import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { FriendsDb } from '../friends/store';
import { MarketDb } from '../market/store';
import { errorJson } from './errors';

export const marketRoutes = new Hono<AppEnv>();

marketRoutes.get('/market/street', async c => {
  const me = c.var.playerId;
  const off = c.env.ENV_NAME === 'dev' ? Number(c.env.DEV_NOW_OFFSET_MS ?? 0) || 0 : 0;
  const o = { now: Date.now() + off, content: defaultContent() };
  const state = await c.env.PLAYER.get(c.env.PLAYER.idFromName(me)).peekState();
  const v = marketView(state, o);
  if (!v.unlocked) return errorJson(c, 403, `Chợ Phiên ${v.label.toLowerCase()}`);
  const items = await new MarketDb(c.env, o.now).street(me, c.var.worldId, {
    session: v.session.id, power: marketStall(state, o).power, friends: await new FriendsDb(c.env.DB, o.now).friendIds(me),
    debtors: v.debts.filter(d => !d.used).map(d => d.by)
  });
  return c.json({ items });
});
