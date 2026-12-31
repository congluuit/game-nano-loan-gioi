// Logic đồng bộ của một cặp đấu Bang chiến. objects/GuildWarActor.ts chỉ cấp giờ và gọi vào đây; mọi hàm
// chạy trọn không await nên đọc rồi ghi SQLite không bị chen. Test thuần dựng trên SQLite giả không được (cần SqlStorage của DO),
// nên test chạy qua worker (test/guildwar-worker.ts).
// Luật (số ở @nxt/data guildwar.json):
//   - Hai bên a, b. Ô dựng lúc init từ thành viên đã chụp: xếp lực chiến giảm dần, chia vòng tròn vào gates cổng (người mạnh nhất
//     cổng 1, kế cổng 2, ...), id ô `<cổng>-<thứ tự trong cổng>`. Bên ảo (bang ảo server sinh khi lẻ) có ô giả id người chơi `ao:<i>`.
//   - Lượt: mỗi người có ô attacksPerDay lượt mỗi ngày tính lượt (schedule.ts attackDay). reserve trừ lượt ngay lúc start_battle
//     (hook prepare, chạy đồng bộ nên hai lệnh song song của cùng người không vượt lượt), core từ chối thì release trả lượt, core
//     nhận thì bind gắn battleId. Không khóa ô: nhiều người đánh cùng một ô được, kết quả ghi lúc nộp (record).
//   - Sao: ô giữ sao cao nhất từng bị lấy; time của ô là thời gian trận đã lấy mức sao đó (lần đầu đạt). Sao của bên = tổng sao các
//     ô bên kia; thời gian của bên = tổng time các ô bên kia có sao. Nhiều sao thắng, bằng sao thì ít thời gian thắng, bằng cả hai
//     là hòa (winner rỗng, hai bên tính thua).
//   - Bang ảo đánh nhẹ theo lịch (phantomStep): mỗi ngày tính lượt trong giai đoạn đánh, max(1, floor(số ô / 5)) lượt; người đánh là
//     ô ảo ngẫu nhiên, ô bị đánh ngẫu nhiên trong các ô chưa đủ 3 sao, sao theo tỷ lệ lực chiến (PHANTOM_STARS). Rng theo warId và
//     ngày nên chạy lại cho cùng kết quả.
//   - finish: chốt kết quả (giai đoạn result); sau đó record bỏ qua.
import type { GuildWarCell, GuildWarLogEntry, GuildWarMap, GuildWarSide } from '@nxt/core';
import type { GuildWarData, GuildWarPhase } from '@nxt/data';
import { guildWarData } from '@nxt/data';
import { hashSeed, Rng } from '@nxt/sim';
import { cleanExtra, cleanPetInput, defaultContent } from '@nxt/core';
import type { PetInput, UnitInput } from '@nxt/sim';
import { attackDay } from './schedule';

export type Side = 'a' | 'b';
export const other = (s: Side): Side => (s === 'a' ? 'b' : 'a');

export interface CellInit {
  playerId: string;
  name: string;
  avatar?: string;
  /** Lực chiến đội phòng thủ, đã cộng petPower khi có Linh Thú. */
  power: number;
  team: UnitInput[];
  /** Linh Thú đã chụp (người thật; bang ảo không có). */
  pet?: PetInput;
  /** Đội phòng thủ 2, 3 (vòng cuối mùa). */
  extra?: UnitInput[][];
}

export interface WarSideInit {
  guildId: string;
  name: string;
  badge: string;
  virtual?: boolean;
  /** Tổng lực chiến top topPower lúc ghép. */
  power: number;
  cells: CellInit[];
}

export interface WarInit {
  warId: string;
  week: string;
  season: number;
  phase: GuildWarPhase;
  bump: number;
  a: WarSideInit;
  b: WarSideInit;
}

export interface WarContrib {
  playerId: string;
  side: Side;
  name: string;
  attacks: number;
  /** Sao mới góp cho bang (phần tăng thêm của ô). */
  stars: number;
}

export interface WarFinal {
  a: { stars: number; time: number };
  b: { stars: number; time: number };
  winner: Side | '';
  contrib: WarContrib[];
}

