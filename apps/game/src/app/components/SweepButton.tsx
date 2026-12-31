// Nút càn quét theo kỷ lục dùng chung cho Săn Boss, Giữ Cổng, Boss Bang, Boss Sự Kiện, Đánh nhanh Đấu
// trường. Khóa theo VIP thì nút ghi rõ "Mở ở VIP 2" và không bấm được; chưa có kỷ lục thì ghi lý do. Lệnh gửi bằng
// store.dispatchAsync (chờ server), xong thì hiện popup thưởng.
import { useState } from 'react';
import type { Command } from '@nxt/core';
import { useGame } from '../store';
import { Button } from './ui';

export function SweepButton({ lock, why, label, cmd, onDone, onError, size = 'sm', testId, block }: {
  /** Lý do khóa theo VIP (sweepLock), rỗng là mở. */
  lock: string;
  /** Lý do khác chưa quét được (chưa có kỷ lục, hết vé); rỗng là quét được. */
  why: string;
  label: string;
  cmd: Command;
  onDone?: (meta: Record<string, unknown>) => void;
  onError?: (error: string) => void;
  size?: 'sm' | 'md';
  testId: string;
  block?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (busy || lock || why) return;
    setBusy(true);
    const r = await useGame.getState().dispatchAsync(cmd);
    setBusy(false);
    if (!r.ok) { onError?.(r.error); return; }
    if (r.result.reward.length > 0 || (r.result.equips?.length ?? 0) > 0) useGame.getState().showReward(r.result.reward, r.result.equips);
    onDone?.((r.result.meta ?? {}) as Record<string, unknown>);
  };
  return (
    <Button tone="gold" size={size} block={block} disabled={busy || !!lock || !!why} onClick={() => void run()} data-testid={testId}
      title={lock || why || undefined}>
      {lock ? `Quét: ${lock}` : busy ? 'Đang quét' : label}
    </Button>
  );
}
