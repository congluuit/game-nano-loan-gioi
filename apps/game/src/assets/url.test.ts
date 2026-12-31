// Test đường dẫn tài nguyên R2: bảng hash nhúng lúc build, tên có hash, đổi url trong CSS, atlas Pixi.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hashedPath } from './url';
import { assetTable, rewriteRefs, scanAssets } from '../../build/assets';

const g = globalThis as { __NXT_ASSETS__?: unknown };

afterEach(() => { delete g.__NXT_ASSETS__; vi.resetModules(); });

describe('assetUrl', () => {
  it('dev và bản build không có VITE_ASSET_BASE trả nguyên', async () => {
    const { assetUrl, assetsRemote } = await import('./url');
    expect(assetsRemote()).toBe(false);
    expect(assetUrl('/ui/coin.webp')).toBe('/ui/coin.webp');
    expect(assetUrl('bg/ch01.webp')).toBe('bg/ch01.webp');
  });

  it('có bảng thì đổi sang domain tài nguyên theo hash', async () => {
    g.__NXT_ASSETS__ = { base: 'https://a.example', hashes: { '/ui/coin.webp': 'abc123', '/bg/ch01.webp': 'ff00' } };
    const { assetUrl, assetMap } = await import('./url');
    expect(assetUrl('/ui/coin.webp')).toBe('https://a.example/ui/coin.abc123.webp');
    // Đường dẫn tương đối của dữ liệu (bosses.json) tính từ gốc.
    expect(assetUrl('bg/ch01.webp')).toBe('https://a.example/bg/ch01.ff00.webp');
    // Không có trong bảng (tên đã có hash do atlas trỏ tới): ghép thẳng base.
    expect(assetUrl('/rigs/x/atlas.1234.webp')).toBe('https://a.example/rigs/x/atlas.1234.webp');
    // Gọi lại trên kết quả, thư mục cùng origin, URL lạ: giữ nguyên.
    expect(assetUrl('https://a.example/ui/coin.abc123.webp')).toBe('https://a.example/ui/coin.abc123.webp');
    expect(assetUrl('/icons/icon-192.png')).toBe('/icons/icon-192.png');
    expect(assetUrl('data:image/png;base64,AA')).toBe('data:image/png;base64,AA');
    expect(assetUrl('/ui/coin.webp?v=2')).toBe('https://a.example/ui/coin.abc123.webp?v=2');
    expect(assetMap({ a: '/ui/coin.webp', b: 3 })).toEqual({ a: 'https://a.example/ui/coin.abc123.webp' });
  });
});

describe('build/assets', () => {
  it('hashedPath chèn hash trước đuôi', () => {
    expect(hashedPath('/ui/kit/paper.webp', 'h1')).toBe('/ui/kit/paper.h1.webp');
    expect(hashedPath('/ui/a.b/noext', 'h1')).toBe('/ui/a.b/noext.h1');
  });

  it('scanAssets đổi meta.image của atlas sang tên có hash, bỏ thư mục cùng origin', () => {
    const dir = mkdtempSync(join(process.cwd(), 'node_modules', '.assets-test-'));
    try {
      mkdirSync(join(dir, 'rigs', 'x'), { recursive: true });
      mkdirSync(join(dir, 'icons'), { recursive: true });
      writeFileSync(join(dir, 'rigs', 'x', 'atlas.webp'), 'IMG');
      writeFileSync(join(dir, 'rigs', 'x', 'atlas.json'), JSON.stringify({ frames: { head: {} }, meta: { image: 'atlas.webp' } }));
      writeFileSync(join(dir, 'icons', 'icon-192.png'), 'PNG');
      const list = scanAssets(dir);
      expect(list.map(e => e.path)).toEqual(['/rigs/x/atlas.json', '/rigs/x/atlas.webp']);
      const img = list[1]!;
      const atlas = JSON.parse(list[0]!.body.toString('utf8')) as { meta: { image: string } };
      expect(atlas.meta.image).toBe(img.key.split('/').pop());
      expect(list[0]!.key).toMatch(/^rigs\/x\/atlas\.[0-9a-f]{10}\.json$/);
      expect(list[0]!.contentType).toBe('application/json');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rewriteRefs đổi url() trong CSS và href trong HTML, giữ đường dẫn lạ', () => {
    const t = assetTable([{ path: '/ui/kit/paper.webp', key: '', hash: 'h1', body: Buffer.from(''), contentType: '' }], 'https://a.example/');
    expect(rewriteRefs('a{background:url("/ui/kit/paper.webp") 0 0,url(/ui/kit/none.webp)}', t))
      .toBe('a{background:url("https://a.example/ui/kit/paper.h1.webp") 0 0,url(/ui/kit/none.webp)}');
    expect(rewriteRefs('<link href="/ui/kit/paper.webp"><img src="/icons/a.png">', t))
      .toBe('<link href="https://a.example/ui/kit/paper.h1.webp"><img src="/icons/a.png">');
  });
});
