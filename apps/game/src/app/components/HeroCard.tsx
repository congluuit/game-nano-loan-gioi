// Thẻ tướng dùng chung: lưới Tướng, Thiên Thư Lục, băng ghế Xếp trận, popup thưởng, chiêu mộ.
// Khung và nhãn theo bậc (R, SR, SSR, UR), phe chỉ là huy hiệu nhỏ ở góc. Ảnh thẻ lấy từ tranh ngầu thu nhỏ
// (public/ui/card-thumbs/<id>.webp, 240x320), thiếu thì dùng chân dung rối (Portrait,
// không có rig thì chữ viết tắt). Khung là ảnh public/ui/cards/frame_<bậc>.webp (cùng ảnh với màn chiêu mộ), ô ảnh,
// dải tên và nhãn bậc đặt theo biến CSS từng bậc trong hero-card.css.
// Mọi cỡ chữ tính theo bề rộng thẻ (đơn vị cqw) nên ba cỡ grid, row, large dùng chung một bố cục.
// Dải "Công tác" khi tướng
// đang đi công tác (heroAway), "Cộng Hưởng" khi tướng ở ô Cộng Hưởng (inResonance). Thẻ không tự đọc store, nơi gọi truyền cờ.
// Khung UR chỉ cho tướng UR thật. Tướng đã Siêu Việt (SSR hay UR) giữ khung bậc dữ liệu, cạnh nhãn
// bậc có dấu Siêu Việt mang số bậc (hcard-tc, ấn son viền kim) để SSR Siêu Việt không lẫn với UR.
// Thẻ SSR, UR đã có và tướng đứng đầu lực chiến (prop top) có viền sống theo đợt, thẻ khác
// đứng yên. Bộ hẹn giờ chung ở dưới chọn thẻ nào chạy, tối đa LIVE_MAX thẻ cùng lúc, chỉ thẻ đang trong khung nhìn.
// Ux2-heroes: kiểu look="bleed" cho lưới Tướng. Tranh tràn kín thẻ, khung bậc chỉ còn mép
// mỏng màu bậc và đá góc (art public/ui/ux/heroes/stone_<bậc>.webp) mang nhãn bậc, số cấp to chữ cọ kim nhũ góc dưới trái,
// tên góc dưới phải, dấu son "Ra trận" (inLineup) góc trên phải, huy hiệu hạng 1 đến 3 (topRank) trên tên. Tranh động qua
// heroCardLive.ts: vài thẻ hiện rõ nhất dùng LivingArt, thẻ khác thở CSS. Không truyền look thì thẻ y như cũ.
// SSR đã Thăng UR dùng khung, nhãn UR (tier từ heroTier(def, hero), hoặc prop ascended khi nơi gọi
// không truyền tier) và thêm dấu chữ "Thăng" dưới nhãn bậc (hero-card-asc.css) để không lẫn với UR gốc.
// Prop skin (id skin đang mặc, nơi gọi truyền cho tướng phe ta) đổi ảnh thẻ sang card-thumbs/<skinId>.webp và chân dung
// theo skin; skin chưa có ảnh thẻ trong manifest thì dùng ảnh gốc của tướng.
// VFX khung theo frameTier (HeroFrame.tsx: sương, khí mực, lửa kim nhũ, bảy sắc) sau và trước khung
// ở mọi kiểu thẻ. Prop frame đặt thẳng bậc; không truyền thì đọc frameTierOf của save (tướng đã sở hữu), không có trong save
// mà có star thì tính từ prop (star, transcend, awakened, Thăng UR). Thẻ bậc 3, 4 bỏ viền sống theo đợt (VFX đã đủ động).
import { memo, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { content } from '@nxt/data';
import { Portrait } from './Portrait';
import { StarRow } from './StarRow';
import { GameIcon } from './GameIcon';
import { RoleBadge } from './RoleBadge';
import type { GameIconId } from './GameIcon';
import { frameTierFrom, frameTierOf, heroTier, rarityVar } from '../rarity';
import type { FrameTier, RarityTier } from '../rarity';
import { useGame } from '../store';
import { FrameFlash, FrameFxBack, FrameFxFront, useFrameFx, useTierUp } from './HeroFrame';
import { attnMotionOff } from '../attn';
import './hero-card.css';
import { FitText } from './FitText';
import { PowerNumber } from './PowerNumber';
import { LivingArt } from './LivingArt';
import { breathDelay, useCardLive } from './heroCardLive';
import './hero-splash.css';
import './hero-card-asc.css';
import { assetUrl } from '../../assets/url';

/** grid: ô lưới 3 cột (rộng khoảng 110 px); row: ô băng ghế, popup thưởng (khoảng 72 px); large: thẻ lớn (khoảng 160 px). */
export type HeroCardSize = 'grid' | 'row' | 'large';

export interface HeroCardProps {
  heroId: string;
  /** Skin đang mặc (chỉ tướng phe ta); không truyền là hình gốc. */
  skin?: string;
  size?: HeroCardSize;
  /** Mặc định heroTier(def, { ascended }), tức bậc dữ liệu (SSR đã thăng là UR). */
  tier?: RarityTier;
  /** SSR đã Thăng UR (hero.ascended). Không truyền thì suy từ tier: SSR dữ liệu mà tier UR là đã thăng. */
  ascended?: boolean;
  /** false: ảnh mờ xám, hiện mảnh thay lực chiến. Mặc định true. */
  owned?: boolean;
  level?: number;
  star?: number;
  starMax?: number;
  /** Lực chiến, chỉ hiện ở cỡ grid và large. */
  power?: number;
  /** Chấm xanh góc ảnh: đang trên sân. */
  onField?: boolean;
  /** Chấm đỏ góc thẻ: lên được gì đó hoặc đủ mảnh mở. */
  ready?: boolean;
  /** Thẻ chưa có: mảnh có trên cần. */
  shards?: { have: number; need: number };
  selected?: boolean;
  /** Mờ đi (ví dụ tướng bị luật cấm ở Xếp trận). */
  dim?: boolean;
  /** Đang đi công tác (dải chéo trên ảnh, ảnh hơi mờ). */
  away?: boolean;
  /** Đang ở ô Cộng Hưởng (dải ngọc trên ảnh; cấp truyền vào nên là cấp theo Năm Trụ). */
  resonance?: boolean;
  /** Bậc Siêu Việt; từ 1 thì cạnh nhãn bậc có dấu Siêu Việt mang số bậc. Không đổi khung hay nhãn bậc. */
  transcend?: number;
  /** Tướng đứng đầu lực chiến (nơi gọi tính); có viền sống như thẻ SSR, UR dù bậc thấp. */
  top?: boolean;
  /** Framed (mặc định, khung ảnh theo bậc) hoặc bleed (tranh tràn, mép bậc mỏng, số cấp to). */
  look?: 'framed' | 'bleed';
  /** Chỉ kiểu bleed: tướng đang trong đội chính, có dấu son "Ra trận" góc trên phải. */
  inLineup?: boolean;
  /** Chỉ kiểu bleed: hạng lực chiến trong số tướng đã có; 1 đến 3 có huy hiệu hạng ở góc dưới phải, trên tên. */
  topRank?: number;
  /** Chỉ kiểu bleed: tranh động (mặc định true). false thì đứng yên. */
  living?: boolean;
  /** Chỉ kiểu bleed: huy hiệu vai trò (icon role_*) ở cột trái, dưới đá bậc và icon phe. */
  role?: boolean;
  /**
   * Chỉ kiểu bleed (lưới màn Tướng): viền bậc 1,5px, số cấp thư pháp vàng 20px, tên thư pháp 13px
   * trên dải mực ở chân thẻ, nhãn chéo "Trận" góc trên phải thay dấu son, lực chiến 12px không viền. Mặc định false (như cũ).
   */
  slim?: boolean;
  /** Nhãn phụ đè góc dưới ảnh (ví dụ "Cấm", "Mới"). */
  badge?: ReactNode;
  /**
   * Bậc VFX khung (frameTierOf). Không truyền: đọc từ save (tướng đã có), không có trong save thì tính từ star,
   * transcend, awakened. null: không VFX. Tướng phe địch, lộ tướng chiêu mộ nên truyền thẳng.
   */
  frame?: FrameTier | null;
  /** Đã thức tỉnh (chỉ dùng khi tính bậc VFX từ prop). */
  awakened?: boolean;
  /** VFX khung đứng yên (quầng tĩnh), không vào bộ lập lịch. */
  fxStill?: boolean;
  /**
   * Hiện nhãn "Mới" lấp lánh ba lần cho tướng vừa nhận chưa xem (cấp 1 và chưa có cờ
   * story.seen `hero_new_<id>`); bấm thẻ thì ghi cờ bằng mark_seen. Chỉ lưới màn Tướng truyền.
   */
  newTag?: boolean;
  onClick?: () => void;
  testId?: string;
  className?: string;
  style?: CSSProperties;
}

// Danh sách ảnh thẻ nhỏ

let thumbList: Promise<Set<string>> | null = null;
let thumbIds: Set<string> | null = null;

function loadThumbs() {
  thumbList ??= fetch(assetUrl('/ui/card-thumbs/manifest.json'))
    .then(r => (r.ok ? r.json() : []))
    .then((ids: unknown) => new Set(Array.isArray(ids) ? (ids as string[]) : []))
    .catch(() => new Set<string>())
    .then(s => (thumbIds = s));
  return thumbList;
}

/** Khóa ảnh thẻ: skin khi manifest có ảnh của skin, không thì heroId. */
const thumbKeyOf = (ids: Set<string>, heroId: string, skin?: string) => (skin && ids.has(skin) ? skin : heroId);

/**
 * has true: có ảnh thẻ; false: không có (dùng Portrait); null: đang đọc danh sách (để trống, không nạp atlas rối thừa).
 * key: khóa ảnh (id skin hay heroId).
 */
function useThumb(heroId: string, skin?: string): { has: boolean | null; key: string } {
  const read = (ids: Set<string> | null) => {
    if (!ids) return { has: null, key: heroId };
    const key = thumbKeyOf(ids, heroId, skin);
    return { has: ids.has(key), key };
  };
  const [v, setV] = useState<{ has: boolean | null; key: string }>(() => read(thumbIds));
  useEffect(() => {
    if (thumbIds) { setV(read(thumbIds)); return; }
    let live = true;
    void loadThumbs().then(s => { if (live) setV(read(s)); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heroId, skin]);
  return v;
}


// Viền sống theo đợt (động 0,8 giây, nghỉ 3 đến 5 giây, lệch pha)

/** Số thẻ chạy cùng lúc tối đa: lớp gây chú ý chỉ 1 đến 2 thứ trên một màn. */
const LIVE_MAX = 2;
const BURST_MS = 800;
const REST_MS = 3000;
const REST_JITTER_MS = 2000;
const TICK_MS = 200;

const liveCards = new Map<Element, { next: number; visible: boolean }>();
let liveActive = 0;
let liveTimer = 0;
let liveIo: IntersectionObserver | null = null;

function liveTick() {
  if (document.hidden || attnMotionOff()) return;
  const now = performance.now();
  // Duyệt thẻ đến hạn sớm nhất trước để các thẻ thay phiên, không thẻ nào bị bỏ đói.
  const due = [...liveCards].filter(([, c]) => c.visible && c.next <= now).sort((a, b) => a[1].next - b[1].next);
  for (const [el, c] of due) {
    if (liveActive >= LIVE_MAX) break;
    liveActive++;
    el.classList.add('is-burst');
    c.next = now + BURST_MS + REST_MS + Math.random() * REST_JITTER_MS;
    window.setTimeout(() => { el.classList.remove('is-burst'); liveActive--; }, BURST_MS);
  }
}

function liveAdd(el: Element) {
  liveIo ??= typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(es => { for (const e of es) { const c = liveCards.get(e.target); if (c) c.visible = e.isIntersecting; } })
    : null;
  // Lệch pha: lần đầu rơi ngẫu nhiên trong 0,3 đến 4 giây sau khi thẻ hiện.
  liveCards.set(el, { next: performance.now() + 300 + Math.random() * 3700, visible: !liveIo });
  liveIo?.observe(el);
  if (!liveTimer) liveTimer = window.setInterval(liveTick, TICK_MS);
}

function liveRemove(el: Element) {
  liveCards.delete(el);
  liveIo?.unobserve(el);
  if (el.classList.contains('is-burst')) el.classList.remove('is-burst');
  if (liveCards.size === 0 && liveTimer) { window.clearInterval(liveTimer); liveTimer = 0; }
}

/** Gắn phần tử mặt thẻ vào bộ hẹn giờ khi thẻ có viền sống. */
function useLiveBorder(on: boolean) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    liveAdd(el);
    return () => liveRemove(el);
  }, [on]);
  return ref;
}

