// Màn Chiêu Mộ: tab banner đang mở, ảnh banner, tỷ lệ và pity in to, nút 1 lượt
// 10 lượt kèm giá, lượt miễn phí có chấm đỏ, lịch sử, Ước Nguyện. Quay xong thì phủ SummonReveal (DOM: rửa ảnh,
// thẻ cháy chạm đốt, lộ tướng sóng mây) với result.gacha; trong lúc lật thẻ màn vẫn hiện số trước khi quay, đóng xong mới
// cập nhật. Nút Quay thêm trong màn lật thẻ đóng màn rồi quay lại đúng số lượt vừa quay.
// Dữ liệu: gachaStatus, bannerOpen của @nxt/core; gacha, factions của @nxt/data. Chọn cách trả ở đây chỉ để
// hiện giá trên nút (miễn phí, phù, kim cương theo thứ tự như gacha_pull); kiểm tra thật vẫn ở reducer.
// Banner Tuần (kind weekly) hiện UR nổi bật của tuần (status.banner đã điền featured,
// featuredSsr), tỷ lệ có UR, đếm pity UR, đếm ngược tới hết tuần, ô "Tuần sau" (components/WeeklyBanner.tsx). Banner chưa tới
// ngày mở thì không có tab. Đồng hồ màn theo gameNow để đồng hồ dev (DevPanel) đổi được tuần.
// Banner Tuần chưa tới ngày mở thì có tab mờ "Mở sau" kèm ngày mở (giờ Việt Nam), chạm báo ngày
// giờ mở, không chọn được. data-testid: banner-soon-<id>.
// Tướng chưa ra mắt (isReleased của @nxt/core theo đồng hồ màn) không hiện ở ảnh banner
// (nhóm đại diện, tướng nổi bật), danh sách Ước Nguyện, ô Tuần sau (components/WeeklyBanner.tsx ghi "Tướng mới" kèm ngày ra mắt).
// Hồ quay thật do core lọc.
// Summon: bố cục kiểu game. Tranh banner tràn 58% màn không khung (StageArt: tranh ngầu
// thở của tướng nổi bật, cuốn Thiên Thư cho banner thường trực, tướng tiêu biểu cho Phe và Thường), tên thư pháp 30px xiên ở góc
// dưới trái, đếm giờ góc dưới phải, cột icon phe ở mép phải tranh. Tỉ lệ thành một dòng chữ mảnh kèm nút ui_rates mở sheet giấy
// (bảng tỉ lệ, bảo đảm, tỷ lệ lượt kế, Tuần sau, lịch sử); bảo đảm là vòng tiến độ 40px ngay trên Quay 10; Ước Nguyện là nút
// ui_wish kèm điểm, chạm mở sheet; nút ui_codex "Xem tướng" góc trên trái tranh (pool-open) mở sheet Tướng có thể ra (UR, SSR,
// SR theo hồ quay của banner, tướng nổi bật đứng đầu); (nút Đổi wish-open trong sheet mở WishPicker như cũ). Chọn banner bằng dải mảnh tranh 72x56 ở
// đáy thay bốn tab chữ; (9): hạt theo banner (mountAmbient), vệt sáng Quay 10, viền lửa mực Quay 1
// miễn phí, vòng bảo đảm gần mốc nhịp, banner tướng (giới hạn, Banner Tuần) có cột Xem trước, dòng "N lượt nữa chắc chắn", con rối
// chibi động trên tranh (FeaturedChibi) và sheet Xem nhanh tướng (hero-peek); mảnh chọn quầng thở, parallax ba lớp khi vuốt, sheet mở bằng InkSweep; màn toàn màn hình không thanh tab, nút Về tròn (summon-back) góc dưới trái về Nhà; testid giữ như cũ (banner-, banner-locked-, banner-soon-, summon-tabs, pity-*, rate-*, first-ssr).
// Banner Tân Thủ (components/summon/RookieBanner.tsx, lõi rookieView, rookie_roll, rookie_lock của @nxt/core): khi banner
// còn mở (rookieView(...).open) thì dải chọn có mảnh Tân Thủ đứng đầu (banner-rookie), chạm mở tờ giấy kết quả. Có kết quả đang
// chờ chốt thì vào màn là tự mở tờ đó. Chốt tay hoặc lần cuối tự chốt thì đóng tờ, phát màn lật thẻ như quay thường bằng play,
// đóng xong báo tóm tắt (lần tự chốt có thêm câu báo). testid phần mới: xem đầu RookieBanner.tsx.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as RPointerEvent, ReactNode } from 'react';
import { bannerOpen, dayKey, defaultContent, gachaStatus, isUnlocked, itemSources, rookieView, unlockLabel } from '@nxt/core';
import type { Command, GachaPull, GachaStatus, PlayerState } from '@nxt/core';
import { content, gacha, heroOrder, heroTextOf, itemDef, itemIcon, ROLE_NAMES } from '@nxt/data';
import type { BannerDef, ItemId, ParticleSpec } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import { Bar, Button, Dialog, GoldButton, JadeButton, Modal, Panel, Portrait, SealButton, StoneButton, Toast, fmt, uiSfx, FitText } from '../components/ui';
import { BackButton, CloseButton, TagIcon } from '../components/GameButtons';
import { assetUrl } from '../../assets/url';
import { released } from './releaseUi';
import type { ToastHandle } from '../components/ui';
import { TopHud } from '../components/TopHud';
import { ItemIcon } from '../components/ItemIcon';
import { HeroSplash, loadSplashIds } from '../components/HeroSplash';
import { LivingArt } from '../components/LivingArt';
import { GameIcon } from '../components/GameIcon';
import type { GameIconId } from '../components/GameIcon';
import { RedDot } from '../components/RedDot';
import { RARITY_COLOR, RARITY_RAINBOW } from '../rarity';
import { WeeklyCaption, WeeklyNext, weeklyLeft } from '../components/WeeklyBanner';
import { GachaHistory } from '../components/GachaHistory';
import { SummonReveal } from '../components/SummonReveal';
import type { RevealCard } from '../components/SummonReveal';
import { gachaSfx } from '../../audio/gacha';
import { clientServerExt } from '../../net/role';
import '../components/summon.css';
import { mountAmbient } from '../../ambient';
import type { AmbientHandle } from '../../ambient';
import { useAttnMotionOff } from '../attn';
import { InkSweep, useInkClose } from '../components/InkSweep';
import { FeaturedChibi } from '../components/SummonFx';
import { SkillDetail } from '../components/SkillDetail';
import { RookieSheet, RookieThumb } from '../components/summon/RookieBanner';
import { SkillIcon } from '../components/SkillIcon';
import type { SkillSlot } from '../components/SkillIcon';
import { effectsText } from '../components/skillText';
import { animFor } from '../../battle/vfx/library';
import { isMelee } from '@nxt/sim';
import type { AnimName } from '../../battle/puppet/types';

const GEM: ItemId = 'kimcuong';
/** Màu banner theo token Giấy Mực: thường trực ngọc, giới hạn son, phe vàng đồng, phù thường mận. */
// Màu banner theo token Sơn Thủy; son và tím sương pha sáng để tên banner bút lông đọc được trên nền mực.
const BANNER_COLOR: Record<BannerDef['kind'], string> = {
  standard: 'var(--color-ngoc)', limited: 'color-mix(in srgb, var(--color-son) 72%, #fff)',
  faction: 'var(--color-gold)', common: 'color-mix(in srgb, var(--color-man) 85%, #fff)',
  weekly: 'color-mix(in srgb, var(--color-son) 85%, #fff)'
};
const FACTIONS = Object.values(content.factions);

/**
 * Hạt theo banner: mỗi kiểu banner một bộ hạt thưa 10 đến 16 hạt trên tranh. Tô màu bằng
 * data-amb trên lớp chứa (summon.css): jade đom đóm ngọc, white cánh hoa trắng, ash tro đỏ nhạt.
 */
const AMB: Record<string, ParticleSpec[]> = {
  // Số ở chất lượng Cao; Tự động nhân 0,75 nên ra khoảng 10 đến 12 hạt.
  hero: [{ kind: 'petals', count: 14, wind: 0.3 }],
  jade: [{ kind: 'fireflies', count: 14 }],
  thanma: [{ kind: 'embers', count: 16 }],
  luongson: [{ kind: 'leaves', count: 14, wind: 0.4 }],
  white: [{ kind: 'petals', count: 14, wind: -0.2 }],
  giangho: [{ kind: 'mist', count: 4 }, { kind: 'fireflies', count: 8 }],
  ash: [{ kind: 'embers', count: 13, wind: 0.3 }],
  common: [{ kind: 'leaves', count: 13, wind: 0.2 }]
};
const FACTION_AMB: Record<string, string> = { thanma: 'thanma', luongson: 'luongson', datviet: 'white', giangho: 'giangho', tamquoc: 'ash' };
const ambKeyOf = (b: BannerDef | undefined, faction: string) =>
  !b ? 'none' : b.kind === 'standard' ? 'jade' : b.kind === 'common' ? 'common' : b.kind === 'faction' ? (FACTION_AMB[faction] ?? 'ash') : 'hero';

type Pay = 'free' | 'ticket' | 'gem';
interface Price { pay: Pay | null; item: ItemId | null; qty: number }

