// Đồng bộ lệnh với server. store.dispatch chạy apply cục bộ (hiện ngay) rồi gọi enqueue; hàng đợi gửi lần lượt.
// Mô hình: confirmed là state server đã xác nhận (kèm hash). State người chơi thấy = confirmed + chạy lại các lệnh còn chờ
// (mỗi lệnh giữ now và seed lúc bấm nên chạy lại ra đúng kết quả cục bộ). Gửi lệnh đầu hàng với baseHash = hash(confirmed);
// server trả patch (vá confirmed thành state server sau lệnh) hoặc state đầy đủ. Vá xong so hash, lệch thì lấy /v1/state.
// Kết quả server khác bản lạc quan (giờ, rng của server, lệnh bị từ chối) thì chạy lại các lệnh chờ trên confirmed mới rồi
// thay state store: lệch giữa chừng chỉ làm các lệnh sau được tính lại, không phải gửi lại cả chuỗi.
// Hàng đợi lưu localStorage, mất mạng hay lỗi server thì giữ và thử lại theo backoff (1 giây nhân đôi, trần 30 giây), có mạng
// lại (sự kiện online) thì gửi ngay. Lúc mở app: đăng nhập khách, lấy state server làm nguồn thật, chạy lại hàng đợi cũ lên trên.
// Lệnh SERVER_RESOLVED (@nxt/core authority.ts) đi qua request: không chạy cục bộ, xếp cùng hàng đợi để giữ thứ tự,
// không lưu localStorage, có người chờ kết quả server. Lỗi mạng thử lại vài lần rồi trả lỗi; gọi lại cùng lệnh trong 10 phút
// dùng lại cmdId cũ (server đã chạy thì trả kết quả cũ, không quay lần hai). Giờ server: mọi phản hồi có serverNow, serverOffset
// cập nhật theo đó để store.gameNow chạy theo giờ server.
// Nội dung theo KV: lệnh gửi kèm version nội dung đang dùng (deps.activeContent). Server trả content_stale thì
// lệnh giữ nguyên trong hàng đợi, Syncer dừng gửi và báo deps.onContentStale (net/content.ts nạp bản của server, NetStatus báo
// người chơi tải lại); tải lại xong lệnh gửi lại cùng cmdId với version mới.
// Nộp trận bền: submit_battle là lệnh chờ server nhưng vé đã trừ lúc start_battle, nên lệnh nộp ghi localStorage
// (SUBMIT_KEY theo nhân vật) trước lần gửi đầu, chỉ xóa khi server trả lời dứt khoát (nhận hay từ chối), lỗi mạng thì giữ. Mỗi lần
// kết nối xong (và lúc có mạng lại) gửi lại các lệnh còn ghi với đúng cmdId cũ (server chống lặp theo cmdId nên trả kết quả đã
// lưu) và báo app qua onSubmitResult. Bản ghi quá thời hạn phiên trận (onlineBattle.sessionMs) thì bỏ.
import { activeContentVersion, apply, applyPatch, CONTENT_STALE, CONTENT_STALE_TEXT, makeCtx, stableStringify, stateHash, withSimVersion } from '@nxt/core';
import type { ApplyResult, CmdResponse, Command, Ctx, PlayerState } from '@nxt/core';
import { onlineBattle } from '@nxt/data';
import { api, apiEnabled, ApiError, guestLogin, isRoleError, retryable } from './api';
import type { ApiClient, Session } from './api';
import { clientServerExt, roleScopedKey } from './role';
import { bootContent, contentStale } from './content';

/** offline: không có API_URL; connecting: đang đăng nhập hoặc tải state; online: hàng đợi rỗng; syncing: đang gửi;
 *  pending: có lệnh chờ vì mất mạng; error: server từ chối hoặc lỗi lạ (đã lấy lại state);
 *  expired: phiên của tài khoản đã liên kết hết hạn, dừng hẳn (không thử lại) tới khi người chơi đăng nhập lại. */
export type NetStatus = 'offline' | 'connecting' | 'online' | 'syncing' | 'pending' | 'error' | 'expired';

export interface SyncHooks {
  /** State hiện tại của store (sau optimistic apply). */
  getState: () => PlayerState;
  /** Thay state bằng bản server (khi lệch hash hoặc lúc đăng nhập). */
  replaceState: (state: PlayerState) => void;
}

/** Cờ giả lập quảng cáo, thanh toán của store.dispatch. */
/** adToken (ads): bằng chứng server cấp sau khi xem xong quảng cáo; cục bộ coi như adWatched, server tự kiểm. */
export interface CmdOpts { adWatched?: boolean; purchased?: boolean; adToken?: string }

function keepOpts(o: CmdOpts | undefined): CmdOpts | undefined {
  return o && (o.adWatched || o.purchased || o.adToken) ? { ...o } : undefined;
}

/** Một lệnh đã chạy cục bộ, chờ server xác nhận. now, seed là ctx lúc bấm để chạy lại ra cùng kết quả. */
export interface PendingCmd { cmdId: string; cmd: Command; now: number; seed: number; opts?: CmdOpts }

interface QueueItem extends PendingCmd {
  /** State lạc quan ngay sau lệnh này (chỉ trong bộ nhớ, không lưu). */
  after?: PlayerState;
  /** Lệnh chờ server (request): không chạy cục bộ, không lưu. */
  wait?: Waiter;
}

