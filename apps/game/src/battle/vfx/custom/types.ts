// Chữ ký hiệu ứng riêng của tướng (fx x_<heroId>_<tên> trong timeline). stage là FxStage (pool hạt, sprite, lớp vẽ ground,
// over, glow, fire() để gọi lại hiệu ứng chuẩn, addUpdater() để chạy theo thời gian sim), p là điểm đặt đã tính theo at, dx, dy.
import type { CastCtx, FxPoint, FxStage } from '../FxStage';
import type { FxEvent } from '../types';

export type CustomFx = (stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) => void;
