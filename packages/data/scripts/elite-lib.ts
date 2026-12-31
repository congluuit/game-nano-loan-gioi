// Cân bằng Phó bản tinh anh (elite.json) theo đội mẫu ngày N (scripts/campaign-lib.ts).
// Dùng chung cho test/elite.test.ts, scripts/elite.ts (in bảng) và scripts/elite-tune.ts (dò bonus).
// Đội mẫu: đội của mẫu người mới không nạp (campaign-lib NEWBIE_REFS, sampleTeam). Ải có điều kiện phe thì đội mẫu phe
// FactionTeam: thay tướng khác phe cuối đội bằng tướng phe đó theo FACTION_TEAMS của tower-lib cho đủ min, sao theo bậc của
// mẫu (rarityStars), xếp ô theo vai. Mẫu tham chiếu của chương c là NEWBIE_REFS[c - 1], người không nạp vừa qua trọn chương c
// (lúc Tinh Anh chương c mở). Hai mẫu mạnh hơn ngày 30 (STRONG_SAMPLES) chỉ để chứng minh 3 sao các chương cuối làm được.
// Độ khó (dò bằng elite-tune): tỷ lệ thắng trung bình bốn đội người mới (refTeams) của mẫu tham chiếu đạt khoảng WIN_TARGET (ải
// 10 dễ nhất, ải 30 khó nhất). starAdd mặc định 2; ải nào người mới không với tới dù bonus ở sàn BONUS_FLOOR thì hạ starAdd
// riêng ải đó. 3 sao (thắng, không ai gục, dưới 45 giây hoặc đủ tướng phe) khó hơn: thường cần mẫu một hai chương sau.
// Trước dò theo đội ba SSR cũ (CHAPTER_REFS) nên người mới thua trắng phần lớn ải từ chương 3.
// Lịch mảnh (SHARD_PLAN): mỗi ải 3 tướng, tuần w rơi heroes[w % 3]; 55 tướng SR, SSR của 5 phe (UR không có mảnh Tinh Anh, 7, mảnh UR chỉ từ Banner Tuần và sự kiện tuần), mỗi tướng tối đa 2 ải, hai ải
// của một tướng nằm ở hai chỉ số khác nhau nên tướng đó có mảnh 2 trong 3 tuần. Tướng của ải lấy từ pool chương, mở rộng
// sang phe chủ đề của chương (phe của điều kiện sao ải 20), vì pool chương 1 đến 5 chỉ là 12 tướng khởi điểm.
// Số mảnh mỗi lần thắng: người dồn 3 vé mỗi ngày vào tướng mình cần, trong những tuần tướng đó có mảnh, lên một sao SSR (từ
// sao của mẫu tham chiếu chương) trong khoảng 1 đến 3 tuần; hai chương đầu nhanh hơn vì bước sao rẻ. (bot 30 ngày,
// 3) nâng chương 1 đến 7 từ 2 lên 3 mảnh mỗi lượt ngay trong elite.json: ghi lại file bằng elite-tune thì giữ số này.
import { hashSeed, simulateBattle, teamPower } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import {
  content, DEFAULT_LINEUP, ELITE_IDS, eliteData, eliteStage, eliteStarsOf, heroes, progression
} from '../src';
import type { EliteData, EliteId, EliteOutcome, EliteStageFull, EliteStarCond } from '../src';
import { NEWBIE_REFS, rarityStars, refTeams, sampleTeam } from './campaign-lib';
import type { DaySample } from './campaign-lib';
import { FACTION_TEAMS, placeLineup } from './tower-lib';

/** Mẫu mạnh hơn ngày 30 (theo đà của bảng), chỉ dùng để chứng minh 3 sao chương cuối làm được. */
export const STRONG_SAMPLES: readonly DaySample[] = [
  { day: 45, chapter: 12, level: 120, star: { SSR: 8, SR: 7 }, awakened: { SSR: true, SR: true }, gear: { tier: 6, rarity: 'epic', plus: 12 }, note: 'cấp 120, SSR 8 sao, SR 7 sao, đồ bậc 6 Sử Thi +12' },
  { day: 60, chapter: 14, level: 140, star: { SSR: 9, SR: 7 }, awakened: { SSR: true, SR: true }, gear: { tier: 7, rarity: 'legendary', plus: 15 }, note: 'cấp 140, SSR 9 sao, SR 7 sao, đồ bậc 7 Truyền Thuyết +15' }
];

/**
 * Mùa 2 con-lai: mẫu người chơi lâu ngày 75 (đã qua chương 15), chỉ để chứng minh 3 sao Tinh Anh chương 15 làm được (ải
 * 15-30 không mẫu nào trước đó đạt). Không nằm trong STRONG_SAMPLES vì Đấu trường (arena-seats-lib) dùng hai mẫu đó.
 */
