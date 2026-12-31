// HUD đỉnh dùng chung: một khối cho mọi màn có tab, thay home-top của Nhà và TopBar của màn con.
// Trái: avatar tròn trong khung bậc (ảnh public/ui/frames/avatar_<bậc>.webp, 256x256, lỗ tròn 74% ở tâm; chưa tải được thì vẽ
// vòng CSS cùng cỡ), hạt ngọc góc trên trái ghi cấp (hoặc VIP khi game chưa có cấp người chơi). Cạnh avatar: tên trên dải mực
// mờ bo tròn (không clip-path xé, tên dài co bằng FitText rồi mới xuống dòng), dưới tên là "Lực chiến" thư pháp ngà và số
// PowerNumber thư pháp vàng 22px trên lửa texture (PowerFire thay vệt cọ pw-brush; giữ bánh xe số, chạy bù từ
// store.lastSeenPower như HomePower cũ). Nhãn "Lực chiến" viết bằng font thư pháp Smooch (--font-callig).
// Không có dấu triện trước số, chữ "Lực chiến" thư pháp là đủ; màn Hồ Sơ làm cùng kiểu.
// Phải, cùng hàng với tên: CurrencyBar bản hud (số 13px không viền, viên tối, dấu cộng nửa vòng ngọc). compact: chỉ tiền
// (màn con không có tab). Không đọc state người chơi, Nhà và các màn truyền props; chỉ đọc store cho lastSeenPower.
import { useMemo, useState } from 'react';
import type { ItemId } from '@nxt/data';
import { content } from '@nxt/data';
import { defaultContent, skinOf, teamPetPower, vipLevel } from '@nxt/core';
import { teamPower } from '@nxt/sim';
import { CurrencyBar } from './CurrencyBar';
import { FitText } from './FitText';
import { Portrait } from './Portrait';
import { PowerNumber } from './PowerNumber';
import { PowerFire } from './PowerFire';
import { lineupInput, selState, useGame } from '../store';
import { focusTopup } from '../screens/Topup';
import { assetUrl } from '../../assets/url';
import './top-hud.css';

/**
 * TopHud nối sẵn store cho các màn có tab (Tướng, Chiến, Xếp trận): lực chiến đội chiến dịch cộng linh thú, avatar hồ sơ,
 * bậc khung theo VIP, nút cộng mở Nạp, 5 chạm ô vàng mở DevPanel. Màn Nhà vẫn tự truyền props vì chạm lực chiến ở Nhà
 * mở Bảng Phong Thần.
 */
export function TabHud({ className = '' }: { className?: string }) {
  const state = useGame(selState);
  const g = useGame.getState();
  const gc = defaultContent();
  const lineup = state.lineups.campaign;
  const power = useMemo(() => teamPower(lineupInput(state), content) + teamPetPower(state, gc), [lineup, state.heroes, state.equipment, state.pets]);
  const avatar = state.profile.avatar && state.heroes[state.profile.avatar] ? state.profile.avatar : (lineup[0]?.heroId ?? 'lu_bo');
  return (
    <TopHud items={state.items} power={power} name={state.profile.name} avatarHeroId={avatar} skin={skinOf(state, avatar)} vip={vipLevel(state, gc)}
      onProfile={() => g.openProfile()} onPlus={() => { focusTopup('gems'); g.openTopup(); }} onSecret={() => g.setDevOpen(true)} className={className} />
  );
}

export interface TopHudProps {
  /** state.items của người chơi. */
  items: Readonly<Record<ItemId, number>>;
  /** Lực chiến đội chiến dịch (teamPower + teamPetPower). Không truyền thì ẩn dòng lực chiến. */
  power?: number;
  name?: string;
  /** Tướng làm chân dung (profile.avatar hoặc tướng đầu đội). */
  avatarHeroId?: string;
  skin?: string;
  /** VIP, quyết định bậc khung: 0 bậc 1, 1 đến 3 bậc 2, 4 đến 7 bậc 3, từ 8 bậc 4. */
  vip?: number;
  /** Cấp người chơi trong hạt ngọc góc khung. Game chưa có cấp thì bỏ trống, hạt ngọc ghi VIP khi VIP lớn hơn 0. */
  level?: number;
  onProfile?: () => void;
  /** Chạm vào dòng lực chiến (Nhà mở Bảng Phong Thần). Không truyền thì chạm lực chiến cũng mở hồ sơ. */
  onPower?: () => void;
  /** Bấm dấu cộng cạnh tiền (chỉ ô trong plus, mặc định chỉ kim cương). */
  onPlus?: (item: ItemId) => void;
  plus?: readonly ItemId[];
  /** 5 chạm vào ô vàng (mở DevPanel). */
  onSecret?: () => void;
  /** Màn con: chỉ hàng tiền, canh phải. */
  compact?: boolean;
  /** Ô tiền hiện (chuyền cho CurrencyBar), bỏ trống là bộ mặc định; Chiêu Mộ hiện phù của banner và kim cương. */
  show?: readonly ItemId[];
  className?: string;
}

