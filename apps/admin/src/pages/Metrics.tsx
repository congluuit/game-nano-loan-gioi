// Trang số liệu. Đọc GET /v1/admin/metrics/:query?days=N (MetricsResponse của
// @nxt/core net-admin.ts; truy vấn đặt sẵn ở apps/api/src/routes/admin-metrics.ts) rồi vẽ SVG tự viết, không thư viện.
// Quy tắc vẽ: một trục mỗi biểu đồ (chuỗi khác đơn vị, nhận ra qua phần trong ngoặc cuối tên, tách thành biểu đồ riêng),
// màu chuỗi theo thứ tự cố định (tối đa 3 mỗi biểu đồ), chữ dùng màu chữ không dùng màu chuỗi, rê chuột có đường dóng và
// hộp số, mỗi biểu đồ có bảng xem số. Chế độ ?mock=1 của admin dùng dữ liệu mẫu dựng tại đây cho từng truy vấn.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MetricsResponse, MetricsSeries } from '@nxt/core';
import { adminGet, mockMode } from '../api';
import { ErrorBox, Spinner, useLoad } from '../ui';

const QUERIES = [
  { id: 'dau', name: 'Người chơi hằng ngày', note: 'Mỗi người tính một lần mỗi ngày (UTC), lúc mở game hoặc chạy lệnh đầu tiên.' },
  { id: 'session', name: 'Phiên chơi', note: 'Độ dài phiên là thời gian trang hiện, game gửi lúc ẩn trang.' },
  { id: 'stage_funnel', name: 'Phễu ải', note: 'Số người qua mỗi ải lần đầu trong khoảng ngày đã chọn.' },
  { id: 'gacha', name: 'Gacha', note: 'Tổng lượt quay và số SSR ra mỗi ngày, bảng chia theo banner.' },
  { id: 'skip_rate', name: 'Bỏ qua trận', note: 'Bỏ qua so với xem hết trận, chia theo chế độ.' },
  { id: 'clip', name: 'Xuất clip', note: 'Clip xuất ở Rạp chiếu, chia theo định dạng và đích.' },
  { id: 'purchase', name: 'Nạp', note: 'Doanh thu theo giá niêm yết và số người nạp lần đầu.' }
] as const;
type QueryId = (typeof QUERIES)[number]['id'];

const DAY_OPTIONS = [7, 14, 30, 90];

