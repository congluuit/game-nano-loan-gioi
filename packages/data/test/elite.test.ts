import { describe, expect, it } from 'vitest';
import { MODIFIER_KINDS, validateLineup } from '@nxt/sim';
import {
  CHAPTERS, content, ELITE_IDS, eliteData, eliteShardHero, eliteStage, eliteStarsOf, eliteWeek, heroes, itemOrder, parseEliteId,
  progression, stageDef, stageNumber, unlockData, validateElite
} from '../src';
import type { EliteData, EliteStageDef, EliteStarCond } from '../src';
import { DAY_SAMPLES, NEWBIE_SAMPLES, rarityStars, sampleTeam } from '../scripts/campaign-lib';
import {
  dayEliteTable, eliteFight, eliteSampleTeam, eliteStats, eliteWinRate, factionTeam, formatDayRow, refOf, rotationOf, shardPlan, shardSlotsOf,
  threeStarProof, WIN_FLOOR, weekShards, weeksPerStar
} from '../scripts/elite-lib';

declare const console: { log(...a: unknown[]): void };

const itemIds = new Set(itemOrder);
const features = new Set(unlockData.features.map(f => f.id));
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const fulls = ELITE_IDS.map(id => eliteStage(id)!);
const factionOf = (chapter: number) => {
  const c = eliteData.chapters.find(x => x.chapter === chapter)!;
  const f = c.stages.flatMap(s => s.stars).find((x): x is Extract<EliteStarCond, { kind: 'faction' }> => x.kind === 'faction');
  return f?.faction;
};

describe('elite.json', () => {
  it('validateElite sạch', () => {
    expect(validateElite(eliteData, itemIds, features)).toEqual([]);
  });

  it('validateElite bắt lỗi số liệu', () => {
    const d: EliteData = clone(eliteData);
    d.chapters[0]!.modifiers.push({ kind: 'ultPower', side: 0, pct: -2 });
    d.chapters[1]!.stages[0]!.heroes.push('linh_quang_cao_bien');
    d.chapters[2]!.stages[1]!.stars = [{ kind: 'noDeaths' }, { kind: 'win' }, { kind: 'time', max: 45 }];
    d.chapters[3]!.stages[2]!.stars[2] = { kind: 'time', max: 200 };
    d.chapters[4]!.chests[1]!.stars = 2;
    d.chapters[5]!.stages[0]!.shards.chance = 0;
    d.chapters[6]!.stages[0]!.bonus = -1.5;
    const errs = validateElite(d, itemIds, features);
    for (const want of ['ultPower sai', 'không phải tướng gacha', 'đầu là win', 'time.max', 'mốc rương', 'shards sai', 'bonus chương cộng ải']) {
      expect(errs.some(e => e.includes(want)), want).toBe(true);
    }
  });

  it('đủ 15 chương x 3 ải (10, 20, 30), id khớp ải chiến dịch', () => {
    // Mùa 2 con-lai: thêm Tinh Anh chương 11 đến 15 (mở theo ngày chương ở release.json, core eliteLock).
    expect(eliteData.chapters.map(c => c.chapter)).toEqual(CHAPTERS.map((_, i) => i + 1));
    expect(ELITE_IDS).toHaveLength(45);
    for (const c of eliteData.chapters) expect(c.stages.map(s => s.at)).toEqual([10, 20, 30]);
    for (const id of ELITE_IDS) expect(stageDef(stageNumber(parseEliteId(id)!.chapter, parseEliteId(id)!.at)).label).toBe(id);
  });

  it('mỗi chương một hai luật đặc trưng, dùng đủ 10 loại luật', () => {
    const used = new Set(eliteData.chapters.flatMap(c => c.modifiers.map(m => m.kind)));
    expect([...used].sort()).toEqual([...MODIFIER_KINDS].sort());
    for (const c of eliteData.chapters) {
      expect(c.modifiers.length, `chương ${c.chapter}`).toBeGreaterThanOrEqual(1);
      expect(c.modifiers.length, `chương ${c.chapter}`).toBeLessThanOrEqual(2);
    }
  });
});

