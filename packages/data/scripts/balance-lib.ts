// Bộ đo cân bằng tướng. Dùng chung cho script in bảng (scripts/balance.ts) và test ngưỡng
// (test/balance.test.ts) để hai bên đo cùng một cách. Không dùng API của Node để test import được.
// Ba phép đo, mọi trận tất định theo seed, mỗi cặp đấu cả hai bên trái phải:
//   1. Tay đôi: tướng đấu 1v1 với tướng mẫu cùng vai, cùng bậc, cùng phe (để không có khắc phe). Mẫu lấy chỉ số từ roles.json
//      và một bộ chiêu đơn giản của vai (MAU_KIT). Ghi tỷ lệ thắng, thời gian hạ được mẫu, thời gian sống sót.
//   2. Thay người: đội 5 gồm 4 tướng mẫu cố định (FILLERS) và một ô thử. Bên này ô thử là tướng, bên kia là mẫu cùng vai cùng
//      bậc. Đo được giá trị của khiêu khích, khiên, hồi máu, buff, khống chế, thứ mà tay đôi đo sai.
//   3. Đội ngẫu nhiên: 200 trận, mỗi trận 10 tướng khác nhau chia hai đội 5, xếp ô theo vai. Đóng góp của tướng là tỷ lệ thắng
//      của các đội có nó (50% là trung bình).
// Sim gần như tất định nên một cặp cố định cho kết quả 0% hoặc 100% chỉ vì chênh vài phần trăm chỉ số. Vì vậy ở phép 1 và 2,
// mỗi seed rung Máu, Công, Thủ, Tốc của mọi tướng mẫu bên đối thủ ngẫu nhiên trong ±jitter (mặc định đúng maxDeviation của
// roles.json): tỷ lệ thắng là phần quần thể mẫu hợp lệ mà tướng thắng được, tướng ngang mẫu thắng quanh 50%.
// Trận pháp và duyên tắt trong mọi phép đo để chỉ đo bộ chiêu và chỉ số. Hết giờ thì bên còn nhiều phần máu hơn thắng
// (luật sim cho bên phòng thủ thắng, sẽ lệch theo bên). Trận nào sim ném lỗi thì bỏ qua, đếm vào errors theo tướng.
import { DEFAULT_MAX_TIME, hashSeed, isMelee, Rng, simulateBattle } from '@nxt/sim';
import type {
  BattleInput, BattleLog, Bonus, Content, Effect, HeroDef, PassiveEffect, Rarity, Role, SkillDef, Stats, TargetRule, TranscendSkillDef, UnitInput
} from '@nxt/sim';
import roleData from '../src/heroes/roles.json';
import { content as fullContent, heroOrder } from '../src';

export const ROLES: readonly Role[] = ['tank', 'warrior', 'assassin', 'mage', 'support', 'healer', 'control'];
export const RARITIES: readonly Rarity[] = ['R', 'SR', 'SSR', 'UR'];

export interface BalanceConfig {
  /** Cấp mọi tướng trong phép đo. */
  level: number;
  /** Sao trong tay đôi và thay người (3 sao: nội tại đã mở, chưa nâng cấp tuyệt kỹ). */
  star: number;
  /** Số seed mỗi bên trong tay đôi (tổng số trận gấp đôi). */
  seeds: number;
  /** Số seed mỗi bên trong thay người (trận 5v5 đắt hơn tay đôi chừng 5 lần). */
  teamSeeds: number;
  /** Số trận đội ngẫu nhiên. */
  randomBattles: number;
  /** Tay đôi phụ và đội ngẫu nhiên đánh ở sao này, có thức tỉnh: đo cả upgrade và awakened. */
  maxStar: number;
  /** Biên rung chỉ số của mẫu đối thủ mỗi seed (tỷ lệ). */
  jitter: number;
  /** Ngưỡng: điểm trên high hoặc dưới low là lệch. */
  low: number;
  high: number;
}

const roleFile = roleData as unknown as { maxDeviation: number; roles: Record<Role, Stats> };
export const MAX_DEVIATION = roleFile.maxDeviation;

export const DEFAULT_CONFIG: BalanceConfig = {
  level: 30, star: 3, seeds: 16, teamSeeds: 12, randomBattles: 200, maxStar: 5, jitter: MAX_DEVIATION, low: 0.25, high: 0.75
};

