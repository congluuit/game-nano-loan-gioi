// Ảnh Khu Tập Thể ở public/ui/dorm. DORM_ART_READY false thì cảnh và đạo cụ vẽ gọn trong mã.
import { assetUrl } from '../../../assets/url';

export const DORM_ART_READY = true;

export const dormArt = (name: string): string => assetUrl(`/ui/dorm/${name}.webp`);
/** Thẻ ở màn Chiến: chưa có tranh riêng thì mượn nền chương đồng quê. */
export const dormBanner = assetUrl(DORM_ART_READY ? '/ui/modes/dorm.webp' : '/bg/ch01.webp');
