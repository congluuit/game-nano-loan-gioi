// Chữ màn Nhà, màn chào và bảng thông báo: text/home.vi.json, text/notices.vi.json (ịch bản viết).
// Khóa buildings theo BuildingId ở apps/game/src/app/home/buildings.ts; unlock theo FeatureId của unlocks.json (2 dòng hài).
import homeTextJson from './text/home.vi.json';
import noticesJson from './text/notices.vi.json';

export interface HomeBuildingText {
  /** Biển tên bút lông. */
  name: string;
  /** Dòng phụ ngắn dưới biển (có thể rỗng). */
  sub: string;
  /** Câu bảo trì hài khi công trình còn khóa (chọn một theo ngày hoặc ngẫu nhiên). */
  locked: string[];
}

export interface HomeText {
  buildings: Record<string, HomeBuildingText>;
  /** Hai dòng hài cho popup mở khóa theo FeatureId. */
  unlock: Record<string, string[]>;
  /** Nhãn icon hai cột và nút góc màn Nhà. */
  rail: Record<string, string>;
  mainline: { label: string };
}

export type NoticeTab = 'update' | 'notice' | 'mail';

export interface NoticeItem { id: string; tab: NoticeTab; date: string; title: string; body: string[] }

export interface NoticesText {
  /** Phiên bản hiện ở chip màn chào. */
  version: string;
  tabs: Record<NoticeTab, string>;
  items: NoticeItem[];
}

const homeText = homeTextJson as unknown as HomeText;
const notices = noticesJson as unknown as NoticesText;

export function homeTextOf(): HomeText {
  return homeText;
}

/** Chữ một công trình; thiếu thì lấy id làm tên. */
export function buildingTextOf(id: string): HomeBuildingText {
  return homeText.buildings[id] ?? { name: id, sub: '', locked: [] };
}

export function noticesOf(): NoticesText {
  return notices;
}
