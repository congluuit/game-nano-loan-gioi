// Đấu trường bậc thang bản online: ctx.ext.arena.seats do DO ArenaLadder điền. Hạng theo ext.rank, bộ
// đối thủ ext.foes, khóa ext.lock (null là từ chối), kết quả ext.result (thắng mà swapped false thì không lên hạng), thưởng ngày
// ext.daily (bù tối đa dailyBacklog, thiếu daily thì không trả và không dời seatDay), mùa ext.seasonEnd; người thật bật Hợp Kích phe
// phải; arena_defended (chỉ ctx.system, đặt hạng mới, gọi lặp). Số đọc từ content và hàm của @nxt/data, không chép.
import { describe, expect, it } from 'vitest';
import { arenaFightReward, seatDailyReward, seatDayKey, seatSeasonReward, unlockData } from '@nxt/data';
import type { ArenaSeatFoe } from '@nxt/data';
import { arenaView, battleInputFor, makeCtx, offlineSeatFoes } from '../src';
import type { ArenaSeatsExt, Command, Ctx, PlayerState } from '../src';
import { mustFail, mustOk, NOW, setup, withItems } from './helpers';

const { state: fresh, ctx } = setup();
const d = ctx.content.arena;
const S = d.seats;
const TICKET = d.ticket;
const OPEN = unlockData.features.find(f => f.id === d.feature)!.stage;
const DAY_MS = 86400000;
const dev = makeCtx(NOW, 42, true);
const arenaMails = (s: PlayerState) => s.mail.inbox.filter(m => m.source === 'arena');

const open = (): PlayerState => withItems({ ...fresh, campaign: { ...fresh.campaign, cleared: OPEN } }, { [TICKET]: 10 });
/** Người chơi đã vào ở hạng rank (state), đủ vé. */
const ranked = (rank: number) => mustOk(open(), { kind: 'dev_set_arena', rank }, dev).state;
/** ctx của server có ext bậc thang. */
const srv = (seats: ArenaSeatsExt, c: Ctx = ctx): Ctx => ({ ...c, ext: { arena: { candidates: [], seats } } });
/** Bộ đối thủ server trả (dùng bot dựng sẵn, ô 1 là người thật). */
function foesAt(rank: number): ArenaSeatFoe[] {
  return offlineSeatFoes(rank, 7, NOW, ctx.content).map((f, i) => (i === 1 ? { ...f, kind: 'player' as const, playerId: 'p1', name: 'Người Thật', seat: undefined } : f))
    .map(f => JSON.parse(JSON.stringify(f)) as ArenaSeatFoe);
}
const sys = (c: Ctx = ctx): Ctx => ({ ...c, system: true });
const defended = (over: Partial<Extract<Command, { kind: 'arena_defended' }>> = {}): Command =>
  ({ kind: 'arena_defended', attackerId: 'atk', attackerName: 'Kẻ Tấn Công', attackerPower: 4321, win: true, delta: 0, at: NOW, ...over });

describe('online: arena_refresh', () => {
  it('hạng và bộ đối thủ lấy từ ext; thiếu foes thì từ chối', () => {
    const foes = foesAt(321);
    const r = mustOk(open(), { kind: 'arena_refresh' }, srv({ rank: 321, foes }));
    expect(r.state.arena.rank).toBe(321);
    expect(r.state.arena.foes).toEqual(foes);
    expect(arenaView(r.state, { now: NOW, content: ctx.content }).foes).toEqual(foes);
    expect(mustFail(open(), { kind: 'arena_refresh' }, srv({ rank: 321 }))).toMatch(/bộ đối thủ/);
  });

  it('bộ đối thủ hỏng (thiếu đội, người thật thiếu playerId) thì từ chối', () => {
    const foes = foesAt(321);
    expect(mustFail(open(), { kind: 'arena_refresh' }, srv({ rank: 321, foes: [{ ...foes[0]!, team: [] }] }))).toMatch(/bộ đối thủ/);
    const { playerId: _p, ...noId } = foes[1]!;
    expect(mustFail(open(), { kind: 'arena_refresh' }, srv({ rank: 321, foes: [foes[0]!, noId as ArenaSeatFoe] }))).toMatch(/bộ đối thủ/);
  });
});

