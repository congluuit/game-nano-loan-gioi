// Cột, chip và dòng chi tiết của bảng chỉ số trận (BattleStats.tsx, BattleStatsDetail.tsx). Số liệu ở battle/stats.ts.
// Mỗi số liệu (Metric) có id để xếp hạng, nhãn, icon (hình trong sheet trạng thái, có thể kèm mũi tên lên, xuống) hoặc chấm màu,
// cách lấy số từ một hàng và cách viết số ngắn trên chip.
import { STAT_NAMES } from '@nxt/data';
import type { StatKey } from '@nxt/sim';
import { BAD_KINDS, CC_KINDS, GOOD_KINDS, STAT_KEYS } from '../../battle/stats';
import type { Agg, BadKind, CcKind, GoodKind, UnitStat } from '../../battle/stats';
import type { SheetId } from '../../battle/statusSheet';
import { fmt } from './kit';

export type Tab = 'dmg' | 'sup' | 'cc';

/** Icon của một số liệu: hình sheet (kèm mũi tên) hoặc chấm màu (lớp bst-dot). */
export type Glyph = { id: SheetId; arrow?: 'up' | 'down' } | { dot: string };

export interface Metric {
  id: string;
  label: string;
  glyph: Glyph;
  get: (r: UnitStat) => number;
  /** Chữ số ngắn trên chip và cột. */
  text: (v: number) => string;
  /** Chữ trên chip khi cần hơn một số (tăng giảm chỉ số: mạnh nhất một lần và số lần). */
  chip?: (r: UnitStat) => string;
  /** Lớp thanh khi làm cột. */
  bar?: string;
}

export const CC_LABEL: Record<CcKind, string> = { stun: 'Choáng', silence: 'Câm lặng', charm: 'Mê hoặc', taunt: 'Khiêu khích' };
export const GOOD_LABEL: Record<GoodKind, string> = {
  immune: 'Miễn thương', reflect: 'Phản đòn', reduce: 'Giảm thương', stealth: 'Ẩn thân', ccImmune: 'Miễn khống chế',
  empower: 'Cường hóa', lifesteal: 'Hút máu'
};
export const BAD_LABEL: Record<BadKind, string> = { slow: 'Chậm', burn: 'Thiêu', poison: 'Trúng độc', mark: 'Ghi tên' };
/** Trạng thái có value là phần trăm đáng ghi (mạnh nhất bao nhiêu). */
export const PCT_STATUS = new Set<string>(['reflect', 'reduce', 'lifesteal', 'slow', 'mark']);

/** Số kiểu Việt, tối đa một chữ số lẻ. */
export const dec = (v: number) => (Math.round(v * 10) / 10).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
export const secText = (v: number) => `${dec(v)} giây`;
/** 0,2 thành 20%. */
export const pctText = (v: number) => `${dec(v * 100)}%`;
export const timesText = (v: number) => `${fmt(v)} lần`;

const aggTotal = (a?: Agg) => a?.total ?? 0;
const aggN = (a?: Agg) => a?.n ?? 0;

const COL: Record<string, Metric> = {
  dealt: { id: 'dealt', label: 'Gây ra', glyph: { dot: 'is-dealt' }, get: r => r.dealt, text: fmt, bar: 'bar-enemy' },
  taken: { id: 'taken', label: 'Nhận', glyph: { dot: 'is-taken' }, get: r => r.taken, text: fmt, bar: 'bar-gold' },
  healed: { id: 'healed', label: 'Hồi máu', glyph: { dot: 'is-healed' }, get: r => r.healed, text: fmt, bar: 'bar-ngoc' },
  shield: { id: 'shield', label: 'Khiên', glyph: { dot: 'is-shield' }, get: r => r.shielded, text: fmt, bar: 'bar-shield' },
  buffs: { id: 'buffs', label: 'Tăng cường', glyph: { dot: 'is-buff' }, get: r => r.buffs, text: timesText, bar: 'bar-gold' },
  cc: { id: 'cc', label: 'Khống chế', glyph: { dot: 'is-cc' }, get: r => r.cc, text: secText, bar: 'bar-cc' },
  debuffs: { id: 'debuffs', label: 'Suy yếu', glyph: { dot: 'is-dealt' }, get: r => r.debuffs, text: timesText, bar: 'bar-enemy' },
  ccTaken: { id: 'ccTaken', label: 'Bị khống chế', glyph: { dot: 'is-taken' }, get: r => r.ccTaken, text: secText, bar: 'bar-gold' }
};

