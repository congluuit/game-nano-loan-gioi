// Ải Vô Tận theo mùa: mở khóa, leo qua start_battle và submit_battle, đổi mùa, đi nhanh, phần treo máy, dọn save.
import { describe, expect, it } from 'vitest';
import { endlessData, endlessFloor, endlessRewardRange, MAX_STAGE } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import { apply, battleInputFor, battleStats, defaultContent, endlessIdleExtra, endlessView, makeCtx, migrate } from '../src';
import type { PlayerState } from '../src';
import { mustFail, mustOk, setup } from './helpers';

const DAY = 86_400_000;
const S1 = Date.parse(endlessData.epoch) + 3 * DAY;
const S2 = S1 + endlessData.days * DAY;
const c = defaultContent();
const at = (now: number, dev = false) => makeCtx(now, 42, dev);

function ready(over: Partial<PlayerState> = {}): PlayerState {
  const { state } = setup({ now: S1 });
  const heroes = Object.fromEntries(Object.entries(state.heroes).map(([id, h]) => [id, { ...h, level: 200, star: 12 }]));
  return { ...state, heroes, campaign: { ...state.campaign, cleared: MAX_STAGE }, ...over };
}
const climb = (season: number, floor: number, prev = 0): PlayerState['endless'] => ({ season, floor, prev, best: Math.max(floor, prev) });

/** Mở trận, đánh bằng sim, nộp. */
function fight(state: PlayerState, season: number, floor: number, now: number) {
  const opened = mustOk(state, { kind: 'start_battle', spec: { mode: 'endless', season, floor } }, at(now));
  const session = opened.state.battle.session!;
  const log = simulateBattle(battleInputFor(opened.state, session, c), c.sim);
  return { log, done: mustOk(opened.state, { kind: 'submit_battle', battleId: session.id, inputs: log.inputs, summary: { winner: log.winner, duration: log.duration, ...battleStats(log) } }, at(now)) };
}

describe('mở khóa', () => {
  it('cần qua hết ải và tới ngày mở mùa 1', () => {
    const s = ready();
    expect(mustFail({ ...s, campaign: { ...s.campaign, cleared: MAX_STAGE - 1 } }, { kind: 'start_battle', spec: { mode: 'endless', season: 1, floor: 1 } }, at(S1))).toContain('chưa vào được');
    expect(mustFail(s, { kind: 'start_battle', spec: { mode: 'endless', season: 0, floor: 1 } }, at(S1 - 30 * DAY))).toContain('18/01/2027');
    expect(endlessView(s, { now: S1, content: c })).toMatchObject({ season: 1, lock: '', floor: 0, canFight: true, sweepTo: 0 });
  });

  it('chỉ đánh đúng tầng kế của mùa đang chạy; spec hỏng thì từ chối', () => {
    const s = ready();
    mustFail(s, { kind: 'start_battle', spec: { mode: 'endless', season: 1, floor: 2 } }, at(S1));
    mustFail(s, { kind: 'start_battle', spec: { mode: 'endless', season: 2, floor: 1 } }, at(S1));
    mustFail(s, { kind: 'start_battle', spec: { mode: 'endless', season: 1 } as never }, at(S1));
  });
});

describe('leo tầng', () => {
  it('trận dùng đội địch của tầng; thắng thì lên tầng và nhận thưởng tầng, thua thì giữ nguyên', () => {
    let s = ready();
    const won: number[] = [];
    let lost = false;
    for (let f = 1; f <= 60 && !lost; f++) {
      const r = fight(s, 1, f, S1);
      if (r.log.winner === 0) {
        expect(r.done.state.endless).toEqual(climb(1, f));
        expect(r.done.result.reward).toEqual(endlessFloor(1, f)!.reward);
        expect(r.done.result.meta).toMatchObject({ win: true, floor: f, time: expect.any(Number) });
        won.push(f);
      } else {
        lost = true;
        expect(r.done.state.endless).toEqual(s.endless);
        expect(r.done.result.reward).toEqual([]);
      }
      s = r.done.state;
    }
    expect(won.length).toBeGreaterThan(0);
    expect(lost).toBe(true);
  });

  it('hết mùa giữa trận thì trận cũ không tính vào mùa mới', () => {
    const s = ready({ endless: climb(1, 4) });
    const opened = mustOk(s, { kind: 'start_battle', spec: { mode: 'endless', season: 1, floor: 5 } }, at(S2 - 3 * DAY - 1000));
    const r = apply(opened.state, { kind: 'endless_win', season: 1, floor: 5 }, at(S2));
    expect(r.ok).toBe(false);
  });

  it('server chặn endless_win gửi thẳng', () => {
    const ctx = { ...at(S1), strictBattle: true };
    expect(apply(ready(), { kind: 'endless_win', season: 1, floor: 1 }, ctx).ok).toBe(false);
  });
});

