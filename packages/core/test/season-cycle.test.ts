// Đồng hồ chạy qua 6 mùa nội dung (ctx.now). Pass đổi mùa thì về 0 và chủ đề đổi theo vòng, quà theo chủ đề
// trao mảnh tướng phe chủ đề, đè chủ đề của admin có hiệu lực (applyLiveEvents seasons), Đấu trường chốt mùa đúng ranh mới
// (arena.json epoch 2026-01-26), save cũ đang ở mùa 6 không bị chốt sớm, holidaysOff bỏ bản lễ, khung chân dung mở theo vật phẩm.
import { describe, expect, it } from 'vitest';
import { contentSeasonRange, passSeasonRange, unlockData } from '@nxt/data';
import type { EventDef } from '@nxt/data';
import { applyLiveEvents, arenaView, makeCtx, passView } from '../src';
import type { GameContent, PlayerState } from '../src';
import { freshHero } from '../src/migrate';
import { passThemeOf, passThemePick, trackPass } from '../src/reducers/entitlements';
import { mustFail, mustOk, setup, withItems } from './helpers';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const { state: base, ctx: ctx0 } = setup();
const content = ctx0.content;
const stageOf = (f: string) => unlockData.features.find(x => x.id === f)!.stage;
const opened = (s: PlayerState = base): PlayerState => ({ ...s, campaign: { ...s.campaign, cleared: Math.max(stageOf('pass'), stageOf('arena')) } });
const startOf = (n: number) => contentSeasonRange(n, content.season).start;
const endOf = (n: number) => contentSeasonRange(n, content.season).end;
const ctxAt = (now: number, c: GameContent = content, dev = false) => ({ ...makeCtx(now, 42, dev), content: c });
const per = content.pass.expPerLevel;
const maxExp = content.pass.levels * per;
const shard = (h: string) => `manh_${h}`;
const qtyOf = (r: { item: string; qty: number }[], item: string) => r.filter(x => x.item === item).reduce((a, x) => a + x.qty, 0);

