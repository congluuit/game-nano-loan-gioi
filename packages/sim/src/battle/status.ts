// Trạng thái theo thời gian: choáng, câm lặng (hiệu ứng control như cũ) và các trạng thái (StatusKind).
// Quy ước cộng dồn (dữ liệu và client dựa vào đây):
//   - Kho chung (addStatus): cùng loại và cùng người gây thì làm mới (hạn xa hơn, value mới); khác người gây thì thêm bản mới.
//   - Thiêu, độc: mỗi người gây một bản, các bản cộng dồn; cùng người gây áp lại thì làm mới hạn và lượng, giữ nhịp trừ máu.
//     Trừ máu mỗi DOT_TICK giây kể từ lúc áp (áp 4 giây là 4 lần), lượng mỗi giây là pct × Công người gây chụp lúc áp,
//     bỏ qua thủ nhưng vẫn nhân ghi tên, giảm thương và bị khiên hút. Không cộng nộ, không phản, không tính là "bị đánh".
//   - Khiên: cùng người gây thì lấy lượng lớn hơn giữa phần còn lại và lượng mới; khác người gây thì cộng dồn. Bản sắp hết hạn
//     hút trước. Hết sạch khiên thì removeStatus (sự kiện status có until = lúc này).
//   - Chậm, ghi tên, giảm thương, phản đòn, hút máu: các bản cộng giá trị; chậm tối đa SLOW_CAP, giảm thương REDUCE_CAP,
//     phản đòn REFLECT_CAP. Cường hóa (empower): các bản nhân với nhau, dùng hết ở chiêu kế tiếp chạm (resolve).
//   - Khiêu khích: mỗi lúc chỉ một kẻ khiêu khích, cái mới thay cái cũ. Mê hoặc đè khiêu khích. Kẻ khiêu khích ngã thì hết.
//   - Mê hoặc: đòn thường đánh đồng đội gần nhất; không còn đồng đội nào khác thì đánh địch như thường. Không tung tuyệt kỹ.
//   - Khiêu khích, mê hoặc nhân ccDurationMult của người gây và bị nội tại ccResist đỡ như choáng. Chậm thì không.
//   - Miễn khống chế (ccImmune) chặn choáng, câm, mê hoặc, khiêu khích, chậm mới (Hit immune), không xóa cái đang có.
//   - Ẩn thân: địch không chọn làm mục tiêu (cả đòn lan) trừ khi mọi địch còn lại đều ẩn thân.
//   - Gục thật thì xóa sạch trạng thái (không phát sự kiện; client tự bỏ icon khi tướng gục).
import type { Effect, Hit, SimEvent, StatKey, StatusKind } from '../types';
import { DEBUFFS } from '../types';
import type { Battle } from './core';
import type { SimUnit, StatusInst } from './state';
import { pas } from './state';
import { CC_SEC_PER_TURN, HP_SCALE, RETARGET } from './constants';
import { ccDurationMult, onFoeCharmed } from './passives';
import { takeDamage } from './effects';
import { checkPhase } from './phases';
import { ultPowerNow } from './modifiers';

const DOT_TICK = 1;          // giây giữa hai lần thiêu, độc trừ máu
const SLOW_CAP = 0.7;        // chậm cộng dồn tối đa
const REDUCE_CAP = 0.8;      // giảm thương cộng dồn tối đa
const REFLECT_CAP = 1;       // phản đòn cộng dồn tối đa
/** Thứ tự dispel xóa khi có count: cái nặng trước. */
const DISPEL_ORDER: readonly StatusKind[] = [
  'charm', 'taunt', 'burn', 'poison', 'slow', 'mark',
  'immune', 'shield', 'reflect', 'reduce', 'lifesteal', 'stealth', 'ccImmune', 'empower'
];

/** Thiêu, độc nhớ lần trừ máu kế tiếp ngay trên bản trạng thái. */
interface DotInst extends StatusInst { next?: number }