export const HeroCard = memo(function HeroCard(p: HeroCardProps) {
  const def = content.heroes[p.heroId];
  const { has: thumb, key: thumbKey } = useThumb(p.heroId, p.skin);
  const [thumbBroken, setThumbBroken] = useState(false);
  useEffect(() => setThumbBroken(false), [thumbKey]);
  const tier0 = p.tier ?? (def ? heroTier(def, { ascended: p.ascended }) : 'R');
  // Dấu "Thăng": chỉ SSR dữ liệu đang hiện bậc UR.
  const asc = !!def && def.rarity === 'SSR' && tier0 === 'UR' && p.ascended !== false;
  const bleed = p.look === 'bleed';
  const fx = useCardFrameTier(p, def?.rarity, asc);
  const live = !bleed && (p.owned ?? true) && (tier0 === 'SSR' || tier0 === 'UR' || !!p.top) && !(fx != null && fx >= 3);
  const faceRef = useLiveBorder(live && !!def);
  const [liveRef, gl] = useCardLive(bleed && !!def && p.living !== false);
  useFrameFx(bleed ? liveRef : faceRef, def ? fx : null, !p.fxStill);
  useTierUp(bleed ? liveRef : faceRef, def ? fx : null, p.star);
  const isNew = useGame(s => !!p.newTag && (p.owned ?? true) && s.state.heroes[p.heroId]?.level === 1 && !s.state.story.seen.includes(newSeenId(p.heroId)));
  if (!def) return null;
  const onClick = p.onClick && isNew ? () => { useGame.getState().dispatch({ kind: 'mark_seen', id: newSeenId(p.heroId) }); p.onClick!(); } : p.onClick;
  if (bleed) return <BleedCard p={{ ...p, onClick }} tier={tier0} asc={asc} thumb={thumb} thumbKey={thumbKey} thumbBroken={thumbBroken} setThumbBroken={setThumbBroken} faceRef={liveRef} gl={gl} fx={fx} isNew={isNew} />;
  const tier = tier0;
  const size = p.size ?? 'grid';
  const owned = p.owned ?? true;
  const full = size !== 'row';
  const cls = `hcard hcard-${size} hcard-${tier.toLowerCase()}${live ? ' is-live' : ''}${owned ? '' : ' is-locked'}${p.selected ? ' is-selected' : ''}${p.dim ? ' is-dim' : ''}${p.away ? ' is-away' : ''} ${p.className ?? ''}`;
  // Tên dài co chữ: 11 cqw cho tên tới 9 ký tự, dài hơn thì nhỏ dần (tối thiểu 7 cqw).
  const nameFs = Math.max(7, Math.min(11, 100 / Math.max(def.name.length, 1)));
  const style = {
    '--rc': rarityVar(tier),
    '--fcol': `var(--color-${def.faction})`,
    '--name-fs': `${nameFs}cqw`,
    ...p.style
  } as CSSProperties;
  const stars = full && p.star != null && p.starMax != null;
  // Dãy sao: cỡ theo font-size của .hcard-stars (cqw trong hero-card.css) để 10 sao vừa ô ảnh.
  const shard = !owned && p.shards && p.shards.need > 0 ? p.shards : null;
  const frameUrl = assetUrl(`/ui/cards/frame_${tier.toLowerCase()}.webp`);
  // Hiệu ứng sáng (thẻ đã có): quầng tĩnh ôm hình khung cho mọi bậc. Thẻ sống (SSR, UR, đứng đầu lực chiến) thêm theo đợt
  // một vệt sáng chạy quanh thân khung, vệt quét qua tranh và vài hạt lóe ở mép (lớp is-burst do bộ hẹn giờ gắn).

  const body = (
    <>
      <span className="hcard-face" ref={faceRef}>
        <FrameFxBack tier={fx} rarity={tier} edges={3} />
        {owned && <img className="hcard-halo" src={frameUrl} alt="" draggable={false} decoding="async" />}
        <span className="hcard-win">
          {thumb && !thumbBroken
            ? <img className="hcard-img" src={assetUrl(`/ui/card-thumbs/${thumbKey}.webp`)} alt="" width={240} height={320}
                loading="lazy" decoding="async" draggable={false} onError={() => setThumbBroken(true)} />
            : thumb !== null && <Portrait heroId={p.heroId} skin={p.skin} className="hcard-portrait" />}
          {live && <span className="hcard-shine" />}
          {(stars || (owned && p.level != null) || p.badge != null) && <span className="hcard-shade" />}
        </span>
        <img className="hcard-frame" src={frameUrl} alt="" draggable={false} decoding="async" />
        <FrameFxFront tier={fx} frameUrl={frameUrl} />
        <FrameFlash />
        {isNew && <NewTag testId={p.testId ? `new-${p.heroId}` : undefined} />}
        {live && <span className="hcard-glint" style={{ '--frame': `url(${frameUrl})` } as CSSProperties} />}
        {live && <span className="hcard-sparks" aria-hidden><i /><i /><i /></span>}
        <span className="hcard-tier">{tier}<TcMark n={p.transcend} /></span>
        {asc && <AscMark />}
        {owned && (p.away || p.resonance) && (
          <span className={`hcard-tag ${p.away ? 'hcard-tag-away' : 'hcard-tag-res'}`} data-testid={p.testId ? `tag-${p.heroId}` : undefined}>
            {p.away ? 'Công tác' : 'Cộng Hưởng'}
          </span>
        )}
        <span className="hcard-fac">
          <GameIcon id={`fac_${def.faction}` as GameIconId} size={size === 'large' ? 26 : size === 'grid' ? 20 : 14} label="" />
        </span>
        {owned && p.onField && <span className="hcard-onfield" data-testid={p.testId ? `onfield-${p.heroId}` : undefined} />}
        {owned && p.level != null && full && <span className="hcard-level num">Cấp {p.level}</span>}
        {p.badge != null && <span className="hcard-badge">{p.badge}</span>}
        {stars && <StarRow className="hcard-stars" star={p.star!} max={p.starMax!} size="em" fx="sched" awakened={awakenedOf(p)} />}
        {full && <span className="hcard-name"><FitText ratio={0.85} floor={0}>{def.name}</FitText></span>}
      </span>
      {size !== 'row' && owned && p.power != null && (
        <span className="hcard-foot hcard-power" title="Lực chiến">
          <PowerNumber value={p.power} size="sm" compact glyph="fist" target={false} />
        </span>
      )}
      {size !== 'row' && shard && (
        <span className="hcard-foot hcard-shards">
          <span className="hcard-shards-row">
            <span>{p.ready ? <b className="hcard-open">Mở được</b> : 'Mảnh'}</span>
            <span className="num"><b>{shard.have}</b>/{shard.need}</span>
          </span>
          <span className="hcard-bar"><span style={{ width: `${Math.min(100, (shard.have / shard.need) * 100)}%` }} /></span>
        </span>
      )}
      {p.ready && <span className="hcard-ready" data-testid={p.testId ? `ready-${p.heroId}` : undefined} />}
    </>
  );
  return onClick ? (
    <button type="button" data-testid={p.testId} className={cls} style={style} onClick={onClick}>{body}</button>
  ) : (
    <div data-testid={p.testId} className={cls} style={style}>{body}</div>
  );
});

