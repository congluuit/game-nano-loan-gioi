// Màn Tướng chi tiết: chân dung lớn, sao, cấp trên trần, lực chiến; tab Chỉ số, Chiêu, Duyên;
// khu nút đáy: Lên cấp, Lên max (giữ để lên liên tục), Đột phá, Lên sao, Thức tỉnh, Đặt lại; tướng chưa có thì chỉ có Mở.
// Mở bằng store.openHero(heroId); về bằng go('heroes').
// Mọi chi phí và cờ bấm được lấy từ heroStatus của @nxt/core; màn này không tự tính giá.
// Tab Bảo Vật (ArtifactPanel), tab Siêu Việt cho SSR (TranscendPanel), chiêu thứ 4 ở tab Chiêu (TranscendSkill);
// tướng ở ô Cộng Hưởng hiện cấp theo Năm Trụ và khóa lên cấp, đặt lại; tướng đang đi công tác có nhãn và dòng giờ về.
// Hero-upgrade.css: dock đáy là bàn nâng cấp. Hàng đầu số cấp bút lông, đường cấp có vạch đột phá, nút tròn
// có nhãn (Lên sao vòng mảnh, Thức tỉnh, Đặt lại); hàng dưới một nút chính (Lên cấp, Đột phá, hoặc Lên sao khi đụng trần) với giá
// ngay dưới và Đi lấy gọn, Lên max cạnh đó (giữ thì bảng chỉ số xem trước mức sau Lên max). Lên thành công: số nảy, "+N" bay, vòng loang.
// Giữ nút Lên cấp quá 0,4 giây thì lên đều khoảng 6 cấp mỗi giây tới khi thả hoặc hết tiền
// (mỗi cấp một lệnh level_up như bấm), dòng nhắc "Giữ để lên nhanh" trên nút; mỗi cấp bùng mực ngà ở chân con rối.
// Lực chiến trên thẻ là PowerNumber (bánh xe chữ số); dải lực chiến và hạt bay là PowerLayer gắn ở App (store phát powerChange).
// Ghép: Đột phá cũng chiếu màn lễ (bấm nút; giữ Lên cấp tới mốc thì không); thẻ tướng có vài chiếc lá (mùa đông thì tuyết)
// bay rất thưa (mountAmbient), tranh thở mạnh hơn (living 1).
// Chế độ Tranh của thẻ là tướng đứng idle (HeroSplash idle: art idle riêng trước phông Sơn Thủy chung),
// tướng chưa có art idle thì tranh phẳng như cũ.
// Level-hud.css: khu cấp một khối hai hàng. Trên: cụm cấp (số kim nhũ, đường cấp có dấu mốc
// thoi, dòng mốc kế) và ô hành động icon art (ActTile). Dưới: nút chính có giá trong nút, nhãn giữ dính mép trên, Lên max hoặc
// Đi lấy cùng chiều cao. Khối là neo của dải lực chiến (data-power-anchor) để dải không che tên tướng.
// Tướng có skin trong dữ liệu thì tranh có nút "Trang phục" (StoneButton icon móc treo áo)
// mở Phòng Thay Đồ (components/skin/Wardrobe.tsx, lớp phủ kín màn); tranh, rối "Trong trận" và danh hiệu dưới tên theo skin đang
// mặc. Màn khác hẹn mở sẵn bằng openWardrobe(heroId, skinId) (components/skin/open.ts). Thức tỉnh tướng có skin thức tỉnh thì sau
// màn lễ chiếu màn mở skin mới (SkinUnlock). data-testid: hd-wardrobe.
// Bỏ panel tranh, panel trang bị và tab giữa màn. Khung là ScreenShell
// (TopHud gọn chỉ kinh nghiệm và vàng; hàng đáy Về tròn về màn Tướng, tab con Chi tiết, Trang bị, Thức tỉnh, Trang phục).
// Tranh (HeroSplash idle hay tranh skin, con rối khi chọn Trong trận) làm nền cả thân màn, tối dần từ 40% xuống. Nửa trên: tên
// thư pháp dọc ở mép phải (VName co cỡ rồi mới xuống hai cột), chữ bậc (UR bảy sắc), icon phe và vai; cột nút tròn nhỏ bên
// trái (Trận hay Tranh, Áo, Khoe); mũi tên hai bên đổi tướng theo navList. Nửa dưới cuộn riêng, viết thẳng lên nền: lực chiến
// trên vệt cọ, danh hiệu, nhãn mảnh, StatTable layout ink hai cột, icon chiêu tròn 48px (chạm mở tờ giấy SkillDetail sheet),
// trang bị tròn 52px có số cường hóa (chạm mở Kho chọn món), Bảo Vật ô thứ năm. Hàng hành động của ScreenShell (action) đứng
// trên hàng Về và tab: cụm cấp thư pháp vàng 36px, đường cấp, dòng mốc, nút Lên cấp ngọc (giữ để lên nhanh), Max hoặc Đi lấy;
// Đột phá và Lên sao khi đụng trần cùng chỗ; tab Trang phục thì là nút của skin đang chọn (Mặc, Cởi, Đi mua...).
// Tab Trang bị: EquipSlotRow bare, Truyền Công, Bảo Vật, Bản Mệnh. Tab Thức tỉnh: sao, ô Lên sao, Thức tỉnh, Đặt lại, các mốc
// theo sao, Thăng UR, Siêu Việt. Tướng chưa có: cùng bố cục, nửa dưới ghi mảnh có trên cần, cách nhận, Đi lấy; nút chính là Mở.
// CSS ở screens/hero-detail.css (tiền tố hdx-).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { defaultContent, effectiveLevel, freeResetsLeft, heroStatus, inResonance, intimacyView, levelCap, retireEligible, skinOf, skinsView, transcendStatus, unreleasedHeroes } from '@nxt/core';
import type { ApplyResult, Command, HeroStatus, PlayerState } from '@nxt/core';
import { activeBonds, isMelee, powerOf, powerStats, unitStats } from '@nxt/sim';
import type { Bonus, SkillDef, Stats, UnitInput } from '@nxt/sim';
import { artifactOf, ascendOf, content, EQUIP_SLOTS, heroOrder, heroTextOf, positionHint, powerText, ROLE_NAMES, skinsOfHero, skinTextOf, STAT_NAMES } from '@nxt/data';
import type { EquipSlot, ItemId } from '@nxt/data';
import { gameNow, lineupInput, selState, soloInput, useGame } from '../store';
import { Button, CloseButton, fmt, JadeButton, KnobButton, Modal, Panel, Portrait, short, StoneButton, Toast, uiSfx } from '../components/ui';
import { FitText } from '../components/FitText';
import type { ToastHandle } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import type { ShellTab } from '../components/ScreenShell';
import { RoleBadge } from '../components/RoleBadge';
import { HeroSplash } from '../components/HeroSplash';
import { GameIcon } from '../components/GameIcon';
import type { GameIconId } from '../components/GameIcon';
import { heroTier, RARITY_COLOR, rarityVar } from '../rarity';
import { glowRaised, heroGlowLook, HeroIdle } from '../components/HeroIdle';
import { PaperSheet, SkillDetail } from '../components/SkillDetail';
import { ItemIcon } from '../components/ItemIcon';
import { SkillIcon } from '../components/SkillIcon';
import type { SkillSlot } from '../components/SkillIcon';
import { StarRow } from '../components/StarRow';
import { IntimacyPanel } from '../components/intimacy/IntimacyPanel';
import { StatTable } from '../components/StatTable';
import { EquipSlotRow } from '../components/EquipSlotRow';
import { EquipCard, slotName } from '../components/EquipCard';
import { nextBark } from '../../story/barks';
import { tutorialEvent } from '../../story/tutorialEvents';
import { CostTag, goGet, hasSource, haveOf, isItem, itemName, maxPlan, missingOf, MissingLine, sourceNames } from '../components/HeroCost';
import type { Missing } from '../components/HeroCost';
import { PowerNumber, usePowerStill } from '../components/PowerNumber';
import { PowerFire } from '../components/PowerFire';
import { mutePowerToast } from '../components/PowerToast';
import { currentScene, mountAmbient } from '../../ambient';
import { HeroCeremony } from '../components/HeroCeremony';
import type { HeroCeremonyProps } from '../components/HeroCeremony';
import '../components/hero-upgrade.css';
import '../components/level-hud.css';
import './hero-detail.css';
import { ArtifactIcon, ArtifactPanel } from '../components/ArtifactPanel';
import { TranscendPanel } from '../components/TranscendPanel';
import { isFateHero, TranscendIcon, TranscendSkillDetail, transcendSkillOf } from '../components/TranscendSkill';
import { assetUrl } from '../../assets/url';
import { ComboList } from '../components/ComboList';
import { ShareToChat } from '../components/chat/share';
import { AscendPanel, ascendView } from '../components/AscendPanel';
import { BanMenhPanel, hasBanMenh } from '../components/weapon/BanMenhPanel';
import { useWeaponRiteOpen } from '../components/weapon/WeaponPanel';
import { glowText } from '../components/weapon/text';
import { TransferSheet } from '../components/TransferSheet';
import { Wardrobe } from '../components/skin/Wardrobe';
import { SkinUnlock } from '../components/skin/SkinUnlock';
import { SkinTab, useSkinAction } from '../components/skin/SkinTab';
import { takeWardrobe } from '../components/skin/open';
import { useMockSkin } from '../components/skin/mock';
import { sk } from '../components/skin/text';
import { RetireHeroBox } from '../components/retire/RetirePanel';

type Dialog = 'star' | 'awaken' | 'reset' | null;
/** Thẻ tướng hiện tranh ngầu hay hình trong trận (con rối idle). Nhớ lựa chọn trên máy người xem. */
type CardView = 'art' | 'idle';
const VIEW_KEY = 'nxt-hero-card-view';
function loadView(): CardView { try { return localStorage.getItem(VIEW_KEY) === 'idle' ? 'idle' : 'art'; } catch { return 'art'; } }
function saveView(v: CardView) { try { localStorage.setItem(VIEW_KEY, v); } catch { /* chế độ riêng tư: không nhớ */ } }

