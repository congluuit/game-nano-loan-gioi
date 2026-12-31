// Mã lỗi OAuth trả cho game (trường `code` của thân lỗi, hoặc oauth_error=<code> khi chuyển hướng về trang game).
// Danh sách và ý nghĩa ghi ở OAuthErrorCode trong @nxt/core net-account.ts.
import type { OAuthErrorCode } from '@nxt/core';

export class OAuthError extends Error {
  constructor(
    readonly code: OAuthErrorCode,
    message: string,
    readonly status: 400 | 401 | 403 | 404 | 409 | 502 = 400,
  ) {
    super(message);
  }
}

export const isOAuthError = (e: unknown): e is OAuthError => e instanceof OAuthError;
