// API giả của trang Máy chủ cho ?mock=1 (47). Máy chủ alpha (Alpha Test, Beta), s1 Gợi ý, s2 để thử gộp vào s1, s9 trống
// để thử Đóng hẳn, t1 đã xóa sạch và đóng. Luật như routes/admin-servers.ts: id trùng 409, openAt tương lai là soon, đặt Gợi ý bỏ
// Gợi ý của máy chủ khác, ghi nhật ký có serverId.
// Việc nền (xóa sạch, gộp, Dò rác) giả lập theo đồng hồ: chờ đệm MOCK_WAIT_MS rồi chạy qua từng bước trong vài giây.
// Xem trước gộp có tên trùng, bang trùng; dính alpha (cụm gốc) thì có blocker, thêm &mockBlocker=1 vào địa chỉ để mọi cặp đều bị chặn.
// GET /v1/admin/server-ops đi thẳng mockServerOps (api.ts serverOpsApi) vì mock.ts chỉ chuyển /servers sang đây.
import type {
  AdminAuditRow,
  AdminServerCloseBody,
  AdminServerCreateBody,
  AdminServerMergeBody,
  AdminServerRow,
  AdminServerUpdateBody,
  AdminServerWipeBody,
  MergeGuildClash,
  MergeNameClash,
  MergePreview,
  ServerOpJob,
  ServerOpKind
} from '@nxt/core';
import { mergeSuffix } from '@nxt/core';
import { onlineServers } from '@nxt/data';
import { AdminApiError } from './api';

const DAY = 86_400_000;
const now0 = Date.now();
/** Chờ hết đệm phiên trong mock (thật là onlineServers.ops.waitMs). */
const MOCK_WAIT_MS = 4000;

const servers: AdminServerRow[] = [
  {
    id: 'alpha', name: 'Alpha Test', worldId: '', status: 'open', capacity: onlineServers.alpha.capacity, roleCount: 640, openAt: now0 - 30 * DAY,
    recommended: false, perks: onlineServers.alpha.perks, mergedInto: '', createdAt: now0 - 30 * DAY, updatedAt: now0 - 2 * DAY,
    active1d: 212, active7d: 431, payers: 0
  },
  {
    id: 's1', name: 'S1 Thiên Hạ', worldId: 's1', status: 'open', capacity: onlineServers.defaultCapacity, roleCount: 1830, openAt: now0 - 3 * DAY,
    recommended: true, perks: {}, mergedInto: '', createdAt: now0 - 4 * DAY, updatedAt: now0 - 3 * DAY,
    active1d: 1204, active7d: 1790, payers: 96
  },
  {
    id: 's2', name: 'S2 Phong Vân', worldId: 's2', status: 'open', capacity: onlineServers.defaultCapacity, roleCount: 420, openAt: now0 - 2 * DAY,
    recommended: false, perks: {}, mergedInto: '', createdAt: now0 - 2 * DAY, updatedAt: now0 - 2 * DAY,
    active1d: 188, active7d: 401, payers: 12
  },
  {
    id: 's9', name: 'S9 Thử tải', worldId: 's9', status: 'hidden', capacity: onlineServers.defaultCapacity, roleCount: 0, openAt: now0 - 1 * DAY,
    recommended: false, perks: {}, mergedInto: '', createdAt: now0 - 1 * DAY, updatedAt: now0 - 1 * DAY,
    active1d: 0, active7d: 0, payers: 0
  },
  {
    id: 't1', name: 'T1 Thử nội bộ', worldId: 't1', status: 'closed', capacity: 500, roleCount: 0, openAt: now0 - 20 * DAY,
    recommended: false, perks: {}, mergedInto: '', createdAt: now0 - 20 * DAY, updatedAt: now0 - 1 * DAY,
    active1d: 0, active7d: 0, payers: 0
  }
];

/** Máy chủ của người chơi giả (mock.ts): chẵn lẻ theo ký tự cuối id. */
export function mockServerOf(playerId: string): string {
  return playerId.charCodeAt(playerId.length - 1) % 2 ? 's1' : 'alpha';
}

// Việc nền giả

interface SimStep {
  phase: string;
  label: string;
  ms: number;
  total: number;
  /** Khóa counts cộng theo tiến độ bước. */
  count?: string;
}

interface Sim {
  job: ServerOpJob;
  steps: SimStep[];
  /** Kết quả Dò rác lúc xong (wipe, check). */
  leftovers: string[];
  /** Trạng thái máy chủ trước khi giao việc (gộp trả lại cho máy chủ đích). */
  before: Record<string, AdminServerRow['status']>;
  roles0: number;
  /** Hết chờ đệm, bắt đầu bước 1. */
  waitEnd: number;
}

