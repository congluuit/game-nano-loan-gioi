// Sáu tư thế rảnh ở Khu Tập Thể, dùng chung cho mọi rig. Bộ xương nào cũng cao 460 nên chỉ chỗ ngồi khác nhau: ba dáng
// ngồi (sit, meal, doze) để hông ở độ cao cũ, nơi vẽ hạ cả con rối xuống ghế theo Puppet.hipHeight (components/dorm/actor.ts).
// Cẳng tay luôn dùng bend (góc khuỷu tuyệt đối) kèm hold, để tướng nghỉ gập tay kiểu nào vào dáng cũng như nhau và lặp không giật.
import type { AnimDef } from '../types';
import { k } from '../animKit';

const SEAT = {
  frontLeg: { rot: [k(0, -66), k(1.2, -62), k(2.4, -66)] },
  backLeg: { rot: [k(0, -54), k(1.2, -57), k(2.4, -54)] }
} satisfies AnimDef['bones'];
const FRONT = [k(0, 1), k(9, 1)];
const LAG = { head: 0.1, frontFore: 0.06, backFore: 0.08 };

export const CHORE_ANIMS = {
  // Ngồi nghỉ, hai tay đặt đùi, đầu ngó quanh.
  dorm_sit: {
    duration: 4.8, loop: true, hold: true, lag: LAG,
    bones: {
      torso: { rot: [k(0, -3), k(2.4, -5), k(4.8, -3)], sy: [k(0, 1), k(1.2, 1.025), k(2.4, 1), k(3.6, 1.025), k(4.8, 1)] },
      head: { rot: [k(0, 2), k(1.4, 5), k(2.4, -6), k(3.6, -4), k(4.8, 2)] },
      frontArm: { rot: [k(0, -24), k(2.4, -28), k(4.8, -24)] }, frontFore: { bend: [k(0, -38), k(2.4, -34), k(4.8, -38)] },
      backArm: { rot: [k(0, -22), k(2.4, -18), k(4.8, -22)] }, backFore: { bend: [k(0, -40), k(4.8, -40)] },
      frontLeg: { rot: [k(0, -66), k(1.2, -58), k(2.4, -66), k(3.6, -60), k(4.8, -66)] },
      backLeg: { rot: [k(0, -54), k(1.2, -60), k(2.4, -54), k(3.6, -59), k(4.8, -54)] }
    }
  },
  // Bưng bát lên miệng và hai miếng, hạ xuống nhai.
  dorm_meal: {
    duration: 2.4, loop: true, hold: true, lag: LAG,
    bones: {
      ...SEAT,
      torso: { rot: [k(0, 2), k(0.6, 6), k(1.3, 5), k(1.8, 0), k(2.4, 2)] },
      head: { rot: [k(0, 0), k(0.5, 10), k(0.7, 5), k(0.95, 11), k(1.2, 5), k(1.7, -4), k(2.0, -1), k(2.4, 0)] },
      frontArm: { rot: [k(0, -38), k(0.5, -48), k(1.2, -46), k(1.7, -38), k(2.4, -38)], front: FRONT },
      frontFore: { bend: [k(0, -92), k(0.5, -128), k(1.2, -126), k(1.7, -92), k(2.4, -92)] },
      backArm: { rot: [k(0, -40), k(0.5, -66), k(0.7, -58), k(0.95, -67), k(1.2, -58), k(1.7, -40), k(2.4, -40)] },
      backFore: { bend: [k(0, -90), k(0.5, -118), k(0.7, -100), k(0.95, -118), k(1.2, -100), k(1.7, -90), k(2.4, -90)] }
    }
  },
  // Gục dần, giật mình ngẩng lên rồi lại gục.
  dorm_doze: {
    duration: 4.8, loop: true, hold: true, lag: LAG,
    bones: {
      ...SEAT,
      frontLeg: { rot: [k(0, -66), k(4.8, -66)] }, backLeg: { rot: [k(0, -54), k(4.8, -54)] },
      torso: { rot: [k(0, 2), k(3.2, 13), k(3.7, 14), k(4.0, 0, 'out'), k(4.8, 2)], sy: [k(0, 1), k(1.2, 1.03), k(2.4, 0.99), k(3.4, 1.02), k(4.8, 1)] },
      head: { rot: [k(0, 6), k(1.4, 18), k(2.0, 15), k(3.2, 30), k(3.7, 31), k(4.0, -6, 'out'), k(4.4, 2), k(4.8, 6)] },
      frontArm: { rot: [k(0, -18), k(3.6, -10), k(4.0, -24), k(4.8, -18)] }, frontFore: { bend: [k(0, -46), k(4.8, -46)] },
      backArm: { rot: [k(0, -16), k(3.6, -8), k(4.0, -22), k(4.8, -16)] }, backFore: { bend: [k(0, -50), k(4.8, -50)] }
    }
  },
  // Quét ra trước rồi kéo về, hông lắc theo.
  dorm_sweep: {
    duration: 1.5, loop: true, hold: true, lag: LAG,
    bones: {
      root: { x: [k(0, -4), k(0.65, 6), k(1.5, -4)] },
      torso: { rot: [k(0, 5), k(0.65, 13), k(1.5, 5)] },
      head: { rot: [k(0, 4), k(0.65, 0), k(1.5, 4)] },
      frontArm: { rot: [k(0, -12), k(0.65, -52), k(1.5, -12)], front: FRONT }, frontFore: { bend: [k(0, -62), k(0.65, -34), k(1.5, -62)] },
      backArm: { rot: [k(0, -30), k(0.65, -62), k(1.5, -30)] }, backFore: { bend: [k(0, -78), k(0.65, -56), k(1.5, -78)] },
      frontLeg: { rot: [k(0, -10), k(0.65, -16), k(1.5, -10)] }, backLeg: { rot: [k(0, 10), k(0.65, 16), k(1.5, 10)] }
    }
  },
  // Nghiêng bình tưới, đưa qua lại dọc luống.
  dorm_water: {
    duration: 3.2, loop: true, hold: true, lag: LAG,
    bones: {
      torso: { rot: [k(0, 3), k(0.6, 11), k(2.5, 12), k(3.2, 3)] },
      head: { rot: [k(0, 2), k(0.6, 8), k(1.5, 5), k(2.5, 8), k(3.2, 2)] },
      frontArm: { rot: [k(0, -34), k(0.6, -56), k(1.2, -48), k(1.9, -58), k(2.5, -50), k(3.2, -34)], front: FRONT },
      frontFore: { bend: [k(0, -40), k(0.6, -24), k(2.5, -24), k(3.2, -40)] },
      backArm: { rot: [k(0, 14), k(1.6, 20), k(3.2, 14)] }, backFore: { bend: [k(0, -70), k(3.2, -70)] },
      frontLeg: { rot: [k(0, -6), k(3.2, -6)] }, backLeg: { rot: [k(0, 8), k(3.2, 8)] }
    }
  },
  // Cuốn tạ: gồng lên, giữ một nhịp, hạ chậm.
  dorm_lift: {
    duration: 2.2, loop: true, hold: true, lag: { head: 0.08 },
    bones: {
      root: { sy: [k(0, 1), k(0.25, 0.97), k(0.8, 1.02), k(1.2, 1.02), k(2.2, 1)] },
      torso: { rot: [k(0, 2), k(0.25, 7), k(0.8, -8), k(1.2, -9), k(2.2, 2)] },
      head: { rot: [k(0, 0), k(0.25, 5), k(0.8, -7), k(1.2, -5), k(2.2, 0)] },
      frontArm: { rot: [k(0, 2), k(0.25, 8), k(0.8, -34), k(1.2, -36), k(2.2, 2)], front: FRONT },
      frontFore: { bend: [k(0, -18), k(0.25, -14), k(0.8, -122), k(1.2, -126), k(2.2, -18)] },
      backArm: { rot: [k(0, 26), k(0.8, 32), k(2.2, 26)] }, backFore: { bend: [k(0, -86), k(2.2, -86)] },
      frontLeg: { rot: [k(0, -13), k(2.2, -13)] }, backLeg: { rot: [k(0, 13), k(2.2, 13)] }
    }
  }
} satisfies Record<string, AnimDef>;

export type ChoreName = keyof typeof CHORE_ANIMS;
export const CHORES = Object.keys(CHORE_ANIMS) as ChoreName[];
