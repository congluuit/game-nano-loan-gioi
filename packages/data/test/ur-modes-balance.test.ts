// Đấu trường bot và Săn Boss với đội có UR.
// Đội mẫu ngày 30 (DAY_SAMPLES, DEFAULT_LINEUP: SSR 7 sao, SR 6 sao, cấp 100) thay 1 đến 2 tướng bằng UR cùng sao 7, thức tỉnh,
// đứng đúng ô của tướng bị thay; mỗi mẫu UR có một mẫu đối chứng thay cùng ô bằng SSR cùng vai cùng sao (hoặc giữ đội gốc khi tướng
// bị thay đã cùng vai). Đội người chơi bật Hợp Kích như trận thật (battleInputFor), nên đội gốc có Đông Phong Xích Bích, đội Lạc Long
// Quân, Âu Cơ có Bọc Trăm Trứng.
// Vì sao so với đối chứng chứ không so ngưỡng tuyệt đối: lực chiến UR bằng SSR cùng sao (rarityMult 1,00) nên bot Đấu trường và máu
// boss không đổi theo UR, nhưng bot sinh theo lực chiến nên đổi bất kỳ tướng nào cũng dời đường thắng. Đo: thay Lữ Bố 7 sao
// bằng bất kỳ ai (Đát Kỷ UR, Tư Mã Ý, Bạch Cốt Tinh, Thạch Sanh SSR, cùng 7 sao) đều thắng ô khó 94 đến 97% và lên Thiên Thư, tức là
// phần của Lữ Bố trong lực chiến cao hơn sức đánh thật ở luật Đấu trường, không phải lỗi của UR (ghi ở báo cáo). Đội gốc ngày
// 30 ở điểm khởi đầu đã thắng ô khó khoảng 69% (arena.test gộp ngày 3 tới 30 nên vẫn quanh 40%).
// Trần phải giữ:
//   - Đấu trường: ô khó ở điểm khởi đầu không hơn mức cao hơn của đội gốc và đối chứng quá 12 điểm; một mùa luôn ô vừa không cao hơn
//     quá một hạng. So với cả đội gốc vì UR mạnh hơn SSR cùng vai là đúng thiết kế (Đát Kỷ thay Gia Cát Lượng thắng ô khó 48% so với
//     Tư Mã Ý 31%, vẫn dưới đội gốc 71%): trần là "không vượt đội cùng lực chiến không có UR", không phải "bằng SSR cùng vai".
//   - Săn Boss: lượt đầu trung bình không hơn đối chứng quá 5 điểm và không quá 40% máu tối đa, từng boss không quá 50%, gục không
//     quá 25% số ngày (đích đúng đường cong 15 đến 35%, gục gần như không).
// NXT_UR_MODES_TUNE=1 in bảng.
import { describe, expect, it } from 'vitest';
import { hashSeed, simulateBattle } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { arenaData, arenaOpponents, arenaRankIndex, bossBattle, bossData, bossMaxHpAt, content, DEFAULT_LINEUP } from '../src';
import { offerOf, rankPoints, sampleOf, sampleStage, seasonWalk } from '../scripts/arena-lib';
import type { TierStats } from '../scripts/arena-lib';
import { FIGHTS_PER_DAY, refStage, samplePower } from '../scripts/boss-lib';
import { sampleTeam } from '../scripts/campaign-lib';
import type { DaySample } from '../scripts/campaign-lib';

declare const console: { log(...a: unknown[]): void };
const G = globalThis as unknown as { process?: { env: Record<string, string | undefined> } };
const TUNE = !!G.process?.env['NXT_UR_MODES_TUNE'];

const DAY30 = sampleOf(30);
const STAR = DAY30.star.SSR!;

/** Mẫu ngày 30 thay tướng theo swap (id cũ -> id mới), tướng mới cùng sao SSR của mẫu, thức tỉnh. */
function swapped(name: string, swap: Record<string, string>): { name: string; s: DaySample } {
  if (Object.keys(swap).length === 0) return { name, s: DAY30 };
  const lineup = DEFAULT_LINEUP.map(u => (swap[u.heroId]
    ? { heroId: swap[u.heroId]!, cell: u.cell, star: STAR, awakened: true }
    : { heroId: u.heroId, cell: u.cell }));
  return { name, s: { ...DAY30, lineup, note: `ngày 30 ${name}` } };
}

