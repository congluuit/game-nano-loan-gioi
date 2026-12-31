// Sự kiện: khối Đang chạy lúc này (LiveNow.tsx: chi tiết từng sự kiện và banner chiêu mộ đang mở), rồi xem và sửa lịch trong KV live:events (cron ghi theo lịch mỗi tuần; admin lưu thì manual, cron không ghi đè trong tuần đó).
// Route: GET /v1/admin/live -> LiveConfig, PUT /v1/admin/live/events LiveEvents -> LiveConfig.
// Mỗi dòng: id sự kiện trong events.json, run (khóa lượt `<id>@<ngày game bắt đầu>`, tiến độ người chơi gắn theo khóa này), startAt, endAt.
import { useEffect, useState } from 'react';
import type { LiveConfig, LiveEvents } from '@nxt/core';
import { eventTextOf, eventsData, isRepeatWeekly, isWeeklyEvent } from '@nxt/data';
import { adminGet, adminPost, adminPut } from '../api';
import { fmtTime, fromLocalInput, gameDay, gameDayStart, toLocalInput } from '../format';
import { ErrorBox, Notice, Spinner, errNotice, useConfirm, useLoad, type NoticeState } from '../ui';
import { LiveNow } from './LiveNow';

const DAY = 86_400_000;
const KIND_NAME: Record<string, string> = { points: 'Điểm tích lũy', milestone: 'Mốc', shop: 'Cửa hàng', login: 'Đăng nhập', double: 'Tăng thưởng' };

interface Row {
  id: string;
  run: string;
  start: string;
  end: string;
  /** Giữ run cũ khi sửa ngày (tiến độ người chơi không mất); bỏ chọn thì run tính lại theo ngày bắt đầu. */
  keepRun: boolean;
}

function eventName(id: string): string {
  try {
    return eventTextOf(id).name;
  } catch {
    return id;
  }
}

/** Thứ Hai (ngày game) của tuần chứa ms. */
function mondayOf(ms: number): string {
  const day = gameDay(ms);
  const back = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return gameDay(gameDayStart(day) - back * DAY + 1);
}

/** Lịch theo dữ liệu (như cron writeLiveEvents): sự kiện tuần của tuần chứa now và các sự kiện cố định đang chạy. */
function scheduled(now: number): LiveEvents {
  const week = mondayOf(now);
  const out: LiveEvents['events'] = [];
  const rot = eventsData.weekly.rotation;
  const k = Math.round((Date.parse(`${week}T00:00:00Z`) - Date.parse(`${eventsData.weekly.epoch}T00:00:00Z`)) / (7 * DAY));
  if (k >= 0 && rot.length) {
    const id = rot[k % rot.length]!;
    const startAt = gameDayStart(week);
    out.push({ id, run: `${id}@${week}`, startAt, endAt: startAt + 7 * DAY });
  }
  for (const e of eventsData.events) {
    if (!e.start || !e.end) continue;
    const s = Date.parse(e.start);
    const en = Date.parse(e.end);
    if (s <= now && now < en) out.push({ id: e.id, run: `${e.id}@${gameDay(s)}`, startAt: s, endAt: en });
  }
  return { week, events: out, at: now };
}

const toRows = (ev: LiveEvents | null): Row[] =>
  (ev?.events ?? []).map(e => ({ id: e.id, run: e.run, start: toLocalInput(e.startAt), end: toLocalInput(e.endAt), keepRun: true }));

function runOf(r: Row): string {
  if (r.keepRun && r.run) return r.run;
  const s = fromLocalInput(r.start);
  return Number.isFinite(s) ? `${r.id}@${gameDay(s)}` : '';
}

/** Lỗi ô until: thứ Hai YYYY-MM-DD, không trước tuần week. */
function untilError(until: string, week: string): string {
  if (!until) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || !Number.isFinite(Date.parse(`${until}T00:00:00Z`))) return 'Giữ tới phải là ngày YYYY-MM-DD';
  if (new Date(`${until}T00:00:00Z`).getUTCDay() !== 1) return 'Giữ tới phải là thứ Hai';
  if (until < week) return 'Giữ tới không được trước tuần đặt tay';
  return '';
}

function rowError(r: Row): string {
  const s = fromLocalInput(r.start);
  const e = fromLocalInput(r.end);
  if (!eventsData.events.some(d => d.id === r.id)) return 'Không có sự kiện này trong dữ liệu';
  if (!Number.isFinite(s) || !Number.isFinite(e)) return 'Thiếu ngày';
  if (e <= s) return 'Kết thúc phải sau bắt đầu';
  return '';
}

