// Đấu trường bản bot (giai đoạn 1 chưa có server): đặt đội phòng thủ, khiêu chiến 1 trong 3 đối thủ
// là bot sinh từ roster (arena_bots.ts) với lực chiến quanh đội tấn công của người chơi, 5 vé mỗi ngày, thắng cộng điểm, thua
// trừ ít, hạng theo điểm, mùa 8 tuần. Số liệu ở arena.json, chữ ở text/arena.vi.json và text/bot_names.vi.json; logic (vé,
// lượt, điểm, mùa, thư thưởng, xem) ở @nxt/core reducers/arena.ts.
// Quy ước:
//   - Mùa: số thứ tự từ 1, mỗi mùa seasonWeeks tuần tính từ epoch (thứ Hai). arenaSeason(ngày game).
//   - Hạng: bậc ranks cao nhất có points không quá điểm (ranks tăng dần, bậc đầu 0).
//   - Bậc đối thủ (tiers, chỉ số 0 dễ, 1 vừa, 2 khó): lực chiến bot bằng power x lực chiến đội tấn công x power của hạng
//     hiện tại (ranks.power), điểm bot bằng điểm người chơi cộng points (cộng lệch ngẫu nhiên trong pointJitter).
//     Thắng cộng win, thua cộng lose (âm), điểm không dưới 0.
//   - Thưởng lượt (arenaFightReward): fight.win hay fight.lose cộng vàng goldMinutes phút treo máy ở ải đã qua.
//   - Hết mùa: thưởng season.rewards theo hạng lúc hết mùa (gửi thư), điểm về season.reset theo hạng đó.
//   - Phòng thủ luôn tự động; hết maxTime giây thì bên phòng thủ (bot) thắng (luật sim sẵn có).
// Đấu trường bậc thang, khối seats, ArenaSeatsData: hạng theo vị trí thay cho điểm. Hàm seat* ở dưới dùng chung cho core
// (offline) và server (ArenaLadder); số đo và lý do ở $comment của seats, script pnpm --filter @nxt/data arena:seats, test
// arena-seats.test.ts và arena-seats-balance.test.ts. Phần bản điểm (ranks, tiers, startPoints, pointJitter, season.reset, ladder,
// arenaRankIndex, arenaRankOf, arenaSeasonEnd) còn giữ cho migrate save cũ và lượt cũ, lý do ở mục "bản điểm còn giữ" bên dưới.
import type { Modifier } from '@nxt/sim';
import { activeFormations, hashSeed, MODIFIER_KINDS, Rng } from '@nxt/sim';
import type { Reward } from './items';
import type { ItemId } from './items';
import { economy, mergeReward } from './items';
import { gameDayKey, gameDayStart } from './game-time';
import type { GameDaily } from './game-time';
import { idleRate } from './idle';
import { formations as formationDefs } from './content';
import { MAX_STAGE, stageChapterId, STAGES_PER_CHAPTER } from './stages';
import type { FeatureId } from './unlocks';
import arenaJson from './arena.json';
import arenaTextJson from './text/arena.vi.json';
import botNamesJson from './text/bot_names.vi.json';

/** Hạng theo điểm (bản điểm, ranks): bỏ ở, id giữ làm id dải (seats.bands, season.rewards). */
export interface ArenaRankDef {
  id: string;
  /** Điểm tối thiểu của hạng; hạng đầu 0. */
  points: number;
  /** Hệ số lực chiến bot ở hạng này (nhân thêm vào tiers.power); không ghi là 1. */
  power?: number;
}

/** Mẫu đội bot: mỗi ô một vai (hoặc vài vai để chọn), theo thứ tự chọn tướng; weight là trọng số chọn mẫu (không ghi là 1). */
export interface ArenaTemplateDef {
  id: string;
  /** Trận pháp mà các ô của mẫu bật (formations.json), để kiểm dữ liệu và ghi chú. */
  formation: string;
  weight?: number;
  slots: { cell: number; roles: string[] }[];
}

/** Bậc đối thủ theo ô (bản điểm, tiers): bỏ ở. */
export interface ArenaTierDef {
  /** Hệ số lực chiến bot so với đội tấn công. */
  power: number;
  /** Điểm bot lệch so với điểm người chơi. */
  points: number;
  /** Điểm cộng khi thắng, cộng khi thua (âm). */
  win: number;
  lose: number;
}

