// Luật ngày: một dải ngắn hiện luật hôm nay của Săn Boss hay Phó bản trước trận. Luật theo ngày game
// (dayRuleAt của @nxt/data, cùng cách core battle.ts dựng trận) nên đúng luật trận sẽ đánh.
import { dayRuleAt } from '@nxt/data';
import type { DayRuleMode } from '@nxt/data';
import { defaultContent } from '@nxt/core';
import { gameNow } from '../store';
import './day-rule.css';

export function DayRuleNote({ mode, className = '' }: { mode: DayRuleMode; className?: string }) {
  const rule = dayRuleAt(mode, gameNow(), defaultContent().economy.daily);
  if (!rule) return null;
  return (
    <div className={`day-rule ${className}`} data-testid={`day-rule-${mode}`} data-rule={rule.id}>
      <span className="day-rule-tag">Luật hôm nay</span>
      <span className="day-rule-name">{rule.name}</span>
      <span className="day-rule-desc">{rule.desc}</span>
    </div>
  );
}
