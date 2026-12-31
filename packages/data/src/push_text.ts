// Chữ thông báo đẩy. Giọng văn
import data from './text/push.vi.json';

export interface PushLine { title: string; body: string }

export interface PushText {
  /** Theo PushKind của @nxt/core: mỗi câu là { title, body }, chọn xoay vòng. */
  lines: Record<string, PushLine[]>;
  /** Chữ khi thiếu tên để thay ({hero}, {boss}, {event}). */
  fallback: Record<string, string>;
  /** Thông báo thử của route /v1/push/test (dev, staging). */
  test: PushLine;
}

export const pushText = data as unknown as PushText;

/** Thay {khóa} trong chữ; khóa thiếu thì lấy fallback, vẫn thiếu thì để trống. */
export function fillPushText(s: string, vars: Record<string, string | number | undefined>): string {
  return s.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = vars[k];
    return v !== undefined && v !== '' ? String(v) : (pushText.fallback[k] ?? '');
  });
}

/** Câu thứ n (xoay vòng) của một loại, đã thay biến. Loại không có câu thì trả null. */
export function pushLine(kind: string, n: number, vars: Record<string, string | number | undefined> = {}): PushLine | null {
  const list = pushText.lines[kind];
  if (!list || list.length === 0) return null;
  const i = ((Math.floor(n) % list.length) + list.length) % list.length;
  const line = list[i]!;
  return { title: fillPushText(line.title, vars), body: fillPushText(line.body, vars) };
}
