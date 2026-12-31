// Bàn dựng đề: đội giữ đề, rổ tướng, tự giải, đặt tên rồi đăng. Mọi bước trừ đăng đều chạy ở máy, đề dở lưu ngay khi đổi.
// data-testid: ugc-make, ugc-step-<bước>, ugc-find, ugc-pick-<id>, ugc-next, ugc-test, ugc-post, ugc-discard.
import { useMemo, useRef, useState } from 'react';
import { defaultContent, ugcHeroes, ugcTeamError, ugcView } from '@nxt/core';
import { MAX_ON_FIELD, SIM_VERSION } from '@nxt/sim';
import { content, ROLE_NAMES, ugcData, ugcText, ugcTitleText } from '@nxt/data';
import { t } from '../../../i18n';
import { apiEnabled } from '../../../net/api';
import { mockAdd, mockUgc } from '../../../net/ugc';
import { gameNow, selState, useGame } from '../../store';
import { Button, Portrait, Toast } from '../ui';
import type { ToastHandle } from '../ui';
import { ScreenShell } from '../ScreenShell';
import { BasketBar, Board, heroName, HeroTile, SolveBoard } from './Board';
import { isSolved, loadDraft, MAKE_STEPS, newDraft, plain, randomTitle, saveDraft, stepDone } from './draft';
import type { MakeDraft, MakeStep } from './draft';
import { goUgc, testDraft, useUgcNav } from './nav';
import { AskSheet } from './Sheets';
import { MiniBoard } from './UgcCard';

const ROLES = Object.keys(ROLE_NAMES);