/** Giữ nút Lên cấp quá ngưỡng này thì chuyển sang lên liên tục; nhả sớm hơn là bấm một cấp. */
const HOLD_DELAY = 400;
/** Nhịp lên khi giữ: khoảng 6 cấp mỗi giây. */
const HOLD_STEP = 170;

const bonusText = (b: Bonus) => `${STAT_NAMES[b.stat] ?? b.stat} +${Math.round(b.value * 100)}%`;
/** Màu chiêu trong dữ liệu là màu neon của VFX: trên giấy pha với nâu mực cho trầm mà vẫn giữ sắc riêng. */
const inkTint = (c?: string) => (c ? `color-mix(in srgb, ${c} 45%, var(--color-inkbrown))` : undefined);

/**
 * Chỉ số và lực chiến của tướng ở một cấp: tướng đang trên sân thì tính cùng đội (trận pháp, duyên), không thì đứng một mình.
 * forPower: chỉ số để tính lực chiến (powerStats, cộng quy đổi nội tại bộ 4 món), không dùng cho bảng chỉ số.
 */
function statsAt(state: PlayerState, heroId: string, st: HeroStatus, level: number, forPower = false): Stats {
  const calc = forPower ? powerStats : unitStats;
  const team = lineupInput(state);
  const i = team.findIndex(u => u.heroId === heroId);
  if (i >= 0) {
    const self: UnitInput = { ...team[i]!, level };
    const t = team.slice();
    t[i] = self;
    return calc(self, t, content);
  }
  // Một mình: bonus Lục và trang bị (soloInput); tướng chưa có thì cấp level, sao khởi điểm.
  const self: UnitInput = { ...soloInput(state, heroId, level), star: st.star, awakened: st.awakened };
  return calc(self, [self], content);
}

// Mảnh nhỏ

/** Giờ phút còn lại tới endsAt (đồng hồ chậm, chỉ để đọc lúc mở màn). */
function leftText(ms: number) {
  if (ms <= 0) return 'đã về, chờ nhận';
  const m = Math.ceil(ms / 60000);
  return m >= 60 ? `còn ${Math.floor(m / 60)} giờ ${m % 60} phút` : `còn ${m} phút`;
}

/** Mốc mở theo sao. Đạt thì sáng, chưa đạt thì mờ kèm số sao cần. */
function Milestone({ star, reached, title, desc, pending }: { star: number; reached: boolean; title: string; desc: string; pending?: string }) {
  return (
    <div className={`mt-1.5 flex gap-2 rounded-lg border-2 px-2 py-1 ${reached ? 'border-gold-deep/70 bg-gold/25' : 'border-inkmuted/40 bg-paper-3/20 opacity-75'}`}>
      <div className="flex shrink-0 flex-col items-center pt-0.5">
        <StarRow star={reached ? 1 : 0} max={1} size={16} />
        <span className="num text-[10px] font-extrabold text-inkmuted">{star}</span>
      </div>
      <div className="min-w-0">
        <div className={`text-[12px] font-extrabold ${reached ? 'text-gold-deep' : ''}`}>{title}{reached ? '' : ` (${pending ?? `cần ${star} sao`})`}</div>
        <div className="text-[11px] leading-snug text-inkmuted">{desc}</div>
      </div>
    </div>
  );
}

/** Icon art của ba ô hành động (sheet). */
const LH_ICON = { star: assetUrl('/ui/ux/levelhud/star.webp'), awaken: assetUrl('/ui/ux/levelhud/awaken.webp'), reset: assetUrl('/ui/buttons/dat_lai.webp'), lock: assetUrl('/ui/ux/levelhud/lock.webp') } as const;

/**
 * Ô hành động phụ ở khu cấp (Lên sao, Thức tỉnh, Đặt lại): icon art trên ô đá, nhãn dưới ô.
 * meter: viên tiến độ đè mép dưới ô (phần tô theo p); ready: viền kim nhũ và chấm đỏ; locked: icon xám kèm ổ khóa, bấm vẫn nhận
 * để nơi gọi nói vì sao khóa.
 */
function ActTile({ icon, label, meter, p = 0, ready, locked, tone, bare, testId, title, onClick }: {
  icon: keyof typeof LH_ICON; label: string; meter?: ReactNode; p?: number; ready?: boolean; locked?: boolean; tone?: 'son';
  /** Không lót ô đá: icon vẽ đứng một mình làm nút (Đặt lại). */
  bare?: boolean;
  testId: string; title?: string; onClick: () => void;
}) {
  return (
    <button type="button" className={`lh-act ${ready ? 'is-ready' : ''} ${locked ? 'is-locked' : ''} ${tone ? `is-${tone}` : ''} ${bare ? 'is-bare' : ''}`} data-sfx="none"
      data-testid={testId} title={title} aria-disabled={locked || undefined} onClick={() => { uiSfx(); onClick(); }}>
      <span className="lh-act-tile">
        <img className="lh-act-icon" src={LH_ICON[icon]} alt="" draggable={false} />
        {locked && <img className="lh-act-lock" src={LH_ICON.lock} alt="" draggable={false} />}
        {meter !== undefined && (
          <span className="lh-meter num" style={{ '--p': Math.max(0, Math.min(1, p)) } as CSSProperties}>
            <span className="lh-meter-fill" />
            <span className="lh-meter-txt">{meter}</span>
          </span>
        )}
        {ready && <span className="red-dot" />}
      </span>
      <span className="lh-act-label">{label}</span>
    </button>
  );
}

/** Ô bên phải nút chính khi thiếu nguyên liệu: Đi lấy, cùng chiều cao nút chính, kèm icon món thiếu. */
function GoGetSide({ missing }: { missing: Missing[] }) {
  const m = missing[0];
  if (!m || !hasSource(m.item)) return null;
  return (
    // Chữ Đi lấy, không icon; tên vật phẩm thiếu ở title.
    <Button tone="ngoc" className="lh-side lh-hunt gb-plain" onClick={() => goGet(m.item)} data-testid="hd-go-get"
      title={`Thiếu ${fmt(m.need - m.have)} ${itemName(m.item)}`}>Đi lấy</Button>
  );
}

/** Thanh mảnh khi đụng trần: mảnh riêng kim nhũ, phần Mảnh Vạn Năng dùng được sọc tím sương, số đỏ khi gộp vẫn thiếu. */
function ShardBar({ c }: { c: NonNullable<HeroStatus['starCost']> }) {
  const uni = Math.min(c.universalMax, c.universalHave, Math.max(0, c.shards - c.own));
  const enough = c.universalNeeded !== null;
  return (
    <span className="hu-shard" data-testid="hd-shards">
      <ItemIcon item={c.ownItem} size={22} />
      <span className="hu-shard-bar">
        <span className="hu-shard-uni" style={{ transform: `scaleX(${Math.min(1, (c.own + uni) / c.shards)})` }} />
        <span className="hu-shard-own" style={{ transform: `scaleX(${Math.min(1, c.own / c.shards)})` }} />
      </span>
      <span className={`hu-shard-num num ${enough ? '' : 'is-short'}`}>
        {fmt(c.own)}{uni > 0 ? `+${fmt(uni)}` : ''}/{fmt(c.shards)}
      </span>
    </span>
  );
}

// Màn chính

/** Tab con ở hàng đáy. Đổi tướng bằng mũi tên thì giữ tab đang xem (biến của phiên, không lưu). */
type Tab = 'stats' | 'equip' | 'awaken' | 'skin';
let lastTab: Tab = 'stats';
/** Tiền ở đỉnh màn: kinh nghiệm và vàng (hai thứ lên cấp tốn). */
const HD_ITEMS = ['kinhnghiem', 'vang'] as readonly ItemId[];

/**
 * Thứ tự đổi tướng bằng mũi tên trên tranh. Store chưa giữ danh sách đang lọc của màn Tướng (bộ lọc là biến riêng của
 * Heroes.tsx) nên dùng thứ tự heroOrder (content.heroes): đang xem tướng đã có thì đi vòng qua các tướng đã có, đang xem tướng
 * chưa có thì qua các tướng chưa có đã ra mắt.
 */
function navList(state: PlayerState, heroId: string): string[] {
  if (heroId in state.heroes) return heroOrder.filter(id => id in state.heroes);
  const off = unreleasedHeroes(defaultContent(), gameNow());
  return heroOrder.filter(id => !(id in state.heroes) && !off.has(id));
}

export function HeroDetail() {
  const heroId = useGame(s => s.heroDetailId);
  const state = useGame(selState);
  const status = useMemo(() => (heroId ? heroStatus(state, heroId, defaultContent(), Date.now()) : null), [state, heroId]);
  const h = heroId ? content.heroes[heroId] : undefined;

  if (!heroId || !h || !status) {
    return (
      <ScreenShell testId="hero-detail-empty" backTo="heroes" show={HD_ITEMS}>
        <div className="px-3 pt-4 text-center text-[13px] text-muted">Không tìm thấy tướng này. Có khi đang đi công tác.</div>
      </ScreenShell>
    );
  }
  return <Detail key={heroId} heroId={heroId} st={status} state={state} />;
}

/**
 * Tên tướng thư pháp dọc (writing-mode vertical-rl, xoay cả từ, đọc từ trên xuống) ở mép phải tranh. Cột có chiều cao do bố cục
 * quyết định; tên dài thì co cỡ từ max xuống min, nhỏ tới min vẫn dài hơn cột thì xuống hai cột (dòng thứ hai nằm bên trái).
 * Đo lại khi cột đổi cỡ và khi font tải xong.
 */
