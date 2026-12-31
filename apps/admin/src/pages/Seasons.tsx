// Lịch mùa: mùa nội dung đang chạy và 4 mùa tới (ranh, chủ đề, ranh mùa Đấu trường), các bản lễ rơi
// vào mỗi mùa (mở, đóng, tắt), các tuần ra mắt UR (tuần UR lên Banner Tuần lần đầu, theo lịch có đè). Đè chủ đề từng mùa và tắt bật
// từng bản lễ. Bảng nội dung hẹn giờ (tướng, chương, skin, gói) với ngày ra mắt, đè ngày, bỏ đè (ReleaseTable).
// Route: GET /v1/admin/live -> LiveConfig; PUT /v1/admin/live/seasons LiveSeasonsBody -> LiveConfig. Lịch tính bằng
// hàm của @nxt/data (contentSeasonAt, contentSeasonRange, seasonThemeOf, arenaSeasonStart) và @nxt/core (weeklyBannerWeek) trên nội
// dung đã áp live:events (applyLiveEvents) cộng bản nháp, như game và PlayerActor thấy sau khi ghi.
import { useEffect, useMemo, useState } from 'react';
import { addWeeks, applyLiveEvents, defaultContent, weeklyBannerWeek, type GameContent, type LiveConfig, type LiveEvents } from '@nxt/core';
import { arenaSeasonStart, contentSeasonAt, contentSeasonRange, eventTextOf, seasonThemeOf, type EventDef, type SeasonData } from '@nxt/data';
import { adminGet, adminPut, mockMode } from '../api';
import { fmtTime, gameDayStart } from '../format';
import { HOLIDAY_NAMES, sampleHolidayEvents, type LiveSeasonsBody } from '../seasonsLocal';
import { ErrorBox, Notice, Spinner, errNotice, useConfirm, useLoad, type NoticeState } from '../ui';
import { ReleaseTable } from './ReleaseTable';

/** Số mùa hiện (mùa đang chạy và 4 mùa tới). */
const SEASONS = 5;
const SEASON_RE = /^\d+$/;

/** Nháp đè chủ đề: id chủ đề mới, null là bỏ đè. Mùa không có khóa là chưa đổi. */
type ThemeDraft = Record<string, string | null>;
/** Nháp tắt lễ: id bản lễ, true là tắt, false là bật. */
type OffDraft = Record<string, boolean>;

function holidayName(d: EventDef): string {
  for (const id of [d.id, d.holiday ?? '']) {
    if (!id) continue;
    try {
      // Chữ thiếu thì eventTextOf trả chính id làm tên: bỏ qua để thử id lễ rồi tên dự phòng.
      const n = eventTextOf(id).name;
      if (n && n !== id) return n;
    } catch {
      /* chữ chưa có thì dùng tên dự phòng */
    }
  }
  return HOLIDAY_NAMES[d.holiday ?? ''] ?? d.id;
}

/** Đè chủ đề hợp lệ của live:events (khóa số mùa, id chủ đề có thật). */
function cleanSeasons(raw: Record<string, string> | undefined, season: SeasonData): Record<string, string> {
  const ids = new Set(season.themes.map(t => t.id));
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw ?? {})) if (SEASON_RE.test(k) && ids.has(v)) out[k] = v;
  return out;
}

/** live:events có nháp áp vào (seasons, holidaysOff); thiếu live:events thì dựng bản rỗng không manual. */
function withDraft(cur: LiveEvents | null, themes: ThemeDraft, off: OffDraft, week: string): LiveEvents {
  const base: LiveEvents = cur ?? { week, events: [], at: 0 };
  const seasons: Record<string, string> = { ...(base.seasons ?? {}) };
  for (const [n, t] of Object.entries(themes)) {
    if (t) seasons[n] = t;
    else delete seasons[n];
  }
  const offSet = new Set(base.holidaysOff ?? []);
  for (const [id, isOff] of Object.entries(off)) {
    if (isOff) offSet.add(id);
    else offSet.delete(id);
  }
  return { ...base, seasons, holidaysOff: [...offSet].sort() };
}

interface HolidayRow {
  def: EventDef;
  name: string;
  start: number;
  end: number;
  off: boolean;
}

