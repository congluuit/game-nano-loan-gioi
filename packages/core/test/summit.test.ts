// Giải Đỉnh Cao phía người chơi: daily_reset phát Xu Dự Đoán khi mở tính năng, có trần, mỗi ngày
// game một lần; summit_predict kiểm số xu, bên chọn, ext.summit khớp trận, còn nhận, chưa đặt; trừ xu đúng, không âm; lệnh chờ
// server.
import { describe, expect, it } from 'vitest';
import { summitData, summitGameInput, summitGameResult } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import { makeCtx, serverResolved, SUMMIT_OWN_MATCH_ERROR, summitDailyGrant, teamInputOf } from '../src';
import type { Command, Ctx, PlayerState } from '../src';
import { mustFail, mustOk, NOW, setup } from './helpers';

const { state: fresh, ctx } = setup();
const d = summitData;
const CUR = d.predict.currency;
const DAY = 86400000;
const MATCH = 'A1-1';

/** State qua ải cleared (mặc định 150, đã mở Giải Đỉnh Cao ở ải 75), đang có coins xu dự đoán. */
function player(coins = 0, cleared = 150): PlayerState {
  return { ...fresh, campaign: { ...fresh.campaign, cleared }, items: { ...fresh.items, [CUR]: coins } };
}

type Match = { id: string; open: boolean; placed: boolean; own?: boolean };
const withExt = (match: Match | null | undefined, now = NOW): Ctx =>
  ({ ...makeCtx(now, 42), ...(match === undefined ? {} : { ext: { summit: { match } } }) });
const open = (o: Partial<Match> = {}): Match => ({ id: MATCH, open: true, placed: false, ...o });
const predict = (amount: number, pick: 0 | 1 = 0, matchId = MATCH): Command => ({ kind: 'summit_predict', matchId, pick, amount });

describe('daily_reset: Xu Dự Đoán', () => {
  it('sang ngày mới cộng predict.daily xu, reward và meta.summitCoins ghi số xu', () => {
    const r = mustOk(player(0), { kind: 'daily_reset' }, ctx);
    expect(r.state.items[CUR]).toBe(d.predict.daily);
    expect(r.result.reward).toEqual([{ item: CUR, qty: d.predict.daily }]);
    expect(r.result.meta).toMatchObject({ changed: true, summitCoins: d.predict.daily });
  });

  it('mỗi ngày game một lần: gọi lại cùng ngày không cộng, ngày sau cộng tiếp', () => {
    const a = mustOk(player(0), { kind: 'daily_reset' }, ctx);
    const b = mustOk(a.state, { kind: 'daily_reset' }, ctx);
    expect(b.state.items[CUR]).toBe(d.predict.daily);
    expect(b.result.meta).toMatchObject({ changed: false });
    expect(b.result.meta?.summitCoins).toBeUndefined();
    const c = mustOk(b.state, { kind: 'daily_reset' }, makeCtx(NOW + DAY, 42));
    expect(c.state.items[CUR]).toBe(2 * d.predict.daily);
  });

  it('trần predict.cap: gần trần chỉ cộng phần còn thiếu, chạm hay quá trần không cộng', () => {
    const near = d.predict.cap - 30;
    expect(mustOk(player(near), { kind: 'daily_reset' }, ctx).state.items[CUR]).toBe(d.predict.cap);
    const at = mustOk(player(d.predict.cap), { kind: 'daily_reset' }, ctx);
    expect(at.state.items[CUR]).toBe(d.predict.cap);
    expect(at.result.reward).toEqual([]);
    // Thư trả thưởng đưa xu quá trần: giữ nguyên, không cộng.
    expect(mustOk(player(d.predict.cap + 400), { kind: 'daily_reset' }, ctx).state.items[CUR]).toBe(d.predict.cap + 400);
    // Mười ngày liên tiếp không tiêu: dừng ở trần.
    let s = player(0);
    for (let i = 0; i < 10; i++) s = mustOk(s, { kind: 'daily_reset' }, makeCtx(NOW + i * DAY, 42)).state;
    expect(s.items[CUR]).toBe(d.predict.cap);
  });

  it('chưa mở tính năng (dưới ải 75) thì không phát', () => {
    const r = mustOk(player(0, 74), { kind: 'daily_reset' }, ctx);
    expect(r.state.items[CUR] ?? 0).toBe(0);
    expect(r.result.reward).toEqual([]);
    expect(summitDailyGrant(player(0, 74), ctx).coins).toBe(0);
    expect(summitDailyGrant(player(0, 75), ctx).coins).toBe(d.predict.daily);
  });
});

