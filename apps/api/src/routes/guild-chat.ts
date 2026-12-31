// Chat bang. Hợp đồng ở @nxt/core net-guild.ts (phần chat), giao thức ở
// objects/guild-chat.ts.
//   guildChatTicketRoutes: POST /v1/guild/chat/ticket (sau requireSession) -> GuildChatTicket. Kiểm người gọi đang ở bang
//     (state.guild.id qua PlayerActor.peekState, cộng GuildActor.memberOf), ký vé HMAC bằng AUTH_SECRET
//     (objects/guild-chat-ticket.ts) gồm playerId, guildId, tên, ảnh đại diện, hạn onlineGuildChat.ticketSeconds.
//     Riêng ENV_NAME dev: người chưa có bang gửi kèm header X-Dev-Guild: <id> để thử (state.guild.id có thì luôn thắng).
//   guildChatWsRoutes:     GET /v1/guildchat?ticket= (không qua requireSession) kiểm vé rồi chuyển yêu cầu nâng cấp vào
//     GuildActor g:<guildId>. Vé sai 401, hết hạn 401 { code: 'expired' } (client xin vé mới), không phải WebSocket 426.
// index.ts gắn ticket trước guildRoutes để không rơi vào route bắt mọi /guild/* của api-guild.
// Cách client nối (game-guild):
//   1. const t = await POST /v1/guild/chat/ticket (Bearer)  -> { ticket, url, expiresAt }
//   2. const ws = new WebSocket(t.url) trong vòng ticketSeconds giây (vé dùng lại được tới khi hết hạn).
//   3. Nhận { t: 'hello', messages, online }; gửi { t: 'send', text, nonce } hay { t: 'sticker', sticker, nonce };
//      giữ kết nối bằng '{"t":"ping"}' mỗi 30 giây.
//   4. Đóng bất thường thì xin vé mới rồi nối lại (lùi dần 1, 2, 4... tối đa 30 giây); đóng mã 4001 là đã rời bang, không nối lại.
import { Hono } from 'hono';
import type { GuildChatTicket } from '@nxt/core';
import { onlineGuildChat } from '@nxt/data';
import type { AppEnv } from '../env';
import { guildName } from '../names';
import { chatSecret, signTicket, verifyTicket } from '../objects/guild-chat-ticket';
import { errorJson } from './errors';

export const guildChatTicketRoutes = new Hono<AppEnv>();

guildChatTicketRoutes.post('/guild/chat/ticket', async c => {
  const playerId = c.get('playerId');
  const state = await c.env.PLAYER.get(c.env.PLAYER.idFromName(playerId)).peekState();
  // Chỉ dev: header X-Dev-Guild cho người chưa có bang thử chat khi guild_sync chưa chạy (cùng kiểu X-Dev-Player).
  const devGuild = c.env.ENV_NAME === 'dev' ? c.req.header('X-Dev-Guild') : undefined;
  const guildId = state.guild?.id || (devGuild && /^[a-zA-Z0-9_-]{1,64}$/.test(devGuild) ? devGuild : '');
  if (!guildId) return errorJson(c, 403, 'Bạn chưa ở bang nào');
  const guild = c.env.GUILD.get(c.env.GUILD.idFromName(guildName(guildId)));
  // Ghép: GuildActor là nguồn thật về thành viên; state.guild.id có thể chậm một nhịp sau khi bị đuổi. Dev thử bằng X-Dev-Guild.
  const member = await guild.memberOf(playerId);
  if (!member && !devGuild) return errorJson(c, 403, 'Bạn không còn ở bang này');
  const name = member?.name || state.profile.name || 'Vô danh';
  const now = Date.now();
  const expiresAt = now + onlineGuildChat.ticketSeconds * 1000;
  const ticket = await signTicket(chatSecret(c.env), { p: playerId, g: guildId, n: name, a: state.profile.avatar ?? '', e: expiresAt });
  const u = new URL(c.req.url);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.pathname = '/v1/guildchat';
  u.search = `?ticket=${encodeURIComponent(ticket)}`;
  const out: GuildChatTicket = { ticket, url: u.toString(), expiresAt };
  return c.json(out);
});

export const guildChatWsRoutes = new Hono<AppEnv>();

guildChatWsRoutes.get('/guildchat', async c => {
  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') return errorJson(c, 426, 'Cần mở bằng WebSocket');
  const v = await verifyTicket(chatSecret(c.env), c.req.query('ticket') ?? '', Date.now());
  if (!v.ok) {
    return c.json({ error: v.error === 'expired' ? 'Vé chat hết hạn' : 'Vé chat không hợp lệ', code: v.error }, 401);
  }
  const { p, g, n, a } = v.payload;
  const headers = new Headers(c.req.raw.headers);
  headers.set('X-Chat-Player', p);
  headers.set('X-Chat-Name', encodeURIComponent(n));
  headers.set('X-Chat-Avatar', encodeURIComponent(a));
  const res = await c.env.GUILD.get(c.env.GUILD.idFromName(guildName(g))).fetch(new Request(c.req.url, { headers }));
  // Trả nguyên phản hồi 101 (header của phản hồi WebSocket không sửa được nên không bọc lại).
  return res;
});