export interface ArenaData {
  feature: FeatureId;
  ticket: ItemId;
  currency: ItemId;
  epoch: string;
  seasonWeeks: number;
  maxTime: number;
  startPoints: number;
  historyMax: number;
  /** Bản điểm: bỏ ở (cùng startPoints, tiers, pointJitter, season.reset, ladder). */
  ranks: ArenaRankDef[];
  /** Ba bậc đối thủ, chỉ số là ô đối thủ (0 dễ, 1 vừa, 2 khó). Bản điểm: bỏ ở. */
  tiers: ArenaTierDef[];
  pointJitter: number;
  /** Làm mới đối thủ: free lần miễn phí mỗi ngày, sau đó gem[lần trả thứ i] kim cương; hết bảng thì hết lượt. */
  refresh: { free: number; gem: number[] };
  /**
   * Sinh đội bot (arena_bots.ts): số người, mỗi vai tối đa roleCap trong một mẫu, số tướng hồi máu tối đa trong một mẫu, bonus
   * chỉ số thấp nhất khi giải lực chiến, bậc tướng được chọn, SR kém SSR mấy sao, cấp thức tỉnh, tỷ lệ bonus máu công thủ, xác
   * suất ưu tiên duyên, các mẫu đội.
   */
  bot: {
    teamSize: number; roleCap: number; healers: number; minBonus: number; rarities: string[]; srStarGap: number; awakenLevel: number;
    split: { hp: number; atk: number; def: number }; bondChance: number; templates: ArenaTemplateDef[];
    /** Hệ số lực chiến bot theo cấp: 1 + levelPower x (cấp - levelRef), không dưới levelMin. */
    levelPower: number; levelRef: number; levelMin: number;
  };
  /** Luật trận Đấu trường (BattleInput.modifiers, client truyền vào trận arena); rỗng là không luật. */
  modifiers: Modifier[];
  fight: { win: Reward; lose: Reward; goldMinutes: number };
  season: { rewards: Record<string, Reward>; reset: Record<string, number> };
  /** Bảng xếp hạng bot (arena_bots.ts arenaLadder): số bot, khoảng điểm trải hai phía quanh điểm người chơi. Bỏ ở. */
  ladder: { size: number; spread: number };
  /** Đấu trường bậc thang (xem ArenaSeatsData). Các trường điểm ở trên bỏ dần, ghép cuối phase xóa. */
  seats: ArenaSeatsData;
}

/**
 * Dải hạng: huy hiệu 6 bậc cũ thành dải theo hạng bậc thang. Xếp từ dải cao xuống; maxRank là hạng thấp nhất còn
 * thuộc dải (Thiên Thư 10, Kim Cương 50); dải cuối maxRank 0 là mọi hạng còn lại và người chưa vào (Đồng, ngoài bảng).
 */
export interface ArenaBandDef { id: string; maxRank: number }

/**
 * Đấu trường bậc thang. Hạng 1 là cao nhất. Lúc mở server size ghế đầu do bot giữ (bot ghế
 * s ngồi hạng s); người mở Đấu trường đứng sau người cuối cùng (hạng size + 1 trở xuống). Thắng người hạng cao hơn thì đổi chỗ;
 * thua giữ nguyên; bị đánh bại lúc phòng thủ thì tụt xuống chỗ người đánh. Bot không tấn công; bot bị đẩy xuống giữ đội của ghế gốc.
 */
export interface ArenaSeatsData {
  /** Số ghế bot lúc mở server. */
  size: number;
  /** Số đối thủ mỗi bộ (ô 0 gần nhất, ô picks - 1 xa nhất là "nhảy cóc"). */
  picks: number;
  /**
   * Lượt ba đội (thắng 2 trên 3) cho người khiêu chiến đang đứng hạng 1 tới maxRank. waitMs là hạn mở trận kế sau khi nộp trận
   * trước, quá hạn thì thua lượt. botPower là lực chiến đội 2, đội 3 của bot so với đội 1.
   */
  multi: { maxRank: number; waitMs: number; botPower: [number, number] };
  /** Hạng từ topWindow trở lên (số nhỏ) thấy picks người ngay trên. */
  topWindow: number;
  /** Khoảng tìm đối thủ của hạng r: [r - max(minSpan, floor(spanPct x r)), r - 1]; hạng ngoài size dùng outsideSpan. */
  minSpan: number;
  spanPct: number;
  outsideSpan: number;
  /** Ngày chơi tương ứng lực chiến bot theo hạng ghế gốc (nội suy theo log hạng), xếp hạng tăng dần. */
  curve: { rank: number; day: number }[];
  /**
   * Số đo đội mẫu ngày N (đường cong, scripts/arena-seats.ts) để dựng bot: lực chiến, cấp, sao trung bình, có UR
   * không; xếp day tăng dần. scale (không ghi là 1) nhân vào lực chiến bot để đội mẫu ngày N thắng bot cùng ngày khoảng 50% (lực
   * chiến không phản ánh đúng sức đánh ở luật Đấu trường, lệch khác nhau theo ngày).
   */
  dayRef: { day: number; power: number; level: number; star: number; ur?: boolean; scale?: number }[];
  /** Ngày mở bậc thang (YYYY-MM-DD), mốc tính tuần cho growthPerWeek. */
  openDay: string;
  /** Hệ số tăng lực mỗi tuần kể từ openDay cho bot ghế gốc từ growthTop trở lên; 0 là không tăng. */
  growthPerWeek: number;
  growthTop: number;
  /** Thưởng thêm khi thắng ô xa nhất (nhảy cóc). */
  jump: Reward;
  /** Giờ Việt Nam chốt thưởng ngày theo hạng (21 là 21:00). */
  dailyHour: number;
  /** Số ngày thưởng ngày tối đa trả bù khi lâu không vào. */
  dailyBacklog: number;
  /** Thưởng ngày theo hạng: dòng đầu có maxRank không nhỏ hơn hạng; dòng cuối maxRank 0 là mọi hạng còn lại. */
  daily: { maxRank: number; reward: Reward }[];
  /** Thưởng kỷ lục: kim cương mỗi hạng leo được trong khoảng tới maxRank (xếp maxRank tăng dần), trả một lần khi vượt kỷ lục. */
  best: { maxRank: number; gems: number }[];
  bands: ArenaBandDef[];
}

