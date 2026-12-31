// Hành vi xã hội của người chơi ảo (social-*.ts, virtual/tick.ts, virtual/config.ts
// và phần postAs, virtualLeave trong GuildActor).
// Nguyên tắc: người ảo đi đúng đường của người thật, chỉ khác là server tự bấm thay.
//   - Bang: cùng kiểm như routes/guild.ts (đang ở bang, chờ rejoinHours, ải tối thiểu, phí), rồi gọi GuildActor (giữ chỗ, khóa D1
//     guild_players, guild_sync có phí qua PlayerActor). Phí lập bang trừ trong state người ảo; thiếu thì bù đúng phần thiếu bằng
//     system_grant (grantId vguild:<bang>) trước khi lập, ghi notes.
//   - Chat: GuildActor.postAs (cùng luật lọc, độ dài, tốc độ như socket).
//   - Đội phòng thủ, Đấu trường: lệnh core qua PlayerActor.command với strictBattle như production: set_lineup 'defense';
//     start_battle { mode: 'arena' } rồi server tự chạy simulateBattle trên battleInputFor của phiên (như client) và nộp
//     submit_battle, PlayerActor chạy lại sim để xác thực; hook arena khóa ghế, xét đổi chỗ trên ArenaLadder và báo bên
//     phòng thủ.
// Chọn người: D1 virtual_players (ids, batch, all); bang hiện tại đọc từ khóa D1 guild_players (đúng cả khi người ảo bị đuổi), cột
// virtual_players.guild_id được sửa theo khóa đó, last_act_at ghi khi người ảo nói hay đánh.
import { arenaView, battleInputFor, battleStats, defaultContent, heroAway, heroInput, playerCodexBonus, stateHash } from '@nxt/core';
import type {
  AdminVirtualActionBody, AdminVirtualActionResponse, BattleSpec, CmdResponse, CmdResult, Command, GameContent, PlayerState, Slot, VirtualFail
} from '@nxt/core';
import { guildData, heroOrder, heroes, virtualChat, virtualData } from '@nxt/data';
import { simulateBattle, teamPower } from '@nxt/sim';
import type { Env } from '../env';
import { guildName } from '../names';
import { roleServer } from '../servers/registry';
import { noteWorldObject } from '../servers/world-objects';
import { cleanGuildName, cleanText, guildDay, guildNameKey, profileOf, rejoinAt, shortId } from '../objects/guild-util';
import { virtualFriendInvite, virtualGuildWarSignup } from './social-hooks';
import { EVENT_BOSS_MAX_COUNT, virtualEventBoss, virtualEventPoints } from './events';
import type { VirtualRow } from './social-hooks';

export type { VirtualRow } from './social-hooks';

/** Số người làm song song trong một lệnh (mỗi người vài RPC nối tiếp). */
const POOL = 8;
/** Trần tổng số trận Đấu trường một lệnh admin (mỗi trận chạy sim hai lần: ở đây và lúc PlayerActor xác thực). */
export const ARENA_MAX_FIGHTS = 60;
/** Giữ tên của bang đang tạo dở quá lâu thì cho lấy lại tên (như routes/guild.ts). */
const PENDING_NAME_MS = 3_600_000;
/** Thử tối đa chừng này tên (thêm số) khi tên bang trùng. */
const NAME_TRIES = 40;
/** Lỗi GuildActor.admit khi bang đầy (chia người thì thử bang kế). */
const GUILD_FULL = 'Bang đã đủ người';

const playerStub = (env: Env, id: string) => env.PLAYER.get(env.PLAYER.idFromName(id));
const guildStub = (env: Env, gid: string) => env.GUILD.get(env.GUILD.idFromName(guildName(gid)));
const pick = <T>(xs: readonly T[], rand: () => number = Math.random): T => xs[Math.floor(rand() * xs.length) % xs.length]!;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const have = (s: PlayerState, item: string): number => (s.items as Record<string, number | undefined>)[item] ?? 0;

let contentRef: GameContent | null = null;
const content = (): GameContent => (contentRef ??= defaultContent());

// Tiện ích chung

/** Chạy fn cho từng phần tử, tối đa n việc cùng lúc, giữ thứ tự kết quả. */
export async function eachLimit<T, R>(items: readonly T[], n: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}

/** Id lệnh duy nhất cho PlayerActor (chống chạy lặp theo cmdId). */
const cmdId = (tag: string) => `v-${tag}-${Date.now().toString(36)}-${shortId(6)}`;

