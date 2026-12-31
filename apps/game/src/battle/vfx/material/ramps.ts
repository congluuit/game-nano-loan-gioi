// Dải màu (gradient map) của VFX v2 Texture hình là xám (cường độ), màu cuối cùng tra từ dải theo cường
// độ: tối, đậm, sáng, gần trắng. Một texture dùng cho mọi họ màu; lõi trắng chỉ hiện ở chỗ cường độ dồn lại.
// Mỗi dải là ROW_H hàng giống nhau trong một texture 256 x (ROW_H * số dải), lọc tuyến tính nên lấy mẫu ở giữa dải là sạch.
import { Texture } from 'pixi.js';

export type V2BaseRamp =
  | 'fire' | 'ember' | 'frost' | 'thunder' | 'water' | 'jade' | 'poison' | 'dark' | 'blood' | 'gold' | 'holy'
  | 'sakura' | 'violet' | 'buddha' | 'earth' | 'ink' | 'silver';
/** Dải gốc hoặc dải phe tự đăng ký bằng registerRamp (tên có tiền tố phe, ví dụ 'tq_xich'). */
export type RampName = V2BaseRamp | (string & {});

type Stops = Array<[number, number]>;

// Đã hạ bão hòa theo luật art không sặc sỡ: mốc sáng nghiêng về ngà, không vàng chanh.
const RAMPS: Record<string, Stops> = {
  fire:    [[0, 0x000000], [0.16, 0x3a0a05], [0.4, 0xa22a0e], [0.62, 0xe0641f], [0.82, 0xf6b35c], [1, 0xfff1d8]],
  ember:   [[0, 0x000000], [0.2, 0x2a0604], [0.5, 0x8c1c0a], [0.75, 0xd2501a], [1, 0xffc58a]],
  frost:   [[0, 0x000000], [0.18, 0x061a33], [0.42, 0x1f5d9a], [0.65, 0x4fa6d8], [0.84, 0xa6e0f2], [1, 0xf2fbff]],
  thunder: [[0, 0x000000], [0.2, 0x140c36], [0.45, 0x4a3fb0], [0.7, 0x8f9cf0], [0.88, 0xd2dcff], [1, 0xffffff]],
  water:   [[0, 0x000000], [0.2, 0x04262c], [0.45, 0x13727c], [0.68, 0x3fb3b0], [0.86, 0xa8e6dc], [1, 0xf0fff9]],
  jade:    [[0, 0x000000], [0.2, 0x062a1c], [0.45, 0x1b7a52], [0.68, 0x52b98a], [0.86, 0xb4e8c8], [1, 0xf4fff6]],
  poison:  [[0, 0x000000], [0.22, 0x122408], [0.48, 0x3f6a1c], [0.72, 0x7aa848], [1, 0xd8ecb4]],
  dark:    [[0, 0x000000], [0.25, 0x180a26], [0.5, 0x4b2170], [0.75, 0x8f5cc0], [1, 0xe2cdf6]],
  blood:   [[0, 0x000000], [0.22, 0x2a0408], [0.5, 0x8a1020], [0.75, 0xd2404a], [1, 0xffd2c8]],
  gold:    [[0, 0x000000], [0.18, 0x2c1a04], [0.42, 0x8c5a12], [0.66, 0xd29a3a], [0.85, 0xf2d48c], [1, 0xfff8e6]],
  holy:    [[0, 0x000000], [0.2, 0x2a2410], [0.45, 0x8a7a3a], [0.7, 0xdccb88], [1, 0xffffff]],
  sakura:  [[0, 0x000000], [0.2, 0x2c0a1c], [0.45, 0x9a3260], [0.7, 0xe07ea2], [0.88, 0xf8c8d8], [1, 0xfff4f8]],
  violet:  [[0, 0x000000], [0.2, 0x1c0830], [0.45, 0x6a2aa0], [0.7, 0xb070dc], [1, 0xf4e4ff]],
  buddha:  [[0, 0x000000], [0.18, 0x061c36], [0.4, 0x1868b0], [0.62, 0x3aa4e6], [0.82, 0x9ad8f8], [1, 0xf6fcff]],
  earth:   [[0, 0x000000], [0.25, 0x241608], [0.5, 0x6e4a24], [0.75, 0xb48e5a], [1, 0xf2e2c4]],
  // Lớp mực dưới hiệu ứng (blend thường) trên nền sáng: chỉ là sắc tối, cường độ càng cao càng đậm.
  ink:     [[0, 0x2a2026], [1, 0x120c10]],
  // Màu chiêu ít sắc độ (bạc, xám tro, nâu xám) trước bị ép vào holy (ngả vàng) hay dark (ngả tím).
  silver:  [[0, 0x000000], [0.25, 0x1a1c20], [0.5, 0x555a62], [0.75, 0xa6abb4], [1, 0xf2f4f8]]
};