const BASE = swapped('gốc', {});
interface Case { ur: { name: string; s: DaySample }; ctl: { name: string; s: DaySample } }
const CASES: Case[] = [
  { ur: swapped('Tào Tháo thay Chu Du', { chu_du: 'tao_thao' }), ctl: swapped('Lục Tốn thay Chu Du', { chu_du: 'luc_ton' }) },
  { ur: swapped('Đát Kỷ thay Lữ Bố', { lu_bo: 'dat_ky' }), ctl: swapped('Tư Mã Ý thay Lữ Bố', { lu_bo: 'tu_ma_y' }) },
  { ur: swapped('Đát Kỷ thay Gia Cát Lượng', { gia_cat_luong: 'dat_ky' }), ctl: swapped('Tư Mã Ý thay Gia Cát Lượng', { gia_cat_luong: 'tu_ma_y' }) },
  { ur: swapped('Quan Vũ thay Lữ Bố', { lu_bo: 'quan_vu' }), ctl: swapped('Trương Liêu thay Lữ Bố', { lu_bo: 'truong_lieu' }) },
  { ur: swapped('Lạc Long Quân, Âu Cơ (Hợp Kích)', { lu_bo: 'lac_long_quan', gia_cat_luong: 'au_co' }), ctl: BASE },
  { ur: swapped('Ngộ Không, Lâm Xung', { chu_du: 'ton_ngo_khong', gia_cat_luong: 'lam_xung' }), ctl: swapped('Lục Nhĩ Mi Hầu, Đới Tông', { chu_du: 'luc_nhi_mi_hau', gia_cat_luong: 'doi_tong' }) }
];

const SEEDS = 16;
const START_SEEDS = Number(G.process?.env['NXT_UR_MODES_SEEDS'] ?? 48);

/** Một trận Đấu trường như BattleScreen: đội người chơi bật Hợp Kích, bot tắt. 1 thắng, 0 thua. */
function arenaWin(team: UnitInput[], s: DaySample, slot: number, points: number, i: number): number {
  const d = arenaData;
  const opp = arenaOpponents(offerOf(s, i, points), d)[slot]!;
  const log = simulateBattle({
    seed: hashSeed('ur-arena', slot, points, i), mode: 'arena', maxTime: d.maxTime,
    ...(d.modifiers.length ? { modifiers: d.modifiers } : {}), left: { units: team, combo: true }, right: { units: opp.team }
  }, content);
  return log.winner === 0 ? 1 : 0;
}

function tier(s: DaySample, slot: number, points: number, seeds: number): TierStats {
  const team = sampleTeam(s);
  let w = 0;
  for (let i = 0; i < seeds; i++) w += arenaWin(team, s, slot, points, i);
  return { win: w / seeds, timeout: 0, loseTimeout: 0, time: 0, alive: 0, foe: 0, ratio: 1 };
}

interface ArenaRes { start: number[]; points: number; rank: number; rankId: string }
const arenaCache = new Map<DaySample, ArenaRes>();
function arenaMeasure(s: DaySample): ArenaRes {
  const hit = arenaCache.get(s);
  if (hit) return hit;
  const start = [0, 1, 2].map(slot => tier(s, slot, arenaData.startPoints, START_SEEDS).win);
  const grid = arenaData.ranks.map((_, r) => arenaData.tiers.map((_, slot) => tier(s, slot, rankPoints(r), SEEDS)));
  const w = seasonWalk(grid, 'vua', sampleStage(s));
  const r = { start, points: w.points, rank: arenaRankIndex(w.points, arenaData), rankId: w.rank };
  arenaCache.set(s, r);
  return r;
}

interface BossRes { first: number; total: number; kill: number; per: Record<string, number> }
const bossCache = new Map<DaySample, BossRes>();

