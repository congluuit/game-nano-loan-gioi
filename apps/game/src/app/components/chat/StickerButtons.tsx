// Ô chọn sticker dùng chung cho chat và chat bang: sticker Tiệm Meme đang có đứng trước, rồi bộ sticker bang; cuối là lối sang tiệm.
import { defaultContent, isUnlocked, ownedStickers } from '@nxt/core';
import { stickerData } from '@nxt/data';
import { guildStickers } from '../../../net/guild';
import { t } from '../../../i18n';
import { selState, useGame } from '../../store';
import { uiSfx } from '../kit';
import { Sticker, stickerName } from '../guild/common';

export function StickerButtons({ onPick, disabled, size = 56, testId = 'chat-sticker' }: { onPick: (id: string) => void; disabled?: boolean; size?: number; testId?: string }) {
  const state = useGame(selState);
  const mine = ownedStickers(state).map(s => s.id);
  const more = isUnlocked('meme_shop', state, defaultContent()) && mine.length < stickerData.stickers.length;
  return (
    <>
      {[...mine, ...guildStickers()].map(id => (
        <button key={id} type="button" onClick={() => onPick(id)} data-sfx="none" data-testid={`${testId}-${id}`} aria-label={stickerName(id)} disabled={disabled}>
          <Sticker id={id} size={size} />
          <span>{stickerName(id)}</span>
        </button>
      ))}
      {more && (
        <button type="button" className="gd-sticker-more" data-sfx="none" onClick={() => { uiSfx(); useGame.getState().openShop('tiem_meme'); }} data-testid={`${testId}-shop`}>
          {t('stickers.more')}
        </button>
      )}
    </>
  );
}
