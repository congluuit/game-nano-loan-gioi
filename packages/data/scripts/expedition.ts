// In bảng thu nhập Đi Công Tác theo chương: pnpm --filter @nxt/data expedition
//   Một ngày chơi đều (expedition-lib: 3 ô x 8 giờ), không đủ và đủ yêu cầu: vàng, kinh nghiệm quy ra giờ treo máy cùng ải, vật
//   liệu một ngày so với treo máy 24 giờ; rồi thưởng từng mẫu ở ải mở cho 2, 4, 8 giờ.
import { expeditionData, expeditionReward, MAX_STAGE, unlockData } from '../src';
import { DAY_SLOT_HOURS, expeditionDay, idleDayMaterials, sampleStages, TARGET_IDLE_HOURS } from './expedition-lib';

declare const console: { log(...a: unknown[]): void };

const n1 = (x: number) => (Math.round(x * 10) / 10).toString();
const big = (x: number) => Math.round(x).toLocaleString('vi-VN');

export function main(): number {
  const d = expeditionData;
  const open = unlockData.features.find(f => f.id === d.feature)?.stage ?? 1;
  console.log(`Đi Công Tác: một ngày ${DAY_SLOT_HOURS} giờ-ô (3 ô x 8 giờ), mục tiêu vàng và kinh nghiệm ${TARGET_IDLE_HOURS.miss.join(' đến ')} giờ ` +
    `treo máy khi không đủ yêu cầu, ${TARGET_IDLE_HOURS.met.join(' đến ')} giờ khi đủ (metMult ${d.metMult}).`);
  for (const stage of sampleStages(open, MAX_STAGE)) {
    const miss = expeditionDay(stage, false, d), met = expeditionDay(stage, true, d);
    const idle = idleDayMaterials(stage);
    const mats = Object.keys(met.items).filter(id => id !== 'vang' && id !== 'kinhnghiem')
      .map(id => `${id} ${n1(miss.items[id] ?? 0)}/${n1(met.items[id] ?? 0)}${idle[id] ? ` (treo 24 giờ ${n1(idle[id]!)})` : ''}`);
    console.log(`  ải ${stage}: vàng ${big(miss.items['vang'] ?? 0)}/${big(met.items['vang'] ?? 0)} (${n1(miss.goldHours)}/${n1(met.goldHours)} giờ), ` +
      `kinh nghiệm ${big(miss.items['kinhnghiem'] ?? 0)}/${big(met.items['kinhnghiem'] ?? 0)} (${n1(miss.expHours)}/${n1(met.expHours)} giờ); ${mats.join(', ')}`);
  }
  console.log(`Thưởng từng mẫu ở ải ${open} (không đủ / đủ yêu cầu):`);
  for (const m of d.missions) {
    const cells = d.durations.map(x => {
      const a = expeditionReward(m, x.hours, open, false, d), b = expeditionReward(m, x.hours, open, true, d);
      const show = (r: typeof a) => r.map(y => `${y.item} ${y.qty}`).join(' ');
      return `${x.hours} giờ: ${show(a)} / ${show(b)}`;
    });
    console.log(`  ${m.id} (${m.heroes} tướng): ${cells.join('; ')}`);
  }
  console.log(`Đổi đơn: ${d.refresh.free} lần miễn phí, sau đó ${d.refresh.gem.join(', ')} kim cương.`);
  return 0;
}
