// Trang soát sáu tư thế của Khu Tập Thể: mỗi hàng một tướng, mỗi cột một tư thế, kèm đạo cụ và ghế như trong màn.
import { Application, Container, Text } from 'pixi.js';
import { DormActor, loadProps } from '../app/components/dorm/actor';
import { CHORES } from '../battle/puppet/anims/chores';
import { createPuppet, loadRigs } from '../battle/puppet/rigs';

const q = new URLSearchParams(location.search);
const SAMPLE = ['lu_bo', 'tru_bat_gioi', 'thanh_giong', 'au_co', 'ton_ngo_khong', 'dieu_thuyen', 'hoa_vinh', 'giao_chu_livestream'];
const ids = (q.get('hero') ?? SAMPLE.join(',')).split(',').filter(Boolean);
const size = Number(q.get('size')) || 150;
const at = q.get('t');

const app = new Application();
await app.init({ width: CHORES.length * size * 1.15, height: ids.length * size * 1.25 + 10, background: '#8a9a8c', antialias: true, resolution: devicePixelRatio, autoDensity: true });
document.getElementById('app')!.append(app.canvas);
await Promise.all([loadRigs(app.renderer, { ids }), loadProps()]);

const actors: DormActor[] = [];
ids.forEach((id, r) => CHORES.forEach((pose, c) => {
  const { puppet } = createPuppet(id);
  const a = new DormActor(puppet), box = new Container();
  a.view.scale.set(size / puppet.rigHeight);
  a.setPose(pose, at === null ? 0 : Number(at));
  box.position.set((c + 0.5) * size * 1.15, (r + 1) * size * 1.25 - 8);
  const label = new Text({ text: c ? pose.slice(5) : `${id} ${pose.slice(5)}`, style: { fontSize: 11, fill: '#14201d', fontWeight: '700' } });
  label.position.set(-size * 0.55, -size * 1.2);
  box.addChild(a.view, label);
  app.stage.addChild(box);
  actors.push(a);
}));
if (at === null) app.ticker.add(t => { for (const a of actors) a.update(Math.min(0.05, t.deltaMS / 1000)); });
document.getElementById('info')!.textContent = `${ids.length} tướng, ${CHORES.length} tư thế. Đổi tướng: ?hero=id,id. Đứng ở một mốc giây: ?t=0.6`;
