// Logic đồng bộ của GuildWarHub: tuần, ghi danh, ảnh chụp thành viên, cặp đấu, kết quả, bảng mùa, hàng
// chờ thư. objects/GuildWarHub.ts lo phần cần await (đọc GuildActor, ArenaLadder, PlayerActor; dựng GuildWarActor; gửi thư) và gọi
// các hàm ở đây giữa các lần await.
// Bảng SQLite:
//   gw_week     một dòng mỗi tuần: phase đã chạy, manual (bản dev nhảy tay, đồng hồ không đẩy nữa), gen (thế hệ ghép, tăng khi dev
//               quay về register), stage của việc ghép (0 chưa, 1 đang chụp, 2 đã chia cặp, 3 đã dựng xong mọi GuildWarActor),
//               bump (ngày lượt của bản dev), settled (0 chưa, 1 đang chốt, 2 xong).
//   gw_reg      bang đã ghi danh của tuần.
//   gw_snap thành viên đã chụp (đội phòng thủ, Linh Thú cột pet, lực chiến) theo tuần, thế hệ, bang; gw_snapped
//               đánh dấu bang đã chụp xong.
//   gw_pair     cặp đấu: hai bên, tổng lực top, inited (đã dựng DO), kết quả khi chốt. Bên b rỗng là bang ảo (b_virtual 1).
//   gw_season   điểm mùa mỗi bang: guildWarPoints của @nxt/data (thắng hay thua, hòa tính thua, cộng mỗi sao bang lấy được).
//   gw_mail     thư thưởng tuần chờ gửi (alarm gửi theo lô, lỗi thì thử lại sau, tối đa MAIL_TRIES lần).
//   gw_kv       khóa nhỏ (ngày đã chạy nhịp bang ảo).
import type { GuildWarRankRow } from '@nxt/core';
import type { GuildWarData, GuildWarPhase } from '@nxt/data';
import { guildWarData, guildWarPoints } from '@nxt/data';
import type { UnitInput } from '@nxt/sim';
import { isPhase, makeWarId, naturalPhase, phaseIndex, PHASES } from './schedule';
import { parseExtra, parsePet } from './war-core';
import type { CellInit, WarFinal } from './war-core';

export const MAIL_TRIES = 6;
const RANK_TOP = 100;

export interface WeekRow {
  week: string;
  season: number;
  phase: GuildWarPhase;
  manual: number;
  gen: number;
  stage: number;
  bump: number;
  settled: number;
  [k: string]: SqlStorageValue;
}

export interface PairRow {
  war_id: string;
  week: string;
  gen: number;
  idx: number;
  a_id: string; a_name: string; a_badge: string; a_power: number;
  b_id: string; b_name: string; b_badge: string; b_power: number; b_virtual: number;
  inited: number;
  a_stars: number; a_time: number; b_stars: number; b_time: number;
  winner: string;
  settled: number;
  [k: string]: SqlStorageValue;
}

export interface RegRow {
  week: string;
  guild_id: string;
  name: string;
  badge: string;
  by_id: string;
  at: number;
  [k: string]: SqlStorageValue;
}

