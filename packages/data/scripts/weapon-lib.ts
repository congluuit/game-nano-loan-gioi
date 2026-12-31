// Bộ đo Binh Khí Bản Mệnh. Dùng chung cho scripts/weapon.ts (in bảng) và test/weapons-balance.test.ts.
// Hai phép đo, cả hai trên tiến trình mẫu WEAPON_SAMPLES (người không nạp ngày 30 và ngày 60, sao điển hình lúc đó):
//   - Lực chiến: lực chiến của chính tướng mang Binh Khí cấp lv (powerOf của unitStats trong đội của nó, đã có đồ, trận pháp, duyên)
//     chia lực chiến khi chưa có Binh Khí. Chỉ phần chỉ số đi vào lực chiến (nội tại thì không, như bộ 4 món và Bảo Vật). Cột "trần"
//     là cùng phép đo nhưng tướng không có đồ, trận pháp, duyên (phần trăm Binh Khí cộng vào nền nhỏ nhất nên tỷ lệ cao nhất).
//   - Trận: đội có một tướng mang Binh Khí +30 (chỉ số và nội tại) đánh chính đội đó không Binh Khí, versus của artifact-lib (rung
//     chỉ số bên kia, đổi bên). Mốc: chỉ tướng đó lên một sao. sao = chênh máu Binh Khí chia chênh máu lên một sao.
import { content, heroes, weaponData, weaponEffect } from '../src';
import type { Bonus, UnitInput } from '@nxt/sim';
import { powerOf, unitStats } from '@nxt/sim';
import { placeTeam } from './balance-lib';
import { gearBonus } from './campaign-lib';
import type { DaySample } from './campaign-lib';
import { TEAMS, versus } from './artifact-lib';
import type { Versus } from './artifact-lib';

/** Tiến trình mẫu khi Binh Khí đã đáng kể: ngày 30 (vừa mở món đầu, 5 sao) và ngày 60 (7 sao). Sao áp cho mọi SSR, UR. */
export const WEAPON_SAMPLES: readonly (DaySample & { weaponStar: number })[] = [
  { day: 30, chapter: 10, level: 100, star: { SSR: 5, SR: 5 }, awakened: { SSR: true, SR: true }, gear: { tier: 5, rarity: 'epic', plus: 10 }, weaponStar: 5, note: 'cấp 100, SSR 5 sao thức tỉnh, đồ bậc 5 Sử Thi +10' },
  { day: 60, chapter: 14, level: 140, star: { SSR: 7, SR: 7 }, awakened: { SSR: true, SR: true }, gear: { tier: 6, rarity: 'epic', plus: 12 }, weaponStar: 7, note: 'cấp 140, SSR 7 sao thức tỉnh, đồ bậc 6 Sử Thi +12' }
];

/** Tướng có Binh Khí (SSR, UR gacha). */
export const WEAPON_HEROES: readonly string[] = Object.values(heroes)
  .filter(h => !h.monster && weaponData.rarities.includes(h.rarity)).map(h => h.id);

/** Đội đo của tướng: đội đầu tiên trong TEAMS của artifact-lib có nó (bỏ đội mẫu). */
export function teamOf(heroId: string): string {
  return Object.keys(TEAMS).find(t => t !== 'mau' && TEAMS[t]!.includes(heroId))!;
}

/** Đội teamId ở mẫu s; starUp cộng sao cho tướng only (hoặc cả đội nếu không ghi); bare bỏ đồ. */
export function sampleOf(s: DaySample, teamId: string, opt: { starUp?: number; only?: string; bare?: boolean } = {}): UnitInput[] {
  const gear = !opt.bare && s.gear ? gearBonus(s.gear) : [];
  return placeTeam(TEAMS[teamId]!, content, { level: s.level }).map(u => {
    const r = content.heroes[u.heroId]!.rarity;
    const base = s.star[r] ?? (r === 'UR' ? s.star.SSR : undefined) ?? content.progression.starStart[r];
    const up = opt.only === undefined || opt.only === u.heroId ? (opt.starUp ?? 0) : 0;
    const aw = s.awakened[r] ?? (r === 'UR' ? s.awakened.SSR : undefined);
    return { ...u, star: base + up, ...(aw ? { awakened: true } : {}), bonus: [...gear] };
  });
}

/** Gắn Binh Khí cấp lv cho u (statsOnly: bỏ nội tại). */
export function withWeapon(u: UnitInput, lv: number, statsOnly = false): UnitInput {
  if (!(lv > 0)) return u;
  const fx = weaponEffect(u.heroId, content.heroes[u.heroId]!.role, lv);
  const passives = statsOnly ? [] : fx.passives;
  return { ...u, bonus: [...(u.bonus ?? []), ...fx.bonus], ...(passives.length ? { passives: [...(u.passives ?? []), ...passives] } : {}) };
}

