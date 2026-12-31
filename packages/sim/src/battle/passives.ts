// Nội tại kích hoạt trong trận: onKill, onDodge, onHit, onHurt, everyNSeconds, battleStart,
// lowHp, whileAloneInRow, vsControlled, columnAllyDamageShare, firstUltBonus, ccDurationBonus, multiRevive; skillMod
// (skillEffects, resolve của effects.ts gọi).
// delayedStart, allyKillStack, evadeFirstUlt, lowRageBonus, targetedLast (cờ cho targeting.ts),
// focusFireBonus, firstUltSooner; onHit every, everyNSeconds chance. factionAllyStat, withAlly, rowBonus là chỉ số tĩnh ở
// formation.ts passiveBonuses.
// Nhóm kit: onDeath, onAllyDeath (onUnitDied, effects.takeDamage gọi), critTakenReduce (critTakenMult), sự kiện ngồi
// chờ của delayedStart (impact passive_<heroId> lúc ngồi, passive_<heroId>_done lúc xong); silenceImmune ở status.applyControl.
// Nội tại cũ (rampAtk, reviveOnce, executeCrit...) vẫn nằm ở core.ts, effects.ts, status.ts qua pas().
// Quy ước (dữ liệu viết nội tại theo đây):
//   - Hiệu ứng của nội tại áp bằng runEffects, người tung là chính tướng có nội tại, luật mục tiêu tính từ tướng đó.
//   - Nội tại phản ứng (onKill, onDodge, onHit, onHurt, và lowHp khi máu tụt vì một đòn) gộp kết quả vào hits của đòn đang
//     ghi, nên client thấy đúng thứ tự máu. Nội tại tự phát (battleStart, everyNSeconds, lowHp ngoài đòn đánh) phát impact
//     riêng: actor là tướng có nội tại, skill `passive_<heroId>`, ult false (hits có thể rỗng nếu chỉ thêm trạng thái).
//   - 'front' trong onHit, onDodge, onHurt là kẻ đối diện (kẻ vừa trúng đòn, kẻ vừa đánh mình). Kẻ đó đã gục thì hiệu ứng
//     nhắm vào nó, cùng các 'prev' nối theo, bị bỏ để không trượt sang địch khác. Trong onKill 'front' là địch gần nhất;
//     trong nội tại tự phát 'front' là mục tiêu đang đánh (chưa có thì địch gần nhất).
//   - Đơn vị tạm (triệu hồi, bù nhìn) và Cổng không chạy nội tại ở file này: không kích hoạt, không được gánh, không hồi sinh.
//   - Phản ứng dây chuyền (gai của hai bên đánh qua lại, né rồi phản rồi lại né) dừng ở độ sâu MAX_DEPTH. onKill và lowHp
//     không bị chặn vì mỗi lần cần một người gục hoặc chỉ một lần mỗi trận.
//   - Không có nội tại mới thì không gọi rng và các móc trả giá trị trung tính, nên trận cũ giữ nguyên kết quả.
import { colOf, rowOf } from '../formation';
import type { Effect, Hit, PassiveEffect, SkillDef, StatKey } from '../types';
import type { Battle } from './core';
import type { SimUnit } from './state';
import { pas } from './state';
import { ATTACK_INTERVAL, KNOCKBACK, RAGE_PER_ATTACK, TICK } from './constants';
import { runEffects, takeDamage } from './effects';
import { isControlled } from './status';
import { ratio } from './targeting';

/** Nội tại phản ứng gây ra bởi hiệu ứng của nội tại khác chỉ đi sâu chừng này tầng. */
const MAX_DEPTH = 2;
const EPS = 1e-6;

type Kind = PassiveEffect['kind'];
type Of<K extends Kind> = Extract<PassiveEffect, { kind: K }>;

/** Đơn vị chạy nội tại ở file này: không phải đơn vị tạm, không phải Cổng. */
const live = (u: SimUnit) => !u.temp && !u.gate;

