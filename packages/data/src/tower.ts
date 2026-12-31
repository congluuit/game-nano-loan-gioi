// Tháp Thiên Thư: tháp chính leo vô tận và 5 Tháp Phe (mỗi phe một tháp floors tầng, chỉ dùng
// tướng phe đó, mở theo ngày trong tuần). Số liệu ở tower.json, faction_towers.json; chữ ở text/tower.vi.json; logic (leo, xem)
// ở @nxt/core reducers/tower.ts.
// Quy ước:
//   - Tầng f (từ 1) sinh tất định bằng towerFloor(f) hay factionTowerFloor(phe, f): đội địch, luật đội hình, thưởng, nền. Không
//     dùng ctx.rng nên client, server và màn hình xem trước cùng thấy một tầng.
//   - Luật tháp chính theo khoảng tầng (bands, kiểu LineupRule của sim, kiểm bằng checkLineup); tầng không thuộc khoảng nào thì
//     không có luật. Quá khoảng cuối thì lặp các khoảng trong repeat (tầng 201 dùng luật tầng repeat.from, cứ thế xoay vòng).
//     Tháp Phe luôn có luật onlyFaction của phe đó.
//   - Thắng tầng f (f phải bằng tầng đã qua + 1) thì nhận reward; tầng chia hết cho milestoneEvery nhận thêm phần thưởng mốc
//     của bậc milestones cao nhất có from không quá f; Tháp Phe thêm mảnh một tướng phe ở tầng chia hết cho shards.every
//     (TowerFloorDef.reward đã gộp sẵn). Đánh thua không mất gì, không vé, không giới hạn lượt.
//   - Tháp Phe mở khi days chứa thứ trong tuần của ngày game (ISO: 1 thứ Hai đến 7 Chủ Nhật, isoWeekday của ngày dạng
//     YYYY-MM-DD do dayKey của @nxt/core trả).
//   - Địch (enemyAt, generateFloor): đường cong theo mốc points nội suy tuyến tính giữa hai mốc: stage là ải chiến dịch tương
//     đương, cho cấp và sao địch (enemyLevel, enemyStar của stageDef); power là lực chiến cả đội địch (teamPower của sim).
//     Quá mốc cuối thì mỗi tầng cấp cộng levelPerFloor, sao cộng 1 mỗi starEvery tầng, lực nhân 1 + powerGrowth, không trần.
//     Đội sinh tất định theo (tháp, tầng): teamSize người, trong đó monsters suất quái (số trong khoảng, chọn ngẫu nhiên theo
//     tầng), còn lại tướng trong pool, mỗi vai tối đa roleCap người, hồi máu tối đa một, luôn có ít nhất một đỡ đòn hoặc chiến
//     binh. Tầng mốc có boss (cờ boss của sim, đứng ô 1, cấp cộng bossLevel) xoay vòng theo danh sách bosses, đi kèm
//     bossEscorts người, không có hồi máu, lực mục tiêu nhân bossPower. Đội có hồi máu nhân healerPower, có tướng trong
//     heroPower nhân hệ số của tướng đó, khoảng luật nhân TowerBand.power. Sao tướng gacha không vượt sao tối đa của bậc.
//     Phần trăm máu, công, thủ (bonus) giải ngược từ lực mục tiêu: teamPower tuyến tính theo bonus nên đội nào bốc ra cũng
//     đúng lực của tầng, lực địch không giảm theo tầng dù đội đổi liên tục. Xếp ô như stages.ts.
//   - Số points chỉnh bằng scripts/tower-tune.ts theo đội mẫu ngày N (scripts/tower-lib.ts).
import { hashSeed, MAX_ON_FIELD, Rng, teamPower } from '@nxt/sim';
import type { LineupRule, Rarity, TeamInput, UnitInput } from '@nxt/sim';
import { gacha } from './banners';
import { content, heroes, heroOrder, monsterOrder } from './content';
import { mergeReward } from './items';
import type { Reward } from './items';
import { progression } from './progression';
import { MAX_STAGE, stageDef } from './stages';
import type { FeatureId } from './unlocks';
import towerJson from './tower.json';
import factionTowersJson from './faction_towers.json';
import towerTextJson from './text/tower.vi.json';

