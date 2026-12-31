// Chat thế giới phần thuần: id tin, cặp chat riêng, luật gửi (cấm, tốc độ, tuyển bang, lặp), hình dạng đính
// kèm, sự kiện Hệ Thống từ lệnh, câu Hệ Thống, giới hạn và gom, vé.
import { describe, expect, it } from 'vitest';
import { freshState } from '@nxt/core';
import type { CmdResult, Command, PlayerState } from '@nxt/core';
import { onlineWorldChat, worldChatText } from '@nxt/data';
import {
  attachShape, dmPair, dupKey, ERR_DUP, ERR_FAST, ERR_MUTED, ERR_RECRUIT_FAST, flushTexts, pairOfName, parseMsgId, roomOfName,
  sendGate, systemEventsOf, systemGroupText, systemText, throttleDecision, dmMsgId, roomMsgId, dmName
} from '../src/chat/core';
import { decodeWho, encodeWho, signChatTicket, verifyChatTicket } from '../src/chat/ticket';

const d = onlineWorldChat;

describe('tên, id', () => {
  it('phòng và cặp', () => {
    expect(roomOfName('room:3')).toBe(3);
    expect(roomOfName('room:0')).toBe(0);
    expect(roomOfName('x')).toBe(0);
    expect(dmPair('b', 'a')).toEqual(['a', 'b']);
    expect(dmPair('a', 'a')).toBeNull();
    expect(dmPair('a b', 'c')).toBeNull();
    expect(pairOfName(dmName('a', 'b'))).toEqual(['a', 'b']);
    expect(pairOfName('dm:b~a')).toBeNull();
  });

  it('id tin đọc lại được', () => {
    expect(parseMsgId(roomMsgId(2, 15))).toEqual({ kind: 'room', room: 2, seq: 15 });
    expect(parseMsgId(dmMsgId('dev_a', 'v_x_1', 7))).toEqual({ kind: 'dm', a: 'dev_a', b: 'v_x_1', seq: 7 });
    expect(parseMsgId('dm.7.b~a')).toBeNull();
    expect(parseMsgId('0.5')).toBeNull();
    expect(parseMsgId('abc')).toBeNull();
    expect(parseMsgId(5)).toBeNull();
  });
});

describe('luật gửi', () => {
  const now = 1_000_000;
  it('cấm chat trả retryAt là lúc hết cấm', () => {
    expect(sendGate([], 'world', 'x', now, now + 5000)).toEqual({ ok: false, error: ERR_MUTED, retryAt: now + 5000 });
    expect(sendGate([], 'world', 'x', now, now - 1)).toEqual({ ok: true });
  });

  it('một tin mỗi cooldownSec giây, chung mọi kênh', () => {
    const recent = [{ at: now - 3000, channel: 'recruit' as const, dup: 'a' }];
    expect(sendGate(recent, 'world', 'b', now)).toEqual({ ok: false, error: ERR_FAST, retryAt: now - 3000 + d.cooldownSec * 1000 });
    expect(sendGate(recent, 'world', 'b', now - 3000 + d.cooldownSec * 1000).ok).toBe(true);
  });

  it('tin tuyển bang có cooldown riêng', () => {
    const recent = [{ at: now - 60_000, channel: 'recruit' as const, dup: 'a' }];
    expect(sendGate(recent, 'world', 'b', now).ok).toBe(true);
    expect(sendGate(recent, 'recruit', 'b', now)).toEqual({ ok: false, error: ERR_RECRUIT_FAST, retryAt: now - 60_000 + d.recruitCooldownSec * 1000 });
  });

  it('chặn lặp theo chữ đã gập dấu trong dupWindowSec', () => {
    expect(dupKey('  Chào   CẢ nhà!! ')).toBe(dupKey('chao ca nha'));
    const recent = [{ at: now - 30_000, channel: 'world' as const, dup: dupKey('chào cả nhà') }];
    expect(sendGate(recent, 'world', dupKey('Chào cả nhà!'), now)).toEqual({ ok: false, error: ERR_DUP });
    expect(sendGate(recent, 'world', dupKey('Chào cả nhà!'), now - 30_000 + d.dupWindowSec * 1000 + 1).ok).toBe(true);
    expect(sendGate(recent, 'world', dupKey('khác'), now).ok).toBe(true);
  });
});

describe('đính kèm', () => {
  it('nhận hình dạng đúng, số do server điền', () => {
    expect(attachShape({ kind: 'hero', heroId: 'h1', star: 9, power: 999999 })).toEqual({ ok: true, attach: { kind: 'hero', heroId: 'h1', star: 0, level: 0, power: 0 } });
    const t = attachShape({ kind: 'team', units: [{ heroId: 'a', cell: 0 }, { heroId: 'b', cell: 4 }], power: 1 });
    expect(t.ok && t.attach.kind === 'team' && t.attach.units.length).toBe(2);
    const c = attachShape({ kind: 'clip', clipId: 'abcd1234', caption: '  hài  quá ' });
    expect(c).toEqual({ ok: true, attach: { kind: 'clip', clipId: 'abcd1234', caption: 'hài quá' } });
  });

  it('từ chối hình dạng sai', () => {
    for (const bad of [null, 1, [], { kind: 'x' }, { kind: 'hero' }, { kind: 'team', units: [] },
      { kind: 'team', units: [{ heroId: 'a', cell: 0 }, { heroId: 'a', cell: 1 }] }, { kind: 'team', units: [{ heroId: 'a', cell: 9 }] },
      { kind: 'clip', clipId: 'x' }, { kind: 'guild', guildId: '' }]) {
      expect(attachShape(bad).ok).toBe(false);
    }
  });
});

