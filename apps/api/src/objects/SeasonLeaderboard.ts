// Durable Object bảng xếp hạng.
// Một instance cho mỗi bảng và kỳ của mỗi cụm: tên `<cụm>/<board>:<period>` (worldName(cụm, boardName(...)) của names.ts), ví dụ
// `s1/arena:11`, `s1/gate:43`; cụm Alpha giữ tên cũ không tiền tố (`boss:2026-11-04`, `tower:forever`). Giữ top onlineBoards.size trong bộ nhớ và SQLite (board-core.ts, board-sql.ts), chụp sang
// D1 (board-snapshot.ts) bằng alarm sau snapshotMs kể từ thay đổi đầu tiên chưa chụp, và ngay khi chốt kỳ.
// Kỳ đang mở chỉ ghi dòng board_periods, từng hạng chỉ chụp khi đã chốt (board-snapshot.ts).
// Hợp đồng RPC:
//   submit(entry): ghi điểm của playerId (chỉ nâng khi cao hơn, trừ bảng arena đặt đúng điểm hiện tại); trả hạng mới hoặc null.
//   top(limit): BoardEntry[]; rankOf(playerId): BoardEntry | null; around(playerId, n): n người mỗi bên quanh playerId.
//   near(score, n, exclude): BoardEntry[] người có điểm gần score nhất, bỏ exclude (đấu trường tìm đối thủ).
//   team(playerId): BoardTeamResponse | null đội đã gửi kèm điểm (đấu trường: đội phòng thủ).
//   close(): chốt kỳ: trả danh sách cuối để người gọi gửi thư thưởng; bảng thành chỉ đọc, gọi lại không chốt hai lần.
//   remove(playerId), removeMany(ids), gỡ người chơi ảo khi xóa (cả bảng đã chốt), trả có gỡ hay số dòng gỡ.
// Thêm: view(playerId, showTop, around) cho route trong một lần gọi; info(), markSettled() cho settleBoard (board-settle.ts).
// Gộp máy chủ, servers/ops/merge.ts: mergeExport xuất mọi dòng bảng nguồn, mergeImport(rows, renames) nhập vào bảng
// cùng tên của cụm đích theo luật bảng (board-core mergeRows).
import { DurableObject } from 'cloudflare:workers';
import type { BoardEntry, BoardTeamResponse } from '@nxt/core';
import { onlineBoards } from '@nxt/data';
import type { Env } from '../env';
import { parseBoardName } from '../names';
import { bindWorld } from '../servers/world-objects';
import { BoardCore } from './board-core';
import type { BoardMeta, BoardRow, BoardSubmit, BoardView } from './board-core';
import { SqlBoardStore } from './board-sql';
import { writeSnapshot } from './board-snapshot';
import { probeObject, wipeObject } from './ops/do-ops';
import type { ObjectProbe } from './ops/do-ops';

export type { BoardSubmit, BoardView } from './board-core';
export { parseBoardName } from '../names';

