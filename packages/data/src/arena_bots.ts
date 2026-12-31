// Đối thủ bot của Đấu trường: ba đối thủ (dễ, vừa, khó) sinh tất định từ ArenaOfferBase (hạt giống và số đo người
// chơi lúc làm mới, core giữ trong state.arena.offer), nên màn hình, trận và server sau này thấy cùng một đội. Bảng xếp hạng bot
// sinh tất định theo mùa.
// Quy ước đội bot (số ở arena.json mục bot, lý do ở $comment và scripts/arena-lib.ts):
//   - Mẫu đội (bot.templates, chọn theo weight): mỗi ô một vai (hoặc vài vai để chọn), xếp sẵn để bật một trận pháp của
//     formations.json, hàng trước đỡ đòn hoặc chiến binh, tối đa bot.healers tướng hồi máu (validateArena giữ). Hồi máu không bị
//     thủ giảm nên đội nhiều hồi máu ở cấp cao gần như không chết trong 90 giây; luật giảm thủ của Đấu trường (modifiers) cho
//     phép một hồi máu.
//   - Tướng: tướng gacha thuộc bot.rarities, không trùng; với xác suất bot.bondChance ưu tiên tướng làm bật duyên (bonds.json)
//     với người đã chọn. Hết ứng viên thì nới bậc rồi nới vai.
//   - Cấp lấy từ đội tấn công; sao: SSR bằng sao trung bình, SR kém bot.srStarGap (kẹp vào khoảng của bậc); thức tỉnh khi sao từ
//     5 và cấp từ bot.awakenLevel (như người chơi đường cong: thức tỉnh SSR từ ngày 14).
//   - Lực chiến bot (teamPower) giải ra bằng bonus chỉ số (máu, công, thủ theo tỷ lệ bot.split) để bằng lực chiến mục tiêu
//     (teamPower tuyến tính theo bonus), không thấp hơn minBonus.
//   - Lực chiến mục tiêu của ô slot (arenaBotPower): lực chiến người chơi x tiers[slot].power x ranks[hạng theo điểm].power x
//     hệ số cấp (1 + bot.levelPower x (cấp - bot.levelRef), không dưới bot.levelMin). Hạng cao gặp bot nhỉnh hơn nên điểm tự dừng
//     ở hạng hợp sức đội; hệ số cấp bù chỗ trận cấp thấp dứt khoát hơn (thủ thấp, ít người sống sót) để tỷ lệ thắng theo ô giữ
//     gần nhau giữa các ngày.
// Bậc thang: bot ghế gốc s (seatBot) có ngày chơi seatBotDay(s), số đo nội suy dayRef theo ngày (seatBotRef: lực chiến x
// scale, cấp, sao, số UR seatBotUr), đội dựng bằng arenaBotTeam với Rng theo ghế (cùng mẫu đội, vai, duyên như bot cũ; ô UR lấy tướng
// UR đúng vai), tên seatBotName không trùng trong bảng. Không còn hệ số cấp và hệ số ô: scale của dayRef dò sao cho đội mẫu ngày N
// thắng bot cùng ngày khoảng 50% (scripts/arena-seats.ts). Phần bản điểm (arenaOpponents, arenaBotPower, arenaLadder) bỏ ở App.
import { hashSeed, Rng, teamPower } from '@nxt/sim';
import type { Bonus, PetInput, UnitInput } from '@nxt/sim';
import { arenaData, arenaRankIndex, botNames, seatBotDay, seatBotGrowth } from './arena';
import type { ArenaData, ArenaTemplateDef } from './arena';
import { bonds, content, heroes, heroOrder } from './content';
import { economy } from './items';
import { releaseAt, releaseData } from './release';
import type { ReleaseData } from './release';
import { progression } from './progression';

const HOUR_MS = 3600000;

/**
 * Mốc ms đầu tuần game (thứ Hai, giờ reset của economy.daily) chứa ngày game day (YYYY-MM-DD); ngày hỏng thì NaN. Như weekKey của core
 * nhưng ra mốc giờ.
 */
