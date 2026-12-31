// Di chuyển trong trận: chạy tới, lướt, nhảy, giữ hậu, đẩy nhau, hất văng. thêm đổi chỗ, bù nhìn,
// triệu hồi, lùi về, hồi sinh nhiều người, kéo: hiệu ứng áp ở applyMovement; đơn vị tạm hết giờ, bù nhìn nổ, đơn vị tạm gục
// rời sân ở tickMovement (cuối bước, sau impact của đòn vừa hạ nó).
// Hất văng xa (Bảo Vật sau này): knock(b, src, t, distance) nhận quãng tùy ý, không cần sửa sim.
//   - Hiệu ứng { kind: 'knock', target, distance } dùng được trong đòn thường, tuyệt kỹ và effects của nội tại (ví dụ Bảo Vật
//     là nội tại onHit có { kind: 'knock', target: 'prev', distance: 240 }). distance âm là kéo về phía người tung, dừng khi
//     chạm thân người tung.
//   - Hoặc ghi knockback trong hiệu ứng damage như cũ (chỉ tuyệt kỹ mới hất).
//   - Boss chỉ bị một nửa quãng. Quãng quá KNOCKBACK thì bay lâu hơn theo căn bậc hai, tối đa KNOCK_MAX_TIME.
//   - Không bị hất, kéo, đổi chỗ: người đang tung tuyệt kỹ, Cổng, bù nhìn, người đang miễn khống chế (ccImmune).
// Quy ước cho client (mọi sự kiện dưới đây phát trong lúc áp chiêu, đứng trước impact của chiêu đó, cùng time):
//   - swap: hai bên bay đổi chỗ trong SWAP_TIME giây (state 'knocked', motion khác null, không làm gì trong lúc bay).
//   - spawn bù nhìn: cách người tung DECOY_GAP px về phía địch gần nhất. Hết giờ hoặc vỡ thì cuối bước đó phát impact
//     (actor là bù nhìn, skill BURST_SKILL, hits là choáng hoặc resist) nếu có stun, rồi despawn.
//   - spawn triệu hồi: quanh người tung theo SUMMON_SLOTS, cách SUMMON_GAP px, ô đầu tiên bên trái rồi bên phải rồi phía trước.
//   - Đơn vị tạm gục vì sát thương: hit died như thường, cuối bước có thêm despawn 'broken'.
//   - dash reason 'back': lùi về ô xuất phát với tốc BACK_SPEED. Hit revive: đứng dậy tại chỗ, REVIVE_STAND giây sau mới đánh.
import { colOf, rowOf } from '../formation';
import type { Effect, HeroDef, Hit, Point } from '../types';
import type { Battle } from './core';
import type { HoldEnd, Motion, SimUnit } from './state';
import {
  BODY_RADIUS, CC_SEC_PER_TURN, FIELD, HOLD_MAX, HOLD_RADIUS, KNOCKBACK, KNOCK_TIME, LEAP_SPEED, MELEE_REACH, RETARGET, TICK,
  clamp, dist
} from './constants';
import { backmost, foesOf, nearest } from './targeting';
import { addStatus, applyControl, hasStatus } from './status';
import { steadyRow } from './kit2';
import { FIELD_UNIT_CAP } from './waves';