interface Waiter {
  resolve: (r: ApplyResult) => void;
  /** JSON ổn định của { cmd, opts }, khóa để dùng lại cmdId khi gọi lại. */
  key: string;
  tries: number;
  timer: unknown;
  /** Đã trả kết quả cho người chờ (hết giờ chờ trong lúc lệnh còn đang gửi thì lệnh vẫn chạy nốt). */
  settled: boolean;
}

/** Câu báo lỗi cho người chơi của lệnh chờ server. */
export const NEED_NET = 'Việc này cần kết nối mạng. Kiểm tra mạng rồi thử lại nhé.';
export const NET_FAIL = 'Không kết nối được máy chủ. Thử lại sau ít giây nhé.';

/** Lỗi do mạng (gọi lại được), khác với lệnh bị server từ chối. */
export function isNetError(r: ApplyResult): boolean {
  return !r.ok && (r.error === NEED_NET || r.error === NET_FAIL);
}

export const QUEUE_KEY = 'nxt-net-queue';
/** Phiên { token, expiresAt, playerId } theo đặc tả auth (apps/api/src/auth/index.ts). */
export const SESSION_KEY = 'nxt-session';
/**
 * '1' khi tài khoản đang chơi đã liên kết Google, Apple hay Zalo (net/account.ts đặt bằng markLinked). Phiên hết hạn
 * thì không tự đăng nhập khách (sẽ ra một tài khoản khách khác, trông như mất tiến độ): báo lỗi và chờ người chơi đăng nhập lại.
 */
export const LINKED_KEY = 'nxt-linked';
export const LINKED_EXPIRED = 'Phiên đăng nhập đã hết hạn. Vào Cài đặt, Tài khoản để đăng nhập lại bằng tài khoản đã liên kết.';
export const CONTENT_KEY = 'nxt-content-version';
/** Lệnh nộp trận chưa có câu trả lời dứt khoát của server (danh sách PendingSubmit), khóa theo nhân vật như hàng đợi. */
export const SUBMIT_KEY = 'nxt-pending-submit';

/** Một lệnh nộp trận đang chờ: cmdId giữ nguyên khi gửi lại, battleId là phiên trận, createdAt là giờ máy lúc ghi. */
export interface PendingSubmit { cmdId: string; cmd: Command; battleId: string; createdAt: number }

/** Kết quả nộp trận là câu trả lời dứt khoát của server (nhận hay từ chối), không phải lỗi mạng, phiên hết hạn hay nội dung cũ. */
export function submitSettled(r: ApplyResult): boolean {
  return r.ok || !(isNetError(r) || r.error === LINKED_EXPIRED || r.error === CONTENT_STALE_TEXT);
}

/** Lỗi phiên hết hạn của tài khoản đã liên kết (login ném): thử lại không ích gì, phải chờ người chơi đăng nhập. */
export function isLinkedExpired(e: unknown): boolean {
  return e instanceof ApiError && e.status === 401 && e.message === LINKED_EXPIRED;
}
/** Còn ít hơn chừng này thì làm mới phiên lúc mở app. */
const REFRESH_BEFORE = 7 * 24 * 3600 * 1000;
const BACKOFF_MIN = 1000;
const BACKOFF_MAX = 30000;
/** Báo lỗi giữ trên màn chừng này rồi về bình thường (state đã lấy lại từ server). */
const ERROR_SHOW_MS = 4000;
const CONTENT_EVERY_MS = 30 * 60 * 1000;
/** Lệnh chờ server: số lần gửi lỗi mạng trước khi báo lỗi, thời gian chờ tối đa (cả lúc xếp sau lệnh khác). */
const SERVER_TRIES = 3;
const SERVER_WAIT_MS = 20000;
/** Gọi lại cùng lệnh trong khoảng này thì dùng lại cmdId của lần lỗi mạng trước. */
const RETRY_ID_MS = 10 * 60 * 1000;

/** ctx của một lệnh, dùng chung cho store.dispatch và lúc chạy lại để hai lần ra cùng kết quả. */
export function cmdCtx(e: Pick<PendingCmd, 'now' | 'seed' | 'opts'>, dev: boolean): Ctx {
  const ad = e.opts?.adWatched || e.opts?.adToken ? () => true : undefined;
  const purchase = e.opts?.purchased ? () => true : undefined;
  const ctx = makeCtx(e.now, e.seed, dev, ad, purchase);
  // Máy chủ của nhân vật đang chơi (UR mở theo tuổi máy chủ), để chạy trước ở máy ra đúng như server. Offline không có.
  const ext = clientServerExt();
  return ext ? { ...ctx, ext } : ctx;
}

export function runCmd(state: PlayerState, e: PendingCmd, dev: boolean): ApplyResult {
  return apply(state, e.cmd, cmdCtx(e, dev));
}

function newCmdId(random: () => number): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  let s = '';
  for (let i = 0; i < 4; i++) s += Math.floor(random() * 0x100000000).toString(16).padStart(8, '0');
  return s;
}

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function parseQueue(raw: string | null): QueueItem[] {
  if (!raw) return [];
  try {
    const arr: unknown = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter((e): e is PendingCmd =>
      isObj(e) && typeof e.cmdId === 'string' && isObj(e.cmd) && typeof e.cmd.kind === 'string'
      && typeof e.now === 'number' && typeof e.seed === 'number' && (e.opts === undefined || isObj(e.opts)));
  } catch {
    return [];
  }
}

function parseSubmits(raw: string | null): PendingSubmit[] {
  if (!raw) return [];
  try {
    const arr: unknown = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter((e): e is PendingSubmit =>
      isObj(e) && typeof e.cmdId === 'string' && isObj(e.cmd) && typeof e.cmd.kind === 'string'
      && typeof e.battleId === 'string' && typeof e.createdAt === 'number');
  } catch {
    return [];
  }
}

