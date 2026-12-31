// Phiên bản luật trận. Server chạy lại sim để xác thực trận người chơi nộp, nên client (nhất là bản app cài từ cửa hàng, gói sẵn
// bản web cũ) chạy luật khác server thì mọi trận bị từ chối. Client gửi số này lúc start_battle, server thấy khác thì từ chối
// ngay (trước khi trừ vé) bằng mã sim_outdated và client báo người chơi cập nhật.
// Luật tăng số: mỗi khi dấu vân tay trận ở packages/data/test/snapshot.test.ts đổi (đổi luật có chủ đích, đổi phép tính, đổi
// dữ liệu 12 tướng gốc mà sim dùng) thì tăng SIM_VERSION thêm 1 và ghi cặp (số mới, dấu vân tay mới) vào test đó. Test giữ hai
// số cạnh nhau nên không thể đổi cái này mà quên cái kia. Đổi dữ liệu tướng, ải mà luật trận không đổi thì không cần tăng.
// 1: mọi bản trước (chưa gửi số).
// 2, Math.hypot đổi sang Math.sqrt, Math.pow ở defK đổi sang powDet (cùng bit giữa V8 và JavaScriptCore).
// 3, thưởng phe (đội có TeamInput.synergy): đủ 3, 4, 5 tướng cùng phe (không tính quái) cộng chỉ số theo faction_synergy.json, đội không
//    phe nào đủ 3 nhận Liên Quân theo số phe; BattleLog.sides có synergies.
export const SIM_VERSION = 3;
