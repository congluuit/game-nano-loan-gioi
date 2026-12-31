// Một ô hàng của màn Cửa hàng: ảnh món (icon vật phẩm, chân dung tướng của món mảnh, khung trang bị
// theo phẩm), tên, số nhận mỗi lượt, giá sau giảm (giá gốc gạch ngang), nhãn giảm phần trăm, lượt còn, dấu Hết hàng.
// Ô chỉ hiển thị và báo bấm; khung mua ở screens/Shop.tsx. Kiểu ở screens/shop.css (lớp shop-slot*).
import type { CSSProperties } from 'react';
import type { ShopOffer } from '@nxt/core';
import { content, equipment, equipRarityById, itemDef, profileData, stickerData } from '@nxt/data';
import { equipRarityColor } from './EquipCard';
import type { EquipRarity } from '@nxt/data';
import { FlagImg } from './FlagImg';
import { Sticker } from './guild/common';
import { ItemIcon } from './ItemIcon';
import { Portrait } from './Portrait';
import { fmt, short, uiSfx } from './kit';
import { RARITY_COLOR } from '../rarity';
import '../screens/profile.css';

/** Màu bậc hiếm tướng của món mảnh (bản trầm của app/rarity.ts). */
export const SHARD_COLOR: Record<string, string> = RARITY_COLOR;

/** Bậc của Mảnh Vạn Năng: ba loại chung một icon nên ghi thêm nhãn bậc lên icon giá. */
const UNI_TAG: Record<string, string> = { manh_r: 'R', manh_sr: 'SR', manh_ssr: 'SSR' };

/** Icon tiền của giá (kèm nhãn bậc nếu là Mảnh Vạn Năng). */
export function PriceIcon({ item, size }: { item: string; size: number }) {
  return (
    <span className="shop-pi" data-uni={UNI_TAG[item]}>
      <ItemIcon item={item} size={size} />
    </span>
  );
}

/** Tên món: mảnh tướng ghi tên tướng, trang bị ghi phẩm và bậc, còn lại theo items.json. */
export function offerName(o: ShopOffer, tier: number): string {
  if (o.heroId) return `Mảnh ${content.heroes[o.heroId]?.name ?? o.heroId}`;
  // Món chọn tướng (Phòng Nhân Sự): người mua chọn tướng trong khung mua.
  if (o.good.shard && o.good.choose) return `Mảnh ${o.good.shard} tự chọn`;
  const eq = o.good.equip;
  if (eq) {
    const r = eq.rarity ? equipRarityById[eq.rarity]?.name ?? eq.rarity : 'Trang bị';
    const fixed = eq.set ? equipment.sets.find(x => x.id === eq.set)?.name ?? eq.set : '';
    if (fixed) return `${r} ${fixed} T${tier}`;
    return eq.choose ? `${r} chọn bộ T${tier}` : `${r} T${tier}`;
  }
  return o.item ? itemDef(o.item).name : o.good.id;
}

/** Khung trang bị chưa sinh (sinh lúc mua): viền màu phẩm, bậc, chữ tên bộ cố định, "Chọn bộ" hoặc "Ngẫu nhiên". */
export function EquipCrate({ rarity, tier, choose, setName, size }: { rarity?: EquipRarity; tier: number; choose?: boolean; setName?: string; size: number }) {
  const color = rarity ? equipRarityColor(rarity) : 'var(--color-paper-2)';
  return (
    <span className={`shop-crate ${rarity ? '' : 'is-any'}`} style={{ width: size, height: size, '--rarity': color } as CSSProperties}>
      <span className="shop-crate-lid" />
      <span className="shop-crate-band" />
      <span className="shop-crate-tier num">T{tier}</span>
      <span className="shop-crate-tag">{setName ?? (choose ? 'Chọn bộ' : 'Ngẫu nhiên')}</span>
    </span>
  );
}

