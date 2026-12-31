// Lớp gây chú ý (lớp 3 mục "Lớp gây chú ý"): cờ tắt chuyển động dùng chung cho
// thanh điều hướng, viền sống thẻ quý, icon ưu đãi nổ sáng và toast. Tắt khi settings.quality là low, settings.reduceMotion
// hoặc hệ điều hành báo prefers-reduced-motion.
import { useEffect, useState } from 'react';
import { useGame } from './store';

const REDUCED = '(prefers-reduced-motion: reduce)';

function osReduced() {
  return typeof matchMedia === 'function' && matchMedia(REDUCED).matches;
}

/** Đọc ngay lúc gọi (cho bộ hẹn giờ ngoài React). */
export function attnMotionOff(): boolean {
  const s = useGame.getState().state.settings;
  return s.quality === 'low' || !!s.reduceMotion || osReduced();
}

/** Hook: true khi phải đứng yên. Đổi cài đặt hay media query giữa chừng thì cập nhật. */
export function useAttnMotionOff(): boolean {
  const low = useGame(s => s.state.settings.quality === 'low' || !!s.state.settings.reduceMotion);
  const [os, setOs] = useState(osReduced);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(REDUCED);
    const on = () => setOs(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return low || os;
}