describe('ải Tinh Anh dựng được', () => {
  it('45 ải dựng được, đội địch hợp lệ, luật là luật chương nối luật ải', () => {
    for (const f of fulls) {
      expect(f, f.id).not.toBeNull();
      expect(validateLineup(f.team.units, content), f.id).toEqual([]);
      expect(f.modifiers).toEqual([...f.chapterDef.modifiers, ...(f.def.modifiers ?? [])]);
      expect(f.maxTime).toBe(eliteData.maxTime);
      expect(f.order).toBe(ELITE_IDS.indexOf(f.id));
    }
    expect(eliteStage('16-10')).toBeNull();
    expect(eliteStage('1-15')).toBeNull();
    expect(eliteStage('rac')).toBeNull();
  });

  it('địch giữ tướng, ô, cấp của ải gốc; sao cộng starAdd, tướng gacha không vượt trần theo bậc', () => {
    for (const f of fulls) {
      const base = stageDef(f.stage);
      const add = f.def.starAdd ?? f.chapterDef.starAdd ?? eliteData.starAdd;
      expect(f.enemyStar).toBe(base.enemyStar + add);
      f.team.units.forEach((u, i) => {
        const b = base.team.units[i]!;
        expect([u.heroId, u.cell, u.level]).toEqual([b.heroId, b.cell, b.level]);
        const h = heroes[u.heroId]!;
        const want = (b.star ?? base.enemyStar) + add;
        if (h.monster) expect(u.star, `${f.id} ${u.heroId}`).toBe(want);
        else {
          expect(u.star!, `${f.id} ${u.heroId}`).toBeLessThanOrEqual(progression.starMax[h.rarity]);
          expect(u.star).toBe(Math.min(want, progression.starMax[h.rarity]));
        }
      });
    }
  });
});

