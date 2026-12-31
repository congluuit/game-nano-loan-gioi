// Bảng Phong Thần (đề xuất 1, ảnh tham khảo 34): lớp phủ gần kín màn trên nền mực.
//   - Ba tướng mạnh nhất của ba người đứng đầu đứng trên bục đá (ảnh boards/podium.webp của bảng xếp hạng): hạng 1 giữa và
//     cao nhất, hạng 2 trái, hạng 3 phải, trước một phông chung (art ux2/phongthan/stage.webp: núi sương thủy mặc,
//     trăng ngọc sau ghế hạng 1, trôi rất chậm). Tướng có art idle (splash/idle/idle.json) đứng toàn thân trên mặt bục bằng
//     LivingSplash: nhân vật nhún thở, uốn lắc, lay riêng, bóng đổ dưới gót. Tướng chỉ có tranh phẳng thì LivingArt trong
//     khung mép cọ (mặt nạ art ux2/phongthan/mask.webp). Ba canvas, dưới LIVING_ART_MAX_LIVE. Chưa có tranh thì chân
//     dung chibi.
//   - Huy hiệu hạng cùng bộ art với thẻ tướng (rồng kim nhũ, hổ bạc, phượng đồng, số chữ cọ ngà ở tâm đĩa) cạnh đầu mỗi
//     tướng phía ngoài, đóng dấu khi tướng vào rồi treo lắc nhẹ.
//   - Băng mực vắt chéo (art ux2/phongthan/band.webp) mang chữ "Bảng Phong Thần" và một câu hài theo ngày.
//   - Ba ô chân dung người chơi (hạng 2, 1, 3): avatar, tên, lực chiến; chạm xem đội (TeamView của Leaderboard) khi có dòng
//     bảng thật, offline thì không bấm được.
//   - Nút Bảng xếp hạng đầy đủ (Đấu Trường) và Đóng; chạm nền trống cũng đóng.
// Mở: nền mực loang vào, tranh trượt vào lệch nhịp 80 ms (hạng 3, 2, rồi 1 cuối cùng và to nhất), huy hiệu đóng dấu, băng quét
// vào. Giảm chuyển động thì hiện thẳng. Dữ liệu ở net/phongThan.ts (online bảng Đấu Trường, offline bot của mùa).
// Tự hiện mỗi ngày game một lần: phongThanDue / markPhongThanShown (localStorage, bọc try/catch), Home gọi.
// data-testid: phongthan, phongthan-seat-<hạng>, phongthan-rank-<hạng>, phongthan-band, phongthan-player-<hạng>,
// phongthan-board, phongthan-close, phongthan-offline.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { dayKey, defaultContent } from '@nxt/core';
import { teamPower } from '@nxt/sim';
import { content } from '@nxt/data';
import { gameNow, lineupInput, useGame } from '../store';
import { loadPhongThan } from '../../net/phongThan';
import type { PhongData, PhongSeat } from '../../net/phongThan';
import { LivingArt } from './LivingArt';
import { JadeButton, StoneButton } from './GameButtons';
import { LivingSplash, useHasIdle } from './LivingSplash';
import { loadSplashIds, splashUrl, useHasSplash } from './HeroSplash';
import { Portrait } from './Portrait';
import { PowerNumber } from './PowerNumber';
import { TeamView } from './Leaderboard';
import { useStillMotion } from './InkSweep';
import { audio } from '../../audio';
import { assetUrl } from '../../assets/url';
import { roleScopedKey } from '../../net/role';
import './phong-than.css';

const KEY = 'nxt-phongthan-day';
/** Khóa theo nhân vật đang chơi (net/role.ts). */
const storeKey = () => roleScopedKey(KEY);

/** Khóa ngày game hiện tại (mốc 05:00 như daily_reset). */
export function phongThanToday(now = gameNow()): string {
  return dayKey(now, defaultContent().economy.daily);
}

/** Hôm nay (ngày game) chưa tự hiện. Đọc localStorage lỗi thì coi như đã hiện để không làm phiền. */
export function phongThanDue(now = gameNow()): boolean {
  try { return localStorage.getItem(storeKey()) !== phongThanToday(now); } catch { return false; }
}

