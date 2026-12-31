// Mê Cung: roguelike theo lượt kiểu Arcane Labyrinth. Số liệu ở maze.json, chữ ở
// text/maze.vi.json, logic lượt ở @nxt/core reducers/maze.ts. Lý do số và cách đo ở đầu scripts/maze-lib.ts.
// Quy ước:
//   - Một lượt mỗi tuần (reset thứ Hai 05:00 ngày game), floors tầng; mỗi tầng rows hàng, mỗi hàng 1 đến width ô (số ô theo
//     rowSizes, hàng đầu ít nhất firstRowMin), hàng cuối là một ô boss. Bản đồ sinh tất định theo seed tuần và số tầng (mazeFloor).
//   - Đường nối giữa hai hàng kế nhau là một "bậc thang" đơn điệu từ cặp (cột 0, cột 0) tới (cột cuối, cột cuối): ô hàng trên
//     nối 1 đến 2 ô hàng dưới, ô hàng dưới có ít nhất một ô hàng trên nối tới, hai đường không bao giờ cắt nhau (cạnh (i, j) và
//     (i', j') với i < i' luôn có j <= j'). Vì vậy mọi ô đều tới được từ hàng đầu và đi được tới boss, không ô cụt.
//   - Id ô: `<tầng>-<hàng>-<cột>` (từ 0). Người chơi vào tầng ở một ô hàng đầu tùy chọn, rồi chỉ đi tới ô trong next của ô đang đứng.
//   - Loại ô: hàng đầu toàn battle, hàng cuối boss; hàng giữa quay theo nodeWeights (loại có minRow chỉ ra từ hàng đó). Sau khi
//     quay, mọi đường từ hàng đầu tới boss phải đi qua ít nhất một spring (suối) và một relic (di vật): đường nào thiếu thì đổi
//     một ô trên đường đó (ưu tiên ô không phải suối, di vật) sang loại thiếu, lặp tới khi đủ. Luật này để người chọn đường nào
//     cũng có chỗ hồi và một lượt chọn di vật mỗi tầng, chỗ khác nhau chỉ là ở hàng nào.
//   - battle, elite, boss: trận. Đội địch (mazeEnemy) dựng như bot Đấu trường (arenaBotTeam): cấp, sao theo lực chiến gốc của
//     lượt (mazeRef nội suy dayRef của arena.json theo lực chiến), lực chiến = lực chiến gốc x power.floor[tầng] x power[loại ô].
//     Mọi trận có luật modifiers (giảm thủ hai phe như Đấu trường, để trận ngang sức có hồi máu không hết giờ), boss thêm luật
//     bossRules[tầng], trận dài tối đa maxTime giây. Thắng elite, boss thì chọn 1 trong relicPicks di vật.
//   - chest (rương): nhận mazeNodeReward. spring (suối hồi): hồi springHeal máu tối đa cho cả đội, hồi sinh tướng ngã (với
//     springHeal máu) nếu reviveAtSpring. relic: chọn 1 trong relicPicks di vật (mazeRelicOffer). camp (trại lính đánh thuê): chọn
//     1 trong campPicks tướng thuê (mazeCampOffer), tối đa mercMax lính trong lượt, hoặc mượn tướng bạn qua. merchant
//     Thương nhân: mazeMerchantOffer bán hồi máu, di vật, lính đánh thuê bằng xu Mê Cung.
//   - Máu (tỷ lệ máu tối đa) và nộ của từng tướng giữ qua các trận trong lượt; tướng ngã nằm tới khi gặp suối. Di vật cộng dồn
//     tới relicMax, không trùng (mazeRelicEffects gộp hiệu ứng). Lính đánh thuê giữ cấp, sao, chỉ số lúc thuê (mazeMercUnit).
//   - Lực chiến gốc của lượt chụp lúc vào lượt (MazeState.power, core mazePower: tổng lực chiến 5 tướng mạnh nhất đứng riêng).
//   - Qua hết các tầng một lần trong tuần thì tuần sau có Quét Nhanh: nhận mazeSweepReward(số tầng đã qua tuần trước).
//   -: mazeData là luật gốc ba tầng, lượt không có mùa và Giải Cân Não dùng nên không đổi số. Lượt có mùa dùng
//     mazeDataFor(id mùa): thêm ô event, tầng cuối theo mùa, 5 di vật mùa. Sự kiện và Thám Hiểm ở maze_event.ts.
import { hashSeed, Rng, teamPower } from '@nxt/sim';
import type { Bonus, Modifier, Rarity, StatKey, UnitInput } from '@nxt/sim';
import { arenaData } from './arena';
import type { ArenaData } from './arena';
import { arenaBotStar, arenaBotTeam } from './arena_bots';
import { content, heroes, heroOrder, ROLE_NAMES, STAT_NAMES } from './content';
import { modifierText } from './elite';
import type { FeatureId } from './unlocks';
import type { ItemId, Reward } from './items';
import mazeJson from './maze.json';
import mazeSeasonJson from './maze_season.json';
import { contentSeasonAt } from './season';
import mazeTextJson from './text/maze.vi.json';

export type MazeNodeKind = 'battle' | 'elite' | 'boss' | 'chest' | 'spring' | 'merchant' | 'relic' | 'camp' | 'event';

export const MAZE_NODE_KINDS: readonly MazeNodeKind[] = ['battle', 'elite', 'boss', 'chest', 'spring', 'merchant', 'relic', 'camp', 'event'];

/** Nguồn của một lượt chọn di vật (trọng số độ hiếm relicRarity theo nguồn). */
export type MazeRelicSource = 'relic' | 'elite' | 'boss' | 'merchant';

