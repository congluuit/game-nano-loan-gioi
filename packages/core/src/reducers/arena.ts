// Đấu trường bậc thang; số liệu ở arena.ts (khối seats), arena_bots.ts của @nxt/data.
// Hạng 1 là cao nhất, hạng 0 là chưa vào. Lúc mở server seats.size ghế đầu do bot giữ; người mở Đấu trường đứng sau người cuối.
// Thắng người hạng cao hơn thì đổi chỗ, thua giữ nguyên, bị đánh bại lúc phòng thủ thì tụt xuống chỗ người đánh.
// Hai chế độ, cùng lệnh:
//   - Offline (không có ctx.ext.arena.seats): hạng ở state.arena.rank. Lần đầu vào (arena_fight, arena_refresh) thì hạng seats.size + 1.
//     Ghế trên mình luôn là bot seatBot(hạng, ngày game) (không theo dõi bot bị đẩy xuống). Bộ đối thủ dựng bằng
//     seatTargets(hạng, hashSeed('arena-seats', createdAt, refreshes)); thắng thì lên hạng mục tiêu nếu còn đứng dưới, thua giữ hạng.
//   - Online (có ext.arena.seats, Durable Object ArenaLadder điền): hạng lấy ext.rank, bộ đối thủ ext.foes, mục tiêu lúc khóa ext.lock
//     (null là ghế đã đổi chủ, arena_fight từ chối), kết quả đổi chỗ ext.result (swapped false là không lên hạng dù thắng).
// Thưởng:
//   - Lượt: arenaFightReward theo ải đã qua, thắng ô cuối (nhảy cóc, ô picks - 1) cộng seats.jump; lượt này leo lên và hạng mới nhỏ hơn kỷ lục
//     (bestRank, 0 là chưa có; chỉ tính hạng trong bảng) thì cộng seatBestReward(cũ, mới) và ghi kỷ lục.
//   - Ngày (settleSeatDaily, trả lười): chạy đầu arena_refresh, arena_fight, arena_submit, claim_arena_season và trong daily_reset.
//     Mỗi khóa seatDayKey (21:00 giờ Việt Nam) đã qua sau seatDay, tối đa dailyBacklog khóa gần nhất, gửi một thư (nguồn 'arena', chữ
//     dailyMail) với seatDailyReward(hạng). Online dùng ext.seats.daily (có ext mà thiếu daily thì không trả và không dời seatDay);
//     offline dùng hạng hiện tại cho mọi khóa. Chưa vào (hạng 0) không nhận, chỉ dời seatDay nếu đã có.
//   - Mùa: ranh 8 tuần giữ (arena.season là mùa của nhánh). Hết mùa, claim_arena_season (và arena_fight, arena_refresh,
//     arena_submit tự chốt) gửi một thư seatSeasonReward(hạng lúc hết mùa) (online ext.seats.seasonEnd đúng mùa, thiếu thì chưa chốt;
//     offline hạng hiện tại), không reset hạng.
// Trường cũ (điểm, offer, rivals, candidates) giữ trong kiểu để api và màn cũ còn chạy, reducer không đổi nữa:
// points, best đứng yên; offer chỉ là số đo chụp lúc khiêu chiến (ArenaRun.offer); ArenaView.points, rank, rankDef, opponents suy từ
// hạng và bộ đối thủ mới (xem ArenaView).
import {
  arenaFightReward, arenaOpponents, content as dataSim, arenaRankName, arenaSeason, arenaSeasonDaysLeft, arenaTextOf, mergeReward, seasonThemeInfo, seasonThemeOf, seatBand,
  seatBandIndex, seatBestReward, seatBot, seatBotExtra, seatDailyReward, seatDayKey, seatMulti, seatNextDailyAt, seatSeasonReward, seatTargets
} from '@nxt/data';
import type {
  ArenaBandDef, ArenaData, ArenaOfferBase, ArenaOpponent, ArenaRankDef, ArenaSeatFoe, ArenaSeatRow, ItemId, Reward, SeasonThemeInfo
} from '@nxt/data';
import { hashSeed, simulateBattle, teamPower } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { battleInputFor } from '../battle';
import type { Command } from '../commands';
import type { ArenaSeatsExt, Ctx, GameContent } from '../ctx';
import { effectiveLevel, teamInputOf } from '../heroInput';
import { lineupOf } from '../lineups';
import { cleanExtra, multiWinner } from '../multiTeams';
import type { ArenaRecord, ArenaRun, ArenaState, BattleSession, PlayerState, Slot } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { sweepLock } from './entitlements';
import { grant, spend } from './items';
import { addMail } from './mail';
import { cutMulti, lapseMulti, multiInput, multiPending, newMulti } from './multi';
import type { MultiPending } from './multi';
import { cleanPetInput, teamPetPower } from './pet';
import { refillAt, refillTickets } from './tickets';
import { fail, isInt, ok } from './util';

/** Khóa đếm lượt làm mới đối thủ trong ngày (daily.counters). làm mới miễn phí, không đếm nữa; giữ tên cho mã cũ. */
export const ARENA_REFRESH_COUNTER = 'arena_refresh';

const DAY_MS = 86400000;
/** Content sim mặc định để kiểm Linh Thú của chủ ghế khi người gọi không đưa content (migrate). */
const DATA_SIM: Pick<GameContent, 'sim'> = { sim: dataSim };

/** Đội slots dạng đầu vào sim (heroInput: Cộng Hưởng, Lục, trang bị, Bảo Vật), bỏ tướng không sở hữu. */
function teamInput(state: PlayerState, slots: readonly Slot[], content: GameContent): UnitInput[] {
  return teamInputOf(state, slots.filter(s => state.heroes[s.heroId] && content.sim.heroes[s.heroId]), content);
}

/** Lực chiến đội tấn công (đội chiến dịch), cộng lực chiến Linh Thú đang mang (teamPetPower). */
export function arenaPower(state: PlayerState, content: GameContent): number {
  const team = teamInput(state, lineupOf(state, 'campaign'), content);
  return team.length ? Math.round(teamPower(team, content.sim)) + teamPetPower(state, content) : 0;
}

/** Mùa hiện tại theo ngày game của now. */
const seasonAt = (now: number, content: GameContent) => arenaSeason(dayKey(now, content.economy.daily), content.arena);

/** Hạng lưu trong state (0 là chưa vào). */
const rankOf = (a: ArenaState) => (isInt(a.rank) && a.rank > 0 ? a.rank : 0);

/** Hạng dùng để dựng đối thủ và dải: chưa vào thì như người đứng ngay sau bảng bot. */
const seatOf = (rank: number, d: ArenaData) => (rank > 0 ? rank : d.seats.size + 1);

