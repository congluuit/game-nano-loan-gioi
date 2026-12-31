// Màn Tướng: lưới thẻ tướng có lọc phe, vai trò, bậc và sắp xếp.
// Bấm thẻ mở màn Tướng chi tiết (HeroDetail) qua openHero. Nâng cấp, lên sao, mở bằng mảnh nằm ở màn chi tiết.
// Lọc dồn còn một hàng phe (icon tròn) cạnh nút Lọc; vai, bậc, sắp xếp nằm trong tấm
// trượt từ đáy (FilterSheet), nút Lọc ghi số bộ lọc đang bật. Thẻ kiểu bleed (HeroCard): tranh tràn, số cấp to, dấu
// "Ra trận" cho tướng trong đội chính (lineups.campaign), huy hiệu hạng 1 đến 3 cho ba tướng lực chiến cao nhất đã có.
// Heroes: bỏ tiêu đề và mọi hàng chip. Đỉnh còn tiền, dưới là icon tròn Kho, Thiên Thư, Binh Thư
// (số nhỏ dưới icon) và vạch mảnh Cộng Hưởng. Đáy, ngay trên thanh tab: một hàng icon tròn phe, bên phải icon Lọc (tấm giấy:
// Đã có hay Chưa có, vai, bậc, sắp xếp; chấm ngọc khi có lọc bật) và icon Sắp xếp bấm vòng Lực, Cấp, Sao, Bậc.
import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { content, heroOrder, ROLE_NAMES } from '@nxt/data';
import { bagCount, codexPoints, rCollectable, retireView, teamSetStatus, defaultContent, heroAway, heroStatus, isUnlocked, resonanceLevel, resonanceView, shardItem, skinOf, unlockLabel, unreleasedHeroes } from '@nxt/core';
import { gameNow, heroPower, selState, useGame } from '../store';
import { FilterCoin, fmt, JadeButton, Segmented, StoneButton, uiSfx } from '../components/ui';
import { GameIcon } from '../components/GameIcon';
import { TabHud } from '../components/TopHud';
import type { GameIconId } from '../components/GameIcon';
import { RoleBadge } from '../components/RoleBadge';
import { HeroCard } from '../components/HeroCard';
import { useMockSkin } from '../components/skin/mock';
import { heroTier, rarityRank, rarityVar, RARITY_TIERS } from '../rarity';
import type { RarityTier } from '../rarity';
import { RootBack } from '../components/ScreenShell';
import { useAttnMotionOff } from '../attn';
import { ItemIcon } from '../components/ItemIcon';
import { takeRetireRequest } from '../components/HeroCost';
import { RetirePanel } from '../components/retire/RetirePanel';
import './heroes.css';

/** Số tướng có huy hiệu hạng (theo lực chiến, chỉ tướng đã có). */
const TOP_N = 3;
const DEFAULT_SORT: Pick<Filters, 'sort' | 'desc'> = { sort: 'power', desc: true };

type Tab = 'owned' | 'locked';
type SortKey = 'power' | 'level' | 'star' | 'rarity';
/** Icon Sắp xếp bấm vòng theo thứ tự này; nhãn là chữ nhỏ dưới icon. */
const SORT_CYCLE: readonly SortKey[] = ['power', 'level', 'star', 'rarity'];
const SORT_LABEL: Record<SortKey, string> = { power: 'Lực', level: 'Cấp', star: 'Sao', rarity: 'Bậc' };
type RarityFilter = 'all' | RarityTier;

interface Filters { tab: Tab; faction: string; role: string; rarity: RarityFilter; sort: SortKey; desc: boolean }

/** Bộ lọc giữ qua lần mở màn chi tiết rồi quay lại (chỉ trong phiên, không lưu save). */
let lastFilters: Filters = { tab: 'owned', faction: 'all', role: 'all', rarity: 'all', sort: 'power', desc: true };

const FACTIONS = Object.values(content.factions);
const ROLES = Object.keys(ROLE_NAMES).filter(r => heroOrder.some(id => content.heroes[id]!.role === r));
const ORDER_INDEX: Record<string, number> = Object.fromEntries(heroOrder.map((id, i) => [id, i]));