export interface MazeData {
  feature: FeatureId;
  currency: ItemId;
  /** Id cửa hàng Mê Cung (shops.json), bán bằng currency. */
  shop: string;
  floors: number;
  rows: number;
  width: number;
  /** Trọng số số ô của một hàng (khóa 1..width), mọi hàng trừ hàng boss. */
  rowSizes: Record<string, number>;
  /** Hàng đầu có ít nhất ngần này ô. */
  firstRowMin: number;
  /** Trọng số loại ô cho các hàng giữa (hàng đầu luôn là trận thường, hàng cuối là boss). */
  nodeWeights: Partial<Record<MazeNodeKind, number>>;
  /** Loại ô chỉ ra từ hàng này trở đi (hàng giữa). */
  minRow?: Partial<Record<MazeNodeKind, number>>;
  power: { floor: number[]; battle: number; elite: number; boss: number };
  /** Giây tối đa mỗi trận (hết giờ là thua). */
  maxTime: number;
  /** Luật áp cho mọi trận Mê Cung. */
  modifiers: Modifier[];
  /** Luật thêm cho trận boss từng tầng (mảng theo tầng). */
  bossRules: Modifier[][];
  relicPicks: number;
  relicMax: number;
  /** Trọng số độ hiếm [1, 2, 3] của di vật được chào theo nguồn. */
  relicRarity: Record<MazeRelicSource, [number, number, number]>;
  campPicks: number;
  /** Lính đánh thuê: lực chiến một lính = lực chiến gốc / 5 x power; bậc trong rarities, SSR với xác suất ssrChance. */
  camp: { power: number; rarities: Rarity[]; ssrChance: number };
  /** Số lính đánh thuê tối đa trong một lượt. */
  mercMax: number;
  /** Thương nhân: hồi heal máu tối đa cả đội giá healPrice; relics di vật giá theo độ hiếm; mercs lính giá mercPrice. */
  merchant: { heal: number; healPrice: number; relics: number; relicPrice: [number, number, number]; mercs: number; mercPrice: number };
  springHeal: number;
  reviveAtSpring: boolean;
  /** Thứ trong tuần reset (1 là thứ Hai). */
  weekStartDow: number;
  /** Hệ số nhân thưởng theo tầng. */
  rewardFloorMult: number[];
  rewards: Partial<Record<MazeNodeKind, Reward>>;
  /** Quét Nhanh: rate x thưởng của một đường mẫu (path: số ô mỗi loại) mỗi tầng đã qua. */
  sweep: { rate: number; path: Partial<Record<MazeNodeKind, number>> };
  relics: MazeRelicDef[];
  /** Mùa của dữ liệu ghép (mazeDataFor); không có là luật gốc. */
  season?: MazeSeasonDef;
}

/** Mùa Mê Cung: tầng cuối (sau các tầng gốc), luật áp mọi trận của tầng đó, luật thêm của boss, 5 di vật riêng. */
export interface MazeSeasonDef {
  id: string;
  power: number;
  /** Số thứ tự ảnh nền bg_floor_<n> dùng cho tầng mùa. */
  bg: number;
  rules: Modifier[];
  boss: Modifier[];
  relics: MazeRelicDef[];
}

/** Hiệu ứng một kết quả của ô Sự Kiện Chữ. hp cộng trừ phần máu tối đa, không làm ngã ai. */
export interface MazeEventFx {
  hp?: number;
  who?: 'weak' | 'strong';
  revive?: number;
  rage?: number;
  xu?: number;
  /** Vàng, bội số thưởng ải đang đứng. */
  gold?: number;
  relic?: 1 | 2 | 3;
  loseRelic?: boolean;
  /** Nộ đầu trận kế của địch. */
  foeRage?: number;
}

export interface MazeEventChoice {
  cost?: number;
  /** relic: có ít nhất một di vật; fallen: có người đang ngã. */
  need?: 'relic' | 'fallen';
  outcomes: { w: number; fx: MazeEventFx }[];
}

export interface MazeEventDef { id: string; choices: MazeEventChoice[] }

export interface MazeSeasonData {
  eventWeight: number;
  event: { hpFloor: number; relicFull: number; foeRageMax: number };
  explore: { points: Partial<Record<MazeNodeKind, number>>; loss: number; marks: { at: number; reward: Reward }[] };
  seasonBoss: Reward;
  seasons: MazeSeasonDef[];
  events: MazeEventDef[];
}

export const mazeData = mazeJson as unknown as MazeData;
export const mazeSeasonData = mazeSeasonJson as unknown as MazeSeasonData;

/** Mùa của lượt mở ở tuần bắt đầu tại weekStart (ms): xoay vòng theo lịch mùa chung, trước mùa 1 thì không có. */
export function mazeSeasonAt(weekStart: number): MazeSeasonDef | undefined {
  const n = contentSeasonAt(weekStart);
  const list = mazeSeasonData.seasons;
  return n > 0 && list.length ? list[(n - 1) % list.length] : undefined;
}

const seasonCache = new Map<string, MazeData>();

/** Số liệu của lượt theo id mùa; không có mùa thì luật gốc. */
export function mazeDataFor(seasonId?: string): MazeData {
  const s = seasonId ? mazeSeasonData.seasons.find(x => x.id === seasonId) : undefined;
  if (!s) return mazeData;
  let d = seasonCache.get(s.id);
  if (!d) {
    d = {
      ...mazeData, floors: mazeData.floors + 1, season: s,
      nodeWeights: { ...mazeData.nodeWeights, event: mazeSeasonData.eventWeight },
      power: { ...mazeData.power, floor: [...mazeData.power.floor, s.power] },
      bossRules: [...mazeData.bossRules, s.boss],
      rewardFloorMult: [...mazeData.rewardFloorMult, 1],
      relics: [...mazeData.relics, ...s.relics]
    };
    seasonCache.set(s.id, d);
  }
  return d;
}

/** Tầng mùa của dữ liệu d (tầng cuối), -1 khi không có mùa. */
export const mazeSeasonFloor = (d: MazeData): number => (d.season ? d.floors - 1 : -1);

