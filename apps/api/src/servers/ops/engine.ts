// Khung việc nền gộp, xóa sạch, Dò rác máy chủ. ServerOpsActor (objects/ServerOpsActor.ts) giữ
// việc và gọi runner theo kind mỗi lượt alarm. Runner do task viết: wipe, check ở servers/ops/wipe.ts (api-wipe), merge ở
// servers/ops/merge.ts (api-merge).
// Luật cho runner:
//   - Mỗi lượt làm một lô có giới hạn (onlineServers.ops.roleBatch nhân vật, objectBatch DO) rồi trả; lượt sau chạy ngay (nextAt
//     thiếu) hay lúc nextAt. Không giữ gì trong biến module: tiến độ ghi vào c.job (phase, step, done, total, counts) và c.store.
//   - Mọi bước phải làm lại được (idempotent): lỗi giữa chừng thì khung thử lại cùng lượt sau retryMs, tối đa maxRetries lần liền,
//     rồi job failed (admin giao lại việc mới, runner chạy lại từ đầu phải bỏ qua phần đã xong).
//   - Bước đầu (phase 'start', khung đặt) do runner tự đặt trạng thái máy chủ, ghi KV servers (writeSnapshot ở routes/admin-servers.ts),
//     rồi trả nextAt = now + c.job.opts.waitMs để hết đệm phiên và sổ máy chủ.
//   - Kết thúc: trả finish 'done' | 'leftovers' | 'failed'. leftovers: điền c.job.leftovers.
//   - c.store là chỗ chứa riêng của việc (khóa tự có tiền tố id việc), xóa khi việc ra khỏi lịch sử. Dùng cho danh sách id nhân vật,
//     tên DO đã xóa (Dò rác cần sau khi world_objects, roles đã xóa), con trỏ lô.
import type { ServerOpJob, ServerOpKind } from '@nxt/core';
import type { Env } from '../../env';

export interface OpStore {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  /** Các khóa bắt đầu bằng prefix (không kèm tiền tố việc), theo thứ tự khóa, tối đa limit (mặc định 1000). */
  list<T>(prefix: string, limit?: number): Promise<Map<string, T>>;
}

export interface OpCtx {
  env: Env;
  /** Runner sửa trực tiếp (phase, phaseLabel, step, steps, done, total, counts, errors, leftovers); khung lưu sau mỗi lượt. */
  job: ServerOpJob;
  store: OpStore;
  now: number;
}

export interface OpStepResult {
  /** Lượt sau chạy lúc này (mili giây). Thiếu là chạy tiếp ngay. Cách now quá 5 giây thì job hiện waiting. */
  nextAt?: number;
  /** Việc kết thúc với trạng thái này. */
  finish?: 'done' | 'leftovers' | 'failed';
}

export type OpRunner = (c: OpCtx) => Promise<OpStepResult>;

/** Yêu cầu giao việc (route đã kiểm quyền, confirm, trạng thái máy chủ). */
export interface OpStart {
  kind: ServerOpKind;
  serverId: string;
  intoId?: string;
  actor: string;
  /** waitMs (số, route đã tính: production luôn onlineServers.ops.waitMs) và tùy chọn của việc. */
  opts: Record<string, boolean | number | string>;
}

export type OpStartResult = { ok: true; job: ServerOpJob } | { ok: false; status: 400 | 409; error: string };

/** Phase đầu của mọi việc. */
export const OP_START_PHASE = 'start';

/** Id việc. */
export function opJobId(kind: ServerOpKind, serverId: string, now: number): string {
  return `${kind}_${serverId}_${now.toString(36)}`;
}

/** Thêm một dòng lỗi (giữ tối đa 50 dòng cuối). */
export function pushError(job: ServerOpJob, msg: string): void {
  job.errors.push(msg.slice(0, 300));
  if (job.errors.length > 50) job.errors.splice(0, job.errors.length - 50);
}

/** Cộng counts[key]. */
export function addCount(job: ServerOpJob, key: string, n = 1): void {
  job.counts[key] = (job.counts[key] ?? 0) + n;
}