export function gameWeekStartOfDay(day: string, daily = economy.daily): number {
  const t = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(t)) return NaN;
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  return t - dow * 24 * HOUR_MS - (daily.utcOffsetHours - daily.resetHour) * HOUR_MS;
}

/** Mốc ms đầu tuần game chứa lúc now. */
export function gameWeekStartAt(now: number, daily = economy.daily): number {
  if (!Number.isFinite(now)) return NaN;
  const day = new Date(now + (daily.utcOffsetHours - daily.resetHour) * HOUR_MS).toISOString().slice(0, 10);
  return gameWeekStartOfDay(day, daily);
}

/**
 * Tướng hẹn giờ (release.json, có đè của admin nếu release mang overrides) được vào đội bot, bạn giả dựng ở tuần game bắt đầu lúc
 * weekStart chưa. Mùa 2 con-lai: tướng vào hồ bot từ tuần game sau tuần ra mắt (ra mắt trước đầu tuần đó); trước đó
 * bị loại vĩnh viễn. weekStart undefined hay NaN là cách cũ: mọi tướng có mục hẹn giờ đều không vào (Mê Cung, Bang chiến
 * dựng đội không theo giờ). Tướng không hẹn giờ luôn được.
 */
export function botHeroReady(id: string, weekStart?: number, release: ReleaseData = releaseData): boolean {
  const t = releaseAt(release, 'hero', id);
  if (t === null) return true;
  return weekStart !== undefined && Number.isFinite(weekStart) && t < weekStart;
}

/** Số đo người chơi lúc làm mới đối thủ. */
export interface ArenaOfferBase {
  /** Hạt giống bộ đối thủ (core: hashSeed theo save, mùa, số lần làm mới). */
  seed: number;
  /** Lực chiến đội tấn công (teamPower có Lục và trang bị). */
  power: number;
  points: number;
  /** Cấp và sao trung bình đội tấn công (làm tròn). */
  level: number;
  star: number;
}

export interface ArenaOpponent {
  /** Ô đối thủ, cũng là bậc (0 dễ, 1 vừa, 2 khó). */
  slot: number;
  name: string;
  points: number;
  /** Lực chiến đội bot (teamPower). */
  power: number;
  level: number;
  team: UnitInput[];
  /** Câu đối thủ nói. */
  line: string;
  /** Linh Thú của đội người thật đã chụp (bot không có). */
  pet?: PetInput;
}

/** Tên bot từ hạt giống rng; tránh tên trong taken (thử lại vài lần, cuối cùng thêm hậu tố số). */
function botName(rng: Rng, taken?: ReadonlySet<string>): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    const n = botNames.names[rng.int(botNames.names.length)]!;
    out = n.suffix ? `${n.name}_${1000 + rng.int(9000)}` : n.name;
    if (!taken?.has(out)) return out;
  }
  while (taken?.has(out)) out = `${out.replace(/_\d+$/, '')}_${1000 + rng.int(9000)}`;
  return out;
}

/** Mẫu đội theo weight. */
function pickTemplate(rng: Rng, d: ArenaData): ArenaTemplateDef {
  const ts = d.bot.templates;
  const total = ts.reduce((a, t) => a + (t.weight ?? 1), 0);
  let r = rng.next() * total;
  for (const t of ts) if ((r -= t.weight ?? 1) < 0) return t;
  return ts[ts.length - 1]!;
}

/** Người bật duyên với ai đó trong chosen. */
function bondsWith(id: string, chosen: readonly string[]): boolean {
  return bonds.some(b => b.heroes.includes(id) && b.heroes.some(h => h !== id && chosen.includes(h)));
}

