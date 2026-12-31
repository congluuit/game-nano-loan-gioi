// Trang Phễu soft launch. Đọc GET /v1/admin/funnels (danh sách nhóm thử nghiệm) và
// GET /v1/admin/funnels/:id?days=&variant= (FunnelResponse của @nxt/core net-funnels.ts), vẽ SVG tự viết, không thư viện.
// Bốn phễu: FTUE (thanh ngang theo bước tutorial), giữ chân (bảng cohort tô đậm nhạt một màu), thời gian phiên (trung vị, p90
// theo ngày), xem hết trận (thanh ngang theo chế độ, đường tỷ lệ theo ngày). Mỗi biểu đồ có hộp số khi rê chuột và bảng số.
// Chế độ ?mock=1 của admin dùng dữ liệu mẫu dựng tại đây.
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  FtueFunnel, FunnelId, FunnelIndexResponse, FunnelResponse, RetentionFunnel, SessionFunnel, WatchFullFunnel
} from '@nxt/core';
import { FTUE_DONE, FTUE_STEPS, RETENTION_OFFSETS } from '@nxt/core';
import { adminGet, mockMode } from '../api';
import { ErrorBox, Spinner, useLoad } from '../ui';

const FUNNELS: Array<{ id: FunnelId; name: string; note: string }> = [
  { id: 'ftue', name: 'Tutorial', note: 'Người tạo tài khoản trong khoảng ngày đã chọn, bao nhiêu người tới mỗi bước tutorial. Nguồn D1.' },
  { id: 'retention', name: 'Giữ chân', note: 'Cohort theo ngày tạo tài khoản (UTC). Ô là phần trăm người quay lại đúng ngày thứ N. Ô của hôm nay còn đang tăng, không tính vào trung bình. Nguồn D1.' },
  { id: 'session', name: 'Thời gian phiên', note: 'Phiên là thời gian trang hiện, game gửi lúc ẩn trang. Trung vị và p90 có tính hệ số lấy mẫu. Nguồn Analytics Engine.' },
  { id: 'watch_full', name: 'Xem hết trận', note: 'Trận chạy tới màn kết quả không bấm bỏ qua, so với trận bị bỏ qua. Nguồn Analytics Engine.' }
];

const DAY_OPTIONS = [7, 14, 30, 90];

const STEP_NAMES: Record<string, string> = {
  ad_open: 'Mở quảng cáo giả', pin_demo: 'Xem rút chốt mẫu', pin_play: 'Tự rút chốt', reveal: 'Lộ game thật',
  first_battle: 'Trận đầu', formation_place: 'Đặt tướng', formation_lit: 'Sáng ô trận', formation_confirm: 'Chốt đội hình',
  second_battle: 'Trận hai', idle_claim: 'Nhận treo máy', [FTUE_DONE]: 'Xong tutorial'
};