describe('sang mùa', () => {
  it('leo lại từ tầng 1, tầng cũ thành prev, đi nhanh tới prev trừ sweepBack và nhận đủ thưởng', () => {
    const s = ready({ endless: climb(1, 48) });
    const v = endlessView(s, { now: S2, content: c });
    expect(v).toMatchObject({ season: 2, floor: 0, prev: 48, best: 48, sweepTo: 28 });
    const r = mustOk(s, { kind: 'endless_sweep' }, at(S2));
    expect(r.state.endless).toEqual(climb(2, 28, 48));
    expect(r.result.reward).toEqual(endlessRewardRange(1, 28));
    mustFail(r.state, { kind: 'endless_sweep' }, at(S2));
  });

  it('nghỉ vài mùa vẫn tính từ mùa leo gần nhất; leo thấp thì không có đoạn đi nhanh', () => {
    expect(endlessView(ready({ endless: climb(1, 48) }), { now: S2 + 90 * DAY, content: c }).sweepTo).toBe(28);
    mustFail(ready({ endless: climb(1, 20) }), { kind: 'endless_sweep' }, at(S2));
  });
});

describe('treo máy', () => {
  it('cộng theo tầng của mùa đang chạy, sang mùa thì hết', () => {
    const s = ready({ endless: climb(1, 34) });
    const base = [{ item: 'vang', qty: 1000 }, { item: 'kimcuong', qty: 50 }];
    expect(endlessIdleExtra(s, base, S1, c)).toEqual([{ item: 'vang', qty: 60 }]);
    expect(endlessIdleExtra(s, base, S2, c)).toEqual([]);
  });

  it('claim_idle trả phần cộng trong thưởng và vào túi', () => {
    const idle = { ...ready().idle, lastClaimAt: S1 - 6 * 3_600_000 };
    const plain = mustOk(ready({ idle }), { kind: 'claim_idle' }, at(S1));
    const more = mustOk(ready({ idle, endless: climb(1, 100) }), { kind: 'claim_idle' }, at(S1));
    const gold = (r: typeof plain) => r.result.reward.find(x => x.item === 'vang')!.qty;
    expect(gold(more)).toBe(gold(plain) + Math.floor(gold(plain) * 0.2));
    expect(more.state.items['vang']! - ready().items['vang']!).toBe(gold(more));
    expect(more.result.meta).toMatchObject({ endlessIdle: true });
  });
});

describe('save và lệnh dev', () => {
  it('migrate giữ nhánh đúng, bỏ nhánh hỏng', () => {
    const s = ready({ endless: climb(2, 12, 40) });
    expect(migrate(JSON.parse(JSON.stringify(s)), S1).endless).toEqual(climb(2, 12, 40));
    expect(migrate({ ...JSON.parse(JSON.stringify(s)), endless: { season: 'x' } }, S1).endless).toBeUndefined();
  });

  it('dev_set_endless chỉ chạy ở bản dev', () => {
    mustFail(ready(), { kind: 'dev_set_endless', floor: 5 }, at(S1));
    expect(mustOk(ready(), { kind: 'dev_set_endless', floor: 5, prev: 40 }, at(S1, true)).state.endless).toEqual(climb(1, 5, 40));
  });
});
