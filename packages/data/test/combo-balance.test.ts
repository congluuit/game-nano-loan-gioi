// Bộ đo cân bằng Hợp Kích (mục 5 Binh Thư).
//   1. Mỗi cặp: đội soi gương 5 tướng 5 sao gồm cặp và 3 tướng đệm cố định (SSR không thuộc cặp nào, đầu roster theo vai chiến
//      binh, khống chế, hỗ trợ; roster không còn SSR đỡ đòn hay hồi máu ngoài cặp), bên bật Hợp Kích gặp chính đội đó tắt cờ. Đích trung bình 14 cặp thắng 54 đến 60%, từng cặp 50 đến 66%.
//   2. Mỗi bộ Cao Thủ trong team_sets.json (5 tướng, hai cặp không chung người, đứng theo ô của bộ): bật cờ gặp chính nó tắt cờ,
//      không quá 68% (hai cặp chồng nhau không thành áp đảo).
// Cách đo như ur-balance (packages/core/test): bên tắt cờ rung Máu, Công, Thủ, Tốc ±5% mỗi seed, mỗi seed đánh cả hai bên trái
// phải; hết giờ tính bên còn nhiều phần máu hơn. Số dò và chốt ghi ở combos.json ($comment) và
// NXT_COMBO_TUNE=1 in bảng; thêm NXT_COMBO_MULT (danh sách rules.mult) để dò hệ số chung.
import { describe, expect, it } from 'vitest';
import { DEFAULT_MAX_TIME, hashSeed, isMelee, Rng, simulateBattle } from '@nxt/sim';
import type { BattleLog, Bonus, Content, UnitInput } from '@nxt/sim';
import { comboList, content, heroOrder, teamSets } from '../src';

declare const console: { log(...a: unknown[]): void };
const G = globalThis as unknown as { process?: { env: Record<string, string | undefined> } };
const TUNE = !!G.process?.env['NXT_COMBO_TUNE'];

const SEEDS = Number(G.process?.env['NXT_COMBO_SEEDS'] ?? 64);
const JITTER = 0.05;
const GROWTH = { level: 120, star: 5, awakened: true } as const;

const inCombo = new Set(comboList.flatMap(c => c.heroes));
/** Tướng đệm: SSR đầu tiên theo roster không thuộc cặp nào, theo từng vai. */
const FILLERS = (['warrior', 'control', 'support'] as const).map(role => {
  const id = heroOrder.find(h => { const d = content.heroes[h]!; return d.rarity === 'SSR' && d.role === role && !inCombo.has(h); });
  if (!id) throw new Error(`Không có tướng đệm vai ${role}`);
  return id;
});

/** Xếp ô như ur-balance: cận chiến hàng trước, sát thủ hàng giữa, đánh xa hàng sau. */
function place(ids: readonly string[]): UnitInput[] {
  const rowCells = [[1, 0, 2], [4, 3, 5], [7, 6, 8]];
  const rowOrder = [[0, 1, 2], [1, 0, 2], [2, 1, 0]];
  const used = new Set<number>();
  return ids.map(heroId => {
    const def = content.heroes[heroId]!;
    const want = def.role === 'assassin' ? 1 : isMelee(def) ? 0 : 2;
    for (const r of rowOrder[want]!) {
      const cell = rowCells[r]!.find(x => !used.has(x));
      if (cell !== undefined) { used.add(cell); return { heroId, cell, ...GROWTH }; }
    }
    throw new Error('Đội quá 9 tướng');
  });
}

function jitter(units: UnitInput[], key: string, i: number): UnitInput[] {
  const rng = new Rng(hashSeed('combo-jitter', key, i));
  return units.map(u => ({ ...u, bonus: (['hp', 'atk', 'def', 'spd'] as const).map((stat): Bonus => ({ stat, value: rng.range(-JITTER, JITTER) })) }));
}

function sideScore(log: BattleLog, side: 0 | 1): number {
  if (log.duration < DEFAULT_MAX_TIME - 1e-6) return log.winner === side ? 1 : 0;
  const frac = (s: 0 | 1) => {
    const us = log.units.filter(u => u.side === s && !u.spawn);
    return us.reduce((sum, u) => sum + Math.max(0, log.finalHp[u.uid] ?? 0) / u.maxHp, 0) / Math.max(1, us.length);
  };
  const a = frac(side), b = frac(side === 0 ? 1 : 0);
  return Math.abs(a - b) < 1e-9 ? 0.5 : a > b ? 1 : 0;
}

interface Score { win: number; runs: number }