export function markPhongThanShown(now = gameNow()): void {
  try { localStorage.setItem(storeKey(), phongThanToday(now)); } catch { /* bỏ qua */ }
}

/** Câu phụ trên băng, đổi theo ngày. */
const LINES = [
  'Ba vị này cày đêm không ngủ, đừng hỏi vì sao mắt thâm.',
  'Thần tướng được ưa chuộng nhất, theo khảo sát hoàn toàn khách quan.',
  'Ngôi thần có hạn, người muốn ngồi thì vô hạn.',
  'Đứng bục cao nhất server, về nhà vẫn bị mẹ bắt rửa bát.',
  'Muốn đứng đây thì chăm đánh Đấu Trường, nạp không thì chưa đủ.',
  'Đã lên bảng thì đừng đổi đội, ai cũng đang soi.',
  'Hôm nay họ đứng đây, mai biết đâu là bạn.'
];

/** Thứ tự trái sang phải như bục: hạng 2, 1, 3 (lớp chồng do z-index lo). */
const ORDER: (1 | 2 | 3)[] = [2, 1, 3];
const DELAY: Record<1 | 2 | 3, number> = { 3: 120, 2: 200, 1: 280 };

/** Lệch pha nhún thở để ba tướng không cùng nhịp. */
const PHASE: Record<1 | 2 | 3, number> = { 1: 0, 2: 1.3, 3: 2.4 };

function SeatArt({ seat, still }: { seat: PhongSeat; still: boolean }) {
  const hero = seat.hero ?? seat.avatar ?? '';
  const has = useHasSplash(hero);
  const idle = useHasIdle(hero);
  const [loaded, setLoaded] = useState(false);
  if (!hero) return <div className="pt-art is-empty" />;
  if (idle) {
    const r = (seat.rank as 1 | 2 | 3) in PHASE ? (seat.rank as 1 | 2 | 3) : 2;
    return (
      <div className={`pt-art is-idle ${loaded ? 'is-loaded' : ''}`}>
        <LivingSplash className="pt-living" hero={hero} intensity={r === 1 ? 1.1 : 1} phase={PHASE[r]}
          still={still || undefined} onLoad={() => setLoaded(true)} />
      </div>
    );
  }
  if (idle === undefined) return <div className="pt-art" />;
  return (
    <div className={`pt-art ${loaded || has === false ? 'is-loaded' : ''}`}>
      {has
        ? <LivingArt className="pt-living" src={splashUrl(hero)} position="50% 6%" intensity={seat.rank === 1 ? 1.3 : 1}
            still={still || undefined} onLoad={() => setLoaded(true)} />
        : has === false && <Portrait heroId={hero} className="pt-portrait" />}
      <div className="pt-art-shade" />
    </div>
  );
}

