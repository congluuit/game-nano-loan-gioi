// Gọi bốn route soát sự kiện tự chạy, đè ngày ra mắt; tên, loại, mốc của một mục; tìm def
// của lượt để sửa thưởng. Hợp đồng ở @nxt/core net-admin.ts (EventPatch, LivePatchBody, LiveReleaseBody, LiveReviewBody,
// UpcomingLiveItem); thân trả của GET /v1/admin/live/upcoming khớp LiveUpcomingResponse ở apps/api/src/admin/live-kv.ts.
import { applyLiveEvents, type EventPatch, type GameContent, type LiveConfig, type LiveEvents, type UpcomingLiveItem } from '@nxt/core';
import { eventTextOf, monetizeTextOf, skinTextOf, type EventDef, type Reward, type ReleaseKind } from '@nxt/data';
import { adminGet, adminPost, adminPut } from './api';
import { gameDayStart } from './format';

export interface LiveUpcomingResponse {
  now: number;
  days: number;
  items: UpcomingLiveItem[];
}

export const liveReviewApi = {
  upcoming: (days = 7) => adminGet<LiveUpcomingResponse>(`/v1/admin/live/upcoming?days=${days}`),
  patch: (run: string, patch: EventPatch | null) => adminPut<LiveConfig>('/v1/admin/live/patches', { run, patch }),
  review: (key: string) => adminPost<LiveConfig>('/v1/admin/live/review', { key }),
  release: (release: Record<string, string | null>) => adminPut<LiveConfig>('/v1/admin/live/release', { release })
};

/** Mục còn dưới chừng này giờ mà chưa soát thì tô đỏ. */
export const REVIEW_WARN_HOURS = 48;

export const KIND_LABEL: Record<UpcomingLiveItem['kind'], string> = {
  holiday: 'Lễ',
  event: 'Sự kiện',
  weekly: 'Sự kiện tuần',
  banner: 'Banner Tuần',
  release: 'Ra mắt'
};

export const RELEASE_LABEL: Record<ReleaseKind, string> = { hero: 'Tướng', chapter: 'Chương', skin: 'Skin', product: 'Gói' };

/** Tên đọc được của nội dung hẹn giờ. */
export function releaseName(content: GameContent, kind: ReleaseKind, id: string): string {
  if (kind === 'hero') return content.sim.heroes[id]?.name ?? id;
  if (kind === 'chapter') return `Chương ${id}`;
  if (kind === 'skin') {
    const n = skinTextOf(id).name;
    return n && n !== id ? n : id;
  }
  return monetizeTextOf().products[id]?.name ?? id;
}

/** Tên của sự kiện id (bản lễ lấy chữ theo lễ); chữ thiếu thì id. */
export function eventName(id: string): string {
  try {
    // Tên mẫu của sự kiện ra mắt UR có {hero} (game điền tướng của tuần): ở đây ghi chung.
    return (eventTextOf(id).name || id).replace(/\{hero\}/g, 'UR mới');
  } catch {
    return id;
  }
}

/** Tên đọc được của một mục danh sách tự chạy. */
export function itemTitle(content: GameContent, it: UpcomingLiveItem): string {
  if (it.kind === 'release') {
    const [kind, ...rest] = it.key.split(':');
    const id = rest.join(':') || it.id;
    if (kind === 'chapter') return releaseName(content, 'chapter', id);
    if (kind && kind in RELEASE_LABEL) return `${RELEASE_LABEL[kind as ReleaseKind]} ${releaseName(content, kind as ReleaseKind, id)}`;
    return it.id;
  }
  if (it.kind === 'banner') return 'Banner Tuần mới';
  return eventName(it.id);
}

/** Mục là lượt sự kiện sửa thưởng được (lễ, sự kiện cố định, sự kiện tuần). */
export const isEventItem = (it: Pick<UpcomingLiveItem, 'kind'>) => it.kind === 'holiday' || it.kind === 'event' || it.kind === 'weekly';

/** Id sự kiện của khóa lượt (`<id>` hay `<id>@<thứ Hai>`). */
export const runEventId = (run: string) => run.split('@')[0] ?? run;

/** live:events bỏ patches: content áp vào thấy thưởng gốc của lượt. */
export function withoutPatches(live: LiveEvents | null | undefined): LiveEvents | null {
  if (!live) return null;
  const { patches: _p, ...rest } = live;
  return rest;
}

