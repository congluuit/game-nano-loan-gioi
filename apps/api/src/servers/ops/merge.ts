// Gộp máy chủ nguồn (job.serverId, S2) vào máy chủ đích (job.intoId, S1) Runner chạy
// trong ServerOpsActor (luật đầu servers/ops/engine.ts: mỗi lượt một lô, tiến độ ở c.job, dữ liệu dài ở c.store, mọi bước làm lại
// được). Hợp đồng dây ở @nxt/core net-server-ops.ts. Gộp là đổi con trỏ cụm: cụm nguồn (fromWorld) là servers.world_id của máy chủ
// nguồn; mọi máy chủ đang trỏ vào cụm nguồn (đã gộp vào nguồn từ trước) cũng đi theo sang cụm đích (intoWorld).
// Các bước (job.phase):
//   start     kiểm lại xem trước (blockers thì failed, trừ ignoreBlockers), lưu trạng thái cũ hai máy chủ (c.store 'old', opts), đặt cả
//             hai maintenance, writeSnapshot, lưu danh sách tên trùng (c.store rc:<trang>, gc:<trang>), chờ waitMs hết đệm.
//   roles     nhân vật trùng tên: PlayerActor.system merge_rename (mergeId = id việc, đổi tên miễn phí kế tiếp), roles.name, name_key
//             (virtual_players.name với người ảo), thư báo mergeMailId(job,'role'). Bang trùng tên: GuildActor.mergeRename (cờ đổi
//             tên miễn phí, báo thành viên), guilds.name, name_key, thư cho bang trưởng mergeMailId(job,'guild').
//   d1        một batch D1: servers.world_id (mọi máy chủ cụm nguồn), roles, guilds, guild_players, guild_applications, chat_reports,
//             event_boss (cùng sự kiện và lượt có ở hai cụm thì cộng hp_max, hp_lost, fighters vào dòng đích rồi xóa dòng nguồn),
//             event_boss_hits, world_objects ns GUILD (GuildActor `g:<id>` không có cụm trong tên, bang không bị xóa). Rồi
//             writeSnapshot và chờ waitMs nữa để PlayerActor tra lại cụm trước khi chép bảng, bậc thang.
//   ladder    bậc thang Đấu trường (servers/ops/merge-ladder.ts): xuất từng trang người nguồn, ghi tạm ở bậc thang đích, rồi xếp xen
//             theo hạng cũ và đánh số lại; bot nguồn bỏ. Làm trước bảng xếp hạng để bậc thang đích dựng lần đầu (nếu chưa có) chỉ nhập
//             bảng arena của chính cụm đích.
//   boards    bảng kỳ hiện tại của mọi BOARD_IDS và bảng Đua Top `ev:` còn mở của cụm nguồn (theo world_objects ns BOARD):
//             SeasonLeaderboard.mergeExport ở nguồn, mergeImport ở bảng cùng tên cụm đích (giữ điểm theo luật bảng, cắt theo
//             onlineBoards.size, đội kèm theo); bảng đích tự chụp D1 bằng alarm.
//   guildwar  điểm mùa Bang chiến (gw_season) của hub nguồn cộng vào hub đích theo bang.
//   cleanup   opsWipe mọi DO thế giới của cụm nguồn còn trong world_objects (phòng chat, Boss thế giới, Giải Đỉnh Cao, hub và cặp Bang
//             chiến, bảng cũ, bậc thang) theo lô objectBatch rồi xóa dòng world_objects; hết thì xóa board_snapshots, board_periods
//             các kỳ chưa chốt của cụm nguồn (kỳ hiện tại đã nằm trong bảng đích), giữ kỳ đã chốt làm lịch sử hạng dưới world_id
//             cũ (ghép), và khóa KV `cron:done:<cụm nguồn>/`.
//   finish    nguồn merged, merged_into = đích; đích về trạng thái cũ; writeSnapshot; audit server_merge_done; done.
import { activeEvents, defaultContent, isVirtualId, roleNameKey } from '@nxt/core';
import type { MergeGuildClash, MergeNameClash, MergePreview, ServerStatus } from '@nxt/core';
import { mergeMailId } from '@nxt/core';
import { BOARD_IDS, onlineBoards, onlineServers } from '@nxt/data';
import type { BoardId } from '@nxt/data';
import type { Env } from '../../env';
import { writeAudit } from '../../admin/audit';
import { sendSystemMail } from '../../mail';
import { boardName, boardPeriod, guildName, parseWorldName, worldBossName, worldName } from '../../names';
import { refreshLive } from '../../objects/live-cache';
import { worldBossDay } from '../../objects/worldboss-ops';
import { guildNameKey } from '../../objects/guild-util';
import { ladderName } from '../../arena/ladder';
import { HUB_NAME, warName } from '../../guildwar/schedule';
import { actorName, weekAt } from '../../summit/schedule';
import { readServers, writeSnapshot } from '../../routes/admin-servers';
import type { ServerRecord } from '../registry';
import type { WorldNs } from '../world-objects';
import { addCount, pushError } from './engine';
import type { OpCtx, OpStepResult } from './engine';
import { guildNameClashes, roleNameClashes } from './merge-names';