const STYLE = `
.mx-root {
  color-scheme: light;
  --mx-surface: var(--panel, #fcfcfb); --mx-text: var(--ink, #0b0b0b); --mx-text2: var(--muted, #52514e); --mx-muted: var(--muted, #8a8984);
  --mx-grid: #e6e5e1; --mx-axis: #c9c8c2; --mx-border: var(--line, #dedcd6);
  --mx-s1: #2a78d6; --mx-s2: #eb6834; --mx-s3: #1baf7a; --mx-seq: #2a78d6;
  --mx-tip: var(--panel, #ffffff); --mx-chip: var(--panel-2, #f1f0ec); --mx-chip-on: var(--accent, #0b0b0b); --mx-chip-on-text: var(--panel, #fcfcfb);
  font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--mx-text);
}
@media (prefers-color-scheme: dark) {
  :root:where(:not([data-theme="light"])) .mx-root {
    color-scheme: dark;
    --mx-surface: var(--panel, #1a1a19); --mx-text: var(--ink, #f0efec); --mx-text2: var(--muted, #c3c2b7); --mx-muted: var(--muted, #8f8e86);
    --mx-grid: #2a3735; --mx-axis: #4a5c57; --mx-border: var(--line, #34332f);
    --mx-s1: #3987e5; --mx-s2: #d95926; --mx-s3: #199e70; --mx-seq: #3987e5;
    --mx-tip: var(--panel-2, #242422); --mx-chip: var(--panel-2, #262624); --mx-chip-on: var(--accent, #f0efec); --mx-chip-on-text: var(--bg, #1a1a19);
  }
}
:root[data-theme="dark"] .mx-root {
  color-scheme: dark;
  --mx-surface: var(--panel, #1a1a19); --mx-text: var(--ink, #f0efec); --mx-text2: var(--muted, #c3c2b7); --mx-muted: var(--muted, #8f8e86);
  --mx-grid: #2a3735; --mx-axis: #4a5c57; --mx-border: var(--line, #34332f);
  --mx-s1: #3987e5; --mx-s2: #d95926; --mx-s3: #199e70; --mx-seq: #3987e5;
  --mx-tip: var(--panel-2, #242422); --mx-chip: var(--panel-2, #262624); --mx-chip-on: var(--accent, #f0efec); --mx-chip-on-text: var(--bg, #1a1a19);
}
.mx-root h2 { margin: 0 0 4px; font-size: 20px; }
.mx-root .mx-note { margin: 0 0 16px; color: var(--mx-text2); }
.mx-root .mx-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.mx-root .mx-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.mx-root .mx-chip { border: 1px solid var(--mx-border); background: var(--mx-chip); color: var(--mx-text); border-radius: 999px;
  padding: 5px 12px; font: inherit; cursor: pointer; }
.mx-root .mx-chip[aria-pressed="true"] { background: var(--mx-chip-on); color: var(--mx-chip-on-text); border-color: var(--mx-chip-on); }
.mx-root .mx-days { margin-left: auto; display: flex; gap: 6px; align-items: center; color: var(--mx-text2); }
.mx-root select, .mx-root .mx-btn { font: inherit; padding: 5px 10px; border-radius: 6px; border: 1px solid var(--mx-border);
  background: var(--mx-surface); color: var(--mx-text); cursor: pointer; }
.mx-root .mx-tiles { display: flex; flex-wrap: wrap; gap: 12px; margin: 4px 0 16px; }
.mx-root .mx-tile { background: var(--mx-surface); border: 1px solid var(--mx-border); border-radius: 10px; padding: 12px 16px; min-width: 160px; }
.mx-root .mx-tile .k { color: var(--mx-text2); font-size: 13px; }
.mx-root .mx-tile .v { font-size: 26px; font-weight: 600; font-variant-numeric: tabular-nums; }
.mx-root .mx-tile .s { color: var(--mx-muted); font-size: 12px; }
.mx-root .mx-card { background: var(--mx-surface); border: 1px solid var(--mx-border); border-radius: 10px; padding: 14px 16px 10px; margin-bottom: 16px; position: relative; }
.mx-root .mx-card h3 { margin: 0 0 6px; font-size: 15px; font-weight: 600; }
.mx-root .mx-legend { display: flex; flex-wrap: wrap; gap: 14px; color: var(--mx-text2); font-size: 13px; margin-bottom: 4px; }
.mx-root .mx-legend i { display: inline-block; width: 14px; height: 3px; border-radius: 2px; vertical-align: middle; margin-right: 6px; }
.mx-root svg { display: block; width: 100%; overflow: visible; }
.mx-root svg text { fill: var(--mx-muted); font-size: 11px; font-variant-numeric: tabular-nums; }
.mx-root svg .lbl { fill: var(--mx-text2); font-size: 12px; }
.mx-root .mx-tipbox { position: absolute; pointer-events: none; background: var(--mx-tip); border: 1px solid var(--mx-border);
  border-radius: 8px; padding: 8px 10px; font-size: 12px; box-shadow: 0 4px 14px rgba(0,0,0,.12); white-space: nowrap; z-index: 2; }
.mx-root .mx-tipbox b { display: block; margin-bottom: 2px; }
.mx-root .mx-tipbox .row { display: flex; gap: 10px; justify-content: space-between; color: var(--mx-text2); }
.mx-root .mx-tipbox .row span:last-child { color: var(--mx-text); font-variant-numeric: tabular-nums; }
.mx-root .mx-tipbox i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; }
.mx-root details { margin-top: 6px; color: var(--mx-text2); font-size: 13px; }
.mx-root summary { cursor: pointer; }
.mx-root table { border-collapse: collapse; width: 100%; font-size: 13px; margin-top: 6px; }
.mx-root th, .mx-root td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--mx-grid); }
.mx-root thead th { position: sticky; top: 0; background: var(--mx-surface); color: var(--mx-text2); font-weight: 600; }
.mx-root td.n, .mx-root th.n { text-align: right; font-variant-numeric: tabular-nums; }
.mx-root .mx-tablewrap { overflow-x: auto; max-height: 420px; overflow-y: auto; }
.mx-root .mx-empty { color: var(--mx-muted); padding: 24px 0; text-align: center; }
`;

