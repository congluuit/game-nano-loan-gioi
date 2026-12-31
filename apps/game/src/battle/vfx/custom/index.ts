// Gộp hiệu ứng riêng của các phe. Mỗi phe chỉ sửa file của mình.
import type { CustomFx } from './types';
import { TAMQUOC_FX } from './tamquoc';
import { THANMA_FX } from './thanma';
import { LUONGSON_FX } from './luongson';
import { GIANGHO_FX } from './giangho';
import { DATVIET_FX } from './datviet';
import { MONSTER_FX } from './monsters';
import { COMBO_FX } from './combo';
import { PETS_FX } from './pets';

export type { CustomFx } from './types';

// Hiệu ứng riêng của trang phục, mỗi skin một file custom/skins/<skinId>.ts xuất SKIN_FX (tên x_skin_<skinId>_<tên>).
const SKINS_FX: Record<string, CustomFx> = Object.assign({}, ...Object.values(
  import.meta.glob<Record<string, CustomFx>>('./skins/*.ts', { eager: true, import: 'SKIN_FX' })));

/** Nạp sẵn atlas VFX của skin theo id skin (mỗi file custom/skins/<skinId>.ts xuất SKIN_FX_PRELOAD). */
export const SKIN_FX_PRELOAD: Record<string, () => void> = Object.fromEntries(Object.entries(
  import.meta.glob<() => void>('./skins/*.ts', { eager: true, import: 'SKIN_FX_PRELOAD' })).map(([p, f]) => [p.replace(/^.*\/|\.ts$/g, ''), f]));

export const CUSTOM_FX: Record<string, CustomFx> = { ...TAMQUOC_FX, ...THANMA_FX, ...LUONGSON_FX, ...GIANGHO_FX, ...DATVIET_FX, ...MONSTER_FX, ...COMBO_FX, ...PETS_FX, ...SKINS_FX };