// Hằng số
export const SWAP_TIME = 0.3;            // đổi chỗ: bay trong chừng này giây
export const KNOCK_MAX_TIME = 0.6;       // hất xa mấy cũng chỉ bay chừng này giây
export const DECOY_GAP = 64;             // bù nhìn đứng cách người tung, về phía địch gần nhất
export const DECOY_TAUNT_RADIUS = 320;   // địch trong bán kính này quanh bù nhìn bị khiêu khích lúc nó hiện ra
export const DECOY_BURST_RADIUS = 160;   // bán kính nổ choáng khi dữ liệu không ghi radius
export const BURST_SKILL = 'decoy_burst';
export const SUMMON_GAP = 64;            // đơn vị triệu hồi đứng quanh người tung cách chừng này
export const MAX_TEMPS = 10;             // mỗi phe tối đa chừng này đơn vị tạm cùng lúc, quá thì không sinh thêm
export const BACK_SPEED = 1300;          // px/giây khi lùi về ô xuất phát
export const REVIVE_STAND = 0.6;         // hồi sinh xong đứng dậy chừng này giây rồi mới đánh tiếp
/** Chỗ đứng của đơn vị triệu hồi theo thứ tự sinh, đơn vị SUMMON_GAP; y dương là về phía địch. */
const SUMMON_SLOTS: readonly Point[] = [
  { x: -1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 1 }, { x: 1, y: 1 }, { x: 0, y: -1 }
];
// Khóa trong SimUnit.mem.
const GONE = 'mvGone';          // đơn vị tạm: 1 là vừa gục chờ rời sân, 2 là đã rời sân
const STUN = 'mvBurstStun';     // bù nhìn: số giây choáng khi nổ
const RADIUS = 'mvBurstRadius'; // bù nhìn: bán kính nổ
const REVIVE_USED = 'mvReviveUsed'; // người tung đã dùng multiRevive once
const REVIVED = 'mvRevived';    // đã được hồi sinh bởi hiệu ứng multiRevive (mỗi người một lần mỗi trận)

export function startMotion(b: Battle, u: SimUnit, kind: Motion['kind'], to: Point, duration: number) {
  const from = { x: u.x, y: u.y };
  const dest = { x: clamp(to.x, FIELD.minX, FIELD.maxX), y: clamp(to.y, FIELD.minY, FIELD.maxY) };
  u.motion = { kind, from, to: dest, start: b.time, end: b.time + duration };
  u.state = kind === 'dash' ? 'dash' : 'knocked';
  return { from, to: dest };
}

export function advanceMotion(u: SimUnit, now: number) {
  const m = u.motion!;
  const p = Math.min(1, (now - m.start) / Math.max(1e-6, m.end - m.start));
  // Lướt đi đều, bị hất thì bay nhanh rồi chậm dần.
  const e = m.kind === 'knock' ? 1 - (1 - p) * (1 - p) : p;
  u.x = m.from.x + (m.to.x - m.from.x) * e;
  u.y = m.from.y + (m.to.y - m.from.y) * e;
  if (p >= 1) { u.motion = null; u.state = 'idle'; }
}

/** Sát thủ nhảy qua hàng trước, đáp cạnh tướng đánh xa đứng sâu nhất (không có thì địch đứng sâu nhất). */
export function leap(b: Battle, u: SimUnit): boolean {
  const foes = foesOf(b, u);
  const ranged = foes.filter(f => !f.melee);
  const t = backmost(ranged.length ? ranged : foes);
  if (!t) return false;
  u.leapt = true;
  const deeper = t.side === 1 ? -1 : 1;
  const sideX = t.x > FIELD.w / 2 ? -1 : 1;   // đáp phía trong sân
  const to = { x: t.x + sideX * MELEE_REACH * 0.9, y: t.y + deeper * 24 };
  const duration = clamp(dist(u, to) / LEAP_SPEED, 0.25, 0.6);
  const path = startMotion(b, u, 'dash', to, duration);
  u.target = t;
  u.retargetAt = b.time + duration + RETARGET;
  u.nextAttackAt = Math.max(u.nextAttackAt, b.time + duration + 0.1);
  u.facing = t.x >= path.to.x ? 1 : -1;
  b.emit({ t: 'dash', time: b.time, actor: u.uid, target: t.uid, reason: 'leap', ...path, duration });
  return true;
}

