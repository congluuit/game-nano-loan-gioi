// Chọn mục tiêu: địch, đồng đội, luật TargetRule của hiệu ứng. Khiêu khích, mê hoặc, ẩn thân (status.ts) đổi tập địch ở đây:
//   foesOf: địch mà u đang nhắm được (core, movement dùng để chọn, đuổi, tự vệ). Bị khiêu khích thì chỉ còn kẻ khiêu khích;
//   bị mê hoặc thì là đồng đội của chính u (không còn ai thì như thường, mê hoặc đè khiêu khích); địch ẩn thân bị bỏ qua
//   trừ khi mọi địch còn lại đều ẩn thân. Nhờ vậy foesOf không bao giờ rỗng khi còn địch.
//   resolveTargets: tập địch của hiệu ứng không bị khiêu khích thu hẹp (đòn lan vẫn lan), nhưng luật 'front' (và các luật lấy
//   mục tiêu chính) buộc về kẻ khiêu khích. Đòn thường bắt đầu lúc đang bị mê hoặc thì đánh đồng đội; tuyệt kỹ thì không.
import { colOf, rowOf } from '../formation';
import type { TargetRule } from '../types';
import type { Battle } from './core';
import type { SimUnit } from './state';
import {
  ATTACK_RANGE, BLAST_RADIUS, CLEAVE_RADIUS, FIELD, LINE_LENGTH, LINE_WIDTH, TAUNT_BONUS, dist
} from './constants';
import { isCharmed, isStealthed, taunterOf } from './status';

/** Bỏ địch ẩn thân, trừ khi tất cả đều ẩn thân. */
function visible(pool: SimUnit[], now: number): SimUnit[] {
  if (!pool.some(f => isStealthed(f, now))) return pool;
  const shown = pool.filter(f => !isStealthed(f, now));
  return shown.length ? shown : pool;
}

/**
 * Nội tại targetedLast (Lục Tốn): trong thời gian của nội tại, bỏ những địch mang nó khỏi tập để chọn, trừ khi chỉ còn
 * họ. passives.ts đặt b.mem.k_shy là giây hết hạn muộn nhất; trận không có nội tại này thì trả nguyên pool.
 */
export function shy(b: Battle, pool: SimUnit[]): SimUnit[] {
  const until = b.mem.k_shy;
  if (!until || b.time >= until) return pool;
  const now = b.time;
  const isShy = (f: SimUnit) => {
    if (!f.passives.length || f.temp || f.gate) return false;
    for (const p of f.passives) if (p.kind === 'targetedLast' && now < p.seconds) return true;
    return false;
  };
  if (!pool.some(isShy)) return pool;
  const rest = pool.filter(f => !isShy(f));
  return rest.length ? rest : pool;
}

/**
 * Địch mà u đang nhắm được (đơn vị tạm phe kia cũng tính, để bù nhìn hút đòn được). Khiêu khích, mê hoặc, ẩn thân như đầu file.
 */
export function foesOf(b: Battle, u: SimUnit) {
  const now = b.time;
  if (u.statuses.length) {
    const own = charmPool(b, u, now);
    if (own) return own;
    const t = taunterOf(u, now);
    if (t) return [t];
  }
  return shy(b, visible(b.units.filter(x => x.alive && x.side !== u.side), now));
}

/**
 * Bị mê hoặc: đồng đội còn sống của u (trừ u). Không bị mê hoặc, hoặc không còn đồng đội nào khác, thì null (đánh địch như
 * thường, chỉ không tung tuyệt kỹ), để foesOf không bao giờ rỗng khi còn địch.
 */
function charmPool(b: Battle, u: SimUnit, now: number): SimUnit[] | null {
  if (!isCharmed(u, now)) return null;
  const own = b.units.filter(x => x.alive && x.side === u.side && x !== u);
  return own.length ? visible(own, now) : null;
}
/** Đồng đội còn sống của u, không tính Cổng (hồi máu, buff không nhắm Cổng). */
export function alliesOf(b: Battle, u: SimUnit) { return b.units.filter(x => x.alive && x.side === u.side && !x.gate); }

export function nearest(u: { x: number; y: number }, pool: SimUnit[]): SimUnit | undefined {
  let best: SimUnit | undefined, bd = Infinity;
  for (const f of pool) {
    const d = dist(u, f);
    if (d < bd - 1e-6) { bd = d; best = f; }
  }
  return best;
}

/** Địch sâu nhất phía sau đội kia (xa đường giữa sân nhất). */
export function backmost(pool: SimUnit[]): SimUnit | undefined {
  let best: SimUnit | undefined, bs = -Infinity;
  for (const f of pool) {
    const s = f.side === 1 ? -f.y : f.y;
    if (s > bs + 1e-6) { bs = s; best = f; }
  }
  return best;
}