/** Trạng thái máy chủ được gộp (nguồn hay đích). */
const MERGEABLE: ReadonlySet<ServerStatus> = new Set(['open', 'full', 'hidden', 'maintenance']);
/** Giai đoạn Giải Đỉnh Cao đang đấu. */
const SUMMIT_LIVE = new Set(['locked', 'groups', 'knockout', 'final']);
/** Số mục mỗi trang c.store (danh sách tên trùng). */
const PAGE = 200;
/** Người mỗi trang khi chép bậc thang. */
const LADDER_PAGE = 200;
/** Nguồn thư báo đổi tên. */
const MAIL_SOURCE = 'server';
const MAIL_EXPIRE_DAYS = 30;

const STEPS = ['start', 'roles', 'd1', 'ladder', 'boards', 'guildwar', 'cleanup', 'finish'] as const;
type Step = (typeof STEPS)[number];
const LABELS: Record<Step, string> = {
  start: 'Chuyển Bảo trì, chờ hết đệm', roles: 'Đổi tên trùng', d1: 'Chuyển cụm (D1)', ladder: 'Bậc thang Đấu trường',
  boards: 'Bảng xếp hạng', guildwar: 'Điểm mùa Bang chiến', cleanup: 'Xóa dữ liệu cụm nguồn', finish: 'Hoàn tất'
};

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Có DO ns name trong sổ world_objects. */
async function hasObject(env: Env, ns: WorldNs, name: string): Promise<boolean> {
  return !!(await env.DB.prepare('SELECT 1 AS x FROM world_objects WHERE ns = ?1 AND name = ?2').bind(ns, name).first());
}

/** Tên DO BOARD của cụm worldId có tiền tố tên gốc prefix (ví dụ `ev:`). */
async function boardsWithPrefix(env: Env, worldId: string, prefix: string): Promise<string[]> {
  const full = worldName(worldId, prefix);
  const { results } = await env.DB.prepare("SELECT name FROM world_objects WHERE world_id = ?1 AND ns = 'BOARD' AND substr(name, 1, ?2) = ?3 ORDER BY name")
    .bind(worldId, full.length, full).all<{ name: string }>();
  return results.map(r => r.name);
}

/** Run `<id>@<ngày>` của tên bảng Đua Top `[<cụm>/]ev:<id>@<ngày>`. */
const runOfEvBoard = (full: string): string => parseWorldName(full).name.slice(3);

async function liveRuns(env: Env, now: number): Promise<Set<string>> {
  try { await refreshLive(env, now); } catch { /* nội dung đóng gói */ }
  return new Set(activeEvents(now, defaultContent()).map(r => r.run));
}

// Xem trước

function emptyPreview(fromId: string, intoId: string, from?: ServerRecord, into?: ServerRecord): MergePreview {
  return {
    fromId, intoId, fromStatus: from?.status ?? 'closed', intoStatus: into?.status ?? 'closed', worldId: into?.worldId ?? '',
    fromRoles: 0, intoRoles: 0, sameAccount: 0, fromGuilds: 0, intoGuilds: 0, nameClashes: [], guildClashes: [], blockers: [], warnings: [], ok: false
  };
}

/**
 * Xem trước gộp fromId vào intoId (route merge-preview, route giao việc, bước start kiểm lại). Không kiểm "đang có việc nền khác"
 * (route tự thêm, vì runner chạy trong chính ServerOpsActor). Đọc DO thế giới chỉ khi có trong world_objects (không tạo DO mới).
 */
