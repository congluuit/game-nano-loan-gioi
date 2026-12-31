// Mê Cung mở rộng: ô Sự Kiện Chữ và Thanh Thám Hiểm. Số liệu maze_season.json, chữ text/maze.vi.json (seasons, events,
// eventFx) mục. Core quay kết quả bằng ctx.rng ở lệnh maze_event.
import { hashSeed, Rng } from '@nxt/sim';
import { modifierErrors } from './elite';
import { itemDef } from './items';
import type { Reward } from './items';
import { MAZE_NODE_KINDS, mazeData, mazeDataFor, mazeNode, mazeRelicById, mazeSeasonData, mazeText, validateMaze } from './maze';
import type { MazeData, MazeEventChoice, MazeEventDef, MazeEventFx, MazeNodeKind, MazeSeasonData } from './maze';

export const mazeEventById: Readonly<Record<string, MazeEventDef>> = Object.fromEntries(mazeSeasonData.events.map(e => [e.id, e]));

/** Tình huống của ô sự kiện thứ index trong lượt: hoán vị theo seed nên một lượt không gặp lại. */
export function mazeEventAt(seed: number, index: number): MazeEventDef {
  const list = [...mazeSeasonData.events];
  const rng = new Rng(hashSeed('maze-event', seed));
  for (let i = list.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list[index % list.length]!;
}

export interface MazeEventMember { hp: number; rage: number }

/**
 * Đội sau hiệu ứng fx (cùng thứ tự). Trừ máu dừng ở hpFloor, ai đang thấp hơn thì giữ nguyên; người ngã chỉ dậy bằng revive.
 */
export function mazeEventTeam<T extends MazeEventMember>(team: readonly T[], fx: MazeEventFx, floor = mazeSeasonData.event.hpFloor): T[] {
  const out = team.map(t => ({ ...t }));
  const up = out.filter(t => t.hp > 0);
  if (fx.hp && up.length) {
    const target = !fx.who ? up : [up.reduce((a, t) => ((fx.who === 'weak' ? t.hp < a.hp : t.hp > a.hp) ? t : a))];
    for (const t of target) {
      const to = fx.hp > 0 ? Math.min(1, t.hp + fx.hp) : Math.min(t.hp, Math.max(floor, t.hp + fx.hp));
      t.hp = Math.round(to * 10_000) / 10_000;
    }
  }
  if (fx.rage) for (const t of up) t.rage = Math.max(0, Math.min(100, t.rage + fx.rage));
  if (fx.revive) {
    const down = out.find(t => t.hp <= 0);
    if (down) { down.hp = fx.revive; down.rage = 0; }
  }
  return out;
}

/** Kết quả thứ mấy của lựa chọn với r trong [0, 1). */
export function mazeEventRoll(c: MazeEventChoice, r: number): number {
  let x = r * c.outcomes.reduce((a, o) => a + o.w, 0);
  for (let i = 0; i < c.outcomes.length; i++) if ((x -= c.outcomes[i]!.w) < 0) return i;
  return c.outcomes.length - 1;
}

// Chữ hệ quả

const fill = (tpl: string, v: Record<string, string | number>) => tpl.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all));

