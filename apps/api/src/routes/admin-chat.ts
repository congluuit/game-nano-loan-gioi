// /v1/admin/chat*. Đã qua adminCors, requireAdmin ở index.ts (gắn trước adminRoutes).
// Hợp đồng ở @nxt/core net-chat.ts (phần admin); việc ghi đều vào admin_audit.
//   GET    /v1/admin/chat?channel=world|recruit&room=1&before=<at ms> -> AdminChatPage. world gồm cả tin Hệ Thống; before là at của
//          tin cũ nhất đang hiện, trả tối đa một trang (100) tin cũ hơn, cũ trước. rooms là các phòng đang dùng kèm số online.
//   DELETE /v1/admin/chat/:channel/:id?room=  -> { ok: true }. Phòng đọc từ id (`<room>.<seq>`) nên room có thể bỏ; tin system gửi
//          channel world cũng được (cùng DO); chat riêng channel dm, id `dm.<seq>.<a>~<b>`. 404 không thấy. Audit chat_delete;
//          báo cáo của tin đó thành handled.
//   POST   /v1/admin/chat/mute { playerId, minutes, reason? } -> { ok: true, until }. minutes 0 là gỡ (audit chat_unmute), lớn
//          hơn 0 là cấm tới now + minutes (audit chat_mute, báo cáo nhắm người đó thành handled). Tối đa 525 600 phút (một năm).
//          Socket đang mở ở mọi phòng Thế Giới và các hội thoại riêng gần đây nhận cấm ngay.
//   GET    /v1/admin/chat/mutes  -> Array<{ playerId, name?, until, reason? }> người đang bị cấm (đề xuất thêm kiểu vào net-chat.ts).
//   GET    /v1/admin/chat/reports -> AdminChatReport[] (chưa xử lý trước, mới trước, tối đa 200).
//   POST   /v1/admin/chat/system { text } -> { ok: true, rooms }. Tin Hệ Thống tay tới mọi phòng (không tính giới hạn). Audit chat_system.
//   POST   /v1/admin/chat/say { ids?, count?, text?, topic?, room? } -> { done, failed }. Chỉ dev, staging (virtualBlocked): người
//          ảo nói ở kênh world (ids cho sẵn, không thì chọn ngẫu nhiên count người, mặc định 1). Audit chat_say.
//   GET    /v1/admin/chat/virtual, PUT { perTick } -> { perTick }: số người ảo nói mỗi lượt cron (KV chat:virtual). Audit chat_virtual.
// Bộ chọn máy chủ: query server=<id> chọn cụm chat của máy chủ đó (worldOfServer) cho GET trang tin, báo cáo, DELETE
// tin (đánh dấu báo cáo đúng cụm), POST system (không có server thì Hệ Thống gửi mọi cụm đang chạy); không có server là cụm Alpha
// (báo cáo thì mọi cụm). Cấm chat gửi tới cụm của người bị cấm (roleServer). Danh sách cấm lọc người của máy chủ đó (roles, không
// có dòng là Alpha); say chỉ chọn người ảo của máy chủ đó (ids của máy chủ khác vào failed), mỗi người nói ở cụm của mình. Không có
// server thì danh sách cấm và say như trước (mọi máy chủ). virtual (số người ảo nói mỗi lượt cron) vẫn chung.
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AdminChatPage } from '@nxt/core';
import { onlineWorldChat } from '@nxt/data';
import type { AppEnv } from '../env';
import { writeAudit } from '../admin/audit';
import { bad, checkInt, checkPlayerId, checkText, jsonBody } from '../admin/validate';
import { HUB_ROOM, parseMsgId } from '../chat/core';
import { listMutes, listReports, markReports, setMute } from '../chat/store';
import { virtualBlocked } from '../virtual/gate';
import { readWorldChatVirtual, virtualWorldSay, writeWorldChatVirtual } from '../virtual/world-chat';
import { dmStub, worldStub } from './chat';
import { serverQuery } from '../admin/server-filter';
import { listServers, roleServer, worldOfServer } from '../servers/registry';

export const adminChatRoutes = new Hono<AppEnv>();

const actor = (c: Context<AppEnv>) => c.var.adminEmail ?? 'unknown';
/** Một năm. */
export const MUTE_MAX_MINUTES = 525_600;
const DM_MUTE_FANOUT = 50;

/** Cụm chat theo query server (rỗng là cụm Alpha, như trước đây). */
const worldOfQuery = async (c: Context<AppEnv>) => {
  const server = serverQuery(c);
  return server ? worldOfServer(c.env, server) : '';
};

const roomOf = (raw: string | undefined): number => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= onlineWorldChat.maxRooms ? n : HUB_ROOM;
};

adminChatRoutes.get('/admin/chat', async c => {
  const channel = c.req.query('channel') === 'recruit' ? 'recruit' : 'world';
  const room = roomOf(c.req.query('room'));
  const b = Number(c.req.query('before'));
  const before = Number.isFinite(b) && b > 0 ? b : undefined;
  const world = await worldOfQuery(c);
  const [messages, rooms] = await Promise.all([worldStub(c.env, room, world).page(channel, before), worldStub(c.env, HUB_ROOM, world).roomStats()]);
  const out: AdminChatPage = { messages, rooms };
  return c.json(out);
});

adminChatRoutes.get('/admin/chat/reports', async c => {
  const server = serverQuery(c);
  return c.json(await listReports(c.env.DB, 200, server ? await worldOfServer(c.env, server) : undefined));
});