interface LaunchWeek {
  week: string;
  startAt: number;
  ur: string;
  overridden: boolean;
}

interface SeasonRow {
  n: number;
  start: number;
  end: number;
  theme: { id: string; name: string; faction: string };
  /** Chủ đề theo vòng cycle (không đè). */
  cycleTheme: string;
  overridden: boolean;
  arena: { n: number; start: number; end: number };
  holidays: HolidayRow[];
  launches: LaunchWeek[];
}

/** Tuần UR lên Banner Tuần lần đầu, từ epoch Banner Tuần tới until (lịch đã áp đè). */
function launchWeeks(content: GameContent, until: number): LaunchWeek[] {
  const w = content.gacha.weekly;
  if (!w) return [];
  const seen = new Set<string>();
  const out: LaunchWeek[] = [];
  for (let i = 0; i < 2000; i++) {
    const wk = weeklyBannerWeek(addWeeks(w.epoch, i), content);
    if (!wk || wk.startAt >= until) break;
    if (seen.has(wk.ur)) continue;
    seen.add(wk.ur);
    out.push({ week: wk.week, startAt: wk.startAt, ur: wk.ur, overridden: wk.overridden });
  }
  return out;
}

function seasonRows(base: GameContent, live: LiveEvents, holidayDefs: EventDef[], now: number): SeasonRow[] {
  const applied = applyLiveEvents(base, live);
  // core-mua chép live:events seasons vào content.season.overrides trong applyLiveEvents; chưa chép thì tự chép để xem đúng nháp.
  const sd: SeasonData = { ...applied.season, overrides: { ...(applied.season.overrides ?? {}), ...cleanSeasons(live.seasons, applied.season) } };
  const plain: SeasonData = { ...applied.season, overrides: {} };
  const off = new Set(live.holidaysOff ?? []);
  const first = Math.max(1, contentSeasonAt(now, sd));
  const last = contentSeasonRange(first + SEASONS - 1, sd).end;
  const launches = launchWeeks(applied, last);
  const rows: SeasonRow[] = [];
  for (let n = first; n < first + SEASONS; n++) {
    const { start, end } = contentSeasonRange(n, sd);
    const t = seasonThemeOf(n, sd);
    const an = n + sd.arenaOffset;
    const arena = { n: an, start: gameDayStart(arenaSeasonStart(an, applied.arena)), end: gameDayStart(arenaSeasonStart(an + 1, applied.arena)) };
    const holidays = holidayDefs
      .map(def => ({ def, name: holidayName(def), start: Date.parse(def.start!), end: Date.parse(def.end!), off: off.has(def.id) }))
      .filter(h => h.start >= start && h.start < end);
    rows.push({
      n,
      start,
      end,
      theme: { id: t.id, name: t.name, faction: t.faction },
      cycleTheme: seasonThemeOf(n, plain).id,
      overridden: !!sd.overrides?.[String(n)] && sd.overrides[String(n)] !== seasonThemeOf(n, plain).id,
      arena,
      holidays,
      launches: launches.filter(l => l.startAt >= start && l.startAt < end)
    });
  }
  return rows;
}

const day = (ms: number) => fmtTime(ms).slice(0, 10);

