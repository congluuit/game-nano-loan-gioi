// Lớp phủ Xem thử trang phục (khi mua skin được xem trước). Mở từ tab Trang phục
// màn Nạp (nút Thử) và Phòng Thay Đồ (nút Xem thử). Ba phần (Lá Cờ Tab), Chiêu đứng đầu và mở sẵn vì là chỗ bán hàng chính:
//   - Chiêu: sân nhỏ BattleView (SkinArena) tự tung lần lượt đòn thường, tuyệt kỹ, chiêu thứ 4 (khi có) lên ba hình nộm rồi lặp
//     lại; bấm tên chiêu thì lặp riêng chiêu đó, "Tự chạy" về vòng cả bộ. VFX riêng của skin (khóa <chiêu>@<skinId>) do BattleView
//     tự tra, chưa có thì chiêu gốc tô ultRamp.
//   - Tranh: tranh skin (art idle đứng trên phông, không có thì tranh phẳng, chưa có art thì tranh gốc), danh hiệu, câu nói.
//   - Động tác: rối chibi của skin (HeroIdle) chạy đứng, chạy, đòn thường, tuyệt kỹ, trúng đòn, thắng.
// Đáy: tên, mô tả, nút Mua ngay (prop buy, màn Nạp mua thẳng, Phòng Thay Đồ đưa sang màn Nạp và mở hộp mua), hay lối khác (prop
// action: Tới Pass, Thức Tỉnh), hay dấu Đã có. Đóng lớp phủ thì SkinArena hủy BattleView và gỡ canvas Pixi dùng chung.
// Tướng chưa sở hữu vẫn xem được. Lớp phủ absolute kín khung cha (màn Nạp, Phòng Thay Đồ).
// data-testid: skin-preview (data-skin, data-tab, data-move), skin-preview-close, skin-preview-tab-<art|motion|skill>,
// skin-preview-move-<tên>, skin-preview-auto, skin-preview-buy, skin-preview-owned.
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { content, skinDef, skinTextOf } from '@nxt/data';
import { BackButton, FlagTabs, GoldButton, JadeButton, StoneButton, uiSfx } from '../ui';
import { HeroSplash } from '../HeroSplash';
import { HeroIdle } from '../HeroIdle';
import { animFor } from '../../../battle/vfx/library';
import { isMelee } from '@nxt/sim';
import type { AnimName } from '../../../battle/puppet/types';
import { preloadSkinSfx, skinUiSfx } from '../../../audio';
import type { SkinArenaHandle, SkinMove } from './SkinArena';
import { WARDROBE_BG } from './Wardrobe';
import { sk } from './text';

// Sân thử chiêu kéo theo BattleView (gần 500 kB): nạp lười khi mở tab Chiêu, để TopHud, Nạp, Tủ Đồ không kéo code trận vào lúc mở app.
const SkinArena = lazy(() => import('./SkinArena').then(m => ({ default: m.SkinArena })));
/** Có chiêu thứ 4 (Siêu Việt hay Thiên Mệnh) trong dữ liệu. */
const hasFourth = (heroId: string) => !!content.heroes[heroId]?.transcend;
import './skin-preview.css';

type Tab = 'art' | 'motion' | 'skill';

/** Thời gian một lượt chiêu trên sân thử (giây), đủ cho cut-in và VFX tan rồi mới tung chiêu kế. */
const MOVE_SEC: Record<SkinMove, number> = { basic: 1.9, ult: 3.8, tc: 4.4 };

