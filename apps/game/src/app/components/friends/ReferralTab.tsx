// Tab Tuyển Dụng của màn Bạn bè: mã mời và nút chép link, ô nhập mã của mình khi còn hạn, mốc theo số người, danh sách
// người đã mời kèm mốc từng người. Dữ liệu: referralView của core; mã lấy qua net/referral.ts.
// data-testid: referral, ref-code, ref-copy, ref-retry, ref-total-<n>, ref-invitee-<id>, ref-claim-<id>.
import { useCallback, useEffect, useState } from 'react';
import { defaultContent, referralView } from '@nxt/core';
import type { ReferralInviteeView } from '@nxt/core';
import { referralData } from '@nxt/data';
import { assetUrl } from '../../../assets/url';
import { loadMyCode, referralLink } from '../../../net/referral';
import { refreshState } from '../../../net/sync';
import { selState, useGame } from '../../store';
import { FitText } from '../FitText';
import { Button } from '../kit';
import { ReferralBindRow, rt } from './ReferralBind';
import { RewardChips } from './RewardChips';

const BADGE = '/ui/icons/icon_the_nhan_vien.webp';

export function ReferralTab({ toast }: { toast: (s: string) => void }) {
  const state = useGame(selState);
  const { dispatch, showReward } = useGame.getState();
  const v = referralView(state, defaultContent());
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const load = useCallback(() => {
    setErr('');
    void loadMyCode().then(r => { if (r.ok) setCode(r.data.code); else setErr(r.net ? rt('offline') : r.error); });
  }, []);
  // Người được mời qua ải thì server ghi thẳng vào state của mình, máy chưa biết.
  useEffect(() => { load(); void refreshState(); }, [load]);

  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(referralLink(code));
      toast(rt('copied'));
    } catch { toast(rt('copy_fail', { code })); }
  };
  const claim = (what: { from: string } | { total: number }) => {
    const r = dispatch({ kind: 'referral_claim', ...what });
    if (r.ok) showReward(r.result.reward); else toast(r.error);
  };

  return (
    <div data-testid="referral">
      <div className="rf-badge">
        <img src={assetUrl(BADGE)} alt="" width={64} height={64} draggable={false} />
        <div className="min-w-0 flex-1">
          <span className="rf-code-label">{rt('code')}</span>
          {code ? <b className="rf-code num select-all" data-testid="ref-code">{code}</b>
            : <span className="rf-code-wait">{err || rt('loading')}</span>}
        </div>
        {code ? <Button tone="ngoc" size="sm" onClick={() => void copy()} data-testid="ref-copy">{rt('copy_link')}</Button>
          : err ? <Button size="sm" onClick={load} data-testid="ref-retry">{rt('retry')}</Button> : null}
      </div>
      <p className="rf-lead">{rt('lead')}</p>
      <ReferralBindRow />

      <div className="rf-head"><span>{rt('totals', { n: referralData.totalStage })}</span><b className="num">{v.passed}</b></div>
      <div className="rf-totals">
        {v.totals.map(x => (
          <button key={x.count} type="button" className={`rf-total is-${x.status}`} disabled={x.status !== 'ready'} onClick={() => claim({ total: x.count })}
            aria-label={`${rt('total_row', { n: x.count })}${x.status === 'ready' ? `, ${rt('claim')}` : ''}`} data-testid={`ref-total-${x.count}`}>
            <span className="rf-total-n">{rt('total_row', { n: x.count })}</span>
            <RewardChips reward={x.reward} size={28} />
            <span className="rf-total-act">{x.status === 'ready' ? rt('claim') : x.status === 'claimed' ? rt('claimed') : `${Math.min(v.passed, x.count)}/${x.count}`}</span>
          </button>
        ))}
      </div>

      <div className="rf-head"><span>{rt('list')}</span><b className="num">{rt('count', { n: v.counted, max: v.max })}</b></div>
      {v.invitees.length === 0 ? <div className="fr-empty">{rt('empty')}</div> : (
        <div className="flex flex-col gap-1.5">{v.invitees.map(i => <Invitee key={i.id} i={i} onClaim={() => claim({ from: i.id })} />)}</div>
      )}
      <p className="rf-note mt-2">{rt('extra', { n: v.max + 1 })}</p>
    </div>
  );
}

function Invitee({ i, onClaim }: { i: ReferralInviteeView; onClaim: () => void }) {
  return (
    <div className={`rf-inv ${i.counted ? '' : 'is-off'}`} data-testid={`ref-invitee-${i.id}`}>
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          <FitText className="text-[14px] font-extrabold leading-tight">{i.name}</FitText>
          <span className="fr-sub">{i.counted ? rt('stage', { n: i.stage }) : rt('not_counted')}</span>
        </span>
        {i.ready > 0 && <Button tone="gold" size="sm" onClick={onClaim} data-testid={`ref-claim-${i.id}`}>{rt('claim')}</Button>}
      </div>
      {i.counted && (
        <div className="rf-steps">
          {i.steps.map(s => (
            <span key={s.id} className={`rf-step is-${s.status}`}>
              <span>{s.stage ? rt('step_stage', { n: s.stage }) : rt('step_topup')}</span>
              <RewardChips reward={s.reward} size={24} />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