/** Dữ liệu một thẻ, tính một lần theo state.heroes và state.items. */
interface CardData {
  id: string;
  tier: RarityTier;
  owned: boolean;
  level: number;
  star: number;
  starMax: number;
  power: number;
  onField: boolean;
  /** Lên được gì đó (cấp, đột phá, sao, thức tỉnh) hoặc mở được bằng mảnh. */
  ready: boolean;
  shardHave: number;
  shardNeed: number;
  /** Đang đi công tác, đang ở ô Cộng Hưởng (level là cấp theo Năm Trụ), bậc Siêu Việt. */
  away: boolean;
  resonance: boolean;
  transcend: number;
}

function FilterChip({ on, color, onClick, children, testId }: {
  on: boolean; color?: string; onClick: () => void; children: ReactNode; testId?: string;
}) {
  // Màu là biến CSS (màu bậc hoặc màu phe trầm). Đang chọn: nền màu đó, chữ mực; không chọn: chip đá mực, chữ ánh màu.
  const c = color ?? 'var(--color-gold)';
  return (
    <button data-sfx="none" data-testid={testId} onClick={() => { uiSfx(); onClick(); }}
      className="chip shrink-0 px-2 py-0.5 text-[12px] transition-colors active:translate-y-px"
      style={on
        ? { color: 'var(--color-outline)', background: c, boxShadow: 'inset 0 2px 0 color-mix(in srgb, #fff 35%, transparent)' }
        : { color: color ? `color-mix(in srgb, ${color} 62%, var(--color-cream))` : 'var(--color-cream)',
            borderColor: color ? `color-mix(in srgb, ${color} 50%, var(--color-outline))` : undefined }}>
      {children}
    </button>
  );
}