/** Người đứng hạng rank khiêu chiến bằng ba đội. */
export const seatMulti = (rank: number, d: ArenaData = arenaData): boolean => rank > 0 && rank <= d.seats.multi.maxRank;

/** Hạng coi như "chưa vào" khi tính kỷ lục và dải: 0 thì là ngoài bảng. */
const seatOrOutside = (rank: number, d: ArenaData) => (rank > 0 ? rank : d.seats.size + 1);

/** Chỉ số dải của hạng rank (0 là chưa vào, thuộc dải cuối). */
export function seatBandIndex(rank: number, d: ArenaData = arenaData): number {
  const bands = d.seats.bands;
  const r = seatOrOutside(rank, d);
  const i = bands.findIndex(b => b.maxRank > 0 && r <= b.maxRank);
  return i >= 0 ? i : bands.length - 1;
}

export function seatBand(rank: number, d: ArenaData = arenaData): ArenaBandDef {
  return d.seats.bands[seatBandIndex(rank, d)]!;
}

/**
 * Độ rộng khoảng tìm đối thủ của hạng rank (xem ArenaSeatsData): top topWindow thấy picks người ngay trên, hạng trong bảng
 * max(minSpan, floor(spanPct x hạng)), ngoài bảng (và 0 là chưa vào) outsideSpan ghế cuối bảng.
 */
export function seatSpan(rank: number, d: ArenaData = arenaData): number {
  const s = d.seats;
  const r = seatOrOutside(rank, d);
  if (r <= s.topWindow) return s.picks;
  if (r > s.size) return s.outsideSpan;
  return Math.max(s.minSpan, Math.floor(s.spanPct * r));
}

/**
 * Hạng của bộ đối thủ cho người ở hạng rank với hạt giống seed, ô 0 gần nhất tới ô cuối xa nhất (số hạng giảm dần theo ô, không
 * trùng, đều nằm trên rank). Khoảng tìm: trong bảng [rank - seatSpan, rank - 1]; ngoài bảng (hạng trên size, 0 là chưa vào) luôn là
 * outsideSpan ghế cuối bảng [size - outsideSpan + 1, size] ("người ngoài bảng thấy bot hạng 950 tới 1.000"), nên người hạng 5.000
 * cũng vào bảng bằng một trận thắng như người hạng 1.001. Khoảng chia picks đoạn đều từ gần tới xa, mỗi đoạn bốc một hạng bằng
 * Rng(hashSeed('arena-targets', seed, rank)); khoảng hẹp hơn picks thì lấy hết (hạng 2 chỉ có [1], hạng 1 mảng rỗng).
 * Server (ArenaLadder) và core offline dùng chung hàm này.
 */
export function seatTargets(rank: number, seed: number, d: ArenaData = arenaData): number[] {
  const s = d.seats;
  const r = seatOrOutside(rank, d);
  const hi = r > s.size ? s.size : r - 1;
  const lo = Math.max(1, r > s.size ? s.size - s.outsideSpan + 1 : r - seatSpan(r, d));
  if (hi < 1 || lo > hi) return [];
  const width = hi - lo + 1;
  const n = Math.min(s.picks, width);
  const rng = new Rng(hashSeed('arena-targets', seed >>> 0, r));
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = hi - Math.floor((i * width) / n);
    const b = hi - Math.floor(((i + 1) * width) / n) + 1;
    out.push(b + rng.int(a - b + 1));
  }
  return out;
}

