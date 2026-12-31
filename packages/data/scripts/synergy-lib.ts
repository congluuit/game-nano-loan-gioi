// Đo thưởng phe (faction_synergy.json). Dùng chung cho scripts/synergy.ts (in bảng) và test synergy.test.ts.
// Cách đo: tướng SSR và SR (Tam Quốc, Thần Ma không có SSR đỡ đòn nên cần SR), cùng cấp, cùng sao, không trang bị. Đội đơn phe là 5 tướng SSR, SR của một phe rút
// ngẫu nhiên (có ít nhất một đỡ đòn), đối thủ là đội trộn rút ngẫu nhiên từ mọi phe theo cùng luật. Mỗi cặp đánh hai lượt đổi bên
// trái phải để triệt lợi thế bên phòng thủ khi hết giờ. Đo hai lần: có thưởng phe và tắt thưởng phe (content.synergy bỏ đi), hiệu
// số cho biết thưởng phe đẩy đội đơn phe lên bao nhiêu. Hai đội cùng bật TeamInput.synergy (như trận người thật). Khắc hệ vẫn bật nên đội đơn phe gặp phe khắc mình sẽ thua nặng hơn.
import { hashSeed, Rng, simulateBattle } from '@nxt/sim';
import type { Content, HeroDef, UnitInput } from '@nxt/sim';
import { arenaData, content, heroOrder } from '../src';

const MELEE_ROLES = new Set(['tank', 'warrior']);
const FRONT = [1, 0, 2];
const BACK = [7, 6, 8];
const MID = [4, 3, 5];

/** Xếp ô: đỡ đòn rồi chiến binh lên hàng trước, còn lại hàng sau, thừa thì hàng giữa. */
export function placeIds(ids: readonly string[], level: number, star: number): UnitInput[] {
  const defs = ids.map(id => content.heroes[id]!);
  const order = [...defs].sort((a, b) => rank(a) - rank(b));
  const front = [...FRONT], back = [...BACK], mid = [...MID];
  return order.map(d => {
    const cell = MELEE_ROLES.has(d.role) && front.length ? front.shift()! : back.length ? back.shift()! : front.length ? front.shift()! : mid.shift()!;
    return { heroId: d.id, cell, level, star };
  });
}
const rank = (d: HeroDef) => (d.role === 'tank' ? 0 : d.role === 'warrior' ? 1 : 2);

/** Tướng SSR và SR theo phe (bỏ R và UR để độ hiếm hai bên gần nhau). */
export const SSR_BY_FACTION: Readonly<Record<string, string[]>> = (() => {
  const out: Record<string, string[]> = {};
  for (const id of heroOrder) {
    const h = content.heroes[id]!;
    if (h.rarity !== 'SSR' && h.rarity !== 'SR') continue;
    (out[h.faction] ??= []).push(id);
  }
  return out;
})();

/** Đội đủ hình: ít nhất một đỡ đòn, ít nhất hai người cận chiến (đỡ đòn, chiến binh), tối đa một hồi máu. */
function fair(ids: readonly string[]): boolean {
  const roles = ids.map(id => content.heroes[id]!.role);
  return roles.includes('tank') && roles.filter(r => MELEE_ROLES.has(r)).length >= 2 && roles.filter(r => r === 'healer').length <= 1;
}

function pick(rng: Rng, pool: readonly string[], n: number): string[] {
  for (let tries = 0; tries < 400; tries++) {
    const copy = [...pool];
    const out: string[] = [];
    while (out.length < n && copy.length) out.push(copy.splice(rng.int(copy.length), 1)[0]!);
    if (fair(out)) return out;
  }
  return pool.slice(0, n);
}

export const monoTeam = (rng: Rng, faction: string) => pick(rng, SSR_BY_FACTION[faction]!, 5);
/** Đội trộn: không phe nào quá 2 người (đội Liên Quân thật sự). */
export function mixedTeam(rng: Rng): string[] {
  const all = Object.values(SSR_BY_FACTION).flat();
  for (let tries = 0; tries < 100; tries++) {
    const ids = pick(rng, all, 5);
    const counts = new Map<string, number>();
    for (const id of ids) counts.set(content.heroes[id]!.faction, (counts.get(content.heroes[id]!.faction) ?? 0) + 1);
    if ([...counts.values()].every(c => c <= 2)) return ids;
  }
  return pick(rng, all, 5);
}


export interface DuelOpts { level: number; star: number; arena?: boolean }

/** Tỷ lệ thắng của đội a trước đội b, hai lượt đổi bên. */
export function duel(a: readonly string[], b: readonly string[], seed: number, synergy: boolean, o: DuelOpts, c: Content = content): number {
  const ta = placeIds(a, o.level, o.star), tb = placeIds(b, o.level, o.star);
  const extra = o.arena ? { mode: 'arena' as const, modifiers: arenaData.modifiers, maxTime: 90 } : {};
  const w1 = simulateBattle({ seed, left: { units: ta, synergy }, right: { units: tb, synergy }, ...extra }, c).winner === 0 ? 1 : 0;
  const w2 = simulateBattle({ seed: seed + 1, left: { units: tb, synergy }, right: { units: ta, synergy }, ...extra }, c).winner === 1 ? 1 : 0;
  return (w1 + w2) / 2;
}

export interface FactionRow { faction: string; on: number; off: number }

/** Mỗi phe: tỷ lệ thắng đội đơn phe trước đội trộn, có và không có thưởng phe. */
export function monoVsMixed(samples: number, o: DuelOpts): FactionRow[] {
  return Object.keys(content.factions).map(f => {
    let on = 0, off = 0;
    for (let i = 0; i < samples; i++) {
      const rng = new Rng(hashSeed('syn', f, i));
      const a = monoTeam(rng, f), b = mixedTeam(rng);
      const seed = hashSeed('syn-seed', f, i);
      on += duel(a, b, seed, true, o);
      off += duel(a, b, seed, false, o);
    }
    return { faction: f, on: on / samples, off: off / samples };
  });
}

/** Bảng phe gặp phe (cùng thưởng phe), hàng là đội trái. */
export function monoVsMono(samples: number, o: DuelOpts): Record<string, Record<string, number>> {
  const fs = Object.keys(content.factions);
  const out: Record<string, Record<string, number>> = {};
  for (const a of fs) {
    out[a] = {};
    for (const b of fs) {
      if (a === b) continue;
      let w = 0;
      for (let i = 0; i < samples; i++) {
        const rng = new Rng(hashSeed('synmm', a, b, i));
        w += duel(monoTeam(rng, a), monoTeam(rng, b), hashSeed('synmm-seed', a, b, i), true, o);
      }
      out[a]![b] = w / samples;
    }
  }
  return out;
}
