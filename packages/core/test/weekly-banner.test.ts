// Banner Tuần: gachaPull theo lịch tuần tại ctx.now, UR ra luôn là UR nổi bật,
// SSR tăng tỷ lệ chiếm featuredShare số SSR (kể cả tướng limitedOnly như Na Tra), pity UR nhóm tuan giữ qua tuần, pity SSR mang
// từ banner giới hạn cũ, Ước Nguyện, dev_set_gacha pity.ur, đè lịch qua applyLiveEvents. Số đọc từ banners.json.
import { describe, expect, it } from 'vitest';
import { addWeeks, apply, applyLiveEvents, gachaStatus, makeCtx, weekStartAt, weeklyBannerAt } from '../src';
import type { Ctx, GameContent, GachaPull, LiveEvents, PlayerState } from '../src';
import { mustFail, mustOk, setup } from './helpers';

declare const console: { log(...args: unknown[]): void };

const { state: base, ctx: base0 } = setup();
const C = base0.content;
const W = C.gacha.weekly!;
const TUAN = C.gacha.banners.find(b => b.id === W.banner)!;
// Banner Tuần mở ở ải weekly_banner (240), cao hơn Chiêu Mộ nên mốc mở là ải lớn hơn.
const SUMMON_AT = Math.max(...C.unlocks.features.filter(f => f.id === 'summon' || f.id === 'weekly_banner').map(f => f.stage));
const HOUR = 3_600_000;

/** Thứ Hai của tuần thứ k kể từ epoch, và một mốc giữa tuần đó. */
const weekOf = (k: number) => addWeeks(W.epoch, k);
const inWeek = (k: number, content: GameContent = C) => weekStartAt(weekOf(k), content) + 30 * HOUR;
const ctxAt = (now: number, seed = 1, content: GameContent = C, dev = false): Ctx => ({ ...makeCtx(now, seed, dev), content });

const opened = (s: PlayerState): PlayerState => ({ ...s, campaign: { ...s.campaign, cleared: Math.max(s.campaign.cleared, SUMMON_AT) } });
const rich = (s: PlayerState = base): PlayerState => ({ ...opened(s), items: { ...s.items, phu_thienthu: 1_000_000 } });
const withPity = (s: PlayerState, pity: PlayerState['gacha']['pity']): PlayerState => ({ ...s, gacha: { ...s.gacha, pity: { ...s.gacha.pity, ...pity } } });
const pull = (s: PlayerState, c: Ctx, count: 1 | 10 = 1) => mustOk(s, { kind: 'gacha_pull', banner: TUAN.id, count, pay: 'ticket' }, c);

