// Logic của SeasonLeaderboard tách khỏi runtime Workers để test bằng vitest thường (như player-core.ts). SeasonLeaderboard.ts
// chỉ cấp storage (SQLite của DO, board-sql.ts), giờ và alarm chụp D1; mọi quyết định nằm ở đây:
//   - giữ tối đa size người, sắp theo điểm giảm dần rồi at tăng dần (ai đạt trước đứng trên), cuối cùng theo playerId cho tất định;
//   - mode 'max' chỉ nâng khi điểm cao hơn (bằng hay thấp hơn thì chỉ cập nhật tên, avatar, khung), mode 'set' đặt đúng điểm
//     (đấu trường, có thể giảm; điểm giữ nguyên thì at giữ nguyên để không mất chỗ khi hòa);
//   - bảng đầy mà người mới không vượt người cuối thì không vào, vượt thì người cuối bị đẩy ra (xóa khỏi storage);
//   - close() chốt kỳ một lần: bảng thành chỉ đọc, gọi lại trả cùng danh sách, closedAt không đổi.
//   - hero (tướng mạnh nhất của đội kèm điểm, cho Bảng Phong Thần) tính một lần lúc ghi và lúc nạp dòng cũ chưa có, từ team.
// Mọi hàm đồng bộ: DO chạy từng RPC một và không có await giữa đọc và ghi storage.
import { cleanPetInput } from '@nxt/core';
import type { BoardEntry, BoardTeamResponse } from '@nxt/core';
import type { BoardMode } from '@nxt/data';
import { content } from '@nxt/data';
import { powerOf, unitStats } from '@nxt/sim';

export interface BoardSubmit {
  playerId: string;
  name: string;
  avatar?: string;
  frame?: string;
  score: number;
  power?: number;
  /** Đội kèm điểm (đấu trường: đội phòng thủ đã tính chỉ số), để người khác xem và đánh. */
  team?: BoardTeamResponse['team'];
  /** Linh Thú đi kèm team (cleanSubmit kiểm bằng cleanPetInput, hỏng thì bỏ). */
  pet?: BoardTeamResponse['pet'];
  /** Tướng mạnh nhất của team; người gửi không cần điền, cleanSubmit tự tính lại từ team. */
  hero?: string;
  at: number;
}

/** Một dòng đã lưu (BoardSubmit đã làm sạch). */
export type BoardRow = BoardSubmit;

/** Trạng thái chung của bảng (bảng board_meta). */
export interface BoardMeta {
  /** Lúc bảng đổi gần nhất (mili giây), 0 là chưa có ai. */
  updatedAt: number;
  /** Lúc chốt kỳ; 0 là còn mở. */
  closedAt: number;
  /** Lúc đã gửi xong thư thưởng chốt kỳ (settleBoard); 0 là chưa. */
  settledAt: number;
  /** Lúc chụp sang D1 gần nhất. */
  snapshotAt: number;
  /** Có thay đổi chưa chụp sang D1. */
  dirty: boolean;
}

/** Chỗ lưu bền. Bản thật là SqlBoardStore (board-sql.ts), test dùng bản trong bộ nhớ. */
export interface BoardStore {
  loadRows(): BoardRow[];
  saveRow(row: BoardRow): void;
  deleteRow(playerId: string): void;
  loadMeta(): Partial<BoardMeta>;
  saveMeta(meta: BoardMeta): void;
}

/** Kết quả view() cho route: top hiển thị, hạng của tôi, quanh tôi khi tôi ngoài top hiển thị. */
export interface BoardView {
  top: BoardEntry[];
  me: BoardEntry | null;
  around?: BoardEntry[];
  updatedAt: number;
  closedAt: number;
  count: number;
}

const NAME_MAX = 24;
const ID_MAX = 100;
const TEAM_MAX = 10;

/** a đứng trên b: điểm cao hơn, bằng điểm thì đạt trước, cuối cùng theo playerId. */
function before(a: BoardRow, b: BoardRow): boolean {
  if (a.score !== b.score) return a.score > b.score;
  if (a.at !== b.at) return a.at < b.at;
  return a.playerId < b.playerId;
}

