// In bảng đo Linh Thú. Cách đo ở scripts/pet-lib.ts, số chốt ở $balance của pets.json.
//   node scripts/run.mjs scripts/pet.ts            nguồn, sao theo ngày, lực chiến (nhanh)
//   node scripts/run.mjs scripts/pet.ts --sim 8    thêm phần giá trị trong trận (8 hạt giống mỗi đội, chậm)
//   node scripts/run.mjs scripts/pet.ts --win      thêm điểm thắng khi chỉ một bên có Linh Thú
//   node scripts/run.mjs scripts/pet.ts --pet ho_bao
import { petAtk, unitStats } from '@nxt/sim';
import { content, petData, petPower } from '../src';
import { teamAt, f2pDayMaxStar, f2pShardsPerDay, foodToLevel, formatPetRows, goldToLevel, nestFoodByDay, PET_F2P_SOURCES, PET_SAMPLES, PET_TEAMS, petRow, petShare, powerShare } from './pet-lib';

declare const console: { log(...a: unknown[]): void };

export function main(args: string[]): number {
  const arg = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const seeds = Number(arg('--sim') ?? 0);
  const only = arg('--pet');
  const ids = only ? [only] : petData.order;
  console.log(`Nguồn đề xuất ${JSON.stringify(PET_F2P_SOURCES)}: ${f2pShardsPerDay().toFixed(2)} mảnh con đang mang mỗi ngày, đủ ${petData.maxStar} sao ngày ${f2pDayMaxStar()}`);
  for (const s of PET_SAMPLES) {
    console.log(`ngày ${s.day}: tướng cấp ${s.level}, Linh Thú ${s.petStar} sao cấp ${s.petLevel}; Linh Thực cần ${foodToLevel(s.petLevel)}, Ổ sinh ${nestFoodByDay(s.day)}; vàng ${goldToLevel(s.petLevel)}`);
  }
  for (const id of ids) {
    console.log(`${id.padEnd(18)} ${PET_SAMPLES.map(s => `ngày ${s.day} lực ${petPower(id, s.petLevel, s.petStar)} (${(PET_TEAMS.reduce((a, t) => a + powerShare(id, s, t), 0) / PET_TEAMS.length * 100).toFixed(1)}%)`).join('  ')}`);
  }
  for (const s of PET_SAMPLES) {
    const team = teamAt(s, 'ssr_a');
    const st = team.map(u => unitStats(u, team, content));
    const avg = (k: 'atk' | 'def' | 'hp') => Math.round(st.reduce((a, x) => a + x[k], 0) / st.length);
    console.log(`ngày ${s.day} đội ssr_a trung bình: Công ${avg('atk')}, Thủ ${avg('def')}, Máu ${avg('hp')}; Công Linh Thú ${petData.order.map(id => Math.round(petAtk(petData.pets[id]!, s.petLevel, s.petStar, petData.growth))).join(', ')}`);
  }
  if (args.includes('--detail')) {
    for (const id of ids) for (const s of PET_SAMPLES) for (const t of PET_TEAMS) {
      const r = petShare(id, s, t, Math.max(1, seeds));
      console.log(`${id} ngày ${s.day} ${t}: ${(r.share * 100).toFixed(1)}%, sát thương ${Math.round(r.dmg)}, hồi ${Math.round(r.heal)}, khiên dùng ${Math.round(r.shield)}, đội ${Math.round(r.team)}, ${r.casts.toFixed(1)} lần, ${r.duration.toFixed(1)} giây`);
    }
    return 0;
  }
  if (seeds > 0) {
    const rows = ids.flatMap(id => PET_SAMPLES.map(s => petRow(id, s, seeds, PET_TEAMS, args.includes('--win'))));
    console.log(formatPetRows(rows));
  }
  return 0;
}
