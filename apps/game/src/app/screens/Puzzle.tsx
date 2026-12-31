// Màn Thử Thách Trận Pháp. Mở bằng openPuzzle của store.
// Đề: tiêu đề, độ khó, lưới địch cố định (hàng trước của địch ở dưới sát tiền tuyến), luật thêm của câu. Dưới là lưới 3x3 phe ta
// và đội cho sẵn: chạm tướng rồi chạm ô để đặt, chạm ô có người để đổi chỗ, nút gỡ, Xếp lại. Thử chỉ bật khi cách xếp hợp lệ.
// Gợi ý mở sau lần thử đầu hoặc khi bấm xem. Trạng thái hôm nay: đã giải, số lần thử, chuỗi ngày, thưởng, giờ tới đề mới.
// Dữ liệu: puzzleView(state, { now: gameNow(), content }) của @nxt/core; lỗi cách xếp puzzlePlacementErrors của @nxt/data.
// Thử: startPuzzle(id, cách xếp) vào BattleScreen (nhánh câu đố, phe ta tự động, seed của câu); hết trận BattleScreen gửi
// puzzle_submit (core chạy lại sim để xác thực) rồi quay về đây. Cách xếp dở giữ ở store.puzzleDraft (setPuzzleDraft mỗi lần đổi).
// Tab Rút Chốt (PinPull.tsx, mini game hằng ngày) cạnh tab Trận Pháp ở hàng đáy; ?puzzletab=pin mở thẳng tab đó.
// Chia sẻ để. Khung ScreenShell, Thử là nút hành động ở hàng đáy cạnh Về tròn; thanh đội cho sẵn ngay trên.
import { useEffect, useState } from 'react';
import { defaultContent, puzzleView } from '@nxt/core';
import { isMelee, MAX_ON_FIELD } from '@nxt/sim';
import type { LineupRule, Modifier, UnitInput } from '@nxt/sim';
import { content, puzzleData, puzzlePlacementErrors, puzzleTextOf, puzzleTexts, ROLE_NAMES } from '@nxt/data';
import type { PuzzleDef, PuzzleSlot } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import { Button, Panel, Portrait, uiSfx, FitText } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import type { ScreenShellProps } from '../components/ScreenShell';
import { PinPull } from './PinPull';
import { Ugc } from './Ugc';
import { ugcTabAsked } from '../components/ugc/entry';
import { ItemIcon } from '../components/ItemIcon';
import { puzzleSfx } from '../../audio/tower';
import './puzzle.css';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const LEVEL_NAMES = { 1: 'Dễ', 2: 'Vừa', 3: 'Khó' } as const;
const ROWS = [
  { name: 'Trước', note: 'đỡ đòn' },
  { name: 'Giữa', note: 'linh hoạt' },
  { name: 'Sau', note: 'đánh xa' }
];

/** Mili giây tới mốc reset ngày kế tiếp (economy.daily), cùng cách tính với dayKey của core. */
function msToReset(now: number): number {
  const d = defaultContent().economy.daily;
  const shifted = now + (d.utcOffsetHours - d.resetHour) * HOUR_MS;
  return DAY_MS - (((shifted % DAY_MS) + DAY_MS) % DAY_MS);
}
const resetClock = () => `${String(defaultContent().economy.daily.resetHour).padStart(2, '0')}:00`;
function fmtLeft(ms: number) {
  const h = Math.floor(ms / HOUR_MS), m = Math.max(1, Math.ceil((ms % HOUR_MS) / 60000));
  return h > 0 ? `${h} giờ ${m === 60 ? 59 : m} phút` : `${m} phút`;
}

const heroName = (id: string) => content.heroes[id]?.name ?? id;

/** Một câu cho luật thêm của câu đố. */
function ruleText(r: LineupRule): string {
  switch (r.kind) {
    case 'requireFormation': return `Phải xếp đúng ${content.formations.find(f => f.id === r.id)?.name ?? r.id}`;
    case 'banRole': return `Cấm tướng ${ROLE_NAMES[r.role] ?? r.role}`;
    case 'banFaction': return `Cấm phe ${content.factions[r.faction]?.name ?? r.faction}`;
    case 'maxHeroes': return `Tối đa ${r.n} tướng`;
    case 'onlyFaction': return `Chỉ phe ${content.factions[r.faction]?.name ?? r.faction}`;
  }
}

