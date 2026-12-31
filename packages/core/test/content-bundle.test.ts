// Nội dung đọc theo KV (content-bundle.ts): dựng GameContent từ bundle bằng bản đóng gói, nhận bundle đổi file
// nóng, bỏ bundle khác lược đồ hay đổi file nguội, bảng file đóng gói khớp thư mục, lưới chặn import thẳng export của file nóng.
import { afterEach, describe, expect, it } from 'vitest';
import { builtinContentFiles, CONTENT_SCHEMA, HOT_CONTENT_FILES } from '@nxt/data';
import {
  activeContentVersion, applyContentBundle, builtinContent, builtinContentVersion, checkContentBundle, coldFilesChanged, contentFromFiles,
  contentVersionOf, defaultContent, makeContentBundle, makeCtx, setLiveEvents, stableStringify
} from '../src';
import type { ContentBundle } from '../src';

// fs của Node nạp động (gói core không khai kiểu Node).
interface Dirent { name: string; isDirectory(): boolean }
interface Fs {
  readdirSync(p: string, o: { withFileTypes: true }): Dirent[];
  readFileSync(p: string, enc: 'utf8'): string;
  existsSync(p: string): boolean;
}
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as unknown as Fs;
/** Gốc repo: đi lên từ thư mục chạy test tới chỗ có packages/data/src. */
const ROOT = (() => {
  let dir = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
  for (let i = 0; i < 5 && !fs.existsSync(`${dir}/packages/data/src`); i++) dir = dir.replace(/\/[^/]+$/, '');
  return `${dir}/`;
})();
const DATA_DIR = `${ROOT}packages/data/src`;

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const files = (): Record<string, unknown> => clone(builtinContentFiles) as Record<string, unknown>;

afterEach(() => {
  applyContentBundle(null);
  setLiveEvents(null);
});

describe('bảng file đóng gói', () => {
  it('khớp thư mục packages/data/src (trừ schema/, text/), đủ file, đúng nội dung', () => {
    const disk: Record<string, unknown> = {};
    const walk = (dir: string, rel: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) { if (e.name !== 'schema' && e.name !== 'text') walk(`${dir}/${e.name}`, `${rel}${e.name}/`); }
        else if (e.name.endsWith('.json')) disk[`${rel}${e.name}`] = JSON.parse(fs.readFileSync(`${dir}/${e.name}`, 'utf8'));
      }
    };
    walk(DATA_DIR, '');
    expect(Object.keys(builtinContentFiles).sort()).toEqual(Object.keys(disk).sort());
    expect(contentVersionOf(builtinContentFiles)).toBe(contentVersionOf(disk));
  });

  it('mọi file nóng có trong bảng', () => {
    for (const f of HOT_CONTENT_FILES) expect(builtinContentFiles[f], f).toBeDefined();
  });
});

describe('contentFromFiles', () => {
  it('dựng từ bundle của chính packages/data ra đúng defaultContent()', () => {
    const built = contentFromFiles(files());
    expect(built).toEqual(builtinContent());
    expect(stableStringify(built)).toBe(stableStringify(defaultContent()));
  });

  it('bundle trùng bản đóng gói: nhận, version bằng version bản đóng gói, nội dung không đổi', () => {
    const b = makeContentBundle(files(), 1);
    expect(b.schema).toBe(CONTENT_SCHEMA);
    expect(b.version).toBe(builtinContentVersion());
    const r = applyContentBundle(b);
    expect(r).toEqual({ version: builtinContentVersion(), adopted: true });
    expect(defaultContent()).toBe(builtinContent());
  });
});

