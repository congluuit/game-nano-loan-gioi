// Tên trùng khi gộp máy chủ (bước 2, 3; mục 13 câu 4). Hàm thuần và truy vấn D1 đọc,
// dùng chung cho mergePreview (servers/ops/merge.ts) và bước start của việc gộp.
//   - Nhân vật: mọi nhân vật cụm nguồn có roleNameKey(tên) trùng một nhân vật cụm đích thì thêm hậu tố máy chủ của chính nó
//     (mergeSuffix, `.S2`); tên mới vẫn trùng (với cả hai cụm hay tên mới khác) thì thêm `.2`, `.3`... Tổng tối đa 40 ký tự
//     (MERGE_NAME_MAX của core merge_rename), cắt bớt tên gốc nếu dài.
//   - Bang: cùng guildNameKey ở hai cụm thì bang có ít thành viên hoạt động 7 ngày hơn (guild_players nối roles.last_seen_at) thêm
//     hậu tố máy chủ của chính nó (máy chủ của bang trưởng, thiếu thì máy chủ nguồn hay đích); hòa thì bang nguồn đổi.
import { isVirtualId, mergeSuffix, roleNameKey } from '@nxt/core';
import type { MergeGuildClash, MergeNameClash } from '@nxt/core';
import type { Env } from '../../env';
import { guildNameKey } from '../../objects/guild-util';

/** Tên sau gộp tối đa chừng này ký tự (khớp core merge_rename). */
export const MERGE_NAME_MAX = 40;
/** Cửa sổ "hoạt động" khi so bang trùng tên. */
export const ACTIVE_MS = 7 * 86_400_000;
/** Số vòng thử thêm số khi tên mới vẫn trùng. */
const MAX_ROUNDS = 30;

/** Tên base + hậu tố (n > 1 thì thêm `.n`), cắt base để tổng không quá max ký tự. */
export function suffixedName(base: string, suffix: string, n: number, max = MERGE_NAME_MAX): string {
  const tail = n > 1 ? `${suffix}.${n}` : suffix;
  const room = Math.max(1, max - [...tail].length);
  const head = [...base.trim()].slice(0, room).join('').trimEnd();
  return `${head}${tail}`;
}

interface Want {
  base: string;
  suffix: string;
  n: number;
  name: string;
  key: string;
}

/**
 * Chọn tên mới không trùng cho từng mục: taken(keys) trả các khóa đã có người dùng (D1). Tên mới cũng không trùng nhau. Mỗi vòng
 * hỏi taken một lần cho mọi tên đang thử.
 */
export async function pickNames(
  items: readonly { base: string; suffix: string }[], keyOf: (name: string) => string, taken: (keys: string[]) => Promise<Set<string>>
): Promise<string[]> {
  const wants: Want[] = items.map(i => {
    const name = suffixedName(i.base, i.suffix, 1);
    return { base: i.base, suffix: i.suffix, n: 1, name, key: keyOf(name) };
  });
  const fixed = new Set<string>();
  let open = wants.map((_, i) => i);
  for (let round = 0; open.length && round < MAX_ROUNDS; round++) {
    const used = await taken([...new Set(open.map(i => wants[i]!.key))]);
    const next: number[] = [];
    for (const i of open) {
      const w = wants[i]!;
      if (used.has(w.key) || fixed.has(w.key)) {
        w.n++;
        w.name = suffixedName(w.base, w.suffix, w.n);
        w.key = keyOf(w.name);
        next.push(i);
      } else {
        fixed.add(w.key);
      }
    }
    open = next;
  }
  if (open.length) throw new Error(`Không chọn được tên mới cho ${open.length} mục sau ${MAX_ROUNDS} vòng`);
  return wants.map(w => w.name);
}

