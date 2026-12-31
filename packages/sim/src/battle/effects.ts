// Áp chiêu: chọn mục tiêu cho từng hiệu ứng, sát thương, hồi máu, buff, nộ; chuyển hiệu ứng trạng thái sang status.ts và
// hiệu ứng di chuyển sang movement.ts. Tùy chọn của damage (missingHpBonus, selfMissingHpBonus, ignoreDef, crit,
// statScale, vsControlled, lifesteal) và heal (pctMaxHp, fromDealt) chỉ chạy khi dữ liệu ghi, và không gọi thêm rng, nên
// trận chỉ dùng hiệu ứng cũ ra đúng kết quả cũ. Miễn thương, khiên, phản đòn, hút máu, cường hóa nằm trong dealDamage, takeDamage.
import type { Effect, Hit, SkillDef } from '../types';
import type { Battle } from './core';
import type { SimUnit } from './state';
import { pas } from './state';
import {
  COUNTER_MULT, CRIT_MULT, DEF_K, DEF_K_LEVEL, DEF_K_POW, GUARD_RANGE, HP_SCALE, KNOCKBACK, MAX_DODGE, RAGE_WHEN_HIT, ROUND_SEC, dist, powDet
} from './constants';
import { ratio, resolveTargets } from './targeting';
import { applyMovement, knock, onTempDied } from './movement';
import {
  absorbDamage, applyControl, applyStatusEffect, damageTakenMult, hasStatus, isCharmed, isControlled, lifestealPct, reflectPct, takeEmpower
} from './status';
import {
  critTakenMult, evadeUlt, onDodge, onHit, onHurt, onKill, onUnitDied, passiveDamageMult, passiveTakenMult, shareDamage, skillEffects,
  tryRevive
} from './passives';
import { applyKit, isKit, livingFoes, recordUlt } from './kit';
import { checkPhase } from './phases';
import { ULT_POWER_KEY, healAllowed, thornsPct, ultPowerMult, ultPowerNow } from './modifiers';
import { COMBO_KEY } from './combo';
import { applyKit2, countRamp, healMult, isKit2, recordLedger, setCasting } from './kit2';

/** Khóa trong SimUnit.mem: hệ số cường hóa đang dùng cho chiêu đang chạm (status.takeEmpower). */
const EMPOWER_KEY = 'status.empower';

/**
 * Áp lần lượt các hiệu ứng của một chiêu (hoặc của nội tại) với u là người tung, ghi kết quả vào hits.
 * Hiệu ứng không có trường target (decoy, summon, dashBack, multiRevive, selfDamage) coi mục tiêu là chính u.
 * Trả về các mục tiêu bị hất văng (chỉ tuyệt kỹ) để resolve hất sau khi phát impact.
 */
export function runEffects(b: Battle, u: SimUnit, effects: readonly Effect[], primary: SimUnit | null, ult: boolean, hits: Hit[]) {
  const knocks = new Map<SimUnit, number>();
  const dealt0 = u.dealt;
  // Luật ultPower: hệ số chỉ có hiệu lực trong lần áp này (nội tại kích giữa chừng chạy runEffects riêng, không mang theo).
  const upPrev = u.mem[ULT_POWER_KEY];
  const up = ult ? ultPowerMult(b, u) : 1;
  if (up !== 1) u.mem[ULT_POWER_KEY] = up;
  else if (upPrev !== undefined) delete u.mem[ULT_POWER_KEY];
  // Hợp Kích (combo.ts): hệ số chỉ cho hiệu ứng của chính tuyệt kỹ, nội tại kích giữa chừng (ult false) không mang theo.
  const combo = ult ? undefined : u.mem[COMBO_KEY];
  if (combo !== undefined) delete u.mem[COMBO_KEY];
  let prev: SimUnit[] = [];
  const from = hits.length;
  for (const eff of effects) {
    const targets = 'target' in eff ? resolveTargets(b, u, eff.target, prev, primary, ult) : (u.alive ? [u] : []);
    // Kit.ts: chuỗi lửa, chép tuyệt kỹ, dấu, lấy buff, kéo. Có thể trả mục tiêu riêng cho 'prev' kế.
    if (isKit(eff)) {
      prev = applyKit(b, u, eff, targets, hits, primary, ult, knocks) ?? targets;
      continue;
    }
    // Mùa 2 (kit2.ts): nhịp theo thời gian, sổ ghi. Không có mục tiêu riêng nên 'prev' kế giữ nguyên.
    if (isKit2(eff)) { applyKit2(b, u, eff); continue; }
    applyEffect(b, u, eff, targets, hits, dealt0, from);
    if (ult && eff.kind === 'damage') {
      const kb = eff.knockback ?? (u.melee ? KNOCKBACK : 0);
      if (kb > 0) for (const t of targets) if (t.alive) knocks.set(t, Math.max(kb, knocks.get(t) ?? 0));
    }
    prev = targets;
  }
  if (upPrev !== undefined) u.mem[ULT_POWER_KEY] = upPrev;
  else if (up !== 1) delete u.mem[ULT_POWER_KEY];
  if (combo !== undefined) u.mem[COMBO_KEY] = combo;
  return knocks;
}