/**
 * Phép đo dùng làm điểm ngưỡng theo vai. Chiến binh, sát thủ, pháp sư so tay đôi.
 * Đỡ đòn, hỗ trợ, hồi máu, khống chế dùng thay người: tay đôi chỉ đo sát thương lên một người, mà bộ chiêu của họ phần lớn là
 * khiêu khích, khiên, hồi, buff, khống chế cho cả đội (Lưu Bị chỉ hồi máu nên 1v1 không hạ được ai; hai đỡ đòn 1v1 đánh 80 giây
 * và thắng thua chỉ do nhịp đòn).
 */
export const MEASURE_BY_ROLE: Readonly<Record<Role, 'duel' | 'team'>> = {
  tank: 'team', warrior: 'duel', assassin: 'duel', mage: 'duel', support: 'team', healer: 'team', control: 'team'
};

// Tướng mẫu

const dmg = (target: TargetRule, mult: number): Effect => ({ kind: 'damage', target, mult });

/**
 * Bộ chiêu mẫu theo vai, phỏng theo 12 tướng gốc: đòn thường một mục tiêu, tuyệt kỹ đúng kiểu của vai.
 * Đổi bộ này là đổi mốc của cả vai: xem lại dòng "theo vai và bậc" trong báo cáo, điểm trung bình của vai nên quanh 50%.
 */
export const MAU_KIT: Readonly<Record<Role, { basic: Effect[]; ultimate: Effect[] }>> = {
  tank: { basic: [dmg('front', 1)], ultimate: [dmg('frontRow', 1.4), { kind: 'heal', target: 'allAllies', mult: 0.5 }] },
  warrior: { basic: [dmg('front', 1)], ultimate: [dmg('front', 2.3)] },
  assassin: { basic: [dmg('back', 1)], ultimate: [dmg('back', 2.2)] },
  mage: { basic: [dmg('back', 1)], ultimate: [dmg('backRow', 2)] },
  support: { basic: [dmg('back', 0.9)], ultimate: [dmg('allEnemies', 0.5), { kind: 'rage', target: 'allAllies', value: 10 }] },
  healer: { basic: [{ kind: 'heal', target: 'lowestHpAlly', mult: 0.8 }], ultimate: [{ kind: 'heal', target: 'allAllies', mult: 1.2 }] },
  control: { basic: [dmg('random1', 0.9)], ultimate: [dmg('random1', 0.8), { kind: 'control', target: 'prev', status: 'stun', turns: 1, chance: 0.8 }] }
};

/**
 * Chiêu Thiên Mệnh mẫu của vai: UR có chiêu thứ 4 hồi chiêu từ 1 sao, nên mẫu UR cũng có, không thì cả
 * bậc UR thắng lệch lên chỉ vì có thêm chiêu. Phỏng theo luật của transcend-skills.test: kiểu khác tuyệt kỹ, sát thương ước lượng
 * dưới 90% tuyệt kỹ, hồi 13 giây (giữa 12 và 14). Mẫu UR so với UR cùng vai: cả hai cùng hệ số bậc 1,08.
 */
export const MAU_TC: Readonly<Record<Role, Effect[]>> = {
  tank: [{ kind: 'shield', target: 'allAllies', pctMaxHp: 0.06, seconds: 4 }, dmg('frontRow', 0.6)],
  warrior: [dmg('column', 1.6)],
  assassin: [dmg('lowestHpEnemy', 1.6)],
  mage: [dmg('allEnemies', 0.6)],
  support: [{ kind: 'buff', target: 'allAllies', stat: 'atk', value: 0.1, turns: 2 }, dmg('random1', 0.6)],
  healer: [{ kind: 'heal', target: 'lowestHpAlly', mult: 1.2 }],
  control: [dmg('frontRow', 0.5), { kind: 'slow', target: 'prev', pct: 0.3, seconds: 2 }]
};

/** Giây hồi Chiêu Thiên Mệnh mẫu. */
export const MAU_TC_COOLDOWN = 13;

/** Nội tại của mẫu: tướng thật nào cũng có nội tại, mẫu không có thì cả roster thắng lệch lên. Coi một nội tại trung bình đáng chừng này. */
export const MAU_PASSIVE: PassiveEffect = { kind: 'selfStat', stat: 'atk', value: 0.08 };

const roleStats = roleFile.roles;
export const roleTemplate = (role: Role): Stats => roleStats[role];

export const templateId = (role: Role, rarity: Rarity, faction: string) => `mau_${role}_${rarity}_${faction}`;

