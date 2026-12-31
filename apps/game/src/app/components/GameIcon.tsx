// Icon tông Giấy Mực: thanh điều hướng, cửa vào các màn, huy hiệu phe và vai.
// Ảnh ở public/ui/icons/<id>.webp (128 px), id có ảnh ghi trong public/ui/icons/manifest.json (mảng id).
// Thiếu ảnh thì hiện chữ `label` trong ô tròn tối, không dùng emoji hay ký tự icon.
// Đọc manifest rồi hiện ảnh, thiếu ảnh thì hiện chữ.
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { assetUrl } from '../../assets/url';

export const GAME_ICON_IDS = [
  // Thanh điều hướng
  'nav_heroes', 'nav_home', 'nav_formation', 'nav_summon',
  // Cửa vào các màn (có cả màn của phase sau để vẽ một lần)
  'campaign', 'elite', 'tower', 'puzzle', 'dungeons', 'shop', 'quests', 'mail', 'codex', 'bag', 'equipment',
  'login', 'achievements', 'gate', 'boss', 'arena', 'expedition', 'events', 'settings',
  // Huy hiệu phe
  'fac_tamquoc', 'fac_giangho', 'fac_thanma', 'fac_luongson', 'fac_datviet',
  // Huy hiệu vai
  'role_tank', 'role_warrior', 'role_assassin', 'role_mage', 'role_support', 'role_healer', 'role_control',
  // Sơn Thủy: cột icon màn Nhà, hồ sơ, bảng thông báo, nút Chính tuyến.
  // Thẻ Tháng, Quỹ dùng ảnh có sẵn ở public/ui/events (icon_monthly, icon_fund), không lặp ở đây.
  'icon_profile', 'icon_settings', 'icon_notice', 'icon_friends', 'icon_bag', 'icon_mainline',
  // Cột Bạn bè màn Nhà.
  'icon_ban_be',
  // Cột Linh Thú màn Nhà.
  'icon_linh_thu',
  // HUD đợt A: tab Chiến của thanh đáy (mảnh cảnh 320x200 như bốn nav_* kia) và
  // icon nút phụ tròn: lọc, sắp xếp, kho, Thiên Thư Lục, ước nguyện, tự xếp, lưu, thu gọn, mở rộng, thông tin, tỉ lệ.
  'nav_battle',
  'ui_filter', 'ui_sort', 'ui_bag', 'ui_codex', 'ui_wish', 'ui_autoform', 'ui_save', 'ui_collapse', 'ui_expand', 'ui_info', 'ui_rates',
  // Binh Thư (cuốn binh pháp) thay id mail tạm ở màn Tướng.
  'ui_binhthu'
] as const;

export type GameIconId = (typeof GAME_ICON_IDS)[number];

let manifest: Promise<Set<string>> | null = null;
const known = new Set<string>();

function loadManifest() {
  manifest ??= fetch(assetUrl('/ui/icons/manifest.json'))
    .then(r => (r.ok ? r.json() : []))
    .then((ids: string[]) => {
      for (const id of ids) known.add(id);
      return known;
    })
    .catch(() => known);
  return manifest;
}

export function GameIcon({ id, size = 40, label, className = '', style }: {
  id: GameIconId;
  size?: number;
  /** Chữ thay thế khi chưa có ảnh, cũng là alt. */
  label?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const [has, setHas] = useState(() => known.has(id));
  useEffect(() => {
    let live = true;
    void loadManifest().then(k => { if (live) setHas(k.has(id)); });
    return () => { live = false; };
  }, [id]);
  const box: CSSProperties = { width: size, height: size, ...style };
  if (has) {
    // Bóng đổ mực nhẹ để icon nổi trên cả nền gỗ lẫn nền giấy; ảnh lỗi thì quay về ô chữ.
    const drop = Math.max(1, Math.round(size / 40));
    return <img src={assetUrl(`/ui/icons/${id}.webp`)} alt={label ?? id} width={size} height={size} draggable={false}
      onError={() => setHas(false)}
      className={`game-icon select-none ${className}`}
      style={{ filter: `drop-shadow(0 ${drop}px ${drop}px rgba(11, 17, 16, 0.45))`, ...box }} />;
  }
  return (
    <span className={`game-icon game-icon-fallback inline-flex items-center justify-center rounded-full text-center font-extrabold leading-none ${className}`}
      style={{ ...box, fontSize: Math.max(8, size * 0.22), background: 'var(--color-panel-2)', border: '2px solid var(--color-outline)', color: 'var(--color-cream)' }}>
      {label ?? id}
    </span>
  );
}
