// Chuyển save local (net/import.ts): bản chụp giữ save máy dù sync đã đè 'nxt-save', gửi một lần rồi nhớ, thử lại khi mất mạng,
// dừng khi server chưa có route, đăng nhập lại khi 401, save trống không gửi; postImport đọc mã lỗi của server.
import { describe, expect, it } from 'vitest';
import { freshState } from '@nxt/core';
import type { ImportBody, ImportResponse, PlayerState } from '@nxt/core';
import type { Session } from './api';
import { IMPORT_DONE_KEY, IMPORT_SAVE_KEY, SAVE_KEY, TempError, importMessage, postImport, runImport, snapshotLocalSave } from './import';
import type { ImportDeps } from './import';

const T0 = Date.UTC(2026, 10, 20, 3);

class MemStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
}

/** 'nxt-save' như zustand persist của store ghi. */
const persisted = (state: PlayerState) => JSON.stringify({ state: { state, lastSeenPower: null, powerMarks: [] }, version: state.v });

function progressSave(): PlayerState {
  const s = freshState(T0 - 86_400_000);
  for (const h of Object.values(s.heroes)) h.level = 8;
  s.campaign.cleared = 3;
  s.items['vang'] = 3000;
  return s;
}

const SESSION: Session = { token: 't1', expiresAt: T0 + 86_400_000, playerId: 'p1' };

function setup(post: (s: Session, b: ImportBody) => Promise<ImportResponse>, opts: Partial<ImportDeps> = {}) {
  const storage = new MemStorage();
  const sent: ImportBody[] = [];
  const waits: number[] = [];
  const deps: ImportDeps = {
    enabled: () => true,
    storage,
    session: async () => SESSION,
    relogin: async () => ({ ...SESSION, token: 't2' }),
    post: async (s, b) => { sent.push(b); return post(s, b); },
    now: () => T0,
    wait: async ms => { waits.push(ms); },
    ...opts
  };
  return { storage, sent, waits, deps };
}

const OK: ImportResponse = { ok: true, flags: [], hash: 'h' };

