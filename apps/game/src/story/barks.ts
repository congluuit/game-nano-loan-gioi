// Câu thoại xoay vòng của tướng: vào trận, tung tuyệt kỹ, bị hạ, thắng, khi gacha ra, khi nâng cấp.
// Viết để đọc thành tiếng được, đây cũng là kịch bản cho gói voice sau này.
import { skinData, skinDef, skinTextOf } from '@nxt/data';
import type { BarkKind, HeroBarks } from './types';

export const HERO_BARKS: Record<string, HeroBarks> = {
  lu_bo: {
    enter: [
      'Lữ Bố vào trận. Ai trả lương thì đứng sau tôi.',
      'Ngựa Xích Thố đang bảo dưỡng, hôm nay tôi chạy bộ.',
      'Đội này mấy phe? Càng nhiều chủ tôi càng mạnh.'
    ],
    ult: [
      'Phương Thiên Quét Ngang!',
      'Quét một đường, cả hàng nghỉ việc!',
      'Đứng thành hàng giúp tôi, cảm ơn!'
    ],
    down: [
      'Tôi xin nghỉ phép, không phải thua.',
      'Gửi hồ sơ của tôi sang đội bên kia giúp nhé.',
      'Lỗi hiển thị. Cả thanh máu cũng hiển thị sai.'
    ],
    win: [
      'Thắng rồi. Tôi ở lại thêm một tuần.',
      'Thiên hạ đệ nhất, kể cả khi hiển thị hơi to.',
      'Ghi vào hồ sơ xin việc: lại thắng.'
    ],
    gacha: [
      'Không phải quảng cáo láo. Lữ Bố thật, hơi mập.',
      'Sếp rút được tôi à? Mình ký hợp đồng ngắn hạn thôi nhé.',
      'Chủ thứ tư rồi. Lần này cho tôi treo máy cho đàng hoàng.'
    ],
    upgrade: [
      'Tăng lương thì tôi ở lại.',
      'Thêm một sao, bớt một lần nhảy việc.',
      'Lên sao rồi. Tôi bắt đầu thấy mình trung thành.'
    ]
  },
  tru_bat_gioi: {
    enter: [
      'Đánh nhanh nhé, tôi để nồi cơm ở nhà.',
      'Tôi đứng trước. Không phải dũng cảm, lười đi ra sau thôi.',
      'Treo máy mà cũng phải ra trận à?'
    ],
    ult: [
      'Hám Ăn! Ăn xong mới đánh tiếp!',
      'Cào chín răng, ăn chín bát!',
      'Ai đói giơ tay, tôi chia!'
    ],
    down: [
      'Cho tôi nằm đây treo máy luôn.',
      'Sư huynh ơi cứu đệ. À thôi, ngủ luôn.',
      'Đói quá, hết sức rồi.'
    ],
    win: [
      'Thắng rồi. Mở tiệc đi sếp.',
      'Thấy chưa, lười đúng lúc cũng là chiến thuật.',
      'Về treo máy thôi. Hôm nay đủ chỉ tiêu rồi.'
    ],
    gacha: [
      'Sếp rút tôi ra à? Ở đây có bao ăn không?',
      'Hạng SR thôi, nhưng ăn bằng ba SSR.',
      'Treo máy là triết lý sống. Rồi sếp sẽ hiểu.'
    ],
    upgrade: [
      'Lên sao thì tăng khẩu phần nhé.',
      'Mạnh hơn rồi. Giờ tôi lười được lâu hơn.',
      'Thêm một sao, thêm một bát.'
    ]
  },
  thanh_giong: {
    enter: [
      'Cho ăn cơm trước đã.',
      'Ba năm không nói. Giờ nói: đánh.',
      'Đợi tôi một chút, đang lớn.'
    ],
    ult: [
      'Nhổ Tre!',
      'Lớn nhanh như thổi!',
      'Roi gãy thì còn tre!'
    ],
    down: [
      'Chưa no, nên mới ngã.',
      'Ngựa sắt ơi, về chuồng đợi tôi.',
      'Bảy nong cơm, ba nong cà, vẫn chưa đủ.'
    ],
    win: [
      'No rồi. Thắng rồi. Về thôi.',
      'Đánh xong thì bay về trời. Nhưng game không cho.',
      'Cả làng góp gạo nuôi, không phụ lòng.'
    ],
    gacha: [
      'Ba tuổi chưa biết nói. Gặp sếp thì biết.',
      'Sếp có cơm không? Bảy nong là đủ.',
      'SSR, lớn nhanh như thổi. Nuôi tốn cơm lắm đấy.'
    ],
    upgrade: [
      'Lớn thêm rồi. Áo lại chật.',
      'Cơm vào, sao lên.',
      'Thêm một sao, thêm một bụi tre.'
    ]
  },
  gia_cat_luong: {
    enter: [
      'Tôi tính hết rồi, trừ cái quảng cáo.',
      'Gió Đông chưa tới. Các anh cứ đánh trước.',
      'Đứng đúng ô tôi dặn, đừng sáng tạo.'
    ],
    ult: [
      'Mượn Gió Đông!',
      'Gió tới rồi, chạy nhanh lên!',
      'Đúng như kế hoạch, cả gió cũng đúng giờ!'
    ],
    down: [
      'Tính sót một bước. Là bước của tôi.',
      'Ghi lại giúp tôi: lần sau đứng xa hơn.',
      'Gió lại đổi chiều rồi.'
    ],
    win: [
      'Đúng như tôi tính. Trừ cái quảng cáo.',
      'Thắng không khó. Khó là giải thích cho Chu Du.',
      'Thắng rồi. Quạt vẫn còn nguyên lông.'
    ],
    gacha: [
      'Ba lần đến lều cỏ mới mời được tôi. Sếp rút một lần là ra.',
      'Tôi tính được cả tỷ lệ gacha. Sếp đừng hỏi.',
      'Có tôi rồi, sếp chỉ cần treo máy và tin tôi.'
    ],
    upgrade: [
      'Thêm một sao, thêm một nước tính.',
      'Quạt mới à? Gió sẽ mạnh hơn.',
      'Lên sao rồi. Chu Du chắc buồn lắm.'
    ]
  },
  tao_thao: {
    enter: [
      'Ai vừa nhắc tôi?',
      'Tôi vào trận rồi. Đừng ai nhắc tên tôi nữa.',
      'Đội mình à? Để tôi nghi từng người một.'
    ],
    ult: [
      'Nhắc Là Tới!',
      'Đứng sau cũng không thoát!',
      'Gọi tên tôi là phải chịu!'
    ],
    down: [
      'Biết ngay mà. Không nên tin ai.',
      'Ai vừa nhắc tôi đấy? Khụ.',
      'Lần này là tôi nghi chưa đủ.'
    ],
    win: [
      'Thắng rồi. Nhưng tôi vẫn nghi.',
      'Thà tôi phụ thiên hạ, chứ trận này không phụ tôi.',
      'Ai kể chuyện thắng hôm nay, nhớ đừng nhắc tên tôi.'
    ],
    gacha: [
      'Sếp rút tôi ra à? Vậy là sếp vừa nhắc tôi.',
      'Tỷ lệ thấp mà vẫn ra. Tôi nghi máy rút có vấn đề.',
      'Tôi tới rồi. Đừng tin ai khác trong đội.'
    ],
    upgrade: [
      'Mạnh hơn. Nghi nhiều hơn.',
      'Lên sao à? Sếp muốn gì ở tôi?',
      'Thêm sao thì tốt. Thêm lòng tin thì không.'
    ]
  },
  luu_bi: {
    enter: [
      'Anh em ta cùng đánh. Tôi khóc sẵn rồi.',
      'Tôi lo máu, các em lo đánh.',
      'Nhân nghĩa đi trước, hồi máu theo sau.'
    ],
    ult: [
      'Khóc!',
      'Tôi không khóc, mắt tôi cập nhật!',
      'Nước mắt này là thuốc, nhận đi!'
    ],
    down: [
      'Nhờ các em đánh tiếp nhé.',
      'Khóc nhiều quá, hết nước rồi.',
      'Cho tôi nằm cạnh anh em.'
    ],
    win: [
      'Thắng rồi. Tôi khóc vì vui.',
      'Không ai bị bỏ lại. Thế mới là nhân nghĩa.',
      'Ghi công cho cả đội. Tôi chỉ khóc thôi.'
    ],
    gacha: [
      'Sếp rút được tôi. Thế hai em tôi đâu?',
      'Hạng SR, nhưng lòng nhân hạng UR.',
      'Tôi đã khóc khi thấy tỷ lệ. Giờ khóc vì vui.'
    ],
    upgrade: [
      'Lên sao rồi. Cảm động quá.',
      'Sếp đối tốt thế, tôi khóc mất.',
      'Mạnh hơn rồi. Ai bị thương cứ gọi tôi.'
    ]
  },
  chu_du: {
    enter: [
      'Trời sinh Du rồi. Đừng nhắc ai khác.',
      'Lửa sẵn rồi. Thuyền địch xếp gần nhau chưa?',
      'Có Gia Cát Lượng trong đội à? Tôi đánh mạnh hơn.'
    ],
    ult: [
      'Hỏa Thiêu Xích Bích!',
      'Cháy hết hàng sau!',
      'Sao còn sinh Lượng!'
    ],
    down: [
      'Trời sinh Du, sao còn sinh Lượng!',
      'Lửa tắt rồi, tôi cũng vậy.',
      'Đừng để Gia Cát Lượng thấy cảnh này.'
    ],
    win: [
      'Thắng rồi. Ghi tên tôi to hơn tên ông Lượng.',
      'Thắng rồi. Không cần mượn gió ai.',
      'Lửa vẫn còn. Lần sau đốt thêm.'
    ],
    gacha: [
      'Sếp nhớ nhé, rút được tôi trước ông Lượng.',
      'Trời sinh Du. Sếp sinh ra để rút được tôi.',
      'Có tôi là có lửa. Gió thì tự lo.'
    ],
    upgrade: [
      'Lên sao rồi. Ông Lượng mấy sao?',
      'Lửa to hơn rồi đấy.',
      'Thêm một sao, bớt một lần ghen.'
    ]
  },
  duong_tang: {
    enter: [
      'A di đà Phật. Các con nghe thầy nói đã.',
      'Bần tăng nói ngắn thôi. Ngắn theo kiểu bần tăng.',
      'Đánh nhau là không tốt. Nhưng vào trận rồi thì đánh.'
    ],
    ult: [
      'Lải Nhải!',
      'Con khỉ, nghe thầy nói hết đã!',
      'Im lặng mà nghe kinh!'
    ],
    down: [
      'Ngộ Không ơi, cứu thầy!',
      'Kiếp nạn thứ tám mươi hai đây.',
      'Thầy chưa nói xong mà!'
    ],
    win: [
      'A di đà Phật. Thắng rồi, giờ thầy giảng bài.',
      'Thắng là nhờ thầy nói đúng lúc.',
      'Thêm một kiếp nạn đã qua. Còn tám mươi.'
    ],
    gacha: [
      'A di đà Phật. Thí chủ rút được bần tăng là có duyên.',
      'Bần tăng hạng SR. Nhưng đọc kinh dài như SSR.',
      'Thầy tới rồi. Ngộ Không thì đang tải.'
    ],
    upgrade: [
      'Lên sao rồi. Bần tăng nói được lâu hơn.',
      'Thêm một sao, thêm một trang kinh.',
      'Cảm ơn thí chủ. Để thầy giảng về lòng biết ơn.'
    ]
  },
  ton_ngo_khong: {
    enter: [
      'Lão Tôn tới đây!',
      'Lại tăng ca à? Được, đánh nhanh rồi về.',
      'Gậy đâu? À đây. Đánh thôi.'
    ],
    ult: [
      'Phân Thân!',
      'Ba lão Tôn, ba cây gậy!',
      'Gậy tôi to hơn tỷ lệ ra SSR!'
    ],
    down: [
      'Năm trăm năm dưới núi còn chịu được mà.',
      'Sư phụ đừng niệm chú nữa mà!',
      'Lão Tôn xin tải lại. Chờ tí.'
    ],
    win: [
      'Thắng! Sư phụ, con về được chưa?',
      'Hỏa nhãn kim tinh, nhìn đâu trúng đó.',
      'Xong việc. Ghi giờ tăng ca cho lão Tôn.'
    ],
    gacha: [
      'Lão Tôn ra rồi! Tỷ lệ thấp cỡ nào cũng không giữ nổi.',
      'Ngày xưa chui từ đá ra, giờ chui từ máy rút ra.',
      'Tôi tới rồi. Sếp nhớ mua thêm chuối.'
    ],
    upgrade: [
      'Gậy dài thêm rồi!',
      'Lên sao mà không phải đội vòng kim cô thì tốt.',
      'Bảy mươi hai phép biến hóa, giờ thêm một sao.'
    ]
  },
  vo_tong: {
    enter: [
      'Rượu đâu? Uống xong mới đánh.',
      'Có hổ không? Không có thì boss cũng được.',
      'Mười tám bát rồi. Giờ mới tỉnh.'
    ],
    ult: [
      'Đả Hổ!',
      'Rượu ở đâu, hổ ở đó!',
      'Một quyền cho bát thứ mười chín!'
    ],
    down: [
      'Say quá, tưởng địch là hổ.',
      'Cho tôi thêm một bát nữa.',
      'Hổ thật à? Thế thì tôi chịu.'
    ],
    win: [
      'Thắng rồi. Rót rượu đi.',
      'Boss to cỡ nào cũng không bằng con hổ.',
      'Đánh xong rồi. Giờ đi tìm hổ.'
    ],
    gacha: [
      'Rượu ở đâu, hổ ở đó. Sếp ở đâu, tôi ở đó.',
      'Sếp rút được tôi à? Mời tôi một bát.',
      'Võ Tòng tới rồi. Boss nào cũng run.'
    ],
    upgrade: [
      'Lên sao rồi. Đi tìm hổ thôi.',
      'Mạnh hơn rồi. Hổ nên cẩn thận.',
      'Tửu lượng tăng, quyền cũng tăng.'
    ]
  },
  nguy_quan_tu: {
    enter: [
      'Tôi đến vì đại nghĩa. Và vì tôi.',
      'Các vị cứ đứng trước. Tôi che chở từ phía sau.',
      'Đạo đức đi trước, kiếm đi sau.'
    ],
    ult: [
      'Quân Tử Chi Giao!',
      'Giáp cho mọi người, nộ cho tôi!',
      'Tôi làm vì đại nghĩa, và vì tôi!'
    ],
    down: [
      'Tôi hy sinh vì mọi người. Nhớ ghi lại.',
      'Thật ra tôi định đầu hàng mà.',
      'Đừng livestream cảnh này nhé.'
    ],
    win: [
      'Thắng rồi. Khiêm tốn mà nói, công lớn nhất là của tôi.',
      'Đại nghĩa thắng. Tôi cũng thắng.',
      'Nhờ mọi người cả. Nhưng chủ yếu là tôi.'
    ],
    gacha: [
      'Sếp rút được tôi. Một lựa chọn rất đạo đức.',
      'Hạng SR, nhưng mặt nào cũng sáng.',
      'Tôi vào đội vì đại nghĩa. Lương bàn sau.'
    ],
    upgrade: [
      'Lên sao rồi. Tôi sẽ dùng nó cho mọi người. Chủ yếu.',
      'Sếp thật sáng suốt. Tôi đã nói thế từ đầu.',
      'Thêm một sao. Đạo đức cũng thêm một sao.'
    ]
  },
  chu_cuoi: {
    enter: [
      'Tôi không vào trận. Tôi đang ở cung trăng.',
      'Thiên Thư chưa bao giờ hỏng. Tin tôi.',
      'Cho tôi đứng cột giữa, gốc đa ở đó.'
    ],
    ult: [
      'Nói Dối Như Cuội!',
      'Nhìn kìa, sau lưng anh có con trâu!',
      'Đòn này không đau đâu. Tin tôi!'
    ],
    down: [
      'Tôi chưa ngã. Tôi đang nằm nghỉ.',
      'Ôm gốc đa, bay lên trăng thôi.',
      'Không đau. Thật. Hơi đau.'
    ],
    win: [
      'Thắng rồi! Lần này tôi không nói dối.',
      'Tôi biết trước là thắng. Lúc nãy tôi nói dối là không biết.',
      'Về gốc đa kể lại. Kể to hơn một chút.'
    ],
    gacha: [
      'Tỷ lệ ra tôi là một trăm phần trăm. Tin tôi.',
      'Sếp rút được Cuội. Từ giờ đừng tin ai, trừ tôi.',
      'Tôi là SSR. Chữ SR kia là lỗi hiển thị.'
    ],
    upgrade: [
      'Lên sao rồi. Thật ra tôi năm sao lâu rồi.',
      'Cảm ơn sếp. Tôi sẽ nói dối ít đi. Có thể.',
      'Gốc đa cũng mọc thêm một cành.'
    ]
  },

  // 24 tướng mới đầu tiên. 28 tướng còn lại viết ở.
  quan_vu: {
    enter: [
      'Quan Vũ đây. Chỉ tiêu hôm nay: năm ải, sáu tướng.',
      'Đợi tôi đọc xong trang Xuân Thu này đã.',
      'Đại ca ở đâu, tôi ở đó. Đại ca đang khóc à?'
    ],
    ult: [
      'Thanh Long Yển Nguyệt!',
      'Một đao, khỏi cần ải thứ hai!',
      'Máu càng ít, đao càng nặng!'
    ],
    down: [
      'Mất Kinh Châu rồi. À không, mất máu thôi.',
      'Đại ca ơi, đệ về banner trước nhé.',
      'Thanh Long Đao hôm nay nặng quá.'
    ],
    win: [
      'Chém xong rồi. Chén rượu còn ấm không?',
      'Qua thêm một ải. Còn bốn ải nữa là đủ chỉ tiêu.',
      'Ghi công cho đại ca. Tôi chỉ vuốt râu thôi.'
    ],
    gacha: [
      'Quan Vũ tới. Sếp kết nghĩa chưa mà dám rút?',
      'Sếp rút được tôi. Đại ca với tam đệ ở banner sau.',
      'Trung nghĩa trọn đời. Lương thì tháng nào trả tháng đó.'
    ],
    upgrade: [
      'Thêm một sao, thêm một ải vượt được.',
      'Đao mài sắc hơn rồi. Sếp đứng xa ra chút.',
      'Lên sao rồi. Râu cũng dài thêm một đốt.'
    ]
  },
  tu_ma_y: {
    enter: [
      'Tôi không vội. Đối thủ nghỉ hưu trước là tôi thắng.',
      'Có Gia Cát Lượng bên kia à? Tôi lui ba mươi dặm.',
      'Đứng sau tôi. Tôi chịu đòn bằng sự kiên nhẫn.'
    ],
    ult: [
      'Nằm Chờ!',
      'Cứ đánh đi, lát tôi trả đủ!',
      'Chờ đủ lâu thì tới lượt tôi!'
    ],
    down: [
      'Không sao. Tôi giả bệnh thôi.',
      'Lại thành trống à? Lần sau tôi vào thật.',
      'Tôi chỉ nằm chờ, hơi lâu thôi.'
    ],
    win: [
      'Thấy chưa, sống lâu cũng là một loại chiến thuật.',
      'Chờ cả trận, cuối cùng cũng tới lượt tôi.',
      'Thắng rồi. Gia Cát Lượng đâu, ra đây xem.'
    ],
    gacha: [
      'Sếp rút được tôi à? Tôi chờ ở đây lâu rồi.',
      'Tỷ lệ thấp thì sao. Tôi chờ được.',
      'Kiên nhẫn mới là SSR thật. Sếp sẽ hiểu, từ từ.'
    ],
    upgrade: [
      'Lên sao rồi. Chờ thêm tí là mạnh thêm tí.',
      'Không vội. Sao nào rồi cũng tới.',
      'Thêm một sao. Sống thêm vài mùa nữa.'
    ]
  },
  truong_phi: {
    enter: [
      'Yến Nhân Trương Dực Đức đây! Ai dám ra?',
      'Tôi đứng trước. Hét to là việc của tôi.',
      'Uống xong bát này rồi đánh. Không, hai bát.'
    ],
    ult: [
      'Gầm Cầu Trường Bản!',
      'Ai dám đánh với ta!',
      'Nghe tiếng hét chưa? Lùi lại!'
    ],
    down: [
      'Say quá, ngủ một giấc đã.',
      'Nhị ca ơi, đệ hét hết hơi rồi.',
      'Cầu sập rồi. À, là tôi sập.'
    ],
    win: [
      'Thắng rồi! Mở rượu! Hai vò!',
      'Hét một tiếng, địch tự chạy. Tiết kiệm sức.',
      'Đại ca, nhị ca, đệ thắng rồi nhé!'
    ],
    gacha: [
      'Trương Phi đây! Sếp nói to lên, tôi nghe không rõ!',
      'Rút được tôi là được tặng kèm cái loa.',
      'Hai anh tôi đâu? Chưa ra à? Tôi đợi.'
    ],
    upgrade: [
      'Lên sao rồi! Hét to thêm một nấc!',
      'Mạnh hơn rồi. Rượu cũng phải tăng theo.',
      'Thêm một sao! Ai muốn nghe tôi gầm thử?'
    ]
  },
  trieu_van: {
    enter: [
      'Thường Sơn Triệu Tử Long, giao hàng tận nơi.',
      'Vào ra bảy lần. Lần thứ tám tính phí.',
      'Ai thấp máu cứ gọi. Tôi bế được.'
    ],
    ult: [
      'Bảy Lần Vào Ra!',
      'Vào lấy đầu, ra lấy người!',
      'Cả người là gan, không sợ gì!'
    ],
    down: [
      'Ấu chúa an toàn chứ? Vậy là được.',
      'Lần thứ tám thì không ra kịp.',
      'Ghi lại giúp tôi: đi về không đủ chuyến.'
    ],
    win: [
      'Giao xong. Không ai bị bỏ lại.',
      'Bảy lần vào ra, không trầy chiếc giáp nào.',
      'Thắng rồi. Đứa bé ngủ ngon chứ?'
    ],
    gacha: [
      'Triệu Vân tới. Ai cần cứu, tôi đi liền.',
      'Sếp rút được tôi. Bảo hiểm cả đội trọn gói.',
      'Toàn thân là gan. Kể cả gan rút gacha.'
    ],
    upgrade: [
      'Lên sao rồi. Chạy thêm được một chuyến.',
      'Thương mài sắc rồi. Ra trận thôi.',
      'Thêm một sao, thêm một lần vào ra.'
    ]
  },
  dieu_thuyen: {
    enter: [
      'Điêu Thuyền đây. Hôm nay để bên kia tự cãi nhau.',
      'Kế liên hoàn sẵn rồi. Các anh cứ đứng xem.',
      'Tôi không đánh ai. Tôi để họ tự đánh nhau.'
    ],
    ult: [
      'Liên Hoàn Kế!',
      'Anh kia vừa nói xấu anh đấy!',
      'Đánh nhau đi, tôi chỉ đứng xem!'
    ],
    down: [
      'Kế hay quá, tự trúng luôn.',
      'Trăng ơi, đừng nhìn mà.',
      'Lần sau tôi chia rẽ sớm hơn.'
    ],
    win: [
      'Thắng rồi. Bên kia vẫn đang cãi nhau.',
      'Không tốn giọt máu nào. Chỉ tốn vài câu nói.',
      'Ghi vào hồ sơ: lại một nhóm tan rã.'
    ],
    gacha: [
      'Sếp rút được tôi. Đội bạn chuẩn bị rạn nứt.',
      'Tôi từng làm cha con nhà kia trở mặt. Sếp yên tâm.',
      'Lữ Bố có trong đội à? Tôi xin đứng xa.'
    ],
    upgrade: [
      'Lên sao rồi. Kế cũng dài thêm một vòng.',
      'Cảm ơn sếp. Tôi sẽ dùng nó để gây chuyện.',
      'Thêm một sao, thêm một mối hiểu lầm.'
    ]
  },
  hoa_da: {
    enter: [
      'Bác sĩ của đội đây. Ai đau cứ xếp hàng.',
      'Khởi động đã. Ngũ Cầm Hí, năm con vật, năm phút.',
      'Đánh nhẹ tay thôi, tôi hết băng gạc rồi.'
    ],
    ult: [
      'Ngũ Cầm Hí!',
      'Hổ, hươu, gấu, khỉ, chim, hồi máu!',
      'Uống thuốc đi, đừng hỏi thành phần!'
    ],
    down: [
      'Bác sĩ cũng cần bác sĩ chứ.',
      'Kê đơn cho tôi nghỉ dài hạn đi.',
      'Đã bảo đừng nhận khám đầu cho Tào Tháo mà.'
    ],
    win: [
      'Thắng rồi. Cả đội nhớ khám định kỳ.',
      'Không ai nằm lại. Phòng khám hôm nay vắng.',
      'Kết luận: cả đội khỏe, địch thì không.'
    ],
    gacha: [
      'Thần y tới. Sếp có bảo hiểm không?',
      'Sếp rút được tôi. Khám miễn phí lần đầu.',
      'Tào Tháo có trong đội không? Tôi hỏi cho chắc.'
    ],
    upgrade: [
      'Lên sao rồi. Tay mổ vững hơn.',
      'Thêm một sao, thêm một bài thuốc.',
      'Cảm ơn sếp. Nhớ uống đủ nước nhé.'
    ]
  },
  hua_chu: {
    enter: [
      'Hứa Chử đây. Áo để ở nhà cho mát.',
      'Tôi đứng trước. Bảo vệ là nghề của tôi.',
      'Thừa tướng có trong đội không? Tôi canh cửa.'
    ],
    ult: [
      'Cởi Trần Đánh!',
      'Áo vướng quá, cởi luôn!',
      'Khiên đâu cần, có máu dày là đủ!'
    ],
    down: [
      'Lẽ ra nên mặc áo vào.',
      'Biết vậy đã mặc giáp.',
      'Thừa tướng, chạy đi!'
    ],
    win: [
      'Thắng rồi. Giờ mặc áo vào được chưa?',
      'Canh xong một trận. Không ai lọt qua.',
      'Đánh tay không vẫn thắng. Ghi vào lý lịch.'
    ],
    gacha: [
      'Hứa Chử tới. Hạng R nhưng canh cửa hạng SSR.',
      'Sếp rút được bảo vệ. Tôi canh cửa miễn phí.',
      'Người ta gọi tôi Hổ Si. Si là si mê đánh nhau.'
    ],
    upgrade: [
      'Lên sao rồi. Máu dày thêm một lớp.',
      'Thêm một sao. Tường lại xây thêm một hàng gạch.',
      'Mạnh hơn rồi. Vẫn không mặc áo.'
    ]
  },
  hoang_cai: {
    enter: [
      'Hoàng Cái đây. Đánh tôi trước đi, tôi chịu được.',
      'Thuyền lửa sẵn rồi. Gió thì chờ ông Lượng.',
      'Tôi già rồi, nhưng chịu đòn vẫn giỏi.'
    ],
    ult: [
      'Khổ Nhục Kế!',
      'Đau tôi trước, đau địch sau!',
      'Đánh tôi đi, rồi xem tôi đánh lại!'
    ],
    down: [
      'Lần này đau thật, không phải kế.',
      'Diễn hơi sâu quá rồi đấy.',
      'Thuyền lửa cháy nhầm thuyền mình rồi.'
    ],
    win: [
      'Thắng rồi. Trận roi hôm qua cũng đáng.',
      'Một người chịu đau, cả đội ăn mừng.',
      'Ghi vào hồ sơ: lại hy sinh có kế hoạch.'
    ],
    gacha: [
      'Hoàng Cái tới. Sếp cứ đánh, tôi tự nguyện.',
      'Hạng R, nhưng chịu khổ hạng SSR.',
      'Chu đô đốc có trong đội không? Tôi mang thuyền rồi.'
    ],
    upgrade: [
      'Lên sao rồi. Chịu được thêm vài roi.',
      'Thêm một sao. Kế nào cũng diễn được.',
      'Cảm ơn sếp. Đỡ phải tự đánh mình.'
    ]
  },
  tieu_kieu: {
    enter: [
      'Tiểu Kiều đây. Cả đội lên dây chưa?',
      'Tôi thổi sáo, các anh cứ đánh theo nhịp.',
      'Ai đánh sai nhịp, tôi ghi lại hết.'
    ],
    ult: [
      'Thổi Sáo!',
      'Lên nhạc! Lên nộ!',
      'Nhịp này mà không hăng thì chịu!'
    ],
    down: [
      'Lạc nhịp mất rồi.',
      'Sáo hết hơi. Tôi cũng vậy.',
      'Chu lang ơi, bài này tôi thổi sai.'
    ],
    win: [
      'Thắng rồi. Cả đội đánh đúng nhịp đấy.',
      'Hết bài. Mời khán giả về.',
      'Thắng rồi. Ai lệch nhịp tôi vẫn nhớ.'
    ],
    gacha: [
      'Tiểu Kiều tới. Sếp thích nghe bài gì?',
      'Hạng R thôi, nhưng sáo thổi không cần bậc.',
      'Chu đô đốc đâu? Tôi mang sáo rồi.'
    ],
    upgrade: [
      'Lên sao rồi. Sáo kêu trong hơn.',
      'Thêm một sao, thêm một khúc nhạc.',
      'Cảm ơn sếp. Tặng sếp một đoạn điệp khúc.'
    ]
  },
  na_tra: {
    enter: [
      'Na Tra đây. Ba đầu sáu tay, làm ba việc một lúc.',
      'Bánh xe lửa sạc đầy rồi. Lên đường!',
      'Long Vương có trong đội bạn không? Tôi hỏi thôi.'
    ],
    ult: [
      'Tam Đầu Lục Tý!',
      'Ba đầu nhìn ba đứa, sáu tay đánh cả ba!',
      'Một đòn, hai đòn, bay luôn!'
    ],
    down: [
      'Ba đầu mà vẫn không thấy đòn.',
      'Bánh xe lửa hết pin rồi.',
      'Sư phụ ơi, làm lại thân sen giúp con.'
    ],
    win: [
      'Thắng rồi! Sáu tay vỗ ba lần.',
      'Làm ba việc một lúc, vẫn xong sớm.',
      'Thắng! Về nhà kẻo cha lại cằn nhằn.'
    ],
    gacha: [
      'Na Tra tới! Sếp có ổ cắm cho bánh xe lửa không?',
      'Một tướng làm việc bằng ba. Lương thì một thôi.',
      'Rút được tôi là được ba cái đầu biết nghĩ.'
    ],
    upgrade: [
      'Lên sao rồi! Thêm cái tay thứ bảy được không?',
      'Bánh xe quay nhanh hơn rồi!',
      'Thêm một sao. Ba cái đầu tranh nhau nhận.'
    ]
  },
  nhi_lang_than: {
    enter: [
      'Nhị Lang Thần đây. Mắt thứ ba đã bật.',
      'Bảy mươi ba phép biến hóa. Hơn con khỉ đúng một.',
      'Chó ơi, ngồi. Đợi lệnh rồi cắn.'
    ],
    ult: [
      'Thiên Nhãn!',
      'Mắt thứ ba, nhìn xuyên cả cột!',
      'Giáp dày cỡ nào cũng thấy hết!'
    ],
    down: [
      'Mắt thứ ba chớp nhầm lúc.',
      'Chó ơi, cắn giúp ta một đứa.',
      'Không thấy đòn đó. Mắt cần cập nhật.'
    ],
    win: [
      'Thắng rồi. Mắt thứ ba thấy trước từ đầu.',
      'Chó đâu, về thôi. Hôm nay cắn đủ rồi.',
      'Con khỉ đâu? Ra đây xem ta thắng.'
    ],
    gacha: [
      'Nhị Lang Thần tới. Kèm một con chó, không tính phí.',
      'Ta nhìn thấy tỷ lệ của sếp rồi. Hơi buồn.',
      'Con khỉ trong đội à? Hôm nay đánh chung, mai tính.'
    ],
    upgrade: [
      'Lên sao rồi. Mắt thứ ba lên độ phân giải.',
      'Thêm một sao. Chó cũng được thêm khúc xương.',
      'Mạnh hơn rồi. Con khỉ nên lo đi.'
    ]
  },
  bach_cot_tinh: {
    enter: [
      'Bạch Cốt Tinh đây. Tôi có ba nick phụ.',
      'Đường Tăng có trong đội không? Tôi chỉ hỏi thăm.',
      'Đánh tôi đi. Tôi có ba mạng dự phòng.'
    ],
    ult: [
      'Ba Lần Hóa Thân!',
      'Đánh trúng rồi à? Đó là bản nháp!',
      'Thật hay giả, đoán đi!'
    ],
    down: [
      'Mạng thứ nhất thôi. Còn hai.',
      'Lại con khỉ đó!',
      'Hết mạng rồi, đăng ký nick mới thôi.'
    ],
    win: [
      'Thắng rồi. Ba bản tôi cùng ăn mừng.',
      'Đánh mãi không chết. Đó là chiến thuật.',
      'Thắng! Hôm nay con khỉ không nhìn ra.'
    ],
    gacha: [
      'Sếp rút được tôi. Hay là bản giả của tôi?',
      'Hạng SSR, kèm hai bản sao miễn phí.',
      'Ngộ Không đâu? Tôi ra trước, đừng báo nó.'
    ],
    upgrade: [
      'Lên sao rồi. Cả ba bản cùng lên.',
      'Thêm một sao, thêm một lớp ngụy trang.',
      'Cảm ơn sếp. Bản thật cảm ơn, bản giả cũng vậy.'
    ]
  },
  khuong_tu_nha: {
    enter: [
      'Khương Tử Nha đây. Tám mươi tuổi mới đi làm.',
      'Lưỡi câu thẳng. Ai muốn thua thì tự cắn.',
      'Phong Thần Bảng sẵn rồi. Còn trống vài dòng.'
    ],
    ult: [
      'Phong Thần Bảng!',
      'Tên lên bảng rồi, cả đội đánh nó!',
      'Đã ghi thì khỏi xin rút lại!'
    ],
    down: [
      'Câu cả đời, giờ bị cá kéo xuống.',
      'Bảng phong thần ghi nhầm tên mình rồi.',
      'Già rồi, xin nghỉ hưu sớm.'
    ],
    win: [
      'Thắng rồi. Ai muốn thua đã tự cắn câu.',
      'Thắng mà không cần mồi. Chỉ cần kiên nhẫn.',
      'Ghi thêm một dòng vào bảng. Bảng sắp đầy.'
    ],
    gacha: [
      'Sếp rút được tôi. Chắc sếp là người muốn cắn câu.',
      'Tám mươi năm chờ thời. Sếp chỉ chờ mười lần rút.',
      'Không cần mồi, không cần lưỡi cong. Chỉ cần sếp.'
    ],
    upgrade: [
      'Lên sao rồi. Đi làm muộn nhưng lên chức nhanh.',
      'Thêm một sao. Phong Thần Bảng thêm một trang.',
      'Cảm ơn sếp. Lưỡi câu vẫn thẳng như cũ.'
    ]
  },
  hong_hai_nhi: {
    enter: [
      'Hồng Hài Nhi đây. Bố tôi là Ngưu Ma Vương đấy.',
      'Lửa tam muội sẵn rồi. Ai muốn nướng?',
      'Con nít thì sao. Lửa đâu có nhìn tuổi.'
    ],
    ult: [
      'Tam Muội Chân Hỏa!',
      'Nóng chưa? Còn nữa!',
      'Lửa này nước không dập được đâu!'
    ],
    down: [
      'Con mách bố đấy!',
      'Lửa tắt rồi. Không chơi nữa.',
      'Bồ Tát ơi, đừng thu con!'
    ],
    win: [
      'Thắng rồi! Về khoe bố.',
      'Cấp cao hơn thì sao. Lửa không nhìn cấp.',
      'Thắng! Ai thua thì phải mua kẹo.'
    ],
    gacha: [
      'Hồng Hài Nhi tới! Sếp có kẹo không?',
      'Trẻ con thôi, nhưng lửa của người lớn.',
      'Đường Tăng có trong đội không? Con chỉ hỏi thăm.'
    ],
    upgrade: [
      'Lên sao rồi! Lửa to hơn của bố!',
      'Thêm một sao. Cho thêm cái kẹo nữa.',
      'Mạnh hơn rồi! Giờ không ai bắt con đi ngủ.'
    ]
  },
  nguu_ma_vuong: {
    enter: [
      'Ngưu Ma Vương đây. Hàng trước để tôi lo.',
      'Từng kết nghĩa với con khỉ. Giờ tôi tin ít người hơn.',
      'Hỏa Diệm Sơn còn chịu được, trận này là gì.'
    ],
    ult: [
      'Húc Sừng!',
      'Cả hàng, bay!',
      'Trâu húc thì đừng đứng thẳng hàng!'
    ],
    down: [
      'Da trâu mà cũng thủng à?',
      'Phu nhân ơi, mang quạt tới!',
      'Con trai ơi, nhớ báo thù cho bố.'
    ],
    win: [
      'Thắng rồi. Về Hỏa Diệm Sơn nướng tiệc.',
      'Da dày, sừng cứng, trận dễ.',
      'Thắng! Con khỉ, lần này ta không giận nữa.'
    ],
    gacha: [
      'Ngưu Ma Vương tới. Sếp đứng sau, tôi che.',
      'Sếp rút được tôi. Con trai tôi chắc ở banner sau.',
      'Hạng SR, nhưng sừng to hơn mọi SSR.'
    ],
    upgrade: [
      'Lên sao rồi. Sừng dài thêm một tấc.',
      'Thêm một sao, da dày thêm một lớp.',
      'Mạnh hơn rồi. Phu nhân chắc sẽ hài lòng.'
    ]
  },
  thai_thuong_lao_quan: {
    enter: [
      'Lão Quân đây. Lò bát quái đã nóng.',
      'Ai lấy kim đan trong túi tôi? Khai mau.',
      'Luyện đan bốn mươi chín ngày. Đánh trận năm phút.'
    ],
    ult: [
      'Lò Bát Quái!',
      'Vào lò ngồi một lát!',
      'Nướng chín mới thả!'
    ],
    down: [
      'Lò nóng quá, tự nướng mình rồi.',
      'Kim đan đâu? Ai ăn mất rồi?',
      'Già rồi, để lò tự chạy vậy.'
    ],
    win: [
      'Thắng rồi. Phát kim đan cho cả đội.',
      'Đan tốt thì không cần giải thích công thức.',
      'Thắng! Lò vẫn còn nóng, ai cần thì vào.'
    ],
    gacha: [
      'Lão Quân tới. Sếp có cần một cái lò không?',
      'Con khỉ trong đội à? Nó còn nợ tôi năm hồ lô đan.',
      'Rút được tôi là có cả bác sĩ lẫn bếp trưởng.'
    ],
    upgrade: [
      'Lên sao rồi. Lò lên thêm một độ.',
      'Thêm một sao, thêm một viên kim đan.',
      'Cảm ơn sếp. Lò này đốt bằng sao đấy.'
    ]
  },
  sa_tang: {
    enter: [
      'Sa Tăng đây. Hành lý tôi gánh, trận tôi gánh luôn.',
      'Đại sư huynh, sư phụ bị bắt! À nhầm, chưa.',
      'Tôi đứng đây thôi. Có việc gì cứ gọi.'
    ],
    ult: [
      'Gánh Hành Lý!',
      'Đánh vào tôi, đừng đụng hành lý!',
      'Cột này tôi gánh!'
    ],
    down: [
      'Đại sư huynh ơi, sư phụ bị bắt rồi!',
      'Hành lý ai gánh hộ đây?',
      'Tôi ngã rồi. Không ai để ý đâu.'
    ],
    win: [
      'Thắng rồi. Tôi đi xếp lại hành lý.',
      'Đại sư huynh, sư phụ vẫn an toàn.',
      'Thắng rồi. Có ai nhớ tên tôi không?'
    ],
    gacha: [
      'Sa Tăng tới. Sếp có đồ gì cần gánh không?',
      'Hạng R thôi. Nhưng đường Tây Thiên tôi gánh cả.',
      'Ba sư huynh đệ, tôi luôn ra sau cùng. Quen rồi.'
    ],
    upgrade: [
      'Lên sao rồi. Gánh nặng hơn được.',
      'Cảm ơn sếp. Lần đầu có người nhớ tôi.',
      'Thêm một sao. Đòn gánh cũng chắc hơn.'
    ]
  },
  tho_dia: {
    enter: [
      'Thổ Địa đây. Ai cần hỏi đường cứ hỏi.',
      'Đừng gõ gậy xuống đất nữa, tôi lên rồi.',
      'Tôi biết mọi lối tắt trong ải này.'
    ],
    ult: [
      'Hỏi Đường!',
      'Rẽ trái, chạy thẳng, nhanh lên!',
      'Đường tắt đây, cả đội theo tôi!'
    ],
    down: [
      'Tôi chui xuống đất nghỉ chút.',
      'Lạc đường rồi. Lần đầu tiên đấy.',
      'Đại Thánh ơi, đừng gõ nữa!'
    ],
    win: [
      'Thắng rồi. Về bằng đường tắt cho nhanh.',
      'Địa bàn của tôi mà. Thua sao được.',
      'Thắng rồi. Tôi về đất làm việc tiếp.'
    ],
    gacha: [
      'Thổ Địa tới. Sếp lạc đường à?',
      'Hạng R, nhưng thuộc đường như hạng SSR.',
      'Sếp rút được tôi. Từ giờ khỏi cần bản đồ.'
    ],
    upgrade: [
      'Lên sao rồi. Chui đất nhanh hơn.',
      'Thêm một sao. Bản đồ cũng cập nhật.',
      'Cảm ơn sếp. Cái miếu nhỏ của tôi sáng hơn rồi.'
    ]
  },
  bach_long_ma: {
    enter: [
      'Bạch Long Mã đây. Thái tử, kiêm tài xế.',
      'Sư phụ ngồi chắc chưa? À, đây là trận đấu.',
      'Tôi là rồng. Làm ngựa chỉ là việc tạm thời.'
    ],
    ult: [
      'Ngựa Gánh Kinh!',
      'Đứng im đó, tôi tới liền!',
      'Bị trói rồi à? Càng dễ đâm!'
    ],
    down: [
      'Rồng mà ngã như ngựa.',
      'Sư phụ, xin xuống đi bộ giúp con.',
      'Về biển nghỉ chút đã.'
    ],
    win: [
      'Thắng rồi. Ai cần chở về không?',
      'Ngựa thì sao. Bên trong vẫn là rồng.',
      'Thắng rồi. Gửi tin về cho cha ở Tây Hải.'
    ],
    gacha: [
      'Bạch Long Mã tới. Thái tử đấy, đừng bắt kéo xe.',
      'Hạng R, gốc hoàng tộc. Chuyện dài lắm.',
      'Sếp rút được tôi. Có xe đưa đón rồi nhé.'
    ],
    upgrade: [
      'Lên sao rồi. Sắp được làm rồng lại chưa?',
      'Thêm một sao, chạy thêm một dặm.',
      'Cảm ơn sếp. Cha tôi chắc sẽ tự hào.'
    ]
  },
  lo_tri_tham: {
    enter: [
      'Lỗ Trí Thâm đây. Cây nào cản đường, nhổ.',
      'Ba quyền là đủ. Không cần quyền thứ tư.',
      'Đứng sau tôi. Tôi to, che được nhiều.'
    ],
    ult: [
      'Nhổ Liễu!',
      'Cả gốc lẫn rễ, đập luôn!',
      'Cây này hơi nặng, tránh ra!'
    ],
    down: [
      'Cây liễu nặng hơn tôi tưởng.',
      'Cho tôi ngồi tĩnh tâm một lát.',
      'Ba quyền vẫn chưa đủ.'
    ],
    win: [
      'Thắng rồi. Trồng lại cái cây cho người ta.',
      'Ba quyền, một cây, xong trận.',
      'Thắng! Ai muốn xem nhổ liễu lần nữa?'
    ],
    gacha: [
      'Lỗ Trí Thâm tới. Sếp có cây nào cần nhổ không?',
      'Hạng SSR. Cây trong vườn sếp nên lo đi.',
      'Võ Tòng có ở đây không? Huynh đệ lâu rồi chưa gặp.'
    ],
    upgrade: [
      'Lên sao rồi. Nhổ được cây to hơn.',
      'Thêm một sao, thêm một quyền.',
      'Cảm ơn sếp. Tôi đi tìm cây thử sức.'
    ]
  },
  lam_xung: {
    enter: [
      'Lâm Xung đây. Từng dạy tám mươi vạn cấm quân.',
      'Tôi nhịn lâu rồi. Hôm nay khỏi nhịn.',
      'Tuyết rơi chưa? Tôi đánh hay nhất lúc tuyết rơi.'
    ],
    ult: [
      'Báo Tử Đầu!',
      'Một mũi giáo, đâm xuyên luôn!',
      'Ngã một người, tới người sau!'
    ],
    down: [
      'Lại bị gài rồi.',
      'Tuyết lạnh quá.',
      'Nhịn cả đời, vẫn thua.'
    ],
    win: [
      'Thắng rồi. Lần này không ai gài được tôi.',
      'Mười giây đầu là đủ. Phần còn lại cho vui.',
      'Thắng. Gửi lời hỏi thăm sếp cũ.'
    ],
    gacha: [
      'Lâm Xung tới. Sếp đừng giống sếp cũ của tôi nhé.',
      'Giáo đầu cấm quân, giờ làm tướng thuê.',
      'Sếp rút được tôi. Đổi lại đừng gài bẫy tôi.'
    ],
    upgrade: [
      'Lên sao rồi. Giáo dài thêm một tấc.',
      'Thêm một sao. Bớt một lần phải nhịn.',
      'Cảm ơn sếp. Sếp tốt hơn sếp cũ nhiều.'
    ]
  },
  ngo_dung: {
    enter: [
      'Ngô Dụng đây. Quân sư Lương Sơn, không phải Khổng Minh.',
      'Kế đã sẵn. Các anh cứ làm theo, đừng hỏi.',
      'Quạt lông này là của tôi, không mượn ai.'
    ],
    ult: [
      'Trí Đa Tinh!',
      'Đổi chỗ, đổi chỗ, đứng im!',
      'Hàng trước ra sau, hàng sau ra trước!'
    ],
    down: [
      'Tính đúng hết, trừ chỗ tôi đứng.',
      'Kế thì hay, người làm dở.',
      'Đừng kể cho Gia Cát Lượng nghe nhé.'
    ],
    win: [
      'Thắng rồi. Đúng như kế, không cần mượn gió.',
      'Cướp sinh thần cương còn khó hơn trận này.',
      'Ghi công cho quân sư. Quạt cũng có công.'
    ],
    gacha: [
      'Ngô Dụng tới. Sếp đừng gọi nhầm tôi là Khổng Minh.',
      'Hạng SSR. Quạt lông tự mua, không mượn.',
      'Rút được tôi là được thêm một bộ não.'
    ],
    upgrade: [
      'Lên sao rồi. Kế dài thêm một bước.',
      'Thêm một sao. Giờ tôi ngang Gia Cát Lượng chưa?',
      'Cảm ơn sếp. Quạt cũng được bảo dưỡng.'
    ]
  },
  yen_thanh: {
    enter: [
      'Yến Thanh đây. Né trước, đánh sau.',
      'Bắn nỏ, thổi sáo, ca hát. Hôm nay bắn nỏ.',
      'Đánh trúng tôi được thì tôi mời cơm.'
    ],
    ult: [
      'Lãng Tử Hồi Đầu!',
      'Ba mũi liền! Xin lỗi, quen tay!',
      'Né xong rồi, giờ tới tôi!'
    ],
    down: [
      'Né được trăm đòn, trúng đúng một đòn.',
      'Lãng tử nằm nghỉ chút.',
      'Lần này né chậm nửa nhịp.'
    ],
    win: [
      'Thắng rồi. Không ai chạm được áo tôi.',
      'Bắn xong rồi. Giờ thổi một bài sáo.',
      'Thắng! Ai muốn học né, đăng ký với tôi.'
    ],
    gacha: [
      'Yến Thanh tới. Sếp cần gì, tôi biết làm hết.',
      'Đa tài thế này mà chỉ nhận một suất lương.',
      'Sếp rút được tôi. Thử đánh trúng tôi xem.'
    ],
    upgrade: [
      'Lên sao rồi. Né thêm một tí.',
      'Thêm một sao. Thêm một tài lẻ.',
      'Cảm ơn sếp. Tối nay thổi sáo mừng.'
    ]
  },
  ly_quy: {
    enter: [
      'Lý Quỳ đây! Đánh trước, nghĩ sau!',
      'Hai cây búa, không cần kế hoạch.',
      'Quân sư nói gì tôi quên rồi. Cứ xông lên!'
    ],
    ult: [
      'Cuồng Song Phủ!',
      'Máu càng ít, búa càng nhanh!',
      'Xoay xoay xoay! Ai đứng gần thì chịu!'
    ],
    down: [
      'Lẽ ra phải nghe quân sư.',
      'Búa nặng quá rồi.',
      'Ca ca ơi, đệ xông hơi sớm.'
    ],
    win: [
      'Thắng rồi! Không cần kế cũng thắng!',
      'Xong trận. Búa vẫn còn nóng.',
      'Thắng! Tống ca ca, khen đệ đi!'
    ],
    gacha: [
      'Lý Quỳ tới! Sếp chỉ chỗ, tôi xông.',
      'Hai búa một người. Mua một tặng một.',
      'Sếp rút được tôi. Đừng giao việc cần suy nghĩ nhé.'
    ],
    upgrade: [
      'Lên sao rồi! Búa to hơn!',
      'Thêm một sao! Xoay nhanh thêm một vòng!',
      'Mạnh hơn rồi! Còn chờ gì, xông!'
    ]
  },
  hoa_vinh: {
    enter: [
      'Hoa Vinh đây. Sếp chỉ chỗ nào, tôi bắn chỗ đó.',
      'Gió ngược à? Càng hay, bắn khó mới vui.',
      'Hôm nay nhắm con nhạn thứ ba, như mọi khi.'
    ],
    ult: [
      'Thần Tiễn Tiểu Lý Quảng!',
      'Một mũi tên, một chỗ hiểm!',
      'Con nhạn thứ ba, xin lỗi nhé!'
    ],
    down: [
      'Bắn trúng hết, trừ cái hạn nộp báo cáo.',
      'Gió đổi chiều, tên bay lạc.',
      'Hết tên rồi. Ai cho mượn một mũi?'
    ],
    win: [
      'Thắng rồi. Không mũi nào bắn trượt.',
      'Bách phát bách trúng, không phải quảng cáo.',
      'Xong trận. Về tập bắn tiếp cho khỏi quên tay.'
    ],
    gacha: [
      'Hoa Vinh tới. Sếp muốn bắn con nhạn nào?',
      'Hạng SR, nhưng mũi tên thì hạng SSR.',
      'Sếp rút được tôi. Đừng giao báo cáo, tôi hay quên.'
    ],
    upgrade: [
      'Lên sao rồi. Thấy xa thêm một dặm.',
      'Thêm một sao. Thêm một mũi tên trong ống.',
      'Cảm ơn sếp. Mắt tinh hơn, hạn nộp vẫn mờ.'
    ]
  },
  tong_giang: {
    enter: [
      'Tống Giang đây. Anh em cứ yên tâm, có tôi lo.',
      'Đánh xong trận này, tôi xin chiêu an cho cả đội.',
      'Ai thấp máu thì gọi. Mưa tới liền.'
    ],
    ult: [
      'Chiêu An!',
      'Ký đi, lương như cũ, chữ ký tôi đẹp!',
      'Hợp đồng mới cho cả đội!'
    ],
    down: [
      'Chiêu an chưa kịp ký.',
      'Anh em, đừng vì tôi mà buồn.',
      'Mưa tạnh rồi.'
    ],
    win: [
      'Thắng rồi. Anh em vất vả, tối nay tôi mời.',
      'Thắng xong thì mình bàn chuyện chiêu an nhé.',
      'Một trăm lẻ tám anh em, không ai bị bỏ lại.'
    ],
    gacha: [
      'Tống Giang tới. Sếp có định chiêu an tôi không?',
      'Tôi mang cả uy tín Lương Sơn tới đây.',
      'Sếp ký đi. Hợp đồng tôi soạn sẵn rồi.'
    ],
    upgrade: [
      'Lên sao rồi. Tôi thay mặt anh em cảm ơn sếp.',
      'Thêm một sao. Mưa đến đúng lúc hơn.',
      'Cảm ơn sếp. Chữ ký tôi cũng đẹp lên.'
    ]
  },
  cong_ton_thang: {
    enter: [
      'Dự báo hôm nay: mưa sét, đúng ba phần mười.',
      'Công Tôn Thắng đây. Trời bảo gì, tôi bảo nấy.',
      'Ai mang ô thì mở ra đi.'
    ],
    ult: [
      'Gọi Gió Mưa!',
      'Sét đánh chỗ nào thì trời biết!',
      'Mưa xối xả, ai không mang ô thì chịu!'
    ],
    down: [
      'Dự báo sai. Lần này sai thật.',
      'Bùa hộ mệnh hết hạn rồi à?',
      'Sét đánh nhầm chỗ rồi.'
    ],
    win: [
      'Thắng rồi. Dự báo đúng một lần, ghi lại.',
      'Trời quang, mây tạnh, địch nằm.',
      'Xong trận. Ngày mai trời đẹp, chắc vậy.'
    ],
    gacha: [
      'Công Tôn Thắng tới. Mai có mưa, chắc thế.',
      'Hạng SR. Dự báo thì đúng ba phần mười.',
      'Sếp rút được tôi. Hôm nay trời đẹp ghê.'
    ],
    upgrade: [
      'Lên sao rồi. Dự báo đúng thêm một phần.',
      'Thêm một sao. Sét to hơn, lệch vẫn lệch.',
      'Cảm ơn sếp. Bùa hộ mệnh được gia hạn.'
    ]
  },
  thoi_thien: {
    enter: [
      'Thời Thiên đây. À không, tôi đứng sau lưng sếp.',
      'Không ai thấy tôi đâu. Kể cả đồng đội.',
      'Đồ ai để quên, tôi giữ hộ nhé.'
    ],
    ult: [
      'Trộm Gà!',
      'Gà nhà hàng xóm, nộ nhà đối thủ!',
      'Lấy rồi! Không ai thấy!'
    ],
    down: [
      'Lần đầu bị bắt quả tang.',
      'Gà chưa kịp nướng mà.',
      'Trả lại hết, tha cho tôi!'
    ],
    win: [
      'Thắng rồi. Nhân tiện, cái này của ai?',
      'Thắng. Túi tôi nặng hơn lúc vào trận.',
      'Xong việc. Không để lại dấu vân tay.'
    ],
    gacha: [
      'Thời Thiên tới. Sếp kiểm tra lại túi đi.',
      'Hạng R thôi, nhưng tay thì hạng SSR.',
      'Sếp rút được tôi, hay tôi rút được sếp?'
    ],
    upgrade: [
      'Lên sao rồi. Tay nhanh thêm một nhịp.',
      'Thêm một sao. Tôi không lấy, sếp cho mà.',
      'Cảm ơn sếp. Cái sao này tôi giữ kỹ lắm.'
    ]
  },
  ton_nhi_nuong: {
    enter: [
      'Bánh bao nóng đây! Ai mua không?',
      'Tôn Nhị Nương mở hàng. Đừng hỏi nhân.',
      'Ăn bánh của tôi rồi thì đứng yên nhé.'
    ],
    ult: [
      'Bánh Bao Nhân!',
      'Nhân gì? Đã bảo đừng hỏi!',
      'Bánh nguội rồi, cứng như đá, cầm lấy!'
    ],
    down: [
      'Quán tạm đóng cửa.',
      'Bánh hôm nay ế rồi.',
      'Ai đó trông quán giúp tôi với.'
    ],
    win: [
      'Thắng rồi. Mừng khai trương, giảm giá bánh.',
      'Xong trận. Ai đói thì ghé quán.',
      'Thắng! Hôm nay bán hết sạch.'
    ],
    gacha: [
      'Tôn Nhị Nương tới. Sếp ăn bánh bao không?',
      'Hạng R, bánh bao hạng nhất dốc Thập Tự.',
      'Sếp rút được tôi. Quy tắc duy nhất: đừng hỏi nhân.'
    ],
    upgrade: [
      'Lên sao rồi. Mở thêm chi nhánh.',
      'Thêm một sao. Bánh to thêm một cỡ.',
      'Cảm ơn sếp. Bánh này tôi mời, nhân thì đừng hỏi.'
    ]
  },
  co_dai_tau: {
    enter: [
      'Cố Đại Tẩu đây. Vào quán là phải gọi món.',
      'Đứng sau tôi. Đứng bếp quen rồi, khỏe lắm.',
      'Ai gây chuyện thì vào quán nói chuyện.'
    ],
    ult: [
      'Quán Mẫu Đại!',
      'Gọi món đi, không gọi thì ăn muôi!',
      'Quán mở rồi, vào hết đây!'
    ],
    down: [
      'Hôm nay quán đóng sớm.',
      'Muôi gỗ gãy rồi.',
      'Bàn số ba chưa trả tiền đâu!'
    ],
    win: [
      'Thắng rồi. Tối nay quán mở suốt đêm.',
      'Khách nào chưa trả tiền thì giờ trả đi.',
      'Xong trận. Về rửa bát.'
    ],
    gacha: [
      'Cố Đại Tẩu tới. Sếp ngồi đi, gọi món gì?',
      'Hạng R, nhưng máu dày như cái thớt.',
      'Sếp rút được tôi. Ăn ở quán tôi thì ghi sổ.'
    ],
    upgrade: [
      'Lên sao rồi. Thêm một bàn cho khách.',
      'Thêm một sao. Muôi gỗ thành muôi sắt.',
      'Cảm ơn sếp. Lần sau sếp ăn được giảm giá.'
    ]
  },
  kiem_khach_huong_noi: {
    enter: [
      'Ừ. Đánh đi.',
      'Đông người quá. Tôi đứng góc này.',
      'Chém xong tôi về. Đừng hỏi han.'
    ],
    ult: [
      'Rút Kiếm Rồi Về!',
      'Một nhát. Về.',
      'Xong. Đừng nhìn tôi.'
    ],
    down: [
      'Ồn quá.',
      'Để tôi yên.',
      'Về nhà sớm hơn dự kiến.'
    ],
    win: [
      'Xong. Về.',
      'Thắng. Không cần ăn mừng đâu.',
      'Ai định chụp ảnh chung thì thôi nhé.'
    ],
    gacha: [
      'Ừ. Chào sếp.',
      'Hạng SSR. Đừng nhắn tin cho tôi.',
      'Sếp rút tôi ra rồi. Giờ cho tôi về được chưa?'
    ],
    upgrade: [
      'Ừ. Cảm ơn sếp.',
      'Mạnh hơn. Vẫn không muốn nói.',
      'Thêm một sao. Thêm một chữ mỗi ngày.'
    ]
  },
  lao_dien_nui_sau: {
    enter: [
      'Ha! Lão xuống núi rồi! Cả server nghe đây!',
      'Lịch của lão hôm nay là đánh. Mai chưa biết.',
      'Đứa nào ném dép lão? À, dép của lão.'
    ],
    ult: [
      'Chửi Đổng Thần Công!',
      'Chửi cả server, GM cũng không tha!',
      'Nghe đây, lũ nhãi ranh!'
    ],
    down: [
      'Lịch hôm nay ghi là ngã.',
      'Dép đâu? Ai trả dép cho lão?',
      'Hết hơi rồi, mai chửi tiếp.'
    ],
    win: [
      'Ha ha! Thắng! Lão đã bảo mà!',
      'Thắng rồi. Lão lên núi chửi mừng.',
      'Lịch ghi thắng thì thắng!'
    ],
    gacha: [
      'Ha! Đứa nào gọi lão xuống núi?',
      'Hạng SSR! Lão biết từ lâu rồi!',
      'Sếp đó hả? Lịch lão hôm nay rảnh, may cho sếp.'
    ],
    upgrade: [
      'Lên sao à? Lão mạnh sẵn rồi!',
      'Thêm một sao. Lịch thêm một kiểu điên.',
      'Được! Tối nay lão chửi nhỏ lại một chút.'
    ]
  },
  bang_chu_an_xin: {
    enter: [
      'Bang Chủ đây. Anh em trong bang đi sau.',
      'Xin mỗi người một ít máu, không nhiều đâu.',
      'Đứng sau tôi. Bang càng đông tôi càng lì.'
    ],
    ult: [
      'Hóa Duyên Đại Pháp!',
      'Xin chút máu, không hẹn ngày trả!',
      'Bố thí đi, phúc đức lắm!'
    ],
    down: [
      'Xin thêm một ít máu.',
      'Bát cơm đổ mất rồi.',
      'Anh em trong bang, đi tìm tôi với.'
    ],
    win: [
      'Thắng rồi. Cả bang ăn mừng, ai góp gạo?',
      'Xin được trận này. Mai xin trận khác.',
      'Thắng! Máu xin lúc nãy, để sau tôi trả.'
    ],
    gacha: [
      'Bang Chủ tới. Sếp có dư ít kim cương không?',
      'Hạng SSR, nhưng vẫn xin, thói quen rồi.',
      'Sếp rút được tôi. Cho bang tôi vào cùng nhé.'
    ],
    upgrade: [
      'Lên sao rồi. Cảm ơn sếp đã bố thí.',
      'Thêm một sao. Gậy xin cơm bóng hơn.',
      'Xin được một sao. Mai xin tiếp.'
    ]
  },
  ni_co_nga_mi: {
    enter: [
      'A di đà Phật. Hôm nay bần ni đi làm.',
      'Tâm tịnh. Kiếm sắc. Đánh thôi.',
      'Các thí chủ đứng gần nhau để bần ni hồi máu.'
    ],
    ult: [
      'Từ Bi Kiếm!',
      'Chém xong niệm Phật, đỡ áy náy!',
      'Một nhát kiếm, cả đội hồi máu!'
    ],
    down: [
      'Tâm vẫn tịnh, thân thì không.',
      'A di đà Phật.',
      'Bần ni xin nghỉ một chút.'
    ],
    win: [
      'Thắng rồi. Bần ni xin niệm cho bên kia.',
      'A di đà Phật. Chém nhẹ tay thôi mà.',
      'Xong trận. Về chùa tụng kinh tiếp.'
    ],
    gacha: [
      'A di đà Phật. Thí chủ có duyên với bần ni.',
      'Hạng SSR. Bần ni không màng, nhưng cảm ơn.',
      'Sếp rút được bần ni. Lỗi nào gặp cũng tịnh.'
    ],
    upgrade: [
      'Lên sao rồi. Bần ni tu thêm một bậc.',
      'Thêm một sao. Tâm vẫn tịnh như cũ.',
      'A di đà Phật. Cảm ơn thí chủ.'
    ]
  },
  cong_tu_si_tinh: {
    enter: [
      'Nàng có trong trận này không? Tôi hỏi thôi.',
      'Tôi đứng đây chờ. Chờ quen rồi.',
      'Anh em cứ đánh. Máu để tôi lo.'
    ],
    ult: [
      'Chờ Em Mười Năm!',
      'Mười năm hay mười giây, tùy sếp nạp!',
      'Máu này tôi tặng cả đội!'
    ],
    down: [
      'Nàng vẫn chưa tới.',
      'Thơ tình gửi nhầm người rồi.',
      'Chờ thêm một chút nữa thôi.'
    ],
    win: [
      'Thắng rồi. Giá như nàng ở đây xem.',
      'Thắng! Viết một bài thơ mừng.',
      'Xong trận. Về đầu ngõ chờ tiếp.'
    ],
    gacha: [
      'Sếp rút được tôi. Nàng có ở trong túi không?',
      'Hạng SR. Si tình thì hạng SSR.',
      'Chờ mười năm, cuối cùng có người gọi tên.'
    ],
    upgrade: [
      'Lên sao rồi. Chờ được lâu hơn.',
      'Thêm một sao. Thơ hay thêm một câu.',
      'Cảm ơn sếp. Tiếc là nàng không thấy.'
    ]
  },
  tieu_luu_manh: {
    enter: [
      'Ai nhìn tôi? Có gì nói thẳng ra đi!',
      'Tôi lớn lên ở chợ. Cãi không ai lại.',
      'Đánh thì đánh, cãi thì cãi, tôi rảnh cả hai.'
    ],
    ult: [
      'Cướp Rồi Chạy!',
      'Của tôi rồi, kỷ niệm, không trả!',
      'Bắt được tôi thì nói chuyện!'
    ],
    down: [
      'Tôi chưa cãi xong mà!',
      'Không công bằng, tôi chưa nói!',
      'Ghi lại: tôi thua là do lag.'
    ],
    win: [
      'Thắng rồi. Ai không phục thì cãi tiếp.',
      'Thấy chưa? Tôi nói rồi mà.',
      'Thắng! Đồ cướp được tôi giữ làm kỷ niệm.'
    ],
    gacha: [
      'Rút được tôi là may. Sếp đừng cãi.',
      'Hạng SR? Tôi khiếu nại, phải là SSR.',
      'Sếp rút tôi à? Thôi được, tôi cho sếp rút.'
    ],
    upgrade: [
      'Lên sao rồi. Thấy chưa, tôi nói mà.',
      'Thêm một sao. Cãi to thêm một tông.',
      'Cảm ơn sếp. Mà sếp nên cảm ơn tôi mới đúng.'
    ]
  },
  hoa_thuong_thieu_lam: {
    enter: [
      'A di đà Phật. La Hán Trận, hôm nay một người.',
      'Úp chuông xong rồi. Mời đánh.',
      'Mười bảy sư huynh nghỉ phép. Tôi đi làm.'
    ],
    ult: [
      'La Hán Trận!',
      'Mười tám người, hôm nay đi làm có một!',
      'Keng! Keng! Keng!'
    ],
    down: [
      'Chuông nứt rồi.',
      'A di đà Phật.',
      'Mười bảy sư huynh ở đâu rồi?'
    ],
    win: [
      'Thắng rồi. Một mình cũng đủ một trận.',
      'Keng. Hết đòn rồi à?',
      'Xong trận. Về chùa ăn chay.'
    ],
    gacha: [
      'A di đà Phật. Sếp cần người chịu đòn à?',
      'Hạng SR. Kim Chung thì hạng nhất.',
      'Sếp rút được tôi. Mười bảy sư huynh chờ lượt sau.'
    ],
    upgrade: [
      'Lên sao rồi. Chuông dày thêm một lớp.',
      'Thêm một sao. Tiếng keng to hơn.',
      'A di đà Phật. Cảm ơn sếp.'
    ]
  },
  dao_si_vo_dang: {
    enter: [
      'Chậm thôi. Chậm mà chắc.',
      'Đạo Sĩ Võ Đang đây. Cứ đánh tôi, không sao.',
      'Lấy nhu thắng cương. Lấy chậm thắng nhanh.'
    ],
    ult: [
      'Thái Cực!',
      'Đánh tôi mười, tôi trả lại bốn!',
      'Âm dương xoay vòng, đòn bay về chủ!'
    ],
    down: [
      'Mềm quá, nên ngã.',
      'Thái Cực hết vòng rồi.',
      'Chậm quá. Lần này chậm thật.'
    ],
    win: [
      'Thắng rồi. Không cần vội.',
      'Thắng. Ai giục tôi lúc nãy?',
      'Xong trận. Về tập quyền chậm tiếp.'
    ],
    gacha: [
      'Đạo Sĩ Võ Đang tới. Sếp đừng vội.',
      'Hạng SR. Mềm như bún, trả như đòi nợ.',
      'Sếp rút được tôi. Thở đều, thả lỏng.'
    ],
    upgrade: [
      'Lên sao rồi. Chậm thêm một nhịp cho chắc.',
      'Thêm một sao. Vòng tròn tròn hơn.',
      'Cảm ơn sếp. Từ từ mà mạnh.'
    ]
  },
  nu_hiep_lai_nhai: {
    enter: [
      'Khoan, để tôi nói vài câu trước khi đánh.',
      'Chuyện là thế này. Hôm qua tôi gặp Đường Tăng.',
      'Tôi nói ngắn thôi. Thật đấy, ngắn lắm.'
    ],
    ult: [
      'Nói Không Ngừng!',
      'Cho tôi nói nốt, sắp tới ý chính!',
      'Thứ nhất, thứ hai, thứ ba, chưa hết!'
    ],
    down: [
      'Tôi chưa tới ý chính mà!',
      'Để tôi nói nốt câu này đã.',
      'Tóm lại là, à mà thôi.'
    ],
    win: [
      'Thắng rồi. Giờ tôi kể lại từ đầu nhé.',
      'Thắng! Tóm tắt trận này, năm phút thôi.',
      'Thấy chưa, tôi nói từ đầu là thắng mà.'
    ],
    gacha: [
      'Chào sếp! Tôi có vài điều muốn nói, ba tiếng thôi.',
      'Hạng SR. Để tôi giải thích vì sao như vậy.',
      'Sếp rút được tôi. Hay quá, giờ có người nghe.'
    ],
    upgrade: [
      'Lên sao rồi. Để tôi phát biểu cảm nghĩ.',
      'Thêm một sao. Thêm một chương để kể.',
      'Cảm ơn sếp. Tóm lại là, cảm ơn.'
    ]
  },
  tieu_su_mat_hang: {
    enter: [
      'Hàng đâu? Ai thấy hàng của tôi không?',
      'Tiêu Sư đây. Hàng mất nhưng người đúng giờ.',
      'Ai cầm túi thì đứng yên cho tôi xem.'
    ],
    ult: [
      'Tìm Hàng!',
      'Đứa nào cầm hàng của tôi!',
      'Giống hàng của tôi lắm, chém thử!'
    ],
    down: [
      'Bảo hiểm đâu? Ai làm hồ sơ giúp?',
      'Chưa tìm được hàng đã ngã.',
      'Chuyến này lại không giao được.'
    ],
    win: [
      'Thắng rồi. Hàng vẫn chưa thấy.',
      'Xong trận. Ai lục túi địch giúp tôi.',
      'Thắng! Ghi sổ: giao đúng giờ, thiếu hàng.'
    ],
    gacha: [
      'Tiêu Sư tới. Sếp có thấy một thùng hàng không?',
      'Hạng R. Hàng thì hạng gì cũng mất.',
      'Sếp rút được tôi. Đúng giờ, như mọi chuyến.'
    ],
    upgrade: [
      'Lên sao rồi. Đi tìm hàng xa hơn.',
      'Thêm một sao. Bảo hiểm tăng mức.',
      'Cảm ơn sếp. Cái sao này tôi cất kỹ, không mất đâu.'
    ]
  },
  tieu_nhi_rot_ruou: {
    enter: [
      'Dạ có ngay! Khách quan dùng gì ạ?',
      'Khăn trên vai, chén trong tay, ra trận.',
      'Khách quen rót trước, khách lạ đợi chút.'
    ],
    ult: [
      'Rót Rượu!',
      'Rượu tới đây, uống cho hăng!',
      'Một chén bàn này, một chén bàn kia!'
    ],
    down: [
      'Đổ hết rượu rồi.',
      'Dạ, xin nghỉ ca.',
      'Tiền boa chưa ai đưa mà.'
    ],
    win: [
      'Thắng rồi! Rượu mừng tính vào sổ nhé.',
      'Dạ, trận xong. Ai gọi thêm món?',
      'Thắng! Hôm nay quán có chuyện mới để kể.'
    ],
    gacha: [
      'Dạ có ngay! Sếp gọi tiểu nhị ạ?',
      'Hạng R, phục vụ hạng năm sao.',
      'Sếp rút được tôi. Tiền boa ghi sổ cũng được.'
    ],
    upgrade: [
      'Dạ lên sao rồi! Cảm ơn khách quan.',
      'Thêm một sao. Rót nhanh hơn một nhịp.',
      'Dạ, tiền boa này em xin ạ.'
    ]
  },
  thich_khach_phong_bat: {
    enter: [
      'Chờ chút, để tôi lấy góc đẹp.',
      'Ánh sáng chưa chuẩn. Đánh chậm lại giúp tôi.',
      'Thích Khách đây. Ra tay phải có hình.'
    ],
    ult: [
      'Khoe Rồi Đâm!',
      'Góc này đẹp, đâm!',
      'Tạo dáng xong rồi, tới lượt kiếm!'
    ],
    down: [
      'Ảnh này đừng đăng nhé.',
      'Ngã sai góc rồi.',
      'Hết bài thật rồi.'
    ],
    win: [
      'Thắng rồi. Ai quay lại đoạn tôi ra đòn chưa?',
      'Xong trận. Để tôi tạo dáng chiến thắng.',
      'Thắng! Đòn đầu là của tôi, nhớ ghi công.'
    ],
    gacha: [
      'Khoan rút! Để tôi tạo dáng đã.',
      'Hạng R, ảnh đại diện hạng SSR.',
      'Sếp rút được tôi. Chụp chung một tấm không?'
    ],
    upgrade: [
      'Lên sao rồi. Đổi ảnh đại diện thôi.',
      'Thêm một sao. Thêm một kiểu tạo dáng.',
      'Cảm ơn sếp. Góc này của sếp cũng đẹp.'
    ]
  },
  thach_sanh: {
    enter: [
      'Thạch Sanh đây. Ai đói cứ nói, niêu cơm còn đầy.',
      'Đốn củi quen rồi. Hôm nay đốn chằn tinh.',
      'Ai nhận công của tôi cũng được, miễn đội thắng.'
    ],
    ult: [
      'Tiếng Đàn Thần!',
      'Đàn một bài, địch quên đường về!',
      'Nghe đàn đi, đừng đánh nữa!'
    ],
    down: [
      'Lại bị nhận vơ công à?',
      'Niêu cơm ai giữ giúp với.',
      'Đàn đứt dây rồi.'
    ],
    win: [
      'Thắng rồi. Cả đội ăn cơm, niêu không hết đâu.',
      'Thắng. Công ai cũng được, không sao.',
      'Xong trận. Về đốn củi tiếp.'
    ],
    gacha: [
      'Thạch Sanh tới. Sếp ăn cơm chưa?',
      'Hạng SSR. Niêu cơm thần đi kèm, không tính phí.',
      'Sếp rút được tôi. Ai nhận vơ thì tôi cũng không giận.'
    ],
    upgrade: [
      'Lên sao rồi. Niêu cơm đầy thêm.',
      'Thêm một sao. Đàn thêm một dây.',
      'Cảm ơn sếp. Lần này công đúng tên tôi.'
    ]
  },
  tam: {
    enter: [
      'Tấm đây. Ai thấy mệt cứ đứng cạnh tôi.',
      'Hôm nay tôi nhặt thóc nhanh lắm.',
      'Chim vàng anh ơi, theo tôi ra trận.'
    ],
    ult: [
      'Chim Vàng Anh!',
      'Về đây, đồng đội hết lag rồi!',
      'Đứng dậy đi, thị thơm thì bỏ bị!'
    ],
    down: [
      'Tôi sẽ quay lại, thành quả thị.',
      'Chim vàng anh bay về nhà thôi.',
      'Hiền thì hiền, nhưng tôi nhớ đấy.'
    ],
    win: [
      'Thắng rồi. Tôi nhớ hết ai đánh mình.',
      'Thắng. Thị thơm, ai muốn bỏ bị?',
      'Xong trận. Về nhặt thóc tiếp.'
    ],
    gacha: [
      'Tấm tới. Sếp có bị thì mở ra đi.',
      'Hạng SSR. Hiền lắm, nhưng nhớ dai.',
      'Sếp rút được tôi. Không phải Cám, sếp yên tâm.'
    ],
    upgrade: [
      'Lên sao rồi. Hóa thân thêm một kiểu.',
      'Thêm một sao. Quả thị thơm hơn.',
      'Cảm ơn sếp. Ơn này tôi nhớ lâu lắm.'
    ]
  },
  son_tinh: {
    enter: [
      'Sơn Tinh đây. Thủy Tinh có trong đội bạn không?',
      'Đứng sau núi. Núi lo hết.',
      'Tăng ca năm nào cũng có. Hôm nay cũng vậy.'
    ],
    ult: [
      'Núi Cao Thêm!',
      'Nước dâng bao nhiêu, núi cao bấy nhiêu!',
      'Đắp núi! Đắp nữa!'
    ],
    down: [
      'Núi lở rồi.',
      'Mị Nương ơi, chồng về muộn.',
      'Nước năm nay to hơn năm ngoái.'
    ],
    win: [
      'Thắng rồi. Năm nay lại thắng.',
      'Núi vẫn đứng. Nước rút rồi.',
      'Thắng. Về báo tin cho Mị Nương.'
    ],
    gacha: [
      'Sơn Tinh tới. Lễ vật tôi mang sẵn rồi.',
      'Hạng SSR. Tới sớm nhất, như mọi lần.',
      'Sếp rút được tôi. Nhớ đừng rút Thủy Tinh cùng lúc.'
    ],
    upgrade: [
      'Lên sao rồi. Núi cao thêm một tầng.',
      'Thêm một sao. Tăng ca không thấy mệt.',
      'Cảm ơn sếp. Núi không cần tập gym.'
    ]
  },
  thuy_tinh: {
    enter: [
      'Thủy Tinh tới. Muộn một chút, nhưng tới đều.',
      'Lịch dâng nước tôi báo trước cả năm rồi.',
      'Sơn Tinh có ở đây không? Năm nay tôi to hơn.'
    ],
    ult: [
      'Dâng Nước Đúng Lịch!',
      'Lịch báo trước rồi, ai bảo không xem!',
      'Nước lên! Năm sau còn to hơn!'
    ],
    down: [
      'Hẹn năm sau!',
      'Lại tới muộn một bước.',
      'Nước rút tạm thời thôi.'
    ],
    win: [
      'Thắng rồi! Năm nay tôi tới sớm.',
      'Thắng. Ghi vào lịch, năm sau thắng tiếp.',
      'Đúng lịch, đúng giờ, đúng trận.'
    ],
    gacha: [
      'Thủy Tinh tới. Sếp xem lịch chưa?',
      'Hạng SSR. Tới muộn, nhưng chưa bao giờ vắng.',
      'Sếp rút được tôi. Sơn Tinh thì để năm sau.'
    ],
    upgrade: [
      'Lên sao rồi. Năm sau to hơn nữa.',
      'Thêm một sao. Thêm một trang lịch.',
      'Cảm ơn sếp. Lần này tôi tới đúng giờ.'
    ]
  },
  trang_quynh: {
    enter: [
      'Trạng Quỳnh đây. Đố các anh trận này ai thắng?',
      'Tôi khôn lỏi có bằng cấp đàng hoàng.',
      'Địch đứng gãi đầu hết rồi kìa.'
    ],
    ult: [
      'Đố Mẹo!',
      'Đố biết con gì đầu dê mình ốc!',
      'Trả lời đi, sai thì đứng yên!'
    ],
    down: [
      'Câu này tôi chưa nghĩ ra.',
      'Bị đố lại. Lần đầu tiên đấy.',
      'Né cho chắc, vẫn trúng.'
    ],
    win: [
      'Thắng rồi. Đáp án là tôi.',
      'Thắng! Câu đố tiếp theo dành cho bên thua.',
      'Xong trận. Hệ Thống vẫn chưa trả lời được.'
    ],
    gacha: [
      'Trạng Quỳnh tới. Đố sếp vì sao rút được tôi?',
      'Hạng SR. Khôn thì hạng trạng nguyên.',
      'Sếp rút được tôi. Hệ Thống đứng hình ba giây.'
    ],
    upgrade: [
      'Lên sao rồi. Câu đố khó thêm một bậc.',
      'Thêm một sao. Né thêm một chút cho chắc.',
      'Cảm ơn sếp. Đố sếp: giờ tôi mạnh cỡ nào?'
    ]
  },
  mai_an_tiem: {
    enter: [
      'Mai An Tiêm đây. Cho tôi đứng riêng một hàng.',
      'Quen sống một mình rồi. Đông người hơi ngợp.',
      'Ai ăn dưa không? Ăn xong đừng vứt vỏ.'
    ],
    ult: [
      'Dưa Hấu Trôi!',
      'Ruột đỏ vỏ xanh, ăn đi!',
      'Thả dưa! Có khắc tên tôi trên vỏ đấy!'
    ],
    down: [
      'Lại bị đày ra rìa.',
      'Dưa chưa chín mà.',
      'Đảo hoang xa quá.'
    ],
    win: [
      'Thắng rồi. Khắc tên lên một quả dưa mừng.',
      'Thắng. Một mình vẫn thắng.',
      'Xong trận. Về đảo trồng dưa.'
    ],
    gacha: [
      'Mai An Tiêm tới. Sếp có đảo nào trống không?',
      'Hạng SR. Dưa thì hạng đặc sản.',
      'Sếp rút được tôi. Tặng sếp quả dưa có khắc tên.'
    ],
    upgrade: [
      'Lên sao rồi. Vườn dưa rộng thêm.',
      'Thêm một sao. Dưa ngọt hơn.',
      'Cảm ơn sếp. Quả dưa này khắc tên sếp.'
    ]
  },
  lang_lieu: {
    enter: [
      'Lang Liêu đây. Bánh gói sẵn rồi, ai đói không?',
      'Hàng trước bánh chưng, hàng sau bánh giầy.',
      'Ăn Tết quanh năm, không cần đợi.'
    ],
    ult: [
      'Bánh Chưng Bánh Giầy!',
      'Vuông tròn đủ cả, khỏi cần nạp!',
      'Ăn bánh đi, hồi máu cả đội!'
    ],
    down: [
      'Lạt buộc bánh đứt rồi.',
      'Nồi bánh chưa chín.',
      'Hết lá dong rồi.'
    ],
    win: [
      'Thắng rồi. Gói bánh mừng thôi.',
      'Vuông tròn trọn vẹn. Thắng.',
      'Xong trận. Ai giúp tôi rửa lá dong?'
    ],
    gacha: [
      'Lang Liêu tới. Sếp ăn bánh chưng không?',
      'Hạng SR. Bánh thì giải nhất cuộc thi.',
      'Sếp rút được tôi. Tết tới sớm rồi đấy.'
    ],
    upgrade: [
      'Lên sao rồi. Bánh to thêm một vòng.',
      'Thêm một sao. Kính trên nhường dưới.',
      'Cảm ơn sếp. Bánh này phần sếp.'
    ]
  },
  luc_van_tien: {
    enter: [
      'Lục Vân Tiên đây. Có chuyện bất bình nào không?',
      'Giữa đường thấy chuyện, tôi không đi vòng.',
      'Lỗi game ở đâu? Tôi xử luôn.'
    ],
    ult: [
      'Giữa Đường Thấy Chuyện!',
      'Bất bình chẳng tha, kể cả bug!',
      'Đứng lại! Chuyện này tôi can!'
    ],
    down: [
      'Chuyện bất bình còn nhiều quá.',
      'Can không kịp rồi.',
      'Kiếp này chưa tha hết.'
    ],
    win: [
      'Thắng rồi. Bất bình đã dẹp.',
      'Thắng! Còn chuyện nào nữa không?',
      'Xong trận. Đi tiếp, đường còn dài.'
    ],
    gacha: [
      'Lục Vân Tiên tới. Sếp có chuyện bất bình gì?',
      'Hạng SR. Nghĩa khí thì không chia hạng.',
      'Sếp rút được tôi. Báo lỗi game cũng được, tôi can.'
    ],
    upgrade: [
      'Lên sao rồi. Can được chuyện to hơn.',
      'Thêm một sao. Thêm một phần nghĩa khí.',
      'Cảm ơn sếp. Ơn này tôi ghi nhớ.'
    ]
  },
  coc_kien_troi: {
    enter: [
      'Cóc đây. Cậu ông trời, nhớ chưa?',
      'Đơn kiện nộp rồi. Giờ đánh trong lúc chờ.',
      'Trời không mưa thì cóc đi kiện.'
    ],
    ult: [
      'Nghiến Răng Gọi Mưa!',
      'Kiện xong rồi, trời mưa đi!',
      'Cóc nghiến răng, trời phải nghe!'
    ],
    down: [
      'Đơn kiện bị trả lại rồi.',
      'Cậu ông trời mà vẫn ngã.',
      'Gọi bộ phận chăm sóc khách hàng!'
    ],
    win: [
      'Thắng rồi. Đơn kiện có hiệu lực.',
      'Thắng! Trời mưa mát cả đội.',
      'Xong trận. Về viết thêm một đơn.'
    ],
    gacha: [
      'Cóc tới. Sếp có cần kiện ai không?',
      'Hạng SR. Đơn kiện thì hạng tối khẩn.',
      'Sếp rút được tôi. Tôi kiện luôn tỷ lệ rút giúp sếp.'
    ],
    upgrade: [
      'Lên sao rồi. Đơn kiện có đóng dấu.',
      'Thêm một sao. Nghiến răng to hơn.',
      'Cảm ơn sếp. Ông trời gửi lời chào.'
    ]
  },
  so_dua: {
    enter: [
      'Sọ Dừa đây. Đừng nhìn vỏ, nhìn ruột.',
      'Lăn ra trận thôi. Tròn quá, đi không quen.',
      'Vỏ này là đồ bảo hộ lao động chính hãng.'
    ],
    ult: [
      'Lăn Lông Lốc!',
      'Tròn quá nên lăn, đừng hỏi!',
      'Tránh đường! Không phanh được!'
    ],
    down: [
      'Vỏ nứt, ruột vẫn ổn.',
      'Lăn nhầm hướng rồi.',
      'Đàn dê ai chăn giúp đây?'
    ],
    win: [
      'Thắng rồi. Thổi một bài sáo mừng.',
      'Thắng. Thấy chưa, vỏ cứng thật mà.',
      'Xong trận. Về chăn dê.'
    ],
    gacha: [
      'Sọ Dừa tới. Sếp đừng nhìn vỏ nhé.',
      'Hạng R. Ruột thì hạng vàng.',
      'Sếp rút được tôi. Bên trong đẹp lắm, tin tôi.'
    ],
    upgrade: [
      'Lên sao rồi. Vỏ cứng thêm một lớp.',
      'Thêm một sao. Sáo hay thêm một bài.',
      'Cảm ơn sếp. Ruột tôi ấm lên rồi.'
    ]
  },
  // Tam Quốc
  truong_lieu: {
    enter: [
      'Trương Liêu tới. Bên kia có ai đang khóc không?',
      'Tám trăm người là đủ. Phần còn lại để tôi.',
      'Tôi đi đường thẳng, hàng sau địch nhớ đứng yên.'
    ],
    ult: [
      'Uy Chấn Tiêu Dao Tân!',
      'Nghe tên tôi là nín khóc!',
      'Lướt một đường, chém cả đường!'
    ],
    down: [
      'Tiêu Dao Tân hôm nay không tiêu dao.',
      'Ghi giúp: bị hạ khi đang lướt.',
      'Đứa trẻ nào vừa cười đấy?'
    ],
    win: [
      'Thắng. Giang Đông lại có chuyện kể cho con nít.',
      'Tám trăm phá mười vạn, hôm nay phá năm.',
      'Xong. Báo Tào công tôi về đúng giờ.'
    ],
    gacha: [
      'Trương Liêu đây. Sếp nín khóc chưa?',
      'Hàng UR, giao thẳng từ Tiêu Dao Tân.',
      'Sếp rút được tôi rồi. Bên kia bắt đầu khóc.'
    ],
    upgrade: [
      'Lên sao rồi. Lướt xa thêm một đoạn.',
      'Thêm một sao, thêm một đứa trẻ nín khóc.',
      'Cảm ơn sếp. Đao sắc thêm một nấc.'
    ]
  },
  luc_ton: {
    enter: [
      'Lục Tốn, thư sinh. Đừng ai để ý tôi nhé.',
      'Các ông cứ đứng sát nhau, cho ấm.',
      'Tôi mới đọc xong sách. Giờ đọc trận.'
    ],
    ult: [
      'Hỏa Thiêu Liên Doanh!',
      'Đứng gần nhau là lỗi của các ông!',
      'Lửa lan theo chuỗi, đừng chạy theo hàng!'
    ],
    down: [
      'Coi thường thư sinh, đúng được một lần.',
      'Bút cháy rồi, ghi chú chưa xong.',
      'Tôi xin về đọc lại binh pháp.'
    ],
    win: [
      'Thắng. Trại dài bảy trăm dặm, đốt vừa kịp giờ.',
      'Không ai để ý tôi, nên tôi thắng.',
      'Xong. Ghi vào sổ: lửa hiệu quả.'
    ],
    gacha: [
      'Lục Tốn tới. Sếp đừng coi thường thư sinh.',
      'Hàng UR. Không phải học việc đâu.',
      'Tôi trẻ, nhưng lửa của tôi lâu năm.'
    ],
    upgrade: [
      'Lên sao rồi. Lửa lan xa thêm một bước.',
      'Thêm một sao. Giờ người ta bắt đầu để ý tôi.',
      'Cảm ơn sếp. Tôi học thêm được một trang.'
    ]
  },
  ma_toc: {
    enter: [
      'Mã Tốc vào trận. Sách nói phải chiếm chỗ cao.',
      'Tôi thuộc binh thư, chỉ chưa thử bao giờ.',
      'Hàng sau là núi của tôi. Đừng ai giành.'
    ],
    ult: [
      'Đọc Binh Thư!',
      'Trang mười hai, đoạn ba: bắn!',
      'Sách viết vậy, tôi bắn vậy!'
    ],
    down: [
      'Sách không ghi đoạn này.',
      'Lên nhầm núi rồi.',
      'Thừa tướng, đừng khóc vội.'
    ],
    win: [
      'Thắng rồi. Thấy chưa, sách đúng mà.',
      'Đóng quân đúng chỗ. Lần này thôi.',
      'Ghi vào binh thư: tôi có thắng.'
    ],
    gacha: [
      'Mã Tốc tới. Sếp cho tôi đứng chỗ cao nhé.',
      'Hạng R. Lý thuyết thì hạng SSR.',
      'Tôi thuộc binh thư. Sếp hỏi trang nào cũng được.'
    ],
    upgrade: [
      'Lên sao rồi. Đọc thêm được một chương.',
      'Thêm một sao. Núi cũng cao thêm một chút.',
      'Cảm ơn sếp. Lần này tôi xem bản đồ kỹ.'
    ]
  },
  // Thần Ma
  dat_ky: {
    enter: [
      'Đát Kỷ tới. Nhìn thẳng vào mắt tôi đi.',
      'Chín đuôi đã chải, trận này được rồi.',
      'Bên kia ai công cao nhất? Lại đây chơi.'
    ],
    ult: [
      'Cửu Vĩ Mê Hồn!',
      'Chín đuôi, chín lần quên đường về!',
      'Nhìn tôi này, đừng nhìn đội mình!'
    ],
    down: [
      'Rụng một đuôi rồi.',
      'Khương Tử Nha lại báo cáo tôi à?',
      'Mê hồn hết hạn sớm quá.'
    ],
    win: [
      'Thắng. Địch còn đang ngẩn người.',
      'Không cần đánh, chỉ cần mỉm cười.',
      'Xong rồi. Ai xin chữ ký thì xếp hàng.'
    ],
    gacha: [
      'Đát Kỷ đây. Sếp đã bị mê hoặc chưa?',
      'Chín đuôi, một hàng UR.',
      'Rút được tôi rồi. Sếp đừng nhìn lâu quá.'
    ],
    upgrade: [
      'Lên sao rồi. Đuôi bóng thêm một chút.',
      'Thêm một sao. Ánh mắt sắc thêm một nấc.',
      'Cảm ơn sếp. Hồ ly cũng biết cảm ơn đấy.'
    ]
  },
  luc_nhi_mi_hau: {
    enter: [
      'Tôi là Tôn Ngộ Không. Bản kia mới là giả.',
      'Sáu tai nghe hết, cả tiếng sếp thở dài.',
      'Hàng nhái chính hãng, bảo hành trọn trận.'
    ],
    ult: [
      'Hàng Nhái Chính Hãng!',
      'Chiêu của ông, tôi dùng mạnh hơn!',
      'Chép bài cũng là một kỹ năng!'
    ],
    down: [
      'Bản gốc chắc đang cười tôi.',
      'Hết hàng nhái rồi.',
      'Sáu tai vẫn không nghe kịp.'
    ],
    win: [
      'Thắng. Hỏi ai mới là thật nào?',
      'Chiêu của địch, chiến thắng của tôi.',
      'Xong. Gửi bản sao chiến thắng cho sếp.'
    ],
    gacha: [
      'Tề Thiên Đại Thánh đây. Bản UR nhé.',
      'Không phải Ngộ Không. Là hàng xịn hơn.',
      'Sếp rút được tôi. Đừng so với bản kia.'
    ],
    upgrade: [
      'Lên sao rồi. Bản sao giống thêm một phần.',
      'Thêm một sao. Giờ tôi nhái được cả sao.',
      'Cảm ơn sếp. Bản gốc chưa được lên đâu.'
    ]
  },
  thiet_phien_cong_chua: {
    enter: [
      'Thiết Phiến tới. Ngưu Ma Vương về nhà chưa?',
      'Quạt đã mở. Ai đứng trước thì giữ mũ.',
      'Hỏa Diễm Sơn nóng quá, đánh nhanh rồi về.'
    ],
    ult: [
      'Quạt Ba Tiêu!',
      'Một quạt, bay về ải trước!',
      'Gió tới rồi, đứng vững nhé!'
    ],
    down: [
      'Quạt rách rồi.',
      'Con khỉ nào lại mượn quạt?',
      'Lão Ngưu đâu? Vợ bị hạ đây!'
    ],
    win: [
      'Thắng. Ai muốn mượn quạt thì đặt cọc.',
      'Thổi một cái, hết trận.',
      'Xong rồi. Về dập lửa Hỏa Diễm Sơn.'
    ],
    gacha: [
      'Thiết Phiến Công Chúa tới. Sếp có mượn quạt không?',
      'Hạng SR, quạt hạng nặng.',
      'Sếp rút được tôi. Nhắn lão Ngưu về ăn cơm.'
    ],
    upgrade: [
      'Lên sao rồi. Quạt mạnh thêm một cấp gió.',
      'Thêm một sao. Quạt này không cho mượn nữa.',
      'Cảm ơn sếp. Hỏa Diễm Sơn mát thêm một chút.'
    ]
  },
  tieu_yeu_tuan_nui: {
    enter: [
      'Ca tuần sáng, tôi có mặt.',
      'Gõ thanh la báo động. Mọi người dậy chưa?',
      'Đi tuần mãi rồi, nay được đi đánh.'
    ],
    ult: [
      'Gõ Thanh La!',
      'Báo động! Báo động thật đấy!',
      'Keng! Cả núi dậy!'
    ],
    down: [
      'Hết ca rồi, cho tôi về.',
      'Thanh la méo rồi.',
      'Ai đi tuần thay tôi đi.'
    ],
    win: [
      'Thắng. Ghi sổ tuần: yên ổn.',
      'Báo cáo: núi vẫn còn đủ.',
      'Tuần xong một vòng, thắng thêm một trận.'
    ],
    gacha: [
      'Tiểu yêu báo danh. Ca nào sếp cũng xếp được.',
      'Hạng R. Đi tuần không cần hạng cao.',
      'Sếp rút được tôi. Thanh la đi kèm.'
    ],
    upgrade: [
      'Lên sao rồi. Được tuần thêm một ngọn núi.',
      'Thêm một sao. Thanh la kêu to thêm.',
      'Cảm ơn sếp. Ca đêm có phụ cấp không?'
    ]
  },
  // Lương Sơn
  lu_tuan_nghia: {
    enter: [
      'Lư Tuấn Nghĩa tới. Ghế phó trại chủ còn ấm không?',
      'Anh em Lương Sơn đứng sau, tôi quét trước.',
      'Tôi lên núi vì bị lừa, giờ ở lại vì lương.'
    ],
    ult: [
      'Ngọc Kỳ Lân!',
      'Quét một hàng, đỡ một hàng!',
      'Thương tới đâu, khiên tới đó!'
    ],
    down: [
      'Lại bị Ngô Dụng tính kế rồi.',
      'Ghế phó ai ngồi thay đây?',
      'Kỳ Lân cũng có lúc nằm.'
    ],
    win: [
      'Thắng. Lương Sơn thêm một trang sử.',
      'Đứng đầu thì không, đứng trước thì có.',
      'Xong. Tống ca đừng nhường ghế cho tôi nữa.'
    ],
    gacha: [
      'Lư Tuấn Nghĩa tới. Không cần lừa tôi lên núi.',
      'Ngọc Kỳ Lân, hàng UR, phó trại chủ.',
      'Sếp rút được tôi. Ngô Dụng hết việc rồi.'
    ],
    upgrade: [
      'Lên sao rồi. Anh em Lương Sơn mạnh theo.',
      'Thêm một sao. Ghế phó vững thêm một chân.',
      'Cảm ơn sếp. Côn bổng nặng thêm một cân.'
    ]
  },
  doi_tong: {
    enter: [
      'Đới Tông tới. Đơn hàng nào giao trước?',
      'Bùa buộc chân rồi. Cả đội chạy theo tôi.',
      'Tám trăm dặm một ngày, trận này gần thôi.'
    ],
    ult: [
      'Thần Hành Pháp!',
      'Cả đội, chạy nhanh lên!',
      'Giao tốc độ tận tay, miễn phí vận chuyển!'
    ],
    down: [
      'Đơn hàng giao trễ rồi.',
      'Bùa tuột khỏi chân.',
      'Lý Quỳ đâu, đi cùng tôi về.'
    ],
    win: [
      'Thắng. Giao đúng hẹn, không hoàn đơn.',
      'Xong. Còn bảy trăm dặm, tôi chạy nốt.',
      'Đánh giá năm sao giúp tôi nhé sếp.'
    ],
    gacha: [
      'Đới Tông giao tới. Sếp ký nhận nhé.',
      'Hàng UR, giao hỏa tốc.',
      'Sếp rút được tôi. Nhanh hơn dự kiến chưa?'
    ],
    upgrade: [
      'Lên sao rồi. Chạy thêm một trăm dặm.',
      'Thêm một sao. Phí giao hàng vẫn miễn.',
      'Cảm ơn sếp. Bùa chân mới, chạy êm hơn.'
    ]
  },
  ho_tam_nuong: {
    enter: [
      'Hỗ Tam Nương tới. Dây đã cuộn, đao đã mài.',
      'Hàng sau bên kia, lên đây nói chuyện.',
      'Hỗ Gia Trang cử tôi đi. Đánh cho ra trò.'
    ],
    ult: [
      'Nhất Trượng Thanh!',
      'Dây một trượng, lên đây!',
      'Trói lại, nói chuyện sau!'
    ],
    down: [
      'Dây đứt rồi.',
      'Đao còn, sức hết.',
      'Ghi giúp: chưa trói kịp.'
    ],
    win: [
      'Thắng. Ai còn trốn hàng sau không?',
      'Hai đao, một dây, đủ việc.',
      'Xong. Cuộn dây về nhà.'
    ],
    gacha: [
      'Hỗ Tam Nương tới. Dây dài một trượng.',
      'Hạng SSR. Ai lạc hàng sau tôi kéo về.',
      'Sếp rút được tôi. Song đao mài sẵn.'
    ],
    upgrade: [
      'Lên sao rồi. Dây dài thêm một gang.',
      'Thêm một sao. Song đao bén thêm.',
      'Cảm ơn sếp. Hỗ Gia Trang tự hào.'
    ]
  },
  an_dao_toan: {
    enter: [
      'An Đạo Toàn tới. Lương Sơn cuối cùng có y tế.',
      'Ai đau ở đâu, xếp hàng khám.',
      'Kim châm sẵn rồi. Đau một chút thôi.'
    ],
    ult: [
      'Thần Y!',
      'Khám miễn phí, thuốc tính sau!',
      'Hết cháy, hết độc, về hàng!'
    ],
    down: [
      'Thầy thuốc cũng cần thầy thuốc.',
      'Ai châm cho tôi một kim với.',
      'Đơn thuốc chưa kê xong.'
    ],
    win: [
      'Thắng. Mọi người tái khám sau ba ngày.',
      'Không ai mất máu oan. Tốt.',
      'Xong. Ai chưa khỏe thì ghé lều tôi.'
    ],
    gacha: [
      'An Đạo Toàn tới. Lương Sơn có thầy thuốc rồi.',
      'Hạng SR. Thuốc thì hạng nhất.',
      'Sếp rút được tôi. Nhớ đóng bảo hiểm.'
    ],
    upgrade: [
      'Lên sao rồi. Kim châm chuẩn thêm một li.',
      'Thêm một sao. Bốc thuốc nhanh hơn.',
      'Cảm ơn sếp. Phòng khám mở thêm giờ.'
    ]
  },
  truong_thanh: {
    enter: [
      'Trương Thanh tới. Túi đá đầy rồi.',
      'Ném đá không trượt. Hỏi thử ai mà xem.',
      'Mọi người cùng nhắm một đứa nhé.'
    ],
    ult: [
      'Ném Đá Không Trượt!',
      'Đá bay! Không né được!',
      'Một viên, trúng một!'
    ],
    down: [
      'Hết đá rồi.',
      'Viên cuối trượt mất.',
      'Ai nhặt giúp túi đá với.'
    ],
    win: [
      'Thắng. Đá còn, về nhặt lại.',
      'Không trượt viên nào, trừ lúc ngã.',
      'Xong. Ném đá cũng là nghề.'
    ],
    gacha: [
      'Trương Thanh tới. Túi đá đi kèm.',
      'Hạng R. Đá thì không trượt.',
      'Sếp rút được tôi. Chỉ cần cho nhắm.'
    ],
    upgrade: [
      'Lên sao rồi. Đá nặng thêm một lạng.',
      'Thêm một sao. Ném xa thêm một bước.',
      'Cảm ơn sếp. Túi đá mới, rộng hơn.'
    ]
  },
  // Giang Hồ
  kiem_thanh_ve_huu: {
    enter: [
      'Cho tôi tách trà đã. Tám giây thôi.',
      'Về hưu rồi mà vẫn bị gọi đi làm.',
      'Lương hưu thấp quá, đành ra trận.'
    ],
    ult: [
      'Kiếm Ý Lương Hưu!',
      'Một kiếm, khỏi đóng bảo hiểm!',
      'Kiếm cũ, ý mới!'
    ],
    down: [
      'Trà nguội rồi.',
      'Lưng già không chịu nổi.',
      'Cho tôi về hưu lần nữa.'
    ],
    win: [
      'Thắng. Về pha ấm trà khác.',
      'Già thì già, kiếm chưa già.',
      'Xong. Nhớ ghi công vào sổ lương hưu.'
    ],
    gacha: [
      'Lão phu về hưu rồi. Sếp gọi lại làm gì?',
      'Hàng UR, sáu mươi năm tuổi nghề.',
      'Sếp rút được tôi. Có bao trà không?'
    ],
    upgrade: [
      'Lên sao rồi. Lương hưu tăng một bậc.',
      'Thêm một sao. Uống trà nhanh hơn một giây.',
      'Cảm ơn sếp. Lưng đỡ đau rồi.'
    ]
  },
  giao_chu_livestream: {
    enter: [
      'Chào cả nhà! Giáo chủ lên sóng rồi đây!',
      'Mọi người thả tim đi, trận này nổ to.',
      'Đừng quên bấm theo dõi trước khi bị hạ.'
    ],
    ult: [
      'Lên Sóng!',
      'Toàn địch thành người xem!',
      'Thả tim đi, sắp nổ rồi!'
    ],
    down: [
      'Mất sóng, mọi người đợi nhé.',
      'Lượt xem tụt rồi.',
      'Phiên live kết thúc sớm.'
    ],
    win: [
      'Thắng! Cảm ơn cả nhà đã ủng hộ!',
      'Lượt xem kỷ lục, ma công kỷ lục.',
      'Hẹn phiên sau, nhớ bật thông báo!'
    ],
    gacha: [
      'Giáo chủ lên sóng! Sếp vừa rút trúng UR!',
      'Chào cả nhà! Sếp là người xem thứ nhất!',
      'Rút được tôi rồi. Ma giáo có nhận quà không?'
    ],
    upgrade: [
      'Lên sao rồi. Cảm ơn sếp đã tặng quà.',
      'Thêm một sao. Lượt xem tăng vọt.',
      'Cảm ơn sếp. Giáo chủ đọc tên sếp nhé.'
    ]
  },
  lang_bam_giang_ho: {
    enter: [
      'Thuốc gia truyền đây! Bệnh gì cũng chữa!',
      'Ai cần thuốc thì giơ tay. Không cần cũng uống.',
      'Ba đời bán thuốc, chưa đời nào bị bắt.'
    ],
    ult: [
      'Thuốc Gia Truyền!',
      'Ba lọ, ba toa, ba bệnh mới!',
      'Uống ngoài da, bôi đường miệng!'
    ],
    down: [
      'Thuốc này không chữa được tôi.',
      'Uống nhầm lọ kẹo rồi.',
      'Gọi lang băm khác tới đi.'
    ],
    win: [
      'Thắng. Ai cũng khỏe, trừ địch.',
      'Thấy chưa, thuốc tôi hiệu nghiệm.',
      'Xong. Còn mấy viên kẹo, ai ăn không?'
    ],
    gacha: [
      'Lang băm tới! Thuốc nào cũng khỏi!',
      'Hạng SSR. Bằng cấp đang chờ in.',
      'Sếp rút được tôi. Uống một viên mừng nhé.'
    ],
    upgrade: [
      'Lên sao rồi. Thuốc mạnh thêm, kẹo ngọt thêm.',
      'Thêm một sao. Toa thuốc dài thêm một dòng.',
      'Cảm ơn sếp. Gia truyền thêm một đời.'
    ]
  },
  mon_do_gac_cong: {
    enter: [
      'Mười năm gác cổng, nay được ra trận.',
      'Ai qua cổng thì phải hỏi tôi trước.',
      'Đứng trước là nghề của tôi.'
    ],
    ult: [
      'Chổi Đẩy Khách!',
      'Mời ra! Không mời vào!',
      'Cổng đóng rồi!'
    ],
    down: [
      'Cổng mở mất rồi.',
      'Ai gác thay tôi với.',
      'Mười năm vẫn chưa được dạy võ.'
    ],
    win: [
      'Thắng. Cổng vẫn còn nguyên.',
      'Xong. Về quét sân trước cổng.',
      'Không ai lọt qua. Báo sư phụ giúp.'
    ],
    gacha: [
      'Môn đồ gác cổng báo danh. Sếp cần gác đâu?',
      'Hạng R. Cổng nào cũng gác được.',
      'Sếp rút được tôi. Mười năm kinh nghiệm.'
    ],
    upgrade: [
      'Lên sao rồi. Được gác cổng to hơn.',
      'Thêm một sao. Sư phụ sắp dạy võ rồi.',
      'Cảm ơn sếp. Năm nay tôi được lên chức.'
    ]
  },
  // Đất Việt
  lac_long_quan: {
    enter: [
      'Lạc Long Quân tới. Năm mươi con đang đợi ở biển.',
      'Nhà đông con quá, ra trận cho yên tĩnh.',
      'Đánh xong tôi còn đi họp phụ huynh.'
    ],
    ult: [
      'Diệt Ngư Tinh!',
      'Sóng lên, dọn biển!',
      'Rồng nước, quét hàng trước!'
    ],
    down: [
      'Rồng cũng cần nghỉ.',
      'Điểm danh năm mươi con, thiếu bố.',
      'Biển rút rồi.'
    ],
    win: [
      'Thắng. Báo về nhóm gia đình một trăm người.',
      'Xong trận. Còn năm mươi bữa cơm phải lo.',
      'Biển yên rồi. Bà con ra khơi được.'
    ],
    gacha: [
      'Rồng từ biển lên. Sếp rút trúng rồi.',
      'Hàng UR, giống rồng, nhà đông con.',
      'Sếp rút được tôi. Năm mươi con xin chào.'
    ],
    upgrade: [
      'Lên sao rồi. Đủ tiền học cho thêm một đứa.',
      'Thêm một sao. Sóng cao thêm một sải.',
      'Cảm ơn sếp. Cả nhà trăm người cảm ơn.'
    ]
  },
  au_co: {
    enter: [
      'Âu Cơ tới. Năm mươi con đã lên núi trước.',
      'Cả đội đứng gần nhau, tôi che cho.',
      'Con đông thì đi đâu cũng có hàng.'
    ],
    ult: [
      'Bọc Trăm Trứng!',
      'Một bọc che cả đội!',
      'Trăm trứng, trăm tấm khiên!'
    ],
    down: [
      'Núi cao quá, nghỉ chút.',
      'Các con tự lo cơm nhé.',
      'Bọc rách rồi.'
    ],
    win: [
      'Thắng. Gọi điện báo các con trên núi.',
      'Xong rồi. Cả đội về ăn cơm.',
      'Không ai bị thương. Mẹ yên tâm rồi.'
    ],
    gacha: [
      'Âu Cơ tới. Từ nay tôi lo cho cả đội.',
      'Hàng UR, mẹ của trăm con.',
      'Sếp rút được tôi. Khiên đủ cho cả nhà.'
    ],
    upgrade: [
      'Lên sao rồi. Bọc trứng to thêm.',
      'Thêm một sao. Thêm một đứa con được che.',
      'Cảm ơn sếp. Trên núi cũng nghe tin rồi.'
    ]
  },
  anh_khoai: {
    enter: [
      'Anh Khoai tới. Tre đủ trăm đốt rồi.',
      'Làm công ba năm, giờ đi đánh thêm.',
      'Phú ông hứa gả con gái, tôi còn đợi.'
    ],
    ult: [
      'Vác Tre Trăm Đốt!',
      'Khắc nhập! Dính chặt vào đây!',
      'Nhập! Đứng yên đó!'
    ],
    down: [
      'Khắc xuất, khắc xuất.',
      'Tre gãy một đốt.',
      'Lời hứa của phú ông chưa giữ.'
    ],
    win: [
      'Thắng. Đốt tre nào cũng còn.',
      'Xong trận. Về đòi phú ông giữ lời.',
      'Làm thật thì thắng thật.'
    ],
    gacha: [
      'Anh Khoai tới. Tre trăm đốt đi kèm.',
      'Hạng R. Sức thì làm ba năm không nghỉ.',
      'Sếp rút được tôi. Hứa gì thì giữ nhé.'
    ],
    upgrade: [
      'Lên sao rồi. Tre dài thêm một đốt.',
      'Thêm một sao. Sếp giữ lời hơn phú ông.',
      'Cảm ơn sếp. Lần này có lương thật.'
    ]
  },
  ly_thong: {
    enter: [
      'Lý Thông tới. Công ai lập, tên tôi ghi.',
      'Các anh đánh, tôi đứng sau chụp ảnh.',
      'Chằn Tinh à? Để Thạch Sanh chém, tôi nhận.'
    ],
    ult: [
      'Đâm Lén!',
      'Phía sau đây, bất ngờ chưa!',
      'Ai hạ địch đấy? Tôi nhé!'
    ],
    down: [
      'Lần này công của người khác thật.',
      'Thạch Sanh đâu, cứu anh!',
      'Không còn ai để nhận vơ.'
    ],
    win: [
      'Thắng. Ghi tên tôi lên đầu bảng.',
      'Ai lập công cũng được, tôi nhận hết.',
      'Xong. Bài đăng chiến thắng tôi viết rồi.'
    ],
    gacha: [
      'Lý Thông tới. Sếp rút được là nhờ tôi.',
      'Hạng R. Công thì nhận hạng SSR.',
      'Sếp đừng tin Thạch Sanh, tin tôi.'
    ],
    upgrade: [
      'Lên sao rồi. Đây là công của tôi.',
      'Thêm một sao. Ai nuôi tôi thì tôi ghi tên.',
      'Cảm ơn sếp. Lần này là công thật.'
    ]
  },
  thang_bom: {
    enter: [
      'Thằng Bờm tới. Có ai đổi quạt không?',
      'Phú ông hỏi gì tôi cũng lắc.',
      'Quạt mo này, đổi gì tôi cũng không đổi.'
    ],
    ult: [
      'Quạt Mo!',
      'Đổi quạt lấy xôi!',
      'Cái gì hay thì tôi lấy!'
    ],
    down: [
      'Xôi rơi rồi.',
      'Quạt mo ai cầm giúp.',
      'Lắc mãi mỏi đầu.'
    ],
    win: [
      'Thắng. Đổi chiến thắng lấy nắm xôi.',
      'Xong. Ai còn đồ đổi không?',
      'Thấy chưa, quạt mo cũng thắng.'
    ],
    gacha: [
      'Thằng Bờm tới. Sếp đổi gì lấy quạt?',
      'Hạng R. Quạt mo vô giá.',
      'Sếp rút được tôi. Có xôi không?'
    ],
    upgrade: [
      'Lên sao rồi. Vẫn không đổi quạt.',
      'Thêm một sao, thêm một nắm xôi.',
      'Cảm ơn sếp. Lần này tôi gật đầu.'
    ]
  },
  // Mùa 2: Hằng Nga trực đêm cung trăng (không có trò bị trêu ghẹo), Thân Công Báo bán hàng theo hệ thống,
  // Thái Bạch Kim Tinh phòng nhân sự, Ông Táo nộp báo cáo cuối năm (chỉ tục lệ dân gian), Đại Hiệp Đòi Nợ thu nợ trước Tết.
  hang_nga: {
    enter: [
      'Hằng Nga vào ca. Ai bị thương thì xếp hàng.',
      'Trăng lên rồi. Ca trực bắt đầu.',
      'Thỏ Ngọc, mang thuốc theo. Hôm nay đông việc.'
    ],
    ult: [
      'Trăng Rằm!',
      'Trăng lên rồi, ai đau thì đứng gần!',
      'Cả đội đứng dưới trăng, hồi máu nào!'
    ],
    down: [
      'Hết ca rồi. Ai thay tôi với.',
      'Thỏ Ngọc, giã nốt mẻ thuốc giúp chị.',
      'Trăng khuyết một chút thôi.'
    ],
    win: [
      'Xong ca. Không ai phải nằm lại.',
      'Thắng rồi. Tôi về cung trăng ngủ bù.',
      'Báo cáo ca trực: cả đội an toàn.'
    ],
    gacha: [
      'Hằng Nga tới. Sếp cần người trực đêm à?',
      'Từ cung trăng xuống đây. Có ca nào còn trống không?',
      'Tôi và Thỏ Ngọc báo danh. Thuốc đã giã sẵn.'
    ],
    upgrade: [
      'Lên sao rồi. Trăng sáng thêm một chút.',
      'Cảm ơn sếp. Ca trực đỡ mệt hơn rồi.',
      'Thêm sao là thêm thuốc. Thỏ Ngọc mừng lắm.'
    ]
  },
  than_cong_bao: {
    enter: [
      'Đạo hữu xin dừng bước. Nghe tôi một phút.',
      'Ai tham gia hệ thống thì đứng gần tôi.',
      'Tuyến dưới đâu, ra trận cùng tuyến trên nào.'
    ],
    ult: [
      'Đạo Hữu Xin Dừng Bước!',
      'Dừng lại đã, cơ hội đổi đời đây!',
      'Đứng yên nghe tôi trình bày!'
    ],
    down: [
      'Tuyến dưới đâu? Kéo tôi dậy với.',
      'Hoa hồng tháng này mất rồi.',
      'Đạo hữu, đi chậm thôi.'
    ],
    win: [
      'Thắng rồi. Ai muốn biết bí quyết thì đăng ký.',
      'Lên hạng rồi. Hoa hồng chia cho cả đội.',
      'Đạo hữu thấy chưa? Theo tôi là thắng.'
    ],
    gacha: [
      'Thân Công Báo tới. Sếp có muốn làm tuyến trên?',
      'Sếp rút được tôi là có duyên. Nghe tôi một phút.',
      'Đạo hữu xin dừng bước. Ồ, sếp dừng thật à.'
    ],
    upgrade: [
      'Lên sao là lên hạng. Sắp kim cương rồi.',
      'Cảm ơn sếp. Tôi giới thiệu sếp cho tuyến dưới.',
      'Thêm một sao, thêm một phần hoa hồng.'
    ]
  },
  thai_bach_kim_tinh: {
    enter: [
      'Phòng nhân sự có mặt. Mọi người điểm danh.',
      'Lão mang thư mời theo. Ai giỏi thì ký luôn.',
      'Thử việc bắt đầu. Lão đứng sau quan sát.'
    ],
    ult: [
      'Thư Mời Nhận Việc!',
      'Ai ký trước, thăng chức trước!',
      'Ký nhanh đi, chỉ tiêu có hạn!'
    ],
    down: [
      'Hồ sơ của lão để lại trên bàn nhé.',
      'Lão xin nghỉ phép năm.',
      'Thư mời chưa ai ký mà.'
    ],
    win: [
      'Cả đội qua thử việc. Chúc mừng.',
      'Thắng rồi. Lão viết thư khen cho cả đội.',
      'Kết quả tốt. Ghi vào hồ sơ cuối năm.'
    ],
    gacha: [
      'Thái Bạch Kim Tinh, phòng nhân sự Thiên Đình.',
      'Sếp tuyển lão à? Lão quen viết thư mời hơn.',
      'Lão tới rồi. Ai cần thư mời nhận việc nào?'
    ],
    upgrade: [
      'Lên sao rồi. Lão được tăng một bậc lương.',
      'Cảm ơn sếp. Hết thử việc rồi nhỉ?',
      'Thêm sao, thêm quyền ký thư mời.'
    ]
  },
  ong_tao: {
    enter: [
      'Táo Quân có mặt. Sổ báo cáo mang theo rồi.',
      'Ba chân kiềng vững, đứng trước là việc của ta.',
      'Năm nay ai làm gì, ta ghi cả vào sổ.'
    ],
    ult: [
      'Cá Chép Chầu Trời!',
      'Cá chép, quật cho ta!',
      'Lên trời báo cáo thôi!'
    ],
    down: [
      'Báo cáo năm nay nộp muộn rồi.',
      'Cá chép, mang sổ về nhà giúp ta.',
      'Kiềng mất một chân rồi.'
    ],
    win: [
      'Thắng rồi. Ghi vào báo cáo cuối năm.',
      'Năm nay nhà mình làm ăn tốt. Ta sẽ báo lên.',
      'Xong trận. Cá chép, chuẩn bị bay.'
    ],
    gacha: [
      'Táo Quân tới. Sổ cuối năm của sếp đâu?',
      'Hai mươi ba tháng Chạp rồi à? Ta tới đúng hẹn.',
      'Sếp rút được ta. Báo cáo năm nay có tin vui.'
    ],
    upgrade: [
      'Lên sao rồi. Ta ghi vào sổ ngay.',
      'Cảm ơn sếp. Cá chép cũng lên một vảy.',
      'Thêm sao là thêm một trang báo cáo đẹp.'
    ]
  },
  dai_hiep_doi_no: {
    enter: [
      'Đại Hiệp Đòi Nợ tới. Ai nợ thì đứng yên.',
      'Sắp Tết rồi. Nợ năm nào trả năm đó.',
      'Bàn tính sẵn rồi. Tính lãi từ hôm nay.'
    ],
    ult: [
      'Gõ Cửa!',
      'Có ai ở nhà không? Tôi gõ tiếp đây!',
      'Lãi mẹ đẻ lãi con!'
    ],
    down: [
      'Sổ nợ, ai giữ giúp tôi với.',
      'Nợ chưa đòi xong mà.',
      'Ghi vào sổ: hôm nay tôi lỗ.'
    ],
    win: [
      'Thu đủ rồi. Ai cần biên nhận thì xin.',
      'Thắng rồi. Lãi trận này chia cho cả đội.',
      'Xong. Sổ nợ năm nay sạch trang.'
    ],
    gacha: [
      'Đại Hiệp Đòi Nợ tới. Sếp có nợ ai không?',
      'Hạng R, nhưng sổ nợ dày nhất server.',
      'Sếp rút được tôi. Lượt quay này trả tiền chưa?'
    ],
    upgrade: [
      'Lên sao rồi. Bàn tính thêm một hàng hạt.',
      'Cảm ơn sếp. Khoản này tôi ghi có.',
      'Thêm một sao, lãi suất cũng lên.'
    ]
  }
};

