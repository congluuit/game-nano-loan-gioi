// Ba khuôn sự kiện: lượt chơi, từng lệnh, sang ngày, sang lượt, save hỏng, tổng thưởng một lễ.
import { describe, expect, it } from 'vitest';
import { economy, eventById, eventGamesData, eventsData, gameDayKey } from '@nxt/data';
import type { EventDef, Reward } from '@nxt/data';
import {
  apply, applyLiveEvents, checkImport, eventsView, horseView, LOTO_LINES, lotoSheet, lotoView, makeCtx, migrate, pieceAskId, piecesView, serverResolved, validateLiveDefs
} from '../../src';
import type { Command, Ctx, EventGameState, PiecesExt, PlayerState } from '../../src';
import { mustFail, mustOk, setup, withItems } from '../helpers';
import { FREE_POINTS, value } from '../../../data/test/events-free';

const DAY = 86_400_000;
const START = Object.fromEntries(['tet_2027_loto', 'thieu_nhi_2027_ca_ngua', 'dien_anh_30_4_2027_ghep_tranh', 'ong_tao_2027_ghep_tranh', 'trung_thu_2027_loto', 'mua_he_2027_ca_ngua', 'dien_anh_2_9_2027_ghep_tranh']
  .map(id => [id, Date.parse(eventById(id)!.start!) + 3_600_000]));
const LOTO = 'tet_2027_loto', HORSE = 'thieu_nhi_2027_ca_ngua', PIC = 'dien_anh_30_4_2027_ghep_tranh';

const ctxAt = (now: number, seed = 7, pieces?: PiecesExt): Ctx => ({ ...makeCtx(now, seed, true), ...(pieces ? { ext: { pieces } } : {}) });
const at = (id: string, turns = 0, cleared = 60): PlayerState => {
  const { state } = setup({ now: START[id]! });
  const s = { ...state, campaign: { ...state.campaign, cleared } };
  return turns > 0 ? mustOk(s, { kind: 'dev_event_game', event: id, turns }, ctxAt(START[id]!)).state : s;
};
const gameOf = (s: PlayerState, id: string): EventGameState => s.events[id]!.game!;
const patch = (s: PlayerState, id: string, g: Partial<EventGameState>): PlayerState => ({ ...s, events: { ...s.events, [id]: { ...s.events[id]!, game: { ...gameOf(s, id), ...g } } } });
const qty = (r: Reward, item: string) => r.filter(x => x.item === item).reduce((n, x) => n + x.qty, 0);
const view = <T>(f: (s: PlayerState, e: string, o: { now: number; content: Ctx['content'] }) => T | null, s: PlayerState, id: string, now = START[id]!) => f(s, id, { now, content: ctxAt(now).content })!;