/**
 * Số đo người chơi lúc này. chỉ còn chụp vào ArenaRun.offer lúc khiêu chiến để giữ kiểu cũ; đối thủ không
 * dựng từ đây nữa.
 */
export function arenaBase(state: PlayerState, now: number, content: GameContent): ArenaOfferBase {
  const season = state.arena.season > 0 ? state.arena.season : seasonAt(now, content);
  const team = lineupOf(state, 'campaign').filter(s => state.heroes[s.heroId])
    .map(s => ({ level: effectiveLevel(state, s.heroId, content), star: state.heroes[s.heroId]!.star }));
  const avg = (f: (h: (typeof team)[number]) => number) => (team.length ? Math.round(team.reduce((n, h) => n + f(h), 0) / team.length) : 1);
  return {
    seed: hashSeed('arena-offer', state.profile.createdAt, season, state.arena.refreshes),
    power: arenaPower(state, content), points: state.arena.season > 0 ? state.arena.points : content.arena.startPoints,
    level: Math.max(1, avg(h => h.level)), star: Math.max(1, avg(h => h.star))
  };
}

/** Giữ cho mã cũ: offer đã chốt, chưa có thì arenaBase lúc này. */
export function arenaOfferOf(state: PlayerState, now: number, content: GameContent): ArenaOfferBase {
  return state.arena.offer ?? arenaBase(state, now, content);
}

/**
 * Đối thủ dạng cũ (ArenaOpponent) cho màn và trận: points là hạng của đối thủ, rank, seat, kind thêm cho màn mới;
 * người thật có playerId, avatar.
 */
export type ArenaFoe = ArenaOpponent & { playerId?: string; avatar?: string; rank?: number; seat?: number; kind?: 'bot' | 'player'; frame?: string; flag?: string; extra?: UnitInput[][] };

/** Một lần bị khiêu chiến lúc phòng thủ (arena.defenses). */
export type ArenaDefense = NonNullable<ArenaState['defenses']>[number];

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/**
 * Chủ ghế hợp lệ (ArenaSeatFoe từ ext hay save): đủ trường, đội có khung đơn vị; slot đặt lại theo chỉ số khi có. Hỏng thì null.
 * Người thật giữ pet khi hợp lệ (cleanPetInput, mặc định Content của @nxt/data); pet hỏng thì bỏ riêng trường đó.
 */
export function cleanSeatFoe(x: unknown, slot?: number, content: Pick<GameContent, 'sim'> = DATA_SIM): ArenaSeatFoe | null {
  if (!isObj(x)) return null;
  const rank = x['rank'];
  const kind = x['kind'];
  if (!isInt(rank) || rank < 1 || (kind !== 'bot' && kind !== 'player') || typeof x['name'] !== 'string' || !isNum(x['power'])) return null;
  const team = x['team'];
  if (!Array.isArray(team) || team.length === 0 || !team.every(u => isObj(u) && typeof u['heroId'] === 'string' && isNum(u['cell']))) return null;
  const s = slot ?? x['slot'];
  if (!isInt(s) || s < 0) return null;
  if (kind === 'player' && (typeof x['playerId'] !== 'string' || x['playerId'] === '')) return null;
  const str = (k: string) => (typeof x[k] === 'string' && x[k] !== '' ? { [k]: x[k] as string } : {});
  const pet = kind === 'player' ? cleanPetInput(x['pet'], content) : undefined;
  const extra = cleanExtra(x['extra'], team as UnitInput[]);
  return {
    rank, slot: s, kind, name: x['name'], power: Math.max(0, Math.round(x['power'])), level: isNum(x['level']) ? Math.max(1, Math.round(x['level'])) : 1,
    team: team as UnitInput[], line: typeof x['line'] === 'string' ? x['line'] : '',
    ...(isInt(x['seat']) && x['seat'] > 0 ? { seat: x['seat'] } : {}), ...(kind === 'player' ? str('playerId') : {}), ...str('avatar'), ...str('frame'), ...(kind === 'player' ? str('flag') : {}),
    ...(pet ? { pet } : {}), ...(extra ? { extra } : {})
  };
}

/** Bộ đối thủ hợp lệ từ mảng thô (tối đa picks, slot theo chỉ số); rỗng hay hỏng hết thì null. */
function cleanFoes(x: unknown, content: GameContent): ArenaSeatFoe[] | null {
  if (!Array.isArray(x)) return null;
  const out = x.slice(0, content.arena.seats.picks).map((f, i) => cleanSeatFoe(f, i, content));
  return out.length > 0 && out.every(f => f) ? (out as ArenaSeatFoe[]) : null;
}

// Bot theo ghế: dựng đội và lực chiến tốn công, màn gọi arenaView mỗi lần vẽ nên nhớ theo (ghế, ngày) cho từng bộ dữ liệu.
type SeatBotOf = ReturnType<typeof seatBot>;
const botCache = new WeakMap<ArenaData, Map<string, SeatBotOf>>();
function botAt(seat: number, day: string, d: ArenaData): SeatBotOf {
  let m = botCache.get(d);
  if (!m) botCache.set(d, (m = new Map()));
  const key = `${seat}|${day}`;
  let b = m.get(key);
  if (!b) {
    if (m.size > 512) m.clear();
    b = seatBot(seat, day, d);
    m.set(key, b);
  }
  return b;
}

const extraCache = new WeakMap<ArenaData, Map<string, UnitInput[][]>>();
/** Đội 2, đội 3 của bot ghế seat, nhớ như botAt. */
function botExtraAt(seat: number, day: string, d: ArenaData): UnitInput[][] {
  let m = extraCache.get(d);
  if (!m) extraCache.set(d, (m = new Map()));
  const key = `${seat}|${day}`;
  let x = m.get(key);
  if (!x) {
    if (m.size > 128) m.clear();
    x = seatBotExtra(seat, day, d);
    m.set(key, x);
  }
  return x;
}

/** Hạt giống bộ đối thủ offline theo save và số lần làm mới. */
const seatSeed = (state: PlayerState) => hashSeed('arena-seats', state.profile.createdAt, state.arena.refreshes);

/** Bộ đối thủ offline của người hạng rank (0 là chưa vào) với hạt giống seed: bot ghế đúng hạng mục tiêu. */
export function offlineSeatFoes(rank: number, seed: number, now: number, content: GameContent): ArenaSeatFoe[] {
  const d = content.arena;
  const day = dayKey(now, content.economy.daily);
  return seatTargets(seatOf(rank, d), seed, d).map((t, slot) => ({ ...botAt(t, day, d), ...(seatMulti(rank, d) ? { extra: botExtraAt(t, day, d) } : {}), rank: t, slot }));
}

