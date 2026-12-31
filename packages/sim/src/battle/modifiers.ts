// Luật biến đổi trận: BattleInput.modifiers. bốn loại đầu (task
// sim-modifiers-more) sáu loại sau. Không có luật thì mọi móc trả giá trị trung tính, không cấp phát, không gọi rng.
//   - stat: hp cộng thẳng vào máu tối đa lúc vào trận (và lúc quái sóng sinh ra), chỉ số khác cộng động qua modifierStat.
//     Cổng không nhận.
//   - noHeal: healAllowed trả false (effects, status, passives phải hỏi trước khi hồi); hồi máu định kỳ của core (regenInColumn)
//     tắt bằng cách đẩy b.nextRegen ra vô cùng.
//   - ragePulse: từ giây every, cứ every giây mọi tướng thật còn sống của phe side được value nộ, phát pulse source 'ragePulse'.
//   - slowZone: ai đứng trong vòng tròn (x, y, r) bị giảm pct (0..1) tốc, cả hai phe.
//   - rowSlow: đơn vị phe side vào trận ở hàng row giảm pct tốc suốt trận (modifierStat). Đơn vị tạm, quái sóng, Cổng không chịu
//     (triệu hồi mang ô của chủ nên phải loại riêng).
//   - ultPower: runEffects đặt hệ số (1 + pct) vào u.mem[ULT_POWER_KEY] trong lúc áp hiệu ứng của tuyệt kỹ; sát thương, hồi máu,
//     khiên, thiêu và độc (lượng mỗi giây chụp lúc áp) nhân hệ số đó. Hiệu ứng nội tại kích trong lúc đó chạy runEffects riêng
//     (ult false) nên không bị nhân. Hút máu và heal fromDealt tính theo sát thương đã nhân nên không nhân lần nữa.
//   - thorns: effects.takeDamage gọi thornsBack sau đòn trực tiếp (không dot, không phản đòn, không phải luật); phản pct phần
//     trừ vào máu (sau khiên) lên kẻ đánh như phản đòn của trạng thái reflect (kẻ đánh vẫn cộng nộ khi trúng, không phản tiếp),
//     phát pulse source 'thorns' ngay lúc đó (trước impact của đòn gây ra nó, cùng thời điểm).
//   - escalate: từ giây every, cứ every giây mọi đơn vị thật còn sống phe side cộng value vào stat; phần cộng dồn ghi ở
//     u.mem[ESC_KEY[stat]] (cộng chung mọi luật escalate cùng stat). hp thì nâng thẳng máu tối đa và máu hiện tại theo máu tối
//     đa lúc vào trận. Phát pulse source 'escalate' (hit buff, turns 0).
//   - hazard: từ giây every, cứ every giây mọi đơn vị thật còn sống (phe side, không ghi là cả hai) mất pct máu tối đa, bỏ qua
//     khiên và miễn thương, không cộng nộ, không làm gục (còn ít nhất 1 máu). Có thể đổi pha boss. Phát pulse source 'hazard'.
//   - ultLock: ultLocked chặn tuyệt kỹ phe side trước giây until, cả tự động (core.think) lẫn lệnh tung tay (core.apply bỏ lệnh
//     như khi chưa đủ nộ). Nộ vẫn tích.
// "Đơn vị thật" như ragePulse: không phải đơn vị tạm (triệu hồi, bù nhìn), không phải Cổng.
// Luật đổi giữa trận. Mọi luật đang chạy nằm ở b.mods (LiveMod): luật gốc của
// BattleInput.modifiers đứng đầu theo thứ tự khai báo (owner null, không bao giờ gỡ), sau đó là luật boss thêm theo thứ tự thêm.
// Trận không có luật boss thì b.mods chỉ là luật gốc, mọi móc chạy y như trước (cùng thứ tự nhịp, cùng giá trị).
//   - HeroDef.startModifiers: thêm ở constructor (giây 0) cho đơn vị có mặt đầu trận; sự kiện (startPhase) và rules
//     reason 'start' phát ở bước đầu tiên qua b.opening.
//   - BossPhase.modifiers: thêm lúc vào pha (enterPhase gọi phaseModifiers ngay sau sự kiện phase, trước bonus, nộ của pha);
//     clearModifiers gỡ trước mọi luật chính đơn vị đó đã thêm (pha trước và startModifiers), không gỡ luật gốc.
//   - Luật thêm ở giây t0: luật có nhịp nhịp đầu ở t0 + every; ultLock.until đổi sang giây trận t0 + until; duration hết hạn ở
//     t0 + duration (expireModifiers đầu bước, trước mọi việc khác của bước đó, phát rules reason 'expire').
//   - Gỡ luật (clear, hết hạn) gỡ cả tác dụng còn lại: stat hp trả máu tối đa (giữ tỷ lệ máu), escalate trừ phần đã cộng dồn,
//     noHeal hết thì hồi định kỳ chạy lại từ mốc ROUND_SEC kế tiếp. Không gọi rng.
import type { Hit, Modifier, PhaseModifier, RuleEntry, SimEvent, StatKey } from '../types';
import { rowOf } from '../formation';
import type { Battle } from './core';
import type { SimUnit } from './state';
import { ROUND_SEC, dist } from './constants';
import { checkPhase } from './phases';

