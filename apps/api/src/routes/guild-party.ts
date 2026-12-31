// Liên Hoan Bang. Giao thức ở @nxt/core party/room.ts, phòng ở objects/GuildPartyActor.ts.
//   POST /v1/guild/party/ticket  (có phiên) -> PartyTicket, vé ngắn hạn như chat bang nhưng khác tiền tố chữ ký
//   POST /v1/guild/party/dev     (dev, staging) { speed, min, once, extras } -> mở ngay một buổi thử
//   GET  /v1/guildparty?ticket=  WebSocket, kiểm vé rồi chuyển vào phòng
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { PartyTicket } from '@nxt/core';
import { onlineGuildChat } from '@nxt/data';
import type { AppEnv } from '../env';
import { partyStub } from '../guild-party';
import { guildName } from '../names';
import { chatSecret, PARTY_TICKET_PREFIX, signTicket, verifyTicket } from '../objects/guild-chat-ticket';
import type { PartyDevOpts } from '../objects/GuildPartyActor';
import { errorJson } from './errors';

export const guildPartyRoutes = new Hono<AppEnv>();
export const guildPartyWsRoutes = new Hono<AppEnv>();

async function myGuild(c: Context<AppEnv>): Promise<string> {
  const id = c.get('playerId');
  const guildId = (await c.env.PLAYER.get(c.env.PLAYER.idFromName(id)).peekState()).guild?.id ?? '';
  return guildId && (await c.env.GUILD.get(c.env.GUILD.idFromName(guildName(guildId))).memberOf(id)) ? guildId : '';
}

guildPartyRoutes.post('/guild/party/ticket', async c => {
  const guildId = await myGuild(c);
  if (!guildId) return errorJson(c, 403, 'Bạn chưa ở bang nào');
  const expiresAt = Date.now() + onlineGuildChat.ticketSeconds * 1000;
  const ticket = await signTicket(chatSecret(c.env), { p: c.get('playerId'), g: guildId, n: '', a: '', e: expiresAt }, PARTY_TICKET_PREFIX);
  const u = new URL(c.req.url);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.pathname = '/v1/guildparty';
  u.search = `?ticket=${encodeURIComponent(ticket)}`;
  const out: PartyTicket = { ticket, url: u.toString(), expiresAt };
  return c.json(out);
});

guildPartyRoutes.post('/guild/party/dev', async c => {
  if (c.env.ENV_NAME !== 'dev' && c.env.ENV_NAME !== 'staging') return errorJson(c, 403, 'Chỉ dùng ở dev và staging');
  const party = partyStub(c.env, await myGuild(c));
  if (!party) return errorJson(c, 403, 'Bạn chưa ở bang nào');
  const body = await c.req.json<PartyDevOpts>().catch((): PartyDevOpts => ({}));
  return c.json(await party.devStart(body ?? {}));
});

guildPartyWsRoutes.get('/guildparty', async c => {
  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') return errorJson(c, 426, 'Cần mở bằng WebSocket');
  const v = await verifyTicket(chatSecret(c.env), c.req.query('ticket') ?? '', Date.now(), PARTY_TICKET_PREFIX);
  if (!v.ok) return c.json({ error: v.error === 'expired' ? 'Vé vào tiệc hết hạn' : 'Vé vào tiệc không hợp lệ', code: v.error }, 401);
  const party = partyStub(c.env, v.payload.g);
  if (!party) return errorJson(c, 503, 'Phòng tiệc chưa mở');
  const headers = new Headers(c.req.raw.headers);
  headers.set('X-Party-Player', v.payload.p);
  headers.set('X-Party-Guild', v.payload.g);
  return party.fetch(new Request(c.req.url, { headers }));
});
