// Đấu trường bậc thang bản offline: không có ctx.ext.arena.seats thì hạng ở state, ghế trên mình là bot
// seatBot. arenaView (dải, bộ đối thủ, bảng top và quanh mình, thưởng ngày), arena_fight (vào bảng ở hạng size + 1, chốt mục tiêu),
// arena_submit (đổi chỗ, thua giữ hạng, nhảy cóc, kỷ lục một lần), arena_refresh miễn phí, thưởng ngày lười (daily_reset, bù tối đa
// dailyBacklog), chốt mùa theo dải không reset hạng, dev_set_arena, start_battle dựng trận bằng run.target, nguồn "Đi lấy".
// Số liệu đọc từ ctx.content.arena và hàm của @nxt/data, không chép số của arena.json.
import { describe, expect, it } from 'vitest';
import {
  arenaFightReward, arenaSeason, mergeReward, seatBand, seatBestReward, seatDailyReward, seatDayKey, seatSeasonReward, unlockData
} from '@nxt/data';
import { arenaView, battleInputFor, dayKey, itemSources, lineupOf, makeCtx, offlineSeatFoes } from '../src';
import type { PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, setup, withItems } from './helpers';

const { state: fresh, ctx } = setup();
const d = ctx.content.arena;
const S = d.seats;
const TICKET = d.ticket;
const OPEN = unlockData.features.find(f => f.id === d.feature)!.stage;
const SEASON = arenaSeason(dayKey(NOW, ctx.content.economy.daily), d);
const DAY_MS = 86400000;
const WEEKS = 7 * d.seasonWeeks * DAY_MS;
const dev = makeCtx(NOW, 42, true);
const later = (ms: number, isDev = false) => makeCtx(NOW + ms, 42, isDev);
const view = (s: PlayerState, now = NOW) => arenaView(s, { now, content: ctx.content });
const arenaMails = (s: PlayerState) => s.mail.inbox.filter(m => m.source === 'arena');

const at = (cleared: number, s: PlayerState = fresh): PlayerState => ({ ...s, campaign: { ...s.campaign, cleared } });
/** Đã mở Đấu trường, đủ vé. */
const open = (): PlayerState => withItems(at(OPEN), { [TICKET]: 10 });
/** Đã vào ở hạng rank (dev_set_arena), đủ vé. */
const ranked = (rank: number, s: PlayerState = open()) => mustOk(s, { kind: 'dev_set_arena', rank }, dev).state;
/** Khiêu chiến ô slot rồi nộp. */
function fight(s: PlayerState, slot: number, win: boolean, c = ctx) {
  const f = mustOk(s, { kind: 'arena_fight', slot }, c);
  return { fight: f, ...mustOk(f.state, { kind: 'arena_submit', win }, c) };
}

