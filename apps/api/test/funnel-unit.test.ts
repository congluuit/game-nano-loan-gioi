// Phần thuần của phễu (funnels): đọc tham số, câu SQL Analytics Engine (lọc nhóm ở blob3 đến blob8), dựng số từ dòng
// SQL API giả, sắp bước FTUE, cohort giữ chân, bước tutorial của lệnh. Không cần workerd.
import { describe, expect, it } from 'vitest';
import type { Command } from '@nxt/core';
import { FTUE_STEPS } from '@nxt/core';
import { EVENT_SCHEMA, toDataPoint } from '../src/analytics';
import { ftueStepsOf } from '../src/funnels/actor';
import {
  FunnelNotConfigured, aeSql, buildFtueSteps, buildRetention, clampFunnelDays, parseVariant, runFunnel, sessionFunnel, watchFullFunnel
} from '../src/funnels/queries';

const NOW = Date.parse('2026-11-04T10:00:00Z');

describe('tham số', () => {
  it('days kẹp 1 đến 90, mặc định 14', () => {
    expect(clampFunnelDays(undefined)).toBe(14);
    expect(clampFunnelDays('0')).toBe(14);
    expect(clampFunnelDays('abc')).toBe(14);
    expect(clampFunnelDays('7')).toBe(7);
    expect(clampFunnelDays('500')).toBe(90);
  });

  it('variant nhận exp:, rỗng là null, ký tự lạ là bad', () => {
    expect(parseVariant(undefined)).toBeNull();
    expect(parseVariant('')).toBeNull();
    expect(parseVariant('tutorial=b')).toBe('tutorial=b');
    expect(parseVariant('exp:first_topup_price=v_2')).toBe('first_topup_price=v_2');
    expect(parseVariant('tutorial')).toBe('bad');
    expect(parseVariant("tutorial=b' OR 1=1")).toBe('bad');
    expect(parseVariant('Tutorial=b')).toBe('bad');
  });
});

describe('câu SQL Analytics Engine', () => {
  it('session có trung vị, p90 có trọng số và lọc nhóm ở mọi cột tag', () => {
    const sql = aeSql('session', 'nxt_events_dev', 7, 'tutorial=b')!;
    expect(sql).toHaveLength(3);
    for (const s of sql) {
      expect(s).toContain("blob1 = 'session_length'");
      expect(s).toContain("INTERVAL '7' DAY");
      expect(s).toContain("blob3 = 'exp:tutorial=b' OR blob4 = 'exp:tutorial=b'");
      expect(s).toContain("blob8 = 'exp:tutorial=b'");
      expect(s).toContain('quantileExactWeighted(0.5)(double1, _sample_interval)');
    }
    expect(aeSql('session', 'nxt_events_dev', 7, null)![0]).not.toContain('exp:');
  });

  it('watch_full đọc cả bỏ qua và xem hết; dataset sai hoặc phễu D1 trả null', () => {
    expect(aeSql('watch_full', 'ds', 14, null)![0]).toContain("blob1 IN ('battle_skip', 'battle_watch_full')");
    expect(aeSql('watch_full', 'ds; DROP', 14, null)).toBeNull();
    expect(aeSql('ftue', 'ds', 14, null)).toBeNull();
    expect(() => aeSql('session', 'ds', 14, "x=y' OR 1")).toThrow();
  });

  it('tag nhóm gắn sau tag của sự kiện thì rơi vào blob4 trở đi', () => {
    const p = toDataPoint({ name: 'session_length', tags: ['web', 'exp:tutorial=b'], values: [120] }, 'client');
    expect(p.blobs).toEqual(['session_length', 'client', 'web', 'exp:tutorial=b', '', '', '', '', '']);
    expect(EVENT_SCHEMA.session_length.tags).toEqual(['platform']);
  });
});

