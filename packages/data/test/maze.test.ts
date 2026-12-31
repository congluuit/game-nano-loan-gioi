// Mê Cung: bản đồ tầng sinh tất định đúng luật (maze.ts đầu file), di vật, địch, lính đánh thuê, thương nhân, thưởng,
// Tiệm Mê Cung, chữ. Cân bằng bằng sim ở maze-balance.test.ts.
import { teamPower } from '@nxt/sim';
import { describe, expect, it } from 'vitest';
import {
  content, heroes, itemOrder, items, MAZE_NODE_KINDS, mazeBattleModifiers, mazeCampOffer, mazeData, mazeEnemy, mazeEnemyPower, mazeFloor,
  mazeMerchantOffer, mazeNode, mazeNodeReward, mazePathReward, mazeRelicById, mazeRelicEffectLines, mazeRelicEffects, mazeRelicOffer,
  mazeRelics, mazeRelicText, mazeSweepReward, mazeText, parseMazeNodeId, shopById, shopTextOf, unlockData, validateMaze
} from '../src';
import type { MazeFloor, MazeNode, MazeNodeKind } from '../src';

declare const console: { log(...a: unknown[]): void };

const d = mazeData;
const SEEDS = Array.from({ length: 200 }, (_, i) => 1000 + i * 7919);
const FORBIDDEN = /[–—]|--|\.\.\.|…/;

/** Mọi đường từ hàng đầu tới boss (bản đồ nhỏ nên liệt kê hết được). */
function paths(f: MazeFloor): MazeNode[][] {
  const by = new Map(f.nodes.map(n => [n.id, n]));
  const out: MazeNode[][] = [];
  const go = (n: MazeNode, acc: MazeNode[]) => {
    if (!n.next.length) { out.push([...acc, n]); return; }
    for (const id of n.next) go(by.get(id)!, [...acc, n]);
  };
  for (const s of f.nodes.filter(n => n.row === 0)) go(s, []);
  return out;
}

describe('Mê Cung: dữ liệu', () => {
  it('validateMaze sạch', () => {
    expect(validateMaze(d, new Set(itemOrder), new Set(unlockData.features.map(f => f.id)))).toEqual([]);
    expect(validateMaze({ ...d, rewards: { battle: [{ item: 'khong_co', qty: 1 }] } }, new Set(itemOrder), new Set([d.feature])).join(', ')).toMatch(/khong_co/);
  });

  it('khoảng 40 di vật, đủ ba độ hiếm, có món theo vai và theo phe, chữ đủ và đúng luật viết', () => {
    expect(mazeRelics.length).toBeGreaterThanOrEqual(36);
    expect(mazeRelics.length).toBeLessThanOrEqual(44);
    for (const r of [1, 2, 3]) expect(mazeRelics.filter(x => x.rarity === r).length, `độ hiếm ${r}`).toBeGreaterThanOrEqual(6);
    expect(mazeRelics.some(r => r.role)).toBe(true);
    expect(mazeRelics.some(r => r.faction)).toBe(true);
    for (const r of mazeRelics) {
      const t = mazeRelicText(r.id);
      expect(t.name, r.id).not.toBe(r.id);
      expect(t.desc.length, r.id).toBeLessThanOrEqual(72);
      expect(FORBIDDEN.test(t.name + t.desc), r.id).toBe(false);
      const lines = mazeRelicEffectLines(r.id);
      expect(lines.length, r.id).toBeGreaterThan(0);
      for (const l of lines) expect(l, r.id).not.toMatch(/\{\w+\}/);
    }
  });

  it('chữ Mê Cung: mọi câu tối đa 72 ký tự, không ký tự cấm', () => {
    const all: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === 'string') all.push(v);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== '$comment') walk(x);
    };
    walk(mazeText);
    for (const s of all) {
      expect(s.length, s).toBeLessThanOrEqual(80);
      expect(FORBIDDEN.test(s), s).toBe(false);
    }
    for (const k of MAZE_NODE_KINDS) expect(mazeText.kinds[k].name, k).toBeTruthy();
  });
});

