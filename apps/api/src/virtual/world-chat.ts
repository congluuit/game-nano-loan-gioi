// Người ảo nói ở kênh Thế Giới (phần chat thế giới của virtual/**). Chỉ dev, staging
// (virtualBlocked). Người ảo không có socket: nói qua WorldChat.postAs (cùng luật tốc độ, lặp, lọc, độ dài như socket).
//   - tickWorldChat: virtual/tick.ts gọi mỗi lượt cron 10 phút; perTick người ảo chọn ngẫu nhiên nói một câu ở phòng 1 (perTick đọc
//     KV CHAT_VIRTUAL_KEY, thiếu thì onlineWorldChat.virtualPerTick).
//   - virtualWorldSay: route admin POST /v1/admin/chat/say (nói thay: câu cho sẵn hay câu kịch bản).
//   - Câu: trộn worldChatText.virtualWorld (câu riêng cho kênh Thế Giới, packages/data online/worldchat.vi.json) với các chủ đề
//     onlineWorldChat.virtualTopics của text/virtual_chat.vi.json (virtual/social.ts virtualLine), {hero} thay tên tướng.
//   -: mỗi người ảo nói ở phòng của cụm mình (roles.world_id, thiếu dòng là Alpha; tên DO worldName(cụm, roomName)).
//     serverId (admin đang chọn máy chủ) thì chỉ người ảo của máy chủ đó: chọn ngẫu nhiên trong máy chủ, ids của máy chủ khác vào
//     failed. Người ảo chưa có dòng roles tính là của Alpha.
import type { PlayerState, VirtualFail } from '@nxt/core';
import { heroes, heroOrder, onlineWorldChat, worldChatText } from '@nxt/data';
import { ALPHA_SERVER_ID } from '@nxt/core';
import type { Env } from '../env';
import { HUB_ROOM, roomName } from '../chat/core';
import { worldName } from '../names';
import type { ChatWho } from '../chat/ticket';
import { virtualBlocked } from './gate';
import { virtualLine } from './social';

export const CHAT_VIRTUAL_KEY = 'chat:virtual';

export interface WorldChatVirtualConfig {
  perTick: number;
}

export async function readWorldChatVirtual(env: Env): Promise<WorldChatVirtualConfig> {
  try {
    const raw = await env.CONTENT.get<Partial<WorldChatVirtualConfig>>(CHAT_VIRTUAL_KEY, 'json');
    const n = raw?.perTick;
    if (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 50) return { perTick: n };
  } catch (e) {
    console.error('chat:virtual hỏng', e);
  }
  return { perTick: onlineWorldChat.virtualPerTick };
}

export async function writeWorldChatVirtual(env: Env, cfg: WorldChatVirtualConfig): Promise<WorldChatVirtualConfig> {
  const clean = { perTick: Math.max(0, Math.min(50, Math.floor(cfg.perTick))) };
  await env.CONTENT.put(CHAT_VIRTUAL_KEY, JSON.stringify(clean));
  return clean;
}

const heroNames = heroOrder.map(id => heroes[id]?.name).filter((n): n is string => !!n);
const pick = <T>(xs: readonly T[], rand: () => number): T => xs[Math.floor(rand() * xs.length) % xs.length]!;

/** Một câu cho kênh Thế Giới (topic có thì theo chủ đề đó của virtual_chat.vi.json). */
export function worldLine(topic: string | undefined, rand: () => number = Math.random): string {
  if (topic) return virtualLine(topic, [], rand)?.text ?? '';
  const own = worldChatText.virtualWorld;
  const topics = onlineWorldChat.virtualTopics;
  // Nửa câu riêng của kênh Thế Giới, nửa câu theo chủ đề chung.
  if (own.length && (rand() < 0.5 || !topics.length)) {
    return pick(own, rand).replace(/\{hero\}/g, () => (heroNames.length ? pick(heroNames, rand) : 'tướng mới'));
  }
  return virtualLine(pick(topics, rand), [], rand)?.text ?? '';
}

type Row = { id: string; name: string };

