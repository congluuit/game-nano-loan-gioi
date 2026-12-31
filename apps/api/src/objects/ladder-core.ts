// Lõi bậc thang Đấu trường. ArenaLadder.ts bọc lớp này thành Durable Object; mọi hàm ở đây đồng bộ
// (sql.exec của DO là đồng bộ, không await giữa đọc và ghi) nên hai lệnh tới cùng lúc không thể trùng ghế hay mất ghế.
// Bảng SQLite:
//   ladder_meta    (k, v): built (đã dựng 1.000 ghế bot), imported (đã nhập người từ bảng điểm cũ), snapKey (khóa seatDayKey
//                  của lần chụp 21:00 gần nhất), season (mùa Đấu trường lúc chụp gần nhất).
//   ladder_seats   (rank, id): ghế theo hạng, liên tục 1..N. id là `b:<ghế gốc>` cho bot, playerId cho người.
//   ladder_players (id..): hồ sơ và đội phòng thủ đã chụp của người, best là kỷ lục (hạng nhỏ nhất từng đạt). Cột pet (
//                  thêm bằng ALTER lúc dựng lớp nếu bảng cũ chưa có): Linh Thú đã chụp dạng JSON PetInput, '' là không mang.
//   ladder_locks   (player_id, target_rank, target_id, expires_at): khóa cặp của người tấn công (mỗi người một khóa, khóa mới đè cũ).
//   ladder_daily   (day, player_id, rank): hạng chụp lúc 21:00 theo khóa seatDayKey (giữ DAILY_KEEP_DAYS ngày).
//   ladder_season  (season, player_id, rank): hạng chụp lúc hết mùa (giữ vài mùa gần nhất).
// Luật: 1.000 ghế đầu do bot giữ (bot ghế s ngồi hạng s), người vào đứng sau người cuối. Khóa cặp 10
// phút trỏ vào chủ ghế lúc khóa; nộp thắng mà chủ ghế đó vẫn ở trên mình thì đổi chỗ (mình lên ghế họ, họ xuống ghế mình), thua
// hay họ đã xuống dưới mình thì giữ nguyên. Người khác đang khóa cùng ghế vẫn được khóa, kết quả xét lúc nộp. Bot không tấn công.
// Chụp hạng: lần gọi đầu tiên sau mốc 21:00 (hay alarm của DO) chụp hạng mọi người dưới khóa mới trước khi làm gì khác, nên ảnh
// chụp đúng trạng thái lúc 21:00. Cùng cách cho mốc hết mùa.
import { cleanExtra, cleanPetInput, dayKey, defaultContent } from '@nxt/core';
import type { ArenaSeatFoe, ArenaSeatRow, ArenaSeatsBoard } from '@nxt/data';
import { arenaData, arenaSeason, arenaSeasonStart, economy, flagById, seatBot, seatBotExtra, seatDayKey, seatMulti, seatNextDailyAt, seatTargets } from '@nxt/data';
import type { ArenaData } from '@nxt/data';
import type { PetInput, UnitInput } from '@nxt/sim';

/** Khóa cặp sống 10 phút (bằng phiên trận). */
export const LADDER_LOCK_MS = 10 * 60_000;
/** Người trong ngưỡng ba đội khóa đủ cho ba phiên trận và hai lần nghỉ. */
export const LADDER_LOCK_MULTI_MS = 60 * 60_000;
/** Giữ ảnh chụp 21:00 chừng này ngày (dư so với dailyBacklog). */
export const DAILY_KEEP_DAYS = 14;
/** Giữ ảnh chụp mùa chừng này mùa gần nhất. */
export const SEASON_KEEP = 3;
/** Số dòng top và quanh mình của board(). */
export const BOARD_TOP = 50;
export const BOARD_AROUND = 10;
const BOT_PREFIX = 'b:';
const NAME_MAX = 40;
const TEAM_MAX = 9;

/** Hồ sơ và đội phòng thủ người chơi gửi lên ladder (join). */
export interface LadderEntry {
  playerId: string;
  name: string;
  avatar?: string;
  frame?: string;
  /** Id cờ hiệu. */
  flag?: string;
  /** Lực chiến đội phòng thủ, đã cộng petPower khi có Linh Thú. */
  power: number;
  team: UnitInput[];
  /** Linh Thú đang mang lúc chụp (thiếu là không mang). */
  pet?: PetInput;
  /** Đội phòng thủ 2, 3 (chỉ người đứng trong seats.multi.maxRank gửi). */
  extra?: UnitInput[][];
}