/** Lực chiến của tướng heroId (trong đội team) khi mang Binh Khí lv chia khi không mang. bare: đội không đồ, không trận pháp, duyên. */
export function powerRatio(heroId: string, s: DaySample, lv: number = weaponData.maxLevel, bare = false): number {
  if (bare) {
    const u: UnitInput = { heroId, cell: 0, level: s.level, star: (s as { weaponStar?: number }).weaponStar ?? 5, awakened: true };
    return powerOf(unitStats(withWeapon(u, lv), [withWeapon(u, lv)], content)) / powerOf(unitStats(u, [u], content));
  }
  const team = sampleOf(s, teamOf(heroId));
  const i = team.findIndex(u => u.heroId === heroId);
  const mine = team.map((u, j) => (j === i ? withWeapon(u, lv) : u));
  return powerOf(unitStats(mine[i]!, mine, content)) / powerOf(unitStats(team[i]!, team, content));
}

/** Lực chiến tướng lên một sao chia hiện tại (mốc so sánh). */
export function starPowerRatio(heroId: string, s: DaySample): number {
  const team = sampleOf(s, teamOf(heroId));
  const up = sampleOf(s, teamOf(heroId), { starUp: 1, only: heroId });
  const i = team.findIndex(u => u.heroId === heroId);
  return powerOf(unitStats(up[i]!, up, content)) / powerOf(unitStats(team[i]!, team, content));
}

export interface WeaponRow {
  hero: string;
  role: string;
  team: string;
  /** Lực chiến +30 chia +0 theo mẫu (thứ tự WEAPON_SAMPLES), và bản trần. */
  power: number[];
  bare: number;
  /** Lực chiến lên một sao theo mẫu đầu. */
  starPower: number;
  /** Trận ở mẫu đầu: +30 đầy đủ, +30 chỉ chỉ số, lên một sao. */
  full?: Versus;
  stats?: Versus;
  star?: Versus;
}

export function weaponRow(heroId: string, seeds = 0, withStats = false): WeaponRow {
  const s = WEAPON_SAMPLES[0]!;
  const team = teamOf(heroId);
  const row: WeaponRow = {
    hero: heroId, role: heroes[heroId]!.role, team,
    power: WEAPON_SAMPLES.map(x => powerRatio(heroId, x)),
    bare: powerRatio(heroId, s, weaponData.maxLevel, true),
    starPower: starPowerRatio(heroId, s)
  };
  if (seeds > 0) {
    const base = sampleOf(s, team);
    const mine = (statsOnly: boolean) => base.map(u => (u.heroId === heroId ? withWeapon(u, weaponData.maxLevel, statsOnly) : u));
    const tag = `bk/${team}/${heroId}`;
    row.full = versus(tag, mine(false), base, seeds);
    row.star = versus(tag, sampleOf(s, team, { starUp: 1, only: heroId }), base, seeds);
    if (withStats) row.stats = versus(tag, mine(true), base, seeds);
  }
  return row;
}

/** Binh Khí bằng bao nhiêu lần lên một sao theo chênh máu (mốc quá nhỏ thì không chia). */
export function weaponStarEq(v: Versus, star: Versus): number {
  return star.margin > 0.02 ? v.margin / star.margin : NaN;
}

/** Tổng chỉ số (Bonus) cộng dồn của Binh Khí cấp lv theo vai role, để in. */
export function bonusLine(bs: readonly Bonus[]): string {
  return bs.map(b => `${b.stat} ${b.stat === 'rageGain' || b.stat === 'crit' || b.stat === 'dodge' ? `+${b.value}` : `${Math.round(b.value * 1000) / 10}%`}`).join(', ');
}

const pc = (v: number) => `${Math.round(v * 100)}%`;
const mg = (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}`;
const cell = (v?: Versus) => (v ? `${pc(v.score)} ${mg(v.margin)}`.padStart(9) : ''.padStart(9));
const eq = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '-');

export function formatRows(rows: readonly WeaponRow[]): string {
  const head = `tướng                  vai       đội    ${WEAPON_SAMPLES.map(s => `ngày ${s.day}`.padStart(8)).join(' ')}    trần  1 sao |  +30 trận   1 sao    sao${rows.some(r => r.stats) ? '  chỉ số' : ''}`;
  const lines = rows.map(r => `${r.hero.padEnd(22)} ${r.role.padEnd(9)} ${r.team.padEnd(6)} ${r.power.map(p => `x${p.toFixed(3)}`.padStart(8)).join(' ')} ${`x${r.bare.toFixed(3)}`.padStart(7)} ${`x${r.starPower.toFixed(3)}`.padStart(6)} |` +
    ` ${cell(r.full)} ${cell(r.star)} ${r.full && r.star ? eq(weaponStarEq(r.full, r.star)).padStart(6) : ''}${r.stats ? ` ${cell(r.stats)}` : ''}`);
  return ['lực chiến tướng +30 chia +0 (ngày 30, 60, trần không đồ) và lên 1 sao; trận: điểm, chênh máu ở ngày 30', head, ...lines].join('\n');
}
