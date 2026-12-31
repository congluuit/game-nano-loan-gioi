// Ảnh của Liên Hoan Bang, do art/guild_party/build.py xuất ra public/ui/party. READY false thì dùng nền Chương 10 và hình vẽ trong mã.
import { assetUrl } from '../../../assets/url';

export const PARTY_ART_READY = true;

export const partyBg = () => assetUrl(PARTY_ART_READY ? '/ui/party/bg.webp' : '/bg/ch10.webp');
export const quizArt = (key: string) => assetUrl(`/ui/party/q/${key}.webp`);

const INK = '#14201d';

/** Mâm cỗ ba mức, mức cao thêm món. */
export function TrayArt({ level, size = 56 }: { level: number; size?: number }) {
  if (PARTY_ART_READY) return <img src={assetUrl(`/ui/party/tray_${level}.webp`)} alt="" width={size} height={size} draggable={false} />;
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden stroke={INK} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
      <path d="M12 47h40l-5 9H17z" fill="#6d4f38" />
      <ellipse cx="32" cy="44" rx="28" ry="9" fill="#8a6547" />
      <ellipse cx="32" cy="42" rx="22" ry="6" fill="#a98360" strokeWidth="1.6" />
      <path d="M13 35h15c0 6-3 9-7.500 9S13 41 13 35z" fill="#dfe6df" />
      <path d="M14 35c1-5 12-6 13 0z" fill="#f3efe2" />
      {level >= 2 && <><path d="M35 37h17c-1 5-4 7-8.500 7S36 42 35 37z" fill="#7fa196" /><path d="M36 37c3-7 12-8 15 0z" fill="#a4553f" /></>}
      {level >= 2 && <path d="M29 30c-4-3 2-5-1-9M43 25c-3-3 2-5 0-8" fill="none" strokeWidth="1.8" stroke="#9db0a8" />}
      {level >= 3 && <><path d="M23 27h18l-3 9H26z" fill="#dfe6df" /><path d="M24 27c0-12 5-14 8-15 1 3 9 5 8 15z" fill="#b98a54" /><path d="M32 12c2-4 5-4 6-7" fill="none" strokeWidth="2" /></>}
    </svg>
  );
}

export function LixiArt({ size = 120, open = false }: { size?: number; open?: boolean }) {
  if (PARTY_ART_READY) return <img src={assetUrl(`/ui/party/lixi${open ? '_open' : ''}.webp`)} alt="" width={size} height={size} draggable={false} />;
  return (
    <svg viewBox="0 0 96 96" width={size} height={size} aria-hidden stroke={INK} strokeWidth="3.4" strokeLinejoin="round">
      {open && <path d="M28 30 32 10h32l4 20z" fill="#e9e2cd" />}
      <path d="M20 26h56v60H20z" fill="#9b3d2d" />
      <path d={open ? 'M20 26 34 8h28l14 18z' : 'M20 26h56L60 46H36z'} fill="#7f2f23" fillOpacity={open ? 0.55 : 1} />
      <circle cx="48" cy={open ? 56 : 48} r="10" fill="#c9ac6d" />
      <path d={`M44 ${open ? 52 : 44}h8v8h-8z`} fill="#9b3d2d" strokeWidth="2.2" />
      <path d="M30 74h36" stroke="#c9ac6d" strokeWidth="2.4" />
    </svg>
  );
}
