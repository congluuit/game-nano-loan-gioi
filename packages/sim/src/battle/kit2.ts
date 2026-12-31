// Mùa 2: móc sim để bỏ kit xấp xỉ của 5 tướng Mùa 2.
//   channel   nhịp theo thời gian (Thỏ Ngọc Giã Thuốc của Hằng Nga): mỗi nhịp áp hiệu ứng như người tung, phát impact riêng
//             skill `<id chiêu>_beat` (client diễn như nội tại tự phát, không vung đòn, không đụng timeline đang chờ).
//   ledger    sổ ghi (Báo Cáo Cuối Năm của Ông Táo): ghi sát thương phe mình nhận trong lúc sổ mở, hết giờ trả một phần chia đều
//             lên địch. Sự kiện ledger mang nguồn (đồng minh nhận, kẻ gây) để client vẽ sổ trả đòn theo sim.
//   healMult  hệ số hồi máu: nội tại healPower của người hồi, duyên healTaken của phe người nhận.
//   steady    rowBonus có steady: đứng đúng hàng đủ đồng đội thì miễn hất, kéo, đổi chỗ.
//   rampAtk perTarget (Đại Hiệp Đòi Nợ): đếm đòn thường liên tiếp vào cùng một mục tiêu.
// Quy ước như kit.ts: trận không dùng móc nào ở đây thì không gọi rng, không thêm sự kiện, các hệ số bằng 1, nên kết quả cũ
// giữ nguyên (test sim tất định và vân tay chiến dịch).
import { rowOf } from '../formation';
import type { Effect, Hit, SimEvent } from '../types';
import type { Battle } from './core';
import type { SimUnit } from './state';
import { pas } from './state';
import { runEffects, takeDamage } from './effects';
import { damageTakenMult, isCharmed } from './status';
import { nearest, ratio } from './targeting';

const EPS = 1e-6;

export type Kit2Effect = Extract<Effect, { kind: 'channel' | 'ledger' }>;
export const isKit2 = (e: Effect): e is Kit2Effect => e.kind === 'channel' || e.kind === 'ledger';

type ChannelEff = Extract<Effect, { kind: 'channel' }>;
type LedgerAdd = NonNullable<Extract<SimEvent, { t: 'ledger' }>['add']>[number];

interface Channel { u: SimUnit; skill: string; eff: ChannelEff; next: number; left: number }
interface Ledger { u: SimUnit; until: number; pct: number; total: number; pending: LedgerAdd[] }
interface State { channels: Channel[]; ledgers: Ledger[] }

const states = new WeakMap<Battle, State>();

function state(b: Battle): State {
  let s = states.get(b);
  if (!s) states.set(b, s = { channels: [], ledgers: [] });
  return s;
}

/**
 * Chiêu đang chạm (resolve của effects.ts đặt rồi trả lại, chạy đồng bộ nên một biến đủ), để nhịp channel đặt tên impact theo
 * chiêu. Trả về tên cũ để trả lại sau (resolve lồng nhau ở đòn thêm).
 */
let casting: string | null = null;
export function setCasting(skill: string | null): string | null {
  const old = casting;
  casting = skill;
  return old;
}

/** Áp channel hoặc ledger (runEffects gọi). */
export function applyKit2(b: Battle, u: SimUnit, eff: Kit2Effect) {
  const s = state(b);
  if (eff.kind === 'channel') {
    if (!(eff.count > 0) || !(eff.every > 0)) return;
    const skill = `${casting ?? `passive_${u.def.id}`}_beat`;
    s.channels.push({ u, skill, eff, next: b.time + (eff.first ?? eff.every), left: Math.floor(eff.count) });
    return;
  }
  if (!u.alive || !(eff.seconds > 0)) return;
  const until = b.time + eff.seconds;
  let l = s.ledgers.find(x => x.u === u);
  if (l) { l.until = Math.max(l.until, until); l.pct = eff.pct; }
  else s.ledgers.push(l = { u, until, pct: eff.pct, total: 0, pending: [] });
  b.mem.k_ledger = s.ledgers.length;
  b.emit({ t: 'ledger', time: b.time, unit: u.uid, phase: 'open', until: l.until, total: Math.round(l.total), hits: [] });
}

/** takeDamage gọi khi dst nhận amount (trước khiên) từ src: sổ đang mở của phe dst ghi lại. */
export function recordLedger(b: Battle, src: SimUnit, dst: SimUnit, amount: number) {
  if (!b.mem.k_ledger || src.side === dst.side || dst.gate || amount <= 0) return;
  const s = states.get(b);
  if (!s) return;
  for (const l of s.ledgers) {
    if (l.u.side !== dst.side || b.time > l.until + EPS) continue;
    l.total += amount;
    const last = l.pending.find(p => p.target === dst.uid && p.src === src.uid);
    if (last) last.amount += amount;
    else l.pending.push({ target: dst.uid, src: src.uid, amount });
  }
}