/** Sao đỏ son khi đã thức tỉnh: prop awakened, không có thì đọc save (tướng phe ta). */
function awakenedOf(p: HeroCardProps): boolean {
  return p.awakened ?? (p.owned !== false && !!useGame.getState().state.heroes[p.heroId]?.awakened);
}

/** Cờ story.seen của nhãn "Mới". */
const newSeenId = (heroId: string) => `hero_new_${heroId}`;

/** Nhãn "Mới": dải son nhỏ góc trên phải, vệt sáng lướt ba lần khi hiện rồi đứng yên (hero-card.css hcard-new). */
function NewTag({ testId }: { testId?: string }) {
  return <span className="hcard-new" data-testid={testId}><span>Mới</span></span>;
}

/** Bậc VFX khung của thẻ: prop frame, rồi save, rồi tính từ prop star. Thẻ chưa có hoặc không có sao: không VFX. */
function useCardFrameTier(p: HeroCardProps, rarity: RarityTier | undefined, asc: boolean): FrameTier | null {
  const owned = p.owned ?? true;
  const fromSave = useGame(s => (p.frame === undefined && owned ? frameTierOf(s.state, p.heroId) : null));
  if (p.frame !== undefined) return p.frame && p.frame > 0 ? p.frame : null;
  if (!owned || !rarity) return null;
  const t = fromSave ?? (p.star != null ? frameTierFrom(rarity, { star: p.star, transcend: p.transcend, awakened: p.awakened, ascended: asc }) : null);
  return t && t > 0 ? t : null;
}

