// Chân dung tướng: có ảnh vẽ riêng (public/ui/avatars/<id>.webp, liệt kê trong manifest.json) thì
// phủ kín ô, nền trong suốt để màu phe hiện phía sau. Chưa có thì cắt mảnh "head" từ atlas rối (public/rigs/<id>/atlas.json)
// bằng background CSS theo FOCUS. Tướng chưa có art thì hiện chữ cái đầu trên nền màu phe làm chỗ giữ tạm.
// Prop skin (id skin đang mặc, chỉ truyền cho tướng phe ta) đổi khóa art sang id skin (avatars, rigs); skin chưa có art
// thì rơi về art gốc của tướng. Mảnh đầu atlas của skin chưa có dòng FOCUS thì mượn dòng của tướng gốc.
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { content, skinDef } from '@nxt/data';
import { rigIdOf } from '../../battle/puppet/rigAlias';
import { assetUrl } from '../../assets/url';

/** avatar: ảnh chân dung vẽ riêng, đã canh khung sẵn. Không có thì là mảnh đầu trong atlas rối. */
export type HeadArt = { avatar: true; url: string } | { avatar?: false; url: string; atlasW: number; atlasH: number; x: number; y: number; w: number; h: number };

/** Chỉ dùng cho mảnh đầu atlas (tướng chưa có ảnh chân dung). Điểm nhìn vào mặt (tỷ lệ 0..1 trong mảnh đầu) và độ phóng. Mảnh đầu có lông vũ, tai to thì chỉnh ở đây. */
const FOCUS: Record<string, { x: number; y: number; zoom: number }> = {
  ban_cap_nhat_1: { x: 0.58, y: 0.56, zoom: 1.1 },   // đầu màn hình CRT: dời tâm sang mặt trên màn, giữ vành vỏ máy và núm dưới màn
  xe_keo_nguoc: { x: 0.58, y: 0.58, zoom: 1.12 },   // mũ lưỡi trai đội ngược chiếm nửa trên: hạ tâm xuống mặt, giữ ria mép và tăm xỉa răng
  ho_canh_duong_cuong: { x: 0.58, y: 0.55, zoom: 1.15 }, // đầu hổ tròn quay phải: dời tâm sang mắt, giữ trọn hai tai và nanh
  chan_tinh: { x: 0.6, y: 0.58, zoom: 1.1 },        // đầu yêu tinh to, sừng cao và tai nhọn: hạ tâm xuống mặt, giữ trọn hai sừng và nanh
  dai_bang_tinh: { x: 0.62, y: 0.55, zoom: 1.15 },  // đầu đại bàng đội mũ bảo hiểm: dời tâm sang mắt, giữ trọn mỏ khoằm và vành mũ
  ong_gia_tuyet_nhai: { x: 0.6, y: 0.58, zoom: 1.15 }, // mũ Noel và quả bông chiếm nửa trên trái: hạ tâm xuống mặt, giữ râu bông giả lệch
  nien_thu: { x: 0.58, y: 0.58, zoom: 1.1 },        // bờm rậm và sừng giữa trán: hạ tâm xuống mõm, giữ trọn sừng và hai nanh
  ban_cap_nhat_2: { x: 0.56, y: 0.66, zoom: 1.25 },  // vòng tải sau đầu chiếm nửa trên: hạ tâm xuống mặt, giữ tấm trán ba chấm và ria
  thien_binh_tang_ca: { x: 0.58, y: 0.6, zoom: 1.15 }, // mũ sắt tròn chiếm nửa trên: hạ tâm xuống mặt ngáp, giữ quầng thâm
  thien_tuong_cham_cong: { x: 0.56, y: 0.64, zoom: 1.2 }, // chỏm lông và mũ trụ cao: hạ tâm xuống kính vuông và ria rủ
  thong_bao_cap_nhat: { x: 0.5, y: 0.5, zoom: 1.0 },  // đầu là thanh tiêu đề dẹt: lấy trọn mặt cười và nút đóng X
  lu_bo: { x: 0.7, y: 0.62, zoom: 1.8 },   // bỏ tua nón, lấy trọn mặt và tóc (mặt nằm sát mép phải mảnh đầu)
  gia_cat_luong: { x: 0.7, y: 0.63, zoom: 1.55 }, // mặt quay phải, sát mép phải mảnh đầu, bỏ hai dải mũ bên trái
  lu_bo_chu_re: { x: 0.72, y: 0.6, zoom: 1.8 },   // skin: bỏ hai lông trĩ bên trái, lấy mặt và chân khăn đóng
  gia_cat_luong_ong_do: { x: 0.66, y: 0.58, zoom: 1.35 }, // skin: mặt, kính trễ mũi và chòm râu, cắt bớt đỉnh khăn xếp
  na_tra_ruoc_den: { x: 0.58, y: 0.64, zoom: 1.35 }, // skin: cùng đầu tướng gốc, hai búi tóc chiếm đỉnh mảnh đầu, giữ dấu đỏ giữa trán
  thanh_giong_thuc_tinh: { x: 0.56, y: 0.62, zoom: 1.3 }, // skin: nón sắt chóp cao gần nửa mảnh đầu, hạ tâm xuống mặt, giữ vành nón
  nhi_lang_than_mua_lan: { x: 0.6, y: 0.62, zoom: 1.35 }, // skin: cùng đầu tướng gốc, búi tóc cao chiếm đỉnh, giữ băng đầu và mắt thứ ba
  thanh_giong: { x: 0.5, y: 0.5, zoom: 1.2 },
  tru_bat_gioi: { x: 0.56, y: 0.5, zoom: 1.12 },
  tao_thao: { x: 0.6, y: 0.6, zoom: 1.4 },     // mặt quay phải, bỏ chóp mũ, giữ trọn chòm râu dê
  chu_cuoi: { x: 0.56, y: 0.55, zoom: 1.25 },  // trọn mặt nháy mắt, tóc trái đào và tai trái, lá đa lấp ló bên trái
  ton_ngo_khong: { x: 0.55, y: 0.6, zoom: 1.22 }, // trọn mặt, vòng kim cô và tai trái, miệng nằm trên dải nhãn cấp, bậc
  duong_tang: { x: 0.58, y: 0.66, zoom: 1.3 },     // mũ Tỳ Lư cao gần nửa mảnh đầu: hạ tâm xuống mặt, giữ vành mũ
  vo_tong: { x: 0.6, y: 0.6, zoom: 1.3 },          // mặt quay phải, trọn má đỏ và chòm râu, bỏ ngọn búi tóc
  nguy_quan_tu: { x: 0.6, y: 0.63, zoom: 1.4 },    // búi tóc, mão bạc cao: hạ tâm xuống mặt, giữ trọn chòm râu dê
  truong_phi: { x: 0.6, y: 0.58, zoom: 1.3 },      // mặt quay phải, miệng gào và bộ râu xồm, bỏ hai đuôi khăn
  quan_vu: { x: 0.62, y: 0.45, zoom: 1.6 },        // mảnh đầu mang cả chòm râu dài tới đai: nâng tâm lên mặt và mũ
  hua_chu: { x: 0.6, y: 0.6, zoom: 1.3 },          // mặt quay phải, trọn râu quai nón, búi tóc cao: hạ tâm xuống mặt
  sa_tang: { x: 0.6, y: 0.48, zoom: 1.2 },         // đầu trọc quay phải, giữ trọn đỉnh đầu và bộ râu đỏ
  tu_ma_y: { x: 0.62, y: 0.7, zoom: 1.35 },        // mũ quan cao gần nửa mảnh đầu: hạ tâm xuống mặt, giữ chòm râu dê
  trieu_van: { x: 0.68, y: 0.66, zoom: 1.55 },     // chùm lông mũ chiếm nửa trái mảnh đầu: dời tâm sang mặt, giữ chóp mũ
  hoa_da: { x: 0.63, y: 0.68, zoom: 1.35 },        // búi tóc, gương soi trán cao: hạ tâm xuống mặt, giữ chòm râu bạc
  na_tra: { x: 0.58, y: 0.64, zoom: 1.35 },        // hai búi tóc chiếm đỉnh mảnh đầu: hạ tâm xuống mặt, giữ dấu lửa giữa trán
  tho_dia: { x: 0.55, y: 0.5, zoom: 1.15 },        // trọn mũ quan, má hồng và chòm râu bạc, cánh mũ hai bên lấp ló
  thoi_thien: { x: 0.6, y: 0.6, zoom: 1.3 },       // búi tóc dựng cao: hạ tâm xuống mặt, giữ khăn xanh và chòm râu dê
  lo_tri_tham: { x: 0.6, y: 0.43, zoom: 1.12 },    // đầu trọc quay phải, giữ trọn đỉnh đầu và bộ râu xoăn, bỏ hạt chuỗi dưới râu
  nhi_lang_than: { x: 0.6, y: 0.6, zoom: 1.35 },   // búi tóc cao chiếm đỉnh mảnh đầu: hạ tâm xuống mặt, giữ vương miện bạc và mắt thứ ba
  bach_cot_tinh: { x: 0.58, y: 0.57, zoom: 1.25 }, // búi tóc trắng to chiếm nửa trên trái: dời tâm xuống mặt, giữ chóp vương miện xương
  hong_hai_nhi: { x: 0.6, y: 0.6, zoom: 1.3 },     // tóc đỏ dựng tua tủa chiếm nửa trên: hạ tâm xuống mặt, giữ chấm đỏ giữa trán và răng nanh
  nguu_ma_vuong: { x: 0.55, y: 0.6, zoom: 1.25 },  // hai sừng cong chiếm nửa trên mảnh đầu: hạ tâm xuống mặt trâu, giữ gốc sừng và khoen mũi
  thai_thuong_lao_quan: { x: 0.58, y: 0.52, zoom: 1.12 }, // ông già râu bạc: giữ búi tóc và mũ đồng nhỏ, mắt thâm quầng và trọn chòm râu
  khuong_tu_nha: { x: 0.58, y: 0.52, zoom: 1.12 }, // ông già râu bạc quay phải: giữ búi tóc cài trâm gỗ, mắt lim dim và trọn chòm râu
  ly_quy: { x: 0.62, y: 0.6, zoom: 1.25 },         // tóc xù chiếm nửa trái mảnh đầu: dời tâm sang mặt, giữ miệng gào và râu
  hoa_vinh: { x: 0.6, y: 0.6, zoom: 1.25 },        // đuôi ngựa dựng cao chiếm nửa trái: dời tâm xuống mặt, giữ trọn khăn vàng và mắt liếc
  tong_giang: { x: 0.6, y: 0.62, zoom: 1.3 },      // mũ quan vuông cao: hạ tâm xuống mặt, bỏ hai cánh mũ, giữ ria và chòm râu dê
  cong_ton_thang: { x: 0.58, y: 0.6, zoom: 1.25 }, // búi tóc trâm gỗ cao: hạ tâm xuống mặt, giữ ria rủ dài và chòm râu nhọn
  ton_nhi_nuong: { x: 0.6, y: 0.62, zoom: 1.3 },   // búi tóc cài đũa cao: hạ tâm xuống mặt, giữ tóc mái và nụ cười nhe răng
  co_dai_tau: { x: 0.58, y: 0.58, zoom: 1.2 },     // búi tóc sau gáy chiếm mép trái: dời tâm sang mặt, giữ khăn đỏ và hàm răng nghiến
  bach_long_ma: { x: 0.64, y: 0.6, zoom: 1.3 },    // bờm trắng chiếm nửa trái: dời tâm sang mặt ngựa, giữ tai, mũi to và môi bĩu
  dieu_thuyen: { x: 0.58, y: 0.6, zoom: 1.3 },    // búi tóc và hoa mẫu đơn chiếm nửa trên trái: hạ tâm xuống mặt, giữ mắt nháy và đóa hoa
  yen_thanh: { x: 0.62, y: 0.62, zoom: 1.35 },     // tóc đuôi ngựa dựng cao chiếm nửa trái: dời tâm xuống mặt, giữ hoa sau tai và nụ cười nhe răng
  lam_xung: { x: 0.62, y: 0.56, zoom: 1.12 },     // khăn chít đầu rộng: giữ mép khăn, mắt cau và bộ râu quai nón
  ngo_dung: { x: 0.6, y: 0.56, zoom: 1.15 },      // mũ vuông nho sĩ: giữ dải chàm trên mũ, mắt liếc, ria mép và chòm râu dê
  hoang_cai: { x: 0.62, y: 0.58, zoom: 1.18 },    // búi tóc bạc chiếm đỉnh mảnh đầu: hạ tâm xuống mặt, giữ khăn đỏ, băng gạc má và râu xồm
  tieu_kieu: { x: 0.58, y: 0.62, zoom: 1.35 },    // hai búi tóc chiếm nửa trên: hạ tâm xuống mặt cười, giữ đóa hoa trên búi
  kiem_khach_huong_noi: { x: 0.6, y: 0.6, zoom: 1.45 }, // nón lá rộng gấp rưỡi mặt: hạ tâm xuống mặt cúi, cắt hai mép nón, giữ chóp nón
  lao_dien_nui_sau: { x: 0.6, y: 0.55, zoom: 1.3 },   // bờm tóc trắng xù sang trái: dời tâm sang mặt, giữ mắt trợn, miệng gào và chòm râu
  bang_chu_an_xin: { x: 0.62, y: 0.59, zoom: 1.3 },  // tóc dựng và đuôi khăn bên trái: dời tâm sang mặt cười híp mắt, giữ khăn trán và râu lún phún
  ni_co_nga_mi: { x: 0.62, y: 0.58, zoom: 1.3 },     // mũ trùm trắng phồng bên trái: dời tâm sang mặt, giữ chấm hồng giữa trán và nụ cười
  cong_tu_si_tinh: { x: 0.6, y: 0.6, zoom: 1.3 },    // búi tóc và trâm ngọc chiếm đỉnh mảnh đầu: hạ tâm xuống mặt, giữ mắt ướt và má hồng
  tieu_luu_manh: { x: 0.6, y: 0.6, zoom: 1.3 },      // tóc dựng và khăn trán chiếm nửa trên: hạ tâm xuống mặt, giữ miếng dán má và nụ cười nhe răng
  linh_quang_cao_bien: { x: 0.56, y: 0.6, zoom: 1.3 }, // ba lính chung một đầu: mũ bảo hộ chiếm nửa trên, hạ tâm xuống mặt chán đời, giữ vành mũ và logo
  linh_quang_cao_loa: { x: 0.56, y: 0.6, zoom: 1.3 },
  linh_quang_cao_chot: { x: 0.56, y: 0.6, zoom: 1.3 },
  hoa_thuong_thieu_lam: { x: 0.58, y: 0.55, zoom: 1.15 }, // đầu trọc quay phải, mảnh đầu cắt sát: giữ trọn chín chấm giới và mặt cau có
  dao_si_vo_dang: { x: 0.62, y: 0.64, zoom: 1.15 },  // búi tóc trâm gỗ cao: hạ tâm xuống mặt, giữ trọn chòm râu dê và ria cong
  nu_hiep_lai_nhai: { x: 0.65, y: 0.62, zoom: 1.45 }, // đuôi ngựa xòe sang trái gần nửa mảnh đầu: dời tâm sang mặt, giữ nơ hồng và miệng nói
  tieu_su_mat_hang: { x: 0.62, y: 0.62, zoom: 1.25 }, // đuôi khăn buộc trán thò sang trái: dời tâm sang mặt, giữ khăn, quầng mắt và râu lởm chởm
  thich_khach_phong_bat: { x: 0.62, y: 0.66, zoom: 1.45 }, // đuôi ngựa cao chiếm nửa trên trái: hạ tâm xuống mặt, giữ mắt nháy và nụ cười
  tieu_nhi_rot_ruou: { x: 0.58, y: 0.55, zoom: 1.1 }, // mũ vải và khăn buộc trán: giữ trọn khăn, mắt và nụ cười chào hàng
  lang_lieu: { x: 0.6, y: 0.62, zoom: 1.3 },       // búi tóc vòng đồng cao: hạ tâm xuống mặt, giữ hạt cơm trên má
  luc_van_tien: { x: 0.6, y: 0.58, zoom: 1.25 },   // búi tóc cao: hạ tâm xuống mặt, giữ trọn khăn trắng và miệng nghiến
  coc_kien_troi: { x: 0.55, y: 0.45, zoom: 1.15 }, // đầu cóc mang cả họng kem tới ngực: nâng tâm lên mắt lồi, giữ mũ quan và miệng nghiến
  so_dua: { x: 0.6, y: 0.6, zoom: 1.25 },          // mũ sọ dừa chiếm nửa trên mảnh đầu: hạ tâm xuống mặt cười, giữ vành mũ xơ dừa
  thang_dem_nguoi: { x: 0.6, y: 0.58, zoom: 1.2 }, // đầu hói to: giữ kính tròn, bút chì giắt tai và nụ cười giả
  bot_dem_tim: { x: 0.5, y: 0.55, zoom: 1.15 },    // đầu điện thoại vuông: lấy trọn màn hình mặt, vết nứt góc và gốc ăng ten
  thach_sanh: { x: 0.57, y: 0.53, zoom: 1.22 },    // tóc rối chiếm mép trái: dời tâm sang mặt, giữ trọn khăn đỏ và nụ cười hiền
  tam: { x: 0.57, y: 0.58, zoom: 1.3 },            // búi tóc và hoa chiếm nửa trên trái: hạ tâm xuống mặt, giữ tóc mái và đóa hoa lấp ló
  son_tinh: { x: 0.6, y: 0.6, zoom: 1.3 },         // búi tóc và vương miện núi cao: hạ tâm xuống mặt, giữ chóp vương miện và chòm râu
  thuy_tinh: { x: 0.62, y: 0.6, zoom: 1.25 },      // đuôi ngựa xanh đen chiếm nửa trái: dời tâm sang mặt, giữ trọn mũ san hô và hoa tai ngọc
  trang_quynh: { x: 0.53, y: 0.56, zoom: 1.12 },   // ria cong chạm mép phải mảnh đầu: lùi tâm sang trái cho trọn ria, giữ khăn đen và chòm râu dê
  mai_an_tiem: { x: 0.58, y: 0.58, zoom: 1.25 },   // tóc rối và đuôi khăn chiếm nửa trái: dời tâm xuống mặt cười, giữ khăn xanh và bộ râu
  chot_rut: { x: 0.56, y: 0.52, zoom: 1.15 }       // mặt béo chiếm gần trọn mảnh đầu: giữ tóc chải ngược, kính râm và nụ cười đểu
};
const DEFAULT_FOCUS = { x: 0.5, y: 0.55, zoom: 1.2 };