/**
 * Gửi lệnh core của người ảo như client gửi /v1/cmd (strictBattle như production, không tin cờ client). state là state vừa đọc
 * (để baseHash khớp, server trả patch thay vì state đầy đủ).
 */
export async function virtualCmd(env: Env, id: string, cmd: Command, state?: PlayerState): Promise<{ ok: true; result: CmdResult } | { ok: false; error: string }> {
  const stub = playerStub(env, id);
  const base = state ?? (await stub.peekState());
  const res = (await stub.command({ cmdId: cmdId(cmd.kind.slice(0, 12)), cmd, baseHash: stateHash(base) }, { trustClient: false, strictBattle: true })) as CmdResponse;
  return res.ok ? { ok: true, result: res.result } : { ok: false, error: res.error };
}

/** Ghi lần cuối người ảo tự làm gì (chat, đánh). */
export async function touchVirtual(env: Env, ids: readonly string[], now: number): Promise<void> {
  const u = [...new Set(ids)];
  for (let i = 0; i < u.length; i += 50) {
    const part = u.slice(i, i + 50);
    await env.DB.prepare(`UPDATE virtual_players SET last_act_at = ?1 WHERE id IN (${part.map((_, k) => `?${k + 2}`).join(', ')})`).bind(now, ...part).run();
  }
}

async function markGuild(env: Env, id: string, guildId: string): Promise<void> {
  await env.DB.prepare('UPDATE virtual_players SET guild_id = ?2 WHERE id = ?1').bind(id, guildId).run();
}

async function lockOf(env: Env, playerId: string): Promise<string> {
  const row = await env.DB.prepare('SELECT guild_id FROM guild_players WHERE player_id = ?1').bind(playerId).first<{ guild_id: string }>();
  return row?.guild_id ?? '';
}

async function listed(env: Env, guildId: string): Promise<boolean> {
  return !!(await env.DB.prepare("SELECT 1 AS x FROM guilds WHERE id = ?1 AND status = 'active'").bind(guildId).first());
}

type DbRow = { id: string; name: string; batch: string; guild_id: string; lock: string | null };
const SELECT_ROWS = `SELECT v.id AS id, v.name AS name, v.batch AS batch, v.guild_id AS guild_id, g.guild_id AS lock
  FROM virtual_players v LEFT JOIN guild_players g ON g.player_id = v.id`;

/**
 * Người ảo theo target (ids, batch, all; ids và batch cùng có thì gộp). Bang hiện tại theo khóa D1 guild_players; cột guild_id
 * lệch (bị đuổi, bang giải tán) thì sửa luôn. missing: id không phải người ảo.
 */
export async function selectVirtual(env: Env, target: AdminVirtualActionBody['target']): Promise<{ rows: VirtualRow[]; missing: string[] }> {
  const db = env.DB;
  const found = new Map<string, DbRow>();
  const add = (rs: DbRow[]) => rs.forEach(r => found.set(r.id, r));
  if (target.all) {
    add((await db.prepare(`${SELECT_ROWS} ORDER BY v.created_at, v.id LIMIT ?1`).bind(virtualData.maxTotal).all<DbRow>()).results);
  } else {
    if (target.batch) add((await db.prepare(`${SELECT_ROWS} WHERE v.batch = ?1 ORDER BY v.created_at, v.id`).bind(target.batch).all<DbRow>()).results);
    const ids = [...new Set(target.ids ?? [])];
    for (let i = 0; i < ids.length; i += 50) {
      const part = ids.slice(i, i + 50);
      add((await db.prepare(`${SELECT_ROWS} WHERE v.id IN (${part.map((_, k) => `?${k + 1}`).join(', ')})`).bind(...part).all<DbRow>()).results);
    }
  }
  const order = target.all || target.batch ? [...found.keys()] : [...new Set(target.ids ?? [])].filter(id => found.has(id));
  const missing = (target.ids ?? []).filter(id => !found.has(id));
  const stale = [...found.values()].filter(r => (r.lock ?? '') !== r.guild_id);
  for (const r of stale) await markGuild(env, r.id, r.lock ?? '');
  const rows = order.map(id => found.get(id)!).map(r => ({ id: r.id, name: r.name, batch: r.batch, guildId: r.lock ?? '' }));
  return { rows, missing };
}

// Bang

