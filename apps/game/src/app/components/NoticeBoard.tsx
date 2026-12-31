// Bảng thông báo: cuộn lụa giấy sương hai trục ngọc, tab Cập nhật, Thông báo, Thư.
// Chữ Cập nhật và Thông báo đọc noticesOf (text/notices.vi.jsonịch bản viết); tab Thư lấy thư chưa nhận trong hộp thư
// (mailInbox), có nút sang màn Thư. Tiếng: noticeSfx.open khi hiện, close khi đóng, tab khi lật tab. Màn rộng: danh sách trái, nội dung phải; màn hẹp xếp dọc. Nút Vào game ngọc ở đáy.
import { useEffect, useMemo, useState } from 'react';
import { noticesOf } from '@nxt/data';
import type { NoticeTab } from '@nxt/data';
import { mailInbox } from '@nxt/core';
import { gameNow, useGame } from '../store';
import { noticeSfx } from '../../audio';
import { Button, uiSfx } from './ui';
import './notice.css';

interface Entry { id: string; title: string; date: string; body: string[]; prize?: boolean }

const TABS: NoticeTab[] = ['update', 'notice', 'mail'];

/** "2026-11-03" thành "03/11/2026"; chuỗi lạ giữ nguyên. */
function viDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}
const pad = (n: number) => String(n).padStart(2, '0');
const msDate = (ms: number) => { const d = new Date(ms); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };

export function NoticeBoard({ onClose, onEnter }: { onClose: () => void; onEnter: () => void }) {
  const state = useGame(s => s.state);
  const go = useGame(s => s.go);
  const notices = noticesOf();
  const [tab, setTab] = useState<NoticeTab>(() => notices.items.some(i => i.tab === 'update') ? 'update' : 'notice');
  const [pick, setPick] = useState<string | null>(null);

  const mail = useMemo<Entry[]>(() => mailInbox(state, gameNow()).filter(m => !m.claimed).map(m => ({
    id: m.id, title: m.title, date: msDate(m.at), body: m.body.split('\n').filter(Boolean), prize: m.reward.length > 0
  })), [state.mail]);
  const list: Entry[] = tab === 'mail' ? mail
    : notices.items.filter(i => i.tab === tab).map(i => ({ id: i.id, title: i.title, date: viDate(i.date), body: i.body }));
  const cur = list.find(e => e.id === pick) ?? list[0] ?? null;

  const pickTab = (t: NoticeTab) => { if (t === tab) return; noticeSfx.tab(); setTab(t); setPick(null); };
  const close = () => { noticeSfx.close(); onClose(); };
  useEffect(() => { noticeSfx.open(); }, []);

  return (
    <div className="modal-veil nb-veil" onClick={e => { e.stopPropagation(); close(); }} data-testid="notice-board">
      <div className="nb-scroll animate-pop-in" onClick={e => e.stopPropagation()} role="dialog" aria-label="Bảng thông báo">
        <div className="nb-rod" aria-hidden />
        <div className="nb-sheet">
          <button type="button" className="nb-close" aria-label="Đóng" data-testid="notice-close" data-sfx="none"
            onClick={close} />
          <header className="nb-head">
            <h2 className="title-brush-ink nb-title">Bảng thông báo</h2>
            <span className="nb-ver">Phiên bản {notices.version}</span>
          </header>
          <div className="nb-tabs" role="tablist">
            {TABS.map(t => (
              <button key={t} type="button" role="tab" aria-selected={t === tab} data-sfx="none" data-testid={`notice-tab-${t}`}
                className={`nb-tab ${t === tab ? 'is-on' : ''}`} onClick={() => pickTab(t)}>
                {notices.tabs[t]}
                {t === 'mail' && mail.length > 0 && <span className="nb-count">{mail.length}</span>}
              </button>
            ))}
          </div>

          <div className="nb-body">
            {list.length === 0 ? (
              <div className="nb-empty" data-testid="notice-empty">
                {tab === 'mail' ? 'Hộp thư sạch bong, chưa có thư nào chờ mở.' : 'Chưa có tin mới. Ban quản trị đang uống trà.'}
              </div>
            ) : (
              <>
                <ul className="nb-list no-scrollbar">
                  {list.map(e => (
                    <li key={e.id}>
                      <button type="button" data-sfx="none" data-testid={`notice-item-${e.id}`}
                        className={`nb-item ${cur?.id === e.id ? 'is-on' : ''}`}
                        onClick={() => { if (cur?.id !== e.id) { uiSfx(); setPick(e.id); } }}>
                        <span className="nb-item-title">{e.title}</span>
                        <span className="nb-item-date">{e.date}{e.prize && <b> Có quà</b>}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {cur && (
                  <article className="nb-read" data-testid="notice-read">
                    <h3 className="title-brush-ink nb-read-title">{cur.title}</h3>
                    <div className="nb-read-date">{cur.date}</div>
                    {cur.body.map((p, i) => p.startsWith('- ')
                      ? <p key={i} className="nb-bullet">{p.slice(2)}</p>
                      : <p key={i}>{p}</p>)}
                  </article>
                )}
              </>
            )}
          </div>

          <div className="nb-actions">
            {tab === 'mail' && (
              <Button tone="gold" size="sm" sfx="none" data-testid="notice-open-mail"
                onClick={() => { close(); go('mail'); }}>
                Mở hộp thư
              </Button>
            )}
            <Button tone="ngoc" sfx="none" className="nb-enter fx-shine" style={{ ["--shine-every" as string]: "5s" }} data-testid="notice-enter" onClick={onEnter}>Vào game</Button>
          </div>
        </div>
        <div className="nb-rod" aria-hidden />
      </div>
    </div>
  );
}