// Kho trạng thái

/**
 * Thêm hoặc làm mới trạng thái. Cùng loại và cùng người gây thì làm mới (hạn xa hơn, value mới); khác người gây thì thêm mới.
 * Phát sự kiện status cho client. Trả về trạng thái đang có.
 */
export function addStatus(b: Battle, u: SimUnit, kind: StatusKind, seconds: number, value: number, src: SimUnit | null): StatusInst {
  const until = b.time + seconds;
  let s = u.statuses.find(x => x.kind === kind && x.src === src);
  if (s) { s.until = Math.max(s.until, until); s.value = value; }
  else { s = { kind, until, value, src }; u.statuses.push(s); }
  const e: Extract<SimEvent, { t: 'status' }> = { t: 'status', time: b.time, unit: u.uid, status: kind, until: s.until };
  if (value) e.value = value;
  if (src) e.src = src.uid;
  b.emit(e);
  return s;
}

/** Xóa mọi trạng thái loại kind (dispel, khiên vỡ). Phát status với until = lúc này. Trả về số cái đã xóa. */
export function removeStatus(b: Battle, u: SimUnit, kind: StatusKind): number {
  const before = u.statuses.length;
  u.statuses = u.statuses.filter(s => s.kind !== kind);
  const n = before - u.statuses.length;
  if (n > 0) b.emit({ t: 'status', time: b.time, unit: u.uid, status: kind, until: b.time });
  return n;
}

export function hasStatus(u: SimUnit, kind: StatusKind, now: number): boolean {
  for (const s of u.statuses) if (s.kind === kind && s.until > now) return true;
  return false;
}

/** Tổng value của các trạng thái loại kind còn hạn. */
export function statusValue(u: SimUnit, kind: StatusKind, now: number): number {
  let v = 0;
  for (const s of u.statuses) if (s.kind === kind && s.until > now) v += s.value;
  return v;
}

/** Đang bị khống chế theo nghĩa của vsControlled: choáng, câm, mê hoặc, chậm. */
export function isControlled(u: SimUnit, now: number): boolean {
  return u.stunUntil > now || u.silenceUntil > now || hasStatus(u, 'charm', now) || hasStatus(u, 'slow', now);
}

export function isCharmed(u: SimUnit, now: number): boolean {
  return u.statuses.length > 0 && hasStatus(u, 'charm', now);
}

export function isStealthed(u: SimUnit, now: number): boolean {
  return u.statuses.length > 0 && hasStatus(u, 'stealth', now);
}

/**
 * Kẻ đang khiêu khích u (còn sống, phe kia), không có thì null; nhiều bản (bù nhìn của movement.ts thêm thẳng) thì bản thêm sau
 * cùng thắng. Không xét mê hoặc (targeting.ts cho mê hoặc đè).
 */
export function taunterOf(u: SimUnit, now: number): SimUnit | null {
  if (!u.statuses.length) return null;
  let t: SimUnit | null = null;
  for (const s of u.statuses) if (s.kind === 'taunt' && s.until > now && s.src && s.src.alive && s.src.side !== u.side) t = s.src;
  return t;
}

/**
 * Mục tiêu trạng thái ép (khiêu khích; mê hoặc thì null vì targeting.ts tự chọn đồng đội gần nhất). Dành cho core.think nếu
 * muốn bỏ qua luật tự vệ khi đang bị ép.
 */
export function forcedTarget(_b: Battle, u: SimUnit, now: number): SimUnit | null {
  return isCharmed(u, now) ? null : taunterOf(u, now);
}

// Khống chế cũ (choáng, câm lặng)

