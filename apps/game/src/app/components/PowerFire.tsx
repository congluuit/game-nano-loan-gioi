// Lửa sau số Lực chiến (thay vệt cọ vàng và vệt sáng 8 giây mới lướt một lần của .pw-brush).
// Texture trắng nền đen public/ui/power/fire.webp: dải lưỡi lửa nét bút lông lặp ngang, chân
// lửa ở đáy ảnh. Tô màu một lần bằng canvas (độ sáng thành alpha, độ sáng chọn màu trên dải FIRE_RAMP: tối là than son, sáng là
// ngà) rồi gắn data URL vào biến --pw-fire-img trên gốc, như frameFxTex.ts của khung tướng: lớp lửa chỉ còn background-image
// trượt bằng transform, không mặt nạ ảnh trên phần tử đang chạy. Hai lớp trượt ngược chiều, khác tốc độ, cộng nhịp bùng lên
// xuống ở khung ngoài (power.css .pw-fire). Màu trầm: không vàng chói, không lóa.
// Chưa tải xong ảnh thì không có lửa (biến chưa đặt), giảm chuyển động thì lửa đứng yên.
import { assetUrl } from '../../assets/url';

type Rgb = [number, number, number];
/** Dải màu theo độ sáng 0..1: than son trầm, son, cam đất, kim nhũ, ngà. */
const FIRE_RAMP: [number, Rgb][] = [
  [0, [70, 18, 12]],
  [0.3, [150, 46, 26]],
  [0.55, [204, 104, 48]],
  [0.8, [228, 172, 96]],
  [1, [246, 228, 186]]
];

function rampAt(t: number): Rgb {
  for (let i = 1; i < FIRE_RAMP.length; i++) {
    const [t1, c1] = FIRE_RAMP[i]!;
    const [t0, c0] = FIRE_RAMP[i - 1]!;
    if (t <= t1) {
      const k = (t - t0) / Math.max(1e-6, t1 - t0);
      return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k];
    }
  }
  return FIRE_RAMP[FIRE_RAMP.length - 1]![1];
}

let started = false;

/** Nạp và tô texture lửa một lần cho cả app; gọi lại không làm gì. */
export function ensureFireImage(): void {
  if (started || typeof document === 'undefined') return;
  started = true;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => {
    try {
      const w = img.naturalWidth, h = img.naturalHeight;
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const g = cv.getContext('2d');
      if (!g) return;
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, w, h);
      const px = d.data;
      for (let i = 0; i < px.length; i += 4) {
        const l = (px[i]! * 0.299 + px[i + 1]! * 0.587 + px[i + 2]! * 0.114) / 255;
        const c = rampAt(l);
        px[i] = c[0];
        px[i + 1] = c[1];
        px[i + 2] = c[2];
        // Alpha theo độ sáng, mép mềm: dưới 4% coi như nền đen.
        const a = Math.min(1, Math.max(0, (l - 0.04) / 0.4));
        px[i + 3] = Math.round(a * a * (3 - 2 * a) * 245);
      }
      g.putImageData(d, 0, 0);
      document.documentElement.style.setProperty('--pw-fire-img', `url("${cv.toDataURL('image/png')}")`);
    } catch {
      /* canvas bị chặn (ảnh khác nguồn): không có lửa, số vẫn hiện bình thường */
    }
  };
  img.src = assetUrl('/ui/power/fire.webp');
}

/** Lớp lửa đặt trong phần tử .pw-brush (position relative, isolation), nằm sau số. */
export function PowerFire({ className = '' }: { className?: string }) {
  ensureFireImage();
  return (
    <span className={`pw-fire ${className}`} aria-hidden data-testid="power-fire">
      <i className="pw-fire-l is-a" />
      <i className="pw-fire-l is-b" />
    </span>
  );
}