export function SkinPreview({ heroId, skinId, onClose, owned, buy, action }: {
  heroId: string;
  /** null là Hình gốc. */
  skinId: string | null;
  onClose: () => void;
  /** Đã có skin: đáy ghi Đã có thay nút mua. */
  owned?: boolean;
  /** Nút mua ở đáy (chữ giá và việc mua), không truyền thì không có nút. */
  buy?: { price: ReactNode; onBuy: () => void; disabled?: boolean };
  /** Lối khác khi chưa có và không bán gói: nút Tới Pass, Thức Tỉnh (nơi gọi dựng). */
  action?: ReactNode;
}) {
  const h = content.heroes[heroId];
  const def = skinId ? skinDef(skinId) : undefined;
  const text = skinId ? skinTextOf(skinId) : undefined;
  const [tab, setTab] = useState<Tab>('skill');
  const [play, setPlay] = useState<{ anim: AnimName; n: number }>({ anim: 'idle', n: 0 });
  const arena = useRef<SkinArenaHandle>(null);
  const [arenaReady, setArenaReady] = useState(false);
  useEffect(() => { void preloadSkinSfx(); skinUiSfx('browse'); }, []);
  useEffect(() => { if (tab !== 'skill') setArenaReady(false); }, [tab]);
  // Vòng chiêu: null là cả bộ lần lượt, không thì lặp một chiêu. cur là chiêu đang diễn (sáng nút).
  const [only, setOnly] = useState<SkinMove | null>(null);
  const [cur, setCur] = useState<SkinMove | null>(null);
  const seq: SkinMove[] = h ? ['basic', ...(h.ultimate ? ['ult' as const] : []), ...(hasFourth(heroId) ? ['tc' as const] : [])] : [];
  useEffect(() => {
    if (tab !== 'skill' || !arenaReady || seq.length === 0) return;
    let i = 0;
    let t = 0;
    const next = () => {
      const m = only ?? seq[i % seq.length]!;
      i++;
      setCur(m);
      arena.current?.cast(m);
      t = window.setTimeout(next, MOVE_SEC[m] * 1000);
    };
    t = window.setTimeout(next, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, arenaReady, only, heroId, skinId]);
  if (!h) return null;
  const melee = isMelee(h);
  const ult = h.ultimate ?? h.basic;

  const motions: { id: string; label: string; anim: AnimName }[] = [
    { id: 'idle', label: 'Đứng', anim: 'idle' },
    { id: 'run', label: 'Chạy', anim: 'run' },
    { id: 'basic', label: 'Đòn thường', anim: animFor(h.basic, melee) },
    ...(h.ultimate ? [{ id: 'ult', label: 'Tuyệt kỹ', anim: animFor(h.ultimate, melee) }] : []),
    { id: 'hit', label: 'Trúng đòn', anim: 'hit' as AnimName },
    { id: 'victory', label: 'Thắng', anim: 'victory' as AnimName }
  ];
  const moves: { id: SkinMove; label: string }[] = [
    { id: 'basic', label: h.basic.name },
    ...(h.ultimate ? [{ id: 'ult' as const, label: ult.name }] : []),
    ...(hasFourth(heroId) ? [{ id: 'tc' as const, label: h.transcend!.name }] : [])
  ];

  return (
    <div className="skp" data-testid="skin-preview" data-skin={skinId ?? ''} data-tab={tab} data-move={tab === 'skill' ? cur ?? '' : undefined}
      style={{ '--wd-bg': `url("${WARDROBE_BG}")`, '--sk-tint': def?.tint ?? `var(--color-${h.faction})` } as CSSProperties}>
      <div className="skp-bg" aria-hidden />
      <div className="skp-head safe-top">
        <BackButton data-testid="skin-preview-close" onClick={onClose}>{sk('previewTitle')}</BackButton>
        <h1 className="title-brush skp-title">{sk('previewTitle')}</h1>
      </div>
      <FlagTabs<Tab> className="skp-tabs" value={tab} testId={t => `skin-preview-tab-${t}`}
        onChange={t => { if (t !== tab) { uiSfx(); setTab(t); } }}
        options={[{ value: 'skill', label: sk('tabSkill') }, { value: 'art', label: sk('tabArt') }, { value: 'motion', label: sk('tabMotion') }]} />

      <div className="skp-stage">
        <div className={`skp-frame ${tab === 'skill' ? 'is-skill' : ''}`}>
          {tab === 'art' && <HeroSplash heroId={heroId} skin={skinId} living={1} idle className="skp-splash" />}
          {tab === 'motion' && <HeroIdle heroId={heroId} skin={skinId} play={play} />}
          {tab === 'skill' && <Suspense fallback={null}><SkinArena ref={arena} heroId={heroId} skin={skinId} onReady={() => setArenaReady(true)} /></Suspense>}
        </div>
        {tab === 'art' && text?.quote && <p className="skp-quote">"{text.quote}"</p>}
        {tab === 'motion' && (
          <div className="skp-moves">
            {motions.map(m => (
              <StoneButton key={m.id} size="sm" data-testid={`skin-preview-move-${m.id}`}
                onClick={() => setPlay(p => ({ anim: m.anim, n: p.n + 1 }))}>{m.label}</StoneButton>
            ))}
          </div>
        )}
        {tab === 'skill' && (
          <div className="skp-moves">
            {([{ id: null, label: sk('autoPlay') }, ...moves] as { id: SkinMove | null; label: string }[]).map(m => {
              // Ô đang chọn là Ngọc Bài, ô khác Mộc Bài; chiêu đang diễn thì chữ kim nhũ.
              const Btn = only === m.id ? JadeButton : StoneButton;
              return (
                <Btn key={m.id ?? 'auto'} size="sm" sfx="click" className={cur === m.id && only === null ? 'is-cur' : ''} disabled={!arenaReady}
                  data-testid={m.id ? `skin-preview-move-${m.id}` : 'skin-preview-auto'} aria-pressed={only === m.id}
                  onClick={() => setOnly(m.id)}>{m.label}</Btn>
              );
            })}
          </div>
        )}
      </div>

      <div className="skp-foot panel">
        <div className="min-w-0 flex-1">
          <div className="title-brush skp-name">{text?.name ?? h.name}</div>
          <div className="skp-sub">{text?.title ? `${h.name}, ${text.title}` : sk('baseTitle')}</div>
        </div>
        {owned
          ? <span className="skp-owned" data-testid="skin-preview-owned">{sk('owned')}</span>
          : buy
            ? (
              <GoldButton className="skp-buy" disabled={buy.disabled} onClick={buy.onBuy} data-testid="skin-preview-buy">
                {sk('buyNow')}<span className="skp-buy-price num">{buy.price}</span>
              </GoldButton>
            )
            : action}
      </div>
    </div>
  );
}