export type GuildWarExt = { war: string; cell: string; defender: { playerId: string; name: string; team: UnitInput[]; extra?: UnitInput[][]; pet?: PetInput }; attacksLeft: number; prevStars: number };

export interface WarStatusView {
  warId: string;
  side: Side;
  us: GuildWarSide;
  them: GuildWarSide;
  phase: GuildWarPhase;
  /** Lượt còn hôm nay của người xem (0 nếu không có ô). */
  attacksLeft: number;
  hasCell: boolean;
  result?: { win: boolean; myStars: number; myAttacks: number };
}

/** Tỷ lệ lực chiến (bên đánh / ô bị đánh) tối thiểu cho 3, 2, 1 sao của bang ảo. */
export const PHANTOM_STARS: readonly { ratio: number; stars: number }[] = [{ ratio: 1.2, stars: 3 }, { ratio: 1.0, stars: 2 }, { ratio: 0.85, stars: 1 }];
/** Thời gian trận của bang ảo (giây): base + ngẫu nhiên tới spread. */
const PHANTOM_TIME = { base: 50, spread: 35 };
const LOG_PAGE = 50;

interface MetaRow {
  war_id: string;
  week: string;
  season: number;
  phase: string;
  bump: number;
  a_guild: string; a_name: string; a_badge: string; a_virtual: number; a_power: number;
  b_guild: string; b_name: string; b_badge: string; b_virtual: number; b_power: number;
  phantom_days: string;
  final: string;
  [k: string]: SqlStorageValue;
}

interface CellRow {
  side: string;
  id: string;
  gate: number;
  ord: number;
  player_id: string;
  name: string;
  avatar: string;
  power: number;
  team: string;
  /** JSON PetInput, '' là không mang (cột thêm bằng ALTER với cặp đấu tạo trước đó). */
  pet: string;
  /** JSON đội 2, 3, '' là đánh một đội. */
  extra: string;
  stars: number;
  time: number;
  [k: string]: SqlStorageValue;
}

