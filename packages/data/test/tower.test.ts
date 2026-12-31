import { describe, expect, it } from 'vitest';
import { checkLineup, MAX_ON_FIELD, teamPower, validateLineup } from '@nxt/sim';
import type { LineupRule, Role } from '@nxt/sim';
import {
  content, enemyAt, factionShardHeroes, factionTowerData, factionTowerFloor, factionTowerOpen, formations, gacha, heroes, heroOrder,
  isoWeekday, itemOrder, MAIN_TOWER, monsterOrder, shopById, towerBandPowerAt, towerData, towerFloor, towerFloorOf, towerRulesAt,
  unlockById, unlockData, validateTower
} from '../src';
import type { FactionTowerData, TowerData, TowerFloorDef } from '../src';
import { CHAPTER_REFS } from '../scripts/campaign-lib';
import { stageCapPower } from '../scripts/dungeon-lib';
import {
  allowedHeroes, climbTable, FACTION_TARGETS, FACTION_TEAMS, factionLineup, floorWinRate, MAIN_TARGETS, rewardBetween, ruleLineup,
  sampleOfDay, starterHeroes
} from '../scripts/tower-lib';

declare const console: { log(...a: unknown[]): void };

const ROLES: Role[] = ['tank', 'warrior', 'assassin', 'mage', 'support', 'healer', 'control'];
const ref = {
  itemIds: new Set(itemOrder), features: new Set(unlockData.features.map(f => f.id)), factions: new Set(Object.keys(content.factions)),
  formations: new Set(formations.map(f => f.id)), roles: new Set<string>(ROLES)
};
const MAIN_FLOORS = 200;
const FACTIONS = factionTowerData.towers.map(t => t.faction);
const mains: TowerFloorDef[] = Array.from({ length: MAIN_FLOORS }, (_, i) => towerFloor(i + 1));
const factionFloors: TowerFloorDef[] = FACTIONS.flatMap(f => Array.from({ length: factionTowerData.floors }, (_, i) => factionTowerFloor(f, i + 1)!));
const qtyOf = (def: TowerFloorDef, item: string) => def.reward.find(r => r.item === item)?.qty ?? 0;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe('tower.json, faction_towers.json', () => {
  it('hợp lệ', () => {
    expect(validateTower(towerData, factionTowerData, ref)).toEqual([]);
  });

  it('validateTower bắt lỗi số liệu', () => {
    const t: TowerData = clone(towerData);
    const f: FactionTowerData = clone(factionTowerData);
    t.enemy.points[1]!.power = 1;
    t.bosses.push('khong_co');
    t.bands[2]!.rules = [{ kind: 'banFaction', faction: 'khong_co' }];
    t.bands[3]!.power = 1.5;
    t.repeat = { from: 51, to: 150 };
    t.milestones[0]!.from = 5;
    t.enemy.healerPower = 0;
    f.towers[0]!.bosses = ['son_tinh'];
    f.shards.qty.SSR = 0;
    const errs = validateTower(t, f, ref);
    for (const want of ['power phải tăng', 'boss khong_co', 'phe khong_co', 'power trong (0, 1]', 'repeat', 'bậc mốc đầu', 'healerPower', 'không thuộc phe tamquoc', 'shards.qty.SSR']) {
      expect(errs.some(e => e.includes(want)), want).toBe(true);
    }
  });

  it('mở khóa: tháp chính ở ải 2-10, Tháp Phe ở ải 5-30', () => {
    expect(unlockById(towerData.feature)!.stage).toBe(40);
    expect(unlockById(factionTowerData.feature)!.stage).toBe(150);
  });

  it('isoWeekday và ngày mở Tháp Phe: mỗi phe một ngày thường, thứ Bảy và Chủ Nhật mở cả năm', () => {
    expect(isoWeekday('2026-11-02')).toBe(1);
    expect(isoWeekday('2026-11-01')).toBe(7);
    expect(isoWeekday('hỏng')).toBe(1);
    for (let d = 1; d <= 5; d++) expect(FACTIONS.filter(f => factionTowerOpen(f, d)).length, `thứ ${d}`).toBe(1);
    for (const d of [6, 7]) expect(FACTIONS.every(f => factionTowerOpen(f, d))).toBe(true);
    expect(factionTowerOpen('khong_co', 6)).toBe(false);
  });
});

