// Hook của: máu chung của boss thế giới quanh lệnh trận boss (DO WorldBoss, objects/WorldBoss.ts).
//   prepare: start_battle spec boss (mở lượt) và submit_battle của phiên boss (đọc state.battle.session): lấy máu chung của ngày
//            (WorldBoss.live) đưa vào ctx.ext.worldBoss, core reducers/boss.ts vào trận với máu chung. Lỗi thì không có ext,
//            core chạy bản offline (máu riêng).
//   publish: sau submit_battle phiên boss thành công: sát thương của lượt (boss.total tăng thêm, số của sim chạy lại) trừ vào
//            máu chung bằng WorldBoss.hit, rồi gửi tổng sát thương ngày của người đó lên bảng `boss:<ngày>` của SeasonLeaderboard.
//            Lượt nộp sau giờ đổi ngày (core chỉ trao thưởng lượt) không trừ máu: ngày đó đã sang instance khác.
//            Boss ngã lần đầu (justKilled) thì chính DO hẹn alarm gửi thư cho mọi người đã đánh trong ngày, hook không làm thêm.
// Chỉ nhóm lệnh trận do server xác thực mới chạm máu chung: boss_start, boss_submit gửi thẳng (khi STRICT_BATTLE tắt) chạy bản
// offline, không có ext và không trừ máu, để sát thương chưa chạy lại sim không lọt vào boss chung và bảng ngày.
// Boss và bảng `boss:<ngày>` là của cụm nhân vật (h.worldId).
import { bossPower, defaultContent } from '@nxt/core';
import type { CmdHook } from './types';
import { boardName, worldName } from '../../names';
import { worldBossDay, worldBossStub } from '../worldboss-ops';

export const worldBossHook: CmdHook = {
  name: 'worldboss',

  async prepare(cmd, state, h) {
    const open = cmd.kind === 'start_battle' && cmd.spec?.mode === 'boss';
    const session = state.battle?.session;
    const submit = cmd.kind === 'submit_battle' && session?.spec.mode === 'boss' && session.id === cmd.battleId;
    // Càn quét Săn Boss (boss_sweep) cũng vào với máu chung (sát thương theo kỷ lục đã qua sim ở server).
    const sweep = cmd.kind === 'boss_sweep';
    if (!open && !submit && !sweep) return undefined;
    // Lượt đang mở thuộc ngày của nó (nộp sát giờ đổi ngày vẫn hỏi đúng instance); mở lượt mới thì ngày hiện tại.
    const day = submit && state.boss.run ? state.boss.run.day : worldBossDay(h.now);
    return { worldBoss: await worldBossStub(h.env, day, h.worldId).live() };
  },

  async publish(cmd, before, after, _result, h) {
    const sweep = cmd.kind === 'boss_sweep';
    if (!sweep && (cmd.kind !== 'submit_battle' || before.battle?.session?.spec.mode !== 'boss')) return;
    // Lượt càn quét mở và đóng trong cùng lệnh, ngày của nhánh sau lệnh là ngày của các lượt.
    const run = sweep ? { day: after.boss.day, boss: after.boss.boss } : before.boss.run;
    if (!run || after.boss.run !== null) return;
    if (run.day !== worldBossDay(h.now)) return;
    const damage = after.boss.total - before.boss.total;
    if (!Number.isInteger(damage) || damage <= 0) return;
    const p = after.profile;
    const power = Math.round(bossPower(after, defaultContent()));
    const ref = sweep ? after.boss.maxHp : before.boss.day === run.day ? before.boss.maxHp : 0;
    const res = await worldBossStub(h.env, run.day, h.worldId).hit(h.playerId, p.name, damage, h.now, { ref, power, avatar: p.avatar, frame: p.frame });
    if (res.closed) return;
    if (res.justKilled) console.log(`worldboss ${run.day}: ${h.playerId} hạ boss ${run.boss}`);
    const board = h.env.BOARD.get(h.env.BOARD.idFromName(worldName(h.worldId, boardName('boss', run.day))));
    await board.submit({ playerId: h.playerId, name: p.name, avatar: p.avatar, frame: p.frame, score: res.damage, power, at: h.now });
  }
};
