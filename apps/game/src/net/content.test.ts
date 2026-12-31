// Nội dung theo KV phía game (net/content.ts): mở game nhận bundle và đệm, mất mạng dùng bản đệm, máy chủ chưa có nội dung thì
// về bản đóng gói, bundle khác lược đồ hay đổi file nguội thì không dùng, content_stale nạp đúng bản của máy chủ rồi báo tải lại.
import { afterEach, describe, expect, it } from 'vitest';
import { builtinContentFiles, CONTENT_SCHEMA } from '@nxt/data';
import { activeContentVersion, builtinContentVersion, CONTENT_STALE_TEXT, defaultContent, makeContentBundle } from '@nxt/core';
import type { ContentBundle } from '@nxt/core';
import {
  bootContent, contentStale, contentStaleText, CONTENT_UPDATE_APP_TEXT, followServerContent, memoryBundleStore, onContentStale, resetContentClient
} from './content';
import type { ContentDeps } from './content';

const BASE = 'http://api.test';
type Vip = { levels: Array<{ exp: number }> };

function filesWith(extra: number, cold = false): Record<string, unknown> {
  const f = JSON.parse(JSON.stringify(builtinContentFiles)) as Record<string, unknown>;
  (f['vip.json'] as Vip).levels[1]!.exp += extra;
  if (cold) (f['economy.json'] as { stage: { replayGoldRate: number } }).stage.replayGoldRate += 0.01;
  return f;
}

const baseExp = (builtinContentFiles['vip.json'] as Vip).levels[1]!.exp;

interface FakeContentServer {
  online: boolean;
  current: ContentBundle | null;
  kv: Map<string, ContentBundle>;
  calls: string[];
  publish(b: ContentBundle): void;
  fetchFn: typeof fetch;
}

/** Máy chủ giả của /v1/content: current là bundle hiện hành (null là KV trống), kv giữ mọi bundle theo version. */
function fakeServer(): FakeContentServer {
  const srv: FakeContentServer = {
    online: true,
    current: null as ContentBundle | null,
    kv: new Map<string, ContentBundle>(),
    calls: [] as string[],
    publish(b: ContentBundle) { srv.kv.set(b.version, b); srv.current = b; },
    fetchFn: (async (input: string | URL | Request) => {
      if (!srv.online) throw new TypeError('Failed to fetch');
      const u = new URL(String(input));
      srv.calls.push(u.search);
      const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
      const want = u.searchParams.get('version');
      if (want !== null) {
        const b = srv.kv.get(want);
        return b ? json({ version: want, changed: true, bundle: b }) : json({ error: 'không có' }, 404);
      }
      const v = srv.current?.version ?? '';
      if (!v || v === u.searchParams.get('have')) return json({ version: v, changed: false });
      return json({ version: v, changed: true, bundle: srv.current });
    }) as typeof fetch
  };
  return srv;
}

function deps(srv: ReturnType<typeof fakeServer>, store = memoryBundleStore()): ContentDeps & { store: ReturnType<typeof memoryBundleStore> } {
  return { fetchFn: srv.fetchFn, store, base: BASE, enabled: true };
}

afterEach(() => resetContentClient());