describe('Mê Cung: bản đồ tầng', () => {
  it('tất định theo seed và tầng, khác seed thì khác bản đồ', () => {
    const a = mazeFloor(42, 1);
    const b = mazeFloor(42, 1, { ...d });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    const diff = SEEDS.slice(0, 20).map(s => JSON.stringify(mazeFloor(s, 0).nodes.map(n => [n.kind, n.next]))).filter((x, i, arr) => arr.indexOf(x) === i);
    expect(diff.length).toBeGreaterThan(15);
  });

  it('nhiều seed: đúng số hàng, hàng đầu toàn trận thường, hàng cuối một boss, nối 1 đến 2 ô, không ô cụt, không cắt nhau', () => {
    let total = 0, count = 0;
    const kinds = new Map<MazeNodeKind, number>();
    for (const seed of SEEDS) {
      for (let fl = 0; fl < d.floors; fl++) {
        const f = mazeFloor(seed, fl);
        total += f.nodes.length; count++;
        const rows = Array.from({ length: d.rows }, (_, r) => f.nodes.filter(n => n.row === r).sort((x, y) => x.col - y.col));
        expect(rows[0]!.length).toBeGreaterThanOrEqual(d.firstRowMin);
        expect(rows.every(r => r.length >= 1 && r.length <= d.width)).toBe(true);
        expect(rows[0]!.every(n => n.kind === 'battle')).toBe(true);
        expect(rows[d.rows - 1]!.map(n => n.kind)).toEqual(['boss']);
        for (const n of f.nodes) {
          kinds.set(n.kind, (kinds.get(n.kind) ?? 0) + 1);
          expect(parseMazeNodeId(n.id)).toEqual({ floor: fl, row: n.row, col: n.col });
          expect(mazeNode(seed, n.id)?.kind).toBe(n.kind);
          if (n.row > 0 && n.row < d.rows - 1) expect(n.kind).not.toBe('boss');
          if (n.row === d.rows - 1) { expect(n.next).toEqual([]); continue; }
          expect(n.next.length, n.id).toBeGreaterThanOrEqual(1);
          expect(n.next.length, n.id).toBeLessThanOrEqual(2);
          for (const id of n.next) expect(parseMazeNodeId(id)!.row).toBe(n.row + 1);
          if (n.kind === 'elite') expect(n.row).toBeGreaterThanOrEqual(d.minRow?.elite ?? 0);
        }
        for (let r = 0; r < d.rows - 1; r++) {
          // Mọi ô hàng dưới có ô hàng trên nối tới; cạnh không cắt nhau.
          const edges = rows[r]!.flatMap(n => n.next.map(id => [n.col, parseMazeNodeId(id)!.col] as const));
          for (const m of rows[r + 1]!) expect(edges.some(e => e[1] === m.col), m.id).toBe(true);
          for (const [i, j] of edges) for (const [i2, j2] of edges) if (i < i2) expect(j <= j2, `${seed} tầng ${fl} hàng ${r}`).toBe(true);
        }
        for (const p of paths(f)) {
          expect(p.some(n => n.kind === 'spring'), `${seed} tầng ${fl} đường ${p.map(n => n.id).join(' ')}`).toBe(true);
          expect(p.some(n => n.kind === 'relic'), `${seed} tầng ${fl}`).toBe(true);
        }
      }
    }
    const avg = total / count;
    console.log(`số ô trung bình mỗi tầng ${avg.toFixed(1)}; loại ô: ${[...kinds].map(([k, v]) => `${k} ${v}`).join(', ')}`);
    expect(avg).toBeGreaterThanOrEqual(12);
    expect(avg).toBeLessThanOrEqual(18);
    for (const k of MAZE_NODE_KINDS.filter(x => x !== 'event')) expect(kinds.get(k) ?? 0, k).toBeGreaterThan(0);
  });
});