export function applyControl(b: Battle, u: SimUnit, eff: Extract<Effect, { kind: 'control' }>, targets: SimUnit[], hits: Hit[]) {
  const now = b.time;
  for (const t of targets) {
    if (t.statuses.length && hasStatus(t, 'ccImmune', now)) { hits.push({ target: t.uid, kind: 'immune' }); continue; }
    // Nhóm kit: miễn riêng câm lặng, không gọi rng.
    if (eff.status === 'silence' && t.passives.length && pas(t, 'silenceImmune')) { hits.push({ target: t.uid, kind: 'immune' }); continue; }
    const resist = pas(t, 'ccResist');
    if (resist && b.rng.chance(resist.chance)) { hits.push({ target: t.uid, kind: 'resist' }); continue; }
    if (!b.rng.chance(eff.chance)) { hits.push({ target: t.uid, kind: 'resist' }); continue; }
    const duration = eff.turns * CC_SEC_PER_TURN * ccDurationMult(b, u);
    const until = now + duration;
    if (eff.status === 'stun') t.stunUntil = Math.max(t.stunUntil, until);
    else t.silenceUntil = Math.max(t.silenceUntil, until);
    hits.push({
      target: t.uid, kind: 'control', status: eff.status, turns: eff.turns, duration,
      until: eff.status === 'stun' ? t.stunUntil : t.silenceUntil
    });
  }
}

// Trạng thái mới

export type StatusEffect = Extract<Effect, {
  kind: 'shield' | 'taunt' | 'charm' | 'dot' | 'slow' | 'lifesteal' | 'rageDrain' | 'dispel' | 'markTarget' | 'status' | 'selfDamage'
}>;

/** Miễn khống chế (Hit immune) hoặc nội tại ccResist đỡ (Hit resist, chỉ khi resist). */
function ccBlocked(b: Battle, t: SimUnit, hits: Hit[], resist: boolean): boolean {
  if (t.statuses.length && hasStatus(t, 'ccImmune', b.time)) { hits.push({ target: t.uid, kind: 'immune' }); return true; }
  if (resist) {
    const r = pas(t, 'ccResist');
    if (r && b.rng.chance(r.chance)) { hits.push({ target: t.uid, kind: 'resist' }); return true; }
  }
  return false;
}

/** Hết mê hoặc: bỏ mục tiêu là đồng đội để chọn lại ở bước kế. */
function releaseCharm(b: Battle, u: SimUnit) {
  if (u.target && u.target.side === u.side) u.target = null;
  u.retargetAt = b.time;
}

/**
 * Số địch khác nhau của u có hit damage trong hits từ vị trí from (khiên perHit). Né, miễn thương không có hit damage; phần người
 * đứng trước đỡ thay (guard) không tính; thiêu độc, phản đòn lên chính u không phải địch trúng đòn.
 */
function foesHit(b: Battle, u: SimUnit, hits: readonly Hit[], from: number): number {
  const seen = new Set<string>();
  for (let i = from; i < hits.length; i++) {
    const h = hits[i]!;
    if (h.kind !== 'damage' || h.guard || h.dot || seen.has(h.target)) continue;
    const t = b.units.find(x => x.uid === h.target);
    if (t && t.side !== u.side) seen.add(h.target);
  }
  return seen.size;
}

