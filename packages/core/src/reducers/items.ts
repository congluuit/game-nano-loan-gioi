// Kho vật phẩm: grant cộng, spend trừ, open_chest quay rương, dev_grant cấp thẳng.
// open_chest nhân nội dung rương theo boost drop target chest của sự kiện đang chạy (eventDropMult, làm tròn xuống).
// Hợp đồng: grant và spend trả state mới (không sửa tại chỗ); spend trả null khi thiếu; không số lượng nào âm.
// Mọi phần thưởng của mọi lệnh đều phải đi qua grant để một chỗ kiểm tra id và số lượng.
import { mergeReward } from '@nxt/data';
import type { ChestDef, Reward } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx } from '../ctx';
import type { PlayerState } from '../state';
import { boostReward, eventDropMult } from './events';
import { countError, fail, isInt, ok } from './util';

export type GrantResult = { ok: true; state: PlayerState } | { ok: false; error: string };

/**
 * Cộng vật phẩm vào state. Từ chối item không có trong nội dung game, số lượng âm hoặc không nguyên.
 * Các dòng trùng item được gộp trước khi cộng; dòng qty 0 bị bỏ.
 */
export function grant(state: PlayerState, reward: Reward, ctx: Ctx): GrantResult {
  const merged = mergeReward(reward);
  for (const r of merged) {
    if (!ctx.content.items[r.item]) return { ok: false, error: `Không có vật phẩm ${r.item}` };
    if (!isInt(r.qty) || r.qty < 0) return { ok: false, error: `Số lượng ${r.item} không hợp lệ: ${r.qty}` };
  }
  if (merged.length === 0) return { ok: true, state };
  const items = { ...state.items };
  for (const r of merged) items[r.item] = (items[r.item] ?? 0) + r.qty;
  return { ok: true, state: { ...state, items } };
}

/**
 * Trừ vật phẩm. Trả null khi thiếu bất kỳ dòng nào, khi item không tồn tại,
 * hoặc khi số lượng âm hay không nguyên. Không bao giờ để số lượng âm.
 */
export function spend(state: PlayerState, cost: Reward, ctx: Ctx): PlayerState | null {
  const merged = mergeReward(cost);
  for (const c of merged) {
    if (!ctx.content.items[c.item]) return null;
    if (!isInt(c.qty) || c.qty < 0) return null;
    if ((state.items[c.item] ?? 0) < c.qty) return null;
  }
  if (merged.length === 0) return state;
  const items = { ...state.items };
  for (const c of merged) items[c.item] = (items[c.item] ?? 0) - c.qty;
  return { ...state, items };
}

/** Quay một rương bằng ctx.rng: phần fixed cộng một lần, phần pool quay `rolls` lần theo trọng số. */
export function rollChest(def: ChestDef, ctx: Ctx): Reward {
  const out: Reward = [];
  if (def.fixed) for (const r of def.fixed) out.push({ item: r.item, qty: r.qty });
  if (def.pool && def.pool.length > 0) {
    const total = def.pool.reduce((s, p) => s + p.weight, 0);
    for (let i = 0; i < def.rolls; i++) {
      let pick = ctx.rng.next() * total;
      let entry = def.pool[def.pool.length - 1]!;
      for (const p of def.pool) {
        pick -= p.weight;
        if (pick < 0) { entry = p; break; }
      }
      const qty = Array.isArray(entry.qty)
        ? entry.qty[0] + ctx.rng.int(entry.qty[1] - entry.qty[0] + 1)
        : entry.qty;
      out.push({ item: entry.item, qty });
    }
  }
  return mergeReward(out);
}

export function openChest(state: PlayerState, cmd: Extract<Command, { kind: 'open_chest' }>, ctx: Ctx) {
  const count = cmd.count ?? 1;
  const def = ctx.content.chests[cmd.chestId];
  if (!def) return fail(`Không có rương ${cmd.chestId}`);
  const badCount = countError(count, 'rương');
  if (badCount) return fail(badCount);
  const cost: Reward = [{ item: cmd.chestId, qty: count }];
  const afterSpend = spend(state, cost, ctx);
  if (!afterSpend) return fail(`Không đủ ${ctx.content.items[cmd.chestId]?.name ?? cmd.chestId} (cần ${count}, có ${state.items[cmd.chestId] ?? 0})`);
  const rolled: Reward = [];
  for (let i = 0; i < count; i++) rolled.push(...rollChest(def, ctx));
  const boost = def.noBoost ? 1 : eventDropMult(ctx.now, 'chest', ctx.content);
  const reward = boostReward(mergeReward(rolled), boost).filter(r => r.qty > 0);
  const granted = grant(afterSpend, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, { reward, cost, ...(boost > 1 ? { meta: { boost } } : {}) });
}

/** Lệnh system_grant ghi grantId vào mail.delivered với tiền tố này (dùng chung danh sách chống trùng với thư server). */
export const SYSTEM_GRANT_PREFIX = 'grant:';
/** Chỉ giữ chừng này grantId gần nhất trong mail.delivered. */
export const SYSTEM_GRANT_KEEP = 200;

/** Cấp thẳng do server gửi (quà Beta, admin cấp thêm). Chỉ ctx.system; grantId trùng thì bỏ qua. */
export function systemGrant(state: PlayerState, cmd: Extract<Command, { kind: 'system_grant' }>, ctx: Ctx) {
  if (!ctx.system) return fail('Lệnh system_grant chỉ server gửi');
  if (typeof cmd.grantId !== 'string' || !cmd.grantId || cmd.grantId.length > 80) return fail('system_grant: grantId sai');
  if (typeof cmd.source !== 'string') return fail('system_grant: thiếu source');
  if (!Array.isArray(cmd.reward) || cmd.reward.length === 0) return fail('system_grant cần danh sách thưởng');
  const key = SYSTEM_GRANT_PREFIX + cmd.grantId;
  if (state.mail.delivered.includes(key)) return ok(state, { reward: [], cost: [], meta: { dup: true } });
  const reward = mergeReward(cmd.reward);
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const s = granted.state;
  const mine = s.mail.delivered.filter(d => d.startsWith(SYSTEM_GRANT_PREFIX));
  const drop = new Set(mine.slice(0, Math.max(0, mine.length + 1 - SYSTEM_GRANT_KEEP)));
  const delivered = [...s.mail.delivered.filter(d => !drop.has(d)), key];
  return ok({ ...s, mail: { ...s.mail, delivered } }, { reward, cost: [] });
}

export function devGrant(state: PlayerState, cmd: Extract<Command, { kind: 'dev_grant' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_grant chỉ chạy ở bản dev');
  if (!Array.isArray(cmd.reward)) return fail('dev_grant cần danh sách thưởng');
  const reward = mergeReward(cmd.reward);
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, { reward, cost: [] });
}