describe('Banner Tuần: lịch và mở', () => {
  it('dưới ải mở thì khóa; người đã từng quay Banner Tuần thì giữ quyền dù chưa qua ải mở', () => {
    const now = inWeek(1);
    const low: PlayerState = { ...rich(), campaign: { ...base.campaign, cleared: SUMMON_AT - 1 } };
    expect(gachaStatus(low, TUAN.id, ctxAt(now))!.lock).not.toBe('');
    mustFail(low, { kind: 'gacha_pull', banner: TUAN.id, count: 1, pay: 'ticket' }, ctxAt(now));
    const kept: PlayerState = { ...low, gacha: { ...low.gacha, pulls: { ...low.gacha.pulls, [TUAN.id]: 1 } } };
    expect(gachaStatus(kept, TUAN.id, ctxAt(now))!.lock).toBe('');
    mustOk(kept, { kind: 'gacha_pull', banner: TUAN.id, count: 1, pay: 'ticket' }, ctxAt(now));
  });

  it('trước tuần epoch (trước 05:00) banner đóng, gachaStatus open false; đúng giờ mở thì quay được', () => {
    const s = rich();
    const startAt = weekStartAt(W.epoch, C);
    expect(startAt).toBe(Date.parse(TUAN.start!));
    for (const now of [base0.now, startAt - 1]) {
      expect(mustFail(s, { kind: 'gacha_pull', banner: TUAN.id, count: 1 }, ctxAt(now))).toMatch(/không mở/);
      expect(gachaStatus(s, TUAN.id, ctxAt(now))!.open).toBe(false);
    }
    expect(gachaStatus(s, TUAN.id, ctxAt(startAt))!.open).toBe(true);
    pull(s, ctxAt(startAt));
  });

  it('dữ liệu không có start mà now trước epoch thì vẫn đóng (không có tướng nổi bật)', () => {
    const content: GameContent = { ...C, gacha: { ...C.gacha, banners: C.gacha.banners.map(b => b.id === TUAN.id ? { ...b, start: undefined } : b) } };
    const now = weekStartAt(W.epoch, C) - HOUR;
    expect(mustFail(rich(), { kind: 'gacha_pull', banner: TUAN.id, count: 1 }, ctxAt(now, 1, content))).toMatch(/không mở/);
    expect(gachaStatus(rich(), TUAN.id, ctxAt(now, 1, content))!.open).toBe(false);
  });

  it('qua 3 tuần liền tướng nổi bật đổi đúng lịch: UR chắc ở lượt 90 là UR của tuần, SSR nổi bật là SSR của tuần', () => {
    for (let k = 0; k < 3; k++) {
      const slot = W.rotation[k % W.rotation.length]!;
      const c = ctxAt(inWeek(k), 5 + k);
      expect(weeklyBannerAt(c.now, C)!.ur).toBe(slot.ur);
      const st = gachaStatus(rich(), TUAN.id, c)!;
      expect([st.banner.featured, st.banner.featuredSsr]).toEqual([slot.ur, slot.ssr]);
      // Lượt thứ 90 kể từ UR cuối chắc ra UR, và là UR nổi bật của tuần.
      const r = pull(withPity(rich(), { tuan: { ssr: 0, sr: 0, ur: TUAN.urPity! - 1 } }), c);
      expect(r.result.gacha![0]).toMatchObject({ heroId: slot.ur, rarity: 'UR', featured: true });
      expect(r.state.gacha.pity['tuan']).toEqual({ ssr: 0, sr: 0, ur: 0 });
      expect(r.state.gacha.history.at(-1)).toMatchObject({ banner: TUAN.id, heroId: slot.ur, rarity: 'UR', at: c.now });
      // Lịch sử không thêm trường: tuần của lượt suy ra từ at.
      expect(weeklyBannerAt(r.state.gacha.history.at(-1)!.at, C)!.ur).toBe(slot.ur);
      // Lượt thứ 60 kể từ SSR cuối chắc SSR trở lên; nhiều hạt giống thì có lượt ra SSR nổi bật và cờ featured đúng.
      const ssrs: GachaPull[] = [];
      for (let seed = 0; seed < 40; seed++) {
        const x = pull(withPity(rich(), { tuan: { ssr: TUAN.ssrPity! - 1, sr: 0, ur: 0 } }), ctxAt(c.now, seed)).result.gacha![0]!;
        expect(['SSR', 'UR']).toContain(x.rarity);
        if (x.rarity === 'SSR') ssrs.push(x);
      }
      expect(ssrs.some(x => x.heroId === slot.ssr && x.featured)).toBe(true);
      for (const x of ssrs) expect(x.featured).toBe(x.heroId === slot.ssr);
    }
  });

  it('tuần thứ 10 nối vòng về ô đầu', () => {
    expect(weeklyBannerAt(inWeek(W.rotation.length), C)!.ur).toBe(W.rotation[0]!.ur);
    const r = pull(withPity(rich(), { tuan: { ssr: 0, sr: 0, ur: TUAN.urPity! - 1 } }), ctxAt(inWeek(W.rotation.length)));
    expect(r.result.gacha![0]!.heroId).toBe(W.rotation[0]!.ur);
  });

  it('applyLiveEvents với banners đè UR một tuần; ô đè sai bậc thì tuần đó chạy theo lịch data', () => {
    const k = 1;
    const slot = W.rotation[k]!;
    const other = W.rotation[7]!;
    const live = (b: Record<string, { ur: string; ssr: string }>): LiveEvents => ({ week: weekOf(k), events: [], at: 0, banners: b });
    const content = applyLiveEvents(C, live({ [weekOf(k)]: { ur: other.ur, ssr: 'ho_tam_nuong' } }));
    const s = withPity(rich(), { tuan: { ssr: 0, sr: 0, ur: TUAN.urPity! - 1 } });
    const r = pull(s, ctxAt(inWeek(k, content), 1, content));
    expect(r.result.gacha![0]).toMatchObject({ heroId: other.ur, rarity: 'UR', featured: true });
    expect(gachaStatus(s, TUAN.id, ctxAt(inWeek(k), 1, content))!.banner.featuredSsr).toBe('ho_tam_nuong');
    // Tuần khác không đổi.
    expect(pull(s, ctxAt(inWeek(k + 1), 1, content)).result.gacha![0]!.heroId).toBe(W.rotation[k + 1]!.ur);
    // Ô đè có ur là SSR (admin gõ nhầm): bỏ qua, về lịch data, banner vẫn mở.
    const bad = applyLiveEvents(C, live({ [weekOf(k)]: { ur: 'lu_bo', ssr: 'ho_tam_nuong' } }));
    expect(pull(s, ctxAt(inWeek(k), 1, bad)).result.gacha![0]!.heroId).toBe(slot.ur);
  });
});

