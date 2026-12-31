// Màn Linh Thú (số liệu @nxt/data pets.ts, luật @nxt/core reducers/pet.ts, hình động battle/pet/PetView.ts,
// 7). Mở bằng openPets (nút Về về màn đã mở nó, closePets) (lối vào ở màn Nhà và ô PetSlot ở màn Xếp trận gắn sẵn). Chữ ở text/pets.vi.json
// qua components/pet/text.ts.
// Trạng thái:
//   - Chưa qua ải mở (pet, ải 55): bảng khóa ghi ải mở, nút đi đánh ải.
//   - Chưa có con nào: StarterPick mời chọn một con miễn phí (pet_starter), xong thì màn lễ Nhận Nuôi.
//   - Có con: hàng 5 thẻ (PetList: có thì sao, chưa có thì mờ kèm thanh mảnh); sân khấu PetStage (con rối sống, chạm thì vui) có tên,
//     danh hiệu, sao đè lên; cờ tab Nuôi, Ấp Trứng, Ổ Linh Thú.
//     Nuôi (PetFeed): Lên 1, 10, tối đa (pet_level_up), Lên sao (pet_star_up, màn lễ Lên Sao), Mang theo (pet_equip), Mở (pet_unlock,
//     màn lễ Linh Thú Mới), chiêu, nâng theo sao. Ấp Trứng (HatchPanel): pet_hatch 1 và 10 chờ server (dispatchAsync như gacha),
//     hỏi lại khi phải trả Kim Cương, màn mở trứng HatchReveal. Ổ (NestPanel): pet_collect, popup thưởng chung.
// data-testid: pets, pets-locked, pet-name, pet-tab-<tab>, con ở components/pet/*.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Command } from '@nxt/core';
import { defaultContent, isUnlocked, petsOf, unlockStage } from '@nxt/core';
import type { Reward } from '@nxt/data';
import { itemDef, petData } from '@nxt/data';
import { gameNow, useGame } from '../store';
import { Dialog, JadeButton, Modal, StoneButton, Toast, uiSfx } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import { petUiSfx } from '../../audio/pet';
import { StarRow } from '../components/StarRow';
import { Ceremony, CeremonyBigNum, CeremonyItem, CeremonyLabel } from '../components/Ceremony';
import { PetList } from '../components/pet/PetList';
import { PetStage } from '../components/pet/PetStage';
import { PetArt } from '../components/pet/PetArt';
import { PetFeed } from '../components/pet/PetFeed';
import { HatchPanel } from '../components/pet/HatchPanel';
import { HatchReveal } from '../components/pet/HatchReveal';
import { NestPanel } from '../components/pet/NestPanel';
import { StarterPick } from '../components/pet/StarterPick';
import type { PetCardView } from '../components/pet/model';
import { hatchView, levelPlan, MAX_STAR, milestones, needsStarter, nestDot, nestView, parseRolls, PET_ORDER, petCard, petCards } from '../components/pet/model';
import { pt } from '../components/pet/text';
import './pets.css';

type Tab = 'feed' | 'hatch' | 'nest';

interface CeremonySpec { title: string; kicker: string; petId: string; star?: { from: number; to: number; capFrom: number; capTo: number; gained: string[] }; quote?: string }

const itemName = (id: string) => { try { return itemDef(id).name; } catch { return id; } };

