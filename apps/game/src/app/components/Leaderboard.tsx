// Bảng xếp hạng dùng chung: top, hạng của tôi, chạm để xem đội.
// Lớp phủ gần kín màn (absolute, như Modal) cho 6 bảng: đấu trường mùa, tháp, giữ cổng tuần, săn boss ngày, Vượt Ải chiến dịch
// (xếp theo ải xa nhất, bằng ải thì ai thắng ải đó nhanh hơn; điểm gộp campaignBoardScore, hiện nhãn
// "chương-ải" kèm thời gian, tiêu chuẩn ghi ở băng rôn board-rule; chỉ vinh danh), Lực chiến (trọn đời, chỉ vinh danh,
// điểm là lực chiến đội Chiến dịch nên dòng không lặp lại số lực chiến nhỏ). Từ trên xuống:
//   - Băng rôn: tranh cảnh của màn mở bảng (prop art) phủ mực dưới, tiêu đề bút lông, kỳ, đồng hồ chốt chạy từng giây (dưới
//     một ngày thì giờ:phút:giây), thưởng hạng 1 (boardRewardOf) và nút Thưởng mở bảng thưởng theo bậc hạng.
//   - Bục vinh danh: hạng 2, 1, 3 đứng trên bục đá (ảnh public/ui/boards/podium.webp, chưa có thì khối CSS), bục trồi lên lần
//     lượt, chân dung rơi xuống nảy nhẹ, hạng 1 bồng bềnh. Hạng trống thì ghế "Còn trống".
//   - Danh sách từ hạng 4: mỗi dòng một vệt cọ màu bậc (ngọc tới hạng 10, lam tới 50, đá sau đó) mang số hạng; vào bậc thưởng
//     mới thì có dòng ngăn ghi thưởng của bậc. Dòng trượt vào lần lượt. Top ít hơn 10 người thì thêm ô "Vị trí còn trống".
//     Tôi ngoài top thì dải "Quanh bạn" (around).
//   - Thanh của tôi luôn ở đáy: hạng (hoặc "Chưa lọt TOP"), chân dung, điểm chạy số, câu thúc "Còn X điểm vượt Y lên hạng N",
//     thưởng nếu chốt lúc này, nút Leo hạng (đóng bảng về màn để đánh).
// Chạm một dòng hay ghế bục mở đội người đó (loadBoardTeam): chân dung, tên tướng, cấp, sao, lực chiến từng tướng và cả đội.
// Offline hay lỗi: khối "Cần kết nối mạng" kèm Thử lại, khung giữ nguyên cỡ. Giảm chuyển động thì bỏ hết hoạt cảnh.
// Dữ liệu: net/boards.ts (loadBoard, loadBoardTeam; ?mockboards=1 ở bản dev dùng dữ liệu giả), thưởng @nxt/data online/boards.
// Lớp CSS ở leaderboard.css (tiền tố lb-).
// data-testid: board-<id>, board-close, board-period, board-ends, board-top-reward, board-rewards-open, board-rewards,
// board-podium, board-podium-<hạng>, board-list, board-row-<hạng>, board-empty-<hạng>, board-tier-<upTo>, board-around,
// board-me-sticky, board-me-rank, board-me-gap, board-me-reward, board-go, board-offline, board-retry, board-team,
// board-team-unit-<heroId>, board-team-close.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { BoardEntry, BoardResponse, BoardTeamResponse } from '@nxt/core';
import type { BoardId, BoardRewardTier, Reward } from '@nxt/data';
import { boardRewardOf, campaignBoardParts, content, duelBoardParts, itemDef, MAX_STAGE, onlineBoards, petDefs, petPower, stageDef } from '@nxt/data';
import { powerOf, unitStats } from '@nxt/sim';
import { gameNow } from '../store';
import { loadBoard, loadBoardTeam } from '../../net/boards';
import { t } from '../../i18n';
import { TeamLook } from './team/TeamLook';
import { Button, fmt, Portrait, short, uiSfx, FitText } from './ui';
import { ItemIcon } from './ItemIcon';
import { IconTile } from './GameButtons';
import { PowerGlyph, PowerNumber } from './PowerNumber';
import { StarRow } from './StarRow';
import { PetArt } from './pet/PetArt';
import './leaderboard.css';
import { assetUrl } from '../../assets/url';
import { HeroFrame, HeroPortraitFrame } from './HeroFrame';
import { frameTierOfUnit, rarityOfUnit } from '../rarity';