/** Gọi fn cho từng nội tại loại kind của u, kèm vị trí trong u.passives để đặt khóa u.mem riêng. */
function each<K extends Kind>(u: SimUnit, kind: K, fn: (p: Of<K>, i: number) => void) {
  const ps = u.passives;
  for (let i = 0; i < ps.length; i++) if (ps[i]!.kind === kind) fn(ps[i] as Of<K>, i);
}

const depth = (b: Battle) => b.mem.p_depth ?? 0;

/** Áp effects của nội tại u. Có hits thì gộp vào đòn đang ghi, không thì phát impact riêng. */
function fire(b: Battle, u: SimUnit, effects: readonly Effect[], primary: SimUnit | null, hits: Hit[] | null) {
  const d = depth(b);
  b.mem.p_depth = d + 1;
  const out = hits ?? [];
  const start = out.length;
  runEffects(b, u, effects, primary, false, out);
  const skill = `passive_${u.def.id}`;
  if (!hits) b.emit({ t: 'impact', time: b.time, actor: u.uid, skill, ult: false, hits: out });
  else b.emit({ t: 'proc', time: b.time, unit: u.uid, skill, hits: out.slice(start) });
  b.mem.p_depth = d;
}

/** Kẻ đối diện đã gục: bỏ hiệu ứng nhắm vào nó ('front' và các 'prev' nối theo). */
function aimed(effects: readonly Effect[], other: SimUnit): readonly Effect[] {
  if (other.alive) return effects;
  const out: Effect[] = [];
  let atOther = false;
  for (const e of effects) {
    const t = 'target' in e ? e.target : null;
    atOther = t === 'front' || (t === 'prev' && atOther);
    if (!atOther) out.push(e);
  }
  return out;
}

/** Nhịp của everyNSeconds, không nhỏ hơn một bước để vòng đuổi giờ không treo. */
const period = (p: Of<'everyNSeconds'>) => Math.max(TICK, p.seconds);

/** Lần đầu thấy đơn vị (bước đầu trận, hoặc lúc quái theo sóng vào sân): đặt giờ everyNSeconds, áp battleStart. */
function start(b: Battle, u: SimUnit) {
  u.mem.p_start = 1;
  const t0 = b.tick <= 1 ? 0 : b.time;
  each(u, 'everyNSeconds', (p, i) => { u.mem[`p_every${i}`] = t0 + period(p); });
  if (u.alive) each(u, 'battleStart', p => fire(b, u, p.effects, u.target, null));
  const ds = pas(u, 'delayedStart');
  if (ds) {
    // Ngồi chờ: core.think không chạy khi busyUntil chưa tới, nên không đi, không đánh, không tung chiêu.
    const end = t0 + ds.seconds;
    u.mem.p_dsEnd = end;
    u.busyUntil = Math.max(u.busyUntil, end);
    u.nextAttackAt = Math.max(u.nextAttackAt, end);
    // Nhóm kit: client diễn ngồi uống trà (impact passive_<heroId>, hits rỗng) tới khi có passive_<heroId>_done (tickPassives).
    if (u.alive) b.emit({ t: 'impact', time: b.time, actor: u.uid, skill: `passive_${u.def.id}`, ult: false, hits: [] });
  }
  const tl = pas(u, 'targetedLast');
  if (tl) b.mem.k_shy = Math.max(b.mem.k_shy ?? 0, t0 + tl.seconds);
  if (pas(u, 'focusFireBonus')) b.mem.k_focus = 1;
  if (u.alive && b.tick <= 1) each(u, 'firstUltSooner', p => sooner(b, u, p));
}

/**
 * firstUltSooner: đầu trận cả đội (kể cả mình) được nộ, chiêu Siêu Việt lần đầu sớm hơn. Phát impact riêng như battleStart.
 * ultSeconds: nộ thêm bằng chừng ấy giây đánh thường của từng người (nhịp như core.cast), làm tròn tới 1 nộ.
 */