describe('Đội địch tháp chính (200 tầng)', () => {
  it('đội hợp lệ: đủ người, ô không trùng, tướng không trùng, có hàng trước, hồi máu tối đa một', () => {
    for (const def of mains) {
      const at = `tầng ${def.floor}`;
      const units = def.team.units;
      expect(validateLineup(units, content), at).toEqual([]);
      expect(units.length, at).toBe(def.boss ? towerData.enemy.bossEscorts + 1 : towerData.enemy.teamSize);
      expect(units.length, at).toBeLessThanOrEqual(MAX_ON_FIELD);
      expect(units.some(u => ['tank', 'warrior'].includes(heroes[u.heroId]!.role)), at).toBe(true);
      expect(units.filter(u => heroes[u.heroId]!.role === 'healer').length, at).toBeLessThanOrEqual(def.boss ? 0 : 1);
      for (const u of units) {
        expect(Number.isInteger(u.level) && u.level >= 1, at).toBe(true);
        expect(u.star! >= 1, at).toBe(true);
        // Chỉ số không âm: bonus giải ngược không xuống dưới -0,8.
        expect((u.bonus?.[0]?.value ?? 0) > -0.81, at).toBe(true);
      }
    }
  });

  it('tầng mốc có boss ở ô 1 xoay vòng danh sách bosses; tầng thường không có boss', () => {
    for (const def of mains) {
      const bosses = def.team.units.filter(u => u.boss);
      expect(def.boss, `tầng ${def.floor}`).toBe(def.floor % towerData.milestoneEvery === 0);
      expect(def.milestone).toBe(def.boss);
      if (!def.boss) {
        expect(bosses.length).toBe(0);
        continue;
      }
      expect(bosses.length).toBe(1);
      const k = def.floor / towerData.milestoneEvery - 1;
      expect(bosses[0]).toMatchObject({ heroId: towerData.bosses[k % towerData.bosses.length], cell: 1 });
      expect(bosses[0]!.level).toBe(def.enemyLevel + towerData.enemy.bossLevel);
    }
  });

  it('đa dạng: trộn tướng và quái, không lặp đội, tầng liền nhau khác đội, gần hết tướng và quái đều ra', () => {
    const sig = (def: TowerFloorDef) => def.team.units.map(u => u.heroId).sort().join(',');
    expect(new Set(mains.map(sig)).size).toBeGreaterThanOrEqual(MAIN_FLOORS - 5);
    for (let i = 1; i < mains.length; i++) expect(sig(mains[i]!), `tầng ${i + 1}`).not.toBe(sig(mains[i - 1]!));
    const normal = mains.filter(d => !d.boss);
    for (const def of normal) {
      const mons = def.team.units.filter(u => heroes[u.heroId]!.monster).length;
      expect(mons >= towerData.enemy.monsters[0] && mons <= towerData.enemy.monsters[1], `tầng ${def.floor}`).toBe(true);
      expect(def.team.units.length - mons, `tầng ${def.floor}`).toBeGreaterThanOrEqual(1);
    }
    const seen = new Set(mains.flatMap(d => d.team.units.map(u => u.heroId)));
    // UR không làm địch ở tháp (tower.ts enemyHeroes).
    const pool = heroOrder.filter(id => heroes[id]!.rarity !== 'UR');
    expect(heroOrder.filter(id => heroes[id]!.rarity === 'UR' && seen.has(id))).toEqual([]);
    expect(pool.filter(id => seen.has(id)).length).toBeGreaterThanOrEqual(pool.length * 0.9);
    expect(monsterOrder.every(id => seen.has(id))).toBe(true);
  });

  it('tất định theo tầng', () => {
    for (const f of [1, 10, 57, 200, 333]) expect(towerFloor(f)).toEqual(towerFloor(f));
    expect(towerFloorOf(MAIN_TOWER, 12)).toEqual(towerFloor(12));
    expect(towerFloor(0).floor).toBe(1);
  });

  it('lực địch không giảm theo tầng, cấp và sao không giảm, qua ải 300 vẫn tăng không trần (tới tầng 600)', () => {
    let prev = { level: 0, star: 0, power: 0 };
    for (let f = 1; f <= 600; f++) {
      const e = enemyAt(towerData.enemy, f);
      expect(e.power, `tầng ${f}`).toBeGreaterThan(prev.power);
      expect(e.level, `tầng ${f}`).toBeGreaterThanOrEqual(prev.level);
      expect(e.star, `tầng ${f}`).toBeGreaterThanOrEqual(prev.star);
      prev = e;
    }
    const last = towerData.enemy.points[towerData.enemy.points.length - 1]!;
    const a = enemyAt(towerData.enemy, last.floor + 40), b = enemyAt(towerData.enemy, last.floor + 200);
    expect(b.level).toBeGreaterThan(a.level);
    expect(b.star).toBeGreaterThan(a.star);
    expect(b.power).toBeGreaterThan(a.power * 2);
    // Lực quy đổi của tầng (UI hiện) là lực đường cong nhân hệ số khoảng luật và boss; trong một khoảng tầng thường không giảm.
    for (const def of mains) {
      const want = enemyAt(towerData.enemy, def.floor).power * towerBandPowerAt(def.floor) * (def.boss ? towerData.enemy.bossPower : 1);
      expect(Math.abs(def.power - want), `tầng ${def.floor}`).toBeLessThanOrEqual(1);
    }
    for (let i = 1; i < mains.length; i++) {
      const a2 = mains[i - 1]!, b2 = mains[i]!;
      if (!a2.boss && !b2.boss && towerBandPowerAt(a2.floor) === towerBandPowerAt(b2.floor)) expect(b2.power, `tầng ${b2.floor}`).toBeGreaterThanOrEqual(a2.power);
    }
  });

  it('teamPower thật khớp lực quy đổi (đội có hồi máu, tướng nặng tay thì nhân hệ số)', () => {
    for (const def of mains) {
      const units = def.team.units;
      const healer = units.some(u => heroes[u.heroId]!.role === 'healer') ? towerData.enemy.healerPower : 1;
      const hero = units.reduce((m, u) => m * (towerData.enemy.heroPower?.[u.heroId] ?? 1), 1);
      const want = def.power * healer * hero;
      // Bonus làm tròn 3 chữ số nên lệch dưới 1%; tầng đầu chạm sàn bonus thì lực thật cao hơn mục tiêu.
      expect(teamPower(units, content) / want, `tầng ${def.floor}`).toBeGreaterThan(0.99);
      expect(teamPower(units, content) / want, `tầng ${def.floor}`).toBeLessThan(1.01);
    }
  });
});

