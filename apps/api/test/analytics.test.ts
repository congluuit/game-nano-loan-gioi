// Analytics Engine: quy ước cột của toDataPoint, track với binding giả, sự kiện server từ kết quả lệnh,
// session_day một lần mỗi ngày (bảng SQLite giả), hook không làm gì khi thiếu binding, câu SQL của truy vấn đặt sẵn,
// runMetrics dựng chuỗi đủ ngày và bảng, route metrics trả 503 khi chưa có token.
import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { CmdResult, Command, PlayerState } from '@nxt/core';
import type { AppEnv } from '../src/env';
import { CLIENT_EVENT_NAMES, EVENT_NAMES, EVENT_SCHEMA, toDataPoint, track } from '../src/analytics';
import { analyticsHook, noteSessionDay, serverEventsOf } from '../src/objects/hooks/analytics';
import type { HookEnv } from '../src/objects/hooks/types';
import {
  METRIC_NAMES, adminMetricsRoutes, buildSql, clampDays, dayRange, runMetrics, sqlApiRunner
} from '../src/routes/admin-metrics';

const fakeDataset = () => {
  const points: AnalyticsEngineDataPoint[] = [];
  return { points, writeDataPoint: (p?: AnalyticsEngineDataPoint) => void points.push(p ?? {}) };
};

/** SqlStorage giả đủ cho bảng analytics_mark (một khóa). */
const fakeSql = () => {
  const kv = new Map<string, string>();
  return {
    exec(q: string, ...args: unknown[]) {
      let rows: Array<{ v: string }> = [];
      if (q.startsWith('SELECT')) rows = kv.has('day') ? [{ v: kv.get('day')! }] : [];
      else if (q.startsWith('INSERT')) kv.set('day', String(args[0]));
      return { toArray: () => rows };
    }
  } as unknown as SqlStorage;
};

const hookEnv = (ds: ReturnType<typeof fakeDataset> | undefined, now: number, sql = fakeSql()): HookEnv =>
  ({ env: { ANALYTICS: ds } as unknown as HookEnv['env'], playerId: 'p1', serverId: 'alpha', worldId: '', sql, now });

const state = (createdAt: number) => ({ profile: { createdAt } }) as unknown as PlayerState;
const empty: CmdResult = { reward: [], cost: [] };

describe('quy ước cột', () => {
  it('index1 là playerId, blob1 tên, blob2 nguồn, rồi tags (đệm đủ 6 cột), blob9 máy chủ và doubles theo thứ tự', () => {
    const p = toDataPoint({ name: 'gacha', playerId: 'u1', tags: ['thuong', 'gem'], values: [10, 1, 3], serverId: 's1' }, 'server');
    expect(p).toEqual({ indexes: ['u1'], blobs: ['gacha', 'server', 'thuong', 'gem', '', '', '', '', 's1'], doubles: [10, 1, 3] });
    expect(toDataPoint({ name: 'gacha', tags: ['a'] }, 'client').blobs![8]).toBe('');
  });
  it('thiếu playerId là anon, cắt tag dài, số lạ thành 0', () => {
    const p = toDataPoint({ name: 'clip_export', tags: ['x'.repeat(200)], values: [NaN, Infinity, 2] }, 'client');
    expect(p.indexes).toEqual(['anon']);
    expect((p.blobs![2] as string).length).toBe(64);
    expect(p.doubles).toEqual([0, 0, 2]);
  });
  it('mỗi sự kiện khai đủ nguồn, client chỉ gồm sự kiện client', () => {
    expect(EVENT_NAMES.length).toBeGreaterThan(5);
    for (const n of CLIENT_EVENT_NAMES) expect(EVENT_SCHEMA[n].source).toBe('client');
    expect(CLIENT_EVENT_NAMES).toEqual(['battle_skip', 'battle_watch_full', 'clip_export', 'session_length']);
  });
  it('track ghi vào binding, thiếu binding thì bỏ, binding ném lỗi không lan ra', () => {
    const ds = fakeDataset();
    track({ ANALYTICS: ds as unknown as AnalyticsEngineDataset }, { name: 'stage_clear', playerId: 'a', tags: ['1'], values: [5] });
    expect(ds.points).toHaveLength(1);
    expect(() => track({}, { name: 'stage_clear' })).not.toThrow();
    const bad = { writeDataPoint: () => { throw new Error('hỏng'); } } as unknown as AnalyticsEngineDataset;
    expect(() => track({ ANALYTICS: bad }, { name: 'stage_clear' })).not.toThrow();
  });
});

