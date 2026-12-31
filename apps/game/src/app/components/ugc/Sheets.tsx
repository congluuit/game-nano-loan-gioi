// Bảng chấm đề, báo đề và hỏi lại trước khi xóa của Ra Đề.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { UgcItem } from '@nxt/core';
import { ugcData } from '@nxt/data';
import { t } from '../../../i18n';
import { rateUgc, reportUgc } from '../../../net/ugc';
import { Button, Dialog, Modal } from '../ui';

function Sheet({ title, onClose, actions, children, testId }: { title: string; onClose: () => void; actions: ReactNode; children: ReactNode; testId: string }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return <Modal onClose={onClose} testId={testId}><Dialog title={title} actions={actions}>{children}</Dialog></Modal>;
}

function Scale({ kind, value, onChange }: { kind: 'fun' | 'hard'; value: number; onChange: (n: number) => void }) {
  return (
    <fieldset className="ug-scale">
      <legend>{t(`ugc.rate.${kind}`)}<b>{value ? t(`ugc.rate.${kind}_${value}`) : ''}</b></legend>
      <div>
        {Array.from({ length: ugcData.rateMax }, (_, i) => i + 1).map(n => (
          <button key={n} type="button" aria-pressed={n === value} aria-label={`${n}, ${t(`ugc.rate.${kind}_${n}`)}`} className={n <= value ? 'is-on' : ''}
            onClick={() => onChange(n)} data-testid={`ugc-${kind}-${n}`}>{n}</button>
        ))}
      </div>
    </fieldset>
  );
}

export function RateSheet({ item, onClose, onDone }: { item: UgcItem; onClose: () => void; onDone: (i: UgcItem) => void }) {
  const [fun, setFun] = useState(0);
  const [hard, setHard] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async () => {
    setBusy(true);
    const r = await rateUgc(item.id, fun, hard);
    setBusy(false);
    if (r.ok) onDone(r.data); else setError(r.error);
  };
  return (
    <Sheet title={t('ugc.rate.title')} onClose={onClose} testId="ugc-rate" actions={(
      <>
        <Button block onClick={onClose} sfx="back">{t('ugc.mine.keep')}</Button>
        <Button block tone="ngoc" disabled={!fun || !hard || busy} onClick={() => void send()} data-testid="ugc-rate-send">{t('ugc.rate.send')}</Button>
      </>
    )}>
      <Scale kind="fun" value={fun} onChange={setFun} />
      <Scale kind="hard" value={hard} onChange={setHard} />
      <p className="ug-sheet-note" role="status">{error || t('ugc.rate.note')}</p>
    </Sheet>
  );
}

export function ReportSheet({ item, onClose, onDone }: { item: UgcItem; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async () => {
    setBusy(true);
    const r = await reportUgc(item.id, reason);
    setBusy(false);
    if (r.ok) onDone(); else setError(r.error);
  };
  return (
    <Sheet title={t('ugc.report.title')} onClose={onClose} testId="ugc-report" actions={(
      <>
        <Button block onClick={onClose} sfx="back">{t('ugc.mine.keep')}</Button>
        <Button block tone="son" className="gb-plain" disabled={!reason || busy} onClick={() => void send()} data-testid="ugc-report-send">{t('ugc.report.send')}</Button>
      </>
    )}>
      <div className="ug-reasons">
        {ugcData.reports.map(r => (
          <label key={r}><input type="radio" name="ugc-reason" checked={reason === r} onChange={() => setReason(r)} data-testid={`ugc-reason-${r}`} />{t(`ugc.report.${r}`)}</label>
        ))}
      </div>
      <p className="ug-sheet-note" role="status">{error || t('ugc.report.note', { n: ugcData.reportHide })}</p>
    </Sheet>
  );
}

export function AskSheet({ title, text, yes, onYes, onClose }: { title: string; text: string; yes: string; onYes: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose} testId="ugc-ask" actions={(
      <>
        <Button block onClick={onClose} sfx="back">{t('ugc.make.keep')}</Button>
        <Button block tone="son" className="gb-plain" onClick={onYes} data-testid="ugc-ask-yes">{yes}</Button>
      </>
    )}>
      <p>{text}</p>
    </Sheet>
  );
}
