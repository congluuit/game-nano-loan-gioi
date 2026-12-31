// Lịch thông báo riêng (push/plan.ts, quiet.ts) và chữ thông báo (text/push.vi.json): treo máy đầy đúng giờ theo trần của chương,
// công tác về, lựa chọn tắt thì không báo, giờ yên lặng dời tới 08:00, đang chơi thì chờ, hết lượt ngày thì sang sáng hôm sau.
import { describe, expect, it } from 'vitest';
import { dayKey, defaultContent, freshState, idlePreview } from '@nxt/core';
import type { PlayerState, PushPrefs } from '@nxt/core';
import { onlinePush, PUSH_KINDS, pushLine, pushText } from '@nxt/data';
import { inQuiet, quietEnd, vnHour } from '../src/push/quiet';
import { markSent, nextAlarm, pruneMemo, pushCandidates, sendTime } from '../src/push/plan';
import type { PushMemo } from '../src/push/plan';

const content = defaultContent();
const H = 3_600_000;
const M = 60_000;
/** Giờ Việt Nam. */
const vn = (s: string) => Date.parse(`${s}+07:00`);
// Bốn loại mới tắt ở các ca cũ (ca riêng ở cuối file).
const ALL: PushPrefs = {
  idle_full: true, expedition_back: true, boss_new: true, event_start: true,
  guildwar_open: false, arena_drop: false, ticket_full: false, guild_boss: false, market_open: false, market_raid: false
};

function stateAt(lastClaimAt: number, runs: PlayerState['expeditions']['runs'] = []): PlayerState {
  const s = freshState(lastClaimAt);
  return { ...s, idle: { ...s.idle, lastClaimAt }, expeditions: { ...s.expeditions, runs } };
}

const run = (id: string, endsAt: number, heroes: string[] = ['luubi']) =>
  ({ id, mission: 'm', offer: 0, heroes, hours: 4, startAt: endsAt - 4 * H, endsAt, reward: [], met: false });

describe('giờ yên lặng (giờ Việt Nam)', () => {
  const q = onlinePush.quietHours;
  it('22 giờ tới 8 giờ là yên lặng, qua nửa đêm', () => {
    expect(vnHour(vn('2026-11-04T21:30:00'))).toBeCloseTo(21.5);
    expect(inQuiet(vn('2026-11-04T21:59:00'), q)).toBe(false);
    expect(inQuiet(vn('2026-11-04T22:00:00'), q)).toBe(true);
    expect(inQuiet(vn('2026-11-05T03:00:00'), q)).toBe(true);
    expect(inQuiet(vn('2026-11-05T08:00:00'), q)).toBe(false);
  });
  it('dời tới 08:00 gần nhất', () => {
    expect(quietEnd(vn('2026-11-04T23:10:00'), q)).toBe(vn('2026-11-05T08:00:00'));
    expect(quietEnd(vn('2026-11-05T05:00:00'), q)).toBe(vn('2026-11-05T08:00:00'));
    expect(quietEnd(vn('2026-11-05T12:00:00'), q)).toBe(vn('2026-11-05T12:00:00'));
    expect(quietEnd(vn('2026-11-05T12:00:00'), [9, 17])).toBe(vn('2026-11-05T17:00:00'));
  });
});

