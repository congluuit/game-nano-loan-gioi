// Dữ liệu màn rút chốt. Mỗi màn là một file JSON trong levels/, thêm màn mới chỉ cần thêm file.
// Tọa độ tính bằng pixel logic của khung dọc 375x812, gốc ở góc trên trái, y hướng xuống.

/** Loại hạt. Vàng và quân ta là thứ cần đưa tới tướng; dung nham giết; nước gặp dung nham thì cả hai hóa đá. */
export type ParticleKind = 'gold' | 'troop' | 'lava' | 'water' | 'rock' | 'slag';

export interface PinDef {
  id: string;
  /** Đầu có tay cầm (vòng tròn). Kéo chốt là trượt nó theo hướng từ b sang a. */
  a: [number, number];
  b: [number, number];
}

export interface FillDef {
  kind: ParticleKind;
  /** Vùng rải hạt [x, y, w, h], hạt xếp lưới theo đường kính, lấp từ dưới lên. */
  rect: [number, number, number, number];
  /** Số hạt; bỏ trống thì lấp kín vùng. */
  count?: number;
}

export interface ActorDef {
  /** Vị trí bàn chân. */
  x: number;
  y: number;
}

export interface LevelDef {
  id: string;
  title: string;
  /** Câu gợi ý hiện ở đầu màn. */
  hint?: string;
  goal: { kind: 'gold' | 'troop'; count: number };
  hero: ActorDef & {
    /** Phòng của tướng [x, y, w, h]: vàng hoặc quân ta lọt vào đây thì tính là tới nơi. */
    room: [number, number, number, number];
  };
  monsters?: ActorDef[];
  boulders?: ActorDef[];
  /** Tường tĩnh: mỗi phần tử là một đường gấp khúc [x1, y1, x2, y2, ...]. */
  walls: number[][];
  pins: PinDef[];
  fills: FillDef[];
  /** Thứ tự chốt đúng, dùng cho bài kiểm tra tự động và nút gợi ý. */
  solution: string[];
  /** Cảnh "quảng cáo chơi dở": bàn tay giả rút các chốt này rồi tướng chen vào chữa. */
  adDemo?: string[];
}

export type LoseReason = 'lava' | 'eaten' | 'crushed' | 'not_enough' | 'stuck';

export interface LevelResult {
  levelId: string;
  levelIndex: number;
  won: boolean;
  reason?: LoseReason;
  collected: number;
  goal: number;
  stars: 0 | 1 | 2 | 3;
  pinsPulled: string[];
}