function VName({ name, max = 28, min = 18 }: { name: string; max?: number; min?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLHeadingElement>(null);
  const [fit, setFit] = useState<{ size: number; wrap: boolean }>({ size: max, wrap: false });
  useLayoutEffect(() => {
    const box = host.current;
    const t = el.current;
    if (!box || !t) return;
    const measure = () => {
      const avail = box.clientHeight;
      if (avail <= 0) return;
      // Đo thẳng trên phần tử (đặt cỡ, đọc, thử cỡ khác) rồi trả style cho React; chỉ vài lần đo mỗi lần cột đổi cỡ.
      const prev = { fs: t.style.fontSize, ws: t.style.whiteSpace, mh: t.style.maxHeight };
      const set = (size: number, wrap: boolean) => {
        t.style.fontSize = `${size}px`;
        t.style.whiteSpace = wrap ? 'normal' : 'nowrap';
        t.style.maxHeight = wrap ? `${avail}px` : 'none';
      };
      set(max, false);
      const one = Math.floor((max * avail) / Math.max(1, t.scrollHeight));
      let res: { size: number; wrap: boolean } | null = one >= min ? { size: Math.min(max, one), wrap: false } : null;
      // Một cột không đủ ở cỡ min: thử hai cột từ cỡ lớn xuống, nhận cỡ đầu tiên vừa chiều cao và không quá hai cột.
      for (let size = max - 2; !res && size >= min; size--) {
        set(size, true);
        if (t.scrollHeight <= avail + 1 && t.scrollWidth <= size * 1.12 * 2 + 4) res = { size, wrap: true };
      }
      Object.assign(t.style, { fontSize: prev.fs, whiteSpace: prev.ws, maxHeight: prev.mh });
      setFit(res ?? { size: min, wrap: true });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    void document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  }, [name, max, min]);
  return (
    <div ref={host} className="hdx-vname-host">
      <h1 ref={el} className={`hdx-vname ${fit.wrap ? 'is-wrap' : ''}`} style={{ fontSize: fit.size }} data-testid="hd-name">{name}</h1>
    </div>
  );
}

/** Nút icon tròn nhỏ trên tranh (đổi Tranh, Trong trận; Trang phục; Khoe): đĩa mực 40px, nhãn một từ 11px dưới. */
function ArtKnob({ icon, label, onClick, testId, on, children }: {
  icon?: string; label: string; onClick: () => void; testId?: string; on?: boolean; children?: ReactNode;
}) {
  return (
    <button type="button" className={`icon-btn icon-btn-sm hdx-knob ${on ? 'is-on' : ''}`} data-sfx="none" aria-label={label} title={label}
      onClick={() => { uiSfx(); onClick(); }} data-testid={testId}>
      <span className="icon-btn-disc">{children ?? (icon && <img src={icon} alt="" draggable={false} />)}</span>
      <span className="icon-btn-label">{label}</span>
    </button>
  );
}

/** Hàng icon chiêu tròn 48px (đòn thường, tuyệt kỹ, nội tại, chiêu thứ 4), nhãn loại chiêu dưới icon; chạm mở tờ giấy chi tiết. */
function SkillRow({ heroId, st, fate, showTc, tcOpen, onOpen, onOpenTc }: {
  heroId: string; st: HeroStatus; fate: boolean; showTc: boolean; tcOpen: boolean; onOpen: (slot: SkillSlot) => void; onOpenTc: () => void;
}) {
  const h = content.heroes[heroId]!;
  const passiveStar = h.rarity === 'R' ? 2 : 0;
  const passiveLocked = passiveStar > 0 && st.star < passiveStar;
  const tc = transcendSkillOf(heroId);
  const items: { key: string; label: string; testId: string; node: ReactNode; onClick: () => void; locked?: boolean }[] = [
    { key: 'basic', label: 'Đòn thường', testId: 'hd-skill-basic', node: <SkillIcon heroId={heroId} slot="basic" size={48} />, onClick: () => onOpen('basic') },
    ...(h.ultimate ? [{ key: 'ultimate', label: 'Tuyệt kỹ', testId: 'hd-skill-ultimate', node: <SkillIcon heroId={heroId} slot="ultimate" size={48} />, onClick: () => onOpen('ultimate') }] : []),
    { key: 'passive', label: passiveLocked ? `${passiveStar} sao` : 'Nội tại', testId: 'hd-skill-passive', locked: passiveLocked,
      node: <SkillIcon heroId={heroId} slot="passive" size={48} className={passiveLocked ? 'grayscale' : ''} />, onClick: () => onOpen('passive') },
    ...(showTc && tc ? [{ key: 'tc', label: fate ? 'Thiên Mệnh' : 'Siêu Việt', testId: 'hd-skill-transcend', locked: !tcOpen,
      node: <TranscendIcon heroId={heroId} size={48} locked={!tcOpen} />, onClick: onOpenTc }] : [])
  ];
  return (
    <div className="hdx-icons" data-testid="hd-skills">
      {items.map(it => (
        <button key={it.key} type="button" className={`hdx-ic ${it.locked ? 'is-locked' : ''}`} data-sfx="none" data-testid={it.testId}
          onClick={() => { uiSfx(); it.onClick(); }}>
          <span className="hdx-ic-disc is-skill">{it.node}</span>
          <span className="hdx-ic-l">{it.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Hàng trang bị tròn 52px có số cường hóa góc (EquipCard thu tròn); chạm mở Kho chọn món cho ô đó. Bảo Vật là ô thứ năm. */
function GearRow({ heroId, state, onArtifact }: { heroId: string; state: PlayerState; onArtifact?: () => void }) {
  const openEquipment = useGame(s => s.openEquipment);
  const hero = state.heroes[heroId];
  if (!hero) return null;
  const art = artifactOf(heroId, defaultContent().artifacts);
  const artLv = hero.artifactLv ?? 0;
  return (
    <div className="hdx-icons" data-testid="hd-gear">
      {(EQUIP_SLOTS as readonly EquipSlot[]).map((slot, i) => {
        const id = hero.equip[i];
        const eq = id ? state.equipment[id] : undefined;
        const worn = eq && eq.owner === heroId ? eq : undefined;
        return (
          <button key={slot} type="button" className={`hdx-ic ${worn ? '' : 'is-empty'}`} data-sfx="none" data-testid={`hd-equip-${slot}`}
            onClick={() => { uiSfx(); openEquipment({ heroId, slot }); }}>
            <span className="hdx-ic-disc is-gear">
              {worn ? <EquipCard eq={worn} size={52} hideOwner className="hdx-gear-card" /> : <span className="hdx-gear-plus" />}
            </span>
            <span className="hdx-ic-l">{worn ? slotName(slot) : 'Trống'}</span>
          </button>
        );
      })}
      {art && onArtifact && (
        <button type="button" className={`hdx-ic ${artLv > 0 ? '' : 'is-locked'}`} data-sfx="none" data-testid="hd-gear-artifact" onClick={() => { uiSfx(); onArtifact(); }}>
          <span className="hdx-ic-disc is-gear"><ArtifactIcon id={art.id} hero={heroId} size={44} locked={artLv <= 0} /></span>
          <span className="hdx-ic-l">{artLv > 0 ? `Bảo Vật ${artLv}` : 'Bảo Vật'}</span>
        </button>
      )}
    </div>
  );
}

function Detail({ heroId, st, state }: { heroId: string; st: HeroStatus; state: PlayerState }) {
  const dispatch = useGame(s => s.dispatch);
  const showReward = useGame(s => s.showReward);
  const openExpedition = useGame(s => s.openExpedition);
  const openResonance = useGame(s => s.openResonance);
  const openHero = useGame(s => s.openHero);
  const h = content.heroes[heroId]!;
  const f = content.factions[h.faction]!;
  const text = heroTextOf(heroId);
  const melee = isMelee(h);
  const tier = heroTier(h, state.heroes[heroId]);
  const toast = useRef<ToastHandle>(null);

  const [dialog, setDialog] = useState<Dialog>(null);
  const [bump, setBump] = useState(0);
  const [starPop, setStarPop] = useState(false);
  const [say, setSay] = useState<string | null>(null);
  const [view, setView] = useState<CardView>(loadView);
  const [skill, setSkill] = useState<SkillSlot | null>(null);
  const [tcSkill, setTcSkill] = useState(false);
  const [bonds, setBonds] = useState(false);
  // Tờ giấy Thân mật (IntimacyPanel), chấm đỏ khi có bậc chưa nhận quà.
  const [intimacy, setIntimacy] = useState(false);
  const intimacyReady = !!state.heroes[heroId] && intimacyView(state, heroId, gameNow(), defaultContent()).claimable;
  const pickView = (v: CardView) => { setView(v); saveView(v); };
  // Skin đang mặc, Phòng Thay Đồ (mở sẵn khi màn khác hẹn), màn mở skin mới sau Thức tỉnh.
  const skin = skinOf(state, heroId);
  // Chỉ tính skin đã bán hoặc đã sở hữu (skinsView có now ẩn skin chưa tới ngày bán).
  const hasSkins = skinsView(state, heroId, defaultContent(), gameNow()).length > 0;
  const [wardrobe, setWardrobe] = useState<{ skinId: string | null } | null>(() => (hasSkins ? takeWardrobe(heroId) ?? null : null));
  const [unlockSkin, setUnlockSkin] = useState<string | null>(null);
  const mockUnlock = useMockSkin();
  useEffect(() => { if (mockUnlock) setUnlockSkin(mockUnlock); }, [mockUnlock]);
  const skinWait = useRef<string | null>(null);
  /** Skin đang chọn ở tab Trang phục (null là Hình gốc): tranh nền màn đổi theo để xem trước. */
  const [skinSel, setSkinSel] = useState<string | null>(skin ?? null);

  // Tab con: tab Trang phục chỉ có khi tướng có skin; tướng chưa có thì Trang bị, Thức tỉnh khóa (vẫn thấy để biết màn có gì).
  const tabs: ShellTab[] = [
    { id: 'stats', label: 'Chi tiết', testId: 'hd-tab-stats' },
    { id: 'equip', label: 'Trang bị', testId: 'hd-tab-equip', disabled: !st.owned },
    { id: 'awaken', label: 'Thức tỉnh', testId: 'hd-tab-awaken', disabled: !st.owned, dot: st.owned && (st.canStar || st.canAwaken) },
    ...(hasSkins ? [{ id: 'skin', label: sk('open'), testId: 'hd-tab-skin' }] : [])
  ];
  const [tab, setTabRaw] = useState<Tab>(() => (tabs.some(t => t.id === lastTab && !t.disabled) ? lastTab : 'stats'));
  const lowRef = useRef<HTMLDivElement>(null);
  const setTab = (t: Tab) => {
    lastTab = t;
    setTabRaw(t);
    if (t === 'skin') setSkinSel(skin ?? null);
    lowRef.current?.scrollTo({ top: 0 });
  };

  // Hạt mùa rất thưa trên tranh: 4 chiếc lá, mùa đông thì tuyết; rời màn thì dọn.
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const amb = mountAmbient(el, {
      particles: [{ kind: currentScene().season === 'winter' ? 'snow' : 'leaves', count: 4, wind: 0.6 }],
      zIndex: 2, className: 'hd-amb'
    });
    return () => amb.destroy();
  }, []);

  const lineup = state.lineups.campaign;
  const onField = lineup.some(s => s.heroId === heroId);
  const game = defaultContent();
  // Cộng Hưởng: tướng ở ô nhận cấp thấp nhất Năm Trụ, cấp lưu giữ nguyên; không lên cấp, đột phá, đặt lại được.
  const inRes = st.owned && inResonance(state, heroId, game);
  const shownLevel = inRes ? effectiveLevel(state, heroId, game) : st.level;
  const awayRun = st.owned ? state.expeditions.runs.find(r => r.heroes.includes(heroId)) : undefined;
  const tc = useMemo(() => transcendStatus(state, heroId, game), [state, heroId, game]);
  const transcendTab = !!tc?.eligible;
  // SSR đã Thăng UR có Chiêu Thiên Mệnh như UR thật.
  const ascended = !!state.heroes[heroId]?.ascended;
  const fate = isFateHero(heroId) || ascended;
  const ascendTab = !!ascendView(state, heroId);
  const ascendTitle = ascended ? ascendOf(heroId)?.title : undefined;
  const [transfer, setTransfer] = useState(false);
  const artifactTab = !!artifactOf(heroId, game.artifacts);
  const banMenh = hasBanMenh(heroId, state);
  const stats = useMemo(() => statsAt(state, heroId, st, shownLevel), [state, heroId, st, shownLevel]);
  const nextStats = useMemo(() => (st.owned && !inRes && st.block !== 'cap' ? statsAt(state, heroId, st, st.level + 1) : undefined), [state, heroId, st, inRes]);
  const power = useMemo(() => powerOf(statsAt(state, heroId, st, shownLevel, true)), [state, heroId, st, shownLevel]);
  // Xem trước Lên max: cấp đích và tổng giá; đang giữ nút thì bảng chỉ số đổi sang mức sau Lên max.
  const plan = useMemo(() => maxPlan(state, st.level, st.star), [state, st.level, st.star]);
  /** Đang ấn Lên max: bảng chỉ số xem trước mức sau Lên max. */
  const [holding, setHolding] = useState<'off' | 'hold'>('off');
  /** Nút Lên cấp: đang ấn chờ (hold) hay đang lên liên tục (run). */
  const [fast, setFast] = useState<'off' | 'hold' | 'run'>('off');
  const still = usePowerStill();
  const [foot, setFoot] = useState(0);
  const maxStats = useMemo(
    () => (holding !== 'off' && st.owned && !inRes && plan.levels > 1 ? statsAt(state, heroId, st, plan.level) : undefined),
    [holding, state, heroId, st, inRes, plan.levels, plan.level]
  );

  // Mũi tên đổi tướng (thứ tự ở navList).
  const nav = useMemo(() => navList(state, heroId), [state.heroes, heroId]);
  const navAt = nav.indexOf(heroId);
  const step = (d: number) => {
    if (nav.length < 2) return;
    const i = navAt < 0 ? 0 : (navAt + d + nav.length) % nav.length;
    openHero(nav[i]!);
  };

  /** Chạy lệnh; lỗi hiện Toast. Trả kết quả để nơi gọi làm hiệu ứng riêng. */
  const run = useCallback((cmd: Command, opts: { quiet?: boolean } = {}): ApplyResult => {
    const r = dispatch(cmd);
    if (!r.ok && !opts.quiet) toast.current?.show(r.error, 2600);
    return r;
  }, [dispatch]);

  /** Số "+N" bay lên cạnh số cấp và vòng loang quanh nút chính; key đổi mỗi lần để hoạt ảnh chạy lại. */
  const [gain, setGain] = useState<{ n: number; key: number; tone: 'ngoc' | 'son' } | null>(null);
  const leveled = (n = 1, tone: 'ngoc' | 'son' = 'ngoc') => {
    tutorialEvent({ kind: 'hero', action: 'level_up' }); // tutorial bước hero_levelup (story/tutorial.ts)
    setBump(b => b + 1);
    if (!still) setFoot(x => x + 1);
    setGain(g => ({ n, key: (g?.key ?? 0) + 1, tone }));
    uiSfx('confirm');
  };
  const cheer = () => { const line = nextBark(heroId, 'upgrade'); if (line) setSay(line); };

  // Lên cấp (giữ để lên nhanh), Lên max (ấn giữ để xem trước)
  const levelUp = () => { if (run({ kind: 'level_up', heroId }).ok) leveled(); };
  const levelMax = () => {
    const r = run({ kind: 'level_up_max', heroId });
    if (r.ok) {
      const n = r.result.meta?.levels;
      leveled(typeof n === 'number' && n > 0 ? n : 1);
      if (typeof n === 'number' && n > 0) toast.current?.show(`Lên ${n} cấp một mạch`, 1600);
    }
  };

  const hold = useRef<{ timer: number; iv: number; ticks: number } | null>(null);
  const stopHold = useCallback(() => {
    setFast('off');
    const cur = hold.current;
    if (!cur) return;
    clearTimeout(cur.timer);
    clearInterval(cur.iv);
    hold.current = null;
  }, []);
  useEffect(() => stopHold, [stopHold]);

  const tick = () => {
    const cur = hold.current;
    if (!cur) return;
    const r = useGame.getState().dispatch({ kind: 'level_up', heroId });
    if (r.ok) { cur.ticks++; leveled(cur.ticks); return; }
    // Hết tiền hoặc tới mốc đột phá: dừng và báo vì sao dừng.
    toast.current?.show(r.error, 2200);
    stopHold();
  };

  const onLevelDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || hold.current) return;
    const cur = { timer: 0, iv: 0, ticks: 0 };
    hold.current = cur;
    setFast('hold');
    cur.timer = window.setTimeout(() => {
      if (hold.current !== cur) return;
      cur.timer = 0;
      setFast('run');
      tick();
      if (hold.current === cur) cur.iv = window.setInterval(tick, HOLD_STEP);
    }, HOLD_DELAY);
    // Nhả ngón ở đâu cũng dừng, kể cả khi nút đã bị khóa giữa chừng (nút disabled không nhận pointerup).
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (hold.current !== cur) return;
      const quickTap = cur.timer !== 0 && ev.type === 'pointerup';
      stopHold();
      if (quickTap) levelUp();
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  /** Ấn giữ Lên max: bảng chỉ số xem trước mức sau Lên max; nhả trên nút là lên (click). */
  const onMaxDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    setHolding('hold');
    const up = () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setHolding('off');
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  // Lệnh khác
  // Đột phá bấm nút thì chiếu màn lễ; đang giữ Lên cấp (hold) thì chỉ chạy lệnh như cũ, không chen màn lễ.
  const breakthrough = () => {
    const r = hold.current ? run({ kind: 'breakthrough', heroId }) : runRite('break', { kind: 'breakthrough', heroId });
    if (r.ok) { leveled(1, 'son'); cheer(); }
  };
  const unlock = () => {
    if (run({ kind: 'unlock_hero', heroId }).ok) {
      uiSfx('reward');
      setBump(b => b + 1);
      const line = nextBark(heroId, 'gacha');
      if (line) setSay(line);
    }
  };
  // Màn lễ (HeroCeremony của ux-ceremony) cho Đột phá, Lên sao, Thức tỉnh, Siêu Việt: chụp chỉ số, sao, trần, bậc trước khi gửi lệnh,
  // dựng màn lễ với số sau. Dải lực chiến tạm giữ trong lúc màn lễ chiếu, đóng màn lễ thì hiện bù.
  type Rite = Omit<HeroCeremonyProps, 'heroId' | 'onDone'>;
  const [rite, setRite] = useState<Rite | null>(null);
  // Màn lễ đang mở thì con rối giữ bậc sáng cũ; đóng màn lễ mới lóe và đổi bậc (đặt trước khi gửi lệnh vì state đổi ngay).
  const glowHold = useRef(false);
  const runRite = (kind: HeroCeremonyProps['kind'], cmd: Command, opts?: { quiet?: boolean }, title?: string): ApplyResult => {
    mutePowerToast(true);
    glowHold.current = true;
    const r = run(cmd, opts);
    if (!r.ok) { mutePowerToast(false); glowHold.current = false; return r; }
    const st2 = heroStatus(r.state, heroId, game, Date.now());
    if (!st2) { mutePowerToast(false); glowHold.current = false; return r; }
    const lv2 = inResonance(r.state, heroId, game) ? effectiveLevel(r.state, heroId, game) : st2.level;
    const tc2 = kind === 'transcend' && !title ? transcendStatus(r.state, heroId, game) : null;
    const g1 = heroGlowLook(state, heroId), g2 = heroGlowLook(r.state, heroId);
    const glowLine = g2.body > g1.body ? (g1.body === 0 ? glowText.open() : glowText.more()) : '';
    setRite({
      kind, title, before: stats, after: statsAt(r.state, heroId, st2, lv2),
      star: kind === 'star' || kind === 'awaken' ? { from: st.star, to: st2.star, max: st2.starMax, awakened: st2.awakened } : undefined,
      // Đột phá không đổi trần sao mà mở mốc kế: giới hạn cấp từ mốc vừa qua tới mốc đột phá kế (hoặc trần).
      cap: kind === 'break'
        ? { from: st.level, to: Math.min(st2.cap, (Math.floor(st.level / game.progression.breakthrough.every) + 1) * game.progression.breakthrough.every) }
        : st2.cap !== st.cap ? { from: st.cap, to: st2.cap } : undefined,
      tier: tc2 ? { from: tc?.level ?? 0, to: tc2.level } : undefined,
      ...(glowLine ? { glow: glowLine } : {})
    });
    return r;
  };
  const riteDone = () => {
    glowHold.current = false;
    setRite(null);
    mutePowerToast(false);
    if (skinWait.current) { setUnlockSkin(skinWait.current); skinWait.current = null; }
  };
  useEffect(() => () => mutePowerToast(false), []);
  const starUp = (universal: number) => {
    const r = runRite('star', { kind: 'star_up', heroId, universal });
    if (r.ok) { setDialog(null); setStarPop(true); setBump(b => b + 1); uiSfx('confirm'); cheer(); }
  };
  const awaken = () => {
    const r = runRite('awaken', { kind: 'awaken', heroId });
    if (r.ok) {
      setDialog(null); setStarPop(true); setBump(b => b + 1); uiSfx('reward'); cheer();
      // Skin thức tỉnh (kind awaken) tự có khi Thức tỉnh: đóng màn lễ thì chiếu màn mở skin mới.
      skinWait.current = skinsOfHero(heroId).find(d => d.kind === 'awaken')?.id ?? null;
    }
  };
  const runTc = (cmd: Command, opts?: { quiet?: boolean }): ApplyResult => (cmd.kind === 'transcend' ? runRite('transcend', cmd, opts) : run(cmd, opts));
  /** Thăng UR: nghi thức kiểu Siêu Việt với tiêu đề riêng, thẻ nảy sang khung UR, câu thoại thăng. */
  const runAscend = (cmd: Command, opts?: { quiet?: boolean }): ApplyResult => (cmd.kind === 'ascend_hero' ? runRite('transcend', cmd, opts, 'Thăng UR') : run(cmd, opts));
  const ascendDone = () => {
    setStarPop(true);
    setBump(b => b + 1);
    uiSfx('reward');
    const line = ascendOf(heroId)?.line;
    if (line) setSay(line);
  };
  const reset = () => {
    const r = run({ kind: 'reset_hero', heroId });
    if (r.ok) { setDialog(null); setBump(b => b + 1); uiSfx('confirm'); showReward(r.result.reward); }
  };
  /** Sau Siêu Việt: thẻ nảy (bậc giữ nguyên, thẻ thêm dấu Siêu Việt), bậc mở chiêu thứ 4 thì báo; UR thì báo hồi Thiên Mệnh nhanh hơn. */
  const transcended = (lv: number) => {
    setStarPop(true);
    setBump(b => b + 1);
    cheer();
    if (fate) toast.current?.show(`Siêu Việt ${lv}. Thiên Mệnh hồi nhanh hơn, số phận cũng vội hơn.`, 2200);
    else if (lv === tc?.skillUnlock) toast.current?.show(`Siêu Việt ${lv}. Mở chiêu Siêu Việt, khí chất mới, ví mới thì chưa.`, 2200);
    else toast.current?.show(`Siêu Việt ${lv}`, 1800);
  };
  const openAwaken = () => (st.star < st.awakenStar ? toast.current?.show(`Cần ${st.awakenStar} sao mới thức tỉnh được`, 1800) : setDialog('awaken'));

  const levelMissing = st.block === 'ok' ? missingOf(state, st.levelCost) : st.block === 'break' ? missingOf(state, st.breakCost) : [];
  const unlockMissing = missingOf(state, st.unlockCost);
  const awakenMissing = missingOf(state, st.awakenCost);
  // Thức tỉnh: tướng có mốc thức tỉnh trong trần sao thì luôn có ô; chưa đủ sao thì ô khóa và ghi số sao cần.
  const awakenTile = st.owned && !st.awakened && st.starMax >= st.awakenStar;
  const awakenLocked = st.star < st.awakenStar;
  // Mảnh mở tướng lấy từ giá mở (heroStatus); tướng sự kiện không có mảnh trong items.json thì không vẽ icon, không có Đi lấy.
  const shardItem = st.unlockCost[0]?.item ?? `manh_${heroId}`;
  const shardOk = isItem(shardItem);
  const ownShards = haveOf(state, shardItem);
  const sources = useMemo(() => (st.owned ? [] : sourceNames(shardItem)), [st.owned, shardItem, state]);
  const unlockNeed = st.unlockCost[0]?.qty ?? 0;

  // Đường cấp: dấu mốc ở mỗi mốc đột phá dưới trần (đã qua kim nhũ, mốc kế son); dòng dưới nói việc kế tiếp.
  const every = game.progression.breakthrough.every;
  const breaks = Array.from({ length: Math.max(0, Math.ceil(st.cap / every) - 1) }, (_, i) => (i + 1) * every);
  const nextBreak = st.block === 'break' ? st.level : (Math.floor(st.level / every) + 1) * every;
  const levelNote: ReactNode = inRes
    ? <>Theo Năm Trụ, cấp lưu <b>{st.level}</b></>
    : st.block === 'break'
      ? <>Tới mốc, cần <b>đột phá</b></>
      : st.block === 'cap'
        ? st.star < st.starMax ? <>Hết cấp, lên <b>{st.star + 1} sao</b> để mở tiếp</> : <>Cấp tối đa</>
        : maxStats
          ? <>Lên max tới cấp <b>{plan.level}</b></>
          : nextBreak < st.cap ? <>Đột phá ở cấp <b>{nextBreak}</b></> : <>Cấp tối đa của {st.star} sao là <b>{st.cap}</b></>;
  // "+N" bay lên ngay sau con số cấp: mỗi chữ số thư pháp 36px khoảng 20px.
  const gainX = 4 + String(shownLevel).length * 20;
  const heroTitle = (skin && skinTextOf(skin).title) || (ascendTitle ?? (st.awakened && text.awakenTitle ? text.awakenTitle : h.title));

  // Skin đang xem trước ở tab Trang phục (tranh nền màn đổi theo).
  const shownSkin = tab === 'skin' ? skinSel : skin;
  // Hào quang của con rối theo Binh Khí, Siêu Việt, Thăng UR; vượt mốc thì HeroIdle tự lóe rồi đổi bậc.
  const glowNow = useMemo(() => heroGlowLook(state, heroId, shownSkin), [state, heroId, shownSkin]);
  const wpRite = useWeaponRiteOpen();
  const glowShown = useRef(glowNow);
  // Đang có màn lễ (nâng tướng hay vượt mốc Binh Khí) thì giữ bậc cũ, chỉ nhận màu mới; xong màn lễ thì HeroIdle lóe và đổi bậc.
  if (!(glowHold.current || rite || wpRite) || !glowRaised(glowShown.current, glowNow)) glowShown.current = glowNow;
  const glowLook = glowShown.current;
  const skinAct = useSkinAction(heroId, skinSel, { onAwaken: st.owned && !st.awakened ? openAwaken : undefined, onToast: t => toast.current?.show(t, 1600) });

  // Hàng hành động ở đáy (ScreenShell action): cụm cấp và nút chính
  const levelCluster = (
    <div className="hdx-lv">
      <div className="hdx-lv-head">
        <span key={`n${bump}`} className={`hdx-lv-num ${inRes ? 'is-res' : ''} ${bump ? 'animate-pop-in' : ''}`} data-testid="hd-level">{shownLevel}</span>
        {!inRes && <span className="hdx-lv-max num">/{st.cap}</span>}
        {gain && <span key={`g${gain.key}`} className="lh-gain hdx-gain" style={{ '--gx': `${gainX}px` } as CSSProperties}>+{gain.n}</span>}
      </div>
      <div className={`hdx-road ${inRes ? 'is-res' : ''}`} role="img" aria-label={`Cấp ${shownLevel}, tối đa ${st.cap}`}>
        {maxStats && <span className="hdx-road-ghost" style={{ transform: `scaleX(${Math.min(1, plan.level / st.cap)})` }} />}
        <span className="hdx-road-fill" style={{ transform: `scaleX(${Math.min(1, shownLevel / st.cap)})` }} />
        {!inRes && breaks.map(b => (
          <span key={b} className={`hdx-road-mark ${st.level > b ? 'is-past' : b === nextBreak ? 'is-next' : ''}`} style={{ left: `${(b / st.cap) * 100}%` }} />
        ))}
      </div>
      <div className={`hdx-lv-note ${st.block === 'break' && !inRes ? 'is-break' : ''}`} data-testid={inRes ? 'hd-level-note' : 'hd-level-hint'}>{levelNote}</div>
    </div>
  );

  let mainBtn: ReactNode = null;
  if (!st.owned) {
    mainBtn = (
      <div className="hdx-main-wrap">
        <Button tone="gold" block shine={st.canUnlock} disabled={!st.canUnlock} sfx="none" onClick={unlock} className="lh-main lh-main-row hdx-main" data-testid="hd-unlock">
          <span className="lh-main-t">Mở tướng</span>
          <span className="lh-price">
            <span className={`hu-cost ${ownShards < unlockNeed ? 'is-short' : ''}`}>
              {shardOk && <ItemIcon item={shardItem} size={18} />}
              <span className="num">{fmt(ownShards)}/{fmt(unlockNeed)}</span>
            </span>
          </span>
        </Button>
      </div>
    );
  } else if (inRes) {
    mainBtn = (
      <Button tone="ngoc" className="hdx-side" onClick={() => openResonance()} data-testid="hd-resonance-go">Cộng Hưởng</Button>
    );
  } else if (st.block === 'ok' && st.levelCost) {
    mainBtn = (
      <>
        <div className="hdx-main-wrap">
          <Button tone="ngoc" block className={`lh-main lh-main-row hdx-main hu-levelup touch-none select-none ${fast !== 'off' ? 'is-holding' : ''} ${fast === 'run' ? 'is-running' : ''}`}
            shine={st.canLevel && fast === 'off'} disabled={!st.canLevel} sfx="none"
            onPointerDown={onLevelDown} onContextMenu={e => e.preventDefault()}
            onClick={e => { if (e.detail === 0) levelUp(); }} data-testid="hd-levelup">
            <span className="lh-main-t">Lên cấp</span>
            <span className="lh-price" data-testid="hd-price">
              {(maxStats ? plan.cost : st.levelCost).map(c => (
                <CostTag key={c.item} item={c.item} qty={c.qty} have={haveOf(state, c.item)} sum={!!maxStats} size={16} />
              ))}
            </span>
            <span className="hu-hold" />
          </Button>
          <span className={`lh-tag ${fast === 'run' ? 'is-on' : ''}`} data-testid="hd-hold-hint">{powerText.holdHint}</span>
          {gain && <span key={gain.key} className={`lh-burst is-${gain.tone}`} />}
        </div>
        {st.canLevel || !levelMissing[0] || !hasSource(levelMissing[0].item) ? (
          <StoneButton sfx="confirm" data-testid="hd-levelmax" disabled={!st.canLevel} className="hdx-side gb-plain touch-none select-none"
            onPointerDown={onMaxDown} onContextMenu={e => e.preventDefault()} onClick={levelMax} title={st.canLevel ? `Lên max tới cấp ${plan.level}, giữ để xem trước` : 'Chưa đủ'}>
            <span className="hdx-side-t">Max</span>
            <span className="hdx-side-s num">{st.canLevel ? plan.level : '0'}</span>
          </StoneButton>
        ) : <GoGetSide missing={levelMissing} />}
      </>
    );
  } else if (st.block === 'break' && st.breakCost) {
    mainBtn = (
      <>
        <div className="hdx-main-wrap">
          <Button tone="ngoc" block className="lh-main lh-main-row hdx-main" shine={st.canBreak} disabled={!st.canBreak} sfx="none" onClick={breakthrough} data-testid="hd-break">
            <span className="lh-main-t">Đột phá</span>
            <span className="lh-price" data-testid="hd-price">
              {st.breakCost.map(c => <CostTag key={c.item} item={c.item} qty={c.qty} have={haveOf(state, c.item)} size={16} />)}
            </span>
          </Button>
          {gain && <span key={gain.key} className={`lh-burst is-${gain.tone}`} />}
        </div>
        <GoGetSide missing={levelMissing} />
      </>
    );
  } else if (st.block === 'cap' && st.starCost) {
    mainBtn = (
      <>
        <div className="hdx-main-wrap">
          <Button tone="ngoc" block className="lh-main hdx-main is-star" shine={st.canStar} onClick={() => setDialog('star')} data-testid="hd-star">
            <span className="lh-main-t">Lên {st.star + 1} sao</span>
            <span className="lh-price"><ShardBar c={st.starCost} /></span>
          </Button>
        </div>
        {!st.canStar && <GoGetSide missing={[{ item: st.starCost.ownItem, need: st.starCost.shards - Math.min(st.starCost.universalMax, st.starCost.universalHave), have: st.starCost.own }]} />}
      </>
    );
  } else if (st.block === 'cap') {
    mainBtn = (
      <div className="hdx-maxed" data-testid="hd-maxed">
        <StarRow star={1} max={1} size={18} awakened={st.awakened} />
        <span className="min-w-0 flex-1">Cấp tối đa rồi. Tướng này giờ chỉ còn đi khoe.</span>
      </div>
    );
  }

  const action = tab === 'skin'
    ? (skinAct.action ? <div className="hdx-act is-skin">{skinAct.action}</div> : undefined)
    : <div className="hdx-act" data-power-anchor>{st.owned && levelCluster}{mainBtn}</div>;

  return (
    <ScreenShell testId="hero-detail" className={`hdx hdx-${tier.toLowerCase()}`} backTo="heroes" show={HD_ITEMS} scroll={false}
      tabs={tabs} tab={tab} onTab={id => setTab(id as Tab)} action={action}>
      <div className="hdx-body">
        {/* Tranh nền cả màn: tranh ngầu thở (hay tướng đứng idle, hay con rối Trong trận), tối dần từ 40% xuống đáy. */}
        <div ref={cardRef} className={`hdx-stage ${st.owned ? '' : 'is-locked'}`} style={{ '--rc': rarityVar(tier) } as CSSProperties} data-testid="hd-card" data-tier={tier}>
          <HeroSplash heroId={heroId} skin={shownSkin} locked={!st.owned} awakened={st.awakened} living={1} idle className="hdx-splash"
            media={view === 'idle' && !wardrobe ? <div className="hdx-rig"><HeroIdle heroId={heroId} skin={shownSkin} glow={glowLook} /></div> : undefined} />
          {foot > 0 && <span key={foot} className="pw-foot-burst hdx-foot" aria-hidden="true" />}
        </div>

        {/* Lớp chữ và nút trên tranh (nửa trên): tên dọc, bậc, phe, vai bên phải; nút nhỏ bên trái; mũi tên đổi tướng. */}
        <div className="hdx-over">
          <div className="hdx-col">
            <VName name={h.name} />
            <span className={`hdx-tier ${tier === 'UR' ? 'ur-text' : ''}`} style={tier === 'UR' ? undefined : { color: RARITY_COLOR[tier] }} data-testid="hd-tier">
              {tier}{tc && tc.level > 0 && <sup className="hdx-tier-tc num" title={`Siêu Việt ${tc.level}`}>{tc.level}</sup>}
            </span>
            <span className="hdx-badges">
              <span className="hdx-badge" data-testid="hd-faction" title={f.name}><GameIcon id={`fac_${h.faction}` as GameIconId} size={26} label={f.name} /></span>
              <span className="hdx-badge" data-testid="hd-role" title={ROLE_NAMES[h.role]}><RoleBadge role={h.role} size={22} plain /></span>
            </span>
          </div>
          <div className="hdx-tools">
            <ArtKnob label={view === 'art' ? 'Trận' : 'Tranh'} testId={view === 'art' ? 'hd-view-idle' : 'hd-view-art'} on={view === 'idle'}
              onClick={() => pickView(view === 'art' ? 'idle' : 'art')}>
              {view === 'art'
                ? <GameIcon id="nav_formation" size={26} label="Trong trận" />
                : <GameIcon id="nav_heroes" size={26} label="Tranh" />}
            </ArtKnob>
            {hasSkins && (
              <ArtKnob icon={assetUrl('/ui/buttons/trang_phuc.webp')} label="Áo" testId="hd-wardrobe" onClick={() => setWardrobe({ skinId: null })} />
            )}
            {st.owned && (
              <ShareToChat kind="hero" className="hdx-share" make={() => ({ kind: 'hero', heroId, star: st.star, level: shownLevel, power: Math.round(power), ...(st.awakened ? { awakened: true } : {}) })} />
            )}
          </div>
          {nav.length > 1 && (
            <>
              <KnobButton icon="left" className="hdx-arrow is-l" aria-label="Tướng trước" title="Tướng trước" onClick={() => step(-1)} data-testid="hd-prev" />
              <KnobButton icon="right" className="hdx-arrow is-r" aria-label="Tướng sau" title="Tướng sau" onClick={() => step(1)} data-testid="hd-next" />
            </>
          )}
          {say && <div key={say} className="hdx-say animate-pop-in" data-testid="hd-say">"{say}"</div>}
        </div>

        {/* Nửa dưới viết thẳng lên nền tối, cuộn riêng. */}
        <div ref={lowRef} className="hdx-low no-scrollbar">
          {tab === 'stats' && (
            <>
              <div className="hdx-pw-row">
                <span className="hdx-pw-k">Lực chiến</span>
                <span className="pw-brush hdx-pw"><PowerFire /><PowerNumber value={power} size="md" glyph={false} testId="hd-power" /></span>
                <StarRow className="hdx-stars" star={st.star} max={st.starMax} size={st.starMax > 7 ? 15 : 17} awakened={st.awakened} pop={starPop} />
              </div>
              <div className="hdx-sub">
                <span data-testid="hd-title">{heroTitle}</span>
              </div>
              <div className="hdx-tags">
                <span className="hdx-tag">{ROLE_NAMES[h.role]}</span>
                <span className={`hdx-tag ${melee ? 'is-son' : 'is-ngoc'}`}>{melee ? 'Cận chiến' : 'Đánh xa'}</span>
                {!st.owned && <span className="hdx-tag is-off" data-testid="hd-locked">Chưa có</span>}
                {ascended && <span className="hdx-tag is-ur" data-testid="hd-ascended-pill">Thăng UR</span>}
                {st.awakened && <span className="hdx-tag is-gold">Thức tỉnh</span>}
                {tc && tc.level > 0 && <span className="hdx-tag is-son" data-testid="hd-transcend-pill">Siêu Việt {tc.level}</span>}
                {onField && st.owned && <span className="hdx-tag is-win">Trên sân</span>}
                {inRes && <span className="hdx-tag is-ngoc" data-testid="hd-resonance-pill">Cộng Hưởng</span>}
                {awayRun && <span className="hdx-tag is-man" data-testid="hd-away-pill">Đi công tác</span>}
              </div>

              {awayRun && (
                <div className="hdx-line is-man" data-testid="hd-away">
                  <span className="min-w-0 flex-1">Đang đi công tác, {leftText(awayRun.endsAt - gameNow())}. Chưa vào đội hình được.</span>
                  <Button size="sm" tone="dark" className="shrink-0 !px-2.5 !py-0.5 text-[12px]" onClick={() => openExpedition()} data-testid="hd-away-go">Xem</Button>
                </div>
              )}
              {inRes && (
                <div className="hdx-line is-ngoc" data-testid="hd-resonance-lock">
                  <span className="min-w-0 flex-1">Đang Cộng Hưởng: cấp <span className="num">{shownLevel}</span> theo Năm Trụ. Gỡ khỏi ô để lên cấp, đột phá, đặt lại.</span>
                </div>
              )}

              {maxStats
                ? <StatTable layout="ink" stats={stats} next={maxStats} nextLabel={`Lên max, cấp ${plan.level}`} tone="max" bump={bump} />
                : <StatTable layout="ink" stats={stats} next={nextStats} nextLabel={st.block === 'break' ? 'Sau đột phá' : `Cấp ${st.level + 1}`}
                    tone={st.block === 'break' ? 'break' : 'next'} bump={bump} />}

              <SkillRow heroId={heroId} st={st} fate={fate} showTc={fate || transcendTab} tcOpen={fate || !!tc?.skillOpen} onOpen={setSkill} onOpenTc={() => setTcSkill(true)} />
              {st.owned && <GearRow heroId={heroId} state={state} onArtifact={artifactTab ? () => setTab('equip') : undefined} />}

              {!st.owned && (
                <div className="hdx-get" data-testid="hd-get">
                  <div className="hdx-get-head">
                    {shardOk && <ItemIcon item={shardItem} size={28} />}
                    <span className="min-w-0 flex-1">Gom <b className="num">{fmt(unlockNeed)}</b> mảnh {h.name} để mở</span>
                    <span className={`num hdx-get-n ${ownShards < unlockNeed ? 'is-short' : ''}`}>{fmt(ownShards)}/{fmt(unlockNeed)}</span>
                  </div>
                  <div className="hdx-get-bar"><span style={{ transform: `scaleX(${Math.min(1, ownShards / Math.max(1, unlockNeed))})` }} /></div>
                  <div className="hdx-get-src">
                    <span className="hdx-get-k">Cách nhận</span>
                    {sources.map(s => <span key={s.name} className={`hdx-tag ${s.locked ? 'is-off' : 'is-ngoc'}`}>{s.name}</span>)}
                    {sources.length === 0 && <span className="hdx-get-none">Chưa có nơi nào rơi mảnh, chờ sự kiện.</span>}
                  </div>
                  {shardOk && unlockMissing[0] && hasSource(unlockMissing[0].item) && (
                    <JadeButton size="sm" className="hdx-get-go" onClick={() => goGet(unlockMissing[0]!.item)} data-testid="hd-go-get">Đi lấy</JadeButton>
                  )}
                </div>
              )}

              <div className="hdx-more">
                <button type="button" className="hdx-link" data-sfx="none" onClick={() => { uiSfx(); setBonds(true); }} data-testid="hd-tab-bonds">Duyên và Hợp Kích</button>
                {st.owned && (
                  <button type="button" className="hdx-link" data-sfx="none" onClick={() => { uiSfx(); setTransfer(true); }} data-testid="hd-transfer">Truyền Công</button>
                )}
                {st.owned && (
                  <button type="button" className="hdx-link relative" data-sfx="none" onClick={() => { uiSfx(); setIntimacy(true); }} data-testid="hero-intimacy-open">
                    Thân mật{intimacyReady && <span className="red-dot -right-3 -top-1.5" />}
                  </button>
                )}
              </div>
              <p className="hdx-hint">
                <b>Nên đứng:</b> {positionHint(h)}{' '}
                {onField ? 'Đang trên sân: chỉ số đã tính trận pháp, duyên và Thiên Thư Lục.' : 'Chỉ số tính một mình, cộng Thiên Thư Lục.'}
              </p>
            </>
          )}

          {tab === 'equip' && st.owned && (
            <div className="hdx-tab">
              <EquipSlotRow heroId={heroId} bare />
              <div className="hdx-line" data-testid="hd-transfer-row">
                <span className="min-w-0 flex-1">Đổi cấp và đồ với tướng khác, miễn phí.</span>
                <Button size="sm" tone="gold" className="shrink-0 !px-3 !py-1 text-[13px]" onClick={() => setTransfer(true)} data-testid="hd-transfer">Truyền Công</Button>
              </div>
              {artifactTab && <div className="paper hdx-paper" data-testid="hd-tab-artifact"><ArtifactPanel heroId={heroId} state={state} run={run} /></div>}
              {banMenh && <div className="paper hdx-paper" data-testid="hd-tab-banmenh"><BanMenhPanel heroId={heroId} state={state} run={run} /></div>}
            </div>
          )}

          {tab === 'awaken' && st.owned && (
            <div className="hdx-tab">
              <div className="hdx-awk-head">
                <StarRow star={st.star} max={st.starMax} size={st.starMax > 7 ? 16 : 20} awakened={st.awakened} pop={starPop} />
                <span className="hdx-awk-cap">Cấp tối đa <b className="num">{st.cap}</b></span>
              </div>
              <div className="lh-acts hdx-acts">
                {st.starCost && (st.block !== 'cap' || inRes) && (
                  <ActTile icon="star" label="Lên sao" ready={st.canStar} testId="hd-star" onClick={() => setDialog('star')}
                    p={st.starCost.own / st.starCost.shards} meter={<>{short(st.starCost.own)}<i>/{short(st.starCost.shards)}</i></>} />
                )}
                {awakenTile && (
                  <ActTile icon="awaken" label="Thức tỉnh" tone="son" ready={st.canAwaken} locked={awakenLocked} testId="hd-awaken"
                    p={awakenLocked ? 0 : awakenMissing[0] ? awakenMissing[0].have / awakenMissing[0].need : 1}
                    meter={awakenLocked ? `${st.awakenStar} sao` : awakenMissing[0] ? <>{short(awakenMissing[0].have)}<i>/{short(awakenMissing[0].need)}</i></> : 'đủ'}
                    title={awakenLocked ? `Cần ${st.awakenStar} sao` : undefined} onClick={openAwaken} />
                )}
                <ActTile icon="reset" label="Đặt lại" bare locked={inRes} testId="hd-reset" title={inRes ? 'Đang Cộng Hưởng' : 'Đặt lại, hoàn 100%'}
                  onClick={() => (inRes ? toast.current?.show('Đang Cộng Hưởng, gỡ khỏi ô rồi mới đặt lại được', 2000) : setDialog('reset'))} />
              </div>
              <div className="paper hdx-paper">
                <div className="hdx-paper-k">Mốc theo sao</div>
                <Milestones heroId={heroId} st={st} />
                {retireEligible(heroId, defaultContent()) && <RetireHeroBox heroId={heroId} />}
                {ascendTab && <div className="mt-3" data-testid="hd-tab-ascend"><AscendPanel heroId={heroId} state={state} run={runAscend} onAscend={ascendDone} /></div>}
                {transcendTab && <div className="mt-3" data-testid="hd-tab-transcend"><TranscendPanel heroId={heroId} state={state} run={runTc} onLevel={transcended} /></div>}
              </div>
            </div>
          )}

          {tab === 'skin' && hasSkins && (
            <SkinTab heroId={heroId} sel={skinSel} onSel={setSkinSel} note={skinAct.note} onMore={() => setWardrobe({ skinId: skinSel })} />
          )}
        </div>
      </div>

      {dialog === 'star' && st.starCost && (
        <StarDialog st={st} onClose={() => setDialog(null)} onConfirm={starUp} />
      )}
      {dialog === 'awaken' && (
        <AwakenDialog st={st} state={state} title={text.awakenTitle} onClose={() => setDialog(null)} onConfirm={awaken} />
      )}
      {dialog === 'reset' && (
        <ResetDialog st={st} state={state} onClose={() => setDialog(null)} onConfirm={reset} />
      )}

      {skill && <SkillDetail heroId={heroId} slot={skill} st={st} sheet onClose={() => setSkill(null)} />}
      {tcSkill && <TranscendSkillDetail heroId={heroId} open={fate || !!tc?.skillOpen} level={tc?.level ?? 0} sheet onClose={() => setTcSkill(false)} />}
      {bonds && (
        <PaperSheet onClose={() => setBonds(false)} testId="hd-bonds">
          {close => (
            <>
              <div className="psheet-head">
                <div className="psheet-title min-w-0 flex-1">Duyên của {h.name}</div>
                <CloseButton className="psheet-close" onClick={close} />
              </div>
              <div className="psheet-body no-scrollbar mt-2"><BondsTab heroId={heroId} state={state} /></div>
            </>
          )}
        </PaperSheet>
      )}
      {intimacy && st.owned && (
        <PaperSheet onClose={() => setIntimacy(false)} testId="hd-intimacy">
          {close => (
            <>
              <div className="psheet-head">
                <div className="psheet-title min-w-0 flex-1">Thân mật với {h.name}</div>
                <CloseButton className="psheet-close" onClick={close} />
              </div>
              <div className="psheet-body no-scrollbar mt-2"><IntimacyPanel heroId={heroId} variant="paper" /></div>
            </>
          )}
        </PaperSheet>
      )}
      {rite && <HeroCeremony heroId={heroId} {...rite} onDone={riteDone} />}
      {wardrobe && (
        <Wardrobe heroId={heroId} initial={wardrobe.skinId} onClose={() => setWardrobe(null)}
          onAwaken={st.owned && !st.awakened ? openAwaken : undefined} />
      )}
      {unlockSkin && <SkinUnlock skinId={unlockSkin} onDone={() => setUnlockSkin(null)} />}

      {transfer && <TransferSheet from={heroId} state={state} run={cmd => run(cmd)} onClose={() => setTransfer(false)} />}
      <Toast ref={toast} className="top-28" />
    </ScreenShell>
  );
}

// Tab Thức tỉnh: các mốc theo sao

/** Mốc mở theo sao: tuyệt kỹ nâng ở 4 sao, nội tại tướng R mở ở 2 sao, nội tại thức tỉnh. */
function Milestones({ heroId, st }: { heroId: string; st: HeroStatus }) {
  const h = content.heroes[heroId]!;
  // Dữ liệu nâng cấp chưa có trong heroes.json (ultimate.upgrade, passive.awakened); có thì hiện mô tả.
  const ultUp = (h.ultimate as (SkillDef & { upgrade?: { desc?: string } }) | undefined)?.upgrade;
  const passAw = (h.passive as typeof h.passive & { awakened?: { desc?: string } }).awakened;
  const passiveStar = h.rarity === 'R' ? 2 : 0;
  const awakenTitle = heroTextOf(heroId).awakenTitle;
  return (
    <div data-testid="hd-milestones">
      {passiveStar > 0 && (
        <Milestone star={passiveStar} reached={st.star >= passiveStar} title={`Mở nội tại: ${h.passive.name}`} desc={h.passive.desc} />
      )}
      {h.ultimate && st.starMax >= 4 && (
        <Milestone star={4} reached={st.star >= 4} title="Tuyệt kỹ nâng cấp"
          desc={ultUp?.desc ?? 'Sát thương to hơn, thêm hiệu ứng phụ. Đối thủ sẽ thấy rõ sự khác biệt, chủ yếu bằng thanh máu.'} />
      )}
      {st.starMax >= st.awakenStar && (
        <Milestone star={st.awakenStar} reached={st.awakened} pending={st.star >= st.awakenStar ? 'đủ sao, chờ thức tỉnh' : undefined}
          title={st.awakened && awakenTitle ? `Thức tỉnh: ${awakenTitle}` : 'Nội tại thức tỉnh'}
          desc={passAw?.desc ?? 'Thức tỉnh để nội tại cộng thêm, Máu Công Thủ tăng 10%, có ngoại hình mới khi họa sĩ ngủ dậy.'} />
      )}
      <p className="mt-2 px-1 text-center text-[12px] italic text-inkmuted">"{h.quote}"</p>
    </div>
  );
}

// Tab Duyên

function BondsTab({ heroId, state }: { heroId: string; state: PlayerState }) {
  const openHero = useGame(s => s.openHero);
  // Duyên có tướng chưa ra mắt (chưa sở hữu) chưa hiện, tránh lộ tướng mùa mới trước ngày.
  const off = unreleasedHeroes(defaultContent(), gameNow());
  const list = content.bonds.filter(b => b.heroes.includes(heroId) && b.heroes.every(id => id in state.heroes || !off.has(id)));
  const onField = state.lineups.campaign.map(s => s.heroId);
  const active = new Set(activeBonds(onField, list).map(b => b.id));
  return (
    <div className="grid gap-2">
      {list.length === 0 && <div className="paper-well px-3 py-3 text-center text-[13px] text-inkmuted">Chưa có duyên nào. Tướng này sống nội tâm.</div>}
      {list.map(b => (
        <div key={b.id} className={`paper-well px-2.5 py-2 ${active.has(b.id) ? '!border-ngoc-deep shadow-[inset_0_0_0_2px_var(--color-ngoc)]' : ''}`}>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="title-brush-ink text-[17px]">{b.name}</div>
              <div className="text-[11px] italic leading-snug text-inkmuted">{b.sub}</div>
            </div>
            {active.has(b.id) && <span className="chip shrink-0 !border-ngoc-deep bg-ngoc !px-2 text-[11px] text-outline">Đang bật</span>}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {b.heroes.map(id => {
              const owned = id in state.heroes;
              const self = id === heroId;
              return (
                <button key={id} type="button" data-sfx="none" disabled={self}
                  onClick={() => { uiSfx(); openHero(id); }}
                  className="w-[54px] text-center">
                  <Portrait heroId={id} className={`w-full ${owned ? '' : 'opacity-40 grayscale'} ${self ? 'shadow-[0_0_0_3px_var(--color-gold)]' : ''}`} />
                  <FitText className={`mt-0.5 text-[10px] font-extrabold leading-tight ${owned ? '' : 'text-inkmuted'}`} min={8}>
                    {content.heroes[id]?.name ?? id}
                  </FitText>
                </button>
              );
            })}
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {[...b.bonus.map(bonusText), ...(b.healTaken ? [`Hồi máu nhận +${Math.round(b.healTaken * 100)}%`] : [])].map((x, i) => <span key={i} className="chip chip-paper !px-2 text-[11px] text-ngoc-deep">Cả đội {x}</span>)}
          </div>
        </div>
      ))}
      {/* Hợp Kích: cặp tuyệt kỹ chung, độc lập với duyên. */}
      <ComboList heroId={heroId} state={state} />
    </div>
  );
}

// Hộp thoại

function DialogShell({ title, tone, testId, onClose, children }: { title: string; tone?: 'gold' | 'son' | 'ngoc'; testId: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal onClose={onClose} testId={testId}>
      <Panel title={title} tone={tone} className="space-y-2.5 px-3 pb-3">{children}</Panel>
    </Modal>
  );
}

function StarDialog({ st, onClose, onConfirm }: { st: HeroStatus; onClose: () => void; onConfirm: (universal: number) => void }) {
  const c = st.starCost!;
  const uLimit = Math.min(c.universalMax, c.universalHave);
  const [u, setU] = useState(() => Math.min(uLimit, c.universalNeeded ?? uLimit));
  const total = c.own + u;
  const enough = total >= c.shards;
  const h = content.heroes[st.heroId]!;
  const nextCap = levelCap(st.star + 1, defaultContent().progression);
  return (
    <DialogShell title={`Lên ${st.star + 1} sao`} tone="gold" testId="hd-star-dialog" onClose={onClose}>
      <div className="flex items-center justify-center gap-2">
        <StarRow star={st.star} max={st.starMax} size={st.starMax > 7 ? 15 : 18} awakened={st.awakened} next={st.star + 1} />
      </div>
      <div className="text-center text-[12px] font-bold text-muted">
        Cấp tối đa <span className="num">{st.cap}</span> lên <span className="num text-gold">{nextCap}</span>, chỉ số nhân theo sao.
      </div>
      <div className="well space-y-1.5 px-2.5 py-2 text-[13px] font-bold">
        <div className="flex items-center gap-2">
          <ItemIcon item={c.ownItem} size={30} />
          <span className="flex-1">Mảnh {h.name}</span>
          <span className={`num ${c.own >= c.shards ? 'text-win' : ''}`}>{fmt(c.own)} / {fmt(c.shards)}</span>
        </div>
        <div className="flex items-center gap-2">
          <ItemIcon item={c.universalItem} size={30} />
          <span className="flex-1">{itemName(c.universalItem)} <span className="text-[11px] text-muted">(có {fmt(c.universalHave)}, tối đa {fmt(c.universalMax)})</span></span>
          <span className="num text-ngoc">{fmt(u)}</span>
        </div>
        <input type="range" min={0} max={uLimit} step={1} value={u} disabled={uLimit === 0}
          onChange={e => setU(Number(e.target.value))} data-testid="hd-star-universal"
          className="w-full accent-ngoc" aria-label="Số mảnh vạn năng dùng" />
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-muted">Gộp lại</span>
          <span className={`num ${enough ? 'text-win' : 'text-lose'}`}>{fmt(total)} / {fmt(c.shards)}</span>
        </div>
      </div>
      {!enough && (
        <MissingLine missing={[{ item: c.ownItem, need: c.shards - u, have: c.own }]} />
      )}
      <div className="flex gap-2">
        <Button tone="dark" className="flex-1" sfx="back" onClick={onClose}>Thôi</Button>
        <Button tone="ngoc" className="flex-[1.4]" sfx="none" disabled={!enough} onClick={() => onConfirm(u)} data-testid="hd-star-confirm">Lên sao</Button>
      </div>
    </DialogShell>
  );
}

function AwakenDialog({ st, state, title, onClose, onConfirm }: { st: HeroStatus; state: PlayerState; title: string; onClose: () => void; onConfirm: () => void }) {
  const cost = st.awakenCost ?? [];
  const missing = missingOf(state, cost);
  return (
    <DialogShell title="Thức tỉnh" tone="son" testId="hd-awaken-dialog" onClose={onClose}>
      <div className="text-center text-[13px] font-bold leading-snug">
        {title ? <>Mở danh hiệu <span className="text-son">{title}</span>. </> : null}
        Máu, Công, Thủ tăng 10%, nội tại cộng thêm. Mỗi tướng một lần, không hoàn lại.
      </div>
      <div className="well flex flex-wrap justify-center gap-2 px-2 py-2">
        {cost.map(c => (
          <span key={c.item} className="flex items-center gap-1.5 text-[13px] font-bold">
            <ItemIcon item={c.item} qty={c.qty} size={30} />
            <span className={`num ${haveOf(state, c.item) < c.qty ? 'text-lose' : 'text-win'}`}>{short(haveOf(state, c.item))}/{short(c.qty)}</span>
          </span>
        ))}
      </div>
      <MissingLine missing={missing} />
      <div className="flex gap-2">
        <Button tone="dark" className="flex-1" sfx="back" onClick={onClose}>Thôi</Button>
        <Button tone="ngoc" className="flex-[1.4]" sfx="none" disabled={!st.canAwaken} onClick={onConfirm} data-testid="hd-awaken-confirm">Thức tỉnh</Button>
      </div>
    </DialogShell>
  );
}

function ResetDialog({ st, state, onClose, onConfirm }: { st: HeroStatus; state: PlayerState; onClose: () => void; onConfirm: () => void }) {
  const freeLeft = useMemo(() => freeResetsLeft(state, Date.now(), defaultContent()), [state]);
  const gem = st.resetCost[0];
  const gemShort = gem ? haveOf(state, gem.item) < gem.qty : false;
  return (
    <DialogShell title="Đặt lại tướng" tone="ngoc" testId="hd-reset-dialog" onClose={onClose}>
      <div className="text-center text-[13px] font-bold leading-snug">
        Về cấp 1, hoàn đủ 100% những gì đã đổ vào cấp. Sao và thức tỉnh giữ nguyên, tướng chỉ quên mình từng to.
      </div>
      {st.resetRefund.length > 0 ? (
        <div className="well flex flex-wrap justify-center gap-3 px-2 py-2">
          {st.resetRefund.map(r => (
            <span key={r.item} className="flex flex-col items-center gap-0.5 text-[12px] font-bold">
              <ItemIcon item={r.item} qty={r.qty} size={40} />
              <span className="num text-win">+{short(r.qty)}</span>
            </span>
          ))}
        </div>
      ) : (
        <div className="well px-2 py-2 text-center text-[13px] text-muted">Cấp 1 rồi, không có gì để hoàn. Đặt lại nữa là âm.</div>
      )}
      <div className="flex items-center justify-center gap-2 text-[13px] font-bold" data-testid="hd-reset-price">
        {st.resetFree
          ? <span className="text-win">Miễn phí, còn {freeLeft} lần tuần này</span>
          : gem && (
            <>
              <span>Giá</span>
              <ItemIcon item={gem.item} qty={gem.qty} size={24} />
              <span className={`num ${gemShort ? 'text-lose' : ''}`}>{fmt(gem.qty)} kim cương</span>
            </>
          )}
      </div>
      {gemShort && gem && <MissingLine missing={missingOf(state, st.resetCost)} />}
      <div className="flex gap-2">
        <Button tone="dark" className="flex-1" sfx="back" onClick={onClose}>Thôi</Button>
        <Button tone="ngoc" className="flex-[1.4]" sfx="none" disabled={!st.canReset} onClick={onConfirm} data-testid="hd-reset-confirm">Đặt lại</Button>
      </div>
    </DialogShell>
  );
}
