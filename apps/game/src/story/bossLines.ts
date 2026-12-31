// Câu boss nói ở màn kết quả ải boss. Ải 10, 20 mỗi chương là boss nhỏ (tên ở chapters.json `miniBosses`),
// câu viết ở đây; ải 30 là boss chương, lấy `boss.line` trong chapters.json. Tối đa 60 ký tự như câu thoại xoay vòng.
import { chapterById, STAGES_PER_CHAPTER } from '@nxt/data';

/** Khóa là nhãn ải ("1-10"), thứ tự trùng `miniBosses` của chương. */
export const MINI_BOSS_LINES: Record<string, string> = {
  // Tào Tháo Nghi Ngờ Đường Truyền, Chu Du Tức Vì Ping
  '1-10': 'Mạng chập chờn thế này, chắc chắn có kẻ phản.',
  '1-20': 'Trời đã sinh Du, sao còn sinh ping cao?',
  // Bát Giới Ăn Hết Băng Thông, Đại Bàng Tinh Rớt Mạng
  '2-10': 'Băng thông ngon quá. Tôi ăn hết rồi, xin lỗi.',
  '2-20': 'Trên trời sóng yếu. Cắp được người là rớt mạng.',
  // Lữ Bố Giành Ghế, Chu Du Xin Ghế Thứ 37
  '3-10': 'Ghế này lương cao nhất. Từ giờ là của tôi.',
  '3-20': 'Ba mươi sáu ghế kín rồi à? Tôi ngồi ghế ba mươi bảy.',
  // Ngộ Không Lộn Nhào Xin Tim, Tào Tháo Mua Tim Ảo
  '4-10': 'Lộn một vòng xin một tim. Mười vạn vòng nhé.',
  '4-20': 'Tim tôi mua cả. Tim thật thì tôi không tin.',
  // Thánh Gióng Lớn Như Thổi, Lữ Bố Tin Lời Cuội
  '5-10': 'Ăn xong bảy nong cơm rồi. Giờ lớn nhé.',
  '5-20': 'Cuội bảo đánh anh là được thăng chức. Tôi tin.',
  // Cuội Phát Wifi Miễn Phí, Thạch Sanh Chưa Được Ghi Công
  '6-10': 'Wifi miễn phí, không mật khẩu. Thật.',
  '6-20': 'Chém xong rồi đấy. Lần này ghi tên ai?',
  // Võ Tòng Chưa Say Đủ, Lý Quỳ Chặt Biển Quảng Cáo
  '7-10': 'Mới mười bảy bát. Chưa say thì chưa đánh hổ.',
  '7-20': 'Biển nào cũng chặt. Anh có cầm biển không?',
  // Nhị Lang Thần Soi Bảng Nạp, Na Tra Nạp Đầu
  '8-10': 'Mắt thứ ba soi rồi. Anh chưa nạp đồng nào.',
  '8-20': 'Tôi nạp đầu. Ba đầu, ba lần nạp.',
  // Trương Phi Hét Tua Lại, Quan Vũ Chém Ngược Chiều
  '9-10': 'Tua lại! Ta hét lại từ đầu!',
  '9-20': 'Đao ta chém xuôi. Thời gian chạy ngược thì kệ.',
  // Kiếm Khách Tắt Cam, Ngụy Quân Tử Trưởng Phòng PR
  '10-10': 'Tắt cam. Đánh.',
  '10-20': 'Thua tôi là vì đại nghĩa. Tôi sẽ ra thông cáo.',
  // Mùa 2. Lò Bát Quái Hết Ga, Na Tra Thực Tập Không Lương
  '11-10': 'Lò hết ga rồi. Đan luyện dở, ném luôn đan sống vậy.',
  '11-20': 'Thực tập ba nghìn năm. Thắng tôi thì có hợp đồng không?',
  // Cuội Bán Vé Đò, Sơn Tinh Đắp Núi Theo Hợp Đồng
  '12-10': 'Vé đò giá rẻ. Đò có thật, tôi thề trên gốc đa.',
  '12-20': 'Hợp đồng ghi đắp núi. Không ghi cho ai đi qua.',
  // Đòi Lì Xì Sớm, Quạt Hết Hạn Bản Quyền
  '13-10': 'Tháng Chạp rồi. Lì xì trước, đánh sau.',
  '13-20': 'Quạt hết hạn bản quyền. Gia hạn xong mới tắt lửa.',
  // Ba Tài Khoản Phụ, Trưởng Nhóm Chốt Đơn
  '14-10': 'Ba nick, ba gói hội viên. Tuyến dưới là chính tôi.',
  '14-20': 'Nhóm tôi chốt đơn nhanh nhất. Sếp chốt luôn nhé?',
  // Phỏng Vấn Lần Cuối, Trực Đêm Không Ai Thay Ca
  '15-10': 'Câu hỏi cuối cùng: vì sao GM muốn qua cổng này?',
  '15-20': 'Ca trực chưa hết. Không ai thay thì tôi không đi.'
};

/** Câu của boss ở ải `stageLabel` ("6-20"); ải thường hoặc nhãn lạ trả undefined. */
export function bossLine(stageLabel: string): string | undefined {
  const m = /^(\d+)-(\d+)$/.exec(stageLabel);
  if (!m) return undefined;
  if (Number(m[2]) === STAGES_PER_CHAPTER) return chapterById(Number(m[1]))?.boss.line;
  return MINI_BOSS_LINES[stageLabel];
}
