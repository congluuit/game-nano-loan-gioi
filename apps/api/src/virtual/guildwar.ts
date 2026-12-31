// Bang chiến của người chơi ảo. Người ảo đi đúng đường người thật:
//   - Ghi danh (virtualWarSignup, lệnh admin guild_war_signup qua social-hooks.ts, và lịch tick): mỗi bang của người ảo tìm một
//     người ảo là bang trưởng hay phó bang, rồi ghi danh bằng guildwar/ops.ts registerFor (cùng luật với route: giai đoạn, số
//     người, mở tính năng). Bang không có người ảo giữ chức thì báo lỗi.
//   - Tự đánh (tickGuildWar, gọi từ virtual/tick.ts mỗi lượt cron): giai đoạn register thì ghi danh mọi bang ảo (virtual_guilds) chưa
//     ghi danh; giai đoạn battle thì người ảo có ô còn lượt đánh theo nhịp ngày (arenaQuota: lượt rải theo phần ngày game đã qua),
//     chọn ô theo sức (ô chưa đủ sao có lực chiến không quá WAR_PICK_RATIO lần lực của mình, mạnh nhất trong số đó; không có thì ô
//     yếu nhất chưa đủ sao). Trận đi qua PlayerActor.command như client: start_battle guild_war, server tự chạy simulateBattle trên
//     battleInputFor của phiên rồi nộp submit_battle (hook guildwar giữ lượt, ghi sao).
//   Tối đa TICK_MAX_WAR_FIGHTS trận một lượt cron, lấy xen kẽ giữa các bang (thứ tự ngẫu nhiên) để bang nào cũng có người đánh.
// Mỗi cụm một GuildWarHub. Ghi danh dùng hub của cụm người ảo (roleServer); lịch tick chạy lần lượt từng cụm
// đang mở (activeWorlds), bang ảo lọc theo guilds.world_id, chung ngân sách trận.
import { isVirtualId } from '@nxt/core';
import type { VirtualFail } from '@nxt/core';
import { guildWarData } from '@nxt/data';
import type { Env } from '../env';
import { hubOf, registerFor, warOf, warPlayer } from '../guildwar/ops';
import { eachLimit, touchVirtual, virtualFight } from './social';
import type { VirtualHookResult, VirtualRow } from './social-hooks';
import { arenaQuota } from './tick';
import { roleServer } from '../servers/registry';
import { activeWorlds } from '../servers/world-objects';

export const TICK_MAX_WAR_FIGHTS = 8;
const TICK_MAX_SIGNUPS = 10;
export const WAR_PICK_RATIO = 1.05;
/** Worker không gắn GUILD_WAR_HUB (test cũ). */
export const NO_WAR = 'Máy chủ chưa gắn Bang chiến';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

const shuffle = <T>(xs: T[]): T[] => {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [xs[i], xs[j]] = [xs[j]!, xs[i]!];
  }
  return xs;
};

/** Ô nên đánh: theo sức (xem đầu file); null khi không còn ô nào. */
export function pickWarCell(power: number, cells: readonly { id: string; power: number; stars: number }[], maxStars = 3): string | null {
  const open = cells.filter(c => c.stars < maxStars);
  if (!open.length) return null;
  const fit = open.filter(c => c.power <= power * WAR_PICK_RATIO).sort((a, b) => b.power - a.power || a.stars - b.stars);
  if (fit.length) return fit[0]!.id;
  return [...open].sort((a, b) => a.power - b.power || a.stars - b.stars)[0]!.id;
}

/** Ghi danh bang guildId bằng người ảo giữ chức trong ids (thử lần lượt). */
async function signupGuild(env: Env, guildId: string, ids: readonly string[]): Promise<{ ok: true; by: string } | { ok: false; error: string }> {
  let last = 'Không có người ảo là bang trưởng hay phó bang';
  for (const id of ids) {
    const p = await warPlayer(env, id);
    if (p.guildId !== guildId || (p.role !== 'leader' && p.role !== 'officer')) continue;
    const r = await registerFor(env, p, (await roleServer(env, id)).worldId);
    if (r.ok) return { ok: true, by: id };
    last = r.error;
    if (r.status !== 403) break;
  }
  return { ok: false, error: last };
}

/** Lệnh admin guild_war_signup: ghi danh bang của các người ảo đã chọn. */
export async function virtualWarSignup(env: Env, rows: readonly VirtualRow[], _now: number): Promise<VirtualHookResult> {
  if (!(env as { GUILD_WAR_HUB?: unknown }).GUILD_WAR_HUB) return { done: 0, failed: [], notes: [NO_WAR] };
  const byGuild = new Map<string, string[]>();
  for (const r of rows) if (r.guildId) byGuild.set(r.guildId, [...(byGuild.get(r.guildId) ?? []), r.id]);
  const res: VirtualHookResult = { done: 0, failed: [], notes: [] };
  const noGuild = rows.filter(r => !r.guildId);
  if (noGuild.length) res.notes.push(`${noGuild.length} người ảo không ở bang nào`);
  for (const [gid, ids] of byGuild) {
    try {
      const r = await signupGuild(env, gid, ids);
      if (r.ok) res.done++;
      else res.failed.push({ id: ids[0]!, error: `Bang ${gid}: ${r.error}` });
    } catch (e) {
      res.failed.push({ id: ids[0]!, error: `Bang ${gid}: ${errText(e)}` });
    }
  }
  res.notes.push(`Đã ghi danh ${res.done} bang`);
  return res;
}

