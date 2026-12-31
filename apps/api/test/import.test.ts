// Chuyển save local: importLocal trên PlayerCore với storage trong bộ nhớ (nhận save khi server còn mới,
// từ chối khi đã chuyển hay server có tiến độ, save rác không đổi state, giữ nhánh server làm chủ) và route POST /v1/account/import
// với PlayerActor giả (mã HTTP, trần cỡ thân, thân sai).
import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { freshState, stateHash } from '@nxt/core';
import type { ImportResponse, PlayerState } from '@nxt/core';
import { onlineAccount } from '@nxt/data';
import type { AppEnv } from '../src/env';
import { CMD_MEMORY, PlayerCore } from '../src/objects/player-core';
import type { PlayerStore, StoredCmd } from '../src/objects/player-core';
import { importLocal } from '../src/objects/import-local';
import { importRoutes } from '../src/routes/import';

class MemoryStore implements PlayerStore {
  state: string | null = null;
  cmds = new Map<string, StoredCmd>();
  loadState() { return this.state; }
  saveState(json: string) { this.state = json; }
  findCmd(cmdId: string) { return this.cmds.get(cmdId) ?? null; }
  saveCmd(cmdId: string, rec: StoredCmd) {
    this.cmds.set(cmdId, structuredClone(rec));
    while (this.cmds.size > CMD_MEMORY) this.cmds.delete(this.cmds.keys().next().value!);
  }
}

const NOW = Date.UTC(2026, 10, 20, 3);
const DAY = 86_400_000;

/** Save máy có tiến độ: qua 3 ải đầu (địch cấp 1), đội khởi đầu cấp 8, ít vàng. */
function localSave(): PlayerState {
  const s = freshState(NOW - 3 * DAY);
  for (const h of Object.values(s.heroes)) h.level = 8;
  s.campaign.cleared = 3;
  s.items['vang'] = 3000;
  return s;
}

function server(state?: PlayerState) {
  const store = new MemoryStore();
  if (state) store.state = JSON.stringify(state);
  return { store, core: new PlayerCore(store) };
}

const saved = (store: MemoryStore) => JSON.parse(store.state!) as PlayerState;

describe('importLocal', () => {
  it('server mới nhận save sạch: thay state, ghi importedAt, hash khớp', () => {
    const { store, core } = server();
    const res = importLocal(core, localSave(), NOW - 1000, NOW);
    expect(res).toMatchObject({ ok: true, flags: [] });
    const st = core.getState(NOW);
    expect(st.state.campaign.cleared).toBe(3);
    expect(st.state.items['vang']).toBe(3000);
    expect(st.state.account).toEqual({ importedAt: NOW, importFlags: [] });
    expect(res.ok && res.hash).toBe(stateHash(st.state));
    // Lưu bền: DO bị đẩy ra rồi nạp lại vẫn là save đã chuyển.
    expect(new PlayerCore(store).getState(NOW).state.campaign.cleared).toBe(3);
  });

  it('save sửa vàng 9.999.999 bị kẹp, cờ ghi vào state', () => {
    const { core } = server();
    const s = localSave();
    s.items['vang'] = 9_999_999;
    const res = importLocal(core, s, NOW, NOW);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.flags).toContain('cap:vang');
    const st = core.getState(NOW).state;
    expect(st.items['vang']).toBeLessThan(9_999_999);
    expect(st.account.importFlags).toEqual(res.flags);
  });

  it('gửi lại lần hai bị từ chối already_imported, state giữ nguyên', () => {
    const { store, core } = server();
    expect(importLocal(core, localSave(), NOW, NOW).ok).toBe(true);
    const before = store.state;
    const s = localSave();
    s.campaign.cleared = 5;
    expect(importLocal(core, s, NOW, NOW + 1000)).toMatchObject({ ok: false, code: 'already_imported' });
    expect(store.state).toBe(before);
  });

  it('server đã có tiến độ (qua ải, quay gacha, nạp) bị từ chối server_has_progress', () => {
    const cases: ((s: PlayerState) => void)[] = [
      s => { s.campaign.cleared = 1; },
      s => { s.gacha.pulls = { thuong: 1 }; },
      s => { s.entitlements.paid = 25000; }
    ];
    for (const edit of cases) {
      const base = freshState(NOW - DAY);
      edit(base);
      const { store, core } = server(base);
      core.getState(NOW);
      const before = store.state;
      expect(importLocal(core, localSave(), NOW, NOW)).toMatchObject({ ok: false, code: 'server_has_progress' });
      expect(store.state).toBe(before);
    }
  });

  it('save rác bị từ chối invalid, không đổi state, sau đó vẫn chuyển được save tốt', () => {
    const { store, core } = server();
    core.getState(NOW);
    const before = store.state;
    for (const junk of ['abc', null, { foo: 1 }, freshState(NOW)]) {
      expect(importLocal(core, junk, NOW, NOW)).toMatchObject({ ok: false, code: 'invalid' });
    }
    expect(importLocal(core, localSave(), Number.NaN, NOW)).toMatchObject({ ok: false, code: 'invalid' });
    expect(store.state).toBe(before);
    expect(importLocal(core, localSave(), NOW, NOW).ok).toBe(true);
  });

  it('nhận save v1 cũ', () => {
    const { core } = server();
    const v1 = { state: { gold: 2500, levels: { gia_cat_luong: 4 }, lineup: [{ heroId: 'gia_cat_luong', cell: 0 }], cleared: 1, lastIdleAt: NOW - DAY }, version: 1 };
    const res = importLocal(core, v1, NOW, NOW);
    expect(res.ok).toBe(true);
    const st = core.getState(NOW).state;
    expect(st.campaign.cleared).toBeGreaterThan(0);
    expect(st.items['vang']).toBe(2500);
  });

  it('giữ điều khoản đã chấp nhận, quyền lợi và thư server của state server', () => {
    const base = freshState(NOW - DAY);
    base.legal = { version: 1, at: NOW - 5000, birthYear: 2000 };
    base.mail = {
      seq: 1, delivered: ['srv:bao_tri_1'], redeemed: [],
      inbox: [{ id: 'm1', source: 'system', title: 'Bảo trì', body: 'Quà bảo trì', reward: [{ item: 'kimcuong', qty: 50 }], at: NOW - 100, expiresAt: NOW + DAY, claimed: false }]
    };
    const { core } = server(base);
    const local = localSave();
    local.mail = { seq: 4, delivered: [], redeemed: [], inbox: [] };
    const res = importLocal(core, local, NOW, NOW);
    expect(res.ok).toBe(true);
    const st = core.getState(NOW).state;
    expect(st.legal).toEqual(base.legal);
    expect(st.mail.delivered).toContain('srv:bao_tri_1');
    expect(st.mail.inbox.map(m => [m.id, m.title])).toEqual([['m5', 'Bảo trì']]);
    expect(st.mail.seq).toBe(5);
  });
});