/** Bộ đối thủ đang hiện: state.arena.foes, chưa có thì dựng offline bằng hạng và hạt giống lúc này. */
export function arenaSeatFoes(state: PlayerState, now: number, content: GameContent): ArenaSeatFoe[] {
  const a = state.arena;
  return a.foes && a.foes.length > 0 ? a.foes : offlineSeatFoes(rankOf(a), seatSeed(state), now, content);
}

/** Chủ ghế dạng ArenaFoe (points là hạng). */
function foeOf(f: ArenaSeatFoe): ArenaFoe {
  return {
    slot: f.slot, name: f.name, points: f.rank, power: f.power, level: f.level, team: f.team, line: f.line, rank: f.rank, kind: f.kind,
    ...(f.seat ? { seat: f.seat } : {}), ...(f.kind === 'player' && f.playerId ? { playerId: f.playerId } : {}),
    ...(f.avatar ? { avatar: f.avatar } : {}), ...(f.frame ? { frame: f.frame } : {}), ...(f.flag ? { flag: f.flag } : {}), ...(f.kind === 'player' && f.pet ? { pet: f.pet } : {}),
    ...(f.extra ? { extra: f.extra } : {})
  };
}

/** Đối thủ đang hiện theo ô dạng ArenaFoe (giữ cho màn cũ). */
export function arenaOpponentsOf(state: PlayerState, now: number, content: GameContent): ArenaFoe[] {
  return arenaSeatFoes(state, now, content).map(foeOf);
}

/** Lý do Đấu trường khóa (rỗng khi mở). */
export function arenaLock(state: PlayerState, content: GameContent): string {
  const f = content.arena.feature;
  return isUnlocked(f, state, content) ? '' : unlockLabel(f, content);
}

/** Mùa của nhánh đã cũ (đã vào và nhỏ hơn mùa hiện tại): cần claim_arena_season. */
export function arenaStale(state: PlayerState, now: number, content: GameContent): boolean {
  return state.arena.season > 0 && state.arena.season < seasonAt(now, content);
}

/** Chỉ số hạng cũ (arenaData.ranks) ứng với dải của hạng: id dải trùng id hạng cũ (dong tới thienthu). */
function legacyRankIndex(rank: number, d: ArenaData): number {
  const id = seatBand(rank, d).id;
  return Math.max(0, d.ranks.findIndex(r => r.id === id));
}

/** Hạng có dấu chấm ngăn nghìn. */
const fmtRank = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Bảng offline: top 10 bot theo ghế và 5 dòng quanh mình (có dòng me), xếp hạng tăng dần, không trùng hạng. */
function offlineTop(state: PlayerState, rank: number, now: number, content: GameContent): ArenaSeatRow[] {
  const d = content.arena;
  const size = d.seats.size;
  const day = dayKey(now, content.economy.daily);
  const me = seatOf(rank, d);
  // Trên mình: bot ghế r ngồi hạng r. Dưới mình (khi mình trong bảng): bot bị đẩy xuống một bậc, ghế r - 1 ngồi hạng r.
  const last = me <= size ? size + 1 : me;
  const row = (r: number): ArenaSeatRow => {
    if (r === me) {
      const p = state.profile;
      return {
        rank: r, kind: 'player', name: p.name, power: arenaPower(state, content), me: true,
        ...(p.avatar ? { avatar: p.avatar } : {}), ...(p.frame ? { frame: p.frame } : {})
      };
    }
    const b = botAt(r < me ? r : r - 1, day, d);
    return { rank: r, kind: 'bot', name: b.name, power: b.power };
  };
  const ranks = new Set<number>();
  for (let r = 1; r <= Math.min(10, last); r++) ranks.add(r);
  const lo = Math.max(1, Math.min(me - 2, last - 4));
  for (let r = lo; r <= Math.min(last, lo + 4); r++) ranks.add(r);
  return [...ranks].sort((a, b) => a - b).map(row);
}

export interface ArenaView {
  unlocked: boolean;
  lock: string;
  ticket: ItemId;
  tickets: number;
  cap: number;
  /** Mùa hiện tại, số ngày còn lại của mùa. */
  season: number;
  daysLeft: number;
  /** Mùa nội dung ứng với mùa Đấu trường (season - arenaOffset, 0 là trước mùa nội dung 1): giao diện ghi Mùa N theo số này. */
  contentSeason: number;
  /** Chủ đề mùa nội dung (có đè admin; trước mùa 1 đọc như mùa 1). */
  theme: SeasonThemeInfo;
  /** Mùa cũ chưa chốt (claim_arena_season). */
  stale: boolean;
  /** Cũ: điểm lưu, không đổi nữa. Màn mới đọc seatRank. */
  points: number;
  /** Cũ: điểm cao nhất lưu. Màn mới đọc bestRank. */
  best: number;
  /** Cũ: chỉ số hạng trong arenaData.ranks suy từ dải của hạng (id dải trùng id hạng). Màn mới đọc band. */
  rank: number;
  rankDef: ArenaRankDef;
  /** Cũ: hạng kế theo dải kế (null là dải cao nhất). Màn mới đọc nextBand. */
  nextRank: ArenaRankDef | null;
  wins: number;
  losses: number;
  /** Cũ: số đo người chơi lúc này (arenaBase), không dùng dựng đối thủ nữa. */
  offer: ArenaOfferBase;
  /** Cũ: bộ đối thủ dạng ArenaFoe (points là hạng đối thủ). Màn mới đọc foes. */
  opponents: ArenaFoe[];
  /** Cũ: làm mới miễn phí không giới hạn, refreshFree là refresh.free, refreshGem luôn 0. */
  refreshFree: number;
  refreshGem: number | null;
  history: ArenaRecord[];
  /** Lần bị khiêu chiến lúc phòng thủ (mới nhất ở cuối; rank là hạng sau trận). */
  defenses: ArenaDefense[];
  run: ArenaRun | null;
  /** Đội tấn công (đội chiến dịch), đội phòng thủ (rỗng thì coi như đội chiến dịch). */
  attack: Slot[];
  defense: Slot[];
  defenseKey: 'defense' | 'campaign';
  power: number;
  /** Mở, còn vé, có đội tấn công, có đối thủ để khiêu chiến (hạng 1 không có). */
  canFight: boolean;
  // Bậc thang
  /** Hạng hiện tại (0 là chưa vào), kỷ lục (0 là chưa có). */
  seatRank: number;
  bestRank: number;
  /** Dải của hạng, dải kế (null là dải cao nhất), số hạng còn phải leo để vào dải kế (0 khi đã ở dải cao nhất). */
  band: ArenaBandDef;
  nextBand: ArenaBandDef | null;
  toNextBand: number;
  /** Bộ đối thủ theo ô (ô 0 gần nhất, ô cuối nhảy cóc). */
  foes: ArenaSeatFoe[];
  /** Bảng offline: top 10 và 5 dòng quanh mình (dòng me), hạng tăng dần. Online màn gọi route /v1/arena/seats. */
  top: ArenaSeatRow[];
  /** Thưởng ngày của hạng hiện tại (rỗng khi chưa vào) và mốc ms lần chốt kế tiếp (21:00 giờ Việt Nam). */
  dailyReward: Reward;
  nextDailyAt: number;
  /** Hạng này khiêu chiến bằng ba đội thắng 2; lượt ba đội đang dở (null là không có). */
  multi: boolean;
  multiRun: MultiPending | null;
}

