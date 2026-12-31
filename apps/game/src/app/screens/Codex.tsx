// Thiên Thư Lục: điểm Lục, mốc thưởng (claim_codex), danh sách tướng theo phe,
// trang tiểu sử (heroTextOf của @nxt/data, câu thoại HERO_BARKS của story), thống kê. Mở bằng go('codex'); về bằng go('heroes').
// Dữ liệu: codexPoints, codexRate, codexMilestones, heroCodexPoints của @nxt/core. Không giữ số liệu cân bằng ở đây.
// Câu thoại "đã nghe": state.story.seen có id bark:<heroId>:<kind>:<index>. Chưa chỗ nào ghi id này (phase sau gắn vào trận).
// Hàng bậc UR, SSR, SR, R mang số đã ghi danh trên tổng, bấm để lọc theo bậc (bấm lại bỏ lọc);
// trong mỗi phe tướng xếp bậc cao trước (UR trên SSR), cùng bậc giữ thứ tự heroes.json.
// Mở trang tướng gửi client_event codex_viewed kèm heroId.
// Tướng chưa ra mắt (isReleased của @nxt/core theo gameNow) đứng cuối phe thành ô "Sắp ra
// mắt": khung bậc, bóng đen (chân dung lọc tối, chưa có art thì hình bóng chung vẽ SVG), tên, ngày ra mắt. Không tính vào tổng
// ghi danh. Bấm mở bản rút gọn (tên, phe, vai, ngày), không có tiểu sử, thoại, nút Xem tướng, không gửi codex_viewed.
// data-testid: codex-soon-<id>, codex-soon-page, codex-soon-close.
// Nút "Sổ truyện" ở tiêu đề mở lớp phủ StoryBook (xem lại cảnh cốt truyện đã qua). Trang tướng đã sở hữu có panel Thân mật
// (components/intimacy/IntimacyPanel.tsx); ô thống kê là Trận thắng cùng sếp (intimacyView.wins) và Thân mật (tên bậc, điểm).
// data-testid: codex-storybook-open, codex-stat-wins, codex-stat-intimacy.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { codexMilestones, codexPoints, codexRate, defaultContent, heroCodexPoints, intimacyView } from '@nxt/core';
import type { CodexMilestoneStatus, HeroState } from '@nxt/core';
import { content, heroOrder, heroTextOf, intimacyData, ROLE_NAMES } from '@nxt/data';
import { HERO_BARKS } from '../../story';
import type { BarkKind } from '../../story';
import { gameNow, selState, useGame } from '../store';
import { ScreenShell } from '../components/ScreenShell';
import { Bar, Button, Panel, Pill, Toast, fmt, uiSfx, FitText } from '../components/ui';
import type { RarityTier } from '../rarity';
import { StarRow } from '../components/StarRow';
import type { ToastHandle } from '../components/ui';
import { HeroCard } from '../components/HeroCard';
import { heroTier, rarityRank, rarityVar, RARITY_TIERS } from '../rarity';
import { ItemIcon } from '../components/ItemIcon';
import { GameIcon } from '../components/GameIcon';
import type { GameIconId } from '../components/GameIcon';
import { headStyle, useHeadArt } from '../components/Portrait';
import { assetUrl } from '../../assets/url';
import { pendingRelease, vnDay, vnTime } from './releaseUi';
import { StoryBook } from './StoryBook';
import { IntimacyPanel } from '../components/intimacy/IntimacyPanel';
import './codex.css';

const BARK_KINDS: { kind: BarkKind; label: string }[] = [
  { kind: 'enter', label: 'Vào trận' },
  { kind: 'ult', label: 'Tuyệt kỹ' },
  { kind: 'down', label: 'Bị hạ' },
  { kind: 'win', label: 'Thắng' },
  { kind: 'gacha', label: 'Chiêu mộ' },
  { kind: 'upgrade', label: 'Nâng cấp' }
];

