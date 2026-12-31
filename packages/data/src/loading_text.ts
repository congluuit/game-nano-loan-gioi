// Chữ màn tải.
import data from './text/loading.vi.json';

export interface LoadingText {
  tips: string[];
  /** Câu theo giai đoạn tải, khóa là LoadProgress.stage ('code', 'ui', 'rigs', 'audio', 'done'...). Khóa lạ dùng 'default'. */
  stages: Record<string, string>;
  /** Chữ giao diện của màn tải. */
  ui: { errorTitle: string; errorBody: string; retry: string; tipLabel: string };
}

export const loadingText = data as unknown as LoadingText;

/** Câu cho một giai đoạn tải; giai đoạn chưa đặt chữ thì trả câu mặc định. */
export function loadingStageText(stage: string | null | undefined): string {
  const s = loadingText.stages;
  return (stage && s[stage]) || s.default || '';
}
