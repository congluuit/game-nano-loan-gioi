// Phòng Thay Đồ: lớp phủ mở từ màn Tướng chi tiết (nút "Trang phục" trên tranh), liệt
// kê skinsView của tướng (Hình gốc đứng đầu rồi từng skin), xem thử, Mặc, Cởi, cách có khi chưa sở hữu. Chữ ở text/skins.vi.json
// khóa ui (sk('<khóa>')), tên và câu của skin qua skinTextOf.
//   - Nền: ảnh phòng thay đồ Sơn Thủy (public/ui/skins-room/bg.webp), tướng đứng trên chiếu trước giá
//     treo áo bằng art idle (LivingSplash) của skin, skin chưa có art idle thì tranh phẳng trong khung, chưa có tranh nào thì art gốc.
//     Nút "Trong trận" đổi sang con rối chibi (HeroIdle, rối của skin, thiếu thì rối gốc).
//   - Dải thẻ 3:4 (SkinCardImg) dưới chân: tên, danh hiệu, trạng thái Đang mặc, Đã có, giá gói, Pass mùa, Cần Thức Tỉnh.
//   - Nút: Mặc, Cởi gửi skin_equip { heroId, skinId | null }; chưa có thì Đi mua (tab Trang phục màn Nạp), Tới Pass, Thức Tỉnh
//     (onAwaken của màn Tướng mở hộp Thức tỉnh). Dòng skin có nút Xem thử mở SkinPreview (tranh, động tác, chiêu); Mua trong đó
//     đưa sang màn Nạp và mở hộp mua gói (queueSkinBuy).
// data-testid: wardrobe, wardrobe-close, wardrobe-row-<id|base>, wardrobe-equip, wardrobe-unequip, wardrobe-go-<shop|pass|awaken>,
// wardrobe-view-<art|rig>, wardrobe-stage (data-skin, data-mode idle|art|rig).
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { defaultContent, skinOf, skinsView } from '@nxt/core';
import type { SkinRow } from '@nxt/core';
import { content, heroTextOf, skinTextOf } from '@nxt/data';
import { gameNow, selState, useGame } from '../../store';
import { BackButton, GoldButton, JadeButton, StoneButton, Toast, uiSfx } from '../ui';
import type { ToastHandle } from '../ui';
import { FitText } from '../FitText';
import { HeroSplash, useHasSplash, useSplashKey } from '../HeroSplash';
import { LivingSplash, useHasIdle } from '../LivingSplash';
import { HeroIdle } from '../HeroIdle';
import { focusTopup, queueSkinBuy } from '../../screens/Topup';
import { SkinPreview } from './SkinPreview';
import { assetUrl } from '../../../assets/url';
import { preloadSkinSfx, skinUiSfx } from '../../../audio';
import { SkinCardImg } from './SkinCard';
import { priceShort, sk } from './text';
import './wardrobe.css';

export const WARDROBE_BG = assetUrl('/ui/skins-room/bg.webp');

type View = 'art' | 'rig';

/** Nhãn trạng thái của một dòng ở dải thẻ. */
export function statusOf(row: SkinRow): { label: string; tone: 'on' | 'own' | 'shop' | 'pass' | 'awaken' } {
  if (row.equipped) return { label: sk('equipped'), tone: 'on' };
  if (row.owned) return { label: sk('owned'), tone: 'own' };
  if (row.how === 'shop') return { label: row.price > 0 ? priceShort(row.price) : sk('goShop'), tone: 'shop' };
  if (row.how === 'pass') return { label: sk('pass', { n: row.season }), tone: 'pass' };
  return { label: sk('awaken'), tone: 'awaken' };
}

