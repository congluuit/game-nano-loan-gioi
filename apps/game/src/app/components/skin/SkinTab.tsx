// Tab Trang phục của màn Tướng chi tiết: không lớp phủ, viết thẳng lên nền tranh tối.
// Dải thẻ skin (Hình gốc rồi từng skin của skinsView) giống Phòng Thay Đồ; chọn thẻ thì tranh nền màn đổi sang skin đó (màn
// truyền skin đang chọn cho HeroSplash). Tên, danh hiệu, cách có viết dưới dải. Nút chính (Mặc, Cởi, Đi mua, Tới Pass, Thức
// Tỉnh) do useSkinAction trả về để màn đặt vào hàng đáy (ScreenShell action). Xem thử và mua gói vẫn mở Phòng Thay Đồ đầy đủ
// (Wardrobe) ở đúng skin. data-testid giữ như Wardrobe: wardrobe-row-<id|base>, wardrobe-equip, wardrobe-unequip,
// wardrobe-equipped, wardrobe-go-<shop|pass|awaken>; thêm hd-skin-tab, hd-skin-more.
import { useMemo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { defaultContent, skinOf, skinsView } from '@nxt/core';
import { heroTextOf, skinTextOf } from '@nxt/data';
import { gameNow, selState, useGame } from '../../store';
import { GoldButton, JadeButton, StoneButton, uiSfx } from '../ui';
import { FitText } from '../FitText';
import { focusTopup } from '../../screens/Topup';
import { SkinCardImg } from './SkinCard';
import { statusOf } from './Wardrobe';
import { priceShort, sk } from './text';
import { skinUiSfx } from '../../../audio';
import { assetUrl } from '../../../assets/url';
import './wardrobe.css';

/** Dòng skin đang chọn (null là Hình gốc) và hành động của nó. */
export function useSkinAction(heroId: string, sel: string | null, opts: {
  onAwaken?: () => void; onToast?: (text: ReactNode) => void;
}): { action: ReactNode; note: string } {
  const state = useGame(selState);
  const dispatch = useGame(s => s.dispatch);
  const openTopup = useGame(s => s.openTopup);
  const openPass = useGame(s => s.openPass);
  const rows = useMemo(() => skinsView(state, heroId, defaultContent(), gameNow()), [state, heroId]);
  const cur = skinOf(state, heroId) ?? null;
  const row = sel ? rows.find(r => r.def.id === sel) : undefined;
  const heroOwned = !!state.heroes[heroId];
  const equip = (skinId: string | null) => {
    const r = dispatch({ kind: 'skin_equip', heroId, skinId });
    if (!r.ok) { opts.onToast?.(<span className="text-lose">{r.error.replace(/^[a-z_]+:\s*/, '')}</span>); return; }
    skinUiSfx(skinId ? 'equip' : 'unequip');
    opts.onToast?.(skinId ? sk('equipDone', { name: skinTextOf(skinId).name }) : sk('unequipDone'));
  };
  const cls = 'hdx-act-btn';
  if (!heroOwned) return { action: null, note: sk('noHero') };
  if (!row) {
    return cur
      ? { action: <JadeButton className={cls} sfx="none" onClick={() => equip(null)} data-testid="wardrobe-equip">{sk('equip')}</JadeButton>, note: '' }
      : { action: <span className="hdx-act-stamp" data-testid="wardrobe-equipped">{sk('equipped')}</span>, note: '' };
  }
  if (row.equipped) return { action: <StoneButton className={cls} sfx="none" onClick={() => equip(null)} data-testid="wardrobe-unequip">{sk('unequip')}</StoneButton>, note: '' };
  if (row.owned) return { action: <JadeButton className={cls} sfx="none" onClick={() => equip(row.def.id)} data-testid="wardrobe-equip">{sk('equip')}</JadeButton>, note: '' };
  if (row.how === 'shop') {
    return {
      note: sk('howShop'),
      action: (
        <GoldButton className={cls} onClick={() => { focusTopup('skins'); openTopup(); }} data-testid="wardrobe-go-shop">
          {sk('goShop')}{row.price > 0 && <span className="hdx-act-price num">{priceShort(row.price)}</span>}
        </GoldButton>
      )
    };
  }
  if (row.how === 'pass') return { note: sk('howPass', { n: row.season }), action: <JadeButton className={cls} onClick={() => openPass()} data-testid="wardrobe-go-pass">{sk('goPass')}</JadeButton> };
  return {
    note: row.starReady ? sk('howAwakenReady') : sk('howAwaken', { n: row.awakenStar }),
    action: row.starReady && opts.onAwaken
      ? <JadeButton className={cls} onClick={opts.onAwaken} data-testid="wardrobe-go-awaken">{sk('goAwaken')}</JadeButton>
      : <span className="hdx-act-stamp is-off">{sk('awaken')}</span>
  };
}

/** Dải thẻ skin và chữ của skin đang chọn. onMore mở Phòng Thay Đồ đầy đủ (xem thử, động tác, chiêu) ở skin đang chọn. */
export function SkinTab({ heroId, sel, onSel, note, onMore }: {
  heroId: string; sel: string | null; onSel: (id: string | null) => void; note: string; onMore: () => void;
}) {
  const state = useGame(selState);
  const rows = useMemo(() => skinsView(state, heroId, defaultContent(), gameNow()), [state, heroId]);
  const cur = skinOf(state, heroId) ?? null;
  const row = sel ? rows.find(r => r.def.id === sel) : undefined;
  const text = sel ? skinTextOf(sel) : undefined;
  const title = text ? text.title : sk('baseTitle');
  const desc = text ? text.desc || text.quote : heroTextOf(heroId).bio[0] ?? '';
  const pick = (id: string | null) => { if (id !== sel) { skinUiSfx('browse'); onSel(id); } };
  return (
    <div className="hdx-skin" data-testid="hd-skin-tab">
      <div className="wd-rail hdx-skin-rail no-scrollbar" role="listbox" aria-label={sk('open')}>
        {[null, ...rows].map(r => {
          const id = r ? r.def.id : null;
          const st = r ? statusOf(r) : (cur ? null : { label: sk('equipped'), tone: 'on' as const });
          return (
            <button key={id ?? 'base'} type="button" data-sfx="none" role="option" aria-selected={sel === id}
              className={`wd-card ${sel === id ? 'is-sel' : ''} ${r && !r.owned ? 'is-locked' : ''}`}
              style={r ? ({ '--sk-tint': r.def.tint } as CSSProperties) : undefined}
              data-testid={`wardrobe-row-${id ?? 'base'}`} onClick={() => pick(id)}>
              <span className="wd-card-art">
                <SkinCardImg heroId={heroId} skinId={id} />
                {st && <span className={`wd-card-st is-${st.tone}`}>{st.label}</span>}
              </span>
              <FitText as="span" className="wd-card-name" min={9}>{r ? skinTextOf(r.def.id).name : sk('base')}</FitText>
            </button>
          );
        })}
      </div>
      <div className="hdx-skin-info">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <FitText as="div" className="title-brush hdx-skin-name" min={16}>{row ? skinTextOf(row.def.id).name : sk('base')}</FitText>
            {title && <div className="hdx-skin-title">{title}</div>}
          </div>
          <button type="button" className="icon-btn icon-btn-sm" data-sfx="none" onClick={() => { uiSfx(); onMore(); }} data-testid="hd-skin-more"
            aria-label={sk('wardrobe')} title={sk('wardrobe')}>
            <span className="icon-btn-disc"><img src={assetUrl('/ui/buttons/trang_phuc.webp')} alt="" draggable={false} /></span>
            <span className="icon-btn-label">{sk('preview')}</span>
          </button>
        </div>
        {desc && <p className="hdx-skin-desc">{desc}</p>}
        <p className="hdx-skin-note">{note || sk('note')}</p>
      </div>
    </div>
  );
}
