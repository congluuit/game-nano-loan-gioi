// Trạng thái service worker cho giao diện (giữ src/pwa/**). register.ts ghi, UpdatePrompt đọc.
import { useSyncExternalStore } from 'react';

export interface PwaState {
  /** Có bản build mới đã cài xong, đang đợi người chơi bấm "Bản mới, tải lại". */
  needRefresh: boolean;
  /** Đã bấm tải lại, đang đợi service worker mới nhận trang. */
  updating: boolean;
}

let state: PwaState = { needRefresh: false, updating: false };
const listeners = new Set<() => void>();

export function getPwaState(): PwaState {
  return state;
}

export function setPwaState(patch: Partial<PwaState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export function subscribePwa(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePwaState(): PwaState {
  return useSyncExternalStore(subscribePwa, getPwaState, getPwaState);
}
