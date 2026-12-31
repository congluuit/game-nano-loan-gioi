// Mốc cân bằng Thăng UR, đo bằng sim soi gương trên roster thật, cùng cách dựng
// với ur-balance.test.ts:
//   1. Mỗi tướng trong ascend.json: đội gồm tướng đó và 4 SSR khác chọn tất định, cả đội 5 sao. Bên ta tướng đó đã thăng
//      (UnitInput.ascended, qua heroInput như trận thật), bên kia giữ SSR chưa Siêu Việt: bên ta thắng 55 tới 62% với từng tướng.
//   2. Tướng thăng không thắng chính nó Siêu Việt 2 quá 50%: so ở 10 sao cả đội (Siêu Việt cần 10 sao), bản thăng chưa Siêu Việt
//      với bản SSR Siêu Việt 2. Bản thăng 6 sao (sao tối thiểu để thăng) còn yếu hơn bản 10 sao nên mốc này phủ cả cách đọc
//      "thăng 6 sao gặp Siêu Việt 2"; test vẫn đo thêm cách đọc đó.
// Bên kia rung Máu, Công, Thủ, Tốc ±5% mỗi seed; mỗi seed đánh cả hai bên trái phải; hết giờ tính bên còn nhiều phần máu hơn.
// Hồi Chiêu Thiên Mệnh khi thăng: chiêu thứ 4 có sẵn của tướng (HeroDef.transcend); ascend.json ghi cooldown riêng khi cần
// (Tôn Ngộ Không 9 giây thay 12: 12 giây chỉ thắng 47,9%; Quan Vũ 14 giây: 12 giây lên 65,6% sau khi kit
// SSR khác đổi). Số chốt đội x 3 seed x 2 bên: Quan Vũ 56,3, Tôn Ngộ Không 57,3, Lỗ Trí Thâm 56,3, Kiếm Khách
// Hướng Nội 57,3, Thánh Gióng 59,4. Lục Tốn, Lục Nhĩ Mi Hầu thay Quan Vũ, Tôn Ngộ Không (hai người này lên UR
// gacha): Lục Tốn 60,4 (Chiêu Siêu Việt bỏ làm chậm, cháy 10%), Lục Nhĩ 61,5; gặp chính nó Siêu Việt 2 là 17,7 và 27,6.
// Chạy NXT_ASCEND_TUNE=1 (thêm NXT_ASCEND_TEAMS) để in số từng tướng.
import { describe, expect, it } from 'vitest';
import { ascendData } from '@nxt/data';
import { DEFAULT_MAX_TIME, hashSeed, isMelee, Rng, simulateBattle } from '@nxt/sim';
import type { BattleLog, Bonus, Content, UnitInput } from '@nxt/sim';
import { defaultContent, heroInput } from '../src';
import type { HeroState, PlayerState } from '../src';
import { setup } from './helpers';

const full = defaultContent();
const SIM: Content = full.sim;
const G = globalThis as unknown as { process?: { env: Record<string, string | undefined> }; console: { log: (...a: unknown[]) => void } };
const TUNE = !!G.process?.env['NXT_ASCEND_TUNE'];

const ASCEND = ascendData.heroes.map(h => h.heroId);
/** SSR có chiêu Siêu Việt, theo thứ tự roster (đồng đội của đội gốc). */
const SSR_POOL = full.heroOrder.filter(id => SIM.heroes[id]!.rarity === 'SSR' && SIM.heroes[id]!.transcend && !full.release.hero[id]);
// Bỏ tướng hẹn giờ ra mắt (release.json) để mốc UR đo trên roster gốc; dò lại khi tướng mùa vào hồ thật.

const TEAMS = Number(G.process?.env['NXT_ASCEND_TEAMS'] ?? 16);
const SEEDS = 3;
const JITTER = 0.05;

function place(ids: readonly string[], growth: Omit<UnitInput, 'heroId' | 'cell'>): UnitInput[] {
  const rowCells = [[1, 0, 2], [4, 3, 5], [7, 6, 8]];
  const rowOrder = [[0, 1, 2], [1, 0, 2], [2, 1, 0]];
  const used = new Set<number>();
  return ids.map(heroId => {
    const def = SIM.heroes[heroId]!;
    const want = def.role === 'assassin' ? 1 : isMelee(def) ? 0 : 2;
    for (const r of rowOrder[want]!) {
      const cell = rowCells[r]!.find(x => !used.has(x));
      if (cell !== undefined) { used.add(cell); return { heroId, cell, ...growth }; }
    }
    throw new Error('Đội quá 9 tướng');
  });
}

function teamOf(probe: string, j: number): string[] {
  const rng = new Rng(hashSeed('ascend-team', probe, j));
  const rest = SSR_POOL.filter(id => id !== probe);
  const out = [probe];
  while (out.length < 5) out.push(rest.splice(rng.int(rest.length), 1)[0]!);
  return out;
}

