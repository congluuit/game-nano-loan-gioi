// Cờ tắt chuyển động trang trí dùng chung cho AmbientLayer, HomeFx, HomeCrew: tắt khi
// settings.quality là low, settings.reduceMotion hoặc hệ điều hành yêu cầu prefers-reduced-motion.
import { useGame } from '../app/store';

const REDUCED = '(prefers-reduced-motion: reduce)';

export function motionOff(): boolean {
  const s = useGame.getState().state.settings;
  return s.quality === 'low' || !!s.reduceMotion || (typeof matchMedia === 'function' && matchMedia(REDUCED).matches);
}

/** Gọi cb(off) mỗi khi trạng thái tắt, bật đổi (store hoặc media query). Trả hàm hủy theo dõi. */
export function watchMotion(cb: (off: boolean) => void): () => void {
  let last = motionOff();
  const check = () => { const off = motionOff(); if (off !== last) { last = off; cb(off); } };
  const unsub = useGame.subscribe(check);
  const mq = typeof matchMedia === 'function' ? matchMedia(REDUCED) : null;
  mq?.addEventListener('change', check);
  return () => { unsub(); mq?.removeEventListener('change', check); };
}

/** Hệ số số hạt theo chất lượng: Cao đủ, Tự động ba phần tư, Thấp không có hạt. */
export function qualityFactor(): number {
  const q = useGame.getState().state.settings.quality;
  return q === 'high' ? 1 : q === 'auto' ? 0.75 : 0;
}
