// Hook của PlayerActor. Lệnh chạy đồng bộ trong PlayerCore; việc cần Durable Object khác chia hai nhịp:
//   prepare: trước apply, lấy dữ liệu cho ctx.ext (đối thủ thật, máu boss thế giới). Chỉ làm việc với lệnh mình quan tâm,
//            còn lại trả undefined ngay (mọi lệnh đều đi qua, đừng gọi mạng khi không cần).
//   publish: sau khi lệnh thành công và state đã lưu: gửi điểm lên bảng, sát thương lên boss, cập nhật bên phòng thủ.
//            Lỗi bị bắt và ghi log, không làm hỏng phản hồi của lệnh.
//   reject:  lệnh bị core từ chối (ví dụ submit_battle lệch): ghi log chống gian lận.
import type { CmdResult, Command, PlayerState, ServerExt } from '@nxt/core';
import type { Env } from '../../env';

export interface HookEnv {
  env: Env;
  playerId: string;
  /**
   * Máy chủ của nhân vật và cụm xã hội hiện tại (Alpha là ''). Hook gọi DO thế giới dựng tên bằng worldName(worldId..)
   * (names.ts) và ghi world_objects (servers/world-objects.ts).
   */
  serverId: string;
  worldId: string;
  /** SQLite của chính PlayerActor (bảng riêng của hook, tạo bằng CREATE TABLE IF NOT EXISTS). */
  sql: SqlStorage;
  now: number;
}

export interface CmdHook {
  name: string;
  prepare?(cmd: Command, state: PlayerState, h: HookEnv): Promise<Partial<ServerExt> | undefined>;
  publish?(cmd: Command, before: PlayerState, after: PlayerState, result: CmdResult, h: HookEnv): Promise<void>;
  reject?(cmd: Command, state: PlayerState, error: string, h: HookEnv): Promise<void>;
}