/** Id tháp: MAIN_TOWER cho tháp chính, id phe (factions.json) cho Tháp Phe. */
export type TowerId = string;
export const MAIN_TOWER: TowerId = 'main';

export interface TowerBand {
  from: number;
  to: number;
  rules: LineupRule[];
  /**
   * Lực địch của khoảng nhân thêm (không ghi là 1): luật làm đội người chơi yếu đi bao nhiêu (bớt người, mất tướng chủ lực)
   * thì địch nhẹ bấy nhiêu, để luật là bài đố xếp đội chứ không phải bức tường. Dò bằng scripts/tower-tune.ts.
   */
  power?: number;
}

/** Một mốc của đường cong địch. */
export interface TowerCurvePoint {
  floor: number;
  /** Ải chiến dịch tương đương: cấp, sao địch lấy theo ải này. */
  stage: number;
  /** Lực chiến mục tiêu của cả đội địch tầng thường (teamPower). */
  power: number;
}

export interface TowerEnemyCurve {
  /** Mốc theo tầng tăng dần, nội suy tuyến tính giữa hai mốc; trước mốc đầu lấy mốc đầu. */
  points: TowerCurvePoint[];
  /** Quá mốc cuối: cấp cộng mỗi tầng (làm tròn xuống). */
  levelPerFloor: number;
  /** Quá mốc cuối: sao cộng 1 mỗi bấy nhiêu tầng. */
  starEvery: number;
  /** Quá mốc cuối: lực nhân 1 + powerGrowth mỗi tầng. */
  powerGrowth: number;
  /** Số địch tầng thường. */
  teamSize: number;
  /** Số suất quái tầng thường [ít nhất, nhiều nhất], không quá số quái của pool. */
  monsters: [number, number];
  /** Tầng boss: số địch đi kèm boss. */
  bossEscorts: number;
  /** Cấp boss cộng thêm. */
  bossLevel: number;
  /** Lực mục tiêu tầng boss nhân thêm (tầng mốc khó hơn tầng thường quanh nó). */
  bossPower: number;
  /** Mỗi vai tối đa bấy nhiêu người (hồi máu luôn tối đa một, tầng boss không có). */
  roleCap: number;
  /**
   * Lực mục tiêu đội có tướng hồi máu nhân thêm: hồi máu ít công nên lực chiến thấp mà kéo trận tới hết giờ (bên thủ thắng),
   * cùng lực thì khó hơn hẳn đội không hồi máu.
   */
  healerPower: number;
  /**
   * Lực mục tiêu nhân thêm khi đội có tướng này (nhân dồn), cho tướng có cơ chế mạnh hơn lực chiến của nó (đỡ đòn khiên,
   * khiêu khích kéo trận). Dò bằng scripts/tower-tune.ts --heroes: đội có tướng đó khó ngang đội không có.
   */
  heroPower?: Record<string, number>;
}

/** Phần thưởng mốc từ tầng from trở lên (bậc có from cao nhất không quá tầng thắng). */
export interface TowerMilestone {
  from: number;
  reward: Reward;
}

export interface TowerData {
  /** Tính năng mở tháp (unlocks.json). */
  feature: FeatureId;
  /** Giây mỗi trận (BattleInput.maxTime). */
  maxTime: number;
  /** Nền trận (đường dẫn trong public). */
  bg: string;
  enemy: TowerEnemyCurve;
  /** Boss tầng mốc theo thứ tự (tầng 10 boss đầu, tầng 20 boss thứ hai...), hết thì quay vòng. */
  bosses: string[];
  /** Thưởng mỗi tầng. */
  reward: Reward;
  milestoneEvery: number;
  /** Thưởng thêm ở tầng mốc, theo bậc from tăng dần (bậc đầu from bằng milestoneEvery). */
  milestones: TowerMilestone[];
  bands: TowerBand[];
  /** Quá khoảng cuối thì lặp các khoảng nằm trong from đến to. */
  repeat: { from: number; to: number };
}

