// Trận do server xác thực phía api:
//   PlayerCore (storage trong bộ nhớ, cờ strictBattle như env STRICT_BATTLE): lệnh nộp trực tiếp bị chặn, nộp đúng được thưởng,
//   nộp lệch không trao thưởng và phiên bị hủy.
//   battleRejectRow: chỉ submit_battle bị hủy vì lệch mới thành dòng log.
//   PlayerActor thật trong workerd (createTestHarness như player-actor.test.ts): nộp lệch ghi bảng battle_rejects, giữ 200 dòng.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { applyPatch, battleInputFor, battleStats, dayKey, defaultContent, freshState, SIM_OUTDATED, SIM_OUTDATED_TEXT, stateHash } from '@nxt/core';
import type { CmdRequest, CmdResponse, Command, PlayerState, StateResponse } from '@nxt/core';
import { SIM_VERSION, simulateBattle } from '@nxt/sim';
import type { BattleLog } from '@nxt/sim';
import { CMD_MEMORY, PlayerCore } from '../src/objects/player-core';
import type { PlayerStore, StoredCmd } from '../src/objects/player-core';
import { BATTLE_REJECT_KEEP, battleRejectRow } from '../src/objects/hooks/battle';

class MemoryStore implements PlayerStore {
  state: string | null = null;
  cmds = new Map<string, StoredCmd>();
  loadState() { return this.state; }
  saveState(json: string) { this.state = json; }
  findCmd(cmdId: string) { return this.cmds.get(cmdId) ?? null; }
  saveCmd(cmdId: string, rec: StoredCmd) {
    this.cmds.delete(cmdId);
    this.cmds.set(cmdId, structuredClone(rec));
    while (this.cmds.size > CMD_MEMORY) this.cmds.delete(this.cmds.keys().next().value!);
  }
}

const T0 = Date.UTC(2026, 10, 4, 3, 0, 0);
const content = defaultContent();
const STRICT = { trustClient: false, strictBattle: true };
const gold = (s: PlayerState) => s.items['vang'] ?? 0;

/** Save đã qua 12 ải, đã reset ngày của T0. */
function seeded(): PlayerState {
  const s = freshState(T0);
  return { ...s, campaign: { ...s.campaign, cleared: 12 }, daily: { date: dayKey(T0, content.economy.daily), counters: {} } };
}

/** Client sau phản hồi: patch áp lên state trước lệnh, hoặc thay bằng state đầy đủ. */
function clientAfter(before: PlayerState, r: CmdResponse): PlayerState {
  if (r.state) return r.state;
  return r.ok && r.patch ? applyPatch(before, r.patch) : before;
}

/** Client đánh phiên đang mở của state (sim tự động) và dựng lệnh nộp đúng. */
function clientPlay(state: PlayerState): { log: BattleLog; submit: Extract<Command, { kind: 'submit_battle' }> } {
  const session = state.battle.session!;
  const log = simulateBattle(battleInputFor(state, session, content), content.sim);
  return {
    log,
    submit: {
      kind: 'submit_battle', battleId: session.id, inputs: log.inputs,
      summary: { winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}), ...battleStats(log) }
    }
  };
}

