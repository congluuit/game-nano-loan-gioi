// Durable Object bậc thang Đấu trường. Một instance mỗi cụm: env.LADDER.idFromName(ladderName(cụm)),
// `<cụm>/main`, Alpha giữ `main`. Mỗi cụm 1.000 ghế bot riêng, nhập người cũ từ bảng arena điểm của chính cụm đó.
// Logic đồng bộ ở ladder-core.ts (đọc đầu file đó cho luật và bảng SQLite); lớp này chỉ cấp giờ, dựng lần đầu, alarm.
// Hợp đồng RPC (mọi hàm chạy đồng bộ bên trong, không await giữa đọc và ghi):
//   join(entry)                         -> { rank, bestRank, joined }  ghi hồ sơ, đội phòng thủ; chưa có ghế thì đứng cuối
//   view(playerId, seed)                -> { rank, bestRank, foes }    foes dựng bằng seatTargets(rank, seed), bot bằng seatBot
//   lock(playerId, targetRank, slot?)   -> ArenaSeatFoe | null         khóa cặp 10 phút, mục tiêu phải ở trên mình
//   resolve(playerId, targetRank, win, at) -> LadderResolve            thắng và chủ ghế đã khóa vẫn ở trên thì đổi chỗ
//   unswap(playerId, res)               -> boolean                    hoàn lượt đã đổi chỗ khi core từ chối lệnh nộp
//   place(playerId, rank)               -> { rank, bestRank } | null   lệnh dev dev_set_arena { rank }: đổi ghế với chủ ghế rank
//   board(playerId, top?, around?)      -> ArenaSeatsBoard             top 50 và 10 dòng quanh mình
//   daily(playerId, fromKey)            -> { day, rank }[]             hạng chụp 21:00 của các khóa sau fromKey
//   seasonEnd(playerId, season)         -> { season, rank } | null     hạng chụp lúc hết mùa
//   prep(req)                           -> LadderPrepRes                gộp các việc trên cho hook prepare (một lần gọi mỗi lệnh)
//   team(id), remove(ids), info(), check()                              route xem đội, xóa người ảo, kiểm bất biến
//   topPlayers(n)                       -> LadderTopPlayer[]            top n người thật có đội (bỏ ghế bot), Giải Đỉnh Cao chốt người
//   mergeExport, mergeStage, mergeCommit gộp máy chủ (servers/ops/merge-ladder.ts)
// Lần đầu (constructor, blockConcurrencyWhile): 1.000 ghế bot, rồi nhập người đang có trên bảng arena điểm của mùa hiện tại
// (SeasonLeaderboard top, điểm giảm dần) vào sau bot kèm đội phòng thủ đã chụp. Nhập lỗi thì lần dựng sau thử lại.
// Alarm: chụp hạng lúc 21:00 giờ Việt Nam mỗi ngày và lúc hết mùa (ensureSnaps cũng chạy lười ở mọi RPC).
import { DurableObject } from 'cloudflare:workers';
import type { ArenaSeatFoe, ArenaSeatRow, ArenaSeatsBoard } from '@nxt/data';
import { onlineBoards } from '@nxt/data';
import type { Env } from '../env';
import { arenaBoardOf } from '../arena/board';
import { bindWorld } from '../servers/world-objects';
import { BOARD_AROUND, BOARD_TOP, LadderCore } from './ladder-core';
import type { LadderEntry, LadderInfo, LadderPrepReq, LadderPrepRes, LadderResolve, LadderTopPlayer } from './ladder-core';
import type { PetInput, UnitInput } from '@nxt/sim';
import { isWiped, probeObject, wipeObject } from './ops/do-ops';
import type { ObjectProbe } from './ops/do-ops';
import { ladderCommit, ladderExport, ladderStage } from '../servers/ops/merge-ladder';
import type { LadderCommitResult, LadderExportPage, LadderMergeRow } from '../servers/ops/merge-ladder';

export type { LadderEntry, LadderInfo, LadderPrepReq, LadderPrepRes, LadderResolve, LadderTopPlayer } from './ladder-core';

/** Dòng bậc thang kèm id ghế. */
export type SeatRowId = ArenaSeatRow & { id: string };

export { LADDER_NAME, ladderName } from '../arena/ladder';

/** Số người nhập đội song song khi dựng lần đầu. */
const IMPORT_POOL = 10;
/** topPlayers trả tối đa chừng này người một lần. */
const TOP_PLAYERS_MAX = 1000;

