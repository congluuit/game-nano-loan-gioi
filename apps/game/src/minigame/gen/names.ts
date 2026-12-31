// Tiêu đề và gợi ý cho màn sinh tự động. Tiêu đề kiểu quảng cáo láo, mỗi tiêu đề ghi kèm thứ màn phải có
// (gold, troop, lava, water, monster, boulder, re, pit) để không đặt "dung nham" cho màn không có dung nham.
import type { LevelDef } from '../types';

const TITLES: [string, string[]][] = [
  ['Vàng rơi đúng chỗ', ['gold']],
  ['Sếp nóng như dung nham', ['lava']],
  ['Rút một cái, giàu cả đời', ['gold']],
  ['Chín mươi chín phần trăm người chơi rút sai', []],
  ['Thần đồng rút chốt', []],
  ['Tướng đói vàng', ['gold']],
  ['Nước đâu dập lửa', ['water', 'lava']],
  ['Chốt này mới là chốt thật', []],
  ['Quảng cáo nói thật một lần', []],
  ['Vàng về tay ai', ['gold']],
  ['Dung nham không biết đùa', ['lava']],
  ['Chốt Rút đang đói bụng', ['monster']],
  ['Một tảng đá, hai cái lợi', ['boulder']],
  ['Đổ nước cho nguội', ['water', 'lava']],
  ['Đường vàng quanh co', ['gold', 're']],
  ['Đừng nghe quảng cáo', []],
  ['Rút chậm thôi, đừng vội', []],
  ['Ai bảo dễ', []],
  ['Nồi lẩu dung nham', ['lava']],
  ['Hố này sâu lắm', ['pit']],
  ['Mưa vàng giữa trưa', ['gold']],
  ['Chỉ một phần trăm qua được màn này', []],
  ['Kéo nhầm là toang', []],
  ['Chốt chéo lắm chiêu', ['re']],
  ['Đá lăn không mọc rêu', ['boulder']],
  ['Thử thách đầu óc thiên tài', []],
  ['Đồng xu bay về nhà', ['gold']],
  ['Lính về với tướng', ['troop']],
  ['Quân ta về đủ chưa', ['troop']],
  ['Hội nước và dung nham', ['water', 'lava']],
  ['Kho vàng bị khóa', ['gold']],
  ['Tầng trên tầng dưới', []],
  ['Vàng trên, lửa dưới', ['gold', 'lava']],
  ['Bẫy giữa đường', []],
  ['Thánh rút chốt', []],
  ['Không phải ai cũng thắng', []],
  ['Cái chốt định mệnh', []],
  ['Rút sai một li, đi một dặm', []],
  ['Quái đứng gác cửa', ['monster']],
  ['Lửa thử vàng', ['gold', 'lava']],
  ['Đi đường vòng cho lành', []],
  ['Dội nước trước, hốt vàng sau', ['gold', 'water', 'lava']],
  ['Đá rơi trúng đầu ai', ['boulder']],
  ['Tướng chờ vàng mỏi mắt', ['gold']],
  ['Mưa đá trên đầu Chốt Rút', ['boulder', 'monster']],
  ['Ba chốt một lòng', ['pins3']],
  ['Bốn chốt bốn số phận', ['pins4']],
  ['Màn này ai làm cũng sai', []],
  ['Hỏi bạn bè cũng không ra', []],
  ['Giải được là thiên tài', []],
  ['Vàng rơi tự do', ['gold']],
  ['Cửa sau của kho báu', []],
  ['Chốt Rút ăn không chừa ai', ['monster']],
  ['Đường tắt có bẫy', []],
  ['Lửa gần rơm', ['lava']],
  ['Kho báu dưới chân núi', ['gold']],
  ['Quân ta xuống núi', ['troop']],
  ['Rút chốt cứu đồng đội', ['troop']],
  ['Lính mới vào nghề', ['troop']],
  ['Nước chảy đá mòn', ['water']],
  ['Tảng đá biết điều', ['boulder']],
  ['Cầu trượt vàng', ['gold', 'doc']],
  ['Một bước lên tiên', []],
  ['Tướng ngồi không cũng giàu', ['gold']],
  ['Thả vàng đúng giờ', ['gold']],
  ['Hố đen ăn vàng', ['gold', 'pit']],
  ['Chốt Rút ngủ quên', ['monster']],
  ['Đố bạn qua màn', []],
  ['Thợ sửa ống nước', ['water']],
  ['Vàng không mọc trên cây', ['gold']],
  ['Bão vàng', ['gold']],
  ['Tầng hầm nguy hiểm', []],
  ['Lò rèn bỏ quên', ['lava']],
  ['Đáy nồi có vàng', ['gold']],
  ['Chốt ai nấy rút', []],
  ['Trùm cuối của quảng cáo', ['pins4']],
  ['Chơi thử là ghiền', []],
  ['Đường về nhà của vàng', ['gold']],
  ['Đi tắt gặp quái', ['monster']],
  ['Đổ nước dập lửa', ['water', 'lava']],
  ['Vàng hay là lửa', ['gold', 'lava']],
  ['Kẻ gác kho', ['monster']],
  ['Tỉnh táo mà rút', []],
  ['Chốt cuối cùng', []],
  ['Lính cứu hỏa bất đắc dĩ', ['water', 'lava']],
  ['Đội quân không sợ lửa', ['troop', 'lava']],
  ['Lính đi lạc', ['troop']],
  ['Ván cược của tướng', []],
  ['Rút liều ăn nhiều', []],
  ['Xem quảng cáo là biết', []],
  ['Tướng nhà giàu', ['gold']],
  ['Ngân hàng của tướng', ['gold']],
  ['Chốt nào cũng đẹp', []],
  ['Một nước đi hai nước', ['water']],
  ['Đừng để quái no', ['monster']],
  ['Đỉnh cao rút chốt', ['pins4']],
  ['Thả quân đúng lúc', ['troop']],
  ['Bữa trưa của Chốt Rút', ['monster']],
  ['Dốc trơn vàng lăn', ['doc']],
  ['Ba bước thành đại gia', ['pins3']],
  ['Dễ như ăn kẹo', ['pins2']],
  ['Hai chốt một số phận', ['pins2']],
  ['Hên xui không có ở đây', []],
  ['Rút đâu chắc đó', []]
];