describe('lịch treo máy đầy, công tác về', () => {
  const claim = vn('2026-11-04T09:00:00');
  const s = stateAt(claim);
  const cap = idlePreview(s, claim, content).capMs;

  it('treo máy đầy đúng lastClaimAt cộng trần của chương', () => {
    expect(cap).toBeGreaterThanOrEqual(12 * H);
    const c = pushCandidates(s, content, ALL, {}, claim + M);
    expect(c).toEqual([{ kind: 'idle_full', at: claim + cap, key: String(claim), vars: { hours: Math.round(cap / H) } }]);
    // 09:00 + 12 giờ = 21:00, ngoài giờ yên lặng, không đang chơi.
    expect(nextAlarm(c, {}, content, claim + M)).toBe(claim + cap);
  });

  it('lựa chọn tắt thì không báo; đã báo đợt này thì thôi', () => {
    expect(pushCandidates(s, content, { ...ALL, idle_full: false }, {}, claim)).toEqual([]);
    expect(pushCandidates(s, content, ALL, { idleFor: claim }, claim)).toEqual([]);
    expect(nextAlarm([], {}, content, claim)).toBeNull();
  });

  it('tới hạn trong giờ yên lặng thì dời tới 08:00', () => {
    const late = vn('2026-11-04T14:00:00'); // đầy lúc 02:00 hôm sau nếu trần 12 giờ
    const st = stateAt(late);
    const c = pushCandidates(st, content, ALL, {}, late);
    const full = late + idlePreview(st, late, content).capMs;
    expect(inQuiet(full, onlinePush.quietHours)).toBe(true);
    expect(nextAlarm(c, {}, content, late)).toBe(quietEnd(full, onlinePush.quietHours));
    expect(new Date(nextAlarm(c, {}, content, late)! + 7 * H).getUTCHours()).toBe(8);
  });

  it('đang chơi thì chờ activeSkipMinutes, vừa gửi thì cách minGapMinutes', () => {
    const at = vn('2026-11-04T15:00:00');
    expect(sendTime(at, { lastActive: at - M }, content, at)).toBe(at - M + onlinePush.activeSkipMinutes * M);
    expect(sendTime(at, { lastSentAt: at - 5 * M }, content, at)).toBe(at - 5 * M + onlinePush.minGapMinutes * M);
  });

  it('hết lượt trong ngày thì sang ngày game sau, ra khỏi giờ yên lặng', () => {
    const at = vn('2026-11-04T15:00:00');
    const day = dayKey(at, content.economy.daily);
    const t = sendTime(at, { capDay: day }, content, at);
    expect(dayKey(t, content.economy.daily)).not.toBe(day);
    expect(t).toBe(vn('2026-11-05T08:00:00'));
  });

  it('công tác về: mỗi lượt một lần, sớm trước, tên tướng đầu', () => {
    const now = vn('2026-11-04T10:00:00');
    const st = stateAt(now, [run('a', now + 3 * H, ['luubi']), run('b', now + H, ['quanvu'])]);
    const c = pushCandidates(st, content, { ...ALL, idle_full: false }, {}, now);
    expect(c.map(x => x.key)).toEqual(['b', 'a']);
    expect(c[0]!.vars.hero).toBe(content.sim.heroes['quanvu']?.name ?? '');
    const memo = markSent({}, [c[0]!], now + H);
    expect(pushCandidates(st, content, { ...ALL, idle_full: false }, memo, now + H).map(x => x.key)).toEqual(['a']);
    // Nhận về rồi thì id bị dọn khỏi sổ nhớ.
    expect(pruneMemo(memo, stateAt(now)).expDone).toEqual([]);
  });

  it('việc tới hạn quá lâu (đăng ký muộn) thì bỏ', () => {
    const old = vn('2026-11-01T09:00:00');
    const memo: PushMemo = {};
    expect(pushCandidates(stateAt(old), content, ALL, memo, vn('2026-11-04T09:00:00'))).toEqual([]);
  });
});

describe('chữ thông báo', () => {
  it('đủ 3 tới 5 câu mỗi loại, không ký tự cấm, độ dài vừa khay thông báo', () => {
    for (const k of PUSH_KINDS) {
      const list = pushText.lines[k]!;
      expect(list.length).toBeGreaterThanOrEqual(3);
      expect(list.length).toBeLessThanOrEqual(5);
      for (let i = 0; i < list.length; i++) {
        const l = pushLine(k, i, { hero: 'Quan Vũ', boss: 'Lữ Bố Mập', event: 'Lễ Hội Gacha', hours: 12 })!;
        for (const s of [l.title, l.body]) {
          expect(s).not.toMatch(/[–—]|--|\.\.\.|…|\{|\}/);
          expect(s).not.toMatch(/\p{Extended_Pictographic}/u);
        }
        expect(l.title.length).toBeLessThanOrEqual(40);
        expect(l.body.length).toBeLessThanOrEqual(110);
      }
    }
  });
  it('thiếu biến thì dùng chữ dự phòng, xoay vòng theo số', () => {
    expect(pushLine('expedition_back', 0, {})!.title).toBe('Đồng nghiệp đi công tác về');
    expect(pushLine('idle_full', 4, {})).toEqual(pushLine('idle_full', 0, {}));
    expect(pushLine('khong_co', 0)).toBeNull();
  });
});

