// Hộp chi tiết vật phẩm dùng chung: chạm icon vật phẩm ở bất kỳ màn nào (ItemIcon gọi openItemDetail) hoặc giữ lâu icon nằm
// trong nút. Hiện ảnh lớn, tên, loại, bậc, số đang có, mô tả, vé mỗi ngày. Gắn một lần ở App (ItemDetailLayer), nằm trên
// popup thưởng và màn lễ. Chạm nền hoặc Escape để đóng.
// dòng "Lấy ở" (sourceNames của HeroCost, theo itemSources của @nxt/core) và nút Đi lấy (goGet, đóng hộp rồi mở nơi
// lấy). Đang trong trận thì chỉ hiện dòng nơi lấy, không có nút. data-testid: item-detail-src, item-detail-go.
import { useEffect } from 'react';
import { itemDef } from '@nxt/data';
import type { ItemType } from '@nxt/data';
import { useGame } from '../store';
import { goGet, sourceNames } from './HeroCost';
import { JadeButton } from './ui';
import { ItemIcon } from './ItemIcon';
import { fmt } from './kit';
import { closeItemDetail, useItemDetail } from './itemDetailStore';
import './item-detail.css';

export { openItemDetail, closeItemDetail } from './itemDetailStore';

const TYPE_NAME: Record<ItemType, string> = {
  currency: 'Tiền tệ', material: 'Nguyên liệu', ticket: 'Vé', shard: 'Mảnh tướng', chest: 'Rương', cosmetic: 'Trang trí'
};
const RARITY_NAME = ['', 'Phổ thông', 'Tốt', 'Hiếm', 'Quý', 'Cực phẩm'];

export function ItemDetailLayer() {
  const { item, qty } = useItemDetail();
  const owned = useGame(s => (item ? s.state.items[item] ?? 0 : 0));
  const inBattle = useGame(s => s.screen === 'battle');
  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeItemDetail(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [item]);
  if (!item) return null;
  const def = itemDef(item);
  const sources = sourceNames(item);
  return (
    <div className="itd-veil" onClick={e => { e.stopPropagation(); closeItemDetail(); }} data-testid="item-detail" role="dialog" aria-modal="true" aria-label={def.name}>
      <div className={`itd-box silk rarity-${def.rarity}`} onClick={e => e.stopPropagation()}>
        <div className="itd-head">
          <ItemIcon item={item} qty={qty} size={76} detail={false} />
          <div className="itd-meta">
            <div className="itd-name title-brush-ink">{def.name}</div>
            <div className="itd-chips">
              <span className="chip itd-rar">{RARITY_NAME[def.rarity]}</span>
              <span className="chip">{TYPE_NAME[def.type]}</span>
            </div>
            <div className="itd-owned">Đang có <b className="num">{fmt(owned)}</b>{qty > 1 && <> · lần này <b className="num">x{fmt(qty)}</b></>}</div>
          </div>
        </div>
        <p className="itd-desc">{def.desc}</p>
        {def.daily ? <p className="itd-note">Mỗi ngày nhận thêm {fmt(def.daily)}, giữ tối đa {fmt(def.cap ?? def.daily)}.</p> : null}
        {sources.length > 0 && (
          <div className="itd-src" data-testid="item-detail-src">
            <span className="itd-src-text">
              Lấy ở: {sources.map(s => (s.locked ? `${s.name} (chưa mở)` : s.name)).join(', ')}
            </span>
            {!inBattle && (
              <JadeButton size="sm" onClick={() => { closeItemDetail(); goGet(item); }} data-testid="item-detail-go">Đi lấy</JadeButton>
            )}
          </div>
        )}
        <div className="itd-hint">Chạm chỗ trống để đóng</div>
      </div>
    </div>
  );
}