/** Sao bot của bậc rarity (xem đầu file); UR (chỉ bot bậc thang có) như SSR. */
export function arenaBotStar(rarity: string, star: number, d: ArenaData = arenaData): number {
  const r = rarity as keyof typeof progression.starMax;
  const s = rarity === 'SSR' || rarity === 'UR' ? star : star - d.bot.srStarGap;
  return Math.min(progression.starMax[r], Math.max(progression.starStart[r], Math.round(s)));
}

/**
 * Đội bot (xem đầu file). ur là số ô (chọn ngẫu nhiên trong mẫu) lấy tướng UR đúng vai thay cho bot.rarities (bot bậc
 * thang ở ghế có UR); ur 0 thì không rút thêm số ngẫu nhiên nào, đội giống hệt trước đây. taken là tướng không được dùng
 * (đội 2 và 3 của bot).
 */
export function arenaBotTeam(
  rng: Rng, targetPower: number, level: number, star: number, d: ArenaData = arenaData, ur = 0, weekStart?: number, release: ReleaseData = releaseData,
  taken?: ReadonlySet<string>
): UnitInput[] {
  const tpl = pickTemplate(rng, d);
  const rarities = new Set(d.bot.rarities);
  const ids: string[] = [];
  const cells: number[] = [];
  const slots = tpl.slots.slice(0, d.bot.teamSize);
  const urSlots = new Set<number>();
  if (ur > 0) {
    const order = slots.map((_, i) => i);
    for (let k = 0; k < Math.min(ur, order.length); k++) urSlots.add(order.splice(rng.int(order.length), 1)[0]!);
  }
  for (const [i, slot] of slots.entries()) {
    const free = (id: string) => !ids.includes(id) && !taken?.has(id) && !heroes[id]!.monster && botHeroReady(id, weekStart, release);
    const byRole = heroOrder.filter(id => free(id) && slot.roles.includes(heroes[id]!.role));
    let pool: string[];
    if (urSlots.has(i)) {
      pool = byRole.filter(id => heroes[id]!.rarity === 'UR');
      if (!pool.length) pool = heroOrder.filter(id => free(id) && heroes[id]!.rarity === 'UR');
    } else pool = byRole.filter(id => rarities.has(heroes[id]!.rarity));
    if (!pool.length) pool = byRole;
    if (!pool.length) pool = heroOrder.filter(free);
    if (ids.length && d.bot.bondChance > 0 && rng.chance(d.bot.bondChance)) {
      const linked = pool.filter(id => bondsWith(id, ids));
      if (linked.length) pool = linked;
    }
    ids.push(rng.pick(pool));
    cells.push(slot.cell);
  }
  const base: UnitInput[] = ids.map((id, i) => {
    const st = arenaBotStar(heroes[id]!.rarity, star, d);
    return { heroId: id, level: Math.max(1, level), star: st, cell: cells[i]!, ...(st >= 5 && level >= d.bot.awakenLevel ? { awakened: true } : {}) };
  });
  const sp = d.bot.split;
  const withBonus = (b: number): UnitInput[] => base.map(u => ({
    ...u,
    bonus: b ? ([{ stat: 'hp', value: b * sp.hp }, { stat: 'atk', value: b * sp.atk }, { stat: 'def', value: b * sp.def }] as Bonus[]).filter(x => x.value !== 0) : []
  }));
  const p0 = teamPower(base, content);
  const p1 = teamPower(withBonus(1), content);
  const b = Math.max(d.bot.minBonus, p1 > p0 ? (targetPower - p0) / (p1 - p0) : 0);
  return withBonus(Math.round(b * 1e4) / 1e4);
}

/** Lực chiến mục tiêu của bot ô slot (xem đầu file). Bản điểm: bỏ ở. */
export function arenaBotPower(base: ArenaOfferBase, slot: number, d: ArenaData = arenaData): number {
  const t = d.tiers[Math.min(d.tiers.length - 1, Math.max(0, slot))]!;
  const lv = Math.max(d.bot.levelMin, 1 + d.bot.levelPower * (base.level - d.bot.levelRef));
  return base.power * t.power * (d.ranks[arenaRankIndex(base.points, d)]!.power ?? 1) * lv;
}

