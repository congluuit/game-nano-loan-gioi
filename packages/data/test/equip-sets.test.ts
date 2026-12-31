// Bộ trang bị 4 món: đọc equipment.sets thật, cho một tướng mang four.passive qua
// UnitInput.passives (và two.bonus vào bonus), kiểm từng bộ chạy đúng mô tả. Địch là bao cát máu trâu, đánh rất nhẹ, để
// số liệu sạch; so bật và tắt nội tại cùng seed thì đường rng giống nhau.
import { describe, expect, it } from 'vitest';
import { Battle, simulateBattle, START_RAGE, validatePassive } from '@nxt/sim';
import type { BattleInput, BattleLog, Bonus, Content, HeroDef, Hit, PassiveEffect, SimEvent, UnitInput } from '@nxt/sim';
import { content as full, equipment, equipSetById } from '../src';

type Impact = Extract<SimEvent, { t: 'impact' }>;
type Damage = Extract<Hit, { kind: 'damage' }>;

const CARRY = 'vo_tong';  // SR đấm thường, tuyệt kỹ một hiệu ứng sát thương, nội tại damageVsBoss (bao cát không phải boss)
const SHARER = 'tieu_kieu'; // R đánh xa, đứng sau cùng cột để gánh (cận chiến sẽ áp lên và hút đòn); 1 sao để nội tại riêng khóa
const R_HERO = 'hoang_cai'; // R không có tuyệt kỹ

const bag = (atk: number, dodge = 0): HeroDef => ({
  ...full.heroes[CARRY]!,
  id: 'bao_cat', name: 'Bao Cát', role: 'warrior', rarity: 'SR', ultimate: undefined,
  base: { hp: 400000, atk, def: 100, spd: 100, crit: 0, dodge, rageGain: 1 },
  basic: { id: 'bao_cat_b', name: 'Đung Đưa', vfx: 'melee', color: '#888888', effects: [{ kind: 'damage', target: 'front', mult: 1 }] },
  passive: { name: 'p', desc: '', effect: { kind: 'none' } }
});
const withBag = (atk = 1, dodge = 0): Content => ({ ...full, heroes: { ...full.heroes, bao_cat: bag(atk, dodge) } });
const C = withBag();

const set = (id: string) => equipSetById[id]!;
const four = (id: string): PassiveEffect[] => set(id).four.passive ?? [];
const two = (id: string): Bonus[] => set(id).two.bonus ?? [];

const fight = (units: UnitInput[], seed = 7, maxTime = 40, c: Content = C): { input: BattleInput; c: Content } =>
  ({ input: { seed, maxTime, left: { units }, right: { units: [{ heroId: 'bao_cat', cell: 1, level: 1 }] } }, c });
const run = (f: { input: BattleInput; c: Content }) => simulateBattle(f.input, f.c);
const carry = (over: Partial<UnitInput> = {}): UnitInput => ({ heroId: CARRY, cell: 1, level: 30, star: 2, ...over });

const impacts = (log: BattleLog, actor: string, pred: (e: Impact) => boolean = () => true) =>
  log.events.filter((e): e is Impact => e.t === 'impact' && e.actor === actor && pred(e));
const damages = (e: Impact) => e.hits.filter((h): h is Damage => h.kind === 'damage');

describe('Dữ liệu bộ trang bị', () => {
  it('nội tại 4 món của mọi bộ hợp lệ với sim', () => {
    for (const s of equipment.sets) for (const p of s.four.passive ?? []) expect(validatePassive(s.id, p, full)).toEqual([]);
  });
  it('7 bộ, bộ nào cũng có nội tại 4 món', () => {
    expect(equipment.sets.map(s => s.id).sort()).toEqual(['chuyenviec', 'danghi', 'ganhteam', 'napdau', 'phongbat', 'treomay', 'vanphong']);
    for (const s of equipment.sets) expect(four(s.id).length).toBeGreaterThan(0);
  });
});

describe('Văn Phòng: vào trận có sẵn 30 nộ', () => {
  it('tướng có tuyệt kỹ', () => {
    const b = new Battle(fight([carry({ bonus: two('vanphong'), passives: four('vanphong') })]).input, C);
    const plain = new Battle(fight([carry({ bonus: two('vanphong') })]).input, C);
    b.step(); plain.step();
    expect(b.units[0]!.rage - plain.units[0]!.rage).toBe(30);
    expect(plain.units[0]!.rage).toBe(START_RAGE);
  });
  it('tướng R không có tuyệt kỹ thì không tích nộ, nộ đầu trận vô nghĩa (ghi nhận, không lỗi)', () => {
    const b = new Battle(fight([{ heroId: R_HERO, cell: 1, level: 30, star: 2, passives: four('vanphong') }]).input, C);
    b.step();
    expect(full.heroes[R_HERO]!.ultimate).toBeUndefined();
    expect(b.units[0]!.rage).toBe(0);
  });
});

describe('Treo Máy: mỗi 4 giây hồi 2% máu', () => {
  it('hồi đúng nhịp, đúng lượng', () => {
    const b = new Battle(fight([carry({ bonus: two('treomay'), passives: four('treomay') })]).input, C);
    b.step();
    const u = b.units[0]!;
    u.hp = Math.round(u.maxHp / 2);
    const heals: Array<{ time: number; amount: number }> = [];
    while (!b.done && b.time < 12.5) {
      for (const e of b.step()) {
        if (e.t !== 'impact' || e.skill !== `passive_${CARRY}`) continue;
        for (const h of e.hits) if (h.kind === 'heal' && h.target === u.uid) heals.push({ time: e.time, amount: h.amount });
      }
    }
    expect(heals.map(h => Math.round(h.time))).toEqual([4, 8, 12]);
    for (const h of heals) expect(h.amount).toBe(Math.round(u.maxHp * 0.02));
  });
  it('không mang bộ thì không có nhịp hồi', () => {
    const log = run(fight([carry({ bonus: two('treomay') })], 7, 13));
    expect(impacts(log, 'L1', e => e.skill === `passive_${CARRY}`)).toHaveLength(0);
  });
});

