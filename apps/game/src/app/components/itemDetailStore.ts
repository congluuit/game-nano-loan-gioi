// Trạng thái hộp chi tiết vật phẩm (ItemDetail.tsx). Tách riêng để ItemIcon gọi mở mà không phải nhập ItemDetail.
import { create } from 'zustand';
import type { ItemId } from '@nxt/data';
import { uiSfx } from './kit';

export interface ItemDetailState { item: ItemId | null; qty: number }
export const useItemDetail = create<ItemDetailState>(() => ({ item: null, qty: 1 }));

/** Mở hộp chi tiết; qty là số lượng đang xem (ảnh theo bậc, dòng "lần này"), không phải số đang có. */
export function openItemDetail(item: ItemId, qty = 1) {
  uiSfx('click');
  useItemDetail.setState({ item, qty });
}
export const closeItemDetail = () => useItemDetail.setState({ item: null });
