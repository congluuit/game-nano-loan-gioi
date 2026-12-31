// Trang Ra Đề: Đề Tuyển của tuần gần nhất và đề đang ẩn. Route ở apps/api routes/admin-ugc.ts.
// ?mock=1 dùng dữ liệu mẫu trong file này.
import { useState } from 'react';
import type { Slot } from '@nxt/core';
import { heroes, ugcData, ugcText, ugcTitleText } from '@nxt/data';
import { adminGet, adminPost, mockMode } from '../api';
import { fmtNum, fmtTime } from '../format';
import { ErrorBox, Notice, Spinner, errNotice, useConfirm, useLoad, type NoticeState } from '../ui';

interface Row {
  id: string;
  title: [string, string];
  ownerId: string;
  owner: string;
  at: number;
  defense: Slot[];
  basket: string[];
  solution: Slot[];
  state: string;
  players: number;
  solves: number;
  raters: number;
  fun: number;
  hard: number;
  reports: number;
  reasons: Record<string, number>;
  pick?: { week: string; rank: number; state: string; paid: boolean };
}
interface View { picks: Row[]; hidden: Row[] }
type Action = 'publish' | 'drop' | 'hide' | 'show';

const ACTIONS: Record<Action, { name: string; line: string; done: string }> = {
  publish: { name: 'Công bố ngay', line: 'Đề hiện ở mục Đề Tuyển, tác giả nhận thư thưởng và danh hiệu. Không rút lại được.', done: 'Đã công bố và gửi thưởng.' },
  drop: { name: 'Loại', line: 'Đề ra khỏi danh sách chờ và không vào Đề Tuyển lần nào nữa. Đề kế tiếp đủ điều kiện được đôn lên.', done: 'Đã loại đề.' },
  hide: { name: 'Ẩn đề', line: 'Người chơi không thấy và không giải được đề này nữa.', done: 'Đã ẩn đề.' },
  show: { name: 'Mở lại', line: 'Đề hiện lại cho mọi người. Các lượt báo cũ không tính nữa.', done: 'Đã mở lại đề.' }
};
const PICK_NAMES: Record<string, string> = { wait: 'Chờ công bố', live: 'Đã công bố', out: 'Đã loại' };

const heroName = (id: string) => heroes[id]?.name ?? id;
const team = (slots: readonly Slot[]) => [...slots].sort((a, b) => a.cell - b.cell).map(s => `${heroName(s.heroId)} (ô ${s.cell + 1})`).join(', ');
const rate = (r: Row) => (r.players ? `${Math.round((r.solves / r.players) * 100)}%` : 'chưa có');

export function Ugc() {
  const [notice, setNotice] = useState<NoticeState>(null);
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const view = useLoad(() => api.view(), []);

  const act = async (r: Row, action: Action) => {
    const a = ACTIONS[action];
    if (!(await confirm({ title: `${a.name}: ${ugcTitleText(r.title)}`, lines: [a.line], okText: a.name }))) return;
    setBusy(true);
    try {
      view.setData(await api.act(r.id, action));
      setNotice({ kind: 'ok', text: a.done });
    } catch (e) {
      setNotice(errNotice(e));
      view.reload();
    } finally {
      setBusy(false);
    }
  };

  const week = view.data?.picks[0]?.pick?.week;
  const w = ugcData.weekly;
  return (
    <div className="stack">
      <Notice value={notice} onClose={() => setNotice(null)} />
      <ErrorBox text={view.error} onRetry={view.reload} />
      {view.loading && !view.data && <Spinner />}
      {view.data && (
        <>
          <section className="card">
            <div className="row spread">
              <h2>Đề Tuyển {week ? `tuần ${week}` : ''}</h2>
              <button type="button" onClick={view.reload}>Tải lại</button>
            </div>
            <p className="muted small">
              Chọn {w.count} đề có điểm hay cao nhất, từ {w.minPlayers} người thử và {w.minRaters} người chấm, tỷ lệ giải{' '}
              {w.minSolveRate * 100}% đến {w.maxSolveRate * 100}%. Đề chờ tự công bố ở lượt chạy hằng ngày sau {w.reviewHours} giờ.
            </p>
            <Table rows={view.data.picks} empty="Chưa có đề nào đủ điều kiện." busy={busy} onAct={act}
              actions={r => [...(r.pick?.state === 'wait' ? ['publish', 'drop'] as const : []), ...(r.state === 'open' ? ['hide'] as const : [])]} />
          </section>
          <section className="card">
            <h2>Đề đang ẩn ({view.data.hidden.length})</h2>
            <p className="muted small">Đề tự ẩn khi đủ {ugcData.reportHide} người khác nhau báo.</p>
            <Table rows={view.data.hidden} empty="Không có đề nào đang ẩn." busy={busy} onAct={act} actions={() => ['show']} />
          </section>
        </>
      )}
    </div>
  );
}

