// Mọi lời gọi ra ngoài của OAuth (endpoint token, userinfo, JWKS) đi qua oauthFetch để test thay bằng fetch giả
// (test/oauth-worker.ts gọi setOAuthFetch lúc nạp module). Bản thật là fetch toàn cục của Worker.

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

let impl: FetchFn = (input, init) => fetch(input, init);

export function oauthFetch(input: string, init?: RequestInit): Promise<Response> {
  return impl(input, init);
}

/** Chỉ test dùng. Gọi không đối số để trả về fetch thật. */
export function setOAuthFetch(fn?: FetchFn): void {
  impl = fn ?? ((input, init) => fetch(input, init));
}

/** Đọc JSON của phản hồi, hỏng thì trả null (endpoint lạ trả HTML khi lỗi). */
export async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const v: unknown = await res.json();
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
