// Bảng gói ảnh VFX theo đơn vị (chỉ giữ texture của trận đang và sắp đánh). Mỗi gói là một ảnh hay một atlas
// trong public/vfx, khóa bằng đường dẫn bỏ đuôi; module VFX đăng ký cách nạp (packs.ts), bảng này nói đơn vị nào cần gói nào.
// File thuần dữ liệu (không Pixi) để test và preload dùng. Dòng 'always' là gói không suy được chủ an toàn: nạp ở mọi trận.
// Đổi hay thêm hiệu ứng riêng dùng ảnh của gói: chạy test packs.test.ts, nó dò mã nguồn và báo id còn thiếu ở đây.
import type { PackTokens } from './packScan';

/** Gói nào cần cho id nào (tướng, quái, skin theo id skin, Linh Thú theo id Linh Thú). */
export const PACK_OWNERS: Readonly<Record<string, readonly string[] | 'always'>> = {
  '/vfx/na_tra_fx': ['na_tra'],
  '/vfx/ton_ngo_khong_fx': ['ton_ngo_khong'],
  '/vfx/nhi_lang_than_fx': ['nhi_lang_than'],
  '/vfx/nguu_ma_vuong_fx': ['nguu_ma_vuong'],
  '/vfx/bach_long_ma_fx': ['bach_long_ma'],
  '/vfx/bach_cot_tinh_fx': ['bach_cot_tinh'],
  '/vfx/thai_thuong_lao_quan_fx': ['thai_thuong_lao_quan'],
  '/vfx/transcend_a/khuong_tu_nha_carp': ['khuong_tu_nha'],
  '/vfx/p32_thanma/mono': [
    'bach_cot_tinh', 'dat_ky', 'hang_nga', 'khuong_tu_nha', 'luc_nhi_mi_hau', 'na_tra', 'nhi_lang_than', 'thai_bach_kim_tinh',
    'than_cong_bao', 'thiet_phien_cong_chua', 'ton_ngo_khong'
  ],
  '/vfx/p32_thanma/pillar': ['dat_ky'],
  '/vfx/p32_thanma/copier': ['luc_nhi_mi_hau'],
  '/vfx/p32_thanma/paper': ['luc_nhi_mi_hau'],
  '/vfx/lao_dien_nui_sau_slipper': ['lao_dien_nui_sau'],
  '/vfx/bang_chu_an_xin_bowl': ['bang_chu_an_xin'],
  '/vfx/hoa_thuong_thieu_lam_bell': ['hoa_thuong_thieu_lam'],
  '/vfx/tieu_nhi_rot_ruou_jar': ['tieu_nhi_rot_ruou'],
  '/vfx/tieu_nhi_rot_ruou_cup': ['kiem_thanh_ve_huu', 'tieu_nhi_rot_ruou'],
  '/vfx/tieu_su_mat_hang_crate': ['tieu_su_mat_hang'],
  '/vfx/nguy_quan_tu_mask': ['nguy_quan_tu'],
  '/vfx/tieu_luu_manh_sack': ['tieu_luu_manh'],
  '/vfx/p32_giangho/lbg_vial': ['lang_bam_giang_ho'],
  '/vfx/p32_giangho/ktv_woodsword': ['kiem_thanh_ve_huu'],
  '/vfx/p32_giangho/ktv_jian': ['kiem_thanh_ve_huu'],
  '/vfx/p32_giangho/gcm_eye': ['giao_chu_livestream'],
  '/vfx/p32_giangho/gcm_like': ['giao_chu_livestream'],
  '/vfx/p32_giangho/lbg_pill': ['lang_bam_giang_ho'],
  '/vfx/p32_giangho/atlas': [
    'bang_chu_an_xin', 'cong_tu_si_tinh', 'dao_si_vo_dang', 'giao_chu_livestream', 'hoa_thuong_thieu_lam',
    'kiem_khach_huong_noi', 'kiem_thanh_ve_huu', 'lang_bam_giang_ho', 'lao_dien_nui_sau', 'nguy_quan_tu', 'ni_co_nga_mi',
    'nu_hiep_lai_nhai', 'tieu_luu_manh'
  ],
  '/vfx/vo_tong_tiger': ['vo_tong'],
  '/vfx/lo_tri_tham_willow': ['lo_tri_tham'],
  '/vfx/thoi_thien_chicken': ['thoi_thien'],
  '/vfx/ton_nhi_nuong_bun': ['ton_nhi_nuong'],
  '/vfx/transcend_b/lo_tri_tham_palm': ['lo_tri_tham'],
  '/vfx/p32_luongson/atlas': [
    'an_dao_toan', 'doi_tong', 'ho_tam_nuong', 'lam_xung', 'lo_tri_tham', 'lu_tuan_nghia', 'ly_quy', 'ngo_dung', 'tong_giang',
    'vo_tong', 'yen_thanh'
  ],
  '/vfx/quan_vu_dragon': ['quan_vu'],
  '/vfx/hua_chu_tiger': ['hua_chu'],
  '/vfx/hoa_da_beasts': ['hoa_da'],
  '/vfx/transcend_a/lu_bo_hare': ['lu_bo'],
  '/vfx/transcend_a/quan_vu_cup': ['quan_vu'],
  '/vfx/transcend_a/tu_ma_y_seal': ['tu_ma_y'],
  '/vfx/transcend_a/gia_cat_luong_stone': ['gia_cat_luong'],
  '/vfx/p32_tamquoc/luc_ton_tent_a': ['luc_ton'],
  '/vfx/p32_tamquoc/luc_ton_tent_b': ['luc_ton'],
  '/vfx/p32_tamquoc/truong_lieu_pacifier': ['truong_lieu'],
  '/vfx/p32_tamquoc/ma_toc_phap': ['ma_toc'],
  '/vfx/p32_tamquoc/ma_toc_son': ['ma_toc'],
  '/vfx/p32_tamquoc/tc_atlas': ['chu_du', 'gia_cat_luong', 'lu_bo', 'luc_ton', 'quan_vu', 'tao_thao', 'truong_lieu', 'tu_ma_y'],
  '/vfx/son_tinh_mountain': ['son_tinh'],
  '/vfx/tam_bird_up': ['tam'],
  '/vfx/tam_bird_down': ['tam'],
  '/vfx/tam_thi': ['tam'],
  '/vfx/thuy_tinh_serpent': ['thuy_tinh'],
  '/vfx/thach_sanh_lute': ['thach_sanh'],
  '/vfx/mai_an_tiem_melon': ['mai_an_tiem'],
  '/vfx/mai_an_tiem_slice': ['mai_an_tiem'],
  '/vfx/lang_lieu_banh_chung': ['lang_lieu'],
  '/vfx/lang_lieu_banh_giay': ['lang_lieu'],
  '/vfx/coc_kien_troi_cloud': ['coc_kien_troi'],
  '/vfx/so_dua_shell': ['so_dua'],
  '/vfx/transcend_b/thanh_giong_horse': ['thanh_giong', 'thanh_giong_thuc_tinh'],
  '/vfx/transcend_b/son_tinh_elephant': ['son_tinh'],
  '/vfx/transcend_b/tam_shoe': ['tam'],
  '/vfx/monsters_s2/atlas': [
    'ban_cap_nhat_2', 'nien_thu', 'ong_gia_tuyet_nhai', 'thien_binh_tang_ca', 'thien_tuong_cham_cong', 'thong_bao_cap_nhat'
  ],
  '/vfx/pets/atlas': ['coc_vang', 'hao_thien_khuyen', 'ho_bao', 'kim_quy', 'than_dieu'],
  '/vfx/p51/ong_tao/atlas': ['ong_tao'],
  '/vfx/p51/dai_hiep_doi_no/atlas': ['dai_hiep_doi_no'],
  '/vfx/skins/chu_du_phao_hoa/atlas': ['chu_du_phao_hoa'],
  '/vfx/skins/gia_cat_luong_ong_do/atlas': ['gia_cat_luong_ong_do'],
  '/vfx/skins/lu_bo_chu_re/atlas': ['lu_bo_chu_re'],
  '/vfx/skins/na_tra_ruoc_den/atlas': ['na_tra_ruoc_den'],
  '/vfx/skins/nhi_lang_than_mua_lan/atlas': ['nhi_lang_than_mua_lan'],
  '/vfx/skins/thanh_giong_thuc_tinh/atlas': ['thanh_giong_thuc_tinh']
};