describe('online: arena_fight, arena_submit', () => {
  it('lock null thì từ chối "Đối thủ đã đổi chỗ", không trừ vé; lock thiếu cũng từ chối', () => {
    const s = ranked(321);
    expect(mustFail(s, { kind: 'arena_fight', slot: 0 }, srv({ rank: 321, lock: null }))).toBe('Đối thủ đã đổi chỗ, làm mới bộ đối thủ');
    expect(mustFail(s, { kind: 'arena_fight', slot: 0 }, srv({ rank: 321 }))).toMatch(/khóa/);
  });

  it('lock hợp lệ thành mục tiêu của lượt (slot theo lệnh); người thật bật Hợp Kích phe phải', () => {
    const s = ranked(321);
    const lock = foesAt(321)[1]!;
    const r = mustOk(s, { kind: 'start_battle', spec: { mode: 'arena', slot: 1 } }, srv({ rank: 321, lock: { ...lock, slot: 9 } }));
    expect(r.state.arena.run!.target).toEqual({ ...lock, slot: 1 });
    expect(r.state.items[TICKET]).toBe(s.items[TICKET]! - 1);
    const input = battleInputFor(r.state, r.state.battle.session!, ctx.content);
    expect(input.right.units).toEqual(lock.team);
    expect(input.right.combo).toBe(true);
  });

  it('ext result đổi chỗ: hạng theo result, kỷ lục, bộ mới theo ext.foes; meta opponentId', () => {
    const s = ranked(321);
    const lock = foesAt(321)[1]!;
    const f = mustOk(s, { kind: 'arena_fight', slot: 1 }, srv({ rank: 321, lock })).state;
    const after = foesAt(lock.rank);
    const r = mustOk(f, { kind: 'arena_submit', win: true }, srv({ rank: 321, result: { rank: lock.rank, swapped: true }, foes: after }));
    expect(r.state.arena.rank).toBe(lock.rank);
    expect(r.state.arena.bestRank).toBe(lock.rank);
    expect(r.state.arena.foes).toEqual(after);
    expect(r.result.meta).toMatchObject({ swapped: true, best: true, opponentId: 'p1', seatRank: lock.rank, before: 321 });
  });

  it('ext result thắng nhưng swapped false (mục tiêu không còn ở trên): không lên hạng, chỉ thưởng lượt', () => {
    const s = ranked(321);
    const lock = foesAt(321)[0]!;
    const f = mustOk(s, { kind: 'arena_fight', slot: 0 }, srv({ rank: 321, lock })).state;
    const r = mustOk(f, { kind: 'arena_submit', win: true }, srv({ rank: 321, result: { rank: 321, swapped: false } }));
    expect(r.state.arena.rank).toBe(321);
    expect(r.state.arena.bestRank ?? 0).toBe(0);
    expect(r.result.meta).toMatchObject({ swapped: false, best: false, delta: 0 });
    expect(r.result.reward).toEqual(arenaFightReward(true, s.campaign.cleared, d).filter(x => x.qty > 0));
    expect(r.state.arena.wins).toBe(s.arena.wins + 1);
    // thiếu foes sau trận: bỏ bộ cũ, màn dựng lại
    expect(r.state.arena.foes).toBeUndefined();
  });

  it('bị đánh tụt trong lúc đánh: result.rank thấp hơn trước thì nhận hạng đó', () => {
    const s = ranked(321);
    const lock = foesAt(321)[0]!;
    const f = mustOk(s, { kind: 'arena_fight', slot: 0 }, srv({ rank: 321, lock })).state;
    const r = mustOk(f, { kind: 'arena_submit', win: false }, srv({ rank: 330, result: { rank: 330, swapped: false } }));
    expect(r.state.arena.rank).toBe(330);
  });
});

describe('online: thưởng ngày', () => {
  const afterDaily = (n: number) => arenaView(open(), { now: NOW, content: ctx.content }).nextDailyAt + (n - 1) * DAY_MS + 60_000;

  it('theo hạng DO chụp, bù tối đa dailyBacklog khóa gần nhất, seatDay về khóa mới nhất', () => {
    const s = ranked(321);
    const t = afterDaily(S.dailyBacklog + 2);
    const cur = seatDayKey(t, d);
    const days = Array.from({ length: S.dailyBacklog + 2 }, (_, i) => new Date(Date.parse(`${cur}T00:00:00Z`) - i * DAY_MS).toISOString().slice(0, 10)).reverse();
    const daily = days.map((day, i) => ({ day, rank: 100 + i }));
    const r = mustOk(s, { kind: 'daily_reset' }, srv({ rank: 321, daily }, makeCtx(t, 42)));
    const mails = arenaMails(r.state);
    expect(mails).toHaveLength(S.dailyBacklog);
    expect(mails.map(m => m.reward)).toEqual(daily.slice(-S.dailyBacklog).map(x => seatDailyReward(x.rank, d)));
    expect(r.state.arena.seatDay).toBe(cur);
    // gọi lại cùng ext: khóa đã nhận bị bỏ qua
    expect(arenaMails(mustOk(r.state, { kind: 'daily_reset' }, srv({ rank: 321, daily }, makeCtx(t, 42))).state)).toHaveLength(S.dailyBacklog);
  });

  it('có ext mà thiếu daily: không trả, không dời seatDay', () => {
    const s = ranked(321);
    const r = mustOk(s, { kind: 'daily_reset' }, srv({ rank: 321 }, makeCtx(afterDaily(2), 42)));
    expect(arenaMails(r.state)).toHaveLength(0);
    expect(r.state.arena.seatDay).toBe(s.arena.seatDay);
  });

  it('server (strictBattle) mà thiếu ext: không trả theo nhánh offline, không dời seatDay', () => {
    const s = ranked(321);
    const r = mustOk(s, { kind: 'daily_reset' }, { ...makeCtx(afterDaily(2), 42), strictBattle: true });
    expect(arenaMails(r.state)).toHaveLength(0);
    expect(r.state.arena.seatDay).toBe(s.arena.seatDay);
  });
});

