// Tab Thành viên của màn Bang: đơn xin vào (bang chủ, phó bang duyệt), nút sửa thông tin bang,
// danh sách thành viên xếp theo chức rồi đóng góp tuần (chức, lực chiến, ải, đóng góp hôm nay và tuần, lần online). Chạm một người
// mở bảng thao tác theo quyền: bang chủ phong hoặc hạ phó bang, nhường chức, đuổi; phó bang đuổi thành viên thường.
// data-testid: guild-members, guild-applicants, guild-apply-<id>-ok, guild-apply-<id>-no, guild-settings-open, guild-member-<id>,
// guild-member-sheet, guild-act-officer, guild-act-member, guild-act-leader, guild-act-kick, guild-settings, guild-settings-save.
// Bang bị thêm hậu tố khi gộp máy chủ (guild.renameFree) thì bang chủ thấy ô đổi tên miễn phí (guild-rename, guild-rename-save).
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { GuildInfo, GuildJoinMode, GuildMember, GuildRole } from '@nxt/core';
import { content, guildData } from '@nxt/data';
import { Button, Dialog, FitText, fmt, Modal, Portrait, Segmented, short } from '../ui';
import { approveApplicant, kickMember, renameGuild, setMemberRole, updateGuildSettings } from '../../../net/guild';
import type { HallProps } from './GuildHall';
import { myId } from './GuildHall';
import { gameNow } from '../../store';
import { VisitButton } from '../dorm/VisitButton';
import { CallBackButton } from '../friends/CallBack';
import { ago, badgeName, GuildBadge, roleName, ui } from './common';

const ROLE_ORDER: Record<GuildRole, number> = { leader: 0, officer: 1, member: 2 };
const MIN_STAGES = [0, 10, 30, 60, 100, 150];

