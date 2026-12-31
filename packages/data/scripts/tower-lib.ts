// Cân bằng Tháp Thiên Thư và Tháp Phe (tower.json, faction_towers.json) theo đội mẫu ngày N (scripts/campaign-lib.ts).
// Dùng chung cho test/tower.test.ts, scripts/tower.ts (in bảng) và scripts/tower-tune.ts (dò enemy.points).
// Đội mẫu theo luật (ruleLineup): người chơi có 12 tướng khởi điểm (economy.json starter) cùng cấp, sao theo bậc, trang bị như
// mẫu ngày N. Không luật thì đúng đội DEFAULT_LINEUP như chiến dịch; có luật thì bỏ tướng bị cấm, lấy người thay theo thứ tự
// ROSTER_ORDER, cắt còn maxHeroes, rồi xếp ô cho đủ hình trận pháp bắt buộc (thử mọi hình, mọi cách chọn người vào hình, giữ
// cách đứng hợp vai nhất). Đây là người chơi chưa quay được tướng nào, nên luật nào đội này giải được thì người thật giải được.
// Đội mẫu Tháp Phe (FACTION_TEAMS): 5 tướng của phe, 3 SSR và 2 SR như đội mặc định, cùng cấp, sao, trang bị mẫu ngày N.
import { hashSeed, isMelee, simulateBattle, teamPower } from '@nxt/sim';
import type { LineupRule, UnitInput } from '@nxt/sim';
import {
  content, DEFAULT_LINEUP, economy, factionTowerData, factionTowerFloor, heroes, MAIN_TOWER, towerData, towerFloor
} from '../src';
import type { FactionTowerData, TowerData, TowerFloorDef, TowerId } from '../src';
import { CHAPTER_REFS, DAY_SAMPLES, gearBonus } from './campaign-lib';
import type { DaySample } from './campaign-lib';

/** Tướng khởi điểm theo thứ tự ưu tiên khi thay người: đội mặc định trước, rồi SSR, rồi SR. */
export const ROSTER_ORDER: readonly string[] = [
  'tru_bat_gioi', 'lu_bo', 'gia_cat_luong', 'chu_du', 'luu_bi',
  'luc_nhi_mi_hau', 'thanh_giong', 'luc_ton', 'duong_tang', 'vo_tong', 'chu_cuoi', 'nguy_quan_tu'
];

/** Đội mẫu từng Tháp Phe: 3 SSR, 2 SR, có hàng trước và hàng sau. */
export const FACTION_TEAMS: Readonly<Record<string, readonly string[]>> = {
  tamquoc: ['truong_phi', 'lu_bo', 'gia_cat_luong', 'chu_du', 'luu_bi'],
  thanma: ['tru_bat_gioi', 'luc_nhi_mi_hau', 'nhi_lang_than', 'khuong_tu_nha', 'duong_tang'],
  luongson: ['lo_tri_tham', 'yen_thanh', 'ngo_dung', 'hoa_vinh', 'vo_tong'],
  giangho: ['bang_chu_an_xin', 'kiem_khach_huong_noi', 'lao_dien_nui_sau', 'cong_tu_si_tinh', 'nguy_quan_tu'],
  datviet: ['son_tinh', 'thanh_giong', 'thuy_tinh', 'lang_lieu', 'chu_cuoi']
};

/** Mốc mục tiêu tháp chính: đội mẫu ngày day leo tới khoảng tầng floor (đánh tuần tự, 3 lần thử mỗi tầng). */
export const MAIN_TARGETS: readonly { day: number; floor: number }[] = [
  { day: 3, floor: 10 }, { day: 7, floor: 30 }, { day: 14, floor: 60 }, { day: 30, floor: 120 }
];

/**
 * Mốc mục tiêu Tháp Phe: trung vị số tầng 5 đội mẫu phe leo được. Ngày 7 là ngày mở (ải 5-30): đội phe yếu nhất vẫn qua
 * được hai tầng đầu (tower-tune dò mốc tầng 1 theo điều này), trung vị vài tầng.
 */
export const FACTION_TARGETS: readonly { day: number; floor: number }[] = [
  { day: 7, floor: 5 }, { day: 14, floor: 20 }, { day: 30, floor: 50 }
];

export const sampleOfDay = (day: number): DaySample => [...DAY_SAMPLES, ...CHAPTER_REFS].find(s => s.day === day)!;

/** Một tướng ở ô cell theo cấp, sao theo bậc, thức tỉnh, trang bị của mẫu s (như sampleTeam của campaign-lib). */
export function sampleUnit(heroId: string, cell: number, s: DaySample): UnitInput {
  const rarity = heroes[heroId]!.rarity;
  const star = s.star[rarity];
  return {
    heroId, cell, level: s.level, ...(star ? { star } : {}), ...(s.awakened[rarity] ? { awakened: true } : {}),
    ...(s.gear ? { bonus: gearBonus(s.gear) } : {})
  };
}