/** Khóa trong SimUnit.mem: hệ số ultPower của tuyệt kỹ đang áp hiệu ứng (chỉ có khi khác 1). */
export const ULT_POWER_KEY = 'mod.ultPower';

/** Khóa trong SimUnit.mem: phần escalate đã cộng dồn theo stat (đơn vị như Buff.value). */
const ESC_KEY: Readonly<Record<StatKey, string>> = {
  hp: 'mod.esc.hp', atk: 'mod.esc.atk', def: 'mod.esc.def', spd: 'mod.esc.spd', crit: 'mod.esc.crit', dodge: 'mod.esc.dodge',
  rageGain: 'mod.esc.rageGain'
};
/** Khóa trong SimUnit.mem: máu tối đa lúc escalate hp cộng lần đầu. */
const ESC_HP0 = 'mod.esc.hp0';

/** Một luật đang chạy trong trận. */
export interface LiveMod {
  /** 0 với luật gốc; luật boss đếm từ 1 trong trận (RuleEntry.id). */
  id: number;
  m: Modifier;
  /** Đơn vị đã thêm (pha boss, startModifiers); null là luật gốc. */
  owner: SimUnit | null;
  /** Giây trận hết hạn (Infinity là tới hết trận). */
  until: number;
  /** Nhịp kế tiếp của luật có nhịp (ragePulse, escalate, hazard). */
  next?: number;
  /** Đã gỡ giữa lúc đang duyệt danh sách cũ (tickModifiers). */
  removed?: boolean;
  /** Luật boss: phần đã cộng lên từng đơn vị (stat hp: máu tối đa; escalate: lượng cộng dồn) để gỡ đúng phần đó. */
  undo?: Map<SimUnit, number>;
}

const pulsed = (m: Modifier): m is Extract<Modifier, { kind: 'ragePulse' | 'escalate' | 'hazard' }> =>
  m.kind === 'ragePulse' || m.kind === 'escalate' || m.kind === 'hazard';

/** Gọi cuối constructor (sau setupMode). */
export function setupModifiers(b: Battle) {
  const mods = b.spec.modifiers;
  if (mods?.length) {
    b.mods = mods.map(m => {
      const lm: LiveMod = { id: 0, m, owner: null, until: Infinity };
      if (pulsed(m) && m.every > 0) lm.next = m.every;
      if (m.kind === 'noHeal') { b.mem['mod.noHeal'] = 1; b.nextRegen = Infinity; }
      if (m.kind === 'thorns') b.mem['mod.thorns'] = 1;
      return lm;
    });
    for (const u of b.units) applyHpModifiers(b, u);
  }
  // Luật boss từ giây 0: đơn vị có mặt đầu trận, theo thứ tự dựng (ô phe trái rồi phe phải).
  for (const u of [...b.units]) {
    const start = u.def.startModifiers;
    const sp = u.def.startPhase;
    if (!start?.length && !sp) continue;
    if (sp) {
      const e: Extract<SimEvent, { t: 'phase' }> = { t: 'phase', time: 0, unit: u.uid, phase: 0 };
      if (sp.name) e.name = sp.name;
      if (sp.line) e.line = sp.line;
      b.opening.push(e);
    }
    if (!start?.length) continue;
    b.opening.push({ t: 'rules', time: 0, reason: 'start', unit: u.uid, add: start.map(pm => addLive(b, u, pm, 0)) });
    // stat hp từ giây 0: ảnh chụp đầu trận phải khớp máu tối đa mới.
    if (start.some(m => m.kind === 'stat' && m.stat === 'hp')) {
      for (const x of b.units) {
        const snap = b.snaps.find(s => s.uid === x.uid);
        if (snap) { snap.maxHp = x.maxHp; snap.hp = x.hp; }
      }
    }
  }
}