function hintFor(lv: LevelDef, f: Set<string>, i: number): string {
  const goal = lv.goal.kind === 'troop' ? 'quân ta' : 'vàng';
  const opts: string[] = [];
  if (f.has('water') && f.has('lava')) opts.push('Nước gặp dung nham là hóa đá, dùng cho đúng lúc.', `Dập dung nham trước rồi mới tính chuyện ${goal}.`);
  if (f.has('boulder') && f.has('monster')) opts.push('Tảng đá rơi trúng Chốt Rút là hết đói.', 'Chốt Rút sợ nhất là đá rơi trúng đầu.');
  if (f.has('monster') && f.has('lava') && !f.has('boulder')) opts.push('Chốt Rút cũng sợ dung nham như ai.');
  if (f.has('re')) opts.push(`Chốt chéo đang dẫn ${goal} đi lạc đường.`, `Xem kỹ ${goal} sẽ trượt về phía nào.`);
  if (f.has('pit')) opts.push(`Hố bên kia nuốt ${goal} không trả lại.`);
  if (f.has('monster') && !opts.length) opts.push(`Chốt Rút ăn hết ${goal} nào lăn tới nó.`);
  if (f.has('lava') && !opts.length) opts.push(`${goal === 'vàng' ? 'Vàng' : 'Quân ta'} chạm dung nham là mất.`, 'Dung nham chạm tướng là thua ngay.');
  if (f.has('basin')) opts.push('Sàn chốt dưới phễu nên rút sau cùng.');
  if (!opts.length) opts.push('Nghĩ trước khi kéo, kéo rồi khỏi nghĩ.');
  return opts[i % opts.length]!;
}

const used = new Set<string>();

/** Đặt tiêu đề (không trùng) và gợi ý cho màn thứ i. Gọi theo thứ tự màn. */
export function nameLevel(i: number, lv: LevelDef, features: string[]) {
  const f = new Set(features);
  f.add(lv.goal.kind);
  f.add('pins' + lv.pins.length);
  // Ưu tiên tiêu đề hợp nội dung nhất (nhiều điều kiện khớp nhất), xoay vòng để không dồn hết vào đầu danh sách.
  let best: string | undefined, bestScore = -1;
  for (let k = 0; k < TITLES.length; k++) {
    const [t, need] = TITLES[(k + i * 7) % TITLES.length]!;
    if (used.has(t) || !need.every(n => f.has(n))) continue;
    if (need.length > bestScore) { best = t; bestScore = need.length; }
  }
  const title = best ?? `Màn số ${i + 1}`;
  used.add(title);
  return { title, hint: hintFor(lv, f, i) };
}