const STYLE = `
.fn-root {
  color-scheme: light;
  --fn-surface: var(--panel, #fcfcfb); --fn-text: var(--ink, #0b0b0b); --fn-text2: var(--muted, #52514e); --fn-muted: var(--muted, #8a8984);
  --fn-grid: #e6e5e1; --fn-axis: #c9c8c2; --fn-border: var(--line, #dedcd6);
  --fn-s1: #2a78d6; --fn-s2: #eb6834; --fn-track: #eceae5;
  --fn-tip: var(--panel, #ffffff); --fn-chip: var(--panel-2, #f1f0ec); --fn-chip-on: var(--accent, #0b0b0b); --fn-chip-on-text: var(--panel, #fcfcfb);
  --fn-heat: 42, 120, 214; --fn-heat-ink: #ffffff;
  font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--fn-text);
}
@media (prefers-color-scheme: dark) {
  :root:where(:not([data-theme="light"])) .fn-root {
    color-scheme: dark;
    --fn-surface: var(--panel, #1a1a19); --fn-text: var(--ink, #f0efec); --fn-text2: var(--muted, #c3c2b7); --fn-muted: var(--muted, #8f8e86);
    --fn-grid: #2a3735; --fn-axis: #4a5c57; --fn-border: var(--line, #34332f);
    --fn-s1: #3987e5; --fn-s2: #d95926; --fn-track: #2a2a28;
    --fn-tip: var(--panel-2, #242422); --fn-chip: var(--panel-2, #262624); --fn-chip-on: var(--accent, #f0efec); --fn-chip-on-text: var(--bg, #1a1a19);
    --fn-heat: 57, 135, 229;
  }
}
:root[data-theme="dark"] .fn-root {
  color-scheme: dark;
  --fn-surface: var(--panel, #1a1a19); --fn-text: var(--ink, #f0efec); --fn-text2: var(--muted, #c3c2b7); --fn-muted: var(--muted, #8f8e86);
  --fn-grid: #2a3735; --fn-axis: #4a5c57; --fn-border: var(--line, #34332f);
  --fn-s1: #3987e5; --fn-s2: #d95926; --fn-track: #2a2a28;
  --fn-tip: var(--panel-2, #242422); --fn-chip: var(--panel-2, #262624); --fn-chip-on: var(--accent, #f0efec); --fn-chip-on-text: var(--bg, #1a1a19);
  --fn-heat: 57, 135, 229;
}
.fn-root h2 { margin: 0 0 4px; font-size: 20px; }
.fn-root .fn-note { margin: 0 0 16px; color: var(--fn-text2); }
.fn-root .fn-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.fn-root .fn-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.fn-root .fn-chip { border: 1px solid var(--fn-border); background: var(--fn-chip); color: var(--fn-text); border-radius: 999px;
  padding: 5px 12px; font: inherit; cursor: pointer; }
.fn-root .fn-chip[aria-pressed="true"] { background: var(--fn-chip-on); color: var(--fn-chip-on-text); border-color: var(--fn-chip-on); }
.fn-root .fn-filters { margin-left: auto; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; color: var(--fn-text2); }
.fn-root select, .fn-root .fn-btn { font: inherit; padding: 5px 10px; border-radius: 6px; border: 1px solid var(--fn-border);
  background: var(--fn-surface); color: var(--fn-text); cursor: pointer; }
.fn-root .fn-tiles { display: flex; flex-wrap: wrap; gap: 12px; margin: 4px 0 16px; }
.fn-root .fn-tile { background: var(--fn-surface); border: 1px solid var(--fn-border); border-radius: 10px; padding: 12px 16px; min-width: 150px; }
.fn-root .fn-tile .k { color: var(--fn-text2); font-size: 13px; }
.fn-root .fn-tile .v { font-size: 26px; font-weight: 600; font-variant-numeric: tabular-nums; }
.fn-root .fn-tile .s { color: var(--fn-muted); font-size: 12px; }
.fn-root .fn-card { background: var(--fn-surface); border: 1px solid var(--fn-border); border-radius: 10px; padding: 14px 16px 10px; margin-bottom: 16px; position: relative; }
.fn-root .fn-card h3 { margin: 0 0 6px; font-size: 15px; font-weight: 600; }
.fn-root .fn-legend { display: flex; flex-wrap: wrap; gap: 14px; color: var(--fn-text2); font-size: 13px; margin-bottom: 4px; }
.fn-root .fn-legend i { display: inline-block; width: 14px; height: 3px; border-radius: 2px; vertical-align: middle; margin-right: 6px; }
.fn-root svg { display: block; width: 100%; overflow: visible; }
.fn-root svg text { fill: var(--fn-muted); font-size: 11px; font-variant-numeric: tabular-nums; }
.fn-root svg .lbl { fill: var(--fn-text2); font-size: 12px; }
.fn-root svg .val { fill: var(--fn-text); font-size: 12px; }
.fn-root .fn-tipbox { position: absolute; pointer-events: none; background: var(--fn-tip); border: 1px solid var(--fn-border);
  border-radius: 8px; padding: 8px 10px; font-size: 12px; box-shadow: 0 4px 14px rgba(0,0,0,.12); white-space: nowrap; z-index: 2; }
.fn-root .fn-tipbox b { display: block; margin-bottom: 2px; }
.fn-root .fn-tipbox .row { display: flex; gap: 10px; justify-content: space-between; color: var(--fn-text2); }
.fn-root .fn-tipbox .row span:last-child { color: var(--fn-text); font-variant-numeric: tabular-nums; }
.fn-root .fn-tipbox i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; }
.fn-root details { margin-top: 6px; color: var(--fn-text2); font-size: 13px; }
.fn-root summary { cursor: pointer; }
.fn-root table { border-collapse: collapse; width: 100%; font-size: 13px; margin-top: 6px; }
.fn-root th, .fn-root td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--fn-grid); }
.fn-root thead th { position: sticky; top: 0; background: var(--fn-surface); color: var(--fn-text2); font-weight: 600; }
.fn-root td.n, .fn-root th.n { text-align: right; font-variant-numeric: tabular-nums; }
.fn-root .fn-tablewrap { overflow-x: auto; max-height: 460px; overflow-y: auto; }
.fn-root .fn-empty { color: var(--fn-muted); padding: 24px 0; text-align: center; }
.fn-root table.fn-heat td.cell { text-align: center; font-variant-numeric: tabular-nums; min-width: 64px; border: 2px solid var(--fn-surface); border-radius: 4px; }
.fn-root table.fn-heat td.na { color: var(--fn-muted); }
`;

