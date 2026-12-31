// Xóa sạch một máy chủ và Dò rác (kind check). Runner chạy trong ServerOpsActor, luật
// ở servers/ops/engine.ts (mỗi lượt một lô, tiến độ ở c.job, danh sách ở c.store, mọi bước làm lại được). Hợp đồng dây ở @nxt/core
// net-server-ops.ts.
// Các bước của wipe (c.job.phase):
//   start     máy chủ sang wiping, bỏ Gợi ý, ghi KV servers (requireSession chặn khi hết đệm), chờ job.opts.waitMs.
//   collect   (sau khi hết đệm, không ai tạo thêm nhân vật được) gom vào c.store: id nhân vật (roles.server_id), tài khoản của nhân
//             vật thật, tên DirectChat từ dm_threads (trước khi PlayerActor.wipe xóa chúng), mức cụm thì tên DO thế giới: sổ
//             world_objects, bang D1 của cụm, tên dò lại (legacy.ts), cặp Bang chiến từ GuildWarHub.opsWarIds().
//   forget (sau dms, trước players; mức nhân vật ghép) gỡ nhân vật khỏi Giải Đỉnh Cao (suất thành bot, bỏ dự đoán, thư chờ), ảnh chụp, đóng góp
//             và thư chờ của Bang chiến trong cụm (opsForget), để không thư thưởng nào dựng lại PlayerActor đã xóa. Mức cụm bỏ qua.
//   dms       DirectChat.opsWipe theo lô objectBatch. Làm trước players: PlayerActor.wipe xóa dm_threads, việc chạy lại sau lỗi
//             giữa chừng chỉ còn tìm được cặp chat qua dm_threads của nhân vật chưa xóa.
//   players   PlayerActor.opsWipe theo lô roleBatch (người ảo cũng là nhân vật). Mức nhân vật (wipe-plan.ts) thì trước đó rời bang
//             và sau đó gỡ khỏi bảng xếp hạng kỳ này, kỳ trước của cụm (bậc thang PlayerActor.wipe tự gỡ).
//   objects   (mức cụm) DO thế giới opsWipe theo lô objectBatch, GuildWarHub trước.
//   d1        xóa dòng có cột người chơi thuộc danh sách (theo lô), rồi mọi dòng server_id của máy chủ, world_id của cụm
//             (tables.ts). Giữ bảng tài khoản; giữ sổ roles, world_objects tới bước close.
//             Máy chủ đã gộp đi: xóa lịch sử hạng kỳ đã chốt của cụm cũ (plan.historyWorld) mà việc gộp giữ lại.
//   kv        xóa khóa srv:<id>:*, mốc cron của cụm, khóa nhắc id nhân vật (mỗi lượt một trang).
//   accounts  (chỉ khi opts.deleteOrphanAccounts) tài khoản không còn nhân vật ở máy chủ khác: xóa như cron xóa tài khoản
//             (account/store.ts purgeUser, push removeAccount). Mặc định giữ tài khoản (câu 1).
//   check_d1, check_kv, check_objects  Dò rác (leftovers.ts).
//   close     Dò rác sạch thì xóa sổ (roles của máy chủ, world_objects của cụm), đếm lại cho chắc, máy chủ closed, role_count 0,
//             ghi KV servers, một dòng audit hệ thống server_wipe { roles, at }, finish done. Còn sót thì finish leftovers, máy
//             chủ giữ wiping và sổ còn nguyên để admin giao lại việc (chạy lại từ đầu, phần đã xong làm lại vô hại).
// Kind check: start, collect (không đổi gì), check_d1, check_kv, check_objects, report.
// Kind beta_reset (Thu lại Beta, phần riêng ở beta-reset.ts): cùng các bước của wipe trừ accounts (không bao giờ
// xóa tài khoản), cuối cùng cũng đóng máy chủ. Khác ở chỗ
//   start     ghi dấu đang thu lại srv:<id>:reset, tắt cờ Beta riêng của máy chủ, chặn khi cụm còn máy chủ khác gộp vào, rồi như wipe.
//   d1, kv    giữ khóa srv:<id>:* (cờ Beta riêng đã tắt) và mặc định giữ bảng RESET_KEEP (log admin, mã quà, thư hàng loạt của máy
//             chủ); opts.dropLogs thì xóa luôn ba bảng đó theo server_id (WipePlan.reset, dropLogs).
//   close     như wipe, rồi bỏ dấu, audit beta_reset (server_id của máy chủ, dropLogs thì dòng hệ thống server_id rỗng).
import { onlineServers } from '@nxt/data';
import { writeSnapshot } from '../../routes/admin-servers';
import { writeAudit } from '../../admin/audit';
import { getDeletion, getProviders, getUser, purgeUser } from '../../account/store';
import { removeAccount as removePushAccount } from '../../push/store';
import { activeBoardNames, pool } from '../../virtual/players';
import { guildName, worldName } from '../../names';
import { forgetPartyGuest } from '../../guild-party';
import type { OpCtx, OpStepResult } from './engine';
import { addCount, pushError } from './engine';
import { CHECK_KEY, checkD1Step, checkObjectsStep, finishCheck, keepOf, kvStep, opsObject, resetCheck } from './leftovers';
import { beginReset, resetMarkKey } from './beta-reset';
import { resetBetaCache } from '../../objects/player-beta';
import type { CheckAcc } from './leftovers';
import { parseObjKey } from './legacy';
import { deletePlayerRows, deleteScopeRows, scanSchema } from './tables';
import {
  LIST_ACCOUNT_IDS, LIST_DMS, LIST_FORGET, LIST_GUILDS, LIST_OBJECTS, LIST_ROLES, LIST_USERS, collectPlan, listAll, listRange, readPlan, readServer
} from './wipe-plan';
import type { WipePlan } from './wipe-plan';

