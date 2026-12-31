// Bang phía người chơi. Số liệu ở @nxt/data guild.ts (ctx.content.guild).
// Danh sách thành viên, chat, máu Boss Bang, yêu cầu xin mảnh nằm ở GuildActor của server; reducer chỉ trừ cộng tài nguyên của
// người chơi và đếm theo ngày game (state.guild), dữ liệu bang đọc ở ctx.ext.guild (server cấp, thiếu thì từ chối).
//   - Đếm theo ngày: state.guild.day lệch ngày game lúc chạy lệnh thì contributed, bossFights, requested, donated đọc như rỗng
//     (guildToday). Liên kết bang (id, name, role, joinedAt, leftAt) không theo ngày. Rời bang giữ nguyên đếm trong ngày nên đổi
//     bang không đóng góp, xin, cho thêm được.
//   - Lệnh bang của người chơi (guild_contribute, guild_request, guild_donate, Boss Bang) cần state.guild.id và ctx.ext.guild cùng
//     id (memberError). Bản offline không có ext nên mọi lệnh bang từ chối.
//   - guild_sync (chỉ ctx.system, GuildActor gọi qua PlayerActor.system): guild khác null đặt liên kết (id đổi thì joinedAt = now);
//     reason create, join sang bang khác id trong lúc chờ rejoinHours kể từ leftAt thì từ chối; cost trừ cùng lúc, thiếu thì từ
//     chối (server hủy thao tác). guild null xóa liên kết; reason leave, kick đặt leftAt = now (disband không phạt chờ).
//     meta: guildId, role, reason, joined (vừa vào bang mới), left (vừa rời), leftAt, rejoinAt.
//   - guild_contribute { tier }: mỗi mức một lần mỗi ngày, trừ cost, cộng reward. meta: guildId, tier, exp (GuildActor cộng vào
//     bang), left (số mức còn đóng góp được hôm nay).
//   - guild_request { heroId }: mỗi ngày một lần, tướng đang có, bậc có trong request.need. Không trừ cộng gì, chỉ đánh dấu
//     requested. meta: guildId, requestId (sinh bằng ctx.rng, hook dùng làm id yêu cầu ở GuildActor), heroId, item, need, day.
//   - guild_donate { requestId, qty }: ctx.ext.guild.request phải là yêu cầu requestId (server đã kiểm cùng bang, không phải của
//     chính người cho). qty nguyên từ 1, không quá phần còn thiếu (need - got), phần còn được cho yêu cầu này (donateMax - mine)
//     và phần còn trong ngày (donatePerDay - donated). Trừ mảnh riêng của mình, cộng donateReward x qty. meta: guildId,
//     requestId, heroId, item, qty, to (playerId người xin; mảnh tới họ bằng thư hệ thống do hook gửi).
//   - Boss Bang: start_battle { mode: 'guild_boss', boss } gọi guildBossStart (reducers/battle.ts): boss phải là boss của ngày
//     (guildBossOfDay), ext.guild.boss phải trùng ngày, trùng boss, còn máu; còn lượt trong ngày (fightsPerDay), đội Săn Boss có
//     người. Lượt trừ ở lúc mở trận (bossFights tăng). Phiên trận giữ đủ số để dựng lại trận không cần ext (GuildBossSpec: bang,
//     ngày, ải gốc, máu chung lúc vào trận, máu tham chiếu), battleInputFor đọc từ đó. submit_battle khớp sim thì guildBossSettle:
//     damage = score.bossDamage kẹp 0 tới hp lúc vào trận, thưởng guildBossFightReward theo máu tham chiếu. Lượt nộp sau giờ đổi
//     ngày vẫn được thưởng, meta stale true (hook không trừ máu ngày mới). meta: guildId, boss, day, damage, killed (lượt này hạ
//     nốt phần máu chung lúc vào trận), pct (phần trăm máu tham chiếu tính thưởng), hp, maxHp (máu chung lúc vào trận), stale.
import {
  bossBattle, guildBossFightReward, mergeReward, guildBossOfDay, guildBossPct, guildBossRefHp, guildContributeTier, guildDonateReward,
  guildRequestNeed
} from '@nxt/data';
import type { BossBattleDef, Reward } from '@nxt/data';
import type { BattleLog } from '@nxt/sim';
import type { ApplyResult, Command, CommandResult, GuildSyncReason } from '../commands';
import type { Ctx, GameContent, ServerExt } from '../ctx';
import type { BattleSpec, GuildRole, GuildState, PlayerState, Slot } from '../state';
import { bossLineup, bossPower } from './boss';
import { dayKey } from './daily';
import { sweepLock } from './entitlements';
import { grant, spend } from './items';
import { shardItem } from './progression';
import { fail, isInt, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;

const HOUR_MS = 60 * 60 * 1000;
const ROLES: readonly GuildRole[] = ['leader', 'officer', 'member'];
const REASONS: readonly GuildSyncReason[] = ['create', 'join', 'role', 'leave', 'kick', 'disband'];
/** Độ dài tối đa của id bang nhận ở guild_sync. */
const MAX_ID = 64;

/** Bang server cấp cho lệnh (ServerExt.guild). */
export type GuildExt = NonNullable<ServerExt['guild']>;
/** Máu chung lúc này của Boss Bang hôm nay. */
export type GuildBossLive = NonNullable<GuildExt['boss']>;
/** Yêu cầu xin mảnh mà guild_donate nhắm tới (mine là số mảnh chính người cho đã cho yêu cầu này). */
export type GuildRequestLive = NonNullable<GuildExt['request']>;

const withGuild = (state: PlayerState, guild: GuildState): PlayerState => ({ ...state, guild });

/** Nhánh bang với đếm theo ngày đã đưa về ngày day (lệch ngày thì đếm rỗng). */
function onDay(g: GuildState, day: string): GuildState {
  return g.day === day ? g : { ...g, day, contributed: [], bossFights: 0, requested: false, donated: 0 };
}

/** Lúc được vào bang khác (leftAt + rejoinHours); 0 là không phải chờ. */
export function guildRejoinAt(state: PlayerState, content: GameContent): number {
  const left = state.guild.leftAt;
  return left > 0 ? left + content.guild.rejoinHours * HOUR_MS : 0;
}

/** Việc bang trong ngày game của now, nhìn từ state (hàm thuần cho UI). */
export interface GuildToday {
  day: string;
  inGuild: boolean;
  guildId: string;
  role: GuildRole | '';
  /** Mức đã đóng góp hôm nay và mức còn đóng góp được (id trong guild.json contribute). */
  contributed: string[];
  contributeLeft: string[];
  bossFights: number;
  /** Lượt Boss Bang còn hôm nay. */
  bossLeft: number;
  /** Boss Bang của ngày (guildBossOfDay). */
  boss: string;
  requested: boolean;
  /** Đang ở bang và chưa xin mảnh hôm nay. */
  canRequest: boolean;
  donated: number;
  /** Số mảnh còn cho được hôm nay. */
  donateLeft: number;
  /** Lúc được vào bang khác; 0 hoặc nhỏ hơn now là không phải chờ. */
  rejoinAt: number;
}

export function guildToday(state: PlayerState, now: number, content: GameContent): GuildToday {
  const d = content.guild;
  const day = dayKey(now, content.economy.daily);
  const g = onDay(state.guild, day);
  const inGuild = g.id !== '';
  const rejoinAt = guildRejoinAt(state, content);
  return {
    day, inGuild, guildId: g.id, role: g.role,
    contributed: g.contributed, contributeLeft: d.contribute.map(t => t.id).filter(id => !g.contributed.includes(id)),
    bossFights: g.bossFights, bossLeft: Math.max(0, d.boss.fightsPerDay - g.bossFights), boss: guildBossOfDay(day, d, content.boss),
    requested: g.requested, canRequest: inGuild && !g.requested,
    donated: g.donated, donateLeft: Math.max(0, d.request.donatePerDay - g.donated),
    rejoinAt: rejoinAt > now ? rejoinAt : 0
  };
}

/** Lý do tướng heroId không xin mảnh được (rỗng là xin được; chưa kiểm đang ở bang, lượt trong ngày). */
export function guildRequestError(state: PlayerState, heroId: string, content: GameContent): string {
  const def = typeof heroId === 'string' ? content.sim.heroes[heroId] : undefined;
  if (!def || def.monster) return `Không có tướng ${String(heroId)}`;
  if (!state.heroes[heroId]) return `Chưa có tướng ${def.name}`;
  if (guildRequestNeed(def.rarity, content.guild) <= 0) return `Không xin được mảnh tướng bậc ${def.rarity}`;
  if (!content.items[shardItem(heroId)]) return `Tướng ${def.name} không có mảnh riêng`;
  return '';
}

/** Số mảnh tối đa người chơi còn cho được yêu cầu req lúc now (0 là không cho được). */
export function guildDonateMax(state: PlayerState, req: GuildRequestLive, now: number, content: GameContent): number {
  const r = content.guild.request;
  const today = guildToday(state, now, content);
  const owned = state.items[shardItem(req.heroId)] ?? 0;
  return Math.max(0, Math.min(today.donateLeft, r.donateMax - req.mine, req.need - req.got, owned));
}

/** Lỗi khi lệnh bang không chạy được vì tư cách (rỗng là đang ở bang và server đã cấp dữ liệu cùng bang). */
function memberError(state: PlayerState, ctx: Ctx): string {
  if (!state.guild.id) return 'Chưa vào bang';
  const ext = ctx.ext?.guild;
  if (!ext) return 'Thiếu dữ liệu bang từ server';
  if (ext.id !== state.guild.id) return 'Dữ liệu bang của server không khớp bang đang ở';
  return '';
}

// Guild_sync

function cleanLink(x: unknown): { id: string; name: string; role: GuildRole } | null | undefined {
  if (x === null) return null;
  if (!x || typeof x !== 'object') return undefined;
  const o = x as Record<string, unknown>;
  const id = o['id'];
  const name = o['name'];
  const role = ROLES.find(r => r === o['role']);
  if (typeof id !== 'string' || id === '' || id.length > MAX_ID || typeof name !== 'string' || !role) return undefined;
  return { id, name, role };
}

export function guildSync(state: PlayerState, cmd: Cmd<'guild_sync'>, ctx: Ctx): ApplyResult {
  if (!ctx.system) return fail('Lệnh guild_sync chỉ server gửi');
  const link = cleanLink(cmd.guild);
  if (link === undefined) return fail(`Bang không hợp lệ: ${JSON.stringify(cmd.guild ?? null)}`);
  const reason = cmd.reason;
  if (reason !== undefined && !REASONS.includes(reason)) return fail(`Lý do không hợp lệ: ${String(reason)}`);
  const cost = cmd.cost ?? [];
  if (!Array.isArray(cost)) return fail('cost phải là danh sách vật phẩm');
  const g = state.guild;
  const joined = link !== null && link.id !== g.id;
  const rejoinAt = guildRejoinAt(state, ctx.content);
  if (joined && (reason === 'create' || reason === 'join') && rejoinAt > ctx.now) {
    return fail(`Vừa rời bang, chờ tới ${new Date(rejoinAt).toISOString()} mới vào bang khác`);
  }
  let base = state;
  if (cost.length > 0) {
    const paid = spend(state, cost, ctx);
    if (!paid) return fail(`Không đủ ${cost.map(c => `${c.qty} ${ctx.content.items[c.item]?.name ?? c.item}`).join(', ')}`);
    base = paid;
  }
  let next: GuildState;
  if (link) {
    next = { ...g, id: link.id, name: link.name, role: link.role, joinedAt: joined ? ctx.now : g.joinedAt };
  } else {
    const penalty = reason === 'leave' || reason === 'kick';
    next = { ...g, id: '', name: '', role: '', joinedAt: 0, leftAt: penalty && g.id ? ctx.now : g.leftAt };
  }
  const left = link === null && g.id !== '';
  const out = withGuild(base, next);
  return ok(out, {
    reward: [], cost: cost.length > 0 ? cost : [], meta: {
      guildId: link?.id ?? g.id, role: link?.role ?? '', ...(reason ? { reason } : {}), joined, left, leftAt: next.leftAt,
      rejoinAt: guildRejoinAt(out, ctx.content)
    }
  });
}

// Đóng góp, xin mảnh, cho mảnh

export function guildContribute(state: PlayerState, cmd: Cmd<'guild_contribute'>, ctx: Ctx): ApplyResult {
  const tier = typeof cmd.tier === 'string' ? guildContributeTier(cmd.tier, ctx.content.guild) : undefined;
  if (!tier) return fail(`Không có mức đóng góp ${String(cmd.tier)}`);
  const bad = memberError(state, ctx);
  if (bad) return fail(bad);
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const g = onDay(state.guild, day);
  if (g.contributed.includes(tier.id)) return fail('Hôm nay đã đóng góp mức này');
  const paid = spend(state, tier.cost, ctx);
  if (!paid) return fail(`Không đủ ${tier.cost.map(c => `${c.qty} ${ctx.content.items[c.item]?.name ?? c.item}`).join(', ')}`);
  const granted = grant(paid, tier.reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const contributed = [...g.contributed, tier.id];
  const next = withGuild(granted.state, { ...g, contributed });
  return ok(next, {
    reward: tier.reward, cost: tier.cost, meta: {
      guildId: g.id, tier: tier.id, exp: tier.exp, left: ctx.content.guild.contribute.filter(t => !contributed.includes(t.id)).length
    }
  });
}

export function guildRequest(state: PlayerState, cmd: Cmd<'guild_request'>, ctx: Ctx): ApplyResult {
  const bad = memberError(state, ctx);
  if (bad) return fail(bad);
  const heroErr = guildRequestError(state, cmd.heroId, ctx.content);
  if (heroErr) return fail(heroErr);
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const g = onDay(state.guild, day);
  if (g.requested) return fail('Hôm nay đã xin mảnh rồi');
  const def = ctx.content.sim.heroes[cmd.heroId]!;
  const need = guildRequestNeed(def.rarity, ctx.content.guild);
  const requestId = `rq-${day}-${Math.floor(ctx.rng.next() * 0x7fffffff).toString(36)}`;
  return ok(withGuild(state, { ...g, requested: true }), {
    reward: [], cost: [], meta: { guildId: g.id, requestId, heroId: cmd.heroId, item: shardItem(cmd.heroId), need, day }
  });
}

export function guildDonate(state: PlayerState, cmd: Cmd<'guild_donate'>, ctx: Ctx): ApplyResult {
  if (!isInt(cmd.qty) || cmd.qty < 1) return fail(`Số mảnh phải là số nguyên dương, nhận ${String(cmd.qty)}`);
  const bad = memberError(state, ctx);
  if (bad) return fail(bad);
  const req = ctx.ext!.guild!.request;
  if (!req || typeof cmd.requestId !== 'string' || req.id !== cmd.requestId) return fail('Không tìm thấy yêu cầu xin mảnh này');
  const r = ctx.content.guild.request;
  const item = shardItem(req.heroId);
  if (!ctx.content.items[item]) return fail(`Tướng ${req.heroId} không có mảnh riêng`);
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const g = onDay(state.guild, day);
  const missing = Math.max(0, req.need - req.got);
  if (missing === 0) return fail('Yêu cầu này đã đủ mảnh');
  if (cmd.qty > missing) return fail(`Yêu cầu chỉ còn thiếu ${missing} mảnh`);
  const forReq = Math.max(0, r.donateMax - req.mine);
  if (cmd.qty > forReq) return fail(`Mỗi yêu cầu chỉ cho tối đa ${r.donateMax} mảnh, còn cho được ${forReq}`);
  const forDay = Math.max(0, r.donatePerDay - g.donated);
  if (cmd.qty > forDay) return fail(`Hôm nay còn cho được ${forDay} mảnh (tối đa ${r.donatePerDay} mỗi ngày)`);
  const cost = [{ item, qty: cmd.qty }];
  const paid = spend(state, cost, ctx);
  if (!paid) return fail(`Không đủ mảnh (cần ${cmd.qty}, có ${state.items[item] ?? 0})`);
  const reward = guildDonateReward(cmd.qty, ctx.content.guild);
  const granted = grant(paid, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(withGuild(granted.state, { ...g, donated: g.donated + cmd.qty }), {
    reward, cost, meta: { guildId: g.id, requestId: req.id, heroId: req.heroId, item, qty: cmd.qty, to: req.playerId }
  });
}

// Boss Bang

/** Số của lượt Boss Bang chốt lúc mở trận, giữ trong phiên trận (battle.session.spec). */
export interface GuildBossRun {
  /** Id bang lúc vào trận (hook trừ máu đúng GuildActor). */
  guild: string;
  day: string;
  /** Ải gốc max(1, campaign.cleared). */
  stage: number;
  /** Máu chung lúc vào trận. */
  maxHp: number;
  hp: number;
  /** Máu Săn Boss riêng của người đánh (máu tham chiếu tính thưởng). */
  refHp: number;
}

export type GuildBossSpec = Extract<BattleSpec, { mode: 'guild_boss' }> & GuildBossRun;

const posInt = (n: unknown): n is number => isInt(n) && n > 0;

/** Phiên guild_boss đủ số để dựng lại trận; null là thiếu hoặc hỏng. */
export function guildBossRunOf(spec: BattleSpec): GuildBossSpec | null {
  if (spec.mode !== 'guild_boss') return null;
  const s = spec as Partial<GuildBossSpec>;
  if (typeof s.boss !== 'string' || typeof s.guild !== 'string' || typeof s.day !== 'string') return null;
  if (!posInt(s.stage) || !posInt(s.maxHp) || !posInt(s.hp) || s.hp > s.maxHp || !posInt(s.refHp)) return null;
  return s as GuildBossSpec;
}

/** Máu chung dùng được cho ngày day, boss boss (trùng ngày, trùng boss, máu hợp lệ); không thì null. */
function liveOf(live: GuildBossLive | null | undefined, day: string, boss: string): GuildBossLive | null {
  if (!live || live.day !== day || live.boss !== boss) return null;
  if (!posInt(live.maxHp) || !isInt(live.hp) || live.hp < 0 || live.hp > live.maxHp) return null;
  return live;
}

/** Trạng thái Boss Bang cho màn (hàm thuần). live là máu chung (GuildBossView của /v1/guild); thiếu thì không đánh được. */
export interface GuildBossScreen {
  day: string;
  boss: string;
  fights: number;
  left: number;
  stage: number;
  /** Máu tham chiếu (máu Săn Boss riêng lúc này). */
  refHp: number;
  lineup: Slot[];
  lineupKey: 'boss' | 'campaign';
  /** Máu chung đã ngã. */
  killed: boolean;
  canFight: boolean;
  /** Lý do không đánh được (rỗng khi đánh được). */
  reason: string;
  /** Trận nếu bấm Đánh lúc này (máu chung còn lại); null khi chưa có máu chung hợp lệ. */
  battle: BossBattleDef | null;
}

export function guildBossView(state: PlayerState, opts: { now: number; content: GameContent; live?: GuildBossLive | null }): GuildBossScreen {
  const { content } = opts;
  const today = guildToday(state, opts.now, content);
  const team = bossLineup(state);
  const stage = Math.max(1, state.campaign.cleared);
  const live = liveOf(opts.live, today.day, today.boss);
  const killed = !!live && (live.killed || live.hp <= 0);
  const reason = !today.inGuild ? 'Chưa vào bang'
    : !live ? 'Chưa có máu Boss Bang hôm nay'
    : killed ? 'Boss Bang hôm nay đã ngã'
    : today.bossLeft <= 0 ? 'Hết lượt Boss Bang hôm nay'
    : team.slots.length === 0 ? 'Đội săn boss trống' : '';
  return {
    day: today.day, boss: today.boss, fights: today.bossFights, left: today.bossLeft, stage,
    refHp: guildBossRefHp(bossPower(state, content), stage, content.boss), lineup: team.slots, lineupKey: team.key, killed,
    canFight: reason === '', reason,
    battle: live && !killed ? bossBattle(today.boss, stage, live.maxHp, live.hp, content.boss) : null
  };
}

export type GuildBossStartResult = { ok: true; state: PlayerState; result: CommandResult; spec: GuildBossSpec } | { ok: false; error: string };

/** Mở lượt Boss Bang cho start_battle (xem đầu file). Không dùng ctx.rng (seed do start_battle cấp). */
export function guildBossStart(state: PlayerState, spec: Extract<BattleSpec, { mode: 'guild_boss' }>, ctx: Ctx): GuildBossStartResult {
  const { content } = ctx;
  const bad = memberError(state, ctx);
  if (bad) return { ok: false, error: bad };
  const day = dayKey(ctx.now, content.economy.daily);
  const boss = guildBossOfDay(day, content.guild, content.boss);
  if (spec.boss !== boss) return { ok: false, error: `Boss Bang hôm nay là ${boss}, không phải ${String(spec.boss)}` };
  const live = liveOf(ctx.ext!.guild!.boss, day, boss);
  if (!live) return { ok: false, error: 'Thiếu máu Boss Bang hôm nay từ server' };
  if (live.killed || live.hp <= 0) return { ok: false, error: 'Boss Bang hôm nay đã ngã' };
  const g = onDay(state.guild, day);
  const per = content.guild.boss.fightsPerDay;
  if (g.bossFights >= per) return { ok: false, error: `Hết lượt Boss Bang hôm nay (${per} lượt mỗi ngày)` };
  if (bossLineup(state).slots.length === 0) return { ok: false, error: 'Đội săn boss trống' };
  const stage = Math.max(1, state.campaign.cleared);
  const refHp = guildBossRefHp(bossPower(state, content), stage, content.boss);
  const full: GuildBossSpec = { mode: 'guild_boss', boss, guild: g.id, day, stage, maxHp: live.maxHp, hp: live.hp, refHp };
  const fights = g.bossFights + 1;
  return {
    ok: true, state: withGuild(state, { ...g, bossFights: fights }), spec: full,
    result: { reward: [], cost: [], meta: { guildId: g.id, boss, day, stage, maxHp: live.maxHp, hp: live.hp, refHp, fights, left: per - fights } }
  };
}

/** Thưởng lượt Boss Bang đã khớp sim (submit_battle). spec là phiên (đã kiểm bằng guildBossRunOf ở battleInputFor). */
export function guildBossSettle(state: PlayerState, spec: BattleSpec, log: BattleLog, ctx: Ctx): ApplyResult {
  const run = guildBossRunOf(spec);
  if (!run) return fail('Lượt Boss Bang của phiên không hợp lệ');
  const damage = Math.min(run.hp, Math.max(0, Math.round(log.score?.bossDamage ?? 0)));
  const reward = guildBossFightReward(damage, run.refHp, run.stage, ctx.content.guild);
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const stale = run.day !== dayKey(ctx.now, ctx.content.economy.daily);
  // Kỷ lục theo phần vạn máu tham chiếu cho guild_boss_sweep (sát thương đã khớp sim).
  const ratio = run.refHp > 0 ? Math.min(10000, Math.floor((damage * 10000) / run.refHp)) : 0;
  const g0 = granted.state.guild;
  const withBest = ratio > (g0.bossBest ?? 0) ? withGuild(granted.state, { ...g0, bossBest: ratio }) : granted.state;
  return ok(withBest, {
    reward, cost: [], meta: {
      guildId: run.guild, boss: run.boss, day: run.day, damage, killed: damage === run.hp,
      pct: guildBossPct(damage, run.refHp, ctx.content.guild), hp: run.hp, maxHp: run.maxHp, stale
    }
  });
}

/**
 * Càn quét Boss Bang theo kỷ lục, không xem trận. Mở theo VIP (sweepLock 'guild_boss'), là thành viên
 * (ext.guild ở server), boss hôm nay còn máu, còn lượt trong ngày, đã có kỷ lục (guild.bossBest, phần vạn máu tham chiếu, ghi ở
 * guildBossSettle). Mỗi lượt sát thương bằng kỷ lục quy ra máu tham chiếu lúc này, kẹp ở máu chung còn lại; thưởng
 * guildBossFightReward như lượt thật; bossFights tăng theo số lượt. count không ghi là mọi lượt còn. Hook guild trừ meta.damage
 * vào máu chung. meta: guildId, boss, day, count, damage (tổng), killed, left.
 */
export function guildBossSweep(state: PlayerState, cmd: Cmd<'guild_boss_sweep'>, ctx: Ctx): ApplyResult {
  const { content } = ctx;
  const vipLock = sweepLock(state, 'guild_boss', content);
  if (vipLock) return fail(`Càn quét ${vipLock}`);
  if (cmd.count !== undefined && (!isInt(cmd.count) || cmd.count < 1)) return fail(`Số lượt càn quét phải là số nguyên dương, nhận ${String(cmd.count)}`);
  const bad = memberError(state, ctx);
  if (bad) return fail(bad);
  const day = dayKey(ctx.now, content.economy.daily);
  const boss = guildBossOfDay(day, content.guild, content.boss);
  const live = liveOf(ctx.ext!.guild!.boss, day, boss);
  if (!live) return fail('Thiếu máu Boss Bang hôm nay từ server');
  if (live.killed || live.hp <= 0) return fail('Boss Bang hôm nay đã ngã');
  const g = onDay(state.guild, day);
  const per = content.guild.boss.fightsPerDay;
  const left = per - g.bossFights;
  if (left <= 0) return fail(`Hết lượt Boss Bang hôm nay (${per} lượt mỗi ngày)`);
  const best = g.bossBest ?? 0;
  if (best <= 0) return fail('Chưa có kỷ lục Boss Bang, đánh một trận trước rồi mới càn quét được');
  if (bossLineup(state).slots.length === 0) return fail('Đội săn boss trống');
  const want = Math.min(cmd.count ?? left, left);
  const stage = Math.max(1, state.campaign.cleared);
  const refHp = guildBossRefHp(bossPower(state, content), stage, content.boss);
  const hit = Math.max(1, Math.floor((best * refHp) / 10000));
  let hp = live.hp;
  let n = 0;
  let damage = 0;
  const rewards: Reward[] = [];
  while (n < want && hp > 0) {
    const d = Math.min(hit, hp);
    hp -= d;
    damage += d;
    rewards.push(guildBossFightReward(d, refHp, stage, content.guild));
    n++;
  }
  const reward = mergeReward(rewards.flat());
  const granted = grant(withGuild(state, { ...g, bossFights: g.bossFights + n }), reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, {
    reward, cost: [], meta: { guildId: g.id, boss, day, count: n, damage, killed: hp <= 0, left: left - n, sweep: true }
  });
}
