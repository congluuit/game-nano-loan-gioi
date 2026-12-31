// Tiếng riêng của hai skin Mùa 2, cách làm như tiếng trang phục (skin.ts): âm tự tổng hợp
// bằng script Node, một file sprite public/audio/skin/skin-s2.wav (sinh lại: node tools/audio-skin/gen-skin-s2.cjs apps/game/public/audio/skin),
// nạp lười lần đầu cần. Id âm sk2_<skin>_<loại>, không nằm trong SOUNDS.
//   chu_du_phao_hoa        basic: pháo bay huýt rồi nổ hoa nhỏ; ult: dàn pháo hoa nổ thành hàng; tc: đếm ngược ba hai một rồi nổ cả trời
//   nhi_lang_than_mua_lan  basic: trống lân tùng tùng cắc; ult: trống dồn, đầu lân đớp, chập chõa; tc: câu đối cắm sân, giấy hoa nổ
// BattleSfx phát lớp này chồng lên tiếng chiêu gốc khi hooks.skinOf(uid) cho biết tướng đang mặc skin (BattleView truyền).
import { audio } from './engine';
import { assetUrl } from '../assets/url';
import type { SoundMeta } from './sounds';

export type SkinSkillKind = 'basic' | 'ult' | 'tc';
export const SKIN_S2_IDS = ['chu_du_phao_hoa', 'nhi_lang_than_mua_lan'] as const;
export type SkinS2Id = (typeof SKIN_S2_IDS)[number];

const SHORT: Record<SkinS2Id, string> = { chu_du_phao_hoa: 'cdph', nhi_lang_than_mua_lan: 'nltml' };

/** Qua assetUrl như mọi tài nguyên public (bản có VITE_ASSET_BASE đọc từ R2 theo tên có hash). */
export const SKIN_S2_SPRITE_URL = assetUrl('/audio/skin/skin-s2.wav');

/** Vị trí từng âm trong sprite (giây), khớp dòng gen-skin-s2.cjs in ra. db: mức phối (đòn thường nhỏ, Siêu Việt to). */
export const SKIN_S2_SPRITE: Record<SkinS2Id, Record<SkinSkillKind, { at: number; dur: number; db: number }>> = {
  chu_du_phao_hoa: {
    basic: { at: 0, dur: 0.95, db: -14 },
    ult: { at: 1.05, dur: 2.3, db: -8 },
    tc: { at: 3.45, dur: 3.4, db: -7 }
  },
  nhi_lang_than_mua_lan: {
    basic: { at: 6.95, dur: 0.75, db: -13 },
    ult: { at: 7.8, dur: 2.4, db: -8 },
    tc: { at: 10.3, dur: 2.7, db: -7 }
  }
};

export const isSkinS2 = (skin: string | null | undefined): skin is SkinS2Id => !!skin && skin in SHORT;
export const skinS2SoundId = (skin: SkinS2Id, kind: SkinSkillKind) => `sk2_${SHORT[skin]}_${kind}`;

/** Mức phối như âm trận: theo tốc độ trận, đòn thường ưu tiên thấp và có cool để đội đông không kêu dồn. */
function meta(skin: SkinS2Id, kind: SkinSkillKind, db: number): Partial<SoundMeta> {
  const label = `${skin === 'chu_du_phao_hoa' ? 'Chu Du Pháo Hoa' : 'Nhị Lang Múa Lân'} ${kind}`;
  return kind === 'basic'
    ? { label, group: 'hit', db, pri: 3, max: 2, cool: 0.25, pv: 0.05, follow: 'sim' }
    : { label, group: 'hit', db, pri: 7, max: 1, cool: 0.4, pv: 0, follow: 'sim' };
}

let loading: Promise<boolean> | null = null;
let ready = false;

/** Nạp sprite một lần (BattleSfx gọi khi đội có tướng mặc một trong hai skin). Trả false khi nạp hỏng. */
export function preloadSkinS2Sfx(): Promise<boolean> {
  loading ??= audio
    .loadSprite(
      SKIN_S2_SPRITE_URL,
      Object.fromEntries(
        SKIN_S2_IDS.flatMap(s =>
          (Object.keys(SKIN_S2_SPRITE[s]) as SkinSkillKind[]).map(k => {
            const e = SKIN_S2_SPRITE[s][k];
            return [skinS2SoundId(s, k), { at: e.at, dur: e.dur, meta: meta(s, k, e.db) }];
          })
        )
      )
    )
    .then(() => { ready = true; return true; }, () => { loading = null; return false; });
  return loading;
}

/**
 * Lớp tiếng skin cho một chiêu. Chưa nạp xong thì im (trận không chờ âm) và bắt đầu nạp. Trả true khi đã phát.
 * engine: BattleSfx truyền engine của nó (trang thử dùng engine giả).
 */
export function skinSkillSfx(skin: string | null | undefined, kind: SkinSkillKind, o: { pan?: number } = {}, engine = audio): boolean {
  if (!isSkinS2(skin)) return false;
  if (!ready) { void preloadSkinS2Sfx(); return false; }
  if (kind !== 'basic') engine.duckMusic(kind === 'tc' ? -6 : -4, kind === 'tc' ? 2 : 1.2);
  return !!engine.play(skinS2SoundId(skin, kind), o);
}

/** Phát thử ở Phòng Thay Đồ hay màn mở skin (tiếng Siêu Việt của skin). Lần đầu chưa nạp thì phát khi nạp xong. */
export function skinPreviewSfx(skin: string | null | undefined, kind: SkinSkillKind = 'tc'): boolean {
  if (!isSkinS2(skin)) return false;
  if (ready) return skinSkillSfx(skin, kind);
  void preloadSkinS2Sfx().then(ok => { if (ok) skinSkillSfx(skin, kind); });
  return false;
}