export async function mergePreview(env: Env, fromId: string, intoId: string, now: number): Promise<MergePreview> {
  const servers = await readServers(env);
  const from = servers.find(s => s.id === fromId);
  const into = servers.find(s => s.id === intoId);
  const p = emptyPreview(fromId, intoId, from, into);
  const block = (s: string) => p.blockers.push(s);
  if (!fromId || !intoId) block('Thiếu máy chủ nguồn hay máy chủ đích');
  else if (fromId === intoId) block('Máy chủ nguồn và máy chủ đích trùng nhau');
  if (fromId && !from) block(`Không có máy chủ ${fromId}`);
  if (intoId && !into) block(`Không có máy chủ ${intoId}`);
  if (from && !MERGEABLE.has(from.status)) block(`Máy chủ nguồn ${fromId} đang ở trạng thái ${from.status}`);
  if (into && !MERGEABLE.has(into.status)) block(`Máy chủ đích ${intoId} đang ở trạng thái ${into.status}`);
  if (!from || !into || fromId === intoId) return done(p);
  if (from.worldId === into.worldId) {
    block(`Hai máy chủ đã cùng cụm ${into.worldId || '(Alpha)'}`);
    return done(p);
  }
  const fw = from.worldId;
  const iw = into.worldId;
  const db = env.DB;

  // Số liệu.
  const [roleCounts, same, guildCounts] = await db.batch<{ world_id?: string; n: number }>([
    db.prepare('SELECT world_id, COUNT(*) AS n FROM roles WHERE world_id IN (?1, ?2) GROUP BY world_id').bind(fw, iw),
    db.prepare(`SELECT COUNT(DISTINCT a.user_id) AS n FROM roles a JOIN roles b ON b.user_id = a.user_id
      WHERE a.world_id = ?1 AND b.world_id = ?2 AND a.user_id <> a.role_id`).bind(fw, iw),
    db.prepare("SELECT world_id, COUNT(*) AS n FROM guilds WHERE world_id IN (?1, ?2) AND status = 'active' GROUP BY world_id").bind(fw, iw)
  ]);
  const count = (rows: { world_id?: string; n: number }[] | undefined, w: string) => Number(rows?.find(r => r.world_id === w)?.n ?? 0);
  p.fromRoles = count(roleCounts?.results, fw);
  p.intoRoles = count(roleCounts?.results, iw);
  p.sameAccount = Number(same?.results[0]?.n ?? 0);
  p.fromGuilds = count(guildCounts?.results, fw);
  p.intoGuilds = count(guildCounts?.results, iw);

  const followers = servers.filter(s => s.worldId === fw && s.id !== fromId).map(s => s.id);
  if (followers.length) p.warnings.push(`Máy chủ ${followers.join(', ')} đang ở cụm nguồn (đã gộp vào ${fromId} từ trước), đi theo sang cụm đích`);

  p.nameClashes = await roleNameClashes(env, fw, iw);
  p.guildClashes = await guildNameClashes(env, { id: fromId, worldId: fw }, { id: intoId, worldId: iw }, now);

  // Bang chiến.
  for (const [w, side] of [[fw, 'nguồn'], [iw, 'đích']] as const) {
    const name = worldName(w, HUB_NAME);
    if (!(await hasObject(env, 'GUILD_WAR_HUB', name))) continue;
    try {
      const st = await env.GUILD_WAR_HUB.get(env.GUILD_WAR_HUB.idFromName(name)).mergeStatus();
      if (st.phase === 'battle' && (st.pairs > 0 || st.registered > 0)) block(`Bang chiến tuần ${st.week} của cụm ${side} đang ở giai đoạn đấu`);
      if (w === fw && st.mails > 0) block(`Hub Bang chiến cụm nguồn còn ${st.mails} thư thưởng chưa gửi`);
      if (w === fw && st.phase === 'register' && st.registered > 0) p.warnings.push(`${st.registered} bang cụm nguồn đã ghi danh Bang chiến tuần ${st.week}, ghi danh này bị bỏ`);
    } catch (e) {
      block(`Không đọc được Bang chiến cụm ${side}: ${errText(e)}`);
    }
  }

  // Giải Đỉnh Cao tuần này.
  const week = weekAt(now);
  for (const [w, side] of [[fw, 'nguồn'], [iw, 'đích']] as const) {
    const name = worldName(w, actorName(week));
    if (!(await hasObject(env, 'SUMMIT', name))) continue;
    try {
      const info = await env.SUMMIT.get(env.SUMMIT.idFromName(name)).info(week);
      if (SUMMIT_LIVE.has(info.phase) && info.entrants > 0) block(`Giải Đỉnh Cao tuần ${week} của cụm ${side} đang đấu`);
      if (w === fw && info.mails > 0) block(`Giải Đỉnh Cao cụm nguồn còn ${info.mails} thư thưởng chưa gửi`);
    } catch (e) {
      block(`Không đọc được Giải Đỉnh Cao cụm ${side}: ${errText(e)}`);
    }
  }

  // Bảng xếp hạng kỳ trước chưa chốt của cụm nguồn.
  const { results: open } = await db.prepare('SELECT board, period FROM board_periods WHERE world_id = ?1 AND closed_at IS NULL')
    .bind(fw).all<{ board: string; period: string }>();
  for (const r of open) {
    if (!(BOARD_IDS as readonly string[]).includes(r.board)) continue;
    const b = r.board as BoardId;
    if (onlineBoards.boards[b].period === 'forever' || r.period === boardPeriod(b, now)) continue;
    block(`Bảng ${r.board} kỳ ${r.period} của cụm nguồn chưa chốt`);
  }

  // Đua Top sự kiện: lượt đã hết mà bảng cụm nguồn chưa chốt xong.
  const live = await liveRuns(env, now);
  for (const name of await boardsWithPrefix(env, fw, 'ev:')) {
    if (live.has(runOfEvBoard(name))) continue;
    try {
      const info = await env.BOARD.get(env.BOARD.idFromName(name)).info();
      if (!info.settledAt && info.count > 0) block(`Đua Top ${runOfEvBoard(name)} của cụm nguồn đã hết lượt mà chưa chốt`);
    } catch (e) {
      block(`Không đọc được bảng ${name}: ${errText(e)}`);
    }
  }

  // Lưu ý không chặn.
  const { results: bosses } = await db.prepare('SELECT event_id, run FROM event_boss WHERE world_id = ?1').bind(fw).all<{ event_id: string; run: string }>();
  for (const r of bosses) {
    if (live.has(r.run)) p.warnings.push(`Boss Sự Kiện ${r.event_id} lượt ${r.run} đang chạy: máu chung cụm nguồn cộng vào cụm đích`);
  }
  if (await hasObject(env, 'WORLD_BOSS', worldName(fw, worldBossName(worldBossDay(now))))) {
    p.warnings.push('Boss thế giới hôm nay của cụm nguồn bị bỏ (người cụm nguồn đánh tiếp Boss của cụm đích)');
  }
  return done(p);
}