describe('online: chốt mùa', () => {
  const WEEKS = 7 * d.seasonWeeks * DAY_MS;

  it('thiếu seasonEnd đúng mùa thì từ chối; có thì thư theo hạng DO chụp, hạng giữ', () => {
    const s = ranked(321);
    const c = makeCtx(NOW + WEEKS, 42);
    expect(mustFail(s, { kind: 'claim_arena_season' }, srv({ rank: 321 }, c))).toMatch(/hạng cuối mùa/);
    expect(mustFail(s, { kind: 'claim_arena_season' }, srv({ rank: 321, seasonEnd: { season: s.arena.season - 1, rank: 5 } }, c))).toMatch(/hạng cuối mùa/);
    const r = mustOk(s, { kind: 'claim_arena_season' }, srv({ rank: 321, seasonEnd: { season: s.arena.season, rank: 5 } }, c));
    const end = seatSeasonReward(5, d);
    expect(arenaMails(r.state).filter(m => JSON.stringify(m.reward) === JSON.stringify(end.reward))).toHaveLength(1);
    expect(r.state.arena.rank).toBe(321);
    expect(r.result.meta).toMatchObject({ rank: end.band.id, seat: 5 });
  });
});

describe('arena_defended', () => {
  it('chỉ ctx.system; kiểm trường', () => {
    const s = ranked(321);
    expect(mustFail(s, defended(), ctx)).toMatch(/server/);
    expect(mustFail(s, defended({ attackerId: '' }), sys())).toMatch(/id người tấn công/);
    expect(mustFail(s, defended({ win: 'x' as unknown as boolean }), sys())).toMatch(/thắng thua/);
    expect(mustFail(s, defended({ attackerPower: -1 }), sys())).toMatch(/lực chiến/);
    expect(mustFail(s, defended({ rank: 0 }), sys())).toMatch(/Hạng mới/);
    expect(mustFail(open(), defended(), sys())).toMatch(/Chưa vào/);
  });

  it('chưa chạy lệnh arena nào nhưng server đã xếp lên ladder (có rank): nhận, đặt hạng', () => {
    const r = mustOk(open(), defended({ rank: 1002 }), sys());
    expect(r.state.arena.rank).toBe(1002);
    expect(r.state.arena.defenses).toHaveLength(1);
  });

  it('thua thì tụt xuống hạng mới, ghi lịch sử phòng thủ (win là mình thắng, delta âm); thắng giữ hạng; arenaView có defenses', () => {
    const s = ranked(321);
    const lost = mustOk(s, defended({ rank: 400 }), sys());
    expect(lost.state.arena.rank).toBe(400);
    expect(lost.state.arena.defenses).toEqual([{ at: NOW, attackerId: 'atk', attacker: 'Kẻ Tấn Công', power: 4321, win: false, delta: -79, points: s.arena.points, rank: 400 }]);
    expect(lost.result.meta).toMatchObject({ rank: 400, before: 321, win: false, delta: -79 });
    const held = mustOk(lost.state, defended({ attackerId: 'b', win: false, at: NOW + 1 }), sys());
    expect(held.state.arena.rank).toBe(400);
    expect(held.state.arena.defenses!.at(-1)).toMatchObject({ win: true, delta: 0, rank: 400 });
    expect(arenaView(held.state, { now: NOW, content: ctx.content }).defenses).toHaveLength(2);
  });

  it('gọi lặp (cùng người, cùng lúc) không ghi hai lần; lịch sử giữ historyMax', () => {
    const s = ranked(321);
    const once = mustOk(s, defended({ rank: 330 }), sys()).state;
    const twice = mustOk(once, defended({ rank: 340 }), sys());
    expect(twice.result.meta).toMatchObject({ dup: true });
    expect(twice.state.arena.rank).toBe(330);
    let x = s;
    for (let i = 0; i < d.historyMax + 3; i++) x = mustOk(x, defended({ attackerId: `a${i}`, at: NOW + i }), sys()).state;
    expect(x.arena.defenses).toHaveLength(d.historyMax);
  });
});