const str = (x: unknown, max: number): string | undefined => (typeof x === 'string' && x ? x.slice(0, max) : undefined);

/** Làm sạch BoardSubmit; null nếu thiếu id hay điểm không hợp lệ. */
export function cleanSubmit(e: BoardSubmit): BoardRow | null {
  if (!e || typeof e.playerId !== 'string' || !e.playerId || e.playerId.length > ID_MAX) return null;
  if (typeof e.score !== 'number' || !Number.isFinite(e.score) || e.score < 0) return null;
  if (typeof e.at !== 'number' || !Number.isFinite(e.at)) return null;
  const row: BoardRow = { playerId: e.playerId, name: str(e.name, NAME_MAX) ?? 'Vô Danh', score: e.score, at: e.at };
  const avatar = str(e.avatar, 64);
  const frame = str(e.frame, 64);
  if (avatar) row.avatar = avatar;
  if (frame) row.frame = frame;
  if (typeof e.power === 'number' && Number.isFinite(e.power) && e.power >= 0) row.power = Math.round(e.power);
  if (Array.isArray(e.team) && e.team.length > 0) row.team = e.team.slice(0, TEAM_MAX);
  const pet = row.team ? cleanPetInput(e.pet, { sim: content }) : undefined;
  if (pet) row.pet = pet;
  const hero = heroOfTeam(row.team);
  if (hero) row.hero = hero;
  return row;
}

/** Tướng có lực chiến cao nhất trong đội (bằng nhau thì người đứng trước); tướng lạ bị bỏ qua. */
export function heroOfTeam(team: BoardRow['team']): string | undefined {
  const known = (team ?? []).filter(u => u && typeof u.heroId === 'string' && content.heroes[u.heroId]);
  let best: string | undefined;
  let bestPower = -1;
  for (const u of known) {
    let p: number;
    try { p = powerOf(unitStats(u, known, content)); } catch { continue; }
    if (p > bestPower) { bestPower = p; best = u.heroId; }
  }
  return best;
}

export class BoardCore {
  /** Thứ tự hạng: rows[0] là hạng 1. */
  private rows: BoardRow[];
  private readonly byId = new Map<string, BoardRow>();
  private meta: BoardMeta;

  constructor(private readonly store: BoardStore, private readonly mode: BoardMode, private readonly size: number) {
    this.rows = store.loadRows();
    // Dòng ghi trước khi có trường hero: tính bù trong bộ nhớ (không ghi lại storage).
    for (const r of this.rows) if (!r.hero && r.team?.length) { const h = heroOfTeam(r.team); if (h) r.hero = h; }
    this.rows.sort((a, b) => (before(a, b) ? -1 : 1));
    for (const r of this.rows) this.byId.set(r.playerId, r);
    const m = store.loadMeta();
    this.meta = { updatedAt: m.updatedAt ?? 0, closedAt: m.closedAt ?? 0, settledAt: m.settledAt ?? 0, snapshotAt: m.snapshotAt ?? 0, dirty: m.dirty ?? false };
    // size giảm sau khi đổi số liệu: cắt bớt người cuối.
    while (this.rows.length > size) this.drop(this.rows[this.rows.length - 1]!);
  }

  get count(): number { return this.rows.length; }
  get info(): Readonly<BoardMeta> { return this.meta; }

  /** Ghi điểm; trả hạng sau khi ghi hoặc null (ngoài bảng, bảng đã chốt, dữ liệu sai). */
  submit(e: BoardSubmit, now: number): number | null {
    if (this.meta.closedAt) return null;
    const row = cleanSubmit(e);
    if (!row) return null;
    const old = this.byId.get(row.playerId);
    if (old) {
      if (this.mode === 'max' && row.score <= old.score) {
        // Không nâng điểm: chỉ làm mới hồ sơ hiển thị.
        if (old.name !== row.name || old.avatar !== row.avatar || old.frame !== row.frame) {
          const next: BoardRow = { ...old, name: row.name };
          if (row.avatar) next.avatar = row.avatar; else delete next.avatar;
          if (row.frame) next.frame = row.frame; else delete next.frame;
          this.replace(old, next, now);
        }
        return this.rankOfId(row.playerId);
      }
      if (this.mode === 'set' && row.score === old.score) row.at = old.at;
      this.remove(old);
    } else if (this.rows.length >= this.size && !before(row, this.rows[this.rows.length - 1]!)) {
      return null;
    }
    this.insert(row);
    this.store.saveRow(row);
    while (this.rows.length > this.size) this.drop(this.rows[this.rows.length - 1]!);
    this.touch(now);
    return this.rankOfId(row.playerId);
  }

