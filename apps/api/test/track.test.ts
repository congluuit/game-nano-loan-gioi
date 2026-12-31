// POST /v1/track: kiểm lô (cỡ, tên trong danh sách cho phép, tags và values), ghi vào binding giả với nguồn
// client, không phiên thì dùng anon, phiên dev (X-Dev-Player) thì gắn playerId, JSON hỏng 400, quá cỡ 413, text/plain nhận.
import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { AppEnv } from '../src/env';
import { MAX_BATCH, MAX_BODY, parseTrackBody, trackRoutes } from '../src/routes/track';

const fakeDataset = () => {
  const points: AnalyticsEngineDataPoint[] = [];
  return { points, writeDataPoint: (p?: AnalyticsEngineDataPoint) => void points.push(p ?? {}) };
};

const app = new Hono<AppEnv>().route('/v1', trackRoutes);
const post = (body: string, env: object, headers: Record<string, string> = {}) =>
  app.request('/v1/track', { method: 'POST', body, headers: { 'Content-Type': 'text/plain', ...headers } }, env);

describe('parseTrackBody', () => {
  it('nhận sự kiện client, bỏ sự kiện server và tên lạ', () => {
    const r = parseTrackBody({
      anon: 'abcdefgh1234',
      events: [
        { name: 'battle_skip', tags: ['campaign'], values: [3.5, 20, 12] },
        { name: 'stage_clear', values: [1] },
        { name: 'hack' },
        { name: 'clip_export' }
      ]
    });
    expect(r).toEqual({
      anon: 'abcdefgh1234', dropped: 2,
      events: [{ name: 'battle_skip', tags: ['campaign'], values: [3.5, 20, 12] }, { name: 'clip_export', tags: [], values: [] }]
    });
  });
  it('tags hay values sai kiểu, quá dài hay quá nhiều thì bỏ sự kiện đó', () => {
    const r = parseTrackBody({
      events: [
        { name: 'battle_skip', tags: [1] },
        { name: 'battle_skip', tags: ['x'.repeat(65)] },
        { name: 'battle_skip', values: ['1'] },
        { name: 'battle_skip', values: [1, 2, 3, 4, 5, 6, 7] },
        { name: 'battle_skip', values: [null] }
      ]
    });
    expect(typeof r === 'object' && r.dropped).toBe(5);
  });
  it('anon sai khuôn bị bỏ, sai khuôn cả lô trả câu lỗi', () => {
    expect((parseTrackBody({ events: [], anon: 'x y' }) as { anon: unknown }).anon).toBeNull();
    expect(typeof parseTrackBody(null)).toBe('string');
    expect(typeof parseTrackBody({ events: 'a' })).toBe('string');
    expect(parseTrackBody({ events: Array(MAX_BATCH + 1).fill({ name: 'clip_export' }) })).toMatch(/Tối đa/);
  });
});

describe('POST /v1/track', () => {
  it('ghi lô với nguồn client và index anon:<id>', async () => {
    const ds = fakeDataset();
    const res = await post(JSON.stringify({ anon: 'install_ABC123', events: [{ name: 'battle_watch_full', tags: ['tower'], values: [31, 5] }, { name: 'nope' }] }), { ANALYTICS: ds });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, accepted: 1, dropped: 1 });
    expect(ds.points).toEqual([{ indexes: ['anon:install_ABC123'], blobs: ['battle_watch_full', 'client', 'tower', '', '', '', '', '', ''], doubles: [31, 5] }]);
  });
  it('phiên dev gắn playerId thật, không tin anon', async () => {
    const ds = fakeDataset();
    await post(JSON.stringify({ anon: 'install_ABC123', events: [{ name: 'clip_export', tags: ['webm', 'share'], values: [9] }] }),
      { ANALYTICS: ds, ENV_NAME: 'dev' }, { 'X-Dev-Player': 'p7' });
    expect(ds.points[0]!.indexes).toEqual(['dev_p7']);
    expect(ds.points[0]!.blobs![8]).toBe('alpha');
  });
  it('không có anon và phiên thì index anon; thiếu binding vẫn trả ok', async () => {
    const ds = fakeDataset();
    await post(JSON.stringify({ events: [{ name: 'session_length', tags: ['web'], values: [120] }] }), { ANALYTICS: ds });
    expect(ds.points[0]!.indexes).toEqual(['anon']);
    const r = await post(JSON.stringify({ events: [{ name: 'session_length' }] }), {});
    expect(r.status).toBe(200);
  });
  it('JSON hỏng 400, quá lô 400, quá cỡ 413', async () => {
    expect((await post('{', {})).status).toBe(400);
    expect((await post(JSON.stringify({ events: Array(MAX_BATCH + 1).fill({ name: 'clip_export' }) }), {})).status).toBe(400);
    expect((await post(JSON.stringify({ events: [], pad: 'x'.repeat(MAX_BODY) }), {})).status).toBe(413);
  });
  it('giới hạn tần suất theo IP qua RL_READ', async () => {
    const env = { RL_READ: { limit: async () => ({ success: false }) } };
    expect((await post(JSON.stringify({ events: [] }), env)).status).toBe(429);
  });
});
