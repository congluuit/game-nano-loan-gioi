// Bảng Tháp Thiên Thư: pnpm --filter @nxt/data tower [--to N] [--step K] [--seeds S] [--no-climb] [--team <tháp> <tầng>].
//   không tham số: tầng 1 đến 200 tháp chính (bước 5 và mọi tầng mốc) với luật, cấp, sao, lực địch, lực đội mẫu ngày 30
//   theo luật; mỗi Tháp Phe vài tầng; rồi bảng đội mẫu ngày N leo tới đâu (tháp chính và 5 Tháp Phe) so với mục tiêu và
//   Trang Thiên Thư, kim cương nhận được tới ngày đó.
//   --team: đội địch một tầng, đội mẫu theo luật và tỷ lệ thắng của từng mẫu ngày N.
import { checkLineup } from '@nxt/sim';
import type { LineupRule } from '@nxt/sim';
import { content, factionTowerData, MAIN_TOWER } from '../src';
import { DAY_SAMPLES } from './campaign-lib';
import { climbTable, floorOf, floorWinRate, rewardBetween, sampleOfDay, samplePower, teamFor } from './tower-lib';

declare const console: { log(...a: unknown[]): void };

const f = (n: number) => Math.round(n).toLocaleString('vi-VN');

export function ruleText(rules: readonly LineupRule[]): string {
  return rules.map(r => {
    switch (r.kind) {
      case 'requireFormation': return `trận ${r.id}`;
      case 'banRole': return `cấm ${r.role}`;
      case 'banFaction': return `cấm ${r.faction}`;
      case 'onlyFaction': return `chỉ ${r.faction}`;
      case 'maxHeroes': return `tối đa ${r.n}`;
    }
    return '';
  }).join(', ') || 'không luật';
}

export function main(args: string[]): number {
  let to = 200, step = 5, seeds = 20, doClimb = true;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--to') to = Number(args[++i]);
    else if (args[i] === '--step') step = Number(args[++i]);
    else if (args[i] === '--seeds') seeds = Number(args[++i]);
    else if (args[i] === '--no-climb') doClimb = false;
  }
  const ti = args.indexOf('--team');
  if (ti >= 0) {
    const tower = args[ti + 1]!, floor = Number(args[ti + 2] ?? 1);
    const def = floorOf(tower, floor);
    if (!def) { console.log('không có tầng này'); return 1; }
    console.log(`${tower} tầng ${floor} (${ruleText(def.rules)}), lực ${f(def.power)}:`);
    for (const u of def.team.units) console.log(`  ${u.name ?? u.heroId} c${u.level} ${u.star}s ô${u.cell}${u.boss ? ' boss' : ''} bonus ${u.bonus?.[0]?.value ?? 0}`);
    for (const s of DAY_SAMPLES) {
      const team = teamFor(def, s);
      console.log(`  ngày ${s.day}: ${team.map(u => `${u.heroId}@${u.cell}`).join(' ')} lực ${f(samplePower(def, s))} thắng ${Math.round(floorWinRate(def, s, seeds) * 100)}%` +
        (checkLineup(team, def.rules, content).length ? ' (vi phạm luật)' : ''));
    }
    return 0;
  }
  const late = sampleOfDay(30);
  console.log('Tháp chính: tầng, luật, địch (cấp, sao, lực), lực đội mẫu ngày 30 theo luật:');
  for (let fl = 1; fl <= to; fl++) {
    if (fl !== 1 && fl % step !== 0 && fl % 10 !== 0) continue;
    const def = floorOf(MAIN_TOWER, fl)!;
    console.log(
      `  ${String(fl).padStart(3)}${def.boss ? ' boss' : '     '} c${String(def.enemyLevel).padStart(3)} ${String(def.enemyStar).padStart(2)}s lực ${f(def.power).padStart(9)}` +
      `  mẫu 30: ${f(samplePower(def, late)).padStart(9)}  ${def.team.units.map(u => u.heroId).join(',')}  [${ruleText(def.rules)}]`
    );
  }
  console.log('Tháp Phe: tầng 1, 10, 30, 50, 60, 100 (cấp, sao, lực):');
  for (const t of factionTowerData.towers) {
    console.log(`  ${t.faction.padEnd(9)} ` + [1, 10, 30, 50, 60, 100].map(fl => {
      const def = floorOf(t.faction, fl)!;
      return `${fl}: c${def.enemyLevel} ${def.enemyStar}s ${f(def.power)}`;
    }).join(' | '));
  }
  if (!doClimb) return 0;
  console.log('Đội mẫu ngày N leo tới đâu (đánh tuần tự, 3 lần thử mỗi tầng), mục tiêu trong ngoặc:');
  for (const r of climbTable([3, 7, 10, 14, 19, 24, 30])) {
    const fac = Object.entries(r.factions).map(([k, v]) => `${k} ${v}`).join(', ');
    console.log(
      `  ngày ${String(r.day).padStart(2)}: tháp chính ${String(r.main).padStart(3)}${r.mainTarget ? ` (${r.mainTarget})` : ''}` +
      `  Trang Thiên Thư ${f(rewardBetween(MAIN_TOWER, 0, r.main, 'xu_thap'))}, kim cương ${f(rewardBetween(MAIN_TOWER, 0, r.main, 'kimcuong'))}` +
      (fac ? `  | Tháp Phe${r.factionTarget ? ` (${r.factionTarget})` : ''}: ${fac}, Trang ${f(Object.entries(r.factions).reduce((a, [k, v]) => a + rewardBetween(k, 0, v, 'xu_thap'), 0))}` : '')
    );
  }
  return 0;
}