const SERIES_VARS = ['var(--mx-s1)', 'var(--mx-s2)', 'var(--mx-s3)'];

// Định dạng

const fmt = (n: number, digits = 0) => n.toLocaleString('vi-VN', { maximumFractionDigits: digits });
/** Số gọn cho trục (1,2 N, 3,4 Tr). */
function short(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return `${fmt(n / 1e9, 1)} Tỷ`;
  if (a >= 1e6) return `${fmt(n / 1e6, 1)} Tr`;
  if (a >= 1e4) return `${fmt(n / 1e3, 0)} N`;
  return fmt(n, a < 10 ? 1 : 0);
}
const dayLabel = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
/** Đơn vị là phần trong ngoặc cuối tên chuỗi, không có là đếm. */
const unitOf = (name: string) => /\(([^)]+)\)\s*$/.exec(name)?.[1] ?? '';

/** Bước trục đẹp (1, 2, 5 x 10^k) cho tối đa khoảng 4 vạch. */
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

// Biểu đồ đường

function LineChart({ title, series }: { title: string; series: MetricsSeries[] }) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const H = 220, padL = 52, padR = 16, padT = 10, padB = 26;
  const days = series[0]?.points.map(p => p.day) ?? [];
  const n = days.length;
  const max = Math.max(0, ...series.flatMap(s => s.points.map(p => p.value)));
  const { top, step } = niceMax(max);
  const plotW = width - padL - padR, plotH = H - padT - padB;
  const x = (i: number) => padL + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => padT + plotH - (v / top) * plotH;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 56))));
  const unit = unitOf(series[0]?.name ?? '');
  const digits = unit ? 1 : 0;
  const tipLeft = hover === null ? 0 : Math.min(x(hover) + 12, width - 190);

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * plotW;
    setHover(Math.max(0, Math.min(n - 1, Math.round((px / plotW) * (n - 1)))));
  };

  return (
    <div className="mx-card" ref={wrap}>
      <h3>{title}</h3>
      {series.length > 1 && (
        <div className="mx-legend">
          {series.map((s, i) => (
            <span key={s.name}><i style={{ background: SERIES_VARS[i] }} />{s.name}</span>
          ))}
        </div>
      )}
      <svg viewBox={`0 0 ${width} ${H}`} height={H} role="img" aria-label={`${title}, ${n} ngày`}>
        {ticks.map(t => (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--mx-axis)' : 'var(--mx-grid)'} strokeWidth={1} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end">{short(t)}</text>
          </g>
        ))}
        {days.map((d, i) => (i % labelEvery === 0 || i === n - 1) && (i === n - 1 || n - 1 - i >= labelEvery / 2) ? (
          <text key={d} x={x(i)} y={H - 8} textAnchor={i === n - 1 && n > 1 ? 'end' : i === 0 ? 'start' : 'middle'}>{dayLabel(d)}</text>
        ) : null)}
        {series.map((s, si) => (
          <path key={s.name} fill="none" stroke={SERIES_VARS[si]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
            d={s.points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('')} />
        ))}
        {series.length > 1 && series.map((s, si) => {
          const last = s.points[n - 1];
          return last ? <circle key={s.name} cx={x(n - 1)} cy={y(last.value)} r={3.5} fill={SERIES_VARS[si]} stroke="var(--mx-surface)" strokeWidth={2} /> : null;
        })}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + plotH} stroke="var(--mx-axis)" strokeWidth={1} />
            {series.map((s, si) => (
              <circle key={s.name} cx={x(hover)} cy={y(s.points[hover]?.value ?? 0)} r={4.5} fill={SERIES_VARS[si]} stroke="var(--mx-surface)" strokeWidth={2} />
            ))}
          </g>
        )}
        <rect x={padL} y={padT} width={plotW} height={plotH} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
      </svg>
      {hover !== null && (
        <div className="mx-tipbox" style={{ left: tipLeft, top: 40 }}>
          <b>{days[hover]}</b>
          {series.map((s, si) => (
            <div className="row" key={s.name}>
              <span><i style={{ background: SERIES_VARS[si] }} />{s.name}</span>
              <span>{fmt(s.points[hover]?.value ?? 0, digits)}</span>
            </div>
          ))}
        </div>
      )}
      <details>
        <summary>Xem bảng số</summary>
        <div className="mx-tablewrap">
          <table>
            <thead><tr><th>Ngày</th>{series.map(s => <th key={s.name} className="n">{s.name}</th>)}</tr></thead>
            <tbody>
              {days.map((d, i) => (
                <tr key={d}><td>{d}</td>{series.map(s => <td key={s.name} className="n">{fmt(s.points[i]?.value ?? 0, digits)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

// Biểu đồ cột (phễu ải)

function ColumnChart({ title, labels, values, valueName }: { title: string; labels: string[]; values: number[]; valueName: string }) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const H = 220, padL = 52, padR = 16, padT = 10, padB = 26;
  const n = values.length;
  const { top, step } = niceMax(Math.max(0, ...values));
  const plotW = width - padL - padR, plotH = H - padT - padB;
  const slot = n > 0 ? plotW / n : plotW;
  const gap = slot > 6 ? 2 : 0;
  const bw = Math.max(1, slot - gap);
  const y = (v: number) => padT + plotH - (v / top) * plotH;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 40))));
  const r = Math.min(4, bw / 2);
  const bar = (i: number) => {
    const x0 = padL + i * slot + gap / 2, y0 = y(values[i]!), h = padT + plotH - y0;
    if (h <= 0) return '';
    const rr = Math.min(r, h);
    return `M${x0},${padT + plotH}V${y0 + rr}Q${x0},${y0} ${x0 + rr},${y0}H${x0 + bw - rr}Q${x0 + bw},${y0} ${x0 + bw},${y0 + rr}V${padT + plotH}Z`;
  };
  const tipLeft = hover === null ? 0 : Math.min(padL + hover * slot + slot / 2 + 12, width - 170);
  return (
    <div className="mx-card" ref={wrap}>
      <h3>{title}</h3>
      <svg viewBox={`0 0 ${width} ${H}`} height={H} role="img" aria-label={title}>
        {ticks.map(t => (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--mx-axis)' : 'var(--mx-grid)'} strokeWidth={1} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end">{short(t)}</text>
          </g>
        ))}
        {values.map((_, i) => (
          <path key={i} d={bar(i)} fill="var(--mx-seq)" opacity={hover === null || hover === i ? 1 : 0.55} />
        ))}
        {labels.map((l, i) => (i % labelEvery === 0 ? <text key={i} x={padL + i * slot + slot / 2} y={H - 8} textAnchor="middle">{l}</text> : null))}
        {values.map((_, i) => (
          <rect key={i} x={padL + i * slot} y={padT} width={slot} height={plotH} fill="transparent"
            onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} />
        ))}
      </svg>
      {hover !== null && (
        <div className="mx-tipbox" style={{ left: tipLeft, top: 40 }}>
          <b>Ải {labels[hover]}</b>
          <div className="row"><span>{valueName}</span><span>{fmt(values[hover] ?? 0)}</span></div>
          {values[0] ? <div className="row"><span>So với ải đầu</span><span>{fmt(((values[hover] ?? 0) / values[0]) * 100, 1)}%</span></div> : null}
        </div>
      )}
    </div>
  );
}

