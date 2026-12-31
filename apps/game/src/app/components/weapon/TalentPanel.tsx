// Thiên Phú trong tab Bản Mệnh của màn Tướng chi tiết: cây 3 nhánh theo vai xếp ba cột dọc gọn ở khung 390,
// nút có ba trạng thái (đã chọn, chọn được, khóa) trên ô đá của art-weapon, chạm nút mở thẻ mô tả kèm nút Chọn, điểm còn và đã
// dùng, nút Đặt lại (hỏi lại, miễn phí), biển khóa khi chưa đủ cấp mở. Lệnh talent_pick { heroId, node }, talent_reset { heroId };
// số ở talentView của @nxt/core, chữ ở text/talents.vi.json.
import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { ApplyResult, Command, PlayerState } from '@nxt/core';
import { Button, Dialog, Modal } from '../ui';
import { assetUrl } from '../../../assets/url';
import { weaponSfx } from '../../../audio/weapon';
import { talentModel } from './model';
import type { TalentModel, TalentNodeModel } from './model';
import { bonusLine, passiveLines, talentTextOf } from './text';

type Run = (cmd: Command, opts?: { quiet?: boolean }) => ApplyResult;

/** Icon nhánh (talent_<tên>.webp). Nhánh lạ dùng ngôi sao. */
const BRANCH_ICON: Record<string, string> = {
  be_tong: 'khien', phan_don: 'xich', ganh_team: 'nui',
  cuong_dao: 'kiem', mat_day: 'mau', nong_mau: 'no',
  mot_phim: 'lua', biet_chay: 'gio', sac_nhanh: 'sam',
  co_vu: 'tim', y_te: 'la', pha_dam: 'bang'
};
const iconOf = (branch: string) => assetUrl(`/ui/weapon/talent_${BRANCH_ICON[branch] ?? 'ngoi_sao'}.webp`);
const SLOT = { picked: 'talent_slot_on', open: 'talent_slot', locked: 'talent_slot_lock' } as const;

function nodeLines(n: TalentNodeModel): string[] {
  const own = talentTextOf('node', n.view.id).desc;
  return own ? [own] : [...n.view.bonus.map(b => `${bonusLine(b)}.`), ...n.view.passives.flatMap(passiveLines)];
}

function Node({ n, sel, onTap }: { n: TalentNodeModel; sel: boolean; onTap: () => void }) {
  const { name } = talentTextOf('node', n.view.id);
  const st = n.view.state;
  return (
    <button type="button" data-sfx="none" className={`tf-node is-${st} ${sel ? 'is-sel' : ''}`} onClick={onTap}
      data-testid={`tf-node-${n.view.id}`} data-state={st} aria-pressed={sel} aria-label={name}>
      <span className="tf-slot" style={{ '--slot': `url("${assetUrl(`/ui/weapon/${SLOT[st]}.webp`)}")`, '--ti': `url("${iconOf(n.view.branch)}")` } as CSSProperties}>
        <span className="tf-ti" aria-hidden />
        <span className="tf-cost num">{n.view.cost}</span>
      </span>
      <span className="tf-node-name">{name}</span>
    </button>
  );
}

