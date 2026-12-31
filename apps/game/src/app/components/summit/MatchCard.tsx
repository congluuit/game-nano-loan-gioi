// Thẻ trận Giải Đỉnh Cao: đầu thẻ là huy hiệu vòng, tên vòng và giờ đánh (hay kết quả); hai hàng người
// (chân dung trong khung của họ, tên, dấu Sếp hay Ghế bù, lực chiến, hạng Đấu trường lúc chốt), bên thắng sáng, bên thua mờ, chung
// kết ghi tỉ số ván; dòng dự đoán của tôi nếu có; nút Xem lại (trận đã đánh) và Dự đoán (trận còn nhận). Trận có tôi viền kim nhũ.
// Hàng người gọn (EntrantLine) dùng chung cho bảng xếp hạng, cây loại trực tiếp, nhà vô địch.
// data-testid: sm-match-<id>, sm-replay-<id>, sm-predict-<id>.
import type { SummitBracket, SummitEntrant, SummitMatch, SummitPrediction } from '@nxt/core';
import { JadeButton, short, StoneButton } from '../ui';
import { FramedPortrait } from '../../screens/Profile';
import { PetBadge } from '../pet/PetBadge';
import { openForPredict } from '../../../net/summit';
import { StageBadge } from './art';
import { clock, smt, stageName } from './text';

export const avatarOf = (e: SummitEntrant | undefined) => e?.avatar || e?.team[0]?.heroId || 'lu_bo';
export const isMe = (e: SummitEntrant | undefined, myId: string) => !!e && !!myId && e.playerId === myId;
export const mineMatch = (m: SummitMatch, b: SummitBracket, myId: string) => isMe(b.entrants[m.a], myId) || isMe(b.entrants[m.b], myId);

/** Số cặp đấu trong vòng, lấy ở đuôi mã trận (quarter-1); chung kết không có. */
export const pairNo = (id: string): number | null => { const n = /-(\d+)$/.exec(id)?.[1]; return n ? Number(n) : null; };

/** Tên kèm dấu Sếp, Ghế bù. */
export function EntrantName({ e, myId, className = '' }: { e: SummitEntrant | undefined; myId: string; className?: string }) {
  if (!e) return <span className={`sm-name is-tbd ${className}`}>{smt('bracket.tbd')}</span>;
  return (
    <span className={`sm-name ${isMe(e, myId) ? 'is-me' : ''} ${className}`}>
      <span className="sm-name-text">{e.name}</span>
      {isMe(e, myId) && <span className="sm-tag is-me">{smt('match.me')}</span>}
      {e.bot && <span className="sm-tag">{smt('match.bot')}</span>}
    </span>
  );
}

function Side({ e, myId, state, score }: { e: SummitEntrant | undefined; myId: string; state: 'win' | 'lose' | 'wait'; score?: number }) {
  return (
    <div className={`sm-side is-${state} ${isMe(e, myId) ? 'is-me' : ''}`}>
      <FramedPortrait heroId={avatarOf(e)} frame={e?.frame ?? ''} size={42} />
      <div className="min-w-0 flex-1">
        <EntrantName e={e} myId={myId} />
        {e && (
          <div className="sm-side-meta">
            <span>{smt('match.power')} <b className="num">{short(e.power)}</b></span>
            {e.arenaRank > 0 && <span>{smt('match.rank', { rank: e.arenaRank })}</span>}
            {e.pet && <PetBadge pet={e.pet} size="sm" testId={`sm-pet-${e.seed}`} />}
          </div>
        )}
      </div>
      {score !== undefined && <b className="sm-score num">{score}</b>}
      {state !== 'wait' && <span className={`sm-verdict is-${state}`}>{smt(`match.${state}`)}</span>}
    </div>
  );
}

export function MatchCard({ match: m, bracket: b, myId, now, prediction, onReplay, onPredict, compact }: {
  match: SummitMatch; bracket: SummitBracket; myId: string; now: number; prediction?: SummitPrediction;
  onReplay?: (m: SummitMatch) => void; onPredict?: (m: SummitMatch) => void; compact?: boolean;
}) {
  const A = b.entrants[m.a], B = b.entrants[m.b];
  const played = m.winner !== null;
  const st = (seed: number): 'win' | 'lose' | 'wait' => (!played ? 'wait' : m.winner === seed ? 'win' : 'lose');
  const open = openForPredict(m, now);
  const mine = mineMatch(m, b, myId);
  const picked = prediction ? (prediction.pick === 0 ? A : B) : undefined;
  return (
    <div className={`sm-match ${mine ? 'is-mine' : ''} ${m.stage === 'final' ? 'is-final' : ''} ${compact ? 'is-compact' : ''}`} data-testid={`sm-match-${m.id}`}>
      <div className="sm-match-head">
        <StageBadge stage={m.stage} size={22} />
        <span className="font-brush text-[14px] text-cream">{stageName(m.stage)}</span>
        {pairNo(m.id) && <span className="sm-match-id">{smt('match.pair', { n: pairNo(m.id)! })}</span>}
        <span className="ml-auto sm-match-when">{played ? clock(m.at) : smt('match.at', { time: clock(m.at) })}</span>
      </div>
      <Side e={A} myId={myId} state={st(m.a)} score={m.wins?.[0]} />
      <div className="sm-vs font-brush">{smt('match.vs')}</div>
      <Side e={B} myId={myId} state={st(m.b)} score={m.wins?.[1]} />
      {prediction && (
        <div className={`sm-mypick is-${prediction.correct === null ? 'pending' : prediction.correct ? 'win' : 'lose'}`}>
          <span>{smt('predict.bet', { n: prediction.amount, name: picked?.name ?? '?' })}</span>
          <b className="ml-auto">
            {prediction.correct === null ? smt('predict.status.pending')
              : prediction.correct ? smt('predict.payout', { n: prediction.payout }) : smt('predict.lost', { n: prediction.amount })}
          </b>
        </div>
      )}
      {(played && onReplay) || (open && onPredict) ? (
        <div className="sm-match-actions">
          {played && onReplay && <JadeButton size="sm" onClick={() => onReplay(m)} data-testid={`sm-replay-${m.id}`}>{smt('match.replay')}</JadeButton>}
          {open && onPredict && !prediction && !mine && (
            <StoneButton size="sm" onClick={() => onPredict(m)} data-testid={`sm-predict-${m.id}`}>{smt('match.predict')}</StoneButton>
          )}
        </div>
      ) : null}
    </div>
  );
}