const barkSeenId = (heroId: string, kind: BarkKind, index: number) => `bark:${heroId}:${kind}:${index}`;

/** Bậc từ cao xuống thấp cho hàng lọc. */
const TIERS_DESC = [...RARITY_TIERS].reverse();
const ORDER_INDEX: Record<string, number> = Object.fromEntries(heroOrder.map((id, i) => [id, i]));

export function Codex() {
  const state = useGame(selState);
  const dispatch = useGame(s => s.dispatch);
  const showReward = useGame(s => s.showReward);
  const toast = useRef<ToastHandle>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<RarityTier | 'all'>('all');
  const [soonId, setSoonId] = useState<string | null>(null);
  const [book, setBook] = useState(false);
  // Tướng chưa ra mắt lúc mở màn: id tới mốc ra mắt (ms).
  const soon = useMemo(() => {
    const now = gameNow();
    const out = new Map<string, number>();
    for (const id of heroOrder) { const at = pendingRelease('hero', id, now); if (at !== null) out.set(id, at); }
    return out;
  }, []);

  const game = defaultContent();
  const prog = game.progression;
  const points = useMemo(() => codexPoints(state, game), [state.heroes]); // eslint-disable-line react-hooks/exhaustive-deps
  const rate = codexRate(points, prog);
  const milestones = useMemo(() => codexMilestones(state, game), [state.heroes, state.codex]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tiến độ tới mốc kế (tính từ mốc trước). Qua hết mốc thì thanh đầy.
  const nextIdx = milestones.findIndex(m => points < m.points);
  const next = nextIdx >= 0 ? milestones[nextIdx]! : null;
  const prevPts = nextIdx > 0 ? milestones[nextIdx - 1]!.points : 0;
  const progress = next ? (points - prevPts) / (next.points - prevPts) : 1;

  // Mở trang một tướng báo client_event codex_viewed (bước Nhập Môn "Xem {hero} trong Thiên Thư Lục"), mỗi tướng một lần
  // mỗi lần vào màn để không gửi lệnh lặp.
  const viewed = useRef(new Set<string>());
  const openPage = (id: string) => {
    if (soon.has(id)) { setSoonId(id); return; }
    setOpenId(id);
    if (viewed.current.has(id)) return;
    viewed.current.add(id);
    dispatch({ kind: 'client_event', event: 'codex_viewed', heroId: id });
  };

  const claim = (m: CodexMilestoneStatus) => {
    const r = dispatch({ kind: 'claim_codex', milestone: m.index });
    if (r.ok) showReward(r.result.reward);
    else toast.current?.show(r.error);
  };

  // Mỗi phe: bậc cao trước (UR, SSR, SR, R), cùng bậc theo thứ tự heroes.json, tướng sắp ra mắt đứng cuối; lọc bậc thì bỏ phe
  // không còn tướng.
  const groups = useMemo(() => Object.values(content.factions).map(f => ({
    faction: f,
    heroes: heroOrder
      .filter(id => content.heroes[id]?.faction === f.id && (tierFilter === 'all' || content.heroes[id]!.rarity === tierFilter))
      .sort((a, b) => Number(soon.has(a)) - Number(soon.has(b))
        || rarityRank(content.heroes[b]!.rarity) - rarityRank(content.heroes[a]!.rarity) || ORDER_INDEX[a]! - ORDER_INDEX[b]!)
  })).filter(g => g.heroes.length > 0), [tierFilter, soon]);
  const tierCounts = useMemo(() => TIERS_DESC.map(t => {
    const ids = heroOrder.filter(id => content.heroes[id]?.rarity === t && !soon.has(id));
    return { tier: t, total: ids.length, owned: ids.filter(id => state.heroes[id]).length };
  }).filter(c => c.total > 0), [state.heroes, soon]);

  const ownedCount = Object.keys(state.heroes).filter(id => content.heroes[id]).length;
  const listed = heroOrder.length - soon.size;
  const maxRate = Math.round(prog.codex.maxBonus * 100);

  return (
    // Khung màn con; mở từ màn Tướng nên Về quay lại Tướng (nút Về tròn ở đáy thay codex-back).
    <ScreenShell testId="codex" title="Thiên Thư Lục" backTo="heroes" scroll={false}
      right={<Button tone="ngoc" size="sm" onClick={() => setBook(true)} data-testid="codex-storybook-open">Sổ truyện</Button>}>

      <div className="no-scrollbar flex-1 space-y-3 overflow-y-auto px-3 pb-4">
        {/* Điểm và bonus */}
        <Panel tone="gold" className="p-3">
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="text-[11px] font-extrabold uppercase text-muted">Điểm Lục</div>
              <div className="font-display sticker num text-4xl leading-none text-gold" data-testid="codex-points">{fmt(points)}</div>
            </div>
            <div className="text-right text-[11px] text-muted">
              <div>Đã ghi danh <b className="text-cream">{ownedCount}</b> trên {listed} tướng</div>
              <div>{next ? <>Mốc kế: <b className="num text-gold">{fmt(next.points)}</b></> : 'Đã qua hết mốc'}</div>
            </div>
          </div>
          <Bar value={progress} kind="gold" className="mt-2 h-3" />
          <div className="mt-1 flex justify-between text-[10px] text-muted num">
            <span>{fmt(prevPts)}</span>
            <span>{next ? `còn ${fmt(next.points - points)} điểm` : 'Thiên Thư đã kín trang'}</span>
            <span>{next ? fmt(next.points) : ''}</span>
          </div>
          <div className="mt-2 rounded-xl border-2 border-line bg-ink/60 px-2 py-1.5 text-center text-[13px] font-extrabold">
            Toàn bộ tướng <span className="text-ngoc">+{Math.round(rate * 100)}%</span> Máu và Công
            <span className="block text-[10px] font-normal text-muted">
              {rate >= prog.codex.maxBonus ? 'Đã đạt mức tối đa, Thiên Thư không phát thêm nữa' : `Mỗi 100 điểm thêm ${Math.round(prog.codex.bonusPer100 * 100)}%, tối đa ${maxRate}%`}
            </span>
          </div>
        </Panel>

        {/* Mốc thưởng */}
        <Panel title="Mốc thưởng" className="px-0 pb-2">
          <MilestoneStrip milestones={milestones} points={points} onClaim={claim} />
        </Panel>

        {/* Hàng bậc: số đã ghi danh mỗi bậc, bấm để lọc */}
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${tierCounts.length}, minmax(0, 1fr))` }} data-testid="codex-tiers">
          {tierCounts.map(c => {
            const on = tierFilter === c.tier;
            return (
              <button key={c.tier} type="button" data-sfx="none" data-testid={`codex-tier-${c.tier}`} aria-pressed={on}
                onClick={() => { uiSfx(); setTierFilter(on ? 'all' : c.tier); }}
                className={`codex-tier codex-tier-${c.tier.toLowerCase()} ${on ? 'is-on' : ''} ${tierFilter !== 'all' && !on ? 'is-off' : ''}`}
                style={{ '--rc': rarityVar(c.tier) } as CSSProperties}>
                <span className="codex-tier-t">{c.tier}</span>
                <span className="codex-tier-n num"><b>{c.owned}</b>/{c.total}</span>
              </button>
            );
          })}
        </div>

        {/* Tướng theo phe */}
        {groups.map(g => (
          <section key={g.faction.id}>
            <div className="mb-1.5 flex items-center gap-2">
              <h2 className="title-brush text-lg" style={{ color: `var(--color-${g.faction.id})` }}>{g.faction.name}</h2>
              <div className="h-[3px] flex-1 rounded-full" style={{ background: `color-mix(in srgb, var(--color-${g.faction.id}) 40%, transparent)` }} />
              <span className="text-[11px] text-muted num">
                {g.heroes.filter(id => state.heroes[id]).length}/{g.heroes.filter(id => !soon.has(id)).length}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {g.heroes.map(id => soon.has(id)
                ? <SoonCard key={id} heroId={id} at={soon.get(id)!} onOpen={() => openPage(id)} />
                : <CodexCard key={id} heroId={id} hero={state.heroes[id]} onOpen={() => openPage(id)} />)}
            </div>
          </section>
        ))}
      </div>

      {soonId && <SoonPage heroId={soonId} at={soon.get(soonId)!} onClose={() => setSoonId(null)} />}
      {openId && <HeroPage heroId={openId} hero={state.heroes[openId]} seen={state.story.seen} onClose={() => setOpenId(null)} />}
      {book && <StoryBook onClose={() => setBook(false)} />}
      <Toast ref={toast} />
    </ScreenShell>
  );
}

// Dải mốc thưởng

function MilestoneStrip({ milestones, points, onClaim }: {
  milestones: CodexMilestoneStatus[]; points: number; onClaim: (m: CodexMilestoneStatus) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Lần đầu mở: cuộn tới mốc nhận được đầu tiên, hoặc mốc chưa nhận đầu tiên.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let i = milestones.findIndex(m => m.claimable);
    if (i < 0) i = Math.max(0, milestones.findIndex(m => !m.claimed));
    const target = el.children[i] as HTMLElement | undefined;
    if (target) el.scrollLeft = Math.max(0, target.offsetLeft - 12);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={ref} className="no-scrollbar flex gap-2 overflow-x-auto px-3 pb-1 pt-1" data-testid="codex-milestones">
      {milestones.map(m => {
        const reached = points >= m.points;
        return (
          <div key={m.index}
            className={`flex w-[104px] shrink-0 flex-col items-center gap-1.5 rounded-xl border-[3px] p-1.5 ${m.claimable ? 'border-gold' : 'border-outline'} ${m.claimed ? 'opacity-60' : ''}`}
            style={{
              background: reached ? 'linear-gradient(180deg, color-mix(in srgb, var(--color-gold) 16%, var(--color-panel)), var(--color-panel) 70%)' : 'var(--color-panel)',
              boxShadow: m.claimable ? '0 0 0 2px var(--color-gold-deep), 0 3px 0 var(--color-outline)' : '0 3px 0 var(--color-outline)'
            }}
            data-testid={`codex-milestone-${m.index}`}>
            <div className={`num text-sm font-extrabold ${reached ? 'text-gold' : 'text-muted'}`}>{fmt(m.points)} điểm</div>
            <div className="flex min-h-10 flex-wrap justify-center gap-1">
              {m.reward.map(r => <ItemIcon key={r.item} item={r.item} qty={r.qty} size={40} showQty />)}
            </div>
            {m.claimed
              ? <div className="py-1 text-[12px] font-extrabold text-win">Đã nhận</div>
              : m.claimable
                ? <Button tone="gold" size="sm" sfx="reward" block onClick={() => onClaim(m)} data-testid={`codex-claim-${m.index}`}>Nhận</Button>
                : <Button tone="dark" size="sm" block disabled>Chưa đủ</Button>}
          </div>
        );
      })}
    </div>
  );
}

// Thẻ tướng

/** Thẻ tướng trong Thiên Thư Lục: HeroCard cỡ lưới, dưới ảnh là điểm Lục đóng góp (và nhãn Tỉnh khi đã thức tỉnh). */
function CodexCard({ heroId, hero, onOpen }: { heroId: string; hero: HeroState | undefined; onOpen: () => void }) {
  const def = content.heroes[heroId]!;
  const prog = defaultContent().progression;
  const pts = hero ? heroCodexPoints(def.rarity, hero, prog) : 0;
  return (
    <HeroCard heroId={heroId} tier={heroTier(def, hero)} owned={!!hero} star={hero?.star} starMax={hero ? prog.starMax[def.rarity] : undefined}
      transcend={hero?.transcend} testId={`codex-hero-${heroId}`} onClick={onOpen}
      badge={hero ? <>{hero.awakened && <span className="text-son">Tỉnh </span>}<span className="text-ngoc">+{fmt(pts)} Lục</span></> : 'Chưa có'} />
  );
}

// Tướng sắp ra mắt

/** Bóng đen: chân dung lọc tối khi tướng đã có art đầu, chưa có thì hình bóng chung. Không nạp ảnh thẻ (tranh có nền). */
function SoonShade({ heroId }: { heroId: string }) {
  const art = useHeadArt(heroId);
  return (
    <span className="codex-shade" aria-hidden>
      {art
        ? <span className="portrait-img codex-shade-head" style={headStyle(art, heroId, false)} />
        : art === null && <ShadeFigure />}
    </span>
  );
}

/** Hình bóng chung cho tướng chưa có art: dáng chibi đầu to, búi tóc, áo choàng, đứng ngược sáng. */
function ShadeFigure() {
  return (
    <svg className="codex-shade-fig" viewBox="0 0 100 140" preserveAspectRatio="xMidYMax meet">
      <ellipse cx="50" cy="17" rx="7.5" ry="6.5" />
      <rect x="37" y="15" width="26" height="3" rx="1.5" />
      <circle cx="50" cy="46" r="24" />
      <rect x="43" y="64" width="14" height="12" />
      <path d="M8 140 C10 102 24 76 50 73 C76 76 90 102 92 140 Z" />
      <ellipse cx="17" cy="104" rx="8" ry="16" transform="rotate(20 17 104)" />
      <ellipse cx="83" cy="104" rx="8" ry="16" transform="rotate(-20 83 104)" />
    </svg>
  );
}

/** Ô "Sắp ra mắt": khung bậc như HeroCard cỡ lưới, ô ảnh là bóng đen, dải "Sắp ra mắt", tên, ngày ra mắt. */
function SoonCard({ heroId, at, onOpen, className = '', date = true }: { heroId: string; at: number; onOpen?: () => void; className?: string; date?: boolean }) {
  const def = content.heroes[heroId]!;
  const tier = def.rarity;
  const nameFs = Math.max(7, Math.min(11, 100 / Math.max(def.name.length, 1)));
  const style = { '--rc': rarityVar(tier), '--fcol': `var(--color-${def.faction})`, '--name-fs': `${nameFs}cqw` } as CSSProperties;
  const body = (
    <>
      <span className="hcard-face">
        <span className="hcard-win"><SoonShade heroId={heroId} /></span>
        <img className="hcard-frame" src={assetUrl(`/ui/cards/frame_${tier.toLowerCase()}.webp`)} alt="" draggable={false} decoding="async" />
        <span className="hcard-tier">{tier}</span>
        <span className="hcard-fac"><GameIcon id={`fac_${def.faction}` as GameIconId} size={20} label="" /></span>
        <span className="codex-soon-tag">Sắp ra mắt</span>
        <span className="hcard-name"><FitText ratio={0.85} floor={0}>{def.name}</FitText></span>
      </span>
      {date && <span className="codex-soon-date num">Mở {vnDay(at)}</span>}
    </>
  );
  const cls = `hcard hcard-grid hcard-${tier.toLowerCase()} is-locked codex-soon ${className}`;
  return onOpen
    ? <button type="button" className={cls} style={style} onClick={onOpen} data-testid={`codex-soon-${heroId}`}
        aria-label={`${def.name}, sắp ra mắt ngày ${vnDay(at)}`}>{body}</button>
    : <div className={cls} style={style}>{body}</div>;
}

/** Trang rút gọn của tướng sắp ra mắt: bóng đen, tên, phe, bậc, vai, ngày giờ ra mắt. */
function SoonPage({ heroId, at, onClose }: { heroId: string; at: number; onClose: () => void }) {
  const def = content.heroes[heroId]!;
  const faction = content.factions[def.faction]!;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="night-bg absolute inset-0 z-20 flex animate-pop-in flex-col" data-testid="codex-soon-page">
      <div className="no-scrollbar safe-top flex-1 space-y-3 overflow-y-auto px-3 pb-3 pt-2">
        <Panel className="p-3" style={{ '--rim': `var(--color-${faction.id})` } as CSSProperties}>
          <div className="flex gap-3">
            <SoonCard heroId={heroId} at={at} className="w-28 shrink-0" date={false} />
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-extrabold text-son">Sắp ra mắt</div>
              <h2 className="font-display sticker text-3xl leading-tight">{def.name}</h2>
              <div className="mt-1 flex flex-wrap gap-1">
                <Pill color={`var(--color-${faction.id})`}>{faction.name}</Pill>
                <Pill color={rarityVar(def.rarity)}>{def.rarity}</Pill>
                <Pill>{ROLE_NAMES[def.role] ?? def.role}</Pill>
              </div>
              <div className="well mt-2 rounded-xl px-2 py-1.5" data-testid="codex-soon-when">
                <div className="text-[11px] font-extrabold text-muted">Ra mắt</div>
                <div className="num text-[15px] font-extrabold text-gold">{vnTime(at)} ngày {vnDay(at, true)}</div>
              </div>
            </div>
          </div>
        </Panel>
        <Panel title="Thiên Thư" className="p-3 pt-6">
          <p className="text-[13px] leading-snug">Trang này Thiên Thư mới chép được cái tên, phần còn lại mực chưa khô.</p>
          <p className="mt-1.5 text-[13px] leading-snug text-muted">Tới ngày ra mắt, vị này vào hồ chiêu mộ, cửa hàng mảnh và được ghi danh vào Lục như mọi tướng khác.</p>
        </Panel>
      </div>
      <div className="safe-bottom flex gap-2 border-t-[3px] border-outline bg-panel/90 px-3 py-2">
        <Button className="flex-1" sfx="back" onClick={onClose} data-testid="codex-soon-close">Đóng</Button>
      </div>
    </div>
  );
}

// Trang tiểu sử

function HeroPage({ heroId, hero, seen, onClose }: { heroId: string; hero: HeroState | undefined; seen: readonly string[]; onClose: () => void }) {
  const openHero = useGame(s => s.openHero);
  const state = useGame(selState);
  const def = content.heroes[heroId]!;
  const faction = content.factions[def.faction]!;
  const prog = defaultContent().progression;
  const text = heroTextOf(heroId);
  const barks = HERO_BARKS[heroId];
  const seenSet = useMemo(() => new Set(seen), [seen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const itm = hero ? intimacyView(state, heroId, gameNow(), defaultContent()) : null;

  let heard = 0, total = 0;
  if (barks) for (const { kind } of BARK_KINDS) (barks[kind] ?? []).forEach((_, i) => { total++; if (seenSet.has(barkSeenId(heroId, kind, i))) heard++; });

  return (
    <div className="night-bg absolute inset-0 z-20 flex animate-pop-in flex-col" data-testid="codex-page">
      <div className="no-scrollbar safe-top flex-1 space-y-3 overflow-y-auto px-3 pb-3">
        <Panel className="p-3" style={{ '--rim': `var(--color-${faction.id})` } as CSSProperties}>
          <div className="flex gap-3">
            <HeroCard heroId={heroId} tier={heroTier(def, hero)} owned={!!hero} transcend={hero?.transcend} className="w-28 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-extrabold text-muted">{def.title}</div>
              <h2 className="font-display sticker text-3xl leading-tight">{def.name}</h2>
              <div className="mt-1 flex flex-wrap gap-1">
                <Pill color={`var(--color-${faction.id})`}>{faction.name}</Pill>
                <Pill color={rarityVar(heroTier(def, hero))}>{heroTier(def, hero)}</Pill>
                <Pill>{ROLE_NAMES[def.role] ?? def.role}</Pill>
              </div>
              <div className="mt-1.5">
                {hero
                  ? <StarRow star={hero.star} max={prog.starMax[def.rarity]} size={16} />
                  : <span className="text-[12px] font-extrabold text-muted">Chưa có trong đội</span>}
              </div>
              {hero?.awakened && text.awakenTitle && (
                <div className="mt-1 text-[12px] font-extrabold text-son">Thức tỉnh: {text.awakenTitle}</div>
              )}
            </div>
          </div>
          {def.quote && (
            <div className="mt-3 rounded-xl border-2 border-line bg-ink/60 px-3 py-2 text-[13px] italic">"{def.quote}"</div>
          )}
        </Panel>

        <Panel title="Tiểu sử" className="p-3 pt-6">
          {text.bio.length > 0
            ? <div className="space-y-1.5 text-[13px] leading-snug">{text.bio.map((s, i) => <p key={i}>{s}</p>)}</div>
            : <p className="text-[13px] text-muted">Tiểu sử đang được Thiên Thư ghi chép. Quan chép sử xin khất vài hôm.</p>}
        </Panel>

        <Panel title="Câu thoại" className="p-3 pt-6">
          {barks ? (
            <>
              <div className="mb-2 text-right text-[11px] text-muted num">Đã nghe {heard}/{total}</div>
              <div className="space-y-2">
                {BARK_KINDS.map(({ kind, label }) => (
                  <div key={kind}>
                    <div className="mb-0.5 text-[11px] font-extrabold uppercase text-gold">{label}</div>
                    <ul className="space-y-1">
                      {(barks[kind] ?? []).map((line, i) => {
                        const ok = seenSet.has(barkSeenId(heroId, kind, i));
                        return (
                          <li key={i} className={`rounded-lg border-2 border-line px-2 py-1 text-[12px] ${ok ? 'bg-ink/60' : 'bg-ink/30 text-muted'}`}>
                            {ok ? line : <span className="flex justify-between gap-2"><span className="tracking-widest">???</span><span className="text-[10px]">Chưa nghe</span></span>}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-[13px] text-muted">Tướng này còn đang tập thoại trước gương.</p>
          )}
        </Panel>

        {hero && (
          <Panel title="Thân mật" className="p-3 pt-6">
            <IntimacyPanel heroId={heroId} />
          </Panel>
        )}

        <Panel title="Thống kê" className="p-3 pt-6">
          <div className="grid grid-cols-2 gap-2 text-[12px]">
            <div className="well rounded-xl px-2 py-1.5" data-testid="codex-stat-wins">
              <div className="text-muted">Trận thắng cùng sếp</div>
              {itm
                ? <div className="num text-[15px] font-extrabold text-gold">{fmt(itm.wins)}</div>
                : <div className="text-[11px] font-extrabold text-muted">Chưa về đội, chưa thắng trận nào</div>}
            </div>
            <div className="well rounded-xl px-2 py-1.5" data-testid="codex-stat-intimacy">
              <div className="text-muted">Thân mật</div>
              {itm
                ? <div className="text-[13px] font-extrabold text-son">{intimacyData.names[itm.level]} <span className="num text-[11px] text-muted">{fmt(itm.exp)} điểm</span></div>
                : <div className="text-[11px] font-extrabold text-muted">Người lạ, chưa quen biết</div>}
            </div>
          </div>
        </Panel>
      </div>

      <div className="safe-bottom flex gap-2 border-t-[3px] border-outline bg-panel/90 px-3 py-2">
        <Button tone="ngoc" className="flex-1" onClick={() => openHero(heroId)} data-testid="codex-open-hero">Xem tướng</Button>
        <Button className="flex-1" sfx="back" onClick={onClose} data-testid="codex-close">Đóng</Button>
      </div>
    </div>
  );
}
