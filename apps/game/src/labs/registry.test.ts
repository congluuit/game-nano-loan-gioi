// Mọi trang .html của apps/game phải có trong labs/registry.json (trang admin, tab Công cụ test, đọc danh mục này) và mọi mục
// của danh mục phải trỏ tới file có thật. Thêm trang lab mới mà quên đăng ký thì test này fail.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import registry from './registry.json';

const ROOT = resolve(import.meta.dirname, '../..');
const SKIP = new Set(['node_modules', 'android', 'ios', 'public', '.wrangler', '.vite']);

function htmlFiles(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (SKIP.has(e.name) || e.name.startsWith('dist') || e.name.startsWith('.')) continue;
      htmlFiles(join(dir, e.name), out);
    } else if (e.name.endsWith('.html')) {
      out.push(relative(ROOT, join(dir, e.name)).replace(/\\/g, '/'));
    }
  }
  return out;
}

interface Lab {
  id: string;
  name: string;
  group: string;
  file: string;
  path: string;
  desc: string;
  params: Array<{ key: string; value: string; values?: string[]; desc: string }>;
  presets?: Array<{ label: string; query: string }>;
}

const labs = registry.labs as Lab[];

describe('labs/registry.json', () => {
  it('mọi trang .html đều có trong danh mục', () => {
    const listed = new Set(labs.map(l => l.file));
    const missing = htmlFiles(ROOT).filter(f => !listed.has(f));
    expect(missing, `Thêm các trang này vào apps/game/src/labs/registry.json: ${missing.join(', ')}`).toEqual([]);
  });

  it('mọi mục trỏ tới file có thật và path khớp file', () => {
    for (const l of labs) {
      expect(existsSync(join(ROOT, l.file)), `${l.id}: không có file ${l.file}`).toBe(true);
      const want = l.file === 'index.html' ? '/' : `/${l.file}`;
      expect(l.path, `${l.id}: path phải là ${want}`).toBe(want);
    }
  });

  it('id không trùng, nhóm có thật, đủ chữ', () => {
    const groups = new Set(registry.groups.map(g => g.id));
    const ids = labs.map(l => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of labs) {
      expect(groups.has(l.group), `${l.id}: nhóm ${l.group} chưa khai`).toBe(true);
      expect(l.name.trim() && l.desc.trim(), `${l.id}: thiếu tên hay mô tả`).toBeTruthy();
      const keys = l.params.map(p => p.key);
      expect(new Set(keys).size, `${l.id}: tham số trùng`).toBe(keys.length);
      for (const p of l.params) expect(p.desc.trim(), `${l.id}: tham số ${p.key} thiếu mô tả`).toBeTruthy();
      for (const pr of l.presets ?? []) expect(pr.query.startsWith('?'), `${l.id}: preset ${pr.label} không có dấu ? đầu`).toBe(false);
    }
  });

  // Trang admin đánh dấu trang nào có trên bản deploy theo buildPaths (production) và labBuildPaths (chỉ bản build có VITE_LABS=1).
  const cfg = readFileSync(join(ROOT, 'vite.config.ts'), 'utf8');
  const toPath = (f: string) => (f === 'index.html' ? '/' : `/${f}`);

  it('buildPaths khớp trang build production của vite.config.ts, không có trang lab nào', () => {
    const inputs = [...cfg.matchAll(/resolve\(import\.meta\.dirname, '([^']+\.html)'\)/g)].map(m => toPath(m[1]!));
    expect(inputs).toEqual(['/']);
    expect([...registry.buildPaths].sort()).toEqual(inputs.sort());
  });

  it('labBuildPaths khớp LAB_PAGES của vite.config.ts, đều là trang lab đã đăng ký và không trùng buildPaths', () => {
    const m = /const LAB_PAGES = \[([^\]]*)\]/.exec(cfg);
    expect(m, 'vite.config.ts phải khai LAB_PAGES').toBeTruthy();
    const pages = [...m![1]!.matchAll(/'([^']+\.html)'/g)].map(x => toPath(x[1]!));
    expect([...registry.labBuildPaths].sort()).toEqual(pages.sort());
    const labPaths = new Set(labs.filter(l => l.group !== 'game').map(l => l.path));
    for (const p of registry.labBuildPaths) {
      expect(labPaths.has(p), `${p}: chưa đăng ký là trang lab`).toBe(true);
      expect(registry.buildPaths, `${p}: trang lab không được nằm trong buildPaths`).not.toContain(p);
    }
  });

  it('bản build production bỏ trang lab trừ khi có VITE_LABS=1', () => {
    expect(cfg).toMatch(/mode !== 'production' \|\| loadEnv\(mode, import\.meta\.dirname, 'VITE_'\)\['VITE_LABS'\] === '1'/);
  });
});