export function Heroes() {
  const state = useGame(selState);
  useMockSkin();
  const go = useGame(s => s.go);
  const openHero = useGame(s => s.openHero);
  const openEquipment = useGame(s => s.openEquipment);
  const openResonance = useGame(s => s.openResonance);
  const openBinhThu = useGame(s => s.openBinhThu);
  const [fl, setFl] = useState<Filters>(lastFilters);
  useEffect(() => { lastFilters = fl; }, [fl]);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setFl(p => ({ ...p, [k]: v }));

  const gc = defaultContent();
  // Tướng chưa ra mắt lúc giờ game không hiện ở tab Chưa có (đã sở hữu do admin tặng thì vẫn hiện).
  const off = unreleasedHeroes(gc, gameNow());
  const offKey = [...off].join(',');
  const order = useMemo(() => heroOrder.filter(id => id in state.heroes || !off.has(id)), [offKey, state.heroes]);

  // Điểm Lục chỉ đổi khi tướng đổi.
  const points = useMemo(() => codexPoints(state, gc), [state.heroes, gc]);
  const equipOpen = isUnlocked('equipment', state, gc);
  const codexOpen = isUnlocked('codex', state, gc);
  // Cộng Hưởng Thiên Thư: nút chỉ hiện khi tính năng mở, kèm số ô đã đặt trên số ô mở.
  const resonanceOpen = isUnlocked(gc.resonance.feature, state, gc);
  // Binh Thư: chấm đỏ khi có bộ đủ 5 tướng chưa nhận thưởng.
  const binhThuDot = useMemo(() => teamSetStatus(state).some(s => s.claimable), [state.heroes, state.codex]);
  const resonance = resonanceOpen ? resonanceView(state, { now: gameNow(), content: gc }) : null;

  // Lực chiến từng tướng, cùng cách tính với màn chi tiết (heroPower: trên sân thì tính cùng đội). Chưa có thì cấp 1, sao khởi điểm.
  const powers = useMemo(() => {
    const out: Record<string, number> = {};
    for (const id of order) out[id] = heroPower(state, id);
    return out;
  }, [order, state.heroes, state.lineups.campaign, state.equipment]);

  // Ba tướng đã có lực chiến cao nhất: huy hiệu hạng trên thẻ.
  const topRank = useMemo(() => {
    const ids = heroOrder.filter(id => id in state.heroes).sort((a, b) => powers[b]! - powers[a]! || ORDER_INDEX[a]! - ORDER_INDEX[b]!);
    return new Map(ids.slice(0, TOP_N).map((id, i) => [id, i + 1]));
  }, [powers]);
  const still = useAttnMotionOff();
  const [sheet, setSheet] = useState(false);
  // Phòng Nhân Sự: chấm khi có mảnh R thừa hay thưởng đủ sao chờ nhận.
  const [retire, setRetire] = useState(false);
  useEffect(() => { if (takeRetireRequest()) setRetire(true); }, []);
  const retireDot = useMemo(() => rCollectable(state, gc).length > 0 || retireView(state, gameNow(), gc).some(r => r.excess > 0), [state.heroes, state.items, state.codex, gc]);

  const onField = useMemo(() => new Set(state.lineups.campaign.map(s => s.heroId)), [state.lineups.campaign]);

  // Trạng thái lên được phụ thuộc cả túi đồ (vàng, kinh nghiệm, mảnh).
  const cards = useMemo(() => {
    const now = gameNow();
    return order.map((id): CardData => {
      const st = heroStatus(state, id, gc, now);
      const owned = id in state.heroes;
      const need = st?.unlockCost[0]?.qty ?? 0;
      const resLv = owned ? resonanceLevel(state, id, gc) : null;
      return {
        id, owned,
        tier: heroTier(content.heroes[id]!, state.heroes[id]),
        level: resLv ?? st?.level ?? 1,
        star: st?.star ?? 1,
        starMax: st?.starMax ?? 5,
        power: powers[id] ?? 0,
        onField: onField.has(id),
        ready: !!st && (owned ? st.canLevel || st.canBreak || st.canStar || st.canAwaken : st.canUnlock),
        shardHave: state.items[shardItem(id)] ?? 0,
        shardNeed: need,
        away: owned && heroAway(state, id),
        resonance: resLv !== null,
        transcend: state.heroes[id]?.transcend ?? 0
      };
    });
  }, [order, state.heroes, state.items, state.expeditions.runs, state.resonance, state.campaign.cleared, powers, onField, gc]);

  const ownedCount = useMemo(() => cards.filter(c => c.owned).length, [cards]);

  const shown = useMemo(() => {
    const list = cards.filter(c => {
      if (c.owned !== (fl.tab === 'owned')) return false;
      const h = content.heroes[c.id]!;
      if (fl.faction !== 'all' && h.faction !== fl.faction) return false;
      if (fl.role !== 'all' && h.role !== fl.role) return false;
      if (fl.rarity !== 'all' && c.tier !== fl.rarity) return false;
      return true;
    });
    const key = (c: CardData) => (fl.sort === 'power' ? c.power : fl.sort === 'level' ? c.level : fl.sort === 'star' ? c.star : rarityRank(c.tier));
    const dir = fl.desc ? -1 : 1;
    // Cùng giá trị thì xếp phụ theo lực chiến giảm dần, rồi theo thứ tự trong heroes.json.
    return list.sort((a, b) => (key(a) - key(b)) * dir || b.power - a.power || ORDER_INDEX[a.id]! - ORDER_INDEX[b.id]!);
  }, [cards, fl]);

  // UR chỉ hiện chip khi danh sách có tướng UR (bậc dữ liệu riêng).
  const tiers = useMemo(() => RARITY_TIERS.filter(t => t !== 'UR' || cards.some(c => c.tier === 'UR')), [cards]);

  const filtered = fl.faction !== 'all' || fl.role !== 'all' || fl.rarity !== 'all';
  // Số bộ lọc trong tấm giấy đang khác mặc định (Chưa có, vai, bậc, chiều xếp). Cách xếp có icon riêng nên không tính.
  const sheetCount = (fl.tab !== 'owned' ? 1 : 0) + (fl.role !== 'all' ? 1 : 0) + (fl.rarity !== 'all' ? 1 : 0) + (fl.desc !== DEFAULT_SORT.desc ? 1 : 0);
  const nextSort = () => set('sort', SORT_CYCLE[(SORT_CYCLE.indexOf(fl.sort) + 1) % SORT_CYCLE.length]!);
  const resFilled = resonance ? resonance.slots.filter(Boolean).length : 0;

  return (
    <div className="dot-grid flex h-full flex-col">
      {/* Tab đáy đã sáng nên không có tiêu đề chữ: đỉnh là TopHud dùng chung (avatar, tên, lực chiến, tiền). */}
      <div className="hhead">
      <TabHud />

      {/* Icon Chức Năng: Kho, Thiên Thư Lục, Binh Thư là icon tròn nhỏ dưới hàng tiền, số nhỏ dưới icon.
          Chưa mở thì icon mờ, title ghi ải mở. Bên trái là số tướng đang xem. */}
      <div className="htop px-3">
        <span className="htop-count" data-testid="heroes-count">
          {fl.tab === 'owned' ? 'Đã có' : 'Chưa có'} <b className="num">{fl.tab === 'owned' ? ownedCount : order.length - ownedCount}</b>/{order.length}
        </span>
        <IconBtn icon="ui_bag" label="Kho" sub={equipOpen ? `${bagCount(state)}/${state.equipBag.cap}` : 'Kho'} brush={!equipOpen} disabled={!equipOpen}
          title={equipOpen ? `Kho ${bagCount(state)}/${state.equipBag.cap}` : unlockLabel('equipment', gc)} onClick={() => openEquipment()} testId="to-equipment" />
        <IconBtn icon="ui_codex" label="Thiên Thư" sub={codexOpen ? fmt(points) : 'Thiên Thư'} brush={!codexOpen} disabled={!codexOpen}
          title={codexOpen ? `Thiên Thư Lục, ${fmt(points)} điểm` : unlockLabel('codex', gc)} onClick={() => go('codex')} testId="to-codex" />
        <IconBtn icon="ui_binhthu" label="Binh Thư" sub="Binh Thư" brush dot={binhThuDot} title="Binh Thư" onClick={openBinhThu} testId="to-binh-thu" />
        <IconBtn disc={<ItemIcon item="tro_cap" size={28} />} label="Nhân Sự" sub="Nhân Sự" brush dot={retireDot} title="Phòng Nhân Sự, phân rã tướng R"
          onClick={() => setRetire(true)} testId="to-retire" />
      </div>

      {/* Cộng Hưởng Thiên Thư: một vạch mảnh trên mép lưới, chạm mở. */}
      {resonance && (
        <button type="button" className="hres mx-3" data-sfx="none" onClick={() => { uiSfx(); openResonance(); }} data-testid="to-resonance"
          title={`${resonance.level > 0 ? `Cấp ${resonance.level}, ` : ''}${resFilled}/${resonance.open} ô`}>
          <span className="hres-l">Cộng Hưởng</span>
          <span className="bar hres-bar" style={{ '--v': resonance.open ? resFilled / resonance.open : 0 } as CSSProperties}><span className="bar-fill" /></span>
          <span className="hres-r num">{resFilled}/{resonance.open} ô{resonance.level > 0 ? `, cấp ${resonance.level}` : ''}</span>
        </button>
      )}
      </div>

      <div className="no-scrollbar flex-1 overflow-y-auto overscroll-contain px-3 pb-3 pt-2" data-testid="heroes-grid">
        {shown.length > 0 ? (
          <div className="grid grid-cols-3 gap-x-2 gap-y-2.5">
            {shown.map(d => (
              <HeroCard key={d.id} heroId={d.id} skin={skinOf(state, d.id)} tier={d.tier} owned={d.owned} level={d.level} star={d.star} starMax={d.starMax}
                power={d.power} onField={d.onField} ready={d.ready} shards={{ have: d.shardHave, need: d.shardNeed }}
                away={d.away} resonance={d.resonance} transcend={d.transcend}
                look="bleed" slim role inLineup={d.onField} topRank={topRank.get(d.id)} living={!still} newTag
                testId={`hero-${d.id}`} onClick={() => openHero(d.id)} />
            ))}
          </div>
        ) : (
          <div className="well mx-auto mt-6 max-w-[300px] px-4 py-5 text-center text-[13px] font-bold text-muted">
            {fl.tab === 'locked' && !filtered ? 'Đã có đủ mọi tướng. Chờ bản sau thêm người mới.'
              : fl.tab === 'owned' && !filtered ? 'Chưa có tướng nào.'
              : 'Không có tướng nào khớp bộ lọc.'}
          </div>
        )}
      </div>

      {/* Hàng đáy: nút Về tròn góc trái (màn gốc phủ kín, không còn thanh tab), icon tròn phe (khung hẹp thì cuộn),
          Lọc và Sắp xếp đứng yên bên phải. */}
      <div className="hbar safe-bottom">
        <RootBack className="hbar-back" />
        <div className="hbar-fac no-scrollbar">
          <IconBtn label="Tất cả" sub="Tất cả" on={fl.faction === 'all'} onClick={() => set('faction', 'all')} testId="filter-faction-all" brush
            disc={<span className="hall" aria-hidden>{FACTIONS.slice(0, 3).map(f => <GameIcon key={f.id} id={`fac_${f.id}` as GameIconId} size={18} label="" />)}</span>} />
          {FACTIONS.map(f => (
            <IconBtn key={f.id} icon={`fac_${f.id}` as GameIconId} label={f.name} sub={f.name} brush on={fl.faction === f.id} title={f.name}
              onClick={() => set('faction', fl.faction === f.id ? 'all' : f.id)} testId={`filter-faction-${f.id}`} />
          ))}
        </div>
        <span className="hbar-sep" aria-hidden />
        <IconBtn icon="ui_filter" label="Lọc" sub="Lọc" brush on={sheetCount > 0} onClick={() => setSheet(true)} testId="heroes-filter-open"
          dot={sheetCount > 0} dotClass="hbar-jade" dotTestId="heroes-filter-count" />
        <IconBtn icon="ui_sort" label="Sắp xếp" sub={SORT_LABEL[fl.sort]} brush onClick={nextSort} testId="heroes-sort-cycle"
          title={`Đang xếp theo ${SORT_LABEL[fl.sort]}, bấm để đổi`} />
      </div>

      {retire && <RetirePanel onClose={() => setRetire(false)} />}
      {sheet && (
        <FilterSheet fl={fl} set={set} tiers={tiers} onClose={() => setSheet(false)} ownedCount={ownedCount} lockedCount={order.length - ownedCount}
          onReset={() => setFl(p => ({ ...p, tab: 'owned', role: 'all', rarity: 'all', desc: DEFAULT_SORT.desc }))} count={sheetCount} shownCount={shown.length} />
      )}
    </div>
  );
}

