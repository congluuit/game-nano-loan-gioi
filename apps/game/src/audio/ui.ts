// Âm nút bấm cho toàn app bằng một bộ nghe click duy nhất, không phải sửa từng nút.
// Mặc định: nút vàng (.btn-gold) kêu "xác nhận", nút khác kêu "bấm". Ép riêng bằng data-sfx="click|confirm|back|reward|none".
import { audio } from './engine';
import type { SoundId } from './sounds';

const KIND: Record<string, SoundId> = { click: 'ui_click', confirm: 'ui_confirm', back: 'ui_back', reward: 'ui_reward' };

export function installUiSounds(root: Document | HTMLElement = document) {
  const onClick = (ev: Event) => {
    const el = (ev.target as Element | null)?.closest?.('[data-sfx], button, [role="button"], a[href]');
    if (!el || (el as HTMLButtonElement).disabled) return;
    const kind = el.getAttribute('data-sfx') ?? (el.classList.contains('btn-gold') ? 'confirm' : 'click');
    if (kind === 'none') return;
    audio.play(KIND[kind] ?? 'ui_click');
  };
  root.addEventListener('click', onClick, true);
  return () => root.removeEventListener('click', onClick, true);
}
