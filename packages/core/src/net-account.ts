// Kiểu dây của tài khoản liên kết, xóa tài khoản, chuyển save.
// auth-providers giữ phần Auth (route /v1/auth/*, apps/api auth/**), api-account giữ phần Account (routes/account.ts),
// save-migration giữ phần Import (routes/import.ts). Game gọi qua net/account.ts (account-link-ui) và net/import.ts (save-migration).
// Auth (route ở /v1/auth/*, Bearer chỉ khi ghi; mọi lỗi là JSON { error, code: OAuthErrorCode }):
//   GET  /v1/auth/providers                         -> ProvidersResponse  (provider web có đủ client id và secret trên env)
//   POST /v1/auth/oauth/start  OAuthStartBody       -> { url }   mở url ở cùng tab (location.assign); link cần Bearer,
//                                                      login gửi Bearer nếu có (để biết switched và gắn vào khách đang chơi)
//   GET|POST /v1/auth/oauth/callback/:provider      -> 302/303 về returnTo kèm ?oauth=<ticket>, lỗi thì ?oauth_error=<code>
//                                                      (Apple gọi bằng POST form_post). Ticket sống 2 phút.
//   POST /v1/auth/oauth/finish OAuthFinishBody      -> AuthFinishResponse  (gửi Bearer nếu có: phiên đó còn đúng người thì dùng lại)
//   POST /v1/auth/native/:provider NativeLoginBody -> AuthFinishResponse (id token từ SDK native google, apple)
//   POST /v1/auth/unlink UnlinkBody (Bearer)        -> { providers: LinkedProvider[] }  409 last_login nếu gỡ xong không còn
//                                                      đường đăng nhập (không provider nào và không thiết bị khách nào)
//   POST /v1/auth/logout (Bearer)                   -> { ok: true }   hủy phiên; game tạo phiên khách mới khi cần
// Account (Bearer):
//   GET  /v1/account                                -> AccountResponse
//   POST /v1/account/delete { confirm }             -> AccountResponse   hẹn xóa sau online/account.json deleteDays (7) ngày
//   POST /v1/account/delete/cancel                  -> AccountResponse
// Import (Bearer):
//   POST /v1/account/import  ImportBody             -> ImportResponse    một lần cho mỗi tài khoản, chỉ khi state server còn mới
//                                                      200 ok; 409 already_imported, server_has_progress; 400 invalid; 413
//                                                      too_large (online/account.json import.maxBytes); thân lỗi vẫn là ImportResponse
export type AuthProvider = 'google' | 'apple' | 'zalo';

export interface OAuthStartBody {
  provider: AuthProvider;
  /**
   * link: gắn provider vào tài khoản đang chơi (giữ playerId). login: đăng nhập tài khoản đã liên kết (thiết bị mới);
   * provider chưa gắn với ai thì gắn vào tài khoản đang chơi (nếu gửi Bearer) hoặc tạo tài khoản mới.
   */
  mode: 'link' | 'login';
  /** URL trang game để quay về (origin phải thuộc ALLOWED_ORIGINS). */
  returnTo: string;
}

export interface OAuthStartResponse {
  url: string;
}

export interface ProvidersResponse {
  providers: AuthProvider[];
}

export interface OAuthFinishBody {
  ticket: string;
  /** Chỉ khi lần finish trước trả conflict: true là đổi sang tài khoản đang giữ provider đó (switched true). */
  switch?: boolean;
}

export interface NativeLoginBody {
  idToken: string;
  /** nonce thô đã đưa cho SDK (claim có thể là chính nó hoặc SHA-256 hex của nó). */
  nonce?: string;
  mode: 'link' | 'login';
}

export interface UnlinkBody {
  provider: AuthProvider;
}

export interface LinkedProvider {
  provider: AuthProvider;
  email?: string;
  name?: string;
  linkedAt: number;
}

export interface AuthFinishResponse {
  token: string;
  expiresAt: number;
  playerId: string;
  providers: LinkedProvider[];
  /** Đã chuyển sang tài khoản khác với tài khoản đang chơi trước đó: thay phiên, tải lại state. */
  switched: boolean;
  /**
   * link mà tài khoản provider đã gắn với người chơi khác: không gắn, token vẫn là của tài khoản đang chơi. UI hỏi đổi sang
   * tài khoản đó (finish lại cùng ticket với switch true, trong 2 phút) hay giữ máy này (bỏ qua).
   */
  conflict?: { playerId: string; name: string; stage: number };
}

/**
 * Mã lỗi Auth. Chuyển hướng về game thì nằm ở oauth_error.
 * bad_request: thân sai. provider_disabled: provider chưa cấu hình. bad_return: returnTo không thuộc ALLOWED_ORIGINS.
 * unauthorized: thiếu hoặc sai Bearer. bad_state: state lạ, đã dùng hoặc quá 10 phút. denied: người dùng bấm hủy ở provider.
 * token_failed, bad_id_token, userinfo_failed, provider_error: provider từ chối hoặc lỗi mạng (thử lại).
 * not_linked: login bằng tài khoản provider chưa gắn với ai trong khi tài khoản đang chơi đã gắn tài khoản khác cùng
 * provider; unlink provider chưa gắn. provider_taken: link khi tài khoản đang chơi đã gắn tài khoản khác cùng provider.
 * last_login: unlink provider cuối khi không còn thiết bị khách nào. bad_ticket: ticket lạ, đã dùng hoặc quá hạn.
 */
