// Lõi đồng bộ của SummitActor: bảng SQLite và luật một tuần giải. Mọi hàm ở đây đồng bộ (sql.exec
// của DO), nên đọc và ghi không bị chen giữa; việc cần await (đọc ladder, gửi thư, tin chat) nằm ở objects/SummitActor.ts.
// Nhánh đấu (chia bảng, trận vòng bảng, xếp hạng bảng, cây loại trực tiếp, vòng xa nhất, thưởng) là hàm của @nxt/data summit.ts.
// Bảng SQLite:
//   sm_meta     (k, v): week, gen (thế hệ, tăng khi dev quay về idle), salt (bí mật seed trận, sinh lúc chốt), locked, locked_at,
//               champion (hạt giống), settled (đã xếp thư thưởng vòng), announced (đã báo chat), chained (đã đánh thức tuần sau).
//   sm_entrants (seed, player_id, json): người vào giải lúc chốt (SummitEntrant), seed 0 là hạng Đấu trường cao nhất.
//   sm_matches  (id, stage, ord, a, b, at, predict_until, winner, wins, games, stats, played_at): trận theo thứ tự ord; vòng bảng
//               dựng lúc chốt, vòng loại trực tiếp dựng khi vòng trước xong. games là đầu vào sim từng ván để xem lại, stats là
//               kết quả từng ván (SummitGameResult).
//   sm_preds    (player_id, match_id, pick, amount, at, correct, payout): dự đoán; pick 0 là bên a, 1 là bên b.
//   sm_mail     (player_id, mail_id, mail, due_at, tries): hàng thư chờ gửi (thưởng dự đoán, thưởng vòng).
// mailId: thưởng dự đoán `summit:p:<tuần>:<id trận>`, thưởng vòng `summit:<tuần>`; thế hệ > 0 thì thêm `~<gen>`.
import type { SummitBracket, SummitEntrant, SummitMatch, SummitPhase, SummitPrediction } from '@nxt/core';
import {
  SUMMIT_KNOCKOUT, summitData, summitGroupId, summitGroupMatches, summitGroups, summitKnockout, summitNextRound, summitPayout,
  summitReached, summitReward, summitSchedule, summitStandings
} from '@nxt/data';
import type { SummitData, SummitGameResult, SummitKnockoutStage, SummitMatchPlan, SummitSchedule, SummitStage } from '@nxt/data';
import type { BattleInput } from '@nxt/sim';
import type { SystemMail } from '../mail';
import { STAGE_NAME } from './plan';
import type { MatchResult } from './plan';

export const MAIL_SOURCE = 'summit';

export type MatchRow = {
  id: string;
  stage: SummitStage;
  ord: number;
  a: number;
  b: number;
  at: number;
  predict_until: number;
  winner: number | null;
  wins: string | null;
  games: string | null;
  stats: string | null;
  played_at: number | null;
};

type PredRow = {
  player_id: string;
  match_id: string;
  pick: number;
  amount: number;
  at: number;
  correct: number | null;
  payout: number;
};

export type MailRow = {
  player_id: string;
  mail_id: string;
  mail: string;
  due_at: number;
  tries: number;
};

export interface PredictCheck {
  id: string;
  open: boolean;
  placed: boolean;
  /** Người hỏi là một bên của trận (chỉ có khi true; open cũng false). */
  own?: boolean;
}

export type PredictOp = { ok: true; prediction: SummitPrediction } | { ok: false; error: string };

/** Thứ tự chạy: vòng bảng theo thứ tự summitGroupMatches, loại trực tiếp theo vòng rồi số trận. */
const ordOf = (stage: SummitStage, i: number): number =>
  (stage === 'group' ? i : (SUMMIT_KNOCKOUT.indexOf(stage as SummitKnockoutStage) + 1) * 1000 + i);

const shortDay = (day: string): string => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

export class SummitCore {
  private weekMem = '';