/**
 * Chiêu chạm: dùng cường hóa, áp hiệu ứng (đã sửa theo nội tại skillMod của Bảo Vật), chia nộ duyên, phát impact, rồi hất văng.
 * extra: đây là đòn thêm của nội tại extraAttack (không dùng cường hóa, không tự kích thêm lần nữa).
 */
export function resolve(b: Battle, u: SimUnit, skill: SkillDef, ult: boolean, primary: SimUnit | null, extra = false) {
  const hits: Hit[] = [];
  const emp = extra ? 1 : takeEmpower(b, u);
  if (emp !== 1) u.mem[EMPOWER_KEY] = emp;
  const effects = skillEffects(u, skill);
  // Mùa 2: rampAtk perTarget đếm đòn thường liên tiếp cùng mục tiêu; channel đặt tên nhịp theo chiêu đang chạm.
  if (!ult && !extra && primary && u.passives.length) countRamp(u, primary);
  const castPrev = setCasting(skill.id);
  // try/finally: lỡ có lỗi giữa chiêu thì tên chiêu không kẹt lại sang trận sau trong cùng isolate.
  let knocks: ReturnType<typeof runEffects>;
  try { knocks = runEffects(b, u, effects, primary, ult, hits); }
  finally { setCasting(castPrev); }
  if (emp !== 1) delete u.mem[EMPOWER_KEY];
  if (ult) { resonate(b, u, hits); recordUlt(b, u, effects); }
  else if (primary) onHit(b, u, primary, hits, !extra);
  b.emit({ t: 'impact', time: b.time, actor: u.uid, skill: skill.id, ult, hits });
  for (const [t, kb] of knocks) knock(b, u, t, kb);
  if (!ult && !extra && primary) extraAttack(b, u, skill, primary, hits);
}

/**
 * Nội tại extraAttack (bộ Chuyển Việc): đòn thường vừa trúng mục tiêu chính (có sát thương không qua người đỡ) thì với xác
 * suất chance đánh thêm một đòn thường lên đúng mục tiêu đó, ngay trong bước này. Chỉ gọi rng khi tướng có nội tại và đòn
 * trúng. Đòn thêm phát `attack` (windup 0) rồi `impact` cùng thời điểm như một đòn thường, client nhận ra đòn thêm nhờ
 * windup 0 của đòn thường. Đòn thêm không cộng nộ ra đòn, không tính vào actions (rampAtk), đạn đánh xa tới ngay.
 * Nội tại có every đếm đòn chính trúng ở u.mem p_xa<i>, chỉ góp chance ở đòn thứ every, 2 × every..
 */