function skill(id: string, effects: Effect[]): SkillDef {
  return { id, name: id, vfx: 'slash', color: '#888888', effects };
}

/**
 * Tướng mẫu: chỉ số đúng mẫu của vai, bộ chiêu MAU_KIT, nội tại MAU_PASSIVE. Mẫu R không có tuyệt kỹ như tướng R thật; mẫu UR
 * có thêm Chiêu Thiên Mệnh MAU_TC như tướng UR thật.
 */
export function templateHero(role: Role, rarity: Rarity, faction: string): HeroDef {
  const id = templateId(role, rarity, faction);
  return {
    id, name: `Mẫu ${role} ${rarity}`, title: '', faction, role, rarity,
    base: { ...roleStats[role] },
    basic: skill(`${id}_b`, MAU_KIT[role].basic),
    ...(rarity === 'R' ? {} : { ultimate: skill(`${id}_u`, MAU_KIT[role].ultimate) }),
    ...(rarity === 'UR' ? { transcend: { ...skill(`${id}_tc`, MAU_TC[role]), cooldown: MAU_TC_COOLDOWN } satisfies TranscendSkillDef } : {}),
    passive: { name: 'Mẫu', desc: '', effect: MAU_PASSIVE },
    quote: '', tint: '#888888'
  };
}

/** Nội dung để đo: đủ tướng thật cộng mọi tướng mẫu, tắt trận pháp và duyên. */
export function measureContent(base: Content = fullContent): Content {
  const heroes: Record<string, HeroDef> = { ...base.heroes };
  for (const f of Object.keys(base.factions)) {
    for (const role of ROLES) for (const rarity of RARITIES) heroes[templateId(role, rarity, f)] = templateHero(role, rarity, f);
  }
  return { ...base, heroes, formations: [], bonds: [] };
}

// Chạy trận và đọc kết quả

/** Ngữ cảnh đo: nội dung có tướng mẫu, cấu hình, và lỗi sim gom theo tướng. */
export interface Bench {
  mc: Content;
  cfg: BalanceConfig;
  errors: Map<string, { count: number; first: string }>;
}

export function makeBench(cfg: BalanceConfig = DEFAULT_CONFIG, base: Content = fullContent): Bench {
  return { mc: measureContent(base), cfg, errors: new Map() };
}

/** Chạy một trận; sim ném lỗi thì ghi vào errors dưới tên các tướng liên quan và trả null. */
function run(b: Bench, blame: readonly string[], input: BattleInput): BattleLog | null {
  try {
    return simulateBattle(input, b.mc);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    for (const id of blame) {
      const cur = b.errors.get(id);
      if (cur) cur.count++;
      else b.errors.set(id, { count: 1, first: msg });
    }
    return null;
  }
}

/** Thời điểm uid gục lần cuối (hồi sinh thì xóa), undefined nếu còn sống lúc hết trận. */
export function deathTime(log: BattleLog, uid: string): number | undefined {
  if ((log.finalHp[uid] ?? 0) > 0) return undefined;
  let t: number | undefined;
  for (const e of log.events) {
    if (e.t !== 'impact' && e.t !== 'pulse') continue;
    for (const h of e.hits) {
      if (h.target !== uid) continue;
      if (h.kind === 'damage' && h.died) t = e.time;
      if (h.kind === 'revive') t = undefined;
    }
  }
  return t ?? log.duration;
}

const isTimeout = (log: BattleLog) => log.duration >= DEFAULT_MAX_TIME - 1e-6;

/** Điểm của một bên: 1 thắng, 0 thua, 0,5 hòa. Hết giờ thì so phần máu còn lại trung bình của các tướng chính (không tính đơn vị tạm). */
export function sideScore(log: BattleLog, side: 0 | 1): number {
  if (!isTimeout(log)) return log.winner === side ? 1 : 0;
  const frac = (s: 0 | 1) => {
    const us = log.units.filter(u => u.side === s && !u.spawn);
    return us.reduce((sum, u) => sum + Math.max(0, log.finalHp[u.uid] ?? 0) / u.maxHp, 0) / Math.max(1, us.length);
  };
  const a = frac(side), c = frac(side === 0 ? 1 : 0);
  return Math.abs(a - c) < 1e-9 ? 0.5 : a > c ? 1 : 0;
}

