// Dữ liệu cho màn Mê Cung. Màn đọc MazeUi dưới đây; mazeUi dựng từ mazeView của @nxt/core:
// trạng thái lượt, bản đồ tầng có trạng thái từng ô, đội (máu, nộ, ngã, lính thuê), di vật, offer kèm giá thương nhân, Quét Nhanh.
// Lượt tuần chưa mở thì mazeView trả lượt sẽ mở (bản đồ xem trước), lệnh maze_* đầu tiên mở lượt thật.
import { defaultContent, mazeView } from '@nxt/core';
import type { MazeRunStatus, MazeState, MazeView, PlayerState } from '@nxt/core';
import type { MazeNode, MazeNodeKind } from '@nxt/data';

/** done: đã qua; here: đang đứng; open: đi được; locked: chưa tới; missed: hàng đã đi qua mà không chọn ô này (mờ hẳn). */
export type MazeNodeStatus = 'done' | 'here' | 'open' | 'locked' | 'missed';

export interface MazeUiNode extends MazeNode { status: MazeNodeStatus }

export interface MazeUiMember {
  key: string;
  heroId: string;
  /** Máu theo tỷ lệ máu tối đa 0..1. */
  hp: number;
  /** Nộ 0..100. */
  rage: number;
  dead: boolean;
  merc: boolean;
  /** Không vào trận được (tướng đã rời đội hình, đội đầy). */
  bench: boolean;
}

export interface MazeUi {
  view: MazeView;
  status: MazeRunStatus;
  unlocked: boolean;
  /** Lượt tuần này đã mở trong state; chưa thì bản đồ là xem trước. */
  started: boolean;
  /** Lượt tuần này trong state (cho tóm tắt), null khi chưa mở. */
  run: MazeState | null;
  week: string;
  floor: number;
  floors: number;
  rows: number;
  width: number;
  nodes: MazeUiNode[];
  here: MazeUiNode | null;
  /** Ô trận đang đứng chưa thắng. */
  fight: MazeUiNode | null;
  team: MazeUiMember[];
  relics: string[];
  offer: MazeView['offer'];
  /** Lượt tuần này đã xong: qua hết, thua hết người, bỏ lượt hay đã quét. */
  finished: boolean;
  coins: number;
  msLeft: number;
}

const HOUR = 3600000;
const DAY = 24 * HOUR;
export const BATTLE_KINDS: readonly MazeNodeKind[] = ['battle', 'elite', 'boss'];
export const isBattle = (k: MazeNodeKind) => BATTLE_KINDS.includes(k);

export function duration(ms: number): string {
  const d = Math.floor(ms / DAY), h = Math.floor((ms % DAY) / HOUR), m = Math.floor((ms % HOUR) / 60000);
  return d > 0 ? `${d} ngày ${h} giờ` : h > 0 ? `${h} giờ ${m} phút` : `${Math.max(1, m)} phút`;
}

/** Ô khóa ở hàng thấp hơn hay bằng hàng đang đứng là ô đã bỏ lỡ. */
function withMissed(map: MazeView['map']): MazeUiNode[] {
  const here = map.find(n => n.state === 'here');
  return map.map(({ state, ...n }) => ({ ...n, status: state === 'locked' && here && n.row <= here.row ? 'missed' : state }));
}

/** Dựng dữ liệu màn từ state. */
export function mazeUi(state: PlayerState, now: number): MazeUi {
  const v = mazeView(state, now, defaultContent());
  const nodes = withMissed(v.map);
  const here = nodes.find(n => n.status === 'here') ?? null;
  const fight = v.fight ? nodes.find(n => n.id === v.fight) ?? null : null;
  // Đội: tướng của mình theo thứ tự đội hình (còn vào trận được trước), rồi lính thuê.
  const team: MazeUiMember[] = v.team
    .map(t => ({ key: t.key, heroId: t.heroId, hp: Math.max(0, Math.min(1, t.hp)), rage: Math.max(0, Math.min(100, t.rage)), dead: t.fallen, merc: t.merc, bench: !t.inLineup }))
    .sort((a, b) => Number(a.merc) - Number(b.merc) || Number(a.bench) - Number(b.bench));
  const rows = nodes.reduce((m, n) => Math.max(m, n.row + 1), 0);
  const width = nodes.reduce((m, n) => Math.max(m, n.col + 1), 1);
  return {
    view: v,
    status: v.status,
    unlocked: v.unlocked,
    started: v.started,
    run: v.started ? state.maze ?? null : null,
    week: v.week,
    floor: Math.min(v.floor, v.floors - 1),
    floors: v.floors,
    rows, width, nodes, here, fight, team,
    relics: v.relics.map(r => r.id),
    offer: v.offer,
    finished: v.status === 'cleared' || v.status === 'lost' || v.status === 'ended' || v.status === 'swept',
    coins: v.coins,
    msLeft: v.msLeft
  };
}
