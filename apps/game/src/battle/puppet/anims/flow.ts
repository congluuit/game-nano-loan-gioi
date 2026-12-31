// Nhịp đánh thường. Người dùng thấy đòn thường còn một màu: ba kiểu luân phiên nhưng mỗi kiểu là
// một nhát rời, đánh xong về đứng im rồi lại ra nhát khác, không có gì xen giữa. Game khác lồng động tác nhỏ giữa các đòn
// (đổi chân, vẩy vũ khí, thủ thế) nên nhân vật sống hơn. File này là dữ liệu cho phần đó, máy ở Puppet.ts:
//  - FIGHT_IDLE: thế thủ theo loại vũ khí, thay idle thở đều trong lúc đang giao chiến (vài giây sau đòn gần nhất).
//  - BREAKS: động tác xen sau một đòn thường. link là nhịp nối ngắn giữa các đòn của một combo (đổi chân, vẩy vũ khí); emote
//    là động tác có tính cách sau đòn kết combo (quệt mũi, bẻ khớp tay, vác vũ khí lên vai). Đòn kế tới sớm thì cắt ngang có
//    trộn tư thế, nên không làm lệch mốc chạm.
//  - BASIC_FLOW: tướng chưa có ba kiểu đòn thường riêng (R, SR dùng animation lõi) thì đòn thường đi theo combo ba nhịp này
//    thay vì lặp một nhát. Kiểu trúng đòn, vệt, đạn vẫn suy theo tên gốc (like).
// Quy ước góc như đầu anims.ts. Mọi animation không lặp ở đây bắt đầu và kết thúc ở tư thế nghỉ.
import type { AnimDef, BoneName, Key } from '../types';
import { front, k, LAG } from '../animKit';
import { smoothKeys } from '../motion';

/** Loại vũ khí của rig (Puppet.weaponClass): tay không, một tay (kiếm, đao, quạt), cán dài hai tay, cung. */
export type WeaponClass = 'bare' | 'one' | 'two' | 'bow';