function parseSession(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const s: unknown = JSON.parse(raw);
    if (isObj(s) && typeof s.token === 'string' && s.token && typeof s.expiresAt === 'number' && typeof s.playerId === 'string') {
      return { token: s.token, expiresAt: s.expiresAt, playerId: s.playerId };
    }
  } catch { /* hỏng: đăng nhập lại */ }
  return null;
}

export interface SyncDeps {
  api: ApiClient;
  storage: Storage | null;
  /** Đăng nhập khách (ký deviceId). */
  login: () => Promise<Session>;
  /** Bản dev: chạy lại lệnh dev_* (ctx.dev) và gửi lệnh dev_* lên server. */
  dev: boolean;
  onStatus: (s: NetStatus) => void;
  onContent?: (version: string | null) => void;
  /**
   * Version nội dung đóng gói trong bản build đang chạy (__CONTENT_VERSION__). Có thì so với version máy chủ: khớp là đã mới,
   * khác là code cũ. Không có thì so với version đã ghi nhớ ở máy như trước.
   */
  bundledContent?: string;
  /**
   * Version nội dung đang dùng (activeContentVersion, net/content.ts chọn lúc mở game). Có thì gửi kèm mỗi lệnh và thay
   * bundledContent khi so với version máy chủ.
   */
  activeContent?: () => string;
  /** Server trả content_stale kèm version nội dung của server. */
  onContentStale?: (serverVersion: string) => void;
  wallNow?: () => number;
  random?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
  /** Trình duyệt báo đang mất mạng. */
  offline?: () => boolean;
  /** Khóa localStorage của hàng đợi theo nhân vật đang chọn (role.ts roleScopedKey). Mặc định QUEUE_KEY. */
  queueKey?: () => string;
  /** Khóa localStorage của lệnh nộp trận đang chờ, theo nhân vật như queueKey. Mặc định SUBMIT_KEY. */
  submitKey?: () => string;
  /** Thời hạn giữ lệnh nộp trận (ms). Mặc định thời hạn phiên trận của server (onlineBattle.sessionMs). */
  submitTtl?: number;
  /** Lệnh nộp trận ghi từ trước được gửi lại lúc kết nối và có câu trả lời dứt khoát (state store đã theo server). */
  onSubmitResult?: (p: PendingSubmit, r: ApplyResult) => void;
}

export class Syncer {
  queue: QueueItem[];
  /** State server đã xác nhận; null khi chưa tải được lần nào trong phiên này. */
  confirmed: PlayerState | null = null;
  confirmedHash = '';
  session: Session | null = null;
  /** Đã có confirmed và được gửi lệnh. */
  ready = false;
  status: NetStatus = 'connecting';
  /** Giờ server trừ giờ máy, đo ở mỗi phản hồi có serverNow (lấy giữa lúc gửi và lúc nhận). */
  serverOffset = 0;
  contentUpdate: string | null = null;
  /** Version nội dung server báo khi trả content_stale (null là chưa gặp). Đã gặp thì không gửi lệnh nữa tới khi tải lại. */
  staleContent: string | null = null;

  private hooks: SyncHooks | null = null;
  private pumping = false;
  /** Lệnh đang gửi (đã ra mạng, chưa xong). */
  private inFlight: QueueItem | null = null;
  /** cmdId của lệnh chờ server lỗi mạng gần đây, theo khóa JSON của lệnh. */
  private retryIds = new Map<string, { cmdId: string; at: number }>();
  private timer: unknown = null;
  private retryFn: (() => void) | null = null;
  private attempt = 0;
  private errorTimer: unknown = null;
  private readonly wallNow: () => number;
  private readonly random: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (t: unknown) => void;
  /** Khóa hàng đợi đã nạp vào queue (đổi nhân vật trước start thì nạp lại theo khóa mới). */
  private loadedKey: string;
  /** cmdId của lệnh nộp trận đang gửi (màn trận hay lần gửi lại lúc kết nối), để không gửi chồng. */
  private submitting = new Set<string>();

  constructor(private readonly deps: SyncDeps) {
    this.wallNow = deps.wallNow ?? (() => Date.now());
    this.random = deps.random ?? Math.random;
    this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = deps.clearTimer ?? (t => clearTimeout(t as ReturnType<typeof setTimeout>));
    this.loadedKey = this.queueKey();
    this.queue = parseQueue(this.read(this.loadedKey));
  }

  /** Khóa hàng đợi hiện tại (theo nhân vật đang chọn). */
  queueKey(): string {
    return this.deps.queueKey?.() ?? QUEUE_KEY;
  }

  /**
   * Đăng nhập, lấy state server, chạy lại hàng đợi cũ rồi gửi. Lỗi thì tự thử lại theo backoff. Syncer có thể đã dựng
   * trước khi chọn nhân vật (currentSession lúc đăng nhập, màn Chọn máy chủ): khóa hàng đợi đổi thì nạp lại hàng đợi của nhân vật.
   * Gọi lại sau khi server từ chối nhân vật (bảo trì xong) thì kết nối lại.
   */
  start(hooks: SyncHooks): Promise<void> {
    this.hooks = hooks;
    const key = this.queueKey();
    if (key !== this.loadedKey) {
      this.loadedKey = key;
      this.queue = [...this.queue.filter(e => e.wait), ...parseQueue(this.read(key))];
    }
    if (this.timer !== null) { this.clearTimer(this.timer); this.timer = null; this.retryFn = null; }
    return this.connect();
  }

