// Durable Object giữ PlayerState của một người chơi (SQLite storage), chạy apply với ctx.now và rng của server.
// Hợp đồng RPC (routes/player.ts gọi qua stub.getState(), stub.command(); DO khác gọi stub.system()):
//   getState(): StateResponse                  (chưa có state thì freshState(now) rồi lưu)
//   command(req, flags): CmdResponse           (cmdId đã chạy thì trả lại kết quả cũ; baseHash lệch thì kèm state đầy đủ)
//   system(cmd): { ok, result } | { ok, error } (lệnh hệ thống ctx.system: system_mail, arena_defended)
//   peekState: PlayerState (DO khác đọc state, ví dụ đội phòng thủ, hồ sơ)
//   importLocal(raw, savedAt): ImportResponse (chuyển save local một lần, objects/import-local.ts)
//   wipe: void (xóa sạch dữ liệu khi tới hạn xóa tài khoản, objects/player-wipe.ts)
//   grantPurchase(product, txId, at) (cấp gói đã thanh toán, objects/player-purchase.ts; iap, gọi từ purchases/grant.ts)
//   revokePurchase(txId, reason) (thu hồi khi hoàn tiền, objects/player-purchase.ts)
//   alarm (thông báo đẩy tới hạn, objects/player-push.ts; push)
//   initRole(init): { ok } | { ok, error } (nhân vật vừa tạo ở máy chủ init.serverId, servers/** gọi một lần sau khi
//                                               ghi dòng roles; lưu serverId, lệnh hệ thống role_init, quà máy chủ objects/player-server.ts)
// Actor biết máy chủ của mình (khóa storage SERVER_KEY, thiếu thì tra roles qua servers/registry.ts roleServer, nhân vật
// cũ là alpha) và cụm hiện tại (worldOfServer, đổi khi gộp máy chủ). HookEnv mang serverId, worldId cho hook gọi DO thế giới.
// UR mở theo tuổi máy chủ: mọi command, system, initRole, grantPurchase gắn ctx.ext.server { id, urOpenAt }
// (serverUrOpenAt của @nxt/data theo dòng servers, đệm cùng cụm); core khóa UR ở Banner Tuần trước mốc đó.
//   virtualInit(state, serverId?): VirtualInitResponse (ghi state người chơi ảo dựng sẵn rồi đẩy lên bảng xếp
//                                               hạng, chỉ id v_ và state có account.virtual; virtual/actor.ts. ServerId là máy
//                                               chủ của người ảo, thiếu thì tra roles, hook đẩy vào đúng cụm)
// Id v_ (người ảo) chưa có state hoặc đã xóa thì getState, peekState, command ném lỗi, system trả lỗi: không dựng lại
// state trống cho người ảo đã xóa (thư chốt bảng, arena_defended tới muộn). Người ảo bỏ quà Beta, Analytics, phễu.
// Beta: getState cấp quà khởi đầu Beta một lần khi cờ beta bật (objects/player-beta.ts betaWelcome).
// Giờ của actor là this.now (bản dev cộng DEV_NOW_OFFSET_MS để thử Tích Nạp, Banner Tuần trước).
// Ads: opts.adToken được objects/ad-proof.ts kiểm trước khi chạy lệnh (CommandFlags.adProof).
// Logic nằm ở player-core.ts (test bằng vitest thường), bảng SQLite ở sql-store.ts, việc cần DO khác ở hooks/**.
// Lớp này chỉ cấp giờ, seed của server và chạy hook quanh lệnh.
import { DurableObject } from 'cloudflare:workers';
import { arenaPower, defaultContent } from '@nxt/core';
import type { CmdRequest, CmdResponse, CmdResult, Command, ImportResponse, PlayerState, RoleInit, ServerExt, StateResponse } from '@nxt/core';
import { serverUrOpenAt } from '@nxt/data';
import type { Env } from '../env';
import { PlayerCore } from './player-core';
import type { CommandFlags } from './player-core';
import { SqlStore } from './sql-store';
import { prepareHooks, publishHooks, rejectHooks } from './hooks';
import type { HookEnv } from './hooks';
import { importLocal } from './import-local';
import { wipePlayer } from './player-wipe';
import { LADDER_NAME } from '../arena/ladder';
import { worldName } from '../names';
import { removeFriendRows } from '../friends/store';
import { removeReferralRows } from '../referral/store';
import { removeUgcRows } from '../ugc/store';
import { removeStageTeams } from '../stage-teams';
import { removeDuelGhosts } from '../duel';
import { removeMarketStall } from '../market/store';
import { removeDormPoints } from '../dorm/store';
import { removePieceRows } from '../pieces/store';
import { refreshLive } from './live-cache';
import { noteSessionDay } from './hooks/analytics';
import { verifyAdProof } from './ad-proof';
import { grantPurchaseInActor, revokePurchaseInActor } from './player-purchase';
import type { GrantPurchaseResponse, RevokePurchaseResponse } from './player-purchase';
import { onPushAlarm, schedulePush } from './player-push';
import type { PushActorDeps } from './player-push';
import { playerExperiments } from '../experiments/assign';
import { noteFunnel } from '../funnels/actor';
import { betaWelcome } from './player-beta';
import { BETA_TX_PREFIX, isVirtualId } from '@nxt/core';
import { checkVirtualInit, hasStoredState, prepareVirtualState, publishVirtual } from '../virtual/actor';
import { getServer, roleServer } from '../servers/registry';
import { legacyServerWelcome, serverWelcome } from './player-server';
import { probeObject } from './ops/do-ops';
import type { ObjectProbe } from './ops/do-ops';