describe('arenaView', () => {
  it('khóa thì không đánh được', () => {
    const v = view(at(0));
    expect(v.unlocked).toBe(false);
    expect(v.canFight).toBe(false);
  });

  it('chưa vào: hạng 0, dải cuối, còn 1 hạng tới dải kế, đối thủ là bot cuối bảng, bảng top 10 và dòng mình ở size + 1', () => {
    const s = open();
    const v = view(s);
    expect(v.unlocked).toBe(true);
    expect(v.seatRank).toBe(0);
    expect(v.bestRank).toBe(0);
    expect(v.band).toEqual(S.bands[S.bands.length - 1]);
    expect(v.nextBand).toEqual(S.bands[S.bands.length - 2]);
    expect(v.toNextBand).toBe(S.size + 1 - v.nextBand!.maxRank);
    expect(v.foes).toHaveLength(S.picks);
    for (const [i, f] of v.foes.entries()) {
      expect(f).toMatchObject({ slot: i, kind: 'bot' });
      expect(f.rank).toBeLessThanOrEqual(S.size);
      expect(f.rank).toBeGreaterThan(S.size - S.outsideSpan);
      expect(f.team.length).toBeGreaterThan(0);
    }
    // ô 0 gần nhất: số hạng giảm dần theo ô
    expect([...v.foes].map(f => f.rank)).toEqual([...v.foes].map(f => f.rank).sort((a, b) => b - a));
    expect(v.opponents.map(o => o.points)).toEqual(v.foes.map(f => f.rank));
    expect(v.top.slice(0, 10).map(r => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(v.top.slice(0, 10).every(r => r.kind === 'bot')).toBe(true);
    const me = v.top.filter(r => r.me);
    expect(me).toHaveLength(1);
    expect(me[0]).toMatchObject({ rank: S.size + 1, kind: 'player', name: s.profile.name });
    expect(v.top.slice(10).map(r => r.rank)).toEqual([S.size - 3, S.size - 2, S.size - 1, S.size, S.size + 1]);
    expect(v.dailyReward).toEqual([]);
    expect(v.nextDailyAt).toBeGreaterThan(NOW);
    expect(v.nextDailyAt - NOW).toBeLessThanOrEqual(DAY_MS);
    expect(v.canFight).toBe(true);
  });

  it('trong bảng: bảng có 5 dòng quanh mình, dòng mình đúng hạng; thưởng ngày theo hạng; hạng 1 không còn đối thủ', () => {
    const s = ranked(500);
    const v = view(s);
    expect(v.seatRank).toBe(500);
    expect(v.band).toEqual(seatBand(500, d));
    expect(v.top.slice(10).map(r => r.rank)).toEqual([498, 499, 500, 501, 502]);
    expect(v.top.find(r => r.me)!.rank).toBe(500);
    expect(v.dailyReward).toEqual(seatDailyReward(500, d));
    for (const f of v.foes) expect(f.rank).toBeLessThan(500);
    const top = view(ranked(3));
    expect(top.top.map(r => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(top.top[2]).toMatchObject({ me: true, rank: 3 });
    const first = view(ranked(1));
    expect(first.foes).toEqual([]);
    expect(first.canFight).toBe(false);
    expect(first.nextBand).toBeNull();
    expect(first.toNextBand).toBe(0);
  });
});

describe('arena_fight', () => {
  it('khóa khi tính năng chưa mở; ô ngoài khoảng thì từ chối; đội rỗng thì từ chối', () => {
    expect(mustFail(at(0), { kind: 'arena_fight', slot: 0 }, ctx)).toMatch(/Mở ở ải/);
    expect(mustFail(open(), { kind: 'arena_fight', slot: S.picks }, ctx)).toMatch(/Ô đối thủ/);
    expect(mustFail(open(), { kind: 'arena_fight', slot: 1.5 }, ctx)).toMatch(/Ô đối thủ/);
    const empty = { ...open(), lineups: { ...open().lineups, campaign: [] } };
    expect(mustFail(empty, { kind: 'arena_fight', slot: 0 }, ctx)).toMatch(/Đội tấn công trống/);
  });

  it('lần đầu vào bảng ở hạng size + 1, mùa hiện tại, seatDay khóa hiện tại; trừ vé, chốt mục tiêu đúng ô; hết vé thì từ chối', () => {
    const s0 = at(OPEN);
    const foes = view(s0).foes;
    const r = mustOk(s0, { kind: 'arena_fight', slot: 1 }, ctx);
    const daily = ctx.content.items[TICKET]!.daily!;
    expect(r.state.items[TICKET]).toBe(daily - 1);
    expect(r.result.cost).toEqual([{ item: TICKET, qty: 1 }]);
    expect(r.state.arena).toMatchObject({ rank: S.size + 1, season: SEASON, seatDay: seatDayKey(NOW, d) });
    expect(r.state.arena.bestRank ?? 0).toBe(0);
    expect(r.state.arena.run).toMatchObject({ slot: 1, season: SEASON, at: NOW, target: foes[1] });
    expect(r.result.meta).toMatchObject({ slot: 1, seed: r.state.arena.run!.seed, rank: S.size + 1, targetRank: foes[1]!.rank });
    expectNoNegative(r.state);
    let s = r.state;
    for (let i = 1; i < daily; i++) s = mustOk(s, { kind: 'arena_fight', slot: 0 }, ctx).state;
    expect(s.items[TICKET] ?? 0).toBe(0);
    expect(mustFail(s, { kind: 'arena_fight', slot: 0 }, ctx)).toMatch(/Không đủ vé/i);
  });

  it('hạng 1 không có ai để khiêu chiến', () => {
    expect(mustFail(ranked(1), { kind: 'arena_fight', slot: 0 }, ctx)).toMatch(/hạng 1/);
  });

  it('start_battle arena chốt mục tiêu; battleInputFor dựng phe phải bằng đội của mục tiêu', () => {
    const s = ranked(300);
    const r = mustOk(s, { kind: 'start_battle', spec: { mode: 'arena', slot: 2 } }, ctx);
    const target = r.state.arena.run!.target!;
    expect(target).toEqual(view(s).foes[2]);
    const input = battleInputFor(r.state, r.state.battle.session!, ctx.content);
    expect(input.right.units).toEqual(target.team);
    expect(input.right.combo).toBeUndefined();
  });
});

describe('arena_submit', () => {
  it('thắng thì đổi chỗ lên hạng mục tiêu, ghi kỷ lục và thưởng kỷ lục; lịch sử có targetRank, rank; bộ mới ở trên hạng mới', () => {
    const s0 = ranked(600);
    const target = view(s0).foes[0]!;
    const r = fight(s0, 0, true);
    expect(r.state.arena.rank).toBe(target.rank);
    expect(r.state.arena.bestRank).toBe(target.rank);
    const want = mergeReward([...arenaFightReward(true, s0.campaign.cleared, d), ...seatBestReward(0, target.rank, d)]).filter(x => x.qty > 0);
    expect(r.result.reward).toEqual(want);
    expect(r.result.meta).toMatchObject({ seatRank: target.rank, before: 600, targetRank: target.rank, swapped: true, best: true, jump: false, delta: 600 - target.rank });
    const h = r.state.arena.history.at(-1)!;
    expect(h).toMatchObject({ win: true, slot: 0, targetRank: target.rank, rank: target.rank, opponent: target.name, power: target.power });
    expect(r.state.arena.wins).toBe(s0.arena.wins + 1);
    expect(r.state.arena.run).toBeNull();
    for (const f of view(r.state).foes) expect(f.rank).toBeLessThan(target.rank);
    expect(r.result.events).toContainEqual({ type: 'arena_fought', n: 1, tags: { win: true, slot: 0, rankUp: seatBand(target.rank, d).id !== seatBand(600, d).id } });
    expectNoNegative(r.state);
  });

  it('thua thì giữ hạng, không có thưởng kỷ lục, thưởng thua; bộ đối thủ đổi sau trận', () => {
    const s0 = ranked(600);
    const before = view(s0).foes;
    const r = fight(s0, 1, false);
    expect(r.state.arena.rank).toBe(600);
    expect(r.state.arena.bestRank ?? 0).toBe(0);
    expect(r.result.reward).toEqual(arenaFightReward(false, s0.campaign.cleared, d).filter(x => x.qty > 0));
    expect(r.result.meta).toMatchObject({ swapped: false, best: false, delta: 0, seatRank: 600 });
    expect(r.state.arena.history.at(-1)).toMatchObject({ win: false, rank: 600, targetRank: before[1]!.rank });
    expect(r.state.arena.losses).toBe(s0.arena.losses + 1);
    expect(view(r.state).foes).not.toEqual(before);
  });

  it('thắng ô cuối (nhảy cóc) cộng seats.jump', () => {
    const s0 = ranked(600);
    const r = fight(s0, S.picks - 1, true);
    const target = r.fight.state.arena.run!.target!;
    const want = mergeReward([...arenaFightReward(true, s0.campaign.cleared, d), ...S.jump, ...seatBestReward(0, target.rank, d)]).filter(x => x.qty > 0);
    expect(r.result.reward).toEqual(want);
    expect(r.result.meta).toMatchObject({ jump: true });
  });

  it('kỷ lục trả một lần: tụt hạng rồi leo lại chỗ cũ không trả nữa, vượt kỷ lục thì trả phần chênh', () => {
    const won = fight(ranked(600), 0, true);
    const best = won.state.arena.bestRank!;
    // tụt xuống dưới kỷ lục, leo lên một chỗ vẫn dưới kỷ lục
    const down = mustOk(won.state, { kind: 'dev_set_arena', rank: best + 200 }, dev).state;
    const again = fight(down, 0, true);
    const r1 = again.fight.state.arena.run!.target!.rank;
    expect(r1).toBeGreaterThan(best);
    expect(again.state.arena.bestRank).toBe(best);
    expect(again.result.meta).toMatchObject({ best: false, bestGems: 0 });
    // từ ngay dưới kỷ lục leo qua kỷ lục: chỉ trả phần chênh
    const near = mustOk(again.state, { kind: 'dev_set_arena', rank: best + 1 }, dev).state;
    const over = fight(near, S.picks - 1, true);
    const r2 = over.state.arena.rank!;
    expect(r2).toBeLessThan(best);
    expect(over.state.arena.bestRank).toBe(r2);
    const gems = seatBestReward(best, r2, d).find(x => x.item === 'kimcuong')?.qty ?? 0;
    expect(gems).toBeGreaterThan(0);
    expect(over.result.meta).toMatchObject({ best: true, bestGems: gems });
  });

  it('không có lượt mở hay win không phải boolean thì từ chối', () => {
    expect(mustFail(open(), { kind: 'arena_submit', win: true }, ctx)).toMatch(/Không có lượt/);
    const f = mustOk(open(), { kind: 'arena_fight', slot: 0 }, ctx).state;
    expect(mustFail(f, { kind: 'arena_submit', win: 'x' as unknown as boolean }, ctx)).toMatch(/không hợp lệ/);
  });

  it('lượt mở trước đây (không có target) chỉ trao thưởng lượt, không đổi hạng', () => {
    const s0 = ranked(600);
    const f = mustOk(s0, { kind: 'arena_fight', slot: 0 }, ctx).state;
    const { target: _t, ...legacy } = f.arena.run!;
    const r = mustOk({ ...f, arena: { ...f.arena, run: legacy } }, { kind: 'arena_submit', win: true }, ctx);
    expect(r.state.arena.rank).toBe(600);
    expect(r.result.meta).toMatchObject({ stale: true });
    expect(r.result.reward).toEqual(arenaFightReward(true, s0.campaign.cleared, d).filter(x => x.qty > 0));
  });
});

describe('arena_refresh', () => {
  it('miễn phí, không giới hạn; mỗi lần đổi bộ đối thủ, tất định theo save và số lần làm mới', () => {
    let s = ranked(400);
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const r = mustOk(s, { kind: 'arena_refresh' }, ctx);
      expect(r.result.cost).toEqual([]);
      expect(r.result.meta).toMatchObject({ free: true, gem: 0 });
      expect(r.state.arena.refreshes).toBe(s.arena.refreshes + 1);
      seen.add(JSON.stringify(r.state.arena.foes!.map(f => f.rank)));
      expect(mustOk(s, { kind: 'arena_refresh' }, ctx).state.arena.foes).toEqual(r.state.arena.foes);
      s = r.state;
    }
    expect(seen.size).toBeGreaterThan(1);
    expect(view(s).foes).toEqual(s.arena.foes);
  });

  it('lần đầu làm mới thì vào bảng', () => {
    const r = mustOk(open(), { kind: 'arena_refresh' }, ctx);
    expect(r.state.arena.rank).toBe(S.size + 1);
    expect(r.state.arena.foes).toHaveLength(S.picks);
    expect(r.state.arena.foes!.every(f => f.rank <= S.size && f.rank > S.size - S.outsideSpan)).toBe(true);
    // bot đúng ghế: dựng lại cùng hạt giống thì ra đúng bộ
    const seed = r.state.arena.foes!;
    expect(offlineSeatFoes(S.size + 1, 0, NOW, ctx.content).every(f => f.kind === 'bot' && f.team.length > 0)).toBe(true);
    expect(seed.every(f => f.kind === 'bot' && f.seat === f.rank)).toBe(true);
  });
});

describe('thưởng ngày (21:00)', () => {
  /** Thời điểm sau mốc chốt kế tiếp n ngày (n = 1 là ngay sau mốc kế). */
  const afterDaily = (n: number) => view(open()).nextDailyAt - NOW + (n - 1) * DAY_MS + 60_000;

  it('daily_reset sau mốc 21:00 gửi một thư theo hạng hiện tại, dời seatDay; gọi lại không gửi nữa', () => {
    const s = ranked(120);
    const c = later(afterDaily(1));
    const r = mustOk(s, { kind: 'daily_reset' }, c);
    const mails = arenaMails(r.state).filter(m => !arenaMails(s).includes(m));
    expect(mails).toHaveLength(1);
    expect(mails[0]!.reward).toEqual(seatDailyReward(120, d));
    expect(r.state.arena.seatDay).toBe(seatDayKey(c.now, d));
    expect(r.result.meta).toMatchObject({ arenaDaily: 1 });
    const again = mustOk(r.state, { kind: 'daily_reset' }, c);
    expect(arenaMails(again.state)).toHaveLength(arenaMails(r.state).length);
  });

  it('trước mốc 21:00 không gửi; lệnh arena cũng trả thưởng ngày (meta.daily)', () => {
    const s = ranked(120);
    expect(arenaMails(mustOk(s, { kind: 'daily_reset' }, later(afterDaily(1) - 120_000)).state)).toHaveLength(arenaMails(s).length);
    const r = mustOk(s, { kind: 'arena_refresh' }, later(afterDaily(2)));
    expect(r.result.meta).toMatchObject({ daily: 2 });
    const daily = (x: PlayerState) => arenaMails(x).filter(m => JSON.stringify(m.reward) === JSON.stringify(seatDailyReward(120, d)));
    expect(daily(r.state)).toHaveLength(daily(s).length + 2);
  });

  it('lâu không vào thì bù tối đa dailyBacklog ngày', () => {
    const s = ranked(50);
    const r = mustOk(s, { kind: 'daily_reset' }, later(afterDaily(S.dailyBacklog + 5)));
    expect(arenaMails(r.state)).toHaveLength(arenaMails(s).length + S.dailyBacklog);
    expect(r.state.arena.seatDay).toBe(seatDayKey(NOW + afterDaily(S.dailyBacklog + 5), d));
  });

  it('chưa vào Đấu trường thì không nhận', () => {
    const r = mustOk(open(), { kind: 'daily_reset' }, later(afterDaily(3)));
    expect(arenaMails(r.state)).toHaveLength(0);
    expect(r.state.arena.rank ?? 0).toBe(0);
  });
});

describe('claim_arena_season', () => {
  it('chưa vào hay mùa chưa hết thì từ chối', () => {
    expect(mustFail(open(), { kind: 'claim_arena_season' }, ctx)).toMatch(/Chưa có mùa cũ/);
    expect(mustFail(ranked(300), { kind: 'claim_arena_season' }, ctx)).toMatch(/Chưa có mùa cũ/);
  });

  it('hết mùa: một thư theo dải của hạng, hạng giữ nguyên, season là mùa hiện tại; chỉ chốt một lần', () => {
    const s = ranked(42);
    const c = later(WEEKS);
    expect(view(s, c.now).stale).toBe(true);
    const r = mustOk(s, { kind: 'claim_arena_season' }, c);
    const end = seatSeasonReward(42, d);
    const season = arenaMails(r.state).filter(m => m.reward.length && JSON.stringify(m.reward) === JSON.stringify(end.reward));
    expect(season).toHaveLength(1);
    expect(r.state.arena).toMatchObject({ rank: 42, season: arenaSeason(dayKey(c.now, ctx.content.economy.daily), d) });
    expect(r.result.meta).toMatchObject({ season: SEASON, rank: end.band.id, seat: 42 });
    expect(mustFail(r.state, { kind: 'claim_arena_season' }, c)).toMatch(/Chưa có mùa cũ/);
  });

  it('arena_fight tự chốt mùa cũ rồi đánh tiếp', () => {
    const s = ranked(42);
    const c = later(WEEKS);
    const r = mustOk(s, { kind: 'arena_fight', slot: 0 }, c);
    expect(r.result.meta?.['settled']).toMatchObject({ season: SEASON, seat: 42 });
    expect(r.state.arena.run).not.toBeNull();
    expect(r.state.arena.rank).toBe(42);
  });
});

describe('dev_set_arena', () => {
  it('chỉ chạy ở bản dev; kiểm số', () => {
    expect(mustFail(open(), { kind: 'dev_set_arena', rank: 10 }, ctx)).toMatch(/bản dev/);
    expect(mustFail(open(), { kind: 'dev_set_arena', rank: 0 }, dev)).toMatch(/Hạng/);
    expect(mustFail(open(), { kind: 'dev_set_arena', rank: 2.5 }, dev)).toMatch(/Hạng/);
    expect(mustFail(open(), { kind: 'dev_set_arena', bestRank: -1 }, dev)).toMatch(/Kỷ lục/);
    expect(mustFail(open(), { kind: 'dev_set_arena', points: -1 }, dev)).toMatch(/Điểm/);
    expect(mustFail(open(), { kind: 'dev_set_arena', season: SEASON + 1 }, dev)).toMatch(/Mùa/);
  });

  it('chưa vào thì vào trước; đặt hạng (bộ đối thủ dựng lại), kỷ lục, mùa cũ để thử chốt mùa, đóng lượt', () => {
    const r = mustOk(open(), { kind: 'dev_set_arena' }, dev);
    expect(r.state.arena).toMatchObject({ rank: S.size + 1, season: SEASON, seatDay: seatDayKey(NOW, d) });
    const refreshed = mustOk(r.state, { kind: 'arena_refresh' }, dev).state;
    const moved = mustOk(refreshed, { kind: 'dev_set_arena', rank: 77, bestRank: 70 }, dev);
    expect(moved.state.arena).toMatchObject({ rank: 77, bestRank: 70 });
    expect(moved.state.arena.foes).toBeUndefined();
    for (const f of view(moved.state).foes) expect(f.rank).toBeLessThan(77);
    const fought = mustOk(moved.state, { kind: 'arena_fight', slot: 0 }, dev).state;
    const old = mustOk(fought, { kind: 'dev_set_arena', season: SEASON - 1, clearRun: true }, dev);
    expect(old.state.arena).toMatchObject({ season: SEASON - 1, run: null });
    expect(old.result.meta).toMatchObject({ season: SEASON - 1, rank: 77, bestRank: 70, run: false });
    expect(view(old.state).stale).toBe(true);
  });
});

describe('khóa đội defense', () => {
  it('place chỉ đổi đội phòng thủ', () => {
    const s0 = at(OPEN);
    const id = s0.lineups.campaign[0]!.heroId;
    const r = mustOk(s0, { kind: 'place', heroId: id, cell: 4, lineup: 'defense' }, ctx);
    expect(lineupOf(r.state, 'defense')).toEqual([{ heroId: id, cell: 4 }]);
    expect(r.state.lineups.campaign).toEqual(s0.lineups.campaign);
    expect(view(r.state).defenseKey).toBe('defense');
  });
});

describe('itemSources arena (nút Đi lấy)', () => {
  it('vé, Danh Vọng và vật phẩm trong thưởng lượt, thưởng mùa có nguồn arena; khóa theo tính năng', () => {
    const c = ctx.content;
    const items = new Set([
      TICKET, d.currency, ...d.fight.win.map(x => x.item), ...d.fight.lose.map(x => x.item),
      ...Object.values(d.season.rewards).flatMap(r => r.map(x => x.item))
    ]);
    for (const item of items) {
      const src = itemSources(item, at(OPEN), c).find(x => x.kind === 'arena');
      expect(src, item).toMatchObject({ kind: 'arena', id: 'arena', feature: d.feature, unlocked: true });
      expect(itemSources(item, at(0), c).find(x => x.kind === 'arena')?.unlocked, item).toBe(false);
    }
    expect(itemSources(TICKET, at(OPEN), c)[0]).toMatchObject({ kind: 'arena' });
    expect(itemSources('vip_exp', fresh, c).some(x => x.kind === 'arena')).toBe(false);
  });
});
