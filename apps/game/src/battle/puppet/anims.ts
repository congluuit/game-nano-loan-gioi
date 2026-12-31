// Thư viện animation dùng chung cho mọi tướng (cùng bộ xương chibi, tay hai đoạn).
// Quy ước: nhân vật nhìn sang phải; rot dương là xoay theo chiều kim đồng hồ.
//   Bắp tay (frontArm, backArm) âm là vung ra trước, lên trên. Cẳng tay (frontFore, backFore) âm là gập khuỷu về trước;
//   cẳng tay không bao giờ quay dương (bẻ ngược khuỷu). Tay buông (backArm) thường là tay gần người xem, nằm trước bụng:
//   gập nó quá 35 độ là nắm đấm quét ngang bụng, trông như tay mọc từ bụng, nên giữ nhẹ (trừ lúc ăn cơm).
//   Vũ khí dương là mũi chúi về trước. Góc vũ khí nhìn thấy = bắp tay + cẳng tay + vũ khí.
//   Thân dương là đổ người về trước.
// Nắm vũ khí: nắm tay là ảnh phẳng, cán luôn lệch cẳng tay đúng góc nắm của art gốc, chỉ bẻ thêm được bằng cổ
//   tay (tối đa 40 độ, runtime kẹp cứng). Đòn có vũ khí khai báo hướng cán bằng kênh aim của weapon (độ so với lúc nghỉ,
//   tính theo thân) và góc vai bằng rot của frontArm; runtime tự đặt cẳng tay cho từng tướng. Hệ quả cần nhớ khi viết đòn:
//   tay duỗi ra trước thì cán dựng đứng; muốn cán nằm ngang chĩa tới (đâm, mốc chạm của chém) thì tay thõng xuống, đà đòn
//   nằm ở người lao tới; giơ tay quá đầu thì cán ngả ngang ra sau. Bản cũ cộng 150 đến 190 độ cho vũ khí nên cán xuyên ngang
//   hoặc ló ngược qua nắm tay, mỗi tướng một kiểu vì độ gập khuỷu lúc nghỉ khác nhau (-29 đến -143 độ).
// Hai tay: rig twoHand (kích, cào, tre, rìu, gậy) có grip2 trong đòn thì tay sau nắm lên cán dưới tay cầm. Tay kia chỉ nắm vào
//   từ lúc vung xuống: nắm từ lúc giơ quá đầu thì cánh tay gần người xem che ngang mặt.
// Đòn đánh theo ba nhịp lấy đà, ra đòn, thu đòn; hit là thời điểm chạm mục tiêu để trận co giãn animation cho khớp sim.
// Kênh front đưa tay cầm vũ khí lên trên cùng trong lúc ra đòn (tướng có tay khuất sau bụng lúc nghỉ vẫn thấy đòn).
// Kênh slide của weapon trượt tay xuống đuôi cán khi đâm và giơ cao, để đuôi cán dài (rễ tre Thánh Gióng) không quét
// ngang mặt. Đơn vị là phần cán dưới nắm tay nên tướng cán ngắn (Lữ Bố) gần như không đổi.
// Ba animation sweep, feast, uproot là động tác tuyệt kỹ riêng của Lữ Bố, Trư Bát Giới, Thánh Gióng, gán qua
// battle/vfx/skills.json (không sửa dữ liệu tướng). point, fan, cry là đòn riêng của Chu Du, Gia Cát Lượng, Lưu Bị, gán
// cùng cách.
// Đồng bộ: tools/rig/build_rig.py có bảng POSES lấy góc từ đây (luồng rig cập nhật mục việc còn lại).
// Muốn tướng nào khác biệt thì thêm animation mới rồi gán qua trường anim của chiêu, không sửa bản chung.
// Từ: bộ lõi ở file này, đòn riêng từng tướng ở puppet/anims/<phe>.ts (task VFX của phe đó),
// ANIMS gộp cả hai. Hàm viết khóa (k, front, LAG) ở animKit.ts.
// Kênh (chi tiết ở types.ts): spin quay vũ khí trọn vòng quanh nắm tay (cán dài tự trượt tay vào giữa cán lúc quay,
//   tay kia tự nhả); bend đặt góc khuỷu tuyệt đối (đấm thẳng tay ở mọi tướng); root sx 1 xuống -1 rồi về 1 là giả xoay
//   người; flipKeys (animKit) lộn quanh tâm thân.
import type { AnimDef } from './types';
import { flipKeys, front, k, LAG } from './animKit';
import { levelThrusts, smoothAnims } from './motion';
import { TAMQUOC_ANIMS } from './anims/tamquoc';
import { THANMA_ANIMS } from './anims/thanma';
import { LUONGSON_ANIMS } from './anims/luongson';
import { GIANGHO_ANIMS } from './anims/giangho';
import { DATVIET_ANIMS } from './anims/datviet';
import { MONSTER_ANIMS, MONSTER_IDLES } from './anims/monsters';
import { FLOW_ANIMS } from './anims/flow';
import { CHORE_ANIMS } from './anims/chores';
import { buildEncores } from './anims/encore';
import type { EncoreName } from './anims/encore';

