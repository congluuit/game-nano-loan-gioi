// Dữ liệu bản đồ màn Nhà ba lớp: public/ui/home/map.json.
// Mặt đất là các tấm tranh nối dọc (tiles, aspect); công trình là ảnh rời đặt lên ô đất (plots) kèm mảnh động (parts),
// người gác (guard), chỗ biển tên (label) và bong bóng việc (bubble). Thêm công trình mới chỉ cần ảnh và một mục buildings.
// Mọi tọa độ trên bản đồ theo phần trăm: x theo bề rộng, y theo chiều cao toàn bản đồ. Tọa độ trong ảnh công trình theo
// phần trăm hộp ảnh (0 đến 1). Cách thêm công trình
import type { BuildingId, MapSpot } from '../buildings';
import { assetUrl } from '../../../assets/url';

/** Ô đất: x, y là điểm chân công trình (giữa mép trước bệ); w là bề rộng tối đa vừa ô (phần trăm bề rộng bản đồ). */
export interface Plot { x: number; y: number; w: number; /** Ô dự phòng chưa có công trình. */ spare?: boolean }

export type PartKind = 'flag' | 'banner' | 'smoke' | 'glow' | 'water' | 'bob' | 'swing' | 'spin' | 'sparkle';

export interface PartDef {
  kind: PartKind;
  /** Ảnh mảnh (cờ, đèn, bánh xe...); khói, quầng, nước, hạt sáng vẽ bằng code nên bỏ trống. */
  art?: string;
  /** Điểm neo của mảnh trong hộp ảnh công trình (0 đến 1). */
  at: [number, number];
  /** Bề rộng mảnh theo phần trăm bề rộng công trình (0 đến 1); glow là bán kính, water là bề rộng vùng nước. */
  w?: number;
  /** water: chiều cao vùng nước theo bề rộng công trình. */
  h?: number;
  /** Điểm neo trong ảnh mảnh (mặc định theo loại: cờ chân cột, phướn và đèn mép trên, còn lại giữa). */
  anchor?: [number, number];
  /** Biên độ: cờ và phướn (px theo cỡ ảnh mảnh 100), swing độ, bob px, spin vòng mỗi giây. */
  sway?: number;
  /** Khói: số cụm mỗi giây. */
  rate?: number;
  /** Quầng: màu (mặc định cam đèn lồng). */
  color?: string;
  /** Quầng, đèn: chỉ bật lúc chiều tà và đêm. */
  night?: boolean;
  /** Vẽ sau ảnh công trình (mặc định trước). */
  behind?: boolean;
  /** Lật ngang. */
  flip?: boolean;
}

export interface BuildingArt {
  /** Ô đất (khóa của plots). Không có thì đặt theo spots[id]. */
  plot: string;
  /** Ảnh công trình WebP nền trong; bỏ trống thì không vẽ gì (rương treo máy là DOM). */
  art?: string;
  /** Bề rộng ảnh theo phần trăm bề rộng bản đồ (mặc định w của ô). */
  w?: number;
  /** Cao chia rộng của ảnh (build script ghi). */
  ar?: number;
  /** Điểm trong ảnh đặt lên điểm chân ô (mặc định giữa, 0,92 theo chiều cao). */
  anchor?: [number, number];
  /** Dời so với điểm chân ô (phần trăm bản đồ). */
  dx?: number;
  dy?: number;
  parts?: PartDef[];
  /** Người gác: con rối có sẵn đứng cạnh cửa (điểm trong hộp ảnh), cao theo bề rộng công trình. */
  guard?: { hero: string; at: [number, number]; size?: number; face?: 1 | -1 };
  /** Biển tên: điểm trong hộp ảnh (mặc định giữa mép dưới). */
  label?: [number, number];
  /** Bong bóng việc trên nóc (mặc định giữa mép trên). */
  bubble?: [number, number];
  /** Bản mái tuyết cùng khung ảnh, chỉ bật mùa đông. */
  snow?: string;
}

/** Mảnh động đặt thẳng trên mặt đất (thác, suối): at và w, h theo phần trăm bản đồ. */
export interface GroundPart extends Omit<PartDef, 'at' | 'w' | 'h'> { at: [number, number]; w: number; h?: number }

export interface HomeMap3 {
  tiles: string[];
  aspect: number;
  startY: number;
  plots: Record<string, Plot>;
  buildings: Partial<Record<BuildingId, BuildingArt>>;
  ground?: GroundPart[];
  /** Ảnh giàn tre công trình chưa mở (bề rộng bằng công trình, chân trùng chân công trình). */
  scaffold?: string;
  /** Tâm cũ của công trình (HomeCrew đọc spots.idle); công trình có buildings thì tính từ ô đất. */
  spots: Partial<Record<BuildingId, MapSpot>>;
  mist?: { image?: string; images?: string[]; w: number; fit?: number; stack?: number };
  paths?: [number, number][][];
}

export const EMPTY_MAP: HomeMap3 = { tiles: [], aspect: 1.6, startY: 50, plots: {}, buildings: {}, spots: {} };

/** Hộp ảnh của một công trình theo phần trăm bản đồ: x, y là góc trên trái; w theo bề rộng, h theo chiều cao bản đồ. */
export interface BuildingBox { x: number; y: number; w: number; h: number; ar: number; anchor: [number, number] }

/** Hộp ảnh công trình trên bản đồ (null nếu không có ô đất). */
export function buildingBox(m: HomeMap3, id: BuildingId): BuildingBox | null {
  const b = m.buildings[id];
  const plot = b ? m.plots[b.plot] : undefined;
  if (!b || !plot) return null;
  const w = b.w ?? plot.w;
  const ar = b.ar ?? 1;
  const anchor = b.anchor ?? [0.5, 0.92];
  const h = (w * ar) / m.aspect;
  return { x: plot.x + (b.dx ?? 0) - w * anchor[0], y: plot.y + (b.dy ?? 0) - h * anchor[1], w, h, ar, anchor };
}

/** Tâm công trình kiểu cũ (x, y, w theo phần trăm) cho cuộn tới, người mới, sương: từ hộp ảnh, không có thì spots. */
export function spotFrom(m: HomeMap3, id: BuildingId): MapSpot | undefined {
  const box = buildingBox(m, id);
  if (box) return { x: box.x + box.w / 2, y: box.y + box.h / 2, w: box.w };
  const b = m.buildings[id];
  const plot = b ? m.plots[b.plot] : undefined;
  if (plot) return { x: plot.x, y: plot.y, w: plot.w };
  return m.spots[id];
}

let cache: Promise<HomeMap3> | null = null;
let known: HomeMap3 | null = null;

export function loadHomeMap(): Promise<HomeMap3> {
  cache ??= fetch(assetUrl('/ui/home/map.json'))
    .then(r => (r.ok ? r.json() : EMPTY_MAP))
    .then((d: Partial<HomeMap3>) => (known = { ...EMPTY_MAP, ...d, plots: d.plots ?? {}, buildings: d.buildings ?? {}, spots: d.spots ?? {} }))
    .catch(() => (known = EMPTY_MAP));
  return cache;
}

export const knownHomeMap = () => known;
