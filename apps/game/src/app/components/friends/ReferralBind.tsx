// Nhập mã giới thiệu: hộp nhập mã, dòng trong Cài đặt (cho người chưa mở Bạn bè), lời nhắc khi mở game bằng link mời.
// data-testid: ref-bind, ref-bind-input, ref-bind-ok, ref-bind-close, set-referral, ref-prompt, ref-prompt-open, ref-prompt-later.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { referralBindLeft } from '@nxt/core';
import { normReferralCode, REFERRAL_CODE_LEN, referralData } from '@nxt/data';
import { t } from '../../../i18n';
import { bindReferral, clearPendingRef, hideRefPrompt, pendingRef, referralOnline, refPromptOff } from '../../../net/referral';
import { gameNow, selState, useGame } from '../../store';
import { Button, Dialog, Modal } from '../kit';
import { RewardChips } from './RewardChips';
import './referral.css';

export const rt = (key: string, vars?: Record<string, string | number>) => t(`referral.${key}`, vars);

export function ReferralBindDialog({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState(pendingRef);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const c = normReferralCode(code);
    if (!c) { setErr(rt('bind.wrong')); return; }
    setBusy(true);
    const r = await bindReferral(c);
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    onClose();
    useGame.getState().showReward(r.data.reward);
  };
  return (
    <Modal onClose={onClose} testId="ref-bind">
      <Dialog title={rt('bind.title')}>
        <form onSubmit={e => { e.preventDefault(); void submit(); }}>
          <p>{rt('bind.desc')}</p>
          <label className="rf-field">
            <span>{rt('bind.label')}</span>
            <input className="rf-input num" value={code} maxLength={REFERRAL_CODE_LEN + 2} autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false}
              onChange={e => { setCode(e.target.value.toUpperCase()); setErr(''); }} aria-invalid={!!err} data-testid="ref-bind-input" />
          </label>
          {err && <p className="rf-err" role="alert">{err}</p>}
          <div className="rf-gift"><span>{rt('bind.gift')}</span><RewardChips reward={referralData.welcome} size={34} /></div>
          <p className="rf-note">{rt('bind.perk')}</p>
          <div className="mt-3 flex gap-2">
            <Button className="flex-1" sfx="back" onClick={onClose} type="button" data-testid="ref-bind-close">{rt('bind.later')}</Button>
            <Button tone="ngoc" className="flex-1" type="submit" disabled={busy || !code.trim()} data-testid="ref-bind-ok">{rt('bind.ok')}</Button>
          </div>
        </form>
      </Dialog>
    </Modal>
  );
}

/** Số ngày còn lại để nhập mã, 0 là hết hạn, đã nhập, hoặc không có mạng để nhập. */
export function useBindDays(): number {
  const state = useGame(selState);
  return referralOnline() ? Math.ceil(referralBindLeft(state, gameNow()) / 86_400_000) : 0;
}

/** Ô nhập mã ở Cài đặt và tab Tuyển Dụng; hết hạn mà chưa từng nhập thì không hiện. */
export function ReferralBindRow() {
  const by = useGame(selState).referral?.by;
  const days = useBindDays();
  const [open, setOpen] = useState(false);
  if (!by && days <= 0) return null;
  return (
    <div className="rf-bind-row" data-testid="ref-bind-row">
      <span className="min-w-0 flex-1">
        <b>{by ? rt('bind.done', { name: by.name }) : rt('bind.title')}</b>
        {!by && <span>{rt('bind.days', { n: days })}</span>}
      </span>
      {!by && <Button tone="ngoc" size="sm" onClick={() => setOpen(true)} data-testid="set-referral">{rt('bind.open')}</Button>}
      {open && createPortal(<div className="rf-portal"><ReferralBindDialog onClose={() => setOpen(false)} /></div>, document.body)}
    </div>
  );
}

const PROMPT_DELAY_MS = 1200;

/** Lời nhắc ở màn Nhà khi có mã từ link. Đang có hộp khác thì chờ. */
export function ReferralPrompt() {
  const days = useBindDays();
  const busy = useGame(s => s.screen !== 'home' || !s.state.story.tutorialDone || s.loginOpen || !!s.reward || !!s.notice);
  const [step, setStep] = useState<'wait' | 'ask' | 'form' | 'off'>('wait');
  const code = pendingRef();
  useEffect(() => { if (code && referralOnline() && days <= 0) clearPendingRef(); }, [code, days]);
  useEffect(() => {
    if (step !== 'wait' || busy || !code || days <= 0 || refPromptOff()) return;
    const id = window.setInterval(() => { if (!document.querySelector('.modal-veil')) setStep('ask'); }, PROMPT_DELAY_MS);
    return () => window.clearInterval(id);
  }, [step, busy, code, days]);
  if (step === 'form') return <ReferralBindDialog onClose={() => { hideRefPrompt(); setStep('off'); }} />;
  if (step !== 'ask' || busy || !code) return null;
  const later = () => { hideRefPrompt(); setStep('off'); };
  return (
    <Modal onClose={later} testId="ref-prompt">
      <Dialog title={rt('bind.prompt_title')} actions={<>
        <Button className="flex-1" sfx="back" onClick={later} data-testid="ref-prompt-later">{rt('bind.later')}</Button>
        <Button tone="ngoc" className="flex-1" onClick={() => setStep('form')} data-testid="ref-prompt-open">{rt('bind.open')}</Button>
      </>}>
        <p>{rt('bind.prompt', { code })}</p>
      </Dialog>
    </Modal>
  );
}
