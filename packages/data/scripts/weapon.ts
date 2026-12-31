// In bảng đo Binh Khí Bản Mệnh. Cách đo ở scripts/weapon-lib.ts, số chốt ở $comment của weapons.json.
//   pnpm --filter @nxt/data weapon               lực chiến mọi SSR, UR (nhanh)
//   pnpm --filter @nxt/data weapon --sim 16      thêm trận +30 so với lên một sao (16 hạt giống, chậm)
//   pnpm --filter @nxt/data weapon --stats       thêm cột trận +30 chỉ chỉ số (bỏ nội tại)
//   pnpm --filter @nxt/data weapon --hero lu_bo  chỉ một tướng
import { weaponCostRange, weaponData, weaponEffect } from '../src';
import { bonusLine, formatRows, WEAPON_HEROES, weaponRow } from './weapon-lib';

declare const console: { log(...a: unknown[]): void };

export function main(args: string[]): number {
  const arg = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const seeds = Number(arg('--sim') ?? 0);
  const only = arg('--hero');
  const ids = only ? [only] : WEAPON_HEROES;
  console.log('Chỉ số +30 theo vai:');
  for (const role of Object.keys(weaponData.roles)) console.log(`  ${role.padEnd(9)} ${bonusLine(weaponEffect('', role, weaponData.maxLevel).bonus)}`);
  const total = weaponCostRange(0, weaponData.maxLevel);
  const unlock = weaponData.unlockCost.find(r => r.item === weaponData.material)!.qty;
  const mat = total.find(r => r.item === weaponData.material)!.qty;
  console.log(`Giá: mở ${unlock}, +0 lên +30 ${mat} (tổng ${unlock + mat}) ${weaponData.material}; vàng +0 lên +30 ${total.find(r => r.item === 'vang')!.qty}`);
  for (const m of weaponData.milestones) console.log(`  tới +${m}: ${unlock + weaponCostRange(0, m).find(r => r.item === weaponData.material)!.qty}`);
  const rows = ids.map(id => weaponRow(id, seeds, args.includes('--stats')));
  console.log(formatRows(rows));
  const worst = rows.reduce((a, r) => Math.max(a, ...r.power), 0);
  console.log(`lực chiến +30 cao nhất x${worst.toFixed(3)} (ngưỡng x1.15)`);
  return 0;
}