export interface FactionTowerDef {
  faction: string;
  /** Thứ trong tuần mở (ISO 1 đến 7). */
  days: number[];
  bg: string;
  /** Boss tầng mốc theo thứ tự (tướng hoặc quái của phe), hết thì quay vòng. */
  bosses: string[];
}

export interface FactionTowerData {
  feature: FeatureId;
  /** Số tầng mỗi Tháp Phe. */
  floors: number;
  maxTime: number;
  enemy: TowerEnemyCurve;
  reward: Reward;
  milestoneEvery: number;
  milestones: TowerMilestone[];
  /** Mảnh một tướng gacha của phe (chọn tất định theo tầng, trừ tướng chỉ có ở banner giới hạn) mỗi every tầng, số theo bậc. */
  shards: { every: number; qty: Record<Exclude<Rarity, 'UR'>, number> };
  towers: FactionTowerDef[];
}

/** Một tầng đã sinh, đủ để dựng trận, hiện luật và thưởng. */
export interface TowerFloorDef {
  tower: TowerId;
  floor: number;
  team: TeamInput;
  /** Luật đội hình của tầng (kiểm bằng checkLineup của sim). */
  rules: LineupRule[];
  /** Thưởng khi thắng, đã gộp milestone nếu là tầng mốc. */
  reward: Reward;
  milestone: boolean;
  /** Tầng có boss (UI tô đỏ). */
  boss: boolean;
  bg: string;
  maxTime: number;
  /** Cấp, sao địch thường của tầng (boss cấp cao hơn). */
  enemyLevel: number;
  enemyStar: number;
  /**
   * Lực chiến quy đổi của đội địch: lực mục tiêu của tầng (đường cong, khoảng luật, boss), để UI so với lực đội mình. Đội có
   * hồi máu hay tướng trong heroPower có teamPower thật thấp hơn số này nhưng khó ngang (xem đầu file).
   */
  power: number;
}

export const towerData = towerJson as unknown as TowerData;
export const factionTowerData = factionTowersJson as unknown as FactionTowerData;

/** Thứ trong tuần ISO (1 thứ Hai đến 7 Chủ Nhật) của ngày dạng YYYY-MM-DD; chuỗi hỏng thì 1. */
export function isoWeekday(day: string): number {
  const d = new Date(`${day}T00:00:00Z`);
  const w = d.getUTCDay();
  return Number.isNaN(w) ? 1 : w === 0 ? 7 : w;
}

/** Tầng dùng để tra luật: quá khoảng cuối thì quay vòng trong repeat. */
function bandFloor(floor: number, d: TowerData): number {
  const last = Math.max(0, ...d.bands.map(b => b.to));
  const { from, to } = d.repeat;
  if (floor <= last || !(to >= from && from >= 1)) return floor;
  return from + ((floor - last - 1) % (to - from + 1));
}

const bandsAt = (floor: number, d: TowerData) => {
  const f = bandFloor(floor, d);
  return d.bands.filter(b => f >= b.from && f <= b.to);
};

/** Luật của tầng floor ở tháp chính (gộp mọi khoảng chứa tầng đó). */
export function towerRulesAt(floor: number, d: TowerData = towerData): LineupRule[] {
  return bandsAt(floor, d).flatMap(b => b.rules);
}

/** Hệ số lực địch của các khoảng chứa tầng floor (TowerBand.power, nhân dồn). */
export function towerBandPowerAt(floor: number, d: TowerData = towerData): number {
  return bandsAt(floor, d).reduce((m, b) => m * (b.power ?? 1), 1);
}

/** Cấp, sao địch thường và lực mục tiêu (tầng thường) của tầng floor theo đường cong. */
export function enemyAt(curve: TowerEnemyCurve, floor: number): { level: number; star: number; power: number } {
  const pts = curve.points;
  const last = pts[pts.length - 1]!;
  const at = (stage: number) => {
    const s = stageDef(Math.max(1, Math.min(MAX_STAGE, Math.round(stage))));
    return { level: s.enemyLevel, star: s.enemyStar };
  };
  if (floor > last.floor) {
    const x = floor - last.floor;
    const base = at(last.stage);
    return {
      level: base.level + Math.floor(x * curve.levelPerFloor),
      star: base.star + Math.floor(x / curve.starEvery),
      power: Math.round(last.power * Math.pow(1 + curve.powerGrowth, x))
    };
  }
  let i = 0;
  while (i < pts.length - 1 && pts[i + 1]!.floor < floor) i++;
  const a = pts[i]!, b = pts[Math.min(i + 1, pts.length - 1)]!;
  const t = b.floor > a.floor ? Math.max(0, Math.min(1, (floor - a.floor) / (b.floor - a.floor))) : 0;
  return { ...at(a.stage + (b.stage - a.stage) * t), power: Math.round(a.power + (b.power - a.power) * t) };
}

