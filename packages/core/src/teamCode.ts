// Mã Trận: cả đội trong 20 ký tự để dán vào chat. Trận pháp suy từ ô nên không ghi.
// NX, 1 ký tự phiên bản, 15 ký tự thân (5 lần 10 bit số tướng và 4 bit ô, rồi 5 bit Linh Thú), 2 ký tự kiểm.
import { GRID_CELLS, MAX_ON_FIELD } from '@nxt/sim';
import type { Slot } from './state';

/** Số của tướng trong mã là vị trí ở đây cộng 1. Chỉ thêm vào cuối: đổi chỗ hay xóa là hỏng mọi mã đã chia sẻ. */
export const TEAM_CODE_HEROES: readonly string[] = [
  'gia_cat_luong', 'tao_thao', 'lu_bo', 'luu_bi', 'chu_du', 'quan_vu', 'tu_ma_y', 'truong_phi', 'trieu_van', 'dieu_thuyen',
  'hoa_da', 'hua_chu', 'hoang_cai', 'tieu_kieu', 'truong_lieu', 'luc_ton', 'ma_toc', 'duong_tang', 'tru_bat_gioi',
  'ton_ngo_khong', 'na_tra', 'nhi_lang_than', 'bach_cot_tinh', 'khuong_tu_nha', 'hong_hai_nhi', 'nguu_ma_vuong',
  'thai_thuong_lao_quan', 'sa_tang', 'tho_dia', 'bach_long_ma', 'dat_ky', 'luc_nhi_mi_hau', 'thiet_phien_cong_chua',
  'tieu_yeu_tuan_nui', 'hang_nga', 'than_cong_bao', 'thai_bach_kim_tinh', 'vo_tong', 'lo_tri_tham', 'lam_xung', 'ngo_dung',
  'yen_thanh', 'ly_quy', 'hoa_vinh', 'tong_giang', 'cong_ton_thang', 'thoi_thien', 'ton_nhi_nuong', 'co_dai_tau',
  'lu_tuan_nghia', 'doi_tong', 'ho_tam_nuong', 'an_dao_toan', 'truong_thanh', 'nguy_quan_tu', 'kiem_khach_huong_noi',
  'lao_dien_nui_sau', 'bang_chu_an_xin', 'ni_co_nga_mi', 'cong_tu_si_tinh', 'tieu_luu_manh', 'hoa_thuong_thieu_lam',
  'dao_si_vo_dang', 'nu_hiep_lai_nhai', 'tieu_su_mat_hang', 'tieu_nhi_rot_ruou', 'thich_khach_phong_bat', 'kiem_thanh_ve_huu',
  'giao_chu_livestream', 'lang_bam_giang_ho', 'mon_do_gac_cong', 'dai_hiep_doi_no', 'chu_cuoi', 'thanh_giong', 'thach_sanh',
  'tam', 'son_tinh', 'thuy_tinh', 'trang_quynh', 'mai_an_tiem', 'lang_lieu', 'luc_van_tien', 'coc_kien_troi', 'so_dua',
  'lac_long_quan', 'au_co', 'anh_khoai', 'ly_thong', 'thang_bom', 'ong_tao'
];
/** Cùng luật chỉ thêm vào cuối. */
export const TEAM_CODE_PETS: readonly string[] = ['ho_bao', 'than_dieu', 'coc_vang', 'hao_thien_khuyen', 'kim_quy'];

export const TEAM_CODE_LENGTH = 20;
const PREFIX = 'NX';
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VERSION = 1;
const UNITS = 5;
const BODY = 15;

export interface TeamCode { slots: Slot[]; petId?: string }

export type TeamCodeResult = { ok: true; team: TeamCode } | { ok: false; error: string };

export const TEAM_CODE_ERRORS = {
  none: 'Không thấy Mã Trận trong chữ vừa dán. Mã có 20 ký tự, mở đầu bằng NX.',
  broken: 'Mã Trận này thiếu hoặc sai ký tự. Nhờ người gửi chép lại giúp.',
  newer: 'Mã Trận này từ bản game mới hơn. Cập nhật game rồi dán lại nhé.'
} as const;

function checksum(s: string): string {
  let h = 7;
  for (const c of s) h = (h * 37 + ABC.indexOf(c) + 1) % 1021;
  return ABC[h >> 5]! + ABC[h & 31]!;
}

