// Chế độ trận: defense có Cổng và sóng quái, boss tính sát thương.
// Cổng sinh bằng b.spawn({ kind: 'gate', def: GATE_DEF, hp, ... }) ngay trong constructor, quái bằng b.spawn({ kind: 'wave', ... })
// khi tới giây at của sóng. Trạng thái chế độ nằm trong b.mem với khóa 'def.*'.
// Luật defense:
//   - Cổng của phe trái đứng giữa mép dưới sân, không đi, không đánh, không nộ, không tính là người thật.
//   - Sóng thứ i (xếp theo at, đếm từ 1) tới giây at thì phát sự kiện wave rồi sinh từng quái ở mép trên, cột theo cell % 3.
//   - Hoãn sóng: tới giờ mà số đơn vị sống trên sân (hai phe, gồm đơn vị tạm, không tính Cổng) cộng số quái của sóng
//     đó vượt FIELD_UNIT_CAP thì sóng chờ, sinh ở bước đầu tiên đủ chỗ (sóng sau xếp hàng sau nó). Đủ 5 tướng ta thì quái sống
//     không quá 13; giữ sân khoảng 18 đơn vị khi đội ta kẹt (Ác Mộng từng lên 19 đến 21). Phe phải hết quái thì sóng luôn sinh để
//     trận không đứng. Hạn giờ trận không đổi nên hoãn lâu là thiếu giờ dọn. Tất định: chỉ đọc trạng thái trận.
//   - Quái (mọi đơn vị phe phải) ưu tiên đi tới Cổng; đánh tướng chặn đường khi bị khiêu khích, mê hoặc, khi tướng ta tới gần
//     BLOCK_RADIUS (đỡ đòn và bù nhìn tính gần hơn TAUNT_BONUS) hoặc áp sát (luật tự vệ của core). Quái đánh xa chỉ nhắm Cổng
//     khi Cổng trong tầm bắn, không thì bắn tướng ta trong tầm như thường.
//   - Thắng khi đã sinh hết sóng và quái chết hết mà Cổng còn. Thua khi Cổng vỡ, khi tướng ta ngã hết, hoặc hết giờ.
import { activePassives, applyBonuses, colOf, heroStats, rowOf } from '../formation';
import type { BattleLog, HeroDef, UnitInput, Wave } from '../types';
import type { Battle } from './core';
import type { SimUnit } from './state';
import { ATTACK_RANGE, DEFAULT_MAX_TIME, FIELD, HP_SCALE, TAUNT_BONUS, dist } from './constants';
import { hasStatus } from './status';
import { applyHpModifiers } from './modifiers';

// Hằng số chế độ defense
/** Máu Cổng khi BattleInput.gate bỏ trống (máu trong trận, không nhân HP_SCALE). */
export const DEFAULT_GATE_HP = 30000;
/** Cổng đứng giữa mép dưới sân (trong FIELD để quái cận chiến với tới). */
export const GATE_POS = { x: FIELD.w / 2, y: FIELD.maxY } as const;
/** Ô của Cổng: -1 để không trùng hàng, cột của tướng nào (luật allyRow, allyColumn, whileAloneInRow...). */
export const GATE_CELL = -1;
/** Quái sinh gần mép trên: hàng sau (ô 6..8) ở WAVE_Y, mỗi hàng lên trước thêm WAVE_ROW_GAP px. Thấp hơn mép 50 px để khi camera
 *  defense lùi ra, quái mới sinh không nằm dưới dải HUD trên (bước ghép). */
export const WAVE_Y = FIELD.minY + 50;
export const WAVE_ROW_GAP = 40;
/** maxTime không ghi thì trận kéo tới sóng cuối cộng chừng này giây (ít nhất DEFAULT_MAX_TIME). */
export const DEFENSE_TAIL = 40;
/** Trần đơn vị sống trên sân (không tính Cổng) khi sinh sóng mới (xem luật hoãn sóng ở đầu file). */
export const FIELD_UNIT_CAP = 18;
/** Quái bỏ Cổng, quay sang đánh tướng ta đứng trong bán kính này (đỡ đòn, bù nhìn tính gần hơn TAUNT_BONUS). */
export const BLOCK_RADIUS = 140;

/** HeroDef của Cổng Thiên Thư: không chỉ số đánh, không thủ, không né, máu lấy từ BattleInput.gate. */
export const GATE_DEF: HeroDef = {
  id: 'gate', name: 'Cổng Thiên Thư', title: '', faction: 'gate', role: 'tank', rarity: 'R',
  base: { hp: 1, atk: 0, def: 0, spd: 0, crit: 0, dodge: 0, rageGain: 0 },
  basic: { id: 'gate_idle', name: '', vfx: 'none', color: '#c9a24a', effects: [{ kind: 'rage', target: 'self', value: 0 }] },
  ultimate: { id: 'gate_idle', name: '', vfx: 'none', color: '#c9a24a', effects: [{ kind: 'rage', target: 'self', value: 0 }] },
  passive: { name: '', desc: '', effect: { kind: 'none' } },
  quote: '', tint: '#c9a24a', monster: true, tags: ['gate']
};

