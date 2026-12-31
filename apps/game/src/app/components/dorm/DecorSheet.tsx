// Bảng chọn món cho một ô: đồ đang có đứng trước, chạm để xem rồi bày, chuyển, cất hay mua. Ô chưa mở thì hiện giá mở.
import { useState } from 'react';
import type { DormDecorView } from '@nxt/core';
import { itemDef } from '@nxt/data';
import type { ItemId } from '@nxt/data';
import { t } from '../../../i18n';
import { FitText } from '../FitText';
import { itemName } from '../HeroCost';
import { ItemIcon } from '../ItemIcon';
import { Button, fmt, Modal, Panel, uiSfx } from '../ui';
import { DecorArt } from './Furniture';

const Price = ({ item, qty }: { item: ItemId; qty: number }) => <span className="dd-price"><ItemIcon item={item} size={20} detail={false} /><b className="num">{fmt(qty)}</b></span>;

export function DecorSheet({ view, slot, have, onPlace, onBuy, onOpen, onClose }: {
  view: DormDecorView; slot: string; have: (item: ItemId) => number;
  onPlace: (item: ItemId) => void; onBuy: (item: ItemId) => void; onOpen: () => void; onClose: () => void;
}) {
  const zone = view.zones.san.slots.some(s => s.id === slot) ? 'san' : 'tuong';
  const cur = view.zones[zone].slots.find(s => s.id === slot)!;
  const [pick, setPick] = useState<ItemId | undefined>(cur.item);
  const close = <Button className="flex-1" sfx="back" onClick={onClose}>{t('dorm.ui.close')}</Button>;

  if (!cur.open) {
    const price = view.zones[zone].nextPrice ?? 0;
    return (
      <Modal onClose={onClose} testId="dorm-slot-sheet">
        <Panel tone="ngoc" title={t('dorm.decor.openTitle')} className="px-3 pb-3">
          <p className="dm-note">{t('dorm.decor.openDesc')}</p>
          <div className="dd-foot"><Price item="vang" qty={price} /></div>
          <div className="mt-2.5 flex gap-2">
            {close}
            <Button tone="gold" className="flex-1" disabled={have('vang') < price} onClick={onOpen} data-testid="dorm-slot-open">{t('dorm.decor.openBuy')}</Button>
          </div>
        </Panel>
      </Modal>
    );
  }

  const list = view.items.filter(x => x.zone === zone).sort((a, b) => Number(b.owned) - Number(a.owned));
  const sel = list.find(x => x.item === pick);
  const act = !sel ? null
    : sel.slot === slot ? <Button tone="dark" className="flex-1" onClick={() => onPlace('')} data-testid="dorm-decor-store">{t('dorm.decor.store')}</Button>
      : sel.owned ? <Button tone="ngoc" className="flex-1" onClick={() => onPlace(sel.item)} data-testid="dorm-decor-place">{t(sel.slot ? 'dorm.decor.move' : 'dorm.decor.place')}</Button>
        : sel.price ? <Button tone="gold" className="flex-1" disabled={have(sel.price.item) < sel.price.qty} onClick={() => onBuy(sel.item)} data-testid="dorm-decor-buy">{t('dorm.decor.buy')}</Button> : null;
  return (
    <Modal onClose={onClose} testId="dorm-decor-sheet">
      <Panel tone="ngoc" title={t(zone === 'san' ? 'dorm.decor.pickSan' : 'dorm.decor.pickTuong')} className="px-3 pb-3">
        <div className="dd-list no-scrollbar">
          {list.map(x => (
            <button key={x.item} type="button" className={`dd-card ${pick === x.item ? 'is-on' : ''} ${x.owned ? '' : 'is-new'}`} aria-pressed={pick === x.item}
              onClick={() => { uiSfx(); setPick(x.item); }} data-testid={`dorm-decor-${x.item}`}>
              <span className="dd-thumb"><DecorArt item={x.item} /></span>
              <FitText className="dd-name">{itemName(x.item)}</FitText>
              {x.owned
                ? <span className="dd-state is-own">{t(x.slot === slot ? 'dorm.decor.here' : x.slot ? 'dorm.decor.other' : 'dorm.decor.owned')}</span>
                : x.price ? <Price {...x.price} /> : <span className="dd-state">{t(`dorm.decor.from.${x.from}`)}</span>}
            </button>
          ))}
        </div>
        <div className="dd-foot">
          {sel ? (
            <>
              <span className="dd-foot-head"><b>{itemName(sel.item)}</b><b className="dm-done num">{t('dorm.decor.points', { n: sel.points })}</b></span>
              <span className="dm-note">{sel.from && !sel.owned ? t(`dorm.decor.fromLong.${sel.from}`) : itemDef(sel.item).desc}</span>
            </>
          ) : <span className="dm-note">{t('dorm.decor.choose')}</span>}
        </div>
        <div className="mt-2.5 flex gap-2">{close}{act}</div>
      </Panel>
    </Modal>
  );
}
