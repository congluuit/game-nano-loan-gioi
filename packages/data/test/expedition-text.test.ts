// Chữ Đi Công Tác (text/expedition.vi.json), Cộng Hưởng Thiên Thư (text/resonance.vi.json), Bảo Vật (text/artifacts.vi.json).
// Luật viết
import { describe, expect, it } from 'vitest';
import { artifactData, artifactTextOf, expeditionData, expeditionTextOf, resonanceTextOf } from '../src';
import artifactTextJson from '../src/text/artifacts.vi.json';
import expeditionTextJson from '../src/text/expedition.vi.json';
import resonanceTextJson from '../src/text/resonance.vi.json';

const len = (s: string): number => [...s.normalize('NFC')].length;
/** Gạch dài, "--", emoji và ký hiệu trang trí hay gặp (mũi tên, chấm tròn, sao, dấu tích). */
const BAD = /[–—]|--|\p{Extended_Pictographic}|[←-⇿•■-◿☀-➿⬀-⯿]/u;
/** Chỗ trống mẫu câu còn sót: {x}, %s, ${...}, XXX, ... */
const HOLE = /[{}]|%s|\$\{|\bXXX\b|\bTODO\b/;

function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) for (const v of x) strings(v, out);
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (k !== '$comment') strings(v, out);
  return out;
}

function line(s: string | undefined, maxLen: number, at: string): void {
  expect(!!s && s.trim() !== '', at).toBe(true);
  expect(len(s!), `${at}: ${s}`).toBeLessThanOrEqual(maxLen);
  expect(s, at).not.toMatch(/ {2}|^ | $/);
}

function clean(json: unknown, allowHoles: string[]): void {
  for (const s of strings(json)) {
    expect(s, s).not.toMatch(BAD);
    let rest = s;
    for (const h of allowHoles) rest = rest.replace(h, '');
    expect(rest, s).not.toMatch(HOLE);
  }
}

describe('chữ Đi Công Tác', () => {
  const t = expeditionTextOf();

  it('chữ màn, nút, trạng thái', () => {
    line(t.title, 16, 'title');
    line(t.intro, 80, 'intro');
    for (const k of ['send', 'claim', 'claimAll', 'refresh'] as const) line(t[k], 14, k);
    line(t.empty, 64, 'empty');
    for (const k of ['busy', 'away'] as const) line(t[k], 20, k);
    line(t.met, 32, 'met');
  });

  it('mỗi mẫu công tác có tên và mô tả, không trùng', () => {
    expect(Object.keys(t.missions).sort()).toEqual(expeditionData.missions.map(m => m.id).sort());
    for (const m of expeditionData.missions) {
      line(t.missions[m.id]?.name, 24, `name ${m.id}`);
      line(t.missions[m.id]?.desc, 72, `desc ${m.id}`);
    }
    const names = Object.values(t.missions).map(m => m.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('không ký tự cấm, không chỗ trống mẫu câu', () => clean(expeditionTextJson, []));
});

describe('chữ Cộng Hưởng Thiên Thư', () => {
  const t = resonanceTextOf();

  it('chữ màn đủ, ngắn', () => {
    line(t.title, 24, 'title');
    line(t.intro, 120, 'intro');
    for (const k of ['pillars', 'slot', 'empty', 'place', 'remove'] as const) line(t[k], 20, k);
    line(t.locked, 40, 'locked');
    expect(t.locked).toContain('{chapter}');
    for (const k of ['needPillars', 'needStar', 'levelNote'] as const) line(t[k], 56, k);
  });

  it('không ký tự cấm, chỉ chỗ trống {chapter}', () => clean(resonanceTextJson, ['{chapter}']));
});

describe('chữ Bảo Vật', () => {
  const t = artifactTextOf();

  it('chữ tab', () => {
    line(t.title, 16, 'title');
    line(t.locked, 48, 'locked');
    expect(t.locked).toContain('{star}');
    for (const k of ['unlock', 'upgrade', 'max'] as const) line(t[k], 16, k);
    for (const k of ['shared', 'own'] as const) line(t[k], 24, k);
  });

  it('mỗi Bảo Vật có tên và câu hài, tên không trùng', () => {
    expect(Object.keys(t.names).sort()).toEqual(artifactData.artifacts.map(a => a.id).sort());
    for (const a of artifactData.artifacts) {
      line(t.names[a.id]?.name, 24, `name ${a.id}`);
      line(t.names[a.id]?.flavor, 72, `flavor ${a.id}`);
    }
    const names = Object.values(t.names).map(n => n.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('không ký tự cấm, chỉ chỗ trống {star}', () => clean(artifactTextJson, ['{star}']));
});