export const LATE_SAMPLES: readonly DaySample[] = [
  { day: 75, chapter: 15, level: 160, star: { SSR: 10, SR: 7 }, awakened: { SSR: true, SR: true }, gear: { tier: 7, rarity: 'legendary', plus: 15 }, note: 'cấp 160, SSR 10 sao, SR 7 sao, đồ bậc 7 Truyền Thuyết +15' }
];

/** Mọi mẫu theo ngày tăng dần: 15 mẫu người mới theo chương rồi các mẫu mạnh. */
export const ELITE_SAMPLES: readonly DaySample[] = [...NEWBIE_REFS, ...STRONG_SAMPLES, ...LATE_SAMPLES];

/** Mẫu tham chiếu của chương: người không nạp vừa qua trọn chương. */
export const refOf = (chapter: number): DaySample => NEWBIE_REFS[chapter - 1]!;

/** Sàn bonus khi dò: thấp hơn nữa thì địch Tinh Anh yếu hơn ải gốc quá xa so với số sao, elite-tune hạ starAdd thay vào. */
export const BONUS_FLOOR = -0.3;

/** Tỷ lệ thắng mục tiêu của mẫu tham chiếu theo ải trong chương (elite-tune dò bonus lớn nhất còn đạt). */
export const WIN_TARGET: Readonly<Record<number, number>> = { 10: 0.75, 20: 0.7, 30: 0.65 };

/** Ngưỡng test: mẫu tham chiếu thắng mỗi ải của chương mình ít nhất chừng này (chừa nhiễu hạt giống so với WIN_TARGET). */
export const WIN_FLOOR = 0.55;

/** Đội mẫu phe: đội của mẫu, thay tướng khác phe từ cuối đội bằng tướng phe faction (FACTION_TEAMS) cho đủ min. */
export function factionTeam(s: DaySample, faction: string, min: number): UnitInput[] {
  const base: NonNullable<DaySample['lineup']> = s.lineup ?? DEFAULT_LINEUP.map(u => ({ heroId: u.heroId, cell: u.cell }));
  const ids = base.map(u => u.heroId);
  let have = ids.filter(id => heroes[id]!.faction === faction).length;
  const extra = (FACTION_TEAMS[faction] ?? []).filter(id => !ids.includes(id));
  for (let i = ids.length - 1; i >= 0 && have < min && extra.length; i--) {
    if (heroes[ids[i]!]!.faction === faction) continue;
    ids[i] = extra.shift()!;
    have++;
  }
  if (ids.every((id, i) => id === base[i]!.heroId)) return sampleTeam(s);
  const cells = placeLineup(ids);
  const kept = new Map(base.map(u => [u.heroId, u]));
  return sampleTeam({
    ...s, star: rarityStars(s),
    lineup: ids.map(id => {
      const star = kept.get(id)?.star;
      return { heroId: id, cell: cells.get(id)!, ...(star ? { star } : {}) };
    })
  });
}

/** Đội mẫu cho ải: có điều kiện phe thì đội mẫu phe, không thì đội chiến dịch mặc định. */
export function eliteSampleTeam(full: EliteStageFull, s: DaySample): UnitInput[] {
  const f = full.def.stars.find((c): c is Extract<EliteStarCond, { kind: 'faction' }> => c.kind === 'faction');
  return f ? factionTeam(s, f.faction, f.min) : sampleTeam(s);
}

export interface EliteFight { win: boolean; outcome: EliteOutcome; stars: number }

/** Một trận Tinh Anh như BattleScreen (đội, địch, luật, maxTime của ải); hạt giống thứ i của bộ thử. */
export function eliteFight(full: EliteStageFull, team: UnitInput[], i: number): EliteFight {
  const log = simulateBattle({
    seed: hashSeed('elite_mau', full.id, i), left: { units: team }, right: full.team, maxTime: full.maxTime, modifiers: full.modifiers
  }, content);
  const win = log.winner === 0;
  // Cùng cách đếm battleStats của BattleScreen: tướng ta (không tính đơn vị sinh giữa trận) hết máu lúc hết trận.
  const fallen = log.units.filter(u => u.side === 0 && !u.spawn && (log.finalHp[u.uid] ?? 0) <= 0).length;
  const outcome: EliteOutcome = { time: log.duration, fallen, heroes: team.map(u => u.heroId) };
  return { win, outcome, stars: win ? eliteStarsOf(full.def, outcome).filter(Boolean).length : 0 };
}

export interface EliteStats { win: number; stars: number; three: number; time: number }

