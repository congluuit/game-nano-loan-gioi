// Lỗi thống nhất: mọi lỗi trả JSON { error } với mã HTTP. Route ném ApiError hoặc HTTPException của Hono.
import { HTTPException } from 'hono/http-exception';
import type { Context, ErrorHandler, NotFoundHandler } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { AppEnv } from '../env';

export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    message: string
  ) {
    super(message);
  }
}

export const errorJson = (c: Context, status: ContentfulStatusCode, error: string) => c.json({ error }, status);

export const onError: ErrorHandler<AppEnv> = (err, c) => {
  if (err instanceof ApiError) return errorJson(c, err.status, err.message);
  if (err instanceof HTTPException) return errorJson(c, err.status as ContentfulStatusCode, err.message || 'Lỗi yêu cầu');
  console.error('api lỗi', err);
  return errorJson(c, 500, 'Lỗi máy chủ');
};

export const onNotFound: NotFoundHandler<AppEnv> = c => errorJson(c, 404, 'Không có route này');
