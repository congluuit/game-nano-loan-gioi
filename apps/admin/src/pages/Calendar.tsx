// Lịch 8 tuần: mỗi tuần một hàng, gộp mọi lớp sự kiện (ô vòng xoay, lớp mọi tuần, lễ, sự kiện cố định,
// sự kiện admin tạo) và sự kiện bị tắt, để thấy tuần nào mỏng. Lịch tính bằng activeEvents của @nxt/core trên nội dung đã áp
// live:events (applyLiveEvents), như game và PlayerActor thấy; trang không tự chép luật lịch, chỉ lấy mẫu activeEvents ở đầu mỗi ngày
// game và ở mốc bắt đầu của từng sự kiện cố định trong tuần. Sự kiện bị tắt là lượt có khi bỏ off, holidaysOff mà mất khi áp đủ.
// Tuần có dưới 3 sự kiện mà người chưa mở Banner Tuần thấy được (tính năng của sự kiện mở trước ải đó) thì tô cảnh báo.
// Sự kiện theo nhân vật (Tân Thủ, schedule account) không có trong lịch chung nên không tính.
import { useMemo, useState } from 'react';
import { activeEvents, addWeeks, applyLiveEvents, defaultContent, weekKey, type ActiveEvent, type GameContent, type LiveConfig, type LiveEvents } from '@nxt/core';
import { eventTextOf, eventsData, isRepeatWeekly, isWeeklyEvent, unlockById, type EventDef, type FeatureId } from '@nxt/data';
import { adminGet } from '../api';
import { fmtTime, gameDayStart } from '../format';
import { ErrorBox, Spinner, useLoad } from '../ui';

const WEEKS = 8;
const DAY = 86_400_000;
const WEEK = 7 * DAY;
/** Ngưỡng người chơi mới: ải mở Banner Tuần (và các sự kiện tuần theo nó). */
const LOW_STAGE = unlockById('weekly_banner')!.stage;
const THIN = 3;

type Layer = 'rotation' | 'repeat' | 'holiday' | 'fixed' | 'admin';
const LAYERS: { id: Layer; name: string }[] = [
  { id: 'rotation', name: 'Vòng xoay' },
  { id: 'repeat', name: 'Mọi tuần' },
  { id: 'holiday', name: 'Lễ' },
  { id: 'fixed', name: 'Cố định' },
  { id: 'admin', name: 'Admin tạo' }
];

function eventName(id: string): string {
  try {
    return eventTextOf(id).name || id;
  } catch {
    return id;
  }
}

interface Cell {
  run: ActiveEvent;
  layer: Layer;
  /** Ải mở tính năng của sự kiện. */
  stage: number;
}

interface WeekRow {
  week: string;
  startAt: number;
  endAt: number;
  cells: Cell[];
  off: Cell[];
  low: number;
}

function layerOf(def: EventDef, adminIds: Set<string>): Layer {
  if (adminIds.has(def.id)) return 'admin';
  if (def.holiday || def.gameOf) return 'holiday';
  if (isRepeatWeekly(def)) return 'repeat';
  if (isWeeklyEvent(def)) return 'rotation';
  return 'fixed';
}

function stageOf(def: EventDef): number {
  return unlockById((def.feature ?? eventsData.feature) as FeatureId)?.stage ?? 0;
}

/** Mọi lượt chạm tuần [ws, ws + 7 ngày): lấy mẫu activeEvents ở đầu mỗi ngày game và ở mốc bắt đầu sự kiện cố định trong tuần. */
function runsOfWeek(ws: number, content: GameContent): ActiveEvent[] {
  const we = ws + WEEK;
  const points = new Set<number>();
  for (let i = 0; i < 7; i++) points.add(ws + i * DAY + 60_000);
  for (const d of content.events.events) {
    const s = d.start ? Date.parse(d.start) : NaN;
    if (Number.isFinite(s) && s > ws && s < we) points.add(s);
  }
  const seen = new Map<string, ActiveEvent>();
  for (const t of [...points].sort((a, b) => a - b)) {
    for (const r of activeEvents(t, content)) if (!seen.has(r.run)) seen.set(r.run, r);
  }
  return [...seen.values()];
}