describe('Banner Tuần: pity', () => {
  it('pity UR giữ qua tuần: 80 lượt tuần 1 (dev_set_gacha), sang tuần 2 ra UR chậm nhất lượt 90 tổng và là UR của tuần 2', () => {
    const dev = ctxAt(inWeek(0), 1, C, true);
    let s = mustOk(rich(), { kind: 'dev_set_gacha', pity: { group: 'tuan', ssr: 3, sr: 2, ur: 80 } }, dev).state;
    expect(s.gacha.pity['tuan']).toEqual({ ssr: 3, sr: 2, ur: 80 });
    // dev_set_gacha không ghi ur thì giữ ur đang có.
    expect(mustOk(s, { kind: 'dev_set_gacha', pity: { group: 'tuan', ssr: 3 } }, dev).state.gacha.pity['tuan']!.ur).toBe(80);
    expect(mustFail(s, { kind: 'dev_set_gacha', pity: { group: 'tuan', ssr: 0, ur: -1 } }, dev)).toMatch(/Pity không hợp lệ/);
    for (let seed = 0; seed < 30; seed++) {
      const c = ctxAt(inWeek(1), seed);
      expect(gachaStatus(s, TUAN.id, c)!.urPity).toBe(80);
      const r = pull(s, c, 10);
      const i = r.result.gacha!.findIndex(p => p.rarity === 'UR');
      expect(i).toBeGreaterThanOrEqual(0);
      expect(80 + i + 1).toBeLessThanOrEqual(TUAN.urPity!);
      expect(r.result.gacha![i]!.heroId).toBe(W.rotation[1]!.ur);
    }
    s = pull(s, ctxAt(inWeek(1), 0), 10).state;
    expect(s.gacha.pity['tuan']!.ur!).toBeLessThan(10);
  });

  it('pity UR thật tích ở tuần 1 mang sang tuần 2 không reset', () => {
    // Hạt giống đầu tiên cho 60 lượt tuần 1 không ra UR.
    let found = false;
    for (let seed = 1; seed < 50 && !found; seed++) {
      let s = rich();
      const pulls: GachaPull[] = [];
      for (let i = 0; i < 6; i++) {
        const r = pull(s, ctxAt(inWeek(0), seed * 100 + i), 10);
        s = r.state;
        pulls.push(...r.result.gacha!);
      }
      if (pulls.some(p => p.rarity === 'UR')) continue;
      found = true;
      expect(s.gacha.pity['tuan']!.ur).toBe(60);
      expect(gachaStatus(s, TUAN.id, ctxAt(inWeek(1)))!.urPity).toBe(60);
      let total = 60;
      let ur: GachaPull | undefined;
      while (!ur) {
        const r = pull(s, ctxAt(inWeek(1), seed * 100 + total), 1);
        s = r.state;
        total++;
        if (r.result.gacha![0]!.rarity === 'UR') ur = r.result.gacha![0];
      }
      expect(total).toBeLessThanOrEqual(TUAN.urPity!);
      expect(ur.heroId).toBe(W.rotation[1]!.ur);
    }
    expect(found).toBe(true);
  });

  it('lần đầu quay Banner Tuần mang pity SSR, SR từ nhóm limited sang và đặt nhóm limited về 0; đã có pity tuan thì không mang', () => {
    const c = ctxAt(inWeek(0), 3);
    const s = withPity(rich(), { limited: { ssr: 45, sr: 3 } });
    const st = gachaStatus(s, TUAN.id, c)!;
    expect(st.pity).toBe(45);
    expect(st.srIn).toBe(TUAN.srEvery! - 3);
    const r = pull(s, c);
    expect(r.state.gacha.pity['limited']).toEqual({ ssr: 0, sr: 0 });
    const got = r.result.gacha![0]!;
    const t = r.state.gacha.pity['tuan']!;
    if (got.rarity === 'R') expect([t.ssr, t.sr]).toEqual([46, 4]);
    else if (got.rarity === 'SR') expect([t.ssr, t.sr]).toEqual([46, 0]);
    else expect([t.ssr, t.sr]).toEqual([0, 0]);
    expect(t.ur).toBe(got.rarity === 'UR' ? 0 : 1);
    // Lượt sau không mang lại.
    const again = pull(withPity(r.state, { limited: { ssr: 30, sr: 1 } }), c);
    expect(again.state.gacha.pity['limited']).toEqual({ ssr: 30, sr: 1 });
    // Đã có pity tuan từ trước: giữ nguyên nhóm limited.
    const had = pull(withPity(rich(), { limited: { ssr: 45, sr: 3 }, tuan: { ssr: 1, sr: 1, ur: 5 } }), c);
    expect(had.state.gacha.pity['limited']).toEqual({ ssr: 45, sr: 3 });
  });

  it('pity SSR 60, bảo đảm SR mỗi 10 lượt như banner giới hạn', () => {
    expect([TUAN.ssrPity, TUAN.srEvery]).toEqual([60, 10]);
    for (let seed = 0; seed < 20; seed++) {
      const x = pull(withPity(rich(), { tuan: { ssr: 9, sr: 9, ur: 0 } }), ctxAt(inWeek(0), seed)).result.gacha![0]!;
      expect(x.rarity).not.toBe('R');
    }
  });

  it('Ước Nguyện tích ở Banner Tuần, claim_wish không chọn được UR', () => {
    const c = ctxAt(inWeek(0), 9);
    let s = rich();
    for (let i = 0; i < C.gacha.wish.every / 10; i++) s = pull(s, c, 10).state;
    expect(s.gacha.wish).toBe(base.gacha.wish + 1);
    expect(mustFail({ ...s, gacha: { ...s.gacha, wish: 99 } }, { kind: 'claim_wish', heroId: W.rotation[0]!.ur }, c)).toMatch(/không đổi được tướng UR/);
  });
});