/**
 * Giữ hậu: đứng yên quay mặt về địch. Thôi giữ (ghi lý do vào holdEnd cho client nói câu thoại) khi:
 * địch tới gần HOLD_RADIUS (near); người cùng cột phía trước ngã, hoặc hàng trên ngã hết (fallen); địch không còn
 * cận chiến nào lao tới được, hoặc hết địch (clear); quá HOLD_MAX (time).
 */
export function hold(b: Battle, u: SimUnit): boolean {
  const now = b.time;
  const close = nearest(u, foesOf(b, u));
  const end = holdEnd(b, u, close, now);
  if (end || !close) {
    u.holding = false;
    u.holdEnd = end ?? 'clear';
    if (end === 'near') { u.target = close ?? null; u.retargetAt = now + RETARGET; }
    return false;
  }
  u.state = 'hold';
  u.facing = close.x >= u.x ? 1 : -1;
  return true;
}

function holdEnd(b: Battle, u: SimUnit, close: SimUnit | null | undefined, now: number): HoldEnd | null {
  if (!close) return 'clear';
  if (dist(u, close) <= HOLD_RADIUS) return 'near';
  const row = rowOf(u.cell), col = colOf(u.cell);
  const ahead = b.units.some(a => a.alive && a.side === u.side && rowOf(a.cell) < row);
  // Đơn vị tạm (bù nhìn, triệu hồi) ngã thì không tính là người phía trước ngã.
  const lost = b.units.some(a => !a.alive && !a.temp && a.side === u.side && rowOf(a.cell) < row && colOf(a.cell) === col);
  if (!ahead || lost) return 'fallen';
  // Địch toàn đánh xa (hoặc cận chiến địch đã ngã hết): không ai lao tới để mà chặn.
  if (!b.units.some(f => f.alive && f.side !== u.side && f.melee && !f.gate)) return 'clear';
  return now >= HOLD_MAX ? 'time' : null;
}

/** Chỗ đứng cạnh mục tiêu (trái hoặc phải theo phía mình đang đứng), xếp lệch dọc nếu nhiều người cùng vây. */
export function slotFor(b: Battle, u: SimUnit, t: SimUnit) {
  const sideX = u.x < t.x - 1 ? -1 : u.x > t.x + 1 ? 1 : (u.index % 2 ? 1 : -1);
  // Số đồng đội cận chiến đã đứng cùng phía của mục tiêu này (xét theo thứ tự cố định để tất định).
  let k = 0;
  for (const o of b.units) {
    if (o === u) break;
    if (o.alive && o.melee && o.side === u.side && o.target === t && (o.x < t.x ? -1 : 1) === sideX) k++;
  }
  const dy = [0, -34, 34, -64, 64][Math.min(k, 4)]!;
  const reach = MELEE_REACH + (t.radius - BODY_RADIUS);
  return { x: clamp(t.x + sideX * reach, FIELD.minX, FIELD.maxX), y: t.y + dy };
}

export function moveToward(b: Battle, u: SimUnit, p: { x: number; y: number }, maxStep: number) {
  const dx = p.x - u.x, dy = p.y - u.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1e-6) return;
  const s = Math.min(maxStep, u.moveSpeed * (1 + Math.max(-0.7, b.stat(u, 'spd') / u.base.spd - 1)) * TICK, d);
  u.x = clamp(u.x + (dx / d) * s, FIELD.minX, FIELD.maxX);
  u.y = clamp(u.y + (dy / d) * s, FIELD.minY, FIELD.maxY);
  if (Math.abs(dx) > 2) u.facing = dx > 0 ? 1 : -1;
  u.state = 'move';
}