const CORE = {
  idle: {
    duration: 1.6, loop: true,
    lag: { head: 0.12, frontFore: 0.1, backFore: 0.14, weapon: 0.16 },
    bones: {
      torso: { y: [k(0, 0), k(0.8, -4), k(1.6, 0)], sy: [k(0, 1), k(0.8, 1.035), k(1.6, 1)] },
      head: { rot: [k(0, -2), k(0.8, 2), k(1.6, -2)], y: [k(0, 0), k(0.8, -2), k(1.6, 0)] },
      frontArm: { rot: [k(0, 3), k(0.8, -3), k(1.6, 3)] },
      frontFore: { rot: [k(0, 2), k(0.8, -4), k(1.6, 2)] },
      backArm: { rot: [k(0, -3), k(0.8, 4), k(1.6, -3)] },
      backFore: { rot: [k(0, -2), k(0.8, -6), k(1.6, -2)] },
      weapon: { rot: [k(0, 0), k(0.8, 3), k(1.6, 0)] }
    }
  },
  run: {
    duration: 0.42, loop: true,
    lag: { head: 0.04, frontFore: 0.04, backFore: 0.04, weapon: 0.05 },
    bones: {
      root: { y: [k(0, 0), k(0.105, -10), k(0.21, 0), k(0.315, -10), k(0.42, 0)] },
      torso: { rot: [k(0, 9), k(0.42, 9)] },
      head: { rot: [k(0, -6), k(0.42, -6)] },
      frontLeg: { rot: [k(0, -30), k(0.21, 30), k(0.42, -30)] },
      backLeg: { rot: [k(0, 30), k(0.21, -30), k(0.42, 30)] },
      frontArm: { rot: [k(0, 25), k(0.21, -20), k(0.42, 25)] },
      frontFore: { rot: [k(0, -35), k(0.21, -55), k(0.42, -35)] },
      backArm: { rot: [k(0, -30), k(0.21, 30), k(0.42, -30)] },
      backFore: { rot: [k(0, -35), k(0.21, -15), k(0.42, -35)] },
      weapon: { rot: [k(0, 30), k(0.42, 30)] }
    }
  },
  // Chém chéo: giơ vũ khí lên vai cho cán ngả ra sau đầu, quét xuống trước, cán nằm ngang hơi chúi ở mốc chạm. Đòn thường
  // của kiếm, kích, đao. Rig twoHand (kích, rìu, gậy) chém bằng hai tay.
  slash: {
    duration: 0.55, loop: false, hit: 0.22, lag: LAG,
    grip2: [k(0, 0), k(0.12, 0), k(0.17, 1), k(0.4, 1), k(0.55, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.12, -6), k(0.22, 12, 'in'), k(0.55, 0)] },
      torso: { rot: [k(0, 0), k(0.12, -9, 'out'), k(0.22, 13, 'in'), k(0.55, 0)] },
      head: { rot: [k(0, 0), k(0.12, -6), k(0.22, 8), k(0.55, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -140, 'out'), k(0.22, -20, 'in'), k(0.34, 0), k(0.55, 0)], front: front(0.05, 0.5) },
      weapon: { aim: [k(0, 0), k(0.12, -95, 'out'), k(0.22, 110, 'in'), k(0.34, 130), k(0.55, 0)] },
      backArm: { rot: [k(0, 0), k(0.12, 25), k(0.22, -30), k(0.55, 0)] },
      backFore: { rot: [k(0, 0), k(0.12, -25), k(0.22, -10), k(0.55, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.22, -14), k(0.55, 0)] },
      backLeg: { rot: [k(0, 0), k(0.22, 12), k(0.55, 0)] }
    }
  },
  // Bổ dọc: nhảy nhẹ, giơ cao quá đầu cho cán thõng ra sau lưng, bổ qua đỉnh đầu xuống trước. Đòn nặng (cào, búa, chùy).
  chop: {
    duration: 0.7, loop: false, hit: 0.36, lag: LAG,
    grip2: [k(0, 0), k(0.26, 0), k(0.31, 1), k(0.55, 1), k(0.7, 0)],
    bones: {
      root: { y: [k(0, 0), k(0.26, -22, 'out'), k(0.36, 0, 'in'), k(0.7, 0)], x: [k(0, 0), k(0.36, 14, 'in'), k(0.7, 0)] },
      torso: { rot: [k(0, 0), k(0.26, -12, 'out'), k(0.36, 18, 'in'), k(0.5, 14), k(0.7, 0)] },
      head: { rot: [k(0, 0), k(0.26, -10), k(0.36, 10), k(0.7, 0)] },
      frontArm: { rot: [k(0, 0), k(0.26, -165, 'out'), k(0.36, -30, 'in'), k(0.5, -25), k(0.7, 0)], front: front(0.06, 0.64) },
      weapon: { aim: [k(0, 0), k(0.26, -110, 'out'), k(0.36, 100, 'in'), k(0.5, 105), k(0.7, 0)] },
      backArm: { rot: [k(0, 0), k(0.26, -40), k(0.36, 20), k(0.7, 0)] },
      backFore: { rot: [k(0, 0), k(0.26, -30), k(0.36, -10), k(0.7, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.26, -18), k(0.36, -10), k(0.7, 0)] },
      backLeg: { rot: [k(0, 0), k(0.26, 18), k(0.36, 10), k(0.7, 0)] }
    }
  },
  // Đâm thẳng: rút về sau rồi lao người tới, cán nằm ngang chĩa vào địch, vũ khí trượt tới trong tay ở mốc chạm. Giáo, gậy,
  // dao. Tay cầm thõng xuống để cán nằm ngang (nắm tay dựng đứng thì cán vuông góc cẳng tay), đà đâm nằm ở người lao tới.
  thrust: {
    duration: 0.5, loop: false, hit: 0.22, lag: LAG,
    grip2: [k(0, 0), k(0.06, 1), k(0.4, 1), k(0.5, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.14, -8, 'out'), k(0.22, 18, 'in'), k(0.5, 0)] },
      torso: { rot: [k(0, 0), k(0.14, -7), k(0.22, 11, 'in'), k(0.5, 0)] },
      head: { rot: [k(0, 0), k(0.14, -4), k(0.22, 6), k(0.5, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, 25, 'out'), k(0.22, -30, 'in'), k(0.34, -25), k(0.5, 0)], front: front(0.04, 0.46) },
      weapon: {
        aim: [k(0, 0), k(0.14, 75, 'out'), k(0.22, 88, 'in'), k(0.34, 88), k(0.5, 0)],
        slide: [k(0, 0), k(0.14, 0), k(0.22, 0.3, 'in'), k(0.36, 0.3), k(0.5, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.14, -30), k(0.22, 30), k(0.5, 0)] },
      backFore: { rot: [k(0, 0), k(0.14, -30), k(0.22, -15), k(0.5, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.22, -22), k(0.5, 0)] },
      backLeg: { rot: [k(0, 0), k(0.22, 18), k(0.5, 0)] }
    }
  },
  // Đập đất: bật cao, giơ vũ khí quá đầu cho cán thõng sau lưng, nện xuống trước lúc tiếp đất. Tuyệt kỹ diện rộng của tướng
  // to con. Tay trượt xuống nửa phần cán dưới nắm (slide 0,5): cán dài vung xa hơn mà tay kia vẫn còn chỗ nắm.
  smash: {
    duration: 0.95, loop: false, hit: 0.5, lag: LAG,
    grip2: [k(0, 0), k(0.32, 0), k(0.4, 1), k(0.8, 1), k(0.95, 0)],
    bones: {
      root: { y: [k(0, 0), k(0.1, 8, 'out'), k(0.32, -60, 'out'), k(0.5, 4, 'in'), k(0.6, 0), k(0.95, 0)], sy: [k(0, 1), k(0.1, 0.9), k(0.32, 1.06), k(0.5, 0.88, 'in'), k(0.62, 1), k(0.95, 1)] },
      torso: { rot: [k(0, 0), k(0.32, -16, 'out'), k(0.5, 22, 'in'), k(0.7, 16), k(0.95, 0)] },
      head: { rot: [k(0, 0), k(0.32, -12), k(0.5, 12), k(0.95, 0)] },
      frontArm: { rot: [k(0, 0), k(0.32, -170, 'out'), k(0.5, -25, 'in'), k(0.7, -25), k(0.95, 0)], front: front(0.06, 0.9) },
      weapon: {
        aim: [k(0, 0), k(0.32, -120, 'out'), k(0.5, 115, 'in'), k(0.7, 115), k(0.95, 0)],
        slide: [k(0, 0), k(0.12, 0.5), k(0.75, 0.5), k(0.95, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.32, -150), k(0.5, 30), k(0.95, 0)] },
      backFore: { rot: [k(0, 0), k(0.32, -30), k(0.5, -10), k(0.95, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.32, -30), k(0.5, -12), k(0.95, 0)] },
      backLeg: { rot: [k(0, 0), k(0.32, 26), k(0.5, 14), k(0.95, 0)] }
    }
  },
  // Niệm chú: hai tay đưa ra trước, người ngả sau, giữ một nhịp rồi phóng. Tay cầm duỗi thẳng ra trước nên vũ khí dựng đứng,
  // ngả tới một chút lúc phóng.
  cast: {
    duration: 0.65, loop: false, hit: 0.3, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.15, -8), k(0.3, -4), k(0.65, 0)] },
      torso: { rot: [k(0, 0), k(0.15, -8), k(0.3, 6, 'in'), k(0.65, 0)] },
      head: { rot: [k(0, 0), k(0.15, -12), k(0.3, 4), k(0.65, 0)] },
      frontArm: { rot: [k(0, 0), k(0.15, -120, 'out'), k(0.3, -85, 'in'), k(0.45, -90), k(0.65, 0)], front: front(0.04, 0.6) },
      weapon: { aim: [k(0, 0), k(0.15, -25), k(0.3, 15, 'in'), k(0.45, 10), k(0.65, 0)] },
      backArm: { rot: [k(0, 0), k(0.15, -100, 'out'), k(0.3, -70), k(0.65, 0)] },
      backFore: { rot: [k(0, 0), k(0.15, -30), k(0.3, -10), k(0.65, 0)] }
    }
  },
  // Ném, phóng đạn: kéo tay ra sau rồi vung tới, thả ở đỉnh vung. Vũ khí vẫn trong tay, mũi chéo lên về phía địch lúc thả.
  shoot: {
    duration: 0.5, loop: false, hit: 0.2, lag: LAG,
    bones: {
      torso: { rot: [k(0, 0), k(0.12, -10), k(0.2, 12, 'in'), k(0.5, 0)] },
      head: { rot: [k(0, 0), k(0.12, -6), k(0.2, 4), k(0.5, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, 50, 'out'), k(0.2, -110, 'in'), k(0.3, -100), k(0.5, 0)], front: front(0.04, 0.46) },
      weapon: { aim: [k(0, 0), k(0.12, -50, 'out'), k(0.2, 40, 'in'), k(0.3, 30), k(0.5, 0)] },
      backArm: { rot: [k(0, 0), k(0.12, -70), k(0.2, 30), k(0.5, 0)] },
      backFore: { rot: [k(0, 0), k(0.12, -25), k(0.2, -10), k(0.5, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -12), k(0.5, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 10), k(0.5, 0)] }
    }
  },
  // Ban phước, hồi máu: dang hai tay lên trời, nhún người. Tay cầm giơ cao nên vũ khí ngả ra sau đầu (nắm tay dựng đứng
  // thì cán vuông góc cẳng tay).
  bless: {
    duration: 0.8, loop: false, hit: 0.35, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.2, -14, 'out'), k(0.35, -6), k(0.8, 0)] },
      torso: { rot: [k(0, 0), k(0.2, -10), k(0.6, -6), k(0.8, 0)] },
      head: { rot: [k(0, 0), k(0.2, -16), k(0.6, -12), k(0.8, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, -160, 'out'), k(0.6, -150), k(0.8, 0)], front: front(0.04, 0.76) },
      weapon: { aim: [k(0, 0), k(0.2, -40), k(0.6, -35), k(0.8, 0)] },
      // Tay buông giơ lên qua phía trước như tay cầm (âm là ra trước, lên trên). Bản cũ để +150: tay vòng ra sau lưng rồi lên
      // trời, vai người không xoay được như vậy (người dùng soát: giơ không đúng chiều).
      backArm: { rot: [k(0, 0), k(0.2, -138, 'out'), k(0.6, -128), k(0.8, 0)] },
      backFore: { rot: [k(0, 0), k(0.2, -26), k(0.6, -18), k(0.8, 0)] }
    }
  },
  // Ăn cơm lấy sức (Thánh Gióng lượt đầu): đưa tay không cầm vũ khí ra trước, lên miệng hai lần, gật gù.
  eat: {
    duration: 1.1, loop: false, lag: { head: 0.05 },
    bones: {
      torso: { rot: [k(0, 0), k(0.2, 4), k(0.9, 4), k(1.1, 0)] },
      head: { rot: [k(0, 0), k(0.25, 6), k(0.4, -4), k(0.6, 6), k(0.75, -4), k(1.1, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, -55), k(0.35, -35), k(0.5, -55), k(0.7, -35), k(0.85, -55), k(1.1, 0)], front: front(0.1, 1.0) },
      backFore: { rot: [k(0, 0), k(0.2, -120), k(0.35, -90), k(0.5, -125), k(0.7, -90), k(0.85, -120), k(1.1, 0)] }
    }
  },
  // Tuyệt kỹ Lữ Bố: quét ngang một vòng bằng hai tay. Cutout 2D không xoay được trong chiều sâu nên giả bằng co cán (sy):
  // kích ngả ra sau, quay về phía người xem (ngắn lại), rồi duỗi dài ra trước đúng mốc chạm, quét tiếp xuống trước.
  sweep: {
    duration: 0.95, loop: false, hit: 0.42, lag: LAG,
    grip2: [k(0, 0), k(0.08, 1), k(0.8, 1), k(0.95, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.22, -12, 'out'), k(0.42, 26, 'in'), k(0.6, 20), k(0.95, 0)], sy: [k(0, 1), k(0.22, 0.93), k(0.42, 1.04), k(0.95, 1)] },
      torso: { rot: [k(0, 0), k(0.22, -14, 'out'), k(0.42, 16, 'in'), k(0.6, 20), k(0.95, 0)], sx: [k(0, 1), k(0.22, 0.9), k(0.42, 1.06), k(0.6, 0.94), k(0.95, 1)] },
      head: { rot: [k(0, 0), k(0.22, -8), k(0.42, 10), k(0.95, 0)] },
      frontArm: { rot: [k(0, 0), k(0.22, 30, 'out'), k(0.34, -20, 'in'), k(0.42, -30, 'linear'), k(0.6, -10), k(0.95, 0)], front: front(0.05, 0.9) },
      weapon: {
        aim: [k(0, 0), k(0.22, -100, 'out'), k(0.34, -10, 'in'), k(0.42, 90, 'linear'), k(0.6, 135), k(0.95, 0)],
        sy: [k(0, 1), k(0.22, 1), k(0.34, 0.45, 'in'), k(0.42, 1.12, 'out'), k(0.6, 0.6), k(0.95, 1)],
        slide: [k(0, 0), k(0.15, 0.35), k(0.75, 0.35), k(0.95, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.22, -50), k(0.42, 40), k(0.95, 0)] },
      backFore: { rot: [k(0, 0), k(0.22, -30), k(0.42, -10), k(0.95, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.22, 10), k(0.42, -26), k(0.95, 0)] },
      backLeg: { rot: [k(0, 0), k(0.22, -8), k(0.42, 20), k(0.95, 0)] }
    }
  },
  // Tuyệt kỹ Trư Bát Giới: nhún bụng lấy đà, bật cao giơ cào qua đầu, rơi xuống nện đất bằng hai tay (bẹp người), bụng nảy
  // hai nhịp.
  feast: {
    duration: 1.05, loop: false, hit: 0.5, lag: LAG,
    grip2: [k(0, 0), k(0.4, 0), k(0.47, 1), k(0.85, 1), k(1.05, 0)],
    bones: {
      root: {
        y: [k(0, 0), k(0.14, 10, 'out'), k(0.34, -86, 'out'), k(0.5, 6, 'in'), k(0.64, -14, 'out'), k(0.78, 0, 'in'), k(1.05, 0)],
        sy: [k(0, 1), k(0.14, 0.82), k(0.3, 1.14), k(0.5, 0.74, 'in'), k(0.64, 1.1), k(0.78, 0.92), k(0.9, 1.03), k(1.05, 1)],
        sx: [k(0, 1), k(0.14, 1.12), k(0.3, 0.92), k(0.5, 1.2, 'in'), k(0.64, 0.94), k(0.78, 1.05), k(1.05, 1)]
      },
      torso: { rot: [k(0, 0), k(0.14, -8), k(0.34, -18, 'out'), k(0.5, 24, 'in'), k(0.7, 14), k(1.05, 0)], sy: [k(0, 1), k(0.14, 0.92), k(0.34, 1.08), k(0.5, 0.9), k(0.66, 1.06), k(1.05, 1)] },
      head: { rot: [k(0, 0), k(0.14, 8), k(0.34, -16), k(0.5, 14), k(0.66, -6), k(1.05, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, 20), k(0.34, -175, 'out'), k(0.5, -12, 'in'), k(0.72, -15), k(1.05, 0)], front: front(0.06, 1.0) },
      weapon: {
        aim: [k(0, 0), k(0.14, 10), k(0.34, -115, 'out'), k(0.5, 118, 'in'), k(0.72, 116), k(1.05, 0)],
        slide: [k(0, 0), k(0.14, 0.4), k(0.8, 0.4), k(1.05, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.14, 30), k(0.34, -160), k(0.5, 40), k(0.66, 10), k(1.05, 0)] },
      backFore: { rot: [k(0, 0), k(0.14, -20), k(0.34, -30), k(0.5, -10), k(1.05, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.14, -8), k(0.34, -34), k(0.5, -16), k(0.7, 0), k(1.05, 0)] },
      backLeg: { rot: [k(0, 0), k(0.14, 8), k(0.34, 30), k(0.5, 18), k(0.7, 0), k(1.05, 0)] }
    }
  },
  // Tuyệt kỹ Thánh Gióng: khom người nắm gốc tre, giật bật lên khỏi đất, vung qua đầu ra sau, nện chéo xuống đất phía
  // trước theo hướng cột địch. Tay trượt xuống gần gốc tre (slide 0,62) nên bụi rễ ở ngay dưới hai nắm tay, không che mặt;
  // trượt hẳn xuống gốc (0,92 như bản cũ) thì tay kia không còn chỗ nắm.
  uproot: {
    duration: 1.0, loop: false, hit: 0.5, lag: LAG,
    grip2: [k(0, 0), k(0.38, 0), k(0.45, 1), k(0.85, 1), k(1.0, 0)],
    bones: {
      root: { y: [k(0, 0), k(0.14, 14, 'out'), k(0.34, -54, 'out'), k(0.5, 4, 'in'), k(0.62, 0), k(1.0, 0)], x: [k(0, 0), k(0.14, -8), k(0.5, 22, 'in'), k(0.75, 14), k(1.0, 0)], sy: [k(0, 1), k(0.14, 0.84), k(0.3, 1.1), k(0.5, 0.86, 'in'), k(0.64, 1.02), k(1.0, 1)] },
      torso: { rot: [k(0, 0), k(0.14, 24, 'out'), k(0.34, -16, 'out'), k(0.5, 26, 'in'), k(0.72, 18), k(1.0, 0)] },
      head: { rot: [k(0, 0), k(0.14, 10), k(0.34, -14), k(0.5, 12), k(1.0, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, -20, 'out'), k(0.34, -175, 'out'), k(0.5, -35, 'in'), k(0.72, -35), k(1.0, 0)], front: front(0.04, 0.95) },
      weapon: {
        aim: [k(0, 0), k(0.14, 25, 'out'), k(0.34, -115, 'out'), k(0.5, 120, 'in'), k(0.72, 118), k(1.0, 0)],
        slide: [k(0, 0), k(0.1, 0.62), k(0.82, 0.62), k(1.0, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.14, -40), k(0.34, -150), k(0.5, 30), k(1.0, 0)] },
      backFore: { rot: [k(0, 0), k(0.14, -40), k(0.34, -30), k(0.5, -10), k(1.0, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.14, -20), k(0.34, -30), k(0.5, -20), k(1.0, 0)] },
      backLeg: { rot: [k(0, 0), k(0.14, 20), k(0.34, 24), k(0.5, 16), k(1.0, 0)] }
    }
  },
  // Kiếm, quạt cầm trong nắm tay ló ra phía ngón cái, lệch cẳng tay một góc cố định (kiếm Chu Du -115 độ, quạt Gia Cát
  // Lượng -66 độ). Cutout 2D không lật được nắm tay, nên khóa weapon ở hai animation dưới chỉ là độ bẻ cổ tay (tối đa 40 độ);
  // xoay vũ khí 165 đến 180 độ như thrust thì vũ khí xuyên ngược qua nắm tay, ló ra phía ngón út. Hướng mũi kiếm, đầu quạt
  // đặt bằng bắp tay và cẳng tay: chĩa được từ sau lưng ra tới chéo lên phía trước, nên mốc chạm chĩa chéo lên về phía địch.
  // Cẳng tay quay dương ở đây là duỗi bớt khuỷu: lúc nghỉ hai tướng này đã gập khuỷu 48 và 94 độ.
  // Đòn thường Chu Du (Hỏa Tiễn): dựng kiếm ngả ra sau vai, vung mũi kiếm ra trước, dừng chéo lên 60 độ chĩa vào địch đúng
  // mốc chạm, giữ một nhịp cho cầu lửa rời mũi kiếm. shoot để kiếm dựng đứng nên lửa bay lên trời.
  point: {
    duration: 0.5, loop: false, hit: 0.22, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.12, -5, 'out'), k(0.22, 10, 'in'), k(0.36, 8), k(0.5, 0)] },
      torso: { rot: [k(0, 0), k(0.12, -8, 'out'), k(0.22, 12, 'in'), k(0.36, 9), k(0.5, 0)] },
      head: { rot: [k(0, 0), k(0.12, -5), k(0.22, 6), k(0.5, 0)] },
      // Không dùng kênh front: bắp tay Chu Du nằm dưới giáp vai, đưa lên trên thân là lộ đầu tay áo; nắm tay và kiếm vốn vẽ
      // trên cùng.
      frontArm: { rot: [k(0, 0), k(0.12, 3, 'out'), k(0.22, -27, 'in'), k(0.36, -24), k(0.5, 0)] },
      frontFore: { rot: [k(0, 0), k(0.12, -42, 'out'), k(0.22, 33, 'in'), k(0.36, 30), k(0.5, 0)] },
      weapon: { rot: [k(0, 0), k(0.12, 0, 'out'), k(0.22, 40, 'in'), k(0.36, 38), k(0.5, 0)] },
      backArm: { rot: [k(0, 0), k(0.12, -25), k(0.22, 28), k(0.5, 0)] },
      backFore: { rot: [k(0, 0), k(0.12, -20), k(0.22, -15), k(0.5, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.22, -14), k(0.5, 0)] },
      backLeg: { rot: [k(0, 0), k(0.22, 10), k(0.5, 0)] }
    }
  },
  // Đòn thường và tuyệt kỹ Gia Cát Lượng: giơ quạt lên vai cho chùm lông ngả ra sau đầu, vươn tay phẩy quạt ra trước, chùm
  // lông chéo lên 70 độ về phía địch ở mốc chạm, phẩy thêm hai nhịp nhỏ bằng cổ tay (gió tới thật). cast để quạt dựng sát
  // mặt, đọc như giơ quạt. Tay buông chỉ khép nhẹ: nó vẽ trước bụng nên gập nhiều là nắm đấm quét ngang bụng.
  fan: {
    duration: 0.75, loop: false, hit: 0.32, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.14, -6), k(0.32, -2), k(0.75, 0)] },
      torso: { rot: [k(0, 0), k(0.14, -10, 'out'), k(0.32, 8, 'in'), k(0.5, 5), k(0.75, 0)] },
      head: { rot: [k(0, 0), k(0.14, -8), k(0.32, 5), k(0.75, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, -1, 'out'), k(0.32, -40, 'in'), k(0.5, -36), k(0.75, 0)], front: front(0.04, 0.7) },
      frontFore: { rot: [k(0, 0), k(0.14, -26, 'out'), k(0.32, 49, 'in'), k(0.5, 45), k(0.75, 0)] },
      weapon: { rot: [k(0, 0), k(0.14, -20, 'out'), k(0.32, 40, 'in'), k(0.42, 40), k(0.5, 15), k(0.58, 38), k(0.66, 18), k(0.75, 0)] },
      backArm: { rot: [k(0, 0), k(0.14, 12), k(0.32, 22), k(0.75, 0)] },
      backFore: { rot: [k(0, 0), k(0.14, -18), k(0.32, -28), k(0.75, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.32, -8), k(0.75, 0)] },
      backLeg: { rot: [k(0, 0), k(0.32, 6), k(0.75, 0)] }
    }
  },
  // Đòn thường Lưu Bị (Lau Nước Mắt): hai nắm đấm đưa lên dụi mắt, đầu lắc, vai nấc ba nhịp, rồi buông tay dang ra đúng mốc
  // chạm (sóng hồi máu tỏa ra). Lưu Bị tay không nên không có góc vũ khí; kênh front đưa cả hai tay lên trên đầu.
  cry: {
    duration: 0.85, loop: false, hit: 0.52,
    lag: { head: 0.04, frontFore: 0.03, backFore: 0.05 },
    bones: {
      root: { y: [k(0, 0), k(0.12, -4), k(0.2, 0), k(0.3, -4), k(0.4, 0), k(0.52, -10, 'out'), k(0.85, 0)] },
      torso: {
        rot: [k(0, 0), k(0.12, 6), k(0.44, 6), k(0.52, -8, 'out'), k(0.7, -4), k(0.85, 0)],
        sy: [k(0, 1), k(0.12, 0.97), k(0.2, 1.02), k(0.3, 0.97), k(0.4, 1.02), k(0.52, 1.04), k(0.85, 1)]
      },
      head: { rot: [k(0, 0), k(0.12, 6), k(0.2, -2), k(0.28, 8), k(0.36, -2), k(0.44, 7), k(0.52, -12, 'out'), k(0.7, -8), k(0.85, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -45, 'out'), k(0.44, -42), k(0.52, -75, 'out'), k(0.7, -65), k(0.85, 0)], front: front(0.06, 0.8) },
      frontFore: { rot: [k(0, 0), k(0.12, -125, 'out'), k(0.2, -112), k(0.28, -128), k(0.36, -112), k(0.44, -125), k(0.52, -15, 'out'), k(0.85, 0)] },
      backArm: { rot: [k(0, 0), k(0.12, -50, 'out'), k(0.44, -48), k(0.52, 40, 'out'), k(0.7, 32), k(0.85, 0)], front: front(0.06, 0.5) },
      backFore: { rot: [k(0, 0), k(0.12, -125, 'out'), k(0.2, -135), k(0.28, -118), k(0.36, -135), k(0.44, -122), k(0.52, -15, 'out'), k(0.85, 0)] }
    }
  },
  // Bộ lõi (PLANNED_CORE_ANIMS)
  // Đòn thường của sim lấy đà 0,25 giây, tuyệt kỹ 0,5: trận co giãn cho mốc chạm trùng lúc đó, nên đòn có nhiều nhịp trước
  // mốc chạm (twirl, spin_staff, combo3, backflip) hợp với tuyệt kỹ hoặc chiêu có cast dài; dùng cho đòn thường thì chạy
  // nhanh gấp hai, ba lần.
  // Xoay thương: đưa giáo ra trước ngực, quay hai vòng (runtime tự trượt tay vào giữa cán lúc quay), rút về rồi đâm thẳng
  // như thrust. Tay kia nhả cán lúc quay (runtime tự nhả), nắm lại khi đâm.
  twirl: {
    duration: 0.9, loop: false, hit: 0.58, lag: LAG,
    grip2: [k(0, 0), k(0.42, 0), k(0.48, 1), k(0.8, 1), k(0.9, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.08, 4), k(0.4, 4), k(0.48, -8, 'out'), k(0.58, 20, 'in'), k(0.72, 16), k(0.9, 0)],
        y: [k(0, 0), k(0.12, -5), k(0.2, 0), k(0.28, -5), k(0.36, 0), k(0.9, 0)]
      },
      torso: { rot: [k(0, 0), k(0.08, -5), k(0.4, -4), k(0.48, -8), k(0.58, 12, 'in'), k(0.72, 9), k(0.9, 0)] },
      head: { rot: [k(0, 0), k(0.08, -4), k(0.4, -4), k(0.48, -5), k(0.58, 6), k(0.9, 0)] },
      frontArm: { rot: [k(0, 0), k(0.08, -72, 'out'), k(0.4, -66), k(0.48, 25, 'out'), k(0.58, -30, 'in'), k(0.72, -25), k(0.9, 0)], front: front(0.03, 0.86) },
      weapon: {
        aim: [k(0, 0), k(0.08, 0), k(0.4, 0), k(0.48, 75, 'out'), k(0.58, 88, 'in'), k(0.72, 88), k(0.9, 0)],
        spin: [k(0, 0), k(0.08, 0), k(0.13, 50, 'in'), k(0.35, 670, 'linear'), k(0.4, 720, 'out')],
        slide: [k(0, 0), k(0.48, 0), k(0.58, 0.3, 'in'), k(0.74, 0.3), k(0.9, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.08, -35), k(0.4, -30), k(0.48, -30), k(0.58, 30), k(0.9, 0)] },
      backFore: { rot: [k(0, 0), k(0.08, -20), k(0.48, -30), k(0.58, -15), k(0.9, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.08, -8), k(0.4, -8), k(0.58, -22), k(0.9, 0)] },
      backLeg: { rot: [k(0, 0), k(0.08, 6), k(0.4, 6), k(0.58, 18), k(0.9, 0)] }
    }
  },
  // Múa gậy: giơ gậy lên đầu, quay tít hai vòng quanh giữa cán trên đầu (người nhún theo), vung cao rồi nện xuống
  // trước mặt như smash.
  spin_staff: {
    duration: 1.0, loop: false, hit: 0.64, lag: LAG,
    grip2: [k(0, 0), k(0.5, 0), k(0.56, 1), k(0.86, 1), k(1.0, 0)],
    bones: {
      root: {
        y: [k(0, 0), k(0.08, 4), k(0.18, -8), k(0.28, 0), k(0.38, -8), k(0.46, 2), k(0.54, -30, 'out'), k(0.64, 4, 'in'), k(0.74, 0), k(1.0, 0)],
        x: [k(0, 0), k(0.46, 0), k(0.64, 14, 'in'), k(1.0, 0)],
        sy: [k(0, 1), k(0.46, 0.94), k(0.54, 1.05), k(0.64, 0.88, 'in'), k(0.76, 1), k(1.0, 1)]
      },
      torso: { rot: [k(0, 0), k(0.1, -8), k(0.44, -6), k(0.54, -14, 'out'), k(0.64, 20, 'in'), k(0.8, 14), k(1.0, 0)] },
      head: { rot: [k(0, 0), k(0.1, -12), k(0.44, -10), k(0.54, -10), k(0.64, 10), k(1.0, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, -150, 'out'), k(0.44, -150), k(0.54, -170, 'out'), k(0.64, -25, 'in'), k(0.8, -25), k(1.0, 0)], front: front(0.04, 0.94) },
      weapon: {
        aim: [k(0, 0), k(0.1, -70, 'out'), k(0.44, -70), k(0.54, -120, 'out'), k(0.64, 115, 'in'), k(0.8, 115), k(1.0, 0)],
        spin: [k(0, 0), k(0.1, 0), k(0.15, 50, 'in'), k(0.39, 670, 'linear'), k(0.44, 720, 'out')],
        slide: [k(0, 0), k(0.1, 0), k(0.44, 0.5), k(0.84, 0.5), k(1.0, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.1, 40), k(0.44, 35), k(0.54, -140), k(0.64, 30), k(1.0, 0)] },
      backFore: { rot: [k(0, 0), k(0.1, -20), k(0.54, -30), k(0.64, -10), k(1.0, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.18, -10), k(0.28, 0), k(0.38, -10), k(0.54, -26), k(0.64, -12), k(1.0, 0)] },
      backLeg: { rot: [k(0, 0), k(0.18, 8), k(0.28, 0), k(0.38, 8), k(0.54, 22), k(0.64, 12), k(1.0, 0)] }
    }
  },
  // Xoay người chém vòng: thu người, lật root sx 1 xuống -1 rồi về 1 (giả quay một vòng, thấy cả lưng), vũ khí chìa ngang
  // nên quét thành vòng quanh mình; về đúng hướng ở mốc chạm, cán nằm ngang chĩa tới như mốc chạm của slash.
  spin_slash: {
    duration: 0.75, loop: false, hit: 0.38, lag: LAG,
    grip2: [k(0, 0), k(0.4, 0), k(0.44, 1), k(0.62, 1), k(0.75, 0)],
    bones: {
      root: {
        sx: [k(0, 1), k(0.1, 1), k(0.21, -1), k(0.33, 1)],
        x: [k(0, 0), k(0.1, -6, 'out'), k(0.38, 18, 'in'), k(0.55, 14), k(0.75, 0)],
        y: [k(0, 0), k(0.1, 4), k(0.22, -16, 'out'), k(0.36, 0, 'in'), k(0.75, 0)]
      },
      torso: { rot: [k(0, 0), k(0.1, -10, 'out'), k(0.22, 6), k(0.38, 14, 'in'), k(0.55, 10), k(0.75, 0)] },
      head: { rot: [k(0, 0), k(0.1, -6), k(0.38, 8), k(0.75, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, 30, 'out'), k(0.2, -40), k(0.38, -25, 'in'), k(0.5, -15), k(0.75, 0)], front: front(0.04, 0.7) },
      weapon: { aim: [k(0, 0), k(0.1, -95, 'out'), k(0.2, 80), k(0.38, 100, 'in'), k(0.5, 130), k(0.75, 0)] },
      backArm: { rot: [k(0, 0), k(0.1, -40), k(0.22, 30), k(0.38, -20), k(0.75, 0)] },
      backFore: { rot: [k(0, 0), k(0.1, -25), k(0.38, -10), k(0.75, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.1, -10), k(0.22, -24), k(0.38, -16), k(0.75, 0)] },
      backLeg: { rot: [k(0, 0), k(0.1, 8), k(0.22, 20), k(0.38, 14), k(0.75, 0)] }
    }
  },
  // Ba nhát liên hoàn: bổ xuống, hất ngược lên qua đầu, rút về rồi đâm tới. Mốc chạm ở nhát đâm; hai nhát đầu cũng có vệt.
  combo3: {
    duration: 1.0, loop: false, hit: 0.66, lag: LAG,
    grip2: [k(0, 0), k(0.1, 0), k(0.15, 1), k(0.9, 1), k(1.0, 0)],
    bones: {
      root: { x: [k(0, 0), k(0.08, -4), k(0.18, 8, 'in'), k(0.38, 10), k(0.52, -6, 'out'), k(0.66, 22, 'in'), k(0.8, 18), k(1.0, 0)] },
      torso: { rot: [k(0, 0), k(0.08, -8, 'out'), k(0.18, 12, 'in'), k(0.38, -8, 'out'), k(0.52, -6), k(0.66, 12, 'in'), k(0.8, 9), k(1.0, 0)] },
      head: { rot: [k(0, 0), k(0.08, -6), k(0.18, 8), k(0.38, -6), k(0.52, -4), k(0.66, 6), k(1.0, 0)] },
      frontArm: { rot: [k(0, 0), k(0.08, -145, 'out'), k(0.18, -20, 'in'), k(0.38, -150, 'out'), k(0.52, 25, 'out'), k(0.66, -30, 'in'), k(0.8, -25), k(1.0, 0)], front: front(0.03, 0.94) },
      weapon: {
        aim: [k(0, 0), k(0.08, -95, 'out'), k(0.18, 110, 'in'), k(0.38, -45, 'out'), k(0.52, 75, 'out'), k(0.66, 88, 'in'), k(0.8, 88), k(1.0, 0)],
        slide: [k(0, 0), k(0.52, 0), k(0.66, 0.3, 'in'), k(0.82, 0.3), k(1.0, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.08, 25), k(0.18, -30), k(0.38, 20), k(0.52, -30), k(0.66, 30), k(1.0, 0)] },
      backFore: { rot: [k(0, 0), k(0.08, -25), k(0.18, -10), k(0.38, -20), k(0.66, -15), k(1.0, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.18, -14), k(0.38, -6), k(0.66, -22), k(1.0, 0)] },
      backLeg: { rot: [k(0, 0), k(0.18, 12), k(0.38, 6), k(0.66, 18), k(1.0, 0)] }
    }
  },
  // Lướt chém: thu người khom thấp, vũ khí kéo lê sau lưng, lướt ngang thật nhanh (root x lớn, hợp với bóng mờ đuổi theo),
  // chém ngang lúc lướt qua, trượt thêm một đoạn rồi lùi về chỗ cũ.
  dash_strike: {
    duration: 0.75, loop: false, hit: 0.3, lag: LAG,
    grip2: [k(0, 0), k(0.2, 0), k(0.26, 1), k(0.6, 1), k(0.75, 0)],
    bones: {
      root: {
        x: [k(0, 0), k(0.14, -10, 'out'), k(0.3, 70, 'out'), k(0.42, 82), k(0.75, 0)],
        y: [k(0, 0), k(0.14, 8), k(0.3, 2), k(0.42, 0), k(0.75, 0)],
        sy: [k(0, 1), k(0.14, 0.88), k(0.3, 0.96), k(0.42, 1), k(0.75, 1)]
      },
      torso: { rot: [k(0, 0), k(0.14, 20, 'out'), k(0.3, 26), k(0.42, 18), k(0.75, 0)] },
      head: { rot: [k(0, 0), k(0.14, -10), k(0.3, -6), k(0.75, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, 35, 'out'), k(0.3, -30, 'in'), k(0.42, -60), k(0.75, 0)], front: front(0.04, 0.7) },
      weapon: { aim: [k(0, 0), k(0.14, -105, 'out'), k(0.3, 95, 'in'), k(0.42, 140), k(0.75, 0)] },
      backArm: { rot: [k(0, 0), k(0.14, 40), k(0.3, 50), k(0.42, 20), k(0.75, 0)] },
      backFore: { rot: [k(0, 0), k(0.14, -20), k(0.3, -10), k(0.75, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.14, -30), k(0.3, -36), k(0.42, -20), k(0.75, 0)] },
      backLeg: { rot: [k(0, 0), k(0.14, 30), k(0.3, 40), k(0.42, 24), k(0.75, 0)] }
    }
  },
  // Nhảy bổ: nhún sâu, bật vọt cao lao tới, giơ vũ khí quá đầu trên không, bổ xuống đúng lúc tiếp đất (bẹp người), lùi về.
  leap_strike: {
    duration: 0.95, loop: false, hit: 0.6, lag: LAG,
    grip2: [k(0, 0), k(0.5, 0), k(0.56, 1), k(0.85, 1), k(0.95, 0)],
    bones: {
      root: {
        y: [k(0, 0), k(0.14, 10, 'out'), k(0.4, -110, 'out'), k(0.6, 4, 'in'), k(0.7, 0), k(0.95, 0)],
        x: [k(0, 0), k(0.14, -6), k(0.6, 60), k(0.75, 56), k(0.95, 0)],
        sy: [k(0, 1), k(0.14, 0.84), k(0.3, 1.08), k(0.6, 0.86, 'in'), k(0.72, 1), k(0.95, 1)]
      },
      torso: { rot: [k(0, 0), k(0.14, 14), k(0.4, -14, 'out'), k(0.6, 22, 'in'), k(0.75, 16), k(0.95, 0)] },
      head: { rot: [k(0, 0), k(0.14, 8), k(0.4, -12), k(0.6, 12), k(0.95, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, 20), k(0.4, -170, 'out'), k(0.6, -25, 'in'), k(0.75, -25), k(0.95, 0)], front: front(0.06, 0.9) },
      weapon: {
        aim: [k(0, 0), k(0.14, 10), k(0.4, -120, 'out'), k(0.6, 115, 'in'), k(0.75, 115), k(0.95, 0)],
        slide: [k(0, 0), k(0.2, 0.4), k(0.8, 0.4), k(0.95, 0)]
      },
      backArm: { rot: [k(0, 0), k(0.14, 30), k(0.4, -150), k(0.6, 30), k(0.95, 0)] },
      backFore: { rot: [k(0, 0), k(0.4, -30), k(0.6, -10), k(0.95, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.14, -10), k(0.4, -40), k(0.6, -16), k(0.95, 0)] },
      backLeg: { rot: [k(0, 0), k(0.14, 10), k(0.4, 34), k(0.6, 16), k(0.95, 0)] }
    }
  },
  // Húc: cúi đầu, chân trước cào đất hai nhịp, rồi lao tới bằng vai và đầu (thân đổ hẳn về trước), nảy lùi rồi về chỗ.
  charge: {
    duration: 0.85, loop: false, hit: 0.45, lag: LAG,
    bones: {
      root: {
        x: [k(0, 0), k(0.1, -4), k(0.18, -8), k(0.26, -6), k(0.45, 72, 'in'), k(0.55, 62), k(0.85, 0)],
        y: [k(0, 0), k(0.08, -3), k(0.14, 0), k(0.2, -3), k(0.26, 0), k(0.45, 2), k(0.85, 0)],
        sy: [k(0, 1), k(0.26, 0.92), k(0.45, 0.96), k(0.55, 1.03), k(0.85, 1)]
      },
      torso: { rot: [k(0, 0), k(0.12, 14, 'out'), k(0.26, 12), k(0.45, 32, 'in'), k(0.6, 20), k(0.85, 0)], sx: [k(0, 1), k(0.45, 1.06), k(0.6, 1), k(0.85, 1)] },
      head: { rot: [k(0, 0), k(0.12, 16), k(0.26, 18), k(0.45, 22), k(0.85, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.08, -25), k(0.15, 15), k(0.22, -25), k(0.29, 15), k(0.45, -20), k(0.85, 0)] },
      backLeg: { rot: [k(0, 0), k(0.26, 10), k(0.45, 30), k(0.85, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, 30), k(0.28, 34), k(0.45, -34, 'in'), k(0.58, -30), k(0.85, 0)] },
      weapon: { aim: [k(0, 0), k(0.12, 60), k(0.28, 56), k(0.45, 54, 'in'), k(0.58, 60), k(0.85, 0)] },
      backArm: { rot: [k(0, 0), k(0.12, 25), k(0.45, -25), k(0.85, 0)] },
      backFore: { rot: [k(0, 0), k(0.12, -20), k(0.45, -15), k(0.85, 0)] }
    }
  },
  // Đấm hai nhịp: thủ thế hai nắm đấm trước cằm, tay sau đấm thẳng rồi thu, tay trước đấm thẳng đúng mốc chạm. Kênh bend
  // duỗi thẳng khuỷu ở mọi tướng (mỗi tướng lúc nghỉ gập một kiểu).
  punch: {
    duration: 0.7, loop: false, hit: 0.42, lag: { head: 0.05 },
    bones: {
      root: { x: [k(0, 0), k(0.08, -2), k(0.2, 6, 'in'), k(0.3, 4), k(0.42, 14, 'in'), k(0.55, 10), k(0.7, 0)] },
      torso: { rot: [k(0, 0), k(0.08, -4), k(0.2, 8, 'in'), k(0.3, 2), k(0.42, 14, 'in'), k(0.55, 10), k(0.7, 0)] },
      head: { rot: [k(0, 0), k(0.08, -3), k(0.2, 4), k(0.3, 0), k(0.42, 6), k(0.7, 0)] },
      backArm: { rot: [k(0, 0), k(0.08, -55, 'out'), k(0.2, -88, 'in'), k(0.3, -55), k(0.42, -40), k(0.7, 0)] },
      backFore: { bend: [k(0, 0), k(0.08, -120, 'out'), k(0.2, -5, 'in'), k(0.3, -120), k(0.42, -110), k(0.7, 0)] },
      frontArm: { rot: [k(0, 0), k(0.08, -50, 'out'), k(0.3, -50), k(0.42, -88, 'in'), k(0.55, -80), k(0.7, 0)], front: front(0.04, 0.62) },
      frontFore: { bend: [k(0, 0), k(0.08, -125, 'out'), k(0.3, -125), k(0.42, -5, 'in'), k(0.55, -10), k(0.7, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -10), k(0.42, -18), k(0.7, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 8), k(0.42, 14), k(0.7, 0)] }
    }
  },
  // Đá vòng cầu: ngả người ra sau, chân trước vung từ sau ra quét ngang ngang hông (hơi nhấc lên), người nhón trên chân
  // sau; root sx khựng nhẹ như đang xoay hông.
  kick: {
    duration: 0.7, loop: false, hit: 0.36, lag: LAG,
    bones: {
      root: {
        rot: [k(0, 0), k(0.12, -4), k(0.36, -12), k(0.5, -8), k(0.7, 0)],
        y: [k(0, 0), k(0.12, 4), k(0.36, -14, 'out'), k(0.5, -6), k(0.62, 0), k(0.7, 0)],
        sx: [k(0, 1), k(0.12, 1), k(0.24, 0.78), k(0.36, 1, 'in'), k(0.7, 1)]
      },
      torso: { rot: [k(0, 0), k(0.12, 6), k(0.36, -18, 'out'), k(0.5, -12), k(0.7, 0)] },
      head: { rot: [k(0, 0), k(0.12, 4), k(0.36, -6), k(0.7, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.12, 30, 'out'), k(0.36, -105, 'in'), k(0.48, -95), k(0.7, 0)], y: [k(0, 0), k(0.36, -12), k(0.7, 0)] },
      backLeg: { rot: [k(0, 0), k(0.12, -6), k(0.36, 14), k(0.7, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, -30), k(0.36, 40), k(0.7, 0)] },
      weapon: { aim: [k(0, 0), k(0.12, 10), k(0.36, 30), k(0.7, 0)] },
      backArm: { rot: [k(0, 0), k(0.12, 30), k(0.36, -60), k(0.7, 0)] },
      backFore: { bend: [k(0, 0), k(0.36, -40), k(0.7, 0)] }
    }
  },
  // Móc hàm: hạ thấp người, nắm đấm kéo xuống sau hông, móc ngược lên quá đầu, cả người bật lên theo rồi rơi xuống.
  uppercut: {
    duration: 0.75, loop: false, hit: 0.38, lag: { head: 0.05, backFore: 0.04 },
    bones: {
      root: {
        y: [k(0, 0), k(0.18, 14, 'out'), k(0.38, -36, 'out'), k(0.55, -10), k(0.66, 0, 'in'), k(0.75, 0)],
        sy: [k(0, 1), k(0.18, 0.86), k(0.38, 1.08), k(0.55, 1), k(0.66, 0.95), k(0.75, 1)],
        x: [k(0, 0), k(0.18, -4), k(0.38, 10), k(0.75, 0)]
      },
      torso: { rot: [k(0, 0), k(0.18, 22, 'out'), k(0.38, -14, 'in'), k(0.55, -8), k(0.75, 0)] },
      head: { rot: [k(0, 0), k(0.18, 10), k(0.38, -14), k(0.75, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, 35, 'out'), k(0.38, -140, 'in'), k(0.52, -130), k(0.75, 0)], front: front(0.04, 0.66) },
      frontFore: { bend: [k(0, 0), k(0.18, -110, 'out'), k(0.38, -60, 'in'), k(0.52, -55), k(0.75, 0)] },
      backArm: { rot: [k(0, 0), k(0.18, -40), k(0.38, 30), k(0.75, 0)] },
      backFore: { bend: [k(0, 0), k(0.18, -110), k(0.38, -30), k(0.75, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.18, -20), k(0.38, 10), k(0.75, 0)] },
      backLeg: { rot: [k(0, 0), k(0.18, 20), k(0.38, -6), k(0.75, 0)] }
    }
  },
  // Ném qua vai: tay cầm vòng ra sau lên trên đầu (bắp tay quay dương qua lưng), vung qua đỉnh đầu ra trước, thả ở đỉnh vung
  // chéo lên về phía địch. Bắp tay đi tiếp tới 360 (trùng tư thế nghỉ) để thu tay xuống phía trước, không quay ngược lại.
  throw: {
    duration: 0.65, loop: false, hit: 0.3, lag: LAG,
    bones: {
      root: { x: [k(0, 0), k(0.16, -6), k(0.3, 10, 'in'), k(0.65, 0)] },
      torso: { rot: [k(0, 0), k(0.16, -14, 'out'), k(0.3, 14, 'in'), k(0.45, 8), k(0.65, 0)] },
      head: { rot: [k(0, 0), k(0.16, -8), k(0.3, 6), k(0.65, 0)] },
      frontArm: { rot: [k(0, 0), k(0.16, 150, 'out'), k(0.3, 250, 'in'), k(0.42, 290), k(0.65, 360)], front: front(0.22, 0.6) },
      frontFore: { bend: [k(0, 0), k(0.16, -120, 'out'), k(0.3, -15, 'in'), k(0.42, -20), k(0.65, 0)] },
      backArm: { rot: [k(0, 0), k(0.16, -60), k(0.3, 30), k(0.65, 0)] },
      backFore: { bend: [k(0, 0), k(0.16, -50), k(0.3, -20), k(0.65, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.16, -16), k(0.3, -20), k(0.65, 0)] },
      backLeg: { rot: [k(0, 0), k(0.16, 12), k(0.3, 16), k(0.65, 0)] }
    }
  },
  // Giương cung kiểu đẩy cung (chibi tay ngắn, thân rộng: tay sau không với tới dây khi tay cầm cung đã duỗi thẳng): ôm cung
  // sát trước ngực (bắp tay cầm cung ngả ra sau, cẳng tay ngang), tay sau móc giữa dây (nock); rồi đẩy tay cầm cung thẳng ra
  // ngang vai trong lúc giữ dây (pull tăng cùng nhịp nên nắm đấm tay sau đứng ngay dưới cằm), giữ một nhịp, buông đúng mốc
  // chạm: dây bật về rung tắt dần, tay sau bật ra sau, người giật nhẹ.
  // Rig có bow (dây vẽ bằng code, Puppet.ts): lúc móc dây tay sau giải IK vào điểm dây đang kéo, khóa rot, bend của tay sau
  // chỉ là dáng lúc với tới và lúc bật ra sau (khóa ở mốc buông xấp xỉ dáng IK để tay không giật). Rig không có bow (hình
  // nộm) bỏ qua nock, pull.
  bow: {
    duration: 0.85, loop: false, hit: 0.5, lag: { head: 0.05 }, alts: ['bow_kneel', 'bow_hop'],
    nock: [k(0, 0), k(0.06, 0), k(0.12, 1, 'out'), k(0.5, 1), k(0.501, 0, 'linear')],
    pull: [k(0, 0), k(0.13, 0), k(0.42, 1, 'inOut'), k(0.5, 1), k(0.501, 0, 'linear')],
    bones: {
      root: { x: [k(0, 0), k(0.5, 0), k(0.56, -6, 'out'), k(0.85, 0)], y: [k(0, 0), k(0.12, -2), k(0.85, 0)] },
      torso: { rot: [k(0, 0), k(0.12, -3), k(0.42, -6), k(0.5, -6), k(0.56, -9, 'out'), k(0.85, 0)] },
      head: { rot: [k(0, 0), k(0.12, 3), k(0.42, -3), k(0.5, -3), k(0.56, -6), k(0.85, 0)] },
      frontArm: { rot: [k(0, 0), k(0.1, 62, 'out'), k(0.13, 62), k(0.42, -40, 'inOut'), k(0.5, -40), k(0.62, -36), k(0.85, 0)], front: front(0.04, 0.8) },
      weapon: { aim: [k(0, 0), k(0.85, 0)] },
      backArm: { rot: [k(0, 0), k(0.08, -60, 'out'), k(0.5, -51), k(0.56, 15, 'out'), k(0.7, 12), k(0.85, 0)], front: front(0.05, 0.66) },
      backFore: { bend: [k(0, 0), k(0.08, -80), k(0.5, -79), k(0.56, -150, 'out'), k(0.7, -145), k(0.85, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.15, -14), k(0.7, -14), k(0.85, 0)] },
      backLeg: { rot: [k(0, 0), k(0.15, 12), k(0.7, 12), k(0.85, 0)] }
    }
  },
  // Cung kiểu 2: hạ thấp trọng tâm, chân trước bước dài, ngắm kỹ rồi buông; dây bật thì người bị giật ngửa về sau.
  bow_kneel: {
    duration: 0.9, loop: false, hit: 0.52, lag: { head: 0.05 }, like: 'bow',
    nock: [k(0, 0), k(0.1, 0), k(0.17, 1, 'out'), k(0.52, 1), k(0.521, 0, 'linear')],
    pull: [k(0, 0), k(0.18, 0), k(0.44, 1, 'inOut'), k(0.52, 1), k(0.521, 0, 'linear')],
    bones: {
      root: { x: [k(0, 0), k(0.16, 12, 'out'), k(0.52, 14), k(0.6, -8, 'out'), k(0.9, 0)], y: [k(0, 0), k(0.08, -8, 'out'), k(0.2, 13, 'in'), k(0.52, 14), k(0.64, 10), k(0.9, 0)] },
      torso: { rot: [k(0, 0), k(0.08, -6), k(0.2, 9, 'in'), k(0.44, 3), k(0.52, 2), k(0.6, -12, 'out'), k(0.9, 0)] },
      head: { rot: [k(0, 0), k(0.2, 8), k(0.44, 4), k(0.52, 4), k(0.6, -8), k(0.9, 0)] },
      frontArm: { rot: [k(0, 0), k(0.14, 62, 'out'), k(0.18, 62), k(0.44, -46, 'inOut'), k(0.52, -46), k(0.64, -30), k(0.9, 0)], front: front(0.04, 0.84) },
      weapon: { aim: [k(0, 0), k(0.9, 0)] },
      backArm: { rot: [k(0, 0), k(0.13, -60, 'out'), k(0.52, -51), k(0.59, 28, 'out'), k(0.74, 20), k(0.9, 0)], front: front(0.08, 0.68) },
      backFore: { bend: [k(0, 0), k(0.13, -80), k(0.52, -79), k(0.59, -140, 'out'), k(0.74, -130), k(0.9, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.08, -20), k(0.2, -36, 'in'), k(0.6, -34), k(0.9, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 32, 'in'), k(0.6, 34), k(0.9, 0)] }
    }
  },
  // Cung kiểu 3: nhún bật lùi, giương cung ngay trên không và buông lúc còn lơ lửng, tiếp đất khuỵu gối rồi đứng dậy.
  bow_hop: {
    duration: 0.95, loop: false, hit: 0.5, lag: { head: 0.05 }, like: 'bow',
    nock: [k(0, 0), k(0.08, 0), k(0.15, 1, 'out'), k(0.5, 1), k(0.501, 0, 'linear')],
    pull: [k(0, 0), k(0.16, 0), k(0.42, 1, 'inOut'), k(0.5, 1), k(0.501, 0, 'linear')],
    bones: {
      root: {
        x: [k(0, 0), k(0.14, 8), k(0.42, -14, 'out'), k(0.5, -17), k(0.66, -22), k(0.95, 0)],
        y: [k(0, 0), k(0.14, 9, 'out'), k(0.4, -44, 'out'), k(0.5, -42), k(0.66, 8, 'in'), k(0.8, 3), k(0.95, 0)],
        sy: [k(0, 1), k(0.14, 0.92, 'out'), k(0.28, 1.05), k(0.5, 1), k(0.66, 0.91, 'in'), k(0.82, 1), k(0.95, 1)]
      },
      torso: { rot: [k(0, 0), k(0.14, 12), k(0.42, -10, 'out'), k(0.5, -10), k(0.56, -16, 'out'), k(0.68, 10), k(0.95, 0)] },
      head: { rot: [k(0, 0), k(0.14, 8), k(0.42, 2), k(0.5, 2), k(0.68, 6), k(0.95, 0)] },
      frontArm: { rot: [k(0, 0), k(0.12, 62, 'out'), k(0.16, 62), k(0.42, -36, 'inOut'), k(0.5, -36), k(0.68, -40), k(0.95, 0)], front: front(0.04, 0.88) },
      weapon: { aim: [k(0, 0), k(0.95, 0)] },
      backArm: { rot: [k(0, 0), k(0.11, -60, 'out'), k(0.5, -51), k(0.57, 34, 'out'), k(0.72, 24), k(0.95, 0)], front: front(0.07, 0.64) },
      backFore: { bend: [k(0, 0), k(0.11, -80), k(0.5, -79), k(0.57, -130, 'out'), k(0.72, -110), k(0.95, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.14, -10), k(0.36, -30, 'out'), k(0.5, -28), k(0.66, -18, 'in'), k(0.95, 0)] },
      backLeg: { rot: [k(0, 0), k(0.14, 8), k(0.36, 30, 'out'), k(0.5, 34), k(0.66, 16, 'in'), k(0.95, 0)] }
    }
  },
  // Thổi sáo, gảy đàn: hai tay trước ngực (vũ khí ngả gần ngang như cây sáo), ngón tay sau nhấp nhô, đầu lắc theo nhịp,
  // người đung đưa; mốc chạm ở nốt cao (ngửa đầu, nhún lên).
  play: {
    duration: 1.0, loop: false, hit: 0.45, lag: { head: 0.04 },
    bones: {
      root: {
        y: [k(0, 0), k(0.15, -2), k(0.3, 0), k(0.45, -8, 'out'), k(0.6, 0), k(0.75, -3), k(0.9, 0), k(1.0, 0)],
        x: [k(0, 0), k(0.35, 3), k(0.55, -3), k(0.75, 3), k(1.0, 0)]
      },
      torso: { rot: [k(0, 0), k(0.15, -4), k(0.35, 4), k(0.55, -4), k(0.75, 4), k(1.0, 0)] },
      head: { rot: [k(0, 0), k(0.15, -6), k(0.3, 6), k(0.45, -10), k(0.6, 6), k(0.75, -6), k(0.9, 4), k(1.0, 0)] },
      frontArm: { rot: [k(0, 0), k(0.15, -55, 'out'), k(0.85, -55), k(1.0, 0)], front: front(0.05, 0.95) },
      weapon: { aim: [k(0, 0), k(0.15, 75), k(0.85, 75), k(1.0, 0)] },
      backArm: { rot: [k(0, 0), k(0.15, -50, 'out'), k(0.85, -50), k(1.0, 0)] },
      backFore: { bend: [k(0, 0), k(0.15, -110), k(0.3, -100), k(0.45, -115), k(0.6, -100), k(0.75, -115), k(0.85, -110), k(1.0, 0)] }
    }
  },
  // Gầm: thu người lấy hơi, rồi ngửa cổ gầm, ngực ưỡn, thân phồng (sx sy của root và thân), tay cầm vung lên, tay kia dang
  // ra sau; đầu rung trong lúc gầm.
  roar: {
    duration: 0.9, loop: false, hit: 0.4, lag: { head: 0.04, backFore: 0.05 },
    bones: {
      root: {
        y: [k(0, 0), k(0.18, 6), k(0.4, -10, 'out'), k(0.7, -6), k(0.9, 0)],
        sy: [k(0, 1), k(0.18, 0.92), k(0.4, 1.06), k(0.7, 1.04), k(0.9, 1)],
        sx: [k(0, 1), k(0.18, 1.04), k(0.4, 1.08), k(0.7, 1.06), k(0.9, 1)]
      },
      torso: { rot: [k(0, 0), k(0.18, 12, 'out'), k(0.4, -14, 'in'), k(0.7, -12), k(0.9, 0)], sx: [k(0, 1), k(0.4, 1.1), k(0.7, 1.08), k(0.9, 1)], sy: [k(0, 1), k(0.4, 1.06), k(0.7, 1.05), k(0.9, 1)] },
      head: { rot: [k(0, 0), k(0.18, 12), k(0.4, -24, 'in'), k(0.48, -20), k(0.54, -25), k(0.6, -20), k(0.66, -24), k(0.9, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, 20), k(0.4, -125, 'out'), k(0.7, -120), k(0.9, 0)], front: front(0.2, 0.8) },
      weapon: { aim: [k(0, 0), k(0.18, 20), k(0.4, -30), k(0.7, -25), k(0.9, 0)] },
      backArm: { rot: [k(0, 0), k(0.18, 15), k(0.4, 70, 'out'), k(0.7, 65), k(0.9, 0)] },
      backFore: { bend: [k(0, 0), k(0.18, -60), k(0.4, -30), k(0.7, -30), k(0.9, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.4, -14), k(0.9, 0)] },
      backLeg: { rot: [k(0, 0), k(0.4, 12), k(0.9, 0)] }
    }
  },
  // Triệu hồi: giơ hai tay lên trời, người rướn lên rung rung một nhịp, rồi gập người đập hai tay xuống đất trước mặt.
  summon: {
    duration: 1.0, loop: false, hit: 0.6, lag: LAG,
    bones: {
      root: {
        y: [k(0, 0), k(0.25, -10, 'out'), k(0.45, -16), k(0.6, 8, 'in'), k(0.72, 0), k(1.0, 0)],
        sy: [k(0, 1), k(0.25, 1.04), k(0.45, 1.05), k(0.6, 0.86, 'in'), k(0.74, 1), k(1.0, 1)],
        x: [k(0, 0), k(0.3, 2), k(0.34, -2), k(0.38, 2), k(0.42, -2), k(0.46, 0), k(1.0, 0)]
      },
      torso: { rot: [k(0, 0), k(0.25, -10), k(0.45, -12), k(0.6, 26, 'in'), k(0.78, 18), k(1.0, 0)] },
      head: { rot: [k(0, 0), k(0.25, -16), k(0.45, -18), k(0.6, 14), k(1.0, 0)] },
      frontArm: { rot: [k(0, 0), k(0.25, -150, 'out'), k(0.45, -155), k(0.6, -40, 'in'), k(0.78, -40), k(1.0, 0)], front: front(0.04, 0.95) },
      weapon: { aim: [k(0, 0), k(0.25, -25), k(0.45, -25), k(0.6, 100, 'in'), k(0.78, 100), k(1.0, 0)] },
      backArm: { rot: [k(0, 0), k(0.25, -160, 'out'), k(0.45, -165), k(0.6, -40, 'in'), k(0.78, -40), k(1.0, 0)] },
      backFore: { bend: [k(0, 0), k(0.25, -20), k(0.45, -15), k(0.6, -30), k(1.0, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.45, -6), k(0.6, -20), k(1.0, 0)] },
      backLeg: { rot: [k(0, 0), k(0.6, 18), k(1.0, 0)] }
    }
  },
  // Dậm đất: nhấc gối chân trước lên cao (người ngả sau, hai tay dang giữ thăng bằng), dậm mạnh xuống đúng mốc chạm, người
  // bẹp rồi nảy lên một nhịp.
  stomp: {
    duration: 0.8, loop: false, hit: 0.42, lag: LAG,
    bones: {
      root: {
        y: [k(0, 0), k(0.26, -6), k(0.42, 6, 'in'), k(0.52, -10, 'out'), k(0.62, 0, 'in'), k(0.8, 0)],
        sy: [k(0, 1), k(0.26, 1.04), k(0.42, 0.86, 'in'), k(0.52, 1.05), k(0.64, 0.97), k(0.8, 1)],
        x: [k(0, 0), k(0.42, 4), k(0.8, 0)]
      },
      torso: { rot: [k(0, 0), k(0.26, -8), k(0.42, 14, 'in'), k(0.55, 6), k(0.8, 0)] },
      head: { rot: [k(0, 0), k(0.26, -8), k(0.42, 10), k(0.8, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.26, -65, 'out'), k(0.42, 0, 'in'), k(0.8, 0)], y: [k(0, 0), k(0.26, -30, 'out'), k(0.42, 0, 'in'), k(0.8, 0)] },
      backLeg: { rot: [k(0, 0), k(0.26, 6), k(0.42, 8), k(0.8, 0)] },
      frontArm: { rot: [k(0, 0), k(0.26, -60), k(0.42, 20), k(0.8, 0)] },
      weapon: { aim: [k(0, 0), k(0.26, 20), k(0.42, 40), k(0.8, 0)] },
      backArm: { rot: [k(0, 0), k(0.26, -50), k(0.42, 25), k(0.8, 0)] },
      backFore: { bend: [k(0, 0), k(0.26, -40), k(0.42, -20), k(0.8, 0)] }
    }
  },
  // Lộn ngược: nhún, lộn ra sau một vòng quanh tâm thân (flipKeys), bó gối trên không, tiếp đất lùi một đoạn rồi vươn tay
  // phóng chiêu ở mốc chạm, bước về chỗ cũ.
  backflip: (() => {
    const f = flipKeys(0.14, 0.5, -360, 90, -40);
    f.rot.push(k(1.0, -360));
    f.x.push(k(0.7, -40), k(1.0, 0));
    f.y.push(k(1.0, 0));
    return {
      duration: 1.0, loop: false, hit: 0.66, lag: LAG,
      bones: {
        root: { ...f, sy: [k(0, 1), k(0.12, 0.86), k(0.18, 1.06), k(0.5, 1), k(0.56, 0.88), k(0.66, 1), k(1.0, 1)] },
        torso: { rot: [k(0, 0), k(0.12, 12), k(0.3, 20), k(0.5, -4), k(0.56, 10), k(0.66, 6), k(1.0, 0)] },
        head: { rot: [k(0, 0), k(0.12, 8), k(0.3, 16), k(0.5, 0), k(0.66, -6), k(1.0, 0)] },
        frontLeg: { rot: [k(0, 0), k(0.12, -10), k(0.3, -70), k(0.48, -10), k(0.56, -14), k(1.0, 0)] },
        backLeg: { rot: [k(0, 0), k(0.12, 10), k(0.3, -50), k(0.48, 10), k(0.56, 12), k(1.0, 0)] },
        frontArm: { rot: [k(0, 0), k(0.12, 40), k(0.3, -60), k(0.5, -30), k(0.66, -100, 'in'), k(0.8, -95), k(1.0, 0)], front: front(0.56, 0.95) },
        weapon: { aim: [k(0, 0), k(0.12, 0), k(0.3, 40), k(0.5, 0), k(0.66, 20), k(0.8, 15), k(1.0, 0)] },
        backArm: { rot: [k(0, 0), k(0.12, 40), k(0.3, -60), k(0.5, -20), k(0.66, -80), k(0.8, -75), k(1.0, 0)] },
        backFore: { bend: [k(0, 0), k(0.3, -100), k(0.5, -40), k(0.66, -20), k(1.0, 0)] }
      }
    } satisfies AnimDef;
  })(),
  // Niệm Phật: tay cầm giữ vũ khí dựng đứng phía trước, tay kia dựng trước ngực (chắp tay một bàn như nhà sư), cúi đầu niệm,
  // ngẩng lên dang hai tay phóng ánh sáng ở mốc chạm.
  pray: {
    duration: 0.95, loop: false, hit: 0.55, lag: { head: 0.05, backFore: 0.04 },
    bones: {
      root: { y: [k(0, 0), k(0.2, 2), k(0.45, 2), k(0.55, -12, 'out'), k(0.75, -8), k(0.95, 0)], sy: [k(0, 1), k(0.2, 0.97), k(0.45, 0.97), k(0.55, 1.04), k(0.95, 1)] },
      torso: { rot: [k(0, 0), k(0.2, 8), k(0.45, 8), k(0.55, -8, 'in'), k(0.75, -6), k(0.95, 0)] },
      head: { rot: [k(0, 0), k(0.2, 14), k(0.3, 12), k(0.4, 15), k(0.45, 14), k(0.55, -12, 'in'), k(0.75, -10), k(0.95, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, -60, 'out'), k(0.45, -60), k(0.55, -105, 'in'), k(0.75, -100), k(0.95, 0)], front: front(0.04, 0.9) },
      weapon: { aim: [k(0, 0), k(0.2, 0), k(0.45, 0), k(0.55, -10), k(0.75, -10), k(0.95, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, -40, 'out'), k(0.45, -40), k(0.55, -120, 'in'), k(0.75, -115), k(0.95, 0)] },
      backFore: { bend: [k(0, 0), k(0.2, -130, 'out'), k(0.45, -130), k(0.55, -25, 'in'), k(0.75, -25), k(0.95, 0)] }
    }
  },
  // Nốc rượu: tay không cầm vũ khí đưa bình lên miệng, ngửa cổ nốc ba ngụm (thân nhấp theo), rồi cúi tới phun, tay cầm
  // vung ra trước ở mốc chạm.
  drink: {
    duration: 1.0, loop: false, hit: 0.62, lag: { head: 0.04 },
    bones: {
      root: { x: [k(0, 0), k(0.52, -4), k(0.62, 8, 'in'), k(1.0, 0)], y: [k(0, 0), k(0.18, -4), k(0.52, -4), k(0.62, 2), k(1.0, 0)] },
      torso: {
        rot: [k(0, 0), k(0.18, -10), k(0.52, -12), k(0.62, 16, 'in'), k(0.75, 12), k(1.0, 0)],
        sy: [k(0, 1), k(0.28, 1.03), k(0.36, 0.98), k(0.44, 1.03), k(0.52, 0.98), k(0.62, 1.02), k(1.0, 1)]
      },
      head: { rot: [k(0, 0), k(0.18, -20, 'out'), k(0.28, -24), k(0.36, -20), k(0.44, -24), k(0.52, -20), k(0.62, 14, 'in'), k(0.75, 10), k(1.0, 0)] },
      backArm: { rot: [k(0, 0), k(0.18, -75, 'out'), k(0.52, -80), k(0.62, 20, 'in'), k(0.8, 15), k(1.0, 0)], front: front(0.1, 0.6) },
      backFore: { bend: [k(0, 0), k(0.18, -140, 'out'), k(0.52, -145), k(0.62, -15, 'in'), k(0.8, -15), k(1.0, 0)] },
      frontArm: { rot: [k(0, 0), k(0.18, 15), k(0.52, 15), k(0.62, -85, 'in'), k(0.8, -80), k(1.0, 0)], front: front(0.56, 0.95) },
      weapon: { aim: [k(0, 0), k(0.52, 0), k(0.62, 40), k(0.8, 35), k(1.0, 0)] }
    }
  },
  // Tạo dáng khiêu khích: chống nạnh hai tay (khuỷu ra sau, nắm tay về hông), ngả người hất cằm, rồi nghiêng đầu nháy mắt,
  // nhún nhẹ ở mốc chạm; chân trước chìa ra.
  pose: {
    duration: 0.9, loop: false, hit: 0.45, lag: { head: 0.04, backFore: 0.04 },
    bones: {
      root: { y: [k(0, 0), k(0.38, 0), k(0.45, -8, 'out'), k(0.55, 0, 'in'), k(0.9, 0)] },
      torso: { rot: [k(0, 0), k(0.2, -8), k(0.75, -6), k(0.9, 0)] },
      head: { rot: [k(0, 0), k(0.2, -12, 'out'), k(0.38, -12), k(0.45, 10, 'in'), k(0.52, 12), k(0.6, 10), k(0.75, 6), k(0.9, 0)] },
      frontArm: { rot: [k(0, 0), k(0.2, 35, 'out'), k(0.75, 35), k(0.9, 0)] },
      weapon: { aim: [k(0, 0), k(0.2, 25), k(0.75, 25), k(0.9, 0)] },
      backArm: { rot: [k(0, 0), k(0.2, 35, 'out'), k(0.75, 35), k(0.9, 0)] },
      backFore: { bend: [k(0, 0), k(0.2, -80), k(0.75, -80), k(0.9, 0)] },
      frontLeg: { rot: [k(0, 0), k(0.2, -12), k(0.75, -12), k(0.9, 0)] },
      backLeg: { rot: [k(0, 0), k(0.2, 4), k(0.75, 4), k(0.9, 0)] }
    }
  },
  hit: {
    duration: 0.3, loop: false,
    lag: { head: 0.03, frontFore: 0.04, backFore: 0.04, weapon: 0.05 },
    bones: {
      root: { x: [k(0, -10, 'out'), k(0.3, 0)] },
      torso: { rot: [k(0, -12, 'out'), k(0.3, 0)], sx: [k(0, 0.94), k(0.3, 1)], sy: [k(0, 1.06), k(0.3, 1)] },
      head: { rot: [k(0, -16, 'out'), k(0.3, 0)] },
      frontArm: { rot: [k(0, 25), k(0.3, 0)] },
      frontFore: { rot: [k(0, -15), k(0.3, 0)] },
      backArm: { rot: [k(0, 25), k(0.3, 0)] },
      backFore: { rot: [k(0, -10), k(0.3, 0)] }
    }
  },
  die: {
    duration: 0.6, loop: false,
    bones: {
      root: { rot: [k(0, 0), k(0.15, -10), k(0.6, -82, 'in')], y: [k(0, 0), k(0.15, -16), k(0.6, -8, 'in')] },
      head: { rot: [k(0, 0), k(0.6, -20)] },
      frontArm: { rot: [k(0, 0), k(0.6, -70)] },
      frontFore: { rot: [k(0, 0), k(0.6, -30)] },
      backArm: { rot: [k(0, 0), k(0.6, -50)] },
      backFore: { rot: [k(0, 0), k(0.6, -40)] },
      frontLeg: { rot: [k(0, 0), k(0.6, 20)] }
    }
  },
  // Thắng: nhảy lên, vươn vũ khí lên trời. Tay duỗi chéo lên trước để cán gần dựng đứng (giơ thẳng tay lên đầu thì cán vuông
  // góc cẳng tay, nằm ngang).
  victory: {
    duration: 0.9, loop: false, lag: LAG,
    bones: {
      root: { y: [k(0, 0), k(0.25, -42, 'out'), k(0.5, 0, 'in'), k(0.9, 0)] },
      frontArm: { rot: [k(0, 0), k(0.25, -130, 'out'), k(0.9, -125)], front: front(0.04, 0.9) },
      weapon: { aim: [k(0, 0), k(0.25, -20, 'out'), k(0.9, -15)] },
      backArm: { rot: [k(0, 0), k(0.25, 30), k(0.9, 20)] },
      backFore: { rot: [k(0, 0), k(0.25, -35), k(0.9, -30)] },
      head: { rot: [k(0, 0), k(0.25, -10), k(0.9, -6)] },
      frontLeg: { rot: [k(0, 0), k(0.25, -20), k(0.5, 0)] },
      backLeg: { rot: [k(0, 0), k(0.25, 20), k(0.5, 0)] }
    }
  }
} satisfies Record<string, AnimDef>;

