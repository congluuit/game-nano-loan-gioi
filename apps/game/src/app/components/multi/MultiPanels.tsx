// Khối ba đội ở màn Đấu trường và Bang chiến: thẻ lượt đang dở, tóm tắt ba đội mỗi bên, hộp hỏi khi bỏ lượt cũ.
// data-testid: multi-resume, multi-resume-go, multi-teams, multi-edit-<side>, multi-quit, multi-quit-go, multi-quit-stay.
import { useEffect, useMemo, useState } from 'react';
import type { MultiPending, MultiSide, Slot } from '@nxt/core';
import { content } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { t } from '../../../i18n';
import { gameNow, selState, useGame } from '../../store';
import { Button, Dialog, Modal, short } from '../kit';
import { Portrait } from '../Portrait';
import { pendingRun, runBoard, score, sideTeams, startNextRound, waitText } from './rounds';
import './multi.css';

export function MultiResume({ onError }: { onError: (e: string) => void }) {
  const state = useGame(selState);
  const [, tick] = useState(0);
  const run = pendingRun(state);
  const live = !!run?.resume;
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => tick(n => n + 1), 1000);
    return () => clearInterval(id);
  }, [live]);
  const board = run && runBoard(state);
  if (!run || !board) return null;
  const { a, b } = score(run.results);
  const n = run.results.length + 1;
  const open = !!state.battle.multi?.open;
  return (
    <div className="mt-resume" data-testid="multi-resume">
      <span className="mt-resume-score font-brush num" aria-label={t('multi.score', { a, b })}>{a}:{b}</span>
      <span className="min-w-0 flex-1">
        {run.resume
          ? <><b>{t('multi.resume.title', { name: board.foe })}</b><small>{t('multi.resume.left', { time: waitText(run.until - gameNow()), n })}</small></>
          : <small>{t(open ? 'multi.resume.broken' : 'multi.resume.expired', { name: board.foe })}</small>}
      </span>
      {run.resume && <Button tone="son" size="sm" onClick={() => { const e = startNextRound(run); if (e) onError(e); }} data-testid="multi-resume-go">{t('multi.resume.go')}</Button>}
    </div>
  );
}

/** Mở lượt mới khi lượt cũ còn đánh tiếp được: hỏi trước vì lượt cũ sẽ tính thua. */
export function MultiQuit({ run, onStay, onGo, onClose }: { run: MultiPending; onStay: () => void; onGo: () => void; onClose: () => void }) {
  const board = runBoard(useGame.getState().state);
  const { a, b } = score(run.results);
  return (
    <Modal onClose={onClose} testId="multi-quit">
      <Dialog title={t('multi.quit.title')} actions={<>
        <Button className="flex-1" onClick={onGo} data-testid="multi-quit-go">{t('multi.quit.go')}</Button>
        <Button tone="ngoc" className="flex-1" onClick={onStay} data-testid="multi-quit-stay">{t('multi.quit.stay')}</Button>
      </>}>
        <p className="text-center text-[14px] font-bold">{t('multi.quit.body', { a, b, name: board?.foe ?? '' })}</p>
      </Dialog>
    </Modal>
  );
}

function Row({ slots, filled, n, power }: { slots: readonly Slot[]; filled: readonly string[]; n: number; power: number }) {
  return (
    <li className="mt-team">
      <span className="mt-team-n">{t('multi.team', { n })}<small className="num">{short(power)}</small></span>
      <span className="mt-team-faces">
        {slots.map(s => <Portrait key={s.heroId} heroId={s.heroId} className={`mt-face ${filled.includes(s.heroId) ? 'is-filled' : ''}`} />)}
      </span>
    </li>
  );
}

/** Hai đội sau của đối thủ, đội đầu đã nằm ở thẻ chính. */
export function MultiFoeRows({ extra }: { extra: readonly (readonly UnitInput[])[] }) {
  return (
    <div className="mt-extra" data-testid="multi-foe-extra">
      {extra.map((team, i) => (
        <div key={i} className="mt-extra-row">
          <span>{t('multi.team', { n: i + 2 })}</span>
          <span className="mt-faces">{team.map(u => <Portrait key={u.heroId} heroId={u.heroId} skin={u.skin} flip className="mt-face" />)}</span>
          <span className="num">{short(teamPower(team, content))}</span>
        </div>
      ))}
    </div>
  );
}

export function MultiTeams({ sides, back }: { sides: readonly MultiSide[]; back: 'arena' | 'guild_war' }) {
  const state = useGame(selState);
  const { openFormation } = useGame.getState();
  const data = useMemo(() => sides.map(side => ({ side, info: sideTeams(state, side) })), [state.lineups, state.heroes, state.expeditions, state.equipment]);
  return (
    <div className="mt-teams" data-testid="multi-teams">
      {data.map(({ side, info }) => {
        const filled = info?.filled.flat().length ?? 0;
        return (
          <section key={side}>
            <div className="mt-teams-head">
              <b>{t(`multi.side.${side}`)}</b>
              <Button tone="ngoc" size="sm" onClick={() => openFormation({ kind: 'multi', side, back })} data-testid={`multi-edit-${side}`}>{t('multi.edit')}</Button>
            </div>
            {info ? <ol>{info.teams.map((x, i) => <Row key={i} slots={x} filled={info.filled[i]!} n={i + 1} power={info.power[i]!} />)}</ol> : <p>{t('multi.short')}</p>}
            {filled > 0 && <p>{t('multi.filled', { n: filled })}</p>}
          </section>
        );
      })}
    </div>
  );
}
