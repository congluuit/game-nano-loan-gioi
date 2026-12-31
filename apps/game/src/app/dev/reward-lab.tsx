// Trang dev cho RewardPopup, CurrencyBar, ItemIcon: /reward.html.
// Ba ca thưởng (1 món, 6 món, 12 món trở lên có cuộn), CurrencyBar có nút cộng và đếm 5 chạm, bảng icon mọi vật phẩm.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { ItemId, Reward } from '@nxt/data';
import { itemOrder } from '@nxt/data';
import { RewardPopup } from '../components/RewardPopup';
import { ItemDetailLayer } from '../components/ItemDetail';
import { CurrencyBar } from '../components/CurrencyBar';
import { ItemIcon } from '../components/ItemIcon';
import { Button, Panel } from '../components/kit';
import '../styles.css';

const CASES: { key: string; label: string; reward: Reward }[] = [
  { key: 'one', label: 'Một món', reward: [{ item: 'kimcuong', qty: 100 }] },
  {
    key: 'six', label: 'Sáu món', reward: [
      { item: 'vang', qty: 1200 }, { item: 'kimcuong', qty: 20 }, { item: 'kinhnghiem', qty: 650 },
      { item: 'da_dotpha', qty: 5 }, { item: 'phu_thienthu', qty: 1 }, { item: 'manh_luu_bi', qty: 10 }
    ]
  },
  {
    key: 'twelve', label: 'Mười hai món (cuộn)', reward: [
      { item: 'vang', qty: 5000 }, { item: 'kimcuong', qty: 100 }, { item: 'kinhnghiem', qty: 2500 }, { item: 'da_dotpha', qty: 10 },
      { item: 'da_cuonghoa', qty: 30 }, { item: 'bui_tinhluyen', qty: 12 }, { item: 'phu_thuong', qty: 3 }, { item: 'phu_thienthu', qty: 2 },
      { item: 'phu_phe', qty: 1 }, { item: 'chia_khoa', qty: 3 }, { item: 'manh_ssr', qty: 5 }, { item: 'ruong_vang_nho', qty: 2 },
      { item: 'linh_thucthinh', qty: 1 }, { item: 'tinh_sieuviet', qty: 1 }, { item: 'manh_ton_ngo_khong', qty: 20 }, { item: 've_dautruong', qty: 5 }
    ]
  }
];

function Lab() {
  const [open, setOpen] = useState<string | null>(null);
  const [items, setItems] = useState<Record<ItemId, number>>({ vang: 12345, kimcuong: 678 });
  const [secretAt, setSecretAt] = useState(0);
  const [plusLog, setPlusLog] = useState('');
  const current = CASES.find(c => c.key === open);

  const grant = (reward: Reward) => {
    setItems(s => {
      const next = { ...s };
      for (const r of reward) next[r.item] = (next[r.item] ?? 0) + r.qty;
      return next;
    });
  };

  return (
    <div className="night-bg dot-grid flex h-full w-full flex-col gap-3 overflow-y-auto p-3 text-white safe-top safe-bottom">
      <div className="flex items-center justify-between gap-2">
        <CurrencyBar
          items={items}
          onPlus={id => setPlusLog(`bấm cộng ${id}`)}
          onSecret={() => setSecretAt(Date.now())}
        />
      </div>
      <div className="flex min-h-5 items-center gap-3 text-xs font-bold text-muted">
        {secretAt > 0 && <span className="text-son" data-testid="secret-flag">mở dev</span>}
        {plusLog && <span data-testid="plus-log">{plusLog}</span>}
        {!secretAt && !plusLog && <span>Chạm 5 lần vào ô vàng trong 2 giây để thấy "mở dev".</span>}
      </div>

      <Panel title="Popup nhận thưởng" className="p-3">
        <div className="flex flex-col gap-2">
          {CASES.map(c => (
            <Button key={c.key} tone="dark" block data-testid={`case-${c.key}`} onClick={() => { grant(c.reward); setOpen(c.key); }}>
              {c.label}
            </Button>
          ))}
          <div className="flex gap-2">
            <Button tone="cyan" size="sm" className="flex-1" data-testid="add-gold" onClick={() => grant([{ item: 'vang', qty: 999 }])}>+999 vàng</Button>
            <Button tone="pink" size="sm" className="flex-1" data-testid="add-gem" onClick={() => grant([{ item: 'kimcuong', qty: 30 }])}>+30 kim cương</Button>
          </div>
        </div>
      </Panel>

      <Panel title="Icon mọi vật phẩm" className="p-3">
        <div className="grid grid-cols-5 gap-2">
          {itemOrder.map(id => (
            <div key={id} className="flex flex-col items-center gap-1">
              <ItemIcon item={id} qty={id === 'kinhnghiem' ? 2500 : 7} size={52} showQty />
              <div className="w-full truncate text-center text-[10px] text-muted">{id}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-end gap-2">
          <ItemIcon item="kinhnghiem" qty={100} size={44} showQty />
          <ItemIcon item="kinhnghiem" qty={800} size={44} showQty />
          <ItemIcon item="kinhnghiem" qty={3000} size={44} showQty />
          <ItemIcon item="vang" size={22} />
          <ItemIcon item="kimcuong" size={22} />
          <span className="text-xs text-muted">Kinh nghiệm theo mốc Sơ, Trung, Cao; cỡ nhỏ 22px</span>
        </div>
      </Panel>

      {current && <RewardPopup reward={current.reward} onClose={() => setOpen(null)} />}
      <ItemDetailLayer />
    </div>
  );
}

// Giữ root qua HMR: file này không export gì nên Vite chạy lại cả module khi sửa, tạo root lần hai sẽ bị React cảnh báo.
const host = document.getElementById('root')! as HTMLElement & { __root?: Root };
host.__root ??= createRoot(host);
host.__root.render(<Lab />);
