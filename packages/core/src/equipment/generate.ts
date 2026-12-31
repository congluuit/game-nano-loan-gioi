// Sinh món trang bị và tính chỉ số trang bị. Hàm thuần, ngẫu nhiên chỉ qua ctx.rng, số liệu ở ctx.content.equipment.
// Quy ước chỉ số và công thức: đầu file packages/data/src/equipment.ts.
//   - rollEquip: phẩm theo drops.rarityWeights[source], bộ đều trong bộ không phải sự kiện, ô đều, dòng phụ theo phẩm
//     (stat khác nhau và khác stat chính, giá trị đều trong khoảng × subGrowth^(bậc - 1), làm tròn 4 chữ số).
//   - equipBonuses: chính đã cường hóa cộng phụ. heroGear: món của tướng cộng bộ 2 món (bonus) và bộ 4 món (bonus, passives).
//   - gearScore: điểm một món, quy mọi Bonus về chênh lệch powerOf trên tướng mẫu. setScore, loadoutScore: cộng hiệu ứng
//     bộ (bộ 4 món quy đổi qua four.scoreAs). bestLoadout: bộ đồ điểm cao nhất cho Mặc tốt nhất (không phá bộ khi bộ đáng giá hơn).
import { applyBonuses, heroStats, powerOf } from '@nxt/sim';
import type { Bonus, PassiveEffect, StatKey, Stats } from '@nxt/sim';
import { content as defaultSimContent, EQUIP_RARITIES, EQUIP_SLOTS, equipDefId, heroOrder as defaultHeroOrder } from '@nxt/data';
import type { EquipData, EquipRarity, EquipSlot, EquipSource } from '@nxt/data';
import type { Ctx, GameContent } from '../ctx';
import type { EquipState, PlayerState } from '../state';

export interface RollOpts {
  /** Bậc 1 đến số bậc trong tiers.json. */
  tier: number;
  /** Bảng trọng số phẩm (drops.rarityWeights) khi không ghi rarity. */
  source: EquipSource;
  rarity?: EquipRarity;
  /** Không ghi thì chọn đều trong các bộ không có cờ event. */
  set?: string;
  /** Không ghi thì chọn đều trong 4 ô. */
  slot?: EquipSlot;
}

/** Trang bị của một tướng đổ vào sim: bonus vào UnitInput.bonus, passives vào UnitInput.passives; sets để UI hiện bộ đang bật. */
export interface HeroGear {
  bonus: Bonus[];
  passives: PassiveEffect[];
  /** Mỗi bộ có món đang mặc: số món, theo thứ tự sets trong dữ liệu. */
  sets: { id: string; count: number }[];
}

export const EMPTY_GEAR: HeroGear = { bonus: [], passives: [], sets: [] };

const round4 = (x: number) => Math.round(x * 10000) / 10000;

/** Thứ tự cố định để chọn stat dòng phụ (không phụ thuộc thứ tự khóa trong JSON). */
const SUB_STATS: readonly StatKey[] = ['hp', 'atk', 'def', 'spd', 'crit', 'dodge', 'rageGain'];

/** Ô của món (từ mẫu def). */
export function slotOf(eq: Pick<EquipState, 'def'>, data: EquipData): EquipSlot {
  const d = data.defs[eq.def];
  if (!d) throw new Error(`Không có mẫu trang bị ${eq.def}`);
  return d.slot;
}

/** Chỉ số chính ở +0 của ô, bậc, phẩm: main[stat] × mainGrowth^(bậc - 1) × mainMult, làm tròn 4 chữ số. */
export function mainValue(slot: EquipSlot, tier: number, rarity: EquipRarity, data: EquipData): number {
  const stat = data.slots.find(s => s.id === slot)!.main;
  const r = data.rarities.find(x => x.id === rarity)!;
  return round4((data.main[stat] ?? 0) * Math.pow(data.mainGrowth, tier - 1) * r.mainMult);
}

/** Chỉ số chính đã tính cường hóa: main.value × (1 + enhance.rate × plus), làm tròn 4 chữ số. */
export function mainBonus(eq: Pick<EquipState, 'main' | 'plus'>, data: EquipData): Bonus {
  return { stat: eq.main.stat, value: round4(eq.main.value * (1 + data.enhance.rate * eq.plus)) };
}

