// Hồ sơ bạn: mở khi chạm thẻ người chơi. Tải GET /v1/friends/team/:id (đội phòng thủ đã tính chỉ số),
// hiện mã, bang, lực chiến, đội phòng thủ trên lưới 3x3 kèm tên trận pháp đang sáng (server trả formation, offline tính theo ô),
// tướng trợ giúp; nút Giao Hữu (SparBattle, không thưởng), gỡ bạn, chặn,
// báo cáo (ba lý do). Người không phải bạn thì có Kết bạn thay cho Gỡ bạn.
// data-testid: fr-profile, fr-profile-team, fr-spar, fr-remove, fr-block, fr-report, fr-report-<lý do>, fr-profile-add, fr-confirm-yes.
import { useEffect, useState } from 'react';
import { content, flagById, greetingById } from '@nxt/data';
import type { FriendCard } from '@nxt/data';
import { activeFormations, teamPower } from '@nxt/sim';
import { gameNow } from '../../store';
import { blockPlayer, loadFriendTeam, removeFriend, reportPlayer, requestFriend } from '../../../net/friends';
import type { FriendTeam, FriendsResult, ReportReason } from '../../../net/friends';
import { Button, Dialog, Modal, short } from '../kit';
import { FitText } from '../FitText';
import { Portrait } from '../Portrait';
import { avatarOf, ft, seenText } from './common';
import { t } from '../../../i18n';
import { VisitButton } from '../dorm/VisitButton';
import { FlagImg } from '../FlagImg';
import { TeamLook } from '../team/TeamLook';
import '../../screens/profile.css';

const REASONS: ReportReason[] = ['name', 'cheat', 'spam'];