export const FLOW_ANIMS = {
  // Thế thủ (lặp)
  // Tay không: nhún như võ sĩ, hai nắm đấm che trước ngực.
  fight_bare: {
    duration: 0.72, loop: true, lag: { head: 0.05 },
    bones: {
      root: { y: [k(0, 0), k(0.18, -7), k(0.36, 0), k(0.54, -7), k(0.72, 0)], x: [k(0, 0), k(0.36, 3), k(0.72, 0)] },
      torso: { rot: [k(0, 5), k(0.36, 8), k(0.72, 5)] },
      head: { rot: [k(0, -3), k(0.36, -5), k(0.72, -3)] },
      frontArm: { rot: [k(0, -42), k(0.36, -48), k(0.72, -42)] },
      frontFore: { rot: [k(0, -58), k(0.36, -64), k(0.72, -58)] },
      backArm: { rot: [k(0, -30), k(0.36, -24), k(0.72, -30)] },
      backFore: { rot: [k(0, -66), k(0.36, -60), k(0.72, -66)] },
      frontLeg: { rot: [k(0, -8), k(0.72, -8)] },
      backLeg: { rot: [k(0, 8), k(0.72, 8)] }
    }
  },
  // Một tay: vũ khí chĩa chếch về phía địch, người hơi khom, nhún nhẹ.
  fight_one: {
    duration: 0.9, loop: true, lag: { head: 0.06 },
    bones: {
      root: { y: [k(0, 0), k(0.45, -4), k(0.9, 0)] },
      torso: { rot: [k(0, 5), k(0.45, 7), k(0.9, 5)] },
      head: { rot: [k(0, -3), k(0.45, -4), k(0.9, -3)] },
      frontArm: { rot: [k(0, -24), k(0.45, -28), k(0.9, -24)] },
      weapon: { aim: [k(0, 22), k(0.45, 27), k(0.9, 22)] },
      backArm: { rot: [k(0, 14), k(0.45, 18), k(0.9, 14)] },
      backFore: { rot: [k(0, -24), k(0.45, -28), k(0.9, -24)] },
      frontLeg: { rot: [k(0, -9), k(0.9, -9)] },
      backLeg: { rot: [k(0, 9), k(0.9, 9)] }
    }
  },
  // Cán dài: hai tay nắm cán, mũi chúc về trước, xuống tấn.
  fight_two: {
    duration: 1.0, loop: true, lag: { head: 0.06 },
    grip2: [k(0, 1), k(1.0, 1)],
    bones: {
      root: { y: [k(0, 2), k(0.5, -2), k(1.0, 2)] },
      torso: { rot: [k(0, 7), k(0.5, 9), k(1.0, 7)] },
      head: { rot: [k(0, -4), k(0.5, -5), k(1.0, -4)] },
      frontArm: { rot: [k(0, -14), k(0.5, -18), k(1.0, -14)] },
      weapon: { aim: [k(0, 34), k(0.5, 39), k(1.0, 34)] },
      frontLeg: { rot: [k(0, -12), k(1.0, -12)] },
      backLeg: { rot: [k(0, 11), k(1.0, 11)] }
    }
  },
  // Cung: tay cầm cung đưa ra trước, tay kia chờ cạnh hông.
  fight_bow: {
    duration: 1.0, loop: true, lag: { head: 0.06 },
    bones: {
      root: { y: [k(0, 0), k(0.5, -3), k(1.0, 0)] },
      torso: { rot: [k(0, 3), k(0.5, 5), k(1.0, 3)] },
      frontArm: { rot: [k(0, -30), k(0.5, -34), k(1.0, -30)] },
      weapon: { aim: [k(0, 8), k(0.5, 12), k(1.0, 8)] },
      backArm: { rot: [k(0, 10), k(0.5, 6), k(1.0, 10)] },
      backFore: { rot: [k(0, -30), k(0.5, -36), k(1.0, -30)] },
      frontLeg: { rot: [k(0, -7), k(1.0, -7)] },
      backLeg: { rot: [k(0, 7), k(1.0, 7)] }
    }
  },

  // Nhịp nối (ngắn, giữa các đòn của combo)
  // Đổi chân: lùi nửa bước rồi nhún tới, dùng cho mọi loại vũ khí.
  brk_shuffle: {
    duration: 0.42, loop: false, lag: { head: 0.04 },
    bones: {
      root: { x: [k(0, 0), k(0.14, -9, 'out'), k(0.3, 4), k(0.42, 0)], y: [k(0, 0), k(0.08, -7, 'out'), k(0.16, 0, 'in'), k(0.24, -5, 'out'), k(0.32, 0, 'in'), k(0.42, 0)] },
      torso: { rot: [k(0, 0), k(0.14, -4), k(0.3, 6), k(0.42, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.1, 12), k(0.26, -14), k(0.42, 0)] },
      backLeg: { rot: [k(0, 0), k(0.1, -10), k(0.26, 12), k(0.42, 0)] },
      backArm: { rot: [k(0, 0), k(0.14, -18), k(0.3, 10), k(0.42, 0)] }
    }
  },
  // Lắc vai nhún người: trọng tâm dồn qua lại, đầu lách một cái như né.
  brk_weave: {
    duration: 0.46, loop: false, lag: { head: 0.05 },
    bones: {
      root: { y: [k(0, 0), k(0.16, 9, 'out'), k(0.32, -4), k(0.46, 0)], x: [k(0, 0), k(0.16, -5), k(0.32, 5), k(0.46, 0)] },
      torso: { rot: [k(0, 0), k(0.16, 14, 'out'), k(0.32, -4), k(0.46, 0)] },
      head: { rot: [k(0, 0), k(0.16, 10), k(0.32, -6), k(0.46, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.16, -12), k(0.46, 0)], knee: [k(0, 0), k(0.16, 26), k(0.46, 0)] },
      backLeg: { rot: [k(0, 0), k(0.16, 10), k(0.46, 0)], knee: [k(0, 0), k(0.16, 22), k(0.46, 0)] },
      backArm: { rot: [k(0, 0), k(0.16, -30), k(0.46, 0)] },
      backFore: { rot: [k(0, 0), k(0.16, -40), k(0.46, 0)] }
    }
  },
  // Vẩy vũ khí: hất mũi vũ khí chúc xuống trước một cái dứt khoát như vẩy máu, rồi thu về.
  brk_flick: {
    duration: 0.44, loop: false, lag: LAG,
    bones: {
      torso: { rot: [k(0, 0), k(0.1, -4), k(0.18, 6, 'in'), k(0.44, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -46, 'out'), k(0.18, -16, 'in'), k(0.3, -14), k(0.44, 0)] },
      weapon: { aim: [k(0, 0), k(0.1, -24, 'out'), k(0.18, 74, 'in'), k(0.3, 66), k(0.44, 0)] },
      head: { rot: [k(0, 0), k(0.18, 4), k(0.44, 0)] }
    }
  },
  // Xoay vũ khí một vòng trong tay (kiếm, đao, quạt quay quanh chuôi; cán dài quay quanh giữa cán).
  brk_twirl: {
    duration: 0.52, loop: false, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.2, -4), k(0.52, 0)] },
      torso: { rot: [k(0, 0), k(0.2, -5), k(0.4, 3), k(0.52, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -52, 'out'), k(0.4, -48), k(0.52, 0)], front: front(0.04, 0.48) },
      weapon: {
        aim: [k(0, 0), k(0.1, -10), k(0.4, -10), k(0.52, 0)],
        spin: [k(0, 0), k(0.08, 0), k(0.4, 360, 'linear'), k(0.52, 360)]
      },
      head: { rot: [k(0, 0), k(0.2, -5), k(0.52, 0)] }
    }
  },
  // Thu vũ khí về thủ: lùi nửa bước, dựng vũ khí che trước người rồi hạ xuống.
  brk_guard: {
    duration: 0.5, loop: false, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.16, -10, 'out'), k(0.36, -6), k(0.5, 0)] },
      torso: { rot: [k(0, 0), k(0.16, -7), k(0.36, -3), k(0.5, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, -70, 'out'), k(0.36, -64), k(0.5, 0)], front: front(0.05, 0.46) },
      weapon: { aim: [k(0, 0), k(0.16, -34, 'out'), k(0.36, -28), k(0.5, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.16, 10), k(0.5, 0)] },
      backLeg: { rot: [k(0, 0), k(0.16, -8), k(0.5, 0)] }
    }
  },

  // Động tác có tính cách (sau đòn kết combo)
  // Tay không: bẻ khớp tay, hai nắm đấm chụm trước ngực ấn hai nhịp.
  brk_knuckle: {
    duration: 0.78, loop: false, lag: { head: 0.05 },
    bones: {
      torso: { rot: [k(0, 0), k(0.18, -4), k(0.6, -4), k(0.78, 0)], sy: [k(0, 1), k(0.3, 1.03), k(0.44, 1), k(0.56, 1.03), k(0.78, 1)] },
      head: { rot: [k(0, 0), k(0.18, 6), k(0.36, -6), k(0.56, 6), k(0.78, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, -38, 'out'), k(0.6, -38), k(0.78, 0)], front: front(0.06, 0.72) },
      frontFore: { bend: [k(0, 0), k(0.18, -128, 'out'), k(0.3, -118), k(0.42, -130), k(0.54, -118), k(0.6, -128), k(0.78, 0)] },
      backArm: { rot: [k(0, 0), k(0.18, -44, 'out'), k(0.6, -44), k(0.78, 0)] },
      backFore: { bend: [k(0, 0), k(0.18, -124, 'out'), k(0.3, -134), k(0.42, -122), k(0.54, -134), k(0.6, -124), k(0.78, 0)] }
    }
  },
  // Tay không: quệt mũi bằng ngón cái rồi hất tay xuống, hất cằm thách.
  brk_wipe: {
    duration: 0.7, loop: false, lag: { head: 0.04 },
    bones: {
      torso: { rot: [k(0, 0), k(0.2, -6), k(0.44, -8), k(0.7, 0)] },
      head: { rot: [k(0, 0), k(0.2, 6), k(0.32, -4), k(0.44, -12, 'out'), k(0.58, -10), k(0.7, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, -64, 'out'), k(0.32, -70), k(0.44, 10, 'in'), k(0.7, 0)] },
      backFore: { bend: [k(0, 0), k(0.2, -150, 'out'), k(0.32, -146), k(0.44, -30, 'in'), k(0.7, 0)] },
      frontArm: { rot: [k(0, 0), k(0.3, 8), k(0.7, 0)] }
    }
  },
  // Một tay: chĩa vũ khí vào địch, hất cằm, giữ một nhịp.
  brk_point: {
    duration: 0.72, loop: false, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.2, 5), k(0.52, 5), k(0.72, 0)] },
      torso: { rot: [k(0, 0), k(0.2, 6), k(0.52, 4), k(0.72, 0)] },
      head: { rot: [k(0, 0), k(0.2, -8, 'out'), k(0.36, -4), k(0.52, -8), k(0.72, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, -58, 'out'), k(0.52, -54), k(0.72, 0)], front: front(0.05, 0.66) },
      weapon: { aim: [k(0, 0), k(0.2, 62, 'out'), k(0.36, 56), k(0.52, 62), k(0.72, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, 22), k(0.52, 22), k(0.72, 0)] }
    }
  },
  // Cán dài: múa một vòng trên vai rồi nện đuôi cán xuống đất, người nảy.
  brk_plant: {
    duration: 0.8, loop: false, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.28, -8, 'out'), k(0.44, 5, 'in'), k(0.56, 0), k(0.8, 0)], sy: [k(0, 1), k(0.44, 0.94, 'in'), k(0.58, 1), k(0.8, 1)] },
      torso: { rot: [k(0, 0), k(0.28, -8), k(0.44, 8, 'in'), k(0.62, 3), k(0.8, 0)] },
      head: { rot: [k(0, 0), k(0.28, -6), k(0.44, 6), k(0.62, -6, 'out'), k(0.8, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -74, 'out'), k(0.3, -70), k(0.44, -22, 'in'), k(0.62, -20), k(0.8, 0)], front: front(0.05, 0.74) },
      weapon: {
        aim: [k(0, 0), k(0.1, -20), k(0.3, -20), k(0.44, 0, 'in'), k(0.8, 0)],
        spin: [k(0, 0), k(0.06, 0), k(0.32, 360, 'linear'), k(0.8, 360)]
      },
      frontLeg: { rot: [k(0, 0), k(0.28, -16), k(0.44, -6), k(0.8, 0)], knee: [k(0, 0), k(0.44, 18, 'in'), k(0.6, 0), k(0.8, 0)] },
      backLeg: { rot: [k(0, 0), k(0.44, 8), k(0.8, 0)] }
    }
  },
  // Vác vũ khí lên vai, ưỡn ngực thở ra một hơi.
  brk_shoulder: {
    duration: 0.82, loop: false, lag: LAG,
    bones: {
      torso: { rot: [k(0, 0), k(0.22, -8, 'out'), k(0.58, -6), k(0.82, 0)], sy: [k(0, 1), k(0.3, 1.04), k(0.58, 1), k(0.82, 1)] },
      head: { rot: [k(0, 0), k(0.22, -10, 'out'), k(0.4, -6), k(0.58, -10), k(0.82, 0)] },
      frontArm: { rot: [k(0, 0), k(0.22, -96, 'out'), k(0.58, -92), k(0.82, 0)], front: front(0.06, 0.76) },
      weapon: { aim: [k(0, 0), k(0.22, -78, 'out'), k(0.58, -74), k(0.82, 0)] },
      backArm: { rot: [k(0, 0), k(0.22, 16), k(0.58, 16), k(0.82, 0)] },
      backFore: { rot: [k(0, 0), k(0.22, -30), k(0.58, -30), k(0.82, 0)] }
    }
  },
  // Cung: với tay ra sau vai như rút tên, đầu ngoái tìm mục tiêu.
  brk_quiver: {
    duration: 0.7, loop: false, lag: { head: 0.05 },
    bones: {
      torso: { rot: [k(0, 0), k(0.2, -6), k(0.5, -4), k(0.7, 0)] },
      head: { rot: [k(0, 0), k(0.2, 8), k(0.4, -8, 'out'), k(0.56, -6), k(0.7, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, -120, 'out'), k(0.42, -112), k(0.56, -30, 'in'), k(0.7, 0)] },
      backFore: { bend: [k(0, 0), k(0.2, -150, 'out'), k(0.42, -146), k(0.56, -60, 'in'), k(0.7, 0)] },
      frontArm: { rot: [k(0, 0), k(0.3, -20), k(0.56, -22), k(0.7, 0)] }
    }
  },

  // Combo ba nhịp cho đòn thường dùng animation lõi
  // Sau slash (chém chéo xuống): hất ngược từ dưới lên, lưỡi đi từ sau hông qua trước mặt.
  slash_rise: {
    duration: 0.55, loop: false, hit: 0.2, lag: LAG, like: 'slash',
    grip2: [k(0, 0), k(0.06, 1), k(0.4, 1), k(0.55, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.1, -5), k(0.2, 12, 'in'), k(0.55, 0)], y: [k(0, 0), k(0.1, 6, 'out'), k(0.2, -8, 'in'), k(0.34, 0), k(0.55, 0)] },
      torso: { rot: [k(0, 0), k(0.1, 12, 'out'), k(0.2, -10, 'in'), k(0.34, -6), k(0.55, 0)] },
      head: { rot: [k(0, 0), k(0.1, 6), k(0.2, -8), k(0.55, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, 24, 'out'), k(0.2, -104, 'in'), k(0.34, -92), k(0.55, 0)], front: front(0.05, 0.5) },
      weapon: { aim: [k(0, 0), k(0.1, 128, 'out'), k(0.2, 58, 'in'), k(0.34, -20), k(0.55, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, -24), k(0.2, 26), k(0.55, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -16), k(0.55, 0)], knee: [k(0, 0), k(0.1, 20), k(0.2, 0), k(0.55, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 12), k(0.55, 0)] }
    }
  },
  // Đòn kết: bước dài tới chém ngang cả thân người, người nhoài theo đà rồi lùi về.
  slash_step: {
    duration: 0.62, loop: false, hit: 0.26, lag: LAG, like: 'slash',
    grip2: [k(0, 0), k(0.14, 0), k(0.19, 1), k(0.46, 1), k(0.62, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.12, -8, 'out'), k(0.26, 26, 'in'), k(0.4, 22), k(0.62, 0)], y: [k(0, 0), k(0.14, -10, 'out'), k(0.26, 2, 'in'), k(0.4, 0), k(0.62, 0)] },
      torso: { rot: [k(0, 0), k(0.12, -12, 'out'), k(0.26, 18, 'in'), k(0.4, 14), k(0.62, 0)] },
      head: { rot: [k(0, 0), k(0.12, -8), k(0.26, 10), k(0.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -150, 'out'), k(0.26, -26, 'in'), k(0.4, -8), k(0.62, 0)], front: front(0.05, 0.56) },
      weapon: { aim: [k(0, 0), k(0.12, -100, 'out'), k(0.26, 104, 'in'), k(0.4, 132), k(0.62, 0)] },
      backArm: { rot: [k(0, 0), k(0.12, 28), k(0.26, -34), k(0.62, 0)] },
      backFore: { rot: [k(0, 0), k(0.12, -24), k(0.26, -10), k(0.62, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.26, -26), k(0.4, -22), k(0.62, 0)] },
      backLeg: { rot: [k(0, 0), k(0.26, 22), k(0.4, 18), k(0.62, 0)] }
    }
  },
  // Sau thrust: hạ thấp người đâm vào tầm chân.
  thrust_low: {
    duration: 0.52, loop: false, hit: 0.22, lag: LAG, like: 'thrust',
    grip2: [k(0, 0), k(0.06, 1), k(0.42, 1), k(0.52, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.12, -8, 'out'), k(0.22, 20, 'in'), k(0.52, 0)], y: [k(0, 0), k(0.12, 10, 'out'), k(0.22, 14, 'in'), k(0.36, 10), k(0.52, 0)] },
      torso: { rot: [k(0, 0), k(0.12, 4), k(0.22, 22, 'in'), k(0.36, 18), k(0.52, 0)] },
      head: { rot: [k(0, 0), k(0.22, -10), k(0.52, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, 30, 'out'), k(0.22, -14, 'in'), k(0.36, -10), k(0.52, 0)], front: front(0.04, 0.48) },
      weapon: {
        aim: [k(0, 0), k(0.12, 82, 'out'), k(0.22, 98, 'in'), k(0.36, 98), k(0.52, 0)],
        slide: [k(0, 0), k(0.12, 0), k(0.22, 0.3, 'in'), k(0.38, 0.3), k(0.52, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.12, -30), k(0.22, 34), k(0.52, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.22, -30), k(0.52, 0)], knee: [k(0, 0), k(0.22, 30), k(0.36, 26), k(0.52, 0)] },
      backLeg: { rot: [k(0, 0), k(0.22, 24), k(0.52, 0)] }
    }
  },
  // Đòn kết: nhảy nhẹ lên rồi đâm chúc xuống từ trên cao.
  thrust_hop: {
    duration: 0.6, loop: false, hit: 0.28, lag: LAG, like: 'thrust',
    grip2: [k(0, 0), k(0.08, 1), k(0.46, 1), k(0.6, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.16, -4), k(0.28, 22, 'in'), k(0.42, 18), k(0.6, 0)], y: [k(0, 0), k(0.06, 6, 'out'), k(0.18, -34, 'out'), k(0.28, 0, 'in'), k(0.6, 0)], sy: [k(0, 1), k(0.06, 0.93), k(0.18, 1.05), k(0.28, 0.92, 'in'), k(0.4, 1), k(0.6, 1)] },
      torso: { rot: [k(0, 0), k(0.18, -10, 'out'), k(0.28, 20, 'in'), k(0.42, 14), k(0.6, 0)] },
      head: { rot: [k(0, 0), k(0.18, -8), k(0.28, 8), k(0.6, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, -40, 'out'), k(0.28, -26, 'in'), k(0.42, -22), k(0.6, 0)], front: front(0.04, 0.54) },
      weapon: {
        aim: [k(0, 0), k(0.18, 60, 'out'), k(0.28, 112, 'in'), k(0.42, 108), k(0.6, 0)],
        slide: [k(0, 0), k(0.18, 0), k(0.28, 0.3, 'in'), k(0.44, 0.3), k(0.6, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.18, -40), k(0.28, 30), k(0.6, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.18, -26), k(0.28, -18), k(0.6, 0)], knee: [k(0, 0), k(0.18, 40), k(0.28, 10), k(0.6, 0)] },
      backLeg: { rot: [k(0, 0), k(0.18, 20), k(0.28, 14), k(0.6, 0)], knee: [k(0, 0), k(0.18, 50), k(0.28, 0), k(0.6, 0)] }
    }
  },
  // Sau punch (đấm thẳng hai tay): móc ngang bằng tay trước, cả thân vặn theo.
  punch_hook: {
    duration: 0.56, loop: false, hit: 0.24, lag: { head: 0.05 }, like: 'punch',
    bones: {
      root: { x: [k(0, 0), k(0.1, -4), k(0.24, 12, 'in'), k(0.38, 8), k(0.56, 0)], y: [k(0, 0), k(0.1, 5), k(0.24, -2), k(0.56, 0)] },
      torso: { rot: [k(0, 0), k(0.1, -12, 'out'), k(0.24, 18, 'in'), k(0.38, 12), k(0.56, 0)] },
      head: { rot: [k(0, 0), k(0.1, -6), k(0.24, 8), k(0.56, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, 26, 'out'), k(0.24, -96, 'in'), k(0.38, -70), k(0.56, 0)], front: front(0.04, 0.5) },
      frontFore: { bend: [k(0, 0), k(0.1, -100, 'out'), k(0.24, -78, 'in'), k(0.38, -100), k(0.56, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, -52, 'out'), k(0.24, -40), k(0.56, 0)] },
      backFore: { bend: [k(0, 0), k(0.1, -128, 'out'), k(0.24, -122), k(0.56, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.24, -16), k(0.56, 0)] },
      backLeg: { rot: [k(0, 0), k(0.24, 12), k(0.56, 0)] }
    }
  },
  // Đòn kết: thụp người rồi bật lên móc hàm bằng tay sau, hai chân rời đất.
  punch_upper: {
    duration: 0.66, loop: false, hit: 0.3, lag: { head: 0.05 }, like: 'punch',
    bones: {
      root: { x: [k(0, 0), k(0.16, 4), k(0.3, 14, 'in'), k(0.46, 10), k(0.66, 0)], y: [k(0, 0), k(0.16, 14, 'out'), k(0.3, -30, 'in'), k(0.4, -22), k(0.52, 0, 'in'), k(0.66, 0)], sy: [k(0, 1), k(0.16, 0.9, 'out'), k(0.3, 1.07, 'in'), k(0.52, 0.94, 'in'), k(0.6, 1), k(0.66, 1)] },
      torso: { rot: [k(0, 0), k(0.16, 16, 'out'), k(0.3, -12, 'in'), k(0.46, -6), k(0.66, 0)] },
      head: { rot: [k(0, 0), k(0.16, 8), k(0.3, -12), k(0.66, 0)] },
      backArm: { rot: [k(0, 0), k(0.16, 22, 'out'), k(0.3, -128, 'in'), k(0.46, -112), k(0.66, 0)] },
      backFore: { bend: [k(0, 0), k(0.16, -110, 'out'), k(0.3, -70, 'in'), k(0.46, -84), k(0.66, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, -44, 'out'), k(0.3, -30), k(0.66, 0)] },
      frontFore: { bend: [k(0, 0), k(0.16, -126, 'out'), k(0.3, -118), k(0.66, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.16, -14), k(0.3, -6), k(0.66, 0)], knee: [k(0, 0), k(0.16, 34), k(0.3, 0), k(0.4, 30), k(0.52, 0), k(0.66, 0)] },
      backLeg: { rot: [k(0, 0), k(0.16, 10), k(0.3, 6), k(0.66, 0)], knee: [k(0, 0), k(0.16, 30), k(0.3, 0), k(0.4, 36), k(0.52, 0), k(0.66, 0)] }
    }
  },
  // Sau cast (niệm chú đẩy bằng tay cầm): tay kia búng ra trước, tay cầm thu về ngực.
  cast_flick: {
    duration: 0.56, loop: false, hit: 0.24, lag: LAG, like: 'cast',
    bones: {
      root: { x: [k(0, 0), k(0.12, -4), k(0.24, 6, 'in'), k(0.56, 0)] },
      torso: { rot: [k(0, 0), k(0.12, -8), k(0.24, 8, 'in'), k(0.56, 0)] },
      head: { rot: [k(0, 0), k(0.12, -8), k(0.24, 4), k(0.56, 0)] },
      backArm: { rot: [k(0, 0), k(0.12, -30, 'out'), k(0.24, -92, 'in'), k(0.38, -84), k(0.56, 0)] },
      backFore: { bend: [k(0, 0), k(0.12, -130, 'out'), k(0.24, -8, 'in'), k(0.38, -14), k(0.56, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -34, 'out'), k(0.38, -30), k(0.56, 0)] },
      weapon: { aim: [k(0, 0), k(0.12, -14), k(0.38, -10), k(0.56, 0)] }
    }
  },
  // Đòn kết: xoay cổ tay vẽ một vòng rồi dậm chân đẩy cả hai tay ra trước.
  cast_push: {
    duration: 0.68, loop: false, hit: 0.32, lag: LAG, like: 'cast',
    bones: {
      root: { x: [k(0, 0), k(0.2, -6, 'out'), k(0.32, 10, 'in'), k(0.46, 8), k(0.68, 0)], y: [k(0, 0), k(0.2, -8, 'out'), k(0.32, 3, 'in'), k(0.46, 0), k(0.68, 0)] },
      torso: { rot: [k(0, 0), k(0.2, -10, 'out'), k(0.32, 12, 'in'), k(0.46, 8), k(0.68, 0)] },
      head: { rot: [k(0, 0), k(0.2, -10), k(0.32, 6), k(0.68, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, -128, 'out'), k(0.32, -86, 'in'), k(0.46, -90), k(0.68, 0)], front: front(0.04, 0.62) },
      weapon: { aim: [k(0, 0), k(0.2, -34, 'out'), k(0.32, 18, 'in'), k(0.46, 12), k(0.68, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, -60, 'out'), k(0.32, -88, 'in'), k(0.46, -84), k(0.68, 0)] },
      backFore: { bend: [k(0, 0), k(0.2, -120, 'out'), k(0.32, -10, 'in'), k(0.46, -16), k(0.68, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -20), k(0.32, -10), k(0.68, 0)], knee: [k(0, 0), k(0.2, 30), k(0.32, 0), k(0.68, 0)] }
    }
  }
  ,
  // Đòn kết combo của tướng tay không
  // Đấm tay kia: tay trước giữ thủ trước ngực, tay sau kéo về hông rồi tống thẳng ra, người vặn theo.
  fist_cross: {
    duration: 0.54, loop: false, hit: 0.24, lag: { head: 0.05 }, like: 'punch',
    bones: {
      root: { x: [k(0, 0), k(0.12, -5, 'out'), k(0.24, 24, 'in'), k(0.38, 18), k(0.54, 0)], y: [k(0, 0), k(0.12, 5), k(0.24, 3), k(0.54, 0)] },
      torso: { rot: [k(0, 0), k(0.12, -12, 'out'), k(0.24, 20, 'in'), k(0.38, 14), k(0.54, 0)] },
      head: { rot: [k(0, 0), k(0.12, 5), k(0.24, -6), k(0.54, 0)] },
      // Vai sau nằm lùi về phía lưng và tay ngắn, nên tay sau không vươn qua khỏi thân được. KHÔNG dời vai để bù (bản thử dời
      // vai 84 px làm bắp tay rời hốc vai, người dùng thấy khớp tay trật ra ngoài): đây là cú móc ngang trước ngực, khuỷu
      // gập, người vặn và sấn tới để nắm đấm ra tới mép trước của thân.
      backArm: { rot: [k(0, 0), k(0.12, 34, 'out'), k(0.24, -78, 'in'), k(0.38, -70), k(0.54, 0)], front: front(0.04, 0.5) },
      backFore: { bend: [k(0, 0), k(0.12, -120, 'out'), k(0.24, -62, 'in'), k(0.38, -70), k(0.54, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -40, 'out'), k(0.38, -36), k(0.54, 0)] },
      frontFore: { bend: [k(0, 0), k(0.12, -126, 'out'), k(0.38, -122), k(0.54, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.24, -18, 'in'), k(0.38, -14), k(0.54, 0)], knee: [k(0, 0), k(0.24, 20), k(0.54, 0)] },
      backLeg: { rot: [k(0, 0), k(0.24, 14, 'in'), k(0.38, 10), k(0.54, 0)] }
    }
  },
  // Song quyền giáng: bật lên giơ hai nắm đấm qua đầu rồi nện cả hai xuống trước mặt (khác hẳn cú móc của fist_cross).
  fist_double: {
    duration: 0.7, loop: false, hit: 0.3, lag: { head: 0.05 }, like: 'punch',
    bones: {
      root: {
        x: [k(0, 0), k(0.16, -8, 'out'), k(0.3, 22, 'in'), k(0.46, 18), k(0.7, 0)],
        y: [k(0, 0), k(0.16, -20, 'out'), k(0.3, 8, 'in'), k(0.46, 4), k(0.7, 0)],
        sy: [k(0, 1), k(0.16, 1.05, 'out'), k(0.3, 0.92, 'in'), k(0.46, 1), k(0.7, 1)]
      },
      torso: { rot: [k(0, 0), k(0.16, -14, 'out'), k(0.3, 22, 'in'), k(0.46, 17), k(0.7, 0)] },
      head: { rot: [k(0, 0), k(0.16, 6), k(0.3, -8), k(0.46, -6), k(0.7, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, -160, 'out'), k(0.3, -58, 'in'), k(0.46, -48), k(0.7, 0)], front: front(0.04, 0.64) },
      frontFore: { bend: [k(0, 0), k(0.16, -46, 'out'), k(0.3, -12, 'in'), k(0.46, -18), k(0.7, 0)] },
      backArm: { rot: [k(0, 0), k(0.16, -146, 'out'), k(0.3, -46, 'in'), k(0.46, -38), k(0.7, 0)], front: front(0.04, 0.64) },
      backFore: { bend: [k(0, 0), k(0.16, -56, 'out'), k(0.3, -22, 'in'), k(0.46, -28), k(0.7, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.16, -8), k(0.3, -24, 'in'), k(0.46, -20), k(0.7, 0)], knee: [k(0, 0), k(0.16, 30, 'out'), k(0.3, 22), k(0.46, 18), k(0.7, 0)] },
      backLeg: { rot: [k(0, 0), k(0.16, 8), k(0.3, 20, 'in'), k(0.46, 16), k(0.7, 0)], knee: [k(0, 0), k(0.16, 26, 'out'), k(0.3, 0), k(0.7, 0)] }
    }
  }
  ,
  // Đánh xa bằng vũ khí: chiêu đi ra từ vũ khí (quạt, sáo, phất trần, gậy phép)
  // Đạn luôn bay ra từ mũi vũ khí (Puppet.launchPoint), nên động tác đánh xa của tướng cầm vũ khí phải do tay cầm vũ khí dẫn
  // và ở mốc chạm mũi vũ khí chĩa về phía địch. Rig cán dài thì tay kia nắm cán (grip2).
  // Chỉ: rút vũ khí về vai rồi chĩa thẳng mũi vào địch, gọn và dứt khoát.
  wcast_point: {
    duration: 0.5, loop: false, hit: 0.22, lag: LAG, like: 'cast',
    grip2: [k(0, 0), k(0.06, 1), k(0.38, 1), k(0.5, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.12, -4, 'out'), k(0.22, 8, 'in'), k(0.36, 6), k(0.5, 0)] },
      torso: { rot: [k(0, 0), k(0.12, -7, 'out'), k(0.22, 8, 'in'), k(0.36, 5), k(0.5, 0)] },
      head: { rot: [k(0, 0), k(0.12, -5), k(0.22, 4), k(0.5, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, 18, 'out'), k(0.22, -64, 'in'), k(0.36, -60), k(0.5, 0)], front: front(0.04, 0.46) },
      weapon: {
        aim: [k(0, 0), k(0.12, 40, 'out'), k(0.22, 64, 'in'), k(0.36, 62), k(0.5, 0)],
        slide: [k(0, 0), k(0.12, 0), k(0.22, 0.2, 'in'), k(0.36, 0.2), k(0.5, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.12, -14), k(0.22, 22), k(0.5, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.22, -10), k(0.5, 0)] },
      backLeg: { rot: [k(0, 0), k(0.22, 8), k(0.5, 0)] }
    }
  },
  // Quét: giơ vũ khí ra sau vai rồi quét một vòng cung ra trước, dừng khi mũi chĩa vào địch.
  // Hất vũ khí từ dưới lên: thay wcast_sweep cho tướng mà đòn gốc đã là cú quét từ trên xuống (RANGED_RISE).
  wcast_rise: {
    duration: 0.6, loop: false, hit: 0.27, lag: LAG, like: 'cast',
    grip2: [k(0, 0), k(0.08, 1), k(0.2, 1), k(0.27, 0), k(0.6, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.14, -3, 'out'), k(0.27, 10, 'in'), k(0.42, 7), k(0.6, 0)], y: [k(0, 0), k(0.14, 8, 'out'), k(0.27, -9, 'in'), k(0.44, 0), k(0.6, 0)] },
      torso: { rot: [k(0, 0), k(0.14, 13, 'out'), k(0.27, -7, 'in'), k(0.42, -6), k(0.6, 0)] },
      head: { rot: [k(0, 0), k(0.14, 7), k(0.27, -8), k(0.6, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, 26, 'out'), k(0.27, -86, 'in'), k(0.38, -104, 'out'), k(0.6, 0)], front: front(0.05, 0.54) },
      weapon: { aim: [k(0, 0), k(0.14, 116, 'out'), k(0.27, 58, 'in'), k(0.38, 24, 'out'), k(0.6, 0)] },
      backArm: { rot: [k(0, 0), k(0.14, -20), k(0.27, 28), k(0.6, 0)] },
      backFore: { rot: [k(0, 0), k(0.14, -30), k(0.27, -12), k(0.6, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.27, -14), k(0.6, 0)] },
      backLeg: { rot: [k(0, 0), k(0.27, 12), k(0.6, 0)] }
    }
  },
  wcast_sweep: {
    duration: 0.58, loop: false, hit: 0.26, lag: LAG, like: 'cast',
    grip2: [k(0, 0), k(0.14, 0), k(0.2, 1), k(0.44, 1), k(0.58, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.14, -5, 'out'), k(0.26, 9, 'in'), k(0.4, 6), k(0.58, 0)], y: [k(0, 0), k(0.14, -5, 'out'), k(0.26, 2, 'in'), k(0.58, 0)] },
      torso: { rot: [k(0, 0), k(0.14, -11, 'out'), k(0.26, 12, 'in'), k(0.4, 8), k(0.58, 0)] },
      head: { rot: [k(0, 0), k(0.14, -7), k(0.26, 6), k(0.58, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, -128, 'out'), k(0.26, -62, 'in'), k(0.4, -56), k(0.58, 0)], front: front(0.05, 0.52) },
      weapon: { aim: [k(0, 0), k(0.14, -64, 'out'), k(0.26, 60, 'in'), k(0.4, 68), k(0.58, 0)] },
      backArm: { rot: [k(0, 0), k(0.14, 24), k(0.26, -22), k(0.58, 0)] },
      backFore: { rot: [k(0, 0), k(0.14, -20), k(0.26, -8), k(0.58, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.26, -12), k(0.58, 0)] },
      backLeg: { rot: [k(0, 0), k(0.26, 10), k(0.58, 0)] }
    }
  },
  // Vẽ vòng (đòn kết): giơ vũ khí trước mặt xoay một vòng như vẽ bùa, nhún người rồi dậm tới chĩa mũi phóng chiêu.
  wcast_circle: {
    duration: 0.72, loop: false, hit: 0.36, lag: LAG, like: 'cast',
    bones: {
      root: {
        x: [k(0, 0), k(0.26, -4), k(0.36, 10, 'in'), k(0.5, 7), k(0.72, 0)],
        y: [k(0, 0), k(0.08, 4, 'out'), k(0.26, -16, 'out'), k(0.36, 2, 'in'), k(0.48, 0), k(0.72, 0)]
      },
      torso: { rot: [k(0, 0), k(0.26, -9, 'out'), k(0.36, 11, 'in'), k(0.5, 7), k(0.72, 0)] },
      head: { rot: [k(0, 0), k(0.26, -8), k(0.36, 6), k(0.72, 0)] },
      frontArm: { rot: [k(0, 0), k(0.06, -74, 'out'), k(0.26, -70), k(0.36, -62, 'in'), k(0.5, -58), k(0.72, 0)], front: front(0.04, 0.66) },
      weapon: {
        aim: [k(0, 0), k(0.06, -8), k(0.26, -8), k(0.36, 64, 'in'), k(0.5, 62), k(0.72, 0)],
        spin: [k(0, 0), k(0.05, 0), k(0.27, 360, 'linear'), k(0.72, 360)]
      },
      backArm: { rot: [k(0, 0), k(0.26, -26), k(0.36, 24, 'in'), k(0.72, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.26, -16), k(0.36, -10), k(0.72, 0)], knee: [k(0, 0), k(0.26, 30), k(0.36, 6), k(0.72, 0)] },
      backLeg: { rot: [k(0, 0), k(0.26, 12), k(0.36, 8), k(0.72, 0)], knee: [k(0, 0), k(0.26, 34), k(0.36, 0), k(0.72, 0)] }
    }
  }
} satisfies Record<string, AnimDef>;

