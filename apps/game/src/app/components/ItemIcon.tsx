// Icon vật phẩm từ items.json. Ảnh theo itemIcon(item, qty) (kinh nghiệm đổi bình Sơ, Trung, Cao theo số lượng).
// Chưa có ảnh hoặc ảnh lỗi tải thì hiện chữ viết tắt trên nền màu theo kiểu, viền trong theo bậc hiếm.
import { useEffect, useRef, useState } from 'react';
import { itemDef, itemIcon } from '@nxt/data';
import type { ItemId } from '@nxt/data';
import { short as shortNum } from './kit';
import { openItemDetail } from './itemDetailStore';
import './reward.css';
import './item-icon.css';
import { assetUrl } from '../../assets/url';

export interface ItemIconProps {
  item: ItemId;
  /** Số lượng: quyết định ảnh theo bậc (kinh nghiệm) và chữ số góc dưới khi showQty. */
  qty?: number;
  /** Cạnh ô, px. */
  size?: number;
  showQty?: boolean;
  className?: string;
  /**
   * Mở hộp chi tiết vật phẩm (mặc định bật). Icon đứng riêng: chạm là mở. Icon nằm trong nút, liên kết hoặc phần tử có
   * data-item-tap="hold" (ô mua, ô nhận điểm danh): chạm vẫn là việc của nút, giữ 0,45 giây mới mở chi tiết.
   */
  detail?: boolean;
}

/** Thời gian giữ để mở chi tiết khi icon nằm trong nút. */
const HOLD_MS = 450;
const HOST_SEL = 'button, a, [role="button"], [data-item-tap="hold"]';

/** Chạm hoặc giữ lâu để mở chi tiết. Giữ lâu thì nuốt cú click ngay sau đó để nút cha không chạy. */
function useDetailTap(item: ItemId, qty: number, on: boolean) {
  const timer = useRef<number>(0);
  const fired = useRef(false);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (!on) return {};
  const inHost = (el: HTMLElement) => !!el.parentElement?.closest(HOST_SEL);
  return {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      fired.current = false;
      if (!inHost(e.currentTarget)) return;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        fired.current = true;
        openItemDetail(item, qty);
        const swallow = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); };
        window.addEventListener('click', swallow, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 600);
      }, HOLD_MS);
    },
    onPointerUp: () => window.clearTimeout(timer.current),
    onPointerLeave: () => window.clearTimeout(timer.current),
    onPointerCancel: () => window.clearTimeout(timer.current),
    onContextMenu: (e: React.MouseEvent) => { if (fired.current) e.preventDefault(); },
    onClick: (e: React.MouseEvent<HTMLDivElement>) => {
      if (fired.current || inHost(e.currentTarget)) return;
      e.stopPropagation();
      openItemDetail(item, qty);
    }
  };
}

/** Đường ảnh đã lỗi một lần trong phiên: lần sau không thử lại để khỏi nháy và khỏi thêm 404. */
const missing = new Set<string>();
/** Đường ảnh đã tải xong một lần: lần sau hiện ảnh ngay, không qua chữ viết tắt. */
const loaded = new Set<string>();

const initialState = (src: string | null | undefined): 'loading' | 'ok' | 'err' =>
  !src || missing.has(src) ? 'err' : loaded.has(src) ? 'ok' : 'loading';

export function ItemIcon({ item, qty = 1, size = 48, showQty, className = '', detail = true }: ItemIconProps) {
  const def = itemDef(item);
  const tap = useDetailTap(item, qty, detail);
  const raw = itemIcon(item, qty);
  const src = raw ? assetUrl(raw) : raw;
  const [state, setState] = useState(() => initialState(src));

  // Đổi item hoặc đổi bậc ảnh (qty vượt mốc) thì thử tải lại. Bỏ qua lần gắn đầu: ảnh có sẵn trong cache trình duyệt có thể đã
  // báo onLoad trước effect, đặt lại về loading lúc đó làm icon kẹt ở chữ viết tắt.
  const shown = useRef(src);
  useEffect(() => {
    if (shown.current === src) return;
    shown.current = src;
    setState(initialState(src));
  }, [src]);

  const showImg = !!src && state !== 'err';
  const showShort = state !== 'ok';
  const small = size < 32;
  return (
    <div
      className={`item-icon item-type-${def.type} item-rarity-${def.rarity} ${small ? 'item-sm' : ''} ${detail ? 'is-tappable' : ''} ${className}`}
      style={{ width: size, height: size }}
      {...tap}
      title={def.name}
      aria-label={def.name}
    >
      {showShort && <span className={`item-short len-${Math.min(3, def.short.length)}`}>{def.short}</span>}
      {showImg && (
        <img
          src={src}
          alt=""
          draggable={false}
          className={state === 'ok' ? 'is-loaded' : ''}
          onLoad={() => { loaded.add(src); setState('ok'); }}
          onError={() => { missing.add(src); setState('err'); }}
        />
      )}
      {showQty && <span className="item-qty num">{shortNum(qty)}</span>}
    </div>
  );
}