describe('lượt chơi', () => {
  it('có sẵn lượt đầu, mua bằng xu lễ tới hạn ngày, sang ngày mua lại được', () => {
    let s = at(LOTO);
    expect(view(lotoView, s, LOTO).turns).toMatchObject({ left: 3, earned: 0, daily: 6 });
    expect(mustFail(s, { kind: 'event_turn_buy', event: LOTO }, ctxAt(START[LOTO]!))).toContain('Không đủ');
    s = withItems(s, { xu_tet: 1000 });
    for (let i = 0; i < 4; i++) s = mustOk(s, { kind: 'event_turn_buy', event: LOTO }, ctxAt(START[LOTO]!)).state;
    expect(s.items['xu_tet']).toBe(920);
    expect(view(lotoView, s, LOTO).turns.left).toBe(7);
    expect(mustFail(s, { kind: 'event_turn_buy', event: LOTO }, ctxAt(START[LOTO]!))).toContain('Hôm nay');
    expect(view(lotoView, mustOk(s, { kind: 'event_turn_buy', event: LOTO }, ctxAt(START[LOTO]! + DAY)).state, LOTO, START[LOTO]! + DAY).turns.left).toBe(8);
  });

  it('nhận nhiệm vụ ngày cộng lượt, tối đa theo ngày, sang ngày đếm lại', () => {
    const quests = (s: PlayerState, now: number): PlayerState => {
      const ctx = ctxAt(now);
      let out = s;
      for (const q of ctx.content.quests.daily) {
        const r = apply(out, { kind: 'dev_quest', id: q.id, value: q.target }, ctx);
        const c = r.ok ? apply(r.state, { kind: 'claim_quest', id: q.id }, ctx) : r;
        if (c.ok) out = c.state;
      }
      return out;
    };
    const s = quests(at(LOTO), START[LOTO]!);
    const t = view(lotoView, s, LOTO).turns;
    expect(t.earned).toBeGreaterThan(0);
    expect(t.earned).toBeLessThanOrEqual(6);
    expect(t.left).toBe(3 + t.earned);
    const full = patch(s, LOTO, { earned: 6 });
    expect(view(lotoView, full, LOTO, START[LOTO]! + DAY).turns.earned).toBe(0);
  });

  it('chưa mở tính năng, hết hạn, sai khuôn đều bị chặn; quá hạn nhận thì dọn sạch', () => {
    const now = START[LOTO]!;
    expect(mustFail(at(LOTO, 0, 1), { kind: 'loto_call', event: LOTO }, ctxAt(now))).toContain('chưa mở');
    expect(mustFail(at(LOTO), { kind: 'horse_roll', event: LOTO }, ctxAt(now))).toContain('không có trò chơi');
    expect(mustFail(at(LOTO), { kind: 'loto_call', event: LOTO }, ctxAt(now + 40 * DAY))).toContain('kết thúc');
    const s = mustOk(at(LOTO), { kind: 'loto_call', event: LOTO }, ctxAt(now)).state;
    expect(s.events[LOTO]).toBeDefined();
    const later = mustOk(withItems(s, { vang: 1e6 }), { kind: 'dev_grant', reward: [{ item: 'vang', qty: 1 }] }, ctxAt(now + 60 * DAY)).state;
    expect(later.events[LOTO]).toBeUndefined();
  });

  it('còn lượt thì thẻ sự kiện báo quà chờ', () => {
    const now = START[LOTO]!;
    const run = (s: PlayerState) => eventsView(s, { now, content: ctxAt(now).content }).runs.find(r => r.def.id === LOTO)!;
    const s = at(LOTO, 1);
    expect(run(s).claimable).toBe(1);
    expect(run(patch(s, LOTO, { used: 4 })).claimable).toBe(0);
  });

  it('lệnh ngẫu nhiên và lệnh cần dữ liệu người khác do máy chủ quyết', () => {
    for (const kind of ['loto_call', 'horse_roll', 'piece_open', 'piece_ask', 'piece_give', 'piece_take']) expect(serverResolved(kind as Command['kind']), kind).toBe(true);
    expect(serverResolved('piece_swap')).toBe(false);
  });
});

