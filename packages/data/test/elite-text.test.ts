// Chữ Phó bản Tinh Anh (text/elite.vi.json): tên chương bản khó, tên và mẫu câu 10 luật biến đổi, điều kiện sao, câu màn
// kết quả. Luật viết
import { describe, expect, it } from 'vitest';
import { MODIFIER_KINDS } from '@nxt/sim';
import type { Modifier } from '@nxt/sim';
import { CHAPTERS, eliteData, eliteStarText, eliteTextOf, modifierText } from '../src';
import type { EliteStarCond } from '../src';
import eliteTextJson from '../src/text/elite.vi.json';

const len = (s: string): number => [...s.normalize('NFC')].length;
/** Gạch dài, "--", emoji và ký hiệu trang trí hay gặp (mũi tên, chấm tròn, sao, dấu tích). */
const BAD = /[–—]|--|\p{Extended_Pictographic}|[←-⇿•■-◿☀-➿⬀-⯿]/u;

function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) for (const v of x) strings(v, out);
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (k !== '$comment') strings(v, out);
  return out;
}

const filled = (s: string | undefined): boolean => !!s && s.trim() !== '';

/** Mọi luật trong elite.json cộng một mẫu mỗi loại, đủ hai chiều mạnh, yếu và hai cách ghi side. */
const SAMPLES: Modifier[] = [
  ...eliteData.chapters.flatMap(c => [...c.modifiers, ...c.stages.flatMap(s => s.modifiers ?? [])]),
  { kind: 'stat', side: 0, stat: 'atk', value: 0.2 },
  { kind: 'stat', side: 1, stat: 'def', value: -0.3 },
  { kind: 'stat', side: 1, stat: 'crit', value: 0.15 },
  { kind: 'stat', side: 0, stat: 'rageGain', value: 5 },
  { kind: 'noHeal' },
  { kind: 'ragePulse', side: 0, every: 10, value: 10 },
  { kind: 'slowZone', x: 0, y: 0, r: 120, pct: 0.4 },
  { kind: 'rowSlow', side: 1, row: 0, pct: 0.25 },
  { kind: 'ultPower', side: 1, pct: 0.5 },
  { kind: 'ultPower', side: 0, pct: -0.3 },
  { kind: 'thorns', side: 0, pct: 0.2 },
  { kind: 'escalate', side: 0, every: 8, stat: 'spd', value: -0.05 },
  { kind: 'hazard', every: 8, pct: 0.05 },
  { kind: 'hazard', side: 1, every: 6, pct: 0.04 },
  { kind: 'ultLock', side: 1, until: 15 }
];

