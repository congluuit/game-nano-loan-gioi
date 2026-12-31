// Màn giải một đề: xếp 5 trong 8 tướng rồi vào trận. Giải được thì chấm, thử rồi thì báo được.
// data-testid: ugc-solve, ugc-foe, ugc-cell-<ô>, ugc-hero-<id>, ugc-fight, ugc-rate-open, ugc-share, ugc-report-open.
import { useEffect, useRef, useState } from 'react';
import type { UgcItem } from '@nxt/core';
import { ugcData, ugcTitleText } from '@nxt/data';
import { t } from '../../../i18n';
import { loadUgcItem } from '../../../net/ugc';
import { useGame } from '../../store';
import { Button, Toast } from '../ui';
import type { ToastHandle } from '../ui';
import { ScreenShell } from '../ScreenShell';
import { ShareCardSheet } from '../ShareCardSheet';
import { BasketBar, SolveBoard } from './Board';
import { goUgc, setTeam, solveItem, useUgcNav } from './nav';
import { RateSheet, ReportSheet } from './Sheets';
import { authorOf, Scores } from './UgcCard';
import { ugcCard } from './drawPuzzle';

export function Solve({ item }: { item: UgcItem }) {
  const team = useUgcNav(s => s.teams[item.id]) ?? [];
  const askRate = useUgcNav(s => s.askRate) === item.id;
  const myName = useGame(s => s.state.profile.name);
  const [held, setHeld] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'' | 'rate' | 'report' | 'share'>(askRate ? 'rate' : '');
  const toast = useRef<ToastHandle>(null);
  const set = (next: UgcItem) => { if (useUgcNav.getState().item?.id === next.id) useUgcNav.setState({ item: next }); };

  useEffect(() => {
    if (askRate) useUgcNav.setState({ askRate: '' });
    // Điểm và số người thử có thể đã đổi. Lần giải vừa xong có thể chưa kịp ghi, nên giữ cờ đang có ở máy.
    void loadUgcItem(item.id).then(r => {
      const now = useUgcNav.getState().item;
      if (r.ok && now?.id === r.data.id) set({ ...r.data, solved: r.data.solved || now.solved, tried: r.data.tried || now.tried });
      else if (!r.ok && !r.net) toast.current?.show(r.error);
    });
  }, [item.id]);

  const max = ugcData.pick, missing = max - team.length;
  const full = () => toast.current?.show(t('ugc.solve.full', { max }));
  const title = ugcTitleText(item.title);
  return (
    <ScreenShell title={title} testId="ugc-solve" scroll={false} className="ug-screen" onBack={() => goUgc('home')}
      action={item.own ? undefined : (
        <Button tone="son" block disabled={missing > 0} onClick={() => solveItem(item, team)} data-testid="ugc-fight">
          {missing > 0 ? t('ugc.solve.need', { n: missing }) : t(item.solved ? 'ugc.solve.again' : 'ugc.solve.fight')}
        </Button>
      )}>
      <div className="ug-body no-scrollbar">
        <div className="ug-meta">
          <div><p>{authorOf(item)}</p><Scores item={item} /></div>
          <div className="ug-acts">
            {item.solved && !item.own && (item.rated
              ? <span className="ug-done">{t('ugc.solve.rated')}</span>
              : <Button size="sm" tone="ngoc" onClick={() => setSheet('rate')} data-testid="ugc-rate-open">{t('ugc.solve.rate')}</Button>)}
            <Button size="sm" onClick={() => setSheet('share')} data-testid="ugc-share">{t('ugc.solve.share')}</Button>
            {item.tried && !item.own && !item.reported && <button type="button" className="ug-link" onClick={() => setSheet('report')} data-testid="ugc-report-open">{t('ugc.solve.report')}</button>}
          </div>
        </div>
        <p className="ug-hint">{t(item.own ? 'ugc.solve.own' : 'ugc.solve.hint')}</p>
        <SolveBoard defense={item.defense} team={team} held={held} max={max} onHeld={setHeld} onTeam={s => setTeam(item.id, s)} onFull={full} />
      </div>
      {!item.own && <BasketBar basket={item.basket} team={team} held={held} max={max} onHeld={setHeld} onTeam={s => setTeam(item.id, s)} />}
      <Toast ref={toast} />
      {sheet === 'rate' && <RateSheet item={item} onClose={() => setSheet('')} onDone={i => { set({ ...i, solved: true, tried: true, rated: true }); setSheet(''); toast.current?.show(t('ugc.rate.done')); }} />}
      {sheet === 'report' && <ReportSheet item={item} onClose={() => setSheet('')} onDone={() => { set({ ...item, reported: true }); setSheet(''); toast.current?.show(t('ugc.report.done')); }} />}
      {sheet === 'share' && (
        <ShareCardSheet title={t('ugc.share.title')} fileName={`de-${item.id}`} text={t('ugc.share.text', { title })}
          make={() => ugcCard(item, item.own ? myName : item.owner.name || t('ugc.card.gone'))} onClose={() => setSheet('')} />
      )}
    </ScreenShell>
  );
}
