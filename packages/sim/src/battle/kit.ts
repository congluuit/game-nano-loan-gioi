// Hiệu ứng chiêu cho 21 tướng mới: chainDamage, copyLastUlt, brand, detonateBrands, stealBuff, pull.
// Nhóm kit: dashThrough (Trương Liêu lướt xuyên hàng địch); chainDamage ghi Hit.at mỗi bước lan (CHAIN_BEAT).
// runEffects (effects.ts) chuyển các loại này sang applyKit kèm mục tiêu chính và cờ tuyệt kỹ; applyKit trả về danh sách mục
// tiêu cho 'prev' của hiệu ứng kế (chuỗi lửa trả mọi địch đã trúng, nổ dấu trả các địch vừa nổ).
// Quy ước (dữ liệu và client dựa vào đây):
//   - chainDamage: mỗi bước là một đòn damage thường (né, khiên, chí mạng như cũ, mỗi đòn một hit damage theo thứ tự lan).
//     Bước kế chọn địch gần mục tiêu vừa trúng nhất, chưa trúng, trong radius (mặc định CHAIN_RADIUS); không còn ai thì dừng.
//   - copyLastUlt: nhớ tuyệt kỹ gần nhất mỗi phe (hiệu ứng thật sau nâng cấp và skillMod, chép lại cũng tính là phe mình vừa tung).
//     Hiệu ứng chép áp như chính người chép tung tuyệt kỹ (hất văng, ultPower, luật mục tiêu tính từ người chép); damage và
//     chainDamage, detonateBrands nhân mult. Không chép copyLastUlt lồng nhau. Hit nằm chung trong impact của chiêu chép.
//   - brand: dấu không phải StatusKind nên không bị dispel, không cộng sát thương. Client nhận sự kiện status 'mark' không có
//     value, src là người gắn (until là hạn dấu; nổ thì until = lúc này) để vẽ dấu Người Xem.
//   - stealBuff: trạng thái tốt theo thứ tự GOOD_ORDER (mỗi loại tính một, lấy mọi bản của loại đó), rồi buff chỉ số dương.
//     Hit trên mục tiêu: dispel (trạng thái) hoặc buff âm (buff chỉ số); trên người lấy: shield hoặc buff.
//   - pull: motion 'knock' thẳng về phía đường giữa sân, phát knockback (actor là người kéo), cắt đòn thường đang lấy đà.
//   - dashThrough: motion 'dash' của chính người tung, phát dash reason 'through' trước impact; 'prev' kế là địch trên đường lướt.
//   - Không có hiệu ứng nào ở đây gọi rng ngoài đòn damage, nên trận không dùng hiệu ứng mới giữ nguyên kết quả.
import type { Effect, Hit } from '../types';
import type { Battle } from './core';
import type { SimUnit } from './state';
import { DASH_BEYOND, DASH_THROUGH_SPEED, FIELD, LINE_LENGTH, LINE_WIDTH, ROUND_SEC, clamp, dist } from './constants';
import { dealDamage, runEffects, stamp } from './effects';
import { nearest, resolveTargets } from './targeting';
import { addStatus, hasStatus, removeStatus, statusValue } from './status';
import { knockTime, movable, startMotion } from './movement';

export const CHAIN_RADIUS = 230;   // lửa lan tới địch đứng trong chừng này px quanh mục tiêu vừa trúng
export const PULL_AHEAD = 50;      // kéo tới trước hàng trước của phe bị kéo chừng này px
export const CHAIN_BEAT = 0.12;    // chainDamage: bước lan thứ k hiện số bay sau k × chừng này giây (Hit.at, chỉ để diễn)

export type KitEffect = Extract<Effect, {
  kind: 'chainDamage' | 'copyLastUlt' | 'brand' | 'detonateBrands' | 'stealBuff' | 'pull' | 'dashThrough'
}>;

const KIT_KINDS: ReadonlySet<Effect['kind']> = new Set([
  'chainDamage', 'copyLastUlt', 'brand', 'detonateBrands', 'stealBuff', 'pull', 'dashThrough'
]);
export const isKit = (e: Effect): e is KitEffect => KIT_KINDS.has(e.kind);

/** Trạng thái tốt lấy được, cái nặng trước (như DISPEL_ORDER của status.ts). */
const GOOD_ORDER = ['immune', 'shield', 'reflect', 'reduce', 'lifesteal', 'stealth', 'ccImmune', 'empower'] as const;

// Bộ nhớ theo trận

/** Tuyệt kỹ gần nhất mỗi phe đã tung (chỉ số mảng là side). */
const lastUlt = new WeakMap<Battle, [readonly Effect[] | null, readonly Effect[] | null]>();
/** Dấu trên mỗi đơn vị: người gắn tới hạn. */
const brands = new WeakMap<SimUnit, Map<SimUnit, number>>();

/** Ghi tuyệt kỹ u vừa tung (resolve gọi sau impact). Đơn vị tạm, Cổng không tính; chiêu chép tự ghi bản đã chép. */
export function recordUlt(b: Battle, u: SimUnit, effects: readonly Effect[]) {
  if (u.temp || u.gate || effects.some(e => e.kind === 'copyLastUlt')) return;
  remember(b, u.side, effects);
}