/**
 * Vào pha boss (phases.enterPhase): clear thì gỡ mọi luật u đã thêm, rồi thêm list. Phát rules reason 'phase' khi có đổi.
 */
export function phaseModifiers(b: Battle, u: SimUnit, list: readonly PhaseModifier[] | undefined, clear: boolean) {
  const mine = clear ? b.mods.filter(x => x.owner === u) : [];
  for (const lm of mine) removeLive(b, lm);
  const remove = mine.map(lm => lm.id);
  const add = list?.length ? list.map(pm => addLive(b, u, pm, b.time)) : [];
  if (!remove.length && !add.length) return;
  const e: Extract<SimEvent, { t: 'rules' }> = { t: 'rules', time: b.time, reason: 'phase', unit: u.uid };
  if (add.length) e.add = add;
  if (remove.length) e.remove = remove;
  b.emit(e);
}

/** Đầu mỗi bước: gỡ luật boss đã hết hạn (now >= until), phát rules reason 'expire'. */
export function expireModifiers(b: Battle, now: number) {
  if (!b.timedMods) return;
  let gone: LiveMod[] | null = null;
  for (const lm of b.mods) if (lm.until <= now + 1e-9) (gone ??= []).push(lm);
  if (!gone) return;
  for (const lm of gone) removeLive(b, lm);
  b.emit({ t: 'rules', time: now, reason: 'expire', remove: gone.map(lm => lm.id) });
}

/** Thêm một luật boss ở giây t0. Trả mục cho sự kiện rules. */
function addLive(b: Battle, owner: SimUnit, pm: PhaseModifier, t0: number): RuleEntry {
  const { duration, ...rest } = pm as PhaseModifier & { duration?: number };
  let m = rest as Modifier;
  let until = duration !== undefined && duration > 0 ? t0 + duration : Infinity;
  if (m.kind === 'ultLock') {
    m = { ...m, until: t0 + m.until };
    until = Math.min(until, m.until);
  }
  const id = (b.mem['mod.seq'] = (b.mem['mod.seq'] ?? 0) + 1);
  const lm: LiveMod = { id, m, owner, until };
  if (pulsed(m) && m.every > 0) lm.next = t0 + m.every;
  if (m.kind === 'noHeal') {
    b.mem['mod.noHeal'] = (b.mem['mod.noHeal'] ?? 0) + 1;
    b.nextRegen = Infinity;
  }
  if (m.kind === 'thorns') b.mem['mod.thorns'] = (b.mem['mod.thorns'] ?? 0) + 1;
  if (until < Infinity) b.timedMods++;
  b.mods = [...b.mods, lm];
  if (m.kind === 'stat' && m.stat === 'hp') for (const u of b.units) phaseHp(lm, u);
  const entry: RuleEntry = { id, mod: m };
  if (until < Infinity) entry.until = until;
  return entry;
}

/** Gỡ một luật boss và tác dụng còn lại của nó. */
function removeLive(b: Battle, lm: LiveMod) {
  if (lm.removed || !lm.owner) return;
  lm.removed = true;
  b.mods = b.mods.filter(x => x !== lm);
  if (lm.until < Infinity) b.timedMods--;
  const m = lm.m;
  if (m.kind === 'noHeal') {
    const n = (b.mem['mod.noHeal'] ?? 1) - 1;
    if (n > 0) b.mem['mod.noHeal'] = n;
    else {
      delete b.mem['mod.noHeal'];
      // Hồi định kỳ chạy lại từ mốc ROUND_SEC kế tiếp (không bù các mốc đã lỡ).
      b.nextRegen = (Math.floor(b.time / ROUND_SEC + 1e-9) + 1) * ROUND_SEC;
    }
  }
  if (m.kind === 'thorns') {
    const n = (b.mem['mod.thorns'] ?? 1) - 1;
    if (n > 0) b.mem['mod.thorns'] = n; else delete b.mem['mod.thorns'];
  }
  if (!lm.undo) return;
  for (const [u, amt] of lm.undo) {
    if (m.kind === 'stat' || (m.kind === 'escalate' && m.stat === 'hp')) {
      if (!u.alive) continue;
      const ratio = u.maxHp > 0 ? u.hp / u.maxHp : 1;
      u.maxHp = Math.max(1, u.maxHp - amt);
      u.hp = Math.max(1, Math.min(u.maxHp, Math.round(u.maxHp * ratio)));
    } else if (m.kind === 'escalate') {
      const key = ESC_KEY[m.stat];
      const v = (u.mem[key] ?? 0) - amt;
      if (Math.abs(v) < 1e-9) delete u.mem[key]; else u.mem[key] = v;
    }
  }
}