export type FlowAnim = keyof typeof FLOW_ANIMS;

/** Thế thủ theo loại vũ khí. */
export const FIGHT_IDLE: Record<WeaponClass, FlowAnim> = { bare: 'fight_bare', one: 'fight_one', two: 'fight_two', bow: 'fight_bow' };

/** Động tác xen theo loại vũ khí: link nối giữa các đòn của combo, emote sau đòn kết. */
export const BREAKS: Record<WeaponClass, { link: FlowAnim[]; emote: FlowAnim[] }> = {
  bare: { link: ['brk_shuffle', 'brk_weave'], emote: ['brk_knuckle', 'brk_wipe'] },
  one: { link: ['brk_flick', 'brk_shuffle', 'brk_guard'], emote: ['brk_twirl', 'brk_point', 'brk_shoulder'] },
  two: { link: ['brk_shuffle', 'brk_guard', 'brk_flick'], emote: ['brk_plant', 'brk_shoulder', 'brk_twirl'] },
  bow: { link: ['brk_shuffle', 'brk_weave'], emote: ['brk_quiver'] }
};

/** Mọi tên động tác xen và thế thủ (Puppet: đang ở một trong số này thì đòn kế cắt ngang có trộn tư thế). */
export const SOFT_ANIMS: ReadonlySet<string> = new Set<string>([
  ...Object.values(FIGHT_IDLE), ...Object.values(BREAKS).flatMap(b => [...b.link, ...b.emote])
]);

