// Màn Xếp trận. đợt C (19): xếp ngay trên sân. Nửa trên là sân xem trước
// (BattlePreview của battle/preview vẽ con rối đứng đúng ô, địch mờ), chữ mờ Trước, Giữa, Sau và nhãn cấp
// dưới chân đặt bằng cellCenter; thanh kéo co ngay dưới sân; nửa dưới một hàng thẻ ngang cuộn; hàng đáy Tự xếp, Lưu (icon) và
// Vào trận (nút chữ duy nhất). Đặt tướng: chạm thẻ rồi chạm ô (pickCell), kéo thẻ lên sân, kéo con rối sang ô khác hay xuống hàng
// thẻ để gỡ. Lệnh core place, remove, set_lineup giữ nguyên.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { activeBonds, activeFormations, BOND_RAGE, checkLineup, counterReport, isMelee, lineupAdvice, MAX_ON_FIELD, ruleBans, synergyRows, teamPower, validateLineup } from '@nxt/sim';
import type { BondDef, Bonus, ComboDef, FormationDef, HeroDef, LineupAdvice, LineupRule } from '@nxt/sim';
import { arenaData, comboList, comboRules, content, dayRuleAt, dormData, heroOrder, MAX_STAGE, positionHint, ROLE_NAMES, STAT_NAMES, stageDef, towerFloorOf } from '@nxt/data';
import { bossView, defaultContent, gateView, heroAway, lineupOf, mealError, resonanceLevel, SAVED_TEAMS, savedTeamsOf, skinOf, teamPetPower, TEAM_NAME_MAX, endlessView, towerView, unreleasedHeroes } from '@nxt/core';
import type { LineupKey, Slot, TowerTrackView } from '@nxt/core';
import { encodeTeam, MULTI_KEYS, multiSlots } from '@nxt/core';
import { gameNow, heroPower, levelsOf, lineupInput, selState, useGame } from '../store';
import { Button, Modal, Panel, Portrait, short, Toast, TopBar, uiSfx, FitText } from '../components/ui';
import { HeroPortraitFrame } from '../components/HeroFrame';
import { ShareToChat, teamAttach } from '../components/chat/share';
import { HeroCard } from '../components/HeroCard';
import { RoleBadge } from '../components/RoleBadge';
import { PowerNumber } from '../components/PowerNumber';
import { PetSlot } from '../components/pet/PetSlot';
import { GameIcon } from '../components/GameIcon';
import type { ToastHandle } from '../components/ui';
import { RootBack } from '../components/ScreenShell';
import { TabHud } from '../components/TopHud';
import { useMotionOff } from '../components/motion';
import { heroTier, rarityRank, rarityVar } from '../rarity';
import { tutorialEvent } from '../../story';
import { PowerTug } from '../components/PowerTug';
import './formation.css';
import { assetUrl } from '../../assets/url';
import { useHeroDrag } from './formationDrag';
import { TransferSheet } from '../components/TransferSheet';
import { effectsText } from '../components/skillText';
import type { DragSource, DropTarget } from './formationDrag';
import { BACK_FIRST, FRONT_FIRST, smartLineup, smartTeams } from './formationAuto';
import { createBattlePreview } from '../../battle/preview';
import type { BattlePreview, PreviewOptions, PreviewUnit } from '../../battle/preview';
import { hasGlow } from '../../battle/vfx/glowLook';
import { heroGlowLook } from '../components/HeroIdle';
import { t } from '../../i18n';
import { ItemIcon } from '../components/ItemIcon';
import { PasteTeam } from '../components/team/PasteTeam';
import { clearPendingTeam, copyText, heroNames, peekPendingTeam } from '../components/team/teamPlan';
import type { TeamPlan } from '../components/team/teamPlan';
import { formationNameOf } from '../components/team/TeamLook';
import '../components/multi/multi.css';
import { teamCard } from '../components/team/teamCard';
import { ShareCardSheet } from '../components/ShareCardSheet';

const bonusText = (b: Bonus) => `${STAT_NAMES[b.stat]} +${Math.round(b.value * 100)}%`;
/** Chữ cộng của duyên: chỉ số, cộng hồi máu nhận vào (Mùa 2, duyên Cung Trăng). */
const bondText = (b: BondDef) => [...b.bonus.map(bonusText), ...(b.healTaken ? [`Hồi máu nhận +${Math.round(b.healTaken * 100)}%`] : [])].join(', ');
const ROWS = ['Trước', 'Giữa', 'Sau'];
/** Nhãn vị trí trên thẻ đã ra sân: "Trước 1", "Giữa 2". */
const cellName = (cell: number) => `${ROWS[Math.floor(cell / 3)]} ${(cell % 3) + 1}`;
const ADVICE_TAG: Record<LineupAdvice['level'], { label: string; cls: string }> = {
  warn: { label: 'Cần sửa', cls: 'bg-son text-cream' },
  tip: { label: 'Gợi ý', cls: 'bg-gold text-outline' },
  good: { label: 'Chuẩn', cls: 'bg-ngoc text-outline' }
};

/** Tên ngắn của một luật đội hình cho khung Luật (câu báo lỗi lấy từ checkLineup). */
function ruleLabel(r: LineupRule): string {
  const faction = (id: string) => content.factions[id]?.name ?? id;
  switch (r.kind) {
    case 'requireFormation': return `Xếp đúng ${content.formations.find(f => f.id === r.id)?.name ?? r.id}`;
    case 'banRole': return `Cấm tướng ${ROLE_NAMES[r.role]?.toLowerCase() ?? r.role}`;
    case 'banFaction': return `Cấm tướng phe ${faction(r.faction)}`;
    case 'maxHeroes': return `Tối đa ${r.n} tướng`;
    case 'onlyFaction': return `Chỉ dùng tướng phe ${faction(r.faction)}`;
  }
}

/** Luật đầu tiên cấm tướng def (banRole, banFaction, onlyFaction), không có thì null. */
const banOf = (rules: readonly LineupRule[], def: HeroDef) => rules.find(r => ruleBans(r, def)) ?? null;

/** Hình trận pháp khớp đội hình hiện tại (để tô ô), hoặc hình thiếu ít ô nhất. */
function bestShape(f: FormationDef, occupied: Set<number>) {
  let best = f.shapes[0]!, miss = Infinity;
  for (const sh of f.shapes) {
    const m = sh.filter(c => !occupied.has(c)).length;
    if (m < miss) { best = sh; miss = m; }
  }
  return { cells: best, miss };
}

/** Mọi hình của các trận pháp đang bật mà đội đứng đủ (trận đánh cũng tính hết các hình đủ người, sim battle/core.ts). */
function litShapes(forms: readonly FormationDef[], occupied: Set<number>) {
  const seen = new Set<string>();
  return forms.flatMap(f => f.shapes.filter(sh => {
    const k = [...sh].sort((a, b) => a - b).join('.');
    if (!sh.every(c => occupied.has(c)) || seen.has(k)) return false;
    seen.add(k);
    return true;
  }));
}

/** Màu đánh dấu từng duyên đang bật: chấm dưới chân con rối, nút Duyên và dòng trong popup Duyên dùng chung một màu.
 *  Tông dịu theo bảng Sơn Thủy; trên sân tối đa 5 tướng nên 5 màu là đủ. */
const BOND_COLORS = ['#d8bb72', '#7fa6c9', '#c98a7a', '#a58fc7', '#8fbf8a'];

const ORDER_INDEX = new Map(heroOrder.map((id, i) => [id, i]));
type TierFilter = 'all' | 'SSR' | 'SR' | 'R';
const TIER_FILTERS: { value: TierFilter; label: string }[] = [
  { value: 'all', label: 'Mọi' }, { value: 'SSR', label: 'SSR' }, { value: 'SR', label: 'SR' }, { value: 'R', label: 'R' }
];

/** Truyền Công gợi ý khi thay tướng: tướng mới thấp hơn tướng bị thay từ chừng này cấp trở lên. */
const TRANSFER_HINT_GAP = 10;

type Popup = 'forms' | 'bonds' | 'combos' | 'advice' | 'rules' | 'synergy' | 'teams';

/** Hai chân dung chồng nhau thay icon Hợp Kích (không sinh icon mới). */
function ComboFaces({ combo, dimmed }: { combo: ComboDef; dimmed?: ReadonlySet<string> }) {
  return (
    <span className="fm-combo-faces" aria-hidden>
      {combo.heroes.map(id => <Portrait key={id} heroId={id} className={`fm-combo-face ${dimmed?.has(id) ? 'is-missing' : ''}`} />)}
    </span>
  );
}

/** Lưới 3x3 nhỏ minh họa hình trận pháp. Hàng trước vẽ ở trên, như sân của ta nhìn từ sau lưng. */
function MiniShape({ cells, on }: { cells: readonly number[]; on: boolean }) {
  return (
    <div className={`fm-mini ${on ? 'is-on' : ''}`}>
      {Array.from({ length: 9 }, (_, i) => <span key={i} className={cells.includes(i) ? 'is-cell' : undefined} />)}
    </div>
  );
}

/** Nút icon tròn nhỏ trên sân (cột phải): đĩa mực, nhãn thư pháp một từ bên dưới. */
function SideBtn({ label, on, warn, onClick, testId, children }: {
  label: string; on?: boolean; warn?: boolean; onClick: () => void; testId: string; children: ReactNode;
}) {
  return (
    <button type="button" data-sfx="none" className={`icon-btn icon-btn-sm fm-side-btn ${on ? 'is-on' : ''} ${warn ? 'is-warn' : ''}`}
      aria-label={label} title={label} onClick={() => { uiSfx(); onClick(); }} data-testid={testId}>
      <span className="icon-btn-disc">{children}</span>
      <span className="icon-btn-label">{label}</span>
    </button>
  );
}

/** Chi tiết nhanh khi giữ lâu một tướng (thẻ hay con rối trên sân): vai trò, nên đứng hàng nào, lực chiến, tuyệt kỹ, nội tại, duyên;
 *  nút đặt lên sân hoặc gỡ ra, và mở màn chi tiết đầy đủ. */