/**
 * Câu gacha đặc biệt của SSR và UR, hiện ở cut-in lúc chiêu mộ ra SSR, UR. Mỗi tướng 2 câu xoay vòng để
 * rút trùng không nghe lặp; mỗi câu đọc trọn trong khoảng 2 giây (tối đa MAX_GACHA_SSR ký tự
 * ở lint.ts). Câu đầu là câu ưu tiên thu âm. Mọi SSR và UR gacha phải có câu ở đây.
 */
export const GACHA_SSR_LINES: Record<string, string[]> = {
  // Tam Quốc
  gia_cat_luong: ['Tôi tính trước rồi. Sếp sẽ rút được tôi.', 'Tam cố thảo lư? Sếp rút một lần là đủ.'],
  tao_thao: ['Nhắc Tào Tháo, Tào Tháo tới. Rút cũng tới.', 'Thà tôi rút sếp, chứ không để sếp rút hụt.'],
  lu_bo: ['Thiên hạ đệ nhất về rồi. Lương trả trước nhé.', 'Lữ Bố đây! Chủ mới, hợp đồng mới, sức cũ!'],
  chu_du: ['Trời đã sinh Du. Sếp rút Du trước là đúng.', 'Chu Du tới. Lửa sẵn rồi, chỉ chờ gió.'],
  quan_vu: ['Quan Vũ tới. Năm ải là chỉ tiêu, sếp yên tâm.', 'Rượu còn ấm. Tôi về kịp uống.'],
  tu_ma_y: ['Tư Mã Ý tới. Tôi chờ dịp này lâu lắm rồi.', 'Kiên nhẫn được đền đáp. Sếp cũng vậy.'],
  // Thần Ma
  ton_ngo_khong: ['Lão Tôn tới rồi! Tề Thiên Đại Thánh, hạng UR!', 'Bảy mươi hai phép, phép nào cũng ra SSR!'],
  na_tra: ['Na Tra giáng thế! Ba đầu sáu tay, bản giới hạn!', 'Banner này của tôi! Long Vương đứng xa ra!'],
  nhi_lang_than: ['Nhị Lang Thần tới. Hơn con khỉ đúng một phép.', 'Mắt thứ ba thấy rồi: sếp rút trúng.'],
  bach_cot_tinh: ['Bạch Cốt Tinh tới. Nick chính đấy, sếp yên tâm.', 'Ba lần đổi lốt, lần này là SSR thật.'],
  khuong_tu_nha: ['Câu cá lưỡi thẳng, vẫn câu được sếp.', 'Tám mươi tuổi mới ra mắt. Đáng chờ chứ?'],
  // Lương Sơn
  lo_tri_tham: ['Lỗ Trí Thâm tới! Cây nào cản đường sếp?', 'Hòa thượng say tới đây! Nhổ cả gốc!'],
  lam_xung: ['Báo Tử Đầu tới. Sếp đừng gài tôi nhé.', 'Giáo đầu tám mươi vạn cấm quân, báo danh.'],
  ngo_dung: ['Ngô Dụng tới. Không phải Khổng Minh đâu.', 'Kế đã tính. Sếp chỉ cần bấm rút.'],
  yen_thanh: ['Yến Thanh tới. Đố sếp chạm được vạt áo tôi.', 'Lãng tử về rồi. Biết đủ nghề, nhận một lương.'],
  // Giang Hồ
  kiem_khach_huong_noi: ['Ừ. Tới rồi. Đừng làm ầm lên.', 'SSR. Thôi. Đừng chiếu to quá.'],
  lao_dien_nui_sau: ['Ha! Lão xuống núi rồi! GM đâu, ra đây!', 'Lịch hôm nay ghi: ra SSR. Đúng lịch!'],
  bang_chu_an_xin: ['Bang Chủ tới. Rút trúng rồi thì bố thí chút.', 'Xin mãi mới được một SSR. Là tôi đây.'],
  ni_co_nga_mi: ['A di đà Phật. Thí chủ quay trúng rồi.', 'Bần ni tới. Tâm tịnh, tỷ lệ cũng tịnh.'],
  // Đất Việt
  thanh_giong: ['Ba năm không nói. Câu đầu tiên: SSR!', 'Cơm đâu? Ăn xong lớn liền, đánh liền!'],
  thach_sanh: ['Thạch Sanh tới. Niêu cơm thần đi kèm.', 'Đàn thần vang lên. Sếp rút trúng rồi.'],
  tam: ['Thị ơi thị rụng bị sếp. Tấm tới đây!', 'Chim vàng anh báo tin: SSR về rồi!'],
  son_tinh: ['Sơn Tinh tới sớm nhất. Như mọi khi.', 'Lễ vật đủ cả. Núi cao, SSR cũng cao.'],
  thuy_tinh: ['Thủy Tinh tới. Muộn một bước, nhưng vẫn tới.', 'Nước dâng tới rồi! Lần này tôi tới trước!'],
  // Tam Quốc
  truong_lieu: ['Trương Liêu tới! Giang Đông nín khóc đi!', 'Tám trăm phá mười vạn. Rút một là đủ.'],
  luc_ton: ['Lục Tốn tới. Đừng coi thường thư sinh.', 'Lửa liên doanh sẵn rồi. Sếp rút đúng lúc.'],
  // Thần Ma
  dat_ky: ['Đát Kỷ tới. Sếp nhìn tôi lâu thế?', 'Chín đuôi, một hàng UR. Mê chưa?'],
  luc_nhi_mi_hau: ['Tề Thiên Đại Thánh đây! Bản xịn hơn!', 'Hàng nhái chính hãng, hạng SSR thật.'],
  // Lương Sơn
  lu_tuan_nghia: ['Ngọc Kỳ Lân tới. Không cần lừa lên núi.', 'Phó trại chủ báo danh. Lương Sơn đủ người.'],
  doi_tong: ['Đới Tông giao tới! Hỏa tốc, sếp ký nhận!', 'Tám trăm dặm một ngày. Tới trước dự kiến.'],
  ho_tam_nuong: ['Nhất Trượng Thanh tới! Dây dài một trượng!', 'Hỗ Tam Nương báo danh. Song đao sẵn rồi.'],
  // Giang Hồ
  kiem_thanh_ve_huu: ['Về hưu rồi. Sếp gọi lại thì tính lương đôi.', 'Kiếm Thánh tới. Cho xin tách trà trước.'],
  giao_chu_livestream: ['Giáo chủ lên sóng! Sếp vừa rút trúng UR!', 'Chào cả nhà! Thả tim cho sếp đi!'],
  lang_bam_giang_ho: ['Thuốc gia truyền tới! Bệnh gì cũng khỏi!', 'Lang băm hạng SSR. Bằng cấp đang in.'],
  // Đất Việt
  lac_long_quan: ['Rồng từ biển lên. Năm mươi con xin chào!', 'Lạc Long Quân tới. Biển yên, sếp yên.'],
  au_co: ['Tiên từ núi xuống. Năm mươi con chào sếp!', 'Âu Cơ tới. Bọc trăm trứng che cả đội.'],
  // Mùa 2, Thần Ma
  hang_nga: ['Trăng Rằm lên rồi. Hằng Nga vào ca trực.', 'Chị Hằng xuống trần. Thỏ Ngọc đi cùng.'],
  than_cong_bao: ['Đạo hữu xin dừng bước! Sếp vừa rút trúng tôi.', 'Thân Công Báo tới. Tuyến dưới, xếp hàng!'],
  // Mùa 2, Đất Việt
  ong_tao: ['Táo Quân về! Báo cáo năm nay toàn tin vui.', 'Cá chép sẵn rồi. Ta lên trời báo cáo đây.']
};

