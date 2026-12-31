// Xếp hạng ở màn Bang: hai phần chuyển bằng nút viên. "Bang" là top bang của cụm (net/guild loadGuildRank, theo cấp bang
// rồi lực chiến): huy hiệu, tên, cấp, số người, lực chiến; bang của tôi tô nổi, nằm ngoài top thì một dòng riêng ở đáy.
// "Lực chiến" mở bảng chung Leaderboard board="power" (trọn đời, chỉ vinh danh), đóng bảng thì về lại phần Bang.
// Dùng ở tab Xếp hạng khi có bang (myGuildId) và ở sảnh chưa có bang (GuildLobby, lớp phủ GuildRankSheet).
// data-testid: guild-rank, guild-rank-guilds, guild-rank-power, guild-rank-list, guild-rank-row-<hạng>, guild-rank-mine,
// guild-rank-retry, guild-rank-sheet, guild-rank-close.
import { useCallback, useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import type { GuildSummary } from '@nxt/core';
import { Button, FitText, fmt, Modal, Segmented } from '../ui';
import { Leaderboard } from '../Leaderboard';
import { loadGuildRank } from '../../../net/guild';
import type { GuildRankData } from '../../../net/guild';
import { GuildBadge } from './common';

type RankView = 'guild' | 'power';

function RankRow({ g, rank, me, index, testId }: { g: GuildSummary; rank: number; me: boolean; index: number; testId: string }) {
  return (
    <li className={`gd-row gd-rank-row ${me ? 'is-me' : ''} ${rank <= 3 ? `is-r${rank}` : ''}`} style={{ '--i': Math.min(index, 12) } as CSSProperties} data-testid={testId}>
      <span className="gd-rank-no num">{rank}</span>
      <GuildBadge id={g.badge} size={40} />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="flex items-baseline gap-1.5">
          <FitText className="gd-card-name min-w-0 flex-1">{me ? <>{g.name} <span className="gd-rank-you">Bang mình</span></> : g.name}</FitText>
          <span className="gd-lv num">Cấp {g.level}</span>
        </span>
        <span className="gd-card-meta">
          <span><b className="num">{g.memberCount}</b>/{g.maxMembers} người</span>
          <span>Bang chủ {g.leaderName}</span>
        </span>
      </span>
      <span className="gd-rank-power">
        <b className="num">{fmt(g.power)}</b>
        <span>lực chiến</span>
      </span>
    </li>
  );
}

/**
 * onPower: nơi dùng tự mở bảng Lực chiến (sảnh mở ngoài Modal để lớp phủ không bị khung Modal giam). Không truyền thì tự mở ở đây.
 */
export function GuildRank({ myGuildId, onPower }: { myGuildId?: string; onPower?: () => void }) {
  const [view, setViewRaw] = useState<RankView>('guild');
  const setView = (v: RankView) => { if (v === 'power' && onPower) onPower(); else setViewRaw(v); };
  const [data, setData] = useState<GuildRankData | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(() => {
    let live = true;
    setData(null);
    setErr('');
    void loadGuildRank().then(r => {
      if (!live) return;
      if (r.ok) setData(r.data); else setErr(r.error);
    });
    return () => { live = false; };
  }, []);
  useEffect(() => load(), [load]);

  const mine = data?.mine ?? null;
  const mineOut = mine && !data!.guilds.some(g => g.id === mine.guild.id) ? mine : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col px-3 pb-3" data-testid="guild-rank">
      <div className="gd-rank-seg">
        <Segmented<RankView> value={view} onChange={setView}
          options={[{ value: 'guild', label: 'Bang' }, { value: 'power', label: 'Lực chiến' }]}
          testId={v => (v === 'guild' ? 'guild-rank-guilds' : 'guild-rank-power')} />
      </div>
      <p className="gd-hint !mt-1">Xếp theo cấp bang, bằng cấp thì bang nào lực chiến cao hơn đứng trên. Bảng chỉ để khoe, không phát quà.</p>
      {!data && !err && <div className="gd-empty">Đang đếm bang</div>}
      {err && (
        <div className="gd-empty">
          <div>{err}</div>
          <Button tone="ngoc" size="sm" className="mt-2" onClick={load} data-testid="guild-rank-retry">Thử lại</Button>
        </div>
      )}
      {data && (
        <>
          <ul className="gd-rows gd-rank-list no-scrollbar min-h-0 flex-1 overflow-y-auto" data-testid="guild-rank-list">
            {data.guilds.length === 0 && <li className="gd-empty">Cụm này chưa có bang nào. Lập một bang là lên hạng 1 liền.</li>}
            {data.guilds.map((g, i) => {
              const me = !!myGuildId && g.id === myGuildId;
              return <RankRow key={g.id} g={g} rank={g.rank} me={me} index={i} testId={me ? 'guild-rank-mine' : `guild-rank-row-${g.rank}`} />;
            })}
          </ul>
          {mineOut && (
            <ul className="gd-rows gd-rank-foot">
              <RankRow g={mineOut.guild} rank={mineOut.rank} me index={0} testId="guild-rank-mine" />
            </ul>
          )}
        </>
      )}
      {view === 'power' && <Leaderboard board="power" onClose={() => setViewRaw('guild')} />}
    </div>
  );
}

/** Lớp phủ xếp hạng cho sảnh chưa có bang. */
export function GuildRankSheet({ onClose }: { onClose: () => void }) {
  const [power, setPower] = useState(false);
  return (
    <>
      <Modal onClose={onClose} testId="guild-rank-sheet" className="!max-w-md">
        <div className="gd-sheet gd-rank-sheet">
          <div className="gd-sec-title">
            <span className="title-brush text-[22px] leading-none">Xếp hạng bang</span>
            <Button size="sm" onClick={onClose} data-testid="guild-rank-close">Đóng</Button>
          </div>
          <GuildRank onPower={() => setPower(true)} />
        </div>
      </Modal>
      {power && <Leaderboard board="power" onClose={() => setPower(false)} />}
    </>
  );
}