const cache = new Map<string, HeadArt | null>();
const pending = new Map<string, Promise<HeadArt | null>>();
let manifest: Promise<Set<string>> | null = null;
let avatars: Promise<Set<string>> | null = null;

const idSet = (url: string) => fetch(url)
  .then(r => (r.ok ? r.json() : []))
  .then((ids: string[]) => new Set(ids))
  .catch(() => new Set<string>());

const loadManifest = () => (manifest ??= idSet(assetUrl('/rigs/manifest.json')));
const loadAvatars = () => (avatars ??= idSet(assetUrl('/ui/avatars/manifest.json')));

/** Tải trước ảnh để lần đầu hiện không bị nháy ô trống. */
const preloadImage = (url: string) =>
  new Promise<void>(res => { const im = new Image(); im.onload = im.onerror = () => res(); im.src = url; });

export function loadHeadArt(id: string): Promise<HeadArt | null> {
  // Quái mượn rig tướng (rigAlias.ts) thì lấy đầu của rig đó.
  const heroId = rigIdOf(id);
  if (cache.has(heroId)) return Promise.resolve(cache.get(heroId)!);
  let p = pending.get(heroId);
  if (!p) {
    p = Promise.all([loadAvatars(), loadManifest()]).then(async ([av, ids]) => {
      if (av.has(heroId)) {
        const url = assetUrl(`/ui/avatars/${heroId}.webp`);
        await preloadImage(url);
        return { avatar: true as const, url };
      }
      if (!ids.has(heroId)) return null;
      const base = `/rigs/${heroId}/`;
      const atlas = await fetch(assetUrl(base + 'atlas.json')).then(r => r.json());
      const f = atlas.frames?.head?.frame;
      if (!f) return null;
      const url = assetUrl(base + (atlas.meta?.image ?? 'atlas.webp'));
      await preloadImage(url);
      return { url, atlasW: atlas.meta.size.w, atlasH: atlas.meta.size.h, x: f.x, y: f.y, w: f.w, h: f.h };
    }).catch(() => null).then(a => { cache.set(heroId, a); pending.delete(heroId); return a; });
    pending.set(heroId, p);
  }
  return p;
}

