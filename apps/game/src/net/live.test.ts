// Hỏi lại lịch live. refreshLive chặn hỏi dồn dập và dùng chung lượt đang chạy; startLiveRefresh hỏi ngay,
// mỗi 10 phút (tab ẩn thì bỏ lượt) và khi quay về foreground; lịch mới báo qua onLive.
import { afterEach, describe, expect, it, vi } from 'vitest';

let api = true;
vi.mock('./api', async orig => ({ ...(await orig<typeof import('./api')>()), apiEnabled: () => api }));

const { REFRESH_EVERY_MS, onLive, refreshLive, startLiveRefresh } = await import('./live');

const body = (at: number) => ({ flags: {}, events: null, content: '', at });
const okFetch = () => {
  let n = 0;
  const fn = vi.fn(async () => new Response(JSON.stringify(body(++n)), { status: 200, headers: { 'content-type': 'application/json' } }));
  return fn as unknown as typeof fetch & typeof fn;
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  api = true;
});

describe('refreshLive', () => {
  it('không có API thì không gọi mạng', async () => {
    api = false;
    const f = okFetch();
    expect(await refreshLive(0, f)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it('hỏi một lần cho các lời gọi dồn nhau, vừa hỏi xong thì chờ đủ minAge', async () => {
    const f = okFetch();
    const seen: number[] = [];
    const off = onLive(l => seen.push(l?.at ?? -1));
    const [a, b] = await Promise.all([refreshLive(0, f), refreshLive(0, f)]);
    expect(f).toHaveBeenCalledTimes(1);
    expect(a?.at).toBe(1);
    expect(b?.at).toBe(1);
    // Vừa hỏi: lời gọi mặc định (30 giây) trả bản đang có, không gọi mạng.
    expect((await refreshLive(undefined, f))?.at).toBe(1);
    expect(f).toHaveBeenCalledTimes(1);
    expect((await refreshLive(0, f))?.at).toBe(2);
    expect(seen).toEqual([1, 2]);
    off();
  });
});

describe('startLiveRefresh', () => {
  it('hỏi ngay, mỗi 10 phút khi tab hiện và khi quay về foreground', async () => {
    vi.useFakeTimers();
    const f = okFetch();
    const listeners: Record<string, () => void> = {};
    const doc = { visibilityState: 'visible', addEventListener: (k: string, fn: () => void) => { listeners[`d:${k}`] = fn; }, removeEventListener: (k: string) => { delete listeners[`d:${k}`]; } };
    const win = { addEventListener: (k: string, fn: () => void) => { listeners[`w:${k}`] = fn; }, removeEventListener: (k: string) => { delete listeners[`w:${k}`]; } };
    vi.stubGlobal('fetch', f);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', win);

    const stop = startLiveRefresh();
    expect(startLiveRefresh()).toBe(stop);
    await vi.advanceTimersByTimeAsync(0);
    expect(f).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(REFRESH_EVERY_MS);
    expect(f).toHaveBeenCalledTimes(2);

    // Tab ẩn: nhịp 10 phút bỏ lượt.
    doc.visibilityState = 'hidden';
    await vi.advanceTimersByTimeAsync(REFRESH_EVERY_MS);
    expect(f).toHaveBeenCalledTimes(2);

    // Hiện lại: hỏi bù một lần; hiện lại ngay sau đó thì không hỏi nữa.
    doc.visibilityState = 'visible';
    listeners['d:visibilitychange']!();
    await vi.advanceTimersByTimeAsync(0);
    expect(f).toHaveBeenCalledTimes(3);
    listeners['w:focus']!();
    await vi.advanceTimersByTimeAsync(0);
    expect(f).toHaveBeenCalledTimes(3);

    stop();
    expect(listeners['d:visibilitychange']).toBeUndefined();
    await vi.advanceTimersByTimeAsync(REFRESH_EVERY_MS * 2);
    expect(f).toHaveBeenCalledTimes(3);
  });
});
