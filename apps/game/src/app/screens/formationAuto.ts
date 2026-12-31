// Tự xếp ("game mình chưa có áp dụng nhanh để tự xếp tướng").
// Hàm thuần, không đọc store: nhận danh sách tướng được phép (đã lọc đi công tác, chưa sở hữu, luật cấm) kèm lực chiến,
// trả danh sách ô cho lệnh set_lineup có sẵn của core. Không đổi core hay sim.
// Cách chọn: lấy những tướng lực chiến cao nhất tới số người tối đa; nếu cả đội toàn đánh xa mà có tướng cận chiến thì thay tướng
// yếu nhất bằng tướng cận chiến mạnh nhất (cần người đỡ đòn). Cách đứng: cận chiến lấp hàng trước (đỡ đòn trước, rồi chiến binh,
// sát thủ), đánh xa lấp hàng sau, thừa thì xuống hàng giữa, đúng thứ tự đặt nhanh của màn Xếp trận. Luật tầng tháp bắt xếp đúng
// trận pháp thì đứng vào một hình của trận đó trước (cận chiến ô hàng trước nhất, đánh xa ô hàng sau nhất).
// Màn Xếp trận gọi smartLineup (cuối file) chấm điểm tổ hợp theo thưởng phe, duyên, Hợp Kích, khắc địch, vai trò và đánh thử
// bằng sim; autoLineup giữ làm cách chọn đơn giản.

import { counterReport, simulateBattle, teamPower } from '@nxt/sim';
import type { Content, UnitInput } from '@nxt/sim';

export interface AutoPick {
  heroId: string;
  power: number;
  melee: boolean;
  /** Vai (tank, warrior, assassin, ...) để đỡ đòn đứng trước chiến binh. */
  role: string;
}

/** Thứ tự ô khi đặt nhanh: cận chiến lấp hàng trước (giữa trước), đánh xa lấp hàng sau, rồi tới hàng giữa. */
export const FRONT_FIRST = [1, 0, 2, 4, 3, 5, 7, 6, 8];
export const BACK_FIRST = [7, 6, 8, 4, 3, 5, 1, 0, 2];

const MELEE_ORDER: Record<string, number> = { tank: 0, warrior: 1, assassin: 2 };

export function autoLineup(pool: readonly AutoPick[], max: number, shapes: readonly (readonly number[])[] = []): { heroId: string; cell: number }[] {
  const n = Math.max(0, Math.min(max, pool.length));
  if (!n) return [];
  const byPower = [...pool].sort((a, b) => b.power - a.power || a.heroId.localeCompare(b.heroId));
  const team = byPower.slice(0, n);
  if (!team.some(p => p.melee)) {
    const melee = byPower.slice(n).find(p => p.melee);
    if (melee) team[team.length - 1] = melee;
  }
  return placeTeam(team, shapes);
}

/** Cách đứng của một đội đã chọn: trận pháp bắt buộc trước, cận chiến lấp hàng trước, đánh xa lấp hàng sau. */
export function placeTeam(team: readonly AutoPick[], shapes: readonly (readonly number[])[] = []): { heroId: string; cell: number }[] {
  const n = team.length;
  const melee = team.filter(p => p.melee).sort((a, b) => (MELEE_ORDER[a.role] ?? 3) - (MELEE_ORDER[b.role] ?? 3) || b.power - a.power);
  const ranged = team.filter(p => !p.melee).sort((a, b) => b.power - a.power);
  const used = new Set<number>();
  const out: { heroId: string; cell: number }[] = [];
  const put = (p: AutoPick, cell: number) => { used.add(cell); out.push({ heroId: p.heroId, cell }); };
  // Trận pháp bắt buộc: hình nhỏ nhất vừa số người, cận chiến vào ô hàng trước nhất của hình, đánh xa vào ô hàng sau nhất.
  const shape = [...shapes].filter(s => s.length <= n).sort((a, b) => a.length - b.length)[0];
  const queueM = [...melee], queueR = [...ranged];
  if (shape) {
    const cells = [...shape].sort((a, b) => a - b);
    while (cells.length) {
      // Còn cận chiến thì lấy ô trước nhất; hết cận chiến thì đánh xa lấy ô sau nhất.
      if (queueM.length) put(queueM.shift()!, cells.shift()!);
      else put(queueR.shift()!, cells.pop()!);
    }
  }
  for (const p of queueM) put(p, FRONT_FIRST.find(c => !used.has(c))!);
  for (const p of queueR) put(p, BACK_FIRST.find(c => !used.has(c))!);
  return out;
}

