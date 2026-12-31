// Đi Làm Lại: số liệu ở comeback.json, luật ở packages/core/src/features/comeback.ts, chữ ở text/comeback.vi.json.
import dataJson from './comeback.json';
import textJson from './text/comeback.vi.json';
import type { Reward } from './items';
import type { QuestGoto } from './quests';

export interface ComebackTask {
  id: string;
  /** Loại GameEvent của @nxt/core; filter so bằng với tags của sự kiện. */
  event: string;
  filter?: Record<string, string | number | boolean>;
  target: number;
  goto: QuestGoto;
}

export interface ComebackData {
  stage: number;
  awayDays: number;
  againDays: number;
  idle: { hoursPerDay: number; maxHours: number };
  boost: { days: number; pct: number };
  chain: { days: number; windowDays: number; tasks: ComebackTask[]; daily: Reward; final: Reward };
  call: { perWeek: number; returnDays: number; reward: Reward };
}

export const comebackData = dataJson as unknown as ComebackData;
/** Chữ của các thư core gửi. */
export const comebackMailText = textJson.mail;

const posInt = (n: unknown): boolean => Number.isInteger(n) && (n as number) > 0;

export function validateComeback(d: ComebackData, itemIds: readonly string[]): string[] {
  const errs: string[] = [];
  const reward = (r: Reward, where: string) => {
    if (!Array.isArray(r) || r.length === 0) { errs.push(`${where}: thưởng rỗng`); return; }
    for (const x of r) {
      if (!itemIds.includes(x.item)) errs.push(`${where}: không có vật phẩm ${x.item}`);
      if (!posInt(x.qty)) errs.push(`${where}: số lượng ${x.item} phải nguyên dương`);
    }
  };
  const nums: [string, unknown][] = [
    ['stage', d.stage], ['awayDays', d.awayDays], ['againDays', d.againDays], ['idle.hoursPerDay', d.idle.hoursPerDay], ['idle.maxHours', d.idle.maxHours],
    ['boost.days', d.boost.days], ['boost.pct', d.boost.pct], ['chain.days', d.chain.days], ['chain.windowDays', d.chain.windowDays],
    ['call.perWeek', d.call.perWeek], ['call.returnDays', d.call.returnDays]
  ];
  for (const [k, v] of nums) if (!posInt(v)) errs.push(`${k} phải nguyên dương`);
  if (d.chain.windowDays < d.chain.days) errs.push('chain.windowDays phải từ chain.days');
  if (d.againDays <= d.chain.windowDays) errs.push('againDays phải dài hơn chain.windowDays');
  const ids = new Set<string>();
  if (d.chain.tasks.length === 0) errs.push('chain.tasks rỗng');
  for (const t of d.chain.tasks) {
    if (!t.id || ids.has(t.id)) errs.push(`chain.tasks: id ${t.id} rỗng hay trùng`);
    ids.add(t.id);
    if (!t.event || !posInt(t.target)) errs.push(`chain.tasks ${t.id}: thiếu event hay target`);
  }
  reward(d.chain.daily, 'chain.daily');
  reward(d.chain.final, 'chain.final');
  reward(d.call.reward, 'call.reward');
  return errs;
}