function extraAttack(b: Battle, u: SimUnit, skill: SkillDef, primary: SimUnit, hits: readonly Hit[]) {
  if (!u.passives.length || u.temp || u.gate) return;
  const landed = hits.some(h => h.kind === 'damage' && h.target === primary.uid && !h.guard);
  let chance = 0;
  const ps = u.passives;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i]!;
    if (p.kind !== 'extraAttack') continue;
    if (p.every !== undefined && p.every > 1) {
      if (!landed) continue;
      const key = `p_xa${i}`;
      const c = (u.mem[key] ?? 0) + 1;
      u.mem[key] = c;
      if (c % p.every === 0) chance += p.chance;
    } else chance += p.chance;
  }
  if (chance <= 0 || !u.alive || !primary.alive) return;
  if (!landed) return;
  if (chance < 1 && !b.rng.chance(chance)) return;
  b.emit({ t: 'attack', time: b.time, actor: u.uid, skill: skill.id, ult: false, target: primary.uid, windup: 0 });
  resolve(b, u, skill, false, primary, true);
}

/**
 * Duyên và trận pháp kiểu echo: đồng đội cùng nhóm với người vừa tung tuyệt kỹ được thêm nộ. Phần Hợp Kích không chia nộ cho
 * người cùng cặp (cả hai vừa cùng tiêu nộ), đồng đội khác vẫn nhận như hai tuyệt kỹ riêng.
 */
function resonate(b: Battle, u: SimUnit, hits: Hit[]) {
  const run = u.action?.combo;
  for (const g of b.groups) {
    if (!g.members.includes(u)) continue;
    for (const m of g.members) {
      if (m === u || !m.alive || (run && (m === run.opener || m === run.partner))) continue;
      b.addRage(m, g.rage);
      hits.push({ target: m.uid, kind: 'rage', value: g.rage, rage: Math.round(m.rage), reason: g.reason });
    }
  }
}

// Sát thương