function HeroPeek({ heroId, onField, level, power, owned, tier, canPlace, onClose, onPlace, onRemove, onDetail }: {
  heroId: string; onField: boolean; level: number; power: number | null; owned: boolean; tier: ReturnType<typeof heroTier>; canPlace: boolean;
  onClose: () => void; onPlace: () => void; onRemove: () => void; onDetail: () => void;
}) {
  const h = content.heroes[heroId]!;
  const bondsOf = content.bonds.filter(b => b.heroes.includes(heroId));
  return (
    <Modal onClose={onClose} testId="formation-peek">
      <Panel tone="ngoc" title={h.name} className="px-3 pb-3">
        <div className="no-scrollbar max-h-[62vh] w-0 min-w-full space-y-2 overflow-y-auto">
          <div className="flex gap-2.5">
            <HeroCard heroId={heroId} size="row" look="bleed" role living={false} tier={tier} owned={owned} className="shrink-0" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-[11px] font-bold text-muted">{h.title}</div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="fm-peek-role"><RoleBadge role={h.role} size={18} />{ROLE_NAMES[h.role]}</span>
                <span className={`fm-range ${isMelee(h) ? 'is-melee' : 'is-ranged'}`}>{isMelee(h) ? 'Cận' : 'Xa'}</span>
                <span className="text-[11px] font-bold text-muted">{content.factions[h.faction]?.name ?? h.faction}</span>
              </div>
              <div className="flex items-center gap-2 text-[12px] font-extrabold">
                {owned ? <span>Cấp <span className="num">{level}</span></span> : <span className="text-muted">Chưa có</span>}
                {power != null && <PowerNumber value={power} size="sm" compact glyph="fist" target={false} />}
              </div>
            </div>
          </div>
          <div className="fm-peek-box">
            <div className="fm-peek-h">Nên đứng</div>
            <p>{positionHint(h)}</p>
          </div>
          {h.ultimate && (
            <div className="fm-peek-box">
              <div className="fm-peek-h">Tuyệt kỹ: {h.ultimate.name}</div>
              {h.ultimate.sub && <p>{h.ultimate.sub}</p>}
            </div>
          )}
          <div className="fm-peek-box">
            <div className="fm-peek-h">Nội tại: {h.passive.name}</div>
            <p>{h.passive.desc}</p>
          </div>
          {bondsOf.length > 0 && (
            <div className="fm-peek-box">
              <div className="fm-peek-h">Duyên</div>
              {bondsOf.map(b => (
                <p key={b.id}><span className="font-extrabold text-cream">{b.name}</span>: {b.heroes.map(id => content.heroes[id]?.name ?? id).join(', ')}. Cả đội {bondText(b)}.</p>
              ))}
            </div>
          )}
        </div>
        <div className="mt-2.5 flex gap-2">
          <Button size="sm" className="flex-1" onClick={onDetail} data-testid="peek-detail">Xem đầy đủ</Button>
          {onField
            ? <Button size="sm" tone="dark" className="flex-1" onClick={onRemove} data-testid="peek-remove">Gỡ khỏi sân</Button>
            : <Button size="sm" tone="ngoc" className="flex-1" disabled={!canPlace} onClick={onPlace} data-testid="peek-place">Đặt lên sân</Button>}
        </div>
      </Panel>
    </Modal>
  );
}

