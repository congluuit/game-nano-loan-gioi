// Hợp Kích: một tướng tung tuyệt kỹ mà người cùng cặp đủ điều kiện thì cả hai cùng tung.
// Quy ước (client và test dựa vào đây):
//   - Chỉ chạy cho phe có TeamInput.combo và khi Content.combos có cặp. Không gọi rng để quyết định, nên đội tắt cờ (hoặc không
//     đủ cặp) ra trận y hệt trước đây.
//   - Người mở là người tới lượt tung tuyệt kỹ (tự động hay theo lệnh). Người kia: cùng phe, còn sống, không phải đơn vị tạm,
//     có tuyệt kỹ, nộ từ rules.partnerRage, không choáng, câm lặng, mê hoặc, không bị luật khóa tuyệt kỹ, không đang bị hất hay
//     lướt (motion), không đang ngồi chờ (busyUntil), không đang tung tuyệt kỹ hay chiêu Siêu Việt. Đòn thường đang lấy đà bị hủy.
//   - Cặp chồng: lấy cặp đầu tiên theo thứ tự dữ liệu còn lượt (rules.maxPerBattle mỗi cặp mỗi phe) và có người kia đủ điều kiện.
//   - Hai tuyệt kỹ (bản theo sao, đã sửa theo skillMod) bắt đầu cùng lúc lên mục tiêu của người mở, mỗi người chạm theo cast của
//     chiêu mình. Sát thương qua dealDamage của hai tuyệt kỹ nhân mult (gồm chainDamage, detonateBrands, chiêu chép copyLastUlt);
//     hồi máu, khiên, thiêu độc không nhân. Hai người không chia nộ duyên cho nhau trong lần này (resonate bỏ qua người kia).
//   - Phần chạm sau cùng (hoặc phần còn lại khi phần kia mất) xong thì người mở, nếu còn sống, tung extra: runEffects như đòn
//     thường (không hất mặc định, không ultPower, không nhân mult), phát impact skill là id cặp, ult false, combo là id cặp.
import type { ComboDef, Hit } from '../types';
import type { Battle } from './core';
import type { ComboRun, SimUnit } from './state';
import { runEffects } from './effects';
import { statusBlocksAction, statusBlocksUlt } from './status';
import { ultLocked } from './modifiers';

/** Khóa trong SimUnit.mem: hệ số Hợp Kích đang dùng cho tuyệt kỹ đang chạm (dealDamage đọc). */
export const COMBO_KEY = 'combo.mult';

const usedKey = (side: 0 | 1, id: string) => `combo.${side}.${id}`;

/** Người kia có vào Hợp Kích được lúc now không. */
function ready(b: Battle, p: SimUnit, minRage: number, now: number): boolean {
  if (!p.alive || p.temp || p.gate || !p.skills.ultimate || p.rage < minRage) return false;
  if (p.stunUntil > now || p.silenceUntil > now || p.motion || p.busyUntil > now) return false;
  if (p.action && (p.action.ult || p.action.tc)) return false;
  return !statusBlocksAction(b, p, now) && !statusBlocksUlt(b, p, now) && !ultLocked(b, p, now);
}

/** Cặp và người kia cho u vừa tới lượt tung tuyệt kỹ; null nếu không Hợp Kích. Gọi khi phe u bật cờ. */
export function findCombo(b: Battle, u: SimUnit): { def: ComboDef; partner: SimUnit } | null {
  const combos = b.content.combos;
  if (!combos || u.temp || u.gate) return null;
  const now = b.time;
  const id = u.def.id;
  for (const def of combos.list) {
    const [h0, h1] = def.heroes;
    if (h0 !== id && h1 !== id) continue;
    if ((b.mem[usedKey(u.side, def.id)] ?? 0) >= combos.rules.maxPerBattle) continue;
    const other = h0 === id ? h1 : h0;
    for (const p of b.units) {
      if (p !== u && p.side === u.side && p.def.id === other && ready(b, p, combos.rules.partnerRage, now)) return { def, partner: p };
    }
  }
  return null;
}

/** Ghi một lần dùng cặp và dựng ComboRun. */
export function startCombo(b: Battle, def: ComboDef, opener: SimUnit, partner: SimUnit, target: SimUnit): ComboRun {
  const k = usedKey(opener.side, def.id);
  b.mem[k] = (b.mem[k] ?? 0) + 1;
  return { def, opener, partner, mult: def.mult ?? b.content.combos!.rules.mult, target, landed: [], fired: false };
}

/**
 * Một phần của Hợp Kích vừa chạm (core.impact đã resolve xong). Phần kia đã chạm hoặc không còn chờ chạm thì người mở tung extra.
 */
export function comboLanded(b: Battle, run: ComboRun, u: SimUnit) {
  run.landed.push(u);
  if (run.fired) return;
  const other = u === run.opener ? run.partner : run.opener;
  if (other.alive && other.action?.combo === run && !run.landed.includes(other)) return;
  run.fired = true;
  const o = run.opener;
  const extra = run.def.extra;
  if (!extra?.length || !o.alive) return;
  const hits: Hit[] = [];
  const primary = run.target.alive ? run.target : null;
  runEffects(b, o, extra, primary, false, hits);
  b.emit({ t: 'impact', time: b.time, actor: o.uid, skill: run.def.id, ult: false, hits, combo: run.def.id });
}