function done(p: MergePreview): MergePreview {
  p.ok = p.blockers.length === 0;
  return p;
}

// Runner

interface OldStatus {
  from: ServerStatus;
  into: ServerStatus;
  fromWorld: string;
  intoWorld: string;
  fromName: string;
  intoName: string;
}

function go(c: OpCtx, step: Step, total = 0): void {
  c.job.phase = step;
  c.job.phaseLabel = LABELS[step];
  c.job.step = STEPS.indexOf(step) + 1;
  c.job.steps = STEPS.length;
  c.job.done = 0;
  c.job.total = total;
}

const pageKey = (prefix: string, i: number) => `${prefix}:${String(i).padStart(4, '0')}`;

async function putPages<T>(c: OpCtx, prefix: string, list: readonly T[]): Promise<void> {
  for (let i = 0; i * PAGE < list.length; i++) await c.store.put(pageKey(prefix, i), list.slice(i * PAGE, (i + 1) * PAGE));
}

async function allPages<T>(c: OpCtx, prefix: string): Promise<T[]> {
  const pages = await c.store.list<T[]>(`${prefix}:`);
  return [...pages.values()].flat();
}

async function itemAt<T>(c: OpCtx, prefix: string, i: number): Promise<T | undefined> {
  return (await c.store.get<T[]>(pageKey(prefix, Math.floor(i / PAGE))))?.[i % PAGE];
}

/** Tên mới theo id (nhân vật hay bang) từ danh sách đã lưu ở bước start. */
async function renamesOf(c: OpCtx, kind: 'role' | 'guild'): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (kind === 'role') for (const r of await allPages<MergeNameClash>(c, 'rc')) out[r.roleId] = r.newName;
  else for (const g of await allPages<MergeGuildClash>(c, 'gc')) out[g.renameId] = g.newName;
  return out;
}

async function oldOf(c: OpCtx): Promise<OldStatus> {
  const o = await c.store.get<OldStatus>('old');
  if (!o) throw new Error('Thiếu trạng thái cũ của hai máy chủ (bước start chưa xong)');
  return o;
}

async function setStatus(env: Env, id: string, status: ServerStatus, now: number, mergedInto?: string): Promise<void> {
  if (mergedInto === undefined) {
    await env.DB.prepare('UPDATE servers SET status = ?2, updated_at = ?3 WHERE id = ?1').bind(id, status, now).run();
  } else {
    await env.DB.prepare('UPDATE servers SET status = ?2, merged_into = ?3, updated_at = ?4 WHERE id = ?1').bind(id, status, mergedInto, now).run();
  }
}

const waitMs = (c: OpCtx): number => {
  const w = Number(c.job.opts['waitMs']);
  return Number.isFinite(w) && w >= 0 ? w : onlineServers.ops.waitMs;
};

/** Một lượt của việc gộp (kind merge). */
export async function runMergeStep(c: OpCtx): Promise<OpStepResult> {
  switch (c.job.phase as Step) {
    case 'start': return stepStart(c);
    case 'roles': return stepRoles(c);
    case 'd1': return stepD1(c);
    case 'ladder': return stepLadder(c);
    case 'boards': return stepBoards(c);
    case 'guildwar': return stepGuildWar(c);
    case 'cleanup': return stepCleanup(c);
    case 'finish': return stepFinish(c);
    default:
      pushError(c.job, `Bước lạ ${c.job.phase}`);
      return { finish: 'failed' };
  }
}