async function whoOfVirtual(env: Env, r: Row): Promise<ChatWho> {
  let state: PlayerState | null = null;
  try {
    state = await env.PLAYER.get(env.PLAYER.idFromName(r.id)).peekState();
  } catch {
    state = null;
  }
  const code = await env.DB.prepare('SELECT code FROM player_card WHERE player_id = ?1').bind(r.id).first<{ code: string }>().catch(() => null);
  return {
    p: r.id, n: (state?.profile.name || r.name).slice(0, 40), a: state?.profile.avatar ?? '', f: state?.profile.frame ?? '', c: code?.code ?? '', m: 0
  };
}

export interface WorldSayBody {
  ids?: string[];
  count?: number;
  text?: string;
  topic?: string;
  room?: number;
  /** Chỉ người ảo của máy chủ này (rỗng hay thiếu là mọi máy chủ). */
  serverId?: string;
}

/** Mệnh đề: v.id thuộc máy chủ ở tham số p (không có dòng roles là Alpha). */
const inServer = (p: string) =>
  `(v.id IN (SELECT role_id FROM roles WHERE server_id = ${p}) OR (${p} = '${ALPHA_SERVER_ID}' AND NOT EXISTS (SELECT 1 FROM roles WHERE role_id = v.id)))`;

/** Người ảo nói ở kênh world (mỗi người một câu, chạy nối tiếp để không vấp luật tốc độ chung). */
export async function virtualWorldSay(env: Env, b: WorldSayBody, now: number): Promise<{ done: string[]; failed: VirtualFail[] }> {
  let rows: Row[];
  const server = b.serverId ?? '';
  if (b.ids?.length) {
    const sql = `SELECT v.id, v.name FROM virtual_players v WHERE v.id IN (SELECT value FROM json_each(?1))${server ? ` AND ${inServer('?2')}` : ''}`;
    const stmt = env.DB.prepare(sql);
    const { results } = await (server ? stmt.bind(JSON.stringify(b.ids), server) : stmt.bind(JSON.stringify(b.ids))).all<Row>();
    rows = results;
  } else {
    const n = Math.max(1, b.count ?? 1);
    const { results } = server
      ? await env.DB.prepare(`SELECT v.id, v.name FROM virtual_players v WHERE ${inServer('?2')} ORDER BY RANDOM() LIMIT ?1`).bind(n, server).all<Row>()
      : await env.DB.prepare('SELECT id, name FROM virtual_players ORDER BY RANDOM() LIMIT ?1').bind(n).all<Row>();
    rows = results;
  }
  const missing = server ? `Không phải người ảo của máy chủ ${server}` : 'Không phải người ảo';
  const failed: VirtualFail[] = (b.ids ?? []).filter(id => !rows.some(r => r.id === id)).map(id => ({ id, error: missing }));
  const done: string[] = [];
  const worlds = new Map<string, string>();
  if (rows.length) {
    try {
      const { results } = await env.DB.prepare('SELECT role_id AS id, world_id AS w FROM roles WHERE role_id IN (SELECT value FROM json_each(?1))')
        .bind(JSON.stringify(rows.map(r => r.id))).all<{ id: string; w: string }>();
      for (const x of results) worlds.set(x.id, x.w);
    } catch (e) {
      console.warn(`virtual world chat roles: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const room = roomName(b.room ?? HUB_ROOM);
  const stubOf = (id: string) => env.WORLD_CHAT.get(env.WORLD_CHAT.idFromName(worldName(worlds.get(id) ?? '', room)));
  for (const r of rows) {
    const stub = stubOf(r.id);
    const text = b.text ?? worldLine(b.topic);
    if (!text) {
      failed.push({ id: r.id, error: `Không có câu cho chủ đề ${b.topic ?? ''}`.trim() });
      continue;
    }
    try {
      const res = await stub.postAs(await whoOfVirtual(env, r), 'world', text, now);
      if (res.ok) done.push(r.id);
      else failed.push({ id: r.id, error: res.error });
    } catch (e) {
      failed.push({ id: r.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { done, failed };
}

/** Lượt cron: perTick người ảo nói ở phòng 1. */
export async function tickWorldChat(env: Env, now: number): Promise<number> {
  if (virtualBlocked(env) || !(env as { WORLD_CHAT?: unknown }).WORLD_CHAT) return 0;
  const { perTick } = await readWorldChatVirtual(env);
  if (perTick <= 0) return 0;
  const out = await virtualWorldSay(env, { count: perTick }, now);
  for (const f of out.failed) console.warn(`virtual world chat ${f.id}: ${f.error}`);
  return out.done.length;
}