/** Gọi cuối constructor: dựng Cổng, đặt hạn giờ mặc định của defense. */
export function setupMode(b: Battle) {
  if (b.mode !== 'defense') return;
  const gate = b.spawn({
    kind: 'gate', side: 0, def: GATE_DEF, x: GATE_POS.x, y: GATE_POS.y, level: 1, star: 1, cell: GATE_CELL,
    hp: Math.max(1, Math.round(b.spec.gate?.hp ?? DEFAULT_GATE_HP))
  });
  b.mem['def.gate'] = gate.index;
  b.mem['def.next'] = 0;
  if (b.spec.maxTime === undefined) {
    const last = waveOrder(b).reduce((m, w) => Math.max(m, w.at), 0);
    b.maxTime = Math.max(DEFAULT_MAX_TIME, last + DEFENSE_TAIL);
  }
}

/** Đầu mỗi bước: giữ Cổng đứng yên, tới giờ thì sinh sóng (phát wave rồi spawn từng quái). */
export function tickWaves(b: Battle, now: number) {
  if (b.mode !== 'defense') return;
  const gate = gateOf(b);
  if (gate?.alive) {
    // Cổng không bao giờ dời chỗ: đẩy nhau, hất văng, đổi chỗ đều trả về chỗ cũ.
    gate.x = GATE_POS.x;
    gate.y = GATE_POS.y;
    gate.motion = null;
    gate.state = 'idle';
  }
  const total = b.spec.waves?.length ?? 0;
  let next = b.mem['def.next'] ?? 0;
  if (next >= total) return;
  const order = waveOrder(b);
  while (next < total && order[next]!.at <= now + 1e-9) {
    const field = fieldCount(b);
    if (field.foes > 0 && field.all + order[next]!.units.length > FIELD_UNIT_CAP) break;
    next++;
    b.mem['def.next'] = next;
    spawnWave(b, order[next - 1]!, next, total);
  }
}

/**
 * Luật thắng thua riêng của chế độ. undefined: dùng luật mặc định (hết người thật một phe). null: chưa phân thắng bại.
 * 0 hoặc 1: phe thắng.
 */
export function modeEnd(b: Battle): 0 | 1 | null | undefined {
  if (b.mode !== 'defense') return undefined;
  if (!gateOf(b)?.alive) return 1;
  let heroes = 0, foes = 0;
  for (const u of b.units) if (u.alive && !u.temp && !u.gate) { if (u.side === 0) heroes++; else foes++; }
  if (heroes === 0) return 1;
  if (foes === 0 && (b.mem['def.next'] ?? 0) >= (b.spec.waves?.length ?? 0)) return 0;
  return null;
}

/** Mục tiêu bắt buộc theo chế độ (quái đi tới Cổng). null: chọn như thường (pickTarget, khiêu khích, mê hoặc). */
export function modeTarget(b: Battle, u: SimUnit): SimUnit | null {
  if (b.mode !== 'defense' || u.side !== 1) return null;
  const gate = gateOf(b);
  if (!gate?.alive) return null;
  const now = b.time;
  if (hasStatus(u, 'taunt', now) || hasStatus(u, 'charm', now)) return release(u, now);
  // Tướng chặn đường: gần nhất trong BLOCK_RADIUS, đỡ đòn và bù nhìn hút đòn như luật TAUNT_BONUS.
  let block: SimUnit | null = null, bd = Infinity;
  for (const f of b.units) {
    if (!f.alive || f.side === u.side || f.gate || hasStatus(f, 'stealth', now)) continue;
    const d = dist(u, f) - (f.def.role === 'tank' || f.temp?.kind === 'decoy' ? TAUNT_BONUS : 0);
    if (d <= BLOCK_RADIUS && d < bd - 1e-6) { bd = d; block = f; }
  }
  if (block) return force(u, block);
  if (!u.melee && dist(u, gate) > ATTACK_RANGE) return release(u, now);
  return force(u, gate);
}

/** Số liệu ghi vào BattleLog.score. undefined: không ghi. */
export function modeScore(b: Battle): BattleLog['score'] | undefined {
  if (b.mode === 'defense') {
    const gate = gateOf(b);
    const order = waveOrder(b);
    const spawned = b.mem['def.next'] ?? 0;
    let cleared = 0;
    for (let i = 1; i <= spawned; i++) {
      const first = b.mem[`def.w${i}`]!;
      let alive = false;
      for (let k = first; k < first + order[i - 1]!.units.length; k++) if (b.units[k]?.alive) { alive = true; break; }
      if (!alive) cleared++;
    }
    return { gateHp: Math.max(0, gate?.hp ?? 0), gateMaxHp: gate?.maxHp ?? 0, wavesCleared: cleared, wavesTotal: order.length };
  }
  if (b.mode === 'boss') return { bossDamage: bossDamage(b) };
  return undefined;
}