interface ResRow {
  token: string;
  player_id: string;
  side: string;
  cell: string;
  day: string;
  state: string;
  battle_id: string;
  [k: string]: SqlStorageValue;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS w_meta (id INTEGER PRIMARY KEY CHECK (id = 1), war_id TEXT NOT NULL, week TEXT NOT NULL, season INTEGER NOT NULL,
    phase TEXT NOT NULL, bump INTEGER NOT NULL DEFAULT 0,
    a_guild TEXT NOT NULL, a_name TEXT NOT NULL, a_badge TEXT NOT NULL, a_virtual INTEGER NOT NULL, a_power INTEGER NOT NULL,
    b_guild TEXT NOT NULL, b_name TEXT NOT NULL, b_badge TEXT NOT NULL, b_virtual INTEGER NOT NULL, b_power INTEGER NOT NULL,
    phantom_days TEXT NOT NULL DEFAULT '', final TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS w_cell (side TEXT NOT NULL, id TEXT NOT NULL, gate INTEGER NOT NULL, ord INTEGER NOT NULL, player_id TEXT NOT NULL,
    name TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT '', power INTEGER NOT NULL, team TEXT NOT NULL, stars INTEGER NOT NULL DEFAULT 0,
    time REAL NOT NULL DEFAULT 0, PRIMARY KEY (side, id))`,
  'CREATE INDEX IF NOT EXISTS w_cell_player ON w_cell (player_id)',
  `CREATE TABLE IF NOT EXISTS w_att (player_id TEXT NOT NULL, day TEXT NOT NULL, used INTEGER NOT NULL, PRIMARY KEY (player_id, day))`,
  `CREATE TABLE IF NOT EXISTS w_res (token TEXT PRIMARY KEY, player_id TEXT NOT NULL, side TEXT NOT NULL, cell TEXT NOT NULL, day TEXT NOT NULL,
    at INTEGER NOT NULL, state TEXT NOT NULL, battle_id TEXT NOT NULL DEFAULT '')`,
  'CREATE INDEX IF NOT EXISTS w_res_battle ON w_res (battle_id)',
  `CREATE TABLE IF NOT EXISTS w_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, attacker_id TEXT NOT NULL, attacker TEXT NOT NULL,
    side TEXT NOT NULL, cell TEXT NOT NULL, defender TEXT NOT NULL, stars INTEGER NOT NULL, gained INTEGER NOT NULL, time REAL NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS w_contrib (player_id TEXT PRIMARY KEY, side TEXT NOT NULL, name TEXT NOT NULL, attacks INTEGER NOT NULL DEFAULT 0,
    stars INTEGER NOT NULL DEFAULT 0)`
];

const randomToken = (): string => {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
};

const parseTeam = (s: string): UnitInput[] => {
  try {
    const t = JSON.parse(s) as unknown;
    return Array.isArray(t) ? (t as UnitInput[]) : [];
  } catch {
    return [];
  }
};

/** Linh Thú của ô (cột pet); rỗng, thiếu hay hỏng thì undefined. */
export const parsePet = (s: string): PetInput | undefined => {
  if (!s) return undefined;
  try {
    return cleanPetInput(JSON.parse(s) as unknown, defaultContent());
  } catch {
    return undefined;
  }
};

/** Đội 2, 3 của ô (cột extra); rỗng hay hỏng thì undefined. */
export const parseExtra = (s: string, first: readonly UnitInput[]): UnitInput[][] | undefined => {
  if (!s) return undefined;
  try {
    return cleanExtra(JSON.parse(s), first);
  } catch {
    return undefined;
  }
};

/** Sắp ô một bên: lực chiến giảm dần, chia vòng tròn vào gates cổng. */
export function layoutCells(cells: readonly CellInit[], gates: number): (CellInit & { id: string; gate: number; ord: number })[] {
  const g = Math.max(1, Math.floor(gates));
  return [...cells].sort((x, y) => y.power - x.power || x.playerId.localeCompare(y.playerId)).map((c, i) => {
    const gate = (i % g) + 1;
    const ord = Math.floor(i / g) + 1;
    return { ...c, id: `${gate}-${ord}`, gate, ord };
  });
}

/** Thắng thua theo sao rồi thời gian. */
export function winnerOf(a: { stars: number; time: number }, b: { stars: number; time: number }): Side | '' {
  if (a.stars !== b.stars) return a.stars > b.stars ? 'a' : 'b';
  if (a.stars === 0) return '';
  if (a.time !== b.time) return a.time < b.time ? 'a' : 'b';
  return '';
}

/** Sao bang ảo lấy được khi bên đánh lực atk đánh ô lực def. */
export function phantomStars(atk: number, def: number): number {
  const ratio = def > 0 ? atk / def : 99;
  return PHANTOM_STARS.find(s => ratio >= s.ratio)?.stars ?? 0;
}

export class WarCore {
  constructor(private readonly sql: SqlStorage, private readonly d: GuildWarData = guildWarData) {
    for (const s of SCHEMA) sql.exec(s);
    // Cặp đấu dựng trước khi có Linh Thú thì thêm cột pet cho w_cell (DO SQLite, không có file migration).
    if (!sql.exec('SELECT * FROM w_cell LIMIT 0').columnNames.includes('pet')) sql.exec("ALTER TABLE w_cell ADD COLUMN pet TEXT NOT NULL DEFAULT ''");
    if (!sql.exec('SELECT * FROM w_cell LIMIT 0').columnNames.includes('extra')) sql.exec("ALTER TABLE w_cell ADD COLUMN extra TEXT NOT NULL DEFAULT ''");
  }

  private meta(): MetaRow | null {
    return this.sql.exec<MetaRow>('SELECT * FROM w_meta WHERE id = 1').toArray()[0] ?? null;
  }

  get inited(): boolean {
    return !!this.meta();
  }

  /** Dựng cặp; gọi lại khi đã có thì bỏ qua (trả false). */
  init(w: WarInit, now: number): boolean {
    if (this.meta()) return false;
    const side = (x: WarSideInit) => [x.guildId, x.name, x.badge, x.virtual ? 1 : 0, Math.round(x.power)];
    this.sql.exec(
      `INSERT INTO w_meta (id, war_id, week, season, phase, bump, a_guild, a_name, a_badge, a_virtual, a_power, b_guild, b_name, b_badge, b_virtual,
        b_power, created_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      w.warId, w.week, w.season, w.phase, w.bump, ...side(w.a), ...side(w.b), now
    );
    for (const s of ['a', 'b'] as const) {
      for (const c of layoutCells(w[s].cells, this.d.gates)) {
        this.sql.exec(
          'INSERT INTO w_cell (side, id, gate, ord, player_id, name, avatar, power, team, pet, extra, stars, time) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)',
          s, c.id, c.gate, c.ord, c.playerId, c.name, c.avatar ?? '', Math.round(c.power), JSON.stringify(c.team), c.pet ? JSON.stringify(c.pet) : '',
          c.extra ? JSON.stringify(c.extra) : ''
        );
        if (!w[s].virtual) this.sql.exec('INSERT OR IGNORE INTO w_contrib (player_id, side, name) VALUES (?, ?, ?)', c.playerId, s, c.name);
      }
    }
    return true;
  }

