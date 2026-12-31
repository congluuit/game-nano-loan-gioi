// Câu nói qua lại giữa hai con rối đứng cạnh nhau trên màn Nhà (đề xuất 2).
// Giọng: thế giới gộp server, tướng lạc truyện, gọi người chơi là "sếp". Mỗi câu tối đa MAX_BANTER ký tự
// vì bóng thoại trên đầu con rối hẹp (khoảng 150 px ở khung 360). homeBanter.test.ts soát độ dài, ký tự cấm, id tướng.

/** Một cặp câu: người hỏi nói trước, người đáp nói sau. */
export interface BanterPair { ask: string; reply: string }
/** Cặp riêng cho đúng hai tướng: `ask` là câu của tướng `a`, `reply` của tướng `b`. */
export interface HeroBanter extends BanterPair { a: string; b: string }

export const MAX_BANTER = 40;

/** Cặp riêng: chỉ dùng khi cả hai tướng đang đi dạo trên Nhà. */
export const HERO_BANTER: HeroBanter[] = [
  { a: 'luu_bi', b: 'tru_bat_gioi', ask: 'Bát Giới, vườn đào nhà tôi đâu rồi?', reply: 'Đào nào ạ? Tôi chỉ thấy hạt thôi.' },
  { a: 'ton_ngo_khong', b: 'tao_thao', ask: 'Ông Tào, sao đóng quân ở núi tôi?', reply: 'Gộp server. Hoa Quả Sơn giờ của chung.' },
  { a: 'lu_bo', b: 'dieu_thuyen', ask: 'Nàng ơi, ta trông có mập không?', reply: 'Lỗi hiển thị thôi. Chàng vẫn oai.' },
  { a: 'quan_vu', b: 'truong_phi', ask: 'Tam đệ, đại ca đi đâu rồi?', reply: 'Đi tìm vườn đào, lạc sang Tây Du.' },
  { a: 'gia_cat_luong', b: 'chu_du', ask: 'Đô đốc, hôm nay có gió đông không?', reply: 'Hỏi làm gì? Lại định mượn tên à?' },
  { a: 'duong_tang', b: 'ton_ngo_khong', ask: 'Ngộ Không, Tây Thiên lối nào?', reply: 'Gộp server rồi, bản đồ đổi hết.' },
  { a: 'sa_tang', b: 'tru_bat_gioi', ask: 'Nhị sư huynh, sư phụ đâu?', reply: 'Đi tìm sóng mạng. Tôi ngủ trông nhà.' },
  { a: 'thanh_giong', b: 'tru_bat_gioi', ask: 'Anh ăn mấy bát rồi?', reply: 'Mới chín. Cậu ăn bảy nong cơm cơ mà.' },
  { a: 'son_tinh', b: 'thuy_tinh', ask: 'Ông lại dâng nước trên Nhà à?', reply: 'Không. Tôi tưới cây giúp sếp.' },
  { a: 'chu_cuoi', b: 'trang_quynh', ask: 'Hôm qua tôi nạp một trăm triệu.', reply: 'Nói dối như Cuội. Biết ngay mà.' },
  { a: 'lo_tri_tham', b: 'vo_tong', ask: 'Võ Tòng, làm thêm vò nữa không?', reply: 'Ba vò thôi. Kẻo lại gặp hổ.' },
  { a: 'tong_giang', b: 'ly_quy', ask: 'Lý Quỳ, bình tĩnh, đây là Nhà.', reply: 'Nhà thì sao? Ai nợ lương tôi?' },
  { a: 'nguu_ma_vuong', b: 'hong_hai_nhi', ask: 'Con trai, về nhà ăn cơm đi.', reply: 'Bố về trước, con đang treo máy.' },
  { a: 'mai_an_tiem', b: 'tru_bat_gioi', ask: 'Anh có muốn ăn dưa hấu không?', reply: 'Muốn. Cho tôi cả đảo nhé.' },
  { a: 'lang_lieu', b: 'tru_bat_gioi', ask: 'Bánh chưng này để cúng tổ đấy.', reply: 'Tổ của tôi chính là tôi. Đưa đây.' },
  { a: 'luu_bi', b: 'lu_bo', ask: 'Ông đổi chủ mấy lần rồi?', reply: 'Tính cả sếp là bốn. Chưa hết hạn.' },
  { a: 'tao_thao', b: 'luu_bi', ask: 'Anh hùng thiên hạ chỉ ta với ông.', reply: 'Thôi, tôi chỉ là người đi dạo.' },
  { a: 'trieu_van', b: 'luu_bi', ask: 'Chúa công, A Đẩu đâu rồi?', reply: 'Gửi nhà trẻ của server rồi.' },
  // 21 tướng mới,
  { a: 'tao_thao', b: 'truong_lieu', ask: 'Văn Viễn, Giang Đông còn ai khóc không?', reply: 'Nín hết rồi, thừa tướng.' },
  { a: 'chu_du', b: 'luc_ton', ask: 'Lục Tốn, cậu cũng thích đốt trại à?', reply: 'Nghề nhà Đông Ngô mà, đô đốc.' },
  { a: 'gia_cat_luong', b: 'ma_toc', ask: 'Mã Tốc, lần này đóng quân ở đâu?', reply: 'Trên núi ạ. À không, dưới chân núi.' },
  { a: 'ton_ngo_khong', b: 'luc_nhi_mi_hau', ask: 'Mày là ai mà giống tao thế?', reply: 'Tôi là ông. Ông mới là bản nhái.' },
  { a: 'thiet_phien_cong_chua', b: 'nguu_ma_vuong', ask: 'Lão Ngưu, về nhà ăn cơm chưa?', reply: 'Đang về. Đi vòng qua server khác.' },
  { a: 'thiet_phien_cong_chua', b: 'hong_hai_nhi', ask: 'Con ơi, bớt phun lửa trong Nhà.', reply: 'Mẹ quạt giúp con là tắt mà.' },
  { a: 'ton_ngo_khong', b: 'thiet_phien_cong_chua', ask: 'Chị cho em mượn quạt một lát.', reply: 'Lần trước mượn chưa trả đấy.' },
  { a: 'khuong_tu_nha', b: 'dat_ky', ask: 'Hồ ly, lại đây câu cá với lão.', reply: 'Lưỡi câu thẳng thì câu ai được?' },
  { a: 'tieu_yeu_tuan_nui', b: 'ton_ngo_khong', ask: 'Ông kia, có giấy đi núi không?', reply: 'Núi này của tao từ trước khi gộp.' },
  { a: 'tong_giang', b: 'lu_tuan_nghia', ask: 'Huynh ngồi ghế trại chủ đi.', reply: 'Lần thứ một trăm, tôi xin thôi.' },
  { a: 'lu_tuan_nghia', b: 'ngo_dung', ask: 'Ngô Dụng, bài thơ năm đó là sao?', reply: 'Thơ hay mà. Huynh lên núi rồi đấy.' },
  { a: 'doi_tong', b: 'ly_quy', ask: 'Lý Quỳ, buộc bùa chạy cùng tôi.', reply: 'Chạy thì được, cấm ăn thịt à?' },
  { a: 'an_dao_toan', b: 'ton_nhi_nuong', ask: 'Bà chủ, quán bà có ai đau bụng?', reply: 'Đừng hỏi nhân. Cứ khám đi.' },
  { a: 'ho_tam_nuong', b: 'lam_xung', ask: 'Lần trước ai trói tôi nhỉ?', reply: 'Chuyện cũ rồi. Mình cùng đội mà.' },
  { a: 'hoa_vinh', b: 'truong_thanh', ask: 'Ném đá có trúng con nhạn được không?', reply: 'Được, nhưng tôi không nộp báo cáo.' },
  { a: 'lao_dien_nui_sau', b: 'kiem_thanh_ve_huu', ask: 'Lão kia, về hưu rồi còn ra đây?', reply: 'Lương hưu mất rồi. Ông cho vay không?' },
  { a: 'thich_khach_phong_bat', b: 'giao_chu_livestream', ask: 'Giáo chủ, quay cho tôi góc đẹp.', reply: 'Thả tim trước rồi tính.' },
  { a: 'hoa_da', b: 'lang_bam_giang_ho', ask: 'Ông học y ở đâu ra thế?', reply: 'Gia truyền. Đừng hỏi đời nào.' },
  { a: 'mon_do_gac_cong', b: 'hoa_thuong_thieu_lam', ask: 'Sư huynh, bao giờ em được học võ?', reply: 'Gác thêm mười năm nữa, sư đệ.' },
  { a: 'lac_long_quan', b: 'au_co', ask: 'Bà ơi, năm mươi đứa trên núi khỏe chứ?', reply: 'Khỏe. Đang đòi xuống biển chơi.' },
  { a: 'au_co', b: 'lac_long_quan', ask: 'Ông nhớ tên hết năm mươi con chưa?', reply: 'Nhớ hai mươi. Còn lại gọi là con.' },
  { a: 'thuy_tinh', b: 'lac_long_quan', ask: 'Ông ơi, cho tôi mượn biển một chút.', reply: 'Mượn để dâng nước thì không.' },
  { a: 'trang_quynh', b: 'anh_khoai', ask: 'Anh Khoai, phú ông trả lời chưa?', reply: 'Chưa. Tôi đang khắc nhập ông ấy.' },
  { a: 'thach_sanh', b: 'ly_thong', ask: 'Anh ơi, con Chằn Tinh ai chém?', reply: 'Anh chém. Em chỉ cầm búa giúp.' },
  { a: 'trang_quynh', b: 'thang_bom', ask: 'Bờm, đổi quạt lấy cái Nhà này nhé?', reply: 'Không đổi. Có xôi thì tính.' },
  // 28 tướng cũ,
  { a: 'tam', b: 'tru_bat_gioi', ask: 'Anh đừng ăn quả thị đấy nhé.', reply: 'Muộn rồi. Vỏ còn đây này.' },
  { a: 'luc_van_tien', b: 'ly_thong', ask: 'Thấy chuyện bất bình là tôi không tha.', reply: 'Vậy anh đứng xa tôi ra một chút.' },
  { a: 'coc_kien_troi', b: 'thai_thuong_lao_quan', ask: 'Lão, đơn kiện của tôi tới đâu rồi?', reply: 'Đang ninh trong lò. Bốn chín ngày nữa.' },
  { a: 'so_dua', b: 'tieu_su_mat_hang', ask: 'Ông nhìn vỏ dừa của tôi làm gì?', reply: 'Trông giống thùng hàng tôi mất.' },
  { a: 'nguy_quan_tu', b: 'tieu_luu_manh', ask: 'Ta sống vì đạo đức võ lâm.', reply: 'Lúc không ai nhìn thì sống vì gì?' },
  { a: 'kiem_khach_huong_noi', b: 'nu_hiep_lai_nhai', ask: 'Ừ.', reply: 'Ừ là đồng ý hay ừ cho xong? Nói đi.' },
  { a: 'bang_chu_an_xin', b: 'co_dai_tau', ask: 'Bà chủ, cho cả bang xin bát cơm.', reply: 'Được. Gọi món trước, xin sau.' },
  { a: 'ni_co_nga_mi', b: 'cong_tu_si_tinh', ask: 'Thí chủ chờ ai ở cổng ải thế?', reply: 'Chờ người. Mười năm nay vẫn chờ.' },
  { a: 'dao_si_vo_dang', b: 'na_tra', ask: 'Đi chậm thôi, lấy nhu thắng cương.', reply: 'Bánh xe lửa không có số chậm ạ.' },
  { a: 'tieu_nhi_rot_ruou', b: 'yen_thanh', ask: 'Anh Yến, rượu hay nước sáo?', reply: 'Rượu. Sáo để lát thổi trả tiền.' },
  { a: 'cong_ton_thang', b: 'thoi_thien', ask: 'Mai trời mưa, đừng đi trộm gà.', reply: 'Mưa mới hay. Gà không nghe tiếng chân.' },
  { a: 'yen_thanh', b: 'hoa_vinh', ask: 'Huynh bắn cung, tôi bắn nỏ, so không?', reply: 'Thôi. Ai thua lại đòi tính lại.' },
  { a: 'tu_ma_y', b: 'gia_cat_luong', ask: 'Ông còn định ra trận mấy lần nữa?', reply: 'Đủ để ông chờ mỏi cổ.' },
  { a: 'hua_chu', b: 'tao_thao', ask: 'Thừa tướng, tôi cởi áo được chưa?', reply: 'Trong Nhà thì mặc vào giúp ta.' },
  { a: 'hoang_cai', b: 'chu_du', ask: 'Đô đốc, hôm nay đánh tôi mấy roi?', reply: 'Không có kế gì cả. Ông về nghỉ đi.' },
  { a: 'tieu_kieu', b: 'chu_du', ask: 'Chàng nghe nốt vừa rồi lệch không?', reply: 'Lệch. Ta ngoái lại ba lần rồi.' },
  { a: 'nhi_lang_than', b: 'ton_ngo_khong', ask: 'Ta hơn ngươi đúng một phép đấy.', reply: 'Lần thứ một nghìn ông nói rồi.' },
  { a: 'bach_cot_tinh', b: 'duong_tang', ask: 'Sư phụ ăn chay không, cơm đây.', reply: 'Lần thứ ba rồi, nick phụ à?' },
  { a: 'tho_dia', b: 'ton_ngo_khong', ask: 'Đại thánh, lần này lại hỏi đường?', reply: 'Không. Hỏi chỗ sếp giấu rương.' },
  { a: 'bach_long_ma', b: 'sa_tang', ask: 'Sa sư huynh, tôi là rồng đấy nhé.', reply: 'Biết rồi. Rồng thì chở hành lý đi.' },
  { a: 'na_tra', b: 'bach_long_ma', ask: 'Ê ngựa, Long Cung nhà cậu còn giận tôi?', reply: 'Còn. Cậu nợ cả nhà tôi một lời xin lỗi.' },
  { a: 'tieu_su_mat_hang', b: 'thoi_thien', ask: 'Anh có thấy thùng hàng của tôi không?', reply: 'Không thấy. Mà thùng màu gì nhỉ?' },
  // Mùa 2: 5 tướng mới với tướng có duyên
  { a: 'chu_cuoi', b: 'hang_nga', ask: 'Chị Hằng, tôi vừa sửa xong mặt trăng.', reply: 'Lần trước anh cũng nói vậy, Cuội.' },
  { a: 'hang_nga', b: 'chu_cuoi', ask: 'Cuội, cây đa lại bay lên trời rồi.', reply: 'Không phải tôi. Cây tự bay đấy.' },
  { a: 'than_cong_bao', b: 'khuong_tu_nha', ask: 'Sư huynh, tham gia hệ thống không?', reply: 'Lão câu cá. Không câu tuyến dưới.' },
  { a: 'khuong_tu_nha', b: 'than_cong_bao', ask: 'Sư đệ, hôm nay chặn đường ai nữa?', reply: 'Chặn sếp. Sếp đi nhanh quá.' },
  { a: 'than_cong_bao', b: 'dat_ky', ask: 'Cô làm trưởng nhóm cho tôi nhé?', reply: 'Hoa hồng bao nhiêu? Nói trước đi.' },
  { a: 'thai_bach_kim_tinh', b: 'ton_ngo_khong', ask: 'Đại Thánh, có thư mời nhận việc đây.', reply: 'Lại Bật Mã Ôn à? Tôi xin thôi.' },
  { a: 'ton_ngo_khong', b: 'thai_bach_kim_tinh', ask: 'Lương Bật Mã Ôn năm đó đâu rồi?', reply: 'Đang chờ duyệt. Năm trăm năm nay.' },
  { a: 'ong_tao', b: 'lang_lieu', ask: 'Lang Liêu, năm nay gói mấy cái bánh?', reply: 'Đủ cúng tổ. Phần ông có riêng.' },
  { a: 'ong_tao', b: 'tru_bat_gioi', ask: 'Năm nay anh ăn bao nhiêu, ta ghi rồi.', reply: 'Ông ghi bớt đi. Báo cáo cho đẹp.' },
  { a: 'tru_bat_gioi', b: 'ong_tao', ask: 'Ông Táo, con cá chép kia nấu chưa?', reply: 'Cá để chở ta lên trời. Cấm nấu.' },
  { a: 'dai_hiep_doi_no', b: 'tieu_luu_manh', ask: 'Cậu nợ tôi ba lạng bạc từ năm ngoái.', reply: 'Năm ngoái là server khác. Hết hạn.' },
  { a: 'tieu_luu_manh', b: 'dai_hiep_doi_no', ask: 'Ông đứng đây cả ngày đòi ai thế?', reply: 'Đòi cậu. Cậu đi đâu tôi theo đó.' }
];