describe('hook server', () => {
  it('qua ải và nạp đọc từ result.events, gacha đếm SSR', () => {
    const res: CmdResult = {
      ...empty,
      events: [
        { type: 'stage_cleared', n: 1, tags: { stage: 12, first: true, chapter: 2, boss: false } },
        { type: 'product_bought', n: 1, tags: { product: 'gem_60', price: 22000, kind: 'gem' } }
      ],
      meta: { first: true }
    };
    expect(serverEventsOf({ kind: 'win_stage', stage: 12 } as Command, res)).toEqual([
      { name: 'stage_clear', tags: ['1', '2'], values: [12] },
      { name: 'purchase', tags: ['gem_60', 'gem', '1'], values: [22000] }
    ]);
    const pulls = ['SSR', 'R', 'SR', 'R', 'SSR'].map(r => ({ heroId: 'h', rarity: r, isNew: false, shards: 0, featured: false }));
    const g = serverEventsOf({ kind: 'gacha_pull', banner: 'thuong', count: 10, pay: 'ticket' } as Command, { ...empty, gacha: pulls as CmdResult['gacha'] });
    expect(g).toEqual([{ name: 'gacha', tags: ['thuong', 'ticket'], values: [5, 2, 1] }]);
  });

  it('session_day một lần mỗi ngày UTC, kèm số ngày từ lúc tạo', () => {
    const ds = fakeDataset();
    const sql = fakeSql();
    const day0 = Date.UTC(2026, 10, 4, 3);
    expect(noteSessionDay(hookEnv(ds, day0, sql), state(day0 - 3 * 86_400_000), 'state')).toBe(true);
    expect(noteSessionDay(hookEnv(ds, day0 + 3_600_000, sql), state(0), 'cmd')).toBe(false);
    expect(noteSessionDay(hookEnv(ds, day0 + 86_400_000, sql), state(day0), 'cmd')).toBe(true);
    expect(ds.points.map(p => [p.blobs![0], p.blobs![2], p.doubles![0]])).toEqual([['session_day', 'state', 3], ['session_day', 'cmd', 1]]);
  });

  it('publish ghi session_day và sự kiện; reject ghi battle_reject chỉ với lệnh trận', async () => {
    const ds = fakeDataset();
    const h = hookEnv(ds, Date.UTC(2026, 10, 4));
    const res: CmdResult = { ...empty, events: [{ type: 'stage_cleared', n: 1, tags: { stage: 3, first: false, chapter: 1 } }] };
    await analyticsHook.publish!({ kind: 'win_stage', stage: 3 } as Command, state(0), state(0), res, h);
    await analyticsHook.reject!({ kind: 'submit_battle' } as unknown as Command, state(0), 'Kết quả trận lệch', h);
    await analyticsHook.reject!({ kind: 'level_up' } as unknown as Command, state(0), 'Thiếu vàng', h);
    expect(ds.points.map(p => p.blobs![0])).toEqual(['session_day', 'stage_clear', 'battle_reject']);
    expect(ds.points[2]!.blobs).toEqual(['battle_reject', 'server', 'submit_battle', 'Kết quả trận lệch', '', '', '', '', 'alpha']);
  });

  it('thiếu binding thì không chạm SQL', async () => {
    const sql = { exec: () => { throw new Error('không được gọi'); } } as unknown as SqlStorage;
    const h = hookEnv(undefined, Date.now(), sql);
    await expect(analyticsHook.publish!({ kind: 'win_stage', stage: 1 } as Command, state(0), state(0), empty, h)).resolves.toBeUndefined();
    expect(noteSessionDay(h, null, 'state')).toBe(false);
  });
});

