// Tiếng Phòng Thay Đồ (trang phục tướng). UI gọi:
//   skinUiSfx('open')      mở Phòng Thay Đồ
//   skinUiSfx('browse')    lướt thử một áo trong danh sách
//   skinUiSfx('equip')     bấm Mặc
//   skinUiSfx('unequip')   bấm Cởi (về hình gốc)
//   skinUiSfx('unlock')    màn mở skin mới (đoạn nhạc ngắn vui, hạ nhạc nền)
// Âm tự tổng hợp, một file sprite public/audio/skin/skin-ui.wav (sinh lại bằng node tools/audio-skin/gen-skin-ui.cjs apps/game/public/audio/skin).
// File nạp lười ở lần gọi đầu hoặc khi gọi preloadSkinSfx() lúc vào màn Tướng; lần đầu chưa nạp xong thì phát ngay khi xong.
import { audio } from './engine';
import { assetUrl } from '../assets/url';

export const SKIN_UI_KINDS = ['open', 'browse', 'equip', 'unequip', 'unlock'] as const;
export type SkinUiKind = (typeof SKIN_UI_KINDS)[number];

/** Qua assetUrl như mọi tài nguyên public (bản có VITE_ASSET_BASE đọc từ R2 theo tên có hash). */
export const SKIN_SPRITE_URL = assetUrl('/audio/skin/skin-ui.wav');

/** Vị trí từng âm trong sprite (giây), khớp gen-skin-ui.cjs. */
export const SKIN_SPRITE: Record<SkinUiKind, { at: number; dur: number; db: number }> = {
  open: { at: 0, dur: 0.9, db: -8 },
  browse: { at: 1, dur: 0.25, db: -12 },
  equip: { at: 1.35, dur: 0.8, db: -7 },
  unequip: { at: 2.25, dur: 0.6, db: -9 },
  unlock: { at: 2.95, dur: 2.2, db: -5 }
};

export const skinUiSoundId = (kind: SkinUiKind) => `sk_ui_${kind}`;

let loading: Promise<boolean> | null = null;

/** Nạp sprite một lần. Trả false khi nạp hỏng (không có mạng, trình duyệt không giải mã được). */
export function preloadSkinSfx(): Promise<boolean> {
  loading ??= audio
    .loadSprite(
      SKIN_SPRITE_URL,
      Object.fromEntries(
        SKIN_UI_KINDS.map(k => {
          const e = SKIN_SPRITE[k];
          return [skinUiSoundId(k), { at: e.at, dur: e.dur, meta: { label: `Trang phục ${k}`, db: e.db, max: 1, cool: k === 'browse' ? 0.06 : 0.2 } }];
        })
      )
    )
    .then(() => true, () => { loading = null; return false; });
  return loading;
}

let ready = false;

/** Phát tiếng Phòng Thay Đồ. Trả true khi phát ngay; lần đầu chưa nạp thì phát khi nạp xong (trừ browse) và trả false. */
export function skinUiSfx(kind: SkinUiKind): boolean {
  const go = () => {
    if (kind === 'unlock') audio.duckMusic(-8, 2.4);
    return audio.play(skinUiSoundId(kind));
  };
  if (ready) return go();
  void preloadSkinSfx().then(ok => {
    if (!ok) return;
    ready = true;
    if (kind !== 'browse') go();
  });
  return false;
}
