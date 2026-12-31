// Trong workerd thật: bốn route PUT /v1/admin/live/release, PUT /v1/admin/live/patches, POST /v1/admin/live/review,
// GET /v1/admin/live/upcoming cần đăng nhập admin, kiểm thân, lượt đã chạy bị từ chối, ghi admin_audit (live_release, live_patch,
// live_review). Giờ thật nên lượt lấy từ dữ liệu theo Date.now() (lễ sắp tới, lượt tuần đang chạy).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestHarness } from 'wrangler';
import { activeEvents, defaultContent } from '@nxt/core';
import type { AdminAuditRow, LiveConfig } from '@nxt/core';
import { client, startAdminHarness } from './admin-harness';

let server: TestHarness;
let api: ReturnType<typeof client>;
const content = defaultContent();

beforeAll(async () => {
  server = await startAdminHarness('nxt-live-review-test');
  api = client(server);
}, 90_000);

afterAll(async () => { await server?.close(); });

/** Bản lễ có quà đăng nhập bắt đầu sau ít nhất một ngày nữa. */
const future = content.events.events
  .filter(e => e.holiday && e.start && e.login?.length && Date.parse(e.start) > Date.now() + 86_400_000)
  .sort((a, b) => Date.parse(a.start!) - Date.parse(b.start!))[0]!;
/** Lượt tuần đang chạy (đã bắt đầu). */
const running = activeEvents(Date.now(), content).find(r => r.run.includes('@') && (r.def.repeat === 'weekly' || content.events.weekly.rotation.includes(r.def.id)))!;
const loginPatch = (n: number) => ({ login: Array.from({ length: n }, () => [{ item: 'vang', qty: 777 }]) });

const auditRows = async (action: string) => (await api.admin('GET', `/audit?action=${action}`)).body.rows as AdminAuditRow[];

describe('quyền', () => {
  it('không token thì 401 ở cả bốn route', async () => {
    expect((await api.call('PUT', '/v1/admin/live/release', { release: {} })).status).toBe(401);
    expect((await api.call('PUT', '/v1/admin/live/patches', { run: 'x', patch: null })).status).toBe(401);
    expect((await api.call('POST', '/v1/admin/live/review', { key: 'x' })).status).toBe(401);
    expect((await api.call('GET', '/v1/admin/live/upcoming')).status).toBe(401);
    expect((await api.call('GET', '/v1/admin/live/upcoming', undefined, { 'X-Admin-Token': 'sai' })).status).toBe(401);
  });
});

describe('route live', () => {
  it('PUT /live/release ghi, audit live_release, /v1/live thấy; khóa lạ 400', async () => {
    const r = await api.admin('PUT', '/live/release', { release: { 'hero:ong_tao': '2027-01-20T05:00:00+07:00' } });
    expect(r.status).toBe(200);
    expect((r.body as LiveConfig).events?.release).toEqual({ 'hero:ong_tao': '2027-01-20T05:00:00+07:00' });
    expect(((await api.call('GET', '/v1/live')).body as LiveConfig).events?.release?.['hero:ong_tao']).toBe('2027-01-20T05:00:00+07:00');
    expect((await auditRows('live_release'))[0]).toMatchObject({ actor: 'dev', target: 'hero:ong_tao' });
    const bad = await api.admin('PUT', '/live/release', { release: { 'hero:khong_co': '2027-01-20T05:00:00+07:00' } });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/Không có tướng/);
  });

  it('PUT /live/patches: lượt chưa chạy ghi được (audit live_patch), lượt đang chạy 400', async () => {
    expect(future).toBeDefined();
    const ok = await api.admin('PUT', '/live/patches', { run: future.id, patch: loginPatch(future.login!.length) });
    expect(ok.status).toBe(200);
    expect((ok.body as LiveConfig).events?.patches?.[future.id]?.login?.[0]).toEqual([{ item: 'vang', qty: 777 }]);
    expect((await auditRows('live_patch'))[0]).toMatchObject({ actor: 'dev', target: future.id });
    expect(running).toBeDefined();
    const late = await api.admin('PUT', '/live/patches', { run: running.run, patch: loginPatch(1) });
    expect(late.status).toBe(400);
    expect(late.body.error).toMatch(/đã bắt đầu/);
    expect((await api.admin('PUT', '/live/patches', { run: future.id, patch: { start: 'x' } })).status).toBe(400);
  });

  it('POST /live/review ghi người soát, audit live_review; GET /live/upcoming trả danh sách', async () => {
    const r = await api.admin('POST', '/live/review', { key: future.id });
    expect(r.status).toBe(200);
    expect((r.body as LiveConfig).events?.reviews?.[future.id]?.by).toBe('dev');
    expect(((await api.call('GET', '/v1/live')).body as LiveConfig).events?.reviews).toBeUndefined();
    expect((await auditRows('live_review'))[0]).toMatchObject({ actor: 'dev', target: future.id });
    expect((await api.admin('POST', '/live/review', { key: 'khong_co_su_kien' })).status).toBe(400);
    const up = await api.admin('GET', '/live/upcoming?days=7');
    expect(up.status).toBe(200);
    expect(up.body.days).toBe(7);
    expect(Array.isArray(up.body.items)).toBe(true);
    expect((await api.admin('GET', '/live/upcoming?days=99')).status).toBe(400);
  });
});
