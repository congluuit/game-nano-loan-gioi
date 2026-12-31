// Chat thế giới: xem kênh Thế Giới và Tuyển Bang theo phòng (tự tải lại), xóa tin, cấm chat có thời hạn,
// danh sách báo cáo, gửi tin Hệ Thống tay. Route và kiểu ở @nxt/core net-chat.ts (cuối file); hàm gọi ở api.ts chatApi.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AdminChatReport, ChatAttach, ChatMessage } from '@nxt/core';
import { heroes } from '@nxt/data';
import { chatApi, errorText, type AdminChatView } from '../api';
import { heroImg } from '../art';
import { ago, fmtNum, fmtTime } from '../format';
import { ErrorBox, Field, Notice, Spinner, errNotice, useConfirm, useLoad, type Loaded, type NoticeState } from '../ui';

const CHANNELS: Array<[AdminChatView, string]> = [
  ['world', 'Thế Giới'],
  ['recruit', 'Tuyển Bang']
];

const POLL_MS = 5000;

/** Thời hạn cấm chat; 0 là gỡ cấm. */
const MUTE_OPTIONS: Array<[number, string]> = [
  [10, '10 phút'],
  [60, '1 giờ'],
  [1440, '1 ngày'],
  [10080, '7 ngày'],
  [0, 'Gỡ cấm']
];

const REASONS: Record<AdminChatReport['reason'], string> = {
  spam: 'Spam',
  abuse: 'Chửi bới',
  scam: 'Lừa đảo',
  other: 'Khác'
};

const SYSTEM_MAX = 200;

type MuteTarget = { playerId: string; name: string; text: string; reportId?: string };

export function Chat() {
  const [mutes, setMutes] = useState<Record<string, number>>({});
  const [muteFor, setMuteFor] = useState<MuteTarget | null>(null);
  const [handledLocal, setHandledLocal] = useState<Record<string, true>>({});
  const reports = useLoad(() => chatApi.reports(), []);
  const [feedTick, setFeedTick] = useState(0);

  /** Sau khi xóa tin hay cấm người: báo cáo liên quan coi như đã xử lý (máy chủ cũng đánh dấu, tải lại để khớp). */
  const markHandled = useCallback(
    (match: (r: AdminChatReport) => boolean) => {
      const ids = (reports.data ?? []).filter(match).map(r => r.id);
      if (ids.length) setHandledLocal(h => ({ ...h, ...Object.fromEntries(ids.map(id => [id, true as const])) }));
      reports.reload();
    },
    [reports]
  );

  return (
    <div className="split chat-admin">
      <Feed
        refresh={feedTick}
        mutes={mutes}
        onMute={setMuteFor}
        onDeleted={id => markHandled(r => r.message.id === id)}
      />
      <div className="stack">
        <Reports
          loaded={reports}
          handledLocal={handledLocal}
          mutes={mutes}
          onMute={setMuteFor}
          onDeleted={id => {
            markHandled(r => r.message.id === id);
            setFeedTick(t => t + 1);
          }}
        />
        <SystemBox onSent={() => setFeedTick(t => t + 1)} />
      </div>
      {muteFor && (
        <MuteDialog
          target={muteFor}
          current={mutes[muteFor.playerId]}
          onClose={() => setMuteFor(null)}
          onDone={until => {
            const id = muteFor.playerId;
            setMutes(m => {
              const next = { ...m };
              if (until) next[id] = until;
              else delete next[id];
              return next;
            });
            if (until) markHandled(r => r.message.playerId === id);
            setMuteFor(null);
          }}
        />
      )}
    </div>
  );
}

// Kênh và phòng