  constructor(private readonly sql: SqlStorage, private readonly d: SummitData = summitData) {
    sql.exec('CREATE TABLE IF NOT EXISTS sm_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS sm_entrants (seed INTEGER PRIMARY KEY, player_id TEXT, json TEXT NOT NULL)');
    sql.exec(`CREATE TABLE IF NOT EXISTS sm_matches (id TEXT PRIMARY KEY, stage TEXT NOT NULL, ord INTEGER NOT NULL, a INTEGER NOT NULL,
      b INTEGER NOT NULL, at INTEGER NOT NULL, predict_until INTEGER NOT NULL, winner INTEGER, wins TEXT, games TEXT, stats TEXT, played_at INTEGER)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS sm_preds (player_id TEXT NOT NULL, match_id TEXT NOT NULL, pick INTEGER NOT NULL, amount INTEGER NOT NULL,
      at INTEGER NOT NULL, correct INTEGER, payout INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, match_id))`);
    sql.exec('CREATE INDEX IF NOT EXISTS sm_preds_match ON sm_preds (match_id)');
    sql.exec(`CREATE TABLE IF NOT EXISTS sm_mail (player_id TEXT NOT NULL, mail_id TEXT NOT NULL, mail TEXT NOT NULL, due_at INTEGER NOT NULL,
      tries INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, mail_id))`);
  }

  // Meta

  meta(k: string): string | null {
    return this.sql.exec<{ v: string }>('SELECT v FROM sm_meta WHERE k = ?', k).toArray()[0]?.v ?? null;
  }

  setMeta(k: string, v: string | number): void {
    this.sql.exec('INSERT OR REPLACE INTO sm_meta (k, v) VALUES (?, ?)', k, String(v));
  }

  /** Dùng tuần week cho lần gọi này mà không ghi gì (đọc tuần chưa có giải); tuần khác tuần đã gắn thì ném. */
  use(week: string): void {
    const cur = this.meta('week');
    if (cur !== null && cur !== week) throw new Error(`SummitActor của tuần ${cur} bị gọi cho tuần ${week}`);
    this.weekMem = week;
  }

  /** Gắn tuần cho instance (ghi meta, trước mọi việc ghi). */
  bind(week: string): void {
    this.use(week);
    if (this.meta('week') === null) this.setMeta('week', week);
  }

  get bound(): boolean { return this.meta('week') !== null; }
  get week(): string { return this.meta('week') ?? this.weekMem; }
  get gen(): number { return Number(this.meta('gen') ?? 0); }
  get salt(): string { return this.meta('salt') ?? ''; }
  get locked(): boolean { return this.meta('locked') === '1'; }
  get champion(): number | null {
    const c = this.meta('champion');
    return c === null ? null : Number(c);
  }

  schedule(): SummitSchedule { return summitSchedule(this.week, this.d); }

  private genTag(): string { return this.gen > 0 ? `~${this.gen}` : ''; }

  // Người và trận

  entrants(): SummitEntrant[] {
    return this.sql.exec<{ json: string }>('SELECT json FROM sm_entrants ORDER BY seed').toArray().map(r => JSON.parse(r.json) as SummitEntrant);
  }

  entrant(seed: number): SummitEntrant | null {
    const r = this.sql.exec<{ json: string }>('SELECT json FROM sm_entrants WHERE seed = ?', seed).toArray()[0];
    return r ? (JSON.parse(r.json) as SummitEntrant) : null;
  }

  seedOf(playerId: string): number | null {
    if (!playerId) return null;
    const r = this.sql.exec<{ seed: number }>('SELECT seed FROM sm_entrants WHERE player_id = ?', playerId).toArray()[0];
    return r ? r.seed : null;
  }

  entrantCount(): number {
    return this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM sm_entrants').toArray()[0]?.n ?? 0;
  }

  matches(): MatchRow[] {
    return this.sql.exec<MatchRow>('SELECT * FROM sm_matches ORDER BY ord').toArray();
  }