describe('Lô Tô', () => {
  it('tờ 5x5: mỗi cột 5 số khác nhau trong khoảng của cột, cùng người cùng tờ thì y nguyên, người khác thì khác', () => {
    const a = lotoSheet(1, 'x', 0);
    expect(new Set(a).size).toBe(25);
    a.forEach((n, i) => { expect(Math.floor((n - 1) / 8)).toBe(i % 5); });
    expect(lotoSheet(1, 'x', 0)).toEqual(a);
    expect(lotoSheet(2, 'x', 0)).not.toEqual(a);
    expect(lotoSheet(1, 'x', 1)).not.toEqual(a);
    expect(LOTO_LINES).toHaveLength(12);
  });

  it('không kêu trùng số trong một tờ; ra hàng trả thưởng nhỏ; kín tờ trả thưởng lớn rồi sang tờ mới; hết tờ thì dừng', () => {
    const def = eventById(LOTO)!;
    for (let seed = 1; seed <= 20; seed++) {
      const ctx = ctxAt(START[LOTO]!, seed);
      let s = at(LOTO, 200);
      let gold = 0, calls = 0;
      const seen = new Set<number>();
      let sheets = 0;
      while (sheets < def.game!.big.length) {
        const r = mustOk(s, { kind: 'loto_call', event: LOTO }, ctx);
        const n = r.result.meta!['number'] as number;
        expect(seen.has(n)).toBe(false);
        seen.add(n);
        gold += qty(r.result.reward, 'vang');
        calls++;
        if (r.result.meta!['full']) { sheets++; seen.clear(); expect(lotoView(r.state, LOTO, ctx)!.sheet).toBe(sheets); }
        s = r.state;
      }
      expect(gold).toBe(12 * 2000 * def.game!.big.length);
      expect(calls).toBeLessThanOrEqual(40 * def.game!.big.length);
      expect(mustFail(s, { kind: 'loto_call', event: LOTO }, ctx)).toContain('Kín');
      expect(mustFail(withItems(s, { xu_tet: 99 }), { kind: 'event_turn_buy', event: LOTO }, ctx)).toContain('hết phần');
    }
  });

  it('sau 12 lượt không ra hàng, lượt kế trúng số của hàng thiếu ít nhất', () => {
    const base = at(LOTO, 50);
    const { events, profile } = base;
    const sheet = lotoSheet(profile.createdAt, events[LOTO]!.run, 0);
    // Hàng ngang đầu thiếu đúng một số.
    const s = patch(base, LOTO, { loto: { sheet: 0, called: sheet.slice(0, 4), dry: 12 } });
    expect(view(lotoView, s, LOTO).sure).toBe(true);
    for (let seed = 0; seed < 10; seed++) {
      const r = mustOk(s, { kind: 'loto_call', event: LOTO }, ctxAt(START[LOTO]!, seed));
      expect(r.result.meta).toMatchObject({ number: sheet[4], lines: 1, sure: true, hit: true });
      expect(gameOf(r.state, LOTO).loto!.dry).toBe(0);
    }
    expect(view(lotoView, patch(s, LOTO, { loto: { sheet: 0, called: [], dry: 11 } }), LOTO)).toMatchObject({ sure: false, toSure: 1 });
  });

  it('hết lượt thì chặn', () => {
    let s = at(LOTO);
    for (let i = 0; i < 3; i++) s = mustOk(s, { kind: 'loto_call', event: LOTO }, ctxAt(START[LOTO]!, i)).state;
    expect(mustFail(s, { kind: 'loto_call', event: LOTO }, ctxAt(START[LOTO]!))).toContain('Hết lượt');
  });
});