/** Quay phẩm theo trọng số của nguồn: một lần rng.next(), duyệt phẩm từ thấp tới cao. */
function rollRarity(source: EquipSource, data: EquipData, rng: Ctx['rng']): EquipRarity {
  const w = data.drops.rarityWeights[source];
  if (!w) throw new Error(`Không có bảng trọng số phẩm cho nguồn ${source}`);
  const total = EQUIP_RARITIES.reduce((a, r) => a + Math.max(0, w[r] ?? 0), 0);
  if (!(total > 0)) throw new Error(`Tổng trọng số phẩm của nguồn ${source} phải dương`);
  let x = rng.next() * total;
  let last: EquipRarity = EQUIP_RARITIES[0]!;
  for (const r of EQUIP_RARITIES) {
    const wr = Math.max(0, w[r] ?? 0);
    if (wr <= 0) continue;
    last = r;
    if (x < wr) return r;
    x -= wr;
  }
  return last;
}

/**
 * Sinh một món mới (owner null, plus 0). Thứ tự gọi rng cố định (đổi thứ tự là đổi kết quả của mọi seed):
 *   1. phẩm: một lần rng.next() nếu không ghi opts.rarity;
 *   2. bộ: rng.pick trong các bộ không có event, theo thứ tự dữ liệu, nếu không ghi opts.set;
 *   3. ô: rng.pick trong EQUIP_SLOTS nếu không ghi opts.slot;
 *   4. mỗi dòng phụ lần lượt: rng.pick stat trong SUB_STATS còn lại (bỏ stat chính và stat đã ra), rồi rng.range giá trị.
 */
export function rollEquip(opts: RollOpts, ctx: Pick<Ctx, 'rng' | 'content'>): EquipState {
  const data = ctx.content.equipment;
  const { tier } = opts;
  if (!Number.isInteger(tier) || tier < 1 || tier > data.tiers.length) {
    throw new Error(`Bậc trang bị ${tier} ngoài khoảng 1 đến ${data.tiers.length}`);
  }
  const rarity = opts.rarity ?? rollRarity(opts.source, data, ctx.rng);
  const rDef = data.rarities.find(x => x.id === rarity);
  if (!rDef) throw new Error(`Không có phẩm trang bị ${rarity}`);
  const set = opts.set ?? ctx.rng.pick(data.sets.filter(s => !s.event)).id;
  const slot = opts.slot ?? ctx.rng.pick(EQUIP_SLOTS);
  const stat = data.slots.find(s => s.id === slot)!.main;

  const growth = Math.pow(data.subGrowth, tier - 1);
  const pool = SUB_STATS.filter(k => k !== stat && data.subs[k]);
  const subs: Bonus[] = [];
  for (let i = 0; i < rDef.subs && pool.length > 0; i++) {
    const k = pool.splice(ctx.rng.int(pool.length), 1)[0]!;
    const [min, max] = data.subs[k];
    subs.push({ stat: k, value: round4(ctx.rng.range(min, max) * growth) });
  }

  return {
    def: equipDefId(set, slot), tier, rarity, set,
    main: { stat, value: mainValue(slot, tier, rarity, data) }, subs, plus: 0, owner: null
  };
}

/** Mọi Bonus của một món: chính đã cường hóa, rồi các dòng phụ. */
export function equipBonuses(eq: EquipState, data: EquipData): Bonus[] {
  return [mainBonus(eq, data), ...eq.subs];
}

/**
 * Trang bị đang mặc của tướng (HeroState.equip ô 0 đến 3), cộng hiệu ứng bộ. Bỏ id không có trong state.equipment
 * hoặc có owner khác tướng này. Bonus theo thứ tự: các món theo ô, rồi bộ theo thứ tự dữ liệu (2 món, rồi 4 món).
 */
export function heroGear(state: PlayerState, heroId: string, content: GameContent): HeroGear {
  const hero = state.heroes[heroId];
  if (!hero) return EMPTY_GEAR;
  const data = content.equipment;
  const pieces: EquipState[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < EQUIP_SLOTS.length; i++) {
    const id = hero.equip?.[i];
    if (!id || seen.has(id)) continue;
    const eq = state.equipment?.[id];
    if (!eq || eq.owner !== heroId) continue;
    seen.add(id);
    pieces.push(eq);
  }
  if (pieces.length === 0) return EMPTY_GEAR;

  const bonus: Bonus[] = pieces.flatMap(eq => equipBonuses(eq, data));
  const passives: PassiveEffect[] = [];
  const counts = new Map<string, number>();
  for (const eq of pieces) counts.set(eq.set, (counts.get(eq.set) ?? 0) + 1);
  const sets: HeroGear['sets'] = [];
  for (const s of data.sets) {
    const count = counts.get(s.id);
    if (!count) continue;
    sets.push({ id: s.id, count });
    if (count >= 2) bonus.push(...s.two.bonus);
    if (count >= 4) {
      bonus.push(...(s.four.bonus ?? []));
      passives.push(...(s.four.passive ?? []));
    }
  }
  return { bonus, passives, sets };
}