function remember(b: Battle, side: 0 | 1, effects: readonly Effect[]) {
  let m = lastUlt.get(b);
  if (!m) lastUlt.set(b, m = [null, null]);
  m[side] = effects;
}

/** Số địch thật (không đơn vị tạm, không Cổng) còn sống của u. */
export function livingFoes(b: Battle, u: SimUnit): number {
  let n = 0;
  for (const x of b.units) if (x.alive && x.side !== u.side && !x.temp && !x.gate) n++;
  return n;
}

/** Áp một hiệu ứng. Trả về mục tiêu cho 'prev' kế (undefined: dùng targets như thường). */
export function applyKit(
  b: Battle, u: SimUnit, eff: KitEffect, targets: SimUnit[], hits: Hit[], primary: SimUnit | null, ult: boolean,
  knocks: Map<SimUnit, number>
): SimUnit[] | undefined {
  switch (eff.kind) {
    case 'chainDamage': return chain(b, u, eff, targets, hits, ult);
    case 'copyLastUlt': copy(b, u, eff, primary, hits, knocks); return [];
    case 'brand': brand(b, u, eff, targets); return undefined;
    case 'detonateBrands': return detonate(b, u, eff, hits);
    case 'stealBuff': for (const t of targets) steal(b, u, t, eff.count ?? 1, hits); return undefined;
    case 'pull': for (const t of targets) pull(b, u, t, eff.distance); return undefined;
    case 'dashThrough': return dashThrough(b, u, eff, targets, ult);
  }
}

// ChainDamage

function chain(b: Battle, u: SimUnit, eff: Extract<Effect, { kind: 'chainDamage' }>, targets: SimUnit[], hits: Hit[], ult: boolean) {
  let cur = targets.find(t => t.alive);
  if (!cur) return [];
  const pool = resolveTargets(b, u, 'allEnemies', [], null, ult);
  const r = eff.radius ?? CHAIN_RADIUS;
  const done: SimUnit[] = [];
  for (let k = 0; k <= eff.jumps && cur; k++) {
    done.push(cur);
    const at = hits.length;
    dealDamage(b, u, cur, { kind: 'damage', target: 'prev', mult: eff.mult * (1 + (eff.growth ?? 0) * k) }, hits);
    if (k > 0) stamp(hits, at, k * CHAIN_BEAT);
    const from: SimUnit = cur;
    cur = nearest(from, pool.filter(x => x.alive && !done.includes(x) && dist(x, from) <= r));
  }
  return done;
}

// CopyLastUlt

function scaled(effects: readonly Effect[], m: number): Effect[] {
  const out: Effect[] = [];
  for (const e of effects) {
    if (e.kind === 'copyLastUlt') continue;
    if (e.kind === 'damage' || e.kind === 'chainDamage' || e.kind === 'detonateBrands') out.push({ ...e, mult: e.mult * m });
    else out.push(e);
  }
  return out;
}

function copy(
  b: Battle, u: SimUnit, eff: Extract<Effect, { kind: 'copyLastUlt' }>, primary: SimUnit | null, hits: Hit[],
  knocks: Map<SimUnit, number>
) {
  if (!u.alive) return;
  const foe = lastUlt.get(b)?.[u.side === 0 ? 1 : 0] ?? null;
  const src = foe ?? (eff.fallback ? b.content.heroes[eff.fallback]?.ultimate?.effects : undefined);
  if (!src) return;
  const effects = scaled(src, eff.mult);
  if (!effects.length) return;
  remember(b, u.side, src.filter(e => e.kind !== 'copyLastUlt'));
  for (const [t, kb] of runEffects(b, u, effects, primary, true, hits)) knocks.set(t, Math.max(kb, knocks.get(t) ?? 0));
}

// Brand, detonateBrands

function brand(b: Battle, u: SimUnit, eff: Extract<Effect, { kind: 'brand' }>, targets: SimUnit[]) {
  const until = b.time + eff.seconds;
  for (const t of targets) {
    if (!t.alive || t.side === u.side) continue;
    let m = brands.get(t);
    if (!m) brands.set(t, m = new Map());
    const end = Math.max(until, m.get(u) ?? 0);
    m.set(u, end);
    b.emit({ t: 'status', time: b.time, unit: t.uid, status: 'mark', until: end, src: u.uid });
  }
}

/** Số dấu u đang gắn trên t (0 hoặc 1), cho test và client. */
export function brandedBy(b: Battle, t: SimUnit, u: SimUnit): boolean {
  const end = brands.get(t)?.get(u);
  return end !== undefined && end > b.time && t.alive;
}