const recent: ServerOpJob[] = [];
let sim: Sim | null = null;

function baseJob(kind: ServerOpKind, serverId: string, intoId: string, opts: ServerOpJob['opts'], at: number): ServerOpJob {
  return {
    id: `${kind}_${serverId}_${at.toString(36)}`, kind, serverId, intoId, state: 'waiting', phase: 'start', phaseLabel: 'Chờ hết đệm phiên',
    step: 0, steps: 0, done: 0, total: 0, counts: {}, opts, errors: [], leftovers: [], actor: 'admin@example.com',
    startedAt: at, updatedAt: at, runAt: at + MOCK_WAIT_MS, finishedAt: 0
  };
}

// Việc cũ để khung Việc gần đây có đủ kiểu: xóa sạch t1 xong sạch, Dò rác s1 lỗi.
{
  const w = baseJob('wipe', 't1', '', { deleteOrphanAccounts: false, waitMs: onlineServers.ops.waitMs }, now0 - DAY - 600_000);
  Object.assign(w, {
    state: 'done', phase: 'check', phaseLabel: 'Dò rác', step: 6, steps: 6, done: 1, total: 1,
    counts: { roles: 37, objects: 21, d1Rows: 1184, kvKeys: 9 }, finishedAt: now0 - DAY, updatedAt: now0 - DAY
  } satisfies Partial<ServerOpJob>);
  const c = baseJob('check', 's1', '', {}, now0 - 2 * DAY - 300_000);
  Object.assign(c, {
    state: 'failed', phase: 'objects', phaseLabel: 'Dò Durable Object', step: 2, steps: 4, done: 25, total: 61,
    errors: ['DO GuildWarActor s1/gw:2026-45-3: hết thời gian chờ (thử 5 lần)'], finishedAt: now0 - 2 * DAY, updatedAt: now0 - 2 * DAY
  } satisfies Partial<ServerOpJob>);
  recent.push(w, c);
}

function wipeSteps(s: AdminServerRow, orphans: boolean): SimStep[] {
  const steps: SimStep[] = [
    { phase: 'players', label: 'Xóa nhân vật', ms: 2600, total: s.roleCount, count: 'roles' },
    { phase: 'objects', label: 'Xóa Durable Object của cụm', ms: 1400, total: 38, count: 'objects' },
    { phase: 'd1', label: 'Xóa dòng D1', ms: 1200, total: 31, count: 'd1Rows' },
    { phase: 'kv', label: 'Xóa khóa KV', ms: 700, total: 12, count: 'kvKeys' }
  ];
  if (orphans) steps.push({ phase: 'accounts', label: 'Xóa tài khoản không còn nhân vật', ms: 900, total: Math.round(s.roleCount * 0.6), count: 'accounts' });
  steps.push({ phase: 'check', label: 'Dò rác', ms: 1200, total: 1 });
  return steps;
}

function mergeSteps(p: MergePreview): SimStep[] {
  return [
    { phase: 'registry', label: 'Đổi sổ máy chủ', ms: 500, total: 1 },
    { phase: 'guilds', label: 'Chuyển bang, đổi tên bang trùng', ms: 1200, total: p.fromGuilds, count: 'guilds' },
    { phase: 'names', label: 'Đổi tên nhân vật trùng', ms: 900, total: p.nameClashes.length, count: 'rolesRenamed' },
    { phase: 'boards', label: 'Dựng lại bảng xếp hạng', ms: 1300, total: 14, count: 'boards' },
    { phase: 'ladder', label: 'Xếp lại bậc thang Đấu trường', ms: 1100, total: 1000, count: 'ladderSeats' },
    { phase: 'mails', label: 'Gửi thư đổi tên miễn phí', ms: 700, total: p.nameClashes.length + p.guildClashes.length, count: 'mails' },
    { phase: 'objects', label: 'Xóa Durable Object cụm cũ', ms: 1200, total: 29, count: 'objects' }
  ];
}

function checkSteps(): SimStep[] {
  return [
    { phase: 'd1', label: 'Dò bảng D1', ms: 900, total: 31 },
    { phase: 'kv', label: 'Dò khóa KV', ms: 600, total: 4 },
    { phase: 'objects', label: 'Dò Durable Object', ms: 1500, total: 61 }
  ];
}

const find = (id: string) => servers.find(x => x.id === id);

