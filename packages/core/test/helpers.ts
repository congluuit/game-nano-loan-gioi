// Tiện ích test cho reducers: chạy apply và kiểm tra state đầu vào không bị sửa.
import { expect } from 'vitest';
import { DEFAULT_LINEUP } from '@nxt/data';
import { apply, freshState, makeCtx } from '../src';
import { freshHero, LEGACY_STARTER } from '../src/migrate';
import type { Command, Ctx, PlayerState } from '../src';

export const NOW = Date.UTC(2026, 10, 1, 3, 0, 0);

/**
 * State mẫu cho test reducer. Mặc định là save "cựu": 12 tướng LEGACY_STARTER và đội DEFAULT_LINEUP (đa số test viết trước luồng
 * người mới và chỉ cần một đội đủ người); fresh: true là đúng save người mới của freshState (hai tướng khởi đầu).
 */
export function setup(opts: { dev?: boolean; seed?: number; now?: number; fresh?: boolean } = {}) {
  const now = opts.now ?? NOW;
  const ctx = makeCtx(now, opts.seed ?? 42, opts.dev ?? false);
  const state = opts.fresh ? freshState(now) : legacyRoster(freshState(now));
  return { state, ctx };
}

/** Thêm 12 tướng LEGACY_STARTER (giữ tướng đã có) và đặt đội chiến dịch là DEFAULT_LINEUP. */
export function legacyRoster(state: PlayerState): PlayerState {
  const heroes = { ...state.heroes };
  for (const id of LEGACY_STARTER) heroes[id] ??= freshHero(id);
  const campaign = DEFAULT_LINEUP.map(u => ({ heroId: u.heroId, cell: u.cell }));
  return { ...state, heroes, lineups: { ...state.lineups, campaign } };
}

/** Chạy apply, khẳng định state đầu vào y nguyên (so sánh JSON trước và sau). */
export function run(state: PlayerState, cmd: Command, ctx: Ctx) {
  const before = JSON.stringify(state);
  const r = apply(state, cmd, ctx);
  expect(JSON.stringify(state)).toBe(before);
  return r;
}

/** Chạy apply và đòi hỏi thành công, trả state mới và result. */
export function mustOk(state: PlayerState, cmd: Command, ctx: Ctx) {
  const r = run(state, cmd, ctx);
  if (!r.ok) throw new Error(`Lệnh ${cmd.kind} thất bại: ${r.error}`);
  return r;
}

/** Chạy apply và đòi hỏi thất bại, trả thông báo lỗi. */
export function mustFail(state: PlayerState, cmd: Command, ctx: Ctx): string {
  const r = run(state, cmd, ctx);
  if (r.ok) throw new Error(`Lệnh ${cmd.kind} lẽ ra phải bị từ chối`);
  return r.error;
}

/** Đặt số lượng vật phẩm trực tiếp cho test (không qua lệnh). */
export function withItems(state: PlayerState, items: Record<string, number>): PlayerState {
  return { ...state, items: { ...state.items, ...items } };
}

/** Không khóa nào trong items âm. */
export function expectNoNegative(state: PlayerState) {
  for (const [id, qty] of Object.entries(state.items)) {
    expect(qty, `vật phẩm ${id} bị âm`).toBeGreaterThanOrEqual(0);
  }
}
