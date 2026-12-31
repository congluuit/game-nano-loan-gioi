// Công cụ viết animation dùng chung cho anims.ts (bộ lõi) và puppet/anims/<phe>.ts (đòn riêng từng tướng).
// Quy ước góc, kênh, nắm vũ khí: xem đầu file anims.ts và
import type { Key } from './types';

export const k = (t: number, v: number, ease: Key['ease'] = 'inOut'): Key => ({ t, v, ease });

/** Đưa tay lên trước trong khoảng [a, b] giây. */
export const front = (a: number, b: number): Key[] => [k(0, 0), k(a, 1, 'step'), k(b, 0, 'step')];

/** Độ trễ trong đòn đánh: đầu và tay không cầm vũ khí chạm đỉnh muộn hơn thân. Tay cầm vũ khí không trễ để đúng mốc chạm
 *  mũi vũ khí chĩa đúng hướng (trễ 0,04 giây là đủ làm mũi giáo còn dựng đứng lúc lẽ ra đã đâm tới). */
export const LAG = { head: 0.06, backFore: 0.05 } as const;

/** Tâm thân của mọi rig (pixel nguồn trên gót chân), rig cao 430 đến 460. */
export const BODY_CY = 210;

/**
 * Lộn người quanh tâm thân thay vì gót chân (root rot xoay quanh gốc ở giữa hai bàn chân). Trả khóa rot, x, y cho root
 * trong [t0, t1]: quay deg độ (âm là lộn ra sau với tướng nhìn sang phải), tâm thân bay vồng cao arc và dời dx. Khóa dày
 * (steps đoạn, linear) để tâm đi đúng đường tròn. Muốn thêm khóa sau t1 thì nối tiếp mảng trả về.
 */
export function flipKeys(t0: number, t1: number, deg: number, arc = 0, dx = 0, steps = 12, cy = BODY_CY) {
  const rot: Key[] = [k(0, 0), k(t0, 0)], x: Key[] = [k(0, 0), k(t0, 0)], y: Key[] = [k(0, 0), k(t0, 0)];
  for (let i = 1; i <= steps; i++) {
    const u = i / steps, e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    const th = deg * e * Math.PI / 180, t = t0 + (t1 - t0) * u;
    // Gốc root đặt sao cho điểm (0, -cy) của thân tới đúng tâm (dx*u, -cy - vồng).
    rot.push(k(t, deg * e, 'linear'));
    x.push(k(t, dx * u - cy * Math.sin(th), 'linear'));
    y.push(k(t, -arc * Math.sin(Math.PI * u) + cy * (Math.cos(th) - 1), 'linear'));
  }
  return { rot, x, y };
}

/**
 * Hợp đồng (bước 0): các animation lõi trong anims.ts (đã viết đủ 20 cái). Dữ liệu VFX của từng phe
 * (battle/vfx/skills/<phe>.json) được gán trước các tên này; tên chưa có trong ANIMS thì trận dùng animation suy theo
 * chiêu như cũ (library.animFor). Đòn riêng của một tướng thì viết ở puppet/anims/<phe>.ts, tên bắt đầu bằng id tướng
 * (ví dụ vo_tong_tiger).
 */
export const PLANNED_CORE_ANIMS: Record<string, string> = {
  twirl: 'Xoay thương, giáo một vòng trước người (kênh spin), rồi đâm thẳng tới. Mốc chạm ở cú đâm.',
  spin_staff: 'Múa gậy xoay tít trên đầu hai vòng rồi nện xuống trước mặt.',
  spin_slash: 'Xoay cả người một vòng (lật sx của root giả quay), vũ khí quét vòng tròn quanh mình.',
  combo3: 'Ba nhát liên hoàn: chém xuống, hất lên, đâm tới. Mốc chạm ở nhát cuối.',
  leap_strike: 'Nhún rồi nhảy vọt cao lao tới, bổ vũ khí xuống lúc tiếp đất.',
  dash_strike: 'Thu người rồi lướt ngang thật nhanh, chém ngang lúc lướt qua.',
  charge: 'Cúi đầu, cào chân, húc lao tới bằng vai và đầu.',
  punch: 'Tay không: đấm thẳng hai nhịp trái phải, nhịp sau là mốc chạm.',
  kick: 'Đá xoay vòng cầu, chân trước quét ngang ngang hông.',
  uppercut: 'Hạ thấp người rồi móc hàm hất lên, người bật theo.',
  throw: 'Vung tay qua vai ném đồ vật (phi tiêu, đá, bình rượu), thả ở đỉnh vung.',
  bow: 'Giương cung: tay trước đẩy ra, tay sau kéo dây về má, giữ một nhịp rồi buông.',
  play: 'Thổi sáo hoặc gảy đàn: hai tay trước ngực, đầu lắc theo nhịp, người đung đưa.',
  roar: 'Ngửa cổ gầm, ngực ưỡn, thân phồng (sx sy), hai tay dang ra.',
  summon: 'Giơ hai tay lên trời, giữ một nhịp, rồi đập xuống đất triệu hồi.',
  stomp: 'Nhấc gối cao rồi dậm chân rung đất, người nảy.',
  backflip: 'Lộn ra sau một vòng (xoay root), tiếp đất rồi phóng chiêu.',
  pray: 'Chắp hai tay trước ngực, cúi đầu niệm, ngẩng lên phóng ánh sáng.',
  drink: 'Nốc bình rượu ngửa cổ, rồi phun hoặc vung tay.',
  pose: 'Tạo dáng khiêu khích: chống nạnh, hất cằm, nháy mắt bằng đầu nghiêng.'
};