describe('Cá Ngựa', () => {
  const { cells, back, fwd } = eventGamesData.horse;
  const land = (cell: string) => cells.findIndex(c => c === cell);
  /** Đổ tới khi ngựa đứng đúng ô target nhờ một nước. */
  const rollTo = (target: number, laps = 0) => {
    const s = patch(at(HORSE, 5), HORSE, { horse: { pos: target - 1, laps } });
    for (let seed = 0; seed < 200; seed++) {
      const r = mustOk(s, { kind: 'horse_roll', event: HORSE }, ctxAt(START[HORSE]!, seed));
      if (r.result.meta!['dice'] === 1) return { s, r };
    }
    throw new Error('không ra mặt 1');
  };

  it('xúc xắc 1 tới 6, điểm là quãng đường xa nhất, hết xúc xắc thì chặn', () => {
    let s = at(HORSE);
    for (let i = 0; i < 40 && horseView(s, HORSE, ctxAt(START[HORSE]!))!.turns.left > 0; i++) {
      const before = s.events[HORSE]?.points ?? 0;
      const r = mustOk(s, { kind: 'horse_roll', event: HORSE }, ctxAt(START[HORSE]!, i));
      const d = r.result.meta!['dice'] as number;
      expect(d).toBeGreaterThanOrEqual(1);
      expect(d).toBeLessThanOrEqual(6);
      const h = gameOf(r.state, HORSE).horse!;
      expect(r.state.events[HORSE]!.points).toBe(Math.max(before, h.laps * 40 + h.pos));
      s = r.state;
    }
    expect(mustFail(s, { kind: 'horse_roll', event: HORSE }, ctxAt(START[HORSE]!))).toContain('Hết xúc xắc');
  });

  it('ô quà, ô rương, ô lùi, ô tiến, ô đổ lại', () => {
    const def = eventById(HORSE)!;
    expect(rollTo(land('gift')).r.result.reward).toEqual(def.game!.small);
    expect(rollTo(land('chest')).r.result.reward).toEqual(def.game!.chest);
    const b = rollTo(land('back')).r;
    expect(gameOf(b.state, HORSE).horse!.pos).toBe(land('back') - back);
    expect(b.state.events[HORSE]!.points).toBe(land('back') - back);
    expect(gameOf(rollTo(land('fwd')).r.state, HORSE).horse!.pos).toBe(land('fwd') + fwd);
    const a = rollTo(land('again'));
    expect(view(horseView, a.r.state, HORSE).turns.left).toBe(view(horseView, a.s, HORSE).turns.left);
  });

  it('về đích trả thưởng vòng; quá số vòng có thưởng thì chạy tiếp mà không trả gì', () => {
    const def = eventById(HORSE)!;
    const s = mustOk(at(HORSE), { kind: 'dev_event_game', event: HORSE, turns: 5, near: true }, ctxAt(START[HORSE]!)).state;
    const r = mustOk(s, { kind: 'horse_roll', event: HORSE }, ctxAt(START[HORSE]!));
    expect(r.result.meta!['lap']).toBe(1);
    for (const x of def.game!.big[0]!) expect(qty(r.result.reward, x.item)).toBeGreaterThanOrEqual(x.qty);
    expect(rollTo(land('gift'), def.game!.big.length).r.result.reward).toEqual([]);
    const far = patch(s, HORSE, { horse: { pos: 39, laps: 9 } });
    const last = mustOk(far, { kind: 'horse_roll', event: HORSE }, ctxAt(START[HORSE]!));
    expect(last.result.reward).toEqual([]);
    expect(last.state.events[HORSE]!.points).toBeGreaterThanOrEqual(400);
  });
});