  /** Hub đổi giai đoạn (và bump ngày lượt của bản dev). */
  setPhase(phase: GuildWarPhase, bump: number, now: number): void {
    const m = this.meta();
    if (!m) return;
    this.sql.exec('UPDATE w_meta SET phase = ?, bump = ? WHERE id = 1', phase, bump);
    this.phantomStep(now);
  }

  phase(): GuildWarPhase | null {
    return (this.meta()?.phase as GuildWarPhase | undefined) ?? null;
  }

  /** Bên của bang guildId (null là không thuộc cặp này). */
  sideOfGuild(guildId: string): Side | null {
    const m = this.meta();
    if (!m || !guildId) return null;
    return m.a_guild === guildId ? 'a' : m.b_guild === guildId ? 'b' : null;
  }

  private cellOf(playerId: string): CellRow | null {
    return this.sql.exec<CellRow>('SELECT * FROM w_cell WHERE player_id = ?', playerId).toArray()[0] ?? null;
  }

  private used(playerId: string, day: string): number {
    return this.sql.exec<{ used: number }>('SELECT used FROM w_att WHERE player_id = ? AND day = ?', playerId, day).toArray()[0]?.used ?? 0;
  }

  private sideView(m: MetaRow, s: Side): GuildWarSide {
    const o = other(s);
    const r = this.sql.exec<{ stars: number; time: number }>('SELECT COALESCE(SUM(stars), 0) AS stars, COALESCE(SUM(CASE WHEN stars > 0 THEN time ELSE 0 END), 0) AS time FROM w_cell WHERE side = ?', o).toArray()[0];
    const virtual = (s === 'a' ? m.a_virtual : m.b_virtual) === 1;
    return {
      guildId: s === 'a' ? m.a_guild : m.b_guild, name: s === 'a' ? m.a_name : m.b_name,
      ...((s === 'a' ? m.a_badge : m.b_badge) ? { badge: s === 'a' ? m.a_badge : m.b_badge } : {}),
      stars: r?.stars ?? 0, time: Math.round((r?.time ?? 0) * 10) / 10, ...(virtual ? { virtual: true } : {})
    };
  }

  private ext(m: MetaRow, target: CellRow, attacksLeft: number): GuildWarExt {
    const pet = parsePet(target.pet);
    const team = parseTeam(target.team);
    const extra = parseExtra(target.extra, team);
    return {
      war: m.war_id, cell: target.id,
      defender: { playerId: target.player_id, name: target.name, team, ...(extra ? { extra } : {}), ...(pet ? { pet } : {}) },
      attacksLeft, prevStars: target.stars
    };
  }