describe('POST /v1/account/import', () => {
  function app(extra: Record<string, string> = {}) {
    const { store, core } = server();
    const env = {
      ...extra,
      PLAYER: {
        idFromName: (n: string) => n,
        get: () => ({ importLocal: async (save: unknown, savedAt: number) => importLocal(core, save, savedAt, NOW) })
      }
    };
    const a = new Hono<AppEnv>();
    a.use('*', async (c, next) => { c.set('playerId', 'p1'); await next(); });
    a.route('/v1', importRoutes);
    const post = (body: string, headers: Record<string, string> = {}) =>
      a.request('/v1/account/import', { method: 'POST', body, headers: { 'Content-Type': 'application/json', ...headers } }, env as never);
    return { store, post };
  }

  it('200 khi nhận, 409 khi gửi lại', async () => {
    const { post } = app();
    const body = JSON.stringify({ save: localSave(), savedAt: NOW });
    const r1 = await post(body);
    expect(r1.status).toBe(200);
    expect(((await r1.json()) as ImportResponse).ok).toBe(true);
    const r2 = await post(body);
    expect(r2.status).toBe(409);
    expect(await r2.json()).toMatchObject({ ok: false, code: 'already_imported', error: expect.any(String) });
  });

  it('IMPORT_LOCAL "0" đóng chuyển save: 409 already_imported, không chạm PlayerActor; "1" mở như cũ', async () => {
    const body = JSON.stringify({ save: localSave(), savedAt: NOW });
    const off = app({ IMPORT_LOCAL: '0' });
    const r = await off.post(body);
    expect(r.status).toBe(409);
    const j = (await r.json()) as ImportResponse;
    expect(j).toMatchObject({ ok: false, code: 'already_imported', error: expect.any(String) });
    expect(off.store.state).toBeNull();
    // Đóng thì kể cả thân hỏng cũng trả 409, không đọc thân.
    expect((await off.post('{oops')).status).toBe(409);
    expect((await app({ IMPORT_LOCAL: '1' }).post(body)).status).toBe(200);
  });

  it('400 khi thân không phải JSON, thiếu save hay savedAt', async () => {
    const { post } = app();
    for (const body of ['{oops', JSON.stringify([1]), JSON.stringify({ savedAt: NOW }), JSON.stringify({ save: {}, savedAt: 'x' })]) {
      const r = await post(body);
      expect(r.status, body).toBe(400);
      expect(await r.json()).toMatchObject({ ok: false, code: 'invalid' });
    }
  });

  it('413 too_large khi vượt maxBytes, không chạm PlayerActor', async () => {
    const { store, post } = app();
    const pad = 'x'.repeat(onlineAccount.import.maxBytes);
    const r = await post(JSON.stringify({ save: { ...localSave(), pad }, savedAt: NOW }));
    expect(r.status).toBe(413);
    expect(await r.json()).toMatchObject({ ok: false, code: 'too_large' });
    expect(store.state).toBeNull();
  });

  it('save dưới 64 KB chung nhưng lớn hơn vẫn qua được tới trần riêng', async () => {
    const { post } = app();
    const s = localSave();
    s.story.seen = Array.from({ length: 6000 }, (_, i) => `canh_${i}_dai_cho_du_byte`);
    const body = JSON.stringify({ save: s, savedAt: NOW });
    expect(body.length).toBeGreaterThan(64 * 1024);
    const r = await post(body);
    expect(r.status).toBe(200);
  });
});