describe('PlayerCore với strictBattle', () => {
  function setup() {
    const store = new MemoryStore();
    store.state = JSON.stringify(seeded());
    return new PlayerCore(store);
  }
  const req = (cmdId: string, cmd: Command, base: PlayerState): CmdRequest => ({ cmdId, cmd, baseHash: stateHash(base) });

  it('start_battle mang simVersion khác server: trả SIM_OUTDATED, chưa chạy, cmdId chưa ghi; đúng số hoặc thiếu số thì mở trận', () => {
    const core = setup();
    const s0 = core.getState(T0).state;
    const old = core.command(req('v1', { kind: 'start_battle', spec: { mode: 'campaign', stage: 1 }, simVersion: SIM_VERSION - 1 }, s0), STRICT, T0, 7);
    expect(old).toMatchObject({ ok: false, code: SIM_OUTDATED, error: SIM_OUTDATED_TEXT });
    expect(core.getState(T0).hash).toBe(stateHash(s0));
    expect(core.getState(T0).state.battle.session).toBeFalsy();
    // Cùng cmdId gửi lại với số đúng (sau cập nhật) thì chạy.
    const now = core.command(req('v1', { kind: 'start_battle', spec: { mode: 'campaign', stage: 1 }, simVersion: SIM_VERSION }, s0), STRICT, T0, 7);
    expect(now.ok).toBe(true);
    // Client đang chạy ngoài kia chưa gửi số: vẫn mở trận.
    const s1 = clientAfter(s0, now);
    const legacy = core.command(req('v2', { kind: 'start_battle', spec: { mode: 'campaign', stage: 1 } }, s1), STRICT, T0, 8);
    expect(legacy.ok).toBe(true);
  });

  it('win_stage, battle_end bị chặn; start_battle rồi submit_battle đúng thì qua ải và nhận vàng', () => {
    const core = setup();
    const s0 = core.getState(T0).state;
    const direct = core.command(req('w1', { kind: 'win_stage', stage: 13 }, s0), STRICT, T0, 1);
    expect(direct).toMatchObject({ ok: false, error: expect.stringMatching(/submit_battle/) });
    expect(core.command(req('e1', { kind: 'battle_end', mode: 'campaign', win: true, lost: 0, damage: 1 }, s0), STRICT, T0, 1).ok).toBe(false);

    const start = core.command(req('s1', { kind: 'start_battle', spec: { mode: 'campaign', stage: 1 } }, s0), STRICT, T0, 7);
    expect(start.ok).toBe(true);
    const s1 = clientAfter(s0, start);
    const play = clientPlay(s1);
    expect(play.log.winner).toBe(0);
    const done = core.command(req('b1', play.submit, s1), STRICT, T0 + 60_000, 8);
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.result.meta).toMatchObject({ battleId: 'b1', win: true });
    const s2 = clientAfter(s1, done);
    expect(stateHash(s2)).toBe(done.hash);
    expect(gold(s2)).toBeGreaterThan(gold(s1));
    expect(s2.battle.session).toBeNull();
  });

  it('trận mang Cơm Hộp qua kiểm chứng, thắng mới trừ một hộp; hết hộp thì không mở trận', () => {
    const open = (box: number) => {
      const store = new MemoryStore();
      const s = seeded();
      store.state = JSON.stringify({ ...s, campaign: { ...s.campaign, cleared: 40 }, items: { ...s.items, com_hop: box } });
      const core = new PlayerCore(store);
      const s0 = core.getState(T0).state;
      return { core, s0, r: core.command(req('m1', { kind: 'start_battle', spec: { mode: 'campaign', stage: 1 }, meal: true }, s0), STRICT, T0, 7) };
    };
    const { core, s0, r } = open(2);
    expect(r.ok).toBe(true);
    const s1 = clientAfter(s0, r);
    expect(s1.battle.session!.meal).toBe(true);
    expect(s1.items['com_hop']).toBe(2);
    const done = core.command(req('m2', clientPlay(s1).submit, s1), STRICT, T0 + 60_000, 7);
    expect(done.ok && !done.result.meta?.rejected).toBe(true);
    expect(core.getState(T0 + 60_000).state.items['com_hop']).toBe(1);
    expect(open(0).r.ok).toBe(false);
  });

  it('nộp lệch: ok nhưng meta.rejected, không thưởng, phiên bị hủy, nộp lại bị từ chối', () => {
    const core = setup();
    const s0 = core.getState(T0).state;
    const s1 = clientAfter(s0, core.command(req('s1', { kind: 'start_battle', spec: { mode: 'campaign', stage: 13 } }, s0), STRICT, T0, 7));
    const play = clientPlay(s1);
    // Thua mà khai thắng (hoặc thắng mà sửa giây trận): server chạy lại ra khác.
    const forged = { ...play.submit, summary: { ...play.submit.summary, winner: 0 as const, duration: play.log.duration + 3 } };
    const r = core.command(req('b1', forged, s1), STRICT, T0 + 60_000, 8);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.meta).toMatchObject({ rejected: true, battleId: 'b1' });
    expect(r.result.reward).toEqual([]);
    const s2 = clientAfter(s1, r);
    expect(gold(s2)).toBe(gold(s1));
    expect(s2.campaign.cleared).toBe(12);
    expect(s2.battle).toMatchObject({ session: null, rejects: 1 });
    expect(core.command(req('b2', play.submit, s2), STRICT, T0 + 61_000, 9)).toMatchObject({ ok: false, error: expect.stringMatching(/Không có trận/) });
  });

  it('phiên hết hạn thì từ chối', () => {
    const core = setup();
    const s0 = core.getState(T0).state;
    const s1 = clientAfter(s0, core.command(req('s1', { kind: 'start_battle', spec: { mode: 'campaign', stage: 1 } }, s0), STRICT, T0, 7));
    const play = clientPlay(s1);
    const late = s1.battle.session!.expiresAt + 1;
    expect(core.command(req('b1', play.submit, s1), STRICT, late, 8)).toMatchObject({ ok: false, error: expect.stringMatching(/hết hạn/) });
  });
});

