// Soát chương Mùa 2 (11 tới 15) theo đội tham chiếu người mới (NEWBIE_REFS, như campaign-tune).
// Chạy: pnpm --filter @nxt/data exec node scripts/run.mjs scripts/mua2.ts [--seeds N] [--boss-seeds N] [--only 15]
// Mỗi chương: ải thường khó nhất (đích campaign-tune 60%), boss nhỏ ải 10, 20 (đích 90%), boss chương ải 30 (đích 70%), độ dài trận
// boss chương (trung bình, lớn nhất, phần trận hết giờ). Bản Cập Nhật 2 (ải 450) đo thêm đội mẫu ngày 56 từng kiểu đội và mốc pha.
import { hashSeed, simulateBattle } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { campaign, content, stageDef, stageNumber } from '../src';
import { NEWBIE_REFS, refTeams, winRateAll } from './campaign-lib';

declare const console: { log(...a: unknown[]): void };

/** Trận một đội ở ải stage qua seeds hạt giống: tỷ lệ thắng, giây trung bình, lớn nhất, phần trận chạm giờ trận. */
export function stageFights(team: UnitInput[], stage: number, seeds: number, rules = true) {
  const s = stageDef(stage);
  let wins = 0, sum = 0, max = 0, timeout = 0, winSum = 0;
  const phases: number[] = [];
  for (let i = 0; i < seeds; i++) {
    const log = simulateBattle({ seed: hashSeed('mau', stage, i), left: { units: team }, right: s.team, ...(rules && s.modifiers ? { modifiers: s.modifiers } : {}) }, content);
    if (log.winner === 0) { wins++; winSum += log.duration; }
    sum += log.duration;
    max = Math.max(max, log.duration);
    if (log.winner !== 0 && log.duration >= 90 - 1e-6) timeout++;
    phases.push(log.events.filter(e => e.t === 'phase').length);
  }
  return { win: wins / seeds, avg: sum / seeds, winAvg: wins ? winSum / wins : 0, max, timeout: timeout / seeds, phases: phases.reduce((a, b) => a + b, 0) / seeds };
}

export function main(args: string[]): number {
  let seeds = 8, bossSeeds = 32;
  let only: number[] = [11, 12, 13, 14, 15];
  // --no-rules: boss chương đánh không có luật trận của ải 30 (chapters.json boss.modifiers), như battleInputFor của core
  // đo (nhánh campaign không chép stageDef(stage).modifiers), để so độ khó người chơi thật gặp với độ khó campaign-tune dò.
  let rules = true;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--seeds') seeds = Number(args[++i]);
    else if (args[i] === '--boss-seeds') bossSeeds = Number(args[++i]);
    else if (args[i] === '--only') only = args[++i]!.split(',').map(Number);
    else if (args[i] === '--no-rules') rules = false;
  }
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  for (const ch of campaign.chapters.filter(c => only.includes(c.id))) {
    const ref = NEWBIE_REFS[ch.id - 1]!;
    const teams = refTeams(ref);
    let worst = 1, worstAt = 0;
    for (let i = 1; i <= campaign.stagesPerChapter; i++) {
      if (i % campaign.bossEvery === 0) continue;
      const w = winRateAll(teams, stageNumber(ch.id, i), seeds);
      if (w < worst) { worst = w; worstAt = i; }
    }
    const minis = [10, 20].map(i => winRateAll(teams, stageNumber(ch.id, i), bossSeeds));
    const n = Math.ceil(bossSeeds / teams.length);
    const boss = teams.map(t => stageFights(t, stageNumber(ch.id, 30), n, rules));
    const avg = (f: (x: (typeof boss)[number]) => number) => boss.reduce((a, b) => a + f(b), 0) / boss.length;
    console.log(`chương ${ch.id} (mẫu ngày ${ref.day}, cấp ${ref.level}): ải thường khó nhất ${ch.id}-${worstAt} ${pct(worst)}; boss nhỏ ${minis.map(pct).join(', ')}; ` +
      `boss chương ${pct(avg(b => b.win))} (từng đội ${boss.map(b => pct(b.win)).join(', ')}), trận ${avg(b => b.avg).toFixed(1)} giây (thắng ${avg(b => b.winAvg).toFixed(1)}), dài nhất ${Math.max(...boss.map(b => b.max)).toFixed(1)}, ` +
      `hết giờ ${pct(avg(b => b.timeout))}, số lần đổi pha ${avg(b => b.phases).toFixed(1)}`);
  }
  return 0;
}