  match(id: string): MatchRow | null {
    return this.sql.exec<MatchRow>('SELECT * FROM sm_matches WHERE id = ?', id).toArray()[0] ?? null;
  }

  private insertPlans(plans: readonly SummitMatchPlan[]): void {
    plans.forEach((p, i) => {
      this.sql.exec('INSERT OR IGNORE INTO sm_matches (id, stage, ord, a, b, at, predict_until) VALUES (?, ?, ?, ?, ?, ?, ?)',
        p.id, p.stage, ordOf(p.stage, i), p.a, p.b, p.at, p.predictUntil);
    });
  }

  /** Chốt người vào giải: ghi entrants (đã xếp theo hạng), salt của tuần, dựng trận vòng bảng. */
  lock(entrants: readonly SummitEntrant[], salt: string, now: number): void {
    if (this.locked) return;
    entrants.forEach((e, i) => {
      const x: SummitEntrant = { ...e, seed: i };
      this.sql.exec('INSERT OR REPLACE INTO sm_entrants (seed, player_id, json) VALUES (?, ?, ?)', i, x.playerId ?? null, JSON.stringify(x));
    });
    this.setMeta('salt', salt);
    this.insertPlans(summitGroupMatches(this.week, summitGroups(entrants.length, this.d), this.d));
    this.setMeta('locked', 1);
    this.setMeta('locked_at', now);
  }

  /** Trận chưa đánh tới giờ (stages: bản dev chạy mọi trận của các vòng này bất kể giờ), theo thứ tự chạy. */
  due(now: number, limit: number, stages?: ReadonlySet<SummitStage>): MatchRow[] {
    const rows = this.sql.exec<MatchRow>('SELECT * FROM sm_matches WHERE winner IS NULL ORDER BY ord').toArray();
    return rows.filter(r => r.at <= now || (stages?.has(r.stage) ?? false)).slice(0, limit);
  }

  /** Giờ trận chưa đánh sớm nhất (null là không còn). */
  nextMatchAt(): number | null {
    return this.sql.exec<{ at: number | null }>('SELECT MIN(at) AS at FROM sm_matches WHERE winner IS NULL').toArray()[0]?.at ?? null;
  }

  /** Ghi kết quả một trận và chốt dự đoán của trận đó (xếp thư thưởng cho người đoán đúng). */
  record(m: MatchRow, res: MatchResult, now: number): void {
    if (m.winner !== null) return;
    const stats: SummitGameResult[] = res.games.map(g => g.result);
    const games = res.games.map(g => ({ input: g.input, winner: g.result.winner }));
    this.sql.exec('UPDATE sm_matches SET winner = ?, wins = ?, games = ?, stats = ?, played_at = ? WHERE id = ? AND winner IS NULL',
      res.winner, JSON.stringify(res.wins), JSON.stringify(games), JSON.stringify(stats), now, m.id);
    const side = res.winner === m.a ? 0 : 1;
    for (const p of this.sql.exec<PredRow>('SELECT * FROM sm_preds WHERE match_id = ? AND correct IS NULL', m.id).toArray()) {
      this.settlePred(p, m, side, now);
    }
    if (m.stage === 'final') this.setMeta('champion', res.winner);
  }

  private settlePred(p: PredRow, m: MatchRow, side: number, now: number): void {
    const correct = p.pick === side;
    const payout = summitPayout(p.amount, correct, this.d);
    this.sql.exec('UPDATE sm_preds SET correct = ?, payout = ? WHERE player_id = ? AND match_id = ?', correct ? 1 : 0, payout, p.player_id, p.match_id);
    if (payout <= 0) return;
    const mailId = `summit:p:${this.week}:${m.id}${this.genTag()}`;
    const ea = this.entrant(m.a)?.name ?? 'bên trái';
    const eb = this.entrant(m.b)?.name ?? 'bên phải';
    const win = side === 0 ? ea : eb;
    this.queueMail(p.player_id, {
      mailId, source: MAIL_SOURCE, title: 'Giải Đỉnh Cao: đoán trúng',
      body: `Trận ${ea} gặp ${eb} đã có kết quả: ${win} thắng. Bạn đoán đúng, nhận lại ${payout} xu dự đoán.`,
      reward: [{ item: this.d.predict.currency, qty: payout }], expireDays: 7
    }, now);
  }

