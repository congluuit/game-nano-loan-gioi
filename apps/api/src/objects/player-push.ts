// Lịch thông báo đẩy của một người chơi. Logic lịch thuần ở push/plan.ts.
//   schedulePush (PlayerActor gọi sau mỗi lệnh thành công): ghi lần ra lệnh cuối, tính lần báo kế tiếp (treo máy đầy, công tác
//     về), đặt hoặc gỡ alarm của DO. Chỉ đọc D1 khi bộ nhớ đệm lựa chọn (push:cfg, 10 phút) đã cũ, nên lệnh thường không tốn D1.
//   onPushAlarm (PlayerActor.alarm): đọc lại lựa chọn từ D1, gửi việc tới hạn sớm nhất (một tin mỗi lần, các việc cùng loại đã tới
//     hạn gộp chung), lấy lượt maxPerDay ở D1 (dùng chung với cron toàn server), rồi đặt lần sau.
// Sổ nhớ ở storage KV của DO (push:memo); player-wipe xóa cùng mọi thứ khác.
import { dayKey, defaultContent } from '@nxt/core';
import type { PlayerState, PushPrefs } from '@nxt/core';
import { onlinePush, pushLine } from '@nxt/data';
import type { Env } from '../env';
import { markSent, nextAlarm, PERSONAL_KINDS, pruneMemo, pushCandidates, sendTime } from '../push/plan';
import type { PushDue, PushMemo } from '../push/plan';
import { sendPush } from '../push/send';
import type { SendDeps } from '../push/send';
import { getPrefs, takeQuota } from '../push/store';

export interface PushActorDeps {
  env: Env;
  storage: DurableObjectStorage;
  playerId: string;
  now: number;
  /** Chỉ test: fetch giả cho FCM, web push. */
  send?: SendDeps;
}

const MEMO_KEY = 'push:memo';
const CFG_KEY = 'push:cfg';
const CFG_TTL_MS = 10 * 60_000;
/** Alarm sớm hơn từng này vẫn coi là tới hạn (alarm của DO có thể chạy sớm vài mili giây). */
const SLACK_MS = 5_000;

interface PushCfg { prefs: PushPrefs; devices: number; at: number }

async function loadCfg(d: PushActorDeps, fresh: boolean): Promise<PushCfg> {
  if (!fresh) {
    const c = await d.storage.get<PushCfg>(CFG_KEY);
    // Chưa có thiết bị thì hỏi lại sau 1 phút (người chơi vừa bật thông báo sẽ có lịch ngay ở lệnh kế tiếp).
    const ttl = c && c.devices > 0 ? CFG_TTL_MS : 60_000;
    if (c && d.now - c.at < ttl && d.now >= c.at) return c;
  }
  const info = await getPrefs(d.env.DB, d.playerId);
  const c: PushCfg = { prefs: info.prefs, devices: info.devices, at: d.now };
  await d.storage.put(CFG_KEY, c);
  return c;
}

async function setAlarm(d: PushActorDeps, memo: PushMemo, at: number | null): Promise<PushMemo> {
  if (at === null) {
    if (memo.alarmAt != null || (await d.storage.getAlarm()) !== null) await d.storage.deleteAlarm();
    return { ...memo, alarmAt: null };
  }
  if (memo.alarmAt !== at || (await d.storage.getAlarm()) === null) await d.storage.setAlarm(at);
  return { ...memo, alarmAt: at };
}

// Lịch riêng gồm cả bốn loại mới (push/plan.ts PERSONAL_KINDS).
const anyPersonal = (p: PushPrefs) => PERSONAL_KINDS.some(k => p[k]);

/** passive: lệnh do người khác gây ra, không tính là người chơi đang chơi. */
export async function schedulePush(d: PushActorDeps, state: PlayerState, passive = false): Promise<void> {
  let memo: PushMemo = { ...((await d.storage.get<PushMemo>(MEMO_KEY)) ?? {}), ...(passive ? {} : { lastActive: d.now }) };
  const cfg = await loadCfg(d, false);
  if (cfg.devices > 0 && anyPersonal(cfg.prefs)) {
    memo = pruneMemo(memo, state);
    const cands = pushCandidates(state, defaultContent(), cfg.prefs, memo, d.now);
    memo = await setAlarm(d, memo, nextAlarm(cands, memo, defaultContent(), d.now));
  } else {
    memo = await setAlarm(d, memo, null);
  }
  await d.storage.put(MEMO_KEY, memo);
}

/** Một tin cho các việc cùng loại đã tới hạn. */
function messageOf(due: PushDue[], rot: number): { title: string; body: string } | null {
  const first = due[0]!;
  return pushLine(first.kind, rot, first.vars);
}

export async function onPushAlarm(d: PushActorDeps, state: PlayerState): Promise<void> {
  const content = defaultContent();
  let memo: PushMemo = pruneMemo({ ...((await d.storage.get<PushMemo>(MEMO_KEY)) ?? {}), alarmAt: null }, state);
  const cfg = await loadCfg(d, true);
  if (cfg.devices === 0 || !anyPersonal(cfg.prefs)) {
    await d.storage.put(MEMO_KEY, memo);
    return;
  }
  let cands = pushCandidates(state, content, cfg.prefs, memo, d.now);
  const due = cands.filter(c => c.at <= d.now + SLACK_MS);
  if (due.length && sendTime(due[0]!.at, memo, content, d.now) <= d.now + SLACK_MS) {
    const kind = due[0]!.kind;
    const group = due.filter(c => c.kind === kind);
    const day = dayKey(d.now, content.economy.daily);
    if (await takeQuota(d.env.DB, d.playerId, day, onlinePush.maxPerDay)) {
      const text = messageOf(group, memo.rot ?? 0);
      if (text) await sendPush(d.env, d.playerId, { kind, ...text }, { now: d.now, ...d.send });
      memo = markSent(memo, group, d.now);
    } else {
      memo = { ...memo, capDay: day };
    }
    cands = pushCandidates(state, content, cfg.prefs, memo, d.now);
  }
  memo = await setAlarm(d, memo, nextAlarm(cands, memo, content, d.now));
  await d.storage.put(MEMO_KEY, memo);
}
