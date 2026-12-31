// Lối sang tiệm của chế độ chơi (Đấu trường, Boss, Cổng, Tháp, Mê Cung): Ô Chức Năng vẽ quầy hàng, nhãn "Tiệm"; bên trái
// tiền của tiệm (icon, tên, số đang có). Số đặt ngoài ô vì nhãn ô chỉ đủ chỗ cho một chữ ngắn.
import { itemDef } from '@nxt/data';
import type { ItemId } from '@nxt/data';
import { assetUrl } from '../../assets/url';
import { FitText } from './FitText';
import { IconTile } from './GameButtons';
import { ItemIcon } from './ItemIcon';
import { short } from './kit';
import './shop-tile.css';

export function ShopTile({ item, coins, onClick, testId, coinsTestId, showCoins = true, label = 'Tiệm', className = '' }: {
  item: ItemId; coins: number; onClick: () => void; testId?: string; coinsTestId?: string; showCoins?: boolean; label?: string; className?: string;
}) {
  return (
    <div className={`shop-tile ${className}`}>
      {showCoins && (
        <span className="shop-tile-coins">
          <ItemIcon item={item} size={26} />
          <span className="min-w-0 leading-tight">
            <FitText className="block text-[10.5px] font-bold text-muted">{itemDef(item).name}</FitText>
            <span className="num block text-[15px] font-extrabold text-gold" data-testid={coinsTestId}>{short(coins)}</span>
          </span>
        </span>
      )}
      <IconTile icon={assetUrl('/ui/icons/shop.webp')} label={label} onClick={onClick} data-testid={testId} />
    </div>
  );
}