describe('Ghép Tranh', () => {
  const set = eventGamesData.sets['thang_tu']!;
  const withHave = (have: number[], more: Partial<NonNullable<EventGameState['pieces']>> = {}) => patch(at(PIC, 5), PIC, { pieces: { have, done: [], gaveIds: [], tookIds: [], ...more } });
  const zeros = (over: Record<number, number> = {}) => Array.from({ length: 36 }, (_, i) => over[i] ?? 0);

  it('mở túi ra mảnh, mở nhiều một lượt, thiếu túi thì chặn', () => {
    const r = mustOk(at(PIC), { kind: 'piece_open', event: PIC, count: 3 }, ctxAt(START[PIC]!));
    expect(gameOf(r.state, PIC).pieces!.have.reduce((a, b) => a + b, 0)).toBe(3);
    expect(String(r.result.meta!['got']).split(',')).toHaveLength(3);
    expect(mustFail(r.state, { kind: 'piece_open', event: PIC }, ctxAt(START[PIC]!))).toContain('Hết túi');
    expect(mustFail(r.state, { kind: 'piece_open', event: PIC, count: 0 }, ctxAt(START[PIC]!))).toContain('Số túi');
  });

  it('đổi 3 mảnh thừa lấy mảnh thiếu, không đụng mảnh cuối; đủ 9 mảnh nhận thưởng kèm tranh treo tường', () => {
    const s = withHave(zeros({ 0: 2, 1: 2, 2: 2, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1 }));
    expect(mustFail(s, { kind: 'piece_swap', event: PIC, want: 0 }, ctxAt(START[PIC]!))).toContain('có rồi');
    const r = mustOk(s, { kind: 'piece_swap', event: PIC, want: 8 }, ctxAt(START[PIC]!));
    expect(gameOf(r.state, PIC).pieces!.have.slice(0, 9)).toEqual(Array(9).fill(1));
    expect(r.state.items[set.pictures[0]!]).toBe(1);
    expect(qty(r.result.reward, 'phu_thuong')).toBe(1);
    expect(mustFail(r.state, { kind: 'piece_swap', event: PIC, want: 9 }, ctxAt(START[PIC]!))).toContain('mảnh thừa');
    // Bức đã xong không trả lại lần hai.
    const again = mustOk(r.state, { kind: 'piece_open', event: PIC }, ctxAt(START[PIC]!));
    expect(qty(again.result.reward, set.pictures[0]!)).toBe(0);
  });

  it('đủ bốn bức nhận khung và thưởng cả bộ một lần; năm sau có sẵn thì nhận quà thay', () => {
    const near = zeros(Object.fromEntries(Array.from({ length: 36 }, (_, i) => [i, i === 35 ? 0 : i < 3 ? 2 : 1])));
    const r = mustOk(withHave(near), { kind: 'piece_swap', event: PIC, want: 35 }, ctxAt(START[PIC]!));
    for (const id of [...set.pictures, set.frame]) expect(r.state.items[id], id).toBe(1);
    expect(qty(r.result.reward, 'kimcuong')).toBe(150);
    expect(view(piecesView, r.state, PIC).full).toBe(true);
    expect(mustFail(r.state, { kind: 'piece_open', event: PIC }, ctxAt(START[PIC]!))).toContain('Đủ bốn bức');
    const owned = withItems(withHave(near), Object.fromEntries([...set.pictures, set.frame].map(id => [id, 1])));
    const o = mustOk(owned, { kind: 'piece_swap', event: PIC, want: 35 }, ctxAt(START[PIC]!));
    expect(qty(o.result.reward, 'kimcuong')).toBe(150 + 4 * 20 + 30);
    expect(o.state.items[set.frame]).toBe(1);
  });

  it('xin một mảnh mỗi ngày, chỉ mảnh thiếu, cần mạng', () => {
    const s = withHave(zeros({ 0: 1 }));
    expect(mustFail(s, { kind: 'piece_ask', event: PIC, piece: 5 }, ctxAt(START[PIC]!))).toContain('kết nối');
    const on = (now = START[PIC]!) => ctxAt(now, 7, { ask: true });
    expect(mustFail(s, { kind: 'piece_ask', event: PIC, piece: 0 }, on())).toContain('có rồi');
    expect(mustFail(s, { kind: 'piece_ask', event: PIC, piece: 36 }, on())).toContain('Không có mảnh');
    const r = mustOk(s, { kind: 'piece_ask', event: PIC, piece: 5 }, on()).state;
    expect(view(piecesView, r, PIC)).toMatchObject({ asked: 5, askGot: false });
    const got = mustOk(r, { kind: 'piece_take', event: PIC }, ctxAt(START[PIC]!, 7, { take: [{ id: pieceAskId('a', gameDayKey(START[PIC]!, economy.daily)), run: r.events[PIC]!.run, piece: 5 }] })).state;
    expect(view(piecesView, got, PIC)).toMatchObject({ asked: 5, askGot: true });
    expect(mustFail(r, { kind: 'piece_ask', event: PIC, piece: 6 }, on())).toContain('Hôm nay');
    mustOk(r, { kind: 'piece_ask', event: PIC, piece: 6 }, on(START[PIC]! + DAY));
  });

  it('tặng mảnh thừa: trừ mảnh, nhận quà cảm ơn, hai lần mỗi ngày, một lời xin một lần', () => {
    const s = withHave(zeros({ 4: 4, 5: 1 }));
    const run = s.events[PIC]!.run;
    const give = (st: PlayerState, id: string, piece = 4) => [st, { kind: 'piece_give', event: PIC, to: 'b', day: 'd' }, ctxAt(START[PIC]!, 7, { give: { id, run, piece } })] as const;
    expect(mustFail(s, { kind: 'piece_give', event: PIC, to: 'b', day: 'd' }, ctxAt(START[PIC]!))).toContain('kết nối');
    expect(mustFail(...give(s, 'x', 5))).toContain('mảnh thừa');
    const a = mustOk(...give(s, 'x'));
    expect(a.result.reward).toEqual(eventGamesData.pieces.giveThanks);
    expect(gameOf(a.state, PIC).pieces!.have[4]).toBe(3);
    expect(mustFail(...give(a.state, 'x'))).toContain('Đã tặng');
    const b = mustOk(...give(a.state, 'y')).state;
    expect(mustFail(...give(b, 'z'))).toContain('Hôm nay');
    expect(mustFail(s, { kind: 'piece_give', event: PIC, to: 'b', day: 'd' }, ctxAt(START[PIC]!, 7, { give: { id: 'x', run: 'khác', piece: 4 } }))).toContain('đợt trước');
    expect(mustFail(s, { kind: 'piece_give', event: PIC, to: 'b', day: 'd' }, ctxAt(START[PIC]!, 7, { give: { error: 'Có người tặng rồi' } }))).toBe('Có người tặng rồi');
  });

  it('nhận mảnh được tặng: gửi lại cùng lời xin không cộng hai lần, làm đủ bức thì trả thưởng', () => {
    const s = withHave(zeros(Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map(i => [i, 1]))));
    const run = s.events[PIC]!.run;
    const ctx = ctxAt(START[PIC]!, 7, { take: [{ id: 'a:1', run, piece: 8 }] });
    const r = mustOk(s, { kind: 'piece_take', event: PIC }, ctx);
    expect(r.state.items[set.pictures[0]!]).toBe(1);
    const again = mustOk(r.state, { kind: 'piece_take', event: PIC }, ctx);
    expect(gameOf(again.state, PIC).pieces!.have[8]).toBe(1);
    expect(again.result.reward).toEqual([]);
    expect(mustFail(s, { kind: 'piece_take', event: PIC }, ctxAt(START[PIC]!, 7, { take: [] }))).toContain('Chưa có ai');
  });
});

