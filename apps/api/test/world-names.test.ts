// Tên DO thế giới theo cụm và các hàm đọc tên, việc cron theo cụm. Vitest thường (Node).
//   - worldName, parseWorldName: cụm '' (Alpha) giữ tên cũ, cụm khác `<cụm>/<tên>`.
//   - Hàm đọc tên bỏ tiền tố trước khi đọc: parseBoardName, dayOfName (Boss thế giới), roomOfName (phòng chat).
//   - Tên dựng sẵn: bậc thang, phòng chat, Bang chiến, Giải Đỉnh Cao.
//   - settleJobs hai cụm: khóa mốc Alpha giữ như cũ, cụm khác có tiền tố; runCron gọi chốt kèm cụm.
//   - Vé chat thế giới mang cụm (w).
import { describe, expect, it } from 'vitest';
import { dayKey, defaultContent } from '@nxt/core';
import { arenaSeason } from '@nxt/data';
import type { BoardId } from '@nxt/data';
import { boardName, parseBoardName, parseWorldName, worldBossName, worldName, WORLD_ID_RE } from '../src/names';
import { dayOfName } from '../src/objects/worldboss-ops';
import { HUB_ROOM, roomName, roomOfName, worldRoomName } from '../src/chat/core';
import { ladderName, LADDER_NAME } from '../src/arena/ladder';
import { HUB_NAME, warName } from '../src/guildwar/schedule';
import { actorName } from '../src/summit/schedule';
import { CRON_MARK_PREFIX, runCron, settleJobs } from '../src/cron/run';
import type { CronDeps, CronKv } from '../src/cron/run';
import { signChatTicket, verifyChatTicket } from '../src/chat/ticket';

describe('worldName, parseWorldName', () => {
  it('cụm Alpha giữ tên cũ, cụm khác có tiền tố', () => {
    expect(worldName('', 'room:3')).toBe('room:3');
    expect(worldName('s1', 'room:3')).toBe('s1/room:3');
    expect(worldName('s1', 'main')).toBe('s1/main');
    expect(worldName('s1', 'wb:2026-11-06')).toBe('s1/wb:2026-11-06');
  });

  it('parseWorldName đọc ngược worldName', () => {
    expect(parseWorldName('room:3')).toEqual({ worldId: '', name: 'room:3' });
    expect(parseWorldName('s1/room:3')).toEqual({ worldId: 's1', name: 'room:3' });
    for (const w of ['', 's1', 'alpha2', 'x_9']) {
      for (const n of ['main', 'arena:11', 'gw:2026-11-02~0~3', 'summit:2026-11-02']) {
        expect(parseWorldName(worldName(w, n))).toEqual({ worldId: w, name: n });
      }
    }
  });

  it('WORLD_ID_RE', () => {
    expect(WORLD_ID_RE.test('s1')).toBe(true);
    expect(WORLD_ID_RE.test('S1')).toBe(false);
    expect(WORLD_ID_RE.test('a/b')).toBe(false);
    expect(WORLD_ID_RE.test('')).toBe(false);
  });
});

describe('hàm đọc tên bỏ tiền tố cụm', () => {
  it('parseBoardName', () => {
    expect(parseBoardName('gate:43')).toEqual({ board: 'gate', period: '43', worldId: '' });
    expect(parseBoardName(worldName('s1', boardName('boss', '2026-11-06')))).toEqual({ board: 'boss', period: '2026-11-06', worldId: 's1' });
    expect(parseBoardName('s1/tower:forever')).toEqual({ board: 'tower', period: 'forever', worldId: 's1' });
    expect(parseBoardName('s1/khong:1')).toBeNull();
    expect(parseBoardName('s1/main')).toBeNull();
  });

  it('dayOfName của Boss thế giới', () => {
    expect(dayOfName(worldBossName('2026-11-06'))).toBe('2026-11-06');
    expect(dayOfName(worldName('s1', worldBossName('2026-11-06')))).toBe('2026-11-06');
    expect(() => dayOfName('s1/room:1')).toThrow();
    expect(() => dayOfName(undefined)).toThrow();
  });

  it('roomOfName của chat thế giới', () => {
    expect(roomOfName(roomName(3))).toBe(3);
    expect(roomOfName(worldRoomName('s1', 3))).toBe(3);
    expect(worldRoomName('', HUB_ROOM)).toBe('room:1');
    expect(worldRoomName('s1', HUB_ROOM)).toBe('s1/room:1');
    expect(roomOfName('s1/room:0')).toBe(0);
    expect(roomOfName('s1/x')).toBe(0);
    expect(roomOfName(undefined)).toBe(0);
  });

  it('tên bậc thang, Bang chiến, Giải Đỉnh Cao', () => {
    expect(ladderName('')).toBe(LADDER_NAME);
    expect(ladderName('s1')).toBe('s1/main');
    expect(worldName('s1', HUB_NAME)).toBe('s1/main');
    expect(worldName('s1', warName('2026-11-02~0~1'))).toBe('s1/gw:2026-11-02~0~1');
    expect(parseWorldName(worldName('s1', actorName('2026-11-02')))).toEqual({ worldId: 's1', name: 'summit:2026-11-02' });
  });
});