/** Cuối mỗi bước (core.step): nhịp channel tới giờ, sổ phát khoản mới, hết giờ thì trả hoặc bỏ. */
export function tickKit2(b: Battle, now: number) {
  const s = states.get(b);
  if (!s || (!s.channels.length && !s.ledgers.length)) return;
  if (s.channels.length) {
    for (const ch of [...s.channels]) {
      while (ch.left > 0 && now + EPS >= ch.next && !b.done) {
        ch.left--;
        ch.next += ch.eff.every;
        beat(b, ch);
      }
    }
    s.channels = s.channels.filter(ch => ch.left > 0);
  }
  if (s.ledgers.length) {
    for (const l of [...s.ledgers]) {
      flush(b, l);
      if (!l.u.alive) {
        b.emit({ t: 'ledger', time: now, unit: l.u.uid, phase: 'drop', until: l.until, total: Math.round(l.total), hits: [] });
        s.ledgers = s.ledgers.filter(x => x !== l);
      } else if (now + EPS >= l.until) {
        s.ledgers = s.ledgers.filter(x => x !== l);
        pay(b, l);
      }
    }
    b.mem.k_ledger = s.ledgers.length;
  }
}

/** Một nhịp: áp hiệu ứng như người tung (bị mê hoặc thì vẫn nhắm như thường), phát impact `<chiêu>_beat`. */
function beat(b: Battle, ch: Channel) {
  const u = ch.u;
  // Mê hoặc làm hiệu ứng không phải tuyệt kỹ đổi phe mục tiêu khi primary rỗng; nhịp của sinh vật riêng nên đưa một địch làm
  // primary để giữ phe như thường.
  const primary = u.alive && isCharmed(u, b.time) ? nearest(u, b.units.filter(x => x.alive && x.side !== u.side)) ?? null : null;
  const hits: Hit[] = [];
  runEffects(b, u, ch.eff.effects, primary, false, hits);
  b.emit({ t: 'impact', time: b.time, actor: u.uid, skill: ch.skill, ult: false, hits });
}

function flush(b: Battle, l: Ledger) {
  if (!l.pending.length) return;
  const add = l.pending.map(p => ({ ...p, amount: Math.round(p.amount) }));
  l.pending = [];
  b.emit({ t: 'ledger', time: b.time, unit: l.u.uid, phase: 'add', until: l.until, total: Math.round(l.total), add, hits: [] });
}

/** Trả pct tổng đã ghi, chia đều lên địch thật còn sống; như phản đòn: không bị phản lại, không ghi vào sổ phe kia. */
function pay(b: Battle, l: Ledger) {
  const u = l.u;
  const foes = b.units.filter(x => x.alive && x.side !== u.side && !x.temp && !x.gate);
  const hits: Hit[] = [];
  const amount = l.total * l.pct;
  if (foes.length && amount > 0) {
    const each = amount / foes.length;
    for (const f of foes) {
      if (!f.alive) continue;
      const dmg = Math.max(1, Math.round(each * damageTakenMult(b, f, u)));
      takeDamage(b, u, f, dmg, false, false, hits, undefined, { reflected: true });
    }
  }
  b.emit({ t: 'ledger', time: b.time, unit: u.uid, phase: 'pay', until: l.until, total: Math.round(l.total), hits });
}

// Hồi máu

/**
 * Hệ số hồi máu src gây cho t: (1 + tổng healPower của src đang hợp) × (1 + healTaken của phe t) × hăng máu (core.surgeHeal, từ
 * SURGE_START giây). Không có gì thì 1. healTaken mỗi phe do core dựng từ duyên (b.mem.k_heal0, k_heal1).
 */
export function healMult(b: Battle, src: SimUnit, t: SimUnit): number {
  let m = b.surgeHeal;
  const taken = t.side === 0 ? b.mem.k_heal0 : b.mem.k_heal1;
  if (taken) m *= 1 + taken;
  if (!src.passives.length) return m;
  let v = 0;
  for (const p of src.passives) {
    if (p.kind !== 'healPower') continue;
    if (p.after !== undefined && b.time + EPS < p.after) continue;
    if (p.below !== undefined && !(ratio(t) < p.below)) continue;
    v += p.value;
  }
  return v ? m * (1 + v) : m;
}

// Đứng vững theo hàng

/** rowBonus steady của t đang bật (hàng xuất phát đúng, đủ đồng đội cùng hàng lúc vào trận). Nhớ ở t.mem.p_steady. */
export function steadyRow(b: Battle, t: SimUnit): boolean {
  if (!t.passives.length || t.temp || t.gate) return false;
  const c = t.mem.p_steady;
  if (c !== undefined) return c === 1;
  let ok = false;
  const row = rowOf(t.cell);
  for (const p of t.passives) {
    if (p.kind !== 'rowBonus') continue;
    for (const r of p.rows) {
      if (!r.steady || r.row !== row) continue;
      const mates = b.units.filter(x => x !== t && x.side === t.side && !x.temp && !x.gate && !x.wave && rowOf(x.cell) === row).length;
      if (mates >= (r.minAllies ?? 0)) ok = true;
    }
  }
  t.mem.p_steady = ok ? 1 : 0;
  return ok;
}

// RampAtk perTarget

/** Đòn thường của u bắt đầu chạm primary: rampAtk perTarget đếm đòn liên tiếp cùng mục tiêu (đổi mục tiêu thì về 1). */
export function countRamp(u: SimUnit, primary: SimUnit) {
  const r = pas(u, 'rampAtk');
  if (!r?.perTarget) return;
  if (u.mem.p_rampT !== primary.index) { u.mem.p_rampT = primary.index; u.mem.p_rampN = 0; }
  u.mem.p_rampN = (u.mem.p_rampN ?? 0) + 1;
}