export interface SnapGuild {
  guildId: string;
  name: string;
  badge: string;
  power: number;
  cells: CellInit[];
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS gw_week (week TEXT PRIMARY KEY, season INTEGER NOT NULL, phase TEXT NOT NULL, manual INTEGER NOT NULL DEFAULT 0,
    gen INTEGER NOT NULL DEFAULT 0, stage INTEGER NOT NULL DEFAULT 0, bump INTEGER NOT NULL DEFAULT 0, settled INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS gw_reg (week TEXT NOT NULL, guild_id TEXT NOT NULL, name TEXT NOT NULL, badge TEXT NOT NULL, by_id TEXT NOT NULL,
    at INTEGER NOT NULL, PRIMARY KEY (week, guild_id))`,
  `CREATE TABLE IF NOT EXISTS gw_snap (week TEXT NOT NULL, gen INTEGER NOT NULL, guild_id TEXT NOT NULL, player_id TEXT NOT NULL, name TEXT NOT NULL,
    avatar TEXT NOT NULL DEFAULT '', power INTEGER NOT NULL, team TEXT NOT NULL, PRIMARY KEY (week, gen, guild_id, player_id))`,
  `CREATE TABLE IF NOT EXISTS gw_snapped (week TEXT NOT NULL, gen INTEGER NOT NULL, guild_id TEXT NOT NULL, name TEXT NOT NULL, badge TEXT NOT NULL,
    power INTEGER NOT NULL, cells INTEGER NOT NULL, PRIMARY KEY (week, gen, guild_id))`,
  `CREATE TABLE IF NOT EXISTS gw_pair (war_id TEXT PRIMARY KEY, week TEXT NOT NULL, gen INTEGER NOT NULL, idx INTEGER NOT NULL,
    a_id TEXT NOT NULL, a_name TEXT NOT NULL, a_badge TEXT NOT NULL, a_power INTEGER NOT NULL,
    b_id TEXT NOT NULL, b_name TEXT NOT NULL, b_badge TEXT NOT NULL, b_power INTEGER NOT NULL, b_virtual INTEGER NOT NULL DEFAULT 0,
    inited INTEGER NOT NULL DEFAULT 0, a_stars INTEGER NOT NULL DEFAULT 0, a_time REAL NOT NULL DEFAULT 0, b_stars INTEGER NOT NULL DEFAULT 0,
    b_time REAL NOT NULL DEFAULT 0, winner TEXT NOT NULL DEFAULT '', settled INTEGER NOT NULL DEFAULT 0)`,
  'CREATE INDEX IF NOT EXISTS gw_pair_a ON gw_pair (week, gen, a_id)',
  'CREATE INDEX IF NOT EXISTS gw_pair_b ON gw_pair (week, gen, b_id)',
  `CREATE TABLE IF NOT EXISTS gw_season (season INTEGER NOT NULL, guild_id TEXT NOT NULL, name TEXT NOT NULL, badge TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (season, guild_id))`,
  `CREATE TABLE IF NOT EXISTS gw_mail (player_id TEXT NOT NULL, mail_id TEXT NOT NULL, mail TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
    next_at INTEGER NOT NULL, PRIMARY KEY (player_id, mail_id))`,
  'CREATE TABLE IF NOT EXISTS gw_kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)'
];

/** Lý do không ghi danh được (rỗng là được). */
export function registerLock(x: { phase: GuildWarPhase; registered: boolean; inGuild: boolean; role: string; members: number; unlocked: boolean },
  d: GuildWarData = guildWarData): string {
  if (!x.inGuild) return 'Bạn chưa ở bang nào';
  if (x.registered) return 'Bang đã ghi danh tuần này';
  if (x.phase !== 'register') return 'Ngoài giờ ghi danh (thứ Hai)';
  if (!x.unlocked) return 'Bang chiến chưa mở (cần qua ải yêu cầu)';
  if (x.role !== 'leader' && x.role !== 'officer') return 'Chỉ bang trưởng hay phó bang được ghi danh';
  if (x.members < d.minMembers) return `Bang cần ít nhất ${d.minMembers} thành viên`;
  return '';
}

/** Tổng lực chiến topPower ô mạnh nhất. */
export function topPowerOf(cells: readonly { power: number }[], d: GuildWarData = guildWarData): number {
  return [...cells].map(c => c.power).sort((a, b) => b - a).slice(0, d.topPower).reduce((s, p) => s + p, 0);
}

/**
 * Chia cặp: xếp tổng lực giảm dần (bằng thì theo id), ghép liền kề; số bang lẻ thì bang cuối (yếu nhất) gặp bang ảo (null).
 */
export function pairGuilds<T extends { guildId: string; power: number }>(guilds: readonly T[]): [T, T | null][] {
  const sorted = [...guilds].sort((x, y) => y.power - x.power || x.guildId.localeCompare(y.guildId));
  const out: [T, T | null][] = [];
  for (let i = 0; i < sorted.length; i += 2) out.push([sorted[i]!, sorted[i + 1] ?? null]);
  return out;
}

export class HubCore {
  constructor(private readonly sql: SqlStorage, private readonly d: GuildWarData = guildWarData) {
    for (const s of SCHEMA) sql.exec(s);
    // Ảnh chụp thành viên kèm Linh Thú (JSON PetInput, '' là không mang); bảng cũ thì thêm cột (DO SQLite, không có file migration).
    if (!sql.exec('SELECT * FROM gw_snap LIMIT 0').columnNames.includes('pet')) sql.exec("ALTER TABLE gw_snap ADD COLUMN pet TEXT NOT NULL DEFAULT ''");
    if (!sql.exec('SELECT * FROM gw_snap LIMIT 0').columnNames.includes('extra')) sql.exec("ALTER TABLE gw_snap ADD COLUMN extra TEXT NOT NULL DEFAULT ''");
  }

  /** Xóa mức nhân vật của máy chủ đã gộp: bỏ ảnh chụp đội và thư thưởng đang chờ của nhân vật ids. Trả số dòng xóa. */
  forget(ids: readonly string[]): number {
    if (!ids.length) return 0;
    const list = JSON.stringify(ids);
    return this.sql.exec('DELETE FROM gw_snap WHERE player_id IN (SELECT value FROM json_each(?))', list).rowsWritten
      + this.sql.exec('DELETE FROM gw_mail WHERE player_id IN (SELECT value FROM json_each(?))', list).rowsWritten;
  }

  week(week: string): WeekRow | null {
    return this.sql.exec<WeekRow>('SELECT week, season, phase, manual, gen, stage, bump, settled FROM gw_week WHERE week = ?', week).toArray()[0] ?? null;
  }

  /** Dòng tuần, tạo nếu chưa có (giai đoạn đầu là register). */
  ensureWeek(week: string, season: number, now: number): WeekRow {
    this.sql.exec("INSERT OR IGNORE INTO gw_week (week, season, phase, updated_at) VALUES (?, ?, 'register', ?)", week, season, now);
    return this.week(week)!;
  }

  /** Các tuần trước week chưa xong (phase khác rest hay chưa chốt). */
  staleWeeks(week: string): WeekRow[] {
    return this.sql.exec<WeekRow>("SELECT week, season, phase, manual, gen, stage, bump, settled FROM gw_week WHERE week < ? AND (phase != 'rest' OR settled != 2 OR stage IN (1, 2)) ORDER BY week", week).toArray();
  }

  setPhase(week: string, phase: GuildWarPhase, now: number): void {
    this.sql.exec('UPDATE gw_week SET phase = ?, updated_at = ? WHERE week = ?', phase, now, week);
  }

  setManual(week: string, manual: boolean): void {
    this.sql.exec('UPDATE gw_week SET manual = ? WHERE week = ?', manual ? 1 : 0, week);
  }

  setStage(week: string, stage: number): void {
    this.sql.exec('UPDATE gw_week SET stage = ? WHERE week = ?', stage, week);
  }

  setSettled(week: string, settled: number): void {
    this.sql.exec('UPDATE gw_week SET settled = ? WHERE week = ?', settled, week);
  }

  bump(week: string): number {
    this.sql.exec('UPDATE gw_week SET bump = bump + 1 WHERE week = ?', week);
    return this.week(week)?.bump ?? 0;
  }

  /** Bản dev quay về register: thế hệ mới, bỏ ảnh chụp và cặp của thế hệ cũ (DO cũ bỏ mặc), trừ điểm mùa đã cộng, giữ đăng ký. */
  rewind(week: string, now: number): void {
    const w = this.week(week);
    if (!w) return;
    for (const p of this.pairs(week, w.gen)) {
      if (!p.settled) continue;
      const sub = (id: string, win: boolean, stars: number) => this.sql.exec(
        'UPDATE gw_season SET points = points - ?, wins = wins - ?, losses = losses - ? WHERE season = ? AND guild_id = ?',
        guildWarPoints(win, stars, this.d), win ? 1 : 0, win ? 0 : 1, w.season, id
      );
      sub(p.a_id, p.winner === 'a', p.a_stars);
      if (!p.b_virtual && p.b_id) sub(p.b_id, p.winner === 'b', p.b_stars);
    }
    this.sql.exec('DELETE FROM gw_season WHERE season = ? AND wins = 0 AND losses = 0', w.season);
    this.sql.exec("UPDATE gw_week SET phase = 'register', gen = gen + 1, stage = 0, settled = 0, updated_at = ? WHERE week = ?", now, week);
    this.sql.exec('DELETE FROM gw_snap WHERE week = ? AND gen = ?', week, w.gen);
    this.sql.exec('DELETE FROM gw_snapped WHERE week = ? AND gen = ?', week, w.gen);
  }

  // Ghi danh

  registered(week: string, guildId: string): boolean {
    return this.sql.exec('SELECT 1 AS x FROM gw_reg WHERE week = ? AND guild_id = ?', week, guildId).toArray().length > 0;
  }

  register(week: string, guildId: string, name: string, badge: string, byId: string, now: number): boolean {
    const r = this.sql.exec('INSERT OR IGNORE INTO gw_reg (week, guild_id, name, badge, by_id, at) VALUES (?, ?, ?, ?, ?, ?)', week, guildId, name, badge, byId, now);
    return r.rowsWritten > 0;
  }

  regs(week: string): RegRow[] {
    return this.sql.exec<RegRow>('SELECT * FROM gw_reg WHERE week = ? ORDER BY at', week).toArray();
  }

  // Chụp

  /** Bang đã ghi danh chưa chụp xong ở thế hệ hiện tại. */
  unsnapped(week: string, gen: number, limit: number): RegRow[] {
    return this.sql.exec<RegRow>(
      'SELECT r.* FROM gw_reg r WHERE r.week = ? AND NOT EXISTS (SELECT 1 FROM gw_snapped s WHERE s.week = r.week AND s.gen = ? AND s.guild_id = r.guild_id) ORDER BY r.at LIMIT ?',
      week, gen, limit
    ).toArray();
  }

  /** Ghi ảnh chụp một bang (cells rỗng là bang không còn hay không ai có đội: không vào ghép). */
  putSnap(week: string, gen: number, g: SnapGuild): void {
    this.sql.exec('DELETE FROM gw_snap WHERE week = ? AND gen = ? AND guild_id = ?', week, gen, g.guildId);
    for (const c of g.cells) {
      this.sql.exec('INSERT OR REPLACE INTO gw_snap (week, gen, guild_id, player_id, name, avatar, power, team, pet, extra) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        week, gen, g.guildId, c.playerId, c.name, c.avatar ?? '', Math.round(c.power), JSON.stringify(c.team), c.pet ? JSON.stringify(c.pet) : '', c.extra ? JSON.stringify(c.extra) : '');
    }
    this.sql.exec('INSERT OR REPLACE INTO gw_snapped (week, gen, guild_id, name, badge, power, cells) VALUES (?, ?, ?, ?, ?, ?, ?)',
      week, gen, g.guildId, g.name, g.badge, Math.round(g.power), g.cells.length);
  }

  snapGuild(week: string, gen: number, guildId: string): SnapGuild | null {
    const h = this.sql.exec<{ name: string; badge: string; power: number }>('SELECT name, badge, power FROM gw_snapped WHERE week = ? AND gen = ? AND guild_id = ?', week, gen, guildId).toArray()[0];
    if (!h) return null;
    const cells = this.sql.exec<{ player_id: string; name: string; avatar: string; power: number; team: string; pet: string; extra: string }>(
      'SELECT player_id, name, avatar, power, team, pet, extra FROM gw_snap WHERE week = ? AND gen = ? AND guild_id = ?', week, gen, guildId
    ).toArray().map((r): CellInit => {
      const pet = parsePet(r.pet);
      const team = JSON.parse(r.team) as UnitInput[];
      const extra = parseExtra(r.extra, team);
      return { playerId: r.player_id, name: r.name, ...(r.avatar ? { avatar: r.avatar } : {}), power: r.power, team, ...(pet ? { pet } : {}), ...(extra ? { extra } : {}) };
    });
    return { guildId, name: h.name, badge: h.badge, power: h.power, cells };
  }

  /** Chia cặp mọi bang đã chụp có ô (một lần mỗi thế hệ). Trả số cặp. */
  makePairs(week: string, gen: number): number {
    if (this.pairs(week, gen).length) return this.pairs(week, gen).length;
    const gs = this.sql.exec<{ guild_id: string; name: string; badge: string; power: number }>(
      'SELECT guild_id, name, badge, power FROM gw_snapped WHERE week = ? AND gen = ? AND cells > 0', week, gen
    ).toArray().map(r => ({ guildId: r.guild_id, name: r.name, badge: r.badge, power: r.power }));
    pairGuilds(gs).forEach(([a, b], i) => {
      this.sql.exec(
        `INSERT INTO gw_pair (war_id, week, gen, idx, a_id, a_name, a_badge, a_power, b_id, b_name, b_badge, b_power, b_virtual)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        makeWarId(week, gen, i + 1), week, gen, i + 1, a.guildId, a.name, a.badge, a.power,
        b?.guildId ?? '', b?.name ?? '', b?.badge ?? '', b?.power ?? a.power, b ? 0 : 1
      );
    });
    return this.pairs(week, gen).length;
  }

  pairs(week: string, gen: number): PairRow[] {
    return this.sql.exec<PairRow>('SELECT * FROM gw_pair WHERE week = ? AND gen = ? ORDER BY idx', week, gen).toArray();
  }

  pairOf(week: string, gen: number, guildId: string): PairRow | null {
    if (!guildId) return null;
    return this.sql.exec<PairRow>('SELECT * FROM gw_pair WHERE week = ? AND gen = ? AND (a_id = ? OR b_id = ?)', week, gen, guildId, guildId).toArray()[0] ?? null;
  }

  markInited(warId: string, phantomName?: string): void {
    if (phantomName) this.sql.exec('UPDATE gw_pair SET inited = 1, b_name = ? WHERE war_id = ?', phantomName, warId);
    else this.sql.exec('UPDATE gw_pair SET inited = 1 WHERE war_id = ?', warId);
  }

  // Chốt

  /**
   * Ghi kết quả một cặp, cộng điểm mùa, xếp thư thưởng vào hàng chờ (mails do lớp DO dựng sẵn). Gọi lại với cặp đã chốt thì bỏ qua.
   */
  settlePair(p: PairRow, season: number, f: WarFinal, mails: { playerId: string; mailId: string; mail: unknown }[], now: number): boolean {
    const cur = this.sql.exec<{ settled: number }>('SELECT settled FROM gw_pair WHERE war_id = ?', p.war_id).toArray()[0];
    if (!cur || cur.settled) return false;
    this.sql.exec('UPDATE gw_pair SET a_stars = ?, a_time = ?, b_stars = ?, b_time = ?, winner = ?, settled = 1 WHERE war_id = ?',
      f.a.stars, f.a.time, f.b.stars, f.b.time, f.winner, p.war_id);
    const add = (id: string, name: string, badge: string, win: boolean, stars: number) => {
      this.sql.exec(
        `INSERT INTO gw_season (season, guild_id, name, badge, points, wins, losses) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (season, guild_id) DO UPDATE SET name = excluded.name, badge = excluded.badge, points = points + excluded.points,
         wins = wins + excluded.wins, losses = losses + excluded.losses`,
        season, id, name, badge, guildWarPoints(win, stars, this.d), win ? 1 : 0, win ? 0 : 1
      );
    };
    add(p.a_id, p.a_name, p.a_badge, f.winner === 'a', f.a.stars);
    if (!p.b_virtual && p.b_id) add(p.b_id, p.b_name, p.b_badge, f.winner === 'b', f.b.stars);
    for (const m of mails) {
      this.sql.exec('INSERT OR IGNORE INTO gw_mail (player_id, mail_id, mail, next_at) VALUES (?, ?, ?, ?)', m.playerId, m.mailId, JSON.stringify(m.mail), now);
    }
    return true;
  }

  ranking(season: number, top = RANK_TOP): GuildWarRankRow[] {
    return this.sql.exec<{ guild_id: string; name: string; badge: string; points: number; wins: number; losses: number }>(
      'SELECT guild_id, name, badge, points, wins, losses FROM gw_season WHERE season = ? ORDER BY points DESC, wins DESC, guild_id LIMIT ?', season, top
    ).toArray().map((r, i) => ({
      rank: i + 1, guildId: r.guild_id, name: r.name, ...(r.badge ? { badge: r.badge } : {}), points: r.points, wins: r.wins, losses: r.losses
    }));
  }

  kvGet(k: string): string {
    return this.sql.exec<{ v: string }>('SELECT v FROM gw_kv WHERE k = ?', k).toArray()[0]?.v ?? '';
  }

  kvSet(k: string, v: string): void {
    this.sql.exec('INSERT OR REPLACE INTO gw_kv (k, v) VALUES (?, ?)', k, v);
  }

  // Thư

  mailDue(now: number, limit: number): { player_id: string; mail_id: string; mail: string; tries: number }[] {
    return this.sql.exec<{ player_id: string; mail_id: string; mail: string; tries: number }>(
      'SELECT player_id, mail_id, mail, tries FROM gw_mail WHERE next_at <= ? ORDER BY next_at LIMIT ?', now, limit
    ).toArray();
  }

  mailDone(playerId: string, mailId: string): void {
    this.sql.exec('DELETE FROM gw_mail WHERE player_id = ? AND mail_id = ?', playerId, mailId);
  }

  mailRetry(playerId: string, mailId: string, tries: number, nextAt: number): void {
    if (tries + 1 >= MAIL_TRIES) {
      console.error(`guildwar: bỏ thư ${mailId} của ${playerId} sau ${tries + 1} lần`);
      this.mailDone(playerId, mailId);
      return;
    }
    this.sql.exec('UPDATE gw_mail SET tries = tries + 1, next_at = ? WHERE player_id = ? AND mail_id = ?', nextAt, playerId, mailId);
  }

  nextMailAt(): number | null {
    return this.sql.exec<{ t: number | null }>('SELECT MIN(next_at) AS t FROM gw_mail').toArray()[0]?.t ?? null;
  }

  mailCount(): number {
    return this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM gw_mail').toArray()[0]?.n ?? 0;
  }

  /** Giai đoạn hiển thị của tuần: dòng đã lưu, chưa có thì theo đồng hồ. */
  viewPhase(now: number): { week: string; season: number; phase: GuildWarPhase; row: WeekRow | null } {
    const nat = naturalPhase(now, this.d);
    const row = this.week(nat.week);
    const phase = row && isPhase(row.phase) ? row.phase : nat.phase;
    return { week: nat.week, season: row?.season ?? nat.season, phase, row };
  }
}

export { PHASES, phaseIndex };
