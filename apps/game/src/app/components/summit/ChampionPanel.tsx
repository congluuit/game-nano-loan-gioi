// Tab Nhà vô địch của Giải Đỉnh Cao: khung tuần này (cúp, chân dung trong khung Vô Địch Tuần, tên,
// danh hiệu, lực chiến, á quân, nút Xem lại chung kết) hoặc câu chưa có; tôi vô địch thì thêm lời nhắc đeo khung kèm nút sang Hồ sơ;
// khung tuần trước khi route nhánh đấu tuần trước trả (GET /v1/summit/bracket?week=); Xem lại gửi kèm tuần của khung (route
// match/:id nhận ?week=, id trận lặp lại mỗi tuần).
// data-testid: sm-champion, sm-champ-now, sm-champ-last, sm-champ-me, sm-champ-wear, sm-champ-replay.
import type { SummitBracket, SummitMatch, SummitStatus } from '@nxt/core';
import { JadeButton, short } from '../ui';
import { FramedPortrait } from '../../screens/Profile';
import { avatarOf, isMe } from './MatchCard';
import { ChampBanner, Trophy } from './art';
import { smt, weekLabel } from './text';

function ChampCard({ bracket: b, myId, testId, onReplay }: { bracket: SummitBracket; myId: string; testId: string; onReplay?: (m: SummitMatch, week?: string) => void }) {
  const c = b.champion !== null ? b.entrants[b.champion] : undefined;
  const final = b.matches.find(m => m.stage === 'final' && m.winner !== null);
  const runner = final ? b.entrants[final.winner === final.a ? final.b : final.a] : undefined;
  if (!c) return <div className="sm-empty">{smt('champion.none')}</div>;
  return (
    <div className={`sm-champ ${isMe(c, myId) ? 'is-me' : ''}`} data-testid={testId}>
      <div className="sm-champ-art">
        <FramedPortrait heroId={avatarOf(c)} frame="vo_dich" size={86} />
        <Trophy size={96} />
      </div>
      <ChampBanner name={c.name} />
      <div className="sm-champ-badge font-brush">{smt('champion.title_badge')}</div>
      <div className="text-[13px] font-extrabold text-gold">{smt('champion.power', { n: short(c.power) })}</div>
      {runner && <div className="mt-0.5 text-[12px] text-muted">{smt('champion.runner', { name: runner.name })}</div>}
      {final && onReplay && <JadeButton size="sm" className="mt-2" onClick={() => onReplay(final, b.week)} data-testid="sm-champ-replay">{smt('match.replay')}</JadeButton>}
    </div>
  );
}

export function ChampionPanel({ status, bracket, last, myId, onReplay, onWear }: {
  status: SummitStatus; bracket: SummitBracket | null; last: SummitBracket | null; myId: string;
  onReplay: (m: SummitMatch, week?: string) => void; onWear: () => void;
}) {
  const meChamp = status.reached === 'champion' || (!!bracket && bracket.champion !== null && isMe(bracket.entrants[bracket.champion], myId));
  return (
    <div data-testid="sm-champion">
      <div className="sm-sub font-brush">{smt('champion.title')}</div>
      {meChamp && (
        <div className="sm-champ-me" data-testid="sm-champ-me">
          <span className="flex-1">{smt('champion.me')}</span>
          <JadeButton size="sm" onClick={onWear} data-testid="sm-champ-wear">{smt('champion.me_go')}</JadeButton>
        </div>
      )}
      {bracket ? <ChampCard bracket={bracket} myId={myId} testId="sm-champ-now" onReplay={onReplay} /> : <div className="sm-empty">{smt('champion.none')}</div>}
      {last && last.champion !== null && (
        <>
          <div className="sm-sub font-brush">{smt('champion.last')} ({weekLabel(last.week)})</div>
          <ChampCard bracket={last} myId={myId} testId="sm-champ-last" onReplay={onReplay} />
        </>
      )}
    </div>
  );
}