const WIPE_PHASES = ['start', 'collect', 'dms', 'forget', 'players', 'objects', 'd1', 'kv', 'accounts', 'check_d1', 'check_kv', 'check_objects', 'close'] as const;
const CHECK_PHASES = ['start', 'collect', 'check_d1', 'check_kv', 'check_objects', 'report'] as const;
const RESET_PHASES = ['start', 'collect', 'dms', 'forget', 'players', 'objects', 'd1', 'kv', 'check_d1', 'check_kv', 'check_objects', 'close'] as const;
type Phase = (typeof WIPE_PHASES)[number] | (typeof CHECK_PHASES)[number] | (typeof RESET_PHASES)[number];

const LABELS: Record<Phase, string> = {
  start: 'Chuyển máy chủ sang Đang xóa, chờ hết đệm phiên',
  collect: 'Gom danh sách nhân vật, chat riêng, dữ liệu cụm',
  players: 'Xóa nhân vật',
  dms: 'Xóa chat riêng',
  forget: 'Gỡ khỏi Giải Đỉnh Cao, Bang chiến của cụm',
  objects: 'Xóa dữ liệu cụm (bang, bảng xếp hạng, Boss, bậc thang, chat, Bang chiến, Giải Đỉnh Cao)',
  d1: 'Xóa dòng D1',
  kv: 'Xóa khóa KV',
  accounts: 'Xóa tài khoản không còn nhân vật',
  check_d1: 'Dò rác D1',
  check_kv: 'Dò rác KV',
  check_objects: 'Dò rác Durable Object',
  close: 'Đóng máy chủ',
  report: 'Ghi kết quả Dò rác'
};

/** Chữ bước đầu của Thu lại Beta (khác wipe). */
const RESET_START_LABEL = 'Tắt Beta, khóa máy chủ, chờ hết đệm phiên';

/** Số nhân vật, DO chạy song song trong một lô. */
const POOL = 10;
const D1_IDS_PER_STEP = 300;
/** Trạng thái có dữ liệu bị xóa hết (DO đã có bia mộ): Dò rác riêng mới dò tên DO cũ. */
const WIPED_STATUSES = new Set(['wiping', 'closed']);

function enter(c: OpCtx, phases: readonly Phase[], phase: Phase): void {
  c.job.phase = phase;
  c.job.phaseLabel = LABELS[phase];
  c.job.step = phases.indexOf(phase) + 1;
  c.job.steps = phases.length;
  c.job.done = 0;
  c.job.total = 0;
}

const waitOf = (c: OpCtx): number => {
  const w = Number(c.job.opts['waitMs']);
  return Number.isFinite(w) && w >= 0 ? w : onlineServers.ops.waitMs;
};

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// Xóa sạch