export interface LeaderboardProps {
  board: BoardId;
  onClose?: () => void;
  /** Tranh cảnh của màn làm nền băng rôn (tranh sân đấu, tháp, cổng, boss hôm nay). Không có thì nền mực. */
  art?: string | null;
}

const HOUR = 3600000;
const DAY = 24 * HOUR;
const PODIUM_ART = assetUrl('/ui/boards/podium.webp');
/** Top ít hơn chừng này người thì vẽ thêm ô trống cho đủ. */
const MIN_SLOTS = 10;

/** Chữ của từng bảng: tiêu đề, đơn vị điểm, câu khi chưa có điểm, chữ nút về màn. */
const BOARD_TEXT: Record<BoardId, { title: string; unit: string; empty: string; go: string }> = {
  arena: { title: 'Đấu trường', unit: 'điểm', empty: 'Thắng một ghế trong bảng để có tên ở đây.', go: 'Đi khiêu chiến' },
  tower: { title: 'Tháp Thiên Thư', unit: 'tầng', empty: 'Leo qua một tầng tháp để có tên trong bảng.', go: 'Đi leo tháp' },
  gate: { title: 'Giữ Cổng tuần', unit: 'điểm', empty: 'Giữ cổng một lượt trong tuần để có tên trong bảng.', go: 'Đi giữ cổng' },
  boss: { title: 'Săn Boss ngày', unit: 'sát thương', empty: 'Đánh boss một lượt hôm nay để có tên trong bảng.', go: 'Đi săn boss' },
  campaign: { title: 'Vượt Ải', unit: 'ải', empty: 'Qua một ải Chiến dịch để có tên trong bảng.', go: 'Đi vượt ải' },
  power: { title: 'Lực chiến', unit: 'lực chiến', empty: 'Xếp đội Chiến dịch cho đủ mạnh là tên tự lên bảng.', go: 'Đi luyện tướng' },
  endless: { title: 'Ải Vô Tận', unit: 'tầng', empty: 'Qua một tầng trong mùa để có tên trong bảng.', go: 'Đi leo tầng' },
  duel: { title: 'Giải Cân Não', unit: 'lượt trọn', empty: 'Thắng đủ chín trận trong một lượt để có tên ở đây.', go: 'Đi thi đấu' }
};

function periodLabel(r: BoardResponse): string {
  switch (r.board) {
    case 'arena': return /^\d+$/.test(r.period) ? `Mùa ${r.period}` : 'Mùa này';
    case 'tower': return 'Bảng vinh danh';
    case 'gate': case 'duel': return 'Tuần này';
    case 'boss': return 'Hôm nay';
    case 'campaign': return 'Bảng vinh danh';
    case 'power': return 'Bảng vinh danh';
    case 'endless': return /^[1-9]\d*$/.test(r.period) ? `Mùa ${r.period}` : 'Mùa này';
  }
}

const two = (n: number) => String(n).padStart(2, '0');

/** Đồng hồ chốt: trên một ngày thì "3 ngày 07 giờ", dưới thì giờ:phút:giây chạy. */
function leftText(ms: number): string {
  if (ms <= 0) return 'Đang chốt';
  const d = Math.floor(ms / DAY), h = Math.floor((ms % DAY) / HOUR), m = Math.floor((ms % HOUR) / 60000), s = Math.floor((ms % 60000) / 1000);
  return d > 0 ? `${d} ngày ${two(h)} giờ` : `${two(h)}:${two(m)}:${two(s)}`;
}

/** Bảng gộp ải (hay tầng) với thời gian thắng vào một điểm (campaignBoardScore). */
const timed = (board: BoardId) => board === 'campaign' || board === 'endless';

