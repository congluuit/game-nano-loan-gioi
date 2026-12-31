// Đo chiêu Siêu Việt so với tuyệt kỹ, dùng chung cho test và script transcend.
// Hai cách đo:
//   1. Tĩnh: hệ số sát thương nhân số địch ước lượng, so với tuyệt kỹ đã nâng cấp (damageRatio).
//   2. Sim soi gương: đội 5 SSR 10 sao thức tỉnh cùng cấp, hai bên đúng cùng tướng cùng ô; bên ta tướng thử Siêu Việt 1, bên kia
//      chưa. Bên kia rung Máu, Công, Thủ, Tốc ±jitter mỗi seed để sim không ra 0% hay 100% vì chênh rất nhỏ, mỗi seed đánh cả hai
//      bên trái phải. Đo hai lần: "chiêu" tắt hệ số chỉ số transcendMult (chỉ còn chiêu thứ 4), "đủ" giữ hệ số thật. Trận pháp và
//      duyên giữ như thật vì hai bên giống nhau.
import { hashSeed, Rng, simulateBattle } from '@nxt/sim';
import type { BattleLog, Bonus, Content, Effect, HeroDef, TargetRule, UnitInput } from '@nxt/sim';
import { content as fullContent, heroOrder } from '../src';
import { placeTeam, sideScore } from './balance-lib';

/** Effects tuyệt kỹ ở 4 sao trở lên (UR luôn 10 sao): upgrade.effects nếu có, không thì nhân upgrade.mult vào damage. */
export function upgradedUlt(h: HeroDef): Effect[] {
  const u = h.ultimate!;
  if (u.upgrade?.effects) return u.upgrade.effects;
  const m = u.upgrade?.mult ?? 1;
  return u.effects.map(e => (e.kind === 'damage' ? { ...e, mult: e.mult * m } : e));
}

/** Số địch ước lượng mỗi luật mục tiêu trúng trong đội 5 người (thô, để so hệ số giữa hai chiêu). */
const REACH: Partial<Record<TargetRule, number>> = {
  allEnemies: 5, frontRow: 2.5, backRow: 2.5, column: 2, enemyColumn: 2, nearest3: 3, random3: 3, random2: 2, highestAtkEnemies2: 2
};

/**
 * Tổng hệ số sát thương nhân số địch ước lượng và số đòn. 'prev' lấy số địch của hiệu ứng trước; chí mạng chắc chắn tính 1,6.
 * Bỏ qua phần thưởng theo máu đã mất, xuyên thủ, theo chỉ số.
 */
export function damageWeight(effects: readonly Effect[]): number {
  let reach = 1;
  let sum = 0;
  for (const e of effects) {
    if ('target' in e && e.target !== 'prev') reach = REACH[e.target] ?? 1;
    // Nhóm kit: lướt xuyên hàng (Trương Liêu) trúng cả đường như một cột.
    if (e.kind === 'dashThrough') reach = REACH.column!;
    if (e.kind === 'damage') sum += e.mult * (e.hits ?? 1) * reach * (e.crit ? 1.6 : 1);
  }
  return sum;
}

/** Tỷ lệ sát thương chiêu Siêu Việt so với tuyệt kỹ đã nâng cấp; tuyệt kỹ không gây sát thương thì null. */
export function damageRatio(h: HeroDef): number | null {
  const ult = damageWeight(upgradedUlt(h));
  return ult > 0 && h.transcend ? damageWeight(h.transcend.effects) / ult : null;
}

/** Chữ ký bộ hiệu ứng (loại và luật mục tiêu, không theo thứ tự) để so hai chiêu có khác nhau không. */
export const effectShape = (effects: readonly Effect[]) =>
  effects.map(e => `${e.kind}:${'target' in e ? e.target : ''}`).sort().join('|');

// Sim soi gương

export interface TcConfig {
  /** Số đội ngẫu nhiên mỗi tướng thử. */
  teams: number;
  /** Số seed mỗi đội (mỗi seed hai trận đổi bên). */
  seeds: number;
  level: number;
  /** Biên rung chỉ số bên đối thủ. */
  jitter: number;
}

export const TC_CONFIG: TcConfig = { teams: 12, seeds: 3, level: 100, jitter: 0.05 };

export const ssrIds = (c: Content = fullContent) => heroOrder.filter(id => c.heroes[id]!.rarity === 'SSR' && c.heroes[id]!.transcend);

/** Nội dung có transcendMult toàn 1: Siêu Việt chỉ còn mở chiêu thứ 4. */
export function skillOnly(c: Content = fullContent): Content {
  return { ...c, progression: { ...c.progression, transcendMult: c.progression.transcendMult.map(() => 1) } };
}

/** Đội thử thứ j của tướng: tướng đó cộng 4 SSR khác chọn tất định. */
export function teamOf(heroId: string, j: number, pool: readonly string[]): string[] {
  const rng = new Rng(hashSeed('tc-team', heroId, j));
  const rest = pool.filter(id => id !== heroId);
  const out = [heroId];
  while (out.length < 5) out.push(rest.splice(rng.int(rest.length), 1)[0]!);
  return out;
}

