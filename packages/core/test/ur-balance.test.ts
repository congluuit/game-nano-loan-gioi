// Mốc cân bằng bậc UR, đo bằng sim soi gương trên roster thật:
//   1. Đội 5 SSR 5 sao, thay 1 SSR bằng 1 UR cùng sao: bên có UR thắng 55 tới 62%.
//   2. UR không thắng SSR Siêu Việt 2 quá 50%: so ở 10 sao (Siêu Việt cần 10 sao), UR chưa Siêu Việt với SSR Siêu Việt 2; UR 5 sao
//      còn yếu hơn nên mốc này phủ cả cách đọc "UR 5 sao".
// Cách đo: đội gốc gồm tướng thử X (SSR có chiêu Siêu Việt) và 4 SSR khác chọn tất định. Bên ta X đổi thành bản UR của X (cùng chỉ
// số gốc, cùng 4 chiêu, chỉ đổi bậc: hệ số rarityMult UR và Chiêu Thiên Mệnh từ 1 sao), bên kia giữ X là SSR. Đổi bậc trên cùng một
// bộ chiêu là "UR mẫu có kit cỡ trung bình": tách được phần của bậc khỏi độ mạnh riêng của từng kit (kit 21 tướng thật cân ở
// transcend-skills, balance của packages/data). Chiêu thứ 4 của bản UR hồi UR_SAMPLE_CD giây, giữa dải 12 tới 14 và
// đúng số đa số Chiêu Thiên Mệnh thật dùng. Bên kia rung Máu, Công, Thủ, Tốc ±5% mỗi seed; mỗi seed đánh cả hai bên trái phải.
// Hết giờ tính bên còn nhiều phần máu hơn (như bộ đo balance-lib).
// Dò (13 tướng thử, 8 tới 12 đội, 3 seed): chỉ riêng Chiêu Thiên Mệnh từ 1 sao đã thắng khoảng 58 tới 62%, nên
// rarityMult UR 1,08 (số khởi điểm) ra 68 tới 70%; chốt 1,00: hồi 13 giây 58%, hồi 12 giây 62%, hồi 14 giây 58%.
// Chạy NXT_UR_TUNE=1 (thêm NXT_UR_TEAMS, NXT_UR_GRID, NXT_UR_CD) để dò lại và in số kit UR thật.
import { describe, expect, it } from 'vitest';
import { DEFAULT_MAX_TIME, hashSeed, isMelee, Rng, simulateBattle } from '@nxt/sim';
import type { BattleLog, Bonus, Content, HeroDef, UnitInput } from '@nxt/sim';
import { ascendData } from '@nxt/data';
import { defaultContent } from '../src';

const full = defaultContent();
const SIM = full.sim;
// Gói core không có kiểu Node: đọc biến môi trường và in qua globalThis.
const G = globalThis as unknown as { process?: { env: Record<string, string | undefined> }; console: { log: (...a: unknown[]) => void } };
const TUNE = !!G.process?.env['NXT_UR_TUNE'];

/** SSR có chiêu Siêu Việt, không giới hạn, theo thứ tự roster. */
const SSR_POOL = full.heroOrder.filter(id => SIM.heroes[id]!.rarity === 'SSR' && SIM.heroes[id]!.transcend && !full.release.hero[id]);
// Bỏ tướng hẹn giờ ra mắt (release.json) để mốc UR đo trên roster gốc; dò lại khi tướng mùa vào hồ thật.
/**
 * Tướng thử: mọi SSR có chiêu Siêu Việt (xếp theo vai). Trước chỉ lấy 2 SSR đầu mỗi vai (13 tướng, 4 đội): số đo phụ
 * thuộc 13 kit Siêu Việt đó nên đổi roster là dời cả mốc (ra 55,1%, sát sàn 55; đo 12 đội vẫn chỉ 56,3% vì Lữ Bố, Bang
 * Chủ Ăn Xin, Lục Nhĩ Mi Hầu chỉ 46 đến 49). Lấy cả roster SSR đúng nghĩa "UR mẫu có kit cỡ trung bình" hơn: đo 4, 6, 8 đội ra
 * 59,1; 58,4; 58,3%, giữa dải 55 tới 62; UR 10 sao gặp SSR Siêu Việt 2 khoảng 29 đến 30% (trần 50).
 */
const PROBES = (['tank', 'warrior', 'assassin', 'mage', 'control', 'support', 'healer'] as const)
  .flatMap(role => SSR_POOL.filter(id => SIM.heroes[id]!.role === role));