/** Một ô trên bản đồ tầng. next là id các ô hàng kế nối tới. */
export interface MazeNode {
  id: string;
  floor: number;
  row: number;
  col: number;
  kind: MazeNodeKind;
  next: string[];
}

export interface MazeFloor {
  floor: number;
  nodes: MazeNode[];
}

/**
 * Di vật: hiệu ứng cộng dồn trong lượt. bonus áp cho mọi tướng phe ta (như Bonus của sim); modifiers là luật trận thêm vào
 * (BattleInput.modifiers); heal là hồi phần máu tối đa sau mỗi trận thắng; rage là nộ đầu trận cộng thêm.
 */
export interface MazeRelicDef {
  id: string;
  rarity: 1 | 2 | 3;
  /** Nhóm hình ghi thẳng (di vật mùa); không có thì client đoán theo hiệu ứng. */
  icon?: string;
  bonus?: Bonus[];
  modifiers?: Modifier[];
  heal?: number;
  rage?: number;
  /** bonus và rage chỉ áp cho tướng có vai hay phe này (không ghi là cả đội). heal, modifiers luôn áp cả trận. */
  role?: string;
  faction?: string;
}

/** 40 di vật gốc (maze.json relics), chữ ở text/maze.vi.json theo id. mazeRelicById có thêm di vật của mọi mùa. */
export const mazeRelics: MazeRelicDef[] = mazeData.relics;
export const mazeRelicById: Readonly<Record<string, MazeRelicDef>> =
  Object.fromEntries([...mazeRelics, ...mazeSeasonData.seasons.flatMap(s => s.relics)].map(r => [r.id, r]));

// Bản đồ

export function mazeNodeId(floor: number, row: number, col: number): string {
  return `${floor}-${row}-${col}`;
}

/** Tách id ô; sai dạng thì undefined. */
export function parseMazeNodeId(id: string): { floor: number; row: number; col: number } | undefined {
  const m = /^(\d+)-(\d+)-(\d+)$/.exec(id);
  return m ? { floor: Number(m[1]), row: Number(m[2]), col: Number(m[3]) } : undefined;
}

function pickWeighted<T extends string>(rng: Rng, w: Partial<Record<T, number>>, allow?: (k: T) => boolean): T | undefined {
  const keys = (Object.keys(w) as T[]).filter(k => (w[k] ?? 0) > 0 && (!allow || allow(k)));
  const total = keys.reduce((a, k) => a + w[k]!, 0);
  if (!keys.length) return undefined;
  let r = rng.next() * total;
  for (const k of keys) if ((r -= w[k]!) < 0) return k;
  return keys[keys.length - 1];
}

/**
 * Cạnh giữa hàng n ô và hàng m ô (m <= 2n): đường bậc thang từ (0, 0) tới (n - 1, m - 1), mỗi bước sang ô trên kế, ô dưới kế,
 * hay cả hai; ô trên tối đa 2 cạnh. Bước được chọn chỉ khi phần còn lại vẫn phủ hết ô dưới với trần 2 cạnh mỗi ô trên.
 */
function stairEdges(rng: Rng, n: number, m: number): Array<[number, number]> {
  const edges: Array<[number, number]> = [[0, 0]];
  let i = 0, j = 0, c = 1;
  while (i < n - 1 || j < m - 1) {
    const opts: Array<'down' | 'next' | 'both'> = [];
    // Phải phủ được m - 1 - j ô dưới còn lại: ô trên hiện tại còn 2 - c chỗ, mỗi ô trên sau còn 2 chỗ (bước sang ô trên kế
    // cùng ô dưới tốn một chỗ không tiến j).
    const need = m - 1 - j;
    if (j < m - 1 && c < 2) opts.push('down');
    if (i < n - 1 && need <= 2 * (n - 1 - i) - 1) opts.push('next');
    if (i < n - 1 && j < m - 1 && need <= 2 * (n - 1 - i)) opts.push('both');
    const o = opts.length ? rng.pick(opts) : (i < n - 1 ? 'both' : 'down');
    if (o === 'down') { j++; c++; }
    else if (o === 'next') { i++; c = 1; }
    else { i++; j++; c = 1; }
    edges.push([i, j]);
  }
  return edges;
}

/**
 * Số đường từ hàng đầu tới boss không đi qua loại kind, tính qua từng ô: fwd (từ hàng đầu tới ô) x bwd (từ ô tới boss), ô loại kind
 * thì 0. Trả số đường qua từng ô và tổng số đường thiếu kind.
 */
function lackingPaths(grid: readonly MazeNode[][], kind: MazeNodeKind): { through: Map<MazeNode, number>; total: number } {
  const fwd = new Map<string, number>(), bwd = new Map<string, number>();
  for (const [r, row] of grid.entries()) {
    for (const n of row) {
      if (r === 0) fwd.set(n.id, n.kind === kind ? 0 : 1);
      else if (n.kind === kind) fwd.set(n.id, 0);
      else fwd.set(n.id, grid[r - 1]!.reduce((a, p) => a + (p.next.includes(n.id) ? fwd.get(p.id)! : 0), 0));
    }
  }
  for (let r = grid.length - 1; r >= 0; r--) {
    for (const n of grid[r]!) bwd.set(n.id, n.kind === kind ? 0 : n.next.length ? n.next.reduce((a, id) => a + bwd.get(id)!, 0) : 1);
  }
  const through = new Map<MazeNode, number>();
  for (const row of grid) for (const n of row) through.set(n, fwd.get(n.id)! * bwd.get(n.id)!);
  return { through, total: grid[0]!.reduce((a, n) => a + bwd.get(n.id)!, 0) };
}