/** Ba đối thủ của bộ base, theo thứ tự ô (dễ, vừa, khó). Tất định, ba tên khác nhau. Bản điểm: bỏ ở. */
export function arenaOpponents(base: ArenaOfferBase, d: ArenaData = arenaData): ArenaOpponent[] {
  const names = new Set<string>();
  return d.tiers.map((t, slot) => {
    const rng = new Rng(hashSeed('arena', base.seed, slot));
    const name = botName(rng, names);
    names.add(name);
    const team = arenaBotTeam(rng, arenaBotPower(base, slot, d), base.level, base.star, d);
    const jitter = d.pointJitter > 0 ? rng.int(2 * d.pointJitter + 1) - d.pointJitter : 0;
    const line = botNames.lines.length ? botNames.lines[rng.int(botNames.lines.length)]! : '';
    return {
      slot, name, points: Math.max(0, base.points + t.points + jitter), power: Math.round(teamPower(team, content)), level: base.level, team, line
    };
  });
}

/**
 * Người hay bot đang ngồi một ghế bậc thang, dùng làm đối thủ (ô slot của bộ, hạng rank lúc dựng bộ). kind 'bot' có
 * seat là ghế gốc (đội dựng lại bằng seatBot(seat)); kind 'player' có playerId và team là đội phòng thủ đã chụp kèm chỉ số.
 */
export interface ArenaSeatFoe {
  rank: number;
  slot: number;
  kind: 'bot' | 'player';
  seat?: number;
  playerId?: string;
  name: string;
  power: number;
  level: number;
  team: UnitInput[];
  line: string;
  /** Đội 2 và đội 3 cho lượt ba đội (team là đội 1), không trùng tướng. Thiếu là chỉ đánh được một đội. */
  extra?: UnitInput[][];
  avatar?: string;
  frame?: string;
  /** Id cờ hiệu của người thật. */
  flag?: string;
  /** Linh Thú đội phòng thủ đã chụp của người thật (bot không có); power đã cộng petPower. */
  pet?: PetInput;
}

/** Một dòng bảng bậc thang (màn Đấu trường, bảng xếp hạng). me là chính người xem. */
export interface ArenaSeatRow {
  rank: number;
  kind: 'bot' | 'player';
  name: string;
  power: number;
  playerId?: string;
  avatar?: string;
  frame?: string;
  me?: boolean;
}

/** Trả lời route GET /v1/arena/seats: top bảng, quanh mình, hạng và kỷ lục của mình (0 là chưa vào). */
export interface ArenaSeatsBoard {
  top: ArenaSeatRow[];
  around: ArenaSeatRow[];
  me: { rank: number; bestRank: number };
}

/** Số đo bot ở ngày chơi at: nội suy tuyến tính theo ngày giữa hai dòng dayRef (kẹp hai đầu), lực chiến đã nhân scale của dòng. */
export interface SeatBotRef { day: number; power: number; level: number; star: number; ur: number }

/**
 * Số UR của bot ở ngày chơi at: 0 trước ngày của dòng dayRef đầu tiên có ur; từ giữa ngày đó và ngày dòng cuối trở lên là 2, còn lại
 * 1 (curve mặc định: ghế 1 tới 3 hai UR, ghế 4 tới 10 một UR).
 */
export function seatBotUr(at: number, d: ArenaData = arenaData): number {
  const refs = d.seats.dayRef;
  const first = refs.find(r => r.ur);
  if (!first || at < first.day - 1e-9) return 0;
  const last = refs[refs.length - 1]!.day;
  return at >= (first.day + last) / 2 - 1e-9 && last > first.day ? 2 : 1;
}

