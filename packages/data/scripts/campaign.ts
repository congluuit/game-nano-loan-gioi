// Bảng cân bằng chiến dịch: pnpm --filter @nxt/data exec node scripts/run.mjs scripts/campaign.ts [--seeds N] [--power] [--walls [--day D]].
//   không tham số: bảng đội mẫu người mới ngày N (scripts/campaign-lib.ts NEWBIE_SAMPLES) như test balance.test.ts.
//   --power: cấp, sao, lực chiến đội địch ở vài ải mỗi chương và lực đội mẫu.
//   --walls: tỷ lệ thắng của đội tham chiếu người mới (NEWBIE_REFS, ngày D hoặc mọi mẫu) ở ải 1, 5, 10, 15, 20, 25, 29, 30 mọi
//   chương, để thấy chỗ kẹt.
//   --chapter C: từng ải của chương C với đội tham chiếu người mới của chương đó (trung bình bốn đội refTeams như campaign-tune),
//   kèm đội địch, để tìm ải tường khi bộ dò kẹt ở sàn bonus.
// Dò số mới cho chapters.json: pnpm --filter @nxt/data exec node scripts/run.mjs scripts/campaign-tune.ts.
import { teamPower } from '@nxt/sim';
import { campaign, content, stageDef, stageNumber } from '../src';
import { dayTable, NEWBIE_REFS, refTeams, sampleTeam, winRate, winRateAll } from './campaign-lib';

declare const console: { log(...a: unknown[]): void };

export function main(args: string[]): number {
  let seeds = 40, power = false, walls = false, day = 0, chapter = 0;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--power') power = true;
    else if (args[i] === '--walls') walls = true;
    else if (args[i] === '--seeds') seeds = Number(args[++i]);
    else if (args[i] === '--day') day = Number(args[++i]);
    else if (args[i] === '--chapter') chapter = Number(args[++i]);
  }
  if (chapter) {
    const ref = NEWBIE_REFS[chapter - 1]!;
    const teams = refTeams(ref);
    for (let i = 1; i <= campaign.stagesPerChapter; i++) {
      const s = stageDef(stageNumber(chapter, i));
      const w = winRateAll(teams, s.n, seeds);
      console.log(`${s.label.padEnd(6)} ${String(Math.round(w * 100)).padStart(3)}%  ${s.team.units.map(u => (u.boss ? "*" : "") + u.heroId).join(", ")}`);
    }
    return 0;
  }
  if (power) {
    for (const ch of campaign.chapters) {
      const cells = [1, 10, 15, 20, 29, 30].map(i => {
        const s = stageDef(stageNumber(ch.id, i));
        return `${s.label} c${s.enemyLevel} ${s.enemyStar}s ${teamPower(s.team.units, content)}`;
      });
      console.log(`chương ${ch.id}: ${cells.join(' | ')}`);
    }
    for (const smp of NEWBIE_REFS) console.log(`ngày ${smp.day} (chương ${smp.chapter}): lực ${teamPower(sampleTeam(smp), content)}`);
    return 0;
  }
  if (walls) {
    const cols = [1, 5, 10, 15, 20, 25, 29, 30];
    for (const smp of NEWBIE_REFS) {
      if (day && smp.day !== day) continue;
      const team = sampleTeam(smp);
      console.log(`ngày ${smp.day}: thắng% ở ải ${cols.join(', ')} mỗi chương`);
      for (const ch of campaign.chapters) {
        console.log(`  chương ${String(ch.id).padStart(2)}: ${cols.map(i => String(Math.round(winRate(team, stageNumber(ch.id, i), seeds) * 100)).padStart(3)).join(' ')}`);
      }
    }
    return 0;
  }
  for (const r of dayTable(seeds)) console.log(r.line);
  return 0;
}
