// Luật ngày: Săn Boss và Phó bản trước đây chỉ khác nhau chỉ số; nay mỗi thứ trong tuần game một luật
// trận (modifiers của sim) và có thể cộng chỉ số cho tướng phe ta đúng vai hay đúng phe (boost). Số liệu ở day_rules.json.
//   - Thứ: weekdayOf(ngày game YYYY-MM-DD), 0 là thứ Hai (như bossWeekday).
//   - Săn Boss lấy theo ngày của lượt (boss.run.day), Phó bản theo ngày game lúc mở phiên (BattleSession.at) nên client và
//     server dựng cùng trận (core battle.ts).
//   - applyDayRule(units, rule): cộng boost vào UnitInput.bonus của tướng hợp vai, phe (không đụng tướng khác).
import type { Bonus, HeroDef, Modifier, Role, UnitInput } from '@nxt/sim';
import { gameDayKey } from './game-time';
import type { GameDaily } from './game-time';
import dayRulesJson from './day_rules.json';

export interface DayRuleBoost {
  role?: Role;
  faction?: string;
  bonus: Bonus[];
}

export interface DayRule {
  id: string;
  name: string;
  /** Câu luật hiện trước trận. */
  desc: string;
  modifiers?: Modifier[];
  boost?: DayRuleBoost[];
}

export interface DayRulesData {
  boss: DayRule[];
  dungeon: DayRule[];
}

export const dayRulesData = dayRulesJson as unknown as DayRulesData;

export type DayRuleMode = keyof DayRulesData;

/** Thứ trong tuần của ngày game day (YYYY-MM-DD), 0 là thứ Hai; ngày hỏng thì 0. */
export function weekdayOf(day: string): number {
  const t = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(t)) return 0;
  return (new Date(t).getUTCDay() + 6) % 7;
}

/** Luật của chế độ mode vào ngày game day. */
export function dayRuleOf(mode: DayRuleMode, day: string, d: DayRulesData = dayRulesData): DayRule | null {
  const list = d[mode];
  return list?.length ? list[weekdayOf(day) % list.length] ?? null : null;
}

/** Luật của chế độ mode lúc now (ms), theo mốc reset ngày daily. */
export function dayRuleAt(mode: DayRuleMode, now: number, daily: GameDaily, d: DayRulesData = dayRulesData): DayRule | null {
  return dayRuleOf(mode, gameDayKey(now, daily), d);
}

/** Tướng def có hợp một boost không. */
export const boostFits = (b: DayRuleBoost, def: HeroDef | undefined): boolean =>
  !!def && (b.role === undefined || def.role === b.role) && (b.faction === undefined || def.faction === b.faction);

/** Đội phe ta sau khi cộng boost của luật (mảng mới, UnitInput mới cho tướng được cộng). */
export function applyDayRule(units: readonly UnitInput[], rule: DayRule | null, heroes: Readonly<Record<string, HeroDef>>): UnitInput[] {
  if (!rule?.boost?.length) return [...units];
  return units.map(u => {
    const add = rule.boost!.filter(b => boostFits(b, heroes[u.heroId])).flatMap(b => b.bonus);
    return add.length ? { ...u, bonus: [...(u.bonus ?? []), ...add] } : u;
  });
}

/** Lỗi dữ liệu luật ngày (rỗng là hợp lệ): đủ 7 ngày, id không trùng, chữ có, boost có vai hay phe. */
export function validateDayRules(d: DayRulesData, factions: readonly string[]): string[] {
  const errs: string[] = [];
  const roles = ['tank', 'warrior', 'assassin', 'mage', 'support', 'healer', 'control'];
  for (const mode of ['boss', 'dungeon'] as const) {
    const list = d[mode];
    if (!Array.isArray(list) || list.length !== 7) errs.push(`${mode}: cần đúng 7 luật (thứ Hai tới Chủ Nhật)`);
    const ids = new Set<string>();
    for (const r of list ?? []) {
      if (ids.has(r.id)) errs.push(`${mode}: id trùng ${r.id}`);
      ids.add(r.id);
      if (!r.name || !r.desc) errs.push(`${r.id}: thiếu tên hay câu luật`);
      for (const b of r.boost ?? []) {
        if (b.role === undefined && b.faction === undefined) errs.push(`${r.id}: boost cần vai hoặc phe`);
        if (b.role !== undefined && !roles.includes(b.role)) errs.push(`${r.id}: vai lạ ${b.role}`);
        if (b.faction !== undefined && !factions.includes(b.faction)) errs.push(`${r.id}: phe lạ ${b.faction}`);
        if (!b.bonus.length || b.bonus.some(x => !Number.isFinite(x.value) || x.value === 0 || Math.abs(x.value) > 0.5)) errs.push(`${r.id}: bonus cần khác 0, tối đa 50%`);
      }
    }
  }
  return errs;
}
