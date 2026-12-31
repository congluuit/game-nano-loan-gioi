// Phần chạy bằng vitest thường (không workerd): Tích Nạp đếm khi PlayerCore.system cấp gói (đường
// grantPurchaseInActor), không đếm ở đường client tự xác nhận (TRUST_CLIENT_FLAGS); hoàn tiền trừ điểm của lượt còn chạy;
// cron giữ banners, off của live:events; push không báo riêng lớp cố định của tuần. Bản trong Durable Object thật ở weekly.test.ts.
import { describe, expect, it } from 'vitest';
import { dayKey, defaultContent, freshState, stateHash } from '@nxt/core';
import type { Command, LiveEvents, PlayerState } from '@nxt/core';
import { eventsData, productData } from '@nxt/data';
import { CMD_MEMORY, PlayerCore } from '../src/objects/player-core';
import type { PlayerStore, StoredCmd } from '../src/objects/player-core';
import { pointsGained, revokeState } from '../src/objects/player-purchase';
import { LIVE_EVENTS_KEY, keepLiveWeekly, writeLiveEvents } from '../src/cron/run';
import type { CronKv } from '../src/cron/run';
import { broadcastJobs } from '../src/push/broadcast';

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

class MemoryKv implements CronKv {
  map = new Map<string, string>();
  async get(key: string) { return this.map.get(key) ?? null; }
  async put(key: string, value: string) { this.map.set(key, value); }
}

const content = defaultContent();
/** Thứ Ba 10:00 giờ Việt Nam: tuần đầu của lớp cố định (from 2026-11-16). */
const T = Date.parse('2026-11-17T10:00:00+07:00');
const price = (id: string) => productData.products.find(p => p.id === id)!.price;
const perGem = eventsData.topupVndPerGem ?? 100;
const tichNap = eventsData.events.find(e => e.id === 'tich_nap')!;

/** Save đã mở Sự kiện, Chiêu Mộ (qua 30 ải), đã reset ngày của T. */
function seeded(now = T): PlayerState {
  const s = freshState(now - 3_600_000);
  return { ...s, campaign: { ...s.campaign, cleared: 30 }, daily: { date: dayKey(now, content.economy.daily), counters: {} } };
}

function setup(state = seeded()) {
  const store = new MemoryStore();
  store.state = JSON.stringify(state);
  return new PlayerCore(store);
}

const grant = (core: PlayerCore, product: string, now = T) => core.system({ kind: 'grant_product', product } as Command, now, 7, undefined, p => p === product);
let n = 0;
const cmd = (core: PlayerCore, c: Command, opts?: { purchased?: boolean }, now = T) =>
  core.command({ cmdId: `c-${++n}`, cmd: c, baseHash: stateHash(core.peek(now)), ...(opts ? { opts } : {}) }, { trustClient: true }, now, 9);

describe('Tích Nạp ở PlayerCore', () => {
  it('cấp gói dưới ctx.system cộng điểm tich_nap theo giá VND, mốc nhận bằng event_claim', () => {
    const core = setup();
    const before = core.peek(T);
    const r = grant(core, 'kc_60');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.result.events?.find(e => e.type === 'topup_gems')).toMatchObject({ n: Math.floor(price('kc_60') / perGem) });
    const after = core.peek(T);
    expect(after.events['tich_nap']).toMatchObject({ run: 'tich_nap@2026-11-16', points: Math.floor(price('kc_60') / perGem) });
    expect(pointsGained(before, after)).toContainEqual({ event: 'tich_nap', run: 'tich_nap@2026-11-16', points: 250 });

    const m0 = tichNap.points!.milestones[0]!;
    expect(after.events['tich_nap']!.points).toBeGreaterThanOrEqual(m0.at);
    const c0 = cmd(core, { kind: 'event_claim', event: 'tich_nap', index: 0 });
    expect(c0.ok).toBe(true);
    if (c0.ok) expect(c0.result.reward).toEqual(m0.reward);
    expect(cmd(core, { kind: 'event_claim', event: 'tich_nap', index: 1 }).ok).toBe(false);
    expect(grant(core, 'kc_300').ok).toBe(true);
    expect(core.peek(T).events['tich_nap']!.points).toBe(250 + 990);
    expect(cmd(core, { kind: 'event_claim', event: 'tich_nap', index: 1 }).ok).toBe(true);
  });

  it('đường client tự xác nhận (TRUST_CLIENT_FLAGS, opts.purchased) cấp gói nhưng không cộng Tích Nạp', () => {
    const core = setup();
    const r = cmd(core, { kind: 'grant_product', product: 'kc_60' }, { purchased: true });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.result.events?.some(e => e.type === 'topup_gems')).toBe(false);
    expect(core.peek(T).events['tich_nap']?.points ?? 0).toBe(0);
    expect(core.peek(T).entitlements.paid).toBe(price('kc_60'));
  });

  it('trước tuần đầu (from 2026-11-16) không có lượt Tích Nạp nên không cộng', () => {
    const at = Date.parse('2026-11-10T10:00:00+07:00');
    const core = setup(seeded(at));
    expect(grant(core, 'kc_60', at).ok).toBe(true);
    expect(core.peek(at).events['tich_nap']).toBeUndefined();
  });
});