export function dealDamage(b: Battle, src: SimUnit, dst: SimUnit, eff: Extract<Effect, { kind: 'damage' }>, hits: Hit[]) {
  const rng = b.rng;
  if (dst.statuses.length && hasStatus(dst, 'immune', b.time)) { hits.push({ target: dst.uid, kind: 'immune' }); return; }
  // Né chắc tuyệt kỹ đầu (evadeFirstUlt, không gọi rng), rồi né thường (damage sure thì không né được).
  if (evadeUlt(b, src, dst) || (!eff.sure && !pas(src, 'ignoreDodge') && rng.chance(Math.min(MAX_DODGE, Math.max(0, b.stat(dst, 'dodge')))))) {
    hits.push({ target: dst.uid, kind: 'dodge' });
    dst.lastAttacker = src;
    onDodge(b, dst, src, hits);
    return;
  }
  const dealt0 = src.dealt;
  let atk = b.stat(src, 'atk');
  const ramp = pas(src, 'rampAtk');
  if (ramp) {
    const n = ramp.perTarget ? src.mem.p_rampN ?? 0 : Math.max(0, src.actions - (ramp.skipFirst ? 1 : 0));
    atk *= 1 + ramp.perTurn * Math.min(ramp.maxStacks ?? Infinity, n);
  }
  const round = 1 + Math.floor(b.time / ROUND_SEC);
  let mult = eff.mult;
  if (eff.statScale) mult += b.stat(src, eff.statScale.stat) * eff.statScale.k;
  if (eff.perFoe) mult *= 1 + eff.perFoe * livingFoes(b, src);
  let dmg = atk * mult * (1 + (eff.scalePerRound ?? 0) * (round - 1));
  // Thủ âm (luật giảm thủ cộng giảm thủ của chiêu chồng quá 100%) coi như 0, không thì sát thương nhân vọt hoặc chia cho 0.
  let d = Math.max(0, b.stat(dst, 'def'));
  if (eff.ignoreDef) d *= 1 - Math.min(1, eff.ignoreDef);
  const k = defK(b, src.level);
  dmg *= 1 - d / (d + k);
  const counter = b.content.factions[src.def.faction]?.beats === dst.def.faction;
  if (counter) dmg *= COUNTER_MULT;
  const vsBoss = pas(src, 'damageVsBoss');
  if (vsBoss && dst.boss) dmg *= 1 + vsBoss.value;
  const vsAtk = pas(src, 'damageVsHigherAtk');
  if (vsAtk && b.stat(dst, 'atk') > b.stat(src, 'atk')) dmg *= 1 + vsAtk.value;
  if (eff.missingHpBonus) dmg *= 1 + eff.missingHpBonus * (1 - ratio(dst));
  if (eff.selfMissingHpBonus) dmg *= 1 + eff.selfMissingHpBonus * (1 - ratio(src));
  if (eff.vsControlled && isControlled(dst, b.time)) dmg *= 1 + eff.vsControlled;
  const emp = src.mem[EMPOWER_KEY];
  if (emp) dmg *= emp;
  const up = src.mem[ULT_POWER_KEY];
  if (up !== undefined) dmg *= up;
  const cm = src.mem[COMBO_KEY];
  if (cm !== undefined) dmg *= cm;
  dmg *= passiveDamageMult(b, src, dst) * damageTakenMult(b, dst, src) * passiveTakenMult(b, dst);
  const exec = pas(src, 'executeCrit');
  const crit = eff.crit || (exec !== undefined && ratio(dst) < exec.hpPct) || rng.chance(b.stat(src, 'crit'));
  if (crit) dmg *= CRIT_MULT * critDamageMult(src) * critTakenMult(dst);
  // Hăng máu (core.surge): từ SURGE_START giây sát thương hai phe nhân thêm; trước đó hệ số đúng 1.
  dmg *= b.surgeDmg;
  dmg *= rng.range(0.95, 1.05);
  let amount = Math.max(1, Math.round(dmg));
  // Tam Tài: người đứng trước trong cột (còn sống, đứng gần) đỡ thay một phần.
  let g = dst.guard;
  while (g && !g.alive) g = g.guard;
  if (g && dist(g, dst) <= GUARD_RANGE) {
    const share = Math.round(amount * dst.guardPct);
    if (share > 0 && amount - share >= 1) {
      amount -= share;
      takeDamage(b, src, g, share, false, false, hits, dst.uid);
    }
  }
  amount = shareDamage(b, src, dst, amount, hits);
  takeDamage(b, src, dst, amount, crit, counter, hits);
  // Hút máu: theo máu thật đã trừ của đòn này (không tính phần khiên hút).
  const ls = (eff.lifesteal ?? 0) + lifestealPct(b, src);
  if (ls > 0) healSelf(b, src, Math.round((src.dealt - dealt0) * ls), hits);
}

/**
 * Hằng số K của công thức Thủ theo cấp bên đánh: DEF_K tới cấp DEF_K_LEVEL, trên đó nhân tỷ lệ hệ số cấp của chỉ số
 * (1 + levelStatRate x (cấp - 1)) so với ở DEF_K_LEVEL, mũ DEF_K_POW. Thủ của địch cùng tầm lớn theo cấp, sao và đồ, đo được gần
 * bằng hệ số cấp mũ 2,3, nên phần chặn của trận ngang sức đứng quanh mức cấp 140 thay vì leo tới 96% ở cấp 220.
 */
export function defK(b: Battle, level: number): number {
  if (!(level > DEF_K_LEVEL)) return DEF_K;
  const r = b.content.progression.levelStatRate;
  const x = (1 + r * (level - 1)) / (1 + r * (DEF_K_LEVEL - 1));
  // powDet thay Math.pow: Math.pow không bắt buộc ra cùng bit giữa V8 (server, Android) và JavaScriptCore (iOS).
  return DEF_K * powDet(x, DEF_K_POW);
}

/** Nội tại critDamage (bộ Phông Bạt): chí mạng nhân thêm (1 + value), nhiều nội tại thì cộng value. Không gọi rng. */
function critDamageMult(src: SimUnit): number {
  let v = 0;
  for (const p of src.passives) if (p.kind === 'critDamage') v += p.value;
  return 1 + v;
}