/** Một lượt của việc xóa sạch (kind wipe). */
export function runWipeStep(c: OpCtx): Promise<OpStepResult> {
  return purgeStep(c, false);
}

/** Một lượt của việc Thu lại Beta (kind beta_reset). */
export function runBetaResetStep(c: OpCtx): Promise<OpStepResult> {
  return purgeStep(c, true);
}

/** Runner chung của wipe và beta_reset (reset true). */
async function purgeStep(c: OpCtx, reset: boolean): Promise<OpStepResult> {
  const P: readonly Phase[] = reset ? RESET_PHASES : WIPE_PHASES;
  const db = c.env.DB;
  const phase = c.job.phase as Phase;
  switch (phase) {
    case 'start': {
      enter(c, P, 'start');
      if (reset) c.job.phaseLabel = RESET_START_LABEL;
      const s = await readServer(db, c.job.serverId);
      if (!s) {
        pushError(c.job, `Không có máy chủ ${c.job.serverId}`);
        return { finish: 'failed' };
      }
      if (reset) {
        const mark = await beginReset(c.env, s, c.job.id, c.now);
        if (typeof mark === 'string') {
          pushError(c.job, mark);
          return { finish: 'failed' };
        }
      } else if (s.status === 'closed') {
        pushError(c.job, `Máy chủ ${s.id} đã đóng`);
        return { finish: 'failed' };
      }
      await db.prepare("UPDATE servers SET status = 'wiping', recommended = 0, updated_at = ?2 WHERE id = ?1").bind(s.id, c.now).run();
      await writeSnapshot(c.env);
      enter(c, P, 'collect');
      return { nextAt: c.now + waitOf(c) };
    }
    case 'collect': {
      const s = await readServer(db, c.job.serverId);
      if (!s) {
        pushError(c.job, `Không có máy chủ ${c.job.serverId}`);
        return { finish: 'failed' };
      }
      const plan = await collectPlan(c.env, c.store, s, c.now, { legacy: true, askHub: 'always', reset, dropLogs: reset && c.job.opts['dropLogs'] === true });
      c.job.opts['level'] = plan.level;
      c.job.counts['roles'] = plan.roles;
      c.job.counts['dms'] = plan.dms;
      c.job.counts['worldObjects'] = plan.objects;
      c.job.counts['users'] = plan.users;
      enter(c, P, 'dms');
      return {};
    }
    case 'players': {
      const plan = await readPlan(c.store);
      c.job.total = plan.roles;
      if (c.job.done >= plan.roles) {
        enter(c, P, 'objects');
        return {};
      }
      const ids = await listRange(c.store, LIST_ROLES, c.job.done, Math.max(1, onlineServers.ops.roleBatch));
      if (plan.level === 'roles') await leaveGuilds(c, ids);
      await pool(ids, POOL, async id => {
        await c.env.PLAYER.get(c.env.PLAYER.idFromName(id)).opsWipe();
      });
      if (plan.level === 'roles') await removeFromBoards(c, plan, ids);
      c.job.done += Math.max(1, ids.length);
      addCount(c.job, 'rolesWiped', ids.length);
      return {};
    }
    case 'dms':
    case 'objects': {
      const plan = await readPlan(c.store);
      const list = phase === 'dms' ? LIST_DMS : LIST_OBJECTS;
      const total = phase === 'dms' ? plan.dms : plan.level === 'world' ? plan.objects : 0;
      c.job.total = total;
      if (c.job.done >= total) {
        enter(c, P, phase === 'dms' ? 'forget' : 'd1');
        return {};
      }
      const items = await listRange(c.store, list, c.job.done, Math.max(1, onlineServers.ops.objectBatch));
      await pool(items, POOL, async k => {
        if (phase === 'dms') await opsObject(c.env, 'DIRECT_CHAT', k).opsWipe();
        else {
          const { ns, name } = parseObjKey(k);
          await opsObject(c.env, ns, name).opsWipe();
        }
      });
      c.job.done += Math.max(1, items.length);
      addCount(c.job, phase === 'dms' ? 'dmsWiped' : 'objectsWiped', items.length);
      return {};
    }
    case 'forget': {
      const plan = await readPlan(c.store);
      const total = plan.level === 'roles' ? plan.forget ?? 0 : 0;
      c.job.total = total;
      if (c.job.done >= total) {
        enter(c, P, 'players');
        return {};
      }
      const items = await listRange(c.store, LIST_FORGET, c.job.done, Math.max(1, onlineServers.ops.objectBatch));
      const ids = await listAll(c.store, LIST_ROLES);
      await pool(items, POOL, async k => {
        const { ns, name } = parseObjKey(k);
        try {
          addCount(c.job, 'forgotRows', await forgetIn(c, ns, name, ids));
        } catch (e) {
          pushError(c.job, `gỡ nhân vật ở ${ns} ${name}: ${errText(e)}`);
        }
      });
      c.job.done += Math.max(1, items.length);
      return {};
    }
    case 'd1': {
      const plan = await readPlan(c.store);
      const schema = await scanSchema(db);
      c.job.total = plan.roles + 1;
      if (c.job.done < plan.roles) {
        const ids = await listRange(c.store, LIST_ROLES, c.job.done, D1_IDS_PER_STEP);
        const acct = new Set(await listAll(c.store, LIST_ACCOUNT_IDS));
        addCount(c.job, 'd1Deleted', await deletePlayerRows(db, schema, ids, acct, keepOf(plan)));
        c.job.done += Math.max(1, ids.length);
        return {};
      }
      const guilds = await listAll(c.store, LIST_GUILDS);
      addCount(c.job, 'd1Deleted', await deleteScopeRows(db, schema, plan.serverId, plan.level === 'world' ? plan.worldId : null, guilds, keepOf(plan)));
      addCount(c.job, 'd1Deleted', await deleteMergedHistory(db, plan));
      enter(c, P, 'kv');
      return {};
    }
    case 'kv': {
      const plan = await readPlan(c.store);
      if (await kvStep(c, plan, 'delete')) {
        if (!reset && c.job.opts['deleteOrphanAccounts'] === true) enter(c, P, 'accounts');
        else {
          await resetCheck(c);
          enter(c, P, 'check_d1');
        }
      }
      return {};
    }
    case 'accounts': {
      const plan = await readPlan(c.store);
      c.job.total = plan.users;
      if (c.job.done >= plan.users) {
        await resetCheck(c);
        enter(c, P, 'check_d1');
        return {};
      }
      const users = await listRange(c.store, LIST_USERS, c.job.done, Math.max(1, onlineServers.ops.roleBatch));
      for (const uid of users) await deleteOrphanAccount(c, plan, uid);
      c.job.done += Math.max(1, users.length);
      return {};
    }
    case 'check_d1':
    case 'check_kv':
    case 'check_objects':
      return checkPhase(c, P, phase, 'close');
    case 'close':
      return closeStep(c, reset);
    default:
      pushError(c.job, `Bước lạ ${String(phase)}`);
      return { finish: 'failed' };
  }
}

