// D1 của Ra Đề (migration 0031). Số liệu ở @nxt/data ugc.json, luật trận ở @nxt/core features/ugc.ts.
//   - Người thử đề được tính (counted) khi không cùng tài khoản, máy, mạng với tác giả hay với người đã thử đề đó trước. Chỉ người
//     được tính mới vào số người thử, tỷ lệ giải, điểm chấm và số báo xấu.
//   - Đề khác SIM_VERSION không hiện ở danh sách, không giải được, không chiếm chỗ đề mở. Cùng SIM_VERSION mà số tướng đổi thì
//     verify chạy lại lời giải mẫu, không thắng nữa là đề hết hạn (state old).
import { SIM_VERSION } from '@nxt/sim';
import { ugcContentKey, ugcSignature, ugcSnapshot, ugcSolves } from '@nxt/core';
import type { Command, GameContent, Slot, UgcItem, UgcList, UgcPage, UgcSnap } from '@nxt/core';
import { ugcData } from '@nxt/data';
import type { UgcTitle } from '@nxt/data';
import type { Env } from '../env';
import { ReferralDb, sourceHashes } from '../referral/store';

const DAY_MS = 86_400_000;
const SOURCE_DAYS = 30;
/** Đề đã gỡ hay hết hạn giữ thêm chừng này ngày để tác giả còn thấy. */
const DEAD_DAYS = 60;
/** Điểm hay kéo về mức giữa khi ít người chấm, để một phiếu 5 không đứng đầu bảng. */
const PRIOR_VOTES = 5;
const PRIOR_FUN = 3;

export interface PuzzleRow {
  id: string;
  owner_id: string;
  server_id: string;
  world_id: string;
  title_a: string;
  title_b: string;
  sim: number;
  data: string;
  solution: string;
  checked: string;
  state: UgcItem['state'];
  created_at: number;
  players: number;
  solves: number;
  raters: number;
  fun_sum: number;
  hard_sum: number;
  score: number;
  reports: number;
}

type ItemRow = Omit<PuzzleRow, 'solution' | 'checked'> & {
  name: string | null; avatar: string | null; frame: string | null; tried: number; solved: number; rated: number; reported: number; picked: number;
};

const ITEM_COLS = `p.id, p.owner_id, p.title_a, p.title_b, p.sim, p.data, p.state, p.created_at, p.players, p.raters, p.fun_sum, p.hard_sum,
  c.name, c.avatar, c.frame,
  EXISTS (SELECT 1 FROM ugc_plays x WHERE x.puzzle_id = p.id AND x.player_id = ?1) AS tried,
  EXISTS (SELECT 1 FROM ugc_plays x WHERE x.puzzle_id = p.id AND x.player_id = ?1 AND x.solved_at > 0) AS solved,
  EXISTS (SELECT 1 FROM ugc_rates x WHERE x.puzzle_id = p.id AND x.player_id = ?1) AS rated,
  EXISTS (SELECT 1 FROM ugc_reports x WHERE x.puzzle_id = p.id AND x.reporter_id = ?1) AS reported,
  EXISTS (SELECT 1 FROM ugc_picks x WHERE x.puzzle_id = p.id AND x.state = 'live') AS picked`;
const ITEM_FROM = 'FROM ugc_puzzles p LEFT JOIN player_card c ON c.player_id = p.owner_id';
const NOT_BLOCKED = `NOT EXISTS (SELECT 1 FROM friend_blocks b WHERE (b.player_id = ?1 AND b.blocked_id = p.owner_id)
  OR (b.player_id = p.owner_id AND b.blocked_id = ?1))`;

const avg = (sum: number, n: number): number => (n > 0 ? Math.round((sum / n) * 10) / 10 : 0);

/** Đội giữ đề và rổ tướng rút từ bản chụp, chỉ tướng và ô. */
export function lineupOf(snap: UgcSnap): { defense: Slot[]; basket: string[] } {
  return { defense: snap.right.units.map(u => ({ heroId: u.heroId, cell: u.cell })), basket: snap.pool.map(u => u.heroId) };
}

function toItem(r: ItemRow, me: string): UgcItem {
  return {
    id: r.id, title: [r.title_a, r.title_b], at: r.created_at,
    owner: { id: r.owner_id, name: r.name ?? '', ...(r.avatar ? { avatar: r.avatar } : {}), ...(r.frame ? { frame: r.frame } : {}) },
    ...lineupOf(JSON.parse(r.data) as UgcSnap),
    players: r.players, fun: avg(r.fun_sum, r.raters), hard: avg(r.hard_sum, r.raters), own: r.owner_id === me,
    solved: !!r.solved, tried: !!r.tried, rated: !!r.rated, reported: !!r.reported, picked: !!r.picked,
    state: r.state === 'open' && r.sim !== SIM_VERSION ? 'old' : r.state
  };
}