  private plansOf(stage: SummitStage): SummitMatchPlan[] {
    return this.sql.exec<MatchRow>('SELECT * FROM sm_matches WHERE stage = ? ORDER BY ord', stage).toArray().map(toMatch);
  }

  private groupResults(): SummitGameResult[] {
    return this.sql.exec<{ stats: string }>("SELECT stats FROM sm_matches WHERE stage = 'group' AND winner IS NOT NULL").toArray()
      .flatMap(r => JSON.parse(r.stats) as SummitGameResult[]);
  }

  /** Bảng và xếp hạng hiện tại. */
  groups(): SummitBracket['groups'] {
    const results = this.groupResults();
    return summitGroups(this.entrantCount(), this.d).map((members, i) => ({
      id: summitGroupId(i), members,
      standings: summitStandings(members, results).map(s => ({ seed: s.seed, wins: s.wins, losses: s.losses }))
    }));
  }

  /** Dựng vòng kế khi vòng trước xong; trả vòng vừa dựng (null là không có gì để dựng). */
  buildNext(): SummitStage | null {
    if (!this.locked) return null;
    const ko = SUMMIT_KNOCKOUT.filter(s => this.plansOf(s).length);
    if (!ko.length) {
      const g = this.plansOf('group');
      if (!g.length || g.some(m => m.winner === null)) return null;
      const results = this.groupResults();
      const standings = summitGroups(this.entrantCount(), this.d).map(members => summitStandings(members, results).map(s => s.seed));
      const plans = summitKnockout(standings, this.week, this.d);
      if (!plans.length) return null;
      this.insertPlans(plans);
      return plans[0]!.stage;
    }
    const plans = summitNextRound(this.plansOf(ko.at(-1)!), this.week, this.d);
    if (!plans.length) return null;
    this.insertPlans(plans);
    return plans[0]!.stage;
  }

  /** Vòng xa nhất của hạt giống seed (null là không có trong giải). */
  reached(seed: number): SummitStage | null {
    if (!this.entrant(seed)) return null;
    return summitReached(seed, this.matches());
  }

  /** Giai đoạn theo tiến độ trận đã đánh (SummitActor gộp với giai đoạn theo giờ). */
  progress(): SummitPhase {
    if (!this.locked) return 'idle';
    if (this.champion !== null) return 'done';
    const played = new Set(this.sql.exec<{ stage: SummitStage }>('SELECT DISTINCT stage FROM sm_matches WHERE winner IS NOT NULL').toArray().map(r => r.stage));
    if (played.has('semi') || played.has('final')) return 'final';
    if (played.has('top32') || played.has('top16') || played.has('quarter')) return 'knockout';
    if (played.has('group')) return 'groups';
    return 'locked';
  }

  bracket(): SummitBracket {
    return {
      week: this.week, entrants: this.entrants(), groups: this.locked ? this.groups() : [],
      matches: this.matches().map(toMatch), champion: this.champion
    };
  }

  replay(id: string): { match: SummitMatch; games: Array<{ input: BattleInput; winner: number }> } | null {
    const m = this.match(id);
    if (!m || m.winner === null || !m.games) return null;
    return { match: toMatch(m), games: JSON.parse(m.games) as Array<{ input: BattleInput; winner: number }> };
  }

  // Dự đoán

