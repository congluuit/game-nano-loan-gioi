// PlayerCore với storage trong bộ nhớ: claim_idle (lưu bền, hash khớp stateHash client tính, patch đúng), chống lặp cmdId,
// baseHash lệch, lệnh bị từ chối, cờ trustClient, tự reset ngày. Bản chạy trong Durable Object thật ở player-actor.test.ts.
import { describe, expect, it } from 'vitest';
import { applyPatch, dayKey, defaultContent, freshState, STATE_VERSION, stateHash } from '@nxt/core';
import type { CmdRequest, CmdResponse, Command, PlayerState } from '@nxt/core';
import { CMD_MEMORY, PlayerCore } from '../src/objects/player-core';
import type { PlayerStore, StoredCmd } from '../src/objects/player-core';

class MemoryStore implements PlayerStore {
  state: string | null = null;
  cmds = new Map<string, StoredCmd>();
  writes = 0;
  loadState() { return this.state; }
  saveState(json: string) { this.state = json; this.writes++; }
  findCmd(cmdId: string) { return this.cmds.get(cmdId) ?? null; }
  saveCmd(cmdId: string, rec: StoredCmd) {
    this.cmds.delete(cmdId);
    this.cmds.set(cmdId, structuredClone(rec));
    while (this.cmds.size > CMD_MEMORY) this.cmds.delete(this.cmds.keys().next().value!);
  }
}

const T0 = Date.UTC(2026, 10, 4, 3, 0, 0); // 10:00 giờ Việt Nam
const HOUR = 3_600_000;
const TRUST = { trustClient: true };
const STRICT = { trustClient: false };
const gold = (s: PlayerState) => s.items['vang'] ?? 0;

/** Save có sẵn: đã qua vài ải, nhận treo máy lần cuối cách T0 hai giờ, đã reset ngày của T0. */
function seeded(): PlayerState {
  const s = freshState(T0 - 2 * HOUR);
  return { ...s, campaign: { ...s.campaign, cleared: 12 }, daily: { date: dayKey(T0, defaultContent().economy.daily), counters: {} } };
}

function setup(state: PlayerState = seeded()) {
  const store = new MemoryStore();
  store.state = JSON.stringify(state);
  return { store, core: new PlayerCore(store) };
}

function req(cmdId: string, cmd: Command, base: PlayerState | string, opts?: CmdRequest['opts']): CmdRequest {
  return { cmdId, cmd, baseHash: typeof base === 'string' ? base : stateHash(base), ...(opts ? { opts } : {}) };
}

/** State client sau phản hồi: patch áp lên state trước lệnh, hoặc thay bằng state đầy đủ. */
function clientAfter(before: PlayerState, r: CmdResponse): PlayerState {
  if (r.state) return r.state;
  return r.ok && r.patch ? applyPatch(before, r.patch) : before;
}