describe('summit_predict', () => {
  it('là lệnh chờ server', () => {
    expect(serverResolved('summit_predict')).toBe(true);
  });

  it('đặt đúng: trừ xu, meta matchId, pick, amount', () => {
    const r = mustOk(player(200), predict(60, 1), withExt(open()));
    expect(r.state.items[CUR]).toBe(140);
    expect(r.result.cost).toEqual([{ item: CUR, qty: 60 }]);
    expect(r.result.reward).toEqual([]);
    expect(r.result.meta).toEqual({ matchId: MATCH, pick: 1, amount: 60 });
    // Đặt hết xu, về đúng 0.
    expect(mustOk(player(d.predict.max), predict(d.predict.max), withExt(open())).state.items[CUR]).toBe(0);
    expect(mustOk(player(d.predict.min), predict(d.predict.min), withExt(open())).state.items[CUR]).toBe(0);
  });

  it('chưa mở tính năng, số xu ngoài min max hay không nguyên, bên sai, thiếu trận thì từ chối', () => {
    const ok = withExt(open());
    expect(mustFail(player(200, 10), predict(50), ok)).toMatch(/Giải Đỉnh Cao mở ở ải/);
    expect(mustFail(player(200), predict(d.predict.min - 1), ok)).toMatch(/Đặt từ/);
    expect(mustFail(player(500), predict(d.predict.max + 1), ok)).toMatch(/Đặt từ/);
    expect(mustFail(player(200), predict(15.5), ok)).toMatch(/Đặt từ/);
    expect(mustFail(player(200), { kind: 'summit_predict', matchId: MATCH, pick: 2 as 0, amount: 50 }, ok)).toMatch(/hai bên/);
    expect(mustFail(player(200), predict(50, 0, ''), ok)).toMatch(/Thiếu trận/);
  });

  it('offline (thiếu ext) cần mạng; trận null, sai id, hết nhận, đã đặt thì từ chối', () => {
    expect(mustFail(player(200), predict(50), withExt(undefined))).toBe('Giải Đỉnh Cao cần mạng');
    expect(mustFail(player(200), predict(50), { ...makeCtx(NOW, 42), ext: {} })).toBe('Giải Đỉnh Cao cần mạng');
    expect(mustFail(player(200), predict(50), withExt(null))).toMatch(/Không có trận/);
    expect(mustFail(player(200), predict(50), withExt(open({ id: 'A1-2' })))).toMatch(/Không có trận/);
    expect(mustFail(player(200), predict(50), withExt(open({ open: false })))).toMatch(/hết nhận/);
    expect(mustFail(player(200), predict(50), withExt(open({ placed: true })))).toMatch(/đã đoán/);
    // Trận của chính mình: lời riêng, đứng trước hết nhận (server gửi own kèm open false).
    expect(mustFail(player(200), predict(50), withExt(open({ open: false, own: true })))).toBe(SUMMIT_OWN_MATCH_ERROR);
  });

  it('không đủ xu thì từ chối, không âm', () => {
    expect(mustFail(player(30), predict(50), withExt(open()))).toMatch(/Không đủ Xu Dự Đoán/);
    expect(mustFail(player(0), predict(d.predict.min), withExt(open()))).toMatch(/Không đủ/);
  });
});

describe('trận Giải Đỉnh Cao chạy bằng sim', () => {
  it('hai đội phòng thủ đã chụp, chạy lại cùng salt ra cùng kết quả, đọc kết quả đúng hạt giống', () => {
    const c = ctx.content;
    const team = (level: number) => {
      const heroes = { ...fresh.heroes };
      for (const s of fresh.lineups.campaign) heroes[s.heroId] = { ...heroes[s.heroId]!, level };
      return teamInputOf({ ...fresh, heroes }, fresh.lineups.campaign, c);
    };
    const teams: Record<number, ReturnType<typeof team>> = { 0: team(120), 1: team(20) };
    const match = { id: 'final-1', a: 0, b: 1 };
    for (const game of [0, 1]) {
      const g = summitGameInput('2026-11-02', 'muoi', match, game, s => teams[s]!);
      const log = simulateBattle(g.input, c.sim);
      const again = simulateBattle(summitGameInput('2026-11-02', 'muoi', match, game, s => teams[s]!).input, c.sim);
      expect(again.winner).toBe(log.winner);
      expect(again.duration).toBe(log.duration);
      const res = summitGameResult(match, game, log);
      // Đội cấp 120 thắng đội cấp 20 ở cả hai bên sân.
      expect(res.winner).toBe(0);
      expect(res.aliveA).toBeGreaterThan(0);
      expect(res.aliveB).toBe(0);
    }
  });
});