/**
 * Combo ba nhịp cho đòn thường dùng animation lõi (tướng chưa có ba kiểu riêng qua AnimDef.alts): tên lõi sang hai kiểu nối
 * tiếp. Chỉ áp cho đòn thường (Puppet.play với basic), chiêu dùng cùng animation lõi không đổi.
 */
export const BASIC_FLOW: Record<string, FlowAnim[]> = {
  slash: ['slash_rise', 'slash_step'],
  thrust: ['thrust_low', 'thrust_hop'],
  punch: ['punch_hook', 'punch_upper'],
  cast: ['cast_flick', 'cast_push']
};

// Lớp phủ: biến tấu trên động tác sẵn có

/**
 * Lớp phủ. 59 tướng R, SR mỗi người chỉ có một động tác đòn thường (29 tướng có động tác riêng như vo_tong_drunk,
 * còn lại rải trên hai chục kiểu lõi), viết tay ba kiểu cho từng người là 118 animation. Thay vào đó máy cộng thêm một lớp
 * chuyển động của thân, chân, đầu, tay buông lên chính động tác đó: cùng nhát đánh nhưng lần hai xuống tấn sấn tới, lần ba
 * bật nhảy bổ xuống. Tay cầm vũ khí không bị đụng nên vũ khí vẫn chĩa đúng ở mốc chạm.
 * Thời gian của khóa tính theo mốc chạm của động tác gốc: 0 là bắt đầu, 1 là mốc chạm, 2 là hết động tác. Giá trị là phần
 * CỘNG THÊM (rot độ, x y pixel nguồn, sy cộng vào hệ số, knee độ); mọi kênh bắt đầu và kết thúc ở 0.
 */