/** Áp hiệu ứng trạng thái mới lên targets (đã chọn theo eff.target; selfDamage thì targets = [u]). from: đầu lần tung trong hits. */
export function applyStatusEffect(b: Battle, u: SimUnit, eff: StatusEffect, targets: SimUnit[], hits: Hit[], from = 0) {
  const now = b.time;
  switch (eff.kind) {
    case 'shield': {
      // perHit đếm địch đã trúng đòn trong lần tung này (hits từ vị trí from), ofTarget tính theo máu từng người nhận.
      const pct = (eff.pctMaxHp ?? 0) + (eff.perHit ? eff.perHit * foesHit(b, u, hits, from) : 0);
      const flat = eff.mult ? b.stat(u, 'atk') * eff.mult * HP_SCALE * 0.5 : 0;
      // Hăng máu (core.surge): khiên yếu dần như hồi máu; trước SURGE_START hệ số đúng 1.
      const up = ultPowerNow(u) * b.surgeHeal;
      for (const t of targets) {
        if (!t.alive) continue;
        const amount = Math.round((flat + (eff.ofTarget ? t.maxHp : u.maxHp) * pct) * up);
        if (amount <= 0) continue;
        const old = t.statuses.find(s => s.kind === 'shield' && s.src === u && s.until > now);
        const before = old ? old.value : 0;
        addStatus(b, t, 'shield', eff.seconds, Math.max(before, amount), u);
        hits.push({ target: t.uid, kind: 'shield', amount: Math.max(0, amount - before), shield: statusValue(t, 'shield', now) });
      }
      break;
    }
    case 'taunt': {
      if (!u.alive) break;
      const seconds = eff.seconds * ccDurationMult(b, u);
      for (const t of targets) {
        if (!t.alive || t.side === u.side || ccBlocked(b, t, hits, true)) continue;
        t.statuses = t.statuses.filter(s => s.kind !== 'taunt' || s.src === u);
        addStatus(b, t, 'taunt', seconds, 0, u);
        // Đổi mục tiêu ngay (trừ khi đang bị mê hoặc, mê hoặc đè khiêu khích); đang giữ hậu thì thôi giữ.
        if (!isCharmed(t, now)) { t.target = u; t.retargetAt = now + RETARGET; }
        t.holding = false;
      }
      break;
    }
    case 'charm': {
      const seconds = eff.seconds * ccDurationMult(b, u);
      for (const t of targets) {
        if (!t.alive || t === u || ccBlocked(b, t, hits, true)) continue;
        if (eff.chance !== undefined && !b.rng.chance(eff.chance)) { hits.push({ target: t.uid, kind: 'resist' }); continue; }
        addStatus(b, t, 'charm', seconds, 0, u);
        // Đòn thường đang lấy đà bị cắt như choáng; chọn lại mục tiêu (đồng đội gần nhất) ở bước kế.
        if (t.action && !t.action.ult) { t.action = null; t.state = 'idle'; }
        t.target = null;
        t.retargetAt = now;
        t.holding = false;
        // Mùa 2: nội tại onFoeCharmed của phe kia (Thân Công Báo).
        onFoeCharmed(b, t, hits);
      }
      break;
    }
    case 'dot': {
      const perSec = b.stat(u, 'atk') * eff.pct * ultPowerNow(u);
      if (perSec <= 0) break;
      for (const t of targets) {
        if (!t.alive) continue;
        const s = addStatus(b, t, eff.dot, eff.seconds, perSec, u) as DotInst;
        if (s.next === undefined) s.next = now + DOT_TICK;
      }
      break;
    }
    case 'slow':
      for (const t of targets) {
        if (!t.alive || ccBlocked(b, t, hits, false)) continue;
        addStatus(b, t, 'slow', eff.seconds, eff.pct, u);
      }
      break;
    case 'lifesteal':
      for (const t of targets) if (t.alive) addStatus(b, t, 'lifesteal', eff.seconds, eff.pct, u);
      break;
    case 'markTarget':
      for (const t of targets) if (t.alive) addStatus(b, t, 'mark', eff.seconds, eff.pct, u);
      break;
    case 'rageDrain':
      for (const t of targets) {
        if (!t.alive) continue;
        const drained = Math.min(t.rage, eff.value);
        if (drained <= 0) continue;
        b.addRage(t, -drained);
        hits.push({ target: t.uid, kind: 'drain', value: Math.round(drained), rage: Math.round(t.rage) });
        if (eff.steal && u.alive) {
          b.addRage(u, drained);
          hits.push({ target: u.uid, kind: 'rage', value: Math.round(drained), rage: Math.round(u.rage) });
        }
      }
      break;
    case 'dispel':
      for (const t of targets) {
        if (!t.alive) continue;
        const r = dispel(b, t, eff.what, eff.count ?? Infinity);
        if (r.n > 0) hits.push({ target: t.uid, kind: 'dispel', removed: r.removed });
      }
      break;
    case 'status': {
      // Mặc định: phản đòn, giảm thương 0 (không có tác dụng), cường hóa x1. Dữ liệu nên ghi value.
      const value = eff.value ?? (eff.status === 'empower' ? 1 : 0);
      for (const t of targets) {
        if (!t.alive) continue;
        addStatus(b, t, eff.status, eff.seconds, value, u);
        // Vừa ẩn thân: địch đang nhắm nó chọn lại mục tiêu ở bước kế.
        if (eff.status === 'stealth') for (const f of b.units) if (f.target === t && f.side !== t.side) f.retargetAt = now;
      }
      break;
    }
    case 'selfDamage':
      for (const t of targets) {
        if (!t.alive) continue;
        const amount = Math.min(Math.floor(t.hp * eff.pct), t.hp - 1);
        if (amount <= 0) continue;
        t.hp -= amount;
        hits.push({ target: t.uid, kind: 'damage', amount, crit: false, counter: false, hp: t.hp, rage: Math.round(t.rage), died: false, revived: false, self: true });
        checkPhase(b, t, hits);
      }
      break;
  }
}