function Feed({ refresh, mutes, onMute, onDeleted }: { refresh: number; mutes: Record<string, number>; onMute: (t: MuteTarget) => void; onDeleted: (id: string) => void }) {
  const confirm = useConfirm();
  const [channel, setChannel] = useState<AdminChatView>('world');
  const [room, setRoom] = useState(1);
  const [auto, setAuto] = useState(true);
  const [recent, setRecent] = useState<ChatMessage[]>([]);
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [rooms, setRooms] = useState<Array<{ room: number; online: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOld, setLoadingOld] = useState(false);
  const [noMore, setNoMore] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<NoticeState>(null);
  const [updatedAt, setUpdatedAt] = useState(0);
  const busy = useRef(false);
  const viewKey = `${channel}:${room}`;
  const viewRef = useRef(viewKey);
  viewRef.current = viewKey;

  const fetchLatest = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const key = `${channel}:${room}`;
    try {
      const page = await chatApi.page(channel, room);
      if (viewRef.current !== key) return;
      setRecent(page.messages);
      setRooms(page.rooms);
      setError('');
      setUpdatedAt(Date.now());
    } catch (e) {
      if (viewRef.current === key) setError(errorText(e));
    } finally {
      busy.current = false;
      if (viewRef.current === key) setLoading(false);
    }
  }, [channel, room]);

  // Đổi kênh hay phòng: xóa danh sách cũ, tải lại từ đầu.
  useEffect(() => {
    setRecent([]);
    setOlder([]);
    setNoMore(false);
    setLoading(true);
    busy.current = false;
    void fetchLatest();
  }, [fetchLatest]);

  // Trang cha báo có thay đổi (gửi tin Hệ Thống, xóa tin từ báo cáo): tải lại trang mới nhất, giữ kênh và phòng.
  useEffect(() => {
    if (refresh > 0) void fetchLatest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh]);

  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void fetchLatest();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [auto, fetchLatest]);

  // Tin mới nhất ở trên. Tin cũ đã tải thêm chỉ giữ phần cũ hơn trang mới nhất để không trùng.
  const list = useMemo(() => {
    const minRecent = recent.length ? Math.min(...recent.map(m => m.at)) : Infinity;
    const seen = new Set<string>();
    const all = [...recent, ...older.filter(m => m.at < minRecent)].filter(m => (seen.has(m.id) ? false : (seen.add(m.id), true)));
    return all.sort((a, b) => b.at - a.at);
  }, [recent, older]);

  const loadOlder = async () => {
    const oldest = list[list.length - 1];
    if (!oldest) return;
    setLoadingOld(true);
    const key = viewKey;
    try {
      const page = await chatApi.page(channel, room, oldest.at);
      if (viewRef.current !== key) return;
      if (page.messages.length === 0) setNoMore(true);
      setOlder(o => [...o, ...page.messages]);
    } catch (e) {
      setNotice(errNotice(e));
    } finally {
      setLoadingOld(false);
    }
  };

  const remove = async (m: ChatMessage) => {
    const ok = await confirm({
      title: 'Xóa tin này?',
      lines: [
        `${m.kind === 'system' ? 'Hệ Thống' : (m.name ?? m.playerId ?? '')} lúc ${fmtTime(m.at)}`,
        <i key="t">{previewText(m)}</i>,
        'Mọi người đang nối sẽ thấy tin biến mất. Việc này ghi vào nhật ký admin.'
      ],
      okText: 'Xóa tin',
      danger: true
    });
    if (!ok) return;
    try {
      await chatApi.remove(channel, m.id, room);
      setRecent(r => r.filter(x => x.id !== m.id));
      setOlder(r => r.filter(x => x.id !== m.id));
      setNotice({ kind: 'ok', text: 'Đã xóa tin.' });
      onDeleted(m.id);
    } catch (e) {
      setNotice(errNotice(e));
    }
  };

  const online = rooms.find(r => r.room === room)?.online;
  const roomList = rooms.length ? rooms : [{ room, online: 0 }];

  return (
    <section className="card chat-feed-card">
      <div className="row spread">
        <h2>Kênh chat</h2>
        <div className="row">
          <div className="seg" role="tablist" aria-label="Kênh">
            {CHANNELS.map(([id, name]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={channel === id}
                className={channel === id ? 'on' : ''}
                onClick={() => {
                  setChannel(id);
                  setRoom(1);
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <select value={room} onChange={e => setRoom(Number(e.target.value))} aria-label="Phòng">
            {roomList.map(r => (
              <option key={r.room} value={r.room}>
                Phòng {r.room} ({fmtNum(r.online)} online)
              </option>
            ))}
          </select>
          <button type="button" className={auto ? 'on-toggle' : ''} aria-pressed={auto} onClick={() => setAuto(a => !a)}>
            {auto ? 'Dừng tự tải' : 'Tự tải lại'}
          </button>
          <button type="button" onClick={() => void fetchLatest()}>
            Tải lại
          </button>
        </div>
      </div>
      <p className="muted small chat-status">
        {online !== undefined && <>Phòng {room}: {fmtNum(online)} người đang nối. </>}
        {auto ? `Tự tải lại mỗi ${POLL_MS / 1000} giây.` : 'Đã dừng tự tải.'}
        {updatedAt > 0 && <> Cập nhật lúc {new Date(updatedAt).toLocaleTimeString('vi-VN')}.</>}
      </p>
      <Notice value={notice} onClose={() => setNotice(null)} />
      <ErrorBox text={error} onRetry={() => void fetchLatest()} />
      {loading && list.length === 0 && <Spinner />}
      {!loading && list.length === 0 && !error && <p className="muted">Phòng này chưa có tin nào.</p>}
      <ol className="chat-list">
        {list.map(m => (
          <MessageRow key={m.id} m={m} muteUntil={m.playerId ? mutes[m.playerId] : undefined}>
            <button type="button" className="link danger-text" onClick={() => void remove(m)}>
              Xóa
            </button>
            {m.playerId && m.kind !== 'system' && (
              <button type="button" className="link" onClick={() => onMute({ playerId: m.playerId!, name: m.name ?? m.playerId!, text: previewText(m) })}>
                Cấm chat
              </button>
            )}
          </MessageRow>
        ))}
      </ol>
      {list.length > 0 && (
        <div className="row chat-more">
          <button type="button" disabled={loadingOld || noMore} onClick={() => void loadOlder()}>
            {noMore ? 'Hết tin cũ' : loadingOld ? 'Đang tải' : 'Tải tin cũ hơn'}
          </button>
          <small className="muted">{list.length} tin đang hiện</small>
        </div>
      )}
    </section>
  );
}

function MessageRow({ m, muteUntil, children, as = 'li' }: { m: ChatMessage; muteUntil?: number; children?: ReactNode; as?: 'li' | 'div' }) {
  const Tag = as;
  const system = m.kind === 'system';
  return (
    <Tag className={`chat-msg${system ? ' sys' : ''}`}>
      <ChatAvatar hero={system ? '' : (m.avatar ?? '')} />
      <div className="chat-body">
        <div className="chat-head">
          {system ? (
            <b>Hệ Thống</b>
          ) : (
            <>
              <b>{m.name || 'Chưa đặt tên'}</b>
              {m.code && <small className="mono muted">{m.code}</small>}
              {m.playerId && <small className="mono muted">{m.playerId}</small>}
            </>
          )}
          {m.masked && <span className="tag warn">Đã che từ cấm</span>}
          {muteUntil !== undefined && muteUntil > Date.now() && <span className="tag danger">Cấm tới {fmtTime(muteUntil)}</span>}
          <small className="muted chat-time" title={fmtTime(m.at)}>
            {ago(m.at)}
          </small>
        </div>
        <div className="chat-text">
          {m.sticker ? <span className="tag">Nhãn dán: {m.sticker}</span> : m.text}
        </div>
        {m.attach && <AttachLine a={m.attach} />}
      </div>
      {children && <div className="chat-actions">{children}</div>}
    </Tag>
  );
}

function AttachLine({ a }: { a: ChatAttach }) {
  const hero = (id: string) => heroes[id]?.name ?? id;
  let text = '';
  if (a.kind === 'hero') text = `Thẻ tướng: ${hero(a.heroId)} ${a.star} sao, cấp ${a.level}, lực ${fmtNum(a.power)}${a.awakened ? ', đã thức tỉnh' : ''}`;
  else if (a.kind === 'team') text = `Đội hình (lực ${fmtNum(a.power)}): ${a.units.map(u => `${hero(u.heroId)} ${u.star} sao`).join(', ')}`;
  else if (a.kind === 'clip') text = `Clip trận ${a.clipId}${a.caption ? `: ${a.caption}` : ''}`;
  else text = `Thẻ bang: ${a.name} (${a.members} thành viên, từ ải ${a.minStage})`;
  return <div className="chat-attach small">{text}</div>;
}

function ChatAvatar({ hero }: { hero: string }) {
  const [broken, setBroken] = useState(false);
  if (broken || !hero) return <span className="chat-ava empty" aria-hidden="true" />;
  return <img className="chat-ava" src={heroImg(hero)} alt="" loading="lazy" onError={() => setBroken(true)} />;
}

function previewText(m: ChatMessage): string {
  if (m.sticker) return `Nhãn dán ${m.sticker}`;
  return m.text || (m.attach ? `Đính kèm ${m.attach.kind}` : '');
}

/** Tin của báo cáo nằm ở DO nào: Hệ Thống đi chung DO với Thế Giới. */
function deleteChannel(m: ChatMessage): string {
  return m.channel === 'system' ? 'world' : m.channel;
}

// Báo cáo

function Reports({
  loaded,
  handledLocal,
  mutes,
  onMute,
  onDeleted
}: {
  loaded: Loaded<AdminChatReport[]>;
  handledLocal: Record<string, true>;
  mutes: Record<string, number>;
  onMute: (t: MuteTarget) => void;
  onDeleted: (id: string) => void;
}) {
  const confirm = useConfirm();
  const [showAll, setShowAll] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  const all = useMemo(
    () => (loaded.data ?? []).map(r => (handledLocal[r.id] ? { ...r, handled: true } : r)).sort((a, b) => Number(a.handled) - Number(b.handled) || b.at - a.at),
    [loaded.data, handledLocal]
  );
  const open = all.filter(r => !r.handled).length;
  const rows = showAll ? all : all.filter(r => !r.handled);

  const remove = async (r: AdminChatReport) => {
    const ok = await confirm({
      title: 'Xóa tin bị báo cáo?',
      lines: [`${r.message.name ?? r.message.playerId ?? 'Hệ Thống'} lúc ${fmtTime(r.message.at)}`, <i key="t">{previewText(r.message)}</i>],
      okText: 'Xóa tin',
      danger: true
    });
    if (!ok) return;
    try {
      await chatApi.remove(deleteChannel(r.message), r.message.id);
      setNotice({ kind: 'ok', text: 'Đã xóa tin, báo cáo đánh dấu đã xử lý.' });
      onDeleted(r.message.id);
    } catch (e) {
      setNotice(errNotice(e));
    }
  };

  return (
    <section className="card">
      <div className="row spread">
        <h2>
          Báo cáo {open > 0 && <span className="tag danger">{open} chưa xử lý</span>}
        </h2>
        <div className="row">
          <label className="switch">
            <input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Hiện cả đã xử lý
          </label>
          <button type="button" onClick={loaded.reload}>
            Tải lại
          </button>
        </div>
      </div>
      <Notice value={notice} onClose={() => setNotice(null)} />
      <ErrorBox text={loaded.error} onRetry={loaded.reload} />
      {loaded.loading && !loaded.data && <Spinner />}
      {loaded.data && rows.length === 0 && <p className="muted">{showAll ? 'Chưa có báo cáo nào.' : 'Không còn báo cáo chưa xử lý.'}</p>}
      <ol className="chat-list">
        {rows.map(r => (
          <li key={r.id} className={`chat-report${r.handled ? ' done' : ''}`}>
            <div className="row chat-report-head">
              <span className={`tag ${r.reason === 'other' ? '' : 'danger'}`}>{REASONS[r.reason]}</span>
              <small className="muted">
                Người báo <span className="mono">{r.reporterId}</span>, {ago(r.at)}
              </small>
              {r.handled && <span className="tag ok">Đã xử lý</span>}
            </div>
            <MessageRow as="div" m={r.message} muteUntil={r.message.playerId ? mutes[r.message.playerId] : undefined}>
              {!r.handled && (
                <button type="button" className="link danger-text" onClick={() => void remove(r)}>
                  Xóa tin
                </button>
              )}
              {r.message.playerId && (
                <button
                  type="button"
                  className="link"
                  onClick={() => onMute({ playerId: r.message.playerId!, name: r.message.name ?? r.message.playerId!, text: previewText(r.message), reportId: r.id })}
                >
                  Cấm chat
                </button>
              )}
            </MessageRow>
          </li>
        ))}
      </ol>
    </section>
  );
}

// Cấm chat

function MuteDialog({ target, current, onClose, onDone }: { target: MuteTarget; current?: number; onClose: () => void; onDone: (until: number) => void }) {
  const [minutes, setMinutes] = useState(60);
  const [reason, setReason] = useState(target.reportId ? 'Bị báo cáo' : '');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async () => {
    setSending(true);
    try {
      const res = await chatApi.mute({ playerId: target.playerId, minutes, reason: reason.trim() || undefined });
      onDone(res.until);
    } catch (e) {
      setNotice(errNotice(e));
      setSending(false);
    }
  };

  const unmute = minutes === 0;
  return (
    <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mute-title"
        onSubmit={e => {
          e.preventDefault();
          void submit();
        }}
      >
        <h3 id="mute-title">Cấm chat {target.name}</h3>
        <p className="muted small">
          <span className="mono">{target.playerId}</span>
          {current && current > Date.now() ? `, đang bị cấm tới ${fmtTime(current)}` : ''}
        </p>
        {target.text && <p className="chat-quote">{target.text}</p>}
        <Field label="Thời hạn" group>
          <div className="seg chat-mute-seg">
            {MUTE_OPTIONS.map(([m, name]) => (
              <button key={m} type="button" className={minutes === m ? 'on' : ''} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>
                {name}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Lý do" hint="Ghi vào nhật ký admin.">
          <input value={reason} onChange={e => setReason(e.target.value)} maxLength={200} placeholder="Ví dụ: chửi bới ở kênh Thế Giới" />
        </Field>
        <p className="small">
          {unmute ? 'Gỡ cấm: người này chat lại được ngay.' : `Cấm tới khoảng ${fmtTime(Date.now() + minutes * 60_000)}. Báo cáo về người này đánh dấu đã xử lý.`}
        </p>
        <Notice value={notice} onClose={() => setNotice(null)} />
        <div className="row end">
          <button type="button" onClick={onClose}>
            Thôi
          </button>
          <button type="submit" className={unmute ? 'primary' : 'danger'} disabled={sending}>
            {sending ? 'Đang gửi' : unmute ? 'Gỡ cấm' : 'Cấm chat'}
          </button>
        </div>
      </form>
    </div>
  );
}

// Tin Hệ Thống tay

function SystemBox({ onSent }: { onSent: () => void }) {
  const confirm = useConfirm();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  const body = text.trim();

  const send = async () => {
    const ok = await confirm({
      title: 'Gửi tin Hệ Thống?',
      lines: [<i key="t">{body}</i>, 'Mọi phòng Thế Giới nhận tin này ở kênh Hệ Thống. Gửi rồi chỉ gỡ được bằng cách xóa từng tin.'],
      okText: 'Gửi'
    });
    if (!ok) return;
    setSending(true);
    try {
      await chatApi.system(body);
      setText('');
      setNotice({ kind: 'ok', text: 'Đã gửi tin Hệ Thống.' });
      onSent();
    } catch (e) {
      setNotice(errNotice(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="card">
      <h2>Gửi tin Hệ Thống</h2>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (body) void send();
        }}
      >
        <Field label="Nội dung" hint={`${body.length}/${SYSTEM_MAX} ký tự. Hiện ở kênh Hệ Thống của mọi phòng Thế Giới.`}>
          <textarea rows={3} value={text} maxLength={SYSTEM_MAX} onChange={e => setText(e.target.value)} placeholder="Ví dụ: Bảo trì 15 phút lúc 23:00, quà đền gửi qua thư." />
        </Field>
        <Notice value={notice} onClose={() => setNotice(null)} />
        <div className="row end">
          <button type="submit" className="primary" disabled={!body || sending}>
            {sending ? 'Đang gửi' : 'Gửi'}
          </button>
        </div>
      </form>
    </section>
  );
}