function Table({ rows, empty, busy, actions, onAct }: {
  rows: Row[]; empty: string; busy: boolean; actions: (r: Row) => readonly Action[]; onAct: (r: Row, a: Action) => Promise<void>;
}) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr><th>Đề</th><th>Đội hình</th><th>Người thử</th><th>Tỷ lệ giải</th><th>Hay, khó</th><th>Báo xấu</th><th>Trạng thái</th><th>Việc</th></tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={8} className="muted">{empty}</td></tr>}
          {rows.map(r => (
            <tr key={r.id}>
              <td>
                <b>{r.pick ? `${r.pick.rank}. ` : ''}{ugcTitleText(r.title)}</b>
                <br /><small className="muted">{r.owner || 'Không có tên'}, {fmtTime(r.at)}</small>
                <br /><small className="mono muted">{r.ownerId}</small>
              </td>
              <td className="detail-cell">
                <small>Giữ đề: {team(r.defense)}</small>
                <br /><small>Rổ: {r.basket.map(heroName).join(', ')}</small>
                <br /><small className="muted">Lời giải mẫu: {team(r.solution)}</small>
              </td>
              <td>{fmtNum(r.players)}</td>
              <td>{rate(r)}</td>
              <td className="nowrap">{r.raters ? `${r.fun.toFixed(1)}, ${r.hard.toFixed(1)} (${r.raters} người)` : 'chưa có'}</td>
              <td>
                {r.reports}
                {Object.entries(r.reasons).map(([k, n]) => (
                  <span key={k}><br /><small className="muted">{(ugcText.report as Record<string, string>)[k] ?? k}: {n}</small></span>
                ))}
              </td>
              <td className="nowrap">
                {r.pick && <span className={r.pick.state === 'live' ? 'tag ok' : 'tag'}>{PICK_NAMES[r.pick.state] ?? r.pick.state}</span>}
                {r.pick?.state === 'live' && !r.pick.paid && <> <span className="tag danger">Chưa gửi thưởng</span></>}
                {r.state === 'hidden' && <> <span className="tag danger">Đang ẩn</span></>}
              </td>
              <td>
                <div className="row">
                  {actions(r).map(a => (
                    <button key={a} type="button" className={a === 'publish' || a === 'show' ? 'primary' : ''} disabled={busy} onClick={() => void onAct(r, a)}>
                      {ACTIONS[a].name}
                    </button>
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const api = {
  view: (): Promise<View> => (mockMode() ? mock.view() : adminGet<View>('/v1/admin/ugc')),
  act: (id: string, action: Action): Promise<View> => (mockMode() ? mock.act(id, action) : adminPost<View>(`/v1/admin/ugc/${id}`, { action }))
};

const mock = (() => {
  const ids = Object.keys(heroes).filter(id => !heroes[id]!.monster);
  const mk = (i: number, over: Partial<Row>): Row => {
    const basket = ids.slice(i, i + 8);
    return {
      id: `mau${i}`, title: [ugcData.titles.a[i]!, ugcData.titles.b[i + 3]!], ownerId: `p_mau_${i}`, owner: `Người thử ${i + 1}`, at: Date.now() - i * 5 * 3_600_000,
      defense: ids.slice(i + 8, i + 12).map((heroId, k) => ({ heroId, cell: k * 2 })), basket,
      solution: basket.slice(0, 5).map((heroId, cell) => ({ heroId, cell })), state: 'open',
      players: 40 + i * 7, solves: 6 + i, raters: 9 + i, fun: 4.6 - i / 10, hard: 3.4, reports: 0, reasons: {}, ...over
    };
  };
  const data: View = {
    picks: [0, 1, 2].map(i => mk(i, { pick: { week: '2026-12-28', rank: i + 1, state: i ? 'wait' : 'live', paid: !i } })),
    hidden: [mk(4, { state: 'hidden', reports: 5, reasons: { boring: 3, copy: 2 } })]
  };
  const reply = () => new Promise<View>(r => setTimeout(() => r(structuredClone(data)), 150));
  return {
    view: reply,
    act(id: string, action: Action): Promise<View> {
      const p = data.picks.find(x => x.id === id);
      if (p?.pick && action === 'publish') p.pick = { ...p.pick, state: 'live', paid: true };
      if (p?.pick && action === 'drop') p.pick = { ...p.pick, state: 'out' };
      if (p && action === 'hide') { p.state = 'hidden'; data.hidden.push(p); }
      if (action === 'show') { for (const r of data.hidden) if (r.id === id) r.state = 'open'; data.hidden = data.hidden.filter(r => r.id !== id); }
      return reply();
    }
  };
})();
