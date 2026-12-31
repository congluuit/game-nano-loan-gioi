// Đua Top trong thẻ sự kiện (giữ thư mục event-extra).
// EventCard gắn <EventBoardPanel run={run} /> cho lượt có run.def.board. Bảng lấy từ GET /v1/events/board/:event
// net/events-extra.ts: top 10, hạng và điểm của tôi; bảng thưởng hạng đọc thẳng run.def.board.rewards nên hiện cả khi offline.
// Offline hay lỗi mạng: chữ eventsTextOf().board.offline thay cho bảng, điểm của tôi vẫn lấy từ save.
import { useCallback, useEffect, useState } from 'react';
import { horseScore } from '@nxt/core';
import type { EventRunView } from '@nxt/core';
import { eventsTextOf } from '@nxt/data';
import { t } from '../../../i18n';
import { eventExtraOnline, loadEventBoard } from '../../../net/events-extra';
import type { EventBoardData } from '../../../net/events-extra';
import { KnobButton } from '../GameButtons';
import { Portrait } from '../Portrait';
import { fmt } from '../ui';
import { fill, RewardIcons } from './shared';
import './event-extra.css';

const FALLBACK = {
  title: 'Đua Top', rank: 'Hạng {rank}', reward: 'Thưởng hạng', empty: 'Chưa ai có điểm, vào kiếm điểm thôi.',
  offline: 'Cần mạng để xem bảng xếp hạng.'
};

type Load = { kind: 'loading' } | { kind: 'off' } | { kind: 'ok'; data: EventBoardData };

/** Nhãn khoảng hạng của dòng thưởng: "1", "2-3", "4-10". */
function rankSpan(from: number, to: number): string {
  return from >= to ? String(to) : `${from}-${to}`;
}

export function EventBoardPanel({ run }: { run: EventRunView }) {
  const text = { ...FALLBACK, ...eventsTextOf().board };
  const rewards = [...(run.def.board?.rewards ?? [])].sort((a, b) => a.upTo - b.upTo);
  const [load, setLoad] = useState<Load>(() => (eventExtraOnline() ? { kind: 'loading' } : { kind: 'off' }));
  const id = run.def.id;
  const points = run.points;
  const horse = run.def.kind === 'ca_ngua';
  const score = (n: number) => (horse ? t('event_games.ui.horse.score', { ...horseScore(n) }) : fmt(n));

  const refresh = useCallback(() => {
    if (!eventExtraOnline()) { setLoad({ kind: 'off' }); return; }
    setLoad(l => (l.kind === 'ok' ? l : { kind: 'loading' }));
    let alive = true;
    void loadEventBoard(id, points).then(data => { if (alive) setLoad(data ? { kind: 'ok', data } : { kind: 'off' }); });
    return () => { alive = false; };
  }, [id, points]);
  // Nạp một lần khi mở khối và mỗi khi lượt đổi; điểm đổi không tự hỏi lại (nút làm mới) để khỏi gọi mạng sau mỗi lệnh.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => refresh(), [id, run.run]);

  const me = load.kind === 'ok' ? load.data.me : null;
  const top = load.kind === 'ok' ? load.data.top.slice(0, 10) : [];

  return (
    <div className="evx evx-board" data-testid={`event-board-${id}`}>
      <div className="evx-head">
        <span className="evx-title font-brush">{text.title}</span>
        {load.kind !== 'off' && (
          <KnobButton icon="refresh" size="sm" className="evx-refresh" aria-label="Làm mới" disabled={load.kind === 'loading'} onClick={refresh} />
        )}
      </div>

      <div className="evx-me" data-testid={`event-board-me-${id}`}>
        <span className="evx-me-rank font-brush">{me && me.rank > 0 ? fill(text.rank, { rank: me.rank }) : fill(text.rank, { rank: '?' })}</span>
        <span className="evx-me-pts"><span className="num">{score(me?.score ?? points)}</span>{!horse && <span className="evx-unit">điểm</span>}</span>
      </div>

      {load.kind === 'off' && <div className="evx-off">{text.offline}</div>}
      {load.kind === 'loading' && <div className="evx-off is-wait">Đang tải bảng</div>}
      {load.kind === 'ok' && top.length === 0 && <div className="evx-off">{text.empty}</div>}
      {top.length > 0 && (
        <ol className="evx-list">
          {top.map(e => (
            <li key={e.playerId} className={`evx-row ${me && e.playerId === me.playerId ? 'is-me' : ''} ${e.rank <= 3 ? `is-top is-r${e.rank}` : ''}`}>
              <span className="evx-rank num">{e.rank}</span>
              {e.avatar ? <Portrait heroId={e.avatar} className="evx-ava w-7 rounded-md border-2" /> : <span className="evx-ava evx-ava-none w-7" />}
              <span className="evx-name">{e.name}</span>
              <span className="evx-score num">{score(e.score)}</span>
            </li>
          ))}
        </ol>
      )}

      {rewards.length > 0 && (
        <div className="evx-prizes">
          <div className="evx-sub font-brush">{text.reward}</div>
          {rewards.map((r, i) => {
            const from = i === 0 ? 1 : rewards[i - 1]!.upTo + 1;
            const mine = !!me && me.rank >= from && me.rank <= r.upTo;
            return (
              <div key={r.upTo} className={`evx-prize ${mine ? 'is-me' : ''}`} data-testid={`event-board-prize-${id}-${i}`}>
                <span className="evx-prize-rank num">{rankSpan(from, r.upTo)}</span>
                <RewardIcons reward={r.reward} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