/** Cặp chung: dùng cho bất kỳ hai tướng nào. */
export const COMMON_BANTER: BanterPair[] = [
  { ask: 'Ông ở server nào sang đây?', reply: 'Gộp server, tỉnh dậy đã ở đây.' },
  { ask: 'Sếp lại treo máy đi ngủ rồi.', reply: 'Vậy mình đi dạo, vẫn tính lương.' },
  { ask: 'Hôm qua sếp quay mười phát.', reply: 'Ra mười ông Thổ Địa. Tôi thấy rồi.' },
  { ask: 'Ông có thấy truyện của tôi đâu không?', reply: 'Lạc rồi. Tôi cũng đang đi tìm.' },
  { ask: 'Nghe nói bản sau bị nerf.', reply: 'Nerf ai? Tôi mới lên sao xong.' },
  { ask: 'Lương tháng này về chưa?', reply: 'Về rồi. Toàn mảnh tướng.' },
  { ask: 'Sao ông cứ đi vòng vòng thế?', reply: 'Đường do máy vẽ, tôi chịu.' },
  { ask: 'Sếp xếp ông đứng chỗ nào?', reply: 'Hàng sau. Gần bếp, rất ổn.' },
  { ask: 'Tỷ lệ ra SSR bao nhiêu nhỉ?', reply: 'Đủ thấp để sếp nạp thêm.' },
  { ask: 'Ông thấy cái chấm đỏ kia không?', reply: 'Thấy. Để sếp tự bấm.' },
  { ask: 'Đi đâu mà vội thế?', reply: 'Đi tìm bóng râm để treo máy.' },
  { ask: 'Ông mạnh hơn tôi bao nhiêu?', reply: 'Đúng bằng một lần nâng sao.' },
  { ask: 'Hôm nay đánh tới ải mấy rồi?', reply: 'Sếp chưa bấm, tôi chưa biết.' },
  { ask: 'Ông có thấy Lữ Bố mập không?', reply: 'Lỗi hiển thị thôi. Đừng nói to.' },
  { ask: 'Thành Thiên Thư to nhỉ?', reply: 'To, mà nửa thành đang bảo trì.' },
  { ask: 'Mai có sự kiện gì không ông?', reply: 'Có. Lại sự kiện nạp đầu.' },
  { ask: 'Ông thuộc phe nào thế?', reply: 'Phe nào có cơm trưa thì tôi theo.' },
  { ask: 'Đứng chơi thế này ai trả lương?', reply: 'Treo máy cũng tính công mà.' },
  { ask: 'Đi bộ cả ngày không mỏi chân à?', reply: 'Mỏi. Nhưng game không cho ngồi.' },
  { ask: 'Có người lực chiến cả tỷ đấy.', reply: 'Người ta nạp. Mình thì đi dạo.' }
];