type Op<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Vào bang guildId như POST /v1/guild/join (bang duyệt tay thì gửi đơn: applied). */
export async function virtualJoin(env: Env, row: VirtualRow, guildId: string, now: number): Promise<Op<{ applied?: boolean; pending?: boolean }>> {
  const state = await playerStub(env, row.id).peekState();
  const cur = state.guild?.id || (await lockOf(env, row.id));
  if (cur === guildId) {
    await markGuild(env, row.id, guildId);
    return { ok: true };
  }
  if (cur) return { ok: false, error: 'Đang ở một bang khác, rời bang trước' };
  if (rejoinAt(state, now)) return { ok: false, error: `Vừa rời bang, chờ ${guildData.rejoinHours} giờ mới vào bang khác` };
  if (!(await listed(env, guildId))) return { ok: false, error: 'Không có bang này' };
  const res = await guildStub(env, guildId).join(row.id, profileOf(state));
  if (!res.ok) return { ok: false, error: res.error };
  if (!res.applied) await markGuild(env, row.id, guildId);
  return { ok: true, ...(res.applied ? { applied: true } : {}), ...(res.pending ? { pending: true } : {}) };
}

/** Tên bang thứ n từ base (n 1 là base), cắt base để vừa độ dài tối đa. */
export function numberedName(base: string, n: number): string {
  const max = guildData.name.max;
  const tail = n > 1 ? ` ${n}` : '';
  return [...base].slice(0, Math.max(guildData.name.min, max - tail.length)).join('').trim() + tail;
}

/**
 * Lập bang như POST /v1/guild/create: kiểm đang ở bang, chờ rời bang, ải tối thiểu; phí thiếu thì bù phần thiếu (system_grant)
 * rồi để guild_sync của GuildActor trừ phí như người thật. Tên base (thiếu thì ngẫu nhiên trong virtualChat.guildNames), trùng thì
 * thêm số. Thành công thì ghi virtual_guilds và guild_id của người lập.
 */
export async function virtualCreateGuild(
  env: Env, row: VirtualRow, base: string | undefined, batch: string, now: number
): Promise<Op<{ guildId: string; name: string; topped: boolean }>> {
  const stub = playerStub(env, row.id);
  const state = await stub.peekState();
  if (state.guild?.id || (await lockOf(env, row.id))) return { ok: false, error: 'Đang ở một bang, rời bang trước khi lập bang mới' };
  if (rejoinAt(state, now)) return { ok: false, error: `Vừa rời bang, chờ ${guildData.rejoinHours} giờ mới lập bang mới` };
  if (state.campaign.cleared < guildData.createMinStage) return { ok: false, error: `Qua ải ${guildData.createMinStage} mới lập được bang` };
  const want = cleanGuildName(base ?? pick(virtualChat.guildNames));
  if ('error' in want) return { ok: false, error: want.error };
  const guildId = shortId(10);
  // Bang thuộc cụm của người lập (dòng roles của người ảo), tên duy nhất trong cụm.
  const world = (await roleServer(env, row.id)).worldId;
  const short = guildData.createCost.filter(r => have(state, r.item) < r.qty).map(r => ({ item: r.item, qty: r.qty - have(state, r.item) }));
  if (short.length) {
    const g = await stub.system({ kind: 'system_grant', grantId: `vguild:${guildId}`, source: 'virtual', reward: short });
    if (!g.ok) return { ok: false, error: `Bù phí lập bang lỗi: ${g.error}` };
  }
  const leader = profileOf(state);
  const badge = pick(guildData.badges);
  const intro = cleanText(virtualChat.guildIntro.length ? pick(virtualChat.guildIntro) : '', guildData.intro.max);
  let name = '';
  for (let n = 1; n <= NAME_TRIES && !name; n++) {
    const cand = numberedName(want.name, n);
    const key = guildNameKey(cand);
    await env.DB.prepare("DELETE FROM guilds WHERE world_id = ?3 AND name_key = ?1 AND status = 'pending' AND created_at < ?2")
      .bind(key, now - PENDING_NAME_MS, world).run();
    try {
      await env.DB.prepare(`INSERT INTO guilds (id, world_id, name, name_key, badge, intro, join_mode, min_stage, level, member_count, max_members,
          power, leader_id, leader_name, status, created_at, updated_at) VALUES (?1, ?10, ?2, ?3, ?4, ?5, 'open', 0, 1, 1, 0, ?6, ?7, ?8, 'pending', ?9, ?9)`)
        .bind(guildId, cand, key, badge, intro, leader.power, row.id, leader.name, now, world).run();
      name = cand;
    } catch (e) {
      if (!/UNIQUE/i.test(String(e))) throw e;
    }
  }
  if (!name) return { ok: false, error: `Không tìm được tên bang trống từ "${want.name}"` };
  await noteWorldObject(env, world, 'GUILD', guildName(guildId), now);
  const res = await guildStub(env, guildId).create({ guildId, name, badge, intro, joinMode: 'open', minStage: 0, leaderId: row.id, leader });
  if (!res.ok) return { ok: false, error: res.error };
  await env.DB.batch([
    env.DB.prepare('INSERT OR REPLACE INTO virtual_guilds (guild_id, batch, created_at) VALUES (?1, ?2, ?3)').bind(guildId, batch, now),
    env.DB.prepare('UPDATE virtual_players SET guild_id = ?2 WHERE id = ?1').bind(row.id, guildId)
  ]);
  return { ok: true, guildId, name, topped: short.length > 0 };
}

