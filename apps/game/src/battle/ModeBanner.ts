// Băng chữ của chế độ trận: "Sóng 3/10" ở phía trên khi một sóng quái bắt đầu, tên pha và câu thoại boss giữa
// màn khi boss đổi pha. Nằm trong lớp cut-in của BattleView (không bị rung, không bị blur), tween GSAP nên theo x1 x2 x3.
// Màu tông Sơn Thủy (palette.ts): băng đá mực có vạch son mảnh ở mép dưới, chữ chính bút lông khô ngà (FONT_BANNER),
// chữ phụ ngà; băng pha boss đá mực vạch son, nhãn pha son nhạt.
// Săn Boss: pha cuối vạch son dày hơn, tên pha ngả son nhạt, nhãn "pha cuối".
import { BitmapText, Container, Sprite, Texture } from 'pixi.js';
import gsap from 'gsap';
import { FONT_BANNER, FONT_QUOTE, FONT_UI } from './host';
import { PAL, TEXT } from './palette';

export class ModeBanner {
  readonly view = new Container();
  private waveBox = new Container();
  private waveBand = new Sprite(Texture.WHITE);
  private waveEdge = new Sprite(Texture.WHITE);
  private waveText: BitmapText;
  private waveSub: BitmapText;
  private phaseBox = new Container();
  private phaseBand = new Sprite(Texture.WHITE);
  private phaseEdge = new Sprite(Texture.WHITE);
  private phaseTag: BitmapText;
  private phaseName: BitmapText;
  private phaseLine: BitmapText;
  private visW = 720;

  constructor() {
    this.waveBand.anchor.set(0.5); this.waveBand.tint = PAL.ink; this.waveBand.alpha = 0.9;
    this.waveEdge.anchor.set(0.5); this.waveEdge.tint = PAL.son;
    this.waveText = new BitmapText({ text: ' ', style: { fontFamily: FONT_BANNER, fontSize: 64 } });
    this.waveText.anchor.set(0.5);
    this.waveSub = new BitmapText({ text: ' ', style: { fontFamily: FONT_UI, fontSize: 26 } });
    this.waveSub.anchor.set(0.5); this.waveSub.tint = PAL.cream;
    this.waveBox.addChild(this.waveBand, this.waveEdge, this.waveText, this.waveSub);
    this.waveBox.alpha = 0;

    this.phaseBand.anchor.set(0.5); this.phaseBand.tint = PAL.ink; this.phaseBand.alpha = 0.9;
    this.phaseEdge.anchor.set(0.5); this.phaseEdge.tint = PAL.son;
    this.phaseTag = new BitmapText({ text: ' ', style: { fontFamily: FONT_UI, fontSize: 28 } });
    this.phaseTag.anchor.set(0.5); this.phaseTag.tint = TEXT.son;
    this.phaseName = new BitmapText({ text: ' ', style: { fontFamily: FONT_BANNER, fontSize: 64 } });
    this.phaseName.anchor.set(0.5);
    this.phaseLine = new BitmapText({ text: ' ', style: { fontFamily: FONT_QUOTE, fontSize: 24 } });
    this.phaseLine.anchor.set(0.5); this.phaseLine.tint = PAL.cream;
    this.phaseBox.addChild(this.phaseBand, this.phaseEdge, this.phaseTag, this.phaseName, this.phaseLine);
    this.phaseBox.alpha = 0;
    this.view.addChild(this.phaseBox, this.waveBox);
  }

  /**
   * visW, visH: vùng nhìn thấy theo đơn vị lớp cut-in; top: mép trên màn theo đơn vị đó. phaseDy: hạ băng pha thêm chừng này
   * (Săn Boss: BossHud nằm dưới dải trên của BattleHud, băng pha phải nằm dưới cả BossHud).
   */
  layout(visW: number, top: number, phaseDy = 0) {
    this.visW = visW;
    this.waveBox.y = top + 210;
    this.waveBand.width = visW + 40; this.waveBand.height = 96;
    this.waveEdge.width = visW + 40; this.waveEdge.height = 3; this.waveEdge.y = 48;
    // Phía trên sân, dưới thanh HUD: boss thường đứng giữa sân, băng giữa màn sẽ che mất nó lúc vừa đổi pha.
    this.phaseBox.y = top + 270 + phaseDy;
    this.phaseBand.width = visW + 40; this.phaseBand.height = 190;
    this.phaseEdge.width = visW + 40; this.phaseEdge.height = 6; this.phaseEdge.y = 95;
  }

  /** Sóng thứ index trên total bắt đầu. */
  wave(index: number, total: number) {
    gsap.killTweensOf([this.waveBox, this.waveText.scale]);
    this.waveText.text = `Sóng ${index}/${total}`;
    this.waveSub.text = index === total ? 'Sóng cuối' : ' ';
    this.waveText.y = index === total ? -10 : 0;
    this.waveSub.y = 30;
    const fit = fitScale(this.waveText, this.visW - 80);
    this.waveBox.x = this.visW;
    this.waveBox.alpha = 1;
    this.waveText.scale.set(fit * 1.3);
    gsap.timeline()
      .to(this.waveBox, { x: 0, duration: 0.22, ease: 'power3.out' })
      .to(this.waveText.scale, { x: fit, y: fit, duration: 0.25, ease: 'back.out(2.5)' }, 0.1)
      .to(this.waveBox, { x: -this.visW, alpha: 0, duration: 0.22, ease: 'power3.in' }, 1.35);
  }

  /** Boss vào pha mới: tên pha to, câu thoại dưới. last (Săn Boss, pha cuối nổi điên): băng son sẫm, viền son, nhãn Pha cuối. */
  phase(n: number, name: string, line: string, last = false) {
    gsap.killTweensOf([this.phaseBox, this.phaseBox.scale, this.phaseName.scale]);
    this.phaseTag.text = last ? `Pha ${n}, pha cuối` : `Pha ${n}`;
    this.phaseBand.tint = PAL.ink;
    this.phaseEdge.tint = PAL.son;
    this.phaseEdge.height = last ? 7 : 3;
    this.phaseName.tint = last ? 0xf2d6cc : 0xffffff;
    this.phaseName.text = name;
    this.phaseLine.text = line || ' ';
    this.phaseTag.y = -62;
    this.phaseName.y = -6;
    this.phaseLine.y = 56;
    const fit = fitScale(this.phaseName, this.visW - 60);
    this.phaseLine.scale.set(fitScale(this.phaseLine, this.visW - 50));
    this.phaseBox.alpha = 0;
    this.phaseBox.scale.set(1, 0.2);
    this.phaseName.scale.set(fit * 1.6);
    gsap.timeline()
      .to(this.phaseBox, { alpha: 1, duration: 0.12 }, 0)
      .to(this.phaseBox.scale, { y: 1, duration: 0.2, ease: 'back.out(2)' }, 0)
      .to(this.phaseName.scale, { x: fit, y: fit, duration: 0.3, ease: 'back.out(3)' }, 0.08)
      .to(this.phaseBox, { alpha: 0, duration: 0.3 }, 2.2);
  }

  clear() {
    this.stop();
    this.waveBox.alpha = 0;
    this.phaseBox.alpha = 0;
  }

  stop() {
    gsap.killTweensOf([this.waveBox, this.waveText.scale, this.phaseBox, this.phaseBox.scale, this.phaseName.scale]);
  }
}

function fitScale(t: BitmapText, maxW: number) {
  t.scale.set(1);
  return Math.min(1, maxW / Math.max(1, t.width));
}