describe('Luật tháp chính theo khoảng tầng', () => {
  it('tầng 1 đến 10 không luật; 4 khoảng đầu; mọi tầng 11 đến 400 có luật', () => {
    for (let f = 1; f <= 10; f++) expect(towerRulesAt(f)).toEqual([]);
    const at = (f: number) => towerRulesAt(f);
    for (let f = 11; f <= 20; f++) expect(at(f)).toEqual([{ kind: 'requireFormation', id: 'truong_xa' }]);
    for (let f = 21; f <= 30; f++) expect(at(f)).toEqual([{ kind: 'banRole', role: 'healer' }]);
    for (let f = 31; f <= 40; f++) expect(at(f)).toEqual([{ kind: 'banFaction', faction: 'tamquoc' }]);
    for (let f = 41; f <= 50; f++) expect(at(f)).toEqual([{ kind: 'maxHeroes', n: 4 }]);
    for (let f = 11; f <= 400; f++) expect(at(f).length, `tầng ${f}`).toBeGreaterThan(0);
    for (const def of mains) expect(def.rules).toEqual(towerRulesAt(def.floor));
  });

  it('khoảng tới tầng 200, đủ đa dạng, rồi lặp khoảng 51 đến 200', () => {
    expect(Math.max(...towerData.bands.map(b => b.to))).toBeGreaterThanOrEqual(200);
    expect(new Set(towerData.bands.map(b => JSON.stringify(b.rules))).size).toBeGreaterThanOrEqual(15);
    const kinds = new Set(towerData.bands.flatMap(b => b.rules.map(r => r.kind)));
    expect([...kinds].sort()).toEqual(['banFaction', 'banRole', 'maxHeroes', 'requireFormation']);
    expect(new Set(towerData.bands.flatMap(b => b.rules.flatMap(r => (r.kind === 'requireFormation' ? [r.id] : []))))).toEqual(new Set(formations.map(f => f.id)));
    const { from, to } = towerData.repeat;
    for (let f = to + 1; f <= to + 2 * (to - from + 1); f++) {
      expect(towerRulesAt(f), `tầng ${f}`).toEqual(towerRulesAt(from + ((f - to - 1) % (to - from + 1))));
      expect(towerBandPowerAt(f)).toBe(towerBandPowerAt(from + ((f - to - 1) % (to - from + 1))));
    }
  });

  it('mọi luật giải được bằng 12 tướng khởi điểm: cấm phe, cấm vai không cấm hết, trận pháp xếp được, đủ ít nhất 4 người', () => {
    const starter = starterHeroes();
    for (let f = 1; f <= 400; f++) {
      const rules = towerRulesAt(f);
      const max = Math.min(MAX_ON_FIELD, ...rules.flatMap(r => (r.kind === 'maxHeroes' ? [r.n] : [])));
      expect(allowedHeroes(starter, rules).length, `tầng ${f}`).toBeGreaterThanOrEqual(max);
      const team = ruleLineup(rules, sampleOfDay(30));
      expect(team.length, `tầng ${f}`).toBe(max);
      expect(max, `tầng ${f}`).toBeGreaterThanOrEqual(4);
      expect(team.every(u => starter.includes(u.heroId)), `tầng ${f}`).toBe(true);
      expect(validateLineup(team, content), `tầng ${f}`).toEqual([]);
      expect(checkLineup(team, rules, content), `tầng ${f}`).toEqual([]);
    }
  });

  it('khoảng làm đội yếu đi thì địch nhẹ hơn (TowerBand.power), không khoảng nào nặng hơn bình thường', () => {
    for (const b of towerData.bands) expect(b.power ?? 1).toBeLessThanOrEqual(1);
    // Hệ số dò bằng sim (tower-tune --bands); chỉ giữ chắc hai khoảng đầu làm đội mẫu yếu đi rõ: cấm hồi máu, tối đa 4 tướng.
    const powerOf = (rule: LineupRule) => towerData.bands.find(b => JSON.stringify(b.rules) === JSON.stringify([rule]))?.power ?? 1;
    expect(powerOf({ kind: 'banRole', role: 'healer' })).toBeLessThan(1);
    expect(powerOf({ kind: 'maxHeroes', n: 4 })).toBeLessThan(1);
  });
});