async function stepStart(c: OpCtx): Promise<OpStepResult> {
  const { env, job, now } = c;
  go(c, 'start');
  const fromId = job.serverId;
  const intoId = job.intoId;
  let old = await c.store.get<OldStatus>('old');
  if (!old) {
    const p = await mergePreview(env, fromId, intoId, now);
    if (p.blockers.length && !job.opts['ignoreBlockers']) {
      for (const b of p.blockers) pushError(job, b);
      return { finish: 'failed' };
    }
    const servers = await readServers(env);
    const from = servers.find(s => s.id === fromId);
    const into = servers.find(s => s.id === intoId);
    if (!from || !into || from.worldId === into.worldId) {
      pushError(job, 'Máy chủ không có hay đã cùng cụm');
      return { finish: 'failed' };
    }
    for (const b of p.blockers) pushError(job, `Bỏ qua chặn: ${b}`);
    await putPages(c, 'rc', p.nameClashes);
    await putPages(c, 'gc', p.guildClashes);
    old = { from: from.status, into: into.status, fromWorld: from.worldId, intoWorld: into.worldId, fromName: from.name, intoName: into.name };
    await c.store.put('counts', { roles: p.nameClashes.length, guilds: p.guildClashes.length });
    await c.store.put('old', old);
  }
  const n = (await c.store.get<{ roles: number; guilds: number }>('counts')) ?? { roles: 0, guilds: 0 };
  job.opts = { ...job.opts, fromStatus: old.from, intoStatus: old.into, fromWorld: old.fromWorld, intoWorld: old.intoWorld };
  job.counts['roleClashes'] = n.roles;
  job.counts['guildClashes'] = n.guilds;
  await setStatus(env, fromId, 'maintenance', now);
  await setStatus(env, intoId, 'maintenance', now);
  await writeSnapshot(env);
  go(c, 'roles', n.roles + n.guilds);
  return { nextAt: now + waitMs(c) };
}

function roleMail(c: OpCtx, old: OldStatus, r: MergeNameClash) {
  return {
    mailId: mergeMailId(c.job.id, 'role'), source: MAIL_SOURCE, expireDays: MAIL_EXPIRE_DAYS, reward: [],
    title: 'Đổi tên sau khi gộp máy chủ',
    body: `Máy chủ ${old.fromName} đã gộp cùng ${old.intoName}. Tên ${r.name} trùng với một nhân vật bên kia nên được đổi thành ${r.newName}. Sếp có một lần đổi tên miễn phí ở Hồ sơ.`
  };
}

function guildMail(c: OpCtx, old: OldStatus, g: MergeGuildClash) {
  return {
    mailId: mergeMailId(c.job.id, 'guild'), source: MAIL_SOURCE, expireDays: MAIL_EXPIRE_DAYS, reward: [],
    title: 'Bang đổi tên sau khi gộp máy chủ',
    body: `Máy chủ ${old.fromName} đã gộp cùng ${old.intoName}. Bang ${g.name} trùng tên với một bang bên kia nên được đổi thành ${g.newName}. Bang trưởng có một lần đổi tên bang miễn phí ở màn Bang.`
  };
}

async function renameRole(c: OpCtx, old: OldStatus, r: MergeNameClash): Promise<void> {
  const { env, job } = c;
  const res = await env.PLAYER.get(env.PLAYER.idFromName(r.roleId)).system({ kind: 'merge_rename', mergeId: job.id, name: r.newName });
  if (!res.ok) pushError(job, `Đổi tên ${r.roleId}: ${res.error}`);
  await env.DB.prepare('UPDATE roles SET name = ?2, name_key = ?3 WHERE role_id = ?1').bind(r.roleId, r.newName, roleNameKey(r.newName)).run();
  if (r.virtual) {
    try {
      await env.DB.prepare('UPDATE virtual_players SET name = ?2 WHERE id = ?1').bind(r.roleId, r.newName).run();
    } catch (e) {
      pushError(job, `virtual_players ${r.roleId}: ${errText(e)}`);
    }
    return;
  }
  const mail = await sendSystemMail(env, r.roleId, roleMail(c, old, r));
  if (typeof mail === 'object') pushError(job, `Thư đổi tên ${r.roleId}: ${mail.error}`);
}

async function renameGuild(c: OpCtx, old: OldStatus, g: MergeGuildClash): Promise<void> {
  const { env, job } = c;
  const res = await env.GUILD.get(env.GUILD.idFromName(guildName(g.renameId))).mergeRename(job.id, g.newName);
  if (!res.ok) pushError(job, `Đổi tên bang ${g.renameId}: ${res.error}`);
  await env.DB.prepare('UPDATE guilds SET name = ?2, name_key = ?3, updated_at = ?4 WHERE id = ?1')
    .bind(g.renameId, g.newName, guildNameKey(g.newName), c.now).run();
  if (res.ok && res.leaderId && !isVirtualId(res.leaderId)) {
    const mail = await sendSystemMail(env, res.leaderId, guildMail(c, old, g));
    if (typeof mail === 'object') pushError(job, `Thư đổi tên bang ${g.renameId}: ${mail.error}`);
  }
}