describe('lịch mảnh tuần', () => {
  it('eliteWeek đếm tuần từ epoch thứ Hai', () => {
    expect(eliteWeek(eliteData.epoch)).toBe(0);
    expect(eliteWeek('2026-01-11')).toBe(0);
    expect(eliteWeek('2026-01-12')).toBe(1);
    expect(eliteWeek('2026-11-02')).toBe(43);
    expect(eliteWeek('2026-01-04')).toBe(-1);
  });

  it('mỗi tuần đổi tướng ở mọi ải, vòng lặp đúng độ dài danh sách, tuần âm vẫn có tướng', () => {
    const rot = rotationOf();
    for (let w = 0; w < rot; w++) {
      const a = weekShards(w), b = weekShards(w + 1);
      for (const id of ELITE_IDS) expect(a[id], `${id} tuần ${w}`).not.toBe(b[id]);
    }
    expect(weekShards(rot)).toEqual(weekShards(0));
    for (const f of fulls) expect(eliteShardHero(f.def, -1)).toBe(f.def.heroes[f.def.heroes.length - 1]);
    // Một tuần có mảnh của nhiều tướng khác nhau.
    expect(new Set(Object.values(weekShards(0))).size).toBeGreaterThanOrEqual(25);
  });

  // Chương 11 đến 15 (Mùa 2 con-lai): phe Thần Ma chỉ có 14 tướng SR, SSR nên 36 ô của bốn chương Thiên Đình không đủ tướng phe;
  // ô thiếu lấy tướng phe khác (khách mời tất niên), mỗi chương vẫn có ít nhất 5 ô hợp pool hay phe chủ đề.
  it('tướng rơi mảnh: SR, SSR gacha, không trùng trong một ải; chương 1 đến 10 thuộc pool chương hoặc phe chủ đề chương', () => {
    for (const f of fulls) {
      const pool = new Set(CHAPTERS[f.chapter - 1]!.pool);
      const faction = factionOf(f.chapter);
      expect(new Set(f.def.heroes).size, f.id).toBe(f.def.heroes.length);
      for (const h of f.def.heroes) {
        const def = heroes[h]!;
        expect(def.monster, `${f.id} ${h}`).toBeFalsy();
        expect(['SR', 'SSR'], `${f.id} ${h}`).toContain(def.rarity);
        if (f.chapter <= 10) expect(pool.has(h) || def.faction === faction, `${f.id} ${h}`).toBe(true);
      }
    }
    for (const c of eliteData.chapters.filter(x => x.chapter > 10)) {
      const pool = new Set(CHAPTERS[c.chapter - 1]!.pool);
      const fit = c.stages.flatMap(s => s.heroes).filter(h => pool.has(h) || heroes[h]!.faction === factionOf(c.chapter)).length;
      expect(fit, `chương ${c.chapter}`).toBeGreaterThanOrEqual(5);
    }
  });

  // UR không rơi mảnh ở Tinh Anh: mảnh UR chỉ từ Banner Tuần, Tích Quay, Tích Tiêu, Đổi Thưởng Tuần (7), giữ giá trị banner.
  // 45 ải x 3 ô cần 135 ô mà 59 tướng SR, SSR mỗi tướng 2 ải chỉ 118 ô: từ chương 11 (Mùa 2 con-lai) một số tướng có 3 ải ở 3 chỉ số
  // khác nhau (tuần nào cũng có mảnh ở một ải nào đó).
  it('phủ mọi tướng SR, SSR (không UR); mỗi tướng tối đa 3 ải, các ải ở các chỉ số khác nhau; chương 1 đến 10 tối đa 2 ải', () => {
    const count = new Map<string, number>();
    for (const f of fulls) for (const h of f.def.heroes) count.set(h, (count.get(h) ?? 0) + 1);
    const gacha = Object.values(heroes).filter(h => !h.monster && (h.rarity === 'SR' || h.rarity === 'SSR')).map(h => h.id);
    expect(gacha.filter(h => !count.has(h))).toEqual([]);
    for (const [h, n] of count) {
      expect(n, h).toBeLessThanOrEqual(3);
      expect(shardSlotsOf(h).size, h).toBe(n);
    }
    const s1 = new Map<string, number>();
    for (const f of fulls.filter(x => x.chapter <= 10)) for (const h of f.def.heroes) s1.set(h, (s1.get(h) ?? 0) + 1);
    for (const [h, n] of s1) expect(n, h).toBeLessThanOrEqual(2);
  });

  // Bot: mảnh mỗi lượt chương 1 đến 7 từ 2 lên 3, vì Tinh Anh là nguồn mảnh riêng đều tay duy nhất
  // của đội khởi đầu (ải 1-10, 1-20 xoay đúng 5 tướng đội) và bot chỉ có 4 tới 5 sao ngày 30 với 2 mảnh. Chương 3, 4 nhờ vậy
  // còn khoảng 1,2 tuần một sao (trước là 1,8). Từ mẫu tham chiếu là người mới không nạp: SSR còn 3 sao tới hết
  // chương 5 (bước 3 lên 4 sao chỉ 30 mảnh) nên chương 3 đến 5 nhanh hơn, khoảng 0,7 tuần; bot f2p vẫn đúng mốc ải.
  it('số mảnh: dồn 3 vé mỗi ngày, SSR của mẫu tham chiếu lên một sao trong khoảng 0,6 đến 3 tuần (từ chương 3)', () => {
    console.log(shardPlan().join('\n'));
    const rot = rotationOf();
    for (const c of eliteData.chapters) {
      const star = rarityStars(refOf(c.chapter)).SSR;
      const perRun = c.stages.reduce((a, s) => a + s.shards.qty * s.shards.chance, 0) / c.stages.length;
      const w = weeksPerStar(star, perRun, 2, rot);
      expect(w, `chương ${c.chapter}`).toBeLessThanOrEqual(3.2);
      if (c.chapter >= 3) expect(w, `chương ${c.chapter}`).toBeGreaterThanOrEqual(0.6);
      // Chương sau không ít mảnh hơn chương trước.
      if (c.chapter > 1) {
        const prev = eliteData.chapters[c.chapter - 2]!.stages[0]!.shards.qty;
        expect(c.stages[0]!.shards.qty).toBeGreaterThanOrEqual(prev);
      }
    }
  });
});