const FRONT_ROLES = new Set(['tank', 'warrior']);
const MID_ROLES = new Set(['assassin', 'control']);
const BOSS_CELL = 1;
/** Bonus thấp nhất khi giải ngược (chỉ số không âm, để đội yếu ở tầng đầu vẫn ra lính đúng nghĩa). */
const MIN_BONUS = -0.8;

/** Tướng gacha làm địch không vượt sao tối đa của bậc; quái không có trần (như stages.ts). */
const starFor = (id: string, star: number) => (heroes[id]!.monster ? star : Math.min(star, progression.starMax[heroes[id]!.rarity]));

const statBonus = (pct: number): Pick<UnitInput, 'bonus'> => {
  const v = Math.round(pct * 1000) / 1000;
  return v ? { bonus: (['hp', 'atk', 'def'] as const).map(stat => ({ stat, value: v })) } : {};
};

/** Nguồn địch của một tháp. */
export interface TowerPool { heroes: readonly string[]; monsters: readonly string[]; bosses: readonly string[] }

/**
 * Đội địch tầng floor (quy ước ở đầu file). key tách hạt giống giữa các tháp. Thứ tự gọi rng: số suất quái, từng suất quái,
 * từng suất tướng, rồi ô của từng người theo thứ tự đội.
 */
export function generateFloor(key: string, floor: number, curve: TowerEnemyCurve, pool: TowerPool, every: number, mult: number): { team: TeamInput; level: number; star: number; power: number } {
  const rng = new Rng(hashSeed('thap', key, floor));
  const e = enemyAt(curve, floor);
  const isBoss = floor % every === 0 && pool.bosses.length > 0;
  const bossId = isBoss ? pool.bosses[(floor / every - 1) % pool.bosses.length]! : undefined;
  const count = isBoss ? curve.bossEscorts : curve.teamSize;
  const taken = new Set<string>(bossId ? [bossId] : []);
  const roles: string[] = bossId ? [heroes[bossId]!.role] : [];
  const fits = (id: string) => {
    if (taken.has(id)) return false;
    const role = heroes[id]!.role;
    return roles.filter(r => r === role).length < (role === 'healer' ? (isBoss ? 0 : 1) : curve.roleCap);
  };
  const take = (list: readonly string[], prefer?: (id: string) => boolean): string | undefined => {
    const free = list.filter(id => !taken.has(id));
    const ok = free.filter(fits);
    const best = prefer ? ok.filter(prefer) : ok;
    const from = best.length ? best : ok.length ? ok : free;
    if (!from.length) return undefined;
    const id = rng.pick(from);
    taken.add(id);
    roles.push(heroes[id]!.role);
    return id;
  };
  const monsterPool = pool.monsters.filter(id => id !== bossId);
  const [lo, hi] = curve.monsters;
  const wantMonsters = Math.min(monsterPool.length, count - 1, lo + rng.int(Math.max(0, hi - lo) + 1));
  const ids: string[] = [];
  for (let i = 0; i < wantMonsters; i++) {
    const id = take(monsterPool);
    if (id) ids.push(id);
  }
  const front = (id: string) => FRONT_ROLES.has(heroes[id]!.role);
  while (ids.length < count) {
    const needFront = ![bossId, ...ids].some(id => id && front(id));
    const id = take(pool.heroes, needFront ? front : undefined) ?? take(pool.monsters);
    if (!id) break;
    ids.push(id);
  }
  const free = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const cell = (prefer: number[]): number => {
    const options = prefer.filter(c => free.has(c));
    const c = rng.pick(options.length ? options : [...free]);
    free.delete(c);
    return c;
  };
  const base: UnitInput[] = [];
  if (bossId) {
    free.delete(BOSS_CELL);
    base.push({ heroId: bossId, level: e.level + curve.bossLevel, star: starFor(bossId, e.star), cell: BOSS_CELL, boss: true, name: heroes[bossId]!.name });
  }
  for (const id of ids) {
    const role = heroes[id]!.role;
    const prefer = FRONT_ROLES.has(role) ? [0, 1, 2] : MID_ROLES.has(role) ? [3, 4, 5, 0, 2] : [6, 7, 8, 3, 5];
    base.push({ heroId: id, level: e.level, star: starFor(id, e.star), cell: cell(prefer) });
  }
  const nominal = Math.round(e.power * mult * (isBoss ? curve.bossPower : 1));
  const healer = base.some(u => heroes[u.heroId]!.role === 'healer');
  const heroMult = base.reduce((m, u) => m * (curve.heroPower?.[u.heroId] ?? 1), 1);
  const target = nominal * heroMult * (healer ? curve.healerPower : 1);
  const withBonus = (b: number) => base.map(u => ({ ...u, ...statBonus(b) }));
  const p0 = teamPower(base, content);
  const p1 = teamPower(withBonus(1), content);
  const b = Math.max(MIN_BONUS, p1 > p0 ? (target - p0) / (p1 - p0) : 0);
  const units = withBonus(b);
  return { team: { units }, level: e.level, star: e.star, power: nominal };
}

