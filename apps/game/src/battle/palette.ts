// Bảng màu Pixi của trận theo tông Sơn Thủy (token ở app/styles.css @theme). Pixi cần số 0xRRGGBB nên
// chép giá trị token ra đây; đổi token thì đổi cả hai chỗ. Tên bên phải mỗi dòng là biến CSS tương ứng.
// Màu của từng chiêu (thanma.ts, FxStage, custom/*) vẫn theo dữ liệu chiêu; bảng này cho chữ, băng, nhãn, viền, halo phe.

/** Token gốc (giữ đúng giá trị CSS). */
export const PAL = {
  // Đá mực: bề mặt tối
  outline: 0x0b1110,   // --color-outline: viền chữ, viền nét
  ink: 0x0e1413,       // --color-ink: nền băng, nền bảng
  night: 0x162020,     // --color-night
  panel: 0x1b2625,     // --color-panel
  panel2: 0x253331,    // --color-panel-2
  panel3: 0x32443f,    // --color-panel-3
  line: 0x4a5f59,      // --color-line
  // Giấy sương: bề mặt sáng
  paper: 0xeef1ea,     // --color-paper
  paper2: 0xdce4dc,    // --color-paper-2
  paper3: 0xb4c2b8,    // --color-paper-3
  inkbrown: 0x1c2826,  // --color-inkbrown: chữ tối trên giấy
  inkmuted: 0x566862,  // --color-inkmuted
  cream: 0xeef3ec,     // --color-cream: chữ ngà trên nền tối
  muted: 0x9db0a8,     // --color-muted
  // Điểm nhấn
  gold: 0xd8bb72,      // --color-gold: kim nhũ
  goldDeep: 0x8c7234,  // --color-gold-deep
  son: 0xc8402c,       // --color-son
  sonDeep: 0x84251a,   // --color-son-deep
  ngoc: 0x4fb394,      // --color-ngoc
  ngocDeep: 0x1d6150,  // --color-ngoc-deep
  man: 0x8f8bc0,       // --color-man: mận
  win: 0x6fb46a,       // --color-win
  lose: 0xd0503c       // --color-lose
} as const;

/**
 * Biến thể sáng hơn của token cho chữ bay (font trắng tô tint, viền outline). Chữ nằm trên nền trận sáng lẫn tối: viền mực
 * lo phần nền sáng, còn ruột chữ phải đủ sáng để tách khỏi viền và nền tối (tương phản với night từ 4,5 trở lên, xem
 * palette.test.ts). Mỗi dòng ghi token gốc.
 */
export const TEXT = {
  ngoc: 0x6fc9a9,      // ngọc sáng: hồi, đứng dậy, miễn
  son: 0xe0664e,       // son sáng: mất máu, lọt, đòn lớn
  gold: 0xe6cb84,      // kim nhũ: chí mạng, choáng
  goldPale: 0xf0e0b0,  // kim nhũ nhạt: tổng tuyệt kỹ
  man: 0xaaa6d8,       // mận sáng: khống chế, xấu (giảm nộ)
  mist: 0xbfd2d8,      // sương xám lam nhạt: khiên
  moss: 0x9fae5c,      // lục rêu trầm: độc
  paper: PAL.paper2    // giấy: giải trừ, chữ trung tính
} as const;

/** Màu phe: ta ngọc, địch son (halo, tô đơn vị triệu hồi, vòng chọn). */
export const SIDE = [TEXT.ngoc, TEXT.son] as const;

/** 0xRRGGBB sang chuỗi CSS '#rrggbb' cho TextStyle, canvas 2D. */
export const css = (c: number) => '#' + c.toString(16).padStart(6, '0');

/** Độ sáng tương đối (WCAG) của 0xRRGGBB. */
export function luminance(c: number) {
  const ch = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch((c >> 16) & 255) + 0.7152 * ch((c >> 8) & 255) + 0.0722 * ch(c & 255);
}

/** Tỉ lệ tương phản WCAG giữa hai màu. */
export function contrast(a: number, b: number) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