/** Rời bang như POST /v1/guild/leave (bang trưởng rời thì chức chuyển, hết người thì giải tán; người rời chờ rejoinHours). */
export async function virtualLeaveGuild(env: Env, row: VirtualRow): Promise<Op> {
  const state = await playerStub(env, row.id).peekState();
  const gid = state.guild?.id || row.guildId || (await lockOf(env, row.id));
  if (!gid) return { ok: false, error: 'Chưa vào bang' };
  const res = await guildStub(env, gid).leave(row.id);
  if (!res.ok) return { ok: false, error: res.error };
  await markGuild(env, row.id, '');
  return { ok: true };
}

/**
 * Lập newGuilds bang ảo (tên từ virtualChat.guildNames) rồi chia đều ids vào; hoặc chia vào guildIds có sẵn. Bang trưởng là người
 * qua ải cao nhất (đủ createMinStage). Bang đầy thì thử bang kế. Trả id bang ảo mới; đơn gửi bang duyệt tay ghi vào failed để
 * admin biết. players.ts gọi khi tạo lô có guilds hay guildIds.
 */
export async function virtualJoinGuilds(
  env: Env, ids: string[], opt: { newGuilds?: number; guildIds?: string[]; batch: string }, now: number
): Promise<{ guilds: string[]; failed: VirtualFail[] }> {
  const failed: VirtualFail[] = [];
  const { rows, missing } = await selectVirtual(env, { ids });
  for (const id of missing) failed.push({ id, error: 'Không phải người ảo' });
  const created: string[] = [];
  let members = rows;
  let targets: string[] = [];
  const want = Math.max(0, Math.floor(opt.newGuilds ?? 0));
  if (want > 0) {
    const stages = await eachLimit(rows, POOL, async r => {
      try {
        const s = await playerStub(env, r.id).peekState();
        return { row: r, cleared: s.campaign.cleared, free: !s.guild?.id && !r.guildId };
      } catch {
        return { row: r, cleared: -1, free: false };
      }
    });
    const cands = stages.filter(x => x.free && x.cleared >= guildData.createMinStage).sort((a, b) => b.cleared - a.cleared).map(x => x.row);
    const offset = Math.floor(Math.random() * Math.max(1, virtualChat.guildNames.length));
    const leaders = new Set<string>();
    let ci = 0;
    for (let g = 0; g < want && ci < cands.length; g++) {
      const base = virtualChat.guildNames[(offset + g) % virtualChat.guildNames.length];
      while (ci < cands.length) {
        const r = cands[ci++]!;
        try {
          const res = await virtualCreateGuild(env, r, base, opt.batch, now);
          if (res.ok) {
            created.push(res.guildId);
            leaders.add(r.id);
            break;
          }
          failed.push({ id: r.id, error: `Lập bang: ${res.error}` });
        } catch (e) {
          failed.push({ id: r.id, error: `Lập bang: ${errText(e)}` });
        }
      }
    }
    if (created.length < want) failed.push({ error: `Chỉ lập được ${created.length}/${want} bang (cần người qua ải ${guildData.createMinStage}, chưa ở bang)` });
    members = rows.filter(r => !leaders.has(r.id));
    targets = created;
  } else if (opt.guildIds?.length) {
    targets = [...new Set(opt.guildIds)];
  }
  if (!targets.length) return { guilds: created, failed };
  const out = await eachLimit(members, POOL, async (r, i) => {
    for (let k = 0; k < targets.length; k++) {
      const gid = targets[(i + k) % targets.length]!;
      try {
        const res = await virtualJoin(env, r, gid, now);
        if (res.ok) return res.applied ? { id: r.id, error: `Bang ${gid} duyệt tay, đã gửi đơn` } : null;
        if (res.error !== GUILD_FULL) return { id: r.id, error: res.error };
      } catch (e) {
        return { id: r.id, error: errText(e) };
      }
    }
    return { id: r.id, error: 'Mọi bang đã đủ người' };
  });
  for (const f of out) if (f) failed.push(f);
  return { guilds: created, failed };
}

