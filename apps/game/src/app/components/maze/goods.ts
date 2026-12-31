// Món của thương nhân Mê Cung. Id món theo core và data: 'heal' (hồi máu cả đội), 'relic:<id di vật>',
// 'merc:<id tướng>'; giá lấy từ offer.prices của mazeView (cùng thứ tự với offer.ids).
import { content, mazeData } from '@nxt/data';
import { mt, relicName } from './text';

export interface MerchantGood { id: string; kind: 'heal' | 'relic' | 'merc'; name: string; relic?: string; hero?: string }

export function merchantGood(id: string): MerchantGood {
  if (id.startsWith('relic:')) {
    const relic = id.slice(6);
    return { id, kind: 'relic', name: relicName(relic), relic };
  }
  if (id.startsWith('merc:')) {
    const hero = id.slice(5);
    return { id, kind: 'merc', name: content.heroes[hero]?.name ?? hero, hero };
  }
  return { id, kind: 'heal', name: mt('merchant_heal') };
}

/** Phần máu bình thuốc của thương nhân hồi (phần trăm). */
export const merchantHealPct = () => Math.round(((mazeData as unknown as { merchant?: { heal?: number } }).merchant?.heal ?? 0.35) * 100);
