// Rút gọn số lớn cho số bay trong trận. Dùng Nghìn, Triệu, Tỷ thay cho Vạn: người Việt đọc số
// theo nghìn hằng ngày, "Vạn" là đơn vị Hán Việt ít gặp, dễ đọc nhầm thành mười nghìn hay một nghìn.
// Dưới 10.000 giữ đủ chữ số (ngăn nghìn bằng dấu chấm), từ đó trở lên giữ 3 chữ số có nghĩa, phần thập phân dấu phẩy.

export interface SplitNumber { num: string; unit: string }

const UNITS: Array<[number, string]> = [[1e9, 'Tỷ'], [1e6, 'Triệu'], [1e3, 'Nghìn']];

function group(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Ba chữ số có nghĩa, bỏ số 0 thừa ở đuôi: 4.5 thành "4,5", 12.0 thành "12". */
function sig3(v: number): string {
  const d = v < 10 ? 2 : v < 100 ? 1 : 0;
  let s = v.toFixed(d);
  if (d > 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s.replace('.', ',');
}

/** Tách số thành phần số và đơn vị (đơn vị vẽ nhỏ hơn). Ghi vào out để khỏi tạo object mỗi lần. */
export function splitBattleNumber(n: number, out: SplitNumber = { num: '', unit: '' }): SplitNumber {
  const a = Math.abs(Math.round(n));
  const sign = n < 0 ? '-' : '';
  if (a < 10_000) { out.num = sign + group(a); out.unit = ''; return out; }
  let i = UNITS.findIndex(([base]) => a >= base);
  // Làm tròn có thể đẩy 999,6 Nghìn thành "1000 Nghìn": khi đó lên đơn vị lớn hơn.
  if (i > 0 && a / UNITS[i]![0] >= 999.5) i--;
  const [base, unit] = UNITS[i]!;
  out.num = sign + sig3(a / base); out.unit = unit;
  return out;
}

/** Bản một chuỗi, cho chỗ không cần vẽ đơn vị nhỏ: "45,2 Nghìn". */
export function fmtBattle(n: number): string {
  const s = splitBattleNumber(n);
  return s.unit ? `${s.num} ${s.unit}` : s.num;
}
