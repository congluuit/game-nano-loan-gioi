// Lịch tuần: xem 10 tuần tới của Banner Tuần (UR nổi bật, SSR tăng tỷ lệ) cùng sự kiện tuần (ô vòng xoay, lớp cố định
// repeat weekly), đè Banner Tuần từng tuần và tắt bật từng sự kiện tuần của từng tuần.
// Route: GET /v1/admin/live -> LiveConfig; PUT /v1/admin/live/weekly LiveWeeklyBody -> LiveConfig. Lịch tính bằng weeklyBannerSchedule
// trên nội dung đã áp live:events (applyLiveEvents), như game và PlayerActor thấy. Bản nháp áp thử lên cùng hàm để xem trước.
import { useEffect, useMemo, useState } from 'react';
import { addWeeks, applyLiveEvents, defaultContent, weeklyBannerSchedule, weeklyBannerWeek, type GameContent, type LiveConfig, type LiveEvents, type LiveWeeklyBody, type WeeklyBannerWeek } from '@nxt/core';
import { eventTextOf, isRepeatWeekly } from '@nxt/data';
import { adminGet, adminPut } from '../api';
import { fmtTime } from '../format';
import { ErrorBox, Notice, Spinner, errNotice, useConfirm, useLoad, type NoticeState } from '../ui';

const WEEKS = 10;
const WEEK_MS = 7 * 86_400_000;

type Slot = { ur: string; ssr: string };
/** Nháp đè Banner Tuần: Slot là ô mới, null là về lịch dữ liệu. Tuần không có khóa là chưa đổi. */
type BannerDraft = Record<string, Slot | null>;
/** Nháp tắt sự kiện: danh sách id tắt đầy đủ của tuần đó. */
type OffDraft = Record<string, string[]>;

function eventName(id: string): string {
  try {
    return eventTextOf(id).name || id;
  } catch {
    return id;
  }
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x));

/** live:events có nháp áp vào (banners, off); thiếu live:events thì dựng bản rỗng không manual. */
function withDraft(cur: LiveEvents | null, banners: BannerDraft, off: OffDraft, week: string): LiveEvents {
  const base: LiveEvents = cur ?? { week, events: [], at: 0 };
  const b: Record<string, Slot> = { ...(base.banners ?? {}) };
  for (const [w, s] of Object.entries(banners)) {
    if (s) b[w] = s;
    else delete b[w];
  }
  const o: Record<string, string[]> = { ...(base.off ?? {}) };
  for (const [w, ids] of Object.entries(off)) {
    if (ids.length) o[w] = ids;
    else delete o[w];
  }
  return { ...base, banners: b, off: o };
}

interface WeekView extends WeeklyBannerWeek {
  /** Ô vòng xoay sự kiện tuần của tuần này ('' khi tuần này đặt tay ở trang Sự kiện hay trước epoch). */
  rotation: string;
  /** Sự kiện lớp cố định repeat weekly chạy tuần này (chưa xét tắt). */
  repeat: string[];
}

function weekViews(content: GameContent, now: number): WeekView[] {
  const ev = content.events;
  const len = ev.weekly.rotation.length;
  return weeklyBannerSchedule(now, content, WEEKS).map(w => {
    const k = Math.round((Date.parse(`${w.week}T00:00:00Z`) - Date.parse(`${ev.weekly.epoch}T00:00:00Z`)) / WEEK_MS);
    const rotation = k >= 0 && len ? (ev.weekly.rotation[k % len] ?? '') : '';
    const repeat = ev.events.filter(d => isRepeatWeekly(d) && Date.parse(`${w.week}T00:00:00Z`) >= Date.parse(`${d.from ?? ev.weekly.epoch}T00:00:00Z`)).map(d => d.id);
    return { ...w, rotation, repeat };
  });
}