const ssrTurn = new Map<string, number>();

const turn = new Map<string, number>();

/** Lấy câu tiếp theo theo vòng, không lặp lại câu vừa nói. Không có câu thì trả về undefined. */
export function nextBark(heroId: string, kind: BarkKind): string | undefined {
  const list = HERO_BARKS[heroId]?.[kind];
  if (!list?.length) return undefined;
  const key = `${heroId}:${kind}`;
  const i = turn.get(key) ?? 0;
  turn.set(key, i + 1);
  return list[i % list.length];
}

/**
 * Câu tướng nói khi chiêu mộ ra: SSR, UR xoay vòng câu đặc biệt ở GACHA_SSR_LINES (cho cut-in),
 * bậc khác lấy câu gacha xoay vòng. Tướng không có câu thì trả về undefined.
 */
export function gachaLine(heroId: string): string | undefined {
  const ssr = GACHA_SSR_LINES[heroId];
  if (!ssr?.length) return nextBark(heroId, 'gacha');
  const i = ssrTurn.get(heroId) ?? 0;
  ssrTurn.set(heroId, i + 1);
  return ssr[i % ssr.length];
}

/** Loại câu trong trận của trang phục (SkinText.barks, text/skins.vi.json khóa skins.<id>.barks). */
export type SkinBarkKind = 'enter' | 'ult' | 'kill' | 'hurt' | 'win' | 'lose';