/** Bộ rung chỉ số của một tướng mẫu ở seed thứ i, dùng chung cho cả hai bên trái phải để đổi bên là soi gương thật. */
function jitterBonus(key: string, i: number, d: number): Bonus[] {
  if (d <= 0) return [];
  const rng = new Rng(hashSeed('jitter', key, i));
  return (['hp', 'atk', 'def', 'spd'] as const).map(stat => ({ stat, value: rng.range(-d, d) }));
}

/** Đánh seeds cặp trận, mỗi cặp hai bên trái phải; trả về điểm trung bình và các log (kèm bên của tướng thử). */
function mirrored(
  b: Bench, heroId: string, tag: string, seeds: number, mine: UnitInput[], theirs: (i: number) => UnitInput[]
): { score: number; games: number; logs: Array<{ log: BattleLog; side: 0 | 1 }> } {
  let score = 0, games = 0;
  const logs: Array<{ log: BattleLog; side: 0 | 1 }> = [];
  for (let i = 0; i < seeds; i++) {
    const opp = theirs(i);
    for (const side of [0, 1] as const) {
      const seed = hashSeed(tag, heroId, i, side);
      const log = side === 0
        ? run(b, [heroId], { seed, left: { units: mine }, right: { units: opp } })
        : run(b, [heroId], { seed, left: { units: opp }, right: { units: mine } });
      if (!log) continue;
      score += sideScore(log, side);
      games++;
      logs.push({ log, side });
    }
  }
  return { score: games ? score / games : 0.5, games, logs };
}

// Phép đo

export interface DuelStats {
  games: number;
  /** Tỷ lệ thắng của tướng (0..1). */
  winRate: number;
  /** Thời gian trung bình hạ được mẫu, chỉ tính các trận hạ được; null nếu chưa lần nào. */
  killTime: number | null;
  /** Thời gian sống trung bình của tướng (còn sống thì tính cả trận). */
  surviveTime: number;
  /** Số trận hết giờ. */
  timeouts: number;
}

const duelCell = (def: HeroDef) => (isMelee(def) ? 1 : 7);

/** Tay đôi: tướng heroId đấu mẫu cùng vai, bậc, phe (mẫu rung chỉ số mỗi seed). */
export function duel(b: Bench, heroId: string, growth: { star: number; awakened?: boolean } = { star: b.cfg.star }): DuelStats {
  const { mc, cfg } = b;
  const def = mc.heroes[heroId]!;
  const mau = mc.heroes[templateId(def.role, def.rarity, def.faction)]!;
  const hero: UnitInput = { heroId, cell: duelCell(def), level: cfg.level, ...growth };
  const oppCell = duelCell(mau);
  const tag = `duel:${growth.star}:${growth.awakened ? 1 : 0}`;
  const r = mirrored(b, heroId, tag, cfg.seeds, [hero], i => [
    { heroId: mau.id, cell: oppCell, level: cfg.level, ...growth, bonus: jitterBonus(heroId, i, cfg.jitter) }
  ]);
  let timeouts = 0, killSum = 0, kills = 0, surviveSum = 0;
  for (const { log, side } of r.logs) {
    if (isTimeout(log)) timeouts++;
    const tk = deathTime(log, `${side === 0 ? 'R' : 'L'}${oppCell}`);
    if (tk !== undefined) { killSum += tk; kills++; }
    surviveSum += deathTime(log, `${side === 0 ? 'L' : 'R'}${hero.cell}`) ?? log.duration;
  }
  return {
    games: r.games, winRate: r.score, killTime: kills ? killSum / kills : null,
    surviveTime: r.games ? surviveSum / r.games : 0, timeouts
  };
}

/**
 * 4 tướng mẫu cố định trong phép thay người, bậc SR, cùng phe với tướng thử. Không để hồi máu trong đội nền: hai đội mẫu có
 * hồi máu gần như luôn hết giờ 90 giây (đo), kết quả khi đó chỉ là so phần máu.
 */
export const FILLERS: ReadonlyArray<{ role: Role; cell: number }> = [
  { role: 'warrior', cell: 0 }, { role: 'tank', cell: 1 }, { role: 'mage', cell: 6 }, { role: 'mage', cell: 8 }
];
const slotCell = (def: HeroDef) => (isMelee(def) ? 2 : 7);

