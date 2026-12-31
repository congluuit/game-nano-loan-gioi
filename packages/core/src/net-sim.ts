// So phiên bản luật trận giữa client và server (SIM_VERSION của @nxt/sim). Tách khỏi net.ts để net.ts không kéo mã sim.
import { SIM_VERSION } from '@nxt/sim';
import type { Command } from './commands';

/**
 * Lệnh start_battle mang simVersion khác SIM_VERSION của bản này. Thiếu simVersion (client trước) coi như hợp, để bản
 * đang chạy ngoài kia không bị chặn hết; bỏ ngoại lệ này khi mọi client đã gửi số.
 */
export function simOutdated(cmd: unknown): boolean {
  if (!cmd || typeof cmd !== 'object' || (cmd as { kind?: unknown }).kind !== 'start_battle') return false;
  const v = (cmd as { simVersion?: unknown }).simVersion;
  return v !== undefined && v !== SIM_VERSION;
}

/** Lệnh gửi lên server: start_battle kèm SIM_VERSION của bản client này (lệnh khác giữ nguyên). net/sync.ts gọi lúc gửi. */
export function withSimVersion(cmd: Command): Command {
  return cmd.kind === 'start_battle' ? { ...cmd, simVersion: SIM_VERSION } : cmd;
}