export const newPuzzleId = (): string => [...crypto.getRandomValues(new Uint8Array(8))].map(n => n.toString(16).padStart(2, '0')).join('');

/** Việc ghi của hook, chạy lại được: đăng đề, lượt thử đầu, lượt giải đầu. */
export type UgcWrite =
  | { k: 'post'; id: string; cmd: Extract<Command, { kind: 'ugc_puzzle_post' }>; world: string; server: string; at: number }
  | { k: 'play' | 'solve'; id: string; server: string; at: number };

export class UgcDb {
  constructor(private readonly db: D1Database, private readonly now: number) {}

  async openCount(owner: string): Promise<number> {
    return (await this.db.prepare("SELECT COUNT(*) AS n FROM ugc_puzzles WHERE owner_id = ?1 AND sim = ?2 AND state IN ('open', 'hidden')")
      .bind(owner, SIM_VERSION).first<{ n: number }>())?.n ?? 0;
  }

  async hasSame(sig: string, world: string): Promise<boolean> {
    return !!(await this.db.prepare("SELECT 1 AS x FROM ugc_puzzles WHERE sig = ?1 AND world_id = ?2 AND sim = ?3 AND state IN ('open', 'hidden') LIMIT 1")
      .bind(sig, world, SIM_VERSION).first());
  }

  async row(id: string): Promise<PuzzleRow | null> {
    return this.db.prepare('SELECT * FROM ugc_puzzles WHERE id = ?1').bind(id).first<PuzzleRow>();
  }

  async insert(owner: string, w: Extract<UgcWrite, { k: 'post' }>, content: GameContent): Promise<void> {
    const snap = ugcSnapshot(w.cmd, content);
    await this.db.prepare(`INSERT OR IGNORE INTO ugc_puzzles
      (id, owner_id, server_id, world_id, title_a, title_b, sim, sig, data, solution, checked, created_at, score)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`)
      .bind(w.id, owner, w.server, w.world, w.cmd.title[0], w.cmd.title[1], snap.sim, ugcSignature(w.cmd), JSON.stringify(snap),
        JSON.stringify(w.cmd.solution.map(s => ({ heroId: s.heroId, cell: s.cell }))), ugcContentKey(content), w.at, PRIOR_FUN).run();
  }

  /** Đề còn giải được với bản game này; số tướng đổi từ lần soát trước thì chạy lại lời giải mẫu. */
  async verify(r: PuzzleRow, content: GameContent): Promise<boolean> {
    if (r.state !== 'open' || r.sim !== SIM_VERSION) return false;
    const key = ugcContentKey(content);
    if (r.checked === key) return true;
    let good = false;
    try {
      good = ugcSolves(JSON.parse(r.data) as UgcSnap, JSON.parse(r.solution) as Slot[], content);
    } catch (e) {
      console.warn(`ugc ${r.id}: ${String(e)}`);
    }
    await this.db.prepare(`UPDATE ugc_puzzles SET checked = ?2, state = CASE WHEN ?3 = 1 THEN state ELSE 'old' END WHERE id = ?1`)
      .bind(r.id, key, good ? 1 : 0).run();
    return good;
  }

  async solved(id: string, player: string): Promise<boolean> {
    return !!(await this.db.prepare('SELECT 1 AS x FROM ugc_plays WHERE puzzle_id = ?1 AND player_id = ?2 AND solved_at > 0').bind(id, player).first());
  }