function healSelf(b: Battle, u: SimUnit, amount: number, hits: Hit[]) {
  if (!u.alive || amount <= 0 || !healAllowed(b)) return;
  const hm = healMult(b, u, u);
  if (hm !== 1) amount = Math.round(amount * hm);
  const healed = Math.min(amount, u.maxHp - u.hp);
  if (healed <= 0) return;
  u.hp += healed;
  hits.push({ target: u.uid, kind: 'heal', amount: healed, hp: u.hp });
}

/** Tùy chọn của takeDamage. dot: thiêu, độc (không cộng nộ, không phản, không tính là bị đánh). reflected: sát thương phản lại. */
export interface DamageOpts { dot?: 'burn' | 'poison'; reflected?: boolean }

/**
 * Trừ máu thật (sau khiên), cộng nộ khi bị đánh, hồi sinh, gục, rồi phản đòn. guard: uid người được đỡ thay (Tam Tài).
 * Miễn thương thì chỉ ghi Hit immune.
 */
export function takeDamage(
  b: Battle, src: SimUnit, dst: SimUnit, amount: number, crit: boolean, counter: boolean, hits: Hit[], guard?: string, opts?: DamageOpts
) {
  if (!dst.alive) return;
  if (dst.statuses.length && hasStatus(dst, 'immune', b.time)) { hits.push({ target: dst.uid, kind: 'immune' }); return; }
  const struck = !opts?.dot;
  const reflect = struck && !opts?.reflected && src !== dst ? reflectPct(b, dst) : 0;
  const shielded = absorbDamage(b, dst, src, amount, hits);
  const absorbed = amount - shielded;
  const total = amount;
  // Mùa 2: sổ ghi (kit2.ts) của phe dst đang mở thì ghi phần nhận trước khiên.
  if (b.mem.k_ledger) recordLedger(b, src, dst, total);
  amount = shielded;
  const before = dst.hp;
  dst.hp -= amount;
  src.dealt += Math.min(amount, before);
  if (struck) {
    dst.lastAttacker = src;
    b.addRage(dst, RAGE_WHEN_HIT * b.stat(dst, 'rageGain'));
  }
  let died = false, revived = false, charmedDeath = false;
  if (dst.hp <= 0) {
    const once = pas(dst, 'reviveOnce');
    if (once && !dst.revived) {
      dst.revived = true;
      revived = true;
      dst.hp = Math.round(dst.maxHp * once.hpPct);
    } else if (tryRevive(b, dst)) {
      revived = true;
    } else {
      dst.hp = 0;
      dst.alive = false;
      dst.state = 'dead';
      dst.action = null;
      dst.motion = null;
      // Mùa 2 (charmedKillRage): nhớ đang bị mê hoặc trước khi xóa trạng thái.
      if (dst.statuses.length && isCharmed(dst, b.time)) charmedDeath = true;
      dst.statuses = [];
      died = true;
    }
  }
  const hit: Hit = { target: dst.uid, kind: 'damage', amount, crit, counter, hp: dst.hp, rage: Math.round(dst.rage), died, revived };
  if (guard) hit.guard = guard;
  if (absorbed > 0) hit.absorbed = absorbed;
  if (opts?.dot) hit.dot = opts.dot;
  hits.push(hit);
  if (died) {
    for (const ally of b.units) {
      const r = pas(ally, 'rageOnAllyDeath');
      if (ally.alive && ally.side === dst.side && r) {
        b.addRage(ally, r.value);
        hits.push({ target: ally.uid, kind: 'rage', value: r.value, rage: Math.round(ally.rage) });
      }
    }
    if (dst.temp) onTempDied(b, dst, hits);
    // Nhóm kit: onDeath của dst, onAllyDeath của đồng đội.
    else onUnitDied(b, dst, hits);
    onKill(b, src, dst, hits, charmedDeath);
  } else {
    if (struck) onHurt(b, dst, src, amount, hits);
    checkPhase(b, dst, hits);
  }
  if (reflect > 0 && src.alive) {
    const back = Math.round(total * reflect);
    if (back > 0) takeDamage(b, dst, src, back, false, false, hits, undefined, { reflected: true });
  }
  // Luật thorns: phản phần đã trừ vào máu lên kẻ đánh, kết quả đi riêng trong pulse 'thorns'.
  if (struck && !opts?.reflected && src.alive) {
    const pct = thornsPct(b, src, dst);
    const back = pct > 0 ? Math.round(Math.min(amount, before) * pct) : 0;
    if (back > 0) {
      const own: Hit[] = [];
      takeDamage(b, dst, src, back, false, false, own, undefined, { reflected: true });
      if (own.length) b.emit({ t: 'pulse', time: b.time, source: 'thorns', hits: own });
    }
  }
}