/** Đẩy các tướng chồng lên nhau ra xa. Người đang ra đòn đứng vững hơn (chỉ bị đẩy một phần tư). Đang lướt, đang bay thì xuyên qua. */
export function separate(b: Battle) {
  const list = b.units.filter(u => u.alive && !u.motion);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!, c = list[j]!;
      const min = (a.radius + c.radius) * 0.9;
      let dx = c.x - a.x, dy = c.y - a.y;
      let d = Math.sqrt(dx * dx + dy * dy);
      if (d >= min) continue;
      if (d < 1e-6) { dx = a.index < c.index ? 1 : -1; dy = 0; d = 1; }
      const push = (min - d) / 2;
      // Cổng bất động: người kia chịu cả phần đẩy.
      let wa = a.action ? 0.25 : 1, wc = c.action ? 0.25 : 1;
      if (a.gate) { wa = 0; wc *= 2; }
      if (c.gate) { wc = 0; wa *= 2; }
      a.x = clamp(a.x - (dx / d) * push * wa, FIELD.minX, FIELD.maxX); a.y = clamp(a.y - (dy / d) * push * wa, FIELD.minY, FIELD.maxY);
      c.x = clamp(c.x + (dx / d) * push * wc, FIELD.minX, FIELD.maxX); c.y = clamp(c.y + (dy / d) * push * wc, FIELD.minY, FIELD.maxY);
    }
  }
}

/** Bị dời chỗ cưỡng bức được không (hất, kéo, đổi chỗ). Cổng, bù nhìn đứng im; miễn khống chế thì không bị dời. */
export function movable(b: Battle, t: SimUnit) {
  // Cờ tags "bay" (Đại Bàng Tinh): miễn hất văng, kéo, đổi chỗ suốt trận.
  // Mùa 2 rowBonus steady (Ông Táo, Kiềng Ba Chân): đứng đúng hàng đủ đồng đội thì như cờ bay.
  return !t.gate && t.temp?.kind !== 'decoy' && !t.def.tags?.includes('bay') && !hasStatus(t, 'ccImmune', b.time)
    && !(t.passives.length && steadyRow(b, t));
}

/** Thời gian bay khi bị hất quãng d: tới KNOCKBACK như cũ, xa hơn thì lâu hơn theo căn bậc hai. */
export function knockTime(d: number) {
  return d <= KNOCKBACK ? KNOCK_TIME : Math.min(KNOCK_MAX_TIME, KNOCK_TIME * Math.sqrt(d / KNOCKBACK));
}

/**
 * Hất văng distance px ra xa src; âm là kéo về phía src (dừng khi chạm thân src). Boss chỉ bị một nửa. Đang tung tuyệt kỹ
 * thì đứng vững; đòn thường đang lấy đà bị cắt.
 */
export function knock(b: Battle, src: SimUnit, t: SimUnit, distance: number) {
  if (!t.alive || t.action?.ult || !movable(b, t)) return;
  let dx = t.x - src.x, dy = t.y - src.y, d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1e-6) {
    if (distance < 0) return;
    dx = 0; dy = t.side === 0 ? 1 : -1; d = 1;
  }
  let k = t.boss ? distance * 0.5 : distance;
  if (k < 0) k = -Math.min(-k, Math.max(0, d - src.radius - t.radius));
  if (Math.abs(k) < 1) return;
  t.action = null;
  const duration = knockTime(Math.abs(k));
  const path = startMotion(b, t, 'knock', { x: t.x + (dx / d) * k, y: t.y + (dy / d) * k }, duration);
  b.emit({ t: 'knockback', time: b.time, unit: t.uid, actor: src.uid, ...path, duration });
}

// Hiệu ứng di chuyển, đơn vị tạm

export type MovementEffect = Extract<Effect, { kind: 'swap' | 'decoy' | 'summon' | 'dashBack' | 'multiRevive' | 'knock' }>;

/** Áp hiệu ứng di chuyển, đơn vị tạm. targets đã chọn theo eff.target (hiệu ứng không có target thì là [u] khi u còn sống). */
export function applyMovement(b: Battle, u: SimUnit, eff: MovementEffect, targets: SimUnit[], hits: Hit[]) {
  switch (eff.kind) {
    case 'swap': swap(b, u, targets); break;
    case 'decoy': decoy(b, u, eff); break;
    case 'summon': summon(b, u, eff); break;
    case 'dashBack': dashBack(b, u); break;
    case 'multiRevive': multiRevive(b, u, eff, hits); break;
    case 'knock': for (const t of targets) knock(b, u, t, eff.distance); break;
  }
}

