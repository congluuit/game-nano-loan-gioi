// Nhóm thử nghiệm phía game (mặc định control, bỏ nhóm lạ) và thứ tự bước tutorial theo nhóm.
import { describe, expect, it } from 'vitest';
import { onlineExperiments } from '@nxt/data';
import { TUTORIAL_REMOVED_STEPS, tutorialSkip } from '@nxt/core';
import { experimentTagList, setExperiments, variantOf } from './experiments';
import { TUTORIAL, firstTutorialStep, nextTutorialStep } from '../story/tutorial';

const order = (skip: readonly string[]) => {
  const out = [firstTutorialStep(skip).id];
  for (let s = nextTutorialStep(out[0]!, skip); s; s = nextTutorialStep(s.id, skip)) out.push(s.id);
  return out;
};

describe('nhóm thử nghiệm của game', () => {
  it('chưa có nhóm thì control; nhóm lạ bị bỏ', () => {
    setExperiments({});
    expect(variantOf('tutorial')).toBe('control');
    setExperiments({ tutorial: 'ngan', first_topup_price: 'khong_co' });
    expect(variantOf('tutorial')).toBe('ngan');
    expect(variantOf('first_topup_price')).toBe('control');
    expect(experimentTagList()).toEqual(['exp:tutorial=ngan']);
    setExperiments(null);
    expect(variantOf('tutorial')).toBe('control');
  });
});

describe('tutorial theo nhóm', () => {
  it('control chạy đủ bước gốc theo thứ tự, trừ các bước bỏ cố định TUTORIAL_REMOVED_STEPS', () => {
    const skip = tutorialSkip('control');
    for (const id of TUTORIAL_REMOVED_STEPS) expect(skip).toContain(id);
    expect(order(skip)).toEqual(TUTORIAL.map(s => s.id).filter(id => !TUTORIAL_REMOVED_STEPS.includes(id)));
    expect(order(skip)[0]).toBe('reveal');
  });

  it('mọi bước skip trong data có thật, không bỏ bước đầu hay bước cuối', () => {
    const ids = new Set(TUTORIAL.map(s => s.id));
    for (const v of onlineExperiments.experiments.tutorial.variants) {
      for (const id of v.skip ?? []) expect(ids.has(id), `${v.id}: ${id}`).toBe(true);
      expect(v.skip ?? []).not.toContain(TUTORIAL[0]!.id);
      expect(v.skip ?? []).not.toContain(TUTORIAL[TUTORIAL.length - 1]!.id);
    }
  });

  it('ngan bỏ đúng bước của data, giữ thứ tự còn lại', () => {
    const skip = tutorialSkip('ngan');
    expect(skip.length).toBeGreaterThan(0);
    expect(order(skip)).toEqual(TUTORIAL.map(s => s.id).filter(id => !skip.includes(id)));
  });

  it('đang ở bước bị bỏ (nhóm tải về muộn) vẫn đi tiếp được tới bước sau', () => {
    const skip = tutorialSkip('ngan');
    for (const id of skip) expect(nextTutorialStep(id, skip)).toBeDefined();
    expect(nextTutorialStep(TUTORIAL[TUTORIAL.length - 1]!.id, skip)).toBeUndefined();
  });
});
