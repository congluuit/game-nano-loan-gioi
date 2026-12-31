// Bảng Việc hôm nay: một chạm làm hết việc tay hằng ngày rồi hiện một màn tổng kết thưởng. Mở ở
// sweep.json dailyVip (đề xuất VIP 4), khóa thì bấm icon chỉ báo "Mở ở VIP 4". Mỗi bước là một lệnh thường của core (server vẫn
// kiểm từng lệnh: VIP, vé, kỷ lục), bước nào không làm được thì ghi lý do và đi tiếp:
//   1. Nhận treo máy (claim_idle).
//   2. Càn quét mọi vé còn lại: Phó bản (bậc cao nhất đã thắng), Tinh Anh (ải 3 sao cuối cùng), Săn Boss, Giữ Cổng (độ khó cao
//      nhất có kỷ lục), Boss Bang, Boss Sự Kiện, Đánh nhanh Đấu trường (ghế gần nhất, tới hết vé, tối đa ARENA_MAX lượt).
//   3. Tặng Tim mọi bạn chưa tặng hôm nay.
//   4. Đóng góp bang mức sweep.json dailyContribute nếu hôm nay chưa góp mức đó.
// Lối vào: icon ở thanh bên màn Nhà (openDailyTasks), DailyTasksHost đặt một lần trong Home.
import { useEffect, useState } from 'react';
import {
  arenaView, activeEventsFor, bossView, defaultContent, dailyTasksLock, dungeonView, eliteView, eventBossHit, gateView, guildToday, sweepLock
} from '@nxt/core';
import type { Command, PlayerState } from '@nxt/core';
import { dungeonTextOf, ELITE_IDS, mergeReward, sweepData } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { gameNow, useGame } from '../store';
import { loadFriends, sentToday } from '../../net/friends';
import { Button, Modal, Panel, short } from './ui';
import { ItemIcon } from './ItemIcon';

/** Số lượt Đánh nhanh tối đa trong một lần bấm (mỗi lượt là hai lần gọi bậc thang ở server). */
const ARENA_MAX = 10;

interface StepRow { key: string; label: string; done: boolean; note: string }

let opener: (() => void) | null = null;
/** Mở bảng Việc hôm nay (icon màn Nhà gọi). */
export function openDailyTasks(): void { opener?.(); }

const st = (): PlayerState => useGame.getState().state;

async function send(cmd: Command): Promise<{ ok: true; reward: Reward; meta: Record<string, unknown> } | { ok: false; error: string }> {
  const r = await useGame.getState().dispatchAsync(cmd);
  return r.ok ? { ok: true, reward: r.result.reward, meta: (r.result.meta ?? {}) as Record<string, unknown> } : { ok: false, error: r.error };
}