const push = (bits: number[], value: number, width: number) => {
  for (let i = width - 1; i >= 0; i--) bits.push((value >> i) & 1);
};

/** Mã của đội; null khi đội trống hoặc có đơn vị ngoài bảng số (quái). */
export function encodeTeam(slots: readonly Slot[], petId?: string | null): string | null {
  if (slots.length === 0 || slots.length > UNITS) return null;
  const bits: number[] = [];
  for (const s of [...slots].sort((a, b) => a.cell - b.cell)) {
    const n = TEAM_CODE_HEROES.indexOf(s.heroId) + 1;
    if (n === 0 || !Number.isInteger(s.cell) || s.cell < 0 || s.cell >= GRID_CELLS) return null;
    push(bits, n, 10);
    push(bits, s.cell, 4);
  }
  while (bits.length < UNITS * 14) bits.push(0);
  push(bits, petId ? TEAM_CODE_PETS.indexOf(petId) + 1 : 0, 5);
  let body = PREFIX + ABC[VERSION - 1]!;
  for (let i = 0; i < bits.length; i += 5) body += ABC[parseInt(bits.slice(i, i + 5).join(''), 2)]!;
  return body + checksum(body);
}

function decodeAt(code: string): TeamCodeResult {
  const version = ABC.indexOf(code[PREFIX.length] ?? '') + 1;
  if (version > VERSION) return { ok: false, error: TEAM_CODE_ERRORS.newer };
  const broken = { ok: false, error: TEAM_CODE_ERRORS.broken } as const;
  if (version !== VERSION || code.length < TEAM_CODE_LENGTH || checksum(code.slice(0, -2)) !== code.slice(-2)) return broken;
  const bits = [...code.slice(PREFIX.length + 1, PREFIX.length + 1 + BODY)].map(c => ABC.indexOf(c).toString(2).padStart(5, '0')).join('');
  const read = (at: number, width: number) => parseInt(bits.slice(at, at + width), 2);
  const slots: Slot[] = [];
  for (let i = 0; i < UNITS; i++) {
    const n = read(i * 14, 10);
    const cell = read(i * 14 + 10, 4);
    if (n === 0) continue;
    const heroId = TEAM_CODE_HEROES[n - 1];
    if (!heroId) return { ok: false, error: TEAM_CODE_ERRORS.newer };
    if (cell >= GRID_CELLS || slots.some(s => s.cell === cell || s.heroId === heroId)) return broken;
    slots.push({ heroId, cell });
  }
  if (slots.length === 0 || slots.length > MAX_ON_FIELD) return broken;
  const pet = TEAM_CODE_PETS[read(UNITS * 14, 5) - 1];
  return { ok: true, team: { slots, ...(pet ? { petId: pet } : {}) } };
}

/** Mọi mã đọc được trong đoạn chữ, tối đa max (chép ba đội là ba mã nối nhau). */
export function decodeTeams(text: string, max: number): TeamCode[] {
  const clean = String(text ?? '').slice(0, 2000).toUpperCase().replace(/[\s-]+/g, '');
  const out: TeamCode[] = [];
  for (let at = clean.indexOf(PREFIX); at >= 0 && out.length < max;) {
    const r = decodeAt(clean.slice(at, at + TEAM_CODE_LENGTH));
    if (r.ok) out.push(r.team);
    at = clean.indexOf(PREFIX, at + (r.ok ? TEAM_CODE_LENGTH : 1));
  }
  return out;
}

/** Đọc mã trong đoạn chữ bất kỳ (cả câu chat dán nguyên, chữ thường, có dấu cách hay gạch nối). */
export function decodeTeam(text: string): TeamCodeResult {
  const clean = String(text ?? '').slice(0, 2000).toUpperCase().replace(/[\s-]+/g, '');
  let first: TeamCodeResult | null = null;
  for (let at = clean.indexOf(PREFIX); at >= 0; at = clean.indexOf(PREFIX, at + 1)) {
    const code = /^[A-HJ-NP-Z2-9]*/.exec(clean.slice(at, at + TEAM_CODE_LENGTH))![0];
    const r = decodeAt(code);
    if (r.ok) return r;
    first ??= r;
  }
  return first ?? { ok: false, error: TEAM_CODE_ERRORS.none };
}