// Bốn loại lịch riêng mới, mỗi loại một lần theo khóa, tới hạn lúc 05:00 thì dời tới 08:00.
describe('Bang chiến, mất ghế, vé đầy, Boss Bang', () => {
  const NONE: PushPrefs = { ...ALL, idle_full: false, expedition_back: false };
  const only = (k: keyof PushPrefs): PushPrefs => ({ ...NONE, [k]: true });
  const NOW = vn('2026-11-11T10:00:00');
  const base = (): PlayerState => ({ ...freshState(NOW), idle: { ...freshState(NOW).idle, lastClaimAt: NOW } });
  const inGuild = (s: PlayerState): PlayerState => ({ ...s, guild: { ...s.guild, id: 'g1', name: 'Bang', role: 'member', joinedAt: NOW - 86_400_000 } });

  it('mất ghế Đấu trường: báo lần thua mới nhất một lần', () => {
    const s0 = base();
    const lostAt = NOW - 30 * M;
    const s: PlayerState = { ...s0, arena: { ...s0.arena, defenses: [
      { at: lostAt - H, attackerId: 'p0', attacker: 'Cũ', power: 1, win: true, delta: 0, points: 0 },
      { at: lostAt, attackerId: 'p1', attacker: 'Lão Hạc', power: 1, win: false, delta: 0, points: 0, rank: 57 }
    ] } };
    const c = pushCandidates(s, content, only('arena_drop'), {}, NOW);
    expect(c).toEqual([{ kind: 'arena_drop', at: lostAt, key: String(lostAt), vars: { attacker: 'Lão Hạc', rank: 57 } }]);
    const memo = markSent({}, c, NOW);
    expect(pushCandidates(s, content, only('arena_drop'), memo, NOW)).toEqual([]);
    const line = pushLine('arena_drop', 0, c[0]!.vars);
    expect(line!.body).toContain('57');
  });

  it('Boss Bang: chỉ khi ở bang và còn lượt, một lần mỗi ngày, gửi lúc 08:00', () => {
    expect(pushCandidates(base(), content, only('guild_boss'), {}, NOW)).toEqual([]);
    const s = inGuild(base());
    const c = pushCandidates(s, content, only('guild_boss'), {}, NOW);
    expect(c).toHaveLength(1);
    expect(c[0]!.key).toBe(dayKey(NOW, content.economy.daily));
    const early = vn('2026-11-11T05:30:00');
    const c2 = pushCandidates(s, content, only('guild_boss'), {}, early);
    expect(sendTime(c2[0]!.at, {}, content, early)).toBe(vn('2026-11-11T08:00:00'));
    expect(pushCandidates(s, content, only('guild_boss'), markSent({}, c, NOW), NOW)).toEqual([]);
    const used: PlayerState = { ...s, guild: { ...s.guild, day: dayKey(NOW, content.economy.daily), bossFights: content.guild.boss.fightsPerDay } };
    expect(pushCandidates(used, content, only('guild_boss'), {}, NOW)).toEqual([]);
  });

  it('Bang chiến: ở bang thì báo ngày đánh của tuần, một lần mỗi tuần', () => {
    expect(pushCandidates(base(), content, only('guildwar_open'), {}, NOW)).toEqual([]);
    const c = pushCandidates(inGuild(base()), content, only('guildwar_open'), {}, NOW);
    expect(c).toHaveLength(1);
    expect(pushCandidates(inGuild(base()), content, only('guildwar_open'), markSent({}, c, NOW), NOW)).toEqual([]);
  });

  it('vé đầy: vé đã mở tính năng đầy trần thì báo hôm nay, một lần mỗi ngày game', () => {
    const def = Object.values(content.items).find(d => d.feature && (d.daily ?? 0) > 0 && (d.cap ?? 0) > 0)!;
    const s0 = base();
    const s: PlayerState = { ...s0, campaign: { ...s0.campaign, cleared: 300 }, items: { ...s0.items, [def.id]: def.cap! } };
    const c = pushCandidates(s, content, only('ticket_full'), {}, NOW);
    expect(c).toHaveLength(1);
    expect(c[0]!.kind).toBe('ticket_full');
    expect(c[0]!.key).toBe(dayKey(NOW, content.economy.daily));
    expect(pushCandidates(s, content, only('ticket_full'), markSent({}, c, NOW), NOW)).toEqual([]);
  });

  it('chữ đủ bốn câu mỗi loại mới, không gạch dài, không ba chấm', () => {
    for (const k of ['guildwar_open', 'arena_drop', 'ticket_full', 'guild_boss']) {
      const list = pushText.lines[k]!;
      expect(list.length).toBe(4);
      for (const l of list) {
        expect(`${l.title} ${l.body}`).not.toMatch(/[–—]|--|\.\.\./);
        expect(l.title.length).toBeLessThanOrEqual(40);
        expect(l.body.length).toBeLessThanOrEqual(110);
      }
    }
    expect(PUSH_KINDS).toContain('ticket_full');
  });
});