/** Một hiệu ứng thành câu ngắn. gold là thưởng ải đang đứng để đổi ra số Vàng. */
export function mazeEventFxLine(fx: MazeEventFx, gold: number): string {
  const t = mazeText.eventFx;
  const sign = (n: number) => (n < 0 ? '-' : '+');
  const pct = (n: number) => Math.round(Math.abs(n) * 100);
  const out: string[] = [];
  if (fx.loseRelic) out.push(t.loseRelic);
  if (fx.relic) out.push(fill(t.relic, { rarity: mazeText.rarity[`${fx.relic}`] }));
  if (fx.xu) out.push(fill(t.xu, { sign: sign(fx.xu), value: Math.abs(fx.xu) }));
  if (fx.gold) out.push(fill(t.gold, { value: Math.round(fx.gold * gold).toLocaleString('vi-VN') }));
  if (fx.hp) out.push(fill(fx.who === 'weak' ? t.hpWeak : fx.who === 'strong' ? t.hpStrong : t.hpAll, { sign: sign(fx.hp), pct: pct(fx.hp) }));
  if (fx.revive) out.push(fill(t.revive, { pct: pct(fx.revive) }));
  if (fx.rage) out.push(fill(t.rage, { sign: sign(fx.rage), value: Math.abs(fx.rage) }));
  if (fx.foeRage) out.push(fill(t.foeRage, { value: fx.foeRage }));
  const s = out.join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Các dòng hệ quả hiện trước khi chọn, nhiều kết quả thì kèm phần trăm. */
export function mazeEventLines(c: MazeEventChoice, gold: number): string[] {
  if (c.outcomes.length === 1) return [mazeEventFxLine(c.outcomes[0]!.fx, gold)];
  const total = c.outcomes.reduce((a, o) => a + o.w, 0);
  return c.outcomes.map(o => fill(mazeText.eventFx.odds, { pct: Math.round((o.w / total) * 100), fx: mazeEventFxLine(o.fx, gold) }));
}

// Thanh Thám Hiểm

export interface MazeExploreRun { seed: number; visited: readonly string[]; losses?: number; swept?: boolean; cleared: number }

/** Điểm tuần của lượt, suy từ các ô đã qua nên không thể cộng hai lần. Lượt quét tính theo đường mẫu. */
export function mazeExplorePoints(run: MazeExploreRun, d: MazeData = mazeData, s: MazeSeasonData = mazeSeasonData): number {
  const p = s.explore.points;
  if (run.swept) {
    const path = (Object.entries(d.sweep.path) as Array<[MazeNodeKind, number]>).reduce((a, [k, n]) => a + (p[k] ?? 0) * n, 0);
    return path * Math.min(run.cleared, d.floors);
  }
  let sum = (run.losses ?? 0) * s.explore.loss;
  for (const id of new Set(run.visited)) {
    const n = mazeNode(run.seed, id, d);
    if (n) sum += p[n.kind] ?? 0;
  }
  return sum;
}

/** Thưởng gộp của các mốc theo số thứ tự. */
export function mazeExploreReward(marks: readonly number[], s: MazeSeasonData = mazeSeasonData): Reward {
  const sum = new Map<string, number>();
  for (const i of marks) for (const r of s.explore.marks[i]?.reward ?? []) sum.set(r.item, (sum.get(r.item) ?? 0) + r.qty);
  return [...sum].map(([item, qty]) => ({ item, qty })) as Reward;
}

// Kiểm dữ liệu

export function validateMazeSeason(itemIds: ReadonlySet<string>, features: ReadonlySet<string>, s: MazeSeasonData = mazeSeasonData): string[] {
  const errs: string[] = [];
  const reward = (r: Reward, at: string) => {
    if (!r.length) errs.push(`${at}: thưởng rỗng`);
    for (const x of r) if (!itemIds.has(x.item) || !itemDef(x.item) || !(x.qty > 0)) errs.push(`${at}: thưởng ${x.item} sai`);
  };
  const base = new Set(mazeData.relics.map(r => r.id));
  const seen = new Set<string>();
  if (s.seasons.length < 2) errs.push('cần ít nhất 2 mùa');
  for (const x of s.seasons) {
    if (seen.has(x.id)) errs.push(`mùa ${x.id} trùng`);
    seen.add(x.id);
    if (x.relics.length !== 5) errs.push(`mùa ${x.id}: cần 5 di vật`);
    for (const r of x.relics) {
      if (base.has(r.id) || seen.has(`r:${r.id}`)) errs.push(`mùa ${x.id}: di vật ${r.id} trùng`);
      seen.add(`r:${r.id}`);
      for (const m of r.modifiers ?? []) errs.push(...modifierErrors(m, `di vật ${r.id}`));
    }
    if (!x.rules.length) errs.push(`mùa ${x.id}: thiếu luật tầng`);
    for (const m of [...x.rules, ...x.boss]) errs.push(...modifierErrors(m, `mùa ${x.id}`));
    if (!mazeText.seasons[x.id]) errs.push(`mùa ${x.id}: thiếu chữ`);
    else errs.push(...validateMaze(mazeDataFor(x.id), itemIds, features).map(e => `mùa ${x.id}: ${e}`));
  }
  reward(s.seasonBoss, 'seasonBoss');
  const ev = s.event;
  if (!(ev.hpFloor > 0 && ev.hpFloor < 0.5) || !(ev.relicFull > 0) || !(ev.foeRageMax < 100)) errs.push('event: số chung sai');
  const ids = new Set<string>();
  for (const e of s.events) {
    const at = `sự kiện ${e.id}`;
    if (ids.has(e.id)) errs.push(`${at} trùng`);
    ids.add(e.id);
    const tx = mazeText.events[e.id];
    if (!tx?.name || !tx.desc || tx.choices.length !== e.choices.length) { errs.push(`${at}: thiếu chữ`); continue; }
    if (e.choices.length < 2 || e.choices.length > 3) errs.push(`${at}: cần 2 đến 3 lựa chọn`);
    if (!e.choices.some(c => !c.cost && !c.need)) errs.push(`${at}: cần một lựa chọn không điều kiện`);
    e.choices.forEach((c, i) => {
      if (!tx.choices[i]!.label || tx.choices[i]!.results.length !== c.outcomes.length) errs.push(`${at}.${i}: chữ không khớp kết quả`);
      if (c.cost !== undefined && !(c.cost > 0)) errs.push(`${at}.${i}: giá sai`);
      for (const { w, fx } of c.outcomes) {
        if (!(w > 0) || !Object.keys(fx).length) errs.push(`${at}.${i}: kết quả rỗng`);
        if (fx.hp !== undefined && !(Math.abs(fx.hp) <= 0.5)) errs.push(`${at}.${i}: hp ngoài 0,5`);
        if (fx.foeRage !== undefined && !(fx.foeRage > 0 && fx.foeRage <= ev.foeRageMax)) errs.push(`${at}.${i}: foeRage sai`);
        if (fx.loseRelic && c.need !== 'relic') errs.push(`${at}.${i}: mất di vật mà không đòi có di vật`);
        if (fx.revive && c.need !== 'fallen') errs.push(`${at}.${i}: hồi sinh mà không đòi có người ngã`);
      }
    });
  }
  for (const id of Object.keys(mazeText.events)) if (!ids.has(id)) errs.push(`chữ sự kiện ${id} thừa`);
  for (const k of MAZE_NODE_KINDS) if (!((s.explore.points[k] ?? 0) > 0)) errs.push(`explore: ô ${k} thiếu điểm`);
  s.explore.marks.forEach((m, i) => {
    if (m.at <= (s.explore.marks[i - 1]?.at ?? 0)) errs.push(`explore: mốc ${m.at} không tăng`);
    reward(m.reward, `mốc ${m.at}`);
  });
  if (Object.keys(mazeRelicById).length !== base.size + s.seasons.length * 5) errs.push('id di vật bị trùng');
  return errs;
}
