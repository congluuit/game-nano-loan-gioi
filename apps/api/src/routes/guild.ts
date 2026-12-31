// Route bang /v1/guild/*. Hợp đồng ở @nxt/core net-guild.ts. Sau requireSession.
// Route đọc state người chơi bằng PlayerActor.peekState (bang đang ở, ải, lực chiến, lúc rời bang) rồi gọi GuildActor; mọi thay
// đổi tư cách do GuildActor làm (giữ chỗ, khóa D1 guild_players, guild_sync qua PlayerActor.system). Danh bạ ở D1 bảng guilds
// migrations/0004_guild.sql: tên duy nhất theo guildNameKey, tìm theo tên, gợi ý bang còn chỗ hợp ải.
// migrations/0021_world.sql: bang thuộc cụm của người lập (guilds.world_id = c.var.worldId); tên duy nhất trong cụm
// (UNIQUE(world_id, name_key)); tìm, gợi ý, vào, xem bang chỉ trong cụm của người gọi. GuildActor giữ tên `g:<id>`, route tạo bang
// ghi sổ world_objects.
// Gộp máy chủ: POST /v1/guild/rename GuildRenameBody -> GuildRenameResponse, bang trưởng đổi tên miễn phí một lần
// (GuildActor.rename); GET /v1/guild trả guild.renameFree khi còn lượt.
import { Hono } from 'hono';
import type { Context } from 'hono';
import type {
  GuildCreateBody, GuildJoinMode, GuildListResponse, GuildMeResponse, GuildPublicResponse, GuildRankResponse, GuildRenameBody, GuildRenameResponse, GuildRole,
  GuildSettingsBody, GuildSummary, PlayerState
} from '@nxt/core';
import { guildData } from '@nxt/data';
import type { AppEnv, Env } from '../env';
import { guildName } from '../names';
import { noteWorldObject } from '../servers/world-objects';
import type { GuildOp } from '../objects/GuildActor';
import { cleanGuildName, cleanText, guildNameKey, profileOf, rejoinAt, shortId } from '../objects/guild-util';
import { errorJson } from './errors';

export const guildRoutes = new Hono<AppEnv>();

type C = Context<AppEnv>;

const PAGE = 20;
/** Giữ tên của bang đang tạo dở quá lâu (DO không trả lời) thì cho người khác lấy lại tên. */
const PENDING_NAME_MS = 3_600_000;
const MAX_STAGE_REQ = 10_000;
const JOIN_MODES: readonly GuildJoinMode[] = ['open', 'approval'];
const ID_RE = /^[a-z0-9]{4,32}$/;

const playerStub = (env: Env, playerId: string) => env.PLAYER.get(env.PLAYER.idFromName(playerId));
const guildStub = (env: Env, guildId: string) => env.GUILD.get(env.GUILD.idFromName(guildName(guildId)));

/** Bang có trong danh bạ, đang chạy và thuộc cụm worldId (không mở DO cho id lạ). */
async function listed(env: Env, guildId: string, worldId: string): Promise<boolean> {
  return !!(await env.DB.prepare("SELECT 1 AS x FROM guilds WHERE id = ?1 AND status = 'active' AND world_id = ?2").bind(guildId, worldId ?? '').first());
}

async function lockOf(env: Env, playerId: string): Promise<string> {
  const row = await env.DB.prepare('SELECT guild_id FROM guild_players WHERE player_id = ?1').bind(playerId).first<{ guild_id: string }>();
  return row?.guild_id ?? '';
}

/** Bang người chơi đang ở: theo state, state chưa kịp đồng bộ thì theo khóa D1. */
async function guildIdOf(env: Env, playerId: string, state: PlayerState): Promise<string> {
  return state.guild?.id || (await lockOf(env, playerId));
}

async function me(c: C, state?: PlayerState, extra: Partial<GuildMeResponse> = {}): Promise<GuildMeResponse> {
  const env = c.env;
  const playerId = c.var.playerId;
  const s = state ?? (await playerStub(env, playerId).peekState());
  const now = Date.now();
  const lock = await lockOf(env, playerId);
  const gid = s.guild?.id || lock;
  const guild = gid ? await guildStub(env, gid).info(playerId, profileOf(s)) : null;
  // State còn trỏ tới bang mà bang không nhận và D1 không giữ khóa nào (bang đã mất): gỡ liên kết, không phạt chờ.
  if (!guild && s.guild?.id && !lock) {
    try {
      await playerStub(env, playerId).system({ kind: 'guild_sync', guild: null, reason: 'disband' });
    } catch (e) {
      console.error(`guild: gỡ liên kết cũ của ${playerId} lỗi`, e);
    }
  }
  let pending: string[] = [];
  if (!guild) {
    const rows = await env.DB.prepare('SELECT guild_id FROM guild_applications WHERE player_id = ?1 ORDER BY at').bind(playerId).all<{ guild_id: string }>();
    pending = rows.results.map(r => r.guild_id);
  }
  return { guild, ...(pending.length ? { pending } : {}), rejoinAt: rejoinAt(s, now), serverNow: now, ...extra };
}

