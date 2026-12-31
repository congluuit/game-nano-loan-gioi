// Logic của PlayerActor tách khỏi runtime Workers để test bằng vitest thường. PlayerActor.ts chỉ cấp storage (SQLite của DO),
// giờ (Date.now) và seed (crypto.getRandomValues); mọi quyết định nằm ở đây:
//   - state luôn qua migrate khi nạp, chưa có thì freshState(now) rồi lưu;
//   - lệnh chạy apply với now, seed của server; dev_*, ctx.ad, ctx.purchase chỉ khi flags.trustClient (env TRUST_CLIENT_FLAGS);
//   - sang ngày game mà lệnh không phải daily_reset thì chạy daily_reset trước (lệnh chính bị từ chối thì bỏ cả hai);
//   - baseHash khớp state trước lệnh thì trả patch (diffState), lệch hoặc patch dài hơn state thì trả state đầy đủ;
//   - nhớ CMD_MEMORY cmdId gần nhất kèm phản hồi, gặp lại thì trả phản hồi cũ không chạy lại.
//   -: mọi phản hồi kèm serverNow; flags.strictBattle bật ctx.strictBattle (chỉ submit_battle trao thưởng trận).
//   -: ext (dữ liệu hook prepare lấy từ DO khác) vào ctx.ext; lastApplied giữ lệnh vừa chạy thành công để hook publish;
//     system(cmd) chạy lệnh hệ thống (ctx.system) do DO khác gọi, không qua cmdId.
//   - Nội dung theo KV: req.content (version nội dung client) khác activeContentVersion thì không chạy, không ghi
//     cmdId, trả code CONTENT_STALE kèm version server; client nạp bản đó rồi gửi lại cùng cmdId. Client không gửi thì không so.
// Mọi hàm đồng bộ: DO chạy từng lệnh một và không có await giữa đọc và ghi storage, nên không có hai lệnh đan xen.
import { activeContentVersion, apply, CONTENT_STALE, CONTENT_STALE_TEXT, SIM_OUTDATED, SIM_OUTDATED_TEXT, simOutdated, dayKey, diffState, freshState, makeCtx, migrate, newerSave, STATE_VERSION, stateHash } from '@nxt/core';
import type { AdPlacement, ApplyResult, Command, Ctx, CmdRequest, CmdResponse, CmdResult, PlayerState, ServerExt, StatePatch, StateResponse } from '@nxt/core';

export interface CommandFlags {
  /** Tin opts.adWatched, opts.purchased và cho lệnh dev_* (env TRUST_CLIENT_FLAGS). */
  trustClient: boolean;
  /** Bật ctx.strictBattle (env STRICT_BATTLE): lệnh nộp trận trực tiếp bị từ chối, chỉ submit_battle trao thưởng trận. */
  strictBattle?: boolean;
  /** Placement mà opts.adToken của lệnh đã được objects/ad-proof.ts xác nhận; ctx.ad đúng cho placement đó. */
  adProof?: AdPlacement | null;
}

/** Lệnh vừa chạy thành công (không tính lệnh lặp cmdId), để PlayerActor chạy hook publish. */
export interface AppliedCmd {
  cmd: Command;
  before: PlayerState;
  after: PlayerState;
  result: CmdResult;
}

/** Số cmdId gần nhất được nhớ để chống lặp. */
export const CMD_MEMORY = 200;
/** cmdId dài hơn thì từ chối (client sinh uuid hoặc tương tự). */
export const CMD_ID_MAX = 100;

/** Phản hồi đã lưu của một cmdId: không giữ state đầy đủ, chỉ patch (nếu có) và hash trước, sau lệnh. */
export interface StoredCmd {
  ok: boolean;
  /** stateHash của state server trước và sau lệnh. */
  before: string;
  after: string;
  result?: CmdResult;
  error?: string;
  patch?: StatePatch;
}

/** Chỗ lưu bền. Bản thật là SqlStore (sql-store.ts), test dùng bản trong bộ nhớ. */
export interface PlayerStore {
  loadState(): string | null;
  saveState(json: string, now: number): void;
  findCmd(cmdId: string): StoredCmd | null;
  /** Ghi phản hồi của cmdId rồi dọn để chỉ còn CMD_MEMORY bản gần nhất. */
  saveCmd(cmdId: string, rec: StoredCmd, now: number): void;
}

export class PlayerCore {
  private state: PlayerState | null = null;
  private hash = '';
  /** Lệnh thành công gần nhất của command() hoặc system(); takeApplied() lấy ra rồi xóa. */
  private applied: AppliedCmd | null = null;

  constructor(private readonly store: PlayerStore) {}

  getState(now: number): StateResponse {
    const state = this.load(now);
    return { state, hash: this.hash, serverNow: now };
  }

  /** State hiện tại (nạp nếu chưa), cho hook prepare đọc trước khi chạy lệnh. Không đổi gì. */
  peek(now: number): PlayerState {
    return this.load(now);
  }