/** Một câu cho luật biến đổi riêng của câu (vùng chậm, cấm hồi máu). Sân rộng 720, ô của ta ở nửa dưới. */
function modText(m: Modifier): string | null {
  switch (m.kind) {
    case 'noHeal': return 'Cấm hồi máu cả hai phe';
    case 'slowZone': {
      const col = m.x < 240 ? 'trái' : m.x < 480 ? 'giữa' : 'phải';
      return `Vùng chậm cột ${col} ${m.y >= 640 ? 'phía ta' : 'phía địch'}, giảm ${Math.round(m.pct * 100)}% tốc`;
    }
    case 'ragePulse': return `Phe ${m.side === 0 ? 'ta' : 'địch'} được ${m.value} nộ mỗi ${m.every} giây`;
    default: return null;
  }
}

/** Cách xếp dở còn dùng được cho câu p: mọi tướng thuộc đề, không trùng tướng, không trùng ô. Lệch thì bỏ cả. */
function draftFor(p: PuzzleDef, draft: readonly PuzzleSlot[] | null): PuzzleSlot[] {
  if (!draft?.length) return [];
  const ids = new Set(p.heroes.map(h => h.heroId));
  const ok = draft.every(s => ids.has(s.heroId) && Number.isInteger(s.cell) && s.cell >= 0 && s.cell < 9)
    && new Set(draft.map(s => s.heroId)).size === draft.length && new Set(draft.map(s => s.cell)).size === draft.length;
  return ok ? draft.map(s => ({ ...s })) : [];
}

function RowLabel({ row, enemy }: { row: number; enemy?: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center text-center leading-none">
      <span className={`font-display text-[13px] ${enemy ? 'text-lose' : row === 0 ? 'text-gold' : 'text-cream'}`}>{ROWS[row]!.name}</span>
      {!enemy && <span className="mt-0.5 text-[9px] font-bold text-muted">{ROWS[row]!.note}</span>}
    </div>
  );
}

/** Lưới địch cố định của đề: hàng trước của địch nằm dưới, sát tiền tuyến. */
function EnemyGrid({ units }: { units: UnitInput[] }) {
  return (
    <div className="grid grid-cols-[40px_repeat(3,1fr)] gap-1.5" data-testid="puzzle-enemy">
      {[2, 1, 0].flatMap(r => [
        <RowLabel key={`l${r}`} row={r} enemy />,
        ...[0, 1, 2].map(c => {
          const cell = r * 3 + c;
          const u = units.find(x => x.cell === cell);
          const h = u ? content.heroes[u.heroId] : undefined;
          return (
            <div key={cell} className={`pz-ecell ${u ? (u.boss ? 'is-boss' : 'is-filled') : ''}`}>
              {u && h && <>
                <Portrait heroId={u.heroId} flip className="w-9 shrink-0 rounded-lg border-2" />
                <span className="min-w-0 text-[10px] font-extrabold leading-tight">
                  <span className="block">{u.name ?? h.name}</span>
                  <span className="text-muted">Cấp {u.level}</span>
                  {u.boss && <span className="text-son"> Boss</span>}
                </span>
              </>}
            </div>
          );
        })
      ])}
    </div>
  );
}

/** Tab con ở đáy màn Câu đố: Trận Pháp (câu đố xếp trận), Rút Chốt (mini game hằng ngày), Ra Đề (đề của người chơi). */
const PUZZLE_TABS = [
  { id: 'formation', label: 'Trận Pháp', testId: 'puzzle-tab-formation' },
  { id: 'pin', label: 'Rút Chốt', testId: 'puzzle-tab-pin' },
  { id: 'ugc', label: 'Ra Đề', testId: 'puzzle-tab-ugc' }
] as const;
type PuzzleTab = (typeof PUZZLE_TABS)[number]['id'];
const urlTab = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('puzzletab') : null;
let lastTab: PuzzleTab = PUZZLE_TABS.find(x => x.id === urlTab)?.id ?? 'formation';

