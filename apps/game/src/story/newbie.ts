// Cảnh luồng người mới (packages/data newbie.json): tướng khách cốt truyện vào và rời đội ở chương 1, mở Miếu
// Chiêu Mộ sau ải 1-4 (dời từ 1-10, id cảnh giữ nguyên cho save đã xem). Tách khỏi CHAPTER_SCENES vì mỗi chương giữ đúng 6 cảnh chính; scenesFor, pendingScenes
// chiếu cảnh ở đây sau cảnh chương cùng ải. Khách: Lữ Bố, Gia Cát Lượng ải 1, 2; Lưu Bị tới ải 5 rồi quay lại ải 10.
import type { Scene } from './types';

export const NEWBIE_SCENES: Scene[] = [
  {
    id: 'c1_guest_join', stage: '1-1', when: 'before',
    lines: [
      { who: 'lu_bo', text: 'Tôi chỉ ghé chơi thử hai trận. Muốn giữ tôi thì đọc kỹ gói Nạp Đầu.' },
      { who: 'gia_cat_luong', text: 'Tôi cũng là khách mời. Hai trận đầu tôi tính giúp, sau đó tính tiền.' },
      { who: 'tts', text: 'Sếp ơi, nhân viên chính thức chỉ có ông heo với ông say thôi ạ.' }
    ]
  },
  {
    id: 'c1_guest_leave', stage: '1-3', when: 'before',
    lines: [
      { who: 'lu_bo', text: 'Hết giờ dùng thử. Tôi về banner đây, nhớ tôi thì nạp.' },
      { who: 'gia_cat_luong', text: 'Tôi đi xem miếu Chiêu Mộ sửa xong chưa. Qua ải 4 là có miếu.' },
      { who: 'luu_bi', text: 'Còn ba anh em mình. Đủ thề rồi, thiếu đánh thì tính sau.' }
    ]
  },
  {
    id: 'c1_luu_bi_leave', stage: '1-6', when: 'before',
    lines: [
      { who: 'luu_bi', text: 'Tôi phải đi tìm hai em thật. Hai anh giữ vườn đào giúp tôi.' },
      { who: 'tru_bat_gioi', text: 'Giữ vườn hết đào à? Được, việc nhẹ đúng chuyên môn.' },
      { who: 'vo_tong', text: 'Đi đi. Có rượu thì gửi về một bình.' },
      { who: 'tts', text: 'Từ giờ đội nhà tự gánh. Sếp nhớ lên cấp cho cả đội ở màn Tướng.' }
    ]
  },
  {
    id: 'c1_luu_bi_back', stage: '1-10', when: 'before',
    lines: [
      { who: 'luu_bi', text: 'Chưa tìm thấy hai em, nhưng nghe tin có boss nên tôi quay về.' },
      { who: 'vo_tong', text: 'Về đúng lúc. Đánh xong boss này có thêm phù chiêu mộ.' }
    ]
  },
  {
    id: 'c1_summon_open', stage: '1-4', when: 'after',
    lines: [
      { who: 'he_thong', text: 'Miếu Chiêu Mộ đã mở. Lượt Thiên Thư đầu tiên: chắc chắn ra SSR.' },
      { who: 'tts', text: 'Thật ạ, lần này không phải quảng cáo. Sếp có sẵn phù điểm danh rồi.' },
      { who: 'luu_bi', text: 'Tôi sắp phải đi tìm hai em. Sếp tuyển thêm người cho đội đỡ mệt.' },
      { who: 'tru_bat_gioi', text: 'Tuyển ai thì tuyển, miễn đừng ai ăn nhiều hơn tôi.' }
    ]
  }
];
