// Nhánh đấu Giải Đỉnh Cao:
//   - GroupGrid: 16 bảng thành lưới hai cột, mỗi bảng là bảng xếp hạng (hạng, tên, thắng, thua; hai người đầu đi tiếp có vạch
//     ngọc). Bảng có tôi viền kim nhũ và đứng đầu lưới. Chạm một bảng mở ra các trận của bảng đó (MatchCard).
//   - KnockoutTree: cây loại trực tiếp vòng 32 tới chung kết thành các cột, cuộn ngang ở khung 390 rộng. Mỗi ô là một trận (hai
//     tên, người thắng đậm, chung kết có tỉ số, trận chưa đánh có giờ); trận chưa có người ghi Chờ người thắng. Ô cách nhau gấp đôi mỗi cột để thẳng hàng
//     với hai ô nuôi, có nét nối. Chạm ô có trận mở thẻ trận đầy đủ. Đường đi của tôi viền kim nhũ.
// data-testid: sm-groups, sm-group-<id>, sm-tree, sm-node-<id>.
import { useMemo } from 'react';
import type { SummitBracket, SummitMatch } from '@nxt/core';
import { summitGroupMatches } from '@nxt/data';
import { FitText } from '../FitText';
import { KO_STAGES } from '../../../net/summit';
import { EntrantName, isMe, mineMatch } from './MatchCard';
import { clock, smt, stageName } from './text';

export function GroupGrid({ bracket: b, myId, open, onOpen }: {
  bracket: SummitBracket; myId: string; open: string | null; onOpen: (id: string | null) => void;
}) {
  const order = useMemo(() => {
    const mineFirst = [...b.groups];
    const i = mineFirst.findIndex(g => g.members.some(s => isMe(b.entrants[s], myId)));
    if (i > 0) mineFirst.unshift(...mineFirst.splice(i, 1));
    return mineFirst;
  }, [b, myId]);
  if (!b.groups.length) return <div className="sm-empty">{smt('bracket.empty')}</div>;
  return (
    <div className="sm-groups" data-testid="sm-groups">
      {order.map(g => {
        const rows = g.standings.length ? g.standings : g.members.map(seed => ({ seed, wins: 0, losses: 0 }));
        const mine = g.members.some(s => isMe(b.entrants[s], myId));
        const started = rows.some(r => r.wins + r.losses > 0);
        return (
          <button key={g.id} type="button" className={`sm-group ${mine ? 'is-mine' : ''} ${open === g.id ? 'is-open' : ''}`}
            onClick={() => onOpen(open === g.id ? null : g.id)} data-testid={`sm-group-${g.id}`}>
            <div className="sm-group-head">
              <span className="font-brush text-[15px]">{smt('bracket.group', { name: g.id })}</span>
              {mine && <span className="sm-tag is-me">{smt('bracket.my_group')}</span>}
              <span className="ml-auto sm-group-col">{smt('bracket.head.win')}</span>
              <span className="sm-group-col">{smt('bracket.head.lose')}</span>
            </div>
            {rows.map((r, i) => (
              <div key={r.seed} className={`sm-group-row ${started && i < 2 ? 'is-up' : ''}`}>
                <span className="sm-group-rank num">{i + 1}</span>
                <EntrantName e={b.entrants[r.seed]} myId={myId} className="min-w-0 flex-1" />
                <span className="sm-group-col num">{r.wins}</span>
                <span className="sm-group-col num">{r.losses}</span>
              </div>
            ))}
          </button>
        );
      })}
    </div>
  );
}

/** Trận vòng bảng của bảng id (trận server trả, xếp theo giờ). */
export function groupMatchesOf(b: SummitBracket, id: string): SummitMatch[] {
  const list = b.matches.filter(m => m.stage === 'group' && m.id.replace(/\d.*$/, '') === id);
  if (list.length) return list.sort((x, y) => x.at - y.at || x.id.localeCompare(y.id));
  // Server chưa trả trận (giải mới chốt): dựng khung trận từ lịch để vẫn thấy ai gặp ai.
  const gi = b.groups.findIndex(g => g.id === id);
  if (gi < 0) return [];
  const members = b.groups.map(g => g.members);
  return summitGroupMatches(b.week, members).filter(m => m.id.replace(/\d.*$/, '') === id);
}

