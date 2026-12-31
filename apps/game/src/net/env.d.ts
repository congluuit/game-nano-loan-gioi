interface ImportMetaEnv {
  /** URL gốc của apps/api (ví dụ https://nxt-api-staging.<tài khoản>.workers.dev). Trống là chơi offline. */
  readonly VITE_API_URL?: string;
}

/** Version nội dung đóng gói trong bản build (vite.config.ts). */
declare const __CONTENT_VERSION__: string;