describe('save', () => {
  it('nhánh game hỏng được dọn khi nạp, save lành giữ nguyên', () => {
    const good = mustOk(at(PIC, 5), { kind: 'piece_open', event: PIC, count: 4 }, ctxAt(START[PIC]!)).state;
    expect(gameOf(migrate(JSON.parse(JSON.stringify(good)), START[PIC]!), PIC)).toEqual(gameOf(good, PIC));
    for (const game of ['x', 5, [], { extra: -3, used: 'a', loto: { sheet: 1e9, called: [1, 1, 99, 'x'], dry: -1 }, horse: { pos: 400, laps: null }, pieces: { have: 'x' } }, { pieces: { have: [1, -2, 'x', NaN], done: [0, 9], ask: { day: 1 }, gaveIds: [1, 'a'] } }]) {
      const s = migrate({ ...JSON.parse(JSON.stringify(good)), events: { [PIC]: { ...good.events[PIC], game } } }, START[PIC]!);
      const g = s.events[PIC]?.game;
      if (typeof game !== 'object' || Array.isArray(game)) { expect(g).toBeUndefined(); continue; }
      expect(g!.extra).toBe(0);
      if (g!.loto) expect(g!.loto).toEqual({ sheet: 20, called: [1], dry: 0 });
      if (g!.horse) expect(g!.horse).toEqual({ pos: 39, laps: 0 });
      if (g!.pieces) expect(g!.pieces).toMatchObject({ done: [0], gaveIds: ['a'], tookIds: [] });
      expect(view(piecesView, s, PIC).pictures).toHaveLength(4);
    }
  });

  it('chuyển save máy lên mạng thì bỏ tiến độ trò chơi', () => {
    const s = mustOk(at(LOTO), { kind: 'loto_call', event: LOTO }, ctxAt(START[LOTO]!)).state;
    const r = checkImport(JSON.parse(JSON.stringify(s)), ctxAt(START[LOTO]!).content, START[LOTO]!);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.events[LOTO]).toBeDefined();
    expect(r.state.events[LOTO]!.game).toBeUndefined();
  });
});