const floorCaches = new WeakMap<MazeData, Map<string, MazeFloor>>();
/** Chỉ nhớ dữ liệu dùng lâu dài (gốc và các mùa), dữ liệu dựng tạm lúc đo thì tính lại. */
function floorCacheOf(d: MazeData): Map<string, MazeFloor> | undefined {
  if (d !== mazeData && d !== seasonCache.get(d.season?.id ?? '')) return undefined;
  let c = floorCaches.get(d);
  if (!c) floorCaches.set(d, (c = new Map()));
  return c;
}

/**
 * Bản đồ tầng floor (0..floors-1) của seed tuần (xem đầu file). Tất định: cùng seed, tầng, dữ liệu ra cùng bản đồ. Ô xếp theo
 * hàng rồi cột.
 */
export function mazeFloor(seed: number, floor: number, d: MazeData = mazeData): MazeFloor {
  const key = `${seed}|${floor}`;
  const cache = floorCacheOf(d);
  const hit = cache?.get(key);
  if (hit) return hit;
  const rng = new Rng(hashSeed('maze-floor', seed, floor));
  const sizeOf = (min: number, maxFromPrev: number) => {
    const max = Math.min(d.width, maxFromPrev);
    const k = pickWeighted(rng, d.rowSizes, s => Number(s) >= min && Number(s) <= max);
    return k ? Number(k) : Math.max(1, Math.min(max, min));
  };
  const sizes: number[] = [];
  for (let r = 0; r < d.rows - 1; r++) sizes.push(r === 0 ? sizeOf(Math.min(d.firstRowMin, d.width), d.width) : sizeOf(1, 2 * sizes[r - 1]!));
  sizes.push(1);
  const grid: MazeNode[][] = sizes.map((n, row) => Array.from({ length: n }, (_, col) => ({
    id: mazeNodeId(floor, row, col), floor, row, col, kind: 'battle' as MazeNodeKind, next: [] as string[]
  })));
  for (let r = 0; r < d.rows - 1; r++) {
    const up = grid[r]!, down = grid[r + 1]!;
    for (const [i, j] of stairEdges(rng, up.length, down.length)) {
      const id = down[j]!.id;
      if (!up[i]!.next.includes(id)) up[i]!.next.push(id);
    }
  }
  const last = d.rows - 1;
  grid[last]![0]!.kind = 'boss';
  for (let r = 1; r < last; r++) {
    for (const n of grid[r]!) {
      n.kind = pickWeighted(rng, d.nodeWeights, k => k !== 'boss' && (d.minRow?.[k] ?? 0) <= r) ?? 'battle';
    }
  }
  // Đủ suối và di vật trên mọi đường (xem đầu file): còn đường thiếu loại kind thì đổi một ô hàng giữa có nhiều đường thiếu đi qua
  // nhất (ô hẹp, hàng ít ô được chọn trước, nên ít ô bị đổi), không đổi ô của loại kia nếu còn ô khác; hòa thì quay ngẫu nhiên.
  // Mỗi lần đổi giảm số đường thiếu kind, nên vòng lặp dừng; còn thiếu sau trần vòng (không xảy ra với rows từ 4) thì phủ cả một hàng.
  const mid = grid.slice(1, last).flat();
  for (const kind of ['spring', 'relic'] as const) {
    const other = kind === 'spring' ? 'relic' : 'spring';
    for (let iter = 0; iter < 32; iter++) {
      const { through, total } = lackingPaths(grid, kind);
      if (!total) break;
      const otherSafe = (n: MazeNode) => n.kind !== other || lackingPaths(grid.map(row => row.map(x => (x === n ? { ...x, kind } : x))), other).total === 0;
      let cand = mid.filter(n => through.get(n)! > 0 && otherSafe(n));
      if (!cand.length) cand = mid.filter(n => through.get(n)! > 0);
      if (!cand.length) break;
      const best = Math.max(...cand.map(n => through.get(n)!));
      rng.pick(cand.filter(n => through.get(n)! === best)).kind = kind;
    }
  }
  for (const kind of ['spring', 'relic'] as const) {
    if (last >= 3 && lackingPaths(grid, kind).total) for (const n of grid[kind === 'relic' ? 1 : last - 1]!) n.kind = kind;
  }
  const nodes = grid.flat();
  const out: MazeFloor = { floor, nodes };
  if (cache) {
    if (cache.size > 64) cache.clear();
    cache.set(key, out);
  }
  return out;
}

/** Ô theo id trong bản đồ của seed (undefined nếu không có). */
export function mazeNode(seed: number, nodeId: string, d: MazeData = mazeData): MazeNode | undefined {
  const p = parseMazeNodeId(nodeId);
  if (!p || p.floor < 0 || p.floor >= d.floors) return undefined;
  return mazeFloor(seed, p.floor, d).nodes.find(n => n.id === nodeId);
}

// Địch và lính đánh thuê

/** Cấp, sao của người có lực chiến power: nội suy dayRef của arena.json (lực chiến chưa nhân scale), kẹp hai đầu. */
export function mazeRef(power: number, a: ArenaData = arenaData): { level: number; star: number } {
  const refs = a.seats.dayRef;
  let lo = refs[0]!, hi = refs[refs.length - 1]!;
  if (power <= lo.power) hi = lo;
  else if (power >= hi.power) lo = hi;
  else for (let i = 1; i < refs.length; i++) if (refs[i]!.power >= power) { lo = refs[i - 1]!; hi = refs[i]!; break; }
  const t = hi.power === lo.power ? 0 : (power - lo.power) / (hi.power - lo.power);
  return { level: Math.max(1, Math.round(lo.level + (hi.level - lo.level) * t)), star: Math.max(1, Math.round(lo.star + (hi.star - lo.star) * t)) };
}

