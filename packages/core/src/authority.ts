// Lệnh nào client không chạy trước (optimistic) mà chờ server trả kết quả.
// Lệnh có ngẫu nhiên (gacha, rương, rèn đồ) hoặc seed trận: chạy trước trên máy thì kết quả hiện ra rồi bị server thay,
// và lộ cách đoán trước. Có backend thì store.dispatchAsync gửi thẳng và chờ; offline vẫn chạy cục bộ như cũ.
// Lệnh ngoài nhóm vẫn chạy lạc quan: kết quả chỉ phụ thuộc state và giờ, server chạy lại ra cùng kết quả (lệch giờ thì state
// server thay lại, không ai thấy món đồ hay tướng "biến mất"). shop_refresh, expedition_refresh không vào nhóm: hàng mới dựng
// bằng hashSeed(createdAt, ngày, lượt làm mới), client và server ra y nhau.
import type { Command } from './commands';

export const SERVER_RESOLVED: ReadonlySet<Command['kind']> = new Set<Command['kind']>([
  // Quay ngẫu nhiên bằng ctx.rng, kết quả hiện ngay (tướng, món đồ, vật phẩm): chạy trước thì người chơi thấy một kết quả rồi
  // bị thay bằng kết quả khác của server.
  'gacha_pull', 'open_chest', 'forge', 'merge',
  // shop_buy: món trang bị trong cửa hàng sinh bằng rollEquip lúc mua.
  'shop_buy',
  // Treo máy: rơi trang bị, đá theo ctx.rng và số phút tính bằng giờ (nhảy giờ máy là ăn thêm), popup thưởng phải là của server.
  'claim_idle', 'quick_idle',
  // Thưởng quét, thắng phó bản và Tinh Anh có rơi ngẫu nhiên (drops, mảnh tướng).
  'dungeon_win', 'dungeon_sweep', 'elite_win', 'elite_sweep',
  // Seed trận: client biết seed trước thì đoán được trận. start_battle và các lệnh mở lượt cũ đều cấp seed; submit_battle chạy lại
  // sim ở server, chỉ server biết thắng thua có được nhận không.
  'start_battle', 'submit_battle', 'gate_start', 'boss_start', 'arena_fight',
  // Boss Sự Kiện chạy sim ở server và cộng máu chung; mốc máu chung chỉ server biết đã đạt.
  'event_boss_fight', 'event_boss_claim',
  // Dữ liệu chỉ server có: đối thủ đấu trường thật (ctx.ext.arena), mã quà tặng dùng một lần.
  'arena_refresh', 'redeem_code',
  // Lệnh bang cần dữ liệu GuildActor (ctx.ext.guild), chỉ server biết yêu cầu xin mảnh còn hiệu lực, bang còn tồn tại.
  'guild_contribute', 'guild_request', 'guild_donate',
  // Gửi Tim cần danh sách bạn ở D1 (ctx.ext.friends.friendIds); chạy trước trên máy (không có ext) thì đi nhánh bạn giả
  // offline và từ chối người thật. friend_heart_in là lệnh hệ thống (chỉ ctx.system), client không gửi.
  'friend_heart_send',
  // Dự đoán Giải Đỉnh Cao cần trận còn nhận ở SummitActor (ctx.ext.summit); offline luôn bị từ chối.
  'summit_predict',
  // Ấp Trứng Linh Thú ra mảnh ngẫu nhiên bằng ctx.rng.
  'pet_hatch',
  // tên lần đầu phải còn trống trong cụm, chỉ server biết (hook role giữ tên ở D1 roles, hai người đặt cùng lúc thì
  // người sau bị từ chối). Chờ server để màn Xưng danh báo lỗi tại chỗ và người chơi chọn tên khác.
  'name_start',
  // Rút chốt roll Phù Thường bằng ctx.rng; banner tân thủ quay bằng ctx.rng; kỹ năng bang cần cấp bang ở ctx.ext.guild.
  'pinpull_win', 'rookie_roll', 'guild_skill_up',
  // Càn quét Boss Bang cần ext.guild; Boss Sự Kiện và Đánh nhanh Đấu trường chạy sim ở server (chỗ trên bậc thang do server
  // xét); càn quét Săn Boss trừ máu chung. Chờ server để popup thưởng là của server.
  'guild_boss_sweep', 'event_boss_sweep', 'arena_quick', 'boss_sweep',
  // Cần lần online cuối của người được gọi (ctx.ext.comeback).
  'comeback_call',
  // Quẻ và hai lộc quay bằng ctx.rng.
  'fortune_draw',
  // Seed lượt rút bằng ctx.rng, đối thủ đầu tiên do server chọn (ctx.ext.duel).
  'duel_start', 'duel_pick',
  // Kết quả ô Sự Kiện Chữ quay bằng ctx.rng.
  'maze_event',
  // Số đề đang mở và id đề do server cấp (ctx.ext.ugc), server chạy lại lời giải.
  'ugc_puzzle_post',
  // Kiện hàng chốt ở server vì người khác giành được.
  'market_assign', 'market_collect', 'market_guard',
  // Chủ khu là bên quyết (ctx.ext.dorm).
  'dorm_water', 'dorm_stick',
  'loto_call', 'horse_roll', 'piece_open', 'piece_ask', 'piece_give', 'piece_take'
]);

export function serverResolved(kind: Command['kind']): boolean {
  return SERVER_RESOLVED.has(kind);
}