export function Events() {
  const live = useLoad(() => adminGet<LiveConfig>('/v1/admin/live'), []);
  const confirm = useConfirm();
  const [rows, setRows] = useState<Row[]>([]);
  const [week, setWeek] = useState('');
  /** Giữ bản đặt tay tới hết tuần có thứ Hai này (rỗng là chỉ tuần week). */
  const [until, setUntil] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const [addId, setAddId] = useState(eventsData.events[0]?.id ?? '');

  useEffect(() => {
    if (!live.data) return;
    setRows(toRows(live.data.events));
    setWeek(live.data.events?.week ?? mondayOf(Date.now()));
    setUntil(live.data.events?.until ?? '');
    setDirty(false);
  }, [live.data]);

  const edit = (i: number, patch: Partial<Row>) => {
    setRows(rs => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    setDirty(true);
  };

  const add = () => {
    const def = eventsData.events.find(d => d.id === addId);
    if (!def) return;
    const s = def.start ? Date.parse(def.start) : gameDayStart(mondayOf(Date.now()));
    const e = def.end ? Date.parse(def.end) : s + 7 * DAY;
    setRows(rs => [...rs, { id: def.id, run: '', start: toLocalInput(s), end: toLocalInput(e), keepRun: false }]);
    setDirty(true);
  };

  const fillSchedule = () => {
    const sc = scheduled(Date.now());
    setRows(toRows(sc));
    setWeek(sc.week);
    setDirty(true);
  };

  const errs = rows.map(rowError);
  const untilErr = untilError(until, week);
  const hasErr = errs.some(Boolean) || !/^\d{4}-\d{2}-\d{2}$/.test(week) || !!untilErr;

  const save = async () => {
    const value: LiveEvents = {
      week,
      events: rows.map(r => ({ id: r.id, run: runOf(r), startAt: fromLocalInput(r.start), endAt: fromLocalInput(r.end) })),
      at: Date.now(),
      manual: true,
      ...(until ? { until } : {})
    };
    const ok = await confirm({
      title: 'Ghi lịch sự kiện vào live:events',
      lines: [
        until && until !== week
          ? `Tuần ${week}, đặt tay, giữ tới hết tuần ${until} (cron không ghi đè tới lúc đó)`
          : `Tuần ${week}, đặt tay (cron không ghi đè trong tuần này)`,
        ...value.events.map(e => `${eventName(e.id)}: ${fmtTime(e.startAt)} tới ${fmtTime(e.endAt)} (${e.run})`),
        value.events.length === 0 ? 'Không có sự kiện nào chạy.' : ''
      ].filter(Boolean),
      okText: 'Ghi'
    });
    if (!ok) return;
    setBusy(true);
    setNote(null);
    try {
      const v = await adminPut<LiveConfig>('/v1/admin/live/events', value);
      live.setData(v);
      setNote({ kind: 'ok', text: 'Đã ghi lịch sự kiện.' });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    const ok = await confirm({
      title: 'Bỏ lịch đặt tay',
      lines: ['Máy chủ ghi lại live:events theo lịch trong dữ liệu (như cron), bỏ mọi chỉnh tay của tuần này.'],
      okText: 'Bỏ đặt tay',
      danger: true
    });
    if (!ok) return;
    setBusy(true);
    setNote(null);
    try {
      const v = await adminPost<LiveConfig>('/v1/admin/live/events/reset');
      live.setData(v);
      setNote({ kind: 'ok', text: 'Đã về lịch theo dữ liệu.' });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  if (live.loading && !live.data) return <Spinner />;
  if (live.error) return <ErrorBox text={live.error} onRetry={live.reload} />;
  const cur = live.data!.events;

  return (
    <div className="stack">
      <LiveNow live={live.data!} />
      <section className="card">
        <div className="row spread">
          <div>
            <h2>Sửa lịch sự kiện (live:events)</h2>
            <small className="muted">
              {cur
                ? `Khóa live:events tuần ${cur.week}, ghi ${fmtTime(cur.at)}, ${cur.manual ? (cur.until && cur.until !== cur.week ? `đặt tay (cron giữ nguyên tới hết tuần ${cur.until})` : 'đặt tay (cron giữ nguyên trong tuần này)') : 'cron ghi theo lịch'}`
                : 'KV chưa có live:events, game chạy theo lịch trong dữ liệu.'}
              {' '}Bảng này chỉ có sự kiện xoay của tuần và sự kiện theo ngày; lớp cố định hằng tuần bật tắt ở Lịch tuần.
            </small>
          </div>
          <div className="row">
            <button type="button" onClick={fillSchedule} title="Chỉ điền vào bảng, chưa ghi">
              Điền theo lịch dữ liệu
            </button>
            {cur?.manual && (
              <button type="button" className="danger" disabled={busy} onClick={() => void reset()}>
                Bỏ đặt tay
              </button>
            )}
            <button type="button" onClick={live.reload}>
              Tải lại
            </button>
          </div>
        </div>
        <label className="field inline">
          <span>Tuần (thứ Hai, ngày game)</span>
          <input
            className="mono"
            value={week}
            onChange={e => {
              setWeek(e.target.value);
              setDirty(true);
            }}
          />
        </label>
        <label className="field inline">
          <span>Giữ tới hết tuần (thứ Hai, để trống là chỉ tuần trên)</span>
          <input
            className="mono"
            placeholder="YYYY-MM-DD"
            value={until}
            onChange={e => {
              setUntil(e.target.value.trim());
              setDirty(true);
            }}
          />
          {until && (
            <button
              type="button"
              className="link"
              onClick={() => {
                setUntil('');
                setDirty(true);
              }}
            >
              Bỏ
            </button>
          )}
        </label>
        {untilErr && <div className="danger-text small">{untilErr}</div>}
        {!untilErr && until && until !== week && (
          <small className="muted">Sự kiện cố định dời ngày có thể chạy qua nhiều tuần; cron giữ bản đặt tay tới thứ Hai sau tuần {until}.</small>
        )}
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Sự kiện</th>
                <th>Bắt đầu (giờ VN)</th>
                <th>Kết thúc (giờ VN)</th>
                <th>Khóa lượt</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted">
                    Không có sự kiện nào.
                  </td>
                </tr>
              )}
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>
                    <div>{eventName(r.id)}</div>
                    <small className="muted mono">{r.id}</small>
                    {errs[i] && <div className="danger-text small">{errs[i]}</div>}
                  </td>
                  <td>
                    <input type="datetime-local" value={r.start} onChange={e => edit(i, { start: e.target.value })} aria-label="Bắt đầu" />
                  </td>
                  <td>
                    <input type="datetime-local" value={r.end} onChange={e => edit(i, { end: e.target.value })} aria-label="Kết thúc" />
                  </td>
                  <td>
                    <div className="mono small">{runOf(r) || 'chưa có'}</div>
                    {r.run && (
                      <label className="small">
                        <input type="checkbox" checked={r.keepRun} onChange={e => edit(i, { keepRun: e.target.checked })} /> Giữ khóa cũ (giữ tiến độ)
                      </label>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="link danger-text"
                      onClick={() => {
                        setRows(rs => rs.filter((_, j) => j !== i));
                        setDirty(true);
                      }}
                    >
                      Bỏ
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row">
          <select value={addId} onChange={e => setAddId(e.target.value)} aria-label="Sự kiện thêm">
            {eventsData.events.map(d => (
              <option key={d.id} value={d.id}>
                {eventName(d.id)} ({isWeeklyEvent(d) ? 'tuần' : 'cố định'})
              </option>
            ))}
          </select>
          <button type="button" onClick={add}>
            Thêm sự kiện
          </button>
        </div>
        <Notice value={note} onClose={() => setNote(null)} />
        <div className="row end">
          {dirty && <span className="muted">Có thay đổi chưa ghi</span>}
          <button type="button" disabled={!dirty} onClick={() => live.data && (setRows(toRows(live.data.events)), setWeek(live.data.events?.week ?? week), setUntil(live.data.events?.until ?? ''), setDirty(false))}>
            Hoàn tác
          </button>
          <button type="button" className="primary" disabled={!dirty || hasErr || busy} onClick={() => void save()}>
            {busy ? 'Đang ghi' : 'Ghi vào KV'}
          </button>
        </div>
      </section>
      <section className="card">
        <h3>Sự kiện trong dữ liệu</h3>
        <p className="muted small">
          Vòng tuần bắt đầu {eventsData.weekly.epoch}: {eventsData.weekly.rotation.map(eventName).join(', ')}. Mỗi lượt từ thứ Hai 05:00 tới thứ Hai sau.
        </p>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Sự kiện</th>
                <th>Loại</th>
                <th>Lịch</th>
              </tr>
            </thead>
            <tbody>
              {eventsData.events.map(d => (
                <tr key={d.id}>
                  <td>
                    {eventName(d.id)} <small className="muted mono">{d.id}</small>
                  </td>
                  <td>{KIND_NAME[d.kind] ?? d.kind}</td>
                  <td>
                    {isRepeatWeekly(d)
                      ? `Hằng tuần từ thứ Hai ${d.from ?? eventsData.weekly.epoch}`
                      : isWeeklyEvent(d)
                        ? 'Theo vòng tuần'
                        : `${fmtTime(Date.parse(d.start!))} tới ${fmtTime(Date.parse(d.end!))}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