// Chat

/** Tên tướng gacha (không quái) để thay {hero}. */
const heroNames = heroOrder.map(id => heroes[id]?.name).filter((n): n is string => !!n);

/** Câu ngẫu nhiên của chủ đề topic (thiếu thì chủ đề ngẫu nhiên), thay {hero}, {name} (tên thành viên khác, không có thì "cả bang"). */
export function virtualLine(topic: string | undefined, others: readonly string[], rand: () => number = Math.random): { topic: string; text: string } | null {
  const topics = Object.keys(virtualChat.topics).filter(k => (virtualChat.topics[k] ?? []).length > 0);
  const t = topic ?? (topics.length ? pick(topics, rand) : '');
  const lines = virtualChat.topics[t];
  if (!lines?.length) return null;
  const text = pick(lines, rand)
    .replace(/\{hero\}/g, () => (heroNames.length ? pick(heroNames, rand) : 'tướng mới'))
    .replace(/\{name\}/g, () => (others.length ? pick(others, rand) : 'cả bang'));
  return { topic: t, text };
}

/** Tên thành viên của từng bang (để thay {name}); bang không còn thì mảng rỗng. */
async function memberNames(env: Env, guildIds: readonly string[]): Promise<Map<string, { id: string; name: string }[]>> {
  const out = new Map<string, { id: string; name: string }[]>();
  await eachLimit([...new Set(guildIds)], POOL, async gid => {
    try {
      const g = await guildStub(env, gid).publicInfo();
      out.set(gid, (g?.members ?? []).map(m => ({ id: m.playerId, name: m.name })));
    } catch {
      out.set(gid, []);
    }
  });
  return out;
}

/** Một người ảo nói một câu trong bang của mình (text có thì nói đúng câu đó). */
export async function virtualSay(
  env: Env, row: VirtualRow, text: string | undefined, topic: string | undefined, others: readonly string[]
): Promise<Op<{ text: string }>> {
  if (!row.guildId) return { ok: false, error: 'Chưa vào bang' };
  const line = text ?? virtualLine(topic, others)?.text;
  if (!line) return { ok: false, error: `Không có câu cho chủ đề ${topic ?? ''}`.trim() };
  const res = await guildStub(env, row.guildId).postAs(row.id, row.name, '', line);
  return res.ok ? { ok: true, text: res.message.text ?? line } : { ok: false, error: res.error };
}

/** Mọi người trong rows nói cùng lúc (Promise.all), mỗi người một câu. */
export async function virtualChatAll(env: Env, rows: readonly VirtualRow[], text: string | undefined, topic: string | undefined): Promise<{ done: string[]; failed: VirtualFail[] }> {
  const names = text ? new Map<string, { id: string; name: string }[]>() : await memberNames(env, rows.filter(r => r.guildId).map(r => r.guildId));
  const res = await Promise.all(rows.map(async r => {
    try {
      const others = (names.get(r.guildId) ?? []).filter(m => m.id !== r.id).map(m => m.name);
      return await virtualSay(env, r, text, topic, others);
    } catch (e) {
      return { ok: false as const, error: errText(e) };
    }
  }));
  const done: string[] = [];
  const failed: VirtualFail[] = [];
  res.forEach((x, i) => (x.ok ? done.push(rows[i]!.id) : failed.push({ id: rows[i]!.id, error: x.error })));
  return { done, failed };
}

// Đội phòng thủ

/** Hàng ô (trước, giữa, sau), ô giữa hàng trước (như bot 30 ngày của core). */
const ROW_CELLS = [[1, 0, 2], [4, 3, 5], [7, 6, 8]] as const;

function rowPref(heroId: string, c: GameContent): number {
  const role = c.sim.heroes[heroId]?.role;
  if (role === 'tank' || role === 'warrior') return 0;
  if (role === 'assassin' || role === 'control') return 1;
  return 2;
}

