// Mê Cung mở rộng: dữ liệu mùa, 30 tình huống, Thanh Thám Hiểm, xoay mùa, chữ.
import { describe, expect, it } from 'vitest';
import {
  contentSeasonRange, itemOrder, mazeBattleModifiers, mazeBossText, mazeData, mazeDataFor, mazeEnemy, mazeEventAt, mazeEventById, mazeEventLines,
  mazeEventRoll, mazeEventTeam, mazeExplorePoints, mazeExploreReward, mazeFloor, mazeFloorText, mazeNodeReward, mazeRelicById, mazeRelicEffectLines,
  mazeRelicOffer, mazeRelics, mazeSeasonAt, mazeSeasonData, mazeText, unlockData, validateMazeSeason
} from '../src';
import type { MazeEventFx, MazeSeasonData } from '../src';

const s = mazeSeasonData;
const items = new Set<string>(itemOrder);
const features = new Set(unlockData.features.map(f => f.id));
const check = (d: MazeSeasonData) => validateMazeSeason(items, features, d);

describe('dữ liệu mùa Mê Cung', () => {
  it('hợp lệ, 30 tình huống, mỗi mùa 5 di vật có dòng hiệu ứng', () => {
    expect(check(s)).toEqual([]);
    expect(s.events).toHaveLength(30);
    expect(mazeRelics).toHaveLength(40);
    for (const x of s.seasons) for (const r of x.relics) {
      expect(mazeRelicById[r.id]).toBe(r);
      expect(mazeRelicEffectLines(r.id).length, r.id).toBeGreaterThan(0);
    }
  });

  it('bắt được dữ liệu hỏng', () => {
    const bad = JSON.parse(JSON.stringify(s)) as MazeSeasonData;
    bad.events[0]!.choices.forEach(c => { c.cost = 5; });
    bad.events[1]!.choices[0]!.outcomes[0]!.fx = { loseRelic: true };
    bad.explore.marks[1]!.at = 1;
    bad.seasons[0]!.relics.pop();
    const e = check(bad).join('\n');
    expect(e).toMatch(/không điều kiện/);
    expect(e).toMatch(/không đòi có di vật/);
    expect(e).toMatch(/không tăng/);
    expect(e).toMatch(/cần 5 di vật/);
  });

  it('mùa đổi đúng ranh 8 tuần và xoay vòng, trước mùa 1 thì luật gốc', () => {
    const n = s.seasons.length;
    expect(mazeSeasonAt(contentSeasonRange(1).start - 1)).toBeUndefined();
    for (let k = 1; k <= n * 2 + 1; k++) {
      const r = contentSeasonRange(k);
      expect(mazeSeasonAt(r.start)?.id).toBe(s.seasons[(k - 1) % n]!.id);
      expect(mazeSeasonAt(r.end - 1)?.id).toBe(s.seasons[(k - 1) % n]!.id);
    }
    expect(mazeDataFor()).toBe(mazeData);
    expect(mazeDataFor('mua_la')).toBe(mazeData);
  });

  it('bốn tầng, có ô sự kiện, tầng mùa có luật riêng, boss riêng và di vật mùa trong mỗi lượt chào', () => {
    for (const x of s.seasons) {
      const d = mazeDataFor(x.id);
      expect(d.floors).toBe(mazeData.floors + 1);
      let events = 0;
      for (let seed = 1; seed <= 40; seed++) {
        for (let f = 0; f < d.floors; f++) {
          const nodes = mazeFloor(seed, f, d).nodes;
          events += nodes.filter(k => k.kind === 'event').length;
          for (const k of nodes) {
            if (f < 3) {
              if (k.kind === 'battle') expect(mazeBattleModifiers(seed, k.id, [], d)).toEqual(mazeBattleModifiers(seed, k.id, [], mazeData));
              continue;
            }
            if (k.kind === 'battle' || k.kind === 'elite' || k.kind === 'boss') {
              expect(mazeBattleModifiers(seed, k.id, [], d)).toEqual(expect.arrayContaining(x.rules));
              expect(mazeEnemy(seed, k.id, 50_000, d).length).toBeGreaterThan(0);
            }
            if (k.kind === 'relic') expect(mazeRelicOffer(seed, k.id, [], d).some(id => x.relics.some(r => r.id === id))).toBe(true);
          }
        }
      }
      expect(events).toBeGreaterThan(40);
      expect(mazeFloorText(3, d)?.name).toBe(mazeText.seasons[x.id]!.name);
      expect(mazeBossText(3, d)?.name).toBe(mazeText.seasons[x.id]!.boss.name);
      expect(mazeNodeReward('boss', 3, d)).toEqual(s.seasonBoss);
    }
  });
});