export function Formation() {
  const state = useGame(selState);
  // Tướng phe ta vẽ theo skin đang mặc (con rối trên sân, hàng thẻ, hình kéo).
  const skinFor = (id: string) => skinOf(state, id);
  const target = useGame(s => s.formationFor);
  const { dispatch, startBattle, startTower, openTower, openGate, openBoss, openArena, openHero, go } = useGame.getState();
  // Đội tháp: tầng kế, luật và khóa đội lấy từ towerView; tháp không có thì quay về đội chiến dịch.
  // Đội Giữ Cổng: khóa đội 'gate', không luật, lời khuyên chế độ defense theo sóng của độ khó mở cao nhất.
  const gc = useMemo(() => defaultContent(), []);
  const gate = target?.kind === 'gate';
  // Đội Săn Boss: khóa đội 'boss', rỗng thì dùng đội chiến dịch (không lỗi), sân địch là boss hôm nay,
  // lời khuyên theo boss; Lưu và nút chính đều về màn Săn Boss (Đánh ở màn đó vì mỗi lượt tốn vé).
  const bossTeam = target?.kind === 'boss';
  // Đội phòng thủ Đấu trường: khóa đội 'defense', rỗng thì dùng đội chiến dịch (không lỗi), không địch (bot tự
  // chọn), lời khuyên chung; Lưu và nút chính đều về màn Đấu trường (khiêu chiến ở màn đó vì mỗi lượt tốn vé).
  const arenaTeam = target?.kind === 'arena';
  // Đội Mê Cung: khóa đội 'maze', rỗng thì dùng đội chiến dịch; đội chốt lúc mở lượt tuần, Lưu về màn Mê Cung.
  const mazeTeam = target?.kind === 'maze';
  // Ải Vô Tận dùng chính đội chiến dịch: xếp như thường, Lưu và nút chính về màn Ải Vô Tận.
  const endless = target?.kind === 'endless';
  // Ba đội của lượt thắng 2 trên 3, mỗi tab một khóa đội; tướng chỉ ở một đội trong nhóm.
  const multi = target?.kind === 'multi' ? target : null;
  const [tab, setTab] = useState(0);
  const bossBattle = useMemo(
    () => (bossTeam ? bossView(state, { now: gameNow(), content: gc }).battle : null),
    [bossTeam, state.campaign.cleared, state.boss, gc]
  );
  const bossUnit = bossBattle?.unit ?? null;
  // Luật ngày của Săn Boss hiện ngay trong câu giải thích chế độ.
  const bossRule = bossTeam ? dayRuleAt('boss', gameNow(), gc.economy.daily) : null;
  const track: TowerTrackView | null = useMemo(() => {
    if (!target || target.kind !== 'tower') return null;
    const view = towerView(state, { now: gameNow(), content: gc });
    return view.main.id === target.tower ? view.main : view.factions.find(t => t.id === target.tower) ?? null;
  }, [target, state, gc]);
  const tower = track !== null;
  /** Đội riêng của một chế độ (tháp, Cổng): không gửi sự kiện tutorial, có nút chép đội chiến dịch. */
  const special = tower || gate || bossTeam || arenaTeam || mazeTeam || !!multi;
  const key: LineupKey = track ? track.lineup : gate ? 'gate' : bossTeam ? 'boss' : arenaTeam ? 'defense' : mazeTeam ? 'maze' : multi ? MULTI_KEYS[multi.side][tab]! : 'campaign';
  // Mang Cơm Hộp vào trận tới; đội chiến dịch dùng chung cho Tinh Anh, Phó bản.
  const mealOn = useGame(s => s.mealOn);
  const mealReady = !(gate || bossTeam || arenaTeam || multi || endless) && !mealError(state, tower ? 'tower' : mazeTeam ? 'maze' : 'campaign', { now: gameNow(), content: gc });
  // Lệnh xếp đội chiến dịch không ghi lineup, giữ nguyên như trước đây.
  const lineupArg = special ? { lineup: key } : {};
  // Trận Cổng xem trước cho lời khuyên và nền sân: độ khó mở cao nhất (khó nhất thì lời khuyên chặt nhất), chưa mở thì Thường.
  const gateBattle = useMemo(() => {
    if (!gate) return null;
    const ds = gateView(state, { now: gameNow(), content: gc }).difficulties;
    return ([...ds].reverse().find(d => d.open) ?? ds[0])?.battle ?? null;
  }, [gate, state.campaign.cleared, gc]);
  const gateWaves = gateBattle?.waves;
  const lineup = lineupOf(state, key);
  const group = useMemo(() => (multi ? multiSlots(state, multi.side) : []), [multi, state.lineups]);
  /** Đội khác (từ 0) đang giữ tướng này, -1 là không. */
  const otherTeam = (heroId: string) => group.findIndex((g, i) => i !== tab && g.some(s => s.heroId === heroId));
  const cleared = state.campaign.cleared;
  // Cấp hiện trên sân và hàng thẻ: tướng trong ô Cộng Hưởng lấy cấp theo Năm Trụ.
  const levels = useMemo(() => {
    const out = levelsOf(state.heroes);
    for (const id of state.resonance) if (id && out[id] !== undefined) out[id] = resonanceLevel(state, id, gc) ?? out[id]!;
    return out;
  }, [state.heroes, state.resonance, state.campaign.cleared, gc]);
  const resonating = useMemo(() => new Set(state.resonance.filter(id => !!id && resonanceLevel(state, id, gc) !== null)), [state.heroes, state.resonance, state.campaign.cleared, gc]);
  // Tướng đang đi công tác: không vào đội hình nào tới khi nhận về, xếp cuối hàng thẻ, mờ kèm nhãn.
  const away = useMemo(() => new Set(heroOrder.filter(id => heroAway(state, id))), [state.expeditions.runs]);
  // Hàng thẻ: mặc định chỉ tướng đã có, bậc cao trước (UR > SSR > SR > R), cùng bậc thì cấp cao trước; tướng đi công tác
  // xuống cuối. Lọc theo bậc dữ liệu (SSR đã Siêu Việt vẫn nằm trong lọc SSR). Bật "Chưa có" mới hiện tướng chưa sở hữu, xếp sau cùng.
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [showLocked, setShowLocked] = useState(false);
  const bench = useMemo(() => {
    const owned = (id: string) => id in state.heroes;
    const rank = (id: string) => rarityRank(heroTier(content.heroes[id]!, state.heroes[id]));
    // Tướng chưa ra mắt (chưa sở hữu) không hiện khi bật "Chưa có".
    const off = showLocked ? unreleasedHeroes(gc, gameNow()) : null;
    return heroOrder
      .filter(id => (owned(id) || (showLocked && !off!.has(id))) && (tierFilter === 'all' || content.heroes[id]!.rarity === tierFilter))
      .sort((a, b) => Number(owned(b)) - Number(owned(a)) || Number(away.has(a)) - Number(away.has(b))
        || rank(b) - rank(a) || (levels[b] ?? 1) - (levels[a] ?? 1) || ORDER_INDEX.get(a)! - ORDER_INDEX.get(b)!);
  }, [away, state.heroes, levels, tierFilter, showLocked]);
  const toast = useRef<ToastHandle>(null);
  const say = (node: ReactNode, ms?: number) => toast.current?.show(node, ms);
  const sayErr = (err: ReactNode) => say(<span className="text-lose">{err}</span>);
  // Lần thay tướng gần nhất (cho gợi ý Truyền Công): đặt tướng chưa trên sân vào ô đã có người.
  const [swap, setSwap] = useState<{ from: string; to: string } | null>(null);
  const place = (heroId: string, cell: number): string | null => {
    const replaced = lineup.some(s => s.heroId === heroId) ? undefined : lineup.find(s => s.cell === cell)?.heroId;
    const r = dispatch({ kind: 'place', heroId, cell, ...lineupArg });
    if (r.ok && replaced && replaced !== heroId) setSwap({ from: replaced, to: heroId });
    if (r.ok && !special) tutorialEvent({ kind: 'formation', action: 'place' });
    return r.ok ? null : r.error;
  };
  const remove = (heroId: string) => {
    const r = dispatch({ kind: 'remove', heroId, ...lineupArg });
    if (!r.ok) sayErr(r.error);
  };
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const input = lineupInput(state, lineup);
  const power = useMemo(() => teamPower(input, content) + teamPetPower(state, defaultContent()), [lineup, levels, state.equipment, state.pets]);
  const floor = track?.next ?? null;
  const rules: LineupRule[] = floor?.rules ?? [];
  const occupied = new Set(lineup.map(s => s.cell));
  /** Số tướng tối đa trên sân: 5, hoặc ít hơn nếu luật tầng tháp có maxHeroes. */
  const fieldMax = Math.min(MAX_ON_FIELD, ...rules.flatMap(r => (r.kind === 'maxHeroes' ? [r.n] : [])));
  const forms = activeFormations(lineup.map(s => s.cell), content.formations);
  // Tutorial bước formation_lit chờ Trường Xà Trận sáng. Báo lại khi đổi bước để bước mới thấy trận đã sáng sẵn.
  const snakeLit = forms.some(f => f.id === 'truong_xa');
  const tutorialStep = state.story.tutorialStep;
  useEffect(() => { if (snakeLit && !special) tutorialEvent({ kind: 'formation', action: 'formationLit' }); }, [snakeLit, tutorialStep, special]);
  // Trận vừa bật (do người chơi vừa đặt, kéo tướng) thì báo chỉ số cả đội được cộng. Lần mở màn không báo trận đã bật sẵn.
  const formIds = forms.map(f => f.id).join(',');
  const prevForms = useRef<string | null>(null);
  useEffect(() => {
    const before = prevForms.current;
    prevForms.current = formIds;
    if (before === null) return;
    const had = new Set(before.split(','));
    const fresh = forms.filter(f => !had.has(f.id));
    if (!fresh.length) return;
    say(
      <span data-testid="formation-on-toast">
        {fresh.map(f => <span key={f.id} className="block"><span className="text-ngoc">{f.name}</span> bật: cả đội {f.bonus.map(bonusText).join(', ')}</span>)}
      </span>,
      2600
    );
  }, [formIds]);
  const bonds = activeBonds(lineup.map(s => s.heroId), content.bonds).map(b => b.id);
  const next = Math.min(cleared + 1, MAX_STAGE);
  const stage = stageDef(next);
  // Tầng Ải Vô Tận sắp đánh làm địch xem trước; chưa vào được thì xem địch ải chiến dịch.
  const endlessNext = useMemo(() => {
    if (!endless) return null;
    const v = endlessView(state, { now: gameNow(), content: gc });
    return v.lock ? null : v.next;
  }, [endless, state.endless, cleared, gc]);
  const enemy = gate || arenaTeam || multi ? [] : bossTeam ? (bossUnit ? [bossUnit] : []) : tower ? floor?.team.units ?? [] : (endlessNext ?? stage).team.units;
  const enemyPower = useMemo(() => (tower ? floor?.power ?? 0 : endlessNext ? endlessNext.power : teamPower(stage.team.units, content)), [tower, floor, next, endlessNext]);
  // Mỗi luật kiểm riêng để popup Luật ghi đạt hay vi phạm; nút vào trận chặn theo lỗi đầu tiên (khóa tháp, đội, rồi luật).
  const ruleChecks = rules.map(r => ({ rule: r, err: checkLineup(input, [r], content)[0] ?? null }));
  const ruleErrors = ruleChecks.flatMap(x => (x.err ? [x.err] : []));
  // Đội Cổng, đội boss, đội phòng thủ rỗng là dùng đội chiến dịch (gateLineup, bossLineup, arenaView.defense), không phải lỗi.
  const errors = (gate || bossTeam || arenaTeam || multi) && !lineup.length ? [] : [...(track?.lock ? [track.lock] : []), ...validateLineup(input, content), ...ruleErrors];
  const advice = useMemo(
    () => (gate ? (lineup.length ? lineupAdvice(input, content, [], [], { mode: 'defense', waves: gateWaves }) : [])
      : (arenaTeam || multi) && !lineup.length ? [] : lineupAdvice(input, content, enemy, rules)),
    [lineup, levels, next, state.equipment, floor, gate, gateWaves, bossUnit]
  );
  const warned = advice.filter(a => a.level === 'warn').flatMap(a => a.cells);
  // Thưởng phe (mốc 3, 4, 5 tướng cùng phe, Liên Quân cho đội nhiều phe) và khắc hệ với đội địch đã biết.
  const synRows = useMemo(() => synergyRows(input, content), [lineup]);
  const synOn = synRows.filter(r => r.active > 0);
  const counter = useMemo(() => counterReport(input, enemy, content), [lineup, next, floor, bossUnit, endlessNext]);
  const markOf = (heroId: string) => counter.marks.find(m => m.heroId === heroId);
  const shapesOn = litShapes(forms, occupied);
  // Trận đang xem trước mà vừa bật thì thôi xem trước.
  useEffect(() => { if (preview && forms.some(f => f.id === preview)) setPreview(null); }, [formIds]);
  const previewDef = content.formations.find(f => f.id === preview);
  // Duyên đang bật: màu riêng cho từng duyên, tướng trên sân thuộc duyên nào thì dưới chân có chấm màu đó.
  const bondsOn = content.bonds.filter(b => bonds.includes(b.id));
  const bondColor = new Map(bondsOn.map((b, i) => [b.id, BOND_COLORS[i % BOND_COLORS.length]!]));
  const heroBonds = (heroId: string) => bondsOn.filter(b => b.heroes.includes(heroId));
  // Hợp Kích: cặp đủ hai người trên sân thì sáng; cặp thiếu một người mà người kia đã sở hữu
  // (không đi công tác) thì gợi ý mờ. Chạm một cặp xem câu sub và điều kiện.
  const onFieldIds = new Set(lineup.map(s => s.heroId));
  const combosOn = comboList.filter(c => c.heroes.every(id => onFieldIds.has(id)));
  const combosNear = comboList.filter(c => {
    const missing = c.heroes.filter(id => !onFieldIds.has(id));
    return missing.length === 1 && missing[0]! in state.heroes && !away.has(missing[0]!);
  });
  const [comboPeek, setComboPeek] = useState<string | null>(null);
  const comboPeekDef = comboList.find(c => c.id === comboPeek);
  // Gợi ý Truyền Công: lần thay gần nhất (tướng bị thay, tướng mới). Điều kiện tính lại mỗi lần vẽ nên Truyền Công xong,
  // gỡ tướng mới hay đưa tướng cũ trở lại thì dòng gợi ý tự tắt.
  const [transferOpen, setTransferOpen] = useState(false);
  const swapHint = (() => {
    if (!swap) return null;
    const a = state.heroes[swap.from], b = state.heroes[swap.to];
    if (!a || !b || !onFieldIds.has(swap.to) || onFieldIds.has(swap.from)) return null;
    if (state.resonance.includes(swap.from) || state.resonance.includes(swap.to)) return null;
    return a.level - b.level >= TRANSFER_HINT_GAP ? { ...swap, fromLv: a.level, toLv: b.level } : null;
  })();
  const [popup, setPopup] = useState<Popup | null>(null);
  // Ba ô đội đã lưu của chế độ đang xếp (save_team, load_team, rename_team, clear_team của core).
  const saved = savedTeamsOf(state, key);
  const savedCount = saved.filter(Boolean).length;
  const [renaming, setRenaming] = useState<{ index: number; name: string } | null>(null);
  const teamCmd = (cmd: Parameters<typeof dispatch>[0], okText: ReactNode) => {
    uiSfx();
    const r = dispatch(cmd);
    if (!r.ok) { sayErr(r.error); return false; }
    const dropped = (r.result.meta as { dropped?: number } | undefined)?.dropped ?? 0;
    say(<span>{okText}{dropped ? ` Bỏ ${dropped} tướng đang bận hoặc không còn.` : ''}</span>);
    return true;
  };
  // Mã Trận của đội đang xếp. pending là mã từ nút Chép Đội ở màn khác.
  const [pasting, setPasting] = useState<string | null>(peekPendingTeam);
  const [sharing, setSharing] = useState(false);
  useEffect(clearPendingTeam, []);
  const teamCode = useMemo(() => encodeTeam(lineup, state.pets?.active), [lineup, state.pets]);
  const copyCode = async () => {
    uiSfx();
    if (!teamCode) { sayErr(t('team_code.empty')); return; }
    if (await copyText(teamCode)) say(<span>{t('team_code.copied', { code: teamCode })}</span>, 2600);
    else say(<span className="select-all">{teamCode}</span>, 6000);
  };
  /** Đặt đội đang mở thành slots, tướng đang ở hai đội kia thì rút sang. */
  const putTeam = (slots: Slot[]) => {
    if (!multi) return dispatch({ kind: 'set_lineup', lineup: key, slots });
    const taken = new Set(slots.map(s => s.heroId));
    const teams = MULTI_KEYS[multi.side].map((k, i) => {
      if (i === tab) return slots;
      const own = lineupOf(state, k);
      // Đội 1 trống đang mượn đội chiến dịch: chỉ ghi ra khi có người bị rút.
      return (own.length || !group[i]!.some(s => taken.has(s.heroId)) ? own : group[i]!).filter(s => !taken.has(s.heroId));
    });
    return dispatch({ kind: 'set_multi_teams', side: multi.side, teams });
  };
  const moveHere = (heroId: string) => {
    uiSfx();
    if (lineup.length >= fieldMax) { sayErr(t('multi.form.move_full', { n: tab + 1 })); return; }
    const cell = (isMelee(content.heroes[heroId]!) ? FRONT_FIRST : BACK_FIRST).find(c => !occupied.has(c))!;
    const r = putTeam([...lineup, { heroId, cell }]);
    if (!r.ok) { sayErr(r.error); return; }
    setMoving(null);
    say(<span>{t('multi.form.moved', { name: content.heroes[heroId]!.name, n: tab + 1 })}</span>);
  };
  const openTab = (i: number) => {
    if (i === tab) return;
    uiSfx();
    // Đổi tab không phải vừa bật trận pháp nên bỏ mốc so để khỏi báo.
    prevForms.current = null;
    setTab(i); setSelected(null); setPreview(null); setSwap(null); setMoving(null); setRenaming(null);
  };
  const applyAll = (plans: TeamPlan[]) => {
    if (!multi) return;
    const r = dispatch({ kind: 'set_multi_teams', side: multi.side, teams: [0, 1, 2].map(i => plans[i]?.slots ?? []) });
    if (!r.ok) { sayErr(r.error); return; }
    setPasting(null);
    setPopup(null);
    say(<span>{t('multi.code.done', { n: plans.reduce((n, p) => n + p.slots.length, 0) })}</span>, 2600);
  };
  const copyAll = async () => {
    uiSfx();
    const codes = group.map(g => encodeTeam(g, state.pets?.active)).filter((c): c is string => !!c);
    if (!codes.length) { sayErr(t('team_code.empty')); return; }
    if (await copyText(codes.join(' '))) say(<span>{t('multi.code.copied', { n: codes.length })}</span>, 2600);
    else say(<span className="select-all">{codes.join(' ')}</span>, 6000);
  };
  const applyCode = (plan: TeamPlan, withPet: boolean) => {
    const r = putTeam(plan.slots);
    if (!r.ok) { sayErr(r.error); return; }
    if (withPet && plan.pet?.owned && !plan.pet.active) dispatch({ kind: 'pet_equip', petId: plan.pet.id });
    setPasting(null);
    setPopup(null);
    const n = plan.slots.length;
    say(<span>{plan.missing.length ? t('team_code.paste.done_missing', { n, names: heroNames(plan.missing) }) : t('team_code.paste.done', { n })}</span>, 2600);
  };
  // Luật requireFormation chưa đạt thì luôn xem trước trận pháp cần bật.
  const required = rules.flatMap(r => (r.kind === 'requireFormation' && !forms.some(f => f.id === r.id) ? [r.id] : []));
  const previewCells = [...new Set([previewDef, ...required.map(id => content.formations.find(f => f.id === id))]
    .flatMap(f => (f ? bestShape(f, occupied).cells : [])))];
  const multiTitle = multi ? t(`multi.form.title_${multi.side}`) : '';
  const multiBack = multi ? t(multi.back === 'arena' ? 'multi.form.back_arena' : 'multi.form.back_war') : '';
  const title = multi ? t('multi.team', { n: tab + 1 }) : gate ? 'Đội giữ Cổng Thiên Thư' : arenaTeam ? 'Đội phòng thủ Đấu trường' : mazeTeam ? 'Đội Mê Cung' : bossTeam ? `Đội săn ${bossUnit ? content.heroes[bossUnit.heroId]?.name ?? 'boss' : 'boss'}` : endless ? `Ải Vô Tận${endlessNext ? ` tầng ${endlessNext.floor}` : ''}` : !track ? `Ải ${stage.label}`
    : `${track.faction ? `Tháp Phe ${content.factions[track.faction]?.name ?? track.faction}` : 'Tháp Thiên Thư'}${floor ? ` tầng ${floor.floor}` : ''}`;
  const fightLabel = multi ? multiBack : gate ? 'Chọn độ khó' : bossTeam ? 'Về Săn Boss' : arenaTeam ? 'Về Đấu trường' : mazeTeam ? 'Về Mê Cung' : endless ? 'Về Ải Vô Tận' : tower ? (floor ? `Leo tầng ${floor.floor}` : 'Đã leo hết') : `Vào trận ${stage.label}`;
  const fight = () => {
    if (multi) { go(multi.back); return; }
    if (gate) { openGate(); return; }
    if (bossTeam) { openBoss(); return; }
    if (mazeTeam) { go('maze'); return; }
    if (endless) { go('endless'); return; }
    if (arenaTeam) { openArena(); return; }
    if (track && floor) { startTower(track.id, floor.floor); return; }
    tutorialEvent({ kind: 'formation', action: 'confirm' });
    startBattle(next);
  };
  const save = () => {
    uiSfx();
    if (multi) { go(multi.back); return; }
    if (gate) { openGate(); return; }
    if (bossTeam) { openBoss(); return; }
    if (arenaTeam) { openArena(); return; }
    if (track) { openTower(track.id); return; }
    if (endless) { go('endless'); return; }
    tutorialEvent({ kind: 'formation', action: 'confirm' });
    go('home');
  };
  // Đội tháp rỗng: chép đội chiến dịch, bỏ tướng bị luật tầng kế cấm và cắt theo maxHeroes.
  const copyCampaign = () => {
    uiSfx();
    const slots = state.lineups.campaign.filter(s => {
      const d = content.heroes[s.heroId];
      return d && !banOf(rules, d);
    }).slice(0, fieldMax);
    const r = putTeam(slots);
    if (!r.ok) sayErr(r.error);
    else if (slots.length < state.lineups.campaign.length) say(<span>Đã bỏ {state.lineups.campaign.length - slots.length} tướng không hợp luật tầng này.</span>);
    else if (gate) say(<span>Đã chép đội chiến dịch sang đội Cổng.</span>);
    else if (bossTeam) say(<span>Đã chép đội chiến dịch sang đội săn boss.</span>);
    else if (arenaTeam) say(<span>Đã chép đội chiến dịch sang đội phòng thủ.</span>);
  };

  /** Lý do tướng chưa được đưa lên sân (đi công tác, luật tầng cấm), null là được. Tướng đã trên sân thì luôn được dời. */
  const pickError = (heroId: string): string | null => {
    if (lineup.some(s => s.heroId === heroId)) return null;
    if (!(heroId in state.heroes)) return `Chưa có ${content.heroes[heroId]!.name}, chiêu mộ ở màn Chiêu Mộ rồi mới xếp được.`;
    if (away.has(heroId)) return `${content.heroes[heroId]!.name} đang đi công tác, nhận về ở màn Đi Công Tác rồi mới xếp được.`;
    const other = otherTeam(heroId);
    if (other >= 0) return t('multi.form.in_team_note', { name: content.heroes[heroId]!.name, n: other + 1 });
    const ban = banOf(rules, content.heroes[heroId]!);
    return ban ? `${content.heroes[heroId]!.name} bị cấm: ${ruleLabel(ban).toLowerCase()}.` : null;
  };

  // Tự xếp: tướng mạnh nhất hợp luật, cận chiến trước, đánh xa sau, trận pháp bắt buộc thì đứng đúng hình.
  // Một lệnh set_lineup có sẵn của core, không lệnh mới.
  const autoForm = () => {
    uiSfx();
    const pool = heroOrder.filter(id => id in state.heroes && !away.has(id) && !banOf(rules, content.heroes[id]!))
      .map(id => ({ heroId: id, power: heroPower(state, id), melee: isMelee(content.heroes[id]!), role: content.heroes[id]!.role }));
    if (multi) {
      const o = { pool, max: fieldMax, content, combos: comboList.map(c => c.heroes), makeInput: (sl: readonly Slot[]) => lineupInput(state, sl.map(x => ({ heroId: x.heroId, cell: x.cell }))) };
      const teams = smartTeams(o);
      if (!teams.length) { sayErr(t('multi.short')); return; }
      const keyOf = (g: readonly Slot[]) => g.map(s => `${s.heroId}${s.cell}`).sort().join();
      if (teams.every((x, i) => keyOf(x) === keyOf(group[i]!))) { say(<span>{t('multi.form.auto_same')}</span>); return; }
      const r = dispatch({ kind: 'set_multi_teams', side: multi.side, teams });
      if (!r.ok) { sayErr(r.error); return; }
      setSelected(null);
      setMoving(null);
      say(<span data-testid="formation-auto-toast">{t('multi.form.auto_done', { power: short(Math.min(...teams.map(x => teamPower(lineupInput(state, x), content)))) })}</span>, 2600);
      return;
    }
    const req = rules.find(r => r.kind === 'requireFormation');
    const shapes = req && req.kind === 'requireFormation' ? content.formations.find(f => f.id === req.id)?.shapes ?? [] : [];
    // Chấm điểm tổ hợp (thưởng phe, duyên, Hợp Kích, khắc địch, vai trò), biết địch thì đánh thử bằng sim (trừ boss: trận boss luật riêng).
    const known = track?.lock ? [] : enemy;
    const { slots, reasons } = smartLineup({ pool, max: fieldMax, shapes, content, enemy: known, simulate: !bossTeam,
      combos: comboList.map(c => c.heroes), makeInput: sl => lineupInput(state, sl.map(x => ({ heroId: x.heroId, cell: x.cell }))) });
    if (!slots.length) { sayErr('Chưa có tướng nào xếp được.'); return; }
    const same = slots.length === lineup.length && slots.every(s => lineup.some(x => x.heroId === s.heroId && x.cell === s.cell));
    if (same) { say(<span>Đội đang là cách xếp tốt nhất rồi.</span>); return; }
    const r = dispatch({ kind: 'set_lineup', lineup: key, slots });
    if (!r.ok) { sayErr(r.error); return; }
    setSelected(null);
    if (!special) tutorialEvent({ kind: 'formation', action: 'place' });
    say(<span data-testid="formation-auto-toast">Đã tự xếp {slots.length} tướng{reasons.length ? `: ${reasons.join(', ')}.` : '.'}</span>);
  };

  // Sân xem trước
  const hostRef = useRef<HTMLDivElement>(null);
  const pv = useRef<BattlePreview | null>(null);
  /** Tăng khi sân dựng xong hay đổi cỡ, để nhãn DOM tính lại vị trí theo cellCenter. */
  const [pvTick, setPvTick] = useState(0);
  const quality = useGame(s => s.state.settings.quality);
  const motionOff = useMotionOff();
  const mode: PreviewOptions['mode'] = gate ? 'gate' : bossTeam ? 'boss' : arenaTeam || multi ? 'arena' : mazeTeam ? 'maze' : tower ? 'tower' : 'campaign';
  const bg = (gate ? gateBattle?.bg : bossTeam ? bossBattle?.bg : track && floor ? towerFloorOf(track.id, floor.floor)?.bg : endlessNext?.bg) ?? stage.chapter.bg;
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let alive = true;
    let made: BattlePreview | null = null;
    createBattlePreview(host, { bg, content: gc, quality, reducedMotion: motionOff, mode, maxUnits: fieldMax }).then(p => {
      if (!alive) { p.destroy(); return; }
      made = p;
      pv.current = p;
      setPvTick(t => t + 1);
    }).catch(err => console.warn('Sân xem trước lỗi', err));
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { made?.resize(); setPvTick(t => t + 1); }) : null;
    ro?.observe(host);
    return () => {
      alive = false;
      ro?.disconnect();
      if (pv.current === made) pv.current = null;
      made?.destroy();
    };
  }, [bg, mode, quality, motionOff, gc]);
  // Đơn vị trên sân: phe ta uid = heroId, địch uid = heroId#i; địch tầng tháp còn khóa thì bóng mực.
  const units: PreviewUnit[] = [
    ...lineup.map(s => {
      // Hào quang theo Binh Khí, Siêu Việt (chỉ ghi khi có để unitsKey của tướng không sáng không đổi).
      const glow = heroGlowLook(state, s.heroId, skinFor(s.heroId));
      return { uid: s.heroId, heroId: s.heroId, side: 'ally' as const, cell: s.cell, level: levels[s.heroId], star: state.heroes[s.heroId]?.star, skin: skinFor(s.heroId), ...(hasGlow(glow) ? { glow } : {}) };
    }),
    ...enemy.map((u, i) => ({ uid: `${u.heroId}#${i}`, heroId: u.heroId, side: 'enemy' as const, cell: u.cell, level: u.level, star: u.star, boss: u.boss, hidden: !!track?.lock }))
  ];
  const unitsKey = JSON.stringify(units);
  useEffect(() => { pv.current?.setUnits(units); }, [unitsKey, pvTick]);
  const cellAt = (x: number, y: number) => {
    const h = hostRef.current, p = pv.current;
    if (!h || !p) return null;
    const r = h.getBoundingClientRect();
    return p.pickCell(x - r.left, y - r.top);
  };
  const shake = (cell: number | null | undefined) => { if (cell != null) pv.current?.shake(cell); };

  // Kéo thả: kéo thẻ lên sân, kéo con rối sang ô khác (ô có người thì đổi chỗ), kéo con rối xuống hàng thẻ là gỡ.
  const onDrop = (src: DragSource, t: DropTarget) => {
    if (!t) return;
    if (t.kind === 'bench') {
      if (src.from === 'cell') { uiSfx(); remove(src.heroId); }
      return;
    }
    if (src.from === 'cell' && lineup.find(s => s.heroId === src.heroId)?.cell === t.cell) return;
    uiSfx();
    if (otherTeam(src.heroId) >= 0) { shake(t.cell); setMoving(src.heroId); return; }
    const err = pickError(src.heroId) ?? place(src.heroId, t.cell);
    if (err) { shake(t.cell); sayErr(err); }
  };
  const [peek, setPeek] = useState<string | null>(null);
  const { drag, over, ghost, pos, bind, justDragged } = useHeroDrag(null, onDrop, () => setSelected(null),
    src => { uiSfx(); setSelected(null); setPeek(src.heroId); }, (x, y) => cellAt(x, y));

  const tapCell = (cell: number) => {
    if (justDragged()) return;
    uiSfx();
    const occupant = lineup.find(s => s.cell === cell);
    if (selected) {
      const err = pickError(selected) ?? place(selected, cell);
      if (err) { shake(cell); sayErr(err); } else setSelected(null);
      return;
    }
    // Chạm con rối thì cầm; chạm ô khác sau đó là dời (ô có người thì đổi chỗ).
    if (occupant) { setSelected(occupant.heroId); pv.current?.pulse(occupant.heroId); }
  };
  const tapRoster = (heroId: string) => {
    if (justDragged()) return;
    uiSfx();
    if (heroId in state.heroes && !away.has(heroId) && otherTeam(heroId) >= 0) { setMoving(heroId); return; }
    setMoving(null);
    const why = pickError(heroId);
    if (why) { sayErr(why); return; }
    const onField = lineup.some(s => s.heroId === heroId);
    if (selected === heroId) {
      if (onField) remove(heroId);
      setSelected(null);
      return;
    }
    // Đặt nhanh: tướng chưa lên sân, không cầm ai, sân còn chỗ thì chạm một lần là vào ô hợp vai (cận chiến hàng trước, đánh xa hàng sau).
    if (!onField && !selected && lineup.length < fieldMax) {
      const cell = (isMelee(content.heroes[heroId]!) ? FRONT_FIRST : BACK_FIRST).find(c => !occupied.has(c));
      if (cell !== undefined) {
        const err = place(heroId, cell);
        if (err) { shake(cell); sayErr(err); }
        return;
      }
    }
    // Tướng đã trên sân: con rối nảy để chỉ chỗ đứng, thẻ được cầm (chạm ô khác để dời, chạm thẻ lần nữa để gỡ).
    if (onField) pv.current?.pulse(heroId);
    setSelected(heroId);
    if (!onField && lineup.length >= fieldMax) say(<span>Sân đủ người. Chạm một tướng trên sân để thay bằng {content.heroes[heroId]!.name}.</span>);
  };
  const onStageDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const cell = cellAt(e.clientX, e.clientY);
    const occ = cell == null ? undefined : lineup.find(s => s.cell === cell);
    if (occ) bind({ heroId: occ.heroId, from: 'cell' }).onPointerDown(e);
  };

  // Tô ô: đang cầm hay kéo thì gợi ý theo vai (cận chiến hàng trước, đánh xa hàng sau), không thì ô trận pháp đang xem;
  // cảnh báo theo lời khuyên; ô của tướng đang cầm; ô đích dưới ngón tay.
  const holding = drag?.heroId ?? selected;
  const holdCell = holding ? lineup.find(s => s.heroId === holding)?.cell : undefined;
  const roleCells = (() => {
    if (!holding) return [];
    const row = isMelee(content.heroes[holding]!) ? [0, 1, 2] : [6, 7, 8];
    const free = row.filter(c => !occupied.has(c) || c === holdCell);
    return free.length ? free : row;
  })();
  const hint = holding ? roleCells : previewCells;
  const targetCell = drag && over?.kind === 'cell' ? over.cell : null;
  const hlKey = JSON.stringify([hint, warned, holdCell ?? null, targetCell]);
  useEffect(() => {
    const p = pv.current;
    if (!p) return;
    p.highlight('hint', hint);
    p.highlight('warn', warned);
    p.highlight('pick', holdCell != null ? [holdCell] : []);
    p.highlight('target', targetCell != null ? [targetCell] : []);
  }, [hlKey, pvTick]);

  // Nhãn DOM trên sân: tọa độ từ cellCenter, tính lại khi sân dựng xong hay đổi cỡ (pvTick).
  void pvTick;
  const center = (cell: number, side: 'ally' | 'enemy') => pv.current?.cellCenter(cell, side) ?? null;
  const at = (p: { x: number; y: number } | null): CSSProperties | undefined => (p ? { left: p.x, top: p.y } : { display: 'none' });
  const hasForms = forms.length > 0;
  const shownShape = hasForms ? shapesOn[0]! : previewDef ? bestShape(previewDef, occupied).cells : [];
  const warnCount = advice.filter(a => a.level === 'warn').length;
  const emptyNote = multi && !lineup.length ? t(tab === 0 ? 'multi.form.campaign' : 'multi.form.empty', { n: tab + 1 }) : (bossTeam || arenaTeam) && !lineup.length
    ? 'Đội trống, đang dùng đội chiến dịch.'
    : null;
  const canCopy = special && (multi ? tab === 0 && lineup.length === 0 : lineup.length === 0 || bossTeam || arenaTeam) && state.lineups.campaign.length > 0;
  const selOnField = !!selected && lineup.some(s => s.heroId === selected);

  // Dòng gợi ý một câu (ngắn, tối đa hai dòng trong hàng cao cố định để sân không co giãn lúc thao tác): việc đang làm trước,
  // rồi luật tầng, đội trống, lời khuyên cần sửa (chi tiết ở popup Quân sư), cuối cùng cách chơi.
  const hintLine: ReactNode = drag?.from === 'cell' ? <span className="text-son">Thả xuống hàng thẻ để gỡ khỏi sân.</span>
    : drag ? <span className="text-ngoc">Thả vào một ô trên sân.</span>
    : selected ? <span className="text-ngoc">Đang cầm {content.heroes[selected]!.name}: {selOnField ? 'chạm ô khác để dời.' : 'chạm một ô trên sân để đặt.'}</span>
    : tower && ruleErrors.length > 0 ? <span className="text-lose" data-testid="formation-invalid">Đội chưa hợp luật tầng {floor!.floor}, lưu được nhưng chưa leo được.</span>
    : emptyNote ? emptyNote
    : warnCount > 0 ? <span className="text-son">Quân sư nhắc {warnCount} chỗ cần sửa, chạm Quân sư để xem.</span>
    : canCopy ? 'Chạm thẻ để đặt, kéo lên sân để chọn ô.'
    : 'Chạm thẻ để đặt, kéo lên sân để chọn ô, giữ lâu xem chi tiết.';

  return (
    <div className="fm relative flex h-full flex-col">
      {/* Ghép: màn tab dùng HUD đỉnh chung; đội đặc biệt (tháp, cổng, boss, đấu trường, mê cung)
          có tên đội ở đỉnh. Nút Về của cả hai kiểu nằm ở góc dưới trái hàng đáy như mọi màn. */}
      {special ? (
        <TopBar title={multi ? multiTitle : gate ? 'Xếp đội Cổng' : bossTeam ? 'Xếp đội săn boss' : arenaTeam ? 'Xếp đội phòng thủ' : mazeTeam ? 'Xếp đội Mê Cung' : 'Xếp đội tháp'} back={false}
          right={lineup.length ? <ShareToChat kind="team" make={() => teamAttach(input)} /> : undefined} />
      ) : <TabHud />}

      {multi && (
        <div className="mt-tabs" role="tablist" aria-label={multiTitle}>
          {group.map((g, i) => (
            <button key={i} type="button" role="tab" data-sfx="none" aria-selected={i === tab} className="mt-tab" onClick={() => openTab(i)} data-testid={`formation-team-tab-${i}`}>
              {t('multi.team', { n: i + 1 })}
              <small className="num">{g.length ? `${short(teamPower(lineupInput(state, g), content))}, ${g.length}/${MAX_ON_FIELD}` : 'Trống'}</small>
            </button>
          ))}
        </div>
      )}

      {/* Sân xem trước: địch nửa trên, ta nửa dưới như trong trận. Host do BattlePreview vẽ; nhãn và nút đè lên. */}
      <div className={`fm-stage ${drag ? 'is-dragging' : ''} ${multi ? 'is-multi' : ''}`} data-drop-stage data-testid="grid" data-tutorial="formation-grid"
        style={{ '--fm-bg': `url("${assetUrl('/' + bg.replace(/^\//, ''))}")` } as CSSProperties}>
        <div ref={hostRef} className="fm-stage-host" data-testid="formation-stage" onPointerDown={onStageDown}
          onClick={e => { const c = cellAt(e.clientX, e.clientY); if (c != null) tapCell(c); }}
          onDragStart={e => e.preventDefault()} onContextMenu={e => e.preventDefault()} />

        <div className="fm-stage-over" aria-hidden={false}>
          <div className="fm-stage-head">
            <span className="fm-stage-title fx-brush-in">{title}</span>
            <span className="fm-stage-count"><span className="num">{lineup.length}</span>/{fieldMax} tướng</span>
          </div>
          {multi && <p className="fm-stage-note" data-testid="formation-multi-note">{t('multi.form.note')}</p>}
          {gate && <p className="fm-stage-note" data-testid="formation-gate-note">Quái tràn từ trên xuống theo 10 sóng, Cổng ở sau lưng hàng Sau. Cột nào trống là quái đi thẳng vào Cổng.</p>}
          {arenaTeam && <p className="fm-stage-note" data-testid="formation-arena-note">Đội phòng thủ luôn tự động khi người khác khiêu chiến. Hết {arenaData.maxTime} giây mà chưa phân thắng bại thì bên phòng thủ thắng, nên đội bền đánh lâu rất lợi.</p>}
          {bossTeam && <p className="fm-stage-note" data-testid="formation-boss-note">Boss đứng một mình ở giữa sân, trận 60 giây. Dồn tướng gây sát thương, một tướng đỡ đòn là đủ.{bossRule ? <> <b className="text-gold">Luật hôm nay, {bossRule.name}:</b> {bossRule.desc}</> : null}</p>}
          {counter.summary && lineup.length > 0 && !track?.lock && (
            <p className={`fm-stage-note fm-counter-note ${bossTeam ? 'is-lower' : ''}`} data-testid="formation-counter-note">{counter.summary}</p>
          )}

          {/* Chữ mờ tên hàng, đặt cạnh ô đầu mỗi hàng phe ta. */}
          {[0, 1, 2].map(row => {
            const a = center(row * 3, 'ally'), b = center(row * 3 + 1, 'ally');
            const x = a && b ? Math.max(16, a.x - (b.x - a.x) * 0.72) : 0;
            return <span key={row} className={`fm-rowlab ${row === 0 ? 'is-front' : ''}`} style={at(a && { x, y: a.y })}>{ROWS[row]}</span>;
          })}

          {/* Mỗi ô phe ta một mốc (giữ testid cell-N): nhãn cấp và chấm duyên dưới chân. Bản tạm của sân chưa vẽ con rối thì
              hiện chân dung dự phòng (CSS chỉ hiện khi host chưa có canvas). */}
          {Array.from({ length: 9 }, (_, cell) => {
            const s = lineup.find(x => x.cell === cell);
            const bs = s ? heroBonds(s.heroId) : [];
            return (
              <span key={cell} className={`fm-cell ${s ? 'is-filled' : ''} ${holdCell === cell ? 'is-pick' : ''} ${targetCell === cell ? 'is-target' : ''} ${hint.includes(cell) ? 'is-hint' : ''} ${warned.includes(cell) ? 'is-warn' : ''}`}
                data-testid={`cell-${cell}`} style={at(center(cell, 'ally'))}>
                {s && <HeroPortraitFrame heroId={s.heroId} skin={skinFor(s.heroId)} fx={false} className="fm-fallback hf-sm" />}
                {s && (
                  <span className="fm-unit-foot">
                    <span className="fm-unit-lv">{levels[s.heroId] ?? 1}</span>
                    {((markOf(s.heroId)?.beats.length ?? 0) > 0 || (markOf(s.heroId)?.beatenBy.length ?? 0) > 0) && (
                      <span className="fm-ctrs">
                        {(markOf(s.heroId)?.beats.length ?? 0) > 0 && <span className="fm-ctr is-up" data-testid={`cell-counter-up-${cell}`}>Khắc</span>}
                        {(markOf(s.heroId)?.beatenBy.length ?? 0) > 0 && <span className="fm-ctr is-down" data-testid={`cell-counter-down-${cell}`}>Bị khắc</span>}
                      </span>
                    )}
                    {bs.length > 0 && (
                      <span className="fm-bond-pips" data-testid={`cell-bonds-${cell}`}>
                        {bs.map(b => <span key={b.id} className="fm-bond-pip" style={{ background: bondColor.get(b.id) }} title={b.name} />)}
                      </span>
                    )}
                  </span>
                )}
              </span>
            );
          })}
          {enemy.map((u, i) => (
            <span key={`e${i}`} className="fm-cell is-enemy" style={at(center(u.cell, 'enemy'))}>
              <HeroPortraitFrame heroId={u.heroId} flip frame={null} fx={false} className={`fm-fallback hf-sm ${u.boss ? 'is-boss' : ''}`} />
            </span>
          ))}

          {/* Cột phải: chia sẻ, trận pháp, duyên, hợp kích, quân sư, luật tầng; Linh Thú ở chân cột. */}
          <div className="fm-side">
            {!special && lineup.length > 0 && <ShareToChat kind="team" make={() => teamAttach(input)} className="fm-share" />}
            <SideBtn label="Trận" on={hasForms} onClick={() => setPopup('forms')} testId="formation-forms-btn">
              <MiniShape cells={shownShape} on={hasForms} />
            </SideBtn>
            <SideBtn label="Duyên" on={bondsOn.length > 0} onClick={() => setPopup('bonds')} testId="formation-bonds-btn">
              <span className="fm-tab-pips">
                {bondsOn.length ? bondsOn.map(b => <span key={b.id} className="fm-bond-pip" style={{ background: bondColor.get(b.id) }} />)
                  : <span className="fm-bond-pip is-empty" />}
              </span>
            </SideBtn>
            <SideBtn label="Đội" on={savedCount > 0} onClick={() => setPopup('teams')} testId="formation-teams-btn">
              <span className="fm-teams-n num">{savedCount}/{SAVED_TEAMS}</span>
            </SideBtn>
            {synRows.length > 0 && (
              <SideBtn label="Phe" on={synOn.length > 0} onClick={() => setPopup('synergy')} testId="formation-synergy-btn">
                <span className="fm-tab-pips">
                  {synOn.length ? synOn.map(r => <span key={r.faction} className="fm-bond-pip" style={{ background: r.faction === 'mixed' ? 'var(--color-cream)' : content.factions[r.faction]?.color }} />)
                    : <span className="fm-bond-pip is-empty" />}
                </span>
              </SideBtn>
            )}
            {(combosOn.length > 0 || combosNear.length > 0) && (
              <SideBtn label="Hợp Kích" on={combosOn.length > 0} onClick={() => setPopup('combos')} testId="formation-combos-btn">
                <ComboFaces combo={combosOn[0] ?? combosNear[0]!} dimmed={combosOn.length ? undefined : new Set((combosNear[0]!).heroes.filter(id => !onFieldIds.has(id)))} />
              </SideBtn>
            )}
            {advice.length > 0 && (
              <SideBtn label="Quân sư" warn={warnCount > 0} onClick={() => setPopup('advice')} testId="formation-advice-btn">
                <GameIcon id="ui_binhthu" size={28} label="Quân sư" />
              </SideBtn>
            )}
            {ruleChecks.length > 0 && (
              <SideBtn label="Luật" warn={ruleErrors.length > 0} on={!ruleErrors.length} onClick={() => setPopup('rules')} testId="formation-rules-btn">
                <GameIcon id="ui_codex" size={28} label="Luật" />
              </SideBtn>
            )}
          </div>
          {/* Linh Thú đứng sau đội, dùng chung cho mọi đội; chạm mở màn Linh Thú. Ẩn khi chưa mở ải 55. */}
          <PetSlot className="fm-pet" />
          {mealReady && (
            <div className="fm-meal">
              <SideBtn label={t('dorm.meal.name')} on={mealOn} testId="formation-meal"
                onClick={() => { useGame.getState().setMealOn(!mealOn); say(t(mealOn ? 'dorm.meal.off' : 'dorm.meal.on')); }}>
                <ItemIcon item={dormData.meal.item} size={26} detail={false} />
              </SideBtn>
            </div>
          )}
          {gate && <img src={assetUrl('/ui/gate/gate_0.webp')} alt="Cổng Thiên Thư" className="fm-gate" draggable={false} />}
        </div>
      </div>

      <PowerTug className="fm-tug" ours={power} theirs={gate || bossTeam || arenaTeam || multi ? 0 : enemyPower}
        note={(gate || bossTeam || arenaTeam || (multi && tab === 0)) && !lineup.length ? 'đang dùng đội chiến dịch' : undefined} />

      {/* Hàng thẻ: lọc bậc, "Chưa có", một dòng gợi ý; thẻ cuộn ngang. Thả con rối vào đây là gỡ. */}
      <div className={`fm-tray ${drag?.from === 'cell' ? 'is-drop-zone' : ''} ${over?.kind === 'bench' && drag?.from === 'cell' ? 'is-drop' : ''}`}
        data-drop-bench data-testid="formation-tray">
        <div className="fm-tray-head">
          <div className="fm-filters">
            {TIER_FILTERS.map(f => (
              <button key={f.value} type="button" data-sfx="none" className={`icon-btn fm-filter ${tierFilter === f.value ? 'is-on' : ''}`}
                style={f.value === 'all' ? undefined : { '--rc': rarityVar(f.value) } as CSSProperties} aria-pressed={tierFilter === f.value}
                aria-label={f.value === 'all' ? 'Mọi bậc' : `Bậc ${f.label}`} onClick={() => { uiSfx(); setTierFilter(f.value); }} data-testid={`tray-tier-${f.value}`}>
                <span className="icon-btn-disc"><span className={`fm-filter-t ${f.value === 'all' ? '' : 'is-tier'}`}>{f.label}</span></span>
              </button>
            ))}
            <button type="button" data-sfx="none" className={`icon-btn fm-filter is-wide ${showLocked ? 'is-on' : ''}`} aria-pressed={showLocked} aria-label="Hiện tướng chưa có"
              onClick={() => { uiSfx(); setShowLocked(v => !v); }} data-testid="tray-locked">
              <span className="icon-btn-disc"><span className="fm-filter-t is-small">Chưa có</span></span>
            </button>
          </div>
          <p className="fm-tray-hint" data-testid="formation-hint">{hintLine}</p>
          {selOnField ? (
            <Button size="sm" tone="dark" className="shrink-0" onClick={() => { remove(selected!); setSelected(null); }} data-testid="formation-unpick">Gỡ</Button>
          ) : canCopy ? (
            <Button size="sm" className="shrink-0" onClick={copyCampaign} data-testid="formation-copy">{lineup.length ? 'Chép lại' : 'Chép đội'}</Button>
          ) : null}
        </div>
        <div className="fm-strip no-scrollbar" data-testid="formation-strip"
          onWheel={e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY; }}>
          {bench.length === 0 && <p className="fm-strip-empty">Chưa có tướng bậc này.</p>}
          {bench.map(id => {
            const slot = lineup.find(s => s.heroId === id);
            const here = !!slot;
            const h = content.heroes[id]!;
            const owned = id in state.heroes;
            const banned = !!banOf(rules, h);
            const gone = away.has(id);
            const other = here ? -1 : otherTeam(id);
            return (
              <div key={id} className={`fm-card ${here ? 'is-here' : ''} ${selected === id ? 'is-held' : ''} ${drag?.from === 'bench' && drag.heroId === id ? 'is-dragging' : ''}`}
                data-banned={banned || undefined} data-away={gone || undefined} data-locked={!owned || undefined}
                {...(owned ? bind({ heroId: id, from: 'bench' }, true) : {})}>
                <HeroCard heroId={id} skin={skinFor(id)} size="row" look="bleed" slim role living={false} tier={heroTier(h, state.heroes[id])} owned={owned}
                  level={levels[id] ?? 1} selected={selected === id} resonance={resonating.has(id)} transcend={state.heroes[id]?.transcend}
                  dim={banned || gone || other >= 0 || (here && selected !== id)} away={gone} badge={banned ? (here ? 'Cấm, gỡ ra' : 'Cấm') : other >= 0 ? t('multi.form.in_team', { n: other + 1 }) : undefined}
                  onClick={() => tapRoster(id)} testId={`roster-${id}`} />
                {slot && <span className="fm-card-pos" data-testid={`roster-pos-${id}`}>{cellName(slot.cell)}</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Hàng đáy: Về tròn góc trái, Tự xếp, Lưu là icon; Vào trận là nút chữ duy nhất. */}
      <div className="fm-dock safe-bottom">
        {moving && otherTeam(moving) >= 0 && (
          <div className="fm-tc-hint" role="status" data-testid="formation-move-hint">
            <span className="min-w-0 flex-1">{t('multi.form.in_team_note', { name: content.heroes[moving]!.name, n: otherTeam(moving) + 1 })}</span>
            <Button size="sm" tone="ngoc" className="shrink-0 min-h-[44px]" onClick={() => moveHere(moving)} data-testid="formation-move-here">{t('multi.form.move')}</Button>
            <button type="button" className="fm-tc-x min-h-[44px] min-w-[44px]" aria-label="Bỏ gợi ý" onClick={() => { uiSfx(); setMoving(null); }}>Bỏ</button>
          </div>
        )}
        {swapHint && !moving && (
          <div className="fm-tc-hint" data-testid="formation-transfer-hint">
            <span className="min-w-0 flex-1">
              Truyền Công từ <b>{content.heroes[swapHint.from]!.name}</b> (cấp <span className="num">{swapHint.fromLv}</span>) sang <b>{content.heroes[swapHint.to]!.name}</b> (cấp <span className="num">{swapHint.toLv}</span>)?
            </span>
            <Button size="sm" tone="ngoc" className="shrink-0" onClick={() => setTransferOpen(true)} data-testid="formation-transfer-open">Truyền Công</Button>
            <button type="button" className="fm-tc-x" aria-label="Bỏ gợi ý" data-testid="formation-transfer-dismiss" onClick={() => { uiSfx(); setSwap(null); }}>Bỏ</button>
          </div>
        )}
        <div className="fm-dock-row">
          <RootBack testId="formation-back" onClick={multi ? () => go(multi.back) : special ? () => go(gate ? 'gate' : bossTeam ? 'boss' : arenaTeam ? 'arena' : mazeTeam ? 'maze' : 'tower') : endless ? () => go('endless') : undefined} />
          <button type="button" data-sfx="none" className="icon-btn icon-btn-sm" aria-label="Tự xếp" onClick={autoForm} data-testid="formation-auto">
            <span className="icon-btn-disc"><GameIcon id="ui_autoform" size={28} label="Tự xếp" /></span>
            <span className="icon-btn-label">Tự xếp</span>
          </button>
          <button type="button" data-sfx="none" className="icon-btn icon-btn-sm" aria-label="Lưu" onClick={save} data-tutorial="formation-save" data-testid="formation-save">
            <span className="icon-btn-disc"><GameIcon id="ui_save" size={28} label="Lưu" /></span>
            <span className="icon-btn-label">Lưu</span>
          </button>
          <Button tone="son" block shine={!errors.length} className="fm-fight" disabled={errors.length > 0 || (tower && !floor)} onClick={fight} data-testid="formation-fight">
            {errors.length ? errors[0] : fightLabel}
          </Button>
        </div>
      </div>

      {/* Popup Trận pháp: dòng Đang cộng ở đầu; chạm một trận để tắt popup và xem các ô cần đứng trên sân. */}
      {popup === 'forms' && (
        <Modal onClose={() => setPopup(null)} testId="formation-forms-popup">
          <Panel tone="ngoc" title="Trận pháp" className="px-3 pb-3">
            <p className="-mt-1 mb-2 text-center text-[11px] font-bold leading-snug text-muted">Đứng đủ hình thì cả đội được cộng. Xếp sai không sao, chỉ là không được cộng. Chạm một trận để xem ô cần đứng.</p>
            {(forms.length > 0 || bondsOn.length > 0) && (
              <ul className="fm-gains mb-2" data-testid="formation-gains">
                {forms.map(f => (
                  <li key={f.id} className="fm-gain is-form">
                    <span className="fm-gain-name text-ngoc">{f.name}</span>
                    <span className="fm-gain-val">cả đội {f.bonus.map(bonusText).join(', ')}</span>
                  </li>
                ))}
                {bondsOn.map(b => (
                  <li key={b.id} className="fm-gain">
                    <span className="fm-bond-pip" style={{ background: bondColor.get(b.id) }} />
                    <FitText className="fm-gain-name">{b.name}</FitText>
                    <span className="fm-gain-val">cả đội {bondText(b)}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="no-scrollbar max-h-[50vh] w-0 min-w-full space-y-1.5 overflow-y-auto">
              {content.formations.map(f => {
                const on = forms.some(x => x.id === f.id);
                const { cells, miss } = bestShape(f, occupied);
                const pv2 = preview === f.id;
                return (
                  <button key={f.id} data-sfx="none" data-testid={`formation-row-${f.id}`}
                    onClick={() => { uiSfx(); setPreview(pv2 || on ? null : f.id); setPopup(null); }}
                    className={`fm-row flex w-full items-center gap-2 px-2 py-1.5 text-left ${on ? 'is-on' : pv2 ? 'is-preview' : ''}`}>
                    <MiniShape cells={cells} on={on} />
                    <div className="min-w-0 flex-1">
                      <div className={`text-[13px] font-extrabold leading-tight ${on ? 'text-ngoc' : ''}`}>
                        {f.name} <span className="text-[11px] font-bold text-muted">{f.bonus.map(bonusText).join(', ')}</span>
                      </div>
                      <div className="text-[11px] text-muted">{f.sub}</div>
                      {f.liveDesc && <div className={`text-[11px] font-bold leading-snug ${on ? 'text-ngoc' : 'text-muted'}`}>Trong trận: {f.liveDesc}</div>}
                    </div>
                    <span className={`shrink-0 rounded-md border-2 border-outline px-1.5 text-[10px] font-extrabold ${on ? 'bg-ngoc text-outline' : pv2 ? 'bg-gold text-outline' : 'bg-ink text-muted'}`}>
                      {on ? 'Đang bật' : pv2 ? 'Đang xem' : `Thiếu ${miss}`}
                    </span>
                  </button>
                );
              })}
            </div>
            <Button size="sm" block className="mt-2.5" onClick={() => setPopup(null)}>Đóng</Button>
          </Panel>
        </Modal>
      )}

      {/* Popup Duyên: duyên đang bật lên đầu, chấm màu khớp chấm dưới chân con rối; tướng chưa có trên sân thì xám. */}
      {popup === 'bonds' && (
        <Modal onClose={() => setPopup(null)} testId="formation-bonds-popup">
          <Panel tone="ngoc" title="Duyên liên sách" className="px-3 pb-3">
            <p className="-mt-1 mb-2 text-center text-[11px] font-bold leading-snug text-muted">Đủ người trên sân thì cả đội được cộng. Một người tung tuyệt kỹ, người còn lại được {BOND_RAGE} nộ.</p>
            <div className="no-scrollbar max-h-[56vh] w-0 min-w-full space-y-1.5 overflow-y-auto">
              {[...bondsOn, ...content.bonds.filter(b => !bondColor.has(b.id))].map(b => {
                const color = bondColor.get(b.id);
                const have = b.heroes.filter(id => lineup.some(s => s.heroId === id)).length;
                return (
                  <div key={b.id} className={`fm-row px-2 py-1.5 ${color ? 'is-bond' : ''}`} data-testid={`bond-row-${b.id}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        {color && <span className="fm-bond-pip" style={{ background: color }} />}
                        <span className={`text-[13px] font-extrabold ${color ? 'text-win' : ''}`}>{b.name}</span>
                      </span>
                      <span className="shrink-0 text-[11px] font-bold text-muted">{bondText(b)}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-1">
                      {b.heroes.map(id => {
                        const here = lineup.some(s => s.heroId === id);
                        return <Portrait key={id} heroId={id} className={`w-7 rounded-lg border-2 ${here ? '' : 'opacity-35 grayscale'}`} />;
                      })}
                      <FitText className="ml-1 min-w-0 flex-1 text-[11px] text-muted">{b.sub}</FitText>
                      <span className={`shrink-0 rounded-md border-2 border-outline px-1.5 text-[10px] font-extrabold ${color ? 'bg-win text-outline' : 'bg-ink text-muted'}`}>
                        {color ? 'Đang bật' : `${have}/${b.heroes.length}`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            <Button size="sm" block className="mt-2.5" onClick={() => setPopup(null)}>Đóng</Button>
          </Panel>
        </Modal>
      )}

      {/* Popup Đội đã lưu: ba ô có tên; Dùng thay đội đang xếp, Lưu chép đội đang xếp vào ô, Đổi tên, Xóa. */}
      {popup === 'teams' && (
        <Modal onClose={() => { setPopup(null); setRenaming(null); }} testId="formation-teams-popup">
          <Panel tone="ngoc" title="Đội đã lưu" className="px-3 pb-3">
            <p className="-mt-1 mb-2 text-center text-[11px] font-bold leading-snug text-muted">Mỗi chế độ giữ {SAVED_TEAMS} đội. Lưu đội đang xếp vào một ô, lần sau chạm Dùng là đổi nhanh.</p>
            <div className="tc-tools" role="group" aria-label={t('team_code.tools.title')}>
              <button type="button" className="tc-tool" data-sfx="none" disabled={!teamCode} onClick={() => void copyCode()} data-testid="team-code-copy">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg>
                {t('team_code.tools.copy')}
              </button>
              <button type="button" className="tc-tool" data-sfx="none" onClick={() => { uiSfx(); setPasting(''); }} data-testid="team-code-paste">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 5H6a1 1 0 0 0-1 1v14h14V6a1 1 0 0 0-1-1h-3" /><rect x="9" y="3" width="6" height="4" rx="1" /><path d="M12 10v6m-3-3 3 3 3-3" /></svg>
                {t('team_code.tools.paste')}
              </button>
              <button type="button" className="tc-tool" data-sfx="none" disabled={!teamCode} onClick={() => { uiSfx(); setSharing(true); }} data-testid="team-code-share">
                <img src={assetUrl('/ui/buttons/chia_se.webp')} alt="" />
                {t('team_code.tools.share')}
              </button>
            </div>
            {multi && <Button size="sm" block className="mb-2 min-h-[44px]" onClick={() => void copyAll()} data-testid="team-code-copy-all">{t('multi.code.copy')}</Button>}
            <p className="mb-2 text-center text-[11px] font-bold leading-snug text-muted">{t('team_code.tools.hint')}</p>
            <div className="space-y-1.5">
              {saved.map((t, i) => (
                <div key={i} className={`fm-row px-2 py-1.5 ${t ? 'is-bond' : ''}`} data-testid={`team-slot-${i}`}>
                  {renaming?.index === i ? (
                    <form className="flex items-center gap-1.5" onSubmit={e => { e.preventDefault(); if (teamCmd({ kind: 'rename_team', lineup: key, index: i, name: renaming.name }, 'Đã đổi tên đội.')) setRenaming(null); }}>
                      <input className="fm-team-input min-w-0 flex-1" value={renaming.name} maxLength={TEAM_NAME_MAX} autoFocus
                        onChange={e => setRenaming({ index: i, name: e.target.value })} data-testid={`team-name-input-${i}`} />
                      <Button size="sm" tone="ngoc" type="submit" data-testid={`team-name-ok-${i}`}>Xong</Button>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[13px] font-extrabold ${t ? 'text-win' : 'text-muted'}`}>{t ? t.name : `Ô ${i + 1} trống`}</span>
                      {t && <button type="button" data-sfx="none" className="text-[11px] font-bold text-muted underline" onClick={() => { uiSfx(); setRenaming({ index: i, name: t.name }); }} data-testid={`team-rename-${i}`}>Đổi tên</button>}
                    </div>
                  )}
                  {t && (
                    <div className="mt-1 flex items-center gap-1">
                      {t.slots.map(sl => <Portrait key={sl.heroId} heroId={sl.heroId} className={`w-7 rounded-lg border-2 ${sl.heroId in state.heroes ? '' : 'opacity-35 grayscale'}`} />)}
                    </div>
                  )}
                  <div className="mt-1.5 flex gap-1.5">
                    <Button size="sm" tone="son" className="flex-1" disabled={!t} onClick={() => { if (teamCmd({ kind: 'load_team', lineup: key, index: i }, <>Đang dùng {t?.name}.</>)) setPopup(null); }} data-testid={`team-load-${i}`}>Dùng</Button>
                    <Button size="sm" tone="ngoc" className="flex-1" disabled={!lineup.length} onClick={() => teamCmd({ kind: 'save_team', lineup: key, index: i }, <>Đã lưu vào {t?.name ?? `Đội ${i + 1}`}.</>)} data-testid={`team-save-${i}`}>{t ? 'Lưu đè' : 'Lưu vào đây'}</Button>
                    {t && <Button size="sm" tone="dark" onClick={() => teamCmd({ kind: 'clear_team', lineup: key, index: i }, 'Đã xóa ô đội.')} data-testid={`team-clear-${i}`}>Xóa</Button>}
                  </div>
                </div>
              ))}
            </div>
            <Button size="sm" block className="mt-2.5" onClick={() => { setPopup(null); setRenaming(null); }}>Đóng</Button>
          </Panel>
        </Modal>
      )}

      {/* Popup Thưởng phe: mỗi phe một dòng, mốc đang bật sáng, phe có người trên sân lên đầu; Liên Quân cuối. */}
      {popup === 'synergy' && (
        <Modal onClose={() => setPopup(null)} testId="formation-synergy-popup">
          <Panel tone="ngoc" title="Thưởng phe" className="px-3 pb-3">
            <p className="-mt-1 mb-2 text-center text-[11px] font-bold leading-snug text-muted">Đủ 3, 4, 5 tướng cùng phe thì các tướng phe đó được cộng. Không phe nào đủ 3 thì cả đội nhận Liên Quân theo số phe khác nhau.</p>
            <div className="no-scrollbar max-h-[56vh] w-0 min-w-full space-y-1.5 overflow-y-auto">
              {synRows.map(r => {
                const mixed = r.faction === 'mixed';
                const color = mixed ? 'var(--color-cream)' : content.factions[r.faction]?.color;
                return (
                  <div key={r.faction} className={`fm-row px-2 py-1.5 ${r.active ? 'is-bond' : ''}`} data-testid={`synergy-row-${r.faction}`} data-active={r.active || undefined}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="fm-bond-pip" style={{ background: color }} />
                        <span className={`text-[13px] font-extrabold ${r.active ? 'text-win' : ''}`}>{mixed ? r.name : `${content.factions[r.faction]?.name ?? r.faction}: ${r.name}`}</span>
                      </span>
                      <span className={`shrink-0 rounded-md border-2 border-outline px-1.5 text-[10px] font-extrabold ${r.active ? 'bg-win text-outline' : 'bg-ink text-muted'}`}>
                        {mixed ? `${r.count} phe` : `${r.count}/5`}
                      </span>
                    </div>
                    <div className="text-[11px] text-muted">{r.desc}</div>
                    <ul className="mt-0.5 space-y-0.5">
                      {r.tiers.map(t => (
                        <li key={t.n} className={`text-[11px] font-bold leading-snug ${r.active === t.n ? 'text-ngoc' : 'text-muted'}`}>
                          {mixed ? `${t.n} phe` : `${t.n} tướng`}: {mixed ? 'cả đội ' : ''}{t.bonus.map(b => bonusText(b as Bonus)).join(', ')}{r.active === t.n ? ' (đang bật)' : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
            <Button size="sm" block className="mt-2.5" onClick={() => setPopup(null)}>Đóng</Button>
          </Panel>
        </Modal>
      )}

      {/* Popup Hợp Kích: cặp đủ hai người sáng, cặp thiếu một người đã sở hữu thì mờ; chạm một cặp xem điều kiện. */}
      {popup === 'combos' && (
        <Modal onClose={() => setPopup(null)} testId="formation-combos-popup">
          <Panel tone="ngoc" title="Hợp Kích" className="px-3 pb-3">
            <div className="fm-combos-list" data-testid="formation-combos">
              {[...combosOn, ...combosNear].map(c => {
                const on = combosOn.includes(c);
                return (
                  <button key={c.id} type="button" data-sfx="none" data-testid={`combo-${c.id}`} data-on={on || undefined}
                    onClick={() => { uiSfx(); setPopup(null); setComboPeek(c.id); }}
                    className={`fm-combo ${on ? 'is-on' : 'is-near'}`} style={{ '--cc': c.color } as CSSProperties}>
                    <ComboFaces combo={c} dimmed={on ? undefined : new Set(c.heroes.filter(id => !onFieldIds.has(id)))} />
                    <span className="fm-combo-name">{c.name}</span>
                    <span className="fm-combo-state">{on ? 'Đủ đôi' : 'Thiếu một người'}</span>
                  </button>
                );
              })}
            </div>
            <Button size="sm" block className="mt-2.5" onClick={() => setPopup(null)}>Đóng</Button>
          </Panel>
        </Modal>
      )}

      {/* Popup Quân sư: mọi lời khuyên vị trí, mỗi dòng có nhãn Cần sửa, Gợi ý hoặc Chuẩn. */}
      {popup === 'advice' && (
        <Modal onClose={() => setPopup(null)} testId="formation-advice-popup">
          <Panel tone={warnCount ? 'son' : 'ngoc'} title="Quân sư nói" className="px-3 pb-3">
            <ul className="paper space-y-2 px-2.5 py-2" data-testid="advice">
              {advice.map((a, i) => (
                <li key={i} className="flex items-start gap-2 text-[12px] font-bold leading-snug">
                  <span className={`mt-0.5 shrink-0 rounded-md border-2 border-outline px-1 text-[10px] font-extrabold ${ADVICE_TAG[a.level].cls}`}>{ADVICE_TAG[a.level].label}</span>
                  <span>{a.text}</span>
                </li>
              ))}
            </ul>
            <Button size="sm" block className="mt-2.5" onClick={() => setPopup(null)}>Đóng</Button>
          </Panel>
        </Modal>
      )}

      {/* Popup Luật tầng kế của tháp: mỗi luật đạt hay vi phạm, câu báo nêu tên tướng phạm. */}
      {popup === 'rules' && floor && (
        <Modal onClose={() => setPopup(null)} testId="formation-rules-popup">
          <Panel tone={ruleErrors.length ? 'son' : 'ngoc'} title={`Luật tầng ${floor.floor}`} className="px-3 pb-3">
            <p className="-mt-1 mb-2 text-center text-[11px] font-bold text-muted">{ruleErrors.length ? 'Đội phạm luật thì chưa leo được' : 'Đội đạt mọi luật'}</p>
            <ul className="paper space-y-2 px-2.5 py-2" data-testid="rules">
              {ruleChecks.map(({ rule, err }, i) => (
                <li key={i} className="flex items-start gap-2 text-[12px] font-bold leading-snug" data-testid={`rule-${i}`} data-ok={err ? 'false' : 'true'}>
                  <span className={`mt-0.5 shrink-0 rounded-md border-2 border-outline px-1 text-[10px] font-extrabold ${err ? 'bg-son text-cream' : 'bg-ngoc text-outline'}`}>
                    {err ? 'Vi phạm' : 'Đạt'}
                  </span>
                  <span className="min-w-0">
                    <span className={err ? 'text-son-deep' : 'text-ngoc-deep'}>{ruleLabel(rule)}</span>
                    {err && <span className="block text-muted">{err}</span>}
                  </span>
                </li>
              ))}
            </ul>
            <Button size="sm" block className="mt-2.5" onClick={() => setPopup(null)}>Đóng</Button>
          </Panel>
        </Modal>
      )}

      {/* Hợp Kích: câu sub, hai tướng (mờ người chưa trên sân), điều kiện bật và đòn thêm sinh từ dữ liệu. */}
      {comboPeekDef && (
        <Modal onClose={() => setComboPeek(null)} testId="formation-combo-popup">
          <Panel tone="ngoc" title={comboPeekDef.name} className="px-3 pb-3">
            <p className="-mt-1 mb-2 text-center text-[12px] font-bold italic leading-snug text-muted">{comboPeekDef.sub}</p>
            <div className="mb-2 flex items-start justify-center gap-3">
              {comboPeekDef.heroes.map(id => (
                <span key={id} className="flex w-20 flex-col items-center gap-1">
                  <Portrait heroId={id} className={`w-14 rounded-lg border-2 ${onFieldIds.has(id) ? '' : 'opacity-40 grayscale'}`} />
                  <FitText className="w-full text-center text-[11px] font-extrabold">{content.heroes[id]?.name ?? id}</FitText>
                  <span className={`text-[10px] font-bold ${onFieldIds.has(id) ? 'text-win' : 'text-muted'}`}>
                    {onFieldIds.has(id) ? 'Trên sân' : id in state.heroes ? 'Chưa lên sân' : 'Chưa có'}
                  </span>
                </span>
              ))}
            </div>
            <div className="fm-peek-box space-y-1">
              <div className="fm-peek-h">Điều kiện</div>
              <p>Cả hai cùng trên sân. Một người tung tuyệt kỹ khi người kia còn sống, có từ {comboRules.partnerRage} nộ và không bị khống chế: hai người cùng tung tuyệt kỹ lên một mục tiêu, cả hai về 0 nộ.</p>
              <p>Sát thương hai tuyệt kỹ nhân {String(comboPeekDef.mult ?? comboRules.mult).replace('.', ',')}. Tối đa {comboRules.maxPerBattle} lần mỗi cặp mỗi trận.</p>
              {comboPeekDef.extra && comboPeekDef.extra.length > 0 && <p>Đòn thêm: {effectsText(comboPeekDef.extra).join(' ')}</p>}
            </div>
            <Button size="sm" block className="mt-2.5" onClick={() => setComboPeek(null)}>Đóng</Button>
          </Panel>
        </Modal>
      )}

      {transferOpen && swapHint && (
        <TransferSheet from={swapHint.from} to={swapHint.to} lineupsDefault={false} state={state}
          run={cmd => dispatch(cmd)} onClose={() => setTransferOpen(false)} />
      )}

      {peek && <HeroPeek heroId={peek} onField={lineup.some(s => s.heroId === peek)} level={levels[peek] ?? 1}
        power={peek in state.heroes ? heroPower(state, peek) : null} owned={peek in state.heroes} tier={heroTier(content.heroes[peek]!, state.heroes[peek])}
        canPlace={!pickError(peek)} onClose={() => setPeek(null)}
        onPlace={() => { const id = peek; setPeek(null); tapRoster(id); }}
        onRemove={() => { const id = peek; setPeek(null); remove(id); }}
        onDetail={() => { const id = peek; setPeek(null); openHero(id); }} />}

      {pasting !== null && <PasteTeam state={state} rules={rules} max={fieldMax} target={title} initial={pasting} onApply={applyCode} onApplyAll={multi ? applyAll : undefined} onClose={() => setPasting(null)} />}
      {sharing && teamCode && (
        <ShareCardSheet title={t('team_code.card.title')} fileName="nano-loan-gioi-doi-hinh" text={t('team_code.card.text', { code: teamCode })}
          make={() => teamCard({ slots: lineup, formation: formationNameOf(lineup) || t('team_code.look.no_formation'), power, code: teamCode })}
          onClose={() => setSharing(false)} />
      )}

      <Toast ref={toast} />
      {drag && createPortal(
        <div ref={ghost} className="fm-ghost" data-testid="formation-ghost"
          style={{ transform: `translate(${pos.current.x}px, ${pos.current.y}px) translate(-50%, -112%) rotate(-4deg)` }}>
          <Portrait heroId={drag.heroId} skin={skinFor(drag.heroId)} className="w-16 rounded-xl border-2" />
        </div>,
        document.body
      )}
    </div>
  );
}