export const RAMP_NAMES: string[] = Object.keys(RAMPS);
const ROW_H = 4;
/**
 * Số dải tối đa (gốc 16, còn lại cho các phe; nâng 48 lên 96 vì 45 dải đã dùng trước 21 tướng mới; nâng lên 128
 * vì dải VFX riêng của trang phục và dải skin_<id> của skinTone đẩy tổng lên khoảng 97). Texture 256 x 512.
 */
const CAP = 128;
let tex: Texture | null = null;
let canvas: HTMLCanvasElement | null = null;

/**
 * Phe tự thêm dải màu (gọi ở đầu file custom/<phe>.ts, lúc nạp module). stops: [vị trí 0..1, màu] từ tối tới sáng,
 * mốc 0 nên là đen để blend add không cộng gì ở chỗ cường độ 0. Đã có tên thì ghi đè.
 */
export function registerRamp(name: string, stops: Stops) {
  if (!RAMPS[name]) {
    if (RAMP_NAMES.length >= CAP) { console.warn('[vfx v2] hết chỗ dải màu', name); return; }
    RAMP_NAMES.push(name);
  }
  RAMPS[name] = stops;
  if (tex) { paint(); tex.source.update(); }
}

function paint() {
  const g = canvas!.getContext('2d')!;
  RAMP_NAMES.forEach((name, i) => {
    const gr = g.createLinearGradient(0, 0, 256, 0);
    for (const [o, col] of RAMPS[name]!) gr.addColorStop(o, '#' + col.toString(16).padStart(6, '0'));
    g.fillStyle = gr;
    g.fillRect(0, i * ROW_H, 256, ROW_H);
  });
}

/** Texture dải màu (tạo lười lần đầu). */
export function rampTexture(): Texture {
  if (tex) return tex;
  const c = canvas = document.createElement('canvas');
  c.width = 256; c.height = CAP * ROW_H;
  paint();
  tex = Texture.from(c);
  tex.source.scaleMode = 'linear';
  tex.source.addressMode = 'clamp-to-edge';
  return tex;
}

/** Dải thay thế đang bật (trang phục, battle/vfx/skinTone.ts), null là không thay. */
let override: string | null = null;

/**
 * Chạy fn với mọi dải tra trong lúc đó đổi thành dải name (trừ lớp mực 'ink'). FxStage bọc mỗi sự kiện timeline tuyệt kỹ, Chiêu
 * Thiên Mệnh của tướng mặc skin trong hàm này, nên cả dải mặc định viết cứng trong hiệu ứng riêng của phe (vfx/custom) cũng theo
 * dải skin. Ngoài phạm vi này không đổi gì.
 */
export function withRampOverride<T>(name: string | null, fn: () => T): T {
  const prev = override;
  override = name;
  try { return fn(); } finally { override = prev; }
}

/** Toạ độ v của một dải trong texture (giữa dải). */
export function rampV(name: RampName): number {
  const i = RAMP_NAMES.indexOf(override && name !== 'ink' ? override : name);
  return (Math.max(0, i) * ROW_H + ROW_H / 2) / (CAP * ROW_H);
}

/** Chọn dải gần nhất theo màu chiêu cũ (trường color), để mọi tướng có dải ngay khi chưa sửa dữ liệu. */
export function rampFor(color: number): RampName {
  const r = (color >> 16) & 255, g = (color >> 8) & 255, b = color & 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx - mn < 40) return 'silver';
  let h = 0;
  const d = mx - mn;
  if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h >= 340) return 'blood';
  if (h < 15) return 'ember';
  if (h < 38) return 'fire';
  if (h < 60) return 'gold';
  if (h < 95) return 'poison';
  if (h < 165) return 'jade';
  if (h < 195) return 'water';
  if (h < 235) return 'frost';
  if (h < 265) return 'thunder';
  if (h < 300) return 'violet';
  return 'sakura';
}