const TEAMS = Number(G.process?.env['NXT_UR_TEAMS'] ?? 6);
const SEEDS = 3;
const JITTER = 0.05;
const UR_SAMPLE_CD = 13;

/** Nội dung có thêm bản UR của mọi tướng thử (id gốc kèm hậu tố _ur), rarityMult UR có thể thay để dò. */
function withUrCopies(urMult?: number, cooldown?: number): Content {
  const heroes: Record<string, HeroDef> = { ...SIM.heroes };
  for (const id of PROBES) {
    const h = SIM.heroes[id]!;
    const transcend = cooldown !== undefined && h.transcend ? { ...h.transcend, cooldown } : h.transcend;
    heroes[`${id}_ur`] = { ...h, id: `${id}_ur`, rarity: 'UR', transcend };
  }
  const rarityMult = urMult === undefined ? SIM.progression.rarityMult : { ...SIM.progression.rarityMult, UR: urMult };
  return { ...SIM, heroes, progression: { ...SIM.progression, rarityMult } };
}

/** Xếp ô như balance-lib: cận chiến hàng trước, sát thủ hàng giữa, đánh xa hàng sau. */
function place(ids: readonly string[], c: Content, growth: Omit<UnitInput, 'heroId' | 'cell'>): UnitInput[] {
  const rowCells = [[1, 0, 2], [4, 3, 5], [7, 6, 8]];
  const rowOrder = [[0, 1, 2], [1, 0, 2], [2, 1, 0]];
  const used = new Set<number>();
  return ids.map(heroId => {
    const def = c.heroes[heroId]!;
    const want = def.role === 'assassin' ? 1 : isMelee(def) ? 0 : 2;
    for (const r of rowOrder[want]!) {
      const cell = rowCells[r]!.find(x => !used.has(x));
      if (cell !== undefined) { used.add(cell); return { heroId, cell, ...growth }; }
    }
    throw new Error('Đội quá 9 tướng');
  });
}

function teamOf(probe: string, j: number): string[] {
  const rng = new Rng(hashSeed('ur-team', probe, j));
  const rest = SSR_POOL.filter(id => id !== probe);
  const out = [probe];
  while (out.length < 5) out.push(rest.splice(rng.int(rest.length), 1)[0]!);
  return out;
}