function jitter(units: UnitInput[], key: string, i: number, d: number): UnitInput[] {
  const rng = new Rng(hashSeed('tc-jitter', key, i));
  return units.map(u => ({ ...u, bonus: (['hp', 'atk', 'def', 'spd'] as const).map((stat): Bonus => ({ stat, value: rng.range(-d, d) })) }));
}

/** Kết quả trận của một bên: sát thương, hồi máu và khiên do chiêu Siêu Việt và tuyệt kỹ của uid. */
interface Tally { tcCasts: number; tcOut: number; ultOut: number }

function tally(log: BattleLog, uid: string, t: Tally) {
  for (const e of log.events) {
    if (e.t !== 'impact' || e.actor !== uid || !(e.tc || e.ult)) continue;
    let sum = 0;
    for (const h of e.hits) {
      if (h.kind === 'damage') sum += h.amount + (h.absorbed ?? 0);
      else if (h.kind === 'heal' || h.kind === 'shield') sum += h.amount;
    }
    if (e.tc) { t.tcCasts++; t.tcOut += sum; } else t.ultOut += sum;
  }
}

export interface MirrorResult {
  /** Điểm trung bình bên có Siêu Việt (0..1, 0,5 là ngang). */
  score: number;
  games: number;
  /** Số lần tung chiêu Siêu Việt trung bình mỗi trận của các tướng thử. */
  casts: number;
  /** Sát thương cộng hồi máu, khiên của chiêu Siêu Việt so với của tuyệt kỹ, cùng tướng cùng trận. */
  vsUlt: number;
}

/**
 * Soi gương: đội ids hai bên như nhau; bên ta những tướng trong tc ở Siêu Việt 1. tag phân biệt seed giữa các phép đo.
 */
export function mirror(c: Content, ids: readonly string[], tc: ReadonlySet<string>, tag: string, cfg: TcConfig): MirrorResult {
  const growth = { level: cfg.level, star: 10, awakened: true };
  const base = placeTeam(ids, c, growth);
  const mine = base.map(u => (tc.has(u.heroId) ? { ...u, transcend: 1 } : u));
  const t: Tally = { tcCasts: 0, tcOut: 0, ultOut: 0 };
  let score = 0, games = 0;
  for (let i = 0; i < cfg.seeds; i++) {
    const theirs = jitter(base, tag, i, cfg.jitter);
    for (const side of [0, 1] as const) {
      const seed = hashSeed('tc', tag, i, side);
      const log = side === 0
        ? simulateBattle({ seed, left: { units: mine }, right: { units: theirs } }, c)
        : simulateBattle({ seed, left: { units: theirs }, right: { units: mine } }, c);
      score += sideScore(log, side);
      games++;
      for (const u of mine) if (tc.has(u.heroId)) tally(log, `${side === 0 ? 'L' : 'R'}${u.cell}`, t);
    }
  }
  return { score: score / games, games, casts: t.tcCasts / games / Math.max(1, tc.size), vsUlt: t.ultOut > 0 ? t.tcOut / t.ultOut : 0 };
}

export interface HeroTc {
  heroId: string;
  /** Chỉ chiêu thứ 4 (transcendMult tắt). */
  skill: MirrorResult;
  /** Siêu Việt 1 đủ (chiêu và hệ số chỉ số). */
  full: MirrorResult;
}

/** Gộp nhiều kết quả soi gương theo số trận. */
export function merge(rs: readonly MirrorResult[]): MirrorResult {
  const games = rs.reduce((s, r) => s + r.games, 0);
  const avg = (f: (r: MirrorResult) => number) => rs.reduce((s, r) => s + f(r) * r.games, 0) / Math.max(1, games);
  return { score: avg(r => r.score), games, casts: avg(r => r.casts), vsUlt: avg(r => r.vsUlt) };
}

/** Một tướng UR giữa 4 SSR, cfg.teams đội ngẫu nhiên. */
export function measureHero(heroId: string, cfg: TcConfig = TC_CONFIG, c: Content = fullContent): HeroTc {
  const pool = ssrIds(c);
  const only = skillOnly(c);
  const set = new Set([heroId]);
  const skill: MirrorResult[] = [], full: MirrorResult[] = [];
  for (let j = 0; j < cfg.teams; j++) {
    const ids = teamOf(heroId, j, pool);
    skill.push(mirror(only, ids, set, `${heroId}/${j}`, cfg));
    full.push(mirror(c, ids, set, `${heroId}/${j}`, cfg));
  }
  return { heroId, skill: merge(skill), full: merge(full) };
}

/** Cả đội UR (5 tướng Siêu Việt 1) so với cùng đội SSR 10 sao; n đội ngẫu nhiên. tc rỗng là mốc (phải quanh 0,5). */
export function measureTeams(n: number, cfg: TcConfig = TC_CONFIG, c: Content = fullContent, all = true) {
  const pool = ssrIds(c);
  const only = skillOnly(c);
  const skill: MirrorResult[] = [], full: MirrorResult[] = [];
  for (let j = 0; j < n; j++) {
    const ids = teamOf(pool[j % pool.length]!, 1000 + j, pool);
    const set = new Set(all ? ids : []);
    skill.push(mirror(only, ids, set, `team/${j}`, cfg));
    full.push(mirror(c, ids, set, `team/${j}`, cfg));
  }
  return { skill: merge(skill), full: merge(full) };
}
