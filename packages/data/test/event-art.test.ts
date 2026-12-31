// Mọi khóa art của sự kiện phải có banner ngang và dọc trong manifest, và file ảnh phải tồn tại.
import { describe, expect, it } from 'vitest';
import { eventsData } from '../src';
import manifest from '../../../apps/game/public/ui/events/manifest.json';

// Gói data không có kiểu node, nên nạp node:fs, node:url động (như home-text.test.ts).
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { existsSync(p: string): boolean };
const nodeUrl = (await import(/* @vite-ignore */ ['node', 'url'].join(':'))) as { fileURLToPath(u: string): string };
const here = (import.meta as unknown as { url: string }).url;
const PUBLIC = nodeUrl.fileURLToPath(here.replace(/packages\/data\/test\/[^/]+$/, 'apps/game/public'));
const art = manifest as Record<string, string>;

describe('ảnh sự kiện', () => {
  it('art của mọi sự kiện, kể cả bản lễ, có trong manifest', () => {
    const keys = [...new Set(eventsData.events.flatMap(e => (e.art ? [e.art, `${e.art}_tall`] : [])))];
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter(k => !art[k])).toEqual([]);
  });

  it('mọi đường dẫn trong manifest có file', () => {
    expect(Object.values(art).filter(p => !fs.existsSync(PUBLIC + p))).toEqual([]);
  });
});
