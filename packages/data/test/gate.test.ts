// Giữ Cổng Thiên Thư: dữ liệu hợp lệ, sóng tất định, điểm và bậc thưởng, độ khó dò bằng sim theo đội mẫu ngày N
// (scripts/gate-lib.ts), cửa hàng Gạch Cổng theo thu nhập tuần (scripts/gate-income.ts).
import { describe, expect, it } from 'vitest';
import { simulateBattle } from '@nxt/sim';
import {
  content, DEFAULT_LINEUP, gateBattle, gateBlueprintTier, gateBonus, gateCurveBonus, gateData, gateDifficulty, gateHpOf, gateReward,
  gateRewardOf, gateScore, gateTierReward, gateWaves, heroes, itemOrder, MAX_STAGE, maxTierAt, shopById, unlockData, validateGate
} from '../src';
import type { GateData } from '../src';
import { gateTable, PEAK_CAP, summarize, TARGETS } from '../scripts/gate-lib';
import { incomeTable, shopBuyout } from '../scripts/gate-income';

const itemIds = new Set(itemOrder);
const features = new Set(unlockData.features.map(f => f.id));

describe('gate.json', () => {
  it('validateGate sạch', () => {
    expect(validateGate(gateData, itemIds, features)).toEqual([]);
  });

  it('validateGate bắt curve không tăng dần', () => {
    const d = JSON.parse(JSON.stringify(gateData)) as GateData;
    d.waves.curve = [{ stage: 90, bonus: 0 }, { stage: 60, bonus: 0 }];
    expect(validateGate(d, itemIds, features).some(e => e.includes('tăng dần'))).toBe(true);
  });

  it('10 sóng tất định, quái có thật, ô không trùng trong một sóng', () => {
    const diff = gateDifficulty('normal')!;
    const a = gateWaves(diff, 75, 3);
    expect(a).toEqual(gateWaves(diff, 75, 3));
    expect(a).toHaveLength(gateData.waves.count);
    for (const w of a) {
      expect(w.units.length).toBeGreaterThan(0);
      for (const u of w.units) expect(heroes[u.heroId]).toBeDefined();
      expect(new Set(w.units.map(u => u.cell)).size).toBe(w.units.length);
    }
    expect(a[9]!.units.some(u => u.boss)).toBe(true);
    expect(a[4]!.units.some(u => u.boss)).toBe(true);
    // Boss sóng 5 đổi theo tuần game.
    const boss5 = (week: number) => gateWaves(diff, 75, week)[4]!.units.find(u => u.boss)!.heroId;
    expect(boss5(0)).not.toBe(boss5(1));
  });

  it('curve nội suy tuyến tính, kẹp hai đầu; bonus độ khó gộp nhân', () => {
    const c = gateData.waves.curve;
    expect(gateCurveBonus(1)).toBe(c[0]!.bonus);
    expect(gateCurveBonus(9999)).toBe(c[c.length - 1]!.bonus);
    const mid = (c[0]!.stage + c[1]!.stage) / 2;
    expect(gateCurveBonus(mid)).toBeCloseTo((c[0]!.bonus + c[1]!.bonus) / 2, 6);
    const hard = gateDifficulty('hard')!;
    expect(gateBonus(hard, 150)).toBeCloseTo((1 + gateCurveBonus(150)) * (1 + hard.bonus) - 1, 3);
    const u = gateWaves(hard, 150, 0)[0]!.units[0]!;
    expect(u.bonus?.find(b => b.stat === 'hp')?.value).toBe(gateBonus(hard, 150));
  });

  it('ba độ khó đúng thứ tự: mở muộn hơn, quái cấp và chỉ số cao hơn, Cổng nhiều máu hơn, điểm nhân nhiều hơn', () => {
    const ds = gateData.difficulties;
    expect(ds.map(d => d.id)).toEqual(['normal', 'hard', 'nightmare']);
    for (let i = 1; i < ds.length; i++) {
      const a = ds[i - 1]!, b = ds[i]!;
      expect(b.unlockStage).toBeGreaterThan(a.unlockStage);
      expect(b.levelAdd).toBeGreaterThan(a.levelAdd);
      expect(b.bonus).toBeGreaterThan(a.bonus);
      expect(b.gateHp).toBeGreaterThanOrEqual(a.gateHp);
      expect(b.scoreMult).toBeGreaterThan(a.scoreMult);
    }
  });

  it('gateBattle có máu Cổng theo ải gốc và nền chương', () => {
    const hard = gateDifficulty('hard')!;
    const b = gateBattle('hard', 150, 0)!;
    expect(b.gate.hp).toBe(gateHpOf(hard, 150));
    expect(b.bg).toMatch(/^bg\//);
  });

  it('máu Cổng tăng theo ải gốc (bám công quái), ải 60 là gateHp gốc, độ khó cao không ít máu hơn ở cùng ải', () => {
    const ds = gateData.difficulties;
    for (const x of ds) expect(gateHpOf(x, 60)).toBe(x.gateHp);
    for (const x of ds) {
      let prev = 0;
      for (let st = 30; st <= MAX_STAGE; st += 30) {
        const hp = gateHpOf(x, st);
        expect(hp % 100).toBe(0);
        expect(hp, `${x.id} ải ${st}`).toBeGreaterThanOrEqual(prev);
        prev = hp;
      }
      expect(gateHpOf(x, 300)).toBeGreaterThan(x.gateHp * 3);
    }
    for (let k = 1; k < ds.length; k++) expect(gateHpOf(ds[k]!, 270)).toBeGreaterThanOrEqual(gateHpOf(ds[k - 1]!, 270));
  });

  it('validateGate bắt gateHpCurve rỗng hay giảm', () => {
    expect(validateGate({ ...gateData, waves: { ...gateData.waves, gateHpCurve: [] } }, itemIds, features).join()).toMatch(/gateHpCurve/);
    const down = [{ stage: 60, mult: 2 }, { stage: 90, mult: 1 }];
    expect(validateGate({ ...gateData, waves: { ...gateData.waves, gateHpCurve: down } }, itemIds, features).join()).toMatch(/gateHpCurve/);
  });

  it('Bản Vẽ của thưởng theo ải gốc: bậc sàn ở chương mở, nâng theo bậc trang bị của chương đang đánh', () => {
    const bp = (r: { item: string }[]) => r.find(x => x.item.startsWith('ban_ve_t'))?.item;
    for (const x of gateData.difficulties) {
      const top = x.rewards[x.rewards.length - 1]!;
      expect(bp(gateTierReward(top, x.unlockStage))).toBe(bp(top.reward));
      expect(gateReward(x, top.score, x.unlockStage)).toEqual(gateTierReward(top, x.unlockStage));
    }
    const normal = gateDifficulty('normal')!;
    const top = normal.rewards[normal.rewards.length - 1]!;
    expect(bp(gateTierReward(top, 150))).toBe('ban_ve_t4');
    expect(bp(gateTierReward(top, 210))).toBe('ban_ve_t5');
    expect(bp(gateTierReward(top, 270))).toBe('ban_ve_t6');
    expect(gateBlueprintTier(270)).toBe(maxTierAt(10));
    // Bậc thấp không có Bản Vẽ thì không thêm.
    expect(bp(gateTierReward(normal.rewards[0]!, 300))).toBeUndefined();
  });

  it('sim chạy trọn một trận Cổng từ gateBattle (chế độ defense ra score)', () => {
    const b = gateBattle('normal', 75, 0)!;
    const left = DEFAULT_LINEUP.map(u => ({ heroId: u.heroId, cell: u.cell, level: 60, star: 5 }));
    const log = simulateBattle({ seed: 1, left: { units: left }, right: { units: [] }, mode: 'defense', waves: b.waves, gate: b.gate, maxTime: b.maxTime }, content);
    expect(log.score?.wavesTotal).toBe(gateData.waves.count);
    expect(log.score?.gateMaxHp).toBe(b.gate.hp);
    expect(log.duration).toBeLessThanOrEqual(b.maxTime);
  });
});

describe('Điểm và bậc thưởng', () => {
  it('điểm thua tăng ngặt theo sóng (máu Cổng không tính khi thua), mọi trận thắng hơn mọi trận thua', () => {
    for (const diff of gateData.difficulties) {
      const b = gateBattle(diff.id, diff.unlockStage, 0)!;
      const lose = (waves: number, gateHp: number) =>
        gateScore(diff, { waves, gateHp, gateMaxHp: diff.gateHp, time: 60, maxTime: b.maxTime, win: false });
      for (let k = 1; k < gateData.waves.count; k++) expect(lose(k, 0), `${diff.id} sóng ${k}`).toBeGreaterThan(lose(k - 1, diff.gateHp));
      const worstWin = gateScore(diff, { waves: gateData.waves.count, gateHp: 1, gateMaxHp: diff.gateHp, time: b.maxTime, maxTime: b.maxTime, win: true });
      expect(worstWin).toBeGreaterThan(lose(gateData.waves.count, diff.gateHp));
    }
    const diff = gateDifficulty('normal')!;
    const lose = gateScore(diff, { waves: 6, gateHp: 0, gateMaxHp: diff.gateHp, time: 80, maxTime: 151, win: false });
    expect(lose).toBe(600);
    const win = gateScore(diff, { waves: 10, gateHp: diff.gateHp / 2, gateMaxHp: diff.gateHp, time: 120, maxTime: 151, win: true });
    expect(win).toBeGreaterThan(lose);
    expect(gateRewardOf(diff, 0)).toBe(diff.rewards[0]);
    expect(gateRewardOf(diff, lose)).toBe(diff.rewards[1]);
  });

  it('bậc thưởng: Gạch Cổng, vàng tăng theo bậc; cùng bậc thì độ khó cao cho nhiều hơn; bậc cao nhất có Bản Vẽ', () => {
    const qty = (r: { item: string; qty: number }[], item: string) => r.find(x => x.item === item)?.qty ?? 0;
    const ds = gateData.difficulties;
    for (const d of ds) {
      for (let i = 1; i < d.rewards.length; i++) {
        for (const item of [gateData.currency, 'vang']) {
          expect(qty(d.rewards[i]!.reward, item), `${d.id} bậc ${i} ${item}`).toBeGreaterThan(qty(d.rewards[i - 1]!.reward, item));
        }
        // Ngưỡng bậc là cùng điểm thô nhân scoreMult.
        expect(d.rewards[i]!.score / d.scoreMult).toBeCloseTo(ds[0]!.rewards[i]!.score, 0);
      }
      expect(d.rewards[d.rewards.length - 1]!.reward.some(r => r.item.startsWith('ban_ve_'))).toBe(true);
    }
    for (let k = 1; k < ds.length; k++) {
      ds[k]!.rewards.forEach((t, i) => expect(qty(t.reward, gateData.currency)).toBeGreaterThan(qty(ds[k - 1]!.rewards[i]!.reward, gateData.currency)));
    }
  });
});

describe('Độ khó theo đội mẫu ngày N (sim)', () => {
  const rows = gateTable(3);
  const sum = summarize(rows);
  const at = (diff: string, ahead: number) => sum.find(x => x.diff === diff && x.ahead === ahead)!;

  it('trung bình mọi chương trong mục tiêu TARGETS (nới 10 điểm phần trăm cho nhiễu hạt giống)', { timeout: 300_000 }, () => {
    for (const x of sum) {
      const t = TARGETS[x.diff]![x.ahead]!;
      expect(x.win, `${x.diff} lệch ${x.ahead}`).toBeGreaterThanOrEqual(t.min - 0.1);
      expect(x.win, `${x.diff} lệch ${x.ahead}`).toBeLessThanOrEqual(t.max + 0.1);
      if (t.waves) expect(x.waves, `${x.diff} lệch ${x.ahead} sóng`).toBeGreaterThanOrEqual(t.waves);
    }
  });

  it('Thường thắng được ngay khi vừa mở (mẫu vừa qua ải 2-30), mỗi chương ít nhất 2/3 trận', () => {
    for (const r of rows.filter(r => r.diff === 'normal')) expect(r.stats.win, `chương ${r.chapter}`).toBeGreaterThanOrEqual(0.66);
  });

  it('cùng mẫu đúng chương: Thường dễ hơn Khó, Khó dễ hơn Ác Mộng', () => {
    expect(at('normal', 0).win).toBeGreaterThan(at('hard', 0).win);
    expect(at('hard', 0).win).toBeGreaterThan(at('nightmare', 0).win);
    expect(at('hard', 1).win).toBeGreaterThan(at('nightmare', 1).win);
    // Đội mạnh hơn đường cong thắng Khó nhiều hơn hẳn.
    expect(at('hard', 1).win).toBeGreaterThan(at('hard', 0).win + 0.2);
  });

  it('người thua vẫn dọn được sóng: Ác Mộng với mẫu đúng chương trung bình từ 5 sóng', () => {
    expect(at('nightmare', 0).waves).toBeGreaterThanOrEqual(5);
  });

  it(`đơn vị cùng lúc trên sân (không tính Cổng) không quá ${PEAK_CAP} khi Thường và Khó với mẫu chương sau`, () => {
    for (const r of rows.filter(r => r.diff === 'normal' || (r.diff === 'hard' && r.ahead === 1))) {
      expect(r.stats.peak, `${r.diff} chương ${r.chapter}`).toBeLessThanOrEqual(PEAK_CAP);
    }
  });
});

describe('Cửa hàng Gạch Cổng theo thu nhập xu_thuthanh', () => {
  it('mua sạch một tuần tốn 1 đến 2 tuần thu nhập ở mọi ngày từ khi mở tới ngày 30', { timeout: 300_000 }, () => {
    const shop = shopById['gach_cong']!;
    expect(shop.refresh.kind).toBe('weekly');
    expect(shop.pool.every(g => g.price.item === gateData.currency)).toBe(true);
    for (const r of incomeTable(3)) {
      const ratio = shopBuyout(r.stage) / r.perWeek;
      expect(ratio, r.line).toBeGreaterThanOrEqual(1);
      expect(ratio, r.line).toBeLessThanOrEqual(2);
    }
  });
});
