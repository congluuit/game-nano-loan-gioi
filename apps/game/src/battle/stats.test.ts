// Bảng chỉ số màn kết quả (battle/stats.ts) trên log sim thật: chiến dịch với cả roster, Giữ Cổng nhiều sóng, Săn Boss.
import { describe, expect, it } from 'vitest';
import { simulateBattle } from '@nxt/sim';
import type { BattleInput, BattleLog, UnitInput } from '@nxt/sim';
import { bossBattle, content, gateBattle, stageDef } from '@nxt/data';
import { battleStatsOf, MVP_TAKEN_WEIGHT } from './stats';

const CELLS = [0, 1, 2, 4, 7];
const roster = Object.values(content.heroes).filter(h => !h.monster).map(h => h.id);
const team = (ids: string[], level: number): UnitInput[] => ids.map((heroId, i) => ({ heroId, cell: CELLS[i]!, level }));
/** Đội thứ k: 5 tướng liền nhau trong roster, vòng lại. */
const lineup = (k: number, level = 40) => team(Array.from({ length: 5 }, (_, i) => roster[(k * 5 + i) % roster.length]!), level);

/** Tổng máu thật đã hồi theo sự kiện (không tính proc vì đã gộp vào impact). */
function healTotal(log: BattleLog): number {
  let sum = 0;
  for (const e of log.events) {
    if (e.t === 'regen') sum += e.amount;
    if (e.t === 'impact' || e.t === 'pulse') {
      for (const h of e.hits) sum += h.kind === 'heal' ? h.amount : h.kind === 'revive' ? h.hp : 0;
    }
  }
  return sum;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('battleStatsOf', () => {
  const logs: BattleLog[] = [];
  const groups = Math.ceil(roster.length / 5);
  for (let k = 0; k < groups; k++) {
    const stage = 5 + ((k * 13) % 100);
    const input: BattleInput = { seed: 1000 + k, left: { units: lineup(k) }, right: stageDef(stage).team };
    logs.push(simulateBattle(input, content));
  }
  // Bù nhìn phe ta (Bạch Cốt Tinh) và quái triệu hồi phe địch (Thằng Đếm Người): phần gộp đơn vị tạm về chủ.
  for (let seed = 1; seed <= 3; seed++) {
    const left = team(['bach_cot_tinh', 'quan_vu', 'tho_dia', 'dieu_thuyen', 'gia_cat_luong'], 50);
    const right = [...stageDef(30).team.units.slice(0, 3), { heroId: 'thang_dem_nguoi', cell: 7, level: 50 }];
    logs.push(simulateBattle({ seed, left: { units: left }, right: { units: right } }, content));
  }

  it('cột gây ra khớp damageDealt, tổng nhận bằng tổng gây ra, tổng hồi khớp sự kiện', () => {
    let temps = 0, healers = 0;
    for (const log of logs) {
      const st = battleStatsOf(log);
      const rows = [...st.sides[0], ...st.sides[1]];
      for (const side of [0, 1] as const) {
        const want = sum(log.units.filter(u => u.side === side && u.spawn !== 'gate').map(u => log.damageDealt[u.uid] ?? 0));
        expect(Math.abs(sum(st.sides[side].map(r => r.dealt)) - want)).toBeLessThanOrEqual(st.sides[side].length);
      }
      // Chiến dịch không có luật biến đổi: mọi sát thương đều có kẻ gây, nên tổng nhận (sau khiên, không tính phần tràn) bằng tổng gây ra.
      expect(Math.abs(sum(rows.map(r => r.taken)) - sum(rows.map(r => r.dealt)))).toBeLessThanOrEqual(rows.length * 2);
      expect(Math.abs(sum(rows.map(r => r.healed)) - healTotal(log))).toBeLessThanOrEqual(rows.length);
      if (log.units.some(u => u.spawn === 'summon' || u.spawn === 'decoy')) temps++;
      // Hàng của chủ cộng cả phần đơn vị tạm của nó.
      for (const r of rows) {
        const own = log.units.filter(u => u.owner === r.uid).map(u => log.damageDealt[u.uid] ?? 0);
        expect(Math.abs(r.dealt - (log.damageDealt[r.uid] ?? 0) - sum(own))).toBeLessThanOrEqual(1);
      }
      if (st.sides[0].some(r => r.healed > 0)) healers++;
      // Đơn vị tạm không có hàng riêng; mỗi tướng phe ta đúng một hàng.
      expect(st.sides[0].map(r => r.uid).sort()).toEqual(log.units.filter(u => u.side === 0 && !u.spawn).map(u => u.uid).sort());
      for (const r of rows) {
        expect(r.dead).toBe((log.finalHp[r.uid] ?? 0) <= 0);
        expect(r.score).toBeCloseTo(r.dealt + r.healed + MVP_TAKEN_WEIGHT * r.taken);
        expect(r.dealt).toBeLessThanOrEqual(st.max.dealt);
        expect(r.taken).toBeLessThanOrEqual(st.max.taken);
        expect(r.healed).toBeLessThanOrEqual(st.max.healed);
      }
      // Hàng sắp theo sát thương gây ra giảm dần, MVP là điểm cao nhất của phe.
      for (const s of st.sides) {
        for (let i = 1; i < s.length; i++) expect(s[i - 1]!.dealt).toBeGreaterThanOrEqual(s[i]!.dealt);
      }
      st.sides.forEach((s, side) => {
        const top = Math.max(0, ...s.map(r => r.score));
        if (top > 0) expect(s.find(r => r.uid === st.mvp[side])?.score).toBe(top);
        else expect(st.mvp[side]).toBeNull();
      });
    }
    // Roster có tướng triệu hồi, bù nhìn và tướng hồi máu: phần gộp và cột hồi đều được thử.
    expect(temps).toBeGreaterThan(0);
    expect(healers).toBeGreaterThan(0);
  });

  it('số liệu hiệu ứng: giây khống chế không vượt tổng thời lượng các hit khống chế, khớp phía bị khống chế', () => {
    const seen = { cc: 0, shielded: 0, buffs: 0, debuffs: 0, crits: 0, dodges: 0, charm: 0 };
    for (const log of logs) {
      const st = battleStatsOf(log);
      const rows = [...st.sides[0], ...st.sides[1]];
      // Phía gây chỉ tính khống chế lên phe kia, phía chịu tính mọi đoạn: tổng gây không vượt tổng chịu.
      expect(sum(rows.map(r => r.cc))).toBeLessThanOrEqual(sum(rows.map(r => r.ccTaken)) + rows.length * 0.1);
      // Choáng, câm theo kẻ gây không vượt tổng duration của các Hit control kẻ đó gây (phủ chồng chỉ làm giảm).
      const hitSec = new Map<string, number>();
      for (const e of log.events) {
        if (e.t !== 'impact') continue;
        for (const h of e.hits) if (h.kind === 'control') hitSec.set(e.actor, (hitSec.get(e.actor) ?? 0) + h.duration);
      }
      for (const r of rows) {
        expect(r.cc).toBeCloseTo(sum(Object.values(r.ccBy)), 0);
        expect(r.ccTaken).toBeLessThanOrEqual(log.duration * 4 + 0.1);
        const own = [r.uid, ...log.units.filter(u => u.owner === r.uid).map(u => u.uid)];
        const cap = sum(own.map(uid => hitSec.get(uid) ?? 0));
        if (!log.events.some(e => e.t === 'proc')) expect((r.ccBy.stun ?? 0) + (r.ccBy.silence ?? 0)).toBeLessThanOrEqual(cap + 0.1);
        expect(r.cc).toBeLessThanOrEqual(st.max.cc);
        expect(r.shielded).toBeLessThanOrEqual(st.max.shielded);
        for (const k of ['cc', 'shielded', 'buffs', 'debuffs', 'crits', 'dodges'] as const) if (r[k] > 0) seen[k]++;
        if (r.ccBy.charm) seen.charm++;
      }
    }
    // Roster đủ rộng để mọi số liệu đều xuất hiện ít nhất một lần.
    for (const v of Object.values(seen)) expect(v).toBeGreaterThan(0);
  });

  it('chi tiết hiệu ứng: tăng chỉ số khớp Hit buff, thiêu độc không vượt sát thương, tổng hợp khớp số lần', () => {
    const seen = { statUp: 0, good: 0, bad: 0, dot: 0, shieldIn: 0, absorbed: 0, gotUp: 0 };
    for (const log of logs) {
      const st = battleStatsOf(log);
      const rows = [...st.sides[0], ...st.sides[1]];
      // Tổng tăng chỉ số có hạn từ mọi Hit buff dương (mỗi đích một lần) bằng tổng statUp của các hàng cộng phần không có chủ.
      let hitUp = 0;
      for (const e of log.events) {
        if (e.t !== 'impact') continue;
        for (const h of e.hits) if (h.kind === 'buff' && h.turns > 0 && h.value > 0) hitUp++;
      }
      const rowUp = sum(rows.map(r => sum(Object.values(r.fx.statUp).map(a => a!.n))));
      expect(rowUp).toBeLessThanOrEqual(hitUp);
      expect(rowUp).toBeGreaterThanOrEqual(hitUp * 0.9);
      for (const r of rows) {
        const f = r.fx;
        expect(r.buffs).toBe(sum(Object.values(f.statUp).map(a => a!.n)) + sum(Object.values(f.goodOut).map(a => a!.n)));
        expect(r.debuffs).toBe(sum(Object.values(f.statDown).map(a => a!.n)) + sum(Object.values(f.badOut).map(a => a!.n)));
        expect(f.dotOut.burn + f.dotOut.poison).toBeLessThanOrEqual(r.dealt + 2);
        for (const a of [...Object.values(f.statUp), ...Object.values(f.statDown)]) {
          expect(a!.total).toBeGreaterThan(0);
          expect(a!.max).toBeLessThanOrEqual(a!.total + 1e-9);
          expect(a!.sec).toBeGreaterThan(0);
        }
        if (Object.keys(f.statUp).length) seen.statUp++;
        if (Object.keys(f.goodOut).length) seen.good++;
        if (Object.keys(f.badOut).length) seen.bad++;
        if (f.dotOut.burn + f.dotOut.poison > 0) seen.dot++;
        if (f.shieldIn > 0) seen.shieldIn++;
        if (f.absorbed > 0) seen.absorbed++;
        if (Object.keys(f.gotUp).length) seen.gotUp++;
      }
    }
    for (const [k, v] of Object.entries(seen)) expect(v, k).toBeGreaterThan(0);
  });

  it('sát thương nhận không tính phần tràn: không ai nhận quá máu đầu trận cộng máu được hồi', () => {
    for (const log of logs) {
      const st = battleStatsOf(log);
      // Máu được hồi theo đích (ai hồi cũng được), cộng máu hồi sinh.
      const got = new Map<string, number>();
      for (const e of log.events) {
        if (e.t === 'regen') got.set(e.unit, (got.get(e.unit) ?? 0) + e.amount);
        if (e.t === 'impact' || e.t === 'pulse') {
          for (const h of e.hits) {
            const v = h.kind === 'heal' ? h.amount : h.kind === 'revive' ? h.hp : h.kind === 'damage' && h.revived ? h.hp : 0;
            if (v) got.set(h.target, (got.get(h.target) ?? 0) + v);
          }
        }
      }
      for (const r of [...st.sides[0], ...st.sides[1]]) {
        if (log.units.some(x => x.owner === r.uid)) continue;
        const u = log.units.find(x => x.uid === r.uid)!;
        expect(r.taken).toBeLessThanOrEqual(u.hp + (got.get(r.uid) ?? 0) + 1);
      }
    }
  });

  it('tự gây cho mình (selfDamage của Công Tử Si Tình) không tính vào cột nhận, tổng nhận vẫn bằng tổng gây ra', () => {
    const left = team(['cong_tu_si_tinh', 'quan_vu', 'tho_dia', 'dieu_thuyen', 'gia_cat_luong'], 40);
    const log = simulateBattle({ seed: 3, left: { units: left }, right: stageDef(30).team }, content);
    const uid = log.units.find(u => u.heroId === 'cong_tu_si_tinh')!.uid;
    const self = log.events.flatMap(e => (e.t === 'impact' && e.actor === uid ? e.hits : [])).filter(h => h.kind === 'damage' && h.self);
    expect(self.length).toBeGreaterThan(0);
    for (const h of self) expect(h.target).toBe(uid);
    const st = battleStatsOf(log);
    const rows = [...st.sides[0], ...st.sides[1]];
    expect(Math.abs(sum(rows.map(r => r.taken)) - sum(rows.map(r => r.dealt)))).toBeLessThanOrEqual(rows.length * 2);
  });

  it('Giữ Cổng: quái sóng gộp theo tướng gốc, Cổng không có hàng', () => {
    const def = gateBattle('normal', 20, 1)!;
    const input: BattleInput = {
      seed: 77, left: { units: lineup(0, 60) }, right: { units: [] }, mode: 'defense', waves: def.waves, gate: def.gate, maxTime: def.maxTime
    };
    const log = simulateBattle(input, content);
    const st = battleStatsOf(log);
    const waveUnits = log.units.filter(u => u.spawn === 'wave');
    expect(waveUnits.length).toBeGreaterThan(st.sides[1].length);
    expect(sum(st.sides[1].map(r => r.count))).toBe(waveUnits.length + log.units.filter(u => u.side === 1 && !u.spawn).length);
    expect(st.sides[1].some(r => r.count > 1)).toBe(true);
    const gateUid = log.units.find(u => u.spawn === 'gate')?.uid;
    expect(gateUid).toBeDefined();
    expect([...st.sides[0], ...st.sides[1]].some(r => r.uid === gateUid)).toBe(false);
    const wantDealt = sum(waveUnits.map(u => log.damageDealt[u.uid] ?? 0));
    expect(Math.abs(sum(st.sides[1].map(r => r.dealt)) - wantDealt)).toBeLessThanOrEqual(st.sides[1].length);
    for (const r of st.sides[1]) {
      const members = waveUnits.filter(u => u.heroId === r.heroId && u.boss === r.boss);
      expect(r.dead).toBe(members.every(u => (log.finalHp[u.uid] ?? 0) <= 0));
    }
  });

  it('Săn Boss: một hàng boss, tổng gây ra phe ta bằng điểm sát thương lên boss', () => {
    const def = bossBattle('yeu_quai_giat_lag', 30, 4_000_000)!;
    const input: BattleInput = {
      seed: 5, left: { units: lineup(1, 60) }, right: { units: [def.unit] }, mode: 'boss', maxTime: def.maxTime,
      ...(def.modifiers.length ? { modifiers: def.modifiers } : {})
    };
    const log = simulateBattle(input, content);
    const st = battleStatsOf(log);
    const boss = st.sides[1].find(r => r.boss)!;
    expect(boss).toBeDefined();
    // Chỉ có boss bên phải: cột nhận của boss bằng tổng gây ra phe ta. Điểm bossDamage của sim không tính phần phản đòn nằm trong
    // impact của boss (actor là boss) nên có thể thấp hơn một chút, không bao giờ cao hơn.
    const bossDamage = log.score?.bossDamage ?? 0;
    const leftDealt = sum(st.sides[0].map(r => r.dealt));
    expect(bossDamage).toBeGreaterThan(0);
    expect(Math.abs(boss.taken - leftDealt)).toBeLessThanOrEqual(st.sides[0].length + 1);
    expect(bossDamage).toBeLessThanOrEqual(boss.taken + 1);
    expect(st.mvp[0]).not.toBeNull();
  });
});