  checkPredict(playerId: string, matchId: string, now: number): PredictCheck | null {
    const m = this.match(matchId);
    if (!m) return null;
    const placed = this.sql.exec('SELECT 1 AS x FROM sm_preds WHERE player_id = ? AND match_id = ?', playerId, matchId).toArray().length > 0;
    // Ghép: người là một bên của trận thì không được đoán trận đó (coi như hết nhận).
    const own = this.sql.exec('SELECT 1 AS x FROM sm_entrants WHERE player_id = ? AND seed IN (?, ?)', playerId, m.a, m.b).toArray().length > 0;
    return { id: m.id, open: !own && m.winner === null && now < m.predict_until, placed, ...(own ? { own: true } : {}) };
  }

  /**
   * Ghi dự đoán đã được core chấp nhận (hook publish). at là giờ lúc hook prepare kiểm (trận còn nhận lúc đó); trận đã đánh trong
   * lúc chờ thì chốt ngay theo kết quả. Đặt trùng thì giữ bản cũ.
   */
  predict(playerId: string, matchId: string, pick: number, amount: number, at: number, now: number): PredictOp {
    const m = this.match(matchId);
    if (!m) return { ok: false, error: 'Không có trận này' };
    if (!(pick === 0 || pick === 1)) return { ok: false, error: 'Bên chọn không hợp lệ' };
    if (!Number.isInteger(amount) || amount <= 0) return { ok: false, error: 'Số xu không hợp lệ' };
    if (!(at < m.predict_until)) return { ok: false, error: 'Trận đã hết giờ nhận dự đoán' };
    const get = () => this.sql.exec<PredRow>('SELECT * FROM sm_preds WHERE player_id = ? AND match_id = ?', playerId, matchId).toArray()[0];
    if (!get()) {
      this.sql.exec('INSERT INTO sm_preds (player_id, match_id, pick, amount, at) VALUES (?, ?, ?, ?, ?)', playerId, matchId, pick, amount, at);
      if (m.winner !== null) this.settlePred(get()!, m, m.winner === m.a ? 0 : 1, now);
    }
    return { ok: true, prediction: toPred(get()!) };
  }

  predictions(playerId: string): SummitPrediction[] {
    return this.sql.exec<PredRow>('SELECT * FROM sm_preds WHERE player_id = ? ORDER BY at', playerId).toArray().map(toPred);
  }

  predCount(): number {
    return this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM sm_preds').toArray()[0]?.n ?? 0;
  }

  /** Trận còn nhận dự đoán (lịch người ảo). */
  openMatches(now: number): MatchRow[] {
    return this.sql.exec<MatchRow>('SELECT * FROM sm_matches WHERE winner IS NULL AND predict_until > ? ORDER BY ord', now).toArray();
  }

  // Thưởng vòng

  /** Xếp thư thưởng vòng cho mọi người thật khi có nhà vô địch (một lần). Trả số thư. */
  settle(now: number): number {
    if (this.champion === null || this.meta('settled') === '1') return 0;
    const mailId = `summit:${this.week}${this.genTag()}`;
    const matches = this.matches();
    let n = 0;
    for (const e of this.entrants()) {
      if (!e.playerId || e.bot) continue;
      const stage = summitReached(e.seed, matches);
      const reward = summitReward(stage, this.d);
      if (!reward.length) continue;
      this.queueMail(e.playerId, {
        mailId, source: MAIL_SOURCE, title: `Giải Đỉnh Cao tuần ${shortDay(this.week)}: ${STAGE_NAME[stage]}`,
        body: stage === 'champion'
          ? 'Bạn vô địch Giải Đỉnh Cao tuần này. Khung Vô Địch Tuần và phần thưởng gửi kèm thư này.'
          : `Bạn dừng ở ${STAGE_NAME[stage]} Giải Đỉnh Cao tuần này. Phần thưởng gửi kèm thư này.`,
        reward, expireDays: 7
      }, now);
      n++;
    }
    this.setMeta('settled', 1);
    return n;
  }

