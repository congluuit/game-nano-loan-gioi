// Màn mở trang phục mới: nhận skin từ gói nạp, Pass mùa hay Thức Tỉnh thì chiếu màn lễ chung (Ceremony,
// 6) với tranh skin, tên, danh hiệu, câu nói và nút "Mặc luôn" (skin_equip). Chạm chỗ khác thì đóng như mọi màn lễ.
// Nhận skin không tự mặc (reducers/skin.ts), nên nút ở đây là lối mặc nhanh; tướng chưa sở hữu thì không có nút.
// Gắn: màn Nạp sau khi mua gói kind skin, màn Pass sau khi nhận ô có vật phẩm skin, màn Tướng sau màn lễ Thức tỉnh có skin thức
// tỉnh. skinsFromReward(reward) lấy id skin trong một phần thưởng (vật phẩm skin_<id>).
// data-testid: skin-unlock (data-skin), skin-unlock-equip, skin-unlock-try.
import { useEffect, useState } from 'react';
import { skinOf, skinOwned } from '@nxt/core';
import { content, skinDef, skinTextOf } from '@nxt/data';
import { selState, useGame } from '../../store';
import { Ceremony, CeremonyItem } from '../Ceremony';
import { HeroSplash } from '../HeroSplash';
import { JadeButton, StoneButton } from '../ui';
import { openWardrobe } from './open';
import { WARDROBE_BG } from './Wardrobe';
import { sk } from './text';
import './skin-unlock.css';
import { skinUiSfx } from '../../../audio';

export { skinsFromReward } from './util';

/** Dấu story.seen của màn mở skin (SkinUnlockWatcher bỏ qua skin đã có dấu). */
export const skinSeenId = (skinId: string) => `skin_new:${skinId}`;
let openCount = 0;
/** Có màn mở skin nào đang hiện (bộ canh chờ, không chiếu chồng). */
export const skinUnlockOpen = () => openCount > 0;

export function SkinUnlock({ skinId, onDone }: { skinId: string; onDone: () => void }) {
  const state = useGame(selState);
  const dispatch = useGame(s => s.dispatch);
  // Hiện là đã xem: ghi dấu để bộ canh ở App không chiếu lại skin này.
  useEffect(() => {
    openCount++;
    dispatch({ kind: 'mark_seen', id: skinSeenId(skinId) });
    return () => { openCount--; };
  }, [skinId, dispatch]);
  const openHero = useGame(s => s.openHero);
  const def = skinDef(skinId);
  const [worn, setWorn] = useState(false);
  if (!def) return null;
  const text = skinTextOf(skinId);
  const hero = content.heroes[def.heroId];
  const canWear = !!state.heroes[def.heroId] && skinOwned(state, skinId);
  const wearing = worn || skinOf(state, def.heroId) === skinId;
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

  const wear = () => {
    const r = dispatch({ kind: 'skin_equip', heroId: def.heroId, skinId });
    if (r.ok) { setWorn(true); skinUiSfx('equip'); }
  };
  const tryOn = () => {
    openWardrobe(def.heroId, skinId);
    onDone();
    openHero(def.heroId);
  };

  return (
    <Ceremony mount="screen" title={sk('unlockTitle')} kicker={sk('unlockKicker')} onDone={onDone} bg={WARDROBE_BG}
      accent={def.tint} hint={sk('unlockHint')} testId="skin-unlock" onStamp={() => skinUiSfx('unlock')} data={{ skin: skinId }}
      content={
        <div className="sku">
          <CeremonyItem i={0}>
            <div className="sku-art" style={{ '--sk-tint': def.tint } as React.CSSProperties}>
              <HeroSplash heroId={def.heroId} skin={skinId} living={1} idle className="sku-splash" />
            </div>
          </CeremonyItem>
          <CeremonyItem i={1}>
            <div className="sku-name title-brush">{text.name}</div>
            <div className="sku-title">{text.title || hero?.name}</div>
          </CeremonyItem>
          {text.quote && (
            <CeremonyItem i={2}>
              <p className="sku-quote">"{text.quote}"</p>
            </CeremonyItem>
          )}
          <CeremonyItem i={3}>
            <div className="sku-acts" onClick={stop}>
              {canWear && !wearing && <JadeButton sfx="none" onClick={wear} data-testid="skin-unlock-equip">{sk('unlockEquip')}</JadeButton>}
              {wearing && <span className="sku-worn" data-testid="skin-unlock-worn">{sk('equipped')}</span>}
              {canWear && <StoneButton size="sm" onClick={tryOn} data-testid="skin-unlock-try">{sk('wardrobe')}</StoneButton>}
            </div>
          </CeremonyItem>
        </div>
      } />
  );
}