/** Luật boss stat hp lên u (còn sống, không phải Cổng): nhân máu tối đa giữ tỷ lệ máu, ghi phần cộng để gỡ. */
function phaseHp(lm: LiveMod, u: SimUnit) {
  const m = lm.m;
  if (m.kind !== 'stat' || m.stat !== 'hp' || m.side !== u.side || !u.alive || u.gate) return;
  const add = Math.round(u.maxHp * m.value);
  if (!add) return;
  const ratio = u.maxHp > 0 ? u.hp / u.maxHp : 1;
  const before = u.maxHp;
  u.maxHp = Math.max(1, u.maxHp + add);
  u.hp = Math.max(1, Math.min(u.maxHp, Math.round(u.maxHp * ratio)));
  (lm.undo ??= new Map()).set(u, (lm.undo.get(u) ?? 0) + (u.maxHp - before));
}

/** Đơn vị nhận luật theo nhịp: thật (không tạm, không Cổng), còn sống. */
const real = (u: SimUnit) => u.alive && !u.temp && !u.gate;

/** Cuối mỗi bước: ragePulse, escalate, hazard. */
export function tickModifiers(b: Battle, now: number) {
  // Duyệt bản chụp: hazard có thể đổi pha boss giữa vòng, pha thêm, gỡ luật bằng cách thay b.mods (luật vừa gỡ có removed).
  const mods = b.mods;
  if (!mods.length) return;
  for (let i = 0; i < mods.length; i++) {
    const lm = mods[i]!;
    const m = lm.m;
    if (!pulsed(m) || lm.removed) continue;
    const next = lm.next;
    if (next === undefined || now + 1e-9 < next) continue;
    lm.next = next + m.every;
    const hits: Hit[] = [];
    if (m.kind === 'ragePulse') {
      for (const u of b.units) {
        if (!real(u) || u.side !== m.side) continue;
        b.addRage(u, m.value);
        hits.push({ target: u.uid, kind: 'rage', value: m.value, rage: Math.round(u.rage) });
      }
    } else if (m.kind === 'escalate') {
      for (const u of b.units) {
        if (!real(u) || u.side !== m.side) continue;
        const amt = escalate(u, m.stat, m.value);
        if (lm.owner) (lm.undo ??= new Map()).set(u, (lm.undo.get(u) ?? 0) + amt);
        hits.push({ target: u.uid, kind: 'buff', stat: m.stat, value: m.value, turns: 0 });
      }
    } else {
      for (const u of b.units) {
        if (!real(u) || (m.side !== undefined && u.side !== m.side)) continue;
        const amount = Math.min(Math.round(u.maxHp * m.pct), u.hp - 1);
        if (amount <= 0) continue;
        u.hp -= amount;
        hits.push({ target: u.uid, kind: 'damage', amount, crit: false, counter: false, hp: u.hp, rage: Math.round(u.rage), died: false, revived: false });
        checkPhase(b, u, hits);
      }
    }
    if (hits.length) b.emit({ t: 'pulse', time: now, source: m.kind, hits });
  }
}

/**
 * Một nhịp escalate lên u. hp nâng máu tối đa và máu hiện tại theo máu tối đa lúc cộng lần đầu. Trả phần đã cộng (hp: máu tối đa
 * thật sự tăng; chỉ số khác: value).
 */
function escalate(u: SimUnit, stat: StatKey, value: number): number {
  if (stat !== 'hp') { u.mem[ESC_KEY[stat]] = (u.mem[ESC_KEY[stat]] ?? 0) + value; return value; }
  const hp0 = u.mem[ESC_HP0] ??= u.maxHp;
  const add = Math.round(hp0 * value);
  const before = u.maxHp;
  u.maxHp = Math.max(1, u.maxHp + add);
  u.hp = Math.max(1, Math.min(u.maxHp, u.hp + add));
  return u.maxHp - before;
}

