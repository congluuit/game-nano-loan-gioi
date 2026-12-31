// Công trình trên bản đồ màn Nhà (tông Sơn Thủy). Mỗi công trình là một cửa vào tính năng.
// Tọa độ và cỡ đọc từ public/ui/home/map.json (ghi theo tranh), khóa theo id dưới đây; công trình nào
// map.json chưa ghi thì dùng FALLBACK_SPOTS (bản đồ tạm khi chưa có tranh).
// HomeMap nối `open` với store và chấm đỏ với redDots; feature trùng FeatureId của unlocks.json (rỗng là mở sẵn).
import type { GameIconId } from '../components/GameIcon';
import { DORM_ART_READY } from '../components/dorm/art';
import { MARKET_ART_READY } from '../components/market/art';

export type BuildingId =
  | 'campaign' | 'tower' | 'dungeons' | 'arena' | 'gate' | 'boss' | 'expedition' | 'shop' | 'summon' | 'codex'
  | 'mail' | 'quests' | 'equipment' | 'puzzle' | 'idle' | 'elite' | 'resonance'
  /** Mê Cung: chưa có ảnh công trình trong map.json, đứng tạm ở ô dự phòng s3 (dải mây giữa núi). */
  | 'maze'
  /** Miếu Xin Xăm: chưa có ảnh công trình trong map.json, ghim tạm bên trái cổng thành. */
  | 'fortune'
  /** Chợ Phiên: chỉ lên bản đồ khi đã có ảnh (ô s5 trong map.json), chưa có thì vào từ màn Chiến. */
  | 'market'
  /** Khu Tập Thể: như Chợ Phiên, ô s6 (giữa Kho Bạc và Cổng Thành) khi đủ ảnh. */
  | 'dorm';

export interface BuildingDef {
  id: BuildingId;
  /** Tính năng khóa công trình (FeatureId); '' là mở sẵn. */
  feature: string;
  /** Khóa chữ biển tên và câu bảo trì ở text/home.vi.json. */
  textKey: string;
  /** Màn đích (Screen của store) để tra cứu và test; cách mở thật (openX) do HomeMap quyết. */
  screen: string;
  /** Giữ data-testid và data-tutorial của nút cũ ở màn Nhà để tutorial và test chạy tiếp. */
  testId?: string;
  tutorial?: string;
  /** Icon trên dấu triện. */
  icon: GameIconId;
}

// Nhiệm vụ và Hộp thư giữ testId cũ (home-quests, home-mail) ở cột icon phải vì cột đó luôn thấy; công trình dùng map-*.
export const BUILDINGS: BuildingDef[] = [
  { id: 'campaign', feature: '', textKey: 'campaign', screen: 'campaign', testId: 'home-campaign', icon: 'campaign' },
  { id: 'elite', feature: 'elite', textKey: 'elite', screen: 'campaign', testId: 'home-elite', icon: 'elite' },
  { id: 'resonance', feature: 'resonance', textKey: 'resonance', screen: 'resonance', testId: 'home-resonance', icon: 'codex' },
  { id: 'idle', feature: '', textKey: 'idle', screen: 'home', testId: 'home-idle', tutorial: 'idle-chest', icon: 'bag' },
  { id: 'summon', feature: 'summon', textKey: 'summon', screen: 'summon', testId: 'home-summon', tutorial: 'map-summon', icon: 'nav_summon' },
  { id: 'quests', feature: 'quests', textKey: 'quests', screen: 'quests', testId: 'map-quests', tutorial: 'map-quests', icon: 'quests' },
  { id: 'mail', feature: '', textKey: 'mail', screen: 'mail', testId: 'map-mail', icon: 'mail' },
  { id: 'shop', feature: 'shop', textKey: 'shop', screen: 'shop', testId: 'home-shop', icon: 'shop' },
  { id: 'equipment', feature: 'equipment', textKey: 'equipment', screen: 'equipment', testId: 'home-equipment', tutorial: 'map-equipment', icon: 'equipment' },
  { id: 'dungeons', feature: 'dungeon_gold', textKey: 'dungeons', screen: 'dungeons', testId: 'home-dungeons', tutorial: 'map-dungeons', icon: 'dungeons' },
  { id: 'tower', feature: 'tower', textKey: 'tower', screen: 'tower', testId: 'home-tower', icon: 'tower' },
  { id: 'puzzle', feature: 'puzzle', textKey: 'puzzle', screen: 'puzzle', testId: 'home-puzzle', icon: 'puzzle' },
  { id: 'codex', feature: 'codex', textKey: 'codex', screen: 'codex', testId: 'home-codex', icon: 'codex' },
  { id: 'arena', feature: 'arena', textKey: 'arena', screen: 'arena', testId: 'home-arena', icon: 'arena' },
  { id: 'gate', feature: 'gate', textKey: 'gate', screen: 'gate', testId: 'home-gate', icon: 'gate' },
  { id: 'boss', feature: 'world_boss', textKey: 'boss', screen: 'boss', testId: 'home-boss', icon: 'boss' },
  { id: 'expedition', feature: 'expedition', textKey: 'expedition', screen: 'expedition', testId: 'home-expedition', icon: 'expedition' },
  { id: 'maze', feature: 'maze', textKey: 'maze', screen: 'maze', testId: 'home-maze', icon: 'puzzle' },
  { id: 'fortune', feature: 'fortune', textKey: 'fortune', screen: 'fortune', testId: 'home-fortune', icon: 'codex' },
  ...(MARKET_ART_READY ? [{ id: 'market', feature: 'market', textKey: 'market', screen: 'market', testId: 'home-market', icon: 'shop' } as const] : []),
  ...(DORM_ART_READY ? [{ id: 'dorm', feature: 'dorm', textKey: 'dorm', screen: 'dorm', testId: 'home-dorm', icon: 'nav_home' } as const] : [])
];

