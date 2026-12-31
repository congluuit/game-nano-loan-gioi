// Kịch bản 10 chương của mùa 1, gắn theo nhãn ải ("1-1" đến "10-30", 30 ải mỗi chương). Mùa 2 (chương 11 đến 15) ở chapters-s2.ts.
// Mỗi chương: mở đầu trước ải 1, chen giữa trước ải 15, boss chương trước ải 30, thua boss, sau ải 30, kết chương.
// Id cảnh giữ từ thang cũ 10 ải mỗi chương vì save đã ghi story.seen theo id. Câu boss nhỏ ải 10, 20 ở bossLines.ts.
// Quy tắc giọng văn
import { SEASON2_SCENES } from './chapters-s2';
import type { Scene } from './types';

export const CHAPTER_SCENES: Scene[] = [
  // Chương 1. Tam Quốc gộp nhầm
  {
    id: 'c1_intro', stage: '1-1', when: 'before', title: 'Chương 1. Tam Quốc gộp nhầm',
    lines: [
      { who: 'tts', text: 'Chương 1, Tam Quốc. Bản này lỗi nặng nhất, em xin lỗi trước.' },
      { who: 'luu_bi', text: 'Sếp có thấy hai em tôi đâu không? Một mặt đỏ, một râu rậm.' },
      { who: 'tts', text: 'Hai anh ấy chưa ra mắt ạ. Đang nằm ở banner sau.' },
      { who: 'tru_bat_gioi', text: 'Vườn đào hả? Đào đâu? Cho tôi kết nghĩa với quả to nhất.' },
      { who: 'vo_tong', text: 'Kết nghĩa thì phải có rượu. Không rượu không thề.' },
      { who: 'luu_bi', text: 'Thôi được. Không cầu sinh cùng ngày, chỉ cầu nhận lương cùng ngày.' },
      { who: 'he_thong', text: 'Đã lập bang: Vườn Đào Gộp Nhầm. Thành viên: 3. Đào còn lại: 0.' },
      { who: 'tru_bat_gioi', text: 'Hết đào rồi thì đánh nhanh, còn về ăn cơm.' },
      { who: 'tts', text: 'Phía trước có quân lạc truyện. Sếp xếp trận giúp em nhé.' }
    ]
  },
  {
    id: 'c1_mid', stage: '1-15', when: 'before',
    lines: [
      { who: 'vo_tong', text: 'Đi mười lăm ải rồi mà chưa gặp con hổ nào. Truyện gì kỳ vậy?' },
      { who: 'tts', text: 'Đây là Tam Quốc ạ. Ở đây chỉ có hổ tướng thôi.' },
      { who: 'vo_tong', text: 'Hổ tướng cũng là hổ. Tôi đánh được.' }
    ]
  },
  {
    id: 'c1_boss', stage: '1-30', when: 'before',
    lines: [
      { who: 'he_thong', text: 'Cảnh báo: phát hiện tướng SSR có kích thước bất thường.', mood: 'glitch' },
      { who: 'boss_lu_bo', text: 'Tôi không mập. Đây là lỗi hiển thị.', mood: 'shout' },
      { who: 'luu_bi', text: 'Lữ Bố? Lần này anh làm cho ai vậy?' },
      { who: 'boss_lu_bo', text: 'Cho bên trả lương cao nhất. Tuần này là một cái quảng cáo.' },
      { who: 'boss_lu_bo', text: 'Họ hứa sẽ in chữ to: Lữ Bố thật, không mập. Tôi ký luôn.' },
      { who: 'tru_bat_gioi', text: 'Quảng cáo nói gì cũng tin. Giống tôi ghê.' }
    ]
  },
  {
    id: 'c1_boss_lose', stage: '1-30', when: 'lose', once: true,
    lines: [
      { who: 'boss_lu_bo', text: 'Thấy chưa? Hiển thị lỗi chứ võ không lỗi. Về xếp lại đi.' },
      { who: 'tts', text: 'Sếp thử đưa tướng máu trâu lên hàng trước xem ạ.' }
    ]
  },
  {
    id: 'c1_boss_after', stage: '1-30', when: 'after',
    lines: [
      { who: 'boss_lu_bo', text: 'Thua rồi. Theo luật, tôi chuyển việc sang đội các anh.' },
      { who: 'luu_bi', text: 'Anh đổi chủ lần này là lần thứ mấy?' },
      { who: 'lu_bo', text: 'Lần thứ tư. Nhưng chỗ này có treo máy, tôi ở lâu.' },
      { who: 'he_thong', text: 'Lỗi hiển thị đã sửa được 30%. Lữ Bố vẫn hơi mập.', mood: 'glitch' }
    ]
  },
  {
    id: 'c1_outro', stage: '1-30', when: 'after', ticket: true,
    lines: [
      { who: 'tts', text: 'Chương 1 dọn xong 60%. Phần còn lại em ghi là tính năng.' },
      { who: 'lu_bo', text: 'Ai thuê tôi à? Một cái chốt biết nói. Nó tự rút ra rồi biến mất.' },
      { who: 'tts', text: 'Chốt biết nói? Chết rồi. Hội Nhà Phát Hành Láo.', mood: 'whisper' },
      { who: 'luu_bi', text: 'Mới nghe tên đã thấy không thật.' },
      { who: 'tts', text: 'Họ sống nhờ quảng cáo game lừa đảo. Server càng loạn họ càng vui.' },
      { who: 'tru_bat_gioi', text: 'Chương sau có gì ăn không? Không có thì tôi treo máy ở đây.' },
      { who: 'tts', text: 'Chương 2 là Tây Du. Nhà anh đấy, anh Trư.' },
      { who: 'tru_bat_gioi', text: 'Thôi chết. Sư phụ tôi ở đó. Ông ấy nói nhiều lắm.' }
    ]
  },

  // Chương 2. Tây Du bản vá lỗi
  {
    id: 'c2_intro', stage: '2-1', when: 'before', title: 'Chương 2. Tây Du bản vá lỗi',
    lines: [
      { who: 'duong_tang', text: 'A di đà Phật. Thí chủ là GM mới? Bần tăng nói ngắn thôi.' },
      { who: 'tru_bat_gioi', text: 'Sư phụ nói ngắn là nói tới tối đấy sếp.' },
      { who: 'duong_tang', text: 'Bần tăng đi thỉnh kinh. Kinh về rồi, nhưng là bản patch note.' },
      { who: 'tts', text: 'Dạ, bản đó dài 81 trang. Mỗi trang là một kiếp nạn ạ.' },
      { who: 'duong_tang', text: 'Trang 1: giảm sức mạnh Tôn Ngộ Không. Ai ký cái này?' },
      { who: 'tts', text: 'Không ai ký. Server tự gộp, tự nerf, tự xin lỗi.' },
      { who: 'tru_bat_gioi', text: 'Mà sư huynh đâu? Từ lúc gộp server chưa thấy về.' },
      { who: 'he_thong', text: 'Tôn Ngộ Không: đang tải. Tiến độ: 99%. Đã ba ngày.', mood: 'glitch' },
      { who: 'duong_tang', text: 'Con khỉ này. Thôi, thầy trò mình đi trước, sếp dẫn đường.' }
    ]
  },
  {
    id: 'c2_mid', stage: '2-15', when: 'before',
    lines: [
      { who: 'tao_thao', text: 'Ai vừa nhắc tôi?' },
      { who: 'duong_tang', text: 'Không ai cả. Bần tăng đang đọc patch note.' },
      { who: 'tao_thao', text: 'Tôi tỉnh dậy ở Hoa Quả Sơn, xung quanh toàn khỉ. Không tin ai được.' },
      { who: 'tru_bat_gioi', text: 'Khỉ ở đây hiền lắm. Trừ một con.' }
    ]
  },
  {
    id: 'c2_boss', stage: '2-30', when: 'before',
    lines: [
      { who: 'he_thong', text: 'Phát hiện Tôn Ngộ Không. Tiến độ tải: 100%.', mood: 'glitch' },
      { who: 'boss_giat_lag', text: 'Lão. Tôn. Đây.', mood: 'glitch' },
      { who: 'tru_bat_gioi', text: 'Sư huynh? Sao sư huynh nói chậm vậy?' },
      { who: 'boss_giat_lag', text: 'Ta. Không phải. Khỉ. Ta. Là. Giật Lag.', mood: 'glitch' },
      { who: 'duong_tang', text: 'Nó mặc nhầm da của Ngộ Không. Yêu quái nào cũng thích mặc đồ người khác.' },
      { who: 'tts', text: 'Nó cứ vài giây lại đứng hình. Sếp đánh lúc nó đứng là được ạ.' },
      { who: 'boss_giat_lag', text: 'Kết. Nối. Không. Ổn. Định.', mood: 'glitch' }
    ]
  },
  {
    id: 'c2_boss_lose', stage: '2-30', when: 'lose', once: true,
    lines: [
      { who: 'boss_giat_lag', text: 'Ha. Ha. Ha. Câu này. Tải xong. Rồi.', mood: 'glitch' },
      { who: 'tts', text: 'Sếp thêm tướng đánh nhanh, tranh lúc nó đứng hình ạ.' }
    ]
  },
  {
    id: 'c2_boss_after', stage: '2-30', when: 'after',
    lines: [
      { who: 'boss_giat_lag', text: 'Mất. Kết. Nối.', mood: 'glitch' },
      { who: 'he_thong', text: 'Yêu Quái Giật Lag đã thoát. Đang tải lại Tôn Ngộ Không.' },
      { who: 'ton_ngo_khong', text: 'Lão Tôn đây! Tôi tới từ nãy, máy sếp load chậm thôi.', mood: 'shout' },
      { who: 'duong_tang', text: 'Con khỉ, con đi đâu ba ngày nay?' },
      { who: 'ton_ngo_khong', text: 'Kẹt ở màn hình chờ. Có một cái quảng cáo không tắt được.' }
    ]
  },
  {
    id: 'c2_outro', stage: '2-30', when: 'after', ticket: true,
    lines: [
      { who: 'tts', text: 'Chương 2 dọn xong. Patch note còn 80 trang chưa ai đọc.' },
      { who: 'duong_tang', text: 'Bần tăng đọc hết rồi. Trang 47 có một dòng lạ.' },
      { who: 'duong_tang', text: 'Bản cập nhật này do Hội Nhà Phát Hành Láo tài trợ.' },
      { who: 'ton_ngo_khong', text: 'Cái quảng cáo kẹt tôi cũng ghi tên hội đó.' },
      { who: 'tru_bat_gioi', text: 'Hội này đi đâu cũng có. Như mùi cơm.' },
      { who: 'tts', text: 'Em xem bản đồ rồi. Họ vừa ghé Lương Sơn Bạc.' },
      { who: 'ton_ngo_khong', text: 'Lương Sơn? Một trăm lẻ tám ông, đánh vui đấy.' },
      { who: 'tts', text: 'Giờ còn ba mươi sáu thôi ạ. Lỗi gộp server, em xin lỗi.' }
    ]
  },

  // Chương 3. Lương Sơn còn 36 vị
  {
    id: 'c3_intro', stage: '3-1', when: 'before', title: 'Chương 3. Lương Sơn còn 36 vị',
    lines: [
      { who: 'tts', text: 'Chương 3, Lương Sơn Bạc. Một trăm lẻ tám vị gộp còn ba mươi sáu.' },
      { who: 'vo_tong', text: 'Tôi đếm rồi. Tôi vẫn còn. Nhưng anh em tôi mất bảy chục người.' },
      { who: 'lu_bo', text: 'Gộp nhân sự à? Tôi hiểu cảm giác này.' },
      { who: 'luu_bi', text: 'Mất anh em là đau nhất. Tôi khóc trước nhé.' },
      { who: 'vo_tong', text: 'Giờ ai cũng sợ mình là người bị xóa tiếp theo.' },
      { who: 'he_thong', text: 'Thông báo: tướng không đánh nhau sẽ bị đánh dấu không hoạt động.' },
      { who: 'vo_tong', text: 'Nghe chưa? Phải đánh. Không đánh là mất tên.' },
      { who: 'tts', text: 'Thế thì đánh có tổ chức. Sếp xếp trận giúp em.' }
    ]
  },
  {
    id: 'c3_mid', stage: '3-15', when: 'before',
    lines: [
      { who: 'he_thong', text: 'Có thư mới từ Tống Giang.' },
      { who: 'tong_giang', text: 'Anh em ở lại mạnh khỏe. Ta đi chiêu an.' },
      { who: 'tong_giang', text: 'Bên kia hứa ký hợp đồng, có lương, có skin, có bảo hiểm.' },
      { who: 'lu_bo', text: 'Có skin à? Thư có ghi số liên hệ không?' },
      { who: 'tts', text: 'Có một dòng rất nhỏ dưới chân thư: Hội Nhà Phát Hành Láo.', mood: 'whisper' }
    ]
  },
  {
    id: 'c3_boss', stage: '3-30', when: 'before',
    lines: [
      { who: 'boss_vo_tong', text: 'Hổ đâu? Không có hổ thì đánh anh.', mood: 'shout' },
      { who: 'vo_tong', text: 'Khoan. Ông kia là tôi à?' },
      { who: 'tts', text: 'Lúc gộp server, anh bị nhân đôi ạ. Bản kia say từ hôm đó.' },
      { who: 'boss_vo_tong', text: 'Nghe nói một trong hai đứa sẽ bị xóa. Nên ta uống trước.' },
      { who: 'vo_tong', text: 'Uống mười tám bát rồi mới đánh. Đúng là tôi thật.' },
      { who: 'boss_vo_tong', text: 'Bát thứ mười chín là anh!', mood: 'shout' }
    ]
  },
  {
    id: 'c3_boss_lose', stage: '3-30', when: 'lose', once: true,
    lines: [
      { who: 'boss_vo_tong', text: 'Say vẫn thắng. Rót thêm bát nữa!', mood: 'shout' },
      { who: 'tts', text: 'Bản say đánh mạnh lắm. Sếp dồn tướng máu trâu lên chặn trước ạ.' }
    ]
  },
  {
    id: 'c3_boss_after', stage: '3-30', when: 'after',
    lines: [
      { who: 'boss_vo_tong', text: 'Ta thua rồi. Ta bị xóa à?' },
      { who: 'vo_tong', text: 'Không ai bị xóa. Về đội tôi, hai anh em mình thay nhau say.' },
      { who: 'he_thong', text: 'Đã gộp hai Võ Tòng thành một. Tửu lượng cộng dồn.' },
      { who: 'vo_tong', text: 'Ơ. Tôi thấy hơi chóng mặt.' }
    ]
  },
  {
    id: 'c3_outro', stage: '3-30', when: 'after', ticket: true,
    lines: [
      { who: 'tts', text: 'Chương 3 dọn xong. Không ai bị xóa thêm. Em mừng muốn khóc.' },
      { who: 'luu_bi', text: 'Khóc đi, tôi khóc cùng. Khóc chung đỡ tốn nước mắt.' },
      { who: 'chu_du', text: 'Còn Tống Giang? Đi chiêu an rồi thì sao?' },
      { who: 'tts', text: 'Hội đưa ông ấy sang chương Giang Hồ, làm khách mời đại hội võ lâm.' },
      { who: 'lu_bo', text: 'Đại hội có giải thưởng không? Tôi đăng ký.' },
      { who: 'tts', text: 'Năm nay bầu minh chủ bằng livestream. Ai nhiều tim nhất thắng.' },
      { who: 'vo_tong', text: 'Tim là gì? Uống được không?' },
      { who: 'tts', text: 'Không ạ. Nhưng mua được. Đó mới là vấn đề.' }
    ]
  },

  // Chương 4. Võ lâm livestream
  {
    id: 'c4_intro', stage: '4-1', when: 'before', title: 'Chương 4. Võ lâm livestream',
    lines: [
      { who: 'tts', text: 'Chương 4, Giang Hồ. Đại hội võ lâm đang lên sóng trực tiếp.' },
      { who: 'tong_giang', text: 'Chào cả nhà! Đại hội năm nay do Hội Nhà Phát Hành Láo tài trợ.' },
      { who: 'tao_thao', text: 'Tống Giang chiêu an xong đi làm dẫn chương trình à?' },
      { who: 'tong_giang', text: 'Hợp đồng có lương, có skin. Chỉ phải đọc quảng cáo mỗi năm phút.' },
      { who: 'dem_nguoi', text: 'Số người xem hiện tại: một triệu. Tôi đếm kỹ rồi.' },
      { who: 'gia_cat_luong', text: 'Tôi tính rồi. Cả Thiên Thư chưa tới một triệu người.' },
      { who: 'dem_nguoi', text: 'Thì tôi đếm mỗi người mười lần. Vẫn là đếm.' },
      { who: 'tts', text: 'Đó là Thằng Đếm Người, người của Hội. Sếp cẩn thận.' },
      { who: 'tao_thao', text: 'Đa nghi cả đời, cuối cùng cũng gặp thứ đáng nghi.' }
    ]
  },
  {
    id: 'c4_mid', stage: '4-15', when: 'before',
    lines: [
      { who: 'duong_tang', text: 'Bần tăng livestream tụng kinh, được ba tim.' },
      { who: 'ton_ngo_khong', text: 'Sư phụ, ba tim đó là con, Bát Giới với con ngựa.' },
      { who: 'duong_tang', text: 'Vậy là có người nghe trung thành.' },
      { who: 'chu_cuoi', text: 'Tôi có hai triệu tim. Thật. Đừng kiểm tra.' }
    ]
  },
  {
    id: 'c4_boss', stage: '4-30', when: 'before',
    lines: [
      { who: 'boss_nqt', text: 'Chào các bạn. Bấm theo dõi để ủng hộ đạo đức.' },
      { who: 'tts', text: 'Ngụy Quân Tử đang dẫn đầu với chín triệu tim ạ.' },
      { who: 'gia_cat_luong', text: 'Chín triệu tim mà bình luận chỉ có một câu, lặp lại chín triệu lần.' },
      { who: 'boss_nqt', text: 'Tôi làm minh chủ vì đại nghĩa. Và vì tôi.' },
      { who: 'dem_nguoi', text: 'Tim là tôi bán. Đạo đức anh ta tự lo.' },
      { who: 'boss_nqt', text: 'Ai thắng tôi trên sóng thì làm minh chủ. Luật do tôi viết.', mood: 'shout' }
    ]
  },
  {
    id: 'c4_boss_lose', stage: '4-30', when: 'lose', once: true,
    lines: [
      { who: 'boss_nqt', text: 'Cảm ơn các bạn đã thua. Nhớ để lại một tim nhé.' },
      { who: 'tts', text: 'Hắn chí mạng kẻ yếu máu. Sếp thêm tướng hồi máu cho chắc ạ.' }
    ]
  },
  {
    id: 'c4_boss_after', stage: '4-30', when: 'after',
    lines: [
      { who: 'boss_nqt', text: 'Khoan tắt máy. Tôi xin lỗi trên sóng được không?' },
      { who: 'he_thong', text: 'Số người xem thật: 12. Số tim thật: 3.' },
      { who: 'boss_nqt', text: 'Ba tim đó tôi tự bấm. Tôi xin vào đội anh, vì đại nghĩa.' },
      { who: 'tao_thao', text: 'Hắn hai mặt. Nhận đi, ít ra mặt nào cũng biết đánh.' }
    ]
  },
  {
    id: 'c4_outro', stage: '4-30', when: 'after', ticket: true,
    lines: [
      { who: 'tts', text: 'Chương 4 dọn xong. Đại hội tạm dừng vì hết tiền tài trợ.' },
      { who: 'nguy_quan_tu', text: 'Tôi có tin này, đổi lấy một chỗ đứng hàng sau.' },
      { who: 'nguy_quan_tu', text: 'Hội Nhà Phát Hành Láo đặt trụ sở ở chương Đất Việt.' },
      { who: 'gia_cat_luong', text: 'Đất Việt? Truyện cổ tích thì có gì để lừa?' },
      { who: 'nguy_quan_tu', text: 'Họ thuê được người nói dối giỏi nhất Thiên Thư.' },
      { who: 'tts', text: 'Chết. Chú Cuội.', mood: 'whisper' },
      { who: 'chu_cuoi', text: 'Không phải tôi. Tôi đang ở cung trăng. Thật.' },
      { who: 'ton_ngo_khong', text: 'Ông đang đứng ngay đây mà.' }
    ]
  },

  // Chương 5. Cuội kể chuyện
  {
    id: 'c5_intro', stage: '5-1', when: 'before', title: 'Chương 5. Cuội kể chuyện',
    lines: [
      { who: 'tts', text: 'Chương 5, Đất Việt. Đi hết chương này là nửa đường rồi sếp ạ.' },
      { who: 'thanh_giong', text: 'Về nhà rồi. Cho ăn cơm trước đã.' },
      { who: 'chu_cuoi', text: 'Chào cả làng. Thiên Thư chưa bao giờ hỏng. Tin tôi.' },
      { who: 'luu_bi', text: 'Chưa hỏng thì sao tôi đang đứng cạnh một ông heo?' },
      { who: 'tru_bat_gioi', text: 'Tôi cũng đang thắc mắc sao mình đứng cạnh một ông hay khóc.' },
      { who: 'chu_cuoi', text: 'Đó là tính năng. Tôi nghe nhà phát hành nói vậy.' },
      { who: 'gia_cat_luong', text: 'Nhà phát hành nào? Anh nói rõ xem.' },
      { who: 'chu_cuoi', text: 'Tôi không quen ai cả. Giờ tôi bận về gốc đa. Chào.' },
      { who: 'tts', text: 'Cuội vừa nói dối ba câu liền. Kỷ lục cá nhân đấy ạ.' }
    ]
  },
  {
    id: 'c5_mid', stage: '5-15', when: 'before',
    lines: [
      { who: 'he_thong', text: 'Mực nước đang dâng. Đây là sự kiện định kỳ hằng năm.' },
      { who: 'thanh_giong', text: 'Thủy Tinh lại tới à? Năm nào cũng đúng ngày.' },
      { who: 'tts', text: 'Không ạ, lần này là nước giả. Ảnh nền quảng cáo thôi.' },
      { who: 'lu_bo', text: 'Quảng cáo làm được cả nước dâng. Hội này chịu chi thật.' }
    ]
  },
  {
    id: 'c5_boss', stage: '5-30', when: 'before',
    lines: [
      { who: 'boss_cuoi', text: 'Tôi chưa từng là boss. Thật.' },
      { who: 'tts', text: 'Thanh máu của anh ghi rõ chữ BOSS kìa.' },
      { who: 'boss_cuoi', text: 'Đó là lỗi hiển thị. Lữ Bố biết mà.' },
      { who: 'lu_bo', text: 'Đừng lôi tôi vào. Lỗi của tôi có giấy chứng nhận.' },
      { who: 'boss_cuoi', text: 'Hội thuê tôi viết quảng cáo. Tôi viết: game này không có quảng cáo.' },
      { who: 'gia_cat_luong', text: 'Một câu vừa là quảng cáo vừa là nói dối. Cao tay thật.' },
      { who: 'boss_cuoi', text: 'Thắng tôi đi, rồi tôi kể thật. Có thể.', mood: 'shout' }
    ]
  },
  {
    id: 'c5_boss_lose', stage: '5-30', when: 'lose', once: true,
    lines: [
      { who: 'boss_cuoi', text: 'Anh vừa thắng đấy. Tôi nói dối đó. Xếp lại đi.' },
      { who: 'tts', text: 'Cuội đứng cột giữa là hồi máu. Sếp dồn đòn vào cột giữa ạ.' }
    ]
  },
  {
    id: 'c5_boss_after', stage: '5-30', when: 'after',
    lines: [
      { who: 'boss_cuoi', text: 'Được rồi, tôi kể thật. Lần này thật.' },
      { who: 'boss_cuoi', text: 'Hội muốn Thiên Thư gộp mãi. Truyện càng loạn, quảng cáo láo càng dễ.' },
      { who: 'thanh_giong', text: 'Cuội nói thật kìa. Ai ghi lại đi.' },
      { who: 'he_thong', text: 'Đã ghi. Độ tin cậy: 40%.' }
    ]
  },
  {
    id: 'c5_outro', stage: '5-30', when: 'after', ticket: true,
    lines: [
      { who: 'chot_rut', text: 'Hay lắm, GM tập sự. Rút được chốt nào hay chốt đó.' },
      { who: 'xe_keo', text: 'Chúng tôi là Hội Nhà Phát Hành Láo. Cảm ơn đã chơi bản dùng thử.' },
      { who: 'dem_nguoi', text: 'Bản dùng thử có một triệu người chơi. Tôi đếm rồi.' },
      { who: 'tts', text: 'Sếp ơi, đây là ba con quái trong quảng cáo game lừa đảo đó ạ.' },
      { who: 'chot_rut', text: 'Muốn gặp ta thì lên tầng thượng trụ sở. Đường đi qua năm chương nữa.', mood: 'shout' },
      { who: 'xe_keo', text: 'Đi được nửa đường thì tôi kéo về đầu. Dịch vụ trọn gói.' },
      { who: 'tts', text: 'Chặng đầu là Miếu Chằn Tinh. Hội vừa lắp wifi ở đó.' },
      { who: 'thanh_giong', text: 'Cho ăn cơm đã. Ăn xong tôi đi tiếp.' }
    ]
  },

  // Chương 6. Miếu Chằn Tinh có wifi
  {
    id: 'c6_intro', stage: '6-1', when: 'before', title: 'Chương 6. Miếu Chằn Tinh có wifi',
    lines: [
      { who: 'tts', text: 'Chương 6, Miếu Chằn Tinh. Sóng wifi mạnh nhất rừng đấy sếp.' },
      { who: 'thach_sanh', text: 'Tôi chém Chằn Tinh rồi mà. Sao miếu còn sáng đèn?' },
      { who: 'ly_thong', text: 'Chào em. Bài chém Chằn Tinh anh đăng rồi, hai nghìn lượt thích.' },
      { who: 'thach_sanh', text: 'Anh đăng ảnh tôi chém, nhưng ghi tên anh.' },
      { who: 'ly_thong', text: 'Anh lo truyền thông, em lo phần chém. Chia việc rõ ràng.' },
      { who: 'tam', text: 'Giống nhà tôi. Người nhặt thóc, người khác nhận công.' },
      { who: 'he_thong', text: 'Dịch vụ Nhận Vơ Công Trạng do Hội Nhà Phát Hành Láo cấp phép.' },
      { who: 'trang_quynh', text: 'Có giấy phép thì vơ cho đàng hoàng. Đưa giấy tôi xem.' },
      { who: 'tts', text: 'Sếp xếp trận giúp em. Lần này ai chém thì người đó được ghi tên.' }
    ]
  },
  {
    id: 'c6_mid', stage: '6-15', when: 'before',
    lines: [
      { who: 'mai_an_tiem', text: 'Tôi khắc tên lên dưa rồi thả trôi. Lý Thông vớt được, khắc đè tên hắn.' },
      { who: 'coc_kien_troi', text: 'Tôi kiện. Kiện lên trời, kiện cả bộ phận chăm sóc khách hàng.' },
      { who: 'tts', text: 'Trời đang bảo trì ạ. Đơn của anh xếp số 81.' },
      { who: 'coc_kien_troi', text: 'Vậy tôi nghiến răng chờ. Cóc chờ giỏi lắm.' }
    ]
  },
  {
    id: 'c6_boss', stage: '6-30', when: 'before',
    lines: [
      { who: 'he_thong', text: 'Cảnh báo: nội dung của đội GM đang chờ kiểm duyệt.', mood: 'glitch' },
      { who: 'boss_chan_tinh', text: 'Nội dung của bạn vi phạm tiêu chuẩn. Của tôi thì không.' },
      { who: 'thach_sanh', text: 'Ngày xưa ông đòi mỗi năm một người. Năm nay đòi gì?' },
      { who: 'boss_chan_tinh', text: 'Mỗi năm một bài đăng. Bài nào không qua ta là bị gỡ.' },
      { who: 'ly_thong', text: 'Bài của anh qua hết. Anh đóng phí kiểm duyệt trọn năm.' },
      { who: 'trang_quynh', text: 'Kiểm duyệt mà thu phí. Câu này tôi để dành đố vua.' },
      { who: 'boss_chan_tinh', text: 'Thắng ta thì đăng gì cũng được. Thua thì ta xóa cả kênh.', mood: 'shout' }
    ]
  },
  {
    id: 'c6_boss_lose', stage: '6-30', when: 'lose', once: true,
    lines: [
      { who: 'boss_chan_tinh', text: 'Bài đã bị gỡ. Lý do: thua.' },
      { who: 'tts', text: 'Nó đập cả hàng trước. Sếp đặt tướng hồi máu ở hàng sau ạ.' }
    ]
  },
  {
    id: 'c6_boss_after', stage: '6-30', when: 'after',
    lines: [
      { who: 'boss_chan_tinh', text: 'Ta thua. Ta tự gỡ mình khỏi miếu.' },
      { who: 'he_thong', text: 'Đã duyệt bài: Thạch Sanh chém Chằn Tinh. Tác giả: Thạch Sanh.' },
      { who: 'thach_sanh', text: 'Lần đầu được ghi tên. Tôi muốn đóng khung cái thông báo này.' },
      { who: 'ly_thong', text: 'Em ơi, chia anh ít lượt thích được không? Anh còn nuôi mẹ.' }
    ]
  },
  {
    id: 'c6_outro', stage: '6-30', when: 'after', ticket: true,
    lines: [
      { who: 'tts', text: 'Chương 6 dọn xong. Wifi miếu vẫn còn, em đổi mật khẩu rồi.' },
      { who: 'thach_sanh', text: 'Cây đàn của tôi bắt được sóng lạ. Toàn tiếng hổ gầm.' },
      { who: 'tts', text: 'Sóng từ Cảnh Dương Cương. Hội vừa ký hợp đồng với một con hổ.' },
      { who: 'vo_tong', text: 'Hổ? Hổ thật à? Cả đời tôi chờ câu này.' },
      { who: 'tts', text: 'Hổ thật, có hợp đồng quảng cáo, có cả quản lý riêng ạ.' },
      { who: 'vo_tong', text: 'Hổ có quản lý thì tôi đánh luôn quản lý.' },
      { who: 'lo_tri_tham', text: 'Tôi đi cùng. Lâu rồi chưa nhổ cây nào.' },
      { who: 'trang_quynh', text: 'Tôi ở lại trông miếu. Lý Thông mà vơ nữa là tôi đố cho một câu.' }
    ]
  },

  // Chương 7. Cảnh Dương Cương có hổ thật
  {
    id: 'c7_intro', stage: '7-1', when: 'before', title: 'Chương 7. Cảnh Dương Cương có hổ thật',
    lines: [
      { who: 'tts', text: 'Chương 7, Cảnh Dương Cương. Quán đầu đồi treo biển ba bát không qua đồi.' },
      { who: 'vo_tong', text: 'Tôi uống mười tám bát rồi. Biển này viết cho người khác.' },
      { who: 'ton_nhi_nuong', text: 'Quán này là chi nhánh của tôi. Bánh bao ngon, đừng hỏi nhân.' },
      { who: 'he_thong', text: 'Thông báo: hổ trên đồi là linh vật chính thức. Cấm đánh hổ có hợp đồng.' },
      { who: 'vo_tong', text: 'Đánh hổ là nghề của tôi. Giờ họ cấm hành nghề à?' },
      { who: 'tong_giang', text: 'Anh em bình tĩnh. Mình chiêu an con hổ, ký chung một hợp đồng.' },
      { who: 'lam_xung', text: 'Lần trước anh chiêu an, tôi mất việc giáo đầu.' },
      { who: 'tts', text: 'Sếp xếp trận giúp em. Đồi thì dài, quán rượu thì nhiều.' }
    ]
  },
  {
    id: 'c7_mid', stage: '7-15', when: 'before',
    lines: [
      { who: 'ly_quy', text: 'Biển quảng cáo giữa rừng thông. Tôi chặt trước, hỏi sau.' },
      { who: 'thoi_thien', text: 'Đừng chặt. Để tôi giữ hộ cái biển. Giữ lâu thì thành của tôi.' },
      { who: 'tts', text: 'Biển ghi: Hổ Đại Sứ Thương Hiệu, gầm một tiếng ba nghìn lượt thích.' },
      { who: 'vo_tong', text: 'Ngày xưa tôi đánh hổ xong, cả trấn chỉ mời một bữa rượu.' }
    ]
  },
  {
    id: 'c7_boss', stage: '7-30', when: 'before',
    lines: [
      { who: 'he_thong', text: 'Phát hiện hổ có hợp đồng. Đang đọc điều khoản.', mood: 'glitch' },
      { who: 'boss_ho', text: 'Gầm một tiếng là ba nghìn lượt thích.', mood: 'shout' },
      { who: 'vo_tong', text: 'Cuối cùng cũng gặp hổ thật. Tôi xúc động muốn uống thêm bát nữa.' },
      { who: 'boss_ho', text: 'Ta ghét người say. Hợp đồng ghi rõ: không chụp chung với người say.' },
      { who: 'tong_giang', text: 'Hội trả anh bằng thịt hay bằng lượt thích?' },
      { who: 'boss_ho', text: 'Bằng lượt thích. Thịt thì ta tự lo.' },
      { who: 'boss_ho', text: 'Lên đây. Đánh ta là vi phạm bản quyền hình ảnh.', mood: 'shout' }
    ]
  },
  {
    id: 'c7_boss_lose', stage: '7-30', when: 'lose', once: true,
    lines: [
      { who: 'boss_ho', text: 'Trận này được ba nghìn lượt thích. Cảm ơn các bạn đã thua.' },
      { who: 'tts', text: 'Nó hay vồ từ sau lưng. Sếp cho tướng hàng sau thêm máu ạ.' }
    ]
  },
  {
    id: 'c7_boss_after', stage: '7-30', when: 'after',
    lines: [
      { who: 'boss_ho', text: 'Ta thua người say. Quản lý sẽ hủy hợp đồng mất.' },
      { who: 'vo_tong', text: 'Không sao. Về đội tôi, không có lượt thích nhưng có rượu.' },
      { who: 'he_thong', text: 'Hợp đồng quảng cáo của hổ đã hết hạn. Hổ về chế độ hổ.' },
      { who: 'boss_ho', text: 'Gừ. Thế này nhẹ người hẳn.' }
    ]
  },
  {
    id: 'c7_outro', stage: '7-30', when: 'after', ticket: true,
    lines: [
      { who: 'tts', text: 'Chương 7 dọn xong. Võ Tòng đánh hổ lần hai, lần này có người làm chứng.' },
      { who: 'vo_tong', text: 'Lần này tôi chỉ uống mười bảy bát. Tiến bộ đấy.' },
      { who: 'tong_giang', text: 'Hợp đồng của con hổ có chữ ký người quản lý. Ký rất to.' },
      { who: 'tts', text: 'Chữ ký của Thằng Đếm Người. Hắn đang ở Đài Phong Thần.' },
      { who: 'tts', text: 'Bảng Phong Thần giờ là bảng xếp hạng nạp. Ai nạp nhiều được phong thần.' },
      { who: 'lo_tri_tham', text: 'Nạp tiền mà thành thần? Tôi đi tu mấy chục năm chưa được chức gì.' },
      { who: 'ton_ngo_khong', text: 'Đài Phong Thần à? Lão Tôn quen đường, lộn một vòng là tới.' },
      { who: 'tts', text: 'Chương sau toàn thần tiên. Em xin phép run trước ạ.' }
    ]
  },

  // Chương 8. Bảng Phong Thần xếp hạng nạp
  {
    id: 'c8_intro', stage: '8-1', when: 'before', title: 'Chương 8. Bảng Phong Thần xếp hạng nạp',
    lines: [
      { who: 'tts', text: 'Chương 8, Đài Phong Thần. Bảng đá khắc tên giờ là màn hình xếp hạng.' },
      { who: 'khuong_tu_nha', text: 'Lão câu cá bằng lưỡi câu thẳng. Giờ lão câu view, cũng thẳng.' },
      { who: 'dem_nguoi', text: 'Lão câu được tám mươi triệu view. Tôi đếm rồi.' },
      { who: 'khuong_tu_nha', text: 'Lão chỉ thấy tám người xem. Ba người là đồ đệ.' },
      { who: 'he_thong', text: 'Bảng Phong Thần cập nhật: hạng 1 thuộc về người nạp nhiều nhất.' },
      { who: 'ton_ngo_khong', text: 'Hồi xưa lão Tôn được phong Bật Mã Ôn, có phải nạp đồng nào đâu.' },
      { who: 'duong_tang', text: 'Con khỉ, chức đó là chăn ngựa. Con còn tự hào gì.' },
      { who: 'tts', text: 'Muốn sửa bảng thì phải lên tận đỉnh đài. Sếp xếp trận nhé.' }
    ]
  },
  {
    id: 'c8_mid', stage: '8-15', when: 'before',
    lines: [
      { who: 'na_tra', text: 'Tôi nạp đầu. Ba đầu, ba lần nạp, nhận một suất thưởng.' },
      { who: 'nhi_lang_than', text: 'Con mắt thứ ba của ta soi bảng rồi. Nửa số tên là bot.' },
      { who: 'hong_hai_nhi', text: 'Nửa còn lại là bố tôi. Ông ấy nạp bằng tài khoản phụ.' },
      { who: 'nguu_ma_vuong', text: 'Con nói nhỏ thôi. Mẹ con chưa biết.', mood: 'whisper' }
    ]
  },
  {
    id: 'c8_boss', stage: '8-30', when: 'before',
    lines: [
      { who: 'dem_nguoi', text: 'Một, hai, một, hai. Mười triệu người xem rồi đấy.', mood: 'shout' },
      { who: 'khuong_tu_nha', text: 'Đếm đi đếm lại hai người thì vẫn là hai người.' },
      { who: 'dem_nguoi', text: 'Sai. Hai người đếm mười lần là hai mươi. Cộng bot là hai triệu.' },
      { who: 'thai_thuong_lao_quan', text: 'Lò bát quái của lão luyện được đan, chưa luyện được số liệu này.' },
      { who: 'dem_nguoi', text: 'Bot của tôi tự đẻ thêm bot. Tăng trưởng một trăm phần trăm.' },
      { who: 'tts', text: 'Hắn cứ vài giây lại gọi thêm Bot Đếm Tim. Sếp đánh nhanh ạ.' },
      { who: 'dem_nguoi', text: 'Thắng tôi thì tôi đếm anh là người thắng. Một lần thôi.', mood: 'shout' }
    ]
  },
  {
    id: 'c8_boss_lose', stage: '8-30', when: 'lose', once: true,
    lines: [
      { who: 'dem_nguoi', text: 'Đội anh thua. Tôi đếm thành thua mười lần.' },
      { who: 'tts', text: 'Bot đông quá. Sếp mang tướng đánh lan để dọn bot trước ạ.' }
    ]
  },
  {
    id: 'c8_boss_after', stage: '8-30', when: 'after',
    lines: [
      { who: 'dem_nguoi', text: 'Đếm lại, đếm lại. Số liệu không còn đẹp nữa.' },
      { who: 'he_thong', text: 'Bảng Phong Thần đã khôi phục. Xếp theo công trạng, không theo nạp.' },
      { who: 'na_tra', text: 'Tôi rớt hạng 1. Nhưng tôi vẫn là người nạp đầu, không ai lấy được.' },
      { who: 'dem_nguoi', text: 'Tôi đi đây. Xe Kéo sẽ kéo các người về bản trước.' }
    ]
  },
  {
    id: 'c8_outro', stage: '8-30', when: 'after', ticket: true,
    lines: [
      { who: 'tts', text: 'Chương 8 dọn xong. Bảng Phong Thần về đúng tên người được phong.' },
      { who: 'tho_dia', text: 'Lão canh đất bao năm, lần đầu được lên bảng. Hạng bảy, vui rồi.' },
      { who: 'khuong_tu_nha', text: 'Lão vừa câu được một tin. Xe Kéo Ngược đang ở sông Xích Bích.' },
      { who: 'tts', text: 'Hắn tua trận Xích Bích một trăm lần rồi. Lửa giờ cháy ngược.' },
      { who: 'chu_du', text: 'Trận đó là của tôi. Tua lại thì phải trả tiền bản quyền cho tôi.' },
      { who: 'gia_cat_luong', text: 'Gió đông tôi mượn rồi. Tua lại thì phải mượn lần nữa, phiền lắm.' },
      { who: 'tao_thao', text: 'Tua lại là tôi thua lần thứ một trăm lẻ một. Tôi không đi.' },
      { who: 'tts', text: 'Anh không đi thì họ tua anh tới. Đi cho chủ động ạ.' }
    ]
  },

  // Chương 9. Xích Bích kéo ngược
  {
    id: 'c9_intro', stage: '9-1', when: 'before', title: 'Chương 9. Xích Bích kéo ngược',
    lines: [
      { who: 'tts', text: 'Chương 9, Xích Bích. Trận này đánh lại lần thứ một trăm rồi sếp ạ.' },
      { who: 'hoang_cai', text: 'Tôi giả hàng một trăm lần. Lần nào cũng bị đánh đòn trước.' },
      { who: 'chu_du', text: 'Một người muốn đánh, một người muốn chịu. Chịu một trăm lần thì hơi mệt.' },
      { who: 'he_thong', text: 'Phát hiện lệnh tua lại. Mũi tên đang bay lùi về cung.', mood: 'glitch' },
      { who: 'gia_cat_luong', text: 'Thuyền cỏ mượn tên của tôi giờ phải trả tên. Lỗ vốn.' },
      { who: 'tao_thao', text: 'Thuyền tôi xích liền nhau rồi. Lần này tháo xích được không?' },
      { who: 'tts', text: 'Được ạ, nhưng phải xem quảng cáo ba mươi giây.' },
      { who: 'tao_thao', text: 'Biết ngay mà. Thôi, khỏi tháo.' },
      { who: 'tts', text: 'Sếp xếp trận giúp em. Đánh xuôi chiều cho dứt điểm ạ.' }
    ]
  },
  {
    id: 'c9_mid', stage: '9-15', when: 'before',
    lines: [
      { who: 'tieu_kieu', text: 'Chồng tôi đánh trận này một trăm lần. Về nhà vẫn kể như lần đầu.' },
      { who: 'tu_ma_y', text: 'Trận này ta không có mặt. Ta chờ tua xong rồi tính.' },
      { who: 'hoa_da', text: 'Một trăm trận, một trăm lần băng bó. Tôi xin tính làm thêm giờ.' },
      { who: 'trieu_van', text: 'Tôi giao hàng tận nơi. Tua lại thì hàng tự quay về kho.' }
    ]
  },
  {
    id: 'c9_boss', stage: '9-30', when: 'before',
    lines: [
      { who: 'xe_keo', text: 'Lùi lại! Lùi về bản trước! Bản trước tôi thắng!', mood: 'shout' },
      { who: 'quan_vu', text: 'Bản trước ngươi cũng thua. Ta đọc patch note rồi.' },
      { who: 'xe_keo', text: 'Vậy lùi thêm bản nữa. Lùi tới khi nào tôi thắng thì dừng.' },
      { who: 'truong_phi', text: 'Ta hét một tiếng là gãy cầu. Hét tiếng nữa là gãy xe.', mood: 'shout' },
      { who: 'tts', text: 'Hắn bọc vỏ thép, thủ rất dày. Sếp chuẩn bị đánh lâu ạ.' },
      { who: 'xe_keo', text: 'Đỗ sai chỗ là kéo. Cả đội các người đỗ sai chỗ.', mood: 'shout' }
    ]
  },
  {
    id: 'c9_boss_lose', stage: '9-30', when: 'lose', once: true,
    lines: [
      { who: 'xe_keo', text: 'Thua rồi à? Lùi lại đánh tiếp. Tôi thích chỗ này.' },
      { who: 'tts', text: 'Vỏ hắn dày lắm. Sếp nâng cấp tướng công cao rồi quay lại ạ.' }
    ]
  },
  {
    id: 'c9_boss_after', stage: '9-30', when: 'after',
    lines: [
      { who: 'xe_keo', text: 'Số lùi hỏng rồi. Chỉ còn số tiến.' },
      { who: 'he_thong', text: 'Đã tắt chức năng tua lại. Trận Xích Bích kết thúc. Lần này thật.' },
      { who: 'chu_du', text: 'Lửa cháy xuôi rồi. Đẹp như lần đầu.' },
      { who: 'tao_thao', text: 'Tôi chỉ thua đúng một lần thôi. Ghi rõ giúp tôi.' }
    ]
  },
  {
    id: 'c9_outro', stage: '9-30', when: 'after', ticket: true,
    lines: [
      { who: 'tts', text: 'Chương 9 dọn xong. Mũi tên bay đúng chiều, Gia Cát đại nhân hết lỗ.' },
      { who: 'xe_keo', text: 'Thắng tôi thì sao? Chủ tịch vẫn ngồi trên tầng thượng.' },
      { who: 'gia_cat_luong', text: 'Tôi tính rồi. Trụ sở Hội là tòa nhà cao nhất server.' },
      { who: 'tts', text: 'Tòa nhà phủ kín quảng cáo game không có thật. Chốt Rút ngồi trên cùng.' },
      { who: 'luu_bi', text: 'Đi tới đây rồi. Tôi khóc trước một lát rồi mình lên.' },
      { who: 'lu_bo', text: 'Tôi từng làm cho Hội một lần. Thang máy ở đó chỉ đi xuống.' },
      { who: 'ton_ngo_khong', text: 'Vậy lão Tôn lộn nhào lên. Mười vạn tám nghìn dặm chứ mấy tầng.' },
      { who: 'tts', text: 'Chương cuối mùa rồi sếp ạ. Em in sẵn đơn nghỉ phép đây.' }
    ]
  },

  // Chương 10. Trụ sở Hội Nhà Phát Hành Láo
  {
    id: 'c10_intro', stage: '10-1', when: 'before', title: 'Chương 10. Trụ sở Hội Nhà Phát Hành Láo',
    lines: [
      { who: 'tts', text: 'Chương 10, trụ sở Hội. Cao nhất server, mỗi tầng một quảng cáo láo.' },
      { who: 'he_thong', text: 'Chào mừng GM. Vui lòng rút chốt để mở cửa thang máy.' },
      { who: 'bang_chu_an_xin', text: 'Cái Bang có người làm bảo vệ ở đây. Lương trả bằng quảng cáo.' },
      { who: 'nu_hiep_lai_nhai', text: 'Để tôi kể từ đầu. Hồi đó tôi còn đi chợ một mình.' },
      { who: 'tts', text: 'Chị nói ý chính giúp em.' },
      { who: 'nu_hiep_lai_nhai', text: 'Ý chính là, khoan, để tôi kể lại từ đầu.' },
      { who: 'kiem_khach_huong_noi', text: 'Lên thôi.' },
      { who: 'dao_si_vo_dang', text: 'Võ Đang dạy lấy nhu thắng cương. Lấy gì thắng quảng cáo thì chưa dạy.' },
      { who: 'tts', text: 'Sếp xếp trận. Mình leo từng tầng một ạ.' }
    ]
  },
  {
    id: 'c10_mid', stage: '10-15', when: 'before',
    lines: [
      { who: 'nguy_quan_tu', text: 'Tôi về đội anh mà Hội vẫn trả lương. Làm hai nơi, vì đại nghĩa.' },
      { who: 'tao_thao', text: 'Biết ngay. Nhận hắn từ chương 4, ngày nào tôi cũng nghi.' },
      { who: 'nguy_quan_tu', text: 'Tầng 20 là phòng tôi. Lên đó tôi đánh anh, vì công việc thôi.' },
      { who: 'tieu_luu_manh', text: 'Hai mặt mà mặt nào cũng nhận lương. Tôi xin học nghề.' }
    ]
  },
  {
    id: 'c10_boss', stage: '10-30', when: 'before',
    lines: [
      { who: 'he_thong', text: 'Tầng thượng. Phát hiện chốt vàng khổng lồ.', mood: 'glitch' },
      { who: 'boss_chot_rut', text: 'Rút tôi ra thì cứu được cô gái. Rút sai thì nạp lại.', mood: 'shout' },
      { who: 'tts', text: 'Cô gái nào ạ? Ở đây chỉ có em với đội của sếp.' },
      { who: 'boss_chot_rut', text: 'Cô gái trong quảng cáo. Chưa ai cứu được, vì cô ấy không có thật.' },
      { who: 'chu_cuoi', text: 'Nói dối mà mặt không đổi sắc. Tôi phải học thêm.' },
      { who: 'boss_chot_rut', text: 'Server gộp mãi thì quảng cáo láo sống mãi. Đó là kế hoạch.' },
      { who: 'boss_chot_rut', text: 'Cứ mười lăm giây ta xếp lại chỗ ngồi đội ngươi. Sơ đồ mới, GM.', mood: 'shout' }
    ]
  },
  {
    id: 'c10_boss_lose', stage: '10-30', when: 'lose', once: true,
    lines: [
      { who: 'boss_chot_rut', text: 'Rút sai rồi. Mời GM nạp lại.' },
      { who: 'tts', text: 'Hắn đổi chỗ tướng liên tục. Sếp chọn tướng đứng đâu cũng đánh tốt ạ.' }
    ]
  },
  {
    id: 'c10_boss_after', stage: '10-30', when: 'after',
    lines: [
      { who: 'boss_chot_rut', text: 'Chốt rút rồi. Dung nham chảy đi đâu thế này?' },
      { who: 'he_thong', text: 'Đã ngừng gộp server. Thiên Thư ổn định 70%.' },
      { who: 'tts', text: 'Bảy mươi phần trăm là cao nhất từ trước tới giờ. Em khóc đây.' },
      { who: 'luu_bi', text: 'Khóc chung đi. Khóc chung đỡ tốn nước mắt.' }
    ]
  },
  {
    id: 'c10_outro', stage: '10-30', when: 'after', ticket: true, title: 'Hết mùa 1',
    lines: [
      { who: 'chot_rut', text: 'Hay lắm, GM. Chủ tịch thua, nhưng Hội thì chưa.' },
      { who: 'dem_nguoi', text: 'Tôi đếm lại rồi. Tính ra Hội vẫn thắng.' },
      { who: 'xe_keo', text: 'Chúng tôi kéo xe về trước. Hẹn mùa sau.' },
      { who: 'chot_rut', text: 'Bản cập nhật sau, Thủy Tinh sẽ dâng nước thật. Đúng lịch.', mood: 'shout' },
      { who: 'thuy_tinh', text: 'Năm nào tôi cũng tới. Lần này có nhà tài trợ.' },
      { who: 'son_tinh', text: 'Năm nào tôi cũng chặn. Lần này tôi cũng có nhà tài trợ: GM.' },
      { who: 'thanh_giong', text: 'Cho ăn cơm đã. Ăn xong tôi lớn bằng núi.' },
      { who: 'tts', text: 'Mùa 1 dọn xong. Em đi viết patch note, sếp nhớ treo máy nhé.' }
    ]
  },

  // Mùa 2: chương 11 đến 15
  ...SEASON2_SCENES
];
