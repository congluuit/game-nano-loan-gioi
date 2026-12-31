// Chiến dịch 15 chương x 30 ải (chương 1 đến 10 chương 11 đến 15 của mùa 2): dữ liệu chapters.json, unlocks.json hợp lệ, ải sinh ra đúng khung.
import { describe, expect, it } from 'vitest';
import {
  campaign, CHAPTERS, economy, heroes, items, MAX_STAGE, stageChapterId, stageDef, stageNumber, STAGES_PER_CHAPTER, unlockData,
  validateChapters, validateUnlocks
} from '../src';

describe('chapters.json', () => {
  it('hợp lệ', () => {
    expect(validateChapters(campaign, new Set(Object.keys(items)))).toEqual([]);
    expect(CHAPTERS).toHaveLength(15);
    expect(MAX_STAGE).toBe(450);
  });

  it('ải 10, 20 là boss nhỏ, ải 30 là boss chương; số thứ tự và nhãn khớp nhau', () => {
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = stageDef(n);
      expect(s.n).toBe(n);
      expect(stageNumber(s.chapter.id, s.idx)).toBe(n);
      expect(stageChapterId(n)).toBe(s.chapter.id);
      expect(s.label).toBe(`${s.chapter.id}-${s.idx}`);
      expect(s.boss).toBe(s.idx % campaign.bossEvery === 0);
      expect(s.chapterBoss).toBe(s.idx === STAGES_PER_CHAPTER);
      if (s.chapterBoss) expect(s.team.units.find(u => u.boss)?.heroId).toBe(s.chapter.boss.heroId);
      if (s.boss) expect(s.team.units.filter(u => u.boss)).toHaveLength(1);
      else expect(s.team.units.some(u => u.boss)).toBe(false);
      for (const u of s.team.units) expect(heroes[u.heroId], `${s.label} ${u.heroId}`).toBeDefined();
      expect(s.reward).toBeGreaterThan(0);
    }
  });

  it('450 ải: đội địch 1 đến 5 người, không trùng tướng, không trùng ô, cấp và sao hợp lệ', () => {
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = stageDef(n);
      const units = s.team.units;
      expect(units.length, s.label).toBeGreaterThanOrEqual(1);
      expect(units.length, s.label).toBeLessThanOrEqual(campaign.teamSize);
      expect(new Set(units.map(u => u.heroId)).size, s.label).toBe(units.length);
      expect(new Set(units.map(u => u.cell)).size, s.label).toBe(units.length);
      for (const u of units) {
        expect(u.cell, s.label).toBeGreaterThanOrEqual(0);
        expect(u.cell, s.label).toBeLessThanOrEqual(8);
        expect(u.level, s.label).toBeGreaterThanOrEqual(1);
        expect(u.star, s.label).toBeGreaterThanOrEqual(1);
        expect(u.star, s.label).toBeLessThanOrEqual(10);
      }
    }
  });

  it('ải mở đầu theo campaign.opening (luồng người mới): ba ải đầu địch cấp 1, ít địch; cấp địch không giảm trong chương', () => {
    expect([1, 2, 3].map(n => stageDef(n).enemyLevel)).toEqual([1, 1, 1]);
    campaign.opening.forEach((o, i) => {
      const s = stageDef(i + 1);
      expect(s.team.units.length, `ải ${s.label}`).toBe(s.boss ? Math.min(o.count - 1, campaign.bossEscorts) + 1 : o.count);
      if (o.level !== undefined) expect(s.enemyLevel, `ải ${s.label}`).toBe(o.level);
    });
    // Ải 1 đến 9 (hai tướng khởi đầu cộng khách) không quá 3 địch; quái Lính Quảng Cáo chiếm phần lớn.
    for (let n = 1; n <= 9; n++) expect(stageDef(n).team.units.length, `ải ${n}`).toBeLessThanOrEqual(3);
    for (const c of CHAPTERS) {
      for (let i = 2; i <= STAGES_PER_CHAPTER; i++) {
        expect(stageDef(stageNumber(c.id, i)).enemyLevel).toBeGreaterThanOrEqual(stageDef(stageNumber(c.id, i - 1)).enemyLevel);
      }
    }
  });

  it('boss nhỏ ải 10, 20 đúng miniBosses (tên riêng), boss chương ải 30 đúng tên, chương 2, 6 đến 10 và 15 là quái có pha', () => {
    for (const c of CHAPTERS) {
      expect(c.miniBosses, `chương ${c.id}`).toHaveLength(2);
      c.miniBosses.forEach((m, k) => {
        const u = stageDef(stageNumber(c.id, (k + 1) * campaign.bossEvery)).team.units.find(x => x.boss)!;
        expect(u.heroId).toBe(m.heroId);
        expect(u.name).toBe(m.name);
      });
      const b = stageDef(stageNumber(c.id, 30)).team.units.find(x => x.boss)!;
      expect(b.name).toBe(c.boss.name);
      if (c.id === 2 || (c.id >= 6 && c.id <= 10) || c.id === 15) {
        expect(heroes[c.boss.heroId]!.monster, `chương ${c.id}`).toBe(true);
        expect(heroes[c.boss.heroId]!.phases?.length, `chương ${c.id}`).toBeGreaterThan(0);
      }
    }
  });

  it('quái của chương xuất hiện trong ải của chương đó, không lạc sang chương khác', () => {
    for (const c of CHAPTERS) {
      const seen = new Set<string>();
      for (let i = 1; i <= STAGES_PER_CHAPTER; i++) {
        for (const u of stageDef(stageNumber(c.id, i)).team.units) {
          if (!heroes[u.heroId]!.monster || u.boss) continue;
          expect(c.monsters, `${c.id}-${i} ${u.heroId}`).toContain(u.heroId);
          seen.add(u.heroId);
        }
      }
      expect([...seen].sort(), `chương ${c.id}`).toEqual([...c.monsters].sort());
    }
  });

  it('thưởng lần đầu: kim cương 20, boss 100 và Phù Thiên Thư; vàng tăng theo ải, boss nhân bossMult', () => {
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = stageDef(n);
      const ticket = s.boss && economy.stage.bossFirstClearTicket ? [{ item: 'phu_thienthu', qty: economy.stage.bossFirstClearTicket }] : [];
      expect(s.firstClear).toEqual([{ item: 'kimcuong', qty: s.boss ? economy.stage.bossFirstClearGem : economy.stage.firstClearGem }, ...ticket]);
      const g = campaign.gold;
      expect(s.reward).toBe((g.base + g.perStage * n) * (s.boss ? g.bossMult : 1));
    }
  });

  // kim cương miễn phí tuần đầu 900 đến 1.200 mỗi ngày. Chiến dịch là nguồn lớn nhất: ngày 1 hết chương 1,
  // ngày 3 hết chương 3, ngày 7 hết chương 5 (đường cong). Phần còn lại (nhiệm vụ ngày 100, tuần 300,
  // đăng nhập, thành tựu, Lục) thêm, nên chiến dịch cộng rương chương phải để lại chỗ cho chúng.
  it('kim cương từ chiến dịch và rương chương tuần đầu hợp kinh tế', () => {
    const gems = (from: number, to: number) => {
      let sum = 0;
      for (let n = from; n <= to; n++) sum += stageDef(n).firstClear.reduce((s, r) => s + (r.item === 'kimcuong' ? r.qty : 0), 0);
      for (const c of CHAPTERS) for (const ch of c.chests) {
        const st = stageNumber(c.id, ch.at);
        if (st >= from && st <= to) sum += ch.reward.reduce((s, r) => s + (r.item === 'kimcuong' ? r.qty : 0), 0);
      }
      return sum;
    };
    const day1 = gems(1, stageNumber(1, 30));
    const day2to3 = gems(stageNumber(2, 1), stageNumber(3, 30)) / 2;
    const day4to7 = gems(stageNumber(4, 1), stageNumber(5, 30)) / 4;
    expect(day1).toBeGreaterThanOrEqual(800);
    expect(day1).toBeLessThanOrEqual(1200);
    expect(day2to3).toBeGreaterThanOrEqual(800);
    expect(day2to3).toBeLessThanOrEqual(1200);
    expect(day4to7).toBeGreaterThanOrEqual(400);
    expect(day4to7).toBeLessThanOrEqual(900);
  });
});