/** Cuối mỗi bước: đơn vị tạm hết giờ rời sân, đơn vị tạm vừa gục phát despawn 'broken'; bù nhìn nổ trước khi rời. */
export function tickMovement(b: Battle, now: number) {
  for (const u of b.units) {
    if (!u.temp || u.mem[GONE] === 2) continue;
    if (u.alive && now >= u.temp.until) leave(b, u, 'expire');
    else if (!u.alive && u.mem[GONE] === 1) leave(b, u, 'broken');
  }
}

/** Đơn vị tạm vừa gục (gọi từ effects.takeDamage). Nổ và despawn để tới cuối bước, sau impact của đòn vừa hạ nó. */
export function onTempDied(_b: Battle, u: SimUnit, _hits: Hit[]) {
  if (!u.mem[GONE]) u.mem[GONE] = 1;
}

function leave(b: Battle, u: SimUnit, reason: 'expire' | 'broken') {
  u.mem[GONE] = 2;
  if (u.temp!.kind === 'decoy') burst(b, u);
  // Đã gục vì sát thương thì despawn của core bỏ qua (máu đã về 0), nên phát thẳng.
  if (u.alive) b.despawn(u, reason);
  else b.emit({ t: 'despawn', time: b.time, unit: u.uid, reason });
}

/** Đổi chỗ 2 mục tiêu đầu; luật chỉ ra 1 người thì đổi người đó với đồng đội đứng sâu nhất của nó (với địch: địch sâu nhất). */
function swap(b: Battle, u: SimUnit, targets: SimUnit[]) {
  const ok = (x: SimUnit) => x.alive && !x.action?.ult && movable(b, x);
  const pool = targets.filter(ok);
  const a = pool[0];
  if (!a) return;
  const c = pool[1] ?? backmost(b.units.filter(x => x !== a && x.side === a.side && ok(x)));
  if (!c) return;
  const pa = { x: a.x, y: a.y }, pc = { x: c.x, y: c.y };
  const aTo = fling(b, a, pc).to;
  const cTo = fling(b, c, pa).to;
  b.emit({ t: 'swap', time: b.time, actor: u.uid, a: a.uid, b: c.uid, aTo, bTo: cTo, duration: SWAP_TIME });
}

/** Bay cưỡng bức tới p trong SWAP_TIME: cắt đòn thường đang lấy đà, chạm đất thì chọn lại mục tiêu. */
function fling(b: Battle, t: SimUnit, p: Point) {
  t.action = null;
  t.retargetAt = b.time + SWAP_TIME;
  return startMotion(b, t, 'knock', p, SWAP_TIME);
}

/** Phe side còn chỗ cho đơn vị tạm không. */
function room(b: Battle, side: 0 | 1) {
  let n = 0;
  for (const x of b.units) if (x.alive && x.temp && x.side === side) n++;
  return n < MAX_TEMPS;
}

/**
 * Giữ Cổng: sân còn chỗ cho thêm một đơn vị gọi ra không. Dùng chung trần FIELD_UNIT_CAP với luật hoãn sóng
 * Waves.ts: đơn vị sống trên sân hai phe, gồm đơn vị tạm, không tính Cổng. Chế độ khác không giới hạn (trận cũ giữ nguyên).
 */
function fieldRoom(b: Battle) {
  if (b.mode !== 'defense') return true;
  let n = 0;
  for (const x of b.units) if (x.alive && !x.gate) n++;
  return n < FIELD_UNIT_CAP;
}

/** Sao của u lúc vào trận; đơn vị tạm theo chủ. */
function starOf(b: Battle, u: SimUnit): number {
  return u.temp ? starOf(b, u.temp.owner) : u.star;
}

