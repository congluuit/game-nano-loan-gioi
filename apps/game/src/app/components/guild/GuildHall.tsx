// Trong bang: đầu bang (huy hiệu, tên, cấp, thanh kinh nghiệm, số người) và 7 tab (tab ở hàng đáy
// ScreenShell của screens/Guild.tsx): Sảnh (thông báo,
// đóng góp ngày, nhật ký, rời bang), Thành viên, Chat, Boss Bang, Cửa hàng, Kỹ năng (GuildSkills), Xin mảnh. thêm
// Xếp hạng (GuildRank) mở bằng nút nhỏ ở hàng tiêu đề (GuildRankEntry, testid guild-tab-rank).
// data-testid: guild-hall, guild-head, guild-exp, guild-tab-<tab>, guild-notice, guild-notice-edit, guild-contrib-<tier>,
// guild-xu, guild-logs, guild-leave, guild-leave-ok.
import { useState } from 'react';
import type { GuildInfo, GuildMeResponse } from '@nxt/core';
import { guildData } from '@nxt/data';
import { useGame } from '../../store';
import { Bar, Button, Dialog, FitText, fmt, Modal, StoneButton } from '../ui';
import { ItemIcon } from '../ItemIcon';
import { leaveGuild, updateGuildSettings } from '../../../net/guild';
import type { GuildResult } from '../../../net/guild';
import { GuildChat } from '../../screens/GuildChat';
import { GuildBoss } from '../../screens/GuildBoss';
import { GuildMembers } from './GuildMembers';
import { GuildRequests } from './GuildRequests';
import { GuildShop } from './GuildShop';
import { GuildSkills } from './GuildSkills';
import { GuildRank } from './GuildRank';
import { GuildPartyEntry } from '../guildparty/Entry';
import { clock, GuildBadge, roleName, runGuildCmd, ui, useGuildDaily } from './common';

export type HallTab = 'hall' | 'members' | 'chat' | 'boss' | 'shop' | 'shards' | 'skills' | 'rank';

/**
 * Tab của sảnh nằm ở hàng đáy ScreenShell (screens/Guild.tsx giữ tab đang chọn). thêm Kỹ năng vào hàng đáy (7 tab,
 * ScreenShell cho dải tab cuộn ngang). Xếp hạng chỉ để xem nên không chen hàng đáy: là nút nhỏ cạnh lối Bang Chiến ở hàng tiêu đề
 * (GuildRankEntry), cùng chỗ với nút thông tin khác của màn (luật 5).
 */
export const HALL_TABS: { value: HallTab; label: string }[] = [
  { value: 'hall', label: 'Sảnh' }, { value: 'members', label: 'Hội viên' }, { value: 'chat', label: 'Chat' },
  { value: 'boss', label: 'Boss' }, { value: 'shop', label: 'Tiệm' }, { value: 'skills', label: 'Kỹ năng' }, { value: 'shards', label: 'Mảnh' }
];

/** Mọi tab mở được (hàng đáy và nút Xếp hạng ở tiêu đề). */
const ALL_TABS: readonly HallTab[] = [...HALL_TABS.map(t => t.value), 'rank'];