/** "+20% x12": mạnh nhất một lần và số lần (xếp hạng vẫn theo tổng). */
const aggChip = (sign: string, a?: Agg) => (a ? `${sign}${pctText(a.max)} x${a.n}` : '');

const statUp = (k: StatKey): Metric => ({
  id: `up_${k}`, label: `Tăng ${STAT_NAMES[k]}`, glyph: { id: k as SheetId, arrow: 'up' },
  get: r => aggTotal(r.fx.statUp[k]), text: v => `+${pctText(v)}`, chip: r => aggChip('+', r.fx.statUp[k])
});
const statDown = (k: StatKey): Metric => ({
  id: `dn_${k}`, label: `Giảm ${STAT_NAMES[k]}`, glyph: { id: k as SheetId, arrow: 'down' },
  get: r => aggTotal(r.fx.statDown[k]), text: v => `-${pctText(v)}`, chip: r => aggChip('-', r.fx.statDown[k])
});

/** Cột và chip của từng tab. Cột đầu là thứ tự mặc định. */
export const TABS: Record<Tab, { label: string; cols: Metric[]; chips: Metric[] }> = {
  dmg: {
    label: 'Sát thương',
    cols: [COL.dealt!, COL.taken!, COL.healed!],
    chips: [
      { id: 'crit', label: 'Bạo kích', glyph: { id: 'crit' }, get: r => r.crits, text: v => `${fmt(v)} đòn` },
      { id: 'dodge', label: 'Né', glyph: { id: 'dodge' }, get: r => r.dodges, text: v => `${fmt(v)} đòn` },
      { id: 'dot_burn', label: 'Thiêu', glyph: { id: 'burn' }, get: r => r.fx.dotOut.burn, text: fmt },
      { id: 'dot_poison', label: 'Độc', glyph: { id: 'poison' }, get: r => r.fx.dotOut.poison, text: fmt }
    ]
  },
  sup: {
    label: 'Hỗ trợ',
    cols: [COL.healed!, COL.shield!, COL.buffs!],
    chips: [
      ...STAT_KEYS.map(statUp),
      ...GOOD_KINDS.map((k): Metric => ({
        id: k, label: GOOD_LABEL[k], glyph: { id: k as SheetId }, get: r => aggN(r.fx.goodOut[k]), text: timesText
      }))
    ]
  },
  cc: {
    label: 'Khống chế',
    cols: [COL.cc!, COL.debuffs!, COL.ccTaken!],
    chips: [
      ...CC_KINDS.map((k): Metric => ({ id: k, label: CC_LABEL[k], glyph: { id: k }, get: r => r.fx.ccOut[k] ?? 0, text: secText })),
      ...STAT_KEYS.map(statDown),
      ...(['slow', 'mark'] as const).map((k): Metric => ({
        id: k, label: BAD_LABEL[k], glyph: { id: k }, get: r => aggN(r.fx.badOut[k]), text: timesText
      }))
    ]
  }
};

export const TAB_ORDER: Tab[] = ['dmg', 'sup', 'cc'];

/** Một dòng của bảng chi tiết từng tướng. */
export interface DetailLine { glyph?: Glyph; label: string; value: string }

function aggLine(glyph: Glyph, label: string, a: Agg | undefined, opts: { pct?: boolean; sign?: string }): DetailLine | null {
  if (!a || a.n === 0) return null;
  const parts = [`${a.n} lần`];
  if (opts.pct) {
    const sign = opts.sign ?? '';
    const lo = pctText(a.min), hi = pctText(a.max);
    parts.push(lo === hi ? `mỗi lần ${sign}${hi}` : `mỗi lần ${sign}${lo} tới ${sign}${hi}`);
  }
  if (a.sec > 0) parts.push(`giữ ${secText(a.sec / a.n)}`);
  return { glyph, label, value: parts.join(', ') };
}

const numLine = (glyph: Glyph | undefined, label: string, v: number, text: (v: number) => string = fmt): DetailLine | null =>
  v > 0 ? { glyph, label, value: text(v) } : null;

