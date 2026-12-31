import type { Bonus, BondDef, Content, FormationDef, Growth, HeroDef, PassiveEffect, ProgressionDef, Stats, SynergyTier, TranscendSkillDef, UnitInput } from './types';
import { PERCENT_STATS } from './types';

export const GRID_CELLS = 9;
export const MAX_ON_FIELD = 5;
export const rowOf = (cell: number) => Math.floor(cell / 3);
export const colOf = (cell: number) => cell % 3;

/** Trận pháp đang bật: đội phủ kín ít nhất một hình của trận pháp. */
export function activeFormations(cells: readonly number[], defs: readonly FormationDef[]): FormationDef[] {
  const occupied = new Set(cells);
  return defs.filter(f => f.shapes.some(shape => shape.every(c => occupied.has(c))));
}

/** Duyên đang bật: đủ mọi thành viên trên sân. */
export function activeBonds(heroIds: readonly string[], defs: readonly BondDef[]): BondDef[] {
  const present = new Set(heroIds);
  return defs.filter(b => b.heroes.every(h => present.has(h)));
}

/**
 * Tướng có dùng chiêu Siêu Việt (chiêu thứ 4) ở bậc Siêu Việt transcend không: SSR từ bậc progression.transcendSkill.unlock,
 * UR (Chiêu Thiên Mệnh) từ 1 sao. Tướng không có trường transcend trong dữ liệu thì không.
 */
export function hasTcSkill(def: HeroDef, transcend: number, prog: ProgressionDef, ascended = false): boolean {
  const ts = prog.transcendSkill;
  return !!def.transcend && !!ts && (def.rarity === 'UR' || ascended || transcend >= ts.unlock);
}

/**
 * Giây hồi giữa hai lần tung chiêu Siêu Việt: chiêu ghi cooldown thì lấy, không thì progression.transcendSkill.cooldown.
 * UR giảm urCut giây mỗi bậc Siêu Việt, không xuống dưới 1 giây.
 */
export function tcCooldownOf(def: HeroDef, tc: TranscendSkillDef, transcend: number, ts: ProgressionDef['transcendSkill'], ascended = false, override?: number): number {
  const base = override ?? tc.cooldown ?? ts?.cooldown ?? 0;
  if ((def.rarity !== 'UR' && !ascended) || base <= 0) return base;
  const cut = (ts?.urCut ?? 0) * Math.max(0, Math.floor(transcend));
  return Math.max(1, base - cut);
}

/**
 * Chỉ số theo cấp, sao, bậc, Siêu Việt, thức tỉnh, chưa cộng trận pháp, duyên, nội tại:
 * stat = base × bậc × (1 + levelStatRate × (lv - 1)) × sao. Chí mạng, Né chỉ cộng theo sao. Boss nhân thêm Máu 3, Công 1,25.
 */
export function heroStats(def: HeroDef, g: Growth, prog: ProgressionDef): Stats {
  const star = g.star ?? prog.starStart[def.rarity];
  // Sao hay Siêu Việt vượt bảng thì giữ hệ số cuối, không rơi về 1 làm tướng yếu đi.
  const starMult = prog.starMult[Math.min(star, prog.starMult.length - 1)] ?? 1;
  const transcendMult = prog.transcendMult[Math.min(g.transcend ?? 0, prog.transcendMult.length - 1)] ?? 1;
  const m = prog.rarityMult[def.rarity]
    * (1 + prog.levelStatRate * (g.level - 1))
    * starMult
    * transcendMult
    * (g.awakened ? 1 + prog.awakenStatRate : 1);
  return {
    hp: Math.round(def.base.hp * m * (g.boss ? 3 : 1)),
    atk: Math.round(def.base.atk * m * (g.boss ? 1.25 : 1)),
    def: Math.round(def.base.def * m),
    spd: def.base.spd + (g.level - 1) * 0.5,
    crit: def.base.crit + prog.critPerStar * (star - 1),
    dodge: def.base.dodge + prog.dodgePerStar * (star - 1),
    rageGain: def.base.rageGain
  };
}

export function applyBonuses(s: Stats, bonuses: readonly Bonus[]): Stats {
  const out = { ...s };
  const pct: Partial<Record<keyof Stats, number>> = {};
  for (const b of bonuses) {
    if (PERCENT_STATS.has(b.stat)) pct[b.stat] = (pct[b.stat] ?? 0) + b.value;
    else out[b.stat] += b.value;
  }
  for (const k of Object.keys(pct) as Array<keyof Stats>) {
    out[k] = k === 'spd' ? out[k] * (1 + pct[k]!) : Math.round(out[k] * (1 + pct[k]!));
  }
  return out;
}

/** Bonus cấp đội từ trận pháp và duyên, cùng danh sách id để hiển thị. */
export function teamBonuses(units: readonly UnitInput[], content: Content) {
  const formations = activeFormations(units.map(u => u.cell), content.formations);
  const bonds = activeBonds(units.map(u => u.heroId), content.bonds);
  const bonuses: Bonus[] = [...formations.flatMap(f => f.bonus), ...bonds.flatMap(b => b.bonus)];
  return { formations, bonds, bonuses };
}