// Định dạng

const fmt = (n: number, digits = 0) => n.toLocaleString('vi-VN', { maximumFractionDigits: digits });
const dayLabel = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const stepName = (s: string) => STEP_NAMES[s] ?? s;
/** Giây thành chữ gọn: 45 giây, 6,5 phút. */
const dur = (sec: number) => (sec < 90 ? `${fmt(sec)} giây` : `${fmt(sec / 60, 1)} phút`);

function niceMax(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 1, step: 0.25 };
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw) ?? 10 * p;
  return { top: Math.ceil(max / step) * step, step };
}

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(720);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(e => setW(Math.max(280, Math.floor(e[0]!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function Tile({ k, v, s }: { k: string; v: string; s?: string }) {
  return (
    <div className="fn-tile">
      <div className="k">{k}</div>
      <div className="v">{v}</div>
      {s && <div className="s">{s}</div>}
    </div>
  );
}

function NumTable({ columns, rows }: { columns: string[]; rows: Array<Array<string | number>> }) {
  return (
    <div className="fn-tablewrap">
      <table>
        <thead><tr>{columns.map((c, i) => <th key={c} className={typeof rows[0]?.[i] === 'number' ? 'n' : ''}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri}>{r.map((v, i) => <td key={i} className={typeof v === 'number' ? 'n' : ''}>{typeof v === 'number' ? fmt(v, 1) : v}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Thanh ngang (phễu bước, chế độ)

interface HBar { label: string; value: number; /** Chữ bên phải thanh. */ text: string; tip: Array<[string, string]> }

function HBarChart({ title, bars, max }: { title: string; bars: HBar[]; max?: number }) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const rowH = 30, barH = 18, padT = 4;
  const labelW = Math.min(170, Math.max(110, width * 0.28));
  const textW = 120;
  const plotW = Math.max(40, width - labelW - textW);
  const top = max ?? Math.max(1, ...bars.map(b => b.value));
  const H = padT + bars.length * rowH;
  const w = (v: number) => (v <= 0 ? 0 : Math.max(2, (v / top) * plotW));
  const bar = (i: number) => {
    const x0 = labelW, y0 = padT + i * rowH + (rowH - barH) / 2, bw = w(bars[i]!.value);
    if (bw <= 0) return '';
    const r = Math.min(4, bw / 2);
    return `M${x0},${y0}H${x0 + bw - r}Q${x0 + bw},${y0} ${x0 + bw},${y0 + r}V${y0 + barH - r}Q${x0 + bw},${y0 + barH} ${x0 + bw - r},${y0 + barH}H${x0}Z`;
  };
  return (
    <div className="fn-card" ref={wrap}>
      <h3>{title}</h3>
      <svg viewBox={`0 0 ${width} ${H}`} height={H} role="img" aria-label={title}>
        {bars.map((b, i) => {
          const cy = padT + i * rowH + rowH / 2;
          return (
            <g key={b.label} opacity={hover === null || hover === i ? 1 : 0.55}>
              <text className="lbl" x={labelW - 10} y={cy + 4} textAnchor="end">{b.label}</text>
              <rect x={labelW} y={cy - barH / 2} width={plotW} height={barH} rx={4} fill="var(--fn-track)" />
              <path d={bar(i)} fill="var(--fn-s1)" />
              <text className="val" x={labelW + plotW + 8} y={cy + 4}>{b.text}</text>
              <rect x={0} y={padT + i * rowH} width={width} height={rowH} fill="transparent"
                onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} />
            </g>
          );
        })}
      </svg>
      {hover !== null && bars[hover] && (
        <div className="fn-tipbox" style={{ left: Math.min(labelW + w(bars[hover].value) + 12, width - 200), top: 34 + padT + hover * rowH }}>
          <b>{bars[hover].label}</b>
          {bars[hover].tip.map(([k, v]) => <div className="row" key={k}><span>{k}</span><span>{v}</span></div>)}
        </div>
      )}
    </div>
  );
}

// Đường theo ngày

interface Line { name: string; values: number[] }

function LineChart({ title, days, lines, unit }: { title: string; days: string[]; lines: Line[]; unit: (v: number) => string }) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const H = 220, padL = 60, padR = 16, padT = 10, padB = 26;
  const colors = ['var(--fn-s1)', 'var(--fn-s2)'];
  const n = days.length;
  const { top, step } = niceMax(Math.max(0, ...lines.flatMap(l => l.values)));
  const plotW = width - padL - padR, plotH = H - padT - padB;
  const x = (i: number) => padL + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => padT + plotH - (v / top) * plotH;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 56))));
  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))));
  };
  return (
    <div className="fn-card" ref={wrap}>
      <h3>{title}</h3>
      {lines.length > 1 && (
        <div className="fn-legend">{lines.map((l, i) => <span key={l.name}><i style={{ background: colors[i] }} />{l.name}</span>)}</div>
      )}
      <svg viewBox={`0 0 ${width} ${H}`} height={H} role="img" aria-label={`${title}, ${n} ngày`}>
        {ticks.map(t => (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--fn-axis)' : 'var(--fn-grid)'} strokeWidth={1} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end">{unit(t)}</text>
          </g>
        ))}
        {days.map((d, i) => (i % labelEvery === 0 || i === n - 1) && (i === n - 1 || n - 1 - i >= labelEvery / 2) ? (
          <text key={d} x={x(i)} y={H - 8} textAnchor={i === n - 1 && n > 1 ? 'end' : i === 0 ? 'start' : 'middle'}>{dayLabel(d)}</text>
        ) : null)}
        {lines.map((l, li) => (
          <path key={l.name} fill="none" stroke={colors[li]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
            d={l.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')} />
        ))}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + plotH} stroke="var(--fn-axis)" strokeWidth={1} />
            {lines.map((l, li) => (
              <circle key={l.name} cx={x(hover)} cy={y(l.values[hover] ?? 0)} r={4.5} fill={colors[li]} stroke="var(--fn-surface)" strokeWidth={2} />
            ))}
          </g>
        )}
        <rect x={padL} y={padT} width={plotW} height={plotH} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
      </svg>
      {hover !== null && (
        <div className="fn-tipbox" style={{ left: Math.min(x(hover) + 12, width - 190), top: 40 }}>
          <b>{days[hover]}</b>
          {lines.map((l, li) => (
            <div className="row" key={l.name}><span><i style={{ background: colors[li] }} />{l.name}</span><span>{unit(l.values[hover] ?? 0)}</span></div>
          ))}
        </div>
      )}
      <details>
        <summary>Xem bảng số</summary>
        <NumTable columns={['Ngày', ...lines.map(l => l.name)]} rows={days.map((d, i) => [d, ...lines.map(l => l.values[i] ?? 0)])} />
      </details>
    </div>
  );
}

