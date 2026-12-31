// Dò số cho dungeons.json: pnpm --filter @nxt/data exec node scripts/run.mjs scripts/dungeon-tune.ts [--seeds N] [--rewards] [--write].
// Mặc định dò bonus địch từng bậc: bonus lớn nhất (bước 0,01, trong -0,45 đến 2,5) sao cho
//   đội tham chiếu (gateRef: mẫu của chương đã qua trước ải mở) thắng ít nhất TUNE_TARGET,
//   lực chiến đội địch không quá powerCapOf(bậc) lần lực địch ải thường mạnh nhất tới ải mở (stageCapPower),
//   bậc sau không yếu hơn bậc trước (lực chiến không giảm) nếu còn thắng đủ.
// Thắng theo bonus gần như đơn điệu nên tìm nhị phân, rồi lùi từng bước nếu nhiễu làm tỷ lệ tụt dưới ngưỡng.
// --rewards: tính lại thưởng theo rewardPlan (giờ treo máy ở ải mở bậc, dungeon-lib.ts) thay cho dò bonus.
// --write ghi kết quả vào src/dungeons.json (chỉ trường bonus hoặc reward, drops, equips); không có thì chỉ in.
import { readFileSync, writeFileSync } from 'node:fs';
import { teamPower } from '@nxt/sim';
import { content, dungeonData, dungeonTeam, stageDef } from '../src';
import type { DungeonData } from '../src';
import { sampleTeam } from './campaign-lib';
import { dungeonWinRate, gateRef, powerCapOf, rewardPlan, stageCapPower, TUNE_TARGET } from './dungeon-lib';

declare const console: { log(...a: unknown[]): void };
declare const process: { cwd(): string };

const LO = -0.45, HI = 2.5;

function tuneBonus(d: DungeonData, seeds: number): void {
  for (const g of d.dungeons) {
    let prevPower = 0;
    g.tiers.forEach((t, i) => {
      const tier = i + 1;
      const team = sampleTeam(gateRef(t.stage));
      const cap = stageCapPower(t.stage) * powerCapOf(tier);
      const set = (b: number) => { t.bonus = Math.round(b * 100) / 100; };
      const power = () => teamPower(dungeonTeam(g.id, tier, d).units, content);
      const ok = (b: number) => {
        set(b);
        return power() <= cap && dungeonWinRate(team, g.id, tier, seeds, d) >= TUNE_TARGET;
      };
      let lo = LO, hi = HI;
      if (!ok(lo)) {
        console.log(`${g.id} bậc ${tier}: bonus ${LO} vẫn không đạt, cần hạ levelAdd`);
      } else {
        while (hi - lo > 0.005) {
          const mid = (lo + hi) / 2;
          if (ok(mid)) lo = mid; else hi = mid;
        }
        let b = Math.floor(lo * 100) / 100;
        while (b > LO && !ok(b)) b -= 0.01;
        set(b);
      }
      while (power() < prevPower) {
        const b = (t.bonus ?? 0) + 0.01;
        if (b > HI || !ok(b)) { set(b - 0.01); break; }
      }
      if (power() < prevPower) console.log(`${g.id} bậc ${tier}: lực ${power()} thấp hơn bậc trước ${prevPower}`);
      prevPower = power();
      const win = dungeonWinRate(team, g.id, tier, seeds, d);
      console.log(`${g.id.padEnd(9)} bậc ${String(tier).padStart(2)} ải ${stageDef(t.stage).label.padEnd(5)} bonus ${String(t.bonus).padEnd(5)} lực ${prevPower} / trần ${Math.round(cap)}  thắng ${Math.round(win * 100)}%`);
      if (!t.bonus) delete t.bonus;
    });
  }
}

export function main(args: string[]): number {
  let seeds = 40;
  for (let i = 0; i < args.length; i++) if (args[i] === '--seeds') seeds = Number(args[++i]);
  const rewards = args.includes('--rewards');
  const d: DungeonData = JSON.parse(JSON.stringify(dungeonData));
  if (rewards) {
    const plan = rewardPlan(d);
    for (const g of d.dungeons) {
      g.tiers.forEach((t, i) => {
        const p = plan[g.id]![i]!;
        t.reward = p.reward;
        if (p.drops) t.drops = p.drops; else delete t.drops;
        if (p.equips) t.equips = p.equips; else delete t.equips;
        console.log(`${g.id.padEnd(9)} bậc ${String(i + 1).padStart(2)} ải ${stageDef(t.stage).label.padEnd(5)} ${JSON.stringify({ reward: t.reward, drops: t.drops, equips: t.equips })}`);
      });
    }
  } else {
    tuneBonus(d, seeds);
  }
  if (args.includes('--write')) {
    const path = `${process.cwd()}/src/dungeons.json`;
    const raw = JSON.parse(readFileSync(path, 'utf8')) as DungeonData;
    for (const g of raw.dungeons) {
      const src = d.dungeons.find(x => x.id === g.id)!;
      g.tiers.forEach((t, i) => {
        const s = src.tiers[i]!;
        if (rewards) {
          t.reward = s.reward;
          if (s.drops) t.drops = s.drops; else delete t.drops;
          if (s.equips) t.equips = s.equips; else delete t.equips;
        } else if (s.bonus) t.bonus = s.bonus;
        else delete t.bonus;
      });
      // Thứ tự trường cố định cho dễ đọc diff: stage, levelAdd, bonus, boss, reward, drops, equips.
      g.tiers = g.tiers.map(t => {
        const { stage, levelAdd, bonus, boss, reward, drops, equips, ...rest } = t;
        return { stage, levelAdd, bonus, boss, reward, drops, equips, ...rest };
      });
    }
    writeFileSync(path, JSON.stringify(raw, null, 2) + '\n');
    console.log(`đã ghi ${path}`);
  }
  return 0;
}
