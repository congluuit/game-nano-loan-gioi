// Nạp đúng một con rối tướng cho mini game. Không dùng loadRigs của trận vì hàm đó tải mọi tướng trong manifest,
// còn trang playable chỉ cần một atlas (khoảng 100 KB). Runtime con rối dùng lại của trận, chỉ đọc.
import { Assets } from 'pixi.js';
import type { Spritesheet } from 'pixi.js';
import { Puppet } from '../battle/puppet/Puppet';
import type { RigDef } from '../battle/puppet/types';
import { assetUrl } from '../assets/url';

export type MiniHeroId = 'lu_bo' | 'tru_bat_gioi' | 'thanh_giong';

export const HERO_NAMES: Record<MiniHeroId, string> = {
  lu_bo: 'Lữ Bố',
  tru_bat_gioi: 'Trư Bát Giới',
  thanh_giong: 'Thánh Gióng'
};

export async function loadHeroPuppet(id: MiniHeroId, rigBase: string): Promise<Puppet | null> {
  try {
    const base = `${rigBase}${id}/`;
    const rig = (await (await fetch(assetUrl(base + 'rig.json'))).json()) as RigDef;
    const sheet = (await Assets.load(assetUrl(base + (rig.atlas ?? 'atlas.json')))) as Spritesheet;
    return new Puppet(rig, n => sheet.textures[n]!);
  } catch (err) {
    console.warn('[minigame] không nạp được rối tướng', id, err);
    return null;
  }
}
