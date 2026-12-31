package vn.nanoxeptran.game;

import android.os.Bundle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

/**
 * Vỏ native của NANO Loạn Giới.
 * Game toàn màn hình dọc: ẩn thanh trạng thái (kéo từ mép trên thì hiện tạm rồi tự ẩn), giữ thanh điều hướng để nút và cử
 * chỉ Back dùng được. Phủ ảnh splash toàn màn hình tới khi trang game báo đã vẽ (NxtSplashPlugin.hide).
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(NxtSplashPlugin.class);
        super.onCreate(savedInstanceState);
        hideStatusBar();
        // Plugin SystemBars của Capacitor hiện lại các thanh lúc khởi tạo (đăng việc lên luồng chính): ẩn lại sau nó.
        getWindow().getDecorView().post(this::hideStatusBar);
        NxtSplashPlugin.attach(this);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // Quay lại từ app khác, đóng hộp thoại hệ thống, kéo rèm thông báo: ẩn lại thanh trạng thái.
        if (hasFocus) hideStatusBar();
    }

    private void hideStatusBar() {
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.statusBars());
    }
}