/** Một người thật trên bậc thang kèm đội phòng thủ đã chụp (topPlayers). */
export interface LadderTopPlayer {
  playerId: string;
  rank: number;
  name: string;
  /** Lực chiến đội phòng thủ, đã cộng petPower khi có Linh Thú. */
  power: number;
  team: UnitInput[];
  pet?: PetInput;
  avatar?: string;
  frame?: string;
}

/** Bên phòng thủ của một lượt (resolve). rank là hạng sau lượt; id là playerId hay số ghế gốc của bot. */
export interface LadderDefender {
  kind: 'bot' | 'player';
  id: string;
  name: string;
  rank: number;
}

export interface LadderResolve {
  /** Hạng mới của người tấn công. */
  rank: number;
  swapped: boolean;
  /** Chủ ghế đã khóa (thiếu khi không có khóa hợp lệ). */
  defender?: LadderDefender;
  /** Lý do không xét được (không có khóa, khóa hết hạn, sai ghế). */
  reason?: string;
  /** Chỉ khi swapped: kỷ lục và hạn khóa trước lượt, để unswap hoàn lại khi core từ chối lệnh nộp. */
  undo?: { best: number; expiresAt: number };
}

/** Một lần gọi gộp cho hook prepare (mỗi trường tùy lệnh, xem ArenaLadder.prep). */
export interface LadderPrepReq {
  playerId: string;
  /** Gửi kèm khi PlayerActor chưa chắc đã join (lần đầu): join trước mọi việc khác. */
  entry?: LadderEntry;
  /** Khóa seatDay đã nhận của người chơi; có thì trả daily. */
  fromKey?: string;
  /** Có thì trả foes dựng bằng seatTargets(hạng sau resolve, seed). */
  seed?: number;
  /** Có thì khóa hạng này và trả lock (0 hay không hợp lệ thì lock null). */
  lockRank?: number;
  lockSlot?: number;
  /** Có thì xét lượt trước khi dựng foes. */
  resolve?: { targetRank: number; win: boolean; at: number };
  /** Có thì trả seasonEnd của mùa này. */
  season?: number;
}

export interface LadderPrepRes {
  rank: number;
  bestRank: number;
  /** DO không biết người này và không có entry để join (PlayerActor gửi lại kèm entry). */
  unknown?: boolean;
  daily?: { day: string; rank: number }[];
  foes?: ArenaSeatFoe[];
  lock?: ArenaSeatFoe | null;
  result?: LadderResolve;
  seasonEnd?: { season: number; rank: number };
}

export interface LadderInfo {
  size: number;
  seats: number;
  players: number;
  snapKey: string | null;
  season: number | null;
  locks: number;
}

type PlayerRow = { id: string; name: string; avatar: string | null; frame: string | null; power: number; team: string; pet: string | null; flag: string | null; extra: string | null; best: number };

/** Linh Thú của dòng ladder_players (JSON PetInput); rỗng hay hỏng thì undefined. */
function petOfRow(raw: string | null): PetInput | undefined {
  if (!raw) return undefined;
  try {
    return cleanPetInput(JSON.parse(raw) as unknown, defaultContent());
  } catch {
    return undefined;
  }
}

/** Mùa Đấu trường theo giờ server (khớp seasonAt của core). */
export const arenaSeasonAt = (now: number, d: ArenaData = arenaData): number => arenaSeason(dayKey(now, economy.daily), d);

/** Mốc ms đầu mùa kế tiếp sau now (đầu ngày game, 05:00 giờ Việt Nam). */
export function nextSeasonAt(now: number, d: ArenaData = arenaData): number {
  const start = arenaSeasonStart(arenaSeasonAt(now, d) + 1, d);
  const { utcOffsetHours, resetHour } = economy.daily;
  return Date.parse(`${start}T00:00:00Z`) - (utcOffsetHours - resetHour) * 3_600_000;
}

export const isBotId = (id: string): boolean => id.startsWith(BOT_PREFIX);
export const botId = (seat: number): string => `${BOT_PREFIX}${seat}`;
export const botSeat = (id: string): number => Number(id.slice(BOT_PREFIX.length));

/** Làm sạch entry từ PlayerActor (tên, đội, lực chiến); null nếu hỏng. */
export function cleanEntry(e: unknown): LadderEntry | null {
  if (!e || typeof e !== 'object') return null;
  const x = e as Partial<LadderEntry>;
  if (typeof x.playerId !== 'string' || !x.playerId || isBotId(x.playerId)) return null;
  const team = Array.isArray(x.team) ? x.team.slice(0, TEAM_MAX) : [];
  const out: LadderEntry = {
    playerId: x.playerId,
    name: typeof x.name === 'string' && x.name ? x.name.slice(0, NAME_MAX) : x.playerId.slice(0, NAME_MAX),
    power: Number.isFinite(x.power) ? Math.max(0, Math.round(x.power as number)) : 0,
    team
  };
  if (typeof x.avatar === 'string' && x.avatar) out.avatar = x.avatar;
  if (typeof x.frame === 'string' && x.frame) out.frame = x.frame;
  if (typeof x.flag === 'string' && flagById(x.flag)) out.flag = x.flag;
  const pet = cleanPetInput(x.pet, defaultContent());
  if (pet) out.pet = pet;
  const extra = cleanExtra(x.extra, team);
  if (extra) out.extra = extra;
  return out;
}