function buildRows(base: GameContent, live: LiveEvents | null, now: number): { rows: WeekRow[]; dropped: string[] } {
  const content = applyLiveEvents(base, live);
  // Cùng lịch nhưng không tắt gì: lượt có ở đây mà không có ở content là bị tắt.
  const allOn = applyLiveEvents(base, live ? { ...live, off: undefined, holidaysOff: undefined } : null);
  const adminIds = new Set((live?.defs ?? []).map(d => d.id));
  const known = new Set(content.events.events.map(e => e.id));
  const dropped = [...adminIds].filter(id => !known.has(id));
  const first = weekKey(now, base.economy.daily);
  const rows: WeekRow[] = [];
  for (let i = 0; i < WEEKS; i++) {
    const week = addWeeks(first, i);
    const ws = gameDayStart(week);
    const runs = runsOfWeek(ws, content);
    const runIds = new Set(runs.map(r => r.run));
    const toCell = (r: ActiveEvent): Cell => ({ run: r, layer: layerOf(r.def, adminIds), stage: stageOf(r.def) });
    const cells = runs.map(toCell);
    const off = runsOfWeek(ws, allOn)
      .filter(r => !runIds.has(r.run))
      .map(toCell);
    rows.push({ week, startAt: ws, endAt: ws + WEEK, cells, off, low: cells.filter(c => c.stage < LOW_STAGE).length });
  }
  return { rows, dropped };
}

function CellChip({ c, ws, we }: { c: Cell; ws: number; we: number }) {
  const partial = c.run.startAt > ws || c.run.endAt < we;
  return (
    <div className={`cal-ev${c.stage >= LOW_STAGE ? ' late' : ''}`} title={`${c.run.def.id} (${c.run.run}), mở ở ải ${c.stage}`}>
      {eventName(c.run.def.id)}
      {partial && (
        <small className="muted">
          {' '}
          {fmtTime(Math.max(c.run.startAt, ws)).slice(0, 5)} tới {fmtTime(Math.min(c.run.endAt, we)).slice(0, 5)}
        </small>
      )}
      {c.stage >= LOW_STAGE && <small className="muted"> (ải {c.stage})</small>}
    </div>
  );
}

export function Calendar() {
  const live = useLoad(() => adminGet<LiveConfig>('/v1/admin/live'), []);
  const [now] = useState(Date.now);
  const base = useMemo(() => defaultContent(), []);
  const view = useMemo(() => (live.data ? buildRows(base, live.data.events, now) : null), [base, live.data, now]);

  if (live.loading && !live.data) return <Spinner />;
  if (live.error) return <ErrorBox text={live.error} onRetry={live.reload} />;
  const cur = live.data!.events;
  const { rows, dropped } = view!;

  return (
    <div className="stack">
      <section className="card">
        <div className="row spread">
          <div>
            <h2>Lịch 8 tuần</h2>
            <small className="muted">
              Tính bằng activeEvents của core trên nội dung đã áp live:events
              {cur?.manual ? `, có bản đặt tay tuần ${cur.week}${cur.until ? ` giữ tới hết tuần ${cur.until}` : ''}` : ''}. Tuần tô vàng có dưới{' '}
              {THIN} sự kiện cho người chưa qua ải {LOW_STAGE}; sự kiện mở từ ải {LOW_STAGE} trở lên in nhạt. Tân Thủ chạy theo nhân vật nên không
              có ở đây.
            </small>
          </div>
          <button type="button" onClick={live.reload}>
            Tải lại
          </button>
        </div>
        {dropped.length > 0 && (
          <p className="notice err small">
            Sự kiện admin không vào lịch (validateLiveDefs bỏ, hoặc core chưa áp defs): {dropped.join(', ')}.
          </p>
        )}
        <div className="table-wrap">
          <table className="table cal">
            <thead>
              <tr>
                <th>Tuần</th>
                {LAYERS.map(l => (
                  <th key={l.id}>{l.name}</th>
                ))}
                <th>Bị tắt</th>
                <th>Dưới ải {LOW_STAGE}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.week} className={r.low < THIN ? 'thin' : ''}>
                  <td className="nowrap">
                    <div className="mono">{r.week}</div>
                    <small className="muted">
                      {fmtTime(r.startAt).slice(0, 5)} tới {fmtTime(r.endAt - 1).slice(0, 5)}
                    </small>
                  </td>
                  {LAYERS.map(l => {
                    const list = r.cells.filter(c => c.layer === l.id);
                    return (
                      <td key={l.id}>
                        {list.length === 0 && <span className="muted small">không</span>}
                        {list.map(c => (
                          <CellChip key={c.run.run} c={c} ws={r.startAt} we={r.endAt} />
                        ))}
                      </td>
                    );
                  })}
                  <td>
                    {r.off.length === 0 && <span className="muted small">không</span>}
                    {r.off.map(c => (
                      <div key={c.run.run} className="cal-ev strike muted">
                        {eventName(c.run.def.id)}
                      </div>
                    ))}
                  </td>
                  <td className="nowrap">
                    <b>{r.low}</b> / {r.cells.length}
                    {r.low < THIN && <div className="tag warn">tuần mỏng</div>}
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