/** Bậc khung avatar theo VIP (tạm; sau có thể theo thành tựu). */
export const frameTier = (vip: number) => (vip >= 8 ? 4 : vip >= 4 ? 3 : vip >= 1 ? 2 : 1);

const HUD_PLUS: readonly ItemId[] = ['kimcuong'];

/** Khung lỗi tải một lần thì cả phiên vẽ vòng CSS, không thử lại từng lần mount. */
const frameBad = new Set<number>();

/**
 * Avatar tròn trong khung bậc. Ảnh khung đè lên chân dung (z trên), chân dung là hình tròn ở tâm chiếm 74% cạnh khung
 * (lỗ ảnh d188/256, mép vòng phủ 1px). Đang tải hoặc lỗi thì vòng CSS cùng cỡ đứng thay.
 */
export function AvatarFrame({ heroId, skin, tier, badge, className = '' }: {
  heroId: string; skin?: string; tier: number; badge?: string; className?: string;
}) {
  const t = Math.min(4, Math.max(1, tier));
  const [ok, setOk] = useState(false);
  const [bad, setBad] = useState(frameBad.has(t));
  return (
    <span className={`avatar-frame is-t${t} ${ok ? 'has-img' : ''} ${className}`}>
      <Portrait heroId={heroId} skin={skin} className="avatar-frame-face" />
      <span className="avatar-frame-ring" aria-hidden />
      {!bad && (
        <img src={assetUrl(`/ui/frames/avatar_${t}.webp`)} alt="" draggable={false} className="avatar-frame-img"
          onLoad={() => setOk(true)} onError={() => { frameBad.add(t); setBad(true); }} />
      )}
      {badge && <span className="avatar-frame-lv num">{badge}</span>}
    </span>
  );
}

export function TopHud({ items, power, name, avatarHeroId, skin, vip = 0, level, onProfile, onPower, onPlus, plus = HUD_PLUS, onSecret, compact, show, className = '' }: TopHudProps) {
  const cur = <CurrencyBar items={items} variant="hud" className="top-hud-cur" onSecret={onSecret} plus={plus} onPlus={onPlus} {...(show ? { show } : {})} />;
  if (compact) {
    return <div className={`top-hud is-compact safe-top ${className}`} data-testid="top-hud">{cur}</div>;
  }
  const badge = level !== undefined ? String(level) : vip > 0 ? `VIP ${vip}` : undefined;
  return (
    <div className={`top-hud safe-top ${className}`} data-testid="top-hud">
      {avatarHeroId && (
        <button type="button" className="top-hud-av" onClick={onProfile} data-testid="home-profile" aria-label="Hồ sơ">
          {/* Khung bậc 3, 4 thở nhẹ (fx-breathe mức thấp, quầng kim nhũ hay bảy sắc sau khung). */}
          <AvatarFrame heroId={avatarHeroId} skin={skin} tier={frameTier(vip)} badge={badge}
            className={frameTier(vip) >= 3 ? `fx-breathe fx-breathe-lo top-hud-breathe is-t${frameTier(vip)}` : ''} />
        </button>
      )}
      <div className="top-hud-id">
        <div className="top-hud-row">
          <button type="button" className="top-hud-name" onClick={onProfile} data-testid="home-name">
            <FitText min={11}>{name || 'Chủ Thiên Thư'}</FitText>
          </button>
          {cur}
        </div>
        {power !== undefined && (
          <button type="button" className="top-hud-power" onClick={onPower ?? onProfile}>
            <span className="top-hud-power-k">Lực chiến</span>
            <HudPower power={power} />
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Số lực chiến trên lửa (i; lửa): về màn mà lực chiến đội đã khác lần cuối thấy
 * (store.lastSeenPower) thì số chạy bù từ giá trị cũ lên mới và lửa bùng cao một nhịp; chạy xong thì ghi lại lastSeenPower.
 */
function HudPower({ power }: { power: number }) {
  const setSeen = useGame(s => s.setLastSeenPower);
  const [seen] = useState(() => useGame.getState().lastSeenPower);
  const catchUp = seen !== null && seen !== power;
  return (
    <span className={`top-hud-pw pw-brush ${catchUp ? 'is-catch' : ''}`} data-testid="home-power">
      <PowerFire />
      <PowerNumber value={power} from={seen} size="md" glyph={false} onSettled={setSeen} />
    </span>
  );
}
