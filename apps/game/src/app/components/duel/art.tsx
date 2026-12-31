// Ảnh của Giải Cân Não ở public/ui/duel. READY false thì dùng tranh có sẵn và hình vẽ trong mã.
import { assetUrl } from '../../../assets/url';

export const DUEL_ART_READY = true;
const at = (name: string, spare: string) => assetUrl(DUEL_ART_READY ? `/ui/duel/${name}.webp` : spare);

export const duelArt = {
  bg: at('bg_tall', '/ui/summit/bg.webp'),
  banner: at('bg', '/ui/modes/summit.webp')
};
/** Nền sân của lượt và của trận (đường dẫn trong public). */
export const DUEL_STAGE = 'bg/ch10.webp';

/** Huy Hiệu của lượt: hình lục giác khắc não hai múi, khác hẳn đồng tiền tròn. */
export function DuelCoin({ size = 20 }: { size?: number }) {
  if (DUEL_ART_READY) return <img src={assetUrl('/ui/duel/coin.webp')} alt="" width={size} height={size} draggable={false} style={{ flex: 'none' }} />;
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden style={{ flex: 'none' }}>
      <path d="M16 2 28 9v14l-12 7-12-7V9z" fill="#6f9c8c" stroke="#14201d" strokeWidth="3" strokeLinejoin="round" />
      <path d="M16 9c-5-2-8 1-7 4-2 2-1 6 2 6 1 4 4 4 5 3 1 1 4 1 5-3 3 0 4-4 2-6 1-3-2-6-7-4z" fill="#ead9b8" stroke="#14201d" strokeWidth="2" strokeLinejoin="round" />
      <path d="M16 9v13M12 14c1 0 2 1 2 2M20 14c-1 0-2 1-2 2" fill="none" stroke="#14201d" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function LockGlyph({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden>
      <path d={on ? 'M7 11V8a5 5 0 0 1 10 0v3' : 'M7 11V8a5 5 0 0 1 9.6-2'} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="4.5" y="11" width="15" height="10" rx="2.5" fill="currentColor" />
    </svg>
  );
}
