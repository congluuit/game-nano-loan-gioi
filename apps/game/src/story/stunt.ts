// Chữ của stunt mùa 2 "Hội chiếm app" (18 tới). Giao diện stunt làm ở đọc từ đây.
// Giọng: Hội Nhà Phát Hành Láo dán quảng cáo láo lên app, Thực Tập Sinh xin lỗi. Láo nhưng không lừa: nút "Để sau" tặng
// kim cương thật, nút "Cập nhật" đưa tới chương 15 hoặc sự kiện thật, không giả nút thanh toán, không giục nạp.
// Mọi câu tối đa 60 ký tự (lint.ts), riêng chữ chen tiêu đề tối đa 14 ký tự.
import type { Line } from './types';

export const STUNT_TAKEOVER = {
  /** Tiêu đề hộp thoại Thông Báo Cập Nhật nhảy ra. */
  popupTitle: 'Thông Báo Cập Nhật',
  /** Thân hộp thoại, xoay vòng. */
  popupBody: [
    'Đã có Bản Cập Nhật 2. Cập nhật ngay để trải nghiệm.',
    'Phiên bản của sếp đã cũ một ngày. Cập nhật ngay.',
    'Cập nhật để nhận quà. Quà là được cập nhật.',
    'Bản mới sửa lỗi bấm Để sau. Vui lòng bấm Cập nhật.',
    'Chín mươi chín phần trăm người chơi đã cập nhật. Thật đấy.'
  ],
  buttonLater: 'Để sau',
  buttonUpdate: 'Cập nhật',
  /** Bấm "Để sau" và còn lượt nhận 5 kim cương, xoay vòng. */
  laterGift: [
    'Đã để sau. Tặng sếp 5 kim cương vì kiên nhẫn.',
    'Để sau thành công. Thực Tập Sinh gửi bù 5 kim cương.',
    'Sếp lại để sau. Hội tức lắm, em gửi sếp 5 kim cương.'
  ],
  /** Bấm "Để sau" khi hết lượt kim cương trong ngày. */
  laterNoGift: [
    'Đã để sau. Quà hôm nay hết rồi, mai em bù tiếp.',
    'Để sau thành công. Hộp thoại sẽ quay lại, nó lì lắm.'
  ],
  /** Bấm "Cập nhật": đi tới chương 15 hoặc sự kiện Gỡ Quảng Cáo. */
  updateGo: [
    'Đang đưa sếp tới chỗ gỡ quảng cáo. Không cài gì cả.',
    'Cập nhật thật là đi đánh Bản Cập Nhật 2. Mời sếp.'
  ],
  /** Chữ chen vào tiêu đề màn khi stunt bật, tối đa 14 ký tự. */
  titleInsert: ['Tải ngay', 'Cập nhật ngay', 'Miễn phí', 'Chỉ hôm nay'],
  /** Chữ nhỏ dưới công tắc tắt stunt trong Cài đặt. */
  settingsHint: 'Tắt giao diện Hội chiếm app. Game chơi như thường.'
};

/** Câu bong bóng trên màn Nhà khi stunt bật: con rối nói với nhau về chuyện app bị chiếm. Người nói là id trong speakers.ts hoặc tướng. */
export const STUNT_HOME_LINES: Line[] = [
  { who: 'thong_bao_cap_nhat', text: 'Để sau hay Cập nhật? Chọn đi, tôi đứng đây cả ngày.' },
  { who: 'tts', text: 'Sếp ơi, Hội dán quảng cáo khắp Nhà rồi. Em đang gỡ.' },
  { who: 'tts', text: 'Mỗi trận thắng gỡ được một biển. Cả máy chủ cùng gỡ ạ.' },
  { who: 'chot_rut', text: 'Bốn ngày thôi, GM. Bốn ngày app này là của Hội.' },
  { who: 'he_thong', text: 'Phát hiện chữ Tải ngay trên mái nhà. Chưa gỡ được.' }
];

/** Thực Tập Sinh nói khi stunt hết (cả máy chủ gỡ đủ biển hoặc hết ngày 21/01). Thư xin lỗi kèm quà nằm ở mail.vi.json. */
export const STUNT_END_LINES: Line[] = [
  { who: 'he_thong', text: 'Đã gỡ hết quảng cáo. Giao diện trở về bình thường.' },
  { who: 'tts', text: 'Xong rồi sếp. Em xin lỗi vì mấy ngày vừa rồi.' },
  { who: 'tts', text: 'Hộp thoại kia em mở cửa sổ đuổi ra rồi. Nó còn vẫy tay.' },
  { who: 'thong_bao_cap_nhat', text: 'Để sau nhé. Tôi sẽ quay lại.', mood: 'whisper' },
  { who: 'tts', text: 'Em gửi thư xin lỗi kèm quà rồi. Sếp mở hộp thư nhé.' }
];