/** Trận vòng stage xếp theo số thứ tự trong id (top32-3 là 3). */
function roundOf(b: SummitBracket, stage: string): SummitMatch[] {
  return b.matches.filter(m => m.stage === stage).sort((x, y) => numOf(x.id) - numOf(y.id));
}
const numOf = (id: string) => Number(/-(\d+)$/.exec(id)?.[1] ?? 0);

const NODE_H = 46;
const GAP = 6;

export function KnockoutTree({ bracket: b, myId, onMatch }: { bracket: SummitBracket; myId: string; onMatch: (m: SummitMatch) => void }) {
  // Cột đầu là vòng đầu có trận (giải ít người bắt đầu muộn hơn), mặc định vòng 32.
  const first = Math.max(0, KO_STAGES.findIndex(s => b.matches.some(m => m.stage === s)));
  const firstCount = Math.max(1, roundOf(b, KO_STAGES[first]!).length || 16);
  const cols = KO_STAGES.slice(first).map((stage, k) => {
    const slots = Math.max(1, Math.round(firstCount / 2 ** k));
    const ms = roundOf(b, stage);
    return { stage, slots: Array.from({ length: slots }, (_, i) => ms.find(m => numOf(m.id) === i + 1) ?? null) };
  });
  const height = firstCount * (NODE_H + GAP);
  return (
    <div className="sm-tree-wrap no-scrollbar" data-testid="sm-tree">
      <div className="sm-tree" style={{ height: height + 26 }}>
        {cols.map((c, k) => {
          const pitch = height / c.slots.length;
          return (
            <div key={c.stage} className={`sm-tree-col ${c.stage === 'final' ? 'is-final' : ''}`}>
              <div className="sm-tree-title font-brush">{stageName(c.stage)}</div>
              <div className="relative" style={{ height }}>
                {c.slots.map((m, i) => {
                  const top = pitch * i + (pitch - NODE_H) / 2;
                  const mine = m ? mineMatch(m, b, myId) : false;
                  return (
                    <div key={i} className="sm-node-slot" style={{ top, height: NODE_H }}>
                      {k > 0 && <span className="sm-link-in" aria-hidden />}
                      {k < cols.length - 1 && <span className={`sm-link-out ${i % 2 === 0 ? 'is-down' : 'is-up'}`} style={{ height: pitch / 2 }} aria-hidden />}
                      <button type="button" className={`sm-node ${m ? '' : 'is-empty'} ${mine ? 'is-mine' : ''}`} disabled={!m}
                        onClick={() => m && onMatch(m)} data-testid={m ? `sm-node-${m.id}` : undefined}>
                        {m ? (
                          <>
                            <NodeLine m={m} seed={m.a} b={b} myId={myId} score={m.wins?.[0]} right={m.winner === null ? clock(m.at).split(' ')[0] : undefined} />
                            <NodeLine m={m} seed={m.b} b={b} myId={myId} score={m.wins?.[1]} />
                          </>
                        ) : <span className="sm-node-tbd">{smt('bracket.tbd')}</span>}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function NodeLine({ m, seed, b, myId, score, right }: { m: SummitMatch; seed: number; b: SummitBracket; myId: string; score?: number; right?: string }) {
  const e = b.entrants[seed];
  const state = m.winner === null ? '' : m.winner === seed ? 'is-win' : 'is-lose';
  return (
    <span className={`sm-node-line ${state} ${isMe(e, myId) ? 'is-me' : ''}`}>
      <FitText className="sm-node-name" min={8}>{e?.name ?? smt('bracket.tbd')}</FitText>
      {score !== undefined && <b className="num">{score}</b>}
      {right && <span className="sm-node-when">{right}</span>}
    </span>
  );
}