export function Weekly() {
  const live = useLoad(() => adminGet<LiveConfig>('/v1/admin/live'), []);
  const confirm = useConfirm();
  const [banners, setBanners] = useState<BannerDraft>({});
  const [off, setOff] = useState<OffDraft>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const [now] = useState(Date.now);

  useEffect(() => {
    setBanners({});
    setOff({});
  }, [live.data]);

  const base = defaultContent();
  const heroes = base.sim.heroes;
  const factions = base.sim.factions;
  const urs = useMemo(() => Object.values(heroes).filter(h => h.rarity === 'UR'), [heroes]);
  const ssrs = useMemo(() => Object.values(heroes).filter(h => h.rarity === 'SSR'), [heroes]);
  const heroName = (id: string) => heroes[id]?.name ?? id;
  const factionOf = (id: string) => heroes[id]?.faction ?? '';
  const factionName = (f: string) => factions[f]?.name ?? f;

  const cur = live.data?.events ?? null;
  const nowWeek = useMemo(() => weeklyBannerSchedule(now, base, 1)[0]?.week ?? '', [base, now]);
  const preview = useMemo(() => {
    const draftLive = withDraft(cur, banners, off, nowWeek);
    const content = applyLiveEvents(base, draftLive);
    const weeks = weekViews(content, now);
    // Tuần ngay trước tuần đầu đang hiện (đã qua, cũng theo lịch có đè) để cảnh báo cùng phe cho cả tuần đầu.
    const before = weeks[0] ? weeklyBannerWeek(addWeeks(weeks[0].week, -1), content) : null;
    return { live: draftLive, weeks, before };
  }, [cur, banners, off, base, now, nowWeek]);
  const dataWeeks = useMemo(() => weekViews(base, now), [base, now]);
  const offOf = (week: string): string[] => preview.live.off?.[week] ?? [];

  const bannerChanges = Object.keys(banners).filter(w => {
    const was = cur?.banners?.[w] ?? null;
    return JSON.stringify(was) !== JSON.stringify(banners[w] ?? null);
  });
  const offChanges = Object.keys(off).filter(w => !sameList(off[w]!, cur?.off?.[w] ?? []));
  const dirty = bannerChanges.length + offChanges.length > 0;

  const setSlot = (w: WeekView, patch: Partial<Slot>) => {
    const next = { ur: w.ur, ssr: w.ssr, ...patch };
    const data = dataWeeks.find(d => d.week === w.week);
    // Chọn lại đúng ô dữ liệu thì coi như bỏ đè.
    setBanners(b => ({ ...b, [w.week]: data && data.ur === next.ur && data.ssr === next.ssr ? null : next }));
  };

  const toggleOff = (week: string, id: string, on: boolean) => {
    const list = offOf(week);
    setOff(o => ({ ...o, [week]: on ? list.filter(x => x !== id) : [...list.filter(x => x !== id), id] }));
  };

  const warnings = preview.weeks.map((w, i) => {
    const prev = i === 0 ? preview.before : preview.weeks[i - 1];
    return prev && factionOf(prev.ur) && factionOf(prev.ur) === factionOf(w.ur) ? `Cùng phe ${factionName(factionOf(w.ur))} với tuần ${prev.week}` : '';
  });

  const save = async () => {
    const body: LiveWeeklyBody = {};
    if (bannerChanges.length) body.banners = Object.fromEntries(bannerChanges.map(w => [w, banners[w] ?? null]));
    if (offChanges.length) body.off = Object.fromEntries(offChanges.map(w => [w, off[w]!]));
    const lines: string[] = [];
    for (const w of bannerChanges) {
      const s = banners[w];
      lines.push(s ? `Tuần ${w}: Banner Tuần ${heroName(s.ur)} (UR), ${heroName(s.ssr)} (SSR tăng tỷ lệ)` : `Tuần ${w}: Banner Tuần về lịch dữ liệu`);
    }
    for (const w of offChanges) {
      const ids = off[w]!;
      lines.push(ids.length ? `Tuần ${w}: tắt ${ids.map(eventName).join(', ')}` : `Tuần ${w}: bật lại mọi sự kiện tuần`);
    }
    const warned = bannerChanges.map(w => warnings[preview.weeks.findIndex(x => x.week === w)]).filter(Boolean);
    if (warned.length) lines.push(`Lưu ý: ${warned.length} tuần cùng phe với tuần trước.`);
    const ok = await confirm({ title: 'Ghi lịch tuần vào live:events', lines, okText: 'Ghi' });
    if (!ok) return;
    setBusy(true);
    setNote(null);
    try {
      const v = await adminPut<LiveConfig>('/v1/admin/live/weekly', body);
      live.setData(v);
      setNote({ kind: 'ok', text: `Đã ghi ${bannerChanges.length} tuần Banner Tuần và ${offChanges.length} tuần bật tắt sự kiện.` });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  if (live.loading && !live.data) return <Spinner />;
  if (live.error) return <ErrorBox text={live.error} onRetry={live.reload} />;

  const weeklyOn = !!base.gacha.weekly;

  return (
    <div className="stack">
      <section className="card">
        <div className="row spread">
          <div>
            <h2>Lịch tuần {WEEKS} tuần tới</h2>
            <small className="muted">
              Banner Tuần đè tay: {Object.keys(cur?.banners ?? {}).length} tuần. Sự kiện tắt: {Object.keys(cur?.off ?? {}).length} tuần.{' '}
              {cur ? `live:events ghi ${fmtTime(cur.at)}.` : 'KV chưa có live:events.'} Tuần chạy từ thứ Hai 05:00 tới thứ Hai sau.
            </small>
          </div>
          <div className="row">
            <button type="button" onClick={live.reload}>
              Tải lại
            </button>
          </div>
        </div>
        {!weeklyOn && <p className="warn-text">Dữ liệu chưa có Banner Tuần (banners.json khóa weekly).</p>}
        <div className="table-wrap">
          <table className="table weekly">
            <thead>
              <tr>
                <th>Tuần</th>
                <th>UR nổi bật</th>
                <th>SSR tăng tỷ lệ</th>
                <th>Sự kiện tuần (bỏ chọn là tắt)</th>
              </tr>
            </thead>
            <tbody>
              {preview.weeks.map((w, i) => {
                const changed = bannerChanges.includes(w.week) || offChanges.includes(w.week);
                const list = [...(w.rotation ? [w.rotation] : []), ...w.repeat];
                const offs = offOf(w.week);
                return (
                  <tr key={w.week} className={changed ? 'changed' : ''}>
                    <td className="nowrap">
                      <div className="mono">{w.week}</div>
                      <small className="muted">
                        {fmtTime(w.startAt).slice(0, 10)} tới {fmtTime(w.endAt).slice(0, 10)}
                      </small>
                      <div>
                        {w.overridden ? <span className="tag warn">đè tay</span> : <span className="tag">lịch dữ liệu</span>}
                        {cur?.manual && cur.week === w.week && <span className="tag">sự kiện đặt tay</span>}
                      </div>
                    </td>
                    <td>
                      <select value={w.ur} onChange={e => setSlot(w, { ur: e.target.value })} aria-label={`UR tuần ${w.week}`}>
                        {urs.map(h => (
                          <option key={h.id} value={h.id}>
                            {h.name} ({factionName(h.faction)})
                          </option>
                        ))}
                      </select>
                      <div className="small muted">Phe {factionName(factionOf(w.ur))}</div>
                      {warnings[i] && <div className="small warn-text">{warnings[i]}</div>}
                    </td>
                    <td>
                      <select value={w.ssr} onChange={e => setSlot(w, { ssr: e.target.value })} aria-label={`SSR tuần ${w.week}`}>
                        {ssrs.map(h => (
                          <option key={h.id} value={h.id}>
                            {h.name} ({factionName(h.faction)})
                          </option>
                        ))}
                      </select>
                      {w.overridden && (
                        <div>
                          <button type="button" className="link" onClick={() => setBanners(b => ({ ...b, [w.week]: null }))}>
                            Về lịch dữ liệu
                          </button>
                        </div>
                      )}
                    </td>
                    <td>
                      {list.length === 0 && <span className="muted small">Không có sự kiện tuần</span>}
                      <div className="checks">
                        {list.map(id => (
                          <label key={id} className={`small${offs.includes(id) ? ' muted strike' : ''}`}>
                            <input type="checkbox" checked={!offs.includes(id)} onChange={e => toggleOff(w.week, id, e.target.checked)} /> {eventName(id)}
                            {id === w.rotation && <small className="muted"> (vòng xoay)</small>}
                          </label>
                        ))}
                      </div>
                      {cur?.manual && cur.week === w.week && !w.rotation && <small className="muted">Ô vòng xoay tuần này đặt tay ở trang Sự kiện.</small>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Notice value={note} onClose={() => setNote(null)} />
        <div className="row end">
          {dirty && <span className="muted">Có thay đổi chưa ghi ({bannerChanges.length + offChanges.length})</span>}
          <button
            type="button"
            disabled={!dirty}
            onClick={() => {
              setBanners({});
              setOff({});
            }}
          >
            Hoàn tác
          </button>
          <button type="button" className="primary" disabled={!dirty || busy} onClick={() => void save()}>
            {busy ? 'Đang ghi' : 'Ghi vào KV'}
          </button>
        </div>
      </section>
    </div>
  );
}