/**
 * Thắng, sao trung bình (thua tính 0), tỷ lệ 3 sao, giây trung bình của trận thắng qua seeds hạt giống. Không truyền team thì
 * thử cả đội chiến dịch lẫn đội mẫu phe (ải có điều kiện phe) và lấy số tốt hơn từng cột, như người chơi đổi đội theo mục tiêu.
 */
export function eliteStats(full: EliteStageFull, s: DaySample, seeds: number, team?: UnitInput[]): EliteStats {
  if (!team) {
    const plain = eliteStats(full, s, seeds, sampleTeam(s));
    if (!full.def.stars.some(c => c.kind === 'faction')) return plain;
    const f = eliteStats(full, s, seeds, eliteSampleTeam(full, s));
    const best = f.win > plain.win ? f : plain;
    return { win: best.win, stars: Math.max(plain.stars, f.stars), three: Math.max(plain.three, f.three), time: best.time };
  }
  let win = 0, stars = 0, three = 0, time = 0;
  for (let i = 0; i < seeds; i++) {
    const f = eliteFight(full, team, i);
    if (f.win) { win++; time += f.outcome.time; }
    stars += f.stars;
    if (f.stars === 3) three++;
  }
  return { win: win / seeds, stars: stars / seeds, three: three / seeds, time: win ? time / win : 0 };
}

/**
 * Tỷ lệ thắng trung bình các đội refTeams của mẫu (người mới: đội mẫu và ba kiểu NEWBIE_VARIANTS), mỗi đội ceil(seeds / số đội)
 * hạt giống. Đây là thứ elite-tune dò theo và test so với WIN_FLOOR.
 */
export function eliteWinRate(id: EliteId, s: DaySample, seeds: number, d: EliteData = eliteData): number {
  const full = eliteStage(id, d)!;
  const teams = refTeams(s);
  const n = Math.ceil(seeds / teams.length);
  let w = 0;
  for (const team of teams) for (let i = 0; i < n; i++) if (eliteFight(full, team, i).win) w++;
  return w / (n * teams.length);
}

/** Số hạt giống mỗi mẫu khi tìm đội đạt 3 sao. */
export const PROOF_SEEDS = 3;

/**
 * Mẫu đầu tiên (theo ngày, từ mẫu tham chiếu của chương) đạt đủ 3 sao ở ải trong PROOF_SEEDS hạt giống, kèm hạt giống đó;
 * không mẫu nào đạt thì null.
 */
export function threeStarProof(full: EliteStageFull): { sample: DaySample; seed: number } | null {
  for (const s of ELITE_SAMPLES.filter(x => x.day >= refOf(full.chapter).day)) {
    const team = eliteSampleTeam(full, s);
    for (let i = 0; i < PROOF_SEEDS; i++) if (eliteFight(full, team, i).stars === 3) return { sample: s, seed: i };
  }
  return null;
}

// Mảnh

/** Vé mỗi ngày (items.json ve_tinhanh daily). */
export const TICKETS_PER_DAY = 3;

/** Các chỉ số trong lịch (w % 3) mà tướng có mảnh, gộp mọi ải. */
export function shardSlotsOf(hero: string, d: EliteData = eliteData): Set<number> {
  const out = new Set<number>();
  for (const c of d.chapters) for (const s of c.stages) s.heroes.forEach((h, i) => { if (h === hero) out.add(i); });
  return out;
}

/** Độ dài vòng lịch (bội chung của số tướng mọi ải; elite.json để 3). */
export function rotationOf(d: EliteData = eliteData): number {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  return d.chapters.flatMap(c => c.stages.map(s => s.heroes.length)).reduce((a, n) => (a * n) / gcd(a, n), 1);
}

/** Số tuần để SSR lên một sao từ sao star chỉ bằng Tinh Anh, dồn mọi vé vào tướng có mảnh ở đúng slots chỉ số trong vòng rot. */
export function weeksPerStar(star: number, perRun: number, slots: number, rot: number): number {
  const cost = progression.starShards.SSR[star - progression.starStart.SSR]!;
  const perWeek = TICKETS_PER_DAY * 7 * perRun * (slots / rot);
  return cost / perWeek;
}

/** Bảng lý do số mảnh: theo chương, sao SSR mẫu tham chiếu, mảnh cần, mảnh mỗi lần, số tuần (tướng 2 ải và 1 ải). */
export function shardPlan(d: EliteData = eliteData): string[] {
  const rot = rotationOf(d);
  return d.chapters.map(c => {
    const s = refOf(c.chapter);
    const star = rarityStars(s).SSR;
    const perRun = c.stages.reduce((a, st) => a + st.shards.qty * st.shards.chance, 0) / c.stages.length;
    const cost = progression.starShards.SSR[star - progression.starStart.SSR]!;
    return `chương ${c.chapter} (ngày ${s.day}, SSR ${star} sao, lên ${star + 1} sao cần ${cost} mảnh): ${perRun} mảnh mỗi lần, ` +
      `${weeksPerStar(star, perRun, 2, rot).toFixed(1)} tuần (tướng có ở 2 ải), ${weeksPerStar(star, perRun, 1, rot).toFixed(1)} tuần (1 ải)`;
  });
}