describe('tổng thưởng một lễ', () => {
  // Cùng cách tính với packages/data/test/holidays-balance.test.ts.
  const ref = (() => {
    const v = eventsData.weekly.rotation.map(id => eventById(id)!).filter(e => e.points || e.login).map(e =>
      (e.points?.milestones ?? []).filter(m => m.at <= FREE_POINTS[e.id]! && !m.pick).reduce((s, m) => s + value(m.reward), 0) + (e.login ?? []).reduce((s, r) => s + value(r), 0));
    return v.reduce((a, b) => a + b, 0) / v.length;
  })();
  const days = (d: EventDef) => Math.round((Date.parse(d.end!) - Date.parse(d.start!)) / DAY);
  const worth = (r: Reward) => value(r.filter(x => ctxAt(0).content.items[x.item]!.type !== 'cosmetic'));

  /** Chơi hết mọi lượt kiếm và mua được trong lễ, trả tổng kim cương quy đổi. */
  function play(id: string, seed: number): { gems: number; done: boolean } {
    const def = eventById(id)!;
    const now = START[id]!;
    const g = def.game!;
    let s = at(id, days(def) * (g.turns.daily + (g.buy?.daily ?? 0)));
    const ctx = ctxAt(now, seed);
    let gems = 0;
    const cmd: Command = def.kind === 'loto' ? { kind: 'loto_call', event: id } : def.kind === 'ca_ngua' ? { kind: 'horse_roll', event: id } : { kind: 'piece_open', event: id };
    for (;;) {
      const r = apply(s, cmd, ctx);
      if (!r.ok) return { gems, done: def.kind === 'ca_ngua' ? (gameOf(s, id).horse!.laps >= g.big.length) : !r.error.startsWith('Hết') };
      gems += worth(r.result.reward);
      s = r.state;
      if (def.kind !== 'ghep_tranh') continue;
      for (let v = piecesView(s, id, ctx)!; !v.full && v.spare >= v.swap; v = piecesView(s, id, ctx)!) {
        const x = mustOk(s, { kind: 'piece_swap', event: id, want: v.pictures.flatMap(p => p.have).indexOf(0) }, ctx);
        gems += worth(x.result.reward);
        s = x.state;
      }
    }
  }

  for (const id of Object.keys(START)) {
    it(`${id}: chơi hết lượt không quá 1,1 lần một sự kiện tuần`, () => {
      const runs = Array.from({ length: 60 }, (_, i) => play(id, i + 1));
      const avg = runs.reduce((n, r) => n + r.gems, 0) / runs.length;
      const max = Math.max(...runs.map(r => r.gems));
      expect(avg / ref).toBeLessThanOrEqual(1.05);
      expect(max / ref).toBeLessThanOrEqual(1.15);
      expect(avg / ref).toBeGreaterThan(0.4);
      // Phần thưởng cuối phải với tới được, không phải mồi.
      expect(runs.filter(r => r.done).length).toBeGreaterThanOrEqual(eventById(id)!.kind === 'ca_ngua' ? 42 : 60);
    }, 60_000);
  }
});

describe('sự kiện admin tạo và bản lễ', () => {
  const c = makeCtx(START[LOTO]!, 1, true).content;
  const clone = (id: string): EventDef => {
    const { gameOf: _g, holiday: _h, ...d } = eventById(id)!;
    return { ...d, id: `thu_${d.kind}`, text: { name: `Thử ${d.kind}`, desc: 'Bản thử' } } as EventDef;
  };
  it.each([LOTO, HORSE, PIC])('%s: chép thành sự kiện thường đều nhận được', id => {
    expect(validateLiveDefs([clone(id)], c)).toEqual([]);
    expect(validateLiveDefs([{ ...clone(id), gameOf: 'tet_2027' } as EventDef], c).length).toBeGreaterThan(0);
    expect(validateLiveDefs([{ ...clone(id), game: undefined } as EventDef], c).length).toBeGreaterThan(0);
  });
  it('tắt lễ thì trò chơi đi kèm tắt theo', () => {
    const live = applyLiveEvents(c, { week: '', events: [], at: 1, holidaysOff: ['tet_2027', LOTO] } as never);
    expect(live.events.events.some(e => e.id === LOTO)).toBe(false);
    const only = applyLiveEvents(c, { week: '', events: [], at: 1, holidaysOff: ['tet_2027'] } as never);
    expect(only.events.events.some(e => e.id === LOTO)).toBe(false);
  });
});