/** Chạy hết các bước, gọi onStep sau mỗi bước để màn tổng kết hiện dần. */
async function runAll(onStep: (row: StepRow, reward: Reward) => void): Promise<void> {
  const c = defaultContent();
  const now = () => gameNow();
  const step = async (key: string, label: string, skip: string, cmd: Command | null) => {
    if (skip || !cmd) { onStep({ key, label, done: false, note: skip }, []); return; }
    const r = await send(cmd);
    onStep({ key, label, done: r.ok, note: r.ok ? '' : r.error }, r.ok ? r.reward : []);
  };

  // 1. Treo máy.
  await step('idle', 'Nhận treo máy', '', { kind: 'claim_idle' });

  // 2. Càn quét.
  for (const def of c.dungeons.dungeons) {
    const v = dungeonView(st(), def.id, { now: now(), content: c });
    if (!v || !v.unlocked) continue;
    const skip = sweepLock(st(), 'dungeon', c) || (v.topTier <= 0 ? 'Chưa thắng bậc nào' : v.tickets <= 0 ? 'Hết vé' : '');
    await step(`dungeon:${def.id}`, `Càn quét ${dungeonTextOf(def.id).name}`, skip, { kind: 'dungeon_sweep', dungeon: def.id, tier: v.topTier, count: v.tickets });
  }
  {
    const v = eliteView(st(), { now: now(), content: c });
    if (v.unlocked) {
      const stars = st().campaign.eliteStars;
      const id = [...ELITE_IDS].reverse().find(e => (stars[e] ?? 0) >= 3);
      const skip = sweepLock(st(), 'elite', c) || (!id ? 'Chưa có ải 3 sao' : v.tickets <= 0 ? 'Hết vé' : '');
      await step('elite', 'Càn quét Tinh Anh', skip, id ? { kind: 'elite_sweep', elite: id, count: v.tickets } : null);
    }
  }
  {
    const v = bossView(st(), { now: now(), content: c });
    if (v.unlocked) {
      const skip = sweepLock(st(), 'boss', c) || (v.best <= 0 ? 'Chưa có kỷ lục' : v.today.defeated ? 'Boss hôm nay đã gục' : v.tickets <= 0 ? 'Hết vé' : '');
      await step('boss', 'Càn quét Săn Boss', skip, { kind: 'boss_sweep', count: v.tickets });
    }
  }
  {
    const v = gateView(st(), { now: now(), content: c });
    if (v.unlocked) {
      const d = [...v.difficulties].reverse().find(x => x.open && x.best > 0);
      const skip = sweepLock(st(), 'gate', c) || (!d ? 'Chưa có kỷ lục' : v.tickets <= 0 ? 'Hết vé' : '');
      await step('gate', 'Càn quét Giữ Cổng', skip, d ? { kind: 'gate_sweep', difficulty: d.id, count: v.tickets } : null);
    }
  }
  if (st().guild.id) {
    const skip = sweepLock(st(), 'guild_boss', c) || ((st().guild.bossBest ?? 0) <= 0 ? 'Chưa có kỷ lục' : '');
    await step('guild_boss', 'Càn quét Boss Bang', skip, { kind: 'guild_boss_sweep' });
  }
  for (const r of activeEventsFor(st(), now(), c)) {
    if (!r.def.boss) continue;
    const p = st().events[r.def.id];
    const skip = sweepLock(st(), 'event_boss', c) || (!eventBossHit(p?.boss) || p?.run !== r.run ? 'Chưa đánh trúng lần nào' : '');
    await step(`event:${r.def.id}`, 'Càn quét Boss Sự Kiện', skip, { kind: 'event_boss_sweep', event: r.def.id });
  }
  {
    const v = arenaView(st(), { now: now(), content: c });
    if (v.unlocked) {
      const lock = sweepLock(st(), 'arena', c) || ((st().arena.wins ?? 0) < 1 ? 'Chưa thắng trận nào' : v.stale ? 'Nhận thưởng mùa trước đã' : v.multiRun?.resume ? 'Đang dở lượt ba trận' : '');
      if (lock || v.tickets <= 0) {
        onStep({ key: 'arena', label: 'Đánh nhanh Đấu trường', done: false, note: lock || 'Hết vé' }, []);
      } else {
        let wins = 0;
        let fights = 0;
        let note = '';
        const got: Reward = [];
        for (let i = 0; i < Math.min(ARENA_MAX, v.tickets); i++) {
          const r = await send({ kind: 'arena_quick', slot: 0 });
          if (!r.ok) { note = r.error; break; }
          fights++;
          if (r.meta['win'] === true) wins++;
          got.push(...r.reward);
        }
        onStep({ key: 'arena', label: `Đánh nhanh Đấu trường (${wins}/${fights} thắng)`, done: fights > 0, note }, got);
      }
    }
  }

  // 3. Tặng Tim.
  {
    const list = await loadFriends();
    if (!list.ok) onStep({ key: 'hearts', label: 'Tặng Tim', done: false, note: list.error }, []);
    else {
      const sent = sentToday(st(), now());
      const todo = list.data.friends.filter(f => !f.sentToday && !sent.includes(f.playerId));
      let n = 0;
      let note = todo.length === 0 ? 'Đã tặng hết hôm nay' : '';
      for (const f of todo) {
        const r = await send({ kind: 'friend_heart_send', to: f.playerId });
        if (!r.ok) { note = r.error; break; }
        n++;
      }
      onStep({ key: 'hearts', label: `Tặng Tim (${n} bạn)`, done: n > 0, note }, []);
    }
  }

  // 4. Đóng góp bang.
  if (st().guild.id) {
    const tier = sweepData.dailyContribute;
    const done = guildToday(st(), now(), c).contributed.includes(tier);
    await step('guild', 'Đóng góp bang', done ? 'Hôm nay đã góp' : '', { kind: 'guild_contribute', tier });
  }
}

/** Màn tổng kết: từng bước (xong hay lý do bỏ qua) và tổng thưởng. */
export function DailyTasksHost({ onLocked }: { onLocked: (line: string) => void }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<StepRow[]>([]);
  const [reward, setReward] = useState<Reward>([]);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    opener = () => {
      const lock = dailyTasksLock(st(), defaultContent());
      if (lock) { onLocked(`Việc hôm nay ${lock}`); return; }
      setRows([]);
      setReward([]);
      setOpen(true);
      setRunning(true);
      void runAll((row, got) => {
        setRows(rs => [...rs, row]);
        if (got.length) setReward(rw => mergeReward([...rw, ...got]));
      }).finally(() => setRunning(false));
    };
    return () => { opener = null; };
  }, [onLocked]);
  if (!open) return null;
  const done = rows.filter(r => r.done).length;
  return (
    <Modal onClose={() => { if (!running) setOpen(false); }} testId="daily-tasks">
      <Panel tone="gold" corners title="Việc hôm nay" className="px-4 pb-4">
        <div className="text-center text-[12px] font-bold text-muted">
          {running ? 'Đang làm từng việc' : `Xong ${done} việc, ${rows.length - done} việc bỏ qua`}
        </div>
        <ul className="mt-2 flex max-h-[44vh] flex-col gap-1 overflow-y-auto text-[12.5px]" data-testid="daily-tasks-rows">
          {rows.map(r => (
            <li key={r.key} className="flex items-baseline justify-between gap-2" data-testid={`daily-task-${r.key}`} data-done={r.done ? '1' : '0'}>
              <span className={r.done ? 'font-bold' : 'text-muted'}>{r.label}</span>
              <span className={`text-right text-[11.5px] ${r.done ? 'text-gold' : 'text-muted'}`}>{r.done ? 'Xong' : r.note}</span>
            </li>
          ))}
        </ul>
        {reward.length > 0 && (
          <div className="mt-2 flex flex-wrap justify-center gap-2" data-testid="daily-tasks-reward">
            {reward.filter(r => r.qty > 0).map(r => (
              <span key={r.item} className="inline-flex items-center gap-0.5"><ItemIcon item={r.item} qty={r.qty} size={28} /><b className="num text-[13px]">{short(r.qty)}</b></span>
            ))}
          </div>
        )}
        <div className="mt-3 flex justify-center">
          <Button tone="gold" disabled={running} onClick={() => setOpen(false)} data-testid="daily-tasks-close">{running ? 'Đang làm' : 'Xong'}</Button>
        </div>
      </Panel>
    </Modal>
  );
}
