// Lượt Mê Cung mở trước đây (không có season) và bể di vật Giải Cân Não phải ra y như cũ: dấu băm chụp từ bản trước khi thêm
// ô Sự Kiện và tầng mùa. Đổi dấu băm là làm hỏng lượt đang chơi dở của người chơi.
import { hashSeed } from '@nxt/sim';
import { expect, it } from 'vitest';
import { duelRelics, mazeBattleModifiers, mazeCampOffer, mazeData, mazeEnemy, mazeFloor, mazeMerchantOffer, mazeNodeReward, mazeRelicOffer } from '../src';

const mark = (x: unknown) => hashSeed(JSON.stringify(x));

it('lượt cũ: bản đồ, địch, lựa chọn, thưởng không đổi', () => {
  const out: unknown[] = [];
  for (const seed of [7, 777, 123456, 4000000001]) {
    for (let f = 0; f < mazeData.floors; f++) {
      const { nodes } = mazeFloor(seed, f);
      out.push(nodes);
      for (const n of nodes) {
        out.push(mazeEnemy(seed, n.id, 135000), mazeBattleModifiers(seed, n.id, ['xuong_rong']), mazeRelicOffer(seed, n.id, ['ca_phe_den']));
        out.push(mazeCampOffer(seed, n.id, 135000, ['lu_bo']), mazeMerchantOffer(seed, n.id, 135000, ['ca_phe_den'], ['lu_bo']), mazeNodeReward(n.kind, f));
      }
    }
  }
  expect(mazeData.floors).toBe(3);
  expect(mark(out)).toBe(2209759236);
});

it('Giải Cân Não: bảng di vật không đổi', () => {
  expect(mark(duelRelics.relics)).toBe(3330348842);
});