// Tự xếp thông minh
// Không chỉ lấy 5 tướng lực chiến cao nhất: chấm điểm mọi tổ hợp trong nhóm tướng mạnh nhất (tối đa SMART_POOL người, C(10, 5) =
// 252 tổ hợp, mỗi tổ hợp một lần teamPower nên rẻ). Điểm là lực chiến đội đã tính thưởng phe, duyên, trận pháp (unitStats của sim),
// cộng phần khắc đội địch, Hợp Kích, trừ khi thiếu hàng trước hay đỡ đòn. Biết đội địch thì đánh thử SMART_SIMS tổ hợp điểm cao nhất
// bằng sim (mỗi tổ hợp hai hạt giống), lấy tổ hợp thắng nhiều nhất, hòa thì máu còn lại nhiều nhất.


export const SMART_POOL = 10;
export const SMART_SIMS = 4;

export interface SmartOptions {
  pool: readonly AutoPick[];
  max: number;
  shapes?: readonly (readonly number[])[];
  content: Content;
  /** Dựng UnitInput đầy đủ (cấp, sao, trang bị) cho một cách xếp, như lineupInput của store. */
  makeInput: (slots: readonly { heroId: string; cell: number }[]) => UnitInput[];
  /** Đội địch đã biết (ải, tầng tháp, boss). Rỗng thì không tính khắc và không đánh thử. */
  enemy?: readonly UnitInput[];
  /** Cặp Hợp Kích (heroes của từng cặp) để cộng điểm khi đủ đôi. */
  combos?: readonly (readonly string[])[];
  /** Đánh thử bằng sim (mặc định có khi biết địch). */
  simulate?: boolean;
}

export interface SmartResult {
  slots: { heroId: string; cell: number }[];
  /** Lý do chọn ngắn gọn để báo người chơi (thưởng phe, khắc, Hợp Kích). */
  reasons: string[];
}

function combos<T>(arr: readonly T[], k: number): T[][] {
  const out: T[][] = [];
  const pick: T[] = [];
  const go = (start: number) => {
    if (pick.length === k) { out.push([...pick]); return; }
    for (let i = start; i <= arr.length - (k - pick.length); i++) { pick.push(arr[i]!); go(i + 1); pick.pop(); }
  };
  go(0);
  return out;
}

/** Điểm một đội đã xếp ô: lực chiến (có thưởng phe, duyên, trận pháp), khắc địch, Hợp Kích, vai trò. */
export function smartScore(team: readonly AutoPick[], input: UnitInput[], o: SmartOptions): number {
  // Lực chiến có thưởng phe (phe người chơi luôn có TeamInput.synergy), lực chiến hiện ở các màn thì không tính.
  let score = teamPower(input, o.content, true);
  const roles = team.map(p => p.role);
  if (!team.some(p => p.melee)) score *= 0.7;
  else if (!roles.includes('tank')) score *= 0.94;
  if (roles.filter(r => r === 'healer').length > 1) score *= 0.92;
  if (o.enemy?.length) {
    const cr = counterReport(input, o.enemy, o.content);
    score *= 1 + 0.03 * (cr.edge - cr.risk) / Math.max(1, o.enemy.length);
  }
  const ids = new Set(team.map(p => p.heroId));
  const pairs = (o.combos ?? []).filter(c => c.every(id => ids.has(id))).length;
  score *= 1 + 0.04 * pairs;
  return score;
}

export function smartLineup(o: SmartOptions): SmartResult {
  const n = Math.max(0, Math.min(o.max, o.pool.length));
  if (!n) return { slots: [], reasons: [] };
  const top = [...o.pool].sort((a, b) => b.power - a.power || a.heroId.localeCompare(b.heroId)).slice(0, Math.max(n, SMART_POOL));
  const scored = combos(top, n).map(team => {
    const slots = placeTeam(team, o.shapes);
    const input = o.makeInput(slots);
    return { team, slots, input, score: smartScore(team, input, o) };
  }).sort((a, b) => b.score - a.score);
  let best = scored[0]!;
  const enemy = o.enemy ?? [];
  if (enemy.length && o.simulate !== false && scored.length > 1) {
    let bestKey = -1;
    for (const c of scored.slice(0, SMART_SIMS)) {
      let wins = 0, hp = 0;
      for (const seed of [11, 29]) {
        const log = simulateBattle({ seed, left: { units: c.input, synergy: true }, right: { units: [...enemy], synergy: true } }, o.content);
        if (log.winner === 0) wins++;
        const mine = log.units.filter(u => u.side === 0 && !u.spawn);
        hp += mine.reduce((s, u) => s + (log.finalHp[u.uid] ?? 0) / Math.max(1, u.maxHp), 0) / Math.max(1, mine.length);
      }
      const key = wins * 10 + hp;
      if (key > bestKey) { bestKey = key; best = c; }
    }
  }
  return { slots: best.slots, reasons: smartReasons(best.input, o) };
}