/** Đội mạnh nhất: teamSize tướng sở hữu có lực đứng một mình cao nhất (bỏ tướng đang đi công tác), xếp hàng theo vai. */
export function bestDefense(state: PlayerState, c: GameContent = content()): Slot[] {
  const codex = playerCodexBonus(state, c);
  const top = Object.keys(state.heroes)
    .filter(id => c.sim.heroes[id] && !heroAway(state, id))
    .map(id => ({ id, p: teamPower([heroInput(state, id, 4, c, codex)], c.sim) }))
    .sort((a, b) => b.p - a.p || (a.id < b.id ? -1 : 1))
    .slice(0, c.campaign.teamSize);
  const used = new Set<number>();
  return top.map(({ id }) => {
    const want = rowPref(id, c);
    const cell = [want, ...[0, 1, 2].filter(r => r !== want)].flatMap(r => ROW_CELLS[r]!).find(x => !used.has(x))!;
    used.add(cell);
    return { heroId: id, cell };
  });
}

export async function virtualSetDefense(env: Env, row: VirtualRow): Promise<Op<{ slots: Slot[] }>> {
  const state = await playerStub(env, row.id).peekState();
  const slots = bestDefense(state);
  if (!slots.length) return { ok: false, error: 'Không có tướng' };
  const res = await virtualCmd(env, row.id, { kind: 'set_lineup', lineup: 'defense', slots }, state);
  return res.ok ? { ok: true, slots } : res;
}

// Đấu trường

/** Số trận Đấu trường đã nộp trong ngày game của now (theo lịch sử, đủ cho vài trận mỗi ngày). */
export function arenaFightsToday(state: PlayerState, now: number): number {
  const day = guildDay(now);
  return state.arena.history.filter(r => guildDay(r.at) === day).length;
}

/**
 * Ô đối thủ bậc thang: ô 0 gần nhất 40%, ô 1 30%, ô 2 20%, ô cuối (nhảy cóc) 10%; ít ô hơn thì dồn về ô gần.
 */
export function pickSeatSlot(n: number, rand: () => number = Math.random): number {
  if (n <= 1) return 0;
  const w = [0.4, 0.3, 0.2, 0.1].slice(0, n);
  const total = w.reduce((a, b) => a + b, 0);
  let x = rand() * total;
  for (let i = 0; i < w.length; i++) {
    x -= w[i]!;
    if (x < 0) return i;
  }
  return w.length - 1;
}

/** Lỗi của arena_fight khi ghế mục tiêu đã đổi chủ (core STALE_TARGET) hay chưa có bộ đối thủ: làm mới rồi thử lại một lần. */
const STALE_RE = /đổi chủ|làm mới|không còn|chưa khóa|Không có đối thủ/i;

/**
 * Mở trận spec bằng người ảo id rồi đánh tới khi có kết quả: chạy sim của phiên, nộp, và ở lượt ba đội thì mở tiếp trận kế.
 * startError là chưa mở được trận nào.
 */
export async function virtualFight(env: Env, id: string, spec: Extract<BattleSpec, { mode: 'arena' | 'guild_war' }>, state: PlayerState):
  Promise<{ ok: true; result: CmdResult } | { ok: false; error: string; startError?: true }> {
  const c = content();
  const stub = playerStub(env, id);
  let s = state;
  for (let round = 0; ; round++) {
    const st = await virtualCmd(env, id, { kind: 'start_battle', spec: { ...spec, multi: true, ...(round ? { round } : {}) } }, s);
    if (!st.ok) return { ok: false, error: st.error, ...(round ? {} : { startError: true as const }) };
    s = await stub.peekState();
    const session = s.battle.session;
    if (!session || session.spec.mode !== spec.mode) return { ok: false, error: 'Không mở được phiên trận' };
    const log = simulateBattle(battleInputFor(s, session, c), c.sim);
    const sub = await virtualCmd(env, id, {
      kind: 'submit_battle', battleId: session.id, inputs: log.inputs,
      summary: { winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}), ...battleStats(log) }
    }, s);
    if (!sub.ok) return sub;
    if (sub.result.meta?.['rejected'] === true) return { ok: false, error: `Trận bị xác thực từ chối: ${String(sub.result.meta['reason'] ?? '')}` };
    if (sub.result.meta?.['decided'] !== false) return sub;
    s = await stub.peekState();
  }
}

/**
 * Đánh tối đa count trận bậc thang như người thật: lượt đầu (hay chưa có bộ đối thủ) thì arena_refresh (miễn phí, bộ
 * mới theo hạng hiện tại trên ArenaLadder), mỗi trận start_battle { mode: 'arena', slot } (hook khóa ghế), chạy sim của phiên và
 * submit_battle (hook xét đổi chỗ, báo bên phòng thủ). Ghế đã đổi chủ thì làm mới và thử lại một lần. Hết vé thì dừng (note).
 * fights là số trận đã nộp, rank là hạng sau cùng theo state.
 */