/** Nhãn ải xa nhất của điểm Vượt Ải ("chương-ải"). */
const stageLabel = (score: number) => {
  const { stage } = campaignBoardParts(score);
  return stage >= 1 ? stageDef(Math.min(MAX_STAGE, stage)).label : '0';
};
/** Giây một chữ số lẻ kiểu Việt (41,3). */
const secText = (t: number) => t.toFixed(1).replace('.', ',');
/** Điểm tuyệt đối: Vượt Ải in nhãn ải xa nhất "chương-ải", các bảng khác in số. */
const scoreText = (board: BoardId, n: number) => (board === 'duel' ? fmt(duelBoardParts(n).perfect) : board === 'campaign' ? stageLabel(n) : board === 'endless' ? fmt(campaignBoardParts(n).stage) : board === 'boss' ? short(n) : fmt(n));
/** Đơn vị đứng sau điểm tuyệt đối; Vượt Ải in thời gian thắng ải đó (tiêu chí phụ), không rõ thì để trống. */
const unitAfter = (board: BoardId, score?: number) => {
  if (board === 'duel' && score !== undefined) return `lượt trọn, thua ${duelBoardParts(score).losses} trận`;
  if (!timed(board)) return BOARD_TEXT[board].unit;
  const time = score === undefined ? null : campaignBoardParts(score).time;
  return time === null ? '' : `${secText(time)} giây`;
};
/** Tiêu chuẩn xếp hạng ghi trên băng rôn (bảng có tiêu chí phụ). */
const BOARD_RULE: Partial<Record<BoardId, string>> = {
  campaign: 'Xếp theo ải xa nhất đã qua. Bằng ải thì ai thắng ải đó nhanh hơn đứng trên, bằng nữa thì ai qua trước.',
  endless: 'Xếp theo tầng cao nhất trong mùa. Bằng tầng thì ai thắng tầng đó nhanh hơn đứng trên.',
  power: 'Xếp theo lực chiến cao nhất từng đạt của đội Chiến dịch. Bảng chỉ vinh danh, không phát thưởng.'
};
/** Câu khoảng cách tới người đứng trên (above) hay dưới (below). Vượt Ải: khác ải thì đếm ải, cùng ải thì đếm giây. */
function gapNode(board: BoardId, hi: number, lo: number, unit: string): ReactNode {
  if (board === 'duel') {
    const a = duelBoardParts(hi), b = duelBoardParts(lo);
    return a.perfect !== b.perfect ? <><b className="num">{fmt(a.perfect - b.perfect)}</b> {unit}</> : <><b className="num">{fmt(Math.max(1, b.losses - a.losses))}</b> trận thua</>;
  }
  if (timed(board)) {
    const a = campaignBoardParts(hi), b = campaignBoardParts(lo);
    if (a.stage !== b.stage) return <><b className="num">{fmt(a.stage - b.stage)}</b> {unit}</>;
    if (a.time !== null && b.time !== null) return <><b className="num">{secText(Math.max(0.1, b.time - a.time))}</b> giây</>;
    return <>cùng {unit}, cần thắng nhanh hơn</>;
  }
  return <><b className="num">{board === 'boss' ? short(hi - lo) : fmt(hi - lo)}</b> {unit}</>;
}

/** Bậc thưởng của bảng, xếp theo upTo tăng dần. */
const tiersOf = (board: BoardId): BoardRewardTier[] => [...(onlineBoards.boards[board].rewards ?? [])].sort((a, b) => a.upTo - b.upTo);

/** Khoảng hạng của bậc: "Hạng 1", "Hạng 4 đến 10". */
function tierLabel(tiers: BoardRewardTier[], i: number): string {
  const from = i === 0 ? 1 : tiers[i - 1]!.upTo + 1;
  const to = tiers[i]!.upTo;
  return from === to ? `Hạng ${from}` : `Hạng ${from} đến ${to}`;
}

/** Màu vệt cọ theo hạng. */
const bandOf = (rank: number) => (rank <= 3 ? `is-r${rank}` : rank <= 10 ? 'is-b10' : rank <= 50 ? 'is-b50' : 'is-bx');

function Rewards({ reward, size = 22 }: { reward: Reward; size?: number }) {
  return (
    <span className="lb-rw">
      {reward.map(r => (
        <span key={r.item} className="lb-rw-cell" title={itemDef(r.item).name}>
          <ItemIcon item={r.item} qty={r.qty} size={size} />
          <span className="num">{short(r.qty)}</span>
        </span>
      ))}
    </span>
  );
}

/** Khung bục vinh danh, hạng 1 khung UR, 2 SSR, 3 SR, đều VFX bậc 4 có quầng tia. */
const PODIUM_FRAME: Record<1 | 2 | 3, 'UR' | 'SSR' | 'SR'> = { 1: 'UR', 2: 'SSR', 3: 'SR' };