/** Nút icon tròn (lớp icon-btn của styles.css), bản nhỏ 40px. sub là chữ 10px dưới icon (nhãn hoặc số); brush cho nhãn thư pháp. */
function IconBtn({ icon, disc, label, sub, brush, on, dot, dotClass, dotTestId, disabled, title, onClick, testId }: {
  icon?: GameIconId; disc?: ReactNode; label: string; sub: string; brush?: boolean; on?: boolean; dot?: boolean; dotClass?: string; dotTestId?: string;
  disabled?: boolean; title?: string; onClick: () => void; testId?: string;
}) {
  return (
    <button type="button" data-sfx="none" className={`icon-btn icon-btn-sm hib${on ? ' is-on' : ''}`} aria-pressed={on} aria-label={label} title={title ?? label}
      disabled={disabled} onClick={() => { uiSfx(); onClick(); }} data-testid={testId}>
      <span className="icon-btn-disc">{disc ?? (icon && <GameIcon id={icon} size={28} label={label} />)}</span>
      <span className={`icon-btn-label hib-sub${brush ? '' : ' is-num'}`}>{sub}</span>
      {dot && <span className={`hib-dot ${dotClass ?? ''}`} data-testid={dotTestId} />}
    </button>
  );
}

/** Tấm giấy trượt từ đáy: Đã có hay Chưa có, vai trò, bậc, sắp xếp. Đổi là áp ngay (lưới phía sau đổi theo), Xong hoặc chạm nền để đóng. */
function FilterSheet({ fl, set, tiers, onClose, onReset, count, shownCount, ownedCount, lockedCount }: {
  fl: Filters; set: <K extends keyof Filters>(k: K, v: Filters[K]) => void; tiers: readonly RarityTier[];
  onClose: () => void; onReset: () => void; count: number; shownCount: number; ownedCount: number; lockedCount: number;
}) {
  const [out, setOut] = useState(false);
  const close = () => setOut(true);
  return (
    <div className={`hsheet-veil ${out ? 'is-out' : ''}`} onClick={close} data-testid="heroes-filter-sheet"
      onAnimationEnd={e => { if (out && e.target === e.currentTarget) onClose(); }}>
      <div className="hsheet paper" onClick={e => e.stopPropagation()}>
        <div className="mb-1 flex items-baseline justify-between">
          <span className="hsheet-title">Lọc tướng</span>
          <span className="num text-[12px] font-bold text-muted">{shownCount} tướng khớp</span>
        </div>

        <div className="hsheet-label">Tướng</div>
        <Segmented<Tab> value={fl.tab} onChange={v => set('tab', v)} testId={v => `heroes-tab-${v}`}
          options={[
            { value: 'owned', label: <span className="px-1">Đã có <span className="num text-[12px] opacity-75">{ownedCount}</span></span> },
            { value: 'locked', label: <span className="px-1">Chưa có <span className="num text-[12px] opacity-75">{lockedCount}</span></span> }
          ]} />

        <div className="hsheet-label">Vai trò</div>
        <div className="flex flex-wrap gap-1.5">
          <FilterChip on={fl.role === 'all'} onClick={() => set('role', 'all')} testId="filter-role-all">Mọi vai</FilterChip>
          {ROLES.map(r => (
            <FilterChip key={r} on={fl.role === r} onClick={() => set('role', r)} testId={`filter-role-${r}`}>
              <span className="inline-flex items-center gap-1"><RoleBadge role={r} size={16} plain />{ROLE_NAMES[r]}</span>
            </FilterChip>
          ))}
        </div>

        <div className="hsheet-label">Bậc</div>
        <div className="flex flex-wrap gap-1.5">
          <FilterCoin on={fl.rarity === 'all'} onClick={() => set('rarity', 'all')} data-testid="filter-rarity-all">Mọi</FilterCoin>
          {tiers.map(t => (
            <FilterCoin key={t} on={fl.rarity === t} rarColor={rarityVar(t)} onClick={() => set('rarity', t)} data-testid={`filter-rarity-${t}`}>{t}</FilterCoin>
          ))}
        </div>

        <div className="hsheet-label">Sắp xếp</div>
        <div className="flex items-center gap-1.5">
          <Segmented<SortKey> value={fl.sort} onChange={v => set('sort', v)} testId={v => `sort-${v}`}
            options={[{ value: 'power', label: 'Lực' }, { value: 'level', label: 'Cấp' }, { value: 'star', label: 'Sao' }, { value: 'rarity', label: 'Bậc' }]} />
          <StoneButton size="sm" data-testid="sort-dir" onClick={() => set('desc', !fl.desc)}>{fl.desc ? 'Giảm' : 'Tăng'}</StoneButton>
        </div>

        <div className="mt-4 flex gap-2">
          <StoneButton className="flex-1" data-testid="heroes-filter-reset" disabled={count === 0} onClick={onReset}>Bỏ lọc</StoneButton>
          <JadeButton className="flex-[2]" data-testid="heroes-filter-done" onClick={close}>Xong</JadeButton>
        </div>
      </div>
    </div>
  );
}