  top(limit: number): BoardEntry[] {
    return this.slice(0, Math.max(0, Math.floor(limit)));
  }

  rankOf(playerId: string): BoardEntry | null {
    const i = this.indexOf(playerId);
    return i < 0 ? null : entryOf(this.rows[i]!, i);
  }

  /** n người mỗi bên quanh playerId (gồm cả người đó); rỗng nếu không có trong bảng. */
  around(playerId: string, n: number): BoardEntry[] {
    const i = this.indexOf(playerId);
    if (i < 0) return [];
    const k = Math.max(0, Math.floor(n));
    return this.slice(Math.max(0, i - k), i + k + 1);
  }

  /** n người có điểm gần score nhất, bỏ exclude; bằng khoảng cách thì người điểm cao hơn trước. Trả theo thứ hạng. */
  near(score: number, n: number, exclude: readonly string[]): BoardEntry[] {
    const want = Math.max(0, Math.floor(n));
    if (!want || !Number.isFinite(score)) return [];
    const skip = new Set(exclude);
    // rows giảm dần theo điểm: tìm chỗ đầu tiên có điểm nhỏ hơn hoặc bằng score rồi nới hai phía.
    let lo = 0;
    let hi = this.rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.rows[mid]!.score > score) lo = mid + 1; else hi = mid;
    }
    let up = lo - 1;
    let down = lo;
    const picked: number[] = [];
    while (picked.length < want && (up >= 0 || down < this.rows.length)) {
      const du = up >= 0 ? this.rows[up]!.score - score : Infinity;
      const dd = down < this.rows.length ? score - this.rows[down]!.score : Infinity;
      const i = du <= dd ? up-- : down++;
      if (!skip.has(this.rows[i]!.playerId)) picked.push(i);
    }
    return picked.sort((a, b) => a - b).map(i => entryOf(this.rows[i]!, i));
  }

  team(playerId: string): BoardTeamResponse | null {
    const r = this.byId.get(playerId);
    if (!r?.team?.length) return null;
    return { playerId: r.playerId, name: r.name, power: r.power ?? 0, team: r.team, ...(r.pet ? { pet: r.pet } : {}) };
  }

  /** Dữ liệu cho route: top showTop, me, around (n mỗi bên) khi tôi ngoài top hiển thị. */
  view(playerId: string, showTop: number, aroundN: number): BoardView {
    const top = this.top(showTop);
    const me = playerId ? this.rankOf(playerId) : null;
    const out: BoardView = { top, me, updatedAt: this.meta.updatedAt, closedAt: this.meta.closedAt, count: this.rows.length };
    if (me && me.rank > top.length) out.around = this.around(playerId, aroundN);
    return out;
  }

  /** Chốt kỳ (một lần): bảng chỉ đọc, trả danh sách cuối. */
  close(now: number): BoardEntry[] {
    if (!this.meta.closedAt) {
      this.meta = { ...this.meta, closedAt: now, dirty: true };
      this.store.saveMeta(this.meta);
    }
    return this.top(this.rows.length);
  }

  /**
   * Gỡ hẳn những người này khỏi bảng (xóa người chơi ảo). Bảng đã chốt cũng gỡ, để thư thưởng chốt kỳ không gửi tới
   * PlayerActor đã xóa. Trả số dòng đã gỡ; có gỡ thì đánh dấu đổi (alarm chụp lại D1).
   */
  removeIds(playerIds: readonly string[], now: number): number {
    let n = 0;
    for (const id of new Set(playerIds)) {
      const row = this.byId.get(id);
      if (!row) continue;
      this.drop(row);
      n++;
    }
    if (n > 0) this.touch(now);
    return n;
  }

  /** Mọi dòng đã lưu (kèm đội) để gộp sang bảng cùng tên của cụm khác. */
  exportRows(): BoardRow[] {
    return this.rows.map(r => ({ ...r }));
  }

  /**
   * Gộp máy chủ: nhập dòng của bảng cùng tên ở cụm nguồn. Người đã có thì giữ theo luật bảng (max: điểm cao hơn thắng;
   * set: giữ dòng đang có); người mới chèn theo điểm và at gốc, bảng đầy thì cắt người cuối. renames: tên mới theo playerId. Bảng đã
   * chốt thì không nhận. Trả số dòng đã thêm hay nâng. Gọi lại cùng dữ liệu vô hại.
   */
  mergeRows(rows: readonly BoardRow[], renames: Readonly<Record<string, string>>, now: number): number {
    if (this.meta.closedAt) return 0;
    let n = 0;
    for (const raw of rows) {
      const row = cleanSubmit(raw);
      if (!row) continue;
      const newName = renames[row.playerId];
      if (newName) row.name = newName.slice(0, NAME_MAX);
      const old = this.byId.get(row.playerId);
      if (old) {
        if (this.mode === 'set' || row.score <= old.score) continue;
        this.remove(old);
      } else if (this.rows.length >= this.size && !before(row, this.rows[this.rows.length - 1]!)) {
        continue;
      }
      this.insert(row);
      this.store.saveRow(row);
      while (this.rows.length > this.size) this.drop(this.rows[this.rows.length - 1]!);
      n++;
    }
    if (n > 0) this.touch(now);
    return n;
  }

  markSettled(now: number): void {
    if (this.meta.settledAt) return;
    this.meta = { ...this.meta, settledAt: now };
    this.store.saveMeta(this.meta);
  }

  /** Mọi dòng theo hạng (chụp D1). */
  all(): BoardEntry[] {
    return this.top(this.rows.length);
  }

  markSnapshot(now: number): void {
    this.meta = { ...this.meta, snapshotAt: now, dirty: false };
    this.store.saveMeta(this.meta);
  }

  private slice(from: number, to: number): BoardEntry[] {
    return this.rows.slice(from, to).map((r, k) => entryOf(r, from + k));
  }

  private indexOf(playerId: string): number {
    const r = this.byId.get(playerId);
    return r ? this.rows.indexOf(r) : -1;
  }

  private rankOfId(playerId: string): number | null {
    const i = this.indexOf(playerId);
    return i < 0 ? null : i + 1;
  }

  /** Chỗ chèn bằng tìm nhị phân. */
  private insert(row: BoardRow): void {
    let lo = 0;
    let hi = this.rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (before(this.rows[mid]!, row)) lo = mid + 1; else hi = mid;
    }
    this.rows.splice(lo, 0, row);
    this.byId.set(row.playerId, row);
  }

  private remove(row: BoardRow): void {
    const i = this.rows.indexOf(row);
    if (i >= 0) this.rows.splice(i, 1);
    this.byId.delete(row.playerId);
  }

  private replace(old: BoardRow, next: BoardRow, now: number): void {
    const i = this.rows.indexOf(old);
    this.rows[i] = next;
    this.byId.set(next.playerId, next);
    this.store.saveRow(next);
    this.touch(now);
  }

  private drop(row: BoardRow): void {
    this.remove(row);
    this.store.deleteRow(row.playerId);
  }

  private touch(now: number): void {
    this.meta = { ...this.meta, updatedAt: now, dirty: true };
    this.store.saveMeta(this.meta);
  }
}

function entryOf(r: BoardRow, i: number): BoardEntry {
  const e: BoardEntry = { rank: i + 1, playerId: r.playerId, name: r.name, score: r.score, at: r.at };
  if (r.avatar) e.avatar = r.avatar;
  if (r.frame) e.frame = r.frame;
  if (r.power !== undefined) e.power = r.power;
  if (r.hero) e.hero = r.hero;
  return e;
}