export type AnimName =
  | keyof typeof CORE | keyof typeof TAMQUOC_ANIMS | keyof typeof THANMA_ANIMS | keyof typeof LUONGSON_ANIMS
  | keyof typeof GIANGHO_ANIMS | keyof typeof DATVIET_ANIMS | keyof typeof MONSTER_ANIMS | keyof typeof FLOW_ANIMS | keyof typeof CHORE_ANIMS | EncoreName;

const WRITTEN = {
  ...CORE, ...TAMQUOC_ANIMS, ...THANMA_ANIMS, ...LUONGSON_ANIMS, ...GIANGHO_ANIMS, ...DATVIET_ANIMS, ...MONSTER_ANIMS, ...FLOW_ANIMS, ...CHORE_ANIMS
} as Record<string, AnimDef>;
export const ANIMS = { ...WRITTEN, ...buildEncores(WRITTEN) } as Record<AnimName, AnimDef>;
// Tiếp tuyến spline cho mọi đoạn mượt (motion.ts): chuyển động liền qua các khóa thay vì khựng ở từng khóa.
levelThrusts(ANIMS);
smoothAnims(ANIMS);

/**
 * Idle riêng theo tướng (hinh-con-lai Mùa 2): heroId sang animation lặp thay idle chung. Mỗi phe khai bảng <PHE>_IDLES cạnh
 * <PHE>_ANIMS trong anims/<phe>.ts rồi gộp vào đây. Tướng không khai thì idle chung như cũ. Áp ở createPuppet (rigs.ts).
 */
export const HERO_IDLES: Record<string, AnimName> = { ...MONSTER_IDLES };

/** Tên idle của tướng: idle riêng nếu có khai, không thì 'idle'. */
export function idleOf(heroId: string): AnimName {
  return HERO_IDLES[heroId] ?? 'idle';
}

/** Animation có mốc chạm (đòn đánh, phép). Dùng để kiểm tra dữ liệu chiêu. */
export const ATTACK_ANIMS: AnimName[] = (Object.keys(ANIMS) as AnimName[]).filter(n => ANIMS[n].hit !== undefined);
