// In bảng cân bằng tướng: pnpm --filter @nxt/data balance [--seeds N] [--battles N] [--level N] [--only id,id].
// Phép đo ở balance-lib.ts, test ngưỡng trong test/balance.test.ts dùng cùng phép đo.
import { DEFAULT_CONFIG, formatReport, runBalance } from './balance-lib';
import type { BalanceConfig } from './balance-lib';
import { heroOrder } from '../src';

declare const console: { log(...a: unknown[]): void };
declare const performance: { now(): number };

export function main(args: string[]): number {
  const cfg: BalanceConfig = { ...DEFAULT_CONFIG };
  let ids: readonly string[] = heroOrder;
  for (let i = 0; i < args.length; i++) {
    const v = args[i + 1];
    if (args[i] === '--seeds' && v) { cfg.seeds = Number(v); i++; }
    else if (args[i] === '--battles' && v) { cfg.randomBattles = Number(v); i++; }
    else if (args[i] === '--level' && v) { cfg.level = Number(v); i++; }
    else if (args[i] === '--only' && v) { ids = v.split(','); i++; }
  }
  const t0 = performance.now();
  const rep = runBalance(cfg, ids);
  console.log(formatReport(rep));
  console.log(`\nXong trong ${((performance.now() - t0) / 1000).toFixed(1)} giây.`);
  return 0;
}