/** Một thưởng phe đang bật: faction là id phe hoặc 'mixed' (Liên Quân), n là mốc đạt được, count số tướng đếm được. */
export interface ActiveSynergy {
  faction: string;
  n: number;
  count: number;
  bonus: Bonus[];
  /** heroId được cộng (tướng phe đó, hoặc cả đội với Liên Quân). */
  heroes: string[];
}

/** Mốc cao nhất có n <= count, không có thì undefined. */
function topTier(tiers: readonly SynergyTier[], count: number): SynergyTier | undefined {
  let best: SynergyTier | undefined;
  for (const t of tiers) if (t.n <= count && (!best || t.n > best.n)) best = t;
  return best;
}

/**
 * Thưởng phe đang bật của một đội. Chỉ đếm tướng có phe trong content.factions, không phải quái
 * (HeroDef.monster: Lính Quảng Cáo, boss ải không có thưởng phe; Cổng, Linh Thú cũng không tính). Phe nào đủ mốc thì tướng phe đó nhận bonus mốc cao nhất; không phe nào đủ mốc thấp nhất thì cả đội nhận
 * mốc Liên Quân theo số phe khác nhau. Thứ tự theo thứ tự khóa của content.factions nên tất định.
 */
export function activeSynergies(units: readonly UnitInput[], content: Content): ActiveSynergy[] {
  const syn = content.synergy;
  if (!syn) return [];
  const byFaction = new Map<string, string[]>();
  for (const u of units) {
    const def = content.heroes[u.heroId];
    const f = def?.faction;
    if (!def || def.monster || !f || !content.factions[f]) continue;
    const list = byFaction.get(f) ?? [];
    list.push(u.heroId);
    byFaction.set(f, list);
  }
  const out: ActiveSynergy[] = [];
  for (const f of Object.keys(content.factions)) {
    const ids = byFaction.get(f);
    const def = syn.factions[f];
    if (!ids || !def) continue;
    const tier = topTier(def.tiers, ids.length);
    if (tier) out.push({ faction: f, n: tier.n, count: ids.length, bonus: tier.bonus, heroes: ids });
  }
  if (!out.length) {
    const tier = topTier(syn.mixed.tiers, byFaction.size);
    if (tier) out.push({ faction: 'mixed', n: tier.n, count: byFaction.size, bonus: tier.bonus, heroes: [...byFaction.values()].flat() });
  }
  return out;
}

/** Bonus thưởng phe của một tướng trong đội team. */
export function synergyBonuses(self: UnitInput, team: readonly UnitInput[], content: Content): Bonus[] {
  if (!content.synergy) return [];
  return activeSynergies(team, content).filter(s => s.heroes.includes(self.heroId)).flatMap(s => s.bonus);
}

/**
 * Nội tại đang bật của tướng theo tiến trình: passive.effect cộng extra, thêm awakened.effect khi đã thức tỉnh.
 * Tướng R dưới 2 sao chưa mở nội tại.
 */
export function activePassives(def: HeroDef, g: Growth, prog: ProgressionDef): PassiveEffect[] {
  const star = g.star ?? prog.starStart[def.rarity];
  if (def.rarity === 'R' && star < 2) return [];
  const out = [def.passive.effect, ...(def.passive.extra ?? [])];
  if (g.awakened && def.passive.awakened) out.push(def.passive.awakened.effect);
  return out;
}

/**
 * Nội tại đọc chỉ số tĩnh của một tướng: nội tại của tướng (activePassives) nối nội tại ngoài UnitInput.passives (bộ trang bị 4
 * món, Thiên Phú, Bảo Vật, Binh Khí). Nhóm kit: trước đây chỉ số tĩnh (selfStat, allyStat, rowBonus..) trong
 * UnitInput.passives bị bỏ qua; nay đọc như nội tại của tướng. Thứ tự giữ cố định nên tất định.
 */
function staticPassives(def: HeroDef, u: UnitInput, content: Content): PassiveEffect[] {
  const own = activePassives(def, u, content.progression);
  return u.passives?.length ? [...own, ...u.passives] : own;
}

/**
 * Bonus tĩnh từ nội tại của chính tướng và của đồng đội (kể cả nội tại ngoài trong UnitInput.passives). (kit-21): rowBonus theo hàng xuất phát của mình; withAlly khi
 * đội có tướng heroId (team: cả đội kể cả mình); factionAllyStat cho đồng đội cùng phe chỉ định (không tính người mang).
 */
