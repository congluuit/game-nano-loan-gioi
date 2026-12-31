// Bảng tỉ số lượt ba đội: ba hàng trận, đội ta bên trái, địch bên phải, dấu thắng thua ở giữa.
import { teamPower } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { content } from '@nxt/data';
import { t } from '../../../i18n';
import { short } from '../kit';
import { FitText } from '../FitText';
import { Portrait } from '../Portrait';
import { score } from './rounds';
import './multi.css';

function Faces({ team, foe, dim }: { team: readonly UnitInput[]; foe?: boolean; dim?: boolean }) {
  return (
    <span className={`mt-side ${foe ? 'is-foe' : ''} ${dim ? 'is-out' : ''}`}>
      <span className="mt-faces">
        {[...team].sort((a, b) => a.cell - b.cell).map(u => <Portrait key={u.heroId} heroId={u.heroId} skin={u.skin} flip={foe} className="mt-face" />)}
      </span>
      <span className="mt-power num">{short(teamPower([...team], content))}</span>
    </span>
  );
}

export function ScoreBoard({ me, foe, mine, theirs, results, next }: {
  me: string; foe: string; mine: readonly UnitInput[][]; theirs: readonly UnitInput[][]; results: readonly boolean[];
  /** Trận sắp đánh (từ 0), không ghi là lượt đã xong. */
  next?: number;
}) {
  const { a, b } = score(results);
  return (
    <div className="mt-board" data-testid="multi-board" data-score={`${a}-${b}`}>
      <div className="mt-head">
        <FitText className="mt-name">{me}</FitText>
        <span className="mt-score font-brush num" aria-label={t('multi.score', { a, b })}><b className={a > b ? 'is-up' : ''}>{a}</b><i>:</i><b className={b > a ? 'is-up' : ''}>{b}</b></span>
        <FitText className="mt-name is-foe">{foe}</FitText>
      </div>
      <ol className="mt-rounds">
        {mine.map((team, i) => {
          const r = results[i];
          const skipped = r === undefined && next === undefined;
          return (
            <li key={i} className={`mt-round ${i === next ? 'is-next' : ''} ${skipped ? 'is-skipped' : ''}`} data-testid={`multi-round-${i}`}>
              <Faces team={team} dim={r === false} />
              <span className="mt-mark">
                <small>{t('multi.round', { n: i + 1 })}</small>
                <b className={r === undefined ? '' : r ? 'is-win' : 'is-lose'}>{r === undefined ? (skipped ? 'Khỏi đánh' : i === next ? 'Sắp đánh' : 'Chờ') : r ? 'Thắng' : 'Thua'}</b>
              </span>
              <Faces team={theirs[i] ?? []} foe dim={r === true} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
