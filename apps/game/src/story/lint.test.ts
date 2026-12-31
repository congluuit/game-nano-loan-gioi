// Soát kịch bản chạy trong pnpm -r test: độ dài câu, ký tự cấm, số câu thoại, người nói có thật.
import { describe, expect, it } from 'vitest';
import { lintStory } from './lint';

describe('Soát kịch bản', () => {
  it('không có lỗi', () => {
    expect(lintStory()).toEqual([]);
  });
});