describe('Đa Nghi: né thành công thì +10 nộ', () => {
  it('mỗi lần né có thêm 10 nộ trong cùng đòn', () => {
    // two.bonus cộng thêm né lớn để có nhiều lần né trong trận ngắn.
    const log = run(fight([carry({ bonus: [...two('danghi'), { stat: 'dodge', value: 0.4 }], passives: four('danghi') })], 9, 30));
    let dodges = 0;
    for (const e of impacts(log, 'R1')) {
      const n = e.hits.filter(h => h.kind === 'dodge' && h.target === 'L1').length;
      if (!n) continue;
      dodges += n;
      const rage = e.hits.filter(h => h.kind === 'rage' && h.target === 'L1');
      expect(rage).toHaveLength(n);
      for (const h of rage) if (h.kind === 'rage') expect(h.value).toBe(10);
    }
    expect(dodges).toBeGreaterThan(3);
    const procs = log.events.filter(e => e.t === 'proc' && e.unit === 'L1');
    expect(procs).toHaveLength(dodges);
  });
});

describe('Gánh Team: gánh 8% sát thương thay đồng đội cùng cột', () => {
  it('đồng đội hàng trước bị đánh, người mang bộ hàng sau cùng cột đỡ 8%', () => {
    const c = withBag(400);
    const units: UnitInput[] = [carry(), { heroId: SHARER, cell: 4, level: 30, star: 1, bonus: two('ganhteam'), passives: four('ganhteam') }];
    const log = run(fight(units, 5, 20, c));
    let shared = 0;
    for (const e of impacts(log, 'R1')) {
      const hs = damages(e);
      for (let i = 0; i < hs.length; i++) {
        const g = hs[i]!;
        if (g.guard !== 'L1') continue;
        expect(g.target).toBe('L4');
        const rest = hs.slice(i + 1).find(h => h.target === 'L1' && !h.guard)!;
        expect(rest).toBeDefined();
        const total = g.amount + rest.amount + (rest.absorbed ?? 0);
        expect(Math.abs(g.amount - Math.round(total * 0.08))).toBeLessThanOrEqual(1);
        shared++;
      }
    }
    expect(shared).toBeGreaterThan(3);
  });
  it('khác cột thì không gánh', () => {
    const c = withBag(400);
    const units: UnitInput[] = [carry(), { heroId: SHARER, cell: 5, level: 30, star: 2, passives: four('ganhteam') }];
    const log = run(fight(units, 5, 20, c));
    expect(log.events.some(e => e.t === 'impact' && e.hits.some(h => h.kind === 'damage' && h.guard === 'L1'))).toBe(false);
  });
});

describe('Nạp Đầu: tuyệt kỹ đầu tiên +30% sát thương', () => {
  it('tuyệt kỹ đầu nhân 1,3, tuyệt kỹ sau như cũ', () => {
    const ults = (p: PassiveEffect[]) =>
      impacts(run(fight([carry({ bonus: two('napdau'), passives: p })], 3, 40)), 'L1', e => e.ult).map(e => damages(e)[0]!);
    const on = ults(four('napdau')), off = ults([]);
    expect(on.length).toBeGreaterThan(1);
    expect(off.length).toBe(on.length);
    // Cùng seed, bao cát không chết và không có cơ chế theo máu, nên đường rng hai trận giống nhau.
    expect(on[0]!.amount / off[0]!.amount).toBeCloseTo(1.3, 2);
    for (let i = 1; i < on.length; i++) expect(on[i]!.amount).toBe(off[i]!.amount);
  });
});

describe('Phông Bạt: chí mạng mạnh hơn 25%', () => {
  it('đòn chí mạng nhân thêm 1,25 so với không mang bộ', () => {
    // two.bonus (+8% chí mạng) cộng thêm cho chắc chắn chí mạng mọi đòn.
    const bonus = [...two('phongbat'), { stat: 'crit' as const, value: 1 }];
    const first = (p: PassiveEffect[]) => impacts(run(fight([carry({ bonus, passives: p })], 4, 10)), 'L1', e => !e.ult).map(e => damages(e)[0]!);
    const on = first(four('phongbat')), off = first([]);
    expect(on.length).toBeGreaterThan(2);
    for (let i = 0; i < on.length; i++) {
      expect(on[i]!.crit && off[i]!.crit).toBe(true);
      expect(on[i]!.amount / off[i]!.amount).toBeCloseTo(1.25, 2);
    }
  });
});

describe('Chuyển Việc: đòn thường có 20% đánh thêm một đòn', () => {
  it('có đòn thêm (attack windup 0 rồi impact), tỷ lệ quanh 20%', () => {
    let normal = 0, extra = 0;
    for (let s = 0; s < 20; s++) {
      const log = run(fight([carry({ bonus: two('chuyenviec'), passives: four('chuyenviec') })], 50 + s, 30));
      for (const e of log.events) if (e.t === 'attack' && e.actor === 'L1' && !e.ult) e.windup > 0 ? normal++ : extra++;
    }
    expect(normal).toBeGreaterThan(200);
    expect(extra / normal).toBeGreaterThan(0.13);
    expect(extra / normal).toBeLessThan(0.27);
  });
  it('không mang bộ thì không có đòn thêm', () => {
    const log = run(fight([carry({ bonus: two('chuyenviec') })], 50, 30));
    expect(log.events.some(e => e.t === 'attack' && e.actor === 'L1' && e.windup === 0)).toBe(false);
  });
});