  /**
   * start_battle: người có ô ở bang guildId đánh ô cellId của bên kia. Trừ một lượt, trả token giữ lượt và ext. Không đánh được thì
   * { ext: null, reason }.
   */
  reserve(playerId: string, guildId: string, cellId: string, now: number): { token: string; ext: GuildWarExt } | { ext: null; reason: string } {
    const m = this.meta();
    if (!m) return { ext: null, reason: 'Không có cặp đấu này' };
    if (m.phase !== 'battle' || m.final) return { ext: null, reason: 'Ngoài giai đoạn đánh' };
    this.phantomStep(now);
    const mine = this.cellOf(playerId);
    if (!mine) return { ext: null, reason: 'Bạn không có ô trong trận này (vào bang sau lúc ghép cặp)' };
    const s = mine.side as Side;
    if ((s === 'a' ? m.a_guild : m.b_guild) !== guildId) return { ext: null, reason: 'Bạn không còn ở bang này' };
    const target = this.sql.exec<CellRow>('SELECT * FROM w_cell WHERE side = ? AND id = ?', other(s), String(cellId)).toArray()[0];
    if (!target) return { ext: null, reason: 'Ô không thuộc bang đối thủ' };
    const day = attackDay(now, m.bump);
    const used = this.used(playerId, day);
    if (used >= this.d.attacksPerDay) return { ext: null, reason: 'Hết lượt tấn công hôm nay' };
    this.sql.exec('INSERT INTO w_att (player_id, day, used) VALUES (?, ?, 1) ON CONFLICT (player_id, day) DO UPDATE SET used = used + 1', playerId, day);
    const token = randomToken();
    this.sql.exec('INSERT INTO w_res (token, player_id, side, cell, day, at, state) VALUES (?, ?, ?, ?, ?, ?, ?)', token, playerId, s, target.id, day, now, 'res');
    return { token, ext: this.ext(m, target, this.d.attacksPerDay - used) };
  }

  /** Core nhận start_battle: gắn battleId vào lượt đã giữ. */
  bind(token: string, battleId: string): boolean {
    const r = this.sql.exec<ResRow>('SELECT * FROM w_res WHERE token = ?', token).toArray()[0];
    if (!r || r.state !== 'res' || !battleId) return false;
    this.sql.exec("UPDATE w_res SET state = 'open', battle_id = ? WHERE token = ?", battleId, token);
    return true;
  }

  /** Core từ chối start_battle: trả lượt. */
  release(token: string): boolean {
    const r = this.sql.exec<ResRow>('SELECT * FROM w_res WHERE token = ?', token).toArray()[0];
    if (!r || r.state !== 'res') return false;
    this.sql.exec('UPDATE w_att SET used = MAX(0, used - 1) WHERE player_id = ? AND day = ?', r.player_id, r.day);
    this.sql.exec('DELETE FROM w_res WHERE token = ?', token);
    return true;
  }

  private openOf(playerId: string, battleId: string): ResRow | null {
    return this.sql.exec<ResRow>("SELECT * FROM w_res WHERE battle_id = ? AND player_id = ? AND state = 'open'", battleId, playerId).toArray()[0] ?? null;
  }

  /** submit_battle: ext của lượt đang mở (attacksLeft tính cả lượt này như lúc mở). Cả khi đã qua giai đoạn đánh, để core đóng phiên. */
  submitExt(playerId: string, battleId: string, now: number): GuildWarExt | null {
    const m = this.meta();
    const r = this.openOf(playerId, battleId);
    if (!m || !r) return null;
    const target = this.sql.exec<CellRow>('SELECT * FROM w_cell WHERE side = ? AND id = ?', other(r.side as Side), r.cell).toArray()[0];
    if (!target) return null;
    const left = Math.max(1, this.d.attacksPerDay - this.used(playerId, attackDay(now, m.bump)) + 1);
    return this.ext(m, target, Math.min(this.d.attacksPerDay, left));
  }

  /** Ghi kết quả lượt (hook publish của submit_battle). Gọi lại cùng battleId không ghi hai lần. */
  record(battleId: string, playerId: string, stars: number, time: number, now: number): { ok: boolean; gained: number; stars: number; skipped?: string } {
    const m = this.meta();
    const r = this.openOf(playerId, battleId);
    if (!m || !r) return { ok: false, gained: 0, stars: 0, skipped: 'Không có lượt đang mở' };
    this.sql.exec("UPDATE w_res SET state = 'done' WHERE token = ?", r.token);
    if (m.final) return { ok: false, gained: 0, stars: 0, skipped: 'Cặp đấu đã chốt' };
    const st = Math.max(0, Math.min(3, Math.floor(Number(stars) || 0)));
    const t = Number.isFinite(time) && time > 0 ? Math.round(time * 10) / 10 : 0;
    return { ok: true, ...this.apply(r.side as Side, r.cell, playerId, st, t, now) };
  }

