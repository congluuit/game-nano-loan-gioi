// Chấm đỏ báo có việc nhận được. Đặt trong phần tử cha có `relative`. Cùng kiểu chấm Chiêu Mộ ở NavBar.
// Nguồn chấm (nhiệm vụ, thư, đăng nhập, chiêu mộ miễn phí) tính ở app/redDots.ts.
export function RedDot({ on = true, className = '-right-1 -top-1', testId }: { on?: boolean; className?: string; testId?: string }) {
  if (!on) return null;
  return <span className={`red-dot ${className}`} data-testid={testId} />;
}