async function stepRoles(c: OpCtx): Promise<OpStepResult> {
  const { job } = c;
  const old = await oldOf(c);
  const nRoles = job.counts['roleClashes'] ?? 0;
  const total = nRoles + (job.counts['guildClashes'] ?? 0);
  job.total = total;
  const end = Math.min(total, job.done + Math.max(1, onlineServers.ops.roleBatch));
  for (let i = job.done; i < end; i++) {
    if (i < nRoles) {
      const r = await itemAt<MergeNameClash>(c, 'rc', i);
      if (r) {
        await renameRole(c, old, r);
        addCount(job, 'rolesRenamed');
      }
    } else {
      const g = await itemAt<MergeGuildClash>(c, 'gc', i - nRoles);
      if (g) {
        await renameGuild(c, old, g);
        addCount(job, 'guildsRenamed');
      }
    }
    job.done = i + 1;
  }
  if (job.done < total) return {};
  go(c, 'd1');
  return {};
}

async function stepD1(c: OpCtx): Promise<OpStepResult> {
  const { env, job, now } = c;
  const { fromWorld: fw, intoWorld: iw } = await oldOf(c);
  const db = env.DB;
  const res = await db.batch([
    db.prepare('UPDATE servers SET world_id = ?2, updated_at = ?3 WHERE world_id = ?1').bind(fw, iw, now),
    db.prepare('UPDATE OR IGNORE roles SET world_id = ?2 WHERE world_id = ?1').bind(fw, iw),
    db.prepare('UPDATE OR IGNORE guilds SET world_id = ?2 WHERE world_id = ?1').bind(fw, iw),
    db.prepare('UPDATE guild_players SET world_id = ?2 WHERE world_id = ?1').bind(fw, iw),
    db.prepare('UPDATE guild_applications SET world_id = ?2 WHERE world_id = ?1').bind(fw, iw),
    db.prepare('UPDATE chat_reports SET world_id = ?2 WHERE world_id = ?1').bind(fw, iw),
    db.prepare('UPDATE stage_teams SET world_id = ?2 WHERE world_id = ?1').bind(fw, iw),
    db.prepare('DELETE FROM stage_team_top WHERE world_id IN (?1, ?2)').bind(fw, iw),
    db.prepare('UPDATE duel_ghosts SET world_id = ?2 WHERE world_id = ?1').bind(fw, iw),
    db.prepare('UPDATE market_stalls SET world_id = ?2 WHERE world_id = ?1').bind(fw, iw),
    db.prepare('UPDATE ugc_puzzles SET world_id = ?2 WHERE world_id = ?1').bind(fw, iw),
    db.prepare('UPDATE ugc_picks SET world_id = ?2 WHERE world_id = ?1').bind(fw, iw),
    db.prepare(`UPDATE event_boss SET
        hp_max = hp_max + (SELECT s.hp_max FROM event_boss s WHERE s.world_id = ?1 AND s.event_id = event_boss.event_id AND s.run = event_boss.run),
        hp_lost = hp_lost + (SELECT s.hp_lost FROM event_boss s WHERE s.world_id = ?1 AND s.event_id = event_boss.event_id AND s.run = event_boss.run),
        fighters = fighters + (SELECT s.fighters FROM event_boss s WHERE s.world_id = ?1 AND s.event_id = event_boss.event_id AND s.run = event_boss.run),
        updated_at = ?3
      WHERE world_id = ?2 AND EXISTS (
        SELECT 1 FROM event_boss s WHERE s.world_id = ?1 AND s.event_id = event_boss.event_id AND s.run = event_boss.run)`).bind(fw, iw, now),
    db.prepare(`DELETE FROM event_boss WHERE world_id = ?1 AND EXISTS (
        SELECT 1 FROM event_boss d WHERE d.world_id = ?2 AND d.event_id = event_boss.event_id AND d.run = event_boss.run)`).bind(fw, iw),
    db.prepare('UPDATE event_boss SET world_id = ?2 WHERE world_id = ?1').bind(fw, iw),
    db.prepare('UPDATE OR IGNORE event_boss_hits SET world_id = ?2 WHERE world_id = ?1').bind(fw, iw),
    db.prepare("UPDATE world_objects SET world_id = ?2 WHERE world_id = ?1 AND ns = 'GUILD'").bind(fw, iw)
  ]);
  addCount(job, 'd1Roles', Number(res[1]?.meta.changes ?? 0));
  addCount(job, 'd1Guilds', Number(res[2]?.meta.changes ?? 0));
  // Còn sót do trùng tên chạy đua (UNIQUE(world_id, name_key)): nhân vật bỏ name_key (đặt lại tên ở lần đổi sau), bang thêm id vào
  // khóa tên; bang đang tạo dở thì xóa (người tạo thử lại).
  const left = await db.prepare('SELECT role_id, name FROM roles WHERE world_id = ?1').bind(fw).all<{ role_id: string; name: string }>();
  for (const r of left.results) {
    pushError(job, `Nhân vật ${r.role_id} (${r.name}) trùng tên lúc chuyển cụm, bỏ khóa tên`);
    await db.prepare("UPDATE roles SET name_key = '', world_id = ?2 WHERE role_id = ?1").bind(r.role_id, iw).run();
  }
  await db.prepare("DELETE FROM guilds WHERE world_id = ?1 AND status = 'pending'").bind(fw).run();
  const gl = await db.prepare('SELECT id, name, name_key FROM guilds WHERE world_id = ?1').bind(fw).all<{ id: string; name: string; name_key: string }>();
  for (const g of gl.results) {
    pushError(job, `Bang ${g.id} (${g.name}) trùng tên lúc chuyển cụm, khóa tên thêm id`);
    await db.prepare('UPDATE guilds SET name_key = ?2, world_id = ?3 WHERE id = ?1').bind(g.id, `${g.name_key}#${g.id}`, iw).run();
  }
  await db.prepare('DELETE FROM event_boss_hits WHERE world_id = ?1').bind(fw).run();
  await writeSnapshot(env);
  go(c, 'ladder');
  // Chờ hết đệm cụm của PlayerActor (30 giây) và sổ máy chủ để lệnh hệ thống sau đây ghi vào cụm đích trước khi chép bảng.
  return { nextAt: now + waitMs(c) };
}

