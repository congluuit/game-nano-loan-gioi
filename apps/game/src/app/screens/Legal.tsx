// Màn Điều khoản (legal.css, components/legal/**): xem lại điều khoản dịch vụ và chính
// sách riêng tư từ Cài đặt (go('legal'), nút Về tròn ở đáy lùi về Cài đặt). Chưa đồng ý bản hiện hành thì màn này cũng có khung đồng ý.
// Cổng bắt buộc khi state.legal.version cũ là components/legal/LegalGate.tsx (gắn vào App.tsx).
// Văn bản bản rút gọn ở @nxt/data legalText (text/legal.vi.json), bản đầy đủ
import { useRef } from 'react';
import { legalText } from '@nxt/data';
import { Toast } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import type { ToastHandle } from '../components/ui';
import { LegalView } from '../components/legal/LegalView';

export function Legal() {
  const toast = useRef<ToastHandle>(null);
  return (
    // Khung màn con; chỉ mở từ Cài đặt nên Về quay lại Cài đặt.
    <ScreenShell testId="legal" title={legalText.ui['reviewTitle']!} backTo="settings" scroll={false}>
      <div className="lg-screen">
        <LegalView mode="review" onAccepted={() => toast.current?.show(legalText.ui['done'])} />
      </div>
      <Toast ref={toast} className="top-24" />
    </ScreenShell>
  );
}
