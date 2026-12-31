// Durable Object chạy việc nền gộp, xóa sạch, Dò rác máy chủ. Một instance OPS_NAME ('main')
// cho cả hệ thống nên mỗi lúc chỉ một việc chạy (gộp và xóa không dẫm lên nhau). Khung ở đây, runner theo kind ở servers/ops/*.ts
// (luật runner đọc đầu servers/ops/engine.ts).
// Hợp đồng RPC:
//   start(req: OpStart)  -> OpStartResult   409 khi đang có việc chưa xong
//   list()               -> ServerOpsResponse việc hiện tại và lịch sử (mới trước, tối đa ops.keepJobs)
//   get(id)              -> ServerOpJob | null
// Mỗi lượt alarm gọi runner một lần; runner ném lỗi thì ghi errors, thử lại sau ops.retryMs, quá ops.maxRetries lần liền thì failed.
// Lưu storage KV: `cur` (id việc hiện tại), `job:<id>` (StoredJob), `hist` (id cũ, mới trước), `data:<id>:<khóa>` (OpStore của việc).
import { DurableObject } from 'cloudflare:workers';
import type { ServerOpJob, ServerOpKind, ServerOpsResponse } from '@nxt/core';
import { onlineServers } from '@nxt/data';
import type { Env } from '../env';
import { OP_START_PHASE, opJobId, pushError } from '../servers/ops/engine';
import type { OpCtx, OpRunner, OpStart, OpStartResult, OpStepResult, OpStore } from '../servers/ops/engine';
import { runBetaResetStep, runCheckStep, runWipeStep } from '../servers/ops/wipe';
import { runMergeStep } from '../servers/ops/merge';

/** Tên instance duy nhất. */
export const OPS_NAME = 'main';

const RUNNERS: Record<ServerOpKind, OpRunner> = { wipe: runWipeStep, check: runCheckStep, merge: runMergeStep, beta_reset: runBetaResetStep };

interface StoredJob {
  job: ServerOpJob;
  /** Số lần lỗi liền. */
  retries: number;
}

const WAITING_GAP_MS = 5_000;

export class ServerOpsActor extends DurableObject<Env> {
  /** Giờ; test ghi đè. */
  protected now(): number {
    return Date.now();
  }

  async start(req: OpStart): Promise<OpStartResult> {
    const curId = await this.ctx.storage.get<string>('cur');
    if (curId) {
      const cur = await this.ctx.storage.get<StoredJob>(`job:${curId}`);
      if (cur) return { ok: false, status: 409, error: `Đang chạy việc ${cur.job.kind} máy chủ ${cur.job.serverId} (${cur.job.id}), chờ xong rồi giao việc mới` };
    }
    if (!RUNNERS[req.kind]) return { ok: false, status: 400, error: `Không có việc ${String(req.kind)}` };
    const now = this.now();
    const job: ServerOpJob = {
      id: opJobId(req.kind, req.serverId, now),
      kind: req.kind,
      serverId: req.serverId,
      intoId: req.intoId ?? '',
      state: 'running',
      phase: OP_START_PHASE,
      phaseLabel: 'Bắt đầu',
      step: 0,
      steps: 0,
      done: 0,
      total: 0,
      counts: {},
      opts: { ...req.opts },
      errors: [],
      leftovers: [],
      actor: req.actor,
      startedAt: now,
      updatedAt: now,
      runAt: now,
      finishedAt: 0
    };
    await this.ctx.storage.put({ cur: job.id, [`job:${job.id}`]: { job, retries: 0 } satisfies StoredJob });
    await this.ctx.storage.setAlarm(now);
    return { ok: true, job };
  }

  async list(): Promise<ServerOpsResponse> {
    const curId = await this.ctx.storage.get<string>('cur');
    const current = curId ? (await this.ctx.storage.get<StoredJob>(`job:${curId}`))?.job ?? null : null;
    const hist = (await this.ctx.storage.get<string[]>('hist')) ?? [];
    const got = hist.length ? await this.ctx.storage.get<StoredJob>(hist.map(id => `job:${id}`)) : new Map<string, StoredJob>();
    const recent = hist.map(id => got.get(`job:${id}`)?.job).filter((j): j is ServerOpJob => !!j);
    return { current, recent };
  }

  async get(id: string): Promise<ServerOpJob | null> {
    return (await this.ctx.storage.get<StoredJob>(`job:${id}`))?.job ?? null;
  }

  override async alarm(): Promise<void> {
    const curId = await this.ctx.storage.get<string>('cur');
    if (!curId) return;
    const stored = await this.ctx.storage.get<StoredJob>(`job:${curId}`);
    if (!stored) {
      await this.ctx.storage.delete('cur');
      return;
    }
    const { job } = stored;
    const now = this.now();
    if (job.runAt > now + 1000) {
      await this.ctx.storage.setAlarm(job.runAt);
      return;
    }
    const c: OpCtx = { env: this.env, job, store: this.storeFor(job.id), now };
    let res: OpStepResult;
    let retries = stored.retries;
    try {
      res = await RUNNERS[job.kind](c);
      retries = 0;
    } catch (e) {
      retries++;
      const msg = e instanceof Error ? e.message : String(e);
      pushError(job, `${job.phase}: ${msg}${retries > onlineServers.ops.maxRetries ? '' : ` (thử lại lần ${retries})`}`);
      res = retries > onlineServers.ops.maxRetries ? { finish: 'failed' } : { nextAt: now + onlineServers.ops.retryMs };
    }
    const at = this.now();
    job.updatedAt = at;
    if (res.finish) {
      job.state = res.finish;
      job.finishedAt = at;
      job.runAt = 0;
      await this.ctx.storage.put(`job:${job.id}`, { job, retries } satisfies StoredJob);
      await this.retire(job.id);
      return;
    }
    const next = Math.max(at, res.nextAt ?? at);
    job.runAt = next;
    job.state = next - at > WAITING_GAP_MS ? 'waiting' : 'running';
    await this.ctx.storage.put(`job:${job.id}`, { job, retries } satisfies StoredJob);
    await this.ctx.storage.setAlarm(next);
  }

  /** Việc xong: bỏ khỏi cur, đưa vào lịch sử, xóa việc cũ quá keepJobs cùng dữ liệu riêng của nó. */
  private async retire(id: string): Promise<void> {
    const hist = [id, ...((await this.ctx.storage.get<string[]>('hist')) ?? []).filter(x => x !== id)];
    const keep = hist.slice(0, Math.max(1, onlineServers.ops.keepJobs));
    const drop = hist.slice(keep.length);
    await this.ctx.storage.put('hist', keep);
    await this.ctx.storage.delete('cur');
    for (const old of drop) {
      await this.ctx.storage.delete(`job:${old}`);
      await this.clearData(old);
    }
  }

  private async clearData(id: string): Promise<void> {
    const prefix = `data:${id}:`;
    for (;;) {
      const keys = [...(await this.ctx.storage.list({ prefix, limit: 128 })).keys()];
      if (!keys.length) return;
      await this.ctx.storage.delete(keys);
    }
  }

  private storeFor(id: string): OpStore {
    const storage = this.ctx.storage;
    const p = `data:${id}:`;
    return {
      get: <T>(key: string) => storage.get<T>(p + key),
      put: async (key, value) => { await storage.put(p + key, value); },
      delete: async key => { await storage.delete(p + key); },
      list: async <T>(prefix: string, limit = 1000) => {
        const raw = await storage.list<T>({ prefix: p + prefix, limit });
        const out = new Map<string, T>();
        for (const [k, v] of raw) out.set(k.slice(p.length), v);
        return out;
      }
    };
  }
}