function sooner(b: Battle, u: SimUnit, p: Of<'firstUltSooner'>) {
  const hits: Hit[] = [];
  for (const a of b.units) {
    if (!a.alive || a.side !== u.side || !live(a)) continue;
    let rage = p.rage;
    if (p.ultSeconds && a.skills.ultimate) {
      const interval = ATTACK_INTERVAL * 100 / Math.max(20, b.stat(a, 'spd'));
      rage += Math.round(p.ultSeconds * RAGE_PER_ATTACK * b.stat(a, 'rageGain') / interval);
    }
    if (rage > 0 && a.skills.ultimate) {
      b.addRage(a, rage);
      hits.push({ target: a.uid, kind: 'rage', value: rage, rage: Math.round(a.rage) });
    }
    if (p.seconds > 0 && a.skills.transcend && a.tcCasts === 0) a.tcReadyAt = Math.max(b.time, a.tcReadyAt - p.seconds);
  }
  b.emit({ t: 'impact', time: b.time, actor: u.uid, skill: `passive_${u.def.id}`, ult: false, hits });
}

/** Máu xuống dưới mốc thì áp một lần mỗi trận. hits có thì gộp vào đòn vừa làm tụt máu. */
function checkLowHp(b: Battle, u: SimUnit, hits: Hit[] | null) {
  each(u, 'lowHp', (p, i) => {
    const key = `p_low${i}`;
    if (u.mem[key] || !u.alive || ratio(u) >= p.below) return;
    u.mem[key] = 1;
    fire(b, u, p.effects, u.target, hits);
  });
}

/** Thiêu, độc không tính là bị đánh trúng (hit vừa ghi cho dst có dot). */
function isDot(hits: Hit[], dst: SimUnit) {
  const h = hits[hits.length - 1];
  return h !== undefined && h.kind === 'damage' && h.target === dst.uid && h.dot !== undefined;
}

/** Bước đầu tiên của trận (sau sự kiện trận pháp, duyên). */
export function onBattleStart(b: Battle) {
  const n = b.units.length;
  for (let k = 0; k < n; k++) {
    const u = b.units[k]!;
    if (u.passives.length && live(u) && !u.mem.p_start) start(b, u);
  }
}

/** Cuối mỗi bước: everyNSeconds, lowHp (máu tụt ngoài đòn đánh), battleStart của quái vừa vào sân. */
export function tickPassives(b: Battle, now: number) {
  // Đơn vị do nội tại sinh ra trong vòng này đợi bước sau.
  const n = b.units.length;
  for (let k = 0; k < n; k++) {
    const u = b.units[k]!;
    if (!u.passives.length || !live(u)) continue;
    if (!u.mem.p_start) start(b, u);
    each(u, 'everyNSeconds', (p, i) => {
      const key = `p_every${i}`;
      let next = u.mem[key]!;
      if (!(now + EPS >= next)) return;
      // Đang gục (chờ hồi sinh) thì bỏ nhịp, giữ đúng chu kỳ.
      while (next <= now + EPS) next += period(p);
      u.mem[key] = next;
      if (!u.alive) return;
      if (p.chance !== undefined && p.chance < 1 && !b.rng.chance(p.chance)) return;
      fire(b, u, p.effects, u.target, null);
    });
    checkLowHp(b, u, null);
    if (u.mem.p_dsEnd !== undefined && !u.mem.p_dsDone && now + EPS >= u.mem.p_dsEnd) dsDone(b, u);
  }
}

/**
 * Hết giờ ngồi chờ (delayedStart): phát impact passive_<heroId>_done, hits là buff bonus lên chính mình (turns 0: tới hết trận)
 * để client diễn uống xong và hiện chỉ số. Đang gục thì không phát. Chỉ là sự kiện, bonus vẫn tính ở passiveStat theo giờ.
 */
function dsDone(b: Battle, u: SimUnit) {
  u.mem.p_dsDone = 1;
  const p = pas(u, 'delayedStart');
  if (!p || !u.alive) return;
  const hits: Hit[] = p.bonus.map(x => ({ target: u.uid, kind: 'buff', stat: x.stat, value: x.value, turns: 0 }));
  b.emit({ t: 'impact', time: b.time, actor: u.uid, skill: `passive_${u.def.id}_done`, ult: false, hits });
}