/** Lực chiến mục tiêu của đội địch ô loại kind ở tầng floor. */
export function mazeEnemyPower(kind: MazeNodeKind, floor: number, basePower: number, d: MazeData = mazeData): number {
  const k = kind === 'elite' ? d.power.elite : kind === 'boss' ? d.power.boss : d.power.battle;
  return basePower * (d.power.floor[Math.min(d.power.floor.length - 1, Math.max(0, floor))] ?? 1) * k;
}

/**
 * Đội địch của ô nodeId (battle, elite, boss) với lực chiến gốc basePower; ô không phải trận thì rỗng. Tất định theo seed và ô.
 * Boss: tướng đầu đội mang tên boss tầng (text bosses[tầng].name).
 */
export function mazeEnemy(seed: number, nodeId: string, basePower: number, d: MazeData = mazeData): UnitInput[] {
  const n = mazeNode(seed, nodeId, d);
  if (!n || (n.kind !== 'battle' && n.kind !== 'elite' && n.kind !== 'boss')) return [];
  const ref = mazeRef(basePower);
  const rng = new Rng(hashSeed('maze-enemy', seed, nodeId));
  const team = arenaBotTeam(rng, mazeEnemyPower(n.kind, n.floor, basePower, d), ref.level, ref.star);
  if (n.kind === 'boss' && team[0]) {
    const name = mazeBossText(n.floor, d)?.name;
    if (name) team[0] = { ...team[0], name };
  }
  return team;
}

/** Luật trận của ô nodeId: modifiers chung, luật boss tầng (ô boss), luật của các di vật đang có. */
export function mazeBattleModifiers(seed: number, nodeId: string, relics: readonly string[], d: MazeData = mazeData): Modifier[] {
  const n = mazeNode(seed, nodeId, d);
  const boss = n?.kind === 'boss' ? d.bossRules[n.floor] ?? [] : [];
  const season = d.season && n?.floor === mazeSeasonFloor(d) ? d.season.rules : [];
  return [...d.modifiers, ...season, ...boss, ...mazeRelicEffects(relics, [], d).modifiers];
}

/**
 * Lính đánh thuê heroId theo lực chiến gốc basePower: cấp, sao như bot Đấu trường (mazeRef, arenaBotStar), bonus máu, công, thủ
 * như nhau để lực chiến một mình bằng basePower / 5 x camp.power (không dưới bot.minBonus). cell 0, core đặt ô khi vào đội.
 */
export function mazeMercUnit(heroId: string, basePower: number, d: MazeData = mazeData): UnitInput {
  const h = heroes[heroId];
  if (!h) throw new Error(`Không có tướng ${heroId}`);
  const ref = mazeRef(basePower);
  const star = arenaBotStar(h.rarity, ref.star);
  const base: UnitInput = { heroId, level: ref.level, star, cell: 0, ...(star >= 5 && ref.level >= arenaData.bot.awakenLevel ? { awakened: true } : {}) };
  const withBonus = (b: number): UnitInput => ({ ...base, bonus: b ? (['hp', 'atk', 'def'] as StatKey[]).map(stat => ({ stat, value: b })) : [] });
  const target = (basePower / 5) * d.camp.power;
  const p0 = teamPower([base], content);
  const p1 = teamPower([withBonus(1)], content);
  const b = Math.max(arenaData.bot.minBonus, p1 > p0 ? (target - p0) / (p1 - p0) : 0);
  return withBonus(Math.round(b * 1e4) / 1e4);
}

/** Một lính đánh thuê được chào (trại lính, thương nhân). */
export interface MazeMerc { heroId: string; unit: UnitInput }

/** Tướng gacha bậc trong camp.rarities, không quái, không trong exclude; SSR với xác suất ssrChance; vai khác nhau nếu được. */
function pickMercs(rng: Rng, count: number, exclude: readonly string[], d: MazeData): string[] {
  const out: string[] = [];
  const roles = new Set<string>();
  for (let k = 0; k < count; k++) {
    const free = heroOrder.filter(id => {
      const h = heroes[id]!;
      return !h.monster && d.camp.rarities.includes(h.rarity) && !exclude.includes(id) && !out.includes(id);
    });
    if (!free.length) break;
    const want: Rarity = d.camp.rarities.includes('SSR') && rng.chance(d.camp.ssrChance) ? 'SSR' : (d.camp.rarities.find(r => r !== 'SSR') ?? 'SSR');
    let pool = free.filter(id => heroes[id]!.rarity === want);
    if (!pool.length) pool = free;
    const fresh = pool.filter(id => !roles.has(heroes[id]!.role));
    const id = rng.pick(fresh.length ? fresh : pool);
    out.push(id);
    roles.add(heroes[id]!.role);
  }
  return out;
}

/** Bộ campPicks lính đánh thuê của trại nodeId. exclude: tướng đã có trong đội và lính đã thuê. Tất định theo seed, ô, exclude. */
export function mazeCampOffer(seed: number, nodeId: string, basePower: number, exclude: readonly string[] = [], d: MazeData = mazeData): MazeMerc[] {
  const rng = new Rng(hashSeed('maze-camp', seed, nodeId));
  return pickMercs(rng, d.campPicks, exclude, d).map(heroId => ({ heroId, unit: mazeMercUnit(heroId, basePower, d) }));
}

// Di vật

/** Nguồn chọn di vật của ô (relic, elite, boss; thương nhân là 'merchant'). */
export function mazeRelicSourceOf(kind: MazeNodeKind): MazeRelicSource {
  return kind === 'elite' || kind === 'boss' || kind === 'merchant' ? kind : 'relic';
}