/** Thay người: tỷ lệ thắng của đội có tướng so với đội có mẫu cùng vai cùng bậc ở ô thử, 4 người còn lại là mẫu như nhau. */
export function teamSlot(b: Bench, heroId: string): { winRate: number; games: number } {
  const { mc, cfg } = b;
  const def = mc.heroes[heroId]!;
  const mau = mc.heroes[templateId(def.role, def.rarity, def.faction)]!;
  const fill: UnitInput[] = FILLERS.map(f => ({ heroId: templateId(f.role, 'SR', def.faction), cell: f.cell, level: cfg.level, star: cfg.star }));
  const mine = [...fill, { heroId, cell: slotCell(def), level: cfg.level, star: cfg.star }];
  // Rung cả 5 tướng bên mẫu: chỉ rung ô thử thì đội 5 vẫn gần như tất định, kết quả lại về 0% hoặc 100%.
  const r = mirrored(b, heroId, 'slot', cfg.teamSeeds, mine, i => [
    ...fill.map((u, k) => ({ ...u, bonus: jitterBonus(`${heroId}/${k}`, i, cfg.jitter) })),
    { heroId: mau.id, cell: slotCell(mau), level: cfg.level, star: cfg.star, bonus: jitterBonus(heroId, i, cfg.jitter) }
  ]);
  return { winRate: r.score, games: r.games };
}

/** Xếp ô theo vai: cận chiến (trừ sát thủ) hàng trước, sát thủ hàng giữa, đánh xa hàng sau; hàng đầy thì sang hàng gần nhất. */
export function placeTeam(ids: readonly string[], mc: Content, growth: Omit<UnitInput, 'heroId' | 'cell'>): UnitInput[] {
  const rowCells = [[1, 0, 2], [4, 3, 5], [7, 6, 8]];
  const rowOrder = [[0, 1, 2], [1, 0, 2], [2, 1, 0]];
  const used = new Set<number>();
  return ids.map(heroId => {
    const def = mc.heroes[heroId]!;
    const want = def.role === 'assassin' ? 1 : isMelee(def) ? 0 : 2;
    for (const r of rowOrder[want]!) {
      const c = rowCells[r]!.find(x => !used.has(x));
      if (c !== undefined) { used.add(c); return { heroId, cell: c, ...growth }; }
    }
    throw new Error('Đội quá 9 tướng');
  });
}

export interface Contribution { games: number; score: number; winRate: number }

/** Đội ngẫu nhiên: randomBattles trận, mỗi trận 10 tướng khác nhau ở maxStar sao có thức tỉnh. */
export function randomTeams(b: Bench, ids: readonly string[]): Record<string, Contribution> {
  const { mc, cfg } = b;
  const out: Record<string, Contribution> = Object.fromEntries(ids.map(id => [id, { games: 0, score: 0, winRate: 0 }]));
  if (ids.length < 10) return out;
  const rng = new Rng(hashSeed('random-teams', cfg.randomBattles));
  const growth = { level: cfg.level, star: cfg.maxStar, awakened: true };
  for (let i = 0; i < cfg.randomBattles; i++) {
    const pool = [...ids];
    const pick: string[] = [];
    for (let k = 0; k < 10; k++) pick.push(pool.splice(rng.int(pool.length), 1)[0]!);
    const left = placeTeam(pick.slice(0, 5), mc, growth);
    const right = placeTeam(pick.slice(5), mc, growth);
    const log = run(b, pick, { seed: rng.int(1e9), left: { units: left }, right: { units: right } });
    if (!log) continue;
    const s0 = sideScore(log, 0);
    for (const u of left) { out[u.heroId]!.games++; out[u.heroId]!.score += s0; }
    for (const u of right) { out[u.heroId]!.games++; out[u.heroId]!.score += 1 - s0; }
  }
  for (const c of Object.values(out)) c.winRate = c.games ? c.score / c.games : 0;
  return out;
}

// Báo cáo

export interface HeroRow {
  id: string;
  name: string;
  faction: string;
  role: Role;
  rarity: Rarity;
  duel: DuelStats;
  /** Tay đôi ở maxStar sao có thức tỉnh (mẫu cũng vậy nhưng không có upgrade, awakened): đo phần nâng cấp. */
  duelMax: number | null;
  team: number;
  random: Contribution;
  /** Điểm so ngưỡng theo MEASURE_BY_ROLE. */
  score: number;
  measure: 'duel' | 'team';
  /** Số trận sim ném lỗi có tướng này. */
  errors: number;
}