function Picker({ held, placed, mark, onTap }: { held?: string | null; placed: (id: string) => boolean; mark?: string; onTap: (id: string) => void }) {
  const [find, setFind] = useState('');
  const [role, setRole] = useState('');
  const all = useMemo(() => ugcHeroes(defaultContent(), gameNow()), []);
  const q = plain(find);
  const shown = all.filter(id => (!role || content.heroes[id]?.role === role) && (!q || plain(heroName(id)).includes(q)));
  return (
    <>
      <div className="ug-find">
        <input type="search" value={find} maxLength={24} placeholder={t('ugc.make.find')} aria-label={t('ugc.make.find')} onChange={e => setFind(e.target.value)} data-testid="ugc-find" />
        <select value={role} onChange={e => setRole(e.target.value)} aria-label={t('ugc.make.role')} data-testid="ugc-role">
          <option value="">{t('ugc.make.all')}</option>
          {ROLES.map(r => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}
        </select>
      </div>
      <div className="ug-picker no-scrollbar">
        {shown.map(id => <HeroTile key={id} id={id} held={held === id} placed={placed(id)} mark={mark} onTap={() => onTap(id)} testId={`ugc-pick-${id}`} />)}
        {!shown.length && <p className="ug-empty-line">{t('ugc.make.none')}</p>}
      </div>
    </>
  );
}

export function Make() {
  const state = useGame(selState);
  const c = defaultContent(), now = gameNow();
  const [draft, setDraft] = useState<MakeDraft>(() => loadDraft(c, now) ?? newDraft());
  const saved = useUgcNav(s => s.step);
  const [held, setHeld] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useRef<ToastHandle>(null);

  const done = (s: MakeStep) => stepDone(draft, s, c, now);
  const open = (i: number) => MAKE_STEPS.slice(0, i).every(done);
  // Sửa lại bước trước làm bước đang đứng đóng lại thì lùi về bước còn thiếu.
  const at = MAKE_STEPS.reduce((best, s, i) => (i <= MAKE_STEPS.indexOf(saved) && open(i) ? i : best), 0);
  const step = MAKE_STEPS[at]!;
  const go = (s: MakeStep) => { setHeld(null); useUgcNav.setState({ step: s }); };
  const set = (patch: Partial<MakeDraft>) => { const next = { ...draft, ...patch }; setDraft(next); saveDraft(next); };
  const full = (max: number) => () => toast.current?.show(t('ugc.solve.full', { max }));

  const v = ugcView(state, { now, content: c });
  const online = apiEnabled() || mockUgc();
  const ready = !ugcTeamError(draft.team, draft.basket);
  const toggle = (id: string) => {
    const has = draft.basket.includes(id);
    if (!has && draft.basket.length >= ugcData.basket) { full(ugcData.basket)(); return; }
    set({ basket: has ? draft.basket.filter(x => x !== id) : [...draft.basket, id], team: draft.team.filter(s => s.heroId !== id || !has) });
  };
  const fill = () => {
    const left = ugcHeroes(c, now).filter(id => !draft.basket.includes(id));
    const basket = [...draft.basket];
    while (basket.length < ugcData.basket && left.length) basket.push(left.splice(Math.floor(Math.random() * left.length), 1)[0]!);
    set({ basket });
  };
  const post = async () => {
    setBusy(true);
    const { title, defense, basket, seed, team } = draft;
    const r = mockUgc() ? mockAdd(draft)
      : await useGame.getState().dispatchAsync({ kind: 'ugc_puzzle_post', title, defense, basket, seed, solution: team, sim: SIM_VERSION });
    setBusy(false);
    if (!r.ok) { toast.current?.show(r.error); return; }
    saveDraft(null);
    goUgc('mine', { step: 'defense', posted: true });
  };
  const back = () => { if (at > 0) go(MAKE_STEPS[at - 1]!); else goUgc('home'); };

  const action = step === 'solve' && !isSolved(draft, c)
    ? <Button tone="son" block disabled={!ready} onClick={() => testDraft(draft)} data-testid="ugc-test">{ready ? t('ugc.make.test') : t('ugc.solve.need', { n: ugcData.pick - draft.team.length })}</Button>
    : step === 'post'
      ? <Button tone="son" className="gb-plain" block disabled={busy || !online || v.postsLeft < 1} onClick={() => void post()} data-testid="ugc-post">{t('ugc.make.post')}</Button>
      : <Button tone="ngoc" block disabled={!done(step)} onClick={() => go(MAKE_STEPS[at + 1]!)} data-testid="ugc-next">{t('ugc.make.next')}</Button>;
  const select = (i: 0 | 1, ids: string[], texts: Record<string, string>) => (
    <select value={draft.title[i]} onChange={e => set({ title: i ? [draft.title[0], e.target.value] : [e.target.value, draft.title[1]] })} data-testid={`ugc-title-${i}`}>
      {ids.map(id => <option key={id} value={id}>{texts[id]}</option>)}
    </select>
  );

  return (
    <ScreenShell title={t('ugc.make.title')} testId="ugc-make" scroll={false} className="ug-screen" onBack={back} action={action}
      right={<button type="button" className="ug-link" onClick={() => setAsk(true)} data-testid="ugc-discard">{t('ugc.make.discard')}</button>}>
      <ol className="ug-steps">
        {MAKE_STEPS.map((s, i) => (
          <li key={s}>
            <button type="button" disabled={!open(i)} aria-current={i === at ? 'step' : undefined} className={done(s) ? 'is-done' : ''} onClick={() => go(s)} data-testid={`ugc-step-${s}`}>
              <b>{i + 1}</b>{t(`ugc.make.step_${s}`)}
            </button>
          </li>
        ))}
      </ol>
      <p className="ug-hint" role="status">
        {step === 'defense' ? (held ? t('ugc.solve.hold', { name: heroName(held) }) : t('ugc.make.defense_hint', { min: ugcData.defenseMin, max: MAX_ON_FIELD }))
          : step === 'basket' ? t('ugc.make.basket_hint', { n: ugcData.basket })
            : step === 'solve' ? t(isSolved(draft, c) ? 'ugc.make.solved' : draft.won ? 'ugc.make.unsolved' : 'ugc.make.solve_hint') : t('ugc.make.post_hint')}
      </p>

      {step === 'defense' && (
        <div className="ug-build">
          <Board slots={draft.defense} foe max={MAX_ON_FIELD} held={held} onHeld={setHeld} onChange={defense => set({ defense })} onFull={full(MAX_ON_FIELD)} testId="ugc-def" />
          {held && draft.defense.some(s => s.heroId === held) && (
            <button type="button" className="ug-link is-mid" onClick={() => { set({ defense: draft.defense.filter(s => s.heroId !== held) }); setHeld(null); }} data-testid="ugc-remove">{t('ugc.solve.remove')}</button>
          )}
          <Picker held={held} placed={id => draft.defense.some(s => s.heroId === id)} onTap={id => setHeld(held === id ? null : id)} />
        </div>
      )}
      {step === 'basket' && (
        <div className="ug-build">
          <div className="ug-chosen">
            <p>{t('ugc.make.chosen')} {t('ugc.solve.count', { n: draft.basket.length, max: ugcData.basket })}</p>
            {draft.basket.length < ugcData.basket && <Button size="sm" onClick={fill} data-testid="ugc-fill">{t('ugc.make.suggest')}</Button>}
          </div>
          <div className="ug-slots">
            {Array.from({ length: ugcData.basket }, (_, i) => draft.basket[i]).map((id, i) => (id
              ? <button key={id} type="button" onClick={() => toggle(id)} aria-label={`${t('ugc.solve.remove')} ${heroName(id)}`} data-testid={`ugc-slot-${i}`}><Portrait heroId={id} className="w-full rounded-[8px] border-2" /></button>
              : <span key={i} />))}
          </div>
          <Picker mark={t('ugc.make.chosen')} placed={id => draft.basket.includes(id)} onTap={toggle} />
        </div>
      )}
      {step === 'solve' && (
        <>
          <div className="ug-body no-scrollbar">
            <SolveBoard defense={draft.defense} team={draft.team} held={held} max={ugcData.pick} onHeld={setHeld} onTeam={team => set({ team })} onFull={full(ugcData.pick)} />
          </div>
          <BasketBar basket={draft.basket} team={draft.team} held={held} max={ugcData.pick} onHeld={setHeld} onTeam={team => set({ team })} />
        </>
      )}
      {step === 'post' && (
        <div className="ug-body no-scrollbar">
          <div className="ug-preview paper">
            <MiniBoard slots={draft.defense} />
            <b className="font-brush" data-testid="ugc-title">{ugcTitleText(draft.title)}</b>
          </div>
          <label className="ug-field">{t('ugc.make.head')}{select(0, ugcData.titles.a, ugcText.a)}</label>
          <label className="ug-field">{t('ugc.make.tail')}{select(1, ugcData.titles.b, ugcText.b)}</label>
          <Button onClick={() => set({ title: randomTitle() })} data-testid="ugc-shuffle">{t('ugc.make.shuffle')}</Button>
          {(!online || v.postsLeft < 1) && <p className="ug-warn" role="status">{t(online ? 'ugc.make.day_done' : 'ugc.make.need_net')}</p>}
        </div>
      )}
      <Toast ref={toast} />
      {ask && (
        <AskSheet title={t('ugc.make.discard')} text={t('ugc.make.discard_ask')} yes={t('ugc.make.discard')} onClose={() => setAsk(false)}
          onYes={() => { saveDraft(null); goUgc('home', { step: 'defense' }); }} />
      )}
    </ScreenShell>
  );
}