function jitter(units: UnitInput[], key: string, i: number): UnitInput[] {
  const rng = new Rng(hashSeed('ur-jitter', key, i));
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

interface Setup { star: number; level: number; mine: { transcend: number }; theirs: { transcend: number } }

/**
 * Điểm bên ta (0..1): đội gồm anchor và 4 SSR khác, bên ta anchor đổi thành mineId, bên kia giữ anchor. TEAMS đội, SEEDS seed,
 * hai bên trái phải.
 */
function score(c: Content, anchor: string, mineId: string, s: Setup, tag: string): number {
  const growth = { level: s.level, star: s.star, awakened: true };
  let total = 0, games = 0;
  for (let j = 0; j < TEAMS; j++) {
    const ids = teamOf(anchor, j);
    const base = place(ids, c, growth);
    const mine = base.map(u => (u.heroId === anchor ? { ...u, heroId: mineId, transcend: s.mine.transcend } : u));
    const theirsBase = base.map(u => (u.heroId === anchor ? { ...u, transcend: s.theirs.transcend } : u));
    for (let i = 0; i < SEEDS; i++) {
      const theirs = jitter(theirsBase, `${tag}:${anchor}:${j}`, i);
      for (const side of [0, 1] as const) {
        const seed = hashSeed('ur-mirror', tag, anchor, mineId, j, i, side);
        const log = side === 0
          ? simulateBattle({ seed, left: { units: mine }, right: { units: theirs } }, c)
          : simulateBattle({ seed, left: { units: theirs }, right: { units: mine } }, c);
        total += sideScore(log, side);
        games++;
      }
    }
  }
  return total / games;
}

function measure(c: Content, s: Setup, tag: string): { avg: number; per: Record<string, number> } {
  const per: Record<string, number> = {};
  for (const id of PROBES) per[id] = score(c, id, `${id}_ur`, s, tag);
  const avg = PROBES.reduce((sum, id) => sum + per[id]!, 0) / PROBES.length;
  return { avg, per };
}

/** Số đội mỗi UR khi đo kit thật (mỗi đội 3 seed x 2 bên). 48 đội: sai số chuẩn khoảng 3 điểm phần trăm mỗi tướng. */
const REAL_TEAMS = Number(G.process?.env['NXT_UR_REAL_TEAMS'] ?? 48);

/**
 * Kit thật: UR thay một SSR cùng vai. Đội thứ j lấy SSR cùng vai thứ j (xoay vòng mọi SSR cùng vai, tránh lệ thuộc một
 * SSR mạnh hay yếu: kit SSR cùng vai chênh nhau tới 20 điểm, ví dụ Thạch Sanh thay chiến binh khác thắng khoảng 80%) cộng 4 SSR
 * khác chọn tất định; bên ta đổi SSR đó thành UR, bên kia giữ SSR. tc là Chiêu Thiên Mệnh: id tướng thử là SSR thì bật ascended
 * (bản Thăng UR, hồi theo ascend.json), để so tướng thăng với UR gacha bằng cùng một phép đo.
 */
function realScore(c: Content, probe: string, asc?: { cooldown?: number }): number {
  const role = c.heroes[probe]!.role;
  const same = SSR_POOL.filter(x => x !== probe && c.heroes[x]!.role === role);
  const anchors = asc ? [probe] : same.length ? same : SSR_POOL;
  const growth = { level: 120, star: 5, awakened: true };
  let total = 0, games = 0;
  for (let j = 0; j < REAL_TEAMS; j++) {
    const anchor = anchors[j % anchors.length]!;
    const rng = new Rng(hashSeed('ur-real-team', probe, j));
    const rest = SSR_POOL.filter(id => id !== anchor && id !== probe);
    const ids = [anchor];
    while (ids.length < 5) ids.push(rest.splice(rng.int(rest.length), 1)[0]!);
    const base = place(ids, c, growth);
    const mine = base.map(u => (u.heroId !== anchor ? u
      : asc ? { ...u, ascended: true, ...(asc.cooldown !== undefined ? { tcCooldown: asc.cooldown } : {}) } : { ...u, heroId: probe }));
    for (let i = 0; i < SEEDS; i++) {
      const theirs = jitter(base, `real:${probe}:${j}`, i);
      for (const side of [0, 1] as const) {
        const seed = hashSeed('ur-real', probe, j, i, side);
        const log = side === 0
          ? simulateBattle({ seed, left: { units: mine }, right: { units: theirs } }, c)
          : simulateBattle({ seed, left: { units: theirs }, right: { units: mine } }, c);
        total += sideScore(log, side);
        games++;
      }
    }
  }
  return total / games;
}

let realCache: { avg: number; per: Record<string, number> } | undefined;
function measureReal(c: Content): { avg: number; per: Record<string, number> } {
  if (c === SIM && realCache) return realCache;
  const per: Record<string, number> = {};
  for (const id of full.heroOrder.filter(x => SIM.heroes[x]!.rarity === 'UR')) per[id] = realScore(c, id);
  const vals = Object.values(per);
  const r = { avg: vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length), per };
  if (c === SIM) realCache = r;
  return r;
}

function measureAscended(c: Content): { avg: number; per: Record<string, number> } {
  const per: Record<string, number> = {};
  for (const h of ascendData.heroes) per[h.heroId] = realScore(c, h.heroId, { cooldown: h.cooldown });
  const vals = Object.values(per);
  return { avg: vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length), per };
}

const SAME_STAR: Setup = { star: 5, level: 120, mine: { transcend: 0 }, theirs: { transcend: 0 } };
const VS_TC2: Setup = { star: 10, level: 220, mine: { transcend: 0 }, theirs: { transcend: 2 } };

function report(label: string, r: { avg: number; per: Record<string, number> }) {
  if (!TUNE) return;
  const rows = Object.entries(r.per).map(([id, v]) => `${id} ${(v * 100).toFixed(0)}`).join(', ');
  G.console.log(`${label}: trung bình ${(r.avg * 100).toFixed(1)}% | ${rows}`);
}

