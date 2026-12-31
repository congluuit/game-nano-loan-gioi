// Soát dữ liệu VFX chiêu Linh Thú (skills/pets.json): mỗi chiêu Linh Thú của packages/data có timeline v2 và bản cũ,
// không chiêu thừa, mọi fx x_* có trong vfx/custom/pets.ts, mảnh atlas mà custom/pets.ts dùng có trong public/vfx/pets/atlas.json.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { petData } from '@nxt/data';
import pets from './skills/pets.json';
import type { SkillVfx } from './types';

const file = pets as unknown as { heroes: Record<string, unknown>; skills: Record<string, SkillVfx> };
const src = readFileSync(fileURLToPath(new URL('./custom/pets.ts', import.meta.url)), 'utf8');
const atlas = JSON.parse(readFileSync(fileURLToPath(new URL('../../../public/vfx/pets/atlas.json', import.meta.url)), 'utf8')) as { frames: Record<string, unknown> };

describe('VFX chiêu Linh Thú', () => {
  const ids = petData.order.map(id => petData.pets[id]!.skill.id);

  it('mỗi chiêu Linh Thú có dữ liệu, không thừa', () => {
    expect(Object.keys(file.skills).sort()).toEqual([...ids].sort());
    for (const id of ids) {
      const v = file.skills[id]!;
      expect(v.timelineV2?.length, id).toBeGreaterThan(0);
      expect(v.timeline?.length, id).toBeGreaterThan(0);
    }
  });

  it('hiệu ứng riêng có trong custom/pets.ts, đặt lúc lấy đà và lúc chạm', () => {
    for (const id of ids) {
      const tl = file.skills[id]!.timelineV2!;
      const xs = tl.filter(e => e.fx.startsWith('x_'));
      for (const e of xs) expect(src.includes(`${e.fx}:`), `${id}: ${e.fx}`).toBe(true);
      expect(xs.some(e => e.t < 0), `${id}: thiếu pha lấy đà`).toBe(true);
      expect(xs.some(e => e.t === 0), `${id}: thiếu pha chạm`).toBe(true);
    }
  });

  it('mảnh atlas dùng trong custom/pets.ts có trong atlas.json', () => {
    const used = new Set([...src.matchAll(/'(pet_[a-z]+[A-Za-z0-9_]*)'/g)].map(m => m[1]!));
    const ramps = new Set([...src.matchAll(/registerRamp\('([a-z_]+)'/g)].map(m => m[1]!));
    for (const n of used) if (!ramps.has(n)) expect(atlas.frames[n], n).toBeDefined();
  });
});
