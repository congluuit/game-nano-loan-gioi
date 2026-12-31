// Ảnh Chợ Phiên ở public/ui/market. MARKET_ART_READY false thì dùng tranh có sẵn và hình vẽ trong mã.
import { marketData } from '@nxt/data';
import { assetUrl } from '../../../assets/url';

export const MARKET_ART_READY = true;

export const marketArt = {
  bg: assetUrl(MARKET_ART_READY ? '/ui/market/bg_tall.webp' : `/${marketData.bg}`),
  banner: assetUrl(MARKET_ART_READY ? '/ui/modes/market.webp' : `/${marketData.bg}`)
};

const INK = '#14201d';
const WICKER = ['#8b9a78', '#b9a27c', '#7f9aa0', '#a58a72', '#8c6f6a'];

/** Kiện hàng theo bậc: rổ rau, gánh bánh, thúng cá, sọt gốm, rương lụa. */
export function CrateArt({ tier, size = 48 }: { tier: number; size?: number }) {
  if (MARKET_ART_READY) return <img src={assetUrl(`/ui/market/crate_${tier}.webp`)} alt="" width={size} height={size} draggable={false} style={{ flex: 'none' }} />;
  const fill = WICKER[tier - 1]!;
  const line = { stroke: INK, strokeWidth: 3, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  const chest = tier === 5;
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden style={{ flex: 'none' }}>
      {tier === 1 && <path d="M10 22c-3-9 6-12 9-6 1-10 12-10 11 0 5-6 12-1 8 6z" fill="#6f8f63" {...line} />}
      {tier === 2 && <><circle cx="17" cy="18" r="9" fill="#e4d6b4" {...line} /><circle cx="31" cy="18" r="9" fill="#d6c49c" {...line} /></>}
      {tier === 3 && <path d="M9 21c5-11 17-13 24-5l6-5v13H9z" fill="#93a9a8" {...line} />}
      {tier === 4 && <><path d="M12 22V14h4v-4h7v4h4v8z" fill="#c9d4cd" {...line} /><path d="M27 22c-2-8 12-8 10 0z" fill="#9fb3b0" {...line} /></>}
      {chest
        ? <><path d="M7 22c0-14 34-14 34 0v18H7z" fill={fill} {...line} /><path d="M7 25h34" {...line} /><rect x="20" y="21" width="8" height="9" rx="2" fill="#b59d68" {...line} /></>
        : <><path d="M6 22h36l-5 19H11z" fill={fill} {...line} /><path d="M9 31h30M18 23l2 17M30 23l-2 17" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" /></>}
    </svg>
  );
}

/** Sạp theo cấp: thêm cột, thêm đèn vải, thêm mái ngói. */
export function StallArt({ level }: { level: number }) {
  if (MARKET_ART_READY) return <img className="mk-stall-art" src={assetUrl(`/ui/market/stall_${level}.webp`)} alt="" draggable={false} />;
  const line = { stroke: INK, strokeWidth: 4, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  const roof = ['#a9987a', '#6d8f80', '#8f5a4c'][level - 1] ?? '#a9987a';
  return (
    <svg className="mk-stall-art" viewBox="0 0 200 150" aria-hidden>
      <path d="M30 60v82M170 60v82" {...line} strokeWidth="9" />
      <path d="M22 100h156v34H22z" fill="#8a6f55" {...line} />
      <path d="M22 100h156l-8-13H30z" fill="#a98b69" {...line} />
      <path d="M40 87c4-16 28-16 32 0M84 87c4-20 30-20 34 0M130 87c3-13 26-13 29 0" fill="#9aa88a" {...line} />
      <path d="M12 58 34 22h132l22 36z" fill={roof} {...line} />
      <path d="M12 58c5 13 24 13 29 0 5 13 24 13 30 0 5 13 24 13 29 0 5 13 24 13 30 0 5 13 24 13 29 0 5 13 24 13 29 0" fill="#e2d8bf" {...line} />
      {level >= 2 && <path d="M100 22V8M100 8l24 6-24 6" fill="#b06a52" {...line} />}
      {level >= 3 && <path d="M30 22c-10-2-16-8-18-14 16 6 160 6 176 0-2 6-8 12-18 14z" fill="#75483e" {...line} />}
    </svg>
  );
}