export type Overlay = Partial<Record<BoneName, Partial<Record<'x' | 'y' | 'rot' | 'sy' | 'knee', Key[]>>>>;

const OVERLAY_DEFS = {
  // Cận chiến, đòn 2: xuống tấn sấn tới, chân trước bước dài.
  lunge: {
    root: { x: [k(0, 0), k(0.55, -6), k(1, 16, 'in'), k(1.35, 12), k(2, 0)], y: [k(0, 0), k(0.6, 5), k(1, 9, 'in'), k(1.4, 6), k(2, 0)] },
    torso: { rot: [k(0, 0), k(0.55, -4), k(1, 8, 'in'), k(1.4, 5), k(2, 0)] },
    head: { rot: [k(0, 0), k(1, -5), k(2, 0)] },
    frontLeg: { rot: [k(0, 0), k(1, -20, 'in'), k(1.4, -16), k(2, 0)], knee: [k(0, 0), k(1, 26, 'in'), k(1.4, 20), k(2, 0)] },
    backLeg: { rot: [k(0, 0), k(1, 16, 'in'), k(1.4, 12), k(2, 0)] }
  },
  // Cận chiến, đòn kết: nhún rồi bật lên, giáng xuống lúc tiếp đất.
  hop: {
    root: {
      x: [k(0, 0), k(0.7, 4), k(1, 20, 'in'), k(1.4, 14), k(2, 0)],
      y: [k(0, 0), k(0.25, 7, 'out'), k(0.7, -30, 'out'), k(1, 3, 'in'), k(1.25, 0), k(2, 0)],
      sy: [k(0, 0), k(0.25, -0.07), k(0.7, 0.05), k(1, -0.09, 'in'), k(1.3, 0), k(2, 0)]
    },
    torso: { rot: [k(0, 0), k(0.7, -8, 'out'), k(1, 10, 'in'), k(1.4, 6), k(2, 0)] },
    head: { rot: [k(0, 0), k(0.7, -6), k(1, 6), k(2, 0)] },
    frontLeg: { rot: [k(0, 0), k(0.7, -22), k(1, -12), k(2, 0)], knee: [k(0, 0), k(0.7, 44), k(1, 12), k(2, 0)] },
    backLeg: { rot: [k(0, 0), k(0.7, 18), k(1, 10), k(2, 0)], knee: [k(0, 0), k(0.7, 50), k(1, 0), k(2, 0)] },
    backArm: { rot: [k(0, 0), k(0.7, -28), k(1, 22, 'in'), k(2, 0)] }
  },
  // Đánh xa, đòn 2: ngả người giật lùi theo đà phóng.
  recoil: {
    root: { x: [k(0, 0), k(0.6, 5), k(1, -10, 'in'), k(1.5, -6), k(2, 0)] },
    torso: { rot: [k(0, 0), k(0.6, 5), k(1, -9, 'in'), k(1.5, -5), k(2, 0)] },
    head: { rot: [k(0, 0), k(1, -6), k(2, 0)] },
    frontLeg: { rot: [k(0, 0), k(1, 10, 'in'), k(2, 0)] },
    backLeg: { rot: [k(0, 0), k(1, -8, 'in'), k(2, 0)], knee: [k(0, 0), k(1, 18, 'in'), k(2, 0)] }
  },
  // Đánh xa, đòn kết: nhảy lùi nửa bước rồi dậm tới phóng.
  skip: {
    root: {
      x: [k(0, 0), k(0.7, -7), k(1, 9, 'in'), k(1.5, 5), k(2, 0)],
      y: [k(0, 0), k(0.3, 5, 'out'), k(0.7, -18, 'out'), k(1, 2, 'in'), k(1.25, 0), k(2, 0)],
      sy: [k(0, 0), k(0.3, -0.05), k(0.7, 0.04), k(1, -0.06, 'in'), k(1.3, 0), k(2, 0)]
    },
    torso: { rot: [k(0, 0), k(0.7, -6, 'out'), k(1, 8, 'in'), k(1.5, 4), k(2, 0)] },
    frontLeg: { rot: [k(0, 0), k(0.7, -14), k(1, -8), k(2, 0)], knee: [k(0, 0), k(0.7, 34), k(1, 8), k(2, 0)] },
    backLeg: { rot: [k(0, 0), k(0.7, 12), k(1, 6), k(2, 0)], knee: [k(0, 0), k(0.7, 38), k(1, 0), k(2, 0)] }
  },
  // Tuyệt kỹ một nhát (R, SR): thụp người lấy đà rõ, bung ra ở mốc chạm, người còn chồm tới một nhịp.
  power: {
    root: {
      x: [k(0, 0), k(0.3, -6, 'out'), k(1, 14, 'in'), k(1.6, 8), k(2, 0)],
      y: [k(0, 0), k(0.3, 10, 'out'), k(0.75, -12, 'out'), k(1, 4, 'in'), k(1.3, 0), k(2, 0)],
      sy: [k(0, 0), k(0.3, -0.08, 'out'), k(0.75, 0.05), k(1, -0.06, 'in'), k(1.3, 0), k(2, 0)]
    },
    torso: { rot: [k(0, 0), k(0.3, 8, 'out'), k(0.75, -8), k(1, 10, 'in'), k(1.5, 4), k(2, 0)] },
    head: { rot: [k(0, 0), k(0.3, 6), k(0.75, -10), k(1, 4), k(2, 0)] },
    frontLeg: { rot: [k(0, 0), k(0.3, -8), k(1, -14), k(2, 0)], knee: [k(0, 0), k(0.3, 30, 'out'), k(0.75, 0), k(1, 14), k(2, 0)] },
    backLeg: { rot: [k(0, 0), k(0.3, 8), k(1, 12), k(2, 0)], knee: [k(0, 0), k(0.3, 28, 'out'), k(0.75, 0), k(2, 0)] }
  }
} satisfies Record<string, Overlay>;