function Tree({ t, sel, onSel }: { t: TalentModel; sel: string | null; onSel: (id: string) => void }) {
  return (
    <div className="tf-tree" data-testid="tf-tree" style={{ gridTemplateColumns: `repeat(${t.branches.length}, minmax(0, 1fr))` }}>
      {t.branches.map(b => {
        const tiers = Math.max(0, ...b.nodes.map(n => n.tier)) + 1;
        const rows = Array.from({ length: tiers }, (_, i) => b.nodes.filter(n => n.tier === i));
        const got = b.nodes.filter(n => n.view.state === 'picked').length;
        return (
          <div key={b.id} className="tf-branch" data-testid={`tf-branch-${b.id}`}>
            <div className="tf-bhead">
              <span className="tf-bname">{talentTextOf('branch', b.id).name}</span>
              <span className="tf-bcount num">{got}/{b.nodes.length}</span>
            </div>
            {rows.map((row, i) => (
              <div key={i} className="tf-row">
                {i > 0 && <span className={`tf-link ${row.some(n => n.view.state === 'picked') ? 'is-on' : ''}`} aria-hidden />}
                {row.map(n => <Node key={n.view.id} n={n} sel={sel === n.view.id} onTap={() => onSel(n.view.id)} />)}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function TalentPanel({ heroId, state, run }: { heroId: string; state: PlayerState; run: Run }) {
  const t = useMemo(() => talentModel(state, heroId), [state, heroId]);
  const [sel, setSel] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [popId, setPopId] = useState<string | null>(null);
  const node = t.branches.flatMap(b => b.nodes).find(n => n.view.id === sel) ?? null;

  const pick = (n: TalentNodeModel) => {
    const r = run({ kind: 'talent_pick', heroId, node: n.view.id });
    if (r.ok) { weaponSfx.talentPick(n.tier); setPopId(n.view.id); }
  };
  const reset = () => {
    setAsk(false);
    const r = run({ kind: 'talent_reset', heroId });
    if (r.ok) { weaponSfx.talentReset(); setSel(null); }
  };

  return (
    <div className="space-y-2" data-testid="tf-talent">
      {t.lockText && (
        <div className="hx-lock" data-testid="tf-lock">
          <span className="hx-lock-tag">Khóa</span>
          <span className="min-w-0 flex-1">{t.lockText}</span>
        </div>
      )}

      {t.branches.length > 0 && (
        <>
          <div className="tf-points" data-testid="tf-points">
            <span className="tf-pt"><span className="tf-pt-l">Điểm còn</span><b className="num" data-testid="tf-left">{t.left}</b></span>
            <span className="tf-pt is-quiet"><span className="tf-pt-l">Đã dùng</span><b className="num">{t.used}/{t.points}</b></span>
            <Button size="sm" tone="dark" className="gb-plain ml-auto" disabled={!t.canReset} onClick={() => setAsk(true)} data-testid="tf-reset">Đặt lại</Button>
          </div>

          <Tree t={t} sel={sel} onSel={id => setSel(s => (s === id ? null : id))} />

          {node ? (
            <div className={`tf-card is-${node.view.state} ${popId === node.view.id ? 'is-pop' : ''}`} data-testid="tf-card" key={`${node.view.id}:${popId === node.view.id}`}>
              <div className="flex items-baseline gap-2">
                <span className="title-brush-ink min-w-0 flex-1 text-[17px] leading-tight">{talentTextOf('node', node.view.id).name}</span>
                <span className="shrink-0 text-[11px] font-extrabold text-inkmuted">Tầng {node.tier + 1}</span>
              </div>
              {nodeLines(node).map((l, i) => <div key={i} className="text-[12px] font-semibold leading-snug">{l}</div>)}
              <div className="mt-1.5 flex items-center gap-2">
                <span className="min-w-0 flex-1 text-[11px] font-bold text-inkmuted">
                  {node.view.state === 'picked' ? 'Đã chọn.' : node.view.reason ? `${node.view.reason}.` : `Tốn ${node.view.cost} điểm, còn ${t.left}.`}
                </span>
                {node.view.state !== 'picked' && (
                  <Button size="sm" tone="ngoc" sfx="none" disabled={node.view.state !== 'open'} onClick={() => pick(node)} data-testid="tf-pick">Chọn</Button>
                )}
              </div>
            </div>
          ) : (
            <div className="text-center text-[11px] font-bold text-inkmuted">Chạm một nút để xem hiệu ứng. Đặt lại miễn phí, trả đủ điểm.</div>
          )}
        </>
      )}

      {ask && createPortal(
        <div className="wp-portal">
          <Modal onClose={() => setAsk(false)} testId="tf-reset-ask">
            <Dialog title="Đặt lại Thiên Phú?" actions={
              <>
                <Button tone="dark" className="flex-1" sfx="back" onClick={() => setAsk(false)}>Thôi</Button>
                <Button tone="ngoc" className="flex-1" sfx="none" onClick={reset} data-testid="tf-reset-ok">Đặt lại</Button>
              </>
            }>
              Gỡ hết {t.picks.length} nút đã chọn, trả lại {t.used} điểm. Miễn phí, không mất gì.
            </Dialog>
          </Modal>
        </div>,
        document.body
      )}
    </div>
  );
}
