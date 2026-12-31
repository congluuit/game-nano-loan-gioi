// accept_legal (bản hiện hành, năm sinh, tuổi tối thiểu, lưu at), legalNeedsAccept, legal.json và chữ,
// cleanLegal của migrate.
import { describe, expect, it } from 'vitest';
import { checkBirthYear, legalAge, legalData, legalText, legalYear, validateLegal } from '@nxt/data';
import type { LegalData } from '@nxt/data';
import { defaultContent, freshState, legalNeedsAccept, makeCtx, migrate } from '../src';
import type { PlayerState } from '../src';
import { mustFail, mustOk, NOW, setup } from './helpers';

const content = defaultContent();
const V = legalData.version;
const YEAR = legalYear(NOW);
const OK_YEAR = YEAR - 20;

const accepted = (s: PlayerState, birthYear = OK_YEAR, version = V): PlayerState => ({ ...s, legal: { version, at: 1, birthYear } });

describe('legal.json và chữ', () => {
  it('hợp lệ, tuổi tối thiểu 12', () => {
    expect(validateLegal()).toEqual([]);
    expect(legalData.minAge).toBe(12);
    expect(content.legal).toBe(legalData);
  });

  it('bắt dữ liệu hỏng', () => {
    const bad: LegalData = { version: 0, minAge: 0, parentAge: -1, oldestAge: -2, updatedAt: '4/11', draft: false };
    const t = { ui: {}, docs: { terms: { title: '', sections: [] }, privacy: { title: 'x', sections: [{ h: '', p: [' '] }] } } };
    expect(validateLegal(bad, t).length).toBeGreaterThanOrEqual(8);
  });

  it('chữ không có gạch dài', () => {
    expect(JSON.stringify(legalText)).not.toMatch(/[–—]/);
  });

  it('tính năm theo giờ Việt Nam', () => {
    // 31/12 18:00 UTC là 01/01 01:00 giờ Việt Nam.
    expect(legalYear(Date.UTC(2026, 11, 31, 18))).toBe(2027);
    expect(legalYear(Date.UTC(2026, 11, 31, 16))).toBe(2026);
    expect(legalAge(2014, Date.UTC(2026, 5, 1))).toBe(12);
  });

  it('checkBirthYear', () => {
    expect(checkBirthYear(YEAR - legalData.minAge, NOW)).toBe('ok');
    expect(checkBirthYear(YEAR - legalData.minAge + 1, NOW)).toBe('under');
    expect(checkBirthYear(YEAR + 1, NOW)).toBe('invalid');
    expect(checkBirthYear(YEAR - legalData.oldestAge - 1, NOW)).toBe('invalid');
    expect(checkBirthYear(2000.5, NOW)).toBe('invalid');
  });
});

describe('accept_legal', () => {
  it('đủ điều kiện: lưu version, at, năm sinh; không đụng vật phẩm', () => {
    const { state, ctx } = setup();
    expect(legalNeedsAccept(state, content)).toBe(true);
    const r = mustOk(state, { kind: 'accept_legal', version: V, birthYear: OK_YEAR }, ctx);
    expect(r.state.legal).toEqual({ version: V, at: NOW, birthYear: OK_YEAR });
    expect(r.state.items).toEqual(state.items);
    expect(r.result.reward).toEqual([]);
    expect(r.result.cost).toEqual([]);
    expect(legalNeedsAccept(r.state, content)).toBe(false);
  });

  it('đúng mốc tuổi tối thiểu thì qua, kém một tuổi thì từ chối và không lưu gì', () => {
    const { state, ctx } = setup();
    mustOk(state, { kind: 'accept_legal', version: V, birthYear: YEAR - legalData.minAge }, ctx);
    const err = mustFail(state, { kind: 'accept_legal', version: V, birthYear: YEAR - legalData.minAge + 1 }, ctx);
    expect(err).toContain(`${legalData.minAge} tuổi`);
  });

  it('sai bản điều khoản thì từ chối', () => {
    const { state, ctx } = setup();
    for (const version of [V - 1, V + 1, 0, 1.5, NaN]) {
      expect(mustFail(state, { kind: 'accept_legal', version, birthYear: OK_YEAR }, ctx)).toContain('bản mới');
    }
  });

  it('năm sinh hỏng thì từ chối', () => {
    const { state, ctx } = setup();
    for (const birthYear of [0, -5, YEAR + 1, 1800, 2000.5, NaN, Infinity]) {
      expect(mustFail(state, { kind: 'accept_legal', version: V, birthYear }, ctx)).toContain('Năm sinh');
    }
  });

  it('đã đồng ý bản này rồi thì từ chối, không ghi đè lúc đồng ý', () => {
    const { state, ctx } = setup();
    expect(mustFail(accepted(state), { kind: 'accept_legal', version: V, birthYear: OK_YEAR }, ctx)).toContain('rồi');
  });

  it('đồng ý lại bản mới phải giữ năm sinh cũ', () => {
    const { state, ctx } = setup();
    const old = accepted(state, OK_YEAR, V - 1);
    expect(legalNeedsAccept(old, content)).toBe(true);
    expect(mustFail(old, { kind: 'accept_legal', version: V, birthYear: OK_YEAR - 5 }, ctx)).toContain('hỗ trợ');
    const r = mustOk(old, { kind: 'accept_legal', version: V, birthYear: OK_YEAR }, ctx);
    expect(r.state.legal).toEqual({ version: V, at: NOW, birthYear: OK_YEAR });
  });

  it('dùng giờ của ctx: cùng năm sinh, sang năm mới thì đủ tuổi', () => {
    const { state } = setup();
    const by = YEAR - legalData.minAge + 1;
    mustFail(state, { kind: 'accept_legal', version: V, birthYear: by }, makeCtx(NOW, 1));
    const next = Date.UTC(YEAR, 11, 31, 17, 30);
    mustOk(state, { kind: 'accept_legal', version: V, birthYear: by }, makeCtx(next, 1));
  });
});

describe('migrate cleanLegal', () => {
  it('giữ bản đồng ý hợp lệ', () => {
    const s = migrate({ ...freshState(NOW), legal: { version: 1, at: 99, birthYear: 2005 } }, NOW);
    expect(s.legal).toEqual({ version: 1, at: 99, birthYear: 2005 });
  });

  it('đồng ý mà thiếu năm sinh hay lúc thì về chưa đồng ý', () => {
    expect(migrate({ ...freshState(NOW), legal: { version: 3, at: 99, birthYear: 0 } }, NOW).legal).toEqual({ version: 0, at: 0, birthYear: 0 });
    expect(migrate({ ...freshState(NOW), legal: { version: 3, at: 0, birthYear: 2005 } }, NOW).legal).toEqual({ version: 0, at: 0, birthYear: 2005 });
  });

  it('năm sinh ngoài miền coi như chưa khai', () => {
    expect(migrate({ ...freshState(NOW), legal: { version: 1, at: 9, birthYear: 12 } }, NOW).legal).toEqual({ version: 0, at: 0, birthYear: 0 });
    expect(migrate({ ...freshState(NOW), legal: 'x' }, NOW).legal).toEqual({ version: 0, at: 0, birthYear: 0 });
  });
});