  /** Lệnh thành công vừa chạy (một lần), null nếu lệnh lặp hay bị từ chối. */
  takeApplied(): AppliedCmd | null {
    const a = this.applied;
    this.applied = null;
    return a;
  }

  /**
   * Nội dung client khác bản server đang dùng (req.content): phản hồi CONTENT_STALE, lệnh không chạy, cmdId không
   * ghi. cmdId đã chạy rồi thì null (để command trả lại kết quả cũ). PlayerActor gọi trước hook prepare để khỏi giữ chỗ vô ích.
   */
  staleContent(req: CmdRequest, now: number): CmdResponse | null {
    const content = activeContentVersion();
    // Luật trận client khác server (SIM_VERSION): start_battle trả SIM_OUTDATED, chưa trừ vé, cmdId không ghi; client báo cập nhật.
    if (simOutdated(req?.cmd) && (typeof req?.content !== 'string' || req.content === content)) {
      this.load(now);
      if (typeof req.cmdId === 'string' && req.cmdId && this.store.findCmd(req.cmdId)) return null;
      return { ok: false, cmdId: typeof req.cmdId === 'string' ? req.cmdId : '', error: SIM_OUTDATED_TEXT, hash: this.hash, code: SIM_OUTDATED, serverNow: now };
    }
    if (typeof req?.content !== 'string' || req.content === content) return null;
    this.load(now);
    if (typeof req.cmdId === 'string' && req.cmdId && this.store.findCmd(req.cmdId)) return null;
    return { ok: false, cmdId: typeof req.cmdId === 'string' ? req.cmdId : '', error: CONTENT_STALE_TEXT, hash: this.hash, code: CONTENT_STALE, content, serverNow: now };
  }

  /** cmdId này đã chạy rồi (có phản hồi lưu). PlayerActor hỏi trước hook prepare: lệnh gửi lại trả kết quả cũ, không gọi mạng. */
  seen(req: CmdRequest, now: number): boolean {
    if (typeof req?.cmdId !== 'string' || !req.cmdId) return false;
    this.load(now);
    return !!this.store.findCmd(req.cmdId);
  }

  command(req: CmdRequest, flags: CommandFlags, now: number, seed: number, ext?: ServerExt): CmdResponse {
    this.applied = null;
    return { ...this.run(req, flags, now, seed, ext), serverNow: now };
  }

  /**
   * Lệnh hệ thống từ server (system_mail, arena_defended): ctx.system bật, không qua cmdId (lệnh tự chống lặp bằng id riêng).
   * Lỗi trả { ok: false, error } chứ không ném, để DO gọi không phải bắt lỗi.
   */
  system(
    cmd: Command,
    now: number,
    seed: number,
    ext?: ServerExt,
    /** Iap: ctx.purchase cho grant_product (objects/player-purchase.ts chỉ đúng cho gói đã thanh toán). */
    purchase?: Ctx['purchase']
  ): { ok: true; result: CmdResult } | { ok: false; error: string } {
    this.applied = null;
    const before = this.load(now);
    const ctx: Ctx = { ...makeCtx(now, seed, false, undefined, purchase), system: true, ...(ext ? { ext } : {}) };
    let res: ApplyResult;
    try {
      res = apply(before, cmd, ctx);
    } catch (e) {
      return { ok: false, error: `lỗi máy chủ: ${e instanceof Error ? e.message : String(e)}` };
    }
    if (!res.ok) return { ok: false, error: res.error };
    this.store.saveState(JSON.stringify(res.state), now);
    this.state = res.state;
    this.hash = stateHash(res.state);
    this.applied = { cmd, before, after: res.state, result: res.result };
    return { ok: true, result: res.result };
  }

  private run(req: CmdRequest, flags: CommandFlags, now: number, seed: number, ext?: ServerExt): CmdResponse {
    const cmdId = typeof req?.cmdId === 'string' ? req.cmdId : '';
    if (cmdId.length === 0 || cmdId.length > CMD_ID_MAX) return this.reject(cmdId, 'cmdId không hợp lệ', req?.baseHash, now);
    const cmd = req.cmd;
    if (!cmd || typeof cmd !== 'object' || typeof cmd.kind !== 'string') return this.reject(cmdId, 'lệnh không hợp lệ', req.baseHash, now);

    const before = this.load(now);
    const beforeHash = this.hash;
    const seen = this.store.findCmd(cmdId);
    if (seen) return this.replay(cmdId, seen, req.baseHash);
    const stale = this.staleContent(req, now);
    if (stale) return stale;

    const ctx = this.ctxFor(req, flags, now, seed, ext);
    let state = before;
    let res: ApplyResult;
    try {
      // Sang ngày game: reset trước để lệnh thấy bộ đếm ngày mới (client cũng gửi daily_reset khi mở app, đây là lưới đỡ).
      if (cmd.kind !== 'daily_reset' && state.daily.date !== dayKey(now, ctx.content.economy.daily)) {
        const reset = apply(state, { kind: 'daily_reset' }, ctx);
        if (reset.ok) state = reset.state;
      }
      res = apply(state, cmd, ctx);
    } catch (e) {
      // Lỗi trong reducer là lỗi code, không lưu cmdId để client gửi lại được sau khi sửa.
      return this.reject(cmdId, `lỗi máy chủ: ${e instanceof Error ? e.message : String(e)}`, req.baseHash, now);
    }

    if (!res.ok) {
      const rec: StoredCmd = { ok: false, before: beforeHash, after: beforeHash, error: res.error };
      this.store.saveCmd(cmdId, rec, now);
      return this.failResponse(cmdId, res.error, req.baseHash);
    }

    const after = res.state;
    const json = JSON.stringify(after);
    this.store.saveState(json, now);
    this.state = after;
    this.hash = stateHash(after);
    this.applied = { cmd, before, after, result: res.result };

    const patch = diffState(before, after);
    const rec: StoredCmd = { ok: true, before: beforeHash, after: this.hash, result: res.result };
    const out: CmdResponse = { ok: true, cmdId, result: res.result, hash: this.hash };
    if (req.baseHash !== beforeHash || JSON.stringify(patch).length >= json.length) out.state = after;
    else { out.patch = patch; rec.patch = patch; }
    this.store.saveCmd(cmdId, rec, now);
    return out;
  }