/**
 * dst vừa gục thật (effects.takeDamage, sau khi hồi sinh không cứu). onDeath của chính nó (một lần mỗi trận, như chính nó tung,
 * luật đồng đội không tính nó), rồi onAllyDeath của đồng đội thật còn sống (đếm max theo mem). Kết quả gộp vào hits của đòn
 * vừa hạ (proc). Đơn vị tạm, Cổng gục không tính. Không gọi rng ngoài hiệu ứng.
 */
export function onUnitDied(b: Battle, dst: SimUnit, hits: Hit[]) {
  if (!live(dst)) return;
  if (dst.passives.length && !dst.mem.p_died) {
    dst.mem.p_died = 1;
    each(dst, 'onDeath', p => fire(b, dst, p.effects, null, hits));
  }
  const n = b.units.length;
  for (let k = 0; k < n; k++) {
    const a = b.units[k]!;
    if (a === dst || !a.alive || a.side !== dst.side || !a.passives.length || !live(a)) continue;
    each(a, 'onAllyDeath', (p, i) => {
      const key = `p_ad${i}`;
      const used = a.mem[key] ?? 0;
      if (p.max !== undefined && used >= p.max) return;
      a.mem[key] = used + 1;
      fire(b, a, p.effects, null, hits);
    });
  }
}

/** Hệ số sát thương chí mạng dst nhận do nội tại critTakenReduce (cộng value, tối đa 0,9). Không có thì 1. */
export function critTakenMult(dst: SimUnit): number {
  if (!dst.passives.length) return 1;
  let v = 0;
  for (const p of dst.passives) if (p.kind === 'critTakenReduce') v += p.value;
  return v > 0 ? 1 - Math.min(0.9, v) : 1;
}

/**
 * killer vừa hạ victim (hits là impact đang ghi). Hạ đồng đội lúc bị mê hoặc, hạ đơn vị tạm không tính.
 * charmed (Mùa 2): victim đang bị mê hoặc lúc gục (charmedKillRage).
 */
export function onKill(b: Battle, killer: SimUnit, victim: SimUnit, hits: Hit[], charmed = false) {
  if (!live(killer) || killer.side === victim.side || !live(victim)) return;
  if (charmed && killer.alive) charmedKill(b, killer, hits);
  if (killer.passives.length && killer.alive) each(killer, 'onKill', p => fire(b, killer, p.effects, null, hits));
  // allyKillStack: đồng đội khác của kẻ hạ (còn sống) có nội tại thì áp, đếm theo mem.
  const n = b.units.length;
  for (let k = 0; k < n; k++) {
    const a = b.units[k]!;
    if (a === killer || !a.alive || a.side !== killer.side || !a.passives.length || !live(a)) continue;
    each(a, 'allyKillStack', (p, i) => {
      const key = `p_aks${i}`;
      const used = a.mem[key] ?? 0;
      if (p.max !== undefined && used >= p.max) return;
      a.mem[key] = used + 1;
      fire(b, a, p.effects, null, hits);
    });
  }
}

/**
 * Mùa 2 charmedKillRage: đồng đội còn sống của killer (kể cả chính nó) có nội tại thì killer được nộ (nhiều người có thì lấy
 * value lớn nhất). Không gọi rng.
 */
function charmedKill(b: Battle, killer: SimUnit, hits: Hit[]) {
  let v = 0;
  for (const a of b.units) {
    if (!a.alive || a.side !== killer.side || !a.passives.length || !live(a)) continue;
    for (const p of a.passives) if (p.kind === 'charmedKillRage' && p.value > v) v = p.value;
  }
  if (v <= 0 || !killer.skills.ultimate) return;
  b.addRage(killer, v);
  hits.push({ target: killer.uid, kind: 'rage', value: v, rage: Math.round(killer.rage) });
}