/** Đẩy việc giả theo đồng hồ; xong thì sửa máy chủ và chuyển vào danh sách gần đây. */
function advance(now = Date.now()): void {
  if (!sim) return;
  const { job, steps } = sim;
  job.updatedAt = now;
  if (now < sim.waitEnd) return;
  job.state = 'running';
  job.steps = steps.length;
  let t = now - sim.waitEnd;
  const counts: Record<string, number> = {};
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i]!;
    const frac = Math.min(1, Math.max(0, t / st.ms));
    if (st.count) counts[st.count] = (counts[st.count] ?? 0) + Math.floor(frac * st.total);
    if (frac < 1) {
      Object.assign(job, { phase: st.phase, phaseLabel: st.label, step: i + 1, done: Math.floor(frac * st.total), total: st.total, counts, runAt: now + 500 });
      if (job.kind === 'wipe' && st.phase === 'players') {
        const s = find(job.serverId);
        if (s) s.roleCount = Math.max(0, sim.roles0 - Math.floor(frac * st.total));
      }
      return;
    }
    t -= st.ms;
  }
  // Xong mọi bước.
  const last = steps[steps.length - 1]!;
  Object.assign(job, { phase: last.phase, phaseLabel: last.label, step: steps.length, done: last.total, total: last.total, counts, finishedAt: now, runAt: 0 });
  job.leftovers = sim.leftovers;
  job.state = job.kind === 'merge' ? 'done' : sim.leftovers.length ? 'leftovers' : 'done';
  const s = find(job.serverId);
  if (s && job.kind === 'wipe') {
    // Máy chủ giữ wiping, 0 nhân vật: admin Đóng hẳn sau khi xem Dò rác.
    Object.assign(s, { roleCount: 0, active1d: 0, active7d: 0, payers: 0, updatedAt: now });
  }
  if (s && job.kind === 'merge') {
    const into = find(job.intoId);
    Object.assign(s, { status: 'merged', mergedInto: job.intoId, worldId: into ? into.worldId : job.intoId, recommended: false, updatedAt: now });
    if (into) Object.assign(into, { status: sim.before[into.id] ?? 'open', updatedAt: now });
  }
  recent.unshift(job);
  recent.splice(onlineServers.ops.keepJobs);
  sim = null;
}

function start(job: ServerOpJob, steps: SimStep[], leftovers: string[], before: Sim['before']): ServerOpJob {
  sim = { job, steps, leftovers, before, roles0: find(job.serverId)?.roleCount ?? 0, waitEnd: job.runAt };
  return job;
}

function busy(path: string): void {
  advance();
  if (sim) throw new AdminApiError(409, `Đang có việc ${sim.job.id}, chờ xong mới giao việc khác`, path);
}

/** Máy chủ khác đã gộp vào máy chủ này. */
const mergedFrom = (id: string) => servers.filter(x => x.mergedInto === id && x.id !== id);

// Xem trước gộp

const ROLE_NAMES = ['Tào Tháo Ngáo Ngơ', 'Lưu Bị Bán Dép', 'Gia Cát Lượng Lẹo', 'Triệu Vân Vô Tri', 'Điêu Thuyền Chill', 'Lữ Bố Bố Láo', 'Quan Vũ Vội Vàng'];

