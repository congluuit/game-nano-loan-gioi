// Khóa KV của nội dung game (packages/data). scripts/publish-content.ts ghi; routes/content.ts và content-live.ts (server dùng nội dung KV) đọc.
/** Chuỗi version hiện hành (băm nội dung). */
export const KV_CONTENT_VERSION = 'content:version';
/** Khóa bundle của một version. */
export const kvContentKey = (version: string): string => `content:${version}`;

/** JSON đầy đủ của một version: { version, publishedAt, schema, coldHash, files } (@nxt/core content-bundle.ts). */
export type { ContentBundle } from '@nxt/core';
