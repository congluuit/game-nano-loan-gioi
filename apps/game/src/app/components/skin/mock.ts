// Mock ?mockskin (đăng ký ở labs/registry.json, mở từ Admin): người chơi giả có đủ bốn tướng có skin để
// chụp Phòng Thay Đồ, tab Trang phục, ô skin ở Pass khi art skin chưa xong (các thành phần tự rơi về art gốc). Chỉ bản dev.
//   mockskin=1: Lữ Bố, Gia Cát Lượng, Na Tra, Thánh Gióng cấp 60 đủ sao Thức Tỉnh, Thánh Gióng đã Thức Tỉnh (có skin thức tỉnh),
//               có vật phẩm skin Lữ Bố Chú Rể và Na Tra Rước Đèn, Lữ Bố đang mặc Chú Rể; Gia Cát Lượng Ông Đồ chưa mua.
//   mockskin=all: như trên và có cả Ông Đồ, mỗi tướng mặc skin của mình.
//   mockskin=none: có bốn tướng, chưa skin nào, Thánh Gióng chưa Thức Tỉnh (đủ sao).
//   mockskin=unlock: như 1 nhưng Lữ Bố chưa mặc, và mở ngay màn mở skin mới của Lữ Bố Chú Rể ở màn Tướng (chụp màn).
// Ghi thẳng vào save đang chơi (useGame.setState, như panel dev), chạy một lần mỗi lần tải trang khi màn Tướng, chi tiết tướng,
// Nạp hay Pass mở lần đầu. Gọi useMockSkin() ở các màn đó.
import { useEffect, useState } from 'react';
import { useGame } from '../../store';
import { mockSkinState } from './mockState';

let done = false;
let unlockShown = false;

export function mockSkinMode(): string | null {
  if (!import.meta.env.DEV || typeof location === 'undefined') return null;
  const v = new URLSearchParams(location.search).get('mockskin');
  return v && v !== '0' ? v : null;
}

/** Áp mock một lần mỗi lần tải trang; trả id skin cần chiếu màn mở (mockskin=unlock) một lần, không thì null. */
export function useMockSkin(): string | null {
  const [unlock, setUnlock] = useState<string | null>(null);
  useEffect(() => {
    const mode = mockSkinMode();
    if (!mode) return;
    if (!done) {
      done = true;
      useGame.setState({ state: mockSkinState(useGame.getState().state, mode) });
    }
    if (mode === 'unlock' && !unlockShown) { unlockShown = true; setUnlock('lu_bo_chu_re'); }
  }, []);
  return unlock;
}