function opError(c: C, res: GuildOp) {
  return res.ok ? null : errorJson(c, res.status, res.error);
}

async function body<T>(c: C): Promise<Partial<T>> {
  try {
    const b = await c.req.json<unknown>();
    return b && typeof b === 'object' ? (b as Partial<T>) : {};
  } catch {
    return {};
  }
}

const isStage = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_STAGE_REQ;

/** Kiểm phần sửa được của bang; lỗi trả chuỗi. */
function cleanSettings(b: Partial<GuildSettingsBody>): GuildSettingsBody | string {
  const out: GuildSettingsBody = {};
  if (b.badge !== undefined) {
    if (typeof b.badge !== 'string' || !guildData.badges.includes(b.badge)) return 'Huy hiệu không hợp lệ';
    out.badge = b.badge;
  }
  if (b.intro !== undefined) out.intro = cleanText(b.intro, guildData.intro.max);
  if (b.notice !== undefined) out.notice = cleanText(b.notice, guildData.notice.max);
  if (b.joinMode !== undefined) {
    if (!JOIN_MODES.includes(b.joinMode as GuildJoinMode)) return 'Cách nhận người không hợp lệ';
    out.joinMode = b.joinMode;
  }
  if (b.minStage !== undefined) {
    if (!isStage(b.minStage)) return 'Ải tối thiểu không hợp lệ';
    out.minStage = b.minStage;
  }
  return out;
}

const have = (s: PlayerState, item: string): number => (s.items as Record<string, number | undefined>)[item] ?? 0;

guildRoutes.get('/guild', async c => c.json(await me(c)));