/** Máy chủ đã gộp đi: xóa lịch sử hạng kỳ đã chốt việc gộp giữ lại dưới cụm cũ (plan.historyWorld). Trả số dòng xóa. */
async function deleteMergedHistory(db: D1Database, plan: WipePlan): Promise<number> {
  if (plan.historyWorld === null || plan.historyWorld === undefined) return 0;
  const res = await db.batch([
    db.prepare('DELETE FROM board_snapshots WHERE world_id = ?1').bind(plan.historyWorld),
    db.prepare('DELETE FROM board_periods WHERE world_id = ?1').bind(plan.historyWorld)
  ]);
  return res.reduce((n, r) => n + Number(r.meta.changes ?? 0), 0);
}

/** Mức nhân vật: gỡ nhân vật đã xóa khỏi một DO Giải Đỉnh Cao, hub hay cặp Bang chiến của cụm (không có thư thưởng gửi tới họ). */
async function forgetIn(c: OpCtx, ns: string, name: string, ids: string[]): Promise<number> {
  if (ns === 'SUMMIT') return c.env.SUMMIT.get(c.env.SUMMIT.idFromName(name)).opsForget(ids);
  if (ns === 'GUILD_WAR_HUB') return c.env.GUILD_WAR_HUB.get(c.env.GUILD_WAR_HUB.idFromName(name)).opsForget(ids);
  if (ns === 'GUILD_WAR') return c.env.GUILD_WAR.get(c.env.GUILD_WAR.idFromName(name)).opsForget(ids);
  return 0;
}