describe('battleRejectRow', () => {
  const s = { ...seeded(), battle: { session: { id: 'b3', spec: { mode: 'gate' as const, difficulty: 'thuong' }, seed: 1, at: T0, expiresAt: T0 + 1 }, seq: 3, rejects: 0 } };
  const submit: Command = { kind: 'submit_battle', battleId: 'b3', inputs: [{ kind: 'auto', on: true, tick: 1 }], summary: { winner: 0, duration: 12.5, score: { gateHp: 10 } } };

  it('chỉ submit_battle có meta.rejected mới thành dòng log', () => {
    const row = battleRejectRow(submit, s, { reward: [], cost: [], meta: { rejected: true, reason: 'winner lệch', battleId: 'b3' } }, T0);
    expect(row).toMatchObject({ at: T0, battleId: 'b3', mode: 'gate', reason: 'winner lệch' });
    expect(JSON.parse(row!.summary)).toEqual({ winner: 0, duration: 12.5, score: { gateHp: 10 }, inputs: 1 });
    expect(battleRejectRow(submit, s, { reward: [], cost: [], meta: { battleId: 'b3', win: true } }, T0)).toBeNull();
    expect(battleRejectRow({ kind: 'win_stage', stage: 1 }, s, { reward: [], cost: [], meta: { rejected: true } }, T0)).toBeNull();
  });
});

describe('PlayerActor: hook battle ghi battle_rejects', () => {
  let server: TestHarness;

  beforeAll(async () => {
    server = createTestHarness({
      root: dirname(dirname(fileURLToPath(import.meta.url))),
      workers: [{
        config: {
          name: 'nxt-battle-test',
          main: './test/actor-worker.ts',
          compatibility_date: '2026-10-01',
          compatibility_flags: ['nodejs_compat'],
          durable_objects: { bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }] },
          migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor'] }]
        }
      }]
    });
    await server.listen();
  }, 60_000);

  afterAll(async () => { await server?.close(); });

  const getState = async (name: string) => (await (await server.fetch(`/state?name=${name}`)).json()) as StateResponse;
  const command = async (name: string, req: CmdRequest) =>
    (await (await server.fetch(`/cmd?name=${name}`, { method: 'POST', body: JSON.stringify(req) })).json()) as CmdResponse;

  it('nộp lệch qua DO: không thưởng, một dòng log, bảng giữ 200 dòng gần nhất', async () => {
    const name = 'p-battle-reject';
    const sql = await server.getWorker().getDurableObjectStorage('PLAYER', { name });
    const s0 = (await getState(name)).state;
    // Bảng đã đầy 200 dòng cũ: dòng mới vào thì dòng cũ nhất ra.
    await sql.exec('CREATE TABLE IF NOT EXISTS battle_rejects (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, battle_id TEXT NOT NULL, mode TEXT NOT NULL, reason TEXT NOT NULL, summary TEXT NOT NULL)');
    for (let i = 0; i < BATTLE_REJECT_KEEP; i++) await sql.exec('INSERT INTO battle_rejects (at, battle_id, mode, reason, summary) VALUES (?, ?, ?, ?, ?)', i, `old${i}`, 'campaign', 'cũ', '{}');

    const start = await command(name, { cmdId: 'start-1', cmd: { kind: 'start_battle', spec: { mode: 'campaign', stage: 1 } }, baseHash: stateHash(s0) });
    expect(start.ok).toBe(true);
    const s1 = clientAfter(s0, start);
    const play = clientPlay(s1);
    const forged = { ...play.submit, summary: { ...play.submit.summary, winner: (play.log.winner === 0 ? 1 : 0) as 0 | 1 } };
    const r = await command(name, { cmdId: 'submit-1', cmd: forged, baseHash: stateHash(s1) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.meta).toMatchObject({ rejected: true });
    expect(gold(clientAfter(s1, r))).toBe(gold(s1));

    const rows = (await sql.exec('SELECT battle_id, mode, reason FROM battle_rejects ORDER BY id DESC')) as unknown as Array<{ battle_id: string; mode: string; reason: string }>;
    const list = Array.isArray(rows) ? rows : [...(rows as Iterable<{ battle_id: string; mode: string; reason: string }>)];
    expect(list.length).toBe(BATTLE_REJECT_KEEP);
    expect(list[0]).toMatchObject({ battle_id: 'b1', mode: 'campaign', reason: expect.stringMatching(/winner/) });
    expect(list.some(x => x.battle_id === 'old0')).toBe(false);
    expect(list.some(x => x.battle_id === 'old1')).toBe(true);
  });
});