/** Nạp sẵn chân dung cho một danh sách tướng, ví dụ đội hình trước khi vào trận. */
export const preloadPortraits = (ids: string[]) => Promise.all(ids.map(loadHeadArt));

export function useHeadArt(heroId: string) {
  const [art, setArt] = useState<HeadArt | null | undefined>(() => cache.get(rigIdOf(heroId)));
  useEffect(() => {
    let alive = true;
    if (!cache.has(rigIdOf(heroId))) setArt(undefined);
    else setArt(cache.get(rigIdOf(heroId)));
    void loadHeadArt(heroId).then(a => { if (alive) setArt(a); });
    return () => { alive = false; };
  }, [heroId]);
  return art;
}

/** Art đầu của skin (khóa id skin), chưa có thì của tướng gốc. key là khóa art đang dùng (truyền cho headStyle). */
export function useSkinHeadArt(heroId: string, skin?: string): { art: HeadArt | null | undefined; key: string } {
  const own = skin && skinDef(skin)?.heroId === heroId ? skin : undefined;
  const skinArt = useHeadArt(own ?? heroId);
  const baseArt = useHeadArt(heroId);
  if (!own) return { art: baseArt, key: heroId };
  // Đang chờ art skin thì chưa vẽ; skin không có art thì về gốc.
  if (skinArt === undefined) return { art: undefined, key: own };
  return skinArt ? { art: skinArt, key: own } : { art: baseArt, key: heroId };
}