/** Ba phần của bảng chi tiết: cho đồng đội, lên đối thủ, nhận vào. Chỉ dòng có số. */
export function detailOf(r: UnitStat): Array<{ title: string; lines: DetailLine[] }> {
  const f = r.fx;
  const keep = (xs: Array<DetailLine | null>) => xs.filter((x): x is DetailLine => !!x);
  const team = keep([
    numLine({ dot: 'is-healed' }, 'Hồi máu', r.healed),
    numLine({ id: 'shield' }, 'Khiên tạo ra', f.shieldOut),
    ...STAT_KEYS.map(k => aggLine({ id: k as SheetId, arrow: 'up' }, `Tăng ${STAT_NAMES[k]}`, f.statUp[k], { pct: true, sign: '+' })),
    ...GOOD_KINDS.map(k => aggLine({ id: k as SheetId }, GOOD_LABEL[k], f.goodOut[k], { pct: PCT_STATUS.has(k) })),
    numLine({ id: 'rageGain', arrow: 'up' }, 'Tiếp nộ cho đồng đội', f.rageOut),
    numLine(undefined, 'Gỡ hiệu ứng xấu', f.cleanse, timesText)
  ]);
  const foe = keep([
    numLine({ dot: 'is-dealt' }, 'Sát thương gây ra', r.dealt),
    numLine({ id: 'crit' }, 'Bạo kích', f.crits, v => `${fmt(v)} đòn`),
    ...CC_KINDS.map(k => numLine({ id: k }, CC_LABEL[k], f.ccOut[k] ?? 0, secText)),
    ...STAT_KEYS.map(k => aggLine({ id: k as SheetId, arrow: 'down' }, `Giảm ${STAT_NAMES[k]}`, f.statDown[k], { pct: true, sign: '-' })),
    ...BAD_KINDS.map(k => aggLine({ id: k }, BAD_LABEL[k], f.badOut[k], { pct: PCT_STATUS.has(k) })),
    numLine({ id: 'burn' }, 'Sát thương thiêu', f.dotOut.burn),
    numLine({ id: 'poison' }, 'Sát thương độc', f.dotOut.poison),
    numLine({ id: 'rageGain', arrow: 'down' }, 'Hút nộ của địch', f.drainOut),
    numLine(undefined, 'Gỡ hiệu ứng tốt của địch', f.strip, timesText)
  ]);
  const got = keep([
    numLine({ dot: 'is-taken' }, 'Sát thương nhận', r.taken),
    numLine({ dot: 'is-healed' }, 'Được hồi máu', f.healIn),
    numLine({ id: 'shield' }, 'Được khiên', f.shieldIn),
    numLine({ id: 'shield' }, 'Khiên đã đỡ', f.absorbed),
    numLine({ id: 'dodge' }, 'Né', f.dodges, v => `${fmt(v)} đòn`),
    ...CC_KINDS.map(k => numLine({ id: k }, `Bị ${CC_LABEL[k].toLowerCase()}`, f.ccIn[k] ?? 0, secText)),
    ...STAT_KEYS.map(k => aggLine({ id: k as SheetId, arrow: 'up' }, `Được tăng ${STAT_NAMES[k]}`, f.gotUp[k], { pct: true, sign: '+' })),
    ...STAT_KEYS.map(k => aggLine({ id: k as SheetId, arrow: 'down' }, `Bị giảm ${STAT_NAMES[k]}`, f.gotDown[k], { pct: true, sign: '-' })),
    ...GOOD_KINDS.map(k => aggLine({ id: k as SheetId }, `Được ${GOOD_LABEL[k].toLowerCase()}`, f.goodIn[k], {})),
    ...BAD_KINDS.map(k => aggLine({ id: k }, `Bị ${BAD_LABEL[k].toLowerCase()}`, f.badIn[k], {})),
    numLine({ id: 'burn' }, 'Mất máu vì thiêu', f.dotIn.burn),
    numLine({ id: 'poison' }, 'Mất máu vì độc', f.dotIn.poison)
  ]);
  return [
    { title: 'Cho đồng đội', lines: team },
    { title: 'Lên đối thủ', lines: foe },
    { title: 'Nhận vào', lines: got }
  ];
}