/** Một trận Bang chiến của người ảo id vào ô cell của cặp war. */
export async function virtualWarAttack(env: Env, id: string, war: string, cell: string): Promise<{ ok: true; stars: number; gained: number } | { ok: false; error: string }> {
  const stub = env.PLAYER.get(env.PLAYER.idFromName(id));
  const sub = await virtualFight(env, id, { mode: 'guild_war', war, cell }, await stub.peekState());
  if (!sub.ok) return { ok: false, error: sub.error };
  return { ok: true, stars: Number(sub.result.meta?.['stars'] ?? 0), gained: Number(sub.result.meta?.['gained'] ?? 0) };
}

export interface WarTickResult {
  signups: number;
  fights: number;
  stars: number;
  failed: VirtualFail[];
}

/** Lượt cron Bang chiến của người ảo (xem đầu file). */
export async function tickGuildWar(env: Env, now: number, maxFights = TICK_MAX_WAR_FIGHTS): Promise<WarTickResult> {
  const out: WarTickResult = { signups: 0, fights: 0, stars: 0, failed: [] };
  if (!(env as { GUILD_WAR_HUB?: unknown }).GUILD_WAR_HUB) return out;
  for (const w of await activeWorlds(env)) {
    const left = maxFights - out.fights;
    if (left <= 0) break;
    await tickWorld(env, now, left, w, out);
  }
  return out;
}

/** Một cụm của lượt tick (cộng dồn vào out). */
async function tickWorld(env: Env, now: number, maxFights: number, worldId: string, out: WarTickResult): Promise<WarTickResult> {
  const hub = hubOf(env, worldId);
  const wars = await hub.wars();
  if (wars.phase === 'register') {
    const gs = (await env.DB.prepare(`SELECT vg.guild_id AS guild_id FROM virtual_guilds vg JOIN guilds g ON g.id = vg.guild_id
      WHERE g.status = 'active' AND g.world_id = ?1 ORDER BY vg.created_at LIMIT 200`).bind(worldId).all<{ guild_id: string }>()).results;
    let tries = 0;
    for (const g of gs) {
      if (tries >= TICK_MAX_SIGNUPS) break;
      const v = await hub.view(g.guild_id);
      if (v.registered) continue;
      tries++;
      const ids = (await env.DB.prepare('SELECT player_id FROM guild_players WHERE guild_id = ?1').bind(g.guild_id).all<{ player_id: string }>())
        .results.map(r => r.player_id).filter(isVirtualId);
      const r = await signupGuild(env, g.guild_id, ids).catch(e => ({ ok: false as const, error: errText(e) }));
      if (r.ok) out.signups++;
      else out.failed.push({ id: g.guild_id, error: r.error });
    }
    return out;
  }
  if (wars.phase !== 'battle') return out;
  const quota = arenaQuota(guildWarData.attacksPerDay, now);
  const todo: { id: string; war: string; cell: string }[] = [];
  // Mỗi bên một hàng người còn lượt; lấy xen kẽ giữa các bên (thứ tự bên ngẫu nhiên) để bang nào cũng có người đánh mỗi lượt cron.
  const sides = shuffle(wars.pairs.flatMap(p => (p.bVirtual ? [p.a] : [p.a, p.b]).map(gid => ({ war: p.warId, gid }))));
  const queues: { war: string; atk: { playerId: string; power: number }[]; cells: { id: string; power: number; stars: number }[] }[] = [];
  for (const s of sides) {
    const w = warOf(env, s.war, worldId);
    const atk = (await w.attackersLeft(s.gid)).filter(x => guildWarData.attacksPerDay - x.left < quota);
    if (atk.length) queues.push({ war: s.war, atk: shuffle(atk), cells: await w.targets(s.gid) });
  }
  while (todo.length < maxFights && queues.some(q => q.atk.length)) {
    for (const q of queues) {
      if (todo.length >= maxFights) break;
      const a = q.atk.shift();
      if (!a) continue;
      const cell = pickWarCell(a.power, q.cells);
      if (!cell) {
        q.atk.length = 0;
        continue;
      }
      todo.push({ id: a.playerId, war: q.war, cell });
      // Ô đã chọn trong lượt này coi như đủ sao để người kế chọn ô khác.
      const c = q.cells.find(x => x.id === cell);
      if (c) c.stars = 3;
    }
  }
  const res = await eachLimit(todo, 4, async t => {
    try {
      return await virtualWarAttack(env, t.id, t.war, t.cell);
    } catch (e) {
      return { ok: false as const, error: errText(e) };
    }
  });
  const fought: string[] = [];
  res.forEach((r, i) => {
    if (r.ok) {
      out.fights++;
      out.stars += r.gained;
      fought.push(todo[i]!.id);
    } else out.failed.push({ id: todo[i]!.id, error: r.error });
  });
  await touchVirtual(env, fought, now);
  return out;
}
