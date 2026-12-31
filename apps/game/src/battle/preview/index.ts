// Sân xem trước cho màn Xếp trận (hợp đồng types.ts). Bản thật thay bản tạm,
// giữ chữ ký: createBattlePreview(host, opts) dựng PreviewField trên Application Pixi dùng chung của trận (gắn canvas vào host).
// Dựng riêng bằng các mảnh của trận (nền chương, sân sống, con rối), không qua BattleView: xem đầu PreviewField.ts.
import { getApp, loadBattleBg } from '../host';
import { preloadStage } from '../stage/Stage';
import { PreviewField } from './PreviewField';
import type { BattlePreview, PreviewOptions } from './types';

export type { BattlePreview, PreviewOptions, PreviewSide, PreviewUnit, HighlightKind } from './types';
export { PREVIEW_TOP, PREVIEW_BOTTOM, PREVIEW_PICK_R, previewScale, logicalCellCenter } from './geom';
export { PreviewField, PREVIEW } from './PreviewField';

/**
 * Dựng sân xem trước trong host. Chờ app chung và ảnh nền chương (cache host.ts, lần sau có ngay); texture sân sống nạp nền
 * (lớp hiện dần 0,5 giây). Rig tướng nạp lười theo setUnits: tướng chưa có rig thì hiện khi rig về, không hiện hình nộm tạm.
 * Mỗi host một sân; dựng sân mới khi sân cũ chưa hủy thì canvas chuyển sang host mới (app dùng chung chỉ có một canvas).
 */
export async function createBattlePreview(host: HTMLElement, opts: PreviewOptions): Promise<BattlePreview> {
  const t0 = performance.now();
  void preloadStage(opts.bg);
  const [app] = await Promise.all([getApp(), loadBattleBg(opts.bg)]);
  const field = new PreviewField(app, host, opts);
  field.buildMs = performance.now() - t0;
  return field;
}
