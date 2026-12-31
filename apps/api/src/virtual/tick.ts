// Lịch tự chạy của người ảo. cron.ts gọi khi controller.cron === VIRTUAL_CRON
// (mỗi 10 phút, chỉ dev và staging). Đọc VirtualConfig; tắt hay bị chặn (virtualBlocked) thì không làm gì. Mỗi lượt:
//   - Chat: mỗi bang có người ảo nói trung bình chatPerHour / 6 câu (phần lẻ tung xác suất), người nói chọn ngẫu nhiên trong thành
//     viên ảo của bang, chủ đề ngẫu nhiên (social.ts virtualLine, {name} là thành viên khác). Tối đa TICK_MAX_CHATS câu một lượt.
//   - Đấu trường: xét người lâu chưa làm gì (last_act_at cũ nhất) cộng một nhóm ngẫu nhiên (để người không đánh được không chặn
//     hàng đợi), ai chưa đủ phần trận của ngày game (arenaPerDay rải theo giờ đã qua trong ngày, ít nhất 1) thì đánh một trận như
//     người thật (social.ts virtualArena). Tối đa TICK_MAX_FIGHTS trận và TICK_MAX_PEEKS lần đọc state một lượt.
//   - Bạn bè (virtual/friends.ts tickFriends): nhận lời mời còn treo gửi tới người ảo, tặng Tim cho bạn chưa tặng hôm nay.
//   - Chat Thế Giới (virtual/world-chat.ts tickWorldChat): vài người ảo nói ở kênh Thế Giới (số người ở KV chat:virtual).
//   - Bang chiến (virtual/guildwar.ts tickGuildWar): bang ảo tự ghi danh ngày register, người ảo tự đánh ngày battle.
//   - Giải Đỉnh Cao (virtual/summit.ts tickSummit): vài người ảo dự đoán trận còn nhận.
//   - Chợ Phiên (virtual/market.ts tickMarket): vài người ảo giao kiện của phiên.
// Giới hạn số việc mỗi lượt để không vượt thời gian CPU của một lần cron (mỗi trận chạy sim hai lần). last_act_at cập nhật cho
// người vừa nói, vừa đánh.
import type { Env } from '../env';
import { virtualBlocked } from './gate';
import { readVirtualConfig } from './config';
import { arenaFightsToday, eachLimit, touchVirtual, virtualArena, virtualChatAll } from './social';
import type { VirtualRow } from './social';
import { economy } from '@nxt/data';
import { tickFriends } from './friends';
import { tickWorldChat } from './world-chat';
import { tickGuildWar } from './guildwar';
import { tickSummit } from './summit';
import { tickMarket } from './market';

/** Trần một lượt cron. */
export const TICK_MAX_CHATS = 80;
export const TICK_MAX_FIGHTS = 10;
export const TICK_MAX_PEEKS = 24;
/** Một bang nói tối đa chừng này câu một lượt (dù chatPerHour lớn). */
const TICK_MAX_CHATS_PER_GUILD = 12;
const TICKS_PER_HOUR = 6;
const DAY_MS = 86_400_000;

export interface VirtualTickResult {
  chats: number;
  fights: number;
  /** Lời mời người ảo đã nhận, Tim đã tặng trong lượt. */
  accepted?: number;
  hearts?: number;
  /** Số câu người ảo nói ở kênh Thế Giới. */
  world?: number;
  /** Bang ảo vừa ghi danh, trận Bang chiến người ảo vừa đánh. */
  warSignups?: number;
  warFights?: number;
  /** Dự đoán Giải Đỉnh Cao người ảo vừa đặt. */
  summitPredicts?: number;
  /** Kiện hàng người ảo vừa giao. */
  crates?: number;
  skipped?: string;
}

/** Số câu một bang nói lượt này: phần nguyên của chatPerHour / 6, phần lẻ tung xác suất. */
export function chatsThisTick(chatPerHour: number, rand: () => number = Math.random): number {
  const mean = Math.max(0, chatPerHour) / TICKS_PER_HOUR;
  const n = Math.floor(mean) + (rand() < mean - Math.floor(mean) ? 1 : 0);
  return Math.min(TICK_MAX_CHATS_PER_GUILD, n);
}

/** Số trận người ảo nên đã đánh tới lúc now trong ngày game: arenaPerDay rải đều theo phần ngày đã qua, ít nhất 1. */
export function arenaQuota(arenaPerDay: number, now: number): number {
  if (arenaPerDay <= 0) return 0;
  // Phần ngày game đã qua (cùng mốc với dayKey của core: 05:00 giờ Việt Nam).
  const { utcOffsetHours, resetHour } = economy.daily;
  const shifted = now + (utcOffsetHours - resetHour) * 3_600_000;
  const frac = (((shifted % DAY_MS) + DAY_MS) % DAY_MS) / DAY_MS;
  return Math.max(1, Math.min(arenaPerDay, Math.ceil(arenaPerDay * frac)));
}

const shuffle = <T>(xs: T[]): T[] => {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [xs[i], xs[j]] = [xs[j]!, xs[i]!];
  }
  return xs;
};

type Row = { id: string; name: string; batch: string; guild_id: string };
const toRow = (r: Row): VirtualRow => ({ id: r.id, name: r.name, batch: r.batch, guildId: r.guild_id });