export function GuildMembers({ me, onMe, toast, role }: HallProps & { role: string }) {
  const g = me.guild;
  const mine = myId(me);
  const [pick, setPick] = useState<GuildMember | null>(null);
  const [settings, setSettings] = useState(false);
  const [busy, setBusy] = useState('');
  const canManage = role === 'leader' || role === 'officer';
  const list = useMemo(() => [...g.members].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || b.contribWeek - a.contribWeek), [g.members]);
  const online = g.members.filter(m => Date.now() - m.lastSeen < 10 * 60000).length;
  const act = async (key: string, fn: () => ReturnType<typeof kickMember>) => {
    setBusy(key);
    const r = await fn();
    setBusy('');
    if (!r.ok) toast(r.error);
    onMe(r);
  };
  return (
    <div className="no-scrollbar flex-1 overflow-y-auto px-3 pb-6" data-testid="guild-members">
      {g.renameFree && role === 'leader' && <RenameFree name={g.name} onDone={r => { if (!r.ok) toast(r.error); onMe(r); }} />}
      {canManage && g.applicants && g.applicants.length > 0 && (
        <section className="gd-box" data-testid="guild-applicants">
          <div className="gd-sec-title"><span className="font-brush text-[17px]">Đơn xin vào</span><span className="num text-[12px] text-muted">{g.applicants.length} đơn</span></div>
          <ul className="gd-rows">
            {g.applicants.map(a => (
              <li key={a.playerId} className="gd-row">
                <span className="gd-ava-fb">{a.name.slice(0, 1)}</span>
                <span className="min-w-0 flex-1">
                  <FitText className="text-[13px] font-extrabold">{a.name}</FitText>
                  <span className="gd-row-sub"><span>Lực <b className="num">{short(a.power)}</b></span><span>Ải <b className="num">{a.stage}</b></span><span>{ago(a.at).replace('Vừa online', 'Vừa gửi')}</span></span>
                </span>
                <Button size="sm" tone="ngoc" disabled={busy !== ''} data-testid={`guild-apply-${a.playerId}-ok`}
                  onClick={() => void act(`a${a.playerId}`, () => approveApplicant(a.playerId, true))}>Nhận</Button>
                <Button size="sm" disabled={busy !== ''} data-testid={`guild-apply-${a.playerId}-no`}
                  onClick={() => void act(`a${a.playerId}`, () => approveApplicant(a.playerId, false))}>Thôi</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="gd-sec-title mt-2">
        <span className="font-brush text-[17px]">Hội viên <span className="num text-[13px] text-muted">{g.memberCount}/{g.maxMembers}</span></span>
        <span className="flex items-center gap-2">
          <span className="text-[12px] text-muted"><b className="num text-ngoc">{online}</b> đang online</span>
          {canManage && <button className="gd-link" onClick={() => setSettings(true)} data-testid="guild-settings-open">Sửa bang</button>}
        </span>
      </div>
      <ul className="gd-rows">
        {list.map((m, i) => (
          <li key={m.playerId}>
            <button className={`gd-row gd-member ${m.playerId === mine ? 'is-me' : ''}`} style={{ ['--i' as string]: Math.min(i, 12) }}
              onClick={() => setPick(m)} data-testid={`guild-member-${m.playerId}`}>
              {m.avatar && content.heroes[m.avatar] ? <Portrait heroId={m.avatar} className="w-10 rounded-lg border-2" /> : <span className="gd-ava-fb">{m.name.slice(0, 1)}</span>}
              <span className="min-w-0 flex-1 text-left">
                <span className="flex items-center gap-1.5">
                  <FitText className="min-w-0 flex-1 text-[13px] font-extrabold">{m.name}</FitText>
                  {m.role !== 'member' && <span className="gd-role" data-role={m.role}>{roleName(m.role)}</span>}
                </span>
                <span className="gd-row-sub">
                  <span>Lực <b className="num">{short(m.power)}</b></span>
                  <span>Ải <b className="num">{m.stage}</b></span>
                  <span className={Date.now() - m.lastSeen < 10 * 60000 ? 'text-ngoc' : ''}>{ago(m.lastSeen)}</span>
                </span>
              </span>
              <span className="gd-contrib-col">
                <b className={`num ${m.contribToday > 0 ? 'text-gold' : 'text-muted'}`}>{fmt(m.contribToday)}</b>
                <span className="num">tuần {fmt(m.contribWeek)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {pick && (
        <Modal onClose={() => setPick(null)} testId="guild-member-sheet">
          <Dialog title={pick.name}>
            <div className="gd-card-meta">
              <span className="gd-role" data-role={pick.role}>{roleName(pick.role)}</span>
              <span>Lực <b className="num">{fmt(pick.power)}</b></span>
              <span>Ải <b className="num">{pick.stage}</b></span>
            </div>
            <div className="gd-card-meta mt-1">
              <span>Đóng góp tổng <b className="num">{fmt(pick.contribTotal)}</b></span>
              <span>Vào bang từ <b className="num">{new Date(pick.joinedAt).toLocaleDateString('vi-VN')}</b></span>
            </div>
            {pick.playerId !== mine && gameNow() > pick.lastSeen && <div className="mt-3"><CallBackButton id={pick.playerId} name={pick.name} lastSeen={pick.lastSeen} toast={toast} block /></div>}
            {pick.playerId !== mine && <div className="mt-2"><VisitButton id={pick.playerId} name={pick.name} /></div>}
            <MemberActions g={g} m={pick} role={role} mine={mine} busy={busy !== ''}
              run={(key, fn) => { setPick(null); void act(key, fn); }} />
            <div className="mt-2 flex"><Button className="flex-1" onClick={() => setPick(null)}>Đóng</Button></div>
          </Dialog>
        </Modal>
      )}
      {settings && <SettingsEdit g={g} onClose={() => setSettings(false)} onDone={r => { if (r.ok) setSettings(false); else toast(r.error); onMe(r); }} />}
    </div>
  );
}

function MemberActions({ g, m, role, mine, busy, run }: {
  g: GuildInfo; m: GuildMember; role: string; mine: string; busy: boolean;
  run: (key: string, fn: () => ReturnType<typeof kickMember>) => void;
}) {
  if (m.playerId === mine) return <p className="gd-hint mt-2">Đây là bạn. Tự đuổi mình thì vào Sảnh bấm Rời bang.</p>;
  const officers = g.members.filter(x => x.role === 'officer').length;
  const out: ReactNode[] = [];
  if (role === 'leader') {
    if (m.role === 'member') {
      out.push(<Button key="o" tone="ngoc" disabled={busy || officers >= guildData.officers} data-testid="guild-act-officer"
        onClick={() => run('r', () => setMemberRole(m.playerId, 'officer'))}>{officers >= guildData.officers ? `Đủ ${guildData.officers} phó bang` : 'Phong phó bang'}</Button>);
    } else {
      out.push(<Button key="m" disabled={busy} data-testid="guild-act-member" onClick={() => run('r', () => setMemberRole(m.playerId, 'member'))}>Hạ làm thành viên</Button>);
    }
    out.push(<Button key="l" tone="gold" disabled={busy} data-testid="guild-act-leader" onClick={() => run('r', () => setMemberRole(m.playerId, 'leader'))}>Nhường bang chủ</Button>);
  }
  if ((role === 'leader' && m.role !== 'leader') || (role === 'officer' && m.role === 'member')) {
    out.push(<Button key="k" tone="son" className="gb-plain" disabled={busy} data-testid="guild-act-kick" onClick={() => run('k', () => kickMember(m.playerId))}>Mời ra khỏi bang</Button>);
  }
  if (out.length === 0) return <p className="gd-hint mt-2">{ui('member_noact', 'Chỉ bang chủ và phó bang mới đổi chức hay mời người ra.')}</p>;
  return <div className="mt-3 grid gap-2">{out}</div>;
}

function SettingsEdit({ g, onClose, onDone }: { g: GuildInfo; onClose: () => void; onDone: (r: Awaited<ReturnType<typeof updateGuildSettings>>) => void }) {
  const [badge, setBadge] = useState(g.badge);
  const [intro, setIntro] = useState(g.intro);
  const [joinMode, setJoinMode] = useState<GuildJoinMode>(g.joinMode);
  const [minStage, setMinStage] = useState(MIN_STAGES.includes(g.minStage) ? g.minStage : 0);
  const [busy, setBusy] = useState(false);
  return (
    <Modal onClose={onClose} testId="guild-settings">
      <Dialog title="Sửa thông tin bang">
        <div className="gd-field">
          <span>Huy hiệu <i>{badgeName(badge)}</i></span>
          <div className="gd-badge-grid">
            {guildData.badges.map(b => (
              <button key={b} type="button" className={b === badge ? 'is-on' : ''} onClick={() => setBadge(b)}><GuildBadge id={b} size={44} /></button>
            ))}
          </div>
        </div>
        <label className="gd-field">
          <span>Giới thiệu <i className="num">{[...intro].length}/{guildData.intro.max}</i></span>
          <textarea rows={2} value={intro} onChange={e => setIntro(e.target.value)} maxLength={guildData.intro.max} />
        </label>
        <div className="gd-field">
          <span>Cách vào</span>
          <Segmented value={joinMode} onChange={setJoinMode} options={[{ value: 'open', label: 'Vào ngay' }, { value: 'approval', label: 'Duyệt đơn' }]} />
        </div>
        <div className="gd-field">
          <span>Ải tối thiểu</span>
          <Segmented value={minStage} onChange={setMinStage} options={MIN_STAGES.map(v => ({ value: v, label: v ? String(v) : 'Tự do' }))} />
        </div>
        <div className="mt-3 flex gap-2">
          <Button className="flex-1" onClick={onClose}>Thôi</Button>
          <Button className="flex-1" tone="ngoc" disabled={busy} data-testid="guild-settings-save"
            onClick={async () => { setBusy(true); onDone(await updateGuildSettings({ badge, intro: intro.trim(), joinMode, minStage })); setBusy(false); }}>Lưu</Button>
        </div>
      </Dialog>
    </Modal>
  );
}

/** Đổi tên bang miễn phí một lần sau gộp máy chủ (luật tên như lúc lập bang, server kiểm trùng trong máy chủ). */
function RenameFree({ name, onDone }: { name: string; onDone: (r: Awaited<ReturnType<typeof renameGuild>>) => void }) {
  const [text, setText] = useState(name.replace(/\.[A-Z0-9_]+$/, ''));
  const [busy, setBusy] = useState(false);
  const len = [...text.trim()].length;
  const okLen = len >= guildData.name.min && len <= guildData.name.max;
  return (
    <section className="gd-box" data-testid="guild-rename">
      <div className="gd-sec-title"><span className="font-brush text-[17px]">Đổi tên bang</span></div>
      <p className="gd-hint">{ui('rename_free', 'Máy chủ đã gộp, tên bang trùng nên được thêm hậu tố. Bang chủ được đổi tên miễn phí một lần.')}</p>
      <label className="gd-field mt-2">
        <span>Tên mới <i className="num">{len}/{guildData.name.max}</i></span>
        <input value={text} maxLength={guildData.name.max + 4} onChange={e => setText(e.target.value)} />
      </label>
      <Button className="mt-2 w-full" tone="ngoc" disabled={busy || !okLen || text.trim() === name} data-testid="guild-rename-save"
        onClick={async () => { setBusy(true); onDone(await renameGuild(text.trim())); setBusy(false); }}>Đổi tên</Button>
    </section>
  );
}