describe('hoàn tiền trừ điểm Tích Nạp', () => {
  it('lượt còn chạy: trừ đúng phần của lần cấp, không âm, mốc đã nhận giữ; lượt đã qua: không đổi', () => {
    const core = setup();
    grant(core, 'kc_60');
    cmd(core, { kind: 'event_claim', event: 'tich_nap', index: 0 });
    grant(core, 'kc_300');
    const s = core.peek(T);
    const g = [{ event: 'tich_nap', run: 'tich_nap@2026-11-16', points: 990 }];
    const r = revokeState(s, 'kc_300', [], null, T, T + 1000, g);
    expect(r.state.events['tich_nap']).toMatchObject({ points: 250, claimed: [0] });
    expect(r.notes.some(x => x.includes('trừ 990 điểm sự kiện tich_nap'))).toBe(true);
    // Không âm: điểm còn ít hơn phần cần trừ.
    const low = { ...s, events: { ...s.events, tich_nap: { ...s.events['tich_nap']!, points: 100 } } };
    expect(revokeState(low, 'kc_300', [], null, T, T, g).state.events['tich_nap']!.points).toBe(0);
    // Lượt khác (tuần sau đã sang lượt mới): giữ nguyên.
    const later = { ...s, events: { ...s.events, tich_nap: { ...s.events['tich_nap']!, run: 'tich_nap@2026-11-23' } } };
    const kept = revokeState(later, 'kc_300', [], null, T, T, g);
    expect(kept.state.events['tich_nap']!.points).toBe(s.events['tich_nap']!.points);
    expect(kept.notes.some(x => x.includes('đã qua'))).toBe(true);
    // Không có dòng điểm (lần cấp trước đây): không đụng events.
    expect(revokeState(s, 'kc_300', [], null, T, T).state.events).toBe(s.events);
  });
});

describe('live:events giữ banners, off', () => {
  const banners = { '2026-11-09': { ur: 'au_co', ssr: 'na_tra' }, '2026-11-23': { ur: 'au_co', ssr: 'na_tra' } };
  const off = { '2026-11-09': ['tich_quay'], '2026-11-16': ['tich_quay'], '2026-11-30': ['tich_tieu'] };

  it('keepLiveWeekly bỏ tuần đã qua và khóa hỏng', () => {
    expect(keepLiveWeekly({ banners, off: { ...off, 'xau': ['a'] } }, '2026-11-16')).toEqual({
      banners: { '2026-11-23': banners['2026-11-23'] },
      off: { '2026-11-16': ['tich_quay'], '2026-11-30': ['tich_tieu'] }
    });
    expect(keepLiveWeekly({ banners: { '2026-11-09': banners['2026-11-09'] } }, '2026-11-16')).toEqual({});
    expect(keepLiveWeekly(null, '2026-11-16')).toEqual({});
  });

  it('cron ghi lại: giữ hai trường (bỏ tuần qua), events bỏ sự kiện bị tắt; manual trong tuần vẫn giữ nguyên; force ghi lại', async () => {
    const kv = new MemoryKv();
    const mon = Date.parse('2026-11-16T05:00:00+07:00');
    kv.map.set(LIVE_EVENTS_KEY, JSON.stringify({ week: '2026-11-09', events: [], at: 1, banners, off } satisfies LiveEvents));
    expect(await writeLiveEvents(mon, { content, kv })).toBe('written');
    const v = JSON.parse(kv.map.get(LIVE_EVENTS_KEY)!) as LiveEvents;
    expect(v.week).toBe('2026-11-16');
    expect(v.banners).toEqual({ '2026-11-23': banners['2026-11-23'] });
    expect(v.off).toEqual({ '2026-11-16': ['tich_quay'], '2026-11-30': ['tich_tieu'] });
    const ids = v.events.map(e => e.id);
    expect(ids).not.toContain('tich_quay');
    expect(ids).toContain('tich_nap');

    const manual: LiveEvents = { ...v, events: [], manual: true };
    kv.map.set(LIVE_EVENTS_KEY, JSON.stringify(manual));
    expect(await writeLiveEvents(mon + 3_600_000, { content, kv })).toBe('manual');
    expect(JSON.parse(kv.map.get(LIVE_EVENTS_KEY)!)).toEqual(manual);
    expect(await writeLiveEvents(mon + 3_600_000, { content, kv }, true)).toBe('written');
    const reset = JSON.parse(kv.map.get(LIVE_EVENTS_KEY)!) as LiveEvents;
    expect(reset.manual).toBeUndefined();
    expect(reset.banners).toEqual(v.banners);
    expect(reset.off).toEqual(v.off);
  });
});

describe('push event_start', () => {
  it('thứ Hai: báo ô vòng xoay của tuần, không báo riêng 4 sự kiện lớp cố định', async () => {
    const at = Date.parse('2026-11-16T08:00:00+07:00');
    const jobs = await broadcastJobs(at, null, content);
    const ev = jobs.filter(j => j.kind === 'event_start').map(j => j.key);
    const fixed = eventsData.events.filter(e => e.repeat === 'weekly' && !e.launch).map(e => e.id);
    expect(fixed.length).toBe(4);
    for (const id of fixed) expect(ev.some(k => k.startsWith(`event_start:${id}:`))).toBe(false);
    expect(ev.length).toBeGreaterThan(0);
  });
});