export async function virtualArena(env: Env, row: VirtualRow, count: number): Promise<{ fights: number; wins: number; rank?: number; error?: string; note?: string }> {
  const c = content();
  const stub = playerStub(env, row.id);
  let s = await stub.peekState();
  let fights = 0;
  let wins = 0;
  const done = (x: { error?: string; note?: string } = {}) => ({ fights, wins, rank: s.arena.rank ?? 0, ...x });
  const refresh = async (): Promise<string | null> => {
    const r = await virtualCmd(env, row.id, { kind: 'arena_refresh' }, s);
    s = await stub.peekState();
    return r.ok ? null : r.error;
  };
  for (let i = 0; i < count; i++) {
    const v = arenaView(s, { now: Date.now(), content: c });
    if (!v.unlocked) return done({ error: v.lock || 'Đấu trường chưa mở' });
    if (!v.attack.length) return done({ error: 'Đội tấn công trống' });
    if (v.tickets <= 0) return done({ note: `${row.name}: hết vé sau ${fights} trận` });
    if (i === 0 || !(s.arena.foes?.length)) {
      const err = await refresh();
      if (err && !(s.arena.foes?.length)) return done({ error: `Làm mới: ${err}` });
    }
    const foes = s.arena.foes ?? [];
    if (!foes.length) return done({ note: `${row.name}: không còn ai ở trên (hạng ${s.arena.rank ?? 0})` });
    let sub = await virtualFight(env, row.id, { mode: 'arena', slot: pickSeatSlot(foes.length) }, s);
    if (!sub.ok && sub.startError && STALE_RE.test(sub.error)) {
      await refresh();
      const again = s.arena.foes ?? [];
      if (!again.length) return done({ note: `${row.name}: không còn ai ở trên` });
      sub = await virtualFight(env, row.id, { mode: 'arena', slot: pickSeatSlot(again.length) }, s);
    }
    if (!sub.ok) return done({ error: sub.error });
    fights++;
    if (sub.result.meta?.['win'] === true) wins++;
    s = await stub.peekState();
  }
  return done();
}

// Lệnh admin

const empty = (action: AdminVirtualActionBody['action']): AdminVirtualActionResponse => ({ action, done: 0, failed: [], notes: [] });