adminChatRoutes.get('/admin/chat/mutes', async c => c.json(await listMutes(c.env.DB, Date.now(), 200, serverQuery(c))));

adminChatRoutes.delete('/admin/chat/:channel/:id', async c => {
  const channel = c.req.param('channel');
  const id = c.req.param('id');
  const ref = parseMsgId(id);
  if (!ref) bad('Id tin không hợp lệ');
  if ((ref.kind === 'dm') !== (channel === 'dm')) bad('Kênh không khớp id tin');
  let ok: boolean;
  /** Cụm của tin phòng (id phòng `<phòng>.<seq>` trùng giữa các cụm); tin riêng không theo cụm. */
  let world: string | undefined;
  if (ref.kind === 'room') {
    // id đã ghi phòng; room trong query chỉ để đối chiếu.
    const q = c.req.query('room');
    if (q && roomOf(q) !== ref.room) bad('Phòng không khớp id tin');
    if (ref.room > onlineWorldChat.maxRooms) bad('Phòng không hợp lệ');
    world = await worldOfQuery(c);
    ok = await worldStub(c.env, ref.room, world).remove(ref.seq);
  } else {
    ok = await dmStub(c.env, ref.a, ref.b).remove(ref.seq);
  }
  if (!ok) return c.json({ error: 'Không thấy tin này' }, 404);
  await markReports(c.env.DB, { msgId: id, ...(world === undefined ? {} : { worldId: world }) });
  await writeAudit(c.env.DB, actor(c), 'chat_delete', id, { channel }, { serverId: serverQuery(c) });
  return c.json({ ok: true });
});

adminChatRoutes.post('/admin/chat/mute', async c => {
  const b = await jsonBody(c.req);
  const playerId = checkPlayerId(b['playerId']);
  const minutes = checkInt(b['minutes'], 'minutes', 0, MUTE_MAX_MINUTES);
  const reason = checkText(b['reason'], 'reason', 200, false);
  const now = Date.now();
  const until = minutes > 0 ? now + minutes * 60_000 : 0;
  await setMute(c.env.DB, playerId, until, reason, actor(c), now);
  const role = await roleServer(c.env, playerId);
  await worldStub(c.env, HUB_ROOM, role.worldId).muteAll(playerId, until, now);
  const { results } = await c.env.DB.prepare('SELECT other_id FROM dm_threads WHERE player_id = ?1 ORDER BY last_at DESC LIMIT ?2')
    .bind(playerId, DM_MUTE_FANOUT).all<{ other_id: string }>();
  await Promise.all(results.map(async r => {
    try {
      const [a, z] = playerId < r.other_id ? [playerId, r.other_id] : [r.other_id, playerId];
      await dmStub(c.env, a, z).mute(playerId, until);
    } catch (e) {
      console.error('admin chat mute dm', e);
    }
  }));
  if (until) await markReports(c.env.DB, { targetId: playerId });
  await writeAudit(c.env.DB, actor(c), until ? 'chat_mute' : 'chat_unmute', playerId, { minutes, reason, until }, { serverId: role.serverId });
  return c.json({ ok: true, until });
});

adminChatRoutes.post('/admin/chat/system', async c => {
  const b = await jsonBody(c.req);
  const text = checkText(b['text'], 'text', 300, true);
  const server = serverQuery(c);
  const worlds = server
    ? [await worldOfServer(c.env, server)]
    : [...new Set((await listServers(c.env)).filter(s => !['merged', 'closed', 'wiping'].includes(s.status)).map(s => s.worldId))];
  if (!worlds.length) worlds.push('');
  let rooms = 0;
  for (const w of worlds) rooms += await worldStub(c.env, HUB_ROOM, w).systemAll(text);
  await writeAudit(c.env.DB, actor(c), 'chat_system', 'world', { text, rooms, worlds }, { serverId: server });
  return c.json({ ok: true, rooms });
});

adminChatRoutes.post('/admin/chat/say', async c => {
  const why = virtualBlocked(c.env);
  if (why) return c.json({ error: why, code: 'virtual_off' }, 403);
  const b = await jsonBody(c.req);
  const ids = Array.isArray(b['ids']) ? b['ids'].filter((x): x is string => typeof x === 'string').slice(0, 100) : undefined;
  const count = b['count'] !== undefined ? checkInt(b['count'], 'count', 1, 100) : 1;
  const text = checkText(b['text'], 'text', onlineWorldChat.maxLen * 4, false) || undefined;
  const topic = checkText(b['topic'], 'topic', 32, false) || undefined;
  const room = b['room'] !== undefined ? checkInt(b['room'], 'room', 1, onlineWorldChat.maxRooms) : HUB_ROOM;
  const server = serverQuery(c);
  const res = await virtualWorldSay(c.env, { ids, count, text, topic, room, ...(server ? { serverId: server } : {}) }, Date.now());
  await writeAudit(c.env.DB, actor(c), 'chat_say', `room:${room}`, { ids: ids?.length ?? 0, count, text, topic, done: res.done.length, failed: res.failed.length }, { serverId: server });
  return c.json(res);
});

adminChatRoutes.get('/admin/chat/virtual', async c => c.json(await readWorldChatVirtual(c.env)));

adminChatRoutes.put('/admin/chat/virtual', async c => {
  const b = await jsonBody(c.req);
  const perTick = checkInt(b['perTick'], 'perTick', 0, 50);
  const cfg = await writeWorldChatVirtual(c.env, { perTick });
  await writeAudit(c.env.DB, actor(c), 'chat_virtual', 'virtual', cfg);
  return c.json(cfg);
});