export interface RoleRow {
  role: Role;
  rarity: Rarity;
  heroes: number;
  /** Trung bình điểm của các tướng trong nhóm. */
  meanScore: number;
  /** Mẫu đấu mẫu: thời gian hạ trung bình, null nếu toàn hết giờ. */
  mauKillTime: number | null;
}

export interface BalanceReport {
  config: BalanceConfig;
  rows: HeroRow[];
  roles: RoleRow[];
  outliers: HeroRow[];
  battles: number;
  errors: Array<{ id: string; count: number; first: string }>;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, c) => a + c, 0) / xs.length : 0);

/**
 * Chạy các phép đo cho các tướng gacha (mặc định heroOrder). extras: false bỏ tay đôi maxStar sao và đội ngẫu nhiên, hai phép
 * đo chỉ để xem, không vào điểm (test ngưỡng dùng cách này cho nhanh, điểm vẫn y như script).
 */
export function runBalance(
  cfg: BalanceConfig = DEFAULT_CONFIG, ids: readonly string[] = heroOrder, base: Content = fullContent, opts: { extras?: boolean } = {}
): BalanceReport {
  const extras = opts.extras ?? true;
  const b = makeBench(cfg, base);
  const random = extras ? randomTeams(b, ids) : {};
  let battles = extras && ids.length >= 10 ? cfg.randomBattles : 0;
  const rows: HeroRow[] = ids.map(id => {
    const def = b.mc.heroes[id]!;
    const d = duel(b, id);
    const dm = extras ? duel(b, id, { star: cfg.maxStar, awakened: true }) : undefined;
    const team = teamSlot(b, id);
    battles += d.games + (dm?.games ?? 0) + team.games;
    const measure = MEASURE_BY_ROLE[def.role];
    return {
      id, name: def.name, faction: def.faction, role: def.role, rarity: def.rarity,
      duel: d, duelMax: dm?.winRate ?? null, team: team.winRate, random: random[id] ?? { games: 0, score: 0, winRate: 0 },
      score: measure === 'duel' ? d.winRate : team.winRate, measure, errors: 0
    };
  });
  const roles: RoleRow[] = [];
  for (const role of ROLES) {
    for (const rarity of RARITIES) {
      const group = rows.filter(r => r.role === role && r.rarity === rarity);
      if (!group.length) continue;
      const mauDuel = duel(b, templateId(role, rarity, group[0]!.faction));
      battles += mauDuel.games;
      roles.push({ role, rarity, heroes: group.length, meanScore: mean(group.map(r => r.score)), mauKillTime: mauDuel.killTime });
    }
  }
  for (const r of rows) r.errors = b.errors.get(r.id)?.count ?? 0;
  const outliers = rows.filter(r => r.score > cfg.high || r.score < cfg.low);
  const errors = [...b.errors].map(([id, e]) => ({ id, ...e })).sort((x, y) => y.count - x.count || x.id.localeCompare(y.id));
  return { config: cfg, rows, roles, outliers, battles, errors };
}

// In bảng

const pct = (x: number) => `${Math.round(x * 100)}%`;
const sec = (x: number | null) => (x === null ? '-' : x.toFixed(1));
const pad = (s: string | number, n: number) => String(s).padEnd(n);
const lpad = (s: string | number, n: number) => String(s).padStart(n);

export function formatRows(rows: readonly HeroRow[]): string {
  const head = `${pad('tướng', 24)}${pad('vai', 9)}${pad('bậc', 4)}${lpad('1v1', 5)}${lpad('hạ(s)', 7)}${lpad('sống(s)', 8)}${lpad('hết giờ', 8)}` +
    `${lpad('thay', 6)}${lpad('1v1 5*', 7)}${lpad('đội', 6)}${lpad('trận', 5)}${lpad('điểm', 6)}`;
  const lines = rows.map(r =>
    `${pad(r.id, 24)}${pad(r.role, 9)}${pad(r.rarity, 4)}${lpad(pct(r.duel.winRate), 5)}${lpad(sec(r.duel.killTime), 7)}${lpad(sec(r.duel.surviveTime), 8)}` +
    `${lpad(r.duel.timeouts, 8)}${lpad(pct(r.team), 6)}${lpad(r.duelMax === null ? '-' : pct(r.duelMax), 7)}${lpad(r.random.games ? pct(r.random.winRate) : '-', 6)}` +
    `${lpad(r.random.games, 5)}${lpad(pct(r.score) + (r.measure === 'team' ? 't' : 'd'), 6)}${r.errors ? `  lỗi sim ${r.errors}` : ''}`
  );
  return [head, ...lines].join('\n');
}