describe('Chữ Phó bản Tinh Anh', () => {
  const t = eliteTextOf();

  it('có tên, tagline tối đa 72 ký tự', () => {
    expect(filled(t.name)).toBe(true);
    expect(filled(t.tagline)).toBe(true);
    expect(len(t.tagline)).toBeLessThanOrEqual(72);
  });

  it('đủ 15 chương: tên tối đa 30 ký tự, khác tên chương gốc, không trùng; câu đùa tối đa 72 ký tự', () => {
    // Mùa 2 con-lai: Tinh Anh có đủ 15 chương.
    const S1 = CHAPTERS;
    expect(Object.keys(t.chapters).sort()).toEqual(S1.map(c => String(c.id)).sort());
    for (const c of S1) {
      const x = t.chapters[String(c.id)]!;
      expect(filled(x.name), `chương ${c.id}`).toBe(true);
      expect(filled(x.quip), `chương ${c.id}`).toBe(true);
      expect(len(x.name), x.name).toBeLessThanOrEqual(30);
      expect(len(x.quip), x.quip).toBeLessThanOrEqual(72);
      expect(x.name).not.toBe(c.name);
      expect(x.name).not.toMatch(/bản khó/i);
    }
    expect(new Set(Object.values(t.chapters).map(x => x.name)).size).toBe(S1.length);
  });

  it('đủ 10 loại luật: tên tối đa 16 ký tự, câu đùa tối đa 60 ký tự, tên không trùng', () => {
    expect(Object.keys(t.modifiers).sort()).toEqual([...MODIFIER_KINDS].sort());
    const names: string[] = [];
    for (const k of MODIFIER_KINDS) {
      const x = t.modifiers[k];
      expect(filled(x.name), k).toBe(true);
      expect(filled(x.quip), k).toBe(true);
      expect(len(x.quip!), x.quip).toBeLessThanOrEqual(60);
      names.push(x.name);
      if (x.nameDown) names.push(x.nameDown);
    }
    for (const n of names) expect(len(n), n).toBeLessThanOrEqual(16);
    expect(new Set(names).size).toBe(names.length);
    for (const k of ['stat', 'escalate', 'ultPower'] as const) expect(filled(t.modifiers[k].nameDown), k).toBe(true);
  });

  it('modifierText điền hết chỗ trống, câu tối đa 60 ký tự, đúng chiều mạnh yếu', () => {
    for (const m of SAMPLES) {
      const x = modifierText(m);
      const at = JSON.stringify(m);
      expect(x.desc, at).not.toMatch(/[{}]/);
      expect(x.desc, at).not.toMatch(/ {2}|^ | $/);
      expect(filled(x.desc), at).toBe(true);
      expect(len(x.desc), x.desc).toBeLessThanOrEqual(60);
      expect(x.desc.charAt(0), x.desc).toBe(x.desc.charAt(0).toLocaleUpperCase('vi'));
      expect(x.desc, at).not.toContain('undefined');
      const down = (m.kind === 'stat' || m.kind === 'escalate') ? m.value < 0 : m.kind === 'ultPower' ? m.pct < 0 : false;
      expect(x.name, at).toBe(down ? t.modifiers[m.kind].nameDown : t.modifiers[m.kind].name);
      if ('side' in m && m.side !== undefined) expect(x.desc, at).toContain(t.sides[m.side]);
    }
  });

  it('số trong câu đúng với luật', () => {
    expect(modifierText({ kind: 'stat', side: 1, stat: 'spd', value: 0.3 }).desc).toBe('Mọi tướng phe địch +30% tốc');
    expect(modifierText({ kind: 'ultPower', side: 0, pct: -0.3 }).desc).toBe('Tuyệt kỹ phe ta -30% sức mạnh');
    expect(modifierText({ kind: 'rowSlow', side: 0, row: 2, pct: 0.3 }).desc).toBe('Tướng đứng hàng sau phe ta giảm 30% tốc suốt trận');
    expect(modifierText({ kind: 'hazard', every: 8, pct: 0.05 }).desc).toBe('Mỗi 8 giây, mọi tướng cả hai phe mất 5% máu');
    expect(modifierText({ kind: 'ultLock', side: 0, until: 20 }).desc).toBe('Tuyệt kỹ phe ta bị khóa tới giây 20');
  });

  it('điều kiện sao điền hết chỗ trống với mọi ải của elite.json', () => {
    const conds: EliteStarCond[] = eliteData.chapters.flatMap(c => c.stages.flatMap(s => s.stars));
    for (const c of conds) {
      const s = eliteStarText(c);
      expect(s, JSON.stringify(c)).not.toMatch(/[{}]/);
      expect(len(s), s).toBeLessThanOrEqual(40);
      if (c.kind === 'time') expect(s).toContain(String(c.max));
      if (c.kind === 'faction') expect(s).toContain(String(c.min));
    }
  });

  it('chest, shard, noTicket; câu thắng 6 đến 10, thua 6 đến 10, càn quét 5 đến 8, tối đa 60 ký tự', () => {
    for (const s of [t.chest, t.shard]) {
      expect(filled(s)).toBe(true);
      expect(len(s), s).toBeLessThanOrEqual(24);
    }
    expect(filled(t.noTicket)).toBe(true);
    expect(len(t.noTicket)).toBeLessThanOrEqual(60);
    expect(t.win.length).toBeGreaterThanOrEqual(6);
    expect(t.win.length).toBeLessThanOrEqual(10);
    expect(t.lose.length).toBeGreaterThanOrEqual(6);
    expect(t.lose.length).toBeLessThanOrEqual(10);
    expect(t.sweep.length).toBeGreaterThanOrEqual(5);
    expect(t.sweep.length).toBeLessThanOrEqual(8);
    const lines = [...t.win, ...t.lose, ...t.sweep];
    for (const s of lines) {
      expect(filled(s), s).toBe(true);
      expect(len(s), s).toBeLessThanOrEqual(60);
    }
    expect(new Set(lines).size).toBe(lines.length);
  });

  it('không gạch dài, "--", emoji, ký hiệu trang trí', () => {
    for (const s of strings(eliteTextJson)) expect(BAD.test(s), s).toBe(false);
  });
});