/**
 * Câu gốc thay cho từng loại câu skin khi skin thiếu loại đó: bị hạ (hurt) dùng câu down của tướng; hạ địch (kill), thua (lose)
 * không có câu gốc tương ứng nên im như tướng không mặc.
 */
const SKIN_BASE: Record<SkinBarkKind, BarkKind | null> = { enter: 'enter', ult: 'ult', kill: null, hurt: 'down', win: 'win', lose: null };

/**
 * Câu trong trận theo trang phục: tướng đang mặc skin (skin thuộc đúng tướng) lấy câu skin cùng loại, xoay vòng như
 * nextBark; skin thiếu loại đó hoặc không mặc thì câu gốc (SKIN_BASE). Chữ do ịch bản viết, ở đây chỉ chọn câu.
 */
export function skinBark(heroId: string, skin: string | null | undefined, kind: SkinBarkKind): string | undefined {
  const list = skin && skinDef(skin)?.heroId === heroId ? skinTextOf(skin).barks?.[kind] : undefined;
  if (list?.length) {
    const key = `skin:${skin}:${kind}`;
    const i = turn.get(key) ?? 0;
    turn.set(key, i + 1);
    return list[i % list.length];
  }
  const base = SKIN_BASE[kind];
  return base ? nextBark(heroId, base) : undefined;
}

/** Mọi câu trong trận của các skin (host.ts cài vào phông bóng thoại, chữ ngoài bảng ký tự không hiện). */
export function skinBarkText(): string {
  return skinData.skins.flatMap(s => Object.values(skinTextOf(s.id).barks ?? {}).flat()).join('');
}
