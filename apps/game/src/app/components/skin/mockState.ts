// Save giả của mock ?mockskin (xem mock.ts), tách riêng khỏi store để test được ở node.
import { defaultContent } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { skinData } from '@nxt/data';

const HEROES = ['lu_bo', 'gia_cat_luong', 'na_tra', 'thanh_giong'];

export function mockSkinState(s: PlayerState, mode: string): PlayerState {
  const gc = defaultContent();
  const star = gc.progression.awaken.star;
  const heroes = { ...s.heroes };
  for (const id of HEROES) {
    const h = heroes[id];
    heroes[id] = {
      ...(h ?? { level: 1, star, awakened: false, transcend: 0, equip: [null, null, null, null, null], artifactLv: 0 }),
      level: Math.max(h?.level ?? 1, 60),
      star: Math.max(h?.star ?? 0, star),
      awakened: mode === 'none' ? !!h?.awakened : id === 'thanh_giong' ? true : !!h?.awakened
    };
  }
  const items = { ...s.items };
  const equipped: Record<string, string> = { ...(s.skins?.equipped ?? {}) };
  if (mode !== 'none') {
    const own = mode === 'all' ? skinData.skins : skinData.skins.filter(d => d.id !== 'gia_cat_luong_ong_do');
    for (const d of own) if (d.item) items[d.item] = Math.max(items[d.item] ?? 0, 1);
    if (mode === 'unlock') delete equipped.lu_bo;
    else equipped.lu_bo = 'lu_bo_chu_re';
    if (mode === 'all') for (const d of skinData.skins) equipped[d.heroId] = d.id;
  }
  return { ...s, heroes, items, skins: { ...s.skins, equipped } };
}