describe('Pass qua 6 mùa', () => {
  it('mùa pass trùng mùa nội dung, chủ đề đổi theo vòng, sang mùa thì về 0', () => {
    let s = opened();
    for (let n = 1; n <= 6; n++) {
      const t = startOf(n) + HOUR;
      expect(passSeasonRange(n, content.pass)).toEqual(contentSeasonRange(n, content.season));
      // Đầy pass và mua trả phí ở mùa n rồi nhận hết.
      s = mustOk(s, { kind: 'dev_set_pass', exp: maxExp, premium: true }, ctxAt(t, content, true)).state;
      const v = passView(s, { now: t, content });
      const cyc = content.season.cycle[(n - 1) % content.season.cycle.length];
      expect(v).toMatchObject({ season: n, contentSeason: n, level: content.pass.levels, premium: true });
      expect(v.theme.id).toBe(cyc);
      const theme = content.season.themes.find(x => x.id === cyc)!;
      expect(v.theme).toEqual({ id: theme.id, name: theme.name, tagline: theme.tagline, faction: theme.faction });
      expect(v.themeHeroes).toEqual(theme.heroes);
      s = mustOk(s, { kind: 'pass_claim' }, ctxAt(t)).state;
      expect(s.entitlements.pass).toMatchObject({ season: n, free: expect.any(Array), paid: expect.any(Array) });
      expect(s.entitlements.pass.paid).toHaveLength(content.pass.levels);
      // Cuối mùa vẫn mùa n; sang mùa sau thì view về 0, điểm Hoạt Động dựng nhánh mới.
      expect(passView(s, { now: endOf(n) - HOUR, content }).season).toBe(n);
      const next = endOf(n) + HOUR;
      const v2 = passView(s, { now: next, content });
      expect(v2).toMatchObject({ season: n + 1, level: 0, premium: false, claimable: 0 });
      expect(v2.theme.id).toBe(content.season.cycle[n % content.season.cycle.length]);
      const tracked = trackPass(s, [{ type: 'activity_gained', n: 20 }], ctxAt(next));
      expect(tracked.entitlements.pass).toEqual({ season: n + 1, premium: false, exp: 20, free: [], paid: [] });
    }
  });

  it('quà theo chủ đề: cấp 25 miễn phí và cấp 50 trả phí là mảnh tướng phe chủ đề, không còn Mảnh Vạn Năng ở hai ô đó', () => {
    const t = startOf(1) + HOUR;
    const s = mustOk(opened(), { kind: 'dev_set_pass', exp: maxExp, premium: true }, ctxAt(t, content, true)).state;
    const theme = passThemeOf(1, content);
    const pick = passThemePick(s, theme, content)!;
    expect(theme.heroes).toContain(pick);
    expect(s.heroes[pick]).toBeUndefined();
    const v = passView(s, { now: t, content });
    expect(v.themePick).toBe(pick);
    const l25 = v.levels[24]!;
    const l50 = v.levels[49]!;
    expect(l25).toMatchObject({ themedFree: true, themedPremium: false, pick: false });
    expect(l50).toMatchObject({ themedPremium: true, pick: true });
    expect(qtyOf(l25.free, shard(pick))).toBe(2);
    expect(qtyOf(l50.premium, shard(pick))).toBe(50);
    expect(qtyOf(l50.premium, 'kimcuong')).toBe(500);
    expect(qtyOf([...l25.free, ...l50.premium], 'manh_ssr')).toBe(0);
    const r = mustOk(s, { kind: 'pass_claim' }, ctxAt(t));
    expect(qtyOf(r.result.reward, shard(pick))).toBe(52);
    // Mảnh Vạn Năng SSR chỉ còn ở ô không theo chủ đề (nhánh trả phí không còn ô nào có).
    expect(qtyOf(r.result.reward, 'manh_ssr')).toBe(0);
    expect(r.state.items[shard(pick)]).toBe((s.items[shard(pick)] ?? 0) + 52);
  });

  it('pass_claim có pick: mảnh về tướng chọn trong ba tướng chủ đề; ngoài chủ đề thì từ chối', () => {
    const t = startOf(1) + HOUR;
    const s = mustOk(opened(), { kind: 'dev_set_pass', exp: maxExp, premium: true }, ctxAt(t, content, true)).state;
    const theme = passThemeOf(1, content);
    const auto = passThemePick(s, theme, content)!;
    const chosen = theme.heroes!.find(h => h !== auto)!;
    expect(mustFail(s, { kind: 'pass_claim', pick: 'khong_co' }, ctxAt(t))).toContain('không thuộc chủ đề');
    const outside = Object.keys(content.sim.heroes).find(h => !theme.heroes!.includes(h))!;
    expect(mustFail(s, { kind: 'pass_claim', level: 50, pick: outside }, ctxAt(t))).toContain('không thuộc chủ đề');
    // Nhận riêng cấp 50 chọn tướng thứ hai: 50 mảnh tướng đó, tướng tự chọn không được gì.
    const r = mustOk(s, { kind: 'pass_claim', level: 50, pick: chosen }, ctxAt(t));
    expect(qtyOf(r.result.reward, shard(chosen))).toBe(50);
    expect(qtyOf(r.result.reward, shard(auto))).toBe(0);
    // Không pick thì vẫn tự chọn (cấp 25 về tướng tự chọn).
    const r2 = mustOk(r.state, { kind: 'pass_claim', level: 25 }, ctxAt(t));
    expect(qtyOf(r2.result.reward, shard(passThemePick(r.state, theme, content)!))).toBe(2);
  });

  it('chọn tướng: đầu danh sách chưa sở hữu, có đủ ba thì tướng ít sao nhất', () => {
    const theme = passThemeOf(1, content);
    const [a, b, c] = theme.heroes!;
    const own = (s: PlayerState, stars: Record<string, number>): PlayerState => {
      const heroes = { ...s.heroes };
      for (const [h, star] of Object.entries(stars)) heroes[h] = { ...freshHero(h), star };
      return { ...s, heroes };
    };
    const s0 = opened();
    const clean: PlayerState = { ...s0, heroes: Object.fromEntries(Object.entries(s0.heroes).filter(([h]) => !theme.heroes!.includes(h))) };
    expect(passThemePick(clean, theme, content)).toBe(a);
    expect(passThemePick(own(clean, { [a!]: 3 }), theme, content)).toBe(b);
    expect(passThemePick(own(clean, { [a!]: 3, [b!]: 2 }), theme, content)).toBe(c);
    expect(passThemePick(own(clean, { [a!]: 4, [b!]: 2, [c!]: 3 }), theme, content)).toBe(b);
    expect(passThemePick(own(clean, { [a!]: 2, [b!]: 2, [c!]: 3 }), theme, content)).toBe(a);
    // Chủ đề không có tướng hợp lệ: không chọn, ô theo chủ đề về ô gốc (Mảnh Vạn Năng SSR).
    const empty = { ...theme, heroes: ['khong_co'] };
    expect(passThemePick(clean, empty, content)).toBeNull();
    const noHeroes: GameContent = { ...content, season: { ...content.season, themes: content.season.themes.map(x => ({ ...x, heroes: [] })) } };
    const t = startOf(1) + HOUR;
    const s = mustOk(clean, { kind: 'dev_set_pass', exp: maxExp, premium: true }, ctxAt(t, noHeroes, true)).state;
    const v = passView(s, { now: t, content: noHeroes });
    expect(v.themePick).toBeNull();
    // Mùa 1 có skin cuối pass (skins.json na_tra_ruoc_den), ô cấp 50 trả phí là ô gốc cộng vật phẩm skin.
    expect(v.levels[49]).toMatchObject({ themedPremium: false });
    expect(v.levels[49]!.premium).toEqual([...content.pass.premium[49]!, { item: 'skin_na_tra_ruoc_den', qty: 1 }]);
    expect(v.levels[24]!.free).toEqual(content.pass.free[24]);
  });

  it('đè chủ đề của admin (live seasons) có hiệu lực ở Pass và Đấu trường, khóa hỏng bị bỏ', () => {
    const live = { week: '2026-11-02', events: [], at: 1, seasons: { '2': 'dat_viet', x: 'tam_quoc', '3': 'khong_co', '0': 'than_ma' } };
    const c = applyLiveEvents(content, live);
    expect(c.season.overrides).toEqual({ '2': 'dat_viet' });
    expect(content.season.overrides).toBeUndefined();
    const t = startOf(2) + HOUR;
    const s = opened();
    expect(passView(s, { now: t, content: c }).theme.id).toBe('dat_viet');
    expect(passView(s, { now: t, content }).theme.id).toBe(content.season.cycle[1]);
    expect(passView(s, { now: startOf(3) + HOUR, content: c }).theme.id).toBe(content.season.cycle[2]);
    const pick = passThemePick(s, passThemeOf(2, c), c)!;
    expect(c.season.themes.find(x => x.id === 'dat_viet')!.heroes).toContain(pick);
    const v = arenaView(s, { now: t, content: c });
    expect(v).toMatchObject({ contentSeason: 2, season: 2 + content.season.arenaOffset });
    expect(v.theme.id).toBe('dat_viet');
    // Không có gì hợp lệ thì trả nguyên bản.
    expect(applyLiveEvents(content, { week: '2026-11-02', events: [], at: 1, seasons: { a: 'b' } })).toBe(content);
  });
});