async function stepLadder(c: OpCtx): Promise<OpStepResult> {
  const { env, job } = c;
  const { fromWorld: fw, intoWorld: iw } = await oldOf(c);
  const srcName = ladderName(fw);
  if (!(await hasObject(env, 'LADDER', srcName))) {
    go(c, 'boards');
    return {};
  }
  const src = env.LADDER.get(env.LADDER.idFromName(srcName));
  const dst = env.LADDER.get(env.LADDER.idFromName(ladderName(iw)));
  if (!(await c.store.get<boolean>('ladder:staged'))) {
    const last = (await c.store.get<number>('ladder:last')) ?? 0;
    const page = await src.mergeExport(last, LADDER_PAGE);
    if (page.rows.length) {
      const n = await dst.mergeStage(job.id, page.rows);
      addCount(job, 'ladderPlayers', n);
      job.done += n;
    }
    await c.store.put('ladder:last', page.last);
    if (!page.done) return {};
    await c.store.put('ladder:staged', true);
  }
  const res = await dst.mergeCommit(job.id, await renamesOf(c, 'role'));
  job.counts['ladderSeats'] = res.seats;
  go(c, 'boards');
  return {};
}

/** Bảng của cụm nguồn cần gộp: kỳ hiện tại của BOARD_IDS và Đua Top `ev:` (bảng đã chốt bỏ qua lúc chép). */
async function boardList(c: OpCtx, fw: string): Promise<string[]> {
  const { results } = await c.env.DB.prepare("SELECT name FROM world_objects WHERE world_id = ?1 AND ns = 'BOARD' ORDER BY name")
    .bind(fw).all<{ name: string }>();
  const want = new Set(BOARD_IDS.map(b => worldName(fw, boardName(b, boardPeriod(b, c.now)))));
  return results.map(r => r.name).filter(n => want.has(n) || parseWorldName(n).name.startsWith('ev:'));
}

async function stepBoards(c: OpCtx): Promise<OpStepResult> {
  const { env, job } = c;
  const { fromWorld: fw, intoWorld: iw } = await oldOf(c);
  let list = await c.store.get<string[]>('boards:list');
  if (!list) {
    list = await boardList(c, fw);
    await c.store.put('boards:list', list);
  }
  job.total = list.length;
  if (job.done < list.length) {
    const name = list[job.done]!;
    const src = env.BOARD.get(env.BOARD.idFromName(name));
    const exp = await src.mergeExport();
    if (!exp.closedAt && exp.rows.length) {
      const base = parseWorldName(name).name;
      const dst = env.BOARD.get(env.BOARD.idFromName(worldName(iw, base)));
      const n = await dst.mergeImport(exp.rows, await renamesOf(c, 'role'));
      addCount(job, 'boardRows', n);
      addCount(job, 'boards');
    }
    job.done++;
    if (job.done < list.length) return {};
  }
  go(c, 'guildwar');
  return {};
}