export function FriendProfile({ card, isFriend, onClose, onChanged, onSpar, toast }: {
  card: FriendCard;
  isFriend: boolean;
  onClose: () => void;
  /** Danh sách đổi (gỡ, chặn, mời): màn tải lại. */
  onChanged: () => void;
  onSpar: (t: FriendTeam) => void;
  toast: (s: string) => void;
}) {
  const [team, setTeam] = useState<FriendTeam | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState<null | 'remove' | 'block' | 'report'>(null);
  const [busy, setBusy] = useState(false);
  const [look, setLook] = useState(false);

  useEffect(() => {
    let live = true;
    void loadFriendTeam(card.playerId).then(r => { if (!live) return; if (r.ok) setTeam(r.data); else setErr(r.error); });
    return () => { live = false; };
  }, [card.playerId]);

  const c = team?.card ?? card;
  const greeting = greetingById(c.greeting ?? '');
  const flag = flagById(c.flag ?? '');
  const formationId = team ? team.formation ?? activeFormations(team.team.map(u => u.cell), content.formations)[0]?.id : undefined;
  const formationName = formationId ? content.formations.find(f => f.id === formationId)?.name : undefined;
  const act = async (p: Promise<FriendsResult<unknown>>, ok: string, close = true) => {
    setBusy(true);
    const r = await p;
    setBusy(false);
    setAsk(null);
    if (!r.ok) { toast(r.error); return; }
    toast(ok);
    onChanged();
    if (close) onClose();
  };

  return (
    <Modal onClose={onClose} testId="fr-profile">
      <Dialog
        title={<span className="flex items-center justify-center gap-2"><Portrait heroId={avatarOf(c)} className="w-9 rounded-full border-2" /><FitText className="min-w-0">{c.name}</FitText></span>}
        actions={<Button className="flex-1" sfx="back" onClick={onClose}>{ft('profile.close')}</Button>}>
        {(greeting || flag) && (
          <div className="pf-greet" data-testid="fr-profile-greeting">
            {flag && <FlagImg id={flag.id} size={40} />}
            {greeting && <p>{greeting.text}</p>}
          </div>
        )}
        <div className="fr-prof-meta">
          <span>{ft('profile.code')} <b className="num select-all">{c.code}</b></span>
          <span>{seenText(c.lastSeen, gameNow())}</span>
          <span>{ft('profile.guild')}: <b>{c.guild || ft('profile.no_guild')}</b></span>
          <span>{ft('list.power')} <b className="num">{short(c.power)}</b>{c.stage > 0 && <>, {ft('list.stage', { n: c.stage })}</>}</span>
        </div>

        <div className="fr-sec flex items-baseline justify-between gap-2">
          <span>{ft('profile.team')}</span>
          {formationName && <span className="min-w-0 truncate text-[12px] font-bold text-muted" data-testid="fr-profile-formation">{ft('profile.formation', { name: formationName })}</span>}
        </div>
        {team && team.team.length > 0 && (
          <Button size="sm" tone="ngoc" block className="mb-1.5" onClick={() => setLook(true)} data-testid="fr-team-look">{t('team_code.look.on_stage')}</Button>
        )}
        {team ? <TeamGrid team={team.team} /> : (
          <div className="paper-well py-6 text-center text-[12px] font-bold" data-testid="fr-profile-team">{err ?? ft('profile.team_loading')}</div>
        )}

        <div className="fr-sec">{ft('profile.helpers')}</div>
        {c.helpers.length === 0 ? <div className="text-[12px] font-bold text-muted">{ft('profile.no_helpers')}</div> : (
          <div className="flex gap-2">
            {c.helpers.map(h => (
              <div key={h.heroId} className="fr-helper-chip">
                <Portrait heroId={h.heroId} className="w-10 rounded-lg border-2" />
                <span className="min-w-0">
                  <FitText className="text-[12px] font-extrabold leading-tight">{content.heroes[h.heroId]?.name ?? h.heroId}</FitText>
                  <span className="num block text-[10px] font-bold text-muted">Cấp {h.level}, {h.star} sao, {short(h.power)}</span>
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 flex flex-col gap-1.5">
          {isFriend && <VisitButton id={c.playerId} name={c.name} />}
          <Button tone="son" block disabled={!team || team.team.length === 0} onClick={() => team && onSpar(team)} data-testid="fr-spar">{ft('profile.spar')}</Button>
          <p className="text-center text-[11px] font-bold text-muted">{ft('profile.spar_hint')}</p>
          <div className="mt-1 flex gap-1.5">
            {isFriend
              ? <Button size="sm" className="flex-1" onClick={() => setAsk('remove')} data-testid="fr-remove">{ft('profile.remove')}</Button>
              : <Button tone="ngoc" size="sm" className="flex-1" disabled={busy} onClick={() => void act(requestFriend(c.playerId), ft('find.requested'), false)} data-testid="fr-profile-add">{ft('find.add')}</Button>}
            <Button size="sm" className="flex-1" onClick={() => setAsk('block')} data-testid="fr-block">{ft('profile.block')}</Button>
            <Button size="sm" className="flex-1" onClick={() => setAsk('report')} data-testid="fr-report">{ft('profile.report')}</Button>
          </div>
        </div>
      </Dialog>

      {(ask === 'remove' || ask === 'block') && (
        <div className="modal-veil absolute inset-0 z-40 grid place-items-center px-6" onClick={e => { e.stopPropagation(); setAsk(null); }}>
          <div className="w-full max-w-xs animate-pop-in" onClick={e => e.stopPropagation()}>
            <Dialog actions={<>
              <Button className="flex-1" sfx="back" onClick={() => setAsk(null)}>{ft('profile.cancel')}</Button>
              <Button tone="son" className="gb-plain flex-1" disabled={busy} data-testid="fr-confirm-yes"
                onClick={() => void (ask === 'remove'
                  ? act(removeFriend(c.playerId), ft('profile.removed'))
                  : act(blockPlayer(c.playerId), ft('profile.blocked', { name: c.name })))}>
                {ask === 'remove' ? ft('profile.remove') : ft('profile.block')}
              </Button>
            </>}>
              {ask === 'remove' ? ft('profile.remove_ask', { name: c.name }) : ft('profile.block_ask', { name: c.name })}
            </Dialog>
          </div>
        </div>
      )}
      {look && team && <TeamLook title={t('team_code.look.title', { name: c.name })} units={team.team} petId={team.pet?.petId} power={c.power || undefined} onClose={() => setLook(false)} />}
      {ask === 'report' && (
        <div className="modal-veil absolute inset-0 z-40 grid place-items-center px-6" onClick={e => { e.stopPropagation(); setAsk(null); }}>
          <div className="w-full max-w-xs animate-pop-in" onClick={e => e.stopPropagation()}>
            <Dialog title={ft('profile.report_title', { name: c.name })}
              actions={<Button className="flex-1" sfx="back" onClick={() => setAsk(null)}>{ft('profile.cancel')}</Button>}>
              <div className="flex flex-col gap-1.5">
                {REASONS.map(r => (
                  <Button key={r} block disabled={busy} data-testid={`fr-report-${r}`}
                    onClick={() => void act(reportPlayer(c.playerId, r), ft('profile.reported'), false)}>
                    {ft(`profile.reasons.${r}`)}
                  </Button>
                ))}
              </div>
            </Dialog>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Đội trên lưới 3x3 như màn Xếp trận nhìn từ phe ta (hàng trước ở trên), kèm lực chiến đội. */
export function TeamGrid({ team }: { team: FriendTeam['team'] }) {
  const power = teamPower(team, content);
  return (
    <div className="paper-well px-2 py-1.5" data-testid="fr-profile-team">
      <div className="fr-grid">
        {Array.from({ length: 9 }, (_, cell) => {
          const u = team.find(x => x.cell === cell);
          return (
            <div key={cell} className={`fr-cell ${u ? 'is-filled' : ''}`}>
              {u && content.heroes[u.heroId] && (
                <Portrait heroId={u.heroId} skin={u.skin} className="w-full rounded-lg border-2">
                  <span className="fr-cell-lv num">{u.level}</span>
                </Portrait>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-1 text-center text-[11px] font-bold">{ft('list.power')} <b className="num">{short(power)}</b></div>
    </div>
  );
}
