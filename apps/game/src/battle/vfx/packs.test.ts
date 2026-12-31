// Bảng gói VFX (packOwners.ts) phủ đủ: mọi khóa hiệu ứng riêng x_* dùng tới ảnh của một gói (dò tĩnh bằng packScan.ts) thì
// mọi đơn vị có thể phát khóa đó (tướng, quái, skin, Linh Thú theo tên khóa, và mọi chủ timeline dùng khóa) đều kéo gói đó
// theo packsFor. Thiếu là trận có tướng đó vẽ thiếu ảnh (hiệu ứng tự bỏ phần ảnh, không lỗi, nhưng mất hình).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { heroes, petData, skinData } from '@nxt/data';
import { keysUsing } from './packScan';
import type { PackTokens } from './packScan';
import { PACK_OWNERS, PACK_SCAN, packsFor } from './packOwners';
import { VFX_FILES } from './library';

const src = (file: string) => readFileSync(fileURLToPath(new URL(`./custom/${file}`, import.meta.url)), 'utf8');

/** Mọi id có thể có mặt trong danh sách preloadHeroes (tướng, quái, skin) và id Linh Thú. */
const ids = new Set<string>([...Object.keys(heroes), ...skinData.skins.map(s => s.id), ...petData.order]);

/** Chủ của từng khóa timeline (như skills.test.ts), cộng khóa skin và chiêu Linh Thú. */
const owner = new Map<string, string[]>();
const own = (k: string, id: string) => { const l = owner.get(k) ?? []; l.push(id); owner.set(k, l); };
for (const h of Object.values(heroes)) {
  for (const s of [h.basic, h.ultimate, h.transcend, ...(h.phases ?? []).flatMap(p => [p.basic, p.ultimate])]) if (s) own(s.id, h.id);
  own(`passive_${h.id}`, h.id);
  own(`passive_${h.id}_done`, h.id);
  for (const s of [h.basic, h.ultimate, h.transcend]) if (s) own(`${s.id}_beat`, h.id);
  own(`phase_${h.id}_0`, h.id);
  (h.phases ?? []).forEach((_, i) => own(`phase_${h.id}_${i + 1}`, h.id));
}
for (const id of petData.order) own(petData.pets[id]!.skill.id, id);

/** Khóa x_* -> các id dùng nó trong timeline. */
const users = new Map<string, Set<string>>();
for (const file of Object.values(VFX_FILES)) {
  for (const [key, v] of Object.entries(file.skills)) {
    const at = key.indexOf('@');
    const who = at >= 0 ? [key.slice(at + 1)] : owner.get(key) ?? [];
    for (const m of JSON.stringify(v).matchAll(/"(x_[a-z0-9_]+)"/g)) {
      const s = users.get(m[1]!) ?? new Set<string>();
      for (const w of who) s.add(w);
      users.set(m[1]!, s);
    }
  }
}

const skinIds = new Set(skinData.skins.map(s => s.id));

/** Id có thể phát khóa k: id có tên là tiền tố của khóa (x_<tướng>_, x_skin_<skin>_) và mọi chủ timeline dùng khóa. */
function emitters(k: string): string[] {
  const out = new Set(users.get(k) ?? []);
  for (const id of ids) {
    if (skinIds.has(id) ? k.startsWith(`x_skin_${id}_`) : k.startsWith(`x_${id}_`) && !k.startsWith('x_skin_')) out.add(id);
  }
  return [...out];
}

describe('Bảng gói VFX', () => {
  it('mọi gói trong bảng dò có dòng trong PACK_OWNERS', () => {
    for (const id of Object.keys(PACK_SCAN)) expect(PACK_OWNERS[id], id).toBeDefined();
  });

  it('mọi khóa x_* dùng ảnh của gói kéo đúng gói đó', () => {
    const missing: string[] = [];
    const need: Record<string, Set<string>> = {};
    for (const [pack, scan] of Object.entries(PACK_SCAN)) {
      const keys = keysUsing(src(scan.file), scan.map, scan.tokens as PackTokens);
      if (!keys.size) missing.push(`${pack}: không khóa nào dùng (dấu hiệu sai?)`);
      for (const k of keys) {
        for (const id of emitters(k)) {
          (need[pack] ??= new Set()).add(id);
          if (!packsFor([id]).includes(pack)) missing.push(`${pack}: ${id} (khóa ${k})`);
        }
      }
    }
    if (process.env.PRINT_PACKS) console.log(JSON.stringify(Object.fromEntries(Object.entries(need).map(([k, v]) => [k, [...v].sort()])), null, 1));
    expect(missing).toEqual([]);
  });

  it('gói skin và atlas tướng riêng theo đúng id', () => {
    for (const s of skinData.skins) {
      const has = (() => { try { return !!readFileSync(fileURLToPath(new URL(`./custom/skins/${s.id}.ts`, import.meta.url))); } catch { return false; } })();
      if (has) expect(packsFor([s.id]), s.id).toContain(`/vfx/skins/${s.id}/atlas`);
    }
    expect(packsFor(['ong_tao'])).toContain('/vfx/p51/ong_tao/atlas');
    expect(packsFor(['dai_hiep_doi_no'])).toContain('/vfx/p51/dai_hiep_doi_no/atlas');
  });

  it('id lạ không kéo gói nào, id rỗng cũng vậy', () => {
    expect(packsFor(['khong_co_tuong_nay'])).toEqual([]);
    expect(packsFor([])).toEqual([]);
  });
});