function drawRelics(rng: Rng, count: number, source: MazeRelicSource, owned: readonly string[], d: MazeData): string[] {
  const out: string[] = [];
  const w = d.relicRarity[source] ?? [1, 1, 1];
  for (let k = 0; k < count; k++) {
    const free = d.relics.filter(r => !owned.includes(r.id) && !out.includes(r.id));
    if (!free.length) break;
    const byR = (r: number) => free.filter(x => x.rarity === r);
    const rw: Partial<Record<'1' | '2' | '3', number>> = {};
    for (const r of [1, 2, 3] as const) if (byR(r).length) rw[`${r}`] = w[r - 1];
    const r = Number(pickWeighted(rng, rw) ?? free[0]!.rarity);
    const pool = byR(r).length ? byR(r) : free;
    out.push(rng.pick(pool).id);
  }
  return out;
}

/**
 * Bộ relicPicks di vật để chọn ở ô nodeId (ô relic, hay sau trận elite, boss), không trùng di vật đã có (owned). Độ hiếm quay theo
 * relicRarity của nguồn. Tất định theo seed, ô, owned. Ít hơn relicPicks khi hết di vật; đủ relicMax thì rỗng.
 */
export function mazeRelicOffer(seed: number, nodeId: string, owned: readonly string[] = [], d: MazeData = mazeData): string[] {
  if (owned.length >= d.relicMax) return [];
  const n = mazeNode(seed, nodeId, d);
  const rng = new Rng(hashSeed('maze-relic', seed, nodeId, owned.length));
  const out = drawRelics(rng, d.relicPicks, mazeRelicSourceOf(n?.kind ?? 'relic'), owned, d);
  // Tầng mùa: mỗi lượt chào có ít nhất một di vật mùa chưa cầm.
  if (d.season && n?.floor === mazeSeasonFloor(d) && out.length) {
    const own = d.season.relics.filter(r => !owned.includes(r.id));
    if (own.length && !own.some(r => out.includes(r.id))) out[out.length - 1] = rng.pick(own).id;
  }
  return out;
}

/** Hiệu ứng gộp của các di vật: bonus và nộ đầu trận theo tướng (heroIds), phần máu hồi sau trận thắng, luật trận thêm. */
export interface MazeRelicEffects {
  bonus: Record<string, Bonus[]>;
  rage: Record<string, number>;
  heal: number;
  modifiers: Modifier[];
}

/** Di vật def có áp cho tướng heroId không (role, faction). */
export function mazeRelicApplies(def: MazeRelicDef, heroId: string): boolean {
  const h = heroes[heroId];
  if (!h) return false;
  return (!def.role || h.role === def.role) && (!def.faction || h.faction === def.faction);
}

export function mazeRelicEffects(relics: readonly string[], heroIds: readonly string[], d: MazeData = mazeData): MazeRelicEffects {
  const defs = relics.map(id => d.relics.find(r => r.id === id)).filter((r): r is MazeRelicDef => !!r);
  const bonus: Record<string, Bonus[]> = {};
  const rage: Record<string, number> = {};
  for (const id of heroIds) {
    const sum = new Map<StatKey, number>();
    let rg = 0;
    for (const r of defs) {
      if (!mazeRelicApplies(r, id)) continue;
      for (const b of r.bonus ?? []) sum.set(b.stat, (sum.get(b.stat) ?? 0) + b.value);
      rg += r.rage ?? 0;
    }
    bonus[id] = [...sum].map(([stat, value]) => ({ stat, value: Math.round(value * 1e4) / 1e4 }));
    rage[id] = rg;
  }
  return {
    bonus, rage, heal: Math.round(defs.reduce((a, r) => a + (r.heal ?? 0), 0) * 1e4) / 1e4, modifiers: defs.flatMap(r => r.modifiers ?? [])
  };
}

// Thương nhân

/** Một món của thương nhân. id: 'heal', 'relic:<id di vật>', 'merc:<id tướng>'. price tính bằng currency. */
export interface MazeMerchantGood {
  id: string;
  kind: 'heal' | 'relic' | 'merc';
  price: number;
  /** heal: phần máu tối đa hồi cho cả đội (tướng còn đứng). */
  heal?: number;
  relic?: string;
  merc?: MazeMerc;
}

/**
 * Hàng của thương nhân ở ô nodeId: một món hồi máu, merchant.relics di vật (trọng số relicRarity.merchant, không trùng owned),
 * merchant.mercs lính đánh thuê (không trùng exclude). Tất định theo seed, ô, owned, exclude; mỗi món mua một lần (core giữ).
 */
export function mazeMerchantOffer(
  seed: number, nodeId: string, basePower: number, owned: readonly string[] = [], exclude: readonly string[] = [], d: MazeData = mazeData
): MazeMerchantGood[] {
  const m = d.merchant;
  const rng = new Rng(hashSeed('maze-merchant', seed, nodeId));
  const out: MazeMerchantGood[] = [{ id: 'heal', kind: 'heal', price: m.healPrice, heal: m.heal }];
  if (owned.length < d.relicMax) {
    for (const id of drawRelics(rng, Math.min(m.relics, d.relicMax - owned.length), 'merchant', owned, d)) {
      out.push({ id: `relic:${id}`, kind: 'relic', price: m.relicPrice[d.relics.find(r => r.id === id)!.rarity - 1]!, relic: id });
    }
  }
  for (const heroId of pickMercs(rng, m.mercs, exclude, d)) {
    out.push({ id: `merc:${heroId}`, kind: 'merc', price: m.mercPrice, merc: { heroId, unit: mazeMercUnit(heroId, basePower, d) } });
  }
  return out;
}

// Thưởng

const scaleReward = (r: Reward, k: number): Reward => r.map(x => ({ item: x.item, qty: Math.max(1, Math.round(x.qty * k)) }));

/** Thưởng của ô loại kind ở tầng floor: rewards[kind] nhân rewardFloorMult[tầng], làm tròn. */
export function mazeNodeReward(kind: MazeNodeKind, floor: number, d: MazeData = mazeData): Reward {
  const k = d.rewardFloorMult[Math.min(d.rewardFloorMult.length - 1, Math.max(0, floor))] ?? 1;
  if (kind === 'boss' && d.season && floor === mazeSeasonFloor(d)) return mazeSeasonData.seasonBoss.map(x => ({ ...x }));
  return scaleReward(d.rewards[kind] ?? [], k);
}