  /** Lệnh vừa chạy cục bộ thành công; after là state store sau lệnh. */
  enqueue(cmd: Command, ctx: { now: number; seed: number; opts?: CmdOpts }, after: PlayerState): void {
    if (cmd.kind.startsWith('dev_') && !this.deps.dev) return;
    const opts = keepOpts(ctx.opts);
    this.queue.push({ cmdId: newCmdId(this.random), cmd, now: ctx.now, seed: ctx.seed, ...(opts ? { opts } : {}), after });
    this.save();
    void this.pump();
  }

  /**
   * Lệnh SERVER_RESOLVED: xếp sau các lệnh đang chờ, gửi, đợi server rồi trả kết quả của server (state store đã thay theo
   * state server). Mất mạng sẵn thì trả lỗi ngay; lỗi mạng giữa chừng thử lại SERVER_TRIES lần, quá SERVER_WAIT_MS thì trả lỗi.
   */
  request(cmd: Command, opts?: CmdOpts, fixedId?: string): Promise<ApplyResult> {
    if (this.staleContent !== null) return Promise.resolve({ ok: false, error: CONTENT_STALE_TEXT });
    if (this.status === 'expired') return Promise.resolve({ ok: false, error: LINKED_EXPIRED });
    if (this.deps.offline?.() || (this.timer !== null && this.status === 'pending')) return Promise.resolve({ ok: false, error: NEED_NET });
    const o = keepOpts(opts);
    const key = stableStringify({ cmd, opts: o ?? null });
    const now = this.wallNow();
    for (const [k, v] of this.retryIds) if (now - v.at > RETRY_ID_MS) this.retryIds.delete(k);
    const cmdId = fixedId ?? this.retryIds.get(key)?.cmdId ?? newCmdId(this.random);
    return new Promise(resolve => {
      const wait: Waiter = { resolve, key, tries: 0, timer: null, settled: false };
      const item: QueueItem = { cmdId, cmd, now: now + this.serverOffset, seed: 0, ...(o ? { opts: o } : {}), wait };
      wait.timer = this.setTimer(() => this.expire(item), SERVER_WAIT_MS);
      this.queue.push(item);
      void this.pump();
    });
  }

  /**
   * Nộp trận bền: ghi lệnh vào localStorage trước khi gửi (cùng battleId đã ghi thì dùng lại cmdId cũ, như bấm Gửi lại), gửi như
   * request, có câu trả lời dứt khoát thì xóa bản ghi. Lỗi mạng giữ bản ghi để lần kết nối sau gửi lại.
   */
  submit(cmd: Command): Promise<ApplyResult> {
    const battleId = 'battleId' in cmd && typeof cmd.battleId === 'string' ? cmd.battleId : '';
    const list = this.pendingSubmits();
    let p = battleId ? list.find(e => e.battleId === battleId) : undefined;
    if (!p) {
      p = { cmdId: newCmdId(this.random), cmd, battleId, createdAt: this.wallNow() };
      this.saveSubmits([...list, p]);
    }
    return this.sendSubmit(p);
  }

  /** Các lệnh nộp trận còn ghi (bỏ bản quá hạn khỏi bộ nhớ máy). */
  pendingSubmits(): PendingSubmit[] {
    const all = parseSubmits(this.read(this.submitKey()));
    const ttl = this.deps.submitTtl ?? onlineBattle.sessionMs;
    const now = this.wallNow();
    const keep = all.filter(e => now - e.createdAt <= ttl);
    if (keep.length !== all.length) this.saveSubmits(keep);
    return keep;
  }

  private submitKey(): string {
    return this.deps.submitKey?.() ?? SUBMIT_KEY;
  }

  private saveSubmits(list: PendingSubmit[]): void {
    if (list.length === 0) this.remove(this.submitKey());
    else this.write(this.submitKey(), JSON.stringify(list));
  }

  private async sendSubmit(p: PendingSubmit): Promise<ApplyResult> {
    this.submitting.add(p.cmdId);
    try {
      const r = await this.request(p.cmd, undefined, p.cmdId);
      if (submitSettled(r)) this.saveSubmits(this.pendingSubmits().filter(e => e.cmdId !== p.cmdId));
      return r;
    } finally {
      this.submitting.delete(p.cmdId);
    }
  }

  /** Gửi lại các lệnh nộp trận còn ghi (trừ lệnh đang gửi dở), cùng cmdId; có câu trả lời dứt khoát thì báo app. */
  private resendSubmits(): void {
    if (!this.ready) return;
    for (const p of this.pendingSubmits()) {
      if (this.submitting.has(p.cmdId)) continue;
      void this.sendSubmit(p).then(r => { if (submitSettled(r)) this.deps.onSubmitResult?.(p, r); });
    }
  }

  /** Giờ máy đã chỉnh theo server (ms epoch). */
  syncedNow(): number {
    return this.wallNow() + this.serverOffset;
  }

  /** Có mạng lại: bỏ chờ backoff, thử ngay. */
  /** Kéo state server ngay (việc của bang đổi state qua lệnh hệ thống ở server), rồi chạy lại các lệnh còn chờ. */
  async refresh(): Promise<void> {
    if (!this.ready) return;
    const sent = this.wallNow();
    const st = await this.withAuth(s => this.deps.api.fetchState(s));
    this.clock(st.serverNow, sent);
    this.confirmed = st.state;
    this.confirmedHash = st.hash || stateHash(st.state);
    this.rebase();
  }