export function Pets() {
  const state = useGame(s => s.state);
  const go = useGame(s => s.go);
  const closePets = useGame(s => s.closePets);
  const dispatch = useGame(s => s.dispatch);
  const dispatchAsync = useGame(s => s.dispatchAsync);
  const showReward = useGame(s => s.showReward);
  const content = defaultContent();
  const unlocked = isUnlocked(petData.feature, state, content);
  const pets = petsOf(state);
  const cards = useMemo(() => petCards(state), [state]);

  const firstSel = () => pets.active ?? PET_ORDER.find(id => pets.owned[id]) ?? PET_ORDER[0]!;
  const [sel, setSel] = useState<string>(firstSel);
  const [tab, setTab] = useState<Tab>('feed');
  const [now, setNow] = useState(gameNow);
  const [cheer, setCheer] = useState(0);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState<1 | 10 | null>(null);
  const [reveal, setReveal] = useState<{
    count: 1 | 10; reward: Reward; rolls: Array<{ petId: string; qty: number }>; bonus: { petId: string; qty: number } | null;
  } | null>(null);
  const [askGem, setAskGem] = useState<{ count: 1 | 10; gems: number } | null>(null);
  const [cer, setCer] = useState<CeremonySpec | null>(null);
  const toastRef = useRef<ToastHandle>(null);
  const toast = useCallback((t: string) => toastRef.current?.show(t, 2600), []);

  // Đồng hồ cho ổ và lượt miễn phí theo ngày.
  useEffect(() => {
    const id = window.setInterval(() => setNow(gameNow()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const v: PetCardView | null = petCard(state, sel) ?? cards[0] ?? null;
  const nest = nestView(state, now);
  const freeLeft = hatchView(state, now).freeLeft;

  /** Gửi lệnh chạy ngay ở máy; lỗi thì báo bằng dải chữ. */
  const run = (cmd: Command) => {
    const r = dispatch(cmd);
    if (!r.ok) { uiSfx('back'); toast(r.error); }
    return r;
  };

  const onLevel = (levels: number) => {
    if (!v) return;
    const plan = levelPlan(state, v, levels);
    if (plan.levels === 0) {
      uiSfx('back');
      if (plan.block === 'cap') toast(pt('feed.capped'));
      else toast(pt('feed.lack', { item: itemName(plan.block === 'gold' ? 'vang' : plan.foodItem) }));
      return;
    }
    const r = run({ kind: 'pet_level_up', petId: v.id, levels: plan.levels });
    if (!r.ok) return;
    const n = Number(r.result.meta?.levels ?? plan.levels);
    // Cho ăn rồi tiếng lên cấp nối sau (audio-pet: feed, level).
    petUiSfx('feed');
    window.setTimeout(() => petUiSfx('level'), 220);
    setCheer(c => c + 1);
    toast(pt('feed.levelDone', { n }));
  };

  const onStar = () => {
    if (!v) return;
    if (!v.canStar) { uiSfx('back'); toast(pt('feed.starLack', { n: Math.max(0, v.need - v.shards) })); return; }
    const before = v;
    const r = run({ kind: 'pet_star_up', petId: v.id });
    if (!r.ok) return;
    const after = petCard(r.state, v.id);
    if (!after) return;
    const gained = milestones(after).filter(m => m.star > before.star && m.star <= after.star).map(m => m.desc);
    setCheer(c => c + 1);
    setCer({
      title: pt('feed.starTitle'), kicker: before.def.name, petId: v.id,
      star: { from: before.star, to: after.star, capFrom: before.cap, capTo: after.cap, gained }
    });
  };

  const onEquip = () => {
    if (!v) return;
    const r = run({ kind: 'pet_equip', petId: v.id });
    if (!r.ok) return;
    uiSfx('confirm');
    setCheer(c => c + 1);
    toast(pt('feed.equipDone', { name: v.def.name }));
  };

  const onUnlock = () => {
    if (!v) return;
    if (!v.canUnlock) { uiSfx('back'); toast(pt('feed.unlockLack', { need: v.need })); return; }
    const r = run({ kind: 'pet_unlock', petId: v.id });
    if (!r.ok) return;
    setCheer(c => c + 1);
    setCer({ title: pt('feed.unlockTitle'), kicker: pt('feed.unlockKicker', { name: v.def.name }), petId: v.id, quote: v.def.quote });
  };

  const onStarter = (id: string) => {
    const card = petCard(state, id);
    const r = run({ kind: 'pet_starter', petId: id });
    if (!r.ok || !card) return;
    setSel(id);
    setTab('feed');
    setCheer(c => c + 1);
    setCer({ title: pt('starter.doneTitle'), kicker: pt('starter.doneKicker', { name: card.def.name }), petId: id, quote: card.def.quote });
  };

  const doHatch = async (count: 1 | 10) => {
    petUiSfx('hatch');
    setBusy(true);
    setWaiting(count);
    const r = await dispatchAsync({ kind: 'pet_hatch', count });
    setWaiting(null);
    setBusy(false);
    if (!r.ok) { uiSfx('back'); toast(r.error); return; }
    setNow(gameNow());
    const bonusPet = String(r.result.meta?.bonusPet ?? '');
    const bonusQty = Number(r.result.meta?.bonus ?? 0);
    setReveal({ count, reward: r.result.reward, rolls: parseRolls(r.result.meta?.rolls), bonus: bonusPet && bonusQty > 0 ? { petId: bonusPet, qty: bonusQty } : null });
  };

  const onHatch = (count: 1 | 10) => {
    if (busy) return;
    const hv = hatchView(state, now);
    const plan = count === 1 ? hv.one : hv.ten;
    if (!plan.ok) { uiSfx('back'); toast(pt('hatch.lackGem', { need: plan.gems, have: plan.gemHave })); return; }
    if (plan.gems > 0) { uiSfx('click'); setAskGem({ count, gems: plan.gems }); return; }
    void doHatch(count);
  };

  const onCollect = () => {
    const r = run({ kind: 'pet_collect' });
    if (!r.ok) return;
    petUiSfx('collect');
    setNow(gameNow());
    showReward(r.result.reward);
  };

  // Bố cục
  let body;
  if (!unlocked) {
    body = (
      <div className="pets-scroll">
        <div className="pets-locked panel frame-corners" data-testid="pets-locked">
          <div className="title-brush text-[24px]">{pt('locked.title')}</div>
          <p className="pet-note">{pt('locked.body', { stage: unlockStage(petData.feature, content) })}</p>
          <JadeButton onClick={() => go('campaign')}>{pt('locked.go')}</JadeButton>
        </div>
      </div>
    );
  } else if (needsStarter(pets)) {
    body = <div className="pets-scroll"><StarterPick cards={cards} busy={busy} onPick={onStarter} /></div>;
  } else if (v) {
    body = (
      <>
        <PetList cards={cards} selected={v.id} onSelect={id => { uiSfx('click'); setSel(id); }} />
        <div className="pets-scroll">
          <PetStage petId={v.id} cheer={cheer} className={v.owned ? '' : 'is-locked'}>
            <div className="pet-stage-head">
              <div className="pet-stage-name title-brush" data-testid="pet-name">{v.def.name}</div>
              <div className="pet-stage-title">{v.def.title}</div>
            </div>
            <div className="pet-stage-foot">
              {v.owned ? <StarRow star={v.star} max={MAX_STAR} size={16} /> : <span className="pet-stage-lock">{pt('list.locked')}</span>}
            </div>
            {v.active && <span className="pet-stage-seal">{pt('list.active')}</span>}
          </PetStage>
          {tab === 'feed' && <PetFeed v={v} state={state} act={{ onLevel, onStar, onEquip, onUnlock, onHatch: () => setTab('hatch'), busy }} />}
          {tab === 'hatch' && <HatchPanel state={state} now={now} busy={busy} waiting={waiting} onHatch={onHatch} />}
          {tab === 'nest' && <NestPanel state={state} nest={nest} now={now} busy={busy} onCollect={onCollect} />}
        </div>
      </>
    );
  }

  // Tab Nuôi, Ấp, Tổ xuống hàng đáy ScreenShell cạnh nút Về (chỉ khi đã có linh thú để xem).
  const tabs = unlocked && !needsStarter(pets) && v ? [
    { id: 'feed', label: pt('tabs.feed'), testId: 'pet-tab-feed' },
    { id: 'hatch', label: pt('tabs.hatch'), dot: freeLeft > 0, testId: 'pet-tab-hatch' },
    { id: 'nest', label: pt('tabs.nest'), dot: nestDot(nest), testId: 'pet-tab-nest' }
  ] : undefined;

  return (
    <ScreenShell testId="pets" className="pets-screen" title={pt('title')} onBack={closePets} scroll={false}
      tabs={tabs} tab={tab} onTab={t => setTab(t as Tab)}>
      {body}

      {askGem && (
        <Modal onClose={() => setAskGem(null)} testId="pet-hatch-confirm">
          <Dialog title={pt('hatch.confirmGemTitle')}
            actions={<>
              <StoneButton className="flex-1" onClick={() => setAskGem(null)}>{pt('hatch.confirmGemNo')}</StoneButton>
              <JadeButton className="flex-1" data-testid="pet-hatch-gem-ok"
                onClick={() => { const a = askGem; setAskGem(null); void doHatch(a.count); }}>{pt('hatch.confirmGemOk')}</JadeButton>
            </>}>
            {pt('hatch.confirmGemBody', { count: askGem.count, gems: askGem.gems })}
          </Dialog>
        </Modal>
      )}

      {reveal && <HatchReveal count={reveal.count} reward={reveal.reward} rolls={reveal.rolls} bonus={reveal.bonus} onClose={() => setReveal(null)} />}

      {cer && (
        <Ceremony title={cer.title} kicker={cer.kicker} testId="pet-ceremony" onDone={() => setCer(null)}
          onStamp={() => petUiSfx('star')}
          accent="var(--color-ngoc)"
          content={cer.star ? (
            <>
              <CeremonyItem i={0}><StarRow star={cer.star.to} max={MAX_STAR} size={26} pop /></CeremonyItem>
              <CeremonyItem i={1}><CeremonyLabel>{pt('feed.starCap')}</CeremonyLabel></CeremonyItem>
              <CeremonyItem i={2}><CeremonyBigNum from={cer.star.capFrom} to={cer.star.capTo} /></CeremonyItem>
              {cer.star.gained.map((g, i) => <CeremonyItem key={i} i={3 + i}><p className="pet-cer-line">{g}</p></CeremonyItem>)}
            </>
          ) : (
            <>
              <CeremonyItem i={0}><PetArt id={cer.petId} className="pet-cer-art" /></CeremonyItem>
              <CeremonyItem i={1}><p className="pet-cer-line">{cer.quote}</p></CeremonyItem>
            </>
          )} />
      )}

      <Toast ref={toastRef} className="top-28" />
    </ScreenShell>
  );
}