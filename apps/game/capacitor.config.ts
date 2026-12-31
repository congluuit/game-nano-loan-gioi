/// <reference types="@capacitor/splash-screen" />
/// <reference types="@capacitor/status-bar" />
// Cấu hình vỏ native. Lệnh build, ký, iOS trên Mac
// Origin của trang game trong vỏ native (thêm vào ALLOWED_ORIGINS của API để gọi được /v1/*):
//   Android  https://localhost   (server.androidScheme 'https', hostname mặc định 'localhost')
//   iOS      capacitor://localhost (iosScheme mặc định)
// Bundle web là apps/game/dist (vite build). API lấy từ VITE_API_URL lúc build; để trống thì game chạy offline với save máy.
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'vn.nanoxeptran.game',
  appName: 'NANO Loạn Giới',
  webDir: 'dist',
  // Màu nền WebView trước khi trang vẽ: giấy sương của tông Sơn Thủy, trùng nền splash.
  backgroundColor: '#eef1ea',
  android: {
    // Bản debug mặc định cho Chrome DevTools (chrome://inspect) soi WebView, bản release tự tắt.
    allowMixedContent: false
  },
  ios: {
    contentInset: 'never',
    // Không cuộn, không bounce: game chiếm toàn màn hình.
    scrollEnabled: false
  },
  server: {
    androidScheme: 'https'
    // Trong lúc dev có thể trỏ thẳng vào Vite để hot reload trên máy thật (nhớ bỏ trước khi build bản phát hành):
    // url: 'http://192.168.x.x:5190', cleartext: true
  },
  plugins: {
    // Android: splash là lớp ảnh native của MainActivity (NxtSplash mục Splash) vì splash khởi động
    // của Android 12 trở lên chỉ cho icon trên nền màu. Tắt splash khởi động của plugin để màn hệ thống tắt ngay khi có khung
    // native đầu tiên. iOS: plugin giữ ảnh Splash (LaunchScreen) tới khi initNativeApp gọi SplashScreen.hide().
    SplashScreen: {
      launchShowDuration: 0,
      launchAutoHide: false,
      launchFadeOutDuration: 250,
      backgroundColor: '#eef1ea',
      showSpinner: false
    },
    StatusBar: {
      // Chữ sáng trên nền tối (Style.Dark). Game ẩn thanh trạng thái khi chạy (app-native.ts), kéo xuống mới hiện tạm.
      style: 'DARK',
      overlaysWebView: true
    },
    SystemBars: {
      // Tràn viền, game tự chừa vùng an toàn bằng env(safe-area-inset-*) (index.html có viewport-fit=cover).
      insetsHandling: 'css',
      style: 'DARK',
      initialViewportFitValueHint: 'cover'
    }
  }
};

export default config;
