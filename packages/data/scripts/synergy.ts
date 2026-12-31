// Bảng cân bằng thưởng phe: pnpm --filter @nxt/data exec node scripts/run.mjs scripts/synergy.ts [--samples N] [--level L] [--star S] [--arena] [--mm]
//   mặc định: mỗi phe, đội đơn phe SSR gặp đội trộn SSR, tỷ lệ thắng có và không có thưởng phe.
//   --mm: thêm bảng phe gặp phe.
import { monoVsMixed, monoVsMono } from './synergy-lib';

declare const console: { log(...a: unknown[]): void };
const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(4);

export function main(args: string[]): number {
  let samples = 40, level = 80, star = 5, arena = false, mm = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--samples') samples = Number(args[++i]);
    else if (args[i] === '--level') level = Number(args[++i]);
    else if (args[i] === '--star') star = Number(args[++i]);
    else if (args[i] === '--arena') arena = true;
    else if (args[i] === '--mm') mm = true;
  }
  const o = { level, star, arena };
  console.log(`cấp ${level}, ${star} sao, ${samples} mẫu, ${arena ? 'luật Đấu trường' : 'luật chiến dịch'}`);
  console.log('phe        có thưởng  không thưởng');
  for (const r of monoVsMixed(samples, o)) console.log(`${r.faction.padEnd(10)} ${pct(r.on)}       ${pct(r.off)}`);
  if (mm) {
    const t = monoVsMono(Math.max(8, samples >> 1), o);
    const fs = Object.keys(t);
    console.log(`\n${''.padEnd(10)}${fs.map(f => f.padStart(9)).join('')}`);
    for (const a of fs) console.log(`${a.padEnd(10)}${fs.map(b => (a === b ? '   -' : pct(t[a]![b]!)).padStart(9)).join('')}`);
  }
  return 0;
}