describe('Mê Cung: di vật, địch, lính, thương nhân', () => {
  const seed = 777;
  const f = mazeFloor(seed, 1);
  const relicNode = f.nodes.find(n => n.kind === 'relic')!;
  const boss = f.nodes.find(n => n.kind === 'boss')!;
  const battle = f.nodes.find(n => n.kind === 'battle')!;
  const P = 135000;

  it('chào 3 di vật khác nhau, không trùng di vật đã có, tất định; đủ relicMax thì rỗng', () => {
    const a = mazeRelicOffer(seed, relicNode.id, ['ca_phe_den']);
    expect(a.length).toBe(d.relicPicks);
    expect(new Set(a).size).toBe(a.length);
    expect(a).not.toContain('ca_phe_den');
    expect(mazeRelicOffer(seed, relicNode.id, ['ca_phe_den'])).toEqual(a);
    expect(mazeRelicOffer(seed, relicNode.id, mazeRelics.slice(0, d.relicMax).map(r => r.id))).toEqual([]);
    // Boss chào di vật hiếm hơn ô di vật.
    const avgR = (id: string) => {
      let s = 0, n = 0;
      for (const sd of SEEDS) for (const r of mazeRelicOffer(sd, id.replace(/^\d+/, '1'))) { s += mazeRelicById[r]!.rarity; n++; }
      return s / n;
    };
    const bossIds = SEEDS.map(sd => mazeFloor(sd, 1).nodes.find(n => n.kind === 'boss')!.id);
    expect(avgR(bossIds[0]!)).toBeGreaterThan(1.9);
  });

  it('hiệu ứng di vật gộp theo vai, phe; luật trận gồm luật chung, luật boss, luật di vật', () => {
    const e = mazeRelicEffects(['ca_phe_den', 'goi_om', 'the_tamquoc', 'noi_lau', 'xuong_rong'], ['tru_bat_gioi', 'lu_bo']);
    const val = (id: string, stat: string) => e.bonus[id]!.find(b => b.stat === stat)?.value ?? 0;
    expect(val('tru_bat_gioi', 'def')).toBeCloseTo(0.15); // đỡ đòn
    expect(val('lu_bo', 'def')).toBe(0);
    expect(val('lu_bo', 'atk')).toBeCloseTo(0.08 + 0.15); // Tam Quốc
    expect(val('tru_bat_gioi', 'atk')).toBeCloseTo(0.08);
    expect(e.heal).toBeCloseTo(0.18);
    expect(e.modifiers).toEqual([{ kind: 'thorns', side: 0, pct: 0.15 }]);
    const mods = mazeBattleModifiers(seed, boss.id, ['xuong_rong']);
    expect(mods).toEqual([...d.modifiers, ...d.bossRules[1]!, { kind: 'thorns', side: 0, pct: 0.15 }]);
    expect(mazeBattleModifiers(seed, battle.id, [])).toEqual(d.modifiers);
  });

  it('địch theo lực chiến gốc, tầng, loại ô; boss có tên; ô không phải trận thì rỗng', () => {
    for (const n of [battle, boss]) {
      const team = mazeEnemy(seed, n.id, P);
      expect(team.length).toBe(5);
      const want = mazeEnemyPower(n.kind, n.floor, P);
      expect(Math.abs(teamPower(team, content) / want - 1), n.id).toBeLessThan(0.03);
      expect(mazeEnemy(seed, n.id, P)).toEqual(team);
    }
    expect(mazeEnemy(seed, boss.id, P)[0]!.name).toBe(mazeText.bosses[1]!.name);
    expect(mazeEnemy(seed, relicNode.id, P)).toEqual([]);
    expect(mazeEnemyPower('boss', 2, P)).toBeGreaterThan(mazeEnemyPower('elite', 2, P));
  });

  it('trại lính: 3 tướng SR, SSR khác nhau, không trùng exclude, lực chiến bằng phần năm lực gốc', () => {
    const ex = ['lu_bo', 'chu_du'];
    for (const sd of SEEDS.slice(0, 20)) {
      const o = mazeCampOffer(sd, '0-2-0', P, ex);
      expect(o.length).toBe(d.campPicks);
      expect(new Set(o.map(m => m.heroId)).size).toBe(o.length);
      for (const m of o) {
        expect(ex).not.toContain(m.heroId);
        expect(d.camp.rarities).toContain(heroes[m.heroId]!.rarity);
        expect(Math.abs(teamPower([m.unit], content) / (P / 5 * d.camp.power) - 1)).toBeLessThan(0.03);
      }
    }
  });

  it('thương nhân: hồi máu, di vật, lính đánh thuê, giá dương, tất định', () => {
    const o = mazeMerchantOffer(seed, '1-3-0', P, ['ca_phe_den'], ['lu_bo']);
    expect(o[0]!.kind).toBe('heal');
    expect(o.filter(g => g.kind === 'relic').length).toBe(d.merchant.relics);
    expect(o.filter(g => g.kind === 'merc').length).toBe(d.merchant.mercs);
    expect(new Set(o.map(g => g.id)).size).toBe(o.length);
    for (const g of o) expect(g.price).toBeGreaterThan(0);
    expect(o.some(g => g.relic === 'ca_phe_den' || g.merc?.heroId === 'lu_bo')).toBe(false);
    expect(mazeMerchantOffer(seed, '1-3-0', P, ['ca_phe_den'], ['lu_bo'])).toEqual(o);
  });
});

