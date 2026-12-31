// Trang phục: câu trong trận theo skin. Mặc skin thì câu skin cùng loại (text/skins.vi.json barks), thiếu loại thì
// câu gốc; skin không thuộc tướng hoặc không mặc thì câu gốc; kill, lose không có câu gốc nên im.
import { describe, expect, it } from 'vitest';
import { skinData, skinTextOf } from '@nxt/data';
import { HERO_BARKS, skinBark, skinBarkText } from './barks';
import type { SkinBarkKind } from './barks';

const BASE: Record<SkinBarkKind, 'enter' | 'ult' | 'down' | 'win' | null> = { enter: 'enter', ult: 'ult', kill: null, hurt: 'down', win: 'win', lose: null };
const KINDS = Object.keys(BASE) as SkinBarkKind[];

describe('skinBark', () => {
  it('mỗi skin, mỗi loại: câu skin nếu có, không thì câu gốc cùng loại', () => {
    for (const s of skinData.skins) {
      const own = skinTextOf(s.id).barks ?? {};
      for (const k of KINDS) {
        const said = skinBark(s.heroId, s.id, k);
        const list = own[k];
        if (list?.length) expect(list).toContain(said);
        else if (BASE[k]) expect(HERO_BARKS[s.heroId]?.[BASE[k]!] ?? [undefined]).toContain(said);
        else expect(said).toBeUndefined();
      }
    }
  });

  it('không mặc hoặc skin của tướng khác thì câu gốc', () => {
    expect(HERO_BARKS.lu_bo!.enter).toContain(skinBark('lu_bo', null, 'enter'));
    expect(HERO_BARKS.lu_bo!.down).toContain(skinBark('lu_bo', undefined, 'hurt'));
    expect(HERO_BARKS.tao_thao!.win).toContain(skinBark('tao_thao', 'lu_bo_chu_re', 'win'));
    expect(skinBark('lu_bo', null, 'kill')).toBeUndefined();
  });

  it('chữ cho phông bóng thoại gồm mọi câu skin', () => {
    const text = skinBarkText();
    for (const s of skinData.skins) for (const l of Object.values(skinTextOf(s.id).barks ?? {}).flat()) expect(text).toContain(l);
  });
});
