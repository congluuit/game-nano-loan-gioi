// Thanh tiền tệ trên cùng màn Nhà: vàng, kim cương (BAR_ITEMS trong items.json).
// Lớp cur-* ở styles.css (tông Sơn Thủy: viên đá mực bo tròn, nút cộng ngọc); tên cũ currency-* giữ kèm vì shop.css còn nhắm tới.
// Không đọc store, nhận items qua props. Số đổi thì nhảy nhẹ; chạm 5 lần vào ô vàng trong 2 giây thì gọi onSecret.
// Mỗi ô có data-fly-target="<id>" làm đích cho flyTo (components/motion); số tăng mà màn đã báo nguồn
// bằng markFlySource thì đồ bay từ nguồn về ô (flyOnGain).
import { useEffect, useRef, useState } from 'react';
import { BAR_ITEMS } from '@nxt/data';
import type { ItemId } from '@nxt/data';
import { ItemIcon } from './ItemIcon';
import { fmt, short, uiSfx } from './kit';
import { flyOnGain } from './motion';

export interface CurrencyBarProps {
  /** state.items của người chơi. */
  items: Readonly<Record<ItemId, number>>;
  /** Vật phẩm hiện, mặc định BAR_ITEMS. */
  show?: readonly ItemId[];
  /** Bấm nút cộng cạnh một tiền tệ (cửa hàng, để phase sau). Không truyền thì ẩn nút. */
  onPlus?: (item: ItemId) => void;
  /** Chỉ các tiền tệ này có nút cộng (màn Nhà: chỉ Kim Cương, mở Nạp). Không truyền thì mọi ô có nút khi có onPlus. */
  plus?: readonly ItemId[];
  /** Gọi khi chạm 5 lần liên tiếp vào ô vàng trong 2 giây (mở DevPanel). */
  onSecret?: () => void;
  /** hud (TopHud): viên tối 24px, số 13px không viền, dấu cộng là nửa vòng ngọc dính mép phải viên. */
  variant?: 'default' | 'hud';
  className?: string;
}

const SECRET_ITEM: ItemId = 'vang';
const SECRET_TAPS = 5;
const SECRET_WINDOW_MS = 2000;

/** Số trên thanh: đủ chữ số tới 999.999, lớn hơn thì rút gọn để không tràn ở khung 390px. */
const barNum = (n: number) => (n < 1e6 ? fmt(n) : short(n));

export function CurrencyBar({ items, show = BAR_ITEMS, onPlus, plus, onSecret, variant = 'default', className = '' }: CurrencyBarProps) {
  const hud = variant === 'hud';
  // Số lần đổi của từng ô, dùng làm key để animation nhảy chạy lại mỗi lần đổi. Lần mount đầu không nhảy.
  const prev = useRef<Record<string, number> | null>(null);
  const chips = useRef<Record<string, HTMLDivElement | null>>({});
  const [bumps, setBumps] = useState<Record<string, number>>({});
  useEffect(() => {
    const cur: Record<string, number> = {};
    for (const id of show) cur[id] = items[id] ?? 0;
    const last = prev.current;
    prev.current = cur;
    if (!last) return;
    const changed = show.filter(id => last[id] !== cur[id]);
    if (changed.length === 0) return;
    for (const id of changed) {
      const el = chips.current[id];
      if (el && (cur[id] ?? 0) > (last[id] ?? 0)) flyOnGain(id, el);
    }
    setBumps(b => {
      const next = { ...b };
      for (const id of changed) next[id] = (next[id] ?? 0) + 1;
      return next;
    });
  }, [items, show]);

  // Đếm chạm bí mật: giữ mốc thời gian các lần chạm trong cửa sổ 2 giây.
  const taps = useRef<number[]>([]);
  const secretTap = (id: ItemId) => {
    if (id !== SECRET_ITEM || !onSecret) return;
    const now = performance.now();
    taps.current = taps.current.filter(t => now - t <= SECRET_WINDOW_MS);
    taps.current.push(now);
    if (taps.current.length >= SECRET_TAPS) {
      taps.current = [];
      onSecret();
    }
  };

  return (
    <div className={`cur-bar currency-bar ${hud ? 'cur-hud' : ''} ${className}`} data-testid="currency-bar">
      {show.map(id => {
        const n = items[id] ?? 0;
        const bump = bumps[id] ?? 0;
        const hasPlus = !!onPlus && (!plus || plus.includes(id));
        return (
          <div
            key={id}
            ref={el => { chips.current[id] = el; }}
            className={`cur-chip currency-chip tone-${id} ${hasPlus ? 'has-plus' : ''} ${bump ? 'is-bump' : ''}`}
            data-testid={`currency-${id}`}
            data-fly-target={id}
            data-bump={bump}
            onClick={() => secretTap(id)}
            data-item-tap="hold"
          >
            <ItemIcon item={id} size={hud ? 22 : 24} className="cur-icon" />
            <span key={bump} className={`cur-num currency-num num ${bump ? 'is-bump' : ''}`} title={fmt(n)}>{barNum(n)}</span>
            {hasPlus && onPlus && (
              <button
                type="button"
                className="cur-plus currency-plus"
                data-sfx="none"
                onClick={e => { e.stopPropagation(); uiSfx('click'); onPlus(id); }}
                aria-label={`Thêm ${id}`}
                data-testid={`currency-plus-${id}`}
              >+</button>
            )}
          </div>
        );
      })}
    </div>
  );
}
