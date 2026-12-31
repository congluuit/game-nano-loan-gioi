// Linh Thú trong trận: công thức chỉ số, nâng cấp theo sao, và phần chạy trong trận.
// Cách chạy: mỗi phe mang Linh Thú dùng được có một PetRun. Người tung là một SimUnit ẩn (PetRun.unit) KHÔNG nằm trong
// Battle.units, nên mọi chỗ duyệt đơn vị (chọn mục tiêu, nội tại, đếm thắng thua, hào quang trận pháp, hồi định kỳ) không thấy
// nó. Đơn vị ẩn có alive = false: takeDamage lên nó dừng ngay (không bị đánh, không bị phản đòn, gai), hiệu ứng tự nhắm mình
// ('self', hiệu ứng không có target) rỗng, hút máu và cướp nộ bỏ qua, nội tại phản ứng của địch nhắm 'front' vào nó bị bỏ như
// nhắm kẻ đã gục. Hiệu ứng áp bằng runEffects của effects.ts với ult false: Công là base.atk = petAtk, vị trí PET_POS[side],
// không chí mạng (crit 0) trừ khi hiệu ứng ghi crit, mục tiêu vẫn né như thường. Linh Thú không có phe khắc (faction rỗng).
// Nhịp: lần tung đầu ở giây skill.first, sau đó cứ skill.cooldown giây tính từ lúc lấy đà (không dồn lượt). Lấy đà skill.cast
// giây (không ghi thì DEFAULT_CAST.ult) phát petCast, chạm phát petImpact. Phe mình hết người thật thì thôi tung (đang lấy đà
// cũng bỏ); không còn địch nào để đánh (chế độ defense giữa hai sóng) thì chờ tới khi có.
import type { Battle } from './core';
import type { Bonus, Effect, HeroDef, Hit, PetDef, PetGrowth, PetInput, PetSkillDef, PetSnap, TargetRule, UnitInput } from '../types';
import type { SimUnit } from './state';
import { BODY_RADIUS, DEFAULT_CAST, PET_POS } from './constants';
import { runEffects } from './effects';
import { resolveTargets } from './targeting';

/** Công của Linh Thú ở cấp level, sao star (sao kẹp vào 1 tới số bậc của starMult). */
export function petAtk(def: PetDef, level: number, star: number, growth: PetGrowth): number {
  const lv = Math.max(1, Math.floor(level));
  const s = Math.min(Math.max(1, Math.floor(star)), growth.starMult.length);
  return def.atk * (1 + growth.levelRate * (lv - 1)) * (growth.starMult[s - 1] ?? 1);
}

/** Chiêu của Linh Thú sau các bậc nâng cấp có star <= sao hiện tại (effects thay, mult nhân damage, heal, shield). */
export function petSkillAt(def: PetDef, star: number): PetSkillDef {
  let effects: Effect[] = def.skill.effects;
  let mult = 1;
  for (const up of def.upgrades ?? []) {
    if (up.star > star) continue;
    if (up.effects) effects = up.effects;
    if (up.mult) mult *= up.mult;
  }
  if (mult !== 1) {
    effects = effects.map(e => {
      if (e.kind === 'damage' || e.kind === 'heal' || e.kind === 'chainDamage') return { ...e, mult: e.mult * mult };
      if (e.kind === 'shield') return { ...e, ...(e.mult !== undefined ? { mult: e.mult * mult } : {}), ...(e.pctMaxHp !== undefined ? { pctMaxHp: e.pctMaxHp * mult } : {}) };
      return e;
    });
  }
  return effects === def.skill.effects ? def.skill : { ...def.skill, effects };
}

/** Bonus hào quang của Linh Thú ở sao star (cộng dồn mọi bậc có star <= sao hiện tại). */
export function petAura(def: PetDef, star: number): Bonus[] {
  return (def.aura ?? []).filter(a => a.star <= star).flatMap(a => a.bonus);
}

/** Đầu vào Linh Thú dùng được không (có dữ liệu, cấp và sao dương). */
export function petUsable(pet: PetInput | undefined, pets: Readonly<Record<string, PetDef>> | undefined, growth: PetGrowth | undefined): pet is PetInput {
  return !!pet && !!pets?.[pet.petId] && !!growth && pet.level >= 1 && pet.star >= 1;
}

// Luật dữ liệu (validate.ts dùng)

/** Luật mục tiêu nhắm địch: hiệu ứng đầu dùng luật này thì petCast có target. */
const ENEMY_RULES: ReadonlySet<TargetRule> = new Set<TargetRule>([
  'front', 'back', 'frontRow', 'backRow', 'column', 'allEnemies', 'lowestHpEnemy', 'random1', 'random2', 'random3', 'nearest3',
  'highestAtkEnemy', 'highestAtkEnemies2', 'highestHpEnemy'
]);