/** Lượt chat: mỗi bang có người ảo (theo khóa D1 guild_players) nói chatsThisTick câu. */
async function tickChat(env: Env, chatPerHour: number, now: number): Promise<number> {
  if (chatPerHour <= 0) return 0;
  const rows = (await env.DB.prepare(`SELECT v.id AS id, v.name AS name, v.batch AS batch, g.guild_id AS guild_id
      FROM virtual_players v JOIN guild_players g ON g.player_id = v.id`).all<Row>()).results;
  const byGuild = new Map<string, VirtualRow[]>();
  for (const r of rows) {
    const list = byGuild.get(r.guild_id) ?? [];
    list.push(toRow(r));
    byGuild.set(r.guild_id, list);
  }
  const speakers: VirtualRow[] = [];
  for (const members of shuffle([...byGuild.values()])) {
    let n = Math.min(chatsThisTick(chatPerHour), TICK_MAX_CHATS - speakers.length);
    // Mỗi người tối đa một câu một đợt (Promise.all), bang ít người thì nói ít câu hơn.
    const pool = shuffle([...members]);
    while (n-- > 0 && pool.length) speakers.push(pool.pop()!);
    if (speakers.length >= TICK_MAX_CHATS) break;
  }
  if (!speakers.length) return 0;
  const out = await virtualChatAll(env, speakers, undefined, undefined);
  for (const f of out.failed) console.warn(`virtual tick chat ${f.id}: ${f.error}`);
  await touchVirtual(env, out.done, now);
  return out.done.length;
}

/** Lượt Đấu trường (xem đầu file). */
async function tickArena(env: Env, arenaPerDay: number, now: number): Promise<number> {
  if (arenaPerDay <= 0) return 0;
  const half = Math.ceil(TICK_MAX_PEEKS / 2);
  const [old, rand] = await env.DB.batch<Row>([
    env.DB.prepare('SELECT id, name, batch, guild_id FROM virtual_players ORDER BY last_act_at ASC, id LIMIT ?1').bind(half),
    env.DB.prepare('SELECT id, name, batch, guild_id FROM virtual_players ORDER BY RANDOM() LIMIT ?1').bind(half)
  ]);
  const seen = new Set<string>();
  const cands = [...(old?.results ?? []), ...(rand?.results ?? [])].filter(r => !seen.has(r.id) && seen.add(r.id)).map(toRow);
  if (!cands.length) return 0;
  const quota = arenaQuota(arenaPerDay, now);
  const need = await eachLimit(cands, 6, async r => {
    try {
      const s = await env.PLAYER.get(env.PLAYER.idFromName(r.id)).peekState();
      const last = s.arena.history.at(-1)?.at ?? 0;
      return arenaFightsToday(s, now) < quota ? { row: r, last } : null;
    } catch {
      return null;
    }
  });
  const todo = need.filter((x): x is { row: VirtualRow; last: number } => !!x).sort((a, b) => a.last - b.last).slice(0, TICK_MAX_FIGHTS);
  let fights = 0;
  const fought: string[] = [];
  const out = await eachLimit(todo, 4, async x => {
    try {
      return await virtualArena(env, x.row, 1);
    } catch (e) {
      return { fights: 0, wins: 0, error: e instanceof Error ? e.message : String(e) };
    }
  });
  out.forEach((x, i) => {
    fights += x.fights;
    if (x.fights > 0) fought.push(todo[i]!.row.id);
    if (x.error) console.warn(`virtual tick arena ${todo[i]!.row.id}: ${x.error}`);
  });
  await touchVirtual(env, fought, now);
  return fights;
}

export async function runVirtualTick(env: Env, now: number): Promise<VirtualTickResult> {
  const blocked = virtualBlocked(env);
  if (blocked) return { chats: 0, fights: 0, skipped: blocked };
  const cfg = await readVirtualConfig(env);
  if (!cfg.enabled) return { chats: 0, fights: 0, skipped: 'Lịch tự chạy đang tắt' };
  const chats = await tickChat(env, cfg.chatPerHour, now).catch(e => {
    console.error(`virtual tick chat lỗi: ${e instanceof Error ? e.message : String(e)}`);
    return 0;
  });
  const fights = await tickArena(env, cfg.arenaPerDay, now).catch(e => {
    console.error(`virtual tick arena lỗi: ${e instanceof Error ? e.message : String(e)}`);
    return 0;
  });
  const { accepted, hearts } = await tickFriends(env, now);
  const world = await tickWorldChat(env, now).catch(e => {
    console.error(`virtual tick world chat lỗi: ${e instanceof Error ? e.message : String(e)}`);
    return 0;
  });
  const war = await tickGuildWar(env, now).catch(e => {
    console.error(`virtual tick bang chiến lỗi: ${e instanceof Error ? e.message : String(e)}`);
    return { signups: 0, fights: 0, stars: 0, failed: [] };
  });
  for (const f of war.failed.slice(0, 5)) console.warn(`virtual tick bang chiến ${f.id}: ${f.error}`);
  const summit = await tickSummit(env, now).catch(e => {
    console.error(`virtual tick giải đỉnh cao lỗi: ${e instanceof Error ? e.message : String(e)}`);
    return { predicts: 0, failed: [] };
  });
  for (const f of summit.failed.slice(0, 5)) console.warn(`virtual tick giải đỉnh cao ${f.id}: ${f.error}`);
  const crates = await tickMarket(env, now).catch(e => {
    console.error(`virtual tick chợ phiên lỗi: ${e instanceof Error ? e.message : String(e)}`);
    return 0;
  });
  return { chats, fights, accepted, hearts, world, warSignups: war.signups, warFights: war.fights, summitPredicts: summit.predicts, crates };
}