/**
 * Mùa 2 onFoeCharmed: t (phe kia của người có nội tại) vừa bị mê hoặc, do bất kỳ ai. Mỗi người có nội tại còn sống áp effects,
 * đếm theo mem tới max. hits là đòn đang ghi (proc gộp vào impact của chiêu mê hoặc).
 */
export function onFoeCharmed(b: Battle, t: SimUnit, hits: Hit[]) {
  const n = b.units.length;
  for (let k = 0; k < n; k++) {
    const a = b.units[k]!;
    if (!a.alive || a.side === t.side || !a.passives.length || !live(a)) continue;
    each(a, 'onFoeCharmed', (p, i) => {
      const key = `p_fc${i}`;
      const used = a.mem[key] ?? 0;
      if (p.max !== undefined && used >= p.max) return;
      a.mem[key] = used + 1;
      fire(b, a, p.effects, null, hits);
    });
  }
}

/** dodger vừa né đòn của src. */
export function onDodge(b: Battle, dodger: SimUnit, src: SimUnit, hits: Hit[]) {
  if (!dodger.passives.length || !live(dodger) || !dodger.alive || src.side === dodger.side || depth(b) >= MAX_DEPTH) return;
  each(dodger, 'onDodge', p => fire(b, dodger, aimed(p.effects, src), src, hits));
}

/**
 * Đòn thường của src vừa chạm (primary là mục tiêu chính, có thể đã né hoặc đã gục). main false: đòn thêm của extraAttack hay chiêu
 * Siêu Việt (nội tại có every chỉ đếm đòn chính, "đòn thường thứ 3" không bị đòn thêm làm lệch nhịp).
 */
export function onHit(b: Battle, src: SimUnit, primary: SimUnit, hits: Hit[], main = true) {
  if (!src.passives.length || !live(src) || !src.alive || primary.side === src.side) return;
  // Trúng là có sát thương lên chính mục tiêu (né thì không; phần người khác đỡ thay mang guard, không tính).
  if (!hits.some(h => h.kind === 'damage' && h.target === primary.uid && !h.guard)) return;
  each(src, 'onHit', (p, i) => {
    if (p.every !== undefined && p.every > 1) {
      if (!main) return;
      const key = `p_hit${i}`;
      const c = (src.mem[key] ?? 0) + 1;
      src.mem[key] = c;
      if (c % p.every !== 0) return;
    }
    if (p.chance !== undefined && p.chance < 1 && !b.rng.chance(p.chance)) return;
    fire(b, src, aimed(p.effects, primary), primary, hits);
  });
}

/** dst vừa mất amount máu vì src và còn sống. */
export function onHurt(b: Battle, dst: SimUnit, src: SimUnit, _amount: number, hits: Hit[]) {
  if (!dst.passives.length || !live(dst) || !dst.alive) return;
  const struck = src !== dst && src.side !== dst.side && !isDot(hits, dst);
  checkLowHp(b, dst, hits);
  if (!struck || depth(b) >= MAX_DEPTH) return;
  each(dst, 'onHurt', p => fire(b, dst, aimed(p.effects, src), src, hits));
}

/** Đứng một mình trong hàng xuất phát: không đồng đội thật nào còn sống cùng hàng. */
function aloneInRow(b: Battle, u: SimUnit) {
  const row = rowOf(u.cell);
  for (const a of b.units) if (a !== u && a.alive && a.side === u.side && live(a) && rowOf(a.cell) === row) return false;
  return true;
}

/** Phần cộng thêm vào chỉ số do nội tại động (whileAloneInRow). Đơn vị như Buff.value. */
export function passiveStat(b: Battle, u: SimUnit, k: StatKey): number {
  if (!u.passives.length || !live(u)) return 0;
  let v = 0;
  let alone: boolean | null = null;
  for (const p of u.passives) {
    // delayedStart: hết giờ ngồi chờ thì cộng bonus tới hết trận.
    if (p.kind === 'delayedStart') {
      const end = u.mem.p_dsEnd;
      if (end !== undefined && b.time >= end) for (const x of p.bonus) if (x.stat === k) v += x.value;
      continue;
    }
    if (p.kind !== 'whileAloneInRow') continue;
    let add = 0;
    for (const x of p.bonus) if (x.stat === k) add += x.value;
    if (add === 0) continue;
    alone ??= aloneInRow(b, u);
    if (alone) v += add;
  }
  return v;
}