async function stepGuildWar(c: OpCtx): Promise<OpStepResult> {
  const { env, job } = c;
  const { fromWorld: fw, intoWorld: iw } = await oldOf(c);
  const srcName = worldName(fw, HUB_NAME);
  const dstName = worldName(iw, HUB_NAME);
  const renames = await renamesOf(c, 'guild');
  const rows = (await hasObject(env, 'GUILD_WAR_HUB', srcName))
    ? await env.GUILD_WAR_HUB.get(env.GUILD_WAR_HUB.idFromName(srcName)).mergeSeasonExport()
    : [];
  if (rows.length || (Object.keys(renames).length && (await hasObject(env, 'GUILD_WAR_HUB', dstName)))) {
    const res = await env.GUILD_WAR_HUB.get(env.GUILD_WAR_HUB.idFromName(dstName)).mergeSeasonImport(job.id, rows, renames);
    job.counts['guildWarRows'] = res.rows;
  }
  go(c, 'cleanup');
  return {};
}

type WipeStub = { opsWipe(): Promise<void> };

function stubOf(env: Env, ns: string, name: string): WipeStub | null {
  const bind = (env as unknown as Record<string, DurableObjectNamespace | undefined>)[ns];
  if (!bind || ns === 'GUILD') return null;
  return bind.get(bind.idFromName(name)) as unknown as WipeStub;
}

async function stepCleanup(c: OpCtx): Promise<OpStepResult> {
  const { env, job } = c;
  const { fromWorld: fw } = await oldOf(c);
  const db = env.DB;
  const { results } = await db.prepare("SELECT ns, name FROM world_objects WHERE world_id = ?1 AND ns <> 'GUILD' ORDER BY ns, name LIMIT ?2")
    .bind(fw, Math.max(1, onlineServers.ops.objectBatch)).all<{ ns: string; name: string }>();
  if (results.length) {
    for (const o of results) {
      if (o.ns === 'GUILD_WAR_HUB') {
        // Cặp Bang chiến hub từng ghép mà sổ thiếu (DO cũ): xóa luôn theo tên.
        try {
          const ids = await env.GUILD_WAR_HUB.get(env.GUILD_WAR_HUB.idFromName(o.name)).opsWarIds();
          for (const id of ids) await stubOf(env, 'GUILD_WAR', worldName(fw, warName(id)))?.opsWipe();
        } catch (e) {
          pushError(job, `Cặp Bang chiến của ${o.name}: ${errText(e)}`);
        }
      }
      const stub = stubOf(env, o.ns, o.name);
      if (stub) await stub.opsWipe();
      else pushError(job, `Không xóa được DO ${o.ns} ${o.name} (thiếu binding)`);
      await db.prepare('DELETE FROM world_objects WHERE ns = ?1 AND name = ?2').bind(o.ns, o.name).run();
      addCount(job, 'objectsWiped');
      job.done++;
    }
    return {};
  }
  // Kỳ chưa chốt (kỳ đang chạy, đã chép sang bảng đích) bỏ; kỳ đã chốt giữ làm lịch sử hạng của cụm nguồn (world_id cũ), xóa sạch
  // máy chủ nguồn về sau xóa theo (wipe.ts deleteMergedHistory).
  await db.batch([
    db.prepare(`DELETE FROM board_snapshots WHERE world_id = ?1 AND EXISTS (SELECT 1 FROM board_periods p
      WHERE p.world_id = ?1 AND p.board = board_snapshots.board AND p.period = board_snapshots.period AND p.closed_at IS NULL)`).bind(fw),
    db.prepare('DELETE FROM board_periods WHERE world_id = ?1 AND closed_at IS NULL').bind(fw)
  ]);
  if (fw) {
    const prefix = `cron:done:${fw}/`;
    let cursor: string | undefined;
    do {
      const page = await env.CONTENT.list({ prefix, ...(cursor ? { cursor } : {}) });
      for (const k of page.keys) await env.CONTENT.delete(k.name);
      addCount(job, 'kvKeys', page.keys.length);
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  }
  go(c, 'finish');
  return {};
}

async function stepFinish(c: OpCtx): Promise<OpStepResult> {
  const { env, job, now } = c;
  const old = await oldOf(c);
  await setStatus(env, job.serverId, 'merged', now, job.intoId);
  await setStatus(env, job.intoId, old.into, now);
  await writeSnapshot(env);
  await writeAudit(env.DB, job.actor, 'server_merge_done', job.serverId, {
    intoId: job.intoId, fromWorld: old.fromWorld, intoWorld: old.intoWorld, counts: job.counts, errors: job.errors.length
  }, { now, serverId: job.serverId });
  job.phaseLabel = LABELS.finish;
  job.step = STEPS.length;
  return { finish: 'done' };
}
