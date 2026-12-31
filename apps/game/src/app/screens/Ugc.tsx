// Tab Ra Đề của màn Câu Đố: danh sách đề, đề của tôi; giải ở ugc/Solve.tsx, dựng ở ugc/Make.tsx.
// ?mockugc=1 dùng đề giả. data-testid: ugc, ugc-list-<mục>, ugc-item-<id>, ugc-make-open, ugc-mine-open, ugc-more, ugc-close-<id>.
import { useEffect, useMemo, useRef, useState } from 'react';
import { defaultContent, ugcView } from '@nxt/core';
import type { UgcItem, UgcList } from '@nxt/core';
import { ugcData } from '@nxt/data';
import { t } from '../../i18n';
import { closeUgc, loadMyUgc, loadUgc, mockUgc } from '../../net/ugc';
import { gameNow, selState, useGame } from '../store';
import { Button, Segmented, Toast } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import type { ScreenShellProps } from '../components/ScreenShell';
import { ugcArt } from '../components/ugc/art';
import { loadDraft } from '../components/ugc/draft';
import { Make } from '../components/ugc/Make';
import { goUgc, useUgcNav } from '../components/ugc/nav';
import { AskSheet } from '../components/ugc/Sheets';
import { Solve } from '../components/ugc/Solve';
import { UgcCard } from '../components/ugc/UgcCard';
import './ugc.css';

const LISTS: readonly UgcList[] = ['pick', 'hot', 'new', 'friends'];
type Load = { status: 'loading' | 'ok' | 'net' | 'error'; items: UgcItem[]; more: boolean; page: number; error: string };
const LOADING: Load = { status: 'loading', items: [], more: false, page: 0, error: '' };

function Empty({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="ug-empty" role="status">
      {ugcArt.empty ? <img src={ugcArt.empty} alt="" width={160} height={120} /> : (
        <svg viewBox="0 0 120 84" width="120" height="84" aria-hidden>
          <path d="M22 10h76v64H22z" fill="#dce4dc" stroke="#0b1110" strokeWidth="4" />
          <path d="M22 31.3h76M22 52.6h76M47.3 10v64M72.6 10v64" stroke="#566862" strokeWidth="2.5" />
          <path d="M96 34l12 12-34 30-15 4 4-16z" fill="#c8402c" stroke="#0b1110" strokeWidth="4" strokeLinejoin="round" />
        </svg>
      )}
      <p>{text}</p>
      {onRetry && <Button size="sm" tone="ngoc" onClick={onRetry} data-testid="ugc-retry">{t('ugc.home.retry')}</Button>}
    </div>
  );
}

export function Ugc({ shell }: { shell: Pick<ScreenShellProps, 'tabs' | 'tab' | 'onTab'> }) {
  const view = useUgcNav(s => s.view);
  const item = useUgcNav(s => s.item);
  if (view === 'make') return <Make />;
  if (view === 'solve' && item) return <Solve key={item.id} item={item} />;
  if (view === 'mine') return <Mine />;
  return <Home shell={shell} />;
}