export const ratio = (u: SimUnit) => u.hp / u.maxHp;

export function lowest(pool: SimUnit[]) { return [...pool].sort((a, b) => ratio(a) - ratio(b) || a.index - b.index)[0]; }

/** Địch gần nhất, nhưng tướng đỡ đòn được tính gần hơn TAUNT_BONUS: đỡ đòn đứng trước hút cận chiến địch về mình. */
export function taunted(u: SimUnit, pool: SimUnit[]): SimUnit | undefined {
  let best: SimUnit | undefined, bd = Infinity;
  for (const f of pool) {
    const d = dist(u, f) - (f.def.role === 'tank' ? TAUNT_BONUS : 0);
    if (d < bd - 1e-6) { bd = d; best = f; }
  }
  return best;
}

export function randomN(b: Battle, pool: SimUnit[], n: number): SimUnit[] {
  const copy = [...pool];
  const out: SimUnit[] = [];
  while (copy.length && out.length < n) out.push(copy.splice(b.rng.int(copy.length), 1)[0]!);
  return out;
}

/** Cột (0..2) có tâm gần x nhất. */
function columnAt(x: number): number {
  let best = 0;
  for (let c = 1; c < FIELD.cols.length; c++) if (Math.abs(x - FIELD.cols[c]!) < Math.abs(x - FIELD.cols[best]!)) best = c;
  return best;
}

/** Mục tiêu của đòn thường. Khiêu khích đã thu foesOf về kẻ khiêu khích; mê hoặc thì đánh đồng đội gần nhất. */
export function pickTarget(b: Battle, u: SimUnit): SimUnit | null {
  const foes = foesOf(b, u);
  if (!foes.length) return null;
  if (isCharmed(u, b.time)) return nearest(u, foes) ?? null;
  const e0 = u.skills.basic.effects[0]!;
  const rule = 'target' in e0 ? e0.target : 'front';
  if (u.melee) {
    switch (rule) {
      case 'back': case 'backRow': return backmost(foes) ?? null;
      case 'lowestHpEnemy': return lowest(foes) ?? null;
      default: return taunted(u, foes) ?? null;
    }
  }
  // Đánh xa chỉ với tới địch trong tầm, nên hàng trước đỡ đạn cho hàng sau tới khi ngã.
  const inRange = foes.filter(f => dist(u, f) <= ATTACK_RANGE);
  if (!inRange.length) return nearest(u, foes) ?? null;
  switch (rule) {
    case 'back': case 'backRow': return backmost(inRange) ?? null;
    case 'lowestHpEnemy': return lowest(inRange) ?? null;
    case 'random1': case 'random2': case 'random3': return b.rng.pick(inRange);
    default: return nearest(u, inRange) ?? null;
  }
}