/** Dấu Thăng UR dưới nhãn bậc: dải mực nhỏ viền kim chữ "Thăng". */
function AscMark() {
  return <span className="hcard-asc" title="Đã Thăng UR" aria-label="Đã Thăng UR">Thăng</span>;
}

/** Dấu Siêu Việt cạnh nhãn bậc: ấn son nhỏ viền kim mang số bậc. */
function TcMark({ n }: { n?: number }) {
  if (!n || n <= 0) return null;
  return <sup className="hcard-tc num" title={`Siêu Việt ${n}`} aria-label={`Siêu Việt ${n}`}>{n}</sup>;
}

// Kiểu bleed

function BleedCard({ p, tier, asc, thumb, thumbKey, thumbBroken, setThumbBroken, faceRef, gl, fx, isNew }: {
  p: HeroCardProps; tier: RarityTier; asc: boolean; thumb: boolean | null; thumbKey: string; thumbBroken: boolean; setThumbBroken: (b: boolean) => void;
  faceRef: RefObject<HTMLSpanElement | null>; gl: boolean; fx: FrameTier | null; isNew: boolean;
}) {
  const def = content.heroes[p.heroId]!;
  const size = p.size ?? 'grid';
  const owned = p.owned ?? true;
  const full = size !== 'row';
  const t = tier.toLowerCase();
  const cls = `hcard hcard-bleed hcard-${size} hcard-${t}${owned ? '' : ' is-locked'}${p.selected ? ' is-selected' : ''}${p.dim ? ' is-dim' : ''}${p.away ? ' is-away' : ''}${p.living === false ? ' is-still' : ''}${p.slim ? ' hcard-slim' : ''} ${p.className ?? ''}`;
  // Tên đứng góc dưới phải cạnh số cấp: tên ngắn chữ to, tên dài co tới 0,85 cỡ rồi xuống hai dòng (FitText).
  const nameFs = def.name.length <= 8 ? 10.5 : 9.6;
  const style = {
    '--rc': rarityVar(tier),
    '--fcol': `var(--color-${def.faction})`,
    '--name-fs': `${nameFs}cqw`,
    '--breath-delay': breathDelay(p.heroId),
    ...p.style
  } as CSSProperties;
  const stars = full && p.star != null && p.starMax != null;
  const shard = !owned && p.shards && p.shards.need > 0 ? p.shards : null;
  const thumbUrl = assetUrl(`/ui/card-thumbs/${thumbKey}.webp`);
  const hasThumb = !!thumb && !thumbBroken;
  // Huy hiệu hạng chỉ có art cho hạng 1 đến 3 (rồng song kiếm kim nhũ trầm, hổ hai kích bạc, phượng và đao đồng trầm).
  const rank = owned && p.topRank != null && p.topRank >= 1 && p.topRank <= 3 ? p.topRank : 0;
  const lvEl = owned && p.level != null
    ? <span className={`hcard-lv${p.level >= 100 ? ' is-3' : ''}`} data-testid={p.testId ? `level-${p.heroId}` : undefined}>{p.level}</span>
    : null;
  const rankEl = rank > 0 ? (
    <span className={`hcard-rank hcard-rank-${rank}`} data-testid={p.testId ? `top-${p.heroId}` : undefined} title={`Hạng ${rank} lực chiến`}
      style={{ '--rimg': `url(${assetUrl(`/ui/ux/heroes/rank_${rank}.webp`)})` } as CSSProperties}>
      <span className="hcard-rank-in">
        <img src={assetUrl(`/ui/ux/heroes/rank_${rank}.webp`)} alt="" draggable={false} decoding="async" />
        <span className="hcard-rank-sheen" />
        <span className="hcard-rank-n">{rank}</span>
      </span>
    </span>
  ) : null;
  // Sao lấp lánh: cỡ sao theo font-size của hcard-stars (cqw, hero-card.css), lấp lánh theo is-fx của thẻ.
  const starEl = stars ? <StarRow className="hcard-stars" star={p.star!} max={p.starMax!} size="em" fx="sched" awakened={awakenedOf(p)} /> : null;
  const body = (
    <>
      <span className="hcard-face" ref={faceRef}>
        <FrameFxBack tier={fx} rarity={tier} edges={3} />
        <span className="hcard-win">
          {hasThumb
            ? (gl && owned
                ? <LivingArt src={thumbUrl} className="hcard-living" intensity={0.7} position="50% 0%" />
                : <img className="hcard-img" src={thumbUrl} alt="" width={240} height={320}
                    loading="lazy" decoding="async" draggable={false} onError={() => setThumbBroken(true)} />)
            : thumb !== null && <Portrait heroId={p.heroId} skin={p.skin} className="hcard-portrait" />}
          <span className="hcard-shade" />
        </span>
        <span className="hcard-edge" />
        <FrameFxFront tier={fx} />
        <FrameFlash />
        {isNew && <NewTag testId={p.testId ? `new-${p.heroId}` : undefined} />}
        <span className="hcard-stone">
          <img src={assetUrl(`/ui/ux/heroes/stone_${t}.webp`)} alt="" draggable={false} decoding="async" />
          <span className="hcard-stone-t">{tier}<TcMark n={p.transcend} /></span>
          {asc && <AscMark />}
        </span>
        <span className="hcard-fac">
          <GameIcon id={`fac_${def.faction}` as GameIconId} size={size === 'large' ? 22 : size === 'grid' ? 16 : 12} label="" />
        </span>
        {p.role && <RoleBadge role={def.role} className="hcard-role" />}
        {owned && p.inLineup && p.slim && (
          <span className="hcard-corner" data-testid={p.testId ? `inlineup-${p.heroId}` : undefined} title="Đang ra trận">
            {/* Nhãn Trận thở nhẹ (fx-breathe-lo của motion-kit). */}
            <span className="fx-breathe fx-breathe-lo">Trận</span>
          </span>
        )}
        {owned && p.inLineup && !p.slim && (
          <span className="hcard-seal" data-testid={p.testId ? `inlineup-${p.heroId}` : undefined}>
            <img src={assetUrl('/ui/ux/heroes/seal.webp')} alt="" draggable={false} decoding="async" />
            <span className="fx-breathe fx-breathe-lo">Ra<br />trận</span>
          </span>
        )}
        {owned && (p.away || p.resonance) && (
          <span className={`hcard-tag ${p.away ? 'hcard-tag-away' : 'hcard-tag-res'}`} data-testid={p.testId ? `tag-${p.heroId}` : undefined}>
            {p.away ? 'Công tác' : 'Cộng Hưởng'}
          </span>
        )}
        {p.badge != null && <span className="hcard-badge">{p.badge}</span>}
        {full && (p.slim ? (
          // Hàng trên dải tên gồm số cấp (trái) và huy hiệu hạng, sao (phải); dải mực tên ở chân thẻ. Tên dài co
          // tới 0,8 cỡ rồi xuống hai dòng, dải cao theo, hàng trên đẩy lên theo nên không đè.
          <span className="hcard-sfoot">
            <span className="hcard-sfoot-row">
              {lvEl}
              <span className="hcard-nm">{rankEl}</span>
            </span>
            {/* Hàng sao cả bề ngang (10 ô chia 5 và 5) ngay trên tên, trong dải mực. */}
            <span className="hcard-strip">{starEl && <span className="hcard-sline">{starEl}</span>}<FitText className="hcard-strip-t" ratio={0.8} floor={0}>{def.name}</FitText></span>
          </span>
        ) : (
          <>
            {lvEl}
            <span className="hcard-nm">
              {rankEl}
              {starEl}
              <span className="hcard-nm-t"><FitText ratio={0.85} floor={0}>{def.name}</FitText></span>
            </span>
          </>
        ))}
      </span>
      {size !== 'row' && owned && p.power != null && (
        <span className="hcard-foot hcard-power" title="Lực chiến">
          <PowerNumber value={p.power} size="sm" compact glyph="fist" target={false} />
        </span>
      )}
      {size !== 'row' && shard && (
        <span className="hcard-foot hcard-shards">
          <span className="hcard-shards-row">
            <span>{p.ready ? <b className="hcard-open">Mở được</b> : 'Mảnh'}</span>
            <span className="num"><b>{shard.have}</b>/{shard.need}</span>
          </span>
          <span className="hcard-bar"><span style={{ width: `${Math.min(100, (shard.have / shard.need) * 100)}%` }} /></span>
        </span>
      )}
      {p.ready && <span className="hcard-ready" data-testid={p.testId ? `ready-${p.heroId}` : undefined} />}
    </>
  );
  return p.onClick ? (
    <button type="button" data-testid={p.testId} className={cls} style={style} onClick={p.onClick}>{body}</button>
  ) : (
    <div data-testid={p.testId} className={cls} style={style}>{body}</div>
  );
}