/** Tướng (hay skin) đứng trên chiếu: art idle nếu có, không thì tranh phẳng trong khung. */
function Stage({ heroId, skin, view }: { heroId: string; skin: string | null; view: View }) {
  const key = useSplashKey(heroId, skin);
  const idle = useHasIdle(key ?? heroId);
  const flat = useHasSplash(key ?? heroId);
  const [loaded, setLoaded] = useState<string | null>(null);
  const mode = view === 'rig' ? 'rig' : key && idle ? 'idle' : 'art';
  return (
    <div className={`wd-stage is-${mode}`} data-testid="wardrobe-stage" data-skin={skin ?? ''} data-mode={mode} data-art={key ?? ''}>
      {mode === 'idle' && key && (
        <LivingSplash key={key} hero={key} intensity={1} className={`wd-stand ${loaded === key ? 'is-loaded' : ''}`} onLoad={() => setLoaded(key)} />
      )}
      {mode === 'art' && key !== undefined && idle !== undefined && flat !== undefined && (
        <div className="wd-frame">
          <HeroSplash heroId={heroId} skin={skin} living={1} className="wd-frame-splash" />
        </div>
      )}
      {mode === 'rig' && (
        <div className="wd-frame wd-frame-rig">
          <HeroIdle heroId={heroId} skin={skin} />
        </div>
      )}
      {mode === 'idle' && <span className="wd-shadow" aria-hidden />}
    </div>
  );
}