  private apply(side: Side, cellId: string, attackerId: string, stars: number, time: number, now: number): { gained: number; stars: number } {
    const target = this.sql.exec<CellRow>('SELECT * FROM w_cell WHERE side = ? AND id = ?', other(side), cellId).toArray()[0];
    if (!target) return { gained: 0, stars: 0 };
    const gained = Math.max(0, stars - target.stars);
    if (gained > 0) this.sql.exec('UPDATE w_cell SET stars = ?, time = ? WHERE side = ? AND id = ?', stars, time, target.side, target.id);
    const attacker = this.cellOf(attackerId);
    const name = attacker?.name ?? attackerId;
    this.sql.exec(
      'INSERT INTO w_log (at, attacker_id, attacker, side, cell, defender, stars, gained, time) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      now, attackerId, name, side, cellId, target.name, stars, gained, time
    );
    this.sql.exec('UPDATE w_contrib SET attacks = attacks + 1, stars = stars + ? WHERE player_id = ?', gained, attackerId);
    return { gained, stars: Math.max(stars, target.stars) };
  }

  /** Bang ảo đánh một lần mỗi ngày tính lượt trong giai đoạn đánh (xem đầu file). Trả số lượt vừa đánh. */
  phantomStep(now: number): number {
    const m = this.meta();
    if (!m || m.phase !== 'battle' || m.final) return 0;
    const ps: Side | null = m.b_virtual ? 'b' : m.a_virtual ? 'a' : null;
    if (!ps) return 0;
    const day = attackDay(now, m.bump);
    const done = m.phantom_days ? m.phantom_days.split(',') : [];
    if (done.includes(day)) return 0;
    this.sql.exec('UPDATE w_meta SET phantom_days = ? WHERE id = 1', [...done, day].slice(-20).join(','));
    const mine = this.sql.exec<CellRow>('SELECT * FROM w_cell WHERE side = ? ORDER BY id', ps).toArray();
    if (!mine.length) return 0;
    const rng = new Rng(hashSeed('guildwar-phantom', m.war_id, day));
    const n = Math.max(1, Math.floor(mine.length / 5));
    let hits = 0;
    for (let i = 0; i < n; i++) {
      const targets = this.sql.exec<CellRow>('SELECT * FROM w_cell WHERE side = ? AND stars < 3 ORDER BY id', other(ps)).toArray();
      if (!targets.length) break;
      const atk = mine[rng.int(mine.length)]!;
      const def = targets[rng.int(targets.length)]!;
      const stars = phantomStars(atk.power, def.power);
      const time = stars ? Math.round((PHANTOM_TIME.base + rng.next() * PHANTOM_TIME.spread) * 10) / 10 : 0;
      this.apply(ps, def.id, atk.player_id, stars, time, now);
      hits++;
    }
    return hits;
  }

  status(guildId: string, playerId: string, now: number): WarStatusView | null {
    this.phantomStep(now);
    const m = this.meta();
    const s = this.sideOfGuild(guildId);
    if (!m || !s) return null;
    const cell = this.cellOf(playerId);
    const hasCell = !!cell && cell.side === s;
    const phase = m.phase as GuildWarPhase;
    const left = hasCell && phase === 'battle' && !m.final ? Math.max(0, this.d.attacksPerDay - this.used(playerId, attackDay(now, m.bump))) : 0;
    const out: WarStatusView = { warId: m.war_id, side: s, us: this.sideView(m, s), them: this.sideView(m, other(s)), phase, attacksLeft: left, hasCell };
    if (m.final) {
      const f = JSON.parse(m.final) as WarFinal;
      const c = f.contrib.find(x => x.playerId === playerId && x.side === s);
      out.result = { win: f.winner === s, myStars: c?.stars ?? 0, myAttacks: c?.attacks ?? 0 };
    }
    return out;
  }