describe('dựng số từ SQL API', () => {
  it('session: tổng, chuỗi đủ ngày, theo nền tảng', async () => {
    const run = async (sql: string) => {
      if (sql.includes('GROUP BY day')) return [{ day: '2026-11-03', n: 40, med: 300, p90: 1200.44 }];
      if (sql.includes('GROUP BY platform')) return [{ platform: 'web', n: 30, med: 280, p90: 1100 }, { platform: 'android', n: 10, med: 400, p90: 1500 }];
      return [{ n: '40', mean: 512.345, med: 300, p90: 1200 }];
    };
    const s = await sessionFunnel(run, 'ds', 3, null, NOW);
    expect(s.overall).toEqual({ sessions: 40, median: 300, p90: 1200, mean: 512.3 });
    expect(s.daily).toEqual([
      { day: '2026-11-02', sessions: 0, median: 0, p90: 0 },
      { day: '2026-11-03', sessions: 40, median: 300, p90: 1200.4 },
      { day: '2026-11-04', sessions: 0, median: 0, p90: 0 }
    ]);
    expect(s.byPlatform.map(p => p.platform)).toEqual(['web', 'android']);
  });

  it('watch_full: tỷ lệ xem hết và phần trăm thời lượng đã xem theo chế độ', async () => {
    const run = async (sql: string) => sql.includes('GROUP BY mode')
      ? [
          { mode: 'campaign', ev: 'battle_skip', n: 30, a: 150, b: 900 },
          { mode: 'campaign', ev: 'battle_watch_full', n: 10, a: 300, b: 0 },
          { mode: 'arena', ev: 'battle_watch_full', n: 5, a: 200, b: 0 }
        ]
      : [{ day: '2026-11-04', ev: 'battle_skip', n: 30 }, { day: '2026-11-04', ev: 'battle_watch_full', n: 15 }];
    const w = await watchFullFunnel(run, 'ds', 2, 'tutorial=b', NOW);
    expect(w.variant).toBe('tutorial=b');
    expect(w.modes).toEqual([
      { mode: 'campaign', full: 10, skip: 30, rate: 25, watchedPct: 37.5 },
      { mode: 'arena', full: 5, skip: 0, rate: 100, watchedPct: 100 }
    ]);
    expect(w.daily).toEqual([
      { day: '2026-11-03', full: 0, skip: 0, rate: 0 },
      { day: '2026-11-04', full: 15, skip: 30, rate: 33.3 }
    ]);
  });

  it('thiếu cấu hình Analytics Engine thì FunnelNotConfigured', async () => {
    await expect(runFunnel('session', 7, null, { db: {} as D1Database, now: NOW })).rejects.toBeInstanceOf(FunnelNotConfigured);
  });
});

describe('FTUE và giữ chân', () => {
  it('bước biết theo thứ tự tutorial (thiếu thì 0), bước lạ theo thời gian, done cuối', () => {
    const rows = buildFtueSteps(10, [
      { step: 'done', n: 2, dt: 3_600_000 },
      { step: 'b_late', n: 3, dt: 900_000 },
      { step: 'b_early', n: 4, dt: 60_000 },
      { step: 'pin_demo', n: 6, dt: 120_000 },
      { step: 'ad_open', n: 8, dt: 30_000 }
    ]);
    // Bước biết 0 người nằm trước bước có người là bị bỏ qua (biến thể rút gọn): ẩn.
    expect(rows.map(r => r.step)).toEqual(['ad_open', 'pin_demo', 'b_early', 'b_late', 'done']);
    expect(rows[0]).toEqual({ step: 'ad_open', players: 8, pctOfStart: 80, dropFromPrev: 20, avgMinutes: 0.5 });
    expect(rows[1]).toEqual({ step: 'pin_demo', players: 6, pctOfStart: 60, dropFromPrev: 25, avgMinutes: 2 });
    expect(rows[2]).toEqual({ step: 'b_early', players: 4, pctOfStart: 40, dropFromPrev: 33.3, avgMinutes: 1 });
  });

  it('bước 0 người ở đuôi vẫn hiện để thấy chỗ đứt, sau bước 0 không chia cho 0', () => {
    const rows = buildFtueSteps(10, [{ step: 'ad_open', n: 5, dt: 0 }]);
    expect(rows.map(r => r.step)).toEqual([...FTUE_STEPS, 'done']);
    expect(rows[1]).toEqual({ step: 'pin_demo', players: 0, pctOfStart: 0, dropFromPrev: 100, avgMinutes: null });
    expect(rows[2]!.dropFromPrev).toBe(0);
  });

  it('cohort: ô tương lai null, ô hôm nay hiện nhưng không vào trung bình', () => {
    const r = buildRetention([
      { day: '2026-11-01', size: 10, r1: 5, r3: 2, r7: 0 },
      { day: '2026-11-03', size: 4, r1: 1, r3: 0, r7: 0 }
    ], [1, 3, 7], NOW);
    expect(r.cohorts).toEqual([
      { day: '2026-11-01', size: 10, retained: [50, 20, null] },
      { day: '2026-11-03', size: 4, retained: [25, null, null] }
    ]);
    expect(r.average).toEqual([50, null, null]);
    expect(r.averageBase).toEqual([10, 0, 0]);
  });

  it('bước của lệnh set_tutorial_step', () => {
    expect(ftueStepsOf({ kind: 'set_tutorial_step', step: 'ad_open' })).toEqual(['ad_open']);
    expect(ftueStepsOf({ kind: 'set_tutorial_step', step: null, done: true })).toEqual(['done']);
    expect(ftueStepsOf({ kind: 'set_tutorial_step', step: 'x'.repeat(65) })).toEqual([]);
    expect(ftueStepsOf({ kind: 'daily_reset' } as Command)).toEqual([]);
    expect(ftueStepsOf(null)).toEqual([]);
  });
});