export function Seasons() {
  const live = useLoad(() => adminGet<LiveConfig>('/v1/admin/live'), []);
  const confirm = useConfirm();
  const [themes, setThemes] = useState<ThemeDraft>({});
  const [off, setOff] = useState<OffDraft>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<NoticeState>(null);
  const [now] = useState(Date.now);

  useEffect(() => {
    setThemes({});
    setOff({});
  }, [live.data]);

  const base = useMemo(() => defaultContent(), []);
  const heroes = base.sim.heroes;
  const factions = base.sim.factions;
  const heroName = (id: string) => heroes[id]?.name ?? id;
  const factionName = (f: string) => factions[f]?.name ?? f;
  const themeName = (id: string) => base.season.themes.find(t => t.id === id)?.name ?? id;

  const dataHolidays = useMemo(() => base.events.events.filter(d => d.holiday && d.start && d.end), [base]);
  const sample = dataHolidays.length === 0 && mockMode();
  const holidayDefs = useMemo(() => (sample ? sampleHolidayEvents() : dataHolidays), [sample, dataHolidays]);

  const cur = live.data?.events ?? null;
  const curSeasons = useMemo(() => cleanSeasons(cur?.seasons, base.season), [cur, base]);
  const curOff = useMemo(() => new Set(cur?.holidaysOff ?? []), [cur]);
  const draftLive = useMemo(() => withDraft(cur, themes, off, cur?.week ?? ''), [cur, themes, off]);
  const rows = useMemo(() => seasonRows(base, draftLive, holidayDefs, now), [base, draftLive, holidayDefs, now]);

  const themeChanges = Object.keys(themes).filter(n => (themes[n] ?? null) !== (curSeasons[n] ?? null));
  const offChanges = Object.keys(off).filter(id => off[id] !== curOff.has(id));
  const dirty = themeChanges.length + offChanges.length > 0;

  const setTheme = (r: SeasonRow, id: string) => {
    // Chọn đúng chủ đề vòng cycle thì coi như bỏ đè.
    setThemes(t => ({ ...t, [String(r.n)]: id === r.cycleTheme ? null : id }));
  };

  const save = async () => {
    const body: LiveSeasonsBody = {};
    if (themeChanges.length) body.seasons = Object.fromEntries(themeChanges.map(n => [n, themes[n] ?? null]));
    const add = offChanges.filter(id => off[id]);
    const remove = offChanges.filter(id => !off[id]);
    if (add.length || remove.length) body.holidaysOff = { ...(add.length ? { add } : {}), ...(remove.length ? { remove } : {}) };
    const nameOf = (id: string) => {
      const d = holidayDefs.find(x => x.id === id);
      return d ? `${holidayName(d)} (${id})` : id;
    };
    const lines: string[] = [];
    for (const n of themeChanges) {
      const t = themes[n];
      const row = rows.find(r => String(r.n) === n);
      lines.push(t ? `Mùa ${n}: chủ đề ${themeName(t)}` : `Mùa ${n}: bỏ đè, về ${themeName(row?.cycleTheme ?? '')} theo vòng`);
    }
    for (const id of add) lines.push(`Tắt lễ ${nameOf(id)}`);
    for (const id of remove) lines.push(`Bật lại lễ ${nameOf(id)}`);
    if (rows[0] && themeChanges.includes(String(rows[0].n))) lines.push('Lưu ý: mùa đang chạy đổi chủ đề thì Pass mùa này đổi tên và quà mốc ngay.');
    const ok = await confirm({ title: 'Ghi lịch mùa vào live:events', lines, okText: 'Ghi' });
    if (!ok) return;
    setBusy(true);
    setNote(null);
    try {
      const v = await adminPut<LiveConfig>('/v1/admin/live/seasons', body);
      live.setData(v);
      setNote({ kind: 'ok', text: `Đã ghi ${themeChanges.length} mùa đổi chủ đề và ${offChanges.length} bản lễ bật tắt.` });
    } catch (e) {
      setNote(errNotice(e));
    } finally {
      setBusy(false);
    }
  };

  if (live.loading && !live.data) return <Spinner />;
  if (live.error) return <ErrorBox text={live.error} onRetry={live.reload} />;

  const misaligned = rows.filter(r => r.arena.start !== r.start);

  return (
    <div className="stack">
      <section className="card">
        <div className="row spread">
          <div>
            <h2>Lịch mùa {SEASONS} mùa</h2>
            <small className="muted">
              Mùa nội dung dài {base.season.days} ngày, mở 05:00 giờ Việt Nam, trùng mùa Pass. Chủ đề đè tay: {Object.keys(curSeasons).length} mùa. Lễ tắt:{' '}
              {curOff.size} bản. {cur ? `live:events ghi ${fmtTime(cur.at)}.` : 'KV chưa có live:events.'}
            </small>
          </div>
          <div className="row">
            <button type="button" onClick={live.reload}>
              Tải lại
            </button>
          </div>
        </div>
        {sample && <p className="warn-text">Dữ liệu chưa có lễ hằng năm (holidays.json rỗng): bảng dưới dùng bản lễ mẫu của API giả.</p>}
        {!sample && holidayDefs.length === 0 && <p className="muted">Dữ liệu chưa có lễ hằng năm (holidays.json rỗng).</p>}
        {misaligned.length > 0 && (
          <p className="warn-text">
            Ranh mùa Đấu trường lệch ranh mùa nội dung ở {misaligned.length} mùa (arena.json epoch {base.arena.epoch}, cần dời để trùng).
          </p>
        )}
        <div className="table-wrap">
          <table className="table seasons">
            <thead>
              <tr>
                <th>Mùa</th>
                <th>Chủ đề</th>
                <th>Đấu trường</th>
                <th>Lễ trong mùa (bỏ chọn là tắt)</th>
                <th>Tuần ra mắt UR</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const key = String(r.n);
                const changed = themeChanges.includes(key) || r.holidays.some(h => offChanges.includes(h.def.id));
                const running = i === 0 && r.start <= now;
                return (
                  <tr key={r.n} className={changed ? 'changed' : ''}>
                    <td className="nowrap">
                      <div>
                        <b>Mùa {r.n}</b> {running && <span className="tag ok">đang chạy</span>}
                      </div>
                      <small className="muted">
                        {fmtTime(r.start)}
                        <br />
                        tới {fmtTime(r.end)}
                      </small>
                    </td>
                    <td>
                      <select value={r.theme.id} onChange={e => setTheme(r, e.target.value)} aria-label={`Chủ đề mùa ${r.n}`}>
                        {base.season.themes.map(t => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                            {t.id === r.cycleTheme ? ' (vòng)' : ''}
                          </option>
                        ))}
                      </select>
                      <div className="small muted">Phe {factionName(r.theme.faction)}</div>
                      <div>
                        {r.overridden ? <span className="tag warn">đè tay</span> : <span className="tag">theo vòng</span>}{' '}
                        {r.overridden && (
                          <button type="button" className="link" onClick={() => setThemes(t => ({ ...t, [key]: null }))}>
                            Về {themeName(r.cycleTheme)}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="nowrap">
                      <div>Mùa Đấu trường {r.arena.n}</div>
                      <small className="muted">
                        {day(r.arena.start)} tới {day(r.arena.end)}
                      </small>
                      <div>{r.arena.start === r.start && r.arena.end === r.end ? <span className="tag ok">trùng ranh</span> : <span className="tag danger">lệch ranh</span>}</div>
                    </td>
                    <td>
                      {r.holidays.length === 0 && <span className="muted small">Không có lễ</span>}
                      <div className="season-holidays">
                        {r.holidays.map(h => (
                          <label key={h.def.id} className={`small${h.off ? ' muted strike' : ''}`}>
                            <input type="checkbox" checked={!h.off} onChange={e => setOff(o => ({ ...o, [h.def.id]: !e.target.checked }))} /> {h.name}{' '}
                            <small className="muted">
                              {day(h.start)} tới {day(h.end)}
                            </small>
                            {h.off && <span className="tag danger">tắt</span>}
                            {h.start <= now && now < h.end && !h.off && <span className="tag ok">đang mở</span>}
                          </label>
                        ))}
                      </div>
                    </td>
                    <td>
                      {r.launches.length === 0 && <span className="muted small">Không có UR mới</span>}
                      <ul className="launch-list">
                        {r.launches.map(l => (
                          <li key={l.week} className="small">
                            <span className="mono">{l.week}</span> {heroName(l.ur)} {l.overridden && <span className="tag warn">đè</span>}
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <small className="muted">
          Tuần ra mắt UR là tuần UR đó lên Banner Tuần lần đầu theo lịch đã đè (trang Lịch tuần); sự kiện Nhập Môn chỉ chạy ở các tuần này. Lễ tắt thì game bỏ
          bản đó khỏi lịch, cửa hàng và xu của bản đó không mở.
        </small>
        <Notice value={note} onClose={() => setNote(null)} />
        <div className="row end">
          {dirty && <span className="muted">Có thay đổi chưa ghi ({themeChanges.length + offChanges.length})</span>}
          <button
            type="button"
            disabled={!dirty}
            onClick={() => {
              setThemes({});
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
      {live.data && <ReleaseTable base={base} live={live.data} now={now} onSaved={live.setData} />}
    </div>
  );
}
