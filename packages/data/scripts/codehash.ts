// In bản băm giftcode (codeHash của mail.ts) để ghi vào codes.json; mã gốc không bao giờ nằm trong JSON.
// Cách dùng: node scripts/run.mjs scripts/codehash.ts MA1 [MA2 ...] (chạy trong packages/data).
// Mã thử đang có trong codes.json:
//   NANOXEPTRAN   code_nanoxeptran   vĩnh viễn
//   CHAOMUNG2026 code_chaomung2026 hết hạn 05:00 giờ Việt Nam
//   HETHANROI code_hethanroi đã hết hạn, để thử báo lỗi hết hạn
import { codeHash, codesData, normalizeCode } from '../src/mail';

export function main(args: string[]): number {
  if (args.length === 0) {
    console.error('Thiếu mã, ví dụ: node scripts/run.mjs scripts/codehash.ts NANOXEPTRAN');
    return 1;
  }
  for (const raw of args) {
    const hash = codeHash(raw);
    const used = codesData.codes.find(c => c.hash === hash);
    console.log(`${normalizeCode(raw)}  ${hash}${used ? `  (đã có: ${used.id})` : ''}`);
  }
  return 0;
}