describe('applyContentBundle', () => {
  it('đổi file nóng: nhận, defaultContent và makeCtx dùng số liệu mới, version là version bundle', () => {
    const f = files();
    const vip = f['vip.json'] as { levels: Array<{ exp: number }> };
    vip.levels[1]!.exp += 7;
    const quests = f['quests.json'] as { activity: { max: number } };
    quests.activity.max += 5;
    const b = makeContentBundle(f, 2);
    expect(b.version).not.toBe(builtinContentVersion());
    expect(coldFilesChanged(f)).toEqual([]);

    const r = applyContentBundle(b);
    expect(r.adopted).toBe(true);
    expect(activeContentVersion()).toBe(b.version);
    expect(defaultContent().vip.levels[1]!.exp).toBe(builtinContent().vip.levels[1]!.exp + 7);
    expect(makeCtx(0).content.quests.activity.max).toBe(builtinContent().quests.activity.max + 5);
    // Phần nguội giữ nguyên object của bản đóng gói.
    expect(defaultContent().sim).toBe(builtinContent().sim);

    applyContentBundle(null);
    expect(activeContentVersion()).toBe(builtinContentVersion());
    expect(defaultContent().vip.levels[1]!.exp).toBe(builtinContent().vip.levels[1]!.exp);
  });

  it('lịch sự kiện admin vẫn áp lên nội dung bundle', () => {
    const f = files();
    (f['vip.json'] as { levels: Array<{ exp: number }> }).levels[1]!.exp += 3;
    applyContentBundle(makeContentBundle(f, 3));
    const off = { '2026-11-09': ['khong_co'] };
    setLiveEvents({ week: '2026-11-09', events: [], at: 1, manual: true, off } as never);
    expect(defaultContent().events.off).toEqual(off);
    expect(defaultContent().vip.levels[1]!.exp).toBe(builtinContent().vip.levels[1]!.exp + 3);
  });

  it('khác lược đồ thì bỏ, dùng bản đóng gói', () => {
    const f = files();
    (f['vip.json'] as { levels: Array<{ exp: number }> }).levels[1]!.exp += 7;
    const b: ContentBundle = { ...makeContentBundle(f, 4), schema: CONTENT_SCHEMA + 1 };
    expect(checkContentBundle(b)).toEqual({ ok: false, reason: 'schema' });
    const r = applyContentBundle(b);
    expect(r).toEqual({ version: builtinContentVersion(), adopted: false, reason: 'schema' });
    expect(defaultContent()).toBe(builtinContent());
    // Bundle cũ không có lược đồ.
    const { schema: _s, ...old } = makeContentBundle(f, 4);
    expect(checkContentBundle(old).ok).toBe(false);
  });

  it('đổi file nguội thì bỏ cả bundle (cần deploy), coldFilesChanged chỉ ra file', () => {
    const f = files();
    (f['vip.json'] as { levels: Array<{ exp: number }> }).levels[1]!.exp += 7;
    (f['economy.json'] as { stage: { replayGoldRate: number } }).stage.replayGoldRate += 0.01;
    expect(coldFilesChanged(f)).toEqual(['economy.json']);
    const r = applyContentBundle(makeContentBundle(f, 5));
    expect(r).toEqual({ version: builtinContentVersion(), adopted: false, reason: 'cold' });
    expect(defaultContent().vip).toBe(builtinContent().vip);
  });

  it('thiếu file nóng hay sai hình dạng thì bỏ', () => {
    const f = files();
    delete f['shops.json'];
    expect(checkContentBundle(makeContentBundle(f, 6))).toEqual({ ok: false, reason: 'missing', files: ['shops.json'] });
    expect(checkContentBundle(null).ok).toBe(false);
    expect(checkContentBundle({ version: 'x', files: [] }).ok).toBe(false);
    expect(checkContentBundle({ version: '', files: {} }).ok).toBe(false);
  });
});

// Lưới chặn: file nóng chỉ có tác dụng khi logic đọc qua GameContent. Export dựng sẵn của file nóng (giữ số liệu bản đóng gói) không
// được import thẳng ở code chạy lệnh, server hay màn game; chỗ cho phép ghi lý do.
describe('không import thẳng export của file nóng', () => {
  const HOT_EXPORTS = [
    'shopData', 'shopById', 'productData', 'vipData', 'passData', 'loginData', 'mailData', 'codesData', 'questData', 'seasonData', 'eventsData',
    'holidaysData', 'artifactData', 'chests'
  ];
  const ALLOW: Record<string, string> = {
    'packages/core/src/content.ts': 'dựng bản đóng gói',
    'packages/core/src/migrate.ts': 'chuẩn hóa save cũ, chạy như nhau ở hai phía',
    'apps/game/src/app/dev/DevPanel.tsx': 'bảng dev',
    'apps/game/src/app/components/EventCard.tsx': 'chỉ hiện chữ (xu tuần, tên món)',
    'apps/game/src/app/screens/Profile.tsx': 'chỉ hiện tên sự kiện nguồn vật phẩm'
  };
  it('chỉ ở chỗ cho phép', () => {
    const bad: string[] = [];
    const walk = (dir: string, rel: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) { if (e.name !== 'node_modules') walk(`${dir}/${e.name}`, `${rel}${e.name}/`); continue; }
        if (!/\.tsx?$/.test(e.name) || /\.test\.tsx?$/.test(e.name)) continue;
        const path = `${rel}${e.name}`;
        if (ALLOW[path]) continue;
        const src = fs.readFileSync(`${dir}/${e.name}`, 'utf8');
        for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*'@nxt\/data'/g)) {
          const names = m[1]!.split(',').map(s => s.trim()).filter(s => s && !s.startsWith('type ')).map(s => s.split(/\s+as\s+/)[0]!.trim());
          for (const n of names) if (HOT_EXPORTS.includes(n)) bad.push(`${path}: ${n}`);
        }
      }
    };
    for (const d of ['packages/core/src', 'apps/api/src', 'apps/game/src']) if (fs.existsSync(`${ROOT}${d}`)) walk(`${ROOT}${d}`, `${d}/`);
    expect(bad).toEqual([]);
  });
});