/** Hạng ghế gốc ứng với ngày chơi day (nghịch đảo seatBotDay, làm tròn): người đúng đường cong ngày day đứng quanh đây. */
export function seatOfDay(day: number, d: ArenaData = arenaData): number {
  const c = d.seats.curve;
  if (c.length === 0) return d.seats.size;
  if (day >= c[0]!.day) return c[0]!.rank;
  for (let i = 1; i < c.length; i++) {
    const a = c[i - 1]!;
    const b = c[i]!;
    if (day >= b.day) {
      const t = (day - a.day) / (b.day - a.day);
      return Math.round(Math.exp(Math.log(a.rank) + (Math.log(b.rank) - Math.log(a.rank)) * t));
    }
  }
  return c[c.length - 1]!.rank;
}

/** Ngày chơi ứng với lực chiến bot ghế gốc seat (nội suy theo log hạng giữa các mốc curve). */
export function seatBotDay(seat: number, d: ArenaData = arenaData): number {
  const c = d.seats.curve;
  if (c.length === 0) return 1;
  const s = Math.max(1, seat);
  if (s <= c[0]!.rank) return c[0]!.day;
  for (let i = 1; i < c.length; i++) {
    const a = c[i - 1]!;
    const b = c[i]!;
    if (s <= b.rank) {
      const t = (Math.log(s) - Math.log(a.rank)) / (Math.log(b.rank) - Math.log(a.rank));
      return a.day + (b.day - a.day) * t;
    }
  }
  return c[c.length - 1]!.day;
}

/** Hệ số tăng lực theo tuần của bot ghế gốc seat lúc ngày game day (YYYY-MM-DD). */
export function seatBotGrowth(seat: number, day: string, d: ArenaData = arenaData): number {
  const s = d.seats;
  if (!(s.growthPerWeek > 0) || seat > s.growthTop) return 1;
  const t = Date.parse(`${day}T00:00:00Z`);
  const o = Date.parse(`${s.openDay}T00:00:00Z`);
  if (Number.isNaN(t) || Number.isNaN(o) || t <= o) return 1;
  return 1 + s.growthPerWeek * Math.floor((t - o) / (7 * DAY_MS));
}

/** Thưởng ngày (21:00) theo hạng; 0 là chưa vào thì không có. */
export function seatDailyReward(rank: number, d: ArenaData = arenaData): Reward {
  if (!(rank > 0)) return [];
  const row = d.seats.daily.find(x => x.maxRank > 0 && rank <= x.maxRank) ?? d.seats.daily.find(x => x.maxRank === 0);
  return mergeReward(row?.reward ?? []);
}

/** Tổng kim cương kỷ lục tích được khi leo từ ngoài bảng tới hạng rank (làm tròn xuống). */
function bestTotal(rank: number, d: ArenaData): number {
  const s = d.seats;
  const r = seatOrOutside(rank, d);
  let total = 0;
  let prev = 0;
  for (const b of s.best) {
    const top = Math.max(prev + 1, r);
    if (top <= b.maxRank) total += (b.maxRank - top + 1) * b.gems;
    prev = b.maxRank;
  }
  return Math.floor(total);
}

/** Thưởng kỷ lục khi kỷ lục đổi từ oldBest sang newBest (0 là chưa có); không vượt thì rỗng. */
export function seatBestReward(oldBest: number, newBest: number, d: ArenaData = arenaData): Reward {
  const gems = bestTotal(newBest, d) - bestTotal(oldBest, d);
  return gems > 0 ? [{ item: 'kimcuong', qty: gems }] : [];
}

/** Thưởng mùa theo dải của hạng lúc hết mùa (season.rewards theo id dải). */
export function seatSeasonReward(rank: number, d: ArenaData = arenaData): { band: ArenaBandDef; reward: Reward } {
  const band = seatBand(rank, d);
  return { band, reward: mergeReward(d.season.rewards[band.id] ?? []) };
}

/**
 * Ngày chốt thưởng ngày (YYYY-MM-DD theo giờ Việt Nam) gần nhất đã qua lúc now: 21:00 hôm nay nếu đã qua, không thì 21:00 hôm
 * qua. Hai lần chốt khác nhau khi khóa khác nhau.
 */
export function seatDayKey(now: number, d: ArenaData = arenaData): string {
  return gameDayKey(now, seatDaily(d));
}

/** Mốc ms của lần chốt thưởng ngày kế tiếp sau now. */
export function seatNextDailyAt(now: number, d: ArenaData = arenaData): number {
  return gameDayStart(seatDayKey(now, d), seatDaily(d)) + DAY_MS;
}