export async function runVirtualAction(env: Env, body: AdminVirtualActionBody, now: number): Promise<AdminVirtualActionResponse> {
  const res = empty(body.action);
  const { rows, missing } = await selectVirtual(env, body.target);
  for (const id of missing) res.failed.push({ id, error: 'Không phải người ảo' });
  if (!rows.length) {
    res.notes.push('Không có người ảo nào khớp');
    return res;
  }
  const each = async (fn: (r: VirtualRow) => Promise<Op<Record<string, unknown>>>) => {
    const out = await eachLimit(rows, POOL, async r => {
      try {
        return await fn(r);
      } catch (e) {
        return { ok: false as const, error: errText(e) };
      }
    });
    out.forEach((x, i) => (x.ok ? res.done++ : res.failed.push({ id: rows[i]!.id, error: x.error })));
    return out;
  };

  switch (body.action) {
    case 'guild_join': {
      const gid = body.guildId;
      if (!gid) {
        res.notes.push('Thiếu guildId');
        return res;
      }
      const out = await each(r => virtualJoin(env, r, gid, now));
      const applied = out.filter(x => x.ok && x.applied).length;
      if (applied) res.notes.push(`${applied} người đã gửi đơn (bang duyệt tay)`);
      return res;
    }
    case 'guild_create': {
      // Nối tiếp để số thêm vào tên khi trùng tăng dần đúng thứ tự.
      for (const r of rows) {
        try {
          const x = await virtualCreateGuild(env, r, body.guildName, r.batch, now);
          if (!x.ok) {
            res.failed.push({ id: r.id, error: x.error });
            continue;
          }
          res.done++;
          res.notes.push(`${r.name} lập bang ${x.name} (${x.guildId})${x.topped ? ', đã bù phí lập bang' : ''}`);
        } catch (e) {
          res.failed.push({ id: r.id, error: errText(e) });
        }
      }
      return res;
    }
    case 'guild_leave':
      await each(r => virtualLeaveGuild(env, r));
      return res;
    case 'chat': {
      if (body.topic && !virtualChat.topics[body.topic]?.length) {
        res.notes.push(`Không có chủ đề ${body.topic}`);
        return res;
      }
      const out = await virtualChatAll(env, rows, body.text, body.topic);
      res.done = out.done.length;
      res.failed.push(...out.failed);
      await touchVirtual(env, out.done, now);
      return res;
    }
    case 'set_defense':
      await each(r => virtualSetDefense(env, r));
      return res;
    case 'arena_fight': {
      const count = Math.max(1, Math.min(10, Math.floor(body.count ?? 1)));
      const people = Math.max(1, Math.floor(ARENA_MAX_FIGHTS / count));
      const chosen = rows.slice(0, people);
      if (rows.length > chosen.length) res.notes.push(`Mỗi lệnh tối đa ${ARENA_MAX_FIGHTS} trận: chỉ ${chosen.length}/${rows.length} người đánh`);
      let fights = 0;
      let wins = 0;
      const fought: string[] = [];
      const out = await eachLimit(chosen, POOL, async r => {
        try {
          return await virtualArena(env, r, count);
        } catch (e) {
          return { fights: 0, wins: 0, error: errText(e) };
        }
      });
      out.forEach((x, i) => {
        const r = chosen[i]!;
        fights += x.fights;
        wins += x.wins;
        if (x.fights > 0) fought.push(r.id);
        if (x.note) res.notes.push(x.note);
        if (x.error) res.failed.push({ id: r.id, error: x.error });
        else if (x.fights > 0) res.done++;
      });
      res.notes.push(`Đã đánh ${fights} trận, thắng ${wins}`);
      await touchVirtual(env, fought, now);
      return res;
    }
    case 'friend_invite': {
      const x = await virtualFriendInvite(env, rows, body.toPlayerId, now);
      return { ...res, done: x.done, failed: [...res.failed, ...x.failed], notes: x.notes };
    }
    case 'guild_war_signup': {
      const x = await virtualGuildWarSignup(env, rows, now);
      return { ...res, done: x.done, failed: [...res.failed, ...x.failed], notes: x.notes };
    }
    case 'event_boss_fight': {
      // Mùa 2 con-lai: mỗi lượt chạy sim ở PlayerActor, nên giới hạn tổng lượt một lệnh như Đấu trường.
      const count = Math.max(1, Math.min(EVENT_BOSS_MAX_COUNT, Math.floor(body.count ?? 1)));
      const people = Math.max(1, Math.floor(ARENA_MAX_FIGHTS / count));
      const chosen = rows.slice(0, people);
      if (rows.length > chosen.length) res.notes.push(`Mỗi lệnh tối đa ${ARENA_MAX_FIGHTS} lượt: chỉ ${chosen.length}/${rows.length} người đánh`);
      const out = await eachLimit(chosen, POOL, async r => {
        try {
          return await virtualEventBoss(env, r, body.event, count, now);
        } catch (e) {
          return { fights: 0, pct: 0, damage: 0, points: 0, error: errText(e) };
        }
      });
      let fights = 0, damage = 0, points = 0, pct = 0;
      const fought: string[] = [];
      out.forEach((x, i) => {
        const r = chosen[i]!;
        fights += x.fights; damage += x.damage; points += x.points; pct += x.pct;
        if (x.fights > 0) fought.push(r.id);
        if (x.note) res.notes.push(x.note);
        if (x.error) res.failed.push({ id: r.id, error: x.error });
        else if (x.fights > 0) res.done++;
      });
      res.notes.push(`Đã đánh ${fights} lượt, bào ${damage.toLocaleString('vi-VN')} máu${fights ? ` (trung bình ${Math.round(pct / fights)}% mỗi lượt)` : ''}, cộng ${points} điểm`);
      await touchVirtual(env, fought, now);
      return res;
    }
    case 'event_points': {
      const event = body.event;
      const pts = Math.floor(body.points ?? 0);
      if (!event || !(pts >= 1)) {
        res.notes.push('Thiếu event hoặc points');
        return res;
      }
      const out = await each(async r => {
        const x = await virtualEventPoints(env, r, event, pts);
        return x.ok ? { ok: true as const, total: x.total } : x;
      });
      const done = out.filter(x => x.ok).length;
      if (done) res.notes.push(`${done} người cộng ${pts} điểm vào ${event}`);
      await touchVirtual(env, rows.filter((_, i) => out[i]?.ok).map(r => r.id), now);
      return res;
    }
    default:
      res.notes.push(`Lệnh không rõ: ${String(body.action)}`);
      return res;
  }
}