/** Xóa tối đa count trạng thái (mỗi loại tính một) rồi buff chỉ số cùng chiều. Trả về loại đã xóa và tổng số đã xóa. */
function dispel(b: Battle, t: SimUnit, what: 'debuff' | 'buff', count: number) {
  const now = b.time;
  const bad = what === 'debuff';
  const removed: StatusKind[] = [];
  let n = 0;
  for (const k of DISPEL_ORDER) {
    if (n >= count) break;
    if (DEBUFFS.has(k) !== bad || !hasStatus(t, k, now)) continue;
    removeStatus(b, t, k);
    removed.push(k);
    n++;
    if (k === 'charm') releaseCharm(b, t);
  }
  for (let i = 0; i < t.buffs.length && n < count;) {
    const v = t.buffs[i]!.value;
    if (bad ? v < 0 : v > 0) { t.buffs.splice(i, 1); n++; }
    else i++;
  }
  return { removed, n };
}

/** Đầu mỗi bước: thiêu, độc trừ máu (phát impact skill 'dot_burn', 'dot_poison' từ người gây); bỏ trạng thái hết hạn. */
export function tickStatus(b: Battle, now: number) {
  // Gom theo người gây và loại để mỗi bước mỗi nguồn chỉ một impact. Map giữ thứ tự chèn nên tất định.
  let groups: Map<string, { actor: SimUnit; skill: string; hits: Hit[] }> | null = null;
  for (const u of b.units) {
    if (!u.statuses.length) continue;
    if (u.alive) {
      for (const s of [...u.statuses] as DotInst[]) {
        if ((s.kind !== 'burn' && s.kind !== 'poison') || s.next === undefined) continue;
        if (s.next > now + 1e-9 || s.next > s.until + 1e-9) continue;
        s.next += DOT_TICK;
        const src = s.src ?? u;
        const key = `${src.uid}|${s.kind}`;
        groups ??= new Map();
        let g = groups.get(key);
        if (!g) { g = { actor: src, skill: `dot_${s.kind}`, hits: [] }; groups.set(key, g); }
        // Hăng máu (core.surge) nhân cả thiêu, độc; trước SURGE_START hệ số đúng 1.
        const amount = Math.max(1, Math.round(s.value * DOT_TICK * damageTakenMult(b, u, src) * b.surgeDmg));
        takeDamage(b, src, u, amount, false, false, g.hits, undefined, { dot: s.kind });
        if (!u.alive) break;
      }
    }
    if (!u.statuses.length) continue;
    const charmed = u.statuses.some(s => s.kind === 'charm');
    u.statuses = u.statuses.filter(s => s.until > now);
    if (charmed && !u.statuses.some(s => s.kind === 'charm')) releaseCharm(b, u);
  }
  if (groups) for (const g of groups.values()) {
    b.emit({ t: 'impact', time: now, actor: g.actor.uid, skill: g.skill, ult: false, hits: g.hits });
  }
}