  map(guildId: string, now: number): GuildWarMap | null {
    this.phantomStep(now);
    const m = this.meta();
    const s = this.sideOfGuild(guildId);
    if (!m || !s) return null;
    const cells = (side: Side, withTeam: boolean): GuildWarCell[] =>
      this.sql.exec<CellRow>('SELECT * FROM w_cell WHERE side = ? ORDER BY gate, ord', side).toArray().map(r => {
        const pet = withTeam ? parsePet(r.pet) : undefined;
        const extra = withTeam ? parseExtra(r.extra, parseTeam(r.team)) : undefined;
        return {
          id: r.id, gate: r.gate, playerId: r.player_id, name: r.name, ...(r.avatar ? { avatar: r.avatar } : {}), power: r.power,
          ...(withTeam ? { team: parseTeam(r.team) } : {}), ...(pet ? { pet } : {}), ...(extra ? { extra } : {}), stars: r.stars
        };
      });
    const multi = this.sql.exec("SELECT 1 AS x FROM w_cell WHERE extra != '' LIMIT 1").toArray().length > 0;
    return {
      warId: m.war_id, ...(multi ? { multi } : {}),
      us: { ...this.sideView(m, s), cells: cells(s, false) },
      them: { ...this.sideView(m, other(s)), cells: cells(other(s), true) }
    };
  }

  log(before: number, limit = LOG_PAGE): GuildWarLogEntry[] {
    const m = this.meta();
    if (!m) return [];
    const lim = Math.max(1, Math.min(LOG_PAGE, Math.floor(limit) || LOG_PAGE));
    const b = Number.isFinite(before) && before > 0 ? before : Number.MAX_SAFE_INTEGER;
    return this.sql.exec<{ at: number; attacker_id: string; attacker: string; side: string; cell: string; defender: string; stars: number; gained: number }>(
      'SELECT at, attacker_id, attacker, side, cell, defender, stars, gained FROM w_log WHERE at < ? ORDER BY at DESC, seq DESC LIMIT ?', b, lim
    ).toArray().map(r => ({
      at: r.at, attackerId: r.attacker_id, attacker: r.attacker, attackerGuild: r.side === 'a' ? m.a_name : m.b_name,
      cell: r.cell, defender: r.defender, stars: r.stars, gained: r.gained
    }));
  }

  /** Chốt kết quả (gọi lại trả kết quả đã chốt). */
  finish(now: number): WarFinal | null {
    const m = this.meta();
    if (!m) return null;
    if (m.final) return JSON.parse(m.final) as WarFinal;
    this.phantomStep(now);
    const sv = (s: Side) => {
      const v = this.sideView(m, s);
      return { stars: v.stars, time: v.time };
    };
    const a = sv('a');
    const b = sv('b');
    const contrib = this.sql.exec<{ player_id: string; side: string; name: string; attacks: number; stars: number }>(
      'SELECT player_id, side, name, attacks, stars FROM w_contrib ORDER BY side, stars DESC, player_id'
    ).toArray().map((r): WarContrib => ({ playerId: r.player_id, side: r.side as Side, name: r.name, attacks: r.attacks, stars: r.stars }));
    const final: WarFinal = { a, b, winner: winnerOf(a, b), contrib };
    this.sql.exec("UPDATE w_meta SET final = ?, phase = CASE WHEN phase = 'rest' THEN 'rest' ELSE 'result' END WHERE id = 1", JSON.stringify(final));
    return final;
  }

  /** Người ảo của bang guildId còn lượt hôm nay, kèm ô và lực chiến (lịch tự đánh của người ảo). */
  attackersLeft(guildId: string, isVirtual: (id: string) => boolean, now: number): { playerId: string; power: number; left: number }[] {
    const m = this.meta();
    const s = this.sideOfGuild(guildId);
    if (!m || !s || m.phase !== 'battle' || m.final) return [];
    const day = attackDay(now, m.bump);
    return this.sql.exec<CellRow>('SELECT * FROM w_cell WHERE side = ?', s).toArray()
      .filter(r => isVirtual(r.player_id))
      .map(r => ({ playerId: r.player_id, power: r.power, left: this.d.attacksPerDay - this.used(r.player_id, day) }))
      .filter(x => x.left > 0);
  }

  /** Ô bên kia của bang guildId (lực chiến, sao) để người ảo chọn. */
  targets(guildId: string): { id: string; power: number; stars: number }[] {
    const s = this.sideOfGuild(guildId);
    if (!s) return [];
    return this.sql.exec<{ id: string; power: number; stars: number }>('SELECT id, power, stars FROM w_cell WHERE side = ? ORDER BY id', other(s)).toArray()
      .map(r => ({ id: r.id, power: r.power, stars: r.stars }));
  }
}
