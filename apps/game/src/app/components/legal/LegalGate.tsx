// Cổng Điều khoản bắt buộc. Phủ kín khung game, không có nút Về: chưa đồng ý bản hiện hành thì
// không chơi được. App quyết định lúc hiện, gợi ý trong App.tsx:
//   {legalNeedsAccept(state, defaultContent()) && screen !== 'title' && <LegalGate />}
// đặt sau TutorialHost, TutorialGuide (z-50 đè lên tutorial và popup). Đồng ý xong thì state.legal.version bằng bản hiện hành,
// điều kiện trên tắt và cổng tự đóng.
import { legalText } from '@nxt/data';
import { LegalView } from './LegalView';

export function LegalGate({ onAccepted }: { onAccepted?: () => void }) {
  return (
    <div className="night-bg lg-gate" role="dialog" aria-modal="true" aria-label={legalText.ui['gateTitle']} data-testid="legal-gate">
      <h1 className="title-brush safe-top lg-gate-title">{legalText.ui['gateTitle']}</h1>
      <LegalView mode="gate" onAccepted={onAccepted} />
    </div>
  );
}
