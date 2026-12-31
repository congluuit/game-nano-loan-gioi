// Trận của các tính năng trong @nxt/core features/ (FeatureBattle: Cân Não, Ra Đề, Chợ Phiên): mở phiên start_battle rồi vào màn trận.
// Mỗi tính năng gọi registerFeatureBattle ở file của mình để khai tên trận, tên đối thủ, màn quay về, lời kết quả.
import { battleInputFor, defaultContent } from '@nxt/core';
import type { BattleSession, FeatureBattleMode, FeatureBattleSpec } from '@nxt/core';
import type { BattleInput, BattleLog } from '@nxt/sim';
import { useGame } from '../store';
import type { Screen } from '../store';

export interface FeatureBattleUi {
  title: string;
  /** Màn quay về sau trận. */
  back: Screen;
  backLabel: string;
  foeName(session: BattleSession): string;
  /** Tranh nền trận (đường dẫn trong public); thiếu thì dùng nền ải đang tới. */
  bg?: string;
  /** Lời ở màn kết quả theo meta của submit_battle. */
  quote?(win: boolean, meta: Readonly<Record<string, unknown>>): string | undefined;
  loseQuote?: string;
  /** Đánh lại cùng trận khi thua hay khi nộp lỗi; thiếu là không cho. */
  retry?(session: BattleSession): (() => void) | undefined;
  /** Trận tự đánh, không có lệnh tay: bỏ nút tung tay và không báo tắt tự động. */
  autoOnly?: boolean;
  /** Đội không lấy từ tướng của người chơi: màn kết quả bỏ nút Nâng tướng, Xếp trận. */
  loaned?: boolean;
  /** Cho Bỏ qua ngay từ lần đầu. */
  canSkip?: boolean;
  /** Trận chạy trọn ở máy (startLocalBattle): trả meta thì màn trận không nộp submit_battle. */
  local?(session: BattleSession, log: BattleLog): Readonly<Record<string, unknown>> | undefined;
  /** submit_battle đã được nhận. */
  onSettled?(session: BattleSession, meta: Readonly<Record<string, unknown>>): void;
}

const registry = new Map<FeatureBattleMode, FeatureBattleUi>();

export function registerFeatureBattle(mode: FeatureBattleMode, ui: FeatureBattleUi): void {
  registry.set(mode, ui);
}

export const featureBattleUi = (mode: string): FeatureBattleUi | undefined => registry.get(mode as FeatureBattleMode);

let seq = 0;

const CLEARED = {
  battleDungeon: null, battleTower: null, battlePuzzle: null, battleElite: null, battleGate: null, battleBoss: null, battleArena: null
} as const;

/** Trận thử ở máy, không mở phiên và không cần mạng; ui.local nhận kết quả. */
export function startLocalBattle(spec: FeatureBattleSpec, input: BattleInput, snap?: string): void {
  const key = -4_000_000 - (++seq);
  const session: BattleSession = { id: `local${seq}`, spec, seed: input.seed, at: 0, expiresAt: Number.MAX_SAFE_INTEGER, ...(snap ? { snap } : {}) };
  useGame.setState({
    screen: 'battle', battleFrom: registry.get(spec.mode)?.back ?? 'home', ...CLEARED,
    battleOpen: { key, spec, status: 'ready', session, input }
  });
}

/** Mở trận: màn trận tự báo khi start_battle bị từ chối (nút Quay lại về ui.back). */
export function startFeatureBattle(spec: FeatureBattleSpec): void {
  const g = useGame;
  const key = -4_000_000 - (++seq);
  g.setState({
    screen: 'battle', battleFrom: registry.get(spec.mode)?.back ?? 'home',
    ...CLEARED, battleOpen: { key, spec, status: 'pending' }
  });
  const fail = (error: string) => { if (g.getState().battleOpen?.key === key) g.setState({ battleOpen: { key, spec, status: 'error', error } }); };
  g.getState().dispatchAsync({ kind: 'start_battle', spec }).then(r => {
    if (g.getState().battleOpen?.key !== key) return;
    if (!r.ok) { fail(r.error); return; }
    const session = r.state.battle.session;
    if (!session) { fail('Chưa mở được trận, thử lại nhé'); return; }
    try {
      g.setState({ battleOpen: { key, spec: session.spec, status: 'ready', session, input: battleInputFor(r.state, session, defaultContent()) } });
    } catch (e) { fail(e instanceof Error ? e.message : String(e)); }
  }, (e: unknown) => fail(e instanceof Error ? e.message : String(e)));
}
