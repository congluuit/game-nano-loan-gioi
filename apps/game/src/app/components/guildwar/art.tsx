// Art của Bang chiến: ảnh ở public/ui/guildwar/.
// Ảnh lỗi thì rơi về hình tạm bằng CSS (lớp gw-*-fb ở screens/guildwar.css): sao cắt bằng clip-path, cờ đuôi én, đĩa kim nhũ.
// Hình trắng xám (flag, pennant, crest, cell_gray, gate_gray) tô màu bang như RelicArt của Mê Cung: nền màu bang cắt theo hình bằng
// mask-image, ảnh đè lên bằng mix-blend-mode multiply (README art-war).
import { useState } from 'react';
import type { CSSProperties } from 'react';
import { assetUrl } from '../../../assets/url';

/** Đường dẫn ảnh public/ui/guildwar/<name>.webp (qua assetUrl cho bản build đọc R2). */
export const warArt = (name: string) => assetUrl(`/ui/guildwar/${name}.webp`);

/** Nền bản đồ hai thành ba cổng (780x1560). */
export const WAR_MAP_BG = () => warArt('bg_map');

/** Ảnh nhỏ của art-war; lỗi thì không hiện gì (chỗ đó vẫn có chữ). */
export function WarIcon({ name, size = 20, className = '' }: { name: string; size?: number; className?: string }) {
  const [bad, setBad] = useState(false);
  if (bad) return null;
  return <img className={`gw-icon ${className}`} src={warArt(name)} alt="" width={size} height={size} draggable={false} decoding="async" onError={() => setBad(true)} />;
}

/** Một ngôi sao: star_on, star_off của art-war, lỗi thì hình sao CSS. */
export function WarStar({ on, size = 14 }: { on: boolean; size?: number }) {
  const [bad, setBad] = useState(false);
  if (!bad) {
    return <img className={`gw-star-img ${on ? '' : 'is-off'}`} src={warArt(on ? 'star_on' : 'star_off')} alt="" width={size} height={size} draggable={false} decoding="async" onError={() => setBad(true)} />;
  }
  return <span className={`gw-star ${on ? 'is-on' : ''}`} style={{ width: size, height: size }} aria-hidden />;
}

/** Hàng 3 sao, sáng n sao. */
export function StarRow({ n, size = 14, className = '' }: { n: number; size?: number; className?: string }) {
  return (
    <span className={`gw-stars ${className}`} aria-label={`${n} sao`}>
      {[0, 1, 2].map(i => <WarStar key={i} on={i < n} size={size} />)}
    </span>
  );
}

/** Hình trắng xám tô màu phe: ta lam ngọc, địch son (lớp is-us, is-them ở CSS đặt --side). */
export function Tinted({ name, side, size = 32, className = '' }: { name: string; side: 'us' | 'them'; size?: number; className?: string }) {
  const url = `url(${warArt(name)})`;
  const style = { width: size, height: size, '--gw-img': url } as CSSProperties;
  return <span className={`gw-tint is-${side} ${className}`} style={style} aria-hidden />;
}

/** Cờ bang tô màu phe (flag của art-war). */
export function WarFlag({ side, size = 34 }: { side: 'us' | 'them'; size?: number }) {
  return <Tinted name="flag" side={side} size={size} className="gw-flag" />;
}

/** Huy chương Bang chiến (icon vật phẩm huy_bangchien), lỗi thì đĩa kim nhũ CSS. */
export function WarMedal({ size = 40 }: { size?: number }) {
  const [bad, setBad] = useState(false);
  if (!bad) {
    return <img className="gw-medal-img" src={assetUrl('/ui/items/huy_bangchien.webp')} alt="" width={size} height={size} draggable={false} onError={() => setBad(true)} />;
  }
  return <span className="gw-medal" style={{ width: size, height: size }} aria-hidden />;
}