  /** Lệnh đã chạy: trả lại kết quả cũ. Patch cũ chỉ đúng khi client vẫn ở state trước lệnh và server chưa đổi từ đó. */
  private replay(cmdId: string, seen: StoredCmd, baseHash: string): CmdResponse {
    if (!seen.ok) return this.failResponse(cmdId, seen.error ?? 'lệnh bị từ chối', baseHash);
    const out: CmdResponse = { ok: true, cmdId, result: seen.result ?? { reward: [], cost: [] }, hash: this.hash };
    if (seen.patch && baseHash === seen.before && this.hash === seen.after) out.patch = seen.patch;
    else if (baseHash !== this.hash) out.state = this.state!;
    return out;
  }

  private failResponse(cmdId: string, error: string, baseHash: string | undefined): CmdResponse {
    const out: CmdResponse = { ok: false, cmdId, error, hash: this.hash };
    if (baseHash !== this.hash) out.state = this.state!;
    return out;
  }

  private reject(cmdId: string, error: string, baseHash: string | undefined, now: number): CmdResponse {
    this.load(now);
    return this.failResponse(cmdId, error, baseHash);
  }

  private ctxFor(req: CmdRequest, flags: CommandFlags, now: number, seed: number, ext?: ServerExt): Ctx {
    const trust = flags.trustClient === true;
    const proof = flags.adProof ?? null;
    const ad = trust && req.opts?.adWatched === true ? () => true : proof ? (p: AdPlacement) => p === proof : undefined;
    const purchase = trust && req.opts?.purchased === true ? () => true : undefined;
    const ctx = makeCtx(now, seed, trust, ad, purchase);
    if (flags.strictBattle === true) ctx.strictBattle = true;
    if (ext) ctx.ext = ext;
    return ctx;
  }

  /** State hiện tại (giữ trong bộ nhớ của DO tới khi bị đẩy ra). Nạp lần đầu luôn qua migrate; chưa có thì tạo mới và lưu. */
  /**
   * Thay toàn bộ state (chuyển save local qua objects/import-local.ts). Không ghi cmdId; lệnh cũ còn trong bảng lệnh vẫn
   * trả lại phản hồi cũ. Người gọi tự kiểm state hợp lệ (checkImport của @nxt/core).
   */
  replace(state: PlayerState, now: number): StateResponse {
    this.applied = null;
    this.store.saveState(JSON.stringify(state), now);
    this.state = state;
    this.hash = stateHash(state);
    return { state, hash: this.hash, serverNow: now };
  }

  private load(now: number): PlayerState {
    if (this.state) return this.state;
    const raw = this.store.loadState();
    let state: PlayerState;
    if (raw === null) {
      state = freshState(now);
      this.store.saveState(JSON.stringify(state), now);
    } else {
      // JSON hỏng thì ném lỗi chứ không để migrate trả freshState rồi ghi đè mất save của người chơi.
      const parsed = JSON.parse(raw) as unknown;
      // Save do bản code mới hơn ghi (server vừa lùi bản): không nạp, vì migrate bỏ nhánh lạ và dòng dưới ghi đè ngay. Ném lỗi để
      // người này tạm không vào được (log rõ) cho tới khi deploy lại bản mới, thay vì mất dữ liệu.
      const newer = newerSave(parsed);
      if (newer !== null) {
        const msg = `save v${newer} mới hơn code (STATE_VERSION ${STATE_VERSION}), không nạp để khỏi mất dữ liệu: deploy lại bản mới`;
        console.error(msg);
        throw new Error(msg);
      }
      state = migrate(parsed, now);
      // migrate đổi save (lên version mới) thì lưu ngay: migrate lại sau khi DO bị đẩy ra có thể cho state khác (theo now).
      const json = JSON.stringify(state);
      if (json !== raw) this.store.saveState(json, now);
    }
    this.state = state;
    this.hash = stateHash(state);
    return state;
  }
}