export function seatBotRef(at: number, d: ArenaData = arenaData): SeatBotRef {
  const refs = d.seats.dayRef;
  let lo = refs[0]!;
  let hi = refs[refs.length - 1]!;
  if (at <= lo.day) hi = lo;
  else if (at >= hi.day) lo = hi;
  else for (let i = 1; i < refs.length; i++) if (refs[i]!.day >= at) { lo = refs[i - 1]!; hi = refs[i]!; break; }
  const t = hi.day === lo.day ? 0 : (at - lo.day) / (hi.day - lo.day);
  const mix = (a: number, b: number) => a + (b - a) * t;
  return {
    day: at,
    power: mix(lo.power * (lo.scale ?? 1), hi.power * (hi.scale ?? 1)),
    level: Math.max(1, Math.round(mix(lo.level, hi.level))),
    star: Math.max(1, Math.round(mix(lo.star, hi.star))),
    ur: seatBotUr(at, d)
  };
}

/**
 * Đội bot của ngày chơi at với rng (đã dùng cho tên): mẫu đội, tướng, sao, cấp như đội bot cũ (arenaBotTeam), thêm UR theo seatBotUr,
 * lực chiến giải bằng bonus chỉ số cho bằng seatBotRef(at).power x growth. Test và script đo dùng thẳng để có nhiều đội cùng ngày.
 */
export function seatBotTeam(
  rng: Rng, at: number, growth = 1, d: ArenaData = arenaData, weekStart?: number, release: ReleaseData = releaseData
): UnitInput[] {
  const ref = seatBotRef(at, d);
  return arenaBotTeam(rng, ref.power * growth, ref.level, ref.star, d, ref.ur, weekStart, release);
}

let seatNameCache: { size: number; key: number; order: number[] } | undefined;

/**
 * Tên bot ghế gốc seat, không trùng trong size ghế: hoán vị tất định của [0, size) (hashSeed('arena-seat-names')) cho mỗi ghế một số
 * k khác nhau; tên là botNames[k % số tên], vòng đầu (k < số tên) giữ tên gốc (tên có suffix thêm _<4 chữ số>), từ vòng hai mọi tên
 * thêm _<4 chữ số> = 1000 + (băm tên + vòng x 1543) mod 9000, khác nhau giữa các vòng của cùng một tên (1543 nguyên tố cùng nhau với
 * 9000). Ghế ngoài [1, size] dùng số ngẫu nhiên theo ghế (không bảo đảm khác).
 */
