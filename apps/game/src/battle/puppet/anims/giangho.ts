// Animation riêng của tướng phe Giang Hồ (task VFX của phe này). Tên bắt đầu bằng id tướng, ví dụ <heroId>_ten.
// Viết như anims.ts (quy ước góc, kênh aim, slide, spin, grip2 ở đầu file đó), gán cho chiêu qua battle/vfx/skills/giangho.json.
// Bảng động tác từng tướng Tướng chưa có art chạy bằng hình nộm (cán dài một tay), nên động tác phải
// đọc được qua bóng dáng thân và tay: cúi chào, ngồi xổm, quỳ một gối, che mắt nhìn quanh, chống nạnh, tạo dáng.
// Chân: rot âm là đá ra trước. Hạ người bằng root y dương (xoay chân lên thì bàn chân rời đất, bù bằng root y).
import type { AnimDef } from '../types';
import { front, k, LAG } from '../animKit';

export const GIANGHO_ANIMS = {
  // Ngụy Quân Tử, đòn thường Kiếm Quân Tử: cúi chào lễ phép (tay kia đặt lên ngực), rồi đứng bật dậy hất kiếm từ dưới lên.
  nguy_quan_tu_bow_cut: {
    duration: 0.68, loop: false, hit: 0.32, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.16, -4), k(0.32, 14, 'in'), k(0.68, 0)], y: [k(0, 0), k(0.16, 4), k(0.32, -8, 'out'), k(0.5, 0)] },
      torso: { rot: [k(0, 0), k(0.16, 20, 'out'), k(0.24, 14), k(0.32, -8, 'in'), k(0.68, 0)] },
      head: { rot: [k(0, 0), k(0.16, 16), k(0.26, 10), k(0.32, -8), k(0.68, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, 18), k(0.24, 30, 'out'), k(0.32, -86, 'in'), k(0.41, -124, 'out'), k(0.5, -120), k(0.68, 0)], front: front(0.04, 0.62) },
      weapon: { aim: [k(0, 0), k(0.16, 40), k(0.24, 110, 'out'), k(0.32, 46, 'in'), k(0.41, -26, 'out'), k(0.5, -34), k(0.68, 0)] },
      backArm: { rot: [k(0, 0), k(0.16, -40), k(0.28, -38), k(0.36, 20), k(0.68, 0)] },
      backFore: { rot: [k(0, 0), k(0.16, -115), k(0.28, -110), k(0.36, -20), k(0.68, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.32, -16), k(0.68, 0)] },
      backLeg: { rot: [k(0, 0), k(0.32, 12), k(0.68, 0)] }
    }
  },
  // Ngụy Quân Tử, tuyệt kỹ Quân Tử Chi Giao: dựng kiếm trước mặt thề (tay kia đặt lên ngực, cúi đầu), giơ kiếm lên trời,
  // rồi cắm mũi kiếm xuống đất trước mặt, ưỡn ngực nhận vỗ tay.
  nguy_quan_tu_oath: {
    duration: 1.05, loop: false, hit: 0.52, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.3, 0), k(0.42, -18, 'out'), k(0.52, 4, 'in'), k(0.62, 0), k(1.05, 0)], sy: [k(0, 1), k(0.42, 1.05), k(0.52, 0.92, 'in'), k(0.66, 1.03), k(1.05, 1)] },
      torso: { rot: [k(0, 0), k(0.18, 6), k(0.32, 6), k(0.42, -10, 'out'), k(0.52, 14, 'in'), k(0.75, -6), k(1.05, 0)] },
      head: { rot: [k(0, 0), k(0.18, 14), k(0.32, 12), k(0.42, -12), k(0.52, 6), k(0.75, -14), k(1.05, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, -75, 'out'), k(0.32, -78), k(0.42, -165, 'out'), k(0.52, -35, 'in'), k(0.8, -32), k(1.05, 0)], front: front(0.04, 0.98) },
      weapon: { aim: [k(0, 0), k(0.18, -8), k(0.32, -6), k(0.42, -110, 'out'), k(0.52, 118, 'in'), k(0.8, 118), k(1.05, 0)], slide: [k(0, 0), k(0.44, 0), k(0.52, 0.3), k(0.85, 0.3), k(1.05, 0)] },
      backArm: { rot: [k(0, 0), k(0.18, -42), k(0.36, -42), k(0.52, 30), k(0.75, 45), k(1.05, 0)] },
      backFore: { rot: [k(0, 0), k(0.18, -118), k(0.36, -115), k(0.52, -30), k(0.75, -90), k(1.05, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.52, -14), k(1.05, 0)] },
      backLeg: { rot: [k(0, 0), k(0.52, 10), k(1.05, 0)] }
    }
  },

  // Kiếm Khách Hướng Nội, đòn thường Kiếm Không Lời: ngồi thấp, kiếm giấu sau hông, rút một nhát ngang thật nhanh, đứng im
  // một nhịp không nói gì, rồi thu kiếm.
  kiem_khach_huong_noi_iai: {
    duration: 0.62, loop: false, alts: ['kiem_khach_huong_noi_lunge', 'kiem_khach_huong_noi_turncut'], hit: 0.24, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.16, -6), k(0.24, 22, 'in'), k(0.44, 22), k(0.62, 0)], y: [k(0, 0), k(0.16, 12, 'out'), k(0.24, 6), k(0.44, 6), k(0.62, 0)], sy: [k(0, 1), k(0.16, 0.93), k(0.24, 1.02), k(0.62, 1)] },
      torso: { rot: [k(0, 0), k(0.16, 18, 'out'), k(0.24, 20, 'in'), k(0.44, 18), k(0.62, 0)] },
      head: { rot: [k(0, 0), k(0.16, 10), k(0.24, 6), k(0.44, 8), k(0.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, 35, 'out'), k(0.24, -85, 'in'), k(0.32, -110), k(0.44, -108), k(0.62, 0)], front: front(0.04, 0.58) },
      weapon: { aim: [k(0, 0), k(0.16, -70, 'out'), k(0.24, 95, 'in'), k(0.32, 125), k(0.44, 124), k(0.62, 0)] },
      backArm: { rot: [k(0, 0), k(0.16, -20), k(0.24, 30), k(0.62, 0)] },
      backFore: { rot: [k(0, 0), k(0.16, -60), k(0.24, -20), k(0.62, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.16, -20), k(0.24, -30), k(0.44, -28), k(0.62, 0)] },
      backLeg: { rot: [k(0, 0), k(0.16, 20), k(0.24, 26), k(0.44, 24), k(0.62, 0)] }
    }
  },
  // Kiếm Khách Hướng Nội, tuyệt kỹ Rút Kiếm Rồi Về, chuỗi bốn nhịp: ngồi sụp tay đặt lên chuôi chỉ một
  // thoáng, rút kiếm lướt qua chém ngang (hit 0,36), giơ kiếm vẩy một nhát bổ xuống cho sạch lưỡi (nhịp 0,62), rồi quay lưng
  // tra kiếm ngang hông, cúi đầu lủi thủi đi về chỗ cũ, tới nơi mới quay mặt lại. Chém xong tôi về, đừng ai hỏi han.
  kiem_khach_huong_noi_flash: {
    duration: 1.5, loop: false, hit: 0.36, lag: LAG, chain: true, beats: [0.62],
    bones: {
      root: {
        x: [k(0, 0), k(0.2, -10, 'out'), k(0.3, -12), k(0.36, 56, 'in'), k(0.5, 60), k(0.56, 58), k(0.62, 66, 'in'), k(0.86, 64), k(0.94, 60), k(1.32, 4, 'inOut'), k(1.5, 0)],
        y: [k(0, 0), k(0.2, 16, 'out'), k(0.3, 18), k(0.36, 8, 'in'), k(0.5, 10), k(0.56, 4), k(0.62, 12, 'in'), k(0.86, 6), k(0.94, 0), k(1.02, -4), k(1.1, 0), k(1.18, -4), k(1.26, 0), k(1.5, 0)],
        sx: [k(0, 1), k(0.28, 0.94), k(0.34, 1.12), k(0.44, 1), k(0.84, 1), k(0.9, -1), k(1.36, -1), k(1.42, 1), k(1.5, 1)],
        sy: [k(0, 1), k(0.2, 0.9), k(0.3, 0.9), k(0.36, 1.02, 'in'), k(0.62, 0.94, 'in'), k(0.74, 1), k(1.5, 1)]
      },
      torso: { rot: [k(0, 0), k(0.2, 22, 'out'), k(0.3, 24), k(0.36, 26, 'in'), k(0.5, 20), k(0.56, 6), k(0.62, 24, 'in'), k(0.8, 18), k(0.94, 4), k(1.06, 8), k(1.36, 6), k(1.5, 0)] },
      head: { rot: [k(0, 0), k(0.2, 14), k(0.3, 16), k(0.36, 4), k(0.5, 6), k(0.62, 10), k(0.8, 8), k(0.94, 16), k(1.36, 14), k(1.5, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.2, 32, 'out'), k(0.3, 36), k(0.36, -90, 'in'), k(0.46, -122), k(0.54, -150, 'out'), k(0.62, -20, 'in'), k(0.8, -18), k(0.98, 30), k(1.36, 30), k(1.5, 0)],
        front: front(0.04, 0.9)
      },
      weapon: { aim: [k(0, 0), k(0.2, -75, 'out'), k(0.3, -80), k(0.36, 100, 'in'), k(0.46, 132), k(0.54, 10, 'out'), k(0.62, 118, 'in'), k(0.8, 120), k(0.98, -60), k(1.06, -84, 'in'), k(1.36, -84), k(1.5, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, -30), k(0.3, -32), k(0.36, 40), k(0.6, 36), k(0.66, 30), k(0.9, 0), k(0.98, -20), k(1.36, -20), k(1.5, 0)] },
      backFore: { rot: [k(0, 0), k(0.2, -70), k(0.3, -72), k(0.36, -15), k(0.9, -20), k(0.98, -40), k(1.36, -40), k(1.5, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -26), k(0.3, -28), k(0.36, -40), k(0.6, -36), k(0.86, -30), k(0.94, 0), k(1.02, -22), k(1.1, 10), k(1.18, -22), k(1.26, 10), k(1.34, 0), k(1.5, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 26), k(0.3, 28), k(0.36, 34), k(0.62, 30), k(0.86, 28), k(0.94, 0), k(1.02, 18), k(1.1, -20), k(1.18, 18), k(1.26, -20), k(1.34, 0), k(1.5, 0)] }
    }
  },

  // Lão Điên Núi Sau, đòn thường Ném Dép: co chân lên, cúi xuống rút dép, nhảy lò cò lấy đà vung tay ném qua vai.
  lao_dien_nui_sau_slipper: {
    duration: 0.72, loop: false, alts: ['lao_dien_nui_sau_sidearm', 'lao_dien_nui_sau_spinthrow'], hit: 0.44, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.18, 6), k(0.3, -16, 'out'), k(0.38, 0, 'in'), k(0.44, -6), k(0.56, 0), k(0.72, 0)], x: [k(0, 0), k(0.3, -6), k(0.44, 10, 'in'), k(0.72, 0)] },
      torso: { rot: [k(0, 0), k(0.18, 32, 'out'), k(0.32, -14, 'out'), k(0.44, 16, 'in'), k(0.72, 0)] },
      head: { rot: [k(0, 0), k(0.18, 18), k(0.32, -10), k(0.44, 8), k(0.72, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, -10), k(0.32, 70, 'out'), k(0.44, -115, 'in'), k(0.54, -100), k(0.72, 0)], front: front(0.04, 0.68) },
      weapon: { aim: [k(0, 0), k(0.18, 30), k(0.32, -60, 'out'), k(0.44, 40, 'in'), k(0.54, 30), k(0.72, 0)] },
      backArm: { rot: [k(0, 0), k(0.18, -25), k(0.32, -60), k(0.44, 30), k(0.72, 0)] },
      backFore: { rot: [k(0, 0), k(0.18, -40), k(0.32, -30), k(0.44, -10), k(0.72, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.12, -55, 'out'), k(0.3, -50), k(0.4, -10), k(0.44, -16), k(0.72, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 10), k(0.44, 12), k(0.72, 0)] }
    }
  },
  // Lão Điên Núi Sau, tuyệt kỹ Chửi Đổng Thần Công, chuỗi năm nhịp: dậm chân hai cái, chỉ tay chửi (đầu giật tới giật lui),
  // ngửa cổ phồng ngực gào (hit 0,56), bật lên chỉ thẳng lên trời chửi luôn GM (nhịp 0,86), co gối dậm đất, hai tay nện
  // xuống (nhịp 1,12), rồi chắp tay sau lưng ưỡn ngực hừ một tiếng.
  lao_dien_nui_sau_rant: {
    duration: 1.66, loop: false, hit: 0.56, chain: true, beats: [0.86, 1.12],
    lag: { head: 0.03, backFore: 0.04 },
    bones: {
      root: {
        y: [k(0, 0), k(0.06, -10), k(0.12, 2, 'in'), k(0.18, -10), k(0.24, 2, 'in'), k(0.48, 0), k(0.56, -12, 'out'), k(0.72, 0), k(0.8, -4), k(0.86, -22, 'out'), k(0.96, -16), k(1.06, -4), k(1.12, 8, 'in'), k(1.2, 4), k(1.3, 0), k(1.66, 0)],
        sx: [k(0, 1), k(0.48, 1), k(0.56, 1.08, 'out'), k(0.74, 1.04), k(0.86, 1), k(1.66, 1)],
        sy: [k(0, 1), k(0.12, 0.94), k(0.18, 1), k(0.24, 0.94), k(0.3, 1), k(0.48, 0.96), k(0.56, 1.08, 'out'), k(0.74, 1.04), k(0.86, 1.04), k(1.12, 0.88, 'in'), k(1.22, 1), k(1.32, 1.05), k(1.5, 1.04), k(1.66, 1)]
      },
      torso: {
        rot: [k(0, 0), k(0.28, 16), k(0.48, 18), k(0.56, -12, 'out'), k(0.74, -10), k(0.86, -14), k(1.0, -8), k(1.12, 22, 'in'), k(1.22, 16), k(1.32, -8), k(1.52, -6), k(1.66, 0)],
        sx: [k(0, 1), k(0.48, 1), k(0.56, 1.08), k(0.76, 1.05), k(0.9, 1), k(1.32, 1.06), k(1.52, 1.05), k(1.66, 1)]
      },
      head: { rot: [k(0, 0), k(0.28, 12), k(0.34, -6), k(0.4, 14), k(0.46, -6), k(0.5, 14), k(0.56, -20, 'out'), k(0.74, -16), k(0.86, -30, 'out'), k(0.92, -24), k(0.98, -30), k(1.12, 16, 'in'), k(1.22, 10), k(1.32, -10), k(1.4, -4), k(1.48, -10), k(1.66, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.28, -95, 'out'), k(0.34, -80), k(0.4, -100), k(0.46, -80), k(0.5, -100), k(0.56, -150, 'out'), k(0.74, -145), k(0.86, -170, 'out'), k(0.92, -160), k(0.98, -172), k(1.12, -30, 'in'), k(1.22, -25), k(1.32, 25, 'out'), k(1.52, 25), k(1.66, 0)],
        front: front(0.04, 1.28)
      },
      weapon: { aim: [k(0, 0), k(0.28, -65), k(0.5, -65), k(0.56, -95), k(0.74, -90), k(0.86, -115), k(0.98, -112), k(1.12, 40), k(1.22, 40), k(1.32, -10), k(1.52, -10), k(1.66, 0)] },
      backArm: { rot: [k(0, 0), k(0.28, 28), k(0.48, 28), k(0.56, 140, 'out'), k(0.74, 135), k(0.86, 60), k(1.0, 50), k(1.12, -30, 'in'), k(1.22, -25), k(1.32, 38, 'out'), k(1.52, 38), k(1.66, 0)] },
      backFore: { bend: [k(0, 0), k(0.28, -100), k(0.48, -100), k(0.56, -20, 'out'), k(1.0, -20), k(1.12, -15), k(1.22, -20), k(1.32, -105, 'out'), k(1.52, -105), k(1.66, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.04, -40, 'out'), k(0.12, 0, 'in'), k(0.16, -40, 'out'), k(0.24, 0, 'in'), k(0.56, -12), k(0.86, 0), k(0.98, -36, 'out'), k(1.12, 0, 'in'), k(1.66, 0)] },
      backLeg: { rot: [k(0, 0), k(0.56, 10), k(0.86, 0), k(1.12, 6), k(1.66, 0)] }
    }
  },

  // Bang Chủ Ăn Xin, tuyệt kỹ Hóa Duyên Đại Pháp, chuỗi năm nhịp: chìa tay xin (nghiêng đầu năn nỉ), giơ gậy lên đầu múa hai
  // vòng, nện xuống trước mặt (hit 0,62), khều gậy hất ngược lên như móc lại cái bát (nhịp 0,86), chống gậy cái cộp (nhịp
  // 1,06), rồi cúi gập người chìa cả cây gậy ra trước như chìa bát, ngước mắt nhún nhún xin thêm. Xin chút máu, không hẹn
  // ngày trả.
  bang_chu_an_xin_beg: {
    duration: 1.76, loop: false, hit: 0.62, lag: LAG, chain: true, beats: [0.86, 1.06],
    grip2: [k(0, 0), k(0.52, 0), k(0.58, 1), k(1.0, 1), k(1.08, 0), k(1.76, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.54, 0), k(0.62, 10, 'in'), k(0.86, 18, 'in'), k(1.06, 12), k(1.4, 6), k(1.76, 0)],
        y: [k(0, 0), k(0.18, 4), k(0.4, -14, 'out'), k(0.54, -22), k(0.62, 4, 'in'), k(0.74, 0), k(0.86, -10, 'out'), k(0.96, -4), k(1.06, 4, 'in'), k(1.16, 0), k(1.3, -3), k(1.4, 0), k(1.5, -3), k(1.6, 0), k(1.76, 0)],
        sy: [k(0, 1), k(0.18, 0.95), k(0.54, 1.05), k(0.62, 0.86, 'in'), k(0.76, 1.02), k(0.86, 1.04), k(1.06, 0.92, 'in'), k(1.16, 1), k(1.76, 1)]
      },
      torso: { rot: [k(0, 0), k(0.18, 14), k(0.4, -8), k(0.54, -14, 'out'), k(0.62, 22, 'in'), k(0.76, 16), k(0.86, -10, 'out'), k(0.96, -6), k(1.06, 10, 'in'), k(1.18, 30, 'out'), k(1.6, 28), k(1.76, 0)] },
      head: { rot: [k(0, 0), k(0.08, -14), k(0.14, -6), k(0.2, -14), k(0.4, -10), k(0.62, 12), k(0.86, -10), k(1.06, 8), k(1.18, -20), k(1.3, -12), k(1.4, -20), k(1.5, -12), k(1.6, -18), k(1.76, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.18, 15), k(0.36, -168, 'out'), k(0.54, -170), k(0.62, -28, 'in'), k(0.76, -26), k(0.86, -130, 'in'), k(0.96, -120), k(1.06, -40, 'in'), k(1.18, -30, 'out'), k(1.6, -30), k(1.76, 0)],
        front: front(0.26, 1.7)
      },
      weapon: {
        aim: [k(0, 0), k(0.18, 20), k(0.36, -110, 'out'), k(0.54, -112), k(0.62, 115, 'in'), k(0.76, 114), k(0.86, 30, 'in'), k(0.96, 20), k(1.06, 0, 'in'), k(1.18, 45, 'out'), k(1.6, 45), k(1.76, 0)],
        spin: [k(0, 0), k(0.3, 0), k(0.52, 720, 'linear'), k(1.76, 720)],
        slide: [k(0, 0), k(0.3, 0.5), k(0.8, 0.5), k(0.92, 0.2), k(1.06, 0.2), k(1.18, 0.35), k(1.6, 0.35), k(1.76, 0)]
      },
      backArm: {
        rot: [k(0, 0), k(0.08, -80, 'out'), k(0.26, -82), k(0.36, -40), k(0.62, 30), k(0.86, -20), k(1.06, 10), k(1.18, -30), k(1.6, -30), k(1.76, 0)],
        front: [k(0, 0), k(0.06, 1, 'step'), k(0.32, 0, 'step')]
      },
      backFore: { rot: [k(0, 0), k(0.08, -35), k(0.26, -38), k(0.36, -30), k(0.62, -10), k(1.06, -10), k(1.18, -30), k(1.6, -30), k(1.76, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.18, -6), k(0.54, -26), k(0.62, -12), k(0.86, -24), k(1.06, -10), k(1.18, -18), k(1.6, -16), k(1.76, 0)] },
      backLeg: { rot: [k(0, 0), k(0.18, 6), k(0.54, 22), k(0.62, 12), k(0.86, 18), k(1.06, 8), k(1.18, 16), k(1.6, 14), k(1.76, 0)] }
    }
  },

  // Ni Cô Nga Mi, đòn thường Kiếm Khí Từ Bi: tay trái chắp trước ngực, tay kiếm vẽ một vòng nhỏ trước mặt rồi chỉ về đồng
  // đội, cúi đầu niệm.
  ni_co_nga_mi_sutra: {
    duration: 0.68, loop: false, alts: ['ni_co_nga_mi_circle', 'ni_co_nga_mi_twirl'], hit: 0.34, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.16, -6), k(0.34, -2), k(0.68, 0)] },
      torso: { rot: [k(0, 0), k(0.16, -6), k(0.34, 8, 'in'), k(0.68, 0)] },
      head: { rot: [k(0, 0), k(0.16, -8), k(0.34, 14), k(0.5, 12), k(0.68, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -60, 'out'), k(0.2, -110), k(0.28, -70), k(0.34, -95, 'in'), k(0.5, -92), k(0.68, 0)], front: front(0.04, 0.64) },
      weapon: { aim: [k(0, 0), k(0.1, -30), k(0.2, -50), k(0.28, 10), k(0.34, 20, 'in'), k(0.5, 18), k(0.68, 0)] },
      backArm: { rot: [k(0, 0), k(0.12, -45, 'out'), k(0.56, -45), k(0.68, 0)], front: front(0.06, 0.6) },
      backFore: { rot: [k(0, 0), k(0.12, -120, 'out'), k(0.56, -118), k(0.68, 0)] }
    }
  },
  // Ni Cô Nga Mi, tuyệt kỹ Từ Bi Kiếm, chuỗi bốn nhịp: chắp tay niệm, giơ kiếm thẳng lên trời bật nhảy bổ dọc (hit 0,5), vòng
  // kiếm ra sau chém ngang thêm một nhát (nhịp 0,74), lùi về hạ mũi kiếm xuống đất, rồi cúi gập người niệm Phật cho đỡ áy
  // náy (tay kia chắp suốt chuỗi).
  ni_co_nga_mi_mercy: {
    duration: 1.6, loop: false, hit: 0.5, lag: LAG, chain: true, beats: [0.74],
    bones: {
      root: {
        y: [k(0, 0), k(0.3, 0), k(0.42, -18, 'out'), k(0.5, 2, 'in'), k(0.6, 0), k(0.74, 4), k(0.84, 0), k(1.6, 0)],
        x: [k(0, 0), k(0.42, -4), k(0.5, 14, 'in'), k(0.62, 12), k(0.74, 26, 'in'), k(0.86, 24), k(1.02, 4), k(1.6, 0)]
      },
      torso: { rot: [k(0, 0), k(0.18, 6), k(0.42, -12, 'out'), k(0.5, 16, 'in'), k(0.62, 12), k(0.66, -4), k(0.74, 14, 'in'), k(0.86, 10), k(1.0, 4), k(1.12, 26, 'out'), k(1.4, 24), k(1.6, 0)] },
      head: { rot: [k(0, 0), k(0.18, 16), k(0.3, 14), k(0.42, -12), k(0.5, 6), k(0.66, 0), k(0.74, 6), k(0.9, 4), k(1.12, 22), k(1.4, 20), k(1.6, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.18, -40, 'out'), k(0.3, -42), k(0.42, -168, 'out'), k(0.5, -32, 'in'), k(0.6, -30), k(0.66, 20, 'out'), k(0.74, -88, 'in'), k(0.84, -118), k(1.0, 10), k(1.4, 12), k(1.6, 0)],
        front: front(0.04, 1.5)
      },
      weapon: { aim: [k(0, 0), k(0.18, -20), k(0.3, -22), k(0.42, -112, 'out'), k(0.5, 108, 'in'), k(0.6, 106), k(0.66, -80, 'out'), k(0.74, 100, 'in'), k(0.84, 130), k(1.0, 150), k(1.4, 150), k(1.6, 0)] },
      backArm: { rot: [k(0, 0), k(0.14, -45, 'out'), k(1.48, -45), k(1.6, 0)], front: front(0.06, 1.55) },
      backFore: { rot: [k(0, 0), k(0.14, -120, 'out'), k(1.48, -118), k(1.6, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.5, -18), k(0.74, -24), k(0.86, -20), k(1.02, -4), k(1.6, 0)] },
      backLeg: { rot: [k(0, 0), k(0.5, 14), k(0.74, 18), k(1.02, 4), k(1.6, 0)] }
    }
  },

  // Công Tử Si Tình, đòn thường Thơ Tình Gửi Nhầm: tay không cầm vũ khí đưa lên môi, nghiêng đầu, rồi phẩy ra gửi nụ hôn gió.
  cong_tu_si_tinh_blowkiss: {
    duration: 0.64, loop: false, hit: 0.32,
    lag: { head: 0.05, backFore: 0.03 },
    bones: {
      root: { y: [k(0, 0), k(0.14, -4), k(0.32, -10, 'out'), k(0.46, 0), k(0.64, 0)] },
      torso: { rot: [k(0, 0), k(0.14, -6), k(0.32, 8, 'in'), k(0.64, 0)] },
      head: { rot: [k(0, 0), k(0.14, -16), k(0.24, -18), k(0.32, 6), k(0.64, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, 24), k(0.5, 24), k(0.64, 0)] },
      frontFore: { rot: [k(0, 0), k(0.14, -70), k(0.5, -70), k(0.64, 0)] },
      backArm: { rot: [k(0, 0), k(0.14, -55, 'out'), k(0.24, -58), k(0.32, -115, 'in'), k(0.46, -110), k(0.64, 0)], front: front(0.04, 0.6) },
      backFore: { rot: [k(0, 0), k(0.14, -135, 'out'), k(0.24, -138), k(0.32, -10, 'in'), k(0.46, -12), k(0.64, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.14, 12), k(0.32, -10), k(0.64, 0)] }
    }
  },
  // Công Tử Si Tình, tuyệt kỹ Chờ Em Mười Năm: quỳ một gối, tay ôm ngực, ngước nhìn mơ màng đung đưa, chìa tay trao hết máu
  // cho người ấy, rồi gục xuống ôm ngực (tự mất máu).
  cong_tu_si_tinh_kneel: {
    duration: 1.3, loop: false, hit: 0.72,
    lag: { head: 0.06, backFore: 0.04 },
    bones: {
      root: { y: [k(0, 0), k(0.18, 40, 'out'), k(1.1, 40), k(1.3, 0)], x: [k(0, 0), k(0.18, 6), k(1.1, 6), k(1.3, 0)] },
      torso: { rot: [k(0, 0), k(0.18, -4), k(0.36, -10), k(0.52, -2), k(0.72, 4, 'in'), k(0.86, 22, 'out'), k(1.1, 20), k(1.3, 0)] },
      head: { rot: [k(0, 0), k(0.2, -14), k(0.36, -20), k(0.52, -10), k(0.72, 0), k(0.86, 20, 'out'), k(1.1, 18), k(1.3, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, 30), k(1.1, 30), k(1.3, 0)] },
      frontFore: { rot: [k(0, 0), k(0.18, -40), k(1.1, -40), k(1.3, 0)] },
      backArm: { rot: [k(0, 0), k(0.18, -40, 'out'), k(0.6, -42), k(0.72, -112, 'in'), k(0.8, -108), k(0.88, -40, 'out'), k(1.1, -40), k(1.3, 0)], front: front(0.04, 1.2) },
      backFore: { rot: [k(0, 0), k(0.18, -128, 'out'), k(0.6, -126), k(0.72, -10, 'in'), k(0.8, -12), k(0.88, -128, 'out'), k(1.1, -126), k(1.3, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.18, -62, 'out'), k(1.1, -62), k(1.3, 0)] },
      backLeg: { rot: [k(0, 0), k(0.18, 78, 'out'), k(1.1, 78), k(1.3, 0)] }
    }
  },

  // Tiểu Lưu Manh, đòn thường Móc Túi: khom người lén lút, chọc dao hai nhịp thật nhanh, tay kia giật đồ, nhảy lùi.
  tieu_luu_manh_pickpocket: {
    duration: 0.58, loop: false, hit: 0.24, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.1, 6), k(0.15, 14, 'in'), k(0.19, 8), k(0.24, 20, 'in'), k(0.36, 14), k(0.44, -8, 'out'), k(0.58, 0)], y: [k(0, 0), k(0.1, 12), k(0.36, 12), k(0.42, -8, 'out'), k(0.5, 0), k(0.58, 0)] },
      torso: { rot: [k(0, 0), k(0.1, 24), k(0.36, 22), k(0.44, -6), k(0.58, 0)] },
      head: { rot: [k(0, 0), k(0.1, -8), k(0.36, -6), k(0.44, 6), k(0.58, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, 18), k(0.15, -28, 'in'), k(0.19, 10), k(0.24, -34, 'in'), k(0.36, -20), k(0.58, 0)], front: front(0.04, 0.54) },
      weapon: { aim: [k(0, 0), k(0.1, 80), k(0.15, 90), k(0.19, 82), k(0.24, 90), k(0.36, 85), k(0.58, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, -20), k(0.28, -75, 'out'), k(0.36, 30, 'in'), k(0.58, 0)], front: front(0.22, 0.4) },
      backFore: { rot: [k(0, 0), k(0.2, -40), k(0.28, -10), k(0.36, -60), k(0.58, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.1, -24), k(0.36, -24), k(0.58, 0)] },
      backLeg: { rot: [k(0, 0), k(0.1, 24), k(0.36, 24), k(0.58, 0)] }
    }
  },
  // Tiểu Lưu Manh, tuyệt kỹ Cướp Rồi Chạy: nhe răng khom người, lao tới chém một nhát, xoay người chém ngược một nhát, đứng
  // ngửa người ngoáy mũi trêu rồi chạy.
  tieu_luu_manh_snatch: {
    duration: 1.05, loop: false, hit: 0.52, lag: LAG, chain: true, beats: [0.32],
    bones: {
      root: {
        x: [k(0, 0), k(0.2, -8), k(0.32, 30, 'in'), k(0.52, 40, 'in'), k(0.8, 34), k(1.05, 0)],
        y: [k(0, 0), k(0.2, 10), k(0.32, -10), k(0.42, -16), k(0.52, 0, 'in'), k(1.05, 0)],
        sx: [k(0, 1), k(0.36, 1), k(0.42, -1, 'linear'), k(0.48, 1, 'linear'), k(1.05, 1)]
      },
      torso: { rot: [k(0, 0), k(0.2, 20), k(0.32, 16, 'in'), k(0.52, 18, 'in'), k(0.66, -14, 'out'), k(0.88, -12), k(1.05, 0)] },
      head: { rot: [k(0, 0), k(0.2, -8), k(0.32, 6), k(0.52, 6), k(0.66, -16), k(0.72, -10), k(0.78, -16), k(1.05, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, -140, 'out'), k(0.32, -20, 'in'), k(0.42, 16), k(0.52, -92, 'in'), k(0.6, -128, 'out'), k(0.72, 20), k(0.9, 20), k(1.05, 0)], front: front(0.04, 1.0) },
      weapon: { aim: [k(0, 0), k(0.2, -95, 'out'), k(0.32, 112, 'in'), k(0.42, 118), k(0.52, 44, 'in'), k(0.6, -30, 'out'), k(0.72, 30), k(1.05, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, 20), k(0.52, -20), k(0.62, -125, 'out'), k(0.9, -122), k(1.05, 0)], front: front(0.58, 0.95) },
      backFore: { rot: [k(0, 0), k(0.2, -30), k(0.52, -20), k(0.62, -150, 'out'), k(0.7, -135), k(0.76, -150), k(0.82, -135), k(0.9, -150), k(1.05, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.32, -28), k(0.52, -20), k(0.66, 10), k(1.05, 0)] },
      backLeg: { rot: [k(0, 0), k(0.32, 24), k(0.52, 18), k(0.66, -8), k(1.05, 0)] }
    }
  },

  // Hòa Thượng Thiếu Lâm, tuyệt kỹ La Hán Trận: hạ trung bình tấn, thu hai quyền về hông, đẩy song chưởng ra trước, dậm
  // tấn rung đất.
  hoa_thuong_thieu_lam_bell: {
    duration: 1.2, loop: false, hit: 0.62,
    lag: { head: 0.05, frontFore: 0.03, backFore: 0.03 },
    bones: {
      root: {
        y: [k(0, 0), k(0.25, 30, 'out'), k(0.5, 32), k(0.62, 26, 'in'), k(0.74, 38, 'in'), k(0.84, 30), k(1.0, 30), k(1.2, 0)],
        x: [k(0, 0), k(0.5, -4), k(0.62, 12, 'in'), k(1.0, 10), k(1.2, 0)],
        sx: [k(0, 1), k(0.25, 1.06), k(0.74, 1.1), k(0.9, 1.04), k(1.2, 1)]
      },
      torso: { rot: [k(0, 0), k(0.25, 4), k(0.5, -6), k(0.62, 10, 'in'), k(1.0, 6), k(1.2, 0)] },
      head: { rot: [k(0, 0), k(0.25, 8), k(0.5, -8), k(0.62, 4), k(1.2, 0)] },
      frontArm: { rot: [k(0, 0), k(0.25, -60, 'out'), k(0.5, 35, 'out'), k(0.62, -92, 'in'), k(1.0, -88), k(1.2, 0)], front: front(0.04, 1.15) },
      frontFore: { rot: [k(0, 0), k(0.25, -80), k(0.5, -110), k(0.62, -8, 'in'), k(1.0, -10), k(1.2, 0)] },
      backArm: { rot: [k(0, 0), k(0.25, -60, 'out'), k(0.5, 35, 'out'), k(0.62, -84, 'in'), k(1.0, -80), k(1.2, 0)], front: front(0.55, 1.15) },
      backFore: { rot: [k(0, 0), k(0.25, -80), k(0.5, -110), k(0.62, -10, 'in'), k(1.0, -12), k(1.2, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.25, -42, 'out'), k(1.0, -42), k(1.2, 0)] },
      backLeg: { rot: [k(0, 0), k(0.25, 42, 'out'), k(1.0, 42), k(1.2, 0)] }
    }
  },

  // Đạo Sĩ Võ Đang, đòn thường Phất Trần: chuyển trọng tâm, tay cầm phất trần vẽ một vòng tròn chậm trước người, phất mạnh
  // về phía địch, phất trần quay thêm nửa vòng trong tay.
  dao_si_vo_dang_whisk: {
    duration: 0.8, loop: false, hit: 0.42,
    lag: { head: 0.06, backFore: 0.06 },
    bones: {
      root: { x: [k(0, 0), k(0.2, -8), k(0.42, 10, 'in'), k(0.8, 0)], y: [k(0, 0), k(0.2, 6), k(0.42, 2), k(0.8, 0)] },
      torso: { rot: [k(0, 0), k(0.2, -8), k(0.42, 10, 'in'), k(0.8, 0)] },
      head: { rot: [k(0, 0), k(0.2, -6), k(0.42, 6), k(0.8, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -60), k(0.26, -135), k(0.42, -70, 'in'), k(0.56, -62), k(0.8, 0)], front: front(0.04, 0.76) },
      weapon: {
        aim: [k(0, 0), k(0.12, -30), k(0.26, -60), k(0.42, 40, 'in'), k(0.56, 34), k(0.8, 0)],
        spin: [k(0, 0), k(0.34, 0), k(0.5, 180, 'out'), k(0.8, 360)]
      },
      backArm: { rot: [k(0, 0), k(0.12, -40), k(0.26, 10), k(0.42, 30), k(0.8, 0)] },
      backFore: { rot: [k(0, 0), k(0.12, -60), k(0.26, -40), k(0.42, -20), k(0.8, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, 8), k(0.42, -14), k(0.8, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, -6), k(0.42, 12), k(0.8, 0)] }
    }
  },
  // Đạo Sĩ Võ Đang, tuyệt kỹ Thái Cực: hạ thấp người, hai tay vẽ một vòng tròn lớn thật chậm (tay này lên thì tay kia xuống),
  // dồn trọng tâm ra trước đẩy hai tay ôm vòng, rồi thu về.
  dao_si_vo_dang_taichi: {
    duration: 1.35, loop: false, hit: 0.74,
    lag: { head: 0.08, frontFore: 0.06, backFore: 0.06 },
    bones: {
      root: { x: [k(0, 0), k(0.35, -12), k(0.74, 12), k(1.05, 10), k(1.35, 0)], y: [k(0, 0), k(0.2, 14), k(1.05, 14), k(1.35, 0)] },
      torso: { rot: [k(0, 0), k(0.35, -8), k(0.74, 8), k(1.05, 6), k(1.35, 0)] },
      head: { rot: [k(0, 0), k(0.2, -10), k(0.45, -4), k(0.74, 6), k(1.35, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, -70), k(0.45, -150), k(0.6, -120), k(0.74, -70), k(1.05, -66), k(1.35, 0)], front: front(0.04, 1.3) },
      weapon: { aim: [k(0, 0), k(0.2, -20), k(0.45, -60), k(0.74, 20), k(1.05, 18), k(1.35, 0)], spin: [k(0, 0), k(0.74, 0), k(1.05, 360, 'inOut'), k(1.35, 360)] },
      backArm: { rot: [k(0, 0), k(0.2, 30), k(0.45, 0), k(0.6, -50), k(0.74, -95), k(1.05, -90), k(1.35, 0)], front: front(0.5, 1.3) },
      backFore: { rot: [k(0, 0), k(0.2, -40), k(0.45, -60), k(0.74, -20), k(1.05, -22), k(1.35, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -22), k(1.05, -24), k(1.35, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 22), k(1.05, 24), k(1.35, 0)] }
    }
  },

  // Nữ Hiệp Lải Nhải, đòn thường Nói Một Câu Thôi: chống nạnh, ngoáy ngón tay, đầu gật gù theo câu nói, rồi chỉ thẳng mặt.
  nu_hiep_lai_nhai_nag: {
    duration: 0.72, loop: false, hit: 0.4,
    lag: { head: 0.03, backFore: 0.03 },
    bones: {
      root: { x: [k(0, 0), k(0.4, 8, 'in'), k(0.72, 0)], y: [k(0, 0), k(0.1, -4), k(0.18, 0), k(0.26, -4), k(0.34, 0), k(0.72, 0)] },
      torso: { rot: [k(0, 0), k(0.1, -6), k(0.34, -4), k(0.4, 10, 'in'), k(0.72, 0)] },
      head: { rot: [k(0, 0), k(0.08, 8), k(0.14, -6), k(0.2, 8), k(0.26, -6), k(0.32, 8), k(0.4, -4), k(0.72, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, 28), k(0.6, 28), k(0.72, 0)] },
      frontFore: { rot: [k(0, 0), k(0.1, -95), k(0.6, -95), k(0.72, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, -100, 'out'), k(0.34, -96), k(0.4, -118, 'in'), k(0.58, -115), k(0.72, 0)], front: front(0.04, 0.66) },
      backFore: { rot: [k(0, 0), k(0.1, -60), k(0.16, -25), k(0.22, -60), k(0.28, -25), k(0.34, -60), k(0.4, -8, 'in'), k(0.58, -10), k(0.72, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.4, -10), k(0.72, 0)] }
    }
  },
  // Nữ Hiệp Lải Nhải, tuyệt kỹ Nói Không Ngừng: bước tới từng bước, hai tay thay nhau vung kể lể, đầu gật liên hồi, rồi dang
  // rộng hai tay nhảy lên nhấn ý chính (vẫn chưa tới).
  nu_hiep_lai_nhai_rant: {
    duration: 1.25, loop: false, hit: 0.68,
    lag: { head: 0.03, frontFore: 0.03, backFore: 0.03 },
    bones: {
      root: {
        x: [k(0, 0), k(0.15, 6), k(0.3, 12), k(0.45, 18), k(0.6, 24), k(0.68, 26), k(1.0, 24), k(1.25, 0)],
        y: [k(0, 0), k(0.08, -6), k(0.15, 0), k(0.23, -6), k(0.3, 0), k(0.38, -6), k(0.45, 0), k(0.53, -6), k(0.6, 0), k(0.68, -18, 'out'), k(0.82, 0, 'in'), k(1.25, 0)]
      },
      torso: { rot: [k(0, 0), k(0.15, 8), k(0.3, -4), k(0.45, 8), k(0.6, -4), k(0.68, -10), k(1.0, -6), k(1.25, 0)] },
      head: { rot: [k(0, 0), k(0.06, 10), k(0.12, -6), k(0.18, 10), k(0.24, -6), k(0.3, 10), k(0.36, -6), k(0.42, 10), k(0.48, -6), k(0.54, 10), k(0.6, -6), k(0.68, -16), k(1.0, -12), k(1.25, 0)] },
      frontArm: { rot: [k(0, 0), k(0.15, -110), k(0.3, -50), k(0.45, -110), k(0.6, -50), k(0.68, -150, 'out'), k(1.0, -145), k(1.25, 0)], front: front(0.04, 1.2) },
      frontFore: { rot: [k(0, 0), k(0.15, -20), k(0.3, -70), k(0.45, -20), k(0.6, -70), k(0.68, -10), k(1.25, 0)] },
      backArm: { rot: [k(0, 0), k(0.15, -50), k(0.3, -110), k(0.45, -50), k(0.6, -110), k(0.68, 140, 'out'), k(1.0, 135), k(1.25, 0)], front: front(0.04, 0.64) },
      backFore: { rot: [k(0, 0), k(0.15, -70), k(0.3, -20), k(0.45, -70), k(0.6, -20), k(0.68, -10), k(1.25, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.08, -20), k(0.15, 0), k(0.38, -20), k(0.45, 0), k(0.68, -24), k(0.82, 0), k(1.25, 0)] },
      backLeg: { rot: [k(0, 0), k(0.23, -16), k(0.3, 0), k(0.53, -16), k(0.6, 0), k(0.68, 20), k(0.82, 0), k(1.25, 0)] }
    }
  },

  // Tiêu Sư Mất Hàng, tuyệt kỹ Tìm Hàng: lấy tay che mắt nhìn trái nhìn phải tìm hàng, khựng lại khi thấy kẻ khả nghi, nhảy
  // vọt lên giơ đao quá đầu, bổ xuống lúc tiếp đất.
  tieu_su_mat_hang_search: {
    duration: 1.3, loop: false, hit: 0.84, lag: LAG,
    bones: {
      root: {
        x: [k(0, 0), k(0.15, -6), k(0.3, 6), k(0.45, -6), k(0.6, -4), k(0.84, 24, 'in'), k(1.05, 20), k(1.3, 0)],
        y: [k(0, 0), k(0.55, 0), k(0.62, 10, 'out'), k(0.74, -70, 'out'), k(0.84, 4, 'in'), k(0.94, 0), k(1.3, 0)],
        sy: [k(0, 1), k(0.55, 1), k(0.62, 0.88), k(0.74, 1.08), k(0.84, 0.86, 'in'), k(0.96, 1.02), k(1.3, 1)]
      },
      torso: { rot: [k(0, 0), k(0.15, 8), k(0.3, -6), k(0.45, 8), k(0.55, 0), k(0.62, 14), k(0.74, -16, 'out'), k(0.84, 22, 'in'), k(1.05, 16), k(1.3, 0)] },
      head: { rot: [k(0, 0), k(0.15, -10), k(0.3, 12), k(0.45, -10), k(0.55, 4), k(0.6, -6), k(0.74, -10), k(0.84, 12), k(1.3, 0)] },
      frontArm: { rot: [k(0, 0), k(0.15, 20), k(0.55, 20), k(0.62, 30), k(0.74, -170, 'out'), k(0.84, -26, 'in'), k(1.05, -24), k(1.3, 0)], front: front(0.6, 1.25) },
      weapon: { aim: [k(0, 0), k(0.15, 30), k(0.55, 30), k(0.62, 40), k(0.74, -118, 'out'), k(0.84, 115, 'in'), k(1.05, 114), k(1.3, 0)], slide: [k(0, 0), k(0.62, 0), k(0.74, 0.4), k(1.1, 0.4), k(1.3, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, -120, 'out'), k(0.55, -118), k(0.62, -40), k(0.74, -150), k(0.84, 30), k(1.3, 0)], front: front(0.06, 0.58) },
      backFore: { rot: [k(0, 0), k(0.1, -125, 'out'), k(0.55, -122), k(0.62, -30), k(0.84, -10), k(1.3, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.55, 0), k(0.62, -20), k(0.74, -32), k(0.84, -14), k(1.3, 0)] },
      backLeg: { rot: [k(0, 0), k(0.55, 0), k(0.62, 20), k(0.74, 28), k(0.84, 14), k(1.3, 0)] }
    }
  },

  // Tiểu Nhị Rót Rượu, tuyệt kỹ Rót Rượu: giơ bình rượu lên thật cao, ngả người ra sau, nghiêng bình rót một dòng dài xuống
  // chén tay kia đỡ dưới thấp, rót xong hất bình làm dáng.
  tieu_nhi_rot_ruou_pour: {
    duration: 1.3, loop: false, hit: 0.74,
    lag: { head: 0.06, backFore: 0.04 },
    bones: {
      root: { y: [k(0, 0), k(0.25, -8), k(0.5, -2), k(0.74, -2), k(0.9, -12, 'out'), k(1.05, 0), k(1.3, 0)], x: [k(0, 0), k(0.25, -6), k(0.9, 4), k(1.3, 0)] },
      torso: { rot: [k(0, 0), k(0.25, -12), k(0.74, -10), k(0.9, 6), k(1.3, 0)] },
      head: { rot: [k(0, 0), k(0.25, -14), k(0.45, 10), k(0.74, 14), k(0.9, -6), k(1.3, 0)] },
      frontArm: { rot: [k(0, 0), k(0.25, -160, 'out'), k(0.45, -150), k(0.74, -140), k(0.9, -120), k(1.3, 0)], front: front(0.04, 1.25) },
      weapon: { aim: [k(0, 0), k(0.25, -30), k(0.45, 40, 'inOut'), k(0.74, 60), k(0.9, -20, 'out'), k(1.3, 0)], spin: [k(0, 0), k(0.86, 0), k(1.05, 360, 'out'), k(1.3, 360)] },
      backArm: { rot: [k(0, 0), k(0.25, -50, 'out'), k(0.86, -52), k(1.0, 20), k(1.3, 0)], front: front(0.1, 0.9) },
      backFore: { rot: [k(0, 0), k(0.25, -45, 'out'), k(0.86, -42), k(1.0, -30), k(1.3, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.25, -10), k(0.74, -8), k(0.9, -20), k(1.3, 0)] },
      backLeg: { rot: [k(0, 0), k(0.25, 8), k(0.9, 14), k(1.3, 0)] }
    }
  },

  // Thích Khách Phông Bạt, đòn thường Đâm Có Góc Quay: tay kia chống nạnh, xoay dao một vòng trong tay khoe, nghiêng đầu
  // làm ngầu rồi lao tới đâm.
  thich_khach_phong_bat_flourish: {
    duration: 0.68, loop: false, hit: 0.42, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.3, -6), k(0.42, 18, 'in'), k(0.68, 0)] },
      torso: { rot: [k(0, 0), k(0.14, -8), k(0.3, -6), k(0.42, 12, 'in'), k(0.68, 0)] },
      head: { rot: [k(0, 0), k(0.14, -12), k(0.3, -14), k(0.42, 4), k(0.68, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -70, 'out'), k(0.3, -75), k(0.42, -28, 'in'), k(0.52, -24), k(0.68, 0)], front: front(0.04, 0.64) },
      weapon: {
        aim: [k(0, 0), k(0.12, -10), k(0.3, -12), k(0.42, 88, 'in'), k(0.52, 88), k(0.68, 0)],
        spin: [k(0, 0), k(0.08, 0), k(0.3, 360, 'linear'), k(0.68, 360)]
      },
      backArm: { rot: [k(0, 0), k(0.1, 26), k(0.6, 26), k(0.68, 0)] },
      backFore: { rot: [k(0, 0), k(0.1, -95), k(0.6, -95), k(0.68, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.14, 10), k(0.42, -22), k(0.68, 0)] },
      backLeg: { rot: [k(0, 0), k(0.42, 18), k(0.68, 0)] }
    }
  },
  // Thích Khách Phông Bạt, tuyệt kỹ Khoe Rồi Đâm: ba dáng chụp ảnh (giơ dao hất cằm, dao kề cằm nháy mắt, ngồi thụp ngoảnh
  // lại), rồi lướt tới đâm một nhát, giữ dáng kết.
  thich_khach_phong_bat_pose: {
    duration: 1.4, loop: false, hit: 0.96, lag: LAG,
    bones: {
      root: {
        x: [k(0, 0), k(0.78, -6), k(0.96, 52, 'in'), k(1.15, 56), k(1.4, 0)],
        y: [k(0, 0), k(0.12, -8, 'out'), k(0.3, 0), k(0.5, 16, 'out'), k(0.78, 16), k(0.96, 4), k(1.4, 0)],
        sx: [k(0, 1), k(0.12, 1.05), k(0.3, 1), k(0.86, 0.92), k(0.96, 1.14), k(1.1, 1), k(1.4, 1)]
      },
      torso: { rot: [k(0, 0), k(0.12, -10, 'out'), k(0.3, 10, 'out'), k(0.5, 24, 'out'), k(0.78, 24), k(0.96, 18, 'in'), k(1.15, 16), k(1.4, 0)] },
      head: { rot: [k(0, 0), k(0.12, -18, 'out'), k(0.3, 14, 'out'), k(0.36, 18), k(0.42, 12), k(0.5, -14, 'out'), k(0.78, -12), k(0.96, 4), k(1.4, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -150, 'out'), k(0.3, -60, 'out'), k(0.5, 25, 'out'), k(0.78, 28), k(0.96, -30, 'in'), k(1.15, -28), k(1.4, 0)], front: front(0.04, 1.35) },
      weapon: { aim: [k(0, 0), k(0.12, -20, 'out'), k(0.3, -12, 'out'), k(0.5, -80, 'out'), k(0.78, -82), k(0.96, 90, 'in'), k(1.15, 90), k(1.4, 0)], spin: [k(0, 0), k(0.3, 0), k(0.46, 360, 'linear'), k(1.4, 360)] },
      backArm: { rot: [k(0, 0), k(0.12, 26), k(0.24, 26), k(0.3, -140, 'out'), k(0.44, -138), k(0.5, -30), k(0.78, -30), k(0.96, 30), k(1.4, 0)] },
      backFore: { rot: [k(0, 0), k(0.12, -95), k(0.24, -95), k(0.3, -140, 'out'), k(0.44, -135), k(0.5, -40), k(0.96, -15), k(1.4, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.12, -14), k(0.3, 16), k(0.5, -32), k(0.78, -32), k(0.96, -30), k(1.15, -28), k(1.4, 0)] },
      backLeg: { rot: [k(0, 0), k(0.12, 10), k(0.3, -8), k(0.5, 36), k(0.78, 36), k(0.96, 26), k(1.4, 0)] }
    }
  },

  // Chiêu Siêu Việt: ngắn hơn tuyệt kỹ, mốc chạm quanh 0,44 giây

  // Kiếm Khách Hướng Nội, Siêu Việt Đã Xem, chuỗi năm nhịp: thụp người, bật nhảy giơ kiếm qua đầu, đáp xuống bổ chéo (hit
  // 0,4), hất kiếm chéo lên (nhịp 0,62), đâm thẳng một nhát (nhịp 0,8), rồi lướt lùi về giơ lưỡi kiếm lên trước mặt soi như
  // đọc tin nhắn, đọc xong ngoảnh đi chỗ khác. Khác Rút Kiếm Rồi Về (lướt ngang một nhát, quay lưng đi bộ về).
  kiem_khach_huong_noi_tc: {
    duration: 1.4, loop: false, hit: 0.4, lag: LAG, chain: true, beats: [0.62, 0.8],
    bones: {
      root: {
        x: [k(0, 0), k(0.12, -6), k(0.26, 20, 'out'), k(0.4, 46, 'in'), k(0.5, 44), k(0.62, 52, 'in'), k(0.7, 50), k(0.8, 66, 'in'), k(0.9, 62), k(1.2, 0, 'inOut'), k(1.4, 0)],
        y: [k(0, 0), k(0.12, 14, 'out'), k(0.26, -44, 'out'), k(0.4, 8, 'in'), k(0.5, 10), k(0.62, -6, 'out'), k(0.7, 4), k(0.8, 12, 'in'), k(0.9, 6), k(1.0, 0), k(1.4, 0)],
        sy: [k(0, 1), k(0.12, 0.88), k(0.26, 1.06), k(0.4, 0.9, 'in'), k(0.5, 1), k(0.8, 0.96), k(0.9, 1), k(1.4, 1)]
      },
      torso: { rot: [k(0, 0), k(0.12, 20), k(0.26, -12, 'out'), k(0.4, 26, 'in'), k(0.5, 22), k(0.62, -8, 'in'), k(0.7, 0), k(0.8, 10, 'in'), k(0.9, 8), k(1.0, 2), k(1.4, 0)] },
      head: { rot: [k(0, 0), k(0.12, 12), k(0.26, -10), k(0.4, 10), k(0.62, -6), k(0.8, 8), k(1.0, 4), k(1.14, 6), k(1.22, -14, 'out'), k(1.32, -10), k(1.4, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.12, 30, 'out'), k(0.26, -165, 'out'), k(0.4, -25, 'in'), k(0.5, -20), k(0.62, -155, 'in'), k(0.7, -150), k(0.74, 10, 'out'), k(0.8, -30, 'in'), k(0.9, -28), k(1.02, -105), k(1.2, -105), k(1.4, 0)],
        front: front(0.04, 1.34)
      },
      weapon: {
        aim: [k(0, 0), k(0.12, -70), k(0.26, -110, 'out'), k(0.4, 110, 'in'), k(0.5, 115), k(0.62, -30, 'in'), k(0.7, -40), k(0.74, 75, 'out'), k(0.8, 74, 'in'), k(0.9, 76), k(1.02, -5), k(1.2, -5), k(1.4, 0)],
        slide: [k(0, 0), k(0.74, 0), k(0.8, 0.3, 'in'), k(0.9, 0.3), k(1.0, 0), k(1.4, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.12, -30), k(0.26, -60), k(0.4, 40), k(0.62, -30), k(0.8, 30), k(1.0, 10), k(1.4, 0)] },
      backFore: { rot: [k(0, 0), k(0.12, -60), k(0.4, -15), k(0.62, -40), k(0.8, -15), k(1.4, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.12, -26), k(0.26, -40), k(0.4, -34), k(0.62, -20), k(0.8, -36), k(0.9, -30), k(1.0, -10), k(1.4, 0)] },
      backLeg: { rot: [k(0, 0), k(0.12, 24), k(0.26, 20), k(0.4, 30), k(0.62, 16), k(0.8, 30), k(0.9, 26), k(1.0, 8), k(1.4, 0)] }
    }
  },
  // Lão Điên Núi Sau, Siêu Việt Mưa Dép Lê, chuỗi năm nhịp: dang tay quay tít hai vòng tại chỗ, bật lên tung cả hai tay lên
  // trời cho dép bay (hit 0,44), co chân rút nốt chiếc dép còn lại, vung qua vai ném luôn (nhịp 0,72), dậm chân trần nện
  // tay (nhịp 0,9), rồi ôm chân nhảy lò cò vì đau. Khác Chửi Đổng (đứng chửi, chỉ trời).
  lao_dien_nui_sau_tc: {
    duration: 1.44, loop: false, hit: 0.44, chain: true, beats: [0.72, 0.9],
    lag: { head: 0.03, backFore: 0.04 },
    bones: {
      root: {
        x: [k(0, 0), k(0.44, 0), k(0.72, 10), k(0.9, 14), k(1.02, 6), k(1.14, -2), k(1.26, -6), k(1.44, 0)],
        y: [k(0, 0), k(0.08, -10, 'out'), k(0.3, -6), k(0.36, 10, 'in'), k(0.44, -22, 'out'), k(0.54, 0, 'in'), k(0.6, 8), k(0.66, 4), k(0.72, -6, 'out'), k(0.8, 0), k(0.84, -8), k(0.9, 6, 'in'), k(0.96, 0), k(1.02, -14, 'out'), k(1.08, 0, 'in'), k(1.14, -14, 'out'), k(1.2, 0, 'in'), k(1.26, -12, 'out'), k(1.32, 0, 'in'), k(1.44, 0)],
        sx: [k(0, 1), k(0.06, 1), k(0.12, -1), k(0.18, 1), k(0.24, -1), k(0.3, 1), k(1.44, 1)],
        sy: [k(0, 1), k(0.36, 0.88, 'in'), k(0.44, 1.08, 'out'), k(0.54, 1), k(0.6, 0.92), k(0.72, 1.04), k(0.82, 1), k(0.9, 0.9, 'in'), k(0.98, 1), k(1.44, 1)]
      },
      torso: { rot: [k(0, 0), k(0.08, -8), k(0.3, -6), k(0.36, 16), k(0.44, -14, 'out'), k(0.54, -10), k(0.6, 28, 'out'), k(0.66, -8, 'out'), k(0.72, 18, 'in'), k(0.8, 10), k(0.9, 24, 'in'), k(0.98, 14), k(1.08, 20), k(1.2, 14), k(1.32, 18), k(1.44, 0)] },
      head: { rot: [k(0, 0), k(0.08, 14), k(0.14, -14), k(0.2, 14), k(0.26, -14), k(0.32, 10), k(0.44, -20), k(0.54, -14), k(0.6, 18), k(0.72, 6), k(0.9, 14), k(1.0, -14), k(1.08, 10), k(1.16, -14), k(1.24, 10), k(1.32, -6), k(1.44, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.08, -100, 'out'), k(0.3, -95), k(0.36, -20, 'in'), k(0.44, -165, 'out'), k(0.54, -150), k(0.6, -20), k(0.66, 50, 'out'), k(0.72, -120, 'in'), k(0.8, -100), k(0.9, -20, 'in'), k(1.0, -30), k(1.32, -40), k(1.44, 0)],
        front: front(0.04, 1.4)
      },
      weapon: { aim: [k(0, 0), k(0.08, 40), k(0.3, 40), k(0.44, -110, 'out'), k(0.54, -100), k(0.6, 0), k(0.66, 30, 'out'), k(0.72, -75, 'in'), k(0.8, -60), k(0.9, 0), k(1.32, 0), k(1.44, 0)] },
      backArm: { rot: [k(0, 0), k(0.08, 100, 'out'), k(0.3, 95), k(0.36, 20, 'in'), k(0.44, -160, 'out'), k(0.54, -140), k(0.6, -20), k(0.66, -10), k(0.72, 30), k(0.84, -40), k(0.9, -20, 'in'), k(1.0, -10), k(1.32, -10), k(1.44, 0)] },
      backFore: { rot: [k(0, 0), k(0.08, -10), k(0.36, -40), k(0.44, -10), k(0.6, -20), k(0.9, -30), k(1.32, -30), k(1.44, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.08, -30), k(0.14, 0), k(0.2, -30), k(0.26, 0), k(0.36, -20), k(0.44, -6), k(0.6, -50, 'out'), k(0.68, -10), k(0.84, -40, 'out'), k(0.9, 0, 'in'), k(0.98, -55, 'out'), k(1.32, -50), k(1.44, 0)] },
      backLeg: { rot: [k(0, 0), k(0.36, 20), k(0.44, 6), k(0.6, 6), k(0.9, 10), k(1.02, 4), k(1.44, 0)] }
    }
  },
  // Bang Chủ Ăn Xin, Siêu Việt Đả Cẩu Bổng Pháp, chuỗi năm nhịp: khom thấp khều gậy sát đất ba nhát qua lại như đuổi chó,
  // hất gậy chéo lên (hit 0,44), xoay gậy một vòng quét thấp (nhịp 0,62), đâm gậy thẳng tới (nhịp 0,8), sải thêm một bước
  // dậm gậy xuống đất đuổi theo (1,0), rồi ngả hẳn người ra sau, tay chống nạnh, hất cằm nhìn lũ chó tự giác chạy. Khác Hóa
  // Duyên (chìa tay xin, múa gậy trên đầu, nện).
  bang_chu_an_xin_tc: {
    duration: 1.44, loop: false, hit: 0.44, lag: LAG, chain: true, beats: [0.62, 0.8],
    grip2: [k(0, 0), k(0.06, 1), k(0.48, 1), k(0.5, 0), k(0.64, 0), k(0.68, 1), k(0.9, 1), k(0.98, 0), k(1.44, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.1, 8), k(0.2, 0), k(0.3, 14), k(0.44, 26, 'in'), k(0.56, 22), k(0.62, 30, 'in'), k(0.72, 24), k(0.8, 44, 'in'), k(0.9, 40), k(1.0, 58, 'in'), k(1.12, 54), k(1.44, 0)],
        y: [k(0, 0), k(0.08, 16, 'out'), k(0.36, 16), k(0.44, 4, 'in'), k(0.54, 0), k(0.62, 14, 'in'), k(0.72, 8), k(0.8, 6), k(0.9, 4), k(0.96, -10, 'out'), k(1.0, 6, 'in'), k(1.08, 0), k(1.44, 0)],
        sy: [k(0, 1), k(0.08, 0.9), k(0.36, 0.9), k(0.44, 1.03, 'in'), k(0.54, 1), k(0.62, 0.92), k(0.72, 1), k(0.96, 1.04), k(1.0, 0.9, 'in'), k(1.1, 1), k(1.2, 1.04), k(1.34, 1.03), k(1.44, 1)]
      },
      torso: { rot: [k(0, 0), k(0.08, 26), k(0.36, 26), k(0.44, 6, 'in'), k(0.54, 0), k(0.62, 24, 'in'), k(0.72, 16), k(0.8, 14, 'in'), k(0.9, 10), k(1.0, 18, 'in'), k(1.14, -16, 'out'), k(1.34, -14), k(1.44, 0)] },
      head: { rot: [k(0, 0), k(0.08, 6), k(0.18, -6), k(0.28, 6), k(0.44, -8), k(0.62, 6), k(0.8, 4), k(1.0, 8), k(1.14, -22, 'out'), k(1.22, -16), k(1.3, -22), k(1.44, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.08, 10, 'out'), k(0.14, -30), k(0.2, 15), k(0.26, -30), k(0.32, 15), k(0.44, -80, 'in'), k(0.54, -90), k(0.62, -20, 'in'), k(0.72, 10), k(0.8, -30, 'in'), k(0.9, -26), k(1.0, -50, 'in'), k(1.14, -40), k(1.34, -40), k(1.44, 0)],
        front: front(0.04, 1.4)
      },
      weapon: {
        aim: [k(0, 0), k(0.08, 100, 'out'), k(0.14, 115), k(0.2, 95), k(0.26, 115), k(0.32, 95), k(0.44, 40, 'in'), k(0.54, 30), k(0.62, 120, 'in'), k(0.72, 75), k(0.8, 88, 'in'), k(0.9, 88), k(1.0, 20, 'in'), k(1.14, 4), k(1.34, 4), k(1.44, 0)],
        spin: [k(0, 0), k(0.5, 0), k(0.62, 360, 'linear'), k(1.44, 360)],
        slide: [k(0, 0), k(0.08, 0.4), k(0.5, 0.4), k(0.54, 0.5), k(0.64, 0.4), k(0.8, 0.6, 'in'), k(0.9, 0.6), k(1.0, 0.35), k(1.34, 0.35), k(1.44, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.08, -20), k(0.36, -20), k(0.44, -50), k(0.62, 10), k(0.8, 30), k(1.0, 20), k(1.14, 35, 'out'), k(1.34, 35), k(1.44, 0)] },
      backFore: { bend: [k(0, 0), k(0.08, -40), k(0.44, -30), k(0.8, -20), k(1.0, -30), k(1.14, -100, 'out'), k(1.34, -100), k(1.44, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.08, -36, 'out'), k(0.36, -36), k(0.44, -28, 'in'), k(0.54, -20), k(0.62, -34), k(0.8, -30), k(0.9, -26), k(0.96, -44, 'out'), k(1.0, -36, 'in'), k(1.14, -20), k(1.34, -18), k(1.44, 0)] },
      backLeg: { rot: [k(0, 0), k(0.08, 34, 'out'), k(0.36, 34), k(0.44, 24, 'in'), k(0.62, 28), k(0.8, 26), k(1.0, 30), k(1.14, 10), k(1.34, 8), k(1.44, 0)] }
    }
  },
  // Ni Cô Nga Mi, Siêu Việt Tụng Kinh Cấp Tốc, chuỗi năm nhịp: tay trái chắp, cúi đầu tụng thật nhanh (đầu gật sáu nhịp),
  // dựng kiếm thẳng lên trời (hit 0,44), múa kiếm một vòng trên đầu như vầng hào quang (nhịp 0,64), cắm mũi kiếm xuống đất
  // (nhịp 0,82), rồi cúi lạy ba cái thật nhanh. Khác Từ Bi Kiếm (nhảy bổ, chém ngang, cúi một lạy dài).
  ni_co_nga_mi_tc: {
    duration: 1.44, loop: false, hit: 0.44, lag: LAG, chain: true, beats: [0.64, 0.82],
    bones: {
      root: { y: [k(0, 0), k(0.06, 2), k(0.1, -1), k(0.14, 2), k(0.18, -1), k(0.22, 2), k(0.26, -1), k(0.3, 2), k(0.44, -14, 'out'), k(0.56, -12), k(0.64, -16), k(0.74, -4), k(0.82, 8, 'in'), k(0.92, 6), k(1.0, 8), k(1.08, 6), k(1.16, 8), k(1.26, 4), k(1.44, 0)] },
      torso: { rot: [k(0, 0), k(0.06, 8), k(0.3, 8), k(0.44, -10, 'out'), k(0.64, -8), k(0.82, 14, 'in'), k(0.9, 4), k(0.96, 24), k(1.02, 6), k(1.08, 24), k(1.14, 6), k(1.2, 24), k(1.3, 10), k(1.44, 0)] },
      head: { rot: [k(0, 0), k(0.06, 18), k(0.1, 6), k(0.14, 18), k(0.18, 6), k(0.22, 18), k(0.26, 6), k(0.3, 18), k(0.34, 8), k(0.44, -12), k(0.56, -16), k(0.64, -12), k(0.82, 10), k(0.96, 20), k(1.02, 8), k(1.08, 20), k(1.14, 8), k(1.2, 20), k(1.32, 8), k(1.44, 0)] },
      frontArm: { rot: [k(0, 0), k(0.08, -20, 'out'), k(0.32, -24), k(0.44, -170, 'out'), k(0.64, -168), k(0.82, -30, 'in'), k(1.24, -28), k(1.44, 0)], front: front(0.04, 1.4) },
      weapon: {
        aim: [k(0, 0), k(0.08, 20), k(0.32, 20), k(0.44, -60, 'out'), k(0.64, -58), k(0.82, 150, 'in'), k(1.24, 150), k(1.44, 0)],
        spin: [k(0, 0), k(0.5, 0), k(0.64, 360, 'linear'), k(1.44, 360)]
      },
      backArm: { rot: [k(0, 0), k(0.12, -45, 'out'), k(1.36, -45), k(1.44, 0)], front: front(0.06, 1.4) },
      backFore: { rot: [k(0, 0), k(0.12, -120, 'out'), k(1.36, -118), k(1.44, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.44, -8), k(0.64, -8), k(0.82, -24), k(1.24, -22), k(1.44, 0)] },
      backLeg: { rot: [k(0, 0), k(0.44, 6), k(0.82, 20), k(1.24, 18), k(1.44, 0)] }
    }
  },

  // 4 tướng mới
  // Tay buông (backArm) của ba ông già và giáo chủ đặt sau thắt lưng hoặc giơ lên mặt bằng rot dương (ra sau) và bend
  // (khuỷu tuyệt đối); không gập quá 35 độ trước bụng (luật đầu anims.ts).

  // Kiếm Thánh Về Hưu, đòn thường Kiếm Gỗ Dưỡng Sinh: lưng còng, tay kia chắp sau thắt lưng, nâng kiếm gỗ thật chậm như tập
  // dưỡng sinh, khựng một nhịp, gõ "cốc" xuống trước mặt, lắc đầu tặc lưỡi.
  kiem_thanh_ve_huu_basic: {
    duration: 0.78, loop: false, alts: ['kiem_thanh_ve_huu_poke', 'kiem_thanh_ve_huu_sweep'], hit: 0.44,
    lag: { head: 0.05, backFore: 0.04 },
    bones: {
      root: { x: [k(0, 0), k(0.34, -4), k(0.44, 12, 'in'), k(0.78, 0)], y: [k(0, 0), k(0.34, -4), k(0.44, 4, 'in'), k(0.56, 0), k(0.78, 0)] },
      torso: { rot: [k(0, 0), k(0.3, 4, 'inOut'), k(0.38, 2), k(0.44, 16, 'in'), k(0.6, 12), k(0.78, 0)] },
      head: { rot: [k(0, 0), k(0.3, -8, 'inOut'), k(0.44, 8), k(0.52, -6), k(0.6, 8), k(0.68, -4), k(0.78, 0)] },
      frontArm: { rot: [k(0, 0), k(0.3, -150, 'inOut'), k(0.38, -152), k(0.44, -22, 'in'), k(0.6, -20), k(0.78, 0)], front: front(0.04, 0.7) },
      weapon: { aim: [k(0, 0), k(0.3, -55, 'inOut'), k(0.38, -58), k(0.44, 86, 'in'), k(0.6, 92), k(0.78, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, 38, 'out'), k(0.7, 38), k(0.78, 0)] },
      backFore: { bend: [k(0, 0), k(0.1, -105, 'out'), k(0.7, -105), k(0.78, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.44, -14), k(0.78, 0)] },
      backLeg: { rot: [k(0, 0), k(0.44, 10), k(0.78, 0)] }
    }
  },
  // Kiếm Thánh Về Hưu, tuyệt kỹ Kiếm Ý Lương Hưu, chuỗi năm nhịp: đẩy gọng kính lão nheo mắt ngắm, hạ tấn kéo kiếm về hông,
  // lao một đường đâm thẳng xuyên cả cột (hit 0,56), hất kiếm chém ngược lên (nhịp 0,76), xoay người quét ngang một vòng
  // (nhịp 0,98), rồi chống kiếm như gậy, tay kia đỡ lưng, lê bước về chỗ cũ. Hết giờ làm.
  kiem_thanh_ve_huu_ult: {
    duration: 1.74, loop: false, hit: 0.56, chain: true, beats: [0.76, 0.98],
    lag: { head: 0.05, backFore: 0.04, weapon: 0.03 },
    bones: {
      root: {
        x: [k(0, 0), k(0.28, 0), k(0.46, -14, 'out'), k(0.56, 70, 'in'), k(0.66, 74), k(0.76, 84, 'in'), k(0.86, 86), k(0.98, 96, 'in'), k(1.08, 94), k(1.2, 90), k(1.62, 6), k(1.74, 0)],
        y: [k(0, 0), k(0.28, 0), k(0.46, 20, 'out'), k(0.56, 12, 'in'), k(0.66, 14), k(0.76, -16, 'out'), k(0.86, -8), k(0.98, 8, 'in'), k(1.08, 6), k(1.2, 0), k(1.3, -3), k(1.4, 0), k(1.5, -3), k(1.6, 0), k(1.74, 0)],
        sx: [k(0, 1), k(0.46, 0.94), k(0.56, 1.12, 'in'), k(0.66, 1), k(0.84, 1), k(0.88, -1), k(0.93, -1), k(0.97, 1), k(1.74, 1)]
      },
      torso: { rot: [k(0, 0), k(0.16, 4), k(0.28, 6), k(0.46, -8, 'out'), k(0.56, 22, 'in'), k(0.66, 20), k(0.76, -12, 'out'), k(0.86, -6), k(0.98, 20, 'in'), k(1.08, 16), k(1.2, -12, 'out'), k(1.34, -10), k(1.46, 12), k(1.62, 10), k(1.74, 0)] },
      head: { rot: [k(0, 0), k(0.1, 10), k(0.18, 6), k(0.28, 10), k(0.46, 0), k(0.56, -6), k(0.76, -12), k(0.98, 6), k(1.2, -14), k(1.34, -10), k(1.46, 8), k(1.74, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.28, 6), k(0.46, 32, 'out'), k(0.56, -32, 'in'), k(0.66, -30), k(0.76, -150, 'in'), k(0.84, -140), k(0.98, -70, 'in'), k(1.08, -90), k(1.2, -10), k(1.62, -10), k(1.74, 0)],
        front: front(0.04, 1.68)
      },
      weapon: {
        aim: [k(0, 0), k(0.28, 10), k(0.46, 80, 'out'), k(0.56, 90, 'in'), k(0.66, 90), k(0.76, -30, 'in'), k(0.84, -50), k(0.98, 100, 'in'), k(1.08, 120), k(1.2, 150), k(1.62, 150), k(1.74, 0)],
        slide: [k(0, 0), k(0.46, 0), k(0.56, 0.3, 'in'), k(0.66, 0.3), k(0.74, 0), k(1.74, 0)]
      },
      // Đẩy gọng kính (bàn tay lên sát mặt), dang ra sau giữ thăng bằng lúc đâm, cuối cùng chống sau thắt lưng.
      backArm: { rot: [k(0, 0), k(0.1, -62, 'out'), k(0.28, -64), k(0.46, 20), k(0.56, 52, 'in'), k(0.66, 50), k(0.76, 30), k(0.98, 50), k(1.1, 38), k(1.62, 38), k(1.74, 0)] },
      backFore: { bend: [k(0, 0), k(0.1, -142, 'out'), k(0.28, -140), k(0.46, -40), k(0.56, -15), k(0.98, -18), k(1.12, -105, 'out'), k(1.62, -105), k(1.74, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.28, 0), k(0.46, -30, 'out'), k(0.56, -42, 'in'), k(0.66, -40), k(0.76, -10), k(0.98, -30), k(1.2, -4), k(1.3, -14), k(1.4, 8), k(1.5, -14), k(1.6, 8), k(1.74, 0)] },
      backLeg: { rot: [k(0, 0), k(0.28, 0), k(0.46, 30, 'out'), k(0.56, 36, 'in'), k(0.66, 34), k(0.76, 10), k(0.98, 26), k(1.2, 4), k(1.3, 10), k(1.4, -12), k(1.5, 10), k(1.6, -12), k(1.74, 0)] }
    }
  },
  // Kiếm Thánh Về Hưu, Thiên Mệnh Vạn Kiếm Quy Hưu, chuỗi năm nhịp: khom gom khí, dựng kiếm gỗ lên trời run run gọi kiếm, hạ
  // mũi kiếm chỉ về phía địch (hit 0,48, mưa kiếm rơi), vung kiếm hất ngược lên như nhạc trưởng (nhịp 0,66), kiễng chân giơ
  // kiếm cao gọi thanh kiếm khổng lồ, bổ mạnh xuống đúng lúc nó cắm đất (nhịp 1,04), rồi tay kia vẫy vẫy tiễn kiếm về nhà.
  // Khác Kiếm Ý (lao tới đâm, quét, chống kiếm lê về).
  kiem_thanh_ve_huu_tc: {
    duration: 1.5, loop: false, hit: 0.48, chain: true, beats: [0.66, 1.04],
    lag: { head: 0.05, backFore: 0.04 },
    bones: {
      root: {
        x: [k(0, 0), k(0.4, -4), k(0.48, 12, 'in'), k(0.66, 14), k(0.84, 8), k(1.04, 22, 'in'), k(1.14, 20), k(1.5, 0)],
        y: [k(0, 0), k(0.08, 10, 'out'), k(0.22, -10, 'out'), k(0.4, -8), k(0.48, 2, 'in'), k(0.58, 0), k(0.66, -6), k(0.84, -18, 'out'), k(0.96, -20), k(1.04, 10, 'in'), k(1.14, 4), k(1.24, 0), k(1.5, 0)],
        sy: [k(0, 1), k(0.08, 0.92), k(0.22, 1.05), k(0.48, 0.96, 'in'), k(0.58, 1), k(0.84, 1.06), k(0.96, 1.06), k(1.04, 0.88, 'in'), k(1.16, 1), k(1.5, 1)]
      },
      torso: { rot: [k(0, 0), k(0.08, 14), k(0.22, -10, 'out'), k(0.4, -8), k(0.48, 14, 'in'), k(0.58, 12), k(0.66, -6, 'out'), k(0.84, -14), k(0.96, -16), k(1.04, 24, 'in'), k(1.14, 18), k(1.26, 4), k(1.5, 0)] },
      head: { rot: [k(0, 0), k(0.08, 8), k(0.22, -18, 'out'), k(0.4, -16), k(0.48, 6), k(0.66, -10), k(0.84, -24), k(0.96, -26), k(1.04, 10), k(1.2, -6), k(1.3, -2), k(1.4, -6), k(1.5, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.08, 10), k(0.22, -170, 'out'), k(0.4, -168), k(0.48, -58, 'in'), k(0.58, -56), k(0.66, -150, 'in'), k(0.74, -140), k(0.84, -172, 'out'), k(0.96, -170), k(1.04, -25, 'in'), k(1.14, -24), k(1.26, -30), k(1.4, -28), k(1.5, 0)],
        front: front(0.04, 1.44)
      },
      weapon: { aim: [k(0, 0), k(0.08, 10), k(0.22, -55, 'out'), k(0.26, -49), k(0.3, -59), k(0.34, -50), k(0.38, -57), k(0.48, 42, 'in'), k(0.58, 40), k(0.66, -30, 'in'), k(0.74, -25), k(0.84, -58, 'out'), k(0.88, -50), k(0.92, -58), k(0.96, -52), k(1.04, 110, 'in'), k(1.14, 112), k(1.26, 40), k(1.4, 38), k(1.5, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, 38, 'out'), k(1.1, 38), k(1.2, -130, 'out'), k(1.42, -128), k(1.5, 0)], front: [k(0, 0), k(1.16, 1, 'step'), k(1.46, 0, 'step')] },
      backFore: { bend: [k(0, 0), k(0.1, -105, 'out'), k(1.1, -105), k(1.2, -40), k(1.26, -90), k(1.32, -40), k(1.38, -90), k(1.44, -50), k(1.5, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.08, -10), k(0.22, -4), k(0.48, -16), k(0.66, -8), k(0.84, -4), k(1.04, -24), k(1.14, -20), k(1.5, 0)] },
      backLeg: { rot: [k(0, 0), k(0.08, 10), k(0.22, 4), k(0.48, 12), k(0.84, 4), k(1.04, 20), k(1.14, 16), k(1.5, 0)] }
    }
  },

  // Giáo Chủ Ma Giáo Livestream, đòn thường Bình Luận Dạo: kéo gậy tự sướng về gần mặt (soi màn hình gõ bình luận, đầu cúi),
  // rồi chìa điện thoại về phía địch "gửi". Tay kia gõ phím trước ngực.
  giao_chu_livestream_basic: {
    duration: 0.62, loop: false, alts: ['giao_chu_livestream_swipe', 'giao_chu_livestream_spin'], hit: 0.3,
    lag: { head: 0.04, backFore: 0.03 },
    bones: {
      root: { x: [k(0, 0), k(0.3, 8, 'in'), k(0.62, 0)], y: [k(0, 0), k(0.14, 4), k(0.3, -4), k(0.62, 0)] },
      torso: { rot: [k(0, 0), k(0.14, 10), k(0.3, 6, 'in'), k(0.62, 0)] },
      head: { rot: [k(0, 0), k(0.06, 14), k(0.12, 10), k(0.18, 14), k(0.3, -6), k(0.62, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, -30, 'out'), k(0.3, -95, 'in'), k(0.44, -92), k(0.62, 0)], front: front(0.04, 0.55) },
      weapon: { aim: [k(0, 0), k(0.14, -20), k(0.3, 30, 'in'), k(0.44, 28), k(0.62, 0)] },
      backArm: { rot: [k(0, 0), k(0.08, -30, 'out'), k(0.5, -30), k(0.62, 0)] },
      backFore: { bend: [k(0, 0), k(0.08, -60), k(0.12, -48), k(0.16, -62), k(0.2, -48), k(0.24, -60), k(0.5, -55), k(0.62, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, -10), k(0.62, 0)] }
    }
  },
  // Giáo Chủ Ma Giáo Livestream, tuyệt kỹ Lên Sóng, chuỗi năm nhịp: giơ cao gậy tự sướng quay về mình, tay kia chữ V, nhún
  // nói chuyện với ống kính, lia điện thoại thẳng về phía địch (hit 0,56), chĩa tới zoom cận mặt (nhịp 0,78), xoay lưng lại
  // giơ máy chụp chung với cả hàng địch (nhịp 0,98), quay về chìa tay đòi phí xem.
  giao_chu_livestream_ult: {
    duration: 1.72, loop: false, hit: 0.56, chain: true, beats: [0.78, 0.98],
    lag: { head: 0.04, backFore: 0.03, weapon: 0.04 },
    bones: {
      root: {
        x: [k(0, 0), k(0.48, -4), k(0.56, 12, 'in'), k(0.66, 10), k(0.78, 20, 'in'), k(0.88, 16), k(1.0, 8), k(1.3, 8), k(1.44, 12), k(1.72, 0)],
        y: [k(0, 0), k(0.18, -6, 'out'), k(0.26, 0), k(0.34, -6), k(0.42, 0), k(0.5, -6), k(0.56, 4, 'in'), k(0.66, 0), k(0.78, 2), k(0.92, -14, 'out'), k(1.0, 0, 'in'), k(1.08, -4), k(1.16, 0), k(1.72, 0)],
        sx: [k(0, 1), k(0.84, 1), k(0.9, -1), k(1.22, -1), k(1.28, 1), k(1.72, 1)]
      },
      torso: { rot: [k(0, 0), k(0.18, -10, 'out'), k(0.48, -8), k(0.56, 12, 'in'), k(0.66, 10), k(0.78, 16, 'in'), k(0.88, 10), k(0.98, -8), k(1.2, -6), k(1.34, 14), k(1.56, 12), k(1.72, 0)] },
      head: { rot: [k(0, 0), k(0.18, -16, 'out'), k(0.28, -6), k(0.36, -16), k(0.44, -6), k(0.56, 6), k(0.78, 8), k(0.98, -14), k(1.06, -8), k(1.14, -14), k(1.34, -10), k(1.44, -16), k(1.56, -10), k(1.72, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.18, -108, 'out'), k(0.48, -104), k(0.56, -92, 'in'), k(0.66, -88), k(0.78, -78, 'in'), k(0.88, -90), k(0.98, -125, 'out'), k(1.2, -122), k(1.34, -40), k(1.56, -36), k(1.72, 0)],
        front: front(0.04, 1.66)
      },
      weapon: { aim: [k(0, 0), k(0.18, -45, 'out'), k(0.48, -42), k(0.56, 80, 'in'), k(0.66, 62), k(0.78, 96, 'in'), k(0.88, 80), k(0.98, -45, 'out'), k(1.2, -42), k(1.34, 20), k(1.56, 20), k(1.72, 0)] },
      backArm: {
        rot: [k(0, 0), k(0.18, -115, 'out'), k(0.48, -112), k(0.56, 30, 'in'), k(0.88, 28), k(0.98, -115, 'out'), k(1.2, -112), k(1.34, -80, 'out'), k(1.56, -78), k(1.72, 0)],
        front: [k(0, 0), k(1.3, 1, 'step'), k(1.62, 0, 'step')]
      },
      backFore: { bend: [k(0, 0), k(0.18, -45, 'out'), k(0.48, -48), k(0.56, -80), k(0.88, -78), k(0.98, -45), k(1.2, -48), k(1.34, -25), k(1.56, -25), k(1.72, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.18, -14), k(0.48, -14), k(0.56, -20), k(0.78, -24), k(0.98, -10), k(1.2, -12), k(1.34, -16), k(1.72, 0)] },
      backLeg: { rot: [k(0, 0), k(0.56, 14), k(0.78, 16), k(0.98, 8), k(1.34, 10), k(1.72, 0)] }
    }
  },
  // Giáo Chủ Ma Giáo Livestream, Thiên Mệnh Ma Công Trực Tiếp, chuỗi năm nhịp: hạ tấn, đẩy điện thoại ra như bắn chưởng
  // (hit 0,46), lia chùm sáng hất lên quét cả hàng (nhịp 0,64), lướt tới đẩy thêm một chưởng hai tay (nhịp 0,84), xoay điện
  // thoại một vòng trên tay rồi đứng thẳng tự sướng chữ V. Khác Lên Sóng (giơ cao quay mình, xoay lưng chụp chung).
  giao_chu_livestream_tc: {
    duration: 1.48, loop: false, hit: 0.46, chain: true, beats: [0.64, 0.84],
    lag: { head: 0.04, backFore: 0.03 },
    bones: {
      root: {
        x: [k(0, 0), k(0.2, -10, 'out'), k(0.46, 14, 'in'), k(0.56, 12), k(0.64, 10), k(0.74, 8), k(0.84, 24, 'in'), k(0.94, 20), k(1.2, 4), k(1.48, 0)],
        y: [k(0, 0), k(0.2, 18, 'out'), k(0.46, 12), k(0.64, 12), k(0.84, 14), k(0.94, 12), k(1.06, 0), k(1.14, -6), k(1.24, 0), k(1.48, 0)]
      },
      torso: { rot: [k(0, 0), k(0.2, -6, 'out'), k(0.46, 16, 'in'), k(0.56, 14), k(0.64, 4), k(0.74, 0), k(0.84, 18, 'in'), k(0.94, 14), k(1.06, 0), k(1.14, -8), k(1.34, -6), k(1.48, 0)] },
      head: { rot: [k(0, 0), k(0.2, -10), k(0.46, 8), k(0.64, -4), k(0.84, 8), k(1.06, 0), k(1.14, -16), k(1.24, -8), k(1.34, -14), k(1.48, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.2, 30, 'out'), k(0.46, -80, 'in'), k(0.56, -74), k(0.64, -118), k(0.74, -100), k(0.84, -82, 'in'), k(0.94, -84), k(1.0, -60), k(1.12, -110, 'out'), k(1.34, -106), k(1.48, 0)],
        front: front(0.04, 1.42)
      },
      weapon: {
        aim: [k(0, 0), k(0.2, 40, 'out'), k(0.46, 84, 'in'), k(0.56, 72), k(0.64, 40), k(0.74, 60), k(0.84, 90, 'in'), k(0.94, 88), k(1.12, -45, 'out'), k(1.34, -42), k(1.48, 0)],
        spin: [k(0, 0), k(0.96, 0), k(1.12, 360, 'linear'), k(1.48, 360)]
      },
      backArm: { rot: [k(0, 0), k(0.2, 25, 'out'), k(0.46, -70, 'in'), k(0.56, -66), k(0.64, -30), k(0.74, 20), k(0.84, -80, 'in'), k(0.94, -76), k(1.12, -115, 'out'), k(1.34, -112), k(1.48, 0)] },
      backFore: { bend: [k(0, 0), k(0.2, -100), k(0.46, -20, 'in'), k(0.56, -22), k(0.74, -90), k(0.84, -15, 'in'), k(0.94, -18), k(1.12, -45), k(1.34, -48), k(1.48, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -32, 'out'), k(0.94, -32), k(1.06, -10), k(1.48, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 32, 'out'), k(0.94, 32), k(1.06, 8), k(1.48, 0)] }
    }
  },

  // Lang Băm Giang Hồ, đòn thường Bốc Thuốc Bừa: tay cầm gậy hồ lô đứng yên, tay kia móc trong người ra một chén thuốc rồi
  // ném vòng qua vai (ném bằng tay không, gậy không vung theo).
  lang_bam_giang_ho_toss: {
    duration: 0.66, loop: false, alts: ['lang_bam_giang_ho_sprinkle', 'lang_bam_giang_ho_lob'], hit: 0.32,
    lag: { head: 0.05, frontFore: 0.04 },
    bones: {
      root: { x: [k(0, 0), k(0.18, -6), k(0.32, 10, 'in'), k(0.66, 0)] },
      torso: { rot: [k(0, 0), k(0.1, 14), k(0.2, -12, 'out'), k(0.32, 14, 'in'), k(0.46, 8), k(0.66, 0)] },
      head: { rot: [k(0, 0), k(0.1, 14), k(0.2, -8), k(0.32, 6), k(0.66, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, 8), k(0.32, -6), k(0.66, 0)] },
      weapon: { aim: [k(0, 0), k(0.2, -8), k(0.32, 10), k(0.66, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, -20, 'out'), k(0.2, 150, 'out'), k(0.32, 250, 'in'), k(0.44, 290), k(0.66, 360)], front: front(0.16, 0.6) },
      backFore: { bend: [k(0, 0), k(0.1, -90), k(0.2, -120, 'out'), k(0.32, -15, 'in'), k(0.44, -20), k(0.66, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -14), k(0.32, -18), k(0.66, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 10), k(0.32, 14), k(0.66, 0)] }
    }
  },
  // Lang Băm Giang Hồ, tuyệt kỹ Thuốc Gia Truyền, chuỗi bốn nhịp: chống gậy hồ lô, tay kia quay tròn như cối xay tung liền
  // ba lọ thuốc vồng lên trời, nện gậy xuống đất (hit 0,56), kéo gậy về rồi chồm cả người tới dí đầu hồ lô vào mặt địch như
  // đóng dấu tờ toa (nhịp 0,86), rồi chống gậy ngửa người cười khà khà.
  lang_bam_giang_ho_ult: {
    duration: 1.7, loop: false, hit: 0.56, chain: true, beats: [0.86],
    lag: { head: 0.05, frontFore: 0.04 },
    bones: {
      root: {
        x: [k(0, 0), k(0.56, 6), k(0.74, -4), k(0.86, 34, 'in'), k(0.98, 30), k(1.5, 6), k(1.7, 0)],
        y: [k(0, 0), k(0.08, 6), k(0.16, -6, 'out'), k(0.21, 6), k(0.33, -6, 'out'), k(0.38, 6), k(0.49, -6, 'out'), k(0.56, 4, 'in'), k(0.66, 0), k(0.86, 2), k(1.0, 0), k(1.08, -4), k(1.16, 0), k(1.24, -4), k(1.32, 0), k(1.4, -4), k(1.48, 0), k(1.7, 0)]
      },
      torso: { rot: [k(0, 0), k(0.08, -10), k(0.16, 12, 'in'), k(0.21, -10), k(0.33, 12, 'in'), k(0.38, -10), k(0.49, 12, 'in'), k(0.56, 8), k(0.74, -8, 'out'), k(0.86, 18, 'in'), k(0.98, 14), k(1.08, -14, 'out'), k(1.5, -12), k(1.7, 0)] },
      head: { rot: [k(0, 0), k(0.16, 6), k(0.33, 6), k(0.49, 6), k(0.56, 8), k(0.74, -6), k(0.86, 10), k(1.08, -18, 'out'), k(1.16, -12), k(1.24, -18), k(1.32, -12), k(1.4, -18), k(1.5, -12), k(1.7, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -20, 'out'), k(0.48, -24), k(0.56, -12, 'in'), k(0.74, 25, 'out'), k(0.86, -30, 'in'), k(0.98, -26), k(1.12, -20), k(1.5, -20), k(1.7, 0)], front: front(0.66, 1.06) },
      weapon: { aim: [k(0, 0), k(0.12, 18), k(0.48, 10), k(0.56, 20, 'in'), k(0.74, 60, 'out'), k(0.86, 88, 'in'), k(0.98, 86), k(1.12, 18), k(1.5, 18), k(1.7, 0)], slide: [k(0, 0), k(0.74, 0), k(0.86, 0.3, 'in'), k(0.98, 0.3), k(1.12, 0), k(1.7, 0)] },
      backArm: {
        rot: [k(0, 0), k(0.08, 150, 'out'), k(0.16, 250, 'in'), k(0.25, 430), k(0.33, 610, 'in'), k(0.42, 790), k(0.49, 970, 'in'), k(0.62, 1080), k(0.74, 1060), k(0.86, 1110, 'in'), k(0.98, 1105), k(1.2, 1080), k(1.7, 1080)],
        front: front(0.06, 0.62)
      },
      backFore: { bend: [k(0, 0), k(0.08, -120), k(0.16, -15, 'in'), k(0.25, -120), k(0.33, -15, 'in'), k(0.42, -120), k(0.49, -15, 'in'), k(0.62, -20), k(0.74, -40), k(0.86, -20, 'in'), k(1.1, -30), k(1.7, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.16, -12), k(0.49, -14), k(0.56, -10), k(0.74, -4), k(0.86, -34, 'in'), k(1.0, -12), k(1.7, 0)] },
      backLeg: { rot: [k(0, 0), k(0.16, 10), k(0.49, 12), k(0.74, 4), k(0.86, 24, 'in'), k(1.0, 8), k(1.7, 0)] }
    }
  },
  // Lang Băm Giang Hồ, Siêu Việt Thuốc Đặc Trị, chuỗi năm nhịp: giơ gậy hồ lô lắc lắc cho thuốc ngấm, chúi hồ lô rưới về
  // phía địch (hit 0,44), vung ngược hồ lô qua đầu rưới ra sau cho đồng đội (nhịp 0,6), tay kia búng viên thuốc ra sau (nhịp
  // 0,76), rồi tự đưa hồ lô lên tu một ngụm, khom người rùng mình. Đặc trị mọi bệnh, trừ bệnh của người uống.
  lang_bam_giang_ho_tc: {
    duration: 1.44, loop: false, hit: 0.44, chain: true, beats: [0.6, 0.76],
    lag: { head: 0.05, backFore: 0.04 },
    bones: {
      root: {
        x: [k(0, 0), k(0.3, -4), k(0.44, 12, 'in'), k(0.6, 6), k(0.76, 2), k(0.9, 4), k(1.44, 0)],
        y: [k(0, 0), k(0.12, -6), k(0.18, 0), k(0.24, -6), k(0.3, 0), k(0.44, 6, 'in'), k(0.54, 0), k(0.6, -8, 'out'), k(0.7, 0), k(0.76, 2), k(0.9, 0), k(1.12, 4), k(1.16, 0), k(1.2, 4), k(1.24, 0), k(1.28, 4), k(1.44, 0)],
        sx: [k(0, 1), k(1.12, 1), k(1.15, 0.95), k(1.18, 1.04), k(1.21, 0.95), k(1.24, 1.04), k(1.28, 1), k(1.44, 1)]
      },
      torso: { rot: [k(0, 0), k(0.12, -8, 'out'), k(0.3, -6), k(0.44, 16, 'in'), k(0.54, 12), k(0.6, -14, 'out'), k(0.7, -10), k(0.76, 6, 'in'), k(0.9, -12), k(1.08, -14), k(1.16, 18, 'out'), k(1.3, 14), k(1.44, 0)] },
      head: { rot: [k(0, 0), k(0.12, -12), k(0.18, -4), k(0.24, -12), k(0.3, -4), k(0.44, 8), k(0.6, -10), k(0.76, 4), k(0.9, -22), k(1.08, -24), k(1.14, 10), k(1.18, -6), k(1.22, 10), k(1.26, -6), k(1.3, 8), k(1.44, 0)] },
      frontArm: {
        rot: [k(0, 0), k(0.12, -150, 'out'), k(0.3, -148), k(0.44, -45, 'in'), k(0.54, -42), k(0.6, -165, 'in'), k(0.7, -160), k(0.76, -60), k(0.9, -120, 'out'), k(1.08, -118), k(1.16, -30), k(1.32, -24), k(1.44, 0)],
        front: front(0.04, 1.4)
      },
      weapon: { aim: [k(0, 0), k(0.12, -40, 'out'), k(0.16, -25), k(0.2, -50), k(0.24, -25), k(0.28, -50), k(0.32, -35), k(0.44, 100, 'in'), k(0.54, 98), k(0.6, -55, 'in'), k(0.7, -50), k(0.76, 0), k(0.9, -40, 'out'), k(1.08, -42), k(1.16, 20), k(1.32, 18), k(1.44, 0)] },
      backArm: { rot: [k(0, 0), k(0.12, 20), k(0.44, 20), k(0.6, 0), k(0.68, -30, 'out'), k(0.76, 75, 'in'), k(0.86, 70), k(1.0, 20), k(1.16, -25), k(1.32, -25), k(1.44, 0)] },
      backFore: { bend: [k(0, 0), k(0.12, -90), k(0.44, -90), k(0.6, -60), k(0.68, -120), k(0.76, -10, 'in'), k(0.86, -12), k(1.0, -60), k(1.16, -90), k(1.32, -90), k(1.44, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.44, -18), k(0.6, -8), k(0.76, -10), k(1.16, -14), k(1.44, 0)] },
      backLeg: { rot: [k(0, 0), k(0.44, 14), k(0.6, 6), k(0.76, 8), k(1.16, 12), k(1.44, 0)] }
    }
  },

  // Môn Đồ Gác Cổng, đòn thường Chổi Đẩy Khách: kéo chổi về sau lưng, quét một đường sát đất ra trước như đuổi khách (đầu
  // chổi chúi xuống trước), phẩy thêm một nhịp cổ tay rồi dựng chổi đứng gác lại.
  mon_do_gac_cong_sweep: {
    duration: 0.72, loop: false, hit: 0.36, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.2, -8, 'out'), k(0.36, 16, 'in'), k(0.5, 18), k(0.72, 0)], y: [k(0, 0), k(0.2, 10, 'out'), k(0.36, 12), k(0.5, 8), k(0.72, 0)] },
      torso: { rot: [k(0, 0), k(0.2, -6, 'out'), k(0.36, 20, 'in'), k(0.5, 16), k(0.72, 0)] },
      head: { rot: [k(0, 0), k(0.2, -6), k(0.36, 6), k(0.72, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, 40, 'out'), k(0.36, -30, 'in'), k(0.44, -24), k(0.5, -36), k(0.72, 0)], front: front(0.04, 0.6) },
      weapon: {
        aim: [k(0, 0), k(0.2, 70, 'out'), k(0.36, 112, 'in'), k(0.44, 100), k(0.5, 120), k(0.72, 0)],
        slide: [k(0, 0), k(0.2, 0.25), k(0.6, 0.25), k(0.72, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.2, -20), k(0.36, 30), k(0.72, 0)] },
      backFore: { rot: [k(0, 0), k(0.2, -30), k(0.36, -15), k(0.72, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -10), k(0.36, -26), k(0.5, -24), k(0.72, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 12), k(0.36, 22), k(0.5, 20), k(0.72, 0)] }
    }
  },
  // Đại Hiệp Đòi Nợ
  // Đại Hiệp Đòi Nợ, đòn thường Gõ Cửa: bàn tính gỗ cầm ở cán như chùy. Gõ hai nhịp "cốc cốc" như gõ cửa nhà con nợ: nhịp
  // đầu gõ nhẹ cổ tay, nhịp sau vung cả tay nện mạnh (mốc chạm), rồi lắc bàn tính một cái cho hạt chạy như vừa tính lãi.
  dai_hiep_doi_no_knock: {
    duration: 0.64, loop: false, hit: 0.34, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.08, -4), k(0.16, 4), k(0.24, -6), k(0.34, 14, 'in'), k(0.64, 0)], y: [k(0, 0), k(0.24, -6, 'out'), k(0.34, 3, 'in'), k(0.64, 0)] },
      torso: { rot: [k(0, 0), k(0.08, -4), k(0.16, 6), k(0.24, -10, 'out'), k(0.34, 16, 'in'), k(0.48, 10), k(0.64, 0)] },
      head: { rot: [k(0, 0), k(0.08, -4), k(0.16, 6), k(0.24, -8), k(0.34, 10), k(0.64, 0)] },
      frontArm: { rot: [k(0, 0), k(0.08, -80, 'out'), k(0.16, -55, 'in'), k(0.24, -150, 'out'), k(0.34, -35, 'in'), k(0.44, -42), k(0.64, 0)], front: front(0.04, 0.54) },
      weapon: { aim: [k(0, 0), k(0.08, -30, 'out'), k(0.16, 45, 'in'), k(0.24, -90, 'out'), k(0.34, 100, 'in'), k(0.44, 88), k(0.5, 104), k(0.56, 92), k(0.64, 0)] },
      backArm: { rot: [k(0, 0), k(0.24, 20), k(0.34, -25), k(0.64, 0)] },
      backFore: { rot: [k(0, 0), k(0.24, -30), k(0.34, -10), k(0.64, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.34, -16), k(0.64, 0)] },
      backLeg: { rot: [k(0, 0), k(0.34, 12), k(0.64, 0)] }
    }
  },

  // Đòn thường ba kiểu của tướng SSR, UR, kiểu 2 và 3
  // Kiếm Khách Hướng Nội, đòn thường kiểu 2: rụt người rồi lướt tới đâm thẳng một nhát, kiếm nằm ngang chĩa vào địch.
  kiem_khach_huong_noi_lunge: {
    duration: 0.66, loop: false, hit: 0.3, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.16, -8, 'out'), k(0.3, 30, 'in'), k(0.46, 26), k(0.66, 0)], y: [k(0, 0), k(0.16, 8), k(0.3, 4), k(0.66, 0)] },
      torso: { rot: [k(0, 0), k(0.16, -6), k(0.3, 10, 'in'), k(0.46, 8), k(0.66, 0)] },
      head: { rot: [k(0, 0), k(0.16, -4), k(0.3, 4), k(0.66, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, 25, 'out'), k(0.3, -30, 'in'), k(0.46, -26), k(0.66, 0)], front: front(0.04, 0.62) },
      weapon: {
        aim: [k(0, 0), k(0.16, 70, 'out'), k(0.3, 76, 'in'), k(0.46, 76), k(0.66, 0)],
        slide: [k(0, 0), k(0.16, 0), k(0.3, 0.3, 'in'), k(0.46, 0.3), k(0.66, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.16, -30), k(0.3, 40), k(0.66, 0)] },
      backFore: { rot: [k(0, 0), k(0.16, -40), k(0.3, -15), k(0.66, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.3, -30), k(0.46, -26), k(0.66, 0)] },
      backLeg: { rot: [k(0, 0), k(0.3, 24), k(0.66, 0)] }
    }
  },
  // Kiếm Khách Hướng Nội, đòn thường kiểu 3: quay lưng một vòng (không thèm nhìn), quay lại đúng mốc chạm chém ngang.
  kiem_khach_huong_noi_turncut: {
    duration: 0.72, loop: false, hit: 0.34, lag: LAG,
    bones: {
      root: {
        sx: [k(0, 1), k(0.08, 1), k(0.15, -1), k(0.24, 1), k(0.72, 1)],
        x: [k(0, 0), k(0.1, -6), k(0.34, 22, 'in'), k(0.5, 18), k(0.72, 0)],
        y: [k(0, 0), k(0.1, 6), k(0.2, -10, 'out'), k(0.34, 4, 'in'), k(0.72, 0)]
      },
      torso: { rot: [k(0, 0), k(0.1, -10, 'out'), k(0.34, 18, 'in'), k(0.5, 14), k(0.72, 0)] },
      head: { rot: [k(0, 0), k(0.1, -6), k(0.34, 8), k(0.72, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, 30, 'out'), k(0.22, -40), k(0.34, -100, 'in'), k(0.46, -120), k(0.72, 0)], front: front(0.04, 0.68) },
      weapon: { aim: [k(0, 0), k(0.1, -90, 'out'), k(0.22, 40), k(0.34, 100, 'in'), k(0.46, 128), k(0.72, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, -30), k(0.34, 40), k(0.72, 0)] },
      backFore: { rot: [k(0, 0), k(0.1, -50), k(0.34, -15), k(0.72, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -20), k(0.34, -34), k(0.5, -30), k(0.72, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 16), k(0.34, 28), k(0.72, 0)] }
    }
  },
  // Lão Điên Núi Sau, đòn thường kiểu 2: kéo dép về sau hông rồi vụt ngang ném thia lia, tay duỗi thẳng về phía địch.
  lao_dien_nui_sau_sidearm: {
    duration: 0.64, loop: false, hit: 0.34, lag: { head: 0.03, backFore: 0.04 },
    bones: {
      root: { x: [k(0, 0), k(0.18, -6), k(0.34, 10, 'in'), k(0.64, 0)], y: [k(0, 0), k(0.18, 8), k(0.34, 0), k(0.64, 0)] },
      torso: { rot: [k(0, 0), k(0.18, -10, 'out'), k(0.34, 18, 'in'), k(0.46, 12), k(0.64, 0)] },
      head: { rot: [k(0, 0), k(0.18, -8), k(0.34, 10), k(0.64, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, 50, 'out'), k(0.34, -95, 'in'), k(0.46, -90), k(0.64, 0)], front: front(0.04, 0.6) },
      weapon: { aim: [k(0, 0), k(0.18, 30), k(0.34, -60, 'in'), k(0.46, -55), k(0.64, 0)] },
      backArm: { rot: [k(0, 0), k(0.18, -40), k(0.34, 40), k(0.64, 0)] },
      backFore: { rot: [k(0, 0), k(0.18, -40), k(0.34, -15), k(0.64, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.18, -10), k(0.34, -24), k(0.64, 0)] },
      backLeg: { rot: [k(0, 0), k(0.34, 18), k(0.64, 0)] }
    }
  },
  // Lão Điên Núi Sau, đòn thường kiểu 3: dang tay quay một vòng tại chỗ, bật lên vung dép qua đầu ném tới, tay chĩa về địch.
  lao_dien_nui_sau_spinthrow: {
    duration: 0.74, loop: false, hit: 0.4, lag: { head: 0.03, backFore: 0.04 },
    bones: {
      root: {
        sx: [k(0, 1), k(0.06, 1), k(0.14, -1), k(0.22, 1), k(0.74, 1)],
        x: [k(0, 0), k(0.4, 12, 'in'), k(0.74, 0)],
        y: [k(0, 0), k(0.06, 6), k(0.22, -18, 'out'), k(0.32, -14), k(0.4, 0, 'in'), k(0.48, 4), k(0.74, 0)]
      },
      torso: { rot: [k(0, 0), k(0.22, -12), k(0.32, -14, 'out'), k(0.4, 16, 'in'), k(0.52, 10), k(0.74, 0)] },
      head: { rot: [k(0, 0), k(0.1, 12), k(0.2, -12), k(0.32, -10), k(0.4, 10), k(0.74, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -90, 'out'), k(0.22, -80), k(0.32, -160, 'out'), k(0.4, -100, 'in'), k(0.52, -95), k(0.74, 0)], front: front(0.04, 0.7) },
      weapon: { aim: [k(0, 0), k(0.1, -60), k(0.22, -55), k(0.32, -110, 'out'), k(0.4, -65, 'in'), k(0.52, -60), k(0.74, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, 90, 'out'), k(0.22, 80), k(0.4, 40), k(0.74, 0)] },
      backFore: { rot: [k(0, 0), k(0.1, -10), k(0.4, -20), k(0.74, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.22, -30), k(0.4, -14), k(0.74, 0)] },
      backLeg: { rot: [k(0, 0), k(0.22, 10), k(0.4, 12), k(0.74, 0)] }
    }
  },
  // Bang Chủ Ăn Xin, đòn thường kiểu 1 Gậy Xin Cơm (thay cho twirl lõi): xoay gậy một vòng trước người, rút về rồi đâm thẳng
  // hai tay nắm cán.
  bang_chu_an_xin_twirl: {
    duration: 0.66, loop: false, hit: 0.36, lag: LAG, like: 'twirl', alts: ['bang_chu_an_xin_swat', 'bang_chu_an_xin_vault'],
    grip2: [k(0, 0), k(0.24, 0), k(0.3, 1), k(0.56, 1), k(0.66, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.06, 4), k(0.24, 4), k(0.3, -8, 'out'), k(0.36, 22, 'in'), k(0.5, 18), k(0.66, 0)], y: [k(0, 0), k(0.1, -5), k(0.2, 0), k(0.66, 0)] },
      torso: { rot: [k(0, 0), k(0.06, -5), k(0.24, -4), k(0.3, -8), k(0.36, 12, 'in'), k(0.5, 9), k(0.66, 0)] },
      head: { rot: [k(0, 0), k(0.06, -4), k(0.3, -5), k(0.36, 6), k(0.66, 0)] },
      frontArm: { rot: [k(0, 0), k(0.06, -72, 'out'), k(0.24, -66), k(0.3, 25, 'out'), k(0.36, -30, 'in'), k(0.5, -25), k(0.66, 0)], front: front(0.03, 0.62) },
      weapon: {
        aim: [k(0, 0), k(0.06, 0), k(0.24, 0), k(0.3, 75, 'out'), k(0.36, 88, 'in'), k(0.5, 88), k(0.66, 0)],
        spin: [k(0, 0), k(0.04, 0), k(0.24, 360, 'linear'), k(0.66, 360)],
        slide: [k(0, 0), k(0.3, 0), k(0.36, 0.3, 'in'), k(0.52, 0.3), k(0.66, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.06, -35), k(0.3, -30), k(0.36, 30), k(0.66, 0)] },
      backFore: { rot: [k(0, 0), k(0.06, -20), k(0.3, -30), k(0.36, -15), k(0.66, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.06, -8), k(0.3, -8), k(0.36, -22), k(0.66, 0)] },
      backLeg: { rot: [k(0, 0), k(0.06, 6), k(0.36, 18), k(0.66, 0)] }
    }
  },
  // Bang Chủ Ăn Xin, đòn thường kiểu 2: khom thấp, quét gậy sát đất vụt vào chân như đuổi chó.
  bang_chu_an_xin_swat: {
    duration: 0.64, loop: false, hit: 0.3, lag: LAG,
    grip2: [k(0, 0), k(0.06, 1), k(0.5, 1), k(0.64, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.14, -6), k(0.3, 16, 'in'), k(0.46, 12), k(0.64, 0)], y: [k(0, 0), k(0.14, 10, 'out'), k(0.3, 14), k(0.46, 10), k(0.64, 0)] },
      torso: { rot: [k(0, 0), k(0.14, -6, 'out'), k(0.3, 24, 'in'), k(0.46, 20), k(0.64, 0)] },
      head: { rot: [k(0, 0), k(0.14, -6), k(0.3, 6), k(0.64, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, 40, 'out'), k(0.3, -20, 'in'), k(0.46, -15), k(0.64, 0)], front: front(0.04, 0.6) },
      weapon: {
        aim: [k(0, 0), k(0.14, 60, 'out'), k(0.3, 120, 'in'), k(0.46, 125), k(0.64, 0)],
        slide: [k(0, 0), k(0.14, 0.4), k(0.5, 0.4), k(0.64, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.14, -20), k(0.3, 30), k(0.64, 0)] },
      backFore: { rot: [k(0, 0), k(0.14, -30), k(0.3, -15), k(0.64, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.14, -20), k(0.3, -34), k(0.46, -30), k(0.64, 0)] },
      backLeg: { rot: [k(0, 0), k(0.14, 20), k(0.3, 30), k(0.64, 0)] }
    }
  },
  // Bang Chủ Ăn Xin, đòn thường kiểu 3: nhún bật nhảy cao, giơ gậy qua đầu, bổ dọc xuống lúc tiếp đất.
  bang_chu_an_xin_vault: {
    duration: 0.72, loop: false, hit: 0.38, lag: LAG,
    grip2: [k(0, 0), k(0.28, 0), k(0.33, 1), k(0.6, 1), k(0.72, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.38, 20, 'in'), k(0.72, 0)],
        y: [k(0, 0), k(0.08, 8, 'out'), k(0.28, -40, 'out'), k(0.38, 2, 'in'), k(0.48, 0), k(0.72, 0)],
        sy: [k(0, 1), k(0.08, 0.9), k(0.28, 1.06), k(0.38, 0.88, 'in'), k(0.5, 1), k(0.72, 1)]
      },
      torso: { rot: [k(0, 0), k(0.28, -14, 'out'), k(0.38, 22, 'in'), k(0.54, 16), k(0.72, 0)] },
      head: { rot: [k(0, 0), k(0.28, -10), k(0.38, 10), k(0.72, 0)] },
      frontArm: { rot: [k(0, 0), k(0.28, -168, 'out'), k(0.38, -28, 'in'), k(0.54, -25), k(0.72, 0)], front: front(0.04, 0.68) },
      weapon: {
        aim: [k(0, 0), k(0.28, -70, 'out'), k(0.38, 112, 'in'), k(0.54, 112), k(0.72, 0)],
        slide: [k(0, 0), k(0.3, 0), k(0.38, 0.45, 'in'), k(0.58, 0.45), k(0.72, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.28, -140), k(0.38, 30), k(0.72, 0)] },
      backFore: { rot: [k(0, 0), k(0.28, -30), k(0.38, -10), k(0.72, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.28, -30), k(0.38, -14), k(0.72, 0)] },
      backLeg: { rot: [k(0, 0), k(0.28, 26), k(0.38, 14), k(0.72, 0)] }
    }
  },
  // Ni Cô Nga Mi, đòn thường kiểu 2: tay trái vẫn chắp, giơ kiếm vẽ một vòng tròn trên đầu rồi chĩa mũi kiếm ra trước.
  ni_co_nga_mi_circle: {
    duration: 0.74, loop: false, hit: 0.4, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.16, -6), k(0.4, -2), k(0.74, 0)] },
      torso: { rot: [k(0, 0), k(0.16, -8), k(0.4, 8, 'in'), k(0.56, 6), k(0.74, 0)] },
      head: { rot: [k(0, 0), k(0.16, -10), k(0.4, 8), k(0.74, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -150, 'out'), k(0.28, -150), k(0.4, -80, 'in'), k(0.56, -78), k(0.74, 0)], front: front(0.04, 0.7) },
      weapon: {
        aim: [k(0, 0), k(0.1, -60, 'out'), k(0.28, -60), k(0.4, 40, 'in'), k(0.56, 40), k(0.74, 0)],
        spin: [k(0, 0), k(0.1, 0), k(0.3, 360, 'linear'), k(0.74, 360)]
      },
      backArm: { rot: [k(0, 0), k(0.1, -45, 'out'), k(0.6, -45), k(0.74, 0)], front: front(0.06, 0.7) },
      backFore: { rot: [k(0, 0), k(0.1, -120, 'out'), k(0.6, -118), k(0.74, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.4, -10), k(0.74, 0)] },
      backLeg: { rot: [k(0, 0), k(0.4, 8), k(0.74, 0)] }
    }
  },
  // Ni Cô Nga Mi, đòn thường kiểu 3: nhún xoay người một vòng (tà áo bay), quay lại vẩy kiếm chéo ra trước.
  ni_co_nga_mi_twirl: {
    duration: 0.78, loop: false, hit: 0.42, lag: LAG,
    bones: {
      root: {
        sx: [k(0, 1), k(0.1, 1), k(0.19, -1), k(0.28, 1), k(0.78, 1)],
        x: [k(0, 0), k(0.42, 10, 'in'), k(0.78, 0)],
        y: [k(0, 0), k(0.1, 4), k(0.22, -12, 'out'), k(0.36, 0, 'in'), k(0.78, 0)]
      },
      torso: { rot: [k(0, 0), k(0.1, -6), k(0.3, -8), k(0.42, 10, 'in'), k(0.58, 8), k(0.78, 0)] },
      head: { rot: [k(0, 0), k(0.1, -6), k(0.42, 8), k(0.78, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -60, 'out'), k(0.28, -120), k(0.42, -60, 'in'), k(0.58, -58), k(0.78, 0)], front: front(0.04, 0.74) },
      weapon: { aim: [k(0, 0), k(0.1, -30), k(0.28, -50), k(0.42, 60, 'in'), k(0.58, 58), k(0.78, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, -45, 'out'), k(0.66, -45), k(0.78, 0)], front: front(0.06, 0.74) },
      backFore: { rot: [k(0, 0), k(0.1, -120, 'out'), k(0.66, -118), k(0.78, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.22, -20), k(0.42, -12), k(0.78, 0)] },
      backLeg: { rot: [k(0, 0), k(0.22, 10), k(0.42, 8), k(0.78, 0)] }
    }
  },
  // Kiếm Thánh Về Hưu, đòn thường kiểu 2: tay kia chắp sau lưng, rụt về rồi chọc kiếm gỗ thẳng tới một cái, lắc đầu.
  kiem_thanh_ve_huu_poke: {
    duration: 0.7, loop: false, hit: 0.36, lag: { head: 0.05, backFore: 0.04 },
    bones: {
      root: { x: [k(0, 0), k(0.2, -8, 'out'), k(0.36, 18, 'in'), k(0.52, 14), k(0.7, 0)] },
      torso: { rot: [k(0, 0), k(0.2, -4), k(0.36, 16, 'in'), k(0.52, 12), k(0.7, 0)] },
      head: { rot: [k(0, 0), k(0.2, -6), k(0.36, 6), k(0.52, -4), k(0.6, 4), k(0.7, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, 25, 'out'), k(0.36, -30, 'in'), k(0.52, -26), k(0.7, 0)], front: front(0.04, 0.66) },
      weapon: {
        aim: [k(0, 0), k(0.2, 72, 'out'), k(0.36, 84, 'in'), k(0.52, 84), k(0.7, 0)],
        slide: [k(0, 0), k(0.2, 0), k(0.36, 0.25, 'in'), k(0.52, 0.25), k(0.7, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.1, 38, 'out'), k(0.62, 38), k(0.7, 0)] },
      backFore: { bend: [k(0, 0), k(0.1, -105, 'out'), k(0.62, -105), k(0.7, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.36, -20), k(0.7, 0)] },
      backLeg: { rot: [k(0, 0), k(0.36, 14), k(0.7, 0)] }
    }
  },
  // Kiếm Thánh Về Hưu, đòn thường kiểu 3: xoay người một vòng thong thả, kiếm gỗ quét ngang theo, dừng đúng mốc chạm.
  kiem_thanh_ve_huu_sweep: {
    duration: 0.78, loop: false, hit: 0.4, lag: { head: 0.05, backFore: 0.04 },
    bones: {
      root: {
        sx: [k(0, 1), k(0.1, 1), k(0.2, -1), k(0.3, 1), k(0.78, 1)],
        x: [k(0, 0), k(0.4, 16, 'in'), k(0.58, 12), k(0.78, 0)],
        y: [k(0, 0), k(0.12, 6), k(0.4, 4), k(0.78, 0)]
      },
      torso: { rot: [k(0, 0), k(0.12, -8), k(0.4, 16, 'in'), k(0.58, 12), k(0.78, 0)] },
      head: { rot: [k(0, 0), k(0.12, -6), k(0.4, 8), k(0.6, -4), k(0.78, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, 30, 'out'), k(0.26, -40), k(0.4, -90, 'in'), k(0.56, -110), k(0.78, 0)], front: front(0.04, 0.74) },
      weapon: { aim: [k(0, 0), k(0.12, -90, 'out'), k(0.26, 40), k(0.4, 100, 'in'), k(0.56, 125), k(0.78, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, 38, 'out'), k(0.7, 38), k(0.78, 0)] },
      backFore: { bend: [k(0, 0), k(0.1, -105, 'out'), k(0.7, -105), k(0.78, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.26, -20), k(0.4, -26), k(0.78, 0)] },
      backLeg: { rot: [k(0, 0), k(0.26, 16), k(0.4, 20), k(0.78, 0)] }
    }
  },
  // Giáo Chủ Livestream, đòn thường kiểu 2: giơ gậy tự sướng lên cao rồi vuốt xuống chĩa thẳng điện thoại vào địch.
  giao_chu_livestream_swipe: {
    duration: 0.64, loop: false, hit: 0.34, lag: { head: 0.04, backFore: 0.03 },
    bones: {
      root: { x: [k(0, 0), k(0.16, -4), k(0.34, 10, 'in'), k(0.64, 0)], y: [k(0, 0), k(0.16, -6), k(0.34, 2), k(0.64, 0)] },
      torso: { rot: [k(0, 0), k(0.16, -10, 'out'), k(0.34, 12, 'in'), k(0.48, 8), k(0.64, 0)] },
      head: { rot: [k(0, 0), k(0.16, -12), k(0.34, 6), k(0.64, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, -150, 'out'), k(0.34, -92, 'in'), k(0.48, -88), k(0.64, 0)], front: front(0.04, 0.6) },
      weapon: { aim: [k(0, 0), k(0.16, -60, 'out'), k(0.34, 80, 'in'), k(0.48, 76), k(0.64, 0)] },
      backArm: { rot: [k(0, 0), k(0.16, -30), k(0.34, 30), k(0.64, 0)] },
      backFore: { bend: [k(0, 0), k(0.16, -60), k(0.34, -50), k(0.64, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.34, -12), k(0.64, 0)] }
    }
  },
  // Giáo Chủ Livestream, đòn thường kiểu 3: giơ máy xoay người một vòng quay toàn cảnh, dừng lại chĩa điện thoại vào địch.
  giao_chu_livestream_spin: {
    duration: 0.72, loop: false, hit: 0.38, lag: { head: 0.04, backFore: 0.03 },
    bones: {
      root: {
        sx: [k(0, 1), k(0.08, 1), k(0.17, -1), k(0.26, 1), k(0.72, 1)],
        x: [k(0, 0), k(0.38, 12, 'in'), k(0.72, 0)],
        y: [k(0, 0), k(0.1, 4), k(0.2, -10, 'out'), k(0.32, 0, 'in'), k(0.72, 0)]
      },
      torso: { rot: [k(0, 0), k(0.1, -6), k(0.38, 12, 'in'), k(0.54, 8), k(0.72, 0)] },
      head: { rot: [k(0, 0), k(0.1, -10), k(0.38, 6), k(0.72, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -108, 'out'), k(0.26, -104), k(0.38, -90, 'in'), k(0.54, -88), k(0.72, 0)], front: front(0.04, 0.68) },
      weapon: { aim: [k(0, 0), k(0.1, -45, 'out'), k(0.26, -40), k(0.38, 82, 'in'), k(0.54, 80), k(0.72, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, -115, 'out'), k(0.26, -110), k(0.38, 30), k(0.72, 0)] },
      backFore: { bend: [k(0, 0), k(0.1, -45), k(0.26, -48), k(0.38, -70), k(0.72, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -18), k(0.38, -14), k(0.72, 0)] },
      backLeg: { rot: [k(0, 0), k(0.38, 10), k(0.72, 0)] }
    }
  },
  // Lang Băm Giang Hồ, đòn thường kiểu 2: giơ gậy hồ lô lên rồi chúi miệng hồ lô vẩy thuốc thẳng về phía địch.
  lang_bam_giang_ho_sprinkle: {
    duration: 0.66, loop: false, hit: 0.34, lag: { head: 0.05, backFore: 0.04 },
    bones: {
      root: { x: [k(0, 0), k(0.18, -4), k(0.34, 12, 'in'), k(0.66, 0)] },
      torso: { rot: [k(0, 0), k(0.18, 14, 'out'), k(0.34, -6, 'in'), k(0.5, -6), k(0.66, 0)] },
      head: { rot: [k(0, 0), k(0.18, -10), k(0.34, 8), k(0.66, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, 34, 'out'), k(0.34, -82, 'in'), k(0.46, -102, 'out'), k(0.66, 0)], front: front(0.04, 0.62) },
      weapon: { aim: [k(0, 0), k(0.18, 126, 'out'), k(0.34, 62, 'in'), k(0.46, 30, 'out'), k(0.66, 0)] },
      backArm: { rot: [k(0, 0), k(0.18, 20), k(0.34, 40), k(0.66, 0)] },
      backFore: { bend: [k(0, 0), k(0.18, -60), k(0.34, -30), k(0.66, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.34, -16), k(0.66, 0)] },
      backLeg: { rot: [k(0, 0), k(0.34, 12), k(0.66, 0)] }
    }
  },
  // Lang Băm Giang Hồ, đòn thường kiểu 3: nhún xuống rồi bật nhẹ, tay kia ném vồng lọ thuốc từ dưới lên, tay vươn về địch.
  lang_bam_giang_ho_lob: {
    duration: 0.72, loop: false, hit: 0.38, lag: { head: 0.05, frontFore: 0.04 },
    bones: {
      root: {
        x: [k(0, 0), k(0.38, 10), k(0.72, 0)],
        y: [k(0, 0), k(0.14, 8, 'out'), k(0.3, -14, 'out'), k(0.38, -10), k(0.5, 0, 'in'), k(0.72, 0)],
        sy: [k(0, 1), k(0.14, 0.92), k(0.3, 1.04), k(0.5, 1), k(0.72, 1)]
      },
      torso: { rot: [k(0, 0), k(0.14, 16, 'out'), k(0.38, -10, 'in'), k(0.54, -6), k(0.72, 0)] },
      head: { rot: [k(0, 0), k(0.14, 10), k(0.38, -12), k(0.72, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, -10), k(0.38, -20), k(0.72, 0)] },
      weapon: { aim: [k(0, 0), k(0.14, 10), k(0.38, 16), k(0.72, 0)] },
      backArm: { rot: [k(0, 0), k(0.14, 60, 'out'), k(0.38, -85, 'in'), k(0.5, -80), k(0.72, 0)], front: front(0.2, 0.66) },
      backFore: { bend: [k(0, 0), k(0.14, -30), k(0.38, -10, 'in'), k(0.5, -15), k(0.72, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.14, -16), k(0.3, -24), k(0.5, -8), k(0.72, 0)] },
      backLeg: { rot: [k(0, 0), k(0.14, 14), k(0.3, 10), k(0.72, 0)] }
    }
  }
} satisfies Record<string, AnimDef>;