describe('Chợ Phiên', () => {
  const ON: PushPrefs = { ...Object.fromEntries(Object.keys(ALL).map(k => [k, false])) as unknown as PushPrefs, market_open: true, market_raid: true };
  const now = vn('2026-12-25T10:00:00');
  const s0 = freshState(now);
  const market = { crates: [], defense: [], team: [], day: '', raids: 0, lost: 0, shield: 0, debts: [], seen: [], total: 3 };
  const s: PlayerState = { ...s0, campaign: { ...s0.campaign, cleared: 200 }, market };

  it('báo mở chợ mỗi ngày một lần, chỉ cho người đã ra chợ và chưa giao kiện phiên đó', () => {
    const memo: PushMemo = { lastActive: now };
    const c = pushCandidates(s, content, ON, memo, now);
    expect(c).toEqual([{ kind: 'market_open', at: vn('2026-12-25T12:00:00'), key: '2026-12-25', vars: {} }]);
    expect(pushCandidates(s, content, ON, markSent(memo, c, now), vn('2026-12-25T18:30:00'))[0]!.at).toBe(vn('2026-12-26T12:00:00'));
    expect(pushCandidates({ ...s, market: undefined } as unknown as PlayerState, content, ON, memo, now)).toEqual([]);
    expect(pushCandidates(s, content, { ...ON, market_open: false }, memo, now)).toEqual([]);
    const crates = [{ s: '2026-12-25.0', i: 0, t: 1, h: 'luubi', at: now, end: now, st: 'go' as const }];
    expect(pushCandidates({ ...s, market: { ...market, crates } }, content, ON, memo, vn('2026-12-25T12:10:00'))[0]!.at).toBe(vn('2026-12-25T18:00:00'));
  });

  it('báo mất kiện một lần cho món nợ mới nhất, tắt riêng được', () => {
    const debts = [{ id: 'a:1', by: 'a', name: 'Bạn Tú', t: 5, at: now }];
    const st: PlayerState = { ...s, market: { ...market, debts } };
    const only = { ...ON, market_open: false };
    const c = pushCandidates(st, content, only, {}, now);
    expect(c).toMatchObject([{ kind: 'market_raid', at: now, vars: { attacker: 'Bạn Tú' } }]);
    const line = pushLine('market_raid', 0, c[0]!.vars)!;
    expect(`${line.title} ${line.body}`).not.toMatch(/[{}]/);
    expect(pushCandidates(st, content, only, markSent({}, c, now), now)).toEqual([]);
    expect(pushCandidates(st, content, { ...ON, market_raid: false, market_open: false }, {}, now)).toEqual([]);
  });
});