/** Đang tung tuyệt kỹ đầu tiên: đã chạm (qua impactAt) và chưa thu chiêu. */
const firstUlt = (b: Battle, u: SimUnit) => u.ults === 1 && u.action !== null && u.action.ult && b.time >= u.action.impactAt;

/** Hệ số sát thương src gây lên dst do nội tại (vsControlled, firstUltBonus). */
export function passiveDamageMult(b: Battle, src: SimUnit, dst: SimUnit): number {
  let m = b.mem.k_focus ? focusMult(b, src, dst) : 1;
  if (!src.passives.length || !live(src)) return m;
  for (const p of src.passives) {
    if (p.kind === 'vsControlled' && isControlled(dst, b.time)) m *= 1 + p.value;
    else if (p.kind === 'firstUltBonus' && firstUlt(b, src)) m *= p.mult;
    else if (p.kind === 'lowRageBonus' && dst.rage < p.below) m *= 1 + p.value;
  }
  return m;
}

/**
 * focusFireBonus: phe src có người mang nội tại còn sống, và một đồng đội khác của src đang nhắm dst, thì nhân
 * (1 + value lớn nhất). Chỉ chạy khi trận có nội tại này (b.mem.k_focus).
 */
function focusMult(b: Battle, src: SimUnit, dst: SimUnit): number {
  let v = 0, mate = false;
  for (const a of b.units) {
    if (!a.alive || a.side !== src.side) continue;
    if (a !== src && a.target === dst) mate = true;
    if (a.passives.length && live(a)) for (const p of a.passives) if (p.kind === 'focusFireBonus' && p.value > v) v = p.value;
  }
  return mate && v > 0 ? 1 + v : 1;
}

/** Hệ số sát thương dst nhận do nội tại của chính nó (delayedStart: đang ngồi chờ thì giảm). */
export function passiveTakenMult(b: Battle, dst: SimUnit): number {
  if (!dst.passives.length) return 1;
  const end = dst.mem.p_dsEnd;
  if (end === undefined || b.time >= end) return 1;
  const p = pas(dst, 'delayedStart');
  return p ? 1 - p.reduce : 1;
}

/**
 * evadeFirstUlt: src đang tung tuyệt kỹ (đã chạm) thì dst né chắc mọi đòn của count tuyệt kỹ đầu tiên đánh trúng
 * nó. Tuyệt kỹ nhận ra bằng người tung và số tuyệt kỹ người đó đã tung. Không gọi rng.
 */
export function evadeUlt(b: Battle, src: SimUnit, dst: SimUnit): boolean {
  if (!dst.passives.length || src.side === dst.side) return false;
  const a = src.action;
  if (!a || !a.ult || b.time < a.impactAt) return false;
  const p = pas(dst, 'evadeFirstUlt');
  if (!p || !live(dst)) return false;
  const key = src.index * 1000 + src.ults;
  if (dst.mem.p_evKey === key) return true;
  const used = dst.mem.p_evUsed ?? 0;
  if (used >= (p.count ?? 1)) return false;
  dst.mem.p_evUsed = used + 1;
  dst.mem.p_evKey = key;
  return true;
}

/** Hệ số thời gian khống chế do src gây (ccDurationBonus). */
export function ccDurationMult(_b: Battle, src: SimUnit): number {
  let m = 1;
  if (!src.passives.length || !live(src)) return m;
  for (const p of src.passives) if (p.kind === 'ccDurationBonus') m += p.pct;
  return m;
}

/**
 * Đồng đội cùng cột xuất phát có columnAllyDamageShare gánh bớt: gọi takeDamage cho người gánh (hit mang guard = dst như Tam
 * Tài), trả về phần còn lại cho dst. Chỉ một người gánh mỗi đòn (người đứng đầu danh sách), không cần đứng gần.
 */