describe('Banner Tuần: đo 200.000 lượt (tuần 2, SSR nổi bật Na Tra nằm trong limitedOnly)', () => {
  it('tỷ lệ UR, lượt trung bình mỗi UR, trần pity, SSR nổi bật 1 / (2 - featuredShare) số SSR (bảo đảm sau khi trượt)', () => {
    const k = 1;
    const slot = W.rotation[k]!;
    expect(C.gacha.limitedOnly).toContain(slot.ssr);
    const c = ctxAt(inWeek(k), 2026);
    const N = 200_000;
    let s = rich();
    let ur = 0, ssr = 0, featuredSsr = 0, sinceUr = 0, maxUrGap = 0, sinceSsr = 0, maxSsrGap = 0, sinceSr = 0, maxSrGap = 0;
    const others = new Set<string>();
    for (let i = 0; i < N / 10; i++) {
      // Giữ state nhỏ: kho phù đủ, lịch sử đã cắt ở historyMax.
      const r = apply(s, { kind: 'gacha_pull', banner: TUAN.id, count: 10, pay: 'ticket' }, c);
      if (!r.ok) throw new Error(r.error);
      s = r.state;
      for (const p of r.result.gacha!) {
        sinceUr++; sinceSsr++; sinceSr++;
        if (p.rarity === 'UR') {
          ur++;
          expect(p.heroId).toBe(slot.ur);
          expect(p.featured).toBe(true);
          maxUrGap = Math.max(maxUrGap, sinceUr);
          sinceUr = 0;
        }
        if (p.rarity === 'SSR') {
          ssr++;
          if (p.heroId === slot.ssr) featuredSsr++;
          else others.add(p.heroId);
          expect(p.featured).toBe(p.heroId === slot.ssr);
        }
        if (p.rarity === 'UR' || p.rarity === 'SSR') { maxSsrGap = Math.max(maxSsrGap, sinceSsr); sinceSsr = 0; }
        if (p.rarity !== 'R') { maxSrGap = Math.max(maxSrGap, sinceSr); sinceSr = 0; }
      }
    }
    const perUr = N / ur;
    // Ghi số cho (báo cáo task).
    console.log(`[banner tuan] ${N} lượt: UR ${ur} (${(ur / N * 100).toFixed(3)}%, trung bình ${perUr.toFixed(2)} lượt mỗi UR, dài nhất ${maxUrGap}), SSR ${ssr} (${(ssr / N * 100).toFixed(2)}%, nổi bật ${(featuredSsr / ssr * 100).toFixed(1)}%), SSR dài nhất ${maxSsrGap}, SR dài nhất ${maxSrGap}`);
    expect(maxUrGap).toBeLessThanOrEqual(TUAN.urPity!);
    expect(maxSsrGap).toBeLessThanOrEqual(TUAN.ssrPity!);
    expect(maxSrGap).toBeLessThanOrEqual(TUAN.srEvery!);
    // Tăng mềm từ 70 làm trung bình thấp hơn trần 90 nhiều, cao hơn hẳn lượt tăng mềm đầu tiên.
    expect(perUr).toBeGreaterThan(50);
    expect(perUr).toBeLessThan(TUAN.urPity!);
    expect(Math.abs(featuredSsr / ssr - 1 / (2 - TUAN.featuredShare!))).toBeLessThan(0.02);
    // SSR thường không có tướng limitedOnly, có nhiều tướng khác nhau.
    for (const id of others) expect(C.gacha.limitedOnly).not.toContain(id);
    expect(others.size).toBeGreaterThan(5);
  }, 120_000);
});