/** Phần cộng thêm vào chỉ số do trạng thái (chậm: spd âm). Đơn vị như Buff.value. */
export function statusStat(b: Battle, u: SimUnit, k: StatKey): number {
  if (k !== 'spd' || !u.statuses.length) return 0;
  const slow = statusValue(u, 'slow', b.time);
  return slow > 0 ? -Math.min(SLOW_CAP, slow) : 0;
}

/** Hệ số sát thương nhận vào do trạng thái của dst (ghi tên, giảm thương). Miễn thương xử lý ở effects.ts. */
export function damageTakenMult(b: Battle, dst: SimUnit, _src: SimUnit): number {
  if (!dst.statuses.length) return 1;
  const now = b.time;
  let m = 1;
  const mark = statusValue(dst, 'mark', now);
  if (mark) m *= 1 + mark;
  const reduce = statusValue(dst, 'reduce', now);
  if (reduce) m *= 1 - Math.min(REDUCE_CAP, reduce);
  return m;
}

/**
 * Khiên hút sát thương: trả về phần còn lại trừ vào máu. Bản sắp hết hạn hút trước; hết sạch khiên thì removeStatus.
 * Phản đòn làm ở effects.takeDamage (sau khi ghi hit của người bị đánh) bằng reflectPct.
 */
export function absorbDamage(b: Battle, dst: SimUnit, _src: SimUnit, amount: number, _hits: Hit[]): number {
  if (!dst.statuses.length || amount <= 0) return amount;
  const now = b.time;
  const shields = dst.statuses.filter(s => s.kind === 'shield' && s.until > now && s.value > 0);
  if (!shields.length) return amount;
  shields.sort((a, c) => a.until - c.until);
  let left = amount;
  for (const s of shields) {
    const take = Math.min(s.value, left);
    s.value -= take;
    left -= take;
    if (left <= 0) break;
  }
  if (shields.every(s => s.value <= 0)) removeStatus(b, dst, 'shield');
  else dst.statuses = dst.statuses.filter(s => s.kind !== 'shield' || s.value > 0);
  return left;
}

/** Phần sát thương nhận vào bị phản lại kẻ đánh. */
export function reflectPct(b: Battle, dst: SimUnit): number {
  if (!dst.statuses.length) return 0;
  return Math.min(REFLECT_CAP, statusValue(dst, 'reflect', b.time));
}

/** Phần sát thương gây ra được hồi lại do trạng thái hút máu. */
export function lifestealPct(b: Battle, u: SimUnit): number {
  return u.statuses.length ? statusValue(u, 'lifesteal', b.time) : 0;
}

/** Chiêu bắt đầu chạm: dùng hết cường hóa đang có, trả về hệ số (1 nếu không có). */
export function takeEmpower(b: Battle, u: SimUnit): number {
  if (!u.statuses.length) return 1;
  let m = 1, any = false;
  for (const s of u.statuses) if (s.kind === 'empower' && s.until > b.time) { m *= s.value; any = true; }
  if (any) removeStatus(b, u, 'empower');
  return m;
}

/** Không ra đòn được (ngoài choáng): chưa có trạng thái nào như vậy. */
export function statusBlocksAction(_b: Battle, _u: SimUnit, _now: number): boolean {
  return false;
}

/** Không tung tuyệt kỹ được (ngoài câm lặng): bị mê hoặc. */
export function statusBlocksUlt(_b: Battle, u: SimUnit, now: number): boolean {
  return isCharmed(u, now);
}