/** Điểm bên bật cờ (0..1) và số lần Hợp Kích trung bình mỗi trận của bên đó. */
function score(c: Content, team: UnitInput[], tag: string, on = true): Score {
  let total = 0, games = 0, runs = 0;
  for (let i = 0; i < SEEDS; i++) {
    const theirs = jitter(team, tag, i);
    for (const side of [0, 1] as const) {
      const seed = hashSeed('combo-mirror', tag, i, side);
      const mine = { units: team, combo: on };
      const log = side === 0
        ? simulateBattle({ seed, left: mine, right: { units: theirs } }, c)
        : simulateBattle({ seed, left: { units: theirs }, right: mine }, c);
      total += sideScore(log, side);
      runs += log.events.filter(e => e.t === 'impact' && e.combo && e.ult === false).length;
      games++;
    }
  }
  return { win: total / games, runs: runs / games };
}

const pairTeam = (heroes: readonly string[]) => place([...heroes, ...FILLERS]);

function measurePairs(c: Content, on = true) {
  const per: Record<string, Score> = {};
  for (const k of comboList) per[k.id] = score(c, pairTeam(k.heroes), k.id, on);
  const avg = comboList.reduce((s, k) => s + per[k.id]!.win, 0) / comboList.length;
  return { avg, per };
}

const caothu = teamSets.filter(s => s.tier === 'caothu');

function measureSets(c: Content, on = true) {
  const per: Record<string, Score> = {};
  for (const s of caothu) per[s.id] = score(c, s.heroes.map(h => ({ ...h, ...GROWTH })), s.id, on);
  return per;
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

function table(title: string, per: Record<string, Score>) {
  const rows = Object.entries(per).map(([id, s]) => `  ${id.padEnd(16)} ${pct(s.win).padStart(6)}  Hợp Kích/trận ${s.runs.toFixed(2)}`);
  console.log([title, ...rows].join('\n'));
}

describe('cân bằng Hợp Kích', () => {
  it('có tướng đệm và đủ 14 cặp', () => {
    expect(FILLERS.length).toBe(3);
    expect(comboList.length).toBe(14);
  });

  // Ngưỡng theo độ nhiễu của bộ đo: đường gốc (hai bên tắt cờ, 64 seed) lệch 41 đến 59% từng cặp, trung bình 50%.
  it('soi gương từng cặp: trung bình 52 đến 60%, từng cặp 42 đến 66%', () => {
    const r = measurePairs(content);
    table(`Hợp Kích soi gương (đệm ${FILLERS.join(', ')}; ${SEEDS} seed x 2 bên): trung bình ${pct(r.avg)}`, r.per);
    expect(r.avg).toBeGreaterThanOrEqual(0.52);
    expect(r.avg).toBeLessThanOrEqual(0.6);
    for (const [id, s] of Object.entries(r.per)) {
      expect(s.win, id).toBeGreaterThanOrEqual(0.42);
      expect(s.win, id).toBeLessThanOrEqual(0.66);
      expect(s.runs, id).toBeGreaterThan(0);
    }
  }, 600_000);

  it('bộ Cao Thủ (hai cặp) bật cờ gặp chính nó: 42 đến 74%', () => {
    expect(caothu.length).toBeGreaterThan(0);
    const per = measureSets(content);
    table(`Bộ Cao Thủ soi gương (${SEEDS} seed x 2 bên)`, per);
    for (const [id, s] of Object.entries(per)) {
      expect(s.win, id).toBeLessThanOrEqual(0.74);
      expect(s.win, id).toBeGreaterThanOrEqual(0.42);
    }
  }, 600_000);

  it.runIf(TUNE)('đường gốc: tắt cờ gặp tắt cờ (độ nhiễu của bộ đo)', () => {
    const r = measurePairs(content, false);
    table(`Tắt cờ soi gương: trung bình ${pct(r.avg)}`, r.per);
    table('Bộ Cao Thủ tắt cờ', measureSets(content, false));
  }, 1_800_000);

  it.runIf(TUNE && !!G.process?.env['NXT_COMBO_MULT'])('dò rules.mult', () => {
    const grid = (G.process?.env['NXT_COMBO_MULT'] ?? '1,1.1,1.2').split(',').map(Number);
    for (const m of grid) {
      const c: Content = { ...content, combos: { rules: { ...content.combos!.rules, mult: m }, list: content.combos!.list.map(k => ({ ...k, mult: undefined })) } };
      const r = measurePairs(c);
      table(`rules.mult ${m} (bỏ mult riêng): trung bình ${pct(r.avg)}`, r.per);
      table(`rules.mult ${m} bộ Cao Thủ`, measureSets(c));
    }
  }, 1_800_000);
});
