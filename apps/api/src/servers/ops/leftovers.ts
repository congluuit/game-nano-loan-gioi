// Dò rác của một máy chủ (bước 7), dùng chung cho cuối việc xóa sạch (wipe) và việc Dò
// rác riêng (check). Mỗi hàm bước làm một lô rồi trả true khi xong phần của mình; tiến độ ở c.job.done, c.job.total, kết quả cộng
// dồn trong c.store khóa CHECK_KEY rồi finishCheck chép vào c.job.leftovers và counts (d1Rows, kvKeys, objects).
//   - D1: mọi cột người chơi (tables.ts) có id trong danh sách nhân vật, mọi bảng có server_id của máy chủ, khi mức cụm thì mọi bảng
//     có world_id của cụm (bỏ sổ roles, world_objects: bước Đóng xóa và đếm riêng), virtual_guilds của bang đã xóa.
//   - KV: srv:<id>:*, mốc cron của cụm (cron:done:<cụm>/..., Alpha là mốc không có tiền tố cụm), khóa nhắc id nhân vật trong danh sách.
//     kvStep cũng là bước xóa KV của việc xóa sạch (mode delete).
//   - DO: PlayerActor mọi nhân vật, DirectChat mọi cặp, DO thế giới trong danh sách (sổ và tên dò lại), opsProbe còn dữ liệu.
// Thu lại Beta (plan.reset): giữ khóa srv:<id>:* (cờ Beta riêng đã tắt) và, trừ khi plan.dropLogs, bảng RESET_KEEP của tables.ts,
// nên không đếm chúng.
import type { ObjectProbe } from '../../objects/ops/do-ops';
import type { Env } from '../../env';
import { parseWorldName } from '../../names';
import { CRON_MARK_PREFIX } from '../../cron/run';
import { serverFlagsKey } from '../../objects/player-beta';
import { pool } from '../../virtual/players';
import { onlineServers } from '@nxt/data';
import type { OpCtx } from './engine';
import { addCount } from './engine';
import { RESET_KEEP, countPlayerRows, countScopeRows, scanSchema } from './tables';
import type { ScopeKeep } from './tables';
import { objKey, parseObjKey } from './legacy';
import type { OpsNs } from './legacy';
import { LIST_ACCOUNT_IDS, LIST_DMS, LIST_GUILDS, LIST_OBJECTS, LIST_ROLES, listAll, listLength, listRange } from './wipe-plan';
import type { WipePlan } from './wipe-plan';

export const CHECK_KEY = 'chk';
const KV_CURSOR_KEY = 'kvCursor';
/** Số dòng chữ tối đa trong kết quả (đếm vẫn đủ). */
const MAX_LINES = 300;
const D1_IDS_PER_STEP = 300;
const PROBE_POOL = 10;

export interface CheckAcc {
  d1: Record<string, number>;
  kv: string[];
  kvKeys: number;
  objs: string[];
  objects: number;
}

const emptyAcc = (): CheckAcc => ({ d1: {}, kv: [], kvKeys: 0, objs: [], objects: 0 });

/** Bảng giữ lại theo kế hoạch (Thu lại Beta giữ RESET_KEEP trừ khi dropLogs, Xóa sạch không giữ gì). */
export const keepOf = (plan: Pick<WipePlan, 'reset' | 'dropLogs'>): ScopeKeep => (plan.reset && !plan.dropLogs ? RESET_KEEP : {});

export async function resetCheck(c: OpCtx): Promise<void> {
  await c.store.put(CHECK_KEY, emptyAcc());
  await c.store.delete(KV_CURSOR_KEY);
}

async function readAcc(c: OpCtx): Promise<CheckAcc> {
  return (await c.store.get<CheckAcc>(CHECK_KEY)) ?? emptyAcc();
}