/**
 * Dấu hiệu của từng gói trong mã file phe (cho packScan.ts dò khóa x_* dùng gói): file trong custom/, tên bảng hiệu ứng, tên
 * biến giữ atlas hay tên ảnh. Gói skin và atlas tướng riêng (p51) cũng dò để bắt chỗ tướng khác mượn khóa của chúng.
 */
const TQ_MAPS = ['TAMQUOC_FX', 'V2_FX', 'P32_FX', 'P35_FX'];
const SKINS = ['chu_du_phao_hoa', 'gia_cat_luong_ong_do', 'lu_bo_chu_re', 'na_tra_ruoc_den', 'nhi_lang_than_mua_lan', 'thanh_giong_thuc_tinh'];

export const PACK_SCAN: Readonly<Record<string, { file: string; map: string | readonly string[]; tokens: PackTokens }>> = {
  ...Object.fromEntries(['na_tra', 'ton_ngo_khong', 'nhi_lang_than', 'nguu_ma_vuong', 'bach_long_ma', 'bach_cot_tinh', 'thai_thuong_lao_quan']
    .map(h => [`/vfx/${h}_fx`, { file: 'thanma.ts', map: 'THANMA_FX', tokens: { name: [`${h}_`] } }])),
  '/vfx/transcend_a/khuong_tu_nha_carp': { file: 'thanma.ts', map: 'THANMA_FX', tokens: { name: ['khuong_tu_nha_carp'] } },
  '/vfx/p32_thanma/mono': { file: 'thanma.ts', map: 'THANMA_FX', tokens: { ident: ['mono', 'draw32', 'p32Layers'] } },
  ...Object.fromEntries(['pillar', 'copier', 'paper']
    .map(n => [`/vfx/p32_thanma/${n}`, { file: 'thanma.ts', map: 'THANMA_FX', tokens: { name: [`p32_${n}`] } }])),
  ...Object.fromEntries(['lao_dien_nui_sau_slipper', 'bang_chu_an_xin_bowl', 'hoa_thuong_thieu_lam_bell', 'tieu_nhi_rot_ruou_jar',
    'tieu_nhi_rot_ruou_cup', 'tieu_su_mat_hang_crate', 'nguy_quan_tu_mask', 'tieu_luu_manh_sack']
    .map(n => [`/vfx/${n}`, { file: 'giangho.ts', map: 'GIANGHO_FX', tokens: { name: [n] } }])),
  ...Object.fromEntries(['lbg_vial', 'ktv_woodsword', 'ktv_jian', 'gcm_eye', 'gcm_like', 'lbg_pill']
    .map(n => [`/vfx/p32_giangho/${n}`, { file: 'giangho.ts', map: 'GIANGHO_FX', tokens: { name: [n] } }])),
  '/vfx/p32_giangho/atlas': { file: 'giangho.ts', map: 'GIANGHO_FX', tokens: { ident: ['g32', 'g32State', 'gh32', 'isG32'], name: ['gh32_'] } },
  ...Object.fromEntries(['vo_tong_tiger', 'lo_tri_tham_willow', 'thoi_thien_chicken', 'ton_nhi_nuong_bun', 'transcend_b/lo_tri_tham_palm']
    .map(n => [`/vfx/${n}`, { file: 'luongson.ts', map: 'LUONGSON_FX', tokens: { name: [n] } }])),
  '/vfx/p32_luongson/atlas': { file: 'luongson.ts', map: 'LUONGSON_FX', tokens: { ident: ['p32', 'ls32'] } },
  ...Object.fromEntries(['quan_vu_dragon', 'hua_chu_tiger', 'hoa_da_beasts',
    'transcend_a/lu_bo_hare', 'transcend_a/quan_vu_cup', 'transcend_a/tu_ma_y_seal', 'transcend_a/gia_cat_luong_stone',
    'p32_tamquoc/luc_ton_tent_a', 'p32_tamquoc/luc_ton_tent_b', 'p32_tamquoc/truong_lieu_pacifier', 'p32_tamquoc/ma_toc_phap',
    'p32_tamquoc/ma_toc_son']
    .map(n => [`/vfx/${n}`, { file: 'tamquoc.ts', map: TQ_MAPS, tokens: { name: [n] } }])),
  '/vfx/p32_tamquoc/tc_atlas': { file: 'tamquoc.ts', map: TQ_MAPS, tokens: { ident: ['tc35', 'tq35'] } },
  ...Object.fromEntries(['son_tinh_mountain', 'tam_bird_up', 'tam_bird_down', 'tam_thi', 'thuy_tinh_serpent', 'thach_sanh_lute',
    'mai_an_tiem_melon', 'mai_an_tiem_slice', 'lang_lieu_banh_chung', 'lang_lieu_banh_giay', 'coc_kien_troi_cloud', 'so_dua_shell',
    'transcend_b/thanh_giong_horse', 'transcend_b/son_tinh_elephant', 'transcend_b/tam_shoe']
    .map(n => [`/vfx/${n}`, { file: 'datviet.ts', map: 'DATVIET_FX', tokens: { name: [n] } }])),
  '/vfx/monsters_s2/atlas': { file: 'monsters.ts', map: 'MONSTER_FX', tokens: { ident: ['s2', 'sv', 'ensureS2'] } },
  '/vfx/pets/atlas': { file: 'pets.ts', map: 'PETS_FX', tokens: { ident: ['atlas', 'pv'] } },
  '/vfx/p51/ong_tao/atlas': { file: 'heroes/ong_tao.ts', map: 'ONG_TAO_FX', tokens: { ident: ['A'] } },
  '/vfx/p51/dai_hiep_doi_no/atlas': { file: 'heroes/dai_hiep_doi_no.ts', map: 'DAI_HIEP_DOI_NO_FX', tokens: { ident: ['A'] } },
  ...Object.fromEntries(SKINS.map(id => [`/vfx/skins/${id}/atlas`, { file: `skins/${id}.ts`, map: 'SKIN_FX', tokens: { ident: ['atlas'] } }]))
};

const byId = new Map<string, string[]>();
const always: string[] = [];
for (const [pack, who] of Object.entries(PACK_OWNERS)) {
  if (who === 'always') { always.push(pack); continue; }
  for (const id of who) { const l = byId.get(id) ?? []; l.push(pack); byId.set(id, l); }
}

/** Gói luôn nạp (không suy được chủ). */
export const ALWAYS_PACKS: readonly string[] = always;

/** Các gói (không tính gói 'always') mà một nhóm đơn vị cần, không trùng, theo thứ tự bảng. */
export function packsFor(ids: Iterable<string>): string[] {
  const out = new Set<string>();
  for (const id of ids) for (const p of byId.get(id) ?? []) out.add(p);
  return [...out];
}