/** Thưởng mốc của tầng floor (bậc from cao nhất không quá floor); không phải tầng mốc thì rỗng. */
export function milestoneReward(floor: number, every: number, milestones: readonly TowerMilestone[]): Reward {
  if (floor % every !== 0) return [];
  let r: Reward = [];
  for (const m of milestones) if (m.from <= floor) r = m.reward;
  return r;
}

/**
 * Tướng gacha làm địch ở tháp: không có UR (6). UR chỉ ra ở Banner Tuần, có Chiêu Thiên Mệnh mà lực
 * chiến không tính hết, nên để UR làm địch thì tầng có UR khó hơn lực danh nghĩa; người chơi gặp UR ở Đấu trường trở đi.
 */
const enemyHeroes = (): string[] => heroOrder.filter(id => heroes[id]!.rarity !== 'UR');

const mainPool: TowerPool = { heroes: enemyHeroes(), monsters: monsterOrder, bosses: towerData.bosses };

/** Tầng floor (từ 1) của tháp chính. */
export function towerFloor(floor: number, d: TowerData = towerData): TowerFloorDef {
  const f = Math.max(1, Math.floor(floor) || 1);
  const pool = d === towerData ? mainPool : { ...mainPool, bosses: d.bosses };
  const g = generateFloor(MAIN_TOWER, f, d.enemy, pool, d.milestoneEvery, towerBandPowerAt(f, d));
  const milestone = f % d.milestoneEvery === 0;
  return {
    tower: MAIN_TOWER, floor: f, team: g.team, rules: towerRulesAt(f, d),
    reward: mergeReward([...d.reward, ...milestoneReward(f, d.milestoneEvery, d.milestones)]), milestone,
    boss: g.team.units.some(u => u.boss), bg: d.bg, maxTime: d.maxTime, enemyLevel: g.level, enemyStar: g.star, power: g.power
  };
}

/**
 * Tướng gacha của phe có thể ra mảnh ở Tháp Phe: trừ tướng chỉ có ở banner giới hạn và UR (mảnh UR chỉ từ Banner Tuần và sự
 * kiện tuần; shards.qty không có khóa UR).
 */
export function factionShardHeroes(faction: string): string[] {
  return heroOrder.filter(id => heroes[id]!.faction === faction && heroes[id]!.rarity !== 'UR' && !gacha.limitedOnly.includes(id));
}