  /** Ghi lượt thử đầu tiên; các lần sau không đổi gì. */
  async play(env: Env, id: string, player: string, server: string, at: number): Promise<void> {
    if (await this.db.prepare('SELECT 1 AS x FROM ugc_plays WHERE puzzle_id = ?1 AND player_id = ?2').bind(id, player).first()) return;
    const p = await this.db.prepare('SELECT owner_id FROM ugc_puzzles WHERE id = ?1').bind(id).first<{ owner_id: string }>();
    if (!p || p.owner_id === player) return;
    const marks = async (who: string) => {
      const ref = new ReferralDb(this.db, this.now);
      const user = await ref.userOf(who);
      const known = await ref.knownMarks(user);
      return { user, hashes: await sourceHashes(env, { ips: known.ips, devices: [...known.devices, `user:${user}`] }) };
    };
    const [mine, author] = [await marks(player), await marks(p.owner_id)];
    const same = mine.user === author.user || mine.hashes.some(h => author.hashes.includes(h)) || !!(await this.db.prepare(
      'SELECT 1 AS x FROM ugc_sources WHERE puzzle_id = ?1 AND player_id <> ?2 AND hash IN (SELECT value FROM json_each(?3)) LIMIT 1'
    ).bind(id, player, JSON.stringify(mine.hashes)).first());
    await this.db.batch([
      this.db.prepare('INSERT OR IGNORE INTO ugc_plays (puzzle_id, player_id, server_id, counted, first_at) VALUES (?1, ?2, ?3, ?4, ?5)')
        .bind(id, player, server, same ? 0 : 1, at),
      ...mine.hashes.map(h => this.db.prepare('INSERT OR IGNORE INTO ugc_sources (puzzle_id, player_id, hash, server_id, at) VALUES (?1, ?2, ?3, ?4, ?5)')
        .bind(id, player, h, server, at)),
      this.recount([id])
    ]);
  }

  async solve(id: string, player: string, at: number): Promise<void> {
    await this.db.batch([
      this.db.prepare('UPDATE ugc_plays SET solved_at = ?3 WHERE puzzle_id = ?1 AND player_id = ?2 AND solved_at = 0').bind(id, player, at),
      this.recount([id])
    ]);
  }