/** Ghi Hit.at (giây sau impact, chỉ để client hiện số bay chia nhịp) cho mọi hit damage từ vị trí from. */
export function stamp(hits: Hit[], from: number, at: number) {
  const v = Math.round(at * 1000) / 1000;
  for (let j = from; j < hits.length; j++) {
    const h = hits[j]!;
    if (h.kind === 'damage' && h.at === undefined) h.at = v;
  }
}

// Điều phối hiệu ứng

/**
 * dealt0: src.dealt lúc chiêu bắt đầu (runEffects truyền), để heal fromDealt biết chiêu đã gây bao nhiêu. from: vị trí đầu lần
 * tung trong hits (khiên perHit đếm địch trúng từ đây).
 */
export function applyEffect(b: Battle, u: SimUnit, eff: Effect, targets: SimUnit[], hits: Hit[], dealt0?: number, from = 0) {
  const now = b.time;
  switch (eff.kind) {
    case 'damage': {
      const n = eff.hits ?? 1;
      for (let i = 0; i < n; i++) {
        const k = hits.length;
        for (const t of targets) if (t.alive) dealDamage(b, u, t, eff, hits);
        // Nhóm kit: beat chỉ để diễn, nhát thứ i hiện số bay sau i × beat giây (Hit.at).
        if (eff.beat && i > 0) stamp(hits, k, i * eff.beat);
      }
      break;
    }
    case 'heal': {
      if (!healAllowed(b)) break;
      const extra = eff.fromDealt && dealt0 !== undefined ? (u.dealt - dealt0) * eff.fromDealt : 0;
      // ultPower nhân phần hồi gốc; phần fromDealt theo sát thương đã nhân sẵn.
      const up = ultPowerNow(u);
      for (const t of targets) {
        if (!t.alive) continue;
        let raw = eff.pctMaxHp ? t.maxHp * eff.pctMaxHp : b.stat(u, 'atk') * eff.mult * HP_SCALE * 0.5;
        if (eff.pctMissingHp) raw += (t.maxHp - t.hp) * eff.pctMissingHp;
        if (up !== 1) raw *= up;
        if (extra) raw += extra;
        const hm = healMult(b, u, t);
        if (hm !== 1) raw *= hm;
        const amount = Math.round(raw);
        const healed = Math.min(amount, t.maxHp - t.hp);
        t.hp += healed;
        hits.push({ target: t.uid, kind: 'heal', amount: healed, hp: t.hp });
      }
      break;
    }
    case 'buff':
      for (const t of targets) {
        t.buffs.push({ stat: eff.stat, value: eff.value, until: now + eff.turns * ROUND_SEC });
        hits.push({ target: t.uid, kind: 'buff', stat: eff.stat, value: eff.value, turns: eff.turns });
      }
      break;
    case 'control':
      applyControl(b, u, eff, targets, hits);
      break;
    case 'rage':
      for (const t of targets) {
        b.addRage(t, eff.value);
        hits.push({ target: t.uid, kind: 'rage', value: eff.value, rage: Math.round(t.rage) });
      }
      break;
    case 'shield': case 'taunt': case 'charm': case 'dot': case 'slow': case 'lifesteal': case 'rageDrain': case 'dispel':
    case 'markTarget': case 'status': case 'selfDamage':
      applyStatusEffect(b, u, eff, targets, hits, from);
      break;
    case 'swap': case 'decoy': case 'summon': case 'dashBack': case 'multiRevive': case 'knock':
      applyMovement(b, u, eff, targets, hits);
      break;
  }
}
