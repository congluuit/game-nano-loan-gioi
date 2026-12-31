// Màn Chat (chat.css, components/chat/**, net/chat.ts). Bốn tab:
//   - Thế Giới: kênh world (socket kèm tin Hệ Thống, hiện xen kẽ khác kiểu), ô soạn có đếm ký tự, đồng hồ chờ, đính kèm, sticker.
//   - Tuyển Bang: kênh recruit (nối khi mở tab lần đầu), tin kèm thẻ bang có nút Xin vào (route join); người trong bang có nút
//     Đăng tin tuyển kèm thẻ bang của mình (thành viên bang nào cũng đăng được, server tự kèm thẻ; chưa có bang thì chỉ xem).
//   - Hệ Thống: chỉ đọc, tin tự động (ra UR, lên top 10 Đấu trường, vô địch Giải Đỉnh Cao).
//   - Riêng: danh sách hội thoại có số chưa đọc, mở hội thoại nối vé dm.
// Bấm tên mở thẻ người chơi (kết bạn, nhắn riêng, chặn, báo cáo; hồ sơ). Người bị chặn ẩn tin khỏi màn. Chưa có server
// thì báo cần mạng (bản dev `?mockchat=1` dùng chat giả); chưa qua ải mở tính năng thì báo khóa. Đính kèm chờ gửi từ màn khác
// (components/chat/share.tsx) đặt sẵn vào ô soạn kênh Thế Giới. `?chattab=world|recruit|system|dm` chọn tab mở đầu để chụp màn.
// data-testid: chat, chat-mock, chat-offline, chat-locked, chat-tab-<tab>, chat-status, chat-retry, chat-recruit-post, chat-err.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ChatAttach, ChatMessage } from '@nxt/core';
import { onlineWorldChat, stageDef, unlockById } from '@nxt/data';
import { selState, useGame } from '../store';
import { Toast } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { JadeButton } from '../components/GameButtons';
import { ScreenShell } from '../components/ScreenShell';
import type { ScreenShellProps } from '../components/ScreenShell';
import { loadFriends } from '../../net/friends';
import { applyGuild, canRecruit, chatOnline, chatUnlocked, listDm, mockChat, myChatId, myGuildCard } from '../../net/chat';
import { ct } from '../components/chat/common';
import type { JoinState } from '../components/chat/common';
import { Composer } from '../components/chat/Composer';
import { MessageList } from '../components/chat/MessageList';
import { PlayerSheet } from '../components/chat/PlayerSheet';
import type { ChatPlayer } from '../components/chat/PlayerSheet';
import { DmList, DmView } from '../components/chat/DmPanel';
import { takePendingAttach } from '../components/chat/share';
import { useChatConn } from '../components/chat/useChatConn';
import type { ChatRoom, Line } from '../components/chat/useChatConn';
import './guild.css';
import './chat.css';

type Tab = 'world' | 'recruit' | 'system' | 'dm';
const TABS: Tab[] = ['world', 'recruit', 'system', 'dm'];

export function Chat() {
  const state = useGame(selState);
  const unlocked = chatUnlocked(state);
  const online = chatOnline();
  const stage = unlockById(onlineWorldChat.feature)?.stage ?? 30;

  if (online && unlocked) return <ChatBody />;
  const body: ReactNode = !online
    ? <Gate testId="chat-offline" title={ct('offline.title')} text={ct('offline.body')} />
    : <Gate testId="chat-locked" title={ct('locked.title')} text={ct('locked.body', { stage: stageDef(stage).label })} />;
  return <ChatShell>{body}</ChatShell>;
}

/** Khung màn con của Chat (tiêu đề thư pháp, nút Về tròn và tab kênh ở hàng đáy). */
function ChatShell({ children, ...p }: Omit<ScreenShellProps, 'title' | 'testId' | 'className' | 'scroll'>) {
  return (
    <ScreenShell testId="chat" className="ch-screen" title={ct('title')} scroll={false} {...p}>
      {mockChat() && <div className="ch-mock" data-testid="chat-mock">{ct('mock')}</div>}
      {children}
    </ScreenShell>
  );
}

function Gate({ title, text, testId }: { title: string; text: string; testId: string }) {
  return (
    <div className="flex flex-1 items-start justify-center px-4 pt-10">
      <div className="paper w-full max-w-sm px-4 py-5 text-center" data-testid={testId}>
        <div className="font-brush text-[20px] text-inkbrown">{title}</div>
        <p className="mt-2 text-[13px] font-bold leading-snug">{text}</p>
      </div>
    </div>
  );
}

function initialTab(): Tab {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('chattab') : null;
  return (TABS as string[]).includes(q ?? '') ? (q as Tab) : 'world';
}