/** Công trình ứng với một khóa unlockFocus (FeatureId như dungeon_gold, hoặc id công trình). */
export function buildingFor(key: string): BuildingDef | undefined {
  return BUILDINGS.find(b => b.feature === key) ?? BUILDINGS.find(b => b.id === key);
}

/** Một điểm trên bản đồ theo map.json: x, y theo phần trăm bề rộng, chiều cao toàn bản đồ; w là bề rộng vùng chạm theo phần trăm. */
export interface MapSpot { x: number; y: number; w: number }

export interface HomeMapData {
  /** Các tấm tranh nền nối dọc từ trên xuống (đường dẫn trong public), cùng bề rộng; aspect là cao chia rộng của cả bản đồ. */
  tiles: string[];
  aspect: number;
  /** Điểm mở màn khi vào Nhà (phần trăm chiều cao). */
  startY: number;
  spots: Partial<Record<BuildingId, MapSpot>>;
  /**
   * Vùng sương phủ công trình chưa mở: ảnh đám mây (images là các biến thể, chọn theo công trình), w là bề rộng tối thiểu theo
   * phần trăm bề rộng bản đồ; bề rộng thật = max(w, spot.w x fit); stack là số đám chồng lệch lên xuống tại tâm công trình.
   */
  mist?: { image?: string; images?: string[]; w: number; fit?: number; stack?: number };
  /** Đường đi theo phần trăm [x, y] (art-home-map ghi; home-life cho con rối đi, bản đồ tạm vẽ thành đường). */
  paths?: [number, number][][];
}

/**
 * Bản đồ tạm khi map.json chưa có tranh: núi xa trên cùng (Tháp, Hang Boss), giữa là phố, quảng trường có rương,
 * cổng thành gần đáy để người mới thấy lối. Tránh 8 phần trăm trên và dưới vì lớp cố định che khi cuộn tới mép.
 */
export const FALLBACK_SPOTS: Record<BuildingId, MapSpot> = {
  tower: { x: 70, y: 10, w: 30 },
  boss: { x: 24, y: 13, w: 30 },
  resonance: { x: 50, y: 20, w: 28 },
  arena: { x: 24, y: 27, w: 30 },
  gate: { x: 75, y: 29, w: 30 },
  elite: { x: 30, y: 37, w: 30 },
  expedition: { x: 75, y: 40, w: 30 },
  puzzle: { x: 22, y: 47, w: 28 },
  codex: { x: 72, y: 50, w: 28 },
  dungeons: { x: 30, y: 57, w: 30 },
  equipment: { x: 74, y: 59, w: 28 },
  idle: { x: 50, y: 67, w: 30 },
  summon: { x: 18, y: 71, w: 28 },
  shop: { x: 82, y: 72, w: 28 },
  quests: { x: 25, y: 80, w: 28 },
  mail: { x: 76, y: 81, w: 28 },
  campaign: { x: 50, y: 89, w: 36 },
  maze: { x: 50, y: 53.2, w: 30 },
  fortune: { x: 15.5, y: 89, w: 18 },
  market: { x: 88, y: 86.6, w: 18 },
  dorm: { x: 57.5, y: 81, w: 18 }
};

/** Thứ tự con đường tạm nối các công trình, từ cổng thành đi lên núi (vẽ khi chưa có tranh). */
export const FALLBACK_ROAD: BuildingId[] = [
  'campaign', 'quests', 'summon', 'idle', 'shop', 'mail', 'idle', 'dungeons', 'puzzle', 'codex', 'equipment', 'codex',
  'elite', 'expedition', 'gate', 'arena', 'resonance', 'boss', 'resonance', 'tower'
];