describe('net/content: mở game', () => {
  it('máy chủ có bundle đổi file nóng: dùng ngay, đệm lại, version gửi kèm lệnh là version bundle', async () => {
    const srv = fakeServer();
    const b = makeContentBundle(filesWith(11), 1);
    srv.publish(b);
    const d = deps(srv);
    expect(await bootContent(d)).toBe(b.version);
    expect(activeContentVersion()).toBe(b.version);
    expect(defaultContent().vip.levels[1]!.exp).toBe(baseExp + 11);
    expect(d.store.saved?.version).toBe(b.version);
    expect(srv.calls).toEqual([`?have=${builtinContentVersion()}`]);
  });

  it('mất mạng: dùng bản đệm gần nhất; không có đệm thì bản đóng gói', async () => {
    const srv = fakeServer();
    const b = makeContentBundle(filesWith(5), 1);
    const store = memoryBundleStore();
    await store.put(b);
    srv.online = false;
    expect(await bootContent(deps(srv, store))).toBe(b.version);
    expect(defaultContent().vip.levels[1]!.exp).toBe(baseExp + 5);

    resetContentClient();
    expect(await bootContent(deps(srv))).toBe(builtinContentVersion());
    expect(defaultContent().vip.levels[1]!.exp).toBe(baseExp);
  });

  it('đệm khớp máy chủ: chỉ hỏi version, không tải lại bundle', async () => {
    const srv = fakeServer();
    const b = makeContentBundle(filesWith(2), 1);
    srv.publish(b);
    const store = memoryBundleStore();
    await store.put(b);
    expect(await bootContent(deps(srv, store))).toBe(b.version);
    expect(srv.calls).toEqual([`?have=${b.version}`]);
  });

  it('máy chủ chưa có nội dung KV: về bản đóng gói, bỏ đệm', async () => {
    const srv = fakeServer();
    const store = memoryBundleStore();
    await store.put(makeContentBundle(filesWith(3), 1));
    expect(await bootContent(deps(srv, store))).toBe(builtinContentVersion());
    expect(store.saved).toBeNull();
  });

  it('bundle khác lược đồ hay đổi file nguội: không dùng, không đệm', async () => {
    const srv = fakeServer();
    srv.publish({ ...makeContentBundle(filesWith(4), 1), schema: CONTENT_SCHEMA + 1 });
    const d = deps(srv);
    expect(await bootContent(d)).toBe(builtinContentVersion());
    expect(d.store.saved).toBeNull();

    srv.publish(makeContentBundle(filesWith(4, true), 2));
    expect(await bootContent(d)).toBe(builtinContentVersion());
    expect(d.store.saved).toBeNull();
    expect(defaultContent().vip.levels[1]!.exp).toBe(baseExp);

    // Có bản đệm cũ dùng được nhưng bản hiện hành của máy chủ không dùng được: như server cùng build, về bản đóng gói, bỏ đệm.
    await d.store.put(makeContentBundle(filesWith(6), 3));
    expect(await bootContent(d)).toBe(builtinContentVersion());
    expect(d.store.saved).toBeNull();
  });

  it('không có backend: bản đóng gói, không gọi mạng', async () => {
    const srv = fakeServer();
    expect(await bootContent({ ...deps(srv), enabled: false })).toBe(builtinContentVersion());
    expect(srv.calls).toEqual([]);
  });
});

describe('net/content: lệch bản giữa phiên', () => {
  it('nạp đúng bản máy chủ đang dùng vào đệm rồi báo tải lại', async () => {
    const srv = fakeServer();
    const b = makeContentBundle(filesWith(9), 1);
    srv.kv.set(b.version, b);
    const d = deps(srv);
    const seen: Array<string | null> = [];
    const off = onContentStale(t => seen.push(t));
    await contentStale(b.version, d);
    off();
    expect(d.store.saved?.version).toBe(b.version);
    expect(contentStaleText()).toBe(CONTENT_STALE_TEXT);
    expect(seen).toEqual([CONTENT_STALE_TEXT]);
    // Lần mở lại: dùng bản đệm vừa nạp.
    resetContentClient();
    srv.publish(b);
    expect(await bootContent(d)).toBe(b.version);
  });

  it('máy chủ về bản đóng gói: bỏ đệm, tải lại', async () => {
    const srv = fakeServer();
    const store = memoryBundleStore();
    await store.put(makeContentBundle(filesWith(1), 1));
    expect(await followServerContent(builtinContentVersion(), deps(srv, store))).toBe('reload');
    expect(store.saved).toBeNull();
  });

  it('bản máy chủ cần build khác (file nguội đổi): báo cập nhật game', async () => {
    const srv = fakeServer();
    const b = makeContentBundle(filesWith(1, true), 1);
    srv.kv.set(b.version, b);
    const d = deps(srv);
    expect(await followServerContent(b.version, d)).toBe('update_app');
    expect(d.store.saved).toBeNull();
    await contentStale(b.version, d);
    expect(contentStaleText()).toBe(CONTENT_UPDATE_APP_TEXT);
  });
});