/** Khóa storage giữ serverId của nhân vật (ghi ở initRole). */
const SERVER_KEY = 'nxt:serverId';
/** Tra lại cụm của máy chủ sau chừng này (gộp máy chủ đổi cụm). */
const WORLD_KEEP_MS = 30_000;

/** Kết quả PlayerActor.virtualInit. */
export type VirtualInitResponse = { ok: true; power: number; boardErrors: string[] } | { ok: false; error: string };
/** Kết quả PlayerActor.initRole. */
export type InitRoleResponse = { ok: true; dup: boolean } | { ok: false; error: string };

export type { CommandFlags } from './player-core';

export class PlayerActor extends DurableObject<Env> {
  private coreRef: PlayerCore | null;
  /** Máy chủ và cụm của nhân vật (loadServer), at là lúc tra cụm. */
  private srv: { serverId: string; worldId: string; urOpenAt: number; at: number } | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.coreRef = new PlayerCore(new SqlStore(ctx.storage.sql));
  }

  /** wipe() bỏ core cũ; lần dùng sau dựng lại trên bảng rỗng (người chơi mới), không đọc state đã xóa còn trong bộ nhớ. */
  private get core(): PlayerCore {
    return (this.coreRef ??= new PlayerCore(new SqlStore(this.ctx.storage.sql)));
  }

  async getState(): Promise<StateResponse> {
    this.virtualGuard();
    await this.loadServer();
    await refreshLive(this.env);
    if (!this.isVirtual()) await this.betaStep();
    const res = this.core.getState(this.now());
    // Mở state đầu ngày tính một phiên (Analytics Engine), không chặn phản hồi khi lỗi.
    noteSessionDay(this.hookEnv(res.serverNow), res.state, 'state');
    noteFunnel(this.hookEnv(res.serverNow), null, res.state, this.ctx); // Funnels: ngày hoạt động (D1)
    return res;
  }

  async peekState(): Promise<PlayerState> {
    this.virtualGuard();
    return this.core.peek(this.now());
  }

  async command(req: CmdRequest, flags: CommandFlags): Promise<CmdResponse> {
    this.virtualGuard();
    await this.loadServer();
    // Nội dung theo KV: version client khác bản đang dùng thì đọc lại KV, vẫn khác thì trả content_stale.
    await refreshLive(this.env, Date.now(), req?.content);
    const stale = this.core.staleContent(req, this.now());
    if (stale) return stale;
    // cmdId đã chạy: trả phản hồi cũ ngay, không chạy prepare (Đấu trường, giữ tên, giữ lượt giftcode, boss thế giới).
    if (this.core.seen(req, this.now())) return this.core.command(req, flags, this.now(), serverSeed());
    const h = this.hookEnv(this.now());
    let ext = this.withServer(req?.cmd && typeof req.cmd === 'object' ? await prepareHooks(req.cmd, this.core.peek(h.now), h) : undefined);
    // grant_product (thanh toán giả khi TRUST_CLIENT_FLAGS) cũng tính ngưỡng Nạp Đầu theo nhóm của server.
    if (req?.cmd?.kind === 'grant_product') ext = { ...ext, experiments: await playerExperiments(this.env, h.playerId, h.now) };
    const token = req?.opts?.adToken;
    const adProof = typeof token === 'string' && token ? await verifyAdProof(this.env, this.ctx.storage.sql, h.playerId, token, h.now) : null;
    const res = this.core.command(req, adProof ? { ...flags, adProof } : flags, this.now(), serverSeed(), ext);
    const applied = this.core.takeApplied();
    if (applied) {
      await publishHooks(applied.cmd, applied.before, applied.after, applied.result, h);
      noteFunnel(h, applied.cmd, applied.after, this.ctx); // Funnels: ngày hoạt động, bước tutorial (D1)
      await this.pushStep(d => schedulePush(d, applied.after));
    } else if (!res.ok && req?.cmd) await rejectHooks(req.cmd, this.core.peek(h.now), res.error, h);
    return res;
  }

  async system(cmd: Command): Promise<{ ok: true; result: CmdResult } | { ok: false; error: string }> {
    if (this.virtualMissing()) return { ok: false, error: 'người chơi ảo không tồn tại' };
    await this.loadServer();
    await refreshLive(this.env);
    const h = this.hookEnv(this.now());
    const ext = this.withServer(await prepareHooks(cmd, this.core.peek(h.now), h));
    const res = this.core.system(cmd, this.now(), serverSeed(), ext);
    const applied = this.core.takeApplied();
    if (applied) await publishHooks(applied.cmd, applied.before, applied.after, applied.result, h);
    // Mất kiện thì báo sớm, không chờ lần ra lệnh sau.
    if (applied && cmd.kind === 'market_robbed' && applied.result.meta?.['taken'] === true) await this.pushStep(d => schedulePush(d, applied.after, true));
    return res;
  }

  /**
   * Khởi tạo nhân vật vừa tạo ở máy chủ init.serverId (servers/** gọi một lần sau khi ghi dòng roles). Lưu serverId, chạy
   * lệnh hệ thống role_init (bỏ tutorial, điều khoản đã khai), rồi quà và đặc quyền của máy chủ (player-server.ts serverWelcome).
   * Gọi lặp thì dup true, không cấp lại.
   */
  async initRole(init: RoleInit): Promise<InitRoleResponse> {
    if (!init || typeof init.serverId !== 'string' || !init.serverId) return { ok: false, error: 'initRole: thiếu serverId' };
    await this.ctx.storage.put(SERVER_KEY, init.serverId);
    this.srv = null;
    await this.loadServer();
    await refreshLive(this.env);
    const h = this.hookEnv(this.now());
    const cmd: Command = { kind: 'role_init', serverId: init.serverId, skipTutorial: !!init.skipTutorial, ...(init.legal ? { legal: init.legal } : {}) };
    const res = this.core.system(cmd, h.now, serverSeed(), this.withServer(undefined));
    if (!res.ok) return { ok: false, error: res.error };
    const applied = this.core.takeApplied();
    if (applied) await publishHooks(applied.cmd, applied.before, applied.after, applied.result, h);
    try {
      if (await serverWelcome({ env: this.env, core: this.core, sql: this.ctx.storage.sql, playerId: h.playerId, serverId: h.serverId, now: h.now })) {
        const g = this.core.takeApplied();
        if (g) await publishHooks(g.cmd, g.before, g.after, g.result, h);
      }
    } catch (e) {
      console.error(`server welcome: ${e instanceof Error ? e.message : String(e)}`);
    }
    return { ok: true, dup: !!res.result.meta?.dup };
  }

  async importLocal(raw: unknown, savedAt: number): Promise<ImportResponse> {
    return importLocal(this.core, raw, savedAt, this.now());
  }

  // Vận hành máy chủ (objects/ops/do-ops.ts)

  /** Xóa sạch nhân vật khi xóa sạch máy chủ: như wipe() (gỡ bậc thang, bạn bè, chỉ mục chat riêng ở D1, xóa storage). */
  async opsWipe(): Promise<void> {
    await this.wipe();
  }

  /** Đếm dữ liệu còn lại cho Dò rác (không ghi gì, không dựng PlayerCore). */
  async opsProbe(): Promise<ObjectProbe> {
    return probeObject(this.ctx.storage);
  }

  async wipe(): Promise<void> {
    // Gỡ khỏi bậc thang Đấu trường trước (ghế của người này dồn lên); lỗi DO không chặn xóa, dò rác ở admin quét lại.
    const id = this.ctx.id.name ?? this.ctx.id.toString();
    // Bậc thang của cụm nhân vật (tên DO worldName(cụm, LADDER_NAME), Alpha giữ tên cũ).
    await this.loadServer();
    const world = this.srv?.worldId ?? '';
    try { await this.env.LADDER.get(this.env.LADDER.idFromName(worldName(world, LADDER_NAME))).remove([id]); } catch (e) { console.warn(`wipe ladder ${id}: ${String(e)}`); }
    // Gỡ thẻ, bạn, lời mời, chặn, báo cáo, lời mượn của người này ở D1 (cả hai chiều).
    try { if (this.env.DB) await removeFriendRows(this.env.DB, [id]); } catch (e) { console.warn(`wipe friends ${id}: ${String(e)}`); }
    try { if (this.env.DB) await removeStageTeams(this.env.DB, id); } catch (e) { console.warn(`wipe stage teams ${id}: ${String(e)}`); }
    try { if (this.env.DB) await removeReferralRows(this.env.DB, id); } catch (e) { console.warn(`wipe referral ${id}: ${String(e)}`); }
    try { if (this.env.DB) await removeDuelGhosts(this.env.DB, id); } catch (e) { console.warn(`wipe duel ${id}: ${String(e)}`); }
    try { if (this.env.DB) await removeUgcRows(this.env.DB, id); } catch (e) { console.warn(`wipe ugc ${id}: ${String(e)}`); }
    try { if (this.env.DB) await removeMarketStall(this.env.DB, id); } catch (e) { console.warn(`wipe market ${id}: ${String(e)}`); }
    try { if (this.env.DB) await removeDormPoints(this.env.DB, id); } catch (e) { console.warn(`wipe dorm ${id}: ${String(e)}`); }
    try { if (this.env.DB) await removePieceRows(this.env.DB, id); } catch (e) { console.warn(`wipe pieces ${id}: ${String(e)}`); }
    // Chỉ mục hội thoại riêng của người này ở cả hai chiều.
    try { if (this.env.DB) await this.env.DB.prepare('DELETE FROM dm_threads WHERE player_id = ?1 OR other_id = ?1').bind(id).run(); } catch (e) { console.warn(`wipe dm ${id}: ${String(e)}`); }
    await wipePlayer(this.ctx.storage);
    this.coreRef = null;
    this.srv = null;
  }

  /**
   * Ghi state người chơi ảo dựng sẵn (core virtualState, virtual/players.ts gọi) rồi chạy hook bảng xếp hạng (Tháp, đội
   * phòng thủ Đấu trường) như người thật vừa chơi. Chỉ id v_ và state có account.virtual; actor đang là người ảo thì xóa sạch trước
   * khi ghi lại, actor có state người thật thì từ chối.
   */
  async virtualInit(state: PlayerState, serverId?: string): Promise<VirtualInitResponse> {
    const now = this.now();
    const playerId = this.ctx.id.name ?? this.ctx.id.toString();
    const check = checkVirtualInit(playerId, state, this.ctx.storage.sql);
    if ('error' in check) return { ok: false, error: check.error };
    let next: PlayerState;
    try {
      next = prepareVirtualState(state, now);
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    if (check.existing === 'virtual') await this.wipe();
    // Máy chủ của người ảo (virtual/players.ts ghi dòng roles trước), hook bảng xếp hạng, Đấu trường vào đúng cụm.
    if (serverId) await this.ctx.storage.put(SERVER_KEY, serverId);
    this.srv = null;
    await this.loadServer();
    const h = this.hookEnv(now);
    const saved = this.core.replace(next, now).state;
    const boardErrors = await publishVirtual(saved, h);
    let power = 0;
    try { power = arenaPower(saved, defaultContent()); } catch { power = 0; }
    return { ok: true, power, boardErrors };
  }

  /** Iap: cấp gói đã thanh toán (purchases/grant.ts gọi sau khi ghi biên lai D1). Trùng txId không cấp lại. */
  async grantPurchase(product: string, txId: string, at: number): Promise<GrantPurchaseResponse> {
    await this.loadServer();
    await refreshLive(this.env);
    const h = this.hookEnv(this.now());
    // Ngưỡng mở Nạp Đầu theo nhóm first_topup_price do server chia (lỗi thì control).
    const ext = this.withServer({ experiments: await playerExperiments(this.env, h.playerId, h.now) });
    const res = grantPurchaseInActor(this.core, this.ctx.storage.sql, product, txId, Math.max(at, 0) || h.now, h.now, undefined, ext);
    const applied = this.core.takeApplied();
    // Gói cấp trong chế độ Beta không phải doanh thu, bỏ sự kiện product_bought trước khi hook analytics ghi 'purchase'.
    const result = applied && txId.startsWith(BETA_TX_PREFIX)
      ? { ...applied.result, events: (applied.result.events ?? []).filter(e => e.type !== 'product_bought') }
      : applied?.result;
    if (applied && result) await publishHooks(applied.cmd, applied.before, applied.after, result, h);
    return res;
  }

  /** Thu hồi quyền lợi của txId khi hoàn tiền (purchases/refund.ts gọi). Mỗi txId một lần. */
  async revokePurchase(txId: string, reason: string): Promise<RevokePurchaseResponse> {
    return revokePurchaseInActor(this.core, this.ctx.storage.sql, txId, reason, this.now());
  }

  /** Push: alarm của DO dùng cho lịch thông báo đẩy. */
  override async alarm(): Promise<void> {
    const now = this.now();
    await this.pushStep(d => onPushAlarm(d, this.core.peek(now)));
  }

  /**
   * Quà khởi đầu Beta (lệnh system_grant), lỗi không được làm hỏng getState. Không cấp thì nhân vật không qua initRole
   * (nhân vật Alpha có trước đây) nhận bù quà máy chủ bằng thư một lần (player-server.ts legacyServerWelcome).
   */
  private async betaStep(): Promise<void> {
    try {
      const h = this.hookEnv(this.now());
      const deps = { env: this.env, core: this.core, sql: this.ctx.storage.sql, playerId: h.playerId, serverId: h.serverId, now: h.now };
      if (!(await betaWelcome(deps)) && !(await legacyServerWelcome(deps))) return;
      const applied = this.core.takeApplied();
      if (applied) await publishHooks(applied.cmd, applied.before, applied.after, applied.result, h);
    } catch (e) {
      console.error(`beta: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Lịch push lỗi không được làm hỏng lệnh. */
  private async pushStep(fn: (d: PushActorDeps) => Promise<void>): Promise<void> {
    try {
      const now = this.now();
      await fn({ env: this.env, storage: this.ctx.storage, playerId: this.ctx.id.name ?? this.ctx.id.toString(), now });
    } catch (e) {
      console.error(`push: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private isVirtual(): boolean {
    return isVirtualId(this.ctx.id.name ?? '');
  }

  /** Người ảo chưa có state (chưa virtualInit, hoặc đã xóa). Người thật luôn false. */
  private virtualMissing(): boolean {
    return this.isVirtual() && !hasStoredState(this.ctx.storage.sql);
  }

  private virtualGuard(): void {
    if (this.virtualMissing()) throw new Error('người chơi ảo không tồn tại');
  }

  /** Giờ server của actor; bản dev cộng DEV_NOW_OFFSET_MS (thử sự kiện tuần chưa tới). */
  private now(): number {
    const off = this.env.ENV_NAME === 'dev' ? Number(this.env.DEV_NOW_OFFSET_MS ?? 0) : 0;
    return Date.now() + (Number.isFinite(off) ? off : 0);
  }

  private hookEnv(now: number): HookEnv {
    const srv = this.srv ?? { serverId: 'alpha', worldId: '' };
    return { env: this.env, playerId: this.ctx.id.name ?? this.ctx.id.toString(), serverId: srv.serverId, worldId: srv.worldId, sql: this.ctx.storage.sql, now };
  }

  /**
   * Nạp máy chủ của nhân vật (storage SERVER_KEY; thiếu thì roles qua roleServer, rồi lưu) và cụm hiện tại (đệm
   * WORLD_KEEP_MS vì gộp máy chủ đổi cụm). Lỗi thì giữ bản đang có, chưa có thì Alpha.
   */
  private async loadServer(): Promise<void> {
    const now = Date.now();
    if (this.srv && now - this.srv.at < WORLD_KEEP_MS) return;
    try {
      let serverId = this.srv?.serverId ?? (await this.ctx.storage.get<string>(SERVER_KEY));
      if (!serverId) {
        serverId = (await roleServer(this.env, this.ctx.id.name ?? this.ctx.id.toString())).serverId;
        await this.ctx.storage.put(SERVER_KEY, serverId);
      }
      const rec = await getServer(this.env, serverId);
      this.srv = { serverId, worldId: rec?.worldId ?? '', urOpenAt: rec ? serverUrOpenAt(rec) : 0, at: now };
    } catch (e) {
      console.error(`loadServer: ${e instanceof Error ? e.message : String(e)}`);
      this.srv = { serverId: this.srv?.serverId ?? 'alpha', worldId: this.srv?.worldId ?? '', urOpenAt: this.srv?.urOpenAt ?? 0, at: now };
    }
  }

  /** Gắn máy chủ của nhân vật (mốc mở UR) vào ext của lệnh; chưa nạp máy chủ thì để nguyên. */
  private withServer<T extends Partial<ServerExt>>(ext: T | undefined): (T & Pick<ServerExt, 'server'>) | T | undefined {
    if (!this.srv) return ext;
    return { ...(ext ?? ({} as T)), server: { id: this.srv.serverId, urOpenAt: this.srv.urOpenAt } };
  }
}

/** Seed 32 bit cho ctx.rng, không đoán trước được từ client. */
function serverSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}
