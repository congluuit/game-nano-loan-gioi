// Animation riêng của tướng phe quái và boss (task VFX của phe này). Tên bắt đầu bằng id tướng, ví dụ <heroId>_ten.
// Viết như anims.ts (quy ước góc, kênh aim, slide, spin, grip2 ở đầu file đó), gán cho chiêu qua battle/vfx/skills/monsters.json.
// Nhắc nhanh: frontArm âm là vung ra trước, lên trên (-90 ngang vai, -170 giơ thẳng trời); aim của weapon là hướng cán so với
// lúc nghỉ (0 dựng đứng, 90 nằm ngang chĩa tới, âm là ngả ra sau vai); spin cộng sau khi kẹp cổ tay, khóa cuối là bội của 360.
// 6 quái Mùa 2 (6.2, 6.4). Rig thật: Thiên Binh, Bản Cập Nhật 2, Ông Già Tuyết
// cầm hai tay (giáo, thương cờ, gậy kẹo); Thiên Tướng, Thông Báo cầm một tay (gậy máy chấm vân tay, con trỏ chuột); Niên Thú
// tay không (xương weapon không có ảnh).
import type { AnimDef } from '../types';
import { front, k, LAG } from '../animKit';

export const MONSTER_ANIMS = {
  // Thiên Binh Tăng Ca
  // Đòn thường Ngáp Dài: giáo đang dựa vai (cán ngả ra sau, tay cầm ngang ngực), uể oải hạ giáo chọc một nhát ngắn ra trước,
  // rồi gác giáo lại lên vai, vươn vai ngáp một hơi dài (đầu ngửa, tay buông duỗi lên trời, thân phồng). Mốc chạm ở nhát chọc,
  // sớm như mọi đòn thường (sim lấy đà 0,25 giây), phần ngáp là nhịp thu đòn.
  thien_binh_tang_ca_yawn: {
    duration: 1.15, loop: false, hit: 0.26, lag: LAG,
    grip2: [k(0, 0), k(0.14, 0), k(0.2, 1), k(0.36, 1), k(0.44, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.12, -4), k(0.26, 14, 'in'), k(0.4, 10), k(0.6, 0), k(1.15, 0)], sy: [k(0, 1), k(0.2, 0.97), k(0.3, 1), k(0.7, 1.05), k(0.9, 1.04), k(1.15, 1)] },
      torso: { rot: [k(0, 0), k(0.12, -4), k(0.26, 10, 'in'), k(0.4, 8), k(0.7, -10, 'out'), k(0.92, -8), k(1.15, 0)], sy: [k(0, 1), k(0.5, 1), k(0.7, 1.06), k(0.92, 1.04), k(1.15, 1)] },
      head: { rot: [k(0, 0), k(0.26, 6), k(0.44, 2), k(0.7, -22, 'out'), k(0.82, -25), k(0.92, -18), k(1.15, 0)], y: [k(0, 0), k(0.7, -6), k(0.92, -4), k(1.15, 0)] },
      frontArm: { rot: [k(0, 0), k(0.06, -55, 'out'), k(0.16, 15, 'out'), k(0.26, -25, 'in'), k(0.38, -20), k(0.52, -60, 'out'), k(0.98, -58), k(1.15, 0)], front: front(0.12, 0.5) },
      // Cán ngả ra sau vai (giáo dựa vai), hạ ngang chọc tới, rồi gác lại lên vai.
      weapon: {
        aim: [k(0, 0), k(0.06, -55, 'out'), k(0.16, 70, 'out'), k(0.26, 88, 'in'), k(0.38, 86), k(0.52, -55, 'out'), k(0.98, -58), k(1.15, 0)],
        slide: [k(0, 0), k(0.06, 0.25), k(0.16, 0.1), k(0.26, 0.3, 'in'), k(0.38, 0.3), k(0.52, 0.25), k(0.98, 0.25), k(1.15, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.26, 20), k(0.48, 0), k(0.7, -165, 'out'), k(0.86, -160), k(1.0, -40), k(1.15, 0)] },
      backFore: { bend: [k(0, 0), k(0.48, -30), k(0.7, -10), k(0.86, -15), k(1.15, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.26, -16), k(0.5, 0), k(1.15, 0)] },
      backLeg: { rot: [k(0, 0), k(0.26, 12), k(0.5, 0), k(1.15, 0)] }
    }
  },
  // Tuyệt kỹ Ở Lại Trực Thay: giơ giáo lên, cắm phập xuống đất trước mặt (cán dựng, tay trượt xuống), người bẹp một nhịp rồi
  // tựa vào cán giáo, đầu gục gật gù như ngủ gật lúc trực đêm.
  thien_binh_tang_ca_overtime: {
    duration: 1.15, loop: false, hit: 0.46, lag: LAG,
    grip2: [k(0, 0), k(0.3, 0), k(0.36, 1), k(0.95, 1), k(1.15, 0)],
    bones: {
      root: {
        y: [k(0, 0), k(0.28, -26, 'out'), k(0.46, 4, 'in'), k(0.56, 0), k(1.15, 0)],
        sy: [k(0, 1), k(0.28, 1.05), k(0.46, 0.86, 'in'), k(0.6, 1.02), k(0.72, 0.98), k(1.15, 1)]
      },
      torso: { rot: [k(0, 0), k(0.28, -10, 'out'), k(0.46, 12, 'in'), k(0.66, 9), k(0.8, 12), k(0.95, 9), k(1.15, 0)] },
      head: { rot: [k(0, 0), k(0.28, -10), k(0.46, 8), k(0.66, 18), k(0.76, 10), k(0.88, 20), k(1.0, 12), k(1.15, 0)] },
      frontArm: { rot: [k(0, 0), k(0.28, -150, 'out'), k(0.46, -45, 'in'), k(0.95, -40), k(1.15, 0)], front: front(0.04, 1.0) },
      weapon: {
        aim: [k(0, 0), k(0.28, -10, 'out'), k(0.46, 8, 'in'), k(0.95, 6), k(1.15, 0)],
        slide: [k(0, 0), k(0.28, 0.1), k(0.46, 0.45, 'in'), k(0.95, 0.45), k(1.15, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.28, -60), k(0.46, -30), k(0.95, -35), k(1.15, 0)] },
      backFore: { bend: [k(0, 0), k(0.28, -40), k(0.46, -60), k(1.15, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.28, -14), k(0.46, -6), k(1.15, 0)] },
      backLeg: { rot: [k(0, 0), k(0.28, 12), k(0.46, 8), k(1.15, 0)] }
    }
  },
  // Idle riêng (khai ở MONSTER_IDLES, hinh-con-lai Mùa 2): đứng nghỉ giáo dựa vai (tay cầm ngang ngực, vai -28, cán ngả ra
  // sau -50, tay trượt 0,3 về đuôi cán, kênh behind cho cán đi sau vai và sau đầu), thở bốn nhịp 1,6 giây như idle chung, rồi
  // ngáp một hơi dài 2,4 giây: ngửa đầu, ưỡn ngực, tay buông đưa lên vỗ miệng hai nhịp (kênh front để nắm tay nằm trước mặt),
  // giáo nhấc theo vai một chút, rồi về dáng cũ. Vòng 8,8 giây, lệch pha theo đơn vị (randomizePhase) nên cả đội không ngáp
  // cùng lúc. Khóa đầu và cuối trùng nhau để lặp liền. Vào đòn và về idle có trộn 0,12 giây (Puppet IDLE_BLEND).
  thien_binh_tang_ca_idle: {
    duration: 8.8, loop: true,
    lag: { head: 0.12, frontFore: 0.1, backFore: 0.14, weapon: 0.16 },
    bones: {
      torso: {
        y: [k(0, 0), k(0.8, -4), k(1.6, 0), k(2.4, -4), k(3.2, 0), k(4.0, -4), k(4.8, 0), k(5.6, -4), k(6.4, 0), k(7.3, -7, 'out'), k(8.0, -6), k(8.8, 0)],
        sy: [k(0, 1), k(0.8, 1.035), k(1.6, 1), k(2.4, 1.035), k(3.2, 1), k(4.0, 1.035), k(4.8, 1), k(5.6, 1.035), k(6.4, 1), k(7.3, 1.07, 'out'), k(8.0, 1.06), k(8.8, 1)],
        rot: [k(0, 0), k(6.4, 0), k(7.3, -9, 'out'), k(8.0, -8), k(8.8, 0)]
      },
      head: {
        rot: [k(0, -2), k(0.8, 2), k(1.6, -2), k(2.4, 2), k(3.2, -2), k(4.0, 2), k(4.8, -2), k(5.6, 2), k(6.4, -2), k(7.0, -12), k(7.3, -24, 'out'), k(7.7, -26), k(8.0, -22), k(8.4, -6), k(8.8, -2)],
        y: [k(0, 0), k(0.8, -2), k(1.6, 0), k(2.4, -2), k(3.2, 0), k(4.0, -2), k(4.8, 0), k(5.6, -2), k(6.4, 0), k(7.3, -6), k(8.0, -5), k(8.8, 0)]
      },
      // Tay cầm gác giáo lên vai, nhịp thở nhích nhẹ; lúc ngáp vai nhấc cao thêm theo người ưỡn.
      frontArm: { rot: [k(0, -28), k(0.8, -31), k(1.6, -28), k(2.4, -31), k(3.2, -28), k(4.0, -31), k(4.8, -28), k(5.6, -31), k(6.4, -28), k(7.3, -40, 'out'), k(8.0, -38), k(8.8, -28)] },
      frontFore: { rot: [k(0, 0), k(8.8, 0)] },
      weapon: {
        aim: [k(0, -50), k(0.8, -47), k(1.6, -50), k(2.4, -47), k(3.2, -50), k(4.0, -47), k(4.8, -50), k(5.6, -47), k(6.4, -50), k(7.3, -56, 'out'), k(8.0, -54), k(8.8, -50)],
        slide: [k(0, 0.3), k(8.8, 0.3)],
        // Cán đi sau vai, sau đầu (không cắt ngang mặt).
        behind: [k(0, 1), k(8.8, 1)]
      },
      // Tay buông đung đưa theo nhịp thở, lúc ngáp vươn thẳng lên trời rồi buông về.
      backArm: {
        rot: [k(0, -3), k(0.8, 4), k(1.6, -3), k(2.4, 4), k(3.2, -3), k(4.0, 4), k(4.8, -3), k(5.6, 4), k(6.4, -3), k(6.9, -100, 'out'), k(7.3, -106), k(7.55, -98), k(7.8, -106), k(8.05, -98), k(8.4, -20), k(8.8, -3)],
        front: [k(0, 0), k(6.75, 1, 'step'), k(8.3, 0, 'step'), k(8.8, 0)]
      },
      backFore: { rot: [k(0, -2), k(0.8, -6), k(1.6, -2), k(2.4, -6), k(3.2, -2), k(4.0, -6), k(4.8, -2), k(5.6, -6), k(6.4, -2), k(6.9, -85, 'out'), k(7.3, -95), k(7.55, -82), k(7.8, -95), k(8.05, -82), k(8.4, -12), k(8.8, -2)] },
      frontLeg: { rot: [k(0, 0), k(6.4, 0), k(7.3, -4), k(8.0, -4), k(8.8, 0)] },
      backLeg: { rot: [k(0, 0), k(6.4, 0), k(7.3, 4), k(8.0, 4), k(8.8, 0)] }
    }
  },

  // Thiên Tướng Chấm Công
  // Đòn thường Quẹt Vân Tay: giơ máy chấm vân tay chĩa về phía địch, rung hai nhịp "tít tít" rồi đẩy tới. Mốc chạm lúc đẩy.
  thien_tuong_cham_cong_scan: {
    duration: 0.62, loop: false, hit: 0.34, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.14, -4), k(0.34, 8, 'in'), k(0.62, 0)] },
      torso: { rot: [k(0, 0), k(0.14, -6), k(0.34, 8, 'in'), k(0.62, 0)] },
      head: { rot: [k(0, 0), k(0.14, -4), k(0.2, 2), k(0.26, -2), k(0.34, 6), k(0.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, -95, 'out'), k(0.2, -88), k(0.24, -96), k(0.28, -90), k(0.34, -100, 'in'), k(0.46, -95), k(0.62, 0)], front: front(0.04, 0.56) },
      weapon: { aim: [k(0, 0), k(0.14, 45, 'out'), k(0.2, 52), k(0.24, 44), k(0.28, 52), k(0.34, 62, 'in'), k(0.46, 58), k(0.62, 0)] },
      backArm: { rot: [k(0, 0), k(0.14, -20), k(0.34, 10), k(0.62, 0)] },
      backFore: { bend: [k(0, 0), k(0.14, -90), k(0.34, -80), k(0.62, 0)] }
    }
  },
  // Tuyệt kỹ Chấm Đi Muộn: giơ máy chấm lên cao quá đầu, ngửa người, rồi bổ xuống trước như đóng dấu trừ công, nhún gối.
  thien_tuong_cham_cong_stamp: {
    duration: 0.95, loop: false, hit: 0.48, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.3, -16, 'out'), k(0.48, 6, 'in'), k(0.6, 0), k(0.95, 0)], x: [k(0, 0), k(0.3, -6), k(0.48, 18, 'in'), k(0.95, 0)], sy: [k(0, 1), k(0.3, 1.04), k(0.48, 0.9, 'in'), k(0.62, 1), k(0.95, 1)] },
      torso: { rot: [k(0, 0), k(0.3, -14, 'out'), k(0.48, 18, 'in'), k(0.66, 14), k(0.95, 0)] },
      head: { rot: [k(0, 0), k(0.3, -12), k(0.48, 12), k(0.95, 0)] },
      frontArm: { rot: [k(0, 0), k(0.3, -168, 'out'), k(0.48, -40, 'in'), k(0.66, -38), k(0.95, 0)], front: front(0.04, 0.85) },
      weapon: { aim: [k(0, 0), k(0.3, -30, 'out'), k(0.48, 105, 'in'), k(0.66, 100), k(0.95, 0)] },
      backArm: { rot: [k(0, 0), k(0.3, -40), k(0.48, 25), k(0.95, 0)] },
      backFore: { bend: [k(0, 0), k(0.3, -60), k(0.48, -20), k(0.95, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.48, -18), k(0.95, 0)] },
      backLeg: { rot: [k(0, 0), k(0.48, 14), k(0.95, 0)] }
    }
  },

  // Thông Báo Cập Nhật
  // Đòn thường Hiện Giữa Màn Hình: bật nảy lên trước như hộp thoại bật ra (thân dẹt rồi giãn), chĩa con trỏ vào mặt địch.
  thong_bao_cap_nhat_pop: {
    duration: 0.62, loop: false, hit: 0.32, lag: LAG,
    bones: {
      root: {
        y: [k(0, 0), k(0.1, 6, 'out'), k(0.22, -38, 'out'), k(0.32, 0, 'in'), k(0.4, -8), k(0.48, 0), k(0.62, 0)],
        x: [k(0, 0), k(0.1, -6), k(0.32, 26, 'in'), k(0.62, 0)],
        sy: [k(0, 1), k(0.1, 0.82), k(0.22, 1.14), k(0.32, 0.86, 'in'), k(0.4, 1.06), k(0.5, 1), k(0.62, 1)],
        sx: [k(0, 1), k(0.1, 1.14), k(0.22, 0.9), k(0.32, 1.12, 'in'), k(0.4, 0.96), k(0.5, 1), k(0.62, 1)]
      },
      head: { rot: [k(0, 0), k(0.22, -8), k(0.32, 8), k(0.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, 20, 'out'), k(0.32, -40, 'in'), k(0.46, -36), k(0.62, 0)], front: front(0.04, 0.56) },
      weapon: { aim: [k(0, 0), k(0.12, 60, 'out'), k(0.32, 88, 'in'), k(0.46, 86), k(0.62, 0)] },
      backArm: { rot: [k(0, 0), k(0.22, -60), k(0.32, 20), k(0.62, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.22, -20), k(0.32, -10), k(0.62, 0)] },
      backLeg: { rot: [k(0, 0), k(0.22, 16), k(0.32, 8), k(0.62, 0)] }
    }
  },
  // Tuyệt kỹ Nhắc Lại Sau Năm Phút: nảy tại chỗ ba nhịp, nhịp sau cao hơn nhịp trước (hỏi lại, hỏi lại nữa), nhịp cuối đè bẹp
  // xuống trước mặt địch, con trỏ bổ xuống.
  thong_bao_cap_nhat_nag: {
    duration: 1.05, loop: false, hit: 0.72, lag: LAG,
    bones: {
      root: {
        y: [k(0, 0), k(0.1, -16, 'out'), k(0.2, 0, 'in'), k(0.32, -28, 'out'), k(0.44, 0, 'in'), k(0.6, -56, 'out'), k(0.72, 4, 'in'), k(0.82, 0), k(1.05, 0)],
        x: [k(0, 0), k(0.44, 6), k(0.72, 30, 'in'), k(1.05, 0)],
        sy: [k(0, 1), k(0.06, 0.88), k(0.12, 1.08), k(0.2, 0.88), k(0.32, 1.1), k(0.44, 0.86), k(0.6, 1.14), k(0.72, 0.74, 'in'), k(0.84, 1.06), k(0.94, 1), k(1.05, 1)],
        sx: [k(0, 1), k(0.06, 1.1), k(0.12, 0.94), k(0.2, 1.1), k(0.32, 0.92), k(0.44, 1.12), k(0.6, 0.9), k(0.72, 1.24, 'in'), k(0.84, 0.96), k(0.94, 1), k(1.05, 1)]
      },
      head: { rot: [k(0, 0), k(0.32, -8), k(0.6, -12), k(0.72, 10), k(1.05, 0)] },
      frontArm: { rot: [k(0, 0), k(0.44, -60), k(0.6, -165, 'out'), k(0.72, -30, 'in'), k(0.86, -28), k(1.05, 0)], front: front(0.4, 0.95) },
      weapon: { aim: [k(0, 0), k(0.44, 0), k(0.6, -40, 'out'), k(0.72, 110, 'in'), k(0.86, 105), k(1.05, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, -80), k(0.44, -40), k(0.6, -150), k(0.72, 30), k(1.05, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.6, -24), k(0.72, -8), k(1.05, 0)] },
      backLeg: { rot: [k(0, 0), k(0.6, 20), k(0.72, 8), k(1.05, 0)] }
    }
  },

  // Niên Thú (tay không)
  // Đòn thường Vồ Mâm Cỗ: khom người lấy đà, bật vồ tới, hai tay giơ cao xòe vuốt, đáp xuống cào chéo cả hai tay.
  nien_thu_pounce: {
    duration: 0.82, loop: false, hit: 0.42, lag: LAG,
    bones: {
      root: {
        y: [k(0, 0), k(0.16, 10, 'out'), k(0.3, -46, 'out'), k(0.42, 4, 'in'), k(0.52, 0), k(0.82, 0)],
        x: [k(0, 0), k(0.16, -10), k(0.42, 46, 'in'), k(0.6, 40), k(0.82, 0)],
        sy: [k(0, 1), k(0.16, 0.86), k(0.3, 1.08), k(0.42, 0.88, 'in'), k(0.56, 1.02), k(0.82, 1)]
      },
      torso: { rot: [k(0, 0), k(0.16, 16, 'out'), k(0.3, -8), k(0.42, 24, 'in'), k(0.6, 18), k(0.82, 0)] },
      head: { rot: [k(0, 0), k(0.16, 8), k(0.3, -14), k(0.42, 10), k(0.82, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, 20), k(0.3, -170, 'out'), k(0.42, -40, 'in'), k(0.6, -30), k(0.82, 0)], front: front(0.2, 0.75) },
      frontFore: { bend: [k(0, 0), k(0.3, -30), k(0.42, -10), k(0.82, 0)] },
      backArm: { rot: [k(0, 0), k(0.16, 20), k(0.3, -165, 'out'), k(0.42, -50, 'in'), k(0.6, -40), k(0.82, 0)] },
      backFore: { bend: [k(0, 0), k(0.3, -30), k(0.42, -15), k(0.82, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.16, -20), k(0.3, -40), k(0.42, -16), k(0.82, 0)] },
      backLeg: { rot: [k(0, 0), k(0.16, 20), k(0.3, 30), k(0.42, 16), k(0.82, 0)] }
    }
  },
  // Tuyệt kỹ Gầm Đầu Năm: lùi khom gom hơi, rướn người ngửa cổ gầm, ngực ưỡn phồng to, hai tay dang rộng, cả thân rung theo
  // tiếng gầm (thay cry của dữ liệu, góp ý).
  nien_thu_roar: {
    duration: 1.15, loop: false, hit: 0.46, lag: { head: 0.04, backFore: 0.05 },
    bones: {
      root: {
        y: [k(0, 0), k(0.24, 8, 'out'), k(0.46, -12, 'out'), k(0.9, -8), k(1.15, 0)],
        x: [k(0, 0), k(0.24, -12), k(0.46, 10, 'in'), k(0.52, 6), k(0.58, 11), k(0.64, 6), k(0.7, 11), k(0.76, 7), k(0.9, 8), k(1.15, 0)],
        sy: [k(0, 1), k(0.24, 0.88), k(0.46, 1.1), k(0.9, 1.06), k(1.15, 1)],
        sx: [k(0, 1), k(0.24, 1.06), k(0.46, 1.12), k(0.9, 1.08), k(1.15, 1)]
      },
      torso: { rot: [k(0, 0), k(0.24, 14, 'out'), k(0.46, -16, 'in'), k(0.9, -12), k(1.15, 0)], sx: [k(0, 1), k(0.46, 1.12), k(0.9, 1.08), k(1.15, 1)], sy: [k(0, 1), k(0.46, 1.06), k(0.9, 1.05), k(1.15, 1)] },
      head: { rot: [k(0, 0), k(0.24, 14), k(0.46, -28, 'in'), k(0.52, -22), k(0.58, -29), k(0.64, -22), k(0.7, -28), k(0.9, -24), k(1.15, 0)] },
      frontArm: { rot: [k(0, 0), k(0.24, 30), k(0.46, -110, 'out'), k(0.9, -105), k(1.15, 0)], front: front(0.3, 1.0) },
      frontFore: { bend: [k(0, 0), k(0.24, -90), k(0.46, -40), k(0.9, -45), k(1.15, 0)] },
      backArm: { rot: [k(0, 0), k(0.24, 20), k(0.46, 75, 'out'), k(0.9, 70), k(1.15, 0)] },
      backFore: { bend: [k(0, 0), k(0.24, -80), k(0.46, -40), k(0.9, -40), k(1.15, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.24, -10), k(0.46, -20), k(1.15, 0)] },
      backLeg: { rot: [k(0, 0), k(0.24, 10), k(0.46, 18), k(1.15, 0)] }
    }
  },
  // Tuyệt kỹ Cuộn Tròn Giả Ngủ: co người tròn xoe (thân bẹp, cúi đầu vào ngực, hai tay ôm bụng), thở phập phồng vài nhịp, rồi
  // hé mắt dậy duỗi lại.
  nien_thu_curl: {
    duration: 1.3, loop: false, hit: 0.4, lag: LAG,
    bones: {
      root: {
        y: [k(0, 0), k(0.3, 26, 'out'), k(1.05, 26), k(1.3, 0)],
        sy: [k(0, 1), k(0.3, 0.76, 'out'), k(0.5, 0.8), k(0.65, 0.75), k(0.8, 0.8), k(0.95, 0.75), k(1.05, 0.78), k(1.3, 1)],
        sx: [k(0, 1), k(0.3, 1.14, 'out'), k(0.5, 1.1), k(0.65, 1.15), k(0.8, 1.1), k(0.95, 1.15), k(1.05, 1.12), k(1.3, 1)]
      },
      torso: { rot: [k(0, 0), k(0.3, 24, 'out'), k(1.05, 24), k(1.3, 0)] },
      head: { rot: [k(0, 0), k(0.3, 26), k(0.65, 30), k(0.95, 26), k(1.05, 18), k(1.3, 0)], y: [k(0, 0), k(0.3, 14), k(1.05, 14), k(1.3, 0)] },
      frontArm: { rot: [k(0, 0), k(0.3, -30, 'out'), k(1.05, -30), k(1.3, 0)], front: front(0.1, 1.1) },
      frontFore: { bend: [k(0, 0), k(0.3, -130, 'out'), k(1.05, -130), k(1.3, 0)] },
      backArm: { rot: [k(0, 0), k(0.3, -25, 'out'), k(1.05, -25), k(1.3, 0)] },
      backFore: { bend: [k(0, 0), k(0.3, -120, 'out'), k(1.05, -120), k(1.3, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, -36, 'out'), k(1.05, -36), k(1.3, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 30, 'out'), k(1.05, 30), k(1.3, 0)] }
    }
  },
  // Tuyệt kỹ Cắn Liều: nhắm mắt chúi đầu tới, đớp ba nhát liền (đầu gập lên xuống), nhát cuối lao tới xa nhất.
  nien_thu_bite: {
    duration: 1.0, loop: false, hit: 0.56, lag: { backFore: 0.05 },
    bones: {
      root: {
        x: [k(0, 0), k(0.16, -14, 'out'), k(0.3, 14, 'in'), k(0.4, 10), k(0.56, 40, 'in'), k(0.74, 34), k(1.0, 0)],
        y: [k(0, 0), k(0.16, 8), k(0.3, -6), k(0.4, 0), k(0.56, -10), k(0.66, 0), k(1.0, 0)],
        sy: [k(0, 1), k(0.16, 0.9), k(0.3, 1.04), k(0.4, 0.96), k(0.56, 1.06), k(0.7, 1), k(1.0, 1)]
      },
      torso: { rot: [k(0, 0), k(0.16, -8), k(0.3, 18, 'in'), k(0.4, 10), k(0.56, 26, 'in'), k(0.74, 20), k(1.0, 0)] },
      head: { rot: [k(0, 0), k(0.16, -16), k(0.24, -18), k(0.3, 14, 'in'), k(0.36, -10), k(0.44, -16), k(0.56, 18, 'in'), k(0.7, 12), k(1.0, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, 30), k(0.56, -70, 'in'), k(0.74, -60), k(1.0, 0)], front: front(0.3, 0.9) },
      backArm: { rot: [k(0, 0), k(0.16, 25), k(0.56, -60, 'in'), k(0.74, -55), k(1.0, 0)] },
      backFore: { bend: [k(0, 0), k(0.56, -40), k(1.0, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.56, -24), k(1.0, 0)] },
      backLeg: { rot: [k(0, 0), k(0.56, 22), k(1.0, 0)] }
    }
  },

  // Ông Già Tuyết Hàng Nhái (gậy kẹo hai tay)
  // Đòn thường Rung Chuông Giả: gõ cốp gậy kẹo xuống trước (mốc chạm sớm như mọi đòn thường), rồi giơ gậy lên lắc lắc như rung
  // chuông bốn nhịp nhỏ, cười khà.
  ong_gia_tuyet_nhai_bell: {
    duration: 0.95, loop: false, hit: 0.26, lag: LAG,
    grip2: [k(0, 0), k(0.14, 0), k(0.19, 1), k(0.36, 1), k(0.44, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.12, -4), k(0.26, 14, 'in'), k(0.44, 4), k(0.95, 0)], y: [k(0, 0), k(0.26, 2, 'in'), k(0.5, -4), k(0.58, 0), k(0.66, -4), k(0.74, 0), k(0.82, -4), k(0.95, 0)] },
      torso: { rot: [k(0, 0), k(0.12, -10, 'out'), k(0.26, 14, 'in'), k(0.4, 8), k(0.52, -6), k(0.6, -2), k(0.68, -7), k(0.76, -2), k(0.84, -6), k(0.95, 0)] },
      head: { rot: [k(0, 0), k(0.12, -8), k(0.26, 8), k(0.52, -6), k(0.6, 4), k(0.68, -6), k(0.76, 4), k(0.95, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -118, 'out'), k(0.26, -30, 'in'), k(0.38, -28), k(0.48, -115, 'out'), k(0.86, -112), k(0.95, 0)], front: front(0.04, 0.9) },
      weapon: {
        aim: [k(0, 0), k(0.12, -40, 'out'), k(0.26, 100, 'in'), k(0.38, 98), k(0.48, -10, 'out'), k(0.54, 14), k(0.6, -14), k(0.66, 14), k(0.72, -14), k(0.78, 12), k(0.86, -8), k(0.95, 0)],
        slide: [k(0, 0), k(0.12, 0.1), k(0.26, 0.3), k(0.38, 0.3), k(0.48, 0), k(0.95, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.26, 20), k(0.48, -20), k(0.56, -40), k(0.64, -20), k(0.72, -40), k(0.8, -20), k(0.95, 0)] },
      backFore: { bend: [k(0, 0), k(0.26, -20), k(0.56, -60), k(0.95, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.26, -16), k(0.5, 0), k(0.95, 0)] },
      backLeg: { rot: [k(0, 0), k(0.26, 12), k(0.5, 0), k(0.95, 0)] }
    }
  },
  // Tuyệt kỹ Xe Kéo Tuần Lộc, Kéo Cả Đoàn: vươn dài gậy kẹo ra trước như móc kéo, móc trúng thì giật mạnh về sau (ngả người, lùi
  // nửa bước, gậy hất ngược lên vai), kéo địch về phía mình như xe kéo lùi.
  ong_gia_tuyet_nhai_hook: {
    duration: 1.05, loop: false, hit: 0.42, lag: LAG,
    grip2: [k(0, 0), k(0.06, 1), k(0.9, 1), k(1.05, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.18, -8, 'out'), k(0.42, 30, 'in'), k(0.6, -18, 'out'), k(0.78, -14), k(1.05, 0)], sy: [k(0, 1), k(0.18, 0.94), k(0.42, 1.04), k(0.6, 0.94), k(0.78, 1), k(1.05, 1)] },
      torso: { rot: [k(0, 0), k(0.18, -10, 'out'), k(0.42, 20, 'in'), k(0.6, -18, 'out'), k(0.8, -12), k(1.05, 0)] },
      head: { rot: [k(0, 0), k(0.18, -6), k(0.42, 10), k(0.6, -12), k(1.05, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, 20, 'out'), k(0.42, -60, 'in'), k(0.6, -130, 'out'), k(0.8, -120), k(1.05, 0)], front: front(0.04, 0.95) },
      weapon: {
        aim: [k(0, 0), k(0.18, 60, 'out'), k(0.42, 95, 'in'), k(0.6, -40, 'out'), k(0.8, -30), k(1.05, 0)],
        slide: [k(0, 0), k(0.18, 0.1), k(0.42, 0.4, 'in'), k(0.6, 0.15), k(0.9, 0.15), k(1.05, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.18, -30), k(0.42, 30), k(0.6, -20), k(1.05, 0)] },
      backFore: { bend: [k(0, 0), k(0.42, -20), k(0.6, -60), k(1.05, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.42, -24), k(0.6, 8), k(1.05, 0)] },
      backLeg: { rot: [k(0, 0), k(0.42, 20), k(0.6, -10), k(1.05, 0)] }
    }
  },
  // Tuyệt kỹ Phiếu Giảm Giá Hết Hạn: tay buông thò ra sau vai móc trong túi quà, rút ra một nắm phiếu rồi vung tay tung ra trước,
  // gậy kẹo chống đất giữ thăng bằng.
  ong_gia_tuyet_nhai_coupon: {
    duration: 0.95, loop: false, hit: 0.48, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.3, -6), k(0.48, 4, 'in'), k(0.6, 0), k(0.95, 0)], x: [k(0, 0), k(0.3, -8), k(0.48, 10, 'in'), k(0.95, 0)] },
      torso: { rot: [k(0, 0), k(0.3, -16, 'out'), k(0.48, 16, 'in'), k(0.66, 10), k(0.95, 0)] },
      head: { rot: [k(0, 0), k(0.16, -14), k(0.3, -16), k(0.48, 10), k(0.95, 0)] },
      frontArm: { rot: [k(0, 0), k(0.3, -30), k(0.48, -20), k(0.95, 0)] },
      weapon: { aim: [k(0, 0), k(0.3, 10), k(0.48, 20), k(0.95, 0)] },
      backArm: { rot: [k(0, 0), k(0.18, -175, 'out'), k(0.32, -185), k(0.48, -70, 'in'), k(0.6, -80), k(0.95, 0)] },
      backFore: { bend: [k(0, 0), k(0.18, -110), k(0.32, -120), k(0.48, -10, 'in'), k(0.95, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.48, -16), k(0.95, 0)] },
      backLeg: { rot: [k(0, 0), k(0.48, 14), k(0.95, 0)] }
    }
  },

  // Bản Cập Nhật 2 (thương cờ tải về, hai tay)
  // Đòn thường Vá Nóng: phất cờ về phía địch hai nhịp ngắn như nhấn "cài đặt", mốc chạm ở nhịp phất thứ hai.
  ban_cap_nhat_2_patch: {
    duration: 0.62, loop: false, hit: 0.3, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.12, -6), k(0.3, 10, 'in'), k(0.62, 0)] },
      torso: { rot: [k(0, 0), k(0.12, -8), k(0.3, 10, 'in'), k(0.62, 0)] },
      head: { rot: [k(0, 0), k(0.12, -6), k(0.3, 4), k(0.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -120, 'out'), k(0.18, -100), k(0.24, -125), k(0.3, -95, 'in'), k(0.44, -90), k(0.62, 0)], front: front(0.04, 0.56) },
      weapon: { aim: [k(0, 0), k(0.1, -10, 'out'), k(0.18, 30), k(0.24, -5), k(0.3, 45, 'in'), k(0.44, 40), k(0.62, 0)] },
      backArm: { rot: [k(0, 0), k(0.12, -40), k(0.3, 10), k(0.62, 0)] },
      backFore: { bend: [k(0, 0), k(0.12, -60), k(0.62, 0)] }
    }
  },
  // Tuyệt kỹ Ghi Chú Phát Hành 2, Giảm Sức Mạnh: dựng thương cờ thẳng lên trời (vòng tải sau lưng quay), giữ một nhịp "đang
  // tải", rồi phất cờ quét một cung lớn xuống trước như ban hành bản vá bắt buộc.
  ban_cap_nhat_2_notes: {
    duration: 1.05, loop: false, hit: 0.5, lag: LAG,
    grip2: [k(0, 0), k(0.36, 0), k(0.42, 1), k(0.85, 1), k(1.05, 0)],
    bones: {
      root: { y: [k(0, 0), k(0.2, -14, 'out'), k(0.36, -16), k(0.5, 4, 'in'), k(0.62, 0), k(1.05, 0)], sy: [k(0, 1), k(0.2, 1.05), k(0.36, 1.05), k(0.5, 0.92, 'in'), k(0.64, 1), k(1.05, 1)] },
      torso: { rot: [k(0, 0), k(0.2, -10, 'out'), k(0.36, -12), k(0.5, 16, 'in'), k(0.7, 12), k(1.05, 0)] },
      head: { rot: [k(0, 0), k(0.2, -14), k(0.36, -14), k(0.5, 10), k(1.05, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, -160, 'out'), k(0.36, -165), k(0.5, -35, 'in'), k(0.7, -32), k(1.05, 0)], front: front(0.04, 0.95) },
      weapon: {
        aim: [k(0, 0), k(0.2, -5, 'out'), k(0.36, 0), k(0.5, 108, 'in'), k(0.7, 104), k(1.05, 0)],
        slide: [k(0, 0), k(0.36, 0.1), k(0.5, 0.35, 'in'), k(0.85, 0.35), k(1.05, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.2, -120), k(0.36, -125), k(0.5, 20), k(1.05, 0)] },
      backFore: { bend: [k(0, 0), k(0.2, -30), k(0.5, -20), k(1.05, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.5, -18), k(1.05, 0)] },
      backLeg: { rot: [k(0, 0), k(0.5, 14), k(1.05, 0)] }
    }
  },
  // Tuyệt kỹ Lùi Bản: quay thương cờ ngược chiều hai vòng như tua lại (spin âm, quanh giữa cán), rồi chĩa mũi thương vào hai
  // tướng sắp bị đổi chỗ.
  ban_cap_nhat_2_rollback: {
    duration: 1.0, loop: false, hit: 0.45, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.12, 6), k(0.34, -10, 'out'), k(0.45, 0, 'in'), k(1.0, 0)], x: [k(0, 0), k(0.34, -8), k(0.45, 12, 'in'), k(1.0, 0)] },
      torso: { rot: [k(0, 0), k(0.12, 6), k(0.34, -10), k(0.45, 12, 'in'), k(0.7, 8), k(1.0, 0)] },
      head: { rot: [k(0, 0), k(0.34, -8), k(0.45, 6), k(1.0, 0)] },
      frontArm: { rot: [k(0, 0), k(0.06, -70, 'out'), k(0.34, -75), k(0.45, -95, 'in'), k(0.7, -90), k(1.0, 0)], front: front(0.02, 0.9) },
      weapon: {
        aim: [k(0, 0), k(0.06, 0), k(0.34, 0), k(0.45, 60, 'in'), k(0.7, 58), k(1.0, 0)],
        spin: [k(0, 0), k(0.06, 0), k(0.34, -720, 'linear'), k(1.0, -720)],
        slide: [k(0, 0), k(0.06, 0.5), k(0.34, 0.5), k(0.45, 0.15), k(0.8, 0.15), k(1.0, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.12, -60), k(0.34, -50), k(0.45, -100, 'in'), k(0.7, -95), k(1.0, 0)] },
      backFore: { bend: [k(0, 0), k(0.34, -40), k(0.45, -10), k(1.0, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.45, -14), k(1.0, 0)] },
      backLeg: { rot: [k(0, 0), k(0.45, 12), k(1.0, 0)] }
    }
  }
} satisfies Record<string, AnimDef>;

/**
 * Idle riêng theo tướng của phe này (hinh-con-lai Mùa 2): heroId sang tên animation lặp thay cho idle chung. Tướng không có ở
 * đây dùng idle chung như cũ. anims.ts gộp các bảng *_IDLES thành HERO_IDLES; createPuppet (rigs.ts) gọi Puppet.setIdle.
 */
export const MONSTER_IDLES: Record<string, keyof typeof MONSTER_ANIMS> = {
  thien_binh_tang_ca: 'thien_binh_tang_ca_idle'
};