/**
 * Ảnh đại diện: id tướng trong nội dung thì chân dung, không thì chữ cái đầu của tên. podium (hạng 1 đến 3): bọc trong HeroFrame
 * bậc 4.
 */
function Avatar({ entry, className, style, podium }: { entry: BoardEntry; className: string; style?: CSSProperties; podium?: 1 | 2 | 3 }) {
  const hero = !!entry.avatar && !!content.heroes[entry.avatar];
  if (podium) {
    return (
      <HeroFrame rarity={PODIUM_FRAME[podium]} tier={4} className={`lb-podium-frame ${className}`} style={style}>
        {hero
          ? <Portrait heroId={entry.avatar!} className="" />
          : <span className="lb-initial lb-initial-fill">{(entry.name.trim()[0] ?? '?').toUpperCase()}</span>}
      </HeroFrame>
    );
  }
  if (hero) return <Portrait heroId={entry.avatar!} className={className} style={style} />;
  return <span className={`lb-initial ${className}`} style={style}>{(entry.name.trim()[0] ?? '?').toUpperCase()}</span>;
}

function useImage(src: string | null | undefined): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    setOk(false);
    if (!src) return;
    let live = true;
    const img = new Image();
    img.onload = () => { if (live) setOk(true); };
    img.src = src;
    return () => { live = false; };
  }, [src]);
  return ok;
}

/** Bục vinh danh 2, 1, 3. */
function Podium({ board, top, meId, onPick }: { board: BoardId; top: BoardEntry[]; meId?: string; onPick: (e: BoardEntry) => void }) {
  const art = useImage(PODIUM_ART);
  const seat = (rank: 1 | 2 | 3) => {
    const e = top.find(x => x.rank === rank);
    return (
      <div key={rank} className={`lb-seat is-r${rank} ${e?.playerId === meId ? 'is-me' : ''}`} data-testid={`board-podium-${rank}`}>
        {e ? (
          <button type="button" className="lb-seat-who" data-sfx="none" onClick={() => { uiSfx(); onPick(e); }}>
            <span className="lb-seat-face">
              <Avatar entry={e} className="lb-seat-img" podium={rank} />
              <span className="lb-seat-seal num">{rank}</span>
            </span>
            <span className="lb-seat-plate">
              <FitText className="lb-seat-name" min={9}>{e.name}</FitText>
              <span className="lb-seat-score num">{scoreText(board, e.score)}</span>
            </span>
          </button>
        ) : (
          <span className="lb-seat-who is-vacant">
            <span className="lb-seat-face"><span className="lb-seat-img lb-vacant-face" /><span className="lb-seat-seal num">{rank}</span></span>
            <span className="lb-seat-plate"><span className="lb-seat-name">Còn trống</span></span>
          </span>
        )}
      </div>
    );
  };
  return (
    <div className={`lb-podium ${art ? 'has-art' : ''}`} data-testid="board-podium">
      {art ? <img className="lb-podium-art" src={PODIUM_ART} alt="" width={900} height={329} draggable={false} /> : (
        <div className="lb-podium-css"><span className="is-r2" /><span className="is-r1" /><span className="is-r3" /></div>
      )}
      <div className="lb-seats">{seat(2)}{seat(1)}{seat(3)}</div>
    </div>
  );
}

function Row({ entry, board, me, onPick, index }: { entry: BoardEntry; board: BoardId; me: boolean; onPick: (e: BoardEntry) => void; index: number }) {
  return (
    <button type="button" className={`lb-row ${bandOf(entry.rank)} ${me ? 'is-me' : ''}`} data-sfx="none" data-rank={entry.rank}
      style={{ '--i': Math.min(index, 14) } as CSSProperties} data-testid={`board-row-${entry.rank}`} onClick={() => { uiSfx(); onPick(entry); }}>
      <span className="lb-band"><span className="lb-rank num">{entry.rank}</span></span>
      <Avatar entry={entry} className="lb-face" />
      <span className="min-w-0 flex-1 leading-tight">
        <FitText className="lb-name">{me ? <>{entry.name} <span className="lb-you">Bạn</span></> : entry.name}</FitText>
        {entry.power !== undefined && board !== 'power' && <span className="lb-power"><PowerGlyph kind="fist" className="lb-glyph" />{short(entry.power)}</span>}
      </span>
      <span className="lb-score">
        <b className="num">{scoreText(board, entry.score)}</b>
        <span className="lb-unit">{unitAfter(board, entry.score)}</span>
      </span>
    </button>
  );
}