function useNow(ms: number) {
  const [now, setNow] = useState(() => gameNow());
  useEffect(() => { const t = setInterval(() => setNow(gameNow()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}


/** Cách trả hiện trên nút, cùng thứ tự gacha_pull thử khi không ghi pay: miễn phí, phù, kim cương. pay null là không đủ gì. */
function priceOf(s: PlayerState, b: BannerDef, count: 1 | 10, free: number): Price {
  if (count === 1 && free > 0) return { pay: 'free', item: null, qty: 0 };
  const tickets = s.items[b.cost.ticket] ?? 0;
  if (tickets >= count) return { pay: 'ticket', item: b.cost.ticket, qty: count };
  const gem = count === 1 ? b.cost.gem : b.cost.gem10;
  if (gem !== null) return { pay: (s.items[GEM] ?? 0) >= gem ? 'gem' : null, item: GEM, qty: gem };
  return { pay: null, item: b.cost.ticket, qty: count };
}

/** Còn bao lâu tới mốc end (banner giới hạn). */
function timeLeft(end: string, now: number) {
  const ms = Math.max(0, Date.parse(end) - now);
  const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000), m = Math.floor((ms % 3600000) / 60000);
  return d > 0 ? `${d} ngày ${h} giờ` : h > 0 ? `${h} giờ ${m} phút` : `${m} phút`;
}

const pct = (v: number) => `${(Math.round(v * 1000) / 10).toLocaleString('vi-VN')}%`;

/** SSR đổi được bằng Ước Nguyện: mọi SSR gacha trừ limitedOnly. */
const WISH_HEROES = heroOrder.filter(id => content.heroes[id]?.rarity === 'SSR' && !gacha.limitedOnly.includes(id));

/** Tướng đại diện cho ảnh banner không có tướng nổi bật (bỏ tướng chưa ra mắt lúc now). */
function showcase(b: BannerDef, faction: string, now: number): string[] {
  const pool = heroOrder.filter(id => !gacha.limitedOnly.includes(id) && released('hero', id, now)
    && (b.kind !== 'faction' || content.heroes[id]?.faction === faction));
  const want = b.kind === 'common' ? ['SR', 'R'] : ['SSR'];
  const picked = pool.filter(id => want.includes(content.heroes[id]?.rarity ?? ''));
  return (picked.length >= 3 ? picked : pool).slice(0, 5);
}

/** Ngày mở theo giờ Việt Nam: "16/11" (year true: "16/11/2026"). */
function openDate(iso: string, year: boolean): string {
  const d = new Date(Date.parse(iso) + 7 * 3600000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}${year ? `/${d.getUTCFullYear()}` : ''}`;
}

/** Ngày game dạng 23/11 (theo giờ đổi ngày của game). */
const dayMonth = (ms: number) => { const d = dayKey(ms, defaultContent().economy.daily); return `${d.slice(8, 10)}/${d.slice(5, 7)}`; };

export function Summon() {
  const live = useGame(selState);
  const dispatch = useGame(s => s.dispatch);
  const dispatchAsync = useGame(s => s.dispatchAsync);
  const showReward = useGame(s => s.showReward);
  const now = useNow(30000);
  const toast = useRef<ToastHandle>(null);

  // Lúc lật thẻ, màn giữ state trước khi quay để số chỉ đổi sau khi đóng.
  const [frozen, setFrozen] = useState<PlayerState | null>(null);
  const state = frozen ?? live;

  // Banner có feature chưa mở (Banner Tuần mở ở ải 240) hiện tab mờ "Mở ở ải X" thay vì tab thường.
  const featureLocked = (b: BannerDef) => !!b.feature && !isUnlocked(b.feature, live, defaultContent());
  const banners = useMemo(() => gacha.banners.filter(b => bannerOpen(b, now) && !featureLocked(b)), [now, live.campaign.cleared]); // eslint-disable-line react-hooks/exhaustive-deps
  const locked = useMemo(() => gacha.banners.filter(b => bannerOpen(b, now) && featureLocked(b)), [now, live.campaign.cleared]); // eslint-disable-line react-hooks/exhaustive-deps
  // Banner Tuần chưa tới ngày mở (còn chưa hết hạn): tab mờ "Mở sau".
  const soon = useMemo(() => gacha.banners.filter(b => b.kind === 'weekly' && !!b.start && now < Date.parse(b.start) && (!b.end || now < Date.parse(b.end))), [now]);
  // Luồng người mới: chưa quay banner có bảo đảm lượt đầu (firstPull) thì mở sẵn banner đó, không thì banner giới hạn đang mở.
  /** Hộp hỏi khi thiếu phù: count lượt quay, shop cửa hàng bán phù (null nếu chưa mở), gem giá kim cương nếu banner cho trả. */
  const [askBuy, setAskBuy] = useState<{ count: 1 | 10; shop: string | null; gem: number | null } | null>(null);
  const [bannerId, setBannerId] = useState(() => {
    const first = gacha.firstPull?.banner;
    const t = gameNow();
    if (first && (live.gacha.pulls[first] ?? 0) === 0 && gacha.banners.some(b => b.id === first && bannerOpen(b, t))) return first;
    return (gacha.banners.find(b => b.kind === 'limited' && bannerOpen(b, t)) ?? gacha.banners.find(b => b.kind === 'weekly' && bannerOpen(b, t)))?.id ?? 'thienthu';
  });
  const banner = banners.find(b => b.id === bannerId) ?? banners[0];
  const [faction, setFaction] = useState(FACTIONS[0]!.id);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [wishOpen, setWishOpen] = useState(false);
  /** Sheet trượt lên: bảng tỉ lệ chi tiết, Ước Nguyện. */
  const [ratesOpen, setRatesOpen] = useState(false);
  const [wishSheet, setWishSheet] = useState(false);
  /** Sheet "Tướng có thể ra" (xem SSR, SR mỗi banner có thể ra). */
  const [poolOpen, setPoolOpen] = useState(false);
  /** Xem nhanh tướng nổi bật (id tướng) và chiêu đang mở từ đó; con rối chibi trên tranh múa khi chạm. */
  const [peek, setPeek] = useState<string | null>(null);
  const [peekSkill, setPeekSkill] = useState<{ heroId: string; slot: SkillSlot } | null>(null);
  const [chibiPlay, setChibiPlay] = useState<{ anim: AnimName; n: number }>({ anim: 'idle', n: 0 });
  const [splashIds, setSplashIds] = useState<Set<string> | null>(null);
  // Vuốt ngang trên tranh đổi banner: drag là độ lệch tranh theo ngón (px, đã giảm chấn), slide là hướng tranh mới
  // trượt vào (l: từ phải sang, r: từ trái sang), null khi đổi bằng mảnh chọn hay lúc mở màn.
  const [drag, setDrag] = useState(0);
  const [slide, setSlide] = useState<'l' | 'r' | null>(null);
  const swipe = useRef<{ id: number; x: number; y: number; on: boolean } | null>(null);
  const swallowClick = useRef(false);
  // Hạt theo banner: dựng một lần trên lớp smn-amb-host, đổi banner thì mờ đi, đổi bộ hạt, hiện lại (đổi dần).
  const still = useAttnMotionOff();
  const ambRef = useRef<HTMLDivElement>(null);
  const amb = useRef<AmbientHandle | null>(null);
  const ambKey = ambKeyOf(gacha.banners.find(b => b.id === bannerId), faction);
  useEffect(() => {
    const el = ambRef.current;
    if (!el || ambKey === 'none') return;
    if (!amb.current) {
      el.dataset.amb = ambKey;
      amb.current = mountAmbient(el, { particles: AMB[ambKey] ?? [] });
      return;
    }
    el.classList.add('is-out');
    const t = window.setTimeout(() => {
      el.dataset.amb = ambKey;
      amb.current?.set(AMB[ambKey] ?? []);
      el.classList.remove('is-out');
    }, 320);
    return () => window.clearTimeout(t);
  }, [ambKey]);
  useEffect(() => () => { amb.current?.destroy(); amb.current = null; }, []);
  useEffect(() => { preloadSummonArt(gacha.banners); }, []);
  useEffect(() => { let on = true; void loadSplashIds().then(k => { if (on) setSplashIds(k); }); return () => { on = false; }; }, []);
  const thumbsRef = useRef<HTMLDivElement>(null);
  // Dải thumbnail cuộn tới banner đang chọn (mở màn bằng banner giới hạn nằm sau Thiên Thư).
  useEffect(() => {
    const el = thumbsRef.current?.querySelector<HTMLElement>('.smn-thumb.is-on');
    el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [bannerId]);
  const [busy, setBusy] = useState(false);
  /** Lượt quay đang chờ máy chủ (gacha do server quay); null là không chờ. */
  const [waiting, setWaiting] = useState<1 | 10 | null>(null);

  const game = defaultContent();
  // Banner Tân Thủ tính theo state thật (không theo state giữ lúc lật thẻ); có kết quả chờ chốt thì mở sẵn tờ kết quả.
  const rookie = rookieView(live, game);
  const [rookieOpen, setRookieOpen] = useState(() => !!rookieView(live, defaultContent())?.pending);
  const status = useMemo(() => (banner ? gachaStatus(state, banner.id, { now, content: game, ext: clientServerExt() }) : null), [state, banner, now]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lượt đang lật: thẻ, số lượt (để Quay thêm), id làm key cho mỗi lần mở.
  const [reveal, setReveal] = useState<{ cards: RevealCard[]; count: 1 | 10 | null; id: number; note?: string } | null>(null);
  const again = useRef<1 | 10 | null>(null);

  /** Phủ màn lật thẻ, đóng xong thì nhả số và báo tóm tắt (hoặc quay tiếp nếu bấm Quay thêm). */
  const play = (cards: GachaPull[], before: PlayerState, count: 1 | 10 | null, note?: string) => {
    setFrozen(before);
    setBusy(true);
    setReveal({ cards: cards.map(c => ({ heroId: c.heroId, rarity: c.rarity, isNew: c.isNew, shards: c.shards, featured: c.featured })), count, id: Date.now(), note });
  };

  const closeReveal = (more: boolean) => {
    const r = reveal;
    setReveal(null);
    setFrozen(null);
    setBusy(false);
    if (more && r?.count) again.current = r.count;
    else if (r) toast.current?.show(r.note ? `${r.note} ${summary(r.cards)}` : summary(r.cards), 2600);
  };

  const pull = async (count: 1 | 10, gemOk = false) => {
    if (!banner || !status || busy) return;
    const price = priceOf(state, banner, count, status.free);
    // Thiếu phù: hỏi mua phù ở cửa hàng đã mở; banner cho trả kim cương thì hộp hỏi có thêm lựa
    // chọn quay bằng kim cương. Không có cửa hàng lẫn kim cương thì báo cách kiếm phù.
    if (price.pay !== 'ticket' && price.pay !== 'free' && !gemOk) {
      uiSfx('back');
      const shop = itemSources(banner.cost.ticket, live, defaultContent()).find(x => x.kind === 'shop' && x.unlocked);
      if (shop || price.pay === 'gem') { setAskBuy({ count, shop: shop?.id ?? null, gem: price.pay === 'gem' ? price.qty : null }); return; }
      toast.current?.show(lackText(banner, count), 2600);
      return;
    }
    if (!price.pay || !(count === 1 ? status.can1 : status.can10)) {
      uiSfx('back');
      toast.current?.show(lackText(banner, count), 2600);
      return;
    }
    gachaSfx.pull(count);
    const before = live;
    const cmd: Command = { kind: 'gacha_pull', banner: banner.id, count, pay: price.pay, ...(banner.kind === 'faction' ? { faction } : {}) };
    // Giữ số cũ và khóa nút trong lúc chờ server, kết quả về thì lật thẻ (không hiện kết quả máy rồi bị thay).
    setFrozen(before);
    setBusy(true);
    setWaiting(count);
    const r = await dispatchAsync(cmd);
    setWaiting(null);
    if (!r.ok) {
      setFrozen(null);
      setBusy(false);
      toast.current?.show(r.error, 2600);
      return;
    }
    if (r.result.gacha?.length) play(r.result.gacha, before, count);
    else {
      setFrozen(null);
      setBusy(false);
      showReward(r.result.reward);
    }
  };

  // Quay thêm: đợi màn nhả số (busy false, state mới) rồi quay lại đúng số lượt.
  useEffect(() => {
    if (busy || !again.current) return;
    const c = again.current;
    again.current = null;
    void pull(c);
  }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bản dev: window.__nxtSummonDemo([{ heroId, rarity }]) phát màn lật thẻ với thẻ tùy chọn, không quay thật (chụp ảnh, thử nhịp).
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as { __nxtSummonDemo?: (cards: Array<Partial<RevealCard> & { heroId: string }>) => void };
    w.__nxtSummonDemo = cards => setReveal({
      cards: cards.map(c => ({ rarity: content.heroes[c.heroId]?.rarity ?? 'R', isNew: false, shards: 5, featured: false, ...c })),
      count: null, id: Date.now()
    });
    return () => { delete w.__nxtSummonDemo; };
  }, []);

  /** Banner Tân Thủ đã nhận: đóng tờ kết quả, lật thẻ như quay thường. */
  const rookieLocked = (cards: GachaPull[], before: PlayerState, auto: boolean) => {
    setRookieOpen(false);
    const note = auto ? 'Lần cuối, kết quả tự chốt.' : undefined;
    if (cards.length) play(cards, before, null, note);
    else if (note) toast.current?.show(note, 2600);
  };

  const claimWish = (heroId: string) => {
    const before = live;
    const r = dispatch({ kind: 'claim_wish', heroId });
    if (!r.ok) { toast.current?.show(r.error, 2600); return; }
    setWishOpen(false);
    if (r.result.gacha?.length) play(r.result.gacha, before, null);
    else showReward(r.result.reward);
  };

  if (!banner || !status) {
    return (
      <div className="dot-grid flex h-full flex-col">
        <div className="flex-1 px-3 pt-16 text-center text-[13px] font-bold text-muted">Không có banner nào đang mở. Thiên Thư đi nghỉ phép.</div>
        <div className="smn-foot"><BackButton className="smn-back" data-testid="summon-back" onClick={() => useGame.getState().backRoot()}>Về</BackButton></div>
      </div>
    );
  }

  const free = status.free;
  const p1 = priceOf(state, banner, 1, free);
  const p10 = priceOf(state, banner, 10, free);
  const color = BANNER_COLOR[banner.kind];
  const ssrLeft = status.pityMax !== null ? Math.max(1, status.pityMax - status.pity) : null;
  // Banner đã điền tướng nổi bật theo tuần (Banner Tuần); banner khác giống hệt banner.
  const shown = status.banner;
  // Tướng nổi bật chưa ra mắt (lịch admin lệch ngày ra mắt) thì ảnh banner dùng nhóm đại diện.
  const featured = shown.featured && released('hero', shown.featured, now) ? shown.featured : undefined;
  const week = status.weekly?.current ?? null;
  const urLeft = status.urPityMax !== null ? Math.max(1, status.urPityMax - status.urPity) : null;
  const tiers = (shown.rates.UR ?? 0) > 0 ? (['UR', 'SSR', 'SR', 'R'] as const) : (['SSR', 'SR', 'R'] as const);
  const wishCost = gacha.wish.cost;

  // Tướng nổi bật cho cột Xem trước và dòng chắc chắn (banner giới hạn, Banner Tuần).
  const heroBanner = (shown.kind === 'limited' || shown.kind === 'weekly') && !!featured;
  const featSsr = shown.kind === 'weekly' ? shown.featuredSsr : undefined;
  const preview: { id: string; tier: 'UR' | 'SSR' }[] = !heroBanner ? [] : [
    { id: featured!, tier: content.heroes[featured!]?.rarity === 'UR' ? 'UR' : 'SSR' },
    ...(featSsr && released('hero', featSsr, now) ? [{ id: featSsr, tier: 'SSR' as const }] : [])
  ];
  const featName = featured ? content.heroes[featured]?.name ?? featured : '';
  const urSure = heroBanner && preview[0]?.tier === 'UR' && urLeft !== null;
  // Banner giới hạn: trượt tướng nổi bật một lần thì SSR kế chắc chắn là tướng nổi bật, nên tối đa ssrLeft lượt khi
  // đã trượt (featuredSure), không thì ssrLeft cộng một trần pity nữa.
  // Cùng luật cho SSR tăng tỷ lệ của Banner Tuần (featuredShare 0,3). ssrFeat là tướng SSR được bảo đảm.
  const ssrFeat = shown.kind === 'limited' ? featured : featSsr && released('hero', featSsr, now) ? featSsr : undefined;
  const ssrFeatName = ssrFeat ? content.heroes[ssrFeat]?.name ?? ssrFeat : '';
  const ruleOn = heroBanner && !!ssrFeat && ssrLeft !== null && status.pityMax !== null;
  const ruleLeft = ruleOn ? (status.featuredSure ? ssrLeft! : ssrLeft! + status.pityMax!) : null;
  const limSure = ruleOn && shown.kind === 'limited';
  const limLeft = limSure ? ruleLeft : null;
  const peekNote = (id: string) => id === featured
    ? (preview[0]?.tier === 'UR' ? `Ra UR là chắc chắn ${featName}, tối đa ${status.urPityMax ?? ''} lượt.`
      : status.featuredSure ? `SSR kế tiếp chắc chắn là ${featName} (lần SSR trước đã trượt).`
        : `Mỗi SSR ${pct(shown.featuredShare ?? 0)} là ${featName}; trượt một lần thì SSR kế chắc chắn là ${featName}.`)
    : status.featuredSure ? `SSR tăng tỷ lệ tuần này. SSR kế tiếp chắc chắn là ${content.heroes[id]?.name ?? id} (lần SSR trước đã trượt).`
      : `SSR tăng tỷ lệ tuần này, mỗi SSR ${pct(shown.featuredShare ?? 0)} là ${content.heroes[id]?.name ?? id}; trượt một lần thì SSR kế chắc chắn là ${content.heroes[id]?.name ?? id}.`;
  const chibiDance = () => {
    const h = featured ? content.heroes[featured] : undefined;
    if (!h) return;
    setChibiPlay(p => ({ anim: animFor(h.ultimate ?? h.basic, isMelee(h)), n: p.n + 1 }));
  };
  // Mỗi banner một trạng thái (chấm lượt miễn phí, tướng nổi bật tuần cho thumbnail).
  const statusOf = (b: BannerDef) => (b.id === banner.id ? status : gachaStatus(state, b.id, { now, content: game, ext: clientServerExt() }));
  const rings: { tier: 'UR' | 'SSR' | 'SR'; left: number; max: number; testId: string }[] = [];
  if (urLeft !== null && status.urPityMax !== null) rings.push({ tier: 'UR', left: urLeft, max: status.urPityMax, testId: 'pity-ur' });
  if (ssrLeft !== null && status.pityMax !== null) rings.push({ tier: 'SSR', left: ssrLeft, max: status.pityMax, testId: 'pity-ssr' });
  if (status.srIn !== null && shown.srEvery) rings.push({ tier: 'SR', left: Math.max(1, status.srIn), max: shown.srEvery, testId: 'pity-sr' });
  const wish = state.gacha.wish;
  // Vuốt: ngưỡng nhận hướng 10px (ngang trội hơn dọc), đổi banner khi buông quá 40px; ở banner đầu hay cuối thì kéo nặng tay
  // rồi bật về. Không vuốt khi đang quay, đang lật thẻ hay đang mở sheet, hộp thoại.
  const canSwipe = !busy && !reveal && !ratesOpen && !wishSheet && !poolOpen && !peek && !peekSkill && !wishOpen && !historyOpen && !askBuy && !rookieOpen;
  const at = banners.findIndex(b => b.id === banner.id);
  const shiftBanner = (step: 1 | -1) => {
    const next = banners[at + step];
    if (!next) return false;
    uiSfx();
    setSlide(step > 0 ? 'l' : 'r');
    setBannerId(next.id);
    return true;
  };
  const onSwipeDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!canSwipe || e.button > 0 || banners.length < 2) return;
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
  };
  const onSwipeMove = (e: RPointerEvent<HTMLDivElement>) => {
    const sw = swipe.current;
    if (!sw || sw.id !== e.pointerId) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (!sw.on) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) { sw.on = true; e.currentTarget.setPointerCapture?.(e.pointerId); }
      else { if (Math.abs(dy) > 10) swipe.current = null; return; }
    }
    const edge = (dx > 0 && at <= 0) || (dx < 0 && at >= banners.length - 1);
    setDrag(dx * (edge ? 0.16 : 0.45));
  };
  const onSwipeEnd = (e: RPointerEvent<HTMLDivElement>) => {
    const sw = swipe.current;
    if (!sw || sw.id !== e.pointerId) return;
    swipe.current = null;
    if (!sw.on) return;
    swallowClick.current = true;
    setTimeout(() => { swallowClick.current = false; }, 0);
    const dx = e.clientX - sw.x;
    if (e.type === 'pointerup' && Math.abs(dx) >= 40) shiftBanner(dx < 0 ? 1 : -1);
    setDrag(0);
  };

  const pickBanner = (b: BannerDef) => {
    const lk = locked.find(x => x.id === b.id), sn = soon.find(x => x.id === b.id);
    if (lk) { uiSfx('back'); toast.current?.show(`${lk.name} ${unlockLabel(lk.feature!, defaultContent()).toLowerCase()}.`, 2400); }
    else if (sn) { uiSfx('back'); toast.current?.show(`${sn.name} mở lúc 05:00 ngày ${openDate(sn.start!, true)}.`, 2400); }
    else { uiSfx(); setSlide(null); setBannerId(b.id); }
  };

  return (
    <div className={`summon-root smn-root relative flex h-full flex-col ${still ? 'is-still' : ''}`} data-testid="summon">
      {/* Tranh banner tràn: không khung, tối dần ở đáy, chữ viết thẳng lên tranh. */}
      <div className={`smn-stage is-${shown.kind}`} style={{ '--bc': color } as CSSProperties} data-testid="summon-banner"
        onPointerDown={onSwipeDown} onPointerMove={onSwipeMove} onPointerUp={onSwipeEnd} onPointerCancel={onSwipeEnd}
        onClickCapture={e => { if (swallowClick.current) { e.stopPropagation(); e.preventDefault(); } }}>
        <div key={banner.id} className={`smn-slide ${slide ? `is-in-${slide}` : ''} ${drag ? 'is-drag' : ''}`}
          style={drag ? { transform: `translateX(${drag}px)` } : undefined}>
          <StageArt banner={banner} featured={featured} faction={faction} now={now} splashIds={splashIds} />
        </div>
        {/* Parallax khi vuốt: tranh theo ngón 1, sương 0,5, tên banner 1,3. */}
        <div className={`smn-fog ${drag ? 'is-drag' : ''}`} style={drag ? { transform: `translateX(${drag * 0.5}px)` } : undefined} aria-hidden />
        <div ref={ambRef} className="smn-amb-host" aria-hidden />
        <div className="smn-shade" />
        {/* Xem tướng có thể ra: nút tròn góc trên trái tranh (cột phải dành cho chọn phe). */}
        <button className="icon-btn icon-btn-sm smn-pool-btn" data-sfx="none" data-testid="pool-open" aria-label="Tướng có thể ra ở banner này"
          onClick={() => { uiSfx(); setPoolOpen(true); }}>
          <span className="icon-btn-disc"><GameIcon id="ui_codex" size={28} label="Tướng" /></span>
          <span className="icon-btn-label">Xem tướng</span>
        </button>
        {banner.kind === 'faction' && (
          <div className="smn-factions" data-testid="faction-pick" role="radiogroup" aria-label="Chọn phe">
            {FACTIONS.map(f => (
              <button key={f.id} data-sfx="none" role="radio" aria-checked={f.id === faction} data-testid={`faction-${f.id}`}
                className={`icon-btn icon-btn-sm smn-fac ${f.id === faction ? 'is-on' : ''}`} style={{ '--fc': `var(--color-${f.id})` } as CSSProperties}
                onClick={() => { uiSfx(); setFaction(f.id); }}>
                <span className="icon-btn-disc"><GameIcon id={`fac_${f.id}` as GameIconId} size={30} label={f.name} /></span>
                <span className="icon-btn-label">{f.name}</span>
              </button>
            ))}
          </div>
        )}
        {preview.length > 0 && (
          <div className="smn-preview" data-testid="featured-preview">
            <span className="smn-preview-k">Xem trước</span>
            {preview.map(p => (
              <button key={p.id} type="button" data-sfx="none" className={`smn-preview-hero is-${p.tier}`} data-testid={`preview-${p.id}`}
                aria-label={`Xem nhanh ${content.heroes[p.id]?.name ?? p.id}`} onClick={() => { uiSfx(); setPeek(p.id); }}>
                <span className="smn-preview-img"><img src={assetUrl(`/ui/card-thumbs/${p.id}.webp`)} alt="" draggable={false} /></span>
                <span className={`smn-preview-tier rar-${p.tier}`}>{p.tier}</span>
                <FitText className="smn-preview-name" min={8}>{content.heroes[p.id]?.name ?? p.id}</FitText>
              </button>
            ))}
          </div>
        )}
        {heroBanner && (
          <FeaturedChibi key={featured} heroId={featured!} still={still} play={chibiPlay} className="smn-stage-chibi" testId="featured-chibi"
            label={`${featName} ra đòn`} onTap={() => { uiSfx(); chibiDance(); }} />
        )}
        <div key={`cap-${banner.id}`} className={`smn-cap ${slide ? 'is-in' : ''} ${drag ? 'is-drag' : ''}`}
          style={drag ? { transform: `translateX(${drag * 1.3}px)` } : undefined}>
          <div className="min-w-0 flex-1">
            {status.firstSsr ? (
              <div className="smn-first" data-testid="first-ssr">Lượt đầu ở banner này chắc chắn ra <b className="rar-SSR">SSR</b></div>
            ) : heroBanner && (urSure || ssrLeft !== null) && (
              <div className="smn-guar" data-testid="featured-guarantee">
                <b className="smn-guar-n num">{urSure ? urLeft : limLeft ?? ssrLeft}</b>
                {urSure || limLeft !== null
                  ? <span>lượt nữa chắc chắn nhận <b className={`${urSure ? 'rar-UR' : 'rar-SSR'} whitespace-nowrap`}>{featName}</b></span>
                  : <span>lượt nữa chắc SSR, {pct(shown.featuredShare ?? 0)} là <b className="rar-SSR whitespace-nowrap">{featName}</b></span>}
              </div>
            )}
            <FitText as="h1" min={22} className={`title-brush smn-name ${heroBanner ? 'is-tap' : ''}`} style={{ color }}
              onClick={heroBanner ? () => { uiSfx(); setPeek(featured!); } : undefined}>{banner.name}</FitText>
            {shown.kind === 'weekly' && featured ? (
              <WeeklyCaption ur={featured} ssr={shown.featuredSsr} ssrShare={shown.featuredShare ?? 0} now={now} />
            ) : (
              <div className="smn-sub">
                {banner.featured && released('hero', banner.featured, now)
                  ? <>Nổi bật: <b className="rar-SSR">{content.heroes[banner.featured]?.name}</b>, chiếm {pct(banner.featuredShare ?? 0)} số SSR</>
                  : banner.kind === 'faction' ? <>Chỉ ra tướng phe <b style={{ color: `var(--color-${faction})` }}>{content.factions[faction]?.name}</b></>
                    : banner.kind === 'common' ? 'Phù Thường, mỗi ngày một lượt miễn phí' : 'Thường trực, tích điểm Ước Nguyện'}
              </div>
            )}
          </div>
          {banner.end && <span className="smn-timer">Còn {timeLeft(banner.end, now)}</span>}
          {!banner.end && week && <span className="smn-timer" data-testid="weekly-left">Đổi tướng sau {weeklyLeft(week.endAt, now)}</span>}
        </div>
      </div>

      {/* Hàng tiền (TopHud compact, bước ghép) nằm trên tranh, canh phải: phù của banner và kim cương. */}
      <div className="smn-top">
        <TopHud items={state.items} compact show={[banner.cost.ticket, GEM]} />
      </div>

      <div className="smn-body">
        {/* Tỉ lệ một dòng chữ mảnh, bảng chi tiết trong sheet; hai (ba) vòng bảo đảm ngay trên Quay 10. */}
        <div className="smn-info">
          <div className="smn-rates" aria-label="Tỉ lệ mỗi lượt">
            {tiers.map(r => (
              <span key={r} className="smn-rate" data-testid={`rate-${r}`}><span className={`rar-${r}`}>{r}</span> <span className={`num rar-${r}`}>{pct(shown.rates[r] ?? 0)}</span></span>
            ))}
            {/* Máy chủ còn khóa UR (gachaStatus.urOpenAt): Banner Tuần chưa ra UR, ghi ngày mở. */}
            {status && status.urOpenAt > 0 && (
              <span className="smn-rate" data-testid="ur-open"><span className="rar-UR">UR</span> mở <span className="num">{dayMonth(status.urOpenAt)}</span></span>
            )}
          </div>
          <button className="icon-btn icon-btn-sm smn-ib" data-sfx="none" data-testid="rates-open" aria-label="Bảng tỉ lệ và bảo đảm"
            onClick={() => { uiSfx(); setRatesOpen(true); }}>
            <span className="icon-btn-disc"><GameIcon id="ui_rates" size={28} label="Tỉ lệ" /></span>
          </button>
          <div className="smn-rings">
            {rings.map(r => <PityRing key={r.tier} {...r} />)}
          </div>
        </div>

        <div className="smn-pulls">
          <button className="icon-btn icon-btn-sm smn-ib smn-wish" data-sfx="none" data-testid="wish-btn" aria-label={`Ước Nguyện, ${wish} trên ${wishCost} điểm`}
            onClick={() => { uiSfx(); setWishSheet(true); }}>
            <span className="icon-btn-disc"><GameIcon id="ui_wish" size={28} label="Ước" /></span>
            <span className="smn-wish-num num" data-testid="wish-points">{wish}/{wishCost}</span>
            {wish >= wishCost && <RedDot className="right-0 top-0" />}
          </button>
          <PullButton count={1} price={p1} ticket={banner.cost.ticket} tickets={state.items[banner.cost.ticket] ?? 0} free={free} busy={busy} waiting={waiting === 1} onPull={pull} />
          <PullButton count={10} price={p10} ticket={banner.cost.ticket} tickets={state.items[banner.cost.ticket] ?? 0} free={0} busy={busy} waiting={waiting === 10} ready={p10.pay !== null && status.can10} onPull={pull} />
        </div>
      </div>

      {/* Chọn banner: dải mảnh tranh ở đáy (thay bốn tab chữ ở đỉnh). testid giữ như tab cũ: banner-, banner-locked-, banner-soon-. */}
      {/* Màn toàn màn hình như màn con: không thanh tab, nút Về tròn góc dưới trái về Nhà. */}
      <div className="smn-foot">
      <BackButton className="smn-back" data-testid="summon-back" onClick={() => useGame.getState().backRoot()}>Về</BackButton>
      <div className="smn-thumbs no-scrollbar" data-testid="summon-tabs" role="tablist" ref={thumbsRef}>
        {rookie?.open && <RookieThumb view={rookie} onPick={() => setRookieOpen(true)} />}
        {banners.map(b => {
          const st = statusOf(b);
          return <BannerThumb key={b.id} banner={b} on={b.id === banner.id} faction={faction} now={now} status={st}
            testId={`banner-${b.id}`} dot={(st?.free ?? 0) > 0} onPick={() => pickBanner(b)} />;
        })}
        {locked.map(b => (
          <BannerThumb key={b.id} banner={b} faction={faction} now={now} status={statusOf(b)} testId={`banner-locked-${b.id}`}
            note={unlockLabel(b.feature!, defaultContent())} onPick={() => pickBanner(b)} />
        ))}
        {soon.map(b => (
          <BannerThumb key={b.id} banner={b} faction={faction} now={now} status={statusOf(b)} testId={`banner-soon-${b.id}`}
            note={`Mở sau ${openDate(b.start!, false)}`} onPick={() => pickBanner(b)} />
        ))}
      </div>
      </div>

      {ratesOpen && (
        <SummonSheet title="Tỉ lệ và bảo đảm" testId="rates-sheet" onClose={() => setRatesOpen(false)}>
          <div className="flex gap-2">
            {tiers.map(r => (
              <div key={r} className="summon-rate">
                <div className={`font-display text-[13px] leading-none rar-${r}`}>{r}</div>
                <div className={`font-display num ${tiers.length > 3 ? 'text-[24px]' : 'text-[28px]'} leading-tight rar-${r}`}>{pct(shown.rates[r] ?? 0)}</div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-center text-[13px] font-bold italic leading-snug">{banner.joke}</p>
          {ruleOn && (
            <div className="paper-well mt-2 px-2 py-1.5 text-center text-[12px] font-bold" data-testid="featured-rule">
              {status.featuredSure
                ? <>SSR kế tiếp chắc chắn là <b className="rar-SSR whitespace-nowrap">{ssrFeatName}</b>.</>
                : <>Mỗi SSR {pct(shown.featuredShare ?? 0)} là <b className="rar-SSR whitespace-nowrap">{ssrFeatName}</b>, trượt một lần thì SSR kế chắc chắn là <b className="rar-SSR whitespace-nowrap">{ssrFeatName}</b>. Tối đa {ruleLeft} lượt nữa.</>}
            </div>
          )}
          {rings.length > 0 ? (
            <div className="smn-pity-list">
              {rings.map(r => (
                <div key={r.tier} className="smn-pity-row">
                  <span>Còn <b className={`num rar-${r.tier}`}>{r.left}</b> lượt chắc chắn ra <b className={`rar-${r.tier}`}>{r.tier}</b></span>
                </div>
              ))}
            </div>
          ) : (
            <div className="paper-well mt-2 px-2 py-1.5 text-center text-[12px] font-bold text-muted">Banner này không có bảo đảm. Chỉ có niềm tin.</div>
          )}
          <div className="smn-pity-row mt-1">
            <span className="text-muted">Tỷ lệ SSR lượt kế</span>
            <span className="num rar-SSR text-[15px]" data-testid="next-ssr">{pct(status.firstSsr ? 1 : status.nextSsrRate)}</span>
          </div>
          {status.nextUrRate > 0 && (
            <div className="smn-pity-row">
              <span className="text-muted">Tỷ lệ UR lượt kế</span>
              <span className="num rar-UR text-[15px]" data-testid="next-ur">{pct(status.nextUrRate)}</span>
            </div>
          )}
          {status.urPityMax !== null && status.urPity > 0 && (
            <div className="text-[11px] text-muted" data-testid="ur-pity-note">Đã quay {status.urPity} lượt chưa ra UR. Số lượt đã quay giữ qua tuần, đổi tướng cũng không mất.</div>
          )}
          {status.pityMax !== null && status.pity > 0 && (
            <div className="text-[11px] text-muted">Đã quay {status.pity} lượt chưa ra SSR. Số lượt đã quay vẫn giữ khi đổi sang banner cùng loại.</div>
          )}
          {status.weekly && <div className="mt-2"><WeeklyNext weeks={status.weekly.next} now={now} /></div>}
          <JadeButton className="mt-3 w-full" data-testid="pool-open-rates" onClick={() => { setRatesOpen(false); setPoolOpen(true); }}>
            Tướng có thể ra
          </JadeButton>
          <StoneButton className="mt-2 w-full" data-testid="history-open" onClick={() => { setRatesOpen(false); setHistoryOpen(true); }}>
            Lịch sử chiêu mộ ({state.gacha.history.length})
          </StoneButton>
        </SummonSheet>
      )}
      {wishSheet && (
        <SummonSheet title="Ước Nguyện" testId="wish-sheet" onClose={() => setWishSheet(false)}>
          <div className="flex items-center gap-3">
            <div className="text-center">
              <div className="font-display num text-[30px] leading-none text-son">{wish}</div>
              <div className="text-[10px] font-bold text-muted">điểm</div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex justify-between text-[11px] font-bold">
                <span className="text-muted">Tới điểm kế</span>
                <span className="num">{state.gacha.wishPulls}/{gacha.wish.every} lượt</span>
              </div>
              <Bar value={state.gacha.wishPulls / gacha.wish.every} kind="rage" className="mt-1 h-2.5" />
              <div className="mt-1 text-[11px] leading-snug text-muted">
                {banner.wish ? 'Banner này tích điểm.' : 'Banner này không tích điểm.'} Đủ {wishCost} điểm đổi một SSR tự chọn.
              </div>
            </div>
          </div>
          <JadeButton className="mt-3 w-full" disabled={wish < wishCost} data-testid="wish-open" onClick={() => { setWishSheet(false); setWishOpen(true); }}>
            Đổi {wishCost} điểm lấy SSR
          </JadeButton>
        </SummonSheet>
      )}
      {peek && <HeroPeek heroId={peek} note={peekNote(peek)} onClose={() => setPeek(null)}
        onSkill={slot => { setPeekSkill({ heroId: peek, slot }); }} />}
      {peekSkill && (
        <SkillDetail heroId={peekSkill.heroId} slot={peekSkill.slot} sheet onClose={() => setPeekSkill(null)}
          st={{ star: state.heroes[peekSkill.heroId]?.star ?? 1, awakened: !!state.heroes[peekSkill.heroId]?.awakened }} />
      )}
      {poolOpen && <PoolSheet banner={shown} faction={faction} now={now} state={state} onClose={() => setPoolOpen(false)} />}
      {historyOpen && <GachaHistory records={state.gacha.history} onClose={() => setHistoryOpen(false)} />}
      {wishOpen && <WishPicker state={state} now={now} onClose={() => setWishOpen(false)} onPick={claimWish} />}

      {rookieOpen && rookie?.open && (
        <RookieSheet view={rookie} state={live} toast={toast} onClose={() => setRookieOpen(false)} onLocked={rookieLocked} />
      )}
      {reveal && (
        <SummonReveal key={reveal.id} cards={reveal.cards} onClose={() => closeReveal(false)}
          onAgain={reveal.count ? () => closeReveal(true) : undefined} againLabel={reveal.count === 10 ? 'Quay thêm 10' : 'Quay thêm 1'} />
      )}
      {askBuy && banner && (
        <Modal onClose={() => setAskBuy(null)} testId="summon-ask-buy">
          <Dialog title={`Thiếu ${itemDef(banner.cost.ticket).name}`}
            actions={<>
              <StoneButton className="flex-1" sfx="back" onClick={() => setAskBuy(null)} data-testid="summon-ask-cancel">Thôi</StoneButton>
              {askBuy.gem !== null && (
                <GoldButton className="flex-1" data-testid="summon-ask-gem" aria-label={`Quay bằng ${fmt(askBuy.gem)} kim cương`}
                  onClick={() => { const n = askBuy.count; setAskBuy(null); void pull(n, true); }}>
                  <TagIcon src={assetUrl(itemIcon(GEM) ?? '')} />{fmt(askBuy.gem)}
                </GoldButton>
              )}
              {askBuy.shop && (
                <JadeButton className="flex-1" data-testid="summon-ask-shop"
                  onClick={() => { const id = askBuy.shop!; setAskBuy(null); useGame.getState().openShop(id); }}>Mua ở tiệm</JadeButton>
              )}
            </>}>
            Quay {askBuy.count} cần {askBuy.count} {itemDef(banner.cost.ticket).name}, sếp đang có {fmt(state.items[banner.cost.ticket] ?? 0)}.
            {askBuy.shop ? ' Ghé tiệm mua thêm nhé?' : ''}
          </Dialog>
        </Modal>
      )}
      <Toast ref={toast} className="top-28" />
    </div>
  );
}

function PullButton({ count, price, ticket, tickets, free, busy, waiting, ready = false, onPull }: {
  count: 1 | 10; price: Price; ticket: ItemId; tickets: number; free: number; busy: boolean; waiting: boolean;
  /** Đủ trả lượt (Quay 10 có vệt sáng quét 6 giây một lần). */
  ready?: boolean; onPull: (count: 1 | 10) => void;
}) {
  const ten = count === 10;
  // Hai nút cùng một kiểu: chữ việc, sau là nhãn icon phù và số phù đang có. Đang chờ server
  // hoặc lượt miễn phí thì nhãn ghi chữ ngắn. Thiếu phù thì vẫn bấm được, màn hỏi mua ở cửa hàng.
  const tag = waiting ? 'Đang quay'
    : price.pay === 'free' ? `Miễn phí${free > 1 ? ` ${free}` : ''}`
    : <><TagIcon src={assetUrl(itemIcon(ticket) ?? '')} /><span className={tickets >= count ? '' : 'summon-lack'}>{fmt(tickets)}</span></>;
  // Mốc cho hướng dẫn tân thủ tìm lượt miễn phí (tutorialGuides: pull-1:has(free-dot)); chấm son là RedDot của nút.
  const mark = price.pay === 'free' && <span data-testid="free-dot" hidden />;
  const common = { sfx: 'none' as const, disabled: busy, dot: price.pay === 'free', onClick: () => onPull(count), 'data-testid': `pull-${count}`, 'data-wait': waiting || undefined };
  // Quay 10 là Ấn Chiến (chiêu mộ, mỗi màn một, không icon kiếm); Quay 1 là Ngọc Bài bản trơn, nhãn dựng bằng lớp gb-tag.
  return ten
    ? <SealButton {...common} className={`summon-pull ${ready && !busy ? 'is-shine' : ''}`} tag={tag}>{mark}Quay 10</SealButton>
    : <JadeButton {...common} className={`summon-pull gb-plain ${price.pay === 'free' && !busy ? 'is-fire' : ''}`}>{mark}Quay 1<span className="gb-tag">{tag}</span></JadeButton>;
}

/** Danh sách SSR đổi bằng Ước Nguyện: chọn một rồi bấm Đổi. */
function WishPicker({ state, now, onClose, onPick }: { state: PlayerState; now: number; onClose: () => void; onPick: (heroId: string) => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const cost = gacha.wish.cost;
  return (
    <Modal onClose={onClose} testId="wish-picker">
      <Panel tone="son" title="Ước Nguyện" className="px-3 pb-3">
        <p className="mb-2 text-center text-[12px] text-cream">
          Đổi <b className="text-son">{cost} điểm</b> lấy một SSR. Đã có thì nhận mảnh. Ước gì được nấy, trừ Na Tra.
        </p>
        <div className="no-scrollbar grid max-h-[46vh] grid-cols-4 gap-1.5 overflow-y-auto p-0.5">
          {WISH_HEROES.filter(id => released('hero', id, now)).map(id => {
            const on = id === pick;
            const owned = !!state.heroes[id];
            return (
              <button key={id} data-sfx="none" data-testid={`wish-${id}`} onClick={() => { uiSfx(); setPick(id); }}
                className={`rounded-xl border-[3px] p-1 text-center transition ${on ? 'border-gold -translate-y-0.5 bg-gold/15' : 'border-outline bg-ink/60'}`}>
                <Portrait heroId={id} className="w-full rounded-lg border-2" />
                <FitText className="mt-0.5 block text-[10px] font-extrabold leading-tight">{content.heroes[id]?.name}</FitText>
                <span className={`block text-[9px] font-bold leading-tight ${owned ? 'text-muted' : 'text-win'}`}>{owned ? 'Đã có' : 'Chưa có'}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-2 text-center text-[13px] font-extrabold" data-testid="wish-pick">
          {pick ? <>Chọn <span className="rar-SSR">{content.heroes[pick]?.name}</span>{state.heroes[pick] ? ', đã có nên nhận mảnh' : ''}</> : 'Chạm một tướng để chọn'}
        </div>
        <div className="mt-2 flex gap-2">
          <Button tone="dark" className="flex-1" sfx="back" onClick={onClose}>Thôi</Button>
          <Button tone="gold" className="flex-1" disabled={!pick || state.gacha.wish < cost} data-testid="wish-claim" onClick={() => pick && onPick(pick)}>
            Đổi {cost} điểm
          </Button>
        </div>
      </Panel>
    </Modal>
  );
}

const BG_SUMMON = '/ui/cards/bg_summon.webp';

/**
 * Art riêng của Chiêu Mộ: tranh banner public/ui/summon/banner_<id>.webp 780x1000
 * và mảnh chọn thumb_<id>.webp 216x168, id thienthu, thuong, phe_<phe>; banner tướng (giới hạn, Banner Tuần) dùng tranh tướng
 * mảnh chung thumb_hero.webp có vòng tròn trống để đè mặt tướng thật. Chưa có file thì dùng ảnh tạm
 * (bg_summon, tranh tướng tiêu biểu, ảnh thẻ tướng, huy hiệu phe). Không có danh sách file nên dò bằng tải thử ảnh (useArtOk);
 * file chưa có sinh một yêu cầu 404 mỗi phiên cho mỗi đường dẫn, kết quả nhớ trong artOk.
 */
const summonArtId = (b: BannerDef, faction: string): string | null =>
  b.kind === 'standard' ? 'thienthu' : b.kind === 'common' ? 'thuong' : b.kind === 'faction' ? `phe_${faction}` : null;
const artOk = new Map<string, boolean>();
const artWait = new Map<string, Promise<void>>();
/** Tải thử một ảnh art (một lần mỗi đường dẫn), ghi kết quả vào artOk. */
function probeArt(url: string): Promise<void> {
  let wait = artWait.get(url);
  if (!wait) {
    wait = new Promise<void>(done => {
      const im = new Image();
      im.onload = () => { artOk.set(url, im.naturalWidth > 0); done(); };
      im.onerror = () => { artOk.set(url, false); done(); };
      im.src = url;
    });
    artWait.set(url, wait);
  }
  return wait;
}
/** Tải sẵn tranh banner và mảnh chọn của mọi banner (Phe đủ năm phe) để vuốt sang không thấy khung trống. */
function preloadSummonArt(banners: readonly BannerDef[]) {
  const ids = new Set<string>();
  for (const b of banners) {
    if (b.kind === 'faction') for (const f of FACTIONS) ids.add(`phe_${f.id}`);
    else { const id = summonArtId(b, ''); if (id) ids.add(id); }
  }
  for (const id of ids) { void probeArt(assetUrl(`/ui/summon/banner_${id}.webp`)); void probeArt(assetUrl(`/ui/summon/thumb_${id}.webp`)); }
  void probeArt(assetUrl('/ui/summon/thumb_hero.webp'));
}
/** true có ảnh, false không có, undefined đang dò. url null là không cần ảnh (false). */
function useArtOk(url: string | null): boolean | undefined {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!url || artOk.has(url)) return;
    let live = true;
    void probeArt(url).then(() => { if (live) bump(n => n + 1); });
    return () => { live = false; };
  }, [url]);
  return url ? artOk.get(url) : false;
}

/** Tướng tiêu biểu có tranh ngầu cho banner không có tướng nổi bật (Phe theo phe đang chọn, Thường lấy SR). */
function repHero(b: BannerDef, faction: string, now: number, splashIds: Set<string> | null): string | undefined {
  if (!splashIds || b.kind === 'standard') return undefined;
  return showcase(b, faction, now).find(id => splashIds.has(id));
}

/**
 * Tranh của sân khấu banner: tướng nổi bật (banner giới hạn, Banner Tuần) là tranh ngầu thở (LivingArt qua HeroSplash);
 * Thiên Thư, Thường, Phe là tranh banner riêng thở nhẹ; chưa có tranh riêng thì Thiên Thư dùng tranh nền chiêu mộ, Phe và
 * Thường dùng tranh tướng tiêu biểu.
 */
function StageArt({ banner, featured, faction, now, splashIds }: {
  banner: BannerDef; featured: string | undefined; faction: string; now: number; splashIds: Set<string> | null;
}) {
  const id = featured ? null : summonArtId(banner, faction);
  const url = id ? assetUrl(`/ui/summon/banner_${id}.webp`) : null;
  const own = useArtOk(url);
  if (featured) return <HeroSplash key={featured} heroId={featured} living={0.8} className="smn-art" />;
  if (own === undefined) return null;
  if (own && url) return <LivingArt key={url} className="smn-art" src={url} position="50% 20%" intensity={0.6} testId="summon-art-own" />;
  const hero = repHero(banner, faction, now, splashIds);
  if (hero) return <HeroSplash key={hero} heroId={hero} living={0.8} className="smn-art" />;
  if (banner.kind !== 'standard' && !splashIds) return null;
  return <LivingArt key="bg" className="smn-art smn-art-bg" src={assetUrl(BG_SUMMON)} position="50% 52%" intensity={0.5} />;
}

/**
 * Mảnh tranh 72x56 của một banner ở dải chọn: mảnh riêng thumb_<id> (banner tướng: thumb_hero và mặt tướng nổi bật đè vào
 * vòng tròn giữa); chưa có mảnh riêng thì ảnh thẻ tướng nổi bật, cuốn Thiên Thư, huy hiệu phe, tướng SR cho Thường.
 */
function BannerThumb({ banner: b, status, on = false, faction, now, note, dot = false, testId, onPick }: {
  banner: BannerDef; status: GachaStatus | null; on?: boolean; faction: string; now: number; note?: string; dot?: boolean;
  testId: string; onPick: () => void;
}) {
  const [broken, setBroken] = useState(false);
  const heroBanner = b.kind === 'limited' || b.kind === 'weekly';
  const hero = heroBanner ? (status?.banner.featured ?? b.featured)
    : b.kind === 'common' ? showcase(b, faction, now)[0] : undefined;
  const heroOk = hero && released('hero', hero, now) && !broken ? hero : undefined;
  const ownUrl = assetUrl(`/ui/summon/thumb_${heroBanner ? 'hero' : summonArtId(b, faction)}.webp`);
  const own = useArtOk(ownUrl);
  const label = b.name.replace(/^Chiêu Mộ /, '');
  const fallback = b.kind === 'faction'
    ? <span className="smn-thumb-fac" style={{ '--fc': `var(--color-${faction})` } as CSSProperties}>
        <GameIcon id={`fac_${faction}` as GameIconId} size={34} label={content.factions[faction]?.name} />
      </span>
    : heroOk
      ? <img className="smn-thumb-img" src={assetUrl(`/ui/card-thumbs/${heroOk}.webp`)} alt="" draggable={false} onError={() => setBroken(true)} />
      : <img className="smn-thumb-img is-bg" src={assetUrl(BG_SUMMON)} alt="" draggable={false} />;
  return (
    <button data-sfx="none" role="tab" aria-selected={on} aria-label={note ? `${b.name}, ${note}` : b.name} data-testid={testId}
      className={`smn-thumb is-${b.kind} ${on ? 'is-on' : ''} ${note ? 'is-locked' : ''} ${own ? 'has-own' : ''}`} onClick={onPick}>
      {own === undefined ? null : own
        ? <>
            <img className="smn-thumb-img is-own" src={ownUrl} alt="" draggable={false} />
            {heroBanner && heroOk && (
              <span className="smn-thumb-face"><img src={assetUrl(`/ui/card-thumbs/${heroOk}.webp`)} alt="" draggable={false} onError={() => setBroken(true)} /></span>
            )}
          </>
        : fallback}
      {note && <span className="smn-thumb-note">{note}</span>}
      <FitText className="smn-thumb-name" min={8}>{label}</FitText>
      {on && <span className="smn-thumb-glow" aria-hidden />}
      {dot && <RedDot className="right-0.5 top-0.5" />}
    </button>
  );
}

/**
 * Tướng có thể ra ở banner, theo bậc (cùng luật bannerPools của core, hàm đó không export): tướng gacha đã ra mắt lúc now,
 * bỏ limitedOnly, banner Phe chỉ phe đang chọn. SSR nổi bật (Na Tra của banner giới hạn, SSR tăng tỷ lệ của Banner Tuần) đứng
 * đầu kể cả khi nằm trong limitedOnly; UR là UR nổi bật của tuần khi có, không thì cả nhóm UR. Bậc có tỷ lệ 0 thì bỏ.
 */
function poolOf(b: BannerDef, faction: string, now: number): { tier: 'UR' | 'SSR' | 'SR'; ids: string[]; featured?: string }[] {
  const limited = new Set(gacha.limitedOnly);
  const pools: Record<'UR' | 'SSR' | 'SR', string[]> = { UR: [], SSR: [], SR: [] };
  for (const id of heroOrder) {
    const def = content.heroes[id];
    if (!def || limited.has(id) || !released('hero', id, now)) continue;
    if (b.kind === 'faction' && def.faction !== faction) continue;
    if (def.rarity === 'UR' || def.rarity === 'SSR' || def.rarity === 'SR') pools[def.rarity].push(id);
  }
  const ok = (id: string | undefined, r: string) => !!id && content.heroes[id]?.rarity === r && released('hero', id, now);
  const fSsr = b.kind === 'limited' ? b.featured : b.kind === 'weekly' ? b.featuredSsr : undefined;
  const fUr = b.featured;
  const out: { tier: 'UR' | 'SSR' | 'SR'; ids: string[]; featured?: string }[] = [];
  if ((b.rates.UR ?? 0) > 0) {
    out.push(ok(fUr, 'UR') ? { tier: 'UR', ids: [fUr!], featured: fUr } : { tier: 'UR', ids: pools.UR });
  }
  if ((b.rates.SSR ?? 0) > 0) {
    out.push(ok(fSsr, 'SSR')
      ? { tier: 'SSR', ids: [fSsr!, ...pools.SSR.filter(id => id !== fSsr)], featured: fSsr }
      : { tier: 'SSR', ids: pools.SSR });
  }
  if ((b.rates.SR ?? 0) > 0) out.push({ tier: 'SR', ids: pools.SR });
  return out.filter(x => x.ids.length > 0);
}

/** Sheet "Tướng có thể ra": mỗi bậc một lưới chân dung, tướng nổi bật đứng đầu có nhãn, tướng chưa có ghi rõ. */
function PoolSheet({ banner: b, faction, now, state, onClose }: {
  banner: BannerDef; faction: string; now: number; state: PlayerState; onClose: () => void;
}) {
  const groups = poolOf(b, faction, now);
  return (
    <SummonSheet title="Tướng có thể ra" testId="pool-sheet" onClose={onClose}>
      <p className="text-[12px] font-bold leading-snug text-muted">
        {b.kind === 'faction' ? <>Chỉ ra tướng phe <b style={{ color: `var(--color-${faction})` }}>{content.factions[faction]?.name}</b>. Đổi phe ở cột bên phải tranh.</>
          : b.kind === 'common' ? 'Phù Thường ra SSR rất hiếm, chủ yếu là SR và R.'
            : 'Tướng R không liệt kê vì ai cũng có một rổ.'}
      </p>
      {groups.map(g => (
        <section key={g.tier} className="mt-2" data-testid={`pool-${g.tier}`}>
          <div className="smn-pool-head">
            <b className={`font-display text-[15px] rar-${g.tier}`}>{g.tier}</b>
            <span className="num text-[12px] font-bold text-muted">{g.ids.length} tướng, tỷ lệ {pct(b.rates[g.tier] ?? 0)}</span>
          </div>
          <div className="smn-pool-grid">
            {g.ids.map(id => {
              const own = !!state.heroes[id];
              const star = id === g.featured;
              return (
                <div key={id} className={`smn-pool-hero ${star ? 'is-featured' : ''}`} data-testid={`pool-hero-${id}`}>
                  <Portrait heroId={id} className="w-full rounded-lg border-2" />
                  {star && <span className="smn-pool-tag">Nổi bật</span>}
                  <FitText className="mt-0.5 block text-center text-[11px] font-extrabold leading-tight" min={9}>{content.heroes[id]?.name}</FitText>
                  <span className={`block text-center text-[9px] font-bold leading-tight ${own ? 'text-muted' : 'text-win'}`}>{own ? 'Đã có' : 'Chưa có'}</span>
                </div>
              );
            })}
          </div>
          {star(g, b) && <p className="mt-1 text-[11px] text-muted">{star(g, b)}</p>}
        </section>
      ))}
    </SummonSheet>
  );
}

/** Dòng giải thích tướng nổi bật dưới lưới bậc. */
function star(g: { tier: string; featured?: string }, b: BannerDef): string | null {
  if (!g.featured) return null;
  const name = content.heroes[g.featured]?.name ?? g.featured;
  if (g.tier === 'UR') return `Ra UR là chắc chắn ${name}.`;
  return `${name} chiếm ${pct(b.featuredShare ?? 0)} số SSR ra, phần còn lại chia đều cho các SSR khác.`;
}

/**
 * Xem nhanh tướng nổi bật (học "Xem trước" của game tham khảo): ảnh thẻ, bậc, tên, phe, vai, câu tiểu sử đầu,
 * dòng tỷ lệ nổi bật, ba chiêu (chạm mở SkillDetail dạng tờ giấy).
 */
function HeroPeek({ heroId, note, onClose, onSkill }: { heroId: string; note?: string; onClose: () => void; onSkill: (slot: SkillSlot) => void }) {
  const def = content.heroes[heroId];
  if (!def) return null;
  const bio = heroTextOf(heroId).bio[0] || def.quote;
  const f = content.factions[def.faction];
  const slots: { slot: SkillSlot; kind: string; name: string; line: string }[] = [
    { slot: 'basic', kind: 'Đánh thường', name: def.basic.name, line: def.basic.sub ?? effectsText(def.basic.effects)[0] ?? '' },
    ...(def.ultimate ? [{ slot: 'ultimate' as SkillSlot, kind: 'Tuyệt kỹ', name: def.ultimate.name, line: def.ultimate.sub ?? effectsText(def.ultimate.effects)[0] ?? '' }] : []),
    { slot: 'passive', kind: 'Bị động', name: def.passive.name, line: def.passive.desc }
  ];
  return (
    <SummonSheet title="Xem nhanh tướng" testId="hero-peek" onClose={onClose}>
      <div className="smn-peek-top">
        <div className={`smn-peek-art is-${def.rarity}`}>
          <img src={assetUrl(`/ui/card-thumbs/${heroId}.webp`)} alt="" draggable={false} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <b className={`font-display text-[15px] rar-${def.rarity}`}>{def.rarity}</b>
            <FitText as="h3" min={16} className="title-brush-ink text-[24px] leading-none">{def.name}</FitText>
          </div>
          <div className="mt-1 text-[12px] font-bold">
            <span style={{ color: `var(--color-${def.faction})` }}>{f?.name ?? def.faction}</span>
            <span className="text-muted">, {ROLE_NAMES[def.role] ?? def.role}</span>
          </div>
          {bio && <p className="mt-1 text-[12px] leading-snug">{bio}</p>}
          {note && <p className="mt-1 text-[11px] font-bold leading-snug text-muted" data-testid="hero-peek-note">{note}</p>}
        </div>
      </div>
      <div className="smn-peek-skills">
        {slots.map(s => (
          <button key={s.slot} type="button" data-sfx="none" className="smn-peek-skill" data-testid={`peek-skill-${s.slot}`}
            onClick={() => { uiSfx(); onSkill(s.slot); }}>
            <SkillIcon heroId={heroId} slot={s.slot} size={42} />
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-[11px] font-bold text-muted">{s.kind}</span>
              <b className="block text-[14px] leading-tight">{s.name}</b>
              {s.line && <span className="block text-[11px] leading-snug">{s.line}</span>}
            </span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-muted">Chạm chiêu để xem đủ hiệu ứng. Chạm con rối trên tranh để xem ra đòn.</p>
    </SummonSheet>
  );
}

/** Vòng tiến độ bảo đảm 40px: nét 4px màu bậc chạy theo số lượt đã tích, số lượt còn ở tâm, chữ bậc dưới vòng. */
function PityRing({ tier, left, max, testId }: { tier: 'UR' | 'SSR' | 'SR'; left: number; max: number; testId: string }) {
  const r = 17, c = 2 * Math.PI * r;
  const done = max > 0 ? Math.min(1, Math.max(0, (max - left) / max)) : 0;
  const gid = `smn-ring-ur-${testId}`;
  return (
    <div className={`smn-ring ${(tier === 'SR' ? left <= 1 : left < 10) ? 'is-near' : ''}`} data-testid={testId} role="img" aria-label={`Còn ${left} lượt chắc chắn ra ${tier}`}>
      <svg viewBox="0 0 40 40" width={40} height={40} aria-hidden>
        {tier === 'UR' && (
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
              {RARITY_RAINBOW.map((col, i) => <stop key={col} offset={i / (RARITY_RAINBOW.length - 1)} stopColor={col} />)}
            </linearGradient>
          </defs>
        )}
        <circle cx={20} cy={20} r={r} className="smn-ring-track" />
        <circle cx={20} cy={20} r={r} className="smn-ring-fill" stroke={tier === 'UR' ? `url(#${gid})` : RARITY_COLOR[tier]}
          strokeDasharray={c} strokeDashoffset={c * (1 - done)} transform="rotate(-90 20 20)" />
      </svg>
      <b className={`smn-ring-num num rar-${tier}`}>{left}</b>
      <span className={`smn-ring-tier rar-${tier}`}>{tier}</span>
    </div>
  );
}

/** Sheet giấy trượt từ đáy lên, chạm nền hoặc nút Đóng thì đóng. */
/**
 * Sheet giấy ở đáy: mở bằng InkSweep tone giấy 0,2 giây (mép mực quét từ trái), chạm nền hay nút Đóng thì giấy rút
 * về trái rồi mới gọi onClose (useInkClose). InkSweep ở đây chỉ dùng mặt nạ quét, mặt giấy vẫn là lớp paper của sheet.
 */
function SummonSheet({ title, testId, onClose, children }: { title: string; testId: string; onClose: () => void; children: ReactNode }) {
  const [closing, close] = useInkClose();
  return (
    <div className={`smn-veil ${closing ? 'is-closing' : ''}`} onClick={close} data-testid={testId}>
      <InkSweep open={!closing} tone="paper" onClosed={onClose} className="smn-ink">
        <div className="smn-sheet paper" onClick={e => e.stopPropagation()} role="dialog" aria-label={title}>
          <div className="smn-sheet-grip" />
          <div className="smn-sheet-head">
            <h2 className="title-brush-ink text-[22px]">{title}</h2>
            <CloseButton onClick={close} data-testid={`${testId}-close`} />
          </div>
          <div className="smn-sheet-body no-scrollbar">{children}</div>
        </div>
      </InkSweep>
    </div>
  );
}

function lackText(b: BannerDef, count: 1 | 10) {
  const ticket = itemDef(b.cost.ticket).name;
  const gem = count === 1 ? b.cost.gem : b.cost.gem10;
  return gem === null
    ? `Hết ${ticket} rồi. Nhiệm vụ và điểm danh có phát thêm.`
    : `Thiếu ${ticket} lẫn kim cương. Nhiệm vụ ngày có kim cương.`;
}

function summary(cards: GachaPull[]) {
  const n = (r: GachaPull['rarity']) => cards.filter(c => c.rarity === r).length;
  const fresh = cards.filter(c => c.isNew).length;
  const parts = [n('SSR') && `${n('SSR')} SSR`, n('SR') && `${n('SR')} SR`, n('R') && `${n('R')} R`].filter(Boolean).join(', ');
  return `Ra ${parts}${fresh ? `, ${fresh} tướng mới` : ''}.${n('SSR') ? ' Thiên Thư hôm nay vui.' : ''}`;
}