/**
 * HeroDef cho đơn vị tạm: giữ id (client lấy hình), bỏ nội tại và pha boss. Bù nhìn đóng vai đỡ đòn (cận chiến địch bị hút về
 * như với tank), không chí mạng, không né theo chỉ số gốc.
 */
function tempDef(d: HeroDef, decoy: boolean): HeroDef {
  const { phases: _phases, ...rest } = d;
  const out: HeroDef = { ...rest, passive: { name: d.passive.name, desc: d.passive.desc, effect: { kind: 'none' } } };
  if (decoy) { out.role = 'tank'; out.base = { ...d.base, crit: 0, dodge: 0 }; }
  return out;
}

/** Đơn vị còn sống phe kia, không xét khiêu khích, mê hoặc, ẩn thân (foesOf thì có). */
function enemies(b: Battle, u: SimUnit) { return b.units.filter(x => x.alive && x.side !== u.side && !x.gate); }

/** Hướng đơn vị từ u về phía địch gần nhất (không có địch thì thẳng về phía sân địch). */
function towardFoes(b: Battle, u: SimUnit): Point {
  const f = nearest(u, enemies(b, u));
  const d = f ? dist(u, f) : 0;
  return f && d > 1e-6 ? { x: (f.x - u.x) / d, y: (f.y - u.y) / d } : { x: 0, y: u.side === 0 ? -1 : 1 };
}

function decoy(b: Battle, u: SimUnit, eff: Extract<Effect, { kind: 'decoy' }>) {
  if (!u.alive || u.temp || !room(b, u.side)) return;
  const dir = towardFoes(b, u);
  const d = b.spawn({
    kind: 'decoy', side: u.side, owner: u, def: tempDef(u.def, true), level: u.level, star: starOf(b, u),
    x: clamp(u.x + dir.x * DECOY_GAP, FIELD.minX, FIELD.maxX), y: clamp(u.y + dir.y * DECOY_GAP, FIELD.minY, FIELD.maxY),
    until: b.time + eff.seconds, hp: Math.max(1, Math.round(u.maxHp * eff.hpPct))
  });
  d.mem[STUN] = eff.stun ?? 0;
  d.mem[RADIUS] = eff.radius ?? DECOY_BURST_RADIUS;
  // Địch quanh đó bị khiêu khích tới khi bù nhìn hết giờ (vỡ sớm thì burst gỡ).
  for (const f of enemies(b, d)) {
    if (f.temp?.kind === 'decoy' || dist(f, d) > DECOY_TAUNT_RADIUS || hasStatus(f, 'ccImmune', b.time)) continue;
    addStatus(b, f, 'taunt', eff.seconds, 0, d);
  }
}

/** Bù nhìn nổ: gỡ khiêu khích còn treo vào nó, choáng địch trong bán kính (qua applyControl nên ccResist vẫn có tác dụng). */
function burst(b: Battle, d: SimUnit) {
  for (const f of b.units) {
    const n = f.statuses.length;
    if (!n) continue;
    f.statuses = f.statuses.filter(s => !(s.kind === 'taunt' && s.src === d));
    if (f.statuses.length < n && f.alive) b.emit({ t: 'status', time: b.time, unit: f.uid, status: 'taunt', until: b.time, src: d.uid });
  }
  const stun = d.mem[STUN] ?? 0;
  if (stun <= 0) return;
  const r = d.mem[RADIUS] ?? DECOY_BURST_RADIUS;
  const targets = enemies(b, d).filter(f => f.temp?.kind !== 'decoy' && dist(f, d) <= r);
  const hits: Hit[] = [];
  applyControl(b, d, { kind: 'control', target: 'front', status: 'stun', turns: stun / CC_SEC_PER_TURN, chance: 1 }, targets, hits);
  b.emit({ t: 'impact', time: b.time, actor: d.uid, skill: BURST_SKILL, ult: false, hits });
}

