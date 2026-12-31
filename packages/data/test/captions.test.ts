// Caption clip Rạp chiếu: dữ liệu hợp lệ, chọn theo kết cục, cùng seed cùng câu.
import { describe, expect, it } from 'vitest';
import { captionsData, captionWhens, pickCaption, shareText, summitCaptionMode, validateCaptions } from '../src';
import type { CaptionContext } from '../src';

const ctx = (o: Partial<CaptionContext>): CaptionContext => ({ mode: 'campaign', win: true, flawless: false, close: false, ...o });

describe('captions.json', () => {
  it('validateCaptions sạch', () => {
    expect(validateCaptions(captionsData)).toEqual([]);
  });

  it('chọn theo kết cục', () => {
    expect(captionWhens(ctx({ flawless: true }))[0]).toBe('flawless');
    expect(captionWhens(ctx({ close: true }))[0]).toBe('close');
    expect(captionWhens(ctx({ win: false }))[0]).toBe('lose');
    for (let s = 0; s < 20; s++) {
      expect(pickCaption(ctx({ flawless: true }), s)?.when).toBe('flawless');
      expect(pickCaption(ctx({ win: false }), s)?.when).toBe('lose');
    }
  });

  it('cùng seed cùng câu', () => {
    expect(pickCaption(ctx({}), 42)).toEqual(pickCaption(ctx({}), 42));
  });

  it('lọc theo chế độ, hết câu thì xuống nhóm sau', () => {
    const d = { ...captionsData, captions: [{ id: 'a', when: 'win' as const, text: 'A', modes: ['arena' as const] }, { id: 'b', when: 'any' as const, text: 'B' }] };
    expect(pickCaption(ctx({}), 1, d)?.id).toBe('b');
    expect(pickCaption(ctx({ mode: 'arena' }), 1, d)?.id).toBe('a');
  });

  it('người xem trung lập chỉ lấy câu any', () => {
    expect(captionWhens(ctx({ neutral: true }))).toEqual(['any']);
    expect(captionWhens(ctx({ neutral: true, win: false }))).toEqual(['any']);
    for (let s = 0; s < 20; s++) expect(pickCaption(ctx({ neutral: true }), s)?.when).toBe('any');
  });

  it('chung kết Giải Đỉnh Cao chỉ dùng câu riêng của summit_final', () => {
    const final = (o: Partial<CaptionContext>) => ctx({ mode: 'summit_final', ...o });
    for (let s = 0; s < 30; s++) {
      for (const c of [final({}), final({ win: false }), final({ neutral: true }), final({ flawless: true }), final({ close: true })]) {
        expect(pickCaption(c, s)?.modes).toContain('summit_final');
      }
      expect(pickCaption(final({ neutral: true }), s)?.when).toBe('any');
      expect(pickCaption(final({ win: false }), s)?.when).toBe('lose');
      expect(pickCaption(final({ flawless: true }), s)?.when).toBe('win');
      // Câu chung kết không lọt sang chế độ khác.
      expect(pickCaption(ctx({ mode: 'arena' }), s)?.modes ?? []).not.toContain('summit_final');
    }
  });

  it('summitCaptionMode: chung kết dùng summit_final, vòng khác dùng arena', () => {
    expect(summitCaptionMode('final')).toBe('summit_final');
    for (const s of ['group', 'top32', 'quarter', 'semi']) expect(summitCaptionMode(s)).toBe('arena');
  });

  it('câu summit_final không có ký hiệu cấm và từ kỹ thuật', () => {
    for (const c of captionsData.captions.filter(x => x.modes?.includes('summit_final'))) {
      expect(c.text).not.toMatch(/[–—]|--|\.\.\.|…|\btrần\b|pity|reset/i);
    }
  });

  it('validateCaptions báo thiếu câu của chế độ riêng', () => {
    const d = { ...captionsData, captions: captionsData.captions.filter(c => !(c.modes?.includes('summit_final') && c.when === 'any')) };
    expect(validateCaptions(d)).toContain('thiếu caption any cho summit_final');
  });

  it('chữ chia sẻ có caption và hashtag', () => {
    const t = shareText('Câu thử');
    expect(t.startsWith('Câu thử')).toBe(true);
    for (const h of captionsData.hashtags) expect(t).toContain(h);
  });
});