function ChatBody() {
  const state = useGame(selState);
  const [pending] = useState(() => takePendingAttach());
  const [tab, setTab] = useState<Tab>(() => (pending ? 'world' : initialTab()));
  const [me, setMe] = useState('');
  const [friends, setFriends] = useState<Set<string>>(new Set());
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [recruitOn, setRecruitOn] = useState(tab === 'recruit');
  const [sheet, setSheet] = useState<{ player: ChatPlayer; msg?: ChatMessage } | null>(null);
  const [dmPeer, setDmPeer] = useState<ChatPlayer | null>(null);
  const [dmUnread, setDmUnread] = useState(0);
  const [attachWorld, setAttachWorld] = useState<ChatAttach | null>(pending);
  const [attachRecruit, setAttachRecruit] = useState<ChatAttach | null>(null);
  const [attachDm, setAttachDm] = useState<ChatAttach | null>(null);
  const [applied, setApplied] = useState<Set<string>>(new Set());
  const [joining, setJoining] = useState(false);
  const [cardBusy, setCardBusy] = useState(false);
  const toastRef = useRef<ToastHandle>(null);
  const toast = useCallback((s: string) => toastRef.current?.show(s, 2600), []);

  useEffect(() => { void myChatId().then(setMe); }, []);
  // Số tin riêng chưa đọc cho chấm ở tab Riêng (DmList cập nhật lại khi mở tab).
  useEffect(() => { void listDm().then(r => { if (r.ok) setDmUnread(r.data.reduce((n, t) => n + t.unread, 0)); }); }, []);
  const reloadFriends = useCallback(() => {
    void loadFriends().then(r => {
      if (!r.ok) return;
      setFriends(new Set(r.data.friends.map(f => f.playerId)));
      setBlocked(new Set(r.data.blocked.map(f => f.playerId)));
    });
  }, []);
  useEffect(() => { reloadFriends(); }, [reloadFriends]);
  useEffect(() => { if (tab === 'recruit') setRecruitOn(true); }, [tab]);

  const world = useChatConn({ kind: 'world' }, me);
  const recruit = useChatConn(recruitOn ? { kind: 'recruit' } : null, me);

  // Tin theo kênh: socket Thế Giới mang cả Hệ Thống; tin tuyển đến từ socket nào cũng gom về tab Tuyển Bang.
  const pick = (rooms: ChatRoom[], keep: (l: Line) => boolean) => {
    const seen = new Set<string>();
    const out: Line[] = [];
    for (const r of rooms) for (const l of r.lines) if (keep(l) && !seen.has(l.id)) { seen.add(l.id); out.push(l); }
    return out.sort((a, b) => a.at - b.at);
  };
  const visible = (l: Line) => !l.playerId || !blocked.has(l.playerId);
  const worldLines = useMemo(() => world.lines.filter(l => (l.channel === 'world' || l.channel === 'system') && visible(l)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [world.lines, blocked]);
  const recruitLines = useMemo(() => pick([recruit, world], l => l.channel === 'recruit' && visible(l)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recruit.lines, world.lines, blocked]);
  const systemLines = useMemo(() => pick([world, recruit], l => l.channel === 'system'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [world.lines, recruit.lines]);

  // Chấm tin mới ở tab đang không xem.
  const counts: Record<Exclude<Tab, 'dm'>, number> = { world: worldLines.length, recruit: recruitLines.length, system: systemLines.length };
  const seenRef = useRef<Record<string, number>>({});
  for (const t of ['world', 'recruit', 'system'] as const) if (seenRef.current[t] === undefined && counts[t] > 0) seenRef.current[t] = counts[t];
  if (tab !== 'dm') seenRef.current[tab] = counts[tab];
  const dot = (t: Tab) => (t === 'dm' ? dmUnread > 0 : seenRef.current[t] !== undefined && counts[t] > (seenRef.current[t] ?? 0));

  const openName = (m: Line) => {
    if (!m.playerId || m.playerId === me) return;
    setSheet({ player: { playerId: m.playerId, name: m.name ?? '', avatar: m.avatar, frame: m.frame, code: m.code }, msg: m });
  };
  const openDm = (p: ChatPlayer) => {
    setSheet(null);
    if (!friends.has(p.playerId)) { toast(ct('player.dm_need_friend')); return; }
    setDmPeer(p);
    setTab('dm');
  };

  const join: JoinState = {
    inGuild: !mockChat() && !!state.guild?.id, stage: state.campaign.cleared, applied, busy: joining,
    onJoin: a => {
      setJoining(true);
      void applyGuild(a.guildId).then(r => {
        setJoining(false);
        if (!r.ok) { toast(r.error); return; }
        setApplied(s => new Set(s).add(a.guildId));
        toast(r.data.applied ? ct('card.join_applied', { name: a.name }) : ct('card.join_ok', { name: a.name }));
      });
    }
  };
  const postRecruit = () => {
    setCardBusy(true);
    void myGuildCard().then(r => {
      setCardBusy(false);
      if (!r.ok) { toast(r.error || ct('recruit.no_guild')); return; }
      setAttachRecruit(r.data);
    });
  };
  const onClip = () => toast(ct('card.clip_play'));

  const room = tab === 'recruit' ? recruit : world;
  const status = tab === 'dm' ? null : (
    <div className="ch-status" data-status={room.status} data-testid="chat-status">
      <span className="ch-dot" data-status={room.status} />
      {room.status === 'online' ? <span>{ct('status.online', { n: room.online, room: room.room || 1 })}</span>
        : room.status === 'connecting' ? <span>{ct('status.connecting')}</span>
        : room.status === 'closed' ? <span>{room.err || ct('status.closed')}</span>
        : <span>{ct('status.offline')} <button type="button" className="ch-link" onClick={room.retry} data-testid="chat-retry">{ct('status.retry')}</button></span>}
    </div>
  );

  // Đang mở một cuộc nhắn riêng thì nút Về ở đáy lùi về danh sách hội thoại, còn lại về tab vừa rời.
  return (
    <ChatShell onBack={tab === 'dm' && dmPeer ? () => setDmPeer(null) : undefined}
      tabs={TABS.map(v => ({ id: v, label: ct(`tabs.${v}`), dot: v !== tab && dot(v), testId: `chat-tab-${v}` }))}
      tab={tab} onTab={id => { const v = id as Tab; setTab(v); if (v !== 'dm') setDmPeer(null); }}>
      <div className="ch-body paper mx-3 mt-1 flex min-h-0 flex-1 flex-col px-2 pb-2 pt-1.5">
        {status}
        {tab === 'world' && (
          <>
            <MessageList key="world" lines={worldLines} me={me} empty={world.status === 'online' ? ct('empty.world') : ''} onName={openName} onClip={onClip} join={join} />
            {world.err && <div className="ch-err" data-testid="chat-err">{world.err}</div>}
            <Composer placeholder={ct('composer.hint_world')} maxLen={onlineWorldChat.maxLen} online={world.status === 'online'}
              nextAt={world.nextAt} muteUntil={world.muteUntil} attach={attachWorld} setAttach={setAttachWorld} onSend={world.send} toast={toast} />
          </>
        )}
        {tab === 'recruit' && (
          <>
            <MessageList key="recruit" lines={recruitLines} me={me} empty={recruit.status === 'online' ? ct('empty.recruit') : ''} onName={openName} onClip={onClip} join={join} />
            {recruit.err && <div className="ch-err" data-testid="chat-err">{recruit.err}</div>}
            {canRecruit(state) ? (
              <Composer placeholder={ct('composer.hint_recruit')} maxLen={onlineWorldChat.maxLen} online={recruit.status === 'online'}
                nextAt={recruit.nextAt} muteUntil={recruit.muteUntil} attach={attachRecruit} setAttach={setAttachRecruit} onSend={recruit.send}
                canAttach={false} toast={toast}
                extra={attachRecruit?.kind === 'guild' ? null : (
                  <JadeButton size="sm" className="ch-recruit-btn" disabled={cardBusy} onClick={postRecruit} data-testid="chat-recruit-post">
                    {cardBusy ? ct('recruit.loading') : ct('recruit.post')}
                  </JadeButton>
                )} />
            ) : <div className="ch-readonly" data-testid="chat-recruit-note">{ct('composer.recruit_member')}</div>}
          </>
        )}
        {tab === 'system' && (
          <>
            <MessageList key="system" lines={systemLines} me={me} empty={world.status === 'online' ? ct('empty.system') : ''} />
            <div className="ch-readonly" data-testid="chat-readonly">{ct('composer.readonly')}</div>
          </>
        )}
        {tab === 'dm' && (dmPeer
          ? <DmView key={dmPeer.playerId} peer={dmPeer} me={me} onBack={() => setDmPeer(null)} onName={openName}
              attach={attachDm} setAttach={setAttachDm} toast={toast} />
          : <DmList onOpen={setDmPeer} onUnread={setDmUnread} blocked={blocked} />)}
      </div>

      {sheet && (
        <PlayerSheet player={sheet.player} msg={sheet.msg} isFriend={friends.has(sheet.player.playerId)} toast={toast}
          onClose={() => setSheet(null)} onDm={openDm} onChanged={reloadFriends}
          onBlocked={id => setBlocked(s => new Set(s).add(id))} />
      )}
      <Toast ref={toastRef} />
    </ChatShell>
  );
}