function smartReasons(input: UnitInput[], o: SmartOptions): string[] {
  const out: string[] = [];
  const syn = o.content.synergy;
  if (syn) {
    const counts = new Map<string, number>();
    for (const u of input) {
      const f = o.content.heroes[u.heroId]?.faction;
      if (f && o.content.factions[f]) counts.set(f, (counts.get(f) ?? 0) + 1);
    }
    for (const [f, c] of counts) {
      const tier = [...(syn.factions[f]?.tiers ?? [])].reverse().find(t => t.n <= c);
      if (tier) out.push(`${syn.factions[f]!.name} ${c} tướng ${o.content.factions[f]!.name}`);
    }
    if (!out.length) {
      const tier = [...syn.mixed.tiers].reverse().find(t => t.n <= counts.size);
      if (tier) out.push(`${syn.mixed.name} ${counts.size} phe`);
    }
  }
  if (o.enemy?.length) {
    const cr = counterReport(input, o.enemy, o.content);
    if (cr.edge > cr.risk) out.push(`khắc ${cr.marks.filter(m => m.beats.length).length} tướng địch`);
  }
  const ids = new Set(input.map(u => u.heroId));
  const pairs = (o.combos ?? []).filter(c => c.every(id => ids.has(id))).length;
  if (pairs) out.push(`${pairs} cặp Hợp Kích`);
  return out;
}

// Tự xếp ba đội

/** Số vòng đổi người tối đa, thường dừng sớm hơn nhiều vì hết cách đổi có lợi. */
const MULTI_PASSES = 24;

/**
 * Chia ba đội sao cho đội yếu nhất mạnh nhất có thể (điểm smartScore), không trùng tướng. Rải người đỡ đòn mỗi đội một người, phần còn lại
 * vào đội đang yếu, rồi đổi từng cặp (cả với tướng ngoài đội) chừng nào đội yếu nhất còn khá lên. Đội mạnh đứng trước.
 */
export function smartTeams(o: SmartOptions, count = 3): SmartResult['slots'][] {
  if (o.pool.length < count) return [];
  const all = [...o.pool].sort((a, b) => b.power - a.power || a.heroId.localeCompare(b.heroId));
  const n = Math.min(all.length, count * o.max);
  const picked = all.slice(0, n);
  const bench = all.slice(n);
  for (let need = count - picked.filter(p => p.melee).length; need > 0; need--) {
    const at = bench.findIndex(p => p.melee);
    if (at < 0) break;
    const out = picked.map(p => !p.melee).lastIndexOf(true);
    [picked[out], bench[at]] = [bench[at]!, picked[out]!];
  }
  const cache = new Map<string, number>();
  const score = (team: readonly AutoPick[]): number => {
    const key = team.map(p => p.heroId).sort().join();
    let v = cache.get(key);
    if (v === undefined) cache.set(key, v = smartScore(team, o.makeInput(placeTeam(team)), o));
    return v;
  };
  const teams: AutoPick[][] = Array.from({ length: count }, () => []);
  const cap = (i: number) => Math.floor(n / count) + (i < n % count ? 1 : 0);
  const front = [...picked].filter(p => p.melee).sort((a, b) => (MELEE_ORDER[a.role] ?? 3) - (MELEE_ORDER[b.role] ?? 3) || b.power - a.power).slice(0, count);
  front.forEach((p, i) => teams[i]!.push(p));
  const sum = (t: readonly AutoPick[]) => t.reduce((s, p) => s + p.power, 0);
  for (const p of picked.filter(x => !front.includes(x)).sort((a, b) => b.power - a.power || a.heroId.localeCompare(b.heroId))) {
    const open = teams.filter((t, i) => t.length < cap(i));
    open.reduce((a, b) => (sum(b) < sum(a) ? b : a)).push(p);
  }
  for (let pass = 0; pass < MULTI_PASSES; pass++) {
    const pts = teams.map(score);
    const weak = pts.indexOf(Math.min(...pts));
    let best: { gain: number; apply: () => void } | null = null;
    const others: { list: AutoPick[]; pts: number }[] = teams.flatMap((t, i) => (i === weak ? [] : [{ list: t, pts: pts[i]! }]));
    for (const other of [...others, { list: bench.slice(0, SMART_POOL), pts: Infinity }]) {
      other.list.forEach((q, j) => teams[weak]!.forEach((p, i) => {
        const mine = teams[weak]!.map((x, k) => (k === i ? q : x));
        const a = score(mine);
        if (a <= pts[weak]!) return;
        const b = other.pts === Infinity ? Infinity : score(other.list.map((x, k) => (k === j ? p : x)));
        const gain = Math.min(a, b) - pts[weak]!;
        if (gain > 1e-6 && (!best || gain > best.gain)) {
          best = { gain, apply: () => { teams[weak]![i] = q; if (other.pts === Infinity) bench[j] = p; else other.list[j] = p; } };
        }
      }));
    }
    if (!best) break;
    (best as { apply: () => void }).apply();
  }
  return teams.sort((a, b) => score(b) - score(a)).map(t => placeTeam(t));
}