export function formatOutliers(rep: BalanceReport): string {
  if (!rep.outliers.length) return `Không tướng nào lệch ngưỡng ${pct(rep.config.low)} đến ${pct(rep.config.high)}.`;
  return [...rep.outliers]
    .sort((a, c) => c.score - a.score || a.id.localeCompare(c.id))
    .map(r => `  ${pad(r.id, 24)}${pad(r.role, 9)}${pad(r.rarity, 4)}${r.score > rep.config.high ? 'MẠNH' : 'YẾU '} ${lpad(pct(r.score), 4)} ` +
      `(${r.measure === 'duel' ? 'tay đôi' : 'thay người'}); 1v1 ${pct(r.duel.winRate)}, thay ${pct(r.team)}, hạ ${sec(r.duel.killTime)}s, sống ${sec(r.duel.surviveTime)}s`)
    .join('\n');
}

export function formatReport(rep: BalanceReport): string {
  const byScore = [...rep.rows].sort((a, c) => c.score - a.score || a.id.localeCompare(c.id));
  const byRandom = rep.rows.filter(r => r.random.games).sort((a, c) => c.random.winRate - a.random.winRate || a.id.localeCompare(c.id));
  const c = rep.config;
  const brief = (r: HeroRow, v: number) => `  ${pad(r.id, 24)}${pad(r.role, 9)}${pad(r.rarity, 4)}${lpad(pct(v), 5)}`;
  const out: string[] = [];
  out.push(`Cân bằng ${rep.rows.length} tướng, cấp ${c.level}, ${c.star} sao, tay đôi ${c.seeds} seed và thay người ${c.teamSeeds} seed mỗi bên, mẫu rung ±${pct(c.jitter)}, ${rep.battles} trận.`);
  out.push('Cột: 1v1 thắng mẫu cùng vai, bậc, phe; hạ(s) thời gian hạ được mẫu; sống(s) thời gian tướng sống; hết giờ: số trận 1v1 chạm 90 giây;');
  out.push(`thay: thắng khi thay mẫu trong đội 5; 1v1 5*: tay đôi ở ${c.maxStar} sao thức tỉnh (mẫu không có upgrade, awakened);`);
  out.push(`đội: tỷ lệ thắng ${c.randomBattles} trận đội ngẫu nhiên (${c.maxStar} sao thức tỉnh, có tính bậc), trận: số trận có mặt;`);
  out.push('điểm: số so ngưỡng, hậu tố d là tay đôi, t là thay người.');
  out.push('');
  out.push(formatRows(rep.rows));
  out.push('');
  out.push('Theo vai và bậc (điểm trung bình nên quanh 50%; cả vai lệch cùng chiều là do mẫu, sửa MAU_KIT):');
  for (const r of rep.roles) out.push(`  ${pad(r.role, 9)}${pad(r.rarity, 4)}${lpad(r.heroes, 3)} tướng, điểm trung bình ${lpad(pct(r.meanScore), 4)}, mẫu hạ mẫu ${sec(r.mauKillTime)}s`);
  out.push('');
  out.push('Top 5 mạnh nhất (điểm so mẫu cùng vai, bậc):');
  for (const r of byScore.slice(0, 5)) out.push(brief(r, r.score));
  out.push('Top 5 yếu nhất:');
  for (const r of byScore.slice(-5).reverse()) out.push(brief(r, r.score));
  if (byRandom.length) {
    out.push('Top 5 đóng góp đội ngẫu nhiên (tỷ lệ thắng, có tính bậc):');
    for (const r of byRandom.slice(0, 5)) out.push(brief(r, r.random.winRate));
    out.push('Top 5 đóng góp thấp nhất:');
    for (const r of byRandom.slice(-5).reverse()) out.push(brief(r, r.random.winRate));
  }
  out.push('');
  out.push(`Lệch ngưỡng (điểm trên ${pct(c.high)} hoặc dưới ${pct(c.low)}): ${rep.outliers.length} tướng`);
  out.push(formatOutliers(rep));
  if (rep.errors.length) {
    out.push('');
    out.push(`Lỗi sim (trận bị bỏ qua), ${rep.errors.length} tướng:`);
    for (const e of rep.errors) out.push(`  ${pad(e.id, 24)}${lpad(e.count, 4)} trận: ${e.first}`);
  }
  return out.join('\n');
}
