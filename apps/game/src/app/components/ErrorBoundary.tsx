// Chặn lỗi render: một màn hỏng thì hiện hộp báo có lối ra thay vì trắng cả app (React 19 gỡ cả cây khi lỗi không ai bắt, trong
// vỏ native không có thanh địa chỉ để tải lại). Lỗi vẫn được báo về máy chủ qua onCaughtError ở main.tsx, ở đây không báo lần nữa.
//   <ErrorBoundary resetKey={screen} onHome={...}>  quanh các màn: đổi màn là thử dựng lại; nút Về Nhà và Tải lại.
//   <ErrorBoundary>                                  ở gốc (main.tsx): chỉ có nút Tải lại.
import { Component, type ReactNode } from 'react';
import { Button, Dialog } from './kit';

interface Props {
  children: ReactNode;
  /** Đổi giá trị này (tên màn) thì bỏ trạng thái lỗi và dựng lại phần con. */
  resetKey?: string;
  /** Có thì hiện nút Về Nhà. */
  onHome?: () => void;
}

interface State {
  failed: boolean;
  key?: string;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { failed: false, key: props.resetKey } : null;
  }

  private home = () => {
    this.props.onHome?.();
    this.setState({ failed: false });
  };

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="night-bg absolute inset-0 z-50 flex items-center justify-center p-5" data-testid="error-boundary">
        <Dialog
          title="Có lỗi xảy ra"
          className="w-full max-w-[360px]"
          actions={
            <>
              {this.props.onHome && <Button tone="dark" className="flex-1" onClick={this.home} data-testid="error-home">Về Nhà</Button>}
              <Button tone="ngoc" className="flex-1" onClick={() => location.reload()} data-testid="error-reload">Tải lại</Button>
            </>
          }
        >
          <p>Màn này gặp lỗi nên không hiện được. Tiến độ của bạn vẫn được giữ nguyên.</p>
        </Dialog>
      </div>
    );
  }
}