  wake(): void {
    if (this.status === 'expired') { this.resume(); return; }
    if (this.timer !== null) {
      this.clearTimer(this.timer);
      this.timer = null;
      const fn = this.retryFn;
      this.retryFn = null;
      fn?.();
    }
    // Có mạng lại giữa phiên: lệnh nộp trận lỡ lúc mất mạng gửi lại luôn, không chờ lần mở app sau.
    this.resendSubmits();
  }

  /**
   * Người chơi vừa đăng nhập lại (net/account.ts ghi phiên mới) hoặc có mạng lại: đang dừng vì phiên hết hạn thì kết nối lại,
   * hàng đợi giữ nguyên nên gửi tiếp. Trạng thái khác thì không làm gì.
   */
  resume(): void {
    if (this.status !== 'expired' || !this.hooks) return;
    void this.connect();
  }

  /** Mất mạng: báo chờ nếu còn việc. */
  wentOffline(): void {
    if (!this.ready || this.queue.length > 0 || this.pumping) this.set('pending');
  }

  /** Hỏi version nội dung, khác bản đã thấy thì báo (lần đầu chỉ ghi nhớ). */
  async checkContent(): Promise<void> {
    let info;
    try { info = await this.deps.api.fetchContentVersion(this.read(CONTENT_KEY) ?? ''); } catch { return; }
    if (!info.version) return;
    const have = this.read(CONTENT_KEY);
    const bundled = this.deps.activeContent?.() ?? this.deps.bundledContent;
    if (bundled) {
      // Bản build đã chứa đúng nội dung máy chủ: không có gì để tải.
      if (info.version === bundled) {
        if (have !== bundled) this.write(CONTENT_KEY, bundled);
        return;
      }
      // Đã nhận version này rồi mà code vẫn cũ (tải lại không đổi được, ví dụ bản native): không báo lại.
      if (info.version === have) return;
    } else {
      if (!have) { this.write(CONTENT_KEY, info.version); return; }
      if (info.version === have) return;
    }
    if (this.contentUpdate !== info.version) {
      this.contentUpdate = info.version;
      this.deps.onContent?.(info.version);
    }
  }

  /** Người chơi nhận bản nội dung mới (trước khi tải lại trang). */
  acceptContent(): void {
    if (this.contentUpdate) this.write(CONTENT_KEY, this.contentUpdate);
    this.contentUpdate = null;
    this.deps.onContent?.(null);
  }

  // Kết nối

  private async connect(): Promise<void> {
    this.ready = false;
    this.set('connecting');
    try {
      await this.ensureSession();
      const sent = this.wallNow();
      const st = await this.withAuth(s => this.deps.api.fetchState(s));
      this.clock(st.serverNow, sent);
      this.confirmed = st.state;
      this.confirmedHash = st.hash || stateHash(st.state);
      this.attempt = 0;
      this.ready = true;
      this.rebase();
    } catch (e) {
      this.fail(e, () => void this.connect());
      return;
    }
    void this.checkContent();
    await this.pump();
    this.resendSubmits();
  }

  async ensureSession(): Promise<Session> {
    const now = this.wallNow();
    if (this.session && this.session.expiresAt > now + 60000) return this.session;
    const stored = parseSession(this.read(SESSION_KEY));
    if (stored && stored.expiresAt > now + 60000) {
      this.session = stored;
      if (stored.expiresAt - now < REFRESH_BEFORE) {
        try { this.keepSession(await this.deps.api.refreshSession(stored)); } catch { /* phiên cũ vẫn còn hạn */ }
      }
      return this.session;
    }
    return this.login();
  }

  private async login(): Promise<Session> {
    this.session = null;
    this.remove(SESSION_KEY);
    if (this.read(LINKED_KEY) === '1') throw new ApiError(401, LINKED_EXPIRED);
    const s = await this.deps.login();
    if (!s || typeof s.token !== 'string' || !s.token) throw new ApiError(502, 'Server trả phiên sai');
    this.keepSession(s);
    return s;
  }

  private keepSession(s: Session): void {
    this.session = s;
    this.write(SESSION_KEY, JSON.stringify({ token: s.token, expiresAt: s.expiresAt, playerId: s.playerId }));
  }

