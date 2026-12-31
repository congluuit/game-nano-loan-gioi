// Đo luật ngày (day_rules.json): pnpm --filter @nxt/data exec node scripts/run.mjs scripts/day-rules.ts [--seeds N]
//   Săn Boss: mỗi thứ, boss của thứ đó (rotation) với và không với luật của thứ đó, phần máu bào lượt đầu trung bình chương 4 tới 10
//   (đội mẫu đúng đường cong CHAPTER_REFS, như scripts/boss-lib.ts). Phó bản: mỗi luật, tỷ lệ thắng trung bình mọi bậc với đội mẫu
//   của chương mở bậc (như dungeon-lib tierTable), có và không có luật.
import { hashSeed, simulateBattle } from '@nxt/sim';
import type { BattleInput, UnitInput } from '@nxt/sim';
import { applyDayRule, bossBattle, bossData, bossMaxHpAt, content, dayRulesData, dungeonData, dungeonTeam } from '../src';
import type { DayRule } from '../src';
import { FIRST_CHAPTER, refOf, refStage, samplePower } from './boss-lib';
import { sampleTeam } from './campaign-lib';
import { gateRef } from './dungeon-lib';

declare const console: { log(...a: unknown[]): void };

export function bossFirstPct(id: string, chapter: number, rule: DayRule | null, seeds: number): number {
  const s = refOf(chapter);
  const stage = refStage(chapter);
  const team0 = sampleTeam(s);
  const maxHp = bossMaxHpAt(samplePower(team0), stage);
  const bd = bossBattle(id, stage, maxHp, maxHp)!;
  const team = applyDayRule(team0, rule, content.heroes);
  const mods = [...bd.modifiers, ...(rule?.modifiers ?? [])];
  let sum = 0;
  for (let i = 0; i < seeds; i++) {
    const input: BattleInput = { seed: hashSeed('dayrule_boss', id, chapter, i), mode: 'boss', maxTime: bd.maxTime, left: { units: team }, right: { units: [bd.unit] }, ...(mods.length ? { modifiers: mods } : {}) };
    const log = simulateBattle(input, content);
    sum += Math.min(bd.hp, log.score?.bossDamage ?? 0) / maxHp;
  }
  return sum / seeds;
}

export function dungeonWin(rule: DayRule | null, seeds: number): number {
  let wins = 0, n = 0;
  for (const g of dungeonData.dungeons) {
    g.tiers.forEach((t, i) => {
      const team: UnitInput[] = applyDayRule(sampleTeam(gateRef(t.stage)), rule, content.heroes);
      const right = dungeonTeam(g.id, i + 1);
      for (let k = 0; k < seeds; k++) {
        const log = simulateBattle({ seed: hashSeed('pho_ban', g.id, i + 1, k), maxTime: dungeonData.maxTime, left: { units: team }, right, ...(rule?.modifiers?.length ? { modifiers: rule.modifiers } : {}) }, content);
        if (log.winner === 0) wins++;
        n++;
      }
    });
  }
  return wins / n;
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`.padStart(6);
const DAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function main(args: string[]): number {
  let seeds = 4;
  for (let i = 0; i < args.length; i++) if (args[i] === '--seeds') seeds = Number(args[++i]);
  console.log('Săn Boss: phần máu bào lượt đầu, trung bình chương 4 tới 10 (không luật, có luật)');
  let a = 0, b = 0;
  dayRulesData.boss.forEach((rule, w) => {
    const id = bossData.rotation[w % bossData.rotation.length]!;
    let off = 0, on = 0, n = 0;
    for (let c = FIRST_CHAPTER; c <= 10; c++) { off += bossFirstPct(id, c, null, seeds); on += bossFirstPct(id, c, rule, seeds); n++; }
    a += off / n; b += on / n;
    console.log(`${DAYS[w]} ${id.padEnd(20)} ${rule.name.padEnd(18)} ${pct(off / n)} ${pct(on / n)}`);
  });
  console.log(`trung bình tuần ${pct(a / 7)} ${pct(b / 7)}`);
  console.log('\nPhó bản: tỷ lệ thắng trung bình mọi bậc');
  const base = dungeonWin(null, seeds);
  console.log(`không luật ${pct(base)}`);
  let sum = 0;
  dayRulesData.dungeon.forEach((rule, w) => {
    const w1 = dungeonWin(rule, seeds);
    sum += w1;
    console.log(`${DAYS[w]} ${rule.name.padEnd(22)} ${pct(w1)}`);
  });
  console.log(`trung bình tuần ${pct(sum / 7)}`);
  return 0;
}