describe('Đấu trường theo ranh mùa mới', () => {
  const off = content.season.arenaOffset;
  const entered = (season: number, points: number): PlayerState => {
    const s = opened();
    return { ...s, arena: { ...s.arena, season, points, best: points } };
  };

  it('qua 6 mùa: mùa Đấu trường = mùa nội dung + arenaOffset, chốt mùa đúng ranh', () => {
    for (let n = 1; n <= 6; n++) {
      const v = arenaView(opened(), { now: startOf(n) + HOUR, content });
      expect(v).toMatchObject({ season: n + off, contentSeason: n });
      expect(v.theme.id).toBe(content.season.cycle[(n - 1) % content.season.cycle.length]);
      expect(v.daysLeft).toBe(content.season.days);
      expect(arenaView(opened(), { now: startOf(n) - HOUR, content }).season).toBe(n + off - 1);
      const s = entered(n + off, 1500);
      expect(mustFail(s, { kind: 'claim_arena_season' }, ctxAt(endOf(n) - HOUR))).toMatch(/Chưa có mùa cũ/);
      const r = mustOk(s, { kind: 'claim_arena_season' }, ctxAt(endOf(n) + HOUR));
      expect(r.result.meta).toMatchObject({ season: n + off });
      expect(r.state.arena.season).toBe(n + off + 1);
    }
  });

  it('save cũ đang ở mùa 6 (mở theo epoch cũ) không bị chốt ở, chốt ở', () => {
    const s = entered(6, 1800);
    const oldEnd = Date.parse('2026-12-07T05:00:00+07:00');
    for (const t of [Date.parse('2026-11-05T12:00:00+07:00'), oldEnd + HOUR, oldEnd + 10 * DAY]) {
      expect(arenaView(s, { now: t, content })).toMatchObject({ season: 6, contentSeason: 1, stale: false });
      expect(mustFail(s, { kind: 'claim_arena_season' }, ctxAt(t))).toMatch(/Chưa có mùa cũ/);
    }
    const newEnd = Date.parse('2026-12-28T05:00:00+07:00');
    expect(newEnd).toBe(endOf(1));
    expect(arenaView(s, { now: newEnd - HOUR, content }).stale).toBe(false);
    expect(arenaView(s, { now: newEnd + HOUR, content })).toMatchObject({ season: 7, contentSeason: 2, stale: true });
    const r = mustOk(s, { kind: 'claim_arena_season' }, ctxAt(newEnd + HOUR));
    expect(r.result.meta).toMatchObject({ season: 6 });
  });
});

