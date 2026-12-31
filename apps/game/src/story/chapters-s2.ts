// Kịch bản 5 chương của mùa 2 (Thiên Đình Tất Niên), gắn theo nhãn ải "11-1" đến "15-30".
// Cùng khuôn 6 cảnh mỗi chương như mùa 1 (chapters.ts). Câu boss nhỏ ải 10, 20 ở bossLines.ts.
// Luật riêng của mùa: không đưa Phật, Bồ Tát; Ngọc Hoàng chỉ nhắc tên; Táo Quân chỉ dùng tục lệ dân gian
// (23 tháng Chạp, cá chép, báo cáo việc nhà cuối năm, về kịp giao thừa); Hằng Nga không có trò bị trêu ghẹo.
import type { Scene } from './types';

/** Số chương đã có kịch bản. chapters.json lên 15 chương ở; lint.ts soát theo số lớn hơn. */
export const STORY_CHAPTERS = 15;

export const SEASON2_SCENES: Scene[] = [
  // Chương 11. Thiên Đình họp tất niên
  {
    id: 'c11_intro', stage: '11-1', when: 'before', title: 'Chương 11. Thiên Đình họp tất niên',
    lines: [
      { who: 'tts', text: 'Mùa 2 rồi sếp. Thiên Đình gọi mình lên hỗ trợ kỹ thuật dịp Tết.' },
      { who: 'tts', text: 'Cuối năm trên đó họp tất niên. Phòng ban nào cũng đòi thưởng.' },
      { who: 'thai_bach_kim_tinh', text: 'Chào GM. Lão là Thái Bạch Kim Tinh, phòng nhân sự Thiên Đình.' },
      { who: 'thai_bach_kim_tinh', text: 'Đây là phiếu tự chấm KPI. Mỗi người tự chấm, rồi máy chấm lại.' },
      { who: 'ton_ngo_khong', text: 'Lão Tôn tự chấm mười điểm. Kèm đơn truy lĩnh lương Bật Mã Ôn.' },
      { who: 'ton_ngo_khong', text: 'Năm trăm năm dưới núi, tôi tính là đi công tác xa.' },
      { who: 'na_tra', text: 'Còn tôi thực tập ba nghìn năm. Hợp đồng của tôi đâu ạ?' },
      { who: 'thai_bach_kim_tinh', text: 'Hợp đồng đang chờ Bản Cập Nhật 2 duyệt. Máy mới, nhanh lắm.' },
      { who: 'tts', text: 'Bản Cập Nhật 2. Cái tên này em nghe quen quen.', mood: 'whisper' },
      { who: 'tts', text: 'Sếp xếp trận đi ạ. Tất niên mà, xô xát một chút là thường.' }
    ]
  },
  {
    id: 'c11_mid', stage: '11-15', when: 'before',
    lines: [
      { who: 'thai_thuong_lao_quan', text: 'Lò Bát Quái hết ga rồi. Bốn mươi chín ngày luyện đan, giờ nấu mì.' },
      { who: 'tru_bat_gioi', text: 'Tất niên có cỗ không? Tôi đăng ký ngồi mâm đầu.' },
      { who: 'he_thong', text: 'Thông báo: năm nay KPI do Bản Cập Nhật 2 chấm tự động.' },
      { who: 'ton_ngo_khong', text: 'Máy chấm à? Lão Tôn đập máy quen tay rồi.' }
    ]
  },
  {
    id: 'c11_boss', stage: '11-30', when: 'before',
    lines: [
      { who: 'he_thong', text: 'Cảnh báo: phát hiện máy chấm công có ba mắt.', mood: 'glitch' },
      { who: 'boss_nhi_lang', text: 'Mắt thứ ba của ta giờ là máy chấm công. Quẹt mặt đi, GM.' },
      { who: 'boss_nhi_lang', text: 'Ta chấm cả giờ đi vệ sinh. Quá giờ là trừ công.' },
      { who: 'ton_ngo_khong', text: 'Chấm tôi làm gì? Tôi còn chưa được ký hợp đồng.' },
      { who: 'boss_nhi_lang', text: 'Hao Thiên Khuyển đang đi tuần. Ai đi muộn, nó sủa.', mood: 'shout' },
      { who: 'tts', text: 'Hắn đứng chắc và soi kỹ lắm. Sếp đưa người chịu đòn lên trước ạ.' }
    ]
  },
  {
    id: 'c11_boss_lose', stage: '11-30', when: 'lose', once: true,
    lines: [
      { who: 'boss_nhi_lang', text: 'Đi muộn một trận. Ghi vào sổ, trừ thưởng Tết.' },
      { who: 'tts', text: 'Sếp nâng cấp tướng rồi quay lại. Máy chấm không chấm được ý chí ạ.' }
    ]
  },
  {
    id: 'c11_boss_after', stage: '11-30', when: 'after',
    lines: [
      { who: 'boss_nhi_lang', text: 'Máy chấm công hết pin. Hôm nay mọi người được về sớm.' },
      { who: 'ton_ngo_khong', text: 'Hơn tôi đúng một phép mà thua cái máy hết pin. Ghi nhận.' },
      { who: 'he_thong', text: 'Đã tắt chấm công tự động. Giờ đi vệ sinh không còn bị tính.' },
      { who: 'tts', text: 'Em ghi biên bản: máy chấm công xin nghỉ Tết sớm.' }
    ]
  },
  {
    id: 'c11_outro', stage: '11-30', when: 'after', ticket: true,
    lines: [
      { who: 'tts', text: 'Chương 11 dọn xong. Phiếu KPI em gom lại hết rồi sếp.' },
      { who: 'thai_bach_kim_tinh', text: 'Lạ nhỉ. Phiếu này do một công ty tư vấn chấm. Thiên Đình không in.' },
      { who: 'tts', text: 'Góc phiếu có logo. Hình một cái chốt.', mood: 'whisper' },
      { who: 'ton_ngo_khong', text: 'Cái chốt? Lại là bọn quảng cáo láo mùa trước.' },
      { who: 'thai_bach_kim_tinh', text: 'Báo cáo cuối năm thật phải do Táo Quân mang lên trời.' },
      { who: 'thai_bach_kim_tinh', text: 'Mà năm nay cá chép của Táo Quân trễ chuyến.' },
      { who: 'tts', text: 'Cá chép trễ chuyến thì mình xuống hạ giới đón ông Táo.' },
      { who: 'tts', text: 'Chương 12 ở Đất Việt. Nghe nói nước đang dâng đúng lịch.' }
    ]
  },

  // Chương 12. Nước dâng đúng lịch
  {
    id: 'c12_intro', stage: '12-1', when: 'before', title: 'Chương 12. Nước dâng đúng lịch',
    lines: [
      { who: 'tts', text: 'Chương 12, Đất Việt. Hôm nay hai mươi ba tháng Chạp sếp ạ.' },
      { who: 'thuy_tinh', text: 'Mùa trước tôi hẹn rồi. Dâng nước thật, đúng lịch, đúng hôm nay.' },
      { who: 'son_tinh', text: 'Tôi chặn được. Năm nay có nhà tài trợ, là sếp đấy.' },
      { who: 'tts', text: 'Sếp tài trợ bao nhiêu ạ? Em chưa thấy phiếu chi.' },
      { who: 'ong_tao', text: 'Ta là Táo Quân. Hai mươi ba tháng Chạp, ta phải lên trời.' },
      { who: 'ong_tao', text: 'Cá chép của ta đâu? Sáng nay mới thả ở ao, giờ bơi đi mất.' },
      { who: 'thuy_tinh', text: 'Ở chỗ tôi. Nước dâng thì cá bơi xa, đúng quy luật.' },
      { who: 'ong_tao', text: 'Không có cá chép thì báo cáo cuối năm không lên kịp.' },
      { who: 'tts', text: 'Sếp xếp trận. Mình rẽ nước tìm cá chép cho ông Táo.' }
    ]
  },
  {
    id: 'c12_mid', stage: '12-15', when: 'before',
    lines: [
      { who: 'chu_cuoi', text: 'Vé đò sang bờ bên kia đây. Giá rẻ, đò có thật, tin tôi.' },
      { who: 'tts', text: 'Anh Cuội, lúc nãy anh bán vé xong thì đò chìm mà.' },
      { who: 'chu_cuoi', text: 'Đò không chìm. Đò lặn. Khác nhau đấy.' },
      { who: 'ong_tao', text: 'Ta thấy vảy cá chép trôi qua đây. Đi tiếp thôi.' }
    ]
  },
  {
    id: 'c12_boss', stage: '12-30', when: 'before',
    lines: [
      { who: 'he_thong', text: 'Cảnh báo: mực nước dâng đúng giờ hẹn.' },
      { who: 'thuy_tinh', text: 'Đúng lịch nhé. Năm nay tôi không trễ một phút nào.', mood: 'shout' },
      { who: 'son_tinh', text: 'Tôi đắp núi theo hợp đồng. Hợp đồng ghi cao hơn nước một tấc.' },
      { who: 'thuy_tinh', text: 'Sân này giờ là vùng nước. Ai lội vào thì đi chậm.' },
      { who: 'ong_tao', text: 'Thả cá chép ra. Ta còn phải nộp báo cáo.' },
      { who: 'thuy_tinh', text: 'Cá chép thích ở đây. Nước nhiều, không ai đòi báo cáo.' },
      { who: 'tts', text: 'Nước làm cả đội đi chậm. Sếp chọn người đánh nhanh, gọn ạ.' }
    ]
  },
  {
    id: 'c12_boss_lose', stage: '12-30', when: 'lose', once: true,
    lines: [
      { who: 'thuy_tinh', text: 'Năm nay nước thắng. Mời GM lên núi chờ năm sau.' },
      { who: 'tts', text: 'Sếp nâng cấp tướng rồi quay lại. Nước lên thì cũng phải xuống ạ.' }
    ]
  },
  {
    id: 'c12_boss_after', stage: '12-30', when: 'after',
    lines: [
      { who: 'thuy_tinh', text: 'Nước rút rồi. Đúng lịch rút luôn.' },
      { who: 'son_tinh', text: 'Năm thứ bao nhiêu tôi thắng nhỉ? Ghi giúp tôi với.' },
      { who: 'he_thong', text: 'Đã tìm thấy một cá chép. Tình trạng: hơi ướt.' },
      { who: 'ong_tao', text: 'Cá đây rồi. Lên trời thôi, trễ mất hai ngày rồi.' }
    ]
  },
  {
    id: 'c12_outro', stage: '12-30', when: 'after', ticket: true,
    lines: [
      { who: 'tts', text: 'Chương 12 dọn xong. Ông Táo cưỡi cá chép bay lên rồi sếp.' },
      { who: 'he_thong', text: 'Nam Thiên Môn: Táo Quân tới trễ. Báo cáo đã được nộp thay.' },
      { who: 'ong_tao', text: 'Nộp thay? Ta còn chưa mở sổ. Ai nộp?' },
      { who: 'he_thong', text: 'Báo cáo tự sinh bởi Bản Cập Nhật 2. Độ chính xác: rất tự tin.' },
      { who: 'ong_tao', text: 'Báo cáo ghi nhà nào cũng ăn Tết ba lần. Sai hết rồi.' },
      { who: 'tts', text: 'Thế bản gốc của ông đâu ạ?' },
      { who: 'ong_tao', text: 'Bị chuyển vào kho lưu trữ nóng. Ở Hỏa Diễm Sơn.' },
      { who: 'tts', text: 'Lưu trữ nóng đúng nghĩa đen. Chương 13 mình đi lấy về.' }
    ]
  },

  // Chương 13. Hỏa Diễm Sơn hỏng điều hòa
  {
    id: 'c13_intro', stage: '13-1', when: 'before', title: 'Chương 13. Hỏa Diễm Sơn hỏng điều hòa',
    lines: [
      { who: 'tts', text: 'Chương 13, Hỏa Diễm Sơn. Điều hòa cả núi hỏng từ đầu tháng Chạp.' },
      { who: 'thiet_phien_cong_chua', text: 'Quạt Ba Tiêu đây. Quạt một cái là tắt lửa. Nếu có mã.' },
      { who: 'tts', text: 'Mã gì ạ?' },
      { who: 'thiet_phien_cong_chua', text: 'Mã bản quyền. Quạt nhà tôi giờ phải kích hoạt mới quạt được.' },
      { who: 'nguu_ma_vuong', text: 'Lão Ngưu làm việc từ xa. Hỏng gì cứ nhắn, lão bật máy lại cho.' },
      { who: 'hong_hai_nhi', text: 'Sếp ơi, lì xì đâu? Tháng Chạp rồi, con đòi sớm cho chắc.' },
      { who: 'dai_hiep_doi_no', text: 'Tại hạ là Đại Hiệp Đòi Nợ. Trước Tết phải thu cho đủ sổ.' },
      { who: 'dai_hiep_doi_no', text: 'Ông Ngưu nợ tiền ga lò ba năm. Tại hạ tới gõ cửa.' },
      { who: 'tts', text: 'Đông vui quá. Sếp xếp trận, mình đi tìm sổ của ông Táo.' }
    ]
  },
  {
    id: 'c13_mid', stage: '13-15', when: 'before',
    lines: [
      { who: 'hong_hai_nhi', text: 'Không lì xì thì con phun lửa. Lửa này không cần mã.' },
      { who: 'dai_hiep_doi_no', text: 'Cậu bé, lì xì là quà. Nợ mới là thứ phải đòi.' },
      { who: 'ong_tao', text: 'Ta thấy rồi. Sổ báo cáo của ta kẹp dưới lò kia.' },
      { who: 'thiet_phien_cong_chua', text: 'Muốn qua lò thì phải quạt. Mà quạt đang hết hạn.' }
    ]
  },
  {
    id: 'c13_boss', stage: '13-30', when: 'before',
    lines: [
      { who: 'he_thong', text: 'Cảnh báo: nhiệt độ sân vượt ngưỡng. Đề nghị tắt máy bật lại.', mood: 'glitch' },
      { who: 'boss_nguu_ma', text: 'Lão là trưởng phòng kỹ thuật. Hỏng gì cũng tắt máy bật lại.' },
      { who: 'tts', text: 'Bác bật lại cả núi lửa rồi ạ. Giờ còn nóng hơn.' },
      { who: 'boss_nguu_ma', text: 'Sân nóng thì đứng lâu là bỏng. Đánh nhanh lên, GM.' },
      { who: 'dai_hiep_doi_no', text: 'Ông Ngưu, tiền ga ba năm. Trả hôm nay hay trả sau Tết?' },
      { who: 'boss_nguu_ma', text: 'Sau Tết. Năm nào lão cũng nói sau Tết.', mood: 'shout' },
      { who: 'tts', text: 'Sân nóng đốt máu từ từ. Sếp mang theo người hồi máu ạ.' }
    ]
  },
  {
    id: 'c13_boss_lose', stage: '13-30', when: 'lose', once: true,
    lines: [
      { who: 'boss_nguu_ma', text: 'Thua à? Tắt máy bật lại rồi đánh tiếp.' },
      { who: 'tts', text: 'Sân nóng lắm. Sếp thêm người hồi máu rồi đánh dứt điểm ạ.' }
    ]
  },
  {
    id: 'c13_boss_after', stage: '13-30', when: 'after',
    lines: [
      { who: 'boss_nguu_ma', text: 'Bật lại mười lần rồi mà vẫn thua. Chắc lỗi ở người dùng.' },
      { who: 'thiet_phien_cong_chua', text: 'Lão về nhà ăn cơm đi. Làm từ xa mà xa quá.' },
      { who: 'dai_hiep_doi_no', text: 'Biên nhận đây. Ông ký vào, khoản nợ chuyển sang năm mới.' },
      { who: 'ong_tao', text: 'Sổ báo cáo của ta về rồi. Hơi xém góc, vẫn đọc được.' }
    ]
  },
  {
    id: 'c13_outro', stage: '13-30', when: 'after', ticket: true,
    lines: [
      { who: 'tts', text: 'Chương 13 dọn xong. Núi đã mát, sổ của ông Táo đã về.' },
      { who: 'thiet_phien_cong_chua', text: 'Quạt của tôi vẫn đòi mã. Ai bán cái mã này thế?' },
      { who: 'dai_hiep_doi_no', text: 'Tại hạ có ghi. Người bán mã còn nợ cả núi tiền hoa hồng.' },
      { who: 'tts', text: 'Người bán là ai ạ?' },
      { who: 'dai_hiep_doi_no', text: 'Hắn bán theo hệ thống. Gặp ai cũng gọi là đạo hữu.' },
      { who: 'khuong_tu_nha', text: 'Đạo hữu à? Lão biết hắn. Đồng môn cũ của lão.' },
      { who: 'khuong_tu_nha', text: 'Thân Công Báo. Gặp hắn thì đừng dừng bước.' },
      { who: 'tts', text: 'Chương 14 có hắn. Sếp dặn cả đội đi nhanh, đừng ai dừng lại.' }
    ]
  },

  // Chương 14. Đạo hữu xin dừng bước
  {
    id: 'c14_intro', stage: '14-1', when: 'before', title: 'Chương 14. Đạo hữu xin dừng bước',
    lines: [
      { who: 'tts', text: 'Chương 14. Ai gọi sếp là đạo hữu thì sếp cứ đi tiếp nhé.' },
      { who: 'boss_than_cong_bao', text: 'Đạo hữu xin dừng bước! Nghe một phút thôi, đổi đời cả năm.', mood: 'shout' },
      { who: 'khuong_tu_nha', text: 'Sư đệ, lần này lại bán gì đây?' },
      { who: 'boss_than_cong_bao', text: 'Bảng Phong Thần bản cao cấp. Mua một bảng, có tên trên bảng.' },
      { who: 'boss_than_cong_bao', text: 'Rủ được hai người là lên tuyến. Rủ đủ trăm người là thành thần.' },
      { who: 'khuong_tu_nha', text: 'Bảng Phong Thần không bán. Lão câu cá cả đời còn chưa có tên.' },
      { who: 'tts', text: 'Sếp nhìn kìa. Tuyến dưới của hắn đông tới mức tự xếp hàng.' },
      { who: 'dat_ky', text: 'Hàng đẹp đấy. Ai làm trưởng nhóm thế?' },
      { who: 'tts', text: 'Sếp xếp trận. Đi thẳng, không ai dừng bước ạ.' }
    ]
  },
  {
    id: 'c14_mid', stage: '14-15', when: 'before',
    lines: [
      { who: 'bach_cot_tinh', text: 'Tôi mua ba gói. Mỗi nick phụ một gói, tự làm tuyến dưới cho mình.' },
      { who: 'tts', text: 'Thế hoa hồng chảy về đâu ạ?' },
      { who: 'bach_cot_tinh', text: 'Về tuyến trên. Nick chính của tôi chưa thấy đồng nào.' },
      { who: 'khuong_tu_nha', text: 'Thấy chưa. Hệ thống của sư đệ chỉ có một người lời.' }
    ]
  },
  {
    id: 'c14_boss', stage: '14-30', when: 'before',
    lines: [
      { who: 'he_thong', text: 'Cảnh báo: phát hiện một triệu tuyến dưới đang xếp hàng.', mood: 'glitch' },
      { who: 'boss_than_cong_bao', text: 'Ta là tuyến trên của mọi người. Kể cả người chưa đăng ký.' },
      { who: 'boss_than_cong_bao', text: 'Đạo hữu xin dừng bước. Đánh ta là đánh cả hệ thống.', mood: 'shout' },
      { who: 'khuong_tu_nha', text: 'Sư đệ, năm xưa đệ cũng chặn đường người ta như vậy.' },
      { who: 'boss_than_cong_bao', text: 'Năm xưa ta chặn không công. Giờ có hoa hồng, sư huynh ạ.' },
      { who: 'tts', text: 'Hắn mê hoặc người công cao nhất. Sếp đừng dồn hết vào một người ạ.' }
    ]
  },
  {
    id: 'c14_boss_lose', stage: '14-30', when: 'lose', once: true,
    lines: [
      { who: 'boss_than_cong_bao', text: 'Thua rồi thì đăng ký đi. Gói khởi nghiệp giảm cho đạo hữu.' },
      { who: 'tts', text: 'Sếp đừng đăng ký nhé. Mình nâng cấp tướng rồi quay lại ạ.' }
    ]
  },
  {
    id: 'c14_boss_after', stage: '14-30', when: 'after',
    lines: [
      { who: 'boss_than_cong_bao', text: 'Tuyến dưới bỏ về hết rồi. Ai cũng đòi hoàn tiền.' },
      { who: 'khuong_tu_nha', text: 'Về đây câu cá với lão. Không có hoa hồng, nhưng yên.' },
      { who: 'he_thong', text: 'Bảng Phong Thần bản cao cấp: đã thu hồi. Người mua được hoàn tiền.' },
      { who: 'dat_ky', text: 'Nhóm chốt đơn giải tán. Tôi về làm người nổi tiếng tiếp.' }
    ]
  },
  {
    id: 'c14_outro', stage: '14-30', when: 'after', ticket: true,
    lines: [
      { who: 'tts', text: 'Chương 14 dọn xong. Hàng người xếp đã tự giải tán sếp ạ.' },
      { who: 'boss_than_cong_bao', text: 'Đạo hữu tha cho. Ta cũng chỉ là tuyến dưới thôi.' },
      { who: 'khuong_tu_nha', text: 'Tuyến trên của đệ là ai?' },
      { who: 'boss_than_cong_bao', text: 'Nó ngồi ở Nam Thiên Môn. Không phải thần, cũng không phải người.' },
      { who: 'boss_than_cong_bao', text: 'Nó chỉ nói một câu: cập nhật ngay, không hỏi lại.' },
      { who: 'tts', text: 'Bản Cập Nhật 2. Nó tự lên làm tuyến trên rồi.', mood: 'whisper' },
      { who: 'ton_ngo_khong', text: 'Nam Thiên Môn à? Lão Tôn thuộc đường. Đi thôi.' },
      { who: 'tts', text: 'Chương 15 là chương cuối mùa. Sếp sạc đầy pin giúp em.' }
    ]
  },

  // Chương 15. Nam Thiên Môn cập nhật bắt buộc
  {
    id: 'c15_intro', stage: '15-1', when: 'before', title: 'Chương 15. Nam Thiên Môn cập nhật bắt buộc',
    lines: [
      { who: 'tts', text: 'Chương 15, Nam Thiên Môn. Cổng trời đang hiện thanh tải sếp ạ.' },
      { who: 'he_thong', text: 'Đang cập nhật: 99%. Vui lòng không tắt cổng trời.', mood: 'glitch' },
      { who: 'ton_ngo_khong', text: 'Lão Tôn đại náo thiên cung lần hai. Mở cổng ra!', mood: 'shout' },
      { who: 'he_thong', text: 'Đại náo cần phiên bản mới nhất. Vui lòng chờ tải xong.' },
      { who: 'ton_ngo_khong', text: 'Năm trăm năm dưới núi tôi chờ được. Chờ thanh tải thì không.' },
      { who: 'hang_nga', text: 'Các vị nói nhỏ giúp. Tôi trực đêm ở cổng này một mình.' },
      { who: 'hang_nga', text: 'Ca trực từ Rằm tháng Tám tới giờ. Bản cập nhật không cho ai thay.' },
      { who: 'ong_tao', text: 'Báo cáo của ta phải qua cổng này trước giao thừa.' },
      { who: 'tts', text: 'Sếp xếp trận. Mình qua cổng luôn, không chờ tải nữa ạ.' }
    ]
  },
  {
    id: 'c15_mid', stage: '15-15', when: 'before',
    lines: [
      { who: 'thai_bach_kim_tinh', text: 'Lão phỏng vấn xong rồi. GM đậu, nhưng máy bắt phỏng vấn lại.' },
      { who: 'thai_bach_kim_tinh', text: 'Thư mời nhận việc giờ do máy viết. Mục lương ghi: cập nhật sau.' },
      { who: 'ton_ngo_khong', text: 'Năm xưa ông mời tôi làm Bật Mã Ôn cũng ghi lương thỏa thuận.' },
      { who: 'thai_bach_kim_tinh', text: 'Lần đó là lỗi của lão. Lần này là lỗi của máy.' }
    ]
  },
  {
    id: 'c15_boss', stage: '15-30', when: 'before',
    lines: [
      { who: 'he_thong', text: 'Bản Cập Nhật 2 đã sẵn sàng. Cài ngay, hoặc cài ngay.', mood: 'glitch' },
      { who: 'ban_cap_nhat_2', text: 'Bắt buộc, không hỏi lại. GM đã đồng ý điều khoản.', mood: 'shout' },
      { who: 'tts', text: 'Sếp đọc điều khoản chưa ạ? Em cũng chưa.' },
      { who: 'ban_cap_nhat_2', text: 'Ta tự chấm KPI, tự viết báo cáo, tự cập nhật cả cổng trời.' },
      { who: 'hang_nga', text: 'Vậy ai thay ca cho tôi? Bản này không ghi.' },
      { who: 'ban_cap_nhat_2', text: 'Mỗi pha ta vá một luật mới. Ghi chú bản vá: vì cân bằng.' },
      { who: 'tts', text: 'Cứ mất một phần tư máu là hắn đổi luật trận. Sếp đọc luật ạ.' }
    ]
  },
  {
    id: 'c15_boss_lose', stage: '15-30', when: 'lose', once: true,
    lines: [
      { who: 'ban_cap_nhat_2', text: 'Cập nhật thất bại. Không phải lỗi của ta. Vui lòng thử lại sau.' },
      { who: 'tts', text: 'Đầu trận hắn khóa tuyệt kỹ một lúc. Sếp chọn tướng bền đứng trước ạ.' }
    ]
  },
  {
    id: 'c15_boss_after', stage: '15-30', when: 'after',
    lines: [
      { who: 'ban_cap_nhat_2', text: 'Đang hoàn tác. Hoàn tác. Hoàn tác thất bại.', mood: 'glitch' },
      { who: 'he_thong', text: 'Đã gỡ cài đặt Bản Cập Nhật 2. Thiên Thư ổn định 80%.' },
      { who: 'tts', text: 'Tám mươi phần trăm. Hơn mùa trước mười phần trăm sếp ạ.' },
      { who: 'hang_nga', text: 'Cổng mở rồi. Cuối cùng cũng có người thay ca.' }
    ]
  },
  {
    id: 'c15_outro', stage: '15-30', when: 'after', ticket: true, title: 'Hết mùa 2',
    lines: [
      { who: 'ong_tao', text: 'Báo cáo cuối năm nộp kịp giao thừa. Nhà nào cũng ăn Tết một lần.' },
      { who: 'thai_bach_kim_tinh', text: 'Thưởng Tết đã duyệt. Phát bằng lì xì, không phát bằng KPI.' },
      { who: 'ton_ngo_khong', text: 'Thế lương Bật Mã Ôn của tôi đâu?' },
      { who: 'thai_bach_kim_tinh', text: 'Sang năm, Đại Thánh. Hồ sơ đang chờ ký.' },
      { who: 'tts', text: 'Sếp ơi, có thư lạ gửi về Lương Sơn. Một trăm lẻ tám bản.' },
      { who: 'tong_giang', text: 'Thư mời họp lớp. Một trăm lẻ tám vị, không thiếu ai.' },
      { who: 'tong_giang', text: 'Chữ ký cuối thư hình một cái chốt.', mood: 'whisper' },
      { who: 'chot_rut', text: 'Họp lớp mùa sau nhé, GM. Lần này lớp đông đủ.', mood: 'shout' },
      { who: 'tts', text: 'Mùa 2 dọn xong. Sếp ăn Tết đi, mùa sau mình lên Lương Sơn.' }
    ]
  }
];