function detonate(b: Battle, u: SimUnit, eff: Extract<Effect, { kind: 'detonateBrands' }>, hits: Hit[]) {
  const out: SimUnit[] = [];
  for (const t of b.units) {
    if (t.side === u.side || !brandedBy(b, t, u)) continue;
    brands.get(t)!.delete(u);
    b.emit({ t: 'status', time: b.time, unit: t.uid, status: 'mark', until: b.time, src: u.uid });
    out.push(t);
    dealDamage(b, u, t, { kind: 'damage', target: 'prev', mult: eff.mult }, hits);
  }
  return out;
}

// StealBuff

function steal(b: Battle, u: SimUnit, t: SimUnit, count: number, hits: Hit[]) {
  if (!t.alive || !u.alive || t === u) return;
  const now = b.time;
  let n = 0;
  for (const k of GOOD_ORDER) {
    if (n >= count) break;
    if (!hasStatus(t, k, now)) continue;
    const taken = t.statuses.filter(s => s.kind === k && s.until > now);
    removeStatus(b, t, k);
    hits.push({ target: t.uid, kind: 'dispel', removed: [k] });
    for (const s of taken) {
      if (k === 'shield') {
        // Khiên của chính u (src u) cộng phần lấy được; hạn lấy hạn xa hơn.
        const own = u.statuses.find(x => x.kind === 'shield' && x.src === u && x.until > now);
        addStatus(b, u, 'shield', s.until - now, (own?.value ?? 0) + s.value, u);
        hits.push({ target: u.uid, kind: 'shield', amount: s.value, shield: statusValue(u, 'shield', now) });
      } else {
        addStatus(b, u, k, s.until - now, s.value, u);
      }
    }
    n++;
  }
  for (let i = 0; i < t.buffs.length && n < count;) {
    const x = t.buffs[i]!;
    if (x.value <= 0 || x.until <= now) { i++; continue; }
    t.buffs.splice(i, 1);
    u.buffs.push({ ...x });
    const turns = (x.until - now) / ROUND_SEC;
    hits.push({ target: t.uid, kind: 'buff', stat: x.stat, value: -x.value, turns });
    hits.push({ target: u.uid, kind: 'buff', stat: x.stat, value: x.value, turns });
    n++;
  }
}

// DashThrough

/**
 * Lướt thẳng từ chỗ đứng qua mục tiêu đầu còn sống của targets, tới sau địch xa nhất trên đường beyond px (không quá LINE_LENGTH;
 * sân kẹp ở startMotion). Trả về địch trên đường lướt (bề ngang width) theo thứ tự gặp, bằng nhau thì theo thứ tự đơn vị.
 */
function dashThrough(b: Battle, u: SimUnit, eff: Extract<Effect, { kind: 'dashThrough' }>, targets: SimUnit[], ult: boolean): SimUnit[] {
  const aim = targets.find(t => t.alive);
  if (!u.alive || !aim) return [];
  let dx = aim.x - u.x, dy = aim.y - u.y, d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1e-6) { dx = 0; dy = u.side === 0 ? -1 : 1; d = 1; }
  const ux = dx / d, uy = dy / d;
  const w = eff.width ?? LINE_WIDTH;
  const foes = resolveTargets(b, u, 'allEnemies', [], null, ult);
  const line = foes.map(f => {
    const px = f.x - u.x, py = f.y - u.y;
    return { f, along: px * ux + py * uy, off: Math.abs(-px * uy + py * ux) };
  }).filter(o => o.along >= -20 && o.along <= LINE_LENGTH && o.off <= w)
    .sort((a, c) => a.along - c.along || a.f.index - c.f.index);
  const far = line.length ? line[line.length - 1]!.along : d;
  const len = Math.min(LINE_LENGTH, Math.max(d, far) + (eff.beyond ?? DASH_BEYOND));
  const duration = clamp(len / DASH_THROUGH_SPEED, 0.15, 0.4);
  const path = startMotion(b, u, 'dash', { x: u.x + ux * len, y: u.y + uy * len }, duration);
  u.facing = ux >= 0 ? 1 : -1;
  u.target = null;
  u.retargetAt = b.time + duration;
  b.emit({ t: 'dash', time: b.time, actor: u.uid, target: aim.uid, reason: 'through', ...path, duration });
  return line.filter(o => o.along <= len).map(o => o.f);
}

// Pull

function pull(b: Battle, u: SimUnit, t: SimUnit, max: number | undefined) {
  if (!t.alive || t.side === u.side || t.action?.ult || !movable(b, t)) return;
  // Phe 0 ở dưới, đường giữa sân ở phía y nhỏ hơn; phe 1 ở trên, đường giữa ở phía y lớn hơn.
  const fwd = t.side === 0 ? -1 : 1;
  const frontY = FIELD.rows[t.side][0] + fwd * PULL_AHEAD;
  let d = (frontY - t.y) * fwd;
  if (max !== undefined) d = Math.min(d, max);
  if (t.boss) d *= 0.5;
  if (d < 1) return;
  t.action = null;
  t.retargetAt = b.time;
  const duration = knockTime(d);
  const path = startMotion(b, t, 'knock', { x: t.x, y: t.y + fwd * d }, duration);
  b.emit({ t: 'knockback', time: b.time, unit: t.uid, actor: u.uid, ...path, duration });
}
