// Chữ màn Nhà (text/home.vi.json) và Bảng thông báo (text/notices.vi.json). Luật viết
import { describe, expect, it } from 'vitest';
import { buildingTextOf, homeTextOf, noticesOf } from '../src';
import homeTextJson from '../src/text/home.vi.json';
import noticesJson from '../src/text/notices.vi.json';
import unlocks from '../src/unlocks.json';

const len = (s: string): number => [...s.normalize('NFC')].length;
/** Gạch dài, "--", emoji và ký hiệu trang trí hay gặp (mũi tên, chấm tròn, sao, dấu tích). */
const BAD = /[–—]|--|\p{Extended_Pictographic}|[←-⇿•■-◿☀-➿⬀-⯿]/u;

function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) for (const v of x) strings(v, out);
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (k !== '$comment') strings(v, out);
  return out;
}

const filled = (s: string | undefined): boolean => !!s && s.trim() !== '';

// Id công trình đọc bằng chữ từ buildings.ts của game: file đó import component game (JSX) nên data không import được.
// Gói data không có kiểu node, nên nạp node:fs, node:url động.
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: string, e: string): string };
const nodeUrl = (await import(/* @vite-ignore */ ['node', 'url'].join(':'))) as { fileURLToPath(u: string): string };
const here = (import.meta as unknown as { url: string }).url;
const BUILDINGS_SRC = fs.readFileSync(nodeUrl.fileURLToPath(here.replace(/packages\/data\/test\/[^/]+$/, 'apps/game/src/app/home/buildings.ts')), 'utf8');
const BUILDINGS = [...BUILDINGS_SRC.matchAll(/\{\s*id:\s*'([a-z_]+)',\s*feature:\s*'([a-z_]*)'/g)].map(m => ({ id: m[1] ?? '', feature: m[2] ?? '' }));

const staged = unlocks.features.filter(f => f.stage > 0).map(f => f.id);

describe('Chữ màn Nhà', () => {
  const t = homeTextOf();
  const ids = BUILDINGS;

  it('đọc được đủ 21 công trình từ buildings.ts (thêm Mê Cung thêm Miếu Xin Xăm thêm Dãy Sạp thêm Khu Tập Thể)', () => {
    expect(ids).toHaveLength(21);
  });

  it('mọi công trình có biển tên ngắn, dòng phụ, 2 đến 3 câu bảo trì', () => {
    for (const { id } of ids) {
      const b = t.buildings[id];
      expect(b, id).toBeDefined();
      if (!b) continue;
      expect(filled(b.name), id).toBe(true);
      expect(len(b.name), b.name).toBeLessThanOrEqual(14);
      expect(filled(b.sub), id).toBe(true);
      expect(len(b.sub), b.sub).toBeLessThanOrEqual(26);
      expect(b.locked.length, id).toBeGreaterThanOrEqual(2);
      expect(b.locked.length, id).toBeLessThanOrEqual(3);
      for (const s of b.locked) {
        expect(filled(s), id).toBe(true);
        expect(len(s), s).toBeLessThanOrEqual(64);
      }
      expect(new Set(b.locked).size, id).toBe(b.locked.length);
      expect(buildingTextOf(id).name).toBe(b.name);
    }
  });

  it('không có công trình thừa, biển tên không trùng', () => {
    expect(Object.keys(t.buildings).sort()).toEqual(ids.map(b => b.id).sort());
    const names = Object.values(t.buildings).map(b => b.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('feature của công trình là FeatureId có thật', () => {
    const known = new Set(unlocks.features.map(f => f.id));
    for (const { id, feature } of ids) if (feature) expect(known.has(feature), `${id}: ${feature}`).toBe(true);
  });

  it('mọi FeatureId có stage lớn hơn 0 có đúng 2 dòng mở khóa, tối đa 60 ký tự', () => {
    for (const f of staged) {
      const lines = t.unlock[f];
      expect(lines, f).toBeDefined();
      if (!lines) continue;
      expect(lines, f).toHaveLength(2);
      for (const s of lines) {
        expect(filled(s), f).toBe(true);
        expect(len(s), s).toBeLessThanOrEqual(60);
      }
    }
    for (const k of Object.keys(t.unlock)) expect(staged, `khóa thừa ${k}`).toContain(k);
  });

  it('nhãn cột icon và Chính tuyến', () => {
    for (const k of ['profile', 'settings', 'quests', 'mail', 'events', 'pass', 'topup']) {
      expect(filled(t.rail[k]), k).toBe(true);
      expect(len(t.rail[k] ?? ''), k).toBeLessThanOrEqual(12);
    }
    expect(t.mainline.label).toBe('Chính tuyến');
  });

  it('không gạch dài, emoji, ký hiệu, hai dấu cách', () => {
    for (const s of strings(homeTextJson)) {
      expect(BAD.test(s), s).toBe(false);
      expect(s, s).not.toMatch(/ {2}|^\s|\s$/);
    }
  });
});

describe('Bảng thông báo', () => {
  const n = noticesOf();

  it('có phiên bản dạng số và đủ ba tab', () => {
    expect(n.version).toMatch(/^\d+\.\d+\.\d+$/);
    for (const k of ['update', 'notice', 'mail'] as const) expect(filled(n.tabs[k]), k).toBe(true);
  });

  it('mục có id không trùng, ngày hợp lệ, tiêu đề, thân không rỗng', () => {
    expect(new Set(n.items.map(i => i.id)).size).toBe(n.items.length);
    for (const i of n.items) {
      expect(['update', 'notice', 'mail']).toContain(i.tab);
      expect(i.date, i.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(i.date)), i.id).toBe(false);
      expect(filled(i.title), i.id).toBe(true);
      expect(len(i.title), i.title).toBeLessThanOrEqual(40);
      expect(i.body.length, i.id).toBeGreaterThan(0);
      for (const s of i.body) {
        expect(filled(s), i.id).toBe(true);
        expect(len(s), s).toBeLessThanOrEqual(100);
      }
    }
  });

  it('có bản cập nhật, lời chào và quy tắc chơi đẹp', () => {
    const ids = n.items.map(i => i.id);
    for (const id of ['p17', 'welcome', 'rules']) expect(ids).toContain(id);
    const p17 = n.items.find(i => i.id === 'p17')!.body.join(' ');
    for (const w of ['Sơn Thủy', 'Thành Thiên Thư', 'Hồ sơ', 'Cài đặt', 'Bỏ hoạt ảnh tuyệt kỹ']) expect(p17).toContain(w);
  });

  it('không gạch dài, emoji, ký hiệu, hai dấu cách', () => {
    for (const s of strings(noticesJson)) {
      expect(BAD.test(s), s).toBe(false);
      expect(s, s).not.toMatch(/ {2}|^\s|\s$/);
    }
  });
});