/** Hàng nên đứng (0 trước, 1 giữa, 2 sau) theo vai. */
function rowPref(id: string): number {
  const def = heroes[id]!;
  if (def.role === 'tank' || def.role === 'warrior' || isMelee(def)) return 0;
  if (def.role === 'assassin' || def.role === 'control') return 1;
  return 2;
}

const ROW_CELLS = [[1, 0, 2], [4, 3, 5], [7, 6, 8]];

/** Xếp ids vào các ô còn trống theo hàng ưa thích (hàng đầy thì sang hàng kế). Trả ô theo thứ tự ids và điểm lệch hàng. */
function placeByRole(ids: readonly string[], used: Set<number>): { cells: number[]; cost: number } {
  const cells: number[] = [];
  let cost = 0;
  for (const id of ids) {
    const want = rowPref(id);
    const order = [want, want === 0 ? 1 : want - 1, want === 2 ? 0 : want === 0 ? 2 : 2].filter((r, i, a) => a.indexOf(r) === i);
    const c = order.flatMap(r => ROW_CELLS[r]!).find(x => !used.has(x))!;
    used.add(c);
    cells.push(c);
    cost += Math.abs(Math.floor(c / 3) - want);
  }
  return { cells, cost };
}

const subsets = <T>(list: readonly T[], k: number): T[][] => {
  if (k === 0) return [[]];
  if (list.length < k) return [];
  const [h, ...t] = list;
  return [...subsets(t, k - 1).map(s => [h!, ...s]), ...subsets(t, k)];
};

/** Ô cho đội ids: không có trận pháp bắt buộc thì theo vai; có thì phủ kín một hình của trận pháp, lệch hàng ít nhất. */
export function placeLineup(ids: readonly string[], formation?: string): Map<string, number> {
  if (!formation) {
    const def = new Map(DEFAULT_LINEUP.map(u => [u.heroId, u.cell]));
    if (ids.every(id => def.has(id))) return new Map(ids.map(id => [id, def.get(id)!]));
    const p = placeByRole(ids, new Set());
    return new Map(ids.map((id, i) => [id, p.cells[i]!]));
  }
  const shapes = content.formations.find(f => f.id === formation)?.shapes ?? [];
  let best: { map: Map<string, number>; cost: number } | null = null;
  for (const shape of shapes) {
    if (shape.length > ids.length) continue;
    const cells = [...shape].sort((a, b) => a - b);
    for (const inShape of subsets(ids, shape.length)) {
      const sorted = [...inShape].sort((a, b) => rowPref(a) - rowPref(b));
      const map = new Map<string, number>();
      let cost = 0;
      sorted.forEach((id, i) => {
        map.set(id, cells[i]!);
        cost += Math.abs(Math.floor(cells[i]! / 3) - rowPref(id));
      });
      const rest = ids.filter(id => !map.has(id));
      const p = placeByRole(rest, new Set(cells));
      rest.forEach((id, i) => map.set(id, p.cells[i]!));
      cost += p.cost;
      if (!best || cost < best.cost) best = { map, cost };
    }
  }
  return best?.map ?? placeLineup(ids);
}

/** Tướng của roster được phép theo các luật cấm (banRole, banFaction, onlyFaction), giữ thứ tự. */
export function allowedHeroes(roster: readonly string[], rules: readonly LineupRule[]): string[] {
  return roster.filter(id => rules.every(r => {
    const d = heroes[id]!;
    if (r.kind === 'banRole') return d.role !== r.role;
    if (r.kind === 'banFaction') return d.faction !== r.faction;
    if (r.kind === 'onlyFaction') return d.faction === r.faction;
    return true;
  }));
}

/** Đội mẫu ngày s theo luật rules (quy ước ở đầu file). roster mặc định là ROSTER_ORDER. */
export function ruleLineup(rules: readonly LineupRule[], s: DaySample, roster: readonly string[] = ROSTER_ORDER): UnitInput[] {
  const max = Math.min(5, ...rules.flatMap(r => (r.kind === 'maxHeroes' ? [r.n] : [])));
  const ids = allowedHeroes(roster, rules).slice(0, max);
  const formation = rules.find(r => r.kind === 'requireFormation');
  const cells = placeLineup(ids, formation?.kind === 'requireFormation' ? formation.id : undefined);
  return ids.map(id => sampleUnit(id, cells.get(id)!, s));
}

/** Đội mẫu Tháp Phe faction ở ngày s. */
export function factionLineup(faction: string, s: DaySample): UnitInput[] {
  return ruleLineup([], s, FACTION_TEAMS[faction]!);
}

/** Tầng floor của tháp tower với dữ liệu thử (để dò số không cần ghi file). */
export function floorOf(tower: TowerId, floor: number, d: { main?: TowerData; faction?: FactionTowerData } = {}): TowerFloorDef | null {
  return tower === MAIN_TOWER ? towerFloor(floor, d.main ?? towerData) : factionTowerFloor(tower, floor, d.faction ?? factionTowerData);
}