/** Mức nhân vật: rời bang trước khi xóa nhân vật (bang trưởng chuyển chức, bang hết người thì giải tán). Lỗi chỉ ghi lại. */
async function leaveGuilds(c: OpCtx, ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  const { results } = await c.env.DB.prepare('SELECT player_id AS id, guild_id AS gid FROM guild_players WHERE player_id IN (SELECT value FROM json_each(?1))')
    .bind(JSON.stringify(ids)).all<{ id: string; gid: string }>();
  for (const r of results) {
    try {
      await c.env.GUILD.get(c.env.GUILD.idFromName(guildName(r.gid))).leave(r.id);
      await forgetPartyGuest(c.env, r.gid, r.id);
    } catch (e) {
      pushError(c.job, `rời bang ${r.gid} của ${r.id}: ${errText(e)}`);
    }
  }
}

/** Mức nhân vật: gỡ khỏi bảng xếp hạng kỳ hiện tại và kỳ trước của cụm. Lỗi chỉ ghi lại (bảng kỳ sau không còn người này). */
async function removeFromBoards(c: OpCtx, plan: WipePlan, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await pool(activeBoardNames(c.now), 4, async base => {
    const name = worldName(plan.worldId, base);
    try {
      await c.env.BOARD.get(c.env.BOARD.idFromName(name)).removeMany(ids);
    } catch (e) {
      pushError(c.job, `bảng ${name}: ${errText(e)}`);
    }
  });
}

/** Tài khoản không còn nhân vật ở máy chủ khác: xóa như cron xóa tài khoản tới hạn (hẹn xóa ngay rồi purgeUser). */
async function deleteOrphanAccount(c: OpCtx, plan: WipePlan, uid: string): Promise<void> {
  const db = c.env.DB;
  const other = await db.prepare('SELECT COUNT(*) AS n FROM roles WHERE (user_id = ?1 OR role_id = ?1) AND server_id <> ?2')
    .bind(uid, plan.serverId).first<{ n: number }>();
  if (Number(other?.n ?? 0) > 0) {
    addCount(c.job, 'accountsKept');
    return;
  }
  await db.prepare(
    'INSERT INTO "account_deletions" ("userId", "requestedAt", "deleteAt") VALUES (?1, ?2, ?2) ON CONFLICT ("userId") DO UPDATE SET "deleteAt" = excluded."deleteAt"'
  ).bind(uid, c.now).run();
  const [user, providers, d] = await Promise.all([getUser(db, uid), getProviders(db, uid), getDeletion(db, uid)]);
  if (!d) throw new Error('Không ghi được hẹn xóa tài khoản');
  const ok = await purgeUser(db, d, c.now, !user || providers.length === 0, providers.map(p => p.provider), []);
  if (!ok) throw new Error('Xóa tài khoản không khớp hẹn xóa');
  await removePushAccount(db, uid, []);
  addCount(c.job, 'accounts');
}

/** Bước Đóng: Dò rác sạch thì xóa sổ, đếm lại, đóng máy chủ, ghi audit. reset: Thu lại Beta (bỏ dấu, audit beta_reset). */
async function closeStep(c: OpCtx, reset = false): Promise<OpStepResult> {
  const db = c.env.DB;
  const plan = await readPlan(c.store);
  const acc = (await c.store.get<CheckAcc>(CHECK_KEY))!;
  const dirty = Object.values(acc?.d1 ?? {}).some(n => n > 0) || (acc?.kvKeys ?? 0) > 0 || (acc?.objects ?? 0) > 0;
  if (dirty) {
    await finishCheck(c);
    return { finish: 'leftovers' };
  }
  await db.prepare('DELETE FROM roles WHERE server_id = ?1').bind(plan.serverId).run();
  if (plan.level === 'world') await db.prepare('DELETE FROM world_objects WHERE world_id = ?1').bind(plan.worldId).run();
  const extra = await ledgerLeftovers(db, plan);
  const lines = await finishCheck(c, extra);
  if (lines.length) return { finish: 'leftovers' };
  await db.prepare("UPDATE servers SET status = 'closed', role_count = 0, recommended = 0, updated_at = ?2 WHERE id = ?1").bind(plan.serverId, c.now).run();
  await writeSnapshot(c.env);
  if (reset) {
    await c.env.CONTENT.delete(resetMarkKey(plan.serverId));
    resetBetaCache();
  }
  if (!(await c.store.get<number>('audited'))) {
    if (reset) {
      // Log của máy chủ đã xóa theo dropLogs thì ghi dòng hệ thống (server_id rỗng) như Xóa sạch.
      await writeAudit(db, c.job.actor, 'beta_reset', plan.serverId, {
        roles: plan.roles, level: plan.level, dropLogs: plan.dropLogs === true, at: c.now
      }, { now: c.now, serverId: plan.dropLogs ? '' : plan.serverId });
    } else {
      await writeAudit(db, c.job.actor, 'server_wipe', plan.serverId, { roles: plan.roles, at: c.now }, { now: c.now, serverId: '' });
    }
    await c.store.put('audited', 1);
  }
  return { finish: 'done' };
}