function Home({ shell }: { shell: Pick<ScreenShellProps, 'tabs' | 'tab' | 'onTab'> }) {
  const state = useGame(selState);
  const tab = useUgcNav(s => s.tab);
  const v = ugcView(state, { now: gameNow(), content: defaultContent() });
  const draft = useMemo(() => loadDraft(defaultContent(), gameNow()), []);
  const [load, setLoad] = useState<Load>(LOADING);
  const turn = useRef(0);

  const fetchPage = async (page: number, keep: UgcItem[]) => {
    const mine = ++turn.current;
    setLoad({ ...LOADING, items: keep, page });
    const r = await loadUgc(tab, page);
    if (mine !== turn.current) return;
    if (!r.ok) { setLoad({ ...LOADING, status: r.net ? 'net' : 'error', items: keep, page, error: r.error }); return; }
    // Đề mới đăng giữa hai lần tải đẩy đề cũ sang trang sau, nên bỏ cái trùng.
    const seen = new Set(keep.map(i => i.id));
    setLoad({ ...LOADING, status: 'ok', items: [...keep, ...r.data.items.filter(i => !seen.has(i.id))], more: r.data.more, page });
  };
  useEffect(() => {
    if (v.unlocked) void fetchPage(0, []);
    return () => { turn.current++; };
  }, [tab, v.unlocked]);

  const retry = () => void fetchPage(load.page, load.items);
  return (
    <ScreenShell title={t('ugc.name')} testId="ugc" className="ug-screen" bodyClassName="ug-home" {...shell}
      actionRow={v.unlocked ? (
        <>
          <Button tone="ngoc" block onClick={() => goUgc('make')} data-testid="ugc-make-open">{t(draft ? 'ugc.home.resume' : 'ugc.home.make')}</Button>
          <Button block onClick={() => goUgc('mine')} data-testid="ugc-mine-open">{t('ugc.home.mine')}</Button>
        </>
      ) : undefined}>
      {ugcArt.bg && <div className="ug-bg" aria-hidden style={{ backgroundImage: `url("${ugcArt.bg}")` }} />}
      {!v.unlocked ? <Empty text={v.label} /> : (
        <>
          <Segmented value={tab} options={LISTS.map(l => ({ value: l, label: t(`ugc.lists.${l}`) }))} onChange={next => useUgcNav.setState({ tab: next })} testId={l => `ugc-list-${l}`} />
          <p className="ug-hint" data-testid="ugc-gift">{v.rewardsLeft > 0 ? t('ugc.home.gift', { n: v.rewardsLeft, max: ugcData.solveRewardsPerDay }) : t('ugc.home.gift_done')}</p>
          <div className="ug-list">
            {load.items.map(i => <UgcCard key={i.id} item={i} plain={tab === 'pick'} onOpen={() => goUgc('solve', { item: i })} />)}
          </div>
          {load.status === 'loading' && <p className="ug-hint" role="status">{t('ugc.home.loading')}</p>}
          {load.status === 'net' && <Empty text={load.items.length ? load.error : t('ugc.home.offline')} onRetry={retry} />}
          {load.status === 'error' && <Empty text={load.error} onRetry={retry} />}
          {load.status === 'ok' && !load.items.length && <Empty text={t(`ugc.empty.${tab}`)} />}
          {load.status === 'ok' && load.more && <Button block onClick={() => void fetchPage(load.page + 1, load.items)} data-testid="ugc-more">{t('ugc.home.more')}</Button>}
          {mockUgc() && <p className="ug-hint">Đang dùng đề giả (mockugc)</p>}
        </>
      )}
    </ScreenShell>
  );
}

function Mine() {
  const posted = useUgcNav(s => s.posted);
  const [load, setLoad] = useState<Load>(LOADING);
  const [ask, setAsk] = useState<UgcItem | null>(null);
  const toast = useRef<ToastHandle>(null);
  const alive = useRef(true);
  const refresh = async () => {
    setLoad(l => ({ ...l, status: 'loading' }));
    const r = await loadMyUgc();
    if (!alive.current) return;
    setLoad(r.ok ? { ...LOADING, status: 'ok', items: r.data } : { ...LOADING, status: r.net ? 'net' : 'error', error: r.error });
  };
  useEffect(() => {
    alive.current = true;
    if (posted) { toast.current?.show(t('ugc.make.posted')); useUgcNav.setState({ posted: false }); }
    void refresh();
    return () => { alive.current = false; };
  }, []);
  const close = async (i: UgcItem) => {
    setAsk(null);
    const r = await closeUgc(i.id);
    toast.current?.show(r.ok ? t('ugc.mine.closed') : r.error);
    if (r.ok) void refresh();
  };
  return (
    <ScreenShell title={t('ugc.home.mine')} testId="ugc-mine" className="ug-screen" bodyClassName="ug-home" onBack={() => goUgc('home')}>
      <div className="ug-list">
        {load.items.map(i => (
          <UgcCard key={i.id} item={i} onOpen={i.state === 'open' ? () => goUgc('solve', { item: i }) : undefined}>
            {(i.state === 'open' || i.state === 'hidden') && <button type="button" className="ug-link is-card" onClick={() => setAsk(i)} data-testid={`ugc-close-${i.id}`}>{t('ugc.mine.close')}</button>}
          </UgcCard>
        ))}
      </div>
      {load.status === 'loading' && !load.items.length && <p className="ug-hint" role="status">{t('ugc.home.loading')}</p>}
      {(load.status === 'net' || load.status === 'error') && <Empty text={load.status === 'net' ? t('ugc.home.offline') : load.error} onRetry={() => void refresh()} />}
      {load.status === 'ok' && !load.items.length && <Empty text={t('ugc.empty.mine')} />}
      <Toast ref={toast} />
      {ask && <AskSheet title={t('ugc.mine.close')} text={t('ugc.mine.close_ask')} yes={t('ugc.mine.close')} onYes={() => void close(ask)} onClose={() => setAsk(null)} />}
    </ScreenShell>
  );
}