describe('tin Hệ Thống', () => {
  const s = freshState(0);
  const named = (st: PlayerState, rank = 0): PlayerState => ({ ...st, profile: { ...st.profile, name: 'Tèo' }, arena: { ...st.arena, rank } });
  const empty: CmdResult = { reward: [], cost: [] };
  const pull = { kind: 'gacha_pull', banner: 'x', count: 10 } as Command;
  const hero = Object.keys(freshState(0).heroes)[0]!;

  it('ra UR thành một sự kiện kèm tướng', () => {
    const res: CmdResult = { ...empty, gacha: [
      { heroId: hero, rarity: 'UR', isNew: true, shards: 0, featured: true },
      { heroId: 'x', rarity: 'R', isNew: false, shards: 5, featured: false }
    ] };
    expect(systemEventsOf(pull, named(s), named(s), res, 'p1')).toEqual([{ kind: 'ur_pull', playerId: 'p1', name: 'Tèo', heroes: [hero] }]);
    expect(systemEventsOf(pull, named(s), named(s), empty, 'p1')).toEqual([]);
    expect(systemEventsOf({ kind: 'dev_set_cleared', stage: 1 } as Command, named(s), named(s), res, 'p1')).toEqual([]);
  });

  it('vào top 10 Đấu trường, lên hạng 1; đi xuống hay đứng trong top thì không', () => {
    const cmd = { kind: 'arena_submit', win: true } as Command;
    expect(systemEventsOf(cmd, named(s, 25), named(s, 9), empty, 'p')).toEqual([{ kind: 'arena_top10', playerId: 'p', name: 'Tèo', rank: 9 }]);
    expect(systemEventsOf(cmd, named(s, 0), named(s, 3), empty, 'p')).toHaveLength(1);
    expect(systemEventsOf(cmd, named(s, 4), named(s, 1), empty, 'p')).toEqual([{ kind: 'arena_top10', playerId: 'p', name: 'Tèo', rank: 1 }]);
    expect(systemEventsOf(cmd, named(s, 4), named(s, 3), empty, 'p')).toEqual([]);
    expect(systemEventsOf(cmd, named(s, 3), named(s, 12), empty, 'p')).toEqual([]);
  });

  it('câu có tên, tướng, hạng; không còn chỗ trống chưa điền; không gạch dài, không ba chấm', () => {
    const t = systemText({ kind: 'ur_pull', playerId: 'p', name: 'Tèo', heroes: [hero] }, () => 0);
    expect(t).toContain('Tèo');
    expect(t).not.toMatch(/\{|\}/);
    expect(systemText({ kind: 'arena_top10', playerId: 'p', name: 'Tý', rank: 1 }, () => 0)).toContain('hạng 1');
    const g = systemGroupText('ur_pull', ['A', 'B', 'C', 'D', 'E'], () => 0);
    expect(g).toContain('A, B, C');
    expect(g).toContain('2 người khác');
    const all = JSON.stringify(worldChatText);
    expect(all).not.toMatch(/[–—]|\.\.\.|…/);
  });

  it('giới hạn mỗi phút, phần dư gom theo loại', () => {
    const now = 100_000;
    expect(throttleDecision([], 0, now, 2)).toEqual({ now: true });
    expect(throttleDecision([now - 1000], 0, now, 2)).toEqual({ now: true });
    expect(throttleDecision([now - 50_000, now - 1000], 0, now, 2)).toEqual({ now: false, flushAt: now + 10_000 });
    expect(throttleDecision([now - 70_000], 0, now, 2)).toEqual({ now: true });
    expect(throttleDecision([], 1, now, 2).now).toBe(false);
    const texts = flushTexts([
      { kind: 'ur_pull', playerId: 'a', name: 'A', heroes: [hero] },
      { kind: 'ur_pull', playerId: 'b', name: 'B', heroes: [hero] },
      { kind: 'arena_top10', playerId: 'c', name: 'C', rank: 5 }
    ], () => 0);
    expect(texts).toHaveLength(2);
    expect(texts[0]).toContain('A, B');
    expect(texts[1]).toContain('C');
  });
});

describe('vé', () => {
  const who = { p: 'dev_a', n: 'Tèo Em', a: 'h1', f: '', c: 'ABCD2345', m: 0 };
  it('ký, kiểm, hết hạn, sai chữ ký', async () => {
    const t = await signChatTicket('k1', { k: 'w', ...who, r: 2, h: 'world', e: 5000 });
    const v = await verifyChatTicket('k1', t, 1000);
    expect(v.ok && v.payload.k === 'w' && v.payload.r).toBe(2);
    expect(await verifyChatTicket('k1', t, 6000)).toEqual({ ok: false, error: 'expired' });
    expect(await verifyChatTicket('k2', t, 1000)).toEqual({ ok: false, error: 'bad_signature' });
    expect(await verifyChatTicket('k1', 'x.y', 1000)).toEqual({ ok: false, error: 'malformed' });
  });

  it('người nối qua header giữ nguyên dấu', () => {
    expect(decodeWho(encodeWho(who))).toEqual(who);
    expect(decodeWho('%%%')).toBeNull();
  });
});