/** Sổ còn dòng (roles của máy chủ, world_objects của cụm khi mức cụm). */
async function ledgerLeftovers(db: D1Database, plan: WipePlan): Promise<{ lines: string[]; d1Rows: number }> {
  const lines: string[] = [];
  let d1Rows = 0;
  const roles = Number((await db.prepare('SELECT COUNT(*) AS n FROM roles WHERE server_id = ?1').bind(plan.serverId).first<{ n: number }>())?.n ?? 0);
  if (roles) {
    lines.push(`D1 roles.server_id: ${roles} dòng`);
    d1Rows += roles;
  }
  if (plan.level === 'world') {
    const wo = Number((await db.prepare('SELECT COUNT(*) AS n FROM world_objects WHERE world_id = ?1').bind(plan.worldId).first<{ n: number }>())?.n ?? 0);
    if (wo) {
      lines.push(`D1 world_objects.world_id: ${wo} dòng`);
      d1Rows += wo;
    }
  }
  return { lines, d1Rows };
}

/** Ba bước Dò rác dùng chung; xong bước cuối thì sang next. */
async function checkPhase(c: OpCtx, phases: readonly Phase[], phase: 'check_d1' | 'check_kv' | 'check_objects', next: Phase): Promise<OpStepResult> {
  const plan = await readPlan(c.store);
  if (phase === 'check_d1') {
    if (await checkD1Step(c, plan)) enter(c, phases, 'check_kv');
  } else if (phase === 'check_kv') {
    if (await kvStep(c, plan, 'check')) enter(c, phases, 'check_objects');
  } else if (await checkObjectsStep(c)) {
    enter(c, phases, next);
  }
  return {};
}

// Dò rác riêng

/** Một lượt của việc Dò rác riêng (kind check): không xóa gì, điền c.job.leftovers. */
export async function runCheckStep(c: OpCtx): Promise<OpStepResult> {
  const P = CHECK_PHASES;
  const phase = c.job.phase as Phase;
  switch (phase) {
    case 'start':
      enter(c, P, 'collect');
      return {};
    case 'collect': {
      const s = await readServer(c.env.DB, c.job.serverId);
      if (!s) {
        pushError(c.job, `Không có máy chủ ${c.job.serverId}`);
        return { finish: 'failed' };
      }
      const plan = await collectPlan(c.env, c.store, s, c.now, { legacy: WIPED_STATUSES.has(s.status), askHub: 'if_listed' });
      c.job.opts['level'] = plan.level;
      c.job.counts['roles'] = plan.roles;
      c.job.counts['dms'] = plan.dms;
      c.job.counts['worldObjects'] = plan.objects;
      await resetCheck(c);
      enter(c, P, 'check_d1');
      return {};
    }
    case 'check_d1':
    case 'check_kv':
    case 'check_objects':
      return checkPhase(c, P, phase, 'report');
    case 'report': {
      const plan = await readPlan(c.store);
      const lines = await finishCheck(c, await ledgerLeftovers(c.env.DB, plan));
      return { finish: lines.length ? 'leftovers' : 'done' };
    }
    default:
      pushError(c.job, `Bước lạ ${String(phase)}`);
      return { finish: 'failed' };
  }
}
