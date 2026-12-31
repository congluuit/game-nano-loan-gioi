// Mọi chiêu của mọi tướng dịch ra câu đọc được: không còn undefined, NaN, tên mục tiêu thiếu, trạng thái nào nhắc tới cũng có
// giải nghĩa.
import { describe, expect, it } from 'vitest';
import { content } from '@nxt/data';
import { effectsText, passiveText, STATUS_GLOSSARY } from './skillText';

describe('Chữ chiêu cho bảng chi tiết', () => {
  it('đủ nghĩa cho mọi tướng', () => {
    const bad: string[] = [];
    for (const h of Object.values(content.heroes)) {
      const p = h.passive;
      const skills = [h.basic, h.ultimate, ...(h.phases ?? []).flatMap(ph => [ph.basic, ph.ultimate])].filter(s => !!s);
      const lines = [
        ...skills.flatMap(s => [...effectsText(s!.effects), ...(s!.upgrade?.effects ? effectsText(s!.upgrade.effects) : [])]),
        ...passiveText(p.effect), ...(p.extra ?? []).flatMap(passiveText), ...(p.awakened ? passiveText(p.awakened.effect) : [])
      ];
      for (const l of lines) {
        if (/undefined|NaN|null/.test(l) || l.trim().length < 8) bad.push(`${h.id}: ${l}`);
        for (const m of l.matchAll(/\[([^\]]+)\]/g)) if (!(m[1]! in STATUS_GLOSSARY)) bad.push(`${h.id}: thiếu giải nghĩa ${m[1]}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