export type OverlayName = keyof typeof OVERLAY_DEFS;
export const OVERLAYS: Record<OverlayName, Overlay> = OVERLAY_DEFS;
for (const o of Object.values(OVERLAYS)) for (const ch of Object.values(o)) for (const keys of Object.values(ch ?? {})) smoothKeys(keys, false);

/**
 * Đòn kết combo (bước 3) của tướng cận chiến chỉ có một động tác đòn thường: phải là một đòn KHÁC hai đòn đầu (người dùng
 * cùng cú đấm cộng cú nhảy vẫn là một màu), nên dùng hẳn một animation khác theo loại vũ khí, mỗi vòng combo đổi
 * một cái. Tay không: song quyền hai tay, đá vòng cầu, móc hàm. Một tay: xoay người quét, bước dài chém ngang. Cán dài: bật
 * lên đập đất, xoay người quét. Tên trùng động tác gốc của tướng (hoặc like của nó) thì bỏ qua. Cung và đòn đánh xa không
 * đổi animation (đạn phải rời đúng tay), chỉ cộng lớp phủ.
 */
/**
 * Đòn thứ hai của tướng cận chiến cầm vũ khí chỉ có một động tác: một nhát khác hướng (hất ngược lên, đâm) thay cho lặp lại
 * nhát đầu. Lấy cái đầu tiên không trùng động tác gốc của tướng (hoặc like của nó).
 */