describe('runImport', () => {
  it('gửi bản chụp dù sync đã đè nxt-save bằng state server mới, xong thì không gửi lại', async () => {
    const { storage, sent, deps } = setup(async () => OK);
    storage.setItem(SAVE_KEY, persisted(progressSave()));
    expect(snapshotLocalSave(storage, T0 - 5000)).toBe(true);
    storage.setItem(SAVE_KEY, persisted(freshState(T0))); // sync thay state store bằng state server
    expect(await runImport(deps)).toEqual(OK);
    expect(sent).toHaveLength(1);
    const body = sent[0]!;
    expect(body.savedAt).toBe(T0 - 5000);
    expect((body.save as { state: { state: PlayerState } }).state.state.campaign.cleared).toBe(3);
    expect(storage.getItem(IMPORT_SAVE_KEY)).toBeNull();
    expect(JSON.parse(storage.getItem(IMPORT_DONE_KEY)!)).toMatchObject({ code: 'ok' });
    // Lần mở sau: không chụp, không gửi.
    expect(snapshotLocalSave(storage, T0)).toBe(false);
    expect(await runImport(deps)).toBeNull();
    expect(sent).toHaveLength(1);
  });

  it('mất mạng thì chờ và thử lại tới khi server trả lời', async () => {
    let n = 0;
    const { storage, sent, waits, deps } = setup(async () => {
      if (++n < 3) throw new TempError('mất mạng');
      return OK;
    });
    storage.setItem(SAVE_KEY, persisted(progressSave()));
    expect(await runImport(deps)).toEqual(OK);
    expect(sent).toHaveLength(3);
    expect(waits).toEqual([1000, 2000]);
  });

  it('server từ chối dứt khoát (đã có tiến độ, đã chuyển) thì ghi xong, trả kết quả để báo', async () => {
    for (const code of ['server_has_progress', 'already_imported'] as const) {
      const res: ImportResponse = { ok: false, error: 'x', code };
      const { storage, sent, deps } = setup(async () => res);
      storage.setItem(SAVE_KEY, persisted(progressSave()));
      expect(await runImport(deps)).toEqual(res);
      expect(storage.getItem(IMPORT_SAVE_KEY)).toBeNull();
      expect(await runImport(deps)).toBeNull();
      expect(sent).toHaveLength(1);
    }
  });

  it('save trống, rác hay không có save thì không gửi, không báo', async () => {
    for (const raw of [persisted(freshState(T0)), '{hỏng', null]) {
      const { storage, sent, deps } = setup(async () => OK);
      if (raw !== null) storage.setItem(SAVE_KEY, raw);
      expect(await runImport(deps)).toBeNull();
      expect(sent).toHaveLength(0);
      expect(storage.getItem(IMPORT_DONE_KEY)).not.toBeNull();
    }
  });

  it('không có backend thì không chụp, không gửi', async () => {
    const { storage, sent, deps } = setup(async () => OK, { enabled: () => false });
    storage.setItem(SAVE_KEY, persisted(progressSave()));
    expect(await runImport(deps)).toBeNull();
    expect(sent).toHaveLength(0);
    expect(storage.getItem(IMPORT_SAVE_KEY)).toBeNull();
  });

  it('server chưa có route (501) thì thôi ngay, giữ bản chụp cho lần sau', async () => {
    const { storage, sent, deps } = setup(async () => { throw new TempError('chưa làm', 501); });
    storage.setItem(SAVE_KEY, persisted(progressSave()));
    expect(await runImport(deps)).toBeNull();
    expect(sent).toHaveLength(1);
    expect(storage.getItem(IMPORT_SAVE_KEY)).not.toBeNull();
    expect(storage.getItem(IMPORT_DONE_KEY)).toBeNull();
  });

  it('server lỗi 5 lần liền thì thôi trong lần mở này', async () => {
    const { storage, sent, deps } = setup(async () => { throw new TempError('quá tải', 503); });
    storage.setItem(SAVE_KEY, persisted(progressSave()));
    expect(await runImport(deps)).toBeNull();
    expect(sent).toHaveLength(5);
    expect(storage.getItem(IMPORT_SAVE_KEY)).not.toBeNull();
  });

  it('401 thì đăng nhập lại một lần rồi gửi bằng phiên mới', async () => {
    const tokens: string[] = [];
    const { storage, deps } = setup(async s => {
      tokens.push(s.token);
      if (s.token === 't1') throw new TempError('hết phiên', 401);
      return OK;
    });
    storage.setItem(SAVE_KEY, persisted(progressSave()));
    expect(await runImport(deps)).toEqual(OK);
    expect(tokens).toEqual(['t1', 't2']);
  });
});

describe('postImport', () => {
  const body: ImportBody = { save: {}, savedAt: T0 };
  const reply = (status: number, data: unknown) => async () => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

  it('đọc kết quả nhận và mã từ chối của server', async () => {
    expect(await postImport(SESSION, body, 'http://x', reply(200, { ok: true, flags: ['cap:vang'], hash: 'h' }) as typeof fetch))
      .toEqual({ ok: true, flags: ['cap:vang'], hash: 'h' });
    expect(await postImport(SESSION, body, 'http://x', reply(409, { ok: false, error: 'đã có', code: 'server_has_progress' }) as typeof fetch))
      .toEqual({ ok: false, error: 'đã có', code: 'server_has_progress' });
  });

  it('5xx, 401, mất mạng là lỗi tạm có mã HTTP', async () => {
    await expect(postImport(SESSION, body, 'http://x', reply(500, { error: 'nổ' }) as typeof fetch)).rejects.toMatchObject({ status: 500 });
    await expect(postImport(SESSION, body, 'http://x', reply(401, { error: 'phiên' }) as typeof fetch)).rejects.toMatchObject({ status: 401 });
    await expect(postImport(SESSION, body, 'http://x', (async () => { throw new Error('offline'); }) as typeof fetch)).rejects.toMatchObject({ status: 0 });
  });
});

describe('importMessage', () => {
  it('có câu cho mọi kết quả, nhắc chỉnh lại khi bị kẹp', () => {
    expect(importMessage(OK)).toContain('Đã chuyển');
    expect(importMessage({ ok: true, flags: ['cap:vang'], hash: 'h' })).toContain('chỉnh lại');
    for (const code of ['already_imported', 'server_has_progress', 'invalid', 'too_large'] as const) {
      expect(importMessage({ ok: false, error: '', code }).length).toBeGreaterThan(10);
    }
  });
});