export function passiveBonuses(self: UnitInput, team: readonly UnitInput[], content: Content): Bonus[] {
  const out: Bonus[] = [];
  const def = content.heroes[self.heroId]!;
  const has = (id: string) => team.some(u => u.heroId === id);
  for (const e of staticPassives(def, self, content)) {
    if (e.kind === 'selfStat') out.push({ stat: e.stat, value: e.value });
    if (e.kind === 'statPerOtherFaction') {
      const others = new Set(team.map(u => content.heroes[u.heroId]!.faction).filter(f => f !== def.faction));
      out.push({ stat: e.stat, value: Math.min(e.max, others.size) * e.value });
    }
    // Mùa 2: minAllies là số đồng đội khác tối thiểu cùng hàng xuất phát.
    if (e.kind === 'rowBonus') for (const r of e.rows) {
      if (r.row !== rowOf(self.cell)) continue;
      if (r.minAllies && team.filter(u => u.cell !== self.cell && rowOf(u.cell) === r.row).length < r.minAllies) continue;
      out.push(...r.bonus);
    }
    if (e.kind === 'withAlly' && has(e.heroId) && e.heroId !== def.id) out.push(...e.bonus);
  }
  for (const ally of team) {
    if (ally === self) continue;
    const ad = content.heroes[ally.heroId]!;
    for (const ae of staticPassives(ad, ally, content)) {
      if (ae.kind === 'allyStat') {
        if (ae.sameRow && rowOf(ally.cell) !== rowOf(self.cell)) continue;
        if (ae.tag && !def.tags?.includes(ae.tag)) continue;
        out.push({ stat: ae.stat, value: ae.value });
      }
      if (ae.kind === 'withAlly' && ae.team && has(ae.heroId) && ae.heroId !== ad.id) out.push(...ae.bonus);
      if (ae.kind === 'factionAllyStat' && def.faction === (ae.faction ?? ad.faction)) out.push(...ae.bonus);
    }
  }
  return out;
}

/**
 * Chỉ số cuối cùng khi vào trận của một tướng. synergy: đội có thưởng phe (TeamInput.synergy); không ghi là không, như
 * lực chiến hiện ở các màn (thưởng phe không tính vào lực chiến, giống Hợp Kích).
 */
export function unitStats(u: UnitInput, team: readonly UnitInput[], content: Content, synergy = false): Stats {
  const def = content.heroes[u.heroId];
  if (!def) throw new Error(`Không có tướng ${u.heroId}`);
  const tb = teamBonuses(team, content).bonuses;
  return applyBonuses(heroStats(def, u, content.progression), [...tb, ...(synergy ? synergyBonuses(u, team, content) : []), ...passiveBonuses(u, team, content), ...(u.bonus ?? [])]);
}

/** Lực chiến: con số để người chơi so sánh, không dùng trong mô phỏng. */
export function powerOf(s: Stats): number {
  return Math.round(s.hp * 0.25 + s.atk * 2.2 + s.def * 1.6 + s.spd * 3 + (s.crit + s.dodge) * 900);
}

/**
 * Chỉ số để tính lực chiến: như unitStats, cộng thêm UnitInput.powerBonus (quy đổi nội tại bộ 4 món, sim bỏ qua trong trận) vào
 * cuối danh sách bonus. Không có powerBonus thì đúng bằng unitStats.
 */
export function powerStats(u: UnitInput, team: readonly UnitInput[], content: Content, synergy = false): Stats {
  if (!u.powerBonus?.length) return unitStats(u, team, content, synergy);
  const v: UnitInput = { ...u, bonus: [...(u.bonus ?? []), ...u.powerBonus] };
  return unitStats(v, team.map(x => (x === u ? v : x)), content, synergy);
}

/** Lực chiến đội; synergy true thì tính cả thưởng phe (Tự xếp chấm điểm tổ hợp dùng). */
export function teamPower(team: readonly UnitInput[], content: Content, synergy = false): number {
  return team.reduce((sum, u) => sum + powerOf(powerStats(u, team, content, synergy)), 0);
}

/** Kiểm tra đội hình hợp lệ: ô 0..8 không trùng, tối đa 5 tướng, tướng không trùng. */
export function validateLineup(team: readonly UnitInput[], content: Content): string[] {
  const errs: string[] = [];
  if (team.length === 0) errs.push('Đội hình trống');
  if (team.length > MAX_ON_FIELD) errs.push(`Tối đa ${MAX_ON_FIELD} tướng`);
  const cells = new Set<number>();
  const heroes = new Set<string>();
  for (const u of team) {
    if (!Number.isInteger(u.cell) || u.cell < 0 || u.cell >= GRID_CELLS) errs.push(`Ô ${u.cell} không hợp lệ`);
    if (cells.has(u.cell)) errs.push(`Ô ${u.cell} bị trùng`);
    if (heroes.has(u.heroId)) errs.push(`Tướng ${u.heroId} bị trùng`);
    if (!content.heroes[u.heroId]) errs.push(`Không có tướng ${u.heroId}`);
    if (!Number.isInteger(u.level) || u.level < 1) errs.push(`Cấp ${u.level} không hợp lệ`);
    cells.add(u.cell);
    heroes.add(u.heroId);
  }
  return errs;
}