export function seatBotName(seat: number, d: ArenaData = arenaData): string {
  const names = botNames.names;
  const size = d.seats.size;
  if (seatNameCache?.size !== size || seatNameCache.key !== names.length) {
    const order = Array.from({ length: size }, (_, i) => i);
    const rng = new Rng(hashSeed('arena-seat-names', size));
    for (let i = order.length - 1; i > 0; i--) {
      const j = rng.int(i + 1);
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    seatNameCache = { size, key: names.length, order };
  }
  const k = seat >= 1 && seat <= size ? seatNameCache.order[seat - 1]! : hashSeed('arena-seat-name', seat);
  const idx = k % names.length;
  const round = Math.floor(k / names.length);
  const n = names[idx]!;
  if (round === 0 && !n.suffix) return n.name;
  return `${n.name}_${1000 + ((hashSeed('arena-seat-suffix', idx) + round * 1543) % 9000)}`;
}

/**
 * Bot ghế gốc seat lúc ngày game day (YYYY-MM-DD): ngày chơi seatBotDay(seat), đội seatBotTeam theo Rng(hashSeed('arena-seat', seat))
 * nhân seatBotGrowth(seat, day), tên seatBotName, câu nói từ botNames.lines. Tất định: cùng ghế cùng ngày cho cùng đội, cùng lực
 * chiến; khác ngày chỉ đổi khi growthPerWeek khác 0 (cùng tướng, bonus khác), hoặc khi sang tuần game có tướng hẹn giờ mới vào hồ
 * bot (botHeroReady với đầu tuần game của day; release là bảng hẹn giờ, mặc định release.json không đè). Ngày game day là mốc thời
 * gian duy nhất của đội: core (offline) và ArenaLadder (server) cùng gọi với dayKey(now), đội đối thủ chụp trong ArenaSeatFoe.team.
 */
export function seatBot(seat: number, day: string, d: ArenaData = arenaData, release: ReleaseData = releaseData): Omit<ArenaSeatFoe, 'rank' | 'slot'> {
  const rng = new Rng(hashSeed('arena-seat', seat));
  const at = seatBotDay(seat, d);
  const team = seatBotTeam(rng, at, seatBotGrowth(seat, day, d), d, gameWeekStartOfDay(day), release);
  const line = botNames.lines.length ? botNames.lines[rng.int(botNames.lines.length)]! : '';
  return { kind: 'bot', seat, name: seatBotName(seat, d), power: Math.round(teamPower(team, content)), level: team[0]?.level ?? 1, team, line };
}

/**
 * Đội 2 và đội 3 của một bot có đội 1 là team, lực chiến đội 1 là power: cùng cấp, sao, không trùng tướng, lực chiến theo
 * seats.multi.botPower. Tất định theo seed.
 */
export function botExtraTeams(
  seed: number, team: readonly UnitInput[], power: number, level: number, star: number, d: ArenaData = arenaData, weekStart?: number, release: ReleaseData = releaseData
): UnitInput[][] {
  const taken = new Set(team.map(u => u.heroId));
  return d.seats.multi.botPower.map((k, i) => {
    let lv = level;
    let out = arenaBotTeam(new Rng(hashSeed(seed, 'extra', i)), power * k, lv, star, d, 0, weekStart, release, taken);
    // Bonus không xuống dưới minBonus: đội còn quá mạnh thì hạ cấp, vẫn đúng những tướng đó.
    while (lv > 1 && teamPower(out, content) > power * k * 1.05) {
      lv = Math.max(1, Math.floor(lv * 0.85));
      out = arenaBotTeam(new Rng(hashSeed(seed, 'extra', i)), power * k, lv, star, d, 0, weekStart, release, taken);
    }
    for (const u of out) taken.add(u.heroId);
    return out;
  });
}

/** Đội 2 và đội 3 của bot ghế seat (đội 1 là seatBot(seat, day).team). Tách khỏi seatBot vì chỉ lượt ba đội mới cần. */
export function seatBotExtra(seat: number, day: string, d: ArenaData = arenaData, release: ReleaseData = releaseData): UnitInput[][] {
  const bot = seatBot(seat, day, d, release);
  const ref = seatBotRef(seatBotDay(seat, d), d);
  return botExtraTeams(hashSeed('arena-seat-extra', seat), bot.team, bot.power, ref.level, ref.star, d, gameWeekStartOfDay(day), release);
}

export interface ArenaLadderRow { name: string; points: number }

/**
 * Bảng xếp hạng bot của mùa season quanh điểm points (chưa gồm người chơi), xếp điểm giảm dần. Tất định theo mùa (tên, độ lệch
 * điểm), điểm trải đều trong [points - spread, points + spread] (mỗi bot một khoảng bằng nhau, lệch ngẫu nhiên trong khoảng),
 * cửa sổ dời lên khi chạm 0; tên không trùng trong một bảng. Bản điểm: bỏ ở (bảng thật là ArenaSeatsBoard).
 */
export function arenaLadder(season: number, points: number, d: ArenaData = arenaData): ArenaLadderRow[] {
  const rng = new Rng(hashSeed('arena-ladder', season));
  const { size, spread } = d.ladder;
  const lo = Math.max(0, points - spread);
  const step = (2 * spread) / size;
  const names = new Set<string>();
  const rows: ArenaLadderRow[] = [];
  for (let i = 0; i < size; i++) {
    const name = botName(rng, names);
    names.add(name);
    rows.push({ name, points: Math.round(lo + (i + rng.next()) * step) });
  }
  return rows.sort((a, b) => b.points - a.points);
}