/** Một lô Dò rác D1. Trả true khi xong. */
export async function checkD1Step(c: OpCtx, plan: WipePlan): Promise<boolean> {
  const db = c.env.DB;
  const schema = await scanSchema(db);
  const acc = await readAcc(c);
  c.job.total = plan.roles + 1;
  if (c.job.done < plan.roles) {
    const ids = await listRange(c.store, LIST_ROLES, c.job.done, D1_IDS_PER_STEP);
    const accountIds = new Set(await listAll(c.store, LIST_ACCOUNT_IDS));
    for (const [k, n] of await countPlayerRows(db, schema, ids, accountIds, keepOf(plan))) acc.d1[k] = (acc.d1[k] ?? 0) + n;
    await c.store.put(CHECK_KEY, acc);
    c.job.done += Math.max(1, ids.length);
    return false;
  }
  const guilds = await listAll(c.store, LIST_GUILDS);
  for (const [k, n] of await countScopeRows(db, schema, plan.serverId, plan.level === 'world' ? plan.worldId : null, guilds, keepOf(plan))) {
    acc.d1[k] = (acc.d1[k] ?? 0) + n;
  }
  // Máy chủ đã gộp đi: lịch sử hạng của cụm cũ (ghép).
  if (plan.historyWorld !== null && plan.historyWorld !== undefined) {
    for (const t of ['board_snapshots', 'board_periods']) {
      const n = Number((await db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE world_id = ?1`).bind(plan.historyWorld).first<{ n: number }>())?.n ?? 0);
      if (n) acc.d1[`${t}.world_id (lịch sử cụm cũ)`] = (acc.d1[`${t}.world_id (lịch sử cụm cũ)`] ?? 0) + n;
    }
  }
  await c.store.put(CHECK_KEY, acc);
  c.job.done = c.job.total;
  return true;
}

/** Khóa KV thuộc máy chủ hay nhân vật đã xóa: trả lý do, không thuộc thì null. */
export function kvReason(key: string, plan: WipePlan, ids: ReadonlySet<string>): string | null {
  if (key.startsWith(`srv:${plan.serverId}:`) || key === serverFlagsKey(plan.serverId)) return plan.reset ? null : 'máy chủ';
  if (plan.level === 'world' && key.startsWith(CRON_MARK_PREFIX) && parseWorldName(key.slice(CRON_MARK_PREFIX.length)).worldId === plan.worldId) {
    return 'mốc cron của cụm';
  }
  if (ids.size) {
    for (const tok of key.split(/[^A-Za-z0-9_-]+/)) if (tok && ids.has(tok)) return `nhắc nhân vật ${tok}`;
  }
  return null;
}

/**
 * Một trang KV (1.000 khóa). mode delete: xóa khóa khớp (counts.kvDeleted); check: ghi vào kết quả Dò rác. Trả true khi hết trang.
 */
export async function kvStep(c: OpCtx, plan: WipePlan, mode: 'delete' | 'check'): Promise<boolean> {
  const ids = new Set(await listAll(c.store, LIST_ROLES));
  const cursor = await c.store.get<string>(KV_CURSOR_KEY);
  const page: KVNamespaceListResult<unknown, string> = await c.env.CONTENT.list(cursor ? { cursor, limit: 1000 } : { limit: 1000 });
  const hit = page.keys.map(k => k.name).filter(k => kvReason(k, plan, ids) !== null);
  if (mode === 'delete') {
    for (const k of hit) await c.env.CONTENT.delete(k);
    addCount(c.job, 'kvDeleted', hit.length);
  } else if (hit.length) {
    const acc = await readAcc(c);
    acc.kvKeys += hit.length;
    for (const k of hit) if (acc.kv.length < MAX_LINES) acc.kv.push(`KV ${k} (${kvReason(k, plan, ids)})`);
    await c.store.put(CHECK_KEY, acc);
  }
  c.job.done += page.keys.length;
  if (page.list_complete) {
    await c.store.delete(KV_CURSOR_KEY);
    return true;
  }
  await c.store.put(KV_CURSOR_KEY, page.cursor);
  return false;
}

/** Bảng nội bộ của miniflare (wrangler dev, test) ghi lại tên DO mỗi lần dựng instance: không phải dữ liệu, production không có. */
const RUNTIME_TABLE_RE = /^__miniflare/;

/** Số dòng dữ liệu thật (trừ bảng nội bộ của runtime). */
export function dataRows(p: ObjectProbe): number {
  return Math.max(0, p.rows - p.tables.filter(t => RUNTIME_TABLE_RE.test(t.name)).reduce((s, t) => s + t.rows, 0));
}

/** Còn dữ liệu: như probeHasData của objects/ops/do-ops.ts nhưng bỏ bảng nội bộ của runtime. */
export function hasObjectData(p: ObjectProbe): boolean {
  return p.keys > 0 || dataRows(p) > 0 || p.alarm;
}

interface OpsStub {
  opsWipe(): Promise<void>;
  opsProbe(): Promise<ObjectProbe>;
}

/** Stub một DO có opsWipe, opsProbe theo tên binding. */
export function opsObject(env: Env, ns: OpsNs, name: string): OpsStub {
  const b = env[ns] as unknown as DurableObjectNamespace;
  return b.get(b.idFromName(name)) as unknown as OpsStub;
}

/** Danh sách DO Dò rác duyệt: nhân vật, chat riêng, DO thế giới (nối tiếp, đánh số chung). */
async function probeTargets(c: OpCtx, start: number, count: number): Promise<string[]> {
  const nRoles = await listLength(c.store, LIST_ROLES);
  const nDms = await listLength(c.store, LIST_DMS);
  const out: string[] = [];
  let i = start;
  const end = start + count;
  if (i < nRoles) {
    for (const id of await listRange(c.store, LIST_ROLES, i, Math.min(end, nRoles) - i)) out.push(objKey('PLAYER', id));
    i = Math.min(end, nRoles);
  }
  if (i < end && i < nRoles + nDms) {
    for (const n of await listRange(c.store, LIST_DMS, i - nRoles, Math.min(end, nRoles + nDms) - i)) out.push(objKey('DIRECT_CHAT', n));
    i = Math.min(end, nRoles + nDms);
  }
  if (i < end) out.push(...(await listRange(c.store, LIST_OBJECTS, i - nRoles - nDms, end - i)));
  return out;
}

function probeLine(ns: string, name: string, p: ObjectProbe): string {
  const parts: string[] = [];
  const rows = dataRows(p);
  const tables = p.tables.filter(t => !RUNTIME_TABLE_RE.test(t.name));
  if (rows) parts.push(`${rows} dòng${tables.length ? ` (${tables.map(t => `${t.name} ${t.rows}`).join(', ')})` : ''}`);
  if (p.keys) parts.push(`${p.keys} khóa`);
  if (p.alarm) parts.push('còn alarm');
  return `DO ${ns} ${name}: ${parts.join(', ')}`;
}

/** Một lô Dò rác DO (objectBatch DO mỗi lượt). Trả true khi xong. */
export async function checkObjectsStep(c: OpCtx): Promise<boolean> {
  const total = (await listLength(c.store, LIST_ROLES)) + (await listLength(c.store, LIST_DMS)) + (await listLength(c.store, LIST_OBJECTS));
  c.job.total = total;
  if (c.job.done >= total) return true;
  const batch = Math.max(1, onlineServers.ops.objectBatch);
  const targets = await probeTargets(c, c.job.done, batch);
  const found: string[] = [];
  await pool(targets, PROBE_POOL, async k => {
    const { ns, name } = parseObjKey(k);
    try {
      const p = await opsObject(c.env, ns, name).opsProbe();
      if (hasObjectData(p)) found.push(probeLine(ns, name, p));
    } catch (e) {
      found.push(`DO ${ns} ${name}: không dò được (${e instanceof Error ? e.message : String(e)})`);
    }
  });
  if (found.length) {
    const acc = await readAcc(c);
    acc.objects += found.length;
    for (const l of found.sort()) if (acc.objs.length < MAX_LINES) acc.objs.push(l);
    await c.store.put(CHECK_KEY, acc);
  }
  c.job.done += Math.max(1, targets.length);
  return c.job.done >= total;
}

/** Chép kết quả Dò rác vào job (leftovers, counts d1Rows, kvKeys, objects). extra: dòng thêm (ví dụ sổ còn dòng ở bước Đóng). */
export async function finishCheck(c: OpCtx, extra: { lines: string[]; d1Rows: number } = { lines: [], d1Rows: 0 }): Promise<string[]> {
  const acc = await readAcc(c);
  const d1 = Object.entries(acc.d1).filter(([, n]) => n > 0).sort(([a], [b]) => (a < b ? -1 : 1));
  const d1Rows = d1.reduce((s, [, n]) => s + n, 0) + extra.d1Rows;
  const lines = [...d1.map(([k, n]) => `D1 ${k}: ${n} dòng`), ...extra.lines, ...acc.kv, ...acc.objs].slice(0, MAX_LINES);
  c.job.leftovers = lines;
  c.job.counts['d1Rows'] = d1Rows;
  c.job.counts['kvKeys'] = acc.kvKeys;
  c.job.counts['objects'] = acc.objects;
  return lines;
}
