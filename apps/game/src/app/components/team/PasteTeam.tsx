// Hộp Dán Mã Trận của màn Xếp trận: đọc mã, báo tướng thiếu, đang đi, bị luật cấm rồi xếp phần còn lại.
// data-testid: team-paste, team-paste-input, team-paste-read, team-paste-error, team-paste-plan, team-paste-ok, team-paste-cancel.
import { useMemo, useState } from 'react';
import { decodeTeam, decodeTeams, MULTI_TEAMS } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { petDefs } from '@nxt/data';
import type { LineupRule } from '@nxt/sim';
import { t } from '../../../i18n';
import { Button, Dialog, Modal, uiSfx } from '../kit';
import { Portrait } from '../Portrait';
import { heroNames, planTeam, planTeams } from './teamPlan';
import type { TeamPlan } from './teamPlan';
import './team.css';

export function PasteTeam({ state, rules, max, target, initial = '', onApply, onApplyAll, onClose }: {
  state: PlayerState; rules: readonly LineupRule[]; max: number;
  /** Tên đội sắp bị thay. */
  target: string;
  initial?: string;
  onApply: (plan: TeamPlan, withPet: boolean) => void;
  /** Có khi đang xếp ba đội, dán từ hai mã trở lên thì thay cả ba. */
  onApplyAll?: (plans: TeamPlan[]) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(initial);
  const [note, setNote] = useState('');
  const [withPet, setWithPet] = useState(true);
  const read = useMemo(() => (text.trim() ? decodeTeam(text) : null), [text]);
  const plan = useMemo(() => (read?.ok ? planTeam(state, read.team, rules, max) : null), [read, state, rules, max]);
  const many = useMemo(() => {
    const teams = onApplyAll ? decodeTeams(text, MULTI_TEAMS) : [];
    return teams.length > 1 ? { teams, ...planTeams(state, teams, max) } : null;
  }, [text, state, max, !onApplyAll]);
  const off = plan ? new Set([...plan.missing, ...plan.away, ...plan.banned, ...plan.over]) : new Set<string>();
  const petName = plan?.pet ? petDefs[plan.pet.id]?.name ?? '' : '';
  const paste = async () => {
    uiSfx();
    try {
      setText(await navigator.clipboard.readText());
      setNote('');
    } catch {
      setNote(t('team_code.paste.clipboard_denied'));
    }
  };

  return (
    <Modal onClose={onClose} testId="team-paste">
      <Dialog title={t('team_code.paste.title')} actions={<>
        <Button className="flex-1" sfx="back" onClick={onClose} data-testid="team-paste-cancel">{t('team_code.paste.cancel')}</Button>
        <Button tone="ngoc" className="flex-1" disabled={many ? !many.plans.some(p => p.slots.length) : !plan?.slots.length} onClick={() => { if (many) onApplyAll?.(many.plans); else if (plan) onApply(plan, withPet); }} data-testid="team-paste-ok">{t('team_code.paste.ok')}</Button>
      </>}>
        <label className="tc-label" htmlFor="team-paste-input">{t('team_code.paste.label')}</label>
        <div className="tc-code">
          <input id="team-paste-input" className="tc-input" value={text} onChange={e => { setText(e.target.value); setNote(''); }} maxLength={400}
            autoComplete="off" autoCapitalize="characters" spellCheck={false} data-testid="team-paste-input" />
          <Button size="sm" tone="ngoc" onClick={() => void paste()} data-testid="team-paste-read">{t('team_code.paste.from_clipboard')}</Button>
        </div>
        {note && <p className="tc-note" role="status">{note}</p>}
        {read && !read.ok && <p className="tc-note is-bad" role="alert" data-testid="team-paste-error">{read.error}</p>}
        {many && (
          <div className="tc-plan" data-testid="team-paste-many">
            <p>{t('multi.code.found', { n: many.teams.length })}</p>
            {many.teams.map((team, i) => {
              const ok = new Set(many.plans[i]!.slots.map(s => s.heroId));
              return <div key={i} className="tc-faces is-many">{team.slots.map(s => <Portrait key={s.heroId} heroId={s.heroId} className={`tc-face ${ok.has(s.heroId) ? '' : 'is-off'}`} />)}</div>;
            })}
            {many.dup.length > 0 && <p className="is-bad">{t('multi.code.dup', { names: heroNames(many.dup) })}</p>}
            {many.plans.some(p => p.missing.length) && <p className="is-bad">{t('team_code.paste.missing', { names: heroNames(many.plans.flatMap(p => p.missing)) })}</p>}
            {many.plans.some(p => p.away.length) && <p className="is-bad">{t('team_code.paste.away', { names: heroNames(many.plans.flatMap(p => p.away)) })}</p>}
            <p>{t('multi.code.target')}</p>
          </div>
        )}
        {!many && read?.ok && plan && (
          <div className="tc-plan" data-testid="team-paste-plan">
            <div className="tc-faces is-big">
              {read.team.slots.map(s => <Portrait key={s.heroId} heroId={s.heroId} className={`tc-face ${off.has(s.heroId) ? 'is-off' : ''}`} />)}
            </div>
            {plan.missing.length > 0 && <p className="is-bad">{t('team_code.paste.missing', { names: heroNames(plan.missing) })}</p>}
            {plan.away.length > 0 && <p className="is-bad">{t('team_code.paste.away', { names: heroNames(plan.away) })}</p>}
            {plan.banned.length > 0 && <p className="is-bad">{t('team_code.paste.banned', { names: heroNames(plan.banned) })}</p>}
            {plan.over.length > 0 && <p className="is-bad">{t('team_code.paste.over', { n: max, names: heroNames(plan.over) })}</p>}
            {plan.slots.length === 0 ? <p>{t('team_code.paste.none')}</p> : <>
              {off.size > 0 && <p>{t('team_code.paste.rest', { n: plan.slots.length })}</p>}
              <p>{t('team_code.paste.target', { name: target })}</p>
            </>}
            {plan.pet && !plan.pet.owned && <p>{t('team_code.paste.pet_missing', { name: petName })}</p>}
            {plan.pet?.owned && !plan.pet.active && (
              <label className="tc-check">
                <input type="checkbox" checked={withPet} onChange={e => setWithPet(e.target.checked)} data-testid="team-paste-pet" />
                <span>{t('team_code.paste.pet', { name: petName })}<small>{t('team_code.paste.pet_note')}</small></span>
              </label>
            )}
          </div>
        )}
      </Dialog>
    </Modal>
  );
}