/** Trạng thái Đấu trường lúc now. Hàm thuần. */
export function arenaView(state: PlayerState, opts: { now: number; content: GameContent }): ArenaView {
  const { content, now } = opts;
  const d = content.arena;
  const s = refillAt(state, now, content);
  const lock = arenaLock(s, content);
  const unlocked = lock === '';
  const tickets = s.items[d.ticket] ?? 0;
  const a = s.arena;
  const seat = rankOf(a);
  const bandIdx = seatBandIndex(seat, d);
  const nextBand = bandIdx > 0 ? d.seats.bands[bandIdx - 1]! : null;
  const rank = legacyRankIndex(seat, d);
  const foes = arenaSeatFoes(s, now, content);
  const attack = lineupOf(s, 'campaign');
  const own = lineupOf(s, 'defense');
  const season = seasonAt(now, content);
  const contentSeason = Math.max(0, season - content.season.arenaOffset);
  const points = a.season > 0 ? a.points : d.startPoints;
  return {
    unlocked, lock, ticket: d.ticket, tickets, cap: content.items[d.ticket]?.cap ?? 0,
    season, contentSeason, theme: seasonThemeInfo(seasonThemeOf(Math.max(1, contentSeason), content.season)),
    daysLeft: arenaSeasonDaysLeft(dayKey(now, content.economy.daily), d), stale: arenaStale(s, now, content),
    points, best: a.season > 0 ? a.best : points, rank, rankDef: d.ranks[rank]!, nextRank: nextBand ? d.ranks.find(r => r.id === nextBand.id) ?? null : null,
    wins: a.wins, losses: a.losses, offer: arenaBase(s, now, content), opponents: foes.map(foeOf),
    refreshFree: d.refresh.free, refreshGem: 0,
    history: a.history, defenses: a.defenses ?? [], run: a.run, attack, defense: own.length ? own : attack, defenseKey: own.length ? 'defense' : 'campaign',
    power: arenaPower(s, content), canFight: unlocked && tickets > 0 && attack.length > 0 && foes.length > 0,
    seatRank: seat, bestRank: isInt(a.bestRank) && a.bestRank > 0 ? a.bestRank : 0,
    band: d.seats.bands[bandIdx]!, nextBand, toNextBand: nextBand ? Math.max(0, seatOf(seat, d) - nextBand.maxRank) : 0,
    foes, top: offlineTop(s, seat, now, content), dailyReward: seatDailyReward(seat, d), nextDailyAt: seatNextDailyAt(now, d),
    multi: seatMulti(seat, d), multiRun: a.run && s.battle.multi?.spec.mode === 'arena' ? multiPending(s, now) : null
  };
}

const withArena = (state: PlayerState, arena: ArenaState): PlayerState => ({ ...state, arena });

/** Bỏ trường foes (bộ đối thủ dựng lại từ hạng lúc cần). */
function dropFoes(a: ArenaState): ArenaState {
  const { foes: _f, ...rest } = a;
  return rest;
}

/** Đặt bộ đối thủ (null là bỏ, dựng lại khi cần). */
const withFoes = (a: ArenaState, foes: ArenaSeatFoe[] | null): ArenaState => (foes && foes.length ? { ...a, foes } : dropFoes(a));

/** Ext bậc thang của server (undefined là offline). */
const seatsExt = (ctx: Ctx): ArenaSeatsExt | undefined => ctx.ext?.arena?.seats;

// Chữ thư

interface MailText { title: string; body: string }
/** Chữ thư thưởng ngày (text/arena.vi.json dailyMail); chưa có khóa thì chữ tạm ở đây. {rank} {day} {band} được thay. */
const DAILY_MAIL: MailText = {
  title: 'Thưởng hạng Đấu trường',
  body: 'Chốt sổ 21:00 ngày {day}, sếp đứng hạng {rank} ({band}). Thưởng theo hạng gửi kèm thư này.'
};
/** Chữ thư bù mùa khi đổi sang bậc thang (migrate v19, text/arena.vi.json seatMigrateMail); {rank} {points} {season} được thay. */
export const SEAT_MIGRATE_MAIL: MailText = {
  title: 'Thưởng mùa Đấu trường chốt sớm',
  body: 'Đấu trường đổi sang bậc thang: thắng người hạng trên thì đổi chỗ. Mùa đang chạy chốt sớm theo hạng {rank} với {points} điểm, thưởng gửi kèm thư này.'
};

/** Chữ thư theo khóa của text/arena.vi.json, thiếu khóa (hay hỏng) thì chữ tạm. */
export function arenaMailText(key: 'dailyMail' | 'seatMigrateMail' | 'seasonMail'): MailText {
  const t = (arenaTextOf() as unknown as Record<string, unknown>)[key];
  if (isObj(t) && typeof t['title'] === 'string' && typeof t['body'] === 'string') return { title: t['title'], body: t['body'] };
  return key === 'dailyMail' ? DAILY_MAIL : key === 'seatMigrateMail' ? SEAT_MIGRATE_MAIL : { title: 'Thưởng mùa Đấu trường', body: 'Mùa đã khép, thưởng theo dải hạng gửi kèm thư này.' };
}

/** Thay chỗ giữ {k} trong chữ (chữ không có chỗ giữ thì giữ nguyên). */
export const fillText = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));

/** Ngày YYYY-MM-DD dạng dd/mm/yyyy. */
const viDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

// Thưởng ngày

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (x: unknown): x is string => typeof x === 'string' && DAY_RE.test(x) && !Number.isNaN(Date.parse(`${x}T00:00:00Z`));
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** Một lần trả thưởng ngày: khóa ngày, hạng, id thư (rỗng khi hạng không có thưởng). */
export interface SeatDailyPaid { day: string; rank: number; mail: string }

/**
 * Trả thưởng ngày còn nợ (xem đầu file). Hàm thuần, gọi đầu lệnh arena và trong daily_reset; không có gì để trả thì trả state y nguyên.
 * paid là các khóa đã gửi thư (cũ trước).
 */
