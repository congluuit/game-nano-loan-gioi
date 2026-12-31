// Tiêu thụ hàng đợi PURCHASES. Mỗi tin là một PurchaseMessage: gọi grantPurchase, lỗi tạm
// thì retry (max_retries trong wrangler.toml), lỗi vĩnh viễn (gói sai, người chơi không có) thì ack và ghi nhật ký.
import type { Env, PurchaseMessage } from './env';
import { grantPurchase } from './purchases/grant';
import { refreshContent } from './content-live';
import { deadLetter } from './purchases/watch';

/** Hàng đợi chết của PURCHASES có tên kết thúc bằng hậu tố này (wrangler.toml dead_letter_queue, mọi môi trường). */
export const DLQ_SUFFIX = '-dlq';

export async function queue(batch: MessageBatch<PurchaseMessage>, env: Env, _ctx: ExecutionContext): Promise<void> {
  // Tin thử hết max_retries chuyển sang hàng đợi chết; worker này cũng tiêu thụ nó để báo động và giữ biên lai pending.
  if (batch.queue.endsWith(DLQ_SUFFIX)) {
    for (const m of batch.messages) {
      try {
        await deadLetter(env, m.body, m.attempts);
        m.ack();
      } catch (e) {
        console.error(`queue dlq: lỗi ghi ${m.body?.txId ?? ''}: ${e instanceof Error ? e.message : String(e)}`);
        m.retry();
      }
    }
    return;
  }
  // Nội dung theo KV: gói nạp (products.json) theo bản KV hiện hành.
  await refreshContent(env);
  for (const m of batch.messages) {
    try {
      const r = await grantPurchase(env, m.body);
      if (!r.ok) console.error(`queue: không cấp ${m.body.txId}: ${r.error ?? ''}`);
      m.ack();
    } catch (e) {
      console.error(`queue: lỗi ${m.body.txId}: ${e instanceof Error ? e.message : String(e)}`);
      m.retry();
    }
  }
}
