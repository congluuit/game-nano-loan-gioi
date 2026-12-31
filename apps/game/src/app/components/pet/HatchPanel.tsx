// Tab Ấp Trứng của màn Linh Thú: trứng to giữa khu, số trứng đang có, lượt miễn phí hôm nay, giá Kim Cương
// khi thiếu trứng, mảnh đang có của 5 con; hai nút Ấp 1 (Ngọc Bài trơn) và Ấp 10 (Ấn Chiến trơn, không icon kiếm) như hai nút quay
// ở Chiêu Mộ, nhãn là lượt miễn phí, icon trứng kèm số trứng, hay icon Kim Cương kèm giá. Lệnh pet_hatch chờ server, màn gửi.
import { itemIcon, petData, petDefs, petShardItem } from '@nxt/data';
import type { PlayerState } from '@nxt/core';
import { useState } from 'react';
import { fmt, JadeButton, SealButton } from '../ui';
import { ItemIcon } from '../ItemIcon';
import { assetUrl } from '../../../assets/url';
import type { HatchPlan } from './model';
import { hatchView, PET_ORDER } from './model';
import { pt } from './text';

const EGG = petData.hatch.egg;

/** Icon nhỏ trong nhãn nút (như TagIcon của bộ nút); ảnh chưa có hay lỗi tải thì ẩn, chỉ còn số. */
function TagImg({ item }: { item: string }) {
  const [bad, setBad] = useState(false);
  const src = itemIcon(item);
  if (bad || !src) return null;
  return <img className="gb-tag-icon" src={assetUrl(src)} alt="" draggable={false} onError={() => setBad(true)} />;
}

/** Nhãn sau chữ nút: lượt miễn phí, icon trứng kèm số trứng đang có, hay icon Kim Cương kèm giá phải trả. */
function HatchTag({ plan, eggs, waiting }: { plan: HatchPlan; eggs: number; waiting: boolean }) {
  if (waiting) return <>{pt('hatch.waiting')}</>;
  if (plan.free >= plan.count) return <>{pt('hatch.tagFree')}</>;
  if (plan.gems === 0) return <><TagImg key={EGG} item={EGG} />{fmt(eggs)}</>;
  return <><TagImg key="kimcuong" item="kimcuong" /><span className={plan.ok ? '' : 'pet-lack'}>{fmt(plan.gems)}</span></>;
}

export function HatchPanel({ state, now, busy, waiting, onHatch }: {
  state: PlayerState; now: number; busy: boolean; waiting: 1 | 10 | null; onHatch: (count: 1 | 10) => void;
}) {
  const hv = hatchView(state, now);
  const p1 = hv.one, p10 = hv.ten, freeLeft = hv.freeLeft, eggs = hv.eggs;
  const h = petData.hatch;
  return (
    <div className="pet-hatch" data-testid="pet-hatch">
      <div className="pet-hatch-hero panel">
        <div className={`pet-egg ${waiting ? 'is-wobble' : ''}`}><ItemIcon item={EGG} size={96} /></div>
        <div className="pet-hatch-info">
          <div className="pet-hatch-line"><span className="text-muted">{pt('hatch.eggs')}</span><b className="num" data-testid="pet-eggs">{fmt(eggs)}</b></div>
          <div className="pet-hatch-line">
            <span className="text-muted">{pt('hatch.free')}</span>
            <b className={freeLeft > 0 ? 'text-ngoc' : 'text-muted'} data-testid="pet-free">{freeLeft > 0 ? pt('hatch.freeLeft', { n: freeLeft }) : pt('hatch.freeUsed')}</b>
          </div>
          <div className="pet-hatch-line is-sub">
            <span>{pt('hatch.price', { price: hv.price })}</span>
          </div>
          {hv.tenBonus > 0 && (
            <div className="pet-hatch-line is-sub is-bonus" data-testid="pet-ten-bonus">
              <span>{hv.tenBonusPet
                ? pt('hatch.tenBonusOf', { n: hv.tenBonus, name: petDefs[hv.tenBonusPet]?.name ?? hv.tenBonusPet })
                : pt('hatch.tenBonus', { n: hv.tenBonus })}</span>
            </div>
          )}
        </div>
      </div>
      <p className="pet-note">{pt('hatch.lead', { min: h.shardsMin, max: h.shardsMax })}</p>
      <div className="pet-hatch-btns">
        <JadeButton className="pet-hatch-btn gb-plain" sfx="none" disabled={busy} dot={p1.free > 0} onClick={() => onHatch(1)} data-testid="pet-hatch-1">
          {pt('hatch.one')}<span className="gb-tag"><HatchTag plan={p1} eggs={eggs} waiting={waiting === 1} /></span>
        </JadeButton>
        <SealButton className="pet-hatch-btn gb-plain" sfx="none" disabled={busy} onClick={() => onHatch(10)} data-testid="pet-hatch-10"
          tag={<HatchTag plan={p10} eggs={eggs} waiting={waiting === 10} />}>
          {pt('hatch.ten')}
        </SealButton>
      </div>
      <section className="pet-shards paper">
        <div className="title-brush-ink mb-1 text-[16px]">{pt('hatch.shardsTitle')}</div>
        <div className="pet-shards-grid">
          {PET_ORDER.map(id => (
            <div key={id} className="pet-shards-cell">
              <ItemIcon item={petShardItem(id)} qty={state.items[petShardItem(id)] ?? 0} size={44} showQty />
              <span>{petDefs[id]?.name}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