/** Tướng rơi mảnh trong tuần week, theo ải. */
export function weekShards(week: number, d: EliteData = eliteData): Record<EliteId, string> {
  const out: Record<EliteId, string> = {};
  for (const c of d.chapters) for (const s of c.stages) out[`${c.chapter}-${s.at}`] = s.heroes[((week % s.heroes.length) + s.heroes.length) % s.heroes.length]!;
  return out;
}

/** elite.json theo bố cục của file: mỗi ải, mỗi rương một dòng. */
export function formatEliteJson(d: EliteData): string {
  const j = JSON.stringify;
  const lines = ['{'];
  for (const k of ['feature', 'ticket', 'maxTime', 'starAdd', 'epoch'] as const) lines.push(`  ${j(k)}: ${j(d[k])},`);
  lines.push('  "chapters": [');
  d.chapters.forEach((c, ci) => {
    lines.push('    {', `      "chapter": ${c.chapter},`, `      "modifiers": ${j(c.modifiers)},`);
    if (c.starAdd !== undefined) lines.push(`      "starAdd": ${c.starAdd},`);
    if (c.bonus !== undefined) lines.push(`      "bonus": ${c.bonus},`);
    lines.push('      "stages": [');
    c.stages.forEach((s, i) => lines.push(`        ${j(s)}${i < c.stages.length - 1 ? ',' : ''}`));
    lines.push('      ],', '      "chests": [');
    c.chests.forEach((s, i) => lines.push(`        ${j(s)}${i < c.chests.length - 1 ? ',' : ''}`));
    lines.push('      ]', `    }${ci < d.chapters.length - 1 ? ',' : ''}`);
  });
  lines.push('  ]', '}', '');
  return lines.join('\n');
}

// Bảng

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Dòng một ải với mẫu s: thắng, sao trung bình, 3 sao, giây thắng trung bình, lực địch. */
export function stageLine(full: EliteStageFull, s: DaySample, seeds: number): { stats: EliteStats; line: string } {
  const stats = eliteStats(full, s, seeds);
  const enemy = teamPower(full.team.units, content);
  const line = `${full.id} (bonus ${(full.chapterDef.bonus ?? 0) + (full.def.bonus ?? 0)}, lực địch ${enemy}): thắng ${pct(stats.win)}, ` +
    `sao ${stats.stars.toFixed(1)}, 3 sao ${pct(stats.three)}, thắng trung bình ${stats.time.toFixed(0)} giây`;
  return { stats, line };
}

export interface DayEliteRow {
  sample: DaySample; chapter: number;
  /** Thắng trung bình các đội refTeams. */
  win: number;
  /** Thắng, sao, 3 sao của đội mẫu (hay đội mẫu phe ở ải có điều kiện phe, lấy số tốt hơn). */
  teamWin: number; stars: number; three: number;
}

/** Bảng theo ngày: mỗi mẫu ngày N (mặc định NEWBIE_REFS) đánh Tinh Anh của mọi chương đã qua, gộp trung bình 3 ải. */
export function dayEliteTable(seeds: number, samples: readonly DaySample[] = NEWBIE_REFS): DayEliteRow[] {
  const rows: DayEliteRow[] = [];
  for (const s of samples) {
    for (const c of eliteData.chapters.filter(x => x.chapter <= s.chapter)) {
      const ids = ELITE_IDS.filter(id => id.startsWith(`${c.chapter}-`));
      const st = ids.map(id => eliteStats(eliteStage(id)!, s, seeds));
      const avg = (k: keyof EliteStats) => st.reduce((a, x) => a + x[k], 0) / st.length;
      // Thắng: trung bình các đội refTeams (như elite-tune); sao, 3 sao: đội mẫu hay đội mẫu phe, tốt hơn.
      const win = ids.reduce((a, id) => a + eliteWinRate(id, s, seeds * 4), 0) / ids.length;
      rows.push({ sample: s, chapter: c.chapter, win, teamWin: avg('win'), stars: avg('stars'), three: avg('three') });
    }
  }
  return rows;
}

export const formatDayRow = (r: DayEliteRow) =>
  `ngày ${r.sample.day} chương ${r.chapter}: thắng ${pct(r.win)} (đội mẫu ${pct(r.teamWin)}), sao ${r.stars.toFixed(1)}, 3 sao ${pct(r.three)}`;