/**
 * Luật mục tiêu Linh Thú dùng được. Bỏ các luật đo theo ô hay thân người tung ('self', 'enemyColumn', 'allyColumn', 'allyRow',
 * 'allyBehind') và 'lastAttacker' (Linh Thú không bị đánh).
 */
export const PET_TARGETS: ReadonlySet<TargetRule> = new Set<TargetRule>([
  ...ENEMY_RULES, 'allAllies', 'lowestHpAlly', 'lowestHpAllies2', 'lowestHpAllies3', 'prev'
]);

/** Loại hiệu ứng Linh Thú dùng được: không cần thân người tung (khiêu khích, đổi chỗ, triệu hồi, tự trừ máu, chép chiêu...). */
export const PET_EFFECTS: ReadonlySet<Effect['kind']> = new Set<Effect['kind']>([
  'damage', 'heal', 'buff', 'control', 'rage', 'shield', 'charm', 'dot', 'slow', 'lifesteal', 'rageDrain', 'dispel', 'markTarget',
  'status', 'knock', 'chainDamage'
]);

// Chạy trong trận

/** Linh Thú của một phe trong trận. Client đọc from, nextAt để vẽ vòng hồi chiêu. */
export interface PetRun {
  readonly side: 0 | 1;
  readonly def: PetDef;
  readonly level: number;
  readonly star: number;
  /** Chiêu sau nâng cấp theo sao (petSkillAt). */
  readonly skill: PetSkillDef;
  /** Người tung ẩn, ngoài Battle.units (uid Lpet, Rpet). dealt là tổng sát thương Linh Thú (BattleLog.petDealt). */
  readonly unit: SimUnit;
  /** Giây trận bắt đầu đếm lượt chờ hiện tại (0, rồi lúc lấy đà gần nhất). */
  from: number;
  /** Giây trận sớm nhất lấy đà lần kế. */
  nextAt: number;
  /** Đang lấy đà: chạm lúc impactAt, mục tiêu chính chọn lúc lấy đà. */
  pending: { impactAt: number; target: SimUnit | null } | null;
  /** Số lần đã lấy đà. */
  casts: number;
}

const EPS = 1e-6;

/** uid của người tung ẩn phe side (sự kiện status, knockback... mang uid này làm src, actor). */
export const petUid = (side: 0 | 1) => (side === 0 ? 'Lpet' : 'Rpet');

/** Dựng PetRun cho hai phe từ BattleInput; null khi không phe nào có Linh Thú dùng được (trận chạy y như cũ). */
export function setupPets(b: Battle): [PetRun | null, PetRun | null] | null {
  const runs: [PetRun | null, PetRun | null] = [makeRun(b, 0), makeRun(b, 1)];
  return runs[0] || runs[1] ? runs : null;
}

function makeRun(b: Battle, side: 0 | 1): PetRun | null {
  const team = side === 0 ? b.spec.left : b.spec.right;
  const input = team.pet;
  const { pets, petGrowth } = b.content;
  if (!petUsable(input, pets, petGrowth)) return null;
  const def = pets![input.petId]!;
  const star = Math.floor(input.star);
  const level = Math.floor(input.level);
  const skill = petSkillAt(def, star);
  const atk = Math.round(petAtk(def, level, star, petGrowth!));
  // Cấp người tung ẩn (chỉ dùng cho K của công thức Thủ, defK): lấy cấp cao nhất giữa Linh Thú và tướng đầu trận của phe. Linh Thú
  // trần cấp 120 nên nếu dùng cấp riêng thì K luôn 900, trên cấp 140 Thủ địch chặn Linh Thú nhiều hơn chặn tướng cùng đội (cấp 220:
  // 96% so với 90%, Linh Thú còn khoảng 40% phần sát thương đáng có). Từ cấp 140 trở xuống defK không đổi nên trận như cũ
  let teamLevel = level;
  for (const u of team.units) if (u.level > teamLevel) teamLevel = Math.floor(u.level);
  return { side, def, level, star, skill, unit: petUnit(def, skill, side, teamLevel, star, atk), from: 0, nextAt: skill.first, pending: null, casts: 0 };
}