describe('Thưởng tháp chính', () => {
  it('mỗi tầng 20 kim cương và Trang Thiên Thư; tầng mốc thêm rương lớn (Đá Đột Phá), từ tầng 50 Linh Thức Tỉnh', () => {
    for (const def of mains) {
      const at = `tầng ${def.floor}`;
      expect(qtyOf(def, 'kimcuong'), at).toBe(20);
      expect(qtyOf(def, 'xu_thap'), at).toBeGreaterThan(0);
      expect(qtyOf(def, 'da_dotpha') > 0, at).toBe(def.milestone);
      expect(qtyOf(def, 'linh_thucthinh') > 0, at).toBe(def.milestone && def.floor >= 50);
      for (const r of def.reward) {
        expect(itemOrder, at).toContain(r.item);
        expect(Number.isInteger(r.qty) && r.qty > 0, at).toBe(true);
      }
    }
    // Rương mốc không lùi theo tầng.
    const ms = mains.filter(d => d.milestone);
    for (let i = 1; i < ms.length; i++) {
      for (const r of ms[i - 1]!.reward) expect(qtyOf(ms[i]!, r.item), `tầng ${ms[i]!.floor} ${r.item}`).toBeGreaterThanOrEqual(r.qty);
    }
  });
});

describe('Tháp Phe (5 x 100 tầng)', () => {
  it('mỗi phe một tháp, 100 tầng, ngoài khoảng là null', () => {
    expect(new Set(FACTIONS)).toEqual(new Set(Object.keys(content.factions)));
    expect(factionTowerData.floors).toBe(100);
    for (const f of FACTIONS) {
      expect(factionTowerFloor(f, 0)).toBeNull();
      expect(factionTowerFloor(f, 101)).toBeNull();
      expect(towerFloorOf(f, 3)).toEqual(factionTowerFloor(f, 3));
    }
    expect(factionTowerFloor('khong_co', 1)).toBeNull();
  });

  it('đội hợp lệ, địch hợp chủ đề phe (tướng và quái của chính phe), luật chỉ dùng phe, boss tầng mốc', () => {
    for (const def of factionFloors) {
      const at = `${def.tower} tầng ${def.floor}`;
      expect(validateLineup(def.team.units, content), at).toEqual([]);
      expect(def.rules, at).toEqual([{ kind: 'onlyFaction', faction: def.tower }]);
      for (const u of def.team.units) expect(heroes[u.heroId]!.faction, `${at} ${u.heroId}`).toBe(def.tower);
      expect(def.team.units.some(u => ['tank', 'warrior'].includes(heroes[u.heroId]!.role)), at).toBe(true);
      expect(def.boss, at).toBe(def.floor % factionTowerData.milestoneEvery === 0);
      if (def.boss) {
        const tw = factionTowerData.towers.find(t => t.faction === def.tower)!;
        expect(def.team.units.find(u => u.boss)!.heroId, at).toBe(tw.bosses[(def.floor / 10 - 1) % tw.bosses.length]);
      }
    }
  });

  it('khó từ chương 6 trở đi: tầng 1 ngang ải đầu chương 6, lực đường cong tăng theo tầng', () => {
    expect(factionTowerData.enemy.points[0]).toMatchObject({ floor: 1 });
    expect(factionTowerData.enemy.points[0]!.stage).toBeGreaterThanOrEqual(150);
    for (const f of FACTIONS) expect(factionTowerFloor(f, 1)!.enemyLevel).toBeGreaterThanOrEqual(50);
    let prev = 0;
    for (let f = 1; f <= factionTowerData.floors; f++) {
      const p = enemyAt(factionTowerData.enemy, f).power;
      expect(p, `tầng ${f}`).toBeGreaterThan(prev);
      prev = p;
    }
  });

  it('thưởng: mỗi tầng Trang Thiên Thư, mỗi 5 tầng mảnh một tướng phe (tất định, không có tướng giới hạn), tầng mốc Phù Phe', () => {
    for (const def of factionFloors) {
      const at = `${def.tower} tầng ${def.floor}`;
      expect(qtyOf(def, 'xu_thap'), at).toBeGreaterThan(0);
      expect(qtyOf(def, 'phu_phe') > 0, at).toBe(def.milestone);
      const shards = def.reward.filter(r => r.item.startsWith('manh_'));
      expect(shards.length, at).toBe(def.floor % factionTowerData.shards.every === 0 ? 1 : 0);
      for (const s of shards) {
        const id = s.item.slice(5);
        expect(heroes[id]!.faction, at).toBe(def.tower);
        expect(gacha.limitedOnly, at).not.toContain(id);
        // Mảnh UR chỉ từ Banner Tuần và sự kiện tuần (7).
        expect(heroes[id]!.rarity, at).not.toBe('UR');
        expect(factionShardHeroes(def.tower), at).toContain(id);
        expect(s.qty, at).toBe(factionTowerData.shards.qty[heroes[id]!.rarity as 'R' | 'SR' | 'SSR']);
        expect(itemOrder, at).toContain(s.item);
      }
    }
    // Mảnh chia cho nhiều tướng, không dồn một người.
    for (const f of FACTIONS) {
      const ids = new Set(factionFloors.filter(d => d.tower === f).flatMap(d => d.reward.filter(r => r.item.startsWith('manh_')).map(r => r.item)));
      expect(ids.size, f).toBeGreaterThanOrEqual(6);
    }
  });

  it('đội mẫu phe đúng phe, qua luật, 3 SSR 2 SR', () => {
    for (const f of FACTIONS) {
      const team = factionLineup(f, sampleOfDay(14));
      expect(team.length).toBe(5);
      expect(checkLineup(team, factionTowerFloor(f, 1)!.rules, content), f).toEqual([]);
      expect(FACTION_TEAMS[f]!.filter(id => heroes[id]!.rarity === 'SSR').length, f).toBe(3);
    }
  });
});