/** Nút Xếp hạng ở hàng tiêu đề màn Bang: bấm lần nữa khi đang xem thì về Sảnh. */
export function GuildRankEntry({ tab, onTab }: { tab: HallTab; onTab: (t: HallTab) => void }) {
  const on = tab === 'rank';
  return (
    <StoneButton size="sm" className={`gd-rank-entry ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => onTab(on ? 'hall' : 'rank')} data-testid="guild-tab-rank">
      Xếp hạng
    </StoneButton>
  );
}

export interface HallProps {
  me: GuildMeResponse & { guild: GuildInfo };
  onMe: (r: GuildResult<GuildMeResponse>) => void;
  reload: () => void;
  toast: (t: string) => void;
}

export function GuildHall({ tab, ...p }: HallProps & { tab: HallTab }) {
  const g = p.me.guild;
  const stateRole = useGame(s => s.state.guild.role);
  const myRole = g.members.find(m => m.playerId === myId(p.me))?.role || stateRole || 'member';
  const maxLv = g.expNext <= 0;
  const lvBase = guildData.levels[g.level - 1] ?? 0;
  const pct = maxLv ? 1 : Math.max(0, Math.min(1, (g.exp - lvBase) / Math.max(1, g.expNext - lvBase)));
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="guild-hall">
      <div className="gd-head" data-testid="guild-head">
        <GuildBadge id={g.badge} size={60} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <FitText className="title-brush min-w-0 flex-1 text-[23px] leading-none">{g.name}</FitText>
            <span className="gd-lv num">Cấp {g.level}</span>
          </div>
          <div className="gd-head-meta">
            <span><b className="num">{g.memberCount}</b>/{g.maxMembers} người</span>
            <span>Bạn: <b className="text-gold">{roleName(myRole)}</b></span>
          </div>
          <div className="gd-exp" data-testid="guild-exp">
            <Bar value={pct} kind="gold" className="h-2.5" />
            <span className="num">{maxLv ? 'Cấp tối đa' : `${fmt(g.exp)} / ${fmt(g.expNext)}`}</span>
          </div>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        {tab === 'hall' && <HallInfo {...p} role={myRole} />}
        {tab === 'members' && <GuildMembers {...p} role={myRole} />}
        {tab === 'chat' && <GuildChat guild={g} me={myId(p.me)} />}
        {tab === 'boss' && <GuildBoss guild={g} reload={p.reload} toast={p.toast} />}
        {tab === 'shop' && <GuildShop toast={p.toast} />}
        {tab === 'shards' && <GuildRequests {...p} />}
        {tab === 'skills' && <GuildSkills guildLevel={g.level} toast={p.toast} />}
        {tab === 'rank' && <GuildRank myGuildId={g.id} />}
      </div>
    </div>
  );
}

/** Tab mở đầu: bản dev cho `?guildtab=chat` để chụp màn. */
export function initialHallTab(): HallTab {
  try {
    const t = new URLSearchParams(location.search).get('guildtab');
    return ALL_TABS.includes(t as HallTab) ? (t as HallTab) : 'hall';
  } catch { return 'hall'; }
}

/** Id của tôi trong danh sách thành viên: dữ liệu giả dùng mock-me, thật thì playerId của phiên đăng nhập (net/sync lưu nxt-session). */
export function myId(me: GuildMeResponse): string {
  if (me.guild?.members.some(m => m.playerId === 'mock-me')) return 'mock-me';
  return sessionPlayerId() ?? '';
}

export function sessionPlayerId(): string | null {
  try {
    const raw = localStorage.getItem('nxt-session');
    const s = raw ? (JSON.parse(raw) as { playerId?: unknown }) : null;
    return typeof s?.playerId === 'string' ? s.playerId : null;
  } catch { return null; }
}

function HallInfo({ me, onMe, reload, toast, role }: HallProps & { role: string }) {
  const g = me.guild;
  const daily = useGuildDaily();
  const items = useGame(s => s.state.items);
  const [busy, setBusy] = useState('');
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const canEdit = role === 'leader' || role === 'officer';
  const contribute = async (tier: string) => {
    setBusy(tier);
    const r = await runGuildCmd({ kind: 'guild_contribute', tier });
    setBusy('');
    if (!r.ok) { toast(r.error); return; }
    toast(ui('contrib_done', 'Đóng góp xong. Bang ghi công, Công Đức về túi.'));
    reload();
  };
  return (
    <div className="no-scrollbar flex-1 overflow-y-auto px-3 pb-6">
      <GuildPartyEntry />
      <section className="gd-box">
        <div className="gd-sec-title">
          <span className="font-brush text-[17px]">{ui('label_notice', 'Thông báo')}</span>
          {canEdit && <button className="gd-link" onClick={() => setEditing(true)} data-testid="guild-notice-edit">Sửa</button>}
        </div>
        <p className="gd-paper" data-testid="guild-notice">{g.notice || ui('notice_empty', 'Bang chủ chưa dán thông báo. Chắc đang bận treo máy.')}</p>
      </section>

      <section className="gd-box">
        <div className="gd-sec-title">
          <span className="font-brush text-[17px]">{ui('contrib_title', 'Đóng góp hôm nay')}</span>
          <span className="gd-xu" data-testid="guild-xu"><ItemIcon item="xu_bang" size={18} /><b className="num">{fmt(items['xu_bang'] ?? 0)}</b> Công Đức</span>
        </div>
        <div className="gd-contrib">
          {guildData.contribute.map(t => {
            const used = daily.contributed.includes(t.id);
            const cost = t.cost[0];
            const poor = !!cost && (items[cost.item] ?? 0) < cost.qty;
            return (
              <div key={t.id} className={`gd-tier ${used ? 'is-used' : ''}`} data-testid={`guild-contrib-${t.id}`}>
                <div className="gd-tier-cost">
                  {cost && <><ItemIcon item={cost.item} size={22} /><b className={`num ${poor && !used ? 'text-lose' : ''}`}>{fmt(cost.qty)}</b></>}
                </div>
                <div className="gd-tier-gain">
                  {t.reward.map(r => <span key={r.item}><ItemIcon item={r.item} size={16} />+<b className="num">{fmt(r.qty)}</b></span>)}
                  <span className="text-muted">Bang +<b className="num">{t.exp}</b></span>
                </div>
                <Button size="sm" tone={t.id === 'lon' ? 'gold' : 'ngoc'} disabled={used || poor || busy !== ''} onClick={() => void contribute(t.id)}>
                  {used ? 'Đã góp' : busy === t.id ? 'Đang góp' : 'Góp'}
                </Button>
              </div>
            );
          })}
        </div>
        <p className="gd-hint">{ui('contrib_hint', 'Mỗi mức góp một lần mỗi ngày. Công Đức đổi đồ ở Tiệm bang.')}</p>
      </section>

      <section className="gd-box">
        <div className="gd-sec-title"><span className="font-brush text-[17px]">{ui('tab_log', 'Nhật ký bang')}</span></div>
        <ul className="gd-logs" data-testid="guild-logs">
          {g.logs.length === 0 && <li className="text-muted">{ui('empty_log', 'Nhật ký còn trắng tinh.')}</li>}
          {g.logs.slice(0, 20).map((l, i) => <li key={i}><span className="num text-muted">{clock(l.at)}</span> {l.text}</li>)}
        </ul>
      </section>

      <div className="mt-3 flex justify-center">
        <Button tone="dark" onClick={() => setLeaving(true)} data-testid="guild-leave">{ui('btn_leave', 'Rời bang')}</Button>
      </div>

      {editing && <NoticeEdit g={g} onClose={() => setEditing(false)} onDone={r => { if (r.ok) setEditing(false); else toast(r.error); onMe(r); }} />}
      {leaving && (
        <Modal onClose={() => setLeaving(false)}>
          <Dialog title={ui('confirm_leave_title', 'Rời bang thật à')} actions={<>
            <Button className="flex-1" onClick={() => setLeaving(false)}>Ở lại</Button>
            <Button className="gb-plain flex-1" tone="son" data-testid="guild-leave-ok" onClick={async () => { setLeaving(false); onMe(await leaveGuild()); }}>Rời</Button>
          </>}>
            {role === 'leader' ? 'Bạn là bang chủ, rời đi thì chức chuyển cho người đóng góp nhiều nhất. ' : ''}
            Rời bang xong phải chờ <b className="num">{guildData.rejoinHours}</b> giờ mới vào bang khác. Công Đức vẫn giữ.
          </Dialog>
        </Modal>
      )}
    </div>
  );
}

function NoticeEdit({ g, onClose, onDone }: { g: GuildInfo; onClose: () => void; onDone: (r: GuildResult<GuildMeResponse>) => void }) {
  const [text, setText] = useState(g.notice);
  const [busy, setBusy] = useState(false);
  return (
    <Modal onClose={onClose}>
      <Dialog title="Sửa thông báo" actions={<>
        <Button className="flex-1" onClick={onClose}>Thôi</Button>
        <Button className="flex-1" tone="ngoc" disabled={busy} onClick={async () => { setBusy(true); onDone(await updateGuildSettings({ notice: text.trim() })); setBusy(false); }}>Dán</Button>
      </>}>
        <label className="gd-field">
          <span>Thông báo <i className="num">{[...text].length}/{guildData.notice.max}</i></span>
          <textarea rows={4} value={text} onChange={e => setText(e.target.value)} maxLength={guildData.notice.max} />
        </label>
        <p className="gd-hint">Viết gì cũng được, miễn đừng chửi boss quá lời.</p>
      </Dialog>
    </Modal>
  );
}