/** Phần cộng thêm vào chỉ số do luật biến đổi (stat, slowZone theo vị trí, rowSlow, escalate). Đơn vị như Buff.value. */
export function modifierStat(b: Battle, u: SimUnit, k: StatKey): number {
  const mods = b.mods;
  if (!mods.length || u.gate) return 0;
  let v = 0;
  for (const { m } of mods) {
    if (m.kind === 'stat') { if (m.stat === k && m.side === u.side) v += m.value; }
    else if (m.kind === 'slowZone') { if (k === 'spd' && dist(u, m) <= m.r) v -= m.pct; }
    else if (m.kind === 'rowSlow') { if (k === 'spd' && m.side === u.side && !u.temp && !u.wave && rowOf(u.cell) === m.row) v -= m.pct; }
  }
  if (k !== 'hp') {
    const e = u.mem[ESC_KEY[k]];
    if (e) v += e;
  }
  return v;
}

/** false khi có noHeal: hồi máu, hồi định kỳ, hút máu đều bỏ. */
export function healAllowed(b: Battle): boolean {
  return !b.mem['mod.noHeal'];
}

/** Hệ số ultPower cho tuyệt kỹ của u (1 khi không có luật). */
export function ultPowerMult(b: Battle, u: SimUnit): number {
  const mods = b.mods;
  if (!mods.length) return 1;
  let m = 1;
  for (const { m: x } of mods) if (x.kind === 'ultPower' && x.side === u.side) m *= 1 + x.pct;
  return Math.max(0, m);
}

/** Hệ số ultPower đang áp cho hiệu ứng u tung lúc này (1 khi không phải tuyệt kỹ hay không có luật). */
export function ultPowerNow(u: SimUnit): number {
  return u.mem[ULT_POWER_KEY] ?? 1;
}

/** Phe của u đang bị ultLock (trước giây until). */
export function ultLocked(b: Battle, u: SimUnit, now: number): boolean {
  const mods = b.mods;
  if (!mods.length) return false;
  for (const { m } of mods) if (m.kind === 'ultLock' && m.side === u.side && now < m.until) return true;
  return false;
}

/**
 * Phần thorns phải phản khi dst (phe có luật) mất taken máu vì đòn trực tiếp của src. 0 khi không có luật, cùng một người, hoặc
 * dst là đơn vị tạm, Cổng. effects.takeDamage gọi rồi tự trừ máu src và phát pulse.
 */
export function thornsPct(b: Battle, src: SimUnit, dst: SimUnit): number {
  if (!b.mem['mod.thorns'] || src === dst || dst.temp || dst.gate) return 0;
  let pct = 0;
  for (const { m } of b.mods) if (m.kind === 'thorns' && m.side === dst.side) pct += m.pct;
  return pct;
}

/**
 * Modifier stat hp: nhân máu tối đa (và máu hiện tại) của u, sửa snap cho khớp. Gọi một lần cho mỗi đơn vị lúc vào sân (đầu trận,
 * quái sóng). Luật gốc cộng gộp như trước; luật boss stat hp đang chạy áp riêng từng luật sau đó để gỡ được.
 */
export function applyHpModifiers(b: Battle, u: SimUnit) {
  const mods = b.mods;
  if (!mods.length || u.gate) return;
  let pct = 0;
  for (const { m, owner } of mods) if (!owner && m.kind === 'stat' && m.stat === 'hp' && m.side === u.side) pct += m.value;
  let changed = false;
  if (pct) {
    // Giữ tỷ lệ máu (đơn vị vào trận không đầy máu, UnitInput.hp); đầy máu thì như cũ.
    const ratio = u.maxHp > 0 ? u.hp / u.maxHp : 1;
    u.maxHp = Math.max(1, Math.round(u.maxHp * (1 + pct)));
    u.hp = ratio >= 1 ? u.maxHp : Math.max(1, Math.round(u.maxHp * ratio));
    changed = true;
  }
  for (const lm of mods) {
    if (!lm.owner || lm.m.kind !== 'stat' || lm.m.stat !== 'hp') continue;
    phaseHp(lm, u);
    changed = true;
  }
  if (!changed) return;
  const snap = b.snaps.find(s => s.uid === u.uid);
  if (snap) { snap.maxHp = u.maxHp; snap.hp = u.hp; }
}