export const SECOND_WEAPON: Record<'one' | 'two', string[]> = { one: ['slash_rise', 'thrust'], two: ['slash_rise', 'thrust'] };

/** Đòn thứ hai của tướng tay không: đấm bằng tay kia. */
export const SECOND_FIST = 'fist_cross';

export const FINISHERS: Record<WeaponClass, string[]> = {
  bare: ['fist_double', 'kick', 'uppercut'],
  one: ['spin_slash', 'slash_step'],
  two: ['smash', 'spin_slash'],
  bow: []
};

/**
 * Đòn thường đánh xa của tướng CẦM VŨ KHÍ (người dùng: có tướng ra chiêu bằng tay kia trong khi tay cầm quạt, sáo
 * mới là nơi tung chiêu). Soát 41 tướng đánh xa có vũ khí: các động tác dưới đây ra chiêu bằng tay buông (hôn gió, cằn nhằn,
 * tung thuốc) còn vũ khí đứng yên, mà đạn lại bay ra từ mũi vũ khí. Chúng được thay bằng động tác do vũ khí dẫn.
 */
export const LEAD_FIX: Record<string, FlowAnim> = {
  cong_tu_si_tinh_blowkiss: 'wcast_point',
  nu_hiep_lai_nhai_nag: 'wcast_point',
  hong_hai_nhi_nose: 'wcast_point',
  lang_bam_giang_ho_toss: 'wcast_point',
  lang_bam_giang_ho_lob: 'wcast_sweep',
  dat_ky_kiss: 'wcast_sweep'
};

/** Combo đánh xa bằng vũ khí cho tướng chỉ có một động tác đòn thường: bước 2 quét, bước 3 (đòn kết) vẽ vòng rồi phóng. */
export const RANGED_WEAPON_FLOW: [FlowAnim, FlowAnim] = ['wcast_sweep', 'wcast_circle'];

/** Đòn gốc đã là cú quét từ trên xuống: bước 2 hất ngược lên cho khác. */
export const RANGED_RISE: ReadonlySet<string> = new Set(['thai_thuong_lao_quan_whisk', 'thai_bach_kim_tinh_tap']);

/** Lớp phủ theo bước combo của đòn thường một động tác: bước 1 để nguyên, bước 2 và bước 3 (đòn kết) theo cận chiến hay đánh xa. */
export const COMBO_OVERLAY: Record<'melee' | 'ranged', [OverlayName, OverlayName]> = { melee: ['lunge', 'hop'], ranged: ['recoil', 'skip'] };