const teamLevel = (team: UnitInput[]): number =>
  team.length ? Math.max(1, Math.round(team.reduce((n, u) => n + (u.level ?? 1), 0) / team.length)) : 1;

export class LadderCore {
  /** Bot dựng sẵn theo `ghế|ngày game` (seatBot tốn sim teamPower). */
  private bots = new Map<string, Omit<ArenaSeatFoe, 'rank' | 'slot'>>();

  private extras = new Map<string, UnitInput[][]>();

  private depth = 0;

  constructor(
    private readonly sql: SqlStorage,
    private readonly rawTx: <T>(fn: () => T) => T = fn => fn(),
    private readonly d: ArenaData = arenaData
  ) {
    sql.exec('CREATE TABLE IF NOT EXISTS ladder_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS ladder_seats (rank INTEGER PRIMARY KEY, id TEXT NOT NULL)');
    sql.exec('CREATE INDEX IF NOT EXISTS ladder_seats_id ON ladder_seats (id)');
    sql.exec(`CREATE TABLE IF NOT EXISTS ladder_players (id TEXT PRIMARY KEY, name TEXT NOT NULL, avatar TEXT, frame TEXT,
      power INTEGER NOT NULL, team TEXT NOT NULL, best INTEGER NOT NULL, joined_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`);
    // Bảng dựng trước khi có Linh Thú thì thêm cột pet (DO SQLite, không phải D1 nên không có file migration).
    if (!sql.exec('SELECT * FROM ladder_players LIMIT 0').columnNames.includes('pet')) {
      sql.exec("ALTER TABLE ladder_players ADD COLUMN pet TEXT NOT NULL DEFAULT ''");
    }
    if (!sql.exec('SELECT * FROM ladder_players LIMIT 0').columnNames.includes('flag')) sql.exec('ALTER TABLE ladder_players ADD COLUMN flag TEXT');
    // Đội phòng thủ 2, 3 dạng JSON.
    if (!sql.exec('SELECT * FROM ladder_players LIMIT 0').columnNames.includes('extra')) sql.exec('ALTER TABLE ladder_players ADD COLUMN extra TEXT');
    sql.exec(`CREATE TABLE IF NOT EXISTS ladder_locks (player_id TEXT PRIMARY KEY, target_rank INTEGER NOT NULL, target_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL)`);
    sql.exec('CREATE TABLE IF NOT EXISTS ladder_daily (day TEXT NOT NULL, player_id TEXT NOT NULL, rank INTEGER NOT NULL, PRIMARY KEY (day, player_id))');
    sql.exec(`CREATE TABLE IF NOT EXISTS ladder_season (season INTEGER NOT NULL, player_id TEXT NOT NULL, rank INTEGER NOT NULL,
      PRIMARY KEY (season, player_id))`);
  }