// Bên trong

/** Đơn vị sống trên sân: tất cả (hai phe, gồm đơn vị tạm, không tính Cổng) và riêng phe phải. */
function fieldCount(b: Battle): { all: number; foes: number } {
  let all = 0, foes = 0;
  for (const u of b.units) {
    if (!u.alive || u.gate) continue;
    all++;
    if (u.side === 1) foes++;
  }
  return { all, foes };
}

function gateOf(b: Battle): SimUnit | undefined {
  const i = b.mem['def.gate'];
  return i === undefined ? undefined : b.units[i];
}

/** Sóng xếp theo at (sort ổn định: cùng at giữ thứ tự đầu vào). */
function waveOrder(b: Battle): Wave[] {
  return [...(b.spec.waves ?? [])].sort((a, c) => a.at - c.at);
}

function force(u: SimUnit, t: SimUnit): SimUnit {
  u.mem.modeForced = 1;
  return t;
}

/** Thôi ép mục tiêu: chọn lại ngay ở bước này thay vì giữ mục tiêu ép cũ tới hạn RETARGET. */
function release(u: SimUnit, now: number): null {
  if (u.mem.modeForced) { u.mem.modeForced = 0; u.retargetAt = now; }
  return null;
}

function spawnWave(b: Battle, w: Wave, index: number, total: number) {
  b.emit({ t: 'wave', time: b.time, index, total });
  b.mem[`def.w${index}`] = b.units.length;
  // Sắp theo ô để uid ổn định bất kể thứ tự trong dữ liệu.
  for (const unit of [...w.units].sort((a, c) => a.cell - c.cell)) {
    const col = ((colOf(unit.cell) % 3) + 3) % 3;
    const row = Math.min(2, Math.max(0, rowOf(unit.cell)));
    const u = b.spawn({
      kind: 'wave', side: 1, heroId: unit.heroId, x: FIELD.cols[col]!, y: WAVE_Y + (2 - row) * WAVE_ROW_GAP,
      level: unit.level, star: unit.star, boss: unit.boss, name: unit.name, cell: unit.cell
    });
    if (unit.awakened || unit.transcend || unit.bonus?.length) regrow(b, u, unit);
    applyHpModifiers(b, u);
  }
}

/** Spawn chỉ tính cấp, sao, boss: quái có thức tỉnh, Siêu Việt, bonus (độ khó) thì tính lại chỉ số và sửa snap vừa phát. */
function regrow(b: Battle, u: SimUnit, unit: UnitInput) {
  const prog = b.content.progression;
  u.base = applyBonuses(heroStats(u.def, unit, prog), unit.bonus ?? []);
  u.maxHp = u.hp = Math.round(u.base.hp * HP_SCALE);
  u.passives = activePassives(u.def, unit, prog);
  const snap = b.snaps.find(s => s.uid === u.uid);
  if (snap) { snap.stats = { ...u.base }; snap.maxHp = snap.hp = u.maxHp; }
}

/**
 * Sát thương phe trái gây lên boss (đơn vị phe phải có boss; không có thì mọi đơn vị thật phe phải), tính theo phần máu thật bị
 * trừ: đòn kết liễu chỉ tính tới hết máu còn lại. Đọc lại từ sự kiện nên khớp đúng những gì client đã diễn.
 */
function bossDamage(b: Battle): number {
  const right = b.units.filter(u => u.side === 1 && !u.temp);
  const bosses = right.some(u => u.boss) ? right.filter(u => u.boss) : right;
  const hp = new Map<string, number>();
  for (const u of bosses) hp.set(u.uid, b.snaps.find(s => s.uid === u.uid)?.hp ?? u.maxHp);
  const left = new Set(b.units.filter(u => u.side === 0).map(u => u.uid));
  let total = 0;
  for (const e of b.events) {
    if (e.t === 'regen') { if (hp.has(e.unit)) hp.set(e.unit, e.hp); continue; }
    if (e.t !== 'impact' && e.t !== 'pulse') continue;
    const fromLeft = left.has(e.t === 'impact' ? e.actor : e.source);
    for (const h of e.hits) {
      const before = hp.get(h.target);
      if (before === undefined) continue;
      if (h.kind === 'damage') {
        if (fromLeft) total += Math.min(h.amount, Math.max(0, before));
        hp.set(h.target, h.hp);
      } else if (h.kind === 'heal' || h.kind === 'revive') hp.set(h.target, h.hp);
    }
  }
  return total;
}