  /**
   * Xóa mức nhân vật của máy chủ đã gộp: nhân vật ids không còn. Suất trong giải giữ nguyên ảnh chụp đội để nhánh đấu
   * không vỡ nhưng thành suất bot (không nhận thư thưởng vòng); bỏ dự đoán và thư đang chờ của họ. Trả số dòng đã đổi.
   */
  forget(ids: readonly string[]): number {
    if (!ids.length) return 0;
    const list = JSON.stringify(ids);
    let n = 0;
    const rows = this.sql.exec<{ seed: number; json: string }>(
      'SELECT seed, json FROM sm_entrants WHERE player_id IN (SELECT value FROM json_each(?))', list
    ).toArray();
    for (const r of rows) {
      const x = JSON.parse(r.json) as SummitEntrant;
      delete x.playerId;
      x.bot = true;
      this.sql.exec('UPDATE sm_entrants SET player_id = NULL, json = ? WHERE seed = ?', JSON.stringify(x), r.seed);
      n++;
    }
    n += this.sql.exec('DELETE FROM sm_preds WHERE player_id IN (SELECT value FROM json_each(?))', list).rowsWritten;
    n += this.sql.exec('DELETE FROM sm_mail WHERE player_id IN (SELECT value FROM json_each(?))', list).rowsWritten;
    return n;
  }

  // Thư

  queueMail(playerId: string, mail: SystemMail, now: number): void {
    this.sql.exec('INSERT OR IGNORE INTO sm_mail (player_id, mail_id, mail, due_at) VALUES (?, ?, ?, ?)', playerId, mail.mailId, JSON.stringify(mail), now);
  }

  mailDue(now: number, limit: number): MailRow[] {
    return this.sql.exec<MailRow>('SELECT * FROM sm_mail WHERE due_at <= ? ORDER BY due_at LIMIT ?', now, limit).toArray();
  }

  mailDone(playerId: string, mailId: string): void {
    this.sql.exec('DELETE FROM sm_mail WHERE player_id = ? AND mail_id = ?', playerId, mailId);
  }

  mailRetry(r: MailRow, at: number, maxTries: number): void {
    if (r.tries + 1 >= maxTries) {
      console.error(`summit: bỏ thư ${r.mail_id} cho ${r.player_id} sau ${r.tries + 1} lần lỗi`);
      this.mailDone(r.player_id, r.mail_id);
      return;
    }
    this.sql.exec('UPDATE sm_mail SET tries = tries + 1, due_at = ? WHERE player_id = ? AND mail_id = ?', at, r.player_id, r.mail_id);
  }

  nextMailAt(): number | null {
    return this.sql.exec<{ at: number | null }>('SELECT MIN(due_at) AS at FROM sm_mail').toArray()[0]?.at ?? null;
  }

  mailCount(): number {
    return this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM sm_mail').toArray()[0]?.n ?? 0;
  }

  /** Bản dev: xóa giải của tuần (giữ thư đang chờ), tăng thế hệ. */
  reset(): void {
    const gen = this.gen + 1;
    this.sql.exec('DELETE FROM sm_entrants');
    this.sql.exec('DELETE FROM sm_matches');
    this.sql.exec('DELETE FROM sm_preds');
    for (const k of ['salt', 'locked', 'locked_at', 'champion', 'settled', 'announced', 'announce_tries', 'chained']) {
      this.sql.exec('DELETE FROM sm_meta WHERE k = ?', k);
    }
    this.setMeta('gen', gen);
  }
}

export function toMatch(m: MatchRow): SummitMatch {
  return {
    id: m.id, stage: m.stage, a: m.a, b: m.b, at: m.at, winner: m.winner, predictUntil: m.predict_until,
    ...(m.wins && m.stage === 'final' ? { wins: JSON.parse(m.wins) as [number, number] } : {})
  };
}

function toPred(p: PredRow): SummitPrediction {
  return { matchId: p.match_id, pick: p.pick, amount: p.amount, at: p.at, correct: p.correct === null ? null : p.correct === 1, payout: p.payout };
}