// Bảng

function DataTable({ table }: { table: NonNullable<MetricsResponse['table']> }) {
  return (
    <div className="mx-card">
      <h3>Bảng chi tiết</h3>
      {table.rows.length === 0 ? <p className="mx-empty">Chưa có dữ liệu.</p> : (
        <div className="mx-tablewrap">
          <table>
            <thead><tr>{table.columns.map((c, i) => <th key={c} className={typeof table.rows[0]?.[i] === 'number' ? 'n' : ''}>{c}</th>)}</tr></thead>
            <tbody>
              {table.rows.map((r, ri) => (
                <tr key={ri}>{r.map((v, i) => <td key={i} className={typeof v === 'number' ? 'n' : ''}>{typeof v === 'number' ? fmt(v, 2) : v}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// Ô số tóm tắt

function Tiles({ series }: { series: MetricsSeries[] }) {
  return (
    <div className="mx-tiles">
      {series.map(s => {
        const vals = s.points.map(p => p.value);
        const last = vals[vals.length - 1] ?? 0;
        const isRate = unitOf(s.name) !== '' && unitOf(s.name) !== 'VND';
        const agg = isRate ? vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length) : vals.reduce((a, b) => a + b, 0);
        return (
          <div className="mx-tile" key={s.name}>
            <div className="k">{s.name}</div>
            <div className="v">{fmt(last, isRate ? 1 : 0)}</div>
            <div className="s">Hôm nay. {isRate ? 'Trung bình' : 'Tổng'} cả khoảng: {fmt(agg, isRate ? 1 : 0)}</div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Nhóm chuỗi theo đơn vị: mỗi đơn vị một biểu đồ (không bao giờ hai trục). Cùng đơn vị mà đỉnh chênh hơn 10 lần (lượt
 * quay và SSR) cũng tách, kẻo chuỗi nhỏ dẹt sát đáy.
 */
function groupByUnit(series: MetricsSeries[]): Array<{ unit: string; series: MetricsSeries[] }> {
  const out: Array<{ unit: string; series: MetricsSeries[] }> = [];
  const peak = (s: MetricsSeries) => Math.max(1e-9, ...s.points.map(p => p.value));
  for (const s of series) {
    const u = unitOf(s.name);
    const g = out.find(x => x.unit === u && x.series.every(o => Math.max(peak(o), peak(s)) / Math.min(peak(o), peak(s)) <= 10));
    if (g && g.series.length < SERIES_VARS.length) g.series.push(s);
    else out.push({ unit: u, series: [s] });
  }
  return out;
}

function MetricsView({ data, query }: { data: MetricsResponse; query: QueryId }) {
  const groups = groupByUnit(data.series);
  const funnel = query === 'stage_funnel' && data.table ? data.table : null;
  return (
    <>
      {data.series.length > 0 && <Tiles series={data.series} />}
      {groups.map(g => (
        <LineChart key={g.unit + g.series[0]!.name} title={g.series.length === 1 ? g.series[0]!.name : g.series.map(s => s.name).join(' và ')} series={g.series} />
      ))}
      {funnel && funnel.rows.length > 0 && (
        <ColumnChart title="Người qua lần đầu theo ải" valueName="Người qua" labels={funnel.rows.map(r => String(r[0]))} values={funnel.rows.map(r => Number(r[1]) || 0)} />
      )}
      {data.table && <DataTable table={data.table} />}
      {data.series.length === 0 && !data.table && <p className="mx-empty">Chưa có dữ liệu.</p>}
    </>
  );
}

// Dữ liệu mẫu (admin ?mock=1)

function sampleMetrics(query: QueryId, days: number): MetricsResponse {
  const today = Math.floor(Date.now() / 86_400_000);
  const dayList = Array.from({ length: days }, (_, i) => new Date((today - (days - 1 - i)) * 86_400_000).toISOString().slice(0, 10));
  let seed = query.length * 97 + days;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const wave = (base: number, amp: number, trend = 0, d = 0) =>
    dayList.map((day, i) => ({ day, value: Math.max(0, Math.round((base + amp * Math.sin(i / 1.6) + trend * i + (rnd() - 0.5) * amp) * 10 ** d) / 10 ** d) }));
  const s = (name: string, points: MetricsSeries['points']): MetricsSeries => ({ name, points });
  switch (query) {
    case 'dau': return { query, days, series: [s('Người chơi hoạt động', wave(1850, 160, 14)), s('Người mới', wave(320, 60, 2))] };
    case 'session': return { query, days, series: [s('Số phiên', wave(5200, 420, 30)), s('Phiên trung bình (phút)', wave(11.5, 1.2, 0.02, 1))] };
    case 'stage_funnel': {
      let v = 2400;
      const rows: Array<Array<string | number>> = [];
      for (let st = 1; st <= 40; st++) {
        rows.push([st, Math.round(v), Math.round((v / 2400) * 1000) / 10]);
        v *= st % 10 === 0 ? 0.82 : 0.975 - rnd() * 0.01;
      }
      return { query, days, series: [], table: { columns: ['Ải', 'Người qua lần đầu', 'So với ải đầu (%)'], rows } };
    }
    case 'gacha': return {
      query, days, series: [s('Lượt quay', wave(9400, 1500, 40)), s('SSR', wave(190, 40, 1))],
      table: { columns: ['Banner', 'Lượt quay', 'SSR', 'Tỉ lệ SSR (%)'], rows: [['thuong', 98200, 1890, 1.92], ['gioi_han_trieu_van', 41500, 902, 2.17], ['phe_ngo', 12800, 251, 1.96]] }
    };
    case 'skip_rate': {
      const skip = wave(14200, 900, 25), full = wave(6100, 500, -10);
      const rate = skip.map((p, i) => ({ day: p.day, value: Math.round((p.value / (p.value + full[i]!.value)) * 1000) / 10 }));
      return {
        query, days, series: [s('Bỏ qua', skip), s('Xem hết', full), s('Tỉ lệ bỏ qua (%)', rate)],
        table: { columns: ['Chế độ', 'Bỏ qua', 'Xem hết', 'Tỉ lệ bỏ qua (%)'], rows: [['campaign', 152000, 41000, 78.8], ['tower', 38000, 9100, 80.7], ['arena', 6100, 12800, 32.3], ['boss', 2100, 9800, 17.6]] }
      };
    }
    case 'clip': return {
      query, days, series: [s('Clip xuất', wave(140, 35, 2))],
      table: { columns: ['Định dạng', 'Đích', 'Số clip', 'Độ dài trung bình (giây)'], rows: [['webm', 'share', 1240, 14.2], ['webm', 'save', 610, 18.9], ['gif', 'share', 380, 6.1]] }
    };
    case 'purchase': return { query, days, series: [s('Doanh thu (VND)', wave(8_400_000, 2_100_000, 60_000)), s('Người nạp lần đầu', wave(42, 9, 0.4))] };
  }
}

// Trang

export function Metrics() {
  const [query, setQuery] = useState<QueryId>('dau');
  const [days, setDays] = useState(14);
  const load = useLoad<MetricsResponse>(
    () => (mockMode() ? Promise.resolve(sampleMetrics(query, days)) : adminGet<MetricsResponse>(`/v1/admin/metrics/${query}?days=${days}`)),
    [query, days]
  );
  const info = useMemo(() => QUERIES.find(q => q.id === query)!, [query]);
  return (
    <section className="mx-root">
      <style>{STYLE}</style>
      <h2>Số liệu</h2>
      <p className="mx-note">Từ Workers Analytics Engine, theo ngày UTC. Số đã nhân hệ số lấy mẫu nên có thể lệch nhẹ khi đông người.</p>
      <div className="mx-bar">
        <div className="mx-chips" role="group" aria-label="Truy vấn">
          {QUERIES.map(q => (
            <button key={q.id} type="button" className="mx-chip" aria-pressed={q.id === query} onClick={() => setQuery(q.id)}>{q.name}</button>
          ))}
        </div>
        <label className="mx-days">
          Khoảng
          <select value={days} onChange={e => setDays(Number(e.target.value))}>
            {DAY_OPTIONS.map(d => <option key={d} value={d}>{d} ngày</option>)}
          </select>
          <button type="button" className="mx-btn" onClick={load.reload}>Tải lại</button>
        </label>
      </div>
      <p className="mx-note">{info.note}</p>
      {load.loading && !load.data ? <Spinner /> : null}
      <ErrorBox text={load.error} onRetry={load.reload} />
      {load.data && load.data.query === query && <MetricsView data={load.data} query={query} />}
    </section>
  );
}
