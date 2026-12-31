// Nội dung màn Điều khoản: nhãn 12+ và câu cảnh báo thời gian chơi, hai tab Điều khoản và Riêng
// tư (bản rút gọn trong @nxt/data legalText, bản đầy đủ), khung đồng ý ở đáy.
// Khung đồng ý chỉ hiện khi legalNeedsAccept (chưa đồng ý bản hiện hành): ô năm sinh (đã khai thì khóa, accept_legal không cho đổi),
// dòng tuổi hoặc lỗi, ô tick đồng ý, ô tick cha mẹ đồng ý khi tuổi dưới parentAge, nút Tôi đồng ý (bấm được khi đủ). Dưới tuổi
// tối thiểu thì nút khóa và không gửi lệnh (năm sinh không lên máy chủ). Đã đồng ý thì đáy là dòng "Bạn đã đồng ý bản N ngày ...".
// mode 'gate': cổng bắt buộc (LegalGate), có câu mở đầu; 'review': xem lại từ Cài đặt (màn Legal có TopBar).
// data-testid: legal-view, legal-rating, legal-warning, legal-tab-terms, legal-tab-privacy, legal-doc, legal-birth, legal-age,
// legal-agree, legal-parent, legal-accept, legal-accepted.
import { useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { checkBirthYear, legalAge, legalData, legalText } from '@nxt/data';
import type { LegalDoc } from '@nxt/data';
import { legalNeedsAccept } from '@nxt/core';
import { defaultContent } from '@nxt/core';
import { gameNow, selState, useGame } from '../../store';
import { markErrorShown } from '../../cmdError';
import { Button, Segmented, uiSfx } from '../ui';
import './legal.css';

type Tab = 'terms' | 'privacy';
const T = legalText.ui;

/** Thay {khóa} trong chữ. */
export function fill(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** YYYY-MM-DD hay mili giây thành dd/mm/yyyy theo giờ Việt Nam. */
export function viDate(x: string | number): string {
  const d = typeof x === 'number' ? new Date(x + 7 * 3_600_000) : new Date(`${x}T00:00:00Z`);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

export function LegalView({ mode, onAccepted }: { mode: 'gate' | 'review'; onAccepted?: () => void }) {
  const state = useGame(selState);
  const dispatch = useGame(s => s.dispatch);
  const needs = legalNeedsAccept(state, defaultContent());
  const [tab, setTab] = useState<Tab>('terms');
  const docRef = useRef<HTMLDivElement>(null);
  const switchTab = (t: Tab) => { setTab(t); docRef.current?.scrollTo({ top: 0 }); };
  const intro = mode === 'gate' ? (state.legal.version > 0 ? fill(T['updateIntro']!, { v: legalData.version }) : T['gateIntro']) : null;

  return (
    <div className="lg-view" data-testid="legal-view">
      {intro && <p className="lg-intro">{intro}</p>}
      <div className="lg-rating" data-testid="legal-rating">
        <span className="lg-badge" aria-label={`Độ tuổi ${T['rating']}`}>{T['rating']}</span>
        <div className="min-w-0">
          <div className="lg-rating-note">{T['ratingNote']}</div>
          <div className="lg-warning" data-testid="legal-warning">{T['playWarning']}</div>
        </div>
      </div>

      <div className="lg-tabs">
        <Segmented value={tab} onChange={switchTab} testId={t => `legal-tab-${t}`}
          options={[{ value: 'terms', label: T['tabTerms'] }, { value: 'privacy', label: T['tabPrivacy'] }]} />
      </div>

      <div ref={docRef} className="paper lg-doc" data-testid="legal-doc" tabIndex={0}>
        <Doc doc={legalText.docs[tab]} />
        <p className="lg-meta">{fill(T['updated']!, { v: legalData.version, date: viDate(legalData.updatedAt) })}</p>
        {legalData.draft && <p className="lg-meta lg-draft">{T['draft']}</p>}
      </div>

      {needs
        ? <AcceptForm birthYearLocked={state.legal.birthYear || null} onAccept={birthYear => {
          const r = dispatch({ kind: 'accept_legal', version: legalData.version, birthYear });
          if (r.ok) onAccepted?.();
          else markErrorShown();
          return r.ok ? null : r.error.replace(/^[a-z_]+:\s*/, '');
        }} />
        : (
          <p className="lg-accepted" data-testid="legal-accepted">
            {fill(T['acceptedAt']!, { v: state.legal.version, date: viDate(state.legal.at) })}
          </p>
        )}
    </div>
  );
}

function Doc({ doc }: { doc: LegalDoc }) {
  return (
    <article>
      <h2 className="lg-doc-title">{doc.title}</h2>
      {doc.sections.map((s, i) => (
        <section key={s.h} className="lg-sec">
          <h3 className="lg-sec-title"><span className="lg-sec-no num">{i + 1}.</span>{s.h}</h3>
          {s.p.map((p, j) => <p key={j} className="lg-p">{p}</p>)}
        </section>
      ))}
    </article>
  );
}

/** Khung đồng ý: năm sinh, tick đồng ý, tick cha mẹ khi cần. onAccept trả lỗi (chuỗi) hoặc null khi xong. */
function AcceptForm({ birthYearLocked, onAccept }: { birthYearLocked: number | null; onAccept: (birthYear: number) => string | null }) {
  const [text, setText] = useState(birthYearLocked ? String(birthYearLocked) : '');
  const [agree, setAgree] = useState(false);
  const [parent, setParent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const now = gameNow();
  const year = /^\d{4}$/.test(text) ? Number(text) : NaN;
  const check = Number.isNaN(year) ? null : checkBirthYear(year, now);
  const age = check ? legalAge(year, now) : 0;
  const needParent = check === 'ok' && age < legalData.parentAge;
  const canAccept = check === 'ok' && agree && (!needParent || parent);

  const ageLine = useMemo<{ text: string; tone: 'ok' | 'bad' } | null>(() => {
    if (text.length < 4) return null;
    if (check === 'invalid' || check === null) return { text: T['birthInvalid']!, tone: 'bad' };
    if (check === 'under') return { text: fill(T['underAge']!, { min: legalData.minAge }), tone: 'bad' };
    return { text: fill(T['birthAge']!, { age }), tone: 'ok' };
  }, [text, check, age]);

  return (
    <div className="panel lg-form">
      <label className="lg-birth">
        <span className="lg-label">{T['birthLabel']}</span>
        <input className="lg-input num" inputMode="numeric" autoComplete="off" maxLength={4} placeholder={T['birthPlaceholder']}
          value={text} disabled={!!birthYearLocked} data-testid="legal-birth"
          onChange={e => { setText(e.target.value.replace(/\D/g, '').slice(0, 4)); setErr(null); }} />
      </label>
      {ageLine && <p className={`lg-age is-${ageLine.tone}`} data-testid="legal-age" role={ageLine.tone === 'bad' ? 'alert' : undefined}>{ageLine.text}</p>}
      <Check on={agree} onChange={setAgree} testId="legal-agree">{T['agreeTerms']}</Check>
      {needParent && <Check on={parent} onChange={setParent} testId="legal-parent">{T['parentConsent']}</Check>}
      {err && <p className="lg-age is-bad" role="alert">{err}</p>}
      <Button tone="ngoc" block className="mt-2" disabled={!canAccept} data-testid="legal-accept"
        onClick={() => { if (canAccept) setErr(onAccept(year)); }}>
        {T['accept']}
      </Button>
    </div>
  );
}

function Check({ on, onChange, testId, children }: { on: boolean; onChange: (v: boolean) => void; testId: string; children: ReactNode }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} data-sfx="none" data-testid={testId} className={`lg-check ${on ? 'is-on' : ''}`}
      onClick={() => { uiSfx(); onChange(!on); }}>
      <span className="lg-box" aria-hidden />
      <span className="lg-check-text">{children}</span>
    </button>
  );
}