// Từng phễu

function FtueView({ data }: { data: FtueFunnel }) {
  const last = data.steps.find(s => s.step === FTUE_DONE);
  // Bước sau một bước 0 người có dropFromPrev 0 (server không chia cho 0), nên lấy max là đủ.
  const worst = data.steps.reduce<FtueFunnel['steps'][number] | null>((w, s) => (s.dropFromPrev > (w?.dropFromPrev ?? 0) ? s : w), null);
  return (
    <>
      <div className="fn-tiles">
        <Tile k="Người mới" v={fmt(data.newPlayers)} s={`Tạo tài khoản trong ${data.days} ngày`} />
        <Tile k="Xong tutorial" v={`${fmt(last?.pctOfStart ?? 0, 1)}%`} s={`${fmt(last?.players ?? 0)} người`} />
        {worst && <Tile k="Rơi nhiều nhất" v={`${fmt(worst.dropFromPrev, 1)}%`} s={stepName(worst.step)} />}
      </div>
      {data.newPlayers === 0 ? <p className="fn-empty">Chưa có người mới trong khoảng này.</p> : (
        <HBarChart
          title="Số người tới mỗi bước"
          max={data.newPlayers}
          bars={data.steps.map(s => ({
            label: stepName(s.step),
            value: s.players,
            text: `${fmt(s.players)} (${fmt(s.pctOfStart, 1)}%)`,
            tip: [
              ['Người tới', fmt(s.players)],
              ['So với người mới', `${fmt(s.pctOfStart, 1)}%`],
              ['Rơi so với bước trước', `${fmt(s.dropFromPrev, 1)}%`],
              ['Thời gian tới bước', s.avgMinutes === null ? 'chưa có' : `${fmt(s.avgMinutes, 1)} phút`]
            ]
          }))}
        />
      )}
      <div className="fn-card">
        <h3>Bảng chi tiết</h3>
        <NumTable
          columns={['Bước', 'Mã', 'Người tới', 'So với người mới (%)', 'Rơi so với bước trước (%)', 'Phút trung bình từ lúc tạo']}
          rows={data.steps.map(s => [stepName(s.step), s.step, s.players, s.pctOfStart, s.dropFromPrev, s.avgMinutes ?? '-'])}
        />
      </div>
    </>
  );
}