describe('live holidaysOff', () => {
  it('bỏ bản lễ có id trong danh sách, sự kiện không phải lễ cùng id giữ nguyên', () => {
    const tpl = content.events.events[0]!;
    const fake = (id: string, holiday?: string): EventDef => ({ ...tpl, id, start: '2027-02-01T05:00:00+07:00', end: '2027-02-10T05:00:00+07:00', ...(holiday ? { holiday } : {}) });
    const c: GameContent = { ...content, events: { ...content.events, events: [...content.events.events, fake('le_thu_2031', 'tet'), fake('le_thu_2032', 'tet'), fake('thu_khong_le')] } };
    const out = applyLiveEvents(c, { week: '2026-11-02', events: [], at: 1, holidaysOff: ['le_thu_2031', 'thu_khong_le', 'khong_co'] });
    const ids = out.events.events.map(e => e.id);
    expect(ids).not.toContain('le_thu_2031');
    expect(ids).toContain('le_thu_2032');
    expect(ids).toContain('thu_khong_le');
    expect(out.events.events).toHaveLength(c.events.events.length - 1);
    expect(c.events.events).toHaveLength(content.events.events.length + 3);
    expect(applyLiveEvents(c, { week: '2026-11-02', events: [], at: 1, holidaysOff: ['khong_co'] })).toBe(c);
  });
});

describe('khung chân dung theo vật phẩm', () => {
  it('khung nap_tuan mở khi có từ 1 khung_nap_tuan, không tiêu vật phẩm', () => {
    const t = startOf(1) + HOUR;
    const s = opened();
    expect(mustFail(s, { kind: 'set_profile', frame: 'nap_tuan' }, ctxAt(t))).toMatch(/Chưa mở khung/);
    const has = withItems(s, { khung_nap_tuan: 1 });
    const r = mustOk(has, { kind: 'set_profile', frame: 'nap_tuan' }, ctxAt(t));
    expect(r.state.profile.frame).toBe('nap_tuan');
    expect(r.state.items['khung_nap_tuan']).toBe(1);
  });
});