/** Thưởng một đường mẫu (sweep.path) của tầng floor. */
export function mazePathReward(floor: number, d: MazeData = mazeData): Reward {
  const sum = new Map<string, number>();
  for (const [kind, count] of Object.entries(d.sweep.path) as Array<[MazeNodeKind, number]>) {
    for (const x of mazeNodeReward(kind, floor, d)) sum.set(x.item, (sum.get(x.item) ?? 0) + x.qty * count);
  }
  return [...sum].map(([item, qty]) => ({ item, qty }));
}

/** Thưởng Quét Nhanh khi tuần trước đã qua cleared tầng: sweep.rate x thưởng đường mẫu từng tầng, gộp theo vật phẩm. */
export function mazeSweepReward(cleared: number, d: MazeData = mazeData): Reward {
  const sum = new Map<string, number>();
  for (let f = 0; f < Math.min(cleared, d.floors); f++) {
    for (const x of mazePathReward(f, d)) sum.set(x.item, (sum.get(x.item) ?? 0) + x.qty);
  }
  return [...sum].map(([item, qty]) => ({ item, qty: Math.round(qty * d.sweep.rate) }));
}

// Chữ

export interface MazeText {
  name: string;
  tagline: string;
  /** Tên tầng và một câu giới thiệu, theo tầng. */
  floors: Array<{ name: string; desc: string }>;
  kinds: Record<MazeNodeKind, { name: string; desc: string }>;
  rarity: Record<'1' | '2' | '3', string>;
  relics: Record<string, { name: string; desc: string }>;
  /** Boss từng tầng: tên (hiện trên tướng đầu đội boss), câu vào trận, tên luật. */
  bosses: Array<{ name: string; line: string; rule: string }>;
  /** Mẫu chữ hiệu ứng di vật: {who} {sign} {value} {stat}, {pct}, {value}. */
  effects: { bonus: string; heal: string; rage: string; all: string };
  merchant: string[];
  spring: string[];
  chest: string[];
  camp: string[];
  relicPick: string[];
  sweep: string[];
  win: string[];
  lose: string[];
  /** Chữ mùa và ô Sự Kiện Chữ theo id; results khớp thứ tự outcomes của dữ liệu. */
  seasons: Record<string, { name: string; desc: string; rule: string; boss: { name: string; line: string; rule: string } }>;
  events: Record<string, { name: string; desc: string; choices: { label: string; results: string[] }[] }>;
  eventFx: Record<'hpAll' | 'hpWeak' | 'hpStrong' | 'revive' | 'rage' | 'xu' | 'gold' | 'relic' | 'loseRelic' | 'foeRage' | 'odds', string>;
}

export const mazeText = mazeTextJson as unknown as MazeText;

/** Tên và câu giới thiệu tầng; tầng mùa lấy chữ của mùa. */
export function mazeFloorText(floor: number, d: MazeData = mazeData): { name: string; desc: string } | undefined {
  return d.season && floor === mazeSeasonFloor(d) ? mazeText.seasons[d.season.id] : mazeText.floors[floor];
}

export function mazeBossText(floor: number, d: MazeData = mazeData): { name: string; line: string; rule: string } | undefined {
  return d.season && floor === mazeSeasonFloor(d) ? mazeText.seasons[d.season.id]?.boss : mazeText.bosses[floor];
}

/** Tên và mô tả của di vật id; chưa có chữ thì lấy id. */
export function mazeRelicText(id: string): { name: string; desc: string } {
  return mazeText.relics[id] ?? { name: id, desc: '' };
}

const fill = (tpl: string, vars: Record<string, string | number>) => tpl.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all));

/** Các dòng hiệu ứng của di vật, số lấy từ dữ liệu (màn chọn di vật, túi di vật). */
export function mazeRelicEffectLines(id: string, d: MazeData = mazeData): string[] {
  const r = d.relics.find(x => x.id === id) ?? (d === mazeData ? mazeRelicById[id] : undefined);
  if (!r) return [];
  const t = mazeText.effects;
  const who = r.role ? ROLE_NAMES[r.role] ?? r.role : r.faction ? content.factions[r.faction]?.name ?? r.faction : t.all;
  const out: string[] = [];
  for (const b of r.bonus ?? []) {
    // Mọi chỉ số di vật đọc như phần trăm: hp, atk, def, spd nhân theo phần trăm; crit, dodge cộng thẳng tỷ lệ; rageGain là hệ số
    // hồi nộ (gốc khoảng 1) nên +0,1 là nhanh hơn khoảng 10%.
    out.push(fill(t.bonus, { who, sign: b.value < 0 ? '-' : '+', value: `${Math.round(Math.abs(b.value) * 100)}%`, stat: STAT_NAMES[b.stat] ?? b.stat }));
  }
  if (r.rage) out.push(fill(t.rage, { who, value: r.rage }));
  if (r.heal) out.push(fill(t.heal, { pct: Math.round(r.heal * 100) }));
  for (const m of r.modifiers ?? []) out.push(modifierText(m).desc);
  return out;
}

// Kiểm dữ liệu

const sumW = (w: Record<string, number | undefined>) => Object.values(w).reduce<number>((a, x) => a + (x ?? 0), 0);