function preview(fromId: string, intoId: string, path: string): MergePreview {
  const from = find(fromId);
  const into = find(intoId);
  if (!from || !into) throw new AdminApiError(404, 'Không có máy chủ này', path);
  if (fromId === intoId) throw new AdminApiError(400, 'Máy chủ nguồn và đích trùng nhau', path);
  const blockers: string[] = [];
  const bad = (s: AdminServerRow) => s.status === 'merged' || s.status === 'closed' || s.status === 'wiping';
  if (bad(from)) blockers.push(`Máy chủ nguồn ${from.id} đang ${from.status}, không gộp được.`);
  if (bad(into)) blockers.push(`Máy chủ đích ${into.id} đang ${into.status}, không gộp được.`);
  if (mergedFrom(fromId).length) blockers.push(`Máy chủ ${fromId} đang là cụm đích của ${mergedFrom(fromId).map(x => x.id).join(', ')}.`);
  const forced = new URLSearchParams(location.search).get('mockBlocker') === '1';
  if (forced || fromId === 'alpha' || intoId === 'alpha') blockers.push('Giải Đỉnh Cao của cụm (gốc) đang đấu vòng 2, chờ chốt tuần.');
  if (sim) blockers.push(`Đang có việc ${sim.job.id}.`);
  const nameClashes: MergeNameClash[] = from.roleCount && into.roleCount
    ? ROLE_NAMES.slice(0, 6).map((name, i) => ({
        roleId: `r_${fromId}_${(1000 + i * 37).toString(36)}`, serverId: fromId, name, newName: `${name}${mergeSuffix(fromId)}`, virtual: i === 4
      }))
    : [];
  const guildClashes: MergeGuildClash[] = from.roleCount && into.roleCount
    ? [
        {
          name: 'Hội Cà Khịa', keepId: `g_${intoId}_ck`, keepServerId: intoId, keepActive: 24, renameId: `g_${fromId}_ck`, renameServerId: fromId,
          renameActive: 9, newName: `Hội Cà Khịa${mergeSuffix(fromId)}`
        },
        {
          name: 'Thiên Hạ Đệ Nhất', keepId: `g_${fromId}_td`, keepServerId: fromId, keepActive: 31, renameId: `g_${intoId}_td`, renameServerId: intoId,
          renameActive: 12, newName: `Thiên Hạ Đệ Nhất${mergeSuffix(intoId)}`
        }
      ]
    : [];
  return {
    fromId, intoId, fromStatus: from.status, intoStatus: into.status, worldId: into.worldId, fromRoles: from.roleCount, intoRoles: into.roleCount,
    sameAccount: Math.round(Math.min(from.roleCount, into.roleCount) * 0.09), fromGuilds: from.roleCount ? 18 : 0, intoGuilds: into.roleCount ? 52 : 0,
    nameClashes, guildClashes, blockers,
    warnings: [
      'Boss Sự Kiện đang chạy: máu Boss của hai cụm cộng lại, điểm người chơi giữ nguyên.',
      'Bảng xếp hạng kỳ đang chạy dựng lại từ bảng hai cụm, cắt theo kích thước bảng.'
    ],
    ok: blockers.length === 0
  };
}

// Route

type Log = (action: string, target: string, detail: unknown) => void;

