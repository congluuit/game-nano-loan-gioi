// Màn Kho trang bị.
// Kho: số món trên sức chứa, nút mở rộng (expand_bag); lọc ô, bậc, phẩm, bộ; sắp xếp; lưới EquipCard ảo hóa theo hàng.
// Chi tiết món (bảng trượt từ đáy): chỉ số chính đã cường hóa, dòng phụ, bộ 2 và 4 món, so sánh với món đang mặc cùng ô của tướng
// đang chọn (mũi tên theo điểm cả bộ đồ loadoutScore như Mặc tốt nhất, chênh lệch từng chỉ số, lực chiến sau khi mặc); nút Mặc, Tháo, Cường hóa (giữ để liên tục),
// Chuyển cấp. Chế độ Hợp nhất (chọn đúng 3 món cùng bậc cùng phẩm), Phân rã (chọn nhiều), Rèn (chọn bậc).
// Có useGame.equipPick thì đang chọn món cho một ô của một tướng: chỉ hiện món đúng ô, Mặc xong và Về quay lại màn Tướng chi tiết.
// Mọi chi phí lấy từ hàm của @nxt/core (enhanceCost, transferCost, mergeCost, forgeCost, dismantleValue, expandCost); màn không tự tính giá.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from 'react';
import {
  apply, bagCount, blueprintItem, defaultContent, dismantleValue, enhanceCost, equipBonuses, expandCost, forgeCost, gearScore, loadoutScore,
  mainBonus, makeCtx, mergeCost, scoreOptsOf, slotOf, transferCost
} from '@nxt/core';
import type { ApplyResult, Command, EquipState, PlayerState } from '@nxt/core';
import { content, EQUIP_RARITIES, EQUIP_SLOTS, equipment as data, equipRarityById, equipSetById, equipSlotIndex, itemDef, maxTierAt } from '@nxt/data';
import type { EquipRarity, EquipSlot, Reward } from '@nxt/data';
import type { StatKey } from '@nxt/sim';
import { heroPower, useGame } from '../store';
import { Button, CloseButton, JadeButton, fmt, Modal, Panel, Pill, Portrait, short, Toast, uiSfx, FitText } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ItemIcon } from '../components/ItemIcon';
import { ScreenShell } from '../components/ScreenShell';
import { EnhanceFx } from '../components/EnhanceFx';
import { PowerDelta, PowerGlyph } from '../components/PowerNumber';
import { DeltaArrow, EquipCard, equipName, equipRarityColor, inkTint, pct, rarityColor, rarityName, setColor, slotName, statName } from '../components/EquipCard';
import { equipSfx } from '../../audio/equip';
import '../components/equip.css';

type Mode = 'bag' | 'merge' | 'dismantle' | 'forge';
type SortKey = 'score' | 'tier' | 'rarity' | 'plus' | 'new';

interface Row { id: string; eq: EquipState; slot: EquipSlot; score: number; seq: number }

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'score', label: 'Mạnh nhất' },
  { value: 'tier', label: 'Bậc cao' },
  { value: 'rarity', label: 'Phẩm cao' },
  { value: 'plus', label: 'Cường hóa' },
  { value: 'new', label: 'Mới nhận' }
];
const STAT_ORDER: readonly StatKey[] = ['hp', 'atk', 'def', 'spd', 'crit', 'dodge', 'rageGain'];
const GOLD = 'vang';
const STONE = 'da_cuonghoa';
const DUST = 'bui_tinhluyen';
const GEM = 'kimcuong';
/** Tiền của kho ở hàng tiền đỉnh ScreenShell. */
const EQ_CURRENCIES = [GOLD, STONE, DUST, GEM] as const;
const MODE_TABS = [
  { id: 'bag', label: 'Kho', testId: 'eq-mode-bag' }, { id: 'merge', label: 'Hợp nhất', testId: 'eq-mode-merge' },
  { id: 'dismantle', label: 'Phân rã', testId: 'eq-mode-dismantle' }, { id: 'forge', label: 'Rèn', testId: 'eq-mode-forge' }
];
const MAX_TIER = data.tiers.length;

/** Giữ nút Cường hóa quá ngưỡng này thì lên liên tục; nhả sớm hơn là lên một cấp. Cùng nhịp với Lên max ở màn Tướng chi tiết. */
const HOLD_DELAY = 260;
const HOLD_STEP = 120;

// Tiện ích

const haveOf = (state: PlayerState, item: string) => state.items[item] ?? 0;
const canPay = (state: PlayerState, cost: Reward | null) => !!cost && cost.every(c => haveOf(state, c.item) >= c.qty);
const seqOf = (id: string) => Number(id.slice(1)) || 0;
const rarityRank = (r: EquipRarity) => EQUIP_RARITIES.indexOf(r);
const isBig = (plus: number) => plus % 5 === 0 || plus >= data.enhance.maxPlus;

function sumReward(list: Reward[]): Reward {
  const m = new Map<string, number>();
  for (const r of list) for (const x of r) m.set(x.item, (m.get(x.item) ?? 0) + x.qty);
  return [...m].filter(([, q]) => q > 0).map(([item, qty]) => ({ item, qty }));
}

/** Món tướng đang mặc ở ô slot (bỏ qua id hỏng hoặc owner lệch). */
function wornOf(state: PlayerState, heroId: string | null, slot: EquipSlot): { id: string; eq: EquipState } | null {
  if (!heroId) return null;
  const id = state.heroes[heroId]?.equip[equipSlotIndex(slot)];
  const eq = id ? state.equipment[id] : undefined;
  return id && eq && eq.owner === heroId ? { id, eq } : null;
}

/**
 * Điểm cả bộ đồ của tướng đổi bao nhiêu nếu mặc món này vào ô của nó (loadoutScore: điểm món cộng hiệu ứng bộ, cùng cách
 * với Mặc tốt nhất). Dương là tốt hơn. Món đang mặc ở ô khác của chính tướng đó coi như chuyển ô (không tính hai lần).
 */
function swapGain(state: PlayerState, heroId: string, slot: EquipSlot, id: string, eq: EquipState): number {
  const opts = scoreOptsOf(heroId, defaultContent());
  const before: EquipState[] = [];
  const after: EquipState[] = [eq];
  for (const s of EQUIP_SLOTS) {
    const w = wornOf(state, heroId, s);
    if (!w) continue;
    before.push(w.eq);
    if (s !== slot && w.id !== id) after.push(w.eq);
  }
  return loadoutScore(after, data, opts) - loadoutScore(before, data, opts);
}

const gainDir = (gain: number, hasWorn: boolean): 'up' | 'down' | 'same' =>
  !hasWorn && gain >= 0 ? 'up' : gain > 0.005 ? 'up' : gain < -0.005 ? 'down' : 'same';

function statSum(eq: EquipState | undefined): Map<StatKey, number> {
  const m = new Map<StatKey, number>();
  if (eq) for (const b of equipBonuses(eq, data)) m.set(b.stat, (m.get(b.stat) ?? 0) + b.value);
  return m;
}

/** Lực chiến của tướng nếu mặc món này (chạy thử lệnh equip trên bản sao state); null khi lệnh từ chối. */
function powerIfEquip(state: PlayerState, heroId: string, equipId: string): number | null {
  const r = apply(state, { kind: 'equip', heroId, equipId }, makeCtx(Date.now(), 1, false));
  return r.ok ? heroPower(r.state, heroId) : null;
}

