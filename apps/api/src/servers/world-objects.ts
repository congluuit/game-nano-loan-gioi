// Sổ DO thế giới. Cloudflare không liệt kê được instance DO nên mọi DO thế giới tạo ra (bảng xếp
// hạng, Boss thế giới, bậc thang, phòng chat, Bang chiến, Giải Đỉnh Cao, bang) ghi một dòng world_objects (world_id, ns, name).
// Xóa sạch một cụm duyệt bảng này..
// ns là tên binding (BOARD, WORLD_BOSS, LADDER, WORLD_CHAT, GUILD, GUILD_WAR_HUB, GUILD_WAR, SUMMIT), name là tên DO đầy đủ
// (đã có tiền tố cụm). Cụm Alpha ghi world_id ''. Lỗi D1 chỉ ghi log, không chặn việc chính.
// Cách ghi (api-world): mỗi DO thế giới tự ghi mình lúc dựng (bindWorld trong constructor, chạy trong blockConcurrencyWhile): tên
// đầy đủ có ở ctx.id.name khi DO được gọi qua idFromName, nên mọi đường tạo DO (route, hook, cron, DO gọi nhau, cả code ngoài vùng
// còn dùng cụm mặc định) đều được ghi mà không phải nhớ gọi ở từng chỗ lấy stub. Đã ghi thì đánh dấu trong storage của DO
// (WORLD_NOTED_KEY) nên mỗi DO chỉ ghi D1 một lần trong đời. GuildActor giữ tên `g:<id>` không có cụm: route tạo bang ghi sổ.
// Cụm của DO cũng lưu ở storage (WORLD_KEY) cho alarm và WebSocket (ctx.id.name có thể rỗng lúc đó).
import { ALPHA_SERVER_ID, ALPHA_WORLD_ID } from '@nxt/core';
import type { Env } from '../env';
import { parseWorldName } from '../names';
import { listServers } from './registry';

export type WorldNs = 'BOARD' | 'WORLD_BOSS' | 'LADDER' | 'WORLD_CHAT' | 'GUILD' | 'GUILD_WAR_HUB' | 'GUILD_WAR' | 'SUMMIT';

const SEEN_MAX = 5000;
const seen = new Set<string>();

/** Ghi DO thế giới vào sổ một lần mỗi isolate (INSERT OR IGNORE). Trả true khi dòng đã có trong sổ. */
export async function noteWorldObject(env: Pick<Env, 'DB'>, worldId: string, ns: WorldNs, name: string, now = Date.now()): Promise<boolean> {
  const key = `${ns}|${name}`;
  if (seen.has(key)) return true;
  if (!env.DB) return false;
  try {
    await env.DB.prepare('INSERT OR IGNORE INTO world_objects (world_id, ns, name, created_at) VALUES (?1, ?2, ?3, ?4)')
      .bind(worldId, ns, name, now).run();
    if (seen.size >= SEEN_MAX) seen.clear();
    seen.add(key);
    return true;
  } catch (e) {
    console.warn(`world_objects ${key}: ${String(e)}`);
    return false;
  }
}

/** Test dùng. */
export function clearWorldObjectCache(): void {
  seen.clear();
}

/** Khóa storage của DO thế giới: cụm (chuỗi, '' là Alpha) và đã ghi sổ (1). */
export const WORLD_KEY = 'nxt:world';
export const WORLD_NOTED_KEY = 'nxt:world-noted';
/** Bia mộ của DO đã xóa sạch (giá trị là giờ xóa), objects/ops/do-ops.ts ghi. */
export const WIPED_KEY = 'nxt:wiped';

/**
 * DO thế giới gọi trong constructor (bọc blockConcurrencyWhile): cụm của chính nó theo tên (lưu lại cho lúc không có tên), ghi
 * sổ world_objects một lần. Trả cụm ('' khi tên không có tiền tố hay chưa từng biết tên).
 */
export async function bindWorld(ctx: DurableObjectState, env: Pick<Env, 'DB'>, ns: WorldNs): Promise<string> {
  const name = ctx.id.name;
  // DO đã bị xóa sạch (bia mộ WIPED_KEY của objects/ops/do-ops.ts) thì không ghi lại gì, chỉ trả cụm theo tên.
  if (await ctx.storage.get<number>(WIPED_KEY)) return name ? parseWorldName(name).worldId : '';
  const stored = await ctx.storage.get<string>(WORLD_KEY);
  if (!name) return stored ?? '';
  const worldId = parseWorldName(name).worldId;
  if (stored !== worldId) await ctx.storage.put(WORLD_KEY, worldId);
  if (!(await ctx.storage.get<number>(WORLD_NOTED_KEY)) && (await noteWorldObject(env, worldId, ns, name))) {
    await ctx.storage.put(WORLD_NOTED_KEY, 1);
  }
  return worldId;
}

/** Trạng thái máy chủ còn dữ liệu sống cần cron chạy (chốt bảng, Boss thế giới, Giải Đỉnh Cao, Bang chiến). */
const LIVE_STATUSES = new Set(['open', 'full', 'hidden', 'maintenance']);

/** Các cụm đang mở (gom world_id khác nhau của máy chủ còn sống), Alpha trước. Sổ trống thì chỉ cụm Alpha. */
export async function activeWorlds(env: Env): Promise<string[]> {
  const list = await listServers(env);
  const worlds = [...new Set(list.filter(s => LIVE_STATUSES.has(s.status)).map(s => s.worldId))];
  return worlds.length ? worlds.sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b))) : [''];
}

/** Id các máy chủ thuộc cụm worldId (lọc thẻ bạn bè theo cụm). */
export async function serversOfWorld(env: Env, worldId: string): Promise<string[]> {
  const ids = (await listServers(env)).filter(s => s.worldId === worldId).map(s => s.id);
  return ids.length ? ids : worldId === ALPHA_WORLD_ID ? [ALPHA_SERVER_ID] : [worldId];
}
