// Dùng chung cho trang Lịch mùa (pages/Seasons.tsx) và API giả (mock.ts).
// - LiveSeasonsBody: thân PUT /v1/admin/live/seasons, chép lại kiểu của @nxt/core net-admin.ts.
// - sampleHolidayEvents: bản lễ mẫu chỉ dùng khi chạy ?mock=1 mà dữ liệu chưa có lễ (holidays.json rỗng tới khi core-le xong), để
//   trang có đủ trạng thái khi chụp màn. Bản thật luôn lấy từ eventsData.events có def.holiday.
import type { EventDef } from '@nxt/data';
import { economy } from '@nxt/data';

/** Thân PUT /v1/admin/live/seasons: kiểu chung ở @nxt/core net-admin.ts (ghép). */
export type { LiveSeasonsBody } from '@nxt/core';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Tên lễ dự phòng khi text chưa có (viết chữ thật ở text/events.vi.json). */
export const HOLIDAY_NAMES: Record<string, string> = {
  tet: 'Tết Nguyên Đán',
  dien_anh_304: 'Lễ Điện Ảnh 30/4',
  dien_anh_29: 'Lễ Điện Ảnh 2/9',
  trung_thu: 'Trung Thu',
  halloween: 'Halloween',
  noel: 'Noel và Năm Mới'
};

/** Ngày lễ mẫu (MM-DD dương lịch) theo năm; lễ âm lịch lấy vài năm gần. before, days như HolidayRule. */
const SAMPLE: Array<{ id: string; dates: Record<number, string>; before: number; days: number }> = [
  { id: 'tet', dates: { 2027: '02-06', 2028: '01-26' }, before: 3, days: 10 },
  { id: 'dien_anh_304', dates: { 2027: '04-30', 2028: '04-30' }, before: 2, days: 5 },
  { id: 'dien_anh_29', dates: { 2027: '09-02', 2028: '09-02' }, before: 2, days: 5 },
  { id: 'trung_thu', dates: { 2027: '09-15', 2028: '10-03' }, before: 4, days: 7 },
  { id: 'halloween', dates: { 2026: '10-31', 2027: '10-31', 2028: '10-31' }, before: 4, days: 7 },
  { id: 'noel', dates: { 2026: '12-24', 2027: '12-24', 2028: '12-24' }, before: 2, days: 10 }
];

/** Bản lễ mẫu dạng EventDef cố định (id `<lễ>_<năm>`, start, end 05:00 giờ Việt Nam, holiday). */
export function sampleHolidayEvents(): EventDef[] {
  const shift = (economy.daily.utcOffsetHours - economy.daily.resetHour) * HOUR;
  const out: EventDef[] = [];
  for (const h of SAMPLE) {
    for (const [y, md] of Object.entries(h.dates)) {
      const start = Date.parse(`${y}-${md}T00:00:00Z`) - shift - h.before * DAY;
      out.push({
        id: `${h.id}_${y}`,
        holiday: h.id,
        start: new Date(start).toISOString(),
        end: new Date(start + h.days * DAY).toISOString()
      } as unknown as EventDef);
    }
  }
  return out.sort((a, b) => Date.parse(a.start!) - Date.parse(b.start!));
}
