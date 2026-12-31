// Dải toast chung cho lệnh bị từ chối mà màn không tự báo (app/cmdError.ts). Gắn một lần ở App, nằm trên mọi màn.
import { useEffect, useRef } from 'react';
import { onCmdError } from '../cmdError';
import { Toast } from './kit';
import type { ToastHandle } from './kit';

export function CmdErrorLayer() {
  const toast = useRef<ToastHandle>(null);
  // Lỗi có dạng "<lệnh>: <lý do>" thì chỉ hiện lý do.
  useEffect(() => onCmdError(text => toast.current?.show(text.replace(/^[a-z_]+:\s*/, ''), 2200)), []);
  return <Toast ref={toast} className="cmd-error-toast" />;
}
