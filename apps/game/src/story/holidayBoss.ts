// Câu của boss đầu đội Boss Sự Kiện theo lễ (lễ nào ra lễ nấy). Khóa là id lễ trong holidays.json.
// start: bong bóng lúc mở trận. win: người chơi thắng (boss chịu thua). lose: người chơi thua (boss đắc ý).
// Tối đa 60 ký tự như câu thoại xoay vòng (lint.ts). Chỉ dùng tục lệ bền của lễ, không meme theo mùa.
// Màn Boss Sự Kiện chưa gọi holidayBossLine; App nối vào kết quả trận như bossLine của chiến dịch.

export type HolidayBossMoment = 'start' | 'win' | 'lose';
export type HolidayBossLines = Record<HolidayBossMoment, string[]>;

export const HOLIDAY_BOSS_LINES: Record<string, HolidayBossLines> = {
  // Niên Thú (thay Ngưu Ma Vương), hộ tống Hồng Hài Nhi "Đòi Lì Xì", Trư Bát Giới "Ăn Tết Sớm". Sợ màu đỏ và tiếng trống.
  tet: {
    start: [
      'Năm hết Tết đến. Ta xuống núi đòi lễ đây.',
      'Lễ năm nay đâu? Không có thì ta tự lấy.',
      'Nhà nào chưa treo câu đối đỏ, ta ghé trước.'
    ],
    win: [
      'Đỏ quá! Câu đối đâu ra mà nhiều thế!',
      'Thôi thôi, tắt trống đi. Ta về núi ăn Tết.',
      'Năm sau ta quay lại. Nhớ cất hết đồ màu đỏ.'
    ],
    lose: [
      'Không trống, không câu đối. Năm nay dễ quá.',
      'Lì xì của các ngươi, ta nhận cả rồi.',
      'Về treo câu đối đỏ đi rồi hãy đánh ta.'
    ]
  },
  // Ông Già Tuyết Hàng Nhái (Hội đóng giả, túi quà rỗng), xe do Xe Kéo Ngược kéo, Bot Đếm Tim đội mũ Noel.
  noel: {
    start: [
      'Ho ho ho. Quà về rồi đây. Đừng ai mở vội.',
      'Ta là Ông Già Tuyết chính hãng. Đừng soi râu.',
      'Túi quà to thế này. Đừng hỏi bên trong có gì.'
    ],
    win: [
      'Râu giả rơi rồi. Đừng ai chụp ảnh!',
      'Túi quà rỗng thật. Ta cũng mới biết.',
      'Xe kéo lùi mất rồi. Ta đi bộ về vậy.'
    ],
    lose: [
      'Quà của GM đây. Một cái túi, hơi rỗng.',
      'Ho ho ho. Quà đã giao, túi rỗng nhé.',
      'Xe đỗ đúng chỗ, quà giao đúng hẹn. Hẹn năm sau.'
    ]
  },
  // Chú Cuội giữ ghế boss, hộ tống Hằng Nga (sau ngày ra mắt) và Thằng Bờm "Rước Đèn".
  trung_thu: {
    start: [
      'Trăng năm nay tròn nhất lịch sử. Tin tôi.',
      'Tôi ngồi gốc đa xem rước đèn. Ai qua thì đánh.',
      'Bánh nướng này tôi tự làm. Thật đấy.'
    ],
    win: [
      'Thua rồi. Nhưng tôi kể lại thì tôi thắng.',
      'Cây đa ơi, kéo tôi lên trăng đi.',
      'Được rồi, phá cỗ đi. Lần này tôi nói thật.'
    ],
    lose: [
      'Thắng rồi. Lần này không phải nói dối đâu.',
      'Mời GM ngồi gốc đa nghe tôi kể tiếp.',
      'Rước đèn xong rồi hãy quay lại nhé.'
    ]
  },
  // Bạch Cốt Tinh, hộ tống Tiểu Yêu Hóa Trang.
  halloween: {
    start: [
      'Hóa trang à? Tôi đổi lốt ba lần mỗi ngày.',
      'Cho kẹo hay bị phá? Nick nào của tôi cũng chọn phá.',
      'Tiểu yêu, hóa trang xong chưa? Ra sân đi.'
    ],
    win: [
      'Lốt này hỏng rồi. Để tôi đổi nick khác.',
      'Kẹo đâu? Thua thì cũng phải có kẹo chứ.',
      'Lần thứ ba bị nhận ra. Tôi về đổi lốt.'
    ],
    lose: [
      'Hóa trang đẹp thế này, ai nhận ra được tôi.',
      'Kẹo của GM, tôi thu hết rồi nhé.',
      'Về hóa trang lại đi rồi tính.'
    ]
  }
};

const turn = new Map<string, number>();

/** Câu kế tiếp của boss lễ `holidayId` ở thời điểm `moment`, xoay vòng không lặp câu vừa nói. Lễ không có boss trả undefined. */
export function holidayBossLine(holidayId: string, moment: HolidayBossMoment): string | undefined {
  const list = HOLIDAY_BOSS_LINES[holidayId]?.[moment];
  if (!list?.length) return undefined;
  const key = `${holidayId}.${moment}`;
  const i = turn.get(key) ?? 0;
  turn.set(key, i + 1);
  return list[i % list.length];
}
