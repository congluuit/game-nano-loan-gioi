package vn.nanoxeptran.game;

import android.app.Activity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;

/**
 * Splash ảnh toàn màn hình của Android.
 * Splash khởi động của Android 12 trở lên chỉ cho icon trên nền màu, nên màn hệ thống (icon trên nền giấy sương) chỉ hiện tới
 * khung native đầu tiên, sau đó lớp ảnh này (drawable/splash, tranh màn chào không chữ, cắt phủ kín) che WebView tới khi
 * apps/game/src/platform/app-native.ts gọi NxtSplash.hide() lúc game vẽ xong khung đầu. Quá MAX_MS thì tự ẩn.
 */
@CapacitorPlugin(name = "NxtSplash")
public class NxtSplashPlugin extends Plugin {

    private static final long MAX_MS = 15000;
    private static final int PAPER = 0xFFEEF1EA;
    private static WeakReference<View> overlay = new WeakReference<>(null);

    static void attach(Activity activity) {
        ViewGroup content = activity.findViewById(android.R.id.content);
        if (content == null) return;
        ImageView img = new ImageView(activity);
        img.setImageResource(R.drawable.splash);
        img.setScaleType(ImageView.ScaleType.CENTER_CROP);
        img.setBackgroundColor(PAPER);
        // Nuốt chạm trong lúc splash còn hiện.
        img.setClickable(true);
        img.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        content.addView(img, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        overlay = new WeakReference<>(img);
        img.postDelayed(() -> fade(img, 300), MAX_MS);
    }

    @PluginMethod
    public void hide(PluginCall call) {
        int ms = call.getInt("fadeMs", 280);
        getActivity().runOnUiThread(() -> {
            View v = overlay.get();
            if (v != null) fade(v, ms);
            call.resolve();
        });
    }

    private static void fade(View v, int ms) {
        if (v.getParent() == null || v.getTag() != null) return;
        v.setTag("hiding");
        v.animate().alpha(0f).setDuration(Math.max(0, ms)).withEndAction(() -> {
            ViewGroup parent = (ViewGroup) v.getParent();
            if (parent != null) parent.removeView(v);
        }).start();
    }
}