  /** Tính lại cột đếm của các đề; đủ người báo thì ẩn. */
  recount(ids: readonly string[]): D1PreparedStatement {
    const voter = 'JOIN ugc_plays y ON y.puzzle_id = r.puzzle_id AND y.counted = 1 AND y.player_id =';
    const rates = (col: string) => `(SELECT ${col} FROM ugc_rates r ${voter} r.player_id WHERE r.puzzle_id = ugc_puzzles.id)`;
    const reports = `(SELECT COUNT(*) FROM ugc_reports r ${voter} r.reporter_id WHERE r.puzzle_id = ugc_puzzles.id AND r.at > ugc_puzzles.reviewed_at)`;
    return this.db.prepare(`UPDATE ugc_puzzles SET
      players = (SELECT COUNT(*) FROM ugc_plays y WHERE y.puzzle_id = ugc_puzzles.id AND y.counted = 1),
      solves = (SELECT COUNT(*) FROM ugc_plays y WHERE y.puzzle_id = ugc_puzzles.id AND y.counted = 1 AND y.solved_at > 0),
      raters = ${rates('COUNT(*)')}, fun_sum = ${rates('COALESCE(SUM(r.fun), 0)')}, hard_sum = ${rates('COALESCE(SUM(r.hard), 0)')},
      score = ${rates(`(COALESCE(SUM(r.fun), 0) + ${PRIOR_FUN * PRIOR_VOTES}.0) / (COUNT(*) + ${PRIOR_VOTES})`)},
      reports = ${reports},
      state = CASE WHEN state = 'open' AND ${reports} >= ${ugcData.reportHide} THEN 'hidden' ELSE state END
      WHERE id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(ids));
  }

  /** false là đã chấm trước đó. */
  async rate(id: string, player: string, server: string, fun: number, hard: number): Promise<boolean> {
    const [ins] = await this.db.batch([
      this.db.prepare('INSERT OR IGNORE INTO ugc_rates (puzzle_id, player_id, server_id, fun, hard, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
        .bind(id, player, server, fun, hard, this.now),
      this.recount([id])
    ]);
    return (ins?.meta.changes ?? 0) > 0;
  }

  async report(id: string, player: string, server: string, reason: string): Promise<boolean> {
    const [ins] = await this.db.batch([
      this.db.prepare('INSERT OR IGNORE INTO ugc_reports (puzzle_id, reporter_id, server_id, reason, at) VALUES (?1, ?2, ?3, ?4, ?5)')
        .bind(id, player, server, reason, this.now),
      this.recount([id])
    ]);
    return (ins?.meta.changes ?? 0) > 0;
  }

  async close(id: string, owner: string): Promise<boolean> {
    const r = await this.db.prepare("UPDATE ugc_puzzles SET state = 'closed' WHERE id = ?1 AND owner_id = ?2 AND state IN ('open', 'old')").bind(id, owner).run();
    return (r.meta.changes ?? 0) > 0;
  }

  async item(id: string, me: string, world: string): Promise<UgcItem | null> {
    const r = await this.db.prepare(`SELECT ${ITEM_COLS} ${ITEM_FROM} WHERE p.id = ?2 AND p.world_id = ?3`).bind(me, id, world).first<ItemRow>();
    return r ? toItem(r, me) : null;
  }

  async mine(me: string): Promise<UgcItem[]> {
    const { results } = await this.db.prepare(`SELECT ${ITEM_COLS} ${ITEM_FROM} WHERE p.owner_id = ?1 AND p.state <> 'closed'
      ORDER BY p.created_at DESC LIMIT 30`).bind(me).all<ItemRow>();
    return results.map(r => toItem(r, me));
  }

  async list(tab: UgcList, page: number, me: string, world: string): Promise<UgcPage> {
    const size = ugcData.pageSize;
    const base = `p.world_id = ?2 AND p.state = 'open' AND p.sim = ?3 AND ${NOT_BLOCKED}`;
    const tail = 'LIMIT ?4 OFFSET ?5';
    const sql = {
      new: `SELECT ${ITEM_COLS} ${ITEM_FROM} WHERE ${base} ORDER BY p.created_at DESC, p.id ${tail}`,
      hot: `SELECT ${ITEM_COLS} ${ITEM_FROM} WHERE ${base} ORDER BY p.score DESC, p.created_at DESC, p.id ${tail}`,
      friends: `SELECT ${ITEM_COLS} ${ITEM_FROM} WHERE ${base} AND p.owner_id IN (SELECT friend_id FROM friends WHERE player_id = ?1)
        ORDER BY p.created_at DESC, p.id ${tail}`,
      pick: `SELECT ${ITEM_COLS} ${ITEM_FROM} JOIN ugc_picks k ON k.puzzle_id = p.id AND k.state = 'live' AND k.week =
        (SELECT MAX(week) FROM ugc_picks WHERE world_id = ?2 AND state = 'live') WHERE ${base} ORDER BY k.rank, p.id ${tail}`
    }[tab];
    const { results } = await this.db.prepare(sql).bind(me, world, SIM_VERSION, size + 1, page * size).all<ItemRow>();
    return { items: results.slice(0, size).map(r => toItem(r, me)), more: results.length > size && page + 1 < ugcData.maxPage };
  }
}

/** Xóa tài khoản: gỡ đề của người đó kèm mọi lượt chơi, và lượt giải, chấm, báo xấu của họ ở đề người khác. */
export async function removeUgcRows(db: D1Database, id: string): Promise<void> {
  const { results } = await db.prepare('SELECT puzzle_id AS id FROM ugc_plays WHERE player_id = ?1').bind(id).all<{ id: string }>();
  const own = 'puzzle_id IN (SELECT id FROM ugc_puzzles WHERE owner_id = ?1)';
  await db.batch([
    db.prepare(`DELETE FROM ugc_rates WHERE player_id = ?1 OR ${own}`).bind(id),
    db.prepare(`DELETE FROM ugc_reports WHERE reporter_id = ?1 OR ${own}`).bind(id),
    db.prepare(`DELETE FROM ugc_plays WHERE player_id = ?1 OR ${own}`).bind(id),
    db.prepare(`DELETE FROM ugc_sources WHERE player_id = ?1 OR ${own}`).bind(id),
    db.prepare('DELETE FROM ugc_picks WHERE owner_id = ?1').bind(id),
    db.prepare('DELETE FROM ugc_puzzles WHERE owner_id = ?1').bind(id),
    new UgcDb(db, 0).recount(results.map(r => r.id))
  ]);
}

/** Dọn hằng ngày: đề đã gỡ hay hết hạn lâu, dòng của đề không còn, dấu nguồn cũ. */
export async function purgeUgc(db: D1Database, now: number): Promise<number> {
  const gone = 'puzzle_id NOT IN (SELECT id FROM ugc_puzzles)';
  const res = await db.batch([
    db.prepare("DELETE FROM ugc_puzzles WHERE (state IN ('closed', 'old') OR sim <> ?1) AND created_at < ?2").bind(SIM_VERSION, now - DEAD_DAYS * DAY_MS),
    ...['ugc_plays', 'ugc_rates', 'ugc_reports', 'ugc_picks'].map(t => db.prepare(`DELETE FROM ${t} WHERE ${gone}`)),
    db.prepare(`DELETE FROM ugc_sources WHERE at < ?1 OR ${gone}`).bind(now - SOURCE_DAYS * DAY_MS)
  ]);
  return res[0]?.meta.changes ?? 0;
}

export const titleOf = (r: Pick<PuzzleRow, 'title_a' | 'title_b'>): UgcTitle => [r.title_a, r.title_b];