/** Tướng đã có: đội hình chiến dịch trước, rồi cấp cao trước. */
function ownedHeroes(state: PlayerState): string[] {
  const lineup = state.lineups.campaign.map(s => s.heroId);
  const rest = Object.keys(state.heroes).filter(id => !lineup.includes(id) && content.heroes[id])
    .sort((a, b) => (state.heroes[b]!.level - state.heroes[a]!.level) || a.localeCompare(b));
  return [...lineup.filter(id => state.heroes[id]), ...rest];
}

/** Một chi phí: icon vật phẩm và số cần, đỏ khi thiếu. */
function CostTag({ item, qty, have, size = 20, dark }: { item: string; qty: number; have: number; size?: number; dark?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-lg px-1 ${dark ? 'bg-outline/15' : 'bg-ink/45'}`}>
      <ItemIcon item={item} qty={qty} size={size} />
      <span className={`num text-[13px] font-extrabold ${have < qty ? 'text-lose' : ''}`}>{short(qty)}</span>
    </span>
  );
}

function RewardTags({ reward }: { reward: Reward }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {reward.map(r => (
        <span key={r.item} className="inline-flex items-center gap-1 rounded-lg bg-ink/45 px-1">
          <ItemIcon item={r.item} qty={r.qty} size={20} />
          <span className="num text-[13px] font-extrabold text-win">+{short(r.qty)}</span>
        </span>
      ))}
    </span>
  );
}

/** Nút giữ để lặp: chạm nhanh gọi onTap, giữ quá HOLD_DELAY thì gọi onStep mỗi HOLD_STEP tới khi onStep trả false hoặc nhả tay. */
function useHold(onTap: () => void, onStep: () => boolean) {
  const hold = useRef<{ timer: number; iv: number } | null>(null);
  const fns = useRef({ onTap, onStep });
  fns.current = { onTap, onStep };
  const stop = useCallback(() => {
    const cur = hold.current;
    if (!cur) return;
    clearTimeout(cur.timer);
    clearInterval(cur.iv);
    hold.current = null;
  }, []);
  useEffect(() => stop, [stop]);
  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || hold.current) return;
    const cur = { timer: 0, iv: 0 };
    hold.current = cur;
    const step = () => { if (hold.current === cur && !fns.current.onStep()) stop(); };
    cur.timer = window.setTimeout(() => {
      if (hold.current !== cur) return;
      cur.timer = 0;
      step();
      if (hold.current === cur) cur.iv = window.setInterval(step, HOLD_STEP);
    }, HOLD_DELAY);
    // Nhả ngón ở đâu cũng dừng, kể cả khi nút đã bị khóa giữa chừng (nút disabled không nhận pointerup).
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (hold.current !== cur) return;
      const quickTap = cur.timer !== 0 && ev.type === 'pointerup';
      stop();
      if (quickTap) fns.current.onTap();
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  return { onPointerDown, stop };
}

// Lưới ảo hóa

const GRID_COLS = 5;
const GRID_GAP = 8;
/** Chừa phía trên mỗi hàng cho nhãn thứ tự chọn (nhô lên khỏi thẻ). */
const GRID_PAD = 10;

/** Lưới thẻ món theo hàng; chỉ dựng các hàng trong khung nhìn (cộng 2 hàng đệm) để kho 500 món vẫn cuộn mượt. */
function VirtualGrid({ rows, resetKey, render, empty }: { rows: Row[]; resetKey: string; render: (row: Row, size: number) => ReactNode; empty: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [top, setTop] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // clientWidth gồm cả padding ngang (px-3): trừ ra để cột cuối không tràn mép phải.
    const measure = () => {
      const cs = getComputedStyle(el);
      setBox({ w: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), h: el.clientHeight });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { if (ref.current) ref.current.scrollTop = 0; setTop(0); }, [resetKey]);

  const size = box.w > 0 ? Math.floor((box.w - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS) : 64;
  const rowH = size + GRID_PAD + 4;
  const lines = Math.ceil(rows.length / GRID_COLS);
  const first = Math.max(0, Math.floor(top / rowH) - 2);
  const last = Math.min(lines, Math.ceil((top + box.h) / rowH) + 2);
  const visible: number[] = [];
  for (let r = first; r < last; r++) visible.push(r);

  return (
    <div ref={ref} className="eq-grid-scroll flex-1 px-3" onScroll={e => setTop(e.currentTarget.scrollTop)} data-testid="eq-grid">
      {rows.length === 0 ? empty : (
        <div className="relative" style={{ height: lines * rowH + GRID_PAD + 12 }}>
          {box.w > 0 && visible.map(r => (
            <div key={r} className="eq-grid-row" style={{ top: GRID_PAD + r * rowH, gridTemplateColumns: `repeat(${GRID_COLS}, ${size}px)`, gap: GRID_GAP }}>
              {rows.slice(r * GRID_COLS, r * GRID_COLS + GRID_COLS).map(row => render(row, size))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Màn

export function Equipment() {
  const state = useGame(s => s.state);
  const pick = useGame(s => s.equipPick);
  const heroDetailId = useGame(s => s.heroDetailId);
  const go = useGame(s => s.go);
  const dispatch = useGame(s => s.dispatch);
  const dispatchAsync = useGame(s => s.dispatchAsync);
  const showReward = useGame(s => s.showReward);
  const toast = useRef<ToastHandle>(null);

  const [mode, setMode] = useState<Mode>('bag');
  const [slot, setSlot] = useState<EquipSlot | 'all'>('all');
  const [tier, setTier] = useState(0);
  const [rarity, setRarity] = useState<EquipRarity | 'all'>('all');
  const [setF, setSetF] = useState('all');
  const [sort, setSort] = useState<SortKey>('score');
  const [selected, setSelected] = useState<string | null>(null);
  const [mergeSel, setMergeSel] = useState<string[]>([]);
  const [disSel, setDisSel] = useState<string[]>([]);
  const [expandOpen, setExpandOpen] = useState(false);
  const [disConfirm, setDisConfirm] = useState(false);
  const [cmpHero, setCmpHero] = useState<string | null>(() => {
    if (pick) return pick.heroId;
    const s = useGame.getState().state;
    if (heroDetailId && s.heroes[heroDetailId]) return heroDetailId;
    return ownedHeroes(s)[0] ?? null;
  });

  const run = useCallback((cmd: Command): ApplyResult => {
    const r = dispatch(cmd);
    if (!r.ok) toast.current?.show(r.error, 2600);
    return r;
  }, [dispatch]);
  /** Hợp nhất, rèn (ra món ngẫu nhiên): có server thì chờ server quay, khóa nút trong lúc chờ. */
  const [waiting, setWaiting] = useState(false);
  const runAsync = useCallback(async (cmd: Command): Promise<ApplyResult> => {
    setWaiting(true);
    const r = await dispatchAsync(cmd);
    setWaiting(false);
    if (!r.ok) toast.current?.show(r.error, 2600);
    return r;
  }, [dispatchAsync]);

  const pickSlot = pick?.slot ?? null;
  const effSlot = pickSlot ?? slot;
  const all = useMemo<Row[]>(() => Object.entries(state.equipment).map(([id, eq]) => ({
    id, eq, slot: slotOf(eq, data), score: gearScore(eq, data), seq: seqOf(id)
  })), [state.equipment]);

  const pickWorn = pick ? wornOf(state, pick.heroId, pick.slot) : null;
  const pickWornId = pickWorn?.id ?? null;
  const rows = useMemo(() => {
    let list = all.filter(r =>
      (effSlot === 'all' || r.slot === effSlot) && (!tier || r.eq.tier === tier) && (rarity === 'all' || r.eq.rarity === rarity) &&
      (setF === 'all' || r.eq.set === setF));
    if (mode === 'merge') list = list.filter(r => !r.eq.owner && r.eq.tier < MAX_TIER);
    if (mode === 'dismantle') list = list.filter(r => !r.eq.owner);
    if (pickWornId) list = list.filter(r => r.id !== pickWornId);
    const by: Record<SortKey, (a: Row, b: Row) => number> = {
      score: (a, b) => b.score - a.score,
      tier: (a, b) => b.eq.tier - a.eq.tier || rarityRank(b.eq.rarity) - rarityRank(a.eq.rarity),
      rarity: (a, b) => rarityRank(b.eq.rarity) - rarityRank(a.eq.rarity) || b.eq.tier - a.eq.tier,
      plus: (a, b) => b.eq.plus - a.eq.plus,
      new: () => 0
    };
    // Gộp, phân rã: món yếu lên trước cho dễ chọn.
    const dir = mode === 'merge' || mode === 'dismantle' ? -1 : 1;
    return list.sort((a, b) => dir * (by[sort](a, b) || b.score - a.score) || b.seq - a.seq);
  }, [all, effSlot, tier, rarity, setF, mode, sort, pickWornId]);

  const count = bagCount(state);
  const cap = state.equipBag.cap;
  const sel = selected ? state.equipment[selected] : undefined;
  useEffect(() => { if (selected && !state.equipment[selected]) setSelected(null); }, [selected, state.equipment]);
  useEffect(() => {
    setMergeSel(s => s.filter(id => state.equipment[id] && !state.equipment[id]!.owner));
    setDisSel(s => s.filter(id => state.equipment[id] && !state.equipment[id]!.owner));
  }, [state.equipment]);

  const switchMode = (m: Mode) => { setMode(m); setSelected(null); setMergeSel([]); setDisSel([]); };
  const back = () => go(pick ? 'hero_detail' : 'heroes');

  // Hợp nhất
  const mergeHead = mergeSel[0] ? state.equipment[mergeSel[0]] : undefined;
  const mergeOk = (eq: EquipState) => !mergeHead || (eq.tier === mergeHead.tier && eq.rarity === mergeHead.rarity);
  const toggleMerge = (id: string) => {
    // Món khóa không làm nguyên liệu hợp nhất.
    if (state.equipment[id]?.locked) { toast.current?.show('Món đang khóa, mở khóa ở chi tiết món trước', 2200); return; }
    uiSfx();
    setMergeSel(s => s.includes(id) ? s.filter(x => x !== id) : s.length >= 3 ? s : [...s, id]);
  };
  /** Chọn nhanh: nhóm (bậc, phẩm) thấp nhất trong bộ lọc có đủ 3 món, lấy 3 món yếu nhất. */
  const autoMerge = () => {
    uiSfx();
    const groups = new Map<string, Row[]>();
    for (const r of rows) {
      if (r.eq.locked) continue;
      const k = `${r.eq.tier}:${r.eq.rarity}`;
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    const ok = [...groups.values()].filter(g => g.length >= 3)
      .sort((a, b) => a[0]!.eq.tier - b[0]!.eq.tier || rarityRank(a[0]!.eq.rarity) - rarityRank(b[0]!.eq.rarity))[0];
    if (!ok) { toast.current?.show('Không có 3 món nào cùng bậc cùng phẩm', 2200); return; }
    setMergeSel(ok.slice().sort((a, b) => a.score - b.score).slice(0, 3).map(r => r.id));
  };
  /** Hợp nhất hết theo bộ lọc bậc, phẩm đang chọn (merge_bulk); không lọc bậc thì tới bậc dưới bậc cao nhất. */
  const doMergeBulk = async () => {
    if (waiting) return;
    const r = await runAsync({ kind: 'merge_bulk', maxTier: tier > 0 ? Math.min(tier, MAX_TIER - 1) : MAX_TIER - 1, ...(rarity !== 'all' ? { rarities: [rarity] } : {}) });
    if (!r.ok) return;
    equipSfx.merge();
    setMergeSel([]);
    toast.current?.show(`Đã hợp nhất ${String(r.result.meta?.['count'] ?? 0)} lần`, 2000);
    showReward(r.result.reward, r.result.equips ?? []);
  };
  const doMerge = async () => {
    if (waiting) return;
    const r = await runAsync({ kind: 'merge', equipIds: mergeSel });
    if (!r.ok) return;
    equipSfx.merge();
    setMergeSel([]);
    showReward(r.result.reward, r.result.equips ?? []);
  };

  // Phân rã
  const toggleDis = (id: string) => {
    if (state.equipment[id]?.locked) { toast.current?.show('Món đang khóa, mở khóa ở chi tiết món trước', 2200); return; }
    uiSfx(); setDisSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  };
  const selectRarity = (r: EquipRarity) => {
    uiSfx();
    const ids = rows.filter(x => x.eq.rarity === r && !x.eq.locked).map(x => x.id);
    setDisSel(s => [...new Set([...s, ...ids])]);
  };
  const disEqs = disSel.map(id => state.equipment[id]).filter((x): x is EquipState => !!x);
  const disValue = sumReward(disEqs.map(eq => dismantleValue(eq, data)));
  const disRisky = disEqs.filter(eq => rarityRank(eq.rarity) >= rarityRank('epic') || eq.plus > 0).length;
  const doDismantle = () => {
    const n = disSel.length;
    const r = run({ kind: 'dismantle', equipIds: disSel });
    setDisConfirm(false);
    if (!r.ok) return;
    equipSfx.dismantle(n);
    setDisSel([]);
    showReward(r.result.reward);
  };

  // Kho
  const expCost = expandCost(state, data);
  const doExpand = () => {
    if (run({ kind: 'expand_bag' }).ok) {
      uiSfx('reward');
      setExpandOpen(false);
      toast.current?.show(`Kho nới thêm ${data.bag.step} ô. Thoáng hẳn.`, 1800);
    }
  };

  const filtersOn = (effSlot !== 'all' && !pickSlot) || tier > 0 || rarity !== 'all' || setF !== 'all';
  const resetKey = `${mode}|${effSlot}|${tier}|${rarity}|${setF}|${sort}`;
  const pickHero = pick ? content.heroes[pick.heroId] : undefined;

  const renderCard = (row: Row, size: number) => {
    if (mode === 'merge') {
      const i = mergeSel.indexOf(row.id);
      const ok = mergeOk(row.eq) && (i >= 0 || mergeSel.length < 3);
      return <EquipCard key={row.id} eq={row.eq} size={size} selected={i >= 0} dim={!ok} badge={i >= 0 ? i + 1 : undefined}
        onClick={() => (ok || i >= 0) && toggleMerge(row.id)} testId={`eq-item-${row.id}`} />;
    }
    if (mode === 'dismantle') {
      const on = disSel.includes(row.id);
      return <EquipCard key={row.id} eq={row.eq} size={size} selected={on} badge={on ? 'Đập' : undefined}
        onClick={() => toggleDis(row.id)} testId={`eq-item-${row.id}`} />;
    }
    const pickDir = pick ? gainDir(swapGain(state, pick.heroId, pick.slot, row.id, row.eq), !!pickWorn) : undefined;
    const delta = pickDir === 'same' ? undefined : pickDir;
    return <EquipCard key={row.id} eq={row.eq} size={size} selected={selected === row.id} delta={delta}
      onClick={() => { uiSfx(); setSelected(row.id); }} testId={`eq-item-${row.id}`} />;
  };

  return (
    // Khung màn con. Tài nguyên của kho lên hàng tiền ở đỉnh; số ô và Mở rộng cạnh tiêu đề; bốn chế độ là tab ở đáy.
    // Về: đang chọn món cho một ô (mở từ Tướng chi tiết, store.equipPick) thì về Tướng chi tiết, còn lại về Tướng.
    <ScreenShell testId="equipment" className="eq-shell" scroll={false} show={EQ_CURRENCIES} onBack={back}
      title={pickHero ? <>Chọn {pick ? slotName(pick.slot) : ''} <span className="text-[15px] text-muted">cho {pickHero.name}</span></> : pick ? `Chọn ${slotName(pick.slot)}` : 'Kho đồ'}
      right={<>
        <span className={`chip num py-0.5 text-[13px] ${count >= cap ? 'text-lose' : 'text-ngoc'}`} data-testid="eq-count">{fmt(count)}/{fmt(cap)}</span>
        {!pick && (
          <Button tone="ngoc" size="sm" className="!px-2.5 !py-1 text-[12px]" onClick={() => setExpandOpen(true)} data-testid="eq-expand">Mở rộng</Button>
        )}
      </>}
      tabs={pick ? undefined : MODE_TABS} tab={mode} onTab={m => switchMode(m as Mode)}>

      {mode === 'forge' ? (
        <ForgePanel state={state} run={runAsync} waiting={waiting} onDone={(r, rar) => { equipSfx.forge(rar); showReward(r.result.reward, r.result.equips ?? []); }} />
      ) : (
        <>
          {/* Bộ lọc */}
          <div className="space-y-1.5 px-3 pb-1.5">
            {!pick && (
              <div className="eq-chiprow">
                {(['all', ...EQUIP_SLOTS] as const).map(s => (
                  <button key={s} type="button" data-sfx="none" data-testid={`eq-slot-${s}`} className={`eq-chip ${slot === s ? 'is-on' : ''}`}
                    onClick={() => { uiSfx(); setSlot(s); }}>{s === 'all' ? 'Mọi ô' : slotName(s)}</button>
                ))}
              </div>
            )}
            {/* Select không xuống dòng được: hai cột để chữ dài nhất (Truyền Thuyết, Mạnh nhất) hiện đủ ở 360 px. */}
            <div className="grid grid-cols-2 gap-1.5">
              <select className={`eq-select ${tier ? 'is-set' : ''}`} value={tier} onChange={e => setTier(Number(e.target.value))} data-testid="eq-f-tier" aria-label="Lọc bậc">
                <option value={0}>Mọi bậc</option>
                {data.tiers.map(t => <option key={t.tier} value={t.tier}>Bậc T{t.tier}</option>)}
              </select>
              <select className={`eq-select ${rarity !== 'all' ? 'is-set' : ''}`} value={rarity} onChange={e => setRarity(e.target.value as EquipRarity | 'all')} data-testid="eq-f-rarity" aria-label="Lọc phẩm">
                <option value="all">Mọi phẩm</option>
                {data.rarities.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
              <select className={`eq-select ${setF !== 'all' ? 'is-set' : ''}`} value={setF} onChange={e => setSetF(e.target.value)} data-testid="eq-f-set" aria-label="Lọc bộ">
                <option value="all">Mọi bộ</option>
                {data.sets.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select className="eq-select" value={sort} onChange={e => setSort(e.target.value as SortKey)} data-testid="eq-sort" aria-label="Sắp xếp">
                {SORTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
          </div>

          {pick && (
            <div className="well mx-3 mb-1.5 flex items-center gap-2 px-2 py-1.5">
              {pickWorn
                ? <EquipCard eq={pickWorn.eq} size={44} hideOwner onClick={() => { uiSfx(); setSelected(pickWorn.id); }} testId="eq-pick-worn" />
                : <div className="eq-empty h-11 w-11 text-[10px]">Trống</div>}
              <div className="min-w-0 flex-1 text-[12px] font-bold leading-tight">
                <div className="text-muted">Đang mặc</div>
                <FitText as="div">{pickWorn ? equipName(pickWorn.eq) : 'Chưa có gì, mặc gì cũng hơn'}</FitText>
              </div>
              <span className="text-[11px] font-bold text-muted">Mũi tên: so với món đang mặc</span>
            </div>
          )}

          <VirtualGrid rows={rows} resetKey={resetKey} render={renderCard} empty={
            <div className="px-6 pt-10 text-center text-[13px] font-bold text-muted" data-testid="eq-empty">
              {count === 0 ? 'Kho trống trơn. Treo máy hoặc ghé Lò Rèn đi.'
                : filtersOn ? 'Không món nào khớp bộ lọc.'
                  : mode === 'merge' ? 'Không có món rảnh nào để gộp.'
                    : mode === 'dismantle' ? 'Không có món rảnh nào để đập.'
                      : pick ? `Không có ${slotName(pick.slot)} nào khác trong kho.` : 'Không có gì để xem.'}
            </div>
          } />

          {mode === 'merge' && (
            <MergeTray state={state} sel={mergeSel} onAuto={autoMerge} onClear={() => { uiSfx(); setMergeSel([]); }} onMerge={() => void doMerge()} waiting={waiting}
              onBulk={() => void doMergeBulk()} />
          )}
          {mode === 'dismantle' && (
            <div className="eq-dock safe-bottom space-y-1.5 px-3 py-2" data-testid="eq-dis-tray">
              <div className="flex items-center gap-1">
                <span className="text-[11px] font-bold text-muted">Chọn hết</span>
                {(['common', 'uncommon', 'rare'] as const).map(r => (
                  <button key={r} type="button" data-sfx="none" className="eq-chip" style={{ color: equipRarityColor(r) }}
                    onClick={() => selectRarity(r)} data-testid={`eq-dis-all-${r}`}>{equipRarityById[r].name}</button>
                ))}
                <button type="button" data-sfx="none" className="eq-chip ml-auto" onClick={() => { uiSfx(); setDisSel([]); }} disabled={disSel.length === 0}>Bỏ chọn</button>
              </div>
              {/* Tự phân rã món rơi theo phẩm (treo máy, phó bản; không áp cho rèn, hợp nhất, mua). Món khóa không bị đập. */}
              <div className="flex items-center gap-1" data-testid="eq-auto-dis">
                <span className="text-[11px] font-bold text-muted">Tự phân rã khi rơi</span>
                {(['common', 'uncommon', 'rare'] as const).map(r => {
                  const on = (state.equipBag.auto ?? []).includes(r);
                  return (
                    <button key={r} type="button" data-sfx="none" className={`eq-chip ${on ? 'is-on' : ''}`} aria-pressed={on}
                      style={{ color: equipRarityColor(r), outline: on ? '2px solid currentColor' : undefined }}
                      onClick={() => { uiSfx(); const cur = state.equipBag.auto ?? []; run({ kind: 'equip_auto_dismantle', rarities: on ? cur.filter(x => x !== r) : [...cur, r] }); }}
                      data-testid={`eq-auto-dis-${r}`}>{equipRarityById[r].name}</button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] font-bold text-muted">Đã chọn <span className="num text-cream">{disSel.length}</span> món, nhận về</div>
                  {disValue.length > 0 ? <RewardTags reward={disValue} /> : <div className="text-[12px] font-bold text-muted">Chọn món cần đập đi</div>}
                </div>
                <Button tone="son" className="gb-plain" disabled={disSel.length === 0} onClick={() => setDisConfirm(true)} data-testid="eq-dis-go">Phân rã</Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Chi tiết món */}
      {mode === 'bag' && sel && selected && (
        <EquipDetail key={selected} id={selected} eq={sel} state={state} pick={pick} cmpHero={cmpHero} setCmpHero={setCmpHero}
          run={run} toast={toast} onClose={() => setSelected(null)}
          onEquipped={() => { if (pick) { setSelected(null); go('hero_detail'); } }} />
      )}

      {expandOpen && (
        <Modal onClose={() => setExpandOpen(false)} testId="eq-expand-modal">
          <Panel tone="ngoc" title="Mở rộng kho" className="space-y-2 p-3 text-center">
            {expCost ? (
              <>
                <div className="text-[14px] font-bold">Thêm <span className="num text-ngoc">{data.bag.step}</span> ô, từ {fmt(cap)} lên {fmt(Math.min(data.bag.max, cap + data.bag.step))}.</div>
                <div className="text-[12px] text-muted">Thợ mộc nói tủ to thì đồ cũng phải nhiều. Tối đa {fmt(data.bag.max)} ô.</div>
                <div className="flex justify-center">{expCost.map(c => <CostTag key={c.item} item={c.item} qty={c.qty} have={haveOf(state, c.item)} size={26} />)}</div>
                <div className="flex gap-2">
                  <Button tone="dark" className="flex-1" sfx="back" onClick={() => setExpandOpen(false)}>Thôi</Button>
                  <Button tone="ngoc" className="flex-1" disabled={!canPay(state, expCost)} onClick={doExpand} data-testid="eq-expand-go">Mở rộng</Button>
                </div>
              </>
            ) : (
              <>
                <div className="text-[14px] font-bold">Kho đã to hết cỡ, {fmt(cap)} ô.</div>
                <div className="text-[12px] text-muted">Muốn chứa thêm thì phân rã bớt, đừng tích trữ như bà ngoại.</div>
                <Button tone="dark" block sfx="back" onClick={() => setExpandOpen(false)}>Đóng</Button>
              </>
            )}
          </Panel>
        </Modal>
      )}

      {disConfirm && (
        <Modal onClose={() => setDisConfirm(false)} testId="eq-dis-modal">
          <Panel tone="son" title="Phân rã" className="space-y-2 p-3 text-center">
            <div className="text-[14px] font-bold">Đập <span className="num text-son">{disSel.length}</span> món thành nguyên liệu?</div>
            <div className="flex justify-center"><RewardTags reward={disValue} /></div>
            {disRisky > 0 && (
              <div className="rounded-xl border-2 border-lose/50 bg-lose/15 px-2 py-1 text-[12px] font-bold text-lose">
                Có {disRisky} món Sử Thi trở lên hoặc đã cường hóa. Đập rồi là không dán lại được đâu.
              </div>
            )}
            <div className="text-[11px] text-muted">Hoàn {Math.round(data.dismantle.stoneRefund * 100)}% Đá Cường Hóa đã tiêu.</div>
            <div className="flex gap-2">
              <Button tone="dark" className="flex-1" sfx="back" onClick={() => setDisConfirm(false)}>Thôi</Button>
              <Button tone="son" className="gb-plain flex-1" sfx="none" onClick={doDismantle} data-testid="eq-dis-confirm">Đập luôn</Button>
            </div>
          </Panel>
        </Modal>
      )}

      <Toast ref={toast} className="top-24" />
    </ScreenShell>
  );
}

// Hợp nhất

function MergeTray({ state, sel, onAuto, onClear, onMerge, waiting, onBulk }: {
  state: PlayerState; sel: string[]; onAuto: () => void; onClear: () => void; onMerge: () => void; waiting: boolean; onBulk: () => void;
}) {
  const eqs = sel.map(id => state.equipment[id]).filter((x): x is EquipState => !!x);
  const head = eqs[0];
  const cost = head ? mergeCost(head.tier, data) : null;
  const ready = eqs.length === 3 && !!cost;
  const maxPlus = Math.max(0, ...eqs.map(e => e.plus));
  const sets = [...new Set(eqs.map(e => equipSetById[e.set]?.name ?? e.set))];
  return (
    <div className="eq-dock safe-bottom space-y-1.5 px-3 py-2" data-testid="eq-merge-tray">
      <div className="flex items-center gap-1.5">
        {[0, 1, 2].map(i => eqs[i]
          ? <EquipCard key={i} eq={eqs[i]!} size={52} />
          : <div key={i} className="eq-tray-slot">Món {i + 1}</div>)}
        <span className="eq-merge-arrow mx-1" />
        {head ? (
          <div className="eq-mystery num" style={{ '--rarity': rarityColor(head) } as CSSProperties} data-testid="eq-merge-preview">T{Math.min(MAX_TIER, head.tier + 1)}</div>
        ) : <div className="eq-tray-slot !h-[60px] !w-[60px]">Kết quả</div>}
      </div>
      <div className="text-[12px] font-bold leading-snug">
        {head ? (
          <>
            Ra 1 món <span style={{ color: rarityColor(head) }}>{rarityName(head)} T{Math.min(MAX_TIER, head.tier + 1)}</span>
            {maxPlus > 0 && <>, giữ <span className="text-gold">+{maxPlus}</span></>}, bộ và ô lấy theo 1 trong {eqs.length} món ({sets.join(', ')}). Dòng phụ quay mới.
          </>
        ) : <span className="text-muted">Chọn 3 món cùng bậc, cùng phẩm, không đang mặc. Ba ông thợ giày gộp lại thành một Gia Cát Lượng.</span>}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" data-sfx="none" className="eq-chip" onClick={onAuto} data-testid="eq-merge-auto">Chọn nhanh</button>
        <button type="button" data-sfx="none" className="eq-chip" onClick={onClear} disabled={sel.length === 0}>Bỏ chọn</button>
        <button type="button" data-sfx="none" className="eq-chip" onClick={onBulk} disabled={waiting} data-testid="eq-merge-bulk">Hợp nhất hết</button>
        <span className="ml-auto flex gap-1">{cost?.map(c => <CostTag key={c.item} item={c.item} qty={c.qty} have={haveOf(state, c.item)} />)}</span>
        <Button tone="ngoc" sfx="none" disabled={!ready || waiting || !canPay(state, cost)} onClick={onMerge} data-testid="eq-merge-go">{waiting ? 'Đang gộp' : 'Hợp nhất'}</Button>
      </div>
    </div>
  );
}

// Rèn

function ForgePanel({ state, run, waiting, onDone }: {
  state: PlayerState; run: (c: Command) => Promise<ApplyResult>; waiting: boolean; onDone: (r: Extract<ApplyResult, { ok: true }>, rarity: EquipRarity) => void;
}) {
  const unlocked = maxTierAt(defaultContent().stageChapter(state.campaign.cleared + 1));
  const [tier, setTier] = useState(() => {
    for (let t = MAX_TIER; t >= 1; t--) if (haveOf(state, blueprintItem(t)) > 0) return t;
    return 1;
  });
  const cost = forgeCost(tier, data);
  const weights = data.drops.rarityWeights.forge;
  const total = EQUIP_RARITIES.reduce((a, r) => a + (weights[r] ?? 0), 0) || 1;
  const forge = async () => {
    if (waiting) return;
    const r = await run({ kind: 'forge', tier });
    if (!r.ok) return;
    const id = r.result.equips?.[0];
    const eq = id ? r.state.equipment[id] : undefined;
    onDone(r, eq?.rarity ?? 'common');
  };
  return (
    <div className="flex-1 overflow-y-auto px-3 pb-3" data-testid="eq-forge">
      <Panel tone="gold" title="Lò Rèn" className="space-y-2.5 p-3">
        <div className="text-[12px] font-bold text-muted">Một tờ Bản Vẽ cộng ít vàng, thợ rèn quai búa ra một món ngẫu nhiên. Phẩm lệch về cao, bộ và ô thì hên xui.</div>
        <div className="eq-tier-grid">
          {data.tiers.map(t => {
            const have = haveOf(state, blueprintItem(t.tier));
            return (
              <button key={t.tier} type="button" data-sfx="none" data-testid={`eq-forge-t${t.tier}`}
                className={`eq-tier-btn ${tier === t.tier ? 'is-on' : ''}`} onClick={() => { uiSfx(); setTier(t.tier); }}>
                <div className="font-display text-[16px] leading-none">T{t.tier}</div>
                <div className="mt-0.5 flex items-center justify-center gap-0.5">
                  <ItemIcon item={blueprintItem(t.tier)} size={16} />
                  <span className={`num text-[12px] font-extrabold ${have > 0 ? 'text-cream' : 'text-muted'}`}>{short(have)}</span>
                </div>
                {t.tier > unlocked && <div className="text-[9px] font-bold text-muted">rơi từ chương {t.chapter}</div>}
              </button>
            );
          })}
        </div>
        <div>
          <div className="mb-1 text-[11px] font-extrabold uppercase tracking-widest text-muted">Tỷ lệ phẩm</div>
          <div className="eq-odds">
            {EQUIP_RARITIES.map(r => (weights[r] ?? 0) > 0 && <span key={r} style={{ width: `${((weights[r] ?? 0) / total) * 100}%`, background: equipRarityColor(r) }} />)}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] font-bold">
            {EQUIP_RARITIES.map(r => (weights[r] ?? 0) > 0 && (
              <span key={r} style={{ color: equipRarityColor(r) }}>{equipRarityById[r].name} <span className="num">{pct((weights[r] ?? 0) / total)}</span></span>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex flex-1 gap-1">{cost?.map(c => <CostTag key={c.item} item={c.item} qty={c.qty} have={haveOf(state, c.item)} size={24} />)}</span>
          <Button tone="ngoc" shine={canPay(state, cost)} sfx="none" disabled={waiting || !canPay(state, cost)} onClick={() => void forge()} data-testid="eq-forge-go">{waiting ? 'Đang rèn' : `Rèn T${tier}`}</Button>
        </div>
        {cost && !canPay(state, cost) && (
          <div className="text-[12px] font-bold text-lose">
            Thiếu {cost.filter(c => haveOf(state, c.item) < c.qty).map(c => itemDef(c.item).name).join(' và ')}.
          </div>
        )}
      </Panel>
    </div>
  );
}

// Chi tiết món

function EquipDetail({ id, eq, state, pick, cmpHero, setCmpHero, run, toast, onClose, onEquipped }: {
  id: string; eq: EquipState; state: PlayerState; pick: { heroId: string; slot: EquipSlot } | null;
  cmpHero: string | null; setCmpHero: (h: string) => void; run: (c: Command) => ApplyResult;
  toast: RefObject<ToastHandle | null>; onClose: () => void; onEquipped: () => void;
}) {
  const slot = slotOf(eq, data);
  const set = equipSetById[eq.set];
  const def = data.defs[eq.def];
  const main = mainBonus(eq, data);
  const nextMain = eq.plus < data.enhance.maxPlus ? mainBonus({ ...eq, plus: eq.plus + 1 }, data) : null;
  const cost = enhanceCost(eq, data);
  const [chooser, setChooser] = useState<'equip' | 'compare' | null>(null);
  const [transfer, setTransfer] = useState(false);
  const [fx, setFx] = useState<{ key: number; plus: number; big: boolean } | null>(null);

  const cmp = cmpHero && state.heroes[cmpHero] ? cmpHero : null;
  const worn = wornOf(state, cmp, slot);
  const isWornByCmp = worn?.id === id;
  // Theo điểm cả bộ đồ (có hiệu ứng bộ) như Mặc tốt nhất; món đang mặc thì không so.
  const gain = cmp && !isWornByCmp ? swapGain(state, cmp, slot, id, eq) : 0;
  const powerNow = cmp ? heroPower(state, cmp) : 0;
  const powerAfter = useMemo(() => (cmp && !isWornByCmp ? powerIfEquip(state, cmp, id) : null), [state, cmp, id, isWornByCmp]);

  // Bộ: tướng so sánh có bao nhiêu món cùng bộ nếu mặc món này (bỏ món đang ở cùng ô).
  const setCount = cmp ? EQUIP_SLOTS.filter(s => {
    if (s === slot) return true;
    const w = wornOf(state, cmp, s);
    return w?.eq.set === eq.set;
  }).length : 1;

  // Mặc, tháo
  const equipTo = (heroId: string) => {
    const r = run({ kind: 'equip', heroId, equipId: id });
    if (!r.ok) return;
    equipSfx.equip();
    toast.current?.show(`${content.heroes[heroId]?.name ?? heroId} đã mặc ${equipName(eq)}`, 1600);
    setCmpHero(heroId);
    onEquipped();
  };
  const unequip = () => {
    if (!run({ kind: 'unequip', equipId: id }).ok) return;
    equipSfx.unequip();
    toast.current?.show('Đã tháo về kho', 1400);
  };
  const onWear = () => {
    if (pick) equipTo(pick.heroId);
    else setChooser('equip');
  };

  // Cường hóa (giữ để liên tục)
  const enhanceOnce = (quietFail: boolean): boolean => {
    const r = useGame.getState().dispatch({ kind: 'enhance', equipId: id, times: 1 });
    if (!r.ok) { if (!quietFail) toast.current?.show(r.error, 2400); return false; }
    const plus = r.state.equipment[id]?.plus ?? eq.plus + 1;
    const big = isBig(plus);
    setFx(f => ({ key: (f?.key ?? 0) + 1, plus, big }));
    equipSfx.enhance(plus, big);
    // Tới mốc (màn lễ lớn) thì dừng giữ, để màn lễ chiếu trọn chứ không bị dựng lại ở lần cường hóa kế.
    return plus < data.enhance.maxPlus && !big;
  };
  const steps = useRef(0);
  const hold = useHold(
    () => { enhanceOnce(false); },
    () => { const ok = enhanceOnce(steps.current > 0); steps.current++; return ok; }
  );
  const onEnhanceDown = (e: ReactPointerEvent<HTMLButtonElement>) => { steps.current = 0; hold.onPointerDown(e); };

  const pieceRows = equipBonuses(eq, data);
  const mine = statSum(eq);
  const theirs = statSum(worn?.eq);
  const cmpKeys = STAT_ORDER.filter(k => mine.has(k) || theirs.has(k));
  const scoreDir = gainDir(gain, !!worn);

  return (
    <>
      <div className="eq-sheet-backdrop" onClick={onClose} />
      <div className="eq-sheet" style={{ '--rarity': rarityColor(eq) } as CSSProperties} data-testid="eq-detail">
        <div className="eq-sheet-grip" />
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-2 pt-1.5">
          {/* Đầu: thẻ, tên, phẩm, bộ */}
          <div className="flex gap-3">
            <div className="relative">
              <EquipCard eq={eq} size={88} />
              {fx && <EnhanceFx key={fx.key} plus={fx.plus} big={fx.big} onDone={() => setFx(f => (f?.key === fx.key ? null : f))} />}
            </div>
            <div className="min-w-0 flex-1">
              <FitText as="div" className="font-display sticker-sm text-[21px] leading-tight" style={{ color: rarityColor(eq) }} data-testid="eq-detail-name">
                {equipName(eq)}{eq.plus > 0 && <span className="num text-gold"> +{eq.plus}</span>}
              </FitText>
              <div className="mt-0.5 flex flex-wrap gap-1">
                <Pill color={rarityColor(eq)}>{rarityName(eq)}</Pill>
                <Pill>Bậc T{eq.tier}</Pill>
                <Pill>{slotName(slot)}</Pill>
              </div>
              {set && <div className="mt-1 text-[12px] font-extrabold" style={{ color: setColor(eq.set) }}>Bộ {set.name}</div>}
              {def?.desc && <div className="text-[11px] font-bold italic leading-snug text-paper-2">"{def.desc}"</div>}
            </div>
            <CloseButton className="shrink-0" onClick={onClose} data-testid="eq-detail-close" />
          </div>
          {/* Khóa món, món khóa không phân rã, không làm nguyên liệu hợp nhất. */}
          <div className="flex items-center gap-2 text-[12px] font-bold">
            <span className={eq.locked ? 'text-gold' : 'text-muted'}>{eq.locked ? 'Đã khóa: không phân rã, không gộp' : 'Chưa khóa'}</span>
            <button type="button" data-sfx="none" className="eq-chip ml-auto" onClick={() => { uiSfx(); run({ kind: 'equip_lock', equipId: id, locked: !eq.locked }); }}
              data-testid="eq-lock">{eq.locked ? 'Mở khóa' : 'Khóa món'}</button>
          </div>
          {eq.owner && (
            <div className="flex items-center gap-1.5 text-[12px] font-bold text-muted">
              <Portrait heroId={eq.owner} className="w-6" />
              <span>Đang trên người <span className="text-cream">{content.heroes[eq.owner]?.name ?? eq.owner}</span></span>
            </div>
          )}

          {/* Chỉ số */}
          <div className="paper space-y-0.5 px-2.5 py-1.5" data-testid="eq-detail-stats">
            <div className="eq-stat-row">
              <span className="eq-stat-name">{statName(main.stat)} <span className="text-[10px] text-muted">chính</span></span>
              <span className="num text-[15px] font-extrabold text-gold-deep" data-testid="eq-detail-main">+{pct(main.value)}</span>
              {nextMain && <span className="num text-[11px] text-ngoc-deep">lên +{eq.plus + 1}: {pct(nextMain.value)}</span>}
            </div>
            {pieceRows.slice(1).map((b, i) => (
              <div key={i} className="eq-stat-row">
                <span className="eq-stat-name">{statName(b.stat)}</span>
                <span className="num">+{pct(b.value)}</span>
              </div>
            ))}
            {eq.subs.length === 0 && <div className="text-[11px] font-bold text-muted">Phẩm {rarityName(eq)} không có dòng phụ.</div>}
          </div>

          {/* Bộ */}
          {set && (
            <div className="paper px-2.5 py-1.5">
              <div className="text-[12px] font-extrabold" style={{ color: inkTint(setColor(eq.set)) }}>
                Bộ {set.name}{cmp && <span className="num text-muted"> ({setCount}/4 nếu {content.heroes[cmp]?.name} mặc)</span>}
              </div>
              <div className={`eq-set-line ${cmp && setCount >= 2 ? '' : 'is-off'}`}><span className="eq-set-count">2 món</span><span>{set.two.desc}</span></div>
              <div className={`eq-set-line ${cmp && setCount >= 4 ? '' : 'is-off'}`}><span className="eq-set-count">4 món</span><span>{set.four.desc}</span></div>
            </div>
          )}

          {/* So sánh */}
          {cmp && (
            <div className="paper px-2.5 py-1.5" data-testid="eq-compare">
              <div className="flex items-center gap-1.5">
                <Portrait heroId={cmp} className="w-7" />
                <FitText as="div" className="min-w-0 flex-1 text-[12px] font-bold">So với đồ của <span className="font-extrabold">{content.heroes[cmp]?.name}</span></FitText>
                {!pick && <button type="button" className="eq-chip" data-sfx="none" onClick={() => { uiSfx(); setChooser('compare'); }} data-testid="eq-cmp-change">Đổi tướng</button>}
              </div>
              {isWornByCmp ? (
                <div className="mt-1 text-[12px] font-bold text-muted">Đang mặc trên tướng này rồi.</div>
              ) : (
                <>
                  <div className="mt-1 flex items-center gap-2 text-[12px] font-bold">
                    {worn ? <EquipCard eq={worn.eq} size={36} hideOwner /> : <div className="eq-empty h-9 w-9 text-[9px]">Trống</div>}
                    <FitText className="min-w-0 flex-1 text-muted">{worn ? equipName(worn.eq) : `Ô ${slotName(slot)} đang trống`}</FitText>
                    <DeltaArrow dir={scoreDir} />
                    {powerAfter !== null && (
                      <span className="eq-cmp-power" data-testid="eq-cmp-power" title="Lực chiến nếu mặc">
                        <PowerGlyph />
                        {powerAfter === powerNow
                          ? <span className="num text-muted">0</span>
                          : <PowerDelta value={powerAfter - powerNow} size="sm" />}
                      </span>
                    )}
                  </div>
                  {/* Mũi tên tính cả hiệu ứng bộ (như Mặc tốt nhất); lực chiến cũng tính nội tại bộ 4 món qua scoreAs. */}
                  {powerAfter !== null && ((scoreDir === 'up' && powerAfter < powerNow) || (scoreDir === 'down' && powerAfter > powerNow)) && (
                    <div className="mt-0.5 text-[11px] font-bold text-muted" data-testid="eq-cmp-set-note">
                      Mũi tên đã tính hiệu ứng bộ, lực chiến thì chưa.
                    </div>
                  )}
                  <div className="mt-1 space-y-0.5">
                    {cmpKeys.map(k => {
                      const a = theirs.get(k) ?? 0;
                      const b = mine.get(k) ?? 0;
                      const d = b - a;
                      const dir = Math.abs(d) < 1e-6 ? 'same' : d > 0 ? 'up' : 'down';
                      return (
                        <div key={k} className="eq-stat-row text-[12px]">
                          <span className="eq-stat-name">{statName(k)}</span>
                          <span className="num w-12 text-right text-muted">{a ? pct(a) : '0%'}</span>
                          <span className="num w-12 text-right">{b ? pct(b) : '0%'}</span>
                          <span className="eq-cmp-cell">
                            <DeltaArrow dir={dir} />
                            <span className={`num ${dir === 'up' ? 'text-ngoc-deep' : dir === 'down' ? 'text-son' : 'text-muted'}`}>{dir === 'same' ? '' : `${d > 0 ? '+' : '-'}${pct(d)}`}</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Nút */}
        <div className="eq-dock safe-bottom space-y-1.5 px-3 py-2">
          <div className="flex gap-2">
            {eq.owner && (!pick || eq.owner === pick.heroId)
              ? <Button tone="dark" className="flex-1" sfx="none" onClick={unequip} data-testid="eq-unequip">Tháo</Button>
              : <Button tone="ngoc" className="flex-1" sfx="none" onClick={onWear} data-testid="eq-equip" data-tutorial="eq-wear">{pick ? `Mặc cho ${content.heroes[pick.heroId]?.name ?? ''}` : 'Mặc'}</Button>}
            <Button tone="dark" className="flex-1" disabled={eq.plus <= 0} onClick={() => setTransfer(true)} data-testid="eq-transfer">Chuyển cấp</Button>
          </div>
          {cost ? (
            <JadeButton sfx="none" data-testid="eq-enhance" className="gb-wide gb-row-spread touch-none select-none text-left"
              disabled={!canPay(state, cost)} onPointerDown={onEnhanceDown} onContextMenu={e => e.preventDefault()}
              onClick={e => { if (e.detail === 0) enhanceOnce(false); }}>
              <span className="leading-tight">
                <span className="block text-base">Cường hóa +{eq.plus + 1}</span>
                <span className="block text-[10px] font-bold opacity-80">giữ để lên liên tục</span>
              </span>
              <span className="ml-auto flex gap-1">{cost.map(c => <CostTag key={c.item} item={c.item} qty={c.qty} have={haveOf(state, c.item)} dark />)}</span>
            </JadeButton>
          ) : (
            <div className="well px-3 py-2 text-center text-[13px] font-bold" data-testid="eq-enhance-max">+{eq.plus}, hết mức rồi. Giờ chỉ còn lau cho bóng.</div>
          )}
        </div>
      </div>

      {chooser && (
        <HeroChooser state={state} eq={eq} id={id} slot={slot} title={chooser === 'equip' ? `Ai mặc ${equipName(eq)}?` : 'So với tướng nào?'}
          onClose={() => setChooser(null)}
          onPick={h => { setChooser(null); if (chooser === 'equip') equipTo(h); else setCmpHero(h); }} />
      )}
      {transfer && (
        <TransferDialog state={state} id={id} eq={eq} slot={slot} run={run} toast={toast} onClose={() => setTransfer(false)} />
      )}
    </>
  );
}

// Chọn tướng

function HeroChooser({ state, eq, id, slot, title, onClose, onPick }: {
  state: PlayerState; eq: EquipState; id: string; slot: EquipSlot; title: string; onClose: () => void; onPick: (heroId: string) => void;
}) {
  const heroes = useMemo(() => ownedHeroes(state), [state]);
  const lineup = new Set(state.lineups.campaign.map(s => s.heroId));
  return (
    <Modal onClose={onClose} testId="eq-hero-chooser">
      <Panel title={title} className="p-2">
        <div className="max-h-[60vh] space-y-1 overflow-y-auto pr-0.5">
          {heroes.map(h => {
            const w = wornOf(state, h, slot);
            const dir = w?.id === id ? undefined : gainDir(swapGain(state, h, slot, id, eq), !!w);
            return (
              <button key={h} type="button" data-sfx="none" data-testid={`eq-hero-${h}`}
                className="well flex w-full items-center gap-2 px-1.5 py-1 text-left active:translate-y-0.5"
                onClick={() => { uiSfx(); onPick(h); }}>
                <Portrait heroId={h} className="w-10" />
                <span className="min-w-0 flex-1">
                  <FitText className="block text-[13px] font-extrabold">{content.heroes[h]?.name}</FitText>
                  <span className="block text-[11px] font-bold text-muted">Cấp {state.heroes[h]!.level}{lineup.has(h) ? ', trên sân' : ''}</span>
                </span>
                {w ? <EquipCard eq={w.eq} size={36} hideOwner /> : <span className="eq-empty h-9 w-9 text-[9px]">Trống</span>}
                <span className="w-4">{dir && <DeltaArrow dir={dir} />}</span>
              </button>
            );
          })}
          {heroes.length === 0 && <div className="p-3 text-center text-[13px] text-muted">Chưa có tướng nào để mặc.</div>}
        </div>
        <Button tone="dark" block size="sm" sfx="back" className="mt-2" onClick={onClose}>Thôi</Button>
      </Panel>
    </Modal>
  );
}

// Chuyển cấp

function TransferDialog({ state, id, eq, slot, run, toast, onClose }: {
  state: PlayerState; id: string; eq: EquipState; slot: EquipSlot; run: (c: Command) => ApplyResult;
  toast: RefObject<ToastHandle | null>; onClose: () => void;
}) {
  const [target, setTarget] = useState<string | null>(null);
  const list = useMemo(() => Object.entries(state.equipment)
    .filter(([k, e]) => k !== id && slotOf(e, data) === slot)
    .sort(([, a], [, b]) => gearScore(b, data) - gearScore(a, data)), [state.equipment, id, slot]);
  const to = target ? state.equipment[target] : undefined;
  const cost = to ? transferCost(eq, to, data) : null;
  const go = () => {
    if (!target || !to) return;
    const name = equipName(to);
    const r = run({ kind: 'transfer_plus', from: id, to: target });
    if (!r.ok) return;
    equipSfx.enhance(eq.plus, isBig(eq.plus));
    toast.current?.show(`Đã chuyển +${eq.plus} sang ${name}`, 1800);
    onClose();
  };
  return (
    <Modal onClose={onClose} testId="eq-transfer-modal">
      <Panel tone="ngoc" title="Chuyển cấp" className="space-y-2 p-2.5">
        <div className="text-center text-[12px] font-bold text-muted">Đổi cấp cường hóa giữa hai món {slotName(slot)}. Món kia đang +bao nhiêu thì món này nhận lại bấy nhiêu.</div>
        <div className="flex items-center justify-center gap-3">
          <EquipCard eq={eq} size={60} />
          <span className="eq-merge-arrow" />
          {to ? <EquipCard eq={to} size={60} /> : <div className="eq-tray-slot !h-[60px] !w-[60px]">Chọn món</div>}
        </div>
        {to && (
          <div className="text-center text-[12px] font-bold">
            {equipName(eq)} T{eq.tier} <span className="num text-gold">+{eq.plus}</span> thành <span className="num text-gold">+{to.plus}</span>,{' '}
            {equipName(to)} T{to.tier} <span className="num text-gold">+{to.plus}</span> thành <span className="num text-gold">+{eq.plus}</span>
          </div>
        )}
        <div className="grid max-h-[34vh] grid-cols-5 gap-2 overflow-y-auto px-0.5 pb-1 pt-2">
          {list.map(([k, e]) => (
            <EquipCard key={k} eq={e} size={54} selected={k === target} onClick={() => { uiSfx(); setTarget(k); }} testId={`eq-transfer-${k}`} />
          ))}
          {list.length === 0 && <div className="col-span-5 p-2 text-center text-[12px] text-muted">Không có {slotName(slot)} nào khác để nhận cấp.</div>}
        </div>
        <div className="flex items-center gap-2">
          <Button tone="dark" size="sm" sfx="back" onClick={onClose}>Thôi</Button>
          <span className="ml-auto flex gap-1">{cost?.map(c => <CostTag key={c.item} item={c.item} qty={c.qty} have={haveOf(state, c.item)} />)}</span>
          <Button tone="ngoc" size="sm" sfx="none" disabled={!to || !canPay(state, cost)} onClick={go} data-testid="eq-transfer-go">Chuyển</Button>
        </div>
      </Panel>
    </Modal>
  );
}