  /** Gọi fn với phiên hiện tại; 401 thì đăng nhập lại một lần. */
  private async withAuth<T>(fn: (s: Session) => Promise<T>): Promise<T> {
    const s = this.session ?? (await this.ensureSession());
    try {
      return await fn(s);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401) throw e;
      return fn(await this.login());
    }
  }

  /** Cập nhật độ lệch giờ server theo serverNow của phản hồi; sent là giờ máy lúc gửi (lấy điểm giữa để trừ trễ mạng). */
  private clock(serverNow: number | undefined, sent: number): void {
    if (typeof serverNow !== 'number' || !Number.isFinite(serverNow)) return;
    this.serverOffset = Math.round(serverNow - (sent + this.wallNow()) / 2);
  }

  // Hàng đợi

  private async pump(): Promise<void> {
    if (this.pumping || !this.ready || this.timer !== null) return;
    this.pumping = true;
    try {
      while (this.ready && this.queue.length > 0) {
        const e = this.queue[0]!;
        const base = this.confirmed!;
        const baseHash = this.confirmedHash;
        this.set('syncing');
        this.inFlight = e;
        let res: CmdResponse;
        let next: { state: PlayerState; hash: string };
        try {
          try {
            const sent = this.wallNow();
            const content = this.deps.activeContent?.();
            res = await this.withAuth(s => this.deps.api.sendCmd(s, {
              // start_battle kèm SIM_VERSION: luật trận khác server thì server từ chối trước khi trừ vé (SIM_OUTDATED).
              cmdId: e.cmdId, cmd: withSimVersion(e.cmd), baseHash, ...(e.opts ? { opts: e.opts } : {}), ...(content ? { content } : {})
            }));
            this.clock(res.serverNow, sent);
          } catch (err) {
            if (retryable(err) || isRoleError(err) || isLinkedExpired(err)) { this.sendFailed(e, err); return; }
            // Server không nhận thân lệnh (400, 413): coi như bị từ chối.
            res = { ok: false, cmdId: e.cmdId, error: err instanceof Error ? err.message : 'Lệnh bị từ chối', hash: '' };
          }
          if (!res.ok && res.code === CONTENT_STALE) { this.contentStale(e, res.content ?? ''); return; }
          try {
            next = await this.serverAfter(res, base, baseHash);
          } catch (err) {
            // Chưa lấy được state server: giữ lệnh ở đầu hàng, gửi lại cùng cmdId (server trả lại kết quả cũ).
            this.sendFailed(e, err);
            return;
          }
        } finally {
          this.inFlight = null;
        }
        if (this.queue[0] !== e) continue; // hàng đợi bị thay trong lúc chờ (đăng nhập lại)
        this.queue.shift();
        this.save();
        this.confirmed = next.state;
        this.confirmedHash = next.hash;
        this.attempt = 0;
        const matched = res.ok && e.after !== undefined && stateHash(e.after) === next.hash;
        if (!matched) this.rebase();
        if (e.wait) {
          // Lệnh chờ server: màn hình tự báo lỗi, không nháy NetStatus.
          const late = e.wait.settled;
          this.settle(e, res.ok ? { ok: true, state: this.hooks?.getState() ?? next.state, result: res.result } : { ok: false, error: res.error });
          if (late) this.retryIds.set(e.wait.key, { cmdId: e.cmdId, at: this.wallNow() });
          else this.retryIds.delete(e.wait.key);
        } else if (!res.ok) {
          if (this.deps.dev) console.warn(`[net] server từ chối ${e.cmd.kind}: ${res.error}`);
          this.flashError();
        }
      }
    } finally {
      this.pumping = false;
    }
    if (this.ready && this.queue.length === 0 && this.timer === null && this.errorTimer === null) this.set('online');
  }

  /** State server sau lệnh: từ state đầy đủ, hoặc vá base rồi so hash; lệch thì lấy /v1/state. */
  private async serverAfter(res: CmdResponse, base: PlayerState, baseHash: string): Promise<{ state: PlayerState; hash: string }> {
    if (res.state) return { state: res.state, hash: stateHash(res.state) };
    if (res.ok) {
      const cand = res.patch && res.patch.length > 0 ? applyPatch(base, res.patch) : base;
      const h = cand === base ? baseHash : stateHash(cand);
      if (h === res.hash) return { state: cand, hash: h };
    } else if (res.hash && res.hash === baseHash) {
      return { state: base, hash: baseHash };
    }
    const st = await this.withAuth(s => this.deps.api.fetchState(s));
    return { state: st.state, hash: st.hash || stateHash(st.state) };
  }

  /** Gửi lỗi (mạng, server tạm lỗi): thử lại theo backoff. Lệnh chờ server hết lượt thử thì bỏ khỏi hàng và báo lỗi. */
  private sendFailed(e: QueueItem, err: unknown): void {
    const w = e.wait;
    if (w && isLinkedExpired(err)) {
      // Phiên hết hạn: báo ngay cho người chờ, không đợi hết lượt thử (sẽ không thử lại tới khi đăng nhập).
      this.retryIds.set(w.key, { cmdId: e.cmdId, at: this.wallNow() });
      this.drop(e);
      this.settle(e, { ok: false, error: LINKED_EXPIRED });
    } else if (w) {
      w.tries++;
      const offline = this.deps.offline?.() ?? false;
      if (w.settled || offline || w.tries >= SERVER_TRIES) {
        // Không rõ server đã chạy chưa: nhớ cmdId để gọi lại cùng lệnh thì nhận kết quả cũ thay vì chạy lần hai.
        this.retryIds.set(w.key, { cmdId: e.cmdId, at: this.wallNow() });
        this.drop(e);
        this.settle(e, { ok: false, error: offline ? NEED_NET : NET_FAIL });
      }
    }
    this.fail(err, () => void this.pump());
  }

  /**
   * Server trả content_stale: lệnh chưa chạy ở server. Lệnh thường giữ ở đầu hàng (đã lưu) để gửi lại sau khi tải lại game; lệnh chờ
   * server báo lỗi bằng câu tải lại. Dừng gửi (ready false) và báo app.
   */
  private contentStale(e: QueueItem, serverVersion: string): void {
    this.ready = false;
    this.staleContent = serverVersion;
    if (e.wait) {
      this.drop(e);
      this.settle(e, { ok: false, error: CONTENT_STALE_TEXT });
    }
    this.set('error');
    this.deps.onContentStale?.(serverVersion);
  }

  /** Hết giờ chờ của lệnh chờ server: báo lỗi; lệnh đang gửi dở thì để chạy nốt (state vẫn nhận kết quả nếu server trả). */
  private expire(e: QueueItem): void {
    const w = e.wait;
    if (!w || w.settled) return;
    w.timer = null;
    this.retryIds.set(w.key, { cmdId: e.cmdId, at: this.wallNow() });
    if (this.inFlight !== e) this.drop(e);
    this.settle(e, { ok: false, error: this.deps.offline?.() ? NEED_NET : NET_FAIL });
  }

  private settle(e: QueueItem, r: ApplyResult): void {
    const w = e.wait;
    if (!w || w.settled) return;
    w.settled = true;
    if (w.timer !== null) this.clearTimer(w.timer);
    w.timer = null;
    w.resolve(r);
  }

  private drop(e: QueueItem): void {
    const i = this.queue.indexOf(e);
    if (i >= 0) this.queue.splice(i, 1);
  }

  /** Chạy lại các lệnh còn chờ trên confirmed rồi thay state store. Lệnh không còn chạy được thì bỏ (server cũng sẽ từ chối). */
  private rebase(): void {
    if (!this.confirmed) return;
    let s = this.confirmed;
    const keep: QueueItem[] = [];
    for (const p of this.queue) {
      if (p.wait) { keep.push(p); continue; } // chờ server, không chạy ở máy
      const r = runCmd(s, p, this.deps.dev);
      if (!r.ok) continue;
      s = r.state;
      p.after = s;
      keep.push(p);
    }
    if (keep.length !== this.queue.length) {
      this.queue = keep;
      this.save();
    }
    this.hooks?.replaceState(s);
  }

  private fail(err: unknown, retry: () => void): void {
    // Server từ chối nhân vật (bảo trì, không thuộc tài khoản): dừng, giữ hàng đợi; store đưa về màn Chọn máy chủ
    // (api.ts đã báo qua role.ts), chọn lại nhân vật thì start lại.
    // Phiên tài khoản đã liên kết hết hạn: thử lại chỉ ra cùng lỗi. Dừng, giữ hàng đợi, NetStatus báo kèm nút mở Tài khoản;
    // đăng nhập xong thì resume (hoặc tải lại trang) kết nối lại.
    const expired = isLinkedExpired(err);
    if (isRoleError(err) || expired) {
      this.ready = false;
      if (this.timer !== null) this.clearTimer(this.timer);
      this.timer = null;
      this.retryFn = null;
      this.set(expired ? 'expired' : 'error');
      return;
    }
    this.attempt++;
    const base = Math.min(BACKOFF_MAX, BACKOFF_MIN * 2 ** (this.attempt - 1));
    const delay = Math.round(base * (0.75 + this.random() * 0.5));
    const net = (err instanceof ApiError && err.status === 0) || (this.deps.offline?.() ?? false);
    if (this.deps.dev && !net) console.warn('[net] lỗi đồng bộ, thử lại sau', delay, 'ms:', err);
    this.set(net ? 'pending' : 'error');
    if (this.timer !== null) this.clearTimer(this.timer);
    this.retryFn = retry;
    this.timer = this.setTimer(() => {
      this.timer = null;
      this.retryFn = null;
      retry();
    }, delay);
  }

  private flashError(): void {
    this.set('error');
    if (this.errorTimer !== null) this.clearTimer(this.errorTimer);
    this.errorTimer = this.setTimer(() => {
      this.errorTimer = null;
      if (this.status === 'error' && this.timer === null) this.set(this.pumping || this.queue.length ? 'syncing' : 'online');
    }, ERROR_SHOW_MS);
  }

  private set(s: NetStatus): void {
    if (s === 'syncing' && this.errorTimer !== null) return; // đang báo lỗi thì giữ báo lỗi cho hết giờ
    if (s === this.status) return;
    this.status = s;
    this.deps.onStatus(s);
  }

  // Bộ nhớ

  private save(): void {
    const keep = this.queue.filter(e => !e.wait);
    if (keep.length === 0) { this.remove(this.loadedKey); return; }
    this.write(this.loadedKey, JSON.stringify(keep.map(({ after: _after, wait: _wait, ...p }) => p)));
  }

  private read(k: string): string | null {
    try { return this.deps.storage?.getItem(k) ?? null; } catch { return null; }
  }

  private write(k: string, v: string): void {
    try { this.deps.storage?.setItem(k, v); } catch { /* đầy hoặc bị chặn: chỉ giữ trong bộ nhớ */ }
  }

  private remove(k: string): void {
    try { this.deps.storage?.removeItem(k); } catch { /* như trên */ }
  }
}