/** Mốc chốt thưởng ngày Đấu trường như một "ngày game" riêng: đổi ngày lúc seats.dailyHour, múi giờ theo economy.daily. */
const seatDaily = (d: ArenaData): GameDaily => ({ resetHour: d.seats.dailyHour, utcOffsetHours: economy.daily.utcOffsetHours });

export const arenaData = arenaJson as unknown as ArenaData;

const DAY_MS = 86400000;
const ROLE_IDS = ['tank', 'warrior', 'assassin', 'mage', 'support', 'healer', 'control'];

/** Mùa (từ 1) của ngày game day (YYYY-MM-DD); ngày hỏng thì 1. */
export function arenaSeason(day: string, d: ArenaData = arenaData): number {
  const t = Date.parse(`${day}T00:00:00Z`);
  const e = Date.parse(`${d.epoch}T00:00:00Z`);
  if (Number.isNaN(t) || Number.isNaN(e)) return 1;
  return Math.max(0, Math.floor(Math.round((t - e) / DAY_MS) / (7 * d.seasonWeeks))) + 1;
}

/** Ngày đầu (YYYY-MM-DD) của mùa season. */
export function arenaSeasonStart(season: number, d: ArenaData = arenaData): string {
  const e = Date.parse(`${d.epoch}T00:00:00Z`);
  return new Date(e + (Math.max(1, season) - 1) * 7 * d.seasonWeeks * DAY_MS).toISOString().slice(0, 10);
}

/** Số ngày còn lại của mùa tính từ ngày day (1 là hôm nay là ngày cuối). */
export function arenaSeasonDaysLeft(day: string, d: ArenaData = arenaData): number {
  const next = Date.parse(`${arenaSeasonStart(arenaSeason(day, d) + 1, d)}T00:00:00Z`);
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isNaN(t) ? 0 : Math.max(1, Math.round((next - t) / DAY_MS));
}

// Bản điểm còn giữ
// Đấu trường đã là bậc thang. Các hàm theo điểm dưới đây còn giữ vì còn chỗ dùng thật (soát):
//   - arenaSeasonEnd, arenaRankOf, arenaRankIndex: migrate save v19 (core migrate.ts) trả thư bù chốt mùa theo hạng điểm cũ cho
//     save trước bậc thang; arenaRankOf còn ở lệnh dev_set_arena (DevPanel); arenaRankIndex còn ở arenaBotPower (đối thủ của lượt
//     cũ arenaRunOpponent) và scripts/arena-lib.ts.
//   - arenaFightReward: thưởng mỗi lượt của bậc thang (core reducers/arena.ts), không phải bản điểm.
// arenaDelta (điểm cộng trừ mỗi trận) đã bỏ vì không còn chỗ gọi ngoài test.

/** Chỉ số hạng của điểm points (bản điểm, xem trên). */
export function arenaRankIndex(points: number, d: ArenaData = arenaData): number {
  let i = 0;
  d.ranks.forEach((r, k) => { if (points >= r.points) i = k; });
  return i;
}

export function arenaRankOf(points: number, d: ArenaData = arenaData): ArenaRankDef {
  return d.ranks[arenaRankIndex(points, d)]!;
}

/** Thưởng một lượt khiêu chiến ở ải đã qua stage. */
export function arenaFightReward(win: boolean, stage: number, d: ArenaData = arenaData): Reward {
  const s = Math.min(MAX_STAGE, Math.max(1, Math.floor(stage) || 1));
  const gold = d.fight.goldMinutes > 0 ? Math.round(idleRate(s, stageChapterId(s), STAGES_PER_CHAPTER).gold * d.fight.goldMinutes) : 0;
  return mergeReward([...(win ? d.fight.win : d.fight.lose), ...(gold > 0 ? [{ item: 'vang', qty: gold }] : [])]);
}

/** Thưởng mùa và điểm đầu mùa sau theo điểm lúc hết mùa (bản điểm; bậc thang dùng seatSeasonReward). Còn cho migrate v19. */
export function arenaSeasonEnd(points: number, d: ArenaData = arenaData): { rank: ArenaRankDef; reward: Reward; reset: number } {
  const rank = arenaRankOf(points, d);
  return { rank, reward: mergeReward(d.season.rewards[rank.id] ?? []), reset: d.season.reset[rank.id] ?? d.startPoints };
}

// Chữ