describe('Độ khó theo đội mẫu ngày N (scripts/tower-lib.ts)', () => {
  it('tầng 1 vừa sức người chơi vừa mở tháp: lực không quá đội địch ải thường mạnh nhất tới ải 2-10, đội mẫu chương 1 thắng chắc', () => {
    expect(towerFloor(1).power).toBeLessThanOrEqual(stageCapPower(40));
    expect(floorWinRate(towerFloor(1), CHAPTER_REFS[0]!, 40)).toBeGreaterThanOrEqual(0.8);
  });

  it('bảng đội mẫu ngày N leo tới đâu (tháp chính và 5 Tháp Phe), trong khoảng mục tiêu', { timeout: 300_000 }, () => {
    const rows = climbTable([3, 7, 14, 30]);
    const lines = rows.map(r => `ngày ${r.day}: tháp chính ${r.main} (mục tiêu ${r.mainTarget})` +
      (Object.keys(r.factions).length ? `, Tháp Phe ${Object.entries(r.factions).map(([k, v]) => `${k} ${v}`).join(', ')} (mục tiêu ${r.factionTarget})` : ''));
    console.log(lines.join('\n'));
    for (const r of rows) {
      const t = MAIN_TARGETS.find(x => x.day === r.day)!;
      expect(r.main, `ngày ${r.day}`).toBeGreaterThanOrEqual(Math.floor(t.floor * MAIN_RANGE[0]));
      expect(r.main, `ngày ${r.day}`).toBeLessThanOrEqual(Math.ceil(t.floor * MAIN_RANGE[1]));
      const ft = FACTION_TARGETS.find(x => x.day === r.day);
      if (!ft) continue;
      const climbs = Object.values(r.factions).sort((a, b) => a - b);
      const median = climbs[Math.floor(climbs.length / 2)]!;
      expect(median, `ngày ${r.day} Tháp Phe`).toBeGreaterThanOrEqual(Math.floor(ft.floor * FACTION_RANGE[0]));
      expect(median, `ngày ${r.day} Tháp Phe`).toBeLessThanOrEqual(Math.ceil(ft.floor * FACTION_RANGE[1]) + FACTION_SLACK);
      // Ngày mở Tháp Phe đội mẫu nào cũng qua được tầng 1.
      if (r.day === 7) expect(climbs[0]!, 'ngày 7').toBeGreaterThanOrEqual(1);
    }
  });
});