/** Khóa đã có trong hai cụm (một câu, danh sách qua json_each). */
function takenIn(env: Env, table: 'roles' | 'guilds', worlds: readonly string[]) {
  return async (keys: string[]): Promise<Set<string>> => {
    const out = new Set<string>();
    for (let i = 0; i < keys.length; i += 200) {
      const part = keys.slice(i, i + 200);
      const { results } = await env.DB.prepare(
        `SELECT name_key FROM ${table} WHERE world_id IN (?1, ?2) AND name_key IN (SELECT value FROM json_each(?3))`
      ).bind(worlds[0] ?? '', worlds[1] ?? worlds[0] ?? '', JSON.stringify(part)).all<{ name_key: string }>();
      for (const r of results) out.add(r.name_key);
    }
    return out;
  };
}

/** Nhân vật cụm nguồn trùng tên với cụm đích và tên mới của từng người (xếp theo roleId cho tất định). */
export async function roleNameClashes(env: Env, fromWorld: string, intoWorld: string): Promise<MergeNameClash[]> {
  const { results } = await env.DB.prepare(
    `SELECT s.role_id, s.server_id, s.name FROM roles s
     WHERE s.world_id = ?1 AND s.name_key <> '' AND EXISTS (SELECT 1 FROM roles d WHERE d.world_id = ?2 AND d.name_key = s.name_key)
     ORDER BY s.role_id`
  ).bind(fromWorld, intoWorld).all<{ role_id: string; server_id: string; name: string }>();
  if (!results.length) return [];
  const names = await pickNames(
    results.map(r => ({ base: r.name, suffix: mergeSuffix(r.server_id) })), roleNameKey, takenIn(env, 'roles', [fromWorld, intoWorld])
  );
  return results.map((r, i) => ({ roleId: r.role_id, serverId: r.server_id, name: r.name, newName: names[i]!, virtual: isVirtualId(r.role_id) }));
}

interface GuildRow {
  id: string;
  world_id: string;
  name: string;
  name_key: string;
  server_id: string;
  active: number;
}

/** Bang trùng tên giữa hai cụm, bang nào đổi tên và tên mới. */
export async function guildNameClashes(env: Env, from: { id: string; worldId: string }, into: { id: string; worldId: string }, now: number): Promise<MergeGuildClash[]> {
  const { results } = await env.DB.prepare(
    `SELECT g.id, g.world_id, g.name, g.name_key, COALESCE(r.server_id, '') AS server_id,
       (SELECT COUNT(*) FROM guild_players gp JOIN roles rr ON rr.role_id = gp.player_id
         WHERE gp.guild_id = g.id AND rr.last_seen_at >= ?3) AS active
     FROM guilds g LEFT JOIN roles r ON r.role_id = g.leader_id
     WHERE g.world_id IN (?1, ?2) AND g.name_key IN (
       SELECT name_key FROM guilds WHERE world_id = ?1 INTERSECT SELECT name_key FROM guilds WHERE world_id = ?2)
     ORDER BY g.name_key, g.id`
  ).bind(from.worldId, into.worldId, now - ACTIVE_MS).all<GuildRow>();
  const pairs: { keep: GuildRow; ren: GuildRow }[] = [];
  const byKey = new Map<string, { src?: GuildRow; dst?: GuildRow }>();
  for (const r of results) {
    const e = byKey.get(r.name_key) ?? {};
    if (r.world_id === from.worldId) e.src = r; else e.dst = r;
    byKey.set(r.name_key, e);
  }
  for (const { src, dst } of byKey.values()) {
    if (!src || !dst) continue;
    const renameDst = Number(src.active) > Number(dst.active);
    pairs.push(renameDst ? { keep: src, ren: dst } : { keep: dst, ren: src });
  }
  if (!pairs.length) return [];
  const serverOf = (g: GuildRow) => g.server_id || (g.world_id === from.worldId ? from.id : into.id);
  const names = await pickNames(
    pairs.map(p => ({ base: p.ren.name, suffix: mergeSuffix(serverOf(p.ren)) })), guildNameKey, takenIn(env, 'guilds', [from.worldId, into.worldId])
  );
  return pairs.map((p, i) => ({
    name: p.ren.name, keepId: p.keep.id, keepServerId: serverOf(p.keep), keepActive: Number(p.keep.active), renameId: p.ren.id,
    renameServerId: serverOf(p.ren), renameActive: Number(p.ren.active), newName: names[i]!
  }));
}