/** Câu khi sếp chạm vào con rối hoặc bóng thoại, xen với câu thoại riêng của tướng (HERO_BARKS). */
export const HOME_TAP_LINES: string[] = [
  'Gọi tôi à sếp?',
  'Đừng chọc, tôi đang tính lương.',
  'Sếp ơi, bên kia có chấm đỏ kìa.',
  'Chạm nữa là tính phí đấy sếp.',
  'Tôi đi dạo thôi, không trốn việc.',
  'Sếp rảnh thì đi đánh ải đi.',
  'Có việc gì không sếp, tôi đang bận đi.',
  'Sếp chạm nhẹ thôi, tôi dễ vỡ.'
];

/** Hàng đợi xáo trộn để không lặp câu chung khi chưa dùng hết. */
let commonBag: number[] = [];
const heroTurn = new Map<string, number>();
let lastOwn = '';

function shuffle(n: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

/** Cặp riêng dùng được với nhóm tướng đang có mặt. */
export function heroBanterFor(ids: readonly string[]): HeroBanter[] {
  const set = new Set(ids);
  return HERO_BANTER.filter(p => p.a !== p.b && set.has(p.a) && set.has(p.b));
}

/**
 * Chọn một cặp câu cho hai tướng x, y đang đứng cạnh nhau. Có cặp riêng của đúng hai người thì ưu tiên (hai lần ba), xoay
 * vòng trong số cặp riêng của họ. Trả `first` là tướng nói trước.
 */
export function pickBanter(x: string, y: string): { first: string; second: string; ask: string; reply: string } {
  const own = HERO_BANTER.filter(p => (p.a === x && p.b === y) || (p.a === y && p.b === x));
  const key = [x, y].sort().join('|');
  // Cặp riêng không nói lại ngay lần kế tiếp hai người gặp nhau (hai tướng cùng đội hay gặp nhau liên tục).
  if (own.length && lastOwn !== key && Math.random() < 0.67) {
    const i = heroTurn.get(key) ?? 0;
    heroTurn.set(key, i + 1);
    lastOwn = key;
    const p = own[i % own.length]!;
    return { first: p.a, second: p.b, ask: p.ask, reply: p.reply };
  }
  lastOwn = '';
  if (!commonBag.length) commonBag = shuffle(COMMON_BANTER.length);
  const p = COMMON_BANTER[commonBag.pop()!]!;
  const swap = Math.random() < 0.5;
  return { first: swap ? y : x, second: swap ? x : y, ask: p.ask, reply: p.reply };
}

let tapTurn = Math.floor(Math.random() * HOME_TAP_LINES.length);
/** Câu chung kế tiếp khi chạm. */
export function nextTapLine(): string {
  return HOME_TAP_LINES[tapTurn++ % HOME_TAP_LINES.length]!;
}
