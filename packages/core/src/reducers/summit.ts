// Giải Đỉnh Cao phía người chơi. Lịch, nhánh đấu, trận, thưởng là hàm thuần ở @nxt/data
// summit.ts; giải (người vào, trận, kết quả, sổ dự đoán) nằm ở server (apps/api, DO SummitActor). Core chỉ giữ xu dự đoán:
//   - summitDailyGrant (daily_reset gọi khi sang ngày game mới): tính năng summit mở thì cộng summitDailyCoins(xu đang có), tức
//     predict.daily nhưng không vượt trần predict.cap. Mỗi ngày game một lần vì daily_reset chỉ chạy nhánh này khi đổi ngày; ngày
//     không vào game không bù.
//   - summit_predict { matchId, pick, amount } (lệnh chờ server, authority.ts): tính năng mở; pick 0 (a) hay 1 (b); amount nguyên
//     trong predict.min tới predict.max; ctx.ext.summit phải có (thiếu là bản offline: "Giải Đỉnh Cao cần mạng"), match khác null,
//     trùng matchId, không own (người chơi đá trận đó), open (còn trước predictUntil, server xét) và chưa placed (mỗi trận một
//     lần); đủ xu thì trừ. Server ghi dự đoán
//     vào SummitActor sau lệnh từ meta (matchId, pick, amount); trả thưởng summitPayout bằng thư khi trận xong.
import { summitDailyCoins, summitData } from '@nxt/data';
import type { SummitData } from '@nxt/data';
import type { ApplyResult, Command } from '../commands';
import type { Ctx } from '../ctx';
import type { PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { grant, spend } from './items';
import { fail, isInt, ok } from './util';

/**
 * Xu dự đoán của ngày game mới (daily_reset gọi trong nhánh đổi ngày). Trả state mới và số xu đã cộng (0 khi chưa mở tính năng
 * hay đã chạm trần).
 */
export function summitDailyGrant(state: PlayerState, ctx: Ctx, d: SummitData = summitData): { state: PlayerState; coins: number } {
  if (!isUnlocked(d.feature, state, ctx.content)) return { state, coins: 0 };
  const coins = summitDailyCoins(state.items[d.predict.currency] ?? 0, d);
  if (coins <= 0) return { state, coins: 0 };
  const g = grant(state, [{ item: d.predict.currency, qty: coins }], ctx);
  return g.ok ? { state: g.state, coins } : { state, coins: 0 };
}

/** Người chơi là một bên của trận thì không được đoán trận đó. */
export const SUMMIT_OWN_MATCH_ERROR = 'Trận này sếp đang đá, không đoán được trận của chính mình';

export function summitPredict(
  state: PlayerState, cmd: Extract<Command, { kind: 'summit_predict' }>, ctx: Ctx, d: SummitData = summitData
): ApplyResult {
  if (!isUnlocked(d.feature, state, ctx.content)) return fail(`Giải Đỉnh Cao ${unlockLabel(d.feature, ctx.content).toLowerCase()}`);
  if (typeof cmd.matchId !== 'string' || cmd.matchId.length === 0) return fail('Thiếu trận dự đoán');
  if (cmd.pick !== 0 && cmd.pick !== 1) return fail('Chọn một trong hai bên');
  const p = d.predict;
  if (!isInt(cmd.amount) || cmd.amount < p.min || cmd.amount > p.max) return fail(`Đặt từ ${p.min} tới ${p.max} xu`);
  const ext = ctx.ext?.summit;
  if (!ext) return fail('Giải Đỉnh Cao cần mạng');
  const m = ext.match;
  if (!m || m.id !== cmd.matchId) return fail('Không có trận này');
  if (m.own) return fail(SUMMIT_OWN_MATCH_ERROR);
  if (!m.open) return fail('Trận đã hết nhận dự đoán');
  if (m.placed) return fail('Trận này đã đoán rồi');
  const cost = [{ item: p.currency, qty: cmd.amount }];
  const next = spend(state, cost, ctx);
  if (!next) return fail('Không đủ Xu Dự Đoán');
  return ok(next, { reward: [], cost, meta: { matchId: cmd.matchId, pick: cmd.pick, amount: cmd.amount } });
}
