// Lịch giao diện Hội chiếm app, nhịp hộp thoại, nút Cập nhật, âm lễ Ông Táo.
import { describe, expect, it } from 'vitest';
import { apply, freshState, makeCtx } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { STUNT_HOME_LINES, STUNT_TAKEOVER } from '../../../story/stunt';
import { notePopup, POPUP_FIRST_DELAY, POPUP_GAP, POPUP_PER_DAY, popupDue, stuntNow, updateTarget } from './stuntState';
import { ongTaoCues, ongTaoRun } from './useOngTaoSfx';

const at = (iso: string) => Date.parse(iso);
const D17 = at('2027-01-17T12:00:00+07:00');
const D18 = at('2027-01-18T09:00:00+07:00');
const D21 = at('2027-01-21T23:00:00+07:00');
const D22 = at('2027-01-22T09:00:00+07:00');

describe('giao diện Hội chiếm app', () => {
  it('bật 18/01 tới 21/01 theo giờ game, 17/01 và 22/01 về thường', () => {
    const s = freshState(D17);
    expect(stuntNow(s, D17)).toBeNull();
    const v = stuntNow(s, D18)!;
    expect(v.event).toBe('go_quang_cao');
    expect(v.hidden).toBe(false);
    expect(v.dismissLeft).toBeGreaterThan(0);
    expect(stuntNow(s, D21)).not.toBeNull();
    expect(stuntNow(s, D22)).toBeNull();
  });

  it('công tắc Cài đặt tắt được, Để sau nhận kim cương tới hết lượt trong ngày', () => {
    let s: PlayerState = freshState(D18);
    const off = apply(s, { kind: 'set_settings', hideStunt: true }, makeCtx(D18, 1));
    expect(off.ok).toBe(true);
    if (off.ok) expect(stuntNow(off.state, D18)!.hidden).toBe(true);
    const v = stuntNow(s, D18)!;
    const gems = s.items.kimcuong ?? 0;
    for (let i = 0; i < v.dismissDaily; i++) {
      const r = apply(s, { kind: 'stunt_dismiss', event: v.event }, makeCtx(D18 + i * 1000, i + 2));
      expect(r.ok).toBe(true);
      if (r.ok) s = r.state;
    }
    expect(stuntNow(s, D18)!.dismissLeft).toBe(0);
    expect((s.items.kimcuong ?? 0) - gems).toBe(v.dismissDaily * (v.dismissReward.find(x => x.item === 'kimcuong')?.qty ?? 0));
    expect(apply(s, { kind: 'stunt_dismiss', event: v.event }, makeCtx(D18 + 9000, 9)).ok).toBe(false);
  });

  it('hộp thoại không quá dày: chờ lúc đầu, cách nhau, có trần mỗi ngày', () => {
    const t0 = D18;
    expect(popupDue(null, t0 + POPUP_FIRST_DELAY - 1, '2027-01-18', t0)).toBe(false);
    expect(popupDue(null, t0 + POPUP_FIRST_DELAY, '2027-01-18', t0)).toBe(true);
    let log = notePopup(null, t0 + POPUP_FIRST_DELAY, '2027-01-18');
    expect(popupDue(log, log.last + POPUP_GAP - 1, '2027-01-18', t0)).toBe(false);
    expect(popupDue(log, log.last + POPUP_GAP, '2027-01-18', t0)).toBe(true);
    for (let i = 1; i < POPUP_PER_DAY; i++) log = notePopup(log, log.last + POPUP_GAP, '2027-01-18');
    expect(log.n).toBe(POPUP_PER_DAY);
    expect(popupDue(log, log.last + 10 * POPUP_GAP, '2027-01-18', t0)).toBe(false);
    // Ngày game mới thì đếm lại.
    expect(popupDue(log, log.last + 10 * POPUP_GAP, '2027-01-19', t0)).toBe(true);
    expect(notePopup(log, log.last, '2027-01-19').n).toBe(1);
  });

  it('Cập nhật: chương 15 chưa mở thì màn Sự kiện, đã qua chương 14 thì chương 15', () => {
    const s = freshState(D18);
    expect(updateTarget(s, D18)).toBe('events');
    const done14: PlayerState = { ...s, campaign: { ...s.campaign, cleared: 14 * 30 } };
    expect(updateTarget(done14, D18)).toBe('campaign');
  });

  it('chữ stunt đủ cho giao diện, chữ chen tiêu đề ngắn', () => {
    expect(STUNT_TAKEOVER.titleInsert.every(t => t.length <= 14)).toBe(true);
    expect(STUNT_TAKEOVER.popupBody.length).toBeGreaterThan(1);
    expect(STUNT_HOME_LINES.length).toBeGreaterThan(1);
  });
});

describe('âm lễ Ông Táo', () => {
  it('lễ chạy 29/01 tới 01/02/2027, có xu và mốc thì ra đúng tiếng', () => {
    const now = at('2027-01-30T10:00:00+07:00');
    const s = freshState(now);
    expect(ongTaoRun(s, at('2027-01-28T10:00:00+07:00'))).toBeNull();
    const run = ongTaoRun(s, now)!;
    expect(run).not.toBeNull();
    const n = run.def.points?.milestones.length ?? 0;
    expect(n).toBeGreaterThan(1);
    const id = run.def.id;
    const base = { run: run.run, points: 0, claimed: [] as number[], login: 0, loginDay: '', bought: {} };
    const before: PlayerState = { ...s, events: { ...s.events, [id]: base } };
    const coin: PlayerState = { ...before, items: { ...before.items, xu_ong_tao: 140 } };
    expect(ongTaoCues(before, coin, id, n)).toEqual(['coin']);
    const page: PlayerState = { ...before, events: { ...before.events, [id]: { ...base, claimed: [0] } } };
    expect(ongTaoCues(before, page, id, n)).toEqual(['page']);
    const last: PlayerState = { ...page, events: { ...page.events, [id]: { ...base, claimed: [0, n - 1] } } };
    expect(ongTaoCues(page, last, id, n)).toEqual(['send']);
    expect(ongTaoCues(before, before, id, n)).toEqual([]);
  });
});