export function shareDamage(b: Battle, src: SimUnit, dst: SimUnit, amount: number, hits: Hit[]): number {
  if (!live(dst)) return amount;
  const col = colOf(dst.cell);
  for (const s of b.units) {
    if (s === dst || !s.passives.length || !s.alive || s.side !== dst.side || !live(s) || colOf(s.cell) !== col) continue;
    const p = pas(s, 'columnAllyDamageShare');
    if (!p) continue;
    const share = Math.round(amount * p.pct);
    if (share <= 0 || amount - share < 1) return amount;
    takeDamage(b, src, s, share, false, false, hits, dst.uid);
    return amount - share;
  }
  return amount;
}

// SkillMod (Bảo Vật sửa chiêu)

/** Hiệu ứng đã sửa theo skillMod, nhớ theo đơn vị và chiêu gốc (chiêu đổi theo pha boss thì là khóa mới). */
const modded = new WeakMap<SimUnit, Map<SkillDef, readonly Effect[]>>();

/**
 * Hiệu ứng thật của chiêu skill khi u tung. Chiêu so khớp bằng tham chiếu với u.skills (basic, ultimate, transcend); mọi dòng
 * skillMod cùng chiêu gộp lại: mult, knockback nhân dồn, effects nối theo thứ tự. mult nhân hệ số mọi hiệu ứng damage của chiêu
 * gốc (như upgrade.mult); knockback nhân khoảng hất của hiệu ứng damage (không ghi thì hất mặc định KNOCKBACK nếu cận chiến,
 * chỉ tuyệt kỹ mới hất) và hiệu ứng knock của chiêu gốc. effects nối sau, không bị mult, knockback sửa. Không có skillMod hợp
 * chiêu thì trả đúng skill.effects (trận cũ giữ nguyên kết quả).
 */
export function skillEffects(u: SimUnit, skill: SkillDef): readonly Effect[] {
  if (!u.passives.length) return skill.effects;
  const own = modded.get(u)?.get(skill);
  if (own) return own;
  const slot = skill === u.skills.basic ? 'basic' : skill === u.skills.ultimate ? 'ultimate' : skill === u.skills.transcend ? 'transcend' : null;
  if (!slot) return skill.effects;
  let mult = 1, kb = 1, any = false;
  const add: Effect[] = [];
  for (const p of u.passives) {
    if (p.kind !== 'skillMod' || p.skill !== slot) continue;
    any = true;
    if (p.mult !== undefined) mult *= p.mult;
    if (p.knockback !== undefined) kb *= p.knockback;
    if (p.effects) add.push(...p.effects);
  }
  if (!any) return skill.effects;
  const out: Effect[] = skill.effects.map(e => {
    if (e.kind === 'damage') {
      if (mult === 1 && kb === 1) return e;
      const m: typeof e = { ...e, mult: e.mult * mult };
      if (kb !== 1) m.knockback = (e.knockback ?? (u.melee ? KNOCKBACK : 0)) * kb;
      return m;
    }
    if (e.kind === 'knock' && kb !== 1) return { ...e, distance: e.distance * kb };
    return e;
  });
  out.push(...add);
  let m = modded.get(u);
  if (!m) modded.set(u, m = new Map());
  m.set(skill, out);
  return out;
}

/** dst vừa về 0 máu: nội tại multiRevive hồi sinh thì đặt lại máu, trả true. reviveOnce đã xét trước đó. */
export function tryRevive(_b: Battle, dst: SimUnit): boolean {
  if (!dst.passives.length || !live(dst)) return false;
  const p = pas(dst, 'multiRevive');
  if (!p || dst.revives >= p.times || !p.hpPct.length) return false;
  const pct = p.hpPct[Math.min(dst.revives, p.hpPct.length - 1)]!;
  dst.revives++;
  dst.hp = Math.max(1, Math.min(dst.maxHp, Math.round(dst.maxHp * pct)));
  return true;
}