export interface ArenaText {
  name: string;
  tagline: string;
  noTicket: string;
  /** Tên hạng theo id. */
  ranks: Record<string, string>;
  /** Tên bậc đối thủ theo chỉ số. */
  tiers: string[];
  tips: string[];
  /** Bậc thang: mẹo màn Đấu trường (3 tới 6 câu, tối đa 72 ký tự). */
  ladderTips: string[];
  /** Nhãn và gợi ý ô nhảy cóc (ô xa nhất, thưởng thêm seats.jump). */
  jump: { label: string; hint: string };
  /** Thư thưởng ngày 21:00; body có chỗ giữ {rank}, có thể có {day}, {band}. */
  dailyMail: { title: string; body: string };
  /** Thư bù mùa khi đổi sang bậc thang (migrate v19); body có {rank}, {points}. */
  seatMigrateMail: { title: string; body: string };
  /** Câu khi bị đẩy hạng lúc phòng thủ (có {rank}), câu khi giữ được ghế. */
  pushed: string[];
  held: string[];
  seasonMail: { title: string; body: string };
  win: string[];
  lose: string[];
  rankUp: string[];
}

export interface BotNameDef {
  name: string;
  /** Thêm hậu tố số (ví dụ GM_TapSu_4821). */
  suffix: boolean;
}

export interface BotNames {
  names: BotNameDef[];
  /** Câu "đối thủ nói" hiện ở thẻ đối thủ. */
  lines: string[];
}

const arenaText = arenaTextJson as unknown as ArenaText;
export const botNames = botNamesJson as unknown as BotNames;

export function arenaTextOf(): ArenaText {
  return arenaText;
}

export function arenaRankName(id: string): string {
  return arenaText.ranks[id] ?? id;
}

// Kiểm dữ liệu