export type OAuthErrorCode =
  | 'bad_request'
  | 'provider_disabled'
  | 'bad_return'
  | 'unauthorized'
  | 'bad_state'
  | 'denied'
  | 'token_failed'
  | 'bad_id_token'
  | 'userinfo_failed'
  | 'provider_error'
  | 'not_linked'
  | 'provider_taken'
  | 'last_login'
  | 'bad_ticket';

// Tên tài khoản và mật khẩu
// Route ở /v1/auth/password/* (apps/api auth/password.ts), gửi Bearer nếu có. Lỗi JSON { error, code: PasswordErrorCode }.
//   POST /v1/auth/password/register PasswordBody -> PasswordAuthResponse
//        Tài khoản đang chơi là khách (chưa gắn provider, chưa có tên tài khoản): gắn tên vào chính tài khoản đó (giữ tiến độ,
//        switched false, token giữ nguyên). Không phiên hoặc tài khoản đang chơi đã có cách đăng nhập: tạo tài khoản mới (switched).
//   POST /v1/auth/password/login PasswordBody    -> PasswordAuthResponse  phiên mới; sai tên hay mật khẩu đều 401 bad_credentials.
// Mỗi tài khoản có tối đa một tên. Tên lưu chữ thường, so không phân biệt hoa thường. Mật khẩu băm PBKDF2-SHA256 ở server.

export interface PasswordBody {
  username: string;
  password: string;
}

export interface PasswordAuthResponse {
  token: string;
  expiresAt: number;
  playerId: string;
  username: string;
  /** Khác tài khoản đang chơi (hoặc trước đó chưa có phiên): thay phiên, tải lại state. */
  switched: boolean;
}

export type PasswordErrorCode = 'bad_request' | 'bad_username' | 'bad_password' | 'username_taken' | 'bad_credentials';

export const USERNAME_MIN = 4;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 6;
export const PASSWORD_MAX = 72;

/** Tên tài khoản chuẩn: cắt khoảng trắng hai đầu, chữ thường. */
export function normalizeUsername(u: string): string {
  return u.trim().toLowerCase();
}

/** Lỗi của tên đã chuẩn hóa, null là hợp lệ: USERNAME_MIN đến USERNAME_MAX ký tự a-z, 0-9, gạch dưới, bắt đầu bằng chữ. */
export function usernameError(u: string): string | null {
  if (u.length < USERNAME_MIN || u.length > USERNAME_MAX) return `Tên tài khoản dài ${USERNAME_MIN} đến ${USERNAME_MAX} ký tự`;
  if (!/^[a-z][a-z0-9_]*$/.test(u)) return 'Tên tài khoản chỉ gồm chữ không dấu, số, gạch dưới và bắt đầu bằng chữ';
  return null;
}

export function passwordError(p: string): string | null {
  if (p.length < PASSWORD_MIN || p.length > PASSWORD_MAX) return `Mật khẩu dài ${PASSWORD_MIN} đến ${PASSWORD_MAX} ký tự`;
  return null;
}

export interface AccountResponse {
  playerId: string;
  isGuest: boolean;
  providers: LinkedProvider[];
  /** Tên tài khoản đăng nhập bằng mật khẩu, null là chưa đặt. */
  username?: string | null;
  createdAt: number;
  /** Lúc xóa thật (mili giây) nếu đã hẹn xóa, null là không. */
  deleteAt: number | null;
  /** Đã chuyển save local lên chưa (state.account.importedAt > 0). */
  imported: boolean;
  /** Năm sinh và bản điều khoản tài khoản đã khai (bảng user_legal); thiếu hay 0 là chưa khai. */
  birthYear?: number;
  legalVersion?: number;
  serverNow: number;
}

/**
 * Chữ xác nhận của POST /v1/account/delete: thân phải là { confirm: ACCOUNT_DELETE_CONFIRM } đúng nguyên văn, sai hay thiếu
 * thì 400 code 'confirm'. UI hỏi hai bước rồi mới gửi. Hẹn rồi mà gửi lại thì giữ nguyên hạn cũ (không lùi, không dời).
 * Trong thời gian chờ vẫn đăng nhập và chơi được bình thường; GET /v1/account trả deleteAt để UI hiện hạn và nút hủy.
 * Tới hạn, cron 05:00 xóa thật: state trên server (PlayerActor), tài khoản, phiên, liên kết Google, Apple, Zalo, thiết bị khách.
 */
export const ACCOUNT_DELETE_CONFIRM = 'delete';

export interface AccountDeleteBody {
  confirm: typeof ACCOUNT_DELETE_CONFIRM;
}

export interface ImportBody {
  /**
   * Save local nguyên dạng: PlayerState mọi phiên bản migrate nhận, hoặc cả gói zustand persist 'nxt-save' của game
   * ({ state: { state, .. }, version }, kể cả v1); checkImport tự mở gói.
   */
  save: unknown;
  /** Lúc lưu (game gửi lúc chụp bản save máy), mili giây. Chỉ kiểm là số. */
  savedAt: number;
}

/**
 * ok: flags là cờ kiểm tra hợp lý (cap:*, drop:*, xem đầu import.ts), hash là stateHash của state server sau khi chuyển (game
 * tải lại state qua sync). ok false không đổi gì trên server.
 */
export type ImportResponse =
  | { ok: true; flags: string[]; hash: string }
  | { ok: false; error: string; code: 'already_imported' | 'server_has_progress' | 'invalid' | 'too_large' };