export class SeasonLeaderboard extends DurableObject<Env> {
  private readonly store: SqlBoardStore;
  private boardCore: BoardCore | null = null;
  /** Đã chắc có alarm đang chờ (tránh getAlarm mỗi lần ghi). */
  private alarmArmed = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.store = new SqlBoardStore(ctx.storage.sql);
    // Ghi sổ world_objects một lần (servers/world-objects.ts).
    void ctx.blockConcurrencyWhile(async () => { await bindWorld(ctx, env, 'BOARD'); });
  }

  // Vận hành máy chủ (objects/ops/do-ops.ts)

  /** Xóa sạch DO (WebSocket, alarm, KV, SQLite) rồi ghi bia mộ; lần dựng sau không tạo lại dữ liệu mặc định. */
  async opsWipe(): Promise<void> {
    await wipeObject(this.ctx);
    this.boardCore = null;
    this.alarmArmed = false;
  }

  /** Đếm dữ liệu còn lại cho Dò rác (không ghi gì). */
  async opsProbe(): Promise<ObjectProbe> {
    return probeObject(this.ctx.storage);
  }

  async submit(e: BoardSubmit): Promise<number | null> {
    const core = this.core();
    const before = core.info.updatedAt;
    const rank = core.submit(e, Date.now());
    if (core.info.updatedAt !== before) await this.armAlarm();
    return rank;
  }

  async top(limit: number): Promise<BoardEntry[]> { return this.core().top(limit); }
  async rankOf(playerId: string): Promise<BoardEntry | null> { return this.core().rankOf(playerId); }
  async around(playerId: string, n: number): Promise<BoardEntry[]> { return this.core().around(playerId, n); }
  async near(score: number, n: number, exclude: string[]): Promise<BoardEntry[]> { return this.core().near(score, n, exclude ?? []); }
  async team(playerId: string): Promise<BoardTeamResponse | null> { return this.core().team(playerId); }

  async view(playerId: string, showTop: number, around: number): Promise<BoardView> {
    return this.core().view(playerId, showTop, around);
  }

  async info(): Promise<BoardMeta & { count: number }> {
    const core = this.core();
    return { ...core.info, count: core.count };
  }

  async close(): Promise<BoardEntry[]> {
    const core = this.core();
    const first = !core.info.closedAt;
    const list = core.close(Date.now());
    // Chụp ảnh cuối ngay.
    if (first) await this.ctx.storage.setAlarm(Date.now());
    return list;
  }

  /** Gỡ một người khỏi bảng (xóa người chơi ảo). Trả true khi có dòng bị gỡ. */
  async remove(playerId: string): Promise<boolean> {
    return (await this.removeMany([playerId])) > 0;
  }

  /** Gỡ nhiều người một lần (xóa cả lô người ảo). Trả số dòng đã gỡ. */
  async removeMany(playerIds: string[]): Promise<number> {
    const ids = Array.isArray(playerIds) ? playerIds.filter((x): x is string => typeof x === 'string') : [];
    const n = this.core().removeIds(ids, Date.now());
    if (n > 0) await this.armAlarm();
    return n;
  }

  /** Gộp máy chủ: mọi dòng (kèm đội) và trạng thái bảng nguồn. */
  async mergeExport(): Promise<{ rows: BoardRow[]; closedAt: number; settledAt: number }> {
    const core = this.core();
    return { rows: core.exportRows(), closedAt: core.info.closedAt, settledAt: core.info.settledAt };
  }

  /** Gộp máy chủ: nhập dòng bảng nguồn vào bảng này (board-core mergeRows); alarm tự chụp D1. Trả số dòng thêm hay nâng. */
  async mergeImport(rows: BoardRow[], renames: Record<string, string>): Promise<number> {
    const n = this.core().mergeRows(Array.isArray(rows) ? rows : [], renames ?? {}, Date.now());
    if (n > 0) await this.armAlarm();
    return n;
  }

  async markSettled(): Promise<void> {
    this.core().markSettled(Date.now());
  }

  override async alarm(): Promise<void> {
    this.alarmArmed = false;
    const core = this.core();
    const name = this.store.loadName();
    const parsed = name ? parseBoardName(name) : null;
    if (!parsed || !core.info.dirty) return;
    const seen = core.info.updatedAt;
    const seenClosed = core.info.closedAt;
    const takenAt = Date.now();
    // Lỗi D1 ném ra để runtime thử lại alarm.
    await writeSnapshot(this.env.DB, parsed.board, parsed.period, core.all(), { updatedAt: seen, closedAt: seenClosed, takenAt }, parsed.worldId);
    if (core.info.updatedAt === seen && core.info.closedAt === seenClosed) core.markSnapshot(takenAt);
    else await this.armAlarm();
  }

  /** Dựng BoardCore lần đầu: mode theo bảng của tên instance (ghi lại tên vì alarm() không có ctx.id.name). */
  private core(): BoardCore {
    if (this.boardCore) return this.boardCore;
    const known = this.ctx.id.name;
    const stored = this.store.loadName();
    if (known && known !== stored) this.store.saveName(known);
    const parsed = parseBoardName(known ?? stored ?? '');
    const mode = parsed ? onlineBoards.boards[parsed.board].mode : 'max';
    this.boardCore = new BoardCore(this.store, mode, onlineBoards.size);
    return this.boardCore;
  }

  private async armAlarm(): Promise<void> {
    if (this.alarmArmed) return;
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + onlineBoards.snapshotMs);
    this.alarmArmed = true;
  }
}