export class ArenaLadder extends DurableObject<Env> {
  protected readonly core: LadderCore;
  private alarmAt = 0;
  /** Cụm của bậc thang (từ tên, lưu storage). */
  protected worldId = '';

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new LadderCore(ctx.storage.sql, fn => ctx.storage.transactionSync(fn));
    void ctx.blockConcurrencyWhile(async () => {
      this.worldId = await bindWorld(ctx, env, 'LADDER');
      // Bậc thang đã xóa sạch (bia mộ) thì không dựng lại 1.000 ghế bot.
      if (await isWiped(ctx.storage)) return;
      const now = this.now();
      this.core.build(now);
      if (!this.core.imported) {
        try {
          this.core.importPlayers(await this.oldBoard(now), now);
        } catch (e) {
          console.error(`ladder: nhập bảng arena cũ lỗi, lần dựng sau thử lại: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      await this.arm(now);
    });
  }

  // Vận hành máy chủ (objects/ops/do-ops.ts)

  /** Xóa sạch DO (WebSocket, alarm, KV, SQLite) rồi ghi bia mộ; lần dựng sau không tạo lại dữ liệu mặc định. */
  async opsWipe(): Promise<void> {
    await wipeObject(this.ctx);
  }

  /** Đếm dữ liệu còn lại cho Dò rác (không ghi gì). */
  async opsProbe(): Promise<ObjectProbe> {
    return probeObject(this.ctx.storage);
  }

  // Gộp bậc thang cụm nguồn vào cụm đích (servers/ops/merge-ladder.ts)

  /** Bậc thang nguồn: một trang người (không bot) có hạng lớn hơn afterRank. */
  async mergeExport(afterRank: number, limit: number): Promise<LadderExportPage> {
    return ladderExport(this.ctx.storage.sql, afterRank, limit);
  }

  /** Bậc thang đích: ghi tạm một trang người nguồn (gửi lại vô hại). */
  async mergeStage(mergeId: string, rows: LadderMergeRow[]): Promise<number> {
    return ladderStage(this.ctx.storage.sql, mergeId, Array.isArray(rows) ? rows : []);
  }

  /** Bậc thang đích: xếp xen người đã ghi tạm theo hạng cũ, đánh số lại (cùng mergeId gọi lại thì dup). */
  async mergeCommit(mergeId: string, renames: Record<string, string>): Promise<LadderCommitResult> {
    this.core.ensureSnaps(this.now());
    const res = ladderCommit(this.ctx.storage.sql, fn => this.ctx.storage.transactionSync(fn), mergeId, renames ?? {});
    await this.arm(this.now());
    return res;
  }

  /** Giờ của ladder; bản dev cộng DEV_NOW_OFFSET_MS như PlayerActor. Test ghi đè. */
  protected now(): number {
    const off = this.env.ENV_NAME === 'dev' ? Number(this.env.DEV_NOW_OFFSET_MS ?? 0) : 0;
    return Date.now() + (Number.isFinite(off) ? off : 0);
  }

  async join(entry: LadderEntry): Promise<{ rank: number; bestRank: number; joined: boolean }> {
    return this.after(this.core.join(entry, this.now()));
  }

  async view(playerId: string, seed: number): Promise<{ rank: number; bestRank: number; foes: ArenaSeatFoe[] }> {
    return this.after(this.core.view(playerId, seed, this.now()));
  }

  async lock(playerId: string, targetRank: number, slot = 0): Promise<ArenaSeatFoe | null> {
    return this.after(this.core.lock(playerId, targetRank, this.now(), slot));
  }

  async resolve(playerId: string, targetRank: number, win: boolean, at: number): Promise<LadderResolve> {
    return this.after(this.core.resolve(playerId, targetRank, win, Number.isFinite(at) ? at : this.now()));
  }

  async unswap(playerId: string, res: LadderResolve): Promise<boolean> {
    return this.after(this.core.unswap(playerId, res, this.now()));
  }

  async place(playerId: string, rank: number): Promise<{ rank: number; bestRank: number } | null> {
    return this.after(this.core.place(playerId, rank, this.now()));
  }

  async board(playerId: string, top = BOARD_TOP, around = BOARD_AROUND): Promise<ArenaSeatsBoard> {
    const n = (x: number, max: number, dflt: number) => (Number.isInteger(x) && x >= 0 ? Math.min(x, max) : dflt);
    return this.after(this.core.board(playerId, this.now(), n(top, onlineBoards.size, BOARD_TOP), n(around, 50, BOARD_AROUND)));
  }

  /** Như board nhưng mỗi dòng kèm id ghế (`b:<ghế gốc>` hay playerId), cho tab arena của bảng xếp hạng chung. */
  async standings(playerId: string, top: number, around: number): Promise<{ top: SeatRowId[]; around: SeatRowId[]; me: ArenaSeatsBoard['me'] }> {
    const n = (x: number, max: number, dflt: number) => (Number.isInteger(x) && x >= 0 ? Math.min(x, max) : dflt);
    return this.after(this.core.board(playerId, this.now(), n(top, onlineBoards.size, BOARD_TOP), n(around, 50, BOARD_AROUND), true) as
      { top: SeatRowId[]; around: SeatRowId[]; me: ArenaSeatsBoard['me'] });
  }

  async daily(playerId: string, fromKey: string): Promise<{ day: string; rank: number }[]> {
    return this.after(this.core.daily(playerId, fromKey, this.now()));
  }

  async seasonEnd(playerId: string, season: number): Promise<{ season: number; rank: number } | null> {
    return this.after(this.core.seasonEnd(playerId, season, this.now()));
  }

  async prep(req: LadderPrepReq): Promise<LadderPrepRes> {
    return this.after(this.core.prep(req, this.now()));
  }

  async team(id: string): Promise<{ playerId: string; name: string; power: number; team: UnitInput[]; pet?: PetInput } | null> {
    return this.core.team(id, this.now());
  }

  /** Top n người thật có đội phòng thủ (bỏ ghế bot), theo hạng; n tối đa TOP_PLAYERS_MAX. Giải Đỉnh Cao chốt người vào giải. */
  async topPlayers(n: number): Promise<LadderTopPlayer[]> {
    return this.core.topPlayers(Number.isInteger(n) && n > 0 ? Math.min(n, TOP_PLAYERS_MAX) : 0, this.now());
  }

  /** Gỡ người chơi ảo khi xóa. Trả số người đã gỡ. */
  async remove(ids: string[]): Promise<number> {
    return this.after(this.core.remove(Array.isArray(ids) ? ids : [], this.now()));
  }

  async ids(prefix: string): Promise<string[]> { return this.core.ids(typeof prefix === 'string' ? prefix : ''); }
  async info(): Promise<LadderInfo> { return this.core.info(); }
  async check(): Promise<string[]> { return this.core.check(); }

  override async alarm(): Promise<void> {
    const now = this.now();
    this.core.ensureSnaps(now);
    this.alarmAt = 0;
    await this.arm(now);
  }

  /** Đặt alarm cho mốc chụp kế tiếp (sau khi việc đồng bộ đã xong, nên không chen giữa đọc và ghi). */
  private async after<T>(value: T): Promise<T> {
    await this.arm(this.now());
    return value;
  }

  private async arm(now: number): Promise<void> {
    const at = this.core.nextAlarmAt(now);
    if (this.alarmAt === at) return;
    const cur = await this.ctx.storage.getAlarm();
    if (cur === null || cur > at || cur < now - 60_000) await this.ctx.storage.setAlarm(at);
    this.alarmAt = at;
  }

  /** Người trên bảng arena điểm của mùa hiện tại, điểm giảm dần, kèm đội phòng thủ đã chụp. */
  private async oldBoard(now: number): Promise<LadderEntry[]> {
    const board = arenaBoardOf(this.env, now, this.worldId);
    const top = await board.top(onlineBoards.size);
    const out: (LadderEntry | null)[] = new Array(top.length).fill(null);
    let next = 0;
    const worker = async () => {
      while (next < top.length) {
        const i = next++;
        const e = top[i]!;
        const t = await board.team(e.playerId).catch(() => null);
        out[i] = {
          playerId: e.playerId, name: e.name, power: e.power ?? t?.power ?? 0, team: t?.team ?? [],
          ...(e.avatar ? { avatar: e.avatar } : {}), ...(e.frame ? { frame: e.frame } : {})
        };
      }
    };
    await Promise.all(Array.from({ length: Math.min(IMPORT_POOL, top.length) }, worker));
    return out.filter((x): x is LadderEntry => !!x);
  }
}