/** Đội mẫu ngày s cho tầng def (tháp chính theo luật, Tháp Phe đội phe). */
export function teamFor(def: TowerFloorDef, s: DaySample): UnitInput[] {
  return def.tower === MAIN_TOWER ? ruleLineup(def.rules, s) : factionLineup(def.tower, s);
}

/** Một trận ở tầng def với hạt giống thứ i; true khi thắng. */
export function fight(team: UnitInput[], def: TowerFloorDef, i: number): boolean {
  const log = simulateBattle({ seed: hashSeed('thap_mau', def.tower, def.floor, i), maxTime: def.maxTime, left: { units: team }, right: def.team }, content);
  return log.winner === 0;
}

export function floorWinRate(def: TowerFloorDef, s: DaySample, seeds: number): number {
  const team = teamFor(def, s);
  let w = 0;
  for (let i = 0; i < seeds; i++) if (fight(team, def, i)) w++;
  return w / seeds;
}

/**
 * Tầng cao nhất đội mẫu ngày s leo được trong một lượt: đánh lần lượt từ tầng 1, mỗi tầng tối đa tries trận (đổi hạt giống),
 * dừng ở tầng đầu tiên thua cả tries trận (như progressStage của chiến dịch). limit chặn số tầng thử; salt đổi bộ hạt giống.
 */
export function climbOnce(tower: TowerId, s: DaySample, limit: number, salt: number, d: { main?: TowerData; faction?: FactionTowerData } = {}, tries = 3): number {
  for (let f = 1; f <= limit; f++) {
    const def = floorOf(tower, f, d);
    if (!def) return f - 1;
    const team = teamFor(def, s);
    let won = false;
    for (let i = 0; i < tries && !won; i++) won = fight(team, def, salt * tries + i);
    if (!won) return f - 1;
  }
  return limit;
}

/** Số lượt leo lấy trung vị: sim gần như tất định nên một lượt dừng hay không ở một tầng khó lẻ tùy vào đúng 3 hạt giống. */
export const CLIMB_RUNS = 3;

/** Tầng leo được: trung vị CLIMB_RUNS lượt climbOnce với bộ hạt giống khác nhau. */
export function climb(tower: TowerId, s: DaySample, limit: number, d: { main?: TowerData; faction?: FactionTowerData } = {}): number {
  const runs = Array.from({ length: CLIMB_RUNS }, (_, k) => climbOnce(tower, s, limit, k, d)).sort((a, b) => a - b);
  return runs[Math.floor(runs.length / 2)]!;
}

/** Lực chiến đội mẫu ngày s ở tầng def (đội theo luật của tầng). */
export const samplePower = (def: TowerFloorDef, s: DaySample) => teamPower(teamFor(def, s), content);


/**
 * Bộ 12 tướng tham chiếu cho luật tháp (bộ khởi điểm cũ trước luồng người mới): người chơi ngày 30 có ít nhất ngần
 * này tướng, nên mọi luật tháp phải giải được bằng bộ này. Save mới giờ chỉ có hai tướng (economy.starter.heroes).
 */
export const REFERENCE_HEROES: readonly string[] = [
  'gia_cat_luong', 'luc_ton', 'lu_bo', 'luu_bi', 'chu_du', 'duong_tang',
  'tru_bat_gioi', 'luc_nhi_mi_hau', 'vo_tong', 'nguy_quan_tu', 'chu_cuoi', 'thanh_giong'
];
export const starterHeroes = (): readonly string[] => REFERENCE_HEROES;

export interface ClimbRow { day: number; main: number; mainTarget?: number; factions: Record<string, number>; factionTarget?: number }

/** Bảng "đội mẫu ngày N leo tới đâu" cho các ngày days. Tháp Phe chỉ tính từ ngày mở (ngày 7). */
export function climbTable(days: readonly number[], limit = 250): ClimbRow[] {
  return days.map(day => {
    const s = sampleOfDay(day);
    const factions: Record<string, number> = {};
    if (day >= 7) for (const t of factionTowerData.towers) factions[t.faction] = climb(t.faction, s, factionTowerData.floors);
    return {
      day, main: climb(MAIN_TOWER, s, limit), mainTarget: MAIN_TARGETS.find(t => t.day === day)?.floor, factions,
      factionTarget: FACTION_TARGETS.find(t => t.day === day)?.floor
    };
  });
}

/** Tổng một vật phẩm nhận được khi qua từ tầng a + 1 tới tầng b của tháp. */
export function rewardBetween(tower: TowerId, a: number, b: number, item: string): number {
  let n = 0;
  for (let f = a + 1; f <= b; f++) n += floorOf(tower, f)?.reward.find(r => r.item === item)?.qty ?? 0;
  return n;
}