export function validateArena(d: ArenaData, itemIds: ReadonlySet<string>, features: ReadonlySet<string>): string[] {
  const errs: string[] = [];
  if (!features.has(d.feature)) errs.push(`tính năng ${d.feature} không có trong unlocks.json`);
  if (!itemIds.has(d.ticket)) errs.push(`vé ${d.ticket} không có`);
  if (!itemIds.has(d.currency)) errs.push(`tiền ${d.currency} không có`);
  if (Number.isNaN(Date.parse(`${d.epoch}T00:00:00Z`))) errs.push('epoch hỏng');
  else if (new Date(`${d.epoch}T00:00:00Z`).getUTCDay() !== 1) errs.push('epoch phải là thứ Hai');
  if (!(Number.isInteger(d.seasonWeeks) && d.seasonWeeks >= 1)) errs.push('seasonWeeks phải nguyên dương');
  if (!(d.maxTime > 0)) errs.push('maxTime phải dương');
  if (!(d.startPoints >= 0)) errs.push('startPoints không hợp lệ');
  if (!(Number.isInteger(d.historyMax) && d.historyMax >= 1)) errs.push('historyMax phải nguyên dương');
  const mu = d.seats.multi;
  if (!d.seats.bands.some(b => b.maxRank === mu.maxRank)) errs.push('seats.multi.maxRank phải trùng ranh một dải hạng');
  if (!(Number.isInteger(mu.waitMs) && mu.waitMs >= 60000)) errs.push('seats.multi.waitMs phải từ một phút');
  if (mu.botPower.length !== 2 || mu.botPower.some(x => !(x > 0 && x <= 1))) errs.push('seats.multi.botPower phải là hai số trong (0, 1]');
  if (d.ranks.length === 0 || d.ranks[0]!.points !== 0) errs.push('hạng đầu phải có points 0');
  for (let i = 1; i < d.ranks.length; i++) if (!(d.ranks[i]!.points > d.ranks[i - 1]!.points)) errs.push(`hạng ${d.ranks[i]!.id}: points không tăng`);
  if (d.tiers.length !== 3) errs.push('phải có đúng 3 bậc đối thủ');
  for (const [i, t] of d.tiers.entries()) {
    if (!(t.power > 0)) errs.push(`bậc ${i}: power phải dương`);
    if (!(t.win > 0)) errs.push(`bậc ${i}: win phải dương`);
    if (!(t.lose <= 0)) errs.push(`bậc ${i}: lose không được dương`);
  }
  if (!(d.refresh.free >= 0)) errs.push('refresh.free không hợp lệ');
  if (!(d.bot.teamSize >= 1 && d.bot.teamSize <= 5)) errs.push('bot.teamSize phải trong 1..5');
  if (!(d.bot.roleCap >= 1)) errs.push('bot.roleCap phải từ 1');
  if (!(d.bot.awakenLevel >= 1)) errs.push('bot.awakenLevel phải từ 1');
  if (!(d.bot.levelMin > 0 && d.bot.levelRef >= 1 && Number.isFinite(d.bot.levelPower))) errs.push('bot.levelPower, levelRef, levelMin không hợp lệ');
  if (!(d.bot.bondChance >= 0 && d.bot.bondChance <= 1)) errs.push('bot.bondChance phải trong 0..1');
  if (!(d.bot.split.hp >= 0 && d.bot.split.atk >= 0 && d.bot.split.def >= 0 && d.bot.split.hp + d.bot.split.atk + d.bot.split.def > 0)) errs.push('bot.split không hợp lệ');
  for (const r of d.bot.rarities) if (!['R', 'SR', 'SSR'].includes(r)) errs.push(`bot.rarities: ${r} không có`);
  if (d.bot.templates.length === 0) errs.push('chưa có mẫu đội bot');
  const formationIds = new Set(formationDefs.map(f => f.id));
  for (const t of d.bot.templates) {
    const where = `mẫu bot ${t.id}`;
    const slots = t.slots.slice(0, d.bot.teamSize);
    if (slots.length < d.bot.teamSize) errs.push(`${where}: ít hơn ${d.bot.teamSize} ô`);
    const cells = slots.map(x => x.cell);
    if (new Set(cells).size !== cells.length || cells.some(c => !(Number.isInteger(c) && c >= 0 && c <= 8))) errs.push(`${where}: ô trùng hoặc ngoài 0..8`);
    for (const x of slots) {
      if (x.roles.length === 0) errs.push(`${where}: ô ${x.cell} chưa có vai`);
      for (const r of x.roles) if (!ROLE_IDS.includes(r)) errs.push(`${where}: vai ${r} không có`);
    }
    const fixed = slots.filter(x => x.roles.length === 1).map(x => x.roles[0]!);
    for (const r of new Set(fixed)) if (fixed.filter(x => x === r).length > d.bot.roleCap) errs.push(`${where}: vai ${r} quá roleCap`);
    if (slots.filter(x => x.roles.includes('healer')).length > d.bot.healers) errs.push(`${where}: quá số tướng hồi máu`);
    if (!slots.some(x => x.roles.every(r => r === 'tank' || r === 'warrior'))) errs.push(`${where}: thiếu đỡ đòn hoặc chiến binh`);
    if (!formationIds.has(t.formation)) errs.push(`${where}: trận pháp ${t.formation} không có`);
    else if (!activeFormations(cells, formationDefs).some(f => f.id === t.formation)) errs.push(`${where}: các ô không bật ${t.formation}`);
  }
  for (const m of d.modifiers) if (!MODIFIER_KINDS.includes(m.kind)) errs.push(`luật trận ${m.kind} không có`);
  for (const r of d.ranks) if (r.power !== undefined && !(r.power > 0)) errs.push(`hạng ${r.id}: power phải dương`);
  const reward = (where: string, r: Reward) => {
    for (const x of r) {
      if (!itemIds.has(x.item)) errs.push(`${where}: ${x.item} không có`);
      if (!(Number.isInteger(x.qty) && x.qty > 0)) errs.push(`${where}: số lượng ${x.item} không hợp lệ`);
    }
  };
  reward('fight.win', d.fight.win);
  reward('fight.lose', d.fight.lose);
  for (const r of d.ranks) {
    if (!d.season.rewards[r.id]) errs.push(`thiếu thưởng mùa hạng ${r.id}`);
    else reward(`thưởng mùa ${r.id}`, d.season.rewards[r.id]!);
    if (!(d.season.reset[r.id]! >= 0)) errs.push(`thiếu điểm đầu mùa hạng ${r.id}`);
  }
  if (!(d.ladder.size >= 1 && d.ladder.spread > 0)) errs.push('ladder không hợp lệ');
  if (botNames.names.length === 0) errs.push('chưa có tên bot');
  errs.push(...validateSeats(d, reward));
  return errs;
}