export function PhongThan({ onClose, onOpenBoard }: { onClose: () => void; onOpenBoard: () => void }) {
  const still = useStillMotion();
  const state = useGame(s => s.state);
  const [data, setData] = useState<PhongData | null>(null);
  const [pick, setPick] = useState<PhongSeat | null>(null);
  const [closing, setClosing] = useState(false);
  const myPower = useMemo(() => teamPower(lineupInput(state), content), [state.lineups.campaign, state.heroes, state.equipment]);
  const day = phongThanToday();
  const line = LINES[[...day].reduce((s, c) => s + c.charCodeAt(0), 0) % LINES.length]!;

  useEffect(() => {
    let live = true;
    void loadSplashIds().then(ids => loadPhongThan(state, myPower, ids)).then(d => { if (live) setData(d); });
    return () => { live = false; };
    // Tải một lần khi mở.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tiếng dấu khi số hạng 1 đóng xuống.
  const stamped = useRef(false);
  useEffect(() => {
    if (!data || still || stamped.current) return;
    stamped.current = true;
    const t = setTimeout(() => audio.play('cn_stamp'), DELAY[1] + 300);
    return () => clearTimeout(t);
  }, [data, still]);

  const close = () => {
    if (closing) return;
    if (still) { onClose(); return; }
    setClosing(true);
    setTimeout(onClose, 200);
  };

  const seats = data?.seats ?? [null, null, null];
  return (
    <div className={`pt-root ${still ? 'is-still' : ''} ${closing ? 'is-closing' : ''} ${data ? 'is-ready' : ''}`} data-testid="phongthan"
      role="dialog" aria-label="Bảng Phong Thần">
      <div className="pt-ink" onClick={close} />
      <div className="pt-sheet">
        <button type="button" className="pt-x" onClick={close} data-testid="phongthan-close-top">Đóng</button>
        <div className="pt-stage">
          <img className="pt-backdrop" src={assetUrl('/ui/ux2/phongthan/stage.webp')} alt="" draggable={false} decoding="async" />
          {ORDER.map(r => {
            const seat = seats[r - 1];
            return (
              <div key={r} className={`pt-seat is-${r}`} style={{ '--d': `${DELAY[r]}ms` } as CSSProperties} data-testid={`phongthan-seat-${r}`}
                data-hero={seat?.hero ?? ''} data-team={seat?.entry ? '1' : undefined} onClick={() => seat?.entry && setPick(seat)}>
                {seat ? <SeatArt seat={seat} still={still} /> : <div className="pt-art is-empty"><span>Ghế trống</span></div>}
              </div>
            );
          })}
          {/* Huy hiệu hạng ở lớp riêng trên mọi tranh (tranh hạng 1 chồng lên mép tranh hạng 2, 3): cùng bộ art với thẻ tướng
              (rồng kim nhũ, hổ bạc, phượng đồng), số chữ cọ ngà ở tâm đĩa. */}
          {ORDER.map(r => (
            <span key={r} className={`pt-rank is-${r}`} style={{ '--d': `${DELAY[r]}ms` } as CSSProperties} data-testid={`phongthan-rank-${r}`}>
              <span className="pt-rank-in">
                <img src={assetUrl(`/ui/ux2/phongthan/rank_${r}.webp`)} alt="" draggable={false} decoding="async" />
                <b>{r}</b>
              </span>
            </span>
          ))}
          <img className="pt-podium" src={assetUrl('/ui/boards/podium.webp')} alt="" draggable={false} />
        </div>

        <div className="pt-band" data-testid="phongthan-band">
          <img src={assetUrl('/ui/ux2/phongthan/band.webp')} alt="" draggable={false} />
          <div className="pt-band-text">
            <h2 className="pt-title"><span>Bảng</span> <em>Phong Thần</em></h2>
            <p className="pt-line">{line}</p>
          </div>
        </div>

        <div className="pt-players">
          {ORDER.map(r => {
            const seat = seats[r - 1];
            const can = !!seat?.entry;
            return (
              <button key={r} type="button" className={`pt-player is-${r}`} disabled={!can} onClick={() => seat?.entry && setPick(seat)}
                data-testid={`phongthan-player-${r}`}>
                <span className="pt-face">
                  {seat && (seat.avatar || seat.hero) ? <Portrait heroId={(seat.avatar && content.heroes[seat.avatar] ? seat.avatar : seat.hero)!} className="w-full rounded-full" /> : null}
                  <span className="pt-pip num">{r}</span>
                </span>
                <span className="pt-name">{seat?.name ?? (data ? 'Còn trống' : 'Đang mời')}</span>
                {seat
                  ? <PowerNumber value={seat.power} size="sm" compact target={false} sheen={false} className="pt-power" />
                  : <span className="pt-power-empty">{data ? 'Vào Đấu Trường giành ghế' : ''}</span>}
              </button>
            );
          })}
        </div>
        {data?.source === 'offline' && <p className="pt-note" data-testid="phongthan-offline">Ngoại tuyến: bảng Đấu Trường máy, có mạng sẽ hiện người thật.</p>}

        <div className="pt-actions">
          <StoneButton className="pt-btn" sfx="back" onClick={close} data-testid="phongthan-close">Đóng</StoneButton>
          <JadeButton className="pt-btn" onClick={onOpenBoard} data-testid="phongthan-board">Bảng xếp hạng đầy đủ</JadeButton>
        </div>
      </div>
      {pick?.entry && <TeamView board="arena" entry={pick.entry} onClose={() => setPick(null)} />}
    </div>
  );
}