/** Mảnh tướng thưởng ở tầng floor của Tháp Phe (rỗng khi tầng không chia hết cho shards.every). */
function shardAt(faction: string, floor: number, d: FactionTowerData): Reward {
  if (floor % d.shards.every !== 0) return [];
  const list = factionShardHeroes(faction);
  if (!list.length) return [];
  const id = new Rng(hashSeed('thap_manh', faction, floor)).pick(list);
  return [{ item: `manh_${id}`, qty: d.shards.qty[heroes[id]!.rarity as Exclude<Rarity, 'UR'>] }];
}

/** Tầng floor (1 đến floors) của Tháp Phe faction; phe không có tháp hoặc tầng ngoài khoảng thì null. */
export function factionTowerFloor(faction: string, floor: number, d: FactionTowerData = factionTowerData): TowerFloorDef | null {
  const def = d.towers.find(t => t.faction === faction);
  const f = Math.floor(floor);
  if (!def || !(f >= 1 && f <= d.floors)) return null;
  const pool: TowerPool = {
    heroes: enemyHeroes().filter(id => heroes[id]!.faction === faction),
    monsters: monsterOrder.filter(id => heroes[id]!.faction === faction),
    bosses: def.bosses
  };
  const g = generateFloor(faction, f, d.enemy, pool, d.milestoneEvery, 1);
  const milestone = f % d.milestoneEvery === 0;
  return {
    tower: faction, floor: f, team: g.team, rules: [{ kind: 'onlyFaction', faction }],
    reward: mergeReward([...d.reward, ...milestoneReward(f, d.milestoneEvery, d.milestones), ...shardAt(faction, f, d)]), milestone,
    boss: g.team.units.some(u => u.boss), bg: def.bg, maxTime: d.maxTime, enemyLevel: g.level, enemyStar: g.star, power: g.power
  };
}

/** Tầng floor của tháp id (MAIN_TOWER hoặc id phe). */
export function towerFloorOf(tower: TowerId, floor: number): TowerFloorDef | null {
  return tower === MAIN_TOWER ? towerFloor(floor) : factionTowerFloor(tower, floor);
}

/** Tháp Phe của faction có mở vào thứ isoDay (1 đến 7) không. */
export function factionTowerOpen(faction: string, isoDay: number, d: FactionTowerData = factionTowerData): boolean {
  return !!d.towers.find(t => t.faction === faction)?.days.includes(isoDay);
}

export interface TowerText {
  name: string;
  tagline: string;
  /** Tên từng khoảng tầng theo thứ tự bands của tower.json (thiếu thì UI ghi "Tầng a đến b"). */
  bands: string[];
  /** Câu hiện khi lên tầng mới (chọn theo tầng). */
  climb: string[];
  /** Câu hiện ở tầng mốc. */
  milestone: string[];
  /** Tên và câu giới thiệu từng Tháp Phe theo id phe. */
  factions: Record<string, { name: string; tagline: string }>;
}

const towerText = towerTextJson as unknown as TowerText;

/** Chữ của Tháp Thiên Thư và Tháp Phe. */
export function towerTextOf(): TowerText {
  return towerText;
}

/**
 * Lỗi dữ liệu tháp (rỗng là hợp lệ). itemIds: id trong items.json; features: FeatureId; factions: id phe; formations: id trận pháp;
 * roles: vai có trong sim.
 */