export function Wardrobe({ heroId, onClose, initial, onAwaken }: {
  heroId: string;
  onClose: () => void;
  /** Dòng chọn sẵn khi mở (id skin), không có thì skin đang mặc hay Hình gốc. */
  initial?: string | null;
  /** Nút Thức Tỉnh của skin thức tỉnh (màn Tướng mở hộp Thức tỉnh); không truyền thì không có nút. */
  onAwaken?: () => void;
}) {
  const state = useGame(selState);
  const dispatch = useGame(s => s.dispatch);
  const openTopup = useGame(s => s.openTopup);
  const openPass = useGame(s => s.openPass);
  const h = content.heroes[heroId];
  // Skin chưa tới ngày bán mà chưa sở hữu không hiện.
  const rows = useMemo(() => skinsView(state, heroId, defaultContent(), gameNow()), [state, heroId]);
  const cur = skinOf(state, heroId) ?? null;
  const [sel, setSel] = useState<string | null>(() => (initial && rows.some(r => r.def.id === initial) ? initial : cur));
  const [view, setView] = useState<View>('art');
  const [preview, setPreview] = useState(false);
  const toast = useRef<ToastHandle>(null);
  const heroOwned = !!state.heroes[heroId];
  // Tiếng Phòng Thay Đồ (audio/skin.ts): mở, lướt áo, Mặc, Cởi.
  useEffect(() => { void preloadSkinSfx(); skinUiSfx('open'); }, []);
  if (!h) return null;

  const row = sel ? rows.find(r => r.def.id === sel) : undefined;
  const text = sel ? skinTextOf(sel) : undefined;
  const heroText = heroTextOf(heroId);
  const name = text?.name ?? h.name;
  const title = text ? text.title : sk('baseTitle');
  const desc = text ? text.desc || text.quote : heroText.bio[0] ?? '';

  const pick = (id: string | null) => { if (id !== sel) { skinUiSfx('browse'); setSel(id); } };
  const equip = (skinId: string | null) => {
    const r = dispatch({ kind: 'skin_equip', heroId, skinId });
    if (!r.ok) { toast.current?.show(<span className="text-lose">{r.error.replace(/^[a-z_]+:\s*/, '')}</span>); return; }
    skinUiSfx(skinId ? 'equip' : 'unequip');
    toast.current?.show(skinId ? sk('equipDone', { name: skinTextOf(skinId).name }) : sk('unequipDone'), 1600);
  };
  const goShop = () => { focusTopup('skins'); onClose(); openTopup(); };
  const goPass = () => { onClose(); openPass(); };

  // Dòng hành động: việc của dòng đang chọn và một câu cách có.
  let note = '';
  let action: React.ReactNode = null;
  if (!heroOwned) {
    note = sk('noHero');
  } else if (!row) {
    // Hình gốc.
    if (cur) action = <JadeButton className="wd-act" sfx="none" onClick={() => equip(null)} data-testid="wardrobe-equip">{sk('equip')}</JadeButton>;
    else action = <span className="wd-stamp" data-testid="wardrobe-equipped">{sk('equipped')}</span>;
  } else if (row.equipped) {
    action = <StoneButton className="wd-act" sfx="none" onClick={() => equip(null)} data-testid="wardrobe-unequip">{sk('unequip')}</StoneButton>;
  } else if (row.owned) {
    action = <JadeButton className="wd-act" sfx="none" onClick={() => equip(row.def.id)} data-testid="wardrobe-equip">{sk('equip')}</JadeButton>;
  } else if (row.how === 'shop') {
    note = sk('howShop');
    action = (
      <GoldButton className="wd-act" onClick={goShop} data-testid="wardrobe-go-shop">
        {sk('goShop')}{row.price > 0 && <span className="wd-act-price num">{priceShort(row.price)}</span>}
      </GoldButton>
    );
  } else if (row.how === 'pass') {
    note = sk('howPass', { n: row.season });
    action = <JadeButton className="wd-act" onClick={goPass} data-testid="wardrobe-go-pass">{sk('goPass')}</JadeButton>;
  } else {
    note = row.starReady ? sk('howAwakenReady') : sk('howAwaken', { n: row.awakenStar });
    if (row.starReady && onAwaken) {
      action = <JadeButton className="wd-act" onClick={() => { onClose(); onAwaken(); }} data-testid="wardrobe-go-awaken">{sk('goAwaken')}</JadeButton>;
    }
  }

  // Lớp phủ absolute kín khung cha: màn Tướng đặt làm con trực tiếp của gốc màn (relative, cao bằng khung game).
  const node = (
    <div className="wd" data-testid="wardrobe" style={{ '--wd-bg': `url("${WARDROBE_BG}")`, '--wd-tint': row?.def.tint ?? `var(--color-${h.faction})` } as CSSProperties}>
      <div className="wd-bg" aria-hidden />
      <div className="wd-head safe-top">
        <BackButton data-testid="wardrobe-close" onClick={onClose}>{sk('wardrobe')}</BackButton>
        <h1 className="title-brush wd-title">{sk('wardrobe')}</h1>
        <span className="min-w-0 flex-1" />
        <div className="hd-view wd-view">
          {(['art', 'rig'] as const).map(v => (
            <button key={v} type="button" data-sfx="none" data-testid={`wardrobe-view-${v}`} className={view === v ? 'is-on' : undefined}
              onClick={() => { if (view !== v) { uiSfx(); setView(v); } }}>{sk(v === 'art' ? 'viewArt' : 'viewRig')}</button>
          ))}
        </div>
      </div>

      {/* Xem thử dùng canvas Pixi chung: lúc mở thì sân khấu không giữ rối. */}
      <Stage heroId={heroId} skin={sel} view={preview ? 'art' : view} />

      <div className="wd-bottom">
        <div className="wd-rail no-scrollbar" role="listbox" aria-label={sk('wardrobe')}>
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

        <div className="wd-panel panel">
          <div className="wd-name">
            <FitText as="span" className="title-brush wd-name-main" min={16}>{name}</FitText>
            {title && <span className="wd-name-title" data-testid="wardrobe-title">{title}</span>}
          </div>
          {desc && <p className="wd-desc">{desc}</p>}
          <div className="wd-act-row">
            <span className="wd-note">{note || sk('note')}</span>
            {row && <StoneButton size="sm" className="wd-try" onClick={() => setPreview(true)} data-testid="wardrobe-preview">{sk('preview')}</StoneButton>}
            {action}
          </div>
        </div>
      </div>
      <Toast ref={toast} className="top-24" />
      {preview && row && (
        <SkinPreview heroId={heroId} skinId={row.def.id} owned={row.owned} onClose={() => setPreview(false)}
          buy={row.how === 'shop' && row.def.product
            ? { price: priceShort(row.price), onBuy: () => { queueSkinBuy(row.def.product!); onClose(); openTopup(); } }
            : undefined}
          action={row.how === 'pass'
            ? <JadeButton className="skp-buy" onClick={goPass} data-testid="skin-preview-go-pass">{sk('goPass')}</JadeButton>
            : row.how === 'awaken' && row.starReady && onAwaken
              ? <JadeButton className="skp-buy" onClick={() => { onClose(); onAwaken(); }} data-testid="skin-preview-go-awaken">{sk('goAwaken')}</JadeButton>
              : row.how === 'awaken'
                ? <span className="skp-need" data-testid="skin-preview-need">{sk('awaken')}</span>
                : undefined} />
      )}
    </div>
  );
  return node;
}