/** Ô trống trong top: ai ghi điểm là lọt vào. */
function EmptyRow({ rank, board, index }: { rank: number; board: BoardId; index: number }) {
  return (
    <div className={`lb-row is-vacant ${bandOf(rank)}`} style={{ '--i': Math.min(index, 14) } as CSSProperties} data-testid={`board-empty-${rank}`}>
      <span className="lb-band"><span className="lb-rank num">{rank}</span></span>
      <span className="lb-face lb-vacant-face" />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="lb-name">Vị trí còn trống</span>
        <span className="lb-power">{board === 'tower' || board === 'endless' ? 'Qua một tầng là có tên' : board === 'campaign' ? 'Qua một ải là có tên' : board === 'duel' ? 'Trọn một lượt là có tên' : board === 'power' ? 'Đội mạnh lên là có tên' : 'Ghi điểm lúc này là lọt TOP'}</span>
      </span>
    </div>
  );
}

/** Dòng ngăn khi danh sách bước vào bậc thưởng mới. */
function TierSep({ tiers, i }: { tiers: BoardRewardTier[]; i: number }) {
  return (
    <div className="lb-tier" data-testid={`board-tier-${tiers[i]!.upTo}`}>
      <span className="lb-tier-label">{tierLabel(tiers, i)}</span>
      <Rewards reward={tiers[i]!.reward} size={18} />
    </div>
  );
}