// Khoảng chấp nhận quanh mục tiêu (nhân với tầng mục tiêu). Leo tuần tự dừng ở tầng thua cả 3 lần đầu tiên nên nhạy với một
// tầng khó lẻ; mục tiêu là cỡ, không phải số đúng.
const MAIN_RANGE: [number, number] = [0.6, 1.5];
const FACTION_RANGE: [number, number] = [0.5, 1.6];
const FACTION_SLACK = 3;

describe('Cửa hàng Trang Thiên Thư theo thu nhập xu_thap', () => {
  it('mua sạch một tuần tốn khoảng 1 đến 2 tuần thu nhập Trang Thiên Thư trung bình từ ngày 7 tới ngày 30', { timeout: 300_000 }, () => {
    const shop = shopById['trang_thien_thu']!;
    expect(shop.refresh.kind).toBe('weekly');
    const rows = climbTable([7, 30]);
    const xu = (r: (typeof rows)[number]) => rewardBetween(MAIN_TOWER, 0, r.main, 'xu_thap') +
      Object.entries(r.factions).reduce((a, [f, n]) => a + rewardBetween(f, 0, n, 'xu_thap'), 0);
    const perWeek = ((xu(rows[1]!) - xu(rows[0]!)) / 23) * 7;
    const buyout = shop.pool.reduce((a, g) => a + g.price.qty * (g.limit || 1), 0);
    console.log(`Trang Thiên Thư: thu nhập khoảng ${Math.round(perWeek)} mỗi tuần (ngày 7 tới 30), mua sạch cửa hàng ${buyout}`);
    expect(shop.pool.every(g => g.price.item === 'xu_thap')).toBe(true);
    expect(buyout / perWeek).toBeGreaterThanOrEqual(1);
    expect(buyout / perWeek).toBeLessThanOrEqual(2);
  });
});