/** Danh sách mục tiêu của một hiệu ứng trong chiêu. primary là mục tiêu lúc ra đòn, prev là mục tiêu của hiệu ứng trước. */
export function resolveTargets(b: Battle, u: SimUnit, rule: TargetRule, prev: SimUnit[], primary: SimUnit | null, ult: boolean): SimUnit[] {
  const now = b.time;
  let foes = visible(b.units.filter(x => x.alive && x.side !== u.side), now);
  let allies = alliesOf(b, u);
  let forced: SimUnit | null = null;
  if (u.statuses.length) {
    // Đòn thường bắt đầu lúc đang bị mê hoặc (mục tiêu chính cùng phe, hoặc hiệu ứng nội tại) thì hai phe đổi vai.
    const own = !ult && (!primary || primary.side === u.side) ? charmPool(b, u, now) : null;
    if (own) {
      allies = foes;
      foes = own;
    } else {
      forced = taunterOf(u, now);
    }
  }
  const isFoe = (x: SimUnit | null): x is SimUnit => !!x && x.alive && foes.includes(x);
  // Chiêu đơn mục tiêu chọn trong pick (targetedLast); đòn lan vẫn tính trên foes.
  const pick = shy(b, foes);
  const main = forced ?? (isFoe(primary) ? primary : nearest(u, pick));
  // Đòn thường ngẫu nhiên đã chọn mục tiêu trong tầm lúc ra đòn (đạn bay tới đó), không bốc lại.
  if (rule === 'random1' && !ult && isFoe(primary)) return [primary];
  const around = (c: SimUnit | undefined, r: number) => (c ? foes.filter(f => dist(f, c) <= r) : []);
  const byDist = (pool: SimUnit[]) => [...pool].sort((a, c) => dist(u, a) - dist(u, c) || a.index - c.index);
  const byRatio = (pool: SimUnit[]) => [...pool].sort((a, c) => ratio(a) - ratio(c) || a.index - c.index);
  switch (rule) {
    case 'front': return main ? [main] : [];
    case 'back': { const t = isFoe(primary) ? primary : backmost(pick); return t ? [t] : []; }
    case 'frontRow': return around(main, CLEAVE_RADIUS);
    case 'backRow': return around(backmost(pick), BLAST_RADIUS);
    case 'column': {
      if (!main) return [];
      const dx = main.x - u.x, dy = main.y - u.y, L = Math.sqrt(dx * dx + dy * dy) || 1;
      const ux = dx / L, uy = dy / L;
      return foes.filter(f => {
        const px = f.x - u.x, py = f.y - u.y;
        const along = px * ux + py * uy;
        return along >= -20 && along <= LINE_LENGTH && Math.abs(-px * uy + py * ux) <= LINE_WIDTH;
      });
    }
    case 'allEnemies': return foes;
    case 'lowestHpEnemy': return pick.length ? [lowest(pick)!] : [];
    case 'random1': return randomN(b, pick, 1);
    case 'random2': return randomN(b, foes, 2);
    case 'random3': return randomN(b, foes, 3);
    case 'self': return u.alive ? [u] : [];
    case 'allAllies': return allies;
    case 'lowestHpAlly': return allies.length ? [lowest(allies)!] : [];
    case 'prev': return prev.filter(p => p.alive);
    case 'nearest3': return byDist(foes).slice(0, 3);
    case 'highestAtkEnemy': {
      let best: SimUnit | undefined, ba = -Infinity;
      for (const f of pick) { const a = b.stat(f, 'atk'); if (a > ba) { ba = a; best = f; } }
      return best ? [best] : [];
    }
    case 'lastAttacker': return isFoe(u.lastAttacker) ? [u.lastAttacker] : main ? [main] : [];
    case 'enemyColumn': {
      const c = colOf(u.cell);
      const inCol = foes.filter(f => columnAt(f.x) === c);
      return inCol.length ? inCol : main ? [main] : [];
    }
    case 'allyColumn': return allies.filter(a => colOf(a.cell) === colOf(u.cell));
    case 'allyRow': return allies.filter(a => rowOf(a.cell) === rowOf(u.cell));
    case 'allyBehind': {
      let best: SimUnit | undefined;
      for (const a of allies) {
        if (a === u || colOf(a.cell) !== colOf(u.cell) || rowOf(a.cell) <= rowOf(u.cell)) continue;
        if (!best || rowOf(a.cell) < rowOf(best.cell)) best = a;
      }
      return best ? [best] : [];
    }
    case 'lowestHpAllies3': return byRatio(allies).slice(0, 3);
    case 'lowestHpAllies2': return byRatio(allies).slice(0, 2);
    case 'highestAtkEnemies2': {
      // Chọn trong pick trước (targetedLast nhắm sau cùng), thiếu thì bù bằng các địch còn lại.
      const byAtk = (pool: SimUnit[]) => pool.map(f => [f, b.stat(f, 'atk')] as const)
        .sort((x, y) => y[1] - x[1] || x[0].index - y[0].index).map(x => x[0]);
      return [...byAtk(pick), ...byAtk(foes.filter(f => !pick.includes(f)))].slice(0, 2);
    }
    case 'highestHpEnemy': { const t = forced ?? highestHp(pick); return t ? [t] : []; }
    // Mùa 2. Đang bị mê hoặc thì allies đã đổi sang phe kia như các luật đồng đội khác.
    case 'highestAtkAllies2': return allies.filter(a => a !== u && !a.temp).map(a => [a, b.stat(a, 'atk')] as const)
      .sort((x, y) => y[1] - x[1] || x[0].index - y[0].index).slice(0, 2).map(x => x[0]);
    case 'lowRarityAllies': return allies.filter(a => !a.temp && (a.def.rarity === 'R' || a.def.rarity === 'SR'));
    // Nhóm kit.
    case 'allyFrontRow': {
      const real = allies.filter(a => !a.temp);
      let row = Infinity;
      for (const a of real) row = Math.min(row, rowOf(a.cell));
      return real.filter(a => rowOf(a.cell) === row);
    }
    case 'enemyAttackingLowestAlly': {
      if (forced) return [forced];
      const real = allies.filter(a => !a.temp);
      const low = real.length ? lowest(real) : undefined;
      if (!low) return main ? [main] : [];
      const on = pick.filter(f => f.target === low);
      const t = nearest(low, on.length ? on : pick);
      return t ? [t] : main ? [main] : [];
    }
  }
}

/** Đơn vị có máu hiện tại cao nhất (bằng nhau thì thứ tự đơn vị nhỏ hơn). */
export function highestHp(pool: readonly SimUnit[]): SimUnit | undefined {
  let best: SimUnit | undefined;
  for (const f of pool) if (!best || f.hp > best.hp || (f.hp === best.hp && f.index < best.index)) best = f;
  return best;
}