/** Style cho lớp ảnh đầu, tính theo phần trăm nên không phụ thuộc kích thước ô. Dùng chung với chân dung người nói (story/Portrait.tsx). */
export function headStyle(a: HeadArt, heroId: string, flip: boolean): CSSProperties {
  if (a.avatar) {
    return {
      backgroundImage: `url(${a.url})`,
      backgroundSize: '100% 100%',
      inset: 0,
      transform: flip ? 'scaleX(-1)' : undefined
    };
  }
  const fo = FOCUS[rigIdOf(heroId)] ?? FOCUS[skinDef(heroId)?.heroId ?? ''] ?? DEFAULT_FOCUS;
  const k = fo.zoom / Math.max(a.w, a.h);
  const fx = flip ? 1 - fo.x : fo.x;
  return {
    backgroundImage: `url(${a.url})`,
    backgroundSize: `${(a.atlasW / a.w) * 100}% ${(a.atlasH / a.h) * 100}%`,
    backgroundPosition: `${(a.x / (a.atlasW - a.w)) * 100}% ${(a.y / (a.atlasH - a.h)) * 100}%`,
    width: `${a.w * k * 100}%`,
    height: `${a.h * k * 100}%`,
    left: `${50 - fx * a.w * k * 100}%`,
    top: `${50 - fo.y * a.h * k * 100}%`,
    transform: flip ? 'scaleX(-1)' : undefined
  };
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('');

/** Màu phe bản trầm cho Pixi (HeroIdle đọc thành số), cùng giá trị token --color-<phe> ở styles.css; factions.json giữ
 *  màu neon cho VFX trận. Phe lạ quay về muted. */
const FACTION_UI: Record<string, string> = { tamquoc: '#c8553a', giangho: '#5a87b5', luongson: '#5d9a5f', thanma: '#d4a23a', datviet: '#b65a96' };

export function factionHex(heroId: string) {
  const h = content.heroes[heroId];
  return (h && FACTION_UI[h.faction]) ?? '#9db0a8';
}

/** Màu phe cho giao diện: token var(--color-<phe>), phe lạ dùng var(--color-muted). */
export function factionColor(heroId: string) {
  const h = content.heroes[heroId];
  return h && FACTION_UI[h.faction] ? `var(--color-${h.faction})` : 'var(--color-muted)';
}

/**
 * Ô chân dung vuông. Kích thước lấy theo className (ví dụ "w-14"), luôn giữ tỷ lệ 1:1.
 * flip: lật mặt sang trái (phe địch).
 */
export function Portrait({ heroId, skin, className = 'w-14', flip = false, children, style }: {
  heroId: string; skin?: string; className?: string; flip?: boolean; children?: React.ReactNode; style?: CSSProperties;
}) {
  const { art, key } = useSkinHeadArt(heroId, skin);
  const h = content.heroes[heroId];
  return (
    <div className={`portrait aspect-square ${className}`} style={{ '--fc': factionColor(heroId), ...style } as CSSProperties} data-art={key !== heroId ? key : undefined}>
      {art
        ? <div className="portrait-img" style={headStyle(art, key, flip)} />
        : art === null && <div className="portrait-initials">{initials(h?.name ?? '?')}</div>}
      {children}
    </div>
  );
}