describe('truy vấn số liệu', () => {
  it('days kẹp 1 đến 90, mặc định 14', () => {
    expect(clampDays(undefined)).toBe(14);
    expect(clampDays('0')).toBe(14);
    expect(clampDays('abc')).toBe(14);
    expect(clampDays('7')).toBe(7);
    expect(clampDays('999')).toBe(90);
  });
  it('dayRange đủ ngày, cũ trước, kết thúc hôm nay', () => {
    expect(dayRange(3, Date.UTC(2026, 10, 4, 23))).toEqual(['2026-11-02', '2026-11-03', '2026-11-04']);
  });
  it('SQL dùng dataset, khoảng ngày, SUM(_sample_interval) và đúng cột', () => {
    for (const q of METRIC_NAMES) {
      const sqls = buildSql(q, 30, 'nxt_events_dev')!;
      expect(sqls.length).toBeGreaterThan(0);
      for (const s of sqls) {
        expect(s).toContain('FROM nxt_events_dev');
        expect(s).toContain("timestamp > NOW() - INTERVAL '30' DAY");
        expect(s).toContain('_sample_interval');
        expect(s).not.toContain('COUNT(');
      }
    }
    expect(buildSql('dau', 7, 'ds')![0]).toBe(
      "SELECT formatDateTime(timestamp, '%Y-%m-%d') AS day, SUM(_sample_interval) AS v FROM ds WHERE timestamp > NOW() - INTERVAL '7' DAY AND blob1 = 'session_day' GROUP BY day ORDER BY day ASC"
    );
    expect(buildSql('stage_funnel', 7, 'ds')![0]).toContain("blob1 = 'stage_clear' AND blob3 = '1'");
    expect(buildSql('gacha', 7, 'ds')![1]).toContain('SUM(_sample_interval * double2)');
    expect(buildSql('purchase', 7, 'ds')![1]).toContain("blob5 = '1'");
  });
  it('tên lạ hoặc dataset có ký tự lạ thì null', () => {
    expect(buildSql('drop', 7, 'ds')).toBeNull();
    expect(buildSql('dau', 7, 'ds; DROP')).toBeNull();
    expect(buildSql('toString', 7, 'ds')).toBeNull();
  });

  it('runMetrics lấp ngày trống bằng 0, đổi giây ra phút, tính tỉ lệ và bảng', async () => {
    const now = Date.UTC(2026, 10, 4, 12);
    const session = await runMetrics('session', 3, 'ds', async sql =>
      sql.includes('double1) / SUM') ? [{ day: '2026-11-04', v: 600 }] : [{ day: '2026-11-03', v: '42' }], now);
    expect(session!.series).toEqual([
      { name: 'Số phiên', points: [{ day: '2026-11-02', value: 0 }, { day: '2026-11-03', value: 42 }, { day: '2026-11-04', value: 0 }] },
      { name: 'Phiên trung bình (phút)', points: [{ day: '2026-11-02', value: 0 }, { day: '2026-11-03', value: 0 }, { day: '2026-11-04', value: 10 }] }
    ]);
    const skip = await runMetrics('skip_rate', 1, 'ds', async sql => {
      if (sql.includes('GROUP BY mode')) return [
        { mode: 'campaign', ev: 'battle_skip', v: 30 }, { mode: 'campaign', ev: 'battle_watch_full', v: 10 },
        { mode: 'arena', ev: 'battle_watch_full', v: 5 }
      ];
      return [{ day: '2026-11-04', v: sql.includes("'battle_skip'") ? 3 : 1 }];
    }, now);
    expect(skip!.series.map(s => [s.name, s.points[0]!.value])).toEqual([['Bỏ qua', 3], ['Xem hết', 1], ['Tỉ lệ bỏ qua (%)', 75]]);
    expect(skip!.table!.rows).toEqual([['campaign', 30, 10, 75], ['arena', 0, 5, 0]]);
    const funnel = await runMetrics('stage_funnel', 7, 'ds', async () => [{ stage: 1, v: 200 }, { stage: 2, v: '150' }], now);
    expect(funnel!.table!.rows).toEqual([[1, 200, 100], [2, 150, 75]]);
  });

  it('sqlApiRunner gọi đúng URL, Bearer, thân là SQL; lỗi API thành SqlApiError', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const ok = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ meta: [], data: [{ day: '2026-11-04', v: '5' }], rows: 1 }));
    }) as unknown as typeof fetch;
    const run = sqlApiRunner({ CF_ACCOUNT_ID: 'acc1', CF_ANALYTICS_TOKEN: 'tok' }, ok);
    expect(await run('SELECT 1')).toEqual([{ day: '2026-11-04', v: '5' }]);
    expect(calls[0]!.url).toBe('https://api.cloudflare.com/client/v4/accounts/acc1/analytics_engine/sql');
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(calls[0]!.init.body).toBe('SELECT 1 FORMAT JSON');
    const bad = (async () => new Response('Authentication error', { status: 403 })) as unknown as typeof fetch;
    await expect(sqlApiRunner({ CF_ACCOUNT_ID: 'a', CF_ANALYTICS_TOKEN: 't' }, bad)('SELECT 1')).rejects.toThrow(/SQL API 403/);
  });

  it('route: tên lạ 404, thiếu token 503 kèm hướng dẫn', async () => {
    const app = new Hono<AppEnv>().route('/v1', adminMetricsRoutes);
    const env = { CF_ACCOUNT_ID: '', ANALYTICS_DATASET: 'nxt_events_dev' };
    const r404 = await app.request('/v1/admin/metrics/xyz', {}, env);
    expect(r404.status).toBe(404);
    const r503 = await app.request('/v1/admin/metrics/dau', {}, env);
    expect(r503.status).toBe(503);
    expect(((await r503.json()) as { error: string }).error).toContain('CF_ANALYTICS_TOKEN');
  });
});