/** GET /v1/admin/server-ops và /v1/admin/server-ops/:jobId. */
export async function mockServerOps<T>(fullPath: string): Promise<T> {
  await new Promise(r => setTimeout(r, 80));
  advance();
  const r = (v: unknown) => JSON.parse(JSON.stringify(v)) as T;
  const seg = fullPath.split('?')[0]!.replace(/^\/v1\/admin\/server-ops\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (seg.length === 0) return r({ current: sim ? sim.job : null, recent });
  const job = sim && sim.job.id === seg[0] ? sim.job : recent.find(j => j.id === seg[0]);
  if (!job) throw new AdminApiError(404, 'Không có việc này', fullPath);
  return r(job);
}

export function mockServers<T>(method: string, seg: string[], body: unknown, path: string, log: Log, audit: AdminAuditRow[]): T {
  advance();
  const r = (v: unknown) => JSON.parse(JSON.stringify(v)) as T;
  const q = new URLSearchParams(path.split('?')[1] ?? '');
  const logServer = (action: string, id: string, detail: unknown) => {
    log(action, id, detail);
    if (audit[0]) audit[0].serverId = id;
  };
  const unrecommend = (id: string) => servers.forEach(s => s.id !== id && (s.recommended = false));
  if (seg.length === 1 && method === 'GET') return r({ servers });

  // Gộp, đóng, xóa sạch, Dò rác.
  if (seg.length === 2 && seg[1] === 'merge-preview' && method === 'GET') return r(preview(q.get('from') ?? '', q.get('into') ?? '', path));
  if (seg.length === 2 && seg[1] === 'merge' && method === 'POST') {
    const b = body as AdminServerMergeBody;
    const p = preview(b.fromId, b.intoId, path);
    if (b.confirm !== b.fromId) throw new AdminApiError(400, 'Gõ lại id máy chủ nguồn chưa đúng', path);
    busy(path);
    if (!p.ok) throw new AdminApiError(409, p.blockers.join(' '), path);
    const from = find(b.fromId)!;
    const into = find(b.intoId)!;
    const before = { [from.id]: from.status, [into.id]: into.status };
    from.status = 'maintenance';
    into.status = 'maintenance';
    const job = baseJob('merge', from.id, into.id, { waitMs: onlineServers.ops.waitMs }, Date.now());
    logServer('server_merge', from.id, { fromId: from.id, intoId: into.id, jobId: job.id });
    return r(start(job, mergeSteps(p), [], before));
  }
  if (seg.length === 3 && method === 'POST' && (seg[2] === 'wipe' || seg[2] === 'check' || seg[2] === 'close')) {
    const s = find(seg[1]!);
    if (!s) throw new AdminApiError(404, 'Không có máy chủ này', path);
    const targetOf = mergedFrom(s.id);
    if (seg[2] === 'check') {
      busy(path);
      const job = baseJob('check', s.id, '', {}, Date.now());
      job.runAt = job.startedAt + 1000;
      // Dò máy chủ còn người thì ra danh sách chỗ còn dữ liệu; máy chủ đã xóa, đã đóng thì sạch.
      const left = s.roleCount > 0
        ? [`D1 roles.server_id: ${s.roleCount} dòng`, `D1 guilds.world_id: 18 dòng`, `KV srv:${s.id}:flags`, `DO BOARD ${s.worldId || '(gốc)'}/tower:forever: 12 dòng`, `DO CHAT ${s.worldId || '(gốc)'}/world:1: 200 dòng`]
        : [];
      logServer('server_check', s.id, { jobId: job.id });
      return r(start(job, checkSteps(), left, {}));
    }
    const b = body as AdminServerWipeBody & AdminServerCloseBody;
    if (b.confirm !== s.id) throw new AdminApiError(400, 'Gõ lại id máy chủ chưa đúng', path);
    if (targetOf.length) throw new AdminApiError(409, `Máy chủ ${s.id} đang là cụm đích của ${targetOf.map(x => x.id).join(', ')}`, path);
    if (seg[2] === 'close') {
      if (s.roleCount > 0) throw new AdminApiError(409, `Máy chủ ${s.id} còn ${s.roleCount} nhân vật, xóa sạch hoặc gộp đi trước`, path);
      if (sim && (sim.job.serverId === s.id || sim.job.intoId === s.id)) throw new AdminApiError(409, `Đang có việc ${sim.job.id} trên máy chủ này`, path);
      Object.assign(s, { status: 'closed', recommended: false, updatedAt: Date.now() });
      logServer('server_close', s.id, { confirm: b.confirm });
      return r(s);
    }
    if (s.status === 'merged') throw new AdminApiError(409, `Máy chủ ${s.id} đã gộp vào ${s.mergedInto}`, path);
    busy(path);
    Object.assign(s, { status: 'wiping', recommended: false, updatedAt: Date.now() });
    const job = baseJob('wipe', s.id, '', { deleteOrphanAccounts: !!b.deleteOrphanAccounts, waitMs: onlineServers.ops.waitMs }, Date.now());
    logServer('server_wipe_start', s.id, { deleteOrphanAccounts: !!b.deleteOrphanAccounts, jobId: job.id });
    return r(start(job, wipeSteps(s, !!b.deleteOrphanAccounts), [], {}));
  }

  if (seg.length === 1 && method === 'POST') {
    const b = body as AdminServerCreateBody;
    if (!/^[a-z0-9_]{1,16}$/.test(b.id)) throw new AdminApiError(400, 'id máy chủ sai', path);
    if (servers.some(s => s.id === b.id || s.worldId === b.id)) throw new AdminApiError(409, `Máy chủ ${b.id} đã có`, path);
    const now = Date.now();
    const soon = (b.openAt ?? 0) > now;
    const row: AdminServerRow = {
      id: b.id, name: b.name, worldId: b.id, status: soon ? 'soon' : 'open', capacity: b.capacity ?? onlineServers.defaultCapacity, roleCount: 0,
      openAt: b.openAt || now, recommended: !!b.recommended, perks: b.perks ?? {}, mergedInto: '', createdAt: now, updatedAt: now,
      active1d: 0, active7d: 0, payers: 0
    };
    if (row.recommended) unrecommend(row.id);
    servers.push(row);
    logServer('server_open', row.id, b);
    return r(row);
  }
  if (seg.length === 2 && (method === 'POST' || method === 'PATCH')) {
    const s = servers.find(x => x.id === seg[1]);
    if (!s) throw new AdminApiError(404, 'Không có máy chủ này', path);
    const b = body as AdminServerUpdateBody;
    const now = Date.now();
    if (b.name !== undefined) s.name = b.name;
    if (b.capacity !== undefined) s.capacity = b.capacity;
    if (b.openAt !== undefined) s.openAt = b.openAt || now;
    if (b.status) {
      s.status = b.status;
      if (b.status === 'open' && s.openAt > now && b.openAt === undefined) s.openAt = now;
    }
    if (s.openAt > now && s.status === 'open') s.status = 'soon';
    if (s.status === 'soon' && s.openAt <= now) s.status = 'open';
    if (b.recommended !== undefined) {
      s.recommended = b.recommended;
      if (b.recommended) unrecommend(s.id);
    }
    if (b.perks) s.perks = b.perks;
    s.updatedAt = now;
    logServer('server_update', s.id, b);
    return r(s);
  }
  throw new AdminApiError(404, 'Không có route này (mock)', path);
}