/** Bảng thưởng theo bậc hạng, bậc của tôi nổi lên. */
function RewardSheet({ tiers, myRank, onClose }: { tiers: BoardRewardTier[]; myRank: number | null; onClose: () => void }) {
  return (
    <div className="lb-team-veil" onClick={onClose}>
      <div className="silk lb-team animate-pop-in" onClick={e => e.stopPropagation()} data-testid="board-rewards">
        <div className="silk-title">Thưởng chốt kỳ</div>
        <div className="lb-team-sub">Gửi qua thư khi kỳ khép lại, theo hạng lúc chốt</div>
        <div className="lb-rtiers">
          {tiers.map((t, i) => {
            const from = i === 0 ? 1 : tiers[i - 1]!.upTo + 1;
            const mine = myRank !== null && myRank >= from && myRank <= t.upTo;
            return (
              <div key={t.upTo} className={`lb-rtier ${bandOf(from)} ${mine ? 'is-mine' : ''}`}>
                <span className="lb-rtier-label">{tierLabel(tiers, i)}{mine && <span className="lb-you">Bạn</span>}</span>
                <Rewards reward={t.reward} size={24} />
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex"><Button tone="ngoc" block onClick={onClose}>Đóng</Button></div>
      </div>
    </div>
  );
}

/** Đội của một người trong bảng: tải khi mở, lỗi thì báo cần mạng. */
export function TeamView({ board, entry, onClose }: { board: BoardId; entry: BoardEntry; onClose: () => void }) {
  const [team, setTeam] = useState<BoardTeamResponse | null | 'loading'>('loading');
  const [look, setLook] = useState(false);
  useEffect(() => {
    let live = true;
    void loadBoardTeam(board, entry.playerId).then(r => { if (live) setTeam(r); });
    return () => { live = false; };
  }, [board, entry.playerId]);
  return (
    <div className="lb-team-veil" onClick={onClose}>
      <div className="silk lb-team animate-pop-in" onClick={e => e.stopPropagation()} data-testid="board-team">
        <div className="silk-title">
          <FitText min={13}>{team !== 'loading' && team ? team.name : entry.name}</FitText>
        </div>
        <div className="lb-team-sub">Hạng <b className="num">{entry.rank}</b>, {timed(board) ? `${BOARD_TEXT[board].unit} ${scoreText(board, entry.score)}${unitAfter(board, entry.score) ? `, ${unitAfter(board, entry.score)}` : ''}` : `${scoreText(board, entry.score)} ${BOARD_TEXT[board].unit}`}</div>
        {team === 'loading' ? (
          <div className="lb-team-wait">Đang mở đội hình</div>
        ) : !team ? (
          <div className="lb-team-wait">Cần kết nối mạng để xem đội.</div>
        ) : (
          <>
            <div className="lb-team-power">
              <span className="text-[11px] font-extrabold text-inkmuted">Lực chiến cả đội</span>
              <PowerNumber value={team.power} size="sm" glyph="sword" target={false} sheen={false} />
            </div>
            <div className="lb-units">
              {team.team.map(u => {
                const h = content.heroes[u.heroId];
                const p = powerOf(unitStats(u, team.team, content));
                return (
                  <div key={u.heroId} className="lb-unit-row" data-testid={`board-team-unit-${u.heroId}`}>
                    <HeroPortraitFrame heroId={u.heroId} skin={u.skin} className="lb-unit-face hf-sm" frame={frameTierOfUnit(u)} rarity={rarityOfUnit(u)} />
                    <span className="min-w-0 flex-1 leading-tight">
                      <FitText className="text-[13px] font-extrabold">{u.name ?? h?.name ?? u.heroId}</FitText>
                      <span className="lb-unit-meta">
                        <span>Cấp <b className="num">{u.level}</b></span>
                        <span className="lb-unit-star"><StarRow star={1} max={1} size={11} /><b className="num">{u.star ?? 1}</b></span>
                        {u.awakened && <span className="lb-unit-tag">Thức tỉnh</span>}
                      </span>
                    </span>
                    <span className="lb-unit-power num">{short(p)}</span>
                  </div>
                );
              })}
              {/* Linh Thú đi kèm đội đã chụp (lực chiến cả đội đã cộng). */}
              {team.pet && petDefs[team.pet.petId] && (
                <div className="lb-unit-row" data-testid="board-team-pet">
                  <PetArt id={team.pet.petId} className="lb-unit-face" showName={false} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <FitText className="text-[13px] font-extrabold">{petDefs[team.pet.petId]!.name}</FitText>
                    <span className="lb-unit-meta">
                      <span className="lb-unit-tag">Linh Thú</span>
                      <span>Cấp <b className="num">{team.pet.level}</b></span>
                      <span className="lb-unit-star"><StarRow star={1} max={1} size={11} /><b className="num">{team.pet.star}</b></span>
                    </span>
                  </span>
                  <span className="lb-unit-power num">{short(petPower(team.pet.petId, team.pet.level, team.pet.star))}</span>
                </div>
              )}
            </div>
          </>
        )}
        <div className="mt-3 flex gap-2">
          <Button tone={team !== 'loading' && team ? undefined : 'ngoc'} block onClick={onClose} data-testid="board-team-close">Đóng</Button>
          {team !== 'loading' && team && team.team.length > 0 && <Button tone="ngoc" block onClick={() => setLook(true)} data-testid="board-team-look">{t('team_code.look.on_stage')}</Button>}
        </div>
      </div>
      {look && team !== 'loading' && team && (
        <TeamLook title={t('team_code.look.title', { name: team.name })} units={team.team} petId={team.pet?.petId} power={team.power} onClose={() => setLook(false)} />
      )}
    </div>
  );
}

/** Thanh của tôi ở đáy: hạng, điểm, câu thúc, thưởng nếu chốt lúc này, nút Leo hạng. */
function MeBar({ board, res, list, onGo }: { board: BoardId; res: BoardResponse; list: BoardEntry[]; onGo: () => void }) {
  const t = BOARD_TEXT[board];
  const me = res.me;
  // Chưa có tên: nhắc thưởng của bậc cuối (lọt bảng là có ít nhất chừng này).
  const tiers = tiersOf(board);
  const reward = me ? boardRewardOf(board, me.rank) : tiers[tiers.length - 1]?.reward ?? [];
  let nudge: ReactNode;
  if (!me) {
    nudge = t.empty;
  } else if (me.rank === 1) {
    const second = list.find(e => e.rank === 2);
    nudge = second ? <>Đang dẫn đầu, hơn hạng 2 {gapNode(board, me.score, second.score, t.unit)}</> : 'Đang dẫn đầu cả máy chủ';
  } else {
    const above = list.find(e => e.rank === me.rank - 1);
    nudge = above
      ? timed(board) && campaignBoardParts(above.score).stage === campaignBoardParts(me.score).stage
        ? <>Thắng {t.unit} này nhanh hơn {gapNode(board, above.score, me.score, t.unit)} để vượt <b>{above.name}</b> lên hạng <b className="num">{above.rank}</b></>
        : timed(board) || board === 'duel'
          ? <>Còn {gapNode(board, above.score, me.score, t.unit)} vượt <b>{above.name}</b> lên hạng <b className="num">{above.rank}</b></>
          : <>Còn <b className="num">{board === 'boss' ? short(Math.max(1, above.score - me.score + 1)) : fmt(Math.max(1, above.score - me.score + 1))}</b> {t.unit} vượt <b>{above.name}</b> lên hạng <b className="num">{above.rank}</b></>
      : 'Ghi thêm điểm để leo hạng';
  }
  return (
    <div className={`lb-me ${me ? '' : 'is-out'}`} data-testid="board-me-sticky">
      <div className="lb-me-main">
        <span className="lb-me-rank" data-testid="board-me-rank">
          {me ? <><span className="lb-me-rank-label">Hạng</span><b className="num">{me.rank}</b></> : <span className="font-brush text-[17px] leading-[1.05]">Chưa lọt TOP</span>}
        </span>
        {me && <Avatar entry={me} className="lb-me-face" />}
        <span className="min-w-0 flex-1 leading-tight">
          <span className="lb-me-nudge" data-testid="board-me-gap">{nudge}</span>
          {reward.length > 0 && (
            <span className="lb-me-reward" data-testid="board-me-reward"><span>{me ? 'Chốt lúc này nhận' : 'Lọt bảng là nhận ít nhất'}</span><Rewards reward={reward} size={16} /></span>
          )}
        </span>
        {me && (
          <span className="lb-me-score">
            {timed(board) || board === 'duel'
              ? <b className="num lb-me-label">{scoreText(board, me.score)}</b>
              : <PowerNumber value={me.score} from={0} size="sm" compact={board === 'boss'} glyph={false} target={false} sheen={false} />}
            <span className="lb-unit">{unitAfter(board, me.score)}</span>
          </span>
        )}
      </div>
      <Button tone="ngoc" size="sm" block shine onClick={onGo} data-testid="board-go">{t.go}</Button>
    </div>
  );
}

export function Leaderboard({ board, onClose, art }: LeaderboardProps) {
  const t = BOARD_TEXT[board];
  const tiers = useMemo(() => tiersOf(board), [board]);
  const [data, setData] = useState<BoardResponse | null | 'loading'>('loading');
  const [pick, setPick] = useState<BoardEntry | null>(null);
  const [showRewards, setShowRewards] = useState(false);
  const [now, setNow] = useState(() => gameNow());
  const bannerArt = useImage(art);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    setData('loading');
    let live = true;
    void loadBoard(board).then(r => { if (live) setData(r); });
    return () => { live = false; };
  }, [board]);
  useEffect(() => load(), [load]);
  useEffect(() => { const id = setInterval(() => setNow(gameNow()), 1000); return () => clearInterval(id); }, []);

  const res = data === 'loading' ? null : data;
  const me = res?.me ?? null;
  const top = res?.top ?? [];
  const inTop = !!me && top.some(e => e.playerId === me.playerId);
  const around = me && !inTop ? (res?.around?.length ? res.around : [me]) : [];
  const rest = top.filter(e => e.rank > 3);
  const vacant = Array.from({ length: Math.max(0, MIN_SLOTS - Math.max(3, top.length)) }, (_, i) => Math.max(4, top.length + 1) + i);
  const close = () => { uiSfx('back'); onClose?.(); };

  // Danh sách từ hạng 4, chen dòng ngăn bậc thưởng khi bước sang bậc mới (bậc của hạng 1 đến 3 đã hiện ở băng rôn).
  const listRows: ReactNode[] = [];
  const tierOf = (rank: number) => tiers.findIndex(x => rank <= x.upTo);
  let lastTier = tierOf(3);
  let n = 0;
  const pushTier = (rank: number) => {
    const ti = tierOf(rank);
    if (ti >= 0 && ti !== lastTier) listRows.push(<TierSep key={`tier-${tiers[ti]!.upTo}`} tiers={tiers} i={ti} />);
    lastTier = ti;
  };
  for (const e of rest) {
    pushTier(e.rank);
    listRows.push(<Row key={e.playerId} entry={e} board={board} me={e.playerId === me?.playerId} onPick={setPick} index={n++} />);
  }
  for (const r of vacant) {
    pushTier(r);
    listRows.push(<EmptyRow key={`v-${r}`} rank={r} board={board} index={n++} />);
  }

  return (
    <div className="modal-veil lb-veil" onClick={close} data-testid={`board-${board}`}>
      <div className="lb-sheet frame-corners-sm animate-pop-in" onClick={e => e.stopPropagation()}>
        {/* Băng rôn */}
        <div className={`lb-banner ${bannerArt ? 'has-art' : ''}`} style={bannerArt && art ? { backgroundImage: `url(${art})` } : undefined}>
          <div className="lb-banner-top">
            <span className="min-w-0 flex-1">
              <FitText as="h2" className="lb-title title-brush" min={18}>{t.title}</FitText>
              {res && <span className="lb-period" data-testid="board-period">{periodLabel(res)}</span>}
            </span>
            <Button size="sm" onClick={close} sfx="none" data-testid="board-close">Đóng</Button>
          </div>
          <div className="lb-banner-foot">
            {!res ? <span /> : res.endsAt !== undefined ? (
              <span className="lb-clock" data-testid="board-ends">
                <span className="lb-clock-label">Chốt sau</span>
                <b className="num">{leftText(res.endsAt - now)}</b>
              </span>
            ) : <span className="lb-clock is-forever"><span className="lb-clock-label">Không chốt</span><b>Trọn đời</b></span>}
            {BOARD_RULE[board] && <span className="lb-rule" data-testid="board-rule">{BOARD_RULE[board]}</span>}
            {tiers.length > 0 && (
              <button type="button" className="lb-prize" data-sfx="none" onClick={() => { uiSfx(); setShowRewards(true); }} data-testid="board-rewards-open">
                <span className="lb-prize-label">Hạng 1 nhận</span>
                <span data-testid="board-top-reward"><Rewards reward={tiers[0]!.reward} size={24} /></span>
                <span className="lb-prize-more">Xem thưởng</span>
              </button>
            )}
          </div>
        </div>

        <div className="lb-body">
          {data === 'loading' ? (
            <div className="lb-state">Đang mở bảng</div>
          ) : !res ? (
            <div className="lb-state" data-testid="board-offline">
              <span className="font-brush text-[19px] text-cream">Cần kết nối mạng</span>
              <span>Bảng xếp hạng lấy từ máy chủ. Có mạng rồi mở lại.</span>
              <Button tone="ngoc" size="sm" className="mt-2" onClick={load} data-testid="board-retry">Thử lại</Button>
            </div>
          ) : (
            <div ref={box} className="lb-list no-scrollbar" data-testid="board-list">
              <Podium board={board} top={top} meId={me?.playerId} onPick={setPick} />
              <div className="lb-colhead"><span>Hạng</span><span className="flex-1">Người chơi</span><span>{t.unit}</span></div>
              {listRows}
              {around.length > 0 && (
                <div data-testid="board-around">
                  <div className="lb-sep"><span>Quanh bạn</span></div>
                  {around.map((e, i) => (
                    <Row key={`a-${e.playerId}`} entry={e} board={board} me={e.playerId === me?.playerId} onPick={setPick} index={n + i} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {res && <MeBar board={board} res={res} list={[...top, ...around]} onGo={close} />}

        {pick && <TeamView board={board} entry={pick} onClose={() => setPick(null)} />}
        {showRewards && <RewardSheet tiers={tiers} myRank={me?.rank ?? null} onClose={() => setShowRewards(false)} />}
      </div>
    </div>
  );
}

/** Nút mở bảng: Ô Chức Năng, icon mặc định là huy hiệu hạng cao nhất của Đấu trường. */
export function BoardButton({ onClick, testId, label = 'Xếp hạng', icon = '/ui/arena/rank_thienthu.webp' }: { onClick: () => void; testId?: string; label?: string; icon?: string }) {
  return <IconTile icon={assetUrl(icon)} label={label} onClick={onClick} data-testid={testId} />;
}