/**
 * Nhóm B: Bonus quy đổi của nội tại bộ 4 món đang bật (four.scoreAs của mỗi bộ có từ 4 món, bỏ bộ needsUlt khi tướng
 * không có tuyệt kỹ) cho UnitInput.powerBonus: lực chiến tính phần này, sim bỏ qua trong trận. scoreAs dò bằng sim ở
 * packages/data/scripts/set-lib.ts. Rỗng khi không có bộ 4 món.
 */
export function setPowerBonus(sets: HeroGear['sets'], data: EquipData, opts: ScoreOpts = {}): Bonus[] {
  const out: Bonus[] = [];
  for (const { id, count } of sets) {
    if (count < 4) continue;
    const s = data.sets.find(x => x.id === id);
    if (!s || (opts.noUlt && s.four.needsUlt)) continue;
    out.push(...(s.four.scoreAs ?? []));
  }
  return out;
}

let refWeights: { score: EquipData['score']; w: Record<StatKey, number> } | null = null;

/**
 * Điểm mỗi đơn vị Bonus của từng stat: chênh lệch powerOf khi cộng +1 stat đó vào chỉ số mẫu (trung bình chỉ số
 * roster mặc định ở cấp data.score.refLevel, refStar sao). powerOf tuyến tính nên cộng dồn theo dòng là đúng.
 * powerOf không tính rageGain, mà nộ nhanh hơn gần như tỉ lệ thuận với sát thương tuyệt kỹ, nên +x rageGain tính như
 * +x Công nhân score.rageGainAsAtk. Tính một lần cho mỗi bảng score rồi giữ.
 */
function scoreWeights(data: EquipData): Record<StatKey, number> {
  if (refWeights?.score === data.score) return refWeights.w;
  const { refLevel: REF_LEVEL, refStar: REF_STAR, rageGainAsAtk: RAGE_GAIN_AS_ATK } = data.score;
  const sum: Stats = { hp: 0, atk: 0, def: 0, spd: 0, crit: 0, dodge: 0, rageGain: 0 };
  let n = 0;
  for (const id of defaultHeroOrder) {
    const def = defaultSimContent.heroes[id];
    if (!def) continue;
    const s = heroStats(def, { level: REF_LEVEL, star: REF_STAR }, defaultSimContent.progression);
    for (const k of SUB_STATS) sum[k] += s[k];
    n++;
  }
  const ref = { ...sum };
  for (const k of SUB_STATS) ref[k] = sum[k] / Math.max(1, n);
  const base = powerOf(ref);
  const w = {} as Record<StatKey, number>;
  for (const k of SUB_STATS) w[k] = Math.max(0, powerOf(applyBonuses(ref, [{ stat: k, value: 1 }])) - base);
  w.rageGain = w.atk * RAGE_GAIN_AS_ATK;
  refWeights = { score: data.score, w };
  return w;
}

/** Tùy chọn chấm điểm theo tướng mặc: tướng không có tuyệt kỹ (bậc R) thì Hồi Nộ và hiệu ứng bộ needsUlt tính 0. */
export interface ScoreOpts { noUlt?: boolean }

/** ScoreOpts của một tướng theo dữ liệu trận (tướng không có ultimate là noUlt). */
export function scoreOptsOf(heroId: string, content: GameContent): ScoreOpts {
  return { noUlt: !content.sim.heroes[heroId]?.ultimate };
}