describe('ô Sự Kiện Chữ', () => {
  const hero = (hp: number, rage = 50) => ({ hp, rage });

  it('một lượt không gặp lại tình huống, đổi seed thì đổi thứ tự', () => {
    const ids = (seed: number) => s.events.map((_, i) => mazeEventAt(seed, i).id);
    expect(new Set(ids(7)).size).toBe(30);
    expect(ids(7)).toEqual(ids(7));
    expect(ids(7)).not.toEqual(ids(8));
  });

  it('không kết quả nào làm ngã người đang sống hay nâng máu quá đầy', () => {
    const team = [hero(1), hero(0.12), hero(0.03), hero(0)];
    for (const e of s.events) for (const c of e.choices) for (const o of c.outcomes) {
      const out = mazeEventTeam(team, o.fx);
      out.forEach((t, i) => {
        expect(t.hp).toBeLessThanOrEqual(1);
        expect(t.rage).toBeGreaterThanOrEqual(0);
        expect(t.rage).toBeLessThanOrEqual(100);
        if (team[i]!.hp > 0) expect(t.hp, e.id).toBeGreaterThan(0);
      });
    }
    expect(mazeEventTeam([hero(0.12)], { hp: -0.3 })[0]!.hp).toBe(s.event.hpFloor);
    expect(mazeEventTeam([hero(0.03)], { hp: -0.3 })[0]!.hp).toBe(0.03);
  });

  it('chọn đúng người yếu nhất, khỏe nhất, người ngã', () => {
    const team = [hero(0.5), hero(0.9), hero(0), hero(0.2)];
    const hps = (fx: MazeEventFx) => mazeEventTeam(team, fx).map(t => t.hp);
    expect(hps({ hp: 0.3, who: 'weak' })).toEqual([0.5, 0.9, 0, 0.5]);
    expect(hps({ hp: -0.2, who: 'strong' })).toEqual([0.5, 0.7, 0, 0.2]);
    expect(hps({ revive: 0.4 })).toEqual([0.5, 0.9, 0.4, 0.2]);
    expect(hps({ hp: 0.1 })).toEqual([0.6, 1, 0, 0.3]);
  });

  it('quay theo trọng số, dòng hệ quả nói đủ và gọn', () => {
    const c = mazeEventById['giay_vun']!.choices[0]!;
    expect([0, 0.44, 0.46, 0.79, 0.81, 0.999].map(r => mazeEventRoll(c, r))).toEqual([0, 0, 1, 1, 2, 2]);
    for (const e of s.events) for (const [i, x] of e.choices.entries()) {
      const lines = mazeEventLines(x, 12_000);
      expect(lines).toHaveLength(x.outcomes.length);
      for (const l of lines) {
        expect(l, `${e.id}.${i}`).not.toMatch(/[{}]|undefined|NaN/);
        expect(l.length, l).toBeLessThanOrEqual(64);
      }
    }
  });
});

describe('Thanh Thám Hiểm', () => {
  const d = mazeDataFor(s.seasons[0]!.id);
  const at = (kind: string, floor = 0) => {
    for (let seed = 1; ; seed++) {
      const n = mazeFloor(seed, floor, d).nodes.find(x => x.kind === kind);
      if (n) return { seed, id: n.id };
    }
  };

  it('điểm suy từ ô đã qua, ô lặp chỉ tính một lần, trận thua cũng có điểm', () => {
    const b = at('battle');
    expect(mazeExplorePoints({ seed: b.seed, visited: [], cleared: 0 }, d)).toBe(0);
    expect(mazeExplorePoints({ seed: b.seed, visited: [b.id, b.id, 'hong'], cleared: 0 }, d)).toBe(10);
    expect(mazeExplorePoints({ seed: b.seed, visited: [b.id], losses: 2, cleared: 0 }, d)).toBe(30);
    expect(mazeExplorePoints({ seed: 1, visited: [], swept: true, cleared: 3 }, d)).toBe(195);
  });

  it('cả thanh thưởng ít hơn thắng boss trong tuần', () => {
    const all = mazeExploreReward(s.explore.marks.map((_, i) => i));
    const kc = (r: readonly { item: string; qty: number }[]) => r.find(x => x.item === 'kimcuong')?.qty ?? 0;
    const boss = [0, 1, 2, 3].reduce((a, f) => a + kc(mazeNodeReward('boss', f, d)), 0);
    expect(kc(all)).toBeLessThan(boss);
  });
});