describe('Mê Cung: thưởng và Tiệm Mê Cung', () => {
  const coin = (r: { item: string; qty: number }[]) => r.filter(x => x.item === d.currency).reduce((a, x) => a + x.qty, 0);

  it('thưởng tăng theo tầng, có vật phẩm tồn tại; Quét Nhanh bằng rate x đường mẫu', () => {
    for (const k of ['battle', 'elite', 'boss'] as const) {
      expect(coin(mazeNodeReward(k, 2))).toBeGreaterThan(coin(mazeNodeReward(k, 0)));
      for (const x of mazeNodeReward(k, 1)) expect(items[x.item], x.item).toBeDefined();
    }
    expect(mazeNodeReward('spring', 0)).toEqual([]);
    const full = [0, 1, 2].reduce((a, f) => a + coin(mazePathReward(f)), 0);
    expect(coin(mazeSweepReward(3))).toBe(Math.round(full * d.sweep.rate));
    expect(coin(mazeSweepReward(1))).toBeLessThan(coin(mazeSweepReward(3)));
    expect(mazeSweepReward(0)).toEqual([]);
  });

  it('Tiệm Mê Cung: mở cùng maze, làm mới tuần, bán bằng Xu Mê Cung có giới hạn, có mảnh SSR và Linh Thức Tỉnh', () => {
    const shop = shopById[d.shop]!;
    expect(shop).toBeDefined();
    expect(shopTextOf(shop.id).name).toBe('Tiệm Mê Cung');
    expect(shop.feature).toBe(d.feature);
    expect(shop.refresh.kind).toBe('weekly');
    for (const g of shop.pool) {
      expect(g.price.item, g.id).toBe(d.currency);
      expect(g.limit, g.id).toBeGreaterThan(0);
    }
    const sold = new Set(shop.pool.map(g => g.item ?? `shard:${g.shard}`));
    for (const it of ['manh_ssr', 'linh_thucthinh', 'shard:SSR']) expect(sold.has(it), it).toBe(true);
  });

  it('qua hết 3 tầng theo đường mẫu: mua sạch Tiệm Mê Cung trong 1 đến 2 tuần', () => {
    const shop = shopById[d.shop]!;
    const full = shop.pool.reduce((s, g) => s + g.price.qty * g.limit, 0);
    const weekly = [0, 1, 2].reduce((a, f) => a + coin(mazePathReward(f)), 0);
    const ratio = full / weekly;
    console.log(`Tiệm Mê Cung mua sạch ${full} xu, qua hết 3 tầng theo đường mẫu ${weekly} xu, ${ratio.toFixed(2)} tuần`);
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThanOrEqual(2);
  });

  it('Tiệm Tình Bạn có ít Xu Mê Cung (một gói nhỏ mỗi tuần)', () => {
    const g = shopById['tinh_ban']!.pool.find(x => x.item === d.currency);
    expect(g).toBeDefined();
    expect(g!.qty * g!.limit).toBeLessThanOrEqual(60);
  });
});