describe('Chương mùa 2 (11 đến 15)', () => {
  it('boss chương đúng bảng, nền bg/ch11 tới ch15, cấp địch nối tiếp chương 10', () => {
    expect(CHAPTERS.slice(10).map(c => c.boss.heroId)).toEqual(['nhi_lang_than', 'thuy_tinh', 'nguu_ma_vuong', 'than_cong_bao', 'ban_cap_nhat_2']);
    CHAPTERS.slice(10).forEach((c, i) => expect(c.bg).toBe(`bg/ch${11 + i}.webp`));
    for (let id = 11; id <= 15; id++) expect(CHAPTERS[id - 1]!.enemy.level[0]).toBe(CHAPTERS[id - 2]!.enemy.level[1]);
    expect(CHAPTERS[14]!.enemy.level[1]).toBe(150);
  });

  it('luật trận của boss chương chỉ ở ải 30, đúng phe (GM là phe 0)', () => {
    for (const c of CHAPTERS) {
      for (let i = 1; i <= STAGES_PER_CHAPTER; i++) {
        const s = stageDef(stageNumber(c.id, i));
        if (s.chapterBoss && c.boss.modifiers) expect(s.modifiers, s.label).toEqual(c.boss.modifiers);
        else expect(s.modifiers, s.label).toBeUndefined();
      }
    }
    expect(stageDef(stageNumber(12, 30)).modifiers).toEqual([{ kind: 'rowSlow', side: 0, row: 0, pct: 0.25 }]);
    expect(stageDef(stageNumber(13, 30)).modifiers?.[0]?.kind).toBe('hazard');
  });

  it('chương 14: Lính Quảng Cáo mang tên tuyến dưới của Thân Công Báo', () => {
    const c = CHAPTERS[13]!;
    let seen = 0;
    for (let i = 1; i <= STAGES_PER_CHAPTER; i++) {
      for (const u of stageDef(stageNumber(14, i)).team.units) {
        if (u.boss || !c.monsters.includes(u.heroId)) continue;
        expect(u.name, `14-${i}`).toBe(c.monsterNames![u.heroId]);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(stageDef(stageNumber(10, 1)).team.units.some(u => !u.boss && u.name)).toBe(false);
  });

  it('Bản Cập Nhật 2 đủ bốn pha đổi luật: mở màn ultLock 6 giây, 75% ultPower, 50% hazard và escalate, 25% gỡ luật cùng noHeal', () => {
    const b = heroes['ban_cap_nhat_2']!;
    expect(b.monster).toBe(true);
    expect(b.startPhase?.name).toBe('Đang Tải 99%');
    expect(b.startModifiers).toEqual([{ kind: 'ultLock', side: 0, until: 6, duration: 6 }]);
    const p = b.phases!;
    expect(p.map(x => x.hpBelow)).toEqual([0.75, 0.5, 0.25]);
    expect(p[0]!.modifiers).toEqual([{ kind: 'ultPower', side: 0, pct: -0.25, duration: 12 }]);
    expect(p[1]!.modifiers).toEqual([{ kind: 'hazard', every: 3, pct: 0.02 }, { kind: 'escalate', side: 1, every: 4, stat: 'atk', value: 0.04 }]);
    expect(p[2]!.clearModifiers).toBe(true);
    expect(p[2]!.modifiers).toEqual([{ kind: 'noHeal', duration: 8 }]);
    expect(p[2]!.ultimate?.name).toBe('Lùi Bản');
    expect(p[2]!.ultimate?.effects.some(e => e.kind === 'swap')).toBe(true);
    for (const x of p) { expect(x.name, x.name).toBeTruthy(); expect(x.line, x.name).toBeTruthy(); }
  });

  it('boss lễ mùa 2 có pha và cờ lễ: Niên Thú (Tết, thú), Ông Già Tuyết Hàng Nhái (Noel)', () => {
    expect(heroes['nien_thu']!.tags).toEqual(expect.arrayContaining(['thu', 'holiday:tet']));
    expect(heroes['ong_gia_tuyet_nhai']!.tags).toContain('holiday:noel');
    for (const id of ['nien_thu', 'ong_gia_tuyet_nhai']) expect(heroes[id]!.phases!.length, id).toBeGreaterThanOrEqual(2);
  });
});

describe('unlocks.json', () => {
  it('hợp lệ', () => {
    expect(validateUnlocks(unlockData, MAX_STAGE)).toEqual([]);
  });
});
