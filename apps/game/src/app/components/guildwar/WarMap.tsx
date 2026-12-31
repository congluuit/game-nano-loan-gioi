// Bản đồ Bang chiến: thanh so sao hai bang và hai thành đối diện (thành địch trên, thành ta dưới, sông
// chiến tuyến ở giữa). Mỗi thành ba cổng (Tả Môn, Chính Môn, Hữu Môn), mỗi cổng một cột ô; ô có sao đã mất (0 đến 3), tên người giữ,
// lực chiến. Ô của người xem viền kim nhũ. Nền bản đồ là bg_map.webp của art-war (thành địch trên, ta dưới) kéo theo khung, dưới nó là gradient CSS dự phòng.
// data-testid: gw-score, gw-score-us, gw-score-them, gw-city-us, gw-city-them, gw-cell-<side>-<id>.
import type { GuildWarCell, GuildWarMap, GuildWarSide } from '@nxt/core';
import { FitText, short } from '../ui';
import { GuildBadge } from '../guild/common';
import { StarRow, Tinted, WAR_MAP_BG, WarFlag, WarStar } from './art';
import { gateName, gateOrder, wt } from './text';

export function ScoreBar({ us, them }: { us: GuildWarSide; them: GuildWarSide }) {
  const total = us.stars + them.stars;
  const pct = total > 0 ? Math.round((us.stars / total) * 100) : 50;
  const tie = total > 0 && us.stars === them.stars;
  return (
    <div className="gw-score" data-testid="gw-score">
      <div className="gw-score-side is-us">
        <GuildBadge id={us.badge || 'trong_dong'} size={34} />
        <span className="min-w-0 flex-1">
          <FitText className="gw-score-name">{us.name}</FitText>
          <span className="gw-score-k">{wt('map.stars_us')}</span>
        </span>
        <b className="gw-score-num num" data-testid="gw-score-us">{us.stars}</b>
      </div>
      <div className="gw-score-side is-them">
        <b className="gw-score-num num" data-testid="gw-score-them">{them.stars}</b>
        <span className="min-w-0 flex-1 text-right">
          <FitText className="gw-score-name">{them.name}</FitText>
          <span className="gw-score-k">{them.virtual ? `${wt('map.virtual')}, ` : ''}{wt('map.stars_them')}</span>
        </span>
        <GuildBadge id={them.badge || 'den_long'} size={34} />
      </div>
      <div className="gw-score-bar" aria-hidden>
        <i className="is-us" style={{ width: `${pct}%` }} />
        <i className="is-them" style={{ width: `${100 - pct}%` }} />
      </div>
      {tie && <div className="gw-score-tie">{wt('map.tie')}</div>}
    </div>
  );
}

interface MapProps {
  map: GuildWarMap;
  myId: string;
  /** Chạm một ô (cả hai thành); màn quyết định xem trước hay báo ô nhà. */
  onCell: (cell: GuildWarCell, side: 'us' | 'them') => void;
  /** Ô đang mở xem trước. */
  focus?: string | null;
}

export function WarMap({ map, myId, onCell, focus }: MapProps) {
  return (
    <div className="gw-field" style={{ backgroundImage: `url(${WAR_MAP_BG()})` }}>
      <City side="them" data={map.them} myId={myId} onCell={onCell} focus={focus} />
      <div className="gw-front" aria-hidden><span>{wt('map.tap_hint')}</span></div>
      <City side="us" data={map.us} myId={myId} onCell={onCell} focus={focus} />
    </div>
  );
}

function City({ side, data, myId, onCell, focus }: { side: 'us' | 'them'; data: GuildWarMap['us']; myId: string; onCell: MapProps['onCell']; focus?: string | null }) {
  const order = gateOrder(data.cells);
  const lost = data.cells.reduce((a, c) => a + c.stars, 0);
  return (
    <section className={`gw-city is-${side}`} data-testid={`gw-city-${side}`}>
      <div className="gw-city-head">
        <WarFlag side={side} size={30} />
        <span className="min-w-0 flex-1">
          <span className="gw-city-k">{wt(`map.${side}`)}</span>
          <FitText className="gw-city-name">{data.name}</FitText>
        </span>
        <span className="gw-city-lost"><WarStar on size={12} /> <b className="num">{lost}</b>/<span className="num">{data.cells.length * 3}</span></span>
      </div>
      <div className="gw-gates" style={{ gridTemplateColumns: `repeat(${Math.max(1, order.length)}, minmax(0, 1fr))` }}>
        {order.map(g => {
          const cells = data.cells.filter(c => c.gate === g).sort((a, b) => (Number(a.id.split('-')[1]) || 0) - (Number(b.id.split('-')[1]) || 0));
          const broken = cells.filter(c => c.stars >= 3).length;
          return (
            <div key={g} className="gw-gate">
              <div className="gw-gate-head">
                <Tinted name="gate_gray" side={side} size={18} className="gw-gate-icon" />
                <FitText className="gw-gate-name">{gateName(g, order)}</FitText>
                <span className="gw-gate-count num">{broken}/{cells.length}</span>
              </div>
              {cells.map(c => (
                <Cell key={c.id} c={c} side={side} me={!!myId && c.playerId === myId} focus={focus === `${side}:${c.id}`} onClick={() => onCell(c, side)} />
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Cell({ c, side, me, focus, onClick }: { c: GuildWarCell; side: 'us' | 'them'; me: boolean; focus: boolean; onClick: () => void }) {
  const broken = c.stars >= 3;
  return (
    <button type="button" className={`gw-cell is-${side} ${me ? 'is-me' : ''} ${broken ? 'is-broken' : ''} ${focus ? 'is-focus' : ''}`}
      onClick={onClick} data-testid={`gw-cell-${side}-${c.id}`} data-stars={c.stars}>
      <span className="gw-cell-top">
        <Tinted name={broken ? 'cell_broken_gray' : 'cell_gray'} side={side} size={15} className="gw-cell-icon" />
        <StarRow n={c.stars} size={11} />
        <span className="gw-cell-no num">{c.id.split('-')[1]}</span>
      </span>
      <FitText className="gw-cell-name" min={8.5}>{me ? `${c.name} (${wt('map.me')})` : c.name}</FitText>
      <span className="gw-cell-power num">{broken ? wt('map.broken') : short(c.power)}</span>
    </button>
  );
}