function RetentionView({ data }: { data: RetentionFunnel }) {
  const heat = (v: number) => {
    const a = Math.min(1, v / 60);
    return { background: `rgba(var(--fn-heat), ${(0.08 + a * 0.8).toFixed(2)})`, color: a > 0.55 ? 'var(--fn-heat-ink)' : 'var(--fn-text)' };
  };
  const total = data.cohorts.reduce((s, c) => s + c.size, 0);
  return (
    <>
      <div className="fn-tiles">
        <Tile k="Người mới" v={fmt(total)} s={`${data.cohorts.length} cohort`} />
        {data.offsets.map((o, i) => (
          <Tile key={o} k={`Giữ chân D${o}`} v={data.average[i] === null ? 'chưa đủ' : `${fmt(data.average[i]!, 1)}%`}
            s={`Trên ${fmt(data.averageBase[i] ?? 0)} người đã qua ngày ${o}`} />
        ))}
      </div>
      <div className="fn-card">
        <h3>Cohort theo ngày tạo tài khoản</h3>
        {data.cohorts.length === 0 ? <p className="fn-empty">Chưa có dữ liệu.</p> : (
          <div className="fn-tablewrap">
            <table className="fn-heat">
              <thead><tr><th>Ngày tạo</th><th className="n">Người</th>{data.offsets.map(o => <th key={o} style={{ textAlign: 'center' }}>D{o}</th>)}</tr></thead>
              <tbody>
                {[...data.cohorts].reverse().map(c => (
                  <tr key={c.day}>
                    <td>{c.day}</td>
                    <td className="n">{fmt(c.size)}</td>
                    {c.retained.map((v, i) => v === null
                      ? <td key={i} className="cell na">-</td>
                      : <td key={i} className="cell" style={heat(v)} title={`${c.day}, D${data.offsets[i]}: ${fmt(v, 1)}%`}>{fmt(v, 1)}%</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

function SessionView({ data }: { data: SessionFunnel }) {
  const days = data.daily.map(d => d.day);
  return (
    <>
      <div className="fn-tiles">
        <Tile k="Số phiên" v={fmt(data.overall.sessions)} s={`${data.days} ngày`} />
        <Tile k="Trung vị" v={dur(data.overall.median)} />
        <Tile k="P90" v={dur(data.overall.p90)} s="9 trên 10 phiên ngắn hơn" />
        <Tile k="Trung bình" v={dur(data.overall.mean)} />
      </div>
      <LineChart title="Độ dài phiên theo ngày (phút)" days={days} unit={v => fmt(v, 1)}
        lines={[{ name: 'Trung vị', values: data.daily.map(d => d.median / 60) }, { name: 'P90', values: data.daily.map(d => d.p90 / 60) }]} />
      <LineChart title="Số phiên" days={days} unit={v => fmt(v)} lines={[{ name: 'Số phiên', values: data.daily.map(d => d.sessions) }]} />
      <div className="fn-card">
        <h3>Theo nền tảng</h3>
        {data.byPlatform.length === 0 ? <p className="fn-empty">Chưa có dữ liệu.</p> : (
          <NumTable columns={['Nền tảng', 'Số phiên', 'Trung vị (giây)', 'P90 (giây)']}
            rows={data.byPlatform.map(p => [p.platform, p.sessions, p.median, p.p90])} />
        )}
      </div>
    </>
  );
}

function WatchFullView({ data }: { data: WatchFullFunnel }) {
  const full = data.modes.reduce((s, m) => s + m.full, 0);
  const skip = data.modes.reduce((s, m) => s + m.skip, 0);
  return (
    <>
      <div className="fn-tiles">
        <Tile k="Tỷ lệ xem hết" v={`${fmt(full + skip > 0 ? (full / (full + skip)) * 100 : 0, 1)}%`} s={`${fmt(full)} trên ${fmt(full + skip)} trận`} />
        <Tile k="Bỏ qua" v={fmt(skip)} />
      </div>
      {data.modes.length === 0 ? <p className="fn-empty">Chưa có dữ liệu.</p> : (
        <HBarChart title="Tỷ lệ xem hết theo chế độ (%)" max={100}
          bars={data.modes.map(m => ({
            label: m.mode,
            value: m.rate,
            text: `${fmt(m.rate, 1)}%`,
            tip: [['Xem hết', fmt(m.full)], ['Bỏ qua', fmt(m.skip)], ['Tỷ lệ xem hết', `${fmt(m.rate, 1)}%`], ['Phần thời lượng đã xem', `${fmt(m.watchedPct, 1)}%`]]
          }))} />
      )}
      <LineChart title="Tỷ lệ xem hết theo ngày (%)" days={data.daily.map(d => d.day)} unit={v => fmt(v, 1)}
        lines={[{ name: 'Tỷ lệ xem hết (%)', values: data.daily.map(d => d.rate) }]} />
      <div className="fn-card">
        <h3>Bảng chi tiết</h3>
        <NumTable columns={['Chế độ', 'Xem hết', 'Bỏ qua', 'Tỷ lệ xem hết (%)', 'Phần thời lượng đã xem (%)']}
          rows={data.modes.map(m => [m.mode, m.full, m.skip, m.rate, m.watchedPct])} />
      </div>
    </>
  );
}

// Dữ liệu mẫu (admin ?mock=1)

function sampleFunnel(id: FunnelId, days: number, variant: string | null): FunnelResponse {
  const today = Math.floor(Date.now() / 86_400_000);
  const dayList = Array.from({ length: days }, (_, i) => new Date((today - (days - 1 - i)) * 86_400_000).toISOString().slice(0, 10));
  let seed = id.length * 131 + days * 7 + (variant?.length ?? 0) * 13;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const shift = variant && !variant.endsWith('=control') ? 1.06 : 1;
  const base = { days, variant, source: id === 'ftue' || id === 'retention' ? 'd1' as const : 'analytics' as const };
  switch (id) {
    case 'ftue': {
      const newPlayers = Math.round(days * 310 * (variant ? 0.5 : 1));
      const keep = [0.97, 0.93, 0.88, 0.96, 0.9, 0.95, 0.97, 0.98, 0.92, 0.94, 0.9];
      let v = newPlayers, prev = newPlayers, minutes = 0.3;
      const steps = [...FTUE_STEPS, FTUE_DONE].map((step, i) => {
        v = Math.round(v * Math.min(1, keep[i]! * shift * (0.99 + rnd() * 0.02)));
        minutes += 0.4 + rnd() * 1.6;
        const row = { step, players: v, pctOfStart: Math.round((v / newPlayers) * 1000) / 10, dropFromPrev: Math.round((1 - v / prev) * 1000) / 10, avgMinutes: Math.round(minutes * 10) / 10 };
        prev = v;
        return row;
      });
      return { id, ...base, newPlayers, steps };
    }
    case 'retention': {
      const offsets = [...RETENTION_OFFSETS];
      const target = [38, 22, 13].map(t => t * shift);
      const cohorts = dayList.map((day, i) => {
        const age = days - 1 - i;
        const size = Math.round(260 + rnd() * 120);
        return { day, size, retained: offsets.map((o, k) => (o > age ? null : Math.round((target[k]! + (rnd() - 0.5) * 6) * 10) / 10)) };
      });
      const average = offsets.map((o, k) => {
        const ok = cohorts.filter((_, i) => days - 1 - i > o);
        const base2 = ok.reduce((s, c) => s + c.size, 0);
        return base2 > 0 ? Math.round((ok.reduce((s, c) => s + c.size * (c.retained[k] ?? 0), 0) / base2) * 10) / 10 : null;
      });
      const averageBase = offsets.map(o => cohorts.filter((_, i) => days - 1 - i > o).reduce((s, c) => s + c.size, 0));
      return { id, ...base, offsets, cohorts, average, averageBase };
    }
    case 'session': {
      const daily = dayList.map(day => {
        const med = Math.round((330 + (rnd() - 0.5) * 80) * shift);
        return { day, sessions: Math.round(4200 + rnd() * 900), median: med, p90: Math.round(med * (3.4 + rnd() * 0.6)) };
      });
      const sessions = daily.reduce((s, d) => s + d.sessions, 0);
      return {
        id, ...base, daily,
        overall: { sessions, median: 335, p90: 1210, mean: 548 },
        byPlatform: [
          { platform: 'web', sessions: Math.round(sessions * 0.62), median: 300, p90: 1100 },
          { platform: 'android', sessions: Math.round(sessions * 0.3), median: 390, p90: 1380 },
          { platform: 'ios', sessions: Math.round(sessions * 0.08), median: 410, p90: 1420 }
        ]
      };
    }
    case 'watch_full': {
      const modes = [['campaign', 0.22], ['tower', 0.2], ['gate', 0.41], ['arena', 0.68], ['boss', 0.83]].map(([mode, r]) => {
        const total = Math.round(3000 + rnd() * 9000);
        const full = Math.round(total * (r as number) * shift);
        return { mode: mode as string, full, skip: total - full, rate: Math.round((full / total) * 1000) / 10, watchedPct: Math.round(((full + (total - full) * 0.35) / total) * 1000) / 10 };
      }).sort((a, b) => b.full + b.skip - (a.full + a.skip));
      const daily = dayList.map(day => {
        const full = Math.round(2400 + rnd() * 500), skip = Math.round(5600 + rnd() * 900);
        return { day, full, skip, rate: Math.round((full / (full + skip)) * 1000) / 10 };
      });
      return { id, ...base, modes, daily };
    }
  }
}

const SAMPLE_VARIANTS = ['first_topup_price=cao', 'first_topup_price=control', 'tutorial=control', 'tutorial=ngan'];

// Trang

export function Funnels() {
  const [id, setId] = useState<FunnelId>('ftue');
  const [days, setDays] = useState(14);
  const [variant, setVariant] = useState('');
  const index = useLoad<FunnelIndexResponse>(
    () => (mockMode() ? Promise.resolve({ ids: FUNNELS.map(f => f.id), variants: SAMPLE_VARIANTS }) : adminGet<FunnelIndexResponse>('/v1/admin/funnels')),
    []
  );
  const load = useLoad<FunnelResponse>(
    () => (mockMode()
      ? Promise.resolve(sampleFunnel(id, days, variant || null))
      : adminGet<FunnelResponse>(`/v1/admin/funnels/${id}?days=${days}${variant ? `&variant=${encodeURIComponent(variant)}` : ''}`)),
    [id, days, variant]
  );
  const info = useMemo(() => FUNNELS.find(f => f.id === id)!, [id]);
  const data = load.data && load.data.id === id ? load.data : null;
  return (
    <section className="fn-root">
      <style>{STYLE}</style>
      <h2>Phễu</h2>
      <p className="fn-note">Phễu soft launch: tutorial, giữ chân, thời gian phiên, xem hết trận. Lọc theo nhóm thử nghiệm A/B để so hai biến thể.</p>
      <div className="fn-bar">
        <div className="fn-chips" role="group" aria-label="Phễu">
          {FUNNELS.map(f => (
            <button key={f.id} type="button" className="fn-chip" aria-pressed={f.id === id} onClick={() => setId(f.id)}>{f.name}</button>
          ))}
        </div>
        <div className="fn-filters">
          <label>
            Nhóm{' '}
            <select value={variant} onChange={e => setVariant(e.target.value)}>
              <option value="">Mọi người</option>
              {(index.data?.variants ?? []).map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
          <label>
            Khoảng{' '}
            <select value={days} onChange={e => setDays(Number(e.target.value))}>
              {DAY_OPTIONS.map(d => <option key={d} value={d}>{d} ngày</option>)}
            </select>
          </label>
          <button type="button" className="fn-btn" onClick={() => { index.reload(); load.reload(); }}>Tải lại</button>
        </div>
      </div>
      <p className="fn-note">{info.note}</p>
      {load.loading && !data ? <Spinner /> : null}
      <ErrorBox text={load.error} onRetry={load.reload} />
      {data?.id === 'ftue' && <FtueView data={data} />}
      {data?.id === 'retention' && <RetentionView data={data} />}
      {data?.id === 'session' && <SessionView data={data} />}
      {data?.id === 'watch_full' && <WatchFullView data={data} />}
    </section>
  );
}
