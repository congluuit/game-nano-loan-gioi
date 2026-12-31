// Ảnh của ba trò chơi sự kiện ở public/ui/event-games. READY false thì nền vẽ bằng CSS, tranh
// ghép dùng tranh tướng có sẵn.
import { assetUrl } from '../../../assets/url';

const READY = true;
const at = (name: string) => (READY ? assetUrl(`/ui/event-games/${name}.webp`) : null);

export const gameArt = {
  bg: (kind: string) => at(`bg_${kind}`),
  board: at('horse_board'),
  horse: at('horse'),
  stamp: at('stamp'),
  picture: (item: string) => at(item)
};

/** Tướng trong từng bức, dùng khi chưa có tranh riêng. */
export const PICTURE_HERO: Record<string, string> = {
  nt_tranh_ngua_sat: 'thanh_giong', nt_tranh_trong_hoi: 'lac_long_quan', nt_tranh_len_non: 'au_co', nt_tranh_ruoc_co: 'son_tinh',
  nt_tranh_mua_dua: 'mai_an_tiem', nt_tranh_goi_banh: 'lang_lieu', nt_tranh_gay_dan: 'thach_sanh', nt_tranh_tre_dai: 'anh_khoai',
  nt_tranh_ca_chep: 'ong_tao', nt_tranh_doi_quat: 'thang_bom', nt_tranh_hung_dua: 'tam', nt_tranh_dau_vat: 'tru_bat_gioi'
};