/**
 * Triệu hồi. clone (nhóm kit, bản sao Lục Nhĩ): chỉ số tính thêm thức tỉnh, Siêu Việt, bonus ngoài của người tung,
 * tự tung tuyệt kỹ của heroId khi đủ nộ (TempInfo.ult); rage là nộ lúc hiện ra.
 */
function summon(b: Battle, u: SimUnit, eff: Extract<Effect, { kind: 'summon' }>) {
  const src = b.content.heroes[eff.heroId];
  if (!u.alive || u.temp || !src) return;
  const def = tempDef(src, false);
  const fwd = u.side === 0 ? -1 : 1;
  const star = starOf(b, u);
  const n = eff.count ?? 1;
  const clone = eff.clone ? { awakened: u.awakened, transcend: u.transcend, bonus: u.extraBonus, ult: true } : null;
  // Giữ Cổng: sân đầy (FIELD_UNIT_CAP) thì gọi ít hơn hoặc không gọi.
  for (let i = 0; i < n && room(b, u.side) && fieldRoom(b); i++) {
    const o = SUMMON_SLOTS[i % SUMMON_SLOTS.length]!;
    const k = SUMMON_GAP * (1 + 0.75 * Math.floor(i / SUMMON_SLOTS.length));
    b.spawn({
      kind: 'summon', side: u.side, owner: u, def, level: u.level, star, statPct: eff.statPct ?? 1, until: b.time + eff.seconds,
      x: clamp(u.x + o.x * k, FIELD.minX, FIELD.maxX), y: clamp(u.y + o.y * fwd * k, FIELD.minY, FIELD.maxY),
      ...(clone ?? {}), ...(eff.rage !== undefined ? { rage: eff.rage } : {})
    });
  }
}

/** Lùi về ô xuất phát. Đang tung chiêu thì vẫn lùi (đòn đã chạm), bay xong chọn lại mục tiêu. */
function dashBack(b: Battle, u: SimUnit) {
  if (!u.alive || u.gate || u.temp?.kind === 'decoy') return;
  const d = dist(u, u.home);
  if (d < 4) return;
  const duration = clamp(d / BACK_SPEED, 0.15, 0.5);
  const path = startMotion(b, u, 'dash', u.home, duration);
  u.retargetAt = b.time + duration;
  b.emit({ t: 'dash', time: b.time, actor: u.uid, target: null, reason: 'back', ...path, duration });
}

/** Hồi sinh tối đa count đồng đội thật đã gục (theo thứ tự uid đã xếp), mỗi người chỉ một lần mỗi trận, đứng dậy tại chỗ. */
function multiRevive(b: Battle, u: SimUnit, eff: Extract<Effect, { kind: 'multiRevive' }>, hits: Hit[]) {
  if (!u.alive || (eff.once && u.mem[REVIVE_USED])) return;
  if (eff.once) u.mem[REVIVE_USED] = 1;
  let n = eff.count;
  for (const a of b.units) {
    if (n <= 0) break;
    if (a.alive || a.side !== u.side || a.temp || a.gate || a.mem[REVIVED]) continue;
    n--;
    a.mem[REVIVED] = 1;
    a.alive = true;
    a.hp = clamp(Math.round(a.maxHp * eff.hpPct), 1, a.maxHp);
    a.state = 'idle';
    a.action = null;
    a.motion = null;
    a.target = null;
    a.retargetAt = 0;
    a.buffs = [];
    a.statuses = [];
    a.stunUntil = 0;
    a.silenceUntil = 0;
    a.holding = false;
    a.ultRequested = false;
    a.busyUntil = b.time + REVIVE_STAND;
    a.nextAttackAt = Math.max(a.nextAttackAt, a.busyUntil);
    hits.push({ target: a.uid, kind: 'revive', hp: a.hp });
  }
}