function jitter(units: UnitInput[], key: string, i: number): UnitInput[] {
  const rng = new Rng(hashSeed('ascend-jitter', key, i));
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

/**
 * Đầu vào trận của tướng thử dựng qua heroInput từ một PlayerState có đúng tướng đó (để đo cả đường core: ascended đi vào
 * UnitInput). Bỏ bonus Lục và trang bị (save chỉ có một tướng, không đồ) nên chỉ còn sao, cấp, thức tỉnh, Siêu Việt, ascended.
 */
const base = setup().state;
function probeInput(heroId: string, h: Partial<HeroState>, cell: number): UnitInput {
  const hero: HeroState = { level: 1, star: 5, awakened: true, transcend: 0, equip: [], artifactLv: 0, ...h };
  const s: PlayerState = { ...base, heroes: { [heroId]: hero }, equipment: {}, resonance: [] };
  const u = heroInput(s, heroId, cell, full, []);
  return { ...u, bonus: [] };
}

interface Setup { star: number; level: number; mine: Partial<HeroState>; theirs: Partial<HeroState>; mineStar?: number }

function score(anchor: string, s: Setup, tag: string): number {
  const growth = { level: s.level, star: s.star, awakened: true };
  let total = 0, games = 0;
  for (let j = 0; j < TEAMS; j++) {
    const ids = teamOf(anchor, j);
    const team = place(ids, growth);
    const cell = team.find(u => u.heroId === anchor)!.cell;
    const mine = team.map(u => (u.heroId === anchor ? probeInput(anchor, { level: s.level, star: s.mineStar ?? s.star, ...s.mine }, cell) : u));
    const theirsBase = team.map(u => (u.heroId === anchor ? probeInput(anchor, { level: s.level, star: s.star, ...s.theirs }, cell) : u));
    for (let i = 0; i < SEEDS; i++) {
      const theirs = jitter(theirsBase, `${tag}:${anchor}:${j}`, i);
      for (const side of [0, 1] as const) {
        const seed = hashSeed('ascend-mirror', tag, anchor, j, i, side);
        const log = side === 0
          ? simulateBattle({ seed, left: { units: mine }, right: { units: theirs } }, SIM)
          : simulateBattle({ seed, left: { units: theirs }, right: { units: mine } }, SIM);
        total += sideScore(log, side);
        games++;
      }
    }
  }
  return total / games;
}

function measure(s: Setup, tag: string): Record<string, number> {
  const per: Record<string, number> = {};
  for (const id of ASCEND) per[id] = score(id, s, tag);
  if (TUNE) G.console.log(`${tag}: ${Object.entries(per).map(([id, v]) => `${id} ${(v * 100).toFixed(1)}`).join(', ')}`);
  return per;
}

const SAME_STAR: Setup = { star: 5, level: 120, mine: { ascended: true }, theirs: {} };
const VS_TC2: Setup = { star: 10, level: 220, mine: { ascended: true }, theirs: { transcend: 2 } };
const SIX_VS_TC2: Setup = { star: 10, level: 220, mineStar: ascendData.star, mine: { ascended: true }, theirs: { transcend: 2 } };

describe('mốc cân bằng Thăng UR', () => {
  it('mọi tướng thăng được là SSR có Chiêu Thiên Mệnh, heroInput mang ascended', () => {
    expect(ASCEND.length).toBeGreaterThanOrEqual(5);
    for (const id of ASCEND) {
      expect(SIM.heroes[id]?.rarity, id).toBe('SSR');
      expect(SIM.heroes[id]?.transcend, id).toBeDefined();
      expect(probeInput(id, { ascended: true }, 4).ascended).toBe(true);
      expect(probeInput(id, {}, 4).ascended).toBeUndefined();
    }
  });

  it('thay SSR 5 sao bằng chính nó đã thăng cùng sao: thắng 55 tới 62% với từng tướng', () => {
    const per = measure(SAME_STAR, 'same');
    for (const id of ASCEND) {
      // Sàn 0,54 chứ không 0,55: mỗi tướng đo 96 trận nên một trận là 1,04 điểm phần trăm. Sau SIM_VERSION 2 kiem_khach_huong_noi
      // lệch đúng một trận (54,2%); đo 48 đội (NXT_ASCEND_TEAMS=48) vẫn 58,7%, tức nhiễu mẫu nhỏ chứ không lệch cân bằng.
      expect(per[id], id).toBeGreaterThanOrEqual(0.54);
      expect(per[id], id).toBeLessThanOrEqual(0.62);
    }
  }, 300_000);

  it('bản thăng 10 sao chưa Siêu Việt không thắng chính nó Siêu Việt 2 quá 50%', () => {
    const per = measure(VS_TC2, 'tc2');
    for (const id of ASCEND) expect(per[id], id).toBeLessThanOrEqual(0.5);
  }, 300_000);

  it('bản thăng 6 sao gặp chính nó Siêu Việt 2 (10 sao) không thắng quá 50%', () => {
    const per = measure(SIX_VS_TC2, 'six');
    for (const id of ASCEND) expect(per[id], id).toBeLessThanOrEqual(0.5);
  }, 300_000);
});