describe('cron theo cụm', () => {
  const content = defaultContent();
  const daily = content.economy.daily;
  const period = (board: BoardId, t: number): string => {
    const day = dayKey(t, daily);
    if (board === 'boss') return day;
    if (board === 'arena') return String(arenaSeason(day));
    return board === 'gate' ? 'w' : 'forever';
  };
  const at5 = (day: string) => Date.parse(`${day}T05:00:00+07:00`);

  it('settleJobs hai cụm: Alpha giữ khóa cũ, s1 có tiền tố', () => {
    const jobs = settleJobs(at5('2026-11-05'), { content, period, lookbackDays: 1, worlds: ['', 's1'] });
    expect(jobs.map(j => j.key)).toEqual(['wb:2026-11-04', 'board:boss:2026-11-04', 's1/wb:2026-11-04', 's1/board:boss:2026-11-04']);
    expect(jobs.map(j => j.worldId)).toEqual(['', '', 's1', 's1']);
    // Không truyền worlds: chỉ Alpha như trước đây.
    expect(settleJobs(at5('2026-11-05'), { content, period, lookbackDays: 1 }).map(j => j.key)).toEqual(['wb:2026-11-04', 'board:boss:2026-11-04']);
  });

  it('runCron gọi chốt kèm cụm, ghi mốc riêng từng cụm', async () => {
    const map = new Map<string, string>();
    const kv: CronKv = { get: async k => map.get(k) ?? null, put: async (k, v) => { map.set(k, v); } };
    const calls: string[] = [];
    const deps: CronDeps = {
      content, kv, period, lookbackDays: 1, worlds: ['', 's1'], log: () => undefined,
      settleBoard: async (b, p, w) => { calls.push(`board ${w}|${b}:${p}`); },
      settleWorldBoss: async (d, w) => { calls.push(`wb ${w}|${d}`); }
    };
    const rep = await runCron(at5('2026-11-05'), deps);
    expect(calls).toEqual(['wb |2026-11-04', 'board |boss:2026-11-04', 'wb s1|2026-11-04', 'board s1|boss:2026-11-04']);
    expect(rep.done).toHaveLength(4);
    expect(map.has(`${CRON_MARK_PREFIX}wb:2026-11-04`)).toBe(true);
    expect(map.has(`${CRON_MARK_PREFIX}s1/wb:2026-11-04`)).toBe(true);
    expect(map.has(`${CRON_MARK_PREFIX}s1/board:boss:2026-11-04`)).toBe(true);
    // Chạy lại: mọi việc đã có mốc.
    calls.length = 0;
    const again = await runCron(at5('2026-11-05'), deps);
    expect(calls).toEqual([]);
    expect(again.skipped).toHaveLength(4);
  });
});

describe('vé chat thế giới mang cụm', () => {
  it('w giữ nguyên qua ký và kiểm; vé cũ không có w vẫn nhận', async () => {
    const who = { p: 'a', n: 'A', a: '', f: '', c: '', m: 0 };
    const exp = Date.now() + 60_000;
    const t1 = await signChatTicket('k', { k: 'w', ...who, r: 2, h: 'world', e: exp, w: 's1' });
    const v1 = await verifyChatTicket('k', t1, Date.now());
    expect(v1.ok && v1.payload.k === 'w' && v1.payload.w).toBe('s1');
    const t0 = await signChatTicket('k', { k: 'w', ...who, r: 2, h: 'world', e: exp });
    const v0 = await verifyChatTicket('k', t0, Date.now());
    expect(v0.ok && v0.payload.k === 'w' && (v0.payload.w ?? '')).toBe('');
  });
});
