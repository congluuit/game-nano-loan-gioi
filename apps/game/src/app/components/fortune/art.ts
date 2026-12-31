// Ảnh của màn Xin Xăm ở public/ui/fortune. READY false thì vẽ bằng hình tạm trong mã.
import { assetUrl } from '../../../assets/url';

const READY = true;
const at = (name: string) => (READY ? assetUrl(`/ui/fortune/${name}.webp`) : null);

export const fortuneArt = {
  bg: at('bg'),
  tube: at('tube'),
  slip: at('slip'),
  smoke: at('smoke'),
  tet: at('tet'),
  tetTag: at('tet_tag'),
  back: at('card_back'),
  /** Đường dẫn gốc cho canvas (loadCardImage tự thêm tên miền). */
  cardPath: (rank: string) => (READY ? `/ui/fortune/card_${rank}.webp` : null),
  card: (rank: string) => at(`card_${rank}`)
};
