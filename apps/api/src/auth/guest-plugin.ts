// Plugin better-auth: tài khoản khách theo thiết bị ký. Khai bảng guest_device (deviceId -> userId, khóa công khai,
// ts lần ký cuối chống phát lại) và cột user.isGuest, cùng endpoint /guest/sign-in chỉ gọi từ server (auth.api).
// Người dùng khách là user thường của better-auth: liên kết Google, Apple, Zalo bằng bảng account vào
// đúng user.id này (linkSocial), nên playerId không đổi khi liên kết.
import type { BetterAuthPlugin, User } from 'better-auth';
import { APIError, createAuthEndpoint } from 'better-auth/api';
import { MAX_SKEW_MS, parseGuestBody, verifyGuest } from './device';

export interface GuestDevice {
  /** deviceId. */
  id: string;
  userId: string;
  publicKey: string;
  /** ts (ms) của lần đăng nhập ký gần nhất, lần sau phải lớn hơn. */
  lastTs: number;
  createdAt: Date;
  lastSeenAt: Date;
}

export interface GuestSignInResult {
  token: string;
  expiresAt: number;
  playerId: string;
  created: boolean;
}

/** Mã lỗi trả cho client (trường `code` của thân lỗi). */
export const GUEST_ERROR = {
  BAD_REQUEST: 'bad_request',
  CLOCK_SKEW: 'clock_skew',
  BAD_SIGNATURE: 'bad_signature',
  REPLAY: 'replay',
} as const;

const MODEL = 'guestDevice';

function fail(status: 'BAD_REQUEST' | 'UNAUTHORIZED', code: string, message: string, extra?: Record<string, unknown>): never {
  throw new APIError(status, { code, message, ...extra });
}

export const guestDevice = () =>
  ({
    id: 'nxt-guest-device',
    schema: {
      user: {
        fields: {
          isGuest: { type: 'boolean', required: false, defaultValue: false, input: false },
        },
      },
      guestDevice: {
        modelName: 'guest_device',
        fields: {
          userId: { type: 'string', required: true, references: { model: 'user', field: 'id', onDelete: 'cascade' }, index: true },
          publicKey: { type: 'string', required: true },
          lastTs: { type: 'number', required: true },
          createdAt: { type: 'date', required: true },
          lastSeenAt: { type: 'date', required: true },
        },
      },
    },
    endpoints: {
      guestSignIn: createAuthEndpoint('/guest/sign-in', { method: 'POST', metadata: { SERVER_ONLY: true } }, async ctx => {
        const body = parseGuestBody(ctx.body);
        if (!body) fail('BAD_REQUEST', GUEST_ERROR.BAD_REQUEST, 'Thân yêu cầu sai');
        const now = Date.now();
        if (Math.abs(now - body.ts) > MAX_SKEW_MS) {
          fail('UNAUTHORIZED', GUEST_ERROR.CLOCK_SKEW, 'Giờ máy lệch quá nhiều', { serverNow: now });
        }
        if (!(await verifyGuest(body))) fail('UNAUTHORIZED', GUEST_ERROR.BAD_SIGNATURE, 'Chữ ký sai');

        const { adapter, internalAdapter } = ctx.context;
        const where = [{ field: 'id', value: body.deviceId }];
        let device = await adapter.findOne<GuestDevice>({ model: MODEL, where });
        let user: User | null = null;
        if (device) {
          if (body.ts <= Number(device.lastTs)) {
            fail('UNAUTHORIZED', GUEST_ERROR.REPLAY, 'Chữ ký đã dùng', { serverNow: now });
          }
          user = await internalAdapter.findUserById(device.userId);
          if (!user) {
            // Người dùng đã bị xóa (xóa tài khoản): thiết bị coi như mới.
            await adapter.delete({ model: MODEL, where });
            device = null;
          }
        }

        let created = false;
        if (device && user) {
          await adapter.update({ model: MODEL, where, update: { lastTs: body.ts, lastSeenAt: new Date(now) } });
        } else {
          const fresh = await internalAdapter.createUser(
            {
              name: 'Khách',
              // better-auth bắt buộc email duy nhất; khách dùng địa chỉ giả không gửi được (RFC 6761).
              email: `guest-${crypto.randomUUID()}@guest.nxt.invalid`,
              emailVerified: false,
              isGuest: true,
            },
            { method: 'guest-device' },
          );
          try {
            await adapter.create({
              model: MODEL,
              forceAllowId: true,
              data: { id: body.deviceId, userId: fresh.id, publicKey: body.publicKey, lastTs: body.ts, createdAt: new Date(now), lastSeenAt: new Date(now) },
            });
            user = fresh;
            created = true;
          } catch (err) {
            // Hai yêu cầu đầu tiên cùng thiết bị chạy song song: bản kia đã ghi, dùng user của nó.
            await internalAdapter.deleteUser(fresh.id);
            const other = await adapter.findOne<GuestDevice>({ model: MODEL, where });
            user = other ? await internalAdapter.findUserById(other.userId) : null;
            if (!user) throw err;
          }
        }

        const session = await internalAdapter.createSession(user.id);
        const result: GuestSignInResult = { token: session.token, expiresAt: session.expiresAt.getTime(), playerId: user.id, created };
        return ctx.json(result);
      }),
    },
  }) satisfies BetterAuthPlugin;