export function Puzzle() {
  const [tab, setTab] = useState<PuzzleTab>(() => (ugcTabAsked() ? lastTab = 'ugc' : lastTab));
  const pick = (t: string) => { lastTab = t as PuzzleTab; setTab(t as PuzzleTab); };
  const tabs = { tabs: PUZZLE_TABS, tab, onTab: pick };
  if (tab === 'ugc') return <Ugc shell={tabs} />;
  return tab === 'pin' ? <PinPull shell={tabs} /> : <FormationPuzzle shell={tabs} />;
}

function FormationPuzzle({ shell }: { shell: Pick<ScreenShellProps, 'tabs' | 'tab' | 'onTab'> }) {
  const state = useGame(selState);
  const draft = useGame(s => s.puzzleDraft);
  const { startPuzzle, setPuzzleDraft } = useGame.getState();
  const now = gameNow();
  const view = puzzleView(state, { now, content: defaultContent() });
  const p = view.puzzle;
  const text = puzzleTextOf(p.id);
  const texts = puzzleTexts();

  // Cách xếp lấy từ draft của store; draft lệch đề hôm nay (sang ngày mới, dev đổi câu) thì bỏ.
  const placement = draftFor(p, draft);
  useEffect(() => { if (draft && draft.length && !placement.length) setPuzzleDraft(null); }, [p.id, draft]);
  const save = (next: PuzzleSlot[]) => setPuzzleDraft(next.length ? next : null);

  const [selected, setSelected] = useState<string | null>(null);
  const [hintOpen, setHintOpen] = useState(false);
  // Đồng hồ tới đề mới: vẽ lại mỗi 30 giây.
  const [, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick(n => n + 1), 30_000); return () => clearInterval(t); }, []);
  useEffect(() => { setSelected(null); setHintOpen(false); }, [p.id]);
  useEffect(() => { puzzleSfx.seen({ id: p.id, attempts: view.attempts, solved: view.solved }); }, [p.id, view.attempts, view.solved]);

  const errors = puzzlePlacementErrors(p, placement, content);
  const cellOf = (heroId: string) => placement.find(s => s.heroId === heroId)?.cell;
  const levelOf = (heroId: string) => p.heroes.find(h => h.heroId === heroId)?.level ?? 1;
  const hintShown = hintOpen || view.attempts > 0 || view.solved;

  const tapCell = (cell: number) => {
    uiSfx();
    const occupant = placement.find(s => s.cell === cell);
    if (!selected) { if (occupant) setSelected(occupant.heroId); return; }
    if (occupant?.heroId === selected) { setSelected(null); return; }
    const from = cellOf(selected);
    // Đặt tướng đang cầm vào ô; ô có người thì người đó sang ô cũ của tướng đang cầm (chưa có ô thì về hàng chờ).
    const next = placement.filter(s => s.heroId !== selected && s.heroId !== occupant?.heroId);
    next.push({ heroId: selected, cell });
    if (occupant && from !== undefined) next.push({ heroId: occupant.heroId, cell: from });
    save(next);
    setSelected(null);
  };
  const tapHero = (heroId: string) => {
    uiSfx();
    setSelected(selected === heroId ? null : heroId);
  };
  const remove = (heroId: string) => { save(placement.filter(s => s.heroId !== heroId)); setSelected(null); };
  const clear = () => { save([]); setSelected(null); };
  const tryIt = () => { puzzleSfx.submit({ id: p.id, attempts: view.attempts, solved: view.solved }); save(placement); startPuzzle(p.id, placement); };

  const rewardItem = view.reward[0];
  const left = msToReset(now);

  return (
    <ScreenShell title={texts.name} testId="puzzle" scroll={false} {...shell}
      action={(
        <Button tone="son" block shine={!errors.length && view.unlocked && !view.solved} disabled={!view.unlocked || errors.length > 0}
          onClick={tryIt} sfx="none" data-testid="puzzle-try">
          {!view.unlocked ? 'Chưa mở' : view.solved ? 'Thử lại (không thưởng thêm)' : 'Thử'}
        </Button>
      )}>
      <div className="no-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-4 pt-2">
        {/* Đề */}
        <Panel tone="gold" title={text.title} className="pz-head px-3 pb-3">
          {view.solved && <div className="pz-stamp" data-testid="puzzle-stamp">Đã giải</div>}
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
            <span className={`pz-level lv${p.level}`} data-testid="puzzle-level">
              {[1, 2, 3].map(i => <span key={i} className={`pz-pip ${i <= p.level ? 'on' : ''}`} />)}
              <span>{LEVEL_NAMES[p.level]}</span>
            </span>
            <span className="text-[11px] font-bold text-muted" data-testid="puzzle-clock">
              Đề mới lúc {resetClock()}, còn <b className="num text-cream">{fmtLeft(left)}</b>
            </span>
          </div>

          <div className="pz-stats mt-1.5" data-testid="puzzle-status">
            <div><b className={view.solved ? 'text-win' : 'text-cream'}>{view.solved ? 'Đã giải' : 'Chưa giải'}</b><span>Hôm nay</span></div>
            <div><b className="num">{view.attempts}</b><span>Lần thử</span></div>
            <div><b className="num text-gold">{view.streak}</b><span>Chuỗi ngày</span></div>
            <div className="pz-reward">
              {view.solved
                ? <b className="text-muted">Đã nhận</b>
                : rewardItem && <span className="flex items-center gap-1"><ItemIcon item={rewardItem.item} size={22} /><b className="num text-ngoc">{rewardItem.qty}</b></span>}
              <span>Thưởng</span>
            </div>
          </div>
          {view.lock && <p className="mt-1 text-center text-[12px] font-extrabold text-lose" data-testid="puzzle-lock">{view.lock}</p>}
        </Panel>

        {/* Sa bàn: địch ở trên, ta ở dưới */}
        <Panel title="Sa bàn" className="px-2.5 pb-3">
          {/* Luật chung mọi câu (puzzles.json baseModifiers: bỏ chí mạng và né), luật đội hình và luật biến đổi riêng của câu. */}
          <div className="mb-2 flex flex-wrap justify-center gap-1.5" data-testid="puzzle-rules">
            {!!puzzleData.baseModifiers?.length && <span className="pz-rule">Không chí mạng, không né</span>}
            {p.rules?.map((r, i) => <span key={`r${i}`} className="pz-rule">{ruleText(r)}</span>)}
            {p.modifiers?.map(modText).filter(Boolean).map((t, i) => <span key={`m${i}`} className="pz-rule">{t}</span>)}
          </div>
          <EnemyGrid units={p.enemy} />

          <div className="relative my-2 flex items-center gap-2">
            <div className="h-[3px] flex-1 rounded-full bg-gradient-to-r from-transparent to-son" />
            <span className="chip border-son px-2 py-0 text-[11px] text-son">Tiền tuyến</span>
            <div className="h-[3px] flex-1 rounded-full bg-gradient-to-l from-transparent to-son" />
          </div>

          <div className="pz-grid grid grid-cols-[40px_repeat(3,1fr)] gap-1.5" data-testid="puzzle-grid">
            {[0, 1, 2].flatMap(row => [
              <RowLabel key={`l${row}`} row={row} />,
              ...[0, 1, 2].map(col => {
                const cell = row * 3 + col;
                const s = placement.find(x => x.cell === cell);
                const h = s ? content.heroes[s.heroId] : undefined;
                return (
                  <button key={cell} data-testid={`pz-cell-${cell}`} data-sfx="none" onClick={() => tapCell(cell)}
                    className={`fcell ${s ? 'is-filled' : ''} ${selected && s?.heroId === selected ? 'is-selected' : ''} ${selected && !s ? 'is-target' : ''}`}>
                    {s && h ? (
                      <>
                        <Portrait heroId={s.heroId} className="mx-auto mt-0.5 w-10 rounded-[10px] border-2">
                          <span className="absolute bottom-0 left-0 rounded-tr-lg bg-ink/80 px-1 text-[10px] font-extrabold leading-tight">{levelOf(s.heroId)}</span>
                          <span className={`pz-range ${isMelee(h) ? 'is-melee' : 'is-ranged'}`}>{isMelee(h) ? 'Cận' : 'Xa'}</span>
                        </Portrait>
                        <FitText className="block px-0.5 pt-0.5 text-center text-[10px] font-extrabold leading-tight">{h.name}</FitText>
                        <FitText className="block px-0.5 pb-0.5 text-center text-[9px] font-bold leading-tight text-muted">{ROLE_NAMES[h.role]}</FitText>
                      </>
                    ) : (
                      <span className="fcell-plus" aria-hidden />
                    )}
                  </button>
                );
              })
            ])}
          </div>
          <div className="mt-2 space-y-0.5 text-center" data-testid="puzzle-errors">
            {errors.length === 0
              ? <p className="text-[12px] font-extrabold text-win">Cách xếp hợp lệ. Bấm Thử để xem kết quả.</p>
              : !placement.length
                ? <p className="text-[12px] font-bold text-muted">Xếp đủ {p.heroes.length} tướng của đề vào sân để thử.</p>
                : errors.map(e => <p key={e} className="text-[12px] font-extrabold text-lose">{e}</p>)}
          </div>
        </Panel>

        {/* Gợi ý */}
        <Panel tone="ngoc" title="Gợi ý" className="px-3 pb-3">
          <p className="mb-1.5 text-center text-[11px] font-bold leading-snug text-muted">{texts.tagline}</p>
          {hintShown ? (
            <p className="text-center text-[13px] font-bold leading-snug" data-testid="puzzle-hint">{text.hint || 'Câu này chưa có gợi ý. Tự nghĩ thêm một bước nhé.'}</p>
          ) : (
            <div className="text-center">
              <p className="mb-2 text-[12px] font-bold text-muted">Gợi ý tự mở sau lần thử đầu tiên.</p>
              <Button size="sm" onClick={() => setHintOpen(true)} data-testid="puzzle-hint-open">Xem gợi ý ngay</Button>
            </div>
          )}
        </Panel>

        <Button block disabled className="opacity-60" data-testid="puzzle-share">Chia sẻ</Button>
      </div>

      {/* Thanh dưới: đội cho sẵn luôn trong tầm tay (chạm tướng rồi chạm ô), rồi Xếp lại, Gỡ; Thử là nút hành động ở hàng đáy */}
      <div className="pz-bar px-3 pb-1 pt-1.5">
        <p className="mb-1.5 text-center text-[11px] font-bold text-muted" data-testid="puzzle-bar-note">
          {selected
            ? <span className="text-gold">Đang cầm {heroName(selected)}: chạm ô để đặt, ô có người thì đổi chỗ</span>
            : placement.length && errors.length
              ? <span className="text-lose">{errors[0]}</span>
              : `Đội cho sẵn ${placement.length}/${Math.min(p.heroes.length, MAX_ON_FIELD)}. Chạm tướng rồi chạm ô.`}
        </p>
        <div className="pz-roster mb-2" style={{ gridTemplateColumns: `repeat(${Math.max(p.heroes.length, 4)}, minmax(0, 1fr))` }} data-testid="puzzle-roster">
          {p.heroes.map(ph => {
            const h = content.heroes[ph.heroId]!;
            const placed = cellOf(ph.heroId) !== undefined;
            const sel = selected === ph.heroId;
            return (
              <button key={ph.heroId} data-sfx="none" onClick={() => tapHero(ph.heroId)} data-testid={`pz-hero-${ph.heroId}`}
                className={`pz-card ${sel ? 'is-selected' : ''} ${placed && !sel ? 'is-placed' : ''}`}>
                <Portrait heroId={ph.heroId} className="mx-auto w-10 rounded-[10px] border-2">
                  <span className="absolute bottom-0 left-0 rounded-tr-lg bg-ink/80 px-1 text-[10px] font-extrabold leading-tight">{ph.level}</span>
                  <span className={`pz-range ${isMelee(h) ? 'is-melee' : 'is-ranged'}`}>{isMelee(h) ? 'Cận' : 'Xa'}</span>
                </Portrait>
                <FitText className="mt-0.5 block text-[10px] font-extrabold leading-tight">{h.name}</FitText>
                <FitText className="block text-[9px] font-bold leading-tight text-muted">
                  {placed ? <span className="text-win">Đã đặt</span> : `${ROLE_NAMES[h.role]}, cấp ${ph.level}${ph.star ? `, ${ph.star} sao` : ''}`}
                </FitText>
              </button>
            );
          })}
        </div>
        <div className="flex gap-2">
          <Button size="sm" className="shrink-0 whitespace-nowrap" disabled={!placement.length} onClick={clear} data-testid="puzzle-clear">Xếp lại</Button>
          <Button size="sm" className="shrink-0" disabled={!selected || cellOf(selected) === undefined} onClick={() => selected && remove(selected)} data-testid="puzzle-remove">Gỡ</Button>
        </div>
      </div>
    </ScreenShell>
  );
}