// Bản dùng trong app

type Listener = (s: NetStatus) => void;
const listeners = new Set<Listener>();
let status: NetStatus = apiEnabled() ? 'connecting' : 'offline';

export function netStatus(): NetStatus {
  return status;
}

export function onNetStatus(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setNetStatus(s: NetStatus): void {
  if (s === status) return;
  status = s;
  for (const fn of listeners) fn(s);
}

type ContentListener = (version: string | null) => void;
const contentListeners = new Set<ContentListener>();
let contentUpdate: string | null = null;
/** Cổng trước khi hiện báo nội dung mới (src/pwa/register.ts): đợi service worker, có bản build mới thì để nó lo, không báo riêng. */
let contentGate: ((show: () => void) => void) | null = null;

export function setContentGate(fn: ((show: () => void) => void) | null): void {
  contentGate = fn;
}

function publishContent(v: string | null): void {
  contentUpdate = v;
  for (const fn of contentListeners) fn(v);
}

/** Version nội dung mới hơn bản đang chạy (null là không có). */
export function contentUpdateVersion(): string | null {
  return contentUpdate;
}

export function onContentUpdate(fn: ContentListener): () => void {
  contentListeners.add(fn);
  return () => contentListeners.delete(fn);
}

/** Người chơi bấm tải lại để nhận nội dung mới. */
export function acceptContentUpdate(): void {
  syncer?.acceptContent();
  if (typeof location !== 'undefined') location.reload();
}

/** Người chơi bấm Để sau: ẩn báo trong phiên này, lần mở app sau còn khác version thì báo lại. */
export function dismissContentUpdate(): void {
  publishContent(null);
}

let syncer: Syncer | null = null;

function appStorage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

function appSyncer(): Syncer {
  syncer ??= new Syncer({
    api,
    storage: appStorage(),
    login: () => guestLogin(),
    dev: import.meta.env.DEV,
    onStatus: setNetStatus,
    onContent: v => {
      if (v && contentGate) contentGate(() => { if (syncer?.contentUpdate === v) publishContent(v); });
      else publishContent(v);
    },
    bundledContent: typeof __CONTENT_VERSION__ === 'string' ? __CONTENT_VERSION__ : undefined,
    activeContent: activeContentVersion,
    onContentStale: v => void contentStale(v),
    offline: () => typeof navigator !== 'undefined' && navigator.onLine === false,
    queueKey: () => roleScopedKey(QUEUE_KEY),
    submitKey: () => roleScopedKey(SUBMIT_KEY),
    onSubmitResult: (p, r) => { for (const fn of lateListeners) fn(p, r); }
  });
  return syncer;
}

let listening = false;

/** Đã gọi startSync trong lần mở trang này (đổi sang nhân vật khác sau đó thì tải lại trang). */
export function syncStarted(): boolean {
  return listening;
}

/**
 * Gọi khi đã chọn nhân vật (store.ts enterRole): đăng nhập, lấy state server của nhân vật, gửi lại hàng đợi cũ của nhân
 * vật đó. Gọi lại (sau khi server từ chối nhân vật) thì kết nối lại. Offline thì không làm gì.
 */
export async function startSync(hooks: SyncHooks): Promise<void> {
  if (!apiEnabled()) return;
  const s = appSyncer();
  if (typeof window !== 'undefined' && !listening) {
    listening = true;
    window.addEventListener('online', () => s.wake());
    window.addEventListener('offline', () => s.wentOffline());
    setInterval(() => void s.checkContent(), CONTENT_EVERY_MS);
    if (import.meta.env.DEV) (window as unknown as { __net: Syncer }).__net = s;
  }
  // Nội dung theo KV: chọn xong bản nội dung (đệm hay máy chủ) rồi mới chạy lại hàng đợi và gửi lệnh.
  await bootContent();
  await s.start(hooks);
}

/** Gọi sau mỗi apply cục bộ thành công với đúng now, seed, opts đã dùng; after là state sau lệnh. */
export function enqueue(cmd: Command, ctx: { now: number; seed: number; opts?: CmdOpts }, after: PlayerState): void {
  if (!apiEnabled()) return;
  appSyncer().enqueue(cmd, ctx, after);
}

/** Lệnh SERVER_RESOLVED khi có backend: gửi, chờ server, trả kết quả của server (store.dispatchAsync gọi). */
export function request(cmd: Command, opts?: CmdOpts): Promise<ApplyResult> {
  if (!apiEnabled()) return Promise.resolve({ ok: false, error: NEED_NET });
  return appSyncer().request(cmd, opts);
}

/** Nộp trận khi có backend (store.dispatchAsync gọi cho submit_battle): như request nhưng lệnh được ghi lại tới khi server trả lời. */
export function submitBattle(cmd: Command): Promise<ApplyResult> {
  if (!apiEnabled()) return Promise.resolve({ ok: false, error: NEED_NET });
  return appSyncer().submit(cmd);
}

type LateListener = (p: PendingSubmit, r: ApplyResult) => void;
const lateListeners = new Set<LateListener>();

/** Nghe kết quả của lệnh nộp trận ghi từ trước, gửi lại lúc kết nối (NetStatus báo người chơi và hiện thưởng). */
export function onLateSubmit(fn: LateListener): () => void {
  lateListeners.add(fn);
  return () => { lateListeners.delete(fn); };
}

/** Kéo state server ngay (net/guild.ts gọi sau thao tác bang). Offline hay lỗi thì bỏ qua. */
export async function refreshState(): Promise<void> {
  if (!apiEnabled() || !syncer) return;
  try { await syncer.refresh(); } catch { /* lần lệnh kế sẽ lấy lại state */ }
}

/** Đã đăng nhập lại mà không tải lại trang (net/account.ts): đang dừng vì phiên hết hạn thì kết nối lại. */
export function resumeSync(): void {
  if (!apiEnabled() || !syncer) return;
  syncer.resume();
}

/** Đánh dấu tài khoản đang chơi đã liên kết (true) hay là khách (false). */
export function markLinked(on: boolean): void {
  const st = appStorage();
  try { if (on) st?.setItem(LINKED_KEY, '1'); else st?.removeItem(LINKED_KEY); } catch { /* bộ nhớ khóa: bỏ qua */ }
}

/** Giờ server trừ giờ máy (ms), 0 khi chưa đồng bộ hoặc offline. */
export function serverClockOffset(): number {
  return syncer?.serverOffset ?? 0;
}

/** Phiên hiện tại cho route đọc (bảng xếp hạng, boss thế giới). Offline hoặc đăng nhập lỗi thì null. */
export async function currentSession(): Promise<Session | null> {
  if (!apiEnabled()) return null;
  try { return await appSyncer().ensureSession(); } catch { return null; }
}