/** Content đã áp live:events (không patches) để tìm def gốc của lượt (cả sự kiện admin tạo). */
export function contentFor(base: GameContent, live: LiveEvents | null | undefined): GameContent {
  const l = withoutPatches(live);
  if (!l) return base;
  try {
    return applyLiveEvents(base, l);
  } catch {
    return base;
  }
}

/** Mốc bắt đầu của lượt run trên def: lượt tuần là 05:00 thứ Hai, sự kiện cố định là start. */
export function runStartAt(run: string, def: EventDef | undefined): number {
  const at = run.indexOf('@');
  if (at >= 0) return gameDayStart(run.slice(at + 1));
  return def?.start ? Date.parse(def.start) : NaN;
}

/** Phần thưởng gốc của lượt mà EventPatch sửa được. */
export interface PatchBase {
  login: Reward[];
  milestones: { at: number; reward: Reward }[];
  shop: { id: string; reward: Reward; cost: Reward; limit: number }[];
  boss: { pct: number; reward: Reward }[];
  board: { upTo: number; reward: Reward }[];
}

export function patchBase(def: EventDef): PatchBase {
  return {
    login: def.login ? def.login.map(r => [...r]) : [],
    milestones: (def.points?.milestones ?? []).map(m => ({ at: m.at, reward: [...m.reward] })),
    shop: (def.shop?.goods ?? []).map(g => ({ id: g.id, reward: [...g.reward], cost: [...g.cost], limit: g.limit })),
    boss: (def.boss?.milestones ?? []).map(m => ({ pct: m.pct, reward: [...m.reward] })),
    board: (def.board?.rewards ?? []).map(r => ({ upTo: r.upTo, reward: [...r.reward] }))
  };
}

/** Thưởng gốc có patch đè lên (như applyLivePatches sẽ áp): mảng thay theo chỉ số, món cửa hàng theo id. */
export function patchedBase(base: PatchBase, p: EventPatch | undefined): PatchBase {
  if (!p) return base;
  const take = (orig: Reward[], next: Reward[] | undefined) => (next && next.length === orig.length ? next.map(r => [...r]) : orig);
  const login = take(base.login, p.login);
  const ms = take(base.milestones.map(m => m.reward), p.milestones);
  const boss = take(base.boss.map(m => m.reward), p.bossMilestones);
  const board = take(base.board.map(m => m.reward), p.boardRewards);
  return {
    login,
    milestones: base.milestones.map((m, i) => ({ ...m, reward: ms[i]! })),
    shop: base.shop.map(g => {
      const s = p.shop?.[g.id];
      return s ? { ...g, reward: s.reward ? [...s.reward] : g.reward, cost: s.cost ? [...s.cost] : g.cost, limit: s.limit ?? g.limit } : g;
    }),
    boss: base.boss.map((m, i) => ({ ...m, reward: boss[i]! })),
    board: base.board.map((m, i) => ({ ...m, reward: board[i]! }))
  };
}

const same = (a: Reward, b: Reward) => JSON.stringify(a) === JSON.stringify(b);
const sameList = (a: Reward[], b: Reward[]) => a.length === b.length && a.every((r, i) => same(r, b[i]!));

/** EventPatch từ bản nháp so với thưởng gốc: chỉ ghi phần khác gốc; không khác gì thì null. */
export function buildPatch(base: PatchBase, draft: PatchBase): EventPatch | null {
  const p: EventPatch = {};
  if (!sameList(base.login, draft.login)) p.login = draft.login;
  if (!sameList(base.milestones.map(m => m.reward), draft.milestones.map(m => m.reward))) p.milestones = draft.milestones.map(m => m.reward);
  if (!sameList(base.boss.map(m => m.reward), draft.boss.map(m => m.reward))) p.bossMilestones = draft.boss.map(m => m.reward);
  if (!sameList(base.board.map(m => m.reward), draft.board.map(m => m.reward))) p.boardRewards = draft.board.map(m => m.reward);
  const shop: NonNullable<EventPatch['shop']> = {};
  for (const [i, g] of draft.shop.entries()) {
    const o = base.shop[i]!;
    const d: { reward?: Reward; cost?: Reward; limit?: number } = {};
    if (!same(o.reward, g.reward)) d.reward = g.reward;
    if (!same(o.cost, g.cost)) d.cost = g.cost;
    if (o.limit !== g.limit) d.limit = g.limit;
    if (Object.keys(d).length > 0) shop[g.id] = d;
  }
  if (Object.keys(shop).length > 0) p.shop = shop;
  return Object.keys(p).length > 0 ? p : null;
}