describe('mốc cân bằng UR', () => {
  it('có đủ tướng thử ở mọi vai có SSR', () => {
    expect(PROBES.length).toBeGreaterThanOrEqual(8);
    expect(SIM.progression.transcendSkill?.urCut).toBeGreaterThan(0);
  });

  it('thay 1 SSR 5 sao bằng UR cùng sao: bên có UR thắng 55 tới 62%', () => {
    const r = measure(withUrCopies(undefined, UR_SAMPLE_CD), SAME_STAR, 'same');
    report(`UR 5 sao (rarityMult ${SIM.progression.rarityMult.UR})`, r);
    expect(r.avg).toBeGreaterThanOrEqual(0.55);
    expect(r.avg).toBeLessThanOrEqual(0.62);
  }, 120_000);

  it('UR 10 sao chưa Siêu Việt không thắng SSR Siêu Việt 2 quá 50%', () => {
    const r = measure(withUrCopies(undefined, UR_SAMPLE_CD), VS_TC2, 'tc2');
    report('UR 10 sao với SSR Siêu Việt 2', r);
    expect(r.avg).toBeLessThanOrEqual(0.5);
  }, 120_000);

  // Kit thật (đo, 48 đội): trước chỉnh trung bình 57,2%, Trương Liêu 34, Giáo Chủ Livestream 40, Đới Tông 73,
  // Âu Cơ 81; sau chỉnh 56,0%, từng tướng 38,9 (Trương Liêu) tới 63,9 (Âu Cơ). Trương Liêu còn thấp vì kit mạnh tay đôi mà yếu
  // trong đội (bộ đo balance của packages/data đo tay đôi 69%, trần 75%): buff chỉ số đẩy tay đôi lên 80 tới 100% nên giữ, ghi
  // đề xuất đổi kit ở báo cáo. Ngưỡng từng tướng 36 đến 70% theo độ nhiễu (sai số chuẩn khoảng 3 điểm).
  // Đổi kit: tuyệt kỹ Trương Liêu thêm nộ cho cả đội (18, nâng cấp 22); đo lại trung bình 57,4%, Trương Liêu 53
  // (tay đôi 56%). Rút nộ toàn địch hay thêm công cả đội đẩy tay đôi và Đấu trường vượt trần nên bỏ (đoạn số đo).
  // Quan Vũ, Tào Tháo, Tôn Ngộ Không, Lâm Xung lên UR; Lục Tốn, Trương Liêu, Lục Nhĩ Mi Hầu, Đới Tông
  // xuống SSR. Trước đổi 57,4%; sau đổi và chỉnh kit 4 UR mới: trung bình 55,6%, Quan Vũ 59, Tào Tháo 59, Ngộ Không
  // 62, Lâm Xung 61. UR mẫu (bộ tướng thử SSR đổi theo roster) 55,1%, cần Chiêu Siêu Việt Trương Liêu 0,6 lên 1,0.
  // tướng thử đổi thành mọi SSR có chiêu Siêu Việt, 6 đội (xem PROBES): UR mẫu 58,4%.
  it('kit UR thật thay SSR cùng vai: trung bình 55 tới 62%, từng tướng 36 tới 70%', () => {
    const r = measureReal(SIM);
    report('kit UR thật', r);
    expect(r.avg).toBeGreaterThanOrEqual(0.55);
    expect(r.avg).toBeLessThanOrEqual(0.62);
    for (const [id, v] of Object.entries(r.per)) {
      expect(v, id).toBeGreaterThanOrEqual(0.36);
      expect(v, id).toBeLessThanOrEqual(0.7);
    }
  }, 300_000);

  // Thăng UR ngang UR gacha: cùng phép đo, tướng thăng thay chính nó SSR. Đo: thăng trung bình 59,5% (từng tướng 58 tới 63),
  // kit UR thật 56,0%.
  it('tướng Thăng UR ngang UR gacha cùng sao: trung bình lệch nhau không quá 5 điểm', () => {
    const real = measureReal(SIM);
    const asc = measureAscended(SIM);
    report('Thăng UR (cùng phép đo kit thật)', asc);
    expect(Math.abs(asc.avg - real.avg)).toBeLessThanOrEqual(0.05);
  }, 300_000);

  it.runIf(TUNE)('dò rarityMult UR', () => {
    const lines: string[] = [];
    const grid = (G.process?.env['NXT_UR_GRID'] ?? '0.98,1,1.02,1.04').split(',').map(Number);
    const cds = (G.process?.env['NXT_UR_CD'] ?? '0').split(',').map(Number);
    for (const cd of cds) {
      for (const m of grid) {
        const r = measure(withUrCopies(m, cd || undefined), SAME_STAR, 'same');
        lines.push(`rarityMult UR ${m} hồi ${cd || 'gốc'}: ${(r.avg * 100).toFixed(1)}%`);
      }
    }
    const real = measureReal(SIM);
    lines.push(`kit UR thật: ${(real.avg * 100).toFixed(1)}% (${Object.entries(real.per).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}`).join(', ')})`);
    throw new Error(lines.join(' | '));
  }, 600_000);
});