export function settleSeatDaily(state: PlayerState, ctx: Ctx): { state: PlayerState; paid: SeatDailyPaid[] } {
  const d = ctx.content.arena;
  const a = state.arena;
  const cur = seatDayKey(ctx.now, d);
  const last = isDay(a.seatDay) ? a.seatDay : '';
  const ext = seatsExt(ctx);
  let due: { day: string; rank: number }[];
  let next: string;
  // Server (strictBattle) mà thiếu ext (DO lỗi): không trả theo nhánh offline, để lần sau khi có hạng DO chụp.
  if (!ext && ctx.strictBattle) return { state, paid: [] };
  if (ext) {
    // Online: chỉ trả theo hạng DO chụp; thiếu daily thì để lần sau (không dời seatDay).
    if (!Array.isArray(ext.daily)) return { state, paid: [] };
    const seen = new Set<string>();
    const valid = ext.daily
      .filter(x => isObj(x) && isDay(x.day) && x.day > last && x.day <= cur && isInt(x.rank) && x.rank >= 0 && !seen.has(x.day) && seen.add(x.day))
      .sort((x, y) => (x.day < y.day ? -1 : 1));
    if (valid.length === 0) return { state, paid: [] };
    next = valid[valid.length - 1]!.day;
    due = valid.slice(-d.seats.dailyBacklog).map(x => ({ day: x.day, rank: x.rank }));
  } else {
    const rank = rankOf(a);
    if (last === cur) return { state, paid: [] };
    // Chưa vào: không nhận, chỉ dời seatDay đã có (lần vào đầu đặt seatDay).
    if (rank === 0) return last ? { state: withArena(state, { ...a, seatDay: cur }), paid: [] } : { state, paid: [] };
    if (!last) return { state: withArena(state, { ...a, seatDay: cur }), paid: [] };
    const gap = Math.round((Date.parse(`${cur}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / DAY_MS);
    if (gap <= 0) return { state, paid: [] };
    const n = Math.min(gap, d.seats.dailyBacklog);
    due = Array.from({ length: n }, (_, i) => ({ day: addDays(cur, i - n + 1), rank }));
    next = cur;
  }
  const text = arenaMailText('dailyMail');
  let mail = state.mail;
  const paid: SeatDailyPaid[] = [];
  for (const x of due) {
    const reward = seatDailyReward(x.rank, d);
    if (reward.length === 0) continue;
    const v = { rank: fmtRank(x.rank), day: viDay(x.day), band: arenaRankName(seatBand(x.rank, d).id) };
    const m = addMail(mail, 'arena', fillText(text.title, v), fillText(text.body, v), reward, ctx);
    mail = m.mail;
    paid.push({ day: x.day, rank: x.rank, mail: m.id });
  }
  return { state: { ...state, mail, arena: { ...a, seatDay: next } }, paid };
}

// Mùa

/** Kết quả chốt một mùa cũ: mùa đã chốt, id dải cuối mùa, hạng cuối mùa. reset giữ cho mã cũ (bằng hạng, không reset gì). */
interface Settled { season: number; rank: string; seat: number; reset: number }

/**
 * Chốt mùa cũ nếu có (xem đầu file): một thư seatSeasonReward(hạng lúc hết mùa), season là mùa hiện tại, hạng giữ nguyên. Online
 * thiếu ext.seats.seasonEnd đúng mùa của nhánh thì chưa chốt (null, why báo lý do). Không có mùa cũ thì null.
 */
function settleSeason(state: PlayerState, ctx: Ctx): { state: PlayerState; settled: Settled } | { why: string } | null {
  if (!arenaStale(state, ctx.now, ctx.content)) return null;
  const a = state.arena;
  const d = ctx.content.arena;
  const ext = seatsExt(ctx);
  let seat: number;
  if (ext) {
    const end = ext.seasonEnd;
    if (!end || end.season !== a.season || !isInt(end.rank) || end.rank < 0) return { why: 'Máy chủ chưa chốt hạng cuối mùa' };
    seat = end.rank;
  } else seat = rankOf(a);
  const end = seatSeasonReward(seat, d);
  const text = arenaMailText('seasonMail');
  const v = { rank: arenaRankName(end.band.id), season: a.season, points: fmtRank(seatOf(seat, d)), seat: fmtRank(seatOf(seat, d)) };
  const mail = end.reward.length ? addMail(state.mail, 'arena', fillText(text.title, v), fillText(text.body, v), end.reward, ctx).mail : state.mail;
  const arena: ArenaState = { ...a, offer: null, season: seasonAt(ctx.now, ctx.content) };
  return { state: { ...state, mail, arena }, settled: { season: a.season, rank: end.band.id, seat, reset: seat } };
}

// Chuẩn bị lệnh

/**
 * Đầu mỗi lệnh arena: hạng theo ext (online), vào lần đầu nếu enter (offline hạng size + 1; vào là season mùa hiện tại, seatDay khóa
 * hiện tại), trả thưởng ngày, tự chốt mùa cũ. meta.daily (số thư), dailyDays (các khóa, phẩy ngăn), settled báo client đã gửi thư.
 */
function prepare(state: PlayerState, ctx: Ctx, enter: boolean): { state: PlayerState; meta: Record<string, unknown> } {
  const d = ctx.content.arena;
  const ext = seatsExt(ctx);
  let a = state.arena;
  if (ext && isInt(ext.rank) && ext.rank >= 0 && ext.rank !== rankOf(a)) a = { ...a, rank: ext.rank };
  if (!ext && enter && rankOf(a) === 0) a = { ...a, rank: d.seats.size + 1 };
  if ((enter || rankOf(a) > 0) && a.season === 0) a = { ...a, season: seasonAt(ctx.now, ctx.content), points: d.startPoints, best: d.startPoints };
  if (rankOf(a) > 0 && !isDay(a.seatDay)) a = { ...a, seatDay: seatDayKey(ctx.now, d) };
  let s = a === state.arena ? state : withArena(state, a);
  const meta: Record<string, unknown> = {};
  const daily = settleSeatDaily(s, ctx);
  s = daily.state;
  if (daily.paid.length) {
    meta['daily'] = daily.paid.length;
    meta['dailyDays'] = daily.paid.map(p => p.day).join(',');
  }
  const season = settleSeason(s, ctx);
  if (season && 'state' in season) {
    s = season.state;
    meta['settled'] = season.settled;
  }
  return { state: s, meta };
}

// Lệnh

const STALE_TARGET = 'Đối thủ đã đổi chỗ, làm mới bộ đối thủ';

export function arenaRefresh(state: PlayerState, _cmd: Extract<Command, { kind: 'arena_refresh' }>, ctx: Ctx) {
  const lock = arenaLock(state, ctx.content);
  if (lock) return fail(lock);
  const cut = lapseMulti(state, ctx);
  const pre = prepare(cut.state, ctx, true);
  const ext = seatsExt(ctx);
  const a = { ...pre.state.arena, refreshes: pre.state.arena.refreshes + 1 };
  const bumped = withArena(pre.state, a);
  let foes: ArenaSeatFoe[];
  if (ext) {
    const f = cleanFoes(ext.foes, ctx.content);
    if (!f) return fail('Máy chủ chưa gửi bộ đối thủ, thử lại sau');
    foes = f;
  } else foes = offlineSeatFoes(rankOf(a), seatSeed(bumped), ctx.now, ctx.content);
  return ok(withArena(bumped, withFoes(a, foes)), { reward: [], cost: [], ...(cut.forfeit ? { forfeit: cut.forfeit } : {}), meta: { ...pre.meta, free: true, gem: 0, rank: rankOf(a), foes: foes.length } });
}

export function arenaFight(state: PlayerState, cmd: Extract<Command, { kind: 'arena_fight' }>, ctx: Ctx) {
  const d = ctx.content.arena;
  const lock = arenaLock(state, ctx.content);
  if (lock) return fail(lock);
  if (!isInt(cmd.slot) || cmd.slot < 0 || cmd.slot >= d.seats.picks) return fail(`Ô đối thủ phải là số nguyên 0 đến ${d.seats.picks - 1}, nhận ${String(cmd.slot)}`);
  if (lineupOf(state, 'campaign').length === 0) return fail('Đội tấn công trống');
  const cut = cutMulti(state, 'arena', ctx);
  const pre = prepare(cut.state, ctx, true);
  const ext = seatsExt(ctx);
  const rank = rankOf(pre.state.arena);
  let target: ArenaSeatFoe;
  let foes: ArenaSeatFoe[] | null = null;
  if (ext) {
    if (ext.lock === null) return fail(STALE_TARGET);
    const t = cleanSeatFoe(ext.lock, cmd.slot, ctx.content);
    if (!t) return fail('Máy chủ chưa khóa được đối thủ, thử lại sau');
    target = t;
  } else {
    foes = arenaSeatFoes(pre.state, ctx.now, ctx.content);
    const t = foes[cmd.slot];
    if (!t) return fail(rank === 1 ? 'Sếp đang đứng hạng 1, không còn ai ở trên để khiêu chiến' : `Không có đối thủ ở ô ${cmd.slot}`);
    if (rank > 0 && t.rank >= rank) return fail(STALE_TARGET);
    target = t;
  }
  const base = refillTickets(pre.state, ctx);
  const cost = [{ item: d.ticket, qty: 1 }];
  const paid = spend(base, cost, ctx);
  if (!paid) return fail(`Không đủ ${ctx.content.items[d.ticket]?.name ?? d.ticket}`);
  const seed = Math.floor(ctx.rng.next() * 0x7fffffff);
  const run: ArenaRun = { slot: cmd.slot, offer: arenaBase(paid, ctx.now, ctx.content), seed, season: paid.arena.season, at: ctx.now, target };
  const a = foes ? { ...paid.arena, foes } : paid.arena;
  return ok(withArena(paid, { ...a, run }), {
    reward: [], cost, ...(cut.forfeit ? { forfeit: cut.forfeit } : {}), meta: { ...pre.meta, slot: cmd.slot, seed, rank, targetRank: target.rank }
  });
}

/** rounds là kết quả từng trận của lượt ba đội (reducers/battle.ts gọi khi lượt đã ngã ngũ). */
export function arenaSubmit(state: PlayerState, cmd: Extract<Command, { kind: 'arena_submit' }>, ctx: Ctx, rounds?: boolean[]) {
  const d = ctx.content.arena;
  const run = state.arena.run;
  if (!run) return fail('Không có lượt Đấu trường đang mở');
  if (typeof cmd.win !== 'boolean') return fail(`Kết quả thắng thua không hợp lệ: ${String(cmd.win)}`);
  if (state.battle.multi?.spec.mode === 'arena') return fail('Lượt ba trận chưa đánh xong');
  const opp = arenaRunOpponent(state, ctx.content);
  if (!opp) return fail(`Ô đối thủ của lượt hỏng: ${String(run.slot)}`);
  const pre = prepare(state, ctx, false);
  const ext = seatsExt(ctx);
  const a0 = pre.state.arena;
  const before = rankOf(a0);
  const target = run.target;
  const foe: Record<string, string | number> = target?.kind === 'player' && target.playerId ? { opponentId: target.playerId } : {};
  // Lượt mở trước đây (không có mục tiêu): chỉ trao thưởng lượt.
  if (!target) {
    const reward = arenaFightReward(cmd.win, state.campaign.cleared, d).filter(r => r.qty > 0);
    const granted = grant(pre.state, reward, ctx);
    if (!granted.ok) return fail(granted.error);
    const r = legacyRankIndex(before, d);
    return ok(withArena(granted.state, { ...granted.state.arena, run: null }), {
      reward, cost: [], meta: { ...pre.meta, delta: 0, points: a0.points, rank: r, rankUp: false, seatRank: before, before, opponent: opp.name, slot: run.slot, stale: true }
    });
  }
  let rank = before;
  let swapped = false;
  if (ext) {
    const res = ext.result;
    if (isObj(res) && isInt(res.rank) && res.rank >= 1) {
      rank = res.rank;
      swapped = res.swapped === true;
    }
  } else if (cmd.win && (before === 0 || target.rank < before)) {
    rank = target.rank;
    swapped = true;
  }
  const jump = cmd.win && run.slot === d.seats.picks - 1;
  const oldBest = isInt(a0.bestRank) && a0.bestRank > 0 ? a0.bestRank : 0;
  // Kỷ lục chỉ xét khi lượt này leo lên (thua hay bị giữ chỗ không tính, kể cả khi kỷ lục còn trống).
  const isBest = rank > 0 && rank <= d.seats.size && (before === 0 || rank < before) && (oldBest === 0 || rank < oldBest);
  const bestReward = isBest ? seatBestReward(oldBest, rank, d) : [];
  const reward = mergeReward([...arenaFightReward(cmd.win, state.campaign.cleared, d), ...(jump ? d.seats.jump : []), ...bestReward]).filter(r => r.qty > 0);
  const granted = grant(pre.state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const a = granted.state.arena;
  const delta = before > 0 && rank > 0 ? before - rank : 0;
  const record: ArenaRecord = {
    at: ctx.now, opponent: opp.name, slot: run.slot, power: opp.power, win: cmd.win, delta, points: a.points, targetRank: target.rank, rank,
    ...(rounds ? { rounds } : {})
  };
  const scored: ArenaState = {
    ...a, rank, ...(isBest ? { bestRank: rank } : {}), wins: a.wins + (cmd.win ? 1 : 0), losses: a.losses + (cmd.win ? 0 : 1),
    refreshes: a.refreshes + 1, history: [...a.history, record].slice(-d.historyMax), run: null
  };
  const next = withArena(granted.state, scored);
  const foes = ext ? cleanFoes(ext.foes, ctx.content) : offlineSeatFoes(rank, seatSeed(next), ctx.now, ctx.content);
  const bandBefore = seatBandIndex(before, d);
  const bandAfter = seatBandIndex(rank, d);
  return ok(withArena(next, withFoes(scored, foes)), {
    reward, cost: [], meta: {
      ...pre.meta, delta, points: a.points, rank: legacyRankIndex(rank, d), rankUp: bandAfter < bandBefore, seatRank: rank, before,
      targetRank: target.rank, swapped, jump, best: isBest, bestGems: bestReward.reduce((n, r) => n + (r.item === 'kimcuong' ? r.qty : 0), 0), opponent: opp.name, ...foe, slot: run.slot, stale: false
    }
  });
}

/** Lượt ba đội bỏ dở: ghi một trận thua vào lịch sử, giữ hạng, không thưởng. */
export function arenaForfeit(state: PlayerState, rounds: boolean[], now: number, content: GameContent): PlayerState {
  const a = state.arena;
  const opp = arenaRunOpponent(state, content);
  if (!a.run || !opp) return state;
  const record: ArenaRecord = {
    at: now, opponent: opp.name, slot: a.run.slot, power: opp.power, win: false, delta: 0, points: a.points, targetRank: opp.points, rank: rankOf(a), rounds, left: true
  };
  return withArena(state, { ...a, losses: a.losses + 1, history: [...a.history, record].slice(-content.arena.historyMax), run: null });
}

export function claimArenaSeason(state: PlayerState, _cmd: Extract<Command, { kind: 'claim_arena_season' }>, ctx: Ctx) {
  if (!arenaStale(state, ctx.now, ctx.content)) return fail('Chưa có mùa cũ cần chốt');
  const pre = prepare(state, ctx, false);
  const settled = pre.meta['settled'] as Settled | undefined;
  if (!settled) {
    const s = settleSeason(pre.state, ctx);
    return fail(s && 'why' in s ? s.why : 'Chưa có mùa cũ cần chốt');
  }
  const { settled: _s, ...rest } = pre.meta;
  return ok(pre.state, { reward: [], cost: [], meta: { ...rest, ...settled } });
}

export function devSetArena(state: PlayerState, cmd: Extract<Command, { kind: 'dev_set_arena' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_set_arena chỉ chạy ở bản dev');
  const d = ctx.content.arena;
  const current = seasonAt(ctx.now, ctx.content);
  if (cmd.points !== undefined && (!isInt(cmd.points) || cmd.points < 0)) return fail(`Điểm phải là số nguyên từ 0 trở lên, nhận ${String(cmd.points)}`);
  if (cmd.season !== undefined && (!isInt(cmd.season) || cmd.season < 1 || cmd.season > current)) {
    return fail(`Mùa phải là số nguyên từ 1 đến ${current}, nhận ${String(cmd.season)}`);
  }
  if (cmd.rank !== undefined && (!isInt(cmd.rank) || cmd.rank < 1)) return fail(`Hạng phải là số nguyên từ 1 trở lên, nhận ${String(cmd.rank)}`);
  if (cmd.bestRank !== undefined && (!isInt(cmd.bestRank) || cmd.bestRank < 0)) return fail(`Kỷ lục phải là số nguyên từ 0 trở lên, nhận ${String(cmd.bestRank)}`);
  let a = state.arena;
  // Chưa vào thì vào trước (hạng size + 1, mùa hiện tại, seatDay khóa hiện tại).
  if (rankOf(a) === 0) a = { ...a, rank: d.seats.size + 1 };
  if (a.season === 0) a = { ...a, season: current, points: d.startPoints, best: d.startPoints };
  if (!isDay(a.seatDay)) a = { ...a, seatDay: seatDayKey(ctx.now, d) };
  if (cmd.season !== undefined) a = { ...a, season: cmd.season };
  if (cmd.points !== undefined) a = { ...a, points: cmd.points, best: Math.max(a.best, cmd.points) };
  if (cmd.rank !== undefined) a = dropFoes({ ...a, rank: cmd.rank });
  if (cmd.bestRank !== undefined) a = { ...a, bestRank: cmd.bestRank };
  if (cmd.clearRun === true) a = { ...a, run: null };
  const { multi, ...battle } = state.battle;
  const s = cmd.clearRun === true && multi?.spec.mode === 'arena' ? { ...state, battle: { ...battle, session: null } } : state;
  return ok(withArena(s, a), {
    reward: [], cost: [], meta: { season: a.season, points: a.points, best: a.best, rank: rankOf(a), bestRank: a.bestRank ?? 0, run: a.run !== null }
  });
}

/**
 * Người chơi này bị khiêu chiến lúc phòng thủ (chỉ ctx.system, server gửi sau khi lượt của người tấn công nộp xong). Ghi defenses
 * (mới nhất ở cuối, tối đa historyMax; win là bên phòng thủ thắng, rank là hạng sau trận, delta là số hạng đổi, âm là tụt); có rank
 * thì đặt hạng mới (thua thì tụt xuống chỗ người đánh). delta của lệnh bỏ qua (điểm cũ). Chưa vào thì từ chối; cùng attackerId và at
 * đã có thì ok, meta.dup (gọi lặp).
 */
export function arenaDefended(state: PlayerState, cmd: Extract<Command, { kind: 'arena_defended' }>, ctx: Ctx) {
  if (!ctx.system) return fail('Lệnh arena_defended chỉ server gửi');
  if (typeof cmd.attackerId !== 'string' || cmd.attackerId === '') return fail('Thiếu id người tấn công');
  if (typeof cmd.attackerName !== 'string') return fail('Tên người tấn công không hợp lệ');
  if (typeof cmd.win !== 'boolean') return fail(`Kết quả thắng thua không hợp lệ: ${String(cmd.win)}`);
  if (!isNum(cmd.at) || !isNum(cmd.attackerPower) || cmd.attackerPower < 0) return fail('Thời điểm hay lực chiến người tấn công không hợp lệ');
  if (cmd.rank !== undefined && (!isInt(cmd.rank) || cmd.rank < 1)) return fail(`Hạng mới phải là số nguyên từ 1 trở lên, nhận ${String(cmd.rank)}`);
  const a = state.arena;
  const before = rankOf(a);
  // Có cmd.rank là server đã xếp người này lên ladder (vào từ server trước khi chạy lệnh arena nào): nhận luôn.
  if (a.season === 0 && before === 0 && cmd.rank === undefined) return fail('Chưa vào Đấu trường');
  const defenses = a.defenses ?? [];
  if (defenses.some(x => x.at === cmd.at && x.attackerId === cmd.attackerId)) {
    return ok(state, { reward: [], cost: [], meta: { dup: true, delta: 0, rank: before, before } });
  }
  const rank = cmd.rank ?? before;
  const delta = before > 0 && rank > 0 ? before - rank : 0;
  const d = ctx.content.arena;
  const record: ArenaDefense = {
    at: cmd.at, attackerId: cmd.attackerId, attacker: cmd.attackerName, power: Math.round(cmd.attackerPower), win: !cmd.win, delta, points: a.points, rank
  };
  return ok(withArena(state, { ...a, ...(rank > 0 ? { rank } : {}), defenses: [...defenses, record].slice(-d.historyMax) }), {
    reward: [], cost: [], meta: { delta, rank, before, win: record.win, points: a.points, rankUp: false }
  });
}

/**
 * Đối thủ của lượt đang mở (arena.run), null là không có lượt: mục tiêu đã chốt lúc khiêu chiến (run.target); lượt cũ
 * trước đây thì người thật run.rival hay bot của offer. battleInputFor và store.startArena chỉ đọc qua hàm này.
 */
export function arenaRunOpponent(state: PlayerState, content: GameContent): ArenaFoe | null {
  const run = state.arena.run;
  if (!run) return null;
  if (run.target) return foeOf(run.target);
  if (run.rival) return run.rival;
  return legacyOpponent(run.offer, run.slot, content.arena);
}

/** Bot của bộ đối thủ kiểu cũ (lượt mở trước đây). */
function legacyOpponent(offer: ArenaOfferBase, slot: number, d: ArenaData): ArenaFoe | null {
  return arenaOpponents(offer, d)[slot] ?? null;
}

// Đánh nhanh Đấu trường

/**
 * Hạt giống trận đánh nhanh: tất định theo state lúc bấm (số lần làm mới, số trận, thắng, thua), không dùng ctx.rng, để hook
 * Đấu trường ở server chạy trước đúng trận đó (biết thắng thua trước khi xin ArenaLadder xét chỗ) và core chạy lại ra y nhau.
 */
export function arenaQuickSeed(state: PlayerState): number {
  const a = state.arena;
  return hashSeed('arena-quick', a.refreshes ?? 0, a.history?.length ?? 0, a.wins ?? 0, a.losses ?? 0);
}

/** Lý do chưa đánh nhanh được (rỗng là được): VIP (sweepLock 'arena') và đã thắng ít nhất một trận Đấu trường. */
export function arenaQuickLock(state: PlayerState, content: GameContent): string {
  const vip = sweepLock(state, 'arena', content);
  if (vip) return `Đánh nhanh ${vip}`;
  if ((state.arena.wins ?? 0) < 1) return 'Thắng một trận Đấu trường trước rồi mới đánh nhanh được';
  return '';
}

/** Mở lượt như arena_fight (trừ vé, chốt mục tiêu) rồi thay seed bằng arenaQuickSeed của state trước lệnh. */
export function arenaQuickOpen(state: PlayerState, slot: number, ctx: Ctx) {
  const lock = arenaQuickLock(state, ctx.content);
  if (lock) return fail(lock);
  const f = arenaFight(state, { kind: 'arena_fight', slot }, ctx);
  if (!f.ok) return f;
  const seed = arenaQuickSeed(state);
  const run = { ...f.state.arena.run!, seed };
  return ok(withArena(f.state, { ...f.state.arena, run }), { ...f.result, meta: { ...f.result.meta, seed } });
}

/** Lượt đánh nhanh ở hạng ba đội: kết quả từng trận, hạt giống tất định theo run.seed. null là lượt một đội. */
export function arenaQuickRounds(opened: PlayerState, content: GameContent): boolean[] | null {
  const run = opened.arena.run!;
  const m = newMulti(opened, { mode: 'arena', slot: run.slot }, run.at, content);
  if (!m) return null;
  while (multiWinner(m.results) === null) {
    const seed = m.results.length ? hashSeed(run.seed, m.results.length) : run.seed;
    m.results = [...m.results, simulateBattle(multiInput(opened, m, seed, content), content.sim).winner === 0];
  }
  return m.results;
}

/** Thắng thua của lượt đã mở bằng arenaQuickOpen: chạy sim như trận thật (battleInputFor chế độ arena), không lệnh tung tay. */
export function arenaQuickWin(opened: PlayerState, content: GameContent): boolean {
  const run = opened.arena.run!;
  const rounds = arenaQuickRounds(opened, content);
  if (rounds) return multiWinner(rounds) === true;
  const session: BattleSession = { id: 'quick', spec: { mode: 'arena', slot: run.slot }, seed: run.seed, at: run.at, expiresAt: run.at };
  return simulateBattle(battleInputFor(opened, session, content), content.sim).winner === 0;
}

/**
 * Đánh nhanh ô slot: arenaQuickOpen, chạy sim, rồi arena_submit với kết quả của sim (thưởng, hạng, lịch sử như trận thật).
 * Online: hook Đấu trường đã khóa ghế và xét chỗ bằng đúng trận này (ext.seats có lock và result). meta: của arena_submit
 * cộng win, quick. Phát arena_fought.
 */
export function arenaQuick(state: PlayerState, cmd: Extract<Command, { kind: 'arena_quick' }>, ctx: Ctx) {
  const opened = arenaQuickOpen(state, cmd.slot, ctx);
  if (!opened.ok) return opened;
  const rounds = arenaQuickRounds(opened.state, ctx.content);
  const win = rounds ? multiWinner(rounds) === true : arenaQuickWin(opened.state, ctx.content);
  const sub = arenaSubmit(opened.state, { kind: 'arena_submit', win }, ctx, rounds ?? undefined);
  if (!sub.ok) return sub;
  const m = sub.result.meta ?? {};
  return ok(sub.state, {
    reward: sub.result.reward, cost: opened.result.cost, ...(rounds ? { rounds } : {}), ...(opened.result.forfeit ? { forfeit: opened.result.forfeit } : {}),
    meta: { ...opened.result.meta, ...m, win, quick: true, ...(rounds ? { multi: true, decided: true } : {}) },
    events: [{ type: 'arena_fought', n: 1, tags: { win, slot: Number(m['slot'] ?? cmd.slot), rankUp: m['rankUp'] === true } }]
  });
}
