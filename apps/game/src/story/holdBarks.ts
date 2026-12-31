// Câu thoại khi cận chiến đứng hàng sau giữ hậu (luật ở packages/sim/src/battle/movement.ts hàm hold).
// Mục đích: người chơi hiểu tướng đứng yên là cố ý, không phải kẹt. Câu chung cho mọi tướng, xưng "tôi" nên ai nói cũng hợp.
// start: lúc bắt đầu giữ; wait: giữ đã lâu, sắp hết giờ; còn lại theo lý do thôi giữ (SimUnit.holdEnd).
import type { HoldEnd } from '@nxt/sim';

export type HoldBarkKind = 'start' | 'wait' | HoldEnd;

export const HOLD_BARKS: Record<HoldBarkKind, string[]> = {
  start: [
    'Tôi giữ hậu. Đứa nào lẻn ra sau là ăn đòn.',
    'Hàng trên cứ đánh, tôi trực ca sau.',
    'Không phải lười đâu, đây là chiến thuật giữ hậu.',
    'Sếp xếp tôi đứng sau thì tôi canh nhà.',
    'Quân dự bị đây. Lương vẫn tính đủ nhé.',
    'Địch tới gần tôi mới ra tay. Phong độ là thế.'
  ],
  wait: [
    'Chưa ai dám vào à? Thêm vài giây nữa tôi tự lên.',
    'Giữ hậu mười giây mà dài như ca trực đêm.',
    'Đứng mỏi chân rồi. Sắp hết giờ canh.',
    'Không ai lẻn vào thì lát nữa tôi đi tìm.'
  ],
  near: [
    'Vào tận đây à? Mời ăn đòn!',
    'Bắt được một đứa lẻn ra sau!',
    'Đã bảo đứng sau có người canh rồi mà.'
  ],
  fallen: [
    'Phía trước ngã rồi, để tôi lên thay!',
    'Đồng đội nằm rồi, tới lượt tôi!',
    'Có chỗ trống phía trước, tôi lấp!'
  ],
  clear: [
    'Không ai lao tới thì tôi lao tới!',
    'Địch toàn đứng xa, canh làm gì nữa. Lên!',
    'Hết người để chặn, đi đánh thôi!'
  ],
  time: [
    'Hết giờ giữ hậu, xông lên!',
    'Canh đủ mười giây rồi, giờ tới lượt tôi!',
    'Đứng chán rồi, lên thôi!'
  ]
};

const turn = new Map<HoldBarkKind, number>();

/** Câu kế tiếp của loại kind, xoay vòng để hai trận liền không nghe lại câu cũ. */
export function nextHoldBark(kind: HoldBarkKind): string {
  const list = HOLD_BARKS[kind];
  const i = turn.get(kind) ?? 0;
  turn.set(kind, i + 1);
  return list[i % list.length]!;
}
