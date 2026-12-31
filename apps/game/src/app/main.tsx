import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { registerPwa } from '../pwa';
import { initNativeApp, initWebBack } from '../platform/app-native';
import { App } from './App';
import { BootGate } from './components/Loading';
import { ErrorBoundary } from './components/ErrorBoundary';
import { audio, installUiSounds } from '../audio';
import { initErrorReporting, reportError } from '../net/errors';
import './styles.css';
import { installRipple } from './components/motion';

// Bắt lỗi client gửi về Worker (net/errors.ts), gọi trước mọi thứ để bắt cả lỗi lúc khởi động.
initErrorReporting();

// Service worker, bản mới có thông báo (src/pwa/). Không đăng ký trong vỏ native: SW trong WebView giữ bản cũ
// sau khi cập nhật APK.
if (!Capacitor.isNativePlatform()) registerPwa();
audio.init();
installUiSounds();
// Vệt mực loang khi chạm nút, lớp .motion-off theo Giảm chuyển động (components/motion).
installRipple();
// Ghép: màn tải chờ preloadBoot (assets/preload.ts) rồi mới dựng App; tải nhanh dưới 120 ms thì không hiện.
// Lỗi render React báo loại 'react'. ErrorBoundary (components/ErrorBoundary.tsx) ở gốc và quanh các màn hiện hộp
// báo có nút Tải lại; lỗi nó bắt đi qua onCaughtError. Giữ console.error như mặc định của React.
const reactError = (error: unknown, info: { componentStack?: string }) => {
  console.error(error, info.componentStack ?? '');
  reportError('react', error);
};
createRoot(document.getElementById('root')!, { onUncaughtError: reactError, onCaughtError: reactError }).render(
  <BootGate>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </BootGate>
);
// Vỏ native: splash, thanh trạng thái, nút Back, deep link. App báo khung đầu bằng markFirstFrame, chưa báo
// thì tự chờ #root có nội dung (màn tải). Trên web trả về ngay.
void initNativeApp();
// Phím Escape trên web lùi như nút Back Android (đóng popup, Tạm dừng trận, bấm Về). Vỏ native bỏ qua.
void initWebBack();
if (import.meta.env.DEV) {
  const q = new URLSearchParams(location.search).get('loadingdemo');
  if (q && q !== '0') void import('./components/loading/demo').then(m => m.mountLoadingDemo());
}