/** Kiểm khối seats: số ghế, khoảng đối thủ, curve, dayRef, thưởng ngày, kỷ lục, dải khớp thưởng mùa. */
function validateSeats(d: ArenaData, reward: (where: string, r: Reward) => void): string[] {
  const errs: string[] = [];
  const s = d.seats;
  if (!s) return ['thiếu khối seats'];
  const posInt = (x: number) => Number.isInteger(x) && x >= 1;
  if (!posInt(s.size)) errs.push('seats.size phải nguyên dương');
  if (!posInt(s.picks)) errs.push('seats.picks phải nguyên dương');
  if (!(posInt(s.topWindow) && s.topWindow < s.size)) errs.push('seats.topWindow phải nguyên dương, nhỏ hơn size');
  if (!(posInt(s.minSpan) && s.minSpan >= s.picks)) errs.push('seats.minSpan phải nguyên, không nhỏ hơn picks');
  if (!(s.spanPct > 0 && s.spanPct < 1)) errs.push('seats.spanPct phải trong (0, 1)');
  if (!(posInt(s.outsideSpan) && s.outsideSpan >= s.picks && s.outsideSpan <= s.size)) errs.push('seats.outsideSpan phải trong [picks, size]');
  if (s.curve.length < 2) errs.push('seats.curve cần ít nhất 2 mốc');
  for (let i = 1; i < s.curve.length; i++) {
    const a = s.curve[i - 1]!, b = s.curve[i]!;
    if (!(b.rank > a.rank)) errs.push(`seats.curve: hạng ${b.rank} không tăng`);
    if (!(b.day < a.day)) errs.push(`seats.curve: ngày ở hạng ${b.rank} phải giảm khi hạng tăng`);
  }
  if (s.curve.length && (s.curve[0]!.rank !== 1 || s.curve[s.curve.length - 1]!.rank !== s.size)) errs.push('seats.curve phải từ hạng 1 tới size');
  if (s.dayRef.length === 0) errs.push('seats.dayRef rỗng');
  for (let i = 0; i < s.dayRef.length; i++) {
    const r = s.dayRef[i]!;
    if (i > 0 && !(r.day > s.dayRef[i - 1]!.day)) errs.push(`seats.dayRef: ngày ${r.day} không tăng`);
    if (i > 0 && !(r.power * (r.scale ?? 1) > s.dayRef[i - 1]!.power * (s.dayRef[i - 1]!.scale ?? 1))) errs.push(`seats.dayRef: lực ngày ${r.day} không tăng`);
    if (!(r.power > 0 && r.level >= 1 && r.star >= 1 && (r.scale ?? 1) > 0)) errs.push(`seats.dayRef ngày ${r.day}: số không hợp lệ`);
  }
  for (const c of s.curve) {
    if (s.dayRef.length && (c.day < s.dayRef[0]!.day || c.day > s.dayRef[s.dayRef.length - 1]!.day)) errs.push(`seats.curve: ngày ${c.day} ngoài khoảng dayRef`);
  }
  if (Number.isNaN(Date.parse(`${s.openDay}T00:00:00Z`))) errs.push('seats.openDay hỏng');
  if (!(s.growthPerWeek >= 0 && posInt(s.growthTop))) errs.push('seats.growthPerWeek, growthTop không hợp lệ');
  reward('seats.jump', s.jump);
  if (!(Number.isInteger(s.dailyHour) && s.dailyHour >= 0 && s.dailyHour < 24)) errs.push('seats.dailyHour phải trong 0..23');
  if (!(Number.isInteger(s.dailyBacklog) && s.dailyBacklog >= 1)) errs.push('seats.dailyBacklog phải nguyên dương');
  const daily = s.daily;
  if (!daily.length || daily[daily.length - 1]!.maxRank !== 0 || daily.filter(x => x.maxRank === 0).length !== 1) errs.push('seats.daily phải có đúng một dòng maxRank 0 ở cuối');
  for (let i = 0; i < daily.length; i++) {
    const x = daily[i]!;
    reward(`seats.daily ${x.maxRank}`, x.reward);
    if (x.maxRank !== 0 && i > 0 && !(x.maxRank > daily[i - 1]!.maxRank)) errs.push(`seats.daily: maxRank ${x.maxRank} không tăng`);
  }
  if (!s.best.length) errs.push('seats.best rỗng');
  for (let i = 0; i < s.best.length; i++) {
    const b = s.best[i]!;
    if (i > 0 && !(b.maxRank > s.best[i - 1]!.maxRank)) errs.push(`seats.best: maxRank ${b.maxRank} không tăng`);
    if (!(b.gems >= 0)) errs.push(`seats.best ${b.maxRank}: gems âm`);
  }
  if (s.best.length && s.best[s.best.length - 1]!.maxRank !== s.size) errs.push('seats.best phải kết ở maxRank bằng size');
  const ids = s.bands.map(b => b.id);
  if (s.bands.length !== 6 || new Set(ids).size !== ids.length) errs.push('seats.bands phải đủ 6 dải, id không trùng');
  for (const id of ids) if (!d.season.rewards[id]) errs.push(`seats.bands: thiếu thưởng mùa ${id}`);
  for (let i = 0; i < s.bands.length; i++) {
    const b = s.bands[i]!;
    const last = i === s.bands.length - 1;
    if (last ? b.maxRank !== 0 : !(b.maxRank > 0 && (i === 0 || b.maxRank > s.bands[i - 1]!.maxRank))) errs.push(`seats.bands: ${b.id} maxRank không hợp lệ (tăng dần, dải cuối 0)`);
  }
  if (s.bands.length > 1 && s.bands[s.bands.length - 2]!.maxRank !== s.size) errs.push('seats.bands: dải áp chót phải kết ở size');
  return errs;
}
