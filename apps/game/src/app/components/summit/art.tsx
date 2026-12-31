// Art của Giải Đỉnh Cao: ảnh ở public/ui/summit/:
// bg (nền nhánh đấu), trophy, banner (dải nhà vô địch, lòng giấy x 0,083 tới 0,915, y 0,18 tới 0,61), badge_<vòng>. Ảnh lỗi thì rơi
// về hình tạm bằng CSS (lớp sm-*-fb ở screens/summit.css): huy hiệu vòng là đĩa đá có tên vòng, cúp là chén hai quai cắt
// bằng clip-path, xu dự đoán là đồng tiền lỗ vuông.
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { SummitStage } from '@nxt/data';
import { assetUrl } from '../../../assets/url';
import { stageName } from './text';

/** Đường dẫn ảnh public/ui/summit/<name>.webp (qua assetUrl cho bản build đọc R2). */
export const summitArt = (name: string) => assetUrl(`/ui/summit/${name}.webp`);

/** Ảnh của art-summit; lỗi thì hiện fallback (mặc định không gì). */
function ArtImg({ src, size, className, fallback }: { src: string; size: number; className: string; fallback: ReactNode }) {
  const [bad, setBad] = useState(false);
  if (bad) return <>{fallback}</>;
  return <img className={className} src={src} alt="" width={size} height={size} draggable={false} decoding="async" onError={() => setBad(true)} />;
}

/** Huy hiệu vòng đấu (badge_<vòng>), lỗi thì đĩa đá có tên vòng. */
export function StageBadge({ stage, size = 40 }: { stage: SummitStage; size?: number }) {
  return (
    <ArtImg src={summitArt(`badge_${stage}`)} size={size} className="sm-badge-img"
      fallback={<span className={`sm-badge-fb is-${stage}`} style={{ width: size, height: size, fontSize: Math.max(8, size * 0.22) }} aria-hidden>{stageName(stage)}</span>} />
  );
}

/** Cúp vô địch (trophy), lỗi thì chén hai quai CSS. */
export function Trophy({ size = 64 }: { size?: number }) {
  return (
    <ArtImg src={summitArt('trophy')} size={size} className="sm-trophy-img"
      fallback={<span className="sm-trophy-fb" style={{ width: size, height: size }} aria-hidden><i /></span>} />
  );
}

/** Icon xu dự đoán (vật phẩm xu_dudoan), lỗi thì đồng tiền lỗ vuông CSS. */
export function PredictCoin({ size = 18 }: { size?: number }) {
  return (
    <ArtImg src={assetUrl('/ui/items/xu_dudoan.webp')} size={size} className="sm-coin-img"
      fallback={<span className="sm-coin-fb" style={{ width: size, height: size }} aria-hidden />} />
  );
}

/** Dải nhà vô địch (banner, 720x302): tên viết mực trên lòng giấy; ảnh lỗi thì dải son CSS. */
export function ChampBanner({ name, className = '' }: { name: string; className?: string }) {
  const [bad, setBad] = useState(false);
  return (
    <div className={`sm-banner ${bad ? 'is-fb' : ''} ${className}`}>
      {!bad && <img src={summitArt('banner')} alt="" draggable={false} decoding="async" onError={() => setBad(true)} />}
      <span className="sm-banner-name title-brush">{name}</span>
    </div>
  );
}