  /** Giao dịch lồng nhau chỉ mở một lần ở ngoài cùng. */
  private tx<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.depth++;
    try {
      return this.rawTx(fn);
    } finally {
      this.depth--;
    }
  }

  // Meta

  private meta(k: string): string | null {
    return this.sql.exec<{ v: string }>('SELECT v FROM ladder_meta WHERE k = ?', k).toArray()[0]?.v ?? null;
  }

  private setMeta(k: string, v: string | number): void {
    this.sql.exec('INSERT OR REPLACE INTO ladder_meta (k, v) VALUES (?, ?)', k, String(v));
  }

  get built(): boolean { return this.meta('built') === '1'; }
  get imported(): boolean { return this.meta('imported') === '1'; }

  /** Dựng size ghế bot (lần đầu), mốc chụp và mùa đặt theo now (không chụp gì cho khóa đang chạy). */
  build(now: number): void {
    if (this.built) return;
    this.tx(() => {
      const have = this.count();
      for (let s = have + 1; s <= this.d.seats.size; s++) this.sql.exec('INSERT INTO ladder_seats (rank, id) VALUES (?, ?)', s, botId(s));
      if (this.meta('snapKey') === null) this.setMeta('snapKey', seatDayKey(now, this.d));
      if (this.meta('season') === null) this.setMeta('season', arenaSeasonAt(now, this.d));
      this.setMeta('built', 1);
    });
  }

  /** Nhập người từ bảng điểm cũ (đã xếp điểm giảm dần) vào sau người cuối; người đã có ghế thì bỏ qua. Trả số người nhập. */
  importPlayers(entries: readonly LadderEntry[], now: number): number {
    let n = 0;
    this.tx(() => {
      for (const raw of entries) {
        const e = cleanEntry(raw);
        if (!e || this.rankOf(e.playerId)) continue;
        this.joinIn(e, now);
        n++;
      }
      this.setMeta('imported', 1);
    });
    return n;
  }

  // Ghế

  count(): number {
    return this.sql.exec<{ n: number | null }>('SELECT MAX(rank) AS n FROM ladder_seats').toArray()[0]?.n ?? 0;
  }

  rankOf(id: string): number {
    return this.sql.exec<{ rank: number }>('SELECT rank FROM ladder_seats WHERE id = ? LIMIT 1', id).toArray()[0]?.rank ?? 0;
  }

  private occupant(rank: number): string | null {
    return this.sql.exec<{ id: string }>('SELECT id FROM ladder_seats WHERE rank = ?', rank).toArray()[0]?.id ?? null;
  }

  private player(id: string): PlayerRow | null {
    return this.sql.exec<PlayerRow>('SELECT id, name, avatar, frame, power, team, pet, flag, extra, best FROM ladder_players WHERE id = ?', id).toArray()[0] ?? null;
  }

  bestOf(id: string): number {
    return this.player(id)?.best ?? 0;
  }

  /** Bot ghế gốc seat lúc now (cache theo ngày game). */
  private bot(seat: number, now: number): Omit<ArenaSeatFoe, 'rank' | 'slot'> {
    const day = dayKey(now, economy.daily);
    const key = `${seat}|${day}`;
    let b = this.bots.get(key);
    if (!b) {
      if (this.bots.size > 3000) this.bots.clear();
      b = seatBot(seat, day, this.d);
      this.bots.set(key, b);
    }
    return b;
  }

  private botExtra(seat: number, now: number): UnitInput[][] {
    const day = dayKey(now, economy.daily);
    const key = `${seat}|${day}`;
    let x = this.extras.get(key);
    if (!x) {
      if (this.extras.size > 200) this.extras.clear();
      x = seatBotExtra(seat, day, this.d);
      this.extras.set(key, x);
    }
    return x;
  }

  /** Chủ ghế rank dưới dạng đối thủ (null là ghế trống). multi là kèm đội 2, 3 (người hỏi đứng trong ngưỡng ba đội). */
  foeAt(rank: number, slot: number, now: number, multi = false): ArenaSeatFoe | null {
    const id = this.occupant(rank);
    if (!id) return null;
    return this.foeOf(id, rank, slot, now, multi);
  }

  private foeOf(id: string, rank: number, slot: number, now: number, multi = false): ArenaSeatFoe | null {
    if (isBotId(id)) return { ...this.bot(botSeat(id), now), ...(multi ? { extra: this.botExtra(botSeat(id), now) } : {}), rank, slot };
    const p = this.player(id);
    if (!p) return null;
    let team: UnitInput[] = [];
    try { team = JSON.parse(p.team) as UnitInput[]; } catch { team = []; }
    const pet = petOfRow(p.pet);
    let extra: UnitInput[][] | undefined;
    if (multi && p.extra) try { extra = cleanExtra(JSON.parse(p.extra), team); } catch { extra = undefined; }
    return {
      rank, slot, kind: 'player', playerId: p.id, name: p.name, power: p.power, level: teamLevel(team), team, line: '',
      ...(p.avatar ? { avatar: p.avatar } : {}), ...(p.frame ? { frame: p.frame } : {}), ...(p.flag ? { flag: p.flag } : {}), ...(pet ? { pet } : {}),
      ...(extra ? { extra } : {})
    };
  }

  private rowOf(id: string, rank: number, now: number, me: string): ArenaSeatRow {
    if (isBotId(id)) {
      const b = this.bot(botSeat(id), now);
      return { rank, kind: 'bot', name: b.name, power: b.power };
    }
    const p = this.player(id);
    return {
      rank, kind: 'player', name: p?.name ?? id, power: p?.power ?? 0, playerId: id,
      ...(p?.avatar ? { avatar: p.avatar } : {}), ...(p?.frame ? { frame: p.frame } : {}), ...(id === me ? { me: true } : {})
    };
  }

  // Chụp hạng

  /** Chụp 21:00 và hết mùa nếu đã qua mốc (xem đầu file). Gọi đầu mọi hàm và trong alarm. */
  ensureSnaps(now: number): void {
    const key = seatDayKey(now, this.d);
    const last = this.meta('snapKey');
    const season = arenaSeasonAt(now, this.d);
    const lastSeasonRaw = this.meta('season');
    const lastSeason = lastSeasonRaw === null ? null : Number(lastSeasonRaw);
    if (last !== null && key <= last && lastSeason !== null && season <= lastSeason) return;
    this.tx(() => {
      if (last === null) this.setMeta('snapKey', key);
      else if (key > last) {
        this.sql.exec(`INSERT OR REPLACE INTO ladder_daily (day, player_id, rank)
          SELECT ?, s.id, s.rank FROM ladder_seats s JOIN ladder_players p ON p.id = s.id`, key);
        const cut = new Date(Date.parse(`${key}T00:00:00Z`) - DAILY_KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
        this.sql.exec('DELETE FROM ladder_daily WHERE day < ?', cut);
        this.setMeta('snapKey', key);
      }
      if (lastSeason === null) this.setMeta('season', season);
      else if (season > lastSeason) {
        this.sql.exec(`INSERT OR REPLACE INTO ladder_season (season, player_id, rank)
          SELECT ?, s.id, s.rank FROM ladder_seats s JOIN ladder_players p ON p.id = s.id`, lastSeason);
        this.sql.exec('DELETE FROM ladder_season WHERE season <= ?', lastSeason - SEASON_KEEP);
        this.setMeta('season', season);
      }
    });
  }

  /** Mốc alarm kế tiếp: chụp 21:00 hay đầu mùa, cái nào tới trước. */
  nextAlarmAt(now: number): number {
    return Math.min(seatNextDailyAt(now, this.d), nextSeasonAt(now, this.d));
  }

  // RPC

  /** Ghi hồ sơ và đội phòng thủ; chưa có ghế thì đứng sau người cuối. */
  join(raw: LadderEntry, now: number): { rank: number; bestRank: number; joined: boolean } {
    const e = cleanEntry(raw);
    if (!e) throw new Error('entry hỏng');
    this.ensureSnaps(now);
    return this.tx(() => {
      const had = this.rankOf(e.playerId) > 0;
      const rank = this.joinIn(e, now);
      return { rank, bestRank: this.bestOf(e.playerId), joined: !had };
    });
  }

  private joinIn(e: LadderEntry, now: number): number {
    let rank = this.rankOf(e.playerId);
    const old = this.player(e.playerId);
    if (!rank) {
      rank = this.count() + 1;
      this.sql.exec('INSERT INTO ladder_seats (rank, id) VALUES (?, ?)', rank, e.playerId);
    }
    const best = old?.best ? Math.min(old.best, rank) : rank;
    this.sql.exec(`INSERT INTO ladder_players (id, name, avatar, frame, power, team, best, joined_at, updated_at, pet, flag, extra)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8, ?9, ?10, ?11)
      ON CONFLICT(id) DO UPDATE SET name = ?2, avatar = ?3, frame = ?4, power = ?5, team = ?6, best = ?7, updated_at = ?8, pet = ?9, flag = ?10, extra = ?11`,
      e.playerId, e.name, e.avatar ?? null, e.frame ?? null, e.power, JSON.stringify(e.team), best, now, e.pet ? JSON.stringify(e.pet) : '', e.flag ?? null, e.extra ? JSON.stringify(e.extra) : null);
    return rank;
  }

  /** Bộ đối thủ của playerId với seed (người chưa có ghế coi như ngoài bảng). */
  view(playerId: string, seed: number, now: number): { rank: number; bestRank: number; foes: ArenaSeatFoe[] } {
    this.ensureSnaps(now);
    const rank = this.rankOf(playerId);
    return { rank, bestRank: this.bestOf(playerId), foes: this.foesFor(rank, seed, now) };
  }

  private foesFor(rank: number, seed: number, now: number): ArenaSeatFoe[] {
    const out: ArenaSeatFoe[] = [];
    seatTargets(rank, seed >>> 0, this.d).forEach((r, slot) => {
      const f = this.foeAt(r, slot, now, seatMulti(rank, this.d));
      if (f) out.push(f);
    });
    return out;
  }

  /** Khóa ghế targetRank (phải ở trên mình) LADDER_LOCK_MS; trả chủ ghế lúc khóa, null nếu không hợp lệ. */
  lock(playerId: string, targetRank: number, now: number, slot = 0): ArenaSeatFoe | null {
    this.ensureSnaps(now);
    return this.tx(() => {
      const me = this.rankOf(playerId);
      if (!me || !Number.isInteger(targetRank) || targetRank < 1 || targetRank >= me) return null;
      const occ = this.occupant(targetRank);
      if (!occ || occ === playerId) return null;
      this.sql.exec('INSERT OR REPLACE INTO ladder_locks (player_id, target_rank, target_id, expires_at) VALUES (?, ?, ?, ?)',
        playerId, targetRank, occ, now + (seatMulti(me, this.d) ? LADDER_LOCK_MULTI_MS : LADDER_LOCK_MS));
      return this.foeOf(occ, targetRank, Math.max(0, Math.floor(slot) || 0), now, seatMulti(me, this.d));
    });
  }

  /** Xét lượt (xem đầu file). Khóa bị dùng hết dù kết quả thế nào. */
  resolve(playerId: string, targetRank: number, win: boolean, at: number): LadderResolve {
    this.ensureSnaps(at);
    return this.tx(() => {
      const me = this.rankOf(playerId);
      const lock = this.sql.exec<{ target_rank: number; target_id: string; expires_at: number }>(
        'SELECT target_rank, target_id, expires_at FROM ladder_locks WHERE player_id = ?', playerId).toArray()[0];
      if (!lock) return { rank: me, swapped: false, reason: 'Không có khóa cặp' };
      this.sql.exec('DELETE FROM ladder_locks WHERE player_id = ?', playerId);
      if (lock.target_rank !== targetRank) return { rank: me, swapped: false, reason: `Khóa ghế ${lock.target_rank}, không phải ${targetRank}` };
      if (at > lock.expires_at) return { rank: me, swapped: false, reason: 'Khóa cặp đã hết hạn' };
      const id = lock.target_id;
      const theirs = this.rankOf(id);
      const defender: LadderDefender = isBotId(id)
        ? { kind: 'bot', id: String(botSeat(id)), name: this.bot(botSeat(id), at).name, rank: theirs }
        : { kind: 'player', id, name: this.player(id)?.name ?? id, rank: theirs };
      if (!me || !theirs) return { rank: me, swapped: false, defender, reason: 'Ghế không còn' };
      if (!win || theirs >= me) return { rank: me, swapped: false, defender };
      const best = this.bestOf(playerId);
      this.sql.exec('UPDATE ladder_seats SET id = ? WHERE rank = ?', playerId, theirs);
      this.sql.exec('UPDATE ladder_seats SET id = ? WHERE rank = ?', id, me);
      this.sql.exec('UPDATE ladder_players SET best = MIN(best, ?) WHERE id = ?', theirs, playerId);
      return { rank: theirs, swapped: true, defender: { ...defender, rank: me }, undo: { best, expiresAt: lock.expires_at } };
    });
  }

  /**
   * Hoàn lượt đã đổi chỗ khi core từ chối lệnh nộp (hook arena reject): hai người còn đứng đúng ghế sau lượt thì đổi lại, trả kỷ
   * lục cũ và khóa cặp cũ (nộp lại bằng lệnh khác vẫn xét được). Ai đó đã dời một trong hai ghế thì không hoàn, trả false.
   */
  unswap(playerId: string, res: LadderResolve, now: number): boolean {
    this.ensureSnaps(now);
    if (!res?.swapped || !res.defender || !res.undo) return false;
    const mine = res.rank;
    const theirs = res.defender.rank;
    const id = res.defender.kind === 'bot' ? botId(Number(res.defender.id)) : res.defender.id;
    return this.tx(() => {
      if (this.occupant(mine) !== playerId || this.occupant(theirs) !== id) return false;
      this.sql.exec('UPDATE ladder_seats SET id = ? WHERE rank = ?', id, mine);
      this.sql.exec('UPDATE ladder_seats SET id = ? WHERE rank = ?', playerId, theirs);
      if (res.undo!.best > 0) this.sql.exec('UPDATE ladder_players SET best = ? WHERE id = ?', res.undo!.best, playerId);
      this.sql.exec('INSERT OR REPLACE INTO ladder_locks (player_id, target_rank, target_id, expires_at) VALUES (?, ?, ?, ?)',
        playerId, mine, id, res.undo!.expiresAt);
      return true;
    });
  }

  /**
   * Lệnh dev dev_set_arena { rank } (hook arena publish, chỉ sau khi core đã nhận lệnh, tức bản dev): đổi ghế với chủ ghế rank
   * (rank quá người cuối thì đứng cuối). Kỷ lục cập nhật như leo thật, khóa cặp của mình bị bỏ. Chưa có ghế thì null.
   */
  place(playerId: string, rank: number, now: number): { rank: number; bestRank: number } | null {
    this.ensureSnaps(now);
    return this.tx(() => {
      const me = this.rankOf(playerId);
      if (!me || !Number.isInteger(rank) || rank < 1) return null;
      const to = Math.min(rank, this.count());
      this.sql.exec('DELETE FROM ladder_locks WHERE player_id = ?', playerId);
      if (to !== me) {
        const occ = this.occupant(to);
        if (!occ) return null;
        this.sql.exec('UPDATE ladder_seats SET id = ? WHERE rank = ?', playerId, to);
        this.sql.exec('UPDATE ladder_seats SET id = ? WHERE rank = ?', occ, me);
        this.sql.exec('UPDATE ladder_players SET best = MIN(best, ?) WHERE id = ?', to, playerId);
      }
      return { rank: to, bestRank: this.bestOf(playerId) };
    });
  }

  /** Hạng chụp các khóa 21:00 sau fromKey (tối đa dailyBacklog khóa mới nhất, cũ trước). */
  daily(playerId: string, fromKey: string, now: number): { day: string; rank: number }[] {
    this.ensureSnaps(now);
    const rows = this.sql.exec<{ day: string; rank: number }>(
      'SELECT day, rank FROM ladder_daily WHERE player_id = ? AND day > ? ORDER BY day DESC LIMIT ?',
      playerId, typeof fromKey === 'string' ? fromKey : '', Math.max(1, this.d.seats.dailyBacklog)).toArray();
    return rows.reverse().map(r => ({ day: r.day, rank: r.rank }));
  }

  seasonEnd(playerId: string, season: number, now: number): { season: number; rank: number } | null {
    this.ensureSnaps(now);
    const r = this.sql.exec<{ rank: number }>('SELECT rank FROM ladder_season WHERE season = ? AND player_id = ?', season, playerId).toArray()[0];
    return r ? { season, rank: r.rank } : null;
  }

  /** Gộp các việc của một lệnh (xem LadderPrepReq): join, resolve, lock, foes, daily, seasonEnd theo thứ tự đó. */
  prep(req: LadderPrepReq, now: number): LadderPrepRes {
    this.ensureSnaps(now);
    const id = req.playerId;
    if (req.entry) this.join(req.entry, now);
    let rank = this.rankOf(id);
    if (!rank) return { rank: 0, bestRank: 0, unknown: true };
    const out: LadderPrepRes = { rank, bestRank: 0 };
    if (req.resolve) {
      out.result = this.resolve(id, req.resolve.targetRank, !!req.resolve.win, req.resolve.at);
      rank = out.result.rank;
      out.rank = rank;
    }
    if (req.lockRank !== undefined) out.lock = this.lock(id, req.lockRank, now, req.lockSlot ?? 0);
    if (req.seed !== undefined) out.foes = this.foesFor(rank, req.seed, now);
    if (req.fromKey !== undefined) out.daily = this.daily(id, req.fromKey, now);
    if (req.season !== undefined) {
      const s = this.seasonEnd(id, req.season, now);
      if (s) out.seasonEnd = s;
    }
    out.bestRank = this.bestOf(id);
    return out;
  }

  /** Top topN và aroundN dòng quanh mình. withId thêm id ghế (`b:<ghế gốc>` hay playerId) cho bảng xếp hạng chung. */
  board(playerId: string, now: number, topN = BOARD_TOP, aroundN = BOARD_AROUND, withId = false): ArenaSeatsBoard {
    this.ensureSnaps(now);
    const rank = this.rankOf(playerId);
    const rows = (lo: number, hi: number) => this.sql.exec<{ rank: number; id: string }>(
      'SELECT rank, id FROM ladder_seats WHERE rank BETWEEN ? AND ? ORDER BY rank', lo, hi).toArray()
      .map(r => (withId ? { ...this.rowOf(r.id, r.rank, now, playerId), id: r.id } : this.rowOf(r.id, r.rank, now, playerId)));
    const top = rows(1, Math.max(0, topN));
    let around: ArenaSeatRow[] = [];
    if (rank && aroundN > 0) {
      const above = Math.floor(aroundN / 2);
      const lo = Math.max(1, rank - above);
      around = rows(lo, lo + aroundN - 1);
    }
    return { top, around, me: { rank, bestRank: this.bestOf(playerId) } };
  }

  /** Đội của người (playerId) hay bot (`b:<ghế>`) cho route xem đội. */
  team(id: string, now: number): { playerId: string; name: string; power: number; team: UnitInput[]; pet?: PetInput } | null {
    const rank = this.rankOf(id);
    if (!rank) return null;
    const f = this.foeOf(id, rank, 0, now);
    return f ? { playerId: id, name: f.name, power: f.power, team: f.team, ...(f.pet ? { pet: f.pet } : {}) } : null;
  }

  /**
   * Người thật (bỏ ghế bot) có đội phòng thủ đã chụp, theo hạng tăng dần, tối đa n người. Giải Đỉnh Cao chốt người vào giải bằng
   * hàm này (summit/entrants.ts) thay cho đi dần xuống bảng.
   */
  topPlayers(n: number, now: number): LadderTopPlayer[] {
    if (!Number.isInteger(n) || n <= 0) return [];
    const rows = this.sql.exec<{ rank: number; id: string }>(
      "SELECT s.rank AS rank, s.id AS id FROM ladder_seats s JOIN ladder_players p ON p.id = s.id WHERE p.team NOT IN ('', '[]') ORDER BY s.rank LIMIT ?", n
    ).toArray();
    const out: LadderTopPlayer[] = [];
    for (const r of rows) {
      const f = this.foeOf(r.id, r.rank, 0, now);
      if (!f || !f.team.length) continue;
      out.push({
        playerId: r.id, rank: r.rank, name: f.name, power: f.power, team: f.team,
        ...(f.pet ? { pet: f.pet } : {}), ...(f.avatar ? { avatar: f.avatar } : {}), ...(f.frame ? { frame: f.frame } : {})
      });
    }
    return out;
  }

  /** Gỡ người (xóa người chơi ảo): xóa ghế, dồn hạng lên cho liền. Trả số người gỡ. */
  remove(ids: readonly string[], now: number): number {
    this.ensureSnaps(now);
    const list = [...new Set(ids.filter(x => typeof x === 'string' && x && !isBotId(x)))];
    if (!list.length) return 0;
    return this.tx(() => {
      let n = 0;
      for (const id of list) {
        if (this.rankOf(id)) n++;
        this.sql.exec('DELETE FROM ladder_seats WHERE id = ?', id);
        this.sql.exec('DELETE FROM ladder_players WHERE id = ?', id);
        this.sql.exec('DELETE FROM ladder_locks WHERE player_id = ? OR target_id = ?', id, id);
        this.sql.exec('DELETE FROM ladder_daily WHERE player_id = ?', id);
        this.sql.exec('DELETE FROM ladder_season WHERE player_id = ?', id);
      }
      if (n) this.compact();
      return n;
    });
  }

  /** Dồn hạng về 1..N theo thứ tự cũ (tăng dần nên ghế đích luôn trống). */
  private compact(): void {
    const rows = this.sql.exec<{ rank: number }>('SELECT rank FROM ladder_seats ORDER BY rank').toArray();
    rows.forEach((r, i) => {
      if (r.rank !== i + 1) this.sql.exec('UPDATE ladder_seats SET rank = ? WHERE rank = ?', i + 1, r.rank);
    });
  }

  /** Id người có ghế bắt đầu bằng prefix (dò rác người ảo). */
  ids(prefix: string): string[] {
    return this.sql.exec<{ id: string }>('SELECT id FROM ladder_players WHERE substr(id, 1, ?) = ?', prefix.length, prefix).toArray().map(r => r.id);
  }

  info(): LadderInfo {
    const one = (q: string) => this.sql.exec<{ n: number }>(q).toArray()[0]?.n ?? 0;
    const season = this.meta('season');
    return {
      size: this.d.seats.size, seats: one('SELECT COUNT(*) AS n FROM ladder_seats'), players: one('SELECT COUNT(*) AS n FROM ladder_players'),
      snapKey: this.meta('snapKey'), season: season === null ? null : Number(season), locks: one('SELECT COUNT(*) AS n FROM ladder_locks')
    };
  }

  /** Kiểm bất biến (test, admin): hạng liền 1..N, không trùng id, mọi người có hồ sơ, đủ bot. Trả danh sách lỗi. */
  check(): string[] {
    const errs: string[] = [];
    const rows = this.sql.exec<{ rank: number; id: string }>('SELECT rank, id FROM ladder_seats ORDER BY rank').toArray();
    const seen = new Set<string>();
    rows.forEach((r, i) => {
      if (r.rank !== i + 1) errs.push(`hạng ${r.rank} ở vị trí ${i + 1}`);
      if (seen.has(r.id)) errs.push(`${r.id} có hai ghế`);
      seen.add(r.id);
    });
    const players = this.sql.exec<{ id: string }>('SELECT id FROM ladder_players').toArray();
    for (const p of players) if (!seen.has(p.id)) errs.push(`${p.id} mất ghế`);
    const bots = rows.filter(r => isBotId(r.id)).length;
    if (this.built && bots !== this.d.seats.size) errs.push(`còn ${bots} bot trên ${this.d.seats.size}`);
    if (rows.length - bots !== players.length) errs.push(`${rows.length - bots} ghế người, ${players.length} hồ sơ`);
    return errs;
  }
}