/** Ảnh món của ô hàng hoặc khung mua. */
export function OfferArt({ offer: o, tier, size }: { offer: ShopOffer; tier: number; size: number }) {
  if (o.heroId) {
    const rarity = content.heroes[o.heroId]?.rarity ?? 'R';
    return (
      <span className="shop-shard" style={{ width: size, height: size, '--sc': SHARD_COLOR[rarity] ?? RARITY_COLOR.SR } as CSSProperties}>
        <Portrait heroId={o.heroId} className="shop-shard-face" />
        <span className={`shop-shard-tag ${rarity === 'SSR' ? 'is-ssr' : ''}`}>{rarity}</span>
      </span>
    );
  }
  if (o.good.shard && o.good.choose) {
    const rarity = o.good.shard;
    return (
      <span className="shop-shard is-choose" style={{ width: size, height: size, '--sc': SHARD_COLOR[rarity] ?? RARITY_COLOR.SR } as CSSProperties}>
        <span className="shop-shard-pick font-display">Tự chọn</span>
        <span className={`shop-shard-tag ${rarity === 'SSR' ? 'is-ssr' : ''}`}>{rarity}</span>
      </span>
    );
  }
  if (o.good.equip) {
    const eq = o.good.equip;
    const setName = eq.set ? equipment.sets.find(x => x.id === eq.set)?.name ?? eq.set : undefined;
    return <EquipCrate rarity={eq.rarity} tier={tier} choose={eq.choose} setName={setName} size={size} />;
  }
  // Khung bán ở Tiệm Meme xem ngay hình khung.
  const frame = profileData.frames.find(f => f.unlock.item && f.unlock.item === (o.item ?? o.good.item));
  if (frame) {
    return (
      <span className={`pf-frame pf-frame-${frame.id}`} style={{ display: 'block', width: size - 6, height: size - 6, '--pf-pad': `${Math.round(size * 0.1)}px` } as CSSProperties}>
        <Portrait heroId="tao_thao" className="pf-frame-face w-full" />
      </span>
    );
  }
  const meme = o.item ?? o.good.item;
  const sticker = stickerData.stickers.find(s => s.item === meme);
  if (sticker) return <Sticker id={sticker.id} size={size} />;
  const flag = profileData.flags.find(f => f.item === meme);
  if (flag) return <FlagImg id={flag.id} size={size} />;
  if (profileData.greetings.some(g => g.item === meme)) {
    return (
      <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
        <path d="M5 8h38v25H22l-9 9v-9H5z" fill="#eef0e4" stroke="#14201d" strokeWidth="3" strokeLinejoin="round" />
        <path d="M12 17h24M12 24h16" stroke="#4f6f66" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }
  return <ItemIcon item={meme ?? 'vang'} qty={o.qty} size={size} />;
}

export interface ShopSlotProps {
  offer: ShopOffer;
  /** Bậc thật của món trang bị (tier 'max' đã đổi ra số theo chương). */
  tier: number;
  /** Số tiền đang có của loại tiền món này dùng, để tô đỏ giá khi không đủ. */
  have: number;
  /** Thứ tự ô, để ô trồi lên lần lượt. */
  index: number;
  onOpen: (offer: ShopOffer) => void;
}

export function ShopSlot({ offer: o, tier, have, index, onOpen }: ShopSlotProps) {
  const soldOut = o.left === 0;
  const poor = !soldOut && have < o.price.qty;
  const pct = Math.round(o.discount * 100);
  // Hàng giới hạn lượt và hàng giảm giá còn bán được có vệt sáng quét chéo 5 giây một lần (lệch nhịp theo ô); hết hàng mờ tĩnh.
  const glint = !soldOut && (o.limit !== null || pct > 0);
  return (
    <button
      type="button"
      className={`shop-slot ${soldOut ? 'is-sold' : ''} ${pct > 0 ? 'is-sale' : ''} ${glint ? 'sh-glint' : ''}`}
      style={{ ['--i' as string]: Math.min(index, 12) }}
      data-sfx="none"
      onClick={() => { uiSfx(); onOpen(o); }}
      data-testid={`shop-slot-${o.slot}`}
    >
      {pct > 0 && <span className="shop-sale num" data-testid={`shop-sale-${o.slot}`}>-{pct}%</span>}
      {o.limit !== null && (
        <span className={`shop-left num ${soldOut ? 'is-zero' : ''}`}>{o.left}/{o.limit}</span>
      )}
      <span className="shop-slot-art">
        <OfferArt offer={o} tier={tier} size={58} />
        {o.qty > 1 && <span className="shop-slot-qty num">x{short(o.qty)}</span>}
      </span>
      <span className="shop-slot-name">{offerName(o, tier)}</span>
      <span className={`shop-price ${poor ? 'is-poor' : ''}`}>
        <PriceIcon item={o.price.item} size={20} />
        <span className="num">{fmt(o.price.qty)}</span>
        {pct > 0 && <s className="shop-price-old num">{fmt(o.basePrice.qty)}</s>}
      </span>
      {soldOut && <span className="shop-sold font-display">Hết hàng</span>}
      {/* Lớp bọc riêng cho fx-shine (motion-kit) vì fx-shine cắt overflow, còn nhãn giảm giá của ô thò ra ngoài mép. */}
      {glint && <span className="sh-shine fx-shine" aria-hidden="true"
        style={{ ['--shine-every' as string]: '5s', ['--shine-delay' as string]: `${(0.6 + Math.min(index, 12) * 0.37).toFixed(2)}s` }} />}
    </button>
  );
}