function bonusScore(list: readonly Bonus[], data: EquipData, opts: ScoreOpts): number {
  const w = scoreWeights(data);
  let score = 0;
  for (const b of list) if (!(opts.noUlt && b.stat === 'rageGain')) score += (w[b.stat] ?? 0) * b.value;
  return score;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Điểm so sánh một món (cao hơn là tốt hơn): tổng trọng số × giá trị của equipBonuses (chính đã cường hóa và dòng phụ),
 * không tính hiệu ứng bộ (bộ tính ở setScore, loadoutScore). Trọng số đều dương nên đơn điệu: cùng ô và cùng dòng phụ thì
 * bậc, phẩm, plus cao hơn không cho điểm thấp hơn. Làm tròn 2 chữ số.
 */
export function gearScore(eq: EquipState, data: EquipData, opts: ScoreOpts = {}): number {
  return round2(bonusScore(equipBonuses(eq, data), data, opts));
}

/**
 * Điểm hiệu ứng bộ theo số món mỗi bộ: bộ từ 2 món cộng two.bonus, từ 4 món cộng thêm four.bonus và four.scoreAs (quy đổi
 * nội tại, bỏ khi needsUlt mà tướng noUlt). Cùng thang với gearScore.
 */
export function setScore(counts: Readonly<Record<string, number>>, data: EquipData, opts: ScoreOpts = {}): number {
  let score = 0;
  for (const s of data.sets) {
    const n = counts[s.id] ?? 0;
    if (n >= 2) score += bonusScore(s.two.bonus, data, opts);
    if (n >= 4) {
      score += bonusScore(s.four.bonus ?? [], data, opts);
      if (!(opts.noUlt && s.four.needsUlt)) score += bonusScore(s.four.scoreAs ?? [], data, opts);
    }
  }
  return round2(score);
}

/** Điểm cả bộ đồ (tối đa một món mỗi ô): tổng gearScore cộng setScore. Mặc tốt nhất tìm bộ đồ có điểm này cao nhất. */
export function loadoutScore(items: readonly EquipState[], data: EquipData, opts: ScoreOpts = {}): number {
  const counts: Record<string, number> = {};
  let score = 0;
  for (const eq of items) {
    score += bonusScore(equipBonuses(eq, data), data, opts);
    counts[eq.set] = (counts[eq.set] ?? 0) + 1;
  }
  return round2(score + setScore(counts, data, opts));
}

/**
 * Bộ đồ tốt nhất theo loadoutScore. candidates[i] là các món chọn được cho ô i (theo EQUIP_SLOTS), current[i] là id đang
 * mặc ở ô i (null nếu trống). Trả id chọn cho từng ô (null khi ô không có món nào).
 *
 * Cách tìm: với mỗi ô chỉ giữ món điểm cao nhất của từng bộ (hiệu ứng bộ chỉ phụ thuộc số món mỗi bộ, nên trong cùng ô
 * và cùng bộ thì món điểm cao hơn luôn không kém), rồi vét cạn tổ hợp bộ theo ô (tối đa 7^4 = 2.401). Bằng điểm thì giữ món
 * đang mặc, rồi món đứng trước trong candidates; giữa hai tổ hợp bằng điểm thì chọn tổ hợp đổi ít ô hơn.
 */
export function bestLoadout(
  candidates: readonly (readonly { id: string; eq: EquipState }[])[],
  current: readonly (string | null)[],
  data: EquipData,
  opts: ScoreOpts = {}
): (string | null)[] {
  const options = candidates.map((list, i) => {
    const bySet = new Map<string, { id: string; eq: EquipState; score: number }>();
    for (const c of list) {
      const score = bonusScore(equipBonuses(c.eq, data), data, opts);
      const prev = bySet.get(c.eq.set);
      const better = !prev || score > prev.score + 1e-9 || (Math.abs(score - prev.score) <= 1e-9 && c.id === current[i] && prev.id !== current[i]);
      if (better) bySet.set(c.eq.set, { ...c, score });
    }
    return [...bySet.values()];
  });

  let best: (string | null)[] = current.map(() => null);
  let bestScore = -Infinity;
  let bestKept = -1;
  const pick: ({ id: string; eq: EquipState; score: number } | null)[] = options.map(() => null);
  const walk = (i: number) => {
    if (i === options.length) {
      const counts: Record<string, number> = {};
      let score = 0;
      let kept = 0;
      pick.forEach((p, idx) => {
        if (!p) return;
        score += p.score;
        counts[p.eq.set] = (counts[p.eq.set] ?? 0) + 1;
        if (p.id === current[idx]) kept++;
      });
      score += setScore(counts, data, opts);
      if (score > bestScore + 1e-9 || (Math.abs(score - bestScore) <= 1e-9 && kept > bestKept)) {
        bestScore = score;
        bestKept = kept;
        best = pick.map(p => p?.id ?? null);
      }
      return;
    }
    const list = options[i]!;
    if (list.length === 0) { pick[i] = null; walk(i + 1); return; }
    for (const o of list) { pick[i] = o; walk(i + 1); }
  };
  walk(0);
  return best;
}