describe('PlayerCore', () => {
  it('save mới hơn code (server lùi bản): từ chối nạp, không ghi đè, nhánh lạ còn nguyên', () => {
    const newer = { ...seeded(), v: STATE_VERSION + 1, nhanhMoi: { a: 1 } };
    const store = new MemoryStore();
    store.state = JSON.stringify(newer);
    const core = new PlayerCore(store);
    const errors: unknown[] = [];
    const orig = console.error;
    console.error = (...a: unknown[]) => { errors.push(a); };
    try {
      expect(() => core.getState(T0)).toThrow(/mới hơn code/);
      expect(() => core.command(req('n1', { kind: 'claim_idle' }, 'x'), STRICT, T0, 1)).toThrow(/mới hơn code/);
    } finally {
      console.error = orig;
    }
    expect(errors.length).toBeGreaterThan(0);
    expect(store.writes).toBe(0);
    expect(JSON.parse(store.state!)).toEqual(newer);
  });

  it('getState: chưa có save thì tạo mới, lưu, hash là stateHash', () => {
    const store = new MemoryStore();
    const core = new PlayerCore(store);
    const r = core.getState(T0);
    expect(r.hash).toBe(stateHash(r.state));
    expect(r.serverNow).toBe(T0);
    expect(store.state).not.toBeNull();
    expect(new PlayerCore(store).getState(T0 + 5000).hash).toBe(r.hash);
  });

  it('claim_idle: trả patch, áp lên state client ra đúng state server, lưu bền', () => {
    const { store, core } = setup();
    const client = core.getState(T0).state;
    const r = core.command(req('c1', { kind: 'claim_idle' }, client), STRICT, T0, 12345);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state).toBeUndefined();
    expect(r.patch!.length).toBeGreaterThan(0);
    expect(r.result.meta?.['elapsedMs']).toBe(2 * HOUR);
    const next = clientAfter(client, r);
    expect(stateHash(next)).toBe(r.hash);
    expect(gold(next)).toBeGreaterThan(gold(client));
    expect(next.idle.lastClaimAt).toBe(T0);
    // DO bị đẩy ra rồi dựng lại: đọc từ storage cho cùng state.
    const again = new PlayerCore(store).getState(T0 + 1000);
    expect(again.hash).toBe(r.hash);
    expect(again.state).toEqual(next);
  });

  it('cmdId lặp: trả phản hồi cũ, không chạy lại', () => {
    const { store, core } = setup();
    const client = core.getState(T0).state;
    const q = req('dup', { kind: 'claim_idle' }, client);
    const a = core.command(q, STRICT, T0, 1);
    const writes = store.writes;
    const b = core.command(q, STRICT, T0 + HOUR, 2);
    expect({ ...b, serverNow: 0 }).toEqual({ ...a, serverNow: 0 });
    expect(store.writes).toBe(writes);
    expect(gold(core.getState(T0 + HOUR).state)).toBe(gold(clientAfter(client, a)));
  });

  it('cmdId lặp sau khi server đã đổi tiếp: kết quả cũ kèm state đầy đủ', () => {
    const { core } = setup();
    const client = core.getState(T0).state;
    const a = core.command(req('x1', { kind: 'claim_idle' }, client), STRICT, T0, 1);
    const mid = clientAfter(client, a);
    const b = core.command(req('x2', { kind: 'mark_seen', id: 'x2' }, mid), STRICT, T0 + 10, 2);
    const again = core.command(req('x1', { kind: 'claim_idle' }, client), STRICT, T0 + 20, 3);
    expect(again.ok).toBe(true);
    if (!again.ok || !a.ok) return;
    expect(again.result).toEqual(a.result);
    expect(again.patch).toBeUndefined();
    expect(again.hash).toBe(b.hash);
    expect(stateHash(again.state!)).toBe(b.hash);
  });

  it('baseHash lệch: trả state đầy đủ', () => {
    const { core } = setup();
    const r = core.command(req('m1', { kind: 'claim_idle' }, 'khong-khop'), STRICT, T0, 7);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.patch).toBeUndefined();
    expect(r.state).toBeDefined();
    expect(stateHash(r.state!)).toBe(r.hash);
    expect(core.getState(T0).state).toEqual(r.state);
  });

  it('lệnh bị từ chối: ok false kèm hash, state chỉ khi baseHash lệch, không ghi state', () => {
    const { store, core } = setup();
    const client = core.getState(T0).state;
    const writes = store.writes;
    const bad = core.command(req('r1', { kind: 'level_up', heroId: 'khong_co' }, client), STRICT, T0, 1);
    expect(bad.ok).toBe(false);
    expect(bad.hash).toBe(stateHash(client));
    expect(bad.state).toBeUndefined();
    const bad2 = core.command(req('r2', { kind: 'level_up', heroId: 'khong_co' }, 'cu'), STRICT, T0, 1);
    expect(bad2.ok).toBe(false);
    expect(bad2.state).toEqual(client);
    expect(store.writes).toBe(writes);
    // Lặp cmdId của lệnh bị từ chối cũng trả lại lỗi cũ.
    expect(core.command(req('r1', { kind: 'level_up', heroId: 'khong_co' }, client), STRICT, T0, 1)).toEqual(bad);
  });

  it('dev_* và opts chỉ tin khi trustClient', () => {
    const { core } = setup();
    const client = core.getState(T0).state;
    const grant: Command = { kind: 'dev_grant', reward: [{ item: 'vang', qty: 1000 }] };
    expect(core.command(req('d1', grant, client), STRICT, T0, 1).ok).toBe(false);
    const ok = core.command(req('d2', grant, client), TRUST, T0, 1);
    expect(ok.ok).toBe(true);
    expect(gold(core.getState(T0).state)).toBe(gold(client) + 1000);
  });

  it('quảng cáo: opts.adWatched bị bỏ qua khi không trustClient', () => {
    const { core } = setup();
    const client = core.getState(T0).state;
    const r = core.command(req('a1', { kind: 'claim_idle', ad: true }, client, { adWatched: true }), STRICT, T0, 1);
    expect(r.ok).toBe(false);
  });

  it('sang ngày game: tự chạy daily_reset trước lệnh, patch gồm cả phần reset', () => {
    const s = seeded();
    const { core } = setup({ ...s, daily: { date: '2026-11-03', counters: { idle_quick: 3 } } });
    const client = core.getState(T0).state;
    const r = core.command(req('n1', { kind: 'set_speed', speed: 3 }, client), STRICT, T0, 1);
    expect(r.ok).toBe(true);
    const next = clientAfter(client, r);
    expect(stateHash(next)).toBe(r.hash);
    expect(next.daily).toEqual({ date: dayKey(T0, defaultContent().economy.daily), counters: {} });
    expect(next.settings.speed).toBe(3);
  });

  it('lệnh chính bị từ chối thì không giữ phần reset ngày', () => {
    const s = seeded();
    const { core } = setup({ ...s, daily: { date: '2026-11-03', counters: {} } });
    const client = core.getState(T0).state;
    const r = core.command(req('n2', { kind: 'level_up', heroId: 'khong_co' }, client), STRICT, T0, 1);
    expect(r.ok).toBe(false);
    expect(core.getState(T0).state.daily.date).toBe('2026-11-03');
  });

  it(`nhớ ${CMD_MEMORY} cmdId gần nhất, cũ hơn thì quên`, () => {
    const { core } = setup();
    let base = core.getState(T0).state;
    for (let i = 0; i <= CMD_MEMORY; i++) {
      const r = core.command(req(`s${i}`, { kind: 'mark_seen', id: `m${i}` }, base), STRICT, T0 + i, i);
      base = clientAfter(base, r);
    }
    // s0 đã bị quên: chạy lại như lệnh mới (mark_seen đã có thì changed false).
    const r0 = core.command(req('s0', { kind: 'mark_seen', id: 'm0' }, base), STRICT, T0 + 9999, 1);
    expect(r0.ok && r0.result.meta?.['changed']).toBe(false);
    // s200 còn nhớ: trả kết quả cũ (changed true).
    const rLast = core.command(req(`s${CMD_MEMORY}`, { kind: 'mark_seen', id: `m${CMD_MEMORY}` }, base), STRICT, T0 + 9999, 1);
    expect(rLast.ok && rLast.result.meta?.['changed']).toBe(true);
  });

  it('cmdId hoặc lệnh hỏng: từ chối, không lưu', () => {
    const { store, core } = setup();
    const client = core.getState(T0).state;
    expect(core.command(req('', { kind: 'set_speed', speed: 2 }, client), STRICT, T0, 1).ok).toBe(false);
    expect(core.command({ cmdId: 'z', cmd: null, baseHash: '' } as unknown as CmdRequest, STRICT, T0, 1).ok).toBe(false);
    expect(store.cmds.size).toBe(0);
  });
});
