// Animation riêng của tướng phe Thần Ma (task VFX của phe này). Tên bắt đầu bằng id tướng, ví dụ <heroId>_ten.
// Viết như anims.ts (quy ước góc, kênh aim, slide, spin, grip2 ở đầu file đó), gán cho chiêu qua battle/vfx/skills/thanma.json.
// Nhắc nhanh: frontArm âm là vung ra trước, lên trên (-90 ngang vai, -170 giơ thẳng trời); aim của weapon là hướng cán so
// với lúc nghỉ (0 dựng đứng, 90 nằm ngang chĩa tới, -90 ngả ra sau, 150 chúi xuống đất phía trước); spin cộng sau khi kẹp
// cổ tay nên quay trọn vòng được (dương là mũi đổ về trước), đi kèm slide 0,5 để quay quanh giữa cán.
// Mười tướng phe này chưa có rig art (dùng hình nộm cầm giáo), nên đòn viết theo dáng chung, không dựa vào hình vũ khí riêng.
import type { AnimDef } from '../types';
import { front, k, LAG } from '../animKit';

export const THANMA_ANIMS = {
  // Na Tra
  // Đòn thường Hỏa Tiêm Thương: nhún trên Phong Hỏa Luân, xoay thương một vòng rưỡi trước người (quanh giữa cán), rồi rút về
  // và đâm thẳng một nhát dài. Mốc chạm ở cú đâm.
  na_tra_spear: {
    duration: 0.66, loop: false, hit: 0.42, lag: LAG, alts: ['na_tra_upcut', 'na_tra_dive'],
    grip2: [k(0, 0), k(0.3, 0), k(0.36, 1), k(0.56, 1), k(0.66, 0)],
    bones: {
      root: {
        y: [k(0, 0), k(0.1, -14, 'out'), k(0.2, -4), k(0.3, -12), k(0.42, 0, 'in'), k(0.66, 0)],
        x: [k(0, 0), k(0.3, -10, 'out'), k(0.42, 24, 'in'), k(0.66, 0)]
      },
      torso: { rot: [k(0, 0), k(0.12, -6), k(0.3, -10, 'out'), k(0.42, 14, 'in'), k(0.66, 0)] },
      head: { rot: [k(0, 0), k(0.3, -6), k(0.42, 8), k(0.66, 0)] },
      frontArm: { rot: [k(0, 0), k(0.08, -70, 'out'), k(0.28, -75), k(0.34, 25, 'out'), k(0.42, -32, 'in'), k(0.54, -26), k(0.66, 0)], front: front(0.02, 0.62) },
      weapon: {
        aim: [k(0, 0), k(0.08, 0), k(0.28, 0), k(0.34, 75, 'out'), k(0.42, 90, 'in'), k(0.54, 88), k(0.66, 0)],
        // Hai vòng tròn (720 độ) để mũi thương quay về phía trước lúc đâm; 540 thì đâm bằng đuôi cán (rig thật).
        spin: [k(0, 0), k(0.06, 0), k(0.28, 720, 'linear'), k(0.66, 720)],
        slide: [k(0, 0), k(0.06, 0.5), k(0.28, 0.5), k(0.34, 0.05), k(0.42, 0.32, 'in'), k(0.54, 0.3), k(0.66, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.1, -40), k(0.3, -30), k(0.42, 30), k(0.66, 0)] },
      backFore: { rot: [k(0, 0), k(0.1, -40), k(0.42, -15), k(0.66, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.1, -16), k(0.3, -8), k(0.42, -24), k(0.66, 0)] },
      backLeg: { rot: [k(0, 0), k(0.1, 14), k(0.3, 6), k(0.42, 20), k(0.66, 0)] }
    }
  },
  // Tuyệt kỹ Tam Đầu Lục Tý, chuỗi năm nhịp: bật lên quay thương trên đầu, hai nhát đâm nhanh (nhịp 0,22 và 0,34, bóng mờ nối
  // thành sáu tay), lao đâm dài nhất (hit 0,54), xoay người quét thương một vòng (nhịp 0,82), hất thương lên trời (nhịp 1,0),
  // rồi vác thương, tay kia giơ lên trước mặt cúi xem điện thoại gõ lia lịa (sáu tay vẫn không kịp trả lời tin nhắn).
  na_tra_six_arms: {
    duration: 1.66, loop: false, hit: 0.54, lag: LAG, chain: true, beats: [0.22, 0.34, 0.82, 1.0],
    grip2: [k(0, 0), k(0.16, 0), k(0.2, 1), k(1.08, 1), k(1.14, 0)],
    bones: {
      root: {
        y: [k(0, 0), k(0.04, 8, 'out'), k(0.12, -46, 'out'), k(0.2, 0, 'in'), k(0.54, 0), k(0.62, -6), k(0.7, 0), k(0.9, -8), k(1.0, -26, 'out'), k(1.1, 0, 'in'), k(1.66, 0)],
        x: [k(0, 0), k(0.16, -6), k(0.22, 16, 'in'), k(0.28, 2), k(0.34, 22, 'in'), k(0.4, 4), k(0.46, -12, 'out'), k(0.54, 38, 'in'), k(0.68, 30), k(0.82, 36, 'in'), k(1.0, 30), k(1.2, 10), k(1.66, 0)],
        sx: [k(0, 1), k(0.7, 1), k(0.76, -1), k(0.82, 1), k(1.66, 1)],
        sy: [k(0, 1), k(0.04, 0.92), k(0.12, 1.06), k(0.2, 0.94), k(0.28, 1), k(0.9, 1), k(0.96, 0.92), k(1.0, 1.06), k(1.1, 0.92, 'in'), k(1.2, 1), k(1.66, 1)]
      },
      torso: { rot: [k(0, 0), k(0.12, -14), k(0.22, 12, 'in'), k(0.28, -4), k(0.34, 14, 'in'), k(0.4, -8), k(0.46, -14, 'out'), k(0.54, 18, 'in'), k(0.68, 12), k(0.82, 16, 'in'), k(1.0, -12, 'out'), k(1.14, 4), k(1.26, 14), k(1.52, 12), k(1.66, 0)] },
      head: { rot: [k(0, 0), k(0.12, -12), k(0.22, 8), k(0.28, -4), k(0.34, 10), k(0.46, -10), k(0.54, 12), k(0.82, 8), k(1.0, -12), k(1.2, 4), k(1.28, 20, 'out'), k(1.36, 14), k(1.44, 20), k(1.52, 14), k(1.66, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.04, -40), k(0.12, -160, 'out'), k(0.17, 25, 'out'), k(0.22, -32, 'in'), k(0.28, 20), k(0.34, -34, 'in'), k(0.4, 15), k(0.46, 28, 'out'), k(0.54, -36, 'in'), k(0.68, -30), k(0.82, -26, 'in'), k(0.9, -60), k(1.0, -160, 'out'), k(1.14, -40), k(1.26, -14), k(1.66, 0)],
        front: front(0.02, 1.2)
      },
      weapon: {
        aim: [k(0, 0), k(0.12, -20), k(0.17, 75, 'out'), k(0.22, 90, 'in'), k(0.28, 75), k(0.34, 92, 'in'), k(0.4, 80), k(0.46, 72, 'out'), k(0.54, 88, 'in'), k(0.68, 88), k(0.82, 92, 'in'), k(0.9, 40), k(1.0, -40, 'out'), k(1.14, -20), k(1.26, -10), k(1.66, 0)],
        spin: [k(0, 0), k(0.02, 0), k(0.12, 720, 'linear'), k(1.66, 720)],
        slide: [k(0, 0), k(0.02, 0.5), k(0.12, 0.5), k(0.17, 0.1), k(0.22, 0.3, 'in'), k(0.28, 0.12), k(0.34, 0.32, 'in'), k(0.46, 0.12), k(0.54, 0.36, 'in'), k(0.68, 0.3), k(0.82, 0.3), k(1.0, 0.2), k(1.2, 0), k(1.66, 0)]
      },
      // Tay kia nắm cán lúc đâm, cuối chuỗi giơ điện thoại trước mặt, ngón cái gõ lia lịa.
      backArm: { rot: [k(0, 0), k(0.12, -120), k(0.22, 30), k(0.28, -20), k(0.34, 34), k(0.46, -30), k(0.54, 36), k(1.0, -130), k(1.14, 10), k(1.24, -74, 'out'), k(1.54, -72), k(1.66, 0)], front: [k(0, 0), k(1.2, 1, 'step'), k(1.62, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.12, -30), k(0.54, -15), k(1.14, -30), k(1.24, -130, 'out'), k(1.3, -112), k(1.36, -130), k(1.42, -112), k(1.48, -130), k(1.56, -125), k(1.66, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.12, -34), k(0.22, -18), k(0.34, -24), k(0.46, -6), k(0.54, -30), k(0.82, -22), k(1.0, -30), k(1.14, -10), k(1.66, 0)] },
      backLeg: { rot: [k(0, 0), k(0.12, 30), k(0.22, 14), k(0.34, 20), k(0.46, 6), k(0.54, 26), k(0.82, 18), k(1.0, 24), k(1.14, 8), k(1.66, 0)] }
    }
  },

  // Tôn Ngộ Không
  // Đòn thường Gậy Như Ý: xoay gậy một vòng trước ngực quanh giữa cán, rồi đâm thẳng, gậy dài ra (sy) đúng mốc chạm như
  // gậy Như Ý tự vươn tới mục tiêu, co lại khi thu đòn.
  ton_ngo_khong_staff: {
    duration: 0.62, loop: false, hit: 0.36, lag: LAG, alts: ['ton_ngo_khong_chop', 'ton_ngo_khong_sweep'],
    grip2: [k(0, 0), k(0.24, 0), k(0.3, 1), k(0.52, 1), k(0.62, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.24, -10, 'out'), k(0.36, 16, 'in'), k(0.62, 0)], y: [k(0, 0), k(0.12, -8), k(0.24, 0), k(0.62, 0)] },
      torso: { rot: [k(0, 0), k(0.24, -10, 'out'), k(0.36, 12, 'in'), k(0.62, 0)] },
      head: { rot: [k(0, 0), k(0.12, 6), k(0.24, -8), k(0.36, 8), k(0.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.06, -80, 'out'), k(0.22, -80), k(0.28, 25, 'out'), k(0.36, -28, 'in'), k(0.48, -24), k(0.62, 0)], front: front(0.02, 0.58) },
      weapon: {
        aim: [k(0, 0), k(0.06, 0), k(0.22, 0), k(0.28, 80, 'out'), k(0.36, 90, 'in'), k(0.48, 90), k(0.62, 0)],
        spin: [k(0, 0), k(0.04, 0), k(0.22, 360, 'linear'), k(0.62, 360)],
        slide: [k(0, 0), k(0.04, 0.5), k(0.22, 0.5), k(0.28, 0.1), k(0.36, 0.25, 'in'), k(0.5, 0.25), k(0.62, 0)],
        sy: [k(0, 1), k(0.3, 1), k(0.36, 1.7, 'out'), k(0.44, 1.6), k(0.54, 1, 'in'), k(0.62, 1)]
      },
      backArm: { rot: [k(0, 0), k(0.12, -50), k(0.24, -30), k(0.36, 30), k(0.62, 0)] },
      backFore: { rot: [k(0, 0), k(0.12, -60), k(0.36, -15), k(0.62, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.24, -6), k(0.36, -22), k(0.62, 0)] },
      backLeg: { rot: [k(0, 0), k(0.24, 6), k(0.36, 18), k(0.62, 0)] }
    }
  },
  // Tuyệt kỹ Phân Thân, chuỗi năm nhịp: đưa nhúm lông lên miệng thổi, bật cao múa gậy xoay tít hai vòng trên
  // đầu, nện xuống (hit 0,56, phân thân cùng đập), gậy phình dài ra hất ngược qua đầu (nhịp 0,84), nện tiếp bằng cây gậy to
  // quá khổ (nhịp 1,08, gậy tôi to hơn tỷ lệ ra SSR), gậy co về, tay kia khum lên trán ngó xa kiểu Đại Thánh.
  ton_ngo_khong_clone: {
    duration: 1.72, loop: false, hit: 0.56, lag: LAG, chain: true, beats: [0.84, 1.08],
    grip2: [k(0, 0), k(0.48, 0), k(0.52, 1), k(0.72, 1), k(0.76, 0), k(0.98, 0), k(1.02, 1), k(1.22, 1), k(1.3, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.56, 10, 'in'), k(0.84, 6), k(1.08, 20, 'in'), k(1.3, 12), k(1.72, 0)],
        y: [k(0, 0), k(0.16, 4), k(0.24, 10, 'out'), k(0.4, -70, 'out'), k(0.56, 4, 'in'), k(0.66, 0), k(0.84, -16, 'out'), k(0.94, -18), k(1.08, 4, 'in'), k(1.18, 0), k(1.4, -10, 'out'), k(1.48, 0, 'in'), k(1.72, 0)],
        sy: [k(0, 1), k(0.16, 0.96), k(0.24, 0.86), k(0.38, 1.1), k(0.56, 0.84, 'in'), k(0.68, 1.03), k(0.84, 1.04), k(1.08, 0.86, 'in'), k(1.2, 1.02), k(1.48, 0.96), k(1.58, 1), k(1.72, 1)]
      },
      torso: { rot: [k(0, 0), k(0.08, 8), k(0.2, 10), k(0.26, -6), k(0.4, -14, 'out'), k(0.56, 20, 'in'), k(0.68, 16), k(0.84, -12, 'out'), k(0.96, -14), k(1.08, 22, 'in'), k(1.2, 16), k(1.36, -4), k(1.6, -6), k(1.72, 0)] },
      head: { rot: [k(0, 0), k(0.08, 14), k(0.14, 16), k(0.2, -10, 'out'), k(0.26, 0), k(0.4, -14), k(0.56, 12), k(0.84, -10), k(1.08, 12), k(1.36, -6), k(1.44, -14, 'out'), k(1.52, -8), k(1.6, -14), k(1.72, 0)] },
      // Tay kia đưa nhúm lông lên miệng thổi; cuối chuỗi khum lên trán ngó xa.
      backArm: {
        rot: [k(0, 0), k(0.08, -60, 'out'), k(0.18, -64), k(0.24, -20, 'out'), k(0.4, -150), k(0.56, 30), k(0.72, 20), k(0.84, -120), k(1.08, 30), k(1.26, 10), k(1.38, -96, 'out'), k(1.62, -92), k(1.72, 0)],
        front: [k(0, 0), k(0.04, 1, 'step'), k(0.24, 0, 'step'), k(1.34, 1, 'step'), k(1.68, 0, 'step')]
      },
      backFore: { bend: [k(0, 0), k(0.08, -140, 'out'), k(0.18, -138), k(0.24, -40, 'out'), k(0.56, -20), k(0.84, -30), k(1.08, -20), k(1.26, -40), k(1.38, -150, 'out'), k(1.62, -148), k(1.72, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.2, 10), k(0.28, -165, 'out'), k(0.46, -170), k(0.56, -28, 'in'), k(0.7, -24), k(0.84, -150, 'out'), k(0.94, -160), k(1.08, -28, 'in'), k(1.2, -24), k(1.36, -20), k(1.72, 0)],
        front: front(0.24, 1.66)
      },
      weapon: {
        aim: [k(0, 0), k(0.2, 0), k(0.28, -10), k(0.46, -20), k(0.56, 112, 'in'), k(0.7, 110), k(0.84, -55, 'out'), k(0.94, -70), k(1.08, 115, 'in'), k(1.2, 112), k(1.36, -4), k(1.6, -6), k(1.72, 0)],
        spin: [k(0, 0), k(0.26, 0), k(0.46, 720, 'linear'), k(1.72, 720)],
        slide: [k(0, 0), k(0.24, 0), k(0.28, 0.5), k(0.46, 0.5), k(0.54, 0.3), k(1.24, 0.3), k(1.36, 0), k(1.72, 0)],
        // Gậy Như Ý phình dài ra cho hai nhát sau, co về khi kết thế.
        sy: [k(0, 1), k(0.7, 1), k(0.84, 1.6, 'out'), k(1.08, 1.85), k(1.2, 1.75), k(1.34, 1, 'in'), k(1.72, 1)]
      },
      frontLeg: { rot: [k(0, 0), k(0.24, 0), k(0.4, -36), k(0.56, -12), k(0.84, -20), k(1.08, -26), k(1.3, -8), k(1.72, 0)] },
      backLeg: { rot: [k(0, 0), k(0.24, 0), k(0.4, 30), k(0.56, 14), k(0.84, 16), k(1.08, 22), k(1.3, 6), k(1.72, 0)] }
    }
  },

  // Trư Bát Giới
  // Đòn thường Cào Chín Răng: vươn vai ngáp một nhịp (lười), bổ cào xuống rồi kéo cào về như cào đất, bụng nảy.
  tru_bat_gioi_rake: {
    duration: 0.82, loop: false, hit: 0.42, lag: LAG,
    grip2: [k(0, 0), k(0.34, 0), k(0.4, 1), k(0.7, 1), k(0.82, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.42, 12, 'in'), k(0.6, -10, 'out'), k(0.82, 0)],
        sy: [k(0, 1), k(0.14, 1.06), k(0.3, 1.02), k(0.42, 0.9, 'in'), k(0.52, 1.04), k(0.62, 0.97), k(0.82, 1)]
      },
      torso: { rot: [k(0, 0), k(0.14, -12, 'out'), k(0.3, -14), k(0.42, 20, 'in'), k(0.6, 10), k(0.82, 0)] },
      head: { rot: [k(0, 0), k(0.14, -18), k(0.26, -16), k(0.42, 10), k(0.82, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, -150, 'out'), k(0.3, -160), k(0.42, -35, 'in'), k(0.6, 10, 'out'), k(0.82, 0)], front: front(0.04, 0.78) },
      weapon: {
        aim: [k(0, 0), k(0.14, -60), k(0.3, -100), k(0.42, 112, 'in'), k(0.6, 140), k(0.82, 0)],
        slide: [k(0, 0), k(0.3, 0.35), k(0.6, 0.35), k(0.82, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.14, -150), k(0.3, -140), k(0.42, 30), k(0.6, 10), k(0.82, 0)] },
      backFore: { rot: [k(0, 0), k(0.14, -20), k(0.42, -10), k(0.82, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.42, -16), k(0.6, 8), k(0.82, 0)] },
      backLeg: { rot: [k(0, 0), k(0.42, 14), k(0.6, -6), k(0.82, 0)] }
    }
  },
  // Nội tại Lười (thức tỉnh: ăn vụng khi thấp máu) không cần động tác, dùng hiệu ứng.

  // Đường Tăng
  // Tuyệt kỹ Lải Nhải: chống tích trượng, giơ ngón tay ngoáy ngoáy giảng đạo, đầu gật gù bốn nhịp, nhoài người tới mắng đúng
  // mốc chạm (sóng chữ đập vào mục tiêu).
  duong_tang_lecture: {
    duration: 1.05, loop: false, hit: 0.66,
    lag: { head: 0.04, backFore: 0.03 },
    bones: {
      root: { y: [k(0, 0), k(0.1, -4), k(0.66, -2), k(0.76, -8, 'out'), k(1.05, 0)] },
      torso: { rot: [k(0, 0), k(0.1, -6), k(0.2, -2), k(0.3, -6), k(0.4, -2), k(0.5, -6), k(0.58, -8), k(0.66, 14, 'in'), k(0.84, 10), k(1.05, 0)] },
      head: { rot: [k(0, 0), k(0.1, -10), k(0.18, 6), k(0.26, -10), k(0.34, 6), k(0.42, -10), k(0.5, 6), k(0.58, -12), k(0.66, 14, 'in'), k(0.84, 10), k(1.05, 0)] },
      // Tay cầm tích trượng chống xuống đất bên người.
      frontArm: { rot: [k(0, 0), k(0.1, -25), k(0.58, -25), k(0.66, -45, 'in'), k(0.84, -40), k(1.05, 0)] },
      weapon: { aim: [k(0, 0), k(0.1, 8), k(0.58, 8), k(0.66, 28, 'in'), k(0.84, 24), k(1.05, 0)] },
      // Tay kia giơ ngón trỏ, cẳng tay lắc qua lại như ngoáy tai người nghe.
      backArm: { rot: [k(0, 0), k(0.1, -110, 'out'), k(0.58, -115), k(0.66, -80, 'in'), k(0.84, -85), k(1.05, 0)], front: front(0.04, 0.98) },
      backFore: { rot: [k(0, 0), k(0.1, -70), k(0.18, -40), k(0.26, -75), k(0.34, -40), k(0.42, -75), k(0.5, -40), k(0.58, -70), k(0.66, -5, 'in'), k(0.84, -8), k(1.05, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.66, -10), k(1.05, 0)] },
      backLeg: { rot: [k(0, 0), k(0.66, 8), k(1.05, 0)] }
    }
  },

  // Nhị Lang Thần
  // Tuyệt kỹ Thiên Nhãn, chuỗi bốn nhịp: đưa tay lên trán vạch mắt thứ ba, ngả người ra sau nạp, hất đầu và thân tới phóng tia
  // (hit 0,56, đinh ba chĩa theo), giơ đinh ba qua đầu nhảy tới cắm phập xuống đất trước mặt như dí con bug (nhịp 0,88), rút
  // lên, tay kia day day con mắt thứ ba cho nó nhắm lại, gật gù.
  nhi_lang_than_eye: {
    duration: 1.58, loop: false, hit: 0.56, lag: LAG, chain: true, beats: [0.88],
    grip2: [k(0, 0), k(0.78, 0), k(0.84, 1), k(1.06, 1), k(1.12, 0)],
    bones: {
      root: {
        y: [k(0, 0), k(0.16, -6), k(0.44, -12), k(0.56, 0, 'in'), k(0.66, 0), k(0.76, -24, 'out'), k(0.88, 4, 'in'), k(1.0, 2), k(1.12, 0), k(1.58, 0)],
        x: [k(0, 0), k(0.44, -10), k(0.56, 10, 'in'), k(0.66, 8), k(0.88, 30, 'in'), k(1.06, 26), k(1.3, 8), k(1.58, 0)],
        sy: [k(0, 1), k(0.66, 1), k(0.76, 1.06), k(0.88, 0.88, 'in'), k(1.0, 0.96), k(1.12, 1), k(1.58, 1)]
      },
      torso: { rot: [k(0, 0), k(0.16, -6), k(0.44, -16, 'out'), k(0.56, 14, 'in'), k(0.66, 8), k(0.76, -12, 'out'), k(0.88, 26, 'in'), k(1.02, 22), k(1.14, 2), k(1.3, 6), k(1.46, 4), k(1.58, 0)] },
      head: { rot: [k(0, 0), k(0.16, 4), k(0.44, -20, 'out'), k(0.56, 16, 'in'), k(0.66, 10), k(0.76, -12), k(0.88, 18), k(1.02, 14), k(1.18, 8), k(1.28, 16), k(1.36, 6), k(1.44, 14), k(1.58, 0)] },
      backArm: {
        rot: [k(0, 0), k(0.14, -125, 'out'), k(0.4, -130), k(0.5, -40), k(0.66, -30), k(0.76, -140), k(0.88, 20), k(1.06, 20), k(1.18, -100, 'out'), k(1.46, -98), k(1.58, 0)],
        front: [k(0, 0), k(0.04, 1, 'step'), k(0.46, 0, 'step'), k(1.14, 1, 'step'), k(1.52, 0, 'step')]
      },
      backFore: { bend: [k(0, 0), k(0.14, -110, 'out'), k(0.4, -115), k(0.5, -20), k(0.76, -30), k(0.88, -20), k(1.06, -20), k(1.18, -150, 'out'), k(1.26, -132), k(1.34, -150), k(1.42, -132), k(1.5, -148), k(1.58, 0)] },
      frontArm: { rot: [k(0, 0), k(0.44, 20, 'out'), k(0.56, -75, 'in'), k(0.66, -80), k(0.76, -150, 'out'), k(0.88, -40, 'in'), k(1.02, -36), k(1.14, -20), k(1.58, 0)], front: front(0.4, 1.5) },
      weapon: {
        aim: [k(0, 0), k(0.44, -30, 'out'), k(0.56, 70, 'in'), k(0.66, 66), k(0.76, -58, 'out'), k(0.88, 100, 'in'), k(1.02, 98), k(1.14, 10), k(1.58, 0)],
        slide: [k(0, 0), k(0.7, 0), k(0.76, 0.1), k(0.88, 0.35, 'in'), k(1.06, 0.35), k(1.16, 0), k(1.58, 0)]
      },
      frontLeg: { rot: [k(0, 0), k(0.44, 6), k(0.56, -16), k(0.76, -30), k(0.88, -24), k(1.12, -8), k(1.58, 0)] },
      backLeg: { rot: [k(0, 0), k(0.44, -6), k(0.56, 14), k(0.76, 24), k(0.88, 20), k(1.12, 6), k(1.58, 0)] }
    }
  },

  // Bạch Cốt Tinh
  // Đòn thường Móng Xương: khom người giơ hai tay móng vuốt lên, cào chéo xuống trước, đạn đầu lâu rời tay ở mốc chạm.
  bach_cot_tinh_claw: {
    duration: 0.56, loop: false, hit: 0.26, lag: LAG, alts: ['bach_cot_tinh_poke', 'bach_cot_tinh_twirl'],
    bones: {
      root: { y: [k(0, 0), k(0.14, 6), k(0.26, -6, 'in'), k(0.56, 0)], x: [k(0, 0), k(0.14, -6), k(0.26, 12, 'in'), k(0.56, 0)] },
      torso: { rot: [k(0, 0), k(0.14, -12, 'out'), k(0.26, 18, 'in'), k(0.4, 14), k(0.56, 0)] },
      head: { rot: [k(0, 0), k(0.14, -14), k(0.26, 10), k(0.56, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, -165, 'out'), k(0.26, -50, 'in'), k(0.4, -40), k(0.56, 0)], front: front(0.02, 0.52) },
      frontFore: { rot: [k(0, 0), k(0.14, -70), k(0.26, -10), k(0.56, 0)] },
      weapon: { aim: [k(0, 0), k(0.14, -30), k(0.26, 60, 'in'), k(0.4, 55), k(0.56, 0)] },
      backArm: { rot: [k(0, 0), k(0.14, -150, 'out'), k(0.3, -30, 'in'), k(0.56, 0)], front: front(0.02, 0.4) },
      backFore: { rot: [k(0, 0), k(0.14, -80), k(0.3, -20), k(0.56, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.26, -14), k(0.56, 0)] },
      backLeg: { rot: [k(0, 0), k(0.26, 12), k(0.56, 0)] }
    }
  },
  // Tuyệt kỹ Ba Lần Hóa Thân, chuỗi bốn nhịp: xoay người ba vòng (lật sx của root, mỗi vòng một lớp da khớp ba mặt nạ của
  // timeline), co lại rồi dang hai tay lên trời (hit 0,56, bù nhìn hiện ra), lướt tới vồ móng một nhát chéo (nhịp 0,82), lùi về
  // áp tay lên má nghiêng đầu, lắc hông khoe avatar mới (vẫn là tôi).
  bach_cot_tinh_shed: {
    duration: 1.6, loop: false, hit: 0.56, lag: LAG, chain: true, beats: [0.82],
    bones: {
      root: {
        sx: [k(0, 1), k(0.04, 1), k(0.1, -1), k(0.16, 1), k(0.18, 1), k(0.24, -1), k(0.3, 1), k(0.31, 1), k(0.37, -1), k(0.43, 1), k(1.6, 1)],
        sy: [k(0, 1), k(0.06, 0.92), k(0.2, 1.08), k(0.32, 0.94), k(0.44, 1.06), k(0.5, 0.9), k(0.56, 1.08, 'out'), k(0.68, 1), k(0.82, 0.94), k(0.94, 1), k(1.6, 1)],
        y: [k(0, 0), k(0.06, 4), k(0.24, -22, 'out'), k(0.44, -10), k(0.5, 4), k(0.56, -18, 'out'), k(0.68, 0, 'in'), k(0.82, 2), k(1.6, 0)],
        x: [k(0, 0), k(0.68, 0), k(0.82, 30, 'in'), k(0.96, 26), k(1.16, 4), k(1.3, 8), k(1.42, 2), k(1.6, 0)]
      },
      torso: { rot: [k(0, 0), k(0.06, 8), k(0.44, -4), k(0.5, 10), k(0.56, -12, 'out'), k(0.68, -6), k(0.74, -10, 'out'), k(0.82, 20, 'in'), k(0.96, 16), k(1.16, -4), k(1.3, 6), k(1.42, -4), k(1.6, 0)] },
      head: { rot: [k(0, 0), k(0.06, 10), k(0.44, -6), k(0.56, -18, 'out'), k(0.68, -10), k(0.82, 12), k(1.0, 8), k(1.16, -14, 'out'), k(1.3, -18), k(1.46, -14), k(1.6, 0)] },
      frontArm: { rot: [k(0, 0), k(0.06, -40), k(0.44, -50), k(0.56, -165, 'out'), k(0.7, -160), k(0.82, -40, 'in'), k(0.96, -36), k(1.16, -10), k(1.6, 0)], front: front(0.04, 1.5) },
      weapon: { aim: [k(0, 0), k(0.44, 0), k(0.56, -6), k(0.7, -16), k(0.82, 62, 'in'), k(0.96, 58), k(1.16, 0), k(1.6, 0)] },
      // Tay kia vồ móng rồi áp lên má.
      backArm: { rot: [k(0, 0), k(0.06, 40), k(0.44, 50), k(0.56, 160, 'out'), k(0.68, 140), k(0.82, -70, 'in'), k(0.96, -60), k(1.16, -44, 'out'), k(1.48, -46), k(1.6, 0)], front: [k(0, 0), k(0.74, 1, 'step'), k(1.56, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.06, -60), k(0.44, -60), k(0.56, -15), k(0.82, -20), k(0.96, -30), k(1.16, -150, 'out'), k(1.48, -148), k(1.6, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.24, -16), k(0.44, 0), k(0.56, -14), k(0.82, -26), k(1.0, -18), k(1.3, -6), k(1.6, 0)] },
      backLeg: { rot: [k(0, 0), k(0.24, 14), k(0.44, 0), k(0.56, 12), k(0.82, 22), k(1.0, 14), k(1.3, 4), k(1.6, 0)] }
    }
  },

  // Khương Tử Nha
  // Đòn thường Roi Đả Thần: động tác quăng cần câu: ngả cần ra sau vai, giật mạnh về trước cho dây (tia roi) vút đi, giữ
  // cần chĩa chéo lên một nhịp.
  khuong_tu_nha_whip: {
    duration: 0.62, loop: false, hit: 0.3, lag: LAG, alts: ['khuong_tu_nha_poke', 'khuong_tu_nha_twirl'],
    bones: {
      root: { x: [k(0, 0), k(0.18, -6, 'out'), k(0.3, 8, 'in'), k(0.62, 0)] },
      torso: { rot: [k(0, 0), k(0.18, -12, 'out'), k(0.3, 10, 'in'), k(0.44, 8), k(0.62, 0)] },
      head: { rot: [k(0, 0), k(0.18, -8), k(0.3, 6), k(0.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, -150, 'out'), k(0.3, -70, 'in'), k(0.44, -66), k(0.62, 0)], front: front(0.02, 0.58) },
      weapon: { aim: [k(0, 0), k(0.18, -110, 'out'), k(0.3, 55, 'in'), k(0.36, 70), k(0.44, 50), k(0.62, 0)], behind: [k(0, 0), k(0.06, 1, 'step'), k(0.25, 0, 'step')] },
      backArm: { rot: [k(0, 0), k(0.18, 20), k(0.3, -30), k(0.62, 0)] },
      backFore: { rot: [k(0, 0), k(0.18, -30), k(0.3, -40), k(0.62, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, -10), k(0.62, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 8), k(0.62, 0)] }
    }
  },
  // Tuyệt kỹ Phong Thần Bảng, chuỗi năm nhịp: giơ bảng (hai tay qua đầu) đọc tên, nghiêng đầu dò danh sách, chỉ cần câu thẳng
  // vào kẻ bị ghi tên (hit 0,56), bước tới vung cần gạch chéo một đường (nhịp 0,8), hất cần đánh dấu tích (nhịp 0,98), rồi chống
  // cần, tay kia vuốt râu gật gù như vừa duyệt xong danh sách đen.
  khuong_tu_nha_decree: {
    duration: 1.62, loop: false, hit: 0.56, lag: LAG, chain: true, beats: [0.8, 0.98],
    bones: {
      root: {
        y: [k(0, 0), k(0.14, -10, 'out'), k(0.46, -8), k(0.56, 0, 'in'), k(0.8, 2), k(0.98, -6), k(1.1, 0), k(1.62, 0)],
        x: [k(0, 0), k(0.56, 4), k(0.68, 2), k(0.8, 18, 'in'), k(0.98, 20), k(1.2, 8), k(1.62, 0)]
      },
      torso: { rot: [k(0, 0), k(0.14, -10), k(0.46, -8), k(0.56, 12, 'in'), k(0.68, -6, 'out'), k(0.8, 18, 'in'), k(0.88, 14), k(0.98, -4, 'out'), k(1.12, 4), k(1.3, 8), k(1.48, 6), k(1.62, 0)] },
      head: { rot: [k(0, 0), k(0.14, -16), k(0.25, -8), k(0.35, -18), k(0.46, -10), k(0.56, 12, 'in'), k(0.8, 14), k(0.98, -8), k(1.14, 4), k(1.24, 12), k(1.34, 4), k(1.44, 12), k(1.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, -165, 'out'), k(0.46, -160), k(0.56, -85, 'in'), k(0.68, -150, 'out'), k(0.8, -40, 'in'), k(0.88, -50), k(0.98, -125, 'out'), k(1.08, -118), k(1.2, -30), k(1.62, 0)], front: front(0.04, 1.56) },
      weapon: { aim: [k(0, 0), k(0.14, -60), k(0.46, -55), k(0.56, 60, 'in'), k(0.68, -70, 'out'), k(0.8, 112, 'in'), k(0.88, 104), k(0.98, -20, 'out'), k(1.08, -14), k(1.2, 4), k(1.62, 0)],
        behind: [k(0, 0), k(0.06, 1, 'step'), k(0.5, 0, 'step'), k(0.62, 1, 'step'), k(0.74, 0, 'step')] },
      // Tay kia giơ bảng cùng tay cầm cần, cuối chuỗi vuốt râu.
      backArm: { rot: [k(0, 0), k(0.14, -160, 'out'), k(0.46, -155), k(0.56, 20), k(0.8, 26), k(1.0, 10), k(1.14, -26, 'out'), k(1.5, -22), k(1.62, 0)], front: [k(0, 0), k(0.04, 1, 'step'), k(0.56, 0, 'step'), k(1.1, 1, 'step'), k(1.58, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.14, -30), k(0.46, -30), k(0.56, -15), k(1.0, -20), k(1.14, -115, 'out'), k(1.22, -94), k(1.3, -114), k(1.38, -96), k(1.46, -112), k(1.54, -100), k(1.62, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.56, -14), k(0.8, -24), k(0.98, -18), k(1.2, -6), k(1.62, 0)] },
      backLeg: { rot: [k(0, 0), k(0.56, 10), k(0.8, 18), k(0.98, 14), k(1.2, 4), k(1.62, 0)] }
    }
  },

  // Hồng Hài Nhi
  // Đòn thường Phun Lửa: tự đấm vào mũi hai cái (đầu bật ngửa), rồi chúi người tới phun lửa đúng mốc chạm.
  hong_hai_nhi_nose: {
    duration: 0.62, loop: false, hit: 0.36,
    lag: { head: 0.02, backFore: 0.02 },
    bones: {
      root: { x: [k(0, 0), k(0.26, -6), k(0.36, 10, 'in'), k(0.62, 0)] },
      torso: { rot: [k(0, 0), k(0.1, -4), k(0.2, -8), k(0.26, -10), k(0.36, 16, 'in'), k(0.5, 12), k(0.62, 0)] },
      head: { rot: [k(0, 0), k(0.08, 4), k(0.12, -16, 'out'), k(0.18, 4), k(0.22, -18, 'out'), k(0.28, -10), k(0.36, 16, 'in'), k(0.5, 14), k(0.62, 0)] },
      backArm: { rot: [k(0, 0), k(0.06, -95, 'out'), k(0.1, -105), k(0.14, -85), k(0.2, -105), k(0.26, -70), k(0.36, 20), k(0.62, 0)], front: front(0.02, 0.3) },
      backFore: { rot: [k(0, 0), k(0.06, -110, 'out'), k(0.1, -95), k(0.14, -115), k(0.2, -95), k(0.26, -60), k(0.36, -20), k(0.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.26, 30), k(0.36, -30, 'in'), k(0.5, -26), k(0.62, 0)] },
      weapon: { aim: [k(0, 0), k(0.26, 10), k(0.36, 50, 'in'), k(0.5, 46), k(0.62, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.36, -14), k(0.62, 0)] },
      backLeg: { rot: [k(0, 0), k(0.36, 12), k(0.62, 0)] }
    }
  },
  // Tuyệt kỹ Tam Muội Chân Hỏa: ăn vạ dậm chân bốn nhịp, khua tay, rồi nhảy lên chống nạnh phun lửa xuống hàng sau đúng mốc
  // chạm.
  hong_hai_nhi_tantrum: {
    duration: 1.1, loop: false, hit: 0.7, lag: LAG,
    bones: {
      root: {
        y: [k(0, 0), k(0.1, -8), k(0.18, 0), k(0.26, -8), k(0.34, 0), k(0.42, -8), k(0.5, 0), k(0.6, -40, 'out'), k(0.7, -36), k(0.86, 0, 'in'), k(1.1, 0)],
        sy: [k(0, 1), k(0.18, 0.94), k(0.34, 0.94), k(0.5, 0.92), k(0.6, 1.08), k(0.86, 0.9), k(0.96, 1.02), k(1.1, 1)]
      },
      torso: { rot: [k(0, 0), k(0.1, 6), k(0.18, -6), k(0.26, 6), k(0.34, -6), k(0.42, 6), k(0.5, -6), k(0.6, -14, 'out'), k(0.7, 16, 'in'), k(0.9, 10), k(1.1, 0)] },
      head: { rot: [k(0, 0), k(0.1, -12), k(0.18, 10), k(0.26, -12), k(0.34, 10), k(0.42, -12), k(0.5, 8), k(0.6, -18), k(0.7, 18, 'in'), k(0.9, 12), k(1.1, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.1, -40), k(0.18, 0), k(0.34, 0), k(0.42, -40), k(0.5, 0), k(0.6, -30), k(0.86, 0), k(1.1, 0)] },
      backLeg: { rot: [k(0, 0), k(0.18, 0), k(0.26, 40), k(0.34, 0), k(0.5, 0), k(0.6, 26), k(0.86, 0), k(1.1, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -120), k(0.18, -40), k(0.26, -130), k(0.34, -40), k(0.42, -120), k(0.5, -50), k(0.6, 30, 'out'), k(0.7, -60, 'in'), k(0.9, -55), k(1.1, 0)], front: front(0.02, 1.04) },
      weapon: { aim: [k(0, 0), k(0.5, 0), k(0.6, -20), k(0.7, 60, 'in'), k(0.9, 56), k(1.1, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, -40), k(0.18, -130), k(0.26, -40), k(0.34, -130), k(0.42, -40), k(0.5, -120), k(0.6, -30), k(0.7, 30), k(1.1, 0)] },
      backFore: { rot: [k(0, 0), k(0.1, -30), k(0.18, -60), k(0.26, -30), k(0.34, -60), k(0.6, -30), k(0.7, -15), k(1.1, 0)] }
    }
  },

  // Ngưu Ma Vương
  // Đòn thường Côn Sắt: vác côn ngang qua vai sau, vặn người, quật một đường ngang như đánh bóng chày (thân co sx giả xoay),
  // côn văng hết đà ra sau lưng.
  nguu_ma_vuong_swing: {
    duration: 0.8, loop: false, hit: 0.42, lag: LAG,
    grip2: [k(0, 0), k(0.06, 1), k(0.66, 1), k(0.8, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.3, -14, 'out'), k(0.42, 16, 'in'), k(0.6, 10), k(0.8, 0)], sy: [k(0, 1), k(0.3, 0.94), k(0.42, 1.04), k(0.8, 1)] },
      torso: {
        rot: [k(0, 0), k(0.3, -16, 'out'), k(0.42, 12, 'in'), k(0.6, 18), k(0.8, 0)],
        sx: [k(0, 1), k(0.3, 0.86), k(0.42, 1.08), k(0.56, 0.9), k(0.8, 1)]
      },
      head: { rot: [k(0, 0), k(0.3, -10), k(0.42, 8), k(0.8, 0)] },
      frontArm: { rot: [k(0, 0), k(0.3, 40, 'out'), k(0.38, -10, 'in'), k(0.42, -40, 'linear'), k(0.58, -20), k(0.8, 0)], front: front(0.32, 0.76) },
      weapon: {
        aim: [k(0, 0), k(0.3, -105, 'out'), k(0.38, -10, 'in'), k(0.42, 90, 'linear'), k(0.56, 150), k(0.8, 0)],
        sy: [k(0, 1), k(0.3, 1), k(0.36, 0.55, 'in'), k(0.42, 1.08, 'out'), k(0.56, 0.7), k(0.8, 1)],
        slide: [k(0, 0), k(0.2, 0.4), k(0.66, 0.4), k(0.8, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.3, -40), k(0.42, 40), k(0.8, 0)] },
      backFore: { rot: [k(0, 0), k(0.3, -40), k(0.42, -10), k(0.8, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, 12), k(0.42, -24), k(0.8, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, -10), k(0.42, 20), k(0.8, 0)] }
    }
  },

  // Thái Thượng Lão Quân
  // Đòn thường Phất Trần: phẩy phất trần hai nhịp bằng cổ tay, nhịp sau mạnh, viên đan rời tay ở mốc chạm.
  thai_thuong_lao_quan_whisk: {
    duration: 0.7, loop: false, hit: 0.4, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.14, -4), k(0.4, -6), k(0.7, 0)] },
      torso: { rot: [k(0, 0), k(0.12, 6), k(0.22, -6), k(0.32, -10), k(0.4, 10, 'in'), k(0.54, 6), k(0.7, 0)] },
      head: { rot: [k(0, 0), k(0.12, 6), k(0.22, -4), k(0.32, -8), k(0.4, 8), k(0.7, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -60, 'out'), k(0.22, -40), k(0.32, -120, 'out'), k(0.4, -60, 'in'), k(0.54, -56), k(0.7, 0)], front: front(0.02, 0.66) },
      weapon: { aim: [k(0, 0), k(0.12, 40, 'out'), k(0.22, -30), k(0.32, -70, 'out'), k(0.4, 60, 'in'), k(0.48, 40), k(0.56, 55), k(0.7, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, -20), k(0.4, -10), k(0.7, 0)] },
      backFore: { rot: [k(0, 0), k(0.2, -80), k(0.4, -70), k(0.7, 0)] }
    }
  },

  // Sa Tăng
  // Đòn thường Gậy Hàng Yêu: cắm lưỡi xẻng nguyệt nha xuống đất trước mặt rồi hất ngược lên (như xúc cát dưới đáy sông), mốc
  // chạm ở cú hất.
  sa_tang_scoop: {
    duration: 0.75, loop: false, hit: 0.42, lag: LAG,
    grip2: [k(0, 0), k(0.06, 1), k(0.62, 1), k(0.75, 0)],
    bones: {
      root: { y: [k(0, 0), k(0.26, 10, 'out'), k(0.42, -8, 'in'), k(0.75, 0)], x: [k(0, 0), k(0.26, 10), k(0.42, 6), k(0.75, 0)] },
      torso: { rot: [k(0, 0), k(0.26, 22, 'out'), k(0.42, -14, 'in'), k(0.58, -10), k(0.75, 0)] },
      head: { rot: [k(0, 0), k(0.26, 12), k(0.42, -12), k(0.75, 0)] },
      frontArm: { rot: [k(0, 0), k(0.26, 10, 'out'), k(0.42, -110, 'in'), k(0.58, -100), k(0.75, 0)], front: front(0.04, 0.7) },
      weapon: {
        aim: [k(0, 0), k(0.16, 120), k(0.26, 150, 'out'), k(0.42, 20, 'in'), k(0.58, 10), k(0.75, 0)],
        slide: [k(0, 0), k(0.16, 0.45), k(0.62, 0.45), k(0.75, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.26, -10), k(0.42, -60), k(0.75, 0)] },
      backFore: { rot: [k(0, 0), k(0.26, -30), k(0.42, -40), k(0.75, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.26, -24), k(0.42, -6), k(0.75, 0)] },
      backLeg: { rot: [k(0, 0), k(0.26, 20), k(0.42, 4), k(0.75, 0)] }
    }
  },
  // Tuyệt kỹ Gánh Hành Lý: vác gậy ngang qua gáy như đòn gánh, loạng choạng hai nhịp vì nặng, rồi nện cả gánh xuống đất
  // trước mặt đúng mốc chạm (khiên bật lên, cả cột địch quay ra nhìn).
  sa_tang_haul: {
    duration: 1.1, loop: false, hit: 0.7, lag: LAG,
    grip2: [k(0, 0), k(0.6, 0), k(0.66, 1), k(0.95, 1), k(1.1, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.2, -8), k(0.32, 8), k(0.44, -6), k(0.56, 4), k(0.7, 18, 'in'), k(0.9, 12), k(1.1, 0)],
        y: [k(0, 0), k(0.12, 8), k(0.56, 6), k(0.62, -30, 'out'), k(0.7, 4, 'in'), k(0.8, 0), k(1.1, 0)],
        sy: [k(0, 1), k(0.12, 0.9), k(0.32, 0.94), k(0.44, 0.88), k(0.56, 0.92), k(0.62, 1.08), k(0.7, 0.84, 'in'), k(0.82, 1.03), k(1.1, 1)]
      },
      torso: { rot: [k(0, 0), k(0.12, 10), k(0.2, -8), k(0.32, 12), k(0.44, -10), k(0.56, 6), k(0.62, -16, 'out'), k(0.7, 22, 'in'), k(0.88, 16), k(1.1, 0)] },
      head: { rot: [k(0, 0), k(0.12, 10), k(0.2, -10), k(0.32, 12), k(0.44, -12), k(0.62, -14), k(0.7, 12), k(1.1, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -170, 'out'), k(0.56, -165), k(0.62, -175), k(0.7, -28, 'in'), k(0.88, -25), k(1.1, 0)], front: front(0.04, 1.04) },
      weapon: {
        aim: [k(0, 0), k(0.12, -90, 'out'), k(0.56, -92), k(0.62, -110), k(0.7, 115, 'in'), k(0.88, 112), k(1.1, 0)],
        slide: [k(0, 0), k(0.12, 0.45), k(0.95, 0.45), k(1.1, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.12, -160, 'out'), k(0.56, -155), k(0.62, -160), k(0.7, 30), k(1.1, 0)] },
      backFore: { rot: [k(0, 0), k(0.12, -40), k(0.56, -40), k(0.7, -10), k(1.1, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -12), k(0.32, 8), k(0.44, -10), k(0.62, -30), k(0.7, -12), k(1.1, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 10), k(0.32, -8), k(0.44, 10), k(0.62, 26), k(0.7, 14), k(1.1, 0)] }
    }
  },

  // Thổ Địa
  // Đòn thường Gậy Chống: gõ gậy xuống đất hai nhịp như ông cụ (khom lưng), hòn đá bật lên, hất gậy tới đúng mốc chạm cho đá
  // bay đi.
  tho_dia_cane: {
    duration: 0.7, loop: false, hit: 0.42, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.1, 4), k(0.16, 0), k(0.26, 4), k(0.32, 0), k(0.42, -6), k(0.7, 0)] },
      torso: { rot: [k(0, 0), k(0.1, 14), k(0.32, 14), k(0.42, -4, 'in'), k(0.56, 2), k(0.7, 0)] },
      head: { rot: [k(0, 0), k(0.1, 8), k(0.16, 2), k(0.26, 8), k(0.32, 2), k(0.42, -8), k(0.7, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -30), k(0.16, -20), k(0.26, -30), k(0.34, 10, 'out'), k(0.42, -90, 'in'), k(0.56, -84), k(0.7, 0)], front: front(0.02, 0.66) },
      weapon: { aim: [k(0, 0), k(0.1, 30), k(0.16, 20), k(0.26, 30), k(0.34, 120, 'out'), k(0.42, 50, 'in'), k(0.56, 45), k(0.7, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, 30), k(0.4, 30), k(0.7, 0)] },
      backFore: { rot: [k(0, 0), k(0.1, -60), k(0.4, -60), k(0.7, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.42, -10), k(0.7, 0)] },
      backLeg: { rot: [k(0, 0), k(0.42, 8), k(0.7, 0)] }
    }
  },
  // Tuyệt kỹ Hỏi Đường: chỉ sang trái (quay lưng một nhịp, lật sx), gãi đầu, chỉ sang phải, rồi chỉ thẳng tới đúng mốc chạm.
  tho_dia_directions: {
    duration: 1.1, loop: false, hit: 0.74, lag: LAG,
    bones: {
      root: {
        sx: [k(0, 1), k(0.1, 1), k(0.16, -1), k(0.32, -1), k(0.38, 1), k(1.1, 1)],
        y: [k(0, 0), k(0.16, -6), k(0.32, -2), k(0.5, -2), k(0.74, -10, 'out'), k(0.9, 0), k(1.1, 0)]
      },
      torso: { rot: [k(0, 0), k(0.16, 8), k(0.32, 8), k(0.42, -4), k(0.6, 10), k(0.74, 14, 'in'), k(0.9, 10), k(1.1, 0)] },
      head: { rot: [k(0, 0), k(0.16, -6), k(0.32, -4), k(0.42, 10), k(0.5, 4), k(0.56, 10), k(0.62, -8), k(0.74, 10), k(1.1, 0)] },
      // Tay không cầm gậy chỉ đường, giữa chừng đưa lên gãi đầu.
      backArm: { rot: [k(0, 0), k(0.16, -90, 'out'), k(0.32, -88), k(0.42, -140), k(0.56, -140), k(0.66, -60), k(0.74, -95, 'in'), k(0.9, -92), k(1.1, 0)], front: front(0.04, 1.0) },
      backFore: { rot: [k(0, 0), k(0.16, -10), k(0.32, -12), k(0.42, -120), k(0.48, -100), k(0.52, -125), k(0.56, -105), k(0.66, -20), k(0.74, -5), k(1.1, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, -20), k(0.6, -20), k(0.74, -40), k(0.9, -36), k(1.1, 0)] },
      weapon: { aim: [k(0, 0), k(0.16, 20), k(0.6, 20), k(0.74, 30), k(1.1, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.74, -12), k(1.1, 0)] },
      backLeg: { rot: [k(0, 0), k(0.74, 10), k(1.1, 0)] }
    }
  },

  // Bạch Long Mã
  // Tuyệt kỹ Ngựa Gánh Kinh: chồm lên như ngựa hí (ngả người ra sau, hai tay co như vó, một chân nhấc cao), rồi lao chúi tới
  // giậm hai vó đúng mốc chạm.
  bach_long_ma_rear: {
    duration: 1.0, loop: false, hit: 0.6, lag: LAG,
    bones: {
      root: {
        y: [k(0, 0), k(0.1, 6), k(0.36, -40, 'out'), k(0.5, -30), k(0.6, 6, 'in'), k(0.72, 0), k(1.0, 0)],
        x: [k(0, 0), k(0.36, -16, 'out'), k(0.6, 34, 'in'), k(0.8, 24), k(1.0, 0)],
        sy: [k(0, 1), k(0.1, 0.9), k(0.36, 1.1), k(0.6, 0.86, 'in'), k(0.74, 1.03), k(1.0, 1)]
      },
      torso: { rot: [k(0, 0), k(0.36, -26, 'out'), k(0.5, -22), k(0.6, 24, 'in'), k(0.8, 16), k(1.0, 0)] },
      head: { rot: [k(0, 0), k(0.36, -22), k(0.44, -14), k(0.6, 16), k(1.0, 0)] },
      frontArm: { rot: [k(0, 0), k(0.36, -110, 'out'), k(0.44, -90), k(0.5, -115), k(0.6, -40, 'in'), k(0.8, -36), k(1.0, 0)], front: front(0.04, 0.94) },
      frontFore: { rot: [k(0, 0), k(0.36, -110), k(0.44, -80), k(0.5, -110), k(0.6, -10), k(1.0, 0)] },
      weapon: { aim: [k(0, 0), k(0.36, -20), k(0.6, 80, 'in'), k(0.8, 78), k(1.0, 0)] },
      backArm: { rot: [k(0, 0), k(0.36, -100, 'out'), k(0.44, -80), k(0.5, -105), k(0.6, -30, 'in'), k(1.0, 0)] },
      backFore: { rot: [k(0, 0), k(0.36, -110), k(0.44, -90), k(0.5, -115), k(0.6, -10), k(1.0, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.36, -60, 'out'), k(0.5, -50), k(0.6, -20, 'in'), k(1.0, 0)] },
      backLeg: { rot: [k(0, 0), k(0.36, 10), k(0.6, 24), k(1.0, 0)] }
    }
  },
  // Chiêu Siêu Việt. Mốc chạm theo cast của chiêu trong dữ liệu (0,36 đến 0,42 giây).
  // Tôn Ngộ Không (Định Thân Pháp), chuỗi năm nhịp: tay trống bắt quyết trước mặt, khom người niệm, chĩa gậy hô "Định" (hit 0,4,
  // gậy vươn dài tới mục tiêu), bật lên múa gậy một vòng trên đầu (nhịp 0,6), tiếp đất xoay người quét ngang một vòng quanh đám
  // đứng im (nhịp 0,82), rồi chính mình cũng đứng im bắt quyết, hất cằm cho đẹp đội hình, đánh xong mới cử động.
  ton_ngo_khong_freeze: {
    duration: 1.42, loop: false, hit: 0.4, lag: LAG, chain: true, beats: [0.6, 0.82],
    grip2: [k(0, 0), k(0.3, 0), k(0.36, 1), k(0.46, 1), k(0.5, 0), k(0.66, 0), k(0.7, 1), k(0.92, 1), k(0.98, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.22, -6), k(0.4, 14, 'in'), k(0.6, 18), k(0.82, 26, 'in'), k(1.0, 20), k(1.42, 0)],
        y: [k(0, 0), k(0.22, 6), k(0.4, -4), k(0.48, 4, 'out'), k(0.6, -40, 'out'), k(0.7, 2, 'in'), k(0.76, 0), k(1.42, 0)],
        sx: [k(0, 1), k(0.72, 1), k(0.77, -1), k(0.82, 1), k(1.42, 1)],
        sy: [k(0, 1), k(0.48, 0.9), k(0.6, 1.08), k(0.7, 0.88, 'in'), k(0.8, 1), k(1.42, 1)]
      },
      torso: { rot: [k(0, 0), k(0.22, -10), k(0.4, 14, 'in'), k(0.5, 8), k(0.6, -10), k(0.7, 10), k(0.82, 16, 'in'), k(0.96, 4), k(1.04, -6), k(1.3, -6), k(1.42, 0)] },
      head: { rot: [k(0, 0), k(0.22, -6), k(0.4, 6), k(0.6, -12), k(0.82, 8), k(1.0, -4), k(1.06, -14, 'out'), k(1.3, -12), k(1.42, 0)] },
      // Tay trống bắt quyết hai lần: lúc niệm và lúc kết thế đứng im.
      backArm: { rot: [k(0, 0), k(0.1, -60, 'out'), k(0.32, -60), k(0.4, 30), k(0.6, -100), k(0.82, 20), k(0.94, 10), k(1.02, -60, 'out'), k(1.32, -60), k(1.42, 0)], front: [k(0, 0), k(0.05, 1, 'step'), k(0.36, 0, 'step'), k(0.98, 1, 'step'), k(1.38, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.1, -150), k(0.32, -150), k(0.4, -30), k(0.6, -40), k(0.82, -20), k(1.02, -150, 'out'), k(1.32, -150), k(1.42, 0)] },
      frontArm: { rot: [k(0, 0), k(0.22, 25), k(0.4, -30, 'in'), k(0.48, -40), k(0.6, -165, 'out'), k(0.7, -60), k(0.82, -22, 'in'), k(0.94, -20), k(1.04, -10), k(1.42, 0)], front: front(0.3, 1.0) },
      weapon: {
        aim: [k(0, 0), k(0.22, 40), k(0.4, 88, 'in'), k(0.48, 86), k(0.6, -10, 'out'), k(0.7, 70), k(0.82, 90, 'in'), k(0.94, 88), k(1.04, 0), k(1.42, 0)],
        spin: [k(0, 0), k(0.48, 0), k(0.62, 360, 'linear'), k(1.42, 360)],
        slide: [k(0, 0), k(0.46, 0), k(0.5, 0.5), k(0.62, 0.5), k(0.7, 0.3), k(0.94, 0.3), k(1.04, 0), k(1.42, 0)],
        // Gậy vươn tới mục tiêu đúng tiếng "Định", co về khi bật lên.
        sy: [k(0, 1), k(0.34, 1), k(0.4, 1.8, 'out'), k(0.46, 1.7), k(0.54, 1, 'in'), k(1.42, 1)]
      },
      frontLeg: { rot: [k(0, 0), k(0.22, -6), k(0.4, -24), k(0.6, -30), k(0.7, -16), k(0.82, -22), k(1.04, -10), k(1.42, 0)] },
      backLeg: { rot: [k(0, 0), k(0.4, 18), k(0.6, 26), k(0.7, 14), k(0.82, 18), k(1.04, 8), k(1.42, 0)] }
    }
  },
  // Na Tra (Phong Hỏa Luân), chuỗi năm nhịp: đứng trên hai bánh xe lửa (timeline), rồ máy, lướt thẳng tới đâm thương (hit 0,4),
  // không phanh được nên trượt quá, xoay người quét ngang một vòng (nhịp 0,62), giơ thương bổ thêm một nhát (nhịp 0,82), rồi
  // lướt lùi về chỗ cũ chao đảo, tay kia quơ loạn giữ thăng bằng (không có phanh).
  na_tra_wheels: {
    duration: 1.42, loop: false, hit: 0.4, lag: LAG, chain: true, beats: [0.62, 0.82],
    grip2: [k(0, 0), k(0.1, 1), k(0.5, 1), k(0.54, 0), k(0.6, 0), k(0.64, 1), k(0.7, 1), k(0.74, 0), k(0.8, 0), k(0.84, 1), k(0.94, 1), k(1.0, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.14, -12, 'out'), k(0.4, 110, 'in'), k(0.52, 132), k(0.62, 142), k(0.82, 150, 'out'), k(1.24, 0, 'inOut'), k(1.42, 0)],
        y: [k(0, 0), k(0.14, -10), k(0.4, -14), k(0.82, -12), k(1.0, -16), k(1.24, -10), k(1.36, 0), k(1.42, 0)],
        sx: [k(0, 1), k(0.52, 1), k(0.57, -1), k(0.62, 1), k(1.42, 1)]
      },
      torso: { rot: [k(0, 0), k(0.14, -6), k(0.4, 24, 'in'), k(0.52, 18), k(0.62, 14), k(0.72, -12, 'out'), k(0.82, 20, 'in'), k(0.94, 10), k(1.02, -14), k(1.1, 8), k(1.18, -10), k(1.28, 4), k(1.42, 0)] },
      head: { rot: [k(0, 0), k(0.14, -4), k(0.4, -8), k(0.62, 4), k(0.72, -10), k(0.82, 10), k(1.02, -12), k(1.1, 10), k(1.18, -10), k(1.42, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, 25, 'out'), k(0.4, -30, 'in'), k(0.52, -26), k(0.62, -20, 'in'), k(0.72, -160, 'out'), k(0.82, -28, 'in'), k(0.94, -24), k(1.08, -40), k(1.42, 0)], front: front(0.04, 1.3) },
      weapon: {
        aim: [k(0, 0), k(0.14, 56, 'out'), k(0.4, 70, 'in'), k(0.52, 72), k(0.62, 80, 'in'), k(0.72, -100, 'out'), k(0.82, 112, 'in'), k(0.94, 110), k(1.08, 20), k(1.42, 0)],
        slide: [k(0, 0), k(0.14, 0.3), k(0.52, 0.4), k(0.62, 0.4), k(0.72, 0.3), k(0.94, 0.3), k(1.1, 0), k(1.42, 0)]
      },
      // Tay kia quơ vòng như cối xay gió khi lướt lùi.
      backArm: { rot: [k(0, 0), k(0.14, -30), k(0.4, 30), k(0.72, -100), k(0.82, 30), k(0.98, -150, 'out'), k(1.08, 20), k(1.18, -150), k(1.28, 10), k(1.42, 0)] },
      backFore: { rot: [k(0, 0), k(0.4, -20), k(0.98, -30), k(1.18, -30), k(1.42, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.14, -6), k(0.4, -14), k(0.82, -14), k(1.0, 6), k(1.18, -10), k(1.42, 0)] },
      backLeg: { rot: [k(0, 0), k(0.14, 14), k(0.4, 22), k(0.82, 22), k(1.0, 8), k(1.18, 16), k(1.42, 0)] }
    }
  },
  // Nhị Lang Thần (Thả Chó Đi Tuần), chuỗi năm nhịp: hai ngón lên miệng huýt sáo (ngả người, ngửa đầu), chĩa đinh ba về phía
  // địch (hit 0,4) cho Hao Thiên Khuyển (timeline) lao đi, phóng theo chó đâm một nhát dài (nhịp 0,6), xoay người quét đinh ba
  // một vòng (nhịp 0,82), lướt về khom người xoa đầu chó khen ngoan.
  nhi_lang_than_whistle: {
    duration: 1.42, loop: false, hit: 0.4, lag: LAG, chain: true, beats: [0.6, 0.82],
    grip2: [k(0, 0), k(0.46, 0), k(0.52, 1), k(0.9, 1), k(0.96, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.4, 6, 'in'), k(0.5, 10), k(0.6, 46, 'in'), k(0.7, 44), k(0.82, 52, 'in'), k(1.06, 10), k(1.42, 0)],
        y: [k(0, 0), k(0.15, -4), k(0.3, -2), k(0.4, 0), k(0.48, 4), k(0.54, -22, 'out'), k(0.6, 0, 'in'), k(0.82, 0), k(1.06, 8), k(1.3, 8), k(1.42, 0)],
        sx: [k(0, 1), k(0.72, 1), k(0.77, -1), k(0.82, 1), k(1.42, 1)],
        sy: [k(0, 1), k(0.15, 1.04), k(0.3, 1.02), k(0.4, 0.97), k(0.48, 0.92), k(0.54, 1.06), k(0.6, 0.94), k(0.7, 1), k(1.42, 1)]
      },
      torso: { rot: [k(0, 0), k(0.15, -12, 'out'), k(0.3, -10), k(0.4, 12, 'in'), k(0.48, 4), k(0.6, 20, 'in'), k(0.7, 12), k(0.82, 16, 'in'), k(0.94, 8), k(1.06, 26), k(1.3, 24), k(1.42, 0)] },
      head: { rot: [k(0, 0), k(0.15, -16), k(0.3, -14), k(0.4, 6), k(0.6, 8), k(0.82, 6), k(1.06, 14), k(1.14, 6), k(1.22, 14), k(1.3, 8), k(1.42, 0)] },
      // Tay kia lên miệng huýt sáo, cuối chuỗi vỗ đầu chó hai cái.
      backArm: { rot: [k(0, 0), k(0.1, -60, 'out'), k(0.3, -62), k(0.4, 15), k(0.6, 30), k(0.82, 20), k(1.06, -40, 'out'), k(1.14, -30), k(1.22, -42), k(1.3, -32), k(1.42, 0)], front: [k(0, 0), k(0.05, 1, 'step'), k(0.36, 0, 'step'), k(1.0, 1, 'step'), k(1.38, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.1, -145), k(0.3, -145), k(0.4, -20), k(0.82, -20), k(1.06, -50), k(1.14, -30), k(1.22, -50), k(1.3, -30), k(1.42, 0)] },
      frontArm: { rot: [k(0, 0), k(0.3, 10), k(0.4, -30, 'in'), k(0.48, 20, 'out'), k(0.6, -32, 'in'), k(0.7, -28), k(0.82, -24, 'in'), k(0.94, -22), k(1.06, -10), k(1.42, 0)], front: front(0.36, 1.0) },
      weapon: {
        aim: [k(0, 0), k(0.3, 20), k(0.4, 86, 'in'), k(0.48, 72), k(0.6, 90, 'in'), k(0.7, 88), k(0.82, 92, 'in'), k(0.94, 88), k(1.06, 10), k(1.42, 0)],
        slide: [k(0, 0), k(0.48, 0), k(0.6, 0.32, 'in'), k(0.94, 0.3), k(1.06, 0), k(1.42, 0)]
      },
      frontLeg: { rot: [k(0, 0), k(0.4, -14), k(0.54, -30), k(0.6, -24), k(0.82, -20), k(1.06, -16), k(1.3, -16), k(1.42, 0)] },
      backLeg: { rot: [k(0, 0), k(0.4, 10), k(0.54, 26), k(0.6, 20), k(0.82, 18), k(1.06, 20), k(1.3, 20), k(1.42, 0)] }
    }
  },
  // Bạch Cốt Tinh (Lọc Ảnh Mê Hồn), chuỗi năm nhịp: tay kia giơ cao như cầm máy tự sướng, nghiêng đầu tạo dáng, "tách" (hit
  // 0,42), xoay nửa vòng đổi góc, nhón chân chụp kiểu thứ hai cao hơn (nhịp 0,62), lướt tới chĩa đầu lâu trên gậy vào mặt địch
  // (nhịp 0,82), lùi về đưa tay lên môi hôn gió rồi hất tóc.
  bach_cot_tinh_selfie: {
    duration: 1.42, loop: false, hit: 0.42, lag: LAG, chain: true, beats: [0.62, 0.82],
    bones: {
      root: {
        y: [k(0, 0), k(0.2, -4), k(0.42, 2), k(0.5, 0), k(0.62, -10, 'out'), k(0.72, 0), k(1.42, 0)],
        x: [k(0, 0), k(0.2, -4), k(0.42, -2), k(0.72, 0), k(0.82, 26, 'in'), k(0.94, 22), k(1.1, 4), k(1.42, 0)],
        sx: [k(0, 1), k(0.46, 1), k(0.51, -1), k(0.56, 1), k(1.42, 1)],
        sy: [k(0, 1), k(0.38, 1), k(0.42, 0.95), k(0.48, 1), k(0.62, 1.05), k(0.72, 1), k(1.42, 1)]
      },
      torso: { rot: [k(0, 0), k(0.2, -8), k(0.42, -12), k(0.56, -4), k(0.62, 8), k(0.72, 4), k(0.82, 18, 'in'), k(0.94, 14), k(1.1, -6), k(1.26, -8), k(1.42, 0)] },
      head: { rot: [k(0, 0), k(0.2, -14), k(0.42, -18), k(0.5, -10), k(0.62, 14), k(0.72, 8), k(0.82, 6), k(1.0, -12), k(1.1, -16), k(1.22, 10, 'out'), k(1.32, 6), k(1.42, 0)] },
      // Tay kia cầm máy hai kiểu chụp, rồi đưa lên môi hôn gió.
      backArm: {
        rot: [k(0, 0), k(0.15, -120, 'out'), k(0.42, -125), k(0.52, -110), k(0.62, -150), k(0.72, -140), k(0.82, 20), k(0.96, 10), k(1.04, -50, 'out'), k(1.12, -52), k(1.2, -90, 'out'), k(1.32, -84), k(1.42, 0)],
        front: [k(0, 0), k(0.05, 1, 'step'), k(0.76, 0, 'step'), k(1.0, 1, 'step'), k(1.38, 0, 'step')]
      },
      backFore: { bend: [k(0, 0), k(0.15, -20), k(0.42, -10), k(0.62, -20), k(0.72, -20), k(0.82, -20), k(1.04, -140, 'out'), k(1.12, -142), k(1.2, -20, 'out'), k(1.32, -24), k(1.42, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, 20), k(0.42, 15), k(0.62, 10), k(0.72, 25, 'out'), k(0.82, -30, 'in'), k(0.94, -26), k(1.1, -10), k(1.42, 0)], front: front(0.68, 1.04) },
      weapon: {
        aim: [k(0, 0), k(0.42, 0), k(0.62, 10), k(0.72, 70, 'out'), k(0.82, 88, 'in'), k(0.94, 86), k(1.1, 10), k(1.42, 0)],
        slide: [k(0, 0), k(0.72, 0), k(0.82, 0.3, 'in'), k(0.94, 0.28), k(1.1, 0), k(1.42, 0)]
      },
      frontLeg: { rot: [k(0, 0), k(0.2, -8), k(0.62, 6), k(0.82, -24), k(0.94, -18), k(1.1, -4), k(1.42, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 12), k(0.62, -6), k(0.82, 20), k(0.94, 14), k(1.1, 6), k(1.42, 0)] }
    }
  },
  // Khương Tử Nha (Lưỡi Câu Thẳng), chuỗi năm nhịp: vung cần câu qua đầu, quăng dây ra trước (dây sáng của timeline bay tới
  // mục tiêu), giật mạnh về sau (hit 0,42, kẻ cuối hàng bị kéo lại gần), chúc cần xuống giật thêm nhát nữa (nhịp 0,62), ngả hẳn
  // người bật lên quật cần qua vai (nhịp 0,82, cá tự nguyện, chỉ là kéo hơi mạnh), rồi buông tay nhún vai vô tội.
  khuong_tu_nha_fish: {
    duration: 1.42, loop: false, hit: 0.42, lag: LAG, chain: true, beats: [0.62, 0.82],
    grip2: [k(0, 0), k(0.34, 0), k(0.38, 1), k(0.9, 1), k(0.96, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.14, -6), k(0.3, 10, 'in'), k(0.36, 8), k(0.42, -16, 'out'), k(0.52, -6), k(0.62, -22, 'out'), k(0.82, -30, 'out'), k(0.96, -26), k(1.2, -6), k(1.42, 0)],
        y: [k(0, 0), k(0.62, 0), k(0.7, 4), k(0.82, -24, 'out'), k(0.92, 0, 'in'), k(1.12, 2), k(1.2, 0), k(1.42, 0)],
        sy: [k(0, 1), k(0.7, 0.9), k(0.82, 1.06), k(0.92, 0.92, 'in'), k(1.0, 1), k(1.12, 0.96), k(1.24, 1.02), k(1.42, 1)]
      },
      torso: { rot: [k(0, 0), k(0.14, -14, 'out'), k(0.3, 14, 'in'), k(0.36, 12), k(0.42, -18, 'out'), k(0.52, 10), k(0.62, -20, 'out'), k(0.7, -8), k(0.82, -24, 'out'), k(0.96, -16), k(1.1, 4), k(1.3, 2), k(1.42, 0)] },
      head: { rot: [k(0, 0), k(0.14, -10), k(0.3, 6), k(0.42, -10), k(0.52, 6), k(0.62, -12), k(0.82, -16), k(1.0, -6), k(1.12, 14, 'out'), k(1.3, 12), k(1.42, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, -160, 'out'), k(0.3, -40, 'in'), k(0.36, -45), k(0.42, -90, 'out'), k(0.52, -45, 'in'), k(0.62, -95, 'out'), k(0.72, -80), k(0.82, -125, 'out'), k(0.96, -118), k(1.1, -20), k(1.42, 0)], front: front(0.04, 1.3) },
      weapon: { aim: [k(0, 0), k(0.14, -110, 'out'), k(0.3, 70, 'in'), k(0.36, 66), k(0.42, -18, 'out'), k(0.52, 60, 'in'), k(0.62, -24, 'out'), k(0.72, -10), k(0.82, -50, 'out'), k(0.96, -46), k(1.1, 4), k(1.42, 0)],
        // Cần ngả qua đầu thì vẽ sau thân và đầu, không cắt ngang mặt.
        behind: [k(0, 0), k(0.06, 1, 'step'), k(0.26, 0, 'step'), k(0.38, 1, 'step'), k(0.48, 0, 'step'), k(0.58, 1, 'step'), k(1.04, 0, 'step')] },
      // Tay kia nắm cán phụ kéo, cuối chuỗi dang ra nhún vai.
      backArm: { rot: [k(0, 0), k(0.14, 20), k(0.3, -20), k(0.42, 25), k(0.82, -40), k(0.96, -20), k(1.1, -62, 'out'), k(1.3, -58), k(1.42, 0)], front: [k(0, 0), k(1.04, 1, 'step'), k(1.38, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.3, -20), k(0.82, -30), k(1.0, -30), k(1.1, -60, 'out'), k(1.3, -56), k(1.42, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.14, -10), k(0.3, -20), k(0.42, -6), k(0.62, -4), k(0.82, -26), k(0.96, -14), k(1.2, -4), k(1.42, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 16), k(0.42, 6), k(0.62, 10), k(0.82, 24), k(0.96, 12), k(1.2, 4), k(1.42, 0)] }
    }
  },

  // Đát Kỷ, Lục Nhĩ Mi Hầu, Thiết Phiến Công Chúa, Tiểu Yêu Tuần Núi (rig art thật)
  // Đát Kỷ cầm gương đồng cán dài một tay (gương ở đầu cán), chín đuôi vẽ trên thân. Tuyệt kỹ Cửu Vĩ Mê Hồn, chuỗi năm nhịp:
  // giơ gương cao quá đầu, lắc hông hai nhịp (chín đuôi của timeline xòe sau lưng), chĩa mặt gương thẳng vào địch (hit 0,62,
  // nhìn lần một), xoay một vòng cho đuôi quét, chĩa gương lần hai (nhịp 0,88), lướt tới dí gương sát mặt nháy mắt (nhịp 1,08,
  // nhìn lần hai quên mật khẩu), lùi về hôn gió, tay chống hông.
  dat_ky_charm: {
    duration: 1.8, loop: false, hit: 0.62, lag: LAG, chain: true, beats: [0.88, 1.08],
    bones: {
      root: {
        x: [k(0, 0), k(0.2, -8), k(0.32, 6), k(0.44, -8), k(0.54, 4), k(0.62, 14, 'in'), k(0.74, 10), k(0.88, 12), k(0.98, 8), k(1.08, 34, 'in'), k(1.2, 30), k(1.4, 6), k(1.8, 0)],
        y: [k(0, 0), k(0.14, -6), k(0.32, -2), k(0.44, -6), k(0.62, -2), k(0.8, -12, 'out'), k(0.88, 0, 'in'), k(1.08, -4), k(1.2, 0), k(1.8, 0)],
        sx: [k(0, 1), k(0.74, 1), k(0.8, -1), k(0.86, 1), k(1.8, 1)]
      },
      torso: { rot: [k(0, 0), k(0.14, -8, 'out'), k(0.26, 6), k(0.38, -8), k(0.5, 6), k(0.62, 12, 'in'), k(0.74, 4), k(0.88, 12, 'in'), k(0.98, 2), k(1.08, 16, 'in'), k(1.2, 12), k(1.36, -6), k(1.5, 4), k(1.64, -4), k(1.8, 0)] },
      head: { rot: [k(0, 0), k(0.14, -14), k(0.26, 8), k(0.38, -12), k(0.5, 10), k(0.62, -10), k(0.74, -6), k(0.88, -10), k(1.08, 16, 'out'), k(1.2, 12), k(1.36, -12), k(1.5, -16), k(1.64, -8), k(1.8, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.14, -160, 'out'), k(0.26, -150), k(0.38, -165), k(0.5, -150), k(0.62, -70, 'in'), k(0.74, -150, 'out'), k(0.88, -72, 'in'), k(0.98, -100), k(1.08, -64, 'in'), k(1.2, -62), k(1.36, -30), k(1.8, 0)],
        front: front(0.04, 1.6)
      },
      weapon: { aim: [k(0, 0), k(0.14, -55), k(0.26, -35), k(0.38, -60), k(0.5, -38), k(0.62, 72, 'in'), k(0.74, -10, 'out'), k(0.88, 74, 'in'), k(0.98, 50), k(1.08, 84, 'in'), k(1.2, 80), k(1.36, 10), k(1.8, 0)] },
      // Tay kia hôn gió hai lần: một lần sau nhát chính, một lần lúc kết thế, rồi chống hông.
      backArm: {
        rot: [k(0, 0), k(0.14, 30), k(0.5, 34), k(0.6, -70, 'out'), k(0.72, -40, 'in'), k(0.88, 30), k(1.08, 20), k(1.28, -60, 'out'), k(1.38, -60), k(1.46, -95, 'out'), k(1.56, -88), k(1.64, 34), k(1.72, 34), k(1.8, 0)],
        front: [k(0, 0), k(0.56, 1, 'step'), k(0.8, 0, 'step'), k(1.24, 1, 'step'), k(1.62, 0, 'step')]
      },
      backFore: { bend: [k(0, 0), k(0.14, -90), k(0.5, -90), k(0.6, -140), k(0.72, -20, 'in'), k(0.88, -60), k(1.08, -40), k(1.28, -140, 'out'), k(1.38, -142), k(1.46, -20, 'out'), k(1.56, -24), k(1.64, -100), k(1.72, -100), k(1.8, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -10), k(0.32, 4), k(0.44, -10), k(0.62, -14), k(0.88, -8), k(1.08, -22), k(1.2, -16), k(1.4, -4), k(1.8, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 8), k(0.32, -4), k(0.44, 8), k(0.62, 12), k(0.88, 8), k(1.08, 18), k(1.2, 12), k(1.4, 4), k(1.8, 0)] }
    }
  },
  // Thiên Mệnh Bào Lạc, chuỗi năm nhịp: nhón lên giơ gương thẳng lên trời hứng nắng (người ngả ra sau), lật gương chúc xuống
  // chiếu nắng vào cột đồng giữa sân (hit 0,5), quay gương một vòng trên đầu hứng thêm nắng (nhịp 0,68), dậm chân chiếu tiếp
  // một luồng nữa (nhịp 0,86, đứng lâu là chín), rồi ngả người lấy tay quạt quạt cho đỡ nóng, tay chống hông.
  dat_ky_tc: {
    duration: 1.52, loop: false, hit: 0.5, lag: LAG, chain: true, beats: [0.68, 0.86],
    bones: {
      root: {
        x: [k(0, 0), k(0.26, -8, 'out'), k(0.5, 10, 'in'), k(0.68, 4), k(0.86, 16, 'in'), k(1.0, 12), k(1.2, 2), k(1.52, 0)],
        y: [k(0, 0), k(0.26, -22, 'out'), k(0.5, 0, 'in'), k(0.6, -6), k(0.68, -18, 'out'), k(0.86, 4, 'in'), k(0.96, 0), k(1.52, 0)],
        sy: [k(0, 1), k(0.26, 1.06), k(0.5, 0.94, 'in'), k(0.6, 1), k(0.68, 1.05), k(0.86, 0.88, 'in'), k(0.98, 1.02), k(1.1, 1), k(1.52, 1)]
      },
      torso: { rot: [k(0, 0), k(0.26, -14, 'out'), k(0.5, 14, 'in'), k(0.6, 4), k(0.68, -10), k(0.86, 18, 'in'), k(1.0, 12), k(1.14, -10, 'out'), k(1.38, -8), k(1.52, 0)] },
      head: { rot: [k(0, 0), k(0.26, -18), k(0.5, 10), k(0.68, -16), k(0.86, 12), k(1.0, 8), k(1.14, -14), k(1.38, -12), k(1.52, 0)] },
      frontArm: { rot: [k(0, 0), k(0.26, -168, 'out'), k(0.5, -62, 'in'), k(0.58, -100), k(0.68, -168, 'out'), k(0.86, -60, 'in'), k(1.0, -56), k(1.14, -20), k(1.52, 0)], front: front(0.04, 1.4) },
      weapon: {
        aim: [k(0, 0), k(0.26, -50), k(0.4, 20), k(0.5, 118, 'in'), k(0.58, 60), k(0.68, -45, 'out'), k(0.86, 118, 'in'), k(1.0, 112), k(1.14, 10), k(1.52, 0)],
        spin: [k(0, 0), k(0.56, 0), k(0.7, 360, 'linear'), k(1.52, 360)],
        slide: [k(0, 0), k(0.54, 0), k(0.58, 0.5), k(0.7, 0.5), k(0.78, 0), k(1.52, 0)],
        // Gương giơ qua đầu và lúc quay thì vẽ sau đầu, không che mặt.
        behind: [k(0, 0), k(0.1, 1, 'step'), k(0.42, 0, 'step'), k(0.56, 1, 'step'), k(0.76, 0, 'step')]
      },
      // Tay kia chống hông, cuối chuỗi đưa lên quạt quạt trước mặt.
      backArm: { rot: [k(0, 0), k(0.2, 34), k(0.96, 34), k(1.1, -60, 'out'), k(1.18, -40), k(1.26, -62), k(1.34, -40), k(1.42, -58), k(1.52, 0)], front: [k(0, 0), k(1.04, 1, 'step'), k(1.48, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.2, -100), k(0.96, -100), k(1.1, -130, 'out'), k(1.18, -100), k(1.26, -132), k(1.34, -100), k(1.42, -128), k(1.52, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.26, 6), k(0.5, -14), k(0.68, 4), k(0.86, -22), k(1.0, -16), k(1.2, -4), k(1.52, 0)] },
      backLeg: { rot: [k(0, 0), k(0.26, -6), k(0.5, 12), k(0.68, -4), k(0.86, 18), k(1.0, 12), k(1.2, 4), k(1.52, 0)] }
    }
  },

  // Lục Nhĩ Mi Hầu cầm gậy hai tay (twoHand). Tuyệt kỹ Hàng Nhái Chính Hãng, chuỗi năm nhịp: khum tay sau lên tai nghe ngóng,
  // ấn tay tới như bấm nút máy photocopy, lướt tới đâm gậy (hit 0,56), rút về đâm bản sao thứ hai (nhịp 0,76), đâm bản sao thứ
  // ba gậy vươn dài như gậy Như Ý (nhịp 0,94, chạy nhanh hơn bản gốc), nhảy lùi về khum tay lên tai nghe ngóng lại, gãi đầu
  // (bảo hành thì không).
  luc_nhi_mi_hau_copy: {
    duration: 1.64, loop: false, hit: 0.56, lag: LAG, chain: true, beats: [0.76, 0.94],
    grip2: [k(0, 0), k(0.44, 0), k(0.5, 1), k(1.08, 1), k(1.14, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.18, -4), k(0.32, 6), k(0.42, -12, 'out'), k(0.56, 38, 'in'), k(0.66, 30), k(0.76, 50, 'in'), k(0.84, 44), k(0.94, 62, 'in'), k(1.06, 58), k(1.26, 6), k(1.64, 0)],
        y: [k(0, 0), k(0.12, -4), k(0.32, 0), k(0.42, 6), k(0.56, -4), k(0.94, -4), k(1.06, 0), k(1.16, -22, 'out'), k(1.26, 0, 'in'), k(1.64, 0)],
        sy: [k(0, 1), k(1.06, 1), k(1.12, 0.92), k(1.18, 1.06), k(1.26, 0.92, 'in'), k(1.36, 1), k(1.64, 1)]
      },
      torso: { rot: [k(0, 0), k(0.14, -8), k(0.26, -10), k(0.34, 8, 'out'), k(0.42, -10, 'out'), k(0.56, 16, 'in'), k(0.66, 4), k(0.76, 16, 'in'), k(0.84, 4), k(0.94, 18, 'in'), k(1.06, 14), k(1.18, -8), k(1.36, -4), k(1.64, 0)] },
      head: { rot: [k(0, 0), k(0.1, -18, 'out'), k(0.2, -14), k(0.26, -20), k(0.34, 6), k(0.56, 8), k(0.94, 8), k(1.18, -6), k(1.32, -20, 'out'), k(1.42, -14), k(1.5, -20), k(1.64, 0)] },
      backArm: { rot: [k(0, 0), k(0.09, -150, 'out'), k(0.26, -148), k(0.34, -80, 'out'), k(0.42, -60), k(0.5, 0), k(1.08, 10), k(1.28, -150, 'out'), k(1.54, -148), k(1.64, 0)], front: [k(0, 0), k(0.28, 1, 'step'), k(0.46, 0, 'step'), k(1.2, 1, 'step'), k(1.6, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.09, -145), k(0.26, -145), k(0.34, -10, 'out'), k(0.42, -20), k(0.5, -30), k(1.08, -30), k(1.28, -145, 'out'), k(1.36, -125), k(1.44, -145), k(1.54, -130), k(1.64, 0)] },
      frontArm: { rot: [k(0, 0), k(0.26, 6), k(0.42, 25, 'out'), k(0.56, -30, 'in'), k(0.66, 20, 'out'), k(0.76, -32, 'in'), k(0.84, 20, 'out'), k(0.94, -34, 'in'), k(1.06, -30), k(1.2, -10), k(1.64, 0)], front: front(0.44, 1.2) },
      weapon: {
        aim: [k(0, 0), k(0.26, 6), k(0.42, 70, 'out'), k(0.56, 90, 'in'), k(0.66, 76), k(0.76, 90, 'in'), k(0.84, 76), k(0.94, 90, 'in'), k(1.06, 88), k(1.2, 10), k(1.64, 0)],
        slide: [k(0, 0), k(0.42, 0), k(0.56, 0.32, 'in'), k(0.66, 0.08), k(0.76, 0.34, 'in'), k(0.84, 0.08), k(0.94, 0.34, 'in'), k(1.08, 0.3), k(1.2, 0), k(1.64, 0)],
        // Bản sao thứ ba nhái luôn gậy Như Ý vươn dài.
        sy: [k(0, 1), k(0.86, 1), k(0.94, 1.6, 'out'), k(1.02, 1.5), k(1.12, 1, 'in'), k(1.64, 1)]
      },
      frontLeg: { rot: [k(0, 0), k(0.42, 8), k(0.56, -26), k(0.66, -16), k(0.76, -26), k(0.84, -16), k(0.94, -28), k(1.06, -20), k(1.18, -30), k(1.3, -6), k(1.64, 0)] },
      backLeg: { rot: [k(0, 0), k(0.42, -8), k(0.56, 22), k(0.66, 14), k(0.76, 22), k(0.84, 14), k(0.94, 24), k(1.06, 16), k(1.18, 24), k(1.3, 4), k(1.64, 0)] }
    }
  },
  // Thiên Mệnh Thật Giả Khó Phân, chuỗi năm nhịp: nhún, bật lên quay lưng nửa vòng (như hai con đổi chỗ), tiếp đất xoay gậy một
  // vòng rồi đâm tới (hit 0,44; bản sao do sim sinh đứng cạnh), quay ngoắt ra sau đâm ngược một nhát (nhịp 0,64), quay lại bổ
  // gậy từ trên đầu xuống (nhịp 0,84), rồi tay kia chỉ vào ngực mình, chỉ sang bên cạnh, nhún vai (con nào đóng bảo hiểm).
  luc_nhi_mi_hau_tc: {
    duration: 1.46, loop: false, hit: 0.44, lag: LAG, chain: true, beats: [0.64, 0.84],
    grip2: [k(0, 0), k(0.34, 0), k(0.38, 1), k(0.92, 1), k(0.98, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.08, -4), k(0.3, -16), k(0.44, 22, 'in'), k(0.54, 18), k(0.64, 4, 'in'), k(0.74, 10), k(0.84, 30, 'in'), k(0.98, 26), k(1.2, 6), k(1.46, 0)],
        y: [k(0, 0), k(0.08, 8, 'out'), k(0.2, -44, 'out'), k(0.3, 4, 'in'), k(0.36, 0), k(0.74, 0), k(0.78, -10), k(0.84, 2, 'in'), k(0.94, 0), k(1.46, 0)],
        sx: [k(0, 1), k(0.1, 1), k(0.16, -1), k(0.24, -1), k(0.3, 1), k(0.54, 1), k(0.59, -1), k(0.68, -1), k(0.73, 1), k(1.46, 1)],
        sy: [k(0, 1), k(0.08, 0.88), k(0.2, 1.08), k(0.3, 0.9, 'in'), k(0.38, 1.02), k(0.78, 1.04), k(0.84, 0.9, 'in'), k(0.94, 1), k(1.3, 0.96), k(1.38, 1.02), k(1.46, 1)]
      },
      torso: { rot: [k(0, 0), k(0.08, 8), k(0.2, -10), k(0.3, 8), k(0.36, -6), k(0.44, 14, 'in'), k(0.54, 6), k(0.64, 14, 'in'), k(0.74, -12, 'out'), k(0.84, 20, 'in'), k(0.98, 14), k(1.12, -2), k(1.46, 0)] },
      head: { rot: [k(0, 0), k(0.08, 8), k(0.2, -12), k(0.3, 6), k(0.44, 8), k(0.64, 8), k(0.74, -10), k(0.84, 12), k(1.06, 10), k(1.16, -8), k(1.24, 10), k(1.32, -8), k(1.46, 0)] },
      frontArm: { rot: [k(0, 0), k(0.08, -60, 'out'), k(0.3, -70), k(0.36, 25, 'out'), k(0.44, -30, 'in'), k(0.54, 20), k(0.64, -32, 'in'), k(0.74, -165, 'out'), k(0.84, -28, 'in'), k(0.98, -24), k(1.12, -10), k(1.46, 0)], front: front(0.04, 1.06) },
      weapon: {
        aim: [k(0, 0), k(0.08, 0), k(0.3, 0), k(0.36, 75, 'out'), k(0.44, 90, 'in'), k(0.54, 74), k(0.64, 90, 'in'), k(0.74, -110, 'out'), k(0.84, 114, 'in'), k(0.98, 110), k(1.12, 6), k(1.46, 0)],
        spin: [k(0, 0), k(0.06, 0), k(0.3, 360, 'linear'), k(1.46, 360)],
        slide: [k(0, 0), k(0.06, 0.5), k(0.3, 0.5), k(0.36, 0.1), k(0.44, 0.3, 'in'), k(0.54, 0.1), k(0.64, 0.32, 'in'), k(0.74, 0.3), k(0.98, 0.3), k(1.12, 0), k(1.46, 0)]
      },
      // Tay kia chỉ vào ngực mình rồi chỉ sang bản sao bên cạnh.
      backArm: { rot: [k(0, 0), k(0.08, -40), k(0.2, -110), k(0.3, -30), k(0.44, 30), k(0.74, -120), k(0.84, 30), k(0.98, 20), k(1.08, -30, 'out'), k(1.18, -30), k(1.26, -85, 'out'), k(1.38, -82), k(1.46, 0)], front: [k(0, 0), k(1.02, 1, 'step'), k(1.42, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.2, -40), k(0.44, -15), k(0.98, -20), k(1.08, -145, 'out'), k(1.18, -145), k(1.26, -10, 'out'), k(1.38, -12), k(1.46, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.08, 10), k(0.2, -30), k(0.3, -8), k(0.44, -22), k(0.64, -18), k(0.84, -26), k(1.0, -14), k(1.2, -4), k(1.46, 0)] },
      backLeg: { rot: [k(0, 0), k(0.08, -10), k(0.2, 26), k(0.3, 6), k(0.44, 18), k(0.64, 16), k(0.84, 22), k(1.0, 12), k(1.2, 4), k(1.46, 0)] }
    }
  },

  // Thiết Phiến Công Chúa cầm quạt ba tiêu một tay. Tuyệt kỹ Quạt Ba Tiêu: vặn người kéo quạt ra sau qua đầu (thân nén sx),
  // dậm chân quạt một đường mạnh từ trên xuống ra trước ở mốc chạm, quạt hất thêm một nhịp nhỏ, tay kia chống hông.
  thiet_phien_cong_chua_gale: {
    duration: 1.05, loop: false, hit: 0.58, lag: LAG,
    bones: {
      root: {
        x: [k(0, 0), k(0.3, -16, 'out'), k(0.46, -18), k(0.58, 16, 'in'), k(0.8, 10), k(1.05, 0)],
        y: [k(0, 0), k(0.3, -6), k(0.46, -10), k(0.58, 4, 'in'), k(0.66, 0), k(1.05, 0)],
        sy: [k(0, 1), k(0.3, 1.03), k(0.58, 0.92, 'in'), k(0.7, 1.02), k(1.05, 1)]
      },
      torso: {
        rot: [k(0, 0), k(0.3, -18, 'out'), k(0.46, -20), k(0.58, 16, 'in'), k(0.8, 12), k(1.05, 0)],
        sx: [k(0, 1), k(0.3, 0.88), k(0.46, 0.88), k(0.58, 1.06), k(0.72, 1), k(1.05, 1)]
      },
      head: { rot: [k(0, 0), k(0.3, -12), k(0.46, -14), k(0.58, 10), k(1.05, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.3, -165, 'out'), k(0.46, -172), k(0.58, -40, 'in'), k(0.68, -60, 'out'), k(0.78, -36, 'in'), k(0.9, -30), k(1.05, 0)],
        front: front(0.04, 0.96)
      },
      weapon: { aim: [k(0, 0), k(0.3, -50), k(0.46, -60), k(0.58, 70, 'in'), k(0.68, 30, 'out'), k(0.78, 66, 'in'), k(0.9, 60), k(1.05, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, 34), k(0.9, 34), k(1.05, 0)] },
      backFore: { bend: [k(0, 0), k(0.2, -100), k(0.9, -100), k(1.05, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, -24, 'out'), k(0.46, -26), k(0.58, -10, 'in'), k(1.05, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 10), k(0.58, 20), k(1.05, 0)] }
    }
  },

  // Tiểu Yêu Tuần Núi: gậy tre có thanh la ở đầu. Đòn thường Gõ Thanh La: dựng gậy trước ngực, nắm tay kia gõ thanh la hai
  // nhịp (đầu giật theo, như báo động), rồi bổ cả gậy chúc xuống cho thanh la nện vào đầu mục tiêu ở mốc chạm.
  tieu_yeu_tuan_nui_gong: {
    duration: 0.76, loop: false, hit: 0.44, lag: { head: 0.03, backFore: 0.02 },
    bones: {
      root: { x: [k(0, 0), k(0.3, -8, 'out'), k(0.44, 18, 'in'), k(0.6, 12), k(0.76, 0)], y: [k(0, 0), k(0.3, -10, 'out'), k(0.44, 4, 'in'), k(0.76, 0)] },
      torso: { rot: [k(0, 0), k(0.08, -4), k(0.14, 4), k(0.2, -4), k(0.26, 4), k(0.32, -14, 'out'), k(0.44, 18, 'in'), k(0.6, 12), k(0.76, 0)] },
      head: { rot: [k(0, 0), k(0.1, -12, 'out'), k(0.14, 6), k(0.22, -12, 'out'), k(0.26, 6), k(0.34, -10), k(0.44, 10), k(0.76, 0)] },
      frontArm: { rot: [k(0, 0), k(0.06, -70, 'out'), k(0.26, -72), k(0.34, -160, 'out'), k(0.44, -45, 'in'), k(0.6, -40), k(0.76, 0)], front: front(0.04, 0.7) },
      weapon: { aim: [k(0, 0), k(0.06, -6), k(0.26, -6), k(0.34, -40, 'out'), k(0.44, 118, 'in'), k(0.6, 112), k(0.76, 0)] },
      backArm: {
        rot: [k(0, 0), k(0.06, -110, 'out'), k(0.1, -150, 'in'), k(0.16, -110, 'out'), k(0.22, -150, 'in'), k(0.3, -60), k(0.44, 30), k(0.76, 0)],
        front: front(0.04, 0.3)
      },
      backFore: { bend: [k(0, 0), k(0.06, -120), k(0.1, -60, 'in'), k(0.16, -120), k(0.22, -60, 'in'), k(0.3, -40), k(0.76, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, -10), k(0.44, -22), k(0.76, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 8), k(0.44, 18), k(0.76, 0)] }
    }
  },

  // Hằng Nga, Thân Công Báo, Thái Bạch Kim Tinh (rig art thật)
  // Hằng Nga cầm đèn lồng trăng cán dài một tay (đèn ở đầu cán, nắm giữa cán). Đòn thường Ánh Trăng Lạnh: kéo đèn ngả ra sau
  // vai (người ngả, tay kia mở ra như múa lụa), rồi phẩy cán một đường cong ra trước cho mặt đèn chĩa vào địch ở mốc chạm
  // (vệt trăng khuyết của timeline bay ra từ đèn), nhún nhẹ rồi thu về.
  hang_nga_moonbeam: {
    duration: 0.74, loop: false, hit: 0.36, lag: LAG, alts: ['hang_nga_scoop', 'hang_nga_twirl'],
    bones: {
      root: { x: [k(0, 0), k(0.2, -6, 'out'), k(0.36, 8, 'in'), k(0.74, 0)], y: [k(0, 0), k(0.2, -6), k(0.36, 2), k(0.5, 0), k(0.74, 0)] },
      torso: { rot: [k(0, 0), k(0.2, -10, 'out'), k(0.36, 9, 'in'), k(0.55, 6), k(0.74, 0)] },
      head: { rot: [k(0, 0), k(0.2, -10), k(0.36, 6), k(0.74, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, -150, 'out'), k(0.36, -78, 'in'), k(0.55, -84), k(0.74, 0)], front: front(0.04, 0.62) },
      weapon: { aim: [k(0, 0), k(0.2, -38, 'out'), k(0.36, 58, 'in'), k(0.55, 50), k(0.74, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, 40, 'out'), k(0.36, -30), k(0.55, -24), k(0.74, 0)] },
      backFore: { bend: [k(0, 0), k(0.2, -40), k(0.36, -20), k(0.74, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, 6), k(0.36, -14), k(0.74, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, -6), k(0.36, 12), k(0.74, 0)] }
    }
  },
  // Tuyệt kỹ Trăng Rằm, chuỗi bốn nhịp: nâng đèn lồng lên trời, cán quay chậm một vòng trên đầu (đèn vẽ vòng tròn như vầng
  // trăng mọc), người nhón lên, tay kia đặt trước ngực; dựng đèn thẳng đứng cao nhất, dang tay kia ban ánh trăng (hit 0,6, trăng
  // tròn của timeline treo trên đội), xoay một vòng vung đèn rải ánh trăng xuống đội (nhịp 0,88), rồi hạ đèn, chìa bàn tay ngửa
  // ra trước nghiêng đầu thở dài (trăng tròn đúng lịch, lương thì chưa).
  hang_nga_fullmoon: {
    duration: 1.74, loop: false, hit: 0.6, lag: LAG, chain: true, beats: [0.88],
    bones: {
      root: {
        y: [k(0, 0), k(0.16, 4), k(0.4, -12, 'out'), k(0.6, -20, 'in'), k(0.74, -16), k(0.88, -6), k(1.0, -10), k(1.16, 0), k(1.74, 0)],
        sy: [k(0, 1), k(0.16, 0.95), k(0.4, 1.04), k(0.6, 1.06), k(0.88, 1.02), k(1.16, 1), k(1.3, 0.95), k(1.56, 0.96), k(1.74, 1)],
        sx: [k(0, 1), k(0.76, 1), k(0.82, -1), k(0.88, 1), k(1.74, 1)],
        x: [k(0, 0), k(0.74, 0), k(0.88, 12), k(1.16, 6), k(1.74, 0)]
      },
      torso: { rot: [k(0, 0), k(0.16, 6), k(0.4, -8), k(0.6, -12, 'in'), k(0.74, -10), k(0.88, 12, 'in'), k(1.0, 8), k(1.16, 2), k(1.3, 10), k(1.58, 8), k(1.74, 0)] },
      head: { rot: [k(0, 0), k(0.16, 8), k(0.4, -14), k(0.6, -18), k(0.74, -14), k(0.88, 8), k(1.16, 4), k(1.3, 14, 'out'), k(1.58, 12), k(1.74, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, -60, 'out'), k(0.3, -150), k(0.6, -168, 'in'), k(0.74, -164), k(0.88, -80, 'in'), k(1.0, -86), k(1.16, -20), k(1.74, 0)], front: front(0.04, 1.2) },
      weapon: {
        aim: [k(0, 0), k(0.16, 0), k(0.3, -20), k(0.6, -2, 'in'), k(0.74, -6), k(0.88, 64, 'in'), k(1.0, 58), k(1.16, 6), k(1.74, 0)],
        spin: [k(0, 0), k(0.2, 0), k(0.54, 360, 'inOut'), k(1.74, 360)],
        slide: [k(0, 0), k(0.18, 0.5), k(0.54, 0.5), k(0.62, 0.15), k(1.0, 0.15), k(1.16, 0), k(1.74, 0)]
      },
      // Tay kia ban ánh trăng, cuối chuỗi chìa bàn tay ngửa đòi lương.
      backArm: { rot: [k(0, 0), k(0.16, -50, 'out'), k(0.48, -54), k(0.6, 120, 'out'), k(0.74, 116), k(0.88, 40), k(1.1, 10), k(1.24, -58, 'out'), k(1.6, -54), k(1.74, 0)], front: [k(0, 0), k(1.16, 1, 'step'), k(1.7, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.16, -130, 'out'), k(0.48, -130), k(0.6, -20, 'in'), k(0.88, -30), k(1.1, -30), k(1.24, -24, 'out'), k(1.6, -28), k(1.74, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.4, -6), k(0.6, -10), k(0.88, -14), k(1.16, -4), k(1.74, 0)] },
      backLeg: { rot: [k(0, 0), k(0.4, 8), k(0.6, 12), k(0.88, 12), k(1.16, 4), k(1.74, 0)] }
    }
  },
  // Siêu Việt Thỏ Ngọc Giã Thuốc, chuỗi sáu nhịp: dựng đèn lồng dộng cán xuống đất hai nhịp như chày giã thuốc (nhịp 0,14 và
  // 0,3, người nhún theo, tay kia vỗ ngực gọi Thỏ Ngọc), hất đèn lên cao chĩa về trước (hit 0,5, Thỏ Ngọc của timeline đáp
  // xuống sân), giã tiếp hai nhịp mạnh hơn cho đủ trăm nhịp (nhịp 0,68 và 0,84), rồi tay kia dựng lên đầu làm tai thỏ nhảy lò
  // cò hai cái.
  hang_nga_rabbit: {
    duration: 1.5, loop: false, hit: 0.5, lag: LAG, chain: true, beats: [0.14, 0.3, 0.68, 0.84],
    bones: {
      root: {
        y: [k(0, 0), k(0.08, -8, 'out'), k(0.14, 4, 'in'), k(0.24, -8, 'out'), k(0.3, 4, 'in'), k(0.5, -16, 'out'), k(0.6, -12), k(0.68, 6, 'in'), k(0.76, -12, 'out'), k(0.84, 6, 'in'), k(0.96, 0), k(1.06, -16, 'out'), k(1.14, 0, 'in'), k(1.22, -16, 'out'), k(1.3, 0, 'in'), k(1.5, 0)],
        sy: [k(0, 1), k(0.08, 1.03), k(0.14, 0.93, 'in'), k(0.24, 1.03), k(0.3, 0.93, 'in'), k(0.5, 1.05), k(0.6, 1.03), k(0.68, 0.9, 'in'), k(0.76, 1.04), k(0.84, 0.9, 'in'), k(0.96, 1), k(1.06, 1.06), k(1.14, 0.92, 'in'), k(1.22, 1.06), k(1.3, 0.92, 'in'), k(1.4, 1), k(1.5, 1)]
      },
      torso: { rot: [k(0, 0), k(0.08, -6), k(0.14, 10, 'in'), k(0.24, -6), k(0.3, 10, 'in'), k(0.5, -10, 'out'), k(0.6, -6), k(0.68, 14, 'in'), k(0.76, -4), k(0.84, 16, 'in'), k(0.96, 4), k(1.06, -6), k(1.14, 4), k(1.22, -6), k(1.3, 4), k(1.5, 0)] },
      head: { rot: [k(0, 0), k(0.08, -8), k(0.14, 12), k(0.24, -8), k(0.3, 12), k(0.5, -14), k(0.6, -8), k(0.68, 14), k(0.76, -8), k(0.84, 16), k(0.96, 0), k(1.06, -10), k(1.14, 8), k(1.22, -10), k(1.3, 8), k(1.5, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.08, -110, 'out'), k(0.14, -40, 'in'), k(0.24, -110, 'out'), k(0.3, -40, 'in'), k(0.5, -150, 'out'), k(0.6, -120), k(0.68, -36, 'in'), k(0.76, -115, 'out'), k(0.84, -34, 'in'), k(0.96, -40), k(1.1, -20), k(1.5, 0)],
        front: front(0.04, 1.4)
      },
      weapon: { aim: [k(0, 0), k(0.08, -14), k(0.14, 8, 'in'), k(0.24, -14), k(0.3, 8, 'in'), k(0.5, 34, 'out'), k(0.6, -10), k(0.68, 10, 'in'), k(0.76, -14), k(0.84, 10, 'in'), k(0.96, 6), k(1.1, 0), k(1.5, 0)] },
      // Tay kia vỗ ngực lúc giã, dang ra ở nhát chính, cuối chuỗi dựng trên đầu làm tai thỏ.
      backArm: { rot: [k(0, 0), k(0.08, -46, 'out'), k(0.3, -50), k(0.5, 110, 'out'), k(0.6, 100), k(0.84, 30), k(0.98, -150, 'out'), k(1.36, -150), k(1.5, 0)], front: [k(0, 0), k(0.94, 1, 'step'), k(1.44, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.08, -135, 'out'), k(0.14, -120), k(0.24, -135), k(0.3, -120), k(0.5, -18, 'in'), k(0.6, -20), k(0.84, -30), k(0.98, -100, 'out'), k(1.06, -80), k(1.14, -100), k(1.22, -80), k(1.3, -100), k(1.36, -96), k(1.5, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.14, -10), k(0.3, -10), k(0.5, -14), k(0.68, -12), k(0.84, -14), k(1.06, -20), k(1.14, -6), k(1.22, -20), k(1.3, -6), k(1.5, 0)] },
      backLeg: { rot: [k(0, 0), k(0.14, 10), k(0.3, 10), k(0.5, 14), k(0.68, 12), k(0.84, 14), k(1.06, 18), k(1.14, 6), k(1.22, 18), k(1.3, 6), k(1.5, 0)] }
    }
  },

  // Thân Công Báo cầm biển gỗ "Tuyển tuyến dưới" cán dài một tay, phất trần giắt sau lưng (vẽ trên thân). Đòn thường Phất Trần
  // Mời Chào: lắc biển hai nhịp như rao hàng, tay kia vẫy vẫy "lại đây", rồi chìa biển chúc tới mục tiêu ở mốc chạm (làn
  // khói mời chào của timeline bay ra từ biển).
  than_cong_bao_pitch: {
    duration: 0.78, loop: false, hit: 0.42, lag: LAG, alts: ['than_cong_bao_swing', 'than_cong_bao_bow'],
    bones: {
      root: { x: [k(0, 0), k(0.3, -4), k(0.42, 12, 'in'), k(0.78, 0)], y: [k(0, 0), k(0.1, -6), k(0.2, 0), k(0.3, -6), k(0.42, 0), k(0.78, 0)] },
      torso: { rot: [k(0, 0), k(0.1, -6), k(0.2, 4), k(0.3, -8), k(0.42, 12, 'in'), k(0.6, 8), k(0.78, 0)] },
      head: { rot: [k(0, 0), k(0.1, 8), k(0.2, -6), k(0.3, 8), k(0.42, -8), k(0.6, -6), k(0.78, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -100, 'out'), k(0.2, -80), k(0.3, -110), k(0.42, -62, 'in'), k(0.6, -66), k(0.78, 0)], front: front(0.04, 0.68) },
      weapon: { aim: [k(0, 0), k(0.1, -22), k(0.2, 14), k(0.3, -26), k(0.42, 52, 'in'), k(0.6, 46), k(0.78, 0)] },
      backArm: { rot: [k(0, 0), k(0.08, -80, 'out'), k(0.42, -84), k(0.6, -40), k(0.78, 0)], front: front(0.06, 0.62) },
      backFore: { bend: [k(0, 0), k(0.08, -40), k(0.14, -120), k(0.2, -40), k(0.26, -120), k(0.32, -40), k(0.42, -110), k(0.6, -40), k(0.78, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.42, -14), k(0.78, 0)] },
      backLeg: { rot: [k(0, 0), k(0.42, 12), k(0.78, 0)] }
    }
  },
  // Tuyệt kỹ Đạo Hữu Xin Dừng Bước, chuỗi năm nhịp: bước tới, tay kia xòe bàn "dừng lại" (báo đen của timeline trườn lên sau
  // lưng), giơ biển cao quá đầu, cúi chào chèo kéo dộng biển chúc về mục tiêu (hit 0,6), gõ biển xuống hai cái như chỉ chỗ ký
  // (nhịp 0,84 và 1,0), rồi chìa tay bắt tay lắc lắc, khom người cười nghiêng đầu (ký xong rồi đi).
  than_cong_bao_halt: {
    duration: 1.74, loop: false, hit: 0.6, lag: LAG, chain: true, beats: [0.84, 1.0],
    bones: {
      root: {
        x: [k(0, 0), k(0.2, 10, 'out'), k(0.42, 6), k(0.6, 22, 'in'), k(0.84, 26), k(1.0, 28), k(1.2, 20), k(1.74, 0)],
        y: [k(0, 0), k(0.1, -8), k(0.2, 0), k(0.42, -6), k(0.6, 4, 'in'), k(0.74, -4), k(0.84, 4, 'in'), k(0.92, -4), k(1.0, 4, 'in'), k(1.12, 0), k(1.74, 0)]
      },
      torso: { rot: [k(0, 0), k(0.2, 6), k(0.42, -10, 'out'), k(0.6, 18, 'in'), k(0.74, 8), k(0.84, 20, 'in'), k(0.92, 10), k(1.0, 20, 'in'), k(1.12, 10), k(1.24, 22), k(1.56, 20), k(1.74, 0)] },
      head: { rot: [k(0, 0), k(0.2, -6), k(0.42, -12), k(0.6, -14), k(0.74, 6), k(0.84, 8), k(1.0, 8), k(1.18, 14, 'out'), k(1.3, 8), k(1.42, 14), k(1.56, 10), k(1.74, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, -60, 'out'), k(0.42, -165, 'out'), k(0.6, -70, 'in'), k(0.74, -100, 'out'), k(0.84, -64, 'in'), k(0.92, -100, 'out'), k(1.0, -62, 'in'), k(1.12, -60), k(1.26, -20), k(1.74, 0)], front: front(0.04, 1.64) },
      weapon: { aim: [k(0, 0), k(0.2, -6), k(0.42, -12), k(0.6, 70, 'in'), k(0.74, 30, 'out'), k(0.84, 84, 'in'), k(0.92, 30, 'out'), k(1.0, 86, 'in'), k(1.12, 80), k(1.26, 6), k(1.74, 0)] },
      // Tay kia xòe "dừng lại", cuối chuỗi chìa ra bắt tay, lắc ba cái.
      backArm: { rot: [k(0, 0), k(0.16, -92, 'out'), k(0.5, -96), k(0.6, -60), k(0.84, -40), k(1.06, -30), k(1.2, -70, 'out'), k(1.28, -60), k(1.36, -74), k(1.44, -60), k(1.52, -72), k(1.62, -66), k(1.74, 0)], front: front(0.1, 1.68) },
      backFore: { bend: [k(0, 0), k(0.16, -4, 'out'), k(0.5, -6), k(0.62, -40), k(0.84, -50), k(1.06, -50), k(1.2, -24, 'out'), k(1.62, -26), k(1.74, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -26, 'out'), k(0.42, -20), k(0.6, -24), k(0.84, -26), k(1.0, -26), k(1.24, -14), k(1.74, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 16), k(0.6, 20), k(1.0, 20), k(1.24, 12), k(1.74, 0)] }
    }
  },
  // Siêu Việt Lên Hạng Kim Cương, chuỗi năm nhịp: nhún, bật lên quay biển hai vòng trên đầu (tung bảng thành tích), tay kia giơ
  // nắm đấm; tiếp đất dộng biển xuống trước mặt (hit 0,56, huy hiệu Kim Cương bừng lên), quét biển ra trước điểm danh tuyến dưới
  // thứ nhất (nhịp 0,74), quay ngoắt người điểm tuyến dưới thứ hai (nhịp 0,9), rồi nhảy lên đấm tay lên trời hai cái ăn mừng,
  // ưỡn ngực (cả hệ thống có thưởng).
  than_cong_bao_rank: {
    duration: 1.58, loop: false, hit: 0.56, lag: LAG, chain: true, beats: [0.74, 0.9],
    bones: {
      root: {
        y: [k(0, 0), k(0.1, 8, 'out'), k(0.3, -52, 'out'), k(0.48, 0, 'in'), k(0.56, 6), k(0.64, 0), k(1.04, 0), k(1.14, -18, 'out'), k(1.22, 0, 'in'), k(1.3, -14, 'out'), k(1.38, 0, 'in'), k(1.58, 0)],
        x: [k(0, 0), k(0.56, 0), k(0.74, 16, 'in'), k(0.9, 12), k(1.1, 4), k(1.58, 0)],
        sx: [k(0, 1), k(0.76, 1), k(0.82, -1), k(0.94, -1), k(1.0, 1), k(1.58, 1)],
        sy: [k(0, 1), k(0.1, 0.88), k(0.28, 1.08), k(0.48, 1), k(0.56, 0.9, 'in'), k(0.66, 1.04), k(0.74, 1), k(1.1, 0.94), k(1.16, 1.06), k(1.22, 0.94, 'in'), k(1.3, 1.05), k(1.38, 0.94, 'in'), k(1.48, 1), k(1.58, 1)]
      },
      torso: { rot: [k(0, 0), k(0.1, 10), k(0.3, -12), k(0.56, 14, 'in'), k(0.66, 4), k(0.74, 16, 'in'), k(0.84, 4), k(0.9, 16, 'in'), k(1.0, 4), k(1.14, -10), k(1.4, -8), k(1.58, 0)] },
      head: { rot: [k(0, 0), k(0.1, 8), k(0.3, -16), k(0.56, 10), k(0.74, 8), k(0.9, 8), k(1.04, 0), k(1.14, -16), k(1.4, -14), k(1.58, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -60), k(0.2, -165, 'out'), k(0.44, -165), k(0.56, -52, 'in'), k(0.64, -60), k(0.74, -30, 'in'), k(0.82, -50), k(0.9, -30, 'in'), k(1.0, -36), k(1.12, -14), k(1.58, 0)], front: front(0.04, 1.5) },
      weapon: {
        aim: [k(0, 0), k(0.2, -10), k(0.44, -10), k(0.56, 18, 'in'), k(0.64, 40), k(0.74, 88, 'in'), k(0.82, 60), k(0.9, 90, 'in'), k(1.0, 84), k(1.12, 6), k(1.58, 0)],
        spin: [k(0, 0), k(0.14, 0), k(0.44, 720, 'linear'), k(1.58, 720)],
        slide: [k(0, 0), k(0.12, 0.5), k(0.44, 0.5), k(0.56, 0.1), k(1.0, 0.1), k(1.12, 0), k(1.58, 0)]
      },
      // Tay kia giơ nắm đấm lúc bật lên, cuối chuỗi đấm lên trời hai cái.
      backArm: { rot: [k(0, 0), k(0.1, 20), k(0.3, -150, 'out'), k(0.56, -170, 'in'), k(0.66, -60), k(0.74, 20), k(0.9, 20), k(1.06, -40), k(1.14, -170, 'out'), k(1.22, -120), k(1.3, -172, 'out'), k(1.46, -165), k(1.58, 0)] },
      backFore: { bend: [k(0, 0), k(0.3, -60), k(0.56, -10), k(0.74, -20), k(1.06, -120), k(1.14, -10, 'out'), k(1.22, -90), k(1.3, -8, 'out'), k(1.46, -12), k(1.58, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.1, -10), k(0.3, -30), k(0.56, -14), k(0.74, -22), k(0.9, -22), k(1.14, -20), k(1.3, -20), k(1.58, 0)] },
      backLeg: { rot: [k(0, 0), k(0.1, 10), k(0.3, 26), k(0.56, 14), k(0.74, 18), k(0.9, 18), k(1.14, 14), k(1.3, 14), k(1.58, 0)] }
    }
  },

  // Thái Bạch Kim Tinh cầm phất trần một tay (chùm lông ở đầu cán, nắm gần đuôi), cuộn thư mời giắt bụng. Đòn thường Phất Trần
  // Gõ Bàn: tay kia chắp sau lưng kiểu ông cụ, giơ phất trần lên rồi gõ một nhát chúc xuống trước mặt như gõ bàn họp ở mốc
  // chạm (ngôi sao Kim của timeline bay ra), gật gù rồi thu về.
  thai_bach_kim_tinh_tap: {
    duration: 0.7, loop: false, hit: 0.34, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.18, -6), k(0.34, 4, 'in'), k(0.46, 0), k(0.7, 0)], sy: [k(0, 1), k(0.18, 1.02), k(0.34, 0.95, 'in'), k(0.46, 1.01), k(0.7, 1)] },
      torso: { rot: [k(0, 0), k(0.18, -8), k(0.34, 12, 'in'), k(0.5, 8), k(0.7, 0)] },
      head: { rot: [k(0, 0), k(0.18, -10), k(0.34, 10), k(0.44, 4), k(0.52, 10), k(0.7, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, -140, 'out'), k(0.34, -60, 'in'), k(0.5, -66), k(0.7, 0)], front: front(0.04, 0.6) },
      weapon: { aim: [k(0, 0), k(0.18, -36, 'out'), k(0.34, 70, 'in'), k(0.42, 60), k(0.5, 66), k(0.7, 0)] },
      backArm: { rot: [k(0, 0), k(0.12, 36), k(0.5, 36), k(0.7, 0)] },
      backFore: { bend: [k(0, 0), k(0.12, -100), k(0.5, -100), k(0.7, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.34, -10), k(0.7, 0)] },
      backLeg: { rot: [k(0, 0), k(0.34, 8), k(0.7, 0)] }
    }
  },
  // Tuyệt kỹ Thư Mời Nhận Việc: tay kia rút cuộn thư ở bụng giơ cao quá đầu khoe (đầu ngửa, cười híp), phất trần vẽ một vòng
  // tròn trước ngực quanh giữa cán, rồi vung tay thả thư mời bay về phía đồng đội ở mốc chạm (thư mời có cánh của timeline),
  // phất trần phẩy theo, nhún một nhịp hài lòng.
  thai_bach_kim_tinh_letter: {
    duration: 1.15, loop: false, hit: 0.56, lag: LAG,
    bones: {
      root: {
        x: [k(0, 0), k(0.3, -6), k(0.56, 8, 'in'), k(0.85, 4), k(1.15, 0)],
        y: [k(0, 0), k(0.14, 2), k(0.3, -10, 'out'), k(0.56, 2, 'in'), k(0.7, -4), k(0.85, 0), k(1.15, 0)]
      },
      torso: { rot: [k(0, 0), k(0.14, 8), k(0.3, -12, 'out'), k(0.56, 10, 'in'), k(0.85, 6), k(1.15, 0)] },
      head: { rot: [k(0, 0), k(0.14, 10), k(0.3, -18), k(0.46, -16), k(0.56, 6), k(0.7, -4), k(0.85, 4), k(1.15, 0)] },
      backArm: { rot: [k(0, 0), k(0.14, -40, 'out'), k(0.3, -168, 'out'), k(0.46, -162), k(0.56, -60, 'in'), k(0.85, -50), k(1.15, 0)], front: front(0.1, 0.95) },
      backFore: { bend: [k(0, 0), k(0.14, -140, 'out'), k(0.3, -30), k(0.46, -36), k(0.56, -10, 'in'), k(0.85, -14), k(1.15, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, -70, 'out'), k(0.46, -80), k(0.56, -110, 'in'), k(0.7, -60), k(0.85, -66), k(1.15, 0)], front: front(0.5, 0.9) },
      weapon: {
        aim: [k(0, 0), k(0.14, 0), k(0.46, 0), k(0.56, 30, 'in'), k(0.7, 60), k(0.85, 54), k(1.15, 0)],
        spin: [k(0, 0), k(0.16, 0), k(0.46, 360, 'inOut'), k(1.15, 360)],
        slide: [k(0, 0), k(0.14, 0.3), k(0.46, 0.3), k(0.56, 0), k(1.15, 0)]
      },
      frontLeg: { rot: [k(0, 0), k(0.3, 6), k(0.56, -12), k(1.15, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, -6), k(0.56, 10), k(1.15, 0)] }
    }
  },
  // Đòn thường ba kiểu của tướng SSR, UR: kiểu 1 là đòn gốc có alts, hai kiểu sau ở đây.
  // Tôn Ngộ Không kiểu 2: nhún bật lên, giơ gậy qua đầu rồi bổ thẳng xuống trước mặt bằng hai tay.
  ton_ngo_khong_chop: {
    duration: 0.66, loop: false, hit: 0.3, lag: LAG,
    grip2: [k(0, 0), k(0.22, 0), k(0.26, 1), k(0.5, 1), k(0.66, 0)],
    bones: {
      root: {
        y: [k(0, 0), k(0.08, 6, 'out'), k(0.2, -30, 'out'), k(0.3, 2, 'in'), k(0.4, 0), k(0.66, 0)],
        x: [k(0, 0), k(0.3, 16, 'in'), k(0.46, 12), k(0.66, 0)],
        sy: [k(0, 1), k(0.08, 0.9), k(0.2, 1.06), k(0.3, 0.9, 'in'), k(0.42, 1), k(0.66, 1)]
      },
      torso: { rot: [k(0, 0), k(0.2, -12, 'out'), k(0.3, 18, 'in'), k(0.46, 12), k(0.66, 0)] },
      head: { rot: [k(0, 0), k(0.2, -10), k(0.3, 10), k(0.66, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, -165, 'out'), k(0.3, -28, 'in'), k(0.46, -24), k(0.66, 0)], front: front(0.04, 0.62) },
      weapon: {
        aim: [k(0, 0), k(0.2, -110, 'out'), k(0.3, 112, 'in'), k(0.46, 110), k(0.66, 0)],
        slide: [k(0, 0), k(0.1, 0.35), k(0.5, 0.35), k(0.66, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.2, -140), k(0.3, 30), k(0.66, 0)] },
      backFore: { rot: [k(0, 0), k(0.2, -30), k(0.3, -10), k(0.66, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -30), k(0.3, -16), k(0.66, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 24), k(0.3, 14), k(0.66, 0)] }
    }
  },
  // Tôn Ngộ Không kiểu 3: hạ thấp người xoay một vòng, gậy chìa ngang quét sát đất, về hướng đúng mốc chạm.
  ton_ngo_khong_sweep: {
    duration: 0.7, loop: false, hit: 0.34, lag: LAG,
    grip2: [k(0, 0), k(0.28, 0), k(0.32, 1), k(0.56, 1), k(0.7, 0)],
    bones: {
      root: {
        sx: [k(0, 1), k(0.06, 1), k(0.14, -1), k(0.22, 1), k(0.7, 1)],
        x: [k(0, 0), k(0.1, -6), k(0.34, 20, 'in'), k(0.5, 16), k(0.7, 0)],
        y: [k(0, 0), k(0.1, 6), k(0.34, 10), k(0.5, 6), k(0.7, 0)]
      },
      torso: { rot: [k(0, 0), k(0.1, -8), k(0.34, 18, 'in'), k(0.5, 12), k(0.7, 0)] },
      head: { rot: [k(0, 0), k(0.1, -4), k(0.34, 6), k(0.7, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, 30, 'out'), k(0.22, -30), k(0.34, -18, 'in'), k(0.5, -14), k(0.7, 0)], front: front(0.04, 0.66) },
      weapon: {
        aim: [k(0, 0), k(0.1, 80), k(0.22, 90), k(0.34, 100, 'in'), k(0.5, 104), k(0.7, 0)],
        slide: [k(0, 0), k(0.1, 0.3), k(0.56, 0.3), k(0.7, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.1, -40), k(0.34, 30), k(0.7, 0)] },
      backFore: { rot: [k(0, 0), k(0.34, -15), k(0.7, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.1, -10), k(0.34, -32), k(0.5, -28), k(0.7, 0)] },
      backLeg: { rot: [k(0, 0), k(0.34, 28), k(0.5, 24), k(0.7, 0)] }
    }
  },
  // Na Tra kiểu 2: chúc thương xuống sau chân rồi hất ngược lên chéo trước mặt, người bật theo.
  na_tra_upcut: {
    duration: 0.64, loop: false, hit: 0.3, lag: LAG,
    grip2: [k(0, 0), k(0.06, 1), k(0.5, 1), k(0.64, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.14, -8, 'out'), k(0.3, 18, 'in'), k(0.46, 14), k(0.64, 0)], y: [k(0, 0), k(0.14, 6), k(0.3, -10, 'out'), k(0.42, 0), k(0.64, 0)] },
      torso: { rot: [k(0, 0), k(0.14, 12), k(0.3, -8, 'in'), k(0.46, -6), k(0.64, 0)] },
      head: { rot: [k(0, 0), k(0.14, 6), k(0.3, -8), k(0.64, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, 20, 'out'), k(0.3, -110, 'in'), k(0.46, -118), k(0.64, 0)], front: front(0.04, 0.6) },
      weapon: {
        aim: [k(0, 0), k(0.14, 140, 'out'), k(0.3, 30, 'in'), k(0.46, 4), k(0.64, 0)],
        slide: [k(0, 0), k(0.14, 0.3), k(0.46, 0.3), k(0.64, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.14, -20), k(0.3, -60), k(0.64, 0)] },
      backFore: { rot: [k(0, 0), k(0.3, -20), k(0.64, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.14, -14), k(0.3, -24), k(0.64, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 18), k(0.64, 0)] }
    }
  },
  // Na Tra kiểu 3: bật cao trên Phong Hỏa Luân, giơ thương qua đầu rồi lao xuống đâm chúc mũi vào mục tiêu.
  na_tra_dive: {
    duration: 0.72, loop: false, hit: 0.36, lag: LAG,
    grip2: [k(0, 0), k(0.06, 1), k(0.58, 1), k(0.72, 0)],
    bones: {
      root: {
        y: [k(0, 0), k(0.08, 8, 'out'), k(0.22, -44, 'out'), k(0.36, 0, 'in'), k(0.72, 0)],
        x: [k(0, 0), k(0.08, -6), k(0.36, 24, 'in'), k(0.5, 18), k(0.72, 0)],
        sy: [k(0, 1), k(0.08, 0.9), k(0.22, 1.06), k(0.36, 0.9, 'in'), k(0.46, 1), k(0.72, 1)]
      },
      torso: { rot: [k(0, 0), k(0.22, -10, 'out'), k(0.36, 22, 'in'), k(0.5, 16), k(0.72, 0)] },
      head: { rot: [k(0, 0), k(0.22, -8), k(0.36, 10), k(0.72, 0)] },
      frontArm: { rot: [k(0, 0), k(0.22, -150, 'out'), k(0.36, -40, 'in'), k(0.5, -36), k(0.72, 0)], front: front(0.04, 0.68) },
      weapon: {
        aim: [k(0, 0), k(0.22, -40, 'out'), k(0.36, 104, 'in'), k(0.5, 102), k(0.72, 0)],
        slide: [k(0, 0), k(0.22, 0.1), k(0.36, 0.35, 'in'), k(0.56, 0.3), k(0.72, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.22, -120), k(0.36, 30), k(0.72, 0)] },
      backFore: { rot: [k(0, 0), k(0.36, -15), k(0.72, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.22, -34), k(0.36, -20), k(0.72, 0)] },
      backLeg: { rot: [k(0, 0), k(0.22, 28), k(0.36, 16), k(0.72, 0)] }
    }
  },
  // Nhị Lang Thần kiểu 1 (thay slash lõi, đánh xa): giơ đinh ba qua vai chém chéo xuống, mũi chĩa về địch ở mốc chạm cho đao
  // khí bay ra.
  nhi_lang_than_cleave: {
    duration: 0.6, loop: false, hit: 0.3, lag: LAG, like: 'slash', alts: ['nhi_lang_than_jab', 'nhi_lang_than_glare'],
    grip2: [k(0, 0), k(0.18, 0), k(0.23, 1), k(0.48, 1), k(0.6, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.16, -6), k(0.3, 12, 'in'), k(0.6, 0)] },
      torso: { rot: [k(0, 0), k(0.16, -9, 'out'), k(0.3, 13, 'in'), k(0.6, 0)] },
      head: { rot: [k(0, 0), k(0.16, -6), k(0.3, 8), k(0.6, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, -140, 'out'), k(0.3, -30, 'in'), k(0.42, -26), k(0.6, 0)], front: front(0.05, 0.56) },
      weapon: { aim: [k(0, 0), k(0.16, -95, 'out'), k(0.3, 92, 'in'), k(0.42, 96), k(0.6, 0)], behind: [k(0, 0), k(0.06, 1, 'step'), k(0.24, 0, 'step')] },
      backArm: { rot: [k(0, 0), k(0.16, 25), k(0.3, -30), k(0.6, 0)] },
      backFore: { rot: [k(0, 0), k(0.16, -25), k(0.3, -10), k(0.6, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, -14), k(0.6, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 12), k(0.6, 0)] }
    }
  },
  // Nhị Lang Thần kiểu 2: rút người về rồi đâm thẳng đinh ba tới, mũi nằm ngang chĩa vào địch.
  nhi_lang_than_jab: {
    duration: 0.62, loop: false, hit: 0.3, lag: LAG,
    grip2: [k(0, 0), k(0.06, 1), k(0.5, 1), k(0.62, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.18, -8, 'out'), k(0.3, 18, 'in'), k(0.62, 0)] },
      torso: { rot: [k(0, 0), k(0.18, -7), k(0.3, 10, 'in'), k(0.62, 0)] },
      head: { rot: [k(0, 0), k(0.18, -4), k(0.3, 6), k(0.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, 25, 'out'), k(0.3, -30, 'in'), k(0.44, -26), k(0.62, 0)], front: front(0.04, 0.58) },
      weapon: {
        aim: [k(0, 0), k(0.18, 72, 'out'), k(0.3, 82, 'in'), k(0.44, 82), k(0.62, 0)],
        slide: [k(0, 0), k(0.18, 0), k(0.3, 0.3, 'in'), k(0.46, 0.3), k(0.62, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.18, -30), k(0.3, 30), k(0.62, 0)] },
      backFore: { rot: [k(0, 0), k(0.18, -30), k(0.3, -15), k(0.62, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, -22), k(0.62, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 18), k(0.62, 0)] }
    }
  },
  // Nhị Lang Thần kiểu 3: tay kia chạm lên trán mở mắt thứ ba, ngả người ra sau, rồi hất đầu và thân tới, đinh ba chĩa theo.
  nhi_lang_than_glare: {
    duration: 0.7, loop: false, hit: 0.34, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.16, -6), k(0.34, 0, 'in'), k(0.7, 0)], x: [k(0, 0), k(0.2, -8), k(0.34, 10, 'in'), k(0.7, 0)] },
      torso: { rot: [k(0, 0), k(0.2, -14, 'out'), k(0.34, 12, 'in'), k(0.5, 8), k(0.7, 0)] },
      head: { rot: [k(0, 0), k(0.2, -18, 'out'), k(0.34, 14, 'in'), k(0.5, 10), k(0.7, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, -100, 'out'), k(0.26, -100), k(0.34, -30), k(0.7, 0)], front: [k(0, 0), k(0.06, 1, 'step'), k(0.3, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.1, -150, 'out'), k(0.26, -150), k(0.34, -30), k(0.7, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, -150, 'out'), k(0.34, -42, 'in'), k(0.5, -38), k(0.7, 0)], front: front(0.24, 0.66) },
      weapon: { aim: [k(0, 0), k(0.2, -72, 'out'), k(0.34, 104, 'in'), k(0.5, 100), k(0.7, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, 6), k(0.34, -16), k(0.7, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, -6), k(0.34, 14), k(0.7, 0)] }
    }
  },
  // Bạch Cốt Tinh kiểu 2: lao người tới chĩa đầu lâu trên gậy thẳng vào mặt địch, đạn đầu lâu bay ra từ đó.
  bach_cot_tinh_poke: {
    duration: 0.62, loop: false, hit: 0.3, lag: LAG,
    grip2: [k(0, 0), k(0.06, 1), k(0.5, 1), k(0.62, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.18, -8, 'out'), k(0.3, 16, 'in'), k(0.62, 0)] },
      torso: { rot: [k(0, 0), k(0.18, -8), k(0.3, 12, 'in'), k(0.62, 0)] },
      head: { rot: [k(0, 0), k(0.18, -10), k(0.3, 8), k(0.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, 25, 'out'), k(0.3, -30, 'in'), k(0.44, -26), k(0.62, 0)], front: front(0.04, 0.58) },
      weapon: {
        aim: [k(0, 0), k(0.18, 70, 'out'), k(0.3, 80, 'in'), k(0.44, 80), k(0.62, 0)],
        slide: [k(0, 0), k(0.18, 0), k(0.3, 0.3, 'in'), k(0.46, 0.3), k(0.62, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.18, -30), k(0.3, 30), k(0.62, 0)] },
      backFore: { rot: [k(0, 0), k(0.18, -30), k(0.3, -15), k(0.62, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, -20), k(0.62, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 16), k(0.62, 0)] }
    }
  },
  // Bạch Cốt Tinh kiểu 3: xoay người một vòng, gậy xương quay một vòng quanh giữa cán, rồi chĩa đầu lâu về địch, tay kia giơ
  // móng vuốt.
  bach_cot_tinh_twirl: {
    duration: 0.72, loop: false, hit: 0.34, lag: LAG,
    bones: {
      root: {
        sx: [k(0, 1), k(0.06, 1), k(0.13, -1), k(0.2, 1), k(0.72, 1)],
        y: [k(0, 0), k(0.06, 4), k(0.16, -14, 'out'), k(0.28, 0, 'in'), k(0.72, 0)],
        x: [k(0, 0), k(0.34, 10, 'in'), k(0.72, 0)]
      },
      torso: { rot: [k(0, 0), k(0.16, -8), k(0.34, 12, 'in'), k(0.5, 8), k(0.72, 0)] },
      head: { rot: [k(0, 0), k(0.16, -10), k(0.34, 8), k(0.5, -6), k(0.72, 0)] },
      frontArm: { rot: [k(0, 0), k(0.06, -60, 'out'), k(0.24, -70), k(0.34, -60, 'in'), k(0.5, -56), k(0.72, 0)], front: front(0.04, 0.66) },
      weapon: {
        aim: [k(0, 0), k(0.06, 0), k(0.24, 0), k(0.34, 72, 'in'), k(0.5, 68), k(0.72, 0)],
        spin: [k(0, 0), k(0.04, 0), k(0.24, 360, 'linear'), k(0.72, 360)],
        slide: [k(0, 0), k(0.04, 0.5), k(0.24, 0.5), k(0.32, 0), k(0.72, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.16, -60), k(0.34, -150, 'out'), k(0.5, -146), k(0.72, 0)] },
      backFore: { bend: [k(0, 0), k(0.16, -60), k(0.34, -40), k(0.5, -44), k(0.72, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.16, -14), k(0.34, -12), k(0.72, 0)] },
      backLeg: { rot: [k(0, 0), k(0.16, 12), k(0.34, 10), k(0.72, 0)] }
    }
  },
  // Khương Tử Nha kiểu 2: hạ thấp người khuỵu gối, hai tay nắm cần nằm ngang ngang hông, chọc thẳng tới như chống gậy dò
  // đường (khác kiểu 1 quăng cần chéo từ trên vai).
  khuong_tu_nha_poke: {
    duration: 0.64, loop: false, hit: 0.3, lag: LAG,
    grip2: [k(0, 0), k(0.06, 1), k(0.5, 1), k(0.64, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.16, -8, 'out'), k(0.3, 18, 'in'), k(0.46, 14), k(0.64, 0)],
        y: [k(0, 0), k(0.16, 12), k(0.3, 16, 'in'), k(0.46, 12), k(0.64, 0)],
        sy: [k(0, 1), k(0.16, 0.92), k(0.3, 0.9), k(0.46, 0.94), k(0.64, 1)]
      },
      torso: { rot: [k(0, 0), k(0.16, 6), k(0.3, 22, 'in'), k(0.46, 18), k(0.64, 0)] },
      head: { rot: [k(0, 0), k(0.16, -6), k(0.3, -12), k(0.46, -8), k(0.64, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, 30, 'out'), k(0.3, -10, 'in'), k(0.46, -6), k(0.64, 0)], front: front(0.04, 0.6) },
      weapon: {
        aim: [k(0, 0), k(0.16, 70, 'out'), k(0.3, 70, 'in'), k(0.46, 70), k(0.64, 0)],
        slide: [k(0, 0), k(0.16, 0), k(0.3, 0.35, 'in'), k(0.46, 0.3), k(0.64, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.16, -30), k(0.3, 30), k(0.64, 0)] },
      backFore: { rot: [k(0, 0), k(0.16, -30), k(0.3, -15), k(0.64, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.16, -24), k(0.3, -36), k(0.46, -32), k(0.64, 0)] },
      backLeg: { rot: [k(0, 0), k(0.16, 26), k(0.3, 34), k(0.46, 30), k(0.64, 0)] }
    }
  },
  // Khương Tử Nha kiểu 3: nhún nhảy một cái, quay cần một vòng trước người quanh giữa cán, rồi ưỡn người giơ cần chĩa chếch
  // lên trời về phía địch như gọi sấm (khác kiểu 1 chúc xuống, kiểu 2 chọc ngang thấp).
  khuong_tu_nha_twirl: {
    duration: 0.74, loop: false, hit: 0.36, lag: LAG,
    bones: {
      root: {
        y: [k(0, 0), k(0.06, 6, 'out'), k(0.18, -22, 'out'), k(0.3, 0, 'in'), k(0.36, -8), k(0.52, -6), k(0.74, 0)],
        sy: [k(0, 1), k(0.06, 0.92), k(0.18, 1.05), k(0.3, 0.94, 'in'), k(0.4, 1), k(0.74, 1)],
        x: [k(0, 0), k(0.36, 10, 'in'), k(0.74, 0)]
      },
      torso: { rot: [k(0, 0), k(0.18, -8), k(0.36, -10, 'in'), k(0.52, -8), k(0.74, 0)] },
      head: { rot: [k(0, 0), k(0.18, -8), k(0.36, -14), k(0.52, -12), k(0.74, 0)] },
      frontArm: { rot: [k(0, 0), k(0.06, -70, 'out'), k(0.26, -75), k(0.36, -125, 'in'), k(0.52, -120), k(0.74, 0)], front: front(0.04, 0.7) },
      weapon: {
        aim: [k(0, 0), k(0.06, 0), k(0.26, 0), k(0.36, 40, 'in'), k(0.52, 36), k(0.74, 0)],
        spin: [k(0, 0), k(0.04, 0), k(0.26, 360, 'linear'), k(0.74, 360)],
        slide: [k(0, 0), k(0.04, 0.5), k(0.26, 0.5), k(0.34, 0), k(0.74, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.18, 20), k(0.36, -20), k(0.74, 0)] },
      backFore: { rot: [k(0, 0), k(0.36, -20), k(0.74, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.18, -20), k(0.36, -10), k(0.74, 0)] },
      backLeg: { rot: [k(0, 0), k(0.18, 16), k(0.36, 8), k(0.74, 0)] }
    }
  },
  // Đát Kỷ kiểu 1 (thay cast lõi): nghiêng đầu liếc mắt, chĩa mặt gương về địch, tay kia chống hông, cánh hoa bay ra từ gương.
  dat_ky_glance: {
    duration: 0.66, loop: false, hit: 0.3, lag: LAG, like: 'cast', alts: ['dat_ky_kiss', 'dat_ky_spin'],
    bones: {
      root: { y: [k(0, 0), k(0.15, -6), k(0.3, -2), k(0.66, 0)], x: [k(0, 0), k(0.15, -4), k(0.3, 6, 'in'), k(0.66, 0)] },
      torso: { rot: [k(0, 0), k(0.15, -8), k(0.3, 6, 'in'), k(0.66, 0)] },
      head: { rot: [k(0, 0), k(0.15, -14), k(0.3, -10), k(0.4, 6), k(0.5, -6), k(0.66, 0)] },
      frontArm: { rot: [k(0, 0), k(0.15, 22, 'out'), k(0.3, -84, 'in'), k(0.42, -96, 'out'), k(0.66, 0)], front: front(0.04, 0.6) },
      weapon: { aim: [k(0, 0), k(0.15, 108, 'out'), k(0.3, 62, 'in'), k(0.42, 34, 'out'), k(0.66, 0)] },
      backArm: { rot: [k(0, 0), k(0.15, 34), k(0.5, 34), k(0.66, 0)] },
      backFore: { bend: [k(0, 0), k(0.15, -100), k(0.5, -100), k(0.66, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, -10), k(0.66, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 8), k(0.66, 0)] }
    }
  },
  // Đát Kỷ kiểu 2: tay kia đưa lên môi rồi hất ra hôn gió về phía địch, gương giữ bên người.
  dat_ky_kiss: {
    duration: 0.66, loop: false, hit: 0.3, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.14, -4), k(0.3, 8, 'in'), k(0.66, 0)], y: [k(0, 0), k(0.14, -4), k(0.3, 0), k(0.66, 0)] },
      torso: { rot: [k(0, 0), k(0.14, -6), k(0.3, 8, 'in'), k(0.66, 0)] },
      head: { rot: [k(0, 0), k(0.14, 10), k(0.3, -6), k(0.44, -10), k(0.66, 0)] },
      backArm: { rot: [k(0, 0), k(0.14, -50, 'out'), k(0.22, -52), k(0.3, -95, 'in'), k(0.44, -90), k(0.66, 0)], front: [k(0, 0), k(0.04, 1, 'step'), k(0.6, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.14, -140, 'out'), k(0.22, -142), k(0.3, -15, 'in'), k(0.44, -20), k(0.66, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, 10), k(0.3, 6), k(0.66, 0)] },
      weapon: { aim: [k(0, 0), k(0.14, 8), k(0.3, 4), k(0.66, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, -10), k(0.66, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 8), k(0.66, 0)] }
    }
  },
  // Đát Kỷ kiểu 3: xoay một vòng cho chín đuôi quét, nhón lên, rồi chĩa mặt gương thẳng vào địch.
  dat_ky_spin: {
    duration: 0.74, loop: false, hit: 0.36, lag: LAG,
    bones: {
      root: {
        sx: [k(0, 1), k(0.06, 1), k(0.14, -1), k(0.22, 1), k(0.74, 1)],
        y: [k(0, 0), k(0.06, 4), k(0.16, -14, 'out'), k(0.28, 0, 'in'), k(0.74, 0)],
        x: [k(0, 0), k(0.36, 10, 'in'), k(0.74, 0)]
      },
      torso: { rot: [k(0, 0), k(0.16, -8), k(0.36, 12, 'in'), k(0.52, 8), k(0.74, 0)] },
      head: { rot: [k(0, 0), k(0.16, -12), k(0.36, -8), k(0.52, 6), k(0.74, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -140, 'out'), k(0.36, -70, 'in'), k(0.52, -66), k(0.74, 0)], front: front(0.04, 0.7) },
      weapon: { aim: [k(0, 0), k(0.12, -40), k(0.36, 72, 'in'), k(0.52, 70), k(0.74, 0)] },
      backArm: { rot: [k(0, 0), k(0.16, 30), k(0.52, 34), k(0.74, 0)] },
      backFore: { bend: [k(0, 0), k(0.16, -90), k(0.52, -100), k(0.74, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.16, -12), k(0.36, -12), k(0.74, 0)] },
      backLeg: { rot: [k(0, 0), k(0.16, 10), k(0.36, 10), k(0.74, 0)] }
    }
  },
  // Lục Nhĩ Mi Hầu kiểu 1 (thay slash lõi): vác gậy qua vai rồi bổ chéo xuống bằng hai tay, y chang bản gốc.
  luc_nhi_mi_hau_swipe: {
    duration: 0.62, loop: false, hit: 0.28, lag: LAG, like: 'slash', alts: ['luc_nhi_mi_hau_poke', 'luc_nhi_mi_hau_hop'],
    grip2: [k(0, 0), k(0.16, 0), k(0.21, 1), k(0.46, 1), k(0.62, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.15, -6), k(0.28, 14, 'in'), k(0.62, 0)] },
      torso: { rot: [k(0, 0), k(0.15, 15, 'out'), k(0.28, -8, 'in'), k(0.62, 0)] },
      head: { rot: [k(0, 0), k(0.15, 8), k(0.28, -8), k(0.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.15, 30, 'out'), k(0.28, -84, 'in'), k(0.38, -112, 'out'), k(0.62, 0)], front: front(0.05, 0.56) },
      weapon: {
        aim: [k(0, 0), k(0.15, 128, 'out'), k(0.28, 52, 'in'), k(0.38, 14, 'out'), k(0.62, 0)],
        slide: [k(0, 0), k(0.1, 0.3), k(0.46, 0.3), k(0.62, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.15, 25), k(0.28, -30), k(0.62, 0)] },
      backFore: { rot: [k(0, 0), k(0.15, -25), k(0.28, -10), k(0.62, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.28, -16), k(0.62, 0)] },
      backLeg: { rot: [k(0, 0), k(0.28, 14), k(0.62, 0)] }
    }
  },
  // Lục Nhĩ Mi Hầu kiểu 2: rút về rồi đâm thẳng, gậy vươn dài ra một chút như nhái gậy Như Ý.
  luc_nhi_mi_hau_poke: {
    duration: 0.62, loop: false, hit: 0.3, lag: LAG,
    grip2: [k(0, 0), k(0.06, 1), k(0.5, 1), k(0.62, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.18, -10, 'out'), k(0.3, 20, 'in'), k(0.46, 16), k(0.62, 0)] },
      torso: { rot: [k(0, 0), k(0.18, -8), k(0.3, 12, 'in'), k(0.62, 0)] },
      head: { rot: [k(0, 0), k(0.18, -5), k(0.3, 7), k(0.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, 25, 'out'), k(0.3, -30, 'in'), k(0.44, -26), k(0.62, 0)], front: front(0.04, 0.58) },
      weapon: {
        aim: [k(0, 0), k(0.18, 74, 'out'), k(0.3, 86, 'in'), k(0.44, 86), k(0.62, 0)],
        slide: [k(0, 0), k(0.18, 0), k(0.3, 0.32, 'in'), k(0.46, 0.3), k(0.62, 0)],
        sy: [k(0, 1), k(0.24, 1), k(0.3, 1.35, 'out'), k(0.4, 1.3), k(0.5, 1, 'in'), k(0.62, 1)]
      },
      backArm: { rot: [k(0, 0), k(0.18, -30), k(0.3, 30), k(0.62, 0)] },
      backFore: { rot: [k(0, 0), k(0.18, -30), k(0.3, -15), k(0.62, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, -24), k(0.62, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 20), k(0.62, 0)] }
    }
  },
  // Lục Nhĩ Mi Hầu kiểu 3: bật lên quay lưng nửa vòng rồi quay lại giữa không, giơ gậy qua đầu bổ xuống lúc tiếp đất.
  luc_nhi_mi_hau_hop: {
    duration: 0.74, loop: false, hit: 0.36, lag: LAG,
    grip2: [k(0, 0), k(0.28, 0), k(0.32, 1), k(0.58, 1), k(0.74, 0)],
    bones: {
      root: {
        sx: [k(0, 1), k(0.06, 1), k(0.11, -1), k(0.17, -1), k(0.22, 1), k(0.74, 1)],
        y: [k(0, 0), k(0.06, 8, 'out'), k(0.2, -36, 'out'), k(0.36, 2, 'in'), k(0.46, 0), k(0.74, 0)],
        x: [k(0, 0), k(0.36, 18, 'in'), k(0.52, 14), k(0.74, 0)],
        sy: [k(0, 1), k(0.06, 0.9), k(0.2, 1.06), k(0.36, 0.9, 'in'), k(0.46, 1), k(0.74, 1)]
      },
      torso: { rot: [k(0, 0), k(0.24, -12, 'out'), k(0.36, 18, 'in'), k(0.52, 12), k(0.74, 0)] },
      head: { rot: [k(0, 0), k(0.24, -10), k(0.36, 10), k(0.74, 0)] },
      frontArm: { rot: [k(0, 0), k(0.24, -165, 'out'), k(0.36, -28, 'in'), k(0.52, -24), k(0.74, 0)], front: front(0.04, 0.7) },
      weapon: {
        aim: [k(0, 0), k(0.24, -110, 'out'), k(0.36, 112, 'in'), k(0.52, 110), k(0.74, 0)],
        slide: [k(0, 0), k(0.12, 0.35), k(0.56, 0.35), k(0.74, 0)],
        behind: [k(0, 0), k(0.08, 1, 'step'), k(0.3, 0, 'step')]
      },
      backArm: { rot: [k(0, 0), k(0.24, -130), k(0.36, 30), k(0.74, 0)] },
      backFore: { rot: [k(0, 0), k(0.24, -30), k(0.36, -10), k(0.74, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -30), k(0.36, -16), k(0.74, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 26), k(0.36, 14), k(0.74, 0)] }
    }
  },
  // Hằng Nga kiểu 2: hạ đèn xuống sau chân rồi múc một đường từ dưới lên ra trước, mặt đèn chĩa về địch, tay kia dang ra sau.
  hang_nga_scoop: {
    duration: 0.78, loop: false, hit: 0.38, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.2, -6), k(0.38, 8, 'in'), k(0.78, 0)], y: [k(0, 0), k(0.2, 6), k(0.38, -6, 'out'), k(0.54, 0), k(0.78, 0)] },
      torso: { rot: [k(0, 0), k(0.2, 10), k(0.38, -6, 'in'), k(0.56, -4), k(0.78, 0)] },
      head: { rot: [k(0, 0), k(0.2, 8), k(0.38, -8), k(0.78, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, 40, 'out'), k(0.38, -100, 'in'), k(0.56, -96), k(0.78, 0)], front: front(0.04, 0.72) },
      weapon: { aim: [k(0, 0), k(0.2, 130, 'out'), k(0.38, 50, 'in'), k(0.56, 44), k(0.78, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, -30), k(0.38, 50, 'out'), k(0.56, 46), k(0.78, 0)] },
      backFore: { bend: [k(0, 0), k(0.2, -60), k(0.38, -20), k(0.78, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -8), k(0.38, -14), k(0.78, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 8), k(0.38, 12), k(0.78, 0)] }
    }
  },
  // Hằng Nga kiểu 3: nhón lên xoay một vòng như múa lụa, đèn nâng trên đầu, rồi hạ đèn chĩa về địch.
  hang_nga_twirl: {
    duration: 0.84, loop: false, hit: 0.42, lag: LAG,
    bones: {
      root: {
        sx: [k(0, 1), k(0.08, 1), k(0.17, -1), k(0.26, 1), k(0.84, 1)],
        y: [k(0, 0), k(0.08, 4), k(0.2, -12, 'out'), k(0.42, 0, 'in'), k(0.84, 0)]
      },
      torso: { rot: [k(0, 0), k(0.2, -8), k(0.42, 8, 'in'), k(0.6, 6), k(0.84, 0)] },
      head: { rot: [k(0, 0), k(0.2, -12), k(0.42, 6), k(0.84, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -140, 'out'), k(0.3, -150), k(0.42, -80, 'in'), k(0.6, -84), k(0.84, 0)], front: front(0.04, 0.78) },
      weapon: { aim: [k(0, 0), k(0.1, -20), k(0.3, -24), k(0.42, 56, 'in'), k(0.6, 50), k(0.84, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, 60, 'out'), k(0.42, 40), k(0.84, 0)] },
      backFore: { bend: [k(0, 0), k(0.2, -20), k(0.42, -30), k(0.84, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -10), k(0.42, -12), k(0.84, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 10), k(0.42, 10), k(0.84, 0)] }
    }
  },
  // Thân Công Báo kiểu 2: kéo biển ra sau hông rồi phẩy một đường ngang từ dưới lên, mặt biển chĩa về địch như dí tờ quảng
  // cáo vào mặt, tay kia vẫy "lại đây".
  than_cong_bao_swing: {
    duration: 0.66, loop: false, hit: 0.3, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.16, -6), k(0.3, 10, 'in'), k(0.66, 0)], y: [k(0, 0), k(0.16, 4), k(0.3, -4), k(0.46, 0), k(0.66, 0)] },
      torso: { rot: [k(0, 0), k(0.16, -12, 'out'), k(0.3, 14, 'in'), k(0.46, 10), k(0.66, 0)] },
      head: { rot: [k(0, 0), k(0.16, -6), k(0.3, 8), k(0.66, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, 35, 'out'), k(0.3, -62, 'in'), k(0.46, -58), k(0.66, 0)], front: front(0.04, 0.62) },
      weapon: { aim: [k(0, 0), k(0.16, 125, 'out'), k(0.3, 62, 'in'), k(0.38, 72), k(0.46, 58), k(0.66, 0)] },
      backArm: { rot: [k(0, 0), k(0.16, -80, 'out'), k(0.46, -84), k(0.66, 0)], front: front(0.06, 0.6) },
      backFore: { bend: [k(0, 0), k(0.16, -40), k(0.24, -120), k(0.32, -40), k(0.4, -120), k(0.48, -40), k(0.66, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, -14), k(0.66, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 12), k(0.66, 0)] }
    }
  },
  // Thân Công Báo kiểu 3: bước tới, tay kia đặt lên ngực cúi chào thật sâu, đẩy biển chúc về phía địch.
  than_cong_bao_bow: {
    duration: 0.74, loop: false, hit: 0.36, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.2, 6), k(0.36, 20, 'in'), k(0.5, 16), k(0.74, 0)], y: [k(0, 0), k(0.2, -6), k(0.36, 4, 'in'), k(0.74, 0)] },
      torso: { rot: [k(0, 0), k(0.2, -8), k(0.36, 26, 'in'), k(0.52, 22), k(0.74, 0)] },
      head: { rot: [k(0, 0), k(0.2, -8), k(0.36, 8), k(0.52, 12), k(0.74, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, -120, 'out'), k(0.36, -60, 'in'), k(0.52, -56), k(0.74, 0)], front: front(0.04, 0.7) },
      weapon: { aim: [k(0, 0), k(0.2, -20), k(0.36, 58, 'in'), k(0.52, 54), k(0.74, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, -50), k(0.36, -36), k(0.74, 0)], front: [k(0, 0), k(0.12, 1, 'step'), k(0.68, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.2, -125), k(0.36, -120), k(0.74, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -20), k(0.36, -22), k(0.74, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 14), k(0.36, 18), k(0.74, 0)] }
    }
  }
} satisfies Record<string, AnimDef>;
