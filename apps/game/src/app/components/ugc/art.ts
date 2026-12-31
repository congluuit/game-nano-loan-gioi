// Ảnh của Ra Đề, do art/ugc/build.py xuất ra public/ui/ugc. READY false thì vẽ bằng hình tạm trong mã.
import { assetUrl } from '../../../assets/url';

const READY = true;
const at = (name: string) => (READY ? assetUrl(`/ui/ugc/${name}.webp`) : null);

export const ugcArt = { bg: at('bg'), empty: at('empty'), seal: at('seal') };