describe('thưởng', () => {
  it('vàng mỗi lần thắng tăng theo ải; kim cương lần đầu và rương vừa phải; rương 3, 6, 9 sao', () => {
    let last = 0;
    for (const f of fulls) {
      const gold = f.def.reward.find(r => r.item === 'vang')?.qty ?? 0;
      expect(gold, f.id).toBeGreaterThan(0);
      if (f.at === 10) expect(gold, f.id).toBeGreaterThanOrEqual(last * 0.5);
      last = gold;
    }
    for (const c of eliteData.chapters) {
      expect(c.chests.map(x => x.stars)).toEqual([3, 6, 9]);
      const gem = (r: { item: string; qty: number }[]) => r.filter(x => x.item === 'kimcuong').reduce((a, x) => a + x.qty, 0);
      const total = c.stages.reduce((a, s) => a + gem(s.firstClear), 0) + c.chests.reduce((a, x) => a + gem(x.reward), 0);
      // Kim cương không phải nguồn chính của Tinh Anh: mỗi chương dưới một lượt quay.
      expect(total, `chương ${c.chapter}`).toBeLessThan(300);
      for (const s of c.stages) expect(gem(s.reward), `${c.chapter}-${s.at}`).toBe(0);
    }
  });
});

describe('sao', () => {
  const def = (stars: EliteStarCond[]): EliteStageDef => ({
    at: 10, heroes: ['lu_bo'], stars, reward: [], shards: { qty: 1, chance: 1 }, firstClear: []
  });

  it('eliteStarsOf đúng từng loại điều kiện', () => {
    const d = def([{ kind: 'win' }, { kind: 'noDeaths' }, { kind: 'time', max: 45 }]);
    const team = ['lu_bo', 'chu_du', 'tao_thao', 'tru_bat_gioi', 'duong_tang'];
    expect(eliteStarsOf(d, { time: 30, fallen: 0, heroes: team })).toEqual([true, true, true]);
    expect(eliteStarsOf(d, { time: 45, fallen: 1, heroes: team })).toEqual([true, false, true]);
    expect(eliteStarsOf(d, { time: 45.5, fallen: 0, heroes: team })).toEqual([true, true, false]);
    const f = def([{ kind: 'win' }, { kind: 'noDeaths' }, { kind: 'faction', faction: 'tamquoc', min: 3 }]);
    expect(eliteStarsOf(f, { time: 80, fallen: 2, heroes: team })).toEqual([true, false, true]);
    expect(eliteStarsOf(f, { time: 80, fallen: 0, heroes: ['lu_bo', 'chu_du', 'tru_bat_gioi'] })).toEqual([true, true, false]);
    const g = def([{ kind: 'win' }, { kind: 'faction', faction: 'thanma', min: 2 }, { kind: 'faction', faction: 'tamquoc', min: 4 }]);
    expect(eliteStarsOf(g, { time: 10, fallen: 0, heroes: team })).toEqual([true, true, false]);
  });

  it('mỗi ải: thắng, không ai gục, rồi 45 giây (ải 10, 30) hoặc số tướng phe chủ đề (ải 20)', () => {
    for (const f of fulls) {
      expect(f.def.stars.map(s => s.kind).slice(0, 2), f.id).toEqual(['win', 'noDeaths']);
      const third = f.def.stars[2]!;
      if (f.at === 20) {
        expect(third.kind, f.id).toBe('faction');
        if (third.kind === 'faction') expect(third.faction).toBe(factionOf(f.chapter));
      } else expect(third, f.id).toEqual({ kind: 'time', max: 45 });
    }
  });

  it('đội mẫu phe có đủ số tướng phe của điều kiện', () => {
    for (const f of fulls) {
      const c = f.def.stars.find(s => s.kind === 'faction');
      if (c?.kind !== 'faction') continue;
      const team = factionTeam(refOf(f.chapter), c.faction, c.min);
      expect(validateLineup(team, content), f.id).toEqual([]);
      expect(team.filter(u => heroes[u.heroId]!.faction === c.faction).length, f.id).toBeGreaterThanOrEqual(c.min);
    }
  });

  it('eliteFight đếm sao như eliteStarsOf', () => {
    const f = fulls[0]!;
    const r = eliteFight(f, sampleTeam(DAY_SAMPLES[4]!), 0);
    expect(r.win).toBe(true);
    expect(r.stars).toBe(eliteStarsOf(f.def, r.outcome).filter(Boolean).length);
  });

  it('mọi ải đạt được 3 sao bằng ít nhất một đội mẫu', { timeout: 300_000 }, () => {
    const lines: string[] = [];
    for (const f of fulls) {
      const p = threeStarProof(f);
      lines.push(`${f.id}: ${p ? `ngày ${p.sample.day}` : 'không đạt'}`);
      expect(p, f.id).not.toBeNull();
      // Chứng minh chạy lại được.
      if (p) expect(eliteFight(f, eliteSampleTeam(f, p.sample), p.seed).stars).toBe(3);
    }
    console.log(`3 sao sớm nhất: ${lines.join(', ')}`);
  });
});

