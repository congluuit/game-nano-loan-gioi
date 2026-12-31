// Ảnh nội thất, do art/dorm_furniture/build.py xuất ra public/ui/dorm/decor.webp (một tấm gộp, thứ tự ô theo decor.items trong
// dorm.json) và partition.webp. READY false thì vẽ gọn trong mã.
import { assetUrl } from '../../../assets/url';

export const DECOR_ART_READY = true;
export const DECOR_COLS = 6;
export const decorSheet = assetUrl('/ui/dorm/decor.webp');
export const partitionArt = assetUrl('/ui/dorm/partition.webp');