/** Người tung ẩn: chỉ có Công, đứng ở PET_POS[side], alive false để không bị đánh (xem đầu file). */
function petUnit(def: PetDef, skill: PetSkillDef, side: 0 | 1, level: number, star: number, atk: number): SimUnit {
  const base = { hp: 1, atk, def: 0, spd: 100, crit: 0, dodge: 0, rageGain: 0 };
  const hero: HeroDef = {
    id: def.id, name: def.name, title: def.title, faction: '', role: 'support', rarity: 'R', base, basic: skill,
    passive: { name: '', desc: '', effect: { kind: 'none' } }, range: 'ranged', quote: def.quote, tint: def.tint
  };
  const p = PET_POS[side];
  return {
    uid: petUid(side), index: -1 - side, side, cell: -1, level, star, awakened: false, transcend: 0, extraBonus: [], boss: false, name: def.name, def: hero, melee: false,
    radius: BODY_RADIUS, moveSpeed: 0, skills: { basic: skill, ultimate: null, transcend: null }, passives: [], base,
    hp: 1, maxHp: 1, rage: 0, buffs: [], stunUntil: 0, silenceUntil: 0, alive: false, revived: false, actions: 0, dealt: 0,
    x: p.x, y: p.y, facing: side === 0 ? 1 : -1, state: 'idle', target: null, retargetAt: Infinity, nextAttackAt: Infinity,
    busyUntil: Infinity, action: null, motion: null, leapt: true, holding: false, holdEnd: null, dashReadyAt: Infinity, guard: null,
    guardPct: 0, ultRequested: false, home: { x: p.x, y: p.y }, statuses: [], temp: null, gate: false, wave: false, phase: 0,
    lastAttacker: null, ults: 0, revives: 0, mem: {}, tcReadyAt: Infinity, tcFrom: 0, tcCooldown: 0, tcCasts: 0
  };
}

/** Thêm hào quang Linh Thú phe side vào bonus của mọi tướng trong đội (đội mới, giữ nguyên mảng cũ khi không có hào quang). */
export function withPetAura(team: UnitInput[], b: { spec: Battle['spec']; content: Battle['content'] }, side: 0 | 1): UnitInput[] {
  const input = (side === 0 ? b.spec.left : b.spec.right).pet;
  const { pets, petGrowth } = b.content;
  if (!petUsable(input, pets, petGrowth)) return team;
  const aura = petAura(pets![input.petId]!, Math.floor(input.star));
  if (!aura.length) return team;
  return team.map(u => ({ ...u, bonus: [...(u.bonus ?? []), ...aura] }));
}

/** Phe side còn người thật (không tính đơn vị tạm, Cổng). */
function hasHeroes(b: Battle, side: 0 | 1) {
  for (const u of b.units) if (u.alive && u.side === side && !u.temp && !u.gate) return true;
  return false;
}

function hasFoes(b: Battle, side: 0 | 1) {
  for (const u of b.units) if (u.alive && u.side !== side) return true;
  return false;
}

/** Mỗi bước (core.step gọi sau lượt đơn vị): Linh Thú tới giờ thì lấy đà, lấy đà xong thì chạm. Phe trái trước. */
export function tickPets(b: Battle, runs: readonly [PetRun | null, PetRun | null], now: number) {
  for (const r of runs) {
    if (!r || b.winner !== null) continue;
    if (!hasHeroes(b, r.side)) { r.pending = null; continue; }
    if (!r.pending) {
      if (now + EPS < r.nextAt || !hasFoes(b, r.side)) continue;
      cast(b, r, now);
    }
    if (r.pending && now + EPS >= r.pending.impactAt) impact(b, r);
  }
}

function cast(b: Battle, r: PetRun, now: number) {
  const windup = r.skill.cast ?? DEFAULT_CAST.ult;
  const first = r.skill.effects[0];
  const rule = first && 'target' in first ? first.target : null;
  const target = rule && ENEMY_RULES.has(rule) ? resolveTargets(b, r.unit, rule, [], null, false)[0] ?? null : null;
  r.from = now;
  r.nextAt = now + r.skill.cooldown;
  r.casts++;
  r.pending = { impactAt: now + windup, target };
  b.emit({ t: 'petCast', time: now, side: r.side, pet: r.def.id, skill: r.skill.id, target: target?.uid ?? null, windup });
}

function impact(b: Battle, r: PetRun) {
  const target = r.pending!.target;
  r.pending = null;
  const hits: Hit[] = [];
  runEffects(b, r.unit, r.skill.effects, target, false, hits);
  b.emit({ t: 'petImpact', time: b.time, side: r.side, pet: r.def.id, skill: r.skill.id, hits });
}

/** BattleLog.pets của hai phe. */
export function petSnaps(runs: readonly [PetRun | null, PetRun | null]): [PetSnap | null, PetSnap | null] {
  const snap = (r: PetRun | null): PetSnap | null => (r ? { petId: r.def.id, level: r.level, star: r.star, atk: r.unit.base.atk } : null);
  return [snap(runs[0]), snap(runs[1])];
}