describe('cân bằng theo ngày', () => {
  const SEEDS = 12;

  // Thắng là trung bình bốn đội người mới (refTeams), đúng thứ elite-tune dò theo.
  it('mẫu tham chiếu (người mới vừa qua trọn chương) thắng mỗi ải Tinh Anh của chương đó từ WIN_FLOOR', { timeout: 300_000 }, () => {
    const lines: string[] = [];
    for (const f of fulls) {
      const s = refOf(f.chapter);
      const st = eliteStats(f, s, SEEDS);
      const win = eliteWinRate(f.id, s, 2 * SEEDS);
      lines.push(`${f.id} ngày ${s.day}: thắng ${Math.round(win * 100)}%, 3 sao ${Math.round(st.three * 100)}%`);
      expect(win, f.id).toBeGreaterThanOrEqual(WIN_FLOOR);
    }
    console.log(lines.join('\n'));
  });

  // Mẫu người mới hết chương 1, 3, 5, 7, 10 (NEWBIE_SAMPLES); thắng là trung bình bốn đội refTeams như elite-tune.
  it('bảng theo ngày: mẫu ngày N thắng Tinh Anh mọi chương đã qua, 3 sao khó hơn thắng', { timeout: 300_000 }, () => {
    const rows = dayEliteTable(8, NEWBIE_SAMPLES);
    console.log(rows.map(formatDayRow).join('\n'));
    for (const s of NEWBIE_SAMPLES) {
      const mine = rows.filter(r => r.sample === s);
      expect(mine.map(r => r.chapter)).toEqual(Array.from({ length: s.chapter }, (_, i) => i + 1));
      for (const r of mine) expect(r.win, `ngày ${s.day} chương ${r.chapter}`).toBeGreaterThanOrEqual(WIN_FLOOR);
      // Chương vừa qua: 3 sao chưa chắc (khó hơn thắng), so cùng đội mẫu (teamWin) vì kiểu đội khác có thể thua nhiều hơn.
      const last = mine[mine.length - 1]!;
      expect(last.three, `ngày ${s.day}`).toBeLessThan(last.teamWin);
    }
  });
});