guildRoutes.get('/guild/list', async c => {
  const page = Math.max(0, Math.min(50, Math.floor(Number(c.req.query('page') ?? 0)) || 0));
  const q = guildNameKey(String(c.req.query('q') ?? '').slice(0, 40));
  const cols = 'id, name, badge, level, member_count, max_members, leader_name, intro, join_mode, min_stage, power';
  const world = c.var.worldId ?? '';
  let stmt: D1PreparedStatement;
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, m => `\\${m}`)}%`;
    stmt = c.env.DB.prepare(`SELECT ${cols} FROM guilds WHERE status = 'active' AND world_id = ?5 AND name_key LIKE ?1 ESCAPE '\\'
      ORDER BY (name_key = ?2) DESC, (member_count < max_members) DESC, level DESC, power DESC LIMIT ?3 OFFSET ?4`)
      .bind(like, q, PAGE + 1, page * PAGE, world);
  } else {
    const state = await playerStub(c.env, c.var.playerId).peekState();
    const mine = await guildIdOf(c.env, c.var.playerId, state);
    stmt = c.env.DB.prepare(`SELECT ${cols} FROM guilds WHERE status = 'active' AND world_id = ?5 AND member_count < max_members
      AND min_stage <= ?1 AND id <> ?2 ORDER BY level DESC, member_count DESC, power DESC LIMIT ?3 OFFSET ?4`)
      .bind(state.campaign.cleared, mine, PAGE + 1, page * PAGE, world);
  }
  const rows = (await stmt.all<Record<string, string | number>>()).results;
  const guilds = rows.slice(0, PAGE).map((r): GuildSummary => ({
    id: String(r['id']), name: String(r['name']), badge: String(r['badge']), level: Number(r['level']),
    memberCount: Number(r['member_count']), maxMembers: Number(r['max_members']), leaderName: String(r['leader_name']),
    intro: String(r['intro']), joinMode: String(r['join_mode']) as GuildJoinMode, minStage: Number(r['min_stage']), power: Number(r['power'])
  }));
  return c.json({ guilds, page, more: rows.length > PAGE } satisfies GuildListResponse);
});

guildRoutes.post('/guild/create', async c => {
  const b = await body<GuildCreateBody>(c);
  const named = cleanGuildName(b.name);
  if ('error' in named) return errorJson(c, 400, named.error);
  const set = cleanSettings({ badge: b.badge ?? '', intro: b.intro ?? '', joinMode: b.joinMode ?? 'open', minStage: b.minStage ?? 0 });
  if (typeof set === 'string') return errorJson(c, 400, set);
  const playerId = c.var.playerId;
  const env = c.env;
  const state = await playerStub(env, playerId).peekState();
  const now = Date.now();
  if (state.guild?.id || (await lockOf(env, playerId))) return errorJson(c, 409, 'Bạn đang ở một bang, rời bang trước khi lập bang mới');
  if (rejoinAt(state, now)) return errorJson(c, 403, `Vừa rời bang, chờ ${guildData.rejoinHours} giờ mới lập bang mới`);
  if (state.campaign.cleared < guildData.createMinStage) return errorJson(c, 403, `Qua ải ${guildData.createMinStage} mới lập được bang`);
  const short = guildData.createCost.find(r => have(state, r.item) < r.qty);
  if (short) return errorJson(c, 400, `Không đủ ${short.qty} ${short.item} để lập bang`);
  const guildId = shortId(10);
  const key = guildNameKey(named.name);
  const leader = profileOf(state);
  const world = c.var.worldId ?? '';
  await env.DB.prepare("DELETE FROM guilds WHERE world_id = ?3 AND name_key = ?1 AND status = 'pending' AND created_at < ?2")
    .bind(key, now - PENDING_NAME_MS, world).run();
  try {
    await env.DB.prepare(`INSERT INTO guilds (id, world_id, name, name_key, badge, intro, join_mode, min_stage, level, member_count, max_members,
        power, leader_id, leader_name, status, created_at, updated_at) VALUES (?1, ?12, ?2, ?3, ?4, ?5, ?6, ?7, 1, 1, 0, ?8, ?9, ?10, 'pending', ?11, ?11)`)
      .bind(guildId, named.name, key, set.badge!, set.intro ?? '', set.joinMode!, set.minStage ?? 0, leader.power, playerId, leader.name, now, world).run();
  } catch (e) {
    if (/UNIQUE/i.test(String(e))) return errorJson(c, 409, 'Tên bang đã có người dùng');
    throw e;
  }
  await noteWorldObject(env, world, 'GUILD', guildName(guildId), now);
  const res = await guildStub(env, guildId).create({
    guildId, name: named.name, badge: set.badge!, intro: set.intro ?? '', joinMode: set.joinMode!, minStage: set.minStage ?? 0,
    leaderId: playerId, leader
  });
  return opError(c, res) ?? c.json(await me(c));
});

guildRoutes.post('/guild/join', async c => {
  const b = await body<{ guildId: string }>(c);
  if (typeof b.guildId !== 'string' || !ID_RE.test(b.guildId)) return errorJson(c, 400, 'Thiếu id bang');
  const playerId = c.var.playerId;
  const state = await playerStub(c.env, playerId).peekState();
  const cur = await guildIdOf(c.env, playerId, state);
  if (cur === b.guildId) return c.json(await me(c, state));
  if (cur) return errorJson(c, 409, 'Bạn đang ở một bang, rời bang trước');
  if (rejoinAt(state, Date.now())) return errorJson(c, 403, `Vừa rời bang, chờ ${guildData.rejoinHours} giờ mới vào bang khác`);
  if (!(await listed(c.env, b.guildId, c.var.worldId))) return errorJson(c, 404, 'Không có bang này');
  const res = await guildStub(c.env, b.guildId).join(playerId, profileOf(state));
  return opError(c, res) ?? c.json(await me(c, undefined, res.ok && res.applied ? { applied: true } : {}));
});

/** Thao tác của thành viên lên bang mình đang ở. */
async function onMyGuild(c: C, run: (g: ReturnType<typeof guildStub>, playerId: string) => Promise<GuildOp>) {
  const playerId = c.var.playerId;
  const state = await playerStub(c.env, playerId).peekState();
  const gid = await guildIdOf(c.env, playerId, state);
  if (!gid) return errorJson(c, 404, 'Bạn chưa vào bang');
  const res = await run(guildStub(c.env, gid), playerId);
  return opError(c, res) ?? c.json(await me(c));
}

guildRoutes.post('/guild/leave', c => onMyGuild(c, (g, me) => g.leave(me)));

guildRoutes.post('/guild/kick', async c => {
  const b = await body<{ playerId: string }>(c);
  if (typeof b.playerId !== 'string' || !b.playerId) return errorJson(c, 400, 'Thiếu người cần đuổi');
  return onMyGuild(c, (g, me) => g.kick(me, b.playerId!));
});

guildRoutes.post('/guild/role', async c => {
  const b = await body<{ playerId: string; role: GuildRole }>(c);
  if (typeof b.playerId !== 'string' || !b.playerId) return errorJson(c, 400, 'Thiếu người cần đổi chức');
  if (b.role !== 'leader' && b.role !== 'officer' && b.role !== 'member') return errorJson(c, 400, 'Chức không hợp lệ');
  return onMyGuild(c, (g, me) => g.setRole(me, b.playerId!, b.role!));
});

guildRoutes.post('/guild/approve', async c => {
  const b = await body<{ playerId: string; accept: boolean }>(c);
  if (typeof b.playerId !== 'string' || !b.playerId) return errorJson(c, 400, 'Thiếu người xin vào');
  return onMyGuild(c, (g, me) => g.approve(me, b.playerId!, b.accept === true));
});

guildRoutes.post('/guild/settings', async c => {
  const set = cleanSettings(await body<GuildSettingsBody>(c));
  if (typeof set === 'string') return errorJson(c, 400, set);
  return onMyGuild(c, (g, me) => g.settings(me, set));
});

// Gộp máy chủ: bang trưởng đổi tên miễn phí một lần sau khi bang bị thêm hậu tố lúc gộp (GuildActor cờ renameFree).
// Luật tên như lúc lập bang (cleanGuildName), trùng trong cụm thì 409. Trả GuildRenameResponse.
guildRoutes.post('/guild/rename', async c => {
  const b = await body<GuildRenameBody>(c);
  const named = cleanGuildName(b.name);
  if ('error' in named) return errorJson(c, 400, named.error);
  const playerId = c.var.playerId;
  const state = await playerStub(c.env, playerId).peekState();
  const gid = await guildIdOf(c.env, playerId, state);
  if (!gid) return errorJson(c, 404, 'Bạn chưa vào bang');
  await c.env.DB.prepare("DELETE FROM guilds WHERE world_id = ?3 AND name_key = ?1 AND status = 'pending' AND created_at < ?2")
    .bind(guildNameKey(named.name), Date.now() - PENDING_NAME_MS, c.var.worldId ?? '').run();
  const res = await guildStub(c.env, gid).rename(playerId, named.name);
  return opError(c, res) ?? c.json({ ok: true, name: res.ok ? (res.name ?? named.name) : named.name } satisfies GuildRenameResponse);
});

/** Dòng D1 của bảng guilds thành GuildSummary. */
function summaryOf(r: Record<string, string | number>): GuildSummary {
  return {
    id: String(r['id']), name: String(r['name']), badge: String(r['badge']), level: Number(r['level']),
    memberCount: Number(r['member_count']), maxMembers: Number(r['max_members']), leaderName: String(r['leader_name']),
    intro: String(r['intro']), joinMode: String(r['join_mode']) as GuildJoinMode, minStage: Number(r['min_stage']), power: Number(r['power'])
  };
}

// Bảng xếp hạng bang của cụm. Xếp theo cấp bang, rồi tổng lực chiến (GuildActor cập nhật cột power), rồi số người.
// Chỉ vinh danh, không thưởng. Bang của tôi ngoài top thì đếm số bang đứng trên để ra hạng (migration 0026 có chỉ mục).
const RANK_TOP = 50;
guildRoutes.get('/guild/rank', async c => {
  const world = c.var.worldId ?? '';
  const cols = 'id, name, badge, level, member_count, max_members, leader_name, intro, join_mode, min_stage, power';
  const rows = (await c.env.DB.prepare(`SELECT ${cols} FROM guilds WHERE status = 'active' AND world_id = ?1
    ORDER BY level DESC, power DESC, member_count DESC, created_at ASC LIMIT ?2`).bind(world, RANK_TOP).all<Record<string, string | number>>()).results;
  const guilds = rows.map((r, i) => ({ ...summaryOf(r), rank: i + 1 }));
  let mine: GuildRankResponse['mine'] = null;
  const state = await playerStub(c.env, c.var.playerId).peekState();
  const gid = await guildIdOf(c.env, c.var.playerId, state);
  if (gid && !guilds.some(g => g.id === gid)) {
    const me = await c.env.DB.prepare(`SELECT ${cols} FROM guilds WHERE id = ?1 AND world_id = ?2 AND status = 'active'`).bind(gid, world).first<Record<string, string | number>>();
    if (me) {
      const above = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM guilds WHERE status = 'active' AND world_id = ?1
        AND (level > ?2 OR (level = ?2 AND power > ?3) OR (level = ?2 AND power = ?3 AND member_count > ?4))`)
        .bind(world, Number(me['level']), Number(me['power']), Number(me['member_count'])).first<{ n: number }>();
      mine = { rank: (above?.n ?? 0) + 1, guild: summaryOf(me) };
    }
  }
  return c.json({ guilds, mine } satisfies GuildRankResponse);
});

guildRoutes.get('/guild/:id', async c => {
  const id = c.req.param('id');
  if (!ID_RE.test(id) || !(await listed(c.env, id, c.var.worldId))) return errorJson(c, 404, 'Không có bang này');
  const guild = await guildStub(c.env, id).publicInfo();
  if (!guild) return errorJson(c, 404, 'Không có bang này');
  return c.json({ guild } satisfies GuildPublicResponse);
});