export function validateMaze(d: MazeData, itemIds: ReadonlySet<string>, features: ReadonlySet<string>): string[] {
  const errs: string[] = [];
  if (!features.has(d.feature)) errs.push(`tính năng ${d.feature} không có trong unlocks.json`);
  if (!itemIds.has(d.currency)) errs.push(`tiền ${d.currency} không có`);
  if (!(d.floors >= 1 && d.rows >= 4 && d.width >= 1)) errs.push('floors, rows (từ 4), width không hợp lệ');
  if (d.power.floor.length !== d.floors) errs.push('power.floor phải có đúng floors phần tử');
  if (d.bossRules.length !== d.floors) errs.push('bossRules phải có đúng floors phần tử');
  if (d.rewardFloorMult.length !== d.floors) errs.push('rewardFloorMult phải có đúng floors phần tử');
  for (const k of Object.keys(d.rowSizes)) {
    const n = Number(k);
    if (!(Number.isInteger(n) && n >= 1 && n <= d.width)) errs.push(`rowSizes ${k} ngoài 1..width`);
  }
  if (!Object.entries(d.rowSizes).some(([k, w]) => Number(k) >= d.firstRowMin && w > 0)) errs.push('rowSizes không có số ô nào đạt firstRowMin');
  // Mọi loại ô có trọng số (hàng giữa) hoặc có luật riêng (battle hàng đầu, boss hàng cuối).
  for (const k of MAZE_NODE_KINDS) {
    if (k === 'boss' || k === 'battle' || (k === 'event' && !d.season)) continue;
    if (!((d.nodeWeights[k] ?? 0) > 0)) errs.push(`loại ô ${k} không có trọng số nodeWeights`);
  }
  if ((d.nodeWeights.boss ?? 0) > 0) errs.push('boss chỉ ở hàng cuối, không có trọng số');
  if (!(sumW(d.nodeWeights) > 0)) errs.push('nodeWeights rỗng');
  for (const [k, r] of Object.entries(d.minRow ?? {})) if (!(r! >= 1 && r! < d.rows - 1)) errs.push(`minRow ${k} ngoài hàng giữa`);
  for (const src of ['relic', 'elite', 'boss', 'merchant'] as const) {
    const w = d.relicRarity[src];
    if (!(w?.length === 3 && w.every(x => x >= 0) && w.some(x => x > 0))) errs.push(`relicRarity.${src} cần 3 trọng số không âm`);
  }
  if (!(d.relicPicks >= 1 && d.relicMax >= 1 && d.campPicks >= 1 && d.mercMax >= 0)) errs.push('relicPicks, relicMax, campPicks, mercMax không hợp lệ');
  if (!(d.springHeal > 0 && d.springHeal <= 1)) errs.push('springHeal ngoài (0, 1]');
  if (!(d.merchant.heal > 0 && d.merchant.heal <= 1)) errs.push('merchant.heal ngoài (0, 1]');
  if (d.merchant.relicPrice.length !== 3) errs.push('merchant.relicPrice cần 3 giá');
  // Thưởng có vật phẩm tồn tại, số dương.
  for (const [k, r] of Object.entries(d.rewards)) {
    if (!(MAZE_NODE_KINDS as readonly string[]).includes(k)) errs.push(`rewards.${k} không phải loại ô`);
    for (const x of r ?? []) {
      if (!itemIds.has(x.item)) errs.push(`rewards.${k}: vật phẩm ${x.item} không có`);
      if (!(x.qty > 0)) errs.push(`rewards.${k}: số lượng ${x.item} phải dương`);
    }
  }
  for (const k of ['battle', 'elite', 'boss'] as const) if (!d.rewards[k]?.length) errs.push(`thiếu thưởng ô ${k}`);
  if (!(d.sweep.rate > 0 && d.sweep.rate <= 1)) errs.push('sweep.rate ngoài (0, 1]');
  // Di vật: id duy nhất, đủ ba độ hiếm, có hiệu ứng, vai và phe có thật, có chữ.
  const seen = new Set<string>();
  for (const r of d.relics) {
    if (!/^[a-z][a-z0-9_]*$/.test(r.id)) errs.push(`di vật ${r.id}: id không hợp lệ`);
    if (seen.has(r.id)) errs.push(`di vật ${r.id} trùng`);
    seen.add(r.id);
    if (![1, 2, 3].includes(r.rarity)) errs.push(`di vật ${r.id}: rarity phải 1, 2, 3`);
    if (!(r.bonus?.length || r.modifiers?.length || r.heal || r.rage)) errs.push(`di vật ${r.id}: không có hiệu ứng`);
    if (r.role && !ROLE_NAMES[r.role]) errs.push(`di vật ${r.id}: vai ${r.role} không có`);
    if (r.faction && !content.factions[r.faction]) errs.push(`di vật ${r.id}: phe ${r.faction} không có`);
    if ((r.role || r.faction) && !(r.bonus?.length || r.rage)) errs.push(`di vật ${r.id}: có vai hay phe nhưng không có bonus, rage`);
    const tx = mazeText.relics[r.id];
    if (!tx?.name || !tx.desc) errs.push(`di vật ${r.id}: thiếu chữ (text/maze.vi.json)`);
  }
  for (const r of [1, 2, 3]) if (!d.relics.some(x => x.rarity === r)) errs.push(`không có di vật độ hiếm ${r}`);
  if (d.relics.length < d.relicMax) errs.push('ít di vật hơn relicMax');
  for (const id of Object.keys(mazeText.relics)) if (!mazeRelicById[id]) errs.push(`chữ di vật ${id} không có trong maze.json`);
  for (const k of MAZE_NODE_KINDS) if (!mazeText.kinds[k]?.name) errs.push(`loại ô ${k} thiếu tên (text/maze.vi.json)`);
  if (Array.from({ length: d.floors }, (_, f) => f).some(f => !mazeFloorText(f, d)?.name || !mazeBossText(f, d)?.name)) errs.push('text/maze.vi.json thiếu tên tầng hay boss');
  // Lính đánh thuê có ứng viên.
  if (!heroOrder.some(id => !heroes[id]!.monster && d.camp.rarities.includes(heroes[id]!.rarity))) errs.push('camp.rarities không có tướng nào');
  return errs;
}