export function validateTower(
  t: TowerData, f: FactionTowerData,
  ref: { itemIds: ReadonlySet<string>; features: ReadonlySet<string>; factions: ReadonlySet<string>; formations: ReadonlySet<string>; roles: ReadonlySet<string> }
): string[] {
  const errors: string[] = [];
  const reward = (at: string, r: Reward) => {
    for (const x of r) {
      if (!ref.itemIds.has(x.item)) errors.push(`${at}: thưởng ${x.item} không có`);
      if (!(Number.isInteger(x.qty) && x.qty > 0)) errors.push(`${at}: thưởng ${x.item} phải nguyên dương`);
    }
  };
  const curve = (at: string, c: TowerEnemyCurve) => {
    if (c.points.length === 0) errors.push(`${at}: đường cong không có mốc`);
    c.points.forEach((p, i) => {
      const prev = c.points[i - 1];
      if (!(Number.isInteger(p.floor) && p.floor >= 1)) errors.push(`${at} mốc ${i + 1}: floor phải nguyên dương`);
      if (!(Number.isInteger(p.stage) && p.stage >= 1 && p.stage <= MAX_STAGE)) errors.push(`${at} mốc ${i + 1}: stage ngoài 1 đến ${MAX_STAGE}`);
      if (!(p.power > 0)) errors.push(`${at} mốc ${i + 1}: power phải dương`);
      if (prev && !(p.floor > prev.floor && p.stage >= prev.stage && p.power > prev.power)) errors.push(`${at} mốc ${i + 1}: floor, power phải tăng, stage không giảm`);
    });
    if (!(c.levelPerFloor > 0)) errors.push(`${at}: levelPerFloor phải dương`);
    if (!(Number.isInteger(c.starEvery) && c.starEvery >= 1)) errors.push(`${at}: starEvery phải nguyên dương`);
    if (!(c.powerGrowth > 0)) errors.push(`${at}: powerGrowth phải dương`);
    if (!(Number.isInteger(c.teamSize) && c.teamSize >= 2 && c.teamSize <= MAX_ON_FIELD)) errors.push(`${at}: teamSize ngoài 2 đến ${MAX_ON_FIELD}`);
    const [lo, hi] = c.monsters;
    if (!(Number.isInteger(lo) && Number.isInteger(hi) && lo >= 0 && hi >= lo && hi < c.teamSize)) errors.push(`${at}: monsters phải là [ít, nhiều] trong 0 đến teamSize - 1`);
    if (!(Number.isInteger(c.bossEscorts) && c.bossEscorts >= 1 && c.bossEscorts < c.teamSize)) errors.push(`${at}: bossEscorts ngoài 1 đến teamSize - 1`);
    if (!(Number.isInteger(c.bossLevel) && c.bossLevel >= 0)) errors.push(`${at}: bossLevel phải nguyên không âm`);
    if (!(c.bossPower >= 1)) errors.push(`${at}: bossPower ít nhất 1`);
    if (!(Number.isInteger(c.roleCap) && c.roleCap >= 1)) errors.push(`${at}: roleCap phải nguyên dương`);
    if (!(c.healerPower > 0 && c.healerPower <= 1)) errors.push(`${at}: healerPower trong (0, 1]`);
    for (const [id, m] of Object.entries(c.heroPower ?? {})) {
      if (!heroes[id]) errors.push(`${at}: heroPower tướng ${id} không có`);
      if (!(m > 0 && m <= 1)) errors.push(`${at}: heroPower ${id} trong (0, 1]`);
    }
  };
  const milestones = (at: string, every: number, list: readonly TowerMilestone[]) => {
    if (list.length === 0) errors.push(`${at}: không có thưởng mốc`);
    if (list[0] && list[0].from !== every) errors.push(`${at}: bậc mốc đầu phải từ tầng ${every}`);
    list.forEach((m, i) => {
      if (!(Number.isInteger(m.from) && m.from % every === 0 && (i === 0 || m.from > list[i - 1]!.from))) errors.push(`${at} bậc ${i + 1}: from phải tăng và chia hết cho ${every}`);
      if (m.reward.length === 0) errors.push(`${at} bậc ${i + 1}: thưởng rỗng`);
      reward(`${at} bậc ${i + 1}`, m.reward);
    });
  };
  const bosses = (at: string, list: readonly string[], faction?: string) => {
    if (list.length === 0) errors.push(`${at}: không có boss`);
    for (const id of list) {
      if (!heroes[id]) errors.push(`${at}: boss ${id} không có`);
      else if (faction && heroes[id]!.faction !== faction) errors.push(`${at}: boss ${id} không thuộc phe ${faction}`);
      else if (heroes[id]!.role === 'healer') errors.push(`${at}: boss ${id} là hồi máu`);
    }
  };
  const rule = (at: string, r: LineupRule) => {
    switch (r.kind) {
      case 'requireFormation': if (!ref.formations.has(r.id)) errors.push(`${at}: trận pháp ${r.id} không có`); break;
      case 'banRole': if (!ref.roles.has(r.role)) errors.push(`${at}: vai ${r.role} không có`); break;
      case 'banFaction': case 'onlyFaction': if (!ref.factions.has(r.faction)) errors.push(`${at}: phe ${r.faction} không có`); break;
      case 'maxHeroes': if (!(Number.isInteger(r.n) && r.n >= 1)) errors.push(`${at}: maxHeroes phải nguyên dương`); break;
      default: errors.push(`${at}: luật ${(r as { kind: string }).kind} lạ`);
    }
  };
  if (!ref.features.has(t.feature)) errors.push(`tháp: feature ${t.feature} không có`);
  if (!(t.maxTime > 0)) errors.push('tháp: maxTime phải dương');
  if (!t.bg) errors.push('tháp: thiếu bg');
  curve('tháp', t.enemy);
  bosses('tháp', t.bosses);
  reward('tháp reward', t.reward);
  if (t.reward.length === 0) errors.push('tháp: tầng không có thưởng');
  if (!(Number.isInteger(t.milestoneEvery) && t.milestoneEvery >= 1)) errors.push('tháp: milestoneEvery phải nguyên dương');
  else milestones('tháp mốc', t.milestoneEvery, t.milestones);
  t.bands.forEach((b, i) => {
    const at = `tháp khoảng ${i + 1}`;
    if (!(Number.isInteger(b.from) && Number.isInteger(b.to) && b.from >= 1 && b.to >= b.from)) errors.push(`${at}: from, to sai`);
    if (i > 0 && b.from <= t.bands[i - 1]!.to) errors.push(`${at}: chồng hoặc lùi so với khoảng trước`);
    if (b.rules.length === 0) errors.push(`${at}: không có luật`);
    if (b.power !== undefined && !(b.power > 0 && b.power <= 1)) errors.push(`${at}: power trong (0, 1]`);
    for (const r of b.rules) rule(at, r);
  });
  const last = Math.max(0, ...t.bands.map(b => b.to));
  if (!(Number.isInteger(t.repeat.from) && Number.isInteger(t.repeat.to) && t.repeat.from >= 1 && t.repeat.to >= t.repeat.from && t.repeat.to === last)) {
    errors.push(`tháp: repeat phải là from đến ${last} (tầng cuối của bands)`);
  }
  if (!ref.features.has(f.feature)) errors.push(`tháp phe: feature ${f.feature} không có`);
  if (!(Number.isInteger(f.floors) && f.floors >= 1)) errors.push('tháp phe: floors phải nguyên dương');
  if (!(f.maxTime > 0)) errors.push('tháp phe: maxTime phải dương');
  curve('tháp phe', f.enemy);
  reward('tháp phe reward', f.reward);
  if (!(Number.isInteger(f.milestoneEvery) && f.milestoneEvery >= 1)) errors.push('tháp phe: milestoneEvery phải nguyên dương');
  else milestones('tháp phe mốc', f.milestoneEvery, f.milestones);
  if (!(Number.isInteger(f.shards.every) && f.shards.every >= 1)) errors.push('tháp phe: shards.every phải nguyên dương');
  for (const r of ['R', 'SR', 'SSR'] as const) if (!(Number.isInteger(f.shards.qty[r]) && f.shards.qty[r] > 0)) errors.push(`tháp phe: shards.qty.${r} phải nguyên dương`);
  const seen = new Set<string>();
  for (const tw of f.towers) {
    if (!ref.factions.has(tw.faction)) errors.push(`tháp phe ${tw.faction}: phe không có`);
    if (seen.has(tw.faction)) errors.push(`tháp phe ${tw.faction} trùng`);
    seen.add(tw.faction);
    if (tw.days.length === 0 || tw.days.some(x => !(Number.isInteger(x) && x >= 1 && x <= 7))) errors.push(`tháp phe ${tw.faction}: days phải trong 1 đến 7`);
    if (!tw.bg) errors.push(`tháp phe ${tw.faction}: thiếu bg`);
    bosses(`tháp phe ${tw.faction}`, tw.bosses, tw.faction);
    for (const id of factionShardHeroes(tw.faction)) if (!ref.itemIds.has(`manh_${id}`)) errors.push(`tháp phe ${tw.faction}: không có vật phẩm manh_${id}`);
  }
  return errors;
}