/** Một ngày hai lượt mỗi boss như bossDay của boss-lib, đội người chơi bật Hợp Kích. */
function bossMeasure(s: DaySample, seeds = 4): BossRes {
  const hit = bossCache.get(s);
  if (hit) return hit;
  const team = sampleTeam(s);
  const stage = refStage(s.chapter);
  const maxHp = bossMaxHpAt(samplePower(team), stage, bossData);
  let first = 0, total = 0, kills = 0, n = 0;
  const per: Record<string, number> = {};
  for (const id of bossData.rotation) {
    let bf = 0;
    for (let i = 0; i < seeds; i++) {
      let damage = 0;
      for (let k = 0; k < FIGHTS_PER_DAY && damage < maxHp; k++) {
        const bd = bossBattle(id, stage, maxHp, maxHp - damage, bossData)!;
        const log = simulateBattle({
          seed: hashSeed('ur-boss', id, i, k), mode: 'boss', maxTime: bd.maxTime, modifiers: bd.modifiers,
          left: { units: team, combo: true }, right: { units: [bd.unit] }
        }, content);
        const dealt = Math.min(bd.hp, log.score?.bossDamage ?? 0);
        if (k === 0) { first += dealt / maxHp; bf += dealt / maxHp; }
        damage += dealt;
      }
      total += Math.min(1, damage / maxHp);
      if (damage >= maxHp) kills++;
      n++;
    }
    per[id] = bf / seeds;
  }
  const r = { first: first / n, total: total / n, kill: kills / n, per };
  bossCache.set(s, r);
  return r;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

describe('đội ngày 30 có UR: Đấu trường bot và Săn Boss không phá trần (5.8)', () => {
  it('mẫu UR có 1 đến 2 UR cùng sao SSR; lực chiến UR bằng SSR cùng sao', () => {
    for (const c of CASES) {
      const urs = sampleTeam(c.ur.s).filter(u => content.heroes[u.heroId]!.rarity === 'UR');
      expect(urs.length, c.ur.name).toBeGreaterThanOrEqual(1);
      expect(urs.length, c.ur.name).toBeLessThanOrEqual(2);
      for (const u of urs) expect(u.star, c.ur.name).toBe(STAR);
    }
    expect(content.progression.rarityMult.UR).toBe(content.progression.rarityMult.SSR);
  });

  it('Đấu trường: ô khó không hơn đội gốc hay đối chứng quá 12 điểm, mùa ô vừa không cao hơn quá một hạng', () => {
    const lines: string[] = [];
    const row = (name: string, r: ArenaRes) => `${name}: ô ${r.start.map(pct).join('/')}, mùa ô vừa ${r.points} (${r.rankId})`;
    const res = CASES.map(c => ({ c, u: arenaMeasure(c.ur.s), k: arenaMeasure(c.ctl.s) }));
    for (const { c, u, k } of res) lines.push(`  ${row(c.ur.name, u)} | đối chứng ${row(c.ctl.name, k)}`);
    if (TUNE) console.log(['Đấu trường ngày 30, điểm khởi đầu:', ...lines].join('\n'));
    const base = arenaMeasure(BASE.s);
    for (const { c, u, k } of res) {
      expect(u.start[2]! - Math.max(k.start[2]!, base.start[2]!), c.ur.name).toBeLessThanOrEqual(0.12);
      expect(u.rank - Math.max(k.rank, base.rank), c.ur.name).toBeLessThanOrEqual(1);
    }
  }, 600_000);

  it('Săn Boss: lượt đầu không hơn đối chứng quá 5 điểm, không quá 40%, từng boss không quá 50%, gục không quá 25% số ngày', () => {
    const lines: string[] = [];
    const res = CASES.map(c => ({ c, u: bossMeasure(c.ur.s), k: bossMeasure(c.ctl.s) }));
    for (const { c, u, k } of res) {
      lines.push(`  ${c.ur.name}: lượt đầu ${pct(u.first)}, hai lượt ${pct(u.total)}, gục ${pct(u.kill)} | ${c.ctl.name}: ${pct(k.first)}, ${pct(k.total)}, ${pct(k.kill)}`);
    }
    if (TUNE) console.log(['Săn Boss ngày 30 (ải gốc chương 10, 7 boss x 4 ngày):', ...lines].join('\n'));
    for (const { c, u, k } of res) {
      expect(u.first - k.first, c.ur.name).toBeLessThanOrEqual(0.05);
      expect(u.first, c.ur.name).toBeLessThanOrEqual(0.4);
      for (const [id, x] of Object.entries(u.per)) expect(x, `${c.ur.name} ${id}`).toBeLessThanOrEqual(0.5);
      expect(u.kill, c.ur.name).toBeLessThanOrEqual(0.25);
    }
  }, 600_000);
});
