// Hình di vật tô màu theo bậc. Một phần tử: ảnh xám làm nền nhân multiply với màu bậc, cùng ảnh làm mask
// nên phần trong suốt vẫn trong suốt; mặt sáng của ảnh ra đúng màu bậc, viền than vẫn đậm.
//   <RelicArt group="weapon" rarity={2} size={44} />
//   <RelicArt relic={def} size={44} />          tự chọn nhóm theo relicGroupOf(def), bậc theo def.rarity
//     group    nhóm hình (RELIC_GROUPS); bỏ trống thì lấy theo relic
//     rarity   1..3 (mặc định theo relic, không có thì 1)
//     tint     màu tô riêng (ghi đè màu bậc)
//     size     cạnh ô vuông px (mặc định 40)
import type { CSSProperties } from 'react';
import type { MazeRelicDef } from '@nxt/data';
import { assetUrl } from '../../../../assets/url';
import { RELIC_TINT, rarityOf, relicGroupArt, relicGroupOf } from './relicGroups';
import type { RelicGroup } from './relicGroups';
import { relicOwnArt } from '../art';
import './maze-fx.css';

export interface RelicArtProps {
  group?: RelicGroup;
  relic?: MazeRelicDef;
  rarity?: number;
  tint?: string;
  size?: number;
  className?: string;
  style?: CSSProperties;
}

export function RelicArt({ group, relic, rarity, tint, size = 40, className = '', style }: RelicArtProps) {
  const own = group ? null : relicOwnArt(relic?.id);
  if (own) return <img src={assetUrl(own)} alt="" width={size} height={size} draggable={false} className={className} style={style} />;
  const g = group ?? relicGroupOf(relic);
  const r = rarityOf(rarity ?? relic?.rarity ?? 1);
  const url = `url("${assetUrl(relicGroupArt(g))}")`;
  return (
    <span
      className={`mzfx-relic-art ${className}`}
      role="img"
      aria-hidden="true"
      data-group={g}
      style={{ width: size, height: size, '--mzfx-img': url, '--mzfx-tint': tint ?? RELIC_TINT[r], ...style } as CSSProperties}
    />
  );
}
